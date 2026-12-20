// smartbits-admin/api/ebay/_firestoreRest.js
// Cliente liviano Firestore REST + cifrado AES-256-GCM + verificación Firebase ID Token
// 100% Node crypto nativo (cero gRPC / cold starts mínimos en Vercel Hobby)

import crypto from 'node:crypto';

let cachedGoogleToken = {
  token: null,
  expiresAt: 0,
  clientEmail: '',
};

let cachedFirebaseCerts = {
  certs: null,
  expiresAt: 0,
};

export function parseServiceAccount(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let trimmed = raw.trim();
  if (!trimmed) return null;

  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    try {
      const decoded = Buffer.from(trimmed, 'base64').toString('utf8');
      return JSON.parse(decoded);
    } catch {
      return null;
    }
  }
}

export function getServiceAccount(env = process.env) {
  const sa = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT);
  if (!sa || !sa.client_email || !sa.private_key || !sa.project_id) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT no configurado o inválido en variables de entorno.');
  }
  return sa;
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(str) {
  const norm = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 === 0 ? '' : '='.repeat(4 - (norm.length % 4));
  return Buffer.from(norm + pad, 'base64');
}

export async function getGoogleAccessToken(env = process.env) {
  const sa = getServiceAccount(env);

  if (
    cachedGoogleToken.token &&
    cachedGoogleToken.clientEmail === sa.client_email &&
    Date.now() < cachedGoogleToken.expiresAt - 60_000
  ) {
    return { token: cachedGoogleToken.token, projectId: sa.project_id };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );

  const unsignedJwt = `${header}.${claim}`;
  const privateKey = String(sa.private_key || '').replace(/\\n/g, '\n');
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  signer.end();
  const signature = base64UrlEncode(signer.sign(privateKey));
  const assertion = `${unsignedJwt}.${signature}`;

  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Error autenticando con Google OAuth2 (${resp.status}): ${errText.slice(0, 200)}`);
  }

  const data = await resp.json();
  cachedGoogleToken = {
    token: data.access_token,
    expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
    clientEmail: sa.client_email,
  };

  return { token: cachedGoogleToken.token, projectId: sa.project_id };
}

// ==========================================
// Conversores JS <-> Firestore REST
// ==========================================

export function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (typeof val === 'object' && val.__type === 'timestamp' && val.iso) {
    return { timestampValue: val.iso };
  }
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { nullValue: null };
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) {
        fields[k] = toFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function fromFirestoreValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('nullValue' in v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) {
    const vals = v.arrayValue?.values || [];
    return vals.map(fromFirestoreValue);
  }
  if ('mapValue' in v) {
    const out = {};
    const fields = v.mapValue?.fields || {};
    for (const [k, fv] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(fv);
    }
    return out;
  }
  return null;
}

export function fromFirestoreDoc(docObj) {
  if (!docObj || !docObj.name) return null;
  const id = docObj.name.split('/').pop();
  const data = { id, _docName: docObj.name };
  const fields = docObj.fields || {};
  for (const [k, v] of Object.entries(fields)) {
    data[k] = fromFirestoreValue(v);
  }
  return data;
}

export function toFirestoreFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v);
    }
  }
  return fields;
}

export function tsNow() {
  return { __type: 'timestamp', iso: new Date().toISOString() };
}

// ==========================================
// Operaciones CRUD Firestore REST
// ==========================================

function baseDocumentsUrl(projectId) {
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
}

export async function getDocument(env, docPath) {
  const { token, projectId } = await getGoogleAccessToken(env);
  const cleanPath = String(docPath).replace(/^\/+/, '');
  const resp = await fetch(`${baseDocumentsUrl(projectId)}/${cleanPath}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (resp.status === 404) return null;
  if (!resp.ok) {
    const txt = await resp.text().catch(() => '');
    throw new Error(`Firestore GET ${cleanPath} falló (${resp.status}): ${txt.slice(0, 200)}`);
  }
  const raw = await resp.json();
  return fromFirestoreDoc(raw);
}

export async function setDocument(env, docPath, data) {
  const { token, projectId } = await getGoogleAccessToken(env);
  const cleanPath = String(docPath).replace(/^\/+/, '');
  const resp = await fetch(`${baseDocumentsUrl(projectId)}/${cleanPath}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields: toFirestoreFields(data) }),
  });
  if (!resp.ok) {
    const txt = await resp.text().catch(() => '');
    throw new Error(`Firestore SET ${cleanPath} falló (${resp.status}): ${txt.slice(0, 200)}`);
  }
  return fromFirestoreDoc(await resp.json());
}

export async function patchDocument(env, docPath, fieldsObj) {
  const keys = Object.keys(fieldsObj || {}).filter((k) => fieldsObj[k] !== undefined);
  if (keys.length === 0) return null;

  const { token, projectId } = await getGoogleAccessToken(env);
  const cleanPath = String(docPath).replace(/^\/+/, '');
  const maskParams = keys
    .map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`)
    .join('&');

  const resp = await fetch(`${baseDocumentsUrl(projectId)}/${cleanPath}?${maskParams}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields: toFirestoreFields(fieldsObj) }),
  });
  if (!resp.ok) {
    const txt = await resp.text().catch(() => '');
    throw new Error(`Firestore PATCH ${cleanPath} falló (${resp.status}): ${txt.slice(0, 200)}`);
  }
  return fromFirestoreDoc(await resp.json());
}

export async function createDocument(env, collectionPath, data, explicitDocId = null) {
  const { token, projectId } = await getGoogleAccessToken(env);
  const cleanCol = String(collectionPath).replace(/^\/+|\/+$/g, '');
  const qs = explicitDocId ? `?documentId=${encodeURIComponent(explicitDocId)}` : '';
  const resp = await fetch(`${baseDocumentsUrl(projectId)}/${cleanCol}${qs}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields: toFirestoreFields(data) }),
  });
  if (!resp.ok) {
    const txt = await resp.text().catch(() => '');
    throw new Error(`Firestore CREATE ${cleanCol} falló (${resp.status}): ${txt.slice(0, 200)}`);
  }
  return fromFirestoreDoc(await resp.json());
}

