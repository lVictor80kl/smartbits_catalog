import {
  getCostoTotal,
  getCostoBaseConComision,
  getGastosExtraItems,
  tieneEnvioPagado,
} from './costos.js';
import { parseDecimalInput, parseTasaInput } from './numeros.js';
import {
  CATEGORIAS_GASTOS_DEFAULT,
  getCategoriaInfo,
  normalizarKeyCategoria,
} from './categoriasGastos.js';

const MS_DIA = 1000 * 60 * 60 * 24;
const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

export const UMBRALES_DEFAULT = {
  diasAtencion: 30,
  diasEstancada: 45,
  diasCritica: 75,
};

export const toNum = (val) => {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const n = parseDecimalInput(val);
  return Number.isFinite(n) ? n : 0;
};

export const round2 = (n) => Math.round(toNum(n) * 100) / 100;

/**
 * Parsea fechas provenientes de Firestore Timestamp, Date, ISO YYYY-MM-DD o string.
 * Para 'YYYY-MM-DD' usa fecha local (evita desfase de 1 día por UTC).
 */
export function parseFecha(val) {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val?.toDate === 'function') {
    const d = val.toDate();
    return isNaN(d?.getTime?.()) ? null : d;
  }
  if (typeof val === 'object' && typeof val.seconds === 'number') {
    const d = new Date(val.seconds * 1000);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const matchYmd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (matchYmd) {
      return new Date(Number(matchYmd[1]), Number(matchYmd[2]) - 1, Number(matchYmd[3]), 12, 0, 0);
    }
    const d = new Date(trimmed);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function getMonthKey(date) {
  if (!date) return null;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatMonthLabel(monthKey) {
  if (!monthKey || typeof monthKey !== 'string') return '-';
  const [y, m] = monthKey.split('-');
  const idx = Number(m) - 1;
  if (idx < 0 || idx > 11) return monthKey;
  return `${MESES_CORTOS[idx]} ${String(y).slice(-2)}`;
}

export function normalizarCpu(raw) {
  const s = String(raw || '').toLowerCase().trim();
  if (!s) return 'Sin especificar';
  if (/\b(apple|m1|m2|m3|m4)\b/.test(s) && /\bm[1-4]\b/.test(s)) return 'Apple M-Series';
  if (/snapdragon/.test(s)) return 'Qualcomm Snapdragon';
  if (/core\s*ultra/.test(s)) return 'Intel Core Ultra';
  if (/\bi9\b|core\s*9\b/.test(s)) return 'Intel Core i9';
  if (/\bi7\b|core\s*(?:7\b|i7)/.test(s)) return 'Intel Core i7';
  if (/\bi5\b|core\s*(?:5\b|i5)/.test(s)) return 'Intel Core i5';
  if (/\bi3\b|core\s*(?:3\b|i3)/.test(s)) return 'Intel Core i3';
  if (/ryzen\s*(?:ai\s*)?9|\br9\b/.test(s)) return 'AMD Ryzen 9';
  if (/ryzen\s*(?:ai\s*)?7|\br7\b/.test(s)) return 'AMD Ryzen 7';
  if (/ryzen\s*(?:ai\s*)?5|\br5\b/.test(s)) return 'AMD Ryzen 5';
  if (/ryzen\s*(?:ai\s*)?3|\br3\b/.test(s)) return 'AMD Ryzen 3';
  if (/celeron|pentium|processor\s*n\d{3}|n4\d{3}|n5\d{3}|n100|n150|n200/.test(s)) return 'Intel Celeron/Pentium';
  if (/athlon|a[4689]-|a1[02]-/.test(s)) return 'AMD Athlon/A-Series';
  if (/xeon/.test(s)) return 'Intel Xeon';
  return 'Otro CPU';
}

export function normalizarRam(raw) {
  const s = String(raw || '').toLowerCase();
  const m = s.match(/(\d+)\s*gb/);
  const gb = m ? Number(m[1]) : Number(s.replace(/[^\d]/g, ''));
  if (!gb || isNaN(gb)) return 'Sin especificar';
  if (gb <= 4) return '4 GB';
  if (gb <= 8) return '8 GB';
  if (gb <= 12) return '12 GB';
  if (gb <= 16) return '16 GB';
  if (gb <= 24) return '24 GB';
  return '32 GB+';
}

export function normalizarAlmacenamiento(raw) {
  const s = String(raw || '').toLowerCase().trim();
  if (!s) return 'Sin especificar';
  const match = s.match(/(\d+(?:[.,]\d+)?)\s*(tb|gb)/);
  if (!match) return 'Sin especificar';
  const num = parseFloat(match[1].replace(',', '.'));
  if (!Number.isFinite(num) || num <= 0) return 'Sin especificar';
  const gb = match[2] === 'tb' ? num * 1024 : num;
  if (gb <= 128) return '128 GB';
  if (gb <= 256) return '256 GB';
  if (gb <= 512) return '512 GB';
  if (gb <= 1024) return '1 TB';
  return '2 TB+';
}

export function clasificarGpu(raw) {
  const s = String(raw || '').toLowerCase().trim();
  if (!s) return 'Integrada';
  if (s.startsWith('dedicada:') || s.startsWith('dedicados:')) return 'GPU Dedicada';
  if (s.startsWith('integrada:') || s.startsWith('integrados:')) return 'Integrada';
  const esDedicada = /(rtx|gtx|geforce|nvidia|quadro|radeon\s*rx\s*\d|rx\s*\d{3,4}|radeon\s*pro|mx\d{3}|arc\s*a\d|t\d{3,4}\b|a\d{3,4}\b|dedicad)/.test(s);
  return esDedicada ? 'GPU Dedicada' : 'Integrada';
}

export const BANDAS_PRECIO = [
  { key: '<300', label: '< $300', min: 0, max: 299.99 },
  { key: '300-499', label: '$300 – $499', min: 300, max: 499.99 },
  { key: '500-799', label: '$500 – $799', min: 500, max: 799.99 },
  { key: '800+', label: '$800+', min: 800, max: Infinity },
];

export function obtenerBandaPrecio(precio) {
  const p = Number(precio) || 0;
  for (const b of BANDAS_PRECIO) {
    if (p >= b.min && p <= b.max) return b.label;
  }
  return '< $300';
}

export function calcularDiasEntre(fechaInicio, fechaFin) {
  const d1 = parseFecha(fechaInicio);
  const d2 = parseFecha(fechaFin);
  if (!d1 || !d2) return null;
  const diff = Math.floor((d2.getTime() - d1.getTime()) / MS_DIA);
  return Math.max(0, diff);
}

/**
 * Calcula rango de fechas [inicio, fin] según filtros y corte contable.
 */
export function resolverRangoFechas(filtros = {}, ahora = new Date()) {
  const {
    periodo = '6m',
    fechaDesde = '',
    fechaHasta = '',
    respetarCorte = true,
    fechaCorte = null,
  } = filtros;

  const finBase = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), 23, 59, 59, 999);
  let inicio = null;
  let fin = finBase;

  if (periodo === 'mes') {
    inicio = new Date(ahora.getFullYear(), ahora.getMonth(), 1, 0, 0, 0, 0);
  } else if (periodo === '3m') {
    inicio = new Date(ahora.getFullYear(), ahora.getMonth() - 2, 1, 0, 0, 0, 0);
  } else if (periodo === '6m') {
    inicio = new Date(ahora.getFullYear(), ahora.getMonth() - 5, 1, 0, 0, 0, 0);
  } else if (periodo === 'anio') {
    inicio = new Date(ahora.getFullYear(), 0, 1, 0, 0, 0, 0);
  } else if (periodo === 'personalizado') {
    const dDesde = parseFecha(fechaDesde);
    const dHasta = parseFecha(fechaHasta);
    if (dDesde) inicio = new Date(dDesde.getFullYear(), dDesde.getMonth(), dDesde.getDate(), 0, 0, 0, 0);
    if (dHasta) fin = new Date(dHasta.getFullYear(), dHasta.getMonth(), dHasta.getDate(), 23, 59, 59, 999);
  } else {
    // 'historico'
    inicio = null;
  }

  const corteDate = respetarCorte ? parseFecha(fechaCorte) : null;
  if (corteDate) {
    const corteInicio = new Date(corteDate.getFullYear(), corteDate.getMonth(), corteDate.getDate(), 0, 0, 0, 0);
    if (!inicio || corteInicio > inicio) {
      inicio = corteInicio;
    }
  }

  return { inicio, fin };
}

function estaEnRango(fecha, inicio, fin) {
  if (!fecha) return false;
  if (inicio && fecha < inicio) return false;
  if (fin && fecha > fin) return false;
  return true;
}

function normalizarMetodoPago(metodo) {
  const m = String(metodo || 'Efectivo $').trim();
  const low = m.toLowerCase();
  if (low.includes('zelle')) return 'Zelle';
  if (low.includes('binance') || low.includes('usdt')) return 'Binance / USDT';
  if (low.includes('pago móvil') || low.includes('pago movil')) return 'Pago Móvil';
  if (low.includes('transferencia')) return 'Transferencia Bs';
  if (low.includes('punto de venta')) return 'Punto de Venta';
  if (low.includes('zinli')) return 'Zinli';
  if (low.includes('paypal')) return 'PayPal';
  if (low.includes('efectivo') && low.includes('bs')) return 'Efectivo Bs';
  if (low.includes('efectivo')) return 'Efectivo $';
  return m || 'Otro';
}

