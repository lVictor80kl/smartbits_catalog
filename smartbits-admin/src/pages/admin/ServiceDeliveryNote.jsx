import { useState, useEffect, useRef } from 'react';
import { ArrowLeft, Download, Loader2, Plus, X, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCuentasCaja, parseDecimalInput } from '../../utils/useCuentasCaja';
import { parseTasaInput, formatearDecimalInput } from '../../utils/numeros';
import { calcularResumenVenta, pagosSinMonto } from '../../utils/resumenVenta';
import TasasChipsSelector from '../../components/TasasChipsSelector';
import TasasCambioModal from '../../components/TasasCambioModal';
import MobilePreviewScaler from '../../components/ui/MobilePreviewScaler';

export default function ServiceDeliveryNote() {
  const [mobileTab, setMobileTab] = useState('edit'); // 'edit' | 'preview'
  const noteRef = useRef(null);

  // Auto-generate note number
  const [noteNumber, setNoteNumber] = useState(() => {
    const num = Math.floor(10000 + Math.random() * 90000);
    return `${String(num).slice(0, 3)}-${String(num).slice(3)}`;
  });

  const formatDate = (date) => {
    const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    return `${date.getDate()} de ${months[date.getMonth()]} del ${date.getFullYear()}`;
  };

  const formatDateFile = (date) => {
    const dd = String(date.getDate()).padStart(2, '0');
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const yyyy = date.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  };

  const [fecha, setFecha] = useState(formatDate(new Date()));

  const [cliente, setCliente] = useState({
    nombre: '',
    tipoDoc: 'V-',
    cedula: '',
    prefijoTlf: '0414-',
    telefono: '',
    direccion: '',
  });

  const { todasCuentas, tasaCambio, getTasaActivaBadge } = useCuentasCaja();
  const [modalTasasOpen, setModalTasasOpen] = useState(false);
  const tasaBadge = getTasaActivaBadge ? getTasaActivaBadge() : { label: 'Dólar', color: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40' };

  const [pagos, setPagos] = useState([
    { metodo: 'Efectivo $', cuentaKey: 'efectivo', monto: '' }
  ]);

  // Si es true, el saldo pendiente se considera un descuento y se refleja en %
  const [aplicaDescuento, setAplicaDescuento] = useState(false);

  const [equipoRecibido, setEquipoRecibido] = useState('');
  const [descripcionServicio, setDescripcionServicio] = useState('');
  const [costoServicio, setCostoServicio] = useState('');
  const [garantia, setGarantia] = useState('1 mes');
  const [observaciones, setObservaciones] = useState('');

  const METODOS_PAGO_OPCIONES = [
    // USD
    { label: 'Efectivo $', moneda: 'USD', defaultCuenta: 'efectivo' },
    { label: 'Zelle', moneda: 'USD', defaultCuenta: 'zelle' },
    { label: 'Binance (USDT)', moneda: 'USD', defaultCuenta: 'binance' },
    { label: 'Binance Pay', moneda: 'USD', defaultCuenta: 'binance' },
    { label: 'Zinli', moneda: 'USD', defaultCuenta: 'zinli' },
    { label: 'Bancamiga $', moneda: 'USD', defaultCuenta: 'bancamiga' },
    { label: 'PayPal', moneda: 'USD', defaultCuenta: 'paypal' },
    { label: 'Otro USD', moneda: 'USD', defaultCuenta: 'efectivo' },
    // BS
    { label: 'Pago Móvil', moneda: 'BS', defaultCuenta: 'venezuela' },
    { label: 'Transferencia Bs', moneda: 'BS', defaultCuenta: 'venezuela' },
    { label: 'Bancamiga Bs', moneda: 'BS', defaultCuenta: 'venezuela' },
    { label: 'Efectivo Bs', moneda: 'BS', defaultCuenta: 'bolivares_bs' },
    { label: 'Otro Bs', moneda: 'BS', defaultCuenta: 'bolivares_bs' }
  ];

  const addPago = () => {
    setPagos(prev => [...prev, { metodo: 'Efectivo $', cuentaKey: 'efectivo', monto: '' }]);
  };

  const removePago = (index) => {
    setPagos(prev => prev.filter((_, i) => i !== index));
  };

  const updatePago = (index, field, value) => {
    setPagos(prev => prev.map((p, i) => i === index ? { ...p, [field]: value } : p));
  };

  const isPagoBs = (pago) => {
    if (!pago) return false;
    if (pago.cuentaKey) {
      const c = todasCuentas.find(acc => acc.key === pago.cuentaKey);
      if (c) return c.moneda === 'BS';
    }
    const def = METODOS_PAGO_OPCIONES.find(m => m.label === pago.metodo);
    if (def) return def.moneda === 'BS';
    const mLower = (pago.metodo || '').toLowerCase();
    return mLower.includes('pago móvil') || mLower.includes('pago movil') || mLower.includes('transferencia') || mLower.includes('bs') || mLower.includes('bolivar');
  };

  const updatePagoMetodo = (index, nuevoMetodo) => {
    const metodoDef = METODOS_PAGO_OPCIONES.find(m => m.label === nuevoMetodo);
    const esBs = metodoDef ? metodoDef.moneda === 'BS' : (
      nuevoMetodo.toLowerCase().includes('pago') ||
      nuevoMetodo.toLowerCase().includes('bs') ||
      nuevoMetodo.toLowerCase().includes('transferencia')
    );

    const cuentasValidas = todasCuentas.filter(c => esBs ? c.moneda === 'BS' : c.moneda !== 'BS');

    let defaultCuenta = '';
    if (metodoDef?.defaultCuenta && cuentasValidas.some(c => c.key === metodoDef.defaultCuenta)) {
      defaultCuenta = metodoDef.defaultCuenta;
    } else if (esBs && nuevoMetodo.toLowerCase().includes('bancamiga')) {
      const bancamigaBs = cuentasValidas.find(c => c.label.toLowerCase().includes('bancamiga'));
      defaultCuenta = bancamigaBs ? bancamigaBs.key : (cuentasValidas[0]?.key || 'venezuela');
    } else {
      defaultCuenta = cuentasValidas[0]?.key || (esBs ? 'venezuela' : 'efectivo');
    }

    setPagos(prev => prev.map((p, i) => i === index ? {
      ...p,
      metodo: nuevoMetodo,
      cuentaKey: defaultCuenta
    } : p));
  };

  const costoServicioNum = parseDecimalInput(costoServicio);

  const [tasa, setTasa] = useState('');

  // Auto-populate default rate from Finanzas
  useEffect(() => {
    if (tasaCambio && !tasa) {
      setTasa(formatearDecimalInput(tasaCambio));
    }
  }, [tasaCambio]);

  const tasaNum = parseTasaInput(tasa);
  const formatMonto = (val) => Number(val || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 });

  const precioDisplay = costoServicioNum;

  const tienePagosEnBs = pagos.some(p => isPagoBs(p));
  const tasaRequeridaFaltante = tienePagosEnBs && tasaNum <= 0;

  // Resumen por moneda (Bs / USD) con descuento aplicado
  const resumen = calcularResumenVenta({
    precioTotalUsd: precioDisplay,
    pagos,
    tasaNum,
    esPagoBs: isPagoBs,
    aplicaDescuento,
  });

  const fmtUsd = (valor) => `$${formatMonto(valor)}`;
  const fmtBs = (valor) => `Bs ${formatMonto(valor)}`;

  // Si un metodo de pago esta seleccionado, el monto es obligatorio
  const metodosSinMonto = pagosSinMonto(pagos);

  // El total principal de la nota va en Bs si existe al menos un pago en Bs
  const totalPrincipal = resumen.principalBs ? fmtBs(resumen.totalBs) : fmtUsd(resumen.totalUsd);
  const totalPrincipalEq = resumen.principalBs ? `≈ ${fmtUsd(resumen.totalUsd)}` : null;

  const handleDownloadPDF = () => {
    if (metodosSinMonto.length > 0) {
      alert(`Atención: Escribe el monto del método de pago: ${metodosSinMonto.join(', ')}. Cada método de pago seleccionado debe tener su monto.`);
      return;
    }

    if (tienePagosEnBs && tasaNum <= 0) {
      alert('Atención: Tienes pagos registrados en Bolívares (Bs). Debes ingresar una tasa de cambio válida (ej: 95.50) para poder calcular el total y generar la nota.');
      return;
    }

    const element = noteRef.current;
    if (!element) return;

    const clientName = cliente.nombre.trim().replace(/\s+/g, '_') || 'Cliente';
    const fileName = `${clientName}_NDE_ST_${formatDateFile(new Date())}`;

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      alert('Por favor permite las ventanas emergentes para descargar el PDF.');
      return;
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>${fileName}</title>
        <style>
          @page {
            size: letter;
            margin: 15mm;
          }
          body {
            margin: 0;
            padding: 0;
            background: #fff;
          }
        </style>
      </head>
      <body>
        ${element.innerHTML}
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
    <div className="max-w-5xl mx-auto pb-20 md:pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 sm:mb-6">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <Link
            to="/admin"
            className="w-10 h-10 sm:w-auto sm:h-auto sm:p-2 flex items-center justify-center bg-white border border-gray-200 rounded-xl sm:rounded-lg text-gray-500 hover:text-gray-900 transition-colors shadow-sm shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 truncate">Nota de Entrega - Servicio Técnico</h1>
            <p className="text-gray-500 text-xs sm:text-sm mt-0.5 truncate">Genera la nota para el servicio técnico</p>
          </div>
        </div>
        <button
          onClick={handleDownloadPDF}
          className="hidden md:flex bg-amber-600 hover:bg-amber-700 text-white px-5 py-2.5 rounded-lg font-medium transition-colors items-center gap-2 shadow-md shadow-amber-500/20 shrink-0 cursor-pointer"
        >
          <Download className="w-5 h-5" /> Generar e Imprimir PDF
        </button>
      </div>

      {/* Pestañas Móvil: Editar datos / Vista previa PDF */}
      <div className="md:hidden grid grid-cols-2 gap-1 p-1 mb-4 bg-gray-200/70 dark:bg-gray-800 rounded-xl">
        <button
          type="button"
          onClick={() => setMobileTab('edit')}
          className={`min-h-[40px] rounded-lg text-xs font-bold transition-all cursor-pointer ${
            mobileTab === 'edit'
              ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-xs'
              : 'text-gray-600 dark:text-gray-400'
          }`}
        >
          Editar datos
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('preview')}
          className={`min-h-[40px] rounded-lg text-xs font-bold transition-all cursor-pointer ${
            mobileTab === 'preview'
              ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-xs'
              : 'text-gray-600 dark:text-gray-400'
          }`}
        >
          Vista previa PDF
        </button>
      </div>

      {/* Editable fields */}
      <div className={`${mobileTab === 'edit' ? 'block' : 'hidden'} md:block bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-6 mb-6 space-y-4`}>
        <h2 className="font-semibold text-gray-900 text-lg">Datos del Cliente</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Fecha</label>
            <input
              type="text" value={fecha} onChange={(e) => setFecha(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Nro. de Nota</label>
            <input
              type="text" value={noteNumber} onChange={(e) => setNoteNumber(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Nombre del Cliente</label>
            <input
              type="text" value={cliente.nombre} onChange={(e) => setCliente(p => ({ ...p, nombre: e.target.value.toUpperCase() }))}
              placeholder="Ej: SALMA SILVA"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Doc. Cliente (Cédula/RIF)</label>
            <div className="flex gap-2">
              <select
                value={cliente.tipoDoc}
                onChange={(e) => setCliente(p => ({ ...p, tipoDoc: e.target.value }))}
                className="px-2 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none bg-white"
              >
                <option value="V-">V-</option>
                <option value="J-">J-</option>
                <option value="E-">E-</option>
              </select>
              <input
                type="text" value={cliente.cedula}
                onChange={(e) => {
                  const numbers = e.target.value.replace(/\D/g, '');
                  const formatted = numbers.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
                  setCliente(p => ({ ...p, cedula: formatted }));
                }}
                placeholder="25.535.271"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Dirección</label>
            <input
              type="text" value={cliente.direccion} onChange={(e) => setCliente(p => ({ ...p, direccion: e.target.value }))}
              placeholder="Ej: Guacara, Carabobo"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Nro. Teléfono</label>
            <div className="flex gap-2">
              <select
                value={cliente.prefijoTlf}
                onChange={(e) => setCliente(p => ({ ...p, prefijoTlf: e.target.value, telefono: '' }))}
                className="px-2 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none bg-white"
              >
                <option value="0414-">0414</option>
                <option value="0424-">0424</option>
                <option value="0412-">0412</option>
                <option value="0416-">0416</option>
                <option value="0426-">0426</option>
                <option value="">Manual</option>
              </select>
              {cliente.prefijoTlf === '' ? (
                <input
                  type="text" value={cliente.telefono}
                  onChange={(e) => setCliente(p => ({ ...p, telefono: e.target.value }))}
                  placeholder="Ej: +58 414 1234567"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                />
              ) : (
                <input
                  type="text" value={cliente.telefono}
                  onChange={(e) => {
                    const numbers = e.target.value.replace(/\D/g, '').slice(0, 7);
                    setCliente(p => ({ ...p, telefono: numbers }));
                  }}
                  placeholder="4229140"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                />
              )}
            </div>
          </div>
        </div>

        <hr className="my-4 border-gray-200" />

        <h2 className="font-semibold text-gray-900 text-lg">Equipo Recibido</h2>
        <input
          type="text" value={equipoRecibido} onChange={(e) => setEquipoRecibido(e.target.value)}
          placeholder="Ej: Laptop Dell Inspiron 15, Mouse Logitech MX Master, etc."
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none"
        />

        <hr className="my-4 border-gray-200" />

        <h2 className="font-semibold text-gray-900 text-lg">Descripción del Servicio Técnico</h2>
        <textarea
          value={descripcionServicio}
          onChange={(e) => setDescripcionServicio(e.target.value)}
          placeholder="Ej: Cambio de pantalla, limpieza interna, reinstalación de sistema operativo, cambio de batería..."
          rows="4"
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none resize-y"
        />

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Costo del Servicio ($)</label>
            <input
              type="number" min="0" step="0.01"
              value={costoServicio}
              onChange={(e) => setCostoServicio(e.target.value)}
              placeholder="0.00"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Garantía del Servicio</label>
            <input
              type="text" value={garantia} onChange={(e) => setGarantia(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none"
            />
          </div>
        </div>

        <hr className="my-4 border-gray-200" />

        <h2 className="font-semibold text-gray-900 text-lg">Métodos de Pago</h2>
        <div className="space-y-3">
          {pagos.map((pago, index) => {
            const esEnBs = isPagoBs(pago);
            const cuentasFiltradas = todasCuentas.filter(c => esEnBs ? c.moneda === 'BS' : c.moneda !== 'BS');
            return (
              <div key={index} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 p-3 bg-gray-50 border border-gray-200 rounded-lg">
                <div className="flex items-center gap-2 flex-1">
                  {/* Método (Nombre para PDF) agrupado por moneda */}
                  <select
                    value={pago.metodo}
                    onChange={(e) => updatePagoMetodo(index, e.target.value)}
                    className="px-3 py-2 bg-white border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none font-medium"
                  >
                    <optgroup label="Dólares (USD)">
                      {METODOS_PAGO_OPCIONES.filter(o => o.moneda === 'USD').map(o => (
                        <option key={o.label} value={o.label}>{o.label}</option>
                      ))}
                    </optgroup>
                    <optgroup label="Bolívares (BS)">
                      {METODOS_PAGO_OPCIONES.filter(o => o.moneda === 'BS').map(o => (
                        <option key={o.label} value={o.label}>{o.label}</option>
                      ))}
                    </optgroup>
                  </select>

                  {/* Cuenta de Finanzas (Filtrada por moneda estricta) */}
                  <select
                    value={pago.cuentaKey || (cuentasFiltradas[0]?.key || (esEnBs ? 'venezuela' : 'efectivo'))}
                    onChange={(e) => updatePago(index, 'cuentaKey', e.target.value)}
                    className="px-3 py-2 bg-white border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-amber-500 outline-none text-gray-700 font-medium"
                    title="Cuenta de Finanzas a la que ingresa el dinero"
                  >
                    {cuentasFiltradas.map(acc => (
                      <option key={acc.key} value={acc.key}>
                        {acc.label} ({acc.moneda})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2 flex-1">
                  <div className="relative flex-1">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm font-medium">{esEnBs ? 'Bs' : '$'}</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={pago.monto}
                      onChange={(e) => updatePago(index, 'monto', e.target.value)}
                      placeholder="0.00"
                      className={`w-full pl-8 pr-3 py-2 bg-white border rounded-lg text-sm outline-none font-semibold ${
                        parseDecimalInput(pago.monto) <= 0
                          ? 'border-red-400 focus:ring-2 focus:ring-red-400'
                          : 'border-gray-300 focus:ring-2 focus:ring-amber-500'
                      }`}
                    />
                  </div>
                  {esEnBs && tasaNum > 0 && (
                    <span className="text-xs text-gray-500 font-medium whitespace-nowrap bg-white px-2 py-1.5 border border-gray-200 rounded-md">
                      ≈ ${formatMonto(parseDecimalInput(pago.monto) / tasaNum)}
                    </span>
                  )}
                  {pagos.length > 1 && (
                    <button onClick={() => removePago(index)} className="p-1.5 text-red-400 hover:text-red-600 transition-colors">
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          <button
            onClick={addPago}
            className="flex items-center gap-2 text-sm text-amber-600 hover:text-amber-700 font-medium transition-colors mt-2"
          >
            <Plus className="w-4 h-4" /> Agregar método de pago
          </button>
          {metodosSinMonto.length > 0 && (
            <p className="mt-2 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5">
              ⚠️ Escribe el monto de: {metodosSinMonto.join(', ')}. Cada método de pago seleccionado debe tener su monto.
            </p>
          )}
        </div>

        <div className={`mt-3 p-3 rounded-lg border transition-all ${
          tasaRequeridaFaltante 
            ? 'bg-red-50 border-red-300 ring-2 ring-red-400' 
            : 'bg-amber-50 border-amber-200'
        }`}>
          <div className="flex items-center justify-between mb-1">
            <label className={`block text-sm font-bold ${tasaRequeridaFaltante ? 'text-red-800' : 'text-amber-800'}`}>
              Tasa de cambio (Bs por $) {tienePagosEnBs && <span className="text-red-600 font-bold">* Obligatoria para pagos en Bs</span>}
            </label>
            {tasaCambio > 0 && (
              <button
                type="button"
                onClick={() => setModalTasasOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs text-amber-900 bg-amber-100 hover:bg-amber-200 px-2.5 py-1 rounded-lg font-bold border border-amber-300 transition-all active:scale-95 cursor-pointer shadow-2xs"
                title="Click para abrir el panel de tasas y cambiar la tasa activa"
              >
                <TrendingUp className="w-3.5 h-3.5 text-amber-800" />
                <span>Tasa predeterminada Finanzas: {formatMonto(tasaCambio)} Bs/$</span>
                <span className={`text-[10px] font-black uppercase px-1.5 py-0.2 rounded-full border ${tasaBadge.color}`}>
                  {tasaBadge.label}
                </span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-slate-700">1 $ =</span>
            <input
              type="text"
              inputMode="decimal"
              value={tasa}
              onChange={(e) => setTasa(e.target.value)}
              placeholder="Ej: 95.50"
              className={`w-40 px-3 py-2 border rounded-lg text-sm font-bold outline-none bg-white ${
                tasaRequeridaFaltante
                  ? 'border-red-500 focus:ring-2 focus:ring-red-500 text-red-900'
                  : 'border-amber-300 focus:ring-2 focus:ring-amber-400 text-slate-900'
              }`}
            />
            <span className="text-sm font-medium text-slate-700">Bs</span>
            {tasaCambio > 0 && parseTasaInput(tasa) !== tasaCambio && (
              <button
                type="button"
                onClick={() => setTasa(formatearDecimalInput(tasaCambio))}
                className="text-xs text-amber-800 underline hover:text-amber-900 font-medium ml-2"
              >
                Usar tasa de Finanzas
              </button>
            )}
          </div>
          <TasasChipsSelector 
            valorActual={tasa} 
            onSeleccionar={(t) => setTasa(String(t))} 
          />
          {tasaRequeridaFaltante ? (
            <p className="text-xs text-red-600 font-semibold mt-1">
              ⚠️ Tienes métodos de pago en Bolívares. Es obligatorio indicar la tasa para calcular la conversión y actualizar la caja.
            </p>
          ) : (
            <p className="text-xs text-amber-600 mt-1">Se usa para calcular el equivalente en USD de los pagos en Bs.</p>
          )}
        </div>

        {/* Descuento */}
        <div className="mt-4 p-3 bg-white border border-slate-200 rounded-lg">
          <label className="flex items-start gap-3 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={aplicaDescuento}
              onChange={(e) => setAplicaDescuento(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-2 focus:ring-amber-500 cursor-pointer"
            />
            <span>
              <span className="block text-sm font-semibold text-slate-800">El saldo pendiente corresponde a un descuento</span>
              <span className="block text-xs text-slate-500">
                Al marcarlo, la diferencia se calcula automáticamente como descuento en % y el total a pagar queda igual a lo pagado.
              </span>
            </span>
          </label>
          {resumen.descuentoActivo && (
            <p className="mt-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1.5">
              Descuento aplicado: {formatMonto(resumen.descuentoPct)}% · {resumen.principalBs ? fmtBs(resumen.descuentoBs) : fmtUsd(resumen.descuentoUsd)}
              {resumen.principalBs && <span className="ml-1 font-medium">≈ {fmtUsd(resumen.descuentoUsd)}</span>}
            </p>
          )}
        </div>

        {/* Summary Panel */}
        <div className="mt-4 p-4 bg-slate-50 border border-slate-200 rounded-lg">
          <h3 className="text-sm font-semibold text-slate-700 mb-3 uppercase tracking-wider">Resumen de Venta</h3>
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Total de la Venta:</span>
              <span className="font-bold text-slate-900">
                {totalPrincipal}
                {totalPrincipalEq && <span className="ml-1 text-xs font-medium text-slate-500">{totalPrincipalEq}</span>}
              </span>
            </div>

            {resumen.descuentoActivo && (
              <div className="flex justify-between text-sm">
                <span className="text-slate-600">Descuento ({formatMonto(resumen.descuentoPct)}%):</span>
                <span className="font-bold text-emerald-600">
                  - {resumen.principalBs ? fmtBs(resumen.descuentoBs) : fmtUsd(resumen.descuentoUsd)}
                  {resumen.principalBs && <span className="ml-1 text-xs font-medium text-slate-500">≈ {fmtUsd(resumen.descuentoUsd)}</span>}
                </span>
              </div>
            )}

            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Total Pagado:</span>
              <span className="font-bold text-blue-600">
                {resumen.principalBs ? fmtBs(resumen.pagadoTotalBs) : fmtUsd(resumen.pagadoTotalUsd)}
                {resumen.principalBs && <span className="ml-1 text-xs font-medium text-slate-500">≈ {fmtUsd(resumen.pagadoTotalUsd)}</span>}
              </span>
            </div>

            {!resumen.descuentoActivo && (
              <div className="flex justify-between text-sm">
                <span className="text-slate-600">{resumen.vueltoUsd > 0 ? 'Vuelto:' : 'Resta por Pagar:'}</span>
                <span className={`font-bold ${resumen.vueltoUsd > 0 || resumen.saldoPendienteUsd <= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {resumen.vueltoUsd > 0
                    ? (resumen.principalBs ? fmtBs(resumen.vueltoBs) : fmtUsd(resumen.vueltoUsd))
                    : (resumen.principalBs ? fmtBs(resumen.saldoPendienteBs) : fmtUsd(resumen.saldoPendienteUsd))}
                  {resumen.principalBs && (
                    <span className="ml-1 text-xs font-medium text-slate-500">
                      ≈ {fmtUsd(resumen.vueltoUsd > 0 ? resumen.vueltoUsd : resumen.saldoPendienteUsd)}
                    </span>
                  )}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="mt-4">
          <label className="block text-sm font-medium text-gray-700 mb-1">Observaciones</label>
          <textarea
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
            rows="3"
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none resize-y"
          />
        </div>
      </div>

      {/* ===== PDF PREVIEW ===== */}
      <div className={`${mobileTab === 'preview' ? 'block' : 'hidden'} md:block bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden`}>
        <div className="bg-gray-50 px-4 sm:px-6 py-3 border-b border-gray-200 flex items-center justify-between">
          <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Vista previa del PDF</span>
          <span className="md:hidden text-[11px] text-gray-400">Ajustada al ancho de pantalla</span>
        </div>

        <MobilePreviewScaler paperWidth={720}>
        <div ref={noteRef} style={{ padding: '40px', fontFamily: "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif", color: '#222', background: '#fff', maxWidth: '720px', margin: '0 auto' }}>
          {/* Logo */}
          <div style={{ textAlign: 'center', marginBottom: '24px' }}>
            <img
              src="/logo-black.png"
              alt="Smartbits"
              style={{ height: '55px', display: 'block', margin: '0 auto' }}
              crossOrigin="anonymous"
            />
          </div>

          {/* Title */}
          <h1 style={{ textAlign: 'center', fontSize: '20px', fontWeight: '700', color: '#1a1a1a', borderBottom: '3px solid #f59e0b', paddingBottom: '8px', marginBottom: '20px', letterSpacing: '2px' }}>
            NOTA DE ENTREGA - SERVICIO TÉCNICO
          </h1>

          {/* Note number + date */}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '20px', fontSize: '13px' }}>
            <div>
              <span style={{ color: '#666' }}>Fecha: </span>
              <strong>{fecha}</strong>
            </div>
            <div>
              <span style={{ color: '#b45309', fontWeight: '600' }}>Nro: </span>
              <span style={{ background: '#fffbeb', padding: '2px 10px', borderRadius: '4px', fontWeight: '700', border: '1px solid #fde68a' }}>{noteNumber}</span>
            </div>
          </div>

          {/* Client info */}
          <table style={{ width: '100%', fontSize: '13px', marginBottom: '20px', borderCollapse: 'collapse' }}>
            <tbody>
              <tr>
                <td style={{ padding: '5px 0', color: '#666', width: '120px' }}>Cliente:</td>
                <td style={{ padding: '5px 0', fontWeight: '600' }}>{cliente.nombre || '—'}</td>
              </tr>
              <tr>
                <td style={{ padding: '5px 0', color: '#666' }}>Doc. Cliente:</td>
                <td style={{ padding: '5px 0', fontWeight: '600' }}>{cliente.cedula ? `${cliente.tipoDoc}${cliente.cedula}` : '—'}</td>
              </tr>
              <tr>
                <td style={{ padding: '5px 0', color: '#666' }}>Dirección:</td>
                <td style={{ padding: '5px 0', fontWeight: '600' }}>{cliente.direccion || '—'}</td>
              </tr>
              <tr>
                <td style={{ padding: '5px 0', color: '#666' }}>Nro Teléfono:</td>
                <td style={{ padding: '5px 0', fontWeight: '600' }}>{cliente.telefono ? `${cliente.prefijoTlf}${cliente.telefono}` : '—'}</td>
              </tr>
            </tbody>
          </table>

          {/* Equipo recibido */}
          {equipoRecibido && (
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px 14px', marginBottom: '16px', fontSize: '12px' }}>
              <span style={{ color: '#64748b', fontWeight: '700', fontSize: '10px', textTransform: 'uppercase' }}>Equipo Recibido:</span>
              <div style={{ marginTop: '4px', fontWeight: '600', color: '#1e293b' }}>{equipoRecibido}</div>
            </div>
          )}

          {/* Descripción del servicio */}
          <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', padding: '14px 16px', marginBottom: '16px', fontSize: '12px', lineHeight: '1.8' }}>
            <span style={{ color: '#b45309', fontWeight: '700', fontSize: '11px', textTransform: 'uppercase' }}>Descripción del Servicio Técnico:</span>
            <div style={{ marginTop: '6px', color: '#444', whiteSpace: 'pre-wrap' }}>{descripcionServicio || '—'}</div>
          </div>

          {/* Servicio table */}
          {(() => {
            const isPdfInBs = resumen.tieneMetodoBs && tasaNum > 0;
            const precioTotalPdf = isPdfInBs ? precioDisplay * tasaNum : precioDisplay;
            const currencySymbol = isPdfInBs ? 'Bs' : '$';

            return (
              <>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', marginBottom: '20px' }}>
                  <thead>
                    <tr style={{ background: '#fffbeb', borderBottom: '2px solid #f59e0b' }}>
                      <th style={{ padding: '8px 10px', textAlign: 'left', color: '#b45309', fontWeight: '700', fontSize: '11px', textTransform: 'uppercase' }}>Servicio</th>
                      <th style={{ padding: '8px 10px', textAlign: 'right', color: '#b45309', fontWeight: '700', fontSize: '11px', textTransform: 'uppercase' }}>Costo</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ padding: '10px', fontWeight: '600' }}>Servicio Técnico</td>
                      <td style={{ padding: '10px', textAlign: 'right', fontWeight: '700' }}>{currencySymbol} {formatMonto(precioTotalPdf)}</td>
                    </tr>
                  </tbody>
                </table>

                {/* Observaciones */}
                {observaciones && (
                  <div style={{ marginBottom: '16px' }}>
                    <span style={{ color: '#b45309', fontWeight: '700', fontSize: '11px', textTransform: 'uppercase' }}>Observaciones:</span>
                    <div style={{ marginTop: '4px', color: '#444', whiteSpace: 'pre-wrap', fontSize: '11px' }}>{observaciones}</div>
                  </div>
                )}

                {/* Payment + Total */}
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', marginBottom: '12px' }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid #f59e0b' }}>
                      <th style={{ padding: '8px 10px', textAlign: 'left', color: '#b45309', fontWeight: '700', fontSize: '11px', textTransform: 'uppercase' }}>Método de Pago</th>
                      <th style={{ padding: '8px 10px', textAlign: 'right', color: '#b45309', fontWeight: '700', fontSize: '11px', textTransform: 'uppercase' }}>Monto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagos.filter(p => parseDecimalInput(p.monto) > 0).map((p, i) => {
                      const esEnBs = isPagoBs(p);
                      const montoParsed = parseDecimalInput(p.monto);
                      return (
                        <tr key={i} style={{ borderBottom: '1px solid #f3f4f6' }}>
                          <td style={{ padding: '7px 10px', fontWeight: '500' }}>{p.metodo}</td>
                          <td style={{ padding: '7px 10px', textAlign: 'right', fontWeight: '600' }}>
                            {esEnBs ? `Bs ${formatMonto(montoParsed)}` : `$ ${formatMonto(montoParsed)}`}
                          </td>
                        </tr>
                      );
                    })}

                    <tr style={{ borderTop: '2px solid #222' }}>
                      <td style={{ padding: '10px', fontWeight: '800', fontSize: '14px' }}>Total de la venta:</td>
                      <td style={{ padding: '10px', textAlign: 'right', fontWeight: '800', fontSize: '14px' }}>
                        {currencySymbol} {formatMonto(precioTotalPdf)}
                      </td>
                    </tr>

                    {resumen.descuentoActivo && (
                      <tr>
                        <td style={{ padding: '5px 10px', color: '#166534' }}>Descuento ({formatMonto(resumen.descuentoPct)}%):</td>
                        <td style={{ padding: '5px 10px', textAlign: 'right', fontWeight: '700', color: '#166534' }}>
                          - {resumen.principalBs ? `Bs ${formatMonto(resumen.descuentoBs)}` : `$ ${formatMonto(resumen.descuentoUsd)}`}
                        </td>
                      </tr>
                    )}

                    <tr>
                      <td style={{ padding: '5px 10px', color: '#666' }}>Total pagado:</td>
                      <td style={{ padding: '5px 10px', textAlign: 'right', fontWeight: '700' }}>
                        {resumen.principalBs ? `Bs ${formatMonto(resumen.pagadoTotalBs)}` : `$ ${formatMonto(resumen.pagadoTotalUsd)}`}
                      </td>
                    </tr>

                    {!resumen.descuentoActivo && (
                      <tr>
                        <td style={{ padding: '8px 10px', fontWeight: '700', color: resumen.vueltoUsd > 0 || resumen.saldoPendienteUsd <= 0 ? '#16a34a' : '#dc2626' }}>
                          {resumen.vueltoUsd > 0 ? 'Vuelto:' : 'Resta por pagar:'}
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: '800', fontSize: '14px', color: resumen.vueltoUsd > 0 || resumen.saldoPendienteUsd <= 0 ? '#16a34a' : '#dc2626' }}>
                          {resumen.vueltoUsd > 0
                            ? (resumen.principalBs ? `Bs ${formatMonto(resumen.vueltoBs)}` : `$ ${formatMonto(resumen.vueltoUsd)}`)
                            : (resumen.principalBs ? `Bs ${formatMonto(resumen.saldoPendienteBs)}` : `$ ${formatMonto(resumen.saldoPendienteUsd)}`)}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </>
            );
          })()}

          {/* Garantía */}
          <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '8px', padding: '14px 16px', fontSize: '11px', lineHeight: '1.7', color: '#15803d' }}>
            <div style={{ fontWeight: '700', fontSize: '13px', marginBottom: '6px', color: '#166534' }}>
              Garantía del Servicio: {garantia}. <span style={{ fontWeight: '400', fontStyle: 'italic' }}>*Ciertas condiciones aplican</span>
            </div>
            <p style={{ margin: 0 }}>
              *El servicio técnico se realizó de manera profesional. La garantía cubre el trabajo realizado y se aplica únicamente bajo las condiciones establecidas.
            </p>
            <p style={{ margin: '4px 0 0 0' }}>
              *Cualquier daño ocasionado por mal uso, golpes, líquidos o manipulación por terceros anula la garantía del servicio.
            </p>
          </div>

          {/* Footer */}
          <div style={{ marginTop: '30px', borderTop: '1px solid #e5e7eb', paddingTop: '12px', textAlign: 'center', color: '#aaa', fontSize: '10px' }}>
            Compra inteligente, compra en Smartbits.
          </div>
        </div>
        </MobilePreviewScaler>
      </div>

      {/* Barra fija inferior móvil para Generar e Imprimir PDF */}
      <div className="md:hidden fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-0 right-0 z-20 px-3 py-2.5 bg-white/95 dark:bg-gray-900/95 backdrop-blur-md border-t border-gray-200 dark:border-gray-800">
        <button
          type="button"
          onClick={handleDownloadPDF}
          className="w-full min-h-[44px] bg-amber-600 hover:bg-amber-700 text-white px-4 py-2.5 rounded-xl font-bold text-sm transition-colors flex items-center justify-center gap-2 shadow-md shadow-amber-500/20 cursor-pointer"
        >
          <Download className="w-4 h-4" /> Generar e Imprimir PDF
        </button>
      </div>

      {/* Modal de Tasas de Cambio */}
      <TasasCambioModal
        isOpen={modalTasasOpen}
        onClose={() => setModalTasasOpen(false)}
      />
    </div>
  );
}
