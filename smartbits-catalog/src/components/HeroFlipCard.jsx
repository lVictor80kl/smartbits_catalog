import { useEffect, useState, useRef } from 'react';
import { motion } from 'framer-motion';

function prefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Tarjeta Bento con animación 3D Flip:
 * - Volteo automático cada 5 segundos (con desfase inicial opcional).
 * - Volteo manual al tocar/hacer click (móvil y desktop) o al hacer hover con mouse.
 * - Pausa el temporizador automático mientras el puntero está encima.
 */
export default function HeroFlipCard({
  front,
  back,
  frontClassName = '',
  backClassName = '',
  entryDelay = 0,
  initialFlipDelay = 5000,
  intervalMs = 5000,
  ariaLabel = 'Tarjeta informativa',
}) {
  const [isFlipped, setIsFlipped] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [tick, setTick] = useState(0);
  const firstRunRef = useRef(true);

  useEffect(() => {
    if (isHovered || prefersReducedMotion()) return undefined;

    const delay = firstRunRef.current ? initialFlipDelay : intervalMs;
    const timer = window.setTimeout(() => {
      firstRunRef.current = false;
      setIsFlipped((prev) => !prev);
      setTick((t) => t + 1);
    }, delay);

    return () => window.clearTimeout(timer);
  }, [isHovered, tick, initialFlipDelay, intervalMs]);

  const handleToggle = () => {
    firstRunRef.current = false;
    setIsFlipped((prev) => !prev);
    setTick((t) => t + 1);
  };

  const handlePointerEnter = (e) => {
    if (e.pointerType !== 'mouse') return;
    setIsHovered(true);
    setIsFlipped(true);
  };

  const handlePointerLeave = (e) => {
    if (e.pointerType !== 'mouse') return;
    setIsHovered(false);
    setIsFlipped(false);
    firstRunRef.current = false;
    setTick((t) => t + 1);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleToggle();
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.38, delay: entryDelay, ease: 'easeOut' }}
      style={{ perspective: 1100 }}
      className="h-full"
    >
      <div
        role="button"
        tabIndex={0}
        aria-label={ariaLabel}
        aria-pressed={isFlipped}
        onClick={handleToggle}
        onKeyDown={handleKeyDown}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        className="w-full h-full cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5CE1E6] rounded-[24px]"
      >
        <motion.div
          animate={{ rotateY: isFlipped ? 180 : 0 }}
          transition={{ type: 'spring', stiffness: 280, damping: 30, mass: 0.9 }}
          style={{
            transformStyle: 'preserve-3d',
            willChange: 'transform',
          }}
          className="relative grid w-full h-full"
        >
          {/* Cara frontal */}
          <div
            style={{
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
              transform: 'rotateY(0deg) translateZ(1px)',
            }}
            className={`col-start-1 row-start-1 rounded-[24px] p-5 sm:p-6 flex flex-col justify-center ${frontClassName}`}
          >
            {front}
          </div>

          {/* Cara trasera */}
          <div
            style={{
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
              transform: 'rotateY(180deg) translateZ(1px)',
            }}
            className={`col-start-1 row-start-1 rounded-[24px] overflow-hidden flex flex-col ${backClassName}`}
          >
            {back}
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}
