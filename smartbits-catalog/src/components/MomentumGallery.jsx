import { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getCloudinaryUrl } from '../utils/imageOptimizer.js';
import { SPRING_SLIDER } from '../utils/motion';

/**
 * Galería con Momentum Slider (Framer Motion):
 * - Drag horizontal con resistencia rubber-band y snap elástico por velocidad.
 * - Previene que un arrastre dispare el onClick del contenedor padre.
 */
export default function MomentumGallery({
  images = [],
  alt = 'Smartbits',
  fallback = '/default-laptop.png',
  activeIndex,
  onChangeIndex,
  onImageClick,
  variant = 'card', // 'card' | 'modal'
  imageClassName = '',
  showArrowsOnHover = true,
  showCounter = false,
  showDots = true,
  cloudinarySize = 'card',
  fit = 'contain', // 'contain' | 'cover'
}) {
  const [internalIndex, setInternalIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const didDragRef = useRef(false);

  const validImages = images.length > 0 ? images : [fallback];
  const isControlled = typeof activeIndex === 'number' && typeof onChangeIndex === 'function';
  const current = isControlled ? activeIndex : internalIndex;
  const safeIndex = Math.min(Math.max(current, 0), validImages.length - 1);
  const hasMultiple = validImages.length > 1;

  const setIdx = (nextIdx, dir) => {
    const wrapped = (nextIdx + validImages.length) % validImages.length;
    setDirection(dir);
    if (isControlled) {
      onChangeIndex(wrapped);
    } else {
      setInternalIndex(wrapped);
    }
  };

  const handlePrev = (e) => {
    e?.stopPropagation();
    if (!hasMultiple) return;
    setIdx(safeIndex - 1, -1);
  };

  const handleNext = (e) => {
    e?.stopPropagation();
    if (!hasMultiple) return;
    setIdx(safeIndex + 1, 1);
  };

  const handleDragStart = () => {
    didDragRef.current = false;
  };

  const handleDrag = (_, info) => {
    if (Math.abs(info.offset.x) > 8) {
      didDragRef.current = true;
    }
  };

  const handleDragEnd = (_, info) => {
    if (!hasMultiple) return;
    const swipePower = Math.abs(info.offset.x) * 1.2 + Math.abs(info.velocity.x) * 0.25;
    if (swipePower > 110) {
      if (info.offset.x < 0 || info.velocity.x < -350) {
        setIdx(safeIndex + 1, 1);
      } else if (info.offset.x > 0 || info.velocity.x > 350) {
        setIdx(safeIndex - 1, -1);
      }
    }
    window.setTimeout(() => {
      didDragRef.current = false;
    }, 60);
  };

  const handleClick = (e) => {
    if (didDragRef.current) {
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    if (onImageClick) {
      e.stopPropagation();
      onImageClick(safeIndex);
    }
  };

  const src = getCloudinaryUrl(validImages[safeIndex], cloudinarySize) || fallback;

  const variants = {
    enter: (dir) => ({
      x: dir > 0 ? 48 : -48,
      opacity: 0,
      scale: 0.98,
    }),
    center: {
      x: 0,
      opacity: 1,
      scale: 1,
    },
    exit: (dir) => ({
      x: dir > 0 ? -48 : 48,
      opacity: 0,
      scale: 0.98,
    }),
  };

  return (
    <div className="relative w-full h-full select-none overflow-hidden flex items-center justify-center">
      <AnimatePresence initial={false} custom={direction} mode="popLayout">
        <motion.div
          key={`${safeIndex}-${src}`}
          custom={direction}
          variants={variants}
          initial="enter"
          animate="center"
          exit="exit"
          transition={SPRING_SLIDER}
          drag={hasMultiple ? 'x' : false}
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.28}
          onDragStart={handleDragStart}
          onDrag={handleDrag}
          onDragEnd={handleDragEnd}
          onClick={handleClick}
          className={`w-full h-full flex items-center justify-center ${
            hasMultiple ? 'cursor-grab active:cursor-grabbing' : onImageClick ? 'cursor-zoom-in' : ''
          }`}
          style={{ touchAction: 'pan-y' }}
        >
          <img
            src={src}
            alt={alt}
            loading={variant === 'modal' ? 'eager' : 'lazy'}
            decoding="async"
            draggable={false}
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = fallback;
            }}
            className={`w-full h-full ${fit === 'cover' ? 'object-cover' : 'object-contain'} pointer-events-none transition-transform duration-300 ease-out ${imageClassName}`}
          />
        </motion.div>
      </AnimatePresence>

      {/* Flechas laterales */}
      {hasMultiple && (
        <>
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Imagen anterior"
            className={`absolute left-2.5 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-[#0B1013]/85 hover:bg-[#0B1013] text-[#F8FAFC] border border-white/15 flex items-center justify-center transition-all cursor-pointer ${
              showArrowsOnHover
                ? 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 sm:opacity-0'
                : 'opacity-100'
            }`}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleNext}
            aria-label="Imagen siguiente"
            className={`absolute right-2.5 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-[#0B1013]/85 hover:bg-[#0B1013] text-[#F8FAFC] border border-white/15 flex items-center justify-center transition-all cursor-pointer ${
              showArrowsOnHover
                ? 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 sm:opacity-0'
                : 'opacity-100'
            }`}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </>
      )}

      {/* Contador opcional */}
      {hasMultiple && showCounter && (
        <div className="absolute bottom-3 right-3 z-20 px-2.5 py-1 rounded-[10px] bg-[#0B1013]/90 text-[#F8FAFC] font-heading font-bold text-[10px] tracking-wider pointer-events-none">
          {safeIndex + 1} / {validImages.length}
        </div>
      )}

      {/* Dots de progreso */}
      {hasMultiple && showDots && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[#0B1013]/75">
          {validImages.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIdx(idx, idx >= safeIndex ? 1 : -1);
              }}
              aria-label={`Ver imagen ${idx + 1}`}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                idx === safeIndex
                  ? 'w-4 bg-[#5CE1E6]'
                  : 'w-1.5 bg-white/45 hover:bg-white/80'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
