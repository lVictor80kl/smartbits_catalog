import { useState, useEffect } from 'react';
import { doc, getDoc, setDoc, updateDoc, deleteField, serverTimestamp, collection, getDocs, query, where, writeBatch } from 'firebase/firestore';
import { db } from '../../../firebase';
import { ShieldCheck, ArrowRight, ArrowLeft, CheckCircle2, AlertTriangle, RefreshCw, Layers, DollarSign, Users, Landmark, Sparkles, Trash2 } from 'lucide-react';
import { useCorteContable } from '../../../utils/useCorteContable';
import { getCostoTotal, getGastosExtraTotal } from '../../../utils/costos';
import { normalizarTasas, resolverTasaCalculo, UMBRAL_TASA_MINIMA } from '../../../utils/tasasCambio';
import {
  calcularCapitalSocios,
  calcularConciliacion,
  getUltimoCierre,
  getInicioPeriodoAbierto,
  registrarAjustePatrimonio,
  round2,
} from '../../../utils/capitalSocios';

const CUENTAS_BASE = [
  { key: 'efectivo', label: 'Efectivo', moneda: 'USD' },
  { key: 'zelle', label: 'Zelle', moneda: 'USD' },
  { key: 'binance', label: 'Binance (USDT)', moneda: 'USD' },
  { key: 'zinli', label: 'Zinli', moneda: 'USD' },
  { key: 'bancamiga', label: 'Bancamiga', moneda: 'USD' },
  { key: 'paypal', label: 'PayPal', moneda: 'USD' },
  { key: 'venezuela', label: 'Banco Venezuela', moneda: 'BS' },
  { key: 'bolivares_bs', label: 'Otros Bs', moneda: 'BS' },
];

