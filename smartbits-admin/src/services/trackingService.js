// src/services/trackingService.js
// Servicio automatizado de rastreo de envíos y detección de guías VZLA (Liberty Express / Casilleros Zoom / Couriers USA)

import { doc, updateDoc, serverTimestamp, writeBatch, collection, addDoc } from 'firebase/firestore';
import {
  esEstadoEntregado,
  esEstadoEntregadoIntermedio,
  esEstadoDisponibleRetiro,
  esEstadoTransitoVzla,
  esEstadoRecibidoMiami
} from '../utils/couriers';
import { tieneEnvioPagado } from '../utils/costos';

// ID determinístico de la extensión Chrome Smartbits (derivado de "key" en manifest.json)
export const SMARTBITS_EXTENSION_ID = 'lcmnomjoiakihkmbhkojdpphahaaopbf';

/**
 * Envía un mensaje a la extensión de Chrome de Smartbits con timeout seguro.
 */
function sendExtensionMessage(payload, timeoutMs = 8000) {
  if (typeof window === 'undefined' || !window.chrome || !chrome.runtime || !chrome.runtime.sendMessage) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);

    try {
      chrome.runtime.sendMessage(SMARTBITS_EXTENSION_ID, payload, (res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (chrome.runtime.lastError || !res) {
          resolve(null);
        } else {
          resolve(res);
        }
      });
    } catch (_) {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    }
  });
}

export function isGuiaLibertyFormat(val) {
  if (!val || typeof val !== 'string') return false;
  const clean = val.trim().toUpperCase();
  return /^(?:WR(?:01|02|TMP|[A-Z0-9]{2,4})|LIB|VE)[0-9A-Z_-]+$/i.test(clean);
}

export function isGuiaZoomFormat(val) {
  if (!val || typeof val !== 'string') return false;
  const clean = val.trim().replace(/\s+/g, '');
  return /^[0-9]{8,12}$/.test(clean);
}

