// smartbits-admin/api/ebay/oauth/start.js
// Genera la URL de autorización OAuth 3-legged de eBay para conectar una cuenta (personal o socio)

import { authorizeAdminOrCron } from '../_firestoreRest.js';
import { buildEbayAuthorizeUrl } from '../_ebayOAuth.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const auth = await authorizeAdminOrCron(req, process.env, { allowCron: false });
    if (!auth.authorized) {
      return res.status(401).json({
        success: false,
        error: 'Sesión de administrador requerida para conectar cuentas de eBay.',
      });
    }

    const label = req.query?.label || req.body?.label || 'Principal';
    const authUrl = buildEbayAuthorizeUrl({
      label,
      uid: auth.user?.uid || '',
      env: process.env,
    });

    return res.status(200).json({
      success: true,
      authUrl,
    });
  } catch (err) {
    console.error('[ebay/oauth/start] Error:', err);
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
}
