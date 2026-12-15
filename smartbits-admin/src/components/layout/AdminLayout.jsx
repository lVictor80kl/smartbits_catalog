import { useState, useEffect } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, LogOut, Package, Wrench, DollarSign,
  ExternalLink, ShoppingBag, Sun, Moon, MoreVertical, Gavel
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { collection, query, where, onSnapshot, doc, getDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { fetchTasasVenezolanas } from '../../services/tasasCambioService';
import { normalizarTasas, esTasaAceptable } from '../../utils/tasasCambio';
import { useCorteContable } from '../../utils/useCorteContable';
import { ejecutarAutoCierresPendientes } from '../../utils/autoCierreMensual';
import { actualizarTasaConRevaluacion } from '../../utils/capitalSocios';
import ActionSheet from '../ui/ActionSheet';

export default function AdminLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const [accountSheetOpen, setAccountSheetOpen] = useState(false);
  const [pendientesEbay, setPendientesEbay] = useState(0);
  const { corte, loading: loadingCorte } = useCorteContable();

  // Auto-cierre mensual silencioso e idempotente a partir del día 1 de cada mes
  // (protegido por corte.cierre_automatico_activo === true)
  useEffect(() => {
    if (loadingCorte || !corte?.activo) return;
    ejecutarAutoCierresPendientes({ db, corte });
  }, [corte, loadingCorte]);

  // Auto-actualizar tasas de cambio en vivo cada vez que se abre el panel de administración
  // (a no ser que esté seleccionada la tasa personalizada como activa)
  useEffect(() => {
    let cancel = false;

    const autoSyncTasas = async () => {
      try {
        const snap = await getDoc(doc(db, 'caja', 'saldos'));
        if (!snap.exists()) return;
        const data = snap.data();
        const tasasData = data.tasas || {};
        const predeterminada = tasasData.tasa_predeterminada || 'binance_usdt';

        // Si la tasa activa es la Personalizada (Custom), NO se sobreescribe
        if (predeterminada === 'custom') {
          console.log('[Tasas Admin] Tasa personalizada activa. Se omite actualización automática.');
          return;
        }

        const res = await fetchTasasVenezolanas();
        if (cancel) return;

        const cleanTasasBase = {
          bcv_usd: res.bcv_usd ?? tasasData.bcv_usd ?? null,
          bcv_eur: res.bcv_eur ?? tasasData.bcv_eur ?? null,
          binance_usdt: res.binance_usdt ?? tasasData.binance_usdt ?? null
        };

        // Se normalizan juntas (nuevas + guardadas): esto corrige el error de
        // separador de miles de la API ("1.006" en vez de "1.006,03" Bs).
        const { tasas: normalizadas, correcciones } = normalizarTasas(cleanTasasBase);
        correcciones.forEach(c => console.warn(`[Tasas Admin] ${c}`));

        const cleanTasas = {
          bcv_usd: normalizadas.bcv_usd,
          bcv_eur: normalizadas.bcv_eur,
          binance_usdt: normalizadas.binance_usdt,
          custom: tasasData.custom ?? null,
          tasa_predeterminada: predeterminada,
          updated_at: res.updated_at || new Date().toISOString(),
          fuentes: res.fuentes || {}
        };

        const nuevaTasaEfectiva = cleanTasas[predeterminada];
        const extraPayload = {
          tasas: cleanTasas,
        };

        // Nunca se guarda una tasa inválida: si la API devuelve basura se
        // conserva la última tasa válida que ya tenía el sistema.
        const tasaParaAplicar = esTasaAceptable(nuevaTasaEfectiva) ? nuevaTasaEfectiva : null;
        if (!tasaParaAplicar) {
          console.warn('[Tasas Admin] Tasa activa inválida; se conserva la tasa anterior.');
        }

        await actualizarTasaConRevaluacion({
          nuevaTasa: tasaParaAplicar,
          extraPayload,
          origen: 'auto_sync_admin',
          nota: `Revaluación automática Bs por sincronización (${predeterminada})`,
        });
        console.log(`[Tasas Admin] Tasa ${predeterminada} actualizada automáticamente a: Bs ${nuevaTasaEfectiva}`);
      } catch (err) {
        console.warn('[Tasas Admin] No se pudo auto-actualizar tasas al iniciar:', err.message);
      }
    };

    autoSyncTasas();

    return () => { cancel = true; };
  }, []);

  // Escuchar compras de eBay pendientes de inventario
  useEffect(() => {
    const q = query(collection(db, 'compras_ebay'), where('estado', '==', 'pendiente'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setPendientesEbay(snapshot.size);
    }, (err) => {
      console.warn('Error escuchando compras ebay pendientes:', err);
    });
    return () => unsubscribe();
  }, []);

  // Close mobile account sheet when route changes
  useEffect(() => {
    setAccountSheetOpen(false);
  }, [location.pathname]);

  const navItems = [
    { path: '/admin', label: 'Inventario', shortLabel: 'Inventario', icon: LayoutDashboard },
    { path: '/admin/components', label: 'Componentes', shortLabel: 'Piezas', icon: Package },
    { path: '/admin/compras-ebay', label: 'Compras y Logística', shortLabel: 'Compras', icon: ShoppingBag, badge: pendientesEbay },
    { path: '/admin/subastas', label: 'Subastas eBay', shortLabel: 'Subastas', icon: Gavel },
    { path: '/admin/service', label: 'Servicio Técnico', shortLabel: 'Servicio', icon: Wrench },
    { path: '/admin/finanzas', label: 'Finanzas', shortLabel: 'Finanzas', icon: DollarSign },
  ];

  const getCurrentTitle = () => {
    const p = location.pathname;
    if (p === '/admin') return 'Inventario';
    if (p === '/admin/new') return 'Nueva Laptop';
    if (p.startsWith('/admin/edit/')) return 'Editar Laptop';
    if (p.startsWith('/admin/delivery/')) return 'Nota de Entrega';
    if (p === '/admin/components') return 'Componentes';
    if (p === '/admin/components/new') return 'Nuevo Componente';
    if (p.startsWith('/admin/components/edit/')) return 'Editar Componente';
    if (p.startsWith('/admin/components/delivery/')) return 'Nota de Entrega';
    if (p.startsWith('/admin/compras-ebay')) return 'Compras y Logística';
    if (p.startsWith('/admin/subastas')) return 'Subastas eBay';
    if (p.startsWith('/admin/service')) return 'Servicio Técnico';
    if (p.startsWith('/admin/finanzas')) return 'Finanzas';
    return 'Admin Panel';
  };

  const checkIsActive = (path) => {
    if (path === '/admin') {
      return (
        location.pathname === '/admin' ||
        location.pathname === '/admin/new' ||
        location.pathname.startsWith('/admin/edit/') ||
        location.pathname.startsWith('/admin/delivery/')
      );
    }
    return location.pathname.startsWith(path);
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const catalogUrl = import.meta.env.PROD ? "/" : "http://localhost:5173";

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100 flex flex-col md:flex-row transition-colors duration-200">
      {/* Desktop Sidebar */}
      <aside className="w-64 bg-white dark:bg-gray-900 border-r border-gray-200 dark:border-gray-800 hidden md:flex flex-col flex-shrink-0 transition-colors duration-200">
        <div className="h-16 flex items-center justify-between px-5 border-b border-gray-100 dark:border-gray-800">
          <div className="flex items-center gap-3">
            <img src="/logo-min.png" alt="Logo" className="w-9 h-9 object-contain drop-shadow-sm" />
            <div className="flex flex-col">
              <img src={isDark ? "/icon-white.png" : "/logo-black.png"} alt="Smartbits" className="h-5 object-contain" />
              <p className="text-[8px] text-brand-500 dark:text-brand-400 font-bold uppercase tracking-tighter -mt-0.5">Admin Panel</p>
            </div>
          </div>

          {/* Theme Toggle Button Desktop */}
          <button
            onClick={toggleTheme}
            className="p-1.5 rounded-lg text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-amber-300 hover:bg-gray-100 dark:hover:bg-gray-800/80 transition-colors cursor-pointer"
            title={isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
            aria-label="Alternar tema claro/oscuro"
          >
            {isDark ? (
              <Sun className="h-4 w-4 text-amber-400 animate-in fade-in zoom-in-75 duration-200" />
            ) : (
              <Moon className="h-4 w-4 text-gray-600 animate-in fade-in zoom-in-75 duration-200" />
            )}
          </button>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = checkIsActive(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors font-medium text-sm ${
                  isActive
                    ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/70 dark:text-brand-300 font-bold border border-brand-100/60 dark:border-brand-800/40'
                    : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800/60 hover:text-gray-900 dark:hover:text-gray-100'
                }`}
              >
                <Icon className={`h-5 w-5 ${isActive ? 'text-brand-700 dark:text-brand-400' : 'text-gray-400 dark:text-gray-500'}`} />
                <span className="flex-1">{item.label}</span>
                {item.badge > 0 && (
                  <span className="flex items-center justify-center min-w-[20px] h-5 px-1.5 text-[11px] font-extrabold rounded-full bg-red-600 text-white shadow-xs animate-pulse">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-gray-100 dark:border-gray-800 space-y-2">
          <a
            href={catalogUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 w-full px-4 py-2 text-xs font-bold text-brand-600 dark:text-brand-400 bg-brand-50 dark:bg-brand-950/40 rounded-lg hover:bg-brand-100 dark:hover:bg-brand-900/50 transition-colors border border-transparent dark:border-brand-800/30"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Ver Catálogo Público
          </a>
          <button
            onClick={handleLogout}
            className="flex items-center justify-center gap-2 w-full px-4 py-2 text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/50 rounded-lg transition-colors border border-transparent dark:border-red-900/30 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Cerrar Sesión
          </button>
        </div>
      </aside>

      {/* Mobile Top Header (minimalista) */}
      <header className="md:hidden pt-safe bg-white/95 dark:bg-gray-900/95 backdrop-blur-md border-b border-gray-200 dark:border-gray-800 sticky top-0 z-30 transition-colors duration-200">
        <div className="h-14 flex items-center justify-between gap-2 px-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/logo-min.png" alt="Smartbits" className="w-7 h-7 object-contain shrink-0" />
            <span className="font-extrabold text-slate-900 dark:text-white text-base tracking-tight truncate">
              {getCurrentTitle()}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="w-11 h-11 flex items-center justify-center text-gray-600 dark:text-white hover:bg-gray-100 dark:hover:bg-gray-800 active:scale-95 rounded-xl transition-all cursor-pointer"
              title={isDark ? 'Modo claro' : 'Modo oscuro'}
              aria-label="Alternar tema claro/oscuro"
            >
              {isDark ? <Sun className="h-5 w-5 text-amber-400" /> : <Moon className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={() => setAccountSheetOpen(true)}
              className="w-11 h-11 flex items-center justify-center text-gray-700 dark:text-white hover:bg-gray-100 dark:hover:bg-gray-800 active:scale-95 rounded-xl transition-all cursor-pointer"
              title="Opciones de cuenta"
              aria-label="Opciones de cuenta y tienda"
            >
              <MoreVertical className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Account / Utility ActionSheet */}
      <ActionSheet
        open={accountSheetOpen}
        onClose={() => setAccountSheetOpen(false)}
        title="Opciones"
        actions={[
          {
            key: 'catalog',
            label: 'Catálogo Público',
            icon: ExternalLink,
            href: catalogUrl,
            target: '_blank',
            variant: 'primary',
          },
          {
            key: 'logout',
            label: 'Cerrar Sesión',
            icon: LogOut,
            onClick: handleLogout,
            variant: 'danger',
          },
        ]}
      />

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-h-0 min-w-0">
        <div className="flex-1 min-w-0 p-3 sm:p-4 md:p-8 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-8">
          <Outlet />
        </div>
      </main>

      {/* Mobile Bottom Fixed Navigation Bar */}
<<<<<<< HEAD
      <nav
        aria-label="Navegación principal"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-gray-900/95 backdrop-blur-md border-t border-gray-200 dark:border-gray-800 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_-6px_rgba(0,0,0,0.08)] dark:shadow-[0_-4px_20px_-6px_rgba(0,0,0,0.45)] transition-colors duration-200"
      >
        <div className="flex justify-around items-stretch h-16 px-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = checkIsActive(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center flex-1 min-w-0 py-1.5 px-0.5 text-center transition-colors ${
                  isActive
                    ? 'text-brand-600 dark:text-brand-400 font-bold'
                    : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 font-medium'
                }`}
              >
                <div
                  className={`relative px-3 py-1 rounded-full transition-colors ${
                    isActive ? 'bg-brand-50 dark:bg-brand-950/70' : ''
                  }`}
                >
                  <Icon
                    className={`h-5 w-5 ${
                      isActive
                        ? 'text-brand-600 dark:text-brand-400'
                        : 'text-gray-400 dark:text-gray-500'
                    }`}
                  />
                  {item.badge > 0 && (
                    <span
                      aria-label={`${item.badge} pendientes`}
                      className="absolute -top-1 -right-0.5 min-w-[18px] h-[18px] px-1 flex items-center justify-center text-[10px] font-extrabold leading-none rounded-full bg-red-600 text-white ring-2 ring-white dark:ring-gray-900"
                    >
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </div>
                <span className="text-[11px] tracking-tight leading-tight mt-0.5 truncate max-w-full">
                  {item.shortLabel}
                </span>
              </Link>
            );
          })}
        </div>
=======
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-800 flex justify-around items-center h-16 shadow-lg px-1 transition-colors duration-200">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = checkIsActive(item.path);
          return (
            <Link
              key={item.path}
              to={item.path}
              className={`flex flex-col items-center justify-center flex-1 h-full py-1 text-center transition-colors ${
                isActive
                  ? 'text-brand-600 dark:text-brand-400 font-bold'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 font-normal'
              }`}
            >
              <div className={`p-1 rounded-lg ${isActive ? 'bg-brand-50 dark:bg-brand-950/60' : ''}`}>
                <Icon className={`h-5 w-5 ${isActive ? 'text-brand-600 dark:text-brand-400' : 'text-gray-400 dark:text-gray-500'}`} />
              </div>
              <span className="text-[10px] tracking-tight leading-none mt-0.5">{item.shortLabel || item.label}</span>
            </Link>
          );
        })}
>>>>>>> 4efd806 (feat(subastas): modulo de subastas eBay con calculadora, Firestore, parser y alertas Telegram)
      </nav>
    </div>
  );
}
