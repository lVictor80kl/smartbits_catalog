import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Send, RotateCcw, Save, CheckCircle2, AlertTriangle, Package, MapPin
} from 'lucide-react';
import { auth } from '../firebase';
import ResponsiveSheet from './ui/ResponsiveSheet';

const DEFAULT_PLANTILLA_DISPONIBLE = `📍 *DISPONIBLE PARA RETIRO — {courier}*

📦 *Guía:* \`{guia}\`
{agencia}
{costo_bcv}

💻 *Laptop:* {laptop}
{cuenta_ebay}
{orden}`;

const DEFAULT_PLANTILLA_NUEVO_TRACKING = `📦 *NUEVO TRACKING USA — POR PREALERTAR*

💻 *Equipo:* {laptop}
🚚 *Courier USA:* {courier_usa}
🔖 *Tracking USA:* \`{tracking_usa}\`
{orden}
{cuenta_ebay}`;

const VARS_DISPONIBLE = [
  '{courier}',
  '{guia}',
  '{agencia}',
  '{costo_bcv}',
  '{laptop}',
  '{cuenta_ebay}',
  '{orden}',
  '{link_inventario}',
  '{link_ebay}',
  '{link_rastreo}',
];

const VARS_NUEVO_TRACKING = [
  '{laptop}',
  '{courier_usa}',
  '{tracking_usa}',
  '{orden}',
  '{cuenta_ebay}',
  '{link_compras}',
  '{link_ebay}',
];

