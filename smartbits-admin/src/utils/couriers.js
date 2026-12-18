// Utilidades y configuración de Couriers para Rastreo de Envíos Smartbits
import { tieneEnvioPagado } from './costos';

export const COURIERS_USA = [
  { id: 'usps', nombre: 'USPS', color: 'bg-blue-600 text-white', icon: '📬' },
  { id: 'ups', nombre: 'UPS', color: 'bg-amber-800 text-white', icon: '📦' },
  { id: 'fedex', nombre: 'FedEx', color: 'bg-purple-700 text-white', icon: '✈️' },
  { id: 'dhl', nombre: 'DHL USA', color: 'bg-yellow-400 text-red-800', icon: '🚚' },
  { id: 'amazon', nombre: 'Amazon', color: 'bg-slate-800 text-white', icon: '🛒' },
  { id: 'otro', nombre: 'Otro Courier', color: 'bg-gray-600 text-white', icon: '📦' },
];

export const COURIERS_VZLA = [
  { id: 'liberty', nombre: 'Liberty Express', color: 'bg-red-600 text-white', badge: 'bg-red-50 text-red-700 border-red-200', icon: '🗽' },
  { id: 'zoom', nombre: 'Zoom Envíos', color: 'bg-blue-700 text-white', badge: 'bg-blue-50 text-blue-700 border-blue-200', icon: '⚡' },
  { id: 'tealca', nombre: 'Tealca', color: 'bg-blue-800 text-white', badge: 'bg-sky-50 text-sky-700 border-sky-200', icon: '🟦' },
  { id: 'mrw', nombre: 'MRW', color: 'bg-orange-600 text-white', badge: 'bg-orange-50 text-orange-700 border-orange-200', icon: '📦' },
  { id: 'dhl_vzla', nombre: 'DHL Venezuela', color: 'bg-yellow-500 text-red-900', badge: 'bg-amber-50 text-amber-800 border-amber-200', icon: '🚚' },
  { id: 'otro', nombre: 'Otro Courier', color: 'bg-gray-700 text-white', badge: 'bg-gray-50 text-gray-700 border-gray-200', icon: '📦' },
];

export const ESTADOS_TRACKING = [
  {
    key: 'por_prealertar',
    label: 'Por Prealertar',
    descripcion: 'Tracking USA registrado, pendiente por subir factura/alerta al casillero',
    color: 'bg-red-100 text-red-800 border-red-200',
    dot: 'bg-red-500',
    badge: 'bg-red-500 text-white',
    step: 1
  },
  {
    key: 'prealertado',
    label: 'Prealertado (En Tránsito USA)',
    descripcion: 'Pre-alerta enviada, paquete viajando hacia el almacén de Miami',
    color: 'bg-amber-100 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
    badge: 'bg-amber-500 text-white',
    step: 2
  },
  {
    key: 'en_miami',
    label: 'Recibido en Miami (Guía VZLA)',
    descripcion: 'El casillero recibió el paquete y emitió la guía de courier',
    color: 'bg-blue-100 text-blue-800 border-blue-200',
    dot: 'bg-blue-500',
    badge: 'bg-blue-600 text-white',
    step: 3
  },
  {
    key: 'transito_vzla',
    label: 'En Tránsito Internacional / Aduana',
    descripcion: 'En vuelo/barco o en proceso aduanal de nacionalización',
    color: 'bg-purple-100 text-purple-800 border-purple-200',
    dot: 'bg-purple-500',
    badge: 'bg-purple-600 text-white',
    step: 4
  },
  {
    key: 'disponible_agencia',
    label: 'Disponible en Agencia VZLA',
    descripcion: 'Listo para que Smartbits vaya a retirar en sucursal local',
    color: 'bg-orange-100 text-orange-800 border-orange-200',
    dot: 'bg-orange-500',
    badge: 'bg-orange-600 text-white',
    step: 5
  },
  {
    key: 'ya_recogido',
    label: 'Ya Recogido (En Taller)',
    descripcion: 'Paquete en manos de Smartbits, en chequeo técnico previo a inventario',
    color: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-500',
    badge: 'bg-emerald-600 text-white',
    step: 6
  },
];

export function getEstadoConfig(estadoKey) {
  return ESTADOS_TRACKING.find(e => e.key === estadoKey) || ESTADOS_TRACKING[0];
}

