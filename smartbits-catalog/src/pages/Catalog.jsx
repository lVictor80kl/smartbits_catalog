import { useState, useMemo, useEffect, lazy, Suspense } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { PackageSearch, Activity, ShieldCheck } from 'lucide-react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import LaptopCard from '../components/LaptopCard';
import CompareBar from '../components/CompareBar';
import FiltersSheet from '../components/FiltersSheet';
import ScrambleText from '../components/ScrambleText';
import CatalogLoader from '../components/CatalogLoader';
import HeroFlipCard from '../components/HeroFlipCard';
import { cpuBenchmarkScore, extractNumber } from '../utils/compare';

const LaptopModal = lazy(() => import('../components/LaptopModal'));
const CompareModal = lazy(() => import('../components/CompareModal'));
const NotFound = lazy(() => import('./NotFound'));

const MAX_COMPARE = 5;

const compareFields = [
  { label: 'Marca', get: (l) => l.marca },
  { label: 'Modelo', get: (l) => l.modelo },
  { label: 'Procesador', get: (l) => l.cpu, isCpu: true, benchParse: (l) => cpuBenchmarkScore(l.cpu) },
  { label: 'RAM', get: (l) => l.ram, parse: (l) => extractNumber(l.ram) },
  { label: 'Almacenamiento', get: (l) => l.almacenamiento, parse: (l) => extractNumber(l.almacenamiento, { terabyteToGb: true }) },
  { label: 'Gráficos', get: (l) => l.gpu },
  { label: 'Pantalla', get: (l) => l.pantalla },
  { label: 'Sistema', get: (l) => l.windows },
  { label: 'Batería', get: (l) => l.bateria },
  { label: 'Precio', get: (l) => `$${l.en_oferta && l.precio_oferta ? l.precio_oferta : l.precio} USD`, parse: (l) => Number(l.en_oferta && l.precio_oferta ? l.precio_oferta : l.precio) },
  { label: 'Disponibilidad', get: (l) => l.disponibilidad },
];

const getLaptopImage = (l) =>
  (l.imagenes && l.imagenes.length > 0 ? l.imagenes[0] : l.imagen) || '/default-laptop.png';

