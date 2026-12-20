import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, GitCompareArrows, Crown, Gauge } from 'lucide-react';
import { getCloudinaryUrl } from '../utils/imageOptimizer.js';
import { percentDiff, formatPercent } from '../utils/compare.js';
import { SPRING_MODAL, BACKDROP_TRANSITION } from '../utils/motion';

function diffBadgeClass(diff) {
  if (diff > 0) return 'bg-[#5CE1E6] text-[#0B1013]';
  if (diff < 0) return 'bg-[#DB162F] text-[#F8FAFC]';
  return 'bg-white/10 text-[#94A3B8]';
}

export default function CompareModal({
  items,
  fields,
  getImage,
  bench,
  title = 'Comparar equipos',
  onClose,
  onRemove,
}) {
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  if (!items || items.length < 2 || typeof document === 'undefined') return null;

  const base = items[0];

  const benchScores = bench
    ? items.map((item) => {
        const value = bench.get(item);
        return typeof value === 'number' ? value : null;
      })
    : [];
  const validScores = benchScores.filter((s) => typeof s === 'number');
  const maxScore = validScores.length ? Math.max(...validScores) : null;
  const topCount = maxScore !== null ? validScores.filter((s) => s === maxScore).length : 0;
  const hasData = validScores.length > 0;

  const isWinner = (score) => maxScore !== null && score === maxScore && topCount === 1;
  const isTie = (score) => maxScore !== null && score === maxScore && topCount > 1;

  const computeField = (field, item, idx) => {
    const raw = field.get(item);
    const display = raw === null || raw === undefined || raw === '' ? '—' : raw;

    let diff = null;
    let benchValue = null;

    if (field.isCpu) {
      benchValue = field.benchParse ? field.benchParse(item) : null;
      if (typeof benchValue === 'number' && maxScore !== null) {
        diff = benchValue === maxScore ? 0 : percentDiff(maxScore, benchValue);
      }
    } else if (idx > 0 && field.parse) {
      diff = percentDiff(field.parse(base), field.parse(item));
    }

    const cpuWinner = field.isCpu && typeof benchValue === 'number' && benchValue === maxScore && topCount === 1;
    const cpuTie = field.isCpu && typeof benchValue === 'number' && benchValue === maxScore && topCount > 1;

    return { display, diff, benchValue, cpuWinner, cpuTie, isCpu: Boolean(field.isCpu) };
  };

  const subtitle = bench
    ? hasData
      ? 'Ganador por benchmark CPU • Diferencial % vs el primero'
      : 'Sin datos de benchmark para estos procesadores'
    : `Diferencial % respecto a ${base.modelo || base.nombre}`;

  return createPortal(
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center p-0 sm:p-4 md:p-6"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={BACKDROP_TRANSITION}
          onClick={onClose}
          className="fixed inset-0 bg-[#0B1013]/85"
        />

        <motion.div
          initial={{ opacity: 0, y: 28, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.98 }}
          transition={SPRING_MODAL}
          className="relative z-10 w-full max-w-6xl h-[100dvh] sm:h-auto sm:max-h-[90vh] flex flex-col bg-[#0B1013] text-[#F8FAFC] sm:rounded-[28px] border-0 sm:border-[1.5px] border-[#5CE1E6]/65 overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-4 px-5 sm:px-7 py-4 border-b border-white/10 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-[12px] bg-[#5CE1E6] text-[#0B1013] flex items-center justify-center shrink-0">
                <GitCompareArrows className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-heading font-black text-base sm:text-lg uppercase tracking-tight truncate">
                  {title} ({items.length})
                </h2>
                <p className="text-[11px] font-semibold text-[#94A3B8] truncate">{subtitle}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar comparador"
              className="w-9 h-9 rounded-[12px] bg-[#141E24] border border-white/15 hover:border-[#5CE1E6] flex items-center justify-center text-[#F8FAFC] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Contenido */}
          <div className="overflow-y-auto custom-scrollbar flex-1 p-4 sm:p-6 space-y-5">
            {/* Banner ganador */}
            {bench && hasData && (
              <div className="rounded-[16px] bg-[#5CE1E6] text-[#0B1013] px-4 py-2.5 flex items-center gap-2 text-xs font-heading font-black">
                <Crown className="w-4 h-4 shrink-0" />
                <span>Ganador por Benchmark CPU • Resto de características comparadas contra el primero</span>
              </div>
            )}

            {/* Tarjetas superiores de los equipos */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              {items.map((item, idx) => {
                const score = benchScores[idx];
                const winner = bench && isWinner(score);
                const tie = bench && isTie(score);
                const isBase = idx === 0;
                const priceValue =
                  item.en_oferta && item.precio_oferta ? item.precio_oferta : item.precio;

                return (
                  <div
                    key={item.id}
                    className={`relative rounded-[20px] p-3.5 flex flex-col gap-2.5 ${
                      winner
                        ? 'bg-[#0B1013] border-[1.5px] border-[#5CE1E6] text-[#F8FAFC]'
                        : isBase
                        ? 'bg-[#E8F3F6] text-[#0B1013]'
                        : 'bg-[#141E24] border border-white/15 text-[#F8FAFC]'
                    }`}
                  >
                    {onRemove && (
                      <button
                        type="button"
                        onClick={() => onRemove(item.id)}
                        aria-label={`Quitar ${item.modelo || item.nombre}`}
                        className={`absolute top-2.5 right-2.5 w-6 h-6 rounded-[8px] flex items-center justify-center transition-colors cursor-pointer ${
                          isBase && !winner
                            ? 'bg-[#0B1013]/10 text-[#0B1013] hover:bg-[#DB162F] hover:text-white'
                            : 'bg-white/10 text-[#F8FAFC] hover:bg-[#DB162F]'
                        }`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <div className="flex items-center gap-1.5 pr-6">
                      {winner ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] bg-[#5CE1E6] text-[#0B1013] font-heading font-black text-[9px] uppercase">
                          <Crown className="w-3 h-3" /> Ganador
                        </span>
                      ) : tie ? (
                        <span className="px-2 py-0.5 rounded-[8px] bg-[#5CE1E6]/20 text-[#5CE1E6] font-heading font-black text-[9px] uppercase">
                          Empate
                        </span>
                      ) : isBase ? (
                        <span className="px-2 py-0.5 rounded-[8px] bg-[#0B1013] text-[#F8FAFC] font-heading font-black text-[9px] uppercase">
                          Base
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-[8px] bg-white/10 text-[#94A3B8] font-heading font-black text-[9px] uppercase">
                          Equipo {idx + 1}
                        </span>
                      )}
                    </div>

                    <div className="h-20 rounded-[14px] bg-[#E8F3F6] p-1.5 flex items-center justify-center">
                      <img
                        src={getCloudinaryUrl(getImage(item), 'card') || '/default-laptop.png'}
                        alt={item.modelo || item.nombre}
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = '/default-laptop.png';
                        }}
                        className="w-full h-full object-contain"
                      />
                    </div>

                    <div>
                      <p className="font-heading font-black text-xs sm:text-sm leading-tight line-clamp-2">
                        {item.modelo || item.nombre}
                      </p>
                      <p
                        className={`font-heading font-black text-base mt-1 ${
                          item.en_oferta
                            ? 'text-[#DB162F]'
                            : isBase && !winner
                            ? 'text-[#0B8B91]'
                            : 'text-[#5CE1E6]'
                        }`}
                      >
                        ${priceValue} USD
                      </p>
                      {bench && typeof score === 'number' && (
                        <p
                          className={`text-[10px] font-bold flex items-center gap-1 mt-0.5 ${
                            isBase && !winner ? 'text-[#334155]' : 'text-[#94A3B8]'
                          }`}
                        >
                          <Gauge className="w-3 h-3" />
                          {score.toLocaleString()} pts
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Filas comparativas */}
            <div className="space-y-2.5">
              {fields.map((field) => {
                const isCpuRow = Boolean(field.isCpu);
                return (
                  <div
                    key={field.label}
                    className={`rounded-[16px] p-3.5 sm:p-4 ${
                      isCpuRow
                        ? 'bg-[#141E24] border border-[#5CE1E6]/55'
                        : 'bg-[#121A20] border border-white/10'
                    }`}
                  >
                    <p
                      className={`text-[10px] font-bold uppercase tracking-[0.14em] mb-2.5 ${
                        isCpuRow ? 'text-[#5CE1E6]' : 'text-[#94A3B8]'
                      }`}
                    >
                      {field.label}
                      {isCpuRow && ' (Benchmark)'}
                    </p>

                    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                      {items.map((item, idx) => {
                        const cell = computeField(field, item, idx);
                        return (
                          <div key={item.id} className="min-w-0">
                            <p
                              className={`text-xs font-bold leading-snug break-words ${
                                cell.cpuWinner ? 'text-[#5CE1E6]' : 'text-[#F8FAFC]'
                              }`}
                            >
                              {cell.display}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              {cell.cpuWinner && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[6px] bg-[#5CE1E6] text-[#0B1013] font-heading font-black text-[9px]">
                                  <Crown className="w-2.5 h-2.5" /> TOP
                                </span>
                              )}
                              {cell.diff !== null && cell.diff !== 0 && (
                                <span
                                  className={`px-1.5 py-0.5 rounded-[6px] font-heading font-black text-[9px] ${diffBadgeClass(
                                    cell.diff
                                  )}`}
                                >
                                  {formatPercent(cell.diff)}
                                </span>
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
          </div>
        </motion.div>
      </div>
    </AnimatePresence>,
    document.body
  );
}
