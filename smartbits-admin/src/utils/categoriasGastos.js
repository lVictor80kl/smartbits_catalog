export const COLORES_CATEGORIAS_GASTOS = [
  '#3b82f6', // Azul
  '#f97316', // Naranja
  '#06b6d4', // Cyan
  '#8b5cf6', // Violeta
  '#10b981', // Esmeralda
  '#6366f1', // Indigo
  '#eab308', // Amarillo
  '#ef4444', // Rojo
  '#ec4899', // Rosa
  '#14b8a6', // Teal
  '#84cc16', // Lima
  '#64748b', // Gris pizarra
];

export const CATEGORIAS_GASTOS_DEFAULT = [
  { key: 'publicidad', label: 'Publicidad (Ads)', color: '#3b82f6' },
  { key: 'gasolina', label: 'Gasolina / Transporte', color: '#f97316', esGasolina: true, protegida: true },
  { key: 'envio', label: 'Envíos y Deliverys', color: '#06b6d4' },
  { key: 'software', label: 'Software / Hosting', color: '#8b5cf6' },
  { key: 'servicios', label: 'Servicios (Internet / Luz)', color: '#10b981' },
  { key: 'alquiler', label: 'Alquiler / Oficina', color: '#6366f1' },
  { key: 'empaque', label: 'Empaque e Insumos', color: '#eab308' },
  { key: 'garantia', label: 'Garantía / Postventa', color: '#ef4444' },
  { key: 'comisiones', label: 'Comisiones / Bancarios', color: '#ec4899' },
  { key: 'otros', label: 'Otros', color: '#64748b', protegida: true },
];

const ALIAS_CATEGORIAS = {
  envios: 'envio',
  transporte: 'gasolina',
  otro: 'otros',
};

export function normalizarKeyCategoria(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'otros';
  return ALIAS_CATEGORIAS[s] || s;
}

export function slugifyCategoriaKey(label, existingKeys = []) {
  const base = String(label || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32) || 'categoria';

  const existingSet = new Set(existingKeys.map((k) => String(k).toLowerCase()));
  if (!existingSet.has(base)) return base;

  let i = 2;
  while (existingSet.has(`${base}_${i}`)) {
    i += 1;
  }
  return `${base}_${i}`;
}

export function esCategoriaGasolina(key, categorias = CATEGORIAS_GASTOS_DEFAULT) {
  const norm = normalizarKeyCategoria(key);
  if (norm === 'gasolina') return true;
  const found = (Array.isArray(categorias) ? categorias : CATEGORIAS_GASTOS_DEFAULT).find(
    (c) => normalizarKeyCategoria(c.key) === norm
  );
  return Boolean(found?.esGasolina);
}

function prettifyKey(key) {
  const str = String(key || 'Otros').replace(/[_-]+/g, ' ').trim();
  if (!str) return 'Otros';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function getCategoriaInfo(rawKey, categorias = CATEGORIAS_GASTOS_DEFAULT) {
  const lista = Array.isArray(categorias) && categorias.length > 0 ? categorias : CATEGORIAS_GASTOS_DEFAULT;
  const norm = normalizarKeyCategoria(rawKey);

  const exact = lista.find((c) => normalizarKeyCategoria(c.key) === norm);
  if (exact) return exact;

  const fallbackDefault = CATEGORIAS_GASTOS_DEFAULT.find((c) => normalizarKeyCategoria(c.key) === norm);
  if (fallbackDefault) return fallbackDefault;

  return {
    key: norm,
    label: prettifyKey(rawKey || norm),
    color: '#64748b',
    esGasolina: norm === 'gasolina',
  };
}

/**
 * Divide un monto total entre Gasto Operativo y Retiro de Ysmael con precisión exacta al centavo.
 * Por defecto 50% / 50%. Si hay centavo impar, se asigna a Gasto Operativo para que la suma sea exacta.
 */
export function calcularDivisionGasolina(montoTotal, pctGastoOp = 50) {
  const total = Math.round((Number(montoTotal) || 0) * 100) / 100;
  if (total <= 0) {
    return { montoTotal: 0, montoGastoOp: 0, montoRetiroYsmael: 0 };
  }
  const pct = Math.min(100, Math.max(0, Number(pctGastoOp) || 0));
  const montoRetiroYsmael = Math.floor(total * ((100 - pct) / 100) * 100) / 100;
  const montoGastoOp = Math.round((total - montoRetiroYsmael) * 100) / 100;
  return {
    montoTotal: total,
    montoGastoOp,
    montoRetiroYsmael,
  };
}
