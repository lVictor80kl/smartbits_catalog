// smartbits-admin/api/ebay/test-telegram.js
// Envía una alerta de prueba al grupo de Telegram de Logística usando la plantilla en edición

import { authorizeAdminOrCron } from './_firestoreRest.js';
import {
  buildDisponibleAgenciaTelegramPayload,
  buildNuevoTrackingTelegramPayload,
  sendLogisticsTelegramMessage,
} from './_notificationsHook.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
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

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const tipo = body.tipo === 'nuevo_tracking_sin_prealertar' ? 'nuevo_tracking_sin_prealertar' : 'disponible_agencia';
    const courier = body.courier === 'liberty' ? 'liberty' : 'zoom';
    const plantilla = typeof body.plantilla === 'string' && body.plantilla.trim() ? body.plantilla : null;

    let built;
    if (tipo === 'nuevo_tracking_sin_prealertar') {
      built = buildNuevoTrackingTelegramPayload(
        {
          tipo: 'nuevo_tracking_sin_prealertar',
          trackingUsa: '1Z999AA10123456784',
          courierUsa: 'ups',
          orderId: '11-22334-55667',
          titulo: 'Lenovo ThinkPad T14 Gen 2 i5 16GB (Prueba)',
          ebayUrl: 'https://www.ebay.com/itm/123456789012',
          cuentaEbay: 'Socio',
        },
        process.env,
        plantilla
      );
    } else {
      built = buildDisponibleAgenciaTelegramPayload(
        {
          tipo: 'disponible_agencia',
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
              cuentaEbay: 'Socio',
            },
          ],
        },
        process.env,
        plantilla
      );
    }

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
  } catch (err) {
    console.error('[ebay/test-telegram] Error:', err);
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
}
