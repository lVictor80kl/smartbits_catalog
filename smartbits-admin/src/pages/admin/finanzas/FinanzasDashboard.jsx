import { useState, useEffect } from 'react';
import { Routes, Route, NavLink, Navigate, useNavigate } from 'react-router-dom';
import { 
  LayoutDashboard, ArrowRightLeft, Package, FileText, PieChart, BarChart2,
  CheckCircle2, X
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
  const [cierresRecientes, setCierresRecientes] = useState(() => leerCierresRecientesSesion());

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

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black text-slate-800 dark:text-gray-100 tracking-tight">Módulo de Finanzas</h1>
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
              className="text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg transition-colors"
            >
              Ver reportes y cierres
            </button>
            <button
              onClick={dismissBannerCierre}
              aria-label="Cerrar aviso"
              className="p-1 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <div className="bg-white dark:bg-gray-900 rounded-2xl border border-slate-200 dark:border-gray-800 shadow-sm overflow-hidden">
        {/* BARRA DE NAVEGACIÓN SUPERIOR (6 TABS) */}
        <div className="flex overflow-x-auto border-b border-slate-100 dark:border-gray-800 p-1.5 gap-1 bg-slate-50/50 dark:bg-gray-900">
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
        <div className="p-4 md:p-6 bg-slate-50/40 dark:bg-gray-950 min-h-[550px]">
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
