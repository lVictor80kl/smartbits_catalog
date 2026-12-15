// smartbits-admin/api/subastas/_alertsEngine.js
// Motor de revisión de subastas y envío de alertas WhatsApp + limpieza automática de BD

import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { sendAuctionNotification } from './_whatsapp.js';

const COL_SUBASTAS = 'subastas_ebay';
const COL_CONFIG = 'subastas_config';
const DOC_CONFIG_DEFAULT = 'default';
const COL_STATS = 'subastas_stats';

const MS_24H = 24 * 60 * 60 * 1000;
const MS_48H = 48 * 60 * 60 * 1000;
const MS_30D = 30 * 24 * 60 * 60 * 1000;
const CLEANUP_COOLDOWN_MS = 6 * 60 * 60 * 1000;

function parseServiceAccount(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    return JSON.parse(trimmed);
  } catch {
    // Intentar decodificar como Base64
    try {
      const decoded = Buffer.from(trimmed, 'base64').toString('utf8');
      return JSON.parse(decoded);
    } catch {
      return null;
    }
  }
}

function getAdminDb(env = process.env) {
  if (!getApps().length) {
    const sa = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT);
    if (!sa) {
      throw new Error(
        'Falta la variable FIREBASE_SERVICE_ACCOUNT (JSON o Base64 de la cuenta de servicio de Firebase).'
      );
    }
    initializeApp({
      credential: cert(sa),
    });
  }
  return getFirestore();
}

function getMonthKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export async function runSubastasAlertsCheck(env = process.env) {
  const db = getAdminDb(env);
  const nowMs = Date.now();

  // 1. Leer configuración compartida
  const configRef = db.collection(COL_CONFIG).doc(DOC_CONFIG_DEFAULT);
  const configSnap = await configRef.get();
  const configData = configSnap.exists ? configSnap.data() : {};

  const rawThresholds =
    Array.isArray(configData.minutosAlerta) && configData.minutosAlerta.length > 0
      ? configData.minutosAlerta
      : [30, 10];

  const thresholds = Array.from(
    new Set(rawThresholds.map((n) => Math.max(1, Math.round(Number(n) || 0))).filter(Boolean))
  ).sort((a, b) => a - b); // ascendente: ej. [10, 30]

  const avisarSiCargadaSniper =
    configData.avisarSiCargadaSniper !== undefined ? Boolean(configData.avisarSiCargadaSniper) : true;

  // 2. Consultar únicamente subastas activas (minimiza lecturas)
  const estadosToCheck = avisarSiCargadaSniper ? ['pendiente', 'cargada_sniper'] : ['pendiente'];
  const activeSnap = await db
    .collection(COL_SUBASTAS)
    .where('estado', 'in', estadosToCheck)
    .get();

  const summary = {
    checked: activeSnap.size,
    sent: 0,
    skipped: 0,
    cleaned: 0,
    details: [],
    errors: [],
  };

  for (const docSnap of activeSnap.docs) {
    const subasta = { id: docSnap.id, ...docSnap.data() };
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

    // Encontrar todos los umbrales que ya se cumplieron (minsLeft <= threshold)
    const triggeredThresholds = thresholds.filter((t) => minsLeft <= t);
    if (triggeredThresholds.length === 0) {
      summary.skipped++;
      continue;
    }

    // El umbral más urgente (el menor en minutos) que aún no haya sido enviado
    const mostUrgentThreshold = triggeredThresholds[0];
    const urgentKey = `m_${mostUrgentThreshold}`;

    if (sentKeys.includes(urgentKey)) {
      summary.skipped++;
      continue;
    }

    // Enviar 1 alerta (Telegram prioritario) y marcar todos los umbrales ya cubiertos para no duplicar
    const notifyResult = await sendAuctionNotification({
      env,
      subasta,
      minutosRestantes: minsLeft,
    });

    if (notifyResult.success) {
      const keysToMark = triggeredThresholds.map((t) => `m_${t}`);
      await docSnap.ref.update({
        alertasEnviadas: FieldValue.arrayUnion(...keysToMark),
        ultimaAlertaAt: new Date(nowMs).toISOString(),
      });
      summary.sent++;
      summary.details.push({
        id: subasta.id,
        titulo: subasta.titulo,
        minsLeft: Math.round(minsLeft),
        markedKeys: keysToMark,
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

  // 3. Limpieza automática de BD (con cooldown de 6h para ahorrar lecturas)
  const lastCleanupMs = configData.lastCleanupAt ? new Date(configData.lastCleanupAt).getTime() : 0;
  if (!Number.isFinite(lastCleanupMs) || nowMs - lastCleanupMs >= CLEANUP_COOLDOWN_MS) {
    const allSnap = await db.collection(COL_SUBASTAS).get();
    const batch = db.batch();
    let deletedCount = 0;
    let vencidasCount = 0;

    for (const d of allSnap.docs) {
      const s = d.data();
      const cierreMs = new Date(s.fechaCierre).getTime() || 0;
      const ganadaMs = s.ganadaAt ? new Date(s.ganadaAt).getTime() : cierreMs;

      if (s.estado === 'ganada' && ganadaMs > 0 && nowMs - ganadaMs > MS_30D) {
        batch.delete(d.ref);
        deletedCount++;
      } else if (
        (s.estado === 'pendiente' || s.estado === 'cargada_sniper') &&
        cierreMs > 0 &&
        nowMs - cierreMs > MS_48H
      ) {
        batch.delete(d.ref);
        deletedCount++;
        vencidasCount++;
      } else if (
        (s.estado === 'perdida' || s.estado === 'descartada') &&
        cierreMs > 0 &&
        nowMs - cierreMs > MS_24H
      ) {
        batch.delete(d.ref);
        deletedCount++;
      }
    }

    if (vencidasCount > 0) {
      const monthKey = getMonthKey(new Date(nowMs));
      batch.set(
        db.collection(COL_STATS).doc(monthKey),
        {
          mes: monthKey,
          vencidasLimpiadas: FieldValue.increment(vencidasCount),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }

    batch.set(
      configRef,
      { lastCleanupAt: new Date(nowMs).toISOString() },
      { merge: true }
    );

    await batch.commit();
    summary.cleaned = deletedCount;
  }

  return summary;
}
