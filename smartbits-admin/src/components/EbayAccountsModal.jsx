import { useState, useEffect, useCallback } from 'react';
import {
  RefreshCw, Plus, Trash2, CheckCircle2, AlertTriangle, Clock, KeyRound, ExternalLink, Send
} from 'lucide-react';
import { auth } from '../firebase';
import ResponsiveSheet from './ui/ResponsiveSheet';

async function getAdminAuthHeaders() {
  const user = auth.currentUser;
  if (!user) throw new Error('Debes iniciar sesión como administrador.');
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export default function EbayAccountsModal({ open, onClose, oauthBanner = '' }) {
  const [accounts, setAccounts] = useState([]);
  const [lastRunAt, setLastRunAt] = useState(null);
  const [lastRunSummary, setLastRunSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [newLabel, setNewLabel] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [syncingMode, setSyncingMode] = useState(null); // 'ebay' | 'all' | null
  const [syncResult, setSyncResult] = useState(null);
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [telegramMsg, setTelegramMsg] = useState('');

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/ebay/oauth/accounts', { headers });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        throw new Error(data.error || `Error HTTP ${resp.status}`);
      }
      setAccounts(data.accounts || []);
      setLastRunAt(data.lastRunAt || null);
      setLastRunSummary(data.lastRunSummary || null);
    } catch (err) {
      setError(err.message || 'No se pudieron cargar las cuentas conectadas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      loadAccounts();
    }
  }, [open, loadAccounts]);

  const handleConnectAccount = async (e) => {
    e.preventDefault();
    const label = newLabel.trim() || (accounts.length === 0 ? 'Socio' : 'Personal');
    setConnecting(true);
    setError('');
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch(`/api/ebay/oauth/start?label=${encodeURIComponent(label)}`, {
        headers,
      });
      const data = await resp.json();
      if (!resp.ok || !data.success || !data.authUrl) {
        throw new Error(data.error || 'No se pudo iniciar OAuth con eBay.');
      }
      window.location.href = data.authUrl;
    } catch (err) {
      setError(err.message);
      setConnecting(false);
    }
  };

  const handleDisconnect = async (username) => {
    if (!window.confirm(`¿Desconectar la cuenta eBay "${username}" del sincronizador automático?`)) {
      return;
    }
    setError('');
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch(`/api/ebay/oauth/accounts?username=${encodeURIComponent(username)}`, {
        method: 'DELETE',
        headers,
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'No se pudo desconectar la cuenta.');
      }
      setAccounts(data.accounts || []);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleManualSync = async (mode = 'ebay') => {
    setSyncingMode(mode);
    setError('');
    setSyncResult(null);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch(`/api/ebay/sync-all?mode=${encodeURIComponent(mode)}`, {
        method: 'POST',
        headers,
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        throw new Error(data.error || `Error HTTP ${resp.status}`);
      }
      setSyncResult(data);
      await loadAccounts();
    } catch (err) {
      setError(err.message);
    } finally {
      setSyncingMode(null);
    }
  };

  const handleTestTelegram = async () => {
    setTestingTelegram(true);
    setError('');
    setTelegramMsg('');
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/ebay/test-telegram', {
        method: 'POST',
        headers,
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        throw new Error(data.error || `Error HTTP ${resp.status}`);
      }
      setTelegramMsg('Alerta de prueba enviada al grupo de Telegram de Logística.');
    } catch (err) {
      setError(err.message);
    } finally {
      setTestingTelegram(false);
    }
  };

  const formatDate = (iso) => {
    if (!iso) return 'Nunca';
    try {
      return new Date(iso).toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' });
    } catch {
      return iso;
    }
  };

  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      title="Cuentas eBay (API Automática)"
      subtitle="Sincroniza compras y trackings USA cada 2h sin depender de la extensión"
      maxWidth="max-w-xl"
    >
      <div className="space-y-4">
        {oauthBanner && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{oauthBanner}</span>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-medium flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {telegramMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{telegramMsg}</span>
          </div>
        )}

        {syncResult && (
          <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-200 text-xs space-y-1">
            <div className="font-semibold flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Sincronización completada en {(syncResult.durationMs / 1000).toFixed(1)}s</span>
            </div>
            {syncResult.ebay && (
              <p className="text-[11px] opacity-90">
                eBay: {syncResult.ebay.ordenesLeidas} órdenes leídas · {syncResult.ebay.comprasCreadas} nuevas ·{' '}
                {syncResult.ebay.comprasActualizadas} actualizadas · {syncResult.ebay.trackingsCreados} trackings creados
              </p>
            )}
            {syncResult.couriers && (
              <p className="text-[11px] opacity-90">
                Couriers: {syncResult.couriers.paquetesConsultados}/{syncResult.couriers.paquetesActivos} consultados ·{' '}
                {syncResult.couriers.paquetesActualizados} actualizados · {syncResult.couriers.disponiblesAgencia} disponibles en agencia
              </p>
            )}
          </div>
        )}

        {/* Lista de cuentas conectadas */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Cuentas conectadas ({accounts.length})
            </h4>
            {lastRunAt && (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                <Clock className="w-3 h-3" />
                Último cron: {formatDate(lastRunAt)}
              </span>
            )}
          </div>

          {loading ? (
            <div className="p-4 text-center text-xs text-slate-500">Cargando cuentas...</div>
          ) : accounts.length === 0 ? (
            <div className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
              Aún no hay cuentas de eBay conectadas por API. Conecta tu cuenta o la de tu socio abajo.
            </div>
          ) : (
            <div className="space-y-2">
              {accounts.map((acc) => (
                <div
                  key={acc.username}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {acc.label}
                      </span>
                      <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        @{acc.username}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-semibold rounded-full ${
                          acc.lastStatus === 'error'
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        }`}
                      >
                        {acc.lastStatus === 'error' ? 'Error' : 'Activa'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      Última sinc.: {formatDate(acc.lastSyncAt)}
                    </p>
                    {acc.lastError && (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5 truncate" title={acc.lastError}>
                        {acc.lastError}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDisconnect(acc.username)}
                    className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition cursor-pointer shrink-0"
                    title="Desconectar cuenta"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Conectar nueva cuenta */}
        <form onSubmit={handleConnectAccount} className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Conectar nueva cuenta de eBay (OAuth)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Etiqueta (ej. Socio, Personal)"
              maxLength={40}
              className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={connecting}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200 rounded-xl transition disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{connecting ? 'Redirigiendo...' : 'Conectar cuenta eBay'}</span>
              <ExternalLink className="w-3 h-3 opacity-70" />
            </button>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            eBay pedirá iniciar sesión con la cuenta que quieras vincular. Los tokens se guardan cifrados en servidor y se renuevan solos.
          </p>
        </form>

        {/* Botones de sincronización manual */}
        {accounts.length > 0 && (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleManualSync('ebay')}
              disabled={Boolean(syncingMode)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingMode === 'ebay' ? 'animate-spin' : ''}`} />
              <span>{syncingMode === 'ebay' ? 'Sincronizando eBay...' : 'Sincronizar eBay ahora'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleManualSync('all')}
              disabled={Boolean(syncingMode)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-white bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition disabled:opacity-50 cursor-pointer"
            >
              <KeyRound className={`w-3.5 h-3.5 ${syncingMode === 'all' ? 'animate-spin' : ''}`} />
              <span>{syncingMode === 'all' ? 'Ejecutando cron...' : 'Probar Cron (eBay + Couriers)'}</span>
            </button>
          </div>
        )}

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Alertas Telegram (Logística)
          </span>
          <button
            type="button"
            onClick={handleTestTelegram}
            disabled={testingTelegram}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/60 border border-sky-200 dark:border-sky-800 rounded-xl transition disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{testingTelegram ? 'Enviando...' : 'Probar Telegram'}</span>
          </button>
        </div>

        {lastRunSummary && (
          <p className="text-[11px] text-slate-400 dark:text-slate-500 font-mono">
            Último resumen: +{lastRunSummary.comprasCreadas || 0} nuevas, {lastRunSummary.comprasActualizadas || 0} act.,{' '}
            {lastRunSummary.paquetesActualizados || 0} couriers ({lastRunSummary.durationMs || 0}ms)
          </p>
        )}
      </div>
    </ResponsiveSheet>
  );
}
