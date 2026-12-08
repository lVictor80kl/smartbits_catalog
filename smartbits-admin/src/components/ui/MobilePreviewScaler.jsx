import { useEffect, useRef, useState } from 'react';

/**
 * Escala proporcionalmente documentos imprimibles (ej. notas de entrega ~800px)
 * para que quepan sin scroll horizontal en pantallas móviles, manteniendo
 * intacto el DOM interno para react-to-print / html2pdf.js.
 */
export default function MobilePreviewScaler({
  children,
  paperWidth = 816,
  className = '',
}) {
  const outerRef = useRef(null);
  const innerRef = useRef(null);
  const [scale, setScale] = useState(1);
  const [scaledHeight, setScaledHeight] = useState(null);

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const recalculate = () => {
      const available = outer.clientWidth;
      if (!available) return;
      const nextScale = available < paperWidth ? Math.max(0.3, available / paperWidth) : 1;
      setScale(nextScale);
      const naturalHeight = inner.scrollHeight;
      setScaledHeight(nextScale < 1 ? Math.ceil(naturalHeight * nextScale) : null);
    };

    recalculate();

    const ro = new ResizeObserver(recalculate);
    ro.observe(outer);
    ro.observe(inner);

    return () => ro.disconnect();
  }, [paperWidth]);

  const isScaled = scale < 1;

  return (
    <div
      ref={outerRef}
      className={`w-full overflow-hidden print:overflow-visible ${className}`}
      style={isScaled && scaledHeight ? { height: `${scaledHeight}px` } : undefined}
    >
      <div
        ref={innerRef}
        className="print:!transform-none print:!w-auto"
        style={
          isScaled
            ? {
                width: `${paperWidth}px`,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
              }
            : undefined
        }
      >
        {children}
      </div>
    </div>
  );
}