export default function Catalog() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [laptops, setLaptops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('Todas');
  const [selectedCpu, setSelectedCpu] = useState('Todos');
  const [selectedRam, setSelectedRam] = useState('Todas');
  const [selectedStorage, setSelectedStorage] = useState('Todas');
  const [maxPrice, setMaxPrice] = useState(2500);
  const [selectedAvailability, setSelectedAvailability] = useState('Todos');
  const [showFilters, setShowFilters] = useState(false);
  const [compareIds, setCompareIds] = useState([]);
  const [compareOpen, setCompareOpen] = useState(false);

  useEffect(() => {
    const q = collection(db, 'laptops');
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const laptopData = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        }));
        const normalized = laptopData.map((l) => {
          if (l.marca && l.marca.toLowerCase() === 'hp') {
            return { ...l, marca: 'HP' };
          }
          return l;
        });
        setLaptops(normalized);
        setLoading(false);
      },
      (error) => {
        console.error('Error al obtener laptops:', error);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  const publicLaptops = useMemo(
    () =>
      laptops.filter(
        (l) => !l.borrador && (l.disponibilidad || '').toLowerCase() !== 'no disponible'
      ),
    [laptops]
  );

  const vendidosCount = useMemo(
    () =>
      laptops.filter(
        (l) => !l.borrador && (l.disponibilidad || '').toLowerCase() === 'no disponible'
      ).length,
    [laptops]
  );

  const vendidosDisplay = Math.max(100, Math.floor(vendidosCount / 10) * 10);

  const disponiblesCount = useMemo(
    () =>
      publicLaptops.filter(
        (l) => (l.disponibilidad || 'Disponible').toLowerCase() === 'disponible'
      ).length,
    [publicLaptops]
  );

  const selectedLaptop = useMemo(() => {
    if (!id || loading) return null;
    return publicLaptops.find((l) => l.id === id) || null;
  }, [id, publicLaptops, loading]);

  const notFound = Boolean(id) && !loading && !selectedLaptop;

  const handleCloseLaptop = () => {
    if (id) navigate('/');
  };

  const brands = useMemo(() => {
    const validBrands = publicLaptops.filter((l) => l.marca).map((l) => l.marca);
    return ['Todas', ...new Set(validBrands)];
  }, [publicLaptops]);

  const cpuOptions = [
    'Todos',
    'Intel Core i3',
    'Intel Core i5',
    'Intel Core i7',
    'Intel Core i9',
    'AMD Ryzen 3',
    'AMD Ryzen 5',
    'AMD Ryzen 7',
    'AMD Ryzen 9',
  ];
  const ramOptions = ['Todas', '8 Gb', '12 Gb', '16 Gb', '32 Gb'];
  const storageOptions = ['Todas', '256 Gb', '512 Gb', '1 Tb', '2 Tb'];
  const availabilityOptions = ['Todos', 'Disponible', 'Coming soon'];

  const filteredLaptops = useMemo(() => {
    return publicLaptops
      .filter((laptop) => {
        const searchWords = searchTerm.toLowerCase().split(' ').filter((w) => w.trim() !== '');
        const matchSearch = searchWords.every((word) => {
          const fullText = `${laptop.modelo || ''} ${laptop.marca || ''} ${laptop.cpu || ''} ${laptop.ram || ''} ${laptop.almacenamiento || ''}`.toLowerCase();
          return fullText.includes(word);
        });

        const matchBrand = selectedBrand === 'Todas' || laptop.marca === selectedBrand;
        const matchCpu =
          selectedCpu === 'Todos' || (laptop.cpu || '').toLowerCase().includes(selectedCpu.toLowerCase());
        const matchRam =
          selectedRam === 'Todas' || (laptop.ram || '').toLowerCase().includes(selectedRam.toLowerCase());
        const matchStorage =
          selectedStorage === 'Todas' ||
          (laptop.almacenamiento || '').toLowerCase().includes(selectedStorage.toLowerCase());
        const effectivePrice =
          laptop.en_oferta && laptop.precio_oferta ? Number(laptop.precio_oferta) : Number(laptop.precio);
        const matchPrice = effectivePrice <= maxPrice;
        const matchAvailability =
          selectedAvailability === 'Todos' || (laptop.disponibilidad || 'Disponible') === selectedAvailability;

        return matchSearch && matchBrand && matchRam && matchStorage && matchCpu && matchPrice && matchAvailability;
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

        const isOfertaA = Boolean(a.en_oferta && a.precio_oferta);
        const isOfertaB = Boolean(b.en_oferta && b.precio_oferta);
        if (isOfertaA && !isOfertaB) return -1;
        if (!isOfertaA && isOfertaB) return 1;

        const precioA = isOfertaA ? Number(a.precio_oferta) : Number(a.precio);
        const precioB = isOfertaB ? Number(b.precio_oferta) : Number(b.precio);
        return precioA - precioB;
      });
  }, [
    publicLaptops,
    searchTerm,
    selectedBrand,
    selectedRam,
    selectedStorage,
    selectedCpu,
    maxPrice,
    selectedAvailability,
  ]);

  const compareItems = useMemo(
    () => compareIds.map((cid) => publicLaptops.find((l) => l.id === cid)).filter(Boolean),
    [compareIds, publicLaptops]
  );

  const toggleCompare = (cid) => {
    setCompareIds((prev) => {
      if (prev.includes(cid)) return prev.filter((x) => x !== cid);
      if (prev.length >= MAX_COMPARE) return prev;
      return [...prev, cid];
    });
  };

  const clearCompare = () => {
    setCompareIds([]);
    setCompareOpen(false);
  };

  const removeFromCompare = (cid) => {
    const next = compareIds.filter((x) => x !== cid);
    setCompareIds(next);
    if (next.length < 2) setCompareOpen(false);
  };

  const activeFilters = [];
  if (searchTerm.trim())
    activeFilters.push({ key: 'search', label: `"${searchTerm.trim()}"`, onClear: () => setSearchTerm('') });
  if (selectedBrand !== 'Todas')
    activeFilters.push({ key: 'brand', label: `Marca: ${selectedBrand}`, onClear: () => setSelectedBrand('Todas') });
  if (selectedCpu !== 'Todos')
    activeFilters.push({ key: 'cpu', label: selectedCpu, onClear: () => setSelectedCpu('Todos') });
  if (selectedRam !== 'Todas')
    activeFilters.push({ key: 'ram', label: `RAM: ${selectedRam}`, onClear: () => setSelectedRam('Todas') });
  if (selectedStorage !== 'Todas')
    activeFilters.push({ key: 'storage', label: `SSD: ${selectedStorage}`, onClear: () => setSelectedStorage('Todas') });
  if (selectedAvailability !== 'Todos')
    activeFilters.push({
      key: 'availability',
      label: selectedAvailability,
      onClear: () => setSelectedAvailability('Todos'),
    });
  if (maxPrice !== 2500)
    activeFilters.push({ key: 'price', label: `≤ $${maxPrice} USD`, onClear: () => setMaxPrice(2500) });

  const clearAllFilters = () => {
    setSearchTerm('');
    setSelectedBrand('Todas');
    setSelectedCpu('Todos');
    setSelectedRam('Todas');
    setSelectedStorage('Todas');
    setMaxPrice(2500);
    setSelectedAvailability('Todos');
  };

  if (loading) {
    return <CatalogLoader message="Cargando catálogo..." />;
  }

  // Deep-link /equipo/:id inválido o equipo no disponible → Página 404 completa
  if (notFound) {
    return (
      <Suspense fallback={<CatalogLoader message="Cargando..." />}>
        <NotFound variant="laptop" />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--sb-bg)] w-full pb-28">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 space-y-6 sm:space-y-8">
        {/* Hero Bento Asimétrico (Propuesta A — Mobile & Desktop unificados) */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
          {/* Bloque principal 7 cols */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.38, ease: 'easeOut' }}
            className="lg:col-span-7 rounded-[28px] bg-[#0B1013] border-[1.5px] border-[#5CE1E6] p-6 sm:p-8 flex flex-col justify-center"
          >
            <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.18em] text-[#5CE1E6] mb-2">
              CATÁLOGO INTELIGENTE
            </p>
            <h1 className="font-heading font-black uppercase tracking-[-0.03em] leading-[0.98] text-[34px] sm:text-[46px] lg:text-[52px]">
              <span className="block text-[#F8FAFC]">
                <ScrambleText text="LAPTOPS" duration={520} />
              </span>
              <span className="block text-[#5CE1E6]">
                <ScrambleText text="IDEALES PARA TI" duration={780} delay={110} />
              </span>
            </h1>
            <p className="hidden sm:block mt-4 text-sm text-[#94A3B8] max-w-xl leading-relaxed">
              Equipos nuevos y usados certificados con +20 pruebas de laboratorio, estado estético verificado y garantía directa.
            </p>
          </motion.div>

          {/* Bloques de impacto 5 cols con animación Flip (Opción 3: Marca de agua con icono gigante) */}
          <div className="lg:col-span-5 grid grid-cols-2 lg:grid-cols-1 gap-3 sm:gap-4">
            <HeroFlipCard
              entryDelay={0.08}
              initialFlipDelay={5000}
              intervalMs={5000}
              ariaLabel="Más de 20 pruebas técnicas"
              frontClassName="bg-[#DB162F] text-[#F8FAFC]"
              backClassName="bg-[#DB162F] text-[#F8FAFC]"
              front={
                <>
                  <p className="font-heading font-black text-[22px] sm:text-[32px] text-[#F8FAFC] leading-none tracking-[-0.03em]">
                    +20 PRUEBAS
                  </p>
                  <p className="mt-1.5 text-[11px] sm:text-xs font-semibold text-[#FECDD3]">
                    Demostracion en VIVO
                  </p>
                </>
              }
              back={
                <div className="relative flex-1 w-full p-4 sm:p-5 flex flex-col justify-between gap-2">
                  <Activity
                    aria-hidden="true"
                    strokeWidth={1.6}
                    className="pointer-events-none absolute -bottom-4 -right-4 w-24 h-24 sm:w-28 sm:h-28 text-[#0B1013]/20"
                  />
                  <div className="relative z-10 self-start flex items-center gap-1.5 px-2.5 py-1.5 rounded-[10px] bg-[#0B1013] text-[#F8FAFC] leading-none">
                    <Activity className="w-3.5 h-3.5 shrink-0 text-[#FECDD3]" />
                    <span className="text-[9.5px] sm:text-[10.5px] font-heading font-black uppercase tracking-[0.12em] leading-none">
                      En vivo
                    </span>
                  </div>
                  <p className="relative z-10 text-[11px] sm:text-[13px] font-bold leading-snug text-[#F8FAFC] pr-6">
                    Se ejecutan programas de diagnóstico y pruebas técnicas en el momento de la entrega
                  </p>
                </div>
              }
            />

            <HeroFlipCard
              entryDelay={0.14}
              initialFlipDelay={7500}
              intervalMs={5000}
              ariaLabel="Más de 100 equipos vendidos"
              frontClassName="bg-[#5CE1E6] text-[#0B1013]"
              backClassName="bg-[#5CE1E6] text-[#0B1013]"
              front={
                <>
                  <p className="font-heading font-black text-[22px] sm:text-[32px] text-[#0B1013] leading-none tracking-[-0.03em]">
                    +{vendidosDisplay} EQUIPOS
                    <span className="block sm:inline sm:ml-2 text-[13px] sm:text-[15px] font-bold uppercase tracking-wide text-[#0F172A]">
                      vendidos
                    </span>
                  </p>
                  <p className="mt-1.5 text-[11px] sm:text-xs font-heading font-black uppercase tracking-wide text-[#0F172A]">
                    {disponiblesCount} {disponiblesCount === 1 ? 'DISPONIBLE HOY' : 'DISPONIBLES HOY'}
                  </p>
                </>
              }
              back={
                <div className="relative flex-1 w-full p-4 sm:p-5 flex flex-col justify-between gap-2">
                  <ShieldCheck
                    aria-hidden="true"
                    strokeWidth={1.6}
                    className="pointer-events-none absolute -bottom-4 -right-4 w-24 h-24 sm:w-28 sm:h-28 text-[#0B1013]/15"
                  />
                  <div className="relative z-10 self-start flex items-center gap-1.5 px-2.5 py-1.5 rounded-[10px] bg-[#0B1013] text-[#5CE1E6] leading-none">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-[9.5px] sm:text-[10.5px] font-heading font-black uppercase tracking-[0.12em] leading-none">
                      Garantía
                    </span>
                  </div>
                  <p className="relative z-10 text-[11px] sm:text-[13px] font-bold leading-snug text-[#0B1013] pr-6">
                    Clientes satisfechos, ningún caso de garantía, todas en perfecto estado
                  </p>
                </div>
              }
            />
          </div>
        </section>

        {/* Buscador y Filtros Bento */}
        <FiltersSheet
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
          selectedBrand={selectedBrand}
          setSelectedBrand={setSelectedBrand}
          selectedCpu={selectedCpu}
          setSelectedCpu={setSelectedCpu}
          selectedRam={selectedRam}
          setSelectedRam={setSelectedRam}
          selectedStorage={selectedStorage}
          setSelectedStorage={setSelectedStorage}
          selectedAvailability={selectedAvailability}
          setSelectedAvailability={setSelectedAvailability}
          maxPrice={maxPrice}
          setMaxPrice={setMaxPrice}
          brands={brands}
          cpuOptions={cpuOptions}
          ramOptions={ramOptions}
          storageOptions={storageOptions}
          availabilityOptions={availabilityOptions}
          activeFilters={activeFilters}
          clearAllFilters={clearAllFilters}
          resultCount={filteredLaptops.length}
          isOpen={showFilters}
          setIsOpen={setShowFilters}
        />

        {/* Resultados */}
        <section>
          <div className="flex items-center justify-between mb-4 px-1">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--sb-text-muted)]">
              Mostrando <span className="text-[var(--sb-brand-ink)]">{filteredLaptops.length}</span>{' '}
              {filteredLaptops.length === 1 ? 'equipo' : 'equipos'}
            </p>
          </div>

          {filteredLaptops.length > 0 ? (
            <motion.div
              layout
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6"
            >
              <AnimatePresence mode="popLayout">
                {filteredLaptops.map((laptop) => (
                  <LaptopCard
                    key={laptop.id}
                    laptop={laptop}
                    onClick={() => navigate(`/equipo/${laptop.id}`)}
                    isComparing={compareIds.includes(laptop.id)}
                    onToggleCompare={() => toggleCompare(laptop.id)}
                    compareDisabled={compareIds.length >= MAX_COMPARE}
                  />
                ))}
              </AnimatePresence>
            </motion.div>
          ) : (
            <div className="rounded-[28px] bg-[var(--sb-surface)] border-[1.5px] border-[var(--sb-border-subtle)] p-10 sm:p-14 text-center flex flex-col items-center">
              <div className="w-14 h-14 rounded-[18px] bg-[#0B1013] text-[#5CE1E6] border border-[#5CE1E6]/40 flex items-center justify-center mb-4">
                <PackageSearch className="w-7 h-7" />
              </div>
              <h2 className="font-heading font-black text-xl uppercase text-[var(--sb-text)] mb-2">
                No se encontraron equipos
              </h2>
              <p className="text-sm text-[var(--sb-text-muted)] max-w-md mb-6">
                Prueba ajustando los filtros o el término de búsqueda para ver más opciones disponibles.
              </p>
              <button
                type="button"
                onClick={clearAllFilters}
                className="px-6 py-3 rounded-[16px] bg-[#5CE1E6] text-[#0B1013] font-heading font-black text-xs uppercase tracking-wider hover:bg-[#49d3d8] transition-colors cursor-pointer"
              >
                Limpiar filtros
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Modal de Equipo (Lazy) */}
      <Suspense fallback={null}>
        {selectedLaptop && (
          <LaptopModal
            key={selectedLaptop.id}
            laptop={selectedLaptop}
            isOpen={!!selectedLaptop}
            onClose={handleCloseLaptop}
          />
        )}
      </Suspense>

      {/* Barra flotante Comparador */}
      <CompareBar
        items={compareItems}
        getImage={getLaptopImage}
        max={MAX_COMPARE}
        canCompare={compareIds.length >= 2}
        onCompare={() => setCompareOpen(true)}
        onClear={clearCompare}
      />

      {/* Modal Comparador (Lazy) */}
      <Suspense fallback={null}>
        {compareOpen && (
          <CompareModal
            items={compareItems}
            fields={compareFields}
            getImage={getLaptopImage}
            bench={{ label: 'Benchmark', get: (l) => cpuBenchmarkScore(l.cpu) }}
            title="Comparar equipos"
            onClose={() => setCompareOpen(false)}
            onRemove={removeFromCompare}
          />
        )}
      </Suspense>
    </div>
  );
}
