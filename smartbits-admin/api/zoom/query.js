// smartbits-admin/api/zoom/query.js
// Vercel Serverless Function para consultar la API JSON oficial de Casilleros Zoom
// Soporta ?view=1 para renderizar la vista HTML directa de rastreo en 1 clic

import { queryZoomOfficialApi } from './_zoomApi.js';

function escapeHtml(str = '') {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderZoomTrackingHtml(guide, data) {
  const safeGuide = escapeHtml(data?.guide || guide || '');
  const found = Boolean(data && data.success && data.found);
  const historial = Array.isArray(data?.historial) ? data.historial : [];
  const estado = data?.estatusOficial || historial[0]?.titulo || (found ? 'Registrado en Zoom' : 'Guía no encontrada');
  const costo = Number(data?.costoBcvUsd || 0);
  const pagoCompleto = Boolean(data?.pagoCompleto);
  const referencia = data?.referencia || '';
  const fechaEstado = data?.fechaEstado || historial[0]?.fecha || '';

  const timelineHtml = historial.length > 0
    ? historial
        .map(
          (ev, idx) => `
      <li class="event ${idx === 0 ? 'latest' : ''}">
        <div class="dot"></div>
        <div class="ev-body">
          <div class="ev-title">${escapeHtml(ev.titulo)}</div>
          <div class="ev-meta">
            <span>${escapeHtml(ev.fecha || '')}</span>
            ${ev.detalle ? `<span>• ${escapeHtml(ev.detalle)}</span>` : ''}
          </div>
        </div>
      </li>`
        )
        .join('')
    : `<p class="empty">Sin movimientos registrados todavía en la API de Zoom para esta guía.</p>`;

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Rastreo Zoom ${safeGuide} — Smartbits</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0; padding: 20px 14px 40px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #0b1120; color: #e2e8f0;
      display: flex; justify-content: center;
    }
    .card {
      width: 100%; max-width: 560px;
      background: #111827; border: 1px solid #1f2937;
      border-radius: 18px; padding: 20px;
      box-shadow: 0 20px 45px rgba(0,0,0,0.45);
    }
    .top { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
    .brand { font-size: 11px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: #60a5fa; }
    .guide-row { display: flex; align-items: center; gap: 8px; margin-top: 8px; flex-wrap: wrap; }
    .guide { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 20px; font-weight: 800; color: #fff; }
    .btn {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 7px 12px; border-radius: 10px; font-size: 12px; font-weight: 700;
      text-decoration: none; border: 1px solid #334155; background: #1e293b; color: #f8fafc;
      cursor: pointer;
    }
    .btn:hover { background: #334155; }
    .btn-primary { background: #2563eb; border-color: #2563eb; color: #fff; }
    .btn-primary:hover { background: #1d4ed8; }
    .status-box {
      margin-top: 16px; padding: 14px; border-radius: 14px;
      background: ${found ? 'rgba(16,185,129,0.1)' : 'rgba(244,63,94,0.12)'};
      border: 1px solid ${found ? 'rgba(16,185,129,0.35)' : 'rgba(244,63,94,0.35)'};
    }
    .status-label { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: #94a3b8; font-weight: 700; }
    .status-val { font-size: 17px; font-weight: 800; color: #fff; margin-top: 4px; }
    .status-date { font-size: 12px; color: #94a3b8; margin-top: 4px; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-top: 14px; }
    .kpi { padding: 12px; border-radius: 12px; background: #0f172a; border: 1px solid #1e293b; }
    .kpi-lbl { font-size: 11px; color: #94a3b8; font-weight: 600; }
    .kpi-val { font-size: 16px; font-weight: 800; margin-top: 4px; color: #fff; font-family: ui-monospace, monospace; }
    .badge-paid { display: inline-block; margin-top: 4px; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; background: rgba(16,185,129,0.18); color: #34d399; }
    .badge-unpaid { display: inline-block; margin-top: 4px; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; background: rgba(245,158,11,0.18); color: #fbbf24; }
    .section-title { margin: 20px 0 10px; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; color: #94a3b8; }
    .timeline { list-style: none; padding: 0; margin: 0; border-left: 2px solid #1e293b; margin-left: 6px; }
    .event { position: relative; padding: 0 0 14px 18px; }
    .event:last-child { padding-bottom: 0; }
    .dot { position: absolute; left: -6px; top: 4px; width: 10px; height: 10px; border-radius: 50%; background: #475569; }
    .event.latest .dot { background: #38bdf8; box-shadow: 0 0 0 4px rgba(56,189,248,0.2); }
    .ev-title { font-size: 13px; font-weight: 700; color: #f1f5f9; }
    .ev-meta { font-size: 11px; color: #94a3b8; margin-top: 2px; display: flex; gap: 6px; flex-wrap: wrap; }
    .empty { font-size: 13px; color: #94a3b8; }
    .actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 18px; padding-top: 14px; border-top: 1px solid #1f2937; }
  </style>
</head>
<body>
  <div class="card">
    <div class="top">
      <span class="brand">⚡ Casilleros Zoom • Rastreo en vivo</span>
      <button class="btn" onclick="location.reload()">↻ Actualizar</button>
    </div>

    <div class="guide-row">
      <span class="guide" id="guideNum">${safeGuide}</span>
      <button class="btn" onclick="navigator.clipboard.writeText('${safeGuide}'); this.textContent='✓ Copiada';">📋 Copiar guía</button>
    </div>

    <div class="status-box">
      <div class="status-label">Estado actual</div>
      <div class="status-val">${escapeHtml(estado)}</div>
      ${fechaEstado ? `<div class="status-date">Actualizado: ${escapeHtml(fechaEstado)}</div>` : ''}
    </div>

    <div class="kpis">
      <div class="kpi">
        <div class="kpi-lbl">Costo envío Zoom (BCV)</div>
        <div class="kpi-val">${costo > 0 ? `$${costo.toFixed(2)} USD` : 'No disponible'}</div>
        ${costo > 0 ? `<span class="${pagoCompleto ? 'badge-paid' : 'badge-unpaid'}">${pagoCompleto ? '✓ Pagado' : '⏳ Pendiente de pago'}</span>` : ''}
      </div>
      ${referencia ? `
      <div class="kpi">
        <div class="kpi-lbl">Referencia / Tracking USA</div>
        <div class="kpi-val" style="font-size:13px; word-break:break-all;">${escapeHtml(referencia)}</div>
      </div>` : ''}
    </div>

    <div class="section-title">Historial de movimientos (${historial.length})</div>
    <ul class="timeline">${timelineHtml}</ul>

    <div class="actions">
      <a class="btn btn-primary" href="https://casilleros.zoom.red/portal/getTracking" target="_blank" rel="noopener">Abrir Portal Casilleros Zoom ↗</a>
      <a class="btn" href="/admin/compras-ebay">Volver a Compras eBay</a>
    </div>
  </div>
</body>
</html>`;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  let guide = req.query.guide || req.query.guia || req.query.nroGuia || req.query['nro-guia'] || '';
  if (!guide && req.method === 'POST' && req.body) {
    if (typeof req.body === 'object') {
      guide = req.body.guide || req.body.guia || req.body.nroGuia || req.body['nro-guia'] || '';
    }
  }

  const isHtmlView = String(req.query.view || '') === '1' || String(req.query.format || '').toLowerCase() === 'html';
  const cleanGuide = String(guide).trim().replace(/\s+/g, '').toUpperCase();
  if (!cleanGuide) {
    if (isHtmlView) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end('<h1>Falta el parámetro ?guide=</h1>');
    }
    return res.status(400).json({ success: false, error: 'Guía o tracking vacío' });
  }

  try {
    const result = await queryZoomOfficialApi(cleanGuide);
    if (isHtmlView) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      return res.end(renderZoomTrackingHtml(cleanGuide, result));
    }
    return res.status(200).json(result);
  } catch (err) {
    if (isHtmlView) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(renderZoomTrackingHtml(cleanGuide, { success: false, found: false, error: err.message }));
    }
    return res.status(502).json({ success: false, error: err.message });
  }
}
