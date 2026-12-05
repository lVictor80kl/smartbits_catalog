import { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import {
  MES_LABELS,
  calcularCapitalSocios,
  getRangoMes,
  parseFechaMovimiento,
  round2
} from './capitalSocios';
import {
  calcularComparativaMoM,
  calcularIndicesRentabilidad,
  calcularProyeccionRunRate,
  getPeriodoAnterior,
  normalizarCierreGuardado,
  toPeriodoKey
} from './autoCierreMensual';

// Las 9 colecciones exactas del motor unificado de Conciliación v3 (capitalSocios.js)
const COLECCIONES_V3 = [
  { key: 'ingresos', nombre: 'historico_ingresos' },
  { key: 'ventas', nombre: 'ventas' },
  { key: 'reembolsos', nombre: 'reembolsos' },
  { key: 'gastosOp', nombre: 'gastos_operativos' },
  { key: 'retiros', nombre: 'gastos_personales' },
  { key: 'transferencias', nombre: 'transferencias_internas' },
  { key: 'aportes', nombre: 'aportes_socios' },
  { key: 'revaluaciones', nombre: 'revaluaciones_cambiarias' },
  { key: 'ajustesCaja', nombre: 'auditoria_caja' }
];

/**
 * Suscripción en tiempo real a `cierres_mensuales`.
 */
export function useCierresMensuales() {
  const [cierres, setCierres] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'cierres_mensuales'),
      (snap) => {
        const docs = snap.docs
          .map((d) => normalizarCierreGuardado({ id: d.id, ...d.data() }))
          .filter(Boolean)
          .sort((a, b) => (b.periodo || '').localeCompare(a.periodo || ''));
        setCierres(docs);
        setLoading(false);
      },
      (err) => {
        console.error('[useCierresMensuales] Error cargando cierres:', err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  const cierresByPeriodo = useMemo(() => {
    const map = new Map();
    cierres.forEach((c) => {
      if (c.periodo) map.set(c.periodo, c);
    });
    return map;
  }, [cierres]);

  const periodosCerradosSet = useMemo(() => new Set(cierresByPeriodo.keys()), [cierresByPeriodo]);

  return { cierres, cierresByPeriodo, periodosCerradosSet, loading };
}

function getRangoConCorte(year, monthIndex, corte) {
  let { inicio, finExclusivo } = getRangoMes(year, monthIndex);
  let preCorte = false;

  if (corte?.fecha_corte || corte?.fecha_corte_js) {
    const fechaCorte = parseFechaMovimiento(corte.fecha_corte_js || corte.fecha_corte);
    if (fechaCorte) {
      if (fechaCorte >= finExclusivo) {
        preCorte = true;
      } else if (fechaCorte > inicio && fechaCorte < finExclusivo) {
        inicio = fechaCorte;
      }
    }
  }
  return { inicio, finExclusivo, preCorte };
}

/**
 * Hook principal de la pestaña "Reportes y cierres":
 * - Mes actual: escucha en tiempo real (onSnapshot) las 9 colecciones de Conciliación v3
 *   usando el rango semiabierto [inicio, finExclusivo) y calcula con `calcularCapitalSocios`.
 * - Mes pasado cerrado: lee la foto oficial congelada sin abrir listeners.
 * - Mes pasado pendiente de cierre: lectura puntual (getDocs) sin listeners.
 */
export function useReporteMensualVivo({ selectedYear, selectedMonth, corte, cierresByPeriodo }) {
  const ahora = new Date();
  const anioActual = ahora.getFullYear();
  const mesActual = ahora.getMonth();

  const periodoKey = toPeriodoKey(selectedYear, selectedMonth);
  const esMesActual = selectedYear === anioActual && selectedMonth === mesActual;
  const esMesFuturo =
    selectedYear > anioActual || (selectedYear === anioActual && selectedMonth > mesActual);

  const cierreGuardado = !esMesActual ? cierresByPeriodo.get(periodoKey) || null : null;

  const [coleccionesData, setColeccionesData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [ultimaActualizacion, setUltimaActualizacion] = useState(null);

  useEffect(() => {
    setError(null);

    if (esMesFuturo) {
      setColeccionesData(null);
      setLoading(false);
      return undefined;
    }

    if (cierreGuardado) {
      setColeccionesData(null);
      setLoading(false);
      return undefined;
    }

    const rango = getRangoConCorte(selectedYear, selectedMonth, corte);
    if (rango.preCorte) {
      setColeccionesData({ __preCorte: true });
      setLoading(false);
      return undefined;
    }

    // Mes en curso: tiempo real con onSnapshot
    if (esMesActual) {
      setLoading(true);
      const estadoLocal = {};
      const cargadas = new Set();

      const unsubs = COLECCIONES_V3.map(({ key, nombre }) => {
        const q = query(
          collection(db, nombre),
          where('fecha', '>=', rango.inicio),
          where('fecha', '<', rango.finExclusivo)
        );
        return onSnapshot(
          q,
          (snap) => {
            estadoLocal[key] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
            cargadas.add(key);
            if (cargadas.size === COLECCIONES_V3.length) {
              setColeccionesData({ ...estadoLocal });
              setUltimaActualizacion(new Date());
              setLoading(false);
            }
          },
          (err) => {
            console.error(`[useReporteMensualVivo] Error en listener ${nombre}:`, err);
            setError(err.message);
            setLoading(false);
          }
        );
      });

      return () => {
        unsubs.forEach((u) => u && u());
      };
    }

    // Mes pasado aún sin cierre: lectura puntual
    let cancelado = false;
    setLoading(true);
    (async () => {
      try {
        const entries = await Promise.all(
          COLECCIONES_V3.map(async ({ key, nombre }) => {
            const q = query(
              collection(db, nombre),
              where('fecha', '>=', rango.inicio),
              where('fecha', '<', rango.finExclusivo)
            );
            const snap = await getDocs(q);
            return [key, snap.docs.map((d) => ({ id: d.id, ...d.data() }))];
          })
        );
        if (!cancelado) {
          setColeccionesData(Object.fromEntries(entries));
          setUltimaActualizacion(new Date());
          setLoading(false);
        }
      } catch (err) {
        if (!cancelado) {
          console.error('[useReporteMensualVivo] Error leyendo mes histórico:', err);
          setError(err.message);
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelado = true;
    };
  }, [selectedYear, selectedMonth, corte, esMesActual, esMesFuturo, cierreGuardado]);

  const metricas = useMemo(() => {
    if (esMesFuturo) return null;
    if (cierreGuardado) return cierreGuardado;
    if (!coleccionesData) return null;

    const mesLabel = `${MES_LABELS[selectedMonth]} ${selectedYear}`;

    if (coleccionesData.__preCorte) {
      return {
        periodo: periodoKey,
        anio: selectedYear,
        mesIndex: selectedMonth,
        mes: mesLabel,
        preCorte: true
      };
    }

    // Buscar cierre previo v2/v3 para encadenar capital base
    const previos = Array.from(cierresByPeriodo.keys())
      .filter((k) => k < periodoKey)
      .sort();
    const cierreBase = previos.length > 0 ? cierresByPeriodo.get(previos[previos.length - 1]) : null;

    const calc = calcularCapitalSocios({
      corte,
      cierreBase,
      ingresos: coleccionesData.ingresos || [],
      reembolsos: coleccionesData.reembolsos || [],
      gastosOp: coleccionesData.gastosOp || [],
      transferencias: coleccionesData.transferencias || [],
      revaluaciones: coleccionesData.revaluaciones || [],
      ajustesCaja: coleccionesData.ajustesCaja || [],
      aportes: coleccionesData.aportes || [],
      retiros: coleccionesData.retiros || []
    });

    const ventas = coleccionesData.ventas || [];
    const cogs = ventas.reduce((acc, v) => acc + (Number(v.costo_total) || 0), 0);
    const gananciaBruta = calc.gananciaVentas;
    const gananciaNeta = calc.resultadoComun;

    const indices = calcularIndicesRentabilidad({
      ventasTotales: calc.ventasTotales,
      cogs,
      gananciaBruta,
      gananciaNeta
    });

    const variacionNetaYsmael = round2(calc.aportesYsmael + calc.mitadResultado - calc.retirosYsmael);
    const variacionNetaVictor = round2(calc.aportesVictor + calc.mitadResultado - calc.retirosVictor);

    return {
      periodo: periodoKey,
      anio: selectedYear,
      mesIndex: selectedMonth,
      mes: mesLabel,
      preCorte: false,
      cerrado: false,
      cantidadVentas: (coleccionesData.ingresos || []).length,
      ventasTotales: round2(calc.ventasTotales),
      cogs: round2(cogs),
      gananciaBruta: round2(gananciaBruta),
      reembolsos: round2(calc.totalReembolsos),
      gastosOp: round2(calc.totalGastosOp),
      diferenciales: round2(calc.totalDiferenciales),
      revaluacionBs: round2(calc.totalRevaluaciones),
      ajustesManualesUsd: round2(calc.totalAjustesCaja),
      gananciaNeta: round2(gananciaNeta),
      gananciaNetaPorSocio: round2(calc.mitadResultado),
      aportesYsmael: round2(calc.aportesYsmael),
      aportesVictor: round2(calc.aportesVictor),
      aportesTotal: round2(calc.aportesTotal),
      retirosYsmael: round2(calc.retirosYsmael),
      retirosVictor: round2(calc.retirosVictor),
      retirosTotal: round2(calc.retirosTotal),
      variacionNetaYsmael,
      variacionNetaVictor,
      capitalInicialYsmael: round2(calc.capitalBaseYsmael),
      capitalInicialVictor: round2(calc.capitalBaseVictor),
      capitalCerradoYsmael: round2(calc.capitalActualYsmael),
      capitalCerradoVictor: round2(calc.capitalActualVictor),
      margenBrutoPct: indices.margenBrutoPct,
      margenNetoPct: indices.margenNetoPct,
      roiCogsPct: indices.roiCogsPct
    };
  }, [esMesFuturo, cierreGuardado, coleccionesData, selectedYear, selectedMonth, periodoKey, cierresByPeriodo, corte]);

  const comparativaMoM = useMemo(() => {
    if (!metricas || metricas.preCorte) return null;
    const prev = getPeriodoAnterior(selectedYear, selectedMonth);
    const cierreAnterior = cierresByPeriodo.get(prev.periodoKey);
    if (!cierreAnterior) return null;
    return calcularComparativaMoM(metricas, cierreAnterior);
  }, [metricas, selectedYear, selectedMonth, cierresByPeriodo]);

  const proyeccion = useMemo(() => {
    if (!esMesActual || !metricas || metricas.preCorte) return null;
    return calcularProyeccionRunRate(metricas, selectedYear, selectedMonth, new Date());
  }, [esMesActual, metricas, selectedYear, selectedMonth]);

  return {
    periodoKey,
    metricas,
    comparativaMoM,
    proyeccion,
    esMesActual,
    esMesFuturo,
    esCerrado: Boolean(cierreGuardado),
    esPendienteCierre: !esMesActual && !esMesFuturo && !cierreGuardado && !metricas?.preCorte,
    loading,
    error,
    ultimaActualizacion
  };
}
