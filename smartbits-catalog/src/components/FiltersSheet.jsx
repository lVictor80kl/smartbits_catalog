import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, SlidersHorizontal, X, ArrowRight } from 'lucide-react';
import { SPRING_MODAL, BACKDROP_TRANSITION } from '../utils/motion';

/**
 * Barra de búsqueda + Filtros Bento:
 * - Mobile (< md): Buscador + botón FILTROS que abre un Bottom Sheet animado.
 * - Desktop (>= md): Barra horizontal Bento con selects estilizados y slider de precio.
 */
export default function FiltersSheet({
  searchTerm,
  setSearchTerm,
  selectedBrand,
  setSelectedBrand,
  selectedCpu,
  setSelectedCpu,
  selectedRam,
  setSelectedRam,
  selectedStorage,
  setSelectedStorage,
  selectedAvailability,
  setSelectedAvailability,
  maxPrice,
  setMaxPrice,
  brands = [],
  cpuOptions = [],
  ramOptions = [],
  storageOptions = [],
  availabilityOptions = [],
  activeFilters = [],
  clearAllFilters,
  resultCount = 0,
  isOpen,
  setIsOpen,
}) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, setIsOpen]);

  const activeCount = activeFilters.filter((f) => f.key !== 'search').length;

  return (
    <div className="space-y-4">
      {/* Fila principal: Buscador + Botón Filtros (Mobile) + Filtros Inline (Desktop) */}
      <div className="flex items-center gap-2.5 sm:gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--sb-text-muted)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar modelo, CPU, RAM..."
            className="w-full h-12 rounded-[16px] bg-[var(--sb-surface)] text-[var(--sb-text)] placeholder:text-[var(--sb-text-muted)] border-[1.5px] border-[var(--sb-border-subtle)] focus:border-[#5CE1E6] focus:outline-none pl-11 pr-10 text-sm font-medium transition-colors"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="Limpiar búsqueda"
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-[var(--sb-text-muted)] hover:text-[var(--sb-text)] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Botón Filtros en Mobile (y toggle opcional en tablet/desktop) */}
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="md:hidden h-12 px-4 rounded-[16px] bg-[#5CE1E6] hover:bg-[#49d3d8] text-[#0B1013] font-heading font-black text-xs uppercase tracking-wide flex items-center gap-2 shrink-0 cursor-pointer transition-colors"
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>FILTROS{activeCount > 0 ? ` (${activeCount})` : ''}</span>
        </button>

        {/* Selects rápidos visibles en Desktop */}
        <div className="hidden md:flex items-center gap-2.5 shrink-0">
          <select
            aria-label="Filtrar por marca"
            value={selectedBrand}
            onChange={(e) => setSelectedBrand(e.target.value)}
            className={`h-12 px-4 rounded-[14px] text-xs font-heading font-black uppercase tracking-wide cursor-pointer focus:outline-none transition-colors ${
              selectedBrand !== 'Todas'
                ? 'bg-[#5CE1E6] text-[#0B1013] border-[1.5px] border-[#5CE1E6]'
                : 'bg-[var(--sb-surface)] text-[var(--sb-text)] border-[1.5px] border-[var(--sb-border-subtle)] hover:border-[#5CE1E6]'
            }`}
          >
            {brands.map((b) => (
              <option key={b} value={b} className="bg-[#0B1013] text-[#F8FAFC]">
                {b === 'Todas' ? 'Marcas: Todas' : b}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por procesador"
            value={selectedCpu}
            onChange={(e) => setSelectedCpu(e.target.value)}
            className={`h-12 px-4 rounded-[14px] text-xs font-bold cursor-pointer focus:outline-none transition-colors ${
              selectedCpu !== 'Todos'
                ? 'bg-[#5CE1E6] text-[#0B1013] border-[1.5px] border-[#5CE1E6]'
                : 'bg-[var(--sb-surface)] text-[var(--sb-text)] border-[1.5px] border-[var(--sb-border-subtle)] hover:border-[#5CE1E6]'
            }`}
          >
            {cpuOptions.map((c) => (
              <option key={c} value={c} className="bg-[#0B1013] text-[#F8FAFC]">
                {c === 'Todos' ? 'CPU: Todos' : c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por RAM"
            value={selectedRam}
            onChange={(e) => setSelectedRam(e.target.value)}
            className={`h-12 px-3.5 rounded-[14px] text-xs font-bold cursor-pointer focus:outline-none transition-colors ${
              selectedRam !== 'Todas'
                ? 'bg-[#5CE1E6] text-[#0B1013] border-[1.5px] border-[#5CE1E6]'
                : 'bg-[var(--sb-surface)] text-[var(--sb-text)] border-[1.5px] border-[var(--sb-border-subtle)] hover:border-[#5CE1E6]'
            }`}
          >
            {ramOptions.map((r) => (
              <option key={r} value={r} className="bg-[#0B1013] text-[#F8FAFC]">
                {r === 'Todas' ? 'RAM: Todas' : r}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por almacenamiento"
            value={selectedStorage}
            onChange={(e) => setSelectedStorage(e.target.value)}
            className={`h-12 px-3.5 rounded-[14px] text-xs font-bold cursor-pointer focus:outline-none transition-colors ${
              selectedStorage !== 'Todas'
                ? 'bg-[#5CE1E6] text-[#0B1013] border-[1.5px] border-[#5CE1E6]'
                : 'bg-[var(--sb-surface)] text-[var(--sb-text)] border-[1.5px] border-[var(--sb-border-subtle)] hover:border-[#5CE1E6]'
            }`}
          >
            {storageOptions.map((s) => (
              <option key={s} value={s} className="bg-[#0B1013] text-[#F8FAFC]">
                {s === 'Todas' ? 'SSD: Todos' : s}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className={`h-12 px-4 rounded-[14px] text-xs font-heading font-black whitespace-nowrap flex items-center gap-1.5 cursor-pointer transition-colors border-[1.5px] ${
              maxPrice !== 2500 || selectedAvailability !== 'Todos'
                ? 'bg-[#0B1013] text-[#5CE1E6] border-[#5CE1E6]'
                : 'bg-[var(--sb-surface)] text-[var(--sb-text)] border-[var(--sb-border-subtle)] hover:border-[#5CE1E6]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{maxPrice !== 2500 ? `≤ $${maxPrice}` : 'Más filtros'}</span>
          </button>
        </div>
      </div>

      {/* Chips de filtros activos */}
      {activeFilters.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {activeFilters.map((filter) => (
            <button
              key={filter.key}
              type="button"
              onClick={filter.onClear}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[10px] bg-[#0B1013] dark:bg-[#141E24] text-[#F8FAFC] border border-[#5CE1E6]/50 text-[11px] font-bold hover:border-[#DB162F] transition-colors cursor-pointer"
            >
              <span>{filter.label}</span>
              <X className="w-3.5 h-3.5 text-[#5CE1E6]" />
            </button>
          ))}
          <button
            type="button"
            onClick={clearAllFilters}
            className="text-xs font-heading font-black uppercase tracking-wider text-[#DB162F] hover:underline underline-offset-4 px-2 cursor-pointer"
          >
            Limpiar todo
          </button>
        </div>
      )}

      {/* Bottom Sheet (Mobile) / Modal compact (Desktop "Más filtros") */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isOpen && (
              <div
                className="fixed inset-0 z-[9990] flex items-end md:items-center justify-center p-0 md:p-6"
                role="dialog"
                aria-modal="true"
                aria-label="Filtrar equipos"
              >
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={BACKDROP_TRANSITION}
                  onClick={() => setIsOpen(false)}
                  className="fixed inset-0 bg-[#0B1013]/80"
                />

                <motion.div
                  initial={{ y: '100%', opacity: 0.6 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: '100%', opacity: 0 }}
                  transition={SPRING_MODAL}
                  className="relative z-10 w-full md:max-w-lg max-h-[88vh] overflow-y-auto custom-scrollbar rounded-t-[32px] md:rounded-[28px] bg-[#FFFFFF] dark:bg-[#0B1013] border-t-[1.5px] md:border-[1.5px] border-[#0B8B91]/40 dark:border-[#5CE1E6]/55 p-5 sm:p-6 pb-safe flex flex-col gap-5 text-[#0B1013] dark:text-[#F8FAFC]"
                >
                  {/* Handle móvil */}
                  <div className="w-12 h-1.5 rounded-full bg-[#0B1013]/15 dark:bg-white/20 mx-auto md:hidden shrink-0" />

                  <div className="flex items-center justify-between gap-4">
                    <h2 className="font-heading font-black text-xl uppercase tracking-tight">
                      Filtrar equipos
                    </h2>
                    <div className="flex items-center gap-3">
                      {activeFilters.length > 0 && (
                        <button
                          type="button"
                          onClick={clearAllFilters}
                          className="text-xs font-bold text-[#DB162F] hover:underline cursor-pointer"
                        >
                          Limpiar todo
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setIsOpen(false)}
                        aria-label="Cerrar filtros"
                        className="w-9 h-9 rounded-[12px] bg-[#E8F3F6] dark:bg-[#141E24] border border-[#0B1013]/15 dark:border-white/15 flex items-center justify-center text-[#0B1013] dark:text-[#F8FAFC] hover:border-[#0B8B91] dark:hover:border-[#5CE1E6] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Marca */}
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#475569] dark:text-[#94A3B8]">
                      Marca
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {brands.map((brand) => {
                        const active = selectedBrand === brand;
                        return (
                          <button
                            key={brand}
                            type="button"
                            onClick={() => setSelectedBrand(brand)}
                            className={`px-3.5 py-2 rounded-[12px] text-xs font-heading transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#5CE1E6] text-[#0B1013] font-black'
                                : 'bg-[#E8F3F6] dark:bg-[#141E24] text-[#0B1013] dark:text-[#F8FAFC] font-bold border border-[#0B1013]/15 dark:border-white/15 hover:border-[#0B8B91] dark:hover:border-[#5CE1E6]/60'
                            }`}
                          >
                            {brand}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* CPU & RAM */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <label className="block text-[11px] font-bold uppercase tracking-[0.14em] text-[#475569] dark:text-[#94A3B8]">
                        Procesador
                      </label>
                      <select
                        value={selectedCpu}
                        onChange={(e) => setSelectedCpu(e.target.value)}
                        className="w-full h-11 px-3.5 rounded-[14px] bg-[#E8F3F6] dark:bg-[#141E24] text-[#0B1013] dark:text-[#F8FAFC] text-xs font-bold border-[1.5px] border-[#0B8B91]/45 dark:border-[#5CE1E6]/50 focus:outline-none focus:border-[#0B8B91] dark:focus:border-[#5CE1E6] cursor-pointer"
                      >
                        {cpuOptions.map((c) => (
                          <option key={c} value={c} className="bg-[#FFFFFF] text-[#0B1013] dark:bg-[#0B1013] dark:text-[#F8FAFC]">
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-2">
                      <label className="block text-[11px] font-bold uppercase tracking-[0.14em] text-[#475569] dark:text-[#94A3B8]">
                        Memoria RAM
                      </label>
                      <select
                        value={selectedRam}
                        onChange={(e) => setSelectedRam(e.target.value)}
                        className="w-full h-11 px-3.5 rounded-[14px] bg-[#E8F3F6] dark:bg-[#141E24] text-[#0B1013] dark:text-[#F8FAFC] text-xs font-bold border border-[#0B1013]/15 dark:border-white/20 focus:outline-none focus:border-[#0B8B91] dark:focus:border-[#5CE1E6] cursor-pointer"
                      >
                        {ramOptions.map((r) => (
                          <option key={r} value={r} className="bg-[#FFFFFF] text-[#0B1013] dark:bg-[#0B1013] dark:text-[#F8FAFC]">
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Almacenamiento SSD */}
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#475569] dark:text-[#94A3B8]">
                      Almacenamiento SSD
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {storageOptions.map((st) => {
                        const active = selectedStorage === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setSelectedStorage(st)}
                            className={`px-3.5 py-2 rounded-[12px] text-xs font-heading transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#5CE1E6] text-[#0B1013] font-black'
                                : 'bg-[#E8F3F6] dark:bg-[#141E24] text-[#0B1013] dark:text-[#F8FAFC] font-bold border border-[#0B1013]/15 dark:border-white/15 hover:border-[#0B8B91] dark:hover:border-[#5CE1E6]/60'
                            }`}
                          >
                            {st}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Precio Máximo */}
                  <div className="rounded-[18px] bg-[#E8F3F6] dark:bg-[#141E24] border border-[#0B1013]/15 dark:border-white/15 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#475569] dark:text-[#94A3B8]">
                        Precio máximo
                      </span>
                      <span className="font-heading font-black text-base text-[#0B8B91] dark:text-[#5CE1E6]">
                        ${maxPrice} USD
                      </span>
                    </div>
                    <input
                      type="range"
                      min="100"
                      max="2500"
                      step="50"
                      value={maxPrice}
                      onChange={(e) => setMaxPrice(Number(e.target.value))}
                      className="w-full accent-[#0B8B91] dark:accent-[#5CE1E6] cursor-pointer"
                    />
                    <div className="flex justify-between text-[10px] font-semibold text-[#475569] dark:text-[#94A3B8]">
                      <span>$100</span>
                      <span>$1,300</span>
                      <span>$2,500</span>
                    </div>
                  </div>

                  {/* Disponibilidad */}
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#475569] dark:text-[#94A3B8]">
                      Disponibilidad
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {availabilityOptions.map((av) => {
                        const active = selectedAvailability === av;
                        return (
                          <button
                            key={av}
                            type="button"
                            onClick={() => setSelectedAvailability(av)}
                            className={`px-3 py-2.5 rounded-[12px] text-[11px] font-heading transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#0B1013] text-[#5CE1E6] dark:bg-[#E8F3F6] dark:text-[#0B1013] font-black'
                                : 'bg-[#E8F3F6] dark:bg-[#141E24] text-[#0B1013] dark:text-[#F8FAFC] font-bold border border-[#0B1013]/15 dark:border-white/15 hover:border-[#0B8B91] dark:hover:border-[#5CE1E6]/60'
                            }`}
                          >
                            {av === 'Disponible' ? 'Disponible hoy' : av}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* CTA Aplicar */}
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="w-full min-h-[50px] py-3.5 px-5 shrink-0 rounded-[16px] bg-[#5CE1E6] hover:bg-[#49d3d8] text-[#0B1013] font-heading font-black text-xs sm:text-sm uppercase tracking-wide flex items-center justify-center gap-2 transition-colors cursor-pointer mt-1"
                  >
                    <span>
                      VER {resultCount} {resultCount === 1 ? 'EQUIPO DISPONIBLE' : 'EQUIPOS DISPONIBLES'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
