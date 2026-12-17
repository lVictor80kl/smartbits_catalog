// smartbits-admin/api/ebay/oauth/accounts.js
// Lista cuentas de eBay conectadas (sin exponer tokens) o desconecta una cuenta

import { authorizeAdminOrCron } from '../_firestoreRest.js';
import { loadEbayConfig, sanitizeAccountsForUi, removeEbayAccount } from '../_ebayOAuth.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, DELETE, OPTIONS');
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

    if (req.method === 'DELETE') {
      const username = req.query?.username || req.body?.username || '';
      const result = await removeEbayAccount(username, process.env);
      return res.status(200).json({ success: true, ...result });
    }

    const config = await loadEbayConfig(process.env);
    return res.status(200).json({
      success: true,
      ...sanitizeAccountsForUi(config),
    });
  } catch (err) {
    console.error('[ebay/oauth/accounts] Error:', err);
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
}
