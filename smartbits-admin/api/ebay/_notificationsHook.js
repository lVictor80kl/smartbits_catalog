// smartbits-admin/api/ebay/_notificationsHook.js
// Notificador de eventos logísticos vía Telegram Bot API con plantillas personalizables
// Usa variables independientes: TELEGRAM_LOGISTICA_BOT_TOKEN y TELEGRAM_LOGISTICA_CHAT_ID

const DEFAULT_ADMIN_BASE_URL = 'https://smartbits-catalog-eiyx.vercel.app';

export const DEFAULT_PLANTILLA_DISPONIBLE = `📍 *DISPONIBLE PARA RETIRO — {courier}*

📦 *Guía:* \`{guia}\`
{agencia}
{costo_bcv}

💻 *Laptop:* {laptop}
{cuenta_ebay}
{orden}`;

export const DEFAULT_PLANTILLA_NUEVO_TRACKING = `📦 *NUEVO TRACKING USA — POR PREALERTAR*

💻 *Equipo:* {laptop}
🚚 *Courier USA:* {courier_usa}
🔖 *Tracking USA:* \`{tracking_usa}\`
{orden}
{cuenta_ebay}`;

export const DEFAULT_TELEGRAM_LOGISTICA_CONFIG = {
  enabledDisponible: true,
  enabledNuevoTracking: true,
  plantillaDisponible: DEFAULT_PLANTILLA_DISPONIBLE,
  plantillaNuevoTracking: DEFAULT_PLANTILLA_NUEVO_TRACKING,
};