function decodeHtmlEntitiesGlobal(str) {
  if (!str) return '';
  return String(str)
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
    .replace(/&Iacute;/g, 'Í')
    .replace(/&Aacute;/g, 'Á')
    .replace(/&Eacute;/g, 'É')
    .replace(/&Oacute;/g, 'Ó')
    .replace(/&Uacute;/g, 'Ú')
    .replace(/&Ntilde;/g, 'Ñ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, ' ');
}

/**
 * Normaliza un número de tracking eliminando espacios y guiones.
 */
export function cleanTrackingNumber(str) {
  if (!str) return '';
  const s = String(str).trim();
  // Preservar guiones en códigos tipo WR01-502771879, WRTMP-502794637, LIB-1234
  if (/^[A-Za-z0-9]+-[A-Za-z0-9]+$/i.test(s)) {
    return s.replace(/\s+/g, '').toUpperCase();
  }
  return s.replace(/[\s-]/g, '').toUpperCase();
}

/**
 * Parsea el HTML devuelto por Liberty Express (iQPack).
 * Compatible tanto con DOMParser en navegador como con regex de respaldo.
 */
export function parseLibertyHtml(html, trackingBuscado = '') {
  if (!html || typeof html !== 'string') {
    return {
      found: false,
      trackingVzla: null,
      ultimoEstado: null,
      fechaEstado: null,
      sucursal: null,
      historial: [],
      isDelivered: false,
      isPrealertOnly: false,
      isInMiami: false,
      hasMovements: false
    };
  }

  let docParsed = null;
  if (typeof window !== 'undefined' && window.DOMParser) {
    try {
      const parser = new window.DOMParser();
      docParsed = parser.parseFromString(html, 'text/html');
    } catch (_) {}
  }

  const isGuiaVzlaFormat = (val) => {
    if (!val || typeof val !== 'string') return false;
    const clean = val.trim().toUpperCase();
    return /^(?:WR(?:01|02|TMP|[A-Z0-9]{2,4})|LIB|VE)[0-9A-Z_-]+$/i.test(clean);
  };

  // 1. Detección de Guía VZLA (ID de seguimiento)
  // XPath: /html/body/div/main/div/section/div/section[1]/div[2]/p/strong
  let trackingVzla = null;
  if (docParsed) {
    // A) Selector directo al <strong> indicado en el XPath
    const strongEl = docParsed.querySelector(
      '.tr-summary p strong, ' +
      'section[aria-label="Estado actual"] p strong, ' +
      '.rt-main section:first-of-type div:nth-child(2) p strong, ' +
      '.tr-summary div:last-child p strong, ' +
      '.tr-summary strong'
    );
    if (strongEl && isGuiaVzlaFormat(strongEl.textContent)) {
      trackingVzla = strongEl.textContent.trim().toUpperCase();
    } else {
      const summaryP = docParsed.querySelector('.tr-summary p, section[aria-label="Estado actual"] p');
      if (summaryP) {
        const match = summaryP.textContent.match(/(?:ID de seguimiento|Gu[íi]a|Seguimiento)[:\s]*([A-Za-z0-9_-]+)/i);
        if (match && isGuiaVzlaFormat(match[1])) {
          trackingVzla = match[1].trim().toUpperCase();
        }
      }
    }
  }

  // Fallbacks regex sobre el HTML crudo
  if (!trackingVzla) {
    // B1) Buscar etiqueta <p>...<strong>WR...</strong>
    const pStrongRegex = /(?:ID de seguimiento|N[úu]mero de gu[íi]a|Gu[íi]a)[:\s]*<[^>]*>\s*([A-Za-z0-9_-]+)\s*<\/[^>]*>/i;
    const matchPStrong = html.match(pStrongRegex);
    if (matchPStrong && isGuiaVzlaFormat(matchPStrong[1])) {
      trackingVzla = matchPStrong[1].trim().toUpperCase();
    }
  }

  if (!trackingVzla) {
    // B2) Texto plano: ID de seguimiento: WR...
    const plainMatch = html.match(/ID de seguimiento:\s*([A-Za-z0-9_-]+)/i);
    if (plainMatch && isGuiaVzlaFormat(plainMatch[1])) {
      trackingVzla = plainMatch[1].trim().toUpperCase();
    }
  }

  if (!trackingVzla) {
    // B3) Captura directa por formato oficial de guía Liberty (WR01-, WR02-, WRTMP-, LIB-)
    const directLibertyRegex = /\b(WR(?:01|02|TMP|[A-Z0-9]{2,4})-\d{6,12}|LIB-\d{6,12})\b/i;
    const matchDirect = html.match(directLibertyRegex);
    if (matchDirect) {
      trackingVzla = matchDirect[1].trim().toUpperCase();
    }
  }

  // 2. Detección del Último Estatus LITERAL tal como lo reporta el courier en el <h2> del summary (/html/body/div/main/div/section/div/section[1]/div[2]/h2)
  let ultimoEstado = null;
  if (docParsed) {
    const h2 = docParsed.querySelector(
      '.tr-summary h2, ' +
      'section[aria-label="Estado actual"] h2, ' +
      '.rt-main section:first-of-type div:nth-child(2) h2, ' +
      '.tr-summary div h2'
    );
    if (h2 && h2.textContent.trim()) {
      ultimoEstado = h2.textContent.trim();
    }
  }

function decodeHtmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/&#xED;/gi, 'í')
    .replace(/&#xE1;/gi, 'á')
    .replace(/&#xE9;/gi, 'é')
    .replace(/&#xF3;/gi, 'ó')
    .replace(/&#xFA;/gi, 'ú')
    .replace(/&#xF1;/gi, 'ñ')
    .replace(/&iacute;/gi, 'í')
    .replace(/&aacute;/gi, 'á')
    .replace(/&eacute;/gi, 'é')
    .replace(/&oacute;/gi, 'ó')
    .replace(/&uacute;/gi, 'ú')
    .replace(/&ntilde;/gi, 'ñ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

  if (!ultimoEstado) {
    const h2Regex = /<section[^>]*class=["'][^"']*tr-summary[^"']*["'][^>]*>[\s\S]*?<h2>([^<]+)<\/h2>/i;
    const matchH2 = html.match(h2Regex);
    if (matchH2) ultimoEstado = matchH2[1].trim();
  }

  if (ultimoEstado) {
    ultimoEstado = decodeHtmlEntities(ultimoEstado);
  }

  // 3. Historial de eventos y fecha más reciente
  const historial = [];
  let fechaEstado = null;

  if (docParsed) {
    const items = docParsed.querySelectorAll('.tr-timeline li');
    items.forEach((li, idx) => {
      const timeEl = li.querySelector('time');
      const h3El = li.querySelector('h3');
      const descEl = li.querySelector('.tr-details, p');

      const fecha = timeEl ? timeEl.textContent.trim() : '';
      const titulo = h3El ? h3El.textContent.trim() : '';
      const detalle = descEl ? descEl.textContent.trim() : '';

      if (fecha || titulo) {
        historial.push({ fecha, titulo, detalle });
        if (idx === 0 && fecha) fechaEstado = fecha;
      }
    });

    // Sucursal de entrega o destino
    const contactH3 = docParsed.querySelector('.tr-contact h3, .tr-contact p');
    if (contactH3) {
      sucursal = contactH3.textContent.trim();
    }
  } else {
    // Regex fallback para timeline
    const timelineRegex = /<li[^>]*>[\s\S]*?<time[^>]*>([\s\S]*?)<\/time>[\s\S]*?<h3[^>]*>([^<]+)<\/h3>/gi;
    let m;
    while ((m = timelineRegex.exec(html)) !== null) {
      const rawTime = m[1].replace(/<[^>]+>/g, '').trim();
      historial.push({ fecha: rawTime, titulo: m[2].trim(), detalle: '' });
      if (!fechaEstado) fechaEstado = rawTime;
    }
  }

  // Si no se detectó h2, usar el primer evento del timeline
  if (!ultimoEstado && historial.length > 0 && historial[0].titulo) {
    ultimoEstado = historial[0].titulo;
  }

  if (!ultimoEstado && html.includes('Sin movimientos registrados')) {
    ultimoEstado = 'Sin movimientos registrados en Liberty';
  }

  let sucursal = null;
  const sucursalMatch = html.match(/(?:Sucursal|Agencia|Destino):\s*<[^>]*>([^<]+)<\/[^>]*>/i);
  if (sucursalMatch) sucursal = sucursalMatch[1].trim();

  // 4. Analizar indicadores clave (Prealerta / Delivered / Miami / Tránsito VZLA)
  const quitarTildesUpper = (txt) =>
    String(txt || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

  const estadoActualTexto = ultimoEstado || historial[0]?.titulo || '';
  const estadoActualUpper = quitarTildesUpper(estadoActualTexto);
  const fullTextUpper = quitarTildesUpper(`${ultimoEstado || ''} ${historial.map(h => `${h.titulo} ${h.detalle}`).join(' ')}`);

  const isSinMovimientos = (
    fullTextUpper.includes('SIN MOVIMIENTOS') ||
    fullTextUpper.includes('EL NUMERO DE LA GUIA NO EXISTE') ||
    fullTextUpper.includes('NO EXISTE, POR FAVOR INGRESE') ||
    fullTextUpper.includes('NO EXISTE') ||
    html.includes('tr-empty')
  );

  const hasMovements = historial.length > 0 || (!isSinMovimientos && Boolean(ultimoEstado) && !ultimoEstado.includes('no existe'));

  // Indicador de solo pre-alertado (aún viajando con el courier USA hacia Miami)
  const isPrealertOnly = (
    fullTextUpper.includes('GUIA PRE ALERTADA') ||
    fullTextUpper.includes('ESPERANDO PAQUETE') ||
    (Boolean(trackingVzla && trackingVzla.startsWith('WRTMP-')) && !fullTextUpper.includes('RECIBIDO EN') && !fullTextUpper.includes('CENTRO DE DISTRIBUCION'))
  );

  // Entrega final REAL en VZLA (ej. "Facturado / Entregado", "Retirado en Agencia").
  // Evalúa el estatus actual y excluye entregas intermedias como "Entregado a la Aerolínea".
  const isDelivered = esEstadoEntregado(estadoActualTexto);

  // Disponible en agencia VZLA para retiro (ej. "Disponible para su retiro")
  const isDisponible = !isDelivered && (
    esEstadoDisponibleRetiro(estadoActualTexto) ||
    estadoActualUpper.includes('DISPONIBLE')
  );

  const isTransitoVzla = !isDelivered && !isDisponible && !isPrealertOnly && (
    esEstadoTransitoVzla(estadoActualTexto) ||
    esEstadoTransitoVzla(fullTextUpper)
  );

  // Físicamente recibido en almacén Miami o en red Liberty
  const isInMiami = !isPrealertOnly && (
    isDelivered ||
    isDisponible ||
    isTransitoVzla ||
    fullTextUpper.includes('RECIBIDO EN CENTRO DE DISTRIBUCION') ||
    fullTextUpper.includes('CENTRO DE DISTRIBUCION') ||
    fullTextUpper.includes('RECIBIDO EN SEDE') ||
    fullTextUpper.includes('RECIBIDO EN ALMACEN') ||
    fullTextUpper.includes('RECIBIDO EN MIAMI') ||
    fullTextUpper.includes('ALMACEN MIAMI') ||
    fullTextUpper.includes('PROCESADO MIAMI') ||
    fullTextUpper.includes('MIAMI')
  );

  // Se considera encontrado si tiene guía real o si presenta movimientos y no es mensaje de error
  const found = (Boolean(trackingVzla && trackingVzla !== 'WRTMP-000000') || hasMovements || isInMiami || isPrealertOnly) && !isSinMovimientos;

  return {
    found,
    trackingBuscado,
    trackingVzla: trackingVzla || (isGuiaVzlaFormat(trackingBuscado) ? trackingBuscado.trim().toUpperCase() : null),
    ultimoEstado: ultimoEstado || (found ? (isTransitoVzla ? 'A bordo, para ser transportado a su destino' : (isInMiami ? 'Recibido en Almacén Miami' : (isPrealertOnly ? 'Guía pre alertada, esperando paquete' : 'Registrado en Liberty Express'))) : 'Sin movimientos'),
    fechaEstado: fechaEstado || (historial[0]?.fecha || null),
    sucursal,
    historial,
    isDelivered,
    isDisponible,
    isTransitoVzla,
    isPrealertOnly,
    isInMiami,
    hasMovements
  };
}

/**
 * Consulta a Liberty Express (iQPack) utilizando la guía o el Tracking USA.
 * Soporta endpoint proxy de Vite (/api/liberty/query) con fallback directo.
 */
export async function consultarLibertyTracking(trackingNumber) {
  const clean = cleanTrackingNumber(trackingNumber);
  if (!clean) {
    return { success: false, error: 'Número de guía o tracking vacío' };
  }

// 1. Probar el endpoint unificado de proxy (/api/liberty/query?guide=...)
  // Funciona en Vite dev server y en Vercel Serverless Function
  try {
    const proxyQueryUrl = `/api/liberty/query?guide=${encodeURIComponent(clean)}`;
    const resp = await fetch(proxyQueryUrl, {
      method: 'GET',
      headers: { 'Accept': 'application/json' }
    });

    if (resp.ok) {
      const data = await resp.json();
      if (data && data.html) {
        const parsed = parseLibertyHtml(data.html, clean);
        return {
          success: true,
          courier: 'liberty',
          ...parsed,
          source: 'api-proxy'
        };
      }
    }
  } catch (err) {
    // Si no está disponible el proxy, continuar al fallback
  }

  // 2. Puente con la extensión de Chrome de Smartbits (sin restricciones CORS en navegador)
  try {
    const extResp = await sendExtensionMessage({ action: 'query_liberty', guide: clean });
    if (extResp && extResp.html) {
      const parsed = parseLibertyHtml(extResp.html, clean);
      return {
        success: true,
        courier: 'liberty',
        ...parsed,
        source: 'chrome-extension'
      };
    }
  } catch (_) {}

  // 3. Fallback de 2 pasos con manejo de cookies y token
  const endpoints = [
    { base: '/api/liberty', isProxy: true },
    { base: 'https://iqpack.libertyexpress.com', isProxy: false }
  ];

  let lastError = null;

  for (const ep of endpoints) {
    try {
      const trackingPageUrl = `${ep.base}/Tracking`;
      const getResp = await fetch(trackingPageUrl, {
        method: 'GET',
        headers: {
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
        }
      });

      if (!getResp.ok) {
        throw new Error(`HTTP ${getResp.status} al cargar página de Tracking`);
      }

      const getHtml = await getResp.text();
      const tokenMatch = getHtml.match(/name=["']__RequestVerificationToken["']\s+type=["']hidden["']\s+value=["']([^"']+)["']/i) ||
                         getHtml.match(/value=["']([^"']+)["']\s+name=["']__RequestVerificationToken["']/i);
      const token = tokenMatch ? tokenMatch[1] : '';

      const searchUrl = `${ep.base}/SearchGuide`;
      const formData = new URLSearchParams();
      if (token) formData.append('__RequestVerificationToken', token);
      formData.append('FromMobileApp', 'False');
      formData.append('FromReactApp', 'True');
      formData.append('hreflang', '');
      formData.append('NGuia', clean);

      const postResp = await fetch(searchUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
        },
        body: formData.toString()
      });

      if (!postResp.ok) {
        throw new Error(`HTTP ${postResp.status} al consultar SearchGuide`);
      }

      const postHtml = await postResp.text();
      const parsed = parseLibertyHtml(postHtml, clean);

      return {
        success: true,
        courier: 'liberty',
        ...parsed,
        source: ep.isProxy ? 'proxy' : 'direct'
      };
    } catch (err) {
      lastError = err;
      continue;
    }
  }

  return {
    success: false,
    courier: 'liberty',
    error: lastError ? lastError.message : 'No se pudo conectar con Liberty Express'
  };
}

/**
 * Parsea el HTML público devuelto por Casilleros Zoom
 * (https://casilleros.zoom.red/tracking-de-envios-personas/?nro-guia=...&tipo-consulta=1).
 * Compatible tanto con DOMParser en navegador como con regex de respaldo (Node/SSR).
 */
export function parseZoomHtml(html, trackingBuscado = '') {
  const emptyResult = {
    found: false,
    courier: 'zoom',
    trackingBuscado,
    trackingVzla: null,
    referencia: null,
    ultimoEstado: null,
    fechaEstado: null,
    sucursal: null,
    historial: [],
    isDelivered: false,
    isDisponible: false,
    isTransitoVzla: false,
    isPrealertOnly: false,
    isInMiami: false,
    hasMovements: false
  };

  if (!html || typeof html !== 'string') {
    return emptyResult;
  }

  const quitarTildesUpper = (txt) =>
    String(txt || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

  const htmlUpper = quitarTildesUpper(html);
  const isNotFound = (
    htmlUpper.includes('NO SE HA ENCONTRADO EL TRACKING ASOCIADO') ||
    htmlUpper.includes('LOS PARAMETROS INGRESADOS NO SON CORRECTOS') ||
    (!html.includes('zappi-trk-resumen') && !html.includes('zappi-trk-estados-tabla'))
  );

  if (isNotFound) {
    return emptyResult;
  }

  let docParsed = null;
  if (typeof window !== 'undefined' && window.DOMParser) {
    try {
      const parser = new window.DOMParser();
      docParsed = parser.parseFromString(html, 'text/html');
    } catch (_) {}
  }

  let trackingVzla = null;
  let referencia = null;
  let destino = null;
  const historial = [];
  let fechaEstado = null;
  let sucursal = null;

  if (docParsed) {
    // 1. Resumen del envío (<table class="zappi-trk-resumen">)
    const resumenRows = docParsed.querySelectorAll('.zappi-trk-resumen tr');
    resumenRows.forEach((tr) => {
      const titulo = quitarTildesUpper(tr.querySelector('td.titulo')?.textContent || '').trim();
      const valor = decodeHtmlEntitiesGlobal(tr.querySelector('td.valor')?.textContent || '').trim();
      if (!titulo || !valor) return;
      if (titulo.includes('N° DE GUIA') || titulo.includes('NO DE GUIA') || titulo.includes('N DE GUIA') || titulo.includes('GUIA')) {
        if (!trackingVzla && /^[0-9A-Z-]+$/i.test(valor)) {
          trackingVzla = valor.toUpperCase();
        }
      } else if (titulo.includes('REFERENCIA')) {
        referencia = valor.toUpperCase();
      } else if (titulo.includes('DESTINO')) {
        destino = valor;
      }
    });

    // 2. Tabla de Detalle (<div class="zappi-trk-estados-tabla"><table>)
    const detailRows = docParsed.querySelectorAll('.zappi-trk-estados-tabla table tr');
    detailRows.forEach((tr) => {
      const estadoEl = tr.querySelector('td.estado');
      if (!estadoEl) return;
      const fecha = (tr.querySelector('td.fecha-hora')?.textContent || '').trim();
      const hora = (tr.querySelector('td.hora')?.textContent || '').trim();
      const titulo = decodeHtmlEntitiesGlobal(estadoEl.textContent || '').replace(/\s+/g, ' ').trim();
      const ciudad = decodeHtmlEntitiesGlobal(tr.querySelector('td.ciudad')?.textContent || '').trim();
      const oficina = decodeHtmlEntitiesGlobal(tr.querySelector('td.oficina')?.textContent || '').trim();
      const fechaCompleta = [fecha, hora].filter(Boolean).join(' ').trim();
      const detalle = [ciudad, oficina].filter(Boolean).join(' - ').trim();

      if (titulo) {
        historial.push({ fecha: fechaCompleta, titulo, detalle, ciudad, oficina });
        if (!fechaEstado && fechaCompleta) fechaEstado = fechaCompleta;
        if (!sucursal && (oficina || ciudad)) sucursal = oficina || ciudad;
      }
    });

    // Fallback al listado resumen (.zappi-trk-estados) si la tabla de detalle vino vacía
    if (historial.length === 0) {
      const summaryItems = docParsed.querySelectorAll('.zappi-trk-estados li');
      summaryItems.forEach((li) => {
        const estadoTxt = decodeHtmlEntitiesGlobal(li.querySelector('label.estado')?.textContent || '').trim();
        const oficinaTxt = decodeHtmlEntitiesGlobal(li.querySelector('label.oficina')?.textContent || '').trim();
        const fechaTxt = (li.querySelector('span.fecha-hora')?.textContent || '').replace(/\s+/g, ' ').trim();
        if (estadoTxt) {
          historial.push({ fecha: fechaTxt, titulo: estadoTxt, detalle: oficinaTxt });
          if (!fechaEstado && fechaTxt) fechaEstado = fechaTxt;
          if (!sucursal && oficinaTxt) sucursal = oficinaTxt;
        }
      });
    }
  } else {
    // Regex fallbacks (Node / entornos sin DOMParser)
    const guiaMatch = html.match(/N[°º]?\s*DE\s*GU[ÍI]A:\s*<\/td>\s*<td[^>]*>\s*([^<\s]+)/i);
    if (guiaMatch && guiaMatch[1]) {
      trackingVzla = decodeHtmlEntitiesGlobal(guiaMatch[1]).trim().toUpperCase();
    }

    const refMatch = html.match(/N[°º]?\s*DE\s*REFERENCIA:\s*<\/td>\s*<td[^>]*>\s*([^<\s]+)/i);
    if (refMatch && refMatch[1]) {
      referencia = decodeHtmlEntitiesGlobal(refMatch[1]).trim().toUpperCase();
    }

    const destMatch = html.match(/DESTINO:\s*<\/td>\s*<td[^>]*>\s*([^<]+)/i);
    if (destMatch && destMatch[1]) {
      destino = decodeHtmlEntitiesGlobal(destMatch[1]).trim();
    }

    const tablaSectionMatch = html.match(/<div[^>]*class=["'][^"']*zappi-trk-estados-tabla[^"']*["'][^>]*>[\s\S]*?<\/table>/i);
    const tablaHtml = tablaSectionMatch ? tablaSectionMatch[0] : html;
    const rowRegex = /<tr[^>]*>[\s\S]*?<td[^>]*class=["'][^"']*fecha-hora[^"']*["'][^>]*>([\s\S]*?)<\/td>[\s\S]*?<td[^>]*class=["'][^"']*hora[^"']*["'][^>]*>([\s\S]*?)<\/td>[\s\S]*?<td[^>]*class=["'][^"']*estado[^"']*["'][^>]*>([\s\S]*?)<\/td>[\s\S]*?<td[^>]*class=["'][^"']*ciudad[^"']*["'][^>]*>([\s\S]*?)<\/td>[\s\S]*?<td[^>]*class=["'][^"']*oficina[^"']*["'][^>]*>([\s\S]*?)<\/td>[\s\S]*?<\/tr>/gi;
    let m;
    while ((m = rowRegex.exec(tablaHtml)) !== null) {
      const stripTags = (s) => decodeHtmlEntitiesGlobal(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
      const fecha = stripTags(m[1]);
      const hora = stripTags(m[2]);
      const titulo = stripTags(m[3]);
      const ciudad = stripTags(m[4]);
      const oficina = stripTags(m[5]);
      const fechaCompleta = [fecha, hora].filter(Boolean).join(' ').trim();
      const detalle = [ciudad, oficina].filter(Boolean).join(' - ').trim();
      if (titulo) {
        historial.push({ fecha: fechaCompleta, titulo, detalle, ciudad, oficina });
        if (!fechaEstado && fechaCompleta) fechaEstado = fechaCompleta;
        if (!sucursal && (oficina || ciudad)) sucursal = oficina || ciudad;
      }
    }
  }

  const ultimoEstado = historial[0]?.titulo || null;
  if (!sucursal && destino) sucursal = destino;

  const estadoActualTexto = ultimoEstado || '';
  const estadoActualUpper = quitarTildesUpper(estadoActualTexto);
  const fullTextUpper = quitarTildesUpper(`${ultimoEstado || ''} ${historial.map(h => `${h.titulo} ${h.detalle}`).join(' ')}`);

  const hasMovements = historial.length > 0;
  const isDelivered = esEstadoEntregado(estadoActualTexto);
  const isDisponible = !isDelivered && (
    esEstadoDisponibleRetiro(estadoActualTexto) ||
    estadoActualUpper.includes('DISPONIBLE') ||
    estadoActualUpper.includes('TAQUILLA DESTINO')
  );
  const isTransitoVzla = !isDelivered && !isDisponible && (
    esEstadoTransitoVzla(estadoActualTexto) ||
    estadoActualUpper.includes('CIERRE DE VALIJA') ||
    estadoActualUpper.includes('TRANSITO PROGRAMADO') ||
    estadoActualUpper.includes('EN CAMINO') ||
    estadoActualUpper.includes('EN CIUDAD DESTINO')
  );
  const isInMiami = (
    isDelivered ||
    isDisponible ||
    isTransitoVzla ||
    esEstadoRecibidoMiami(estadoActualTexto) ||
    esEstadoRecibidoMiami(fullTextUpper) ||
    fullTextUpper.includes('INGRESO AL ALMACEN DE ZOOM') ||
    fullTextUpper.includes('ENVIO PROCESADO EN ORIGEN') ||
    fullTextUpper.includes('EN ESPERA DE PAGO') ||
    fullTextUpper.includes('MIAMI')
  );

  const found = Boolean(trackingVzla || hasMovements);

  return {
    found,
    courier: 'zoom',
    trackingBuscado,
    trackingVzla: trackingVzla || (isGuiaZoomFormat(trackingBuscado) ? trackingBuscado.trim() : null),
    referencia,
    ultimoEstado: ultimoEstado || (found ? 'Registrado en Casilleros Zoom' : 'Sin movimientos'),
    fechaEstado: fechaEstado || (historial[0]?.fecha || null),
    sucursal,
    historial,
    isDelivered,
    isDisponible,
    isTransitoVzla,
    isPrealertOnly: false,
    isInMiami,
    hasMovements
  };
}

/**
 * Detecta si un estatus de Zoom es meramente administrativo/de pago
 * (ej. "PAGO COMPLETO VALIDADO") y NO debe ocultar un hito físico ya alcanzado
 * como "DISPONIBLE PARA EL RETIRO EN TAQUILLA".
 */
function esEventoAdministrativoZoom(texto) {
  const str = String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
  if (!str) return false;
  return (
    str.includes('PAGO COMPLETO VALIDADO') ||
    str.includes('PAGO VALIDADO') ||
    str.includes('EN ESPERA DE PAGO') ||
    str.includes('PAGO PARCIAL')
  );
}

/**
 * Normaliza la respuesta JSON oficial de la API de Grupo ZOOM (Canguro Azul:
 * getInfoTracking + getInfoGuiaAvanzadaWs) a la estructura estándar de Smartbits.
 */
export function parseZoomApiResponse(apiData, trackingBuscado = '') {
  const emptyResult = {
    found: false,
    courier: 'zoom',
    trackingBuscado,
    trackingVzla: null,
    referencia: null,
    ultimoEstado: null,
    fechaEstado: null,
    sucursal: null,
    historial: [],
    costoBcvUsd: null,
    pagoCompleto: false,
    fechaPago: null,
    isDelivered: false,
    isDisponible: false,
    isTransitoVzla: false,
    isPrealertOnly: false,
    isInMiami: false,
    hasMovements: false
  };

  if (!apiData || !apiData.found) {
    return emptyResult;
  }

  const quitarTildesUpper = (txt) =>
    String(txt || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

  const historial = Array.isArray(apiData.historial) ? apiData.historial : [];
  const trackingVzla = apiData.guide
    ? String(apiData.guide).trim().toUpperCase()
    : (isGuiaZoomFormat(trackingBuscado) ? trackingBuscado.trim() : null);

  // Priorizar estatusOficial de getInfoGuiaAvanzadaWs (nunca se contamina por PAGO COMPLETO VALIDADO).
  // Si no vino, buscar el evento físico más reciente en historial (saltando eventos solo de pago).
  let ultimoEstado = apiData.estatusOficial && !esEventoAdministrativoZoom(apiData.estatusOficial)
    ? String(apiData.estatusOficial).trim()
    : null;

  if (!ultimoEstado) {
    const eventoFisico = historial.find(h => h?.titulo && !esEventoAdministrativoZoom(h.titulo));
    ultimoEstado = eventoFisico?.titulo || historial[0]?.titulo || null;
  }

  const fechaEstado = apiData.fechaEstado || historial[0]?.fecha || null;
  const estadoActualTexto = ultimoEstado || '';
  const estadoActualUpper = quitarTildesUpper(estadoActualTexto);
  const historialTitulos = historial.map(h => h?.titulo || '').filter(Boolean);
  const fullTextUpper = quitarTildesUpper(`${estadoActualTexto} ${historialTitulos.join(' ')}`);

  const hasMovements = historial.length > 0 || Boolean(ultimoEstado);

  // Evaluar hitos físicos sobre el estado oficial y el historial (evita regresiones por eventos de pago)
  const isDelivered = (
    esEstadoEntregado(estadoActualTexto) ||
    historialTitulos.some(t => esEstadoEntregado(t))
  );

  const isDisponible = !isDelivered && (
    esEstadoDisponibleRetiro(estadoActualTexto) ||
    estadoActualUpper.includes('DISPONIBLE') ||
    estadoActualUpper.includes('TAQUILLA DESTINO') ||
    historialTitulos.some(t => {
      const u = quitarTildesUpper(t);
      return esEstadoDisponibleRetiro(t) || u.includes('DISPONIBLE PARA EL RETIRO') || u.includes('DISPONIBLE PARA SU RETIRO') || u.includes('TAQUILLA DESTINO');
    })
  );

  const isTransitoVzla = !isDelivered && !isDisponible && (
    esEstadoTransitoVzla(estadoActualTexto) ||
    estadoActualUpper.includes('CIERRE DE VALIJA') ||
    estadoActualUpper.includes('TRANSITO PROGRAMADO') ||
    estadoActualUpper.includes('ENVIO EN VENEZUELA') ||
    estadoActualUpper.includes('EN CAMINO') ||
    estadoActualUpper.includes('EN CIUDAD DESTINO') ||
    historialTitulos.some(t => esEstadoTransitoVzla(t))
  );

  const isInMiami = (
    isDelivered ||
    isDisponible ||
    isTransitoVzla ||
    esEstadoRecibidoMiami(estadoActualTexto) ||
    esEstadoRecibidoMiami(fullTextUpper) ||
    fullTextUpper.includes('INGRESO AL ALMACEN DE ZOOM') ||
    fullTextUpper.includes('ENVIO PROCESADO EN ORIGEN') ||
    fullTextUpper.includes('EN ESPERA DE PAGO') ||
    fullTextUpper.includes('MIAMI')
  );

  const costoNum = Number(apiData.costoBcvUsd);
  const costoBcvUsd = Number.isFinite(costoNum) && costoNum > 0
    ? Math.round(costoNum * 100) / 100
    : null;

  return {
    found: Boolean(trackingVzla || hasMovements),
    courier: 'zoom',
    trackingBuscado,
    trackingVzla,
    referencia: apiData.referencia || null,
    ultimoEstado: ultimoEstado || 'Registrado en Casilleros Zoom',
    fechaEstado,
    sucursal: null,
    historial,
    costoBcvUsd,
    pagoCompleto: Boolean(apiData.pagoCompleto),
    fechaPago: apiData.fechaPago || null,
    isDelivered,
    isDisponible,
    isTransitoVzla,
    isPrealertOnly: false,
    isInMiami,
    hasMovements
  };
}

/**
 * Consulta la API JSON oficial de Casilleros Zoom utilizando el Tracking USA o el N° de Guía Zoom.
 * Orden: proxy /api/zoom/query (Vercel/Vite) -> extensión Chrome (API JSON directa).
 * Ya NO usa el HTML desactualizado de casilleros.zoom.red/tracking-de-envios-personas/.
 */
export async function consultarZoomTracking(trackingNumber) {
  const clean = cleanTrackingNumber(trackingNumber);
  if (!clean) {
    return { success: false, courier: 'zoom', error: 'Número de guía o tracking vacío' };
  }

  // 1. Proxy unificado (/api/zoom/query?guide=...) en Vercel Serverless o Vite dev server
  try {
    const proxyUrl = `/api/zoom/query?guide=${encodeURIComponent(clean)}`;
    const resp = await fetch(proxyUrl, {
      method: 'GET',
      headers: { 'Accept': 'application/json' }
    });
    if (resp.ok) {
      const data = await resp.json();
      if (data && data.success) {
        if (data.source === 'zoom-json-api' || !data.html) {
          const parsed = parseZoomApiResponse(data, clean);
          return {
            success: true,
            ...parsed,
            source: 'zoom-json-api'
          };
        }
      }
    }
  } catch (_) {}

  // 2. Respaldo vía extensión Chrome (consulta directa a api.zoom.red JSON sin CORS)
  try {
    const extResp = await sendExtensionMessage({ action: 'query_zoom', guide: clean }, 10000);
    if (extResp && extResp.success && (extResp.source === 'zoom-json-api' || extResp.found !== undefined)) {
      const parsed = parseZoomApiResponse(extResp, clean);
      return {
        success: true,
        ...parsed,
        source: 'chrome-extension-json'
      };
    }
  } catch (_) {}

  return {
    success: false,
    courier: 'zoom',
    error: 'No se pudo conectar con la API oficial de Casilleros Zoom'
  };
}

/**
 * Solicita a la extensión de Chrome encriptar una guía Zoom usando la sesión activa del portal
 * (POST /portal/postEncriptarGuiaRef) para obtener el enlace actualizado
 * https://zoom.red/tracking-link/?codigo=...&tipo-consulta=1.
 */
export async function obtenerZoomTrackingUrlExtension(guiaZoom) {
  const clean = cleanTrackingNumber(guiaZoom);
  if (!clean || !isGuiaZoomFormat(clean)) return { url: null, sessionInactive: false };
  try {
    const resp = await sendExtensionMessage({ action: 'encrypt_zoom_guide', guide: clean }, 8000);
    if (!resp) return { url: null, sessionInactive: true };
    if (resp.success && resp.url) {
      return { url: resp.url, sessionInactive: false };
    }
    return {
      url: null,
      sessionInactive: resp.reason === 'zoom_session_inactive'
    };
  } catch (_) {
    return { url: null, sessionInactive: true };
  }
}

/**
 * Solicita a la extensión de Chrome las prealertas activas del portal de Casilleros Zoom
 * (https://casilleros.zoom.red/portal/postSearchPreAlertar) usando la sesión activa del navegador.
 * Retorna un Map<trackingClean, prealerta> o null si la extensión/sesión no está disponible.
 */
export async function obtenerPrealertasZoomExtension() {
  try {
    const resp = await sendExtensionMessage({ action: 'fetch_zoom_prealerts' }, 10000);
    if (!resp || !resp.success || !Array.isArray(resp.prealerts)) {
      return null;
    }
    const map = new Map();
    for (const item of resp.prealerts) {
      const key = cleanTrackingNumber(item.tracking);
      if (key) {
        map.set(key, item);
      }
    }
    return map;
  } catch (_) {
    return null;
  }
}

/**
 * Enrutador inteligente multi-courier (Liberty Express + Casilleros Zoom).
 * - Si ya tiene guía VZLA definitiva o courier confirmado, consulta solo ese courier.
 * - Si solo tiene Tracking USA, revisa primero las prealertas de Zoom (extensión) y luego
 *   consulta ambos couriers automáticamente hasta encontrarlo.
 */
async function consultarCourierMulti(trk, zoomPrealertsMap = null) {
  const cleanUsa = cleanTrackingNumber(trk.tracking_usa);
  const cleanVzla = cleanTrackingNumber(trk.tracking_vzla);
  const tieneGuiaTemporal = Boolean(cleanVzla && cleanVzla.startsWith('WRTMP-'));
  const tieneGuiaDefinitiva = Boolean(cleanVzla && !tieneGuiaTemporal);

  // 1. Si ya tiene guía definitiva, enrutar directo al courier correspondiente
  if (tieneGuiaDefinitiva) {
    if (isGuiaLibertyFormat(cleanVzla)) {
      return await consultarLibertyTracking(cleanVzla);
    }
    if (isGuiaZoomFormat(cleanVzla) || trk.courier_vzla === 'zoom') {
      return await consultarZoomTracking(cleanVzla);
    }
    // Otros couriers con guía definitiva: respetar courier_vzla si es liberty
    if (trk.courier_vzla === 'liberty' || !trk.courier_vzla) {
      return await consultarLibertyTracking(cleanVzla);
    }
    return { success: true, found: false, courier: trk.courier_vzla };
  }

  // 2. Sin guía definitiva: revisar primero prealertas activas de Casilleros Zoom (vía extensión)
  if (cleanUsa && zoomPrealertsMap && zoomPrealertsMap.has(cleanUsa)) {
    const pre = zoomPrealertsMap.get(cleanUsa);
    if (pre.procesado && pre.guiaZoom && pre.guiaZoom.toUpperCase() !== 'NO DISPONIBLE') {
      const guiaClean = cleanTrackingNumber(pre.guiaZoom);
      const zoomRes = await consultarZoomTracking(guiaClean || cleanUsa);
      if (zoomRes && zoomRes.success && zoomRes.found) {
        return zoomRes;
      }
      // Si el rastreo público falló temporalmente, aprovechar los datos del portal
      const estadoPortal = pre.ultimoEstado || 'Procesado en Casilleros Zoom';
      const isDel = esEstadoEntregado(estadoPortal);
      const isDisp = !isDel && esEstadoDisponibleRetiro(estadoPortal);
      const isTrz = !isDel && !isDisp && esEstadoTransitoVzla(estadoPortal);
      return {
        success: true,
        found: true,
        courier: 'zoom',
        trackingBuscado: cleanUsa,
        trackingVzla: guiaClean || null,
        ultimoEstado: estadoPortal,
        fechaEstado: pre.fecha || null,
        sucursal: null,
        historial: [],
        isDelivered: isDel,
        isDisponible: isDisp,
        isTransitoVzla: isTrz,
        isPrealertOnly: false,
        isInMiami: true,
        hasMovements: true,
        source: 'zoom-portal-extension'
      };
    }

    // Prealerta activa en Zoom aún sin procesar en Miami -> consultar público por si acaba de ingresar
    const zoomPub = await consultarZoomTracking(cleanUsa);
    if (zoomPub && zoomPub.success && zoomPub.found) {
      return zoomPub;
    }

    return {
      success: true,
      found: true,
      courier: 'zoom',
      trackingBuscado: cleanUsa,
      trackingVzla: null,
      ultimoEstado: 'Prealertado en Zoom (Esperando paquete en Miami)',
      fechaEstado: pre.fecha || null,
      sucursal: null,
      historial: [],
      isDelivered: false,
      isDisponible: false,
      isTransitoVzla: false,
      isPrealertOnly: true,
      isInMiami: false,
      hasMovements: false,
      source: 'zoom-portal-extension'
    };
  }

  // 3. Sin guía definitiva y sin match en prealertas Zoom: consultar ambos couriers (Liberty y Zoom)
  const numeroAConsultar = cleanUsa || cleanVzla;
  const preferZoom = trk.courier_vzla === 'zoom';
  const primaryFn = preferZoom ? consultarZoomTracking : consultarLibertyTracking;
  const secondaryFn = preferZoom ? consultarLibertyTracking : consultarZoomTracking;

  const primaryRes = await primaryFn(numeroAConsultar);
  if (primaryRes && primaryRes.success && primaryRes.found) {
    return primaryRes;
  }

  // Si tiene guía temporal de Liberty (WRTMP-), no hace falta buscar WRTMP- en Zoom salvo que tengamos tracking_usa
  if (cleanUsa) {
    const secondaryRes = await secondaryFn(cleanUsa);
    if (secondaryRes && secondaryRes.success && secondaryRes.found) {
      return secondaryRes;
    }
    if ((!primaryRes || !primaryRes.success) && (!secondaryRes || !secondaryRes.success)) {
      return {
        success: false,
        courier: null,
        error: primaryRes?.error || secondaryRes?.error || 'No se pudo conectar con Liberty Express ni Casilleros Zoom'
      };
    }
  }

  return primaryRes && primaryRes.success
    ? primaryRes
    : { success: true, found: false, courier: null };
}

/**
 * Normaliza y analiza un tracking de Courier de USA (USPS, UPS, FedEx, DHL, Amazon).
 */
export function consultarTrackingUsa(trackingNumber, courierId = 'usps') {
  const clean = cleanTrackingNumber(trackingNumber);
  if (!clean) {
    return {
      success: false,
      statusKey: 'pending',
      estadoNormalizado: 'Sin Tracking USA',
      deliveredInMiami: false
    };
  }

  // Detección automática del courier si es 'otro' o indefinido
  let detectedCourier = courierId;
  if (!detectedCourier || detectedCourier === 'otro') {
    if (/^1Z[0-9A-Z]{16}$/i.test(clean)) detectedCourier = 'ups';
    else if (/^(?:7489[0-9]{16,22}|96[0-9]{18,22}|[0-9]{12}|[0-9]{15}|DT[0-9]{12})$/i.test(clean)) detectedCourier = 'fedex';
    else if (/^(?:94|93|92|95|91|420|03|82|23)[0-9]{16,28}$/.test(clean) || /^[0-9]{20,24}$/.test(clean) || /^(?:ESUS|EEUS|UPAA)[0-9A-Z]+$/i.test(clean)) detectedCourier = 'usps';
    else if (/^[0-9]{10}$/.test(clean)) detectedCourier = 'dhl';
    else detectedCourier = 'usps';
  }

  return {
    success: true,
    trackingNumber: clean,
    courier: detectedCourier,
    url: null
  };
}

/**
 * Sincronizador maestro de Envíos y Detección de Guías VZLA.
 * Ejecuta en segundo plano la consulta de Liberty Express para todos los paquetes activos:
 * 1. Paquetes con tracking_usa pero sin tracking_vzla: busca la guía de Liberty en Miami.
 * 2. Paquetes en tránsito: verifica si ya fueron entregados para marcar en_taller: true y bajar prioridad.
 *
 * @param {Object} params
 * @param {Firestore} params.db - Instancia de Firestore
 * @param {Array} params.trackings - Lista de paquetes en trackings
 * @param {Array} params.compras - Lista de compras de eBay
 * @param {Array} params.laptops - Lista de laptops en inventario
 * @param {Array} params.componentes - Lista de componentes en inventario
 * @param {Function} [params.onProgress] - Callback de progreso (current, total, msg)
 * @returns {Promise<Object>} Resumen de resultados sincronizados
 */
export async function sincronizarTrackingsConCouriers({
  db,
  trackings = [],
  compras = [],
  laptops = [],
  componentes = [],
  onProgress = () => {}
}) {
  const resultSummary = {
    totalProcesados: 0,
    vzlaDetectados: [],
    entregadosTaller: [],
    corregidosTaller: [],
    pendientesFlete: [],
    errores: []
  };

  // 1. Identificar compras activas de eBay que tienen tracking USA pero aún no tienen paquete en trackings
  // (Filtro estricto que protege e ignora los 64 equipos históricos vendidos, descartados o finalizados)
  const orphanCompras = compras.filter(c => {
    if (!c || c.estado === 'descartado' || c.en_taller) return false;
    const cleanUsa = cleanTrackingNumber(c.tracking_usa);
    if (!cleanUsa) return false;

    // Descartar si el tracking USA es inválido o corrupto (coincide con orderId, itemId, telemetría, etc.)
    const rawTrk = (c.tracking_usa || '').trim();
    const rawItemId = String(c.itemId || '').replace(/_u[0-9]+$/, '').trim();
    const rawOrderId = String(c.orderId || '').replace(/[\s-]/g, '').trim();
    const isBogus = (
      (rawItemId && rawTrk === rawItemId) ||
      (rawOrderId && rawTrk === rawOrderId) ||
      /^[0-9]{2}-[0-9]{5}-[0-9]{5}$/.test(rawTrk) ||
      rawTrk.startsWith('{') ||
      rawTrk.includes('EVENTFAMILY') ||
      rawTrk.replace(/\D/g, '').length < 4
    );
    if (isBogus) return false;

    // Descartar si ya tiene guía VZLA definitiva
    const cleanVzla = cleanTrackingNumber(c.tracking_vzla);
    if (cleanVzla && !cleanVzla.startsWith('WRTMP-')) return false;

    // Descartar si el estatus reportado ya es terminal (facturado / entregado, recogido)
    if (esEstadoEntregado(c.tracking_vzla_ultimo_estado)) {
      return false;
    }

    // Descartar si está vinculado a un inventario vendido (No disponible) o en taller
    if (c.inventario_id) {
      const lap = laptops.find(l => l.id === c.inventario_id || l.ebay_compra_id === c.id);
      if (lap && (lap.disponibilidad === 'No disponible' || lap.en_taller)) return false;
      const comp = componentes.find(co => co.id === c.inventario_id);
      if (comp && comp.en_taller) return false;
    }

    // Verificar si YA existe algún paquete en trackings con este tracking_usa o vinculado a esta compra
    const alreadyInTrackings = trackings.some(t => {
      if (c.tracking_id && t.id === c.tracking_id) return true;
      const tUsa = cleanTrackingNumber(t.tracking_usa);
      if (tUsa && tUsa === cleanUsa) return true;
      const tItems = Array.isArray(t.items) ? t.items : [];
      return tItems.some(it => it.id === c.id || it.id === c.inventario_id);
    });

    return !alreadyInTrackings;
  });

  // Auto-crear paquete en trackings para compras activas huérfanas (ej: olvidadas de prealertar)
  const newTrackingsCreated = [];
  if (orphanCompras.length > 0 && db) {
    const groupedByUsa = new Map();
    for (const c of orphanCompras) {
      const cleanUsa = cleanTrackingNumber(c.tracking_usa);
      if (!groupedByUsa.has(cleanUsa)) {
        groupedByUsa.set(cleanUsa, []);
      }
      groupedByUsa.get(cleanUsa).push(c);
    }

    for (const [cleanUsa, comprasGroup] of groupedByUsa.entries()) {
      try {
        const firstC = comprasGroup[0];
        let detectedCourier = firstC.courier_usa || 'usps';
        if (!detectedCourier || detectedCourier === 'otro') {
          const usaRes = consultarTrackingUsa(cleanUsa);
          detectedCourier = usaRes?.courier || 'usps';
        }

        const itemsToAdd = comprasGroup.map(c => {
          let invItem = null;
          if (c.tipo_inventario === 'laptop' && c.inventario_id) {
            invItem = laptops.find(l => l.id === c.inventario_id);
          } else if (c.tipo_inventario === 'componente' && c.inventario_id) {
            invItem = componentes.find(co => co.id === c.inventario_id);
          }
          return {
            id: invItem?.id || `ebay_${c.id}`,
            tipo: c.tipo_inventario === 'componente' ? 'componente' : 'laptop',
            nombre: invItem?.nombre || `${invItem?.marca || ''} ${invItem?.modelo || ''}`.trim() || c.titulo || 'Artículo eBay',
            modelo: invItem?.modelo || '',
            costo: Number(invItem?.precio_ebay || invItem?.costo || c.precio) || 0
          };
        });

        const newTrkData = {
          tracking_usa: cleanUsa,
          courier_usa: detectedCourier,
          prealertado: false,
          fecha_prealerta: null,
          casillero_cuenta: '',
          tracking_vzla: '',
          courier_vzla: 'liberty',
          courier_vzla_otro: '',
          estado: 'por_prealertar',
          items: itemsToAdd,
          notas: `Auto-generado desde compras eBay.\nOrden: #${firstC.orderId || 'S/N'}\nArtículo: ${itemsToAdd[0]?.nombre || 'Artículo'}`,
          fecha_creacion: serverTimestamp(),
          fecha_actualizacion: serverTimestamp()
        };

        const docRef = await addDoc(collection(db, 'trackings'), newTrkData);
        const createdTrk = {
          id: docRef.id,
          ...newTrkData
        };

        for (const c of comprasGroup) {
          c.tracking_id = docRef.id;
          try {
            await updateDoc(doc(db, 'compras_ebay', c.id), {
              tracking_id: docRef.id,
              fecha_actualizacion: serverTimestamp()
            });
          } catch (_) {}
        }

        newTrackingsCreated.push(createdTrk);
      } catch (errCreate) {
        console.warn('[Smartbits] Error auto-creando paquete para compra huérfana:', errCreate);
      }
    }
  }

  const todosLosTrackings = [...trackings, ...newTrackingsCreated];

  // Detecta paquetes marcados erróneamente "en_taller" / "ya_recogido" por un estatus intermedio
  // de Liberty como "Entregado a la Aerolínea" (o por el bug anterior que leía todo el historial).
  const esFalsoPositivoTaller = (t) => {
    if (!(t.estado === 'ya_recogido' || t.en_taller)) return false;
    const ultimo = t.tracking_vzla_ultimo_estado || '';
    const marcadoPorBugIntermedio = esEstadoEntregadoIntermedio(ultimo);
    const marcadoAutoSinEntregaReal = Boolean(t.tracking_vzla_entregado) && Boolean(ultimo) && !esEstadoEntregado(ultimo);
    if (!marcadoPorBugIntermedio && !marcadoAutoSinEntregaReal) return false;
    if (t.flete_monto && Number(t.flete_monto) > 0) return false;
    const items = Array.isArray(t.items) ? t.items : [];
    for (const it of items) {
      const lap = laptops.find(l => l.id === it.id || l.ebay_compra_id === it.id);
      if (lap && (lap.disponibilidad === 'Disponible' || lap.disponibilidad === 'No disponible' || tieneEnvioPagado(lap))) {
        return false;
      }
    }
    return true;
  };

  // Filtrar trackings que ameritan consulta automática:
  // - Excluir paquetes ya entregados definitivamente por el courier.
  // - Si está marcado en_taller / ya_recogido (ej. porque se pagó el flete Zoom por adelantado antes del retiro),
  //   seguir consultando mientras el equipo NO esté Disponible/Vendido y el courier aún no reporte entrega final.
  const candidatos = todosLosTrackings.filter(t => {
    const esFalsoPositivo = esFalsoPositivoTaller(t);
    if (!esFalsoPositivo) {
      if (esEstadoEntregado(t.tracking_vzla_ultimo_estado)) {
        return false;
      }
      if (t.estado === 'ya_recogido' || t.en_taller) {
        const items = Array.isArray(t.items) ? t.items : [];
        const yaFinalizadoEnInventario = items.some(it => {
          const lap = laptops.find(l => l.id === it.id || l.ebay_compra_id === it.id);
          return lap && (lap.disponibilidad === 'Disponible' || lap.disponibilidad === 'No disponible');
        });
        if (yaFinalizadoEnInventario) return false;
      }
    }
    const cleanUsa = cleanTrackingNumber(t.tracking_usa);
    const cleanVzla = cleanTrackingNumber(t.tracking_vzla);
    return Boolean(cleanUsa || cleanVzla);
  });

  const total = candidatos.length;
  if (total === 0) {
    onProgress(0, 0, 'No hay paquetes activos para sincronizar.');
    return resultSummary;
  }

  // Intentar leer prealertas activas de Casilleros Zoom desde la extensión de Chrome (si está instalada y con sesión)
  onProgress(0, total, 'Verificando prealertas de Zoom...');
  const zoomPrealertsMap = await obtenerPrealertasZoomExtension();
  let zoomEncryptDisponible = true;

  for (let i = 0; i < total; i++) {
    const trk = candidatos[i];
    const eraFalsoPositivo = esFalsoPositivoTaller(trk);
    const cleanUsa = cleanTrackingNumber(trk.tracking_usa);
    const cleanVzla = cleanTrackingNumber(trk.tracking_vzla);

    onProgress(i + 1, total, `Consultando ${cleanVzla || cleanUsa}...`);

    try {
      // Enrutamiento multi-courier automático (Liberty Express + Casilleros Zoom)
      const res = await consultarCourierMulti(trk, zoomPrealertsMap);
      const courierDetectado = res?.courier || trk.courier_vzla || 'liberty';

      const batch = writeBatch(db);
      let huboCambios = false;
      const updatesTrk = {
        fecha_actualizacion: serverTimestamp()
      };

      // Buscar compras de eBay vinculadas a este tracking (por tracking_id, por Tracking USA o por Tracking VZLA)
      const itemsEnTracking = Array.isArray(trk.items) ? trk.items : [];
      const comprasVinculadas = compras.filter(c => {
        if (c.tracking_id === trk.id) return true;
        const cUsa = cleanTrackingNumber(c.tracking_usa);
        if (cUsa && cleanUsa && cUsa === cleanUsa) return true;
        const cVzla = cleanTrackingNumber(c.tracking_vzla);
        if (cVzla && cleanVzla && cVzla === cleanVzla) return true;
        if (cVzla && res?.trackingVzla && cVzla === cleanTrackingNumber(res.trackingVzla)) return true;
        if (itemsEnTracking.some(it => it.id === c.id || it.id === c.inventario_id)) return true;
        return false;
      });

      // Verificar si el courier en USA (UPS, FedEx, USPS) ya entregó el paquete según eBay
      const courierUsaYaEntrego = comprasVinculadas.some(c => 
        c.isDelivered || 
        c.shipping_status === "delivered" || 
        c.tracking_usa_entregado
      );

      if (res && res.success && res.found) {
        // Actualizar courier_vzla si fue detectado automáticamente y difiere del actual
        if (res.courier && trk.courier_vzla !== res.courier) {
          updatesTrk.courier_vzla = res.courier;
          huboCambios = true;
        }

        // A) SÓLO si el courier (Liberty o Zoom) confirma que FÍSICAMENTE lo recibió en almacén Miami o ya está en tránsito a VZLA:
        if (res.isInMiami || res.isTransitoVzla || res.isDelivered || res.isDisponible) {
          if (!trk.prealertado) {
            updatesTrk.prealertado = true;
            huboCambios = true;
          }
          if (!trk.tracking_usa_entregado) {
            updatesTrk.tracking_usa_entregado = true;
            huboCambios = true;
          }
          if (!trk.tracking_usa_ultimo_estado || trk.tracking_usa_ultimo_estado.includes("viaje") || trk.tracking_usa_ultimo_estado.includes("tránsito") || trk.tracking_usa_ultimo_estado.includes("esperando")) {
            updatesTrk.tracking_usa_ultimo_estado = "Entregado en Almacén Miami";
            huboCambios = true;
          }
        } else if (res.isPrealertOnly) {
          // Si está prealertado esperando el paquete (Liberty WRTMP o portal Zoom), verificar si courier USA ya entregó
          if (!trk.prealertado) {
            updatesTrk.prealertado = true;
            huboCambios = true;
          }
          if (courierUsaYaEntrego) {
            updatesTrk.tracking_usa_entregado = true;
            if (!trk.tracking_usa_ultimo_estado || trk.tracking_usa_ultimo_estado.includes("viaje") || trk.tracking_usa_ultimo_estado.includes("tránsito") || trk.tracking_usa_ultimo_estado.includes("esperando")) {
              updatesTrk.tracking_usa_ultimo_estado = "Entregado en Almacén Miami";
            }
            if (trk.estado === 'por_prealertar' || trk.estado === 'prealertado') {
              updatesTrk.estado = 'en_miami';
              huboCambios = true;
            }
          } else {
            // Si el courier USA aún no entrega y solo tiene prealerta: el estado debe ser 'prealertado' (no Miami)
            if (trk.estado === 'por_prealertar' || trk.estado === 'en_miami') {
              updatesTrk.estado = 'prealertado';
              updatesTrk.prealertado = true;
              huboCambios = true;
            }
          }
          if (res.trackingVzla && res.trackingVzla.startsWith('WRTMP-') && !trk.prealerta_id) {
            updatesTrk.prealerta_id = res.trackingVzla;
            huboCambios = true;
          }
        }

        // B) DETECCIÓN Y ACTUALIZACIÓN DE GUÍA VZLA:
        // Caso 1: No tenía guía y se detectó una nueva (definitiva Liberty WR01-/LIB- o Zoom 131..., o prealerta WRTMP-)
        // Caso 2: Tenía guía temporal (WRTMP-...) y ahora el courier emitió la guía definitiva
        const tieneGuiaTemporal = cleanVzla && cleanVzla.startsWith('WRTMP-');
        const esNuevaGuiaDefinitiva = res.trackingVzla && !res.trackingVzla.startsWith('WRTMP-');
        const esNuevaPrealerta = !cleanVzla && res.trackingVzla && res.trackingVzla.startsWith('WRTMP-');

        if ((!cleanVzla && res.trackingVzla) || (tieneGuiaTemporal && esNuevaGuiaDefinitiva)) {
          updatesTrk.tracking_vzla = res.trackingVzla;
          updatesTrk.courier_vzla = courierDetectado;
          updatesTrk.auto_detectado_vzla = true;
          updatesTrk.prealertado = true;
          if (tieneGuiaTemporal) {
            updatesTrk.prealerta_id = cleanVzla;
          } else if (esNuevaPrealerta) {
            updatesTrk.prealerta_id = res.trackingVzla;
            if (!updatesTrk.estado && (trk.estado === 'por_prealertar' || !trk.estado)) {
              updatesTrk.estado = 'prealertado';
            }
          }
          updatesTrk.tracking_vzla_ultimo_estado = res.ultimoEstado;
          updatesTrk.tracking_vzla_fecha_estado = res.fechaEstado || null;

          huboCambios = true;
          resultSummary.vzlaDetectados.push({
            trackingId: trk.id,
            trackingUsa: cleanUsa,
            trackingVzla: res.trackingVzla,
            courier: courierDetectado,
            estado: res.ultimoEstado,
            eraPrealerta: tieneGuiaTemporal
          });
        }

        // C) Actualizar último estado descriptivo literal del courier (Liberty o Zoom)
        if (res.ultimoEstado && res.ultimoEstado !== trk.tracking_vzla_ultimo_estado) {
          updatesTrk.tracking_vzla_ultimo_estado = res.ultimoEstado;
          huboCambios = true;
        }
        if (res.fechaEstado && res.fechaEstado !== trk.tracking_vzla_fecha_estado) {
          updatesTrk.tracking_vzla_fecha_estado = res.fechaEstado;
          huboCambios = true;
        }

        // C2) Datos específicos de Zoom (costo BCV $, estado de pago y enlace directo zoom.red/tracking-link)
        if (courierDetectado === 'zoom') {
          if (res.costoBcvUsd && res.costoBcvUsd !== trk.zoom_costo_bcv_usd) {
            updatesTrk.zoom_costo_bcv_usd = res.costoBcvUsd;
            huboCambios = true;
          }
          if (res.pagoCompleto !== undefined && Boolean(res.pagoCompleto) !== Boolean(trk.zoom_pagado)) {
            updatesTrk.zoom_pagado = Boolean(res.pagoCompleto);
            huboCambios = true;
          }
          const guiaZoomFinal = cleanTrackingNumber(updatesTrk.tracking_vzla || res.trackingVzla || cleanVzla);
          if (zoomEncryptDisponible && guiaZoomFinal && isGuiaZoomFormat(guiaZoomFinal) && !trk.zoom_tracking_url) {
            const enc = await obtenerZoomTrackingUrlExtension(guiaZoomFinal);
            if (enc.url) {
              updatesTrk.zoom_tracking_url = enc.url;
              huboCambios = true;
            } else if (enc.sessionInactive) {
              zoomEncryptDisponible = false;
            }
          }
        }

        // D) TRANSICIÓN INTELIGENTE DE ESTADO SEGÚN EL COURIER:
        let revertirFalsoTaller = false;
        if (res.isDelivered && trk.estado !== "ya_recogido") {
          // Si Liberty o Zoom reportan entrega final ("Facturado / Entregado", "ENTREGADO AL CLIENTE") -> Pasa a Taller
          updatesTrk.estado = "ya_recogido";
          updatesTrk.en_taller = true;
          updatesTrk.tracking_vzla_entregado = true;
          updatesTrk.fecha_recogido = serverTimestamp();
          huboCambios = true;
          resultSummary.entregadosTaller.push({
            trackingId: trk.id,
            trackingUsa: cleanUsa,
            trackingVzla: res.trackingVzla || cleanVzla,
            courier: courierDetectado,
            estado: res.ultimoEstado
          });
        } else if (!res.isDelivered && eraFalsoPositivo) {
          // Auto-reparación: había sido marcado "en_taller" erróneamente por un estatus intermedio
          revertirFalsoTaller = true;
          updatesTrk.en_taller = false;
          updatesTrk.tracking_vzla_entregado = false;
          updatesTrk.fecha_recogido = null;
          updatesTrk.estado = res.isDisponible
            ? "disponible_agencia"
            : (res.isTransitoVzla ? "transito_vzla" : (res.isInMiami ? "en_miami" : "prealertado"));
          huboCambios = true;
          resultSummary.corregidosTaller.push({
            trackingId: trk.id,
            trackingUsa: cleanUsa,
            trackingVzla: res.trackingVzla || cleanVzla,
            courier: courierDetectado,
            estado: res.ultimoEstado
          });
        } else if (res.isDisponible && trk.estado !== "ya_recogido") {
          if (trk.estado !== "disponible_agencia") {
            updatesTrk.estado = "disponible_agencia";
            huboCambios = true;
          }
        } else if (res.isTransitoVzla && trk.estado !== "ya_recogido" && trk.estado !== "disponible_agencia") {
          if (trk.estado !== "transito_vzla") {
            updatesTrk.estado = "transito_vzla";
            huboCambios = true;
          }
        } else if (res.isInMiami && trk.estado !== "ya_recogido" && trk.estado !== "disponible_agencia" && trk.estado !== "transito_vzla") {
          if (trk.estado !== "en_miami") {
            updatesTrk.estado = "en_miami";
            huboCambios = true;
          }
        }
        if (revertirFalsoTaller) {
          updatesTrk._revertirFalsoTaller = true;
        }
      } else if (res && res.success && !res.found) {
        // Ni Liberty ni Zoom muestran aún el paquete en rastreo público.
        // Proteger el estado "prealertado" manual (Casilleros Zoom no muestra prealertas en rastreo público hasta ingresar a Miami).
        if (courierUsaYaEntrego && !trk.tracking_usa_entregado) {
          updatesTrk.tracking_usa_entregado = true;
          updatesTrk.tracking_usa_ultimo_estado = "Entregado por Courier USA (Miami)";
          if (trk.estado === "por_prealertar" || trk.estado === "prealertado") {
            updatesTrk.estado = "en_miami";
          }
          huboCambios = true;
        }
      } else if (courierUsaYaEntrego) {
        // Si los couriers aún no lo procesan, pero UPS/USPS ya lo entregó en Miami
        if (!trk.tracking_usa_entregado) {
          updatesTrk.tracking_usa_entregado = true;
          updatesTrk.tracking_usa_ultimo_estado = "Entregado por Courier USA (Miami)";
          if (trk.estado === "por_prealertar" || trk.estado === "prealertado") {
            updatesTrk.estado = "en_miami";
          }
          huboCambios = true;
        }
      } else if (res && !res.success) {
        resultSummary.errores.push({
          id: trk.id,
          tracking: cleanVzla || cleanUsa,
          error: res.error || 'No se pudo conectar con Liberty Express ni Casilleros Zoom'
        });
        if (eraFalsoPositivo) {
          updatesTrk.en_taller = false;
          updatesTrk.tracking_vzla_entregado = false;
          updatesTrk.fecha_recogido = null;
          updatesTrk.estado = "transito_vzla";
          updatesTrk._revertirFalsoTaller = true;
          huboCambios = true;
          resultSummary.corregidosTaller.push({
            trackingId: trk.id,
            trackingUsa: cleanUsa,
            trackingVzla: cleanVzla,
            estado: trk.tracking_vzla_ultimo_estado
          });
        }
      }

      if (huboCambios) {
        const debeRevertirTaller = Boolean(updatesTrk._revertirFalsoTaller);
        delete updatesTrk._revertirFalsoTaller;

        batch.update(doc(db, "trackings", trk.id), updatesTrk);

        for (const c of comprasVinculadas) {
          const updatesCompra = {
            fecha_actualizacion: serverTimestamp()
          };
          if (!c.tracking_id) {
            updatesCompra.tracking_id = trk.id;
          }
          if (updatesTrk.tracking_usa_entregado || trk.tracking_usa_entregado || res?.isInMiami || res?.isTransitoVzla) {
            updatesCompra.tracking_usa_entregado = true;
            updatesCompra.tracking_usa_ultimo_estado = updatesTrk.tracking_usa_ultimo_estado || trk.tracking_usa_ultimo_estado || "Entregado en Almacén Miami";
            updatesCompra.isDelivered = true;
            updatesCompra.shipping_status = "delivered";
          }
          if (updatesTrk.courier_vzla && c.courier_vzla !== updatesTrk.courier_vzla) {
            updatesCompra.courier_vzla = updatesTrk.courier_vzla;
          }
          const nuevaVzlaParaCompra = updatesTrk.tracking_vzla || (res?.trackingVzla && !c.tracking_vzla ? res.trackingVzla : null);
          if (nuevaVzlaParaCompra && (!c.tracking_vzla || c.tracking_vzla.startsWith('WRTMP-') || c.tracking_vzla !== nuevaVzlaParaCompra)) {
            updatesCompra.tracking_vzla = nuevaVzlaParaCompra;
            updatesCompra.courier_vzla = courierDetectado;
            updatesCompra.auto_detectado_vzla = true;
          }
          if (updatesTrk.tracking_vzla_ultimo_estado) {
            updatesCompra.tracking_vzla_ultimo_estado = updatesTrk.tracking_vzla_ultimo_estado;
          }
          if (updatesTrk.tracking_vzla_fecha_estado) {
            updatesCompra.tracking_vzla_fecha_estado = updatesTrk.tracking_vzla_fecha_estado;
          }
          if (updatesTrk.prealertado !== undefined) {
            updatesCompra.prealertado = updatesTrk.prealertado;
          } else if (res?.found || res?.trackingVzla) {
            updatesCompra.prealertado = true;
          }
          if (updatesTrk.prealerta_id) {
            updatesCompra.prealerta_id = updatesTrk.prealerta_id;
          }
          if (updatesTrk.zoom_costo_bcv_usd) {
            updatesCompra.zoom_costo_bcv_usd = updatesTrk.zoom_costo_bcv_usd;
          }
          if (updatesTrk.zoom_pagado !== undefined) {
            updatesCompra.zoom_pagado = updatesTrk.zoom_pagado;
          }
          if (updatesTrk.zoom_tracking_url) {
            updatesCompra.zoom_tracking_url = updatesTrk.zoom_tracking_url;
          }
          if (res && res.isDelivered) {
            updatesCompra.en_taller = true;
          } else if (debeRevertirTaller) {
            updatesCompra.en_taller = false;
          }
          batch.update(doc(db, "compras_ebay", c.id), updatesCompra);
        }

        // Propagar a laptops / componentes si está entregado en taller, si se revierte falso positivo,
        // o si se detectó el costo BCV $ de Zoom (para prellenar GastosAdicionalesModal)
        const propagarCostoZoom = Boolean(updatesTrk.zoom_costo_bcv_usd);
        if ((res && res.isDelivered) || debeRevertirTaller || propagarCostoZoom) {
          for (const it of itemsEnTracking) {
            if (it.tipo === "componente") {
              const compMatch = componentes.find(cmp => cmp.id === it.id);
              if (compMatch) {
                const compUpdates = { actualizadoEn: serverTimestamp() };
                if ((res && res.isDelivered) || debeRevertirTaller) {
                  compUpdates.en_taller = Boolean(res && res.isDelivered);
                }
                if (propagarCostoZoom) {
                  compUpdates.zoom_costo_bcv_usd = updatesTrk.zoom_costo_bcv_usd;
                  if (updatesTrk.zoom_pagado !== undefined) compUpdates.zoom_pagado = updatesTrk.zoom_pagado;
                }
                batch.update(doc(db, "componentes", compMatch.id), compUpdates);
              }
            } else {
              const lapMatch = laptops.find(l => l.id === it.id || l.ebay_compra_id === it.id);
              if (lapMatch) {
                const lapUpdates = { actualizadoEn: serverTimestamp() };
                let hayCambioLap = false;
                if ((res && res.isDelivered) || debeRevertirTaller) {
                  const puedeRevertir = !debeRevertirTaller || (lapMatch.disponibilidad !== 'Disponible' && lapMatch.disponibilidad !== 'No disponible' && !tieneEnvioPagado(lapMatch));
                  if (puedeRevertir) {
                    lapUpdates.en_taller = Boolean(res && res.isDelivered);
                    hayCambioLap = true;
                  }
                }
                if (propagarCostoZoom) {
                  lapUpdates.zoom_costo_bcv_usd = updatesTrk.zoom_costo_bcv_usd;
                  if (updatesTrk.zoom_pagado !== undefined) lapUpdates.zoom_pagado = updatesTrk.zoom_pagado;
                  hayCambioLap = true;
                }
                if (hayCambioLap) {
                  batch.update(doc(db, "laptops", lapMatch.id), lapUpdates);
                }
              }
            }
          }
        }

        await batch.commit();
      }

      resultSummary.totalProcesados++;

      // Pequeña pausa de 350ms entre consultas para evitar saturar el servidor
      await new Promise(resolve => setTimeout(resolve, 350));
    } catch (err) {
      console.warn(`Error procesando tracking ${trk.id}:`, err);
      resultSummary.errores.push({ id: trk.id, error: err.message });
    }
  }

  onProgress(total, total, 'Sincronización completada.');
  return resultSummary;
}
