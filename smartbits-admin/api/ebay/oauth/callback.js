// smartbits-admin/api/ebay/oauth/callback.js
// Recibe el authorization code de eBay, guarda el refresh_token cifrado en Firestore y redirige al panel Admin

import { parseAndVerifyOAuthState, exchangeCodeAndSaveAccount } from '../_ebayOAuth.js';

export default async function handler(req, res) {
  const code = req.query?.code;
  const state = req.query?.state;
  const ebayError = req.query?.error || req.query?.error_description;

  if (ebayError) {
    res.writeHead(302, {
      Location: `/admin/compras-ebay?ebay_oauth=error&msg=${encodeURIComponent(String(ebayError))}`,
    });
    return res.end();
  }

  if (!code || !state) {
    res.writeHead(302, {
      Location: `/admin/compras-ebay?ebay_oauth=error&msg=${encodeURIComponent('Faltan parámetros code o state de eBay')}`,
    });
    return res.end();
  }

  try {
    const parsedState = parseAndVerifyOAuthState(String(state), process.env);
    if (!parsedState) {
      res.writeHead(302, {
        Location: `/admin/compras-ebay?ebay_oauth=error&msg=${encodeURIComponent('Estado OAuth inválido o expirado. Intenta nuevamente.')}`,
      });
      return res.end();
    }

    const saved = await exchangeCodeAndSaveAccount({
      code: String(code),
      label: parsedState.label || 'Principal',
      env: process.env,
    });

    res.writeHead(302, {
      Location: `/admin/compras-ebay?ebay_oauth=ok&account=${encodeURIComponent(saved.username)}&label=${encodeURIComponent(saved.label)}`,
    });
    return res.end();
  } catch (err) {
    console.error('[ebay/oauth/callback] Error:', err);
    res.writeHead(302, {
      Location: `/admin/compras-ebay?ebay_oauth=error&msg=${encodeURIComponent(err.message || 'Error conectando cuenta eBay')}`,
    });
    return res.end();
  }
}