function escapeHtml(str = '') {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderTemplateToTelegramHtml(template, replacements) {
  let rendered = String(template || '');
  for (const [token, value] of Object.entries(replacements)) {
    rendered = rendered.split(token).join(value ?? '');
  }
  // Limpiar líneas vacías consecutivas producidas por variables opcionales vacías
  rendered = rendered
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  let html = escapeHtml(rendered);
  html = html.replace(/\*([^*\n]+)\*/g, '<b>$1</b>');
  html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  return html;
}

function getAdminBaseUrl(env = process.env) {
  const raw = (env.ADMIN_BASE_URL || env.VERCEL_PROJECT_PRODUCTION_URL || '').trim();
  if (!raw) return DEFAULT_ADMIN_BASE_URL;
  return raw.startsWith('http') ? raw.replace(/\/+$/, '') : `https://${raw.replace(/\/+$/, '')}`;
}

export function buildInventoryAdminUrl(item = {}, env = process.env) {
  const base = getAdminBaseUrl(env);
  if (item?.inventarioId) {
    if (item.tipoInventario === 'componente') {
      return `${base}/admin/components?highlight=${encodeURIComponent(item.inventarioId)}`;
    }
    return `${base}/admin?highlight=${encodeURIComponent(item.inventarioId)}`;
  }
  return `${base}/admin/compras-ebay`;
}

function buildCourierTrackingUrl(courier, trackingVzla, customZoomUrl = '', env = process.env) {
  const clean = String(trackingVzla || '').trim();
  if (courier === 'liberty' && clean) {
    return `https://iqpack.libertyexpress.com/Tracking?nGuia=${encodeURIComponent(clean)}`;
  }
  if (courier === 'zoom') {
    if (customZoomUrl && customZoomUrl.startsWith('https://')) return customZoomUrl;
    if (clean) {
      return `${getAdminBaseUrl(env)}/api/zoom/query?guide=${encodeURIComponent(clean)}&view=1`;
    }
    return 'https://casilleros.zoom.red/portal/getTracking';
  }
  return null;
}

/**
 * Construye el mensaje HTML y botones inline para una alerta "Disponible para retiro".
 */
export function buildDisponibleAgenciaTelegramPayload(ev, env = process.env, customTemplate = null) {
  const isZoom = ev.courier === 'zoom';
  const courierLabel = isZoom ? '⚡ CASILLEROS ZOOM' : '🗽 LIBERTY EXPRESS';
  const guia = ev.trackingVzla || ev.trackingUsa || 'S/N';
  const items = Array.isArray(ev.items) && ev.items.length > 0 ? ev.items : [];
  const primaryItem = items[0] || {};

  const laptopText =
    items.length <= 1
      ? primaryItem.nombreInventario || primaryItem.nombre || 'Laptop Smartbits'
      : items
          .map((it) => `• ${it.nombreInventario || it.nombre || 'Artículo'}${it.cuentaEbay ? ` (${it.cuentaEbay})` : ''}`)
          .join('\n');

  const agenciaLine = ev.sucursal ? `🏢 *Agencia:* ${ev.sucursal}` : '';
  const costoBcvLine =
    isZoom && Number(ev.costoBcvUsd) > 0
      ? `💵 *Costo BCV:* $${Number(ev.costoBcvUsd).toFixed(2)} (${ev.pagoCompleto ? '✅ Pagado' : '⏳ Pendiente'})`
      : '';
  const cuentaLine = primaryItem.cuentaEbay ? `👤 *Cuenta eBay:* ${primaryItem.cuentaEbay}` : '';
  const ordenLine = primaryItem.orderId ? `🧾 *Orden:* \`${primaryItem.orderId}\`` : '';

  const invUrl = buildInventoryAdminUrl(primaryItem, env);
  const ebayUrl = primaryItem.ebayUrl || '';
  const trackUrl = buildCourierTrackingUrl(ev.courier, ev.trackingVzla, ev.zoomTrackingUrl, env);

  const template =
    typeof customTemplate === 'string' && customTemplate.trim()
      ? customTemplate
      : DEFAULT_PLANTILLA_DISPONIBLE;

  const htmlText = renderTemplateToTelegramHtml(template, {
    '{courier}': courierLabel,
    '{guia}': guia,
    '{agencia}': agenciaLine,
    '{costo_bcv}': costoBcvLine,
    '{laptop}': laptopText,
    '{cuenta_ebay}': cuentaLine,
    '{orden}': ordenLine,
    '{link_inventario}': invUrl,
    '{link_ebay}': ebayUrl,
    '{link_rastreo}': trackUrl || '',
  });

  const row1 = [
    {
      text: primaryItem.inventarioId ? '💻 Ver en Inventario' : '📋 Ver en Compras eBay',
      url: invUrl,
    },
  ];
  if (ebayUrl && ebayUrl.startsWith('http')) {
    row1.push({ text: '🛒 Ver en eBay', url: ebayUrl });
  }

  const inlineKeyboard = [row1];
  if (trackUrl) {
    inlineKeyboard.push([{ text: `🔎 Rastrear en ${isZoom ? 'Zoom' : 'Liberty'}`, url: trackUrl }]);
  }

  return {
    htmlText,
    replyMarkup: { inline_keyboard: inlineKeyboard },
  };
}

/**
 * Construye el mensaje HTML y botones inline para una alerta "Nuevo Tracking USA sin prealertar".
 */
export function buildNuevoTrackingTelegramPayload(ev, env = process.env, customTemplate = null) {
  const courierUsa = String(ev.courierUsa || 'USA').toUpperCase();
  const base = getAdminBaseUrl(env);
  const comprasUrl = `${base}/admin/compras-ebay`;
  const ebayUrl = ev.ebayUrl || '';

  const template =
    typeof customTemplate === 'string' && customTemplate.trim()
      ? customTemplate
      : DEFAULT_PLANTILLA_NUEVO_TRACKING;

  const htmlText = renderTemplateToTelegramHtml(template, {
    '{laptop}': ev.titulo || 'Compra eBay',
    '{courier_usa}': courierUsa,
    '{tracking_usa}': ev.trackingUsa || '',
    '{orden}': ev.orderId ? `🧾 *Orden:* \`${ev.orderId}\`` : '',
    '{cuenta_ebay}': ev.cuentaEbay ? `👤 *Cuenta eBay:* ${ev.cuentaEbay}` : '',
    '{link_compras}': comprasUrl,
    '{link_ebay}': ebayUrl,
  });

  const row1 = [{ text: '📋 Abrir Compras eBay', url: comprasUrl }];
  if (ebayUrl && ebayUrl.startsWith('http')) {
    row1.push({ text: '🛒 Ver en eBay', url: ebayUrl });
  }

  return {
    htmlText,
    replyMarkup: { inline_keyboard: [row1] },
  };
}

export async function sendLogisticsTelegramMessage({
  botToken,
  chatId,
  htmlText,
  replyMarkup = null,
}) {
  const token = String(botToken || '').trim();
  const targetChatId = String(chatId || '').trim();

  if (!token || !targetChatId) {
    return {
      success: false,
      skipped: true,
      error: 'Faltan TELEGRAM_LOGISTICA_BOT_TOKEN o TELEGRAM_LOGISTICA_CHAT_ID en variables de entorno.',
    };
  }

  const payload = {
    chat_id: targetChatId,
    text: htmlText,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  };
  if (replyMarkup) {
    payload.reply_markup = replyMarkup;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.ok) {
      return {
        success: false,
        status: resp.status,
        error: data.description || `Telegram HTTP ${resp.status}`,
      };
    }
    return {
      success: true,
      messageId: data.result?.message_id || null,
    };
  } catch (err) {
    return {
      success: false,
      error: err.message,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Envía los eventos logísticos detectados en el cron al grupo de Telegram de Logística,
 * respetando la configuración y plantillas guardadas en Firestore.
 */
export async function dispatchLogisticsEvents(eventos = [], env = process.env, telegramConfig = null) {
  if (!Array.isArray(eventos) || eventos.length === 0) {
    return { dispatched: 0, failed: 0, skipped: 0, errors: [] };
  }

  const botToken = (env.TELEGRAM_LOGISTICA_BOT_TOKEN || '').trim();
  const chatId = (env.TELEGRAM_LOGISTICA_CHAT_ID || '').trim();

  if (!botToken || !chatId) {
    return {
      dispatched: 0,
      failed: 0,
      skipped: eventos.length,
      reason: 'telegram_logistica_not_configured',
      errors: [],
    };
  }

  const cfg = {
    ...DEFAULT_TELEGRAM_LOGISTICA_CONFIG,
    ...(telegramConfig && typeof telegramConfig === 'object' ? telegramConfig : {}),
  };

  let dispatched = 0;
  let failed = 0;
  let skipped = 0;
  const errors = [];

  for (const ev of eventos) {
    let built = null;
    if (ev.tipo === 'disponible_agencia') {
      if (cfg.enabledDisponible === false) {
        skipped++;
        continue;
      }
      built = buildDisponibleAgenciaTelegramPayload(ev, env, cfg.plantillaDisponible);
    } else if (ev.tipo === 'nuevo_tracking_sin_prealertar') {
      if (cfg.enabledNuevoTracking === false) {
        skipped++;
        continue;
      }
      built = buildNuevoTrackingTelegramPayload(ev, env, cfg.plantillaNuevoTracking);
    }

    if (!built) continue;

    const res = await sendLogisticsTelegramMessage({
      botToken,
      chatId,
      htmlText: built.htmlText,
      replyMarkup: built.replyMarkup,
    });

    if (res.success) {
      dispatched++;
    } else {
      failed++;
      errors.push({ tipo: ev.tipo, trackingId: ev.trackingId || null, error: res.error });
    }
  }

  return { dispatched, failed, skipped, errors };
}
