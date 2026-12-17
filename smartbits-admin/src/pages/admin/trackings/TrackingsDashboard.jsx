import { useState, useEffect } from 'react';
import { 
  collection, onSnapshot, query, orderBy, deleteDoc, doc, updateDoc, serverTimestamp, writeBatch 
} from 'firebase/firestore';
import { db } from '../../../firebase';
import { 
  Truck, Plus, Search, Filter, ExternalLink, Edit, Trash2, 
  AlertCircle, CheckCircle2, Clock, MapPin, Package, Laptop, 
  Box, ArrowRight, DollarSign, Calendar, ChevronDown, RefreshCw, X, ShieldAlert, Sparkles,
  Chrome, Download
} from 'lucide-react';
import { 
  COURIERS_USA, COURIERS_VZLA, ESTADOS_TRACKING, 
  getEstadoConfig, getCourierUsaConfig, getCourierVzlaConfig, 
  getTrackingUrlUsa, getTrackingUrlVzla,
  normalizarEstadoTracking, esEstadoEntregado, formatTrackingDate
} from '../../../utils/couriers';
import TrackingModal from './TrackingModal';
import { sincronizarTrackingsConCouriers } from '../../../services/trackingService';
import ExtensionInstallModal from '../../../components/ExtensionInstallModal';
import ResponsiveSheet from '../../../components/ui/ResponsiveSheet';

