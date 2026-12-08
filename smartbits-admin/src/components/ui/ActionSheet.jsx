import ResponsiveSheet from './ResponsiveSheet';

const VARIANT_CLASSES = {
  default:
    'bg-slate-900 text-white hover:bg-slate-800 active:bg-slate-800 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700 dark:active:bg-slate-700',
  primary:
    'bg-slate-900 text-white hover:bg-slate-800 active:bg-slate-800 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700 dark:active:bg-slate-700',
  danger:
    'bg-red-700 text-white hover:bg-red-800 active:bg-red-800 dark:bg-red-800 dark:text-white dark:hover:bg-red-700 dark:active:bg-red-700',
};

/**
 * Menú táctil inferior (Action Sheet) para agrupar acciones secundarias
 * en tarjetas móviles con alto contraste (fondo oscuro + texto blanco)
 * y targets táctiles amplios (>=52px).
 */
export default function ActionSheet({
  open,
  onClose,
  title,
  subtitle,
  actions = [],
}) {
  const visibleActions = actions.filter(Boolean);

  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      size="sm"
      mobileMode="sheet"
      bodyClassName="p-3 sm:p-4"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[48px] rounded-xl text-base font-semibold text-gray-800 dark:text-white bg-gray-200/80 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors cursor-pointer"
        >
          Cancelar
        </button>
      }
    >
      <div className="space-y-2.5">
        {visibleActions.map((action, idx) => {
          const Icon = action.icon;
          const variantClass = VARIANT_CLASSES[action.variant || 'default'] || VARIANT_CLASSES.default;
          const commonClass = `w-full min-h-[52px] px-4 py-3 rounded-xl flex items-center gap-3.5 text-left shadow-xs transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${variantClass}`;

          const content = (
            <>
              {Icon && (
                <Icon className="w-5 h-5 shrink-0 text-white" />
              )}
              <div className="flex-1 min-w-0">
                <div className="text-base font-semibold leading-snug text-white truncate">
                  {action.label}
                </div>
                {action.description && (
                  <div className="text-xs text-white/75 mt-0.5 line-clamp-1">
                    {action.description}
                  </div>
                )}
              </div>
              {action.badge != null && (
                <span className="px-2.5 py-0.5 text-xs font-bold rounded-full bg-white/15 text-white shrink-0">
                  {action.badge}
                </span>
              )}
            </>
          );

          if (action.href) {
            return (
              <a
                key={action.key || action.label || idx}
                href={action.href}
                target={action.target}
                rel={action.target === '_blank' ? 'noopener noreferrer' : undefined}
                onClick={() => {
                  if (!action.keepOpen && onClose) onClose();
                }}
                className={commonClass}
              >
                {content}
              </a>
            );
          }

          return (
            <button
              key={action.key || action.label || idx}
              type="button"
              disabled={action.disabled}
              onClick={() => {
                if (!action.keepOpen && onClose) onClose();
                if (action.onClick) action.onClick();
              }}
              className={commonClass}
            >
              {content}
            </button>
          );
        })}
      </div>
    </ResponsiveSheet>
  );
}
