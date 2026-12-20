import { motion } from 'framer-motion';
import { Check, Plus } from 'lucide-react';
import { getCloudinaryUrl } from '../utils/imageOptimizer.js';
import { SPRING_FILTER, CARD_HOVER } from '../utils/motion';

export default function ComponentCard({
  component,
  onClick,
  isComparing = false,
  onToggleCompare,
  compareDisabled = false,
}) {
  const isAvailable = (component.disponibilidad || '').toLowerCase() === 'disponible';
  const rawImage =
    component.imagenes && component.imagenes.length > 0
      ? component.imagenes[0]
      : component.imagen;
  const image =
    rawImage && rawImage !== '/default-laptop.png' ? rawImage : '/default-component.png';

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={SPRING_FILTER}
      whileHover={CARD_HOVER}
      onClick={onClick}
      className={`group flex flex-col h-full rounded-[28px] p-3.5 sm:p-4 cursor-pointer bg-[var(--sb-surface)] transition-colors ${
        isComparing
          ? 'border-[1.5px] border-[#5CE1E6]'
          : 'border-[1.5px] border-[var(--sb-border-subtle)] hover:border-[#5CE1E6]'
      }`}
    >
      {/* Escenario de foto #E8F3F6 */}
      <div className="relative aspect-[4/3] w-full rounded-[20px] bg-[#E8F3F6] p-4 mb-3.5 overflow-hidden flex items-center justify-center">
        <div className="absolute top-3 left-3 right-3 z-10 flex items-start justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            <span className="px-2.5 py-1 rounded-[10px] bg-[#0B1013] text-[#5CE1E6] font-heading font-black text-[9.5px] uppercase tracking-wider">
              {component.tipo || 'Componente'}
            </span>
            <span
              className={`px-2.5 py-1 rounded-[10px] font-heading font-black text-[9.5px] uppercase tracking-wider ${
                isAvailable
                  ? 'bg-[#FFFFFF] text-[#0B1013] border border-[#0B1013]/15'
                  : 'bg-[#DB162F] text-[#F8FAFC]'
              }`}
            >
              {component.disponibilidad || 'Disponible'}
            </span>
          </div>

          {onToggleCompare && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleCompare();
              }}
              disabled={compareDisabled && !isComparing}
              aria-label={isComparing ? 'Quitar de la comparación' : 'Añadir a la comparación'}
              className={`h-7 px-2 rounded-[10px] font-heading font-black text-[9.5px] flex items-center gap-1 cursor-pointer disabled:opacity-40 transition-colors ${
                isComparing
                  ? 'bg-[#0B1013] text-[#5CE1E6]'
                  : 'bg-[#FFFFFF] text-[#0B1013] border border-[#0B1013]/20 hover:bg-[#5CE1E6]'
              }`}
            >
              {isComparing ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
            </button>
          )}
        </div>

        <img
          src={getCloudinaryUrl(image, 'card') || '/default-component.png'}
          alt={component.nombre}
          loading="lazy"
          decoding="async"
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = '/default-component.png';
          }}
          className="w-full h-full object-contain pt-6 transition-transform duration-300 ease-out group-hover:scale-105"
        />
      </div>

      {/* Info */}
      <div className="flex flex-col flex-1 px-1">
        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#0B8B91] dark:text-[#5CE1E6] mb-1">
          {component.marca || component.tipo}
        </p>
        <h3 className="font-heading font-black text-base sm:text-[17px] text-[var(--sb-text)] leading-tight line-clamp-2 mb-3">
          {component.nombre}
        </h3>

        {component.capacidad && (
          <p className="text-xs font-semibold text-[var(--sb-text-muted)] mb-4">
            Capacidad: <span className="text-[var(--sb-text)] font-bold">{component.capacidad}</span>
          </p>
        )}

        <div className="mt-auto rounded-[16px] bg-[#5CE1E6] text-[#0B1013] px-4 py-2.5 flex items-center justify-between gap-2">
          <span className="font-heading font-black text-xl tracking-tight">
            ${component.precio}
            <span className="text-[10px] font-bold ml-1 opacity-75">USD</span>
          </span>
          <span className="font-heading font-black text-[11px] uppercase tracking-wider">
            VER MAS
          </span>
        </div>
      </div>
    </motion.article>
  );
}