export function getCourierUsaConfig(courierId) {
  return COURIERS_USA.find(c => c.id === courierId) || COURIERS_USA[COURIERS_USA.length - 1];
}

export function getCourierVzlaConfig(courierId) {
  return COURIERS_VZLA.find(c => c.id === courierId) || COURIERS_VZLA[COURIERS_VZLA.length - 1];
}

// Genera la URL directa de rastreo oficial para abrir en 1 clic
export function getTrackingUrlUsa(courierId, trackingNum) {
  const num = (trackingNum || '').trim();
  if (!num || num.startsWith('{') || num.startsWith('[') || num.includes('EVENTFAMILY') || num.includes('"') || num.length > 40) {
    return null;
  }

  switch (courierId) {
    case 'usps':
      return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(num)}`;
    case 'ups':
      return `https://www.ups.com/track?tracknum=${encodeURIComponent(num)}`;
    case 'fedex':
      return `https://www.fedex.com/fedextrack/?trknbr=${encodeURIComponent(num)}`;
    case 'dhl':
      return `https://www.dhl.com/en/express/tracking.html?AWB=${encodeURIComponent(num)}`;
    case 'amazon':
      return `https://track.amazon.com/tracking/${encodeURIComponent(num)}`;
    default:
      return `https://t.17track.net/en#nums=${encodeURIComponent(num)}`;
  }
}

export function getTrackingUrlVzla(courierId, trackingNum, customUrl = '') {
  const num = (trackingNum || '').trim();
  const cleanCustom = typeof customUrl === 'string' ? customUrl.trim() : '';

  switch (courierId) {
    case 'liberty':
      if (!num) return null;
      // URL directa de IQpack - no requiere login, muestra estado inmediatamente
      return `https://iqpack.libertyexpress.com/Tracking?nGuia=${encodeURIComponent(num)}`;
    case 'zoom':
      if (cleanCustom && cleanCustom.startsWith('https://')) {
        return cleanCustom;
      }
      if (!num) return null;
      return `/api/zoom/query?guide=${encodeURIComponent(num)}&view=1`;
    case 'tealca':
      if (!num) return null;
      return `https://www.tealca.com/rastreo/?guia=${encodeURIComponent(num)}`;
    case 'mrw':
      if (!num) return null;
      return `https://www.mrwve.com/rastreo`;
    default:
      if (!num) return null;
      return `https://t.17track.net/en#nums=${encodeURIComponent(num)}`;
  }
}

// Estados Normalizados Universales para visualización unificada en Cards y Tablas
export const ESTADOS_NORMALIZADOS = {
  label_created: {
    key: 'label_created',
    label: 'Etiqueta creada (Pendiente despacho)',
    badge: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-300 dark:border-slate-700',
    dot: 'bg-slate-400',
    icon: '🏷️'
  },
  in_transit: {
    key: 'in_transit',
    label: 'En tránsito hacia Miami',
    badge: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-800',
    dot: 'bg-blue-500',
    icon: '✈️'
  },
  out_for_delivery: {
    key: 'out_for_delivery',
    label: 'En reparto a almacén Miami',
    badge: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300 border-orange-200 dark:border-orange-800',
    dot: 'bg-orange-500',
    icon: '🚚'
  },
  delivered_miami: {
    key: 'delivered_miami',
    label: 'Entregado en Almacén Miami',
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
    dot: 'bg-emerald-500',
    icon: '🏢'
  },
  prealertado: {
    key: 'prealertado',
    label: 'Prealertado (Esperando paquete)',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800',
    dot: 'bg-amber-500',
    icon: '⏳'
  },
  en_miami: {
    key: 'en_miami',
    label: 'Recibido en Casillero Miami',
    badge: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300 border-sky-200 dark:border-sky-800',
    dot: 'bg-sky-500',
    icon: '🗽'
  },
  transito_vzla: {
    key: 'transito_vzla',
    label: 'En Tránsito Internacional a VZLA',
    badge: 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300 border-purple-200 dark:border-purple-800',
    dot: 'bg-purple-500',
    icon: '🚢'
  },
  en_aduana: {
    key: 'en_aduana',
    label: 'En Aduana / Nacionalización',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800',
    dot: 'bg-amber-500',
    icon: '🏛️'
  },
  disponible_agencia: {
    key: 'disponible_agencia',
    label: 'Disponible en Sucursal VZLA',
    badge: 'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300 border-teal-200 dark:border-teal-800',
    dot: 'bg-teal-500',
    icon: '📍'
  },
  entregado_taller: {
    key: 'entregado_taller',
    label: 'Entregado en Taller Smartbits',
    badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
    dot: 'bg-indigo-600',
    icon: '🛠️'
  },
  exception: {
    key: 'exception',
    label: 'Retenido / Problema en Entrega',
    badge: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800',
    dot: 'bg-rose-500',
    icon: '⚠️'
  }
};

