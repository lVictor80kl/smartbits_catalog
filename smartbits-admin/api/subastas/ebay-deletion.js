// smartbits-admin/api/subastas/ebay-deletion.js
// Endpoint oficial de cumplimiento "eBay Marketplace Account Deletion / Closure Notification"
// Responde al challenge_code con SHA-256(challengeCode + verificationToken + endpoint)

import crypto from 'node:crypto';

const DEFAULT_VERIFICATION_TOKEN = 'smartbits_ebay_verify_token_2026_9f4a2c8e1b7d';
const DEFAULT_ENDPOINT_URL = 'https://smartbits-catalog-eiyx.vercel.app/api/subastas/ebay-deletion';

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const challengeCode = String(req.query?.challenge_code || '').trim();
    if (!challengeCode) {
      return res.status(200).json({ status: 'ok', service: 'ebay-account-deletion' });
    }

    const verificationToken = (
      process.env.EBAY_VERIFICATION_TOKEN || DEFAULT_VERIFICATION_TOKEN
    ).trim();

    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const proto = req.headers['x-forwarded-proto'] || 'https';
    const endpointUrl = (
      process.env.EBAY_DELETION_ENDPOINT ||
      (host ? `${proto}://${host}/api/subastas/ebay-deletion` : DEFAULT_ENDPOINT_URL)
    ).trim();

    const hash = crypto
      .createHash('sha256')
      .update(challengeCode)
      .update(verificationToken)
      .update(endpointUrl)
      .digest('hex');

    res.setHeader('Content-Type', 'application/json');
    return res.status(200).json({ challengeResponse: hash });
  }

  if (req.method === 'POST') {
    // No almacenamos datos personales de usuarios de eBay; confirmamos recepción con 200 OK
    return res.status(200).json({ status: 'acknowledged' });
  }

  return res.status(405).json({ error: 'Method Not Allowed' });
}