function esMetodoBs(pago) {
  if (!pago) return false;
  if (pago.moneda === 'BS') return true;
  if (pago.moneda === 'USD') return false;
  const low = String(pago.metodo || '').toLowerCase();
  return low.includes('bs') || low.includes('móvil') || low.includes('movil') || low.includes('transferencia') || low.includes('punto de venta') || low.includes('venezuela');
}

/**
 * Unifica laptops vendidas, componentes vendidos y colección `ventas` sin duplicar.
 */
function construirRegistrosVenta({ laptops = [], componentes = [], ventas = [], gastosOperativos = [] }) {
  const laptopMap = new Map(laptops.map(l => [l.id, l]));
  const compMap = new Map(componentes.map(c => [c.id, c]));

  // Mapear gastos operativos postventa / garantía vinculados a un equipo o venta (sin doble conteo en utilidadNeta)
  const postventaPorLaptopId = new Map();
  const postventaPorVentaId = new Map();
  for (const g of gastosOperativos) {
    const montoG = Number(g.monto) || 0;
    if (montoG <= 0) continue;
    if (g.laptop_id) {
      postventaPorLaptopId.set(g.laptop_id, (postventaPorLaptopId.get(g.laptop_id) || 0) + montoG);
    } else if (g.venta_id) {
      postventaPorVentaId.set(g.venta_id, (postventaPorVentaId.get(g.venta_id) || 0) + montoG);
    }
  }

  const ventasPorLaptopId = new Map();
  const ventasPorCompId = new Map();
  const ventasSueltas = [];

  for (const v of ventas) {
    if (v.laptopId) {
      // Si hubiera múltiples notas para la misma laptop, conservar la más reciente o agregar como registro
      if (!ventasPorLaptopId.has(v.laptopId)) {
        ventasPorLaptopId.set(v.laptopId, v);
      } else {
        ventasSueltas.push(v);
      }
    } else if (v.componenteId) {
      if (!ventasPorCompId.has(v.componenteId)) {
        ventasPorCompId.set(v.componenteId, v);
      } else {
        ventasSueltas.push(v);
      }
    } else {
      ventasSueltas.push(v);
    }
  }

  const registros = [];

  // 1. Laptops vendidas
  for (const l of laptops) {
    const vDoc = ventasPorLaptopId.get(l.id);
    const fechaVenta = parseFecha(vDoc?.fecha || l.fecha_venta);
    if (!fechaVenta) continue;

    const costoReal = toNum(getCostoTotal(l)) || toNum(vDoc?.costo_total) || toNum(l.costo_total) || 0;
    const precioVenta = toNum(vDoc?.precio_venta_usd ?? vDoc?.monto_pagado_usd ?? l.precio_final_venta ?? l.monto_pagado_usd ?? l.precio);
    const precioLista = toNum(vDoc?.precio_total_usd ?? l.precio_total_usd ?? l.precio ?? precioVenta);
    const descuentoUsd = toNum(vDoc?.descuento_usd ?? l.descuento_usd);
    const descuentoPct = toNum(vDoc?.descuento_pct ?? l.descuento_pct ?? (precioLista > 0 && descuentoUsd > 0 ? (descuentoUsd / precioLista) * 100 : 0));
    const saldoPendiente = toNum(vDoc?.saldo_pendiente_usd ?? l.saldo_pendiente_usd);
    const ganancia = precioVenta - costoReal;
    const gastoPostventa = round2(
      (postventaPorLaptopId.get(l.id) || 0) + (vDoc?.id ? (postventaPorVentaId.get(vDoc.id) || 0) : 0)
    );
    const gananciaReal = ganancia - gastoPostventa;
    const diasInv = calcularDiasEntre(l.fecha_compra, fechaVenta);
    const diasTienda = l.fecha_disponible ? calcularDiasEntre(l.fecha_disponible, fechaVenta) : null;

    registros.push({
      id: vDoc?.id || l.id,
      itemId: l.id,
      tipo: 'laptop',
      modelo: l.modelo || l.item || vDoc?.modelo || 'Sin modelo',
      marca: l.marca || vDoc?.marca || 'Otra',
      cpuRaw: l.cpu || l.procesador || '',
      cpuFamilia: normalizarCpu(l.cpu || l.procesador),
      ramFamilia: normalizarRam(l.ram),
      almacenamientoFamilia: normalizarAlmacenamiento(l.almacenamiento),
      gpuTipo: clasificarGpu(l.gpu),
      fechaCompra: parseFecha(l.fecha_compra),
      fechaDisponible: parseFecha(l.fecha_disponible),
      fechaVenta,
      costoTotal: round2(costoReal),
      precioLista: round2(precioLista),
      precioVenta: round2(precioVenta),
      ganancia: round2(ganancia),
      gastoPostventa,
      gananciaReal: round2(gananciaReal),
      roiPct: costoReal > 0 ? round2((ganancia / costoReal) * 100) : 0,
      margenPct: precioVenta > 0 ? round2((ganancia / precioVenta) * 100) : 0,
      margenRealPct: precioVenta > 0 ? round2((gananciaReal / precioVenta) * 100) : 0,
      diasInv,
      diasTienda,
      gananciaPorDia: diasInv !== null ? round2(ganancia / Math.max(1, diasInv)) : null,
      descuentoUsd: round2(descuentoUsd),
      descuentoPct: round2(descuentoPct),
      aplicaDescuento: Boolean(vDoc?.aplica_descuento ?? l.aplica_descuento ?? descuentoUsd > 0),
      saldoPendienteUsd: round2(saldoPendiente),
      metodosPago: Array.isArray(vDoc?.metodos_pago) && vDoc.metodos_pago.length > 0
        ? vDoc.metodos_pago
        : (Array.isArray(l.metodos_pago) ? l.metodos_pago : []),
      tasaVenta: parseTasaInput(vDoc?.tasa_venta ?? l.tasa_venta ?? 0),
      cliente: vDoc?.cliente || l.cliente_venta || null,
      tieneEnvio: tieneEnvioPagado(l),
      rawItem: l,
    });
  }

  // 2. Componentes vendidos
  for (const c of componentes) {
    const vDoc = ventasPorCompId.get(c.id);
    const fechaVenta = parseFecha(vDoc?.fecha || c.fecha_venta);
    if (!fechaVenta) continue;

    const costoReal = toNum(getCostoTotal(c)) || toNum(vDoc?.costo_total) || toNum(c.costo_total) || 0;
    const precioVenta = toNum(vDoc?.precio_venta_usd ?? vDoc?.monto_pagado_usd ?? c.precio_final_venta ?? c.precio);
    const precioLista = toNum(vDoc?.precio_total_usd ?? c.precio_total_usd ?? c.precio ?? precioVenta);
    const descuentoUsd = toNum(vDoc?.descuento_usd ?? c.descuento_usd);
    const descuentoPct = toNum(vDoc?.descuento_pct ?? c.descuento_pct);
    const saldoPendiente = toNum(vDoc?.saldo_pendiente_usd ?? c.saldo_pendiente_usd);
    const ganancia = precioVenta - costoReal;
    const gastoPostventa = round2(vDoc?.id ? (postventaPorVentaId.get(vDoc.id) || 0) : 0);
    const gananciaReal = ganancia - gastoPostventa;
    const diasInv = calcularDiasEntre(c.fecha_compra, fechaVenta);

    registros.push({
      id: vDoc?.id || c.id,
      itemId: c.id,
      tipo: 'componente',
      modelo: c.nombre || vDoc?.modelo || 'Componente',
      marca: c.marca || 'Otra',
      cpuRaw: '',
      cpuFamilia: null,
      ramFamilia: null,
      almacenamientoFamilia: null,
      gpuTipo: null,
      fechaCompra: parseFecha(c.fecha_compra),
      fechaDisponible: parseFecha(c.fecha_disponible),
      fechaVenta,
      costoTotal: round2(costoReal),
      precioLista: round2(precioLista),
      precioVenta: round2(precioVenta),
      ganancia: round2(ganancia),
      gastoPostventa,
      gananciaReal: round2(gananciaReal),
      roiPct: costoReal > 0 ? round2((ganancia / costoReal) * 100) : 0,
      margenPct: precioVenta > 0 ? round2((ganancia / precioVenta) * 100) : 0,
      margenRealPct: precioVenta > 0 ? round2((gananciaReal / precioVenta) * 100) : 0,
      diasInv,
      diasTienda: null,
      gananciaPorDia: diasInv !== null ? round2(ganancia / Math.max(1, diasInv)) : null,
      descuentoUsd: round2(descuentoUsd),
      descuentoPct: round2(descuentoPct),
      aplicaDescuento: Boolean(vDoc?.aplica_descuento ?? descuentoUsd > 0),
      saldoPendienteUsd: round2(saldoPendiente),
      metodosPago: Array.isArray(vDoc?.metodos_pago) ? vDoc.metodos_pago : [],
      tasaVenta: parseTasaInput(vDoc?.tasa_venta ?? 0),
      cliente: vDoc?.cliente || null,
      tieneEnvio: tieneEnvioPagado(c),
      rawItem: c,
    });
  }

  // 3. Ventas en `ventas` cuyo laptopId/componenteId ya fue eliminado o es un servicio/venta manual
  for (const v of ventasSueltas) {
    if (v.laptopId && laptopMap.has(v.laptopId)) continue;
    if (v.componenteId && compMap.has(v.componenteId)) continue;
    const fechaVenta = parseFecha(v.fecha);
    if (!fechaVenta) continue;

    const tipo = v.es_componente ? 'componente' : (v.laptopId ? 'laptop' : 'otro');
    const costoReal = toNum(v.costo_total);
    const precioVenta = toNum(v.precio_venta_usd ?? v.monto_pagado_usd);
    const precioLista = toNum(v.precio_total_usd ?? precioVenta);
    const descuentoUsd = toNum(v.descuento_usd);
    const descuentoPct = toNum(v.descuento_pct);
    const ganancia = v.ganancia !== undefined ? toNum(v.ganancia) : (precioVenta - costoReal);
    const gastoPostventa = round2(
      (v.laptopId ? (postventaPorLaptopId.get(v.laptopId) || 0) : 0) +
      (v.id ? (postventaPorVentaId.get(v.id) || 0) : 0)
    );
    const gananciaReal = ganancia - gastoPostventa;

    registros.push({
      id: v.id,
      itemId: v.laptopId || v.componenteId || v.id,
      tipo,
      modelo: v.modelo || v.descripcion || 'Venta registrada',
      marca: v.marca || 'Otra',
      cpuRaw: '',
      cpuFamilia: null,
      ramFamilia: null,
      almacenamientoFamilia: null,
      gpuTipo: null,
      fechaCompra: null,
      fechaDisponible: null,
      fechaVenta,
      costoTotal: round2(costoReal),
      precioLista: round2(precioLista),
      precioVenta: round2(precioVenta),
      ganancia: round2(ganancia),
      gastoPostventa,
      gananciaReal: round2(gananciaReal),
      roiPct: costoReal > 0 ? round2((ganancia / costoReal) * 100) : 0,
      margenPct: precioVenta > 0 ? round2((ganancia / precioVenta) * 100) : 0,
      margenRealPct: precioVenta > 0 ? round2((gananciaReal / precioVenta) * 100) : 0,
      diasInv: null,
      diasTienda: null,
      gananciaPorDia: null,
      descuentoUsd: round2(descuentoUsd),
      descuentoPct: round2(descuentoPct),
      aplicaDescuento: Boolean(v.aplica_descuento ?? descuentoUsd > 0),
      saldoPendienteUsd: round2(Number(v.saldo_pendiente_usd) || 0),
      metodosPago: Array.isArray(v.metodos_pago) ? v.metodos_pago : [],
      tasaVenta: parseTasaInput(v.tasa_venta ?? 0),
      cliente: v.cliente || null,
      tieneEnvio: true,
      rawItem: v,
    });
  }

  return registros;
}

