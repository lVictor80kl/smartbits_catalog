import { Outlet, Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Shield, Sun, Moon, ArrowRight } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { SPRING_FILTER } from '../../utils/motion';

function InstagramIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function WhatsAppIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12.04 2a9.94 9.94 0 0 0-8.49 15.14L2 22l5-1.51A9.95 9.95 0 1 0 12.04 2Zm0 18.17a8.18 8.18 0 0 1-4.17-1.14l-.3-.18-2.97.9.9-2.89-.2-.3a8.21 8.21 0 1 1 6.74 3.61Zm4.5-6.15c-.25-.12-1.46-.72-1.69-.8s-.39-.12-.56.12-.64.8-.79.96-.29.18-.54.06a6.77 6.77 0 0 1-2-1.23 7.5 7.5 0 0 1-1.38-1.72c-.14-.24 0-.37.1-.5s.25-.29.37-.43a1.7 1.7 0 0 0 .25-.42.46.46 0 0 0 0-.43c-.06-.12-.56-1.35-.77-1.85s-.41-.42-.56-.43h-.47a.91.91 0 0 0-.66.31 2.77 2.77 0 0 0-.86 2.06 4.82 4.82 0 0 0 1 2.55 11 11 0 0 0 4.21 3.72 14.3 14.3 0 0 0 1.4.52 3.38 3.38 0 0 0 1.55.1 2.54 2.54 0 0 0 1.66-1.17 2.06 2.06 0 0 0 .14-1.17c-.06-.1-.23-.16-.48-.28Z" />
    </svg>
  );
}

