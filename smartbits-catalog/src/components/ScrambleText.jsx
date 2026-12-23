import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';

const DEFAULT_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#/_';

function prefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function randomGlyph(glyphs) {
  return glyphs[Math.floor(Math.random() * glyphs.length)];
}

function scrambleToken(token, glyphs) {
  let next = '';
  for (let i = 0; i < token.length; i += 1) {
    next += randomGlyph(glyphs);
  }
  return next;
}

function waitForFonts(maxWaitMs = 400) {
  if (typeof document === 'undefined' || !document.fonts?.ready) {
    return Promise.resolve();
  }
  return Promise.race([
    document.fonts.ready,
    new Promise((resolve) => {
      window.setTimeout(resolve, maxWaitMs);
    }),
  ]);
}

/**
 * Animación de texto Scramble técnica para titulares principales.
 * Mantiene el layout estable reservando el ancho de cada palabra con una copia
 * invisible, y anima la capa superpuesta sin re-renders por frame.
 */
export default function ScrambleText({
  text,
  duration = 650,
  delay = 0,
  chars = DEFAULT_CHARS,
  className = '',
}) {
  const reducedMotion = prefersReducedMotion();
  const wordRefs = useRef([]);

  const segments = useMemo(() => {
    if (!text) return [];
    const tokens = text.split(/(\s+)/).filter(Boolean);
    let offset = 0;
    return tokens.map((token, index) => {
      const isSpace = /^\s+$/.test(token);
      const segment = { token, index, offset, isSpace };
      offset += token.length;
      return segment;
    });
  }, [text]);

  useLayoutEffect(() => {
    if (reducedMotion) return;
    const glyphs = chars || DEFAULT_CHARS;
    segments.forEach((segment) => {
      if (segment.isSpace) return;
      const node = wordRefs.current[segment.index];
      if (node) node.textContent = scrambleToken(segment.token, glyphs);
    });
  }, [segments, chars, reducedMotion]);

  useEffect(() => {
    if (reducedMotion || !text) {
      return undefined;
    }

    const glyphs = chars || DEFAULT_CHARS;
    const totalLength = text.length;
    let cancelled = false;
    let rafId = null;
    let timeoutId = null;
    let startTime = null;

    const paint = (revealedCount) => {
      segments.forEach((segment) => {
        if (segment.isSpace) return;
        const node = wordRefs.current[segment.index];
        if (!node) return;

        let next = '';
        for (let i = 0; i < segment.token.length; i += 1) {
          const globalIndex = segment.offset + i;
          next += globalIndex < revealedCount ? segment.token[i] : randomGlyph(glyphs);
        }
        node.textContent = next;
      });
    };

    const run = (timestamp) => {
      if (startTime === null) startTime = timestamp;
      const elapsed = timestamp - startTime;
      const progress = Math.min(elapsed / Math.max(duration, 1), 1);

      if (progress >= 1) {
        paint(totalLength);
        return;
      }

      paint(Math.floor(progress * totalLength));
      rafId = window.requestAnimationFrame(run);
    };

    waitForFonts().then(() => {
      if (cancelled) return;
      timeoutId = window.setTimeout(() => {
        rafId = window.requestAnimationFrame(run);
      }, delay);
    });

    return () => {
      cancelled = true;
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [text, duration, delay, chars, segments, reducedMotion]);

  if (reducedMotion) {
    return <span className={className}>{text}</span>;
  }

  return (
    <span className={className} aria-label={text}>
      {segments.map((segment) =>
        segment.isSpace ? (
          <span key={segment.index} aria-hidden="true" className="whitespace-pre">
            {segment.token}
          </span>
        ) : (
          <span
            key={segment.index}
            aria-hidden="true"
            className="relative inline-block overflow-hidden"
          >
            <span className="invisible whitespace-pre">{segment.token}</span>
            <span
              ref={(node) => {
                if (node) wordRefs.current[segment.index] = node;
              }}
              className="absolute inset-0 whitespace-pre"
            />
          </span>
        )
      )}
    </span>
  );
}
