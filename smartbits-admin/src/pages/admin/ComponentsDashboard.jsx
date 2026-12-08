import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { collection, onSnapshot, query, orderBy, deleteDoc, doc, addDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import {
  PlusCircle, Edit, Trash2, Loader2, FileText, MoreVertical,
  Flame, Copy, Banknote, X, SlidersHorizontal, Search
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import GastosAdicionalesModal from '../../components/GastosAdicionalesModal';
import OfertaModal from '../../components/OfertaModal';
import ActionSheet from '../../components/ui/ActionSheet';
import ResponsiveSheet from '../../components/ui/ResponsiveSheet';
import { tieneEnvioPagado, tienePagoExtra, getCostoTotal } from '../../utils/costos';

export default function ComponentsDashboard() {
  const navigate = useNavigate();
  const [components, setComponents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState(null);
  const [duplicatingId, setDuplicatingId] = useState(null);
  const [filterDisp, setFilterDisp] = useState('Todas');
  const [filterTipo, setFilterTipo] = useState('Todos');
  const [filterBorrador, setFilterBorrador] = useState('Todos');
  const [filterOfertasOnly, setFilterOfertasOnly] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [priceSort, setPriceSort] = useState('asc');
  const [selectedIds, setSelectedIds] = useState([]);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [mobileActionComp, setMobileActionComp] = useState(null);

  // Parámetro de URL para resaltar / localizar componente desde Compras u otros módulos
  const [searchParams, setSearchParams] = useSearchParams();
  const highlightParam = searchParams.get('highlight');
  const [highlightedId, setHighlightedId] = useState(null);
  const handledHighlightRef = useRef(null);

  // Modales y menús
  const [showDeleteModal, setShowDeleteModal] = useState({ show: false, ids: [], names: '' });
  const [gastosModalComponent, setGastosModalComponent] = useState(null);
  const [bulkGastosModalOpen, setBulkGastosModalOpen] = useState(false);
  const [modalOferta, setModalOferta] = useState({ open: false, item: null });
  const [activeMenu, setActiveMenu] = useState(null);

  useEffect(() => {
    const q = query(collection(db, 'componentes'), orderBy('nombre'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      setComponents(data);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Auto-scroll, selección y resaltado cuando se navega con ?highlight=ID desde Compras
  useEffect(() => {
    if (!highlightParam || loading || components.length === 0) return;
    if (handledHighlightRef.current === highlightParam) return;

    const target = components.find(c => c.id === highlightParam);
    if (target) {
      handledHighlightRef.current = highlightParam;

      // Limpiar filtros para garantizar que el componente esté visible
      setFilterDisp('Todas');
      setFilterTipo('Todos');
      setFilterBorrador('Todos');
      setFilterOfertasOnly(false);
      setSearchTerm('');

      // Seleccionar el componente
      setSelectedIds([highlightParam]);
      setHighlightedId(highlightParam);

      // Desplazamiento suave hacia el componente
      const scrollToTarget = (attempt = 0) => {
        const el = document.getElementById(`comp-${highlightParam}`) ||
          document.querySelector(`[data-comp-id="${highlightParam}"]`);

        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else if (attempt < 8) {
          setTimeout(() => scrollToTarget(attempt + 1), 120);
        }
      };

      setTimeout(() => scrollToTarget(0), 100);

      const timer = setTimeout(() => {
        setHighlightedId(null);
      }, 7000);

      return () => clearTimeout(timer);
    }
  }, [highlightParam, loading, components]);

  const toggleActionMenu = (comp, e) => {
    e.stopPropagation();
    if (activeMenu?.id === comp.id) {
      setActiveMenu(null);
    } else {
      const rect = e.currentTarget.getBoundingClientRect();
      setActiveMenu({ id: comp.id, comp, rect });
    }
  };

  const closeActionMenu = () => setActiveMenu(null);

  useEffect(() => {
    if (!activeMenu) return;

    const handleClickOutside = (e) => {
      if (e.target.closest('#actions-dropdown-menu')) return;
      setActiveMenu(null);
    };

    const handleScroll = () => {
      setActiveMenu(null);
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setActiveMenu(null);
    };

    window.addEventListener('click', handleClickOutside);
    window.addEventListener('resize', handleScroll);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('click', handleClickOutside);
      window.removeEventListener('resize', handleScroll);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeMenu]);

  const handleDeleteClick = (id, nombre) => {
    setShowDeleteModal({ show: true, ids: [id], names: nombre });
  };

  const handleBulkDeleteClick = () => {
    const names = filteredComponents
      .filter(c => selectedIds.includes(c.id))
      .map(c => c.nombre)
      .join(', ');
    setShowDeleteModal({ show: true, ids: selectedIds, names });
  };

  const confirmDelete = async () => {
    const ids = showDeleteModal.ids;
    const estadosActivos = ['Disponible', 'Coming soon'];
    const bloqueados = components.filter(
      c => ids.includes(c.id) && estadosActivos.includes(c.disponibilidad) && getCostoTotal(c) > 0
    );
    if (bloqueados.length > 0) {
      const nombres = bloqueados.map(c => `${c.nombre || ''} ($${getCostoTotal(c).toFixed(2)})`.trim()).join(', ');
      alert(
        `Eliminación bloqueada para proteger el cuadre contable:\n\n` +
        `Los siguientes componentes están en inventario activo con costo > $0: ${nombres}.\n\n` +
        `Para eliminarlos sin descuadrar Activos vs Patrimonio, primero revierte su compra/pagos desde edición o Finanzas (Movimientos) hasta dejar su costo en $0.`
      );
      setShowDeleteModal({ show: false, ids: [], names: '' });
      return;
    }

    setDeletingId(ids.length === 1 ? ids[0] : 'bulk');
    try {
      for (const id of ids) {
        await deleteDoc(doc(db, 'componentes', id));
      }
      setSelectedIds(prev => prev.filter(id => !ids.includes(id)));
    } catch (err) {
      alert('Error al eliminar: ' + err.message);
    } finally {
      setDeletingId(null);
      setShowDeleteModal({ show: false, ids: [], names: '' });
    }
  };

  const handleDuplicateComponents = async (targetIds) => {
    if (!targetIds || targetIds.length === 0) return;
    const isBulk = targetIds.length > 1;
    setDuplicatingId(isBulk ? 'bulk' : targetIds[0]);

    try {
      const itemsToDuplicate = components.filter(c => targetIds.includes(c.id));
      for (const comp of itemsToDuplicate) {
        const newComponentData = {
          nombre: comp.nombre || '',
          tipo: comp.tipo || 'RAM',
          marca: comp.marca || '',
          precio: comp.precio || 0,
          unidades: comp.unidades ?? 1,
          disponibilidad: comp.disponibilidad || 'Disponible',
          imagen: comp.imagen || '',
          imagenes: Array.isArray(comp.imagenes) ? [...comp.imagenes] : (comp.imagen ? [comp.imagen] : []),
          estado: comp.estado || { pantalla: comp.estadoPantalla ?? 10, carcasa: comp.estadoCarcasa ?? 9 },
          otros: comp.otros || '',
          borrador: Boolean(comp.borrador),
          en_oferta: Boolean(comp.en_oferta),
          precio_oferta: comp.precio_oferta || null,
          etiqueta_oferta: comp.etiqueta_oferta || '',
          descripcion: comp.descripcion || '',
          descripcion_personalizada: comp.descripcion_personalizada || '',
          generacion: comp.generacion || '',
          velocidad: comp.velocidad || '',
          capacidad: comp.capacidad || '',
          interfaz: comp.interfaz || '',
          tipo_ssd: comp.tipo_ssd || '',
          capacidad_bateria: comp.capacidad_bateria || '',
          ciclo: comp.ciclo || '',
          bluetooth: comp.bluetooth || '',
          fecha_compra: comp.fecha_compra || '',
          costo_compra: comp.costo_compra ?? 0,
          costo_total: comp.costo_total ?? 0,
          observaciones_compra: comp.observaciones_compra || '',
          pagos_compra: comp.pagos_compra || [],
          createdAt: new Date().toISOString()
        };

        await addDoc(collection(db, 'componentes'), newComponentData);
      }

      setSelectedIds(prev => prev.filter(id => !targetIds.includes(id)));
    } catch (err) {
      alert('Error al duplicar: ' + err.message);
    } finally {
      setDuplicatingId(null);
    }
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredComponents.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredComponents.map(c => c.id));
    }
  };

  const toggleSelect = (id) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const tipos = ['Todos', ...new Set(components.map(c => c.tipo).filter(Boolean))];

  const filteredComponents = components
    .filter(c => {
      const matchDisp = filterDisp === 'Todas' || c.disponibilidad === filterDisp;
      const matchTipo = filterTipo === 'Todos' || c.tipo === filterTipo;
      const isDraft = c.borrador === true || c.borrador === 'true';
      const matchBorrador = filterBorrador === 'Todos'
        ? true
        : filterBorrador === 'Borradores'
          ? isDraft
          : !isDraft;
      const matchOferta = !filterOfertasOnly || Boolean(c.en_oferta);
      const matchSearch = (c.nombre || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (c.marca || '').toLowerCase().includes(searchTerm.toLowerCase());
      return matchDisp && matchTipo && matchBorrador && matchOferta && matchSearch;
    })
    .sort((a, b) => {
      const dispOrder = { 'Disponible': 0, 'Coming soon': 1, 'No disponible': 2 };
      const dispA = dispOrder[a.disponibilidad] ?? 3;
      const dispB = dispOrder[b.disponibilidad] ?? 3;
      if (dispA !== dispB) return dispA - dispB;
      const getPrecioEfectivo = (item) => (item.en_oferta && Number(item.precio_oferta) > 0 ? Number(item.precio_oferta) : Number(item.precio) || 0);
      if (priceSort === 'asc') return getPrecioEfectivo(a) - getPrecioEfectivo(b);
      if (priceSort === 'desc') return getPrecioEfectivo(b) - getPrecioEfectivo(a);
      return 0;
    });

  const tipoBadgeColors = {
    RAM: 'bg-blue-100 text-blue-700',
    SSD: 'bg-green-100 text-green-700',
    Bateria: 'bg-amber-100 text-amber-700',
    Teclado: 'bg-purple-100 text-purple-700',
    Mouse: 'bg-pink-100 text-pink-700',
    OTROS: 'bg-slate-100 text-slate-700',
    Otros: 'bg-slate-100 text-slate-700',
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">

      {/* Banner de Componente Localizado */}
      {highlightedId && (
        <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900 shadow-sm animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-3 w-3 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-amber-500"></span>
            </span>
            <span className="font-medium">
              Componente localizado y seleccionado: <strong>{components.find(c => c.id === highlightedId)?.nombre || 'Componente'}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
            <button
              onClick={() => {
                const target = components.find(c => c.id === highlightedId);
                if (target) setSearchTerm(target.nombre);
              }}
              className="px-2.5 py-1 text-xs font-bold text-amber-900 bg-amber-200/80 hover:bg-amber-300/80 border border-amber-300 rounded-lg transition"
              title="Filtrar la tabla para mostrar solo este componente"
            >
              Aislar con filtro
            </button>
            <button
              onClick={() => {
                setHighlightedId(null);
                searchParams.delete('highlight');
                setSearchParams(searchParams, { replace: true });
              }}
              className="p-1 text-amber-700 hover:bg-amber-200/60 rounded-lg transition"
              title="Cerrar aviso"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* 1. Header Principal */}
      <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3 sm:gap-4 bg-white p-4 sm:p-6 rounded-2xl border border-gray-200/80 shadow-xs">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">Inventario de Componentes</h1>
          <p className="text-gray-500 text-xs font-medium mt-1">
            {loading ? 'Cargando componentes...' : `${filteredComponents.length} de ${components.length} componentes mostrados`}
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <Link
            to="/admin/components/new"
            className="w-full sm:w-auto justify-center min-h-[44px] bg-purple-600 hover:bg-purple-700 text-white px-4 py-2.5 rounded-xl font-bold transition-all flex items-center gap-2 shadow-sm text-sm"
          >
            <PlusCircle className="w-4 h-4 shrink-0" />
            Añadir Componente
          </Link>
        </div>
      </div>

      {/* 2. Filtros y Búsqueda */}
      <div className="bg-white rounded-2xl shadow-xs border border-gray-200/80 overflow-hidden">
        {!loading && components.length > 0 && (() => {
          const activeFilterCount =
            (filterTipo !== 'Todos' ? 1 : 0) +
            (filterBorrador !== 'Todos' ? 1 : 0) +
            (filterDisp !== 'Todas' ? 1 : 0) +
            (priceSort !== 'asc' ? 1 : 0);

          return (
            <div className="bg-gray-50/60 dark:bg-gray-900 border-b border-gray-200/80 dark:border-gray-800 p-3.5 sm:px-6 sm:py-4 space-y-3">
              {/* Fila principal: Buscador + botón Filtros (móvil) + Solo Ofertas */}
              <div className="flex flex-col md:flex-row md:flex-wrap md:items-end gap-3 md:gap-4">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <div className="flex flex-col flex-1 min-w-0">
                    <label className="hidden md:block text-xs font-semibold text-gray-400 uppercase mb-1.5 tracking-wider">Buscar</label>
                    <div className="relative">
                      <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Buscar: Kingston, DDR4, SSD..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 md:py-1.5 bg-white border border-gray-200 rounded-xl md:rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-purple-500 outline-none transition-all"
                      />
                    </div>
                  </div>

                  {/* Botón toggle de filtros en móvil */}
                  <button
                    type="button"
                    onClick={() => setShowMobileFilters(prev => !prev)}
                    className={`md:hidden min-h-[44px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                      showMobileFilters || activeFilterCount > 0
                        ? 'bg-purple-600 text-white border-purple-600'
                        : 'bg-white text-gray-700 border-gray-200'
                    }`}
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                    <span>Filtros</span>
                    {activeFilterCount > 0 && (
                      <span className="px-1.5 py-0.5 text-[10px] font-extrabold rounded-full bg-white/20 text-white">
                        {activeFilterCount}
                      </span>
                    )}
                  </button>
                </div>

                {/* Selects: siempre visibles en md+, desplegables en móvil */}
                <div className={`${showMobileFilters ? 'grid' : 'hidden'} md:contents grid-cols-2 gap-2.5`}>
                  <div className="flex flex-col min-w-0">
                    <label className="text-xs font-semibold text-gray-400 uppercase mb-1 tracking-wider">Tipo</label>
                    <select
                      value={filterTipo}
                      onChange={(e) => setFilterTipo(e.target.value)}
                      className="w-full px-3 py-2 md:py-1.5 bg-white border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-purple-500 outline-none transition-all"
                    >
                      {tipos.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>

                  <div className="flex flex-col min-w-0">
                    <label className="text-xs font-semibold text-gray-400 uppercase mb-1 tracking-wider">Estado</label>
                    <select
                      value={filterBorrador}
                      onChange={(e) => setFilterBorrador(e.target.value)}
                      className="w-full px-3 py-2 md:py-1.5 bg-white border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-purple-500 outline-none transition-all font-medium"
                    >
                      <option value="Todos">Todos ({components.length})</option>
                      <option value="Publicados">Publicados ({components.filter(c => !(c.borrador === true || c.borrador === 'true')).length})</option>
                      <option value="Borradores">Borradores ({components.filter(c => c.borrador === true || c.borrador === 'true').length})</option>
                    </select>
                  </div>

                  <div className="flex flex-col min-w-0">
                    <label className="text-xs font-semibold text-gray-400 uppercase mb-1 tracking-wider">Disponibilidad</label>
                    <select
                      value={filterDisp}
                      onChange={(e) => setFilterDisp(e.target.value)}
                      className="w-full px-3 py-2 md:py-1.5 bg-white border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-purple-500 outline-none"
                    >
                      <option value="Todas">Todas</option>
                      <option value="Disponible">Disponible</option>
                      <option value="Coming soon">Coming soon</option>
                      <option value="No disponible">No disponible</option>
                    </select>
                  </div>

                  <div className="flex flex-col min-w-0">
                    <label className="text-xs font-semibold text-gray-400 uppercase mb-1 tracking-wider">Precio</label>
                    <select
                      value={priceSort}
                      onChange={(e) => setPriceSort(e.target.value)}
                      className="w-full px-3 py-2 md:py-1.5 bg-white border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-purple-500 outline-none"
                    >
                      <option value="asc">Menor a mayor</option>
                      <option value="desc">Mayor a menor</option>
                    </select>
                  </div>
                </div>

                {/* Toggle Solo Ofertas */}
                <div className="flex items-center justify-between md:justify-start gap-2 md:pb-1">
                  <button
                    type="button"
                    onClick={() => setFilterOfertasOnly(!filterOfertasOnly)}
                    className={`min-h-[40px] md:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl md:rounded-lg text-xs font-bold border transition-colors cursor-pointer ${filterOfertasOnly
                        ? 'bg-orange-100 text-orange-800 border-orange-300'
                        : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                      }`}
                  >
                    <Flame className={`w-3.5 h-3.5 ${filterOfertasOnly ? 'text-orange-600 fill-orange-500' : 'text-gray-400'}`} />
                    <span>Solo Ofertas</span>
                  </button>

                  {/* Selector rápido de selección masiva en móvil */}
                  {filteredComponents.length > 0 && (
                    <label className="md:hidden inline-flex items-center gap-2 text-xs font-semibold text-gray-600 cursor-pointer select-none min-h-[40px] px-2">
                      <input
                        type="checkbox"
                        className="w-4 h-4 rounded border-gray-300 text-purple-600 focus:ring-purple-500 cursor-pointer"
                        checked={filteredComponents.length > 0 && selectedIds.length === filteredComponents.length}
                        onChange={toggleSelectAll}
                      />
                      <span>Seleccionar todos</span>
                    </label>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* 3. Lista de Componentes: Tarjetas en móvil (<768px) y Tabla en escritorio (>=768px) */}
        {loading ? (
          <div className="py-24 flex flex-col items-center gap-3 text-gray-400">
            <Loader2 className="w-8 h-8 animate-spin text-purple-600" />
            <p className="text-sm">Cargando inventario de componentes...</p>
          </div>
        ) : components.length === 0 ? (
          <div className="py-24 text-center text-gray-400">
            <p className="font-medium text-gray-500">No hay componentes registrados aún.</p>
            <Link to="/admin/components/new" className="mt-3 inline-block text-purple-600 hover:underline text-sm font-medium">
              Añade tu primer componente →
            </Link>
          </div>
        ) : (
          <>
            {/* Vista Tarjetas Móvil (md:hidden) */}
            <div className="md:hidden divide-y divide-gray-100 dark:divide-gray-800">
              {filteredComponents.map(comp => {
                const rawImg = comp.imagen || (comp.imagenes && comp.imagenes[0]);
                const finalSrc = (rawImg && rawImg !== '/default-laptop.png') ? rawImg : '/default-component.png';
                const isSelected = selectedIds.includes(comp.id);
                const isHighlighted = comp.id === highlightedId;
                const isBusy = duplicatingId === comp.id || deletingId === comp.id;

                return (
                  <div
                    key={comp.id}
                    id={`comp-mobile-${comp.id}`}
                    data-comp-id={comp.id}
                    className={`p-3.5 transition-colors ${
                      isHighlighted
                        ? 'bg-amber-100/80 ring-2 ring-inset ring-amber-500'
                        : isSelected
                          ? 'bg-purple-50/40 dark:bg-purple-950/25'
                          : ''
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <label className="pt-1 shrink-0 cursor-pointer flex items-center justify-center w-6 h-8">
                        <input
                          type="checkbox"
                          className="w-4 h-4 rounded border-gray-300 text-purple-600 focus:ring-purple-500 cursor-pointer"
                          checked={isSelected}
                          onChange={() => toggleSelect(comp.id)}
                          aria-label={`Seleccionar ${comp.nombre}`}
                        />
                      </label>

                      <div className="h-12 w-12 rounded-xl bg-gray-100 flex items-center justify-center p-1 shrink-0 border border-gray-200/60">
                        <img
                          src={finalSrc}
                          alt={comp.nombre}
                          onError={(e) => { e.target.onerror = null; e.target.src = '/default-component.png'; }}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="font-bold text-sm text-gray-900 leading-snug break-words">
                              {comp.nombre}
                            </h3>
                            <p className="text-xs text-gray-500 mt-0.5 truncate">
                              {comp.marca ? `${comp.marca} · ` : ''}{comp.tipo || 'General'}
                            </p>
                          </div>

                          {isBusy ? (
                            <div className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-purple-700 bg-purple-50 rounded-lg shrink-0">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            </div>
                          ) : (
                            <div className="flex items-center gap-1 shrink-0 -mr-1.5 -mt-1">
                              <Link
                                to={`/admin/components/edit/${comp.id}`}
                                aria-label={`Editar ${comp.nombre}`}
                                className="w-10 h-10 rounded-xl flex items-center justify-center text-gray-500 hover:text-purple-600 hover:bg-purple-50 transition-colors"
                              >
                                <Edit className="w-4 h-4" />
                              </Link>
                              <button
                                type="button"
                                onClick={() => setMobileActionComp(comp)}
                                aria-label={`Más opciones para ${comp.nombre}`}
                                className="w-10 h-10 rounded-xl flex items-center justify-center text-gray-600 hover:bg-gray-100 active:scale-95 transition-all cursor-pointer"
                              >
                                <MoreVertical className="w-5 h-5" />
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Badges */}
                        <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${tipoBadgeColors[comp.tipo] || 'bg-gray-100 text-gray-700'}`}>
                            {comp.tipo}
                          </span>
                          {(comp.borrador === true || comp.borrador === 'true') && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-300 uppercase tracking-wider">
                              Borrador
                            </span>
                          )}
                          {comp.en_oferta && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-black bg-orange-100 text-orange-800 border border-orange-300 uppercase tracking-wider">
                              <Flame className="w-2.5 h-2.5 text-orange-600 fill-orange-500" />
                              {comp.etiqueta_oferta?.trim() || 'Oferta'}
                            </span>
                          )}
                          {tieneEnvioPagado(comp) && (
                            <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-200 px-1.5 py-0.5 rounded-md inline-flex items-center gap-1">
                              <Banknote className="w-3 h-3" />
                              Envío
                            </span>
                          )}
                          {tienePagoExtra(comp) && (
                            <span className="text-[10px] font-bold text-blue-800 bg-blue-100 border border-blue-200 px-1.5 py-0.5 rounded-md inline-flex items-center gap-1">
                              <Banknote className="w-3 h-3" />
                              Extra
                            </span>
                          )}
                        </div>

                        {/* Fila inferior: Precio, Stock y Disponibilidad */}
                        <div className="mt-2.5 pt-2.5 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between gap-2 flex-wrap">
                          <div>
                            {comp.en_oferta && Number(comp.precio_oferta) > 0 ? (
                              <div className="flex items-baseline gap-1.5">
                                <span className="font-extrabold text-orange-600 text-base tabular-nums">${comp.precio_oferta}</span>
                                <span className="text-xs text-gray-400 line-through tabular-nums">${comp.precio}</span>
                              </div>
                            ) : (
                              <span className="font-extrabold text-gray-900 text-base tabular-nums">${comp.precio}</span>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            <span className={`inline-flex items-center justify-center px-2 py-0.5 rounded-full text-xs font-bold tabular-nums ${(comp.unidades || 0) > 5
                                ? 'bg-green-100 text-green-700'
                                : (comp.unidades || 0) > 0
                                  ? 'bg-amber-100 text-amber-700'
                                  : 'bg-red-100 text-red-700'
                              }`}>
                              Stock: {comp.unidades ?? 0}
                            </span>

                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${comp.disponibilidad === 'Disponible'
                                ? 'bg-green-100 text-green-700'
                                : comp.disponibilidad === 'Coming soon'
                                  ? 'bg-amber-100 text-amber-700'
                                  : 'bg-red-100 text-red-700'
                              }`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${comp.disponibilidad === 'Disponible'
                                  ? 'bg-emerald-500'
                                  : comp.disponibilidad === 'Coming soon'
                                    ? 'bg-amber-500'
                                    : 'bg-rose-500'
                                }`} />
                              {comp.disponibilidad}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Vista Tabla Escritorio (hidden md:block) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50/80 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 text-gray-500 dark:text-gray-400 text-xs uppercase tracking-wider">
                  <th className="px-6 py-4 w-10">
                    <input
                      type="checkbox"
                      className="w-4 h-4 rounded border-gray-300 dark:border-gray-700 text-purple-600 focus:ring-purple-500 cursor-pointer"
                      checked={filteredComponents.length > 0 && selectedIds.length === filteredComponents.length}
                      onChange={toggleSelectAll}
                    />
                  </th>
                  <th className="px-6 py-4 font-semibold">Componente</th>
                  <th className="px-6 py-4 font-semibold">Tipo</th>
                  <th className="px-6 py-4 font-semibold">Marca</th>
                  <th className="px-6 py-4 font-semibold">Precio</th>
                  <th className="px-6 py-4 font-semibold text-center">Stock</th>
                  <th className="px-6 py-4 font-semibold">Disponibilidad</th>
                  <th className="px-6 py-4 font-semibold text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredComponents.map(comp => (
                  <tr
                    key={comp.id}
                    id={`comp-${comp.id}`}
                    data-comp-id={comp.id}
                    className={`transition-all duration-500 ${
                      comp.id === highlightedId
                        ? 'bg-amber-100/90 ring-2 ring-inset ring-amber-500 font-semibold shadow-md'
                        : selectedIds.includes(comp.id)
                          ? 'bg-purple-50/30'
                          : 'hover:bg-gray-50/60'
                    }`}
                  >
                    <td className="px-6 py-4">
                      <input
                        type="checkbox"
                        className="w-4 h-4 rounded border-gray-300 text-purple-600 focus:ring-purple-500 cursor-pointer"
                        checked={selectedIds.includes(comp.id)}
                        onChange={() => toggleSelect(comp.id)}
                      />
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-4">
                        <div className="h-12 w-12 rounded-xl bg-gray-100 flex items-center justify-center p-1 shrink-0 border border-gray-200/60">
                          {(() => {
                            const rawImg = comp.imagen || (comp.imagenes && comp.imagenes[0]);
                            const finalSrc = (rawImg && rawImg !== '/default-laptop.png') ? rawImg : '/default-component.png';
                            return (
                              <img
                                src={finalSrc}
                                alt={comp.nombre}
                                onError={(e) => { e.target.onerror = null; e.target.src = '/default-component.png'; }}
                                className="max-h-full max-w-full object-contain"
                              />
                            );
                          })()}
                        </div>
                        <div>
                          <div className="font-semibold text-gray-900 line-clamp-1 flex items-center gap-2">
                            <span>{comp.nombre}</span>
                            {(comp.borrador === true || comp.borrador === 'true') && (
                              <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-amber-100 text-amber-800 border border-amber-300 uppercase tracking-wider">
                                Borrador
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${tipoBadgeColors[comp.tipo] || 'bg-gray-100 text-gray-700'}`}>
                              {comp.tipo}
                            </span>
                            {comp.en_oferta && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-black bg-orange-100 text-orange-800 border border-orange-300 uppercase tracking-wider">
                                <Flame className="w-2.5 h-2.5 text-orange-600 fill-orange-500" />
                                {comp.etiqueta_oferta?.trim() || 'Oferta'}
                              </span>
                            )}
                            {tieneEnvioPagado(comp) && (
                              <span
                                className="text-[10px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-200 px-1.5 py-0.5 rounded-md shrink-0 flex items-center gap-1"
                                title="Envío pagado y registrado"
                              >
                                <Banknote className="w-3 h-3" />
                                Envío
                              </span>
                            )}
                            {tienePagoExtra(comp) && (
                              <span
                                className="text-[10px] font-bold text-blue-800 bg-blue-100 border border-blue-200 px-1.5 py-0.5 rounded-md shrink-0 flex items-center gap-1"
                                title="Gasto extra registrado"
                              >
                                <Banknote className="w-3 h-3" />
                                Extra
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-6 py-4">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${tipoBadgeColors[comp.tipo] || 'bg-gray-100 text-gray-700'}`}>
                        {comp.tipo}
                      </span>
                    </td>

                    <td className="px-6 py-4 text-xs font-medium text-gray-700">
                      {comp.marca || '—'}
                    </td>

                    <td className="px-6 py-4">
                      {comp.en_oferta && Number(comp.precio_oferta) > 0 ? (
                        <div className="flex flex-col">
                          <div className="flex items-center gap-1.5">
                            <span className="font-extrabold text-orange-600 text-sm sm:text-base">${comp.precio_oferta}</span>
                            <span className="text-xs text-gray-400 line-through">${comp.precio}</span>
                          </div>
                          <span className="inline-block mt-0.5 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-orange-800 bg-orange-100 rounded border border-orange-200 w-fit">
                            {comp.etiqueta_oferta?.trim() || `-${Math.round(((Number(comp.precio) - Number(comp.precio_oferta)) / Number(comp.precio)) * 100)}% OFF`}
                          </span>
                        </div>
                      ) : (
                        <div className="font-bold text-gray-900">${comp.precio}</div>
                      )}
                    </td>

                    <td className="px-6 py-4 text-center">
                      <span className={`inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-full text-xs font-bold ${(comp.unidades || 0) > 5
                          ? 'bg-green-100 text-green-700'
                          : (comp.unidades || 0) > 0
                            ? 'bg-amber-100 text-amber-700'
                            : 'bg-red-100 text-red-700'
                        }`}>
                        {comp.unidades ?? 0}
                      </span>
                    </td>

                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${comp.disponibilidad === 'Disponible'
                          ? 'bg-green-100 text-green-700'
                          : comp.disponibilidad === 'Coming soon'
                            ? 'bg-amber-100 text-amber-700'
                            : 'bg-red-100 text-red-700'
                        }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${comp.disponibilidad === 'Disponible'
                            ? 'bg-emerald-500'
                            : comp.disponibilidad === 'Coming soon'
                              ? 'bg-amber-500'
                              : 'bg-rose-500'
                          }`} />
                        {comp.disponibilidad}
                      </span>
                    </td>

                    {/* Botones de Acción */}
                    <td className="px-6 py-4 text-right">
                      {duplicatingId === comp.id ? (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-purple-700 bg-purple-50 rounded-lg">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-600" />
                          <span className="hidden sm:inline">Duplicando...</span>
                        </div>
                      ) : deletingId === comp.id ? (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 rounded-lg">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-red-600" />
                          <span className="hidden sm:inline">Eliminando...</span>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-1.5">
                          <Link
                            to={`/admin/components/edit/${comp.id}`}
                            className="p-1.5 text-gray-400 hover:text-purple-600 hover:bg-purple-50 transition-colors rounded-lg hidden sm:inline-flex"
                            title="Editar componente"
                          >
                            <Edit className="w-4 h-4" />
                          </Link>
                          <button
                            type="button"
                            onClick={(e) => toggleActionMenu(comp, e)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-xl border transition-all ${activeMenu?.id === comp.id
                                ? 'bg-purple-50 text-purple-700 border-purple-300 shadow-2xs ring-2 ring-purple-500/20'
                                : 'text-gray-700 bg-white hover:bg-gray-50 border-gray-200 hover:border-gray-300 shadow-2xs'
                              }`}
                            title="Menú de opciones"
                          >
                            <span className="hidden md:inline font-bold">Opciones</span>
                            <MoreVertical className="w-3.5 h-3.5 text-gray-500" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </>
        )}
      </div>

      {/* 4. Dock Flotante de Acciones Masivas */}
      {selectedIds.length > 0 && (
        <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6 left-1/2 -translate-x-1/2 z-40 bg-gray-950/95 backdrop-blur-md text-white px-3.5 sm:px-5 py-2.5 sm:py-3 rounded-2xl shadow-2xl border border-gray-800 flex items-center justify-between gap-2 sm:gap-4 w-[calc(100%-1.5rem)] sm:w-auto max-w-md animate-in fade-in slide-in-from-bottom-4 duration-200">
          <div className="flex items-center gap-1.5 pr-2 border-r border-gray-800 shrink-0">
            <span className="w-2 h-2 rounded-full bg-purple-400 animate-pulse" />
            <span className="text-xs font-bold">
              {selectedIds.length} <span className="hidden sm:inline">seleccionado{selectedIds.length !== 1 ? 's' : ''}</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              onClick={() => setBulkGastosModalOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors shadow-sm"
              title="Agregar gastos de envío o extras a los seleccionados"
            >
              <Banknote className="w-3.5 h-3.5" />
              <span>Extras</span>
            </button>

            <button
              onClick={() => handleDuplicateComponents(selectedIds)}
              disabled={duplicatingId !== null}
              className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition-colors disabled:opacity-50"
            >
              {duplicatingId === 'bulk' || (selectedIds.length === 1 && duplicatingId === selectedIds[0]) ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>Duplicar</span>
            </button>

            <button
              onClick={handleBulkDeleteClick}
              disabled={deletingId !== null}
              className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition-colors disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Eliminar</span>
            </button>

            <button
              onClick={() => setSelectedIds([])}
              className="p-1.5 text-gray-400 hover:text-white rounded-lg transition-colors ml-0.5"
              title="Deseleccionar todos"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* 5. Modal de Gastos Adicionales / Envío Reutilizado */}
      {(gastosModalComponent || bulkGastosModalOpen) && (
        <GastosAdicionalesModal
          items={bulkGastosModalOpen ? components.filter(c => selectedIds.includes(c.id)) : undefined}
          item={!bulkGastosModalOpen ? (components.find(c => c.id === gastosModalComponent?.id) || gastosModalComponent) : undefined}
          collectionName="componentes"
          onClose={() => {
            setGastosModalComponent(null);
            setBulkGastosModalOpen(false);
          }}
          onSuccess={() => {
            setSelectedIds([]);
          }}
        />
      )}

      {/* 6. Modal Reutilizable de Ofertas */}
      <OfertaModal
        open={modalOferta.open}
        item={modalOferta.item}
        collectionName="componentes"
        onClose={() => setModalOferta({ open: false, item: null })}
      />

      {/* 7. Modal de Confirmación de Eliminación (ResponsiveSheet) */}
      <ResponsiveSheet
        open={showDeleteModal.show}
        onClose={() => setShowDeleteModal({ show: false, ids: [], names: '' })}
        title={showDeleteModal.ids.length === 1 ? '¿Eliminar componente?' : '¿Eliminar selección?'}
        icon={Trash2}
        size="sm"
        zIndexClass="z-[100]"
        footer={
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setShowDeleteModal({ show: false, ids: [], names: '' })}
              className="flex-1 min-h-[44px] px-4 py-2.5 bg-gray-200/80 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-white font-bold rounded-xl transition-colors text-sm cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={confirmDelete}
              disabled={deletingId !== null}
              className="flex-1 min-h-[44px] px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl transition-colors flex items-center justify-center gap-2 shadow-sm text-sm cursor-pointer disabled:opacity-50"
            >
              {deletingId !== null && <Loader2 className="w-4 h-4 animate-spin" />}
              {showDeleteModal.ids.length === 1 ? 'Sí, eliminar' : 'Sí, eliminar todos'}
            </button>
          </div>
        }
      >
        <p className="text-gray-600 dark:text-gray-400 text-sm mb-4 leading-relaxed">
          Estás a punto de eliminar {showDeleteModal.ids.length === 1 ? 'un componente' : `${showDeleteModal.ids.length} componentes`}.
          Esta acción es permanente y no se podrá recuperar.
        </p>

        <div className="bg-gray-50 dark:bg-gray-800/60 rounded-xl p-3.5 max-h-36 overflow-y-auto border border-gray-200/70 dark:border-gray-700 text-xs">
          <p className="font-bold text-gray-400 uppercase tracking-widest mb-1">Elementos:</p>
          <p className="text-gray-800 dark:text-white font-medium leading-normal">{showDeleteModal.names}</p>
        </div>
      </ResponsiveSheet>

      {/* ActionSheet Móvil de Componente */}
      <ActionSheet
        open={Boolean(mobileActionComp)}
        onClose={() => setMobileActionComp(null)}
        title={mobileActionComp?.nombre || 'Opciones'}
        actions={mobileActionComp ? [
          {
            key: 'edit',
            label: 'Editar componente',
            icon: Edit,
            onClick: () => navigate(`/admin/components/edit/${mobileActionComp.id}`),
          },
          {
            key: 'offer',
            label: mobileActionComp.en_oferta ? 'Editar oferta' : 'Poner en oferta',
            badge: mobileActionComp.en_oferta ? 'Activa' : null,
            icon: Flame,
            onClick: () => setModalOferta({ open: true, item: mobileActionComp }),
          },
          {
            key: 'duplicate',
            label: 'Duplicar componente',
            icon: Copy,
            disabled: duplicatingId === mobileActionComp.id || duplicatingId === 'bulk',
            onClick: () => handleDuplicateComponents([mobileActionComp.id]),
          },
          {
            key: 'gastos',
            label: 'Gastos / Envío',
            icon: Banknote,
            onClick: () => setGastosModalComponent(mobileActionComp),
          },
          {
            key: 'delivery',
            label: 'Nota de entrega',
            icon: FileText,
            onClick: () => navigate(`/admin/components/delivery/${mobileActionComp.id}`),
          },
          {
            key: 'delete',
            label: 'Eliminar componente',
            icon: Trash2,
            variant: 'danger',
            disabled: deletingId === mobileActionComp.id || deletingId === 'bulk',
            onClick: () => handleDeleteClick(mobileActionComp.id, mobileActionComp.nombre),
          },
        ] : []}
      />

      {/* 8. Dropdown Flotante de Acciones (Portal en document.body) */}
      {activeMenu && createPortal(
        <div
          id="actions-dropdown-menu"
          style={{
            position: 'fixed',
            zIndex: 9999,
            width: '230px',
            maxWidth: 'calc(100vw - 24px)',
            right: `${Math.max(12, window.innerWidth - activeMenu.rect.right)}px`,
            ...(window.innerHeight - activeMenu.rect.bottom < 280 && activeMenu.rect.top > 280
              ? { bottom: `${window.innerHeight - activeMenu.rect.top + 6}px` }
              : { top: `${activeMenu.rect.bottom + 6}px` })
          }}
          className="bg-white rounded-2xl shadow-2xl border border-gray-200/90 py-1.5 text-xs text-gray-700 animate-in fade-in zoom-in-95 duration-100 overflow-hidden select-none"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-3.5 py-2 bg-gray-50/80 dark:bg-gray-900 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between gap-2">
            <span className="font-bold text-gray-400 uppercase text-[10px] tracking-wider shrink-0">
              Opciones
            </span>
            <span className="text-[11px] font-bold text-gray-800 truncate" title={activeMenu.comp.nombre}>
              {activeMenu.comp.nombre}
            </span>
          </div>

          <div className="p-1 space-y-0.5">
            <Link
              to={`/admin/components/edit/${activeMenu.comp.id}`}
              onClick={closeActionMenu}
              className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-purple-50 text-gray-700 hover:text-purple-700 font-semibold transition-colors"
            >
              <Edit className="w-4 h-4 text-purple-600 shrink-0" />
              <span>Editar componente</span>
            </Link>

            <button
              type="button"
              onClick={() => {
                const comp = activeMenu.comp;
                closeActionMenu();
                setModalOferta({ open: true, item: comp });
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl font-semibold transition-colors text-left ${activeMenu.comp.en_oferta
                  ? 'bg-orange-50 text-orange-800 hover:bg-orange-100'
                  : 'hover:bg-orange-50 text-gray-700 hover:text-orange-700'
                }`}
            >
              <div className="flex items-center gap-2.5">
                <Flame className={`w-4 h-4 shrink-0 ${activeMenu.comp.en_oferta ? 'text-orange-600 fill-orange-500' : 'text-orange-500'}`} />
                <span>{activeMenu.comp.en_oferta ? 'Editar oferta' : 'Poner en oferta'}</span>
              </div>
              {activeMenu.comp.en_oferta && (
                <span className="text-[9px] font-black bg-orange-200 text-orange-900 px-1.5 py-0.5 rounded-full">
                  Activa
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                const id = activeMenu.comp.id;
                closeActionMenu();
                handleDuplicateComponents([id]);
              }}
              disabled={duplicatingId === activeMenu.comp.id || duplicatingId === 'bulk'}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-purple-50 text-gray-700 hover:text-purple-700 font-semibold transition-colors text-left disabled:opacity-50"
            >
              <Copy className="w-4 h-4 text-purple-600 shrink-0" />
              <span>Duplicar componente</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const comp = activeMenu.comp;
                closeActionMenu();
                setGastosModalComponent(comp);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-emerald-50 text-gray-700 hover:text-emerald-700 font-semibold transition-colors text-left"
            >
              <Banknote className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Gastos / Envío</span>
            </button>

            <Link
              to={`/admin/components/delivery/${activeMenu.comp.id}`}
              onClick={closeActionMenu}
              className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-teal-50 text-gray-700 hover:text-teal-700 font-semibold transition-colors"
            >
              <FileText className="w-4 h-4 text-teal-600 shrink-0" />
              <span>Nota de entrega</span>
            </Link>
          </div>

          <div className="h-px bg-gray-100 my-1" />

          <div className="p-1">
            <button
              type="button"
              onClick={() => {
                const comp = activeMenu.comp;
                closeActionMenu();
                handleDeleteClick(comp.id, comp.nombre);
              }}
              disabled={deletingId === activeMenu.comp.id || deletingId === 'bulk'}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-rose-50 text-rose-600 hover:text-rose-700 font-semibold transition-colors text-left disabled:opacity-50"
            >
              <Trash2 className="w-4 h-4 text-rose-600 shrink-0" />
              <span>Eliminar componente</span>
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