export default function ConfiguracionCorte({ onCorteRealizado }) {
  const { corte, loading: loadingCorte } = useCorteContable();
  const [step, setStep] = useState(1);
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  // Cuentas dinámicas
  const [cuentasDinamicas, setCuentasDinamicas] = useState([]);

  // Form State
  const [saldosCaja, setSaldosCaja] = useState({
    efectivo: 0,
    zelle: 0,
    binance: 0,
    zinli: 0,
    bancamiga: 0,
    paypal: 0,
    venezuela: 0,
    bolivares_bs: 0,
  });
  const [tasaCambio, setTasaCambio] = useState(1);
  const [capitalYsmael, setCapitalYsmael] = useState(0);
  const [capitalVictor, setCapitalVictor] = useState(0);
  const [inventarioSugerido, setInventarioSugerido] = useState(0);
  const [inventarioManual, setInventarioManual] = useState(0);
  const [usarInvSugerido, setUsarInvSugerido] = useState(true);

  const todasCuentas = [...CUENTAS_BASE, ...cuentasDinamicas];

  // Cargar saldos actuales como valores de partida inicial al configurar
  useEffect(() => {
    async function loadCurrentState() {
      try {
        const cajaSnap = await getDoc(doc(db, 'caja', 'saldos'));
        if (cajaSnap.exists()) {
          const d = cajaSnap.data();
          const dinamicas = d._cuentas_dinamicas || [];
          setCuentasDinamicas(dinamicas);

          const initialSaldos = {
            efectivo: d.efectivo || 0,
            zelle: d.zelle || 0,
            binance: d.binance || 0,
            zinli: d.zinli || 0,
            bancamiga: d.bancamiga || 0,
            paypal: d.paypal || 0,
            venezuela: d.venezuela || 0,
            bolivares_bs: d.bolivares_bs || 0,
          };
          dinamicas.forEach(dc => {
            initialSaldos[dc.key] = d[dc.key] || 0;
          });

          setSaldosCaja(initialSaldos);
          if (d.tasa_cambio) {
            // Se usa la tasa ya validada/corregida (algunas APIs devuelven
            // "1.006" en vez de "1.006,03" y hay que corregirlo)
            const { tasas: tasasCaja } = normalizarTasas(d.tasas || {});
            setTasaCambio(resolverTasaCalculo(d.tasa_cambio, tasasCaja).tasa);
          }
        }

        // Calcular costo del inventario activo actual
        const [laptopsSnap, compSnap] = await Promise.all([
          getDocs(collection(db, 'laptops')),
          getDocs(collection(db, 'componentes'))
        ]);
        let totalInv = 0;
        const estadosActivos = ['Disponible', 'Coming soon'];
        laptopsSnap.docs.forEach(docSnap => {
          const l = docSnap.data();
          if (estadosActivos.includes(l.disponibilidad)) {
            totalInv += getCostoTotal(l);
          }
        });
        compSnap.docs.forEach(docSnap => {
          const c = docSnap.data();
          if (estadosActivos.includes(c.disponibilidad)) {
            totalInv += getCostoTotal(c);
          }
        });
        setInventarioSugerido(totalInv);
        setInventarioManual(totalInv);
      } catch (err) {
        console.error("Error al precargar estado para corte:", err);
      }
    }

    if (!corte) {
      loadCurrentState();
    } else {
      // Si ya hay corte cargado, precargar sus valores para edición si se requiere
      setSaldosCaja({ ...corte.saldos_iniciales });
      // La tasa del corte solo se usa si es válida; si no, se resuelve con las
      // tasas de mercado actuales (nunca se deja en 1).
      const tasaCorteNum = Number(corte.tasa_cambio_corte) || 0;
      if (tasaCorteNum >= UMBRAL_TASA_MINIMA) {
        setTasaCambio(tasaCorteNum);
      } else {
        getDoc(doc(db, 'caja', 'saldos')).then(s => {
          if (!s.exists()) return;
          const { tasas: tasasCaja } = normalizarTasas(s.data().tasas || {});
          setTasaCambio(resolverTasaCalculo(s.data().tasa_cambio, tasasCaja).tasa);
        });
      }
      setCapitalYsmael(corte.capital_inicial_ysmael || 0);
      setCapitalVictor(corte.capital_inicial_victor || 0);
      setInventarioManual(corte.inventario_inicial || 0);
      // Cargar cuentas dinámicas del corte o de caja
      getDoc(doc(db, 'caja', 'saldos')).then(s => {
        if (s.exists() && s.data()._cuentas_dinamicas) {
          setCuentasDinamicas(s.data()._cuentas_dinamicas);
        }
      });
    }
  }, [corte]);

  const [cleaning, setCleaning] = useState(false);
  const [conciliandoFase3, setConciliandoFase3] = useState(false);

  const handleEjecutarConciliacionFase3 = async () => {
    if (!corte) return;
    setConciliandoFase3(true);
    try {
      // 1. Leer estado actual EN VIVO (Activos y movimientos del período abierto)
      const [cajaSnap, laptopsSnap, compSnap, cierresSnap] = await Promise.all([
        getDoc(doc(db, 'caja', 'saldos')),
        getDocs(collection(db, 'laptops')),
        getDocs(collection(db, 'componentes')),
        getDocs(collection(db, 'cierres_mensuales')),
      ]);
      const cajaData = cajaSnap.exists() ? cajaSnap.data() : {};
      const dinamicas = cajaData._cuentas_dinamicas || [];
      const allCuentas = [...CUENTAS_BASE, ...dinamicas];
      const { tasas: tasasCaja } = normalizarTasas(cajaData.tasas || {});
      const tasaActiva = resolverTasaCalculo(cajaData.tasa_cambio, tasasCaja).tasa;

      const totalUSD = allCuentas
        .filter(c => c.moneda === 'USD')
        .reduce((acc, c) => acc + (Number(cajaData[c.key]) || 0), 0);
      const totalBSenUSD = tasaActiva > 0
        ? allCuentas
            .filter(c => c.moneda === 'BS')
            .reduce((acc, c) => acc + (Number(cajaData[c.key]) || 0) / tasaActiva, 0)
        : 0;
      const totalCajaGlobal = totalUSD + totalBSenUSD;

      const estadosActivos = ['Disponible', 'Coming soon'];
      let totalInventarioActivo = 0;
      laptopsSnap.docs.forEach(d => {
        if (estadosActivos.includes(d.data().disponibilidad)) totalInventarioActivo += getCostoTotal(d.data());
      });
      compSnap.docs.forEach(d => {
        if (estadosActivos.includes(d.data().disponibilidad)) totalInventarioActivo += getCostoTotal(d.data());
      });

      const cierres = cierresSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      const ultimoCierre = getUltimoCierre(cierres);
      const fechaInicio = getInicioPeriodoAbierto(corte, ultimoCierre);

      const qSince = (colName) =>
        query(collection(db, colName), where('fecha', '>=', fechaInicio || new Date(0)));

      const [
        snapIng, snapReemb, snapGastosOp, snapRetiros, snapTransf, snapAportes, snapReval, snapAjustes
      ] = await Promise.all([
        getDocs(qSince('historico_ingresos')),
        getDocs(qSince('reembolsos')),
        getDocs(qSince('gastos_operativos')),
        getDocs(qSince('gastos_personales')),
        getDocs(qSince('transferencias_internas')),
        getDocs(qSince('aportes_socios')),
        getDocs(qSince('revaluaciones_cambiarias')),
        getDocs(qSince('auditoria_caja')),
      ]);

      const calc = calcularCapitalSocios({
        corte,
        cierreBase: ultimoCierre,
        ingresos: snapIng.docs.map(d => d.data()),
        reembolsos: snapReemb.docs.map(d => d.data()),
        gastosOp: snapGastosOp.docs.map(d => d.data()),
        transferencias: snapTransf.docs.map(d => d.data()),
        revaluaciones: snapReval.docs.map(d => d.data()),
        ajustesCaja: snapAjustes.docs.map(d => d.data()),
        aportes: snapAportes.docs.map(d => d.data()),
        retiros: snapRetiros.docs.map(d => d.data()),
      });

      const conc = calcularConciliacion({
        totalCajaGlobal,
        totalInventarioActivo,
        capitalActualYsmael: calc.capitalActualYsmael,
        capitalActualVictor: calc.capitalActualVictor,
      });

      const mitadBase = Math.trunc((conc.diferencia / 2) * 100) / 100;
      const residuoCentavo = round2(conc.diferencia - mitadBase * 2);
      const ajusteYsmael = round2(mitadBase + residuoCentavo);
      const ajusteVictor = mitadBase;

      const confirmar = window.confirm(
        `🔍 Conciliación en vivo (Fase 3):\n\n` +
        `• Activos reales (intactos): $${conc.totalActivos.toFixed(2)}\n` +
        `• Patrimonio actual socios: $${conc.totalPatrimonio.toFixed(2)}\n` +
        `• Diferencia exacta a asignar 50/50: $${conc.diferencia.toFixed(2)}\n` +
        `   → Ysmael: ${ajusteYsmael >= 0 ? '+' : ''}$${ajusteYsmael.toFixed(2)}\n` +
        `   → Víctor: ${ajusteVictor >= 0 ? '+' : ''}$${ajusteVictor.toFixed(2)}\n\n` +
        `Además se limpiarán los campos basura de caja/saldos ("ventas_no_asignadas" y "efectivo, binance") sin alterar ningún saldo real, y se activará el cierre mensual automático.\n\n` +
        `¿Deseas ejecutar la migración ahora?`
      );
      if (!confirmar) {
        setConciliandoFase3(false);
        return;
      }

      if (Math.abs(conc.diferencia) >= 0.01) {
        await registrarAjustePatrimonio({
          diferenciaUsd: round2(mitadBase * 2),
          ajusteExtraYsmael: residuoCentavo,
          tipo: 'conciliacion_inicial_v3',
          concepto: `Asiento de conciliación inicial 50/50 (Plan v3: Activos $${conc.totalActivos.toFixed(2)} vs Patrimonio $${conc.totalPatrimonio.toFixed(2)})`,
          origen: 'fase3_migracion',
        });
      }

      // Limpiar campos basura de caja/saldos sin tocar ningún saldo real
      await updateDoc(doc(db, 'caja', 'saldos'), {
        ventas_no_asignadas: deleteField(),
        'efectivo, binance': deleteField(),
        updated_at: new Date(),
      });

      // Activar cierre mensual automático en corte_contable
      await updateDoc(doc(db, 'finanzas', 'corte_contable'), {
        cierre_automatico_activo: true,
        conciliacion_v3_fecha: serverTimestamp(),
        updated_at: serverTimestamp(),
      });

      alert('✅ ¡Migración Fase 3 completada! Diferencia por conciliar ahora en $0.00 y campos basura eliminados.');
    } catch (err) {
      console.error(err);
      alert('Error en la conciliación Fase 3: ' + err.message);
    }
    setConciliandoFase3(false);
  };

  const cargarInventarioActual = async () => {
    try {
      const [laptopsSnap, compSnap] = await Promise.all([
        getDocs(collection(db, 'laptops')),
        getDocs(collection(db, 'componentes'))
      ]);
      let totalInv = 0;
      const estadosActivos = ['Disponible', 'Coming soon'];
      laptopsSnap.docs.forEach(docSnap => {
        const l = docSnap.data();
        if (estadosActivos.includes(l.disponibilidad)) {
          totalInv += getCostoTotal(l);
        }
      });
      compSnap.docs.forEach(docSnap => {
        const c = docSnap.data();
        if (estadosActivos.includes(c.disponibilidad)) {
          totalInv += getCostoTotal(c);
        }
      });
      setInventarioSugerido(totalInv);
      setInventarioManual(totalInv);
    } catch (err) {
      console.error("Error al calcular inventario:", err);
    }
  };

  const handleLimpiarGastosLegacy = async () => {
    const confirmar = window.confirm(
      "⚠️ ¿Deseas depurar los gastos y envíos antiguos (legacy) de todos los equipos del inventario?\n\n" +
      "1. Se resetearán los campos antiguos (costos_adicionales, gastos_adicionales y envio_usd) a 0.\n" +
      "2. El Costo Total de cada equipo se recalculará basándose en el Costo Base + Comisiones + Gastos Extra reales registrados.\n" +
      "3. El valor del Inventario Activo para el Punto Cero quedará totalmente cuadrado."
    );
    if (!confirmar) return;

    setCleaning(true);
    try {
      const [laptopsSnap, compSnap] = await Promise.all([
        getDocs(collection(db, 'laptops')),
        getDocs(collection(db, 'componentes'))
      ]);

      const batch = writeBatch(db);
      let count = 0;

      laptopsSnap.docs.forEach(docSnap => {
        const item = docSnap.data();
        const costoBase = Number(item.precio_ebay ?? item.costo_compra ?? 0);
        const comisiones = costoBase > 0 ? Number(item.total_comisiones ?? item.comision_banco ?? 0) : 0;
        const costoMasComision = costoBase > 0 ? Number(item.costo_mas_comision ?? (costoBase + comisiones)) : 0;
        const gastosExtraTotal = getGastosExtraTotal(item);

        const nuevoCostoTotal = Math.round((costoMasComision + gastosExtraTotal) * 100) / 100;
        const precioVenta = Number(item.precio ?? item.precio_venta ?? 0);

        batch.update(docSnap.ref, {
          costos_adicionales: 0,
          gastos_adicionales: 0,
          envio_usd: 0,
          costo_mas_comision: costoMasComision,
          costo_total: nuevoCostoTotal,
          ganancia_estimada: Math.round((precioVenta - nuevoCostoTotal) * 100) / 100,
          actualizadoEn: serverTimestamp()
        });
        count++;
      });

      compSnap.docs.forEach(docSnap => {
        const item = docSnap.data();
        const costoBase = Number(item.costo_compra ?? item.precio_ebay ?? 0);
        const comisiones = costoBase > 0 ? Number(item.total_comisiones ?? item.comision_banco ?? 0) : 0;
        const costoMasComision = costoBase > 0 ? Number(item.costo_mas_comision ?? (costoBase + comisiones)) : 0;
        const gastosExtraTotal = getGastosExtraTotal(item);

        const nuevoCostoTotal = Math.round((costoMasComision + gastosExtraTotal) * 100) / 100;
        const precioVenta = Number(item.precio ?? item.precio_venta ?? 0);

        batch.update(docSnap.ref, {
          costos_adicionales: 0,
          gastos_adicionales: 0,
          envio_usd: 0,
          costo_mas_comision: costoMasComision,
          costo_total: nuevoCostoTotal,
          ganancia_estimada: Math.round((precioVenta - nuevoCostoTotal) * 100) / 100,
          actualizadoEn: serverTimestamp()
        });
        count++;
      });

      await batch.commit();
      alert(`✅ Se depuraron y recálcularon los costos de ${count} registros en el catálogo con éxito.`);
      await cargarInventarioActual();
    } catch (err) {
      console.error(err);
      alert("Error al depurar gastos legados: " + err.message);
    }
    setCleaning(false);
  };

  const handleEjecutarCorte = async () => {
    if (isNaN(Number(capitalYsmael)) || isNaN(Number(capitalVictor))) {
      return alert("Ingresa valores numéricos válidos para el capital de ambos socios.");
    }
    const tasaNum = Number(tasaCambio);
    if (isNaN(tasaNum) || tasaNum < UMBRAL_TASA_MINIMA) {
      return alert(
        `La tasa de cambio referencial debe ser mayor a ${UMBRAL_TASA_MINIMA} Bs por dólar (ej: 1006.03). ` +
        `Valor recibido: ${tasaNum || tasaCambio}. Con una tasa menor, los saldos en bolívares se contabilizarían mal.`
      );
    }

    const invFinal = usarInvSugerido ? Number(inventarioSugerido) : Number(inventarioManual);
    const totalCajaCorteUSD = todasCuentas.reduce((acc, c) => {
      const v = Number(saldosCaja[c.key]) || 0;
      return acc + (c.moneda === 'BS' ? v / tasaNum : v);
    }, 0);
    const totalActivosCorte = round2(totalCajaCorteUSD + invFinal);
    const totalCapitalSociosCorte = round2(Number(capitalYsmael) + Number(capitalVictor));
    const diffCorte = round2(totalActivosCorte - totalCapitalSociosCorte);

    if (Math.abs(diffCorte) >= 0.01) {
      return alert(
        `El corte contable NO cuadra:\n\n` +
        `• Activos (Caja + Inventario): $${totalActivosCorte.toFixed(2)}\n` +
        `• Capital Ysmael + Víctor: $${totalCapitalSociosCorte.toFixed(2)}\n` +
        `• Diferencia sin asignar: $${diffCorte.toFixed(2)}\n\n` +
        `Para proteger la ecuación Activos = Patrimonio, ajusta el capital inicial de los socios hasta que la diferencia sea $0.00.`
      );
    }

    const confirmar = window.confirm(
      "⚠️ ¿Confirmas ejecutar el Corte Contable con estos valores de Punto Cero?\n\n" +
      "1. Se fijarán los saldos iniciales de cada caja.\n" +
      "2. El capital de partida será de $" + Number(capitalYsmael).toFixed(2) + " (Ysmael) y $" + Number(capitalVictor).toFixed(2) + " (Víctor).\n" +
      "3. Todos los movimientos posteriores sumarán o restarán directamente sobre este punto cero."
    );
    if (!confirmar) return;

    setSaving(true);
    try {
      const saldosFinales = {};
      Object.keys(saldosCaja).forEach(k => {
        saldosFinales[k] = Number(saldosCaja[k]) || 0;
      });

      // 1. Guardar documento del corte contable
      await setDoc(doc(db, 'finanzas', 'corte_contable'), {
        activo: true,
        fecha_corte: serverTimestamp(),
        saldos_iniciales: saldosFinales,
        tasa_cambio_corte: tasaNum,
        inventario_inicial: invFinal,
        capital_inicial_ysmael: Number(capitalYsmael),
        capital_inicial_victor: Number(capitalVictor),
        updated_at: serverTimestamp()
      });

      // 2. Sincronizar saldos de caja en vivo con los saldos iniciales definidos
      //    y reiniciar la apertura del rastreo de saldos por cuenta (nuevo punto cero)
      await setDoc(doc(db, 'caja', 'saldos'), {
        ...saldosFinales,
        tasa_cambio: tasaNum,
        updated_at: new Date(),
        _rastreo_saldos: {
          fecha: serverTimestamp(),
          saldos: { ...saldosFinales }
        }
      }, { merge: true });

      alert("✅ ¡Corte contable ejecutado con éxito! El sistema ahora opera en punto cero corregido.");
      setIsEditing(false);
      if (onCorteRealizado) onCorteRealizado();
    } catch (err) {
      console.error(err);
      alert("Error al ejecutar el corte: " + err.message);
    }
    setSaving(false);
  };

  if (loadingCorte) {
    return (
      <div className="p-8 text-center text-slate-500 dark:text-slate-400 flex items-center justify-center gap-2">
        <RefreshCw className="w-5 h-5 animate-spin" /> Cargando estado de corte contable...
      </div>
    );
  }

  // Si ya existe un corte y el usuario no está en modo edición
  if (corte && !isEditing) {
    const fechaCorteStr = corte.fecha_corte_js
      ? corte.fecha_corte_js.toLocaleString('es-ES', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      : 'Registrada';

    const fmt = (v, moneda = 'USD') => moneda === 'USD'
      ? `$${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : `Bs ${Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    return (
      <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">Corte Contable Activo</h3>
                <span className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-xs px-2.5 py-0.5 rounded-full font-bold">Punto Cero Fijado</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Fecha de aplicación: <span className="font-semibold text-slate-700 dark:text-slate-300">{fechaCorteStr}</span></p>
            </div>
          </div>
          <button
            onClick={() => { setIsEditing(true); setStep(1); }}
            className="text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-brand-600 bg-slate-100 dark:bg-slate-800 hover:bg-brand-50 dark:hover:bg-slate-700 px-3 py-2 rounded-lg transition-colors border border-slate-200 dark:border-slate-700"
          >
            Re-configurar Punto Cero
          </button>
        </div>

        {/* Resumen del punto de partida */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-4 border border-slate-200 dark:border-slate-700/60">
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Capital Inicial Ysmael</p>
            <h4 className="text-2xl font-black text-slate-800 dark:text-slate-100">{fmt(corte.capital_inicial_ysmael)}</h4>
          </div>
          <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-4 border border-slate-200 dark:border-slate-700/60">
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Capital Inicial Víctor</p>
            <h4 className="text-2xl font-black text-slate-800 dark:text-slate-100">{fmt(corte.capital_inicial_victor)}</h4>
          </div>
          <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-4 border border-slate-200 dark:border-slate-700/60">
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Inventario al Corte</p>
            <h4 className="text-2xl font-black text-slate-800 dark:text-slate-100">{fmt(corte.inventario_inicial)}</h4>
          </div>
        </div>

        <div>
          <h4 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-3">Saldos de Caja Definidos en el Corte</h4>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {todasCuentas.map(c => {
              const val = corte.saldos_iniciales?.[c.key] || 0;
              return (
                <div key={c.key} className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-lg border border-slate-100 dark:border-slate-800 text-xs">
                  <span className="text-slate-500 dark:text-slate-400 font-medium block">{c.label}</span>
                  <span className="text-sm font-bold text-slate-800 dark:text-slate-100">{fmt(val, c.moneda)}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Herramienta Fase 3: Conciliación Inicial y Limpieza Controlada */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
          <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h4 className="text-sm font-bold text-amber-900 dark:text-amber-200 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-600" />
                Conciliación Inicial 50/50 y Limpieza (Fase 3)
              </h4>
              <p className="text-xs text-amber-800/90 dark:text-amber-300/80">
                Calcula en vivo la diferencia entre Activos reales y Patrimonio, la asigna 50/50 sin tocar saldos bancarios ni inventario, limpia los campos basura de caja y activa el cierre mensual automático.
              </p>
            </div>
            <button
              type="button"
              onClick={handleEjecutarConciliacionFase3}
              disabled={conciliandoFase3}
              className="px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl shadow-sm transition-colors disabled:opacity-50 shrink-0 cursor-pointer"
            >
              {conciliandoFase3 ? 'Calculando...' : 'Ejecutar Conciliación Fase 3'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // WIZARD DE CONFIGURACIÓN (Paso 1, 2 o 3)
  return (
    <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 space-y-6">
      <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-brand-600 dark:text-blue-400" />
            Configuración de Punto Cero (Corte Contable)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">Ingresa los saldos y capitales corregidos para iniciar la contabilidad limpia.</p>
        </div>
        <div className="flex items-center gap-1 text-xs font-bold bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 px-3 py-1.5 rounded-full border border-brand-200/50 dark:border-brand-800/50">
          Paso {step} de 3
        </div>
      </div>

      {/* PASO 1: SALDOS DE CAJA */}
      {step === 1 && (
        <div className="space-y-4">
          <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/40 rounded-xl p-3 text-xs text-blue-800 dark:text-blue-200">
            <strong>Paso 1:</strong> Ingresa el saldo real disponible en cada cuenta o billetera al momento de este corte.
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {todasCuentas.map(c => (
              <div key={c.key}>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex justify-between">
                  <span>{c.label}</span>
                  <span className="text-slate-400 dark:text-slate-500">({c.moneda})</span>
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 dark:text-slate-500 text-xs font-bold">
                    {c.moneda === 'USD' ? '$' : 'Bs'}
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    value={saldosCaja[c.key] ?? 0}
                    onChange={e => {
                      const v = e.target.value;
                      setSaldosCaja(p => ({ ...p, [c.key]: v === '' ? '' : Number(v) }));
                    }}
                    className="w-full pl-8 pr-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Tasa de Cambio Referencial (Bs/USD)</label>
            <input
              type="number"
              step="0.01"
              value={tasaCambio}
              onChange={e => setTasaCambio(e.target.value)}
              className="w-48 px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg text-sm font-bold focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div className="flex justify-end pt-4">
            <button
              onClick={() => setStep(2)}
              className="flex items-center gap-2 bg-brand-600 hover:bg-brand-700 text-white font-bold px-5 py-2.5 rounded-xl text-sm transition-colors"
            >
              Siguiente: Inventario <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* PASO 2: INVENTARIO */}
      {step === 2 && (
        <div className="space-y-4">
          <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/40 rounded-xl p-3 text-xs text-blue-800 dark:text-blue-200">
            <strong>Paso 2:</strong> Verifica el valor del inventario activo actual en almacén (a costo de adquisición).
          </div>

          <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 rounded-xl p-4 space-y-3">
            <label className="flex items-center gap-2 cursor-pointer font-semibold text-sm text-slate-800 dark:text-slate-200">
              <input
                type="radio"
                checked={usarInvSugerido}
                onChange={() => setUsarInvSugerido(true)}
                className="text-brand-600 focus:ring-brand-500"
              />
              <span>Usar valor calculado automáticamente desde catálogo:</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400 ml-auto">${Number(inventarioSugerido).toFixed(2)}</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer font-semibold text-sm text-slate-800 dark:text-slate-200 pt-2 border-t border-slate-200 dark:border-slate-700">
              <input
                type="radio"
                checked={!usarInvSugerido}
                onChange={() => setUsarInvSugerido(false)}
                className="text-brand-600 focus:ring-brand-500"
              />
              <span>Ingresar valor de inventario corregido manualmente:</span>
            </label>

            {!usarInvSugerido && (
              <div className="pl-6 pt-1">
                <div className="relative w-56">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 dark:text-slate-500 text-xs font-bold">$</span>
                  <input
                    type="number"
                    step="0.01"
                    value={inventarioManual}
                    onChange={e => setInventarioManual(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg text-sm font-bold focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Depuración / Reset de gastos legacy del catálogo */}
          <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/40 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-bold text-amber-900 dark:text-amber-200 uppercase tracking-wider flex items-center gap-1.5">
                <Trash2 className="w-4 h-4 text-amber-600 dark:text-amber-400" /> Depuración de Gastos/Envíos Legados
              </h4>
              <p className="text-xs text-amber-800 dark:text-amber-300/90 mt-1">
                Limpia los valores de envíos y gastos antiguos duplicados en Firestore para recalcular el inventario exacto antes del reset.
              </p>
            </div>
            <button
              type="button"
              onClick={handleLimpiarGastosLegacy}
              disabled={cleaning}
              className="flex-shrink-0 flex items-center gap-2 bg-amber-600 hover:bg-amber-700 text-white font-bold px-3.5 py-2 rounded-lg text-xs transition-colors shadow-sm disabled:opacity-50"
            >
              {cleaning ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              {cleaning ? 'Depurando...' : 'Depurar Gastos Legacy'}
            </button>
          </div>

          <div className="flex justify-between pt-4">
            <button
              onClick={() => setStep(1)}
              className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-transparent dark:border-slate-700 font-bold px-4 py-2.5 rounded-xl text-sm transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> Atrás
            </button>
            <button
              onClick={() => setStep(3)}
              className="flex items-center gap-2 bg-brand-600 hover:bg-brand-700 text-white font-bold px-5 py-2.5 rounded-xl text-sm transition-colors"
            >
              Siguiente: Capital Socios <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* PASO 3: CAPITAL DE SOCIOS */}
      {step === 3 && (
        <div className="space-y-4">
          <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/40 rounded-xl p-3 text-xs text-blue-800 dark:text-blue-200 flex gap-2">
            <Users className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <div>
              <strong>Paso 3:</strong> Suministra el capital inicial corregido que le corresponde a cada socio a partir de hoy.
              <p className="mt-0.5 text-blue-600 dark:text-blue-400">
                Todo movimiento a partir de este corte sumará o restará sobre este punto cero (utilidades compartidas 50/50 y retiros directos a cada socio).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700/60">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2">
                Capital Inicial — Ysmael ($ USD)
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 dark:text-slate-500 text-sm font-bold">$</span>
                <input
                  type="number"
                  step="0.01"
                  value={capitalYsmael}
                  onChange={e => setCapitalYsmael(e.target.value)}
                  placeholder="0.00"
                  className="w-full pl-8 pr-3 py-2.5 border border-brand-300 dark:border-brand-700 rounded-lg text-lg font-black text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white dark:bg-slate-800"
                  required
                />
              </div>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700/60">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2">
                Capital Inicial — Víctor ($ USD)
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 dark:text-slate-500 text-sm font-bold">$</span>
                <input
                  type="number"
                  step="0.01"
                  value={capitalVictor}
                  onChange={e => setCapitalVictor(e.target.value)}
                  placeholder="0.00"
                  className="w-full pl-8 pr-3 py-2.5 border border-brand-300 dark:border-brand-700 rounded-lg text-lg font-black text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white dark:bg-slate-800"
                  required
                />
              </div>
            </div>
          </div>

          <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/40 rounded-xl p-3 text-xs text-amber-800 dark:text-amber-200 flex gap-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <div>
              Al ejecutar el corte, se establecerá el punto cero con fecha de hoy. Los registros anteriores quedarán como referencia histórica y no alterarán los balances nuevos.
            </div>
          </div>

          <div className="flex justify-between pt-4">
            <button
              onClick={() => setStep(2)}
              disabled={saving}
              className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-transparent dark:border-slate-700 font-bold px-4 py-2.5 rounded-xl text-sm transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> Atrás
            </button>
            <div className="flex gap-2">
              {corte && (
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  disabled={saving}
                  className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-transparent dark:border-slate-700 font-bold rounded-xl text-sm"
                >
                  Cancelar
                </button>
              )}
              <button
                onClick={handleEjecutarCorte}
                disabled={saving}
                className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 py-2.5 rounded-xl text-sm transition-colors shadow-lg shadow-emerald-200 dark:shadow-none disabled:opacity-50"
              >
                {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                {saving ? 'Guardando Corte...' : 'Ejecutar Corte Contable'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
