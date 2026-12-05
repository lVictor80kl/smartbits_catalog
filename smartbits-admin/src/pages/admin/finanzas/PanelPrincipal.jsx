import { useState, useEffect } from 'react';
import { doc, onSnapshot, collection, query, where, orderBy, limit, addDoc, updateDoc, increment, serverTimestamp, getDocs, arrayUnion } from 'firebase/firestore';
import { db } from '../../../firebase';
import { useCorteContable } from '../../../utils/useCorteContable';
import { getCostoTotal } from '../../../utils/costos';
import { calcularDiferencial, derivarTasaReal, calcularDestino } from '../../../utils/diferencialCambiario';
import { 
  TrendingUp, TrendingDown, Users, Wallet, ArrowRightLeft, PlusCircle, 
  Settings, AlertTriangle, ShieldCheck, DollarSign, Landmark, RefreshCw,
  Clock, CheckCircle, Package, Layers, ArrowDownRight, ArrowUpRight, Plus, Edit3,
  X, Pencil, Trash2, SlidersHorizontal, ArrowLeft, Percent
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { CUENTAS_FIJAS, parseDecimalInput } from '../../../utils/useCuentasCaja';
import { parseTasaInput, formatearDecimalInput } from '../../../utils/numeros';
import { normalizarTasas, resolverTasaCalculo } from '../../../utils/tasasCambio';
import { resolverComisionCuenta } from '../../../utils/bancos';
import {
  calcularCapitalSocios,
  calcularConciliacion,
  getUltimoCierre,
  getInicioPeriodoAbierto,
  actualizarTasaConRevaluacion,
  registrarSpreadBs,
} from '../../../utils/capitalSocios';
import TasasCambioModal from '../../../components/TasasCambioModal';
import TasasChipsSelector from '../../../components/TasasChipsSelector';


export default function PanelPrincipal({ onNavigateTab }) {
  const { corte, loading: loadingCorte, tieneCorte } = useCorteContable();

  // Estados de datos
  const [caja, setCaja] = useState({});
  const [laptops, setLaptops] = useState([]);
  const [componentes, setComponentes] = useState([]);
  const [gastosOp, setGastosOp] = useState([]);
  const [gastosPers, setGastosPers] = useState([]);
  const [ingresos, setIngresos] = useState([]);
  const [transferencias, setTransferencias] = useState([]);
  const [aportesSocios, setAportesSocios] = useState([]);
  const [reembolsos, setReembolsos] = useState([]);
  const [revaluaciones, setRevaluaciones] = useState([]);
  const [ajustesCaja, setAjustesCaja] = useState([]);
  const [cierresHistorial, setCierresHistorial] = useState([]);
  const [loadingData, setLoadingData] = useState(true);

  // Modales de acciones rápidas
  const [modalGasto, setModalGasto] = useState({ open: false, categoria: 'publicidad', concepto: '', monto: '', metodo_pago: 'efectivo', tasa: '', saving: false });
  const [modalRetiro, setModalRetiro] = useState({ open: false, socio: 'ysmael', concepto: '', monto: '', cuenta_salida: 'efectivo', tasa: '', saving: false });
  const [modalAporte, setModalAporte] = useState({ open: false, socio: 'ysmael', concepto: '', monto: '', cuenta_destino: 'efectivo', tasa: '', saving: false });
  const [modalTransfer, setModalTransfer] = useState({ 
    open: false, cuenta_origen: 'binance', cuenta_destino: 'efectivo', 
    monto_origen: '', monto_destino: '', tasa_cambio: '', concepto: '', saving: false 
  });
  const [modalVenta, setModalVenta] = useState({
    open: false, concepto: '', monto: '', metodo_pago: 'efectivo', tasa: '', costo: '',
    costo_origen: 'cuenta', cuenta_costo: 'efectivo', saving: false
  });
  
  // Modal unificado de gestión de cuenta (Renombrar, Ajustar Saldo, Comisión, Borrar)
  const [modalGestionCuenta, setModalGestionCuenta] = useState({
    open: false,
    cuentaKey: '',
    cuentaLabel: '',
    moneda: 'USD',
    saldo: 0,
    esDinamica: false,
    vistaActiva: 'menu', // 'menu' | 'renombrar' | 'ajuste' | 'comision' | 'eliminar'
    nuevoNombre: '',
    nuevoSaldo: '',
    tieneComision: false,
    comisionPct: '',
    ajustador: 'Ysmael',
    motivo: '',
    saving: false
  });

  // Modal: Nueva Cuenta Personalizada / Banco
  const [modalNuevaCuenta, setModalNuevaCuenta] = useState({
    open: false,
    nombre: '',
    moneda: 'USD',
    saldoInicial: '',
    tieneComision: false,
    comisionPct: '',
    saving: false
  });

  // Modal / Edición de Tasa de Cambio Global
  const [modalTasa, setModalTasa] = useState({ open: false, nuevaTasa: '', saving: false });

  // Toggle vista saldos
  const [showSaldos, setShowSaldos] = useState(true);

  // Escuchar datos en tiempo real
  useEffect(() => {
    // 1. Caja saldos
    const unsubCaja = onSnapshot(doc(db, 'caja', 'saldos'), snap => {
      if (snap.exists()) setCaja(snap.data());
    });

    // 2. Inventario activo
    const unsubLaptops = onSnapshot(collection(db, 'laptops'), snap => {
      setLaptops(snap.docs.map(d => d.data()));
    });
    const unsubComp = onSnapshot(collection(db, 'componentes'), snap => {
      setComponentes(snap.docs.map(d => d.data()));
    });
    const unsubCierres = onSnapshot(collection(db, 'cierres_mensuales'), snap => {
      setCierresHistorial(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    return () => {
      unsubCaja();
      unsubLaptops();
      unsubComp();
      unsubCierres();
    };
  }, []);

  const ultimoCierre = getUltimoCierre(cierresHistorial);
  const inicioPeriodoAbierto = getInicioPeriodoAbierto(corte, ultimoCierre);
  const inicioPeriodoMs = inicioPeriodoAbierto ? inicioPeriodoAbierto.getTime() : null;

  // Escuchar movimientos del período abierto (desde último cierre unificado o fecha_corte)
  useEffect(() => {
    if (!inicioPeriodoMs) {
      setLoadingData(false);
      return;
    }

    const fechaInicio = new Date(inicioPeriodoMs);

    // Gastos Operativos
    const qGastosOp = query(collection(db, 'gastos_operativos'), where('fecha', '>=', fechaInicio), orderBy('fecha', 'desc'));
    const unsubOp = onSnapshot(qGastosOp, snap => {
      setGastosOp(snap.docs.map(d => ({ id: d.id, tipo_mov: 'gasto_op', ...d.data() })));
    }, err => console.error("Error gastos op:", err));

    // Gastos Personales (Retiros)
    const qGastosPers = query(collection(db, 'gastos_personales'), where('fecha', '>=', fechaInicio), orderBy('fecha', 'desc'));
    const unsubPers = onSnapshot(qGastosPers, snap => {
      setGastosPers(snap.docs.map(d => ({ id: d.id, tipo_mov: 'retiro', ...d.data() })));
    }, err => console.error("Error retiros:", err));

    // Ingresos por Ventas
    const qIngresos = query(collection(db, 'historico_ingresos'), where('fecha', '>=', fechaInicio), orderBy('fecha', 'desc'));
    const unsubIng = onSnapshot(qIngresos, snap => {
      setIngresos(snap.docs.map(d => ({ id: d.id, tipo_mov: 'venta', ...d.data() })));
    }, err => console.error("Error ingresos:", err));

    // Transferencias internas
    const qTrans = query(collection(db, 'transferencias_internas'), where('fecha', '>=', fechaInicio), orderBy('fecha', 'desc'));
    const unsubTrans = onSnapshot(qTrans, snap => {
      setTransferencias(snap.docs.map(d => ({ id: d.id, tipo_mov: 'transferencia', ...d.data() })));
      setLoadingData(false);
    }, err => {
      console.error("Error transferencias:", err);
      setLoadingData(false);
    });

    // Aportes de Socios
    const qAportes = query(collection(db, 'aportes_socios'), where('fecha', '>=', fechaInicio), orderBy('fecha', 'desc'));
    const unsubAportes = onSnapshot(qAportes, snap => {
      setAportesSocios(snap.docs.map(d => ({ id: d.id, tipo_mov: 'aporte_capital', ...d.data() })));
    }, err => console.error("Error aportes:", err));

    // Reembolsos (50/50 al patrimonio)
    const qReemb = query(collection(db, 'reembolsos'), where('fecha', '>=', fechaInicio), orderBy('fecha', 'desc'));
    const unsubReemb = onSnapshot(qReemb, snap => {
      setReembolsos(snap.docs.map(d => ({ id: d.id, tipo_mov: 'reembolso', ...d.data() })));
    }, err => console.error("Error reembolsos:", err));

    // Revaluaciones cambiarias y spreads Bs
    const qReval = query(collection(db, 'revaluaciones_cambiarias'), where('fecha', '>=', fechaInicio), orderBy('fecha', 'desc'));
    const unsubReval = onSnapshot(qReval, snap => {
      setRevaluaciones(snap.docs.map(d => ({ id: d.id, tipo_mov: 'revaluacion', ...d.data() })));
    }, err => console.error("Error revaluaciones:", err));

    // Ajustes manuales de caja
    const qAjustes = query(collection(db, 'auditoria_caja'), where('fecha', '>=', fechaInicio), orderBy('fecha', 'desc'));
    const unsubAjustes = onSnapshot(qAjustes, snap => {
      setAjustesCaja(snap.docs.map(d => ({ id: d.id, tipo_mov: 'ajuste_caja', ...d.data() })));
    }, err => console.error("Error ajustes caja:", err));

    return () => {
      unsubOp();
      unsubPers();
      unsubIng();
      unsubTrans();
      unsubAportes();
      unsubReemb();
      unsubReval();
      unsubAjustes();
    };
  }, [inicioPeriodoMs]);

  const fmt = (v, moneda = 'USD') => moneda === 'USD'
    ? `$${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `Bs ${Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  // --- Cuentas Dinámicas + Fijas ---
  const nombresCustom = caja._nombres_personalizados || {};
  const comisionesCustom = caja._comisiones_cuentas || {};
  const cuentasFijasConNombres = CUENTAS_FIJAS.map(c => {
    const label = nombresCustom[c.key] || c.label;
    const { comision_activa, comision_pct } = resolverComisionCuenta(c.key, label, comisionesCustom, {}, c.moneda);
    return {
      ...c,
      label,
      comision_activa,
      comision_pct
    };
  });
  const cuentasDinamicas = (caja._cuentas_dinamicas || []).map(c => {
    const { comision_activa, comision_pct } = resolverComisionCuenta(c.key, c.label, comisionesCustom, c, c.moneda);
    return {
      ...c,
      comision_activa,
      comision_pct
    };
  });
  const todasCuentas = [...cuentasFijasConNombres, ...cuentasDinamicas];

  // --- CÁLCULOS MATEMÁTICOS POST-CORTE ---
  // La tasa activa se valida antes de usarla: algunas APIs devuelven el valor
  // con el separador de miles mal interpretado (ej: "1.006" en vez de
  // "1.006,03" Bs) y eso convertiría los bolívares a dólares 1:1.
  const { tasas: tasasCaja } = normalizarTasas(caja.tasas || {});
  const tasaCorte = Number(corte?.tasa_cambio_corte) || null;
  const resolucionTasa = resolverTasaCalculo(
    Number(caja.tasa_cambio) || tasaCorte || 1,
    tasasCaja,
    tasaCorte ? [tasaCorte] : []
  );
  const tasaCambio = resolucionTasa.tasa;
  const tasaEsValida = resolucionTasa.esValida;
  const tasaAdvertencia = resolucionTasa.nota;
  const hayCuentasBs = todasCuentas.some(c => c.moneda === 'BS');
  const tasaActivaKey = caja.tasas?.tasa_predeterminada || 'binance_usdt';
  const getTasaActivaBadge = () => {
    switch (tasaActivaKey) {
      case 'bcv_eur':
        return { label: 'Euro', color: 'bg-blue-100 text-blue-800 border-blue-200' };
      case 'bcv_usd':
        return { label: 'Dólar', color: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
      case 'custom':
        return { label: 'Custom', color: 'bg-amber-100 text-amber-900 border-amber-300' };
      case 'binance_usdt':
      default:
        return { label: 'Binance', color: 'bg-amber-100 text-amber-900 border-amber-300' };
    }
  };
  const tasaBadge = getTasaActivaBadge();

  // Cuenta/moneda seleccionada para el gasto operativo
  const cuentaGasto = todasCuentas.find(c => c.key === modalGasto.metodo_pago);
  const esGastoBs = cuentaGasto?.moneda === 'BS';

  // Cuenta/moneda seleccionada para la venta rápida
  const cuentaVenta = todasCuentas.find(c => c.key === modalVenta.metodo_pago);
  const esVentaBs = cuentaVenta?.moneda === 'BS';

  // Cuenta/moneda seleccionada para el retiro de socio
  const cuentaRetiro = todasCuentas.find(c => c.key === modalRetiro.cuenta_salida);
  const esRetiroBs = cuentaRetiro?.moneda === 'BS';

  // Cuenta/moneda seleccionada para el aporte de socio
  const cuentaAporte = todasCuentas.find(c => c.key === modalAporte.cuenta_destino);
  const esAporteBs = cuentaAporte?.moneda === 'BS';

  // Cuentas/monedas seleccionadas para la transferencia
  const cuentaTransOrigen = todasCuentas.find(c => c.key === modalTransfer.cuenta_origen);
  const cuentaTransDestino = todasCuentas.find(c => c.key === modalTransfer.cuenta_destino);
  const monedaTransOrigen = cuentaTransOrigen?.moneda || 'USD';
  const monedaTransDestino = cuentaTransDestino?.moneda || 'USD';
  const esCambioDivisa = monedaTransOrigen !== monedaTransDestino;

  // Handlers de sincronización bidireccional en el formulario de transferencia
  const syncDestinoDesdeTasa = (p, montoOrigen, tasa) => {
    const destino = calcularDestino({
      montoOrigen: parseDecimalInput(montoOrigen), tasa: parseTasaInput(tasa),
      monedaOrigen: monedaTransOrigen,
      monedaDestino: monedaTransDestino
    });
    return Number.isFinite(destino) ? destino.toFixed(2) : p.monto_destino;
  };
  const handleTransOrigenChange = (e) => {
    const val = e.target.value;
    setModalTransfer(p => {
      const up = { ...p, monto_origen: val };
      if (esCambioDivisa && val && p.tasa_cambio) {
        up.monto_destino = syncDestinoDesdeTasa(p, val, p.tasa_cambio);
      }
      return up;
    });
  };
  const handleTransTasaChange = (e) => {
    const val = e.target.value;
    setModalTransfer(p => {
      const up = { ...p, tasa_cambio: val };
      if (esCambioDivisa && p.monto_origen && val) {
        up.monto_destino = syncDestinoDesdeTasa(p, p.monto_origen, val);
      }
      return up;
    });
  };
  const handleTransDestinoChange = (e) => {
    const val = e.target.value;
    setModalTransfer(p => {
      const up = { ...p, monto_destino: val };
      if (esCambioDivisa && p.monto_origen && val) {
        const tasa = derivarTasaReal({
          montoOrigen: parseDecimalInput(p.monto_origen), montoDestino: parseDecimalInput(val),
          monedaOrigen: monedaTransOrigen,
          monedaDestino: monedaTransDestino
        });
        if (tasa !== null && Number.isFinite(tasa)) up.tasa_cambio = formatearDecimalInput(tasa);
      }
      return up;
    });
  };

  // Formato de monto con moneda
  const fmtMontoMoneda = (moneda, monto) => moneda === 'BS'
    ? `Bs ${Number(monto).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `$${Number(monto).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const monedaDeCuenta = (key) => todasCuentas.find(c => c.key === key)?.moneda || 'USD';

  // 1. Caja Total USD
  const todasUSD = todasCuentas.filter(c => c.moneda === 'USD');
  const todasBS = todasCuentas.filter(c => c.moneda === 'BS');
  const totalCajaUSD = todasUSD.reduce((acc, c) => acc + (Number(caja[c.key]) || 0), 0);
  const totalCajaBSenUSD = tasaCambio > 0
    ? todasBS.reduce((acc, c) => acc + (Number(caja[c.key]) || 0) / tasaCambio, 0)
    : 0;
  const totalCajaGlobal = totalCajaUSD + totalCajaBSenUSD;

  // 2. Inventario Activo
  const estadosActivos = ['Disponible', 'Coming soon'];
  let totalInventarioActivo = 0;
  laptops.forEach(l => {
    if (estadosActivos.includes(l.disponibilidad)) {
      totalInventarioActivo += getCostoTotal(l);
    }
  });
  componentes.forEach(c => {
    if (estadosActivos.includes(c.disponibilidad)) {
      totalInventarioActivo += getCostoTotal(c);
    }
  });

  // 3. Utilidades y Capitales con motor unificado (capitalSocios.js)
  const capCalculado = calcularCapitalSocios({
    corte,
    cierreBase: ultimoCierre,
    ingresos,
    reembolsos,
    gastosOp,
    transferencias,
    revaluaciones,
    ajustesCaja,
    aportes: aportesSocios,
    retiros: gastosPers,
  });

  const {
    usaCierreBase,
    capitalBaseYsmael,
    capitalBaseVictor,
    gananciaVentas: gananciaVentasPeriodo,
    totalReembolsos: reembolsosPeriodo,
    totalGastosOp: gastosOpPeriodo,
    totalDiferenciales: diferencialesPeriodo,
    totalRevaluaciones: revaluacionesPeriodo,
    totalAjustesCaja: ajustesCajaPeriodo,
    conciliacionPatrimonioYsmael,
    conciliacionPatrimonioVictor,
    retirosYsmael,
    retirosVictor,
    aportesYsmael,
    aportesVictor,
    capitalActualYsmael,
    capitalActualVictor,
    capitalTotalSocios,
  } = capCalculado;

  const conciliacion = calcularConciliacion({
    totalCajaGlobal,
    totalInventarioActivo,
    capitalActualYsmael,
    capitalActualVictor,
  });

  const mitadGananciaVentas = gananciaVentasPeriodo / 2;
  const mitadReembolsos = reembolsosPeriodo / 2;
  const mitadGastosOp = gastosOpPeriodo / 2;
  const mitadDiferencial = diferencialesPeriodo / 2;
  const mitadRevaluacion = revaluacionesPeriodo / 2;
  const mitadAjustesCaja = ajustesCajaPeriodo / 2;

  // 4. Últimos Movimientos Combinados
  const todosMovimientos = [
    ...gastosOp,
    ...gastosPers,
    ...ingresos,
    ...transferencias,
    ...aportesSocios
  ].sort((a, b) => {
    const fA = a.fecha?.toDate ? a.fecha.toDate().getTime() : 0;
    const fB = b.fecha?.toDate ? b.fecha.toDate().getTime() : 0;
    return fB - fA;
  }).slice(0, 6);

  // --- HANDLERS ACCIONES RÁPIDAS ---

  // 1. Gasto Operativo
  const handleGuardarGasto = async (e) => {
    e.preventDefault();
    if (!modalGasto.monto || !modalGasto.concepto) return alert("Completa todos los campos");
    const montoNum = Number(modalGasto.monto);
    if (isNaN(montoNum) || montoNum <= 0) return alert("Monto inválido");

    const cuentaSeleccionada = todasCuentas.find(c => c.key === modalGasto.metodo_pago);
    const esBs = cuentaSeleccionada?.moneda === 'BS';
    const tasaUsada = esBs ? (parseTasaInput(modalGasto.tasa) || tasaCambio) : 1;
    const montoUsd = esBs ? montoNum / tasaUsada : montoNum;

    setModalGasto(p => ({ ...p, saving: true }));
    try {
      const gastoRef = await addDoc(collection(db, 'gastos_operativos'), {
        categoria: modalGasto.categoria,
        concepto: modalGasto.concepto,
        monto: montoUsd,
        monto_original: montoNum,
        moneda_original: esBs ? 'BS' : 'USD',
        tasa_cambio: tasaUsada,
        metodo_pago: modalGasto.metodo_pago,
        fecha: serverTimestamp()
      });

      if (modalGasto.metodo_pago) {
        await updateDoc(doc(db, 'caja', 'saldos'), {
          [modalGasto.metodo_pago]: increment(-montoNum),
          updated_at: new Date()
        });
      }

      if (esBs) {
        await registrarSpreadBs({
          montoBs: montoNum,
          tasaUsada,
          tasaGlobal: tasaCambio,
          direccion: 'salida',
          concepto: `Spread gasto operativo: ${modalGasto.concepto}`,
          origen: 'panel_gasto_op',
          referenciaId: gastoRef.id,
        });
      }

      setModalGasto({ open: false, categoria: 'publicidad', concepto: '', monto: '', metodo_pago: 'efectivo', tasa: '', saving: false });
      alert("✅ Gasto operativo registrado correctamente.");
    } catch (err) {
      console.error(err);
      alert("Error: " + err.message);
      setModalGasto(p => ({ ...p, saving: false }));
    }
  };

  // 1b. Venta Rápida (servicios, componentes sin estructura de costo)
  const handleGuardarVenta = async (e) => {
    e.preventDefault();
    if (!modalVenta.monto || !modalVenta.concepto) return alert("Completa los campos de concepto y monto.");
    if (!modalVenta.metodo_pago) return alert("Selecciona una cuenta destino para el cobro.");
    const montoNum = Number(modalVenta.monto);
    if (isNaN(montoNum) || montoNum <= 0) return alert("Monto inválido.");

    const cuentaSeleccionada = todasCuentas.find(c => c.key === modalVenta.metodo_pago);
    const esBs = cuentaSeleccionada?.moneda === 'BS';
    const tasaUsada = esBs ? (parseTasaInput(modalVenta.tasa) || tasaCambio) : 1;
    const montoUsd = esBs ? montoNum / tasaUsada : montoNum;
    const costoUsd = Math.max(Number(modalVenta.costo) || 0, 0);

    // Regla 4: Si costo > 0, exigir cuenta de salida (con descuento en caja) o marcar ya registrado previamente
    const costoDescuentaCaja = costoUsd > 0 && modalVenta.costo_origen === 'cuenta';
    if (costoDescuentaCaja && !modalVenta.cuenta_costo) {
      return alert("Selecciona la cuenta de caja de donde sale el costo de esta venta.");
    }
    const cuentaCostoObj = costoDescuentaCaja
      ? todasCuentas.find(c => c.key === modalVenta.cuenta_costo)
      : null;
    const costoEsBs = cuentaCostoObj?.moneda === 'BS';
    if (costoDescuentaCaja && costoEsBs && !(tasaCambio > 0)) {
      return alert("Se requiere una tasa de cambio válida para descontar el costo de una cuenta en Bs.");
    }

    // Si el costo ya se registró antes como gasto/compra, el cobro entra 100% al patrimonio sin doble descuento
    const ganancia = costoDescuentaCaja ? (montoUsd - costoUsd) : montoUsd;

    setModalVenta(p => ({ ...p, saving: true }));
    try {
      // 1. Actualizar caja: sumar cobro y, si aplica, descontar costo de su cuenta
      const cajaUpdates = {
        [modalVenta.metodo_pago]: increment(montoNum),
        updated_at: new Date(),
      };
      if (costoDescuentaCaja) {
        const montoCostoCuenta = costoEsBs ? (costoUsd * tasaCambio) : costoUsd;
        if (modalVenta.cuenta_costo === modalVenta.metodo_pago) {
          cajaUpdates[modalVenta.metodo_pago] = increment(montoNum - montoCostoCuenta);
        } else {
          cajaUpdates[modalVenta.cuenta_costo] = increment(-montoCostoCuenta);
        }
      }
      await updateDoc(doc(db, 'caja', 'saldos'), cajaUpdates);

      // 2. Registrar ingreso en historico_ingresos
      let idVentaDetalle = null;
      if (costoUsd > 0) {
        const ventaDetalle = await addDoc(collection(db, 'ventas'), {
          fecha: serverTimestamp(),
          modelo: modalVenta.concepto,
          cliente: 'Venta rápida',
          metodos_pago: [{ metodo: modalVenta.metodo_pago, cuentaKey: modalVenta.metodo_pago, montoUSD: montoUsd }],
          precio_venta_usd: montoUsd,
          costo_total: costoUsd,
          costo_origen: modalVenta.costo_origen,
          cuenta_costo: costoDescuentaCaja ? modalVenta.cuenta_costo : null,
          ganancia,
          tasa_venta: esBs ? tasaUsada : null,
          descripcion: modalVenta.concepto,
          es_venta_rapida: true
        });
        idVentaDetalle = ventaDetalle.id;
      }

      const ingRef = await addDoc(collection(db, 'historico_ingresos'), {
        fecha: serverTimestamp(),
        concepto: modalVenta.concepto,
        monto: montoUsd,
        monto_original: montoNum,
        moneda_original: esBs ? 'BS' : 'USD',
        tasa_cambio: esBs ? tasaUsada : null,
        ganancia,
        costo_usd: costoUsd,
        costo_origen: costoUsd > 0 ? modalVenta.costo_origen : null,
        cuenta_costo: costoDescuentaCaja ? modalVenta.cuenta_costo : null,
        id_venta_detalle: idVentaDetalle,
        metodo_pago: modalVenta.metodo_pago,
        tipo: 'venta_rapida'
      });

      if (esBs) {
        await registrarSpreadBs({
          montoBs: montoNum,
          tasaUsada,
          tasaGlobal: tasaCambio,
          direccion: 'entrada',
          concepto: `Spread venta rápida: ${modalVenta.concepto}`,
          origen: 'panel_venta_rapida',
          referenciaId: ingRef.id,
        });
      }

      setModalVenta({
        open: false, concepto: '', monto: '', metodo_pago: 'efectivo', tasa: '', costo: '',
        costo_origen: 'cuenta', cuenta_costo: 'efectivo', saving: false
      });
      alert("✅ Venta registrada en caja e historial.");
    } catch (err) {
      console.error(err);
      alert("Error: " + err.message);
      setModalVenta(p => ({ ...p, saving: false }));
    }
  };

  // 2. Retiro Personal
  const handleGuardarRetiro = async (e) => {
    e.preventDefault();
    if (!modalRetiro.monto || !modalRetiro.concepto) return alert("Completa todos los campos");
    const montoNum = Number(modalRetiro.monto);
    if (isNaN(montoNum) || montoNum <= 0) return alert("Monto inválido");

    const cuentaSeleccionada = todasCuentas.find(c => c.key === modalRetiro.cuenta_salida);
    const esBs = cuentaSeleccionada?.moneda === 'BS';
    const tasaUsada = esBs ? (parseTasaInput(modalRetiro.tasa) || tasaCambio) : 1;
    const montoUsd = esBs ? montoNum / tasaUsada : montoNum;

    setModalRetiro(p => ({ ...p, saving: true }));
    try {
      const retiroRef = await addDoc(collection(db, 'gastos_personales'), {
        socio: modalRetiro.socio,
        concepto: modalRetiro.concepto,
        monto: montoUsd,
        monto_original: montoNum,
        moneda_original: esBs ? 'BS' : 'USD',
        tasa_cambio: esBs ? tasaUsada : null,
        metodo_pago: modalRetiro.cuenta_salida,
        cuenta_salida: modalRetiro.cuenta_salida,
        es_deuda: true,
        fecha: serverTimestamp()
      });

      if (modalRetiro.cuenta_salida) {
        await updateDoc(doc(db, 'caja', 'saldos'), {
          [modalRetiro.cuenta_salida]: increment(-montoNum),
          updated_at: new Date()
        });
      }

      if (esBs) {
        await registrarSpreadBs({
          montoBs: montoNum,
          tasaUsada,
          tasaGlobal: tasaCambio,
          direccion: 'salida',
          concepto: `Spread retiro socio (${modalRetiro.socio}): ${modalRetiro.concepto}`,
          origen: 'panel_retiro',
          referenciaId: retiroRef.id,
        });
      }

      setModalRetiro({ open: false, socio: 'ysmael', concepto: '', monto: '', cuenta_salida: 'efectivo', tasa: '', saving: false });
      alert("✅ Retiro registrado y descontado de caja.");
    } catch (err) {
      console.error(err);
      alert("Error: " + err.message);
      setModalRetiro(p => ({ ...p, saving: false }));
    }
  };

  // 2b. Aporte de Capital
  const handleGuardarAporte = async (e) => {
    e.preventDefault();
    if (!modalAporte.monto || !modalAporte.concepto) return alert("Completa todos los campos");
    const montoNum = Number(modalAporte.monto);
    if (isNaN(montoNum) || montoNum <= 0) return alert("Monto inválido");

    const cuentaSeleccionada = todasCuentas.find(c => c.key === modalAporte.cuenta_destino);
    const esBs = cuentaSeleccionada?.moneda === 'BS';
    const tasaUsada = esBs ? (parseTasaInput(modalAporte.tasa) || tasaCambio) : 1;
    const montoUsd = esBs ? montoNum / tasaUsada : montoNum;

    setModalAporte(p => ({ ...p, saving: true }));
    try {
      const aporteRef = await addDoc(collection(db, 'aportes_socios'), {
        socio: modalAporte.socio,
        concepto: modalAporte.concepto,
        monto: montoUsd,
        monto_original: montoNum,
        moneda_original: esBs ? 'BS' : 'USD',
        tasa_cambio: esBs ? tasaUsada : null,
        cuenta_destino: modalAporte.cuenta_destino,
        fecha: serverTimestamp()
      });

      if (modalAporte.cuenta_destino) {
        await updateDoc(doc(db, 'caja', 'saldos'), {
          [modalAporte.cuenta_destino]: increment(montoNum),
          updated_at: new Date()
        });
      }

      if (esBs) {
        await registrarSpreadBs({
          montoBs: montoNum,
          tasaUsada,
          tasaGlobal: tasaCambio,
          direccion: 'entrada',
          concepto: `Spread aporte socio (${modalAporte.socio}): ${modalAporte.concepto}`,
          origen: 'panel_aporte',
          referenciaId: aporteRef.id,
        });
      }

      setModalAporte({ open: false, socio: 'ysmael', concepto: '', monto: '', cuenta_destino: 'efectivo', tasa: '', saving: false });
      alert("✅ Aporte de capital registrado correctamente.");
    } catch (err) {
      console.error(err);
      alert("Error: " + err.message);
      setModalAporte(p => ({ ...p, saving: false }));
    }
  };

  // 3. Transferencia Interna
  const handleGuardarTransfer = async (e) => {
    e.preventDefault();
    if (!modalTransfer.monto_origen) return alert("Ingresa el monto que sale.");
    if (modalTransfer.cuenta_origen === modalTransfer.cuenta_destino) {
      return alert("La cuenta origen y destino deben ser distintas.");
    }
    const montoSale = parseDecimalInput(modalTransfer.monto_origen);
    const monedaOrigen = monedaTransOrigen;
    const monedaDestino = monedaTransDestino;
    const cambioDivisa = monedaOrigen !== monedaDestino;
    const montoLlega = (() => {
      const destinoManual = parseDecimalInput(modalTransfer.monto_destino);
      if (destinoManual && destinoManual > 0) return destinoManual;
      if (cambioDivisa) {
        return calcularDestino({
          montoOrigen: montoSale,
          tasa: parseTasaInput(modalTransfer.tasa_cambio) || tasaCambio,
          monedaOrigen,
          monedaDestino
        });
      }
      return montoSale;
    })();

    if (isNaN(montoSale) || montoSale <= 0 || isNaN(montoLlega) || montoLlega <= 0) {
      return alert("Montos inválidos.");
    }

    const tasaReal = cambioDivisa ? (parseTasaInput(modalTransfer.tasa_cambio) || tasaCambio) : null;
    const tasaReferencia = tasaCambio;
    const diferencialUsd = calcularDiferencial({
      montoOrigen: montoSale,
      montoDestino: montoLlega,
      monedaOrigen,
      monedaDestino,
      tasaReferencia
    });

    setModalTransfer(p => ({ ...p, saving: true }));
    try {
      // 1. Guardar registro en transferencias_internas
      await addDoc(collection(db, 'transferencias_internas'), {
        cuenta_origen: modalTransfer.cuenta_origen,
        cuenta_destino: modalTransfer.cuenta_destino,
        monto_origen: montoSale,
        monto_destino: montoLlega,
        tasa_cambio: tasaReal,
        tasa_referencia: tasaReferencia,
        moneda_origen: monedaOrigen,
        moneda_destino: monedaDestino,
        diferencial_usd: diferencialUsd,
        concepto: modalTransfer.concepto || 'Transferencia entre cuentas propias',
        fecha: serverTimestamp()
      });

      // 2. Actualizar atómicamente la caja
      await updateDoc(doc(db, 'caja', 'saldos'), {
        [modalTransfer.cuenta_origen]: increment(-montoSale),
        [modalTransfer.cuenta_destino]: increment(montoLlega),
        updated_at: new Date()
      });

      setModalTransfer({
        open: false, cuenta_origen: 'binance', cuenta_destino: 'efectivo',
        monto_origen: '', monto_destino: '', tasa_cambio: '', concepto: '', saving: false
      });
      alert("✅ Transferencia interna realizada con éxito.");
    } catch (err) {
      console.error(err);
      alert("Error: " + err.message);
      setModalTransfer(p => ({ ...p, saving: false }));
    }
  };

  // 4. Abrir Gestión de Cuenta Unificada (Engranaje)
  const openGestionCuenta = (c, saldo) => {
    const esDinamica = c.key.startsWith('dinamica_');
    const tieneComision = Boolean(c.comision_activa);
    const comisionPct = c.comision_pct !== undefined ? c.comision_pct : 0;
    setModalGestionCuenta({
      open: true,
      cuentaKey: c.key,
      cuentaLabel: c.label,
      moneda: c.moneda,
      saldo: saldo,
      esDinamica,
      vistaActiva: 'menu',
      nuevoNombre: c.label,
      nuevoSaldo: saldo.toString(),
      tieneComision,
      comisionPct: comisionPct ? comisionPct.toString() : '',
      ajustador: 'Ysmael',
      motivo: '',
      saving: false
    });
  };

  // 4a. Renombrar Cuenta
  const handleGestionRenombrar = async (e) => {
    e.preventDefault();
    const { cuentaKey, nuevoNombre, esDinamica } = modalGestionCuenta;
    if (!nuevoNombre.trim()) return alert("Ingresa un nombre válido.");
    setModalGestionCuenta(p => ({ ...p, saving: true }));
    try {
      const trimmed = nuevoNombre.trim();
      if (esDinamica) {
        const nuevasDinamicas = cuentasDinamicas.map(c => c.key === cuentaKey ? { ...c, label: trimmed } : c);
        await updateDoc(doc(db, 'caja', 'saldos'), {
          _cuentas_dinamicas: nuevasDinamicas,
          updated_at: new Date()
        });
      } else {
        const custom = caja._nombres_personalizados || {};
        await updateDoc(doc(db, 'caja', 'saldos'), {
          _nombres_personalizados: { ...custom, [cuentaKey]: trimmed },
          updated_at: new Date()
        });
      }
      setModalGestionCuenta(p => ({ ...p, open: false, saving: false }));
      alert("✅ Nombre de la cuenta actualizado.");
    } catch (err) {
      console.error(err);
      alert("Error al renombrar cuenta: " + err.message);
      setModalGestionCuenta(p => ({ ...p, saving: false }));
    }
  };

  // 4b. Ajuste Manual Auditado (unificado 50/50 en USD)
  const handleGestionAjuste = async (e) => {
    e.preventDefault();
    const { cuentaKey, cuentaLabel, moneda, saldo: saldoActual, nuevoSaldo, ajustador, motivo } = modalGestionCuenta;
    if (!motivo.trim()) return alert("El motivo del ajuste es obligatorio.");
    const nuevoNum = parseDecimalInput(nuevoSaldo);
    const esBs = moneda === 'BS';
    if (esBs && !(tasaCambio > 0)) {
      return alert("No hay una tasa de cambio válida para convertir este ajuste en Bs a USD.");
    }

    setModalGestionCuenta(p => ({ ...p, saving: true }));
    const diferencia = nuevoNum - saldoActual;
    const diferenciaUsd = esBs ? diferencia / tasaCambio : diferencia;

    try {
      await updateDoc(doc(db, 'caja', 'saldos'), {
        [cuentaKey]: nuevoNum,
        updated_at: new Date()
      });
      await addDoc(collection(db, 'auditoria_caja'), {
        cuenta_key: cuentaKey,
        cuenta_label: cuentaLabel,
        moneda: esBs ? 'BS' : 'USD',
        tasa_cambio: esBs ? tasaCambio : 1,
        saldo_anterior: saldoActual,
        saldo_nuevo: nuevoNum,
        diferencia,
        diferencia_usd: diferenciaUsd,
        imputar_patrimonio: true,
        ajustador: ajustador || 'Ysmael',
        motivo: motivo.trim(),
        fecha: serverTimestamp()
      });
      setModalGestionCuenta(p => ({ ...p, open: false, saving: false }));
      alert("✅ Ajuste registrado en auditoría e imputado 50/50 al patrimonio.");
    } catch (err) {
      console.error(err);
      alert("Error: " + err.message);
      setModalGestionCuenta(p => ({ ...p, saving: false }));
    }
  };

  // 4c. Configurar Comisión Bancaria
  const handleGestionComision = async (e) => {
    e.preventDefault();
    const { cuentaKey, cuentaLabel, tieneComision, comisionPct, esDinamica } = modalGestionCuenta;
    const pctNum = tieneComision ? parseDecimalInput(comisionPct) : 0;
    if (tieneComision && pctNum <= 0) {
      return alert("Ingresa un porcentaje de comisión válido mayor a 0%.");
    }

    setModalGestionCuenta(p => ({ ...p, saving: true }));
    try {
      const payload = {
        [`_comisiones_cuentas.${cuentaKey}`]: {
          tiene_comision: Boolean(tieneComision),
          porcentaje: pctNum
        },
        updated_at: new Date()
      };

      if (esDinamica) {
        payload._cuentas_dinamicas = cuentasDinamicas.map(c =>
          c.key === cuentaKey ? { ...c, comision_activa: Boolean(tieneComision), comision_pct: pctNum } : c
        );
      }

      await updateDoc(doc(db, 'caja', 'saldos'), payload);
      setModalGestionCuenta(p => ({ ...p, open: false, saving: false }));
      alert(`✅ Comisión de "${cuentaLabel}" guardada exitosamente.`);
    } catch (err) {
      console.error(err);
      alert("Error al guardar comisión: " + err.message);
      setModalGestionCuenta(p => ({ ...p, saving: false }));
    }
  };

  // 4d. Eliminar Cuenta Personalizada (bloqueado si el saldo !== 0)
  const handleGestionEliminar = async () => {
    const { cuentaKey, cuentaLabel, esDinamica, saldo } = modalGestionCuenta;
    if (!esDinamica) {
      return alert("Esta es una cuenta base del sistema y no puede eliminarse para proteger la integridad contable.");
    }
    if (Math.abs(Number(saldo) || 0) > 0.001) {
      return alert("No puedes eliminar una cuenta con saldo distinto de 0.00. Transfiere o ajusta el saldo a 0 primero.");
    }
    setModalGestionCuenta(p => ({ ...p, saving: true }));
    try {
      const nuevasDinamicas = cuentasDinamicas.filter(c => c.key !== cuentaKey);
      await updateDoc(doc(db, 'caja', 'saldos'), {
        _cuentas_dinamicas: nuevasDinamicas,
        updated_at: new Date()
      });
      setModalGestionCuenta(p => ({ ...p, open: false, saving: false }));
      alert(`✅ Cuenta "${cuentaLabel}" eliminada correctamente.`);
    } catch (err) {
      console.error(err);
      alert("Error al eliminar cuenta: " + err.message);
      setModalGestionCuenta(p => ({ ...p, saving: false }));
    }
  };

  // 5. Crear Nueva Cuenta / Banco (siempre nace en 0.00 para mantener cuadre contable)
  const handleCrearCuenta = async (e) => {
    e.preventDefault();
    const { nombre, moneda, tieneComision, comisionPct } = modalNuevaCuenta;
    if (!nombre.trim()) return alert("Ingresa un nombre para la cuenta.");
    const safeKey = 'dinamica_' + nombre.trim().toLowerCase().replace(/[^a-z0-9]/g, '_') + '_' + Date.now().toString().slice(-4);
    const pctNum = tieneComision ? parseDecimalInput(comisionPct) : 0;
    const nueva = { 
      key: safeKey, 
      label: nombre.trim(), 
      moneda: moneda || 'USD',
      comision_activa: Boolean(tieneComision),
      comision_pct: pctNum
    };

    setModalNuevaCuenta(p => ({ ...p, saving: true }));
    try {
      const nuevasDinamicas = [...cuentasDinamicas, nueva];
      await updateDoc(doc(db, 'caja', 'saldos'), {
        [safeKey]: 0,
        _cuentas_dinamicas: nuevasDinamicas,
        [`_comisiones_cuentas.${safeKey}`]: {
          tiene_comision: Boolean(tieneComision),
          porcentaje: pctNum
        },
        updated_at: new Date()
      });
      setModalNuevaCuenta({ open: false, nombre: '', moneda: 'USD', saldoInicial: '', tieneComision: false, comisionPct: '', saving: false });
      alert("✅ Nueva cuenta creada con saldo inicial 0.00.");
    } catch (err) {
      console.error(err);
      alert("Error: " + err.message);
      setModalNuevaCuenta(p => ({ ...p, saving: false }));
    }
  };

  // 6. Cambiar Tasa de Cambio Global (transaccional con revaluación automática de Bs)
  const handleGuardarTasa = async (e) => {
    e.preventDefault();
    const tasaNum = parseTasaInput(modalTasa.nuevaTasa);
    if (isNaN(tasaNum) || tasaNum <= 0) return alert("Ingresa una tasa de cambio válida (ej: 1006,03).");
    if (tasaNum < 10) {
      return alert("La tasa debe ser mayor a 10 Bs por dólar (ej: 1006,03). Con una tasa menor, los saldos en bolívares se contabilizarían mal.");
    }

    setModalTasa(p => ({ ...p, saving: true }));
    try {
      await actualizarTasaConRevaluacion({
        nuevaTasa: tasaNum,
        origen: 'panel_principal',
        nota: 'Revaluación automática Bs desde Panel Principal',
      });
      setModalTasa({ open: false, nuevaTasa: '', saving: false });
      alert("✅ Tasa de cambio global actualizada.");
    } catch (err) {
      console.error(err);
      alert("Error: " + err.message);
      setModalTasa(p => ({ ...p, saving: false }));
    }
  };

  if (loadingCorte) {
    return (
      <div className="p-12 text-center text-slate-500 flex items-center justify-center gap-2">
        <RefreshCw className="w-5 h-5 animate-spin" /> Cargando panel de finanzas...
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">

      {/* BANNER SI NO HAY CORTE CONTABLE DEFINIDO */}
      {!tieneCorte && (
        <div className="bg-gradient-to-r from-amber-500 to-amber-600 rounded-2xl p-6 text-white shadow-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-white/20 flex items-center justify-center flex-shrink-0">
              <AlertTriangle className="w-7 h-7 text-white" />
            </div>
            <div>
              <h3 className="text-lg font-black">Punto Cero no configurado</h3>
              <p className="text-sm text-amber-100 mt-0.5">
                Para que el capital de socios y las utilidades calculen sin errores de arrastre, establece el corte contable inicial.
              </p>
            </div>
          </div>
          <button
            onClick={() => onNavigateTab ? onNavigateTab('reportes') : null}
            className="bg-white text-amber-800 font-bold px-5 py-2.5 rounded-xl text-sm hover:bg-amber-50 transition-colors flex-shrink-0 shadow"
          >
            Configurar Punto Cero →
          </button>
        </div>
      )}

      {/* BANNER DE TASA DE CAMBIO INVÁLIDA */}
      {hayCuentasBs && !tasaEsValida && (
        <div className="bg-red-50 border-2 border-red-300 rounded-2xl p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-red-100 flex items-center justify-center text-red-600 flex-shrink-0">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-lg font-black text-red-800">Tasa de cambio no válida</h3>
              <p className="text-sm text-red-700 mt-0.5">
                {tasaAdvertencia || 'No se pudo obtener una tasa de cambio confiable.'} Los saldos en bolívares no se están convirtiendo a dólares correctamente, por lo que el Capital Total no es confiable.
              </p>
            </div>
          </div>
          <button
            onClick={() => setModalTasa({ open: true, nuevaTasa: tasaCambio.toString(), saving: false })}
            className="bg-red-600 text-white font-bold px-5 py-2.5 rounded-xl text-sm hover:bg-red-700 transition-colors flex-shrink-0 shadow"
          >
            Corregir tasa →
          </button>
        </div>
      )}

      {/* TARJETAS PRINCIPALES DE CAPITAL */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* ACTIVOS DEL NEGOCIO + CONCILIACIÓN */}
        <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 rounded-2xl p-6 text-white shadow-xl relative overflow-hidden flex flex-col justify-between">
          <div className="absolute top-0 right-0 p-4 opacity-10">
            <TrendingUp className="w-24 h-24" />
          </div>
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-slate-400 text-xs font-bold uppercase tracking-wider">Activos del Negocio</p>
              {tieneCorte && (
                <span className="bg-emerald-500/20 text-emerald-300 text-[11px] px-2 py-0.5 rounded-full font-semibold border border-emerald-500/30 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" /> {usaCierreBase ? `Cierre ${ultimoCierre.periodo}` : 'Punto Cero'}
                </span>
              )}
            </div>
            <h2 className="text-3xl font-black mt-2">{fmt(conciliacion.totalActivos)}</h2>
            <p className="text-slate-400 text-xs mt-1">Caja disponible + Inventario activo</p>
          </div>

          <div className="space-y-2.5 mt-5 pt-4 border-t border-slate-700/60 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div className="bg-white/5 p-2.5 rounded-xl">
                <span className="text-slate-400 block">Caja Real</span>
                <span className="text-white font-bold text-sm">{fmt(totalCajaGlobal)}</span>
              </div>
              <div className="bg-white/5 p-2.5 rounded-xl">
                <span className="text-slate-400 block">Costo Inventario</span>
                <span className="text-white font-bold text-sm">{fmt(totalInventarioActivo)}</span>
              </div>
            </div>

            <div className="bg-white/5 px-3 py-2 rounded-xl flex items-center justify-between">
              <span className="text-slate-300">Capital Total Socios</span>
              <span className="font-bold text-white">{fmt(capitalTotalSocios)}</span>
            </div>

            <div className={`px-3 py-2 rounded-xl flex items-center justify-between border ${
              conciliacion.cuadrado
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                : 'bg-amber-500/15 border-amber-500/40 text-amber-200'
            }`}>
              <span className="flex items-center gap-1.5 font-semibold">
                {conciliacion.cuadrado ? (
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                )}
                Diferencia por conciliar
              </span>
              <span className="font-black">
                {conciliacion.cuadrado
                  ? '$0.00'
                  : `${conciliacion.diferencia > 0 ? '+' : '-'}${fmt(Math.abs(conciliacion.diferencia))}`}
              </span>
            </div>
          </div>
        </div>

        {/* CAPITAL YSMAEL */}
        <div className="bg-white dark:bg-slate-900/90 rounded-2xl border-2 border-brand-100 dark:border-slate-800 p-6 shadow-sm flex flex-col justify-between hover:border-brand-300 dark:hover:border-slate-700 transition-all">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-brand-500"></span> Ysmael
              </h3>
              <span className="text-xs font-bold text-brand-600 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/60 px-2.5 py-1 rounded-lg">50% Utilidades</span>
            </div>

            <div className="mt-4">
              <p className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Capital Neto Actual</p>
              <h2 className={`text-3xl font-black mt-1 ${capitalActualYsmael < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-slate-100'}`}>
                {fmt(capitalActualYsmael)}
              </h2>
            </div>
          </div>

          <div className="space-y-1.5 mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>{usaCierreBase ? `Capital cerrado (${ultimoCierre.mes_label || ultimoCierre.periodo})` : 'Capital inicial de corte'}</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">{fmt(capitalBaseYsmael)}</span>
            </div>
            {Math.abs(conciliacionPatrimonioYsmael) >= 0.005 && (
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>± Conciliación apertura</span>
                <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                  {conciliacionPatrimonioYsmael >= 0 ? '+' : '-'}{fmt(Math.abs(conciliacionPatrimonioYsmael))}
                </span>
              </div>
            )}
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>+ 50% Ganancia ventas</span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">+{fmt(mitadGananciaVentas)}</span>
            </div>
            {Math.abs(mitadReembolsos) >= 0.005 && (
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>+ 50% Reembolsos</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">+{fmt(mitadReembolsos)}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>− 50% Gastos operativos</span>
              <span className="font-semibold text-red-600 dark:text-red-400">-{fmt(mitadGastosOp)}</span>
            </div>
            {(Math.abs(mitadDiferencial) >= 0.005 || Math.abs(mitadRevaluacion) >= 0.005) && (
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>± 50% Cambio / Reval. Bs</span>
                <span className={`font-semibold ${(mitadDiferencial + mitadRevaluacion) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                  {(mitadDiferencial + mitadRevaluacion) >= 0 ? '+' : '-'}{fmt(Math.abs(mitadDiferencial + mitadRevaluacion))}
                </span>
              </div>
            )}
            {Math.abs(mitadAjustesCaja) >= 0.005 && (
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>± 50% Ajustes manuales</span>
                <span className={`font-semibold ${mitadAjustesCaja >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                  {mitadAjustesCaja >= 0 ? '+' : '-'}{fmt(Math.abs(mitadAjustesCaja))}
                </span>
              </div>
            )}
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>(+) Aportes de capital</span>
              <span className="font-semibold text-blue-600 dark:text-blue-400">+{fmt(aportesYsmael)}</span>
            </div>
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>− Retiros propios</span>
              <span className="font-semibold text-red-600 dark:text-red-400">-{fmt(retirosYsmael)}</span>
            </div>
          </div>
        </div>

        {/* CAPITAL VÍCTOR */}
        <div className="bg-white dark:bg-slate-900/90 rounded-2xl border-2 border-brand-100 dark:border-slate-800 p-6 shadow-sm flex flex-col justify-between hover:border-brand-300 dark:hover:border-slate-700 transition-all">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-purple-500"></span> Víctor
              </h3>
              <span className="text-xs font-bold text-purple-600 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/60 px-2.5 py-1 rounded-lg">50% Utilidades</span>
            </div>

            <div className="mt-4">
              <p className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Capital Neto Actual</p>
              <h2 className={`text-3xl font-black mt-1 ${capitalActualVictor < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-slate-100'}`}>
                {fmt(capitalActualVictor)}
              </h2>
            </div>
          </div>

          <div className="space-y-1.5 mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>{usaCierreBase ? `Capital cerrado (${ultimoCierre.mes_label || ultimoCierre.periodo})` : 'Capital inicial de corte'}</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">{fmt(capitalBaseVictor)}</span>
            </div>
            {Math.abs(conciliacionPatrimonioVictor) >= 0.005 && (
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>± Conciliación apertura</span>
                <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                  {conciliacionPatrimonioVictor >= 0 ? '+' : '-'}{fmt(Math.abs(conciliacionPatrimonioVictor))}
                </span>
              </div>
            )}
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>+ 50% Ganancia ventas</span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">+{fmt(mitadGananciaVentas)}</span>
            </div>
            {Math.abs(mitadReembolsos) >= 0.005 && (
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>+ 50% Reembolsos</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">+{fmt(mitadReembolsos)}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>− 50% Gastos operativos</span>
              <span className="font-semibold text-red-600 dark:text-red-400">-{fmt(mitadGastosOp)}</span>
            </div>
            {(Math.abs(mitadDiferencial) >= 0.005 || Math.abs(mitadRevaluacion) >= 0.005) && (
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>± 50% Cambio / Reval. Bs</span>
                <span className={`font-semibold ${(mitadDiferencial + mitadRevaluacion) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                  {(mitadDiferencial + mitadRevaluacion) >= 0 ? '+' : '-'}{fmt(Math.abs(mitadDiferencial + mitadRevaluacion))}
                </span>
              </div>
            )}
            {Math.abs(mitadAjustesCaja) >= 0.005 && (
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>± 50% Ajustes manuales</span>
                <span className={`font-semibold ${mitadAjustesCaja >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                  {mitadAjustesCaja >= 0 ? '+' : '-'}{fmt(Math.abs(mitadAjustesCaja))}
                </span>
              </div>
            )}
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>(+) Aportes de capital</span>
              <span className="font-semibold text-blue-600 dark:text-blue-400">+{fmt(aportesVictor)}</span>
            </div>
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>− Retiros propios</span>
              <span className="font-semibold text-red-600 dark:text-red-400">-{fmt(retirosVictor)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* ACCIONES RÁPIDAS */}
      <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-4 sm:p-5">
        <p className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-3">Acciones Rápidas del Día</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <button
            onClick={() => setModalGasto(p => ({ ...p, open: true, tasa: tasaCambio.toString() }))}
            className="flex items-center justify-center gap-2 p-3.5 rounded-xl bg-orange-50 hover:bg-orange-100 text-orange-800 font-bold text-xs border border-orange-200/80 transition-colors"
          >
            <TrendingDown className="w-4 h-4 text-orange-600 flex-shrink-0" />
            + Gasto Operativo
          </button>

          <button
            onClick={() => setModalVenta(p => ({ ...p, open: true, tasa: tasaCambio.toString() }))}
            className="flex items-center justify-center gap-2 p-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-xs border border-emerald-200/80 transition-colors"
          >
            <TrendingUp className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            + Venta Rápida
          </button>

          <button
            onClick={() => setModalRetiro(p => ({ ...p, open: true, tasa: tasaCambio.toString() }))}
            className="flex items-center justify-center gap-2 p-3.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-800 font-bold text-xs border border-red-200/80 transition-colors"
          >
            <Users className="w-4 h-4 text-red-600 flex-shrink-0" />
            + Retiro de Socio
          </button>

          <button
            onClick={() => setModalAporte(p => ({ ...p, open: true, tasa: tasaCambio.toString() }))}
            className="flex items-center justify-center gap-2 p-3.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 font-bold text-xs border border-blue-200/80 transition-colors"
          >
            <PlusCircle className="w-4 h-4 text-blue-600 flex-shrink-0" />
            + Añadir Capital
          </button>

          <button
            onClick={() => setModalTransfer(p => ({ ...p, open: true, tasa_cambio: tasaCambio.toString() }))}
            className="flex items-center justify-center gap-2 p-3.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold text-xs border border-indigo-200/80 transition-colors"
          >
            <ArrowRightLeft className="w-4 h-4 text-indigo-600 flex-shrink-0" />
            ↔ Transferencia
          </button>
        </div>
      </div>

      {/* SECCIÓN DESPLEGABLE: SALDOS DE CAJA POR CUENTA */}
      <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Wallet className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base">Saldos de Caja por Cuenta</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Tasa de cambio interactiva con badge de fuente activa */}
            <button
              onClick={() => setModalTasa({ open: true, nuevaTasa: tasaCambio.toString(), saving: false })}
              className="flex items-center gap-2 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-all border border-slate-200 hover:border-slate-300 shadow-2xs active:scale-95 cursor-pointer"
              title="Click para ver y cambiar tasas (BCV, Binance, Custom)"
            >
              <Edit3 className="w-3.5 h-3.5 text-brand-600" />
              <span>Tasa: <strong className="text-slate-900 font-black">Bs {tasaCambio.toFixed(2)}</strong>/$</span>
              {tasaEsValida ? (
                <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border shadow-2xs ${tasaBadge.color}`}>
                  {tasaBadge.label}
                </span>
              ) : (
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full border shadow-2xs bg-red-100 text-red-800 border-red-300">
                  Inválida
                </span>
              )}
            </button>

            {tasaAdvertencia && (
              <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                {tasaAdvertencia}
              </span>
            )}

            {/* Botón Añadir Cuenta */}
            <button
              onClick={() => setModalNuevaCuenta({ open: true, nombre: '', moneda: 'USD', saldoInicial: '', saving: false })}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold rounded-lg transition-colors border border-emerald-200"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Añadir Cuenta</span>
            </button>

            <button
              onClick={() => setShowSaldos(!showSaldos)}
              className="text-xs font-bold text-brand-600 hover:text-brand-700 ml-1"
            >
              {showSaldos ? 'Ocultar' : 'Mostrar'}
            </button>
          </div>
        </div>

        {showSaldos && (
          <div className="space-y-4 pt-1">
            {/* BLOQUE CUENTAS EN DÓLARES (USD) */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-emerald-700 flex items-center gap-1.5 uppercase tracking-wider">
                  <DollarSign className="w-3.5 h-3.5" /> Cuentas en Dólares (USD)
                </span>
                <span className="text-xs font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100">
                  Total: {fmt(totalCajaUSD, 'USD')}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {todasUSD.map(c => {
                  const saldo = Number(caja[c.key]) || 0;
                  const esDinamica = c.key.startsWith('dinamica_');
                  return (
                    <div key={c.key} className="p-3.5 rounded-xl bg-emerald-50/20 border border-emerald-100/80 flex items-center justify-between group hover:border-emerald-300 hover:shadow-xs transition-all relative">
                      <div className="min-w-0 pr-2">
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <span className="text-xs font-bold text-slate-700 truncate max-w-[130px]" title={c.label}>
                            {c.label}
                          </span>
                          <span className="text-[10px] bg-emerald-100 text-emerald-800 font-extrabold px-1.5 py-0.2 rounded border border-emerald-200">
                            USD
                          </span>
                        </div>
                        <span className={`text-base font-black ${saldo < 0 ? 'text-red-600' : 'text-slate-900'}`}>
                          {fmt(saldo, 'USD')}
                        </span>
                      </div>
                      <button
                        onClick={() => openGestionCuenta(c, saldo)}
                        title="Opciones de cuenta"
                        className="p-1.5 text-slate-400 hover:text-emerald-700 hover:bg-emerald-100/60 rounded-lg transition-colors"
                      >
                        <Settings className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* BLOQUE CUENTAS EN BOLÍVARES (BS) */}
            <div className="pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-amber-700 flex items-center gap-1.5 uppercase tracking-wider">
                  <Landmark className="w-3.5 h-3.5" /> Cuentas en Bolívares (BS)
                </span>
                <span className="text-xs font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                  Total: {fmt(todasBS.reduce((acc, c) => acc + (Number(caja[c.key]) || 0), 0), 'BS')} (≈ {fmt(totalCajaBSenUSD, 'USD')})
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {todasBS.map(c => {
                  const saldo = Number(caja[c.key]) || 0;
                  const saldoUSD = tasaCambio > 0 ? saldo / tasaCambio : 0;
                  const esDinamica = c.key.startsWith('dinamica_');
                  return (
                    <div key={c.key} className="p-3.5 rounded-xl bg-amber-50/20 border border-amber-100/80 flex items-center justify-between group hover:border-amber-300 hover:shadow-xs transition-all relative">
                      <div className="min-w-0 pr-2">
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <span className="text-xs font-bold text-slate-700 truncate max-w-[130px]" title={c.label}>
                            {c.label}
                          </span>
                          <span className="text-[10px] bg-amber-100 text-amber-800 font-extrabold px-1.5 py-0.2 rounded border border-amber-200">
                            BS
                          </span>
                        </div>
                        <span className={`text-base font-black ${saldo < 0 ? 'text-red-600' : 'text-slate-900'}`}>
                          {fmt(saldo, 'BS')}
                        </span>
                        {tasaCambio > 0 && (
                          <span className="text-[11px] text-amber-600 block font-semibold">≈ {fmt(saldoUSD, 'USD')}</span>
                        )}
                      </div>
                      <button
                        onClick={() => openGestionCuenta(c, saldo)}
                        title="Opciones de cuenta"
                        className="p-1.5 text-slate-400 hover:text-amber-800 hover:bg-amber-100/60 rounded-lg transition-colors"
                      >
                        <Settings className="w-4 h-4" />
                      </button>

                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ÚLTIMOS MOVIMIENTOS POST-CORTE */}
      <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-slate-400" />
            <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base">Últimos Movimientos</h3>
          </div>
          <button
            onClick={() => onNavigateTab ? onNavigateTab('movimientos') : null}
            className="text-xs font-bold text-brand-600 dark:text-brand-400 hover:text-brand-700"
          >
            Ver todos los movimientos →
          </button>
        </div>

        {todosMovimientos.length === 0 ? (
          <div className="p-10 text-center text-slate-400 dark:text-slate-500 text-sm">
            No hay movimientos registrados desde el último corte contable.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {todosMovimientos.map((m, idx) => {
              const fechaStr = m.fecha?.toDate
                ? m.fecha.toDate().toLocaleDateString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
                : 'Reciente';

              if (m.tipo_mov === 'gasto_op') {
                return (
                  <div key={m.id || idx} className="p-4 flex items-center justify-between hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-orange-100 dark:bg-orange-950/50 text-orange-600 dark:text-orange-400 flex items-center justify-center">
                        <TrendingDown className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{m.concepto}</p>
                        <p className="text-xs text-slate-400 dark:text-slate-500 capitalize">{m.categoria} • Cuenta: {m.metodo_pago || 'Caja'} • {fechaStr}</p>
                      </div>
                    </div>
                    <span className="text-sm font-black text-orange-600 dark:text-orange-400">-${Number(m.monto).toFixed(2)}</span>
                  </div>
                );
              }

              if (m.tipo_mov === 'retiro') {
                return (
                  <div key={m.id || idx} className="p-4 flex items-center justify-between hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-red-100 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center">
                        <Users className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                          Retiro de <span className="capitalize font-black text-slate-900 dark:text-slate-100">{m.socio}</span>: {m.concepto}
                        </p>
                        <p className="text-xs text-slate-400 dark:text-slate-500 capitalize">Cuenta salida: {m.metodo_pago || m.cuenta_salida} • {fechaStr}</p>
                      </div>
                    </div>
                    <span className="text-sm font-black text-red-600">
                        {m.moneda_original === 'BS'
                          ? `-Bs ${Number(m.monto_original).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${m.monto ? ` (≈$${Number(m.monto).toFixed(2)})` : ''}`
                          : `-$${Number(m.monto).toFixed(2)}`}
                      </span>
                  </div>
                );
              }

              if (m.tipo_mov === 'aporte_capital') {
                return (
                  <div key={m.id || idx} className="p-4 flex items-center justify-between hover:bg-slate-50/50 transition-colors">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center">
                        <PlusCircle className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-800">
                          Aporte Capital (<span className="capitalize font-black text-slate-900">{m.socio}</span>): {m.concepto}
                        </p>
                        <p className="text-xs text-slate-400 capitalize">Cuenta destino: {m.cuenta_destino || 'Efectivo'} • {fechaStr}</p>
                      </div>
                    </div>
                    <span className="text-sm font-black text-blue-600">
                      {m.moneda_original === 'BS'
                        ? `+Bs ${Number(m.monto_original).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${m.monto ? ` (≈$${Number(m.monto).toFixed(2)})` : ''}`
                        : `+$${Number(m.monto).toFixed(2)}`}
                    </span>
                  </div>
                );
              }

              if (m.tipo_mov === 'transferencia') {
                return (
                  <div key={m.id || idx} className="p-4 flex items-center justify-between hover:bg-slate-50/50 transition-colors">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center">
                        <ArrowRightLeft className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-800">
                          Transferencia: {m.cuenta_origen} → {m.cuenta_destino}
                        </p>
                        <p className="text-xs text-slate-400">{m.concepto || 'Movimiento entre cuentas'} • {fechaStr}</p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className="text-xs font-bold bg-blue-50 text-blue-700 px-2.5 py-1 rounded-lg">
                        {fmtMontoMoneda(m.moneda_origen || monedaDeCuenta(m.cuenta_origen), m.monto_origen)} → {fmtMontoMoneda(m.moneda_destino || monedaDeCuenta(m.cuenta_destino), m.monto_destino)}
                      </span>
                      {Number(m.diferencial_usd) !== 0 && (
                        <span className={`text-[10px] font-black ${Number(m.diferencial_usd) > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                          {Number(m.diferencial_usd) > 0 ? 'Ganancia' : 'Pérdida'} cambiaria: {fmt(Math.abs(Number(m.diferencial_usd)))}
                        </span>
                      )}
                    </div>
                  </div>
                );
              }

              if (m.tipo_mov === 'venta') {
                return (
                  <div key={m.id || idx} className="p-4 flex items-center justify-between hover:bg-slate-50/50 transition-colors">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center">
                        <TrendingUp className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-800">{m.concepto || 'Venta de equipo'}</p>
                        <p className="text-xs text-slate-400">
                          {m.moneda_original === 'BS'
                            ? `Bs ${Number(m.monto_original).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (≈$${Number(m.monto).toFixed(2)})`
                            : `Ingreso: $${Number(m.monto).toFixed(2)}`}
                          {m.metodo_pago ? ` • Cuenta: ${m.metodo_pago}` : ''} • {fechaStr}
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-black text-emerald-600">
                      {m.ganancia != null ? `+$${Number(m.ganancia).toFixed(2)} ganancia` : `+$${Number(m.monto).toFixed(2)}`}
                    </span>
                  </div>
                );
              }

              return null;
            })}
          </div>
        )}
      </div>

      {/* MODAL RÁPIDO: GASTO OPERATIVO */}
      {modalGasto.open && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <TrendingDown className="w-5 h-5 text-orange-600" />
              Registrar Gasto Operativo
            </h3>
            <form onSubmit={handleGuardarGasto} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Categoría</label>
                <select
                  value={modalGasto.categoria}
                  onChange={e => setModalGasto(p => ({ ...p, categoria: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                >
                  <option value="publicidad">Publicidad (Ads)</option>
                  <option value="gasolina">Gasolina / Transporte</option>
                  <option value="envio">Envíos y Deliverys</option>
                  <option value="software">Software / Hosting</option>
                  <option value="otros">Otros</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Concepto</label>
                <input
                  type="text"
                  placeholder="Ej: Meta Ads, Pago dominio..."
                  value={modalGasto.concepto}
                  onChange={e => setModalGasto(p => ({ ...p, concepto: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Monto ({esGastoBs ? 'Bs' : 'USD'})</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 text-xs font-bold">{esGastoBs ? 'Bs' : '$'}</span>
                  <input
                    type="number" step="0.01" min="0.01"
                    placeholder="0.00"
                    value={modalGasto.monto}
                    onChange={e => setModalGasto(p => ({ ...p, monto: e.target.value }))}
                    className="w-full pl-9 border border-slate-300 rounded-lg px-3 py-2 text-sm font-bold"
                    required
                  />
                </div>
              </div>

              {esGastoBs && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Tasa de cambio (Bs/$)</label>
                  <div className="flex gap-2">
                    <input
                      type="text" inputMode="decimal"
                      placeholder={formatearDecimalInput(tasaCambio)}
                      value={modalGasto.tasa}
                      onChange={e => setModalGasto(p => ({ ...p, tasa: e.target.value }))}
                      className="w-full min-w-0 flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm font-bold"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setModalGasto(p => ({ ...p, tasa: formatearDecimalInput(tasaCambio) }))}
                      title={`Usar la tasa guardada: Bs ${formatearDecimalInput(tasaCambio)}`}
                      className="shrink-0 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg whitespace-nowrap"
                    >
                      Usar guardada
                    </button>
                  </div>
                  <TasasChipsSelector
                    valorActual={modalGasto.tasa}
                    onSeleccionar={(t) => setModalGasto(p => ({ ...p, tasa: formatearDecimalInput(t) }))}
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Descontar de la cuenta</label>
                <select
                  value={modalGasto.metodo_pago}
                  onChange={e => setModalGasto(p => ({ ...p, metodo_pago: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold"
                >
                  <optgroup label="💵 Cuentas en Dólares (USD)">
                    {todasUSD.map(c => (
                      <option key={c.key} value={c.key}>{c.label}</option>
                    ))}
                  </optgroup>
                  <optgroup label="🇻🇪 Cuentas en Bolívares (BS)">
                    {todasBS.map(c => (
                      <option key={c.key} value={c.key}>{c.label}</option>
                    ))}
                  </optgroup>
                  <option value="">No descontar (manual)</option>
                </select>
              </div>

              <div className="flex gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalGasto(p => ({ ...p, open: false }))}
                  className="flex-1 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={modalGasto.saving}
                  className="flex-1 px-4 py-2.5 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-xl text-sm disabled:opacity-50"
                >
                  {modalGasto.saving ? 'Guardando...' : 'Registrar Gasto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL RÁPIDO: VENTA RÁPIDA */}
      {modalVenta.open && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-emerald-600" />
              Añadir Venta Rápida
            </h3>
            <p className="text-xs text-slate-500">
              Para servicios técnicos o ventas de componentes sin estructura de costo.
            </p>
            <form onSubmit={handleGuardarVenta} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Concepto</label>
                <input
                  type="text"
                  placeholder="Ej: Venta RAM 16GB, Servicio técnico..."
                  value={modalVenta.concepto}
                  onChange={e => setModalVenta(p => ({ ...p, concepto: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Cuenta donde entra el dinero</label>
                <select
                  value={modalVenta.metodo_pago}
                  onChange={e => setModalVenta(p => ({ ...p, metodo_pago: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold"
                >
                  <optgroup label="💵 Cuentas en Dólares (USD)">
                    {todasUSD.map(c => (
                      <option key={c.key} value={c.key}>{c.label}</option>
                    ))}
                  </optgroup>
                  <optgroup label="🇻🇪 Cuentas en Bolívares (BS)">
                    {todasBS.map(c => (
                      <option key={c.key} value={c.key}>{c.label}</option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Monto ({esVentaBs ? 'Bs' : 'USD'})</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 text-xs font-bold">{esVentaBs ? 'Bs' : '$'}</span>
                  <input
                    type="number" step="0.01" min="0.01"
                    placeholder="0.00"
                    value={modalVenta.monto}
                    onChange={e => setModalVenta(p => ({ ...p, monto: e.target.value }))}
                    className="w-full pl-9 border border-slate-300 rounded-lg px-3 py-2 text-sm font-bold"
                    required
                  />
                </div>
              </div>

              {esVentaBs && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Tasa de cambio (Bs/$)</label>
                  <div className="flex gap-2">
                    <input
                      type="text" inputMode="decimal"
                      placeholder={formatearDecimalInput(tasaCambio)}
                      value={modalVenta.tasa}
                      onChange={e => setModalVenta(p => ({ ...p, tasa: e.target.value }))}
                      className="w-full min-w-0 flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm font-bold"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setModalVenta(p => ({ ...p, tasa: formatearDecimalInput(tasaCambio) }))}
                      title={`Usar la tasa guardada: Bs ${formatearDecimalInput(tasaCambio)}`}
                      className="shrink-0 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg whitespace-nowrap"
                    >
                      Usar guardada
                    </button>
                  </div>
                  <TasasChipsSelector
                    valorActual={modalVenta.tasa}
                    onSeleccionar={(t) => setModalVenta(p => ({ ...p, tasa: formatearDecimalInput(t) }))}
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Costo del servicio/producto (USD) <span className="text-slate-400">(opcional, 0 = margen completo)</span></label>
                <input
                  type="number" step="0.01" min="0"
                  placeholder="0.00"
                  value={modalVenta.costo}
                  onChange={e => setModalVenta(p => ({ ...p, costo: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-bold"
                />
              </div>

              {Number(modalVenta.costo) > 0 && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-2.5 text-xs">
                  <p className="font-bold text-amber-900">¿De dónde sale este costo de ${Number(modalVenta.costo).toFixed(2)}?</p>
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="costo_origen"
                      checked={modalVenta.costo_origen === 'cuenta'}
                      onChange={() => setModalVenta(p => ({ ...p, costo_origen: 'cuenta' }))}
                      className="mt-0.5"
                    />
                    <span className="text-slate-700">
                      <strong>Descontar ahora de una cuenta de caja</strong> (reduce la cuenta elegida y calcula ganancia neta).
                    </span>
                  </label>
                  {modalVenta.costo_origen === 'cuenta' && (
                    <select
                      value={modalVenta.cuenta_costo}
                      onChange={e => setModalVenta(p => ({ ...p, cuenta_costo: e.target.value }))}
                      className="w-full border border-amber-300 rounded-lg px-2.5 py-1.5 text-xs font-bold bg-white"
                      required
                    >
                      {todasCuentas.map(c => (
                        <option key={c.key} value={c.key}>{c.label} ({c.moneda})</option>
                      ))}
                    </select>
                  )}
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="costo_origen"
                      checked={modalVenta.costo_origen === 'ya_registrado'}
                      onChange={() => setModalVenta(p => ({ ...p, costo_origen: 'ya_registrado' }))}
                      className="mt-0.5"
                    />
                    <span className="text-slate-700">
                      <strong>Ya fue registrado previamente como gasto/compra</strong> (no descuenta caja otra vez; suma 100% del cobro al patrimonio).
                    </span>
                  </label>
                </div>
              )}

              <div className="flex gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalVenta(p => ({ ...p, open: false }))}
                  className="flex-1 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={modalVenta.saving}
                  className="flex-1 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-sm disabled:opacity-50"
                >
                  {modalVenta.saving ? 'Guardando...' : 'Registrar Venta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL RÁPIDO: RETIRO SOCIO */}
      {modalRetiro.open && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-5 h-5 text-red-600" />
              Registrar Retiro de Socio
            </h3>
            <form onSubmit={handleGuardarRetiro} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Socio</label>
                <div className="flex gap-2">
                  {['ysmael', 'victor'].map(s => (
                    <label key={s} className={`flex-1 py-2 text-center rounded-xl border-2 cursor-pointer font-bold capitalize text-sm ${
                      modalRetiro.socio === s ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-500'
                    }`}>
                      <input
                        type="radio"
                        value={s}
                        checked={modalRetiro.socio === s}
                        onChange={() => setModalRetiro(p => ({ ...p, socio: s }))}
                        className="hidden"
                      />
                      {s}
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Concepto</label>
                <input
                  type="text"
                  placeholder="Ej: Adelanto quincena, pago personal..."
                  value={modalRetiro.concepto}
                  onChange={e => setModalRetiro(p => ({ ...p, concepto: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Monto ({esRetiroBs ? 'Bs' : 'USD'})</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 text-xs font-bold">{esRetiroBs ? 'Bs' : '$'}</span>
                  <input
                    type="number" step="0.01" min="0.01"
                    placeholder="0.00"
                    value={modalRetiro.monto}
                    onChange={e => setModalRetiro(p => ({ ...p, monto: e.target.value }))}
                    className="w-full pl-9 border border-slate-300 rounded-lg px-3 py-2 text-sm font-bold"
                    required
                  />
                </div>
              </div>

              {esRetiroBs && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Tasa de cambio (Bs/$)</label>
                  <div className="flex gap-2">
                    <input
                      type="text" inputMode="decimal"
                      placeholder={formatearDecimalInput(tasaCambio)}
                      value={modalRetiro.tasa}
                      onChange={e => setModalRetiro(p => ({ ...p, tasa: e.target.value }))}
                      className="w-full min-w-0 flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm font-bold"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setModalRetiro(p => ({ ...p, tasa: formatearDecimalInput(tasaCambio) }))}
                      title={`Usar la tasa guardada: Bs ${formatearDecimalInput(tasaCambio)}`}
                      className="shrink-0 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg whitespace-nowrap"
                    >
                      Usar guardada
                    </button>
                  </div>
                  <TasasChipsSelector
                    valorActual={modalRetiro.tasa}
                    onSeleccionar={(t) => setModalRetiro(p => ({ ...p, tasa: formatearDecimalInput(t) }))}
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Cuenta de salida</label>
                <select
                  value={modalRetiro.cuenta_salida}
                  onChange={e => setModalRetiro(p => ({ ...p, cuenta_salida: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold"
                >
                  <optgroup label="💵 Cuentas en Dólares (USD)">
                    {todasUSD.map(c => (
                      <option key={c.key} value={c.key}>{c.label}</option>
                    ))}
                  </optgroup>
                  <optgroup label="🇻🇪 Cuentas en Bolívares (BS)">
                    {todasBS.map(c => (
                      <option key={c.key} value={c.key}>{c.label}</option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div className="flex gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalRetiro(p => ({ ...p, open: false }))}
                  className="flex-1 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={modalRetiro.saving}
                  className="flex-1 px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-sm disabled:opacity-50"
                >
                  {modalRetiro.saving ? 'Guardando...' : 'Registrar Retiro'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL RÁPIDO: APORTE / INYECCIÓN DE CAPITAL DE SOCIO */}
      {modalAporte.open && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <PlusCircle className="w-5 h-5 text-blue-600" />
              Añadir Capital a Socio
            </h3>
            <p className="text-xs text-slate-500">
              Registra fondos personales ingresados a la empresa por un socio. Aumenta la caja y el capital neto del socio sin afectar las utilidades.
            </p>
            <form onSubmit={handleGuardarAporte} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Socio que aporta</label>
                <div className="flex gap-2">
                  {['ysmael', 'victor'].map(s => (
                    <label key={s} className={`flex-1 py-2 text-center rounded-xl border-2 cursor-pointer font-bold capitalize text-sm ${
                      modalAporte.socio === s ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-500'
                    }`}>
                      <input
                        type="radio"
                        value={s}
                        checked={modalAporte.socio === s}
                        onChange={() => setModalAporte(p => ({ ...p, socio: s }))}
                        className="hidden"
                      />
                      {s}
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Concepto / Observación</label>
                <input
                  type="text"
                  placeholder="Ej: Inyección de capital externo / Aporte personal..."
                  value={modalAporte.concepto}
                  onChange={e => setModalAporte(p => ({ ...p, concepto: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Monto ({esAporteBs ? 'Bs' : 'USD'})</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 text-xs font-bold">{esAporteBs ? 'Bs' : '$'}</span>
                  <input
                    type="number" step="0.01" min="0.01"
                    placeholder="0.00"
                    value={modalAporte.monto}
                    onChange={e => setModalAporte(p => ({ ...p, monto: e.target.value }))}
                    className="w-full pl-9 border border-slate-300 rounded-lg px-3 py-2 text-sm font-bold"
                    required
                  />
                </div>
              </div>

              {esAporteBs && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Tasa de cambio (Bs/$)</label>
                  <div className="flex gap-2">
                    <input
                      type="text" inputMode="decimal"
                      placeholder={formatearDecimalInput(tasaCambio)}
                      value={modalAporte.tasa}
                      onChange={e => setModalAporte(p => ({ ...p, tasa: e.target.value }))}
                      className="w-full min-w-0 flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm font-bold"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setModalAporte(p => ({ ...p, tasa: formatearDecimalInput(tasaCambio) }))}
                      title={`Usar la tasa guardada: Bs ${formatearDecimalInput(tasaCambio)}`}
                      className="shrink-0 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg whitespace-nowrap"
                    >
                      Usar guardada
                    </button>
                  </div>
                  <TasasChipsSelector
                    valorActual={modalAporte.tasa}
                    onSeleccionar={(t) => setModalAporte(p => ({ ...p, tasa: formatearDecimalInput(t) }))}
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Cuenta donde entra el dinero</label>
                <select
                  value={modalAporte.cuenta_destino}
                  onChange={e => setModalAporte(p => ({ ...p, cuenta_destino: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold"
                >
                  <optgroup label="💵 Cuentas en Dólares (USD)">
                    {todasUSD.map(c => (
                      <option key={c.key} value={c.key}>{c.label}</option>
                    ))}
                  </optgroup>
                  <optgroup label="🇻🇪 Cuentas en Bolívares (BS)">
                    {todasBS.map(c => (
                      <option key={c.key} value={c.key}>{c.label}</option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div className="flex gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalAporte(p => ({ ...p, open: false }))}
                  className="flex-1 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={modalAporte.saving}
                  className="flex-1 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-sm disabled:opacity-50"
                >
                  {modalAporte.saving ? 'Guardando...' : 'Registrar Aporte'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL RÁPIDO: TRANSFERENCIA INTERNA */}
      {modalTransfer.open && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <ArrowRightLeft className="w-5 h-5 text-blue-600" />
              Transferencia / Cambio de Divisa
            </h3>
            <p className="text-xs text-slate-500">
              Movimiento neutro entre cuentas propias. No afecta ventas ni gastos operativos.
            </p>
            <form onSubmit={handleGuardarTransfer} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Cuenta Origen (Sale)</label>
                  <select
                    value={modalTransfer.cuenta_origen}
                    onChange={e => setModalTransfer(p => ({ ...p, cuenta_origen: e.target.value }))}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs font-semibold"
                  >
                    <optgroup label="💵 Cuentas en Dólares (USD)">
                      {todasUSD.map(c => (
                        <option key={c.key} value={c.key}>{c.label}</option>
                      ))}
                    </optgroup>
                    <optgroup label="🇻🇪 Cuentas en Bolívares (BS)">
                      {todasBS.map(c => (
                        <option key={c.key} value={c.key}>{c.label}</option>
                      ))}
                    </optgroup>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Cuenta Destino (Entra)</label>
                  <select
                    value={modalTransfer.cuenta_destino}
                    onChange={e => setModalTransfer(p => ({ ...p, cuenta_destino: e.target.value }))}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs font-semibold"
                  >
                    <optgroup label="💵 Cuentas en Dólares (USD)">
                      {todasUSD.map(c => (
                        <option key={c.key} value={c.key}>{c.label}</option>
                      ))}
                    </optgroup>
                    <optgroup label="🇻🇪 Cuentas en Bolívares (BS)">
                      {todasBS.map(c => (
                        <option key={c.key} value={c.key}>{c.label}</option>
                      ))}
                    </optgroup>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Monto que sale ({monedaTransOrigen})</label>
                  <input
                    type="number" step="0.01" min="0.01"
                    placeholder="0.00"
                    value={modalTransfer.monto_origen}
                    onChange={handleTransOrigenChange}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Monto que llega ({monedaTransDestino})</label>
                  <input
                    type="number" step="0.01" min="0.01"
                    placeholder={modalTransfer.monto_origen || '0.00'}
                    value={modalTransfer.monto_destino}
                    onChange={handleTransDestinoChange}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-bold"
                    required
                  />
                </div>
              </div>

              {esCambioDivisa && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Tasa real de la operación (Bs/$)</label>
                  <div className="flex gap-2">
                    <input
                      type="text" inputMode="decimal"
                      placeholder={formatearDecimalInput(tasaCambio)}
                      value={modalTransfer.tasa_cambio}
                      onChange={handleTransTasaChange}
                      className="w-full min-w-0 flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm font-bold"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setModalTransfer(p => ({ ...p, tasa_cambio: formatearDecimalInput(tasaCambio) }))}
                      title={`Usar la tasa guardada: Bs ${formatearDecimalInput(tasaCambio)}`}
                      className="shrink-0 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg whitespace-nowrap"
                    >
                      Usar guardada
                    </button>
                  </div>
                  <TasasChipsSelector
                    valorActual={modalTransfer.tasa_cambio}
                    onSeleccionar={(t) => {
                      setModalTransfer(p => {
                        const valor = formatearDecimalInput(t);
                        const up = { ...p, tasa_cambio: valor };
                        if (up.monto_origen) {
                          up.monto_destino = syncDestinoDesdeTasa(up, up.monto_origen, valor);
                        }
                        return up;
                      });
                    }}
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Concepto / Motivo</label>
                <input
                  type="text"
                  placeholder="Ej: Cambio USDT por Efectivo para compras..."
                  value={modalTransfer.concepto}
                  onChange={e => setModalTransfer(p => ({ ...p, concepto: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <div className="flex gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalTransfer(p => ({ ...p, open: false }))}
                  className="flex-1 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={modalTransfer.saving}
                  className="flex-1 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-sm disabled:opacity-50"
                >
                  {modalTransfer.saving ? 'Transfiriendo...' : 'Ejecutar Transferencia'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: AÑADIR NUEVA CUENTA BANCARIA / MÉTODO DE PAGO */}
      {modalNuevaCuenta.open && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-600">
                <Plus className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Añadir Nueva Cuenta / Billetera</h3>
                <p className="text-xs text-slate-500">Agrega un nuevo banco, billetera digital o método de pago</p>
              </div>
            </div>

            <form onSubmit={handleCrearCuenta} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre de la Cuenta o Banco *</label>
                <input
                  type="text"
                  placeholder="Ej: Banesco Panamá, Wally, Mercantil..."
                  value={modalNuevaCuenta.nombre}
                  onChange={e => setModalNuevaCuenta(p => ({ ...p, nombre: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-emerald-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Moneda Principal</label>
                <div className="flex gap-3">
                  <label className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-xl border-2 cursor-pointer font-bold text-xs ${
                    modalNuevaCuenta.moneda === 'USD' ? 'border-emerald-600 bg-emerald-50 text-emerald-700' : 'border-slate-200 text-slate-500'
                  }`}>
                    <input
                      type="radio"
                      value="USD"
                      checked={modalNuevaCuenta.moneda === 'USD'}
                      onChange={() => setModalNuevaCuenta(p => ({ ...p, moneda: 'USD' }))}
                      className="hidden"
                    />
                    <span>Dólares (USD / USDT)</span>
                  </label>
                  <label className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-xl border-2 cursor-pointer font-bold text-xs ${
                    modalNuevaCuenta.moneda === 'BS' ? 'border-amber-600 bg-amber-50 text-amber-700' : 'border-slate-200 text-slate-500'
                  }`}>
                    <input
                      type="radio"
                      value="BS"
                      checked={modalNuevaCuenta.moneda === 'BS'}
                      onChange={() => setModalNuevaCuenta(p => ({ ...p, moneda: 'BS' }))}
                      className="hidden"
                    />
                    <span>Bolívares (Bs)</span>
                  </label>
                </div>
              </div>

              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600">
                Toda cuenta nueva inicia en <strong>{modalNuevaCuenta.moneda === 'USD' ? '$0.00' : 'Bs 0,00'}</strong> para mantener el cuadre contable. Si ya tiene fondos, regístralos luego mediante Transferencia, Aporte o Ajuste 50/50.
              </div>

              {/* Comisión Bancaria */}
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-xs font-semibold text-slate-800 block">¿Cobra comisión bancaria?</label>
                    <p className="text-[10px] text-slate-500">Aplica recargo automático en pagos de inventario</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={modalNuevaCuenta.tieneComision}
                    onChange={e => setModalNuevaCuenta(p => ({ ...p, tieneComision: e.target.checked }))}
                    className="w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500 cursor-pointer"
                  />
                </div>
                {modalNuevaCuenta.tieneComision && (
                  <div className="relative animate-in fade-in duration-150">
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      max="100"
                      placeholder="Porcentaje de comisión (Ej: 1.5)"
                      value={modalNuevaCuenta.comisionPct}
                      onChange={e => setModalNuevaCuenta(p => ({ ...p, comisionPct: e.target.value }))}
                      className="w-full pl-3 pr-8 py-2 border border-slate-300 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-emerald-500"
                      required={modalNuevaCuenta.tieneComision}
                    />
                    <span className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 font-bold text-xs">%</span>
                  </div>
                )}
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalNuevaCuenta(p => ({ ...p, open: false }))}
                  className="flex-1 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={modalNuevaCuenta.saving}
                  className="flex-1 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs disabled:opacity-50"
                >
                  {modalNuevaCuenta.saving ? 'Creando...' : 'Crear Cuenta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CAMBIAR TASA DE CAMBIO GLOBAL (BCV, BINANCE, CUSTOM) */}
      <TasasCambioModal
        isOpen={modalTasa.open}
        onClose={() => setModalTasa(p => ({ ...p, open: false }))}
      />

      {/* MODAL UNIFICADO: GESTIÓN DE CUENTA (ENGRANAJE) */}
      {modalGestionCuenta.open && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4">
            
            {/* Cabecera de la Cuenta */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${modalGestionCuenta.moneda === 'BS' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>
                  {modalGestionCuenta.moneda === 'BS' ? <Landmark className="w-5 h-5" /> : <DollarSign className="w-5 h-5" />}
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-base font-bold text-slate-900">{modalGestionCuenta.cuentaLabel}</h3>
                    <span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded ${modalGestionCuenta.moneda === 'BS' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                      {modalGestionCuenta.moneda}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-medium">
                    Saldo registrado: <strong className="text-slate-800">{fmt(modalGestionCuenta.saldo, modalGestionCuenta.moneda)}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalGestionCuenta(p => ({ ...p, open: false }))}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* VISTA 1: MENÚ DE OPCIONES (3 OPCIONES) */}
            {modalGestionCuenta.vistaActiva === 'menu' && (
              <div className="space-y-2.5 py-1">
                {/* Opción 1: Editar Nombre */}
                <button
                  type="button"
                  onClick={() => setModalGestionCuenta(p => ({ ...p, vistaActiva: 'renombrar' }))}
                  className="w-full p-3 rounded-xl border border-slate-200 hover:border-brand-400 hover:bg-brand-50/40 flex items-center justify-between transition-all text-left group"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center group-hover:scale-105 transition-transform">
                      <Pencil className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-800">Editar Nombre</h4>
                      <p className="text-[11px] text-slate-500">Personaliza la etiqueta de esta cuenta</p>
                    </div>
                  </div>
                  <span className="text-slate-400 text-xs font-bold group-hover:translate-x-0.5 transition-transform">→</span>
                </button>

                {/* Opción 2: Ajuste de Saldo Auditado */}
                <button
                  type="button"
                  onClick={() => setModalGestionCuenta(p => ({ ...p, vistaActiva: 'ajuste' }))}
                  className="w-full p-3 rounded-xl border border-slate-200 hover:border-amber-400 hover:bg-amber-50/40 flex items-center justify-between transition-all text-left group"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center group-hover:scale-105 transition-transform">
                      <SlidersHorizontal className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-800">Ajuste de Saldo (Auditado)</h4>
                      <p className="text-[11px] text-slate-500">Cuadre manual con registro obligatorio de motivo</p>
                    </div>
                  </div>
                  <span className="text-slate-400 text-xs font-bold group-hover:translate-x-0.5 transition-transform">→</span>
                </button>

                {/* Opción 3: Configurar Comisión Bancaria */}
                <button
                  type="button"
                  onClick={() => setModalGestionCuenta(p => ({ ...p, vistaActiva: 'comision' }))}
                  className="w-full p-3 rounded-xl border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40 flex items-center justify-between transition-all text-left group"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center group-hover:scale-105 transition-transform">
                      <Percent className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-800">Comisión Bancaria</h4>
                      <p className="text-[11px] text-slate-500">
                        {modalGestionCuenta.tieneComision && Number(modalGestionCuenta.comisionPct) > 0
                          ? `Aplica comisión del ${modalGestionCuenta.comisionPct}%`
                          : 'Sin comisión configurada (0%)'}
                      </p>
                    </div>
                  </div>
                  <span className="text-slate-400 text-xs font-bold group-hover:translate-x-0.5 transition-transform">→</span>
                </button>

                {/* Opción 4: Borrar Cuenta */}
                {modalGestionCuenta.esDinamica ? (
                  <button
                    type="button"
                    onClick={() => setModalGestionCuenta(p => ({ ...p, vistaActiva: 'eliminar' }))}
                    className="w-full p-3 rounded-xl border border-red-200/80 hover:border-red-400 hover:bg-red-50/40 flex items-center justify-between transition-all text-left group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-red-50 text-red-600 flex items-center justify-center group-hover:scale-105 transition-transform">
                        <Trash2 className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-red-700">Eliminar Cuenta</h4>
                        <p className="text-[11px] text-red-500">Quitar esta cuenta personalizada de la caja</p>
                      </div>
                    </div>
                    <span className="text-red-400 text-xs font-bold group-hover:translate-x-0.5 transition-transform">→</span>
                  </button>
                ) : (
                  <div className="w-full p-3 rounded-xl border border-slate-100 bg-slate-50/60 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-slate-200/60 text-slate-400 flex items-center justify-center">
                        <ShieldCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-xs font-bold text-slate-500">Cuenta Base del Sistema</h4>
                          <span className="text-[9px] bg-slate-200 text-slate-600 px-1.5 py-0.2 rounded font-semibold">Fija</span>
                        </div>
                        <p className="text-[10px] text-slate-400">No eliminable para preservar el histórico contable</p>
                      </div>
                    </div>
                  </div>
                )}


                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setModalGestionCuenta(p => ({ ...p, open: false }))}
                    className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            )}

            {/* VISTA 2: FORMULARIO RENOMBRAR */}
            {modalGestionCuenta.vistaActiva === 'renombrar' && (
              <form onSubmit={handleGestionRenombrar} className="space-y-4 py-1">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                  <button
                    type="button"
                    onClick={() => setModalGestionCuenta(p => ({ ...p, vistaActiva: 'menu' }))}
                    className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Volver
                  </button>
                  <span className="text-slate-300">|</span>
                  <span>Cambiar nombre de la cuenta</span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nuevo Nombre</label>
                  <input
                    type="text"
                    value={modalGestionCuenta.nuevoNombre}
                    onChange={e => setModalGestionCuenta(p => ({ ...p, nuevoNombre: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-bold text-slate-800 focus:ring-2 focus:ring-brand-500"
                    placeholder="Ej: Bancamiga BS"
                    required
                    autoFocus
                  />
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalGestionCuenta(p => ({ ...p, vistaActiva: 'menu' }))}
                    className="flex-1 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={modalGestionCuenta.saving}
                    className="flex-1 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-xs disabled:opacity-50"
                  >
                    {modalGestionCuenta.saving ? 'Guardando...' : 'Guardar Nombre'}
                  </button>
                </div>
              </form>
            )}

            {/* VISTA 3: FORMULARIO AJUSTE DE SALDO */}
            {modalGestionCuenta.vistaActiva === 'ajuste' && (
              <form onSubmit={handleGestionAjuste} className="space-y-3 py-1">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                  <button
                    type="button"
                    onClick={() => setModalGestionCuenta(p => ({ ...p, vistaActiva: 'menu' }))}
                    className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Volver
                  </button>
                  <span className="text-slate-300">|</span>
                  <span>Ajuste manual auditado</span>
                </div>

                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900">
                  La diferencia se convertirá a USD y se imputará <strong>50/50</strong> entre Ysmael y Víctor.{' '}
                  <strong>Si conoces el motivo, regístralo en Movimientos.</strong>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl">
                    <span className="text-slate-500 block">Saldo Actual:</span>
                    <span className="font-bold text-slate-800">{fmt(modalGestionCuenta.saldo, modalGestionCuenta.moneda)}</span>
                  </div>
                  <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl">
                    <span className="text-amber-800 block">Diferencia:</span>
                    <span className="font-bold text-amber-900">
                      {fmt((parseDecimalInput(modalGestionCuenta.nuevoSaldo) || 0) - modalGestionCuenta.saldo, modalGestionCuenta.moneda)}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nuevo Saldo Real ({modalGestionCuenta.moneda === 'BS' ? 'Bolívares' : 'Dólares'}) *
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 text-xs font-bold">
                      {modalGestionCuenta.moneda === 'BS' ? 'Bs' : '$'}
                    </span>
                    <input
                      type="text"
                      value={modalGestionCuenta.nuevoSaldo}
                      onChange={e => setModalGestionCuenta(p => ({ ...p, nuevoSaldo: e.target.value }))}
                      className="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-xl text-sm font-bold text-slate-900 text-right focus:ring-2 focus:ring-amber-500"
                      required
                      autoFocus
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Ajustado por *</label>
                  <select
                    value={modalGestionCuenta.ajustador}
                    onChange={e => setModalGestionCuenta(p => ({ ...p, ajustador: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-bold bg-white"
                  >
                    <option value="Ysmael">Ysmael</option>
                    <option value="Victor">Víctor</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Motivo del Ajuste (Obligatorio) *</label>
                  <textarea
                    rows={2}
                    value={modalGestionCuenta.motivo}
                    onChange={e => setModalGestionCuenta(p => ({ ...p, motivo: e.target.value }))}
                    placeholder="Ej: Cuadre de caja física / conciliación bancaria"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                    required
                  />
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setModalGestionCuenta(p => ({ ...p, vistaActiva: 'menu' }))}
                    className="flex-1 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={modalGestionCuenta.saving}
                    className="flex-1 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-xs disabled:opacity-50"
                  >
                    {modalGestionCuenta.saving ? 'Guardando...' : 'Confirmar Ajuste'}
                  </button>
                </div>
              </form>
            )}

            {/* VISTA 4: CONFIRMACIÓN ELIMINAR */}
            {modalGestionCuenta.vistaActiva === 'eliminar' && (
              <div className="space-y-4 py-1">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                  <button
                    type="button"
                    onClick={() => setModalGestionCuenta(p => ({ ...p, vistaActiva: 'menu' }))}
                    className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Volver
                  </button>
                  <span className="text-slate-300">|</span>
                  <span className="text-red-600">Eliminar cuenta</span>
                </div>

                <p className="text-xs text-slate-600">
                  ¿Estás seguro de que deseas eliminar la cuenta <strong>"{modalGestionCuenta.cuentaLabel}"</strong>?
                </p>

                {Math.abs(Number(modalGestionCuenta.saldo) || 0) > 0.001 && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
                    <strong>Eliminación bloqueada:</strong> Esta cuenta tiene un saldo de <strong>{fmt(modalGestionCuenta.saldo, modalGestionCuenta.moneda)}</strong>. Para mantener el cuadre contable, primero transfiere o ajusta su saldo a 0.00.
                  </div>
                )}

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalGestionCuenta(p => ({ ...p, vistaActiva: 'menu' }))}
                    className="flex-1 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleGestionEliminar}
                    disabled={modalGestionCuenta.saving || Math.abs(Number(modalGestionCuenta.saldo) || 0) > 0.001}
                    className="flex-1 px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {modalGestionCuenta.saving ? 'Eliminando...' : 'Sí, Eliminar Cuenta'}
                  </button>
                </div>
              </div>
            )}

            {/* VISTA 5: CONFIGURAR COMISIÓN */}
            {modalGestionCuenta.vistaActiva === 'comision' && (
              <form onSubmit={handleGestionComision} className="space-y-4 py-1">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                  <button
                    type="button"
                    onClick={() => setModalGestionCuenta(p => ({ ...p, vistaActiva: 'menu' }))}
                    className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Volver
                  </button>
                  <span className="text-slate-300">|</span>
                  <span>Comisión bancaria en compras</span>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 flex items-center justify-between">
                  <div>
                    <label className="text-xs font-bold text-slate-800 block">¿Aplica comisión bancaria?</label>
                    <p className="text-[11px] text-slate-500">Recargo cobrado por el banco al pagar inventario</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setModalGestionCuenta(p => ({ ...p, tieneComision: !p.tieneComision }))}
                    className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      modalGestionCuenta.tieneComision ? 'bg-emerald-600' : 'bg-slate-200'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                        modalGestionCuenta.tieneComision ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {modalGestionCuenta.tieneComision && (
                  <div className="space-y-3 animate-in fade-in duration-200">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Porcentaje de comisión (%) *
                      </label>
                      <div className="relative">
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          max="100"
                          required={modalGestionCuenta.tieneComision}
                          value={modalGestionCuenta.comisionPct}
                          onChange={e => setModalGestionCuenta(p => ({ ...p, comisionPct: e.target.value }))}
                          placeholder="Ej: 1.5"
                          className="w-full pr-8 pl-3 py-2 border border-slate-300 rounded-xl text-sm font-bold text-slate-900 focus:ring-2 focus:ring-emerald-500"
                          autoFocus
                        />
                        <span className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 font-bold text-xs">%</span>
                      </div>
                    </div>

                    {/* Presets rápidos */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] text-slate-400 font-bold uppercase">Valores comunes:</span>
                      {[1.5, 2.0, 2.5, 3.0, 5.0].map(val => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setModalGestionCuenta(p => ({ ...p, comisionPct: val.toString() }))}
                          className={`text-[11px] px-2 py-0.5 rounded-md font-bold transition-colors ${
                            parseFloat(modalGestionCuenta.comisionPct) === val
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {val}%
                        </button>
                      ))}
                    </div>

                    {/* Simulación en tiempo real */}
                    {parseDecimalInput(modalGestionCuenta.comisionPct) > 0 && (
                      <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 text-xs text-emerald-900">
                        <p className="font-bold mb-0.5">💡 Simulación de Cobro:</p>
                        <p className="text-[11px] text-emerald-800 leading-relaxed">
                          Al registrar una compra de <strong>$100.00</strong> con esta cuenta, se debitará un total de <strong>${(100 * (1 + parseDecimalInput(modalGestionCuenta.comisionPct) / 100)).toFixed(2)}</strong> ($100.00 base + ${(100 * parseDecimalInput(modalGestionCuenta.comisionPct) / 100).toFixed(2)} de comisión).
                        </p>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalGestionCuenta(p => ({ ...p, vistaActiva: 'menu' }))}
                    className="flex-1 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={modalGestionCuenta.saving}
                    className="flex-1 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs disabled:opacity-50"
                  >
                    {modalGestionCuenta.saving ? 'Guardando...' : 'Guardar Comisión'}
                  </button>
                </div>
              </form>
            )}


          </div>
        </div>
      )}

    </div>
  );
}
