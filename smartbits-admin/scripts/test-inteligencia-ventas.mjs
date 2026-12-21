import assert from 'node:assert/strict';
import {
  normalizarCpu,
  normalizarRam,
  normalizarAlmacenamiento,
  clasificarGpu,
  obtenerBandaPrecio,
  calcularInteligenciaVentas,
} from '../src/utils/inteligenciaVentas.js';
import {
  calcularDivisionGasolina,
  esCategoriaGasolina,
  getCategoriaInfo,
  slugifyCategoriaKey,
} from '../src/utils/categoriasGastos.js';

// 1. Normalizadores de specs
assert.equal(normalizarCpu('Intel Core i5-1135G7'), 'Intel Core i5');
assert.equal(normalizarCpu('i7 12va generacion'), 'Intel Core i7');
assert.equal(normalizarCpu('AMD Ryzen 5 5500U'), 'AMD Ryzen 5');
assert.equal(normalizarCpu('Apple M2 Pro'), 'Apple M-Series');
assert.equal(normalizarCpu('Intel Celeron N4020'), 'Intel Celeron/Pentium');
assert.equal(normalizarCpu('Intel Core i7-1265U 4.80 GHz 10 núcleos 12 hilos'), 'Intel Core i7');
assert.equal(normalizarCpu('AMD Ryzen AI 7 350 5.00 GHz 8 núcleos 16 hilos'), 'AMD Ryzen 7');
assert.equal(normalizarCpu('Intel Core 5 120U 5.00 GHz 10 núcleos 12 hilos'), 'Intel Core i5');
assert.equal(normalizarCpu('Intel Core Ultra 7 155H 4.80 GHz 16 núcleos 22 hilos'), 'Intel Core Ultra');
assert.equal(normalizarCpu('Qualcomm Snapdragon X Elite 3.80 GHz 12 núcleos'), 'Qualcomm Snapdragon');
assert.equal(normalizarCpu('Intel Processor N100 3.40 GHz 4 núcleos 4 hilos'), 'Intel Celeron/Pentium');
assert.equal(normalizarCpu(''), 'Sin especificar');

assert.equal(normalizarRam('16GB DDR4'), '16 GB');
assert.equal(normalizarRam('16 GB DDR4 3200 MHz 1/2 slot expandible'), '16 GB');
assert.equal(normalizarRam('8 GB'), '8 GB');
assert.equal(normalizarRam('32GB DDR5'), '32 GB+');

assert.equal(normalizarAlmacenamiento('256 Gb SSD Nvme Hynix'), '256 GB');
assert.equal(normalizarAlmacenamiento('512 GB SSD NVMe Gen4'), '512 GB');
assert.equal(normalizarAlmacenamiento('1 TB SSD NVMe WD'), '1 TB');
assert.equal(normalizarAlmacenamiento('2 TB SSD NVMe'), '2 TB+');
assert.equal(normalizarAlmacenamiento('128 GB eMMC'), '128 GB');
assert.equal(normalizarAlmacenamiento(''), 'Sin especificar');

assert.equal(clasificarGpu('NVIDIA GeForce RTX 3060 6GB'), 'GPU Dedicada');
assert.equal(clasificarGpu('Dedicada: NVIDIA GeForce RTX 4060 8 GB'), 'GPU Dedicada');
assert.equal(clasificarGpu('Integrada: Intel Iris Xe Graphics'), 'Integrada');
assert.equal(clasificarGpu('Intel Iris Xe Graphics'), 'Integrada');
assert.equal(clasificarGpu(''), 'Integrada');

assert.equal(obtenerBandaPrecio(250), '< $300');
assert.equal(obtenerBandaPrecio(450), '$300 – $499');
assert.equal(obtenerBandaPrecio(650), '$500 – $799');
assert.equal(obtenerBandaPrecio(950), '$800+');

// 2. Motor principal con datos realistas (laptops + componentes + ventas + gastos_operativos)
const ahora = new Date(2026, 4, 15, 12, 0, 0); // 15 de Mayo 2026

