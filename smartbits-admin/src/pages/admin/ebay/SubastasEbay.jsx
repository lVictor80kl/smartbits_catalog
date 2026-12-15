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
  Wand2,
  Send,
  SlidersHorizontal,
  MoreVertical,
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import {
  ESTADOS_SUBASTA,
  DEFAULT_SUBASTAS_CONFIG,
  DEFAULT_TELEGRAM_TEMPLATE,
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

  // Modal de Acciones rápido (móvil)
  const [actionsModalOpen, setActionsModalOpen] = useState(false);

  // Modal Crear / Editar subasta
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(() => createEmptyForm(DEFAULT_SUBASTAS_CONFIG, 'laptop'));
  const [formError, setFormError] = useState('');
  const [parsingEbay, setParsingEbay] = useState(false);
  const [parseFeedback, setParseFeedback] = useState(null);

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
    if (!formModalOpen && !configModalOpen && !actionsModalOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setFormModalOpen(false);
        setConfigModalOpen(false);
        setActionsModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [formModalOpen, configModalOpen, actionsModalOpen]);

  // Suscripción en tiempo real a Firestore
  useEffect(() => {
    setLoading(true);
    setDbError('');

    const handleErr = (err) => {
      if (err?.code === 'permission-denied') {
        setDbError(
          'Permisos de Firestore pendientes: despliega las reglas (firebase deploy --only firestore:rules).'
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
    let enSniper = 0;
    let urgentes = 0;
    let ganadas = 0;

    for (const s of subastas) {
      const activa = esEstadoActivo(s.estado);
      const cierreMs = new Date(s.fechaCierre).getTime() || 0;
      const diff = cierreMs - nowMs;

      if (activa) {
        activas++;
        if (s.estado === 'pendiente') sinSniper++;
        if (s.estado === 'cargada_sniper') enSniper++;
        if (diff > 0 && diff <= 2 * 60 * 60 * 1000) urgentes++;
      } else if (s.estado === 'ganada') {
        ganadas++;
      }
    }

    return { activas, sinSniper, enSniper, urgentes, ganadas };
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

  const formCalc = useMemo(() => calcularPujaMaxima(form), [form]);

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
    setActionsModalOpen(false);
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

  const openConfigModal = () => {
    setActionsModalOpen(false);
    setConfigDraft({
      ...config,
      minutosAlerta: [...(config.minutosAlerta || [30, 10])],
      plantillaTelegram: config.plantillaTelegram || DEFAULT_TELEGRAM_TEMPLATE,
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
          plantilla: configDraft.plantillaTelegram || DEFAULT_TELEGRAM_TEMPLATE,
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
      plantillaTelegram:
        typeof configDraft.plantillaTelegram === 'string' &&
        configDraft.plantillaTelegram.trim()
          ? configDraft.plantillaTelegram.trim()
          : DEFAULT_TELEGRAM_TEMPLATE,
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
    { id: 'cargadas', label: 'En Sniper', count: stats.enSniper },
    { id: 'ganadas', label: 'Ganadas (30d)', count: stats.ganadas },
    { id: 'todas', label: 'Todas', count: subastas.length },
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-3.5 sm:space-y-4">
      {/* Toast flotante */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 left-4 right-4 sm:left-auto sm:right-4 z-50 bg-slate-900 dark:bg-brand-600 text-white text-xs font-semibold px-4 py-3 rounded-xl shadow-lg flex items-center gap-2 justify-center sm:justify-start">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 dark:text-white shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* HEADER COMPACTO (las subastas arrancan rápido arriba en móvil) */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-teal-50 dark:bg-teal-950/80 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800/70 shrink-0">
            <Gavel className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
                Subastas eBay
              </h1>
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                <Cloud className="h-3 w-3" />
                En vivo
              </span>
            </div>
            <p className="hidden md:block text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
              Alertas Telegram {(config.minutosAlerta || []).map((m) => `${m}m`).join(' y ')} antes · Mes {monthlyStats.mes}:{' '}
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                {monthlyStats.ganadas || 0} ganadas
              </span>
              {' / '}
              <span className="text-red-500 dark:text-red-400 font-semibold">
                {monthlyStats.perdidas || 0} perdidas
              </span>
            </p>
          </div>
        </div>

        {/* Botones cabecera: en móvil botón compacto "Acciones" + "+ Nueva"; en desktop ambos directos */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActionsModalOpen(true)}
            className="md:hidden min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 text-slate-700 dark:text-neutral-100 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <MoreVertical className="h-4 w-4" />
            <span>Acciones</span>
          </button>

          <button
            type="button"
            onClick={openConfigModal}
            className="hidden md:inline-flex min-h-[40px] items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 text-slate-700 dark:text-neutral-100 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <Settings className="h-4 w-4" />
            <span>Alertas y Presets</span>
          </button>

          <button
            type="button"
            onClick={openNewModal}
            className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-xl text-xs font-bold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span>Nueva</span>
            <span className="hidden sm:inline">Subasta</span>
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

      {/* BARRA ÚNICA DE FILTROS + BUSCADOR (sin tarjetas redundantes) */}
      <div className="flex flex-col md:flex-row gap-2.5 md:items-center md:justify-between">
        {/* Móvil: lista desplegable de filtros (ocupa 1 sola fila compacta) */}
        <div className="flex items-center gap-2 md:hidden">
          <div className="relative flex-1">
            <SlidersHorizontal className="h-4 w-4 text-teal-600 dark:text-teal-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              aria-label="Filtrar subastas"
              className="w-full min-h-[42px] pl-9 pr-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-brand-500 cursor-pointer"
            >
              {filterTabs.map((tab) => (
                <option key={tab.id} value={tab.id}>
                  {tab.label} ({tab.count})
                </option>
              ))}
            </select>
          </div>
          {stats.urgentes > 0 && (
            <span className="min-h-[42px] px-3 rounded-xl text-xs font-extrabold tabular-nums bg-red-100 text-red-700 border border-red-200 inline-flex items-center gap-1 shrink-0">
              <Clock className="h-3.5 w-3.5" />
              {stats.urgentes} &lt;2h
            </span>
          )}
        </div>

        {/* Desktop: píldoras de filtro con contador (única barra, sin KPIs duplicados) */}
        <div className="hidden md:flex flex-wrap items-center gap-1.5">
          {filterTabs.map((tab) => {
            const active = filtro === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFiltro(tab.id)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 ${
                  active
                    ? 'bg-brand-600 text-white border border-brand-600 shadow-xs'
                    : 'bg-white dark:bg-slate-800/90 text-slate-700 dark:text-neutral-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded-full font-extrabold ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-neutral-200'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
          {stats.urgentes > 0 && (
            <span className="min-h-[38px] px-3 rounded-xl text-xs font-extrabold tabular-nums bg-red-100 text-red-700 border border-red-200 inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {stats.urgentes} cierran &lt;2h
            </span>
          )}
        </div>

        {/* Buscador */}
        <div className="relative w-full md:w-72">
          <Search className="h-4 w-4 text-slate-400 dark:text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar artículo, Item ID o nota..."
            className="w-full min-h-[42px] md:min-h-[38px] pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-400 focus:border-brand-500 outline-none"
          />
        </div>
      </div>

      {/* LISTA DE SUBASTAS */}
      {loading ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center flex flex-col items-center gap-2">
          <Loader2 className="h-6 w-6 animate-spin text-brand-600 dark:text-brand-400" />
          <p className="text-xs font-semibold text-slate-500 dark:text-neutral-300">
            Sincronizando subastas con Firestore...
          </p>
        </div>
      ) : subastasFiltradas.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center">
          <div className="w-12 h-12 rounded-2xl bg-teal-50 dark:bg-teal-950/80 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800/70 flex items-center justify-center mx-auto mb-3">
            <Gavel className="h-6 w-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            {subastas.length === 0
              ? 'Aún no hay subastas cargadas'
              : 'No hay subastas en este filtro'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-neutral-400 mt-1 max-w-md mx-auto">
            {subastas.length === 0
              ? 'Agrega tu primera subasta de eBay para sincronizarla con tu socio en tiempo real.'
              : 'Prueba cambiando de filtro o limpiando la búsqueda.'}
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
              ? 'border-red-300 dark:border-red-800'
              : activa && countdown.urgencia === 'critica'
              ? 'border-red-400 dark:border-red-700 ring-1 ring-red-200 dark:ring-red-900/40'
              : activa && countdown.urgencia === 'pronta'
              ? 'border-amber-300 dark:border-amber-700/80'
              : 'border-slate-200 dark:border-slate-800';

            const timerBadge = !activa
              ? 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-neutral-300 dark:border-slate-700'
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
                className={`bg-white dark:bg-slate-900 border ${urgencyBorder} rounded-2xl p-4 shadow-xs transition-all`}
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
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-neutral-200 border border-slate-200 dark:border-slate-700">
                          {subasta.categoriaPreset === 'laptop' ? (
                            <Laptop className="h-3 w-3" />
                          ) : (
                            <Cpu className="h-3 w-3" />
                          )}
                          {subasta.categoriaPreset === 'laptop' ? 'Laptop' : 'Componente'}
                        </span>
                      )}
                    </div>

                    <div className="flex items-start gap-3">
                      {subasta.imagen && (
                        <img
                          src={subasta.imagen}
                          alt={subasta.titulo}
                          className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800"
                          loading="lazy"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug break-words">
                          {subasta.titulo}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-neutral-300 mt-0.5">
                          Cierra:{' '}
                          <span className="font-semibold text-slate-700 dark:text-white">
                            {formatFechaCorta(subasta.fechaCierre)}
                          </span>
                          {subasta.precioActualEbay !== null &&
                            subasta.precioActualEbay !== undefined && (
                              <span className="ml-2 font-semibold text-blue-600 dark:text-sky-400">
                                Puja eBay: {formatUSD(subasta.precioActualEbay)}
                              </span>
                            )}
                          {subasta.ebayItemId && (
                            <span className="ml-2 font-mono text-[11px] text-slate-400 dark:text-neutral-400">
                              #{subasta.ebayItemId}
                            </span>
                          )}
                        </p>
                        {subasta.notas && (
                          <p className="text-xs italic text-slate-600 dark:text-neutral-300 mt-1">
                            Nota: {subasta.notas}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Desglose compacto con alto contraste en Dark Mode */}
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-neutral-300 pt-0.5">
                      <span>
                        Venta:{' '}
                        <strong className="text-slate-900 dark:text-white">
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
                        <span className="text-xs font-semibold text-red-700 dark:text-red-200 flex items-center gap-1.5">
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

                  {/* Columna derecha: Puja Máxima + Acciones */}
                  <div className="flex flex-col items-stretch lg:items-end justify-between gap-3 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100 dark:border-slate-800 lg:min-w-[260px]">
                    {/* Caja Puja Máxima + Copiar */}
                    <div className="flex items-center justify-between lg:justify-end gap-3 bg-slate-50 dark:bg-slate-800/70 lg:bg-transparent lg:dark:bg-transparent p-3 lg:p-0 rounded-xl">
                      <div className="text-left lg:text-right">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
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
                        className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 text-slate-800 dark:text-white hover:bg-teal-50 hover:text-teal-700 dark:hover:bg-slate-700 transition-colors cursor-pointer"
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

                    {/* Controles de estado y botones */}
                    <div className="grid grid-cols-1 sm:flex items-center gap-2 lg:justify-end">
                      <select
                        value={subasta.estado}
                        onChange={(e) => handleChangeEstado(subasta, e.target.value)}
                        aria-label="Cambiar estado de subasta"
                        className="w-full sm:w-auto min-h-[40px] text-xs font-semibold px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white cursor-pointer"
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
                          className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-brand-600 hover:bg-brand-700 text-white transition-colors"
                          title="Abrir publicación en eBay"
                        >
                          <ExternalLink className="h-4 w-4" />
                          <span>eBay</span>
                        </a>

                        <button
                          type="button"
                          onClick={() => openEditModal(subasta)}
                          aria-label="Editar subasta"
                          className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 sm:px-2.5 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 sm:border-transparent bg-white dark:bg-slate-800 sm:bg-transparent sm:dark:bg-transparent text-slate-700 dark:text-neutral-200 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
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
                              : 'border-red-200 dark:border-red-900/60 sm:border-transparent text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50'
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

      {/* MODAL ACCIONES RÁPIDAS (MÓVIL) */}
      {actionsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
            onClick={() => setActionsModalOpen(false)}
          />
          <div className="relative z-10 w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 pb-7 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Acciones y Resumen
              </h2>
              <button
                type="button"
                onClick={() => setActionsModalOpen(false)}
                aria-label="Cerrar menú de acciones"
                className="p-2 rounded-lg text-slate-500 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Resumen compacto del mes y alertas */}
            <div className="space-y-2.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-slate-700 dark:text-neutral-200">
                  {config.avisarSiCargadaSniper ? (
                    <Bell className="h-4 w-4 text-teal-600 dark:text-teal-400 shrink-0" />
                  ) : (
                    <BellOff className="h-4 w-4 text-amber-500 shrink-0" />
                  )}
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">
                      Alertas: {(config.minutosAlerta || []).map((m) => `${m}m`).join(' y ')} antes
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-neutral-400">
                      {config.avisarSiCargadaSniper ? 'Incluye cargadas en Sniper' : 'Solo pendientes'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Database className="h-4 w-4 text-teal-600 dark:text-teal-400 shrink-0" />
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">
                      Resumen Mes {monthlyStats.mes}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-neutral-300 mt-0.5">
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                        {monthlyStats.ganadas || 0} ganadas
                      </span>
                      {' · '}
                      <span className="text-red-600 dark:text-red-400 font-bold">
                        {monthlyStats.perdidas || 0} perdidas
                      </span>
                      {' · '}
                      <span>{stats.sinSniper} sin sniper</span>
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 pt-1">
              <button
                type="button"
                onClick={openNewModal}
                className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-brand-600 hover:bg-brand-700 text-white cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Nueva Subasta de eBay</span>
              </button>

              <button
                type="button"
                onClick={openConfigModal}
                className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                <Settings className="h-4 w-4" />
                <span>Configurar Alertas y Presets</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: NUEVA / EDITAR SUBASTA */}
      {formModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
            onClick={() => setFormModalOpen(false)}
          />
          <div className="relative z-10 w-full sm:max-w-xl max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl">
            <div className="sticky top-0 z-10 bg-white dark:bg-slate-900 px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Gavel className="h-5 w-5 text-brand-600 dark:text-brand-400" />
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                  {editingId ? 'Editar Subasta' : 'Nueva Subasta de eBay'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setFormModalOpen(false)}
                aria-label="Cerrar formulario"
                className="p-2 rounded-lg text-slate-500 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="p-5 pb-7 sm:pb-5 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 dark:text-red-200 flex items-center gap-2">
                  <XCircle className="h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Link de eBay + Autocompletar */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-neutral-200 flex items-center gap-1.5">
                  <LinkIcon className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" />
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
                    className="flex-1 min-h-[44px] px-3 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-400 focus:border-brand-500 outline-none"
                  />
                  <button
                    type="button"
                    disabled={parsingEbay || !form.url.trim()}
                    onClick={() => handleAutoFillFromEbay()}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold bg-brand-600 hover:bg-brand-700 text-white disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-neutral-400 inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors"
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
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:text-emerald-200'
                        : parseFeedback.type === 'warn'
                        ? 'bg-amber-50 border-amber-200 text-amber-800 dark:text-amber-200'
                        : 'bg-red-50 border-red-200 text-red-700 dark:text-red-200'
                    }`}
                  >
                    {parseFeedback.type === 'ok' ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    )}
                    <span>{parseFeedback.message}</span>
                  </div>
                )}

                {form.imagen && (
                  <div className="flex items-center gap-2.5 p-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    <img
                      src={form.imagen}
                      alt="Vista previa"
                      className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                    />
                    <div className="text-[11px] text-slate-600 dark:text-neutral-300">
                      <p className="font-bold text-slate-800 dark:text-white">
                        Imagen detectada de eBay
                      </p>
                      {form.precioActualEbay !== null && form.precioActualEbay !== undefined && (
                        <p>Puja actual en eBay: {formatUSD(form.precioActualEbay)}</p>
                      )}
                    </div>
                  </div>
                )}

                {duplicateMatch && (
                  <div className="mt-1.5 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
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
                <label className="text-xs font-bold text-slate-700 dark:text-neutral-200">
                  Nombre / Artículo *
                </label>
                <input
                  type="text"
                  required
                  value={form.titulo}
                  onChange={(e) => setForm((p) => ({ ...p, titulo: e.target.value }))}
                  placeholder="Ej: Dell Latitude 5420 i5 16GB 256GB"
                  className="w-full min-h-[44px] px-3 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-400 focus:border-brand-500 outline-none"
                />
              </div>

              {/* Fecha y hora de cierre + atajos */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700 dark:text-neutral-200 block">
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
                      className="min-h-[36px] text-xs font-bold rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-neutral-200 border border-slate-200 dark:border-slate-700 hover:bg-teal-50 hover:text-teal-700 dark:hover:bg-slate-700 dark:hover:text-white cursor-pointer transition-colors"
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
                  className="w-full min-h-[44px] px-3 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:border-brand-500 outline-none"
                />
              </div>

              {/* Presets 1-clic con contraste alto en modo claro y oscuro */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 dark:text-neutral-200 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" />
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
                        ? 'bg-brand-600 border-brand-600 text-white shadow-xs'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-neutral-200 hover:bg-slate-50 dark:hover:bg-slate-700'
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
                        ? 'bg-brand-600 border-brand-600 text-white shadow-xs'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-neutral-200 hover:bg-slate-50 dark:hover:bg-slate-700'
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
                  <label className="text-xs font-bold text-slate-700 dark:text-neutral-200">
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
                    className="w-full min-h-[44px] px-3 py-2.5 text-sm font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-400 focus:border-brand-500 outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                    Envío USA ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.envioUsa}
                    onChange={(e) => setForm((p) => ({ ...p, envioUsa: e.target.value }))}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:border-brand-500 outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                    Envío Vzla ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.envioVzla}
                    onChange={(e) => setForm((p) => ({ ...p, envioVzla: e.target.value }))}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:border-brand-500 outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                    Extras / Tax ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.extras}
                    onChange={(e) => setForm((p) => ({ ...p, extras: e.target.value }))}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:border-brand-500 outline-none"
                  />
                </div>

                <div className="col-span-2 sm:col-span-3 space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                    Ganancia deseada ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.ganancia}
                    onChange={(e) => setForm((p) => ({ ...p, ganancia: e.target.value }))}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:border-brand-500 outline-none"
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
                  <p className="text-xs font-bold text-slate-800 dark:text-white">
                    Puja Máxima calculada
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-neutral-300">
                    Venta {formatUSD(formCalc.precioVenta)} − Deducciones{' '}
                    {formatUSD(formCalc.totalDeducciones)}
                  </p>
                  {!formCalc.esRentable && form.precioVenta !== '' && (
                    <p className="text-[11px] font-bold text-red-600 dark:text-red-300 mt-0.5 flex items-center gap-1">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Costos + ganancia superan el precio de venta
                    </p>
                  )}
                </div>
                <div
                  className={`text-2xl font-extrabold font-mono tabular-nums ${
                    formCalc.esRentable
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-red-600 dark:text-red-300'
                  }`}
                >
                  {formatUSD(formCalc.pujaMaxima)}
                </div>
              </div>

              {/* Estado y Notas */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-neutral-200">
                    Estado
                  </label>
                  <select
                    value={form.estado}
                    onChange={(e) => setForm((p) => ({ ...p, estado: e.target.value }))}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none"
                  >
                    {Object.values(ESTADOS_SUBASTA).map((st) => (
                      <option key={st.value} value={st.value}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-neutral-200">
                    Notas (opcional)
                  </label>
                  <input
                    type="text"
                    value={form.notas}
                    onChange={(e) => setForm((p) => ({ ...p, notas: e.target.value }))}
                    placeholder="Ej: Grupo Gixen #1, sin cargador"
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-400 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setFormModalOpen(false)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-neutral-200 bg-slate-100 dark:bg-slate-800 sm:bg-transparent hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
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
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
            onClick={() => setConfigModalOpen(false)}
          />
          <div className="relative z-10 w-full sm:max-w-xl max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl">
            <div className="sticky top-0 z-10 bg-white dark:bg-slate-900 px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Settings className="h-5 w-5 text-brand-600 dark:text-brand-400" />
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Configuración de Alertas y Presets
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setConfigModalOpen(false)}
                aria-label="Cerrar configuración"
                className="p-2 rounded-lg text-slate-500 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveConfig} className="p-5 pb-7 sm:pb-5 space-y-5">
              {/* Alertas Telegram */}
              <div className="space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-brand-600 dark:text-brand-400">
                  Reglas de Alerta por Telegram (Grupo Smartbits)
                </h3>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-neutral-200">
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
                      className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-neutral-200">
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
                      className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 cursor-pointer">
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
                    <p className="font-bold text-slate-800 dark:text-white">
                      Avisar incluso si ya está marcada como "Cargada en Sniper"
                    </p>
                    <p className="text-slate-600 dark:text-neutral-300 mt-0.5">
                      Si lo desactivas, solo recibirás alertas por Telegram de las subastas que aún sigan pendientes.
                    </p>
                  </div>
                </label>
              </div>

              {/* Presets Editables */}
              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-brand-600 dark:text-brand-400">
                    Presets de Calculadora ($)
                  </h3>
                  <button
                    type="button"
                    onClick={resetConfigDefaults}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 dark:text-neutral-300 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Restaurar
                  </button>
                </div>

                {['laptop', 'componente'].map((key) => (
                  <div
                    key={key}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 space-y-2.5"
                  >
                    <p className="text-xs font-extrabold text-slate-800 dark:text-white flex items-center gap-1.5">
                      {key === 'laptop' ? (
                        <Laptop className="h-4 w-4 text-brand-600 dark:text-brand-400" />
                      ) : (
                        <Cpu className="h-4 w-4 text-brand-600 dark:text-brand-400" />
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
                          <label className="text-[11px] font-semibold text-slate-600 dark:text-neutral-300">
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
                            className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Plantilla editable del mensaje de Telegram + Vista previa + Botón de prueba */}
              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Plantilla del mensaje de Telegram
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setConfigDraft((prev) => ({
                          ...prev,
                          plantillaTelegram: DEFAULT_TELEGRAM_TEMPLATE,
                        }))
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 dark:text-neutral-300 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Restaurar plantilla
                    </button>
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
                          <span>Enviar prueba</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Editor de plantilla */}
                <div className="space-y-2">
                  <textarea
                    rows={7}
                    value={configDraft.plantillaTelegram ?? DEFAULT_TELEGRAM_TEMPLATE}
                    onChange={(e) =>
                      setConfigDraft((prev) => ({
                        ...prev,
                        plantillaTelegram: e.target.value,
                      }))
                    }
                    className="w-full p-3 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:border-brand-500 outline-none leading-relaxed"
                  />
                  <div className="flex flex-wrap gap-1">
                    {[
                      '{puja_maxima}',
                      '{minutos}',
                      '{titulo}',
                      '{precio_venta}',
                      '{envio_usa}',
                      '{envio_vzla}',
                      '{extras}',
                      '{ganancia}',
                      '{estado_sniper}',
                      '{nota}',
                      '{link}',
                    ].map((token) => (
                      <button
                        key={token}
                        type="button"
                        onClick={() =>
                          setConfigDraft((prev) => ({
                            ...prev,
                            plantillaTelegram: `${prev.plantillaTelegram || ''}${
                              (prev.plantillaTelegram || '').endsWith(' ') ||
                              (prev.plantillaTelegram || '').endsWith('\n')
                                ? ''
                                : ' '
                            }${token}`,
                          }))
                        }
                        className="px-2 py-1 rounded-md text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-neutral-200 border border-slate-200 dark:border-slate-700 hover:bg-teal-50 hover:text-teal-700 dark:hover:bg-slate-700 cursor-pointer"
                        title="Toca para insertar variable en el mensaje"
                      >
                        {token}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-neutral-400">
                    Usa <code className="font-mono">*texto*</code> para <strong>negrita</strong> en Telegram.
                  </p>
                </div>

                {waTestFeedback && (
                  <div
                    className={`p-2.5 rounded-xl text-xs font-semibold flex items-start gap-2 border ${
                      waTestFeedback.type === 'ok'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:text-emerald-200'
                        : 'bg-red-50 border-red-200 text-red-700 dark:text-red-200'
                    }`}
                  >
                    {waTestFeedback.type === 'ok' ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    )}
                    <span>{waTestFeedback.message}</span>
                  </div>
                )}

                <div className="space-y-1">
                  <p className="text-[11px] font-bold text-slate-600 dark:text-neutral-300">
                    Vista previa con datos de ejemplo:
                  </p>
                  <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-sans whitespace-pre-line text-emerald-950 dark:text-emerald-100 leading-relaxed">
                    {generarPreviewWhatsApp(
                      previewSubasta,
                      configDraft.minutosAlerta?.[1] || configDraft.minutosAlerta?.[0] || 10,
                      configDraft.plantillaTelegram
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setConfigModalOpen(false)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-neutral-200 bg-slate-100 dark:bg-slate-800 sm:bg-transparent hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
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
