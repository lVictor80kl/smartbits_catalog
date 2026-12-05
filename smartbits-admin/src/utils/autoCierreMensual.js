import { collection, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import {
  MES_LABELS,
  calcularMetricasMensuales,
  getRangoMes,
  guardarCierreMensual,
  parseFechaMovimiento,
  round2
} from './capitalSocios';

// Guard singleton en memoria para evitar ejecuciones paralelas dentro de la misma pestaña
let promesaEnVuelo = null;
const SESSION_KEY_NOTIF = 'smartbits_auto_cierres_recientes';

export const MES_CORTOS = [
  'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
  'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'
];

export function toPeriodoKey(anio, mesIndex) {
  return `${anio}-${String(mesIndex + 1).padStart(2, '0')}`;
}

export function parsePeriodoKey(periodoKey) {
  if (!periodoKey || typeof periodoKey !== 'string') return null;
  const [yStr, mStr] = periodoKey.split('-');
  const anio = Number(yStr);
  const mesIndex = Number(mStr) - 1;
  if (!Number.isInteger(anio) || !Number.isInteger(mesIndex) || mesIndex < 0 || mesIndex > 11) {
    return null;
  }
  return { anio, mesIndex };
}

export function getPeriodoAnterior(anio, mesIndex) {
  if (mesIndex === 0) {
    return { anio: anio - 1, mesIndex: 11, periodoKey: toPeriodoKey(anio - 1, 11) };
  }
  return { anio, mesIndex: mesIndex - 1, periodoKey: toPeriodoKey(anio, mesIndex - 1) };
}

/**
 * Calcula márgenes de rentabilidad y ROI sobre COGS.
 */
export function calcularIndicesRentabilidad({ ventasTotales = 0, cogs = 0, gananciaBruta = 0, gananciaNeta = 0 }) {
  const v = Number(ventasTotales) || 0;
  const c = Number(cogs) || 0;
  const gb = Number(gananciaBruta) || 0;
  const gn = Number(gananciaNeta) || 0;
  return {
    margenBrutoPct: v > 0 ? round2((gb / v) * 100) : 0,
    margenNetoPct: v > 0 ? round2((gn / v) * 100) : 0,
    roiCogsPct: c > 0 ? round2((gb / c) * 100) : 0
  };
}

/**
 * Calcula la variación porcentual MoM (mes actual vs. mes anterior cerrado).
 */
export function calcularComparativaMoM(actual, anterior) {
  if (!actual || !anterior) return null;

  const calcDelta = (valActual, valAnterior) => {
    const a = Number(valActual) || 0;
    const b = Number(valAnterior) || 0;
    if (b === 0) return null;
    return round2(((a - b) / Math.abs(b)) * 100);
  };

  return {
    periodoAnterior: anterior.mes || anterior.periodo,
    ventasTotales: calcDelta(actual.ventasTotales, anterior.ventasTotales),
    cogs: calcDelta(actual.cogs, anterior.cogs),
    gananciaBruta: calcDelta(actual.gananciaBruta, anterior.gananciaBruta),
    gastosOp: calcDelta(actual.gastosOp, anterior.gastosOp),
    gananciaNeta: calcDelta(actual.gananciaNeta, anterior.gananciaNeta),
    margenNetoPp: round2((Number(actual.margenNetoPct) || 0) - (Number(anterior.margenNetoPct) || 0))
  };
}

/**
 * Calcula la proyección lineal de cierre de mes (Run-Rate) para el mes en curso.
 */
export function calcularProyeccionRunRate(metricas, anio, mesIndex, fechaRef = new Date()) {
  if (!metricas || metricas.preCorte) return null;
  const diasDelMes = new Date(anio, mesIndex + 1, 0).getDate();
  const diaActual = Math.min(Math.max(fechaRef.getDate(), 1), diasDelMes);
  const factor = diasDelMes / diaActual;

  return {
    diaActual,
    diasDelMes,
    progresoPct: round2((diaActual / diasDelMes) * 100),
    esTemprana: diaActual <= 3,
    ventasProyectadas: round2((Number(metricas.ventasTotales) || 0) * factor),
    gananciaBrutaProyectada: round2((Number(metricas.gananciaBruta) || 0) * factor),
    gananciaNetaProyectada: round2((Number(metricas.gananciaNeta) || 0) * factor)
  };
}

/**
 * Normaliza un documento guardado en `cierres_mensuales` (v2/v3 o legado)
 * al formato estándar usado por la UI de Reportes y cierres.
 */
export function normalizarCierreGuardado(docData) {
  if (!docData) return null;
  const parsed = parsePeriodoKey(docData.periodo || docData.id);
  const anio = docData.anio ?? parsed?.anio ?? new Date().getFullYear();
  const mesIndex = docData.mes_index ?? parsed?.mesIndex ?? 0;

  const ventasTotales = Number(docData.ventas_totales) || 0;
  const cogs = Number(docData.cogs) || 0;
  const gananciaBruta =
    docData.ganancia_bruta !== undefined ? Number(docData.ganancia_bruta) : ventasTotales - cogs;
  const reembolsos = Number(docData.reembolsos) || 0;
  const gastosOp = Number(docData.gastos_operativos) || 0;
  const diferenciales = Number(docData.diferencial_cambiario) || 0;
  const revaluacionBs = Number(docData.revaluacion_cambiaria ?? docData.revaluacion_bs) || 0;
  const ajustesManualesUsd = Number(docData.ajustes_caja_usd ?? docData.ajustes_manuales_usd) || 0;
  const gananciaNeta = Number(docData.ganancia_neta) || 0;
  const gananciaNetaPorSocio =
    docData.ganancia_neta_por_socio !== undefined
      ? Number(docData.ganancia_neta_por_socio)
      : gananciaNeta / 2;

  const aportesYsmael = Number(docData.aportes_ysmael) || 0;
  const aportesVictor = Number(docData.aportes_victor) || 0;
  const retirosYsmael = Number(docData.retiros_ysmael) || 0;
  const retirosVictor = Number(docData.retiros_victor) || 0;

  const variacionNetaYsmael = Number(
    docData.capital_neto_ysmael ??
      docData.variacion_neta_ysmael ??
      aportesYsmael + gananciaNetaPorSocio - retirosYsmael
  );
  const variacionNetaVictor = Number(
    docData.capital_neto_victor ??
      docData.variacion_neta_victor ??
      aportesVictor + gananciaNetaPorSocio - retirosVictor
  );

  const indices = calcularIndicesRentabilidad({
    ventasTotales,
    cogs,
    gananciaBruta,
    gananciaNeta
  });

  const capInicialY = docData.capital_base_ysmael ?? docData.capital_inicial_ysmael;
  const capInicialV = docData.capital_base_victor ?? docData.capital_inicial_victor;
  const capCierreY = docData.capital_cierre_ysmael ?? docData.capital_cerrado_ysmael;
  const capCierreV = docData.capital_cierre_victor ?? docData.capital_cerrado_victor;

  return {
    id: docData.id || docData.periodo,
    periodo: docData.periodo || toPeriodoKey(anio, mesIndex),
    anio,
    mesIndex,
    mes: docData.mes_label || `${MES_LABELS[mesIndex]} ${anio}`,
    formula_version: docData.formula_version || 1,
    preCorte: false,
    cerrado: true,
    automatico: Boolean(docData.automatico),
    fechaCierre: docData.fecha_cierre || null,
    cantidadVentas: Number(docData.cantidad_ventas) || 0,
    ventasTotales,
    cogs,
    gananciaBruta,
    reembolsos,
    gastosOp,
    diferenciales,
    revaluacionBs,
    ajustesManualesUsd,
    gananciaNeta,
    gananciaNetaPorSocio,
    aportesYsmael,
    aportesVictor,
    aportesTotal: aportesYsmael + aportesVictor,
    retirosYsmael,
    retirosVictor,
    retirosTotal: retirosYsmael + retirosVictor,
    variacionNetaYsmael,
    variacionNetaVictor,
    capitalInicialYsmael: capInicialY !== undefined && capInicialY !== null ? Number(capInicialY) : null,
    capitalInicialVictor: capInicialV !== undefined && capInicialV !== null ? Number(capInicialV) : null,
    capitalCerradoYsmael: capCierreY !== undefined && capCierreY !== null ? Number(capCierreY) : null,
    capitalCerradoVictor: capCierreV !== undefined && capCierreV !== null ? Number(capCierreV) : null,
    capital_cierre_ysmael: capCierreY !== undefined && capCierreY !== null ? Number(capCierreY) : null,
    capital_cierre_victor: capCierreV !== undefined && capCierreV !== null ? Number(capCierreV) : null,
    margenBrutoPct: docData.margen_bruto_pct !== undefined ? Number(docData.margen_bruto_pct) : indices.margenBrutoPct,
    margenNetoPct: docData.margen_neto_pct !== undefined ? Number(docData.margen_neto_pct) : indices.margenNetoPct,
    roiCogsPct: docData.roi_cogs_pct !== undefined ? Number(docData.roi_cogs_pct) : indices.roiCogsPct
  };
}

/**
 * Devuelve la lista ordenada cronológicamente de meses calendario COMPLETOS
 * entre la fecha del corte contable y el mes anterior a fechaReferencia
 * que aún no tienen documento en cierresExistentesMap.
 */
export function obtenerMesesPendientesCierre(corte, cierresExistentesMap, fechaReferencia = new Date()) {
  if (!corte?.activo) return [];

  const fechaCorte = parseFechaMovimiento(corte.fecha_corte_js || corte.fecha_corte);
  if (!fechaCorte) return [];

  const anioActual = fechaReferencia.getFullYear();
  const mesActual = fechaReferencia.getMonth();

  let y = fechaCorte.getFullYear();
  let m = fechaCorte.getMonth();
  const pendientes = [];

  while (y < anioActual || (y === anioActual && m < mesActual)) {
    const periodoKey = toPeriodoKey(y, m);
    if (!cierresExistentesMap.has(periodoKey)) {
      const { finExclusivo } = getRangoMes(y, m);
      if (fechaCorte < finExclusivo) {
        pendientes.push({ anio: y, mesIndex: m, periodoKey });
      }
    }
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
  }

  return pendientes;
}

/**
 * Ejecuta el auto-cierre mensual idempotente y cronológico para todos los meses completos pendientes,
 * usando directamente el motor de Conciliación v3 (`capitalSocios.js`).
 *
 * Protección pre-migración: solo actúa cuando `corte.cierre_automatico_activo === true`
 * (habilitado tras la Fase 3 de migración).
 */
export async function ejecutarAutoCierresPendientes({
  db,
  corte,
  fechaReferencia = new Date(),
  forzar = false
}) {
  if (!db || !corte?.activo) {
    return { cerrados: [], omitido: 'sin_corte' };
  }

  if (!forzar && corte.cierre_automatico_activo !== true) {
    return { cerrados: [], omitido: 'pendiente_migracion_v3' };
  }

  if (promesaEnVuelo) {
    return promesaEnVuelo;
  }

  promesaEnVuelo = (async () => {
    try {
      const snapCierres = await getDocs(collection(db, 'cierres_mensuales'));
      const cierresMap = new Map();
      snapCierres.docs.forEach((d) => {
        const data = d.data();
        const key = data.periodo || d.id;
        if (/^\d{4}-\d{2}$/.test(key)) {
          cierresMap.set(key, { id: d.id, ...data });
        }
      });

      const pendientes = obtenerMesesPendientesCierre(corte, cierresMap, fechaReferencia);
      if (pendientes.length === 0) {
        return { cerrados: [], omitido: null };
      }

      const cerradosNuevos = [];

      for (const mes of pendientes) {
        const cierreRef = doc(db, 'cierres_mensuales', mes.periodoKey);
        const yaExiste = await getDoc(cierreRef);
        if (yaExiste.exists()) {
          cierresMap.set(mes.periodoKey, { id: yaExiste.id, ...yaExiste.data() });
          continue;
        }

        // Buscar el cierre v2/v3 más reciente anterior a este período
        const previos = Array.from(cierresMap.keys())
          .filter((k) => k < mes.periodoKey)
          .sort();
        const cierreAnterior = previos.length > 0 ? cierresMap.get(previos[previos.length - 1]) : null;

        const metricas = await calcularMetricasMensuales({
          year: mes.anio,
          monthIndex: mes.mesIndex,
          corte,
          cierreAnterior
        });

        if (metricas.preCorte) continue;

        // Re-verificar justo antes de escribir para evitar carrera entre pestañas
        const checkAgain = await getDoc(cierreRef);
        if (checkAgain.exists()) {
          cierresMap.set(mes.periodoKey, { id: checkAgain.id, ...checkAgain.data() });
          continue;
        }

        const guardado = await guardarCierreMensual({ metricas, automatico: true });

        // Enriquecer con índices de rentabilidad congelados y metadatos de año/mes
        const indices = calcularIndicesRentabilidad({
          ventasTotales: metricas.ventasTotales,
          cogs: metricas.cogs,
          gananciaBruta: metricas.gananciaBruta,
          gananciaNeta: metricas.gananciaNeta
        });
        await setDoc(
          cierreRef,
          {
            anio: mes.anio,
            mes_index: mes.mesIndex,
            cantidad_ventas: metricas.cantidadVentas,
            margen_bruto_pct: indices.margenBrutoPct,
            margen_neto_pct: indices.margenNetoPct,
            roi_cogs_pct: indices.roiCogsPct
          },
          { merge: true }
        );

        cierresMap.set(mes.periodoKey, {
          ...guardado,
          anio: mes.anio,
          mes_index: mes.mesIndex,
          cantidad_ventas: metricas.cantidadVentas,
          margen_bruto_pct: indices.margenBrutoPct,
          margen_neto_pct: indices.margenNetoPct,
          roi_cogs_pct: indices.roiCogsPct
        });

        cerradosNuevos.push({
          periodo: mes.periodoKey,
          mes_label: metricas.mes
        });
      }

      if (cerradosNuevos.length > 0) {
        try {
          sessionStorage.setItem(SESSION_KEY_NOTIF, JSON.stringify(cerradosNuevos));
          window.dispatchEvent(
            new CustomEvent('smartbits:auto-cierre-completado', { detail: cerradosNuevos })
          );
        } catch {
          // noop
        }
      }

      return { cerrados: cerradosNuevos, omitido: null };
    } catch (err) {
      console.error('[AutoCierre] Error ejecutando auto-cierre mensual:', err);
      return { cerrados: [], error: err.message };
    } finally {
      promesaEnVuelo = null;
    }
  })();

  return promesaEnVuelo;
}

export function leerCierresRecientesSesion() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY_NOTIF);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function limpiarCierresRecientesSesion() {
  try {
    sessionStorage.removeItem(SESSION_KEY_NOTIF);
  } catch {
    // noop
  }
}
