// smartbits-admin/api/subastas/_whatsapp.js
// Notificador de alertas de subastas:
// 1) Principal: Telegram Bot API (100% gratis, ilimitado, grupo compartido con botón directo a eBay)
// 2) Opcional/Fallback: CallMeBot WhatsApp si alguna vez se configura

function fmtUSD(val) {
  const n = Number(val);
  const safe = Number.isFinite(n) ? n : 0;
  const sign = safe < 0 ? '-' : '';
  return `${sign}$${Math.abs(safe).toFixed(2)}`;
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildAuctionAlertMessage(subasta, minutosRestantes) {
  const venta = Number(subasta.precioVenta) || 0;
  const usa = Number(subasta.envioUsa) || 0;
  const vzla = Number(subasta.envioVzla) || 0;
  const extras = Number(subasta.extras) || 0;
  const ganancia = Number(subasta.ganancia) || 0;
  const pujaMax = Math.max(0, Number((venta - (usa + vzla + extras + ganancia)).toFixed(2)));

  const estadoLine =
    subasta.estado === 'cargada_sniper'
      ? '✅ Estado: YA cargada en Sniper'
      : '⚠️ Estado: PENDIENTE de cargar en Sniper';

  const lines = [
    `⏰ *SUBASTA POR TERMINAR (${Math.max(1, Math.round(minutosRestantes))} min)*`,
    '',
    `📦 *Artículo:* ${subasta.titulo || 'Subasta eBay'}`,
    `💰 *Puja máxima:* ${fmtUSD(pujaMax)}`,
    `📊 *Cálculo:* Venta ${fmtUSD(venta)} − (USA ${fmtUSD(usa)} + Vzla ${fmtUSD(vzla)} + Extras ${fmtUSD(extras)} + Gan. ${fmtUSD(ganancia)})`,
    estadoLine,
  ];

  if (subasta.notas) {
    lines.push(`📝 *Nota:* ${subasta.notas}`);
  }

  lines.push('', `🔗 *Link:* ${subasta.url || ''}`);
  return lines.join('\n');
}

export const DEFAULT_TELEGRAM_TEMPLATE = `⏰ *SUBASTA POR TERMINAR ({minutos} min)*

━━━━━━━━━━━━━━━━━━
💵 *PUJA MÁXIMA: {puja_maxima}* 💵
━━━━━━━━━━━━━━━━━━

📦 *Artículo:* {titulo}
📊 *Cálculo:* Venta {precio_venta} − (USA {envio_usa} + Vzla {envio_vzla} + Extras {extras} + Gan. {ganancia})
{estado_sniper}
{nota}
🔗 {link}`;

export function buildAuctionTelegramHtml(subasta, minutosRestantes, plantilla = null) {
  const venta = Number(subasta.precioVenta) || 0;
  const usa = Number(subasta.envioUsa) || 0;
  const vzla = Number(subasta.envioVzla) || 0;
  const extras = Number(subasta.extras) || 0;
  const ganancia = Number(subasta.ganancia) || 0;
  const pujaMax = Math.max(0, Number((venta - (usa + vzla + extras + ganancia)).toFixed(2)));

  const template =
    typeof plantilla === 'string' && plantilla.trim()
      ? plantilla
      : DEFAULT_TELEGRAM_TEMPLATE;

  const estadoSniper =
    subasta.estado === 'cargada_sniper'
      ? '✅ *Estado:* YA cargada en Sniper'
      : '⚠️ *Estado:* PENDIENTE de cargar en Sniper';

  const notaLine = subasta.notas ? `📝 *Nota:* ${subasta.notas}` : '';

  const replacements = {
    '{minutos}': String(Math.max(1, Math.round(minutosRestantes))),
    '{puja_maxima}': fmtUSD(pujaMax),
    '{titulo}': subasta.titulo || 'Subasta eBay',
    '{precio_venta}': fmtUSD(venta),
    '{envio_usa}': fmtUSD(usa),
    '{envio_vzla}': fmtUSD(vzla),
    '{extras}': fmtUSD(extras),
    '{ganancia}': fmtUSD(ganancia),
    '{estado_sniper}': estadoSniper,
    '{nota}': notaLine,
    '{link}': subasta.url || '',
  };

  let rendered = template;
  for (const [token, value] of Object.entries(replacements)) {
    rendered = rendered.split(token).join(value);
  }

  rendered = rendered.replace(/\n{3,}/g, '\n\n').trim();

  // Escapar HTML primero y luego convertir *negrita* y `codigo` de la plantilla a HTML de Telegram
  let html = escapeHtml(rendered);
  html = html.replace(/\*([^*\n]+)\*/g, '<b>$1</b>');
  html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  return html;
}

export async function sendTelegramAlert({ botToken, chatId, htmlText, url = null }) {
  const token = String(botToken || '').trim();
  const targetChatId = String(chatId || '').trim();

  if (!token || !targetChatId) {
    return {
      success: false,
      status: 400,
      error: 'Faltan variables TELEGRAM_BOT_TOKEN o TELEGRAM_CHAT_ID en .env / Vercel.',
    };
  }

  const endpoint = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;
  const payload = {
    chat_id: targetChatId,
    text: htmlText,
    parse_mode: 'HTML',
    disable_web_page_preview: false,
  };

  if (url && /^https?:\/\//i.test(url)) {
    payload.reply_markup = {
      inline_keyboard: [[{ text: '🔗 Abrir subasta en eBay', url }]],
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const json = await resp.json().catch(() => null);

    if (!resp.ok || !json?.ok) {
      return {
        success: false,
        status: resp.status || 400,
        error: `Telegram devolvió error: ${json?.description || `HTTP ${resp.status}`}`,
      };
    }

    return {
      success: true,
      status: 200,
      provider: 'telegram',
      messageId: json.result?.message_id,
    };
  } catch (err) {
    return {
      success: false,
      status: 502,
      error:
        err?.name === 'AbortError'
          ? 'Telegram tardó demasiado en responder.'
          : `Error conectando con Telegram: ${err.message}`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function sendCallMeBotWhatsApp({ phone, apiKey, text }) {
  const cleanPhone = String(phone || '').replace(/[\s()-]/g, '').trim();
  const cleanKey = String(apiKey || '').trim();

  if (!cleanPhone || !cleanKey) {
    return {
      success: false,
      status: 400,
      error: 'Faltan variables CALLMEBOT_PHONE o CALLMEBOT_APIKEY.',
    };
  }

  const endpoint = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(
    cleanPhone
  )}&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(cleanKey)}`;

  const resp = await fetch(endpoint, { method: 'GET' });
  const bodyText = await resp.text();
  if (!resp.ok) {
    return { success: false, status: resp.status, error: `CallMeBot HTTP ${resp.status}` };
  }
  return { success: true, status: 200, provider: 'callmebot', providerResponse: bodyText.slice(0, 120) };
}

/**
 * Envía la alerta por el canal configurado (Telegram prioritario, CallMeBot fallback).
 */
export async function sendAuctionNotification({
  env = process.env,
  subasta,
  minutosRestantes,
  plantilla = null,
  customText = null,
}) {
  const tgToken = (env.TELEGRAM_BOT_TOKEN || '').trim();
  const tgChatId = (env.TELEGRAM_CHAT_ID || '').trim();

  if (tgToken && tgChatId) {
    const htmlText = customText
      ? escapeHtml(customText)
      : buildAuctionTelegramHtml(subasta, minutosRestantes, plantilla);
    return sendTelegramAlert({
      botToken: tgToken,
      chatId: tgChatId,
      htmlText,
      url: subasta?.url || null,
    });
  }

  const waPhone = (env.CALLMEBOT_PHONE || '').trim();
  const waKey = (env.CALLMEBOT_APIKEY || '').trim();
  if (waPhone && waKey) {
    const text = customText || buildAuctionAlertMessage(subasta, minutosRestantes);
    return sendCallMeBotWhatsApp({ phone: waPhone, apiKey: waKey, text });
  }

  return {
    success: false,
    status: 400,
    error:
      'No hay canal de alertas configurado. Agrega TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID en .env / Vercel.',
  };
}
