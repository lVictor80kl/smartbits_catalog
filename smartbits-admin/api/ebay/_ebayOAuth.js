// smartbits-admin/api/ebay/_ebayOAuth.js
// Manejo de OAuth 3-legged multi-cuenta de eBay + almacenamiento cifrado en config_integraciones/ebay_sync

import crypto from 'node:crypto';
import {
  getDocument,
  setDocument,
  encryptSecret,
  decryptSecret,
  signOAuthState,
  verifyOAuthState,
  tsNow,
} from './_firestoreRest.js';

export const EBAY_CONFIG_DOC_PATH = 'config_integraciones/ebay_sync';

const EBAY_AUTH_URL = 'https://auth.ebay.com/oauth2/authorize';
const EBAY_TOKEN_URL = 'https://api.ebay.com/identity/v1/oauth2/token';
const EBAY_TRADING_URL = 'https://api.ebay.com/ws/api.dll';
const EBAY_OAUTH_SCOPE = 'https://api.ebay.com/oauth/api_scope';

function getEbayOAuthCredentials(env = process.env) {
  const clientId = (env.EBAY_CLIENT_ID || env.EBAY_APP_ID || env.AppID || '').trim();
  const clientSecret = (env.EBAY_CLIENT_SECRET || env.EBAY_CERT_ID || env.CertID || '').trim();
  const ruName = (env.EBAY_RU_NAME || '').trim();

  if (!clientId || !clientSecret) {
    throw new Error('Faltan EBAY_CLIENT_ID y/o EBAY_CLIENT_SECRET en variables de entorno.');
  }
  if (!ruName) {
    throw new Error('Falta EBAY_RU_NAME (Redirect URI / RuName de eBay Developer) en variables de entorno.');
  }
  return { clientId, clientSecret, ruName };
}

function buildBasicAuthHeader(clientId, clientSecret) {
  return `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`;
}

export function buildEbayAuthorizeUrl({ label = 'Principal', uid = '', env = process.env }) {
  const { clientId, ruName } = getEbayOAuthCredentials(env);
  const cleanLabel = String(label || 'Principal').trim().slice(0, 40) || 'Principal';
  const state = signOAuthState(
    {
      label: cleanLabel,
      uid: String(uid || ''),
      nonce: crypto.randomBytes(8).toString('hex'),
    },
    env
  );

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: ruName,
    response_type: 'code',
    scope: EBAY_OAUTH_SCOPE,
    prompt: 'login', // Permite elegir/cambiar entre cuenta personal y cuenta del socio
    state,
  });

  return `${EBAY_AUTH_URL}?${params.toString()}`;
}

export function parseAndVerifyOAuthState(state, env = process.env) {
  return verifyOAuthState(state, env);
}

async function fetchEbayUserId(accessToken) {
  const xmlBody = `<?xml version="1.0" encoding="utf-8"?>
<GetUserRequest xmlns="urn:ebay:apis:eBLBaseComponents">
  <DetailLevel>ReturnSummary</DetailLevel>
</GetUserRequest>`;

  const resp = await fetch(EBAY_TRADING_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/xml; charset=utf-8',
      'X-EBAY-API-CALL-NAME': 'GetUser',
      'X-EBAY-API-SITEID': '0',
      'X-EBAY-API-COMPATIBILITY-LEVEL': '1271',
      'X-EBAY-API-IAF-TOKEN': accessToken,
    },
    body: xmlBody,
  });

  const text = await resp.text();
  const userIdMatch = text.match(/<UserID>([^<]+)<\/UserID>/i);
  const emailMatch = text.match(/<Email>([^<]+)<\/Email>/i);
  return {
    username: userIdMatch ? userIdMatch[1].trim() : `ebay_${Date.now().toString(36)}`,
    email: emailMatch ? emailMatch[1].trim() : '',
  };
}

export async function loadEbayConfig(env = process.env) {
  const doc = await getDocument(env, EBAY_CONFIG_DOC_PATH);
  if (!doc) {
    return { accounts: {}, lastRunAt: null, lastRunSummary: null, telegramConfig: null };
  }
  return {
    accounts: doc.accounts && typeof doc.accounts === 'object' ? doc.accounts : {},
    lastRunAt: doc.lastRunAt || null,
    lastRunSummary: doc.lastRunSummary || null,
    telegramConfig: doc.telegramConfig && typeof doc.telegramConfig === 'object' ? doc.telegramConfig : null,
  };
}

export async function saveEbayConfig(config, env = process.env) {
  return setDocument(env, EBAY_CONFIG_DOC_PATH, {
    accounts: config.accounts || {},
    lastRunAt: config.lastRunAt || null,
    lastRunSummary: config.lastRunSummary || null,
    telegramConfig: config.telegramConfig || null,
    updatedAt: tsNow(),
  });
}