export default function ClientLayout() {
  const location = useLocation();
  const { isDark, toggleTheme } = useTheme();

  const isComponents = location.pathname.startsWith('/componentes');
  const isEquipos = !isComponents;

  const navItems = [
    { to: '/', label: 'Equipos', active: isEquipos },
    { to: '/componentes', label: 'Componentes', shortLabel: 'Comp.', active: isComponents },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[var(--sb-bg)] text-[var(--sb-text)] transition-colors duration-200 font-sans">
      {/* Navbar Bento fija plana (sin glows ni glassmorphism) */}
      <header className="fixed top-0 left-0 right-0 h-[64px] bg-[#FFFFFF] dark:bg-[#0B1013] border-b border-[var(--sb-border)] z-50 transition-colors duration-200">
        <div className="w-full max-w-[1360px] h-full mx-auto px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
          {/* Logo oficial Smartbits */}
          <Link
            to="/"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5CE1E6] rounded-lg"
            aria-label="Smartbits Inicio"
          >
            <img
              src="/icon-white.png"
              alt="Smartbits"
              className="hidden dark:block h-[18px] sm:h-[22px] w-auto object-contain"
            />
            <img
              src="/logo-black.png"
              alt="Smartbits"
              className="block dark:hidden h-[18px] sm:h-[22px] w-auto object-contain"
            />
          </Link>

          {/* Switcher pill con indicador layoutId */}
          <nav
            aria-label="Secciones del catálogo"
            className="flex items-center gap-1 p-1 rounded-[14px] bg-[#E8F3F6] dark:bg-[#141E24] border border-[var(--sb-border)]"
          >
            {navItems.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                className={`relative px-2.5 sm:px-4 py-1.5 rounded-[10px] text-[11px] sm:text-xs font-heading font-black tracking-tight transition-colors whitespace-nowrap ${
                  item.active
                    ? 'text-[#0B1013]'
                    : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0B1013] dark:hover:text-[#F8FAFC]'
                }`}
              >
                {item.active && (
                  <motion.span
                    layoutId="nav-active-tab"
                    transition={SPRING_FILTER}
                    className="absolute inset-0 rounded-[10px] bg-[#5CE1E6]"
                  />
                )}
                <span className="relative z-10 sm:hidden">{item.shortLabel || item.label}</span>
                <span className="relative z-10 hidden sm:inline">{item.label}</span>
              </Link>
            ))}
          </nav>

          {/* Acciones derecha: Toggle Dark/Light, Instagram, WhatsApp */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              title={isDark ? 'Modo claro' : 'Modo oscuro'}
              className="h-9 px-2.5 sm:px-3 rounded-[12px] bg-[#E8F3F6] dark:bg-[#141E24] border border-[#0B8B91]/35 dark:border-[#5CE1E6]/45 text-[#0B8B91] dark:text-[#5CE1E6] hover:bg-[#5CE1E6]/15 transition-colors flex items-center gap-1.5 text-xs font-bold cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              <span className="hidden lg:inline">{isDark ? 'Claro' : 'Oscuro'}</span>
            </button>

            <a
              href="https://www.instagram.com/smartbits.ve/"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:flex h-9 w-9 md:w-auto md:px-3 rounded-[12px] bg-transparent hover:bg-black/5 dark:hover:bg-white/10 text-[#475569] dark:text-[#94A3B8] hover:text-[#0B1013] dark:hover:text-[#F8FAFC] items-center justify-center gap-1.5 text-xs font-bold transition-colors"
              aria-label="Instagram Smartbits"
            >
              <InstagramIcon className="w-4 h-4" />
              <span className="hidden md:inline">Instagram</span>
            </a>

            <a
              href="https://wa.me/584128444445"
              target="_blank"
              rel="noopener noreferrer"
              className="h-9 px-2.5 sm:px-3.5 rounded-[12px] bg-[#5CE1E6] hover:bg-[#49d3d8] text-[#0B1013] font-heading font-black text-[11px] sm:text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap"
              aria-label="WhatsApp Smartbits"
            >
              <WhatsAppIcon className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">WhatsApp</span>
              <ArrowRight className="w-3.5 h-3.5 hidden sm:inline" />
            </a>

            {import.meta.env.DEV && (
              <a
                href="http://localhost:5174/admin"
                className="hidden xl:flex h-9 px-2.5 rounded-[12px] border border-[var(--sb-border)] text-[#94A3B8] hover:text-[var(--sb-text)] items-center gap-1 text-xs font-semibold transition-colors"
                title="Panel Admin"
              >
                <Shield className="w-3.5 h-3.5" /> Admin
              </a>
            )}
          </div>
        </div>
      </header>

      {/* Contenido principal */}
      <main className="flex-1 w-full pt-[64px]">
        <Outlet />
      </main>

      {/* Footer Bento minimalista */}
      <footer className="bg-[#FFFFFF] dark:bg-[#0B1013] border-t border-[var(--sb-border)] mt-16 transition-colors duration-200">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <img
              src="/icon-white.png"
              alt="Smartbits"
              className="hidden dark:block h-5 sm:h-6 w-auto object-contain opacity-90"
            />
            <img
              src="/logo-black.png"
              alt="Smartbits"
              className="block dark:hidden h-5 sm:h-6 w-auto object-contain opacity-90"
            />
            <span className="hidden md:inline-block text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--sb-text-muted)] border-l border-[var(--sb-border)] pl-3">
              +20 pruebas de laboratorio
            </span>
          </div>

          <div className="flex items-center gap-4 text-xs font-bold text-[var(--sb-text-muted)]">
            <a
              href="https://www.instagram.com/smartbits.ve/"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#0B8B91] dark:hover:text-[#5CE1E6] transition-colors flex items-center gap-1.5"
            >
              <InstagramIcon className="w-4 h-4" />
              @smartbits.ve
            </a>
            <a
              href="https://wa.me/584128444445"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#0B8B91] dark:hover:text-[#5CE1E6] transition-colors flex items-center gap-1.5"
            >
              <WhatsAppIcon className="w-4 h-4 shrink-0" />
              WhatsApp
            </a>
          </div>

          <p className="text-[11px] font-semibold text-[var(--sb-text-muted)]">
            © {new Date().getFullYear()} Smartbits. Todos los derechos reservados.
          </p>
        </div>
      </footer>
    </div>
  );
}
