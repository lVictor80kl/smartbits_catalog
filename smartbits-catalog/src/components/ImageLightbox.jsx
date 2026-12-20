import { useEffect, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ZoomIn, ZoomOut, ChevronLeft, ChevronRight } from 'lucide-react';
import { getCloudinaryUrl } from '../utils/imageOptimizer.js';
import { SPRING_SLIDER, BACKDROP_TRANSITION } from '../utils/motion';

const ZOOM_STEPS = [1, 1.5, 2.5];

/**
 * Lightbox / Zoom HD fullscreen con:
 * - Controles de zoom (- / 1×–2.5× / +) y doble click/tap para zoom rápido.
 * - Momentum Slider (drag="x" con inercia) en la imagen y en la tira de miniaturas.
 * - Gesto de swipe hacia abajo para cerrar en móvil cuando está a 1×.
 * - Navegación por teclado: ← → + - Esc.
 */
export default function ImageLightbox({
  isOpen,
  images = [],
  initialIndex = 0,
  title = 'Vista detallada',
  fallback = '/default-laptop.png',
  onClose,
  onIndexChange,
}) {
  const [index, setIndex] = useState(initialIndex);
  const [direction, setDirection] = useState(1);
  const [zoomIdx, setZoomIdx] = useState(0);
  const thumbsRef = useRef(null);
  const thumbViewportRef = useRef(null);

  const validImages = images.length > 0 ? images : [fallback];
  const hasMultiple = validImages.length > 1;
  const safeIndex = Math.min(Math.max(index, 0), validImages.length - 1);
  const zoom = ZOOM_STEPS[zoomIdx];

  const goTo = useCallback(
    (next, dir) => {
      const wrapped = (next + validImages.length) % validImages.length;
      setDirection(dir);
      setIndex(wrapped);
      setZoomIdx(0);
      onIndexChange?.(wrapped);
    },
    [validImages.length, onIndexChange]
  );

  const goPrev = useCallback(() => goTo(safeIndex - 1, -1), [goTo, safeIndex]);
  const goNext = useCallback(() => goTo(safeIndex + 1, 1), [goTo, safeIndex]);

  const zoomIn = useCallback(() => {
    setZoomIdx((prev) => Math.min(prev + 1, ZOOM_STEPS.length - 1));
  }, []);

  const zoomOut = useCallback(() => {
    setZoomIdx((prev) => Math.max(prev - 1, 0));
  }, []);

  const toggleZoom = () => {
    setZoomIdx((prev) => (prev === 0 ? 1 : 0));
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        if (zoomIdx > 0) setZoomIdx(0);
        else onClose?.();
      } else if (e.key === 'ArrowLeft' && hasMultiple) {
        goPrev();
      } else if (e.key === 'ArrowRight' && hasMultiple) {
        goNext();
      } else if (e.key === '+' || e.key === '=') {
        zoomIn();
      } else if (e.key === '-') {
        zoomOut();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, zoomIdx, hasMultiple, goPrev, goNext, zoomIn, zoomOut, onClose]);

  if (typeof document === 'undefined') return null;

  const src = getCloudinaryUrl(validImages[safeIndex], 'full') || validImages[safeIndex] || fallback;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={BACKDROP_TRANSITION}
          role="dialog"
          aria-modal="true"
          aria-label={`Galería ampliada: ${title}`}
          className="fixed inset-0 z-[10050] bg-[#0B1013]/96 flex flex-col justify-between p-4 sm:p-6 select-none"
          onClick={(e) => {
            if (e.target === e.currentTarget && zoom === 1) onClose?.();
          }}
        >
          {/* Barra superior */}
          <div className="flex items-center justify-between gap-2 z-20 max-w-[1360px] w-full mx-auto">
            <div className="px-3.5 py-2 rounded-[12px] bg-[#141E24] border border-white/15 flex items-center gap-2 min-w-0">
              <span className="font-heading font-black text-xs text-[#5CE1E6] shrink-0">
                {safeIndex + 1} / {validImages.length}
              </span>
              <span className="hidden sm:inline text-white/25">•</span>
              <span className="hidden sm:inline font-heading font-bold text-xs text-[#F8FAFC] uppercase truncate max-w-[260px]">
                {title}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Controles de zoom */}
              <div className="flex items-center rounded-[12px] bg-[#141E24] border border-[#5CE1E6]/45 p-1">
                <button
                  type="button"
                  onClick={zoomOut}
                  disabled={zoomIdx === 0}
                  aria-label="Alejar"
                  className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[#F8FAFC] hover:bg-white/10 disabled:opacity-35 cursor-pointer"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={toggleZoom}
                  className="px-2.5 font-heading font-black text-[11px] text-[#5CE1E6] cursor-pointer"
                  title="Alternar zoom"
                >
                  {zoom}×
                </button>
                <button
                  type="button"
                  onClick={zoomIn}
                  disabled={zoomIdx === ZOOM_STEPS.length - 1}
                  aria-label="Acercar"
                  className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[#F8FAFC] hover:bg-white/10 disabled:opacity-35 cursor-pointer"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => onClose?.()}
                aria-label="Cerrar vista ampliada"
                className="w-10 h-10 rounded-[12px] bg-[#141E24] border border-white/20 text-[#F8FAFC] hover:border-[#5CE1E6] hover:text-[#5CE1E6] flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Escenario central con Momentum Drag y Swipe Down para cerrar */}
          <div className="relative flex-1 flex items-center justify-center my-4 min-h-0 max-w-[1360px] w-full mx-auto">
            {hasMultiple && zoom === 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    goPrev();
                  }}
                  aria-label="Imagen anterior"
                  className="hidden sm:flex absolute left-0 md:left-2 top-1/2 -translate-y-1/2 z-20 w-12 h-12 rounded-full bg-[#141E24] hover:bg-[#5CE1E6] text-[#F8FAFC] hover:text-[#0B1013] border border-white/15 items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    goNext();
                  }}
                  aria-label="Imagen siguiente"
                  className="hidden sm:flex absolute right-0 md:right-2 top-1/2 -translate-y-1/2 z-20 w-12 h-12 rounded-full bg-[#141E24] hover:bg-[#5CE1E6] text-[#F8FAFC] hover:text-[#0B1013] border border-white/15 items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              </>
            )}

            <div className="relative w-full h-full max-w-4xl max-h-[68vh] rounded-[24px] bg-[#E8F3F6] overflow-hidden flex items-center justify-center">
              <AnimatePresence initial={false} custom={direction} mode="popLayout">
                <motion.div
                  key={`${safeIndex}-${src}`}
                  custom={direction}
                  initial={{ x: direction > 0 ? 70 : -70, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  exit={{ x: direction > 0 ? -70 : 70, opacity: 0 }}
                  transition={SPRING_SLIDER}
                  drag={zoom > 1 ? true : hasMultiple ? true : 'y'}
                  dragConstraints={zoom > 1 ? { left: -320, right: 320, top: -240, bottom: 240 } : { left: 0, right: 0, top: 0, bottom: 0 }}
                  dragElastic={zoom > 1 ? 0.15 : 0.3}
                  onDragEnd={(_, info) => {
                    if (zoom > 1) return;
                    if (info.offset.y > 120 || info.velocity.y > 550) {
                      onClose?.();
                      return;
                    }
                    if (!hasMultiple) return;
                    if (info.offset.x < -70 || info.velocity.x < -380) {
                      goNext();
                    } else if (info.offset.x > 70 || info.velocity.x > 380) {
                      goPrev();
                    }
                  }}
                  onDoubleClick={toggleZoom}
                  className={`w-full h-full flex items-center justify-center p-4 sm:p-8 ${
                    zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
                  }`}
                >
                  <motion.img
                    src={src}
                    alt={`${title} - imagen ${safeIndex + 1}`}
                    draggable={false}
                    animate={{ scale: zoom }}
                    transition={SPRING_SLIDER}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = fallback;
                    }}
                    className="max-w-full max-h-full object-contain pointer-events-none"
                  />
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {/* Tira de miniaturas con Momentum Slider + hint táctil */}
          <div className="flex flex-col items-center gap-3 z-20 max-w-[1360px] w-full mx-auto">
            {hasMultiple && (
              <div ref={thumbViewportRef} className="w-full max-w-xl overflow-hidden">
                <motion.div
                  ref={thumbsRef}
                  drag="x"
                  dragConstraints={thumbViewportRef}
                  dragElastic={0.2}
                  className="flex items-center justify-center gap-2.5 px-2 py-1 cursor-grab active:cursor-grabbing"
                >
                  {validImages.map((img, idx) => {
                    const active = idx === safeIndex;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => goTo(idx, idx >= safeIndex ? 1 : -1)}
                        aria-label={`Ir a foto ${idx + 1}`}
                        className={`shrink-0 w-16 h-12 sm:w-20 sm:h-14 rounded-[12px] p-1 transition-all cursor-pointer overflow-hidden ${
                          active
                            ? 'bg-[#E8F3F6] border-2 border-[#5CE1E6] scale-105'
                            : 'bg-[#141E24] border border-white/15 opacity-60 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={getCloudinaryUrl(img, 'thumb') || img || fallback}
                          alt=""
                          loading="lazy"
                          draggable={false}
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = fallback;
                          }}
                          className="w-full h-full object-contain"
                        />
                      </button>
                    );
                  })}
                </motion.div>
              </div>
            )}

            <div className="px-4 py-2 rounded-[14px] bg-[#5CE1E6] text-[#0B1013] font-heading font-black text-[10.5px] sm:text-xs tracking-wide text-center">
              <span className="sm:hidden">Doble toque para zoom • Desliza abajo para cerrar</span>
              <span className="hidden sm:inline">Doble clic para zoom • Teclas ← → navegar • Esc cerrar</span>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
