import { useState, useMemo, useEffect, lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, PackageSearch, X } from 'lucide-react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import ComponentCard from '../components/ComponentCard';
import CompareBar from '../components/CompareBar';
import CatalogLoader from '../components/CatalogLoader';
import ScrambleText from '../components/ScrambleText';
import { extractNumber } from '../utils/compare';

const ComponentModal = lazy(() => import('../components/ComponentModal'));
const CompareModal = lazy(() => import('../components/CompareModal'));

const MAX_COMPARE = 5;

const compareFields = [
  { label: 'Tipo', get: (c) => c.tipo },
  { label: 'Nombre', get: (c) => c.nombre },
  { label: 'Marca', get: (c) => c.marca },
  { label: 'Capacidad', get: (c) => c.capacidad, parse: (c) => extractNumber(c.capacidad, { terabyteToGb: true }) },
  { label: 'Precio', get: (c) => `$${c.precio} USD`, parse: (c) => Number(c.precio) },
  { label: 'Disponibilidad', get: (c) => c.disponibilidad },
];

const getComponentImage = (c) =>
  (c.imagenes && c.imagenes.length > 0 ? c.imagenes[0] : c.imagen) || '/default-component.png';

export default function ComponentsCatalog() {
  const [components, setComponents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTipo, setSelectedTipo] = useState('Todos');
  const [selectedComponent, setSelectedComponent] = useState(null);
  const [compareIds, setCompareIds] = useState([]);
  const [compareOpen, setCompareOpen] = useState(false);

  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'componentes'),
      (snapshot) => {
        const data = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        }));
        setComponents(data);
        setLoading(false);
      },
      (error) => {
        console.error('Error al obtener componentes:', error);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  const tipos = ['Todos', 'RAM', 'SSD', 'Bateria', 'Teclado', 'Mouse', 'OTROS'];

  const filteredComponents = useMemo(() => {
    return components
      .filter((comp) => {
        const isDraft = comp.borrador === true || comp.borrador === 'true';
        if (isDraft) return false;
        if ((comp.disponibilidad || '').toLowerCase() === 'no disponible') return false;

        const searchWords = searchTerm.toLowerCase().split(' ').filter((w) => w.trim() !== '');
        const matchSearch = searchWords.every((word) => {
          const fullText = `${comp.nombre || ''} ${comp.marca || ''} ${comp.tipo || ''}`.toLowerCase();
          return fullText.includes(word);
        });

        const matchTipo = selectedTipo === 'Todos' || comp.tipo === selectedTipo;
        return matchSearch && matchTipo;
      })
      .sort((a, b) => {
        const getDispWeight = (disp) => {
          if (!disp) return 3;
          const d = disp.toLowerCase();
          if (d === 'disponible') return 1;
          if (d === 'coming soon') return 2;
          return 3;
        };
        const weightA = getDispWeight(a.disponibilidad);
        const weightB = getDispWeight(b.disponibilidad);
        if (weightA !== weightB) return weightA - weightB;

        const timeA = a.creadoEn?.toMillis
          ? a.creadoEn.toMillis()
          : a.creadoEn?.seconds
          ? a.creadoEn.seconds * 1000
          : 0;
        const timeB = b.creadoEn?.toMillis
          ? b.creadoEn.toMillis()
          : b.creadoEn?.seconds
          ? b.creadoEn.seconds * 1000
          : 0;
        if (timeA !== timeB && timeA > 0 && timeB > 0) return timeB - timeA;

        return Number(a.precio) - Number(b.precio);
      });
  }, [components, searchTerm, selectedTipo]);

  const compareItems = useMemo(
    () =>
      compareIds
        .map((cid) =>
          components.find((c) => c.id === cid && (c.disponibilidad || '').toLowerCase() !== 'no disponible')
        )
        .filter(Boolean),
    [compareIds, components]
  );

  const toggleCompare = (cid) => {
    setCompareIds((prev) => {
      if (prev.includes(cid)) return prev.filter((x) => x !== cid);
      if (prev.length >= MAX_COMPARE) return prev;
      return [...prev, cid];
    });
  };

  if (loading) {
    return <CatalogLoader message="Cargando componentes..." />;
  }

  return (
    <div className="min-h-screen bg-[var(--sb-bg)] w-full pb-28">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 space-y-6">
        {/* Hero compacto Bento */}
        <section className="rounded-[28px] bg-[#0B1013] border-[1.5px] border-[#5CE1E6] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#5CE1E6] mb-2">
              UPGRADES &amp; ACCESORIOS
            </p>
            <h1 className="font-heading font-black uppercase text-[30px] sm:text-[42px] leading-none tracking-[-0.03em]">
              <span className="text-[#F8FAFC]">
                <ScrambleText text="COMPONENTES" duration={600} />{' '}
              </span>
              <span className="text-[#5CE1E6]">BENTO</span>
            </h1>
          </div>
          <div className="rounded-[18px] bg-[#5CE1E6] text-[#0B1013] px-5 py-3 shrink-0">
            <p className="font-heading font-black text-xl leading-none">
              {filteredComponents.length} ÍTEMS
            </p>
            <p className="text-[11px] font-semibold text-[#0F172A] mt-0.5">
              Listos para upgrade
            </p>
          </div>
        </section>

        {/* Buscador y chips de categoría */}
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[var(--sb-text-muted)] absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar RAM, SSD, batería..."
              className="w-full h-12 rounded-[16px] bg-[var(--sb-surface)] text-[var(--sb-text)] placeholder:text-[var(--sb-text-muted)] border-[1.5px] border-[var(--sb-border-subtle)] focus:border-[#5CE1E6] focus:outline-none pl-11 pr-10 text-sm font-medium"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--sb-text-muted)] hover:text-[var(--sb-text)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {tipos.map((tipo) => {
              const active = selectedTipo === tipo;
              return (
                <button
                  key={tipo}
                  type="button"
                  onClick={() => setSelectedTipo(tipo)}
                  className={`px-3.5 py-2 rounded-[12px] text-xs font-heading transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#5CE1E6] text-[#0B1013] font-black'
                      : 'bg-[var(--sb-surface)] text-[var(--sb-text)] font-bold border border-[var(--sb-border-subtle)] hover:border-[#5CE1E6]'
                  }`}
                >
                  {tipo}
                </button>
              );
            })}
          </div>
        </div>

        {/* Grid */}
        {filteredComponents.length > 0 ? (
          <motion.div layout className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
            <AnimatePresence mode="popLayout">
              {filteredComponents.map((comp) => (
                <ComponentCard
                  key={comp.id}
                  component={comp}
                  onClick={() => setSelectedComponent(comp)}
                  isComparing={compareIds.includes(comp.id)}
                  onToggleCompare={() => toggleCompare(comp.id)}
                  compareDisabled={compareIds.length >= MAX_COMPARE}
                />
              ))}
            </AnimatePresence>
          </motion.div>
        ) : (
          <div className="rounded-[28px] bg-[var(--sb-surface)] border-[1.5px] border-[var(--sb-border-subtle)] p-12 text-center flex flex-col items-center">
            <PackageSearch className="w-10 h-10 text-[#5CE1E6] mb-3" />
            <h2 className="font-heading font-black text-lg uppercase mb-1">
              Sin componentes coincidentes
            </h2>
            <p className="text-sm text-[var(--sb-text-muted)]">
              Cambia la categoría o limpia la búsqueda.
            </p>
          </div>
        )}
      </div>

      <Suspense fallback={null}>
        {selectedComponent && (
          <ComponentModal
            key={selectedComponent.id}
            component={selectedComponent}
            isOpen={!!selectedComponent}
            onClose={() => setSelectedComponent(null)}
          />
        )}
      </Suspense>

      <CompareBar
        items={compareItems}
        getImage={getComponentImage}
        max={MAX_COMPARE}
        canCompare={compareIds.length >= 2}
        onCompare={() => setCompareOpen(true)}
        onClear={() => {
          setCompareIds([]);
          setCompareOpen(false);
        }}
      />

      <Suspense fallback={null}>
        {compareOpen && (
          <CompareModal
            items={compareItems}
            fields={compareFields}
            getImage={getComponentImage}
            title="Comparar componentes"
            onClose={() => setCompareOpen(false)}
            onRemove={(cid) => {
              const next = compareIds.filter((x) => x !== cid);
              setCompareIds(next);
              if (next.length < 2) setCompareOpen(false);
            }}
          />
        )}
      </Suspense>
    </div>
  );
}