/**
 * Normaliza texto de estatus a mayúsculas sin tildes para comparaciones robustas.
 */
function normalizarTextoEstado(str) {
  if (!str) return '';
  return String(str)
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

/**
 * Retorna true si el estatus contiene "ENTREGADO" pero corresponde a una entrega
 * intermedia en tránsito (ej. "Entregado a la Aerolínea", "Entregado a Aduana",
 * "Entregado en Almacén Miami") y NO a la entrega final en taller Smartbits.
 */
export function esEstadoEntregadoIntermedio(estadoOrText) {
  const str = normalizarTextoEstado(estadoOrText);
  if (!str || !str.includes('ENTREGAD')) return false;
  return (
    str.includes('AEROLINEA') ||
    str.includes('LINEA AEREA') ||
    str.includes('ADUANA') ||
    str.includes('TRANSPORTISTA') ||
    str.includes('NAVIERA') ||
    str.includes('CONSOLIDADOR') ||
    str.includes('OPERADOR') ||
    str.includes('ALMACEN') ||
    str.includes('MIAMI') ||
    str.includes('CASILLERO') ||
    str.includes('CENTRO DE DISTRIBUCION') ||
    str.includes('COURIER USA')
  );
}

/**
 * Retorna true si el estatus indica que el paquete llegó a la agencia VZLA
 * y está disponible para su retiro (ej. "Disponible para su retiro").
 */
export function esEstadoDisponibleRetiro(estadoOrText) {
  const str = normalizarTextoEstado(estadoOrText);
  if (!str) return false;
  return (
    str === 'DISPONIBLE_AGENCIA' ||
    str.includes('DISPONIBLE PARA SU RETIRO') ||
    str.includes('DISPONIBLE PARA EL RETIRO') ||
    str.includes('DISPONIBLE PARA RETIRO') ||
    str.includes('DISPONIBLE EN AGENCIA') ||
    str.includes('DISPONIBLE EN SUCURSAL') ||
    str.includes('DISPONIBLE EN TAQUILLA') ||
    str.includes('RECIBIDO EN LA TAQUILLA DESTINO') ||
    str.includes('RECIBIDO EN TAQUILLA DESTINO') ||
    str.includes('LISTO PARA RETIRO')
  );
}

/**
 * Traduce el estatus crudo recibido de Liberty Express o Couriers USA a un estado normalizado.
 */
export function normalizarEstadoTracking(rawStatus, courierId = '') {
  if (!rawStatus) return null;
  const str = normalizarTextoEstado(rawStatus);

  // 1. Entregado en destino final (Taller / Facturado / Entregado)
  // Excluye entregas intermedias como "Entregado a la Aerolínea" o "Entregado en Almacén Miami"
  if (esEstadoEntregado(str)) {
    return ESTADOS_NORMALIZADOS.entregado_taller;
  }

  // 2. Prealertado en espera
  if (
    str.includes('GUIA PRE ALERTADA') ||
    str.includes('PREALERTAD') ||
    str.includes('ESPERANDO PAQUETE')
  ) {
    return ESTADOS_NORMALIZADOS.prealertado;
  }

  // 3. Disponible para retiro en sucursal / agencia VZLA
  if (esEstadoDisponibleRetiro(str) || str.includes('DISPONIBLE')) {
    return ESTADOS_NORMALIZADOS.disponible_agencia;
  }

  // 4. Aduana / Nacionalización
  if (
    str.includes('ADUANA') ||
    str.includes('NACIONALIZACION') ||
    str.includes('AEROPUERTO MAIQUETIA') ||
    str.includes('PUERTO LA GUAIRA')
  ) {
    return ESTADOS_NORMALIZADOS.en_aduana;
  }

  // 5. Tránsito internacional hacia VZLA (Liberty, Zoom, Tealca)
  if (
    str.includes('AEROLINEA') ||
    str.includes('LINEA AEREA') ||
    str.includes('A BORDO') ||
    str.includes('TRANSPORTADO A SU DESTINO') ||
    str.includes('LISTO PARA SER EMBARCADO') ||
    str.includes('EMBARCADO') ||
    str.includes('EMPACADO') ||
    str.includes('CIERRE DE VALIJA') ||
    str.includes('TRANSITO PROGRAMADO') ||
    str.includes('TRANSITO INTERNACIONAL') ||
    str.includes('TRANSITO A VENEZUELA') ||
    str.includes('ENVIO EN VENEZUELA') ||
    str.includes('EN TRANSITO A SU DESTINO') ||
    str.includes('DESPACHADO AL LUGAR DE ENTREGA') ||
    str.includes('PROCESADO EN LA SUCURSAL DE DESTINO') ||
    str.includes('DESPACHADO A VENEZUELA') ||
    str.includes('DESPACHADO') ||
    str.includes('EN VUELO') ||
    str.includes('EN BARCO')
  ) {
    return ESTADOS_NORMALIZADOS.transito_vzla;
  }

  // 6. Recibido en Almacén Casillero Miami (Liberty / Zoom / Otros)
  if (
    str.includes('RECIBIDO EN CENTRO DE DISTRIBUCION') ||
    str.includes('CENTRO DE DISTRIBUCION') ||
    str.includes('RECIBIDO EN SEDE') ||
    str.includes('RECIBIDO EN ALMACEN') ||
    str.includes('RECIBIDO EN MIAMI') ||
    str.includes('ALMACEN MIAMI') ||
    str.includes('PROCESADO MIAMI') ||
    str.includes('PROCESADO EN ALMACEN') ||
    str.includes('INGRESO AL ALMACEN DE ZOOM') ||
    str.includes('INGRESO AL ALMACEN') ||
    str.includes('ENVIO PROCESADO EN ORIGEN') ||
    str.includes('EN ESPERA DE PAGO POR PARTE DEL CLIENTE') ||
    str.includes('PAGO COMPLETO VALIDADO')
  ) {
    return ESTADOS_NORMALIZADOS.en_miami;
  }

  // 7. Entregado por courier USA en casillero Miami (UPS, FedEx, USPS)
  if (
    str.includes('DELIVERED') ||
    str.includes('ENTREGADO EN ALMACEN') ||
    str.includes('ENTREGADO EN MIAMI') ||
    str.includes('ENTREGADO POR COURIER USA') ||
    str.includes('LEFT AT') ||
    str.includes('FRONT DESK') ||
    str.includes('MAILROOM') ||
    str.includes('DOCK') ||
    str.includes('DELIVERY COMPLETED')
  ) {
    return ESTADOS_NORMALIZADOS.delivered_miami;
  }

  // 8. En reparto / Out for delivery
  if (
    str.includes('OUT FOR DELIVERY') ||
    str.includes('EN REPARTO') ||
    str.includes('ON VEHICLE')
  ) {
    return ESTADOS_NORMALIZADOS.out_for_delivery;
  }

  // 9. En tránsito USA
  if (
    str.includes('IN TRANSIT') ||
    str.includes('ON THE WAY') ||
    str.includes('EN TRANSITO') ||
    str.includes('ACCEPTED') ||
    str.includes('ARRIVED AT USPS')
  ) {
    return ESTADOS_NORMALIZADOS.in_transit;
  }

  // 10. Etiqueta creada
  if (
    str.includes('LABEL CREATED') ||
    str.includes('PRE-SHIPMENT') ||
    str.includes('SHIPPING LABEL') ||
    str.includes('ETIQUETA CREADA')
  ) {
    return ESTADOS_NORMALIZADOS.label_created;
  }

  // 11. Excepciones
  if (
    str.includes('EXCEPTION') ||
    str.includes('DELAYED') ||
    str.includes('FAILED') ||
    str.includes('RETENIDO') ||
    str.includes('PROBLEMA')
  ) {
    return ESTADOS_NORMALIZADOS.exception;
  }

  // Fallback si trae texto descriptivo
  return {
    key: 'custom',
    label: rawStatus,
    badge: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700',
    dot: 'bg-slate-500',
    icon: '📦'
  };
}

/**
 * Retorna true si el estado indica entrega física final al cliente/taller
 * (ej. "Facturado / Entregado", "Retirado en Agencia").
 * Excluye explícitamente entregas intermedias como "Entregado a la Aerolínea".
 */
export function esEstadoEntregado(estadoOrText) {
  const str = normalizarTextoEstado(estadoOrText);
  if (!str) return false;
  if (esEstadoEntregadoIntermedio(str)) return false;
  if (esEstadoDisponibleRetiro(str)) return false;
  return (
    str === 'YA_RECOGIDO' ||
    str === 'ENTREGADO_TALLER' ||
    str.includes('FACTURADO / ENTREGADO') ||
    str.includes('FACTURADO/ENTREGADO') ||
    str.includes('FACTURAD') ||
    str.includes('ENTREGA REALIZADA') ||
    str.includes('RETIRADO POR') ||
    str.includes('RETIRADO EN AGENCIA') ||
    str.includes('PAQUETE RETIRADO') ||
    str === 'ENTREGADO' ||
    str.includes('ENTREGADO AL CLIENTE') ||
    str.includes('ENTREGADO AL DESTINATARIO') ||
    str.includes('ENTREGADO AL DESTINO') ||
    str.includes('ENTREGADO EN AGENCIA') ||
    str.includes('ENTREGADO EN SUCURSAL') ||
    str.includes('ENTREGADO EN TALLER')
  );
}

/**
 * Retorna true si el paquete ya llegó al almacén de Miami o Centro de Distribución.
 */
export function esEstadoRecibidoMiami(estadoOrText) {
  const str = normalizarTextoEstado(estadoOrText);
  if (!str) return false;
  return (
    str === 'EN_MIAMI' ||
    str === 'DELIVERED_MIAMI' ||
    str.includes('RECIBIDO EN CENTRO DE DISTRIBUCION') ||
    str.includes('CENTRO DE DISTRIBUCION') ||
    str.includes('RECIBIDO EN SEDE') ||
    str.includes('RECIBIDO EN ALMACEN') ||
    str.includes('RECIBIDO EN MIAMI') ||
    str.includes('ALMACEN MIAMI') ||
    str.includes('PROCESADO MIAMI') ||
    str.includes('PROCESADO EN ALMACEN') ||
    str.includes('INGRESO AL ALMACEN DE ZOOM') ||
    str.includes('INGRESO AL ALMACEN') ||
    str.includes('ENVIO PROCESADO EN ORIGEN') ||
    str.includes('EN ESPERA DE PAGO POR PARTE DEL CLIENTE') ||
    str.includes('PAGO COMPLETO VALIDADO') ||
    esEstadoEntregado(str)
  );
}

/**
 * Retorna true si el estatus reporta tránsito internacional hacia Venezuela.
 */
export function esEstadoTransitoVzla(estadoOrText) {
  const str = normalizarTextoEstado(estadoOrText);
  if (!str) return false;
  return (
    str === 'TRANSITO_VZLA' ||
    str.includes('AEROLINEA') ||
    str.includes('LINEA AEREA') ||
    str.includes('A BORDO') ||
    str.includes('TRANSPORTADO') ||
    str.includes('EMBARCADO') ||
    str.includes('EMPACADO') ||
    str.includes('CIERRE DE VALIJA') ||
    str.includes('TRANSITO PROGRAMADO') ||
    str.includes('ENVIO EN VENEZUELA') ||
    str.includes('PROCESADO EN LA SUCURSAL DE DESTINO') ||
    str.includes('AUDITORIA') ||
    str.includes('TRANSFERIDO') ||
    str.includes('TRASLADO') ||
    str.includes('VUELO') ||
    str.includes('BARCO') ||
    str.includes('DESPACHADO') ||
    str.includes('TRANSITO') ||
    str.includes('ADUANA') ||
    str.includes('NACIONALIZACION') ||
    str.includes('SALIDA')
  );
}

/**
 * Evalúa de forma unificada el estado logístico de un ítem de compra (eBay / Casillero / Taller)
 * siguiendo la regla operativa:
 * 1. Disponible o Vendido: Ya salió de taller.
 * 2. En Taller: Flete pagado, o entregado en agencia/taller, o marcado en_taller.
 * 3. Tránsito a VZLA: Físicamente recibido en el casillero (Miami) o en vuelo/aduana/agencia hacia Venezuela:
 *    - Courier USA marcó "Delivered" / entregado en Miami.
 *    - O Liberty Express reporta cualquier estado de procesamiento o tránsito internacional ("A bordo...", "Recibido en almacén...", etc.).
 * 4. Tránsito a Casillero: El paquete está viajando dentro de USA hacia el casillero en Miami.
 */
export function evaluarEstadoLogisticoItem(item = {}, invObj = null, trkDoc = null) {
  const invItem = invObj?.item;
  const hasInv = Boolean(invItem);
  const isDisponible = invItem?.disponibilidad === 'Disponible';
  const isVendido = invItem?.disponibilidad === 'No disponible';

  const tieneEnvio = invItem ? tieneEnvioPagado(invItem) : false;
  const vzlaUltimoEstado = (trkDoc?.tracking_vzla_ultimo_estado || item?.tracking_vzla_ultimo_estado || '').trim();
  const usaUltimoEstado = (trkDoc?.tracking_usa_ultimo_estado || item?.tracking_usa_ultimo_estado || '').trim();
  const trackingUsa = (item?.tracking_usa || trkDoc?.tracking_usa || '').trim().toUpperCase();
  const trackingVzla = (trkDoc?.tracking_vzla || item?.tracking_vzla || '').trim().toUpperCase();

  const isEnTaller = !isDisponible && !isVendido && Boolean(
    tieneEnvio ||
    trkDoc?.estado === 'ya_recogido' ||
    Boolean(item?.en_taller) ||
    Boolean(invItem?.en_taller) ||
    esEstadoEntregado(vzlaUltimoEstado)
  );

  // Un paquete se considera prealertado si tiene el flag activo,
  // O si ya tiene guía de Venezuela (WR01-, WRTMP-, LIB-, etc.),
  // O si Liberty ya lo reconoció/recibió físicamente en Miami o en tránsito.
  const isPrealerted = Boolean(
    trkDoc?.prealertado ||
    item?.prealertado ||
    trackingVzla ||
    trkDoc?.tracking_vzla ||
    item?.tracking_vzla ||
    trkDoc?.estado === 'prealertado' ||
    trkDoc?.estado === 'en_miami' ||
    trkDoc?.estado === 'transito_vzla' ||
    trkDoc?.estado === 'disponible_agencia' ||
    trkDoc?.estado === 'ya_recogido'
  );

  // Físicamente recibido por Liberty o courier VZLA en su red logística (almacén Miami, a bordo, en tránsito o agencia)
  const isRecibidoLiberty = Boolean(
    esEstadoRecibidoMiami(vzlaUltimoEstado) ||
    esEstadoTransitoVzla(vzlaUltimoEstado) ||
    esEstadoDisponibleRetiro(vzlaUltimoEstado) ||
    esEstadoEntregado(vzlaUltimoEstado) ||
    trkDoc?.estado === 'en_miami' ||
    trkDoc?.estado === 'transito_vzla' ||
    trkDoc?.estado === 'disponible_agencia' ||
    trkDoc?.estado === 'ya_recogido' ||
    (trackingVzla && !trackingVzla.startsWith('WRTMP-') && vzlaUltimoEstado && !/pre\s*alertad|esperando paquete|sin movimientos/i.test(vzlaUltimoEstado))
  );

  // Courier USA (UPS, FedEx, USPS, Amazon) ya entregó en el almacén de Miami.
  // Regla inviolable: si Liberty ya tiene el paquete físicamente o viaja a Vzla, el courier USA OBLIGATORIAMENTE ya lo entregó en Miami.
  const isUsaDelivered = Boolean(
    item?.isDelivered ||
    item?.shipping_status === 'delivered' ||
    item?.tracking_usa_entregado ||
    trkDoc?.tracking_usa_entregado ||
    isRecibidoLiberty ||
    (usaUltimoEstado && /delivered|entregad|left at|front desk|dock|delivery completed/i.test(usaUltimoEstado))
  );

  // ¿Es una guía que se encuentra ÚNICAMENTE en fase de prealerta en espera de que llegue el paquete?
  // NOTA: Si ya fue recibido por Liberty o entregado en Miami, NUNCA es prealerta única.
  const isPrealertOnly = !isRecibidoLiberty && !isUsaDelivered && !isEnTaller && Boolean(
    (trackingVzla && trackingVzla.startsWith('WRTMP-')) ||
    (vzlaUltimoEstado && /pre\s*alertad|esperando paquete/i.test(vzlaUltimoEstado)) ||
    (trkDoc?.estado === 'por_prealertar' || trkDoc?.estado === 'prealertado')
  );

  // ¿Ha llegado efectivamente al casillero y/o está en tránsito a Venezuela?
  const isEnVzla = !isEnTaller && !isDisponible && !isVendido && (
    isRecibidoLiberty ||
    isUsaDelivered ||
    trkDoc?.estado === 'transito_vzla' ||
    trkDoc?.estado === 'disponible_agencia' ||
    trkDoc?.estado === 'en_miami' ||
    (trackingVzla && !isPrealertOnly && !trackingVzla.startsWith('WRTMP-'))
  );

  // ¿Está en tránsito hacia el casillero en USA?
  const isEnUsa = !isEnTaller && !isDisponible && !isVendido && !isEnVzla && Boolean(
    trackingUsa || isPrealerted || isPrealertOnly || trackingVzla
  );

  return {
    hasInv,
    isDisponible,
    isVendido,
    isEnTaller,
    isEnVzla,
    isEnUsa,
    tieneEnvio,
    hasTrackingUsa: Boolean(trackingUsa),
    hasTrackingVzla: Boolean(trackingVzla),
    isPrealerted,
    isPrealertOnly,
    isUsaDelivered,
    isRecibidoLiberty,
    trackingUsa,
    trackingVzla,
    vzlaUltimoEstado,
    usaUltimoEstado
  };
}

/**
 * Infiere el estado logístico anterior (distinto a 'ya_recogido') al revertir
 * una marca errónea de "En Taller", para que el paquete regrese a su fase real
 * y vuelva a ser actualizado automáticamente por los couriers.
 */
export function inferirEstadoAnteriorTaller(item = {}, trkDoc = null) {
  const validKeys = new Set(ESTADOS_TRACKING.map(e => e.key).filter(k => k !== 'ya_recogido'));
  if (trkDoc?.estado_anterior_taller && validKeys.has(trkDoc.estado_anterior_taller)) {
    return trkDoc.estado_anterior_taller;
  }

  const vzlaUltimoEstado = (trkDoc?.tracking_vzla_ultimo_estado || item?.tracking_vzla_ultimo_estado || '').trim();
  const usaUltimoEstado = (trkDoc?.tracking_usa_ultimo_estado || item?.tracking_usa_ultimo_estado || '').trim();
  const trackingVzla = (trkDoc?.tracking_vzla || item?.tracking_vzla || '').trim().toUpperCase();

  if (vzlaUltimoEstado && !esEstadoEntregado(vzlaUltimoEstado)) {
    if (esEstadoDisponibleRetiro(vzlaUltimoEstado)) return 'disponible_agencia';
    if (esEstadoTransitoVzla(vzlaUltimoEstado)) return 'transito_vzla';
    if (esEstadoRecibidoMiami(vzlaUltimoEstado)) return 'en_miami';
  }

  if (trackingVzla && !trackingVzla.startsWith('WRTMP-')) {
    return 'en_miami';
  }

  const isUsaDelivered = Boolean(
    item?.isDelivered ||
    item?.shipping_status === 'delivered' ||
    item?.tracking_usa_entregado ||
    trkDoc?.tracking_usa_entregado ||
    (usaUltimoEstado && /delivered|entregad|left at|front desk|dock|delivery completed/i.test(usaUltimoEstado))
  );
  if (isUsaDelivered) {
    return 'en_miami';
  }

  const isPrealerted = Boolean(
    trkDoc?.prealertado ||
    item?.prealertado ||
    (trackingVzla && trackingVzla.startsWith('WRTMP-'))
  );
  if (isPrealerted) {
    return 'prealertado';
  }

  return 'por_prealertar';
}

/**
 * Formatea fechas recibidas de servicios de tracking a un formato amigable.
 */
export function formatTrackingDate(dateStr) {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) {
      return d.toLocaleDateString('es-ES', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      });
    }
  } catch (_) {}
  return String(dateStr);
}

