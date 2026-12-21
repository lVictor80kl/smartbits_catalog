import assert from 'node:assert/strict';
import {
  CPU_PRESETS,
  RAM_PRESETS,
  ALMACENAMIENTO_PRESETS,
  GPU_PRESETS,
  PANTALLA_PRESETS,
  WINDOWS_PRESETS,
  MARCA_PRESETS,
  RAM_QUICK_CHIPS,
  STORAGE_QUICK_CHIPS,
  filtrarOpcionesSpec,
  aplicarChipSpec,
  isChipActive,
} from '../src/data/specsCatalog.js';
import {
  normalizarCpu,
  normalizarRam,
  normalizarAlmacenamiento,
  clasificarGpu,
} from '../src/utils/inteligenciaVentas.js';

// 1. Verificar búsquedas rápidas clave
const r1265 = filtrarOpcionesSpec(CPU_PRESETS, 'i7-1265');
assert.ok(r1265.length > 0, 'Debe encontrar i7-1265');
assert.equal(r1265[0].label, 'Intel Core i7-1265U 4.80 GHz 10 núcleos 12 hilos');
assert.equal(r1265[0].defaultGpu, 'Integrada: Intel Iris Xe Graphics');

const r1265num = filtrarOpcionesSpec(CPU_PRESETS, '1265');
assert.ok(r1265num.some((c) => c.label.includes('i7-1265U')));

const r7730 = filtrarOpcionesSpec(CPU_PRESETS, 'ryzen 7730');
assert.ok(r7730.length > 0);
assert.equal(r7730[0].label, 'AMD Ryzen 7 7730U 4.50 GHz 8 núcleos 16 hilos');

const rRtx4060 = filtrarOpcionesSpec(GPU_PRESETS, 'rtx 4060');
assert.ok(rRtx4060.length > 0);
assert.equal(rRtx4060[0].label, 'Dedicada: NVIDIA GeForce RTX 4060 8 GB');

const rRam = filtrarOpcionesSpec(RAM_PRESETS, '16 ddr4 3200');
assert.ok(rRam.length > 0);
assert.ok(rRam[0].label.includes('16 GB DDR4 3200 MHz'));

const rSsd = filtrarOpcionesSpec(ALMACENAMIENTO_PRESETS, '1 tb nvme');
assert.ok(rSsd.length > 0);
assert.equal(rSsd[0].label, '1 TB SSD NVMe');

// 2. Verificar compatibilidad de TODOS los presets con catálogo público y estadísticas
for (const cpu of CPU_PRESETS) {
  const fam = normalizarCpu(cpu.label);
  assert.notEqual(fam, 'Otro CPU', `CPU sin clasificar: ${cpu.label}`);
  assert.notEqual(fam, 'Sin especificar', `CPU vacío: ${cpu.label}`);
  assert.ok(
    cpu.defaultGpu && cpu.defaultGpu.startsWith('Integrada: '),
    `defaultGpu debe iniciar con "Integrada: " en ${cpu.label}`
  );
}

for (const ram of RAM_PRESETS) {
  assert.match(ram.label, /^\d+\s+GB\b/, `RAM debe tener espacio antes de GB: ${ram.label}`);
  assert.notEqual(normalizarRam(ram.label), 'Sin especificar', `RAM sin clasificar: ${ram.label}`);
}

for (const sto of ALMACENAMIENTO_PRESETS) {
  assert.match(sto.label, /^\d+\s+(GB|TB)\b/, `Storage debe tener espacio antes de GB/TB: ${sto.label}`);
  assert.notEqual(
    normalizarAlmacenamiento(sto.label),
    'Sin especificar',
    `Storage sin clasificar: ${sto.label}`
  );
}

