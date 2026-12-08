import { useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

const SIZE_CLASSES = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-3xl',
  '2xl': 'sm:max-w-4xl',
  '3xl': 'sm:max-w-5xl',
};

/**
 * Contenedor universal para modales:
 * - En móvil (<640px): Bottom Sheet o Full-Screen Sheet con header y footer fijos.
 * - En escritorio (>=640px): Modal centrado clásico.
 * Renderiza en document.body vía portal para nunca quedar recortado por overflow.
 */
export default function ResponsiveSheet({
  open,
  onClose,
  title,
  subtitle,
  icon: Icon,
  size = 'lg',
  mobileMode = 'sheet',
  footer = null,
  children,
  disableBackdropClose = false,
  zIndexClass = 'z-50',
  bodyClassName = 'p-4 sm:p-6',
}) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;

    const prevCount = Number(document.body.dataset.sheetCount || 0);
    document.body.dataset.sheetCount = String(prevCount + 1);
    if (prevCount === 0) {
      document.body.style.overflow = 'hidden';
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !disableBackdropClose && onClose) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      const nextCount = Math.max(0, Number(document.body.dataset.sheetCount || 1) - 1);
      document.body.dataset.sheetCount = String(nextCount);
      if (nextCount === 0) {
        document.body.style.overflow = '';
      }
    };
  }, [open, onClose, disableBackdropClose]);

  if (!open) return null;

  const isFullscreenMobile = mobileMode === 'fullscreen';
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.lg;

  const sheetClasses = isFullscreenMobile
    ? `relative w-full h-[100dvh] sm:h-auto sm:max-h-[90vh] ${sizeClass} bg-white dark:bg-gray-900 sm:rounded-2xl shadow-2xl border-0 sm:border border-gray-200 dark:border-gray-800 flex flex-col overflow-hidden animate-sheet-up`
    : `relative w-full max-h-[92dvh] sm:max-h-[90vh] ${sizeClass} bg-white dark:bg-gray-900 rounded-t-2xl sm:rounded-2xl shadow-2xl border-t sm:border border-gray-200 dark:border-gray-800 flex flex-col overflow-hidden animate-sheet-up`;

  return createPortal(
    <div
      className={`fixed inset-0 ${zIndexClass} flex ${
        isFullscreenMobile ? 'items-stretch sm:items-center sm:p-4' : 'items-end sm:items-center sm:p-4'
      } justify-center`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/60 dark:bg-black/75 backdrop-blur-xs animate-sheet-backdrop"
        onClick={() => {
          if (!disableBackdropClose && onClose) onClose();
        }}
        aria-hidden="true"
      />

      {/* Panel */}
      <div className={sheetClasses}>
        {/* Drag indicator (solo móvil en modo bottom sheet) */}
        {!isFullscreenMobile && (
          <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
            <span className="w-10 h-1 rounded-full bg-gray-300 dark:bg-gray-700" />
          </div>
        )}

        {/* Header sticky */}
        {(title || onClose) && (
          <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-gray-100 dark:border-gray-800 shrink-0 bg-white dark:bg-gray-900">
            <div className="flex items-start gap-3 min-w-0">
              {Icon && (
                <div className="w-9 h-9 rounded-xl bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0 mt-0.5">
                  <Icon className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0">
                {title && (
                  <h2
                    id={titleId}
                    className="text-base sm:text-lg font-bold text-gray-900 dark:text-white leading-snug truncate"
                  >
                    {title}
                  </h2>
                )}
                {subtitle && (
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 line-clamp-2">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                disabled={disableBackdropClose}
                aria-label="Cerrar"
                className="w-11 h-11 -mr-2 -mt-1 rounded-xl flex items-center justify-center text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 active:scale-95 transition-all shrink-0 cursor-pointer disabled:opacity-40"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        )}

        {/* Cuerpo scrolleable */}
        <div className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${bodyClassName}`}>
          {children}
        </div>

        {/* Footer sticky */}
        {footer && (
          <div className="shrink-0 px-4 sm:px-6 pt-3 pb-safe sm:py-4 border-t border-gray-100 dark:border-gray-800 bg-gray-50/90 dark:bg-gray-900/95 backdrop-blur-xs">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
