import { useState, useEffect, useMemo } from 'react';
import { 
  collection, onSnapshot, query, orderBy, deleteDoc, doc, updateDoc, serverTimestamp, writeBatch 
} from 'firebase/firestore';
import { db } from '../../../firebase';
import { useNavigate } from 'react-router-dom';
import { 
  ShoppingBag, Search, ExternalLink, Trash2, 
  AlertTriangle, CheckCircle2, Clock, Package, Laptop, 
  Box, ArrowRight, DollarSign, Calendar, RefreshCw, X, ShieldAlert,
  Info, Sparkles, Filter, Check, EyeOff, RotateCcw, Link as LinkIcon,
  CheckCircle, Unlink, Layers, Edit2, Plus, Printer, Truck, MapPin,
  Copy, AlertCircle, TrendingUp, LayoutDashboard, Split,
  ChevronDown, ChevronUp, SlidersHorizontal, MoreVertical, KeyRound, Send
} from 'lucide-react';
import { 
  getTrackingUrlUsa, COURIERS_USA,
  getTrackingUrlVzla, getCourierVzlaConfig, COURIERS_VZLA,
  ESTADOS_TRACKING, getEstadoConfig,
  normalizarEstadoTracking, esEstadoEntregado, esEstadoDisponibleRetiro, formatTrackingDate,
  evaluarEstadoLogisticoItem, inferirEstadoAnteriorTaller
} from '../../../utils/couriers';
import GastosAdicionalesModal from '../../../components/GastosAdicionalesModal';
import { syncTrackingFromEbay } from '../../../utils/syncTrackingFromEbay';
import { tieneEnvioPagado } from '../../../utils/costos';
import { useCuentasCaja } from '../../../utils/useCuentasCaja';
import { sincronizarTrackingsConCouriers } from '../../../services/trackingService';
import ExtensionInstallModal from '../../../components/ExtensionInstallModal';
import EbayAccountsModal from '../../../components/EbayAccountsModal';
import TelegramLogisticaModal from '../../../components/TelegramLogisticaModal';
import ResponsiveSheet from '../../../components/ui/ResponsiveSheet';
import ActionSheet from '../../../components/ui/ActionSheet';

