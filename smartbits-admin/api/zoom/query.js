// smartbits-admin/api/zoom/query.js
// Vercel Serverless Function para consultar la API JSON oficial de Casilleros Zoom sin bloqueos de CORS

import { queryZoomOfficialApi } from './_zoomApi.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  let guide = req.query.guide || req.query.nroGuia || req.query['nro-guia'] || '';
  if (!guide && req.method === 'POST' && req.body) {
    if (typeof req.body === 'object') {
      guide = req.body.guide || req.body.nroGuia || req.body['nro-guia'] || '';
    }
  }

  const cleanGuide = String(guide).trim().replace(/\s+/g, '').toUpperCase();
  if (!cleanGuide) {
    return res.status(400).json({ success: false, error: 'Guía o tracking vacío' });
  }

  try {
    const result = await queryZoomOfficialApi(cleanGuide);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(502).json({ success: false, error: err.message });
  }
}
