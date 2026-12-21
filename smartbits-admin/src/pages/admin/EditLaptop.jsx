import { useState, useRef, useEffect, useMemo } from 'react';
import { Save, ArrowLeft, Image as ImageIcon, CheckCircle, X, Loader2, Plus, DollarSign, Trash2, Flame, AlertTriangle, RefreshCw } from 'lucide-react';
import { Link, useNavigate, useParams, useLocation } from 'react-router-dom';
import { doc, getDoc, getDocs, updateDoc, collection, addDoc, serverTimestamp, increment, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase';
import { uploadToCloudinary } from '../../utils/imageOptimizer';
import { obtenerComisionDeCuenta } from '../../utils/bancos';
import { useCuentasCaja } from '../../utils/useCuentasCaja';
import { syncTrackingFromEbay } from '../../utils/syncTrackingFromEbay';
import {
  calcularPlanReconciliacion,
  cargarMovimientosCompraDeItem,
  aplicarPlanReconciliacionEnBatch,
} from '../../utils/reconciliarPagosCompra';
import { tieneEnvioPagado } from '../../utils/costos';
import GastosAdicionalesModal from '../../components/GastosAdicionalesModal';
import SpecCombobox from '../../components/ui/SpecCombobox';
import { useSpecsCatalog } from '../../services/specsCatalogService';
import { RAM_QUICK_CHIPS, STORAGE_QUICK_CHIPS } from '../../data/specsCatalog';


export default function EditLaptop() {
  const { id } = useParams();
  const location = useLocation();
  const ebayData = location.state?.ebayData;
  const isEditMode = Boolean(id);
  const navigate = useNavigate();
  const [loading, setLoading] = useState(isEditMode);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [duplicateLaptop, setDuplicateLaptop] = useState(null);
  const [showSuccess, setShowSuccess] = useState(false);
  const [newImageFiles, setNewImageFiles] = useState([]);
  const [newImagePreviews, setNewImagePreviews] = useState([]);
  const [existingImages, setExistingImages] = useState([]);
  const [uploadProgress, setUploadProgress] = useState('');
  const fileInputRef = useRef(null);

  const [formData, setFormData] = useState({
    modelo: '',
    marca: '',
    cpu: '',
    ram: '',
    almacenamiento: '',
    gpu: '',
    pantalla: '',
    touch: 'No',
    windows: '',
    bateria: 'Excelente',
    precio: '',
    disponibilidad: 'Disponible',
    imagenes: [],
    estadoPantalla: 10,
    estadoCarcasa: 9,
    otros: '',
    fecha_compra: '',
    precio_ebay: '',
    comision_banco: '0',
    observaciones_compra: '',

    borrador: false,
    en_oferta: false,
    precio_oferta: '',
    etiqueta_oferta: '',
  });

  // Datos de compra extra cargados desde la BD (no editables aquí):
  // gastos extra registrados vía modal + legados del flujo antiguo
  const [datosCompraExtra, setDatosCompraExtra] = useState({ gastos_extra: [], legadosUsd: 0 });

  const [pagosCompra, setPagosCompra] = useState([
    { metodoId: 'paypal', bancoNombre: 'PayPal', monto: '', comisionPct: 0 }
  ]);
  const [pagosInicialesFicha, setPagosInicialesFicha] = useState([]);
  const [movimientosCompraExistentes, setMovimientosCompraExistentes] = useState([]);
  const [forzarCrearSinPrevio, setForzarCrearSinPrevio] = useState(false);
  const [reajusteAplicado, setReajusteAplicado] = useState(false);
  const [disponibilidadInicial, setDisponibilidadInicial] = useState(null);
  const [fechaDisponibleExistente, setFechaDisponibleExistente] = useState(null);
  const [laptopOriginal, setLaptopOriginal] = useState(null);
  const [envioPendienteItem, setEnvioPendienteItem] = useState(null);
  const [gpuAutoFilled, setGpuAutoFilled] = useState(false);
  const { todasCuentas, cuentasBS = [], cuentasUSD = [], tasaCambio } = useCuentasCaja();
  const {
    catalog: specsCatalog,
    savePreset: saveSpecPreset,
    deletePreset: deleteSpecPreset,
  } = useSpecsCatalog();

  // Cargar datos actuales del equipo si estamos en modo edición
  useEffect(() => {
    const fetchLaptop = async () => {
      try {
        if (!isEditMode) {
          if (ebayData) {
            let detectMarca = '';
            const t = (ebayData.titulo || '').toLowerCase();
            if (t.includes('dell')) detectMarca = 'Dell';
            else if (t.includes('lenovo') || t.includes('thinkpad')) detectMarca = 'Lenovo';
            else if (t.includes('hp') || t.includes('hewlett')) detectMarca = 'HP';
            else if (t.includes('asus')) detectMarca = 'Asus';
            else if (t.includes('acer')) detectMarca = 'Acer';
            else if (t.includes('apple') || t.includes('macbook')) detectMarca = 'Apple';
            else if (t.includes('msi')) detectMarca = 'MSI';

            setFormData(prev => ({
              ...prev,
              modelo: ebayData.titulo || '',
              marca: detectMarca || '',
              precio_ebay: ebayData.precio ? String(ebayData.precio) : '',
              fecha_compra: ebayData.fecha_compra || new Date().toISOString().split('T')[0],
              observaciones_compra: `Orden eBay #${ebayData.orderId || ''}\nURL: ${ebayData.item_url || ''}`,
            }));

            if (ebayData.foto_url) {
              setExistingImages([ebayData.foto_url]);
            }

            if (ebayData.precio) {
              setPagosCompra([
                { metodoId: 'paypal', bancoNombre: 'PayPal', monto: String(ebayData.precio), comisionPct: 0 }
              ]);
            }

            // Detección estricta de duplicados por ebay_compra_id o un orderId real de eBay
            const ordClean = (ebayData.orderId || '').trim();
            const ebayDocId = ebayData.id;

            const isValidEbayOrderId = (ord) => {
              if (!ord || typeof ord !== 'string') return false;
              const clean = ord.replace(/^#/, '').trim().toLowerCase();
              if (!clean || clean.startsWith('order_') || clean.startsWith('order-') || clean.startsWith('item_') || clean.startsWith('ebay_') || clean.startsWith('temp_')) {
                return false;
              }
              return clean.length >= 8;
            };

            try {
              const snapLaptops = await getDocs(collection(db, 'laptops'));
              const existingMatch = snapLaptops.docs.find(d => {
                const data = d.data();
                // 1. Vinculación directa por ID de documento de compra
                if (ebayDocId && data.ebay_compra_id === ebayDocId) return true;

                // Si proviene de un lote dividido, permitir múltiples laptops bajo el mismo orderId
                if (ebayData.es_lote_dividido) return false;

                // 2. Verificación por número de orden REAL de eBay (excluyendo IDs temporales como order_1, order_2)
                if (isValidEbayOrderId(ordClean)) {
                  const normClean = ordClean.replace(/^#/, '').trim().toLowerCase();
                  const targetOrd = (data.order_id || '').replace(/^#/, '').trim().toLowerCase();
                  if (isValidEbayOrderId(targetOrd) && targetOrd === normClean) return true;
                  if (data.observaciones_compra && typeof data.observaciones_compra === 'string') {
                    if (data.observaciones_compra.toLowerCase().includes(normClean)) return true;
                  }
                }
                return false;
              });
              if (existingMatch) {
                setDuplicateLaptop({ id: existingMatch.id, ...existingMatch.data() });
              }
            } catch (dupErr) {
              console.warn('Error verificando duplicados de laptop:', dupErr);
            }
          }
          setLoading(false);
          return;
        }

        const laptopRef = doc(db, 'laptops', id);
        const laptopSnap = await getDoc(laptopRef);

        if (laptopSnap.exists()) {
          const data = laptopSnap.data();
          const imgs = data.imagenes || (data.imagen ? [data.imagen] : []);
          setFormData({
            modelo: data.modelo || '',
            marca: data.marca || '',
            cpu: data.cpu || '',
            ram: data.ram || '',
            almacenamiento: data.almacenamiento || '',
            gpu: data.gpu || '',
            pantalla: data.pantalla || '',
            touch: data.touch || 'No',
            windows: data.windows || '',
            bateria: data.bateria || 'Excelente',
            precio: data.precio || '',
            disponibilidad: data.disponibilidad || 'Disponible',
            imagenes: imgs,
            estadoPantalla: data.estado?.pantalla || 10,
            estadoCarcasa: data.estado?.carcasa || 9,
            otros: data.otros || '',
            fecha_compra: data.fecha_compra || '',
            precio_ebay: data.precio_ebay?.toString() || '',
            observaciones_compra: data.observaciones_compra || '',
            borrador: data.borrador ?? false,
            en_oferta: Boolean(data.en_oferta),
            precio_oferta: data.precio_oferta?.toString() || '',
            etiqueta_oferta: data.etiqueta_oferta || '',
          });
          setExistingImages(imgs);
          setLaptopOriginal({ id: laptopSnap.id, ...data });
          setDisponibilidadInicial(data.disponibilidad || 'Disponible');
          setFechaDisponibleExistente(data.fecha_disponible || null);

          // Gastos extra registrados vía modal + campos legados del flujo antiguo
          const tieneGastosExtra = Array.isArray(data.gastos_extra) && data.gastos_extra.length > 0;
          setDatosCompraExtra({
            gastos_extra: Array.isArray(data.gastos_extra) ? data.gastos_extra : [],
            legadosUsd: tieneGastosExtra ? 0 : ((Number(data.costos_adicionales) || 0) + (Number(data.envio_usd) || 0)),
          });

          let pagosCargados = [];
          if (data.pagos_compra && Array.isArray(data.pagos_compra) && data.pagos_compra.length > 0) {
            pagosCargados = data.pagos_compra.map(p => ({
              metodoId: p.metodoId || p.bancoNombre || 'efectivo',
              bancoNombre: p.bancoNombre || 'Método',
              monto: p.monto?.toString() || '',
              comisionPct: p.comisionPct ?? 0
            }));
            setPagosCompra(pagosCargados);
          } else if (data.precio_ebay) {
            pagosCargados = [
              { metodoId: 'paypal', bancoNombre: 'PayPal', monto: data.precio_ebay.toString(), comisionPct: 0 }
            ];
            setPagosCompra(pagosCargados);
          }
          setPagosInicialesFicha(pagosCargados);

          try {
            const movsCompra = await cargarMovimientosCompraDeItem(db, 'laptop', id);
            setMovimientosCompraExistentes(movsCompra);
          } catch (movErr) {
            console.warn('No se pudieron cargar movimientos de compra previos:', movErr);
            setMovimientosCompraExistentes([]);
          }
        } else {
          alert('El equipo no existe.');
          navigate('/admin');
        }
      } catch (err) {
        console.error('Error cargando equipo:', err);
        alert('Error al cargar datos: ' + err.message);
      }
      setLoading(false);
    };

    fetchLaptop();
  }, [id, isEditMode, navigate]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'gpu') {
      setGpuAutoFilled(false);
    }
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSelectCpu = (option) => {
    if (!option?.defaultGpu) return;
    setFormData(prev => {
      if (String(prev.gpu || '').trim() !== '') return prev;
      setGpuAutoFilled(true);
      return { ...prev, gpu: option.defaultGpu };
    });
  };

  // --- Lógica de Pagos Combinados y Comisiones ---
  const getComisionPorCuenta = (cuentaKey, cuentaLabel) => {
    const cuentaObj = todasCuentas.find(c => c.key === cuentaKey);
    return obtenerComisionDeCuenta(cuentaObj, cuentaKey, cuentaLabel);
  };

  const handleAddPago = () => {
    const defaultCuenta = todasCuentas[0] || { key: 'efectivo', label: 'Efectivo' };
    setPagosCompra(prev => [
      ...prev,
      {
        metodoId: defaultCuenta.key,
        bancoNombre: defaultCuenta.label,
        monto: '',
        comisionPct: getComisionPorCuenta(defaultCuenta.key, defaultCuenta.label)
      }
    ]);
  };

  const handleRemovePago = (index) => {
    if (pagosCompra.length === 1) return;
    setPagosCompra(prev => prev.filter((_, i) => i !== index));
  };

  const handlePagoChange = (index, field, value) => {
    setPagosCompra(prev => {
      const newPagos = [...prev];
      if (field === 'metodoId') {
        const cuentaObj = todasCuentas.find(c => c.key === value) || { key: value, label: value, moneda: 'USD' };
        newPagos[index].metodoId = cuentaObj.key;
        newPagos[index].bancoNombre = cuentaObj.label;
        newPagos[index].comisionPct = getComisionPorCuenta(cuentaObj.key, cuentaObj.label);
      } else if (field === 'monto') {
        newPagos[index].monto = value;
      }
      return newPagos;
    });
  };

  const handleFileChange = (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;

    const validFiles = files.filter(file => {
      if (!file.type.startsWith('image/')) {
        alert(`${file.name} no es una imagen.`);
        return false;
      }
      return true;
    });

    setNewImageFiles(prev => [...prev, ...validFiles]);
    const previews = validFiles.map(file => URL.createObjectURL(file));
    setNewImagePreviews(prev => [...prev, ...previews]);
  };

  const handleRemoveExisting = (url) => {
    setExistingImages(prev => prev.filter(item => item !== url));
  };

  const handleRemoveNew = (index) => {
    setNewImageFiles(prev => prev.filter((_, i) => i !== index));
    setNewImagePreviews(prev => prev.filter((_, i) => i !== index));
  };

  const handleSliderChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: parseInt(value) }));
  };

  const sumaPagosMonto = pagosCompra.reduce((acc, p) => acc + (parseFloat(p.monto) || 0), 0);
  const precioEbay = Number(formData.precio_ebay) || sumaPagosMonto;
  const baseCompra = sumaPagosMonto > 0 ? sumaPagosMonto : precioEbay;

  const totalComisiones = pagosCompra.reduce((acc, p) => {
    const montoNum = parseFloat(p.monto) || 0;
    return acc + (montoNum * ((p.comisionPct || 0) / 100));
  }, 0);

  const costoMasComision = baseCompra + totalComisiones;
  const gastosExtraTotalUsd = datosCompraExtra.gastos_extra.reduce((acc, g) => acc + (Number(g.monto_usd) || 0), 0);

  const costoTotal = costoMasComision + gastosExtraTotalUsd + datosCompraExtra.legadosUsd;
  const costoTotalUsd = costoTotal;
  const precioPublicado = Number(formData.precio) || 0;
  const gananciaEstimada = precioPublicado - costoTotal;

  const planReconciliacion = useMemo(() => {
    if (!isEditMode) return null;
    return calcularPlanReconciliacion({
      movimientosExistentes: movimientosCompraExistentes,
      pagosInicialesFicha,
      pagosActuales: pagosCompra,
      todasCuentas,
      tasaCambio,
      tipo: 'laptop',
      itemId: id,
      itemNombre: `${formData.marca} ${formData.modelo}`.trim(),
      forzarCrearSinPrevio,
    });
  }, [
    isEditMode,
    movimientosCompraExistentes,
    pagosInicialesFicha,
    pagosCompra,
    todasCuentas,
    tasaCambio,
    id,
    formData.marca,
    formData.modelo,
    forzarCrearSinPrevio,
  ]);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!isEditMode && duplicateLaptop) {
      alert(`No se puede guardar: esta compra de eBay (Orden #${ebayData?.orderId || 'S/N'}) ya fue registrada en el inventario como ${duplicateLaptop.marca || ''} ${duplicateLaptop.modelo || ''}.`);
      return;
    }

    setIsSubmitting(true);

    try {
      const finalUrls = [...existingImages];

      // 1. Subir las nuevas imágenes a Cloudinary si las hay
      for (let i = 0; i < newImageFiles.length; i++) {
        const file = newImageFiles[i];
        setUploadProgress(`Subiendo foto ${i + 1} de ${newImageFiles.length}...`);
        const secureUrl = await uploadToCloudinary(file, (pct) => {
          setUploadProgress(`Subiendo foto ${i + 1} de ${newImageFiles.length}... ${pct}%`);
        });
        finalUrls.push(secureUrl);
      }

      // 2. Guardar o actualizar en Firestore
      setUploadProgress(isEditMode ? 'Actualizando base de datos...' : 'Guardando en base de datos...');

      // --- LOGICA DE CAJA ---
      let cajaUpdates = {};
      let movimientosToCreate = [];

      // Pago de Compra de Equipo (Solo al CREAR)
      if (!isEditMode) {
        const deduccionesPorCuenta = {};

        pagosCompra.forEach(p => {
          const montoNum = parseFloat(p.monto) || 0;
          if (montoNum > 0 && p.metodoId) {
            const cuentaObj = todasCuentas.find(c => c.key === p.metodoId);
            const comisionPct = Number(p.comisionPct) || 0;
            const comisionMonto = Math.round(montoNum * (comisionPct / 100) * 100) / 100;
            const montoTotal = Math.round((montoNum + comisionMonto) * 100) / 100;

            const esBs = cuentaObj?.moneda === 'BS';
            const montoADescontar = esBs && tasaCambio > 0
              ? Math.round(montoTotal * tasaCambio * 100) / 100
              : montoTotal;

            deduccionesPorCuenta[p.metodoId] = (deduccionesPorCuenta[p.metodoId] || 0) + montoADescontar;

            movimientosToCreate.push({
              coleccion: 'compras_inventario',
              datos: {
                categoria: 'compra_inventario',
                concepto: comisionMonto > 0
                  ? `Compra equipo: ${formData.marca} ${formData.modelo} ($${montoNum.toFixed(2)} + $${comisionMonto.toFixed(2)} com.)`
                  : `Compra equipo: ${formData.marca} ${formData.modelo}`,
                monto: montoTotal,
                monto_base: montoNum,
                comision_monto: comisionMonto,
                comision_pct: comisionPct,
                monto_original: montoADescontar,
                moneda_original: esBs ? 'BS' : 'USD',
                tasa_cambio: esBs ? tasaCambio : 1,
                metodo_pago: p.metodoId,
                fecha: serverTimestamp()
              }
            });
          }
        });

        Object.entries(deduccionesPorCuenta).forEach(([metodoId, totalDeducir]) => {
          cajaUpdates[metodoId] = increment(-Math.round(totalDeducir * 100) / 100);
        });
      }

      // Nota: los gastos extra / envíos se registran desde el botón
      // "Registrar Gasto extra / Envío" en el inventario (GastosAdicionalesModal).

      const laptopDataPayload = {
        modelo: formData.modelo,
        marca: formData.marca,
        cpu: formData.cpu,
        ram: formData.ram,
        almacenamiento: formData.almacenamiento,
        gpu: formData.gpu,
        pantalla: formData.pantalla,
        touch: formData.touch,
        windows: formData.windows,
        bateria: formData.bateria,
        precio: Number(formData.precio),
        disponibilidad: formData.disponibilidad,
        imagenes: finalUrls,
        imagen: finalUrls.length > 0 ? finalUrls[0] : '',
        estado: {
          pantalla: formData.estadoPantalla,
          carcasa: formData.estadoCarcasa,
        },
        otros: formData.otros,
        fecha_compra: formData.fecha_compra || null,
        observaciones_compra: formData.observaciones_compra,
        precio_ebay: precioEbay,
        pagos_compra: pagosCompra.map(p => {
          const cuentaObj = todasCuentas.find(c => c.key === p.metodoId);
          const mNum = parseFloat(p.monto) || 0;
          const cPct = Number(p.comisionPct) || 0;
          const cMonto = Math.round(mNum * (cPct / 100) * 100) / 100;
          return {
            ...p,
            moneda: cuentaObj?.moneda || 'USD',
            monto: mNum,
            comisionPct: cPct,
            comisionMonto: cMonto,
            montoTotal: Math.round((mNum + cMonto) * 100) / 100
          };
        }),
        total_comisiones: totalComisiones,
        costo_mas_comision: costoMasComision,
        borrador: formData.borrador,
        en_oferta: Boolean(formData.en_oferta),
        precio_oferta: formData.en_oferta ? (Number(formData.precio_oferta) || 0) : null,
        etiqueta_oferta: formData.en_oferta ? (formData.etiqueta_oferta || '') : '',
        costo_total: costoTotal,
        ganancia_estimada: gananciaEstimada,
        ...(formData.disponibilidad === 'Disponible' &&
          (!isEditMode || (disponibilidadInicial !== 'Disponible' && !fechaDisponibleExistente))
            ? { fecha_disponible: new Date().toISOString().split('T')[0] }
            : fechaDisponibleExistente
              ? { fecha_disponible: fechaDisponibleExistente }
              : {}),
      };

      let newLaptopDoc = null;
      if (isEditMode) {
        const laptopRef = doc(db, 'laptops', id);
        // Consultar estado real más reciente en compras_inventario antes de reconciliar
        const movsActuales = await cargarMovimientosCompraDeItem(db, 'laptop', id);
        const planFinal = calcularPlanReconciliacion({
          movimientosExistentes: movsActuales,
          pagosInicialesFicha,
          pagosActuales: pagosCompra,
          todasCuentas,
          tasaCambio,
          tipo: 'laptop',
          itemId: id,
          itemNombre: `${formData.marca} ${formData.modelo}`.trim(),
          forzarCrearSinPrevio,
        });

        const batch = writeBatch(db);
        batch.update(laptopRef, {
          ...laptopDataPayload,
          actualizadoEn: serverTimestamp(),
        });

        if (planFinal.requiereReajuste) {
          setUploadProgress('Reajustando cuentas y movimientos en Finanzas...');
          aplicarPlanReconciliacionEnBatch(batch, db, planFinal);
          setReajusteAplicado(true);
        }

        await batch.commit();
      } else {
        newLaptopDoc = await addDoc(collection(db, 'laptops'), {
          ...laptopDataPayload,
          ebay_compra_id: ebayData?.id || null,
          order_id: ebayData?.orderId || null,
          tracking_usa: ebayData?.tracking_usa ? ebayData.tracking_usa.trim().toUpperCase() : '',
          ...(ebayData?.es_lote_dividido ? {
            es_lote_dividido: true,
            lote_grupo_id: ebayData.lote_grupo_id || null,
            lote_indice: ebayData.lote_indice || null,
            lote_total: ebayData.lote_total || null,
          } : {}),
          creadoEn: serverTimestamp(),
        });

        // Si provino de una compra de eBay, marcarla en Firestore como agregada al inventario
        if (ebayData?.id) {
          try {
            let trkId = null;
            if (ebayData.tracking_usa) {
              const trackingResult = await syncTrackingFromEbay(db, {
                ebayItem: ebayData,
                inventoryItem: {
                  id: newLaptopDoc.id,
                  marca: formData.marca,
                  modelo: formData.modelo,
                  precio_ebay: formData.precio_ebay || ebayData.precio
                },
                tipo: 'laptop'
              });
              trkId = trackingResult?.id || null;
            }

            await updateDoc(doc(db, 'compras_ebay', ebayData.id), {
              estado: 'en_inventario',
              tipo_inventario: 'laptop',
              inventario_id: newLaptopDoc.id,
              tracking_id: trkId || ebayData.tracking_id || null,
              fecha_actualizacion: serverTimestamp(),
            });

            if (trkId) {
              await updateDoc(doc(db, 'laptops', newLaptopDoc.id), {
                tracking_id: trkId,
              });
            }
          } catch (ebayErr) {
            console.warn('No se pudo actualizar estado en compras_ebay o trackings:', ebayErr);
          }
        }
      }

      if (Object.keys(cajaUpdates).length > 0) {
        cajaUpdates.updated_at = new Date();
        await updateDoc(doc(db, 'caja', 'saldos'), cajaUpdates);
      }
      for (const mov of movimientosToCreate) {
        if (!isEditMode && newLaptopDoc?.id) {
          mov.datos.laptop_id = newLaptopDoc.id;
          mov.datos.laptop_modelo = `${formData.marca} ${formData.modelo}`.trim();
        }
        await addDoc(collection(db, mov.coleccion), mov.datos);
      }


      const pasoADisponible =
        formData.disponibilidad === 'Disponible' &&
        (!isEditMode || disponibilidadInicial !== 'Disponible');
      const itemGuardado = {
        ...(laptopOriginal || {}),
        ...laptopDataPayload,
        id: isEditMode ? id : newLaptopDoc.id,
      };

      if (pasoADisponible && !tieneEnvioPagado(itemGuardado)) {
        setIsSubmitting(false);
        setUploadProgress('');
        setEnvioPendienteItem(itemGuardado);
        return;
      }

      setShowSuccess(true);
      setTimeout(() => navigate('/admin'), 1500);
    } catch (err) {
      console.error('Error:', err);
      alert('Error al guardar: ' + err.message);
      setIsSubmitting(false);
      setUploadProgress('');
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4 text-gray-500">
        <Loader2 className="w-10 h-10 animate-spin text-blue-500" />
        <p className="font-medium">Cargando datos del equipo...</p>
      </div>
    );
  }

  return (
      <div className="max-w-4xl mx-auto pb-12">
        <div className="flex items-center gap-4 mb-8">
          <Link
            to="/admin"
            className="p-2 bg-white border border-gray-200 rounded-lg text-gray-500 hover:text-gray-900 transition-colors shadow-sm"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-slate-800">
              {isEditMode ? 'Editar Laptop' : 'Añadir Nuevo Equipo'}
            </h1>
            <p className="text-sm text-slate-500">
              {isEditMode ? 'Modifica las especificaciones, costos y fotos del equipo' : 'Registra una laptop en el catálogo público.'}
            </p>
          </div>
        </div>

      {showSuccess ? (
        <div className="bg-green-50 border border-green-200 rounded-xl p-8 text-center flex flex-col items-center justify-center animate-in fade-in slide-in-from-bottom-4">
          <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mb-4 text-green-600">
            <CheckCircle className="w-8 h-8" />
          </div>
          <h2 className="text-2xl font-bold text-green-800 mb-2">¡Cambios Guardados!</h2>
          <p className="text-green-600">
            {reajusteAplicado
              ? 'El equipo ha sido actualizado y las cuentas/movimientos en Finanzas fueron reajustados.'
              : 'El equipo ha sido actualizado exitosamente.'}
          </p>
        </div>
      ) : (
        <>
          {duplicateLaptop && (
            <div className="bg-amber-50 border-2 border-amber-400 rounded-xl p-4 mb-6 text-amber-950 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-6 h-6 text-amber-600 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-amber-900 text-sm">¡Esta compra de eBay ya está registrada en Inventario!</p>
                  <p className="text-xs text-amber-800 mt-0.5">
                    Ya existe un equipo asociado a la Orden #{ebayData?.orderId || 'S/N'}: <strong>{duplicateLaptop.marca} {duplicateLaptop.modelo}</strong> (ID: {duplicateLaptop.id}). No se permiten duplicados.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate(`/admin/edit/${duplicateLaptop.id}`)}
                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-lg shadow-xs transition"
                >
                  Ir a Editar Ficha Existente
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/admin/compras-ebay')}
                  className="px-3 py-1.5 bg-white border border-amber-300 text-amber-900 font-semibold text-xs rounded-lg hover:bg-amber-100 transition"
                >
                  Regresar
                </button>
              </div>
            </div>
          )}

          {ebayData && !duplicateLaptop && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-blue-900 shadow-xs">
              <div className="flex items-center gap-3">
                <span className="px-2.5 py-1 bg-blue-600 text-white rounded-lg font-bold text-xs">eBay Sync</span>
                <div className="text-sm">
                  <p className="font-bold text-blue-950">Prellenado desde compra de eBay</p>
                  <p className="text-xs text-blue-700">Orden #{ebayData.orderId || 'S/N'} • Costo base: ${ebayData.precio} USD</p>
                </div>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 bg-blue-100 text-blue-800 rounded-md border border-blue-200 self-start sm:self-auto">
                Al guardar se marcará "En Inventario"
              </span>
            </div>
          )}
          <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

            <div className="space-y-6">
              <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
                <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                  <ImageIcon className="w-5 h-5 text-gray-400" />
                  Foto del Equipo
                </h3>

                <div className="space-y-4">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleFileChange}
                    className="hidden"
                    id="foto-input"
                  />

                  <div className="grid grid-cols-2 gap-3">
                    {/* Imágenes Existentes */}
                    {existingImages.map((url, index) => (
                      <div key={`exist-${index}`} className="relative aspect-[4/3] rounded-lg overflow-hidden border border-gray-200 group">
                        <img src={url} alt={`Existente ${index}`} className="w-full h-full object-contain bg-gray-50 p-1" />
                        <button
                          type="button"
                          onClick={() => handleRemoveExisting(url)}
                          className="absolute top-1 right-1 p-1.5 bg-red-500 text-white rounded-full hover:bg-red-600 transition-colors shadow-md"
                          title="Eliminar foto"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                        <span className="absolute bottom-1 left-1 bg-white/80 text-[8px] px-1 rounded border border-gray-200 text-gray-500 font-bold">Cloud</span>
                      </div>
                    ))}

                    {/* Imágenes Nuevas (Previews) */}
                    {newImagePreviews.map((preview, index) => (
                      <div key={`new-${index}`} className="relative aspect-[4/3] rounded-lg overflow-hidden border border-blue-200 group ring-1 ring-blue-100">
                        <img src={preview} alt={`Nueva ${index}`} className="w-full h-full object-contain bg-blue-50/30 p-1" />
                        <button
                          type="button"
                          onClick={() => handleRemoveNew(index)}
                          className="absolute top-1 right-1 p-1.5 bg-red-500 text-white rounded-full hover:bg-red-600 transition-colors shadow-md"
                          title="Quitar foto"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                        <span className="absolute bottom-1 left-1 bg-blue-500 text-white text-[8px] px-1 rounded font-bold">Local</span>
                      </div>
                    ))}

                    <label
                      htmlFor="foto-input"
                      className="flex flex-col items-center justify-center aspect-[4/3] rounded-lg border-2 border-dashed border-gray-300 bg-gray-50 cursor-pointer hover:border-blue-400 hover:bg-blue-50 transition-colors"
                    >
                      <Plus className="w-6 h-6 text-gray-400 mb-1" />
                      <span className="text-[10px] font-medium text-gray-600 text-center px-2">Añadir más fotos</span>
                    </label>
                  </div>

                  <p className="text-[10px] text-gray-400 italic">
                    {existingImages.length} en la nube • {newImageFiles.length} nuevas por subir
                  </p>
                </div>
              </div>

              <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
                <h3 className="font-semibold text-gray-900 mb-4">Estado Visual Certificado</h3>
                <div className="space-y-6">
                  <div>
                    <div className="flex justify-between text-sm mb-2">
                      <label className="font-medium text-gray-700">Estado de Pantalla</label>
                      <span className="font-bold text-gray-900">{formData.estadoPantalla}/10</span>
                    </div>
                    <input
                      type="range" name="estadoPantalla" min="1" max="10" step="1"
                      value={formData.estadoPantalla} onChange={handleSliderChange}
                      className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-green-500"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-sm mb-2">
                      <label className="font-medium text-gray-700">Estado de Carcasa</label>
                      <span className="font-bold text-gray-900">{formData.estadoCarcasa}/10</span>
                    </div>
                    <input
                      type="range" name="estadoCarcasa" min="1" max="10" step="1"
                      value={formData.estadoCarcasa} onChange={handleSliderChange}
                      className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Salud de Batería</label>
                    <select
                      name="bateria" value={formData.bateria} onChange={handleChange}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                    >
                      <option value="Nueva">Nueva</option>
                      <option value="Excelente">Excelente</option>
                      <option value="Buena">Buena</option>
                      <option value="Regular">Regular</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            <div className="md:col-span-2 space-y-6">
              <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
                <h3 className="font-semibold text-gray-900 mb-4">Información Básica</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-gray-700 mb-1">Modelo Exacto</label>
                    <input
                      type="text" name="modelo" required
                      value={formData.modelo} onChange={handleChange}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Marca</label>
                    <SpecCombobox
                      name="marca"
                      required
                      value={formData.marca}
                      onChange={handleChange}
                      options={specsCatalog.marca}
                      placeholder="Buscar marca (ej. Dell, Lenovo, MSI...)"
                      onSaveCustom={(label) => saveSpecPreset({ categoria: 'marca', label })}
                      onDeleteCustom={deleteSpecPreset}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Precio Normal ($USD)</label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <span className="text-gray-500 sm:text-sm">$</span>
                      </div>
                      <input
                        type="number" name="precio" required min="0"
                        value={formData.precio} onChange={handleChange}
                        className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* SECCIÓN DE OFERTA PROMOCIONAL */}
              <div className="bg-gradient-to-r from-orange-50 via-amber-50 to-orange-50 p-6 rounded-xl border-2 border-orange-200 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-orange-100 text-orange-600 rounded-lg shrink-0">
                      <Flame className="w-5 h-5 fill-orange-500/20" />
                    </div>
                    <div>
                      <h3 className="font-bold text-orange-950 text-sm">Oferta Promocional</h3>
                      <p className="text-xs text-orange-700">Destaca este equipo en oferta al inicio del catálogo público.</p>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      name="en_oferta"
                      checked={formData.en_oferta}
                      onChange={(e) => setFormData(p => ({ ...p, en_oferta: e.target.checked }))}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-600"></div>
                  </label>
                </div>

                {formData.en_oferta && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-orange-200/60">
                    <div>
                      <label className="block text-xs font-bold text-orange-900 mb-1">Precio de Oferta ($USD)</label>
                      <div className="relative">
                        <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-orange-600 font-bold">$</span>
                        <input
                          type="number" step="0.01" min="0"
                          name="precio_oferta"
                          placeholder="Ej: 750"
                          value={formData.precio_oferta}
                          onChange={handleChange}
                          className="w-full pl-7 pr-3 py-2 border border-orange-300 rounded-lg text-sm font-black text-orange-950 bg-white focus:ring-2 focus:ring-orange-500"
                          required={formData.en_oferta}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-orange-900 mb-1">
                        Texto Personalizado del Badge
                      </label>
                      <input
                        type="text"
                        name="etiqueta_oferta"
                        placeholder="Ej: OFERTA RELÁMPAGO, 15% OFF, SUPER PRECIO..."
                        value={formData.etiqueta_oferta}
                        onChange={handleChange}
                        className="w-full px-3 py-2 border border-orange-300 rounded-lg text-sm font-semibold text-orange-950 bg-white focus:ring-2 focus:ring-orange-500"
                      />
                      <p className="text-[11px] text-orange-700 mt-1">
                        Si lo dejas en blanco, se calculará automáticamente el porcentaje (ej: <span className="font-bold text-orange-900">-15% OFF</span>).
                      </p>
                    </div>

                    {/* Previsualización del Ahorro y Badge */}
                    {Number(formData.precio) > 0 && Number(formData.precio_oferta) > 0 && (
                      <div className="sm:col-span-2 bg-white/80 p-3 rounded-lg border border-orange-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-orange-900">Vista Previa Badge:</span>
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-gradient-to-r from-red-600 to-orange-500 text-white shadow-sm">
                            {formData.etiqueta_oferta.trim() || `-${Math.round(((Number(formData.precio) - Number(formData.precio_oferta)) / Number(formData.precio)) * 100)}% OFF`}
                          </span>
                        </div>
                        {Number(formData.precio) > Number(formData.precio_oferta) && (
                          <span className="font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-md">
                            ¡Cliente ahorra ${(Number(formData.precio) - Number(formData.precio_oferta)).toFixed(2)} USD!
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
                <h3 className="font-semibold text-gray-900 mb-4">Especificaciones Técnicas</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-gray-700 mb-1">Procesador (CPU)</label>
                    <SpecCombobox
                      name="cpu"
                      required
                      value={formData.cpu}
                      onChange={handleChange}
                      onSelectOption={handleSelectCpu}
                      options={specsCatalog.cpu}
                      placeholder="Buscar CPU (ej. 1265, i7-1355, ryzen 7730, M3...)"
                      onSaveCustom={(label) => saveSpecPreset({ categoria: 'cpu', label })}
                      onDeleteCustom={deleteSpecPreset}
                      helperText="Escribe solo el modelo o código para ver el formato completo estandarizado."
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-gray-700 mb-1">Memoria RAM</label>
                    <SpecCombobox
                      name="ram"
                      required
                      value={formData.ram}
                      onChange={handleChange}
                      options={specsCatalog.ram}
                      placeholder="Buscar RAM (ej. 16 ddr4, 32 ddr5 5600...)"
                      quickChips={RAM_QUICK_CHIPS}
                      onSaveCustom={(label) => saveSpecPreset({ categoria: 'ram', label })}
                      onDeleteCustom={deleteSpecPreset}
                      helperText="Usa un preset base si viene en tránsito y agrega MHz/slots con los chips al llegar al taller."
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-gray-700 mb-1">Almacenamiento</label>
                    <SpecCombobox
                      name="almacenamiento"
                      required
                      value={formData.almacenamiento}
                      onChange={handleChange}
                      options={specsCatalog.almacenamiento}
                      placeholder="Buscar SSD (ej. 512 nvme, 1 tb gen4...)"
                      quickChips={STORAGE_QUICK_CHIPS}
                      onSaveCustom={(label) => saveSpecPreset({ categoria: 'almacenamiento', label })}
                      onDeleteCustom={deleteSpecPreset}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-gray-700 mb-1">Gráficos (GPU)</label>
                    <SpecCombobox
                      name="gpu"
                      required
                      value={formData.gpu}
                      onChange={handleChange}
                      options={specsCatalog.gpu}
                      placeholder="Buscar GPU (ej. iris xe, rtx 4060, radeon 780m...)"
                      badge={gpuAutoFilled ? 'Auto-completado desde CPU — cámbialo si trae gráfica dedicada' : null}
                      onSaveCustom={(label) => saveSpecPreset({ categoria: 'gpu', label })}
                      onDeleteCustom={deleteSpecPreset}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Pantalla</label>
                    <SpecCombobox
                      name="pantalla"
                      required
                      value={formData.pantalla}
                      onChange={handleChange}
                      options={specsCatalog.pantalla}
                      placeholder="Ej. 15.6 FHD, 14 OLED..."
                      onSaveCustom={(label) => saveSpecPreset({ categoria: 'pantalla', label })}
                      onDeleteCustom={deleteSpecPreset}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Sistema Operativo</label>
                    <SpecCombobox
                      name="windows"
                      required
                      value={formData.windows}
                      onChange={handleChange}
                      options={specsCatalog.windows}
                      placeholder="Ej. Windows 11 Pro..."
                      onSaveCustom={(label) => saveSpecPreset({ categoria: 'windows', label })}
                      onDeleteCustom={deleteSpecPreset}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4 sm:col-span-2">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">¿Pantalla Táctil?</label>
                      <select
                        name="touch" value={formData.touch} onChange={handleChange}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                      >
                        <option value="No">No</option>
                        <option value="Sí">Sí</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Disponibilidad</label>
                      <select
                        name="disponibilidad" value={formData.disponibilidad} onChange={handleChange}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm font-medium"
                      >
                        <option value="Disponible">Disponible</option>
                        <option value="Coming soon">Coming soon</option>
                        <option value="No disponible">No disponible</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="flex items-center gap-3 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={formData.borrador}
                          onChange={e => setFormData(prev => ({ ...prev, borrador: e.target.checked }))}
                          className="w-4 h-4 text-amber-500 border-gray-300 rounded focus:ring-amber-500"
                        />
                        <span className="text-sm font-medium text-gray-700">Borrador</span>
                        <span className="text-[10px] bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-bold">
                          No se muestra en el catálogo público
                        </span>
                      </label>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Otros</label>
                      <textarea
                        name="otros"
                        value={formData.otros}
                        onChange={handleChange}
                        placeholder="Ej. Teclado retroiluminado&#10;Batería de larga duración&#10;Carga rápida"
                        rows={3} // Controla la altura inicial del cuadro
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm resize-y"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Sección de Costos y Finanzas */}
          <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <h3 className="font-semibold text-gray-900 flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-emerald-500" />
              Datos de Compra y Métodos de Pago
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Fecha de Compra</label>
                <input
                  type="date" name="fecha_compra"
                  value={formData.fecha_compra} onChange={handleChange}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Precio eBay / Compra Total (USD)</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-gray-500 text-sm">$</span>
                  <input
                    type="number" step="0.01" name="precio_ebay" min="0"
                    value={formData.precio_ebay !== '' ? formData.precio_ebay : (sumaPagosMonto > 0 ? sumaPagosMonto : '')}
                    onChange={handleChange}
                    placeholder={sumaPagosMonto > 0 ? sumaPagosMonto.toFixed(2) : "0.00"}
                    className="w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm font-semibold"
                  />
                </div>
              </div>
            </div>

            {/* Desglose de Métodos de Pago de Compra */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Desglose de Pago de Compra (Bancos y Comisiones)
                </label>
                <button
                  type="button"
                  onClick={handleAddPago}
                  className="flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-700"
                >
                  <Plus className="w-3.5 h-3.5" /> Agregar Método de Pago
                </button>
              </div>

              {pagosCompra.map((pago, idx) => {
                const montoNum = parseFloat(pago.monto) || 0;
                const comisionMonto = montoNum * ((pago.comisionPct || 0) / 100);
                return (
                  <div key={idx} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-white p-2.5 rounded-lg border border-gray-200">
                    <div className="flex-1">
                      <select
                        value={pago.metodoId}
                        onChange={e => handlePagoChange(idx, 'metodoId', e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-gray-300 rounded text-sm bg-white focus:ring-2 focus:ring-blue-500 font-medium"
                      >
                        {cuentasBS.length > 0 && (
                          <optgroup label="── Cuentas en Bolívares (BS) ──">
                            {cuentasBS.map(c => (
                              <option key={c.key} value={c.key}>
                                {c.label} ({c.moneda})
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {cuentasUSD.length > 0 && (
                          <optgroup label="── Cuentas en Dólares (USD) ──">
                            {cuentasUSD.map(c => (
                              <option key={c.key} value={c.key}>
                                {c.label} ({c.moneda})
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {cuentasBS.length === 0 && cuentasUSD.length === 0 && todasCuentas.map(c => (
                          <option key={c.key} value={c.key}>
                            {c.label} ({c.moneda})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="relative w-full sm:w-36">
                      <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-gray-400 text-xs">$</span>
                      <input
                        type="number" step="0.01" min="0" placeholder="Monto"
                        value={pago.monto}
                        onChange={e => handlePagoChange(idx, 'monto', e.target.value)}
                        className="w-full pl-6 pr-2 py-1.5 border border-gray-300 rounded text-sm font-semibold focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div className="w-full sm:w-36 text-xs text-gray-500 flex items-center justify-between sm:justify-end gap-1 px-1">
                      <span>Comisión ({pago.comisionPct}%):</span>
                      <span className="font-bold text-gray-700">+${comisionMonto.toFixed(2)}</span>
                    </div>

                    {pagosCompra.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemovePago(idx)}
                        className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}

              <div className="flex flex-wrap items-center justify-between pt-2 border-t border-slate-200 text-xs text-slate-600">
                <span>Suma Pagos: <strong className="text-slate-900">${sumaPagosMonto.toFixed(2)}</strong></span>
                <span>Total Comisiones: <strong className="text-amber-600">+${totalComisiones.toFixed(2)}</strong></span>
                <span className="font-bold text-slate-800 text-sm">Costo + Comisión: ${costoMasComision.toFixed(2)}</span>
              </div>

              {isEditMode && planReconciliacion?.requiereReajuste && (
                <div className="mt-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1.5">
                  <div className="flex items-center gap-1.5 font-bold text-amber-900">
                    <RefreshCw className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>
                      {planReconciliacion.desfasePrevioDetectado
                        ? 'Desfase detectado con Finanzas — al guardar se sincronizarán las cuentas:'
                        : 'Al guardar se reajustarán automáticamente los saldos y movimientos en Finanzas:'}
                    </span>
                  </div>
                  {planReconciliacion.resumenAjustes.length > 0 && (
                    <ul className="space-y-1 pl-5 list-disc">
                      {planReconciliacion.resumenAjustes.map((adj) => {
                        const esReintegro = adj.delta > 0;
                        const prefijo = adj.moneda === 'BS' ? 'Bs ' : '$';
                        return (
                          <li key={adj.cuentaKey} className="font-medium">
                            <span className="font-bold">{adj.label}:</span>{' '}
                            <span className={esReintegro ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                              {esReintegro ? '+' : '-'}{prefijo}{Math.abs(adj.delta).toFixed(2)}
                            </span>{' '}
                            <span className="text-amber-800">
                              ({esReintegro ? 'reintegro a caja' : 'débito de caja'})
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <p className="text-[11px] text-amber-700">
                    Solo se actualiza el movimiento de compra del equipo (los envíos y gastos extra no se alteran).
                  </p>
                </div>
              )}

              {isEditMode && planReconciliacion?.sinMovimientoPrevio && (
                <div className="mt-2 p-3 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-700 space-y-2">
                  <p>
                    No se encontró un movimiento previo de compra vinculado en Finanzas para este equipo
                    (puede ser un registro antiguo o haber sido borrado manualmente).
                  </p>
                  <label className="flex items-center gap-2 cursor-pointer select-none font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={forzarCrearSinPrevio}
                      onChange={(e) => setForzarCrearSinPrevio(e.target.checked)}
                      className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                    />
                    <span>Registrar este pago en Finanzas y debitar de la(s) cuenta(s) al guardar</span>
                  </label>
                </div>
              )}
            </div>

            {/* Observaciones de la compra */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Observaciones de Compra
                <span className="text-xs font-normal text-gray-400 ml-2">(interno — ej. "Falta RAM, cargador, etc.")</span>
              </label>
              <textarea
                name="observaciones_compra"
                value={formData.observaciones_compra}
                onChange={handleChange}
                placeholder='Ej. "Falta RAM, no trae cargador, rayón en tapa..."'
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm resize-y"
              />
            </div>

            {gastosExtraTotalUsd > 0 && (
              <div className="bg-emerald-50 border border-emerald-100 rounded-lg px-4 py-3 flex items-center justify-between text-xs">
                <span className="font-semibold text-emerald-700">
                  Gastos extra/envío registrados ({datosCompraExtra.gastos_extra.length} pago{datosCompraExtra.gastos_extra.length !== 1 ? 's' : ''})
                </span>
                <span className="font-black text-emerald-800">+${gastosExtraTotalUsd.toFixed(2)} USD</span>
              </div>
            )}

            {/* Resumen de Costos */}
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-blue-50 rounded-lg p-4 border border-blue-100">
                <p className="text-xs font-bold text-blue-600 uppercase tracking-wider mb-1">Costo Total USD</p>
                <p className="text-2xl font-black text-blue-800">${costoTotalUsd.toFixed(2)}</p>
                <p className="text-[10px] text-blue-500 mt-1">Costo + Comisión + Gastos extra/envío</p>
              </div>

              <div className="bg-slate-50 rounded-lg p-4 border border-slate-200">
                <p className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-1">Precio Publicado</p>
                <p className="text-2xl font-black text-slate-900 tabular-nums">${precioPublicado.toFixed(2)}</p>
              </div>

              <div className={`rounded-lg p-4 border ${gananciaEstimada >= 0 ? 'bg-emerald-50 border-emerald-100' : 'bg-red-50 border-red-100'}`}>
                <p className={`text-xs font-bold uppercase tracking-wider mb-1 ${gananciaEstimada >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                  Ganancia Estimada
                </p>
                <p className={`text-2xl font-black ${gananciaEstimada >= 0 ? 'text-emerald-800' : 'text-red-800'}`}>
                  ${gananciaEstimada.toFixed(2)}
                </p>
                {costoTotal > 0 && (
                  <p className={`text-[10px] mt-1 ${gananciaEstimada >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                    {((gananciaEstimada / costoTotal) * 100).toFixed(1)}% de margen
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] md:static z-20 -mx-3 sm:mx-0 px-3 sm:px-0 py-3 sm:pt-4 sm:pb-0 bg-white/95 dark:bg-gray-900/95 sm:bg-transparent dark:sm:bg-transparent border-t sm:border-0 border-gray-200 dark:border-gray-800 backdrop-blur-xs flex sm:justify-end gap-3">
            <Link to="/admin" className="flex-1 sm:flex-initial min-h-[44px] flex items-center justify-center px-5 py-2.5 bg-white border border-gray-300 text-gray-700 font-semibold rounded-xl sm:rounded-lg hover:bg-gray-50 transition-colors text-sm">
              Cancelar
            </Link>
            <button
              type="submit" disabled={isSubmitting}
              className="flex-1 sm:flex-initial min-h-[44px] px-5 py-2.5 bg-blue-600 text-white font-bold rounded-xl sm:rounded-lg hover:bg-blue-700 transition-colors flex items-center justify-center gap-2 sm:min-w-[180px] disabled:opacity-70 shadow-md shadow-blue-500/20 text-sm cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span className="text-sm">{uploadProgress || 'Actualizando...'}</span>
                </>
              ) : (
                <>
                  <Save className="w-5 h-5" />
                  Guardar Cambios
                </>
              )}
            </button>
          </div>
        </form>
        </>
      )}

      {envioPendienteItem && (
        <GastosAdicionalesModal
          item={envioPendienteItem}
          collectionName="laptops"
          avisoEnvioPendiente={true}
          onClose={() => {
            setEnvioPendienteItem(null);
            navigate('/admin');
          }}
          onSuccess={() => {
            setEnvioPendienteItem(null);
            setShowSuccess(true);
            setTimeout(() => navigate('/admin'), 1200);
          }}
        />
      )}
    </div>
  );
}