export async function deleteDocument(env, docPath) {
  const { token, projectId } = await getGoogleAccessToken(env);
  const cleanPath = String(docPath).replace(/^\/+/, '');
  const resp = await fetch(`${baseDocumentsUrl(projectId)}/${cleanPath}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (resp.status === 404) return false;
  if (!resp.ok) {
    const txt = await resp.text().catch(() => '');
    throw new Error(`Firestore DELETE ${cleanPath} falló (${resp.status}): ${txt.slice(0, 200)}`);
  }
  return true;
}

export async function runQuery(env, structuredQuery) {
  const { token, projectId } = await getGoogleAccessToken(env);
  const resp = await fetch(`${baseDocumentsUrl(projectId)}:runQuery`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ structuredQuery }),
  });
  if (!resp.ok) {
    const txt = await resp.text().catch(() => '');
    throw new Error(`Firestore runQuery falló (${resp.status}): ${txt.slice(0, 200)}`);
  }
  const rows = await resp.json();
  return (Array.isArray(rows) ? rows : [])
    .filter((r) => r && r.document && r.document.name)
    .map((r) => fromFirestoreDoc(r.document));
}

// ==========================================
// Cifrado AES-256-GCM y firma HMAC para OAuth
// ==========================================

function getEncryptionKey(env = process.env) {
  const rawSecret = (
    env.EBAY_TOKEN_SECRET ||
    env.CRON_SECRET ||
    env.EBAY_CLIENT_SECRET ||
    ''
  ).trim();
  if (!rawSecret) {
    throw new Error('Falta EBAY_TOKEN_SECRET (o CRON_SECRET) para cifrar tokens de eBay.');
  }
  return crypto.createHash('sha256').update(rawSecret).digest();
}

export function encryptSecret(plaintext, env = process.env) {
  if (!plaintext) return '';
  const key = getEncryptionKey(env);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(encoded, env = process.env) {
  if (!encoded || typeof encoded !== 'string') return '';
  const parts = encoded.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Formato de token cifrado inválido.');
  }
  const key = getEncryptionKey(env);
  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const ciphertext = Buffer.from(parts[3], 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

export function signOAuthState(payload, env = process.env) {
  const key = getEncryptionKey(env);
  const body = base64UrlEncode(JSON.stringify({ ...payload, ts: Date.now() }));
  const sig = base64UrlEncode(crypto.createHmac('sha256', key).update(body).digest());
  return `${body}.${sig}`;
}

export function verifyOAuthState(stateToken, env = process.env, maxAgeMs = 15 * 60 * 1000) {
  if (!stateToken || typeof stateToken !== 'string' || !stateToken.includes('.')) {
    return null;
  }
  const [body, sig] = stateToken.split('.');
  if (!body || !sig) return null;

  const key = getEncryptionKey(env);
  const expectedSig = base64UrlEncode(crypto.createHmac('sha256', key).update(body).digest());
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(body).toString('utf8'));
    if (!parsed.ts || Date.now() - Number(parsed.ts) > maxAgeMs) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// ==========================================
// Verificación de Firebase ID Token (Admin UI)
// ==========================================

async function getFirebasePublicCerts() {
  if (cachedFirebaseCerts.certs && Date.now() < cachedFirebaseCerts.expiresAt) {
    return cachedFirebaseCerts.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error(`No se pudieron obtener certificados públicos de Firebase (${resp.status})`);
  }
  const certs = await resp.json();
  const cc = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlSec = maxAgeMatch ? Math.min(Number(maxAgeMatch[1]), 3600) : 1800;
  cachedFirebaseCerts = {
    certs,
    expiresAt: Date.now() + ttlSec * 1000,
  };
  return certs;
}

export async function verifyFirebaseAdminToken(idToken, env = process.env) {
  if (!idToken || typeof idToken !== 'string') return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(base64UrlDecode(parts[0]).toString('utf8'));
    const payload = JSON.parse(base64UrlDecode(parts[1]).toString('utf8'));
    const sa = getServiceAccount(env);

    if (header.alg !== 'RS256' || !header.kid) return null;
    if (payload.aud !== sa.project_id) return null;
    if (payload.iss !== `https://securetoken.google.com/${sa.project_id}`) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= nowSec) return null;
    if (!payload.sub) return null;

    const certs = await getFirebasePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const valid = verifier.verify(cert, base64UrlDecode(parts[2]));
    if (!valid) return null;

    return {
      uid: payload.sub,
      email: payload.email || '',
    };
  } catch {
    return null;
  }
}

export async function authorizeAdminOrCron(req, env = process.env, { allowCron = true } = {}) {
  const expectedSecret = (env.CRON_SECRET || '').trim();
  const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (allowCron && expectedSecret) {
    const providedSecret =
      req.headers?.['x-cron-secret'] ||
      req.query?.secret ||
      (bearer === expectedSecret ? bearer : '');
    if (providedSecret && providedSecret === expectedSecret) {
      return { authorized: true, actor: 'cron' };
    }
  }

  if (bearer && bearer !== expectedSecret) {
    const user = await verifyFirebaseAdminToken(bearer, env);
    if (user) {
      return { authorized: true, actor: 'admin', user };
    }
  }

  return { authorized: false, actor: null };
}
