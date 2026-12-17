// smartbits-admin/api/zoom/_zoomApi.js
// Cliente compartido para la API pública JSON oficial de Grupo ZOOM (Canguro Azul)
// Usado por Vercel Serverless (/api/zoom/query) y Vite Dev Server (vite.config.js)

export const ZOOM_CASILLERO_CLIENT_CODE = '447829';

const ZOOM_API_BASE = 'https://api.zoom.red/canguroazul';

const DEFAULT_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'application/json',
  'Accept-Language': 'es-VE,es;q=0.9,en;q=0.8'
};

function isNumericZoomGuide(val) {
  return /^[0-9]{8,12}$/.test(String(val || '').trim());
}

async function fetchJsonSafe(url, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: DEFAULT_HEADERS,
      signal: controller.signal
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} al consultar API Zoom`);
    }
    return await resp.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchInfoTracking(codigo, tipoBusqueda, codigoCliente = ZOOM_CASILLERO_CLIENT_CODE) {
  const qs = new URLSearchParams({
    tipo_busqueda: String(tipoBusqueda),
    codigo: String(codigo),
    codigo_cliente: String(codigoCliente)
  });
  const data = await fetchJsonSafe(`${ZOOM_API_BASE}/getInfoTracking?${qs.toString()}`);
  if (data && data.codrespuesta === 'COD_000' && Array.isArray(data.entidadRespuesta) && data.entidadRespuesta.length > 0) {
    return data.entidadRespuesta;
  }
  return [];
}

async function fetchGuiaAvanzada(nroGuia) {
  const qs = new URLSearchParams({ nroguia: String(nroGuia) });
  const data = await fetchJsonSafe(`${ZOOM_API_BASE}/getInfoGuiaAvanzadaWs?${qs.toString()}`);
  if (data && data.codrespuesta === 'COD_000' && Array.isArray(data.entidadRespuesta) && data.entidadRespuesta.length > 0) {
    return data.entidadRespuesta[0];
  }
  return null;
}

/**
 * Consulta la API JSON oficial de Zoom (getInfoTracking + getInfoGuiaAvanzadaWs)
 * usando número de guía Zoom (8-12 dígitos) o número de tracking USA (referencia).
 */
export async function queryZoomOfficialApi(rawInput) {
  const cleanGuide = String(rawInput || '').trim().replace(/\s+/g, '').toUpperCase();
  if (!cleanGuide) {
    return {
      success: false,
      found: false,
      error: 'Guía o tracking vacío'
    };
  }

  const esGuiaZoom = isNumericZoomGuide(cleanGuide);
  let events = [];
  let guiaAvanzada = null;

  // 1. Buscar eventos en getInfoTracking (tipo 1 = guía Zoom, tipo 2 = referencia / tracking USA)
  if (esGuiaZoom) {
    events = await fetchInfoTracking(cleanGuide, 1, ZOOM_CASILLERO_CLIENT_CODE);
    // Si no aparece bajo 447829, consultar getInfoGuiaAvanzadaWs para obtener su codcliente real
    if (events.length === 0) {
      guiaAvanzada = await fetchGuiaAvanzada(cleanGuide);
      if (guiaAvanzada && guiaAvanzada.codcliente) {
        events = await fetchInfoTracking(cleanGuide, 1, String(guiaAvanzada.codcliente));
      }
    }
  } else {
    events = await fetchInfoTracking(cleanGuide, 2, ZOOM_CASILLERO_CLIENT_CODE);
  }

  // Determinar número de guía Zoom definitivo
  const resolvedGuide = String(
    guiaAvanzada?.codguia ||
    events[0]?.guia ||
    (esGuiaZoom && events.length > 0 ? cleanGuide : '')
  ).trim();

  // 2. Si tenemos guía Zoom y aún no consultamos getInfoGuiaAvanzadaWs, traer detalle oficial + costo BCV $
  if (resolvedGuide && !guiaAvanzada) {
    try {
      guiaAvanzada = await fetchGuiaAvanzada(resolvedGuide);
    } catch (_) {
      // No bloquear el rastreo si getInfoGuiaAvanzadaWs falla puntualmente
    }
  }

  const found = Boolean(resolvedGuide || events.length > 0 || guiaAvanzada);
  if (!found) {
    return {
      success: true,
      found: false,
      source: 'zoom-json-api',
      guide: cleanGuide,
      referencia: null,
      estatusOficial: null,
      codestatus: null,
      fechaEstado: null,
      costoBcvUsd: null,
      pagoCompleto: false,
      fechaPago: null,
      historial: []
    };
  }

  const historial = events.map((ev) => {
    const fecha = String(ev.fecha || '').trim();
    const hora = String(ev.hora || '').trim();
    const fechaCompleta = [fecha, hora].filter(Boolean).join(' ').trim();
    const titulo = String(ev.descripcion_estatus || '').replace(/\s+/g, ' ').trim();
    return {
      fecha: fechaCompleta,
      titulo,
      detalle: String(ev.sello || '').trim(),
      codigoEstatus: ev.codigo_estatus ?? null,
      siglas: String(ev.siglas || '').trim()
    };
  }).filter(ev => ev.titulo);

  const estatusOficial = String(
    guiaAvanzada?.estatus?.nombreweb ||
    guiaAvanzada?.estatus?.nombre ||
    ''
  ).replace(/\s+/g, ' ').trim() || null;

  const codestatus = guiaAvanzada?.codestatus ?? guiaAvanzada?.estatus?.codestatus ?? (events[0]?.codigo_estatus ?? null);

  const referencia = String(
    guiaAvanzada?.referencia ||
    events[0]?.referencia ||
    ''
  ).trim().toUpperCase() || null;

  const rawTotal = guiaAvanzada?.costoguiamia?.total;
  const parsedTotal = rawTotal !== undefined && rawTotal !== null && rawTotal !== ''
    ? parseFloat(String(rawTotal).replace(',', '.'))
    : NaN;
  const costoBcvUsd = Number.isFinite(parsedTotal) && parsedTotal > 0
    ? Math.round(parsedTotal * 100) / 100
    : null;

  const pagoCompleto = Boolean(guiaAvanzada?.costoguiamia?.pagocompleto);
  const fechaPago = guiaAvanzada?.costoguiamia?.fechapago || null;

  const fechaEstado = historial[0]?.fecha || guiaAvanzada?.fechapro || guiaAvanzada?.fecha || null;

  return {
    success: true,
    found: true,
    source: 'zoom-json-api',
    guide: resolvedGuide || cleanGuide,
    referencia,
    estatusOficial,
    codestatus,
    fechaEstado,
    costoBcvUsd,
    pagoCompleto,
    fechaPago,
    historial
  };
}
