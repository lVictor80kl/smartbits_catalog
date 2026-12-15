// smartbits-admin/api/subastas/parse-ebay.js
// Vercel Serverless Function para extraer título, foto, precio actual y fecha de cierre de eBay

import { parseEbayAuctionUrl } from './_ebayParser.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  let url = req.query?.url || '';
  if (!url && req.method === 'POST' && req.body) {
    if (typeof req.body === 'object') {
      url = req.body.url || '';
    } else if (typeof req.body === 'string') {
      try {
        url = JSON.parse(req.body).url || '';
      } catch {
        url = '';
      }
    }
  }

  const result = await parseEbayAuctionUrl(url);
  return res.status(result.status || (result.success ? 200 : 400)).json(result);
}
