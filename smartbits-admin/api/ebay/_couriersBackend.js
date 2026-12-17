// smartbits-admin/api/ebay/_couriersBackend.js
// Consulta directa server-side a Liberty Express (iQPack) y Casilleros Zoom (Canguro Azul JSON)
// Mantiene exactamente las mismas reglas de clasificación de estados que src/utils/couriers.js y trackingService.js

import { queryZoomOfficialApi } from '../zoom/_zoomApi.js';

function normalizarTexto(str) {
  if (!str) return '';
  return String(str)
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

function decodeHtmlEntities(str = '') {
  return String(str || '')
    .replace(/&#xED;/gi, 'í')
    .replace(/&#xE1;/gi, 'á')
    .replace(/&#xE9;/gi, 'é')
    .replace(/&#xF3;/gi, 'ó')
    .replace(/&#xFA;/gi, 'ú')
    .replace(/&#xF1;/gi, 'ñ')
    .replace(/&#xC1;/gi, 'Á')
    .replace(/&#xC9;/gi, 'É')
    .replace(/&#xCD;/gi, 'Í')
    .replace(/&#xD3;/gi, 'Ó')
    .replace(/&#xDA;/gi, 'Ú')
    .replace(/&#xD1;/gi, 'Ñ')
    .replace(/&iacute;/gi, 'í')
    .replace(/&aacute;/gi, 'á')
    .replace(/&eacute;/gi, 'é')
    .replace(/&oacute;/gi, 'ó')
    .replace(/&uacute;/gi, 'ú')
    .replace(/&ntilde;/gi, 'ñ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, ' ');
}

export function cleanTrackingNumber(str) {
  if (!str) return '';
  const s = String(str).trim();
  if (/^[A-Za-z0-9]+-[A-Za-z0-9]+$/i.test(s)) {
    return s.replace(/\s+/g, '').toUpperCase();
  }
  return s.replace(/[\s-]/g, '').toUpperCase();
}

export function isGuiaLibertyFormat(val) {
  if (!val || typeof val !== 'string') return false;
  return /^(?:WR(?:01|02|TMP|[A-Z0-9]{2,4})|LIB|VE)[0-9A-Z_-]+$/i.test(val.trim().toUpperCase());
}

export function isGuiaZoomFormat(val) {
  if (!val || typeof val !== 'string') return false;
  return /^[0-9]{8,12}$/.test(val.trim().replace(/\s+/g, ''));
}

export function esEstadoEntregadoIntermedio(txt) {
  const str = normalizarTexto(txt);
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

export function esEstadoDisponibleRetiro(txt) {
  const str = normalizarTexto(txt);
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

export function esEstadoEntregado(txt) {
  const str = normalizarTexto(txt);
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

export function esEstadoTransitoVzla(txt) {
  const str = normalizarTexto(txt);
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
    str.includes('VUELO') ||
    str.includes('BARCO') ||
    str.includes('DESPACHADO') ||
    str.includes('TRANSITO') ||
    str.includes('ADUANA') ||
    str.includes('NACIONALIZACION')
  );
}

function esEventoAdministrativoZoom(txt) {
  const str = normalizarTexto(txt);
  if (!str) return false;
  return (
    str.includes('PAGO COMPLETO VALIDADO') ||
    str.includes('PAGO VALIDADO') ||
    str.includes('EN ESPERA DE PAGO') ||
    str.includes('PAGO PARCIAL')
  );
}

export function parseLibertyHtmlServer(html, trackingBuscado = '') {
  if (!html || typeof html !== 'string') {
    return { found: false, courier: 'liberty' };
  }

  let trackingVzla = null;
  const pStrongMatch = html.match(
    /(?:ID de seguimiento|N[úu]mero de gu[íi]a|Gu[íi]a)[:\s]*<[^>]*>\s*([A-Za-z0-9_-]+)\s*<\/[^>]*>/i
  );
  if (pStrongMatch && isGuiaLibertyFormat(pStrongMatch[1])) {
    trackingVzla = pStrongMatch[1].trim().toUpperCase();
  }
  if (!trackingVzla) {
    const directMatch = html.match(/\b(WR(?:01|02|TMP|[A-Z0-9]{2,4})-\d{6,12}|LIB-\d{6,12})\b/i);
    if (directMatch) trackingVzla = directMatch[1].trim().toUpperCase();
  }

  let ultimoEstado = null;
  const h2Match = html.match(/<section[^>]*class=["'][^"']*tr-summary[^"']*["'][^>]*>[\s\S]*?<h2>([^<]+)<\/h2>/i);
  if (h2Match) ultimoEstado = decodeHtmlEntities(h2Match[1]).trim();

  const historial = [];
  let fechaEstado = null;
  const timelineRegex = /<li[^>]*>[\s\S]*?<time[^>]*>([\s\S]*?)<\/time>[\s\S]*?<h3[^>]*>([^<]+)<\/h3>/gi;
  let m;
  while ((m = timelineRegex.exec(html)) !== null) {
    const rawTime = decodeHtmlEntities(m[1].replace(/<[^>]+>/g, '')).trim();
    const titulo = decodeHtmlEntities(m[2]).trim();
    historial.push({ fecha: rawTime, titulo });
    if (!fechaEstado && rawTime) fechaEstado = rawTime;
  }

  if (!ultimoEstado && historial[0]?.titulo) {
    ultimoEstado = historial[0].titulo;
  }

  let sucursal = null;
  const sucMatch = html.match(/(?:Sucursal|Agencia|Destino):\s*<[^>]*>([^<]+)<\/[^>]*>/i);
  if (sucMatch) sucursal = decodeHtmlEntities(sucMatch[1]).trim();

  const estadoActualTexto = ultimoEstado || historial[0]?.titulo || '';
  const estadoActualUpper = normalizarTexto(estadoActualTexto);
  const fullTextUpper = normalizarTexto(
    `${ultimoEstado || ''} ${historial.map((h) => h.titulo).join(' ')}`
  );

  const isSinMovimientos =
    fullTextUpper.includes('SIN MOVIMIENTOS') ||
    fullTextUpper.includes('EL NUMERO DE LA GUIA NO EXISTE') ||
    fullTextUpper.includes('NO EXISTE') ||
    html.includes('tr-empty');

  const isPrealertOnly =
    fullTextUpper.includes('GUIA PRE ALERTADA') ||
    fullTextUpper.includes('ESPERANDO PAQUETE') ||
    (Boolean(trackingVzla && trackingVzla.startsWith('WRTMP-')) &&
      !fullTextUpper.includes('RECIBIDO EN') &&
      !fullTextUpper.includes('CENTRO DE DISTRIBUCION'));

  const isDelivered = esEstadoEntregado(estadoActualTexto);
  const isDisponible =
    !isDelivered &&
    (esEstadoDisponibleRetiro(estadoActualTexto) || estadoActualUpper.includes('DISPONIBLE'));
  const isTransitoVzla =
    !isDelivered &&
    !isDisponible &&
    !isPrealertOnly &&
    (esEstadoTransitoVzla(estadoActualTexto) || esEstadoTransitoVzla(fullTextUpper));
  const isInMiami =
    !isPrealertOnly &&
    (isDelivered ||
      isDisponible ||
      isTransitoVzla ||
      fullTextUpper.includes('RECIBIDO EN CENTRO DE DISTRIBUCION') ||
      fullTextUpper.includes('RECIBIDO EN ALMACEN') ||
      fullTextUpper.includes('RECIBIDO EN MIAMI') ||
      fullTextUpper.includes('ALMACEN MIAMI') ||
      fullTextUpper.includes('MIAMI'));

  const hasMovements = historial.length > 0 || (!isSinMovimientos && Boolean(ultimoEstado));
  const found =
    (Boolean(trackingVzla && trackingVzla !== 'WRTMP-000000') || hasMovements || isInMiami || isPrealertOnly) &&
    !isSinMovimientos;

  return {
    success: true,
    found,
    courier: 'liberty',
    trackingVzla: trackingVzla || (isGuiaLibertyFormat(trackingBuscado) ? trackingBuscado : null),
    ultimoEstado: ultimoEstado || (found ? 'Registrado en Liberty Express' : null),
    fechaEstado,
    sucursal,
    isDelivered,
    isDisponible,
    isTransitoVzla,
    isPrealertOnly,
    isInMiami,
  };
}

export async function queryLibertyServer(guide, timeoutMs = 4500) {
  const cleanGuide = cleanTrackingNumber(guide);
  if (!cleanGuide) return { success: false, found: false, courier: 'liberty' };

  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'es-VE,es;q=0.9,en;q=0.8',
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (isGuiaLibertyFormat(cleanGuide)) {
      const directResp = await fetch(
        `https://iqpack.libertyexpress.com/Tracking?nGuia=${encodeURIComponent(cleanGuide)}`,
        { headers, signal: controller.signal }
      );
      if (directResp.ok) {
        const directHtml = await directResp.text();
        if (directHtml.includes('tr-summary') || directHtml.includes('tr-timeline')) {
          return parseLibertyHtmlServer(directHtml, cleanGuide);
        }
      }
    }

    const getResp = await fetch('https://iqpack.libertyexpress.com/SearchGuide', {
      headers,
      signal: controller.signal,
    });
    if (!getResp.ok) {
      return { success: false, found: false, courier: 'liberty', error: `HTTP ${getResp.status}` };
    }

    const getHtml = await getResp.text();
    const tokenMatch =
      getHtml.match(/name=["']__RequestVerificationToken["'][^>]*value=["']([^"']+)["']/i) ||
      getHtml.match(/value=["']([^"']+)["'][^>]*name=["']__RequestVerificationToken["']/i);
    const token = tokenMatch ? tokenMatch[1] : '';
    const rawCookies =
      typeof getResp.headers.getSetCookie === 'function'
        ? getResp.headers.getSetCookie()
        : [getResp.headers.get('set-cookie')];
    const cookieHeader = rawCookies.filter(Boolean).map((c) => c.split(';')[0]).join('; ');

    const formData = new URLSearchParams();
    if (token) formData.append('__RequestVerificationToken', token);
    formData.append('FromMobileApp', 'False');
    formData.append('FromReactApp', 'True');
    formData.append('hreflang', '');
    formData.append('NGuia', cleanGuide);

    const postResp = await fetch('https://iqpack.libertyexpress.com/SearchGuide', {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/x-www-form-urlencoded',
        Cookie: cookieHeader,
        Referer: 'https://iqpack.libertyexpress.com/SearchGuide',
        Origin: 'https://iqpack.libertyexpress.com',
      },
      body: formData.toString(),
      redirect: 'follow',
      signal: controller.signal,
    });

    const finalHtml = await postResp.text();
    return parseLibertyHtmlServer(finalHtml, cleanGuide);
  } catch (err) {
    return { success: false, found: false, courier: 'liberty', error: err.message };
  } finally {
    clearTimeout(timer);
  }
}

export async function queryZoomServer(guide) {
  const cleanGuide = cleanTrackingNumber(guide);
  if (!cleanGuide) return { success: false, found: false, courier: 'zoom' };

  try {
    const apiData = await queryZoomOfficialApi(cleanGuide);
    if (!apiData || !apiData.success) {
      return { success: false, found: false, courier: 'zoom', error: apiData?.error || 'Error Zoom' };
    }
    if (!apiData.found) {
      return { success: true, found: false, courier: 'zoom' };
    }

    const historial = Array.isArray(apiData.historial) ? apiData.historial : [];
    let ultimoEstado =
      apiData.estatusOficial && !esEventoAdministrativoZoom(apiData.estatusOficial)
        ? String(apiData.estatusOficial).trim()
        : null;
    if (!ultimoEstado) {
      const fisico = historial.find((h) => h?.titulo && !esEventoAdministrativoZoom(h.titulo));
      ultimoEstado = fisico?.titulo || historial[0]?.titulo || 'Registrado en Casilleros Zoom';
    }

    const titulos = historial.map((h) => h?.titulo || '').filter(Boolean);
    const fullUpper = normalizarTexto(`${ultimoEstado} ${titulos.join(' ')}`);
    const actualUpper = normalizarTexto(ultimoEstado);

    const isDelivered = esEstadoEntregado(ultimoEstado) || titulos.some((t) => esEstadoEntregado(t));
    const isDisponible =
      !isDelivered &&
      (esEstadoDisponibleRetiro(ultimoEstado) ||
        actualUpper.includes('DISPONIBLE') ||
        actualUpper.includes('TAQUILLA DESTINO') ||
        titulos.some((t) => {
          const u = normalizarTexto(t);
          return (
            esEstadoDisponibleRetiro(t) ||
            u.includes('DISPONIBLE PARA EL RETIRO') ||
            u.includes('DISPONIBLE PARA SU RETIRO') ||
            u.includes('TAQUILLA DESTINO')
          );
        }));
    const isTransitoVzla =
      !isDelivered &&
      !isDisponible &&
      (esEstadoTransitoVzla(ultimoEstado) ||
        actualUpper.includes('CIERRE DE VALIJA') ||
        actualUpper.includes('EN CAMINO') ||
        titulos.some((t) => esEstadoTransitoVzla(t)));
    const isInMiami =
      isDelivered ||
      isDisponible ||
      isTransitoVzla ||
      fullUpper.includes('INGRESO AL ALMACEN') ||
      fullUpper.includes('ENVIO PROCESADO EN ORIGEN') ||
      fullUpper.includes('MIAMI');

    return {
      success: true,
      found: true,
      courier: 'zoom',
      trackingVzla: apiData.guide ? String(apiData.guide).trim().toUpperCase() : null,
      ultimoEstado,
      fechaEstado: apiData.fechaEstado || historial[0]?.fecha || null,
      sucursal: null,
      costoBcvUsd: apiData.costoBcvUsd ?? null,
      pagoCompleto: Boolean(apiData.pagoCompleto),
      isDelivered,
      isDisponible,
      isTransitoVzla,
      isPrealertOnly: false,
      isInMiami,
    };
  } catch (err) {
    return { success: false, found: false, courier: 'zoom', error: err.message };
  }
}

export async function queryMultiCourierServer(trk) {
  const cleanUsa = cleanTrackingNumber(trk.tracking_usa);
  const cleanVzla = cleanTrackingNumber(trk.tracking_vzla);
  const tieneGuiaTemporal = Boolean(cleanVzla && cleanVzla.startsWith('WRTMP-'));
  const tieneGuiaDefinitiva = Boolean(cleanVzla && !tieneGuiaTemporal);

  if (tieneGuiaDefinitiva) {
    if (isGuiaLibertyFormat(cleanVzla)) return queryLibertyServer(cleanVzla);
    if (isGuiaZoomFormat(cleanVzla) || trk.courier_vzla === 'zoom') return queryZoomServer(cleanVzla);
    if (trk.courier_vzla === 'liberty' || !trk.courier_vzla) return queryLibertyServer(cleanVzla);
    return { success: true, found: false, courier: trk.courier_vzla };
  }

  const num = cleanUsa || cleanVzla;
  if (!num) return { success: true, found: false, courier: null };

  const preferZoom = trk.courier_vzla === 'zoom';
  const primary = preferZoom ? await queryZoomServer(num) : await queryLibertyServer(num);
  if (primary && primary.success && primary.found) return primary;

  if (cleanUsa) {
    const secondary = preferZoom ? await queryLibertyServer(cleanUsa) : await queryZoomServer(cleanUsa);
    if (secondary && secondary.success && secondary.found) return secondary;
  }

  return primary || { success: true, found: false, courier: null };
}
