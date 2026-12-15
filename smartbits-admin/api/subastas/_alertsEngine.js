// smartbits-admin/api/subastas/_alertsEngine.js
// Motor de revisión de subastas y envío de alertas Telegram + limpieza automática de BD
// Usa Node crypto + Firestore REST API (cero dependencias nativas/gRPC, 100% compatible con Vercel)

import crypto from 'node:crypto';
import { sendAuctionNotification } from './_whatsapp.js';

const COL_SUBASTAS = 'subastas_ebay';
const COL_CONFIG = 'subastas_config';
const DOC_CONFIG_DEFAULT = 'default';
const COL_STATS = 'subastas_stats';

const MS_24H = 24 * 60 * 60 * 1000;
const MS_48H = 48 * 60 * 60 * 1000;
const MS_30D = 30 * 24 * 60 * 60 * 1000;
const CLEANUP_COOLDOWN_MS = 6 * 60 * 60 * 1000;

let cachedGoogleToken = {
  token: null,
  expiresAt: 0,
  clientEmail: '',
};

function parseServiceAccount(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let trimmed = raw.trim();
  if (!trimmed) return null;

  // Quitar comillas envolventes si alguien pegó con comillas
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

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function getGoogleAccessToken(sa) {
  if (
    cachedGoogleToken.token &&
    cachedGoogleToken.clientEmail === sa.client_email &&
    Date.now() < cachedGoogleToken.expiresAt - 60_000
  ) {
    return cachedGoogleToken.token;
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
    }).toString(),
  });

  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.access_token) {
    throw new Error(
      `Error obteniendo token Google OAuth (HTTP ${resp.status}): ${data?.error_description || data?.error || 'desconocido'}`
    );
  }

  cachedGoogleToken = {
    token: data.access_token,
    expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
    clientEmail: sa.client_email,
  };
  return cachedGoogleToken.token;
}

// Decodifica un valor de Firestore REST API a JS nativo
function fromFsValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) {
    return Array.isArray(v.arrayValue?.values)
      ? v.arrayValue.values.map(fromFsValue)
      : [];
  }
  if ('mapValue' in v) {
    const out = {};
    const fields = v.mapValue?.fields || {};
    for (const [k, val] of Object.entries(fields)) {
      out[k] = fromFsValue(val);
    }
    return out;
  }
  return null;
}

function fromFsDoc(doc) {
  const id = doc.name ? doc.name.split('/').pop() : '';
  const data = {};
  const fields = doc.fields || {};
  for (const [k, val] of Object.entries(fields)) {
    data[k] = fromFsValue(val);
  }
  return { id, ...data };
}

function toFsValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFsValue) } };
  }
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      fields[k] = toFsValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function getMonthKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export async function runSubastasAlertsCheck(env = process.env) {
  const sa = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT);
  if (!sa || !sa.project_id || !sa.client_email || !sa.private_key) {
    throw new Error(
      'FIREBASE_SERVICE_ACCOUNT faltante o inválido. Verifica que esté configurado en Vercel.'
    );
  }

  const accessToken = await getGoogleAccessToken(sa);
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    sa.project_id
  )}/databases/(default)/documents`;
  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  const nowMs = Date.now();

  // 1. Leer configuración compartida
  let configData = {};
  const cfgResp = await fetch(`${baseUrl}/${COL_CONFIG}/${DOC_CONFIG_DEFAULT}`, {
    headers: authHeaders,
  });
  if (cfgResp.ok) {
    const cfgDoc = await cfgResp.json();
    configData = fromFsDoc(cfgDoc);
  }

  const rawThresholds =
    Array.isArray(configData.minutosAlerta) && configData.minutosAlerta.length > 0
      ? configData.minutosAlerta
      : [30, 10];

  const thresholds = Array.from(
    new Set(rawThresholds.map((n) => Math.max(1, Math.round(Number(n) || 0))).filter(Boolean))
  ).sort((a, b) => a - b); // ascendente: ej. [10, 30]

  const avisarSiCargadaSniper =
    configData.avisarSiCargadaSniper !== undefined ? Boolean(configData.avisarSiCargadaSniper) : true;

  // 2. Leer subastas en la colección (siempre pequeña gracias a la auto-limpieza)
  const listResp = await fetch(`${baseUrl}/${COL_SUBASTAS}?pageSize=200`, {
    headers: authHeaders,
  });
  if (!listResp.ok) {
    const errText = await listResp.text().catch(() => '');
    throw new Error(`Error leyendo Firestore (${listResp.status}): ${errText.slice(0, 180)}`);
  }

  const listJson = await listResp.json();
  const allSubastas = Array.isArray(listJson.documents)
    ? listJson.documents.map(fromFsDoc)
    : [];

  const estadosToCheck = avisarSiCargadaSniper ? ['pendiente', 'cargada_sniper'] : ['pendiente'];
  const activeSubastas = allSubastas.filter((s) => estadosToCheck.includes(s.estado));

  const summary = {
    checked: activeSubastas.length,
    sent: 0,
    skipped: 0,
    cleaned: 0,
    thresholds,
    details: [],
    errors: [],
  };

  for (const subasta of activeSubastas) {
    const cierreMs = new Date(subasta.fechaCierre).getTime();
    if (!Number.isFinite(cierreMs)) {
      summary.skipped++;
      continue;
    }

    const diffMs = cierreMs - nowMs;
    if (diffMs <= 0) {
      summary.skipped++;
      continue;
    }

    const minsLeft = diffMs / 60_000;
    const sentKeys = Array.isArray(subasta.alertasEnviadas) ? subasta.alertasEnviadas : [];

    // Umbrales cumplidos (minsLeft <= threshold)
    const triggeredThresholds = thresholds.filter((t) => minsLeft <= t);
    if (triggeredThresholds.length === 0) {
      summary.skipped++;
      continue;
    }

    const mostUrgentThreshold = triggeredThresholds[0];
    const urgentKey = `m_${mostUrgentThreshold}`;

    if (sentKeys.includes(urgentKey)) {
      summary.skipped++;
      continue;
    }

    // Enviar 1 alerta (Telegram prioritario) y marcar umbrales cubiertos para no duplicar
    const notifyResult = await sendAuctionNotification({
      env,
      subasta,
      minutosRestantes: minsLeft,
      plantilla: configData.plantillaTelegram || null,
    });

    if (notifyResult.success) {
      const mergedKeys = Array.from(
        new Set([...sentKeys, ...triggeredThresholds.map((t) => `m_${t}`)])
      );

      await fetch(
        `${baseUrl}/${COL_SUBASTAS}/${encodeURIComponent(
          subasta.id
        )}?updateMask.fieldPaths=alertasEnviadas&updateMask.fieldPaths=ultimaAlertaAt`,
        {
          method: 'PATCH',
          headers: authHeaders,
          body: JSON.stringify({
            fields: {
              alertasEnviadas: toFsValue(mergedKeys),
              ultimaAlertaAt: toFsValue(new Date(nowMs).toISOString()),
            },
          }),
        }
      );

      summary.sent++;
      summary.details.push({
        id: subasta.id,
        titulo: subasta.titulo,
        minsLeft: Math.round(minsLeft),
        markedKeys: mergedKeys,
        provider: notifyResult.provider || 'telegram',
      });
    } else {
      summary.errors.push({
        id: subasta.id,
        titulo: subasta.titulo,
        error: notifyResult.error,
      });
    }
  }

  // 3. Limpieza automática de BD (cooldown 6h)
  const lastCleanupMs = configData.lastCleanupAt ? new Date(configData.lastCleanupAt).getTime() : 0;
  if (!Number.isFinite(lastCleanupMs) || nowMs - lastCleanupMs >= CLEANUP_COOLDOWN_MS) {
    let deletedCount = 0;
    let vencidasCount = 0;

    for (const s of allSubastas) {
      const cierreMs = new Date(s.fechaCierre).getTime() || 0;
      const ganadaMs = s.ganadaAt ? new Date(s.ganadaAt).getTime() : cierreMs;

      let shouldDelete = false;
      if (s.estado === 'ganada' && ganadaMs > 0 && nowMs - ganadaMs > MS_30D) {
        shouldDelete = true;
      } else if (
        (s.estado === 'pendiente' || s.estado === 'cargada_sniper') &&
        cierreMs > 0 &&
        nowMs - cierreMs > MS_48H
      ) {
        shouldDelete = true;
        vencidasCount++;
      } else if (
        (s.estado === 'perdida' || s.estado === 'descartada') &&
        cierreMs > 0 &&
        nowMs - cierreMs > MS_24H
      ) {
        shouldDelete = true;
      }

      if (shouldDelete) {
        const delResp = await fetch(
          `${baseUrl}/${COL_SUBASTAS}/${encodeURIComponent(s.id)}`,
          { method: 'DELETE', headers: authHeaders }
        );
        if (delResp.ok) deletedCount++;
      }
    }

    if (vencidasCount > 0) {
      const monthKey = getMonthKey(new Date(nowMs));
      const statsDocName = `projects/${sa.project_id}/databases/(default)/documents/${COL_STATS}/${monthKey}`;
      await fetch(
        `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          sa.project_id
        )}/databases/(default)/documents:commit`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            writes: [
              {
                transform: {
                  document: statsDocName,
                  fieldTransforms: [
                    {
                      fieldPath: 'vencidasLimpiadas',
                      increment: { integerValue: String(vencidasCount) },
                    },
                  ],
                },
              },
            ],
          }),
        }
      );
    }

    await fetch(
      `${baseUrl}/${COL_CONFIG}/${DOC_CONFIG_DEFAULT}?updateMask.fieldPaths=lastCleanupAt`,
      {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          fields: {
            lastCleanupAt: toFsValue(new Date(nowMs).toISOString()),
          },
        }),
      }
    );

    summary.cleaned = deletedCount;
  }

  return summary;
}
