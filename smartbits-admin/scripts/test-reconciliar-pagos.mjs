import assert from 'node:assert/strict';
import { calcularPlanReconciliacion } from '../src/utils/reconciliarPagosCompra.js';

const CUENTAS = [
  { key: 'paypal', label: 'PayPal', moneda: 'USD' },
  { key: 'binance', label: 'Binance (USDT)', moneda: 'USD' },
  { key: 'zinli', label: 'Zinli', moneda: 'USD' },
  { key: 'zelle', label: 'Zelle', moneda: 'USD' },
  { key: 'venezuela', label: 'Banco Venezuela', moneda: 'BS' },
];

const FECHA_ORIG = new Date('2026-11-10T15:00:00Z');

// 1. Cambio de cuenta simple: PayPal $200 -> Binance $200
{
  const movs = [
    {
      id: 'mov_1',
      categoria: 'compra_inventario',
      metodo_pago: 'paypal',
      monto: 200,
      monto_base: 200,
      comision_pct: 0,
      comision_monto: 0,
      monto_original: 200,
      moneda_original: 'USD',
      fecha: FECHA_ORIG,
    },
  ];
  const plan = calcularPlanReconciliacion({
    movimientosExistentes: movs,
    pagosInicialesFicha: [{ metodoId: 'paypal', monto: '200', comisionPct: 0 }],
    pagosActuales: [{ metodoId: 'binance', monto: '200', comisionPct: 0 }],
    todasCuentas: CUENTAS,
    tasaCambio: 50,
    tipo: 'laptop',
    itemId: 'lap_1',
    itemNombre: 'Dell Latitude 7420',
  });

  assert.equal(plan.requiereReajuste, true);
  assert.equal(plan.desfasePrevioDetectado, false);
  assert.deepEqual(plan.deltasPorCuenta, { paypal: 200, binance: -200 });
  assert.deepEqual(plan.movimientosAEliminar, ['mov_1']);
  assert.equal(plan.movimientosACrear.length, 1);
  assert.equal(plan.movimientosACrear[0].datos.metodo_pago, 'binance');
  assert.equal(plan.movimientosACrear[0].datos.monto, 200);
  assert.equal(plan.movimientosACrear[0].datos.fecha, FECHA_ORIG);
  assert.equal(plan.movimientosACrear[0].datos.laptop_id, 'lap_1');
  console.log('PASS 1: Cambio de cuenta simple (PayPal -> Binance)');
}

// 2. Desfase previo: la ficha ya decía Binance, pero Finanzas todavía tenía PayPal
{
  const movs = [
    {
      id: 'mov_old',
      categoria: 'compra_inventario',
      metodo_pago: 'paypal',
      monto: 320,
      monto_base: 320,
      comision_pct: 0,
      monto_original: 320,
      moneda_original: 'USD',
      fecha: FECHA_ORIG,
    },
  ];
  const plan = calcularPlanReconciliacion({
    movimientosExistentes: movs,
    pagosInicialesFicha: [{ metodoId: 'binance', monto: '320', comisionPct: 0 }],
    pagosActuales: [{ metodoId: 'binance', monto: '320', comisionPct: 0 }],
    todasCuentas: CUENTAS,
    tasaCambio: 50,
    tipo: 'laptop',
    itemId: 'lap_2',
    itemNombre: 'Lenovo ThinkPad T14',
  });

  assert.equal(plan.requiereReajuste, true);
  assert.equal(plan.desfasePrevioDetectado, true);
  assert.deepEqual(plan.deltasPorCuenta, { paypal: 320, binance: -320 });
  console.log('PASS 2: Desfase previo detectado y reconciliado');
}

// 3. Cambio de monto en la misma cuenta: PayPal $200 -> PayPal $250
{
  const movs = [
    {
      id: 'mov_3',
      categoria: 'compra_inventario',
      metodo_pago: 'paypal',
      monto: 200,
      monto_base: 200,
      comision_pct: 0,
      monto_original: 200,
      moneda_original: 'USD',
      fecha: FECHA_ORIG,
    },
  ];
  const plan = calcularPlanReconciliacion({
    movimientosExistentes: movs,
    pagosInicialesFicha: [{ metodoId: 'paypal', monto: '200', comisionPct: 0 }],
    pagosActuales: [{ metodoId: 'paypal', monto: '250', comisionPct: 0 }],
    todasCuentas: CUENTAS,
    tasaCambio: 50,
    tipo: 'laptop',
    itemId: 'lap_3',
    itemNombre: 'HP EliteBook',
  });

  assert.equal(plan.requiereReajuste, true);
  assert.deepEqual(plan.deltasPorCuenta, { paypal: -50 });
  console.log('PASS 3: Cambio de monto en la misma cuenta (delta neto -50)');
}

// 4. Pago dividido con comisiones: PayPal $200 -> Binance $100 (0%) + Zinli $100 (2% => $102)
{
  const movs = [
    {
      id: 'mov_4',
      categoria: 'compra_inventario',
      metodo_pago: 'paypal',
      monto: 200,
      monto_base: 200,
      comision_pct: 0,
      monto_original: 200,
      moneda_original: 'USD',
      fecha: FECHA_ORIG,
    },
  ];
  const plan = calcularPlanReconciliacion({
    movimientosExistentes: movs,
    pagosInicialesFicha: [{ metodoId: 'paypal', monto: '200', comisionPct: 0 }],
    pagosActuales: [
      { metodoId: 'binance', monto: '100', comisionPct: 0 },
      { metodoId: 'zinli', monto: '100', comisionPct: 2 },
    ],
    todasCuentas: CUENTAS,
    tasaCambio: 50,
    tipo: 'laptop',
    itemId: 'lap_4',
    itemNombre: 'MacBook Air M1',
  });

  assert.equal(plan.requiereReajuste, true);
  assert.deepEqual(plan.deltasPorCuenta, { paypal: 200, binance: -100, zinli: -102 });
  assert.equal(plan.movimientosACrear.length, 2);
  console.log('PASS 4: Pago dividido con comisiones');
}

