/**
 * Catálogo curado de especificaciones estandarizadas para laptops de Smartbits.
 *
 * Convenciones de compatibilidad:
 * - CPUs: empiezan con "Intel Core ...", "AMD Ryzen ...", "Apple M...", etc.,
 *   compatibles con `normalizarCpu` (inteligenciaVentas.js), filtros de
 *   `smartbits-catalog` (Catalog.jsx) y benchmarks (compare.js).
 * - RAM y Almacenamiento: siempre con espacio antes de "GB" / "TB"
 *   (ej. "16 GB DDR4", "512 GB SSD NVMe", "1 TB SSD NVMe") para los filtros del catálogo.
 * - GPUs: siempre con prefijo "Integrada: ..." o "Dedicada: ...".
 */

export const SPEC_CATEGORIES = [
  'cpu',
  'ram',
  'almacenamiento',
  'gpu',
  'pantalla',
  'windows',
  'marca',
];

const buildCpu = (label, group, defaultGpu, aliases = []) => ({
  label,
  group,
  defaultGpu,
  aliases,
  custom: false,
});

const buildSpec = (label, group, aliases = []) => ({
  label,
  group,
  aliases,
  custom: false,
});

export const CPU_PRESETS = [
  // ================= INTEL CORE 8VA GEN =================
  buildCpu('Intel Core i3-8130U 3.40 GHz 2 núcleos 4 hilos', 'Intel 8va Gen', 'Integrada: Intel UHD Graphics 620'),
  buildCpu('Intel Core i3-8145U 3.90 GHz 2 núcleos 4 hilos', 'Intel 8va Gen', 'Integrada: Intel UHD Graphics 620'),
  buildCpu('Intel Core i5-8250U 3.40 GHz 4 núcleos 8 hilos', 'Intel 8va Gen', 'Integrada: Intel UHD Graphics 620'),
  buildCpu('Intel Core i5-8265U 3.90 GHz 4 núcleos 8 hilos', 'Intel 8va Gen', 'Integrada: Intel UHD Graphics 620'),
  buildCpu('Intel Core i5-8300H 4.00 GHz 4 núcleos 8 hilos', 'Intel 8va Gen', 'Integrada: Intel UHD Graphics 630'),
  buildCpu('Intel Core i5-8350U 3.60 GHz 4 núcleos 8 hilos', 'Intel 8va Gen', 'Integrada: Intel UHD Graphics 620'),
  buildCpu('Intel Core i5-8365U 4.10 GHz 4 núcleos 8 hilos', 'Intel 8va Gen', 'Integrada: Intel UHD Graphics 620'),
  buildCpu('Intel Core i5-8400H 4.20 GHz 4 núcleos 8 hilos', 'Intel 8va Gen', 'Integrada: Intel UHD Graphics 630'),
  buildCpu('Intel Core i7-8550U 4.00 GHz 4 núcleos 8 hilos', 'Intel 8va Gen', 'Integrada: Intel UHD Graphics 620'),
  buildCpu('Intel Core i7-8565U 4.60 GHz 4 núcleos 8 hilos', 'Intel 8va Gen', 'Integrada: Intel UHD Graphics 620'),
  buildCpu('Intel Core i7-8650U 4.20 GHz 4 núcleos 8 hilos', 'Intel 8va Gen', 'Integrada: Intel UHD Graphics 620'),
  buildCpu('Intel Core i7-8665U 4.80 GHz 4 núcleos 8 hilos', 'Intel 8va Gen', 'Integrada: Intel UHD Graphics 620'),
  buildCpu('Intel Core i7-8750H 4.10 GHz 6 núcleos 12 hilos', 'Intel 8va Gen', 'Integrada: Intel UHD Graphics 630'),
  buildCpu('Intel Core i7-8850H 4.30 GHz 6 núcleos 12 hilos', 'Intel 8va Gen', 'Integrada: Intel UHD Graphics 630'),
  buildCpu('Intel Core i9-8950HK 4.80 GHz 6 núcleos 12 hilos', 'Intel 8va Gen', 'Integrada: Intel UHD Graphics 630'),

  // ================= INTEL CORE 9NA GEN =================
  buildCpu('Intel Core i5-9300H 4.10 GHz 4 núcleos 8 hilos', 'Intel 9na Gen', 'Integrada: Intel UHD Graphics 630'),
  buildCpu('Intel Core i5-9400H 4.30 GHz 4 núcleos 8 hilos', 'Intel 9na Gen', 'Integrada: Intel UHD Graphics 630'),
  buildCpu('Intel Core i7-9750H 4.50 GHz 6 núcleos 12 hilos', 'Intel 9na Gen', 'Integrada: Intel UHD Graphics 630'),
  buildCpu('Intel Core i7-9850H 4.60 GHz 6 núcleos 12 hilos', 'Intel 9na Gen', 'Integrada: Intel UHD Graphics 630'),
  buildCpu('Intel Core i9-9880H 4.80 GHz 8 núcleos 16 hilos', 'Intel 9na Gen', 'Integrada: Intel UHD Graphics 630'),
  buildCpu('Intel Core i9-9980HK 5.00 GHz 8 núcleos 16 hilos', 'Intel 9na Gen', 'Integrada: Intel UHD Graphics 630'),

  // ================= INTEL CORE 10MA GEN =================
  buildCpu('Intel Core i3-1005G1 3.40 GHz 2 núcleos 4 hilos', 'Intel 10ma Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i3-10110U 4.10 GHz 2 núcleos 4 hilos', 'Intel 10ma Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i5-10210U 4.20 GHz 4 núcleos 8 hilos', 'Intel 10ma Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i5-10300H 4.50 GHz 4 núcleos 8 hilos', 'Intel 10ma Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i5-10310U 4.40 GHz 4 núcleos 8 hilos', 'Intel 10ma Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i5-1035G1 3.60 GHz 4 núcleos 8 hilos', 'Intel 10ma Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i5-1035G4 3.70 GHz 4 núcleos 8 hilos', 'Intel 10ma Gen', 'Integrada: Intel Iris Plus Graphics'),
  buildCpu('Intel Core i5-1035G7 3.70 GHz 4 núcleos 8 hilos', 'Intel 10ma Gen', 'Integrada: Intel Iris Plus Graphics'),
  buildCpu('Intel Core i5-10400H 4.60 GHz 4 núcleos 8 hilos', 'Intel 10ma Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i5-10500H 4.50 GHz 6 núcleos 12 hilos', 'Intel 10ma Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i7-10510U 4.90 GHz 4 núcleos 8 hilos', 'Intel 10ma Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i7-10610U 4.90 GHz 4 núcleos 8 hilos', 'Intel 10ma Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i7-1065G7 3.90 GHz 4 núcleos 8 hilos', 'Intel 10ma Gen', 'Integrada: Intel Iris Plus Graphics'),
  buildCpu('Intel Core i7-10710U 4.70 GHz 6 núcleos 12 hilos', 'Intel 10ma Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i7-10750H 5.00 GHz 6 núcleos 12 hilos', 'Intel 10ma Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i7-10810U 4.90 GHz 6 núcleos 12 hilos', 'Intel 10ma Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i7-10850H 5.10 GHz 6 núcleos 12 hilos', 'Intel 10ma Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i7-10870H 5.00 GHz 8 núcleos 16 hilos', 'Intel 10ma Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i7-10875H 5.10 GHz 8 núcleos 16 hilos', 'Intel 10ma Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i9-10885H 5.30 GHz 8 núcleos 16 hilos', 'Intel 10ma Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i9-10980HK 5.30 GHz 8 núcleos 16 hilos', 'Intel 10ma Gen', 'Integrada: Intel UHD Graphics'),

  // ================= INTEL CORE 11VA GEN =================
  buildCpu('Intel Core i3-1115G4 4.10 GHz 2 núcleos 4 hilos', 'Intel 11va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i3-1125G4 3.70 GHz 4 núcleos 8 hilos', 'Intel 11va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i5-11260H 4.40 GHz 6 núcleos 12 hilos', 'Intel 11va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i5-11300H 4.40 GHz 4 núcleos 8 hilos', 'Intel 11va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i5-11320H 4.50 GHz 4 núcleos 8 hilos', 'Intel 11va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i5-1135G7 4.20 GHz 4 núcleos 8 hilos', 'Intel 11va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i5-11400H 4.50 GHz 6 núcleos 12 hilos', 'Intel 11va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i5-1145G7 4.40 GHz 4 núcleos 8 hilos', 'Intel 11va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i5-11500H 4.60 GHz 6 núcleos 12 hilos', 'Intel 11va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i5-1155G7 4.50 GHz 4 núcleos 8 hilos', 'Intel 11va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-11370H 4.80 GHz 4 núcleos 8 hilos', 'Intel 11va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-11375H 5.00 GHz 4 núcleos 8 hilos', 'Intel 11va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-1160G7 4.40 GHz 4 núcleos 8 hilos', 'Intel 11va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-1165G7 4.70 GHz 4 núcleos 8 hilos', 'Intel 11va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-11800H 4.60 GHz 8 núcleos 16 hilos', 'Intel 11va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i7-11850H 4.80 GHz 8 núcleos 16 hilos', 'Intel 11va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i7-1185G7 4.80 GHz 4 núcleos 8 hilos', 'Intel 11va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-1195G7 5.00 GHz 4 núcleos 8 hilos', 'Intel 11va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i9-11900H 4.90 GHz 8 núcleos 16 hilos', 'Intel 11va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i9-11950H 5.00 GHz 8 núcleos 16 hilos', 'Intel 11va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i9-11980HK 5.00 GHz 8 núcleos 16 hilos', 'Intel 11va Gen', 'Integrada: Intel UHD Graphics'),

  // ================= INTEL CORE 12VA GEN =================
  buildCpu('Intel Core i3-1210U 4.40 GHz 6 núcleos 8 hilos', 'Intel 12va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i3-1215U 4.40 GHz 6 núcleos 8 hilos', 'Intel 12va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i3-1220P 4.40 GHz 10 núcleos 12 hilos', 'Intel 12va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i5-1230U 4.40 GHz 10 núcleos 12 hilos', 'Intel 12va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i5-1235U 4.40 GHz 10 núcleos 12 hilos', 'Intel 12va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i5-1240P 4.40 GHz 12 núcleos 16 hilos', 'Intel 12va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i5-12450H 4.40 GHz 8 núcleos 12 hilos', 'Intel 12va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i5-1245U 4.40 GHz 10 núcleos 12 hilos', 'Intel 12va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i5-12500H 4.50 GHz 12 núcleos 16 hilos', 'Intel 12va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i5-1250P 4.40 GHz 12 núcleos 16 hilos', 'Intel 12va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i5-12600H 4.50 GHz 12 núcleos 16 hilos', 'Intel 12va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-1250U 4.70 GHz 10 núcleos 12 hilos', 'Intel 12va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-1255U 4.70 GHz 10 núcleos 12 hilos', 'Intel 12va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-1260P 4.70 GHz 12 núcleos 16 hilos', 'Intel 12va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-12650H 4.70 GHz 10 núcleos 16 hilos', 'Intel 12va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i7-1265U 4.80 GHz 10 núcleos 12 hilos', 'Intel 12va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-12700H 4.70 GHz 14 núcleos 20 hilos', 'Intel 12va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-1270P 4.80 GHz 12 núcleos 16 hilos', 'Intel 12va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-12800H 4.80 GHz 14 núcleos 20 hilos', 'Intel 12va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-12800HX 4.80 GHz 16 núcleos 24 hilos', 'Intel 12va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i7-1280P 4.80 GHz 14 núcleos 20 hilos', 'Intel 12va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i9-12900H 5.00 GHz 14 núcleos 20 hilos', 'Intel 12va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i9-12900HK 5.00 GHz 14 núcleos 20 hilos', 'Intel 12va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i9-12900HX 5.00 GHz 16 núcleos 24 hilos', 'Intel 12va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i9-12950HX 5.00 GHz 16 núcleos 24 hilos', 'Intel 12va Gen', 'Integrada: Intel UHD Graphics'),

  // ================= INTEL CORE 13VA GEN =================
  buildCpu('Intel Core i3-1305U 4.50 GHz 5 núcleos 6 hilos', 'Intel 13va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i3-1315U 4.50 GHz 6 núcleos 8 hilos', 'Intel 13va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i5-1334U 4.60 GHz 10 núcleos 12 hilos', 'Intel 13va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i5-1335U 4.60 GHz 10 núcleos 12 hilos', 'Intel 13va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i5-1340P 4.60 GHz 12 núcleos 16 hilos', 'Intel 13va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i5-13420H 4.60 GHz 8 núcleos 12 hilos', 'Intel 13va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i5-13450HX 4.60 GHz 10 núcleos 16 hilos', 'Intel 13va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i5-1345U 4.70 GHz 10 núcleos 12 hilos', 'Intel 13va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i5-13500H 4.70 GHz 12 núcleos 16 hilos', 'Intel 13va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i5-13500HX 4.70 GHz 14 núcleos 20 hilos', 'Intel 13va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i5-1350P 4.70 GHz 12 núcleos 16 hilos', 'Intel 13va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i5-13600H 4.80 GHz 12 núcleos 16 hilos', 'Intel 13va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-1355U 5.00 GHz 10 núcleos 12 hilos', 'Intel 13va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-1360P 5.00 GHz 12 núcleos 16 hilos', 'Intel 13va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-13620H 4.90 GHz 10 núcleos 16 hilos', 'Intel 13va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i7-13650HX 4.90 GHz 14 núcleos 20 hilos', 'Intel 13va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i7-1365U 5.20 GHz 10 núcleos 12 hilos', 'Intel 13va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-13700H 5.00 GHz 14 núcleos 20 hilos', 'Intel 13va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-13700HX 5.00 GHz 16 núcleos 24 hilos', 'Intel 13va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i7-1370P 5.20 GHz 14 núcleos 20 hilos', 'Intel 13va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-13800H 5.20 GHz 14 núcleos 20 hilos', 'Intel 13va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i7-13850HX 5.30 GHz 20 núcleos 28 hilos', 'Intel 13va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i9-13900H 5.40 GHz 14 núcleos 20 hilos', 'Intel 13va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i9-13900HK 5.40 GHz 14 núcleos 20 hilos', 'Intel 13va Gen', 'Integrada: Intel Iris Xe Graphics'),
  buildCpu('Intel Core i9-13900HX 5.40 GHz 24 núcleos 32 hilos', 'Intel 13va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i9-13950HX 5.50 GHz 24 núcleos 32 hilos', 'Intel 13va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i9-13980HX 5.60 GHz 24 núcleos 32 hilos', 'Intel 13va Gen', 'Integrada: Intel UHD Graphics'),

  // ================= INTEL CORE 14VA GEN HX =================
  buildCpu('Intel Core i5-14450HX 4.80 GHz 10 núcleos 16 hilos', 'Intel 14va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i5-14500HX 4.90 GHz 14 núcleos 20 hilos', 'Intel 14va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i7-14650HX 5.20 GHz 16 núcleos 24 hilos', 'Intel 14va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i7-14700HX 5.50 GHz 20 núcleos 28 hilos', 'Intel 14va Gen', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Core i9-14900HX 5.80 GHz 24 núcleos 32 hilos', 'Intel 14va Gen', 'Integrada: Intel UHD Graphics'),

  // ================= INTEL CORE SERIES 1 & 2 =================
  buildCpu('Intel Core 3 100U 4.70 GHz 6 núcleos 8 hilos', 'Intel Core Series', 'Integrada: Intel Graphics'),
  buildCpu('Intel Core 5 120U 5.00 GHz 10 núcleos 12 hilos', 'Intel Core Series', 'Integrada: Intel Graphics'),
  buildCpu('Intel Core 5 210H 4.80 GHz 8 núcleos 12 hilos', 'Intel Core Series', 'Integrada: Intel Graphics'),
  buildCpu('Intel Core 5 220H 4.90 GHz 12 núcleos 16 hilos', 'Intel Core Series', 'Integrada: Intel Graphics'),
  buildCpu('Intel Core 7 150U 5.40 GHz 10 núcleos 12 hilos', 'Intel Core Series', 'Integrada: Intel Graphics'),
  buildCpu('Intel Core 7 240H 5.20 GHz 10 núcleos 16 hilos', 'Intel Core Series', 'Integrada: Intel Graphics'),
  buildCpu('Intel Core 7 250H 5.40 GHz 14 núcleos 20 hilos', 'Intel Core Series', 'Integrada: Intel Graphics'),

  // ================= INTEL CORE ULTRA (SERIES 1 & 2) =================
  buildCpu('Intel Core Ultra 5 125H 4.50 GHz 14 núcleos 18 hilos', 'Intel Core Ultra', 'Integrada: Intel Arc Graphics'),
  buildCpu('Intel Core Ultra 5 125U 4.30 GHz 12 núcleos 14 hilos', 'Intel Core Ultra', 'Integrada: Intel Graphics'),
  buildCpu('Intel Core Ultra 5 135H 4.60 GHz 14 núcleos 18 hilos', 'Intel Core Ultra', 'Integrada: Intel Arc Graphics'),
  buildCpu('Intel Core Ultra 5 135U 4.40 GHz 12 núcleos 14 hilos', 'Intel Core Ultra', 'Integrada: Intel Graphics'),
  buildCpu('Intel Core Ultra 5 225H 4.90 GHz 14 núcleos 14 hilos', 'Intel Core Ultra', 'Integrada: Intel Arc Graphics'),
  buildCpu('Intel Core Ultra 5 226V 4.50 GHz 8 núcleos 8 hilos', 'Intel Core Ultra', 'Integrada: Intel Arc Graphics 130V'),
  buildCpu('Intel Core Ultra 5 228V 4.50 GHz 8 núcleos 8 hilos', 'Intel Core Ultra', 'Integrada: Intel Arc Graphics 130V'),
  buildCpu('Intel Core Ultra 7 155H 4.80 GHz 16 núcleos 22 hilos', 'Intel Core Ultra', 'Integrada: Intel Arc Graphics'),
  buildCpu('Intel Core Ultra 7 155U 4.80 GHz 12 núcleos 14 hilos', 'Intel Core Ultra', 'Integrada: Intel Graphics'),
  buildCpu('Intel Core Ultra 7 165H 5.00 GHz 16 núcleos 22 hilos', 'Intel Core Ultra', 'Integrada: Intel Arc Graphics'),
  buildCpu('Intel Core Ultra 7 165U 4.90 GHz 12 núcleos 14 hilos', 'Intel Core Ultra', 'Integrada: Intel Graphics'),
  buildCpu('Intel Core Ultra 7 255H 5.10 GHz 16 núcleos 16 hilos', 'Intel Core Ultra', 'Integrada: Intel Arc Graphics'),
  buildCpu('Intel Core Ultra 7 256V 4.80 GHz 8 núcleos 8 hilos', 'Intel Core Ultra', 'Integrada: Intel Arc Graphics 140V'),
  buildCpu('Intel Core Ultra 7 258V 4.80 GHz 8 núcleos 8 hilos', 'Intel Core Ultra', 'Integrada: Intel Arc Graphics 140V'),
  buildCpu('Intel Core Ultra 7 265H 5.30 GHz 16 núcleos 16 hilos', 'Intel Core Ultra', 'Integrada: Intel Arc Graphics'),
  buildCpu('Intel Core Ultra 7 268V 5.00 GHz 8 núcleos 8 hilos', 'Intel Core Ultra', 'Integrada: Intel Arc Graphics 140V'),
  buildCpu('Intel Core Ultra 9 185H 5.10 GHz 16 núcleos 22 hilos', 'Intel Core Ultra', 'Integrada: Intel Arc Graphics'),
  buildCpu('Intel Core Ultra 9 285H 5.40 GHz 16 núcleos 16 hilos', 'Intel Core Ultra', 'Integrada: Intel Arc Graphics'),
  buildCpu('Intel Core Ultra 9 288V 5.10 GHz 8 núcleos 8 hilos', 'Intel Core Ultra', 'Integrada: Intel Arc Graphics 140V'),

  // ================= INTEL BÁSICOS & N-SERIES =================
  buildCpu('Intel Celeron N4020 2.80 GHz 2 núcleos 2 hilos', 'Intel N-Series / Celeron', 'Integrada: Intel UHD Graphics 600'),
  buildCpu('Intel Celeron N4120 2.60 GHz 4 núcleos 4 hilos', 'Intel N-Series / Celeron', 'Integrada: Intel UHD Graphics 600'),
  buildCpu('Intel Celeron N4500 2.80 GHz 2 núcleos 2 hilos', 'Intel N-Series / Celeron', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Celeron N5095 2.90 GHz 4 núcleos 4 hilos', 'Intel N-Series / Celeron', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Celeron N5100 2.80 GHz 4 núcleos 4 hilos', 'Intel N-Series / Celeron', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Pentium Silver N5030 3.10 GHz 4 núcleos 4 hilos', 'Intel N-Series / Celeron', 'Integrada: Intel UHD Graphics 605'),
  buildCpu('Intel Pentium Silver N6000 3.30 GHz 4 núcleos 4 hilos', 'Intel N-Series / Celeron', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Processor N100 3.40 GHz 4 núcleos 4 hilos', 'Intel N-Series / Celeron', 'Integrada: Intel UHD Graphics', ['n100']),
  buildCpu('Intel Processor N150 3.60 GHz 4 núcleos 4 hilos', 'Intel N-Series / Celeron', 'Integrada: Intel Graphics', ['n150']),
  buildCpu('Intel Processor N200 3.70 GHz 4 núcleos 4 hilos', 'Intel N-Series / Celeron', 'Integrada: Intel UHD Graphics', ['n200']),
  buildCpu('Intel Core i3-N305 3.80 GHz 8 núcleos 8 hilos', 'Intel N-Series / Celeron', 'Integrada: Intel UHD Graphics', ['n305']),

  // ================= INTEL XEON MOBILE =================
  buildCpu('Intel Xeon E-2176M 4.40 GHz 6 núcleos 12 hilos', 'Intel Xeon Mobile', 'Integrada: Intel UHD Graphics P630'),
  buildCpu('Intel Xeon E-2276M 4.70 GHz 6 núcleos 12 hilos', 'Intel Xeon Mobile', 'Integrada: Intel UHD Graphics P630'),
  buildCpu('Intel Xeon W-10855M 5.10 GHz 6 núcleos 12 hilos', 'Intel Xeon Mobile', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Xeon W-10885M 5.30 GHz 8 núcleos 16 hilos', 'Intel Xeon Mobile', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Xeon W-11855M 4.90 GHz 6 núcleos 12 hilos', 'Intel Xeon Mobile', 'Integrada: Intel UHD Graphics'),
  buildCpu('Intel Xeon W-11955M 5.00 GHz 8 núcleos 16 hilos', 'Intel Xeon Mobile', 'Integrada: Intel UHD Graphics'),

  // ================= AMD RYZEN 3000 =================
  buildCpu('AMD Ryzen 3 3200U 3.50 GHz 2 núcleos 4 hilos', 'AMD Ryzen 3000', 'Integrada: AMD Radeon Vega 3'),
  buildCpu('AMD Ryzen 3 3250U 3.50 GHz 2 núcleos 4 hilos', 'AMD Ryzen 3000', 'Integrada: AMD Radeon Vega 3'),
  buildCpu('AMD Ryzen 5 3450U 3.50 GHz 4 núcleos 8 hilos', 'AMD Ryzen 3000', 'Integrada: AMD Radeon Vega 8'),
  buildCpu('AMD Ryzen 5 3500U 3.70 GHz 4 núcleos 8 hilos', 'AMD Ryzen 3000', 'Integrada: AMD Radeon Vega 8'),
  buildCpu('AMD Ryzen 5 3550H 3.70 GHz 4 núcleos 8 hilos', 'AMD Ryzen 3000', 'Integrada: AMD Radeon Vega 8'),
  buildCpu('AMD Ryzen 5 PRO 3500U 3.70 GHz 4 núcleos 8 hilos', 'AMD Ryzen 3000', 'Integrada: AMD Radeon Vega 8'),
  buildCpu('AMD Ryzen 7 3700U 4.00 GHz 4 núcleos 8 hilos', 'AMD Ryzen 3000', 'Integrada: AMD Radeon RX Vega 10'),
  buildCpu('AMD Ryzen 7 3750H 4.00 GHz 4 núcleos 8 hilos', 'AMD Ryzen 3000', 'Integrada: AMD Radeon RX Vega 10'),
  buildCpu('AMD Ryzen 7 PRO 3700U 4.00 GHz 4 núcleos 8 hilos', 'AMD Ryzen 3000', 'Integrada: AMD Radeon RX Vega 10'),

  // ================= AMD RYZEN 4000 =================
  buildCpu('AMD Ryzen 3 4300U 3.70 GHz 4 núcleos 4 hilos', 'AMD Ryzen 4000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 5 4500U 4.00 GHz 6 núcleos 6 hilos', 'AMD Ryzen 4000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 5 4600H 4.00 GHz 6 núcleos 12 hilos', 'AMD Ryzen 4000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 5 PRO 4650U 4.00 GHz 6 núcleos 12 hilos', 'AMD Ryzen 4000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 7 4700U 4.10 GHz 8 núcleos 8 hilos', 'AMD Ryzen 4000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 7 4800H 4.20 GHz 8 núcleos 16 hilos', 'AMD Ryzen 4000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 7 PRO 4750U 4.10 GHz 8 núcleos 16 hilos', 'AMD Ryzen 4000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 9 4900HS 4.30 GHz 8 núcleos 16 hilos', 'AMD Ryzen 4000', 'Integrada: AMD Radeon Graphics'),

  // ================= AMD RYZEN 5000 =================
  buildCpu('AMD Ryzen 3 5300U 3.80 GHz 4 núcleos 8 hilos', 'AMD Ryzen 5000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 3 5425U 4.10 GHz 4 núcleos 8 hilos', 'AMD Ryzen 5000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 5 5500U 4.00 GHz 6 núcleos 12 hilos', 'AMD Ryzen 5000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 5 5600H 4.20 GHz 6 núcleos 12 hilos', 'AMD Ryzen 5000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 5 5625U 4.30 GHz 6 núcleos 12 hilos', 'AMD Ryzen 5000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 5 PRO 5650U 4.20 GHz 6 núcleos 12 hilos', 'AMD Ryzen 5000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 5 PRO 5675U 4.30 GHz 6 núcleos 12 hilos', 'AMD Ryzen 5000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 7 5700U 4.30 GHz 8 núcleos 16 hilos', 'AMD Ryzen 5000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 7 5800H 4.40 GHz 8 núcleos 16 hilos', 'AMD Ryzen 5000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 7 5800HS 4.40 GHz 8 núcleos 16 hilos', 'AMD Ryzen 5000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 7 5825U 4.50 GHz 8 núcleos 16 hilos', 'AMD Ryzen 5000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 7 PRO 5850U 4.40 GHz 8 núcleos 16 hilos', 'AMD Ryzen 5000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 7 PRO 5875U 4.50 GHz 8 núcleos 16 hilos', 'AMD Ryzen 5000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 9 5900HX 4.60 GHz 8 núcleos 16 hilos', 'AMD Ryzen 5000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 9 5900HS 4.60 GHz 8 núcleos 16 hilos', 'AMD Ryzen 5000', 'Integrada: AMD Radeon Graphics'),

  // ================= AMD RYZEN 6000 =================
  buildCpu('AMD Ryzen 5 6600H 4.50 GHz 6 núcleos 12 hilos', 'AMD Ryzen 6000', 'Integrada: AMD Radeon 660M'),
  buildCpu('AMD Ryzen 5 6600U 4.50 GHz 6 núcleos 12 hilos', 'AMD Ryzen 6000', 'Integrada: AMD Radeon 660M'),
  buildCpu('AMD Ryzen 5 PRO 6650U 4.50 GHz 6 núcleos 12 hilos', 'AMD Ryzen 6000', 'Integrada: AMD Radeon 660M'),
  buildCpu('AMD Ryzen 7 6800H 4.70 GHz 8 núcleos 16 hilos', 'AMD Ryzen 6000', 'Integrada: AMD Radeon 680M'),
  buildCpu('AMD Ryzen 7 6800HS 4.70 GHz 8 núcleos 16 hilos', 'AMD Ryzen 6000', 'Integrada: AMD Radeon 680M'),
  buildCpu('AMD Ryzen 7 6800U 4.70 GHz 8 núcleos 16 hilos', 'AMD Ryzen 6000', 'Integrada: AMD Radeon 680M'),
  buildCpu('AMD Ryzen 7 PRO 6850U 4.70 GHz 8 núcleos 16 hilos', 'AMD Ryzen 6000', 'Integrada: AMD Radeon 680M'),
  buildCpu('AMD Ryzen 9 6900HS 4.90 GHz 8 núcleos 16 hilos', 'AMD Ryzen 6000', 'Integrada: AMD Radeon 680M'),
  buildCpu('AMD Ryzen 9 6900HX 4.90 GHz 8 núcleos 16 hilos', 'AMD Ryzen 6000', 'Integrada: AMD Radeon 680M'),

  // ================= AMD RYZEN 7000 =================
  buildCpu('AMD Ryzen 3 7320U 4.10 GHz 4 núcleos 8 hilos', 'AMD Ryzen 7000', 'Integrada: AMD Radeon 610M'),
  buildCpu('AMD Ryzen 3 7330U 4.30 GHz 4 núcleos 8 hilos', 'AMD Ryzen 7000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 5 7520U 4.30 GHz 4 núcleos 8 hilos', 'AMD Ryzen 7000', 'Integrada: AMD Radeon 610M'),
  buildCpu('AMD Ryzen 5 7530U 4.50 GHz 6 núcleos 12 hilos', 'AMD Ryzen 7000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 5 7535HS 4.55 GHz 6 núcleos 12 hilos', 'AMD Ryzen 7000', 'Integrada: AMD Radeon 660M'),
  buildCpu('AMD Ryzen 5 7535U 4.55 GHz 6 núcleos 12 hilos', 'AMD Ryzen 7000', 'Integrada: AMD Radeon 660M'),
  buildCpu('AMD Ryzen 5 7540U 4.90 GHz 6 núcleos 12 hilos', 'AMD Ryzen 7000', 'Integrada: AMD Radeon 740M'),
  buildCpu('AMD Ryzen 5 7640HS 5.00 GHz 6 núcleos 12 hilos', 'AMD Ryzen 7000', 'Integrada: AMD Radeon 760M'),
  buildCpu('AMD Ryzen 5 7640U 4.90 GHz 6 núcleos 12 hilos', 'AMD Ryzen 7000', 'Integrada: AMD Radeon 760M'),
  buildCpu('AMD Ryzen 5 PRO 7540U 4.90 GHz 6 núcleos 12 hilos', 'AMD Ryzen 7000', 'Integrada: AMD Radeon 740M'),
  buildCpu('AMD Ryzen 7 7730U 4.50 GHz 8 núcleos 16 hilos', 'AMD Ryzen 7000', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Ryzen 7 7735HS 4.75 GHz 8 núcleos 16 hilos', 'AMD Ryzen 7000', 'Integrada: AMD Radeon 680M'),
  buildCpu('AMD Ryzen 7 7735U 4.75 GHz 8 núcleos 16 hilos', 'AMD Ryzen 7000', 'Integrada: AMD Radeon 680M'),
  buildCpu('AMD Ryzen 7 7840HS 5.10 GHz 8 núcleos 16 hilos', 'AMD Ryzen 7000', 'Integrada: AMD Radeon 780M'),
  buildCpu('AMD Ryzen 7 7840U 5.10 GHz 8 núcleos 16 hilos', 'AMD Ryzen 7000', 'Integrada: AMD Radeon 780M'),
  buildCpu('AMD Ryzen 7 PRO 7840U 5.10 GHz 8 núcleos 16 hilos', 'AMD Ryzen 7000', 'Integrada: AMD Radeon 780M'),
  buildCpu('AMD Ryzen 9 7940HS 5.20 GHz 8 núcleos 16 hilos', 'AMD Ryzen 7000', 'Integrada: AMD Radeon 780M'),
  buildCpu('AMD Ryzen 9 7945HX 5.40 GHz 16 núcleos 32 hilos', 'AMD Ryzen 7000', 'Integrada: AMD Radeon 610M'),

  // ================= AMD RYZEN 8000 & RYZEN AI =================
  buildCpu('AMD Ryzen 5 8540U 4.90 GHz 6 núcleos 12 hilos', 'AMD Ryzen 8000 / AI', 'Integrada: AMD Radeon 740M'),
  buildCpu('AMD Ryzen 5 8640HS 4.90 GHz 6 núcleos 12 hilos', 'AMD Ryzen 8000 / AI', 'Integrada: AMD Radeon 760M'),
  buildCpu('AMD Ryzen 5 8645HS 5.00 GHz 6 núcleos 12 hilos', 'AMD Ryzen 8000 / AI', 'Integrada: AMD Radeon 760M'),
  buildCpu('AMD Ryzen 7 8840HS 5.10 GHz 8 núcleos 16 hilos', 'AMD Ryzen 8000 / AI', 'Integrada: AMD Radeon 780M'),
  buildCpu('AMD Ryzen 7 8840U 5.10 GHz 8 núcleos 16 hilos', 'AMD Ryzen 8000 / AI', 'Integrada: AMD Radeon 780M'),
  buildCpu('AMD Ryzen 7 8845HS 5.10 GHz 8 núcleos 16 hilos', 'AMD Ryzen 8000 / AI', 'Integrada: AMD Radeon 780M'),
  buildCpu('AMD Ryzen 9 8945HS 5.20 GHz 8 núcleos 16 hilos', 'AMD Ryzen 8000 / AI', 'Integrada: AMD Radeon 780M'),
  buildCpu('AMD Ryzen AI 5 340 4.80 GHz 6 núcleos 12 hilos', 'AMD Ryzen 8000 / AI', 'Integrada: AMD Radeon 840M'),
  buildCpu('AMD Ryzen AI 7 350 5.00 GHz 8 núcleos 16 hilos', 'AMD Ryzen 8000 / AI', 'Integrada: AMD Radeon 860M'),
  buildCpu('AMD Ryzen AI 9 365 5.00 GHz 10 núcleos 20 hilos', 'AMD Ryzen 8000 / AI', 'Integrada: AMD Radeon 880M'),
  buildCpu('AMD Ryzen AI 9 HX 370 5.10 GHz 12 núcleos 24 hilos', 'AMD Ryzen 8000 / AI', 'Integrada: AMD Radeon 890M'),
  buildCpu('AMD Athlon Silver 3050U 3.20 GHz 2 núcleos 2 hilos', 'AMD Athlon', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Athlon Gold 3150U 3.30 GHz 2 núcleos 4 hilos', 'AMD Athlon', 'Integrada: AMD Radeon Graphics'),
  buildCpu('AMD Athlon Silver 7120U 3.50 GHz 2 núcleos 2 hilos', 'AMD Athlon', 'Integrada: AMD Radeon 610M'),

  // ================= APPLE SILICON =================
  buildCpu('Apple M1 3.20 GHz 8 núcleos', 'Apple Silicon', 'Integrada: Apple GPU 7-core'),
  buildCpu('Apple M1 3.20 GHz 8 núcleos (GPU 8-core)', 'Apple Silicon', 'Integrada: Apple GPU 8-core'),
  buildCpu('Apple M1 Pro 3.20 GHz 8 núcleos', 'Apple Silicon', 'Integrada: Apple GPU 14-core'),
  buildCpu('Apple M1 Pro 3.20 GHz 10 núcleos', 'Apple Silicon', 'Integrada: Apple GPU 16-core'),
  buildCpu('Apple M1 Max 3.20 GHz 10 núcleos', 'Apple Silicon', 'Integrada: Apple GPU 32-core'),
  buildCpu('Apple M2 3.50 GHz 8 núcleos', 'Apple Silicon', 'Integrada: Apple GPU 8-core'),
  buildCpu('Apple M2 3.50 GHz 8 núcleos (GPU 10-core)', 'Apple Silicon', 'Integrada: Apple GPU 10-core'),
  buildCpu('Apple M2 Pro 3.50 GHz 10 núcleos', 'Apple Silicon', 'Integrada: Apple GPU 16-core'),
  buildCpu('Apple M2 Pro 3.50 GHz 12 núcleos', 'Apple Silicon', 'Integrada: Apple GPU 19-core'),
  buildCpu('Apple M2 Max 3.70 GHz 12 núcleos', 'Apple Silicon', 'Integrada: Apple GPU 30-core'),
  buildCpu('Apple M3 4.05 GHz 8 núcleos', 'Apple Silicon', 'Integrada: Apple GPU 10-core'),
  buildCpu('Apple M3 Pro 4.05 GHz 11 núcleos', 'Apple Silicon', 'Integrada: Apple GPU 14-core'),
  buildCpu('Apple M3 Pro 4.05 GHz 12 núcleos', 'Apple Silicon', 'Integrada: Apple GPU 18-core'),
  buildCpu('Apple M3 Max 4.05 GHz 14 núcleos', 'Apple Silicon', 'Integrada: Apple GPU 30-core'),
  buildCpu('Apple M3 Max 4.05 GHz 16 núcleos', 'Apple Silicon', 'Integrada: Apple GPU 40-core'),
  buildCpu('Apple M4 4.40 GHz 10 núcleos', 'Apple Silicon', 'Integrada: Apple GPU 10-core'),
  buildCpu('Apple M4 Pro 4.50 GHz 12 núcleos', 'Apple Silicon', 'Integrada: Apple GPU 16-core'),
  buildCpu('Apple M4 Pro 4.50 GHz 14 núcleos', 'Apple Silicon', 'Integrada: Apple GPU 20-core'),
  buildCpu('Apple M4 Max 4.50 GHz 16 núcleos', 'Apple Silicon', 'Integrada: Apple GPU 40-core'),

  // ================= QUALCOMM SNAPDRAGON =================
  buildCpu('Qualcomm Snapdragon X Plus 3.40 GHz 8 núcleos', 'Snapdragon', 'Integrada: Qualcomm Adreno GPU'),
  buildCpu('Qualcomm Snapdragon X Plus 3.40 GHz 10 núcleos', 'Snapdragon', 'Integrada: Qualcomm Adreno GPU'),
  buildCpu('Qualcomm Snapdragon X Elite 3.80 GHz 12 núcleos', 'Snapdragon', 'Integrada: Qualcomm Adreno GPU'),
];

export const RAM_PRESETS = [
  // Base (ideal para equipos en tránsito / Coming soon)
  buildSpec('4 GB DDR4', 'Base (Tránsito)'),
  buildSpec('8 GB DDR4', 'Base (Tránsito)'),
  buildSpec('8 GB DDR5', 'Base (Tránsito)'),
  buildSpec('12 GB DDR4', 'Base (Tránsito)'),
  buildSpec('16 GB DDR4', 'Base (Tránsito)'),
  buildSpec('16 GB DDR5', 'Base (Tránsito)'),
  buildSpec('24 GB DDR5', 'Base (Tránsito)'),
  buildSpec('32 GB DDR4', 'Base (Tránsito)'),
  buildSpec('32 GB DDR5', 'Base (Tránsito)'),
  buildSpec('64 GB DDR5', 'Base (Tránsito)'),
  buildSpec('8 GB Memoria Unificada', 'Apple Silicon'),
  buildSpec('16 GB Memoria Unificada', 'Apple Silicon'),
  buildSpec('18 GB Memoria Unificada', 'Apple Silicon'),
  buildSpec('24 GB Memoria Unificada', 'Apple Silicon'),
  buildSpec('32 GB Memoria Unificada', 'Apple Silicon'),
  buildSpec('36 GB Memoria Unificada', 'Apple Silicon'),
  buildSpec('48 GB Memoria Unificada', 'Apple Silicon'),
  // Completos (taller)
  buildSpec('8 GB DDR4 2400 MHz 1/2 slot expandible', 'DDR4 Completa'),
  buildSpec('8 GB DDR4 2666 MHz 1/2 slot expandible', 'DDR4 Completa'),
  buildSpec('8 GB DDR4 3200 MHz 1/2 slot expandible', 'DDR4 Completa'),
  buildSpec('8 GB DDR4 3200 MHz 2/2 slots Dual Channel', 'DDR4 Completa'),
  buildSpec('12 GB DDR4 2400 MHz 2/2 slots Dual Channel', 'DDR4 Completa'),
  buildSpec('16 GB DDR4 2400 MHz 1/2 slot expandible', 'DDR4 Completa'),
  buildSpec('16 GB DDR4 2666 MHz 1/2 slot expandible', 'DDR4 Completa'),
  buildSpec('16 GB DDR4 2666 MHz 2/2 slots Dual Channel', 'DDR4 Completa'),
  buildSpec('16 GB DDR4 3200 MHz 1/2 slot expandible', 'DDR4 Completa'),
  buildSpec('16 GB DDR4 3200 MHz 2/2 slots Dual Channel', 'DDR4 Completa'),
  buildSpec('16 GB DDR4 3200 MHz Soldada + 1 slot libre', 'DDR4 Completa'),
  buildSpec('32 GB DDR4 3200 MHz 2/2 slots Dual Channel', 'DDR4 Completa'),
  buildSpec('16 GB DDR5 4800 MHz 1/2 slot expandible', 'DDR5 Completa'),
  buildSpec('16 GB DDR5 4800 MHz 2/2 slots Dual Channel', 'DDR5 Completa'),
  buildSpec('16 GB DDR5 5200 MHz 1/2 slot expandible', 'DDR5 Completa'),
  buildSpec('16 GB DDR5 5600 MHz 1/2 slot expandible', 'DDR5 Completa'),
  buildSpec('16 GB DDR5 5600 MHz 2/2 slots Dual Channel', 'DDR5 Completa'),
  buildSpec('32 GB DDR5 4800 MHz 2/2 slots Dual Channel', 'DDR5 Completa'),
  buildSpec('32 GB DDR5 5600 MHz 2/2 slots Dual Channel', 'DDR5 Completa'),
  buildSpec('8 GB LPDDR4X Soldada', 'LPDDR Soldada'),
  buildSpec('16 GB LPDDR4X Soldada', 'LPDDR Soldada'),
  buildSpec('16 GB LPDDR5 5200 MHz Soldada', 'LPDDR Soldada'),
  buildSpec('16 GB LPDDR5X 6400 MHz Soldada', 'LPDDR Soldada'),
  buildSpec('16 GB LPDDR5X 7467 MHz Soldada', 'LPDDR Soldada'),
  buildSpec('32 GB LPDDR5 6400 MHz Soldada', 'LPDDR Soldada'),
  buildSpec('32 GB LPDDR5X 7467 MHz Soldada', 'LPDDR Soldada'),
];

export const ALMACENAMIENTO_PRESETS = [
  buildSpec('128 GB SSD NVMe', 'SSD NVMe'),
  buildSpec('256 GB SSD NVMe', 'SSD NVMe'),
  buildSpec('512 GB SSD NVMe', 'SSD NVMe'),
  buildSpec('1 TB SSD NVMe', 'SSD NVMe'),
  buildSpec('2 TB SSD NVMe', 'SSD NVMe'),
  buildSpec('4 TB SSD NVMe', 'SSD NVMe'),
  buildSpec('256 GB SSD NVMe Gen4', 'SSD NVMe Gen4'),
  buildSpec('512 GB SSD NVMe Gen4', 'SSD NVMe Gen4'),
  buildSpec('1 TB SSD NVMe Gen4', 'SSD NVMe Gen4'),
  buildSpec('2 TB SSD NVMe Gen4', 'SSD NVMe Gen4'),
  buildSpec('128 GB SSD SATA', 'SSD SATA / eMMC'),
  buildSpec('256 GB SSD SATA', 'SSD SATA / eMMC'),
  buildSpec('512 GB SSD SATA', 'SSD SATA / eMMC'),
  buildSpec('1 TB SSD SATA', 'SSD SATA / eMMC'),
  buildSpec('64 GB eMMC', 'SSD SATA / eMMC'),
  buildSpec('128 GB eMMC', 'SSD SATA / eMMC'),
  buildSpec('256 GB SSD NVMe + 1 TB HDD', 'Doble Unidad'),
  buildSpec('512 GB SSD NVMe + 1 TB HDD', 'Doble Unidad'),
  buildSpec('512 GB SSD NVMe + 512 GB SSD NVMe', 'Doble Unidad'),
  buildSpec('1 TB SSD NVMe + 1 TB SSD NVMe', 'Doble Unidad'),
];

export const GPU_PRESETS = [
  // ================= INTEGRADAS =================
  buildSpec('Integrada: Intel UHD Graphics', 'Intel Integrada'),
  buildSpec('Integrada: Intel UHD Graphics 600', 'Intel Integrada'),
  buildSpec('Integrada: Intel UHD Graphics 605', 'Intel Integrada'),
  buildSpec('Integrada: Intel UHD Graphics 620', 'Intel Integrada'),
  buildSpec('Integrada: Intel UHD Graphics 630', 'Intel Integrada'),
  buildSpec('Integrada: Intel UHD Graphics P630', 'Intel Integrada'),
  buildSpec('Integrada: Intel Iris Plus Graphics', 'Intel Integrada'),
  buildSpec('Integrada: Intel Iris Xe Graphics', 'Intel Integrada'),
  buildSpec('Integrada: Intel Graphics', 'Intel Integrada'),
  buildSpec('Integrada: Intel Arc Graphics', 'Intel Integrada'),
  buildSpec('Integrada: Intel Arc Graphics 130V', 'Intel Integrada'),
  buildSpec('Integrada: Intel Arc Graphics 140V', 'Intel Integrada'),
  buildSpec('Integrada: AMD Radeon Graphics', 'AMD Integrada'),
  buildSpec('Integrada: AMD Radeon Vega 3', 'AMD Integrada'),
  buildSpec('Integrada: AMD Radeon Vega 8', 'AMD Integrada'),
  buildSpec('Integrada: AMD Radeon RX Vega 10', 'AMD Integrada'),
  buildSpec('Integrada: AMD Radeon 610M', 'AMD Integrada'),
  buildSpec('Integrada: AMD Radeon 660M', 'AMD Integrada'),
  buildSpec('Integrada: AMD Radeon 680M', 'AMD Integrada'),
  buildSpec('Integrada: AMD Radeon 740M', 'AMD Integrada'),
  buildSpec('Integrada: AMD Radeon 760M', 'AMD Integrada'),
  buildSpec('Integrada: AMD Radeon 780M', 'AMD Integrada'),
  buildSpec('Integrada: AMD Radeon 840M', 'AMD Integrada'),
  buildSpec('Integrada: AMD Radeon 860M', 'AMD Integrada'),
  buildSpec('Integrada: AMD Radeon 880M', 'AMD Integrada'),
  buildSpec('Integrada: AMD Radeon 890M', 'AMD Integrada'),
  buildSpec('Integrada: Apple GPU 7-core', 'Apple Silicon'),
  buildSpec('Integrada: Apple GPU 8-core', 'Apple Silicon'),
  buildSpec('Integrada: Apple GPU 10-core', 'Apple Silicon'),
  buildSpec('Integrada: Apple GPU 14-core', 'Apple Silicon'),
  buildSpec('Integrada: Apple GPU 16-core', 'Apple Silicon'),
  buildSpec('Integrada: Apple GPU 18-core', 'Apple Silicon'),
  buildSpec('Integrada: Apple GPU 19-core', 'Apple Silicon'),
  buildSpec('Integrada: Apple GPU 20-core', 'Apple Silicon'),
  buildSpec('Integrada: Apple GPU 30-core', 'Apple Silicon'),
  buildSpec('Integrada: Apple GPU 32-core', 'Apple Silicon'),
  buildSpec('Integrada: Apple GPU 40-core', 'Apple Silicon'),
  buildSpec('Integrada: Qualcomm Adreno GPU', 'Qualcomm Integrada'),

  // ================= DEDICADAS NVIDIA GEFORCE =================
  buildSpec('Dedicada: NVIDIA GeForce MX250 2 GB', 'NVIDIA MX / GTX'),
  buildSpec('Dedicada: NVIDIA GeForce MX330 2 GB', 'NVIDIA MX / GTX'),
  buildSpec('Dedicada: NVIDIA GeForce MX350 2 GB', 'NVIDIA MX / GTX'),
  buildSpec('Dedicada: NVIDIA GeForce MX450 2 GB', 'NVIDIA MX / GTX'),
  buildSpec('Dedicada: NVIDIA GeForce MX550 2 GB', 'NVIDIA MX / GTX'),
  buildSpec('Dedicada: NVIDIA GeForce GTX 1050 4 GB', 'NVIDIA MX / GTX'),
  buildSpec('Dedicada: NVIDIA GeForce GTX 1050 Ti 4 GB', 'NVIDIA MX / GTX'),
  buildSpec('Dedicada: NVIDIA GeForce GTX 1650 4 GB', 'NVIDIA MX / GTX'),
  buildSpec('Dedicada: NVIDIA GeForce GTX 1650 Ti 4 GB', 'NVIDIA MX / GTX'),
  buildSpec('Dedicada: NVIDIA GeForce GTX 1660 Ti 6 GB', 'NVIDIA MX / GTX'),
  buildSpec('Dedicada: NVIDIA GeForce RTX 2050 4 GB', 'NVIDIA RTX 20/30'),
  buildSpec('Dedicada: NVIDIA GeForce RTX 2060 6 GB', 'NVIDIA RTX 20/30'),
  buildSpec('Dedicada: NVIDIA GeForce RTX 2070 8 GB', 'NVIDIA RTX 20/30'),
  buildSpec('Dedicada: NVIDIA GeForce RTX 2080 8 GB', 'NVIDIA RTX 20/30'),
  buildSpec('Dedicada: NVIDIA GeForce RTX 3050 4 GB', 'NVIDIA RTX 20/30'),
  buildSpec('Dedicada: NVIDIA GeForce RTX 3050 6 GB', 'NVIDIA RTX 20/30'),
  buildSpec('Dedicada: NVIDIA GeForce RTX 3050 Ti 4 GB', 'NVIDIA RTX 20/30'),
  buildSpec('Dedicada: NVIDIA GeForce RTX 3060 6 GB', 'NVIDIA RTX 20/30'),
  buildSpec('Dedicada: NVIDIA GeForce RTX 3070 8 GB', 'NVIDIA RTX 20/30'),
  buildSpec('Dedicada: NVIDIA GeForce RTX 3070 Ti 8 GB', 'NVIDIA RTX 20/30'),
  buildSpec('Dedicada: NVIDIA GeForce RTX 3080 8 GB', 'NVIDIA RTX 20/30'),
  buildSpec('Dedicada: NVIDIA GeForce RTX 3080 Ti 16 GB', 'NVIDIA RTX 20/30'),
  buildSpec('Dedicada: NVIDIA GeForce RTX 4050 6 GB', 'NVIDIA RTX 40/50'),
  buildSpec('Dedicada: NVIDIA GeForce RTX 4060 8 GB', 'NVIDIA RTX 40/50'),
  buildSpec('Dedicada: NVIDIA GeForce RTX 4070 8 GB', 'NVIDIA RTX 40/50'),
  buildSpec('Dedicada: NVIDIA GeForce RTX 4080 12 GB', 'NVIDIA RTX 40/50'),
  buildSpec('Dedicada: NVIDIA GeForce RTX 4090 16 GB', 'NVIDIA RTX 40/50'),
  buildSpec('Dedicada: NVIDIA GeForce RTX 5060 8 GB', 'NVIDIA RTX 40/50'),
  buildSpec('Dedicada: NVIDIA GeForce RTX 5070 8 GB', 'NVIDIA RTX 40/50'),

  // ================= DEDICADAS WORKSTATION (QUADRO / RTX PRO) =================
  buildSpec('Dedicada: NVIDIA Quadro P520 2 GB', 'NVIDIA Workstation'),
  buildSpec('Dedicada: NVIDIA Quadro P1000 4 GB', 'NVIDIA Workstation'),
  buildSpec('Dedicada: NVIDIA Quadro P2000 4 GB', 'NVIDIA Workstation'),
  buildSpec('Dedicada: NVIDIA Quadro T1000 4 GB', 'NVIDIA Workstation'),
  buildSpec('Dedicada: NVIDIA Quadro T2000 4 GB', 'NVIDIA Workstation'),
  buildSpec('Dedicada: NVIDIA T500 4 GB', 'NVIDIA Workstation'),
  buildSpec('Dedicada: NVIDIA T550 4 GB', 'NVIDIA Workstation'),
  buildSpec('Dedicada: NVIDIA T600 4 GB', 'NVIDIA Workstation'),
  buildSpec('Dedicada: NVIDIA T1200 4 GB', 'NVIDIA Workstation'),
  buildSpec('Dedicada: NVIDIA RTX A500 4 GB', 'NVIDIA Workstation'),
  buildSpec('Dedicada: NVIDIA RTX A1000 4 GB', 'NVIDIA Workstation'),
  buildSpec('Dedicada: NVIDIA RTX A1000 6 GB', 'NVIDIA Workstation'),
  buildSpec('Dedicada: NVIDIA RTX A2000 4 GB', 'NVIDIA Workstation'),
  buildSpec('Dedicada: NVIDIA RTX A2000 8 GB', 'NVIDIA Workstation'),
  buildSpec('Dedicada: NVIDIA RTX A3000 6 GB', 'NVIDIA Workstation'),
  buildSpec('Dedicada: NVIDIA RTX A4000 8 GB', 'NVIDIA Workstation'),
  buildSpec('Dedicada: NVIDIA RTX 500 Ada 4 GB', 'NVIDIA Workstation'),
  buildSpec('Dedicada: NVIDIA RTX 1000 Ada 6 GB', 'NVIDIA Workstation'),
  buildSpec('Dedicada: NVIDIA RTX 2000 Ada 8 GB', 'NVIDIA Workstation'),
  buildSpec('Dedicada: NVIDIA RTX 3000 Ada 8 GB', 'NVIDIA Workstation'),

  // ================= DEDICADAS AMD RADEON =================
  buildSpec('Dedicada: AMD Radeon RX 5500M 4 GB', 'AMD Dedicada'),
  buildSpec('Dedicada: AMD Radeon RX 6500M 4 GB', 'AMD Dedicada'),
  buildSpec('Dedicada: AMD Radeon RX 6600M 8 GB', 'AMD Dedicada'),
  buildSpec('Dedicada: AMD Radeon RX 6700S 8 GB', 'AMD Dedicada'),
  buildSpec('Dedicada: AMD Radeon RX 6800S 8 GB', 'AMD Dedicada'),
  buildSpec('Dedicada: AMD Radeon RX 7600S 8 GB', 'AMD Dedicada'),
  buildSpec('Dedicada: AMD Radeon RX 7700S 8 GB', 'AMD Dedicada'),
];

export const PANTALLA_PRESETS = [
  buildSpec('12.5" HD 1366x768', '12.5" – 13.4"'),
  buildSpec('12.5" FHD 1920x1080 IPS', '12.5" – 13.4"'),
  buildSpec('13.3" FHD 1920x1080 IPS', '12.5" – 13.4"'),
  buildSpec('13.3" FHD+ 1920x1200 IPS', '12.5" – 13.4"'),
  buildSpec('13.3" QHD 2560x1600 IPS', '12.5" – 13.4"'),
  buildSpec('13.3" 2.8K OLED', '12.5" – 13.4"'),
  buildSpec('13.3" Retina 2560x1600', 'Apple Retina'),
  buildSpec('13.4" FHD+ 1920x1200 IPS', '12.5" – 13.4"'),
  buildSpec('13.4" UHD+ 3840x2400 IPS', '12.5" – 13.4"'),
  buildSpec('13.6" Liquid Retina 2560x1664', 'Apple Retina'),
  buildSpec('14" HD 1366x768', '14" – 14.5"'),
  buildSpec('14" FHD 1920x1080 IPS', '14" – 14.5"'),
  buildSpec('14" FHD+ 1920x1200 IPS', '14" – 14.5"'),
  buildSpec('14" QHD+ 2560x1600 IPS 120Hz', '14" – 14.5"'),
  buildSpec('14" 2.2K 2240x1400 IPS', '14" – 14.5"'),
  buildSpec('14" 2.8K OLED 120Hz', '14" – 14.5"'),
  buildSpec('14.2" Liquid Retina XDR 120Hz', 'Apple Retina'),
  buildSpec('14.5" 2.5K 2560x1600 IPS 120Hz', '14" – 14.5"'),
  buildSpec('14.5" 2.8K OLED 120Hz', '14" – 14.5"'),
  buildSpec('15.3" Liquid Retina 2880x1864', 'Apple Retina'),
  buildSpec('15.6" HD 1366x768', '15.6"'),
  buildSpec('15.6" FHD 1920x1080 IPS', '15.6"'),
  buildSpec('15.6" FHD 1920x1080 IPS 120Hz', '15.6"'),
  buildSpec('15.6" FHD 1920x1080 IPS 144Hz', '15.6"'),
  buildSpec('15.6" FHD 1920x1080 IPS 165Hz', '15.6"'),
  buildSpec('15.6" QHD 2560x1440 IPS 165Hz', '15.6"'),
  buildSpec('15.6" 4K UHD 3840x2160 IPS', '15.6"'),
  buildSpec('15.6" 4K UHD OLED', '15.6"'),
  buildSpec('16" FHD+ 1920x1200 IPS', '16" – 17.3"'),
  buildSpec('16" FHD+ 1920x1200 IPS 144Hz', '16" – 17.3"'),
  buildSpec('16" QHD+ 2560x1600 IPS 165Hz', '16" – 17.3"'),
  buildSpec('16" QHD+ 2560x1600 IPS 240Hz', '16" – 17.3"'),
  buildSpec('16" 2.8K OLED 120Hz', '16" – 17.3"'),
  buildSpec('16.2" Liquid Retina XDR 120Hz', 'Apple Retina'),
  buildSpec('17.3" FHD 1920x1080 IPS', '16" – 17.3"'),
  buildSpec('17.3" FHD 1920x1080 IPS 144Hz', '16" – 17.3"'),
  buildSpec('17.3" QHD 2560x1440 IPS 165Hz', '16" – 17.3"'),
];

export const WINDOWS_PRESETS = [
  buildSpec('Windows 11 Pro Original', 'Windows 11', ['w11 pro', 'win 11 pro']),
  buildSpec('Windows 11 Home Original', 'Windows 11', ['w11 home', 'win 11 home']),
  buildSpec('Windows 10 Pro Original', 'Windows 10', ['w10 pro', 'win 10 pro']),
  buildSpec('Windows 10 Home Original', 'Windows 10', ['w10 home', 'win 10 home']),
  buildSpec('macOS Sequoia', 'Apple macOS'),
  buildSpec('macOS Sonoma', 'Apple macOS'),
  buildSpec('macOS Ventura', 'Apple macOS'),
  buildSpec('ChromeOS', 'Otros'),
  buildSpec('Ubuntu Linux', 'Otros'),
  buildSpec('Sin Sistema Operativo', 'Otros'),
];

export const MARCA_PRESETS = [
  buildSpec('Dell', 'Populares'),
  buildSpec('Lenovo', 'Populares'),
  buildSpec('HP', 'Populares'),
  buildSpec('Asus', 'Populares'),
  buildSpec('Acer', 'Populares'),
  buildSpec('Apple', 'Populares'),
  buildSpec('Microsoft', 'Populares'),
  buildSpec('MSI', 'Gaming & Otros'),
  buildSpec('Samsung', 'Gaming & Otros'),
  buildSpec('LG', 'Gaming & Otros'),
  buildSpec('Gigabyte', 'Gaming & Otros'),
  buildSpec('Razer', 'Gaming & Otros'),
  buildSpec('Alienware', 'Gaming & Otros'),
  buildSpec('Huawei', 'Gaming & Otros'),
  buildSpec('Dynabook / Toshiba', 'Gaming & Otros'),
  buildSpec('Framework', 'Gaming & Otros'),
  buildSpec('Panasonic', 'Gaming & Otros'),
];

export const BASE_SPECS_CATALOG = {
  cpu: CPU_PRESETS,
  ram: RAM_PRESETS,
  almacenamiento: ALMACENAMIENTO_PRESETS,
  gpu: GPU_PRESETS,
  pantalla: PANTALLA_PRESETS,
  windows: WINDOWS_PRESETS,
  marca: MARCA_PRESETS,
};

/**
 * Chips rápidos de complemento para completar detalles al inspeccionar en taller.
 * Cada grupo `slot` es mutuamente excluyente (reemplaza el chip anterior del mismo grupo).
 */
export const RAM_QUICK_CHIPS = [
  { label: '2400 MHz', slot: 'speed' },
  { label: '2666 MHz', slot: 'speed' },
  { label: '3200 MHz', slot: 'speed' },
  { label: '4800 MHz', slot: 'speed' },
  { label: '5200 MHz', slot: 'speed' },
  { label: '5600 MHz', slot: 'speed' },
  { label: '6400 MHz', slot: 'speed' },
  { label: '1/2 slot expandible', slot: 'layout' },
  { label: '2/2 slots Dual Channel', slot: 'layout' },
  { label: 'Single Channel', slot: 'layout' },
  { label: 'Soldada', slot: 'layout' },
  { label: 'Soldada + 1 slot libre', slot: 'layout' },
];

export const STORAGE_QUICK_CHIPS = [
  { label: 'NVMe Gen4', slot: 'interface' },
  { label: 'Nuevo', slot: 'condition' },
  { label: '2do slot M.2 libre', slot: 'expand' },
  { label: 'Expandible', slot: 'expand' },
  { label: 'Samsung', slot: 'brand' },
  { label: 'WD', slot: 'brand' },
  { label: 'Crucial', slot: 'brand' },
  { label: 'Kingston', slot: 'brand' },
  { label: 'SK Hynix', slot: 'brand' },
  { label: 'Intel', slot: 'brand' },
];

/**
 * Normaliza un texto para búsqueda insensible a acentos, mayúsculas y puntuación.
 */
export function normalizarTextoBusqueda(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-_/.,:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normaliza la clave única para detectar duplicados en catálogo personalizado.
 */
export function normalizarSpecKey(label) {
  return normalizarTextoBusqueda(label);
}

/**
 * Filtra y ordena opciones de especificación soportando búsqueda multi-token
 * en cualquier orden (ej: "i7 1265", "1265u", "ryzen 7730", "16 ddr4 3200").
 */
export function filtrarOpcionesSpec(opciones = [], query = '', limit = 30) {
  const normQuery = normalizarTextoBusqueda(query);
  if (!normQuery) {
    return opciones.slice(0, limit);
  }

  const tokens = normQuery.split(' ').filter(Boolean);
  // También versión compacta sin espacios para buscar "i71265" o "16gb"
  const compactQuery = normQuery.replace(/\s+/g, '');

  const scored = [];
  for (let i = 0; i < opciones.length; i++) {
    const opt = opciones[i];
    const label = typeof opt === 'string' ? opt : opt.label;
    const aliases = Array.isArray(opt?.aliases) ? opt.aliases.join(' ') : '';
    const group = typeof opt === 'object' && opt?.group ? opt.group : '';

    const normLabel = normalizarTextoBusqueda(label);
    const haystack = normalizarTextoBusqueda(`${label} ${aliases} ${group}`);
    const compactLabel = normLabel.replace(/\s+/g, '');

    const allTokensMatch = tokens.every((t) => {
      if (haystack.includes(t)) return true;
      // Permitir coincidir tokens sin espacio como "16gb" -> "16 gb" o "i7-1265"
      const compactHay = haystack.replace(/\s+/g, '');
      return t.length >= 2 && compactHay.includes(t);
    });

    if (!allTokensMatch) continue;

    let score = 0;
    if (normLabel === normQuery) score += 1000;
    else if (normLabel.startsWith(normQuery)) score += 300;
    else if (normLabel.includes(normQuery)) score += 200;
    else if (compactLabel.includes(compactQuery)) score += 150;

    // Bonus si cada token aparece directamente en el label (no solo en el grupo)
    const labelTokenHits = tokens.filter((t) => normLabel.includes(t)).length;
    score += labelTokenHits * 25;

    // Bonus si el último token numérico no continúa con más dígitos (ej. "1265" prefiere "1265U" sobre "12650H")
    const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const lastToken = tokens[tokens.length - 1];
    if (lastToken && /\d$/.test(lastToken)) {
      const exactNumRe = new RegExp(`(?:^|\\s)${escapeRe(lastToken)}(?!\\d)`);
      if (exactNumRe.test(normLabel)) score += 60;
    }

    // Bonus ligero por presets guardados por el equipo
    if (opt?.custom) score += 10;

    // Desempate estable por orden original
    scored.push({ opt, score, index: i });
  }

  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.index - b.index));
  return scored.slice(0, limit).map((s) => s.opt);
}

/**
 * Aplica o quita un chip rápido sobre el valor actual del campo (RAM / Almacenamiento).
 * - Si el chip ya está presente en el texto, lo quita (toggle).
 * - Si pertenece a un `slot` (ej. velocidad MHz o layout), reemplaza cualquier otro chip del mismo slot.
 * - Si es "NVMe Gen4" sobre un texto que contiene "NVMe", reemplaza "NVMe" para no duplicarlo.
 */
export function aplicarChipSpec(currentValue = '', chip, allChips = []) {
  const chipLabel = typeof chip === 'string' ? chip : chip.label;
  const chipSlot = typeof chip === 'object' ? chip.slot : null;
  let result = String(currentValue || '').trim();

  const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const limpiarEspacios = (s) => s.replace(/\s+/g, ' ').trim();

  // Toggle off si ya existe exactamente este chip en el texto
  const exactRe = new RegExp(`(?:^|\\s)${escapeRegex(chipLabel)}(?=\\s|$)`, 'i');
  if (exactRe.test(result)) {
    return limpiarEspacios(result.replace(exactRe, ' '));
  }

  // Reemplazar en el mismo lugar otro chip del mismo slot si existe
  if (chipSlot) {
    const siblings = allChips.filter((c) => c.slot === chipSlot && c.label !== chipLabel);
    for (const sib of siblings) {
      const sibRe = new RegExp(`(^|\\s)${escapeRegex(sib.label)}(?=\\s|$)`, 'i');
      if (sibRe.test(result)) {
        return limpiarEspacios(result.replace(sibRe, `$1${chipLabel}`));
      }
    }
    // Si es un chip de velocidad en MHz, reemplazar cualquier otra velocidad suelta tipo "2933 MHz"
    if (chipSlot === 'speed') {
      const anyMhzRe = /\b\d{3,4}\s*mhz\b/i;
      if (anyMhzRe.test(result)) {
        return limpiarEspacios(result.replace(anyMhzRe, chipLabel));
      }
    }
  }

  // Caso especial: "NVMe Gen4" sobre un string que ya dice "NVMe"
  if (chipLabel.toLowerCase() === 'nvme gen4' && /\bnvme\b/i.test(result)) {
    return limpiarEspacios(result.replace(/\bnvme\b/i, chipLabel));
  }

  return limpiarEspacios(result ? `${result} ${chipLabel}` : chipLabel);
}

/**
 * Indica si un chip está activo dentro del texto actual del campo.
 */
export function isChipActive(currentValue = '', chipLabel = '') {
  if (!currentValue || !chipLabel) return false;
  const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|\\s)${escapeRegex(chipLabel)}(?=\\s|$)`, 'i');
  return re.test(String(currentValue));
}
