import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  orderBy,
  addDoc,
  setDoc,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase';
import { normalizarTasas, resolverTasaCalculo, esTasaAceptable } from './tasasCambio';

export const CUENTAS_BS_FIJAS = ['venezuela', 'bolivares_bs'];

export const MES_LABELS = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

export const MES_CORTOS = [
  'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
  'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic',
];

export function toPeriodoKey(anio, mesIndex) {
  return `${anio}-${String(mesIndex + 1).padStart(2, '0')}`;
}

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function parseFechaMovimiento(fecha) {
  if (!fecha) return null;
  if (typeof fecha?.toDate === 'function') return fecha.toDate();
  if (fecha instanceof Date) return isNaN(fecha.getTime()) ? null : fecha;
  if (typeof fecha === 'number') {
    const d = new Date(fecha);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof fecha === 'string') {
    const d = new Date(fecha);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof fecha === 'object' && typeof fecha.seconds === 'number') {
    return new Date(fecha.seconds * 1000);
  }
  return null;
}

export function getPeriodoKey(date) {
  const d = parseFechaMovimiento(date);
  if (!d) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Intervalo semiabierto [inicio, finExclusivo) para un mes calendario.
 * Evita huecos de 999ms entre cierres consecutivos.
 */
export function getRangoMes(year, monthIndex) {
  const inicio = new Date(year, monthIndex, 1, 0, 0, 0, 0);
  const finExclusivo = new Date(year, monthIndex + 1, 1, 0, 0, 0, 0);
  return { inicio, finExclusivo };
}

export function getMesLabel(year, monthIndex) {
  return `${MES_LABELS[monthIndex] || ''} ${year}`.trim();
}

export function getUltimoCierre(cierresHistorial = []) {
  if (!Array.isArray(cierresHistorial) || cierresHistorial.length === 0) return null;
  const ordenados = [...cierresHistorial]
    .filter((c) => c && (c.periodo || c.id))
    .sort((a, b) => String(b.periodo || b.id).localeCompare(String(a.periodo || a.id)));
  return ordenados[0] || null;
}

/**
 * Devuelve { cerrado, periodo, cierre } si la fecha pertenece a un período ya cerrado.
 */
export function esFechaEnMesCerrado(fecha, cierresHistorial = []) {
  const periodo = getPeriodoKey(fecha);
  if (!periodo || !Array.isArray(cierresHistorial) || cierresHistorial.length === 0) {
    return { cerrado: false, periodo, cierre: null };
  }
  const cierre = cierresHistorial.find((c) => (c.periodo || c.id) === periodo) || null;
  return { cerrado: Boolean(cierre), periodo, cierre };
}

/**
 * Helper booleano compatible con Set, Map o Array de cierres cerrados.
 */
export function esPeriodoCerrado(fecha, periodosCerrados) {
  const periodo = getPeriodoKey(fecha);
  if (!periodo || !periodosCerrados) return false;
  if (periodosCerrados instanceof Set || periodosCerrados instanceof Map) {
    return periodosCerrados.has(periodo);
  }
  if (Array.isArray(periodosCerrados)) {
    return periodosCerrados.some((c) => (typeof c === 'string' ? c === periodo : (c?.periodo || c?.id) === periodo));
  }
  return false;
}

/**
 * Fecha de inicio efectiva del período abierto actual:
 * - Si hay cierres mensuales con versión unificada, arranca el día 1 del mes siguiente al último cierre.
 * - Si no hay cierres unificados, arranca desde fecha_corte del corte contable.
 */
export function getInicioPeriodoAbierto(corte, ultimoCierre = null) {
  if (ultimoCierre && ultimoCierre.formula_version >= 2 && (ultimoCierre.periodo || ultimoCierre.id)) {
    const key = String(ultimoCierre.periodo || ultimoCierre.id);
    const [y, m] = key.split('-').map(Number);
    if (y > 2000 && m >= 1 && m <= 12) {
      return new Date(y, m, 1, 0, 0, 0, 0); // día 1 del mes siguiente
    }
  }
  if (corte?.fecha_corte_js) return corte.fecha_corte_js;
  if (corte?.fecha_corte) return parseFechaMovimiento(corte.fecha_corte);
  return null;
}

/**
 * Fórmula matemática unificada de Capital de Socios (Plan v3).
 * Compartida por PanelPrincipal.jsx y ReportesCierre.jsx.
 */
export function calcularCapitalSocios({
  corte = null,
  cierreBase = null,
  ingresos = [],
  reembolsos = [],
  gastosOp = [],
  transferencias = [],
  revaluaciones = [],
  ajustesCaja = [],
  aportes = [],
  retiros = [],
}) {
  const usaCierreBase = Boolean(cierreBase && cierreBase.formula_version >= 2);

  const capitalBaseYsmael = usaCierreBase
    ? Number(cierreBase.capital_cierre_ysmael) || 0
    : (Number(corte?.capital_inicial_ysmael) || 0) + (Number(corte?.ajuste_apertura_ysmael) || 0);

  const capitalBaseVictor = usaCierreBase
    ? Number(cierreBase.capital_cierre_victor) || 0
    : (Number(corte?.capital_inicial_victor) || 0) + (Number(corte?.ajuste_apertura_victor) || 0);

  const ventasTotales = ingresos.reduce((acc, i) => acc + (Number(i.monto) || 0), 0);
  const gananciaVentas = ingresos.reduce((acc, i) => acc + (Number(i.ganancia) || 0), 0);
  const totalReembolsos = reembolsos.reduce((acc, r) => acc + (Number(r.monto) || 0), 0);
  const totalGastosOp = gastosOp.reduce((acc, g) => acc + (Number(g.monto) || 0), 0);
  const totalDiferenciales = transferencias.reduce((acc, t) => acc + (Number(t.diferencial_usd) || 0), 0);

  // Separar revaluaciones/spreads operativos del mes de los asientos de conciliación de apertura patrimonial
  // para que la conciliación inicial cuadre el patrimonio ($0.00) SIN inflar la Ganancia Neta mensual ni la tendencia.
  const esAsientoConciliacion = (r) => r?.tipo === 'conciliacion_inicial_v3';

  const totalRevaluaciones = revaluaciones
    .filter((r) => !esAsientoConciliacion(r))
    .reduce((acc, r) => acc + (Number(r.diferencia_usd) || 0), 0);

  const conciliacionComun = revaluaciones
    .filter(esAsientoConciliacion)
    .reduce((acc, r) => acc + (Number(r.diferencia_usd) || 0), 0);

  // Solo los ajustes manuales de caja registrados con el motor unificado (diferencia_usd numérico)
  const totalAjustesCaja = ajustesCaja.reduce((acc, a) => {
    if (a?.imputar_patrimonio === false) return acc;
    if (typeof a?.diferencia_usd !== 'number' || !Number.isFinite(a.diferencia_usd)) return acc;
    return acc + a.diferencia_usd;
  }, 0);

  const resultadoComun =
    gananciaVentas +
    totalReembolsos -
    totalGastosOp +
    totalDiferenciales +
    totalRevaluaciones +
    totalAjustesCaja;

  const mitadResultado = resultadoComun / 2;

  const retirosYsmael = retiros
    .filter((r) => r.socio === 'ysmael')
    .reduce((acc, r) => acc + (Number(r.monto) || 0), 0);
  const retirosVictor = retiros
    .filter((r) => r.socio === 'victor')
    .reduce((acc, r) => acc + (Number(r.monto) || 0), 0);

  const aportesYsmael = aportes
    .filter((a) => a.socio === 'ysmael')
    .reduce((acc, a) => acc + (Number(a.monto) || 0), 0);
  const aportesVictor = aportes
    .filter((a) => a.socio === 'victor')
    .reduce((acc, a) => acc + (Number(a.monto) || 0), 0);

  // Centavos impares en asiento de conciliación (si hubiera ajuste específico por socio en revaluaciones)
  const ajusteDirectoYsmael = revaluaciones.reduce(
    (acc, r) => acc + (Number(r.ajuste_extra_ysmael) || 0),
    0
  );
  const ajusteDirectoVictor = revaluaciones.reduce(
    (acc, r) => acc + (Number(r.ajuste_extra_victor) || 0),
    0
  );

  const conciliacionPatrimonioYsmael = conciliacionComun / 2 + ajusteDirectoYsmael;
  const conciliacionPatrimonioVictor = conciliacionComun / 2 + ajusteDirectoVictor;

  const capitalActualYsmael =
    capitalBaseYsmael + aportesYsmael - retirosYsmael + mitadResultado + conciliacionPatrimonioYsmael;
  const capitalActualVictor =
    capitalBaseVictor + aportesVictor - retirosVictor + mitadResultado + conciliacionPatrimonioVictor;

  return {
    usaCierreBase,
    capitalBaseYsmael,
    capitalBaseVictor,
    ventasTotales,
    gananciaVentas,
    totalReembolsos,
    totalGastosOp,
    totalDiferenciales,
    totalRevaluaciones,
    totalAjustesCaja,
    conciliacionPatrimonioYsmael,
    conciliacionPatrimonioVictor,
    resultadoComun,
    mitadResultado,
    aportesYsmael,
    aportesVictor,
    aportesTotal: aportesYsmael + aportesVictor,
    retirosYsmael,
    retirosVictor,
    retirosTotal: retirosYsmael + retirosVictor,
    capitalActualYsmael,
    capitalActualVictor,
    capitalTotalSocios: capitalActualYsmael + capitalActualVictor,
  };
}

export function calcularConciliacion({
  totalCajaGlobal = 0,
  totalInventarioActivo = 0,
  capitalActualYsmael = 0,
  capitalActualVictor = 0,
}) {
  const totalActivos = (Number(totalCajaGlobal) || 0) + (Number(totalInventarioActivo) || 0);
  const totalPatrimonio = (Number(capitalActualYsmael) || 0) + (Number(capitalActualVictor) || 0);
  const diferencia = round2(totalActivos - totalPatrimonio);
  return {
    totalActivos,
    totalPatrimonio,
    diferencia,
    cuadrado: Math.abs(diferencia) < 0.01,
  };
}

/**
 * Calcula el saldo total en Bs sumando cuentas fijas BS y cuentas dinámicas BS de caja/saldos.
 */
export function calcularSaldoBsTotal(saldosData = {}) {
  const dinamicasBs = (saldosData._cuentas_dinamicas || [])
    .filter((c) => c?.moneda === 'BS')
    .map((c) => c.key);
  const keysBs = Array.from(new Set([...CUENTAS_BS_FIJAS, ...dinamicasBs]));
  return keysBs.reduce((acc, key) => acc + (Number(saldosData[key]) || 0), 0);
}

/**
 * Helper centralizado y transaccional para CUALQUIER actualización de tasa de cambio global.
 * Evita fugas en AdminLayout/useCuentasCaja y evita doble registro entre pestañas abiertas.
 */
export async function actualizarTasaConRevaluacion({
  nuevaTasa = null,
  extraPayload = {},
  origen = 'manual',
  nota = '',
}) {
  const cajaRef = doc(db, 'caja', 'saldos');

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(cajaRef);
    if (!snap.exists()) {
      throw new Error('No existe el documento caja/saldos.');
    }

    const data = snap.data();
    const { tasas: tasasPrevias } = normalizarTasas(data.tasas || {});
    const resPrevia = resolverTasaCalculo(data.tasa_cambio, tasasPrevias);
    const tasaAnterior = resPrevia.esValida ? resPrevia.tasa : null;

    const payload = {
      ...extraPayload,
      updated_at: new Date(),
    };

    const tasaNuevaValida = esTasaAceptable(nuevaTasa) ? Number(nuevaTasa) : null;
    if (tasaNuevaValida) {
      payload.tasa_cambio = tasaNuevaValida;
    }

    tx.update(cajaRef, payload);

    let revaluacionRegistrada = null;
    if (
      tasaNuevaValida &&
      tasaAnterior &&
      tasaAnterior > 0 &&
      Math.abs(tasaNuevaValida - tasaAnterior) > 0.0001
    ) {
      const saldoBsTotal = calcularSaldoBsTotal(data);
      if (Math.abs(saldoBsTotal) > 0.001) {
        const diferenciaUsd = saldoBsTotal * (1 / tasaNuevaValida - 1 / tasaAnterior);
        if (Math.abs(diferenciaUsd) >= 0.001) {
          const revRef = doc(collection(db, 'revaluaciones_cambiarias'));
          revaluacionRegistrada = {
            id: revRef.id,
            tipo: 'revaluacion_tasa',
            origen,
            concepto:
              nota ||
              `Revaluación automática Bs (${tasaAnterior.toFixed(2)} → ${tasaNuevaValida.toFixed(2)})`,
            saldo_bs_total: round2(saldoBsTotal),
            tasa_anterior: tasaAnterior,
            tasa_nueva: tasaNuevaValida,
            diferencia_usd: diferenciaUsd,
            fecha: serverTimestamp(),
          };
          tx.set(revRef, revaluacionRegistrada);
        }
      }
    }

    return {
      tasaAnterior,
      tasaNueva: tasaNuevaValida,
      revaluacionRegistrada,
    };
  });
}

