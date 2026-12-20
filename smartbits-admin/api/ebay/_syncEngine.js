// smartbits-admin/api/ebay/_syncEngine.js
// Motor unificado de sincronización incremental eBay (multi-cuenta) + Couriers (Liberty / Zoom)
// Diseñado para consumo mínimo en Vercel Hobby (<8.5s) y Firebase Spark (diff-only writes)

import {
  getDocument,
  patchDocument,
  createDocument,
  deleteDocument,
  runQuery,
  tsNow,
} from './_firestoreRest.js';
import {
  loadEbayConfig,
  saveEbayConfig,
  getValidAccountAccessToken,
} from './_ebayOAuth.js';
import { fetchBuyerOrdersFromEbay, fetchEbayItemPhotoUrl } from './_ebayTradingApi.js';
import {
  cleanTrackingNumber,
  esEstadoEntregado,
  queryMultiCourierServer,
} from './_couriersBackend.js';
import { dispatchLogisticsEvents } from './_notificationsHook.js';

const MAX_RUNTIME_MS = 8500;
const DEFAULT_INITIAL_LOOKBACK_DAYS = 30;
const OVERLAP_MS = 30 * 60 * 1000; // 30 min de margen incremental

function buildCompraDocId(orderId, itemId) {
  const uniqueKey = itemId ? `${orderId}_${itemId}` : `${orderId || 'ord'}`;
  const safeKey = String(uniqueKey).replace(/[^a-zA-Z0-9_-]/g, '_');
  return `ebay_${safeKey}`;
}

function cleanNumericItemId(itemId) {
  return String(itemId || '').replace(/_u[0-9]+$/, '').trim();
}

function isValidNumericItemId(itemId) {
  return /^\d{8,16}$/.test(cleanNumericItemId(itemId));
}

