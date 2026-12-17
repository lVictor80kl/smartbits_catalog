// smartbits-admin/api/ebay/sync-all.js
// Endpoint serverless disparado cada 2h por cron-job.org (x-cron-secret) o manualmente desde ComprasEbay (Firebase ID Token)

import { authorizeAdminOrCron } from './_firestoreRest.js';
import { runUnifiedSync } from './_syncEngine.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-cron-secret');

  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const auth = await authorizeAdminOrCron(req, process.env, { allowCron: true });
    if (!auth.authorized) {
      return res.status(401).json({
        success: false,
        error: 'No autorizado (CRON_SECRET o sesión admin requerida).',
      });
    }

    const mode = String(req.query?.mode || req.body?.mode || 'all').toLowerCase();
    const days = Number(req.query?.days || req.body?.days || 30);
    const forceFull =
      String(req.query?.force || req.body?.force || '') === '1' ||
      String(req.query?.force || req.body?.force || '').toLowerCase() === 'true';

    const summary = await runUnifiedSync({
      env: process.env,
      mode,
      days,
      forceFull,
    });

    return res.status(200).json({
      success: true,
      actor: auth.actor,
      timestamp: new Date().toISOString(),
      ...summary,
    });
  } catch (err) {
    console.error('[ebay/sync-all] Error:', err);
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
}
