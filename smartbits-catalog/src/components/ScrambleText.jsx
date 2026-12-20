import { useEffect, useState } from 'react';

const DEFAULT_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#/_';

function prefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Animación de texto Scramble técnica para titulares principales.
 * Se resuelve carácter por carácter usando requestAnimationFrame.
 */
export default function ScrambleText({
  text,
  duration = 650,
  delay = 0,
  chars = DEFAULT_CHARS,
  className = '',
}) {
  const [display, setDisplay] = useState(() => (prefersReducedMotion() ? text : text));

  useEffect(() => {
    if (prefersReducedMotion() || !text) {
      return undefined;
    }

    let rafId = null;
    let timeoutId = null;
    let startTime = null;

    const run = (timestamp) => {
      if (startTime === null) startTime = timestamp;
      const elapsed = timestamp - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const revealedCount = Math.floor(progress * text.length);

      let next = '';
      for (let i = 0; i < text.length; i += 1) {
        const ch = text[i];
        if (ch === ' ' || i < revealedCount) {
          next += ch;
        } else {
          // Ligero jitter determinístico por frame para aspecto técnico fluido
          const idx = Math.floor(Math.random() * chars.length);
          next += chars[idx];
        }
      }

      setDisplay(next);

      if (progress < 1) {
        rafId = window.requestAnimationFrame(run);
      } else {
        setDisplay(text);
      }
    };

    timeoutId = window.setTimeout(() => {
      rafId = window.requestAnimationFrame(run);
    }, delay);

    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [text, duration, delay, chars]);

  return (
    <span className={className} aria-label={text}>
      <span aria-hidden="true">{display}</span>
    </span>
  );
}
