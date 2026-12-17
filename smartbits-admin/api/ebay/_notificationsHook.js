// smartbits-admin/api/ebay/_notificationsHook.js
// Punto de integración preparado para conectar el Bot de Telegram en Fase 2
// Recibe eventos estructurados del motor de sincronización (eBay + Liberty/Zoom).

/**
 * Eventos soportados:
 * - { tipo: 'disponible_agencia', trackingId, courier, trackingVzla, trackingUsa, sucursal, costoBcvUsd, items: [...] }
 * - { tipo: 'nuevo_tracking_sin_prealertar', trackingId, trackingUsa, courierUsa, orderId, titulo, cuentaEbay }
 *
 * En Fase 1 solo registra y devuelve el conteo de eventos detectados sin disparar mensajes externos.
 * En Fase 2 aquí se conectará el envío por Telegram (sendMessage) leyendo TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID.
 */
export async function dispatchLogisticsEvents(eventos = [], _env = process.env) {
  if (!Array.isArray(eventos) || eventos.length === 0) {
    return { dispatched: 0, queuedForPhase2: 0 };
  }

  for (const ev of eventos) {
    if (ev.tipo === 'disponible_agencia') {
      console.log(
        `[Smartbits Hook] 📍 Disponible en agencia (${ev.courier?.toUpperCase()}): ${ev.trackingVzla || ev.trackingUsa} — ${(ev.items || []).map((i) => i.nombre).join(', ')}`
      );
    } else if (ev.tipo === 'nuevo_tracking_sin_prealertar') {
      console.log(
        `[Smartbits Hook] 📦 Nuevo tracking USA sin prealertar: ${ev.courierUsa?.toUpperCase()} ${ev.trackingUsa} (${ev.titulo})`
      );
    }
  }

  return {
    dispatched: 0,
    queuedForPhase2: eventos.length,
  };
}