// 5. Cambio de USD a BS (tasa = 50): PayPal $100 -> Banco Venezuela $100 (= Bs 5000)
{
  const movs = [
    {
      id: 'mov_5',
      categoria: 'compra_inventario',
      metodo_pago: 'paypal',
      monto: 100,
      monto_base: 100,
      comision_pct: 0,
      monto_original: 100,
      moneda_original: 'USD',
      fecha: FECHA_ORIG,
    },
  ];
  const plan = calcularPlanReconciliacion({
    movimientosExistentes: movs,
    pagosInicialesFicha: [{ metodoId: 'paypal', monto: '100', comisionPct: 0 }],
    pagosActuales: [{ metodoId: 'venezuela', monto: '100', comisionPct: 0 }],
    todasCuentas: CUENTAS,
    tasaCambio: 50,
    tipo: 'laptop',
    itemId: 'lap_5',
    itemNombre: 'Asus VivoBook',
  });

  assert.equal(plan.requiereReajuste, true);
  assert.deepEqual(plan.deltasPorCuenta, { paypal: 100, venezuela: -5000 });
  assert.equal(plan.movimientosACrear[0].datos.moneda_original, 'BS');
  assert.equal(plan.movimientosACrear[0].datos.monto_original, 5000);
  console.log('PASS 5: Cambio de cuenta USD a cuenta BS');
}

// 6. Edición de otros campos sin cambiar pagos (incluso con cuenta BS y tasa distinta) -> NO reajusta
{
  const movs = [
    {
      id: 'mov_6',
      categoria: 'compra_inventario',
      metodo_pago: 'venezuela',
      monto: 100,
      monto_base: 100,
      comision_pct: 0,
      monto_original: 4500,
      moneda_original: 'BS',
      tasa_cambio: 45,
      fecha: FECHA_ORIG,
    },
  ];
  const plan = calcularPlanReconciliacion({
    movimientosExistentes: movs,
    pagosInicialesFicha: [{ metodoId: 'venezuela', monto: '100', comisionPct: 0 }],
    pagosActuales: [{ metodoId: 'venezuela', monto: '100', comisionPct: 0 }],
    todasCuentas: CUENTAS,
    tasaCambio: 60, // tasa cambió hoy, pero usuario no tocó el pago
    tipo: 'laptop',
    itemId: 'lap_6',
    itemNombre: 'Dell XPS',
  });

  assert.equal(plan.requiereReajuste, false);
  assert.deepEqual(plan.deltasPorCuenta, {});
  console.log('PASS 6: Sin cambios en pago no dispara reajuste aunque cambie la tasa');
}

// 7. Ficha legada sin movimiento previo en compras_inventario
{
  const planSafe = calcularPlanReconciliacion({
    movimientosExistentes: [],
    pagosInicialesFicha: [{ metodoId: 'paypal', monto: '180', comisionPct: 0 }],
    pagosActuales: [{ metodoId: 'binance', monto: '180', comisionPct: 0 }],
    todasCuentas: CUENTAS,
    tasaCambio: 50,
    tipo: 'laptop',
    itemId: 'lap_legacy',
    itemNombre: 'Laptop Antigua',
    forzarCrearSinPrevio: false,
  });
  assert.equal(planSafe.requiereReajuste, false);
  assert.equal(planSafe.sinMovimientoPrevio, true);

  const planForced = calcularPlanReconciliacion({
    movimientosExistentes: [],
    pagosInicialesFicha: [{ metodoId: 'paypal', monto: '180', comisionPct: 0 }],
    pagosActuales: [{ metodoId: 'binance', monto: '180', comisionPct: 0 }],
    todasCuentas: CUENTAS,
    tasaCambio: 50,
    tipo: 'laptop',
    itemId: 'lap_legacy',
    itemNombre: 'Laptop Antigua',
    forzarCrearSinPrevio: true,
  });
  assert.equal(planForced.requiereReajuste, true);
  assert.deepEqual(planForced.deltasPorCuenta, { binance: -180 });
  console.log('PASS 7: Protección contra doble débito en fichas legadas');
}

// 8. Limpiar pago a $0 -> reintegra 100% y borra movimiento
{
  const movs = [
    {
      id: 'mov_8',
      categoria: 'compra_componente',
      metodo_pago: 'zelle',
      monto: 45,
      monto_base: 45,
      comision_pct: 0,
      monto_original: 45,
      moneda_original: 'USD',
      fecha: FECHA_ORIG,
    },
  ];
  const plan = calcularPlanReconciliacion({
    movimientosExistentes: movs,
    pagosInicialesFicha: [{ metodoId: 'zelle', monto: '45', comisionPct: 0 }],
    pagosActuales: [{ metodoId: 'zelle', monto: '0', comisionPct: 0 }],
    todasCuentas: CUENTAS,
    tasaCambio: 50,
    tipo: 'componente',
    itemId: 'comp_1',
    itemNombre: 'RAM 16GB DDR4',
  });

  assert.equal(plan.requiereReajuste, true);
  assert.deepEqual(plan.deltasPorCuenta, { zelle: 45 });
  assert.deepEqual(plan.movimientosAEliminar, ['mov_8']);
  assert.equal(plan.movimientosACrear.length, 0);
  console.log('PASS 8: Limpiar pago a $0 reintegra saldo y elimina movimiento');
}

console.log('\nTodos los tests de reconciliación de pagos pasaron correctamente.');
