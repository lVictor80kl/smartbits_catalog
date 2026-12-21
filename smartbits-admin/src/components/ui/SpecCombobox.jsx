import { useState, useRef, useEffect, useMemo, useId } from 'react';
import {
  Search,
  X,
  Plus,
  Trash2,
  ChevronDown,
  Loader2,
  BookmarkCheck,
  Sparkles,
} from 'lucide-react';
import {
  filtrarOpcionesSpec,
  normalizarSpecKey,
  aplicarChipSpec,
  isChipActive,
} from '../../data/specsCatalog';

/**
 * Buscador de lista estandarizado (combobox) con:
 * - Filtrado instantáneo multi-token sin acentos
 * - Navegación completa por teclado (↑ ↓ Enter Esc)
 * - Texto editable libremente después de seleccionar
 * - Botón para guardar nuevos presets en Firestore
 * - Eliminación discreta de presets personalizados
 * - Chips rápidos de complemento opcionales (RAM / Almacenamiento)
 */
export default function SpecCombobox({
  name,
  value = '',
  onChange,
  onSelectOption,
  options = [],
  placeholder = 'Buscar o escribir...',
  required = false,
  onSaveCustom,
  onDeleteCustom,
  quickChips = null,
  helperText = null,
  maxResults = 30,
  badge = null,
  saveLabel = 'en el catálogo',
  className = '',
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [savingCustom, setSavingCustom] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const listboxId = useId();

  // Mientras el usuario solo hace foco en un campo ya lleno, mostramos la lista completa
  // para facilitar cambiarlo; apenas empieza a escribir, filtramos por su búsqueda.
  const filteredOptions = useMemo(() => {
    const query = isTyping ? value : '';
    return filtrarOpcionesSpec(options, query, maxResults);
  }, [options, value, isTyping, maxResults]);

  const trimmedValue = String(value || '').trim();
  const canSaveCustom = useMemo(() => {
    if (!onSaveCustom || trimmedValue.length < 2) return false;
    const normCurrent = normalizarSpecKey(trimmedValue);
    if (!normCurrent) return false;
    return !options.some((opt) => normalizarSpecKey(opt.label) === normCurrent);
  }, [onSaveCustom, trimmedValue, options]);

  // Cerrar al hacer clic fuera
  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
        setIsTyping(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // Mantener el índice resaltado dentro del rango al filtrar
  useEffect(() => {
    setHighlightedIndex(0);
  }, [value, isOpen]);

  // Auto-scroll del elemento activo con teclado
  useEffect(() => {
    if (!isOpen || !listRef.current) return;
    const activeEl = listRef.current.querySelector(`[data-option-index="${highlightedIndex}"]`);
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightedIndex, isOpen]);

  // Limpiar feedback temporal
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 2600);
    return () => clearTimeout(timer);
  }, [feedback]);

  const emitChange = (nextValue) => {
    if (onChange) {
      onChange({ target: { name, value: nextValue } });
    }
  };

  const handleSelect = (option) => {
    const label = typeof option === 'string' ? option : option.label;
    emitChange(label);
    if (onSelectOption) {
      onSelectOption(option);
    }
    setIsOpen(false);
    setIsTyping(false);
  };

  const handleClear = () => {
    emitChange('');
    setIsTyping(false);
    setIsOpen(true);
    inputRef.current?.focus();
  };

  const handleSaveCustomClick = async () => {
    if (!onSaveCustom || !trimmedValue || savingCustom) return;
    setSavingCustom(true);
    try {
      await onSaveCustom(trimmedValue);
      setFeedback({ type: 'success', text: 'Guardado en catálogo para futuras laptops' });
      setIsOpen(false);
      setIsTyping(false);
    } catch (err) {
      console.error('Error guardando preset:', err);
      setFeedback({ type: 'error', text: err?.message || 'No se pudo guardar el preset' });
    } finally {
      setSavingCustom(false);
    }
  };

  const handleDeleteCustomClick = async (event, option) => {
    event.stopPropagation();
    if (!onDeleteCustom || !option?.id || deletingId) return;
    setDeletingId(option.id);
    try {
      await onDeleteCustom(option.id);
      setFeedback({ type: 'success', text: 'Preset eliminado del catálogo' });
    } catch (err) {
      console.error('Error eliminando preset:', err);
      setFeedback({ type: 'error', text: 'No se pudo eliminar el preset' });
    } finally {
      setDeletingId(null);
    }
  };

  const handleKeyDown = (event) => {
    if (!isOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      setIsOpen(true);
      return;
    }

    if (!isOpen) return;

    const totalItems = filteredOptions.length;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (totalItems > 0) {
        setHighlightedIndex((prev) => (prev + 1) % totalItems);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (totalItems > 0) {
        setHighlightedIndex((prev) => (prev - 1 + totalItems) % totalItems);
      }
    } else if (event.key === 'Enter') {
      if (totalItems > 0 && filteredOptions[highlightedIndex]) {
        event.preventDefault();
        handleSelect(filteredOptions[highlightedIndex]);
      } else if (canSaveCustom) {
        event.preventDefault();
        handleSaveCustomClick();
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setIsOpen(false);
      setIsTyping(false);
    }
  };

  const handleChipClick = (chip) => {
    const nextValue = aplicarChipSpec(value, chip, quickChips || []);
    emitChange(nextValue);
    setIsTyping(false);
  };

  const getGroupBadgeClass = (option) => {
    if (option?.custom) {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800';
    }
    const label = String(option?.label || '').toLowerCase();
    if (label.startsWith('dedicada:')) {
      return 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-900/30 dark:text-purple-300 dark:border-purple-800';
    }
    if (label.startsWith('integrada:')) {
      return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-900/30 dark:text-sky-300 dark:border-sky-800';
    }
    return 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative">
        <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          name={name}
          required={required}
          value={value}
          placeholder={placeholder}
          autoComplete="off"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          onFocus={() => {
            setIsOpen(true);
            setIsTyping(false);
          }}
          onChange={(e) => {
            emitChange(e.target.value);
            setIsTyping(true);
            setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className="w-full pl-9 pr-14 py-2 border border-gray-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 placeholder:text-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm transition-colors"
        />
        <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
          {value && (
            <button
              type="button"
              onClick={handleClear}
              title="Limpiar campo"
              className="p-1 text-gray-400 hover:text-gray-700 dark:hover:text-slate-200 rounded-md hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setIsOpen((prev) => !prev);
              setIsTyping(false);
              inputRef.current?.focus();
            }}
            title="Mostrar opciones"
            className="p-1 text-gray-400 hover:text-gray-700 dark:hover:text-slate-200 rounded-md hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {/* Dropdown */}
      {isOpen && (
        <div className="absolute z-40 mt-1.5 w-full bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl shadow-xl shadow-slate-900/10 overflow-hidden">
          <ul
            id={listboxId}
            ref={listRef}
            role="listbox"
            className="max-h-64 overflow-y-auto divide-y divide-gray-100 dark:divide-slate-800"
          >
            {filteredOptions.length === 0 ? (
              <li className="px-3.5 py-3 text-xs text-gray-500 dark:text-slate-400">
                No hay coincidencias en la lista para <strong className="text-gray-700 dark:text-slate-200">"{trimmedValue}"</strong>.
              </li>
            ) : (
              filteredOptions.map((option, idx) => {
                const isActive = idx === highlightedIndex;
                const isSelected =
                  trimmedValue &&
                  normalizarSpecKey(option.label) === normalizarSpecKey(trimmedValue);
                return (
                  <li
                    key={option.id || `${option.label}-${idx}`}
                    data-option-index={idx}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelect(option);
                    }}
                    className={`px-3 py-2 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-blue-50 dark:bg-blue-950/50'
                        : 'hover:bg-gray-50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-sm leading-snug break-words ${
                          isSelected
                            ? 'font-bold text-blue-700 dark:text-blue-300'
                            : 'font-medium text-gray-800 dark:text-slate-100'
                        }`}
                      >
                        {option.label}
                      </p>
                      {option.defaultGpu && (
                        <p className="text-[11px] text-gray-400 dark:text-slate-400 truncate mt-0.5">
                          GPU sugerida: {option.defaultGpu}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {option.group && (
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap ${getGroupBadgeClass(option)}`}
                        >
                          {option.custom ? 'Guardado' : option.group}
                        </span>
                      )}
                      {option.custom && onDeleteCustom && option.id && (
                        <button
                          type="button"
                          onMouseDown={(e) => handleDeleteCustomClick(e, option)}
                          disabled={deletingId === option.id}
                          title="Eliminar preset guardado"
                          className="p-1 text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 rounded transition-colors cursor-pointer"
                        >
                          {deletingId === option.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })
            )}
          </ul>

          {/* Acción para guardar valor personalizado en Firestore */}
          {canSaveCustom && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleSaveCustomClick();
              }}
              disabled={savingCustom}
              className="w-full px-3 py-2.5 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-950/70 border-t border-emerald-200 dark:border-emerald-800/70 text-left flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300 transition-colors cursor-pointer"
            >
              {savingCustom ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Plus className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">
                Guardar <strong>"{trimmedValue}"</strong> {saveLabel}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Badge informativo (ej. GPU auto-completada desde CPU) */}
      {badge && (
        <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 px-2 py-0.5 rounded-md">
          <Sparkles className="w-3 h-3 shrink-0" />
          {badge}
        </p>
      )}

      {/* Chips rápidos de complemento (RAM / Almacenamiento) */}
      {Array.isArray(quickChips) && quickChips.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {quickChips.map((chip) => {
            const chipLabel = typeof chip === 'string' ? chip : chip.label;
            const active = isChipActive(value, chipLabel);
            return (
              <button
                key={chipLabel}
                type="button"
                onClick={() => handleChipClick(chip)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400 hover:text-blue-700 dark:hover:text-blue-300'
                }`}
              >
                {active ? `✓ ${chipLabel}` : `+ ${chipLabel}`}
              </button>
            );
          })}
        </div>
      )}

      {/* Feedback de guardado / borrado */}
      {feedback && (
        <p
          className={`mt-1.5 text-[11px] font-medium flex items-center gap-1 ${
            feedback.type === 'success'
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-red-600 dark:text-red-400'
          }`}
        >
          <BookmarkCheck className="w-3.5 h-3.5 shrink-0" />
          {feedback.text}
        </p>
      )}

      {helperText && !feedback && (
        <p className="mt-1 text-[11px] text-gray-400 dark:text-slate-500">{helperText}</p>
      )}
    </div>
  );
}
