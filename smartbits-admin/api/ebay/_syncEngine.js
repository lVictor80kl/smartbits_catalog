// smartbits-admin/api/ebay/_syncEngine.js
// Motor unificado de sincronización incremental eBay (multi-cuenta) + Couriers (Liberty / Zoom)
// Diseñado para consumo mínimo en Vercel Hobby (<8.5s) y Firebase Spark (diff-only writes)

import {
  getDocument,
  patchDocument,
  createDocument,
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

/**
 * Busca una compra existente siguiendo las mismas reglas de deduplicación que la extensión Chrome.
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
      const rawItem = String(order.itemId || '').replace(/_u[0-9]+$/, '').trim();
      const exact = rawItem
        ? byOrder.find((d) => String(d.itemId || '').replace(/_u[0-9]+$/, '').trim() === rawItem)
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

  return null;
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

          await createDocument(
            env,
            'compras_ebay',
            {
              orderId: order.orderId,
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
            },
            docId
          );

          summary.comprasCreadas++;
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
        const nuevoSinPagar = Boolean(order.sin_pagar);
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
    paquetesActualizados: couriersSummary?.paquetesActualizados || 0,
    eventosCount: eventos.length,
  };
  await saveEbayConfig(config, env);

  return {
    ...runSummary,
    eventos,
  };
}