/**
 * Calcula el diferencial inmediato (spread) cuando un movimiento en Bs usa tasaUsada !== tasaGlobal.
 * - direccion === 'entrada' (venta, reembolso, aporte, reversión de salida):
 *     montoBs * (1/tasaGlobal - 1/tasaUsada)
 * - direccion === 'salida' (gasto op., retiro, compra inventario, flete, gasto extra, reversión de entrada):
 *     montoBs * (1/tasaUsada - 1/tasaGlobal)
 */
export function calcularSpreadBs({ montoBs, tasaUsada, tasaGlobal, direccion = 'entrada' }) {
  const bs = Number(montoBs) || 0;
  const tUsada = Number(tasaUsada) || 0;
  const tGlobal = Number(tasaGlobal) || 0;
  if (bs <= 0 || tUsada <= 0 || tGlobal <= 0) return 0;
  if (Math.abs(tUsada - tGlobal) < 0.0001) return 0;

  if (direccion === 'salida') {
    return bs * (1 / tUsada - 1 / tGlobal);
  }
  return bs * (1 / tGlobal - 1 / tUsada);
}

/**
 * Registra un diferencial cambiario de movimiento en Bs en `revaluaciones_cambiarias`.
 * Si se pasa un `batch`, agrega la escritura al batch; de lo contrario usa `addDoc`.
 */
