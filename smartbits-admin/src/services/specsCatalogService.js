import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  collection,
  addDoc,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';
import { db, auth } from '../firebase';
import {
  BASE_SPECS_CATALOG,
  SPEC_CATEGORIES,
  normalizarSpecKey,
} from '../data/specsCatalog';

const COLLECTION_NAME = 'catalogo_specs';

/**
 * Guarda un preset personalizado en Firestore (`catalogo_specs`) para reutilizarlo
 * en futuras laptops registradas por cualquier administrador.
 */
export async function guardarPresetSpec({
  categoria,
  label,
  group = 'Personalizado',
  defaultGpu = null,
}) {
  const cleanLabel = String(label || '').trim().replace(/\s+/g, ' ');
  if (!SPEC_CATEGORIES.includes(categoria)) {
    throw new Error(`Categoría de especificación inválida: ${categoria}`);
  }
  if (!cleanLabel) {
    throw new Error('El texto del preset no puede estar vacío.');
  }
  if (cleanLabel.length > 200) {
    throw new Error('El preset no puede superar los 200 caracteres.');
  }

  const payload = {
    categoria,
    label: cleanLabel,
    normalizedKey: normalizarSpecKey(cleanLabel),
    group: group ? String(group).slice(0, 80) : 'Personalizado',
    defaultGpu: defaultGpu ? String(defaultGpu).trim().slice(0, 150) : null,
    creadoPor: auth.currentUser?.email ? String(auth.currentUser.email).slice(0, 120) : null,
    creadoEn: serverTimestamp(),
  };

  const ref = await addDoc(collection(db, COLLECTION_NAME), payload);
  return {
    id: ref.id,
    ...payload,
    custom: true,
  };
}

/**
 * Elimina un preset personalizado previamente guardado en Firestore.
 */
export async function eliminarPresetSpec(presetId) {
  if (!presetId) return;
  await deleteDoc(doc(db, COLLECTION_NAME, presetId));
}

/**
 * Hook que combina la base curada local (`BASE_SPECS_CATALOG`) con los presets
 * personalizados guardados en Firestore (`catalogo_specs`).
 * Si aún no se han desplegado reglas o no hay red, degrada elegantemente
 * manteniendo disponible toda la base curada local.
 */
export function useSpecsCatalog() {
  const [customPresets, setCustomPresets] = useState([]);
  const [loadingCustom, setLoadingCustom] = useState(true);
  const [customError, setCustomError] = useState(null);

  useEffect(() => {
    const colRef = collection(db, COLLECTION_NAME);
    const unsubscribe = onSnapshot(
      colRef,
      (snapshot) => {
        const items = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            categoria: data.categoria,
            label: data.label,
            normalizedKey: data.normalizedKey || normalizarSpecKey(data.label),
            group: data.group || 'Guardado',
            defaultGpu: data.defaultGpu || null,
            custom: true,
          };
        });
        setCustomPresets(items);
        setLoadingCustom(false);
        setCustomError(null);
      },
      (err) => {
        console.warn('No se pudieron cargar presets personalizados de catálogo:', err);
        setCustomError(err);
        setLoadingCustom(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const catalog = useMemo(() => {
    const merged = {};
    for (const cat of SPEC_CATEGORIES) {
      const base = BASE_SPECS_CATALOG[cat] || [];
      const seen = new Set(base.map((item) => normalizarSpecKey(item.label)));
      const customForCat = [];

      for (const preset of customPresets) {
        if (preset.categoria !== cat || !preset.label) continue;
        const key = preset.normalizedKey || normalizarSpecKey(preset.label);
        if (seen.has(key)) continue;
        seen.add(key);
        customForCat.push({
          ...preset,
          aliases: [],
          custom: true,
        });
      }

      customForCat.sort((a, b) => a.label.localeCompare(b.label, 'es'));
      merged[cat] = [...customForCat, ...base];
    }
    return merged;
  }, [customPresets]);

  const savePreset = useCallback(async ({ categoria, label, defaultGpu = null }) => {
    const normKey = normalizarSpecKey(label);
    const existing = (catalog[categoria] || []).find(
      (item) => normalizarSpecKey(item.label) === normKey
    );
    if (existing) {
      return existing;
    }
    return guardarPresetSpec({ categoria, label, group: 'Guardado', defaultGpu });
  }, [catalog]);

  const deletePreset = useCallback(async (presetId) => {
    await eliminarPresetSpec(presetId);
  }, []);

  return {
    catalog,
    loadingCustom,
    customError,
    savePreset,
    deletePreset,
  };
}
