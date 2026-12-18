// smartbits-admin/api/ebay/telegram-config.js
// Lee y guarda la configuración y plantillas de alertas Telegram de Logística en config_integraciones/ebay_sync

import { authorizeAdminOrCron } from './_firestoreRest.js';
import { loadEbayConfig, saveEbayConfig } from './_ebayOAuth.js';
import { DEFAULT_TELEGRAM_LOGISTICA_CONFIG } from './_notificationsHook.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const auth = await authorizeAdminOrCron(req, process.env, { allowCron: false });
    if (!auth.authorized) {
      return res.status(401).json({
        success: false,
        error: 'Sesión de administrador requerida.',
      });
    }

    const config = await loadEbayConfig(process.env);
    const current = {
      ...DEFAULT_TELEGRAM_LOGISTICA_CONFIG,
      ...(config.telegramConfig || {}),
    };

    if (req.method === 'PUT' || req.method === 'POST') {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const updated = {
        enabledDisponible:
          body.enabledDisponible !== undefined ? Boolean(body.enabledDisponible) : current.enabledDisponible,
        enabledNuevoTracking:
          body.enabledNuevoTracking !== undefined ? Boolean(body.enabledNuevoTracking) : current.enabledNuevoTracking,
        plantillaDisponible:
          typeof body.plantillaDisponible === 'string' && body.plantillaDisponible.trim()
            ? body.plantillaDisponible
            : DEFAULT_TELEGRAM_LOGISTICA_CONFIG.plantillaDisponible,
        plantillaNuevoTracking:
          typeof body.plantillaNuevoTracking === 'string' && body.plantillaNuevoTracking.trim()
            ? body.plantillaNuevoTracking
            : DEFAULT_TELEGRAM_LOGISTICA_CONFIG.plantillaNuevoTracking,
      };

      config.telegramConfig = updated;
      await saveEbayConfig(config, process.env);

      return res.status(200).json({
        success: true,
        telegramConfig: updated,
      });
    }

    return res.status(200).json({
      success: true,
      telegramConfig: current,
      botConfigured: Boolean(
        (process.env.TELEGRAM_LOGISTICA_BOT_TOKEN || '').trim() &&
          (process.env.TELEGRAM_LOGISTICA_CHAT_ID || '').trim()
      ),
    });
  } catch (err) {
    console.error('[ebay/telegram-config] Error:', err);
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
}
