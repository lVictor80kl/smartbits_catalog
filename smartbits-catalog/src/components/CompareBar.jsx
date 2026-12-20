import { motion, AnimatePresence } from 'framer-motion';
import { X, ArrowRight, GitCompareArrows } from 'lucide-react';
import { getCloudinaryUrl } from '../utils/imageOptimizer.js';
import { SPRING_POP } from '../utils/motion';

export default function CompareBar({
  items = [],
  getImage,
  max = 5,
  canCompare,
  onCompare,
  onClear,
}) {
  const resolveImage = getImage || (() => '/default-laptop.png');

  return (
    <AnimatePresence>
      {items.length > 0 && (
        <motion.div
          initial={{ y: 100, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 100, opacity: 0 }}
          transition={SPRING_POP}
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-lg pb-safe"
        >
          <div className="rounded-[22px] bg-[#5CE1E6] text-[#0B1013] px-3.5 py-2.5 flex items-center justify-between gap-3 border-2 border-[#0B1013]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex items-center -space-x-2 shrink-0">
                {items.map((item) => (
                  <motion.div
                    layout
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.6, opacity: 0 }}
                    key={item.id}
                    className="w-8 h-8 rounded-[10px] bg-[#E8F3F6] border-2 border-[#0B1013] overflow-hidden p-0.5"
                    title={item.modelo || item.nombre}
                  >
                    <img
                      src={getCloudinaryUrl(resolveImage(item), 'thumb') || '/default-laptop.png'}
                      alt={item.modelo || item.nombre}
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = '/default-laptop.png';
                      }}
                      className="w-full h-full object-contain"
                    />
                  </motion.div>
                ))}
              </div>
              <div className="min-w-0">
                <p className="font-heading font-black text-xs uppercase leading-none truncate">
                  {items.length} / {max} {items.length === 1 ? 'equipo' : 'equipos'}
                </p>
                <p className="text-[10px] font-semibold text-[#0F172A] truncate mt-0.5">
                  {canCompare ? 'Listos para comparar' : 'Elige al menos 2'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onClear}
                aria-label="Limpiar comparación"
                title="Limpiar"
                className="w-8 h-8 rounded-[10px] bg-[#0B1013]/10 hover:bg-[#0B1013]/20 text-[#0B1013] flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onCompare}
                disabled={!canCompare}
                className="h-9 px-3.5 rounded-[12px] bg-[#0B1013] hover:bg-[#141E24] text-[#5CE1E6] disabled:opacity-45 disabled:cursor-not-allowed font-heading font-black text-[11px] uppercase tracking-wide flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <GitCompareArrows className="w-3.5 h-3.5" />
                <span>Comparar</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