export default function ComprasEbay() {
  const navigate = useNavigate();
  const { tasas } = useCuentasCaja();
  const [compras, setCompras] = useState([]);
  const [showMobileKpis, setShowMobileKpis] = useState(false);
  const [showMobileFilterList, setShowMobileFilterList] = useState(false);
  const [showToolsSheet, setShowToolsSheet] = useState(false);
  const [laptops, setLaptops] = useState([]);
  const [componentes, setComponentes] = useState([]);
  const [trackings, setTrackings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterEstado, setFilterEstado] = useState('prioridad'); // 'prioridad' | 'todos' | 'pendientes' | 'sin_tracking_usa' | 'sin_prealerta' | 'retirada_sin_flete' | 'en_usa' | 'en_vzla' | 'en_taller' | 'disponibles' | 'coming_soon' | 'descartados'

  // Modales
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showEbayApiModal, setShowEbayApiModal] = useState(false);
  const [showTelegramModal, setShowTelegramModal] = useState(false);
  const [ebayOauthBanner, setEbayOauthBanner] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState({ open: false, id: null, title: '' });

  // Detectar retorno de OAuth de eBay (?ebay_oauth=ok|error|cancelled)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthStatus = params.get('ebay_oauth');
    if (!oauthStatus) return;

    if (oauthStatus === 'ok') {
      const acc = params.get('account') || '';
      const lbl = params.get('label') || acc;
      setEbayOauthBanner(`Cuenta eBay "${lbl}" (@${acc}) conectada correctamente.`);
      setShowEbayApiModal(true);
    } else if (oauthStatus === 'error') {
      const msg = params.get('msg') || 'Error autorizando eBay';
      setSyncCourierNotification(`⚠️ OAuth eBay: ${msg}`);
      setShowEbayApiModal(true);
    } else if (oauthStatus === 'cancelled') {
      setSyncCourierNotification('Autorización de eBay cancelada por el usuario.');
    }

    params.delete('ebay_oauth');
    params.delete('account');
    params.delete('label');
    params.delete('msg');
    const cleanQuery = params.toString();
    const cleanUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}`;
    window.history.replaceState({}, '', cleanUrl);
  }, []);

  // Modal para vincular manualmente a inventario existente
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [activeEbayItemForLink, setActiveEbayItemForLink] = useState(null);
  const [linkSearchTerm, setLinkSearchTerm] = useState('');
  const [linkActiveTab, setLinkActiveTab] = useState('laptops'); // 'laptops' | 'componentes' | 'directo'
  const [selectedInventoryItem, setSelectedInventoryItem] = useState(null);
  const [linkingProcessing, setLinkingProcessing] = useState(false);
  const [cleaningDuplicates, setCleaningDuplicates] = useState(false);
  const [autoLinkNotification, setAutoLinkNotification] = useState('');

  // Modal rápido para asignar / editar Tracking USA
  const [quickTrackingModal, setQuickTrackingModal] = useState({
    open: false,
    item: null,
    tracking_usa: '',
    courier_usa: 'usps',
    syncToEnvios: true
  });

  // Modal rápido para asignar / editar Tracking VZLA
  const [quickVzlaModal, setQuickVzlaModal] = useState({
    open: false,
    item: null,
    tracking_id: null,
    courier_vzla: 'liberty',
    tracking_vzla: '',
    saving: false
  });

  // Edición rápida de precio
  const [editingPriceId, setEditingPriceId] = useState(null);
  const [editingPriceVal, setEditingPriceVal] = useState('');

  // Edición rápida de Order ID de eBay
  const [editingOrderId, setEditingOrderId] = useState(null);
  const [editingOrderVal, setEditingOrderVal] = useState('');

  // Sincronización inteligente de couriers (Liberty y USA)
  const [syncingCouriers, setSyncingCouriers] = useState(false);
  const [syncCourierProgress, setSyncCourierProgress] = useState('');
  const [syncCourierNotification, setSyncCourierNotification] = useState('');

  // Modal de Gastos Adicionales / Flete (individual o en lote)
  const [gastosModalState, setGastosModalState] = useState({
    open: false,
    item: null,
    items: null,
    isBulk: false,
    collectionName: 'laptops'
  });

  // Selección múltiple para asignación masiva de flete / gastos extras en lote
  const [selectedIds, setSelectedIds] = useState([]);

  // Modal para dividir una compra de lote (2+ equipos en la misma publicación/orden)
  const [splitModalState, setSplitModalState] = useState({
    open: false,
    item: null,
    cantidad: 2,
    modo: 'equitativo', // 'equitativo' | 'manual'
    unidades: [],
    saving: false
  });

  // 1. Escuchar compras de eBay en tiempo real
  useEffect(() => {
    const q = query(collection(db, 'compras_ebay'), orderBy('fecha_sincronizacion', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const items = snapshot.docs.map(d => ({
        id: d.id,
        ...d.data()
      }));
      setCompras(items);
      setLoading(false);
    }, (error) => {
      console.warn('Error con orderBy fecha_sincronizacion, cargando sin orden:', error);
      const qFallback = query(collection(db, 'compras_ebay'));
      onSnapshot(qFallback, (snap) => {
        const items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        setCompras(items);
        setLoading(false);
      });
    });

    return () => unsubscribe();
  }, []);

  // 2. Escuchar Laptops, Componentes y Trackings en tiempo real para detección inteligente
  useEffect(() => {
    const unsubLaptops = onSnapshot(collection(db, 'laptops'), snap => {
      setLaptops(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }, err => console.warn('Error cargando laptops:', err));

    const unsubComp = onSnapshot(collection(db, 'componentes'), snap => {
      setComponentes(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }, err => console.warn('Error cargando componentes:', err));

    const unsubTrack = onSnapshot(collection(db, 'trackings'), snap => {
      setTrackings(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }, err => console.warn('Error cargando trackings:', err));

    return () => {
      unsubLaptops();
      unsubComp();
      unsubTrack();
    };
  }, []);

  // Detección inteligente de compras duplicadas reales (por itemId global, url o colisión de orden)
  const detectedDuplicates = useMemo(() => {
    if (!compras || compras.length <= 1) return [];

    const duplicatesList = [];
    const processedIds = new Set();

    // 1. Agrupar por itemId real de eBay (identificador universal único de la publicación)
    const byItemId = new Map();
    compras.forEach(item => {
      if (item.es_lote_dividido) return;
      const rawItemId = String(item.itemId || '').replace(/_u[0-9]+$/, '').trim();
      const isValidItemId = rawItemId && /^[0-9]{8,16}$/.test(rawItemId);
      if (isValidItemId) {
        if (!byItemId.has(rawItemId)) byItemId.set(rawItemId, []);
        byItemId.get(rawItemId).push(item);
      }
    });

    const isRealEbayOrd = (ord) => {
      const c = String(ord || '').replace(/^#/, '').trim().toLowerCase();
      if (!c || c.startsWith('order_') || c.startsWith('order-') || c.startsWith('item_') || c.startsWith('item-') || c.startsWith('ebay_') || c.startsWith('temp_')) return false;
      return c.length >= 8;
    };

    const getKeepScore = (item) => {
      const hasInv = (item.estado === 'en_inventario' || item.inventario_id) ? 100 : 0;
      const lapMatch = laptops.find(l => (l.order_id || '').trim().toLowerCase() === (item.orderId || '').trim().toLowerCase());
      const matchLap = lapMatch ? 50 : 0;
      const isPaid = (!item.sin_pagar && item.estado_pago !== 'pendiente') ? 30 : 0;
      const hasTrk = item.tracking_usa ? 20 : 0;
      const realOrd = isRealEbayOrd(item.orderId) ? 15 : 0;
      const hasLineId = item.orderLineItemId ? 5 : 0;
      return hasInv + matchLap + isPaid + hasTrk + realOrd + hasLineId;
    };

    byItemId.forEach((items) => {
      if (items.length > 1) {
        // Ordenar para determinar cuál es el ORIGINAL legítimo y cuáles los DUPLICADOS:
        items.sort((a, b) => {
          const diff = getKeepScore(b) - getKeepScore(a);
          if (diff !== 0) return diff;
          // Desempate final: conservar el más recientemente actualizado/sincronizado
          const ta = a.fecha_actualizacion?.seconds || a.fecha_sincronizacion?.seconds || 0;
          const tb = b.fecha_actualizacion?.seconds || b.fecha_sincronizacion?.seconds || 0;
          return tb - ta;
        });

        // El primero (items[0]) se conserva; los demás son duplicados
        items.slice(1).forEach(dup => {
          if (!processedIds.has(dup.id)) {
            processedIds.add(dup.id);
            duplicatesList.push(dup);
          }
        });
      }
    });

    // 2. Agrupar por orderId (para casos idénticos dentro de la misma orden)
    const byOrder = {};
    compras.forEach(item => {
      if (processedIds.has(item.id) || item.es_lote_dividido) return;
      const ordKey = (item.orderId || 'sin_orden').trim().toLowerCase();
      if (!byOrder[ordKey]) byOrder[ordKey] = [];
      byOrder[ordKey].push(item);
    });

    Object.entries(byOrder).forEach(([, items]) => {
      if (items.length <= 1) return;

      const subGroups = [];
      items.forEach(item => {
        let placed = false;
        for (const grp of subGroups) {
          const first = grp[0];
          const isExactSameItem = item.itemId && first.itemId && item.itemId === first.itemId && item.id !== first.id;
          const isExactSameTitle = item.titulo && first.titulo && item.titulo.trim().toLowerCase() === first.titulo.trim().toLowerCase() && Math.abs(Number(item.precio || 0) - Number(first.precio || 0)) < 0.01;
          const isLegacyConflict = items.length === 2 && (item.id === `ebay_${item.orderId}` || first.id === `ebay_${first.orderId}`);

          if (isExactSameItem || isExactSameTitle || isLegacyConflict) {
            grp.push(item);
            placed = true;
            break;
          }
        }
        if (!placed) {
          subGroups.push([item]);
        }
      });

      subGroups.forEach(grp => {
        if (grp.length > 1) {
          grp.sort((a, b) => {
            const diff = getKeepScore(b) - getKeepScore(a);
            if (diff !== 0) return diff;
            const ta = a.fecha_actualizacion?.seconds || a.fecha_sincronizacion?.seconds || 0;
            const tb = b.fecha_actualizacion?.seconds || b.fecha_sincronizacion?.seconds || 0;
            return tb - ta;
          });
          grp.slice(1).forEach(dup => {
            if (!processedIds.has(dup.id)) {
              processedIds.add(dup.id);
              duplicatesList.push(dup);
            }
          });
        }
      });
    });

    return duplicatesList;
  }, [compras, laptops]);

  const detectedDuplicatesCount = detectedDuplicates.length;

  // Helper estricto para encontrar la ficha de inventario asociada a una compra de eBay
  const getLinkedInventoryItem = (item) => {
    if (!item) return null;

    // Si este ítem fue catalogado como duplicado inválido, no puede reclamar inventario
    if (detectedDuplicates.some(d => d.id === item.id)) {
      return null;
    }

    const cleanOrderId = (item.orderId || '').trim();
    const orderMatchesCompra = (invOrderId) => {
      const invOrd = String(invOrderId || '').trim();
      if (!cleanOrderId || !invOrd) return true;
      if (invOrd === cleanOrderId) return true;
      const hist = Array.isArray(item.orderIds_historicos) ? item.orderIds_historicos : [];
      return hist.some(h => String(h || '').trim() === invOrd);
    };

    // A. Si está explícitamente asignado por tipo e ID
    if (item.tipo_inventario === 'laptop' && item.inventario_id) {
      const found = laptops.find(l => l.id === item.inventario_id);
      if (found) {
        // Si fue auto-vinculado anteriormente y el order_id no coincide (ni está en historial), ignorar la asociación espuria
        if (item.vinculado_automatico && !orderMatchesCompra(found.order_id)) {
          return null;
        }
        return { type: 'laptop', item: found };
      }
    }
    if (item.tipo_inventario === 'componente' && item.inventario_id) {
      const found = componentes.find(c => c.id === item.inventario_id);
      if (found) {
        if (item.vinculado_automatico && !orderMatchesCompra(found.order_id)) {
          return null;
        }
        return { type: 'componente', item: found };
      }
    }

    // B. Por ebay_compra_id en la ficha de inventario
    const lapByEbay = laptops.find(l => l.ebay_compra_id === item.id);
    if (lapByEbay) {
      if (item.vinculado_automatico && !orderMatchesCompra(lapByEbay.order_id)) {
        return null;
      }
      return { type: 'laptop', item: lapByEbay };
    }

    const compByEbay = componentes.find(c => c.ebay_compra_id === item.id);
    if (compByEbay) {
      if (item.vinculado_automatico && !orderMatchesCompra(compByEbay.order_id)) {
        return null;
      }
      return { type: 'componente', item: compByEbay };
    }

    // C. Por orderId exacto único (SOLO si es un ID real y no un identificador temporal como order_1, order_2)
    const isValidRealOrderId = (ord) => {
      if (!ord || typeof ord !== 'string') return false;
      const c = ord.replace(/^#/, '').trim().toLowerCase();
      if (!c || c.startsWith('order_') || c.startsWith('order-') || c.startsWith('item_') || c.startsWith('ebay_') || c.startsWith('temp_')) return false;
      return c.length >= 8;
    };

    if (isValidRealOrderId(cleanOrderId)) {
      const normClean = cleanOrderId.replace(/^#/, '').trim().toLowerCase();
      const lapByOrd = laptops.find(l => {
        const lo = (l.order_id || '').replace(/^#/, '').trim().toLowerCase();
        return isValidRealOrderId(lo) && lo === normClean;
      });
      if (lapByOrd) {
        // Verificar que esta laptop no esté ya formalmente asignada a otra compra
        const isClaimedByOther = compras.some(c => c.id !== item.id && (c.inventario_id === lapByOrd.id || (lapByOrd.ebay_compra_id && lapByOrd.ebay_compra_id === c.id)));
        if (!isClaimedByOther) {
          return { type: 'laptop', item: lapByOrd };
        }
      }

      const compByOrd = componentes.find(c => {
        const co = (c.order_id || '').replace(/^#/, '').trim().toLowerCase();
        return isValidRealOrderId(co) && co === normClean;
      });
      if (compByOrd) {
        const isClaimedByOther = compras.some(c => c.id !== item.id && (c.inventario_id === compByOrd.id || (compByOrd.ebay_compra_id && compByOrd.ebay_compra_id === c.id)));
        if (!isClaimedByOther) {
          return { type: 'componente', item: compByOrd };
        }
      }
    }

    return null;
  };

  // Helper para encontrar el paquete de tracking asociado en trackings
  const getLinkedTrackingDoc = (item, invItemObj) => {
    if (!item) return null;
    if (item.tracking_id) {
      const trk = trackings.find(t => t.id === item.tracking_id);
      if (trk) return trk;
    }
    if (invItemObj?.item?.tracking_id) {
      const trk = trackings.find(t => t.id === invItemObj.item.tracking_id);
      if (trk) return trk;
    }
    const cleanUsa = (item.tracking_usa || invItemObj?.item?.tracking_usa || '').trim().replace(/[\s-]/g, '').toUpperCase();
    if (cleanUsa) {
      const trk = trackings.find(t => {
        const trkClean = (t.tracking_usa || '').trim().replace(/[\s-]/g, '').toUpperCase();
        return trkClean && trkClean === cleanUsa;
      });
      if (trk) return trk;
    }
    const cleanVzla = (item.tracking_vzla || invItemObj?.item?.tracking_vzla || '').trim().replace(/[\s-]/g, '').toUpperCase();
    if (cleanVzla) {
      const trk = trackings.find(t => {
        const trkCleanVzla = (t.tracking_vzla || '').trim().replace(/[\s-]/g, '').toUpperCase();
        return trkCleanVzla && trkCleanVzla === cleanVzla;
      });
      if (trk) return trk;
    }
    const targetId = invItemObj?.item?.id || item.id;
    const trkByItem = trackings.find(t => Array.isArray(t.items) && t.items.some(ti => ti.id === targetId || ti.id === item.id));
    if (trkByItem) return trkByItem;

    return null;
  };

  // Helper para obtener el link de compra de eBay (desde compras_ebay, observaciones_compra de la ficha o itemId)
  const getEbayPurchaseUrl = (item, invObj) => {
    // 1. Si la compra de eBay ya tiene item_url directo
    if (item?.item_url && typeof item.item_url === 'string' && item.item_url.startsWith('http')) {
      return item.item_url.trim();
    }
    if (item?.url && typeof item.url === 'string' && item.url.startsWith('http')) {
      return item.url.trim();
    }

    // 2. Si la ficha de inventario tiene item_url directo
    if (invObj?.item?.item_url && typeof invObj.item.item_url === 'string' && invObj.item.item_url.startsWith('http')) {
      return invObj.item.item_url.trim();
    }

    // 3. Extraer de observaciones_compra de la ficha vinculada (donde la extensión o usuario coloca la URL)
    const obs = invObj?.item?.observaciones_compra;
    if (typeof obs === 'string' && obs) {
      const ebayMatch = obs.match(/https?:\/\/(?:www\.)?ebay\.[a-z.]+\/itm\/[^\s)]+/i);
      if (ebayMatch) return ebayMatch[0].trim();
      const anyUrlMatch = obs.match(/https?:\/\/[^\s)]+/i);
      if (anyUrlMatch) return anyUrlMatch[0].trim();
    }

    // 4. Extraer de otros o notas
    const otros = invObj?.item?.otros || invObj?.item?.notas;
    if (typeof otros === 'string' && otros) {
      const ebayMatch = otros.match(/https?:\/\/(?:www\.)?ebay\.[a-z.]+\/itm\/[^\s)]+/i);
      if (ebayMatch) return ebayMatch[0].trim();
      const anyUrlMatch = otros.match(/https?:\/\/[^\s)]+/i);
      if (anyUrlMatch) return anyUrlMatch[0].trim();
    }

    // 5. Si tiene itemId en la compra de eBay o en la ficha
    const rawItemId = item?.itemId || invObj?.item?.ebay_item_id;
    if (rawItemId) {
      const cleanId = String(rawItemId).replace(/_u[0-9]+$/, '').trim();
      if (/^\d{9,16}$/.test(cleanId)) {
        return `https://www.ebay.com/itm/${cleanId}`;
      }
    }

    return null;
  };

  // Regla única para "Sin Pagar" (compra ganada/creada en eBay con Awaiting Payment)
  const esSinPagar = (item, evalStatus) => Boolean(
    item?.sin_pagar &&
    !evalStatus.hasTrackingUsa &&
    !evalStatus.hasTrackingVzla &&
    !evalStatus.isRecibidoLiberty &&
    !evalStatus.isEnVzla &&
    !evalStatus.isEnTaller &&
    !evalStatus.isVendido &&
    !evalStatus.isDisponible
  );

  // Regla única para "Sin Prealerta" (usada tanto en el contador KPI como en el filtro y prioridad)
  const esSinPrealerta = (evalStatus) => Boolean(
    evalStatus.hasTrackingUsa &&
    !evalStatus.isPrealerted &&
    !evalStatus.hasTrackingVzla &&
    !evalStatus.isRecibidoLiberty &&
    !evalStatus.isEnVzla &&
    !evalStatus.isEnTaller &&
    !evalStatus.isVendido &&
    !evalStatus.isDisponible
  );

  // Regla única para "Sin Tracking USA" (equipos activos pagados que aún no tienen guía de envío en USA)
  const esSinTrackingUsa = (evalStatus, item = null) => Boolean(
    !(item && esSinPagar(item, evalStatus)) &&
    !evalStatus.hasTrackingUsa &&
    !evalStatus.hasTrackingVzla &&
    !evalStatus.isRecibidoLiberty &&
    !evalStatus.isEnVzla &&
    !evalStatus.isEnTaller &&
    !evalStatus.isVendido &&
    !evalStatus.isDisponible
  );

  // Regla única para "Retirada sin Flete" (ya está en taller o retirada/entregada, pero no se ha añadido el pago del envío)
  const esRetiradaSinFlete = (evalStatus) => Boolean(
    evalStatus.isEnTaller &&
    !evalStatus.tieneEnvio
  );

  // Regla única para "Disponible para retiro" (en agencia/sucursal Zoom o Liberty listo para recoger)
  const esDisponibleParaRetiro = (evalStatus, trkDoc = null) => Boolean(
    !evalStatus.isEnTaller &&
    !evalStatus.isDisponible &&
    !evalStatus.isVendido &&
    (
      trkDoc?.estado === 'disponible_agencia' ||
      esEstadoDisponibleRetiro(evalStatus.vzlaUltimoEstado)
    )
  );

  // Prioridad operativa para clasificación:
  // 0: Sin pagar en eBay (Awaiting Payment) — máxima urgencia
  // 1: Sin agregar a inventario
  // 2: Sin prealertar (tiene tracking USA pero no prealertado)
  // 2.1: Retirada / En taller sin flete (sin pago de envío registrado)
  // 2.5: En inventario esperando tracking
  // 3: Tránsito a Casillero (en camino a Miami)
  // 4: Tránsito a Vzla (en casillero / viaje a VZLA)
  // 5: Ya en el taller (con flete registrado)
  const getItemPriority = (item, invObj, trk) => {
    const evalStatus = evaluarEstadoLogisticoItem(item, invObj, trk);

    if (evalStatus.isVendido) return 7; // 7° Ya Vendido
    if (evalStatus.isDisponible) return 6; // 6° Ya Disponible (salió de taller)
    if (esSinPagar(item, evalStatus)) return 0; // 0° Sin Pagar en eBay (urgente)
    if (!evalStatus.hasInv) return 1; // 1° Sin Inventario
    // 2° Sin Prealertar: SOLO si tiene tracking USA y NO está prealertado, NI tiene guía VZLA, NI ha sido recibido en Liberty/Taller
    if (esSinPrealerta(evalStatus)) return 2;
    // 2.1° Retirada / En taller pero sin pago de envío registrado
    if (esRetiradaSinFlete(evalStatus)) return 2.1;
    if (evalStatus.isEnTaller) return 5; // 5° En taller (en preparación)
    if (evalStatus.isEnVzla) return 4; // 4° Tránsito a VZLA (recibido en Miami o en camino a Vzla)
    if (evalStatus.isEnUsa) return 3; // 3° Tránsito a Casillero (en camino a Miami)
    return 2.5; // En inventario esperando tracking
  };

  // Conteos y métricas unificadas para cabecera (KPIs) sincronizadas con Inventario
  const metrics = useMemo(() => {
    // 1. Cifras oficiales cuadradas con Inventario Laptops
    const disponiblesCount = laptops.filter(l => l.disponibilidad === 'Disponible').length;
    const comingSoonCount = laptops.filter(l => l.disponibilidad === 'Coming soon').length;

    let enUsaCount = 0;
    let enVzlaCount = 0;
    let yaEnTallerCount = 0;
    let sinPagarCount = 0;
    let sinInventarioCount = 0;
    let sinTrackingUsaCount = 0;
    let sinPrealertaCount = 0;
    let disponibleRetiroCount = 0;
    let retiradaSinFleteCount = 0;

    compras.forEach(item => {
      if (item.estado === 'descartado') return;
      const invObj = getLinkedInventoryItem(item);
      const trk = getLinkedTrackingDoc(item, invObj);
      const evalStatus = evaluarEstadoLogisticoItem(item, invObj, trk);

      if (esSinPagar(item, evalStatus)) sinPagarCount++;
      if (!evalStatus.hasInv) sinInventarioCount++;
      if (esSinTrackingUsa(evalStatus, item)) sinTrackingUsaCount++;
      if (esSinPrealerta(evalStatus)) sinPrealertaCount++;
      if (esDisponibleParaRetiro(evalStatus, trk)) disponibleRetiroCount++;
      if (esRetiradaSinFlete(evalStatus)) retiradaSinFleteCount++;

      // En taller solo cuenta equipos en preparación (si ya están disponibles o vendidos, ya salieron del taller)
      if (evalStatus.isEnTaller) {
        yaEnTallerCount++;
      } else if (!evalStatus.isDisponible && !evalStatus.isVendido) {
        if (evalStatus.isEnVzla) {
          enVzlaCount++;
        } else if (evalStatus.isEnUsa) {
          enUsaCount++;
        }
      }
    });

    return {
      total: compras.filter(c => c.estado !== 'descartado').length,
      enUsa: enUsaCount,
      enVzla: enVzlaCount,
      yaEnTaller: yaEnTallerCount,
      disponibles: disponiblesCount,
      comingSoon: comingSoonCount,
      sinPagar: sinPagarCount,
      sinInventario: sinInventarioCount,
      sinTrackingUsa: sinTrackingUsaCount,
      sinPrealerta: sinPrealertaCount,
      disponibleRetiro: disponibleRetiroCount,
      retiradaSinFlete: retiradaSinFleteCount,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compras, laptops, componentes, trackings]);

  // Conteos para filtros
  const descartadosCount = compras.filter(c => c.estado === 'descartado').length;

  // Filtrado y ordenación inteligente de compras
  const comprasFiltradas = useMemo(() => {
    return compras
      .filter(item => {
        const invObj = getLinkedInventoryItem(item);
        const trk = getLinkedTrackingDoc(item, invObj);
        const evalStatus = evaluarEstadoLogisticoItem(item, invObj, trk);

        if (filterEstado === 'descartados') {
          return item.estado === 'descartado';
        }
        if (item.estado === 'descartado' && filterEstado !== 'descartados') {
          return false;
        }

        if (filterEstado === 'sin_pagar') {
          if (!esSinPagar(item, evalStatus)) return false;
        } else if (filterEstado === 'pendientes' || filterEstado === 'sin_inventario') {
          if (evalStatus.hasInv) return false;
        } else if (filterEstado === 'sin_tracking_usa') {
          if (!esSinTrackingUsa(evalStatus, item)) return false;
        } else if (filterEstado === 'sin_prealerta') {
          if (!esSinPrealerta(evalStatus)) return false;
        } else if (filterEstado === 'disponible_retiro') {
          if (!esDisponibleParaRetiro(evalStatus, trk)) return false;
        } else if (filterEstado === 'retirada_sin_flete') {
          if (!esRetiradaSinFlete(evalStatus)) return false;
        } else if (filterEstado === 'en_usa') {
          if (!evalStatus.isEnUsa) return false;
        } else if (filterEstado === 'en_vzla') {
          if (!evalStatus.isEnVzla) return false;
        } else if (filterEstado === 'en_taller') {
          if (!evalStatus.isEnTaller) return false;
        } else if (filterEstado === 'disponibles') {
          if (invObj?.item?.disponibilidad !== 'Disponible') return false;
        } else if (filterEstado === 'coming_soon') {
          if (invObj?.item?.disponibilidad !== 'Coming soon') return false;
        }

        if (searchTerm.trim()) {
          const term = searchTerm.toLowerCase();
          const matchTitulo = item.titulo && item.titulo.toLowerCase().includes(term);
          const matchOrder = item.orderId && item.orderId.toLowerCase().includes(term);
          const matchTracking = (item.tracking_usa && item.tracking_usa.toLowerCase().includes(term)) || (trk?.tracking_usa && trk.tracking_usa.toLowerCase().includes(term)) || (trk?.tracking_vzla && trk.tracking_vzla.toLowerCase().includes(term));
          const matchVendedor = item.vendedor && item.vendedor.toLowerCase().includes(term);
          const matchInv = invObj?.item && (
            (invObj.item.marca && invObj.item.marca.toLowerCase().includes(term)) ||
            (invObj.item.modelo && invObj.item.modelo.toLowerCase().includes(term)) ||
            (invObj.item.nombre && invObj.item.nombre.toLowerCase().includes(term))
          );
          if (!matchTitulo && !matchOrder && !matchTracking && !matchVendedor && !matchInv) return false;
        }

        return true;
      })
      .sort((a, b) => {
        const invA = getLinkedInventoryItem(a);
        const trkA = getLinkedTrackingDoc(a, invA);
        const invB = getLinkedInventoryItem(b);
        const trkB = getLinkedTrackingDoc(b, invB);

        // Si el filtro es 'prioridad', ordenar primero por prioridad operativa
        if (filterEstado === 'prioridad') {
          const prioA = getItemPriority(a, invA, trkA);
          const prioB = getItemPriority(b, invB, trkB);
          if (prioA !== prioB) return prioA - prioB;
        }

        // Orden cronológico por fecha de compra descendente
        const dateA = a.fecha_compra ? new Date(a.fecha_compra).getTime() : 0;
        const dateB = b.fecha_compra ? new Date(b.fecha_compra).getTime() : 0;
        if (dateB !== dateA) return dateB - dateA;

        const syncA = a.fecha_sincronizacion?.toMillis?.() || (a.fecha_sincronizacion ? new Date(a.fecha_sincronizacion).getTime() : 0);
        const syncB = b.fecha_sincronizacion?.toMillis?.() || (b.fecha_sincronizacion ? new Date(b.fecha_sincronizacion).getTime() : 0);
        return syncB - syncA;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compras, laptops, componentes, trackings, filterEstado, searchTerm]);

  // Abrir Modal de Vinculación Manual
  const handleOpenLinkModal = (item) => {
    setActiveEbayItemForLink(item);
    setLinkSearchTerm(item.titulo.split(' ').slice(0, 3).join(' ')); // término de búsqueda sugerido
    setSelectedInventoryItem(null);
    setLinkActiveTab('laptops');
    setIsLinkModalOpen(true);
  };

  // Guardar vinculación manual
  const handleConfirmManualLink = async () => {
    if (!activeEbayItemForLink) return;

    try {
      setLinkingProcessing(true);

      if (linkActiveTab === 'directo') {
        // Marcar como ya en inventario sin asociar ficha específica
        let trkId = null;
        if (activeEbayItemForLink.tracking_usa) {
          const trkRes = await syncTrackingFromEbay(db, {
            ebayItem: activeEbayItemForLink,
            inventoryItem: {
              id: `manual_${activeEbayItemForLink.id}`,
              nombre: activeEbayItemForLink.titulo,
              modelo: '',
              costo: activeEbayItemForLink.precio
            },
            tipo: 'laptop'
          });
          trkId = trkRes?.id || null;
        }

        await updateDoc(doc(db, 'compras_ebay', activeEbayItemForLink.id), {
          estado: 'en_inventario',
          tipo_inventario: 'manual',
          inventario_id: '',
          tracking_id: trkId || activeEbayItemForLink.tracking_id || null,
          notas_vinculacion: 'Marcado manualmente en inventario',
          fecha_actualizacion: serverTimestamp()
        });
      } else {
        if (!selectedInventoryItem) {
          alert('Por favor selecciona un producto de la lista.');
          setLinkingProcessing(false);
          return;
        }

        const tipo = linkActiveTab === 'laptops' ? 'laptop' : 'componente';
        let trkId = null;
        if (activeEbayItemForLink.tracking_usa) {
          const trkRes = await syncTrackingFromEbay(db, {
            ebayItem: activeEbayItemForLink,
            inventoryItem: selectedInventoryItem,
            tipo
          });
          trkId = trkRes?.id || null;
        }

        // 1. Actualizar compra
        await updateDoc(doc(db, 'compras_ebay', activeEbayItemForLink.id), {
          estado: 'en_inventario',
          tipo_inventario: tipo,
          inventario_id: selectedInventoryItem.id,
          tracking_id: trkId || activeEbayItemForLink.tracking_id || null,
          fecha_actualizacion: serverTimestamp()
        });

        // 2. Actualizar inventario si es laptop
        if (tipo === 'laptop') {
          await updateDoc(doc(db, 'laptops', selectedInventoryItem.id), {
            ebay_compra_id: activeEbayItemForLink.id,
            tracking_usa: activeEbayItemForLink.tracking_usa ? activeEbayItemForLink.tracking_usa.trim().toUpperCase() : (selectedInventoryItem.tracking_usa || ''),
            precio_ebay: activeEbayItemForLink.precio || selectedInventoryItem.precio_ebay || 0,
            ...(trkId ? { tracking_id: trkId } : {})
          });
        }
      }

      setIsLinkModalOpen(false);
      setActiveEbayItemForLink(null);
    } catch (e) {
      alert('Error vinculando: ' + e.message);
    } finally {
      setLinkingProcessing(false);
    }
  };

  // Sincronización maestra de couriers (Liberty Express iQPack y Couriers USA)
  const handleSyncCouriers = async (isSilent = false) => {
    if (syncingCouriers) return;
    setSyncingCouriers(true);
    setSyncCourierProgress('Iniciando rastreo...');

    try {
      const res = await sincronizarTrackingsConCouriers({
        db,
        trackings,
        compras,
        laptops,
        componentes,
        onProgress: (current, total, msg) => {
          setSyncCourierProgress(`${current}/${total} - ${msg}`);
        }
      });

      sessionStorage.setItem('last_tracking_sync', String(Date.now()));

      const vzlaCount = res.vzlaDetectados.length;
      const tallerCount = res.entregadosTaller.length;
      const corregidosCount = (res.corregidosTaller || []).length;

      if (vzlaCount > 0 || tallerCount > 0 || corregidosCount > 0) {
        const partes = [];
        if (vzlaCount > 0) partes.push(`🎉 ${vzlaCount} nueva(s) guía(s) VZLA detectada(s)`);
        if (tallerCount > 0) partes.push(`🛠️ ${tallerCount} paquete(s) pasaron a taller`);
        if (corregidosCount > 0) partes.push(`🔄 ${corregidosCount} paquete(s) corregido(s) de taller a tránsito`);
        const msg = partes.join(' • ');
        setSyncCourierNotification(msg);
        setTimeout(() => setSyncCourierNotification(''), 10000);
      } else if (res.errores && res.errores.length > 0 && !isSilent) {
        setSyncCourierNotification(`⚠️ No se pudo conectar con los couriers (Liberty / Zoom): ${res.errores[0].error}`);
        setTimeout(() => setSyncCourierNotification(''), 9000);
      } else if (!isSilent) {
        setSyncCourierNotification(`✓ Rastreo completado: Todos los paquetes (${res.totalProcesados}) están al día.`);
        setTimeout(() => setSyncCourierNotification(''), 6000);
      }
    } catch (err) {
      console.error('Error sincronizando couriers:', err);
      if (!isSilent) {
        alert('Error en sincronización de rastreo: ' + err.message);
      }
    } finally {
      setSyncingCouriers(false);
      setSyncCourierProgress('');
    }
  };

  // Disparador automático de rastreo con cooldown de 5 min al cargar
  useEffect(() => {
    if (trackings.length === 0) return;
    const lastSync = sessionStorage.getItem('last_tracking_sync');
    const now = Date.now();
    if (!lastSync || (now - Number(lastSync)) > 5 * 60 * 1000) {
      const timer = setTimeout(() => {
        handleSyncCouriers(true);
      }, 3000);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackings.length]);

  // Selección múltiple: marcar / desmarcar compra
  const toggleSelect = (id) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  // Selección múltiple: marcar / desmarcar todas las compras filtradas visibles
  const toggleSelectAll = () => {
    if (selectedIds.length === comprasFiltradas.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(comprasFiltradas.map(c => c.id));
    }
  };

  // Abrir modal de registro de flete / gastos adicionales para un ÚNICO ítem específico (resuelve el bug de auto-selección en lote)
  const handleOpenGastosFlete = (item, trkDoc, invObj) => {
    const currentInvItem = invObj?.item;

    if (!currentInvItem) {
      alert('Para registrar el flete en la ficha de costo de este equipo, primero debes crear su ficha en inventario (+ Laptop o + Parte) o vincularlo.');
      return;
    }

    setGastosModalState({
      open: true,
      item: {
        ...currentInvItem,
        orderId: item.orderId || currentInvItem.orderId || currentInvItem.ebay_compra_order_id,
        ebay_titulo: item.titulo,
        _collectionName: invObj?.type === 'componente' ? 'componentes' : 'laptops'
      },
      items: null,
      isBulk: false,
      collectionName: invObj?.type === 'componente' ? 'componentes' : 'laptops'
    });
  };

  // Abrir modal de flete / gastos en lote para los ítems seleccionados explícitamente con checkbox
  const handleOpenBulkGastosFlete = () => {
    if (selectedIds.length === 0) return;

    const selectedCompras = compras.filter(c => selectedIds.includes(c.id));
    const unlinked = selectedCompras.filter(c => !getLinkedInventoryItem(c)?.item);

    if (unlinked.length > 0) {
      const names = unlinked.map(u => u.titulo || u.orderId || 'Sin título').slice(0, 3).join(', ');
      alert(`Hay ${unlinked.length} compra(s) seleccionada(s) que aún no tienen ficha en inventario:\n• ${names}\n\nPara asignarles flete dividido o gastos extras, primero debes crear su ficha en inventario (+ Laptop o + Parte) o deseleccionarlas.`);
      return;
    }

    const fullItems = selectedCompras.map(comp => {
      const inv = getLinkedInventoryItem(comp);
      return {
        ...inv.item,
        orderId: comp.orderId || inv.item.orderId || inv.item.ebay_compra_order_id,
        ebay_titulo: comp.titulo,
        _collectionName: inv.type === 'componente' ? 'componentes' : 'laptops'
      };
    });

    const isAllComponents = fullItems.every(fi => fi._collectionName === 'componentes');

    setGastosModalState({
      open: true,
      item: fullItems[0],
      items: fullItems,
      isBulk: true,
      collectionName: isAllComponents ? 'componentes' : 'laptops'
    });
  };

  // Limpieza inteligente de compras duplicadas
  const handleCleanDuplicates = async () => {
    if (compras.length === 0 || detectedDuplicates.length === 0) {
      alert('¡Todo limpio! No se encontraron compras duplicadas.');
      return;
    }

    if (!confirm(`Se detectaron ${detectedDuplicates.length} compras duplicadas o con orden cruzada tras la importación.\n\n¿Deseas eliminarlas ahora? Se conservará la versión válida/vinculada de cada equipo y se purgarán los duplicados de la base de datos para resolver las alertas pendientes.`)) {
      return;
    }

    setCleaningDuplicates(true);
    try {
      const toDeleteIds = detectedDuplicates.map(d => d.id);
      const updates = [];

      // Si el duplicado tenía tracking USA y el ítem conservado no lo tenía, transferirlo
      detectedDuplicates.forEach(dup => {
        if (dup.tracking_usa) {
          const rawItemId = String(dup.itemId || '').replace(/_u[0-9]+$/, '').trim();
          const kept = compras.find(c => 
            !toDeleteIds.includes(c.id) && 
            (
              (rawItemId && String(c.itemId || '').replace(/_u[0-9]+$/, '').trim() === rawItemId) ||
              (dup.orderId && c.orderId && dup.orderId.trim().toLowerCase() === c.orderId.trim().toLowerCase()) ||
              (dup.titulo && c.titulo && dup.titulo.trim().toLowerCase() === c.titulo.trim().toLowerCase())
            )
          );
          if (kept && !kept.tracking_usa) {
            updates.push({
              id: kept.id,
              tracking_usa: dup.tracking_usa,
              courier_usa: dup.courier_usa || 'usps',
              tracking_id: dup.tracking_id || null
            });
          }
        }
      });

      for (const u of updates) {
        await updateDoc(doc(db, 'compras_ebay', u.id), {
          tracking_usa: u.tracking_usa,
          courier_usa: u.courier_usa,
          ...(u.tracking_id ? { tracking_id: u.tracking_id } : {}),
          fecha_actualizacion: serverTimestamp()
        });
      }

      const batch = writeBatch(db);
      toDeleteIds.forEach(id => {
        batch.delete(doc(db, 'compras_ebay', id));
      });
      await batch.commit();

      setAutoLinkNotification(`¡Limpieza exitosa! Se eliminaron ${toDeleteIds.length} compras duplicadas y se corrigió el estado del inventario.`);
      setTimeout(() => setAutoLinkNotification(''), 7000);
    } catch (err) {
      alert('Error eliminando duplicados: ' + err.message);
    } finally {
      setCleaningDuplicates(false);
    }
  };

  // Desvincular de inventario (volver a pendiente)
  const handleUnlink = async (item) => {
    if (!confirm('¿Deseas desvincular esta compra y regresarla a estado Pendiente de inventario?')) return;
    try {
      if (item.tipo_inventario === 'laptop' && item.inventario_id) {
        try {
          await updateDoc(doc(db, 'laptops', item.inventario_id), {
            ebay_compra_id: null
          });
        } catch (lErr) {
          console.warn('No se pudo limpiar ebay_compra_id en laptop:', lErr);
        }
      }
      await updateDoc(doc(db, 'compras_ebay', item.id), {
        estado: 'pendiente',
        tipo_inventario: '',
        inventario_id: '',
        fecha_actualizacion: serverTimestamp()
      });
    } catch (e) {
      alert('Error desvinculando: ' + e.message);
    }
  };

  // Edición rápida de precio
  const handleStartEditPrice = (item) => {
    setEditingPriceId(item.id);
    setEditingPriceVal(String(item.precio || ''));
  };

  const handleSavePrice = async (itemId) => {
    const num = parseFloat(editingPriceVal);
    if (isNaN(num) || num < 0) {
      alert('Ingresa un precio válido');
      return;
    }
    try {
      await updateDoc(doc(db, 'compras_ebay', itemId), {
        precio: num,
        fecha_actualizacion: serverTimestamp()
      });
      setEditingPriceId(null);
      setAutoLinkNotification(`¡Precio actualizado a $${num.toFixed(2)} USD!`);
      setTimeout(() => setAutoLinkNotification(''), 5000);
    } catch (e) {
      alert('Error actualizando precio: ' + e.message);
    }
  };

  // Edición rápida de Order ID de eBay
  const handleStartEditOrderId = (item) => {
    setEditingOrderId(item.id);
    setEditingOrderVal(String(item.orderId || ''));
  };

  const handleSaveOrderId = async (itemId) => {
    const clean = (editingOrderVal || '').trim().replace(/^#/, '');
    if (!clean) {
      alert('Ingresa un número de orden de eBay (ej: 06-15295-97160).');
      return;
    }

    try {
      const item = compras.find(c => c.id === itemId);
      await updateDoc(doc(db, 'compras_ebay', itemId), {
        orderId: clean,
        fecha_actualizacion: serverTimestamp()
      });

      // Si la compra ya estaba asociada a una laptop o componente, actualizar también su order_id
      if (item?.tipo_inventario === 'laptop' && item.inventario_id) {
        await updateDoc(doc(db, 'laptops', item.inventario_id), {
          order_id: clean,
          actualizadoEn: serverTimestamp()
        }).catch(() => {});
      } else if (item?.tipo_inventario === 'componente' && item.inventario_id) {
        await updateDoc(doc(db, 'componentes', item.inventario_id), {
          order_id: clean,
          actualizadoEn: serverTimestamp()
        }).catch(() => {});
      }

      setEditingOrderId(null);
      setAutoLinkNotification(`¡Order ID actualizado a #${clean}!`);
      setTimeout(() => setAutoLinkNotification(''), 5000);
    } catch (e) {
      alert('Error actualizando número de orden: ' + e.message);
    }
  };

  // Acciones de conversión
  const handleConvertToLaptop = (item) => {
    navigate('/admin/new', {
      state: {
        ebayData: {
          id: item.id,
          orderId: item.orderId,
          itemId: item.itemId,
          titulo: item.titulo,
          precio: item.precio,
          fecha_compra: item.fecha_compra,
          item_url: item.item_url,
          foto_url: item.foto_url,
          tracking_usa: item.tracking_usa,
          courier_usa: item.courier_usa,
          tracking_id: item.tracking_id || null,
          es_lote_dividido: Boolean(item.es_lote_dividido),
          lote_grupo_id: item.lote_grupo_id || null,
          lote_indice: item.lote_indice || null,
          lote_total: item.lote_total || null
        }
      }
    });
  };

  const handleConvertToComponent = (item) => {
    navigate('/admin/components/new', {
      state: {
        ebayData: {
          id: item.id,
          orderId: item.orderId,
          itemId: item.itemId,
          titulo: item.titulo,
          precio: item.precio,
          fecha_compra: item.fecha_compra,
          item_url: item.item_url,
          foto_url: item.foto_url,
          tracking_usa: item.tracking_usa,
          courier_usa: item.courier_usa,
          tracking_id: item.tracking_id || null,
          es_lote_dividido: Boolean(item.es_lote_dividido),
          lote_grupo_id: item.lote_grupo_id || null,
          lote_indice: item.lote_indice || null,
          lote_total: item.lote_total || null
        }
      }
    });
  };

  // --- Lógica de División de Lote (múltiples equipos en una misma compra) ---
  const getLotSiblings = (item) => {
    if (!item?.es_lote_dividido || !item?.lote_grupo_id) return [];
    return compras.filter(c => c.id !== item.id && c.lote_grupo_id === item.lote_grupo_id);
  };

  const buildSplitUnits = (baseTitle, totalPrecio, count, existingUnits = []) => {
    const n = Math.max(2, Math.min(20, Number(count) || 2));
    const totalCents = Math.round((Number(totalPrecio) || 0) * 100);
    const baseCents = Math.floor(totalCents / n);
    const remainder = totalCents - baseCents * n;

    return Array.from({ length: n }, (_, idx) => {
      const unitCents = idx === n - 1 ? baseCents + remainder : baseCents;
      const prevTitle = existingUnits[idx]?.titulo;
      return {
        titulo: prevTitle || `${(baseTitle || 'Equipo eBay').trim()} (${idx + 1}/${n})`,
        precio: (unitCents / 100).toFixed(2)
      };
    });
  };

  const handleOpenSplitModal = (item) => {
    const total = Number(item.precio) || 0;
    setSplitModalState({
      open: true,
      item,
      cantidad: 2,
      modo: 'equitativo',
      unidades: buildSplitUnits(item.titulo, total, 2),
      saving: false
    });
  };

  const handleSplitCountChange = (newCount) => {
    const n = Math.max(2, Math.min(20, parseInt(newCount, 10) || 2));
    setSplitModalState(prev => {
      if (!prev.item) return prev;
      const nextUnits = buildSplitUnits(prev.item.titulo, prev.item.precio, n, prev.unidades);
      return { ...prev, cantidad: n, unidades: nextUnits };
    });
  };

  const handleSplitModoChange = (newModo) => {
    setSplitModalState(prev => {
      if (!prev.item) return prev;
      if (newModo === 'equitativo') {
        return {
          ...prev,
          modo: 'equitativo',
          unidades: buildSplitUnits(prev.item.titulo, prev.item.precio, prev.cantidad, prev.unidades)
        };
      }
      return { ...prev, modo: 'manual' };
    });
  };

  const handleSplitUnitChange = (index, field, value) => {
    setSplitModalState(prev => {
      const next = prev.unidades.map((u, i) => (i === index ? { ...u, [field]: value } : u));
      return {
        ...prev,
        modo: field === 'precio' ? 'manual' : prev.modo,
        unidades: next
      };
    });
  };

  const handleConfirmSplitLote = async () => {
    const { item, unidades, cantidad } = splitModalState;
    if (!item || unidades.length < 2) return;

    const precios = unidades.map(u => parseFloat(u.precio));
    if (precios.some(p => isNaN(p) || p < 0)) {
      alert('Todos los costos por unidad deben ser números válidos mayores o iguales a 0.');
      return;
    }

    const totalOriginal = Number(item.precio) || 0;
    const sumaUnidades = precios.reduce((acc, p) => acc + p, 0);
    if (totalOriginal > 0 && Math.abs(sumaUnidades - totalOriginal) > 0.05) {
      const continuar = confirm(
        `La suma de las unidades ($${sumaUnidades.toFixed(2)}) difiere del total original de eBay ($${totalOriginal.toFixed(2)}).\n\n¿Deseas guardar de todos modos?`
      );
      if (!continuar) return;
    }

    setSplitModalState(prev => ({ ...prev, saving: true }));
    try {
      const batch = writeBatch(db);
      const grupoId = item.lote_grupo_id || item.id;

      // 1. Actualizar documento original como Unidad 1/N (mantiene su ID para que la extensión no cree duplicados)
      batch.update(doc(db, 'compras_ebay', item.id), {
        titulo: (unidades[0].titulo || '').trim() || `${item.titulo} (1/${cantidad})`,
        precio: Math.round(precios[0] * 100) / 100,
        precio_lote_original: totalOriginal,
        es_lote_dividido: true,
        lote_grupo_id: grupoId,
        lote_indice: 1,
        lote_total: cantidad,
        fecha_actualizacion: serverTimestamp()
      });

      // 2. Crear documentos hermanos (2/N .. N/N) compartiendo orderId y tracking
      for (let i = 1; i < unidades.length; i++) {
        const newRef = doc(collection(db, 'compras_ebay'));
        batch.set(newRef, {
          orderId: item.orderId || '',
          itemId: item.itemId || '',
          titulo: (unidades[i].titulo || '').trim() || `${item.titulo} (${i + 1}/${cantidad})`,
          precio: Math.round(precios[i] * 100) / 100,
          precio_lote_original: totalOriginal,
          fecha_compra: item.fecha_compra || '',
          vendedor: item.vendedor || '',
          foto_url: item.foto_url || '',
          item_url: item.item_url || '',
          tracking_usa: item.tracking_usa || '',
          courier_usa: item.courier_usa || 'otro',
          tracking_vzla: item.tracking_vzla || '',
          courier_vzla: item.courier_vzla || 'liberty',
          tracking_id: item.tracking_id || null,
          prealertado: Boolean(item.prealertado),
          shipping_status: item.shipping_status || 'pendiente',
          tracking_usa_ultimo_estado: item.tracking_usa_ultimo_estado || '',
          tracking_usa_entregado: Boolean(item.tracking_usa_entregado),
          isDelivered: Boolean(item.isDelivered),
          en_taller: Boolean(item.en_taller),
          estado: 'pendiente',
          tipo_inventario: '',
          inventario_id: '',
          es_lote_dividido: true,
          lote_grupo_id: grupoId,
          lote_indice: i + 1,
          lote_total: cantidad,
          fecha_sincronizacion: item.fecha_sincronizacion || serverTimestamp(),
          fecha_actualizacion: serverTimestamp()
        });
      }

      await batch.commit();

      setSplitModalState({
        open: false,
        item: null,
        cantidad: 2,
        modo: 'equitativo',
        unidades: [],
        saving: false
      });
      setAutoLinkNotification(`✅ Compra dividida en ${cantidad} unidades independientes compartiendo tracking.`);
      setTimeout(() => setAutoLinkNotification(''), 6000);
    } catch (err) {
      console.error('Error dividiendo lote:', err);
      alert('Error dividiendo lote: ' + err.message);
      setSplitModalState(prev => ({ ...prev, saving: false }));
    }
  };

  // Handlers para el modal rápido de Tracking USA
  const handleOpenQuickTracking = (item) => {
    setQuickTrackingModal({
      open: true,
      item,
      tracking_usa: item.tracking_usa || '',
      courier_usa: item.courier_usa || 'usps',
      syncToEnvios: true
    });
  };

  const handleQuickTrackingNumberChange = (val) => {
    let detected = quickTrackingModal.courier_usa;
    const clean = val.replace(/[\s-]/g, '').toUpperCase();
    if (/^1Z[0-9A-Z]{16}$/i.test(clean)) detected = 'ups';
    else if (/^(94|93|92|95|91|420)[0-9]{18,28}$/.test(clean) || /^[0-9]{20,24}$/.test(clean) || /^(ESUS|EEUS|UPAA|LVS)/i.test(clean)) detected = 'usps';
    else if (/^[0-9]{12}$/.test(clean) || /^[0-9]{15}$/.test(clean) || /^7489[0-9]{16,22}$/.test(clean)) detected = 'fedex';
    else if (/^[0-9]{10}$/.test(clean)) detected = 'dhl';

    setQuickTrackingModal(prev => ({
      ...prev,
      tracking_usa: val,
      courier_usa: detected
    }));
  };

  const handleSaveQuickTracking = async () => {
    const { item, tracking_usa, courier_usa, syncToEnvios } = quickTrackingModal;
    if (!item) return;

    const cleanTracking = tracking_usa.trim().replace(/[\s-]/g, '').toUpperCase();
    if (!cleanTracking) {
      alert('Por favor ingresa el número de tracking de USA.');
      return;
    }

    try {
      setLinkingProcessing(true);
      let trackingId = item.tracking_id || null;

      // Si se marcó sincronizar con Envíos
      if (syncToEnvios) {
        let invItem = null;
        if (item.tipo_inventario === 'laptop' && item.inventario_id) {
          invItem = laptops.find(l => l.id === item.inventario_id);
        } else if (item.tipo_inventario === 'componente' && item.inventario_id) {
          invItem = componentes.find(c => c.id === item.inventario_id);
        }

        const itemPayload = invItem ? {
          id: invItem.id,
          nombre: invItem.nombre || `${invItem.marca || ''} ${invItem.modelo || ''}`.trim(),
          modelo: invItem.modelo || '',
          costo: invItem.precio_ebay || invItem.costo || item.precio || 0
        } : {
          id: item.id,
          nombre: item.titulo,
          modelo: '',
          costo: item.precio || 0
        };

        const resTrk = await syncTrackingFromEbay(db, {
          ebayItem: {
            ...item,
            tracking_usa: cleanTracking,
            courier_usa: courier_usa || 'usps'
          },
          inventoryItem: itemPayload,
          tipo: item.tipo_inventario === 'componente' ? 'componente' : 'laptop'
        });

        if (resTrk?.id) trackingId = resTrk.id;
      }

      const batch = writeBatch(db);
      const trkPayload = {
        tracking_usa: cleanTracking,
        courier_usa: courier_usa || 'usps',
        tracking_id: trackingId,
        fecha_actualizacion: serverTimestamp()
      };
      batch.update(doc(db, 'compras_ebay', item.id), trkPayload);
      for (const sib of getLotSiblings(item)) {
        batch.update(doc(db, 'compras_ebay', sib.id), trkPayload);
      }
      await batch.commit();

      setQuickTrackingModal({ open: false, item: null, tracking_usa: '', courier_usa: 'usps', syncToEnvios: true });
      setAutoLinkNotification(`¡Tracking USA ${cleanTracking} guardado${syncToEnvios ? ' y sincronizado con Envíos' : ''}!`);
      setTimeout(() => setAutoLinkNotification(''), 6000);
    } catch (e) {
      alert('Error guardando tracking: ' + e.message);
    } finally {
      setLinkingProcessing(false);
    }
  };

  // Alternar estado de Prealerta en 1 clic
  const handleTogglePrealerta = async (item, trkDoc) => {
    try {
      const isCurrentlyPrealerted = Boolean(trkDoc?.prealertado || item.prealertado || trkDoc?.tracking_vzla || item.tracking_vzla);
      const newPrealertStatus = !isCurrentlyPrealerted;

      if (trkDoc?.id) {
        await updateDoc(doc(db, 'trackings', trkDoc.id), {
          prealertado: newPrealertStatus,
          fecha_prealerta: newPrealertStatus ? serverTimestamp() : null,
          estado: newPrealertStatus ? (trkDoc.estado === 'por_prealertar' ? 'prealertado' : trkDoc.estado) : 'por_prealertar',
          fecha_actualizacion: serverTimestamp()
        });
      } else if (item.tracking_usa) {
        await syncTrackingFromEbay(db, {
          ebayItem: {
            ...item,
            prealertado: newPrealertStatus
          },
          inventoryItem: null,
          tipo: 'laptop'
        });
      }

      const batchPre = writeBatch(db);
      batchPre.update(doc(db, 'compras_ebay', item.id), {
        prealertado: newPrealertStatus,
        fecha_actualizacion: serverTimestamp()
      });
      for (const sib of getLotSiblings(item)) {
        batchPre.update(doc(db, 'compras_ebay', sib.id), {
          prealertado: newPrealertStatus,
          fecha_actualizacion: serverTimestamp()
        });
      }
      await batchPre.commit();

      setAutoLinkNotification(newPrealertStatus ? '¡Paquete marcado como Prealertado! ✅' : 'Prealerta marcada como pendiente.');
      setTimeout(() => setAutoLinkNotification(''), 4000);
    } catch (err) {
      console.error('Error alternando prealerta:', err);
      alert('Error actualizando prealerta: ' + err.message);
    }
  };

  // Abrir y Guardar Tracking VZLA en modal rápido
  const handleOpenQuickVzla = (item, trkDoc) => {
    setQuickVzlaModal({
      open: true,
      item,
      tracking_id: trkDoc?.id || item.tracking_id || null,
      courier_vzla: trkDoc?.courier_vzla || item.courier_vzla || 'liberty',
      tracking_vzla: trkDoc?.tracking_vzla || item.tracking_vzla || '',
      saving: false
    });
  };

  const handleSaveQuickVzla = async () => {
    const { item, tracking_id, courier_vzla, tracking_vzla } = quickVzlaModal;
    if (!item) return;
    const cleanGuia = tracking_vzla.trim().toUpperCase();

    setQuickVzlaModal(prev => ({ ...prev, saving: true }));
    try {
      const yaLlegoMiami = Boolean(
        item.isDelivered ||
        item.shipping_status === 'delivered' ||
        item.tracking_usa_entregado
      );
      const nuevoEstado = yaLlegoMiami ? 'en_miami' : 'prealertado';

      let targetTrkId = tracking_id;
      if (targetTrkId) {
        await updateDoc(doc(db, 'trackings', targetTrkId), {
          tracking_vzla: cleanGuia,
          courier_vzla: courier_vzla || 'liberty',
          estado: nuevoEstado,
          prealertado: true,
          fecha_actualizacion: serverTimestamp()
        });
      } else {
        const res = await syncTrackingFromEbay(db, {
          ebayItem: item,
          inventoryItem: null,
          tipo: 'laptop'
        });
        if (res?.id) {
          targetTrkId = res.id;
          await updateDoc(doc(db, 'trackings', res.id), {
            tracking_vzla: cleanGuia,
            courier_vzla: courier_vzla || 'liberty',
            estado: nuevoEstado,
            prealertado: true,
            fecha_actualizacion: serverTimestamp()
          });
        }
      }

      const batchVzla = writeBatch(db);
      const vzlaPayload = {
        tracking_vzla: cleanGuia,
        courier_vzla: courier_vzla || 'liberty',
        prealertado: true,
        ...(targetTrkId ? { tracking_id: targetTrkId } : {}),
        fecha_actualizacion: serverTimestamp()
      };
      batchVzla.update(doc(db, 'compras_ebay', item.id), vzlaPayload);
      for (const sib of getLotSiblings(item)) {
        batchVzla.update(doc(db, 'compras_ebay', sib.id), vzlaPayload);
      }
      await batchVzla.commit();

      setQuickVzlaModal({ open: false, item: null, tracking_id: null, courier_vzla: 'liberty', tracking_vzla: '', saving: false });
      setAutoLinkNotification('¡Guía de Venezuela guardada exitosamente! 🇻🇪');
      setTimeout(() => setAutoLinkNotification(''), 4000);
    } catch (err) {
      console.error('Error guardando guía Vzla:', err);
      alert('Error guardando guía Vzla: ' + err.message);
      setQuickVzlaModal(prev => ({ ...prev, saving: false }));
    }
  };

  // Marcar llegada a taller físico (Smartbits) para preparación y revisión
  const handleMarcarLlegadaTaller = async (item, trkDoc, invItemObj) => {
    const itemLabel = invItemObj?.item ? `${invItemObj.item.marca || ''} ${invItemObj.item.modelo || invItemObj.item.nombre || ''}`.trim() : item.titulo;
    if (!confirm(`¿Confirmar que este equipo ya llegó físicamente al taller Smartbits?\n\n"${itemLabel}"\n\n• Se marcará como recibido en taller para su revisión y preparación.\n• NO se cambiará a Disponible (se mantiene en preparación hasta que esté listo).`)) {
      return;
    }

    try {
      if (trkDoc?.id) {
        const estadoAnterior = trkDoc.estado && trkDoc.estado !== 'ya_recogido' ? trkDoc.estado : null;
        await updateDoc(doc(db, 'trackings', trkDoc.id), {
          estado: 'ya_recogido',
          en_taller: true,
          ...(estadoAnterior ? { estado_anterior_taller: estadoAnterior } : {}),
          fecha_recogido: serverTimestamp(),
          fecha_actualizacion: serverTimestamp()
        });
      }

      if (invItemObj?.item?.id) {
        const col = invItemObj.type === 'componente' ? 'componentes' : 'laptops';
        await updateDoc(doc(db, col, invItemObj.item.id), {
          en_taller: true,
          actualizadoEn: serverTimestamp()
        });
      }

      const batchTaller = writeBatch(db);
      batchTaller.update(doc(db, 'compras_ebay', item.id), {
        en_taller: true,
        fecha_actualizacion: serverTimestamp()
      });
      for (const sib of getLotSiblings(item)) {
        batchTaller.update(doc(db, 'compras_ebay', sib.id), {
          en_taller: true,
          fecha_actualizacion: serverTimestamp()
        });
        const sibInv = getLinkedInventoryItem(sib);
        if (sibInv?.item?.id) {
          const sibCol = sibInv.type === 'componente' ? 'componentes' : 'laptops';
          batchTaller.update(doc(db, sibCol, sibInv.item.id), {
            en_taller: true,
            actualizadoEn: serverTimestamp()
          });
        }
      }
      await batchTaller.commit();

      setAutoLinkNotification(`🏢 ¡${itemLabel} recibido en taller! (En preparación para su venta)`);
      setTimeout(() => setAutoLinkNotification(''), 5000);
    } catch (err) {
      console.error('Error marcando llegada a taller:', err);
      alert('Error marcando llegada a taller: ' + err.message);
    }
  };

  // Quitar estado "En Taller" cuando se marcó por error y devolver al estado logístico anterior
  const handleQuitarDeTaller = async (item, trkDoc, invItemObj) => {
    const itemLabel = invItemObj?.item ? `${invItemObj.item.marca || ''} ${invItemObj.item.modelo || invItemObj.item.nombre || ''}`.trim() : item.titulo;

    // Si tiene un pago de envío/flete registrado en inventario, avisar primero porque ese pago mantiene el estado "En Taller"
    const tieneEnvioActual = invItemObj?.item ? tieneEnvioPagado(invItemObj.item) : false;
    if (tieneEnvioActual) {
      alert(`Este equipo tiene un pago de envío/flete registrado en sus gastos.\n\nPara quitarlo de "En Taller":\n1. Haz clic en "Ver" junto a "Flete pagado" y elimina el gasto de envío de prueba.\n2. Luego vuelve a presionar "Quitar de Taller".`);
      return;
    }

    const estadoDestino = inferirEstadoAnteriorTaller(item, trkDoc);
    const estadoDestinoLabel = getEstadoConfig(estadoDestino)?.label || estadoDestino;

    if (!confirm(`¿Quitar el estado "En Taller" de este equipo?\n\n"${itemLabel}"\n\n• Regresará al estado: ${estadoDestinoLabel}.\n• Volverá a incluirse automáticamente cuando presiones "Actualizar Rastreo".`)) {
      return;
    }

    try {
      const batchRevert = writeBatch(db);

      if (trkDoc?.id) {
        const trkUpdates = {
          estado: estadoDestino,
          en_taller: false,
          fecha_recogido: null,
          tracking_vzla_entregado: false,
          estado_anterior_taller: null,
          fecha_actualizacion: serverTimestamp()
        };
        if (esEstadoEntregado(trkDoc.tracking_vzla_ultimo_estado)) {
          trkUpdates.tracking_vzla_ultimo_estado = null;
        }
        batchRevert.update(doc(db, 'trackings', trkDoc.id), trkUpdates);
      }

      if (invItemObj?.item?.id) {
        const col = invItemObj.type === 'componente' ? 'componentes' : 'laptops';
        batchRevert.update(doc(db, col, invItemObj.item.id), {
          en_taller: false,
          actualizadoEn: serverTimestamp()
        });
      }

      const compraUpdates = {
        en_taller: false,
        fecha_actualizacion: serverTimestamp()
      };
      if (esEstadoEntregado(item.tracking_vzla_ultimo_estado)) {
        compraUpdates.tracking_vzla_ultimo_estado = null;
      }
      batchRevert.update(doc(db, 'compras_ebay', item.id), compraUpdates);

      for (const sib of getLotSiblings(item)) {
        const sibUpdates = {
          en_taller: false,
          fecha_actualizacion: serverTimestamp()
        };
        if (esEstadoEntregado(sib.tracking_vzla_ultimo_estado)) {
          sibUpdates.tracking_vzla_ultimo_estado = null;
        }
        batchRevert.update(doc(db, 'compras_ebay', sib.id), sibUpdates);
        const sibInv = getLinkedInventoryItem(sib);
        if (sibInv?.item?.id) {
          const sibCol = sibInv.type === 'componente' ? 'componentes' : 'laptops';
          batchRevert.update(doc(db, sibCol, sibInv.item.id), {
            en_taller: false,
            actualizadoEn: serverTimestamp()
          });
        }
      }

      await batchRevert.commit();

      setAutoLinkNotification(`↩️ ${itemLabel} fue devuelto a "${estadoDestinoLabel}". Ya puedes usar "Actualizar Rastreo" para refrescar su estado.`);
      setTimeout(() => setAutoLinkNotification(''), 6000);
    } catch (err) {
      console.error('Error quitando estado En Taller:', err);
      alert('Error quitando estado En Taller: ' + err.message);
    }
  };

  // Marcar entregado en Almacén Miami (Tramo USA completado por UPS, FedEx, USPS o entrega local)
  const handleMarcarEntregadoMiami = async (item, trkDoc) => {
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'compras_ebay', item.id), {
        tracking_usa_entregado: true,
        tracking_usa_ultimo_estado: 'Entregado en Almacén Miami',
        fecha_actualizacion: serverTimestamp()
      });
      for (const sib of getLotSiblings(item)) {
        batch.update(doc(db, 'compras_ebay', sib.id), {
          tracking_usa_entregado: true,
          tracking_usa_ultimo_estado: 'Entregado en Almacén Miami',
          fecha_actualizacion: serverTimestamp()
        });
      }

      if (trkDoc?.id) {
        const trkUpdates = {
          tracking_usa_entregado: true,
          tracking_usa_ultimo_estado: 'Entregado en Almacén Miami',
          fecha_actualizacion: serverTimestamp()
        };
        if (trkDoc.estado === 'por_prealertar' || trkDoc.estado === 'prealertado') {
          trkUpdates.estado = 'en_miami';
        }
        batch.update(doc(db, 'trackings', trkDoc.id), trkUpdates);
      }

      await batch.commit();
      setAutoLinkNotification('¡Paquete marcado como Entregado en Almacén Miami! 🏢');
      setTimeout(() => setAutoLinkNotification(''), 4000);
    } catch (err) {
      console.error('Error marcando entrega en Miami:', err);
      alert('Error actualizando entrega en Miami: ' + err.message);
    }
  };

  // Generador de impresión en PDF del reporte de compras y logística
  const handlePrintReport = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      alert('Por favor permite las ventanas emergentes en tu navegador para generar la impresión.');
      return;
    }

    const now = new Date();
    const rows = comprasFiltradas.map((item, idx) => {
      const invObj = getLinkedInventoryItem(item);
      const trk = getLinkedTrackingDoc(item, invObj);
      const pvp = invObj?.item?.precio ? `$${Number(invObj.item.precio).toFixed(2)}` : '<span style="color:#d97706;font-weight:bold;">Falta PVP</span>';
      const costo = `$${Number(item.precio || 0).toFixed(2)}`;
      const trkUsa = item.tracking_usa || trk?.tracking_usa || '—';
      const trkVzla = trk?.tracking_vzla || item.tracking_vzla || '—';
      const courierU = trk?.courier_usa || item.courier_usa || 'USA';
      const courierV = trk?.courier_vzla || item.courier_vzla || 'liberty';
      const evalStatus = evaluarEstadoLogisticoItem(item, invObj, trk);
      const prealert = evalStatus.isPrealerted ? '✅ Prealertado' : '⚠️ Sin prealertar';
      const statusLabel = evalStatus.isEnTaller 
        ? 'En Taller 🏢' 
        : (evalStatus.isEnVzla 
          ? 'Tránsito a Vzla 🇻🇪' 
          : (evalStatus.isEnUsa ? 'Tránsito Casillero 🇺🇸' : 'Pendiente'));

      const invTitle = invObj?.item ? `${invObj.item.marca || ''} ${invObj.item.modelo || invObj.item.nombre || ''}`.trim() : '<span style="color:#dc2626;">Sin Inventario</span>';

      return `
        <tr style="border-bottom: 1px solid #e5e7eb; font-size: 11px;">
          <td style="padding: 6px 8px; text-align: center; color: #6b7280;">${idx + 1}</td>
          <td style="padding: 6px 8px; font-weight: 600; color: #111827;">${item.orderId || 'S/N'}</td>
          <td style="padding: 6px 8px; color: #1f2937; max-width: 200px;">${item.titulo || ''}</td>
          <td style="padding: 6px 8px; font-weight: 600; color: #0284c7;">${invTitle}</td>
          <td style="padding: 6px 8px; font-family: monospace;">${courierU.toUpperCase()}: ${trkUsa}<br><small style="color:${prealert.includes('✅') ? '#059669' : '#dc2626'}">${prealert}</small></td>
          <td style="padding: 6px 8px; font-family: monospace;">${courierV.toUpperCase()}: ${trkVzla}</td>
          <td style="padding: 6px 8px; text-align: center;">${statusLabel}</td>
          <td style="padding: 6px 8px; text-align: right; font-weight: 600; color: #059669;">${costo}</td>
          <td style="padding: 6px 8px; text-align: right;">${pvp}</td>
        </tr>
      `;
    }).join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Reporte de Compras y Logística - Smartbits</title>
        <style>
          @page { size: letter landscape; margin: 10mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1f2937; margin: 0; padding: 20px; }
          table { width: 100%; border-collapse: collapse; margin-top: 15px; }
          th { background: #f3f4f6; color: #374151; font-size: 10px; font-weight: 700; text-transform: uppercase; padding: 8px; border-bottom: 2px solid #d1d5db; }
          tr:nth-child(even) { background-color: #f9fafb; }
        </style>
      </head>
      <body>
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0284c7; padding-bottom: 12px;">
          <div>
            <h1 style="margin: 0; font-size: 18px; color: #0f172a; font-weight: 800; letter-spacing: 0.5px;">SMARTBITS • REPORTE DE COMPRAS Y LOGÍSTICA</h1>
            <p style="margin: 4px 0 0; font-size: 12px; color: #64748b;">Filtro: <strong>${filterEstado.toUpperCase()}</strong> • Total registros: <strong>${comprasFiltradas.length}</strong> • Generado: ${now.toLocaleDateString('es-VE')} ${now.toLocaleTimeString('es-VE')}</p>
          </div>
          <div style="text-align: right;">
            <span style="font-size: 11px; font-weight: 700; color: #0284c7;">Smartbits Admin Panel</span>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="width: 30px; text-align: center;">#</th>
              <th style="width: 90px; text-align: left;">Orden</th>
              <th style="text-align: left;">Título eBay</th>
              <th style="text-align: left;">Inventario</th>
              <th style="text-align: left;">Tracking USA</th>
              <th style="text-align: left;">Guía VZLA</th>
              <th style="text-align: center;">Estado</th>
              <th style="text-align: right; width: 80px;">Costo eBay</th>
              <th style="text-align: right; width: 80px;">PVP Venta</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>

        <div style="margin-top: 25px; text-align: center; font-size: 10px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 8px;">
          Documento generado automáticamente por Smartbits Admin • Compra inteligente, compra en Smartbits.
        </div>
      </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.onload = () => {
      setTimeout(() => {
        printWindow.print();
        printWindow.close();
      }, 300);
    };
  };

  const handleToggleDescartar = async (item) => {
    try {
      const nuevoEstado = item.estado === 'descartado' ? 'pendiente' : 'descartado';
      await updateDoc(doc(db, 'compras_ebay', item.id), {
        estado: nuevoEstado,
        fecha_actualizacion: serverTimestamp()
      });
    } catch (e) {
      alert('Error cambiando estado: ' + e.message);
    }
  };

  const handleDeleteItem = async () => {
    if (!deleteConfirm.id) return;
    try {
      await deleteDoc(doc(db, 'compras_ebay', deleteConfirm.id));
      setDeleteConfirm({ open: false, id: null, title: '' });
    } catch (e) {
      alert('Error eliminando compra: ' + e.message);
    }
  };

  // Mapa de laptops ya vinculadas a alguna compra de eBay
  const linkedLaptopsMap = useMemo(() => {
    const map = {};
    compras.forEach(c => {
      if (c.estado === 'en_inventario' && c.tipo_inventario === 'laptop' && c.inventario_id) {
        map[c.inventario_id] = c;
      }
    });
    laptops.forEach(l => {
      if (l.ebay_compra_id && !map[l.id]) {
        map[l.id] = { id: l.ebay_compra_id, orderId: 'vinculado' };
      }
    });
    return map;
  }, [compras, laptops]);

  // Filtrado para el modal de vinculación manual
  const filteredLaptopsForLink = useMemo(() => {
    return laptops.filter(l => {
      if (!linkSearchTerm.trim()) return true;
      const term = linkSearchTerm.toLowerCase();
      return (
        (l.modelo && l.modelo.toLowerCase().includes(term)) ||
        (l.marca && l.marca.toLowerCase().includes(term)) ||
        (l.id && l.id.toLowerCase().includes(term))
      );
    }).sort((a, b) => {
      const aLinked = Boolean(linkedLaptopsMap[a.id]);
      const bLinked = Boolean(linkedLaptopsMap[b.id]);
      if (aLinked && !bLinked) return 1;
      if (!aLinked && bLinked) return -1;
      return 0;
    });
  }, [laptops, linkSearchTerm, linkedLaptopsMap]);

  const filteredComponentsForLink = componentes.filter(c => {
    if (!linkSearchTerm.trim()) return true;
    const term = linkSearchTerm.toLowerCase();
    return (
      (c.nombre && c.nombre.toLowerCase().includes(term)) ||
      (c.tipo && c.tipo.toLowerCase().includes(term)) ||
      (c.marca && c.marca.toLowerCase().includes(term))
    );
  });

  const ultimaSincronizacion = useMemo(() => {
    let latest = null;
    compras.forEach(c => {
      const dt = c.fecha_sincronizacion ? (c.fecha_sincronizacion.toDate ? c.fecha_sincronizacion.toDate() : new Date(c.fecha_sincronizacion)) : null;
      if (dt && !isNaN(dt.getTime())) {
        if (!latest || dt > latest) latest = dt;
      }
    });
    return latest;
  }, [compras]);

  return (
    <div className="max-w-7xl mx-auto space-y-5 sm:space-y-6">
      {/* Header Principal */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200/80 dark:border-slate-800">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-slate-900 text-white dark:bg-white dark:text-slate-950 rounded-xl shadow-xs shrink-0">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Compras de eBay &amp; Logística
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                <span>Gestión de compras, envíos internacionales y vinculación a inventario</span>
                {ultimaSincronizacion && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-white bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 font-mono">
                    <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>Última sinc.: {ultimaSincronizacion.toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' })}</span>
                  </span>
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Controles compactos en móvil: Acordeón KPIs + ActionSheet de Herramientas */}
        <div className="flex md:hidden items-center gap-2 w-full">
          <button
            type="button"
            onClick={() => setShowMobileKpis(prev => !prev)}
            aria-expanded={showMobileKpis}
            className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-white flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              <Layers className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>Resumen ({metrics.total})</span>
            </span>
            {showMobileKpis ? (
              <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowToolsSheet(true)}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white border border-slate-800 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            {syncingCouriers ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-indigo-400" />
            ) : (
              <MoreVertical className="w-4 h-4" />
            )}
            <span>{syncingCouriers ? 'Rastreando...' : 'Acciones'}</span>
            {detectedDuplicatesCount > 0 && !syncingCouriers && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black">
                {detectedDuplicatesCount}
              </span>
            )}
          </button>
        </div>

        {/* Botones completos en escritorio (hidden md:flex) */}
        <div className="hidden md:flex flex-wrap items-center gap-2">
          {/* Botón Limpiar Duplicados */}
          {detectedDuplicatesCount > 0 && (
            <button
              onClick={handleCleanDuplicates}
              disabled={cleaningDuplicates}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 rounded-lg hover:bg-amber-100 transition shadow-2xs cursor-pointer"
              title="Eliminar compras duplicadas conservando la versión vinculada o con tracking"
            >
              <Trash2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{cleaningDuplicates ? 'Limpiando...' : `Limpiar Duplicados (${detectedDuplicatesCount})`}</span>
            </button>
          )}

          {/* Botón Imprimir Reporte PDF */}
          <button
            onClick={handlePrintReport}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-white bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition shadow-2xs cursor-pointer"
            title="Imprimir o exportar listado filtrado a PDF"
          >
            <Printer className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>Imprimir</span>
          </button>

          {/* Botón Sincronizar Couriers / Guías VZLA */}
          <button
            onClick={() => handleSyncCouriers(false)}
            disabled={syncingCouriers}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition shadow-2xs disabled:opacity-50 cursor-pointer"
            title="Consultar Liberty Express y Couriers USA para detectar guías VZLA y llegadas a taller"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${syncingCouriers ? 'animate-spin' : ''}`} />
            <span className="truncate">{syncingCouriers ? (syncCourierProgress || 'Rastreando...') : 'Sincronizar Rastreo'}</span>
          </button>

          <button
            onClick={() => {
              setEbayOauthBanner('');
              setShowEbayApiModal(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-white bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition shadow-2xs cursor-pointer"
            title="Conectar cuentas de eBay (Personal / Socio) para sincronización automática por API"
          >
            <KeyRound className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
            <span>API eBay</span>
          </button>

          <button
            onClick={() => setShowTelegramModal(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-white bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition shadow-2xs cursor-pointer"
            title="Personalizar y probar alertas de Telegram para Zoom, Liberty y nuevos trackings"
          >
            <Send className="w-3.5 h-3.5 text-sky-500 shrink-0" />
            <span>Alertas Telegram</span>
          </button>

          <button
            onClick={() => setShowHelpModal(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-white bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition shadow-2xs cursor-pointer"
          >
            <Info className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>Extensión</span>
          </button>
        </div>
      </div>

      {/* Notificación de Sincronización de Couriers */}
      {syncCourierNotification && (
        <div className="p-3 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-200 rounded-xl flex items-center justify-between gap-3 text-xs sm:text-sm font-medium animate-in fade-in">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>{syncCourierNotification}</span>
          </div>
          <button onClick={() => setSyncCourierNotification('')} className="p-1 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 rounded transition">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Notificación de Auto-vinculación */}
      {autoLinkNotification && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 rounded-xl flex items-center gap-3 text-xs sm:text-sm font-medium animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{autoLinkNotification}</span>
        </div>
      )}

      {/* Banner de Compras Duplicadas Detectadas */}
      {detectedDuplicatesCount > 0 && (
        <div className="p-4 bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-2xs animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-100 dark:bg-amber-900/50 rounded-lg text-amber-800 dark:text-amber-300 shrink-0">
              <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            </div>
            <div>
              <h4 className="text-xs sm:text-sm font-semibold text-amber-950 dark:text-amber-100">
                Se detectó {detectedDuplicatesCount} compra duplicada con conflicto de orden
              </h4>
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                Hay registros repetidos o con números de orden cruzados. Puedes eliminarlos en 1 clic conservando la versión correcta.
              </p>
            </div>
          </div>
          <button
            onClick={handleCleanDuplicates}
            disabled={cleaningDuplicates}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg transition shadow-2xs shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{cleaningDuplicates ? 'Limpiando...' : `Limpiar Duplicados (${detectedDuplicatesCount})`}</span>
          </button>
        </div>
      )}

      {/* Tarjetas de Métricas Resumen - 6 KPIs (Acordeón en móvil, siempre visible en md+) */}
      <div className={`${showMobileKpis ? 'grid' : 'hidden'} md:grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3`}>
        {/* 1. Total Equipos */}
        <div 
          onClick={() => setFilterEstado('todos')}
          className={`cursor-pointer p-3.5 rounded-xl border transition-all ${
            filterEstado === 'todos'
              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 border-slate-900 dark:border-white shadow-xs'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-semibold uppercase tracking-wider ${filterEstado === 'todos' ? 'text-slate-300 dark:text-slate-600' : 'text-slate-500 dark:text-slate-400'}`}>
              Total Pipeline
            </span>
            <Layers className={`w-3.5 h-3.5 ${filterEstado === 'todos' ? 'text-slate-300 dark:text-slate-600' : 'text-slate-400'}`} />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold tracking-tight tabular-nums font-mono">{metrics.total}</span>
            <span className={`text-[11px] font-normal ${filterEstado === 'todos' ? 'text-slate-300 dark:text-slate-600' : 'text-slate-400'}`}>equipos</span>
          </div>
        </div>

        {/* 2. Tránsito a Casillero */}
        <div 
          onClick={() => setFilterEstado('en_usa')}
          className={`cursor-pointer p-3.5 rounded-xl border transition-all ${
            filterEstado === 'en_usa'
              ? 'bg-amber-500/10 dark:bg-amber-500/20 border-amber-500 ring-1 ring-amber-500/30 shadow-xs'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1">
              <span>Tránsito a Casillero</span>
            </span>
            <Package className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold tracking-tight tabular-nums font-mono text-slate-900 dark:text-white">{metrics.enUsa}</span>
            <span className="text-[11px] text-slate-400 font-normal">en camino a Miami</span>
          </div>
        </div>

        {/* 3. Tránsito a Vzla */}
        <div 
          onClick={() => setFilterEstado('en_vzla')}
          className={`cursor-pointer p-3.5 rounded-xl border transition-all ${
            filterEstado === 'en_vzla'
              ? 'bg-sky-500/10 dark:bg-sky-500/20 border-sky-500 ring-1 ring-sky-500/30 shadow-xs'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 uppercase tracking-wider flex items-center gap-1">
              <span>Tránsito a Vzla</span>
            </span>
            <Truck className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold tracking-tight tabular-nums font-mono text-slate-900 dark:text-white">{metrics.enVzla}</span>
            <span className="text-[11px] text-slate-400 font-normal">en casillero / viaje</span>
          </div>
        </div>

        {/* 4. Ya en Taller */}
        <div 
          onClick={() => setFilterEstado('en_taller')}
          className={`cursor-pointer p-3.5 rounded-xl border transition-all ${
            filterEstado === 'en_taller'
              ? 'bg-indigo-500/10 dark:bg-indigo-500/20 border-indigo-500 ring-1 ring-indigo-500/30 shadow-xs'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-400 uppercase tracking-wider flex items-center gap-1">
              <span>En Taller</span>
            </span>
            <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold tracking-tight tabular-nums font-mono text-slate-900 dark:text-white">{metrics.yaEnTaller}</span>
            <span className="text-[11px] text-slate-400 font-normal">en revisión</span>
          </div>
        </div>

        {/* 5. Disponibles en Inventario */}
        <div 
          onClick={() => setFilterEstado('disponibles')}
          className={`cursor-pointer p-3.5 rounded-xl border transition-all ${
            filterEstado === 'disponibles'
              ? 'bg-emerald-500/10 dark:bg-emerald-500/20 border-emerald-500 ring-1 ring-emerald-500/30 shadow-xs'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
              Disponibles
            </span>
            <CheckCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold tracking-tight tabular-nums font-mono text-slate-900 dark:text-white">{metrics.disponibles}</span>
            <span className="text-[11px] text-slate-400 font-normal">a la venta</span>
          </div>
        </div>

        {/* 6. Coming Soon */}
        <div 
          onClick={() => setFilterEstado('coming_soon')}
          className={`cursor-pointer p-3.5 rounded-xl border transition-all ${
            filterEstado === 'coming_soon'
              ? 'bg-blue-500/10 dark:bg-blue-500/20 border-blue-500 ring-1 ring-blue-500/30 shadow-xs'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 uppercase tracking-wider">
              Coming Soon
            </span>
            <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold tracking-tight tabular-nums font-mono text-slate-900 dark:text-white">{metrics.comingSoon}</span>
            <span className="text-[11px] text-slate-400 font-normal">anunciados</span>
          </div>
        </div>
      </div>

      {/* Barra de Filtros y Búsqueda */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5 md:gap-3 bg-white dark:bg-slate-900 p-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
        {/* Selector compacto con lista de checks en móvil (md:hidden) */}
        {(() => {
          const mobileFilterOptions = [
            { id: 'prioridad', label: 'Prioridad Operativa', count: metrics.sinPagar + metrics.sinInventario + metrics.sinPrealerta + metrics.retiradaSinFlete, dot: 'bg-rose-500' },
            ...(metrics.sinPagar > 0 || filterEstado === 'sin_pagar' ? [{ id: 'sin_pagar', label: 'Sin Pagar', count: metrics.sinPagar, dot: 'bg-red-600' }] : []),
            { id: 'sin_inventario', label: 'Sin Inventario', count: metrics.sinInventario, dot: 'bg-rose-500' },
            { id: 'sin_tracking_usa', label: 'Sin Tracking USA', count: metrics.sinTrackingUsa, dot: 'bg-blue-500' },
            { id: 'sin_prealerta', label: 'Sin Prealerta', count: metrics.sinPrealerta, dot: 'bg-amber-500' },
            { id: 'disponible_retiro', label: 'Disponible para retiro', count: metrics.disponibleRetiro, dot: 'bg-teal-500' },
            { id: 'retirada_sin_flete', label: 'Retirada sin Flete', count: metrics.retiradaSinFlete, dot: 'bg-orange-500' },
            { id: 'en_usa', label: 'Tránsito a Casillero', count: metrics.enUsa, dot: 'bg-amber-400' },
            { id: 'en_vzla', label: 'Tránsito a Vzla', count: metrics.enVzla, dot: 'bg-sky-500' },
            { id: 'en_taller', label: 'En Taller', count: metrics.yaEnTaller, dot: 'bg-emerald-500' },
            { id: 'disponibles', label: 'Disponibles', count: metrics.disponibles, dot: 'bg-teal-500' },
            { id: 'coming_soon', label: 'Coming Soon', count: metrics.comingSoon, dot: 'bg-indigo-500' },
            { id: 'todos', label: 'Todos', count: metrics.total, dot: 'bg-slate-400' },
            ...(descartadosCount > 0 ? [{ id: 'descartados', label: 'Descartados', count: descartadosCount, dot: 'bg-slate-500' }] : []),
          ];
          const activeOpt = mobileFilterOptions.find(o => o.id === filterEstado) || mobileFilterOptions[0];

          return (
            <div className="md:hidden space-y-2">
              <button
                type="button"
                onClick={() => setShowMobileFilterList(prev => !prev)}
                aria-expanded={showMobileFilterList}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className={`w-2 h-2 rounded-full shrink-0 ${activeOpt.dot}`} />
                  <span className="truncate">{activeOpt.label}</span>
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-extrabold bg-slate-900 text-white dark:bg-white dark:text-slate-950 shrink-0">
                    {activeOpt.count}
                  </span>
                </span>
                {showMobileFilterList ? (
                  <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </button>

              {showMobileFilterList && (
                <div className="grid grid-cols-1 gap-1 p-1.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
                  {mobileFilterOptions.map((opt) => {
                    const isActive = filterEstado === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setFilterEstado(opt.id);
                          setShowMobileFilterList(false);
                        }}
                        className={`w-full min-h-[40px] px-3 py-2 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-bold'
                            : 'text-slate-700 dark:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 font-medium'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${opt.dot}`} />
                          <span className="truncate">{opt.label}</span>
                        </span>
                        <span className="inline-flex items-center gap-2 shrink-0">
                          <span className="font-mono text-[11px] opacity-80">{opt.count}</span>
                          {isActive && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {/* Pills de filtros en escritorio (hidden md:flex) */}
        <div className="hidden md:flex flex-wrap items-center gap-1">
          {/* 1. Prioridad Operativa */}
          <button
            onClick={() => setFilterEstado('prioridad')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 ${
              filterEstado === 'prioridad'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 shadow-2xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span>Prioridad Operativa</span>
            {(metrics.sinPagar > 0 || metrics.sinInventario > 0 || metrics.sinPrealerta > 0 || metrics.retiradaSinFlete > 0) && (
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                filterEstado === 'prioridad'
                  ? 'bg-white/20 text-white dark:bg-black/20 dark:text-slate-950'
                  : 'bg-rose-500 text-white'
              }`}>
                {metrics.sinPagar + metrics.sinInventario + metrics.sinPrealerta + metrics.retiradaSinFlete}
              </span>
            )}
          </button>

          {/* 1.5. Sin Pagar en eBay */}
          {(metrics.sinPagar > 0 || filterEstado === 'sin_pagar') && (
            <button
              onClick={() => setFilterEstado('sin_pagar')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 ${
                filterEstado === 'sin_pagar'
                  ? 'bg-red-600 text-white shadow-2xs'
                  : 'text-red-700 dark:text-red-300 bg-red-50/80 dark:bg-red-950/50 border border-red-200 dark:border-red-900 hover:bg-red-100 dark:hover:bg-red-950'
              }`}
            >
              <span>Sin Pagar</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                filterEstado === 'sin_pagar'
                  ? 'bg-white/20 text-white'
                  : 'bg-red-600 text-white'
              }`}>
                {metrics.sinPagar}
              </span>
            </button>
          )}

          {/* 2. Sin Inventario */}
          <button
            onClick={() => setFilterEstado('sin_inventario')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-all flex items-center gap-1.5 ${
              filterEstado === 'sin_inventario'
                ? 'bg-rose-600 text-white font-semibold shadow-2xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
            <span>Sin Inventario</span>
            <span className="text-[11px] font-mono opacity-80">({metrics.sinInventario})</span>
          </button>

          {/* 3. Sin Tracking USA */}
          <button
            onClick={() => setFilterEstado('sin_tracking_usa')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-all flex items-center gap-1.5 ${
              filterEstado === 'sin_tracking_usa'
                ? 'bg-blue-600 text-white font-semibold shadow-2xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${filterEstado === 'sin_tracking_usa' ? 'bg-white' : 'bg-blue-500'}`}></span>
            <span>Sin Tracking USA</span>
            <span className="text-[11px] font-mono opacity-80">({metrics.sinTrackingUsa})</span>
          </button>

          {/* 4. Sin Prealerta */}
          <button
            onClick={() => setFilterEstado('sin_prealerta')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-all flex items-center gap-1.5 ${
              filterEstado === 'sin_prealerta'
                ? 'bg-amber-600 text-white font-semibold shadow-2xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
            <span>Sin Prealerta</span>
            <span className="text-[11px] font-mono opacity-80">({metrics.sinPrealerta})</span>
          </button>

          {/* 4.2 Disponible para retiro */}
          <button
            onClick={() => setFilterEstado('disponible_retiro')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-all flex items-center gap-1.5 ${
              filterEstado === 'disponible_retiro'
                ? 'bg-teal-600 text-white font-semibold shadow-2xs'
                : metrics.disponibleRetiro > 0
                  ? 'text-teal-800 dark:text-teal-200 bg-teal-50/80 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 hover:bg-teal-100 dark:hover:bg-teal-950'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${filterEstado === 'disponible_retiro' ? 'bg-white' : 'bg-teal-500'}`}></span>
            <span>Disponible para retiro</span>
            <span className="text-[11px] font-mono opacity-80">({metrics.disponibleRetiro})</span>
          </button>

          {/* 4.5 Retirada sin Flete */}
          <button
            onClick={() => setFilterEstado('retirada_sin_flete')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-all flex items-center gap-1.5 ${
              filterEstado === 'retirada_sin_flete'
                ? 'bg-orange-600 text-white font-semibold shadow-2xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${filterEstado === 'retirada_sin_flete' ? 'bg-white' : 'bg-orange-500'}`}></span>
            <span>Retirada sin Flete</span>
            <span className="text-[11px] font-mono opacity-80">({metrics.retiradaSinFlete})</span>
          </button>

          {/* 4. Tránsito a Casillero */}
          <button
            onClick={() => setFilterEstado('en_usa')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-all ${
              filterEstado === 'en_usa'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-semibold shadow-2xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Tránsito a Casillero ({metrics.enUsa})
          </button>

          {/* 5. Tránsito a Vzla */}
          <button
            onClick={() => setFilterEstado('en_vzla')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-all ${
              filterEstado === 'en_vzla'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-semibold shadow-2xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Tránsito a Vzla ({metrics.enVzla})
          </button>

          {/* 6. En Taller */}
          <button
            onClick={() => setFilterEstado('en_taller')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-all ${
              filterEstado === 'en_taller'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-semibold shadow-2xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            En Taller ({metrics.yaEnTaller})
          </button>

          {/* 7. Todos */}
          <button
            onClick={() => setFilterEstado('todos')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-all ${
              filterEstado === 'todos'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-semibold shadow-2xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Todos ({metrics.total})
          </button>

          {/* 8. Descartados */}
          {descartadosCount > 0 && (
            <button
              onClick={() => setFilterEstado('descartados')}
              className={`px-2 py-1.5 text-xs font-medium rounded-lg transition-all ${
                filterEstado === 'descartados'
                  ? 'bg-slate-700 text-white font-semibold'
                  : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Descartados ({descartadosCount})
            </button>
          )}
        </div>

        {/* Buscador */}
        <div className="relative w-full md:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar modelo, tracking, orden..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-8.5 pr-8 py-1.5 text-xs bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 focus:outline-hidden focus:ring-1 focus:ring-slate-900 dark:focus:ring-white transition"
          />
          {searchTerm && (
            <button 
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Barra de Selección Masiva (estilo Inventario) */}
      {!loading && comprasFiltradas.length > 0 && (
        <div className="flex items-center justify-between px-2 py-1 text-xs">
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={comprasFiltradas.length > 0 && selectedIds.length === comprasFiltradas.length}
              onChange={toggleSelectAll}
              className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
            />
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
              {selectedIds.length === 0 
                ? 'Seleccionar todos' 
                : `${selectedIds.length} de ${comprasFiltradas.length} compras seleccionadas`}
            </span>
          </label>
          {selectedIds.length > 0 && (
            <button
              onClick={() => setSelectedIds([])}
              className="text-[11px] font-medium text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
            >
              Deseleccionar todos
            </button>
          )}
        </div>
      )}

      {/* Lista de Compras */}
      {loading ? (
        <div className="flex flex-col items-center justify-center p-16 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="w-8 h-8 border-2 border-slate-900 dark:border-white border-t-transparent rounded-full animate-spin"></div>
          <p className="mt-3 text-xs font-medium text-slate-500">Cargando compras de eBay...</p>
        </div>
      ) : comprasFiltradas.length === 0 ? (
        <div className="text-center py-16 px-4 bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-800">
          <ShoppingBag className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            {searchTerm ? 'No se encontraron compras con esa búsqueda' : 'No hay compras en esta vista'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto mt-1 mb-4">
            {compras.length === 0 
              ? 'Usa la Extensión de Chrome en tu cuenta de eBay para importar tus compras automáticamente.'
              : 'Intenta cambiar los filtros seleccionados o el término de búsqueda.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {comprasFiltradas.map((item) => {
            const invObj = getLinkedInventoryItem(item);
            const trkDoc = getLinkedTrackingDoc(item, invObj);
            const hasInv = Boolean(invObj?.item);
            const isSelected = selectedIds.includes(item.id);

            const isPendiente = !hasInv;
            const isDescartado = item.estado === 'descartado';

            // Datos de Inventario
            const invTitle = invObj?.item ? `${invObj.item.marca || ''} ${invObj.item.modelo || invObj.item.nombre || ''}`.trim() : null;
            const invFoto = invObj?.item?.imagenes?.[0] || invObj?.item?.imagen || null;
            const invPrecioVenta = invObj?.item?.precio ? Number(invObj.item.precio) : null;
            const invDisponibilidad = invObj?.item?.disponibilidad || null;
            const ebayPurchaseUrl = getEbayPurchaseUrl(item, invObj);

            // Datos de Tracking USA
            const trackingUsa = (item.tracking_usa || trkDoc?.tracking_usa || '').trim().toUpperCase();
            const courierUsa = trkDoc?.courier_usa || item.courier_usa || 'usps';
            const trackingUrlUsa = trackingUsa ? getTrackingUrlUsa(courierUsa, trackingUsa) : null;

            // Datos de Tracking VZLA
            const trackingVzla = (trkDoc?.tracking_vzla || item.tracking_vzla || '').trim().toUpperCase();
            const courierVzla = trkDoc?.courier_vzla || item.courier_vzla || 'liberty';
            const courierVzlaConfig = getCourierVzlaConfig(courierVzla);
            const zoomTrackingUrl = trkDoc?.zoom_tracking_url || item.zoom_tracking_url || '';
            const trackingUrlVzla = trackingVzla ? getTrackingUrlVzla(courierVzla, trackingVzla, zoomTrackingUrl) : null;
            const zoomCostoBcv = Number(trkDoc?.zoom_costo_bcv_usd || item.zoom_costo_bcv_usd || invObj?.item?.zoom_costo_bcv_usd || 0);
            const zoomPagado = Boolean(trkDoc?.zoom_pagado ?? item.zoom_pagado);
            const tasaBcvUsd = Number(tasas?.bcv_usd || 0);
            const zoomCostoBs = zoomCostoBcv > 0 && tasaBcvUsd > 0 ? Math.round(zoomCostoBcv * tasaBcvUsd * 100) / 100 : 0;

            // Evaluación de Estado Logístico Centralizada
            const evalStatus = evaluarEstadoLogisticoItem(item, invObj, trkDoc);
            const isPrealerted = evalStatus.isPrealerted;
            const isUsaDelivered = evalStatus.isUsaDelivered;

            // Estados operativos de inventario
            const isDisponible = invDisponibilidad === 'Disponible';
            const isVendido = invDisponibilidad === 'No disponible';
            const tieneEnvio = invObj?.item ? tieneEnvioPagado(invObj.item) : false;
            const tieneEnvioFlete = tieneEnvio || Boolean(trkDoc?.flete_monto && Number(trkDoc.flete_monto) > 0);
            const isEnTaller = evalStatus.isEnTaller;

            // Variables de Estado en Vivo (Live Shipping Status)
            const vzlaUltimoEstado = trkDoc?.tracking_vzla_ultimo_estado || item.tracking_vzla_ultimo_estado || null;
            const vzlaFechaEstado = trkDoc?.tracking_vzla_fecha_estado || item.tracking_vzla_fecha_estado || null;
            const isAutoVzla = Boolean(trkDoc?.auto_detectado_vzla || item.auto_detectado_vzla);
            const normVzla = vzlaUltimoEstado ? normalizarEstadoTracking(vzlaUltimoEstado, courierVzla) : null;

            const usaUltimoEstado = trkDoc?.tracking_usa_ultimo_estado || item.tracking_usa_ultimo_estado || null;
            const normUsa = usaUltimoEstado ? normalizarEstadoTracking(usaUltimoEstado, courierUsa) : null;
            const esTallerOEntregado = isDisponible || isEnTaller || trkDoc?.estado === 'ya_recogido' || esEstadoEntregado(vzlaUltimoEstado);

            // Margen y finanzas calculadas
            const costoNum = Number(item.precio || 0);
            const pvpNum = invPrecioVenta ? Number(invPrecioVenta) : 0;
            const margenGanancia = (pvpNum > 0 && costoNum > 0) ? (pvpNum - costoNum) : null;
            const margenPct = (margenGanancia !== null && costoNum > 0) ? Math.round((margenGanancia / costoNum) * 100) : null;

            // Estado único de ciclo de vida (Single Source of Truth)
            let lifecycleBadge = null;
            if (isDescartado) {
              lifecycleBadge = { label: 'Descartado', dot: 'bg-slate-400', cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border-slate-200 dark:border-slate-700' };
            } else if (evalStatus.isVendido) {
              lifecycleBadge = { label: 'Vendido', dot: 'bg-slate-500', cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700' };
            } else if (evalStatus.isDisponible) {
              lifecycleBadge = { label: 'Disponible para Venta', dot: 'bg-emerald-500', cls: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800' };
            } else if (evalStatus.isEnTaller) {
              lifecycleBadge = { label: 'En Taller • Preparación', dot: 'bg-indigo-500', cls: 'bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800' };
            } else if (evalStatus.isEnVzla) {
              const labelVzla = vzlaUltimoEstado || (evalStatus.isUsaDelivered ? 'Entregado en Miami' : 'Tránsito a Vzla');
              const isDisp = /disponible|retiro|agencia|sucursal/i.test(vzlaUltimoEstado || '');
              lifecycleBadge = { 
                label: labelVzla, 
                dot: isDisp ? 'bg-amber-500' : 'bg-purple-500', 
                cls: isDisp 
                  ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800' 
                  : 'bg-purple-50 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300 border-purple-200 dark:border-purple-800' 
              };
            } else if (evalStatus.isEnUsa) {
              lifecycleBadge = { 
                label: 'En Tránsito USA', 
                dot: 'bg-blue-500', 
                cls: 'bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-800' 
              };
            } else if (esSinPagar(item, evalStatus)) {
              lifecycleBadge = {
                label: 'Sin Pagar en eBay',
                dot: 'bg-red-500 animate-pulse',
                cls: 'bg-red-50 text-red-800 dark:bg-red-950/70 dark:text-red-200 border-red-300 dark:border-red-800 font-bold'
              };
            } else if (!evalStatus.hasInv) {
              lifecycleBadge = { label: 'Falta en Catálogo', dot: 'bg-rose-500', cls: 'bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800' };
            } else {
              lifecycleBadge = { label: 'En Inventario', dot: 'bg-slate-500', cls: 'bg-slate-50 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700' };
            }

            const ebayPhoto = item.foto_url || null;
            const stockPhoto = invFoto || null;
            const hasBothPhotos = Boolean(ebayPhoto && stockPhoto);

            return (
              <div 
                key={item.id}
                className={`p-4 sm:p-5 rounded-2xl border transition-all duration-150 flex flex-col gap-3.5 ${
                  isSelected
                    ? 'ring-2 ring-emerald-500 border-emerald-500 bg-emerald-50/20 dark:bg-emerald-950/20 shadow-sm'
                    : isPendiente 
                    ? 'bg-white dark:bg-slate-900 border-rose-200/80 dark:border-rose-900/40 hover:border-rose-300 shadow-2xs' 
                    : isVendido
                    ? 'bg-slate-50/50 dark:bg-slate-900/30 border-slate-200/80 dark:border-slate-800/80 opacity-75'
                    : isDescartado
                    ? 'bg-slate-50/40 dark:bg-slate-900/20 border-slate-200/60 dark:border-slate-800/60 opacity-60'
                    : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 shadow-2xs'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Bloque Izquierdo: Checkbox + Fotografía & Información Principal */}
                  <div className="flex items-start gap-3 sm:gap-4 flex-1 min-w-0">
                    {/* Checkbox de Selección Múltiple */}
                    <div className="pt-2 sm:pt-2.5 shrink-0 flex items-center justify-center">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(item.id)}
                        className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-emerald-600 focus:ring-emerald-500 cursor-pointer transition"
                        title={hasInv ? "Seleccionar para flete dividido o gastos extras en lote" : "Pendiente de ficha en inventario"}
                      />
                    </div>

                    {/* Contenedor Fotográfico con Hover Swap eBay -> Stock */}
                    <div 
                      className="group/photo relative w-20 h-20 sm:w-22 sm:h-22 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 overflow-hidden shrink-0 flex items-center justify-center select-none"
                      title={hasBothPhotos ? "Foto de eBay (Pasa el cursor para ver foto de Stock)" : (ebayPhoto ? "Foto de eBay" : (stockPhoto ? "Foto de Stock" : "Sin foto"))}
                    >
                      {hasBothPhotos ? (
                        <>
                          {/* 1. Foto eBay (Base por defecto) */}
                          <img 
                            src={ebayPhoto} 
                            alt={`eBay: ${item.titulo}`} 
                            className="absolute inset-0 w-full h-full object-cover transition-opacity duration-300 group-hover/photo:opacity-0" 
                            onError={(e) => { e.target.style.display = 'none'; }} 
                          />
                          {/* 2. Foto Stock (Aparece al hacer hover) */}
                          <img 
                            src={stockPhoto} 
                            alt={`Stock: ${invTitle || item.titulo}`} 
                            className="absolute inset-0 w-full h-full object-cover opacity-0 transition-opacity duration-300 group-hover/photo:opacity-100" 
                            onError={(e) => { e.target.style.display = 'none'; }} 
                          />
                          {/* Micro-píldora indicadora */}
                          <div className="absolute bottom-1 inset-x-1 flex items-center justify-between px-1.5 py-0.5 rounded-md bg-black/75 backdrop-blur-xs text-[9px] font-mono text-white pointer-events-none transition-all">
                            <span className="font-semibold tracking-wider group-hover/photo:hidden">eBay</span>
                            <span className="font-semibold tracking-wider hidden group-hover/photo:inline text-emerald-300">Stock</span>
                            <div className="flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-white group-hover/photo:bg-white/40 transition-colors"></span>
                              <span className="w-1.5 h-1.5 rounded-full bg-white/40 group-hover/photo:bg-emerald-400 transition-colors"></span>
                            </div>
                          </div>
                        </>
                      ) : ebayPhoto ? (
                        <>
                          <img 
                            src={ebayPhoto} 
                            alt={item.titulo} 
                            className="w-full h-full object-cover"
                            onError={(e) => { e.target.style.display = 'none'; }} 
                          />
                          <span className="absolute bottom-1 left-1 px-1.5 py-0.2 rounded text-[9px] font-mono font-semibold bg-black/60 text-white backdrop-blur-xs">
                            eBay
                          </span>
                        </>
                      ) : stockPhoto ? (
                        <>
                          <img 
                            src={stockPhoto} 
                            alt={invTitle || item.titulo} 
                            className="w-full h-full object-cover"
                            onError={(e) => { e.target.style.display = 'none'; }} 
                          />
                          <span className="absolute bottom-1 left-1 px-1.5 py-0.2 rounded text-[9px] font-mono font-semibold bg-emerald-950/80 text-emerald-300 backdrop-blur-xs">
                            Stock
                          </span>
                        </>
                      ) : (
                        <div className="flex flex-col items-center justify-center text-slate-400">
                          {invObj?.type === 'componente' ? <Package className="w-6 h-6" /> : <Laptop className="w-6 h-6" />}
                        </div>
                      )}
                    </div>

                    {/* Contenido Central: Ciclo de vida, Títulos, Precios y Trackings */}
                    <div className="flex-1 min-w-0 space-y-1.5">
                      {/* Meta Tags superiores */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {/* Estado principal único */}
                        {lifecycleBadge && (
                          <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium rounded-md border ${lifecycleBadge.cls}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${lifecycleBadge.dot}`}></span>
                            <span>{lifecycleBadge.label}</span>
                          </span>
                        )}

                        {/* Etiqueta separada de Prealertado (sutil, sin tanto énfasis) */}
                        {evalStatus.isPrealerted && !evalStatus.isDisponible && !evalStatus.isVendido && !evalStatus.isEnTaller && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium rounded-md border bg-slate-100/90 text-slate-600 dark:bg-slate-800/90 dark:text-slate-300 border-slate-200 dark:border-slate-700">
                            <Check className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400" />
                            <span>Prealertado</span>
                          </span>
                        )}

                        {/* Badge de Lote Dividido */}
                        {item.es_lote_dividido && (
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold rounded-md border bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300 border-violet-200 dark:border-violet-800"
                            title={`Compra dividida en ${item.lote_total || '?'} unidades (Total lote: $${Number(item.precio_lote_original || 0).toFixed(2)})`}
                          >
                            <Split className="w-2.5 h-2.5" />
                            <span>Lote {item.lote_indice || 1}/{item.lote_total || 2}</span>
                          </span>
                        )}

                        {/* Order ID de eBay */}
                        {editingOrderId === item.id ? (
                          <div className="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-md border border-slate-300 dark:border-slate-700">
                            <span className="text-[10px] font-mono text-slate-400 pl-1">#</span>
                            <input
                              type="text"
                              placeholder="06-15295-97160"
                              value={editingOrderVal}
                              onChange={(e) => setEditingOrderVal(e.target.value)}
                              className="w-32 px-1 py-0.5 text-[11px] font-mono font-medium text-slate-900 dark:text-white bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded focus:outline-hidden"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveOrderId(item.id);
                                if (e.key === 'Escape') setEditingOrderId(null);
                              }}
                            />
                            <button
                              onClick={() => handleSaveOrderId(item.id)}
                              className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"
                              title="Guardar Order ID"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                            <button
                              onClick={() => setEditingOrderId(null)}
                              className="p-1 text-slate-400 hover:bg-slate-200 rounded"
                              title="Cancelar"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 bg-slate-100/70 dark:bg-slate-800/70 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700">
                            <span>#{item.orderId || 'Sin ID'}</span>
                            <button
                              onClick={() => handleStartEditOrderId(item)}
                              title="Editar Order ID"
                              className="p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
                            >
                              <Edit2 className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        )}

                        {/* Fecha de compra */}
                        {item.fecha_compra && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-400 dark:text-slate-500 ml-1">
                            <Calendar className="w-3 h-3 text-slate-400" />
                            {item.fecha_compra}
                          </span>
                        )}
                      </div>

                      {/* Títulos y Enlaces */}
                      <div>
                        {hasInv ? (
                          <div className="space-y-0.5">
                            {/* Título formal en inventario -> Redirige al link de compra de eBay en nueva pestaña */}
                            {ebayPurchaseUrl ? (
                              <a
                                href={ebayPurchaseUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 text-left line-clamp-1 inline-flex items-center gap-1.5 group/ebay transition"
                                title="Abrir publicación de compra en eBay en nueva pestaña"
                              >
                                <span>{invTitle}</span>
                                <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover/ebay:text-blue-600 transition shrink-0" />
                              </a>
                            ) : (
                              <h4 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white line-clamp-1">
                                <span>{invTitle}</span>
                              </h4>
                            )}
                            {/* Subtítulo: Título original de compra en eBay */}
                            <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                              <span className="truncate max-w-lg">{item.titulo}</span>
                              {ebayPurchaseUrl && (
                                <a 
                                  href={ebayPurchaseUrl} 
                                  target="_blank" 
                                  rel="noreferrer"
                                  title="Ver publicación original en eBay"
                                  className="text-slate-400 hover:text-blue-600 transition shrink-0 ml-0.5"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            <h4 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white line-clamp-1 flex items-center gap-1.5">
                              {ebayPurchaseUrl ? (
                                <a
                                  href={ebayPurchaseUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  title="Ver publicación de compra en eBay en nueva pestaña"
                                  className="hover:text-blue-600 dark:hover:text-blue-400 inline-flex items-center gap-1.5 group/ebay transition"
                                >
                                  <span>{item.titulo}</span>
                                  <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover/ebay:text-blue-600 transition shrink-0" />
                                </a>
                              ) : (
                                <span>{item.titulo}</span>
                              )}
                            </h4>
                            <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                              Pendiente por registrar especificaciones en inventario
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Métricas Financieras: Costo, PVP y Margen Discreto */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300 pt-0.5">
                        {/* Costo de Compra eBay (Editable) */}
                        {editingPriceId === item.id ? (
                          <div className="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-md border border-slate-300 dark:border-slate-700">
                            <span className="text-slate-400 font-mono text-xs pl-1">$</span>
                            <input
                              type="number"
                              step="0.01"
                              value={editingPriceVal}
                              onChange={(e) => setEditingPriceVal(e.target.value)}
                              className="w-20 px-1 py-0.5 text-xs font-mono font-semibold text-slate-900 dark:text-white bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded focus:outline-hidden"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSavePrice(item.id);
                                if (e.key === 'Escape') setEditingPriceId(null);
                              }}
                            />
                            <button onClick={() => handleSavePrice(item.id)} className="p-1 text-emerald-600 hover:bg-emerald-50 rounded">
                              <Check className="w-3 h-3" />
                            </button>
                            <button onClick={() => setEditingPriceId(null)} className="p-1 text-slate-400 hover:bg-slate-200 rounded">
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <span className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Costo:</span>
                            <span 
                              onClick={() => handleStartEditPrice(item)}
                              className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 cursor-pointer hover:underline"
                              title="Clic para editar costo de compra"
                            >
                              ${costoNum.toFixed(2)} USD
                            </span>
                            <button onClick={() => handleStartEditPrice(item)} className="p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200" title="Editar costo">
                              <Edit2 className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        )}

                        {/* Precio de Venta PVP */}
                        {hasInv && (
                          <div className="inline-flex items-center gap-1">
                            <span className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">PVP:</span>
                            {pvpNum > 0 ? (
                              <span className="font-mono font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                                ${pvpNum.toFixed(2)} USD
                              </span>
                            ) : (
                              <button
                                onClick={() => {
                                  if (invObj.type === 'laptop') navigate(`/admin/edit/${invObj.item.id}`);
                                  else navigate(`/admin/components/edit/${invObj.item.id}`);
                                }}
                                className="font-medium text-amber-600 dark:text-amber-400 text-xs hover:underline"
                                title="Clic para ir a la ficha y fijar PVP"
                              >
                                Falta fijar PVP
                              </button>
                            )}
                          </div>
                        )}

                        {/* Margen Calculado Discreto (Sin protagonismo ni color chillón) */}
                        {margenGanancia !== null && (
                          <span 
                            className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400 dark:text-slate-500 font-normal"
                            title={`Margen estimado: $${margenGanancia.toFixed(2)} USD (${margenPct}%)`}
                          >
                            <span>Margen:</span>
                            <span className="tabular-nums font-medium text-slate-600 dark:text-slate-400">
                              {margenGanancia >= 0 ? `+$${margenGanancia.toFixed(0)}` : `-$${Math.abs(margenGanancia).toFixed(0)}`}
                            </span>
                            {margenPct !== null && <span className="text-[10px]">({margenPct}%)</span>}
                          </span>
                        )}

                        {/* Vendedor (Discreto) */}
                        {item.vendedor && (
                          <span className="text-[11px] text-slate-400 dark:text-slate-500">
                            Vendedor: <span className="text-slate-600 dark:text-slate-400">{item.vendedor}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Bloque Derecho: Acciones de Conversión e Inventario */}
                  <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-200 dark:border-slate-800 shrink-0">
                    {/* Si aún NO está en inventario: Botones para Agregar */}
                    {!hasInv && (
                      <>
                        <button
                          onClick={() => handleConvertToLaptop(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition shadow-2xs"
                          title="Crear ficha de Laptop con estos datos precargados"
                        >
                          <Laptop className="w-3.5 h-3.5" />
                          <span>+ Laptop</span>
                        </button>

                        <button
                          onClick={() => handleConvertToComponent(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition"
                          title="Crear componente con estos datos precargados"
                        >
                          <Package className="w-3.5 h-3.5 text-slate-500" />
                          <span>+ Parte</span>
                        </button>

                        <button
                          onClick={() => handleOpenLinkModal(item)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50/80 dark:bg-indigo-950/40 hover:bg-indigo-100 border border-indigo-200 dark:border-indigo-900 rounded-lg transition"
                          title="Vincular con un producto ya existente en inventario"
                        >
                          <LinkIcon className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                          <span>Vincular</span>
                        </button>

                        {!item.es_lote_dividido && (
                          <button
                            onClick={() => handleOpenSplitModal(item)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-violet-700 dark:text-violet-300 bg-violet-50/80 dark:bg-violet-950/40 hover:bg-violet-100 dark:hover:bg-violet-900/50 border border-violet-200 dark:border-violet-800 rounded-lg transition"
                            title="Dividir esta compra en 2 o más equipos (repartir costo y compartir tracking)"
                          >
                            <Split className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                            <span>Dividir lote</span>
                          </button>
                        )}
                      </>
                    )}

                    {/* Si YA está en inventario: Botones para Ver en Inventario y Editar Ficha */}
                    {hasInv && invObj?.item && (
                      <>
                        <button
                          onClick={() => {
                            if (invObj.type === 'laptop') {
                              navigate(`/admin?highlight=${invObj.item.id}`);
                            } else {
                              navigate(`/admin/components?highlight=${invObj.item.id}`);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/50 border border-teal-200 dark:border-teal-800 rounded-lg transition shadow-2xs"
                          title="Ubicar y seleccionar este equipo en el listado de inventario"
                        >
                          <LayoutDashboard className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                          <span>Ver en Inventario</span>
                        </button>

                        <button
                          onClick={() => {
                            if (invObj.type === 'laptop') navigate(`/admin/edit/${invObj.item.id}`);
                            else navigate(`/admin/components/edit/${invObj.item.id}`);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 border border-emerald-200 dark:border-emerald-800 rounded-lg transition shadow-2xs"
                          title="Abrir y editar la ficha del equipo en inventario"
                        >
                          <Edit2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>Editar Ficha</span>
                        </button>

                        <button
                          onClick={() => handleUnlink(item)}
                          className="p-1.5 text-slate-400 hover:text-amber-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                          title="Desvincular ficha de inventario"
                        >
                          <Unlink className="w-4 h-4" />
                        </button>
                      </>
                    )}

                    {/* Descartar / Restaurar */}
                    <button
                      onClick={() => handleToggleDescartar(item)}
                      className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                      title={isDescartado ? "Restaurar compra" : "Descartar compra"}
                    >
                      {isDescartado ? <RotateCcw className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                    </button>

                    {/* Eliminar */}
                    <button
                      onClick={() => setDeleteConfirm({ open: true, id: item.id, title: item.titulo })}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                      title="Eliminar compra"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Bloque Logístico Unificado: Pipeline Integral USA ➔ VZLA ➔ Taller */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800/60 text-xs">
                    
                    <div className="flex flex-wrap items-center gap-2 sm:gap-3 flex-1 min-w-0">
                      {/* TRAMO 1: USA (Hacia Miami) */}
                      <div className="inline-flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1">
                          <Package className="w-3 h-3 text-amber-500 shrink-0" />
                          <span>USA</span>
                        </span>

                        {trackingUsa ? (
                          <div className="inline-flex items-center gap-1 bg-white dark:bg-slate-900 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700/80 shadow-2xs">
                            <span className="font-semibold text-slate-600 dark:text-slate-300 text-[10px] uppercase">
                              {courierUsa}:
                            </span>
                            {trackingUrlUsa ? (
                              <a 
                                href={trackingUrlUsa} 
                                target="_blank" 
                                rel="noreferrer" 
                                className="font-mono text-blue-600 dark:text-blue-400 hover:underline font-medium text-[11px] flex items-center gap-0.5"
                                title="Ver tracking en web oficial"
                              >
                                {trackingUsa}
                                <ExternalLink className="w-2.5 h-2.5 opacity-60 shrink-0" />
                              </a>
                            ) : (
                              <span className="font-mono font-medium text-slate-800 dark:text-slate-200 text-[11px]">
                                {trackingUsa}
                              </span>
                            )}
                            <button 
                              onClick={() => handleOpenQuickTracking(item)} 
                              className="p-0.5 text-slate-400 hover:text-blue-600 transition" 
                              title="Editar Tracking USA"
                            >
                              <Edit2 className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        ) : (
                          <button 
                            onClick={() => handleOpenQuickTracking(item)} 
                            className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 font-medium hover:underline bg-white dark:bg-slate-900 px-2 py-0.5 rounded-md border border-dashed border-blue-300 dark:border-blue-800"
                          >
                            <Plus className="w-2.5 h-2.5" />
                            <span>Tracking USA</span>
                          </button>
                        )}

                        {/* Estado del Tramo USA */}
                        {trackingUsa && (
                          isUsaDelivered ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded bg-emerald-100/80 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              <Check className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400" />
                              <span>En Miami</span>
                            </span>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              {usaUltimoEstado ? (
                                <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border ${normUsa ? normUsa.badge : 'bg-blue-50 text-blue-800 border-blue-200'}`}>
                                  <span className={`w-1.5 h-1.5 rounded-full ${normUsa ? normUsa.dot : 'bg-blue-500'}`}></span>
                                  <span className="max-w-[130px] truncate">{usaUltimoEstado}</span>
                                </span>
                              ) : (
                                <span className="text-[10px] text-slate-500">En tránsito</span>
                              )}
                              <button
                                type="button"
                                onClick={() => handleTogglePrealerta(item, trkDoc)}
                                className={`px-1.5 py-0.5 text-[10px] font-medium rounded transition inline-flex items-center gap-0.5 border ${
                                  isPrealerted
                                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                                    : 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 border-amber-200 dark:border-amber-800 hover:bg-amber-100'
                                }`}
                                title={isPrealerted ? "Prealertado. Clic para desmarcar" : "Clic para marcar como Prealertado"}
                              >
                                {isPrealerted ? <Check className="w-2.5 h-2.5 text-blue-600" /> : <AlertTriangle className="w-2.5 h-2.5 text-amber-600" />}
                                <span>{isPrealerted ? 'Prealertado' : 'Prealertar'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMarcarEntregadoMiami(item, trkDoc)}
                                className="text-[10px] text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400 underline font-medium"
                                title="Marcar manualmente que ya llegó a Miami"
                              >
                                ¿Llegó?
                              </button>
                            </div>
                          )
                        )}
                      </div>

                      {/* Divisor de flujo */}
                      <ArrowRight className="w-3 h-3 text-slate-300 dark:text-slate-600 hidden sm:block shrink-0" />

                      {/* TRAMO 2: VENEZUELA (Hacia Taller) */}
                      <div className="inline-flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1">
                          <Truck className="w-3 h-3 text-sky-500 shrink-0" />
                          <span>VZLA</span>
                        </span>

                        {trackingVzla ? (
                          <div className="inline-flex items-center gap-1 bg-white dark:bg-slate-900 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700/80 shadow-2xs">
                            <span className="font-semibold text-slate-600 dark:text-slate-300 text-[10px] uppercase">
                              {courierVzlaConfig?.nombre || courierVzla}:
                            </span>
                            {trackingUrlVzla ? (
                              <a 
                                href={trackingUrlVzla} 
                                target="_blank" 
                                rel="noreferrer" 
                                className="font-mono text-emerald-700 dark:text-emerald-400 hover:underline font-medium text-[11px] flex items-center gap-0.5"
                                title="Rastrear en web del courier de Venezuela"
                              >
                                {trackingVzla}
                                <ExternalLink className="w-2.5 h-2.5 opacity-60 shrink-0" />
                              </a>
                            ) : (
                              <span className="font-mono font-medium text-slate-800 dark:text-slate-200 text-[11px]">
                                {trackingVzla}
                              </span>
                            )}
                            <button 
                              onClick={() => handleOpenQuickVzla(item, trkDoc)} 
                              className="p-0.5 text-slate-400 hover:text-emerald-600 transition" 
                              title="Editar Guía VZLA"
                            >
                              <Edit2 className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        ) : (
                          <button 
                            onClick={() => handleOpenQuickVzla(item, trkDoc)} 
                            className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400 font-medium hover:underline bg-white dark:bg-slate-900 px-2 py-0.5 rounded-md border border-dashed border-emerald-300 dark:border-emerald-800"
                          >
                            <Plus className="w-2.5 h-2.5" />
                            <span>Guía VZLA</span>
                          </button>
                        )}

                        {/* Estado en vivo VZLA */}
                        {trackingVzla ? (
                          <div className="inline-flex items-center gap-1">
                            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border ${normVzla ? normVzla.badge : 'bg-purple-50 text-purple-800 border-purple-200'}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${normVzla ? normVzla.dot : 'bg-purple-500'}`}></span>
                              <span className="max-w-[130px] truncate">{vzlaUltimoEstado || normVzla?.label || 'En tránsito'}</span>
                            </span>
                            {isAutoVzla && (
                              <span className="px-1 py-0.2 text-[9px] font-semibold rounded bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200 dark:border-purple-800 flex items-center gap-0.5" title="Guía detectada automáticamente">
                                <Sparkles className="w-2 h-2" />
                                <span>Auto</span>
                              </span>
                            )}
                            {courierVzla === 'zoom' && zoomCostoBcv > 0 && (
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded border ${
                                  zoomPagado
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                    : 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                }`}
                                title={`Costo de envío Casilleros Zoom: $${zoomCostoBcv.toFixed(2)} BCV${zoomCostoBs > 0 ? ` (~Bs ${zoomCostoBs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : ''} • ${zoomPagado ? 'Pagado' : 'Pendiente de pago'}`}
                              >
                                <DollarSign className="w-2.5 h-2.5 shrink-0" />
                                <span>
                                  BCV ${zoomCostoBcv.toFixed(2)}
                                  {zoomCostoBs > 0 ? ` · Bs ${zoomCostoBs.toLocaleString('es-VE', { maximumFractionDigits: 0 })}` : ''}
                                  {zoomPagado ? ' ✓' : ''}
                                </span>
                              </span>
                            )}
                          </div>
                        ) : isUsaDelivered ? (
                          <span className="text-[10px] text-slate-400 italic">Esperando guía</span>
                        ) : null}

                        {/* Estado / Botón de Taller */}
                        {isVendido ? (
                          <span className="text-[10px] font-medium text-slate-400">Vendido</span>
                        ) : isDisponible ? (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 rounded border border-teal-200 dark:border-teal-800">
                            <Check className="w-2.5 h-2.5" />
                            <span>En Venta</span>
                          </span>
                        ) : isEnTaller ? (
                          <div className="inline-flex items-center gap-1">
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 rounded border border-indigo-200 dark:border-indigo-800">
                              <Check className="w-2.5 h-2.5" />
                              <span>En Taller</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => handleQuitarDeTaller(item, trkDoc, invObj)}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 hover:text-rose-700 hover:bg-rose-50 hover:border-rose-200 dark:hover:text-rose-300 dark:hover:bg-rose-950/50 dark:hover:border-rose-800 rounded border border-slate-200 dark:border-slate-700 transition"
                              title="Quitar de Taller (si se marcó por error) y devolver a su estado anterior"
                            >
                              <RotateCcw className="w-2.5 h-2.5" />
                              <span>Quitar</span>
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleMarcarLlegadaTaller(item, trkDoc, invObj)}
                            className="px-2 py-0.5 text-[10px] font-semibold rounded bg-slate-900 text-white dark:bg-white dark:text-slate-950 hover:opacity-90 transition flex items-center gap-1 shadow-2xs"
                            title="Marcar que el equipo ya llegó físicamente al taller Smartbits"
                          >
                            <MapPin className="w-2.5 h-2.5" />
                            <span>Llegó a Taller</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Fecha de actualización / Flete resumen */}
                    <div className="flex items-center gap-2 self-end md:self-center shrink-0">
                      {tieneEnvioFlete ? (
                        <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          <span>Flete pagado {trkDoc?.flete_monto ? `($${Number(trkDoc.flete_monto).toFixed(2)})` : ''}</span>
                          <button
                            type="button"
                            onClick={() => handleOpenGastosFlete(item, trkDoc, invObj)}
                            className="text-slate-400 hover:text-slate-600 underline text-[10px] ml-0.5"
                          >
                            Ver
                          </button>
                        </span>
                      ) : null}
                      {(vzlaFechaEstado || trkDoc?.fecha_actualizacion) && (
                        <span className="text-[10px] text-slate-400 font-mono" title="Última actualización de rastreo">
                          {formatTrackingDate(vzlaFechaEstado || trkDoc?.fecha_actualizacion?.toDate?.())}
                        </span>
                      )}
                    </div>

                  </div>

                  {/* Alerta Compacta si está en Taller o Disponible y falta registrar el Flete */}
                  {!tieneEnvioFlete && esTallerOEntregado && (
                    <div className="mt-2 px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/80 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
                        <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span className="text-[11px] font-medium">
                          <strong>Atención:</strong> {isDisponible ? 'Equipo disponible sin registrar flete de envío.' : 'En taller sin registrar flete de envío.'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenGastosFlete(item, trkDoc, invObj)}
                        className="px-2.5 py-1 text-[11px] font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-md shadow-2xs transition flex items-center gap-1 shrink-0"
                      >
                        <Truck className="w-3 h-3" />
                        <span>Registrar Flete</span>
                      </button>
                    </div>
                  )}
                </div>

              </div>
            );
          })}
        </div>
      )}

      {/* MODAL: Vincular Compra con Inventario Existente (ResponsiveSheet) */}
      <ResponsiveSheet
        open={Boolean(isLinkModalOpen && activeEbayItemForLink)}
        onClose={() => setIsLinkModalOpen(false)}
        title="Vincular con Inventario Existente"
        subtitle="Marca esta compra como ingresada y asóciala a su equipo o componente"
        icon={LinkIcon}
        size="lg"
        footer={
          <div className="flex gap-2.5 sm:justify-end">
            <button
              type="button"
              onClick={() => setIsLinkModalOpen(false)}
              className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-semibold text-gray-800 dark:text-white bg-gray-200/80 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-xl sm:rounded-lg cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmManualLink}
              disabled={linkingProcessing || (linkActiveTab !== 'directo' && !selectedInventoryItem)}
              className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-xl sm:rounded-lg shadow-sm transition cursor-pointer"
            >
              {linkingProcessing ? 'Vinculando...' : 'Confirmar Vinculación'}
            </button>
          </div>
        }
      >
        {activeEbayItemForLink && (
          <div className="space-y-4">
            {/* Compra de eBay seleccionada */}
            <div className="p-3 bg-gray-50 dark:bg-gray-900/60 rounded-xl border border-gray-200 dark:border-gray-700 flex items-center gap-3">
              {activeEbayItemForLink.foto_url && (
                <img src={activeEbayItemForLink.foto_url} alt="" className="w-12 h-12 object-cover rounded-lg shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-gray-900 dark:text-white line-clamp-2">
                  {activeEbayItemForLink.titulo}
                </p>
                <p className="text-xs text-emerald-600 font-semibold mt-0.5">
                  ${Number(activeEbayItemForLink.precio).toFixed(2)} USD • Orden #{activeEbayItemForLink.orderId}
                </p>
              </div>
            </div>

            {/* Selector de Pestañas de Vinculación */}
            <div className="flex flex-wrap items-center gap-1.5 border-b border-gray-200 dark:border-gray-700 pb-2.5">
              <button
                type="button"
                onClick={() => { setLinkActiveTab('laptops'); setSelectedInventoryItem(null); }}
                className={`px-3 py-2 text-xs font-bold rounded-lg transition cursor-pointer ${
                  linkActiveTab === 'laptops'
                    ? 'bg-blue-600 text-white'
                    : 'text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800'
                }`}
              >
                Laptops ({laptops.length})
              </button>
              <button
                type="button"
                onClick={() => { setLinkActiveTab('componentes'); setSelectedInventoryItem(null); }}
                className={`px-3 py-2 text-xs font-bold rounded-lg transition cursor-pointer ${
                  linkActiveTab === 'componentes'
                    ? 'bg-blue-600 text-white'
                    : 'text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800'
                }`}
              >
                Componentes ({componentes.length})
              </button>
              <button
                type="button"
                onClick={() => { setLinkActiveTab('directo'); setSelectedInventoryItem(null); }}
                className={`px-3 py-2 text-xs font-bold rounded-lg transition cursor-pointer ${
                  linkActiveTab === 'directo'
                    ? 'bg-purple-600 text-white'
                    : 'text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800'
                }`}
              >
                Sin asociar ficha
              </button>
            </div>

            {/* Buscador de productos si no es directo */}
            {linkActiveTab !== 'directo' && (
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder={`Buscar en ${linkActiveTab}...`}
                  value={linkSearchTerm}
                  onChange={(e) => setLinkSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 text-sm bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-gray-900 dark:text-white"
                />
              </div>
            )}

            {/* Lista de productos para seleccionar */}
            {linkActiveTab !== 'directo' ? (
              <div className="max-h-[42dvh] sm:max-h-[260px] overflow-y-auto space-y-1.5 pr-1">
                {(linkActiveTab === 'laptops' ? filteredLaptopsForLink : filteredComponentsForLink).map((inv) => {
                  const isSelected = selectedInventoryItem?.id === inv.id;
                  const title = inv.modelo ? `${inv.marca || ''} ${inv.modelo}` : inv.nombre;
                  const alreadyLinked = linkActiveTab === 'laptops' && Boolean(linkedLaptopsMap[inv.id]);
                  return (
                    <div
                      key={inv.id}
                      onClick={() => setSelectedInventoryItem(inv)}
                      className={`p-3 rounded-xl border text-xs cursor-pointer transition flex items-center justify-between gap-2 ${
                        isSelected
                          ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/50 font-bold'
                          : alreadyLinked
                            ? 'border-amber-200 dark:border-amber-900/40 bg-amber-50/30 dark:bg-amber-950/20 hover:bg-amber-50/60'
                            : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900/50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="truncate text-gray-900 dark:text-white font-medium">{title}</p>
                          {alreadyLinked && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 font-bold shrink-0">
                              Ya Vinculada
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-gray-500 mt-0.5">
                          {inv.precio ? `Venta: $${inv.precio}` : ''} {inv.precio_ebay ? `• Costo eBay: $${inv.precio_ebay}` : ''}
                        </p>
                      </div>
                      <div className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                        isSelected ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-400'
                      }`}>
                        {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 bg-purple-50 dark:bg-purple-950/40 rounded-xl border border-purple-200 dark:border-purple-900 text-xs text-purple-900 dark:text-purple-200 space-y-2">
                <p className="font-bold">Marcar como ingresado en inventario:</p>
                <p>
                  Esta opción marcará la compra de eBay como <strong>"En Inventario"</strong> quitándola de las alertas rojas de pendientes, sin necesidad de crearle o asignarle una ficha individual (ideal para repuestos menores, consumibles o equipos que ya fueron vendidos).
                </p>
              </div>
            )}
          </div>
        )}
      </ResponsiveSheet>

      {/* MODAL: Cuentas eBay (API Automática Multi-cuenta) */}
      <EbayAccountsModal
        open={showEbayApiModal}
        onClose={() => {
          setShowEbayApiModal(false);
          setEbayOauthBanner('');
        }}
        oauthBanner={ebayOauthBanner}
      />

      {/* MODAL: Alertas de Telegram (Plantillas y Prueba) */}
      <TelegramLogisticaModal
        open={showTelegramModal}
        onClose={() => setShowTelegramModal(false)}
      />

      {/* MODAL: Instrucciones y Descarga de la Extensión de Chrome */}
      <ExtensionInstallModal
        isOpen={showHelpModal}
        onClose={() => setShowHelpModal(false)}
      />

      {/* MODAL: Confirmar Eliminación (ResponsiveSheet) */}
      <ResponsiveSheet
        open={deleteConfirm.open}
        onClose={() => setDeleteConfirm({ open: false, id: null, title: '' })}
        title="¿Eliminar registro?"
        icon={AlertTriangle}
        size="sm"
        footer={
          <div className="flex gap-2.5 sm:justify-end">
            <button
              type="button"
              onClick={() => setDeleteConfirm({ open: false, id: null, title: '' })}
              className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-semibold text-gray-800 dark:text-white bg-gray-200/80 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-xl sm:rounded-lg cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleDeleteItem}
              className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-xl sm:rounded-lg cursor-pointer"
            >
              Eliminar
            </button>
          </div>
        }
      >
        <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
          Se eliminará el registro de eBay: <br />
          <strong className="text-gray-900 dark:text-white font-semibold mt-1 inline-block">{deleteConfirm.title}</strong>
        </p>
      </ResponsiveSheet>

      {/* Modal Rápido: Asignar / Editar Tracking USA (ResponsiveSheet) */}
      <ResponsiveSheet
        open={Boolean(quickTrackingModal.open && quickTrackingModal.item)}
        onClose={() => setQuickTrackingModal({ open: false, item: null, tracking_usa: '', courier_usa: 'usps', syncToEnvios: true })}
        title={quickTrackingModal.item?.tracking_usa ? 'Editar Tracking USA' : 'Asignar Tracking USA'}
        subtitle={quickTrackingModal.item?.titulo}
        icon={Package}
        size="sm"
        footer={
          <div className="flex gap-2.5 sm:justify-end">
            <button
              type="button"
              onClick={() => setQuickTrackingModal({ open: false, item: null, tracking_usa: '', courier_usa: 'usps', syncToEnvios: true })}
              className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-semibold text-gray-800 dark:text-white bg-gray-200/80 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-xl sm:rounded-lg cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSaveQuickTracking}
              disabled={linkingProcessing || !quickTrackingModal.tracking_usa.trim()}
              className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 disabled:opacity-50 rounded-xl sm:rounded-lg shadow-sm transition cursor-pointer"
            >
              {linkingProcessing ? 'Guardando...' : 'Guardar Tracking'}
            </button>
          </div>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-gray-700 dark:text-gray-400 mb-1">
              Número de Tracking USA <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={quickTrackingModal.tracking_usa}
              onChange={(e) => handleQuickTrackingNumberChange(e.target.value)}
              placeholder="Ej: 9400111899562537638491 o 1Z9999999999999999"
              className="w-full font-mono text-sm px-3 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-purple-500 focus:outline-hidden dark:text-white uppercase"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 dark:text-gray-400 mb-1">
              Empresa / Courier USA
            </label>
            <select
              value={quickTrackingModal.courier_usa}
              onChange={(e) => setQuickTrackingModal(prev => ({ ...prev, courier_usa: e.target.value }))}
              className="w-full text-sm px-3 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-purple-500 focus:outline-hidden dark:text-white"
            >
              {COURIERS_USA.map(c => (
                <option key={c.id} value={c.id}>{c.icon} {c.nombre}</option>
              ))}
            </select>
            <p className="text-[11px] text-gray-400 mt-1">
              Detecta automáticamente formatos de USPS, UPS, FedEx, etc.
            </p>
          </div>

          <div className="p-3 bg-purple-50 dark:bg-purple-950/40 rounded-xl border border-purple-200 dark:border-purple-900">
            <label className="flex items-start gap-2.5 cursor-pointer text-xs text-purple-950 dark:text-purple-200">
              <input
                type="checkbox"
                checked={quickTrackingModal.syncToEnvios}
                onChange={(e) => setQuickTrackingModal(prev => ({ ...prev, syncToEnvios: e.target.checked }))}
                className="mt-0.5 rounded text-purple-600 focus:ring-purple-500"
              />
              <span>
                <strong>Registrar automáticamente en el módulo de Envíos:</strong> Crea o actualiza la encomienda en estado <em>"Por Prealertar"</em> para que luego solo ingreses el tracking de Venezuela.
              </span>
            </label>
          </div>
        </div>
      </ResponsiveSheet>

      {/* Modal Rápido: Asignar / Editar Tracking VZLA (ResponsiveSheet) */}
      <ResponsiveSheet
        open={Boolean(quickVzlaModal.open && quickVzlaModal.item)}
        onClose={() => setQuickVzlaModal({ open: false, item: null, tracking_id: null, courier_vzla: 'liberty', tracking_vzla: '', saving: false })}
        title={quickVzlaModal.tracking_vzla ? 'Editar Guía Venezuela' : 'Asignar Guía Venezuela'}
        subtitle={quickVzlaModal.item?.titulo}
        icon={Truck}
        size="sm"
        footer={
          <div className="flex gap-2.5 sm:justify-end">
            <button
              type="button"
              onClick={() => setQuickVzlaModal({ open: false, item: null, tracking_id: null, courier_vzla: 'liberty', tracking_vzla: '', saving: false })}
              className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-semibold text-gray-800 dark:text-white bg-gray-200/80 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-xl sm:rounded-lg cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSaveQuickVzla}
              disabled={quickVzlaModal.saving || !quickVzlaModal.tracking_vzla.trim()}
              className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-xl sm:rounded-lg shadow-sm transition cursor-pointer"
            >
              {quickVzlaModal.saving ? 'Guardando...' : 'Guardar Guía VZLA'}
            </button>
          </div>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-gray-700 dark:text-gray-400 mb-1">
              Empresa / Courier en Venezuela <span className="text-red-500">*</span>
            </label>
            <select
              value={quickVzlaModal.courier_vzla}
              onChange={(e) => setQuickVzlaModal(prev => ({ ...prev, courier_vzla: e.target.value }))}
              className="w-full text-sm px-3 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-hidden dark:text-white"
            >
              {COURIERS_VZLA.map(c => (
                <option key={c.id} value={c.id}>{c.icon} {c.nombre}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 dark:text-gray-400 mb-1">
              Número de Guía / Tracking VZLA <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={quickVzlaModal.tracking_vzla}
              onChange={(e) => setQuickVzlaModal(prev => ({ ...prev, tracking_vzla: e.target.value }))}
              placeholder="Ej: LIB-849201 o 1234567890"
              className="w-full font-mono text-sm px-3 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-hidden dark:text-white uppercase"
              autoFocus
            />
          </div>

          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200">
            <p>
              Al guardar, se vinculará a la encomienda y el estado logístico avanzará automáticamente para que puedas monitorear su llegada a Venezuela.
            </p>
          </div>
        </div>
      </ResponsiveSheet>

      {/* Modal: Dividir Lote de Compra en múltiples unidades (ResponsiveSheet) */}
      {(() => {
        const isOpen = Boolean(splitModalState.open && splitModalState.item);
        const totalOriginal = Number(splitModalState.item?.precio) || 0;
        const sumaAsignada = splitModalState.unidades.reduce((acc, u) => acc + (parseFloat(u.precio) || 0), 0);
        const diferencia = Math.round((sumaAsignada - totalOriginal) * 100) / 100;
        const cuadraExacto = Math.abs(diferencia) <= 0.01;

        return (
          <ResponsiveSheet
            open={isOpen}
            onClose={() => setSplitModalState({ open: false, item: null, cantidad: 2, modo: 'equitativo', unidades: [], saving: false })}
            title="Dividir Lote de Compra"
            subtitle={splitModalState.item ? `Orden #${splitModalState.item.orderId || 'S/N'} • Total eBay: $${totalOriginal.toFixed(2)} USD` : undefined}
            icon={Split}
            size="lg"
            footer={
              <div className="flex gap-2.5 sm:justify-end">
                <button
                  type="button"
                  onClick={() => setSplitModalState({ open: false, item: null, cantidad: 2, modo: 'equitativo', unidades: [], saving: false })}
                  className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-semibold text-gray-800 dark:text-white bg-gray-200/80 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-xl sm:rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmSplitLote}
                  disabled={splitModalState.saving}
                  className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-violet-600 hover:bg-violet-700 disabled:opacity-50 rounded-xl sm:rounded-lg shadow-sm transition cursor-pointer"
                >
                  <Split className="w-3.5 h-3.5" />
                  <span>{splitModalState.saving ? 'Dividiendo...' : `Dividir en ${splitModalState.cantidad}`}</span>
                </button>
              </div>
            }
          >
            <div className="space-y-4">
              {/* Controles de cantidad y modo */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 dark:bg-gray-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-gray-700">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-gray-400 mb-1.5">
                    ¿Cuántos equipos trae la compra?
                  </label>
                  <div className="flex items-center gap-1.5">
                    {[2, 3, 4].map(n => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => handleSplitCountChange(n)}
                        className={`min-h-[38px] px-3 py-1.5 text-xs font-bold rounded-lg border transition cursor-pointer ${splitModalState.cantidad === n
                          ? 'bg-violet-600 text-white border-violet-600'
                          : 'bg-white dark:bg-gray-800 text-slate-700 dark:text-white border-slate-200 dark:border-gray-700 hover:border-violet-400'}`}
                      >
                        {n}
                      </button>
                    ))}
                    <input
                      type="number"
                      min="2"
                      max="20"
                      value={splitModalState.cantidad}
                      onChange={(e) => handleSplitCountChange(e.target.value)}
                      className="w-16 min-h-[38px] px-2.5 py-1.5 text-xs font-bold text-center rounded-lg border border-slate-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-slate-800 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-gray-400 mb-1.5">
                    Reparto del costo de compra
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSplitModoChange('equitativo')}
                      className={`min-h-[38px] px-2.5 py-1.5 text-xs font-bold rounded-lg border transition cursor-pointer ${splitModalState.modo === 'equitativo'
                        ? 'bg-violet-600 text-white border-violet-600'
                        : 'bg-white dark:bg-gray-800 text-slate-700 dark:text-white border-slate-200 dark:border-gray-700 hover:border-violet-400'}`}
                    >
                      Partes iguales
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSplitModoChange('manual')}
                      className={`min-h-[38px] px-2.5 py-1.5 text-xs font-bold rounded-lg border transition cursor-pointer ${splitModalState.modo === 'manual'
                        ? 'bg-violet-600 text-white border-violet-600'
                        : 'bg-white dark:bg-gray-800 text-slate-700 dark:text-white border-slate-200 dark:border-gray-700 hover:border-violet-400'}`}
                    >
                      Manual
                    </button>
                  </div>
                </div>
              </div>

              {/* Lista editable de unidades */}
              <div className="space-y-2.5">
                {splitModalState.unidades.map((u, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-800/40"
                  >
                    <div className="flex items-center justify-between sm:justify-start gap-2">
                      <span className="text-[11px] font-mono font-bold text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-950/60 px-2 py-1 rounded-md shrink-0">
                        #{idx + 1}
                      </span>
                      <div className="flex sm:hidden items-center gap-1 shrink-0">
                        <span className="text-xs font-mono text-slate-400">$</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={u.precio}
                          onChange={(e) => handleSplitUnitChange(idx, 'precio', e.target.value)}
                          className="w-24 px-2.5 py-1.5 text-xs font-mono font-bold text-right bg-slate-50 dark:bg-gray-900 border border-slate-200 dark:border-gray-700 rounded-lg text-slate-900 dark:text-white focus:ring-2 focus:ring-violet-500 focus:outline-hidden"
                        />
                      </div>
                    </div>
                    <input
                      type="text"
                      value={u.titulo}
                      onChange={(e) => handleSplitUnitChange(idx, 'titulo', e.target.value)}
                      placeholder={`Nombre del equipo ${idx + 1}`}
                      className="flex-1 min-w-0 px-2.5 py-2 sm:py-1.5 text-xs font-medium bg-slate-50 dark:bg-gray-900 border border-slate-200 dark:border-gray-700 rounded-lg text-slate-800 dark:text-white focus:ring-2 focus:ring-violet-500 focus:outline-hidden"
                    />
                    <div className="hidden sm:flex items-center gap-1 shrink-0">
                      <span className="text-xs font-mono text-slate-400">$</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={u.precio}
                        onChange={(e) => handleSplitUnitChange(idx, 'precio', e.target.value)}
                        className="w-24 px-2.5 py-1.5 text-xs font-mono font-bold text-right bg-slate-50 dark:bg-gray-900 border border-slate-200 dark:border-gray-700 rounded-lg text-slate-900 dark:text-white focus:ring-2 focus:ring-violet-500 focus:outline-hidden"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Resumen de cuadre y nota de tracking */}
              <div className="space-y-2">
                <div className={`flex flex-wrap items-center justify-between gap-1 px-3 py-2 rounded-xl text-xs font-semibold border ${cuadraExacto
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'}`}>
                  <span>Suma asignada ({splitModalState.unidades.length} equipos):</span>
                  <span className="font-mono font-bold">
                    ${sumaAsignada.toFixed(2)} / ${totalOriginal.toFixed(2)} USD
                    {!cuadraExacto && ` (${diferencia > 0 ? '+' : ''}${diferencia.toFixed(2)})`}
                  </span>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-gray-400 leading-relaxed">
                  • Todas las unidades compartirán el mismo <strong>Order ID y Tracking USA/VZLA</strong>.<br />
                  • Luego podrás crear cada equipo en inventario (+ Laptop) para publicarlos por separado, dividir el envío con <strong>Dividir Flete / Extras</strong> o cargar gastos individuales.
                </p>
              </div>
            </div>
          </ResponsiveSheet>
        );
      })()}

      {/* Dock Flotante de Acciones Masivas (Flete dividido / Gastos Extras) */}
      {selectedIds.length > 0 && (
        <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6 left-1/2 -translate-x-1/2 z-40 bg-gray-950/95 backdrop-blur-md text-white px-3.5 sm:px-5 py-2.5 sm:py-3 rounded-2xl shadow-2xl border border-gray-800 flex items-center justify-between gap-2.5 sm:gap-4 w-[calc(100%-1.5rem)] sm:w-auto max-w-md animate-in fade-in slide-in-from-bottom-4 duration-200">
          <div className="flex items-center gap-1.5 pr-2.5 border-r border-gray-800 shrink-0">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-xs font-bold text-white">
              {selectedIds.length} <span className="hidden sm:inline">seleccionado{selectedIds.length !== 1 ? 's' : ''}</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleOpenBulkGastosFlete}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors shadow-sm"
              title="Agregar flete dividido o gastos extras a los seleccionados"
            >
              <Truck className="w-3.5 h-3.5" />
              <span>Dividir Flete / Extras</span>
            </button>

            <button
              onClick={() => setSelectedIds([])}
              className="p-1.5 text-gray-400 hover:text-white rounded-lg transition-colors ml-0.5"
              title="Deseleccionar todos"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ActionSheet Móvil de Herramientas (Acciones de PC agrupadas) */}
      <ActionSheet
        open={showToolsSheet}
        onClose={() => setShowToolsSheet(false)}
        title="Acciones de Logística"
        actions={[
          {
            key: 'sync',
            label: syncingCouriers ? (syncCourierProgress || 'Rastreando...') : 'Sincronizar Rastreo',
            icon: RefreshCw,
            disabled: syncingCouriers,
            onClick: () => handleSyncCouriers(false),
          },
          {
            key: 'print',
            label: 'Imprimir / Exportar PDF',
            icon: Printer,
            onClick: handlePrintReport,
          },
          {
            key: 'ebay_api',
            label: 'Cuentas eBay (API)',
            icon: KeyRound,
            onClick: () => {
              setEbayOauthBanner('');
              setShowEbayApiModal(true);
            },
          },
          {
            key: 'telegram_logistica',
            label: 'Alertas Telegram',
            icon: Send,
            onClick: () => setShowTelegramModal(true),
          },
          {
            key: 'extension',
            label: 'Extensión de Chrome',
            icon: Info,
            onClick: () => setShowHelpModal(true),
          },
          detectedDuplicatesCount > 0 ? {
            key: 'duplicates',
            label: cleaningDuplicates ? 'Limpiando...' : 'Limpiar Duplicados',
            badge: detectedDuplicatesCount,
            icon: Trash2,
            variant: 'danger',
            disabled: cleaningDuplicates,
            onClick: handleCleanDuplicates,
          } : null,
        ]}
      />

      {/* Gastos Adicionales / Flete Modal */}
      {gastosModalState.open && (
        <GastosAdicionalesModal
          item={gastosModalState.item}
          items={gastosModalState.items}
          collectionName={gastosModalState.collectionName || 'laptops'}
          onClose={() => setGastosModalState({ open: false, item: null, items: null, isBulk: false, collectionName: 'laptops' })}
          onSuccess={() => {
            setGastosModalState({ open: false, item: null, items: null, isBulk: false, collectionName: 'laptops' });
            setSelectedIds([]);
          }}
        />
      )}
    </div>
  );
}
