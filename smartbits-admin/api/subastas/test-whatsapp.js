// smartbits-admin/api/subastas/test-whatsapp.js
// Envía una alerta de prueba al grupo de Telegram de Smartbits (o CallMeBot si se configura)

import { sendAuctionNotification } from './_whatsapp.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Usa método POST' });
  }

  let body = {};
  if (req.body) {
    if (typeof req.body === 'object') body = req.body;
    else if (typeof req.body === 'string') {
      try {
        body = JSON.parse(req.body);
      } catch {
        body = {};
      }
    }
  }

  const result = await sendAuctionNotification({
    env: process.env,
    subasta: body.subasta || {
      titulo: 'Laptop Dell Latitude 5420 i5 (Prueba)',
      url: 'https://www.ebay.com/itm/123456789012',
      precioVenta: 280,
      envioUsa: 15,
      envioVzla: 25,
      extras: 15,
      ganancia: 60,
      estado: 'pendiente',
      notas: 'Alerta de prueba desde Smartbits Admin',
    },
    minutosRestantes: body.minutos || 10,
    plantilla: body.plantilla || null,
  });

  return res.status(result.status || (result.success ? 200 : 400)).json(result);
}
