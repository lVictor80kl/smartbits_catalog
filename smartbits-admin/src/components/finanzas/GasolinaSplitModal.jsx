import { useState, useEffect } from 'react';
import { collection, addDoc, updateDoc, doc, increment, serverTimestamp } from 'firebase/firestore';
import { db } from '../../firebase';
import { parseDecimalInput, parseTasaInput, formatearDecimalInput } from '../../utils/numeros';
import { registrarSpreadBs } from '../../utils/capitalSocios';
import { calcularDivisionGasolina } from '../../utils/categoriasGastos';
import { Fuel, Split, TrendingDown, Loader2, CheckCircle2 } from 'lucide-react';
import ResponsiveSheet from '../ui/ResponsiveSheet';

/**
 * Modal especializado para registrar gastos de gasolina:
 * - Pide el monto total, cuenta de salida y concepto.
 * - Pregunta si se divide entre Gasto Operativo + Retiro de Ysmael (50/50 o personalizado)
 *   o si va 100% como Gasto Operativo.
 */
export default function GasolinaSplitModal({
  open,
  onClose,
  todasCuentas = [],
  tasaCambio = 1,
  initialMonto = '',
  initialCuenta = 'efectivo',
  initialTasa = '',
  initialConcepto = '',
  origen = 'movimientos',
  onSaved,
}) {
  const [montoTotal, setMontoTotal] = useState('');
  const [modo, setModo] = useState('dividir'); // 'dividir' | 'solo_gasto_op'
  const [pctGastoOp, setPctGastoOp] = useState(50);
  const [cuenta, setCuenta] = useState('efectivo');
  const [tasa, setTasa] = useState('');
  const [concepto, setConcepto] = useState('Gasolina');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setMontoTotal(initialMonto ? String(initialMonto) : '');
      setCuenta(initialCuenta !== undefined ? initialCuenta : 'efectivo');
      setTasa(initialTasa ? String(initialTasa) : '');
      setConcepto(initialConcepto?.trim() ? initialConcepto.trim() : 'Gasolina');
      setModo('dividir');
      setPctGastoOp(50);
      setSaving(false);
    }
  }, [open, initialMonto, initialCuenta, initialTasa, initialConcepto]);

  const cuentaSeleccionada = todasCuentas.find((c) => c.key === cuenta);
  const esBs = cuentaSeleccionada?.moneda === 'BS';
  const tasaUsada = esBs ? (parseTasaInput(tasa) || Number(tasaCambio) || 1) : 1;
  const montoNum = parseDecimalInput(montoTotal);
  const montoValido = Number.isFinite(montoNum) && montoNum > 0;

  const divisionOrig = calcularDivisionGasolina(montoValido ? montoNum : 0, pctGastoOp);
  const montoTotalUsd = montoValido ? (esBs ? montoNum / tasaUsada : montoNum) : 0;
  const divisionUsd = calcularDivisionGasolina(montoTotalUsd, pctGastoOp);

  const fmtOrig = (val) =>
    esBs
      ? `Bs ${Number(val || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : `$${Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const fmtUsd = (val) =>
    `$${Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const handleConfirm = async (e) => {
    e?.preventDefault?.();
    if (!montoValido) {
      alert('Ingresa un monto total válido mayor a 0.');
      return;
    }
    if (esBs && (!tasaUsada || tasaUsada <= 0)) {
      alert('Ingresa una tasa de cambio válida para cuentas en Bolívares.');
      return;
    }
    const conceptoFinal = concepto.trim() || 'Gasolina';

    setSaving(true);
    try {
      if (modo === 'solo_gasto_op') {
        const gastoRef = await addDoc(collection(db, 'gastos_operativos'), {
          categoria: 'gasolina',
          concepto: conceptoFinal,
          monto: Math.round(montoTotalUsd * 100) / 100,
          monto_original: montoNum,
          moneda_original: esBs ? 'BS' : 'USD',
          tasa_cambio: tasaUsada,
          metodo_pago: cuenta,
          fecha: serverTimestamp(),
        });

        if (cuenta) {
          await updateDoc(doc(db, 'caja', 'saldos'), {
            [cuenta]: increment(-montoNum),
            updated_at: new Date(),
          });
        }

        if (esBs) {
          await registrarSpreadBs({
            montoBs: montoNum,
            tasaUsada,
            tasaGlobal: tasaCambio,
            direccion: 'salida',
            concepto: `Spread gasto operativo: ${conceptoFinal}`,
            origen: `${origen}_gasolina_op`,
            referenciaId: gastoRef.id,
          });
        }

        onSaved?.({ modo: 'solo_gasto_op', montoTotal: montoNum, esBs });
        alert('✅ Gasto de gasolina registrado 100% como Gasto Operativo.');
      } else {
        // Dividir entre Gasto Operativo y Retiro de Ysmael
        const { montoGastoOp: origOp, montoRetiroYsmael: origRetiro } = divisionOrig;
        const { montoGastoOp: usdOp, montoRetiroYsmael: usdRetiro } = divisionUsd;

        const pctOpLabel = `${pctGastoOp}%`;
        const pctRetiroLabel = `${100 - pctGastoOp}%`;

        const gastoRef = await addDoc(collection(db, 'gastos_operativos'), {
          categoria: 'gasolina',
          concepto: `${conceptoFinal} (${pctOpLabel} Gasto Op.)`,
          monto: usdOp,
          monto_original: origOp,
          moneda_original: esBs ? 'BS' : 'USD',
          tasa_cambio: tasaUsada,
          metodo_pago: cuenta,
          es_division_gasolina: true,
          fecha: serverTimestamp(),
        });

        const retiroRef = await addDoc(collection(db, 'gastos_personales'), {
          socio: 'ysmael',
          concepto: `${conceptoFinal} (${pctRetiroLabel} Retiro Gasolina)`,
          monto: usdRetiro,
          monto_original: origRetiro,
          moneda_original: esBs ? 'BS' : 'USD',
          tasa_cambio: esBs ? tasaUsada : null,
          metodo_pago: cuenta,
          cuenta_salida: cuenta,
          es_deuda: true,
          es_division_gasolina: true,
          gasto_op_relacionado_id: gastoRef.id,
          fecha: serverTimestamp(),
        });

        if (cuenta) {
          await updateDoc(doc(db, 'caja', 'saldos'), {
            [cuenta]: increment(-montoNum),
            updated_at: new Date(),
          });
        }

        if (esBs) {
          await registrarSpreadBs({
            montoBs: origOp,
            tasaUsada,
            tasaGlobal: tasaCambio,
            direccion: 'salida',
            concepto: `Spread gasto operativo gasolina: ${conceptoFinal}`,
            origen: `${origen}_gasolina_op`,
            referenciaId: gastoRef.id,
          });
          await registrarSpreadBs({
            montoBs: origRetiro,
            tasaUsada,
            tasaGlobal: tasaCambio,
            direccion: 'salida',
            concepto: `Spread retiro gasolina (ysmael): ${conceptoFinal}`,
            origen: `${origen}_gasolina_retiro`,
            referenciaId: retiroRef.id,
          });
        }

        onSaved?.({ modo: 'dividir', montoTotal: montoNum, origOp, origRetiro, esBs });
        alert(
          `✅ Gasolina dividida correctamente:\n` +
            `• Gasto Operativo (${pctOpLabel}): ${fmtOrig(origOp)}${esBs ? ` (≈${fmtUsd(usdOp)})` : ''}\n` +
            `• Retiro Ysmael (${pctRetiroLabel}): ${fmtOrig(origRetiro)}${esBs ? ` (≈${fmtUsd(usdRetiro)})` : ''}`
        );
      }
      onClose?.();
    } catch (err) {
      console.error('Error registrando gasto de gasolina:', err);
      alert('Error al registrar gasolina: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveSheet
      open={open}
      onClose={() => !saving && onClose?.()}
      title="Gasto de Gasolina"
      subtitle="Indica el monto total y si se divide entre Gasto Operativo y Retiro de Ysmael"
      icon={Fuel}
      size="md"
      zIndexClass="z-[60]"
      disableBackdropClose={saving}
      footer={
        <div className="flex gap-2.5">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="flex-1 min-h-[44px] px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold rounded-xl text-xs cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving || !montoValido}
            onClick={handleConfirm}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-xl text-xs disabled:opacity-50 cursor-pointer shadow-sm"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            {saving
              ? 'Registrando...'
              : modo === 'dividir'
                ? 'Dividir y Registrar'
                : 'Registrar Solo Gasto Op.'}
          </button>
        </div>
      }
    >
      <form onSubmit={handleConfirm} className="space-y-4">
        {/* Monto total */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
            Monto total de la gasolina ({esBs ? 'Bs' : 'USD'})
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400 text-sm font-black">
              {esBs ? 'Bs' : '$'}
            </span>
            <input
              type="number"
              step="0.01"
              min="0.01"
              autoFocus
              placeholder="0.00"
              value={montoTotal}
              onChange={(e) => setMontoTotal(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-base font-black focus:outline-none focus:ring-2 focus:ring-orange-500"
              required
            />
          </div>
        </div>

        {/* Selección de modalidad: Dividir vs Solo Gasto Op */}
        <div className="space-y-2">
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
            ¿Cómo deseas registrar este monto?
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setModo('dividir')}
              className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
                modo === 'dividir'
                  ? 'border-orange-500 bg-orange-50/70 dark:bg-orange-950/30 shadow-xs'
                  : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 bg-white dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center gap-2 mb-1">
                <Split className={`w-4 h-4 ${modo === 'dividir' ? 'text-orange-600' : 'text-slate-400'}`} />
                <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                  Gasto Op. + Retiro Ysmael
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                Divide el total entre la empresa y retiro personal de Ysmael.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setModo('solo_gasto_op')}
              className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
                modo === 'solo_gasto_op'
                  ? 'border-orange-500 bg-orange-50/70 dark:bg-orange-950/30 shadow-xs'
                  : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 bg-white dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center gap-2 mb-1">
                <TrendingDown className={`w-4 h-4 ${modo === 'solo_gasto_op' ? 'text-orange-600' : 'text-slate-400'}`} />
                <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                  Solo Gasto Operativo
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                Carga el 100% del monto como gasto operativo del negocio.
              </p>
            </button>
          </div>
        </div>

        {/* Vista previa de la división */}
        {modo === 'dividir' && (
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Proporción de división
              </span>
              <div className="inline-flex rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5 text-[11px] font-bold">
                {[50, 60, 70, 40, 30].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setPctGastoOp(pct)}
                    className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                      pctGastoOp === pct
                        ? 'bg-orange-600 text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                    }`}
                  >
                    {pct}/{100 - pct}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-orange-200/80 dark:border-orange-900/50">
                <span className="text-[10px] font-bold uppercase text-orange-600 dark:text-orange-400 block">
                  Gasto Operativo ({pctGastoOp}%)
                </span>
                <span className="text-base font-black text-slate-900 dark:text-white tabular-nums">
                  {fmtOrig(divisionOrig.montoGastoOp)}
                </span>
                {esBs && montoValido && (
                  <span className="block text-[10px] font-semibold text-slate-400">
                    ≈ {fmtUsd(divisionUsd.montoGastoOp)}
                  </span>
                )}
              </div>

              <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-900/50">
                <span className="text-[10px] font-bold uppercase text-rose-600 dark:text-rose-400 block">
                  Retiro Ysmael ({100 - pctGastoOp}%)
                </span>
                <span className="text-base font-black text-slate-900 dark:text-white tabular-nums">
                  {fmtOrig(divisionOrig.montoRetiroYsmael)}
                </span>
                {esBs && montoValido && (
                  <span className="block text-[10px] font-semibold text-slate-400">
                    ≈ {fmtUsd(divisionUsd.montoRetiroYsmael)}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Concepto y Cuenta */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
              Concepto
            </label>
            <input
              type="text"
              placeholder="Ej: Gasolina tanque lleno"
              value={concepto}
              onChange={(e) => setConcepto(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
              Descontar de cuenta
            </label>
            <select
              value={cuenta}
              onChange={(e) => setCuenta(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-sm font-medium focus:outline-none focus:ring-2 focus:ring-orange-500"
            >
              <option value="">No descontar (Manual)</option>
              <optgroup label="Cuentas en Dólares (USD)">
                {todasCuentas
                  .filter((c) => c.moneda !== 'BS')
                  .map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="Cuentas en Bolívares (BS)">
                {todasCuentas
                  .filter((c) => c.moneda === 'BS')
                  .map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
              </optgroup>
            </select>
          </div>
        </div>

        {/* Tasa si la cuenta es en Bs */}
        {esBs && (
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
              Tasa de cambio (Bs/$)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                inputMode="decimal"
                placeholder={formatearDecimalInput(tasaCambio)}
                value={tasa}
                onChange={(e) => setTasa(e.target.value)}
                className="flex-1 min-w-0 px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg text-sm font-bold focus:outline-none focus:ring-2 focus:ring-orange-500"
                required
              />
              <button
                type="button"
                onClick={() => setTasa(formatearDecimalInput(tasaCambio))}
                className="shrink-0 px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer"
              >
                Usar guardada
              </button>
            </div>
          </div>
        )}
      </form>
    </ResponsiveSheet>
  );
}
