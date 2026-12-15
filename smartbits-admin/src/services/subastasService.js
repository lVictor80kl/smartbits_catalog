import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  setDoc,
  onSnapshot,
  writeBatch,
  increment,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase';
import { DEFAULT_SUBASTAS_CONFIG, esEstadoActivo } from '../utils/subastas';

const COL_SUBASTAS = 'subastas_ebay';
const COL_CONFIG = 'subastas_config';
const DOC_CONFIG_DEFAULT = 'default';
const COL_STATS = 'subastas_stats';

const MS_24H = 24 * 60 * 60 * 1000;
const MS_48H = 48 * 60 * 60 * 1000;
const MS_30D = 30 * 24 * 60 * 60 * 1000;
const CLEANUP_COOLDOWN_MS = 6 * 60 * 60 * 1000;

export function getMonthKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function mergeSubastasConfig(saved) {
  if (!saved || typeof saved !== 'object') return DEFAULT_SUBASTAS_CONFIG;
  return {
    ...DEFAULT_SUBASTAS_CONFIG,
    ...saved,
    minutosAlerta:
      Array.isArray(saved.minutosAlerta) && saved.minutosAlerta.length > 0
        ? saved.minutosAlerta
        : DEFAULT_SUBASTAS_CONFIG.minutosAlerta,
    presets: {
      laptop: {
        ...DEFAULT_SUBASTAS_CONFIG.presets.laptop,
        ...(saved.presets?.laptop || {}),
      },
      componente: {
        ...DEFAULT_SUBASTAS_CONFIG.presets.componente,
        ...(saved.presets?.componente || {}),
      },
    },
  };
}

export function subscribeSubastas(onData, onError) {
  const ref = collection(db, COL_SUBASTAS);
  return onSnapshot(
    ref,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      }));
      onData(items);
    },
    (err) => {
      console.error('[subastasService] Error escuchando subastas_ebay:', err);
      onError?.(err);
    }
  );
}

export function subscribeSubastasConfig(onData, onError) {
  const ref = doc(db, COL_CONFIG, DOC_CONFIG_DEFAULT);
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        onData(mergeSubastasConfig(snap.data()));
      } else {
        onData(DEFAULT_SUBASTAS_CONFIG);
      }
    },
    (err) => {
      console.error('[subastasService] Error escuchando subastas_config:', err);
      onError?.(err);
    }
  );
}

export function subscribeSubastasStatsMesActual(onData, onError) {
  const monthKey = getMonthKey();
  const ref = doc(db, COL_STATS, monthKey);
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        onData({ mes: monthKey, ...snap.data() });
      } else {
        onData({
          mes: monthKey,
          ganadas: 0,
          perdidas: 0,
          descartadas: 0,
          vencidasLimpiadas: 0,
        });
      }
    },
    (err) => {
      console.error('[subastasService] Error escuchando subastas_stats:', err);
      onError?.(err);
    }
  );
}

export async function crearSubasta(payload, userEmail = '') {
  const ref = collection(db, COL_SUBASTAS);
  const docData = {
    ...payload,
    creadoPor: userEmail || 'admin',
    alertasEnviadas: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  const created = await addDoc(ref, docData);
  return created.id;
}

export async function actualizarSubasta(id, payload) {
  const ref = doc(db, COL_SUBASTAS, id);
  await updateDoc(ref, {
    ...payload,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Cambia el estado de una subasta aplicando la política de optimización de BD:
 * - 'perdida' o 'descartada': incrementa el contador mensual ligero y borra el doc de inmediato.
 * - 'ganada': marca como ganada (se conserva 30 días) e incrementa el contador mensual.
 * - otros: actualiza el estado normalmente.
 */
export async function cambiarEstadoSubasta(subasta, nuevoEstado) {
  const subastaRef = doc(db, COL_SUBASTAS, subasta.id);
  const monthKey = getMonthKey();
  const statsRef = doc(db, COL_STATS, monthKey);

  if (nuevoEstado === 'perdida' || nuevoEstado === 'descartada') {
    const batch = writeBatch(db);
    const statField = nuevoEstado === 'perdida' ? 'perdidas' : 'descartadas';
    batch.set(
      statsRef,
      {
        mes: monthKey,
        [statField]: increment(1),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    batch.delete(subastaRef);
    await batch.commit();
    return { deleted: true, nuevoEstado };
  }

  if (nuevoEstado === 'ganada') {
    const batch = writeBatch(db);
    batch.update(subastaRef, {
      estado: 'ganada',
      ganadaAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
    if (subasta.estado !== 'ganada') {
      batch.set(
        statsRef,
        {
          mes: monthKey,
          ganadas: increment(1),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
    await batch.commit();
    return { deleted: false, nuevoEstado };
  }

  await updateDoc(subastaRef, {
    estado: nuevoEstado,
    updatedAt: serverTimestamp(),
  });
  return { deleted: false, nuevoEstado };
}

export async function eliminarSubasta(id) {
  await deleteDoc(doc(db, COL_SUBASTAS, id));
}

export async function guardarSubastasConfig(config) {
  const ref = doc(db, COL_CONFIG, DOC_CONFIG_DEFAULT);
  await setDoc(
    ref,
    {
      ...config,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

/**
 * Limpieza automática de BD (idempotente, con cooldown de 6h):
 * - Ganadas > 30 días -> eliminar
 * - Activas vencidas sin marcar > 48 horas -> eliminar y sumar a vencidasLimpiadas
 * - Perdidas/Descartadas residuales > 24 horas -> eliminar
 */
export async function ejecutarLimpiezaAutomaticaSubastas(subastas = [], config = null) {
  if (!Array.isArray(subastas) || subastas.length === 0) return 0;

  const nowMs = Date.now();
  const lastCleanupMs = config?.lastCleanupAt ? new Date(config.lastCleanupAt).getTime() : 0;
  if (Number.isFinite(lastCleanupMs) && nowMs - lastCleanupMs < CLEANUP_COOLDOWN_MS) {
    return 0;
  }

  const toDelete = [];
  let vencidasCount = 0;

  for (const s of subastas) {
    const cierreMs = new Date(s.fechaCierre).getTime() || 0;
    const ganadaMs = s.ganadaAt ? new Date(s.ganadaAt).getTime() : cierreMs;

    if (s.estado === 'ganada' && ganadaMs > 0 && nowMs - ganadaMs > MS_30D) {
      toDelete.push(s.id);
    } else if (esEstadoActivo(s.estado) && cierreMs > 0 && nowMs - cierreMs > MS_48H) {
      toDelete.push(s.id);
      vencidasCount++;
    } else if (
      (s.estado === 'perdida' || s.estado === 'descartada') &&
      cierreMs > 0 &&
      nowMs - cierreMs > MS_24H
    ) {
      toDelete.push(s.id);
    }
  }

  if (toDelete.length === 0) return 0;

  const batch = writeBatch(db);
  for (const id of toDelete) {
    batch.delete(doc(db, COL_SUBASTAS, id));
  }

  if (vencidasCount > 0) {
    const monthKey = getMonthKey();
    batch.set(
      doc(db, COL_STATS, monthKey),
      {
        mes: monthKey,
        vencidasLimpiadas: increment(vencidasCount),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }

  batch.set(
    doc(db, COL_CONFIG, DOC_CONFIG_DEFAULT),
    {
      lastCleanupAt: new Date(nowMs).toISOString(),
    },
    { merge: true }
  );

  await batch.commit();
  return toDelete.length;
}
