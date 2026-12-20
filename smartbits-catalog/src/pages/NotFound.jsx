import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import ScrambleText from '../components/ScrambleText';

/**
 * Página Error 404 (Propuesta A — Bento Impacto Editorial).
 * Soporta variant="laptop" (deep-link /equipo/:id inválido o vendido)
 * y variant="page" (ruta inexistente).
 */
export default function NotFound({ variant = 'page' }) {
  const isLaptop = variant === 'laptop';
  const heading = isLaptop ? 'EQUIPO NO ENCONTRADO' : 'PÁGINA NO ENCONTRADA';
  const description = isLaptop
    ? 'Puede que ya se haya vendido, cambiado de enlace o no esté publicado en este momento.'
    : 'El enlace que abriste no existe o fue movido. Explora los equipos disponibles hoy.';

  return (
    <section className="min-h-[calc(100vh-180px)] flex items-center justify-center px-4 sm:px-6 py-12">
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="w-full max-w-2xl rounded-[32px] bg-[#0B1013] border-[1.5px] border-[#DB162F]/80 p-6 sm:p-10 text-[#F8FAFC]"
      >
        <div className="flex flex-col md:flex-row items-center gap-6 sm:gap-8">
          {/* Bloque rojo 404 */}
          <div className="w-full md:w-52 shrink-0 rounded-[24px] bg-[#DB162F] py-7 px-6 flex flex-col items-center justify-center text-center">
            <img
              src="/logo-min.png"
              alt="Smartbits"
              className="w-10 h-10 object-contain mb-2 opacity-90"
            />
            <p className="font-heading font-black text-6xl leading-none tracking-[-0.04em] text-[#F8FAFC]">
              <ScrambleText text="404" duration={450} chars="404#/" />
            </p>
            <p className="mt-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[#FECDD3]">
              ENLACE NO DISPONIBLE
            </p>
          </div>

          {/* Mensaje y acciones */}
          <div className="flex-1 text-center md:text-left space-y-4">
            <div>
              <h1 className="font-heading font-black text-2xl sm:text-3xl uppercase tracking-tight leading-tight">
                {heading}
              </h1>
              <p className="mt-2 text-sm text-[#94A3B8] leading-relaxed">
                {description}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <Link
                to="/"
                className="h-12 px-5 rounded-[16px] bg-[#5CE1E6] hover:bg-[#49d3d8] text-[#0B1013] font-heading font-black text-xs uppercase tracking-wide flex items-center justify-center gap-2 transition-colors"
              >
                <span>VOLVER AL CATÁLOGO</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/componentes"
                className="h-12 px-5 rounded-[16px] bg-[#141E24] hover:bg-[#1b2730] text-[#F8FAFC] border border-white/20 font-heading font-black text-xs uppercase tracking-wide flex items-center justify-center transition-colors"
              >
                VER COMPONENTES
              </Link>
            </div>

            <a
              href="https://wa.me/584128444445"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#5CE1E6] hover:underline underline-offset-4 pt-1"
            >
              ¿Buscas un modelo parecido? Escríbenos al WhatsApp →
            </a>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