export async function registrarSpreadBs({
  montoBs,
  tasaUsada,
  tasaGlobal,
  direccion = 'entrada',
  concepto = 'Diferencial cambiario en Bs',
  origen = 'movimiento_bs',
  referenciaId = null,
  batch = null,
}) {
  const diferenciaUsd = calcularSpreadBs({ montoBs, tasaUsada, tasaGlobal, direccion });
  if (Math.abs(diferenciaUsd) < 0.005) return null;

  const payload = {
    tipo: 'spread_bs',
    direccion,
    origen,
    concepto: `${concepto} (Tasa ${Number(tasaUsada).toFixed(2)} vs Global ${Number(tasaGlobal).toFixed(2)})`,
    monto_bs: round2(montoBs),
    tasa_usada: Number(tasaUsada),
    tasa_global: Number(tasaGlobal),
    diferencia_usd: diferenciaUsd,
    referencia_id: referenciaId || null,
    fecha: serverTimestamp(),
  };

  if (batch) {
    const ref = doc(collection(db, 'revaluaciones_cambiarias'));
    batch.set(ref, payload);
    return { id: ref.id, ...payload };
  }

  const docRef = await addDoc(collection(db, 'revaluaciones_cambiarias'), payload);
  return { id: docRef.id, ...payload };
}

