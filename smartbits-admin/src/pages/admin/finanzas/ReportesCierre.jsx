import { useState, useMemo, useRef, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BarChart2, TrendingUp, TrendingDown, FileText, Loader2, Calendar,
  Settings, Lock, ArrowLeft, Percent, Activity, ArrowUpRight, ArrowDownRight,
  Clock, Sparkles, AlertCircle, Users
} from 'lucide-react';
import {
  ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis,
  CartesianGrid, Tooltip as RechartsTooltip, Legend
} from 'recharts';
import { useCorteContable } from '../../../utils/useCorteContable';
import { MES_LABELS } from '../../../utils/capitalSocios';
import { MES_CORTOS, toPeriodoKey } from '../../../utils/autoCierreMensual';
import { useCierresMensuales, useReporteMensualVivo } from '../../../utils/useReporteMensualVivo';
import ConfiguracionCorte from './ConfiguracionCorte';
import CapitalSociosDetalle from './CapitalSociosDetalle';

const fmt = (v) =>
  `$${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmtSigned = (v) => {
  const num = Number(v || 0);
  if (num === 0) return '$0.00';
  return `${num > 0 ? '+' : '-'}${fmt(Math.abs(num))}`;
};

const fmtPct = (v) => `${Number(v || 0).toFixed(1)}%`;

function MoMBadge({ delta, invertirColor = false, labelAnterior }) {
  if (delta === null || delta === undefined || Number.isNaN(delta)) return null;
  const esPositivo = delta >= 0;
  const esBueno = invertirColor ? !esPositivo : esPositivo;
  const colorClass = esBueno
    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
    : 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300';

  return (
    <span
      title={labelAnterior ? `Comparado contra ${labelAnterior}` : 'Vs. mes anterior'}
      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-bold ${colorClass}`}
    >
      {esPositivo ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
      {esPositivo ? '+' : ''}
      {delta.toFixed(1)}%
    </span>
  );
}

function MetricaCard({ label, value, color = 'default', subtitle = '', momDelta = null, invertirMom = false, labelAnterior = '' }) {
  const colors = {
    green: 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200/70 dark:border-emerald-900/60 text-emerald-900 dark:text-emerald-100',
    red: 'bg-red-50/70 dark:bg-red-950/30 border-red-200/70 dark:border-red-900/60 text-red-900 dark:text-red-100',
    blue: 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-200/70 dark:border-blue-900/60 text-blue-900 dark:text-blue-100',
    amber: 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200/70 dark:border-amber-900/60 text-amber-900 dark:text-amber-100',
    default: 'bg-white dark:bg-gray-900 border-slate-200 dark:border-gray-800 text-slate-800 dark:text-gray-100'
  };
  const valueColors = {
    green: 'text-emerald-700 dark:text-emerald-400',
    red: 'text-red-700 dark:text-red-400',
    blue: 'text-blue-700 dark:text-blue-400',
    amber: 'text-amber-700 dark:text-amber-400',
    default: 'text-slate-900 dark:text-white'
  };

  return (
    <div className={`rounded-2xl border p-4 sm:p-5 shadow-sm transition-colors ${colors[color]}`}>
      <div className="flex items-start justify-between gap-2 mb-1">
        <p className="text-[11px] font-bold uppercase tracking-wider opacity-65">{label}</p>
        <MoMBadge delta={momDelta} invertirColor={invertirMom} labelAnterior={labelAnterior} />
      </div>
      <p className={`text-xl sm:text-2xl font-black tracking-tight ${valueColors[color]}`}>{value}</p>
      {subtitle && <p className="text-xs opacity-60 mt-1">{subtitle}</p>}
    </div>
  );
}