function isTempOrderId(orderId) {
  const c = String(orderId || '').replace(/^#/, '').trim().toLowerCase();
  if (!c) return true;
  return (
    c.startsWith('item_') ||
    c.startsWith('item-') ||
    c.startsWith('ebay_') ||
    c.startsWith('order_') ||
    c.startsWith('order-') ||
    c.startsWith('temp_') ||
    c.length < 8
  );
}

function isSameEbayAccount(doc, order) {
  const docUser = String(doc?.cuenta_ebay_username || '').trim().toLowerCase();
  const ordUser = String(order?.cuenta_ebay_username || '').trim().toLowerCase();
  if (docUser && ordUser) return docUser === ordUser;
  const docLabel = String(doc?.cuenta_ebay || '').trim().toLowerCase();
  const ordLabel = String(order?.cuenta_ebay || '').trim().toLowerCase();
  if (docLabel && ordLabel) return docLabel === ordLabel;
  return true;
}

function isWithinDays(dateA, dateB, maxDays = 14) {
  if (!dateA || !dateB) return true;
  const msA = Date.parse(dateA);
  const msB = Date.parse(dateB);
  if (!Number.isFinite(msA) || !Number.isFinite(msB)) return true;
  return Math.abs(msA - msB) <= maxDays * 86400 * 1000;
}

function mergeOrderHistory(existingList, ...candidates) {
  const set = new Set(
    (Array.isArray(existingList) ? existingList : [])
      .map((x) => String(x || '').trim())
      .filter(Boolean)
  );
  for (const c of candidates) {
    const clean = String(c || '').trim();
    if (clean) set.add(clean);
  }
  return Array.from(set);
}

/**
 * Busca una compra existente en `compras_ebay` usando solo queries de 1 campo
 * (sin índices compuestos requeridos en Firestore):
 *   1. docId exacto (`ebay_{orderId}_{itemId}`)
 *   2. IDs legacy (`ebay_{orderId}`, `ebay_{orderId}_item_1`)
 *   3. `orderId == order.orderId`
 *   4. `orderLineItemId == order.orderLineItemId` (inmutable de impago -> pagado)
 *   5. `orderIds_historicos ARRAY_CONTAINS order.orderId`
 *   6. Fallback controlado por `itemId` para órdenes viejas sin pagar / ID temporal / stub de extensión
 */
async function findExistingCompra(env, order) {
  const primaryId = buildCompraDocId(order.orderId, order.itemId);
  const direct = await getDocument(env, `compras_ebay/${primaryId}`);
  if (direct) return direct;

  if (order.orderId) {
    const safeOrder = String(order.orderId).replace(/[^a-zA-Z0-9_-]/g, '_');
    const legacyIds = [`ebay_${safeOrder}`, `ebay_${safeOrder}_item_1`].filter((id) => id !== primaryId);
    for (const candId of legacyIds) {
      const legacy = await getDocument(env, `compras_ebay/${candId}`);
      if (legacy) return legacy;
    }

    const byOrder = await runQuery(env, {
      from: [{ collectionId: 'compras_ebay' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'orderId' },
          op: 'EQUAL',
          value: { stringValue: String(order.orderId).trim() },
        },
      },
      limit: 10,
    });

    if (byOrder.length > 0) {
      const rawItem = cleanNumericItemId(order.itemId);
      const exactLine = order.orderLineItemId
        ? byOrder.find((d) => d.orderLineItemId && d.orderLineItemId === order.orderLineItemId)
        : null;
      if (exactLine) return exactLine;
      const exact = rawItem
        ? byOrder.find((d) => cleanNumericItemId(d.itemId) === rawItem)
        : null;
      if (exact) return exact;
      if (byOrder.length === 1) return byOrder[0];
      const oTitle = String(order.titulo || '').trim().toLowerCase();
      return (
        byOrder.find((d) => {
          const dTitle = String(d.titulo || '').trim().toLowerCase();
          return dTitle && oTitle && (dTitle === oTitle || dTitle.includes(oTitle.slice(0, 20)));
        }) || byOrder[0]
      );
    }
  }

  // 4. Match exacto por OrderLineItemID (no cambia al pagar en eBay)
  if (order.orderLineItemId) {
    const byLineItem = await runQuery(env, {
      from: [{ collectionId: 'compras_ebay' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'orderLineItemId' },
          op: 'EQUAL',
          value: { stringValue: String(order.orderLineItemId).trim() },
        },
      },
      limit: 10,
    });
    const eligible = byLineItem.filter((d) => !d.es_lote_dividido);
    if (eligible.length > 0) {
      eligible.sort((a, b) => {
        const score = (x) =>
          (x.inventario_id || x.estado === 'en_inventario' ? 100 : 0) +
          (x.tracking_usa ? 20 : 0) +
          (!x.sin_pagar && !isTempOrderId(x.orderId) ? 10 : 0);
        return score(b) - score(a);
      });
      return eligible[0];
    }
  }

  // 5. Match por historial de orderIds (evita recrear una orden cuyo ID ya cambió antes)
  if (order.orderId && !isTempOrderId(order.orderId)) {
    const byHistory = await runQuery(env, {
      from: [{ collectionId: 'compras_ebay' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'orderIds_historicos' },
          op: 'ARRAY_CONTAINS',
          value: { stringValue: String(order.orderId).trim() },
        },
      },
      limit: 5,
    });
    const rawItem = cleanNumericItemId(order.itemId);
    const matchedHist = byHistory.find(
      (d) => !d.es_lote_dividido && (!rawItem || cleanNumericItemId(d.itemId) === rawItem)
    );
    if (matchedHist) return matchedHist;
  }

  // 6. Fallback controlado por itemId para reconciliar una compra previa sin pagar o con ID temporal
  const rawItem = cleanNumericItemId(order.itemId);
  if (isValidNumericItemId(rawItem)) {
    const byItem = await runQuery(env, {
      from: [{ collectionId: 'compras_ebay' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'itemId' },
          op: 'EQUAL',
          value: { stringValue: rawItem },
        },
      },
      limit: 10,
    });

    const candidates = byItem.filter((d) => {
      if (d.es_lote_dividido) return false;
      if (!isSameEbayAccount(d, order)) return false;
      // Si ambos tienen OrderLineItemID distinto, son 2 compras diferentes de la misma publicación
      if (d.orderLineItemId && order.orderLineItemId && d.orderLineItemId !== order.orderLineItemId) {
        return false;
      }
      const docIsUnpaid = Boolean(d.sin_pagar) || d.estado_pago === 'pendiente';
      const docHasTempOrder = isTempOrderId(d.orderId);
      const isLegacyExtStub =
        !d.orderLineItemId &&
        !d.tracking_usa &&
        !d.inventario_id &&
        d.origen_sync !== 'ebay_api' &&
        d.estado !== 'en_inventario' &&
        isWithinDays(d.fecha_compra, order.fecha_compra, 14);
      return docIsUnpaid || docHasTempOrder || (!order.sin_pagar && isLegacyExtStub);
    });

    if (candidates.length > 0) {
      candidates.sort((a, b) => {
        const score = (x) =>
          (x.inventario_id || x.estado === 'en_inventario' ? 100 : 0) +
          (x.tracking_usa ? 20 : 0) +
          (x.sin_pagar || x.estado_pago === 'pendiente' ? 10 : 0) +
          (isTempOrderId(x.orderId) ? 5 : 0);
        return score(b) - score(a);
      });
      return candidates[0];
    }
  }

  return null;
}

/**
 * Fusiona y elimina duplicados viejos (sin pagar / ID temporal / mismo OrderLineItemID)
 * que hayan quedado colados para la misma orden ya pagada.
 * Usa únicamente queries de 1 campo para no requerir índices compuestos en Firestore.
 */
