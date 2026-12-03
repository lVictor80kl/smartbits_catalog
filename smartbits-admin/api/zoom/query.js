// smartbits-admin/api/zoom/query.js
// Vercel Serverless Function para consultar Casilleros Zoom sin bloqueos de CORS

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

  const fetchHeaders = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'es-VE,es;q=0.9,en;q=0.8',
    'Referer': 'https://casilleros.zoom.red/tracking-de-envios-personas/'
  };

  try {
    const targetUrl = `https://casilleros.zoom.red/tracking-de-envios-personas/?nro-guia=${encodeURIComponent(cleanGuide)}&tipo-consulta=1`;
    const zoomResp = await fetch(targetUrl, {
      method: 'GET',
      headers: fetchHeaders,
      redirect: 'follow'
    });

    if (!zoomResp.ok) {
      return res.status(zoomResp.status).json({
        success: false,
        error: `Error HTTP ${zoomResp.status} al consultar Casilleros Zoom`
      });
    }

    const html = await zoomResp.text();
    return res.status(200).json({
      success: true,
      status: zoomResp.status,
      html,
      guide: cleanGuide
    });
  } catch (err) {
    return res.status(502).json({ success: false, error: err.message });
  }
}
