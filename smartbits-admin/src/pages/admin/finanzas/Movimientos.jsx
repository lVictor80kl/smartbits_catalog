import { useState, useEffect, useMemo, useRef } from 'react';
import { collection, query, where, orderBy, onSnapshot, addDoc, updateDoc, deleteDoc, doc, getDoc, getDocs, increment, serverTimestamp } from 'firebase/firestore';
import { db } from '../../../firebase';
import { useCorteContable } from '../../../utils/useCorteContable';
import { useCuentasCaja, parseDecimalInput } from '../../../utils/useCuentasCaja';
import { parseTasaInput, formatearDecimalInput } from '../../../utils/numeros';
import { calcularDiferencial, derivarTasaReal, calcularDestino } from '../../../utils/diferencialCambiario';
import { getCostoBaseConComision, getLegadosExtrasUsd } from '../../../utils/costos';
import {
  METODO_TO_CAJA_KEY,
  movimientoInvolucraCuenta,
  deltaCuenta,
  construirSerieSaldos,
  toNum,
  timestampToMs
} from '../../../utils/rastreoSaldos';
import { 
  TrendingDown, Users, ArrowRightLeft, PlusCircle, Search, Trash2, Edit2, 
  Loader2, Filter, AlertCircle, CheckCircle, Calendar, RefreshCw, X, Save, Lock,
  SlidersHorizontal, Settings2, Fuel
} from 'lucide-react';
import { esPeriodoCerrado, registrarSpreadBs, registrarAjustePatrimonio } from '../../../utils/capitalSocios';
import { useCierresMensuales } from '../../../utils/useReporteMensualVivo';
import { useCategoriasGastos } from '../../../utils/useCategoriasGastos';
import ResponsiveSheet from '../../../components/ui/ResponsiveSheet';
import CategoriasGastosModal from '../../../components/finanzas/CategoriasGastosModal';
import GasolinaSplitModal from '../../../components/finanzas/GasolinaSplitModal';