function agruparDimension(registros, keyFn) {
  const mapa = new Map();
  for (const r of registros) {
    const key = keyFn(r);
    if (!key) continue;
    if (!mapa.has(key)) {
      mapa.set(key, {
        name: key,
        unidades: 0,
        ingresos: 0,
        costo: 0,
        ganancia: 0,
        gastoPostventa: 0,
        gananciaReal: 0,
        sumaDias: 0,
        conDias: 0,
      });
    }
    const g = mapa.get(key);
    g.unidades += 1;
    g.ingresos += r.precioVenta;
    g.costo += r.costoTotal;
    g.ganancia += r.ganancia;
    g.gastoPostventa += Number(r.gastoPostventa) || 0;
    g.gananciaReal += (r.gananciaReal !== undefined ? Number(r.gananciaReal) : r.ganancia);
    if (r.diasInv !== null) {
      g.sumaDias += r.diasInv;
      g.conDias += 1;
    }
  }

  return Array.from(mapa.values())
    .map(g => {
      const diasProm = g.conDias > 0 ? Math.round(g.sumaDias / g.conDias) : null;
      const roiPct = g.costo > 0 ? (g.ganancia / g.costo) * 100 : 0;
      const gananciaProm = g.unidades > 0 ? g.ganancia / g.unidades : 0;
      const gananciaPorDia = diasProm !== null ? gananciaProm / Math.max(1, diasProm) : null;
      return {
        name: g.name,
        unidades: g.unidades,
        ingresos: round2(g.ingresos),
        costo: round2(g.costo),
        ganancia: round2(g.ganancia),
        gastoPostventa: round2(g.gastoPostventa),
        gananciaReal: round2(g.gananciaReal),
        margenRealPct: g.ingresos > 0 ? round2((g.gananciaReal / g.ingresos) * 100) : 0,
        gananciaProm: round2(gananciaProm),
        roiPct: round2(roiPct),
        diasProm,
        gananciaPorDia: gananciaPorDia !== null ? round2(gananciaPorDia) : null,
      };
    })
    .sort((a, b) => b.ganancia - a.ganancia);
}

/**
 * Motor principal de Inteligencia de Ventas para Smartbits.
 */
