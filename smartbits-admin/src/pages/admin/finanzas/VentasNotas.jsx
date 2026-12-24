import { useState, useEffect } from 'react';
import { collection, query, where, orderBy, getDocs, doc, updateDoc, deleteDoc, increment, deleteField } from 'firebase/firestore';
import { db } from '../../../firebase';
import { useCorteContable } from '../../../utils/useCorteContable';
import { useCuentasCaja, parseDecimalInput } from '../../../utils/useCuentasCaja';
import { parseTasaInput } from '../../../utils/numeros';
import { calcularResumenVenta } from '../../../utils/resumenVenta';
import {
  Search, Download, Edit2, Trash2, Printer, X, Save, AlertTriangle,
  Loader2, Plus, CreditCard, User, Laptop, RefreshCw, FileText, Lock, MoreVertical
} from 'lucide-react';
import { esPeriodoCerrado, registrarSpreadBs } from '../../../utils/capitalSocios';
import { useCierresMensuales } from '../../../utils/useReporteMensualVivo';
import ResponsiveSheet from '../../../components/ui/ResponsiveSheet';
import ActionSheet from '../../../components/ui/ActionSheet';

const METODOS_PAGO_OPCIONES = [
  { grupo: 'Divisas (USD)', metodos: ['Zelle', 'USDT', 'Efectivo', 'Zinli', 'PayPal', 'Banesco Panamá'] },
  { grupo: 'Bolívares (BS)', metodos: ['Pago Móvil', 'Transferencia', 'Punto de Venta', 'Bancamiga (BS)', 'Banesco (BS)', 'Venezuela (BS)', 'Mercantil (BS)'] }
];

const METODOS_BS_DEFAULT = [
  'Pago Móvil', 'Transferencia', 'Punto de Venta', 'Bancamiga (BS)', 'Banesco (BS)', 'Venezuela (BS)', 'Mercantil (BS)'
];

const METODO_TO_CAJA_KEY = {
  'Zelle': 'zelle',
  'Efectivo': 'efectivo',
  'USDT': 'binance',
  'Binance Pay': 'binance',
  'Zinli': 'zinli',
  'PayPal': 'paypal',
  'Pago Móvil': 'venezuela',
  'Transferencia': 'venezuela',
  'Punto de Venta': 'venezuela',
  'Bancamiga (BS)': 'dinamica_bancamiga_bs',
  'Banesco (BS)': 'dinamica_banesco_bs',
  'Venezuela (BS)': 'venezuela',
  'Mercantil (BS)': 'dinamica_mercantil_bs'
};