async function cleanupSupersededDuplicates(env, survivor, order) {
  if (!survivor || !survivor.id || order.sin_pagar) return 0;

  const rawItem = cleanNumericItemId(order.itemId || survivor.itemId);
  const candidatesMap = new Map();

  if (order.orderLineItemId) {
    const byLine = await runQuery(env, {
      from: [{ collectionId: 'compras_ebay' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'orderLineItemId' },
          op: 'EQUAL',
          value: { stringValue: String(order.orderLineItemId).trim() },
        },
      },
      limit: 10,
    });
    for (const d of byLine) {
      if (d && d.id && d.id !== survivor.id) candidatesMap.set(d.id, d);
    }
  }

  if (isValidNumericItemId(rawItem)) {
    const byItem = await runQuery(env, {
      from: [{ collectionId: 'compras_ebay' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'itemId' },
          op: 'EQUAL',
          value: { stringValue: rawItem },
        },
      },
      limit: 10,
    });
    for (const d of byItem) {
      if (d && d.id && d.id !== survivor.id) candidatesMap.set(d.id, d);
    }
  }

  if (candidatesMap.size === 0) return 0;

  const survivorPatch = {};
  let mergedHistory = mergeOrderHistory(survivor.orderIds_historicos);
  let historyChanged = false;
  let deletedCount = 0;

  for (const dup of candidatesMap.values()) {
    if (dup.es_lote_dividido) continue;
    // Nunca borrar automáticamente si el duplicado ya tiene vínculo a inventario o taller
    if (dup.inventario_id || dup.estado === 'en_inventario' || dup.en_taller) continue;
    if (!isSameEbayAccount(dup, survivor)) continue;

    const sameLineItem = Boolean(
      order.orderLineItemId && dup.orderLineItemId && dup.orderLineItemId === order.orderLineItemId
    );
    const diffLineItem = Boolean(
      order.orderLineItemId && dup.orderLineItemId && dup.orderLineItemId !== order.orderLineItemId
    );
    if (diffLineItem) continue;

    const dupIsUnpaid = Boolean(dup.sin_pagar) || dup.estado_pago === 'pendiente';
    const dupHasTempOrder = isTempOrderId(dup.orderId);

    // Solo auto-borrar si es exactamente el mismo OrderLineItemID o si el viejo es claramente impago / ID temporal
    if (!sameLineItem && !dupIsUnpaid && !dupHasTempOrder) continue;

    // Preservar cualquier dato útil que le falte al sobreviviente antes de borrar el viejo
    const dupCleanTrk = cleanTrackingNumber(dup.tracking_usa);
    const survCleanTrk = cleanTrackingNumber(survivorPatch.tracking_usa ?? survivor.tracking_usa);
    if (dupCleanTrk && !survCleanTrk) {
      survivorPatch.tracking_usa = dupCleanTrk;
      survivorPatch.courier_usa = dup.courier_usa || survivor.courier_usa || 'usps';
    }
    if (dup.tracking_id && !survivor.tracking_id && !survivorPatch.tracking_id) {
      survivorPatch.tracking_id = dup.tracking_id;
    }
    if (dup.foto_url && !survivor.foto_url && !survivorPatch.foto_url) {
      survivorPatch.foto_url = dup.foto_url;
    }
    if (dup.cuenta_ebay && !survivor.cuenta_ebay && !survivorPatch.cuenta_ebay) {
      survivorPatch.cuenta_ebay = dup.cuenta_ebay;
      survivorPatch.cuenta_ebay_username = dup.cuenta_ebay_username || '';
    }

    const oldOrd = String(dup.orderId || '').trim();
    if (oldOrd && oldOrd !== String(survivor.orderId || '').trim()) {
      const nextHist = mergeOrderHistory(mergedHistory, oldOrd);
      if (nextHist.length !== mergedHistory.length) {
        mergedHistory = nextHist;
        historyChanged = true;
      }
    }

    const deleted = await deleteDocument(env, `compras_ebay/${dup.id}`);
    if (deleted) {
      deletedCount++;
    }
  }

  if (historyChanged) {
    survivorPatch.orderIds_historicos = mergedHistory;
  }
  if (Object.keys(survivorPatch).length > 0) {
    survivorPatch.fecha_actualizacion = tsNow();
    await patchDocument(env, `compras_ebay/${survivor.id}`, survivorPatch);
  }

  return deletedCount;
}

/**
 * Asegura que exista un paquete en `trackings` cuando llega un `tracking_usa` válido.
 * Retorna `{ trackingId, created }`.
 */
async function ensureTrackingForCompra(env, compraId, order, existingTrackingId = null) {
  const cleanUsa = cleanTrackingNumber(order.tracking_usa);
  if (!cleanUsa) return { trackingId: existingTrackingId || null, created: false };

  const itemEntry = {
    id: `ebay_${compraId}`,
    tipo: 'laptop',
    nombre: order.titulo || 'Artículo eBay',
    modelo: '',
    costo: Number(order.precio) || 0,
  };

  if (existingTrackingId) {
    const existingTrk = await getDocument(env, `trackings/${existingTrackingId}`);
    if (existingTrk) {
      return { trackingId: existingTrk.id, created: false };
    }
  }

  const byUsa = await runQuery(env, {
    from: [{ collectionId: 'trackings' }],
    where: {
      fieldFilter: {
        field: { fieldPath: 'tracking_usa' },
        op: 'EQUAL',
        value: { stringValue: cleanUsa },
      },
    },
    limit: 1,
  });

  if (byUsa.length > 0) {
    const existingTrk = byUsa[0];
    const currentItems = Array.isArray(existingTrk.items) ? existingTrk.items : [];
    const already = currentItems.some((it) => it && (it.id === itemEntry.id || it.id === compraId));
    if (!already) {
      await patchDocument(env, `trackings/${existingTrk.id}`, {
        items: [...currentItems, itemEntry],
        fecha_actualizacion: tsNow(),
      });
    }
    return { trackingId: existingTrk.id, created: false };
  }

  const newTrk = await createDocument(env, 'trackings', {
    tracking_usa: cleanUsa,
    courier_usa: order.courier_usa || 'usps',
    prealertado: false,
    fecha_prealerta: null,
    casillero_cuenta: '',
    tracking_vzla: '',
    courier_vzla: 'liberty',
    courier_vzla_otro: '',
    estado: 'por_prealertar',
    items: [itemEntry],
    cuenta_ebay: order.cuenta_ebay || '',
    notas: `Importado automáticamente vía eBay API (${order.cuenta_ebay || 'eBay'}).\nOrden: #${order.orderId || 'S/N'}\nArtículo: ${order.titulo || 'Artículo'}`,
    fecha_creacion: tsNow(),
    fecha_actualizacion: tsNow(),
  });

  return { trackingId: newTrk.id, created: true };
}