export function calcularInteligenciaVentas({
  laptops = [],
  componentes = [],
  ventas = [],
  gastosOperativos = [],
  categoriasGastos = CATEGORIAS_GASTOS_DEFAULT,
  filtros = {},
  umbrales = UMBRALES_DEFAULT,
  ahora = new Date(),
} = {}) {
  const u = { ...UMBRALES_DEFAULT, ...umbrales };
  const alcance = filtros.alcance || 'todos';
  const { inicio, fin } = resolverRangoFechas(filtros, ahora);

  // 1. Filtrar inventario y compras por alcance
  const laptopsIncluidas = alcance === 'componentes' ? [] : laptops;
  const componentesIncluidos = alcance === 'laptops' ? [] : componentes;
  const itemsAlcance = [
    ...laptopsIncluidas.map(l => ({ ...l, _tipo: 'laptop', _nombre: l.modelo || l.item || 'Laptop' })),
    ...componentesIncluidos.map(c => ({ ...c, _tipo: 'componente', _nombre: c.nombre || 'Componente' })),
  ];

  // 2. Unificar ventas y aplicar alcance
  const todasVentasUnificadas = construirRegistrosVenta({ laptops, componentes, ventas, gastosOperativos }).filter(r => {
    if (alcance === 'laptops') return r.tipo === 'laptop';
    if (alcance === 'componentes') return r.tipo === 'componente';
    return true;
  });

  const ventasPeriodo = todasVentasUnificadas.filter(r => estaEnRango(r.fechaVenta, inicio, fin));

  // 3. Gastos operativos en el periodo (en USD) y desglose por categoría
  const gastosPeriodo = gastosOperativos.filter(g => estaEnRango(parseFecha(g.fecha), inicio, fin));
  const totalGastosOp = round2(gastosPeriodo.reduce((acc, g) => acc + (Number(g.monto) || 0), 0));

  const gastosCatMap = new Map();
  for (const g of gastosPeriodo) {
    const montoG = Number(g.monto) || 0;
    if (montoG <= 0) continue;
    const key = normalizarKeyCategoria(g.categoria);
    const info = getCategoriaInfo(key, categoriasGastos);
    if (!gastosCatMap.has(info.key)) {
      gastosCatMap.set(info.key, {
        key: info.key,
        label: info.label,
        color: info.color || '#64748b',
        totalUsd: 0,
        cantidad: 0,
      });
    }
    const entry = gastosCatMap.get(info.key);
    entry.totalUsd += montoG;
    entry.cantidad += 1;
  }

  // 4. Compras de inventario por fecha_compra (con getCostoTotal)
  const comprasPeriodoItems = itemsAlcance.filter(item => estaEnRango(parseFecha(item.fecha_compra), inicio, fin));
  const inversionComprasPeriodo = round2(comprasPeriodoItems.reduce((acc, item) => acc + getCostoTotal(item), 0));

  // 5. KPIs principales
  const ingresos = round2(ventasPeriodo.reduce((acc, v) => acc + v.precioVenta, 0));
  const costoVentas = round2(ventasPeriodo.reduce((acc, v) => acc + v.costoTotal, 0));
  const gananciaBruta = round2(ventasPeriodo.reduce((acc, v) => acc + v.ganancia, 0));
  const utilidadNeta = round2(gananciaBruta - totalGastosOp);
  const unidadesVendidas = ventasPeriodo.length;
  const roiPct = costoVentas > 0 ? round2((gananciaBruta / costoVentas) * 100) : 0;
  const margenBrutoPct = ingresos > 0 ? round2((gananciaBruta / ingresos) * 100) : 0;
  const margenNetoPct = ingresos > 0 ? round2((utilidadNeta / ingresos) * 100) : 0;
  const ticketPromedio = unidadesVendidas > 0 ? round2(ingresos / unidadesVendidas) : 0;
  const gananciaPromedio = unidadesVendidas > 0 ? round2(gananciaBruta / unidadesVendidas) : 0;

  const ventasConDias = ventasPeriodo.filter(v => v.diasInv !== null);
  const diasPromedioInv = ventasConDias.length > 0
    ? Math.round(ventasConDias.reduce((acc, v) => acc + v.diasInv, 0) / ventasConDias.length)
    : 0;
  const gananciaPorDiaPromedio = ventasConDias.length > 0
    ? round2(ventasConDias.reduce((acc, v) => acc + (v.gananciaPorDia || 0), 0) / ventasConDias.length)
    : 0;

  const gastosPorCategoria = Array.from(gastosCatMap.values())
    .map((c) => ({
      ...c,
      totalUsd: round2(c.totalUsd),
      promedioUsd: c.cantidad > 0 ? round2(c.totalUsd / c.cantidad) : 0,
      pctDelTotal: totalGastosOp > 0 ? round2((c.totalUsd / totalGastosOp) * 100) : 0,
      pctDeIngresos: ingresos > 0 ? round2((c.totalUsd / ingresos) * 100) : 0,
    }))
    .sort((a, b) => b.totalUsd - a.totalUsd);

  // 6. Serie Mensual Contable (Ingresos, Ganancia Bruta, Gastos Op, Utilidad Neta, Compras)
  const mesesMap = new Map();
  const ensureMes = (key) => {
    if (!key) return null;
    if (!mesesMap.has(key)) {
      mesesMap.set(key, {
        key,
        label: formatMonthLabel(key),
        ingresos: 0,
        costoVentas: 0,
        gananciaBruta: 0,
        gastosOp: 0,
        utilidadNeta: 0,
        unidadesVendidas: 0,
        comprasUsd: 0,
        unidadesCompradas: 0,
      });
    }
    return mesesMap.get(key);
  };

  for (const v of ventasPeriodo) {
    const m = ensureMes(getMonthKey(v.fechaVenta));
    if (!m) continue;
    m.ingresos += v.precioVenta;
    m.costoVentas += v.costoTotal;
    m.gananciaBruta += v.ganancia;
    m.unidadesVendidas += 1;
  }

  for (const g of gastosPeriodo) {
    const m = ensureMes(getMonthKey(parseFecha(g.fecha)));
    if (!m) continue;
    m.gastosOp += Number(g.monto) || 0;
  }

  for (const item of comprasPeriodoItems) {
    const m = ensureMes(getMonthKey(parseFecha(item.fecha_compra)));
    if (!m) continue;
    m.comprasUsd += getCostoTotal(item);
    m.unidadesCompradas += 1;
  }

  // Asegurar que el mes actual y el mes anterior existan si están dentro del rango para calcular MoM
  const mesActualKey = getMonthKey(ahora);
  const mesAnteriorDate = new Date(ahora.getFullYear(), ahora.getMonth() - 1, 15);
  const mesAnteriorKey = getMonthKey(mesAnteriorDate);

  const serieMensual = Array.from(mesesMap.values())
    .sort((a, b) => a.key.localeCompare(b.key))
    .map(m => ({
      ...m,
      ingresos: round2(m.ingresos),
      costoVentas: round2(m.costoVentas),
      gananciaBruta: round2(m.gananciaBruta),
      gastosOp: round2(m.gastosOp),
      utilidadNeta: round2(m.gananciaBruta - m.gastosOp),
      comprasUsd: round2(m.comprasUsd),
    }));

  const mejorMesIngresos = serieMensual.length > 0
    ? serieMensual.reduce((best, cur) => (cur.ingresos > best.ingresos ? cur : best), serieMensual[0])
    : null;
  const mejorMesGanancia = serieMensual.length > 0
    ? serieMensual.reduce((best, cur) => (cur.gananciaBruta > best.gananciaBruta ? cur : best), serieMensual[0])
    : null;
  const mejorMesUnidades = serieMensual.length > 0
    ? serieMensual.reduce((best, cur) => (cur.unidadesVendidas > best.unidadesVendidas ? cur : best), serieMensual[0])
    : null;
  const mesMayorCompra = serieMensual.length > 0
    ? serieMensual.reduce((best, cur) => (cur.comprasUsd > best.comprasUsd ? cur : best), serieMensual[0])
    : null;

  // 7. Crecimiento MoM (siempre calculado sobre los datos con respeto al corte para el mes actual vs anterior)
  const ventasCorte = todasVentasUnificadas.filter(r => {
    const corteDate = filtros.respetarCorte ? parseFecha(filtros.fechaCorte) : null;
    return !corteDate || r.fechaVenta >= new Date(corteDate.getFullYear(), corteDate.getMonth(), corteDate.getDate());
  });
  const gastosCorte = gastosOperativos.filter(g => {
    const f = parseFecha(g.fecha);
    if (!f) return false;
    const corteDate = filtros.respetarCorte ? parseFecha(filtros.fechaCorte) : null;
    return !corteDate || f >= new Date(corteDate.getFullYear(), corteDate.getMonth(), corteDate.getDate());
  });

  const resumenMes = (mKey) => {
    const vs = ventasCorte.filter(v => getMonthKey(v.fechaVenta) === mKey);
    const gs = gastosCorte.filter(g => getMonthKey(parseFecha(g.fecha)) === mKey);
    const ing = vs.reduce((a, v) => a + v.precioVenta, 0);
    const gan = vs.reduce((a, v) => a + v.ganancia, 0);
    const gop = gs.reduce((a, g) => a + (Number(g.monto) || 0), 0);
    return {
      key: mKey,
      label: formatMonthLabel(mKey),
      ingresos: round2(ing),
      gananciaBruta: round2(gan),
      gastosOp: round2(gop),
      utilidadNeta: round2(gan - gop),
      unidades: vs.length,
    };
  };

  const mesActualData = resumenMes(mesActualKey);
  const mesAnteriorData = resumenMes(mesAnteriorKey);

  const pctCambio = (actual, anterior) => {
    if (anterior <= 0) return actual > 0 ? 100 : 0;
    return round2(((actual - anterior) / anterior) * 100);
  };

  const ingresosMoMPct = pctCambio(mesActualData.ingresos, mesAnteriorData.ingresos);
  const gananciaMoMPct = pctCambio(mesActualData.gananciaBruta, mesAnteriorData.gananciaBruta);
  const unidadesMoMPct = pctCambio(mesActualData.unidades, mesAnteriorData.unidades);
  const tendencia = ingresosMoMPct >= 5 ? 'creciendo' : ingresosMoMPct <= -5 ? 'bajando' : 'estable';

  // 8. Proyecciones (Run-Rate mes actual + Proyección mes próximo)
  const diasDelMes = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 0).getDate();
  const diasTranscurridos = Math.max(1, ahora.getDate());
  const factorRunRate = diasDelMes / diasTranscurridos;

  const runRateMesActual = {
    diasTranscurridos,
    diasDelMes,
    ingresosProyectados: round2(mesActualData.ingresos * factorRunRate),
    gananciaProyectada: round2(mesActualData.gananciaBruta * factorRunRate),
    unidadesProyectadas: Math.round(mesActualData.unidades * factorRunRate),
  };

  // Últimos 3 meses cerrados (antes del mes actual)
  const ultimos3Cerrados = [];
  for (let i = 1; i <= 3; i++) {
    const d = new Date(ahora.getFullYear(), ahora.getMonth() - i, 15);
    const r = resumenMes(getMonthKey(d));
    if (r.ingresos > 0 || r.unidades > 0) ultimos3Cerrados.push(r);
  }
  const baseMeses = ultimos3Cerrados.length;
  const proximoMes = baseMeses > 0
    ? {
        ingresosEstimados: round2(ultimos3Cerrados.reduce((a, m) => a + m.ingresos, 0) / baseMeses),
        gananciaEstimada: round2(ultimos3Cerrados.reduce((a, m) => a + m.gananciaBruta, 0) / baseMeses),
        unidadesEstimadas: round2(ultimos3Cerrados.reduce((a, m) => a + m.unidades, 0) / baseMeses),
        baseMeses,
      }
    : {
        ingresosEstimados: runRateMesActual.ingresosProyectados,
        gananciaEstimada: runRateMesActual.gananciaProyectada,
        unidadesEstimadas: runRateMesActual.unidadesProyectadas,
        baseMeses: 0,
      };

  // 9. Punto de Equilibrio (mes actual)
  const gananciaPromRef = gananciaPromedio > 0
    ? gananciaPromedio
    : (mesActualData.unidades > 0 ? mesActualData.gananciaBruta / mesActualData.unidades : 0);
  const unidadesNecesarias = mesActualData.gastosOp > 0 && gananciaPromRef > 0
    ? Math.ceil(mesActualData.gastosOp / gananciaPromRef)
    : 0;
  const pctCubierto = mesActualData.gastosOp > 0
    ? round2((mesActualData.gananciaBruta / mesActualData.gastosOp) * 100)
    : (mesActualData.gananciaBruta > 0 ? 100 : 0);

  const puntoEquilibrio = {
    gastosOpMesActual: mesActualData.gastosOp,
    gananciaBrutaMesActual: mesActualData.gananciaBruta,
    gananciaPromedioUnidad: round2(gananciaPromRef),
    unidadesNecesarias,
    unidadesVendidasMesActual: mesActualData.unidades,
    unidadesFaltantes: Math.max(0, unidadesNecesarias - mesActualData.unidades),
    porcentajeCubierto: Math.min(999, pctCubierto),
    superado: mesActualData.gastosOp > 0 ? mesActualData.gananciaBruta >= mesActualData.gastosOp : mesActualData.gananciaBruta > 0,
  };

  // 10. Balance Compras vs Ventas
  const ratioComprasSobreVentas = ingresos > 0 ? round2((inversionComprasPeriodo / ingresos) * 100) : 0;
  const estadoBalance = inversionComprasPeriodo === 0 && ingresos > 0
    ? 'descapitalizando'
    : ratioComprasSobreVentas > 110
      ? 'sobrecomprando'
      : ratioComprasSobreVentas < 45 && ingresos > 0
        ? 'descapitalizando'
        : 'equilibrado';

  // 11. Inventario activo & Aging & Costos de importación
  const disponibles = itemsAlcance.filter(i => i.disponibilidad === 'Disponible');
  const comingSoon = itemsAlcance.filter(i => i.disponibilidad === 'Coming soon');
  const activos = [...disponibles, ...comingSoon];

  const capitalDisponible = round2(disponibles.reduce((a, i) => a + getCostoTotal(i), 0));
  const capitalComingSoon = round2(comingSoon.reduce((a, i) => a + getCostoTotal(i), 0));
  const capitalTotalActivo = round2(capitalDisponible + capitalComingSoon);

  // Cobertura de stock (Runway)
  const ritmoVentasMensual = baseMeses > 0
    ? round2(ultimos3Cerrados.reduce((a, m) => a + m.unidades, 0) / baseMeses)
    : round2(runRateMesActual.unidadesProyectadas || unidadesVendidas);
  const mesesCobertura = ritmoVentasMensual > 0 ? round2(disponibles.length / ritmoVentasMensual) : null;

  // Aging buckets sobre stock Disponible
  const buckets = [
    { key: 'sano', label: `0–${u.diasAtencion - 1} días`, estado: 'Sano', color: '#10b981', unidades: 0, capitalUsd: 0 },
    { key: 'atencion', label: `${u.diasAtencion}–${u.diasEstancada - 1} días`, estado: 'Atención', color: '#f59e0b', unidades: 0, capitalUsd: 0 },
    { key: 'estancada', label: `${u.diasEstancada}–${u.diasCritica - 1} días`, estado: 'Estancada', color: '#f97316', unidades: 0, capitalUsd: 0 },
    { key: 'critica', label: `${u.diasCritica}+ días`, estado: 'Crítica', color: '#ef4444', unidades: 0, capitalUsd: 0 },
  ];

  const equiposEstancados = [];
  for (const item of disponibles) {
    const fechaRef = item.fecha_disponible || item.fecha_compra || item.creadoEn;
    const dias = calcularDiasEntre(fechaRef, ahora) ?? 0;
    const costo = round2(getCostoTotal(item));
    const precioActual = round2(Number(item.en_oferta && item.precio_oferta ? item.precio_oferta : item.precio) || 0);

    let bucketIdx = 0;
    let nivel = 'sano';
    if (dias >= u.diasCritica) {
      bucketIdx = 3;
      nivel = 'critica';
    } else if (dias >= u.diasEstancada) {
      bucketIdx = 2;
      nivel = 'estancada';
    } else if (dias >= u.diasAtencion) {
      bucketIdx = 1;
      nivel = 'atencion';
    }

    buckets[bucketIdx].unidades += 1;
    buckets[bucketIdx].capitalUsd = round2(buckets[bucketIdx].capitalUsd + costo);

    if (dias >= u.diasAtencion) {
      // Precio sugerido de liquidación: costo + 12% si es estancada, costo + 5% si es crítica (nunca mayor que precio actual si existe)
      const margenSugerido = nivel === 'critica' ? 1.05 : nivel === 'estancada' ? 1.12 : 1.18;
      let precioSugerido = costo > 0 ? Math.round(costo * margenSugerido) : 0;
      if (precioActual > 0 && precioSugerido > precioActual) {
        precioSugerido = Math.max(Math.ceil(costo), Math.round(precioActual * 0.92));
      }
      equiposEstancados.push({
        id: item.id,
        tipo: item._tipo,
        nombre: item._nombre,
        marca: item.marca || 'Otra',
        dias,
        usaFechaDisponible: Boolean(item.fecha_disponible),
        nivel,
        costoTotal: costo,
        pisoCosto: costo,
        precioActual,
        enOferta: Boolean(item.en_oferta),
        precioSugeridoLiquidacion: precioSugerido,
        editPath: item._tipo === 'laptop' ? `/admin/edit/${item.id}` : `/admin/components/edit/${item.id}`,
      });
    }
  }
  equiposEstancados.sort((a, b) => b.dias - a.dias);

  const agingBuckets = buckets.map(b => ({
    ...b,
    pctCapital: capitalDisponible > 0 ? round2((b.capitalUsd / capitalDisponible) * 100) : 0,
  }));

  // Desglose de Costos de Importación (sobre equipos comprados en periodo o todos los activos + vendidos del periodo)
  const itemsParaCostos = comprasPeriodoItems.length > 0 ? comprasPeriodoItems : activos;
  let sumCostoBase = 0;
  let sumComisiones = 0;
  let sumEnvios = 0;
  let sumExtras = 0;

  for (const item of itemsParaCostos) {
    const baseConCom = getCostoBaseConComision(item);
    let base = Number(item.precio_ebay ?? item.costo_compra ?? 0);
    if (Array.isArray(item.pagos_compra) && item.pagos_compra.length > 0) {
      const s = item.pagos_compra.reduce((acc, p) => acc + (Number(p.monto) || 0), 0);
      if (s > 0) base = s;
    }
    const com = Math.max(0, baseConCom - base);
    const gastosArr = getGastosExtraItems(item);
    let env = 0;
    let ext = 0;
    if (gastosArr.length > 0) {
      for (const g of gastosArr) {
        const m = Number(g.monto_usd) || 0;
        if (g.tipo === 'envio') env += m;
        else ext += m;
      }
    } else {
      env = Number(item.envio_usd ?? 0);
      ext = Number(item.costos_adicionales ?? item.gastos_adicionales ?? 0);
    }

    sumCostoBase += base;
    sumComisiones += com;
    sumEnvios += env;
    sumExtras += ext;
  }

  const totalCostosDesglose = sumCostoBase + sumComisiones + sumEnvios + sumExtras;
  const costosImportacion = {
    costoBase: round2(sumCostoBase),
    comisiones: round2(sumComisiones),
    envios: round2(sumEnvios),
    extras: round2(sumExtras),
    total: round2(totalCostosDesglose),
    pctComisiones: totalCostosDesglose > 0 ? round2((sumComisiones / totalCostosDesglose) * 100) : 0,
    pctEnvios: totalCostosDesglose > 0 ? round2((sumEnvios / totalCostosDesglose) * 100) : 0,
    pctExtras: totalCostosDesglose > 0 ? round2((sumExtras / totalCostosDesglose) * 100) : 0,
    pctOcultoTotal: totalCostosDesglose > 0 ? round2(((sumComisiones + sumEnvios + sumExtras) / totalCostosDesglose) * 100) : 0,
  };

  // Equipos sin costos completos
  const sinEnvioActivos = disponibles.filter(i => !tieneEnvioPagado(i));
  const sinCostoBase = activos.filter(i => getCostoTotal(i) <= 0);

  // 12. Catálogo & Specs (principalmente sobre laptops vendidas, o todos si marca/banda)
  const ventasLaptops = ventasPeriodo.filter(v => v.tipo === 'laptop');
  const porMarca = agruparDimension(ventasPeriodo, v => v.marca || 'Otra');
  const porCpu = agruparDimension(ventasLaptops, v => v.cpuFamilia);
  const porRam = agruparDimension(ventasLaptops, v => v.ramFamilia);
  const porAlmacenamiento = agruparDimension(ventasLaptops, v => v.almacenamientoFamilia);
  const porGpu = agruparDimension(ventasLaptops, v => v.gpuTipo);

  // Bandas de precio + stock actual por banda (para detector de huecos)
  const stockPorBanda = new Map(BANDAS_PRECIO.map(b => [b.label, { disponible: 0, comingSoon: 0 }]));
  for (const item of activos) {
    const p = Number(item.en_oferta && item.precio_oferta ? item.precio_oferta : item.precio) || 0;
    const bLabel = obtenerBandaPrecio(p);
    const entry = stockPorBanda.get(bLabel);
    if (entry) {
      if (item.disponibilidad === 'Disponible') entry.disponible += 1;
      else entry.comingSoon += 1;
    }
  }
  const porBandaRaw = agruparDimension(ventasPeriodo, v => obtenerBandaPrecio(v.precioVenta));
  const porBandaPrecio = BANDAS_PRECIO.map(b => {
    const found = porBandaRaw.find(x => x.name === b.label) || {
      name: b.label,
      unidades: 0,
      ingresos: 0,
      costo: 0,
      ganancia: 0,
      gananciaProm: 0,
      roiPct: 0,
      diasProm: null,
      gananciaPorDia: null,
    };
    const st = stockPorBanda.get(b.label) || { disponible: 0, comingSoon: 0 };
    return {
      ...found,
      stockDisponible: st.disponible,
      stockComingSoon: st.comingSoon,
    };
  });

  const topRentables = [...ventasPeriodo].sort((a, b) => b.ganancia - a.ganancia).slice(0, 8);
  const topRapidas = [...ventasPeriodo]
    .filter(v => v.gananciaPorDia !== null)
    .sort((a, b) => (b.gananciaPorDia || 0) - (a.gananciaPorDia || 0))
    .slice(0, 8);

  // 13. Comercial: Pagos, Monedas, Descuentos, Cuentas por Cobrar, Clientes
  let usdTotal = 0;
  let bsEnUsdTotal = 0;
  const metodosMap = new Map();

  for (const v of ventasPeriodo) {
    if (Array.isArray(v.metodosPago) && v.metodosPago.length > 0) {
      for (const p of v.metodosPago) {
        if (!p || typeof p !== 'object') continue;
        const esBs = esMetodoBs(p);
        const montoUsd = toNum(p.montoUSD) || (esBs
          ? (v.tasaVenta > 0 ? toNum(p.monto) / v.tasaVenta : 0)
          : toNum(p.monto));
        if (montoUsd <= 0) continue;
        if (esBs) bsEnUsdTotal += montoUsd;
        else usdTotal += montoUsd;

        const nombre = normalizarMetodoPago(p.metodo);
        if (!metodosMap.has(nombre)) {
          metodosMap.set(nombre, { metodo: nombre, moneda: esBs ? 'BS' : 'USD', montoUsd: 0, transacciones: 0 });
        }
        const entry = metodosMap.get(nombre);
        entry.montoUsd += montoUsd;
        entry.transacciones += 1;
      }
    } else if (v.precioVenta > 0) {
      // Fallback cuando una venta antigua no tiene desglose de métodos
      usdTotal += v.precioVenta;
      const nombre = 'Sin desglose (USD)';
      if (!metodosMap.has(nombre)) {
        metodosMap.set(nombre, { metodo: nombre, moneda: 'USD', montoUsd: 0, transacciones: 0 });
      }
      const entry = metodosMap.get(nombre);
      entry.montoUsd += v.precioVenta;
      entry.transacciones += 1;
    }
  }

  const totalPagosRegistrados = usdTotal + bsEnUsdTotal;
  const mixMoneda = {
    usdTotal: round2(usdTotal),
    bsEnUsdTotal: round2(bsEnUsdTotal),
    pctUsd: totalPagosRegistrados > 0 ? round2((usdTotal / totalPagosRegistrados) * 100) : 0,
    pctBs: totalPagosRegistrados > 0 ? round2((bsEnUsdTotal / totalPagosRegistrados) * 100) : 0,
  };

  const porMetodoPago = Array.from(metodosMap.values())
    .map(m => ({
      ...m,
      montoUsd: round2(m.montoUsd),
      pct: totalPagosRegistrados > 0 ? round2((m.montoUsd / totalPagosRegistrados) * 100) : 0,
    }))
    .sort((a, b) => b.montoUsd - a.montoUsd);

  // Descuentos
  const ventasConDesc = ventasPeriodo.filter(v => v.descuentoUsd > 0);
  const totalDescuentoUsd = round2(ventasConDesc.reduce((a, v) => a + v.descuentoUsd, 0));
  const totalPrecioLista = round2(ventasPeriodo.reduce((a, v) => a + v.precioLista, 0));
  const descuentoPromedioPct = ventasConDesc.length > 0
    ? round2(ventasConDesc.reduce((a, v) => a + v.descuentoPct, 0) / ventasConDesc.length)
    : 0;
  const margenSinDescuentos = totalPrecioLista > 0 ? ((gananciaBruta + totalDescuentoUsd) / totalPrecioLista) * 100 : 0;
  const impactoMargenPts = round2(Math.max(0, margenSinDescuentos - margenBrutoPct));

  const descuentos = {
    totalDescuentoUsd,
    ventasConDescuento: ventasConDesc.length,
    pctVentasConDescuento: unidadesVendidas > 0 ? round2((ventasConDesc.length / unidadesVendidas) * 100) : 0,
    descuentoPromedioPct,
    impactoMargenPts,
  };

  // Cuentas por cobrar (sobre todas las ventas respetando corte, porque una deuda pendiente sigue activa)
  const ventasPendientes = ventasCorte.filter(v => v.saldoPendienteUsd > 0.01);
  const cuentasPorCobrar = {
    totalPendienteUsd: round2(ventasPendientes.reduce((a, v) => a + v.saldoPendienteUsd, 0)),
    cantidadVentas: ventasPendientes.length,
    lista: ventasPendientes.slice(0, 10).map(v => ({
      id: v.id,
      modelo: v.modelo,
      cliente: v.cliente?.nombre || 'Cliente sin nombre',
      telefono: v.cliente?.telefono || '',
      saldoPendienteUsd: v.saldoPendienteUsd,
      fechaVenta: v.fechaVenta,
    })),
  };

  // Clientes recurrentes
  const clientesMap = new Map();
  for (const v of ventasPeriodo) {
    const cli = v.cliente;
    const esStr = typeof cli === 'string';
    const cedula = esStr ? '' : String(cli?.cedula || '').trim().toUpperCase();
    const tlf = esStr ? '' : String(cli?.telefono || '').replace(/[^\d]/g, '');
    const nombre = esStr ? cli.trim() : String(cli?.nombre || '').trim();
    const key = cedula || tlf || nombre.toLowerCase();
    if (!key) continue;
    if (!clientesMap.has(key)) {
      clientesMap.set(key, {
        key,
        nombre: nombre || cedula || tlf,
        cedula,
        telefono: v.cliente?.telefono || '',
        compras: 0,
        totalGastado: 0,
        gananciaGenerada: 0,
      });
    }
    const c = clientesMap.get(key);
    if (!c.nombre && nombre) c.nombre = nombre;
    c.compras += 1;
    c.totalGastado += v.precioVenta;
    c.gananciaGenerada += v.ganancia;
  }

  const listaClientes = Array.from(clientesMap.values())
    .map(c => ({
      ...c,
      totalGastado: round2(c.totalGastado),
      gananciaGenerada: round2(c.gananciaGenerada),
    }))
    .sort((a, b) => b.totalGastado - a.totalGastado);

  const clientesRecurrentes = listaClientes.filter(c => c.compras > 1);
  const ingresosRecurrentes = clientesRecurrentes.reduce((a, c) => a + c.totalGastado, 0);
  const clientes = {
    unicos: listaClientes.length,
    recurrentes: clientesRecurrentes.length,
    pctIngresosRecurrentes: ingresos > 0 ? round2((ingresosRecurrentes / ingresos) * 100) : 0,
    topClientes: listaClientes.slice(0, 8),
  };

  // 14. Generar Tarjetas de Inteligencia Accionables (4 categorías)
  const tarjetasInteligencia = construirTarjetasInteligencia({
    kpis: { ingresos, gananciaBruta, gastosOperativos: totalGastosOp, utilidadNeta, unidadesVendidas, diasPromedioInv, gananciaPorDiaPromedio },
    contable: {
      mejorMesIngresos,
      mejorMesGanancia,
      mesMayorCompra,
      crecimientoMoM: { mesActual: mesActualData, mesAnterior: mesAnteriorData, ingresosPct: ingresosMoMPct, gananciaPct: gananciaMoMPct, unidadesPct: unidadesMoMPct, tendencia },
      proyecciones: { runRateMesActual, proximoMes },
      puntoEquilibrio,
      balanceComprasVentas: { comprasPeriodo: inversionComprasPeriodo, ventasPeriodo: ingresos, ratioComprasSobreVentas, estado: estadoBalance },
      coberturaStock: { unidadesDisponibles: disponibles.length, ritmoVentasMensual, mesesCobertura },
      gastosPorCategoria,
    },
    catalogo: { porMarca, porCpu, porBandaPrecio },
    inventario: {
      disponibles: disponibles.length,
      comingSoon: comingSoon.length,
      capitalDisponible,
      equiposEstancados,
      costosImportacion,
      sinEnvioActivosCount: sinEnvioActivos.length,
      sinCostoBaseCount: sinCostoBase.length,
    },
    comercial: { mixMoneda, porMetodoPago, descuentos, cuentasPorCobrar, clientes },
    umbrales: u,
  });

  return {
    rango: { inicio, fin },
    umbrales: u,
    kpis: {
      ingresos,
      costoVentas,
      gananciaBruta,
      gastosOperativos: totalGastosOp,
      utilidadNeta,
      roiPct,
      margenBrutoPct,
      margenNetoPct,
      unidadesVendidas,
      ticketPromedio,
      gananciaPromedio,
      diasPromedioInv,
      gananciaPorDiaPromedio,
      inversionComprasPeriodo,
      unidadesCompradasPeriodo: comprasPeriodoItems.length,
    },
    contable: {
      serieMensual,
      mejorMesIngresos,
      mejorMesGanancia,
      mejorMesUnidades,
      mesMayorCompra,
      crecimientoMoM: {
        mesActual: mesActualData,
        mesAnterior: mesAnteriorData,
        ingresosPct: ingresosMoMPct,
        gananciaPct: gananciaMoMPct,
        unidadesPct: unidadesMoMPct,
        tendencia,
      },
      proyecciones: {
        runRateMesActual,
        proximoMes,
      },
      puntoEquilibrio,
      balanceComprasVentas: {
        comprasPeriodo: inversionComprasPeriodo,
        ventasPeriodo: ingresos,
        ratioComprasSobreVentas,
        estado: estadoBalance,
      },
      coberturaStock: {
        unidadesDisponibles: disponibles.length,
        ritmoVentasMensual,
        mesesCobertura,
      },
      gastosPorCategoria,
    },
    catalogo: {
      porMarca,
      porCpu,
      porRam,
      porAlmacenamiento,
      porGpu,
      porBandaPrecio,
      topRentables,
      topRapidas,
    },
    inventario: {
      totalDisponibles: disponibles.length,
      totalComingSoon: comingSoon.length,
      capitalDisponible,
      capitalComingSoon,
      capitalTotalActivo,
      agingBuckets,
      equiposEstancados,
      costosImportacion,
      sinCostosCompletos: {
        sinEnvioActivos: sinEnvioActivos.length,
        sinCostoBase: sinCostoBase.length,
      },
    },
    comercial: {
      mixMoneda,
      porMetodoPago,
      descuentos,
      cuentasPorCobrar,
      clientes,
    },
    tarjetasInteligencia,
  };
}

