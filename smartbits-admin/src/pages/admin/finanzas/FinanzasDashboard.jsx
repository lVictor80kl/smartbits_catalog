import { useState, useEffect } from 'react';
import { Routes, Route, NavLink, Navigate, useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, ArrowRightLeft, Package, FileText, PieChart, BarChart2,
  CheckCircle2, X, ChevronDown, ChevronUp, Check
} from 'lucide-react';
import PanelPrincipal from './PanelPrincipal';
import Movimientos from './Movimientos';
import InventarioFinanciero from './InventarioFinanciero';
import VentasNotas from './VentasNotas';
import InteligenciaVentas from './InteligenciaVentas';
import ReportesCierre from './ReportesCierre';
import {
  leerCierresRecientesSesion,
  limpiarCierresRecientesSesion
} from '../../../utils/autoCierreMensual';

export default function FinanzasDashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const [cierresRecientes, setCierresRecientes] = useState(() => leerCierresRecientesSesion());
  const [mobileTabsOpen, setMobileTabsOpen] = useState(false);

  useEffect(() => {
    setMobileTabsOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onAutoCierre = (e) => {
      if (Array.isArray(e.detail) && e.detail.length > 0) {
        setCierresRecientes(e.detail);
      }
    };
    window.addEventListener('smartbits:auto-cierre-completado', onAutoCierre);
    return () => window.removeEventListener('smartbits:auto-cierre-completado', onAutoCierre);
  }, []);

  const dismissBannerCierre = () => {
    limpiarCierresRecientesSesion();
    setCierresRecientes([]);
  };

  const tabs = [
    { path: '/admin/finanzas/panel', key: 'panel', label: 'Panel Principal', icon: LayoutDashboard },
    { path: '/admin/finanzas/movimientos', key: 'movimientos', label: 'Movimientos', icon: ArrowRightLeft },
    { path: '/admin/finanzas/inventario', key: 'inventario', label: 'Inventario', icon: Package },
    { path: '/admin/finanzas/ventas', key: 'ventas', label: 'Ventas & Notas', icon: FileText },
    { path: '/admin/finanzas/inteligencia', key: 'inteligencia', label: 'Inteligencia de Ventas', icon: PieChart },
    { path: '/admin/finanzas/reportes', key: 'reportes', label: 'Reportes y cierres', icon: BarChart2 },
  ];

  const activeTab = tabs.find(t => location.pathname.startsWith(t.path)) || tabs[0];
  const ActiveTabIcon = activeTab.icon;

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Título solo en escritorio (en móvil ya lo muestra el header global) */}
      <div className="hidden md:flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black text-slate-800 dark:text-white tracking-tight">Módulo de Finanzas</h1>
          <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">Control de capital, caja, utilidades compartidas y movimientos</p>
        </div>
      </div>

      {cierresRecientes.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl px-4 py-3 text-emerald-900 dark:text-emerald-200">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              Cierre mensual automático completado:{' '}
              <strong>{cierresRecientes.map((c) => c.mes_label).join(', ')}</strong>.
            </span>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button
              onClick={() => {
                dismissBannerCierre();
                navigate('/admin/finanzas/reportes');
              }}
              className="text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              Ver reportes y cierres
            </button>
            <button
              onClick={dismissBannerCierre}
              aria-label="Cerrar aviso"
              className="p-1 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Selector compacto de sub-módulos en móvil (md:hidden) sin doble padding */}
      <div className="md:hidden space-y-2">
        <button
          type="button"
          onClick={() => setMobileTabsOpen(prev => !prev)}
          aria-expanded={mobileTabsOpen}
          className="w-full min-h-[46px] px-3.5 py-2.5 bg-white dark:bg-gray-900 rounded-xl border border-slate-200 dark:border-gray-800 shadow-2xs flex items-center justify-between gap-2 text-sm font-bold text-slate-900 dark:text-white cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-brand-600 text-white flex items-center justify-center shrink-0">
              <ActiveTabIcon className="w-4 h-4" />
            </span>
            <span className="truncate">{activeTab.label}</span>
          </span>
          {mobileTabsOpen ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          )}
        </button>

        {mobileTabsOpen && (
          <div className="p-1.5 bg-white dark:bg-gray-900 rounded-xl border border-slate-200 dark:border-gray-800 shadow-md grid grid-cols-1 gap-1">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab.key === tab.key;
              return (
                <button
                  key={tab.path}
                  type="button"
                  onClick={() => {
                    navigate(tab.path);
                    setMobileTabsOpen(false);
                  }}
                  className={`w-full min-h-[44px] px-3 py-2.5 rounded-lg text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-brand-600 text-white font-bold'
                      : 'text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-gray-800 font-medium'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </span>
                  {isActive && <Check className="w-4 h-4 shrink-0 stroke-[3]" />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Contenedor principal: sin marco ni doble padding en móvil; card completa en md+ */}
      <div className="md:bg-white md:dark:bg-gray-900 md:rounded-2xl md:border md:border-slate-200 md:dark:border-gray-800 md:shadow-sm md:overflow-hidden">
        {/* BARRA DE NAVEGACIÓN SUPERIOR EN ESCRITORIO (6 TABS) */}
        <div className="hidden md:flex overflow-x-auto border-b border-slate-100 dark:border-gray-800 p-1.5 gap-1 bg-slate-50/50 dark:bg-gray-900">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.path}
                to={tab.path}
                className={({ isActive }) =>
                  `flex items-center gap-2 px-4 py-2.5 text-xs font-bold whitespace-nowrap rounded-xl transition-all ${
                    isActive
                      ? 'bg-brand-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-gray-800'
                  }`
                }
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </NavLink>
            );
          })}
        </div>

        {/* CONTENIDO DE LA PESTAÑA */}
        <div className="md:p-6 md:bg-slate-50/40 md:dark:bg-gray-950 min-h-[550px]">
          <Routes>
            <Route index element={<Navigate to="panel" replace />} />
            <Route path="panel" element={<PanelPrincipal onNavigateTab={(tabKey) => navigate(`/admin/finanzas/${tabKey}`)} />} />
            <Route path="movimientos" element={<Movimientos />} />
            <Route path="inventario" element={<InventarioFinanciero />} />
            <Route path="ventas" element={<VentasNotas />} />
            <Route path="inteligencia" element={<InteligenciaVentas />} />
            <Route path="reportes" element={<ReportesCierre />} />
            <Route path="*" element={<Navigate to="panel" replace />} />
          </Routes>
        </div>
      </div>
    </div>
  );
}
