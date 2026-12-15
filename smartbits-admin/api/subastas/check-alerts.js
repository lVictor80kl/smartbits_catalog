// smartbits-admin/api/subastas/check-alerts.js
// Endpoint serverless disparado cada 2-5 min por cron-job.org (protegido con CRON_SECRET)

import { runSubastasAlertsCheck } from './_alertsEngine.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-cron-secret');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const expectedSecret = (process.env.CRON_SECRET || '').trim();
  if (expectedSecret) {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const providedSecret =
      req.headers['x-cron-secret'] || bearer || req.query?.secret || '';

    if (providedSecret !== expectedSecret) {
      return res.status(401).json({
        success: false,
        error: 'No autorizado (CRON_SECRET inválido).',
      });
    }
  }

  try {
    const summary = await runSubastasAlertsCheck(process.env);
    return res.status(200).json({
      success: true,
      timestamp: new Date().toISOString(),
      ...summary,
    });
  } catch (err) {
    console.error('[check-alerts] Error:', err);
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
}
