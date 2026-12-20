import { useEffect, useState, useCallback, useMemo, lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  ArrowLeft,
  ArrowRight,
  Share2,
  Check,
  ZoomIn,
  Cpu,
  MemoryStick,
  Monitor,
  LayoutDashboard,
  BatteryCharging,
  Sparkles,
} from 'lucide-react';
import MomentumGallery from './MomentumGallery';
import WhatsAppIcon from './WhatsAppIcon';
import { SPRING_MODAL, BACKDROP_TRANSITION } from '../utils/motion';

const ImageLightbox = lazy(() => import('./ImageLightbox'));

/**
 * Ficha Modal de Equipo (Propuesta A — Bento Impacto Editorial):
 * - Galería sobre escenario #E8F3F6 con Momentum Slider y apertura de Lightbox HD.
 * - Franja abierta de Estado estético (NO tarjeta, SIN cálculo de grado): barras Pantalla X/10 y Carcasa X/10.
 * - Grilla técnica Bento 2×2.
 * - Tarjeta Bento dedicada EXTRAS (parseando laptop.otros por salto de línea \n).
 * - CTA principal: ESCRIBIR AL WHATSAPP →
 */
export default function LaptopModal({ laptop, isOpen, onClose }) {
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showBars, setShowBars] = useState(false);

  const images = useMemo(() => {
    if (laptop?.imagenes && laptop.imagenes.length > 0) return laptop.imagenes;
    if (laptop?.imagen) return [laptop.imagen];
    return ['/default-laptop.png'];
  }, [laptop]);

  const extrasItems = useMemo(() => {
    if (!laptop?.otros || typeof laptop.otros !== 'string') return [];
    return laptop.otros
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }, [laptop]);

  const goToPrev = useCallback(() => {
    setActiveImageIndex((prev) => (prev === 0 ? images.length - 1 : prev - 1));
  }, [images.length]);

  const goToNext = useCallback(() => {
    setActiveImageIndex((prev) => (prev === images.length - 1 ? 0 : prev + 1));
  }, [images.length]);

  useEffect(() => {
    if (!isOpen) return undefined;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => setShowBars(true), 120);
    return () => {
      document.body.style.overflow = '';
      window.clearTimeout(timer);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || isLightboxOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'ArrowLeft' && images.length > 1) {
        goToPrev();
        e.preventDefault();
      } else if (e.key === 'ArrowRight' && images.length > 1) {
        goToNext();
        e.preventDefault();
      } else if (e.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isLightboxOpen, images.length, goToPrev, goToNext, onClose]);

  if (!isOpen || !laptop || typeof document === 'undefined') return null;

  const isAvailable = (laptop.disponibilidad || '').toLowerCase() === 'disponible';
  const isOferta = Boolean(laptop.en_oferta && laptop.precio_oferta);
  const precioOriginal = Number(laptop.precio) || 0;
  const precioFinal = isOferta ? Number(laptop.precio_oferta) : precioOriginal;
  const descuentoPct =
    isOferta && precioOriginal > 0 && precioFinal < precioOriginal
      ? Math.round(((precioOriginal - precioFinal) / precioOriginal) * 100)
      : 0;
  const ahorroUsd = isOferta ? Math.max(0, precioOriginal - precioFinal) : 0;

  const pScreen = Number(laptop.estado?.pantalla ?? 10);
  const pBody = Number(laptop.estado?.carcasa ?? 10);

  const isTouch = (laptop.touch || '').toLowerCase() === 'sí' || (laptop.touch || '').toLowerCase() === 'si';
  const screenText = isTouch ? `${laptop.pantalla} (Táctil)` : laptop.pantalla;

  const whatsappMessage = `Hola Smartbits, estoy interesado en el equipo ${laptop.modelo} listado a $${precioFinal} USD${
    isOferta ? ' (En Oferta)' : ''
  }. ¿Pueden brindarme mayor información?`;
  const whatsappUrl = `https://wa.me/584128444445?text=${encodeURIComponent(whatsappMessage)}`;

  const shareUrl = `${window.location.origin}/equipo/${laptop.id}`;
  const shareTitle = `${laptop.marca} ${laptop.modelo} | Smartbits`;
  const shareText = `Mira esta ${laptop.marca} ${laptop.modelo} — $${precioFinal} USD en Smartbits:`;

  const copyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(`${shareText} ${shareUrl}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: shareTitle, text: shareText, url: shareUrl });
      } catch (err) {
        if (err?.name !== 'AbortError') copyShareLink();
      }
    } else {
      copyShareLink();
    }
  };

  return createPortal(
    <>
      <AnimatePresence>
        <div
          className="fixed inset-0 z-[9995] flex items-end sm:items-center justify-center p-0 sm:p-4 md:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="laptop-modal-title"
        >
          {/* Backdrop plano */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={BACKDROP_TRANSITION}
            onClick={onClose}
            className="fixed inset-0 bg-[#0B1013]/85"
          />

          {/* Panel Bento Modal */}
          <motion.div
            initial={{ opacity: 0, y: 28, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={SPRING_MODAL}
            className="relative z-10 w-full max-w-5xl max-h-[100dvh] sm:max-h-[92vh] h-[100dvh] sm:h-auto flex flex-col bg-[#FFFFFF] dark:bg-[#0B1013] text-[#0B1013] dark:text-[#F8FAFC] sm:rounded-[28px] border-0 sm:border-[1.5px] border-[#0B8B91]/40 dark:border-[#5CE1E6]/65 overflow-hidden"
          >
            {/* Top Bar */}
            <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-[#0B1013]/10 dark:border-white/10 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8] hover:text-[#0B8B91] dark:hover:text-[#5CE1E6] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Volver al catálogo</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleShare}
                  className="h-9 px-3 rounded-[12px] bg-[#E8F3F6] dark:bg-[#141E24] border border-[#0B1013]/15 dark:border-white/20 hover:border-[#0B8B91] dark:hover:border-[#5CE1E6] text-[#0B1013] dark:text-[#F8FAFC] text-[11px] font-bold uppercase tracking-wide flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-[#0B8B91] dark:text-[#5CE1E6]" />
                  ) : (
                    <Share2 className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">{copied ? 'Copiado' : 'Compartir'}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Cerrar ficha"
                  className="w-9 h-9 rounded-[12px] bg-[#E8F3F6] dark:bg-[#141E24] border border-[#0B1013]/15 dark:border-white/20 hover:border-[#0B8B91] dark:hover:border-[#5CE1E6] text-[#0B1013] dark:text-[#F8FAFC] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Contenido scrolleable */}
            <div className="overflow-y-auto custom-scrollbar flex-1 p-4 sm:p-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
                {/* Columna Izquierda: Galería + Estado Estético (Desktop) */}
                <div className="lg:col-span-6 flex flex-col gap-4">
                  <div className="group relative aspect-[4/3] w-full rounded-[24px] bg-[#E8F3F6] overflow-hidden">
                    {/* Badges sobre la foto */}
                    <div className="absolute top-3.5 left-3.5 right-3.5 z-20 flex items-center justify-between gap-2 pointer-events-none">
                      <div className="flex items-center gap-1.5">
                        {isOferta && (
                          <span className="px-2.5 py-1 rounded-[10px] bg-[#DB162F] text-[#F8FAFC] font-heading font-black text-[10px] uppercase tracking-wider">
                            {(laptop.etiqueta_oferta || '').trim() ||
                              (descuentoPct > 0 ? `OFERTA -${descuentoPct}%` : 'OFERTA')}
                          </span>
                        )}
                        <span
                          className={`px-2.5 py-1 rounded-[10px] font-heading font-black text-[10px] uppercase tracking-wider ${
                            isAvailable
                              ? 'bg-[#FFFFFF] text-[#0B1013] border border-[#0B1013]/15'
                              : 'bg-[#0B1013] text-[#F8FAFC]'
                          }`}
                        >
                          {laptop.disponibilidad || 'Disponible'}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setIsLightboxOpen(true)}
                        className="pointer-events-auto px-2.5 py-1 rounded-[10px] bg-[#FFFFFF] hover:bg-[#5CE1E6] text-[#0B1013] border border-[#0B1013]/15 font-heading font-black text-[10px] uppercase tracking-wide flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                        <span>
                          ZOOM • {activeImageIndex + 1}/{images.length}
                        </span>
                      </button>
                    </div>

                    <MomentumGallery
                      images={images}
                      alt={laptop.modelo}
                      fallback="/default-laptop.png"
                      activeIndex={activeImageIndex}
                      onChangeIndex={setActiveImageIndex}
                      onImageClick={() => setIsLightboxOpen(true)}
                      variant="modal"
                      showArrowsOnHover={false}
                      showDots={images.length > 1}
                      cloudinarySize="full"
                      fit="cover"
                      imageClassName=""
                    />
                  </div>

                  {/* Miniaturas horizontales */}
                  {images.length > 1 && (
                    <div className="flex gap-2.5 overflow-x-auto scrollbar-none pb-1">
                      {images.map((img, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setActiveImageIndex(idx)}
                          aria-label={`Ver foto ${idx + 1}`}
                          className={`shrink-0 w-16 h-14 sm:w-20 sm:h-16 rounded-[14px] p-1 bg-[#E8F3F6] transition-all cursor-pointer overflow-hidden ${
                            idx === activeImageIndex
                              ? 'border-2 border-[#0B8B91] dark:border-[#5CE1E6] opacity-100'
                              : 'border border-[#0B1013]/15 dark:border-white/15 opacity-55 hover:opacity-100'
                          }`}
                        >
                          <img
                            src={img}
                            alt=""
                            loading="lazy"
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = '/default-laptop.png';
                            }}
                            className="w-full h-full object-contain"
                          />
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Estado estético Desktop (franja abierta con divisores, SIN tarjeta ni grado) */}
                  <div className="hidden lg:block pt-4 border-t border-[#0B1013]/12 dark:border-white/12">
                    <AestheticStrip
                      pScreen={pScreen}
                      pBody={pBody}
                      showBars={showBars}
                    />
                  </div>
                </div>

                {/* Columna Derecha: Título, Precio, Estado Estético (Mobile), Specs 2x2, Extras y CTA */}
                <div className="lg:col-span-6 flex flex-col gap-4">
                  {/* Título y bloque de precio */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#0B8B91] dark:text-[#5CE1E6] mb-1">
                        {laptop.marca} • {isAvailable ? 'DISPONIBLE HOY' : laptop.disponibilidad}
                      </p>
                      <h2
                        id="laptop-modal-title"
                        className="font-heading font-black text-2xl sm:text-3xl leading-[1.06] text-[#0B1013] dark:text-[#F8FAFC] tracking-tight"
                      >
                        {laptop.modelo}
                      </h2>
                    </div>

                    <div
                      className={`shrink-0 rounded-[18px] px-4 py-2.5 text-right ${
                        isOferta ? 'bg-[#DB162F] text-[#F8FAFC]' : 'bg-[#5CE1E6] text-[#0B1013]'
                      }`}
                    >
                      {isOferta && (
                        <p className="text-[10px] font-semibold line-through text-[#FECDD3] leading-none mb-1">
                          ${precioOriginal} USD
                        </p>
                      )}
                      <p className="font-heading font-black text-2xl sm:text-[26px] leading-none tracking-tight">
                        ${precioFinal}
                      </p>
                      <p
                        className={`text-[9.5px] font-bold uppercase mt-1 leading-none ${
                          isOferta ? 'text-[#FECDD3]' : 'text-[#0B1013]/75'
                        }`}
                      >
                        {ahorroUsd > 0 ? `AHORRAS $${ahorroUsd}` : 'USD'}
                      </p>
                    </div>
                  </div>

                  {/* Estado estético Mobile (franja abierta, SIN tarjeta ni grado) */}
                  <div className="lg:hidden py-3.5 border-y border-[#0B1013]/12 dark:border-white/12">
                    <AestheticStrip
                      pScreen={pScreen}
                      pBody={pBody}
                      showBars={showBars}
                    />
                  </div>

                  {/* Ficha técnica Bento 2×2 */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Procesador (variant: dark con acento) */}
                    <div className="rounded-[18px] bg-[#FFFFFF] dark:bg-[#0B1013] border-[1.5px] border-[#0B8B91] dark:border-[#5CE1E6] p-3.5 flex flex-col gap-1.5">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#0B8B91] dark:text-[#5CE1E6]">
                        <Cpu className="w-3.5 h-3.5" />
                        <span>Procesador</span>
                      </div>
                      <p className="font-heading font-bold text-xs sm:text-[13px] text-[#0B1013] dark:text-[#F8FAFC] leading-snug">
                        {laptop.cpu || '—'}
                      </p>
                    </div>

                    {/* RAM & SSD (variant: light) */}
                    <div className="rounded-[18px] bg-[#E8F3F6] border border-[#0B1013]/10 dark:border-transparent p-3.5 flex flex-col gap-1.5 text-[#0B1013]">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#0B1013]/70">
                        <MemoryStick className="w-3.5 h-3.5" />
                        <span>RAM &amp; Almacenamiento</span>
                      </div>
                      <p className="font-heading font-black text-xs sm:text-[13px] leading-snug">
                        {laptop.ram || '—'}
                      </p>
                      <p className="font-heading font-black text-xs sm:text-[13px] leading-snug">
                        {laptop.almacenamiento || '—'}
                      </p>
                    </div>

                    {/* Pantalla & GPU (variant: dark-subtle) */}
                    <div className="rounded-[18px] bg-[#E8F3F6]/60 dark:bg-[#141E24] border border-[#0B1013]/12 dark:border-white/15 p-3.5 flex flex-col gap-1.5">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#475569] dark:text-[#94A3B8]">
                        <Monitor className="w-3.5 h-3.5" />
                        <span>Pantalla &amp; Gráficos</span>
                      </div>
                      <p className="text-xs font-bold text-[#0B1013] dark:text-[#F8FAFC] leading-snug">
                        {screenText || '—'}
                      </p>
                      <p className="text-xs font-bold text-[#0B1013] dark:text-[#F8FAFC] leading-snug">
                        {laptop.gpu || '—'}
                      </p>
                    </div>

                    {/* Sistema & Batería (variant: dark-subtle) */}
                    <div className="rounded-[18px] bg-[#E8F3F6]/60 dark:bg-[#141E24] border border-[#0B1013]/12 dark:border-white/15 p-3.5 flex flex-col gap-1.5">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#475569] dark:text-[#94A3B8]">
                        <LayoutDashboard className="w-3.5 h-3.5" />
                        <span>Sistema &amp; Batería</span>
                      </div>
                      <p className="text-xs font-bold text-[#0B1013] dark:text-[#F8FAFC] leading-snug">
                        {laptop.windows || '—'}
                      </p>
                      <p className="text-[11px] font-semibold text-[#0B8B91] dark:text-[#5CE1E6] flex items-center gap-1 leading-snug">
                        <BatteryCharging className="w-3.5 h-3.5 shrink-0" />
                        <span>Batería: {laptop.bateria || 'Verificada'}</span>
                      </p>
                    </div>
                  </div>

                  {/* Tarjeta dedicada EXTRAS (texto limpio dentro de la tarjeta principal) */}
                  {extrasItems.length > 0 && (
                    <div className="rounded-[18px] bg-[#E8F3F6]/60 dark:bg-[#141E24] border border-[#0B8B91]/35 dark:border-[#5CE1E6]/40 p-3.5 flex flex-col gap-1.5">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#0B8B91] dark:text-[#5CE1E6]">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Extras</span>
                      </div>
                      <div className="flex flex-col gap-1">
                        {extrasItems.map((item, idx) => (
                          <p
                            key={idx}
                            className="text-xs font-bold text-[#0B1013] dark:text-[#F8FAFC] leading-snug"
                          >
                            {item}
                          </p>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* CTA Principal */}
                  <div className="mt-auto pt-2 flex flex-col gap-2.5">
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full h-13 py-3.5 px-5 rounded-[16px] bg-[#5CE1E6] hover:bg-[#49d3d8] text-[#0B1013] font-heading font-black text-xs sm:text-sm uppercase tracking-wide flex items-center justify-center gap-2.5 transition-colors"
                    >
                      <WhatsAppIcon className="w-5 h-5 shrink-0" />
                      <span>CONSULTAR AL WHATSAPP</span>
                      <ArrowRight className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </AnimatePresence>

      {/* Lightbox Zoom HD (Lazy) */}
      <Suspense fallback={null}>
        {isLightboxOpen && (
          <ImageLightbox
            isOpen={isLightboxOpen}
            images={images}
            initialIndex={activeImageIndex}
            title={`${laptop.marca} ${laptop.modelo}`}
            fallback="/default-laptop.png"
            onClose={() => setIsLightboxOpen(false)}
            onIndexChange={setActiveImageIndex}
          />
        )}
      </Suspense>
    </>,
    document.body
  );
}

/**
 * Franja abierta de Estado Estético (sin tarjeta contenedora y sin cálculo de grado).
 * Conserva la nomenclatura directa por puntos X/10 y barras animadas.
 */
function AestheticStrip({ pScreen, pBody, showBars }) {
  const safeScreen = Math.min(10, Math.max(0, Number.isFinite(pScreen) ? pScreen : 10));
  const safeBody = Math.min(10, Math.max(0, Number.isFinite(pBody) ? pBody : 10));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#475569] dark:text-[#94A3B8]">
          Estado estético
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#0B1013] dark:text-[#F8FAFC]">Pantalla</span>
            <span className="font-heading font-black text-[#0B8B91] dark:text-[#5CE1E6]">{safeScreen}/10</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[#0B1013]/12 dark:bg-white/10 overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: showBars ? `${safeScreen * 10}%` : '0%' }}
              transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
              className="h-full rounded-full bg-[#0B8B91] dark:bg-[#5CE1E6]"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#0B1013] dark:text-[#F8FAFC]">Carcasa</span>
            <span className="font-heading font-black text-[#0B8B91] dark:text-[#5CE1E6]">{safeBody}/10</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[#0B1013]/12 dark:bg-white/10 overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: showBars ? `${safeBody * 10}%` : '0%' }}
              transition={{ duration: 0.75, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
              className="h-full rounded-full bg-[#0B8B91] dark:bg-[#5CE1E6]"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
