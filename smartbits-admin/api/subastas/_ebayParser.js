// smartbits-admin/api/subastas/_ebayParser.js
// Helper compartido entre Vercel Serverless Function (/api/subastas/parse-ebay)
// y el proxy local de Vite durante desarrollo.
//
// Estrategia:
// 1) API Oficial gratuita de eBay (Buy Browse API - get_item_by_legacy_id)
//    cuando existen EBAY_CLIENT_ID y EBAY_CLIENT_SECRET (5,000 req/día gratis, sin 403).
// 2) Fallback ligero por HTML si aún no se han configurado las credenciales.

const EBAY_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Cache-Control': 'no-cache',
};

const TZ_OFFSETS = {
  PST: '-08:00',
  PDT: '-07:00',
  MST: '-07:00',
  MDT: '-06:00',
  CST: '-06:00',
  CDT: '-05:00',
  EST: '-05:00',
  EDT: '-04:00',
  UTC: 'Z',
  GMT: 'Z',
};

// Caché en memoria del token OAuth (dura ~2 horas)
let cachedToken = {
  accessToken: null,
  expiresAt: 0,
  keyFingerprint: '',
};

function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .trim();
}

export function extractEbayItemIdFromUrl(rawUrl = '') {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  const patterns = [
    /\/itm\/(?:[^/?#]+\/)?(\d{9,14})/i,
    /[?&]item=(\d{9,14})/i,
    /\/p\/(\d{9,14})/i,
  ];
  for (const regex of patterns) {
    const m = trimmed.match(regex);
    if (m?.[1]) return m[1];
  }
  return null;
}

function isAllowedEbayUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'ebay.com' ||
      host.endsWith('.ebay.com') ||
      host === 'ebay.us' ||
      host.endsWith('.ebay.us') ||
      host === 'ebay.es' ||
      host.endsWith('.ebay.es') ||
      host === 'ebay.co.uk' ||
      host.endsWith('.ebay.co.uk')
    );
  } catch {
    return false;
  }
}

async function getEbayAccessToken(clientId, clientSecret) {
  const fingerprint = `${clientId.slice(0, 8)}:${clientSecret.length}`;
  if (
    cachedToken.accessToken &&
    cachedToken.keyFingerprint === fingerprint &&
    Date.now() < cachedToken.expiresAt - 60_000
  ) {
    return cachedToken.accessToken;
  }

  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const resp = await fetch('https://api.ebay.com/identity/v1/oauth2/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials&scope=https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope',
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Error autenticando con eBay API (HTTP ${resp.status}): ${errText.slice(0, 140)}`);
  }

  const data = await resp.json();
  if (!data.access_token) {
    throw new Error('eBay OAuth no devolvió access_token.');
  }

  cachedToken = {
    accessToken: data.access_token,
    expiresAt: Date.now() + (Number(data.expires_in) || 7200) * 1000,
    keyFingerprint: fingerprint,
  };
  return cachedToken.accessToken;
}

async function fetchViaEbayBrowseApi(itemId, clientId, clientSecret) {
  const token = await getEbayAccessToken(clientId, clientSecret);
  const endpoint = `https://api.ebay.com/buy/browse/v1/item/get_item_by_legacy_id?legacy_item_id=${encodeURIComponent(itemId)}`;

  const resp = await fetch(endpoint, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US',
      Accept: 'application/json',
    },
  });

  const json = await resp.json().catch(() => null);

  if (!resp.ok) {
    const apiMsg = json?.errors?.[0]?.message || `HTTP ${resp.status}`;
    return {
      success: false,
      status: resp.status === 404 ? 404 : 200,
      itemId,
      canonicalUrl: `https://www.ebay.com/itm/${itemId}`,
      error:
        resp.status === 404
          ? 'eBay no encontró esta publicación (puede que haya finalizado hace tiempo o el Item ID sea inválido).'
          : `Error en eBay Browse API: ${apiMsg}`,
    };
  }

  const titulo = json.title || '';
  const imagen = json.image?.imageUrl || json.additionalImages?.[0]?.imageUrl || null;
  const fechaCierre = json.itemEndDate || null;

  const rawBid = json.currentBidPrice?.value ?? json.price?.value ?? null;
  const precioActual = rawBid !== null ? parseFloat(rawBid) : null;

  let envioUsaDetectado = null;
  const firstShip = Array.isArray(json.shippingOptions) ? json.shippingOptions[0] : null;
  if (firstShip?.shippingCost?.value !== undefined) {
    const shipNum = parseFloat(firstShip.shippingCost.value);
    if (Number.isFinite(shipNum)) envioUsaDetectado = shipNum;
  }

  const buyingOptions = Array.isArray(json.buyingOptions) ? json.buyingOptions : [];
  const esSubasta = buyingOptions.includes('AUCTION') || Boolean(fechaCierre);
  const finalizada = fechaCierre ? new Date(fechaCierre).getTime() <= Date.now() : false;

  return {
    success: true,
    status: 200,
    source: 'ebay_browse_api',
    data: {
      itemId,
      canonicalUrl: json.itemWebUrl || `https://www.ebay.com/itm/${itemId}`,
      titulo,
      imagen,
      fechaCierre,
      precioActual: Number.isFinite(precioActual) ? precioActual : null,
      envioUsaDetectado,
      finalizada,
      esSubasta,
      warning: !fechaCierre
        ? 'Publicación detectada, pero eBay no reporta fecha de cierre (parece ser Compra Inmediata).'
        : finalizada
        ? 'Aviso: esta subasta ya cerró en eBay.'
        : null,
    },
  };
}

