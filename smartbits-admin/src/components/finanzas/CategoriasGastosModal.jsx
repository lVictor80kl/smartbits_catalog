import { useState } from 'react';
import {
  Tag,
  Plus,
  Edit2,
  Trash2,
  Check,
  X,
  RotateCcw,
  Fuel,
  Shield,
  Loader2,
} from 'lucide-react';
import ResponsiveSheet from '../ui/ResponsiveSheet';
import { COLORES_CATEGORIAS_GASTOS } from '../../utils/categoriasGastos';
import { useCategoriasGastos } from '../../utils/useCategoriasGastos';

export default function CategoriasGastosModal({ open, onClose }) {
  const {
    categorias,
    agregarCategoria,
    editarCategoria,
    eliminarCategoria,
    restaurarPorDefecto,
  } = useCategoriasGastos();

  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevoColor, setNuevoColor] = useState(COLORES_CATEGORIAS_GASTOS[0]);
  const [editandoKey, setEditandoKey] = useState(null);
  const [editNombre, setEditNombre] = useState('');
  const [editColor, setEditColor] = useState(COLORES_CATEGORIAS_GASTOS[0]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleAgregar = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!nuevoNombre.trim()) {
      setErrorMsg('Escribe un nombre para la nueva categoría.');
      return;
    }
    setSaving(true);
    try {
      await agregarCategoria({ label: nuevoNombre.trim(), color: nuevoColor });
      setNuevoNombre('');
      const nextIdx = (COLORES_CATEGORIAS_GASTOS.indexOf(nuevoColor) + 1) % COLORES_CATEGORIAS_GASTOS.length;
      setNuevoColor(COLORES_CATEGORIAS_GASTOS[nextIdx]);
    } catch (err) {
      setErrorMsg(err.message || 'No se pudo agregar la categoría.');
    } finally {
      setSaving(false);
    }
  };

  const iniciarEdicion = (cat) => {
    setErrorMsg('');
    setEditandoKey(cat.key);
    setEditNombre(cat.label);
    setEditColor(cat.color || COLORES_CATEGORIAS_GASTOS[0]);
  };

  const cancelarEdicion = () => {
    setEditandoKey(null);
    setEditNombre('');
  };

  const guardarEdicion = async (key) => {
    setErrorMsg('');
    setSaving(true);
    try {
      await editarCategoria(key, { label: editNombre, color: editColor });
      setEditandoKey(null);
    } catch (err) {
      setErrorMsg(err.message || 'No se pudo actualizar la categoría.');
    } finally {
      setSaving(false);
    }
  };

  const handleEliminar = async (cat) => {
    setErrorMsg('');
    if (!window.confirm(`¿Eliminar la categoría "${cat.label}"? Los gastos históricos ya registrados conservarán su registro.`)) {
      return;
    }
    setSaving(true);
    try {
      await eliminarCategoria(cat.key);
    } catch (err) {
      setErrorMsg(err.message || 'No se pudo eliminar la categoría.');
    } finally {
      setSaving(false);
    }
  };

  const handleRestaurar = async () => {
    if (!window.confirm('¿Restaurar las categorías predeterminadas? Las categorías personalizadas actuales se reemplazarán por la lista base.')) {
      return;
    }
    setErrorMsg('');
    setSaving(true);
    try {
      await restaurarPorDefecto();
      setEditandoKey(null);
    } catch (err) {
      setErrorMsg(err.message || 'No se pudieron restaurar las categorías.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveSheet
      open={open}
      onClose={() => !saving && onClose?.()}
      title="Categorías de Gastos Operativos"
      subtitle="Personaliza en qué se clasifica cada gasto para la Inteligencia de Finanzas"
      icon={Tag}
      size="md"
      zIndexClass="z-[60]"
      disableBackdropClose={saving}
      footer={
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={handleRestaurar}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restaurar base
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-brand-600 hover:opacity-90 text-white text-xs font-bold transition-opacity cursor-pointer"
          >
            Listo
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs font-semibold text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        {/* Formulario agregar nueva categoría */}
        <form onSubmit={handleAgregar} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 space-y-3">
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
            Nueva categoría
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Ej: Comida / Viáticos, Mantenimiento, Contador..."
              value={nuevoNombre}
              onChange={(e) => setNuevoNombre(e.target.value)}
              disabled={saving}
              className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
            <button
              type="submit"
              disabled={saving || !nuevoNombre.trim()}
              className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              Agregar
            </button>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">Color:</span>
            {COLORES_CATEGORIAS_GASTOS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setNuevoColor(c)}
                aria-label={`Color ${c}`}
                className={`w-5 h-5 rounded-full transition-transform cursor-pointer ${
                  nuevoColor === c ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-110' : 'hover:scale-105'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </form>

        {/* Lista de categorías */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Categorías activas ({categorias.length})
            </h4>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
            {categorias.map((cat) => {
              const isEditing = editandoKey === cat.key;
              const isProtected = cat.key === 'otros' || cat.key === 'gasolina';

              return (
                <div key={cat.key} className="p-3 flex flex-col gap-2">
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={editNombre}
                          onChange={(e) => setEditNombre(e.target.value)}
                          autoFocus
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-brand-400 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                        />
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => guardarEdicion(cat.key)}
                          className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                          title="Guardar cambios"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={cancelarEdicion}
                          className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-600 dark:text-slate-300 cursor-pointer"
                          title="Cancelar"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {COLORES_CATEGORIAS_GASTOS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setEditColor(c)}
                            className={`w-5 h-5 rounded-full transition-transform cursor-pointer ${
                              editColor === c ? 'ring-2 ring-offset-1 ring-slate-900 dark:ring-white scale-110' : ''
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0"
                          style={{ backgroundColor: cat.color || '#64748b' }}
                        />
                        <span className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">
                          {cat.label}
                        </span>
                        {cat.key === 'gasolina' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300 shrink-0">
                            <Fuel className="w-3 h-3" />
                            División Ysmael
                          </span>
                        )}
                        {cat.key === 'otros' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 shrink-0">
                            <Shield className="w-3 h-3" />
                            Base
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => iniciarEdicion(cat)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          title="Editar nombre o color"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        {!isProtected && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleEliminar(cat)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                            title="Eliminar categoría"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </ResponsiveSheet>
  );
}