/**
 * Fase A: Sincronización multi-cuenta con eBay Trading API (`GetOrders`).
 */
async function syncEbayAccounts(env, config, { days = DEFAULT_INITIAL_LOOKBACK_DAYS, forceFull = false, deadlineMs }) {
  const summary = {
    cuentasProcesadas: 0,
    ordenesLeidas: 0,
    comprasCreadas: 0,
    comprasActualizadas: 0,
    duplicadosEliminados: 0,
    trackingsCreados: 0,
    errores: [],
    eventos: [],
  };

  const accounts = Object.values(config.accounts || {}).filter((a) => a && a.enabled !== false);
  if (accounts.length === 0) {
    return summary;
  }

  const nowIso = new Date().toISOString();

  for (const account of accounts) {
    if (Date.now() > deadlineMs) {
      summary.errores.push({ cuenta: account.username, error: 'Tiempo máximo alcanzado (se retomará en próximo cron)' });
      break;
    }

    summary.cuentasProcesadas++;
    try {
      const { accessToken } = await getValidAccountAccessToken(account, env);

      const lookbackDays = Math.max(1, Math.min(90, Number(days) || DEFAULT_INITIAL_LOOKBACK_DAYS));
      let modTimeFrom;
      if (!forceFull && account.lastSyncAt) {
        const lastMs = Date.parse(account.lastSyncAt);
        modTimeFrom = Number.isFinite(lastMs)
          ? new Date(Math.max(0, lastMs - OVERLAP_MS)).toISOString()
          : new Date(Date.now() - lookbackDays * 86400 * 1000).toISOString();
      } else {
        modTimeFrom = new Date(Date.now() - lookbackDays * 86400 * 1000).toISOString();
      }

      const items = await fetchBuyerOrdersFromEbay({
        accessToken,
        modTimeFrom,
        modTimeTo: nowIso,
        accountMeta: { label: account.label, username: account.username },
      });

      summary.ordenesLeidas += items.length;

      for (const order of items) {
        if (Date.now() > deadlineMs) break;

        const existing = await findExistingCompra(env, order);

        if (!existing) {
          const docId = buildCompraDocId(order.orderId, order.itemId);
          const { trackingId, created: trkCreated } = await ensureTrackingForCompra(env, docId, order, null);
          const fotoUrl = Date.now() < deadlineMs - 1000
            ? await fetchEbayItemPhotoUrl(accessToken, order.itemId)
            : '';

          const newDocData = {
            orderId: order.orderId,
            orderLineItemId: order.orderLineItemId || '',
            transactionId: order.transactionId || '',
            itemId: order.itemId,
            titulo: order.titulo,
            precio: order.precio,
            fecha_compra: order.fecha_compra,
            vendedor: order.vendedor,
            foto_url: fotoUrl,
            item_url: order.item_url,
            tracking_usa: order.tracking_usa,
            courier_usa: order.courier_usa,
            shipping_status: order.shipping_status,
            tracking_usa_ultimo_estado: order.tracking_usa_ultimo_estado,
            isDelivered: Boolean(order.isDelivered),
            tracking_usa_entregado: Boolean(order.isDelivered),
            sin_pagar: Boolean(order.sin_pagar),
            estado_pago: order.estado_pago || (order.sin_pagar ? 'pendiente' : 'pagado'),
            tracking_id: trackingId || '',
            cuenta_ebay: order.cuenta_ebay,
            cuenta_ebay_username: order.cuenta_ebay_username,
            estado: 'pendiente',
            origen_sync: 'ebay_api',
            fecha_sincronizacion: tsNow(),
            fecha_actualizacion: tsNow(),
          };
          await createDocument(env, 'compras_ebay', newDocData, docId);

          summary.comprasCreadas++;
          if (!order.sin_pagar && Date.now() < deadlineMs - 1000) {
            try {
              const delCount = await cleanupSupersededDuplicates(
                env,
                { id: docId, ...newDocData },
                order
              );
              summary.duplicadosEliminados += delCount;
            } catch (dupErr) {
              summary.errores.push({
                cuenta: account.username,
                error: `Limpieza duplicados (${order.orderId}): ${dupErr.message}`,
              });
            }
          }
          if (trkCreated) {
            summary.trackingsCreados++;
            summary.eventos.push({
              tipo: 'nuevo_tracking_sin_prealertar',
              trackingId,
              trackingUsa: order.tracking_usa,
              courierUsa: order.courier_usa,
              orderId: order.orderId,
              titulo: order.titulo,
              ebayUrl: order.item_url || '',
              cuentaEbay: order.cuenta_ebay,
            });
          }
          continue;
        }

        // Diff-only update: solo escribir si cambió algo relevante
        const patch = {};
        const oldOrderId = String(existing.orderId || '').trim();
        const newOrderId = String(order.orderId || '').trim();
        const orderIdChanged = Boolean(newOrderId && newOrderId !== oldOrderId);
        const nuevoSinPagar = Boolean(order.sin_pagar);
        const transitionedToPaid = Boolean(existing.sin_pagar) && !nuevoSinPagar;

        // Si eBay cambió el orderId al pagar (o era placeholder temporal), actualizar in-place y guardar historial
        if (orderIdChanged && !existing.es_lote_dividido) {
          patch.orderId = newOrderId;
          if (oldOrderId) {
            patch.orderId_anterior = oldOrderId;
            patch.orderIds_historicos = mergeOrderHistory(existing.orderIds_historicos, oldOrderId);
          }
        }
        if (order.orderLineItemId && order.orderLineItemId !== existing.orderLineItemId) {
          patch.orderLineItemId = order.orderLineItemId;
        }
        if (order.transactionId && order.transactionId !== existing.transactionId) {
          patch.transactionId = order.transactionId;
        }
        // Actualizar precio final si cambió al pagar (tax/envío) o si se actualizó la orden (excepto lotes divididos)
        if (
          !existing.es_lote_dividido &&
          (orderIdChanged || transitionedToPaid) &&
          Number(order.precio) > 0 &&
          Math.abs(Number(order.precio) - Number(existing.precio || 0)) >= 0.01
        ) {
          patch.precio = Number(order.precio);
        }

        const hadTracking = Boolean(cleanTrackingNumber(existing.tracking_usa));
        const newCleanUsa = cleanTrackingNumber(order.tracking_usa);

        if (newCleanUsa && !hadTracking) {
          patch.tracking_usa = newCleanUsa;
          patch.courier_usa = order.courier_usa || existing.courier_usa || 'usps';
        }
        if (order.tracking_usa_ultimo_estado && order.tracking_usa_ultimo_estado !== existing.tracking_usa_ultimo_estado) {
          patch.tracking_usa_ultimo_estado = order.tracking_usa_ultimo_estado;
        }
        if (order.isDelivered && !existing.isDelivered) {
          patch.isDelivered = true;
          patch.shipping_status = 'delivered';
          patch.tracking_usa_entregado = true;
        } else if (order.shipping_status === 'shipped' && existing.shipping_status === 'pendiente') {
          patch.shipping_status = 'shipped';
        }
        if (order.cuenta_ebay && !existing.cuenta_ebay) {
          patch.cuenta_ebay = order.cuenta_ebay;
          patch.cuenta_ebay_username = order.cuenta_ebay_username;
        }
        if (Boolean(existing.sin_pagar) !== nuevoSinPagar) {
          patch.sin_pagar = nuevoSinPagar;
          patch.estado_pago = nuevoSinPagar ? 'pendiente' : 'pagado';
        }
        if (!existing.foto_url && order.itemId && Date.now() < deadlineMs - 1000) {
          const fotoUrl = await fetchEbayItemPhotoUrl(accessToken, order.itemId);
          if (fotoUrl) {
            patch.foto_url = fotoUrl;
          }
        }

        // Si ahora tiene tracking_usa y aún no tiene tracking_id (y no está descartado/en taller), crear paquete
        if (newCleanUsa && !existing.tracking_id && existing.estado !== 'descartado' && !existing.en_taller) {
          const { trackingId, created: trkCreated } = await ensureTrackingForCompra(env, existing.id, order, null);
          if (trackingId) {
            patch.tracking_id = trackingId;
          }
          if (trkCreated) {
            summary.trackingsCreados++;
            summary.eventos.push({
              tipo: 'nuevo_tracking_sin_prealertar',
              trackingId,
              trackingUsa: newCleanUsa,
              courierUsa: order.courier_usa || 'usps',
              orderId: order.orderId,
              titulo: existing.titulo || order.titulo,
              ebayUrl: existing.item_url || order.item_url || '',
              cuentaEbay: existing.cuenta_ebay || order.cuenta_ebay,
            });
          }
        }

        if (Object.keys(patch).length > 0) {
          patch.fecha_sincronizacion = tsNow();
          patch.fecha_actualizacion = tsNow();
          await patchDocument(env, `compras_ebay/${existing.id}`, patch);
          summary.comprasActualizadas++;

          // Si el orderId cambió y la compra ya estaba vinculada a inventario, propagar el nuevo order_id
          if (patch.orderId && existing.inventario_id) {
            try {
              const invCol = existing.tipo_inventario === 'componente' ? 'componentes' : 'laptops';
              await patchDocument(env, `${invCol}/${existing.inventario_id}`, {
                order_id: patch.orderId,
              });
            } catch (_) {}
          }
        }

        // Auto-limpiar duplicados viejos cuando la orden cambió de ID, pasó a pagada o en forceFull
        if (
          !nuevoSinPagar &&
          (orderIdChanged || transitionedToPaid || forceFull) &&
          Date.now() < deadlineMs - 1000
        ) {
          try {
            const delCount = await cleanupSupersededDuplicates(
              env,
              { ...existing, ...patch, id: existing.id },
              order
            );
            summary.duplicadosEliminados += delCount;
          } catch (dupErr) {
            summary.errores.push({
              cuenta: account.username,
              error: `Limpieza duplicados (${order.orderId}): ${dupErr.message}`,
            });
          }
        }
      }

      account.lastSyncAt = nowIso;
      account.lastStatus = 'ok';
      account.lastError = null;
    } catch (err) {
      account.lastStatus = 'error';
      account.lastError = err.message;
      summary.errores.push({ cuenta: account.username, error: err.message });
    }
  }

  return summary;
}