export default function ReportesCierre() {
  const now = new Date();
  const anioActual = now.getFullYear();
  const mesActual = now.getMonth();

  const { corte } = useCorteContable();
  const { cierres: cierresHistorial, cierresByPeriodo, loading: loadingCierres } = useCierresMensuales();

  const [searchParams, setSearchParams] = useSearchParams();
  const subTab = searchParams.get('tab') === 'socios' ? 'socios' : 'mensual';
  const setSubTab = (tab) => {
    if (tab === 'socios') {
      setSearchParams({ tab: 'socios' }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  const [mostrarConfigCorte, setMostrarConfigCorte] = useState(false);
  const [selectedYear, setSelectedYear] = useState(anioActual);
  const [selectedMonth, setSelectedMonth] = useState(mesActual);
  const [rangoGrafico, setRangoGrafico] = useState(6); // 6 | 12
  const [snapshotMesActual, setSnapshotMesActual] = useState(null);

  const topRef = useRef(null);

  const {
    periodoKey,
    metricas,
    comparativaMoM,
    proyeccion,
    esMesActual,
    esMesFuturo,
    esCerrado,
    esPendienteCierre,
    loading,
    error,
    ultimaActualizacion
  } = useReporteMensualVivo({
    selectedYear,
    selectedMonth,
    corte,
    cierresByPeriodo
  });

  // Guardar la última foto en vivo del mes actual para mantener su barra en el gráfico
  // incluso cuando el usuario inspecciona un mes histórico.
  useEffect(() => {
    if (esMesActual && metricas && !metricas.preCorte) {
      setSnapshotMesActual(metricas);
    }
  }, [esMesActual, metricas]);

  const aniosDisponibles = useMemo(() => {
    const set = new Set([anioActual - 1, anioActual, anioActual + 1]);
    cierresHistorial.forEach((c) => {
      if (c.anio) set.add(c.anio);
    });
    if (corte?.fecha_corte_js) {
      set.add(corte.fecha_corte_js.getFullYear());
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [anioActual, cierresHistorial, corte]);

  // Datos para el gráfico de tendencia mensual (6M o 12M)
  const datosTendencia = useMemo(() => {
    const periodoActualKey = toPeriodoKey(anioActual, mesActual);
    const historicoAsc = [...cierresHistorial]
      .filter((c) => c.periodo !== periodoActualKey)
      .sort((a, b) => (a.periodo || '').localeCompare(b.periodo || ''));

    const puntos = historicoAsc.map((c) => ({
      periodo: c.periodo,
      label: `${MES_CORTOS[c.mesIndex] || ''} ${String(c.anio).slice(-2)}`,
      mesCompleto: c.mes,
      ventas: Number(c.ventasTotales) || 0,
      costosGastos: Number(((Number(c.cogs) || 0) + (Number(c.gastosOp) || 0)).toFixed(2)),
      gananciaNeta: Number(c.gananciaNeta) || 0,
      enVivo: false
    }));

    const vivo = esMesActual && metricas && !metricas.preCorte ? metricas : snapshotMesActual;
    if (vivo) {
      puntos.push({
        periodo: periodoActualKey,
        label: `${MES_CORTOS[mesActual]}*`,
        mesCompleto: `${MES_LABELS[mesActual]} ${anioActual} (En vivo)`,
        ventas: Number(vivo.ventasTotales) || 0,
        costosGastos: Number(((Number(vivo.cogs) || 0) + (Number(vivo.gastosOp) || 0)).toFixed(2)),
        gananciaNeta: Number(vivo.gananciaNeta) || 0,
        enVivo: true
      });
    }

    return puntos.slice(-rangoGrafico);
  }, [cierresHistorial, anioActual, mesActual, esMesActual, metricas, snapshotMesActual, rangoGrafico]);

  const volverAlMesActual = () => {
    setSelectedYear(anioActual);
    setSelectedMonth(mesActual);
  };

  const seleccionarDesdeHistorial = (cierre) => {
    setSelectedYear(cierre.anio);
    setSelectedMonth(cierre.mesIndex);
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handlePrint = () => {
    if (!metricas || metricas.preCorte) return;
    const printWindow = window.open('', '_blank');
    if (!printWindow) return alert('Permite las ventanas emergentes para imprimir.');

    const estadoLabel = esMesActual
      ? 'REPORTE PRELIMINAR — MES EN CURSO'
      : esCerrado
        ? 'CIERRE MENSUAL OFICIAL — INMUTABLE'
        : 'REPORTE HISTÓRICO';

    const badgeColor = esMesActual ? '#d97706' : '#059669';
    const ajustesYReval = (metricas.revaluacionBs || 0) + (metricas.ajustesManualesUsd || 0);

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Estado de Cuenta Smartbits - ${metricas.mes}</title>
        <style>
          @page { size: letter; margin: 14mm; }
          body { font-family: 'Segoe UI', sans-serif; color: #1a1a1a; padding: 28px; }
          .header { text-align: center; margin-bottom: 24px; }
          .logo { font-size: 26px; font-weight: 900; color: #0ea5e9; letter-spacing: -1px; }
          .subtitle { color: #64748b; font-size: 13px; margin-top: 4px; }
          .badge { display: inline-block; margin-top: 10px; padding: 4px 12px; border-radius: 999px; font-size: 11px; font-weight: 800; color: white; background: ${badgeColor}; letter-spacing: .04em; }
          h2 { font-size: 16px; color: #1e293b; border-bottom: 2px solid #5ce1e6; padding-bottom: 5px; margin: 22px 0 12px; }
          .grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; margin-bottom: 16px; }
          .card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; }
          .card .label { font-size: 10px; color: #64748b; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; }
          .card .value { font-size: 19px; font-weight: 900; color: #0f172a; margin-top: 4px; }
          .card.green .value { color: #16a34a; }
          .card.red .value { color: #dc2626; }
          .card.blue .value { color: #2563eb; }
          table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
          th { background: #f1f5f9; padding: 8px 10px; text-align: left; font-weight: 700; color: #475569; font-size: 10.5px; text-transform: uppercase; }
          td { padding: 8px 10px; border-bottom: 1px solid #f1f5f9; }
          .footer { margin-top: 32px; text-align: center; color: #94a3b8; font-size: 11px; border-top: 1px solid #e2e8f0; padding-top: 12px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="logo">SMARTBITS</div>
          <div class="subtitle">Estado de Cuenta Mensual &mdash; ${metricas.mes}</div>
          <div class="subtitle">Emitido: ${new Date().toLocaleString('es-VE', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
          <div class="badge">${estadoLabel}</div>
        </div>

        <h2>Resumen Contable Unificado</h2>
        <div class="grid">
          <div class="card blue"><div class="label">Ventas Totales (${metricas.cantidadVentas})</div><div class="value">${fmt(metricas.ventasTotales)}</div></div>
          <div class="card red"><div class="label">Costo Mercancía (COGS)</div><div class="value">${fmt(metricas.cogs)}</div></div>
          <div class="card ${metricas.gananciaBruta >= 0 ? 'green' : 'red'}"><div class="label">Ganancia Bruta</div><div class="value">${fmt(metricas.gananciaBruta)}</div></div>
          <div class="card red"><div class="label">Gastos Operativos</div><div class="value">${fmt(metricas.gastosOp)}</div></div>
          <div class="card green"><div class="label">Reembolsos</div><div class="value">${fmt(metricas.reembolsos)}</div></div>
          <div class="card ${metricas.diferenciales >= 0 ? 'green' : 'red'}"><div class="label">Diferencial Cambiario</div><div class="value">${fmtSigned(metricas.diferenciales)}</div></div>
        </div>

        ${ajustesYReval !== 0 ? `
          <div class="card ${ajustesYReval >= 0 ? 'green' : 'red'}" style="margin-bottom:14px">
            <div class="label">Revaluación Bs y Ajustes 50/50</div>
            <div class="value">${fmtSigned(ajustesYReval)}</div>
          </div>
        ` : ''}

        <div class="card ${metricas.gananciaNeta >= 0 ? 'green' : 'red'}" style="margin-bottom:16px">
          <div class="label">Ganancia Neta del Mes (Resultado Común)</div>
          <div class="value" style="font-size:26px">${fmt(metricas.gananciaNeta)}</div>
        </div>

        <h2>Índices de Rentabilidad</h2>
        <div class="grid">
          <div class="card"><div class="label">Margen Bruto</div><div class="value">${fmtPct(metricas.margenBrutoPct)}</div></div>
          <div class="card"><div class="label">Margen Neto</div><div class="value">${fmtPct(metricas.margenNetoPct)}</div></div>
          <div class="card"><div class="label">ROI sobre COGS</div><div class="value">${fmtPct(metricas.roiCogsPct)}</div></div>
        </div>

        <h2>Distribución y Patrimonio por Socio</h2>
        <table>
          <tr><th>Concepto</th><th>Ysmael</th><th>Víctor</th></tr>
          ${metricas.capitalInicialYsmael !== null && metricas.capitalInicialYsmael !== undefined ? `
            <tr><td>Capital inicio de mes</td><td>${fmt(metricas.capitalInicialYsmael)}</td><td>${fmt(metricas.capitalInicialVictor)}</td></tr>
          ` : ''}
          <tr><td>Participación (50/50)</td><td>${fmt(metricas.gananciaNetaPorSocio)}</td><td>${fmt(metricas.gananciaNetaPorSocio)}</td></tr>
          <tr><td>Aportes de Capital</td><td style="color:#2563eb">+${fmt(metricas.aportesYsmael)}</td><td style="color:#2563eb">+${fmt(metricas.aportesVictor)}</td></tr>
          <tr><td>Retiros del mes</td><td style="color:#dc2626">-${fmt(metricas.retirosYsmael)}</td><td style="color:#dc2626">-${fmt(metricas.retirosVictor)}</td></tr>
          <tr style="font-weight:bold;background:#f8fafc"><td>Variación neta del mes</td><td>${fmtSigned(metricas.variacionNetaYsmael)}</td><td>${fmtSigned(metricas.variacionNetaVictor)}</td></tr>
          ${metricas.capitalCerradoYsmael !== null && metricas.capitalCerradoYsmael !== undefined ? `
            <tr style="font-weight:bold;background:#eff6ff"><td>${esMesActual ? 'Capital actual estimado' : 'Capital al cierre'}</td><td>${fmt(metricas.capitalCerradoYsmael)}</td><td>${fmt(metricas.capitalCerradoVictor)}</td></tr>
          ` : ''}
        </table>
        <div class="footer">Smartbits &bull; Compra inteligente, compra en Smartbits.</div>
      </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.onload = () => {
      setTimeout(() => {
        printWindow.print();
        printWindow.close();
      }, 300);
    };
  };

  // Vista secundaria discreta: Punto Cero (Corte Contable)
  if (mostrarConfigCorte) {
    return (
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <button
            onClick={() => setMostrarConfigCorte(false)}
            className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-gray-300 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 px-3.5 py-2 rounded-xl shadow-sm transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Volver a Reportes y cierres
          </button>
        </div>
        <ConfiguracionCorte onCorteRealizado={() => setMostrarConfigCorte(false)} />
      </div>
    );
  }

  const ajustesYRevaluacion =
    (Number(metricas?.revaluacionBs) || 0) + (Number(metricas?.ajustesManualesUsd) || 0);

  return (
    <div ref={topRef} className="max-w-6xl mx-auto space-y-6">
      {/* SUB-PESTAÑAS DE REPORTES Y CIERRES */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-white dark:bg-gray-900 p-1 rounded-xl border border-slate-200 dark:border-gray-800 shadow-xs">
          <button
            type="button"
            onClick={() => setSubTab('mensual')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              subTab === 'mensual'
                ? 'bg-brand-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-gray-800'
            }`}
          >
            <BarChart2 className="w-4 h-4" />
            Resumen Mensual y Cierres
          </button>
          <button
            type="button"
            onClick={() => setSubTab('socios')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              subTab === 'socios'
                ? 'bg-brand-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-gray-800'
            }`}
          >
            <Users className="w-4 h-4" />
            Capital de Socios
          </button>
        </div>

        {subTab === 'socios' && (
          <button
            onClick={() => setMostrarConfigCorte(true)}
            title="Punto Cero (Corte Contable)"
            aria-label="Punto Cero (Corte Contable)"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-bold text-slate-600 dark:text-gray-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-gray-800 transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" />
            Punto Cero
          </button>
        )}
      </div>

      {subTab === 'socios' ? (
        <CapitalSociosDetalle onAbrirConfigCorte={() => setMostrarConfigCorte(true)} />
      ) : (
        <>
      {/* BARRA SUPERIOR: Selector de Periodo + Estado + Exportar PDF + Acceso discreto Punto Cero */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl border border-slate-200 dark:border-gray-800 shadow-sm p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-brand-600 dark:text-brand-400" />
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              className="border border-slate-300 dark:border-gray-700 rounded-xl px-3 py-2 text-sm font-semibold focus:ring-2 focus:ring-brand-500 bg-white dark:bg-gray-800 text-slate-800 dark:text-gray-100"
            >
              {MES_LABELS.map((m, i) => (
                <option key={i} value={i}>{m}</option>
              ))}
            </select>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="border border-slate-300 dark:border-gray-700 rounded-xl px-3 py-2 text-sm font-semibold focus:ring-2 focus:ring-brand-500 bg-white dark:bg-gray-800 text-slate-800 dark:text-gray-100"
            >
              {aniosDisponibles.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>

          {/* Badge de estado del periodo */}
          {esMesActual && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              En vivo
            </span>
          )}
          {esCerrado && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-gray-800 text-slate-700 dark:text-gray-200 border border-slate-200 dark:border-gray-700">
              <Lock className="w-3.5 h-3.5 text-slate-500 dark:text-gray-400" />
              Cerrado · Inmutable
            </span>
          )}
          {esPendienteCierre && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
              <Clock className="w-3.5 h-3.5" />
              Pendiente de cierre automático
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
          {!esMesActual && (
            <button
              onClick={volverAlMesActual}
              className="inline-flex items-center gap-1.5 text-xs font-bold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2 rounded-xl transition-colors"
            >
              <Activity className="w-3.5 h-3.5" /> Volver al mes en vivo
            </button>
          )}
          <button
            onClick={handlePrint}
            disabled={!metricas || metricas.preCorte || loading}
            className="inline-flex items-center gap-1.5 text-xs font-bold bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white px-4 py-2 rounded-xl transition-colors disabled:opacity-40"
          >
            <FileText className="w-4 h-4" /> Exportar PDF
          </button>
          <button
            onClick={() => setMostrarConfigCorte(true)}
            title="Punto Cero (Corte Contable)"
            aria-label="Punto Cero (Corte Contable)"
            className="inline-flex items-center justify-center p-2 rounded-xl border border-slate-200 dark:border-gray-700 text-slate-500 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-gray-800 transition-colors"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Nota informativa sobre auto-cierre el día 1 */}
      {esMesActual && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500 dark:text-gray-400">
          <span className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-brand-500" />
            Este mes se actualiza en tiempo real y se cerrará automáticamente el <strong>1ro del mes siguiente</strong>.
          </span>
          {ultimaActualizacion && (
            <span>
              Última sincronización: {ultimaActualizacion.toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          )}
        </div>
      )}

      {/* ESTADOS DE CARGA / ERROR / MES FUTURO */}
      {error && (
        <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-2xl p-4 text-sm text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          Error al cargar el reporte: {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-slate-200 dark:border-gray-800 p-12 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-gray-400">
          <Loader2 className="w-7 h-7 animate-spin text-brand-600" />
          <p className="text-sm font-medium">Cargando métricas de {MES_LABELS[selectedMonth]} {selectedYear}...</p>
        </div>
      ) : esMesFuturo ? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-slate-200 dark:border-gray-800 p-10 text-center text-slate-500 dark:text-gray-400 text-sm">
          Este período aún no ha comenzado.
        </div>
      ) : metricas?.preCorte ? (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-2xl p-6 text-center text-amber-800 dark:text-amber-200 text-sm">
          Este período es anterior al corte contable inicial y se encuentra archivado.
        </div>
      ) : metricas ? (
        <div className="space-y-6">
          {/* TARJETAS PRINCIPALES (CON MoM %) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <MetricaCard
              label="Ventas Totales"
              value={fmt(metricas.ventasTotales)}
              color="blue"
              subtitle={`${metricas.cantidadVentas} ${metricas.cantidadVentas === 1 ? 'venta' : 'ventas'}`}
              momDelta={comparativaMoM?.ventasTotales}
              labelAnterior={comparativaMoM?.periodoAnterior}
            />
            <MetricaCard
              label="COGS"
              value={fmt(metricas.cogs)}
              color="red"
              subtitle="Costo mercancía vendida"
              momDelta={comparativaMoM?.cogs}
              invertirMom
              labelAnterior={comparativaMoM?.periodoAnterior}
            />
            <MetricaCard
              label="Ganancia Bruta"
              value={fmt(metricas.gananciaBruta)}
              color={metricas.gananciaBruta >= 0 ? 'green' : 'red'}
              subtitle={`Margen bruto ${fmtPct(metricas.margenBrutoPct)}`}
              momDelta={comparativaMoM?.gananciaBruta}
              labelAnterior={comparativaMoM?.periodoAnterior}
            />
            <MetricaCard
              label="Gastos Operativos"
              value={fmt(metricas.gastosOp)}
              color="red"
              subtitle={metricas.ventasTotales > 0 ? `${fmtPct((metricas.gastosOp / metricas.ventasTotales) * 100)} de las ventas` : 'Sin ventas registradas'}
              momDelta={comparativaMoM?.gastosOp}
              invertirMom
              labelAnterior={comparativaMoM?.periodoAnterior}
            />
            <MetricaCard
              label="Reembolsos"
              value={fmt(metricas.reembolsos)}
              color={metricas.reembolsos > 0 ? 'green' : 'default'}
              subtitle="Ingreso extra 50/50"
            />
            <MetricaCard
              label="Diferencial y Ajustes"
              value={fmtSigned((metricas.diferenciales || 0) + ajustesYRevaluacion)}
              color={(metricas.diferenciales || 0) + ajustesYRevaluacion >= 0 ? 'green' : 'red'}
              subtitle={`Dif. camb: ${fmtSigned(metricas.diferenciales)} · Reval/Aj: ${fmtSigned(ajustesYRevaluacion)}`}
            />
          </div>

          {/* GANANCIA NETA + 3 ÍNDICES DE RENTABILIDAD */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div
              className={`lg:col-span-5 rounded-2xl p-6 shadow-sm border-2 flex items-center justify-between ${
                metricas.gananciaNeta >= 0
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800'
                  : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800'
              }`}
            >
              <div>
                <div className="flex items-center gap-2">
                  <p className={`text-xs font-bold uppercase tracking-wider ${metricas.gananciaNeta >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'}`}>
                    Ganancia Neta del Mes
                  </p>
                  <MoMBadge
                    delta={comparativaMoM?.gananciaNeta}
                    labelAnterior={comparativaMoM?.periodoAnterior}
                  />
                </div>
                <h2 className={`text-3xl sm:text-4xl font-black mt-1.5 ${metricas.gananciaNeta >= 0 ? 'text-emerald-800 dark:text-emerald-200' : 'text-red-800 dark:text-red-200'}`}>
                  {fmt(metricas.gananciaNeta)}
                </h2>
                <p className="text-xs opacity-70 mt-1 text-slate-600 dark:text-gray-300">
                  50/50 por socio: <strong>{fmt(metricas.gananciaNetaPorSocio)}</strong>
                </p>
              </div>
              {metricas.gananciaNeta >= 0 ? (
                <TrendingUp className="w-14 h-14 text-emerald-300 dark:text-emerald-800 shrink-0" />
              ) : (
                <TrendingDown className="w-14 h-14 text-red-300 dark:text-red-800 shrink-0" />
              )}
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white dark:bg-gray-900 rounded-2xl border border-slate-200 dark:border-gray-800 p-5 shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between text-slate-400">
                  <span className="text-[11px] font-bold uppercase tracking-wider">Margen Bruto</span>
                  <Percent className="w-4 h-4 text-blue-500" />
                </div>
                <p className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white mt-2">
                  {fmtPct(metricas.margenBrutoPct)}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-gray-400 mt-1">
                  Ganancia bruta / Ventas
                </p>
              </div>

              <div className="bg-white dark:bg-gray-900 rounded-2xl border border-slate-200 dark:border-gray-800 p-5 shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between text-slate-400">
                  <span className="text-[11px] font-bold uppercase tracking-wider">Margen Neto</span>
                  <Percent className="w-4 h-4 text-emerald-500" />
                </div>
                <div className="flex items-baseline gap-2 mt-2">
                  <p className={`text-2xl sm:text-3xl font-black ${metricas.margenNetoPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                    {fmtPct(metricas.margenNetoPct)}
                  </p>
                  {comparativaMoM && (
                    <span className={`text-[11px] font-bold ${comparativaMoM.margenNetoPp >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                      {comparativaMoM.margenNetoPp >= 0 ? '+' : ''}
                      {comparativaMoM.margenNetoPp.toFixed(1)} pp
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-gray-400 mt-1">
                  Ganancia neta / Ventas
                </p>
              </div>

              <div className="bg-white dark:bg-gray-900 rounded-2xl border border-slate-200 dark:border-gray-800 p-5 shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between text-slate-400">
                  <span className="text-[11px] font-bold uppercase tracking-wider">ROI sobre COGS</span>
                  <TrendingUp className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                </div>
                <p className="text-2xl sm:text-3xl font-black text-brand-700 dark:text-brand-400 mt-2 tabular-nums">
                  {fmtPct(metricas.roiCogsPct)}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-gray-400 mt-1">
                  Retorno por $1 invertido
                </p>
              </div>
            </div>
          </div>

          {/* PROYECCIÓN DE CIERRE (RUN-RATE) — SOLO MES EN VIVO */}
          {esMesActual && proyeccion && (
            <div className="bg-gradient-to-r from-slate-900 to-slate-800 dark:from-gray-900 dark:to-gray-800 text-white rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-700/60">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Activity className="w-4 h-4 text-cyan-400" />
                    <h3 className="text-sm font-bold uppercase tracking-wider text-cyan-300">
                      Proyección al cierre de {MES_LABELS[selectedMonth]} (Run-Rate)
                    </h3>
                    {proyeccion.esTemprana && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/30">
                        Proyección temprana
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Ritmo lineal con base en el día {proyeccion.diaActual} de {proyeccion.diasDelMes} ({proyeccion.progresoPct.toFixed(0)}% del mes transcurrido)
                  </p>
                </div>
              </div>

              <div className="w-full h-2 bg-slate-700 rounded-full overflow-hidden mb-5">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 rounded-full transition-all"
                  style={{ width: `${Math.min(proyeccion.progresoPct, 100)}%` }}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white/5 rounded-xl p-3.5 border border-white/10">
                  <p className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">Ventas proyectadas</p>
                  <p className="text-xl font-black text-blue-300 mt-1">{fmt(proyeccion.ventasProyectadas)}</p>
                </div>
                <div className="bg-white/5 rounded-xl p-3.5 border border-white/10">
                  <p className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">Ganancia bruta proyectada</p>
                  <p className="text-xl font-black text-cyan-300 mt-1">{fmt(proyeccion.gananciaBrutaProyectada)}</p>
                </div>
                <div className="bg-white/5 rounded-xl p-3.5 border border-white/10">
                  <p className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">Ganancia neta proyectada</p>
                  <p className={`text-xl font-black mt-1 ${proyeccion.gananciaNetaProyectada >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>
                    {fmt(proyeccion.gananciaNetaProyectada)}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* DISTRIBUCIÓN Y PATRIMONIO POR SOCIO */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              {
                nombre: 'Ysmael',
                inicial: metricas.capitalInicialYsmael,
                aportes: metricas.aportesYsmael,
                retiros: metricas.retirosYsmael,
                variacion: metricas.variacionNetaYsmael,
                cerrado: metricas.capitalCerradoYsmael
              },
              {
                nombre: 'Víctor',
                inicial: metricas.capitalInicialVictor,
                aportes: metricas.aportesVictor,
                retiros: metricas.retirosVictor,
                variacion: metricas.variacionNetaVictor,
                cerrado: metricas.capitalCerradoVictor
              }
            ].map((socio) => (
              <div key={socio.nombre} className="bg-white dark:bg-gray-900 rounded-2xl border border-slate-200 dark:border-gray-800 p-6 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h4 className="text-lg font-black text-slate-800 dark:text-white">{socio.nombre}</h4>
                  {socio.cerrado !== null && socio.cerrado !== undefined && (
                    <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-gray-800 text-slate-600 dark:text-gray-300">
                      {esMesActual ? 'Capital actual' : 'Al cierre'}: <strong>{fmt(socio.cerrado)}</strong>
                    </span>
                  )}
                </div>
                <div className="space-y-2.5">
                  {socio.inicial !== null && socio.inicial !== undefined && (
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-500 dark:text-gray-400">Capital inicio de mes</span>
                      <span className="font-semibold text-slate-700 dark:text-gray-200">{fmt(socio.inicial)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-500 dark:text-gray-400">Participación 50% (ganancia neta)</span>
                    <span className={`font-bold ${metricas.gananciaNetaPorSocio >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                      {fmtSigned(metricas.gananciaNetaPorSocio)}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-500 dark:text-gray-400">Aportes de capital del mes</span>
                    <span className="font-bold text-blue-600 dark:text-blue-400">+{fmt(socio.aportes)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-500 dark:text-gray-400">Retiros propios del mes</span>
                    <span className="font-bold text-red-600 dark:text-red-400">-{fmt(socio.retiros)}</span>
                  </div>
                  <div className="pt-3 border-t border-slate-100 dark:border-gray-800 flex justify-between items-center">
                    <span className="text-sm font-bold text-slate-600 dark:text-gray-300">Variación neta del mes</span>
                    <span className={`text-2xl font-black ${socio.variacion >= 0 ? 'text-brand-600 dark:text-brand-400' : 'text-red-600 dark:text-red-400'}`}>
                      {fmtSigned(socio.variacion)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* GRÁFICO DE TENDENCIA MENSUAL (6M / 12M) */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl border border-slate-200 dark:border-gray-800 shadow-sm p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <h3 className="font-bold text-slate-800 dark:text-white flex items-center gap-2">
              <BarChart2 className="w-4 h-4 text-brand-600 dark:text-brand-400" /> Tendencia Mensual
            </h3>
            <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">
              Ventas, costos + gastos operativos y ganancia neta (* mes en curso en vivo)
            </p>
          </div>
          <div className="inline-flex bg-slate-100 dark:bg-gray-800 p-1 rounded-xl self-start">
            {[6, 12].map((n) => (
              <button
                key={n}
                onClick={() => setRangoGrafico(n)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                  rangoGrafico === n
                    ? 'bg-white dark:bg-gray-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-gray-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                {n}M
              </button>
            ))}
          </div>
        </div>

        {datosTendencia.length === 0 ? (
          <div className="h-56 flex items-center justify-center text-sm text-slate-400">
            Aún no hay suficientes períodos para mostrar la tendencia.
          </div>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={datosTendencia} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} stroke="#94a3b8" />
                <YAxis
                  tick={{ fontSize: 11 }}
                  stroke="#94a3b8"
                  tickFormatter={(v) => `$${v >= 1000 || v <= -1000 ? `${(v / 1000).toFixed(1)}k` : v}`}
                />
                <RechartsTooltip
                  formatter={(value, name) => [fmt(value), name]}
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.mesCompleto || ''}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px'
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="ventas" name="Ventas" fill="#3b82f6" radius={[6, 6, 0, 0]} maxBarSize={36} />
                <Bar dataKey="costosGastos" name="COGS + Gastos Op." fill="#f97316" radius={[6, 6, 0, 0]} maxBarSize={36} />
                <Line
                  type="monotone"
                  dataKey="gananciaNeta"
                  name="Ganancia Neta"
                  stroke="#10b981"
                  strokeWidth={3}
                  dot={{ r: 4, fill: '#10b981' }}
                  activeDot={{ r: 6 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* HISTORIAL DE CIERRES MENSUALES (INTERACTIVO) */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl border border-slate-200 dark:border-gray-800 shadow-sm overflow-hidden">
        <div className="p-4 sm:px-5 border-b border-slate-100 dark:border-gray-800 bg-slate-50/50 dark:bg-gray-900 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-slate-800 dark:text-white flex items-center gap-2">
            <Calendar className="w-4 h-4 text-brand-600 dark:text-brand-400" /> Historial de Cierres Mensuales
          </h3>
          <span className="text-xs text-slate-500 dark:text-gray-400">
            Haz clic en cualquier mes para inspeccionar su cierre oficial
          </span>
        </div>

        {loadingCierres ? (
          <div className="p-8 text-center text-slate-400 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Cargando historial...
          </div>
        ) : cierresHistorial.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-sm">
            No hay cierres mensuales registrados aún. El cierre se generará automáticamente cada 1ro de mes.
          </div>
        ) : (
          <>
            {/* Vista Tarjetas Móvil (md:hidden) */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-gray-800">
              {cierresHistorial.map((cierre) => {
                const seleccionado = cierre.periodo === periodoKey;
                const capYsmael = cierre.capitalCerradoYsmael !== null && cierre.capitalCerradoYsmael !== undefined
                  ? cierre.capitalCerradoYsmael
                  : cierre.variacionNetaYsmael;
                const capVictor = cierre.capitalCerradoVictor !== null && cierre.capitalCerradoVictor !== undefined
                  ? cierre.capitalCerradoVictor
                  : cierre.variacionNetaVictor;

                return (
                  <button
                    key={cierre.id}
                    type="button"
                    onClick={() => seleccionarDesdeHistorial(cierre)}
                    className={`w-full text-left p-3.5 space-y-2.5 transition-colors cursor-pointer ${
                      seleccionado
                        ? 'bg-brand-50/70 dark:bg-brand-950/30 ring-2 ring-inset ring-brand-500/40'
                        : 'hover:bg-slate-50 dark:hover:bg-gray-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white text-sm">
                        <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{cierre.mes}</span>
                      </div>
                      <span className={`font-black text-sm tabular-nums ${cierre.gananciaNeta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                        {fmt(cierre.gananciaNeta)} ({fmtPct(cierre.margenNetoPct)})
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="p-2 rounded-lg bg-slate-50 dark:bg-gray-800/60">
                        <span className="text-[10px] font-bold text-slate-400 uppercase block">Ventas</span>
                        <span className="font-bold text-blue-600 dark:text-blue-400 tabular-nums">{fmt(cierre.ventasTotales)}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-slate-50 dark:bg-gray-800/60">
                        <span className="text-[10px] font-bold text-slate-400 uppercase block">COGS</span>
                        <span className="font-bold text-red-500 tabular-nums">{fmt(cierre.cogs)}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-slate-50 dark:bg-gray-800/60">
                        <span className="text-[10px] font-bold text-slate-400 uppercase block">G. Op.</span>
                        <span className="font-bold text-orange-500 tabular-nums">{fmt(cierre.gastosOp)}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-100 dark:border-gray-800">
                      <span className="text-slate-500 dark:text-gray-400">
                        Cap. Ysmael: <strong className="text-brand-700 dark:text-brand-400 tabular-nums">{fmt(capYsmael)}</strong>
                      </span>
                      <span className="text-slate-500 dark:text-gray-400">
                        Cap. Víctor: <strong className="text-brand-700 dark:text-brand-400 tabular-nums">{fmt(capVictor)}</strong>
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Vista Tabla Escritorio (hidden md:block) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-600 dark:text-gray-300">
                <thead className="text-xs text-slate-500 dark:text-gray-400 uppercase bg-slate-50 dark:bg-gray-900/80 border-b border-slate-200 dark:border-gray-800">
                  <tr>
                    <th className="px-4 py-3.5">Período</th>
                    <th className="px-4 py-3.5 text-right">Ventas</th>
                    <th className="px-4 py-3.5 text-right">COGS</th>
                    <th className="px-4 py-3.5 text-right">G. Op.</th>
                    <th className="px-4 py-3.5 text-right">G. Neta</th>
                    <th className="px-4 py-3.5 text-right">Margen Neto</th>
                    <th className="px-4 py-3.5 text-right">Cap. Ysmael</th>
                    <th className="px-4 py-3.5 text-right">Cap. Víctor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-gray-800">
                  {cierresHistorial.map((cierre) => {
                    const seleccionado = cierre.periodo === periodoKey;
                    return (
                      <tr
                        key={cierre.id}
                        onClick={() => seleccionarDesdeHistorial(cierre)}
                        className={`cursor-pointer transition-colors ${
                          seleccionado
                            ? 'bg-brand-50/70 dark:bg-brand-950/30'
                            : 'hover:bg-slate-50 dark:hover:bg-gray-800/40'
                        }`}
                      >
                        <td className="px-4 py-3.5 font-bold text-slate-800 dark:text-gray-100 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{cierre.mes}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right text-blue-600 dark:text-blue-400 font-semibold whitespace-nowrap">
                          {fmt(cierre.ventasTotales)}
                        </td>
                        <td className="px-4 py-3.5 text-right text-red-500 whitespace-nowrap">
                          {fmt(cierre.cogs)}
                        </td>
                        <td className="px-4 py-3.5 text-right text-orange-500 whitespace-nowrap">
                          {fmt(cierre.gastosOp)}
                        </td>
                        <td className={`px-4 py-3.5 text-right font-black whitespace-nowrap ${cierre.gananciaNeta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                          {fmt(cierre.gananciaNeta)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-bold whitespace-nowrap">
                          {fmtPct(cierre.margenNetoPct)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-bold text-brand-700 dark:text-brand-400 whitespace-nowrap">
                          {cierre.capitalCerradoYsmael !== null && cierre.capitalCerradoYsmael !== undefined
                            ? fmt(cierre.capitalCerradoYsmael)
                            : fmt(cierre.variacionNetaYsmael)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-bold text-brand-700 dark:text-brand-400 whitespace-nowrap">
                          {cierre.capitalCerradoVictor !== null && cierre.capitalCerradoVictor !== undefined
                            ? fmt(cierre.capitalCerradoVictor)
                            : fmt(cierre.variacionNetaVictor)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
        </>
      )}
    </div>
  );
}
