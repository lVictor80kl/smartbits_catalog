import { useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Plus, Cpu, MemoryStick, Database } from 'lucide-react';
import MomentumGallery from './MomentumGallery';
import { SPRING_FILTER, CARD_HOVER } from '../utils/motion';

function shortCpu(cpu = '') {
  const cleaned = cpu
    .replace(/\s*\d+([.,]\d+)?\s*GHz.*$/i, '') // quita velocidad ej. "4.20 GHz"
    .replace(/\b(processor|cpu)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || cpu.trim();
}

function shortRam(ram = '') {
  const sizeMatch = ram.match(/(\d+(?:[.,]\d+)?)\s*(GB|TB|MB)/i);
  const typeMatch = ram.match(/\b(LPDDR\dX?|DDR\d)\b/i);
  if (sizeMatch) {
    const size = `${sizeMatch[1]} ${sizeMatch[2].toUpperCase()}`;
    return typeMatch ? `${size} ${typeMatch[1].toUpperCase()}` : size;
  }
  return ram.split(' ').slice(0, 3).join(' ').replace(/\bGb\b/gi, 'GB');
}

function shortStorage(storage = '') {
  const sizeMatch = storage.match(/(\d+(?:[.,]\d+)?)\s*(GB|TB)/i);
  const hasNvme = /\bnvme\b/i.test(storage);
  const hasSsd = /\bssd\b/i.test(storage);
  const hasHdd = /\bhdd\b/i.test(storage);
  const hasSata = /\bsata\b/i.test(storage);
  if (sizeMatch) {
    const size = `${sizeMatch[1]} ${sizeMatch[2].toUpperCase()}`;
    if (hasNvme) return `${size} NVMe`;
    if (hasSsd && hasSata) return `${size} SSD SATA`;
    if (hasSsd) return `${size} SSD`;
    if (hasHdd) return `${size} HDD`;
    return size;
  }
  return storage.split(' ').slice(0, 3).join(' ').replace(/\bGb\b/gi, 'GB').replace(/\bTb\b/gi, 'TB');
}

export default function LaptopCard({
  laptop,
  onClick,
  isComparing = false,
  onToggleCompare,
  compareDisabled = false,
}) {
  const [activeImageIndex, setActiveImageIndex] = useState(0);

  const isAvailable = (laptop.disponibilidad || '').toLowerCase() === 'disponible';
  const isOferta = Boolean(laptop.en_oferta && laptop.precio_oferta);

  const precioOriginal = Number(laptop.precio) || 0;
  const precioOferta = Number(laptop.precio_oferta) || 0;
  const descuentoPct =
    precioOriginal > 0 && precioOferta > 0 && precioOferta < precioOriginal
      ? Math.round(((precioOriginal - precioOferta) / precioOriginal) * 100)
      : 0;

  const badgeText =
    (laptop.etiqueta_oferta || '').trim() ||
    (descuentoPct > 0 ? `OFERTA -${descuentoPct}%` : 'OFERTA');

  const images =
    laptop.imagenes && laptop.imagenes.length > 0
      ? laptop.imagenes
      : laptop.imagen
      ? [laptop.imagen]
      : ['/default-laptop.png'];

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={SPRING_FILTER}
      whileHover={CARD_HOVER}
      onClick={onClick}
      className={`group flex flex-col h-full rounded-[28px] p-3.5 sm:p-4 cursor-pointer transition-colors duration-200 bg-[var(--sb-surface)] ${
        isOferta
          ? 'border-2 border-[#DB162F]'
          : isComparing
          ? 'border-[1.5px] border-[#5CE1E6]'
          : 'border-[1.5px] border-[var(--sb-border-subtle)] hover:border-[#5CE1E6]'
      }`}
    >
      {/* Escenario hero full-bleed (#E8F3F6) con Momentum Slider */}
      <div className="relative aspect-[4/3] w-full rounded-[20px] bg-[#E8F3F6] overflow-hidden mb-3.5">
        {/* Badges superiores */}
        <div className="absolute top-3 left-3 right-3 z-20 flex items-start justify-between gap-2 pointer-events-none">
          <div className="flex flex-wrap items-center gap-1.5">
            {isOferta && (
              <span className="px-2.5 py-1 rounded-[10px] bg-[#DB162F] text-[#F8FAFC] font-heading font-black text-[10px] uppercase tracking-wider">
                {badgeText}
              </span>
            )}
            <span
              className={`px-2.5 py-1 rounded-[10px] font-heading font-black text-[9.5px] uppercase tracking-wider border ${
                isAvailable
                  ? 'bg-[#FFFFFF] text-[#0B1013] border-[#0B1013]/15'
                  : 'bg-[#0B1013] text-[#F8FAFC] border-[#0B1013]'
              }`}
            >
              {laptop.disponibilidad || 'Disponible'}
            </span>
          </div>

          {onToggleCompare && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleCompare();
              }}
              disabled={compareDisabled && !isComparing}
              aria-label={isComparing ? 'Quitar de la comparación' : 'Añadir a la comparación'}
              title={isComparing ? 'Quitar del comparador' : 'Comparar'}
              className={`pointer-events-auto h-7 px-2.5 rounded-[10px] font-heading font-black text-[9.5px] uppercase tracking-wider flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                isComparing
                  ? 'bg-[#0B1013] text-[#5CE1E6]'
                  : 'bg-[#FFFFFF] text-[#0B1013] border border-[#0B1013]/20 hover:bg-[#5CE1E6] hover:border-[#5CE1E6]'
              }`}
            >
              {isComparing ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
              <span className="hidden sm:inline">{isComparing ? 'EN COMPARADOR' : 'COMPARAR'}</span>
            </button>
          )}
        </div>

        <MomentumGallery
          images={images}
          alt={`${laptop.marca || ''} ${laptop.modelo || ''}`.trim()}
          fallback="/default-laptop.png"
          activeIndex={activeImageIndex}
          onChangeIndex={setActiveImageIndex}
          onImageClick={onClick}
          showArrowsOnHover
          showDots={images.length > 1}
          cloudinarySize="card"
          fit="cover"
          imageClassName="group-hover:scale-105"
        />
      </div>

      {/* Información principal */}
      <div className="flex flex-col flex-1 px-1">
        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#0B8B91] dark:text-[#5CE1E6] mb-1">
          {laptop.marca || 'Smartbits'}
        </p>
        <h3 className="font-heading font-black text-[17px] sm:text-lg text-[var(--sb-text)] leading-tight line-clamp-2 mb-3">
          {laptop.modelo}
        </h3>

        {/* Specs Bento: Procesador full-width (neutro) + RAM y Almacenamiento en 2 columnas */}
        <div className="flex flex-col gap-1.5 mb-4">
          <div
            title={laptop.cpu}
            className="w-full rounded-[12px] bg-[#DB162F] text-[#F8FAFC] px-3 py-2 flex items-center gap-2 min-w-0"
          >
            <Cpu className="w-3.5 h-3.5 text-[#F8FAFC] shrink-0" />
            <span className="text-[11px] font-heading font-black text-[#F8FAFC] truncate">
              {shortCpu(laptop.cpu)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <div
              title={laptop.ram}
              className="rounded-[12px] bg-[#E8F3F6] dark:bg-[#141E24] border border-[#0B1013]/10 dark:border-transparent px-3 py-1.5 flex items-center gap-1.5 min-w-0"
            >
              <MemoryStick className="w-3.5 h-3.5 text-[#0B8B91] dark:text-[#94A3B8] shrink-0" />
              <span className="text-[11px] font-bold text-[#0B1013] dark:text-[#F8FAFC] truncate">
                {shortRam(laptop.ram)}
              </span>
            </div>
            <div
              title={laptop.almacenamiento}
              className="rounded-[12px] bg-[#E8F3F6] dark:bg-[#141E24] border border-[#0B1013]/10 dark:border-transparent px-3 py-1.5 flex items-center gap-1.5 min-w-0"
            >
              <Database className="w-3.5 h-3.5 text-[#0B8B91] dark:text-[#94A3B8] shrink-0" />
              <span className="text-[11px] font-bold text-[#0B1013] dark:text-[#F8FAFC] truncate">
                {shortStorage(laptop.almacenamiento)}
              </span>
            </div>
          </div>
        </div>

        {/* Barra de precio + CTA VER MAS */}
        <div
          className={`mt-auto rounded-[16px] px-4 py-2.5 flex items-center justify-between gap-3 ${
            isOferta
              ? 'bg-[#DB162F] text-[#F8FAFC]'
              : isAvailable
              ? 'bg-[#5CE1E6] text-[#0B1013]'
              : 'bg-[#0B1013] dark:bg-[#141E24] text-[#F8FAFC] border border-[var(--sb-border-subtle)]'
          }`}
        >
          <div className="flex flex-col leading-none">
            {isOferta && (
              <span className="text-[10px] font-semibold line-through text-[#FECDD3] mb-0.5">
                Antes ${precioOriginal}
              </span>
            )}
            <span className="font-heading font-black text-xl tracking-tight">
              ${isOferta ? precioOferta : precioOriginal}
              <span className="text-[10px] font-bold ml-1 opacity-80">USD</span>
            </span>
          </div>

          <span
            className={`font-heading font-black text-[11px] uppercase tracking-wider shrink-0 ${
              isOferta
                ? 'text-[#F8FAFC]'
                : isAvailable
                ? 'text-[#0B1013]'
                : 'text-[#5CE1E6]'
            }`}
          >
            VER MAS
          </span>
        </div>
      </div>
    </motion.article>
  );
}