async function getAdminAuthHeaders() {
  const user = auth.currentUser;
  if (!user) throw new Error('Debes iniciar sesión como administrador.');
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

function renderPreviewText(template, replacements) {
  let rendered = String(template || '');
  for (const [k, v] of Object.entries(replacements)) {
    rendered = rendered.split(k).join(v ?? '');
  }
  return rendered
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export default function TelegramLogisticaModal({ open, onClose }) {
  const [activeTab, setActiveTab] = useState('disponible'); // 'disponible' | 'nuevo_tracking'
  const [previewCourier, setPreviewCourier] = useState('zoom'); // 'zoom' | 'liberty'

  const [draft, setDraft] = useState({
    enabledDisponible: true,
    enabledNuevoTracking: true,
    plantillaDisponible: DEFAULT_PLANTILLA_DISPONIBLE,
    plantillaNuevoTracking: DEFAULT_PLANTILLA_NUEVO_TRACKING,
  });

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [botConfigured, setBotConfigured] = useState(true);
  const [feedback, setFeedback] = useState(null); // { type: 'ok' | 'err', text: string }

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setFeedback(null);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/ebay/telegram-config', { headers });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        throw new Error(data.error || `Error HTTP ${resp.status}`);
      }
      if (data.telegramConfig) {
        setDraft({
          enabledDisponible: data.telegramConfig.enabledDisponible !== false,
          enabledNuevoTracking: data.telegramConfig.enabledNuevoTracking !== false,
          plantillaDisponible: data.telegramConfig.plantillaDisponible || DEFAULT_PLANTILLA_DISPONIBLE,
          plantillaNuevoTracking: data.telegramConfig.plantillaNuevoTracking || DEFAULT_PLANTILLA_NUEVO_TRACKING,
        });
      }
      setBotConfigured(data.botConfigured !== false);
    } catch (err) {
      setFeedback({ type: 'err', text: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      loadConfig();
    }
  }, [open, loadConfig]);

  const currentField = activeTab === 'disponible' ? 'plantillaDisponible' : 'plantillaNuevoTracking';
  const currentDefault = activeTab === 'disponible' ? DEFAULT_PLANTILLA_DISPONIBLE : DEFAULT_PLANTILLA_NUEVO_TRACKING;
  const currentVars = activeTab === 'disponible' ? VARS_DISPONIBLE : VARS_NUEVO_TRACKING;

  const insertVariable = (token) => {
    setDraft((prev) => {
      const currentVal = prev[currentField] || '';
      const sep = !currentVal || currentVal.endsWith(' ') || currentVal.endsWith('\n') ? '' : ' ';
      return {
        ...prev,
        [currentField]: `${currentVal}${sep}${token}`,
      };
    });
  };

  const handleRestore = () => {
    setDraft((prev) => ({
      ...prev,
      [currentField]: currentDefault,
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/ebay/telegram-config', {
        method: 'PUT',
        headers,
        body: JSON.stringify(draft),
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        throw new Error(data.error || `Error HTTP ${resp.status}`);
      }
      setFeedback({ type: 'ok', text: 'Configuración y plantillas de Telegram guardadas.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/ebay/test-telegram', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          tipo: activeTab === 'disponible' ? 'disponible_agencia' : 'nuevo_tracking_sin_prealertar',
          courier: previewCourier,
          plantilla: draft[currentField],
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        throw new Error(data.error || `Error HTTP ${resp.status}`);
      }
      setFeedback({
        type: 'ok',
        text: 'Alerta de prueba enviada al grupo de Telegram de Logística.',
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err.message });
    } finally {
      setTesting(false);
    }
  };

  const previewText = useMemo(() => {
    if (activeTab === 'disponible') {
      const isZoom = previewCourier === 'zoom';
      return renderPreviewText(draft.plantillaDisponible, {
        '{courier}': isZoom ? '⚡ CASILLEROS ZOOM' : '🗽 LIBERTY EXPRESS',
        '{guia}': isZoom ? '1319998887' : 'WR01-502771879',
        '{agencia}': isZoom ? '🏢 *Agencia:* Oficina Zoom Destino' : '🏢 *Agencia:* Sucursal Liberty Express',
        '{costo_bcv}': isZoom ? '💵 *Costo BCV:* $28.50 (⏳ Pendiente)' : '',
        '{laptop}': 'Dell Latitude 5420 i5 16GB',
        '{cuenta_ebay}': '👤 *Cuenta eBay:* Socio',
        '{orden}': '🧾 *Orden:* `11-22334-55667`',
        '{link_inventario}': 'https://smartbits-catalog-eiyx.vercel.app/admin?highlight=ejemplo_id',
        '{link_ebay}': 'https://www.ebay.com/itm/123456789012',
        '{link_rastreo}': isZoom
          ? 'https://casilleros.zoom.red/portal/getTracking'
          : 'https://iqpack.libertyexpress.com/Tracking?nGuia=WR01-502771879',
      });
    }
    return renderPreviewText(draft.plantillaNuevoTracking, {
      '{laptop}': 'Lenovo ThinkPad T14 Gen 2 i5 16GB',
      '{courier_usa}': 'UPS',
      '{tracking_usa}': '1Z999AA10123456784',
      '{orden}': '🧾 *Orden:* `11-22334-55667`',
      '{cuenta_ebay}': '👤 *Cuenta eBay:* Socio',
      '{link_compras}': 'https://smartbits-catalog-eiyx.vercel.app/admin/compras-ebay',
      '{link_ebay}': 'https://www.ebay.com/itm/123456789012',
    });
  }, [activeTab, previewCourier, draft]);

  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      title="Alertas de Telegram (Logística)"
      subtitle="Personaliza el mensaje de aviso para retiro en Zoom/Liberty y nuevos trackings USA"
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {!botConfigured && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span>
              Faltan las variables <code>TELEGRAM_LOGISTICA_BOT_TOKEN</code> o{' '}
              <code>TELEGRAM_LOGISTICA_CHAT_ID</code> en Vercel. Agrégalas y haz redeploy para enviar alertas.
            </span>
          </div>
        )}

        {feedback && (
          <div
            className={`p-3 rounded-xl border text-xs font-medium flex items-start gap-2 ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Selector de tipo de alerta */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setActiveTab('disponible')}
            className={`px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
              activeTab === 'disponible'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <MapPin className="w-3.5 h-3.5 text-orange-500" />
            <span>Disponible para Retiro</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('nuevo_tracking')}
            className={`px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
              activeTab === 'nuevo_tracking'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Package className="w-3.5 h-3.5 text-indigo-500" />
            <span>Nuevo Tracking USA</span>
          </button>
        </div>

        {loading ? (
          <div className="p-6 text-center text-xs text-slate-500">Cargando configuración...</div>
        ) : (
          <>
            {/* Toggle activar/desactivar esta alerta */}
            <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
              <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-800 dark:text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={
                    activeTab === 'disponible'
                      ? draft.enabledDisponible
                      : draft.enabledNuevoTracking
                  }
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      [activeTab === 'disponible' ? 'enabledDisponible' : 'enabledNuevoTracking']:
                        e.target.checked,
                    }))
                  }
                  className="w-4 h-4 rounded accent-indigo-600"
                />
                <span>
                  {activeTab === 'disponible'
                    ? 'Enviar alerta cuando un equipo esté Disponible en Zoom o Liberty'
                    : 'Enviar alerta cuando entre un Nuevo Tracking USA por prealertar'}
                </span>
              </label>

              <button
                type="button"
                onClick={handleRestore}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-lg transition cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Restaurar plantilla</span>
              </button>
            </div>

            {/* Editor de plantilla */}
            <div className="space-y-2">
              <textarea
                rows={7}
                value={draft[currentField] ?? currentDefault}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    [currentField]: e.target.value,
                  }))
                }
                className="w-full px-3 py-2.5 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />

              {/* Chips de variables clicables */}
              <div className="flex flex-wrap gap-1.5">
                {currentVars.map((token) => (
                  <button
                    key={token}
                    type="button"
                    onClick={() => insertVariable(token)}
                    className="px-2 py-0.5 text-[11px] font-mono font-medium rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-indigo-100 dark:hover:bg-indigo-950 hover:text-indigo-700 dark:hover:text-indigo-300 border border-slate-200 dark:border-slate-700 transition cursor-pointer"
                  >
                    {token}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Usa <code className="font-mono">*texto*</code> para <strong>negrita</strong> y{' '}
                <code className="font-mono">`texto`</code> para código copiable en 1 toque. Los botones{' '}
                <strong>Ver en Inventario</strong>, <strong>Ver en eBay</strong> y <strong>Rastrear</strong> se adjuntan automáticamente debajo del mensaje.
              </p>
            </div>

            {/* Vista previa en vivo */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Vista previa del mensaje
                </span>
                {activeTab === 'disponible' && (
                  <div className="inline-flex items-center gap-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPreviewCourier('zoom')}
                      className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer ${
                        previewCourier === 'zoom'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Zoom
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewCourier('liberty')}
                      className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer ${
                        previewCourier === 'liberty'
                          ? 'bg-red-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Liberty
                    </button>
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-xs whitespace-pre-wrap font-sans leading-relaxed border border-slate-800">
                {previewText}
                <div className="mt-3 pt-2.5 border-t border-slate-800 flex flex-wrap gap-1.5">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-sky-300 text-[11px] font-semibold">
                    {activeTab === 'disponible' ? '💻 Ver en Inventario' : '📋 Abrir Compras eBay'}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-sky-300 text-[11px] font-semibold">
                    🛒 Ver en eBay
                  </span>
                  {activeTab === 'disponible' && (
                    <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-sky-300 text-[11px] font-semibold">
                      🔎 Rastrear en {previewCourier === 'zoom' ? 'Zoom' : 'Liberty'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Acciones finales */}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleSendTest}
                disabled={testing}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/60 border border-sky-200 dark:border-sky-800 rounded-xl transition disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{testing ? 'Enviando prueba...' : 'Enviar alerta de prueba'}</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition cursor-pointer"
                >
                  Cerrar
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Guardando...' : 'Guardar plantilla'}</span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </ResponsiveSheet>
  );
}