/**
 * Registra un ajuste patrimonial 50/50 auditado en `revaluaciones_cambiarias`
 * (ej. capitalización de gasto marcado como stock/ya en caja, baja de inventario, conciliación inicial).
 */
export async function registrarAjustePatrimonio({
  diferenciaUsd,
  tipo = 'ajuste_patrimonio',
  concepto = 'Ajuste contable de patrimonio',
  origen = 'sistema',
  referenciaId = null,
  ajusteExtraYsmael = 0,
  ajusteExtraVictor = 0,
  batch = null,
}) {
  const diff = Number(diferenciaUsd) || 0;
  if (Math.abs(diff) < 0.001 && Math.abs(ajusteExtraYsmael) < 0.001 && Math.abs(ajusteExtraVictor) < 0.001) {
    return null;
  }

  const payload = {
    tipo,
    origen,
    concepto,
    diferencia_usd: diff,
    ...(ajusteExtraYsmael ? { ajuste_extra_ysmael: ajusteExtraYsmael } : {}),
    ...(ajusteExtraVictor ? { ajuste_extra_victor: ajusteExtraVictor } : {}),
    referencia_id: referenciaId || null,
    fecha: serverTimestamp(),
  };

  if (batch) {
    const ref = doc(collection(db, 'revaluaciones_cambiarias'));
    batch.set(ref, payload);
    return { id: ref.id, ...payload };
  }

  const docRef = await addDoc(collection(db, 'revaluaciones_cambiarias'), payload);
  return { id: docRef.id, ...payload };
}