const laptops = [
  // Vendida en Mayo (con doc en ventas — no debe duplicarse!)
  {
    id: 'lap-1',
    modelo: 'ThinkPad T14 Gen 2',
    marca: 'Lenovo',
    cpu: 'Intel Core i5-1145G7',
    ram: '16GB',
    almacenamiento: '512 GB SSD NVMe',
    gpu: 'Intel Iris Xe',
    disponibilidad: 'No disponible',
    fecha_compra: '2026-04-25',
    fecha_venta: '2026-05-05', // 10 días
    precio: 480,
    precio_final_venta: 450,
    pagos_compra: [{ monto: 280, comisionPct: 5, comisionMonto: 14, montoTotal: 294 }],
    gastos_extra: [{ tipo: 'envio', monto_usd: 36 }],
    // Costo real = 330, Venta = 450, Ganancia = 120, Ganancia/día = 12
  },
  // Vendida en Mayo (sin doc en ventas — legacy)
  {
    id: 'lap-2',
    modelo: 'Latitude 5420',
    marca: 'Dell',
    cpu: 'Intel Core i5-1135G7',
    ram: '16GB',
    almacenamiento: '256 GB SSD NVMe',
    gpu: 'Integrada',
    disponibilidad: 'No disponible',
    fecha_compra: '2026-04-20',
    fecha_venta: '2026-05-10', // 20 días
    precio: 420,
    precio_final_venta: 420,
    costo_mas_comision: 260,
    gastos_extra: [{ tipo: 'envio', monto_usd: 40 }],
    // Costo real = 300, Venta = 420, Ganancia = 120
  },
  // Vendida en Abril (mes anterior para MoM)
  {
    id: 'lap-3',
    modelo: 'HP EliteBook 840 G7',
    marca: 'HP',
    cpu: 'Intel Core i7-10610U',
    ram: '16GB',
    almacenamiento: '512 GB SSD NVMe Gen4',
    gpu: 'Intel UHD',
    disponibilidad: 'No disponible',
    fecha_compra: '2026-03-15',
    fecha_venta: '2026-04-14', // 30 días
    precio: 520,
    precio_final_venta: 500,
    costo_mas_comision: 350,
    gastos_extra: [{ tipo: 'envio', monto_usd: 30 }],
    // Costo real = 380, Venta = 500, Ganancia = 120
  },
  // Disponible ESTANCADA (55 días desde compra, sin fecha_disponible)
  {
    id: 'lap-4',
    modelo: 'ASUS ROG Strix G15',
    marca: 'Asus',
    cpu: 'AMD Ryzen 7 5800H',
    ram: '16GB',
    gpu: 'NVIDIA RTX 3060',
    disponibilidad: 'Disponible',
    fecha_compra: '2026-03-21', // 55 días al 15 mayo
    precio: 920,
    costo_mas_comision: 650,
    gastos_extra: [{ tipo: 'envio', monto_usd: 50 }],
    // Costo = 700
  },
  // Disponible SANA (10 días, usando fecha_disponible)
  {
    id: 'lap-5',
    modelo: 'ThinkPad X1 Carbon',
    marca: 'Lenovo',
    cpu: 'Intel Core i5-1135G7',
    ram: '16GB',
    almacenamiento: '256 GB SSD NVMe',
    gpu: 'Integrada',
    disponibilidad: 'Disponible',
    fecha_compra: '2026-04-10',
    fecha_disponible: '2026-05-05', // 10 días en tienda
    precio: 550,
    costo_mas_comision: 360,
    gastos_extra: [],
  },
];

const componentes = [
  {
    id: 'comp-1',
    nombre: 'SSD NVMe 1TB',
    marca: 'Crucial',
    disponibilidad: 'No disponible',
    fecha_compra: '2026-04-28',
    fecha_venta: '2026-05-08',
    precio: 90,
    precio_final_venta: 90,
    costo_compra: 60,
  },
];

const ventas = [
  {
    id: 'venta-1',
    laptopId: 'lap-1',
    fecha: '2026-05-05',
    modelo: 'ThinkPad T14 Gen 2',
    marca: 'Lenovo',
    precio_total_usd: 480,
    precio_venta_usd: 450,
    monto_pagado_usd: 450,
    aplica_descuento: true,
    descuento_usd: 30,
    descuento_pct: 6.25,
    saldo_pendiente_usd: 0,
    metodos_pago: [
      { metodo: 'Zelle', moneda: 'USD', monto: 250, montoUSD: 250 },
      { metodo: 'Pago Móvil', moneda: 'BS', monto: 20000, montoUSD: 200 },
    ],
    cliente: { nombre: 'Carlos Perez', cedula: 'V-12345678', telefono: '0414-1112233' },
  },
  {
    id: 'venta-comp-1',
    componenteId: 'comp-1',
    es_componente: true,
    fecha: '2026-05-08',
    modelo: 'SSD NVMe 1TB',
    precio_total_usd: 90,
    precio_venta_usd: 90,
    monto_pagado_usd: 90,
    saldo_pendiente_usd: 20,
    metodos_pago: [{ metodo: 'Efectivo $', moneda: 'USD', monto: 70, montoUSD: 70 }],
    cliente: { nombre: 'Carlos Perez', cedula: 'V-12345678', telefono: '0414-1112233' },
  },
];

const gastosOperativos = [
  { id: 'g-1', fecha: '2026-05-03', monto: 150, categoria: 'alquiler', concepto: 'Alquiler / Internet' },
  { id: 'g-2', fecha: '2026-04-05', monto: 100, categoria: 'publicidad', concepto: 'Publicidad' },
];

const res = calcularInteligenciaVentas({
  laptops,
  componentes,
  ventas,
  gastosOperativos,
  filtros: { alcance: 'todos', periodo: '6m', respetarCorte: false },
  ahora,
});