export default function Movimientos() {
  const { corte, loading: loadingCorte } = useCorteContable();
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const { todasCuentas, cuentasUSD, cuentasBS, tasaCambio: tasaHook, saldos, loading: loadingCuentas } = useCuentasCaja();
  const { periodosCerradosSet } = useCierresMensuales();
  const {
    categorias: categoriasGastos,
    getCategoriaLabel,
    getCategoriaColor,
    esGasolina,
  } = useCategoriasGastos();

  const [showCategoriasModal, setShowCategoriasModal] = useState(false);
  const [showGasolinaModal, setShowGasolinaModal] = useState(false);

  // Tipo de operación en formulario: 'gasto_op' | 'retiro' | 'transferencia'
  const [tipoOperacion, setTipoOperacion] = useState('gasto_op');
  const [saving, setSaving] = useState(false);

  // Formulario Gasto Operativo
  const [formGasto, setFormGasto] = useState({
    categoria: 'publicidad',
    concepto: '',
    monto: '',
    metodo_pago: 'efectivo',
    tasa: ''
  });

  // Formulario Reembolso
  const [formReembolso, setFormReembolso] = useState({
    categoria: 'reembolso',
    concepto: '',
    monto: '',
    cuenta_destino: 'paypal',
    tasa: ''
  });

  // Formulario Retiro Socio
  const [formRetiro, setFormRetiro] = useState({
    socio: 'ysmael',
    concepto: '',
    monto: '',
    cuenta_salida: 'efectivo',
    tasa: ''
  });

  // Formulario Aporte Capital
  const [formAporte, setFormAporte] = useState({
    socio: 'ysmael',
    concepto: '',
    monto: '',
    cuenta_destino: 'efectivo',
    tasa: ''
  });

  // Formulario Transferencia Interna
  const [formTransfer, setFormTransfer] = useState({
    cuenta_origen: 'binance',
    cuenta_destino: 'efectivo',
    monto_origen: '',
    monto_destino: '',
    tasa_cambio: '',
    concepto: ''
  });

  // Listas de datos
  const [gastosOp, setGastosOp] = useState([]);
  const [gastosPers, setGastosPers] = useState([]);
  const [transferencias, setTransferencias] = useState([]);
  const [aportesSocios, setAportesSocios] = useState([]);
  const [reembolsos, setReembolsos] = useState([]);
  const [comprasInventario, setComprasInventario] = useState([]);
  const [ingresos, setIngresos] = useState([]);
  const [loadingData, setLoadingData] = useState(true);

  // Ajustes manuales de caja (auditoría) y ajustes patrimoniales para mostrar como movimientos
  const [ajustesCaja, setAjustesCaja] = useState([]);
  const [ajustesPatrimonio, setAjustesPatrimonio] = useState([]);
  const aperturaCreadaRef = useRef(false);
  const aperturasIntentosRef = useRef(0);

  // Filtros de tabla
  const [filtroTipo, setFiltroTipo] = useState('todos'); // 'todos' | 'gasto_op' | 'retiro_ysmael' | 'retiro_victor' | 'transferencia'
  const [filtroCuenta, setFiltroCuenta] = useState('todas'); // 'todas' o key de la cuenta
  const [busqueda, setBusqueda] = useState('');

  // Modales de eliminación y edición
  const [deleteModal, setDeleteModal] = useState({ open: false, item: null, processing: false });
  const [editModal, setEditModal] = useState({ open: false, item: null, processing: false, data: {} });

  const tasaCambio = Number(tasaHook) || Number(corte?.tasa_cambio_corte) || 1;

  const renderAccountOptions = (allowEmpty = false, emptyLabel = "Seleccionar cuenta") => (
    <>
      {allowEmpty && <option value="">{emptyLabel}</option>}
      <optgroup label="Cuentas en Dólares (USD)">
        {todasCuentas.filter(c => c.moneda !== 'BS').map(c => (
          <option key={c.key} value={c.key}>{c.label}</option>
        ))}
      </optgroup>
      <optgroup label="Cuentas en Bolívares (BS)">
        {todasCuentas.filter(c => c.moneda === 'BS').map(c => (
          <option key={c.key} value={c.key}>{c.label}</option>
        ))}
      </optgroup>
    </>
  );

  // Cuenta/moneda seleccionada para el gasto operativo
  const cuentaFormGasto = todasCuentas.find(c => c.key === formGasto.metodo_pago);
  const esFormGastoBs = cuentaFormGasto?.moneda === 'BS';

  // Cuenta/moneda seleccionada para el retiro de socio
  const cuentaFormRetiro = todasCuentas.find(c => c.key === formRetiro.cuenta_salida);
  const esFormRetiroBs = cuentaFormRetiro?.moneda === 'BS';

  // Cuenta/moneda seleccionada para el aporte de capital
  const cuentaFormAporte = todasCuentas.find(c => c.key === formAporte.cuenta_destino);
  const esFormAporteBs = cuentaFormAporte?.moneda === 'BS';

  // Cuenta/moneda seleccionada para el reembolso
  const cuentaFormReembolso = todasCuentas.find(c => c.key === formReembolso.cuenta_destino);
  const esFormReembolsoBs = cuentaFormReembolso?.moneda === 'BS';

  // Cuentas/monedas seleccionadas para la transferencia
  const cuentaTransOrigen = todasCuentas.find(c => c.key === formTransfer.cuenta_origen);
  const cuentaTransDestino = todasCuentas.find(c => c.key === formTransfer.cuenta_destino);
  const monedaTransOrigen = cuentaTransOrigen?.moneda || 'USD';
  const monedaTransDestino = cuentaTransDestino?.moneda || 'USD';
  const esCambioDivisa = monedaTransOrigen !== monedaTransDestino;

  // Sincronización bidireccional en el formulario de transferencia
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
    setFormTransfer(p => {
      const up = { ...p, monto_origen: val };
      if (esCambioDivisa && val && p.tasa_cambio) {
        up.monto_destino = syncDestinoDesdeTasa(p, val, p.tasa_cambio);
      }
      return up;
    });
  };
  const handleTransTasaChange = (e) => {
    const val = e.target.value;
    setFormTransfer(p => {
      const up = { ...p, tasa_cambio: val };
      if (esCambioDivisa && p.monto_origen && val) {
        up.monto_destino = syncDestinoDesdeTasa(p, p.monto_origen, val);
      }
      return up;
    });
  };
  const handleTransDestinoChange = (e) => {
    const val = e.target.value;
    setFormTransfer(p => {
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

  const getCuentaLabel = (val) => {
    if (!val) return 'N/A';
    if (Array.isArray(val)) {
      if (val.length === 0) return 'N/A';
      const keys = val.map(p => p.cuentaKey || (p.metodo ? METODO_TO_CAJA_KEY[p.metodo] : null) || p.metodo || 'efectivo').filter(Boolean);
      const uniqueKeys = Array.from(new Set(keys));
      return uniqueKeys.map(k => getCuentaLabel(k)).join(', ');
    }
    if (typeof val === 'string' && val.includes(',')) {
      return val.split(',').map(k => {
        const trimmed = k.trim();
        const found = todasCuentas.find(c => c.key === trimmed);
        if (found) return found.label;
        const mapped = METODO_TO_CAJA_KEY[trimmed];
        if (mapped) {
          const foundMapped = todasCuentas.find(c => c.key === mapped);
          if (foundMapped) return foundMapped.label;
        }
        return trimmed;
      }).join(', ');
    }
    const keyStr = typeof val === 'object' ? (val.cuentaKey || val.metodo || 'efectivo') : val;
    const found = todasCuentas.find(c => c.key === keyStr);
    if (found) return found.label;
    
    const mapped = METODO_TO_CAJA_KEY[keyStr];
    if (mapped) {
      const foundMapped = todasCuentas.find(c => c.key === mapped);
      if (foundMapped) return foundMapped.label;
    }
    return keyStr || 'N/A';
  };

  // --- APERTURA DEL RASTREO DE SALDOS ---
  // Se fija una única vez el saldo actual de cada cuenta como punto de partida.
  // Desde ese momento, cada movimiento posterior suma/resta sobre esa base.
  useEffect(() => {
    if (loadingCuentas) return;
    if (!saldos || aperturaCreadaRef.current) return;
    if (saldos._rastreo_saldos) {
      aperturaCreadaRef.current = true;
      return;
    }
    if (!todasCuentas.length) return;
    if (aperturasIntentosRef.current >= 3) return;

    const saldosApertura = {};
    todasCuentas.forEach(c => {
      saldosApertura[c.key] = toNum(saldos[c.key]);
    });
    if (!Object.keys(saldosApertura).length) return;

    aperturaCreadaRef.current = true;
    aperturasIntentosRef.current += 1;
    updateDoc(doc(db, 'caja', 'saldos'), {
      _rastreo_saldos: {
        fecha: serverTimestamp(),
        saldos: saldosApertura
      }
    }).catch(err => {
      aperturaCreadaRef.current = false;
      console.error('Error al fijar la apertura del rastreo de saldos:', err);
    });
  }, [loadingCuentas, saldos, todasCuentas]);

  // --- AJUSTES MANUALES DE CAJA (AUDITORÍA) ---
  useEffect(() => {
    if (!corte?.fecha_corte) return;

    const fechaCorte = corte.fecha_corte_js || (corte.fecha_corte ? corte.fecha_corte.toDate() : new Date(0));
    const qAjustes = query(
      collection(db, 'auditoria_caja'),
      where('fecha', '>=', fechaCorte),
      orderBy('fecha', 'desc')
    );

    const unsubAjustes = onSnapshot(qAjustes, snap => {
      setAjustesCaja(snap.docs.map(d => ({ id: d.id, tipo_mov: 'ajuste', ...d.data() })));
    }, (err) => {
      console.error('Error al cargar los ajustes de caja:', err);
    });

    return () => unsubAjustes();
  }, [corte]);

  useEffect(() => {
    if (!corte?.fecha_corte) {
      setLoadingData(false);
      return;
    }

    const fechaCorte = corte.fecha_corte_js || (corte.fecha_corte ? corte.fecha_corte.toDate() : new Date(0));

    // 1. Gastos Operativos post-corte
    const qOp = query(collection(db, 'gastos_operativos'), where('fecha', '>=', fechaCorte), orderBy('fecha', 'desc'));
    const unsubOp = onSnapshot(qOp, snap => {
      setGastosOp(snap.docs.map(d => ({ id: d.id, coleccion: 'gastos_operativos', tipo_mov: 'gasto_op', ...d.data() })));
    });

    // 2. Gastos Personales (Retiros) post-corte
    const qPers = query(collection(db, 'gastos_personales'), where('fecha', '>=', fechaCorte), orderBy('fecha', 'desc'));
    const unsubPers = onSnapshot(qPers, snap => {
      setGastosPers(snap.docs.map(d => ({ id: d.id, coleccion: 'gastos_personales', tipo_mov: 'retiro', ...d.data() })));
    });

    // 3. Transferencias Internas post-corte
    const qTrans = query(collection(db, 'transferencias_internas'), where('fecha', '>=', fechaCorte), orderBy('fecha', 'desc'));
    const unsubTrans = onSnapshot(qTrans, snap => {
      setTransferencias(snap.docs.map(d => ({ id: d.id, coleccion: 'transferencias_internas', tipo_mov: 'transferencia', ...d.data() })));
    });

    // 4. Reembolsos / Ingresos
    const qReemb = query(collection(db, 'reembolsos'), where('fecha', '>=', fechaCorte), orderBy('fecha', 'desc'));
    const unsubReemb = onSnapshot(qReemb, snap => {
      setReembolsos(snap.docs.map(d => ({ id: d.id, coleccion: 'reembolsos', tipo_mov: 'reembolso', ...d.data() })));
    });

    // 5. Compras de Inventario
    const qComp = query(collection(db, 'compras_inventario'), where('fecha', '>=', fechaCorte), orderBy('fecha', 'desc'));
    const unsubComp = onSnapshot(qComp, snap => {
      setComprasInventario(snap.docs.map(d => ({ id: d.id, coleccion: 'compras_inventario', tipo_mov: 'compra_inventario', ...d.data() })));
    });

    // 6. Aportes de Capital de Socios
    const qAportes = query(collection(db, 'aportes_socios'), where('fecha', '>=', fechaCorte), orderBy('fecha', 'desc'));
    const unsubAportes = onSnapshot(qAportes, snap => {
      setAportesSocios(snap.docs.map(d => ({ id: d.id, coleccion: 'aportes_socios', tipo_mov: 'aporte_capital', ...d.data() })));
    });

    // 6b. Ajustes patrimoniales / conciliación (excluye revaluaciones automáticas de tasa y spreads menores)
    const TIPOS_AJUSTE_VISIBLE = new Set([
      'ajuste_conciliacion_spread',
      'reversion_gasto_vendido',
      'capitalizacion_gasto_stock',
      'reversion_capitalizacion_stock',
      'conciliacion_inicial_v3',
      'ajuste_patrimonio',
    ]);
    const qReval = query(collection(db, 'revaluaciones_cambiarias'), where('fecha', '>=', fechaCorte), orderBy('fecha', 'desc'));
    const unsubReval = onSnapshot(qReval, snap => {
      setAjustesPatrimonio(
        snap.docs
          .map(d => ({ id: d.id, coleccion: 'revaluaciones_cambiarias', tipo_mov: 'ajuste_patrimonio', ...d.data() }))
          .filter(d => TIPOS_AJUSTE_VISIBLE.has(d.tipo))
      );
    });

    // 7. Ingresos por Ventas post-corte
    const qIng = query(collection(db, 'historico_ingresos'), where('fecha', '>=', fechaCorte), orderBy('fecha', 'desc'));
    const unsubIng = onSnapshot(qIng, async (snap) => {
      const rawIngresos = snap.docs.map(d => ({ id: d.id, coleccion: 'historico_ingresos', tipo_mov: 'venta', ...d.data() }));

      let ventasSnap = null;
      try {
        ventasSnap = await getDocs(query(collection(db, 'ventas')));
      } catch (e) {}

      const ventasMap = {};
      if (ventasSnap) {
        ventasSnap.docs.forEach(d => {
          const data = d.data();
          if (data.laptopId) ventasMap[`laptop_${data.laptopId}`] = data;
          if (data.componenteId) ventasMap[`comp_${data.componenteId}`] = data;
          ventasMap[d.id] = data;
        });
      }

      const enriched = rawIngresos.map(ing => {
        const matchingVenta = (ing.laptopId && ventasMap[`laptop_${ing.laptopId}`]) ||
                              (ing.id_venta_detalle && ventasMap[ing.id_venta_detalle]) ||
                              (ing.componenteId && ventasMap[`comp_${ing.componenteId}`]);

        let updatedMetodo = ing.metodo_pago;
        let monedaOriginal = ing.moneda_original;
        let montoOriginal = ing.monto_original;
        let tasaCambioDoc = ing.tasa_cambio;

        if (matchingVenta && matchingVenta.metodos_pago) {
          const cuentas = matchingVenta.metodos_pago.map(p => p.cuentaKey || METODO_TO_CAJA_KEY[p.metodo] || p.metodo || 'efectivo');
          updatedMetodo = Array.from(new Set(cuentas)).join(', ');

          // If moneda_original wasn't recorded, inspect matchingVenta payments
          if (!monedaOriginal) {
            const bsPayment = matchingVenta.metodos_pago.find(p => {
              const acc = todasCuentas.find(c => c.key === p.cuentaKey);
              const mName = (p.metodo || '').toLowerCase();
              return acc?.moneda === 'BS' || p.moneda === 'BS' || mName.includes('pago') || mName.includes('bs') || mName.includes('bancamiga') || mName.includes('transferencia');
            });
            if (bsPayment) {
              monedaOriginal = 'BS';
              montoOriginal = bsPayment.monto || (matchingVenta.tasa_venta ? bsPayment.montoUSD * matchingVenta.tasa_venta : null);
              tasaCambioDoc = matchingVenta.tasa_venta || null;
            }
          }
        }

        // Auto backfill Firestore document if missing fields
        if ((!ing.metodo_pago && updatedMetodo) || (!ing.moneda_original && monedaOriginal)) {
          const updates = {};
          if (!ing.metodo_pago && updatedMetodo) updates.metodo_pago = updatedMetodo;
          if (!ing.moneda_original && monedaOriginal) {
            updates.moneda_original = monedaOriginal;
            if (montoOriginal) updates.monto_original = montoOriginal;
            if (tasaCambioDoc) updates.tasa_cambio = tasaCambioDoc;
          }
          if (Object.keys(updates).length > 0) {
            updateDoc(doc(db, 'historico_ingresos', ing.id), updates).catch(() => {});
          }
        }

        return {
          ...ing,
          metodo_pago: updatedMetodo || ing.metodo_pago || 'efectivo',
          moneda_original: monedaOriginal || ing.moneda_original || 'USD',
          monto_original: montoOriginal !== undefined ? montoOriginal : (ing.monto_original || ing.monto),
          tasa_cambio: tasaCambioDoc || ing.tasa_cambio,
          _venta: matchingVenta || null
        };
      });

      setIngresos(enriched);
      setLoadingData(false);
    });

    return () => {
      unsubOp();
      unsubPers();
      unsubTrans();
      unsubReemb();
      unsubComp();
      unsubAportes();
      unsubReval();
      unsubIng();
    };
  }, [corte]);

  // --- SUBMIT REGISTRO NUEVO ---
  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);

    try {
      if (tipoOperacion === 'gasto_op') {
        if (esGasolina(formGasto.categoria)) {
          setSaving(false);
          setShowGasolinaModal(true);
          return;
        }
        if (!formGasto.monto || !formGasto.concepto) throw new Error("Completa todos los campos requeridos.");
        const montoNum = parseDecimalInput(formGasto.monto);
        if (montoNum <= 0) throw new Error("Monto inválido");

        const cuentaSeleccionada = todasCuentas.find(c => c.key === formGasto.metodo_pago);
        const esBs = cuentaSeleccionada?.moneda === 'BS';
        const tasaUsada = esBs ? (parseTasaInput(formGasto.tasa) || tasaCambio) : 1;
        const montoUsd = esBs ? montoNum / tasaUsada : montoNum;

        const gastoRef = await addDoc(collection(db, 'gastos_operativos'), {
          categoria: formGasto.categoria,
          concepto: formGasto.concepto,
          monto: montoUsd,
          monto_original: montoNum,
          moneda_original: esBs ? 'BS' : 'USD',
          tasa_cambio: tasaUsada,
          metodo_pago: formGasto.metodo_pago,
          ...(formGasto.laptop_id ? { laptop_id: formGasto.laptop_id, venta_id: formGasto.venta_id || null } : {}),
          fecha: serverTimestamp()
        });

        if (formGasto.metodo_pago) {
          await updateDoc(doc(db, 'caja', 'saldos'), {
            [formGasto.metodo_pago]: increment(-montoNum),
            updated_at: new Date()
          });
        }

        if (esBs) {
          await registrarSpreadBs({
            montoBs: montoNum,
            tasaUsada,
            tasaGlobal: tasaCambio,
            direccion: 'salida',
            concepto: `Spread gasto operativo: ${formGasto.concepto}`,
            origen: 'movimientos_gasto_op',
            referenciaId: gastoRef.id,
          });
        }
        setFormGasto({ categoria: 'publicidad', concepto: '', monto: '', metodo_pago: 'efectivo', tasa: '', laptop_id: '', venta_id: '' });
        alert("✅ Gasto operativo registrado.");
      } 
      else if (tipoOperacion === 'retiro') {
        if (!formRetiro.monto || !formRetiro.concepto) throw new Error("Completa todos los campos requeridos.");
        const montoNum = parseDecimalInput(formRetiro.monto);
        if (montoNum <= 0) throw new Error("Monto inválido");

        const cuentaSeleccionada = todasCuentas.find(c => c.key === formRetiro.cuenta_salida);
        const esBs = cuentaSeleccionada?.moneda === 'BS';
        const tasaUsada = esBs ? (parseTasaInput(formRetiro.tasa) || tasaCambio) : 1;
        const montoUsd = esBs ? montoNum / tasaUsada : montoNum;

        const retiroRef = await addDoc(collection(db, 'gastos_personales'), {
          socio: formRetiro.socio,
          concepto: formRetiro.concepto,
          monto: montoUsd,
          monto_original: montoNum,
          moneda_original: esBs ? 'BS' : 'USD',
          tasa_cambio: esBs ? tasaUsada : null,
          metodo_pago: formRetiro.cuenta_salida,
          cuenta_salida: formRetiro.cuenta_salida,
          es_deuda: true,
          fecha: serverTimestamp()
        });

        if (formRetiro.cuenta_salida) {
          await updateDoc(doc(db, 'caja', 'saldos'), {
            [formRetiro.cuenta_salida]: increment(-montoNum),
            updated_at: new Date()
          });
        }

        if (esBs) {
          await registrarSpreadBs({
            montoBs: montoNum,
            tasaUsada,
            tasaGlobal: tasaCambio,
            direccion: 'salida',
            concepto: `Spread retiro socio (${formRetiro.socio}): ${formRetiro.concepto}`,
            origen: 'movimientos_retiro',
            referenciaId: retiroRef.id,
          });
        }
        setFormRetiro({ socio: 'ysmael', concepto: '', monto: '', cuenta_salida: 'efectivo', tasa: '' });
        alert("✅ Retiro de socio registrado.");
      }
      else if (tipoOperacion === 'aporte_capital') {
        if (!formAporte.monto || !formAporte.concepto) throw new Error("Completa todos los campos requeridos.");
        const montoNum = parseDecimalInput(formAporte.monto);
        if (montoNum <= 0) throw new Error("Monto inválido");

        const cuentaSeleccionada = todasCuentas.find(c => c.key === formAporte.cuenta_destino);
        const esBs = cuentaSeleccionada?.moneda === 'BS';
        const tasaUsada = esBs ? (parseTasaInput(formAporte.tasa) || tasaCambio) : 1;
        const montoUsd = esBs ? montoNum / tasaUsada : montoNum;

        const aporteRef = await addDoc(collection(db, 'aportes_socios'), {
          socio: formAporte.socio,
          concepto: formAporte.concepto,
          monto: montoUsd,
          monto_original: montoNum,
          moneda_original: esBs ? 'BS' : 'USD',
          tasa_cambio: esBs ? tasaUsada : null,
          cuenta_destino: formAporte.cuenta_destino,
          fecha: serverTimestamp()
        });

        if (formAporte.cuenta_destino) {
          await updateDoc(doc(db, 'caja', 'saldos'), {
            [formAporte.cuenta_destino]: increment(montoNum),
            updated_at: new Date()
          });
        }

        if (esBs) {
          await registrarSpreadBs({
            montoBs: montoNum,
            tasaUsada,
            tasaGlobal: tasaCambio,
            direccion: 'entrada',
            concepto: `Spread aporte socio (${formAporte.socio}): ${formAporte.concepto}`,
            origen: 'movimientos_aporte',
            referenciaId: aporteRef.id,
          });
        }
        setFormAporte({ socio: 'ysmael', concepto: '', monto: '', cuenta_destino: 'efectivo', tasa: '' });
        alert("✅ Aporte de capital registrado.");
      }
      else if (tipoOperacion === 'transferencia') {
        if (!formTransfer.monto_origen) throw new Error("Ingresa el monto a transferir.");
        if (formTransfer.cuenta_origen === formTransfer.cuenta_destino) throw new Error("Las cuentas origen y destino deben ser distintas.");
        const montoSale = parseDecimalInput(formTransfer.monto_origen);
        const monedaOrigen = monedaTransOrigen;
        const monedaDestino = monedaTransDestino;
        const cambioDivisa = monedaOrigen !== monedaDestino;
        const montoLlega = (() => {
          const destinoManual = parseDecimalInput(formTransfer.monto_destino);
          if (destinoManual && destinoManual > 0) return destinoManual;
          if (cambioDivisa) {
            return calcularDestino({
              montoOrigen: montoSale,
              tasa: parseTasaInput(formTransfer.tasa_cambio) || tasaCambio,
              monedaOrigen,
              monedaDestino
            });
          }
          return montoSale;
        })();
        if (montoSale <= 0 || montoLlega <= 0) throw new Error("Montos inválidos");

        const tasaReal = cambioDivisa ? (parseTasaInput(formTransfer.tasa_cambio) || tasaCambio) : null;
        const tasaReferencia = tasaCambio;
        const diferencialUsd = calcularDiferencial({
          montoOrigen: montoSale,
          montoDestino: montoLlega,
          monedaOrigen,
          monedaDestino,
          tasaReferencia
        });

        await addDoc(collection(db, 'transferencias_internas'), {
          cuenta_origen: formTransfer.cuenta_origen,
          cuenta_destino: formTransfer.cuenta_destino,
          monto_origen: montoSale,
          monto_destino: montoLlega,
          tasa_cambio: tasaReal,
          tasa_referencia: tasaReferencia,
          moneda_origen: monedaOrigen,
          moneda_destino: monedaDestino,
          diferencial_usd: diferencialUsd,
          concepto: formTransfer.concepto || 'Transferencia entre cuentas propias',
          fecha: serverTimestamp()
        });

        await updateDoc(doc(db, 'caja', 'saldos'), {
          [formTransfer.cuenta_origen]: increment(-montoSale),
          [formTransfer.cuenta_destino]: increment(montoLlega),
          updated_at: new Date()
        });

        setFormTransfer({ cuenta_origen: 'binance', cuenta_destino: 'efectivo', monto_origen: '', monto_destino: '', tasa_cambio: '', concepto: '' });
        alert("✅ Transferencia interna realizada.");
      }
      else if (tipoOperacion === 'reembolso') {
        if (!formReembolso.monto || !formReembolso.concepto) throw new Error("Completa todos los campos requeridos.");
        const montoNum = parseDecimalInput(formReembolso.monto);
        if (montoNum <= 0) throw new Error("Monto inválido");

        const cuentaSeleccionada = todasCuentas.find(c => c.key === formReembolso.cuenta_destino);
        const esBs = cuentaSeleccionada?.moneda === 'BS';
        const tasaUsada = esBs ? (parseTasaInput(formReembolso.tasa) || tasaCambio) : 1;
        const montoUsd = esBs ? montoNum / tasaUsada : montoNum;

        const reembRef = await addDoc(collection(db, 'reembolsos'), {
          categoria: formReembolso.categoria,
          concepto: formReembolso.concepto,
          monto: montoUsd,
          monto_original: montoNum,
          moneda_original: esBs ? 'BS' : 'USD',
          tasa_cambio: esBs ? tasaUsada : null,
          cuenta_destino: formReembolso.cuenta_destino,
          fecha: serverTimestamp()
        });

        if (formReembolso.cuenta_destino) {
          await updateDoc(doc(db, 'caja', 'saldos'), {
            [formReembolso.cuenta_destino]: increment(montoNum),
            updated_at: new Date()
          });
        }

        if (esBs) {
          await registrarSpreadBs({
            montoBs: montoNum,
            tasaUsada,
            tasaGlobal: tasaCambio,
            direccion: 'entrada',
            concepto: `Spread reembolso: ${formReembolso.concepto}`,
            origen: 'movimientos_reembolso',
            referenciaId: reembRef.id,
          });
        }
        setFormReembolso({ categoria: 'reembolso', concepto: '', monto: '', cuenta_destino: 'paypal', tasa: '' });
        alert("✅ Reembolso registrado.");
      }
    } catch (err) {
      console.error(err);
      alert("Error: " + err.message);
    }
    setSaving(false);
  };

  // --- BORRADO CON ROLLBACK EN CAJA ---
  const handleConfirmDelete = async () => {
    const { item } = deleteModal;
    if (!item) return;

    if (esPeriodoCerrado(item.fecha, periodosCerradosSet)) {
      alert('Este movimiento pertenece a un mes cerrado y no puede eliminarse. Registra el ajuste en el mes en curso.');
      setDeleteModal({ open: false, item: null, processing: false });
      return;
    }

    // Los ajustes manuales de caja se administran desde ResumenCaja / PanelPrincipal
    if (item.tipo_mov === 'ajuste') {
      setDeleteModal({ open: false, item: null, processing: false });
      return;
    }

    setDeleteModal(p => ({ ...p, processing: true }));

    try {
      const compensarSpreadBorrado = async (mov, direccionReversion) => {
        if (mov.moneda_original !== 'BS') return;
        const montoBs = Number(mov.monto_original) || 0;
        const tasaHist = Number(mov.tasa_cambio) || (Number(mov.monto) > 0 ? montoBs / Number(mov.monto) : 0);
        if (montoBs > 0 && tasaHist > 0 && tasaCambio > 0) {
          await registrarSpreadBs({
            montoBs,
            tasaUsada: tasaHist,
            tasaGlobal: tasaCambio,
            direccion: direccionReversion,
            concepto: `Compensación spread al eliminar: ${mov.concepto || mov.tipo_mov}`,
            origen: `eliminar_${mov.tipo_mov}`,
            referenciaId: mov.id,
          });
        }
      };

      if (item.tipo_mov === 'gasto_op') {
        if (item.metodo_pago && (item.monto || item.monto_original)) {
          const montoReintegrar = item.moneda_original === 'BS'
            ? Number(item.monto_original || item.monto || 0)
            : Number(item.monto || item.monto_original || 0);
          await updateDoc(doc(db, 'caja', 'saldos'), {
            [item.metodo_pago]: increment(montoReintegrar),
            updated_at: new Date()
          });
          await compensarSpreadBorrado(item, 'entrada');
        }
        await deleteDoc(doc(db, 'gastos_operativos', item.id));

        // Si era un gasto postventa vinculado desde GastosAdicionalesModal, sincronizar la ficha del equipo
        if (item.movimiento_gasto_id && (item.laptop_id || item.componente_id)) {
          try {
            const colName = item.componente_id ? 'componentes' : 'laptops';
            const eqId = item.componente_id || item.laptop_id;
            const eqRef = doc(db, colName, eqId);
            const eqSnap = await getDoc(eqRef);
            if (eqSnap.exists()) {
              const eqData = eqSnap.data();
              const restantes = (Array.isArray(eqData.gastos_extra) ? eqData.gastos_extra : [])
                .filter(g => g.gasto_operativo_id !== item.id && g.id !== item.movimiento_gasto_id);
              const totalExtraNuevo = restantes.reduce((acc, g) => acc + (Number(g.monto_usd) || 0), 0);
              const nuevoCostoTotal = getCostoBaseConComision(eqData) + totalExtraNuevo + getLegadosExtrasUsd(eqData);
              await updateDoc(eqRef, {
                gastos_extra: restantes,
                gastos_extra_total_usd: totalExtraNuevo,
                costo_total: Math.round(nuevoCostoTotal * 100) / 100,
                ganancia_estimada: Math.round(((Number(eqData.precio) || 0) - nuevoCostoTotal) * 100) / 100,
                ...(item.componente_id ? { updated_at: serverTimestamp() } : { updated_at_laptop: serverTimestamp() }),
              });
            }
          } catch (syncErr) {
            console.error('Error sincronizando equipo tras borrar gasto postventa:', syncErr);
          }
        }
      } else if (item.tipo_mov === 'retiro') {
        const cuenta = item.cuenta_salida || item.metodo_pago;
        if (cuenta && (item.monto || item.monto_original)) {
          const montoReintegrar = item.moneda_original === 'BS'
            ? Number(item.monto_original || item.monto || 0)
            : Number(item.monto || item.monto_original || 0);
          await updateDoc(doc(db, 'caja', 'saldos'), {
            [cuenta]: increment(montoReintegrar),
            updated_at: new Date()
          });
          await compensarSpreadBorrado(item, 'entrada');
        }
        await deleteDoc(doc(db, 'gastos_personales', item.id));
      } else if (item.tipo_mov === 'aporte_capital') {
        const cuenta = item.cuenta_destino || item.metodo_pago;
        if (cuenta && (item.monto || item.monto_original)) {
          const montoReversar = item.moneda_original === 'BS'
            ? Number(item.monto_original || item.monto || 0)
            : Number(item.monto || item.monto_original || 0);
          await updateDoc(doc(db, 'caja', 'saldos'), {
            [cuenta]: increment(-montoReversar),
            updated_at: new Date()
          });
          await compensarSpreadBorrado(item, 'salida');
        }
        await deleteDoc(doc(db, 'aportes_socios', item.id));
      } else if (item.tipo_mov === 'transferencia') {
        if (item.cuenta_origen && item.cuenta_destino) {
          await updateDoc(doc(db, 'caja', 'saldos'), {
            [item.cuenta_origen]: increment(Number(item.monto_origen || 0)),
            [item.cuenta_destino]: increment(-Number(item.monto_destino || item.monto_origen || 0)),
            updated_at: new Date()
          });
        }
        await deleteDoc(doc(db, 'transferencias_internas', item.id));
      } else if (item.tipo_mov === 'reembolso') {
        if (item.cuenta_destino && (item.monto || item.monto_original)) {
          const montoReversar = item.moneda_original === 'BS'
            ? Number(item.monto_original || item.monto || 0)
            : Number(item.monto || item.monto_original || 0);
          await updateDoc(doc(db, 'caja', 'saldos'), {
            [item.cuenta_destino]: increment(-montoReversar),
            updated_at: new Date()
          });
          await compensarSpreadBorrado(item, 'salida');
        }
        await deleteDoc(doc(db, 'reembolsos', item.id));
      } else if (item.tipo_mov === 'compra_inventario') {
        if (item.metodo_pago && (item.monto || item.monto_original)) {
          const montoReintegro = item.moneda_original === 'BS'
            ? Number(item.monto_original || item.monto || 0)
            : Number(item.monto || item.monto_original || 0);
          await updateDoc(doc(db, 'caja', 'saldos'), {
            [item.metodo_pago]: increment(montoReintegro),
            updated_at: new Date()
          });
          await compensarSpreadBorrado(item, 'entrada');
        }
        await deleteDoc(doc(db, 'compras_inventario', item.id));

        // Sincronizar laptop: quitar el gasto extra vinculado y recalcular costo total
        if (item.laptop_id) {
          try {
            const lapRef = doc(db, 'laptops', item.laptop_id);
            const lapSnap = await getDoc(lapRef);
            if (lapSnap.exists()) {
              const lapData = lapSnap.data();
              const restantes = (Array.isArray(lapData.gastos_extra) ? lapData.gastos_extra : [])
                .filter(g => g.movimiento_id !== item.id);
              const totalExtraNuevo = restantes.reduce((acc, g) => acc + (Number(g.monto_usd) || 0), 0);
              const nuevoCostoTotal = getCostoBaseConComision(lapData) + totalExtraNuevo + getLegadosExtrasUsd(lapData);
              await updateDoc(lapRef, {
                gastos_extra: restantes,
                gastos_extra_total_usd: totalExtraNuevo,
                costo_total: Math.round(nuevoCostoTotal * 100) / 100,
                ganancia_estimada: Math.round(((Number(lapData.precio) || 0) - nuevoCostoTotal) * 100) / 100,
                updated_at_laptop: serverTimestamp(),
              });
              // Si la laptop ya fue vendida, el dinero volvió a caja sin afectar inventario activo ni ventas:
              // compensar 50/50 en patrimonio para mantener la conciliación en $0.00.
              if (!['Disponible', 'Coming soon'].includes(lapData.disponibilidad) && Number(item.monto) > 0) {
                await registrarAjustePatrimonio({
                  diferenciaUsd: Number(item.monto),
                  tipo: 'reversion_gasto_vendido',
                  concepto: `Reversión gasto en equipo ya vendido: ${item.concepto || lapData.modelo || ''}`,
                  origen: 'eliminar_compra_inventario',
                  referenciaId: item.id,
                });
              }
            }
          } catch (syncErr) {
            console.error('Error sincronizando laptop tras borrado:', syncErr);
          }
        } else if (item.componente_id) {
          try {
            const compRef = doc(db, 'componentes', item.componente_id);
            const compSnap = await getDoc(compRef);
            if (compSnap.exists()) {
              const compData = compSnap.data();
              const restantes = (Array.isArray(compData.gastos_extra) ? compData.gastos_extra : [])
                .filter(g => g.movimiento_id !== item.id);
              const totalExtraNuevo = restantes.reduce((acc, g) => acc + (Number(g.monto_usd) || 0), 0);
              const nuevoCostoTotal = getCostoBaseConComision(compData) + totalExtraNuevo + getLegadosExtrasUsd(compData);
              await updateDoc(compRef, {
                gastos_extra: restantes,
                gastos_extra_total_usd: totalExtraNuevo,
                costo_total: Math.round(nuevoCostoTotal * 100) / 100,
                ganancia_estimada: Math.round(((Number(compData.precio) || 0) - nuevoCostoTotal) * 100) / 100,
                updated_at: serverTimestamp(),
              });
              if (!['Disponible', 'Coming soon'].includes(compData.disponibilidad) && Number(item.monto) > 0) {
                await registrarAjustePatrimonio({
                  diferenciaUsd: Number(item.monto),
                  tipo: 'reversion_gasto_vendido',
                  concepto: `Reversión gasto en componente ya vendido: ${item.concepto || compData.nombre || ''}`,
                  origen: 'eliminar_compra_inventario',
                  referenciaId: item.id,
                });
              }
            }
          } catch (syncErr) {
            console.error('Error sincronizando componente tras borrado:', syncErr);
          }
        }
      } else if (item.tipo_mov === 'venta') {
        // Rollback seguro por cuenta individual (nunca escribir claves compuestas con coma en caja/saldos)
        const cajaUpdates = { updated_at: new Date() };
        let revertidoPorDetalle = false;

        if (item.id_venta_detalle) {
          try {
            const vSnap = await getDoc(doc(db, 'ventas', item.id_venta_detalle));
            if (vSnap.exists() && Array.isArray(vSnap.data().metodos_pago) && vSnap.data().metodos_pago.length > 0) {
              for (const pago of vSnap.data().metodos_pago) {
                const cuenta = pago.cuentaKey || pago.metodo;
                if (!cuenta || cuenta.includes(',')) continue;
                const cuentaObj = todasCuentas.find(c => c.key === cuenta);
                const esBs = cuentaObj ? cuentaObj.moneda === 'BS' : pago.moneda === 'BS';
                const val = esBs ? Number(pago.monto || 0) : Number(pago.montoUSD || pago.monto || 0);
                if (val > 0) {
                  cajaUpdates[cuenta] = increment(-val);
                  revertidoPorDetalle = true;
                }
              }
            }
          } catch (e) { console.warn('Error leyendo venta detalle para rollback:', e); }
        }

        if (!revertidoPorDetalle && item.metodo_pago && !String(item.metodo_pago).includes(',') && (item.monto || item.monto_original)) {
          const montoReintegrar = item.moneda_original === 'BS'
            ? Number(item.monto_original || item.monto || 0)
            : Number(item.monto || item.monto_original || 0);
          cajaUpdates[item.metodo_pago] = increment(-montoReintegrar);
          await compensarSpreadBorrado(item, 'salida');
        }

        if (item.costo_origen === 'cuenta' && item.cuenta_costo && Number(item.costo_usd) > 0) {
          const cuentaCostoObj = todasCuentas.find(c => c.key === item.cuenta_costo);
          const costoVal = cuentaCostoObj?.moneda === 'BS' && tasaCambio > 0
            ? Number(item.costo_usd) * tasaCambio
            : Number(item.costo_usd);
          cajaUpdates[item.cuenta_costo] = increment(costoVal);
        }

        if (Object.keys(cajaUpdates).length > 1) {
          await updateDoc(doc(db, 'caja', 'saldos'), cajaUpdates);
        }
        if (item.id_venta_detalle) {
          await deleteDoc(doc(db, 'ventas', item.id_venta_detalle));
        }
        await deleteDoc(doc(db, 'historico_ingresos', item.id));
      }

      setDeleteModal({ open: false, item: null, processing: false });
      alert("Movimiento eliminado y caja re-balanceada.");
    } catch (err) {
      console.error(err);
      alert("Error al eliminar: " + err.message);
      setDeleteModal(p => ({ ...p, processing: false }));
    }
  };

  // --- MOVIMIENTOS COMBINADOS Y FILTRADOS ---
  const movimientosBase = useMemo(() => [
    ...gastosOp,
    ...gastosPers,
    ...transferencias,
    ...reembolsos,
    ...comprasInventario,
    ...aportesSocios,
    ...ingresos
  ], [gastosOp, gastosPers, transferencias, reembolsos, comprasInventario, aportesSocios, ingresos]);

  // Los ajustes manuales de la cuenta seleccionada se muestran como movimientos.
  const ajustesComoMovimiento = useMemo(() => {
    if (filtroCuenta === 'todas') return [];
    return ajustesCaja
      .filter(a => a.cuenta_key === filtroCuenta)
      .map(a => ({
        id: `ajuste_${a.id}`,
        coleccion: 'auditoria_caja',
        tipo_mov: 'ajuste',
        fecha: a.fecha,
        concepto: a.motivo || 'Ajuste manual de saldo',
        cuenta_key: a.cuenta_key,
        cuenta_label: a.cuenta_label,
        monto: toNum(a.diferencia),
        diferencia: toNum(a.diferencia),
        saldo_anterior: a.saldo_anterior,
        saldo_nuevo: a.saldo_nuevo,
        ajustador: a.ajustador,
        es_ajuste: true
      }));
  }, [ajustesCaja, filtroCuenta]);

  const todosMovimientos = [
    ...movimientosBase,
    ...ajustesComoMovimiento,
    ...ajustesPatrimonio
  ].filter(m => {
    if (filtroTipo === 'gasto_op' && m.tipo_mov !== 'gasto_op') return false;
    if (filtroTipo === 'compra_inventario' && m.tipo_mov !== 'compra_inventario') return false;
    if (filtroTipo === 'retiro_ysmael' && (m.tipo_mov !== 'retiro' || m.socio !== 'ysmael')) return false;
    if (filtroTipo === 'retiro_victor' && (m.tipo_mov !== 'retiro' || m.socio !== 'victor')) return false;
    if (filtroTipo === 'aporte_capital' && m.tipo_mov !== 'aporte_capital') return false;
    if (filtroTipo === 'transferencia' && m.tipo_mov !== 'transferencia') return false;
    if (filtroTipo === 'reembolso' && m.tipo_mov !== 'reembolso') return false;
    if (filtroTipo === 'venta' && m.tipo_mov !== 'venta') return false;
    if (filtroTipo === 'ajuste_patrimonio' && m.tipo_mov !== 'ajuste_patrimonio') return false;

    if (filtroCuenta !== 'todas' && !movimientoInvolucraCuenta(m, filtroCuenta)) return false;

    if (busqueda.trim()) {
      const q = busqueda.toLowerCase();
      const txtConcepto = (m.concepto || '').toLowerCase();
      const txtCat = `${m.categoria || ''} ${m.tipo_mov === 'gasto_op' ? getCategoriaLabel(m.categoria) : ''}`.toLowerCase();
      const txtSocio = (m.socio || '').toLowerCase();
      const txtCuentas = `${m.cuenta_origen || ''} ${m.cuenta_destino || ''} ${m.metodo_pago || ''}`.toLowerCase();
      return txtConcepto.includes(q) || txtCat.includes(q) || txtSocio.includes(q) || txtCuentas.includes(q);
    }
    return true;
  }).sort((a, b) => {
    const fA = a.fecha?.toDate ? a.fecha.toDate().getTime() : 0;
    const fB = b.fecha?.toDate ? b.fecha.toDate().getTime() : 0;
    return (fB - fA) || String(b.id).localeCompare(String(a.id));
  });

  // --- RASTREO DE SALDO POR CUENTA (ESTADO DE CUENTA) ---
  const cuentaFiltro = useMemo(
    () => todasCuentas.find(c => c.key === filtroCuenta) || null,
    [todasCuentas, filtroCuenta]
  );
  const monedaFiltro = cuentaFiltro?.moneda || 'USD';

  const aperturaRastreo = saldos?._rastreo_saldos || null;
  const fechaAperturaMs = aperturaRastreo?.fecha ? timestampToMs(aperturaRastreo.fecha) : null;
  const fechaAperturaStr = fechaAperturaMs
    ? new Date(fechaAperturaMs).toLocaleString('es-ES', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : null;

  const saldoRastreo = useMemo(() => {
    if (filtroCuenta === 'todas') return null;
    if (!fechaAperturaMs) return null;

    const eventos = [];

    // Movimientos que involucran la cuenta
    movimientosBase.forEach(m => {
      if (!movimientoInvolucraCuenta(m, filtroCuenta)) return;
      eventos.push({
        id: m.id,
        fechaMs: timestampToMs(m.fecha),
        delta: deltaCuenta(m, filtroCuenta, monedaFiltro)
      });
    });

    // Ajustes manuales auditados de la cuenta
    ajustesCaja.forEach(a => {
      if (a.cuenta_key !== filtroCuenta) return;
      eventos.push({
        id: `ajuste_${a.id}`,
        fechaMs: timestampToMs(a.fecha),
        delta: toNum(a.diferencia)
      });
    });

    eventos.sort((a, b) => a.fechaMs - b.fechaMs || String(a.id).localeCompare(String(b.id)));

    // Solo se rastrean los movimientos posteriores a la apertura
    const postApertura = eventos.filter(e => e.fechaMs >= fechaAperturaMs);
    const netoPost = postApertura.reduce((acc, e) => acc + toNum(e.delta), 0);

    const saldoActualCaja = toNum(saldos?.[filtroCuenta]);
    const saldoSnapshot = saldos?._rastreo_saldos?.saldos?.[filtroCuenta];

    // Si la cuenta no estaba en la apertura (creada después), se ancla con el saldo actual.
    const apertura = (saldoSnapshot === undefined || saldoSnapshot === null)
      ? (saldoActualCaja - netoPost)
      : toNum(saldoSnapshot);

    const { porMovimiento, saldoFinal, neto } = construirSerieSaldos(postApertura, apertura);

    return {
      porMovimiento,
      apertura,
      saldoFinal,
      neto,
      saldoActualCaja,
      diferencia: Math.round((saldoActualCaja - saldoFinal) * 100) / 100,
      totalEventos: postApertura.length
    };
  }, [filtroCuenta, movimientosBase, ajustesCaja, saldos, fechaAperturaMs, monedaFiltro]);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      
      {/* FORMULARIO UNIFICADO DE MOVIMIENTOS */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6 space-y-5 overflow-hidden">
        <div className="flex flex-col gap-3.5 pb-4 border-b border-slate-100">
          <div className="min-w-0">
            <h3 className="text-lg font-black text-slate-800 flex items-center gap-2">
              <PlusCircle className="w-5 h-5 text-brand-600 shrink-0" />
              <span>Nuevo Movimiento</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Registra gastos operativos, retiros o transferencias entre tus cuentas
            </p>
          </div>

          {/* SELECTOR DE TIPO (PILLS) - Responsive grid en móvil y barra flexible sin desborde en tablet/PC */}
          <div
            role="tablist"
            aria-label="Tipo de movimiento"
            className="w-full max-w-full bg-slate-100 p-1.5 rounded-xl grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap"
          >
            {[
              { id: 'gasto_op', label: 'Gasto Operativo', icon: TrendingDown, activeClass: 'bg-orange-600 text-white shadow-sm' },
              { id: 'retiro', label: 'Retiro Socio', icon: Users, activeClass: 'bg-red-600 text-white shadow-sm' },
              { id: 'aporte_capital', label: 'Aporte Capital', icon: PlusCircle, activeClass: 'bg-blue-600 text-white shadow-sm' },
              { id: 'transferencia', label: 'Transferencia', icon: ArrowRightLeft, activeClass: 'bg-indigo-600 text-white shadow-sm' },
              { id: 'reembolso', label: 'Reembolso', icon: RefreshCw, activeClass: 'bg-emerald-600 text-white shadow-sm', fullRowOnMobile: true },
            ].map(({ id, label, icon: Icon, activeClass, fullRowOnMobile }) => {
              const isActive = tipoOperacion === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setTipoOperacion(id)}
                  className={`min-h-[44px] sm:min-h-[38px] px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-[11px] min-[375px]:text-xs font-bold leading-tight transition-all duration-150 flex items-center justify-center gap-1.5 min-w-0 sm:flex-1 sm:min-w-[136px] cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1 ${
                    fullRowOnMobile ? 'col-span-2 sm:col-span-1' : ''
                  } ${
                    isActive
                      ? activeClass
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/70 dark:hover:text-white dark:hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          
          {/* CAMPOS: GASTO OPERATIVO */}
          {tipoOperacion === 'gasto_op' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-bold text-slate-700">Categoría</label>
                  <button
                    type="button"
                    onClick={() => setShowCategoriasModal(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-600 hover:text-brand-700 cursor-pointer"
                    title="Configurar categorías de gastos operativos"
                  >
                    <Settings2 className="w-3 h-3" />
                    Configurar
                  </button>
                </div>
                <select
                  value={formGasto.categoria}
                  onChange={e => {
                    const nextCat = e.target.value;
                    setFormGasto(p => ({ ...p, categoria: nextCat }));
                    if (esGasolina(nextCat)) {
                      setShowGasolinaModal(true);
                    }
                  }}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-brand-500 bg-white"
                >
                  {categoriasGastos.map(cat => (
                    <option key={cat.key} value={cat.key}>{cat.label}</option>
                  ))}
                </select>
                {esGasolina(formGasto.categoria) && (
                  <button
                    type="button"
                    onClick={() => setShowGasolinaModal(true)}
                    className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-orange-600 hover:text-orange-700 cursor-pointer"
                  >
                    <Fuel className="w-3 h-3" />
                    Abrir división de gasolina (Gasto Op. / Retiro Ysmael)
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Concepto</label>
                <input
                  type="text"
                  placeholder="Ej: Meta Ads quincena..."
                  value={formGasto.concepto}
                  onChange={e => setFormGasto(p => ({ ...p, concepto: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-brand-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Monto ({esFormGastoBs ? 'Bs' : 'USD'})</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 text-xs font-bold">{esFormGastoBs ? 'Bs' : '$'}</span>
                  <input
                    type="number" step="0.01" min="0.01"
                    placeholder="0.00"
                    value={formGasto.monto}
                    onChange={e => setFormGasto(p => ({ ...p, monto: e.target.value }))}
                    className="w-full pl-7 pr-3 py-2 border border-slate-300 rounded-lg text-sm font-bold focus:ring-2 focus:ring-brand-500"
                    required
                  />
                </div>
              </div>

              {esFormGastoBs && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tasa de cambio (Bs/$)</label>
                  <div className="flex gap-2">
                    <input
                      type="text" inputMode="decimal"
                      placeholder={formatearDecimalInput(tasaCambio)}
                      value={formGasto.tasa}
                      onChange={e => setFormGasto(p => ({ ...p, tasa: e.target.value }))}
                      className="w-full min-w-0 flex-1 pl-3 pr-3 py-2 border border-slate-300 rounded-lg text-sm font-bold focus:ring-2 focus:ring-brand-500"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setFormGasto(p => ({ ...p, tasa: formatearDecimalInput(tasaCambio) }))}
                      title={`Usar la tasa guardada: Bs ${formatearDecimalInput(tasaCambio)}`}
                      className="shrink-0 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg whitespace-nowrap"
                    >
                      Usar guardada
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Descontar de cuenta</label>
                <select
                  value={formGasto.metodo_pago}
                  onChange={e => setFormGasto(p => ({ ...p, metodo_pago: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-brand-500 bg-white font-medium"
                >
                  {renderAccountOptions(true, "No descontar (Manual)")}
                </select>
              </div>
            </div>
          )}

          {/* CAMPOS: RETIRO SOCIO */}
          {tipoOperacion === 'retiro' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Socio que retira</label>
                <div className="flex gap-2">
                  {['ysmael', 'victor'].map(s => (
                    <label key={s} className={`flex-1 py-1.5 text-center rounded-lg border-2 cursor-pointer font-bold capitalize text-xs transition-colors ${
                      formRetiro.socio === s ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-500'
                    }`}>
                      <input
                        type="radio" value={s}
                        checked={formRetiro.socio === s}
                        onChange={() => setFormRetiro(p => ({ ...p, socio: s }))}
                        className="hidden"
                      />
                      {s}
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Concepto</label>
                <input
                  type="text"
                  placeholder="Ej: Adelanto quincena, tarjeta..."
                  value={formRetiro.concepto}
                  onChange={e => setFormRetiro(p => ({ ...p, concepto: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-brand-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Monto ({esFormRetiroBs ? 'Bs' : 'USD'})</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 text-xs font-bold">{esFormRetiroBs ? 'Bs' : '$'}</span>
                  <input
                    type="number" step="0.01" min="0.01"
                    placeholder="0.00"
                    value={formRetiro.monto}
                    onChange={e => setFormRetiro(p => ({ ...p, monto: e.target.value }))}
                    className="w-full pl-7 pr-3 py-2 border border-slate-300 rounded-lg text-sm font-bold focus:ring-2 focus:ring-brand-500"
                    required
                  />
                </div>
              </div>

              {esFormRetiroBs && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tasa de cambio (Bs/$)</label>
                  <div className="flex gap-2">
                    <input
                      type="text" inputMode="decimal"
                      placeholder={formatearDecimalInput(tasaCambio)}
                      value={formRetiro.tasa}
                      onChange={e => setFormRetiro(p => ({ ...p, tasa: e.target.value }))}
                      className="w-full min-w-0 flex-1 pl-3 pr-3 py-2 border border-slate-300 rounded-lg text-sm font-bold focus:ring-2 focus:ring-brand-500"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setFormRetiro(p => ({ ...p, tasa: formatearDecimalInput(tasaCambio) }))}
                      title={`Usar la tasa guardada: Bs ${formatearDecimalInput(tasaCambio)}`}
                      className="shrink-0 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg whitespace-nowrap"
                    >
                      Usar guardada
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Cuenta de salida</label>
                <select
                  value={formRetiro.cuenta_salida}
                  onChange={e => setFormRetiro(p => ({ ...p, cuenta_salida: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-brand-500 bg-white font-medium"
                >
                  {renderAccountOptions()}
                </select>
              </div>
            </div>
          )}

          {/* CAMPOS: APORTE CAPITAL */}
          {tipoOperacion === 'aporte_capital' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Socio que aporta</label>
                <div className="flex gap-2">
                  {['ysmael', 'victor'].map(s => (
                    <label key={s} className={`flex-1 py-1.5 text-center rounded-lg border-2 cursor-pointer font-bold capitalize text-xs transition-colors ${
                      formAporte.socio === s ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-500'
                    }`}>
                      <input
                        type="radio" value={s}
                        checked={formAporte.socio === s}
                        onChange={() => setFormAporte(p => ({ ...p, socio: s }))}
                        className="hidden"
                      />
                      {s}
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Concepto / Observación</label>
                <input
                  type="text"
                  placeholder="Ej: Inyección capital externo, fondo personal..."
                  value={formAporte.concepto}
                  onChange={e => setFormAporte(p => ({ ...p, concepto: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-brand-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Monto ({esFormAporteBs ? 'Bs' : 'USD'})</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 text-xs font-bold">{esFormAporteBs ? 'Bs' : '$'}</span>
                  <input
                    type="number" step="0.01" min="0.01"
                    placeholder="0.00"
                    value={formAporte.monto}
                    onChange={e => setFormAporte(p => ({ ...p, monto: e.target.value }))}
                    className="w-full pl-7 pr-3 py-2 border border-slate-300 rounded-lg text-sm font-bold focus:ring-2 focus:ring-brand-500"
                    required
                  />
                </div>
              </div>

              {esFormAporteBs && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tasa de cambio (Bs/$)</label>
                  <div className="flex gap-2">
                    <input
                      type="text" inputMode="decimal"
                      placeholder={formatearDecimalInput(tasaCambio)}
                      value={formAporte.tasa}
                      onChange={e => setFormAporte(p => ({ ...p, tasa: e.target.value }))}
                      className="w-full min-w-0 flex-1 pl-3 pr-3 py-2 border border-slate-300 rounded-lg text-sm font-bold focus:ring-2 focus:ring-brand-500"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setFormAporte(p => ({ ...p, tasa: formatearDecimalInput(tasaCambio) }))}
                      title={`Usar la tasa guardada: Bs ${formatearDecimalInput(tasaCambio)}`}
                      className="shrink-0 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg whitespace-nowrap"
                    >
                      Usar guardada
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Cuenta de entrada (Destino)</label>
                <select
                  value={formAporte.cuenta_destino}
                  onChange={e => setFormAporte(p => ({ ...p, cuenta_destino: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-brand-500 bg-white font-medium"
                >
                  {renderAccountOptions()}
                </select>
              </div>
            </div>
          )}

          {/* CAMPOS: TRANSFERENCIA */}
          {tipoOperacion === 'transferencia' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Cuenta Origen (Sale)</label>
                <select
                  value={formTransfer.cuenta_origen}
                  onChange={e => setFormTransfer(p => ({ ...p, cuenta_origen: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-brand-500 bg-white font-medium"
                >
                  {renderAccountOptions()}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Cuenta Destino (Entra)</label>
                <select
                  value={formTransfer.cuenta_destino}
                  onChange={e => setFormTransfer(p => ({ ...p, cuenta_destino: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-brand-500 bg-white font-medium"
                >
                  {renderAccountOptions()}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Monto que sale ({monedaTransOrigen})</label>
                <input
                  type="number" step="0.01" min="0.01"
                  placeholder="0.00"
                  value={formTransfer.monto_origen}
                  onChange={handleTransOrigenChange}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-brand-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Monto que llega ({monedaTransDestino})</label>
                <input
                  type="number" step="0.01" min="0.01"
                  placeholder={formTransfer.monto_origen || '0.00'}
                  value={formTransfer.monto_destino}
                  onChange={handleTransDestinoChange}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-brand-500"
                  required
                />
              </div>

              {esCambioDivisa && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tasa real de la operación (Bs/$)</label>
                  <div className="flex gap-2">
                    <input
                      type="text" inputMode="decimal"
                      placeholder={formatearDecimalInput(tasaCambio)}
                      value={formTransfer.tasa_cambio}
                      onChange={handleTransTasaChange}
                      className="w-full min-w-0 flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-brand-500"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setFormTransfer(p => ({ ...p, tasa_cambio: formatearDecimalInput(tasaCambio) }))}
                      title={`Usar la tasa guardada: Bs ${formatearDecimalInput(tasaCambio)}`}
                      className="shrink-0 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg whitespace-nowrap"
                    >
                      Usar guardada
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* CAMPOS: REEMBOLSO */}
          {tipoOperacion === 'reembolso' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Concepto</label>
                <input
                  type="text"
                  placeholder="Ej: Devolución de envío, reembolso parcial..."
                  value={formReembolso.concepto}
                  onChange={e => setFormReembolso(p => ({ ...p, concepto: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-brand-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Monto devuelto ({esFormReembolsoBs ? 'Bs' : 'USD'})</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 text-xs font-bold">{esFormReembolsoBs ? 'Bs' : '$'}</span>
                  <input
                    type="number" step="0.01" min="0.01"
                    placeholder="0.00"
                    value={formReembolso.monto}
                    onChange={e => setFormReembolso(p => ({ ...p, monto: e.target.value }))}
                    className="w-full pl-7 pr-3 py-2 border border-slate-300 rounded-lg text-sm font-bold focus:ring-2 focus:ring-brand-500"
                    required
                  />
                </div>
              </div>

              {esFormReembolsoBs && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tasa de cambio (Bs/$)</label>
                  <div className="flex gap-2">
                    <input
                      type="text" inputMode="decimal"
                      placeholder={formatearDecimalInput(tasaCambio)}
                      value={formReembolso.tasa}
                      onChange={e => setFormReembolso(p => ({ ...p, tasa: e.target.value }))}
                      className="w-full min-w-0 flex-1 pl-3 pr-3 py-2 border border-slate-300 rounded-lg text-sm font-bold focus:ring-2 focus:ring-brand-500"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setFormReembolso(p => ({ ...p, tasa: formatearDecimalInput(tasaCambio) }))}
                      title={`Usar la tasa guardada: Bs ${formatearDecimalInput(tasaCambio)}`}
                      className="shrink-0 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg whitespace-nowrap"
                    >
                      Usar guardada
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Cuenta de entrada (Destino)</label>
                <select
                  value={formReembolso.cuenta_destino}
                  onChange={e => setFormReembolso(p => ({ ...p, cuenta_destino: e.target.value }))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-brand-500 bg-white font-medium"
                >
                  {renderAccountOptions()}
                </select>
              </div>
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 bg-brand-600 hover:bg-brand-700 text-white font-bold px-6 py-2.5 rounded-xl text-sm transition-colors shadow-sm disabled:opacity-50"
            >
              {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <PlusCircle className="w-4 h-4" />}
              {saving ? 'Guardando...' : 'Registrar Movimiento'}
            </button>
          </div>
        </form>
      </div>

      {/* TABLA HISTORIAL DE MOVIMIENTOS POST-CORTE */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-3.5 sm:p-5 border-b border-slate-100 dark:border-gray-800 flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Filter className="w-5 h-5 text-slate-400 shrink-0" />
              <h3 className="font-bold text-slate-800 dark:text-white text-base truncate">Historial de Movimientos</h3>
              <span className="text-xs bg-slate-100 dark:bg-gray-800 text-slate-600 dark:text-white px-2 py-0.5 rounded-full font-bold shrink-0">
                {todosMovimientos.length}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
            {/* Buscador + Botón Filtros móvil */}
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-60">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Buscar por concepto o socio..."
                  value={busqueda}
                  onChange={e => setBusqueda(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-brand-500"
                />
              </div>

              <button
                type="button"
                onClick={() => setShowMobileFilters(prev => !prev)}
                className={`sm:hidden min-h-[42px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                  showMobileFilters || filtroCuenta !== 'todas' || filtroTipo !== 'todos'
                    ? 'bg-brand-600 text-white border-brand-600'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>Filtros</span>
                {((filtroCuenta !== 'todas' ? 1 : 0) + (filtroTipo !== 'todos' ? 1 : 0)) > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-extrabold rounded-full bg-white/20 text-white">
                    {(filtroCuenta !== 'todas' ? 1 : 0) + (filtroTipo !== 'todos' ? 1 : 0)}
                  </span>
                )}
              </button>
            </div>

            <div className={`${showMobileFilters ? 'grid' : 'hidden'} sm:contents grid-cols-1 gap-2`}>
              {/* Selector filtro por cuenta */}
              <select
                value={filtroCuenta}
                onChange={e => setFiltroCuenta(e.target.value)}
                className="w-full sm:w-auto border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold focus:ring-2 focus:ring-brand-500 bg-white"
              >
                <option value="todas">Todas las cuentas</option>
                <optgroup label="Cuentas en Dólares (USD)">
                  {todasCuentas.filter(c => c.moneda !== 'BS').map(c => (
                    <option key={c.key} value={c.key}>{c.label}</option>
                  ))}
                </optgroup>
                <optgroup label="Cuentas en Bolívares (BS)">
                  {todasCuentas.filter(c => c.moneda === 'BS').map(c => (
                    <option key={c.key} value={c.key}>{c.label}</option>
                  ))}
                </optgroup>
              </select>

              {/* Selector filtro tipo */}
              <select
                value={filtroTipo}
                onChange={e => setFiltroTipo(e.target.value)}
                className="w-full sm:w-auto border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold focus:ring-2 focus:ring-brand-500 bg-white"
              >
                <option value="todos">Todos los tipos</option>
                <option value="gasto_op">Gastos Operativos</option>
                <option value="compra_inventario">Compras Inventario</option>
                <option value="reembolso">Reembolsos / Ingresos</option>
                <option value="venta">Ventas</option>
                <option value="retiro_ysmael">Retiros Ysmael</option>
                <option value="retiro_victor">Retiros Víctor</option>
                <option value="aporte_capital">Aportes de Capital</option>
                <option value="transferencia">Transferencias Internas</option>
                <option value="ajuste_patrimonio">Ajustes / Conciliación</option>
              </select>
            </div>
          </div>
        </div>

        {/* Banner informativo de conciliación por cuenta */}
        {filtroCuenta !== 'todas' && (
          (() => {
            const cSel = cuentaFiltro;
            const saldoCuenta = toNum(saldos?.[filtroCuenta]);
            const esBs = cSel?.moneda === 'BS';
            const fmtSaldo = (v) => esBs
              ? `Bs ${toNum(v).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
              : `$${toNum(v).toFixed(2)}`;
            const hayDiferencia = !!saldoRastreo && Math.abs(saldoRastreo.diferencia) > 0.009;
            return (
              <div className="mx-5 my-3 p-3.5 bg-brand-50/80 border border-brand-200 rounded-xl flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-brand-600 animate-pulse shrink-0" />
                  <span className="text-slate-600 font-medium">Conciliando con estado de cuenta:</span>
                  <span className="font-bold text-slate-900 bg-white px-2 py-0.5 rounded-md border border-brand-200 shadow-2xs">
                    {cSel?.label || filtroCuenta} ({cSel?.moneda || 'USD'})
                  </span>

                  {saldoRastreo ? (
                    <>
                      <span className="text-slate-400 hidden sm:inline">•</span>
                      <span className="text-slate-600">
                        Apertura: <strong className="text-slate-900 font-black">{fmtSaldo(saldoRastreo.apertura)}</strong>
                      </span>
                      <span className="text-slate-400 hidden sm:inline">•</span>
                      <span className="text-slate-600">
                        Saldo calculado: <strong className="text-slate-900 font-black">{fmtSaldo(saldoRastreo.saldoFinal)}</strong>
                      </span>
                      <span className="text-slate-400 hidden sm:inline">•</span>
                      <span className="text-slate-600">
                        Saldo en caja: <strong className="text-slate-900 font-black">{fmtSaldo(saldoCuenta)}</strong>
                      </span>
                      {fechaAperturaStr && (
                        <span className="text-slate-400 text-[10px] font-semibold">
                          (rastreo iniciado el {fechaAperturaStr})
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-slate-500 italic">Preparando el seguimiento de saldos de esta cuenta...</span>
                  )}
                </div>

                <div className="flex items-center gap-3 flex-wrap">
                  {hayDiferencia && (
                    <span className="flex items-center gap-1 text-amber-800 bg-amber-100 border border-amber-300 px-2 py-1 rounded-lg font-bold">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      Diferencia sin registrar: {fmtSaldo(saldoRastreo.diferencia)}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setFiltroCuenta('todas')}
                    className="text-brand-700 hover:text-brand-900 font-bold hover:underline flex items-center gap-1 shrink-0 self-start sm:self-auto"
                  >
                    <X className="w-3.5 h-3.5" /> Quitar filtro de cuenta
                  </button>
                </div>
              </div>
            );
          })()
        )}

        {loadingData ? (
          <div className="p-12 text-center text-slate-400 flex items-center justify-center gap-2 text-sm">
            <Loader2 className="w-5 h-5 animate-spin" /> Cargando movimientos...
          </div>
        ) : todosMovimientos.length === 0 ? (
          <div className="p-12 text-center text-slate-400 text-sm">
            No se encontraron movimientos registrados post-corte con los filtros seleccionados.
          </div>
        ) : (
          <>
            {/* Vista Tarjetas Móvil (md:hidden) */}
            <div className="md:hidden">
              <div className="divide-y divide-slate-100 dark:divide-gray-800">
                {todosMovimientos.map(item => {
                  const fechaStr = item.fecha?.toDate
                    ? item.fecha.toDate().toLocaleDateString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
                    : 'Pendiente';
                  const cuentaTexto = item.tipo_mov === 'transferencia'
                    ? `${getCuentaLabel(item.cuenta_origen)} → ${getCuentaLabel(item.cuenta_destino)}`
                    : item.tipo_mov === 'ajuste'
                      ? getCuentaLabel(item.cuenta_key)
                      : item.tipo_mov === 'ajuste_patrimonio'
                        ? 'Patrimonio 50/50 (sin tocar caja)'
                        : getCuentaLabel(item.metodo_pago || item.cuenta_salida || item.cuenta_destino || 'N/A');
                  const saldoFila = filtroCuenta !== 'todas' ? saldoRastreo?.porMovimiento?.[item.id] : undefined;
                  const bloqueado = esPeriodoCerrado(item.fecha, periodosCerradosSet);

                  return (
                    <div key={item.id} className="p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap min-w-0">
                          {item.tipo_mov === 'gasto_op' && (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold bg-orange-100 text-orange-700">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: getCategoriaColor(item.categoria) }}
                              />
                              Gasto Op ({getCategoriaLabel(item.categoria)})
                            </span>
                          )}
                          {item.tipo_mov === 'compra_inventario' && item.categoria === 'envio' && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-cyan-100 text-cyan-700">
                              Envío Equipo
                            </span>
                          )}
                          {item.tipo_mov === 'compra_inventario' && item.categoria === 'gasto_extra' && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-700">
                              Gasto Extra
                            </span>
                          )}
                          {item.tipo_mov === 'compra_inventario' && item.categoria !== 'envio' && item.categoria !== 'gasto_extra' && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-700">
                              Compra Inv
                            </span>
                          )}
                          {item.tipo_mov === 'retiro' && (
                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${item.socio === 'ysmael' ? 'bg-red-100 text-red-700' : 'bg-purple-100 text-purple-700'}`}>
                              Retiro: {item.socio?.toUpperCase()}
                            </span>
                          )}
                          {item.tipo_mov === 'aporte_capital' && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-700">
                              Aporte: {item.socio?.toUpperCase()}
                            </span>
                          )}
                          {item.tipo_mov === 'transferencia' && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-700">
                              Transferencia
                            </span>
                          )}
                          {item.tipo_mov === 'reembolso' && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700">
                              Reembolso
                            </span>
                          )}
                          {item.tipo_mov === 'venta' && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700">
                              Venta
                            </span>
                          )}
                          {item.tipo_mov === 'ajuste' && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                              Ajuste manual
                            </span>
                          )}
                          {item.tipo_mov === 'ajuste_patrimonio' && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-violet-100 text-violet-800">
                              Ajuste Contable
                            </span>
                          )}
                          <span className="text-[11px] text-slate-400 font-medium">{fechaStr}</span>
                        </div>

                        {item.tipo_mov !== 'ajuste' && item.tipo_mov !== 'ajuste_patrimonio' && (
                          bloqueado ? (
                            <span
                              className="w-8 h-8 inline-flex items-center justify-center text-slate-300 dark:text-gray-600 shrink-0"
                              title="Mes cerrado"
                            >
                              <Lock className="w-4 h-4" />
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setDeleteModal({ open: true, item, processing: false })}
                              aria-label="Eliminar movimiento"
                              className="w-9 h-9 -mr-1.5 -mt-1 inline-flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )
                        )}
                      </div>

                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white leading-snug break-words">
                          {item.concepto || 'Sin descripción'}
                        </p>
                        {item.tipo_mov === 'ajuste' && item.ajustador && (
                          <p className="text-[11px] font-semibold text-slate-400 mt-0.5">
                            Realizado por {item.ajustador}
                          </p>
                        )}
                        <p className="text-xs text-slate-500 mt-0.5">{cuentaTexto}</p>
                      </div>

                      <div className="pt-2 border-t border-slate-100 dark:border-gray-800 flex items-end justify-between gap-2 flex-wrap">
                        <div className="font-black text-sm tabular-nums">
                          {item.tipo_mov === 'gasto_op' && !item.es_ingreso && (
                            <span className="text-orange-600">
                              {item.moneda_original === 'BS'
                                ? `-Bs ${Number(item.monto_original).toFixed(2)}${item.monto ? ` (≈$${Number(item.monto).toFixed(2)})` : ''}`
                                : `-$${Number(item.monto).toFixed(2)}`}
                            </span>
                          )}
                          {item.tipo_mov === 'gasto_op' && item.es_ingreso && (
                            <span className="text-emerald-600">+${Number(item.monto).toFixed(2)}</span>
                          )}
                          {item.tipo_mov === 'retiro' && (
                            <span className="text-red-600">
                              {item.moneda_original === 'BS'
                                ? `-Bs ${Number(item.monto_original).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${item.monto ? ` (≈$${Number(item.monto).toFixed(2)})` : ''}`
                                : `-$${Number(item.monto).toFixed(2)}`}
                            </span>
                          )}
                          {item.tipo_mov === 'aporte_capital' && (
                            <span className="text-blue-600">
                              {item.moneda_original === 'BS'
                                ? `+Bs ${Number(item.monto_original).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${item.monto ? ` (≈$${Number(item.monto).toFixed(2)})` : ''}`
                                : `+$${Number(item.monto).toFixed(2)}`}
                            </span>
                          )}
                          {item.tipo_mov === 'transferencia' && (
                            <div>
                              <span className="text-blue-600">
                                {fmtMontoMoneda(item.moneda_origen || monedaDeCuenta(item.cuenta_origen), item.monto_origen)}
                                {item.monto_destino && item.monto_destino !== item.monto_origen && ` → ${fmtMontoMoneda(item.moneda_destino || monedaDeCuenta(item.cuenta_destino), item.monto_destino)}`}
                              </span>
                              {Number(item.diferencial_usd) !== 0 && (
                                <div className={`text-[10px] font-black ${Number(item.diferencial_usd) > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                                  {Number(item.diferencial_usd) > 0 ? 'Ganancia' : 'Pérdida'} camb.: {fmtMontoMoneda('USD', Math.abs(Number(item.diferencial_usd)))}
                                </div>
                              )}
                            </div>
                          )}
                          {item.tipo_mov === 'reembolso' && (
                            <span className="text-emerald-600">
                              {item.moneda_original === 'BS'
                                ? `+Bs ${Number(item.monto_original).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${item.monto ? ` (≈$${Number(item.monto).toFixed(2)})` : ''}`
                                : `+$${Number(item.monto).toFixed(2)}`}
                            </span>
                          )}
                          {item.tipo_mov === 'venta' && (
                            <span className="text-emerald-600">
                              {item.moneda_original === 'BS'
                                ? `+Bs ${Number(item.monto_original).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${item.monto ? ` (≈$${Number(item.monto).toFixed(2)})` : ''}`
                                : `+$${Number(item.monto).toFixed(2)}`}
                            </span>
                          )}
                          {item.tipo_mov === 'compra_inventario' && !item.es_ingreso && (
                            <span className="text-indigo-600">
                              {item.moneda_original === 'BS' && item.monto_original != null
                                ? `-Bs ${Number(item.monto_original).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${item.monto ? ` (≈$${Number(item.monto).toFixed(2)})` : ''}`
                                : `-$${Number(item.monto).toFixed(2)}`}
                            </span>
                          )}
                          {item.tipo_mov === 'compra_inventario' && item.es_ingreso && (
                            <span className="text-emerald-600">
                              {item.moneda_original === 'BS' && item.monto_original != null
                                ? `+Bs ${Number(item.monto_original).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${item.monto ? ` (≈$${Number(item.monto).toFixed(2)})` : ''}`
                                : `+$${Number(item.monto).toFixed(2)}`}
                            </span>
                          )}
                          {item.tipo_mov === 'ajuste' && (
                            <div>
                              <span className={toNum(item.monto) >= 0 ? 'text-emerald-600' : 'text-red-600'}>
                                {toNum(item.monto) >= 0 ? '+' : '-'}{fmtMontoMoneda(monedaFiltro, Math.abs(toNum(item.monto)))}
                              </span>
                              <div className="text-[10px] text-slate-400 font-semibold">
                                {fmtMontoMoneda(monedaFiltro, toNum(item.saldo_anterior))} → {fmtMontoMoneda(monedaFiltro, toNum(item.saldo_nuevo))}
                              </div>
                            </div>
                          )}
                          {item.tipo_mov === 'ajuste_patrimonio' && (
                            <span className={toNum(item.diferencia_usd) >= 0 ? 'text-emerald-600' : 'text-red-600'}>
                              {toNum(item.diferencia_usd) >= 0 ? '+' : '-'}${Math.abs(toNum(item.diferencia_usd)).toFixed(2)}
                            </span>
                          )}
                        </div>

                        {filtroCuenta !== 'todas' && saldoFila !== undefined && saldoFila !== null && (
                          <div className="text-right">
                            <span className="text-[10px] uppercase font-bold text-slate-400 block">Saldo</span>
                            <span className={`text-xs font-extrabold tabular-nums ${saldoFila < 0 ? 'text-red-600' : 'text-slate-800 dark:text-white'}`}>
                              {fmtMontoMoneda(monedaFiltro, saldoFila)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {filtroCuenta !== 'todas' && saldoRastreo && (
                <div className="p-3.5 bg-slate-50 dark:bg-gray-900 border-t-2 border-slate-200 dark:border-gray-800 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="text-slate-500 font-bold block">Saldo Final</span>
                    <span className="text-[11px] text-slate-400">
                      Neto: {saldoRastreo.neto >= 0 ? '+' : '-'}{fmtMontoMoneda(monedaFiltro, Math.abs(saldoRastreo.neto))}
                    </span>
                  </div>
                  <span className="text-base font-black text-slate-900 dark:text-white tabular-nums">
                    {fmtMontoMoneda(monedaFiltro, saldoRastreo.saldoFinal)}
                  </span>
                </div>
              )}
            </div>

            {/* Vista Tabla Escritorio (hidden md:block) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-gray-900 text-slate-500 dark:text-gray-400 text-xs font-bold uppercase tracking-wider border-b border-slate-100 dark:border-gray-800">
                <tr>
                  <th className="px-4 py-3">Fecha</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3">Concepto</th>
                  <th className="px-4 py-3">Cuenta(s)</th>
                  <th className="px-4 py-3 text-right">Monto</th>
                  {filtroCuenta !== 'todas' && <th className="px-4 py-3 text-right">Saldo</th>}
                  <th className="px-4 py-3 text-center">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-gray-800">
                {todosMovimientos.map(item => {
                  const fechaStr = item.fecha?.toDate
                    ? item.fecha.toDate().toLocaleDateString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
                    : 'Pendiente';

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/50 dark:hover:bg-gray-800/40 transition-colors">
                      <td className="px-4 py-3 text-xs whitespace-nowrap font-medium text-slate-500">
                        {fechaStr}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        {item.tipo_mov === 'gasto_op' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-orange-100 text-orange-700">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: getCategoriaColor(item.categoria) }}
                            />
                            Gasto Op ({getCategoriaLabel(item.categoria)})
                          </span>
                        )}
                        {item.tipo_mov === 'compra_inventario' && item.categoria === 'envio' && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-cyan-100 text-cyan-700">
                            Envío Equipo
                          </span>
                        )}
                        {item.tipo_mov === 'compra_inventario' && item.categoria === 'gasto_extra' && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-700">
                            Gasto Extra
                          </span>
                        )}
                        {item.tipo_mov === 'compra_inventario' && item.categoria !== 'envio' && item.categoria !== 'gasto_extra' && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-100 text-indigo-700">
                            Compra Inv
                          </span>
                        )}
                        {item.tipo_mov === 'retiro' && (
                          <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                            item.socio === 'ysmael' ? 'bg-red-100 text-red-700' : 'bg-purple-100 text-purple-700'
                          }`}>
                            Retiro: {item.socio?.toUpperCase()}
                          </span>
                        )}
                        {item.tipo_mov === 'aporte_capital' && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-700">
                            Aporte: {item.socio?.toUpperCase()}
                          </span>
                        )}
                        {item.tipo_mov === 'transferencia' && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-700">
                            Transferencia
                          </span>
                        )}
                        {item.tipo_mov === 'reembolso' && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700">
                            Reembolso
                          </span>
                        )}
                        {item.tipo_mov === 'venta' && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700">
                            Venta
                          </span>
                        )}
                        {item.tipo_mov === 'ajuste' && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
                            Ajuste manual
                          </span>
                        )}
                        {item.tipo_mov === 'ajuste_patrimonio' && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-violet-100 text-violet-800">
                            Ajuste Contable
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 font-semibold text-slate-800">
                        {item.concepto || 'Sin descripción'}
                        {item.tipo_mov === 'ajuste' && item.ajustador && (
                          <div className="text-[10px] font-semibold text-slate-400 mt-0.5">
                            Realizado por {item.ajustador}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 text-xs text-slate-600">
                        {item.tipo_mov === 'transferencia'
                          ? `${getCuentaLabel(item.cuenta_origen)} → ${getCuentaLabel(item.cuenta_destino)}`
                          : item.tipo_mov === 'ajuste'
                          ? getCuentaLabel(item.cuenta_key)
                          : item.tipo_mov === 'ajuste_patrimonio'
                          ? 'Patrimonio 50/50'
                          : getCuentaLabel(item.metodo_pago || item.cuenta_salida || item.cuenta_destino || 'N/A')
                        }
                      </td>

                      <td className="px-4 py-3 text-right font-black">
                        {item.tipo_mov === 'gasto_op' && (
                          <span className="text-orange-600">
                          {item.moneda_original === 'BS'
                            ? `-Bs ${Number(item.monto_original).toFixed(2)}${item.monto ? ` (≈$${Number(item.monto).toFixed(2)})` : ''}`
                            : `-$${Number(item.monto).toFixed(2)}`}
                        </span>
                        )}
                        {item.tipo_mov === 'retiro' && (
                          <span className="text-red-600">
                            {item.moneda_original === 'BS'
                              ? `-Bs ${Number(item.monto_original).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${item.monto ? ` (≈$${Number(item.monto).toFixed(2)})` : ''}`
                              : `-$${Number(item.monto).toFixed(2)}`}
                          </span>
                        )}
                        {item.tipo_mov === 'aporte_capital' && (
                          <span className="text-blue-600 font-bold">
                            {item.moneda_original === 'BS'
                              ? `+Bs ${Number(item.monto_original).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${item.monto ? ` (≈$${Number(item.monto).toFixed(2)})` : ''}`
                              : `+$${Number(item.monto).toFixed(2)}`}
                          </span>
                        )}
                        {item.tipo_mov === 'transferencia' && (
                          <div className="text-right">
                            <span className="text-blue-600">
                              {fmtMontoMoneda(item.moneda_origen || monedaDeCuenta(item.cuenta_origen), item.monto_origen)}
                              {item.monto_destino && item.monto_destino !== item.monto_origen && ` → ${fmtMontoMoneda(item.moneda_destino || monedaDeCuenta(item.cuenta_destino), item.monto_destino)}`}
                            </span>
                            {filtroCuenta !== 'todas' && (
                              <div className={`text-[10px] font-black ${item.cuenta_destino === filtroCuenta ? 'text-emerald-600' : 'text-red-600'}`}>
                                {item.cuenta_destino === filtroCuenta ? '↓ Entrada (+) a esta cuenta' : '↑ Salida (-) de esta cuenta'}
                              </div>
                            )}
                            {Number(item.diferencial_usd) !== 0 && (
                              <div className={`text-[10px] font-black ${Number(item.diferencial_usd) > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                                {Number(item.diferencial_usd) > 0 ? 'Ganancia' : 'Pérdida'} camb.: {fmtMontoMoneda('USD', Math.abs(Number(item.diferencial_usd)))}
                              </div>
                            )}
                          </div>
                        )}
                        {item.tipo_mov === 'reembolso' && (
                          <span className="text-emerald-600">
                            {item.moneda_original === 'BS'
                              ? `+Bs ${Number(item.monto_original).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${item.monto ? ` (≈$${Number(item.monto).toFixed(2)})` : ''}`
                              : `+$${Number(item.monto).toFixed(2)}`}
                          </span>
                        )}
                        {item.tipo_mov === 'venta' && (
                          <div className="text-right">
                            <span className="text-emerald-600">
                              {item.moneda_original === 'BS'
                                ? `+Bs ${Number(item.monto_original).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${item.monto ? ` (≈$${Number(item.monto).toFixed(2)})` : ''}`
                                : `+$${Number(item.monto).toFixed(2)}`}
                            </span>
                            {filtroCuenta !== 'todas' && (
                              <div className="text-[10px] font-black text-emerald-600">
                                Entrada (+) a esta cuenta: {fmtMontoMoneda(monedaFiltro, deltaCuenta(item, filtroCuenta, monedaFiltro))}
                              </div>
                            )}
                          </div>
                        )}
                        {item.tipo_mov === 'compra_inventario' && !item.es_ingreso && (
                          <span className="text-indigo-600">
                            {item.moneda_original === 'BS' && item.monto_original != null
                              ? `-Bs ${Number(item.monto_original).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${item.monto ? ` (≈$${Number(item.monto).toFixed(2)})` : ''}`
                              : `-$${Number(item.monto).toFixed(2)}`}
                          </span>
                        )}
                        {item.tipo_mov === 'compra_inventario' && item.es_ingreso && (
                          <span className="text-emerald-600">
                            {item.moneda_original === 'BS' && item.monto_original != null
                              ? `+Bs ${Number(item.monto_original).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${item.monto ? ` (≈$${Number(item.monto).toFixed(2)})` : ''}`
                              : `+$${Number(item.monto).toFixed(2)}`}
                          </span>
                        )}
                        {item.tipo_mov === 'gasto_op' && item.es_ingreso && (
                          <span className="text-emerald-600">+${Number(item.monto).toFixed(2)}</span>
                        )}
                        {item.tipo_mov === 'ajuste' && (
                          <div className="text-right">
                            <span className={toNum(item.monto) >= 0 ? 'text-emerald-600' : 'text-red-600'}>
                              {toNum(item.monto) >= 0 ? '+' : '-'}{fmtMontoMoneda(monedaFiltro, Math.abs(toNum(item.monto)))}
                            </span>
                            <div className="text-[10px] text-slate-400 font-semibold">
                              {fmtMontoMoneda(monedaFiltro, toNum(item.saldo_anterior))} → {fmtMontoMoneda(monedaFiltro, toNum(item.saldo_nuevo))}
                            </div>
                          </div>
                        )}
                        {item.tipo_mov === 'ajuste_patrimonio' && (
                          <span className={toNum(item.diferencia_usd) >= 0 ? 'text-emerald-600' : 'text-red-600'}>
                            {toNum(item.diferencia_usd) >= 0 ? '+' : '-'}${Math.abs(toNum(item.diferencia_usd)).toFixed(2)}
                          </span>
                        )}
                      </td>

                      {/* SALDO DE LA CUENTA DESPUÉS DEL MOVIMIENTO */}
                      {filtroCuenta !== 'todas' && (() => {
                        const saldoFila = saldoRastreo?.porMovimiento?.[item.id];
                        if (saldoFila === undefined || saldoFila === null) {
                          return (
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <span
                                className="text-slate-300 text-xs font-bold"
                                title="Movimiento anterior al inicio del seguimiento de saldos de esta cuenta"
                              >
                                —
                              </span>
                            </td>
                          );
                        }
                        return (
                          <td className="px-4 py-3 text-right whitespace-nowrap font-bold">
                            <span className={saldoFila < 0 ? 'text-red-600' : 'text-slate-800'}>
                              {fmtMontoMoneda(monedaFiltro, saldoFila)}
                            </span>
                          </td>
                        );
                      })()}

                      <td className="px-4 py-3 text-center">
                        {item.tipo_mov !== 'ajuste' && item.tipo_mov !== 'ajuste_patrimonio' && (
                          esPeriodoCerrado(item.fecha, periodosCerradosSet) ? (
                            <span
                              className="inline-flex items-center justify-center p-1.5 text-slate-300 dark:text-gray-600 cursor-not-allowed"
                              title="Mes cerrado · No se puede eliminar. Registra cualquier ajuste en el mes en curso."
                            >
                              <Lock className="w-4 h-4" />
                            </span>
                          ) : (
                            <button
                              onClick={() => setDeleteModal({ open: true, item, processing: false })}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                              title="Eliminar movimiento"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>

              {/* PIE: APERTURA Y CIERRE DEL ESTADO DE CUENTA */}
              {filtroCuenta !== 'todas' && saldoRastreo && (
                <tfoot>
                  <tr className="bg-slate-50 dark:bg-gray-900 border-t-2 border-slate-200 dark:border-gray-800">
                    <td className="px-4 py-3 text-xs font-bold text-slate-500 dark:text-gray-400" colSpan={4}>
                      Saldo de apertura del seguimiento{fechaAperturaStr ? ` (${fechaAperturaStr})` : ''}
                    </td>
                    <td className="px-4 py-3 text-right text-xs font-black text-slate-500 dark:text-gray-400">
                      Neto: {saldoRastreo.neto >= 0 ? '+' : '-'}{fmtMontoMoneda(monedaFiltro, Math.abs(saldoRastreo.neto))}
                    </td>
                    <td className="px-4 py-3 text-right text-xs font-black text-slate-800 dark:text-white">
                      {fmtMontoMoneda(monedaFiltro, saldoRastreo.saldoFinal)}
                    </td>
                    <td className="px-4 py-3" />
                  </tr>
                </tfoot>
              )}
            </table>
            </div>
          </>
        )}
      </div>

      {/* MODAL DE CONFIRMACIÓN DE BORRADO (ResponsiveSheet) */}
      <ResponsiveSheet
        open={Boolean(deleteModal.open && deleteModal.item)}
        onClose={() => !deleteModal.processing && setDeleteModal({ open: false, item: null, processing: false })}
        title="¿Eliminar este movimiento?"
        icon={Trash2}
        size="sm"
        disableBackdropClose={deleteModal.processing}
        footer={
          <div className="flex gap-2.5">
            <button
              type="button"
              disabled={deleteModal.processing}
              onClick={() => setDeleteModal({ open: false, item: null, processing: false })}
              className="flex-1 min-h-[44px] px-4 py-2.5 bg-gray-200/80 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-white font-bold rounded-xl text-xs cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={deleteModal.processing}
              onClick={handleConfirmDelete}
              className="flex-1 min-h-[44px] px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs disabled:opacity-50 cursor-pointer"
            >
              {deleteModal.processing ? 'Eliminando...' : 'Sí, eliminar'}
            </button>
          </div>
        }
      >
        {deleteModal.item && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600 dark:text-gray-400 leading-relaxed">
              Esta acción revertirá automáticamente el saldo en la caja afectada.
            </p>
            <div className="bg-slate-50 dark:bg-gray-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-gray-700 text-xs space-y-1.5">
              <p><span className="font-bold text-slate-700 dark:text-white">Concepto:</span> {deleteModal.item.concepto}</p>
              <p><span className="font-bold text-slate-700 dark:text-white">Monto:</span> ${Number(deleteModal.item.monto || deleteModal.item.monto_origen).toFixed(2)}</p>
            </div>
          </div>
        )}
      </ResponsiveSheet>

      {/* MODAL DE CONFIGURACIÓN DE CATEGORÍAS DE GASTOS OPERATIVOS */}
      <CategoriasGastosModal
        open={showCategoriasModal}
        onClose={() => setShowCategoriasModal(false)}
      />

      {/* MODAL DE DIVISIÓN DE GASOLINA (GASTO OP + RETIRO YSMAEL) */}
      <GasolinaSplitModal
        open={showGasolinaModal}
        onClose={() => setShowGasolinaModal(false)}
        todasCuentas={todasCuentas}
        tasaCambio={tasaCambio}
        initialMonto={formGasto.monto}
        initialCuenta={formGasto.metodo_pago}
        initialTasa={formGasto.tasa}
        initialConcepto={formGasto.concepto}
        origen="movimientos"
        onSaved={() => {
          setFormGasto({
            categoria: categoriasGastos[0]?.key || 'publicidad',
            concepto: '',
            monto: '',
            metodo_pago: 'efectivo',
            tasa: '',
            laptop_id: '',
            venta_id: '',
          });
        }}
      />

    </div>
  );
}
