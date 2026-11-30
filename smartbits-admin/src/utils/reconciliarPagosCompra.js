import {
  collection,
  doc,
  getDocs,
  increment,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Monto efectivo que un movimiento de compras_inventario descontó de su cuenta
 * (en la moneda nativa de esa cuenta: BS si moneda_original === 'BS', si no USD).
 * Coincide exactamente con la lógica de reversión de Movimientos.jsx.
 */
export function getMontoDescontadoMovimiento(mov) {
  if (!mov) return 0;
  if (mov.moneda_original === 'BS') {
    return round2(Number(mov.monto_original ?? mov.monto ?? 0));
  }
  return round2(Number(mov.monto ?? mov.monto_original ?? 0));
}

/**
 * Construye los payloads de nuevos movimientos a partir de pagosCompra del formulario.
 */
export function construirMovimientosCompra({
  pagosCompra = [],
  todasCuentas = [],
  tasaCambio = 0,
  tipo = 'laptop', // 'laptop' | 'componente'
  itemId = null,
  itemNombre = '',
  fechaPreservada = null,
  esReajuste = false,
}) {
  const esLaptop = tipo === 'laptop';
  const categoria = esLaptop ? 'compra_inventario' : 'compra_componente';
  const prefijoConcepto = esLaptop ? 'Compra equipo' : 'Compra componente';

  const movimientos = [];

  for (const p of pagosCompra) {
    const montoNum = parseFloat(p.monto) || 0;
    if (montoNum <= 0 || !p.metodoId) continue;

    const cuentaObj = todasCuentas.find((c) => c.key === p.metodoId);
    const comisionPct = Number(p.comisionPct) || 0;
    const comisionMonto = round2(montoNum * (comisionPct / 100));
    const montoTotal = round2(montoNum + comisionMonto);

    const esBs = cuentaObj?.moneda === 'BS';
    const montoADescontar =
      esBs && tasaCambio > 0 ? round2(montoTotal * tasaCambio) : montoTotal;

    const datos = {
      categoria,
      concepto:
        comisionMonto > 0
          ? `${prefijoConcepto}: ${itemNombre} ($${montoNum.toFixed(2)} + $${comisionMonto.toFixed(2)} com.)`
          : `${prefijoConcepto}: ${itemNombre}`,
      monto: montoTotal,
      monto_base: round2(montoNum),
      comision_monto: comisionMonto,
      comision_pct: comisionPct,
      monto_original: montoADescontar,
      moneda_original: esBs ? 'BS' : 'USD',
      tasa_cambio: esBs && tasaCambio > 0 ? tasaCambio : 1,
      metodo_pago: p.metodoId,
      fecha: fechaPreservada || serverTimestamp(),
    };

    if (esLaptop && itemId) {
      datos.laptop_id = itemId;
      datos.laptop_modelo = itemNombre;
    } else if (!esLaptop && itemId) {
      datos.componente_id = itemId;
    }

    if (esReajuste) {
      datos.reajustado_en = serverTimestamp();
    }

    movimientos.push({
      coleccion: 'compras_inventario',
      datos,
      montoCuenta: montoADescontar,
      moneda: esBs ? 'BS' : 'USD',
    });
  }

  return movimientos;
}

/**
 * Normaliza un conjunto de movimientos o pagos para comparar si hubo un cambio real
 * en cuentas, montos base o comisiones (sin depender del orden ni de cambios posteriores
 * en la tasa de cambio cuando el usuario edita otros campos de la ficha).
 */
function firmaMovimientosExistentes(movimientos = []) {
  return movimientos
    .filter((m) => m && m.metodo_pago)
    .map((m) => {
      const montoBase =
        m.monto_base !== undefined && m.monto_base !== null
          ? round2(m.monto_base)
          : round2(Number(m.monto || 0) - Number(m.comision_monto || 0));
      const comisionPct = round2(m.comision_pct || 0);
      const montoTotal = round2(m.monto || 0);
      return `${m.metodo_pago}|${montoBase.toFixed(2)}|${comisionPct.toFixed(2)}|${montoTotal.toFixed(2)}`;
    })
    .sort()
    .join(';;');
}

function firmaPagosFormulario(pagosCompra = []) {
  return pagosCompra
    .filter((p) => (parseFloat(p.monto) || 0) > 0 && p.metodoId)
    .map((p) => {
      const montoBase = round2(parseFloat(p.monto) || 0);
      const comisionPct = round2(Number(p.comisionPct) || 0);
      const comisionMonto = round2(montoBase * (comisionPct / 100));
      const montoTotal = round2(montoBase + comisionMonto);
      return `${p.metodoId}|${montoBase.toFixed(2)}|${comisionPct.toFixed(2)}|${montoTotal.toFixed(2)}`;
    })
    .sort()
    .join(';;');
}

/**
 * Compara si dos arrays de pagosCompra (ej. el cargado de la ficha vs el editado)
 * tienen diferencias en cuentas, montos o comisiones.
 */
export function pagosFormularioCambiaron(pagosIniciales = [], pagosActuales = []) {
  return firmaPagosFormulario(pagosIniciales) !== firmaPagosFormulario(pagosActuales);
}

/**
 * Obtiene la fecha más temprana entre los movimientos existentes para conservar
 * la posición cronológica original al reajustar una compra.
 */
export function obtenerFechaOriginal(movimientosExistentes = []) {
  let mejorFecha = null;
  let mejorMs = Infinity;

  for (const m of movimientosExistentes) {
    if (!m?.fecha) continue;
    const ms =
      typeof m.fecha.toDate === 'function'
        ? m.fecha.toDate().getTime()
        : new Date(m.fecha).getTime();
    if (Number.isFinite(ms) && ms < mejorMs) {
      mejorMs = ms;
      mejorFecha = m.fecha;
    }
  }

  return mejorFecha;
}

/**
 * Calcula el plan de reconciliación financiera entre los movimientos actuales en
 * `compras_inventario` y los pagos editados en el formulario.
 *
 * Reglas de seguridad:
 * - Si existen movimientos en `compras_inventario` y coinciden exactamente con el formulario,
 *   `requiereReajuste` es `false` (no toca Finanzas).
 * - Si existen movimientos y difieren del formulario (ya sea por edición actual o por un desfase
 *   previo en la ficha), revierte exactamente lo debitado anteriormente y aplica los nuevos pagos.
 * - Si NO existen movimientos previos en `compras_inventario`:
 *   - Si la ficha tampoco tenía pagos (> 0) inicialmente y ahora el usuario ingresa un pago,
 *     se registra el nuevo débito normalmente.
 *   - Si la ficha ya tenía pagos (> 0) pero no hay movimiento vinculado (ej. registro legado o
 *     movimiento borrado manualmente en Finanzas), `sinMovimientoPrevio` es `true` y solo se
 *     registra un nuevo débito si `forzarCrearSinPrevio === true`.
 */
export function calcularPlanReconciliacion({
  movimientosExistentes = [],
  pagosInicialesFicha = [],
  pagosActuales = [],
  todasCuentas = [],
  tasaCambio = 0,
  tipo = 'laptop',
  itemId = null,
  itemNombre = '',
  forzarCrearSinPrevio = false,
}) {
  const tieneMovimientosPrevios = movimientosExistentes.length > 0;
  const totalInicialFicha = pagosInicialesFicha.reduce(
    (acc, p) => acc + (parseFloat(p.monto) || 0),
    0
  );
  const totalActual = pagosActuales.reduce(
    (acc, p) => acc + (parseFloat(p.monto) || 0),
    0
  );

  // Caso especial: ficha legada (tenía pagos guardados, pero no existe movimiento en compras_inventario)
  const sinMovimientoPrevio = !tieneMovimientosPrevios && totalInicialFicha > 0;

  if (sinMovimientoPrevio && !forzarCrearSinPrevio) {
    return {
      requiereReajuste: false,
      sinMovimientoPrevio: true,
      fichaCambiadaSinPrevio: pagosFormularioCambiaron(pagosInicialesFicha, pagosActuales),
      desfasePrevioDetectado: false,
      deltasPorCuenta: {},
      resumenAjustes: [],
      movimientosAEliminar: [],
      movimientosACrear: [],
    };
  }

  // Si no hay movimientos previos ni pagos actuales, no hay nada que hacer
  if (!tieneMovimientosPrevios && totalActual <= 0) {
    return {
      requiereReajuste: false,
      sinMovimientoPrevio: false,
      fichaCambiadaSinPrevio: false,
      desfasePrevioDetectado: false,
      deltasPorCuenta: {},
      resumenAjustes: [],
      movimientosAEliminar: [],
      movimientosACrear: [],
    };
  }

  const firmaPrev = firmaMovimientosExistentes(movimientosExistentes);
  const firmaForm = firmaPagosFormulario(pagosActuales);
  const firmaFichaInicial = firmaPagosFormulario(pagosInicialesFicha);

  if (tieneMovimientosPrevios && firmaPrev === firmaForm) {
    return {
      requiereReajuste: false,
      sinMovimientoPrevio: false,
      fichaCambiadaSinPrevio: false,
      desfasePrevioDetectado: false,
      deltasPorCuenta: {},
      resumenAjustes: [],
      movimientosAEliminar: [],
      movimientosACrear: [],
    };
  }

  // Detectar si el desfase ya existía antes de que el usuario tocara el formulario
  const desfasePrevioDetectado =
    tieneMovimientosPrevios && firmaPrev !== firmaFichaInicial && firmaForm === firmaFichaInicial;

  const deltasPorCuenta = {};

  // 1. Reintegrar lo descontado por los movimientos anteriores
  for (const mov of movimientosExistentes) {
    if (!mov?.metodo_pago) continue;
    const montoReintegro = getMontoDescontadoMovimiento(mov);
    if (montoReintegro > 0) {
      deltasPorCuenta[mov.metodo_pago] = round2(
        (deltasPorCuenta[mov.metodo_pago] || 0) + montoReintegro
      );
    }
  }

  // 2. Construir nuevos movimientos y restar sus débitos
  const fechaPreservada = obtenerFechaOriginal(movimientosExistentes);
  const movimientosACrear = construirMovimientosCompra({
    pagosCompra: pagosActuales,
    todasCuentas,
    tasaCambio,
    tipo,
    itemId,
    itemNombre,
    fechaPreservada,
    esReajuste: tieneMovimientosPrevios,
  });

  for (const mov of movimientosACrear) {
    const key = mov.datos.metodo_pago;
    deltasPorCuenta[key] = round2((deltasPorCuenta[key] || 0) - mov.montoCuenta);
  }

  // Limpiar cuentas con delta neto 0
  const deltasNetos = {};
  for (const [key, val] of Object.entries(deltasPorCuenta)) {
    const rounded = round2(val);
    if (rounded !== 0) {
      deltasNetos[key] = rounded;
    }
  }

  const resumenAjustes = Object.entries(deltasNetos).map(([cuentaKey, delta]) => {
    const cuentaObj = todasCuentas.find((c) => c.key === cuentaKey);
    return {
      cuentaKey,
      label: cuentaObj?.label || cuentaKey,
      moneda: cuentaObj?.moneda || 'USD',
      delta, // positivo = se devuelve a la cuenta, negativo = se debita de la cuenta
    };
  });

  return {
    requiereReajuste: true,
    sinMovimientoPrevio,
    fichaCambiadaSinPrevio: false,
    desfasePrevioDetectado,
    deltasPorCuenta: deltasNetos,
    resumenAjustes,
    movimientosAEliminar: movimientosExistentes.map((m) => m.id).filter(Boolean),
    movimientosACrear,
  };
}

/**
 * Consulta en Firestore los movimientos de compra base vinculados a una laptop o componente
 * (excluye expresamente 'envio' y 'gasto_extra').
 */
export async function cargarMovimientosCompraDeItem(db, tipo, itemId) {
  if (!itemId) return [];
  const esLaptop = tipo === 'laptop';
  const campoId = esLaptop ? 'laptop_id' : 'componente_id';
  const categoriaEsperada = esLaptop ? 'compra_inventario' : 'compra_componente';

  const q = query(collection(db, 'compras_inventario'), where(campoId, '==', itemId));
  const snap = await getDocs(q);

  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((m) => m.categoria === categoriaEsperada);
}

/**
 * Agrega al writeBatch de Firestore las operaciones necesarias para reconciliar
 * `compras_inventario` y `caja/saldos` según el plan calculado.
 */
export function aplicarPlanReconciliacionEnBatch(batch, db, plan) {
  if (!plan?.requiereReajuste) return;

  for (const movId of plan.movimientosAEliminar) {
    batch.delete(doc(db, 'compras_inventario', movId));
  }

  for (const mov of plan.movimientosACrear) {
    const newRef = doc(collection(db, mov.coleccion));
    batch.set(newRef, mov.datos);
  }

  const deltaEntries = Object.entries(plan.deltasPorCuenta || {});
  if (deltaEntries.length > 0) {
    const cajaUpdates = { updated_at: new Date() };
    for (const [cuentaKey, delta] of deltaEntries) {
      cajaUpdates[cuentaKey] = increment(delta);
    }
    batch.update(doc(db, 'caja', 'saldos'), cajaUpdates);
  }
}