function construirTarjetasInteligencia({ kpis, contable, catalogo, inventario, comercial, umbrales }) {
  const tarjetas = [];

  // --- BLOQUE 1: COMPRAS EN EBAY ---
  // 1A. Velocidad de capital (GMROI / $/día)
  const marcasConMuestra = catalogo.porMarca.filter(m => m.unidades >= 2 && m.gananciaPorDia !== null);
  const mejorVelocidadMarca = [...marcasConMuestra].sort((a, b) => (b.gananciaPorDia || 0) - (a.gananciaPorDia || 0))[0];
  const cpusConMuestra = catalogo.porCpu.filter(c => c.unidades >= 2 && c.name !== 'Sin especificar');
  const mejorCpu = [...cpusConMuestra].sort((a, b) => (b.gananciaPorDia ?? b.ganancia) - (a.gananciaPorDia ?? a.ganancia))[0];

  if (kpis.unidadesVendidas >= 3 && (mejorVelocidadMarca || mejorCpu)) {
    const foco = mejorVelocidadMarca
      ? `${mejorVelocidadMarca.name} ($${mejorVelocidadMarca.gananciaPorDia.toFixed(2)}/día · ${mejorVelocidadMarca.diasProm}d prom.)`
      : `${mejorCpu.name} (${mejorCpu.unidades} vendidas · ${mejorCpu.roiPct}% ROI)`;
    tarjetas.push({
      id: 'velocidad-capital',
      categoria: 'compras',
      severidad: 'success',
      titulo: 'Velocidad de Capital (Dónde invertir)',
      metricaPrincipal: mejorVelocidadMarca ? `$${mejorVelocidadMarca.gananciaPorDia.toFixed(2)}/día` : `${mejorCpu.roiPct}% ROI`,
      metricaSecundaria: mejorCpu ? `CPU estrella: ${mejorCpu.name}` : `Promedio general: $${kpis.gananciaPorDiaPromedio.toFixed(2)}/día`,
      resumen: `Tu capital rota más rápido en ${foco}.`,
      recomendacion: mejorCpu
        ? `Prioriza compras en eBay de ${mejorVelocidadMarca?.name || 'tus marcas top'} con ${mejorCpu.name} para acelerar la reinversión.`
        : `Reinvierte prioritariamente en ${mejorVelocidadMarca.name} antes que en modelos de rotación lenta.`,
    });
  } else {
    tarjetas.push({
      id: 'velocidad-capital',
      categoria: 'compras',
      severidad: 'info',
      titulo: 'Velocidad de Capital (Muestra en construcción)',
      metricaPrincipal: kpis.unidadesVendidas > 0 ? `$${kpis.gananciaPorDiaPromedio.toFixed(2)}/día` : 'Sin datos',
      metricaSecundaria: `${kpis.unidadesVendidas} ventas en el periodo`,
      resumen: 'Se necesitan al menos 3 ventas con fecha de compra para emitir recomendaciones sólidas de compra.',
      recomendacion: 'Amplía el periodo a 6M o Histórico para detectar tu combinación ganadora de marca y CPU.',
    });
  }

  // 1B. Detector de Huecos de Stock
  const bandasConDemanda = catalogo.porBandaPrecio
    .filter(b => b.unidades >= 2)
    .sort((a, b) => b.unidades - a.unidades);
  const huecoPrincipal = bandasConDemanda.find(b => (b.stockDisponible + b.stockComingSoon) <= 1);
  if (huecoPrincipal) {
    tarjetas.push({
      id: 'huecos-stock',
      categoria: 'compras',
      severidad: 'warning',
      titulo: 'Hueco de Stock Detectado',
      metricaPrincipal: huecoPrincipal.name,
      metricaSecundaria: `${huecoPrincipal.stockDisponible} disp. · ${huecoPrincipal.stockComingSoon} en camino`,
      resumen: `Vendiste ${huecoPrincipal.unidades} equipos en el rango ${huecoPrincipal.name} (ROI ${huecoPrincipal.roiPct}%), pero casi no tienes inventario ahí.`,
      recomendacion: `Busca oportunidades en eBay para reponer el rango ${huecoPrincipal.name} antes de perder demanda activa.`,
    });
  } else if (bandasConDemanda.length > 0) {
    const topBanda = bandasConDemanda[0];
    tarjetas.push({
      id: 'huecos-stock',
      categoria: 'compras',
      severidad: 'success',
      titulo: 'Cobertura por Rango de Precio',
      metricaPrincipal: `${topBanda.stockDisponible + topBanda.stockComingSoon} u.`,
      metricaSecundaria: `Rango líder: ${topBanda.name}`,
      resumen: `Tu rango más vendido (${topBanda.name}, ${topBanda.unidades} ventas) cuenta con ${topBanda.stockDisponible} disponibles y ${topBanda.stockComingSoon} en camino.`,
      recomendacion: 'Mantén un mínimo de 2–3 equipos activos en tu banda de mayor rotación.',
    });
  }

  // 1C. Auditoría de Costos Ocultos y Costos Incompletos
  const { pctOcultoTotal, pctEnvios, pctComisiones, pctExtras } = inventario.costosImportacion;
  const hayIncompletos = inventario.sinEnvioActivosCount > 0 || inventario.sinCostoBaseCount > 0;
  tarjetas.push({
    id: 'costos-ocultos',
    categoria: 'compras',
    severidad: hayIncompletos || pctOcultoTotal > 22 ? 'warning' : 'info',
    titulo: 'Costos de Importación & Integridad',
    metricaPrincipal: `${pctOcultoTotal}% extras`,
    metricaSecundaria: `Envíos ${pctEnvios}% · Comis. ${pctComisiones}% · Extras ${pctExtras}%`,
    resumen: hayIncompletos
      ? `Tienes ${inventario.sinEnvioActivosCount} equipos disponibles sin envío cargado y ${inventario.sinCostoBaseCount} sin costo base.`
      : `Los costos adicionales (envío, comisiones y extras) representan el ${pctOcultoTotal}% de tu costo total.`,
    recomendacion: hayIncompletos
      ? 'Registra los envíos y costos faltantes en Inventario para evitar márgenes inflados.'
      : 'Usa este porcentaje como colchón real al calcular tu precio máximo de puja en eBay.',
  });

  // --- BLOQUE 2: STOCK Y PRICING ---
  // 2A. Radar de Stock Estancado
  const criticasYEstancadas = inventario.equiposEstancados.filter(e => e.nivel === 'estancada' || e.nivel === 'critica');
  const capitalAtrapado = round2(criticasYEstancadas.reduce((a, e) => a + e.costoTotal, 0));
  if (criticasYEstancadas.length > 0) {
    const top1 = criticasYEstancadas[0];
    tarjetas.push({
      id: 'stock-estancado',
      categoria: 'stock',
      severidad: criticasYEstancadas.some(e => e.nivel === 'critica') ? 'danger' : 'warning',
      titulo: `Radar de Stock Estancado (+${umbrales.diasEstancada}d)`,
      metricaPrincipal: `$${capitalAtrapado.toFixed(0)} atrapados`,
      metricaSecundaria: `${criticasYEstancadas.length} equipo(s) sin rotar`,
      resumen: `Más antiguo: ${top1.nombre} (${top1.dias} días · piso $${top1.pisoCosto.toFixed(0)} · oferta sugerida $${top1.precioSugeridoLiquidacion}).`,
      recomendacion: 'Activa oferta o rebaja cerca del precio sugerido para liberar efectivo y reinvertir en modelos rápidos.',
      itemsAccionables: criticasYEstancadas.slice(0, 3),
    });
  } else {
    tarjetas.push({
      id: 'stock-estancado',
      categoria: 'stock',
      severidad: 'success',
      titulo: 'Salud de Inventario Activo',
      metricaPrincipal: '0 estancadas',
      metricaSecundaria: `${inventario.disponibles} disponibles · $${inventario.capitalDisponible.toFixed(0)}`,
      resumen: `Ningún equipo disponible supera el umbral de ${umbrales.diasEstancada} días sin venderse.`,
      recomendacion: 'Tu inventario está sano. Monitorea los equipos que pasen de 30 días antes de que se enfríen.',
    });
  }

  // 2B. Fuga por Descuentos
  tarjetas.push({
    id: 'fuga-descuentos',
    categoria: 'stock',
    severidad: comercial.descuentos.impactoMargenPts >= 4 ? 'warning' : 'info',
    titulo: 'Auditoría de Descuentos',
    metricaPrincipal: `$${comercial.descuentos.totalDescuentoUsd.toFixed(2)} cedidos`,
    metricaSecundaria: `${comercial.descuentos.pctVentasConDescuento}% de ventas (${comercial.descuentos.descuentoPromedioPct}% prom.)`,
    resumen: comercial.descuentos.ventasConDescuento > 0
      ? `Los descuentos restaron ${comercial.descuentos.impactoMargenPts} pts a tu margen bruto en este periodo.`
      : 'No se registraron descuentos en las ventas de este periodo.',
    recomendacion: comercial.descuentos.pctVentasConDescuento > 50
      ? 'Más de la mitad de tus ventas piden rebaja: revisa si el precio de lista está alto o fija un tope de descuento (ej. 5%).'
      : 'El nivel de negociación está bajo control frente al precio publicado.',
  });

  // --- BLOQUE 3: CONTABLE Y CRECIMIENTO ---
  // 3A. Pulso de Crecimiento & Run-Rate
  const { crecimientoMoM, proyecciones } = contable;
  const signo = crecimientoMoM.ingresosPct > 0 ? '+' : '';
  tarjetas.push({
    id: 'crecimiento-runrate',
    categoria: 'contable',
    severidad: crecimientoMoM.tendencia === 'creciendo' ? 'success' : crecimientoMoM.tendencia === 'bajando' ? 'danger' : 'info',
    titulo: 'Pulso de Crecimiento & Proyección',
    metricaPrincipal: `${signo}${crecimientoMoM.ingresosPct}% MoM`,
    metricaSecundaria: `Run-rate mes: ~$${proyecciones.runRateMesActual.ingresosProyectados.toFixed(0)}`,
    resumen: `Llevas $${crecimientoMoM.mesActual.ingresos.toFixed(0)} este mes vs $${crecimientoMoM.mesAnterior.ingresos.toFixed(0)} el mes pasado (${crecimientoMoM.mesActual.unidades} vs ${crecimientoMoM.mesAnterior.unidades} u.).`,
    recomendacion: crecimientoMoM.tendencia === 'bajando'
      ? 'El ritmo está por debajo del mes pasado: impulsa campañas en equipos disponibles o activa ofertas en los de >30 días.'
      : `Al ritmo actual cerrarías en ~$${proyecciones.runRateMesActual.gananciaProyectada.toFixed(0)} de ganancia bruta.`,
  });

  // 3B. Termómetro Punto de Equilibrio
  const pe = contable.puntoEquilibrio;
  tarjetas.push({
    id: 'punto-equilibrio',
    categoria: 'contable',
    severidad: pe.superado ? 'success' : pe.porcentajeCubierto >= 60 ? 'info' : 'warning',
    titulo: 'Punto de Equilibrio del Mes',
    metricaPrincipal: pe.gastosOpMesActual > 0 ? `${Math.min(100, pe.porcentajeCubierto).toFixed(0)}% cubierto` : 'Sin gastos fijos',
    metricaSecundaria: pe.unidadesNecesarias > 0 ? `${pe.unidadesVendidasMesActual} / ${pe.unidadesNecesarias} equipos` : `Gastos Op: $${pe.gastosOpMesActual.toFixed(0)}`,
    resumen: pe.gastosOpMesActual <= 0
      ? 'No hay gastos operativos registrados en el mes actual.'
      : pe.superado
        ? `Ya cubriste tus $${pe.gastosOpMesActual.toFixed(0)} de gastos operativos del mes. Cada venta adicional es utilidad neta pura.`
        : `Necesitas vender ${pe.unidadesFaltantes} equipo(s) más este mes para cubrir $${pe.gastosOpMesActual.toFixed(0)} en gastos operativos.`,
    recomendacion: pe.superado
      ? 'Aprovecha el excedente para separar reserva de utilidades o ampliar capital de compra en eBay.'
      : 'Enfócate en cerrar ventas rápidas del stock disponible antes de asumir nuevos gastos fijos.',
  });

  // 3C. Balance Compras vs Ventas & Cobertura
  const bal = contable.balanceComprasVentas;
  const cob = contable.coberturaStock;
  tarjetas.push({
    id: 'balance-cobertura',
    categoria: 'contable',
    severidad: bal.estado === 'equilibrado' ? 'success' : 'warning',
    titulo: 'Balance Compras/Ventas & Cobertura',
    metricaPrincipal: cob.mesesCobertura !== null ? `${cob.mesesCobertura} meses` : `${cob.unidadesDisponibles} disp.`,
    metricaSecundaria: `Compras $${bal.comprasPeriodo.toFixed(0)} vs Ventas $${bal.ventasPeriodo.toFixed(0)}`,
    resumen: bal.estado === 'sobrecomprando'
      ? `Invertiste ${bal.ratioComprasSobreVentas}% de tus ingresos en compras: estás acumulando inventario más rápido de lo que vendes.`
      : bal.estado === 'descapitalizando'
        ? `Tus compras son solo el ${bal.ratioComprasSobreVentas}% de tus ventas: podrías quedarte sin stock pronto.`
        : `Flujo sano entre reposición y ventas (stock disponible alcanza para ~${cob.mesesCobertura ?? '-'} meses).`,
    recomendacion: bal.estado === 'sobrecomprando'
      ? 'Pausa compras especulativas y prioriza rotar el inventario actual.'
      : bal.estado === 'descapitalizando'
        ? 'Activa nuevas compras en eBay considerando los 15–25 días de tránsito.'
        : 'Mantén el ritmo actual de reposición alineado al volumen mensual.',
  });

  // 3D. Estructura de Gastos Operativos por Categoría
  const gastosCats = Array.isArray(contable.gastosPorCategoria) ? contable.gastosPorCategoria : [];
  const totalGastosPeriodo = Number(kpis.gastosOperativos) || 0;
  if (gastosCats.length > 0 && totalGastosPeriodo > 0) {
    const top1 = gastosCats[0];
    const otrosCat = gastosCats.find((c) => c.key === 'otros');
    const pctOtros = otrosCat?.pctDelTotal || 0;
    const pctSobreBruta = kpis.gananciaBruta > 0 ? round2((totalGastosPeriodo / kpis.gananciaBruta) * 100) : 0;
    const topResumen = gastosCats
      .slice(0, 3)
      .map((c) => `${c.label} ($${c.totalUsd.toFixed(0)}, ${c.pctDelTotal}%)`)
      .join(' · ');

    tarjetas.push({
      id: 'estructura-gastos-op',
      categoria: 'contable',
      severidad: pctSobreBruta >= 35 || pctOtros >= 30 ? 'warning' : 'info',
      titulo: 'En qué se va el Gasto Operativo',
      metricaPrincipal: `${top1.label}`,
      metricaSecundaria: `$${top1.totalUsd.toFixed(2)} (${top1.pctDelTotal}% de $${totalGastosPeriodo.toFixed(0)} total)`,
      resumen: `Top categorías: ${topResumen}.${kpis.gananciaBruta > 0 ? ` Los gastos op. representan el ${pctSobreBruta}% de tu ganancia bruta.` : ''}`,
      recomendacion: pctOtros >= 30
        ? `Un ${pctOtros}% está en "Otros": crea categorías específicas para tener mejor control financiero.`
        : pctSobreBruta >= 35
          ? `Los gastos operativos superan el 35% de tu ganancia bruta: revisa ${top1.label} para proteger la utilidad neta.`
          : `Estructura de gastos bajo control. Monitorea ${top1.label} como tu principal partida operativa.`,
      desgloseCategorias: gastosCats.slice(0, 4),
    });
  } else {
    tarjetas.push({
      id: 'estructura-gastos-op',
      categoria: 'contable',
      severidad: 'info',
      titulo: 'Estructura de Gastos Operativos',
      metricaPrincipal: '$0.00',
      metricaSecundaria: 'Sin gastos en el periodo',
      resumen: 'No se registraron gastos operativos en el rango de fechas seleccionado.',
      recomendacion: 'Usa categorías configurables al registrar tus gastos para identificar dónde se concentra el presupuesto.',
      desgloseCategorias: [],
    });
  }

  // --- BLOQUE 4: COMERCIAL Y CAJA ---
  // 4A. Exposición Cambiaria USD vs Bs
  const topMetodo = comercial.porMetodoPago[0];
  tarjetas.push({
    id: 'exposicion-cambiaria',
    categoria: 'comercial',
    severidad: comercial.mixMoneda.pctBs >= 50 ? 'warning' : 'info',
    titulo: 'Exposición Cambiaria (USD vs Bs)',
    metricaPrincipal: `${comercial.mixMoneda.pctUsd}% USD / ${comercial.mixMoneda.pctBs}% Bs`,
    metricaSecundaria: topMetodo ? `Dominante: ${topMetodo.metodo} (${topMetodo.pct}%)` : 'Sin pagos registrados',
    resumen: `Ingresaron $${comercial.mixMoneda.usdTotal.toFixed(0)} en divisas y el equivalente a $${comercial.mixMoneda.bsEnUsdTotal.toFixed(0)} en Bolívares.`,
    recomendacion: comercial.mixMoneda.pctBs >= 45
      ? 'Alta entrada en Bs: convierte rápidamente a USDT/USD para proteger tu capital de reposición en eBay.'
      : 'Buena liquidez directa en divisas para sostener tus compras internacionales.',
  });

  // 4B. Radar de Cuentas por Cobrar
  const cxc = comercial.cuentasPorCobrar;
  tarjetas.push({
    id: 'cuentas-por-cobrar',
    categoria: 'comercial',
    severidad: cxc.totalPendienteUsd > 0 ? 'danger' : 'success',
    titulo: 'Radar de Cuentas por Cobrar',
    metricaPrincipal: `$${cxc.totalPendienteUsd.toFixed(2)}`,
    metricaSecundaria: `${cxc.cantidadVentas} venta(s) con saldo`,
    resumen: cxc.totalPendienteUsd > 0
      ? `Tienes $${cxc.totalPendienteUsd.toFixed(2)} pendientes de cobro distribuidos en ${cxc.cantidadVentas} nota(s) de entrega.`
      : '¡Excelente! No tienes saldos pendientes por cobrar en tus ventas registradas.',
    recomendacion: cxc.totalPendienteUsd > 0
      ? 'Haz seguimiento en Ventas & Notas para recuperar ese efectivo y evitar descalce de caja.'
      : 'Mantén la política actual de cobro completo al entregar.',
  });

  // 4C. Fidelidad & Clientes Recurrentes
  const cli = comercial.clientes;
  tarjetas.push({
    id: 'clientes-vip',
    categoria: 'comercial',
    severidad: cli.recurrentes > 0 ? 'success' : 'info',
    titulo: 'Fidelidad & Clientes Recurrentes',
    metricaPrincipal: `${cli.recurrentes} recurrente(s)`,
    metricaSecundaria: `${cli.pctIngresosRecurrentes}% de los ingresos (${cli.unicos} clientes)`,
    resumen: cli.recurrentes > 0
      ? `Tus clientes repetidos generaron el ${cli.pctIngresosRecurrentes}% de las ventas del periodo.`
      : `Se identificaron ${cli.unicos} clientes únicos en el periodo (sin recompra registrada aún).`,
    recomendacion: cli.recurrentes > 0
      ? 'Avisa primero a tus clientes VIP/revendedores cuando lleguen nuevos lotes de eBay.'
      : 'Registra siempre cédula y teléfono en las notas de entrega para medir recompra y activar seguimiento post-venta.',
  });

  return tarjetas;
}
