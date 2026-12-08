import { useState, useEffect } from 'react';
import { doc, onSnapshot, collection, query, where, orderBy } from 'firebase/firestore';
import {
  ShieldCheck, CheckCircle, AlertTriangle, Loader2, Calendar, Users, Layers
} from 'lucide-react';
import { db } from '../../../firebase';
import { useCorteContable } from '../../../utils/useCorteContable';
import { getCostoTotal } from '../../../utils/costos';
import { CUENTAS_FIJAS } from '../../../utils/useCuentasCaja';
import { normalizarTasas, resolverTasaCalculo } from '../../../utils/tasasCambio';
import {
  calcularCapitalSocios,
  calcularConciliacion,
  getUltimoCierre,
  getInicioPeriodoAbierto,
} from '../../../utils/capitalSocios';

const fmt = (v) =>
  `$${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmtSigned = (v) => {
  const num = Number(v || 0);
  if (Math.abs(num) < 0.005) return '$0.00';
  return `${num > 0 ? '+' : '-'}${fmt(Math.abs(num))}`;
};

export default function CapitalSociosDetalle({ onAbrirConfigCorte }) {
  const { corte, loading: loadingCorte, tieneCorte } = useCorteContable();

  const [caja, setCaja] = useState({});
  const [laptops, setLaptops] = useState([]);
  const [componentes, setComponentes] = useState([]);
  const [gastosOp, setGastosOp] = useState([]);
  const [gastosPers, setGastosPers] = useState([]);
  const [ingresos, setIngresos] = useState([]);
  const [transferencias, setTransferencias] = useState([]);
  const [aportesSocios, setAportesSocios] = useState([]);
  const [reembolsos, setReembolsos] = useState([]);
  const [revaluaciones, setRevaluaciones] = useState([]);
  const [ajustesCaja, setAjustesCaja] = useState([]);
  const [cierresHistorial, setCierresHistorial] = useState([]);
  const [loadedPeriodoMs, setLoadedPeriodoMs] = useState(null);

  useEffect(() => {
    const unsubCaja = onSnapshot(doc(db, 'caja', 'saldos'), (snap) => {
      if (snap.exists()) setCaja(snap.data());
    });
    const unsubLaptops = onSnapshot(collection(db, 'laptops'), (snap) => {
      setLaptops(snap.docs.map((d) => d.data()));
    });
    const unsubComp = onSnapshot(collection(db, 'componentes'), (snap) => {
      setComponentes(snap.docs.map((d) => d.data()));
    });
    const unsubCierres = onSnapshot(collection(db, 'cierres_mensuales'), (snap) => {
      setCierresHistorial(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    return () => {
      unsubCaja();
      unsubLaptops();
      unsubComp();
      unsubCierres();
    };
  }, []);

  const ultimoCierre = getUltimoCierre(cierresHistorial);
  const inicioPeriodoAbierto = getInicioPeriodoAbierto(corte, ultimoCierre);
  const inicioPeriodoMs = inicioPeriodoAbierto ? inicioPeriodoAbierto.getTime() : null;

  const loadingData = Boolean(inicioPeriodoMs && loadedPeriodoMs !== inicioPeriodoMs);

  useEffect(() => {
    if (!inicioPeriodoMs) return;

    const fechaInicio = new Date(inicioPeriodoMs);

    const unsubOp = onSnapshot(
      query(collection(db, 'gastos_operativos'), where('fecha', '>=', fechaInicio), orderBy('fecha', 'desc')),
      (snap) => setGastosOp(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (err) => console.error('Error gastos op:', err)
    );
    const unsubPers = onSnapshot(
      query(collection(db, 'gastos_personales'), where('fecha', '>=', fechaInicio), orderBy('fecha', 'desc')),
      (snap) => setGastosPers(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (err) => console.error('Error retiros:', err)
    );
    const unsubIng = onSnapshot(
      query(collection(db, 'historico_ingresos'), where('fecha', '>=', fechaInicio), orderBy('fecha', 'desc')),
      (snap) => setIngresos(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (err) => console.error('Error ingresos:', err)
    );
    const unsubTrans = onSnapshot(
      query(collection(db, 'transferencias_internas'), where('fecha', '>=', fechaInicio), orderBy('fecha', 'desc')),
      (snap) => {
        setTransferencias(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoadedPeriodoMs(inicioPeriodoMs);
      },
      (err) => {
        console.error('Error transferencias:', err);
        setLoadedPeriodoMs(inicioPeriodoMs);
      }
    );
    const unsubAportes = onSnapshot(
      query(collection(db, 'aportes_socios'), where('fecha', '>=', fechaInicio), orderBy('fecha', 'desc')),
      (snap) => setAportesSocios(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (err) => console.error('Error aportes:', err)
    );
    const unsubReemb = onSnapshot(
      query(collection(db, 'reembolsos'), where('fecha', '>=', fechaInicio), orderBy('fecha', 'desc')),
      (snap) => setReembolsos(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (err) => console.error('Error reembolsos:', err)
    );
    const unsubReval = onSnapshot(
      query(collection(db, 'revaluaciones_cambiarias'), where('fecha', '>=', fechaInicio), orderBy('fecha', 'desc')),
      (snap) => setRevaluaciones(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (err) => console.error('Error revaluaciones:', err)
    );
    const unsubAjustes = onSnapshot(
      query(collection(db, 'auditoria_caja'), where('fecha', '>=', fechaInicio), orderBy('fecha', 'desc')),
      (snap) => setAjustesCaja(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (err) => console.error('Error ajustes caja:', err)
    );

    return () => {
      unsubOp();
      unsubPers();
      unsubIng();
      unsubTrans();
      unsubAportes();
      unsubReemb();
      unsubReval();
      unsubAjustes();
    };
  }, [inicioPeriodoMs]);

  if (loadingCorte || loadingData) {
    return (
      <div className="bg-white dark:bg-gray-900 rounded-2xl border border-slate-200 dark:border-gray-800 p-12 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-gray-400">
        <Loader2 className="w-7 h-7 animate-spin text-brand-600" />
        <p className="text-sm font-medium">Cargando desglose de capital de socios...</p>
      </div>
    );
  }

  if (!tieneCorte) {
    return (
      <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200">Punto Cero no configurado</h3>
            <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
              Configura el corte contable inicial para calcular el desglose patrimonial de Ysmael y Víctor.
            </p>
          </div>
        </div>
        {onAbrirConfigCorte && (
          <button
            onClick={onAbrirConfigCorte}
            className="text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-xl transition-colors shrink-0"
          >
            Configurar Punto Cero →
          </button>
        )}
      </div>
    );
  }

  // Cálculo de activos para mostrar conciliación en vivo
  const todasCuentas = [...CUENTAS_FIJAS, ...(caja._cuentas_dinamicas || [])];
  const { tasas: tasasCaja } = normalizarTasas(caja.tasas || {});
  const tasaCorte = Number(corte?.tasa_cambio_corte) || null;
  const tasaCambio = resolverTasaCalculo(
    Number(caja.tasa_cambio) || tasaCorte || 1,
    tasasCaja,
    tasaCorte ? [tasaCorte] : []
  ).tasa;

  const totalCajaUSD = todasCuentas
    .filter((c) => c.moneda === 'USD')
    .reduce((acc, c) => acc + (Number(caja[c.key]) || 0), 0);
  const totalCajaBSenUSD = tasaCambio > 0
    ? todasCuentas
        .filter((c) => c.moneda === 'BS')
        .reduce((acc, c) => acc + (Number(caja[c.key]) || 0) / tasaCambio, 0)
    : 0;
  const totalCajaGlobal = totalCajaUSD + totalCajaBSenUSD;

  const estadosActivos = ['Disponible', 'Coming soon'];
  let totalInventarioActivo = 0;
  laptops.forEach((l) => {
    if (estadosActivos.includes(l.disponibilidad)) totalInventarioActivo += getCostoTotal(l);
  });
  componentes.forEach((c) => {
    if (estadosActivos.includes(c.disponibilidad)) totalInventarioActivo += getCostoTotal(c);
  });

  const capCalculado = calcularCapitalSocios({
    corte,
    cierreBase: ultimoCierre,
    ingresos,
    reembolsos,
    gastosOp,
    transferencias,
    revaluaciones,
    ajustesCaja,
    aportes: aportesSocios,
    retiros: gastosPers,
  });

  const {
    usaCierreBase,
    capitalBaseYsmael,
    capitalBaseVictor,
    gananciaVentas,
    totalReembolsos,
    totalGastosOp,
    totalDiferenciales,
    totalRevaluaciones,
    totalAjustesCaja,
    resultadoComun,
    conciliacionPatrimonioYsmael,
    conciliacionPatrimonioVictor,
    retirosYsmael,
    retirosVictor,
    aportesYsmael,
    aportesVictor,
    capitalActualYsmael,
    capitalActualVictor,
    capitalTotalSocios,
  } = capCalculado;

  const conciliacion = calcularConciliacion({
    totalCajaGlobal,
    totalInventarioActivo,
    capitalActualYsmael,
    capitalActualVictor,
  });

  const mitadGananciaVentas = gananciaVentas / 2;
  const mitadReembolsos = totalReembolsos / 2;
  const mitadGastosOp = totalGastosOp / 2;
  const mitadDiferencial = totalDiferenciales / 2;
  const mitadRevaluacion = totalRevaluaciones / 2;
  const mitadAjustesCaja = totalAjustesCaja / 2;

  const fechaCorteStr = corte?.fecha_corte_js
    ? corte.fecha_corte_js.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })
    : 'No registrada';

  const fechaInicioPeriodoStr = inicioPeriodoAbierto
    ? inicioPeriodoAbierto.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })
    : fechaCorteStr;

  const socios = [
    {
      key: 'ysmael',
      nombre: 'Ysmael',
      dotClass: 'bg-brand-500',
      badgeClass: 'text-brand-600 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/60',
      capitalActual: capitalActualYsmael,
      capitalBase: capitalBaseYsmael,
      conciliacionPatrimonio: conciliacionPatrimonioYsmael,
      aportes: aportesYsmael,
      retiros: retirosYsmael,
      variacionPeriodo: capitalActualYsmael - capitalBaseYsmael,
    },
    {
      key: 'victor',
      nombre: 'Víctor',
      dotClass: 'bg-purple-500',
      badgeClass: 'text-purple-600 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/60',
      capitalActual: capitalActualVictor,
      capitalBase: capitalBaseVictor,
      conciliacionPatrimonio: conciliacionPatrimonioVictor,
      aportes: aportesVictor,
      retiros: retirosVictor,
      variacionPeriodo: capitalActualVictor - capitalBaseVictor,
    },
  ];

  return (
    <div className="space-y-6">
      {/* BARRA DE CONTEXTO DEL PERÍODO Y CONCILIACIÓN */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl border border-slate-200 dark:border-gray-800 shadow-sm p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Users className="w-5 h-5 text-brand-600 dark:text-brand-400" />
            <h3 className="text-base font-black text-slate-800 dark:text-white">
              Desglose de Capital de Socios
            </h3>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              En vivo
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-gray-400 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              {usaCierreBase ? (
                <>
                  Base: <strong>Cierre {ultimoCierre.mes_label || ultimoCierre.periodo}</strong> · Movimientos desde{' '}
                  <strong>{fechaInicioPeriodoStr}</strong>
                </>
              ) : (
                <>
                  Base: <strong>Corte inicial (Punto Cero) del {fechaCorteStr}</strong> · Acumulado a hoy
                </>
              )}
            </span>
            {usaCierreBase && (
              <span className="text-slate-400 dark:text-gray-500">
                (Punto Cero original: {fechaCorteStr})
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-gray-800 border border-slate-200 dark:border-gray-700 text-xs">
            <span className="text-slate-500 dark:text-gray-400">Capital Total Socios: </span>
            <strong className="text-slate-900 dark:text-white">{fmt(capitalTotalSocios)}</strong>
          </div>

          <div
            className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 ${
              conciliacion.cuadrado
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
            }`}
          >
            {conciliacion.cuadrado ? (
              <CheckCircle className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
            )}
            <span>
              Conciliación: {conciliacion.cuadrado ? '$0.00' : fmtSigned(conciliacion.diferencia)}
            </span>
          </div>
        </div>
      </div>

      {/* TARJETAS DETALLADAS DE YSMAEL Y VÍCTOR */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {socios.map((s) => (
          <div
            key={s.key}
            className="bg-white dark:bg-gray-900 rounded-2xl border-2 border-brand-100 dark:border-gray-800 p-6 shadow-sm flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between">
                <h4 className="text-xl font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  <span className={`w-3 h-3 rounded-full ${s.dotClass}`} /> {s.nombre}
                </h4>
                <span className={`text-xs font-bold px-2.5 py-1 rounded-lg ${s.badgeClass}`}>
                  50% Utilidades
                </span>
              </div>

              <div className="mt-4">
                <p className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                  Capital Neto Actual
                </p>
                <h2
                  className={`text-3xl font-black mt-1 ${
                    s.capitalActual < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {fmt(s.capitalActual)}
                </h2>
              </div>
            </div>

            <div className="space-y-2 mt-5 pt-4 border-t border-slate-100 dark:border-gray-800 text-xs">
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>
                  {usaCierreBase
                    ? `Capital cerrado (${ultimoCierre.mes_label || ultimoCierre.periodo})`
                    : 'Capital inicial de corte'}
                </span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">{fmt(s.capitalBase)}</span>
              </div>

              {Math.abs(s.conciliacionPatrimonio) >= 0.005 && (
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>± Conciliación apertura</span>
                  <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                    {fmtSigned(s.conciliacionPatrimonio)}
                  </span>
                </div>
              )}

              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>+ 50% Ganancia ventas</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  +{fmt(mitadGananciaVentas)}
                </span>
              </div>

              {Math.abs(mitadReembolsos) >= 0.005 && (
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>+ 50% Reembolsos</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    +{fmt(mitadReembolsos)}
                  </span>
                </div>
              )}

              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>− 50% Gastos operativos</span>
                <span className="font-semibold text-red-600 dark:text-red-400">-{fmt(mitadGastosOp)}</span>
              </div>

              {(Math.abs(mitadDiferencial) >= 0.005 || Math.abs(mitadRevaluacion) >= 0.005) && (
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>± 50% Cambio / Reval. Bs</span>
                  <span
                    className={`font-semibold ${
                      mitadDiferencial + mitadRevaluacion >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {fmtSigned(mitadDiferencial + mitadRevaluacion)}
                  </span>
                </div>
              )}

              {Math.abs(mitadAjustesCaja) >= 0.005 && (
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>± 50% Ajustes manuales</span>
                  <span
                    className={`font-semibold ${
                      mitadAjustesCaja >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {fmtSigned(mitadAjustesCaja)}
                  </span>
                </div>
              )}

              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>(+) Aportes de capital</span>
                <span className="font-semibold text-blue-600 dark:text-blue-400">+{fmt(s.aportes)}</span>
              </div>

              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>− Retiros propios</span>
                <span className="font-semibold text-red-600 dark:text-red-400">-{fmt(s.retiros)}</span>
              </div>

              <div className="pt-2.5 mt-2 border-t border-slate-100 dark:border-gray-800 flex justify-between items-center text-xs">
                <span className="font-bold text-slate-600 dark:text-gray-300">
                  Variación neta del período abierto
                </span>
                <span
                  className={`font-black text-sm ${
                    s.variacionPeriodo >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {fmtSigned(s.variacionPeriodo)}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* RESUMEN 100% DEL PERÍODO ABIERTO */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl border border-slate-200 dark:border-gray-800 shadow-sm p-5">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h4 className="text-sm font-bold text-slate-800 dark:text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-brand-600 dark:text-brand-400" />
            Totales del Período Abierto (100% Negocio)
          </h4>
          <span className="text-[11px] font-semibold text-slate-500 dark:text-gray-400 flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            Se reparte 50/50 entre ambos socios
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-gray-800/60 border border-slate-100 dark:border-gray-800">
            <span className="text-slate-500 dark:text-gray-400 block">Ganancia ventas</span>
            <span className="text-sm font-black text-emerald-600 dark:text-emerald-400 mt-0.5 block">
              +{fmt(gananciaVentas)}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-gray-800/60 border border-slate-100 dark:border-gray-800">
            <span className="text-slate-500 dark:text-gray-400 block">Reembolsos</span>
            <span className="text-sm font-black text-emerald-600 dark:text-emerald-400 mt-0.5 block">
              +{fmt(totalReembolsos)}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-gray-800/60 border border-slate-100 dark:border-gray-800">
            <span className="text-slate-500 dark:text-gray-400 block">Gastos operativos</span>
            <span className="text-sm font-black text-red-600 dark:text-red-400 mt-0.5 block">
              -{fmt(totalGastosOp)}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-gray-800/60 border border-slate-100 dark:border-gray-800">
            <span className="text-slate-500 dark:text-gray-400 block">Cambio / Reval. Bs</span>
            <span
              className={`text-sm font-black mt-0.5 block ${
                totalDiferenciales + totalRevaluaciones >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {fmtSigned(totalDiferenciales + totalRevaluaciones)}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-gray-800/60 border border-slate-100 dark:border-gray-800">
            <span className="text-slate-500 dark:text-gray-400 block">Ajustes manuales</span>
            <span
              className={`text-sm font-black mt-0.5 block ${
                totalAjustesCaja >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {fmtSigned(totalAjustesCaja)}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-brand-50/70 dark:bg-brand-950/40 border border-brand-200/70 dark:border-brand-900/60">
            <span className="text-brand-700 dark:text-brand-300 font-semibold block">Resultado común</span>
            <span
              className={`text-sm font-black mt-0.5 block ${
                resultadoComun >= 0
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {fmtSigned(resultadoComun)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