export default function TrackingsDashboard() {
  const [trackings, setTrackings] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filtros y búsqueda
  const [searchTerm, setSearchTerm] = useState('');
  const [filterEstado, setFilterEstado] = useState('todos');
  const [filterCourierVzla, setFilterCourierVzla] = useState('todos');
  const [filterPrealerta, setFilterPrealerta] = useState('todos'); // 'todos' | 'prealertado' | 'pendiente'

  // Modales y Errores
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedTracking, setSelectedTracking] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState({ open: false, id: null, title: '' });
  const [permissionError, setPermissionError] = useState(false);
  const [showExtensionModal, setShowExtensionModal] = useState(false);

  // Sincronización inteligente de couriers
  const [syncingCouriers, setSyncingCouriers] = useState(false);
  const [syncCourierProgress, setSyncCourierProgress] = useState('');
  const [syncCourierNotification, setSyncCourierNotification] = useState('');

  // Colecciones complementarias para propagación
  const [compras, setCompras] = useState([]);
  const [laptops, setLaptops] = useState([]);
  const [componentes, setComponentes] = useState([]);

  // Carga en tiempo real de Firestore
  useEffect(() => {
    const unsubCompras = onSnapshot(collection(db, 'compras_ebay'), snap => {
      setCompras(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }, () => {});

    const unsubLaptops = onSnapshot(collection(db, 'laptops'), snap => {
      setLaptops(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }, () => {});

    const unsubComponentes = onSnapshot(collection(db, 'componentes'), snap => {
      setComponentes(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }, () => {});
    const q = query(collection(db, 'trackings'), orderBy('fecha_actualizacion', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(d => ({
        id: d.id,
        ...d.data()
      }));
      setTrackings(docs);
      setLoading(false);
      setPermissionError(false);
    }, (error) => {
      console.warn('Advertencia en escucha de trackings con orderBy:', error);
      if (error.code === 'permission-denied') {
        setPermissionError(true);
        setLoading(false);
        return;
      }
      // Fallback sin orderBy por si falta el índice
      const qFallback = query(collection(db, 'trackings'));
      onSnapshot(qFallback, (snap) => {
        const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        setTrackings(docs);
        setLoading(false);
        setPermissionError(false);
      }, (errFallback) => {
        console.error('Error escuchando trackings:', errFallback);
        if (errFallback.code === 'permission-denied') {
          setPermissionError(true);
        }
        setLoading(false);
      });
    });

    return () => {
      unsubCompras();
      unsubLaptops();
      unsubComponentes();
      unsubscribe();
    };
  }, []);

  const handleSyncCouriers = async () => {
    if (syncingCouriers) return;
    setSyncingCouriers(true);
    setSyncCourierProgress('Iniciando rastreo...');

    try {
      const res = await sincronizarTrackingsConCouriers({
        db,
        trackings,
        compras,
        laptops,
        componentes,
        onProgress: (current, total, msg) => {
          setSyncCourierProgress(`${current}/${total} - ${msg}`);
        }
      });

      const vzlaCount = res.vzlaDetectados.length;
      const tallerCount = res.entregadosTaller.length;
      const corregidosCount = (res.corregidosTaller || []).length;

      if (vzlaCount > 0 || tallerCount > 0 || corregidosCount > 0) {
        const partes = [];
        if (vzlaCount > 0) partes.push(`🎉 ${vzlaCount} nueva(s) guía(s) VZLA detectada(s)`);
        if (tallerCount > 0) partes.push(`🛠️ ${tallerCount} paquete(s) pasaron a taller`);
        if (corregidosCount > 0) partes.push(`🔄 ${corregidosCount} paquete(s) corregido(s) de taller a tránsito`);
        const msg = partes.join(' • ');
        setSyncCourierNotification(msg);
        setTimeout(() => setSyncCourierNotification(''), 10000);
      } else if (res.errores && res.errores.length > 0) {
        setSyncCourierNotification(`⚠️ No se pudo conectar con los couriers (Liberty / Zoom): ${res.errores[0].error}`);
        setTimeout(() => setSyncCourierNotification(''), 9000);
      } else {
        setSyncCourierNotification(`✓ Rastreo completado: Todos los paquetes (${res.totalProcesados}) están sincronizados.`);
        setTimeout(() => setSyncCourierNotification(''), 6000);
      }
    } catch (err) {
      console.error('Error sincronizando couriers:', err);
      alert('Error en sincronización de rastreo: ' + err.message);
    } finally {
      setSyncingCouriers(false);
      setSyncCourierProgress('');
    }
  };

  // KPIs
  const totalTodos = trackings.filter(t => t.estado !== 'ya_recogido').length;
  const totalSinPrealertar = trackings.filter(t => !t.prealertado && t.estado !== 'ya_recogido').length;
  const totalEnTransitoUsa = trackings.filter(t => t.estado === 'prealertado').length;
  const totalCurrierVzla = trackings.filter(t => t.estado === 'en_miami' || t.estado === 'transito_vzla').length;
  const totalEnAgencia = trackings.filter(t => t.estado === 'disponible_agencia').length;
  const totalYaRecogidos = trackings.filter(t => t.estado === 'ya_recogido').length;

  // Filtrado
  const trackingsFiltrados = trackings.filter((t) => {
    // Filtro por Estado
    if (filterEstado === 'currier_vzla') {
      if (t.estado !== 'en_miami' && t.estado !== 'transito_vzla') return false;
    } else if (filterEstado === 'por_prealertar') {
      if (t.prealertado || t.estado === 'ya_recogido') return false;
    } else if (filterEstado === 'todos') {
      if (t.estado === 'ya_recogido' && !searchTerm.trim()) return false;
    } else if (filterEstado !== 'todos' && t.estado !== filterEstado) {
      return false;
    }

    // Filtro por Courier VZLA
    if (filterCourierVzla !== 'todos' && t.courier_vzla !== filterCourierVzla) return false;

    // Filtro por Pre-alerta
    if (filterPrealerta === 'prealertado' && !t.prealertado) return false;
    if (filterPrealerta === 'pendiente' && t.prealertado) return false;

    // Búsqueda por texto
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      const matchUsa = t.tracking_usa && t.tracking_usa.toLowerCase().includes(term);
      const matchVzla = t.tracking_vzla && t.tracking_vzla.toLowerCase().includes(term);
      const matchCasillero = t.casillero_cuenta && t.casillero_cuenta.toLowerCase().includes(term);
      const matchNotas = t.notas && t.notas.toLowerCase().includes(term);
      const matchItems = Array.isArray(t.items) && t.items.some(it => 
        (it.nombre && it.nombre.toLowerCase().includes(term)) ||
        (it.detalles && it.detalles.toLowerCase().includes(term))
      );

      if (!matchUsa && !matchVzla && !matchCasillero && !matchNotas && !matchItems) {
        return false;
      }
    }

    return true;
  });

  // Ordenar: Envíos activos primero, los que ya están en taller / recogidos al final
  const trackingsOrdenados = [...trackingsFiltrados].sort((a, b) => {
    const aFinalizado = a.estado === 'ya_recogido' || a.en_taller ? 1 : 0;
    const bFinalizado = b.estado === 'ya_recogido' || b.en_taller ? 1 : 0;
    if (aFinalizado !== bFinalizado) return aFinalizado - bFinalizado;
    return 0;
  });

  // Cambio rápido de estado desde la tabla
  const handleQuickStatusChange = async (trackingId, nuevoEstado) => {
    try {
      const trk = trackings.find(t => t.id === trackingId);
      const batch = writeBatch(db);
      const updatePayload = {
        estado: nuevoEstado,
        fecha_actualizacion: serverTimestamp()
      };

      const estabaEnTaller = Boolean(trk && (trk.estado === 'ya_recogido' || trk.en_taller));

      if (nuevoEstado === 'ya_recogido') {
        updatePayload.en_taller = true;
        updatePayload.fecha_recogido = new Date().toISOString().split('T')[0];
        if (trk?.estado && trk.estado !== 'ya_recogido') {
          updatePayload.estado_anterior_taller = trk.estado;
        }
      } else if (estabaEnTaller) {
        updatePayload.en_taller = false;
        updatePayload.fecha_recogido = null;
        updatePayload.tracking_vzla_entregado = false;
        updatePayload.estado_anterior_taller = null;
        if (esEstadoEntregado(trk?.tracking_vzla_ultimo_estado)) {
          updatePayload.tracking_vzla_ultimo_estado = null;
        }
      }

      batch.update(doc(db, 'trackings', trackingId), updatePayload);

      // Si se está sacando de "En Taller", propagar en_taller: false a compras e inventario vinculados
      if (estabaEnTaller && nuevoEstado !== 'ya_recogido') {
        const trkUsa = (trk?.tracking_usa || '').trim().toUpperCase();
        const trkVzla = (trk?.tracking_vzla || '').trim().toUpperCase();
        const itemsVinculados = Array.isArray(trk?.items) ? trk.items : [];
        const linkedItemIds = new Set(itemsVinculados.map(it => it.id).filter(Boolean));

        const comprasVinculadas = compras.filter(c => {
          if (c.tracking_id === trackingId) return true;
          if (linkedItemIds.has(c.id)) return true;
          if (trkUsa && (c.tracking_usa || '').trim().toUpperCase() === trkUsa) return true;
          if (trkVzla && (c.tracking_vzla || '').trim().toUpperCase() === trkVzla) return true;
          return false;
        });

        const compraIds = new Set(comprasVinculadas.map(c => c.id));
        for (const c of comprasVinculadas) {
          const cUpdates = { en_taller: false, fecha_actualizacion: serverTimestamp() };
          if (esEstadoEntregado(c.tracking_vzla_ultimo_estado)) {
            cUpdates.tracking_vzla_ultimo_estado = null;
          }
          batch.update(doc(db, 'compras_ebay', c.id), cUpdates);
        }

        const updatedLapIds = new Set();
        for (const lap of laptops) {
          if (linkedItemIds.has(lap.id) || (lap.ebay_compra_id && compraIds.has(lap.ebay_compra_id))) {
            if (!updatedLapIds.has(lap.id)) {
              updatedLapIds.add(lap.id);
              batch.update(doc(db, 'laptops', lap.id), {
                en_taller: false,
                actualizadoEn: serverTimestamp()
              });
            }
          }
        }

        const updatedCompIds = new Set();
        for (const comp of componentes) {
          if (linkedItemIds.has(comp.id) || (comp.ebay_compra_id && compraIds.has(comp.ebay_compra_id))) {
            if (!updatedCompIds.has(comp.id)) {
              updatedCompIds.add(comp.id);
              batch.update(doc(db, 'componentes', comp.id), {
                en_taller: false,
                actualizadoEn: serverTimestamp()
              });
            }
          }
        }
      }

      await batch.commit();
    } catch (err) {
      alert('Error al actualizar estado: ' + err.message);
    }
  };

  // Cambio rápido de pre-alerta
  const handleTogglePrealerta = async (tracking) => {
    try {
      const nuevoValor = !tracking.prealertado;
      const updatePayload = {
        prealertado: nuevoValor,
        fecha_prealerta: nuevoValor ? new Date().toISOString().split('T')[0] : null,
        fecha_actualizacion: serverTimestamp()
      };
      if (nuevoValor && tracking.estado === 'por_prealertar') {
        updatePayload.estado = 'prealertado';
      }
      await updateDoc(doc(db, 'trackings', tracking.id), updatePayload);
    } catch (err) {
      alert('Error al actualizar pre-alerta: ' + err.message);
    }
  };

  // Eliminar
  const handleDelete = async () => {
    if (!deleteConfirm.id) return;
    try {
      await deleteDoc(doc(db, 'trackings', deleteConfirm.id));
      setDeleteConfirm({ open: false, id: null, title: '' });
    } catch (err) {
      alert('Error al eliminar tracking: ' + err.message);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-brand-50 text-brand-600 rounded-xl border border-brand-100">
              <Truck className="w-5 h-5" />
            </span>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">Rastreo de Envíos y Logística</h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Control de paquetes en EE. UU., pre-alertas, casilleros en Miami y guías a Venezuela (Liberty, Zoom, Tealca).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowExtensionModal(true)}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs sm:text-sm font-bold shadow-xs transition-all cursor-pointer"
            title="Descargar e instalar la extensión oficial de Chrome"
          >
            <Chrome className="w-4 h-4 text-blue-600" />
            <span>Extensión</span>
          </button>

          <button
            onClick={handleSyncCouriers}
            disabled={syncingCouriers}
            className="flex items-center justify-center gap-2 px-3.5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs sm:text-sm font-bold shadow-md shadow-indigo-500/20 transition-all cursor-pointer disabled:opacity-50"
            title="Consultar Liberty Express para detectar guías VZLA y llegadas a taller"
          >
            <RefreshCw className={`w-4 h-4 ${syncingCouriers ? 'animate-spin' : ''}`} />
            <span>{syncingCouriers ? (syncCourierProgress || 'Rastreando...') : 'Sincronizar Couriers'}</span>
          </button>

          <button
            onClick={() => {
              setSelectedTracking(null);
              setIsModalOpen(true);
            }}
            className="flex items-center justify-center gap-2 px-4 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs sm:text-sm font-bold shadow-md shadow-brand-500/20 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nuevo Paquete / Tracking
          </button>
        </div>
      </div>

      {/* Notificación de Sincronización */}
      {syncCourierNotification && (
        <div className="p-3.5 bg-indigo-50 border border-indigo-200 text-indigo-900 rounded-2xl flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold shadow-xs animate-in fade-in">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>{syncCourierNotification}</span>
          </div>
          <button onClick={() => setSyncCourierNotification('')} className="p-1 hover:bg-indigo-100 rounded-lg transition">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* 1. Todos (Activos) */}
        <button
          onClick={() => setFilterEstado('todos')}
          className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
            filterEstado === 'todos'
              ? 'bg-slate-900 text-white border-slate-900 shadow-md ring-2 ring-slate-400'
              : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider">Todos</span>
            <Package className={`w-3.5 h-3.5 ${filterEstado === 'todos' ? 'text-slate-300' : 'text-slate-400'}`} />
          </div>
          <p className="text-2xl font-black mt-1">{totalTodos}</p>
          <p className={`text-[10px] mt-0.5 ${filterEstado === 'todos' ? 'text-slate-300' : 'text-slate-500'}`}>
            Envíos activos
          </p>
        </button>

        {/* 2. Por Prealertar */}
        <button
          onClick={() => setFilterEstado(filterEstado === 'por_prealertar' ? 'todos' : 'por_prealertar')}
          className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
            filterEstado === 'por_prealertar'
              ? 'bg-red-500 text-white border-red-600 shadow-md ring-2 ring-red-400'
              : totalSinPrealertar > 0
                ? 'bg-red-50/80 border-red-200 text-red-900 hover:border-red-300'
                : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider">Sin Prealertar</span>
            {totalSinPrealertar > 0 && (
              <span className={`w-2 h-2 rounded-full ${filterEstado === 'por_prealertar' ? 'bg-white' : 'bg-red-500 animate-ping'}`} />
            )}
          </div>
          <p className="text-2xl font-black mt-1">{totalSinPrealertar}</p>
          <p className={`text-[10px] mt-0.5 ${filterEstado === 'por_prealertar' ? 'text-red-100' : 'text-slate-500'}`}>
            {totalSinPrealertar === 1 ? 'Paquete urgente' : 'Pendientes casillero'}
          </p>
        </button>

        {/* 3. En Tránsito USA */}
        <button
          onClick={() => setFilterEstado(filterEstado === 'prealertado' ? 'todos' : 'prealertado')}
          className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
            filterEstado === 'prealertado'
              ? 'bg-amber-500 text-white border-amber-600 shadow-md ring-2 ring-amber-400'
              : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
          }`}
        >
          <span className="text-[10px] font-bold uppercase tracking-wider">En Tránsito USA</span>
          <p className="text-2xl font-black mt-1">{totalEnTransitoUsa}</p>
          <p className={`text-[10px] mt-0.5 ${filterEstado === 'prealertado' ? 'text-amber-100' : 'text-slate-500'}`}>
            Viajando a Miami
          </p>
        </button>

        {/* 4. Currier Vzla (Agrupa Miami, Tránsito y Aduana VZLA) */}
        <button
          onClick={() => setFilterEstado(filterEstado === 'currier_vzla' ? 'todos' : 'currier_vzla')}
          className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
            filterEstado === 'currier_vzla'
              ? 'bg-purple-600 text-white border-purple-700 shadow-md ring-2 ring-purple-400'
              : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
          }`}
        >
          <span className="text-[10px] font-bold uppercase tracking-wider">Currier Vzla</span>
          <p className="text-2xl font-black mt-1">{totalCurrierVzla}</p>
          <p className={`text-[10px] mt-0.5 ${filterEstado === 'currier_vzla' ? 'text-purple-100' : 'text-slate-500'}`}>
            Miami / Vuelo / Aduana
          </p>
        </button>

        {/* 5. En Agencia VZLA */}
        <button
          onClick={() => setFilterEstado(filterEstado === 'disponible_agencia' ? 'todos' : 'disponible_agencia')}
          className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
            filterEstado === 'disponible_agencia'
              ? 'bg-orange-500 text-white border-orange-600 shadow-md ring-2 ring-orange-400'
              : totalEnAgencia > 0
                ? 'bg-orange-50 border-orange-200 text-orange-900 hover:border-orange-300'
                : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
          }`}
        >
          <span className="text-[10px] font-bold uppercase tracking-wider">En Agencia</span>
          <p className="text-2xl font-black mt-1">{totalEnAgencia}</p>
          <p className={`text-[10px] mt-0.5 ${filterEstado === 'disponible_agencia' ? 'text-orange-100' : 'text-slate-500'}`}>
            Listos para retirar
          </p>
        </button>

        {/* 6. Ya Recogidos (Terminado) */}
        <button
          onClick={() => setFilterEstado(filterEstado === 'ya_recogido' ? 'todos' : 'ya_recogido')}
          className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
            filterEstado === 'ya_recogido'
              ? 'bg-slate-700 text-white border-slate-800 shadow-md ring-2 ring-slate-400'
              : 'bg-slate-100/70 border-slate-200/90 text-slate-500 hover:bg-slate-200/60 hover:text-slate-700 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider">Ya Recogidos</span>
            <CheckCircle2 className={`w-3.5 h-3.5 ${filterEstado === 'ya_recogido' ? 'text-slate-300' : 'text-slate-400'}`} />
          </div>
          <p className="text-2xl font-black mt-1">{totalYaRecogidos}</p>
          <p className={`text-[10px] mt-0.5 ${filterEstado === 'ya_recogido' ? 'text-slate-300' : 'text-slate-400'}`}>
            En taller / Terminado
          </p>
        </button>
      </div>

      {/* FILTROS Y BARRA DE BÚSQUEDA */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row items-center gap-3">
          {/* Buscador */}
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por tracking USA, guía Liberty/Zoom, casillero, modelo de laptop..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-2 text-xs sm:text-sm text-slate-800 outline-none focus:bg-white focus:ring-2 focus:ring-brand-500 transition-all"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Select de Courier VZLA */}
          <div className="w-full md:w-48">
            <select
              value={filterCourierVzla}
              onChange={(e) => setFilterCourierVzla(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:bg-white focus:ring-2 focus:ring-brand-500"
            >
              <option value="todos">Todos los Couriers VZLA</option>
              {COURIERS_VZLA.map(c => (
                <option key={c.id} value={c.id}>{c.icon} {c.nombre}</option>
              ))}
            </select>
          </div>

          {/* Select de Pre-alerta */}
          <div className="w-full md:w-44">
            <select
              value={filterPrealerta}
              onChange={(e) => setFilterPrealerta(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:bg-white focus:ring-2 focus:ring-brand-500"
            >
              <option value="todos">Todas las Prealertas</option>
              <option value="prealertado">✅ Prealertados</option>
              <option value="pendiente">🔴 Pendientes de Prealerta</option>
            </select>
          </div>

          {/* Reset Filters */}
          {(filterEstado !== 'todos' || filterCourierVzla !== 'todos' || filterPrealerta !== 'todos' || searchTerm) && (
            <button
              onClick={() => {
                setFilterEstado('todos');
                setFilterCourierVzla('todos');
                setFilterPrealerta('todos');
                setSearchTerm('');
              }}
              className="px-3 py-2 text-xs font-semibold text-brand-600 hover:bg-brand-50 rounded-xl transition-colors whitespace-nowrap"
            >
              Limpiar Filtros
            </button>
          )}
        </div>
      </div>

      {/* AVISO DE REGLAS DE SEGURIDAD PENDIENTES */}
      {permissionError && (
        <div className="bg-amber-50 border border-amber-300 p-5 rounded-2xl space-y-3">
          <div className="flex items-center gap-2.5 text-amber-900 font-bold text-sm">
            <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0" />
            <span>Reglas de Seguridad de Firestore Pendientes de Publicar</span>
          </div>
          <p className="text-xs text-amber-800 leading-relaxed">
            La colección <strong>trackings</strong> aún no está autorizada en la nube de Firebase. Para habilitar el acceso a los envíos, sólo debes publicar la regla en la consola de Firebase:
          </p>
          <div className="bg-slate-900 text-slate-100 p-3 rounded-xl font-mono text-xs break-all select-all">
            {`match /trackings/{document=**} {\n  allow read, write: if request.auth != null;\n}`}
          </div>
          <p className="text-[11px] text-amber-700">
            👉 En <strong>Firebase Console &gt; Firestore Database &gt; Reglas</strong>, pega este bloque antes de la regla default y haz clic en <strong>Publicar</strong>. O ejecuta <code>firebase deploy --only firestore:rules</code> en tu terminal.
          </p>
        </div>
      )}

      {/* LISTADO DE TRACKINGS */}
      {loading ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center">
          <RefreshCw className="w-6 h-6 animate-spin text-brand-600 mx-auto mb-2" />
          <p className="text-xs text-slate-500 font-medium">Cargando registros de envíos...</p>
        </div>
      ) : trackingsFiltrados.length === 0 ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-3">
          <Truck className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="text-sm font-bold text-slate-700">No se encontraron envíos</h3>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            {searchTerm || filterEstado !== 'todos' 
              ? 'No hay registros que coincidan con los filtros aplicados.'
              : 'Aún no has registrado ningún paquete. Haz clic en "Nuevo Paquete / Tracking" para comenzar.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {trackingsOrdenados.map((item) => {
            const estadoConfig = getEstadoConfig(item.estado);
            const courierUsa = getCourierUsaConfig(item.courier_usa);
            const courierVzla = getCourierVzlaConfig(item.courier_vzla);
            const isCorruptedUsa = Boolean(
              item.tracking_usa && (
                item.tracking_usa.startsWith('{') || 
                item.tracking_usa.includes('EVENTFAMILY') ||
                /^[0-9]{2}-[0-9]{5}-[0-9]{5}$/.test(item.tracking_usa) ||
                (Array.isArray(item.items) && item.items.some(it => {
                  const rawItId = String(it.id || '').replace(/^ebay_/, '').replace(/_u[0-9]+$/, '').trim();
                  return rawItId && item.tracking_usa === rawItId;
                }))
              )
            );
            const urlUsa = !isCorruptedUsa ? getTrackingUrlUsa(item.courier_usa, item.tracking_usa) : null;
            const urlVzla = getTrackingUrlVzla(item.courier_vzla, item.tracking_vzla, item.zoom_tracking_url);

            return (
              <div
                key={item.id}
                className="bg-white rounded-2xl border border-slate-200 hover:border-slate-300 p-5 shadow-xs transition-all space-y-4"
              >
                {/* Fila Superior: Estados, Pre-alerta y Acciones */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Badge de Semáforo */}
                    <div className="relative inline-block">
                      <select
                        value={item.estado}
                        onChange={(e) => handleQuickStatusChange(item.id, e.target.value)}
                        className={`text-xs font-bold px-3 py-1.5 rounded-xl border outline-none cursor-pointer pr-8 appearance-none transition-all ${estadoConfig.color}`}
                      >
                        {ESTADOS_TRACKING.map(est => (
                          <option key={est.key} value={est.key}>{est.label}</option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 absolute right-2.5 top-2.5 pointer-events-none opacity-60" />
                    </div>

                    {/* Badge de Pre-alerta */}
                    <button
                      onClick={() => handleTogglePrealerta(item)}
                      title="Clic para alternar estado de pre-alerta"
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        item.prealertado
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                          : 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 animate-pulse'
                      }`}
                    >
                      {item.prealertado ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Prealertado</span>
                          {item.fecha_prealerta && (
                            <span className="text-[10px] text-emerald-600 font-medium">({item.fecha_prealerta})</span>
                          )}
                        </>
                      ) : (
                        <>
                          <AlertCircle className="w-3.5 h-3.5 text-red-500" />
                          <span>Sin Prealerta (¡Clic para marcar!)</span>
                        </>
                      )}
                    </button>

                    {/* Casillero */}
                    {item.casillero_cuenta && (
                      <span className="text-[11px] font-mono bg-slate-100 text-slate-700 px-2 py-1 rounded-lg border border-slate-200 font-semibold">
                        Casillero: {item.casillero_cuenta}
                      </span>
                    )}

                    {/* Costo Zoom BCV $ detectado automáticamente */}
                    {item.courier_vzla === 'zoom' && Number(item.zoom_costo_bcv_usd) > 0 && (
                      <span
                        title="Costo de envío detectado desde Zoom (tasa BCV $)"
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                          item.zoom_pagado
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-blue-50 text-blue-700 border-blue-200'
                        }`}
                      >
                        ⚡ Zoom: ${Number(item.zoom_costo_bcv_usd).toFixed(2)} BCV ${item.zoom_pagado ? ' • Pagado' : ''}
                      </span>
                    )}
                  </div>

                  {/* Botones de acción */}
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setSelectedTracking(item);
                        setIsModalOpen(true);
                      }}
                      className="p-1.5 text-slate-500 hover:text-brand-600 hover:bg-brand-50 rounded-lg transition-colors cursor-pointer"
                      title="Editar paquete / flete"
                    >
                      <Edit className="w-4 h-4" />
                    </button>

                    <button
                      onClick={() => setDeleteConfirm({ 
                        open: true, 
                        id: item.id, 
                        title: item.tracking_vzla || item.tracking_usa || 'este paquete' 
                      })}
                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                      title="Eliminar tracking"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Fila Central: Tramos de Tracking y Enlaces Directos */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Tramo 1: USA */}
                  <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/80 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">Tramo USA:</span>
                        <span className="text-xs font-bold text-slate-800 flex items-center gap-1">
                          {courierUsa.icon} {isCorruptedUsa ? 'Por verificar' : courierUsa.nombre}
                        </span>
                      </div>
                      {urlUsa && (
                        <a
                          href={urlUsa}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-800 hover:underline bg-white px-2 py-0.5 rounded-md border border-blue-100 shadow-2xs"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Rastrear en Courier
                        </a>
                      )}
                    </div>
                    <div className="font-mono text-sm font-bold text-slate-900 break-all select-all">
                      {isCorruptedUsa ? (
                        <div className="flex items-start gap-1.5 text-xs text-amber-700 bg-amber-50 p-2 rounded-lg border border-amber-200 font-sans font-medium">
                          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-bold text-amber-800">Tracking pendiente / ID de eBay detectado ({item.tracking_usa})</p>
                            <p className="text-[11px] text-amber-700 mt-0.5">Este registro tiene asignado el ID del ítem u orden de eBay. Se actualizará con la guía real del courier automáticamente al sincronizar.</p>
                          </div>
                        </div>
                      ) : (
                        <div>
                          <span>{item.tracking_usa || <span className="text-slate-400 font-sans font-normal italic">No asignado</span>}</span>
                          {item.tracking_usa_ultimo_estado && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs font-sans font-normal text-slate-600">
                              <span className={`w-2 h-2 rounded-full ${normalizarEstadoTracking(item.tracking_usa_ultimo_estado)?.dot || 'bg-blue-500'}`}></span>
                              <span className="font-medium text-slate-700">&ldquo;{item.tracking_usa_ultimo_estado}&rdquo;</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Tramo 2: VZLA */}
                  <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/80 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">Tramo VZLA (Agencia):</span>
                        <span className="text-xs font-bold text-slate-800 flex items-center gap-1">
                          {courierVzla.icon} {item.courier_vzla_otro || courierVzla.nombre}
                        </span>
                      </div>
                      {urlVzla && item.tracking_vzla && (
                        <a
                          href={urlVzla}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`flex items-center gap-1 text-[11px] font-bold hover:underline bg-white px-2 py-0.5 rounded-md border shadow-2xs ${
                            item.courier_vzla === 'liberty'
                              ? 'text-red-700 hover:text-red-900 border-red-200'
                              : 'text-brand-600 hover:text-brand-800 border-brand-100'
                          }`}
                          title={item.courier_vzla === 'liberty' ? 'Abrir IQpack — Rastreo directo sin login' : `Rastrear en ${item.courier_vzla_otro || courierVzla.nombre}`}
                        >
                          <ExternalLink className="w-3 h-3" />
                          {item.courier_vzla === 'liberty' ? '🗽 IQpack' : `Rastrear en ${item.courier_vzla_otro || courierVzla.nombre}`}
                        </a>
                      )}
                    </div>
                    <div className="font-mono text-sm font-bold text-slate-900 break-all select-all">
                      {item.tracking_vzla ? (
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span>{item.tracking_vzla}</span>
                            {item.auto_detectado_vzla && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-50 text-purple-700 border border-purple-200">
                                <Sparkles className="w-2.5 h-2.5" />
                                <span>Auto-detectado</span>
                              </span>
                            )}
                          </div>
                          {item.tracking_vzla_ultimo_estado && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs font-sans font-normal text-slate-600">
                              <span className={`w-2 h-2 rounded-full ${normalizarEstadoTracking(item.tracking_vzla_ultimo_estado)?.dot || 'bg-slate-400'}`}></span>
                              <span className="font-medium text-slate-700">&ldquo;{item.tracking_vzla_ultimo_estado}&rdquo;</span>
                              {item.tracking_vzla_fecha_estado && (
                                <span className="text-[10px] text-slate-400 font-mono">({formatTrackingDate(item.tracking_vzla_fecha_estado)})</span>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <button
                          onClick={() => {
                            setSelectedTracking(item);
                            setIsModalOpen(true);
                          }}
                          className="text-xs font-medium text-brand-600 hover:text-brand-800 hover:underline font-sans cursor-pointer"
                        >
                          + Asignar número de guía VZLA (al llegar a Miami)
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Fila Inferior: Contenido Consolidado, Flete y Notas */}
                <div className="flex flex-wrap items-center justify-between gap-4 pt-1 text-xs">
                  {/* Ítems Consolidados */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-slate-500 font-medium mr-1">Contenido:</span>
                    {Array.isArray(item.items) && item.items.length > 0 ? (
                      item.items.map((it, idx) => (
                        <span
                          key={it.id || idx}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold ${
                            it.tipo === 'laptop'
                              ? 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                              : it.tipo === 'componente'
                                ? 'bg-purple-50 text-purple-800 border border-purple-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {it.tipo === 'laptop' && <Laptop className="w-3 h-3" />}
                          {it.tipo === 'componente' && <Package className="w-3 h-3" />}
                          {it.tipo === 'otro' && <Box className="w-3 h-3" />}
                          {it.nombre}
                        </span>
                      ))
                    ) : (
                      <span className="text-slate-400 italic">Sin ítems vinculados</span>
                    )}
                  </div>

                  {/* Información de Flete */}
                  <div className="flex items-center gap-3">
                    {item.flete?.pagado ? (
                      <span className="flex items-center gap-1 bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-lg font-bold">
                        <DollarSign className="w-3 h-3 text-emerald-600" />
                        Flete: ${Number(item.flete.monto_usd || 0).toFixed(2)} USD 
                        {item.flete.peso_lb && <span className="font-normal text-emerald-700">({item.flete.peso_lb} lb)</span>}
                      </span>
                    ) : (
                      <button
                        onClick={() => {
                          setSelectedTracking(item);
                          setIsModalOpen(true);
                        }}
                        className="text-slate-500 hover:text-brand-600 hover:underline cursor-pointer flex items-center gap-1"
                      >
                        <DollarSign className="w-3 h-3" />
                        Registrar pago de flete
                      </button>
                    )}

                    {item.notas && (
                      <span className="text-slate-500 max-w-xs truncate" title={item.notas}>
                        💬 {item.notas}
                      </span>
                    )}
                  </div>
                </div>

              </div>
            );
          })}
        </div>
      )}

      {/* MODAL DE ALTA / EDICIÓN */}
      <TrackingModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setSelectedTracking(null);
        }}
        trackingToEdit={selectedTracking}
        onSaved={() => {
          // Firebase onSnapshot actualizará automáticamente la lista
        }}
      />

      {/* MODAL CONFIRMACIÓN DE ELIMINACIÓN (ResponsiveSheet) */}
      <ResponsiveSheet
        open={deleteConfirm.open}
        onClose={() => setDeleteConfirm({ open: false, id: null, title: '' })}
        title="¿Eliminar registro de envío?"
        icon={Trash2}
        size="sm"
        footer={
          <div className="flex gap-2.5 sm:justify-end">
            <button
              type="button"
              onClick={() => setDeleteConfirm({ open: false, id: null, title: '' })}
              className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-semibold text-gray-800 dark:text-white bg-gray-200/80 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-xl transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleDelete}
              className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              Sí, Eliminar
            </button>
          </div>
        }
      >
        <p className="text-sm text-slate-600 dark:text-gray-400 leading-relaxed">
          Estás a punto de eliminar el paquete con tracking <strong className="text-slate-900 dark:text-white">{deleteConfirm.title}</strong>.
          Esta acción no puede deshacerse.
        </p>
      </ResponsiveSheet>

      {/* MODAL: Instrucciones y Descarga de la Extensión de Chrome */}
      <ExtensionInstallModal 
        isOpen={showExtensionModal} 
        onClose={() => setShowExtensionModal(false)} 
      />

    </div>
  );
}