for (const gpu of GPU_PRESETS) {
  const esPrefijoValido =
    gpu.label.startsWith('Integrada: ') || gpu.label.startsWith('Dedicada: ');
  assert.ok(esPrefijoValido, `GPU debe iniciar con "Integrada: " o "Dedicada: ": ${gpu.label}`);
  const tipo = clasificarGpu(gpu.label);
  if (gpu.label.startsWith('Dedicada: ')) assert.equal(tipo, 'GPU Dedicada');
  else assert.equal(tipo, 'Integrada');
}

assert.ok(PANTALLA_PRESETS.length >= 20);
assert.ok(WINDOWS_PRESETS.length >= 5);
assert.ok(MARCA_PRESETS.some((m) => m.label === 'MSI'));

// 3. Verificar chips rápidos de RAM y Almacenamiento
let ramVal = '16 GB DDR4';
ramVal = aplicarChipSpec(ramVal, RAM_QUICK_CHIPS.find((c) => c.label === '3200 MHz'), RAM_QUICK_CHIPS);
assert.equal(ramVal, '16 GB DDR4 3200 MHz');
assert.equal(isChipActive(ramVal, '3200 MHz'), true);

ramVal = aplicarChipSpec(ramVal, RAM_QUICK_CHIPS.find((c) => c.label === '1/2 slot expandible'), RAM_QUICK_CHIPS);
assert.equal(ramVal, '16 GB DDR4 3200 MHz 1/2 slot expandible');

// Cambiar velocidad debe reemplazar 3200 MHz por 4800 MHz en el mismo lugar sin duplicar
ramVal = aplicarChipSpec(ramVal, RAM_QUICK_CHIPS.find((c) => c.label === '4800 MHz'), RAM_QUICK_CHIPS);
assert.equal(ramVal, '16 GB DDR4 4800 MHz 1/2 slot expandible');

// Volver a tocar chip activo lo quita
ramVal = aplicarChipSpec(ramVal, RAM_QUICK_CHIPS.find((c) => c.label === '4800 MHz'), RAM_QUICK_CHIPS);
assert.equal(ramVal, '16 GB DDR4 1/2 slot expandible');

// NVMe Gen4 sobre NVMe debe reemplazar sin duplicar "NVMe"
let stoVal = '512 GB SSD NVMe';
stoVal = aplicarChipSpec(stoVal, STORAGE_QUICK_CHIPS.find((c) => c.label === 'NVMe Gen4'), STORAGE_QUICK_CHIPS);
assert.equal(stoVal, '512 GB SSD NVMe Gen4');
stoVal = aplicarChipSpec(stoVal, STORAGE_QUICK_CHIPS.find((c) => c.label === 'Nuevo'), STORAGE_QUICK_CHIPS);
assert.equal(stoVal, '512 GB SSD NVMe Gen4 Nuevo');

// 4. Sin duplicados en cada catálogo base
const checkNoDupes = (arr, name) => {
  const seen = new Set();
  for (const item of arr) {
    const key = item.label.toLowerCase();
    assert.ok(!seen.has(key), `Duplicado en ${name}: ${item.label}`);
    seen.add(key);
  }
};
checkNoDupes(CPU_PRESETS, 'CPU_PRESETS');
checkNoDupes(RAM_PRESETS, 'RAM_PRESETS');
checkNoDupes(ALMACENAMIENTO_PRESETS, 'ALMACENAMIENTO_PRESETS');
checkNoDupes(GPU_PRESETS, 'GPU_PRESETS');
checkNoDupes(PANTALLA_PRESETS, 'PANTALLA_PRESETS');
checkNoDupes(WINDOWS_PRESETS, 'WINDOWS_PRESETS');
checkNoDupes(MARCA_PRESETS, 'MARCA_PRESETS');

console.log(
  `✅ Todos los tests de specsCatalog pasaron (${CPU_PRESETS.length} CPUs, ${RAM_PRESETS.length} RAM, ${ALMACENAMIENTO_PRESETS.length} SSD, ${GPU_PRESETS.length} GPUs).`
);