/**
 * Calcula las métricas contables completas de un mes calendario usando la fórmula unificada v3.
 * Usa intervalo semiabierto [inicio, finExclusivo) para no dejar huecos entre meses.
 */
export async function calcularMetricasMensuales({
  year,
  monthIndex,
  corte = null,
  cierreAnterior = null,
}) {
  let { inicio, finExclusivo } = getRangoMes(year, monthIndex);
  const mesLabel = getMesLabel(year, monthIndex);
  const periodo = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;

  if (corte?.fecha_corte || corte?.fecha_corte_js) {
    const fechaCorte = corte.fecha_corte_js || parseFechaMovimiento(corte.fecha_corte);
    if (fechaCorte) {
      if (fechaCorte >= finExclusivo) {
        return {
          periodo,
          mes: mesLabel,
          preCorte: true,
          ventasTotales: 0,
          cogs: 0,
          gananciaVentas: 0,
          gananciaBruta: 0,
          totalReembolsos: 0,
          gastosOp: 0,
          diferenciales: 0,
          revaluaciones: 0,
          ajustesCaja: 0,
          gananciaNeta: 0,
          gananciaNetaPorSocio: 0,
          aportesYsmael: 0,
          aportesVictor: 0,
          aportesTotal: 0,
          retirosYsmael: 0,
          retirosVictor: 0,
          retirosTotal: 0,
          capitalBaseYsmael: 0,
          capitalBaseVictor: 0,
          capitalCierreYsmael: 0,
          capitalCierreVictor: 0,
          cantidadVentas: 0,
        };
      }
      if (fechaCorte > inicio && fechaCorte < finExclusivo) {
        inicio = fechaCorte;
      }
    }
  }

  const rangoQuery = (colName) =>
    query(
      collection(db, colName),
      where('fecha', '>=', inicio),
      where('fecha', '<', finExclusivo)
    );

  const [
    snapIngresos,
    snapVentas,
    snapReembolsos,
    snapGastosOp,
    snapRetiros,
    snapTransf,
    snapAportes,
    snapReval,
    snapAjustes,
  ] = await Promise.all([
    getDocs(rangoQuery('historico_ingresos')),
    getDocs(rangoQuery('ventas')),
    getDocs(rangoQuery('reembolsos')),
    getDocs(rangoQuery('gastos_operativos')),
    getDocs(rangoQuery('gastos_personales')),
    getDocs(rangoQuery('transferencias_internas')),
    getDocs(rangoQuery('aportes_socios')),
    getDocs(rangoQuery('revaluaciones_cambiarias')),
    getDocs(rangoQuery('auditoria_caja')),
  ]);

  const ingresos = snapIngresos.docs.map((d) => ({ id: d.id, ...d.data() }));
  const ventas = snapVentas.docs.map((d) => ({ id: d.id, ...d.data() }));
  const reembolsos = snapReembolsos.docs.map((d) => ({ id: d.id, ...d.data() }));
  const gastosOp = snapGastosOp.docs.map((d) => ({ id: d.id, ...d.data() }));
  const retiros = snapRetiros.docs.map((d) => ({ id: d.id, ...d.data() }));
  const transferencias = snapTransf.docs.map((d) => ({ id: d.id, ...d.data() }));
  const aportes = snapAportes.docs.map((d) => ({ id: d.id, ...d.data() }));
  const revaluaciones = snapReval.docs.map((d) => ({ id: d.id, ...d.data() }));
  const ajustesCaja = snapAjustes.docs.map((d) => ({ id: d.id, ...d.data() }));

  const calc = calcularCapitalSocios({
    corte,
    cierreBase: cierreAnterior,
    ingresos,
    reembolsos,
    gastosOp,
    transferencias,
    revaluaciones,
    ajustesCaja,
    aportes,
    retiros,
  });

  const cogs = ventas.reduce((acc, v) => acc + (Number(v.costo_total) || 0), 0);

  return {
    periodo,
    mes: mesLabel,
    preCorte: false,
    ventasTotales: calc.ventasTotales,
    cogs,
    gananciaVentas: calc.gananciaVentas,
    gananciaBruta: calc.gananciaVentas,
    totalReembolsos: calc.totalReembolsos,
    gastosOp: calc.totalGastosOp,
    diferenciales: calc.totalDiferenciales,
    revaluaciones: calc.totalRevaluaciones,
    ajustesCaja: calc.totalAjustesCaja,
    gananciaNeta: calc.resultadoComun,
    gananciaNetaPorSocio: calc.mitadResultado,
    aportesYsmael: calc.aportesYsmael,
    aportesVictor: calc.aportesVictor,
    aportesTotal: calc.aportesTotal,
    retirosYsmael: calc.retirosYsmael,
    retirosVictor: calc.retirosVictor,
    retirosTotal: calc.retirosTotal,
    capitalBaseYsmael: calc.capitalBaseYsmael,
    capitalBaseVictor: calc.capitalBaseVictor,
    capitalCierreYsmael: calc.capitalActualYsmael,
    capitalCierreVictor: calc.capitalActualVictor,
    cantidadVentas: ingresos.length,
  };
}