/**
 * Fase B: Sincronización de paquetes activos contra Liberty Express y API oficial de Zoom.
 */
async function syncActiveCouriers(env, { deadlineMs }) {
  const summary = {
    paquetesActivos: 0,
    paquetesConsultados: 0,
    paquetesActualizados: 0,
    nuevasGuiasVzla: 0,
    disponiblesAgencia: 0,
    entregadosTaller: 0,
    omitidosPorTiempo: 0,
    errores: [],
    eventos: [],
  };

  // Leer solo trackings que NO estén ya_recogido (ahorra lecturas en Firebase Spark)
  const activos = await runQuery(env, {
    from: [{ collectionId: 'trackings' }],
    where: {
      fieldFilter: {
        field: { fieldPath: 'estado' },
        op: 'NOT_EQUAL',
        value: { stringValue: 'ya_recogido' },
      },
    },
    limit: 80,
  });

  const candidatos = activos
    .filter((t) => {
      if (!t || t.estado === 'ya_recogido' || t.en_taller) return false;
      if (esEstadoEntregado(t.tracking_vzla_ultimo_estado)) return false;
      return Boolean(cleanTrackingNumber(t.tracking_usa) || cleanTrackingNumber(t.tracking_vzla));
    })
    // Priorizar los que llevan más tiempo sin ser consultados (round-robin automático entre ejecuciones)
    .sort((a, b) => {
      const ta = a.ultima_consulta_courier ? Date.parse(a.ultima_consulta_courier) || 0 : 0;
      const tb = b.ultima_consulta_courier ? Date.parse(b.ultima_consulta_courier) || 0 : 0;
      return ta - tb;
    });

  summary.paquetesActivos = candidatos.length;

  for (let i = 0; i < candidatos.length; i++) {
    if (Date.now() > deadlineMs) {
      summary.omitidosPorTiempo = candidatos.length - i;
      break;
    }

    const trk = candidatos[i];
    const cleanUsa = cleanTrackingNumber(trk.tracking_usa);
    const cleanVzla = cleanTrackingNumber(trk.tracking_vzla);
    summary.paquetesConsultados++;

    try {
      const res = await queryMultiCourierServer(trk);
      const nowIso = new Date().toISOString();

      if (!res || !res.success) {
        summary.errores.push({
          trackingId: trk.id,
          guide: cleanVzla || cleanUsa,
          error: res?.error || 'Error consultando courier',
        });
        continue;
      }

      if (!res.found) {
        // Actualizar solo marca de consulta si llevaba más de 6h o nunca tuvo marca (minimiza escrituras)
        continue;
      }

      const patchTrk = {};
      const courierDetectado = res.courier || trk.courier_vzla || 'liberty';

      if (res.courier && trk.courier_vzla !== res.courier) {
        patchTrk.courier_vzla = res.courier;
      }

      if (res.isInMiami || res.isTransitoVzla || res.isDelivered || res.isDisponible) {
        if (!trk.prealertado) patchTrk.prealertado = true;
        if (!trk.tracking_usa_entregado) patchTrk.tracking_usa_entregado = true;
      } else if (res.isPrealertOnly) {
        if (!trk.prealertado) patchTrk.prealertado = true;
        if (trk.estado === 'por_prealertar') patchTrk.estado = 'prealertado';
        if (res.trackingVzla && res.trackingVzla.startsWith('WRTMP-') && !trk.prealerta_id) {
          patchTrk.prealerta_id = res.trackingVzla;
        }
      }

      const tieneGuiaTemporal = Boolean(cleanVzla && cleanVzla.startsWith('WRTMP-'));
      const esNuevaDefinitiva = Boolean(res.trackingVzla && !res.trackingVzla.startsWith('WRTMP-'));
      if ((!cleanVzla && res.trackingVzla) || (tieneGuiaTemporal && esNuevaDefinitiva)) {
        patchTrk.tracking_vzla = res.trackingVzla;
        patchTrk.courier_vzla = courierDetectado;
        patchTrk.auto_detectado_vzla = true;
        patchTrk.prealertado = true;
        if (tieneGuiaTemporal) patchTrk.prealerta_id = cleanVzla;
        summary.nuevasGuiasVzla++;
      }

      if (res.ultimoEstado && res.ultimoEstado !== trk.tracking_vzla_ultimo_estado) {
        patchTrk.tracking_vzla_ultimo_estado = res.ultimoEstado;
      }
      if (res.fechaEstado && res.fechaEstado !== trk.tracking_vzla_fecha_estado) {
        patchTrk.tracking_vzla_fecha_estado = res.fechaEstado;
      }
      if (courierDetectado === 'zoom') {
        if (res.costoBcvUsd && res.costoBcvUsd !== trk.zoom_costo_bcv_usd) {
          patchTrk.zoom_costo_bcv_usd = res.costoBcvUsd;
        }
        if (res.pagoCompleto !== undefined && Boolean(res.pagoCompleto) !== Boolean(trk.zoom_pagado)) {
          patchTrk.zoom_pagado = Boolean(res.pagoCompleto);
        }
      }

      let pasoADisponible = false;
      if (res.isDelivered && trk.estado !== 'ya_recogido') {
        patchTrk.estado = 'ya_recogido';
        patchTrk.en_taller = true;
        patchTrk.tracking_vzla_entregado = true;
        patchTrk.fecha_recogido = tsNow();
        summary.entregadosTaller++;
      } else if (res.isDisponible && trk.estado !== 'disponible_agencia' && trk.estado !== 'ya_recogido') {
        patchTrk.estado = 'disponible_agencia';
        if (!trk.alerta_disponible_enviada) {
          patchTrk.alerta_disponible_enviada = true;
          pasoADisponible = true;
        }
        summary.disponiblesAgencia++;
      } else if (
        res.isTransitoVzla &&
        trk.estado !== 'transito_vzla' &&
        trk.estado !== 'disponible_agencia' &&
        trk.estado !== 'ya_recogido'
      ) {
        patchTrk.estado = 'transito_vzla';
      } else if (
        res.isInMiami &&
        trk.estado !== 'en_miami' &&
        trk.estado !== 'transito_vzla' &&
        trk.estado !== 'disponible_agencia' &&
        trk.estado !== 'ya_recogido'
      ) {
        patchTrk.estado = 'en_miami';
      }

      if (Object.keys(patchTrk).length > 0) {
        patchTrk.ultima_consulta_courier = nowIso;
        patchTrk.fecha_actualizacion = tsNow();
        await patchDocument(env, `trackings/${trk.id}`, patchTrk);
        summary.paquetesActualizados++;

        // Propagar cambios clave a compras_ebay vinculadas (solo las que apunten a este tracking_id)
        const comprasLinked = await runQuery(env, {
          from: [{ collectionId: 'compras_ebay' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'tracking_id' },
              op: 'EQUAL',
              value: { stringValue: trk.id },
            },
          },
          limit: 10,
        });

        for (const c of comprasLinked) {
          const patchCompra = {};
          if (patchTrk.prealertado && !c.prealertado) patchCompra.prealertado = true;
          if (patchTrk.courier_vzla && c.courier_vzla !== patchTrk.courier_vzla) {
            patchCompra.courier_vzla = patchTrk.courier_vzla;
          }
          if (patchTrk.tracking_vzla && c.tracking_vzla !== patchTrk.tracking_vzla) {
            patchCompra.tracking_vzla = patchTrk.tracking_vzla;
            patchCompra.auto_detectado_vzla = true;
          }
          if (patchTrk.tracking_vzla_ultimo_estado) {
            patchCompra.tracking_vzla_ultimo_estado = patchTrk.tracking_vzla_ultimo_estado;
          }
          if (patchTrk.tracking_vzla_fecha_estado) {
            patchCompra.tracking_vzla_fecha_estado = patchTrk.tracking_vzla_fecha_estado;
          }
          if (patchTrk.zoom_costo_bcv_usd) patchCompra.zoom_costo_bcv_usd = patchTrk.zoom_costo_bcv_usd;
          if (patchTrk.zoom_pagado !== undefined) patchCompra.zoom_pagado = patchTrk.zoom_pagado;
          if (patchTrk.en_taller) patchCompra.en_taller = true;
          if (patchTrk.tracking_usa_entregado) {
            patchCompra.tracking_usa_entregado = true;
            patchCompra.isDelivered = true;
            patchCompra.shipping_status = 'delivered';
          }
          if (Object.keys(patchCompra).length > 0) {
            patchCompra.fecha_actualizacion = tsNow();
            await patchDocument(env, `compras_ebay/${c.id}`, patchCompra);
          }
        }

        if (pasoADisponible) {
          const enrichedItems = [];
          if (comprasLinked.length > 0) {
            for (const c of comprasLinked) {
              const cleanItemId = String(c.itemId || '').replace(/_u[0-9]+$/, '').trim();
              const ebayUrl =
                c.item_url ||
                (/^\d{9,16}$/.test(cleanItemId) ? `https://www.ebay.com/itm/${cleanItemId}` : '');
              const inventarioId = c.inventario_id || null;
              const tipoInventario = c.tipo_inventario === 'componente' ? 'componente' : 'laptop';
              let nombreInventario = null;

              if (inventarioId) {
                try {
                  const invCol = tipoInventario === 'componente' ? 'componentes' : 'laptops';
                  const invDoc = await getDocument(env, `${invCol}/${inventarioId}`);
                  if (invDoc) {
                    nombreInventario =
                      invDoc.nombre ||
                      `${invDoc.marca || ''} ${invDoc.modelo || ''}`.trim() ||
                      null;
                  }
                } catch (_) {}
              }

              enrichedItems.push({
                nombre: c.titulo || 'Laptop Smartbits',
                nombreInventario,
                inventarioId,
                tipoInventario,
                ebayUrl,
                orderId: c.orderId || '',
                cuentaEbay: c.cuenta_ebay || '',
              });
            }
          } else if (Array.isArray(trk.items)) {
            for (const it of trk.items) {
              const isInvId = it?.id && !String(it.id).startsWith('ebay_') && !String(it.id).startsWith('custom_');
              enrichedItems.push({
                nombre: it?.nombre || 'Artículo Smartbits',
                nombreInventario: null,
                inventarioId: isInvId ? it.id : null,
                tipoInventario: it?.tipo === 'componente' ? 'componente' : 'laptop',
                ebayUrl: '',
                orderId: '',
                cuentaEbay: trk.cuenta_ebay || '',
              });
            }
          }

          summary.eventos.push({
            tipo: 'disponible_agencia',
            trackingId: trk.id,
            courier: courierDetectado,
            trackingVzla: patchTrk.tracking_vzla || cleanVzla || null,
            trackingUsa: cleanUsa || null,
            sucursal: res.sucursal || null,
            costoBcvUsd: patchTrk.zoom_costo_bcv_usd ?? trk.zoom_costo_bcv_usd ?? null,
            pagoCompleto: patchTrk.zoom_pagado ?? Boolean(trk.zoom_pagado),
            zoomTrackingUrl: trk.zoom_tracking_url || '',
            items: enrichedItems,
          });
        }
      }
    } catch (err) {
      summary.errores.push({
        trackingId: trk.id,
        guide: cleanVzla || cleanUsa,
        error: err.message,
      });
    }
  }

  return summary;
}