export default function VentasNotas() {
  const { corte, loading: loadingCorte } = useCorteContable();
  const { todasCuentas, cuentasUSD, cuentasBS, tasaCambio } = useCuentasCaja();
  const { periodosCerradosSet } = useCierresMensuales();

  const [ventas, setVentas] = useState([]);
  const [laptopsDisponibles, setLaptopsDisponibles] = useState([]);
  const [postventaMap, setPostventaMap] = useState({ porVenta: {}, porLaptop: {}, porComponente: {} });
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');

  // Modales
  const [deleteModal, setDeleteModal] = useState({ open: false, item: null, processing: false });
  const [editClienteModal, setEditClienteModal] = useState({ open: false, item: null, processing: false });
  const [editPagoModal, setEditPagoModal] = useState({ 
    open: false, item: null, metodosPago: [], processing: false 
  });
  const [mobileActionVenta, setMobileActionVenta] = useState(null);

  // Datos formulario edición cliente
  const [clienteData, setClienteData] = useState({
    nombre: '', tipoDoc: 'V-', cedula: '', prefijoTlf: '0414-', telefono: '', direccion: ''
  });
  const [laptopEdit, setLaptopEdit] = useState({ cambiar: false, selectedLaptopId: '' });

  const fetchData = async () => {
    setLoading(true);
    try {
      let qVentas;
      let qGastosOp;
      if (corte?.fecha_corte) {
        const fechaCorte = corte.fecha_corte_js || corte.fecha_corte.toDate();
        qVentas = query(collection(db, 'ventas'), where('fecha', '>=', fechaCorte), orderBy('fecha', 'desc'));
        qGastosOp = query(collection(db, 'gastos_operativos'), where('fecha', '>=', fechaCorte));
      } else {
        qVentas = query(collection(db, 'ventas'), orderBy('fecha', 'desc'));
        qGastosOp = query(collection(db, 'gastos_operativos'));
      }

      const [snap, snapGastos, snapL] = await Promise.all([
        getDocs(qVentas),
        getDocs(qGastosOp),
        getDocs(query(collection(db, 'laptops'), where('disponibilidad', '==', 'Disponible'))),
      ]);

      setVentas(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      setLaptopsDisponibles(snapL.docs.map(d => ({ id: d.id, ...d.data() })));

      const porVenta = {};
      const porLaptop = {};
      const porComponente = {};
      snapGastos.docs.forEach(d => {
        const g = d.data();
        const monto = Number(g.monto) || 0;
        if (!(monto > 0)) return;
        if (g.venta_id) {
          porVenta[g.venta_id] = (porVenta[g.venta_id] || 0) + monto;
        } else if (g.laptop_id) {
          porLaptop[g.laptop_id] = (porLaptop[g.laptop_id] || 0) + monto;
        } else if (g.componente_id) {
          porComponente[g.componente_id] = (porComponente[g.componente_id] || 0) + monto;
        }
      });
      setPostventaMap({ porVenta, porLaptop, porComponente });
    } catch (e) {
      console.error("Error al cargar ventas:", e);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchData();
  }, [corte]);

  const getGastoPostventa = (item) => {
    if (!item) return 0;
    let total = 0;
    if (item.id && postventaMap.porVenta[item.id]) total += postventaMap.porVenta[item.id];
    if (item.laptopId && postventaMap.porLaptop[item.laptopId]) total += postventaMap.porLaptop[item.laptopId];
    if (item.componenteId && postventaMap.porComponente[item.componenteId]) total += postventaMap.porComponente[item.componenteId];
    return Math.round(total * 100) / 100;
  };

  const getGananciaNeta = (item) => {
    if (item?.ganancia == null) return null;
    return Math.round((Number(item.ganancia) - getGastoPostventa(item)) * 100) / 100;
  };

  // Exportar CSV
  const exportCSV = () => {
    const headers = ['Fecha', 'Nota', 'Cliente', 'Cedula', 'Telefono', 'Equipo', 'Venta USD', 'Gasto Postventa USD', 'Ganancia Neta USD'];
    const rows = filtered.map(v => [
      v.fecha ? new Date(v.fecha.toDate()).toLocaleDateString() : '',
      `"${v.noteNumber || 'S/N'}"`,
      `"${v.cliente?.nombre || ''}"`,
      `"${v.cliente?.cedula || ''}"`,
      `"${v.cliente?.telefono || ''}"`,
      `"${v.marca || ''} ${v.modelo || ''}"`,
      v.precio_venta_usd || 0,
      getGastoPostventa(v),
      getGananciaNeta(v) ?? 0
    ]);
    const csvContent = [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `ventas_smartbits_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Filtrar
  const filtered = ventas.filter(v => {
    const q = filter.toLowerCase();
    return (
      (v.cliente?.nombre || '').toLowerCase().includes(q) ||
      (v.modelo || '').toLowerCase().includes(q) ||
      (v.marca || '').toLowerCase().includes(q) ||
      (v.cliente?.cedula || '').toLowerCase().includes(q) ||
      (v.noteNumber || '').toLowerCase().includes(q)
    );
  });

  // Helper compartido para localizar el/los documentos de historico_ingresos asociados a una venta
  const buscarHistoricoIngresosDeVenta = async (ventaItem) => {
    const consultas = [
      query(collection(db, 'historico_ingresos'), where('referencia_id', '==', ventaItem.id)),
      query(collection(db, 'historico_ingresos'), where('id_venta_detalle', '==', ventaItem.id)),
    ];
    if (ventaItem.laptopId) {
      consultas.push(query(collection(db, 'historico_ingresos'), where('laptopId', '==', ventaItem.laptopId)));
    }
    if (ventaItem.componenteId) {
      consultas.push(query(collection(db, 'historico_ingresos'), where('componenteId', '==', ventaItem.componenteId)));
    }
    const snaps = await Promise.all(consultas.map(q => getDocs(q).catch(() => null)));
    const docsMap = new Map();
    for (const s of snaps) {
      if (!s) continue;
      for (const d of s.docs) docsMap.set(d.id, d);
    }
    return Array.from(docsMap.values());
  };

  // --- ABRIR MODAL EDICIÓN CLIENTE / LAPTOP ---
  const openEditCliente = (item) => {
    if (esPeriodoCerrado(item.fecha, periodosCerradosSet)) {
      alert('Esta venta pertenece a un mes cerrado y no puede editarse. Registra cualquier ajuste en el mes en curso.');
      return;
    }
    let tipoDoc = 'V-';
    let cedula = item.cliente?.cedula || '';
    if (cedula.startsWith('V-') || cedula.startsWith('J-') || cedula.startsWith('E-')) {
      tipoDoc = cedula.substring(0, 2);
      cedula = cedula.substring(2);
    }

    let prefijoTlf = '0414-';
    let telefono = item.cliente?.telefono || '';
    const prefijosComunes = ['0414-', '0424-', '0412-', '0416-', '0426-'];
    for (const pref of prefijosComunes) {
      if (telefono.startsWith(pref)) {
        prefijoTlf = pref;
        telefono = telefono.substring(pref.length);
        break;
      }
    }
    if (!prefijosComunes.some(p => item.cliente?.telefono?.startsWith(p))) {
      prefijoTlf = '';
    }

    setClienteData({
      nombre: item.cliente?.nombre || '',
      tipoDoc,
      cedula,
      prefijoTlf,
      telefono,
      direccion: item.cliente?.direccion || ''
    });
    setLaptopEdit({ cambiar: false, selectedLaptopId: '' });
    setEditClienteModal({ open: true, item, processing: false });
  };

  const handleSaveCliente = async () => {
    const { item } = editClienteModal;
    setEditClienteModal(p => ({ ...p, processing: true }));

    try {
      const updatedCliente = {
        nombre: clienteData.nombre.toUpperCase(),
        cedula: clienteData.cedula ? `${clienteData.tipoDoc}${clienteData.cedula}` : '',
        telefono: clienteData.telefono ? `${clienteData.prefijoTlf}${clienteData.telefono}` : '',
        direccion: clienteData.direccion
      };

      const updatesVenta = { cliente: updatedCliente };
      let oldLaptopId = item.laptopId;

      if (laptopEdit.cambiar && laptopEdit.selectedLaptopId && laptopEdit.selectedLaptopId !== oldLaptopId) {
        const newLaptopId = laptopEdit.selectedLaptopId;
        const nuevaLaptopDoc = laptopsDisponibles.find(l => l.id === newLaptopId);

        if (nuevaLaptopDoc) {
          const nuevoCostoTotal = nuevaLaptopDoc.costo_total || 0;
          const nuevaGanancia = (item.precio_venta_usd || 0) - nuevoCostoTotal;

          updatesVenta.laptopId = newLaptopId;
          updatesVenta.modelo = nuevaLaptopDoc.modelo || '';
          updatesVenta.marca = nuevaLaptopDoc.marca || '';
          updatesVenta.costo_total = nuevoCostoTotal;
          updatesVenta.ganancia = nuevaGanancia;

          if (oldLaptopId) {
            try {
              await updateDoc(doc(db, 'laptops', oldLaptopId), {
                disponibilidad: 'Disponible',
                cliente_venta: deleteField(),
                metodos_pago: deleteField(),
                precio_final_venta: deleteField(),
                tasa_venta: deleteField(),
                fecha_venta: deleteField()
              });
            } catch (e) { console.warn(e); }
          }

          await updateDoc(doc(db, 'laptops', newLaptopId), {
            disponibilidad: 'No disponible',
            cliente_venta: updatedCliente,
            metodos_pago: item.metodos_pago || [],
            precio_final_venta: item.precio_venta_usd || 0,
            fecha_venta: item.fecha
          });
        }
      } else if (oldLaptopId) {
        try {
          await updateDoc(doc(db, 'laptops', oldLaptopId), {
            cliente_venta: updatedCliente
          });
        } catch (e) { console.warn(e); }
      }

      await updateDoc(doc(db, 'ventas', item.id), updatesVenta);

      // Si cambió la laptop asignada a la venta, sincronizar ganancia y referencia en historico_ingresos
      if (updatesVenta.ganancia !== undefined) {
        try {
          const histDocs = await buscarHistoricoIngresosDeVenta(item);
          const hSwapUpdates = {
            ganancia: parseFloat(Number(updatesVenta.ganancia).toFixed(2)),
            laptopId: updatesVenta.laptopId,
            concepto: `Venta de ${updatesVenta.marca || ''} ${updatesVenta.modelo || ''}`.trim(),
          };
          for (const docH of histDocs) {
            await updateDoc(doc(db, 'historico_ingresos', docH.id), hSwapUpdates);
          }
        } catch (errH) {
          console.warn("No se pudo sincronizar historico_ingresos al cambiar equipo:", errH);
        }
      }

      setEditClienteModal({ open: false, item: null, processing: false });
      alert("Venta actualizada correctamente.");
      fetchData();
    } catch (err) {
      console.error(err);
      alert("Error: " + err.message);
      setEditClienteModal(p => ({ ...p, processing: false }));
    }
  };

  // --- HELPERS EDICIÓN PAGOS ---
  const isPagoBs = (pago) => {
    if (!pago) return false;
    if (pago.cuentaKey) {
      const c = todasCuentas.find(acc => acc.key === pago.cuentaKey);
      if (c) return c.moneda === 'BS';
    }
    if (pago.moneda) return pago.moneda === 'BS';
    if (METODOS_BS_DEFAULT.includes(pago.metodo)) return true;
    const label = (pago.metodo || '').toLowerCase();
    return label.includes('bs') || label.includes('pago móvil') || label.includes('pago movil')
      || label.includes('transferencia') || label.includes('bolivar');
  };

  // --- ABRIR MODAL EDICIÓN PAGOS ---
  const openEditPagos = (item) => {
    if (esPeriodoCerrado(item.fecha, periodosCerradosSet)) {
      alert('Esta venta pertenece a un mes cerrado y sus pagos no pueden editarse. Registra cualquier ajuste en el mes en curso.');
      return;
    }
    const effectiveTasa = parseTasaInput(item.tasa_cambio) || parseTasaInput(item.tasa_venta) || parseTasaInput(tasaCambio) || 1;
    const metodos = JSON.parse(JSON.stringify(item.metodos_pago || []));

    if (metodos.length === 0) {
      metodos.push({
        metodo: 'Efectivo',
        cuentaKey: 'efectivo',
        montoUSD: item.precio_venta_usd || 0,
        monto: item.precio_venta_usd || 0,
        moneda: 'USD'
      });
    } else {
      metodos.forEach(p => {
        const esBs = isPagoBs(p);
        p.moneda = esBs ? 'BS' : 'USD';
        if (!p.cuentaKey) {
          p.cuentaKey = METODO_TO_CAJA_KEY[p.metodo] || (esBs ? 'venezuela' : 'efectivo');
        }
        if (esBs) {
          if (!p.monto && p.montoUSD) {
            p.monto = (parseDecimalInput(p.montoUSD) * effectiveTasa).toFixed(2);
          }
        }
      });
    }

    setEditPagoModal({ 
      open: true, 
      item, 
      metodosPago: metodos, 
      tasaModal: item.tasa_cambio || item.tasa_venta || tasaCambio || '',
      processing: false 
    });
  };

  const updatePagoMetodo = (index, nuevoMetodo) => {
    const list = [...editPagoModal.metodosPago];
    const esBs = METODOS_BS_DEFAULT.includes(nuevoMetodo);
    const cuentasDisponibles = esBs ? cuentasBS : cuentasUSD;
    const cuentaDefault = cuentasDisponibles.length > 0 ? cuentasDisponibles[0].key : '';
    const currentTasa = parseTasaInput(editPagoModal.tasaModal) || 1;

    let montoBs = list[index].monto || '';
    let montoUSD = list[index].montoUSD || '';

    if (esBs && !montoBs && montoUSD) {
      montoBs = (parseDecimalInput(montoUSD) * currentTasa).toFixed(2);
    } else if (!esBs && !montoUSD && montoBs) {
      montoUSD = (parseDecimalInput(montoBs) / currentTasa).toFixed(2);
    }

    list[index] = {
      ...list[index],
      metodo: nuevoMetodo,
      cuentaKey: cuentaDefault,
      moneda: esBs ? 'BS' : 'USD',
      monto: montoBs,
      montoUSD: montoUSD
    };
    setEditPagoModal(p => ({ ...p, metodosPago: list }));
  };

  const updatePagoMonto = (index, valor) => {
    const list = [...editPagoModal.metodosPago];
    const currentTasa = parseTasaInput(editPagoModal.tasaModal) || 0;
    const p = list[index];
    const esBs = p.moneda === 'BS';

    if (esBs) {
      p.monto = valor;
      const numBs = parseDecimalInput(valor);
      p.montoUSD = currentTasa > 0 ? (numBs / currentTasa).toFixed(2) : '0.00';
    } else {
      p.montoUSD = valor;
      p.monto = valor;
    }
    setEditPagoModal(prev => ({ ...prev, metodosPago: list }));
  };

  const updateModalTasa = (nuevaTasa) => {
    const tasaNum = parseTasaInput(nuevaTasa);
    const list = editPagoModal.metodosPago.map(p => {
      if (p.moneda === 'BS' && tasaNum > 0) {
        const numBs = parseDecimalInput(p.monto);
        return { ...p, montoUSD: (numBs / tasaNum).toFixed(2) };
      }
      return p;
    });
    setEditPagoModal(prev => ({ ...prev, tasaModal: nuevaTasa, metodosPago: list }));
  };

  const handleSavePagos = async () => {
    const { item, metodosPago, tasaModal } = editPagoModal;
    if (esPeriodoCerrado(item.fecha, periodosCerradosSet)) {
      alert('Esta venta pertenece a un mes cerrado y no puede modificarse.');
      return;
    }
    if (!Array.isArray(metodosPago) || metodosPago.length === 0) {
      alert("Debes registrar al menos un método de pago con cuenta destino.");
      return;
    }
    const sinCuenta = metodosPago.find(p => !p.cuentaKey || !todasCuentas.some(c => c.key === p.cuentaKey));
    if (sinCuenta) {
      alert("Cada pago debe tener una cuenta destino válida seleccionada.");
      return;
    }
    const tienePagoBs = metodosPago.some(p => p.moneda === 'BS');
    const tasaNum = parseTasaInput(tasaModal);

    if (tienePagoBs && (!tasaNum || tasaNum <= 0)) {
      alert("Debes ingresar una tasa de cambio válida (ej: 95.50) para pagos en Bolívares.");
      return;
    }

    setEditPagoModal(p => ({ ...p, processing: true }));

    try {
      const cajaNetos = {};
      let nuevoTotalVentaUSD = 0;

      // 1. Revertir pagos anteriores en caja
      const oldMetodos = item.metodos_pago || [];
      for (const pago of oldMetodos) {
        const cuenta = pago.cuentaKey || METODO_TO_CAJA_KEY[pago.metodo] || 'efectivo';
        if (cuenta) {
          const cuentaObj = todasCuentas.find(c => c.key === cuenta);
          const esBs = cuentaObj ? cuentaObj.moneda === 'BS' : isPagoBs(pago);
          const montoVal = esBs ? (parseDecimalInput(pago.monto) || 0) : (parseDecimalInput(pago.montoUSD) || 0);
          if (montoVal > 0) {
            cajaNetos[cuenta] = (cajaNetos[cuenta] || 0) - montoVal;
          }
        }
      }

      // 2. Aplicar nuevos pagos
      const metodosLimpios = metodosPago.map(p => {
        const esBs = p.moneda === 'BS';
        let mUSD = 0;
        let mBs = 0;

        if (esBs) {
          mBs = parseDecimalInput(p.monto) || 0;
          mUSD = tasaNum > 0 ? parseFloat((mBs / tasaNum).toFixed(2)) : 0;
        } else {
          mUSD = parseDecimalInput(p.montoUSD) || 0;
          mBs = mUSD;
        }
        nuevoTotalVentaUSD += mUSD;

        const cuenta = p.cuentaKey || (esBs ? 'venezuela' : 'efectivo');
        const montoVal = esBs ? mBs : mUSD;
        if (cuenta && montoVal > 0) {
          cajaNetos[cuenta] = (cajaNetos[cuenta] || 0) + montoVal;
        }

        return {
          metodo: p.metodo,
          cuentaKey: cuenta,
          moneda: esBs ? 'BS' : 'USD',
          monto: mBs,
          montoUSD: mUSD
        };
      });

      // 3. Actualizar caja
      const cajaUpdates = { updated_at: new Date() };
      for (const [cuenta, neto] of Object.entries(cajaNetos)) {
        if (neto !== 0) {
          cajaUpdates[cuenta] = increment(neto);
        }
      }
      await updateDoc(doc(db, 'caja', 'saldos'), cajaUpdates);

      // Registrar diferencial Bs si los nuevos pagos en Bs difieren de la tasa global vigente
      for (const pago of metodosLimpios) {
        if (pago.moneda === 'BS' && pago.monto > 0 && tasaNum > 0 && tasaCambio > 0) {
          await registrarSpreadBs({
            montoBs: pago.monto,
            tasaUsada: tasaNum,
            tasaGlobal: tasaCambio,
            direccion: 'entrada',
            concepto: `Spread edición pago venta ${item.modelo || item.id}`,
            origen: 'ventas_notas_edit_pago',
            referenciaId: item.id,
          });
        }
      }

      // 4. Actualizar venta
      const costoTotal = item.costo_total || 0;
      const nuevaGanancia = parseFloat((nuevoTotalVentaUSD - costoTotal).toFixed(2));

      // Recalcular resumen (total bruto, descuento y saldo pendiente)
      const tienePrecioTotal = item.precio_total_usd != null;
      const precioTotalBruto = tienePrecioTotal
        ? parseDecimalInput(item.precio_total_usd)
        : parseDecimalInput(item.precio_venta_usd);
      const aplicaDescuento = Boolean(item.aplica_descuento);
      const descuentoUSD = aplicaDescuento ? Math.max(precioTotalBruto - nuevoTotalVentaUSD, 0) : 0;
      const descuentoPct = precioTotalBruto > 0 ? (descuentoUSD / precioTotalBruto) * 100 : 0;
      const descuentoActivo = aplicaDescuento && descuentoUSD > 0;
      const saldoPendienteUSD = (!descuentoActivo && nuevoTotalVentaUSD < precioTotalBruto)
        ? precioTotalBruto - nuevoTotalVentaUSD
        : 0;
      const precioTotalFinal = tienePrecioTotal ? precioTotalBruto : nuevoTotalVentaUSD;

      const resumenFields = {
        precio_total_usd: parseFloat(precioTotalFinal.toFixed(2)),
        monto_pagado_usd: parseFloat(nuevoTotalVentaUSD.toFixed(2)),
        aplica_descuento: descuentoActivo,
        descuento_usd: parseFloat(descuentoUSD.toFixed(2)),
        descuento_pct: parseFloat(descuentoPct.toFixed(2)),
        saldo_pendiente_usd: parseFloat(saldoPendienteUSD.toFixed(2)),
      };

      await updateDoc(doc(db, 'ventas', item.id), {
        metodos_pago: metodosLimpios,
        precio_venta_usd: parseFloat(nuevoTotalVentaUSD.toFixed(2)),
        ganancia: nuevaGanancia,
        tasa_cambio: tasaNum || null,
        tasa_venta: tasaNum || null,
        ...resumenFields
      });

      if (item.laptopId) {
        await updateDoc(doc(db, 'laptops', item.laptopId), {
          metodos_pago: metodosLimpios,
          precio_final_venta: parseFloat(nuevoTotalVentaUSD.toFixed(2)),
          tasa_venta: tasaNum || null,
          ...resumenFields
        });
      }

      if (item.componenteId) {
        await updateDoc(doc(db, 'componentes', item.componenteId), {
          metodos_pago: metodosLimpios,
          precio_final_venta: parseFloat(nuevoTotalVentaUSD.toFixed(2)),
          tasa_venta: tasaNum || null,
          ...resumenFields
        });
      }

      // 5. Actualizar historico_ingresos si existe (incluyendo ganancia para mantener conciliación en $0.00)
      try {
        const histDocs = await buscarHistoricoIngresosDeVenta(item);
        const primerPagoBs = metodosLimpios.find(p => p.moneda === 'BS');
        const hUpdates = {
          monto: parseFloat(nuevoTotalVentaUSD.toFixed(2)),
          monto_original: primerPagoBs ? primerPagoBs.monto : parseFloat(nuevoTotalVentaUSD.toFixed(2)),
          moneda_original: primerPagoBs ? 'BS' : 'USD',
          tasa_cambio: primerPagoBs ? (tasaNum || null) : 1,
          ganancia: nuevaGanancia,
          metodo_pago: metodosLimpios[0]?.cuentaKey || metodosLimpios[0]?.metodo || '',
          cuenta: metodosLimpios[0]?.cuentaKey || '',
          precio_total_usd: parseFloat(precioTotalFinal.toFixed(2)),
          monto_pagado_usd: parseFloat(nuevoTotalVentaUSD.toFixed(2)),
          descuento_usd: parseFloat(descuentoUSD.toFixed(2)),
          descuento_pct: parseFloat(descuentoPct.toFixed(2)),
          saldo_pendiente_usd: parseFloat(saldoPendienteUSD.toFixed(2)),
        };
        for (const docH of histDocs) {
          await updateDoc(doc(db, 'historico_ingresos', docH.id), hUpdates);
        }
      } catch (errH) {
        console.warn("No se pudo actualizar historico_ingresos:", errH);
      }

      setEditPagoModal({ open: false, item: null, metodosPago: [], processing: false });
      alert("Métodos de pago actualizados y caja cuadrada correctamente.");
      fetchData();
    } catch (err) {
      console.error(err);
      alert("Error: " + err.message);
      setEditPagoModal(p => ({ ...p, processing: false }));
    }
  };

  // --- BORRAR VENTA ---
  const handleConfirmDelete = async () => {
    const { item } = deleteModal;
    if (!item) return;
    if (esPeriodoCerrado(item.fecha, periodosCerradosSet)) {
      alert('Esta venta pertenece a un mes cerrado y no puede eliminarse. Registra cualquier ajuste en el mes en curso.');
      setDeleteModal({ open: false, item: null, processing: false });
      return;
    }
    setDeleteModal(p => ({ ...p, processing: true }));

    try {
      const cajaUpdates = { updated_at: new Date() };
      const metodos = item.metodos_pago || [];

      for (const pago of metodos) {
        const cuenta = pago.cuentaKey || METODO_TO_CAJA_KEY[pago.metodo] || 'efectivo';
        if (cuenta) {
          const cuentaObj = todasCuentas.find(c => c.key === cuenta);
          const esBs = cuentaObj ? cuentaObj.moneda === 'BS' : isPagoBs(pago);
          const montoVal = esBs ? (parseDecimalInput(pago.monto) || 0) : (parseDecimalInput(pago.montoUSD) || 0);
          if (montoVal > 0) {
            cajaUpdates[cuenta] = increment(-montoVal);
          }
        }
      }

      await updateDoc(doc(db, 'caja', 'saldos'), cajaUpdates);

      if (item.laptopId) {
        try {
          await updateDoc(doc(db, 'laptops', item.laptopId), {
            disponibilidad: 'Disponible',
            cliente_venta: deleteField(),
            metodos_pago: deleteField(),
            precio_final_venta: deleteField(),
            tasa_venta: deleteField(),
            fecha_venta: deleteField()
          });
        } catch (e) { console.warn(e); }
      }

      // Borrar historico_ingresos asociado si existe
      try {
        const qH = query(collection(db, 'historico_ingresos'), where('referencia_id', '==', item.id));
        const snapH = await getDocs(qH);
        for (const docH of snapH.docs) {
          await deleteDoc(doc(db, 'historico_ingresos', docH.id));
        }
      } catch (eH) {
        console.warn("No se pudo eliminar historico_ingresos asociado:", eH);
      }

      await deleteDoc(doc(db, 'ventas', item.id));
      setDeleteModal({ open: false, item: null, processing: false });
      alert("Venta eliminada y laptop liberada.");
      fetchData();
    } catch (err) {
      console.error(err);
      alert("Error: " + err.message);
      setDeleteModal(p => ({ ...p, processing: false }));
    }
  };

  // --- IMPRIMIR RECIBO / NOTA ---
  const handlePrint = (item) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return alert('Permite las ventanas emergentes para imprimir.');

    const fechaFormat = item.fecha ? new Date(item.fecha.toDate()).toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' }) : '';
    const metodos = item.metodos_pago || [];
    const noteNum = item.noteNumber || 'S/N';
    const desc = item.descripcion || `${item.marca || ''} ${item.modelo || ''}`;
    const obs = item.observaciones || '';
    const cant = item.unidades || 1;
    const garan = item.garantia || '3 meses';
    const formatMonto = (val) => Number(val || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 });
    const tasaNum = parseTasaInput(item.tasa_venta) || parseTasaInput(item.tasa_cambio) || 0;

    // Total bruto de la venta. Si no existe (ventas anteriores a este feature) se usa lo pagado.
    const precioDisplay = parseDecimalInput(item.precio_total_usd) || parseDecimalInput(item.precio_venta_usd) || 0;
    const precioUnitDisplay = precioDisplay / cant;

    // Resumen por moneda (Bs / USD) con descuento aplicado
    const resumen = calcularResumenVenta({
      precioTotalUsd: precioDisplay,
      pagos: metodos.map(m => ({
        metodo: m.metodo,
        cuentaKey: m.cuentaKey,
        moneda: m.moneda,
        monto: m.monto,
      })),
      tasaNum,
      esPagoBs: isPagoBs,
      aplicaDescuento: Boolean(item.aplica_descuento),
    });

    // Si existe al menos un pago en Bs, el total principal se muestra en Bs
    const principalBs = resumen.principalBs;
    const symbol = principalBs ? 'Bs' : '$';
    const precioUnitPdf = principalBs ? precioUnitDisplay * tasaNum : precioUnitDisplay;
    const precioTotalPdf = principalBs ? precioDisplay * tasaNum : precioDisplay;

    const descuentoUsd = item.aplica_descuento
      ? (item.descuento_usd != null ? parseDecimalInput(item.descuento_usd) : resumen.descuentoUsd)
      : 0;
    const descuentoPct = item.aplica_descuento
      ? (item.descuento_pct != null ? Number(item.descuento_pct) : resumen.descuentoPct)
      : 0;
    const saldoUsd = item.aplica_descuento
      ? 0
      : (item.saldo_pendiente_usd != null ? parseDecimalInput(item.saldo_pendiente_usd) : Math.max(resumen.saldoUsd, 0));
    const vueltoUsd = !item.aplica_descuento && resumen.saldoUsd < 0 ? Math.abs(resumen.saldoUsd) : 0;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Nota de Entrega - ${item.cliente?.nombre}</title>
        <style>
          @page { size: letter; margin: 15mm; }
          body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 40px; color: #222; background: #fff; margin:0; }
          .container { max-width: 720px; margin: 0 auto; }
          .logo { text-align: center; margin-bottom: 24px; }
          .logo img { height: 55px; display: block; margin: 0 auto; }
          .title { text-align: center; font-size: 20px; font-weight: 700; color: #1a1a1a; border-bottom: 3px solid #5ce1e6; padding-bottom: 8px; margin-bottom: 20px; letter-spacing: 2px; }
          .meta { display: flex; justify-content: space-between; margin-bottom: 20px; font-size: 13px; }
          .client-table { width: 100%; font-size: 13px; margin-bottom: 20px; border-collapse: collapse; }
          .client-table td { padding: 5px 0; }
          .client-table td:first-child { color: #666; width: 120px; }
          .client-table td:last-child { font-weight: 600; }
          .prod-table { width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 6px; }
          .prod-table th { padding: 8px 10px; text-align: left; color: #0ea5e9; font-weight: 700; font-size: 11px; text-transform: uppercase; background: #f0f9ff; border-bottom: 2px solid #5ce1e6; }
          .prod-table td { padding: 10px; border-bottom: 1px solid #e5e7eb; }
          .desc-box { background: #fafafa; border: 1px solid #e5e7eb; border-radius: 8px; padding: 12px 14px; margin-bottom: 16px; font-size: 12px; line-height: 1.8; }
          .pay-table { width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 20px; }
          .pay-table th { padding: 8px 10px; text-align: left; color: #0ea5e9; font-weight: 700; font-size: 11px; text-transform: uppercase; border-bottom: 2px solid #5ce1e6; }
          .pay-table td { padding: 7px 10px; border-bottom: 1px solid #f3f4f6; }
          .warranty { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 14px 16px; font-size: 11px; line-height: 1.7; color: #15803d; }
          .footer { margin-top: 30px; border-top: 1px solid #e5e7eb; padding-top: 12px; text-align: center; color: #aaa; font-size: 10px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="logo"><img src="/logo-black.png" alt="Smartbits" crossorigin="anonymous" /></div>
          <h1 class="title">NOTA DE ENTREGA</h1>
          <div class="meta">
            <div><span style="color:#666">Fecha:</span> <strong>${fechaFormat}</strong></div>
            <div>
              <span style="color:#5ce1e6; font-weight:600">Nro:</span> 
              <span style="background:#f0f9ff; padding:2px 10px; border-radius:4px; font-weight:700; border:1px solid #bae6fd">${noteNum}</span>
            </div>
          </div>
          
          <table class="client-table">
            <tr><td>Cliente:</td><td>${item.cliente?.nombre || '—'}</td></tr>
            <tr><td>Doc. Cliente:</td><td>${item.cliente?.cedula || '—'}</td></tr>
            <tr><td>Dirección:</td><td>${item.cliente?.direccion || '—'}</td></tr>
            <tr><td>Nro Teléfono:</td><td>${item.cliente?.telefono || '—'}</td></tr>
          </table>

          <table class="prod-table">
            <thead>
              <tr>
                <th>Cantidad</th>
                <th>Concepto/Referencia</th>
                <th style="text-align:right">Precio</th>
                <th style="text-align:right">Sub-Total</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>${cant}</td>
                <td style="font-weight:600">${item.modelo}</td>
                <td style="text-align:right">${symbol} ${formatMonto(precioUnitPdf)}</td>
                <td style="text-align:right; font-weight:700">${symbol} ${formatMonto(precioTotalPdf)}</td>
              </tr>
            </tbody>
          </table>

          <div class="desc-box">
            <span style="color:#0ea5e9; font-weight:700; font-size:11px; text-transform:uppercase">Descripción:</span>
            <div style="margin-top:4px; color:#444; white-space:pre-wrap">${desc}</div>
          </div>
          
          ${obs ? `
          <div style="margin-top:16px">
            <span style="color:#0ea5e9; font-weight:700; font-size:11px; text-transform:uppercase">Observaciones:</span>
            <div style="margin-top:4px; color:#444; white-space:pre-wrap; font-size:11px">${obs}</div>
          </div>` : ''}

          <table class="pay-table">
            <thead>
              <tr>
                <th>Método de Pago</th>
                <th style="text-align:right">Monto</th>
              </tr>
            </thead>
            <tbody>
              ${metodos.filter(m => (Number(m.monto || m.montoUSD) || 0) > 0).map(m => {
                const esBs = isPagoBs(m);
                const montoStr = esBs
                  ? `Bs ${formatMonto(m.monto)}`
                  : `$ ${formatMonto(m.montoUSD != null ? m.montoUSD : m.monto)}`;
                return `<tr><td>${m.metodo}</td><td style="text-align:right">${montoStr}</td></tr>`;
              }).join('')}

              <tr style="border-top: 2px solid #222;">
                <td style="font-weight:800; font-size:14px">Total de la venta:</td>
                <td style="text-align:right; font-weight:800; font-size:14px">${symbol} ${formatMonto(precioTotalPdf)}</td>
              </tr>

              ${descuentoUsd > 0 ? `
              <tr>
                <td style="color:#166534">Descuento (${formatMonto(descuentoPct)}%):</td>
                <td style="text-align:right; font-weight:700; color:#166534">- ${principalBs ? `Bs ${formatMonto(descuentoUsd * tasaNum)}` : `$ ${formatMonto(descuentoUsd)}`}</td>
              </tr>` : ''}

              <tr>
                <td style="color:#666">Total pagado:</td>
                <td style="text-align:right; font-weight:700">${principalBs ? `Bs ${formatMonto(resumen.pagadoTotalBs)}` : `$ ${formatMonto(resumen.pagadoTotalUsd)}`}</td>
              </tr>

              ${descuentoUsd > 0 ? '' : `
              <tr>
                <td style="font-weight:700; color:${saldoUsd > 0 ? '#dc2626' : '#16a34a'}">${vueltoUsd > 0 ? 'Vuelto:' : 'Resta por pagar:'}</td>
                <td style="text-align:right; font-weight:800; font-size:14px; color:${saldoUsd > 0 ? '#dc2626' : '#16a34a'}">${vueltoUsd > 0 ? (principalBs ? `Bs ${formatMonto(vueltoUsd * tasaNum)}` : `$ ${formatMonto(vueltoUsd)}`) : (principalBs ? `Bs ${formatMonto(saldoUsd * tasaNum)}` : `$ ${formatMonto(saldoUsd)}`)}</td>
              </tr>`}
            </tbody>
          </table>

          <div class="warranty">
            <div style="font-weight:700; font-size:13px; margin-bottom:6px; color:#166534">
              Garantía: ${garan}. <span style="font-weight:400; font-style:italic">*Ciertas condiciones aplican</span>
            </div>
            <p style="margin:0">*El equipo se probó al momento de la entrega, disco duro, temperaturas, características, batería, pantalla, teclado, touchpad, cargador, puertos USB, speakers, micrófono, Wi-Fi, Bluetooth, webcam, bisagras, carcasa, sistema operativo, etc. La garantía cubre desperfectos que no se hayan probado y se somete a una inspección previa para valer la garantía.</p>
            <p style="margin:4px 0 0 0">*El sello de garantía tanto de cargador como laptop debe estar intacto, golpes no existentes en el momento de la entrega así como marcas de humedad invalidan la garantía.</p>
          </div>

          <div class="footer">Compra inteligente, compra en Smartbits.</div>
        </div>
      </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.onload = () => {
      setTimeout(() => {
        printWindow.print();
        printWindow.close();
      }, 300);
    };
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      
      {/* HEADER & BARRA DE ACCIÓN */}
      <div className="flex flex-col sm:flex-row justify-between items-center gap-4">
        <div className="relative w-full sm:w-96">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar por cliente, nota, modelo..."
            value={filter}
            onChange={e => setFilter(e.target.value)}
            className="w-full pl-9 pr-4 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-brand-500"
          />
        </div>

        <button
          onClick={exportCSV}
          className="flex items-center gap-2 bg-slate-800 hover:bg-slate-900 text-white font-bold px-4 py-2 rounded-xl text-sm transition-colors w-full sm:w-auto justify-center"
        >
          <Download className="w-4 h-4" /> Exportar CSV
        </button>
      </div>

      {/* TABLA UNIFICADA */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-400 flex items-center justify-center gap-2">
            <RefreshCw className="w-5 h-5 animate-spin" /> Cargando ventas y notas...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-slate-400 text-sm">
            No se encontraron registros de ventas posteriores al corte contable.
          </div>
        ) : (
          <>
            {/* Vista Tarjetas Móvil (md:hidden) */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-gray-800">
              {filtered.map(item => {
                const bloqueado = esPeriodoCerrado(item.fecha, periodosCerradosSet);
                return (
                  <div key={item.id} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-black text-slate-900 dark:text-white font-mono">
                            {item.noteNumber || 'S/N'}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {item.fecha ? new Date(item.fecha.toDate()).toLocaleDateString() : 'Pendiente'}
                          </span>
                          {bloqueado && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-gray-800 text-slate-500 text-[10px] font-bold">
                              <Lock className="w-2.5 h-2.5" /> Cerrado
                            </span>
                          )}
                        </div>
                        <h4 className="font-bold text-sm text-slate-900 dark:text-white mt-0.5 break-words">
                          {item.marca} {item.modelo}
                        </h4>
                        <p className="text-xs text-slate-500 truncate mt-0.5">
                          {item.cliente?.nombre || 'Sin nombre'}
                          {(item.cliente?.telefono || item.cliente?.cedula) && ` · ${item.cliente?.telefono || item.cliente?.cedula}`}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0 -mr-1.5 -mt-1">
                        <button
                          type="button"
                          onClick={() => handlePrint(item)}
                          aria-label="Imprimir nota"
                          className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-white hover:bg-slate-100 dark:hover:bg-gray-800 cursor-pointer"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setMobileActionVenta(item)}
                          aria-label="Opciones de venta"
                          className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-white hover:bg-slate-100 dark:hover:bg-gray-800 cursor-pointer"
                        >
                          <MoreVertical className="w-5 h-5" />
                        </button>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-gray-800 flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Venta</span>
                        <div className="flex items-baseline gap-2">
                          <span className="font-black text-base text-slate-900 dark:text-white tabular-nums">
                            ${Number(item.precio_venta_usd || 0).toFixed(2)}
                          </span>
                          {item.aplica_descuento && Number(item.descuento_pct) > 0 ? (
                            <span className="text-[11px] font-bold text-emerald-600">
                              Desc. {Number(item.descuento_pct).toFixed(2)}%
                            </span>
                          ) : Number(item.saldo_pendiente_usd) > 0 ? (
                            <span className="text-[11px] font-bold text-red-500">
                              Saldo ${Number(item.saldo_pendiente_usd).toFixed(2)}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="text-right">
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Ganancia</span>
                        {(() => {
                          const postventa = getGastoPostventa(item);
                          const gananciaNeta = getGananciaNeta(item);
                          if (gananciaNeta == null) {
                            return <span className="font-extrabold text-sm text-slate-400 tabular-nums">—</span>;
                          }
                          return (
                            <>
                              <span className={`font-extrabold text-sm tabular-nums ${gananciaNeta < 0 ? 'text-red-500' : 'text-emerald-600'}`}>
                                {gananciaNeta >= 0 ? `+$${gananciaNeta.toFixed(2)}` : `-$${Math.abs(gananciaNeta).toFixed(2)}`}
                              </span>
                              {postventa > 0 && (
                                <span
                                  className="block text-[10px] font-bold text-amber-600 dark:text-amber-400 tabular-nums"
                                  title={`Ganancia inicial: $${Number(item.ganancia).toFixed(2)} — Gastos postventa: -$${postventa.toFixed(2)}`}
                                >
                                  -${postventa.toFixed(2)} postventa
                                </span>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Vista Tabla Escritorio (hidden md:block) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-600 dark:text-gray-400">
              <thead className="text-xs text-slate-500 dark:text-gray-400 uppercase bg-slate-50 dark:bg-gray-900 border-b border-slate-200 dark:border-gray-800">
                <tr>
                  <th className="px-5 py-4">Fecha</th>
                  <th className="px-5 py-4">Nro. Nota</th>
                  <th className="px-5 py-4">Equipo</th>
                  <th className="px-5 py-4">Cliente</th>
                  <th className="px-5 py-4 text-right">Venta (USD)</th>
                  <th className="px-5 py-4 text-right">Ganancia (USD)</th>
                  <th className="px-5 py-4 text-center">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-gray-800">
                {filtered.map(item => (
                  <tr key={item.id} className="hover:bg-slate-50/50 dark:hover:bg-gray-800/40 transition-colors">
                    <td className="px-5 py-4 whitespace-nowrap text-xs text-slate-500">
                      {item.fecha ? new Date(item.fecha.toDate()).toLocaleDateString() : 'Pendiente'}
                    </td>
                    <td className="px-5 py-4 font-bold text-slate-800 text-xs">
                      {item.noteNumber || 'S/N'}
                    </td>
                    <td className="px-5 py-4 font-semibold text-slate-900">
                      {item.marca} {item.modelo}
                    </td>
                    <td className="px-5 py-4">
                      <div className="font-bold text-slate-800 text-xs">{item.cliente?.nombre || 'Sin nombre'}</div>
                      <div className="text-[11px] text-slate-400">{item.cliente?.telefono || item.cliente?.cedula}</div>
                    </td>
                    <td className="px-5 py-4 text-right font-black text-slate-900">
                      ${Number(item.precio_venta_usd || 0).toFixed(2)}
                      {item.aplica_descuento && Number(item.descuento_pct) > 0 ? (
                        <div className="text-[11px] font-bold text-emerald-600">
                          Desc. {Number(item.descuento_pct).toFixed(2)}%
                        </div>
                      ) : Number(item.saldo_pendiente_usd) > 0 ? (
                        <div className="text-[11px] font-bold text-red-500">
                          Saldo ${Number(item.saldo_pendiente_usd).toFixed(2)}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-5 py-4 text-right font-bold">
                      {(() => {
                        const postventa = getGastoPostventa(item);
                        const gananciaNeta = getGananciaNeta(item);
                        if (gananciaNeta == null) {
                          return <span className="text-slate-400">—</span>;
                        }
                        return (
                          <div>
                            <span className={`tabular-nums ${gananciaNeta < 0 ? 'text-red-500' : 'text-emerald-600'}`}>
                              {gananciaNeta >= 0 ? `+$${gananciaNeta.toFixed(2)}` : `-$${Math.abs(gananciaNeta).toFixed(2)}`}
                            </span>
                            {postventa > 0 && (
                              <div
                                className="text-[10px] font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-0.5"
                                title={`Ganancia inicial: $${Number(item.ganancia).toFixed(2)} — Gastos postventa: -$${postventa.toFixed(2)}`}
                              >
                                -${postventa.toFixed(2)} postventa
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="px-5 py-4 text-center">
                      {(() => {
                        const bloqueado = esPeriodoCerrado(item.fecha, periodosCerradosSet);
                        return (
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => handlePrint(item)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                              title="Imprimir Nota de Entrega"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            {bloqueado ? (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-gray-800 text-slate-400 text-[11px] font-bold cursor-not-allowed"
                                title="Mes cerrado · Inmutable. Registra cualquier ajuste en el mes en curso."
                              >
                                <Lock className="w-3.5 h-3.5" /> Cerrado
                              </span>
                            ) : (
                              <>
                                <button
                                  onClick={() => openEditCliente(item)}
                                  className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                  title="Editar Datos de Cliente / Laptop"
                                >
                                  <Edit2 className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => openEditPagos(item)}
                                  className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                                  title="Editar Métodos de Pago"
                                >
                                  <CreditCard className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => setDeleteModal({ open: true, item, processing: false })}
                                  className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                                  title="Borrar Venta"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </>
        )}
      </div>

      {/* ActionSheet Móvil de Venta */}
      <ActionSheet
        open={Boolean(mobileActionVenta)}
        onClose={() => setMobileActionVenta(null)}
        title={mobileActionVenta ? `${mobileActionVenta.noteNumber || 'Venta'} · ${mobileActionVenta.marca || ''} ${mobileActionVenta.modelo || ''}`.trim() : 'Opciones'}
        actions={mobileActionVenta ? (() => {
          const bloqueado = esPeriodoCerrado(mobileActionVenta.fecha, periodosCerradosSet);
          return [
            {
              key: 'print',
              label: 'Imprimir Nota de Entrega',
              icon: Printer,
              onClick: () => handlePrint(mobileActionVenta),
            },
            !bloqueado ? {
              key: 'edit-cliente',
              label: 'Editar Datos de Cliente / Equipo',
              icon: Edit2,
              onClick: () => openEditCliente(mobileActionVenta),
            } : null,
            !bloqueado ? {
              key: 'edit-pagos',
              label: 'Editar Métodos de Pago',
              icon: CreditCard,
              onClick: () => openEditPagos(mobileActionVenta),
            } : null,
            !bloqueado ? {
              key: 'delete',
              label: 'Borrar Venta',
              icon: Trash2,
              variant: 'danger',
              onClick: () => setDeleteModal({ open: true, item: mobileActionVenta, processing: false }),
            } : null,
          ];
        })() : []}
      />

      {/* MODAL: EDITAR CLIENTE / LAPTOP (ResponsiveSheet) */}
      <ResponsiveSheet
        open={editClienteModal.open}
        onClose={() => setEditClienteModal({ open: false, item: null, processing: false })}
        title="Editar Datos de la Venta"
        icon={User}
        size="sm"
        disableBackdropClose={editClienteModal.processing}
        footer={
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => setEditClienteModal({ open: false, item: null, processing: false })}
              className="flex-1 min-h-[44px] px-4 py-2.5 bg-gray-200/80 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-white font-bold rounded-xl text-xs cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={editClienteModal.processing}
              onClick={handleSaveCliente}
              className="flex-1 min-h-[44px] px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs disabled:opacity-50 cursor-pointer"
            >
              {editClienteModal.processing ? 'Guardando...' : 'Guardar Cambios'}
            </button>
          </div>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1">Nombre del Cliente</label>
            <input
              type="text"
              value={clienteData.nombre}
              onChange={e => setClienteData(p => ({ ...p, nombre: e.target.value }))}
              className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1">Cédula / RIF</label>
            <div className="flex gap-2">
              <select
                value={clienteData.tipoDoc}
                onChange={e => setClienteData(p => ({ ...p, tipoDoc: e.target.value }))}
                className="px-2.5 py-2.5 border border-slate-300 rounded-xl text-sm bg-white shrink-0"
              >
                <option value="V-">V-</option>
                <option value="J-">J-</option>
                <option value="E-">E-</option>
              </select>
              <input
                type="text"
                value={clienteData.cedula}
                onChange={e => setClienteData(p => ({ ...p, cedula: e.target.value }))}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1">Teléfono</label>
            <input
              type="text"
              value={clienteData.telefono}
              onChange={e => setClienteData(p => ({ ...p, telefono: e.target.value }))}
              className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-gray-400 mb-1">Dirección</label>
            <input
              type="text"
              value={clienteData.direccion}
              onChange={e => setClienteData(p => ({ ...p, direccion: e.target.value }))}
              className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-sm"
            />
          </div>

          {/* SECCIÓN CAMBIAR LAPTOP */}
          <div className="pt-3 border-t border-slate-100 dark:border-gray-800">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-white cursor-pointer">
              <input
                type="checkbox"
                checked={laptopEdit.cambiar}
                onChange={e => setLaptopEdit(p => ({ ...p, cambiar: e.target.checked }))}
                className="rounded text-brand-600 focus:ring-brand-500"
              />
              ¿Cambiar equipo vendido por equivocación?
            </label>

            {laptopEdit.cambiar && (
              <div className="mt-2 p-3 bg-blue-50 rounded-xl border border-blue-100 space-y-2">
                <p className="text-[11px] text-blue-700 font-medium">Selecciona el equipo correcto de inventario disponible:</p>
                <select
                  value={laptopEdit.selectedLaptopId}
                  onChange={e => setLaptopEdit(p => ({ ...p, selectedLaptopId: e.target.value }))}
                  className="w-full px-2.5 py-2.5 border border-blue-200 rounded-xl text-xs bg-white"
                >
                  <option value="">-- Seleccionar --</option>
                  {laptopsDisponibles.map(l => (
                    <option key={l.id} value={l.id}>{l.marca} {l.modelo} (Costo: ${l.costo_total})</option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>
      </ResponsiveSheet>

      {/* MODAL: EDITAR MÉTODOS DE PAGO (ResponsiveSheet) */}
      <ResponsiveSheet
        open={editPagoModal.open}
        onClose={() => setEditPagoModal({ open: false, item: null, metodosPago: [], processing: false })}
        title="Editar Métodos de Pago y Cuentas"
        icon={CreditCard}
        size="md"
        disableBackdropClose={editPagoModal.processing}
        footer={
          <div className="space-y-2.5">
            <div className="flex justify-between items-center text-sm font-bold text-slate-800 dark:text-white">
              <span>Nuevo Total Venta:</span>
              <span className="text-base text-emerald-600 tabular-nums">
                ${editPagoModal.metodosPago.reduce((acc, p) => acc + (Number(p.montoUSD) || 0), 0).toFixed(2)} USD
              </span>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setEditPagoModal({ open: false, item: null, metodosPago: [], processing: false })}
                className="flex-1 min-h-[44px] px-4 py-2.5 bg-gray-200/80 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-white font-bold rounded-xl text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={editPagoModal.processing}
                onClick={handleSavePagos}
                className="flex-1 min-h-[44px] px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs disabled:opacity-50 cursor-pointer"
              >
                {editPagoModal.processing ? 'Guardando...' : 'Re-calcular y Guardar'}
              </button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Configuración de Tasa si hay pagos en Bs */}
          <div className="bg-amber-50 p-3 rounded-xl border border-amber-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <label className="block text-xs font-bold text-amber-900">Tasa de Cambio (Bs / $)</label>
                <p className="text-[11px] text-amber-700">Requerida para convertir pagos en Bolívares</p>
              </div>
              <div className="relative w-full sm:w-32">
                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-amber-700 text-xs font-bold">Bs</span>
                <input
                  type="text"
                  value={editPagoModal.tasaModal}
                  onChange={e => updateModalTasa(e.target.value)}
                  placeholder="Ej: 95.50"
                  className="w-full pl-8 pr-2.5 py-2 border border-amber-300 rounded-xl text-xs font-bold bg-white text-right focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {editPagoModal.metodosPago.map((pago, index) => {
              const esBs = pago.moneda === 'BS';
              const cuentasDisponibles = esBs ? cuentasBS : cuentasUSD;

              return (
                <div key={index} className={`p-3 rounded-xl border space-y-2.5 ${esBs ? 'bg-amber-50/50 border-amber-200' : 'bg-slate-50 border-slate-200'}`}>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 relative">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-0.5">Método</label>
                      <select
                        value={pago.metodo}
                        onChange={e => updatePagoMetodo(index, e.target.value)}
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs bg-white font-medium"
                      >
                        {METODOS_PAGO_OPCIONES.map(grp => (
                          <optgroup key={grp.grupo} label={grp.grupo}>
                            {grp.metodos.map(m => (
                              <option key={m} value={m}>{m}</option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-end gap-2">
                      <div className="flex-1 min-w-0">
                        <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-0.5">
                          Cuenta ({esBs ? 'BS' : 'USD'})
                        </label>
                        <select
                          value={pago.cuentaKey || ''}
                          onChange={e => {
                            const list = [...editPagoModal.metodosPago];
                            list[index].cuentaKey = e.target.value;
                            setEditPagoModal(p => ({ ...p, metodosPago: list }));
                          }}
                          className={`w-full px-2.5 py-2 border rounded-lg text-xs bg-white font-medium ${esBs ? 'border-amber-300 text-amber-900' : 'border-slate-300 text-slate-800'}`}
                        >
                          {cuentasDisponibles.map(c => (
                            <option key={c.key} value={c.key}>
                              {c.label} ({c.moneda})
                            </option>
                          ))}
                        </select>
                      </div>

                      {editPagoModal.metodosPago.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const list = editPagoModal.metodosPago.filter((_, i) => i !== index);
                            setEditPagoModal(p => ({ ...p, metodosPago: list }));
                          }}
                          className="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-red-600 rounded-lg hover:bg-white transition-colors shrink-0 cursor-pointer"
                          title="Eliminar método"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                    <div className="flex-1">
                      <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-0.5">
                        Monto en {esBs ? 'Bolívares (Bs)' : 'Dólares ($)'}
                      </label>
                      <div className="relative">
                        <span className={`absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold ${esBs ? 'text-amber-700' : 'text-slate-400'}`}>
                          {esBs ? 'Bs' : '$'}
                        </span>
                        <input
                          type="text"
                          value={esBs ? (pago.monto || '') : (pago.montoUSD || '')}
                          onChange={e => updatePagoMonto(index, e.target.value)}
                          placeholder={esBs ? "Ej: 489090" : "0.00"}
                          className="w-full pl-8 pr-2.5 py-2 border border-slate-300 rounded-lg text-xs font-bold bg-white text-right"
                        />
                      </div>
                    </div>

                    {esBs && (
                      <div className="text-right sm:pt-3">
                        <span className="text-[11px] text-slate-500">Equivalente: </span>
                        <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-md border border-emerald-200 tabular-nums">
                          ≈ ${(Number(pago.montoUSD) || 0).toFixed(2)} USD
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setEditPagoModal(p => ({
                  ...p,
                  metodosPago: [...p.metodosPago, {
                    metodo: 'Efectivo',
                    cuentaKey: 'efectivo',
                    montoUSD: '',
                    monto: '',
                    moneda: 'USD'
                  }]
                }));
              }}
              className="min-h-[40px] text-xs font-bold text-brand-600 hover:text-brand-700 flex items-center gap-1 pt-1 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Agregar otro método de pago
            </button>
          </div>
        </div>
      </ResponsiveSheet>

      {/* MODAL: BORRAR VENTA (ResponsiveSheet) */}
      <ResponsiveSheet
        open={Boolean(deleteModal.open && deleteModal.item)}
        onClose={() => !deleteModal.processing && setDeleteModal({ open: false, item: null, processing: false })}
        title="¿Borrar esta venta?"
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
              {deleteModal.processing ? 'Borrando...' : 'Sí, confirmar borrado'}
            </button>
          </div>
        }
      >
        {deleteModal.item && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600 dark:text-gray-400 leading-relaxed">
              Esta acción descontará automáticamente el monto ingresado de la caja y pondrá el equipo nuevamente en estado "Disponible".
            </p>
            <div className="bg-slate-50 dark:bg-gray-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-gray-700 text-xs space-y-1.5">
              <p><span className="font-bold text-slate-700 dark:text-white">Equipo:</span> {deleteModal.item.marca} {deleteModal.item.modelo}</p>
              <p><span className="font-bold text-slate-700 dark:text-white">Monto:</span> ${Number(deleteModal.item.precio_venta_usd).toFixed(2)}</p>
              <p><span className="font-bold text-slate-700 dark:text-white">Cliente:</span> {deleteModal.item.cliente?.nombre}</p>
            </div>
          </div>
        )}
      </ResponsiveSheet>

    </div>
  );
}
