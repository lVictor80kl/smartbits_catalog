import { useState, useEffect, useMemo } from 'react';
import {
  Gavel,
  Plus,
  Settings,
  Clock,
  ExternalLink,
  Copy,
  Check,
  Trash2,
  Edit2,
  AlertTriangle,
  Laptop,
  Cpu,
  Search,
  Bell,
  BellOff,
  CheckCircle2,
  XCircle,
  X,
  RotateCcw,
  Link as LinkIcon,
  ShieldAlert,
  Sparkles,
  Cloud,
  Database,
  Loader2,
  User,
  Wand2,
  Send,
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import {
  ESTADOS_SUBASTA,
  DEFAULT_SUBASTAS_CONFIG,
  calcularPujaMaxima,
  extraerEbayItemId,
  esEstadoActivo,
  formatearCuentaRegresiva,
  ordenarSubastas,
  toDateTimeLocalValue,
  formatFechaCorta,
  formatUSD,
  toNumber,
  generarPreviewWhatsApp,
} from '../../../utils/subastas';
import {
  subscribeSubastas,
  subscribeSubastasConfig,
  subscribeSubastasStatsMesActual,
  crearSubasta,
  actualizarSubasta,
  cambiarEstadoSubasta,
  eliminarSubasta,
  guardarSubastasConfig,
  ejecutarLimpiezaAutomaticaSubastas,
  getMonthKey,
} from '../../../services/subastasService';

function createEmptyForm(config, presetKey = 'laptop') {
  const preset = config.presets?.[presetKey] || DEFAULT_SUBASTAS_CONFIG.presets.laptop;
  const defaultEnd = new Date(Date.now() + 2 * 60 * 60 * 1000);
  return {
    url: '',
    titulo: '',
    imagen: null,
    precioActualEbay: null,
    fechaCierreLocal: toDateTimeLocalValue(defaultEnd),
    categoriaPreset: presetKey,
    precioVenta: '',
    envioUsa: String(preset.envioUsa),
    envioVzla: String(preset.envioVzla),
    extras: String(preset.extras),
    ganancia: String(preset.ganancia),
    estado: 'pendiente',
    notas: '',
  };
}

function getShortUserLabel(email = '') {
  if (!email) return '';
  return email.split('@')[0];
}

export default function SubastasEbay() {
  const { user } = useAuth();

  const [subastas, setSubastas] = useState([]);
  const [config, setConfig] = useState(DEFAULT_SUBASTAS_CONFIG);
  const [monthlyStats, setMonthlyStats] = useState({
    mes: getMonthKey(),
    ganadas: 0,
    perdidas: 0,
    descartadas: 0,
    vencidasLimpiadas: 0,
  });
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState('');
  const [saving, setSaving] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Filtros y búsqueda
  const [filtro, setFiltro] = useState('activas'); // 'activas' | 'sin_sniper' | 'cargadas' | 'ganadas' | 'todas'
  const [busqueda, setBusqueda] = useState('');

  // UI feedback
  const [copiedId, setCopiedId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [toast, setToast] = useState('');

  // Modal Crear / Editar subasta
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(() => createEmptyForm(DEFAULT_SUBASTAS_CONFIG, 'laptop'));
  const [formError, setFormError] = useState('');
  const [parsingEbay, setParsingEbay] = useState(false);
  const [parseFeedback, setParseFeedback] = useState(null); // { type: 'ok' | 'warn' | 'error', message: string }

  // Modal Configuración (Alertas + Presets)
  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [configDraft, setConfigDraft] = useState(DEFAULT_SUBASTAS_CONFIG);
  const [testingWa, setTestingWa] = useState(false);
  const [waTestFeedback, setWaTestFeedback] = useState(null);

  // Reloj en vivo cada segundo
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Cerrar modales con tecla Escape
  useEffect(() => {
    if (!formModalOpen && !configModalOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setFormModalOpen(false);
        setConfigModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [formModalOpen, configModalOpen]);

  // Suscripción en tiempo real a Firestore
  useEffect(() => {
    setLoading(true);
    setDbError('');

    const handleErr = (err) => {
      if (err?.code === 'permission-denied') {
        setDbError(
          'Permisos de Firestore pendientes: despliega las nuevas reglas (firebase deploy --only firestore:rules) para activar subastas_ebay.'
        );
      } else {
        setDbError(`Error conectando con Firestore: ${err?.message || 'desconocido'}`);
      }
      setLoading(false);
    };

    const unsubSubastas = subscribeSubastas((items) => {
      setSubastas(items);
      setLoading(false);
      setDbError('');
    }, handleErr);

    const unsubConfig = subscribeSubastasConfig((cfg) => {
      setConfig(cfg);
    }, handleErr);

    const unsubStats = subscribeSubastasStatsMesActual((st) => {
      setMonthlyStats(st);
    }, handleErr);

    return () => {
      unsubSubastas();
      unsubConfig();
      unsubStats();
    };
  }, []);

  // Limpieza automática silenciosa (cooldown 6h)
  useEffect(() => {
    if (loading || subastas.length === 0) return;
    ejecutarLimpiezaAutomaticaSubastas(subastas, config)
      .then((deletedCount) => {
        if (deletedCount > 0) {
          showToast(`Limpieza automática: ${deletedCount} registro(s) antiguo(s) depurado(s)`);
        }
      })
      .catch((err) => {
        console.warn('[Subastas] Error en limpieza automática:', err);
      });
  }, [loading, subastas, config]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? '' : curr));
    }, 3000);
  };

  // KPIs rápidos
  const stats = useMemo(() => {
    let activas = 0;
    let sinSniper = 0;
    let urgentes = 0;
    let ganadas = 0;

    for (const s of subastas) {
      const activa = esEstadoActivo(s.estado);
      const cierreMs = new Date(s.fechaCierre).getTime() || 0;
      const diff = cierreMs - nowMs;

      if (activa) {
        activas++;
        if (s.estado === 'pendiente') sinSniper++;
        if (diff > 0 && diff <= 2 * 60 * 60 * 1000) urgentes++;
      } else if (s.estado === 'ganada') {
        ganadas++;
      }
    }

    return { activas, sinSniper, urgentes, ganadas };
  }, [subastas, nowMs]);

  // Lista ordenada y filtrada
  const subastasFiltradas = useMemo(() => {
    const ordenadas = ordenarSubastas(subastas, nowMs);
    const term = busqueda.trim().toLowerCase();

    return ordenadas.filter((s) => {
      const activa = esEstadoActivo(s.estado);
      const cierreMs = new Date(s.fechaCierre).getTime() || 0;
      const vencida = cierreMs <= nowMs;

      if (filtro === 'activas' && !activa) return false;
      if (filtro === 'sin_sniper' && !(s.estado === 'pendiente' && !vencida)) return false;
      if (filtro === 'cargadas' && s.estado !== 'cargada_sniper') return false;
      if (filtro === 'ganadas' && s.estado !== 'ganada') return false;

      if (term) {
        const hayMatch =
          (s.titulo || '').toLowerCase().includes(term) ||
          (s.ebayItemId || '').toLowerCase().includes(term) ||
          (s.notas || '').toLowerCase().includes(term) ||
          (s.url || '').toLowerCase().includes(term);
        if (!hayMatch) return false;
      }

      return true;
    });
  }, [subastas, nowMs, filtro, busqueda]);

  // Cálculo en vivo del formulario
  const formCalc = useMemo(() => calcularPujaMaxima(form), [form]);

  // Detección de duplicado por Item ID en el formulario
  const duplicateMatch = useMemo(() => {
    const itemId = extraerEbayItemId(form.url);
    if (!itemId) return null;
    return (
      subastas.find(
        (s) => s.ebayItemId === itemId && s.id !== editingId && esEstadoActivo(s.estado)
      ) || null
    );
  }, [form.url, subastas, editingId]);

  const openNewModal = () => {
    setEditingId(null);
    setForm(createEmptyForm(config, 'laptop'));
    setFormError('');
    setParseFeedback(null);
    setFormModalOpen(true);
  };

  const openEditModal = (subasta) => {
    setEditingId(subasta.id);
    setForm({
      url: subasta.url || '',
      titulo: subasta.titulo || '',
      imagen: subasta.imagen || null,
      precioActualEbay: subasta.precioActualEbay ?? null,
      fechaCierreLocal: toDateTimeLocalValue(subasta.fechaCierre),
      categoriaPreset: subasta.categoriaPreset || 'laptop',
      precioVenta: String(subasta.precioVenta ?? ''),
      envioUsa: String(subasta.envioUsa ?? ''),
      envioVzla: String(subasta.envioVzla ?? ''),
      extras: String(subasta.extras ?? ''),
      ganancia: String(subasta.ganancia ?? ''),
      estado: subasta.estado || 'pendiente',
      notas: subasta.notas || '',
    });
    setFormError('');
    setParseFeedback(null);
    setFormModalOpen(true);
  };

  const handleAutoFillFromEbay = async (overrideUrl = null) => {
    const targetUrl = String(overrideUrl ?? form.url ?? '').trim();
    if (!targetUrl) {
      setParseFeedback({ type: 'error', message: 'Pega primero un link de eBay.' });
      return;
    }

    setParsingEbay(true);
    setParseFeedback(null);
    try {
      const resp = await fetch('/api/subastas/parse-ebay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl }),
      });
      const json = await resp.json();

      if (!json.success) {
        if (json.canonicalUrl) {
          setForm((prev) => ({ ...prev, url: json.canonicalUrl }));
        }
        setParseFeedback({
          type: json.blocked ? 'warn' : 'error',
          message: json.error || 'No se pudo leer el enlace de eBay. Ingrésalo manualmente.',
        });
        return;
      }

      const d = json.data || {};
      setForm((prev) => ({
        ...prev,
        url: d.canonicalUrl || prev.url,
        titulo: d.titulo || prev.titulo,
        imagen: d.imagen || prev.imagen,
        precioActualEbay: d.precioActual ?? prev.precioActualEbay,
        fechaCierreLocal: d.fechaCierre
          ? toDateTimeLocalValue(d.fechaCierre)
          : prev.fechaCierreLocal,
        envioUsa:
          d.envioUsaDetectado !== null && d.envioUsaDetectado !== undefined
            ? String(d.envioUsaDetectado)
            : prev.envioUsa,
      }));

      if (d.warning) {
        setParseFeedback({ type: 'warn', message: d.warning });
      } else {
        const extrasMsg = [];
        if (d.precioActual !== null && d.precioActual !== undefined) {
          extrasMsg.push(`puja actual ${formatUSD(d.precioActual)}`);
        }
        if (d.fechaCierre) {
          extrasMsg.push(`cierre ${formatFechaCorta(d.fechaCierre)}`);
        }
        setParseFeedback({
          type: 'ok',
          message: `Datos detectados de eBay${extrasMsg.length ? `: ${extrasMsg.join(' · ')}` : ''}.`,
        });
      }
    } catch (err) {
      setParseFeedback({
        type: 'error',
        message: `Error de red al consultar eBay: ${err.message}`,
      });
    } finally {
      setParsingEbay(false);
    }
  };

  const applyPresetToForm = (presetKey) => {
    const preset = config.presets?.[presetKey];
    if (!preset) return;
    setForm((prev) => ({
      ...prev,
      categoriaPreset: presetKey,
      envioUsa: String(preset.envioUsa),
      envioVzla: String(preset.envioVzla),
      extras: String(preset.extras),
      ganancia: String(preset.ganancia),
    }));
  };

  const setQuickOffsetMinutes = (minutes) => {
    const target = new Date(Date.now() + minutes * 60 * 1000);
    setForm((prev) => ({
      ...prev,
      fechaCierreLocal: toDateTimeLocalValue(target),
    }));
  };

  const handleSubmitForm = async (e) => {
    e.preventDefault();
    setFormError('');

    const titulo = form.titulo.trim();
    const url = form.url.trim();
    if (!url) {
      setFormError('Ingresa el link de la subasta de eBay.');
      return;
    }
    if (!titulo) {
      setFormError('Ingresa un nombre o título para identificar el artículo.');
      return;
    }
    if (!form.fechaCierreLocal) {
      setFormError('Indica la fecha y hora de cierre de la subasta.');
      return;
    }

    const fechaCierreDate = new Date(form.fechaCierreLocal);
    if (!Number.isFinite(fechaCierreDate.getTime())) {
      setFormError('La fecha de cierre no es válida.');
      return;
    }

    const calc = calcularPujaMaxima(form);
    const ebayItemId = extraerEbayItemId(url);

    const payload = {
      url,
      ebayItemId,
      titulo,
      imagen: form.imagen || null,
      precioActualEbay:
        form.precioActualEbay !== null && form.precioActualEbay !== undefined
          ? toNumber(form.precioActualEbay)
          : null,
      fechaCierre: fechaCierreDate.toISOString(),
      categoriaPreset: form.categoriaPreset,
      precioVenta: calc.precioVenta,
      envioUsa: calc.envioUsa,
      envioVzla: calc.envioVzla,
      extras: calc.extras,
      ganancia: calc.ganancia,
      pujaMaxima: calc.pujaMaxima,
      estado: form.estado,
      notas: form.notas.trim(),
    };

    try {
      setSaving(true);
      if (editingId) {
        const existing = subastas.find((s) => s.id === editingId);
        if (
          existing &&
          (payload.estado === 'perdida' || payload.estado === 'descartada') &&
          existing.estado !== payload.estado
        ) {
          await cambiarEstadoSubasta(existing, payload.estado);
          showToast('Subasta marcada y depurada de Firestore (+1 en resumen mensual)');
        } else {
          await actualizarSubasta(editingId, payload);
          showToast('Subasta actualizada en tiempo real');
        }
      } else {
        await crearSubasta(payload, user?.email || '');
        showToast('Subasta sincronizada en la nube');
      }
      setFormModalOpen(false);
    } catch (err) {
      console.error('[Subastas] Error guardando:', err);
      setFormError(`No se pudo guardar en Firestore: ${err?.message || 'Error desconocido'}`);
    } finally {
      setSaving(false);
    }
  };

  const handleChangeEstado = async (subasta, nuevoEstado) => {
    try {
      const result = await cambiarEstadoSubasta(subasta, nuevoEstado);
      if (result.deleted) {
        const label = ESTADOS_SUBASTA[nuevoEstado]?.label || nuevoEstado;
        showToast(`${label} · borrada de BD (+1 en resumen mensual)`);
      } else {
        const label = ESTADOS_SUBASTA[nuevoEstado]?.label || nuevoEstado;
        showToast(`Estado actualizado a "${label}"`);
      }
    } catch (err) {
      console.error('[Subastas] Error cambiando estado:', err);
      showToast('Error al actualizar estado en Firestore');
    }
  };

  const handleDelete = async (id) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      setTimeout(() => {
        setConfirmDeleteId((curr) => (curr === id ? null : curr));
      }, 3500);
      return;
    }
    try {
      setConfirmDeleteId(null);
      await eliminarSubasta(id);
      showToast('Subasta eliminada');
    } catch (err) {
      console.error('[Subastas] Error eliminando:', err);
      showToast('Error al eliminar en Firestore');
    }
  };

  const handleCopyAmount = async (subasta) => {
    const calc = calcularPujaMaxima(subasta);
    const valor = Math.max(0, calc.pujaMaxima).toFixed(2);
    try {
      await navigator.clipboard.writeText(valor);
      setCopiedId(subasta.id);
      showToast(`Monto $${valor} copiado`);
      setTimeout(() => setCopiedId((curr) => (curr === subasta.id ? null : curr)), 1800);
    } catch {
      showToast(`Puja máxima: $${valor}`);
    }
  };

  // Modal Configuración
  const openConfigModal = () => {
    setConfigDraft({
      ...config,
      minutosAlerta: [...(config.minutosAlerta || [30, 10])],
      presets: {
        laptop: { ...config.presets.laptop },
        componente: { ...config.presets.componente },
      },
    });
    setWaTestFeedback(null);
    setConfigModalOpen(true);
  };

  const handleSendTestWhatsApp = async () => {
    setTestingWa(true);
    setWaTestFeedback(null);
    try {
      const minutos = configDraft.minutosAlerta?.[1] || configDraft.minutosAlerta?.[0] || 10;
      const resp = await fetch('/api/subastas/test-whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subasta: previewSubasta,
          minutos,
        }),
      });
      const json = await resp.json();
      if (json.success) {
        setWaTestFeedback({
          type: 'ok',
          message: 'Alerta de prueba enviada al grupo de Telegram de Smartbits.',
        });
      } else {
        setWaTestFeedback({
          type: 'error',
          message: json.error || 'No se pudo enviar la alerta de prueba.',
        });
      }
    } catch (err) {
      setWaTestFeedback({
        type: 'error',
        message: `Error de conexión: ${err.message}`,
      });
    } finally {
      setTestingWa(false);
    }
  };

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    const min1 = Math.max(1, Math.round(toNumber(configDraft.minutosAlerta?.[0] ?? 30)));
    const rawMin2 = configDraft.minutosAlerta?.[1];
    const min2 =
      rawMin2 !== '' && rawMin2 !== null && rawMin2 !== undefined && toNumber(rawMin2) > 0
        ? Math.max(1, Math.round(toNumber(rawMin2)))
        : null;

    const minutosLimpios = Array.from(new Set([min1, ...(min2 ? [min2] : [])])).sort(
      (a, b) => b - a
    );

    const sanitized = {
      minutosAlerta: minutosLimpios,
      avisarSiCargadaSniper: Boolean(configDraft.avisarSiCargadaSniper),
      presets: {
        laptop: {
          label: 'Laptop',
          envioUsa: toNumber(configDraft.presets.laptop.envioUsa),
          envioVzla: toNumber(configDraft.presets.laptop.envioVzla),
          extras: toNumber(configDraft.presets.laptop.extras),
          ganancia: toNumber(configDraft.presets.laptop.ganancia),
        },
        componente: {
          label: 'Componente',
          envioUsa: toNumber(configDraft.presets.componente.envioUsa),
          envioVzla: toNumber(configDraft.presets.componente.envioVzla),
          extras: toNumber(configDraft.presets.componente.extras),
          ganancia: toNumber(configDraft.presets.componente.ganancia),
        },
      },
    };

    try {
      setSaving(true);
      await guardarSubastasConfig(sanitized);
      setConfigModalOpen(false);
      showToast('Configuración sincronizada para ambos socios');
    } catch (err) {
      console.error('[Subastas] Error guardando config:', err);
      showToast('Error guardando configuración en Firestore');
    } finally {
      setSaving(false);
    }
  };

  const resetConfigDefaults = () => {
    setConfigDraft({
      ...DEFAULT_SUBASTAS_CONFIG,
      minutosAlerta: [...DEFAULT_SUBASTAS_CONFIG.minutosAlerta],
      presets: {
        laptop: { ...DEFAULT_SUBASTAS_CONFIG.presets.laptop },
        componente: { ...DEFAULT_SUBASTAS_CONFIG.presets.componente },
      },
    });
  };

  const previewSubasta = useMemo(
    () => ({
      titulo: 'Laptop Dell Latitude 5420 i5 16GB',
      url: 'https://www.ebay.com/itm/123456789012',
      precioVenta: 280,
      envioUsa: configDraft.presets?.laptop?.envioUsa ?? 15,
      envioVzla: configDraft.presets?.laptop?.envioVzla ?? 25,
      extras: configDraft.presets?.laptop?.extras ?? 15,
      ganancia: configDraft.presets?.laptop?.ganancia ?? 60,
      estado: configDraft.avisarSiCargadaSniper ? 'cargada_sniper' : 'pendiente',
    }),
    [configDraft]
  );

  const filterTabs = [
    { id: 'activas', label: 'Activas', count: stats.activas },
    { id: 'sin_sniper', label: 'Sin Sniper', count: stats.sinSniper },
    { id: 'cargadas', label: 'En Sniper', count: stats.activas - stats.sinSniper },
    { id: 'ganadas', label: 'Ganadas', count: stats.ganadas },
    { id: 'todas', label: 'Todas', count: subastas.length },
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-4 sm:space-y-5">
      {/* Toast flotante */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 left-4 right-4 sm:left-auto sm:right-4 z-50 bg-gray-900 dark:bg-brand-600 text-white text-xs font-semibold px-4 py-3 rounded-xl shadow-lg flex items-center gap-2 justify-center sm:justify-start">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 dark:text-white shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="p-2 rounded-xl bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 border border-brand-100 dark:border-brand-800/40">
              <Gavel className="h-5 w-5" />
            </div>
            <h1 className="text-xl md:text-2xl font-extrabold tracking-tight text-gray-900 dark:text-gray-100">
              Subastas eBay
            </h1>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
              <Cloud className="h-3 w-3" />
              En vivo
            </span>
          </div>
          <p className="text-xs md:text-sm text-gray-500 dark:text-gray-400 mt-1">
            Sincronizado en tiempo real entre socios · cálculo de puja máxima y alertas por Telegram.
          </p>
        </div>

        {/* Botones principales responsive (grid 2 cols en móvil, inline en desktop) */}
        <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={openConfigModal}
            className="min-h-[44px] sm:min-h-[40px] inline-flex items-center justify-center gap-2 px-3 sm:px-3.5 py-2.5 rounded-xl text-xs font-bold bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors cursor-pointer"
          >
            <Settings className="h-4 w-4 shrink-0" />
            <span className="truncate">Alertas y Presets</span>
          </button>
          <button
            type="button"
            onClick={openNewModal}
            className="min-h-[44px] sm:min-h-[40px] inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2.5 rounded-xl text-xs font-bold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span className="truncate">Nueva Subasta</span>
          </button>
        </div>
      </div>

      {/* Aviso de error de Firestore si faltan reglas */}
      {dbError && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
          <div>
            <p className="font-bold">Atención con Firestore</p>
            <p className="mt-0.5">{dbError}</p>
          </div>
        </div>
      )}

      {/* Barra resumen de alertas + optimización mensual de BD */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl px-3.5 py-3 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-start sm:items-center gap-2 text-gray-600 dark:text-gray-300 min-w-0">
            {config.avisarSiCargadaSniper ? (
              <Bell className="h-4 w-4 text-brand-600 dark:text-brand-400 shrink-0 mt-0.5 sm:mt-0" />
            ) : (
              <BellOff className="h-4 w-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
            )}
            <div className="leading-snug">
              <span>
                Alertas:{' '}
                <strong className="text-gray-900 dark:text-white">
                  {(config.minutosAlerta || []).map((m) => `${m}m`).join(' y ')} antes
                </strong>
              </span>
              <span className="block sm:inline sm:ml-2 text-[11px] text-gray-500 dark:text-gray-400">
                {config.avisarSiCargadaSniper ? '(incluye en Sniper)' : '(solo pendientes)'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={openConfigModal}
            className="text-brand-600 dark:text-brand-400 font-bold hover:underline shrink-0 px-2 py-1 cursor-pointer"
          >
            Ajustar
          </button>
        </div>

        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl px-3.5 py-3 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-gray-600 dark:text-gray-300 min-w-0">
            <Database className="h-4 w-4 text-teal-600 dark:text-teal-400 shrink-0" />
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <span className="font-bold text-gray-800 dark:text-gray-100">
                Mes {monthlyStats.mes}:
              </span>
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                {monthlyStats.ganadas || 0} ganadas
              </span>
              <span className="text-red-500 dark:text-red-400 font-semibold">
                {monthlyStats.perdidas || 0} perdidas
              </span>
              {(monthlyStats.descartadas || 0) > 0 && (
                <span className="text-gray-500 dark:text-gray-400">
                  {monthlyStats.descartadas} desc.
                </span>
              )}
            </div>
          </div>
          <span
            className="text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400 bg-teal-50 px-2 py-0.5 rounded-md shrink-0"
            title="Las perdidas/descartadas se borran al instante y las ganadas tras 30 días"
          >
            Auto-BD
          </span>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={() => setFiltro('activas')}
          className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 ${
            filtro === 'activas'
              ? 'bg-brand-50/70 dark:bg-brand-950/40 border-brand-300 dark:border-brand-700'
              : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 hover:border-gray-300'
          }`}
        >
          <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Activas
          </p>
          <p className="text-2xl font-extrabold tabular-nums text-gray-900 dark:text-white mt-0.5">
            {stats.activas}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFiltro('sin_sniper')}
          className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60 ${
            filtro === 'sin_sniper'
              ? 'bg-amber-50 border-amber-300'
              : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 hover:border-amber-300'
          }`}
        >
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
            Sin Sniper
          </p>
          <p className="text-2xl font-extrabold tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
            {stats.sinSniper}
          </p>
        </button>

        <div className="p-3.5 rounded-xl border bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800">
          <p className="text-[11px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
            Cierran &lt; 2h
          </p>
          <p className="text-2xl font-extrabold tabular-nums text-red-600 dark:text-red-400 mt-0.5">
            {stats.urgentes}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setFiltro('ganadas')}
          className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
            filtro === 'ganadas'
              ? 'bg-emerald-50 border-emerald-300'
              : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 hover:border-emerald-300'
          }`}
        >
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Ganadas (30d)
          </p>
          <p className="text-2xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
            {stats.ganadas}
          </p>
        </button>
      </div>

      {/* Filtros (flex-wrap balanceado en móvil y desktop) y Buscador */}
      <div className="flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFiltro(tab.id)}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 ${
                filtro === tab.id
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded-full font-extrabold ${
                  filtro === tab.id
                    ? 'bg-white/20 text-white'
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400'
                }`}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar artículo, Item ID o nota..."
            className="w-full min-h-[42px] md:min-h-[38px] pl-9 pr-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 focus:border-brand-500 outline-none"
          />
        </div>
      </div>

      {/* Lista de subastas */}
      {loading ? (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-10 text-center flex flex-col items-center gap-2">
          <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
          <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">
            Sincronizando subastas con Firestore...
          </p>
        </div>
      ) : subastasFiltradas.length === 0 ? (
        <div className="bg-white dark:bg-gray-900 border border-dashed border-gray-300 dark:border-gray-700 rounded-2xl p-8 sm:p-10 text-center">
          <div className="w-12 h-12 rounded-2xl bg-brand-50 dark:bg-brand-950/50 text-brand-600 dark:text-brand-400 flex items-center justify-center mx-auto mb-3">
            <Gavel className="h-6 w-6" />
          </div>
          <h3 className="text-base font-bold text-gray-900 dark:text-white">
            {subastas.length === 0
              ? 'Aún no hay subastas cargadas'
              : 'No hay subastas en este filtro'}
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 max-w-md mx-auto">
            {subastas.length === 0
              ? 'Agrega tu primera subasta de eBay para sincronizarla con tu socio en tiempo real.'
              : 'Prueba cambiando de pestaña o limpiando la búsqueda.'}
          </p>
          {subastas.length === 0 && (
            <button
              type="button"
              onClick={openNewModal}
              className="mt-4 min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-brand-600 hover:bg-brand-700 text-white cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Agregar primera subasta
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {subastasFiltradas.map((subasta) => {
            const countdown = formatearCuentaRegresiva(subasta.fechaCierre, nowMs);
            const calc = calcularPujaMaxima(subasta);
            const activa = esEstadoActivo(subasta.estado);
            const estadoInfo = ESTADOS_SUBASTA[subasta.estado] || ESTADOS_SUBASTA.pendiente;
            const vencidaSinMarcar = activa && countdown.vencida;

            const urgencyBorder = vencidaSinMarcar
              ? 'border-red-300 dark:border-red-800/70'
              : activa && countdown.urgencia === 'critica'
              ? 'border-red-400 dark:border-red-700 ring-1 ring-red-200 dark:ring-red-900/40'
              : activa && countdown.urgencia === 'pronta'
              ? 'border-amber-300 dark:border-amber-800/70'
              : 'border-gray-200 dark:border-gray-800';

            const timerBadge = !activa
              ? 'bg-gray-100 text-gray-600 border-gray-200'
              : countdown.vencida
              ? 'bg-red-100 text-red-700 border-red-200'
              : countdown.urgencia === 'critica'
              ? 'bg-red-100 text-red-700 border-red-300'
              : countdown.urgencia === 'pronta'
              ? 'bg-amber-100 text-amber-800 border-amber-200'
              : 'bg-teal-50 text-teal-800 border-teal-200';

            return (
              <article
                key={subasta.id}
                className={`bg-white dark:bg-gray-900 border ${urgencyBorder} rounded-2xl p-4 shadow-xs transition-all`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Info principal */}
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-extrabold font-mono tabular-nums px-2.5 py-1 rounded-lg border ${timerBadge}`}
                      >
                        <Clock className="h-3.5 w-3.5" />
                        {countdown.vencida ? 'FINALIZADA' : countdown.texto}
                      </span>

                      <span
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${estadoInfo.badgeClass}`}
                      >
                        {estadoInfo.label}
                      </span>

                      {subasta.categoriaPreset && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
                          {subasta.categoriaPreset === 'laptop' ? (
                            <Laptop className="h-3 w-3" />
                          ) : (
                            <Cpu className="h-3 w-3" />
                          )}
                          {subasta.categoriaPreset === 'laptop' ? 'Laptop' : 'Componente'}
                        </span>
                      )}

                      {subasta.creadoPor && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-gray-400 dark:text-gray-500">
                          <User className="h-3 w-3" />
                          {getShortUserLabel(subasta.creadoPor)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-start gap-3">
                      {subasta.imagen && (
                        <img
                          src={subasta.imagen}
                          alt={subasta.titulo}
                          className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-cover border border-gray-200 dark:border-gray-700 shrink-0 bg-gray-50"
                          loading="lazy"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <h3 className="text-base font-bold text-gray-900 dark:text-gray-100 leading-snug break-words">
                          {subasta.titulo}
                        </h3>
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                          Cierra:{' '}
                          <span className="font-semibold">
                            {formatFechaCorta(subasta.fechaCierre)}
                          </span>
                          {subasta.precioActualEbay !== null &&
                            subasta.precioActualEbay !== undefined && (
                              <span className="ml-2 font-semibold text-blue-600 dark:text-blue-400">
                                Puja eBay: {formatUSD(subasta.precioActualEbay)}
                              </span>
                            )}
                          {subasta.ebayItemId && (
                            <span className="ml-2 font-mono text-[11px] text-gray-400">
                              #{subasta.ebayItemId}
                            </span>
                          )}
                        </p>
                        {subasta.notas && (
                          <p className="text-xs italic text-gray-600 dark:text-gray-300 mt-1">
                            Nota: {subasta.notas}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Desglose compacto */}
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-gray-500 dark:text-gray-400 pt-0.5">
                      <span>
                        Venta:{' '}
                        <strong className="text-gray-800 dark:text-gray-200">
                          {formatUSD(calc.precioVenta)}
                        </strong>
                      </span>
                      <span>USA: {formatUSD(calc.envioUsa)}</span>
                      <span>Vzla: {formatUSD(calc.envioVzla)}</span>
                      <span>Extras: {formatUSD(calc.extras)}</span>
                      <span>Ganancia: {formatUSD(calc.ganancia)}</span>
                    </div>

                    {/* Aviso si cerró sin marcar resultado */}
                    {vencidaSinMarcar && (
                      <div className="mt-2 p-3 rounded-xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <span className="text-xs font-semibold text-red-700 flex items-center gap-1.5">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          El tiempo terminó. ¿Cómo quedó?
                        </span>
                        <div className="grid grid-cols-2 sm:flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleChangeEstado(subasta, 'ganada')}
                            className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                          >
                            Ganada
                          </button>
                          <button
                            type="button"
                            onClick={() => handleChangeEstado(subasta, 'perdida')}
                            className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold bg-red-600 hover:bg-red-700 text-white cursor-pointer"
                          >
                            Perdida (borrar)
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Columna derecha: Puja Máxima + Acciones touch-friendly */}
                  <div className="flex flex-col items-stretch lg:items-end justify-between gap-3 pt-3 lg:pt-0 border-t lg:border-t-0 border-gray-100 dark:border-gray-800 lg:min-w-[260px]">
                    {/* Caja Puja Máxima + Copiar */}
                    <div className="flex items-center justify-between lg:justify-end gap-3 bg-gray-50 dark:bg-gray-800/60 lg:bg-transparent lg:dark:bg-transparent p-3 lg:p-0 rounded-xl">
                      <div className="text-left lg:text-right">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                          Puja Máxima
                        </p>
                        <p
                          className={`text-2xl font-extrabold font-mono tabular-nums leading-tight ${
                            calc.esRentable
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {formatUSD(calc.pujaMaxima)}
                        </p>
                        {!calc.esRentable && (
                          <span className="text-[10px] font-bold text-red-600 dark:text-red-400">
                            Sin margen rentable
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleCopyAmount(subasta)}
                        className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-brand-50 hover:text-brand-700 dark:hover:bg-brand-950/60 dark:hover:text-brand-300 transition-colors cursor-pointer"
                        title="Copiar puja máxima"
                      >
                        {copiedId === subasta.id ? (
                          <>
                            <Check className="h-4 w-4 text-emerald-500" />
                            <span>Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-4 w-4" />
                            <span>Copiar</span>
                          </>
                        )}
                      </button>
                    </div>

                    {/* Controles de estado y botones (ergonómicos en móvil) */}
                    <div className="grid grid-cols-1 sm:flex items-center gap-2 lg:justify-end">
                      <select
                        value={subasta.estado}
                        onChange={(e) => handleChangeEstado(subasta, e.target.value)}
                        aria-label="Cambiar estado de subasta"
                        className="w-full sm:w-auto min-h-[40px] text-xs font-semibold px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 cursor-pointer"
                      >
                        {Object.values(ESTADOS_SUBASTA).map((st) => (
                          <option key={st.value} value={st.value}>
                            {st.value === 'perdida' || st.value === 'descartada'
                              ? `${st.label} (auto-borra)`
                              : st.label}
                          </option>
                        ))}
                      </select>

                      <div className="grid grid-cols-3 sm:flex items-center gap-1.5">
                        <a
                          href={subasta.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-brand-50 dark:bg-brand-950/50 text-brand-700 dark:text-brand-300 hover:bg-brand-100 dark:hover:bg-brand-900/60 transition-colors"
                          title="Abrir publicación en eBay"
                        >
                          <ExternalLink className="h-4 w-4" />
                          <span>eBay</span>
                        </a>

                        <button
                          type="button"
                          onClick={() => openEditModal(subasta)}
                          aria-label="Editar subasta"
                          className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 sm:px-2.5 py-2 rounded-xl text-xs font-semibold border border-gray-200 dark:border-gray-700 sm:border-transparent text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors cursor-pointer"
                          title="Editar subasta"
                        >
                          <Edit2 className="h-4 w-4" />
                          <span className="sm:hidden">Editar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDelete(subasta.id)}
                          aria-label={confirmDeleteId === subasta.id ? 'Confirmar eliminación' : 'Eliminar subasta'}
                          className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 sm:px-2.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                            confirmDeleteId === subasta.id
                              ? 'bg-red-600 border-red-600 text-white hover:bg-red-700'
                              : 'border-red-200 dark:border-red-900/50 sm:border-transparent text-red-500 hover:text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40'
                          }`}
                          title={confirmDeleteId === subasta.id ? 'Pulsa otra vez para confirmar' : 'Eliminar subasta'}
                        >
                          <Trash2 className="h-4 w-4" />
                          <span className={confirmDeleteId === subasta.id ? '' : 'sm:hidden'}>
                            {confirmDeleteId === subasta.id ? '¿Seguro?' : 'Borrar'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* MODAL: NUEVA / EDITAR SUBASTA */}
      {formModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs"
            onClick={() => setFormModalOpen(false)}
          />
          <div className="relative z-10 w-full sm:max-w-xl max-h-[92vh] overflow-y-auto bg-white dark:bg-gray-900 rounded-t-2xl sm:rounded-2xl border border-gray-200 dark:border-gray-800 shadow-2xl">
            <div className="sticky top-0 z-10 bg-white dark:bg-gray-900 px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Gavel className="h-5 w-5 text-brand-600 dark:text-brand-400" />
                <h2 className="text-base font-extrabold text-gray-900 dark:text-white">
                  {editingId ? 'Editar Subasta' : 'Nueva Subasta de eBay'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setFormModalOpen(false)}
                aria-label="Cerrar formulario"
                className="p-2 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="p-5 pb-7 sm:pb-5 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-center gap-2">
                  <XCircle className="h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Link de eBay + Autocompletar */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                  <LinkIcon className="h-3.5 w-3.5 text-brand-600" />
                  Link de la subasta en eBay *
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    required
                    value={form.url}
                    onChange={(e) => setForm((p) => ({ ...p, url: e.target.value }))}
                    onPaste={(e) => {
                      const pasted = e.clipboardData?.getData('text') || '';
                      if (pasted && /ebay\.(com|us|es|co\.uk)/i.test(pasted)) {
                        setTimeout(() => handleAutoFillFromEbay(pasted), 60);
                      }
                    }}
                    placeholder="https://www.ebay.com/itm/..."
                    className="flex-1 min-h-[44px] px-3 py-2.5 text-sm rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:border-brand-500 outline-none"
                  />
                  <button
                    type="button"
                    disabled={parsingEbay || !form.url.trim()}
                    onClick={() => handleAutoFillFromEbay()}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800 hover:bg-brand-100 dark:hover:bg-brand-900/60 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                  >
                    {parsingEbay ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Leyendo eBay...</span>
                      </>
                    ) : (
                      <>
                        <Wand2 className="h-4 w-4" />
                        <span>Autocompletar</span>
                      </>
                    )}
                  </button>
                </div>

                {parseFeedback && (
                  <div
                    className={`p-2.5 rounded-xl text-xs font-semibold flex items-start gap-2 border ${
                      parseFeedback.type === 'ok'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : parseFeedback.type === 'warn'
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : 'bg-red-50 border-red-200 text-red-700'
                    }`}
                  >
                    {parseFeedback.type === 'ok' ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    )}
                    <span>{parseFeedback.message}</span>
                  </div>
                )}

                {form.imagen && (
                  <div className="flex items-center gap-2.5 p-2 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700">
                    <img
                      src={form.imagen}
                      alt="Vista previa"
                      className="w-11 h-11 rounded-lg object-cover border border-gray-200 dark:border-gray-700"
                    />
                    <div className="text-[11px] text-gray-500 dark:text-gray-400">
                      <p className="font-bold text-gray-700 dark:text-gray-200">
                        Imagen detectada de eBay
                      </p>
                      {form.precioActualEbay !== null && form.precioActualEbay !== undefined && (
                        <p>Puja actual en eBay: {formatUSD(form.precioActualEbay)}</p>
                      )}
                    </div>
                  </div>
                )}

                {duplicateMatch && (
                  <div className="mt-1.5 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    <span>
                      Aviso: ya existe una subasta activa con este mismo Item ID (
                      <strong>{duplicateMatch.titulo}</strong>).
                    </span>
                  </div>
                )}
              </div>

              {/* Título */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-700 dark:text-gray-300">
                  Nombre / Artículo *
                </label>
                <input
                  type="text"
                  required
                  value={form.titulo}
                  onChange={(e) => setForm((p) => ({ ...p, titulo: e.target.value }))}
                  placeholder="Ej: Dell Latitude 5420 i5 16GB 256GB"
                  className="w-full min-h-[44px] px-3 py-2.5 text-sm rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:border-brand-500 outline-none"
                />
              </div>

              {/* Fecha y hora de cierre + atajos */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-gray-700 dark:text-gray-300 block">
                  Fecha y hora de cierre (tu hora local) *
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { label: '+5m', mins: 5 },
                    { label: '+30m', mins: 30 },
                    { label: '+2h', mins: 120 },
                    { label: '+24h', mins: 1440 },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setQuickOffsetMinutes(opt.mins)}
                      className="min-h-[36px] text-xs font-bold rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-brand-50 hover:text-brand-700 cursor-pointer"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <input
                  type="datetime-local"
                  required
                  value={form.fechaCierreLocal}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, fechaCierreLocal: e.target.value }))
                  }
                  className="w-full min-h-[44px] px-3 py-2.5 text-sm rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:border-brand-500 outline-none"
                />
              </div>

              {/* Presets 1-clic */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-brand-600" />
                    Aplicar preset de costos
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setFormModalOpen(false);
                      openConfigModal();
                    }}
                    className="text-[11px] font-bold text-brand-600 dark:text-brand-400 hover:underline cursor-pointer"
                  >
                    Editar presets
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => applyPresetToForm('laptop')}
                    className={`min-h-[42px] flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      form.categoriaPreset === 'laptop'
                        ? 'bg-brand-50 dark:bg-brand-950/60 border-brand-500 text-brand-700 dark:text-brand-300'
                        : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'
                    }`}
                  >
                    <Laptop className="h-4 w-4" />
                    <span>Laptop</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPresetToForm('componente')}
                    className={`min-h-[42px] flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      form.categoriaPreset === 'componente'
                        ? 'bg-brand-50 dark:bg-brand-950/60 border-brand-500 text-brand-700 dark:text-brand-300'
                        : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'
                    }`}
                  >
                    <Cpu className="h-4 w-4" />
                    <span>Componente</span>
                  </button>
                </div>
              </div>

              {/* Campos de cálculo */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="col-span-2 sm:col-span-3 space-y-1">
                  <label className="text-xs font-bold text-gray-700 dark:text-gray-300">
                    Precio de Venta estimado ($) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.precioVenta}
                    onChange={(e) => setForm((p) => ({ ...p, precioVenta: e.target.value }))}
                    placeholder="Ej: 280"
                    className="w-full min-h-[44px] px-3 py-2.5 text-sm font-bold rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:border-brand-500 outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-600 dark:text-gray-400">
                    Envío USA ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.envioUsa}
                    onChange={(e) => setForm((p) => ({ ...p, envioUsa: e.target.value }))}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:border-brand-500 outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-600 dark:text-gray-400">
                    Envío Vzla ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.envioVzla}
                    onChange={(e) => setForm((p) => ({ ...p, envioVzla: e.target.value }))}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:border-brand-500 outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-600 dark:text-gray-400">
                    Extras / Tax ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.extras}
                    onChange={(e) => setForm((p) => ({ ...p, extras: e.target.value }))}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:border-brand-500 outline-none"
                  />
                </div>

                <div className="col-span-2 sm:col-span-3 space-y-1">
                  <label className="text-xs font-semibold text-gray-600 dark:text-gray-400">
                    Ganancia deseada ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.ganancia}
                    onChange={(e) => setForm((p) => ({ ...p, ganancia: e.target.value }))}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:border-brand-500 outline-none"
                  />
                </div>
              </div>

              {/* Resultado en vivo */}
              <div
                className={`p-4 rounded-xl border flex items-center justify-between gap-3 ${
                  formCalc.esRentable
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-red-50 border-red-200'
                }`}
              >
                <div>
                  <p className="text-xs font-bold text-gray-700 dark:text-gray-200">
                    Puja Máxima calculada
                  </p>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    Venta {formatUSD(formCalc.precioVenta)} − Deducciones{' '}
                    {formatUSD(formCalc.totalDeducciones)}
                  </p>
                  {!formCalc.esRentable && form.precioVenta !== '' && (
                    <p className="text-[11px] font-bold text-red-600 dark:text-red-400 mt-0.5 flex items-center gap-1">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Costos + ganancia superan el precio de venta
                    </p>
                  )}
                </div>
                <div
                  className={`text-2xl font-extrabold font-mono ${
                    formCalc.esRentable
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {formatUSD(formCalc.pujaMaxima)}
                </div>
              </div>

              {/* Estado y Notas */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-700 dark:text-gray-300">
                    Estado
                  </label>
                  <select
                    value={form.estado}
                    onChange={(e) => setForm((p) => ({ ...p, estado: e.target.value }))}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white outline-none"
                  >
                    {Object.values(ESTADOS_SUBASTA).map((st) => (
                      <option key={st.value} value={st.value}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-700 dark:text-gray-300">
                    Notas (opcional)
                  </label>
                  <input
                    type="text"
                    value={form.notas}
                    onChange={(e) => setForm((p) => ({ ...p, notas: e.target.value }))}
                    placeholder="Ej: Grupo Gixen #1, sin cargador"
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 pt-3 border-t border-gray-100 dark:border-gray-800">
                <button
                  type="button"
                  onClick={() => setFormModalOpen(false)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 sm:bg-transparent hover:bg-gray-200 dark:hover:bg-gray-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl text-xs font-bold bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white shadow-sm cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{editingId ? 'Guardar Cambios' : 'Guardar Subasta'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CONFIGURACIÓN DE ALERTAS Y PRESETS */}
      {configModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs"
            onClick={() => setConfigModalOpen(false)}
          />
          <div className="relative z-10 w-full sm:max-w-xl max-h-[92vh] overflow-y-auto bg-white dark:bg-gray-900 rounded-t-2xl sm:rounded-2xl border border-gray-200 dark:border-gray-800 shadow-2xl">
            <div className="sticky top-0 z-10 bg-white dark:bg-gray-900 px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Settings className="h-5 w-5 text-brand-600 dark:text-brand-400" />
                <h2 className="text-base font-extrabold text-gray-900 dark:text-white">
                  Configuración de Alertas y Presets
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setConfigModalOpen(false)}
                aria-label="Cerrar configuración"
                className="p-2 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveConfig} className="p-5 pb-7 sm:pb-5 space-y-5">
              {/* Alertas WhatsApp */}
              <div className="space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-brand-600 dark:text-brand-400">
                  Reglas de Alerta por Telegram (Grupo Smartbits)
                </h3>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                      1er aviso (min antes)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="1440"
                      required
                      value={configDraft.minutosAlerta?.[0] ?? 30}
                      onChange={(e) =>
                        setConfigDraft((prev) => ({
                          ...prev,
                          minutosAlerta: [e.target.value, prev.minutosAlerta?.[1] ?? ''],
                        }))
                      }
                      className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                      2do aviso (min antes)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="1440"
                      placeholder="Ej: 10 (0 = off)"
                      value={configDraft.minutosAlerta?.[1] ?? ''}
                      onChange={(e) =>
                        setConfigDraft((prev) => ({
                          ...prev,
                          minutosAlerta: [prev.minutosAlerta?.[0] ?? 30, e.target.value],
                        }))
                      }
                      className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white outline-none"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-3 p-3.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(configDraft.avisarSiCargadaSniper)}
                    onChange={(e) =>
                      setConfigDraft((prev) => ({
                        ...prev,
                        avisarSiCargadaSniper: e.target.checked,
                      }))
                    }
                    className="mt-0.5 h-5 w-5 rounded accent-brand-600 cursor-pointer shrink-0"
                  />
                  <div className="text-xs">
                    <p className="font-bold text-gray-800 dark:text-gray-100">
                      Avisar incluso si ya está marcada como "Cargada en Sniper"
                    </p>
                    <p className="text-gray-500 dark:text-gray-400 mt-0.5">
                      Si lo desactivas, solo recibirás alertas por Telegram de las subastas que aún sigan pendientes.
                    </p>
                  </div>
                </label>
              </div>

              {/* Presets Editables */}
              <div className="space-y-3 pt-2 border-t border-gray-100 dark:border-gray-800">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-brand-600 dark:text-brand-400">
                    Presets de Calculadora ($)
                  </h3>
                  <button
                    type="button"
                    onClick={resetConfigDefaults}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Restaurar
                  </button>
                </div>

                {['laptop', 'componente'].map((key) => (
                  <div
                    key={key}
                    className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/40 space-y-2.5"
                  >
                    <p className="text-xs font-extrabold text-gray-800 dark:text-gray-100 flex items-center gap-1.5">
                      {key === 'laptop' ? (
                        <Laptop className="h-4 w-4 text-brand-600" />
                      ) : (
                        <Cpu className="h-4 w-4 text-brand-600" />
                      )}
                      Preset {key === 'laptop' ? 'Laptop' : 'Componente'}
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { field: 'envioUsa', label: 'Envío USA' },
                        { field: 'envioVzla', label: 'Envío Vzla' },
                        { field: 'extras', label: 'Extras' },
                        { field: 'ganancia', label: 'Ganancia' },
                      ].map(({ field, label }) => (
                        <div key={field} className="space-y-1">
                          <label className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                            {label} ($)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={configDraft.presets?.[key]?.[field] ?? 0}
                            onChange={(e) =>
                              setConfigDraft((prev) => ({
                                ...prev,
                                presets: {
                                  ...prev.presets,
                                  [key]: {
                                    ...prev.presets[key],
                                    [field]: e.target.value,
                                  },
                                },
                              }))
                            }
                            className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-bold rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-white outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Vista previa del mensaje de WhatsApp + Botón de prueba */}
              <div className="space-y-2.5 pt-2 border-t border-gray-100 dark:border-gray-800">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Vista previa del mensaje de Telegram
                  </h3>
                  <button
                    type="button"
                    disabled={testingWa}
                    onClick={handleSendTestWhatsApp}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white cursor-pointer transition-colors"
                  >
                    {testingWa ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Enviando...</span>
                      </>
                    ) : (
                      <>
                        <Send className="h-3.5 w-3.5" />
                        <span>Enviar alerta de prueba</span>
                      </>
                    )}
                  </button>
                </div>

                {waTestFeedback && (
                  <div
                    className={`p-2.5 rounded-xl text-xs font-semibold flex items-start gap-2 border ${
                      waTestFeedback.type === 'ok'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-red-50 border-red-200 text-red-700'
                    }`}
                  >
                    {waTestFeedback.type === 'ok' ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    )}
                    <span>{waTestFeedback.message}</span>
                  </div>
                )}

                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-sans whitespace-pre-line text-emerald-950 dark:text-emerald-100 leading-relaxed">
                  {generarPreviewWhatsApp(
                    previewSubasta,
                    configDraft.minutosAlerta?.[1] || configDraft.minutosAlerta?.[0] || 10
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 pt-3 border-t border-gray-100 dark:border-gray-800">
                <button
                  type="button"
                  onClick={() => setConfigModalOpen(false)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 sm:bg-transparent hover:bg-gray-200 dark:hover:bg-gray-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl text-xs font-bold bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white shadow-sm cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Guardar</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
