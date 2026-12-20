import { useEffect, useState, useCallback, useMemo, lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  ArrowRight,
  ZoomIn,
  Zap,
  HardDrive,
  BatteryFull,
  Package,
  Keyboard,
  Mouse,
} from 'lucide-react';
import MomentumGallery from './MomentumGallery';
import { SPRING_MODAL, BACKDROP_TRANSITION } from '../utils/motion';

const ImageLightbox = lazy(() => import('./ImageLightbox'));

const tipoIcons = {
  RAM: Zap,
  SSD: HardDrive,
  Bateria: BatteryFull,
  Teclado: Keyboard,
  Mouse: Mouse,
  OTROS: Package,
  Otros: Package,
};

export default function ComponentModal({ component, isOpen, onClose }) {
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const images = useMemo(() => {
    const raw =
      component?.imagenes && component.imagenes.length > 0
        ? component.imagenes
        : component?.imagen
        ? [component.imagen]
        : [];
    const valid = raw.filter((img) => img && img !== '/default-laptop.png');
    return valid.length > 0 ? valid : ['/default-component.png'];
  }, [component]);

  const goToPrev = useCallback(() => {
    setActiveImageIndex((prev) => (prev === 0 ? images.length - 1 : prev - 1));
  }, [images.length]);

  const goToNext = useCallback(() => {
    setActiveImageIndex((prev) => (prev === images.length - 1 ? 0 : prev + 1));
  }, [images.length]);

  useEffect(() => {
    if (!isOpen) return undefined;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || isLightboxOpen) return undefined;
    const handleKey = (e) => {
      if (e.key === 'ArrowLeft' && images.length > 1) goToPrev();
      if (e.key === 'ArrowRight' && images.length > 1) goToNext();
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isLightboxOpen, images.length, goToPrev, goToNext, onClose]);

  if (!isOpen || !component || typeof document === 'undefined') return null;

  const TipoIcon = tipoIcons[component.tipo] || Package;
  const isAvailable = (component.disponibilidad || '').toLowerCase() === 'disponible';

  const whatsappMessage = `Hola Smartbits, estoy interesado en el componente ${component.nombre} listado a $${component.precio} USD. ¿Pueden brindarme mayor información?`;
  const whatsappUrl = `https://wa.me/584128444445?text=${encodeURIComponent(whatsappMessage)}`;

  const notes = (component.notas || component.descripcion || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  return createPortal(
    <>
      <AnimatePresence>
        <div
          className="fixed inset-0 z-[9995] flex items-end sm:items-center justify-center p-0 sm:p-4 md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={component.nombre}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={BACKDROP_TRANSITION}
            onClick={onClose}
            className="fixed inset-0 bg-[#0B1013]/85"
          />

          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={SPRING_MODAL}
            className="relative z-10 w-full max-w-3xl max-h-[92vh] overflow-y-auto custom-scrollbar bg-[#0B1013] text-[#F8FAFC] rounded-t-[28px] sm:rounded-[28px] border-t-[1.5px] sm:border-[1.5px] border-[#5CE1E6]/65 p-5 sm:p-6 flex flex-col gap-5"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[10px] bg-[#141E24] border border-[#5CE1E6]/45 text-[#5CE1E6] font-heading font-black text-[10px] uppercase tracking-wider">
                <TipoIcon className="w-3.5 h-3.5" />
                {component.tipo}
              </span>

              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar"
                className="w-9 h-9 rounded-[12px] bg-[#141E24] border border-white/15 hover:border-[#5CE1E6] flex items-center justify-center text-[#F8FAFC] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="relative aspect-[4/3] rounded-[20px] bg-[#E8F3F6] p-4 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setIsLightboxOpen(true)}
                  className="absolute top-3 right-3 z-20 px-2.5 py-1 rounded-[10px] bg-[#FFFFFF] hover:bg-[#5CE1E6] text-[#0B1013] border border-[#0B1013]/15 font-heading font-black text-[10px] flex items-center gap-1 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                  ZOOM
                </button>
                <MomentumGallery
                  images={images}
                  alt={component.nombre}
                  fallback="/default-component.png"
                  activeIndex={activeImageIndex}
                  onChangeIndex={setActiveImageIndex}
                  onImageClick={() => setIsLightboxOpen(true)}
                  variant="modal"
                  showArrowsOnHover={false}
                  showDots={images.length > 1}
                  cloudinarySize="full"
                  imageClassName="p-2"
                />
              </div>

              <div className="flex flex-col gap-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#5CE1E6] mb-1">
                    {component.marca || component.tipo} •{' '}
                    {isAvailable ? 'DISPONIBLE HOY' : component.disponibilidad}
                  </p>
                  <h2 className="font-heading font-black text-2xl leading-tight">
                    {component.nombre}
                  </h2>
                </div>

                <div className="rounded-[18px] bg-[#DB162F] px-4 py-3 inline-flex flex-col self-start">
                  <span className="font-heading font-black text-2xl text-[#F8FAFC] leading-none">
                    ${component.precio} USD
                  </span>
                  <span className="text-[10px] font-bold text-[#FECDD3] mt-1">
                    Garantía directa Smartbits
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-[14px] bg-[#141E24] border border-white/15 p-3">
                    <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#94A3B8]">
                      Marca
                    </p>
                    <p className="font-heading font-bold text-xs mt-1">
                      {component.marca || '—'}
                    </p>
                  </div>
                  <div className="rounded-[14px] bg-[#E8F3F6] text-[#0B1013] p-3">
                    <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#0B1013]/65">
                      Capacidad
                    </p>
                    <p className="font-heading font-black text-xs mt-1">
                      {component.capacidad || 'Estándar'}
                    </p>
                  </div>
                </div>

                {notes.length > 0 && (
                  <div className="rounded-[14px] bg-[#141E24] border border-[#5CE1E6]/35 p-3.5 space-y-1.5">
                    <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#5CE1E6]">
                      Detalles
                    </p>
                    {notes.map((line, i) => (
                      <p key={i} className="text-xs text-[#F8FAFC]">
                        • {line}
                      </p>
                    ))}
                  </div>
                )}

                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-auto w-full py-3.5 px-5 rounded-[16px] bg-[#5CE1E6] hover:bg-[#49d3d8] text-[#0B1013] font-heading font-black text-xs uppercase tracking-wide flex items-center justify-center gap-2 transition-colors"
                >
                  <img src="/whatsapp.png" alt="" className="w-5 h-5 object-contain" />
                  <span>ESCRIBIR AL WHATSAPP</span>
                  <ArrowRight className="w-4 h-4" />
                </a>
              </div>
            </div>
          </motion.div>
        </div>
      </AnimatePresence>

      <Suspense fallback={null}>
        {isLightboxOpen && (
          <ImageLightbox
            isOpen={isLightboxOpen}
            images={images}
            initialIndex={activeImageIndex}
            title={component.nombre}
            fallback="/default-component.png"
            onClose={() => setIsLightboxOpen(false)}
            onIndexChange={setActiveImageIndex}
          />
        )}
      </Suspense>
    </>,
    document.body
  );
}