// Verificar no duplicación: lap-1, lap-2, lap-3, comp-1 = 4 ventas
assert.equal(res.kpis.unidadesVendidas, 4);
assert.equal(res.kpis.ingresos, 450 + 420 + 500 + 90);
assert.equal(res.kpis.costoVentas, 330 + 300 + 380 + 60);
assert.equal(res.kpis.gananciaBruta, 120 + 120 + 120 + 30);
assert.equal(res.kpis.gastosOperativos, 250);
assert.equal(res.kpis.utilidadNeta, 390 - 250);

// Verificar desglose por Almacenamiento (lap-1 + lap-3 = 512 GB; lap-2 = 256 GB)
assert.equal(res.catalogo.porAlmacenamiento.length, 2);
const alm512 = res.catalogo.porAlmacenamiento.find((a) => a.name === '512 GB');
const alm256 = res.catalogo.porAlmacenamiento.find((a) => a.name === '256 GB');
assert.equal(alm512?.unidades, 2);
assert.equal(alm256?.unidades, 1);

// Verificar MoM (Mayo = 450+420+90=960 vs Abril = 500 -> +92%)
assert.equal(res.contable.crecimientoMoM.mesActual.ingresos, 960);
assert.equal(res.contable.crecimientoMoM.mesAnterior.ingresos, 500);
assert.equal(res.contable.crecimientoMoM.ingresosPct, 92);
assert.equal(res.contable.crecimientoMoM.tendencia, 'creciendo');

// Verificar punto de equilibrio Mayo (gastosOp=150, gananciaBrutaMayo=270 -> superado!)
assert.equal(res.contable.puntoEquilibrio.superado, true);

// Verificar aging (lap-4 = 55 días -> estancada; lap-5 = 10 días -> sana)
assert.equal(res.inventario.equiposEstancados.length, 1);
assert.equal(res.inventario.equiposEstancados[0].id, 'lap-4');
assert.equal(res.inventario.equiposEstancados[0].nivel, 'estancada');

// Verificar clientes recurrentes (Carlos Perez compró lap-1 y comp-1)
assert.equal(res.comercial.clientes.recurrentes, 1);
// Verificar cuentas por cobrar ($20 en venta-comp-1)
assert.equal(res.comercial.cuentasPorCobrar.totalPendienteUsd, 20);
// Verificar descuentos ($30 en lap-1)
assert.equal(res.comercial.descuentos.totalDescuentoUsd, 30);

// Verificar tarjetas generadas en las 4 categorías
const categorias = new Set(res.tarjetasInteligencia.map(t => t.categoria));
assert.ok(categorias.has('compras'));
assert.ok(categorias.has('stock'));
assert.ok(categorias.has('contable'));
assert.ok(categorias.has('comercial'));

// Verificar filtro solo laptops + respeto de corte contable (desde 1 de Mayo 2026)
const resCorte = calcularInteligenciaVentas({
  laptops,
  componentes,
  ventas,
  gastosOperativos,
  filtros: {
    alcance: 'laptops',
    periodo: 'historico',
    respetarCorte: true,
    fechaCorte: new Date(2026, 4, 1),
  },
  ahora,
});
assert.equal(resCorte.kpis.unidadesVendidas, 2); // solo lap-1 y lap-2 de Mayo
assert.equal(resCorte.kpis.ingresos, 870);

// Verificar desglose de gastos operativos por categoría
assert.equal(res.contable.gastosPorCategoria.length, 2);
assert.equal(res.contable.gastosPorCategoria[0].key, 'alquiler');
assert.equal(res.contable.gastosPorCategoria[0].totalUsd, 150);
assert.equal(res.contable.gastosPorCategoria[0].pctDelTotal, 60);
assert.equal(res.contable.gastosPorCategoria[1].key, 'publicidad');
assert.equal(res.contable.gastosPorCategoria[1].totalUsd, 100);
assert.equal(res.contable.gastosPorCategoria[1].pctDelTotal, 40);
assert.ok(res.tarjetasInteligencia.some(t => t.id === 'estructura-gastos-op'));

// Verificar división de gasolina (exactitud al centavo)
const divPar = calcularDivisionGasolina(40, 50);
assert.equal(divPar.montoGastoOp, 20);
assert.equal(divPar.montoRetiroYsmael, 20);

const divImpar = calcularDivisionGasolina(15.01, 50);
assert.equal(divImpar.montoGastoOp, 7.51);
assert.equal(divImpar.montoRetiroYsmael, 7.5);
assert.equal(Math.round((divImpar.montoGastoOp + divImpar.montoRetiroYsmael) * 100) / 100, 15.01);

const div6040 = calcularDivisionGasolina(100, 60);
assert.equal(div6040.montoGastoOp, 60);
assert.equal(div6040.montoRetiroYsmael, 40);

assert.equal(esCategoriaGasolina('gasolina'), true);
assert.equal(esCategoriaGasolina('publicidad'), false);
assert.equal(slugifyCategoriaKey('Comida / Viáticos', ['comida_viaticos']), 'comida_viaticos_2');
assert.equal(getCategoriaInfo('envios').key, 'envio');

console.log('✅ Todos los tests de inteligenciaVentas pasaron correctamente.');