/**
 * Punto de entrada del cron / botón manual `/api/ebay/sync-all`.
 */
export async function runUnifiedSync({
  env = process.env,
  mode = 'all',
  days = DEFAULT_INITIAL_LOOKBACK_DAYS,
  forceFull = false,
} = {}) {
  const startedAt = Date.now();
  const deadlineMs = startedAt + MAX_RUNTIME_MS;
  const normalizedMode = ['all', 'ebay', 'couriers'].includes(mode) ? mode : 'all';

  const config = await loadEbayConfig(env);
  let ebaySummary = null;
  let couriersSummary = null;

  if (normalizedMode === 'all' || normalizedMode === 'ebay') {
    ebaySummary = await syncEbayAccounts(env, config, { days, forceFull, deadlineMs });
  }

  if ((normalizedMode === 'all' || normalizedMode === 'couriers') && Date.now() < deadlineMs) {
    couriersSummary = await syncActiveCouriers(env, { deadlineMs });
  }

  const eventos = [
    ...(ebaySummary?.eventos || []),
    ...(couriersSummary?.eventos || []),
  ];

  const hookResult = await dispatchLogisticsEvents(eventos, env, config.telegramConfig);

  const durationMs = Date.now() - startedAt;
  const runSummary = {
    mode: normalizedMode,
    durationMs,
    ebay: ebaySummary
      ? {
          cuentasProcesadas: ebaySummary.cuentasProcesadas,
          ordenesLeidas: ebaySummary.ordenesLeidas,
          comprasCreadas: ebaySummary.comprasCreadas,
          comprasActualizadas: ebaySummary.comprasActualizadas,
          duplicadosEliminados: ebaySummary.duplicadosEliminados,
          trackingsCreados: ebaySummary.trackingsCreados,
          errores: ebaySummary.errores,
        }
      : null,
    couriers: couriersSummary
      ? {
          paquetesActivos: couriersSummary.paquetesActivos,
          paquetesConsultados: couriersSummary.paquetesConsultados,
          paquetesActualizados: couriersSummary.paquetesActualizados,
          nuevasGuiasVzla: couriersSummary.nuevasGuiasVzla,
          disponiblesAgencia: couriersSummary.disponiblesAgencia,
          entregadosTaller: couriersSummary.entregadosTaller,
          omitidosPorTiempo: couriersSummary.omitidosPorTiempo,
          errores: couriersSummary.errores,
        }
      : null,
    eventosCount: eventos.length,
    notificationsHook: hookResult,
  };

  // Persistir metadata/tokens renovados en 1 sola escritura si hubo sync de eBay o hubo cambios
  config.lastRunAt = new Date().toISOString();
  config.lastRunSummary = {
    mode: normalizedMode,
    durationMs,
    comprasCreadas: ebaySummary?.comprasCreadas || 0,
    comprasActualizadas: ebaySummary?.comprasActualizadas || 0,
    duplicadosEliminados: ebaySummary?.duplicadosEliminados || 0,
    paquetesActualizados: couriersSummary?.paquetesActualizados || 0,
    eventosCount: eventos.length,
  };
  await saveEbayConfig(config, env);

  return {
    ...runSummary,
    eventos,
  };
}