/**
 * Guarda un cierre mensual con ID fijo `YYYY-MM` (idempotente, nunca duplica).
 */
export async function guardarCierreMensual({ metricas, automatico = false }) {
  if (!metricas?.periodo) throw new Error('Periodo inválido para el cierre mensual.');

  const cierreRef = doc(db, 'cierres_mensuales', metricas.periodo);
  const payload = {
    periodo: metricas.periodo,
    mes_label: metricas.mes,
    formula_version: 2,
    automatico: Boolean(automatico),
    ventas_totales: metricas.ventasTotales,
    cogs: metricas.cogs,
    ganancia_bruta: metricas.gananciaVentas,
    reembolsos: metricas.totalReembolsos,
    gastos_operativos: metricas.gastosOp,
    diferencial_cambiario: metricas.diferenciales,
    revaluacion_cambiaria: metricas.revaluaciones,
    ajustes_caja_usd: metricas.ajustesCaja,
    ganancia_neta: metricas.gananciaNeta,
    aportes_ysmael: metricas.aportesYsmael,
    aportes_victor: metricas.aportesVictor,
    aportes_total: metricas.aportesTotal,
    retiros_ysmael: metricas.retirosYsmael,
    retiros_victor: metricas.retirosVictor,
    capital_base_ysmael: metricas.capitalBaseYsmael,
    capital_base_victor: metricas.capitalBaseVictor,
    capital_neto_ysmael:
      metricas.aportesYsmael + metricas.gananciaNetaPorSocio - metricas.retirosYsmael,
    capital_neto_victor:
      metricas.aportesVictor + metricas.gananciaNetaPorSocio - metricas.retirosVictor,
    capital_cierre_ysmael: metricas.capitalCierreYsmael,
    capital_cierre_victor: metricas.capitalCierreVictor,
    fecha_cierre: serverTimestamp(),
  };

  await setDoc(cierreRef, payload, { merge: false });
  await setDoc(
    doc(db, 'finanzas', 'config'),
    {
      ultimo_cierre: metricas.periodo,
      updated_at: serverTimestamp(),
    },
    { merge: true }
  );

  return { id: metricas.periodo, ...payload };
}