function parseJsonLdBlocks(html) {
  const results = [];
  const regex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = regex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      if (Array.isArray(parsed)) results.push(...parsed);
      else if (parsed && typeof parsed === 'object') results.push(parsed);
    } catch {
      // Ignorar bloques inválidos
    }
  }
  return results;
}

function parseEndTimeFromHtml(html) {
  const isoPatterns = [
    /"endTime"\s*:\s*"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))"/i,
    /"endTime"\s*:\s*\{\s*"value"\s*:\s*"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))"/i,
    /"endDate"\s*:\s*"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))"/i,
    /"timer"\s*:\s*\{[^{}]*"value"\s*:\s*"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))"/i,
  ];
  for (const regex of isoPatterns) {
    const m = html.match(regex);
    if (m?.[1]) {
      const d = new Date(m[1]);
      if (Number.isFinite(d.getTime())) return d.toISOString();
    }
  }

  const epochPatterns = [
    /"endTime"\s*:\s*(\d{13})/i,
    /"endTimestamp"\s*:\s*(\d{10,13})/i,
    /timems=["'](\d{13})["']/i,
    /data-end-time=["'](\d{10,13})["']/i,
  ];
  for (const regex of epochPatterns) {
    const m = html.match(regex);
    if (m?.[1]) {
      const num = Number(m[1]);
      const ms = m[1].length === 10 ? num * 1000 : num;
      const d = new Date(ms);
      if (Number.isFinite(d.getTime()) && d.getFullYear() >= 2020 && d.getFullYear() <= 2100) {
        return d.toISOString();
      }
    }
  }

  const textDateMatch = html.match(
    /([A-Z][a-z]{2}\s+\d{1,2},\s+\d{4}\s+\d{1,2}:\d{2}:\d{2})\s+(PST|PDT|MST|MDT|CST|CDT|EST|EDT|UTC|GMT)/
  );
  if (textDateMatch) {
    const offset = TZ_OFFSETS[textDateMatch[2]] || 'Z';
    const d = new Date(`${textDateMatch[1]} ${offset}`);
    if (Number.isFinite(d.getTime())) return d.toISOString();
  }

  return null;
}

function parsePriceFromHtml(html, jsonLdProduct) {
  const ldOffer = Array.isArray(jsonLdProduct?.offers)
    ? jsonLdProduct.offers[0]
    : jsonLdProduct?.offers;
  if (ldOffer?.price !== undefined) {
    const n = parseFloat(ldOffer.price);
    if (Number.isFinite(n)) return n;
  }
  const pricePatterns = [
    /"currentBidPrice"\s*:\s*\{[^{}]*"value"\s*:\s*([0-9]+(?:\.[0-9]+)?)/i,
    /"convertedFromValue"\s*:\s*([0-9]+(?:\.[0-9]+)?)/i,
    /"price"\s*:\s*\{[^{}]*"value"\s*:\s*"?([0-9]+(?:\.[0-9]+)?)"?/i,
  ];
  for (const regex of pricePatterns) {
    const m = html.match(regex);
    if (m?.[1]) {
      const n = parseFloat(m[1]);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

function parseShippingUsaFromHtml(html) {
  const m = html.match(/"shippingCost"\s*:\s*\{[^{}]*"value"\s*:\s*"?([0-9]+(?:\.[0-9]+)?)"?/i);
  if (m?.[1]) {
    const n = parseFloat(m[1]);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

export async function parseEbayAuctionUrl(rawUrl, env = process.env) {
  const inputUrl = String(rawUrl || '').trim();
  if (!inputUrl) {
    return { success: false, status: 400, error: 'Ingresa un link de eBay válido.' };
  }

  const normalizedInput = /^https?:\/\//i.test(inputUrl) ? inputUrl : `https://${inputUrl}`;
  if (!isAllowedEbayUrl(normalizedInput)) {
    return {
      success: false,
      status: 400,
      error: 'El enlace debe pertenecer a eBay (ebay.com, ebay.us, etc.).',
    };
  }

  let itemId = extractEbayItemIdFromUrl(normalizedInput);

  // Si es link corto (ej. ebay.us), intentar resolver redirect para sacar el Item ID
  if (!itemId) {
    try {
      const headResp = await fetch(normalizedInput, {
        method: 'GET',
        headers: EBAY_HEADERS,
        redirect: 'follow',
      });
      itemId = extractEbayItemIdFromUrl(headResp.url || '');
    } catch {
      // continuar con fallback
    }
  }

  // 1) Ruta oficial (eBay Buy Browse API) si hay credenciales configuradas
  const clientId = (env?.EBAY_CLIENT_ID || env?.AppID || env?.EBAY_APP_ID || '').trim();
  const clientSecret = (env?.EBAY_CLIENT_SECRET || env?.CertID || env?.EBAY_CERT_ID || '').trim();

  if (itemId && clientId && clientSecret) {
    try {
      return await fetchViaEbayBrowseApi(itemId, clientId, clientSecret);
    } catch (err) {
      return {
        success: false,
        status: 200,
        itemId,
        canonicalUrl: `https://www.ebay.com/itm/${itemId}`,
        error: `${err.message}. Puedes ingresar título y hora manualmente.`,
      };
    }
  }

  // 2) Fallback sin API keys: lectura directa de HTML (eBay suele devolver 403 desde servidores)
  const targetUrl = itemId ? `https://www.ebay.com/itm/${itemId}` : normalizedInput;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  let resp;
  try {
    resp = await fetch(targetUrl, {
      method: 'GET',
      headers: EBAY_HEADERS,
      redirect: 'follow',
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timeout);
    return {
      success: false,
      status: 502,
      error:
        err?.name === 'AbortError'
          ? 'eBay tardó demasiado en responder. Puedes ingresar título y hora manualmente.'
          : `No se pudo conectar con eBay: ${err.message}`,
    };
  } finally {
    clearTimeout(timeout);
  }

  const finalUrl = resp.url || targetUrl;
  if (!itemId) itemId = extractEbayItemIdFromUrl(finalUrl);

  if (resp.status === 403 || resp.status === 503) {
    return {
      success: false,
      blocked: true,
      needsApiKeys: true,
      status: 200,
      itemId,
      canonicalUrl: itemId ? `https://www.ebay.com/itm/${itemId}` : finalUrl,
      error:
        'eBay bloqueó la lectura directa sin API (HTTP 403). Configura tus claves gratuitas EBAY_CLIENT_ID y EBAY_CLIENT_SECRET en .env/Vercel para autocompletar siempre, o ingresa los datos manualmente.',
    };
  }

  const html = await resp.text();
  if (
    /Pardon Our Interruption/i.test(html) ||
    /splashui\/challenge/i.test(html) ||
    /captcha/i.test(html.slice(0, 4000))
  ) {
    return {
      success: false,
      blocked: true,
      needsApiKeys: true,
      status: 200,
      itemId,
      canonicalUrl: itemId ? `https://www.ebay.com/itm/${itemId}` : finalUrl,
      error:
        'eBay pidió verificación para lectura sin API. Configura EBAY_CLIENT_ID y EBAY_CLIENT_SECRET (gratis) para usar la API oficial de eBay, o ingresa los datos manualmente.',
    };
  }

  if (!resp.ok) {
    return {
      success: false,
      status: resp.status,
      itemId,
      error: `eBay respondió HTTP ${resp.status}. Verifica el enlace o ingrésalo manualmente.`,
    };
  }

  const jsonLdBlocks = parseJsonLdBlocks(html);
  const productLd =
    jsonLdBlocks.find((b) => b['@type'] === 'Product' || b['@type']?.includes?.('Product')) ||
    null;

  let titulo = productLd?.name ? decodeHtmlEntities(productLd.name) : '';
  if (!titulo) {
    const ogTitle =
      html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
    if (ogTitle?.[1]) {
      titulo = decodeHtmlEntities(ogTitle[1]).replace(/\s*\|\s*eBay\s*$/i, '').trim();
    }
  }

  let imagen = productLd?.image
    ? Array.isArray(productLd.image)
      ? productLd.image[0]
      : productLd.image
    : null;
  if (!imagen) {
    const ogImg =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    if (ogImg?.[1]) imagen = ogImg[1];
  }

  const fechaCierre = parseEndTimeFromHtml(html);
  const precioActual = parsePriceFromHtml(html, productLd);
  const envioUsaDetectado = parseShippingUsaFromHtml(html);
  const finalizada =
    /This listing has ended|Bidding has ended on this item|"ended"\s*:\s*true/i.test(html) ||
    (fechaCierre ? new Date(fechaCierre).getTime() <= Date.now() : false);

  return {
    success: true,
    status: 200,
    source: 'html_fallback',
    data: {
      itemId,
      canonicalUrl: itemId ? `https://www.ebay.com/itm/${itemId}` : finalUrl,
      titulo,
      imagen,
      fechaCierre,
      precioActual,
      envioUsaDetectado,
      finalizada,
      esSubasta: Boolean(fechaCierre),
      warning: !fechaCierre
        ? 'No se detectó fecha de cierre automática. Ingrésala manualmente.'
        : finalizada
        ? 'Aviso: esta subasta ya cerró en eBay.'
        : null,
    },
  };
}
