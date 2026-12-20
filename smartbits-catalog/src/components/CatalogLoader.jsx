import { motion } from 'framer-motion';

/**
 * Pantalla de carga Bento con el isologo oficial de Smartbits,
 * barra de progreso cyan y skeletons de la grilla para evitar CLS.
 */
export default function CatalogLoader({ fullScreen = false, message = 'Cargando catálogo...' }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
      className={`w-full ${fullScreen ? 'min-h-screen' : 'min-h-[calc(100vh-64px)]'} bg-[var(--sb-bg)] flex flex-col`}
      role="status"
      aria-live="polite"
    >
      {/* Cabecera de carga con isologo oficial */}
      <div className="max-w-[1360px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-6">
        <div className="rounded-[28px] bg-[#0B1013] border-[1.5px] border-[#5CE1E6]/60 p-6 sm:p-8 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <motion.div
              animate={{ scale: [1, 1.06, 1] }}
              transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
              className="w-12 h-12 rounded-[14px] bg-[#141E24] border border-[#5CE1E6]/40 flex items-center justify-center p-2 shrink-0"
            >
              <img
                src="/logo-min.png"
                alt="Smartbits"
                className="w-full h-full object-contain"
              />
            </motion.div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#5CE1E6]">
                SMARTBITS • CATÁLOGO INTELIGENTE
              </p>
              <p className="font-heading font-black text-base sm:text-lg text-[#F8FAFC] uppercase tracking-tight">
                {message}
              </p>
            </div>
          </div>

          <div className="w-full sm:w-56 h-2 rounded-full bg-[#141E24] overflow-hidden border border-white/10">
            <div className="h-full w-1/2 rounded-full bg-[#5CE1E6] animate-loader-bar" />
          </div>
        </div>

        {/* Skeleton Hero + Filtros */}
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
          <div className="h-20 rounded-[20px] bg-[var(--sb-surface)] border border-[var(--sb-border)] bento-skeleton" />
          <div className="h-20 rounded-[20px] bg-[var(--sb-surface)] border border-[var(--sb-border)] bento-skeleton" />
          <div className="hidden sm:block h-20 rounded-[20px] bg-[var(--sb-surface)] border border-[var(--sb-border)] bento-skeleton" />
          <div className="hidden sm:block h-20 rounded-[20px] bg-[var(--sb-surface)] border border-[var(--sb-border)] bento-skeleton" />
        </div>

        {/* Skeleton Grid de Tarjetas Bento */}
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className={`rounded-[28px] bg-[var(--sb-surface)] border border-[var(--sb-border)] p-4 flex flex-col gap-4 bento-skeleton ${
                i > 2 ? 'hidden sm:flex' : 'flex'
              }`}
              style={{ animationDelay: `${i * 90}ms` }}
            >
              <div className="aspect-[4/3] w-full rounded-[20px] bg-[#E8F3F6]/15 dark:bg-[#141E24]" />
              <div className="space-y-2.5 px-1">
                <div className="h-3 w-16 rounded-md bg-[#5CE1E6]/25" />
                <div className="h-5 w-3/4 rounded-md bg-white/10 dark:bg-white/10" />
                <div className="h-8 w-full rounded-[12px] bg-white/5" />
                <div className="h-11 w-full rounded-[16px] bg-[#5CE1E6]/15" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </motion.div>
  );
}