export async function exchangeCodeAndSaveAccount({ code, label, env = process.env }) {
  const { clientId, clientSecret, ruName } = getEbayOAuthCredentials(env);

  const resp = await fetch(EBAY_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: buildBasicAuthHeader(clientId, clientSecret),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: String(code || '').trim(),
      redirect_uri: ruName,
    }),
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.access_token || !data.refresh_token) {
    throw new Error(
      `eBay OAuth falló (${resp.status}): ${data.error_description || data.error || 'Sin tokens'}`
    );
  }

  const { username, email } = await fetchEbayUserId(data.access_token);
  const nowIso = new Date().toISOString();
  const accessExpiresAt = new Date(Date.now() + (Number(data.expires_in) || 7200) * 1000).toISOString();
  const refreshExpiresAt = new Date(
    Date.now() + (Number(data.refresh_token_expires_in) || 47304000) * 1000
  ).toISOString();

  const config = await loadEbayConfig(env);
  const existing = config.accounts[username] || {};

  config.accounts[username] = {
    username,
    email: email || existing.email || '',
    label: String(label || existing.label || username).trim(),
    enabled: true,
    connectedAt: existing.connectedAt || nowIso,
    reconnectedAt: nowIso,
    accessTokenEnc: encryptSecret(data.access_token, env),
    accessExpiresAt,
    refreshTokenEnc: encryptSecret(data.refresh_token, env),
    refreshExpiresAt,
    lastSyncAt: existing.lastSyncAt || null,
    lastStatus: 'connected',
    lastError: null,
  };

  await saveEbayConfig(config, env);

  return {
    username,
    label: config.accounts[username].label,
    email: config.accounts[username].email,
    refreshExpiresAt,
  };
}

export async function getValidAccountAccessToken(account, env = process.env) {
  if (!account || !account.refreshTokenEnc) {
    throw new Error(`Cuenta eBay "${account?.username || 'desconocida'}" sin refresh_token.`);
  }

  const expiresMs = account.accessExpiresAt ? Date.parse(account.accessExpiresAt) : 0;
  if (account.accessTokenEnc && expiresMs > Date.now() + 5 * 60 * 1000) {
    return {
      accessToken: decryptSecret(account.accessTokenEnc, env),
      refreshed: false,
    };
  }

  const { clientId, clientSecret } = getEbayOAuthCredentials(env);
  const refreshToken = decryptSecret(account.refreshTokenEnc, env);

  const resp = await fetch(EBAY_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: buildBasicAuthHeader(clientId, clientSecret),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      scope: EBAY_OAUTH_SCOPE,
    }),
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.access_token) {
    throw new Error(
      `No se pudo renovar token de ${account.username} (${resp.status}): ${data.error_description || data.error || 'Reconectar cuenta'}`
    );
  }

  const newExpiresAt = new Date(Date.now() + (Number(data.expires_in) || 7200) * 1000).toISOString();
  account.accessTokenEnc = encryptSecret(data.access_token, env);
  account.accessExpiresAt = newExpiresAt;
  if (data.refresh_token) {
    account.refreshTokenEnc = encryptSecret(data.refresh_token, env);
  }

  return {
    accessToken: data.access_token,
    refreshed: true,
  };
}

export function sanitizeAccountsForUi(config) {
  const list = Object.values(config?.accounts || {}).map((acc) => ({
    username: acc.username || '',
    label: acc.label || acc.username || '',
    email: acc.email || '',
    enabled: acc.enabled !== false,
    connectedAt: acc.connectedAt || null,
    reconnectedAt: acc.reconnectedAt || null,
    refreshExpiresAt: acc.refreshExpiresAt || null,
    lastSyncAt: acc.lastSyncAt || null,
    lastStatus: acc.lastStatus || 'connected',
    lastError: acc.lastError || null,
  }));
  list.sort((a, b) => (a.label || '').localeCompare(b.label || ''));
  return {
    accounts: list,
    lastRunAt: config?.lastRunAt || null,
    lastRunSummary: config?.lastRunSummary || null,
  };
}

export async function removeEbayAccount(username, env = process.env) {
  const cleanUser = String(username || '').trim();
  if (!cleanUser) throw new Error('Falta parámetro username.');
  const config = await loadEbayConfig(env);
  if (!config.accounts[cleanUser]) {
    return { removed: false, ...sanitizeAccountsForUi(config) };
  }
  delete config.accounts[cleanUser];
  await saveEbayConfig(config, env);
  return { removed: true, ...sanitizeAccountsForUi(config) };
}
