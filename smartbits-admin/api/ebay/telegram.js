// smartbits-admin/api/ebay/telegram.js
// Endpoint unificado para configuración de plantillas Telegram (GET/PUT) y envío de alerta de prueba (POST)

import { authorizeAdminOrCron } from './_firestoreRest.js';
import { loadEbayConfig, saveEbayConfig } from './_ebayOAuth.js';
import {
  DEFAULT_TELEGRAM_LOGISTICA_CONFIG,
  buildDisponibleAgenciaTelegramPayload,
  buildNuevoTrackingTelegramPayload,
  sendLogisticsTelegramMessage,
} from './_notificationsHook.js';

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

    // POST -> Enviar alerta de prueba
    if (req.method === 'POST') {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const tipo = body.tipo === 'nuevo_tracking_sin_prealertar' ? 'nuevo_tracking_sin_prealertar' : 'disponible_agencia';
      const courier = body.courier === 'liberty' ? 'liberty' : 'zoom';
      const plantilla = typeof body.plantilla === 'string' && body.plantilla.trim() ? body.plantilla : null;

      const built =
        tipo === 'nuevo_tracking_sin_prealertar'
          ? buildNuevoTrackingTelegramPayload(
              {
                tipo,
                trackingUsa: '1Z999AA10123456784',
                courierUsa: 'ups',
                orderId: '11-22334-55667',
                titulo: 'Lenovo ThinkPad T14 Gen 2 i5 16GB (Prueba)',
                ebayUrl: 'https://www.ebay.com/itm/123456789012',
                cuentaEbay: 'Ysmael',
              },
              process.env,
              plantilla
            )
          : buildDisponibleAgenciaTelegramPayload(
              {
                tipo,
                courier,
                trackingVzla: courier === 'zoom' ? '1319998887' : 'WR01-502771879',
                trackingUsa: '1Z999AA10123456784',
                sucursal: courier === 'zoom' ? 'Oficina Zoom Destino' : 'Sucursal Liberty Express',
                costoBcvUsd: courier === 'zoom' ? 28.5 : null,
                pagoCompleto: false,
                items: [
                  {
                    nombre: 'Dell Latitude 5420 i5 16GB (Prueba)',
                    nombreInventario: 'Dell Latitude 5420 (Prueba)',
                    inventarioId: 'ejemplo_laptop_id',
                    tipoInventario: 'laptop',
                    ebayUrl: 'https://www.ebay.com/itm/123456789012',
                    orderId: '11-22334-55667',
                    cuentaEbay: 'Ysmael',
                  },
                ],
              },
              process.env,
              plantilla
            );

      const result = await sendLogisticsTelegramMessage({
        botToken: process.env.TELEGRAM_LOGISTICA_BOT_TOKEN,
        chatId: process.env.TELEGRAM_LOGISTICA_CHAT_ID,
        htmlText: built.htmlText,
        replyMarkup: built.replyMarkup,
      });

      if (!result.success) {
        return res.status(result.status || 400).json({
          success: false,
          error: result.error || 'No se pudo enviar el mensaje de prueba a Telegram.',
        });
      }

      return res.status(200).json({
        success: true,
        messageId: result.messageId,
      });
    }

    // GET / PUT -> Leer o guardar configuración de plantillas
    const config = await loadEbayConfig(process.env);
    const current = {
      ...DEFAULT_TELEGRAM_LOGISTICA_CONFIG,
      ...(config.telegramConfig || {}),
    };

    if (req.method === 'PUT') {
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
    console.error('[ebay/telegram] Error:', err);
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
}