/**
 * Verifica si el mes calendario anterior aún no tiene cierre y lo genera automáticamente.
 * Solo actúa cuando el corte tiene `cierre_automatico_activo === true` (habilitado tras Fase 3)
 * para no alterar datos históricos antes de la migración controlada.
 */
export async function verificarYEjecutarCierreAutomatico() {
  const corteSnap = await getDoc(doc(db, 'finanzas', 'corte_contable'));
  if (!corteSnap.exists()) return null;
  const corteData = corteSnap.data();
  if (!corteData.activo || !corteData.cierre_automatico_activo) return null;

  const corte = {
    ...corteData,
    fecha_corte_js: parseFechaMovimiento(corteData.fecha_corte),
  };

  const now = new Date();
  const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevYear = prevDate.getFullYear();
  const prevMonth = prevDate.getMonth();
  const prevPeriodo = `${prevYear}-${String(prevMonth + 1).padStart(2, '0')}`;

  if (corte.fecha_corte_js) {
    const finMesPrevio = new Date(prevYear, prevMonth + 1, 1);
    if (corte.fecha_corte_js >= finMesPrevio) return null;
  }

  const prevRef = doc(db, 'cierres_mensuales', prevPeriodo);
  const prevSnap = await getDoc(prevRef);
  if (prevSnap.exists()) return null;

  // Buscar cierre del mes previo al mes a cerrar (para encadenar capital_cierre_*)
  const prevPrevDate = new Date(prevYear, prevMonth - 1, 1);
  const prevPrevPeriodo = `${prevPrevDate.getFullYear()}-${String(prevPrevDate.getMonth() + 1).padStart(2, '0')}`;
  const prevPrevSnap = await getDoc(doc(db, 'cierres_mensuales', prevPrevPeriodo));
  const cierreAnterior = prevPrevSnap.exists()
    ? { id: prevPrevSnap.id, ...prevPrevSnap.data() }
    : null;

  const metricas = await calcularMetricasMensuales({
    year: prevYear,
    monthIndex: prevMonth,
    corte,
    cierreAnterior,
  });

  if (metricas.preCorte) return null;

  // Re-verificar justo antes de escribir para minimizar carrera entre pestañas
  const checkAgain = await getDoc(prevRef);
  if (checkAgain.exists()) return null;

  return guardarCierreMensual({ metricas, automatico: true });
}
