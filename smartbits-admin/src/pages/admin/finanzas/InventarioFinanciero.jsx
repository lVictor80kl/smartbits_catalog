import { useState, useEffect } from 'react';
import { collection, onSnapshot, doc, updateDoc } from 'firebase/firestore';
import { db } from '../../../firebase';
import { Package, Edit2, Save, X, RefreshCw, Layers, Check, TrendingDown, ArrowUp, ArrowDown, Truck, ChevronDown, ChevronUp, SlidersHorizontal } from 'lucide-react';
import { getCostoBaseConComision, getCostoTotal, getGastosExtraItems, getGastosExtraTotal, tieneEnvioPagado, tienePagoExtra } from '../../../utils/costos';

const ESTADOS_ACTIVOS = ['Disponible', 'Coming soon'];

export default function InventarioFinanciero() {
  const [laptops, setLaptops] = useState([]);
  const [componentes, setComponentes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('laptops');
  const [estadoSortOrder, setEstadoSortOrder] = useState('disponible'); // 'disponible' | 'coming_soon'
  const [filterEnvio, setFilterEnvio] = useState('todos'); // 'todos' | 'sin_envio' | 'con_envio'
  const [filterExtras, setFilterExtras] = useState('todos'); // 'todos' | 'con_extras' | 'sin_extras'
  const [showMobileKpis, setShowMobileKpis] = useState(false);
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  useEffect(() => {
    let loaded = 0;
    const onLoad = () => { loaded++; if (loaded >= 2) setLoading(false); };

    const unsubLaptops = onSnapshot(collection(db, 'laptops'), snap => {
      setLaptops(snap.docs.map(d => ({ id: d.id, _col: 'laptops', ...d.data() })));
      onLoad();
    });

    const unsubComponentes = onSnapshot(collection(db, 'componentes'), snap => {
      setComponentes(snap.docs.map(d => ({ id: d.id, _col: 'componentes', ...d.data() })));
      onLoad();
    });

    return () => { unsubLaptops(); unsubComponentes(); };
  }, []);

  // Función helper para obtener los desgloses de costo real de un item
  const getItemCostos = (item) => {
    const costoMasComision = getCostoBaseConComision(item);
    let costoBase = Number(item.precio_ebay ?? item.costo_compra ?? 0);
    if (Array.isArray(item?.pagos_compra) && item.pagos_compra.length > 0) {
      const sumaPagos = item.pagos_compra.reduce((acc, p) => acc + (Number(p.monto) || 0), 0);
      if (sumaPagos > 0) costoBase = sumaPagos;
    }
    const comisiones = costoMasComision > costoBase ? (costoMasComision - costoBase) : Number(item.total_comisiones ?? item.comision_banco ?? 0);

    const adicionales = Number(item.costos_adicionales ?? item.gastos_adicionales ?? 0);
    const envio = Number(item.envio_usd ?? 0);
    const gastosExtra = getGastosExtraTotal(item);
    const gastosFlete = adicionales + envio + gastosExtra;

    // Costo Total USD final (misma fuente en toda la app)
    const costoTotalUSD = getCostoTotal(item);

    return {
      costoBase,
      comisiones,
      costoMasComision,
      adicionales,
      envio,
      gastosExtra,
      gastosExtraItems: getGastosExtraItems(item),
      gastosFlete,
      costoTotalUSD
    };
  };

  const laptopsActivas = laptops.filter(l => ESTADOS_ACTIVOS.includes(l.disponibilidad));
  const componentesActivos = componentes.filter(c => ESTADOS_ACTIVOS.includes(c.disponibilidad));

  const costoInvLaptops = laptopsActivas.reduce((acc, l) => acc + getItemCostos(l).costoTotalUSD, 0);
  const costoInvComponentes = componentesActivos.reduce((acc, c) => acc + getItemCostos(c).costoTotalUSD, 0);
  const costoInvTotal = costoInvLaptops + costoInvComponentes;

  const rawItems = activeTab === 'laptops' ? laptopsActivas : componentesActivos;
  const sinEnvioCount = rawItems.filter(i => !tieneEnvioPagado(i)).length;
  const conExtrasCount = rawItems.filter(i => tienePagoExtra(i)).length;

  const items = [...rawItems].filter(item => {
    if (filterEnvio === 'sin_envio' && tieneEnvioPagado(item)) return false;
    if (filterEnvio === 'con_envio' && !tieneEnvioPagado(item)) return false;
    if (filterExtras === 'con_extras' && !tienePagoExtra(item)) return false;
    if (filterExtras === 'sin_extras' && tienePagoExtra(item)) return false;
    return true;
  }).sort((a, b) => {
    const prio = (val) => val === 'Disponible' ? (estadoSortOrder === 'disponible' ? 1 : 2) : (estadoSortOrder === 'disponible' ? 2 : 1);
    return prio(a.disponibilidad) - prio(b.disponibilidad);
  });

  const fmt = (v) => `$${Number(v || 0).toFixed(2)}`;

  if (loading) return (
    <div className="p-8 text-center text-gray-500 flex items-center justify-center gap-2">
      <RefreshCw className="animate-spin w-5 h-5" /> Cargando inventario...
    </div>
  );

  return (
    <div className="max-w-6xl mx-auto space-y-6">

      {/* KPIs (Acordeón colapsado por defecto en móvil para vista rápida) */}
      <div className="space-y-2.5">
        <button
          type="button"
          onClick={() => setShowMobileKpis(prev => !prev)}
          aria-expanded={showMobileKpis}
          className="md:hidden w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-2xs text-left cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-bold text-gray-800 dark:text-white shrink-0">
              Resumen de Costos
            </span>
            <span className="text-xs font-black text-slate-900 dark:text-white bg-slate-100 dark:bg-gray-800 px-2 py-0.5 rounded-md tabular-nums truncate">
              {fmt(costoInvTotal)}
            </span>
          </div>
          {showMobileKpis ? (
            <ChevronUp className="w-4 h-4 text-gray-400 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-gray-400 shrink-0" />
          )}
        </button>

        <div className={`${showMobileKpis ? 'grid' : 'hidden'} md:grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4`}>
          <div className="bg-gradient-to-br from-slate-800 to-slate-900 rounded-2xl p-5 sm:p-6 text-white shadow-lg">
            <p className="text-slate-400 text-xs font-bold uppercase tracking-wider mb-1">Costo Inv. Total</p>
            <h2 className="text-2xl sm:text-3xl font-black tabular-nums">{fmt(costoInvTotal)}</h2>
            <p className="text-slate-400 text-xs mt-1">A precio de adquisición real</p>
          </div>
          <div className="bg-white rounded-2xl border border-gray-200 p-5 sm:p-6 shadow-sm">
            <div className="flex items-center gap-3 mb-1">
              <div className="p-2 bg-blue-100 rounded-lg"><Package className="w-4 h-4 text-blue-600" /></div>
              <p className="text-sm font-medium text-gray-500">Laptops Activas</p>
            </div>
            <h3 className="text-2xl font-bold text-gray-900">{laptopsActivas.length} <span className="text-base font-normal text-gray-400">unidades</span></h3>
            <p className="text-sm text-gray-500 mt-1">Costo: <span className="font-semibold text-slate-700 tabular-nums">{fmt(costoInvLaptops)}</span></p>
          </div>
          <div className="bg-white rounded-2xl border border-gray-200 p-5 sm:p-6 shadow-sm">
            <div className="flex items-center gap-3 mb-1">
              <div className="p-2 bg-purple-100 rounded-lg"><Layers className="w-4 h-4 text-purple-600" /></div>
              <p className="text-sm font-medium text-gray-500">Componentes Activos</p>
            </div>
            <h3 className="text-2xl font-bold text-gray-900">{componentesActivos.length} <span className="text-base font-normal text-gray-400">unidades</span></h3>
            <p className="text-sm text-gray-500 mt-1">Costo: <span className="font-semibold text-slate-700 tabular-nums">{fmt(costoInvComponentes)}</span></p>
          </div>
        </div>
      </div>

      {/* Tabs y Filtros Rápidos */}
      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-gray-100 dark:border-gray-800 p-2.5 sm:p-2 gap-2.5 sm:gap-2 bg-gray-50/50 dark:bg-gray-900">
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1 flex-1 sm:flex-initial">
              {[
                { key: 'laptops', label: `Laptops (${laptopsActivas.length})`, icon: Package },
                { key: 'componentes', label: `Componentes (${componentesActivos.length})`, icon: Layers },
              ].map(t => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.key}
                    onClick={() => {
                      setActiveTab(t.key);
                      setFilterEnvio('todos');
                      setFilterExtras('todos');
                    }}
                    className={`flex-1 sm:flex-initial justify-center flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${activeTab === t.key
                      ? 'bg-brand-600 text-white shadow-sm'
                      : 'text-gray-500 hover:text-gray-700 hover:bg-gray-100'
                      }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{t.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Botón toggle lista de filtros en móvil (sm:hidden) */}
            <button
              type="button"
              onClick={() => setShowMobileFilters(prev => !prev)}
              aria-expanded={showMobileFilters}
              className={`sm:hidden min-h-[38px] px-2.5 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
                showMobileFilters || filterEnvio !== 'todos' || filterExtras !== 'todos'
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-950'
                  : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-white border-gray-200 dark:border-gray-700'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filtros</span>
              {((filterEnvio !== 'todos' ? 1 : 0) + (filterExtras !== 'todos' ? 1 : 0)) > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-brand-500 text-white">
                  {(filterEnvio !== 'todos' ? 1 : 0) + (filterExtras !== 'todos' ? 1 : 0)}
                </span>
              )}
            </button>
          </div>

          {/* Lista de checks de filtros en móvil (sm:hidden) */}
          {showMobileFilters && (
            <div className="sm:hidden grid grid-cols-1 gap-1 p-1.5 rounded-xl bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800">
              {[
                {
                  key: 'todos',
                  label: 'Todos',
                  count: rawItems.length,
                  active: filterEnvio === 'todos' && filterExtras === 'todos',
                  dot: 'bg-slate-400',
                  onClick: () => { setFilterEnvio('todos'); setFilterExtras('todos'); setShowMobileFilters(false); },
                },
                {
                  key: 'sin_envio',
                  label: 'Sin Envío',
                  count: sinEnvioCount,
                  active: filterEnvio === 'sin_envio',
                  dot: 'bg-rose-500',
                  onClick: () => { setFilterEnvio(prev => prev === 'sin_envio' ? 'todos' : 'sin_envio'); setShowMobileFilters(false); },
                },
                {
                  key: 'con_extras',
                  label: 'Con Extras',
                  count: conExtrasCount,
                  active: filterExtras === 'con_extras',
                  dot: 'bg-blue-500',
                  onClick: () => { setFilterExtras(prev => prev === 'con_extras' ? 'todos' : 'con_extras'); setShowMobileFilters(false); },
                },
              ].map(opt => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={opt.onClick}
                  className={`w-full min-h-[40px] px-3 py-2 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    opt.active
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-bold'
                      : 'text-gray-700 dark:text-white hover:bg-gray-100 dark:hover:bg-gray-800 font-medium'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${opt.dot}`} />
                    <span>{opt.label}</span>
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span className="font-mono text-[11px] opacity-80">{opt.count}</span>
                    {opt.active && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Quick Filters en escritorio (hidden sm:flex) */}
          <div className="hidden sm:flex items-center gap-1.5 text-xs px-1">
            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider shrink-0 mr-0.5">Filtrar:</span>
            <button
              onClick={() => { setFilterEnvio('todos'); setFilterExtras('todos'); }}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all shrink-0 cursor-pointer ${
                filterEnvio === 'todos' && filterExtras === 'todos'
                  ? 'bg-gray-900 text-white shadow-2xs'
                  : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-100'
              }`}
            >
              Todos ({rawItems.length})
            </button>
            <button
              onClick={() => setFilterEnvio(prev => prev === 'sin_envio' ? 'todos' : 'sin_envio')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                filterEnvio === 'sin_envio'
                  ? 'bg-rose-600 text-white shadow-2xs'
                  : 'bg-white text-rose-700 border border-rose-200 hover:bg-rose-50'
              }`}
              title="Equipos que no tienen el gasto de envío registrado"
            >
              <Truck className="w-3.5 h-3.5" />
              Sin Envío ({sinEnvioCount})
            </button>
            <button
              onClick={() => setFilterExtras(prev => prev === 'con_extras' ? 'todos' : 'con_extras')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                filterExtras === 'con_extras'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'bg-white text-blue-700 border border-blue-200 hover:bg-blue-50'
              }`}
              title="Equipos con gastos adicionales o extras registrados"
            >
              <Package className="w-3.5 h-3.5" />
              Con Extras ({conExtrasCount})
            </button>
          </div>
        </div>

        <div>
          {items.length === 0 ? (
            <div className="p-12 text-center text-gray-400">
              <Package className="w-10 h-10 mx-auto mb-3 opacity-30" />
              No hay {activeTab === 'laptops' ? 'laptops' : 'componentes'} activos en inventario
            </div>
          ) : (
            <>
              {/* Vista Tarjetas Móvil (md:hidden) */}
              <div className="md:hidden">
                <div className="px-3.5 py-2 bg-gray-50 dark:bg-gray-900 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between text-xs">
                  <span className="font-bold text-gray-500">{items.length} unidades activas</span>
                  <button
                    type="button"
                    onClick={() => setEstadoSortOrder(prev => prev === 'disponible' ? 'coming_soon' : 'disponible')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 font-bold text-gray-700 dark:text-white cursor-pointer"
                  >
                    <span>Estado</span>
                    {estadoSortOrder === 'disponible' ? (
                      <ArrowUp className="w-3.5 h-3.5 text-brand-600" />
                    ) : (
                      <ArrowDown className="w-3.5 h-3.5 text-brand-600" />
                    )}
                  </button>
                </div>

                <div className="divide-y divide-gray-100 dark:divide-gray-800">
                  {items.map(item => {
                    const c = getItemCostos(item);
                    const precioVenta = Number(item.precio) || Number(item.precio_venta) || 0;
                    const margen = precioVenta > 0 ? precioVenta - c.costoTotalUSD : null;

                    return (
                      <div key={item.id} className="p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-bold text-sm text-gray-900 dark:text-white leading-snug break-words min-w-0">
                            {item.modelo || item.nombre}
                          </h4>
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${item.disponibilidad === 'Disponible'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-100 text-amber-700'
                            }`}>
                            {item.disponibilidad}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="p-2 rounded-lg bg-gray-50 dark:bg-gray-900/60 border border-gray-100 dark:border-gray-800">
                            <span className="text-[10px] uppercase font-bold text-gray-400 block">Costo + Comisión</span>
                            <span className="font-bold text-gray-900 dark:text-white tabular-nums">{fmt(c.costoMasComision)}</span>
                          </div>
                          <div className="p-2 rounded-lg bg-gray-50 dark:bg-gray-900/60 border border-gray-100 dark:border-gray-800">
                            <span className="text-[10px] uppercase font-bold text-gray-400 block">Gastos / Flete</span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-gray-900 dark:text-white tabular-nums">{fmt(c.gastosFlete)}</span>
                              {c.gastosExtraItems.length > 0 && (
                                <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 border border-emerald-100 px-1.5 rounded-full">
                                  {c.gastosExtraItems.length} extra{c.gastosExtraItems.length !== 1 ? 's' : ''}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="p-2 rounded-lg bg-slate-100/70 dark:bg-gray-800/70 border border-slate-200/70 dark:border-gray-700">
                            <span className="text-[10px] uppercase font-bold text-gray-500 block">Costo Total USD</span>
                            <span className="font-black text-slate-900 dark:text-white tabular-nums">{fmt(c.costoTotalUSD)}</span>
                          </div>
                          <div className="p-2 rounded-lg bg-gray-50 dark:bg-gray-900/60 border border-gray-100 dark:border-gray-800">
                            <span className="text-[10px] uppercase font-bold text-gray-400 block">Venta / Margen</span>
                            <div className="flex items-baseline gap-1.5 flex-wrap">
                              <span className="font-bold text-brand-700 dark:text-brand-400 tabular-nums">
                                {precioVenta > 0 ? fmt(precioVenta) : '—'}
                              </span>
                              {margen !== null && (
                                <span className={`text-[11px] font-extrabold tabular-nums ${margen >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                                  ({margen >= 0 ? '+' : ''}{fmt(margen)})
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="p-3.5 bg-slate-50 dark:bg-gray-900 border-t-2 border-slate-200 dark:border-gray-800 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-600 dark:text-gray-400 uppercase tracking-wide">
                    Total Activo ({items.length})
                  </span>
                  <span className="font-black text-slate-900 dark:text-white text-base tabular-nums">
                    {fmt(items.reduce((acc, i) => acc + getItemCostos(i).costoTotalUSD, 0))}
                  </span>
                </div>
              </div>

              {/* Vista Tabla Escritorio (hidden md:block) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-sm text-gray-600 dark:text-gray-400">
                  <thead className="text-xs text-gray-500 dark:text-gray-400 uppercase bg-gray-50 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800">
                    <tr>
                      <th className="px-5 py-4">Equipo</th>
                      <th
                        onClick={() => setEstadoSortOrder(prev => prev === 'disponible' ? 'coming_soon' : 'disponible')}
                        className="px-5 py-4 cursor-pointer select-none hover:bg-gray-100 transition-colors"
                        title="Haz clic para cambiar el orden por Estado (Disponible / Coming soon)"
                      >
                        <div className="flex items-center gap-1.5">
                          <span>Estado</span>
                          {estadoSortOrder === 'disponible' ? (
                            <ArrowUp className="w-3.5 h-3.5 text-brand-600" />
                          ) : (
                            <ArrowDown className="w-3.5 h-3.5 text-brand-600" />
                          )}
                        </div>
                      </th>
                      <th className="px-5 py-4 text-right">Costo + Comisión</th>
                      <th className="px-5 py-4 text-right">Gastos/Flete</th>
                      <th className="px-5 py-4 text-right font-semibold text-slate-700">Costo Total (USD)</th>
                      <th className="px-5 py-4 text-right">Precio Venta</th>
                      <th className="px-5 py-4 text-right">Margen</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map(item => {
                      const c = getItemCostos(item);
                      const costoMasComision = c.costoMasComision;
                      const gastosFlete = c.gastosFlete;
                      const costoTotal = c.costoTotalUSD;
                      const precioVenta = Number(item.precio) || Number(item.precio_venta) || 0;
                      const margen = precioVenta > 0 ? precioVenta - costoTotal : null;

                      return (
                        <tr key={item.id} className="border-b border-gray-50 transition-colors hover:bg-gray-50/50">
                          <td className="px-5 py-4">
                            <div className="font-semibold text-gray-900">{item.modelo || item.nombre}</div>
                          </td>
                          <td className="px-5 py-4">
                            <span className={`px-2 py-1 rounded-full text-xs font-bold ${item.disponibilidad === 'Disponible'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-amber-100 text-amber-700'
                              }`}>
                              {item.disponibilidad}
                            </span>
                          </td>

                          {/* Costo + Comisión */}
                          <td className="px-5 py-4 text-right">
                            <div className="flex flex-col items-end">
                              <span className="font-bold text-gray-900">{fmt(costoMasComision)}</span>
                            </div>
                          </td>

                          {/* Gastos / Flete (RAM + Cargador + Envío) */}
                          <td className="px-5 py-4 text-right">
                            <div className="flex flex-col items-end">
                              <span className="text-gray-800 font-semibold">{fmt(gastosFlete)}</span>
                              {c.gastosExtraItems.length > 0 && (
                                <span
                                  className="text-[10px] text-emerald-600 font-bold bg-emerald-50 border border-emerald-100 px-1.5 rounded-full"
                                  title={c.gastosExtraItems.map(g => `${g.descripcion}: $${Number(g.monto_usd).toFixed(2)}`).join(' • ')}
                                >
                                  {c.gastosExtraItems.length} pago{c.gastosExtraItems.length !== 1 ? 's' : ''} extra/envío
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Costo Total */}
                          <td className="px-5 py-4 text-right">
                            <span className="font-bold text-slate-800">{fmt(costoTotal)}</span>
                          </td>

                          {/* Precio Venta */}
                          <td className="px-5 py-4 text-right">
                            <span className="font-medium text-brand-700">{precioVenta > 0 ? fmt(precioVenta) : '—'}</span>
                          </td>

                          {/* Margen */}
                          <td className="px-5 py-4 text-right">
                            {margen !== null ? (
                              <span className={`font-bold ${margen >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                                {margen >= 0 ? '+' : ''}{fmt(margen)}
                              </span>
                            ) : <span className="text-gray-300">—</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-slate-50 dark:bg-gray-900 border-t-2 border-slate-200 dark:border-gray-800">
                    <tr>
                      <td colSpan={4} className="px-5 py-4 text-sm font-bold text-slate-600 dark:text-gray-400 uppercase tracking-wide">
                        Total Inventario Activo ({items.length} unidades)
                      </td>
                      <td className="px-5 py-4 text-right font-black text-slate-900 dark:text-white text-base">
                        {fmt(items.reduce((acc, i) => acc + getItemCostos(i).costoTotalUSD, 0))}
                      </td>
                      <td colSpan={2} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 flex items-start gap-3">
        <TrendingDown className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
        <p className="text-sm text-blue-800">
          <strong>Costo + Comisión:</strong> Muestra el monto base de compra más la comisión del banco. El <strong>Costo Total USD</strong> se obtiene de sumar (Costo + Comisión) + (Gastos/Flete).
        </p>
      </div>
    </div>
  );
}
