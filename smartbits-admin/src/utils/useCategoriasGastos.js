import { useState, useEffect, useCallback } from 'react';
import { doc, onSnapshot, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import {
  CATEGORIAS_GASTOS_DEFAULT,
  COLORES_CATEGORIAS_GASTOS,
  slugifyCategoriaKey,
  normalizarKeyCategoria,
  esCategoriaGasolina,
  getCategoriaInfo,
} from './categoriasGastos';

const DOC_REF_PATH = ['finanzas', 'categorias_gastos_op'];

function sanitizarLista(rawLista) {
  if (!Array.isArray(rawLista) || rawLista.length === 0) {
    return CATEGORIAS_GASTOS_DEFAULT;
  }
  const vistos = new Set();
  const limpias = [];
  for (const item of rawLista) {
    if (!item || !item.key || !item.label) continue;
    const key = String(item.key).trim().toLowerCase();
    if (!key || vistos.has(key)) continue;
    vistos.add(key);
    limpias.push({
      key,
      label: String(item.label).trim(),
      color: item.color || COLORES_CATEGORIAS_GASTOS[limpias.length % COLORES_CATEGORIAS_GASTOS.length],
      ...(item.esGasolina || key === 'gasolina' ? { esGasolina: true } : {}),
      ...(item.protegida || key === 'gasolina' || key === 'otros' ? { protegida: true } : {}),
    });
  }

  // Asegurar que siempre existan 'gasolina' y 'otros'
  if (!vistos.has('gasolina')) {
    const defGas = CATEGORIAS_GASTOS_DEFAULT.find((c) => c.key === 'gasolina');
    if (defGas) limpias.splice(Math.min(1, limpias.length), 0, defGas);
  }
  if (!vistos.has('otros')) {
    const defOtros = CATEGORIAS_GASTOS_DEFAULT.find((c) => c.key === 'otros');
    if (defOtros) limpias.push(defOtros);
  }
  return limpias;
}

export function useCategoriasGastos() {
  const [categorias, setCategorias] = useState(CATEGORIAS_GASTOS_DEFAULT);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const ref = doc(db, DOC_REF_PATH[0], DOC_REF_PATH[1]);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists() && Array.isArray(snap.data().categorias)) {
          setCategorias(sanitizarLista(snap.data().categorias));
        } else {
          setCategorias(CATEGORIAS_GASTOS_DEFAULT);
        }
        setLoading(false);
      },
      (err) => {
        console.error('Error al cargar categorías de gastos operativos:', err);
        setCategorias(CATEGORIAS_GASTOS_DEFAULT);
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  const guardarLista = useCallback(async (nuevaLista) => {
    const limpias = sanitizarLista(nuevaLista);
    const ref = doc(db, DOC_REF_PATH[0], DOC_REF_PATH[1]);
    await setDoc(
      ref,
      {
        categorias: limpias,
        updated_at: serverTimestamp(),
      },
      { merge: true }
    );
    return limpias;
  }, []);

  const agregarCategoria = useCallback(
    async ({ label, color }) => {
      const trimmed = String(label || '').trim();
      if (!trimmed) throw new Error('Ingresa un nombre para la categoría.');

      const duplicada = categorias.some(
        (c) => c.label.trim().toLowerCase() === trimmed.toLowerCase()
      );
      if (duplicada) throw new Error('Ya existe una categoría con ese nombre.');

      const key = slugifyCategoriaKey(
        trimmed,
        categorias.map((c) => c.key)
      );
      const nueva = {
        key,
        label: trimmed,
        color: color || COLORES_CATEGORIAS_GASTOS[categorias.length % COLORES_CATEGORIAS_GASTOS.length],
      };

      // Insertar antes de 'otros' si existe al final
      const idxOtros = categorias.findIndex((c) => c.key === 'otros');
      const nuevaLista = [...categorias];
      if (idxOtros >= 0) {
        nuevaLista.splice(idxOtros, 0, nueva);
      } else {
        nuevaLista.push(nueva);
      }

      await guardarLista(nuevaLista);
      return nueva;
    },
    [categorias, guardarLista]
  );

  const editarCategoria = useCallback(
    async (key, { label, color }) => {
      const trimmed = String(label || '').trim();
      if (!trimmed) throw new Error('El nombre de la categoría no puede estar vacío.');

      const norm = normalizarKeyCategoria(key);
      const duplicada = categorias.some(
        (c) => normalizarKeyCategoria(c.key) !== norm && c.label.trim().toLowerCase() === trimmed.toLowerCase()
      );
      if (duplicada) throw new Error('Ya existe otra categoría con ese nombre.');

      const nuevaLista = categorias.map((c) =>
        normalizarKeyCategoria(c.key) === norm
          ? { ...c, label: trimmed, color: color || c.color }
          : c
      );
      await guardarLista(nuevaLista);
    },
    [categorias, guardarLista]
  );

  const eliminarCategoria = useCallback(
    async (key) => {
      const norm = normalizarKeyCategoria(key);
      if (norm === 'otros') {
        throw new Error('La categoría "Otros" es necesaria como respaldo y no se puede eliminar.');
      }
      if (norm === 'gasolina') {
        throw new Error('La categoría "Gasolina" tiene división especial con Retiro de Ysmael y no se puede eliminar (puedes renombrarla).');
      }
      const nuevaLista = categorias.filter((c) => normalizarKeyCategoria(c.key) !== norm);
      await guardarLista(nuevaLista);
    },
    [categorias, guardarLista]
  );

  const restaurarPorDefecto = useCallback(async () => {
    await guardarLista(CATEGORIAS_GASTOS_DEFAULT);
  }, [guardarLista]);

  const getCategoria = useCallback(
    (key) => getCategoriaInfo(key, categorias),
    [categorias]
  );

  const getCategoriaLabel = useCallback(
    (key) => getCategoriaInfo(key, categorias).label,
    [categorias]
  );

  const getCategoriaColor = useCallback(
    (key) => getCategoriaInfo(key, categorias).color,
    [categorias]
  );

  const esGasolina = useCallback(
    (key) => esCategoriaGasolina(key, categorias),
    [categorias]
  );

  return {
    categorias,
    loading,
    agregarCategoria,
    editarCategoria,
    eliminarCategoria,
    restaurarPorDefecto,
    getCategoria,
    getCategoriaLabel,
    getCategoriaColor,
    esGasolina,
  };
}
