import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../../../firebase';
import { useCorteContable } from '../../../utils/useCorteContable';
import { useCategoriasGastos } from '../../../utils/useCategoriasGastos';
import CategoriasGastosModal from '../../../components/finanzas/CategoriasGastosModal';
import {
  calcularInteligenciaVentas,
  UMBRALES_DEFAULT,
} from '../../../utils/inteligenciaVentas';
import { exportarInteligenciaPdf } from '../../../utils/exportarInteligenciaPdf';
import {
  ComposedChart,
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  Sparkles,
  BarChart3,
  TrendingUp,
  TrendingDown,
  Minus,
  Laptop,
  Cpu,
  Clock,
  DollarSign,
  ShoppingCart,
  AlertTriangle,
  CheckCircle2,
  Info,
  FileDown,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Target,
  Wallet,
  Users,
  Tag,
  Layers,
  ShieldAlert,
  Award,
  Zap,
  Settings2,
} from 'lucide-react';

const COLORS_CHART = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#f97316'];

const fmtUsd = (n) =>
  `$${(Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtUsdInt = (n) =>
  `$${Math.round(Number(n) || 0).toLocaleString('en-US')}`;

const PERIODOS = [
  { key: 'mes', label: 'Este mes' },
  { key: '3m', label: '3M' },
  { key: '6m', label: '6M' },
  { key: 'anio', label: 'Este año' },
  { key: 'historico', label: 'Histórico' },
  { key: 'personalizado', label: 'Personalizado' },
];

const ALCANCES = [
  { key: 'todos', label: 'Todo' },
  { key: 'laptops', label: 'Laptops' },
  { key: 'componentes', label: 'Componentes' },
];

const SEV_CONFIG = {
  success: {
    border: 'border-emerald-200 dark:border-emerald-900/60',
    accent: 'border-l-emerald-500',
    bg: 'bg-emerald-50/40 dark:bg-emerald-950/20',
    badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300',
    icon: CheckCircle2,
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    label: 'Óptimo',
  },
  warning: {
    border: 'border-amber-200 dark:border-amber-900/60',
    accent: 'border-l-amber-500',
    bg: 'bg-amber-50/40 dark:bg-amber-950/20',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300',
    icon: AlertTriangle,
    iconColor: 'text-amber-600 dark:text-amber-400',
    label: 'Atención',
  },
  danger: {
    border: 'border-rose-200 dark:border-rose-900/60',
    accent: 'border-l-rose-500',
    bg: 'bg-rose-50/40 dark:bg-rose-950/20',
    badge: 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300',
    icon: ShieldAlert,
    iconColor: 'text-rose-600 dark:text-rose-400',
    label: 'Acción urgente',
  },
  info: {
    border: 'border-blue-200 dark:border-blue-900/60',
    accent: 'border-l-blue-500',
    bg: 'bg-blue-50/35 dark:bg-blue-950/20',
    badge: 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300',
    icon: Info,
    iconColor: 'text-blue-600 dark:text-blue-400',
    label: 'Diagnóstico',
  },
};

const BLOQUES_INTELIGENCIA = [
  {
    key: 'compras',
    titulo: 'Decisiones de Compra en eBay',
    subtitulo: 'Dónde invertir tu próximo dólar según velocidad de capital, demanda y costos reales',
    icon: ShoppingCart,
    color: 'text-blue-600 dark:text-blue-400',
  },
  {
    key: 'stock',
    titulo: 'Decisiones de Stock y Pricing',
    subtitulo: 'Equipos estancados (+45 días), precios sugeridos de liquidación y fuga por descuentos',
    icon: Tag,
    color: 'text-amber-600 dark:text-amber-400',
  },
  {
    key: 'contable',
    titulo: 'Decisiones Contables y de Crecimiento',
    subtitulo: 'Ritmo del mes, proyección de cierre, punto de equilibrio y balance compras vs ventas',
    icon: Target,
    color: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    key: 'comercial',
    titulo: 'Decisiones Comerciales y de Caja',
    subtitulo: 'Exposición cambiaria USD vs Bs, saldos pendientes por cobrar y clientes recurrentes',
    icon: Wallet,
    color: 'text-purple-600 dark:text-purple-400',
  },
];

function CollapsibleSection({ title, subtitle, icon: Icon, iconClass, badge, defaultOpen = true, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          {Icon && (
            <div className={`p-2 rounded-xl bg-slate-100 dark:bg-slate-800 ${iconClass || 'text-brand-600'}`}>
              <Icon className="w-5 h-5" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">{title}</h3>
              {badge && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {badge}
                </span>
              )}
            </div>
            {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
          </div>
        </div>
        {open ? (
          <ChevronUp className="w-5 h-5 text-slate-400 shrink-0" />
        ) : (
          <ChevronDown className="w-5 h-5 text-slate-400 shrink-0" />
        )}
      </button>
      {open && <div className="px-5 pb-5 pt-1 border-t border-slate-100 dark:border-slate-800/80 space-y-5">{children}</div>}
    </section>
  );
}

export default function InteligenciaVentas() {
  const { corte, tieneCorte, loading: loadingCorte } = useCorteContable();
  const { categorias: categoriasGastos } = useCategoriasGastos();
  const [showCategoriasModal, setShowCategoriasModal] = useState(false);

  const [rawData, setRawData] = useState({
    laptops: [],
    componentes: [],
    ventas: [],
    gastosOperativos: [],
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Navegación interna: 'inteligencia' (subpestaña dedicada) vs 'analitica' (gráficos y tablas colapsables)
  const [subTab, setSubTab] = useState('inteligencia');

  // Filtros globales
  const [alcance, setAlcance] = useState('todos');
  const [periodo, setPeriodo] = useState('6m');
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [respetarCorte, setRespetarCorte] = useState(true);

  // Toggle en Top Modelos
  const [topModo, setTopModo] = useState('ganancia'); // 'ganancia' | 'velocidad'

  const fetchAll = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    try {
      const [snapLap, snapComp, snapVentas, snapGastos] = await Promise.all([
        getDocs(collection(db, 'laptops')),
        getDocs(collection(db, 'componentes')),
        getDocs(collection(db, 'ventas')),
        getDocs(collection(db, 'gastos_operativos')),
      ]);
      setRawData({
        laptops: snapLap.docs.map((d) => ({ id: d.id, ...d.data() })),
        componentes: snapComp.docs.map((d) => ({ id: d.id, ...d.data() })),
        ventas: snapVentas.docs.map((d) => ({ id: d.id, ...d.data() })),
        gastosOperativos: snapGastos.docs.map((d) => ({ id: d.id, ...d.data() })),
      });
    } catch (err) {
      console.error('Error cargando datos para Inteligencia de Ventas:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchAll(false);
  }, []);

  const { analisis, calcError } = useMemo(() => {
    try {
      const data = calcularInteligenciaVentas({
        laptops: rawData.laptops,
        componentes: rawData.componentes,
        ventas: rawData.ventas,
        gastosOperativos: rawData.gastosOperativos,
        categoriasGastos,
        filtros: {
          alcance,
          periodo,
          fechaDesde,
          fechaHasta,
          respetarCorte: tieneCorte && respetarCorte,
          fechaCorte: corte?.fecha_corte_js || corte?.fecha_corte || null,
        },
        umbrales: UMBRALES_DEFAULT,
      });
      return { analisis: data, calcError: null };
    } catch (err) {
      console.error('Error calculando Inteligencia de Ventas:', err);
      return { analisis: null, calcError: err?.message || String(err) };
    }
  }, [rawData, categoriasGastos, alcance, periodo, fechaDesde, fechaHasta, respetarCorte, tieneCorte, corte]);

  const alertasPrioritariasCount = useMemo(
    () => (analisis?.tarjetasInteligencia || []).filter((t) => t.severidad === 'danger' || t.severidad === 'warning').length,
    [analisis]
  );

  const handleExportPdf = () => {
    const periodoLabel = PERIODOS.find((p) => p.key === periodo)?.label || periodo;
    const alcanceLabel = ALCANCES.find((a) => a.key === alcance)?.label || alcance;
    const corteText = tieneCorte && respetarCorte ? ' · Corte contable activo' : '';
    exportarInteligenciaPdf({
      data: analisis,
      filtrosLabel: `Alcance: ${alcanceLabel} · Periodo: ${periodoLabel}${corteText}`,
    });
  };

  if (loading || loadingCorte) {
    return (
      <div className="p-12 text-center text-slate-500 dark:text-slate-400 flex flex-col items-center justify-center gap-3">
        <RefreshCw className="w-7 h-7 animate-spin text-brand-600" />
        <p className="text-sm font-medium">Procesando inteligencia comercial, inventario y contabilidad...</p>
      </div>
    );
  }

  if (calcError || !analisis) {
    return (
      <div className="max-w-2xl mx-auto my-8 p-6 rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200 space-y-3">
        <div className="flex items-center gap-2 font-extrabold text-base">
          <AlertTriangle className="w-5 h-5" />
          Error al procesar Inteligencia de Ventas
        </div>
        <p className="text-xs font-mono bg-white/80 dark:bg-slate-900/70 p-3 rounded-lg border border-rose-200 dark:border-rose-800 break-all">
          {calcError || 'No se pudieron calcular los datos.'}
        </p>
        <button
          type="button"
          onClick={() => fetchAll(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold hover:bg-rose-700"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Reintentar
        </button>
      </div>
    );
  }

  const { kpis, contable, catalogo, inventario, comercial, tarjetasInteligencia } = analisis;
  const mom = contable.crecimientoMoM;
  const TrendIcon = mom.tendencia === 'creciendo' ? TrendingUp : mom.tendencia === 'bajando' ? TrendingDown : Minus;
  const trendColor =
    mom.tendencia === 'creciendo'
      ? 'text-emerald-600 dark:text-emerald-400'
      : mom.tendencia === 'bajando'
        ? 'text-rose-600 dark:text-rose-400'
        : 'text-slate-500 dark:text-slate-400';

  const mixPieData = [
    { name: 'Divisas (USD)', value: comercial.mixMoneda.usdTotal, color: '#10b981' },
    { name: 'Bolívares (eq. USD)', value: comercial.mixMoneda.bsEnUsdTotal, color: '#3b82f6' },
  ].filter((x) => x.value > 0);

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* BARRA SUPERIOR: SUB-PESTAÑAS + FILTROS GLOBALES + PDF */}
      <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Selector de Sub-pestaña */}
          <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 self-start">
            <button
              type="button"
              onClick={() => setSubTab('inteligencia')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                subTab === 'inteligencia'
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              Centro de Inteligencia
              {alertasPrioritariasCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 text-[10px] rounded-full font-extrabold ${
                    subTab === 'inteligencia'
                      ? 'bg-white/20 text-white'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200'
                  }`}
                >
                  {alertasPrioritariasCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSubTab('analitica')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                subTab === 'analitica'
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              Panel Analítico
            </button>
          </div>

          {/* Acciones: Refrescar + Exportar PDF */}
          <div className="flex items-center gap-2 flex-wrap">
            {tieneCorte && (
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={respetarCorte}
                  onChange={(e) => setRespetarCorte(e.target.checked)}
                  className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                />
                Respetar Corte Contable
              </label>
            )}
            <button
              type="button"
              onClick={() => fetchAll(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-brand-600 text-white text-xs font-bold hover:opacity-90 transition-opacity shadow-sm"
            >
              <FileDown className="w-3.5 h-3.5" />
              Exportar PDF
            </button>
          </div>
        </div>

        {/* Filtros de Alcance y Periodo */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          {/* Alcance */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">Alcance:</span>
            {ALCANCES.map((a) => (
              <button
                key={a.key}
                type="button"
                onClick={() => setAlcance(a.key)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                  alcance === a.key
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {a.label}
              </button>
            ))}
          </div>

          {/* Periodo */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">Periodo:</span>
            {PERIODOS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => setPeriodo(p.key)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                  periodo === p.key
                    ? 'bg-brand-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {periodo === 'personalizado' && (
          <div className="flex items-center gap-3 flex-wrap pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <label className="flex items-center gap-2 font-semibold text-slate-600 dark:text-slate-300">
              Desde:
              <input
                type="date"
                value={fechaDesde}
                onChange={(e) => setFechaDesde(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="flex items-center gap-2 font-semibold text-slate-600 dark:text-slate-300">
              Hasta:
              <input
                type="date"
                value={fechaHasta}
                onChange={(e) => setFechaHasta(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </label>
          </div>
        )}
      </div>

      {/* =====================================================================
          SUB-PESTAÑA 1: CENTRO DE INTELIGENCIA (DECISIONES & ALERTAS)
         ===================================================================== */}
      {subTab === 'inteligencia' && (
        <div className="space-y-6">
          {/* Cinta de Pulso Ejecutivo */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white rounded-2xl p-4 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Utilidad Neta Periodo</p>
              <p className={`text-2xl font-black mt-1 ${kpis.utilidadNeta >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {fmtUsd(kpis.utilidadNeta)}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Bruta {fmtUsdInt(kpis.gananciaBruta)} − Op. {fmtUsdInt(kpis.gastosOperativos)}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Crecimiento Mes vs Mes</p>
              <div className={`flex items-center gap-1.5 text-2xl font-black mt-1 ${trendColor}`}>
                <TrendIcon className="w-5 h-5" />
                {mom.ingresosPct > 0 ? '+' : ''}
                {mom.ingresosPct}%
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {mom.mesActual.label}: {fmtUsdInt(mom.mesActual.ingresos)} vs {mom.mesAnterior.label}: {fmtUsdInt(mom.mesAnterior.ingresos)}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Proyección Cierre Mes</p>
              <p className="text-2xl font-black text-blue-600 dark:text-blue-400 mt-1">
                {fmtUsdInt(contable.proyecciones.runRateMesActual.ingresosProyectados)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                ~{contable.proyecciones.runRateMesActual.unidadesProyectadas} u. · Día {contable.proyecciones.runRateMesActual.diasTranscurridos}/{contable.proyecciones.runRateMesActual.diasDelMes}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Capital Estancado (+45d)</p>
              <p className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
                {fmtUsdInt(
                  inventario.equiposEstancados
                    .filter((e) => e.nivel === 'estancada' || e.nivel === 'critica')
                    .reduce((a, e) => a + e.costoTotal, 0)
                )}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {inventario.equiposEstancados.filter((e) => e.nivel === 'estancada' || e.nivel === 'critica').length} equipo(s) requieren oferta
              </p>
            </div>
          </div>

          {/* Los 4 Bloques de Tarjetas de Decisión */}
          {BLOQUES_INTELIGENCIA.map((bloque) => {
            const BloqueIcon = bloque.icon;
            const cards = tarjetasInteligencia.filter((t) => t.categoria === bloque.key);
            if (cards.length === 0) return null;

            return (
              <div key={bloque.key} className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <BloqueIcon className={`w-5 h-5 ${bloque.color}`} />
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">{bloque.titulo}</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{bloque.subtitulo}</p>
                  </div>
                </div>

                <div className={`grid grid-cols-1 ${cards.length === 2 || cards.length === 4 ? 'lg:grid-cols-2' : 'lg:grid-cols-3'} gap-4`}>
                  {cards.map((card) => {
                    const sev = SEV_CONFIG[card.severidad] || SEV_CONFIG.info;
                    const SevIcon = sev.icon;
                    return (
                      <div
                        key={card.id}
                        className={`rounded-2xl border ${sev.border} ${sev.bg} p-4 shadow-sm flex flex-col justify-between gap-3`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <SevIcon className={`w-4 h-4 shrink-0 ${sev.iconColor}`} />
                              <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 leading-tight">
                                {card.titulo}
                              </h3>
                            </div>
                            <span className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full shrink-0 ${sev.badge}`}>
                              {sev.label}
                            </span>
                          </div>

                          <div>
                            <div className="text-xl font-black text-slate-900 dark:text-white tracking-tight">
                              {card.metricaPrincipal}
                            </div>
                            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                              {card.metricaSecundaria}
                            </div>
                          </div>

                          {/* Barra visual extra para Punto de Equilibrio */}
                          {card.id === 'punto-equilibrio' && contable.puntoEquilibrio.gastosOpMesActual > 0 && (
                            <div className="pt-1">
                              <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    contable.puntoEquilibrio.superado ? 'bg-emerald-500' : 'bg-amber-500'
                                  }`}
                                  style={{ width: `${Math.min(100, contable.puntoEquilibrio.porcentajeCubierto)}%` }}
                                />
                              </div>
                            </div>
                          )}

                          {/* Mini desglose para Estructura de Gastos Operativos */}
                          {card.id === 'estructura-gastos-op' && Array.isArray(card.desgloseCategorias) && card.desgloseCategorias.length > 0 && (
                            <div className="space-y-1.5 pt-1">
                              {card.desgloseCategorias.map((cat) => (
                                <div key={cat.key} className="space-y-0.5">
                                  <div className="flex items-center justify-between text-[11px]">
                                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200 truncate">
                                      <span
                                        className="w-2 h-2 rounded-full shrink-0"
                                        style={{ backgroundColor: cat.color }}
                                      />
                                      <span className="truncate">{cat.label}</span>
                                    </span>
                                    <span className="font-bold text-slate-800 dark:text-slate-100 shrink-0 ml-2 tabular-nums">
                                      {fmtUsd(cat.totalUsd)} <span className="text-slate-400 font-normal">({cat.pctDelTotal}%)</span>
                                    </span>
                                  </div>
                                  <div className="w-full h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-700 overflow-hidden">
                                    <div
                                      className="h-full rounded-full"
                                      style={{ width: `${Math.max(4, cat.pctDelTotal)}%`, backgroundColor: cat.color }}
                                    />
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{card.resumen}</p>
                        </div>

                        <div className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            <span className="font-extrabold text-slate-800 dark:text-slate-100">Acción sugerida: </span>
                            {card.recomendacion}
                          </p>

                          {/* Equipos accionables en Radar de Stock Estancado */}
                          {Array.isArray(card.itemsAccionables) && card.itemsAccionables.length > 0 && (
                            <div className="space-y-1.5 pt-1">
                              {card.itemsAccionables.map((item) => (
                                <div
                                  key={item.id}
                                  className="flex items-center justify-between gap-2 text-[11px] bg-white/80 dark:bg-slate-900/70 rounded-lg px-2.5 py-1.5 border border-slate-200/80 dark:border-slate-700"
                                >
                                  <div className="min-w-0">
                                    <p className="font-bold text-slate-800 dark:text-slate-100 truncate">{item.nombre}</p>
                                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                                      {item.dias}d · Piso ${item.pisoCosto.toFixed(0)} · Oferta sug.{' '}
                                      <strong className="text-emerald-600 dark:text-emerald-400">
                                        ${item.precioSugeridoLiquidacion}
                                      </strong>
                                    </p>
                                  </div>
                                  <Link
                                    to={item.editPath}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900 dark:bg-brand-600 text-white text-[10px] font-bold shrink-0 hover:opacity-90"
                                  >
                                    Editar <ExternalLink className="w-3 h-3" />
                                  </Link>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Detalle rápido de Cuentas por Cobrar */}
                          {card.id === 'cuentas-por-cobrar' && comercial.cuentasPorCobrar.lista.length > 0 && (
                            <div className="space-y-1 pt-1">
                              {comercial.cuentasPorCobrar.lista.slice(0, 3).map((c) => (
                                <div
                                  key={c.id}
                                  className="flex items-center justify-between text-[11px] bg-white/80 dark:bg-slate-900/70 rounded-lg px-2.5 py-1.5 border border-rose-200/70 dark:border-rose-900/40"
                                >
                                  <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                                    {c.cliente} · {c.modelo}
                                  </span>
                                  <span className="font-extrabold text-rose-600 dark:text-rose-400 shrink-0 ml-2">
                                    {fmtUsd(c.saldoPendienteUsd)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* =====================================================================
          SUB-PESTAÑA 2: PANEL ANALÍTICO (GRÁFICOS & TABLAS COLAPSABLES)
         ===================================================================== */}
      {subTab === 'analitica' && (
        <div className="space-y-5">
          {/* 8 KPIs Ejecutivos */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
              <div className="flex items-center justify-between text-slate-400 mb-1">
                <span className="text-[11px] font-bold uppercase tracking-wider">Ingresos</span>
                <DollarSign className="w-4 h-4 text-blue-500" />
              </div>
              <p className="text-xl font-black text-slate-900 dark:text-white">{fmtUsd(kpis.ingresos)}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {kpis.unidadesVendidas} ventas · Ticket {fmtUsdInt(kpis.ticketPromedio)}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
              <div className="flex items-center justify-between text-slate-400 mb-1">
                <span className="text-[11px] font-bold uppercase tracking-wider">Ganancia Bruta</span>
                <TrendingUp className="w-4 h-4 text-emerald-500" />
              </div>
              <p className="text-xl font-black text-emerald-600 dark:text-emerald-400">{fmtUsd(kpis.gananciaBruta)}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                ROI {kpis.roiPct}% · Margen {kpis.margenBrutoPct}%
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
              <div className="flex items-center justify-between text-slate-400 mb-1">
                <span className="text-[11px] font-bold uppercase tracking-wider">Utilidad Neta</span>
                <Award className="w-4 h-4 text-purple-500" />
              </div>
              <p className={`text-xl font-black ${kpis.utilidadNeta >= 0 ? 'text-slate-900 dark:text-white' : 'text-rose-600 dark:text-rose-400'}`}>
                {fmtUsd(kpis.utilidadNeta)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Gastos Op: {fmtUsdInt(kpis.gastosOperativos)} ({kpis.margenNetoPct}% neto)
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
              <div className="flex items-center justify-between text-slate-400 mb-1">
                <span className="text-[11px] font-bold uppercase tracking-wider">Rotación & Velocidad</span>
                <Clock className="w-4 h-4 text-amber-500" />
              </div>
              <p className="text-xl font-black text-slate-900 dark:text-white">{kpis.diasPromedioInv} días</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                ${kpis.gananciaPorDiaPromedio.toFixed(2)}/día · Compras {fmtUsdInt(kpis.inversionComprasPeriodo)}
              </p>
            </div>
          </div>

          {/* SECCIÓN 1: CONTABLE, CRECIMIENTO Y PROYECCIONES */}
          <CollapsibleSection
            title="Contable, Crecimiento y Proyecciones"
            subtitle="Evolución mensual de ingresos, gastos, utilidad neta, compras de inventario y proyecciones"
            icon={Target}
            iconClass="text-emerald-600 dark:text-emerald-400"
            badge={`${contable.serieMensual.length} mes(es)`}
            defaultOpen={true}
          >
            {/* Tarjetas resumen de récords y proyecciones */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 pt-2">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 border border-slate-200/70 dark:border-slate-700/60">
                <p className="text-[10px] font-bold uppercase text-slate-400">Mejor Mes (Ingresos)</p>
                <p className="text-base font-black text-slate-900 dark:text-white mt-0.5">
                  {contable.mejorMesIngresos?.label || '—'}
                </p>
                <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  {contable.mejorMesIngresos ? fmtUsdInt(contable.mejorMesIngresos.ingresos) : '$0'}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 border border-slate-200/70 dark:border-slate-700/60">
                <p className="text-[10px] font-bold uppercase text-slate-400">Mejor Mes (Ganancia)</p>
                <p className="text-base font-black text-slate-900 dark:text-white mt-0.5">
                  {contable.mejorMesGanancia?.label || '—'}
                </p>
                <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  {contable.mejorMesGanancia ? fmtUsdInt(contable.mejorMesGanancia.gananciaBruta) : '$0'}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 border border-slate-200/70 dark:border-slate-700/60">
                <p className="text-[10px] font-bold uppercase text-slate-400">Mes Mayor Compra</p>
                <p className="text-base font-black text-slate-900 dark:text-white mt-0.5">
                  {contable.mesMayorCompra?.label || '—'}
                </p>
                <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                  {contable.mesMayorCompra
                    ? `${fmtUsdInt(contable.mesMayorCompra.comprasUsd)} (${contable.mesMayorCompra.unidadesCompradas} u.)`
                    : '$0'}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 border border-slate-200/70 dark:border-slate-700/60">
                <p className="text-[10px] font-bold uppercase text-slate-400">Run-Rate Mes Actual</p>
                <p className="text-base font-black text-blue-600 dark:text-blue-400 mt-0.5">
                  {fmtUsdInt(contable.proyecciones.runRateMesActual.ingresosProyectados)}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Gan. est. {fmtUsdInt(contable.proyecciones.runRateMesActual.gananciaProyectada)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 border border-slate-200/70 dark:border-slate-700/60">
                <p className="text-[10px] font-bold uppercase text-slate-400">Proyección Próx. Mes</p>
                <p className="text-base font-black text-purple-600 dark:text-purple-400 mt-0.5">
                  {fmtUsdInt(contable.proyecciones.proximoMes.ingresosEstimados)}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Base {contable.proyecciones.proximoMes.baseMeses || 'actual'} mes(es)
                </p>
              </div>
            </div>

            {contable.serieMensual.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-8">No hay movimientos contables en el periodo seleccionado.</p>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div>
                  <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-3">
                    Ingresos, Ganancia Bruta, Gastos Op. y Utilidad Neta
                  </h4>
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={contable.serieMensual}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#33415533" />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `$${v}`} />
                        <RechartsTooltip formatter={(value) => fmtUsd(value)} />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar dataKey="ingresos" name="Ingresos" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="gananciaBruta" name="Ganancia Bruta" fill="#10b981" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="gastosOp" name="Gastos Op." fill="#f59e0b" radius={[4, 4, 0, 0]} />
                        <Line type="monotone" dataKey="utilidadNeta" name="Utilidad Neta" stroke="#8b5cf6" strokeWidth={2.5} dot={{ r: 3 }} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div>
                  <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-3">
                    Compras de Inventario vs Ventas por Mes
                  </h4>
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={contable.serieMensual}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#33415533" />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `$${v}`} />
                        <RechartsTooltip formatter={(value) => fmtUsd(value)} />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar dataKey="ingresos" name="Ventas (USD)" fill="#10b981" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="comprasUsd" name="Compras Inv. (USD)" fill="#6366f1" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            )}

            {/* Desglose de Gastos Operativos por Categoría */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                    Desglose de Gastos Operativos por Categoría ({fmtUsd(kpis.gastosOperativos)})
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Distribución real del gasto operativo del periodo para saber exactamente en qué se invierte
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCategoriasModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  Configurar categorías
                </button>
              </div>

              {!contable.gastosPorCategoria || contable.gastosPorCategoria.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6 bg-slate-50 dark:bg-slate-800/40 rounded-xl">
                  No hay gastos operativos registrados en este periodo.
                </p>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-center">
                  <div className="h-60">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={contable.gastosPorCategoria}
                          dataKey="totalUsd"
                          nameKey="label"
                          cx="50%"
                          cy="50%"
                          innerRadius={52}
                          outerRadius={82}
                          paddingAngle={3}
                          label={({ label, pctDelTotal }) => (pctDelTotal >= 6 ? `${label} ${pctDelTotal}%` : '')}
                        >
                          {contable.gastosPorCategoria.map((entry, idx) => (
                            <Cell
                              key={entry.key}
                              fill={entry.color || COLORS_CHART[idx % COLORS_CHART.length]}
                            />
                          ))}
                        </Pie>
                        <RechartsTooltip formatter={(v) => fmtUsd(v)} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="space-y-2.5">
                    {contable.gastosPorCategoria.map((cat) => (
                      <div key={cat.key} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="inline-flex items-center gap-2 font-bold text-slate-800 dark:text-slate-100 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: cat.color }}
                            />
                            <span className="truncate">{cat.label}</span>
                            <span className="text-[10px] font-semibold text-slate-400 shrink-0">
                              ({cat.cantidad} mov.)
                            </span>
                          </span>
                          <span className="font-black text-slate-900 dark:text-white shrink-0 tabular-nums">
                            {fmtUsd(cat.totalUsd)}{' '}
                            <span className="text-slate-400 font-semibold">({cat.pctDelTotal}%)</span>
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${Math.max(3, cat.pctDelTotal)}%`, backgroundColor: cat.color }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </CollapsibleSection>

          {/* SECCIÓN 2: CATÁLOGO, SPECS & VELOCIDAD DE CAPITAL */}
          <CollapsibleSection
            title="Catálogo, Specs y Velocidad de Capital"
            subtitle="Rendimiento por marca, familia de CPU normalizada, RAM, GPU, bandas de precio y modelos estrella"
            icon={Cpu}
            iconClass="text-blue-600 dark:text-blue-400"
            badge={`${catalogo.porMarca.length} marca(s)`}
            defaultOpen={true}
          >
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
              {/* CPU normalizado */}
              <div>
                <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-3">
                  Ganancia y Unidades por Familia de CPU (Laptops)
                </h4>
                {catalogo.porCpu.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">Sin datos de laptops vendidas en este periodo.</p>
                ) : (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={catalogo.porCpu.slice(0, 8)} layout="vertical" margin={{ left: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#33415533" />
                        <XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={(v) => `$${v}`} />
                        <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11 }} />
                        <RechartsTooltip formatter={(val, name) => (name === 'Ganancia' ? fmtUsd(val) : `${val} u.`)} />
                        <Bar dataKey="ganancia" name="Ganancia" fill="#2563eb" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {/* Bandas de Precio vs Stock */}
              <div>
                <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-3">
                  Bandas de Precio: Ventas vs Stock Actual
                </h4>
                {/* Bandas de Precio: Tarjetas móvil (md:hidden) + Tabla escritorio (hidden md:block) */}
                <div className="md:hidden space-y-2">
                  {catalogo.porBandaPrecio.map((b) => (
                    <div key={b.name} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-white">{b.name}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            b.unidades >= 2 && b.stockDisponible + b.stockComingSoon <= 1
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {b.stockDisponible} disp. / {b.stockComingSoon} cam.
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{b.unidades} vend. · ROI {b.roiPct}% · {b.diasProm !== null ? `${b.diasProm}d` : '—'}</span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{fmtUsdInt(b.ganancia)}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-600 dark:text-slate-300">
                    <thead className="text-[11px] uppercase bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-3 py-2.5">Rango</th>
                        <th className="px-3 py-2.5 text-right">Vendidas</th>
                        <th className="px-3 py-2.5 text-right">Ganancia</th>
                        <th className="px-3 py-2.5 text-right">ROI</th>
                        <th className="px-3 py-2.5 text-right">Días</th>
                        <th className="px-3 py-2.5 text-right">Stock Hoy</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {catalogo.porBandaPrecio.map((b) => (
                        <tr key={b.name}>
                          <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-slate-100">{b.name}</td>
                          <td className="px-3 py-2.5 text-right font-semibold">{b.unidades}</td>
                          <td className="px-3 py-2.5 text-right font-bold text-emerald-600 dark:text-emerald-400">
                            {fmtUsdInt(b.ganancia)}
                          </td>
                          <td className="px-3 py-2.5 text-right">{b.roiPct}%</td>
                          <td className="px-3 py-2.5 text-right">{b.diasProm !== null ? `${b.diasProm}d` : '—'}</td>
                          <td className="px-3 py-2.5 text-right">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                b.unidades >= 2 && b.stockDisponible + b.stockComingSoon <= 1
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200'
                                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              {b.stockDisponible} disp. / {b.stockComingSoon} cam.
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mini chips RAM, Almacenamiento & GPU */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3 border border-slate-200/70 dark:border-slate-700/60">
                    <p className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">Por RAM (Laptops)</p>
                    <div className="space-y-1">
                      {catalogo.porRam.slice(0, 4).map((r) => (
                        <div key={r.name} className="flex justify-between text-xs gap-2">
                          <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">{r.name}</span>
                          <span className="text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                            {r.unidades} u. · <strong className="text-emerald-600 dark:text-emerald-400">{fmtUsdInt(r.ganancia)}</strong>
                          </span>
                        </div>
                      ))}
                      {catalogo.porRam.length === 0 && <span className="text-xs text-slate-400">Sin datos</span>}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3 border border-slate-200/70 dark:border-slate-700/60">
                    <p className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">Por Almacenamiento (Laptops)</p>
                    <div className="space-y-1">
                      {(catalogo.porAlmacenamiento || []).slice(0, 4).map((a) => (
                        <div key={a.name} className="flex justify-between text-xs gap-2">
                          <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">{a.name}</span>
                          <span className="text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                            {a.unidades} u. · <strong className="text-emerald-600 dark:text-emerald-400">{fmtUsdInt(a.ganancia)}</strong>
                          </span>
                        </div>
                      ))}
                      {(!catalogo.porAlmacenamiento || catalogo.porAlmacenamiento.length === 0) && (
                        <span className="text-xs text-slate-400">Sin datos</span>
                      )}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3 border border-slate-200/70 dark:border-slate-700/60">
                    <p className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">GPU Dedicada vs Integrada</p>
                    <div className="space-y-1">
                      {catalogo.porGpu.map((g) => (
                        <div key={g.name} className="flex justify-between text-xs gap-2">
                          <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">{g.name}</span>
                          <span className="text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                            {g.unidades} u. · <strong className="text-emerald-600 dark:text-emerald-400">{g.roiPct}% ROI</strong>
                          </span>
                        </div>
                      ))}
                      {catalogo.porGpu.length === 0 && <span className="text-xs text-slate-400">Sin datos</span>}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Matriz de Marcas */}
            <div>
              <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-2">
                Matriz de Rentabilidad y Velocidad por Marca
              </h4>
              {/* Matriz de Marcas: Tarjetas móvil + Tabla escritorio */}
              <div className="md:hidden space-y-2">
                {catalogo.porMarca.map((m) => (
                  <div key={m.name} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white text-sm">{m.name}</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {fmtUsd(m.ganancia)} ({m.margenRealPct}%)
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <div>Unid: <strong className="text-slate-800 dark:text-white">{m.unidades}</strong></div>
                      <div>ROI: <strong className="text-slate-800 dark:text-white">{m.roiPct}%</strong></div>
                      <div className="text-right text-blue-600 dark:text-blue-400 font-bold">
                        {m.gananciaPorDia !== null ? `$${m.gananciaPorDia.toFixed(2)}/d` : '—'}
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
                      <span>Ingresos: {fmtUsd(m.ingresos)}</span>
                      <span>
                        {m.diasProm !== null ? `${m.diasProm} d` : '—'}
                        {m.gastoPostventa > 0 ? ` · Postv. -${fmtUsd(m.gastoPostventa)}` : ''}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-600 dark:text-slate-300">
                  <thead className="text-[11px] uppercase bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5">Marca</th>
                      <th className="px-3 py-2.5 text-right">Unidades</th>
                      <th className="px-3 py-2.5 text-right">Ingresos</th>
                      <th className="px-3 py-2.5 text-right">Ganancia</th>
                      <th className="px-3 py-2.5 text-right">Postventa</th>
                      <th className="px-3 py-2.5 text-right">Margen Real</th>
                      <th className="px-3 py-2.5 text-right">ROI</th>
                      <th className="px-3 py-2.5 text-right">Días Prom.</th>
                      <th className="px-3 py-2.5 text-right">Ganancia / Día</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {catalogo.porMarca.map((m) => (
                      <tr key={m.name} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-slate-100">{m.name}</td>
                        <td className="px-3 py-2.5 text-right">{m.unidades}</td>
                        <td className="px-3 py-2.5 text-right">{fmtUsd(m.ingresos)}</td>
                        <td className="px-3 py-2.5 text-right font-bold text-emerald-600 dark:text-emerald-400">{fmtUsd(m.ganancia)}</td>
                        <td className="px-3 py-2.5 text-right text-amber-600 dark:text-amber-400">
                          {m.gastoPostventa > 0 ? `-${fmtUsd(m.gastoPostventa)}` : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold text-slate-800 dark:text-slate-100">
                          {m.margenRealPct}%
                        </td>
                        <td className="px-3 py-2.5 text-right">{m.roiPct}%</td>
                        <td className="px-3 py-2.5 text-right">{m.diasProm !== null ? `${m.diasProm} d` : '—'}</td>
                        <td className="px-3 py-2.5 text-right font-bold text-blue-600 dark:text-blue-400">
                          {m.gananciaPorDia !== null ? `$${m.gananciaPorDia.toFixed(2)}/d` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Top Modelos (Toggle Ganancia vs Velocidad) */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Zap className="w-4 h-4 text-amber-500" />
                  Top Modelos Vendidos
                </h4>
                <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setTopModo('ganancia')}
                    className={`px-2.5 py-1 rounded-md font-bold ${
                      topModo === 'ganancia' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
                    }`}
                  >
                    Mayor Ganancia
                  </button>
                  <button
                    type="button"
                    onClick={() => setTopModo('velocidad')}
                    className={`px-2.5 py-1 rounded-md font-bold ${
                      topModo === 'velocidad' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
                    }`}
                  >
                    Más Rápidos ($/día)
                  </button>
                </div>
              </div>
              {/* Top Modelos: Tarjetas móvil + Tabla escritorio */}
              <div className="md:hidden space-y-2">
                {(topModo === 'ganancia' ? catalogo.topRentables : catalogo.topRapidas).map((l) => (
                  <div key={l.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 space-y-1.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 dark:text-white break-words">{l.modelo}</p>
                        <p className="text-[11px] text-slate-400">{l.marca} · {l.diasInv !== null ? `${l.diasInv} d en inv.` : '—'}</p>
                      </div>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                        {fmtUsd(l.ganancia)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
                      <span>Costo {fmtUsd(l.costoTotal)} → Venta {fmtUsd(l.precioVenta)}</span>
                      <span className="font-bold text-blue-600 dark:text-blue-400">
                        {l.roiPct}% · {l.gananciaPorDia !== null ? `$${l.gananciaPorDia.toFixed(2)}/d` : '—'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-600 dark:text-slate-300">
                  <thead className="text-[11px] uppercase bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5">Modelo</th>
                      <th className="px-3 py-2.5">Marca</th>
                      <th className="px-3 py-2.5 text-right">Días Inv.</th>
                      <th className="px-3 py-2.5 text-right">Costo Real</th>
                      <th className="px-3 py-2.5 text-right">Venta</th>
                      <th className="px-3 py-2.5 text-right">Ganancia</th>
                      <th className="px-3 py-2.5 text-right">ROI</th>
                      <th className="px-3 py-2.5 text-right">$/Día</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(topModo === 'ganancia' ? catalogo.topRentables : catalogo.topRapidas).map((l) => (
                      <tr key={l.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-slate-100">{l.modelo}</td>
                        <td className="px-3 py-2.5">{l.marca}</td>
                        <td className="px-3 py-2.5 text-right">{l.diasInv !== null ? `${l.diasInv} d` : '—'}</td>
                        <td className="px-3 py-2.5 text-right">{fmtUsd(l.costoTotal)}</td>
                        <td className="px-3 py-2.5 text-right font-medium">{fmtUsd(l.precioVenta)}</td>
                        <td className="px-3 py-2.5 text-right font-bold text-emerald-600 dark:text-emerald-400">{fmtUsd(l.ganancia)}</td>
                        <td className="px-3 py-2.5 text-right">{l.roiPct}%</td>
                        <td className="px-3 py-2.5 text-right font-bold text-blue-600 dark:text-blue-400">
                          {l.gananciaPorDia !== null ? `$${l.gananciaPorDia.toFixed(2)}` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </CollapsibleSection>

          {/* SECCIÓN 3: SALUD DE INVENTARIO, AGING & COSTOS DE IMPORTACIÓN */}
          <CollapsibleSection
            title="Salud de Inventario, Aging y Costos de Importación"
            subtitle="Capital atrapado por antigüedad (umbral estancado: 45 días) y peso real de envíos/comisiones"
            icon={Layers}
            iconClass="text-amber-600 dark:text-amber-400"
            badge={`${inventario.totalDisponibles} disp. · ${inventario.totalComingSoon} en camino`}
            defaultOpen={true}
          >
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
              {/* Aging buckets */}
              <div className="space-y-3">
                <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                  Antigüedad del Stock Disponible (Capital: {fmtUsdInt(inventario.capitalDisponible)})
                </h4>
                <div className="space-y-2.5">
                  {inventario.agingBuckets.map((b) => (
                    <div key={b.key} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-bold text-slate-700 dark:text-slate-200">
                          {b.estado} <span className="font-normal text-slate-400">({b.label})</span>
                        </span>
                        <span className="font-semibold text-slate-600 dark:text-slate-300">
                          {b.unidades} u. · {fmtUsdInt(b.capitalUsd)} ({b.pctCapital}%)
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${Math.max(b.unidades > 0 ? 4 : 0, b.pctCapital)}%`, backgroundColor: b.color }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Desglose costos importación */}
              <div className="space-y-3">
                <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                  Estructura de Costos de Importación ({fmtUsdInt(inventario.costosImportacion.total)})
                </h4>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 border border-slate-200/70 dark:border-slate-700/60">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Costo Base Equipos</p>
                    <p className="text-lg font-black text-slate-900 dark:text-white mt-0.5">
                      {fmtUsdInt(inventario.costosImportacion.costoBase)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 border border-slate-200/70 dark:border-slate-700/60">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Envíos / Fletes</p>
                    <p className="text-lg font-black text-blue-600 dark:text-blue-400 mt-0.5">
                      {fmtUsdInt(inventario.costosImportacion.envios)}{' '}
                      <span className="text-xs font-semibold">({inventario.costosImportacion.pctEnvios}%)</span>
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 border border-slate-200/70 dark:border-slate-700/60">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Comisiones Bancarias</p>
                    <p className="text-lg font-black text-purple-600 dark:text-purple-400 mt-0.5">
                      {fmtUsdInt(inventario.costosImportacion.comisiones)}{' '}
                      <span className="text-xs font-semibold">({inventario.costosImportacion.pctComisiones}%)</span>
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 border border-slate-200/70 dark:border-slate-700/60">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Reparaciones / Extras</p>
                    <p className="text-lg font-black text-amber-600 dark:text-amber-400 mt-0.5">
                      {fmtUsdInt(inventario.costosImportacion.extras)}{' '}
                      <span className="text-xs font-semibold">({inventario.costosImportacion.pctExtras}%)</span>
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Tabla de equipos en atención / estancados */}
            {inventario.equiposEstancados.length > 0 && (
              <div>
                <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-2">
                  Equipos en Atención / Estancados (+{UMBRALES_DEFAULT.diasAtencion} días)
                </h4>
                {/* Estancados: Tarjetas móvil + Tabla escritorio */}
                <div className="md:hidden space-y-2">
                  {inventario.equiposEstancados.map((item) => (
                    <div key={item.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 dark:text-white break-words">{item.nombre}</p>
                          <p className="text-[11px] text-slate-400">{item.marca} · {item.dias} días</p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                            item.nivel === 'critica'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300'
                              : item.nivel === 'estancada'
                                ? 'bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                          }`}
                        >
                          {item.nivel}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Actual: <strong className="text-slate-800 dark:text-white">{fmtUsd(item.precioActual)}</strong> · Sug.:{' '}
                          <strong className="text-emerald-600 dark:text-emerald-400">{fmtUsd(item.precioSugeridoLiquidacion)}</strong>
                        </div>
                        <Link
                          to={item.editPath}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-brand-600 text-white text-[11px] font-bold shrink-0"
                        >
                          Editar <ExternalLink className="w-3 h-3" />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-600 dark:text-slate-300">
                    <thead className="text-[11px] uppercase bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-3 py-2.5">Equipo</th>
                        <th className="px-3 py-2.5 text-center">Estado</th>
                        <th className="px-3 py-2.5 text-right">Días</th>
                        <th className="px-3 py-2.5 text-right">Piso Costo</th>
                        <th className="px-3 py-2.5 text-right">Precio Actual</th>
                        <th className="px-3 py-2.5 text-right">Oferta Sugerida</th>
                        <th className="px-3 py-2.5 text-right">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {inventario.equiposEstancados.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-3 py-2.5">
                            <p className="font-bold text-slate-900 dark:text-slate-100">{item.nombre}</p>
                            <p className="text-[10px] text-slate-400">{item.marca}</p>
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                item.nivel === 'critica'
                                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300'
                                  : item.nivel === 'estancada'
                                    ? 'bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300'
                                    : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                              }`}
                            >
                              {item.nivel}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold">{item.dias} d</td>
                          <td className="px-3 py-2.5 text-right">{fmtUsd(item.pisoCosto)}</td>
                          <td className="px-3 py-2.5 text-right">{fmtUsd(item.precioActual)}</td>
                          <td className="px-3 py-2.5 text-right font-bold text-emerald-600 dark:text-emerald-400">
                            {fmtUsd(item.precioSugeridoLiquidacion)}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <Link
                              to={item.editPath}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-brand-600 text-white text-[11px] font-bold hover:opacity-90"
                            >
                              Editar <ExternalLink className="w-3 h-3" />
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </CollapsibleSection>

          {/* SECCIÓN 4: PAGOS, MONEDAS, DESCUENTOS & CLIENTES */}
          <CollapsibleSection
            title="Pagos, Monedas, Descuentos y Clientes"
            subtitle="Mix USD vs Bolívares, métodos de pago más usados, impacto de descuentos y compradores frecuentes"
            icon={Users}
            iconClass="text-purple-600 dark:text-purple-400"
            badge={`${comercial.clientes.unicos} cliente(s)`}
            defaultOpen={true}
          >
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
              {/* Mix USD vs Bs */}
              <div>
                <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-3">
                  Distribución por Moneda ({comercial.mixMoneda.pctUsd}% USD / {comercial.mixMoneda.pctBs}% Bs)
                </h4>
                {mixPieData.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-8">Sin pagos registrados en el periodo.</p>
                ) : (
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={mixPieData}
                          cx="50%"
                          cy="50%"
                          innerRadius={50}
                          outerRadius={80}
                          paddingAngle={3}
                          dataKey="value"
                          label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                        >
                          {mixPieData.map((entry, idx) => (
                            <Cell key={entry.name} fill={entry.color || COLORS_CHART[idx % COLORS_CHART.length]} />
                          ))}
                        </Pie>
                        <RechartsTooltip formatter={(v) => fmtUsd(v)} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {/* Métodos de Pago */}
              <div>
                <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-3">Métodos de Pago</h4>
                <div className="space-y-2">
                  {comercial.porMetodoPago.map((m) => (
                    <div key={m.metodo} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          {m.metodo}{' '}
                          <span className="text-[10px] text-slate-400">({m.transacciones} tx)</span>
                        </span>
                        <span className="font-bold text-slate-900 dark:text-slate-100">
                          {fmtUsd(m.montoUsd)} <span className="text-slate-400 font-normal">({m.pct}%)</span>
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${m.moneda === 'BS' ? 'bg-blue-500' : 'bg-emerald-500'}`}
                          style={{ width: `${Math.max(3, m.pct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                  {comercial.porMetodoPago.length === 0 && (
                    <p className="text-xs text-slate-400">Sin métodos registrados.</p>
                  )}
                </div>
              </div>
            </div>

            {/* Top Clientes */}
            {comercial.clientes.topClientes.length > 0 && (
              <div>
                <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-2">
                  Top Clientes del Periodo ({comercial.clientes.recurrentes} recurrentes)
                </h4>
                {/* Top Clientes: Tarjetas móvil + Tabla escritorio */}
                <div className="md:hidden space-y-2">
                  {comercial.clientes.topClientes.map((c) => (
                    <div key={c.key} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-white truncate">
                          {c.nombre}
                          {c.compras > 1 && (
                            <span className="ml-1.5 px-1.5 py-0.5 text-[10px] rounded-full bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300">
                              Recurrente
                            </span>
                          )}
                        </span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                          +{fmtUsd(c.gananciaGenerada)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="truncate">{[c.cedula, c.telefono].filter(Boolean).join(' · ') || '—'}</span>
                        <span className="shrink-0">{c.compras} comp. · <strong className="text-slate-800 dark:text-white">{fmtUsd(c.totalGastado)}</strong></span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-600 dark:text-slate-300">
                    <thead className="text-[11px] uppercase bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-3 py-2.5">Cliente</th>
                        <th className="px-3 py-2.5">Cédula / Teléfono</th>
                        <th className="px-3 py-2.5 text-right">Compras</th>
                        <th className="px-3 py-2.5 text-right">Total Comprado</th>
                        <th className="px-3 py-2.5 text-right">Ganancia Generada</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {comercial.clientes.topClientes.map((c) => (
                        <tr key={c.key}>
                          <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-slate-100">
                            {c.nombre}
                            {c.compras > 1 && (
                              <span className="ml-2 px-1.5 py-0.5 text-[10px] rounded-full bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300">
                                Recurrente
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-slate-500">
                            {[c.cedula, c.telefono].filter(Boolean).join(' · ') || '—'}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold">{c.compras}</td>
                          <td className="px-3 py-2.5 text-right font-bold">{fmtUsd(c.totalGastado)}</td>
                          <td className="px-3 py-2.5 text-right font-bold text-emerald-600 dark:text-emerald-400">
                            {fmtUsd(c.gananciaGenerada)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </CollapsibleSection>
        </div>
      )}
      <CategoriasGastosModal
        open={showCategoriasModal}
        onClose={() => setShowCategoriasModal(false)}
      />
    </div>
  );
}
