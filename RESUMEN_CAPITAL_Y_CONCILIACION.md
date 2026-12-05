# Smartbits — Plan Maestro de Capital de Socios y Conciliación Contable (v3)

**Preparado para:** Ysmael y Víctor  
**Última actualización:** 05-dic-2026  
**Estado:** Plan revisado y blindado tras auditoría completa del código (Finanzas, Layout, Inventario y Logística). **No se ha modificado código ni base de datos todavía.** Listo para aprobación e implementación.

---

## 1. Resumen ejecutivo

El panel de Finanzas mostraba una diferencia entre el **“Capital Total (Negocio)”** (Activos reales) y la **suma del Capital Neto de Ysmael y Víctor** (Patrimonio asignado):

| Concepto | Foto 04-nov-2026 | Estado actual (05-dic-2026) |
|---|---:|---:|
| Activos del negocio (Caja disponible + Inventario activo) | \$24,307.33 | **\$24,130.10** |
| Suma del capital neto de Ysmael y Víctor | \$16,569.74 | **\$16,340.74** |
| **Diferencia sin asignar** | **\$7,737.59** | **\$7,789.36** |

* **97.5% (\$7,590.89)** nació el **30 de agosto de 2026** al ejecutar el corte contable sin validar que Activos = Capital inicial de socios.
* **2.5% (\$198.47)** se acumuló después del corte por movimientos que alteran caja o inventario sin pasar por la fórmula de capital de los socios (subió +\$51.77 desde el 04-nov, lo que confirma que las fugas siguen activas).

**Objetivo de esta v3 del plan:**
1. Asignar la diferencia acumulada **50/50** mediante un asiento de apertura calculado **en vivo al momento de ejecutar** (sin tocar caja ni inventario).
2. Cerrar **todas** las fugas detectadas en el código —incluyendo Finanzas, auto-sincronización de tasas en `AdminLayout.jsx`, `useCuentasCaja.js`, inventario (`Dashboard`, `ComponentsDashboard`, `GastosAdicionalesModal`) y logística (`TrackingModal`)— para que la ecuación **Activos = Capital Ysmael + Capital Víctor** cierre en **\$0.00** permanentemente.
3. Implementar el **cierre mensual automático e inmutable** (disparado al abrir el panel a partir del día 1 de cada mes).

---

## 2. Diagnóstico: por qué existía y crecía la diferencia

### 2.1 Las tarjetas medían cosas distintas
* **Capital Total (Negocio):** suma **Activos reales** (`totalCajaGlobal + totalInventarioActivo`).
* **Capital Neto Actual (Ysmael / Víctor):** suma **Patrimonio** (`capital_inicial + aportes + 50% utilidad − retiros`).

### 2.2 Causa raíz en el corte del 30-ago-2026 (\$7,590.89)
* **Activos iniciales registrados:** \$21,996.89 (Caja \$16,738.22 + Inventario \$5,258.68).
* **Capitales iniciales registrados:** \$14,406.00 (Ysmael \$4,282.00 + Víctor \$10,124.00).
* **Capital no asignado desde el día 1:** **\$7,590.89** (el formulario en `ConfiguracionCorte.jsx` no validaba que ambos bloques cuadraran).

### 2.3 Fugas activas post-corte (\$198.47 al 05-dic) detectadas en el código
1. **Revaluación de bolívares por cambio de tasa Bs/USD:** al actualizar la tasa global —incluyendo el `autoSyncTasas()` automático en `AdminLayout.jsx` al abrir el panel y los helpers de `useCuentasCaja.js`—, el valor en USD de las cuentas en Bs cambia inmediatamente en `totalCajaGlobal`, pero el patrimonio de los socios no se ajustaba.
2. **Spread cambiario en movimientos en Bs:** cualquier ingreso, gasto, retiro, compra, flete o eliminación de movimiento en Bs registrado con `tasaUsada ≠ tasaGlobal` (o revertido luego con otra tasa) altera caja a la tasa global pero impacta patrimonio/inventario a la tasa histórica.
3. **Reembolsos (`reembolsos` en `Movimientos.jsx`):** suman dinero a `caja/saldos` (suben Activos), pero `PanelPrincipal.jsx` y `ReportesCierre.jsx` nunca leían esa colección para el patrimonio.
4. **Dos modales de ajuste manual de cuenta:** tanto `ResumenCaja.jsx` (`confirmarAjuste`) como `PanelPrincipal.jsx` (`handleGestionAjuste`) modificaban `caja/saldos` sin imputar la diferencia 50/50 a los socios.
5. **Cuentas dinámicas en `PanelPrincipal.jsx` y `useCuentasCaja.js`:** permitía crear cuentas con `saldoInicial > 0` sin contrapartida en patrimonio, y eliminar cuentas dinámicas con saldo distinto de \$0.
6. **Venta Rápida con costo (`handleGuardarVenta` en `PanelPrincipal.jsx`):** si se ingresaba `costo > 0`, sumaba el monto total a caja pero solo `monto − costo` al patrimonio sin descontar el costo de ninguna cuenta ni del inventario.
7. **Costo al vender ≠ Costo en inventario:** `PanelPrincipal.jsx` valora inventario con `getCostoTotal(item)`, pero `DeliveryNote.jsx` usaba `laptop.costo_total || 0` y `ComponentDeliveryNote.jsx` usaba `(costo_compra || precio_ebay) * unidades` ignorando comisiones y gastos extra.
8. **Fugas de inventario y logística fuera de Finanzas:**
   * `GastosAdicionalesModal.jsx`: la opción *"Stock / Ya en caja"* (`yaRegistradoEnCaja = true`) incrementa `costo_total` del equipo (suben Activos) sin descontar caja ni registrar contrapartida en patrimonio.
   * `TrackingModal.jsx`: `registrarFlete` descuenta el 100% de `caja/saldos`, pero solo lo reparte a ítems `tipo === 'laptop'`. Si el paquete trae solo componentes/accesorios o equipos ya vendidos (`No disponible`), el dinero sale de caja y desaparece sin entrar a inventario ni a `gastos_operativos` (y además puede perder centavos al dividir con `Math.round`).
   * `Dashboard.jsx` y `ComponentsDashboard.jsx`: eliminar un equipo activo con `deleteDoc` (o cambiar su `disponibilidad` manualmente fuera de Nota de Entrega) altera `totalInventarioActivo` sin contrapartida.
9. **Ventas sin cuenta y rollback con coma:** `ventas_no_asignadas` (\$6,085) y el campo fantasma `"efectivo, binance"` (−\$470) ensuciaban `caja/saldos`.
10. **Cierres mensuales paralelos:** `ReportesCierre.jsx` usaba otra fórmula de utilidad (`ingresos − ventas.costo_total`), un acumulado `capital_acum_*` que arrancaba en \$0 ignorando el corte inicial, y cortes de fecha `<= 23:59:59` (dejando un hueco de 999 ms respecto al mes siguiente).

---

## 3. Reglas contables blindadas (Decisiones aprobadas)

| # | Regla | Comportamiento exacto |
|---|---|---|
| 1 | **Reparto del capital no asignado** | **50/50** entre Ysmael y Víctor. Se calcula **en vivo** al ejecutar la migración (hoy: \$7,789.36 → **+\$3,894.68** cada uno) para aterrizar en **\$0.00** exacto. |
| 2 | **Revaluación automática de Bs y spread cambiario** | **Todo** cambio de tasa global (`AdminLayout.jsx`, `useCuentasCaja.js`, `TasasCambioModal.jsx`, `PanelPrincipal.jsx`, `ResumenCaja.jsx`) pasa por una **única función transaccional (`runTransaction`)** en `capitalSocios.js` que calcula `saldoBsTotal × (1/tasaNueva − 1/tasaAnterior)` y evita dobles registros entre pestañas abiertas. Además, en **todo** movimiento en Bs donde `tasaUsada ≠ tasaGlobal` (ventas, gastos, retiros, aportes, reembolsos, compras, fletes/extras y reversiones al eliminar) se registra el diferencial 50/50 respetando el signo: **entradas** `montoBs × (1/tasaGlobal − 1/tasaUsada)` y **salidas** `montoBs × (1/tasaUsada − 1/tasaGlobal)`. |
| 3 | **Reembolsos (`reembolsos`)** | Todo reembolso entra como **ingreso extra 50/50** al capital de los socios. *(Ejemplo: laptop comprada en \$200 → reembolso de \$80 a PayPal suma +\$40 a cada socio; si luego la batería cuesta \$75 como gasto operativo o gasto extra, el neto queda exactamente cuadrado en Activos y Patrimonio).* |
| 4 | **Venta Rápida con costo** | Si `costo > 0`, el formulario exige elegir: **(a)** la cuenta de caja de donde sale ese costo (se descuenta de caja automáticamente), o **(b)** marcar que el costo ya fue registrado previamente como gasto/compra (en ese caso suma 100% del cobro al capital sin doble descuento). |
| 5 | **Cuentas dinámicas** | Toda cuenta nueva nace obligatoriamente en **\$0.00** (tanto en `PanelPrincipal.jsx`, `ResumenCaja.jsx` como en `useCuentasCaja.js`; si ya tiene fondos, se ingresan luego por Transferencia, Aporte o Ajuste 50/50). Se **bloquea la eliminación** de cualquier cuenta cuyo saldo sea distinto de \$0.00. |
| 6 | **Ajustes manuales de cuenta** | Unificados en `PanelPrincipal.jsx` y `ResumenCaja.jsx`: el usuario escribe el saldo real del banco, el sistema convierte la diferencia a USD y la reparte **50/50** entre los socios, dejando registro auditado. Nota visible: *"Si conoces el motivo, regístralo en Movimientos."* |
| 7 | **Integridad de inventario y logística** | • `DeliveryNote.jsx` y `ComponentDeliveryNote.jsx` calculan el costo con `getCostoTotal(item)` (sin volver a multiplicar por `unidades`), coincidiendo exactamente con `totalInventarioActivo`.<br>• `GastosAdicionalesModal.jsx`: si se marca *"Stock / Ya en caja"* (`yaRegistradoEnCaja`), el incremento en el costo del equipo registra su contrapartida de capitalización 50/50 (o se descuenta de una cuenta real) para no inflar Activos sin respaldo.<br>• `TrackingModal.jsx`: los fletes se reparten entre laptops y componentes **activos** (`Disponible`/`Coming soon`) ajustando centavos de redondeo en el último ítem; si no hay ítems activos en el paquete, el flete se registra automáticamente como `gasto_operativo` (50/50).<br>• `Dashboard.jsx` y `ComponentsDashboard.jsx`: se bloquea el borrado directo (`deleteDoc`) de equipos activos con `costo_total > 0` (exigiendo dar de baja con contrapartida contable o revertir la compra) y se advierte al cambiar `disponibilidad` manualmente fuera de Nota de Entrega. |
| 8 | **Ventas siempre a una cuenta** | Ninguna venta puede guardarse sin cuenta destino. Se eliminan `ventas_no_asignadas` y `"efectivo, binance"` de `caja/saldos` sin alterar los saldos reales de ninguna cuenta. |
| 9 | **Cierre mensual automático e inmutable** | Como el sistema es frontend + Firestore (sin cron backend), al abrir el panel a partir del día 1 (`AdminLayout.jsx` / `FinanzasDashboard.jsx`), si falta el cierre del mes anterior se genera automáticamente con ID fijo `YYYY-MM` (`setDoc`/transacción, idempotente y seguro ante múltiples pestañas), usando rangos semiabiertos `[inicioMes, inicioMesSiguiente)`. **Los meses cerrados quedan bloqueados** contra creación retroactiva, edición o borrado; cualquier corrección posterior se registra como movimiento en el mes abierto en curso. |
| 10 | **Gastos postventa / garantía** | Se registran como gasto operativo del mes (50/50) vinculados al equipo vendido, mostrando el **margen real del equipo** en Inteligencia de Ventas sin contar el gasto dos veces. |
| 11 | **Semáforo "Diferencia por conciliar"** | Muestra `Activos − (Capital Ysmael + Capital Víctor)`. Con todas las reglas anteriores activas, siempre debe marcar **\$0.00**; si algún día se desvía, avisa de inmediato. |
| 12 | **Garantía sobre Activos** | **Nunca** se alteran los saldos reales de las cuentas bancarias/efectivo ni el inventario. El ajuste de apertura actúa únicamente sobre el patrimonio. |

---

## 4. Fórmula matemática unificada

A partir de la implementación, tanto `PanelPrincipal.jsx` como `ReportesCierre.jsx` compartirán un único motor (`src/utils/capitalSocios.js`):

$$\text{Resultado Común del Período} = \text{Ganancia Ventas} + \text{Reembolsos} - \text{Gastos Op.} + \text{Diferenciales Cambiarios} + \text{Revaluación Bs} + \text{Ajustes Manuales USD}$$

$$\text{Capital Socio} = \text{Capital Cerrado (mes anterior)} + \text{Aportes del Socio} - \text{Retiros del Socio} + \frac{\text{Resultado Común del Período}}{2}$$

**Invariante garantizado:**
$$\text{Caja USD} + \frac{\text{Caja Bs}}{\text{Tasa Activa}} + \text{Inventario Activo} = \text{Capital Ysmael} + \text{Capital Víctor}$$

---

## 5. Proyección de cómo quedaría (con números al 05-dic-2026)

| Concepto | Antes del ajuste | Ajuste 50/50 | Después |
|---|---:|---:|---:|
| **Activos (Caja + Inventario)** | **\$24,130.10** | \$0.00 *(intacto)* | **\$24,130.10** |
| Capital no asignado del corte (30-ago) | \$7,590.89 | +\$3,795.445 c/u | \$0.00 |
| Residual post-corte (30-ago a hoy) | \$198.47 | +\$99.235 c/u | \$0.00 |
| **Total ajuste por socio** | — | **+\$3,894.68 c/u** | — |
| **Suma Capital Ysmael + Víctor** | **\$16,340.74** | **+\$7,789.36** | **\$24,130.10** |
| **Diferencia por conciliar** | **\$7,789.36** | — | **\$0.00** |

> **Nota sobre la base histórica:** Los **\$7,590.89** se imputan como corrección de la apertura del 30-ago-2026, y el residual acumulado hasta el día de la ejecución se registra como asiento de conciliación inicial del período vigente, manteniendo el historial limpio y fiel a cada fecha.

---

## 6. Fases de implementación

### Fase 1 — Motor compartido y blindaje de fugas (código, sin tocar datos aún)
1. Crear `smartbits_catalog/smartbits-admin/src/utils/capitalSocios.js` con la fórmula unificada de capital, helper transaccional único para cambio de tasa + revaluación de Bs, helper de spread cambiario con signo según entrada/salida, conciliación y validación de período cerrado (rangos semiabiertos `[inicioMes, inicioMesSiguiente)`).
2. **Revaluación automática de Bs centralizada:** enrutar **todo** guardado/sincronización de tasa (`AdminLayout.jsx`, `useCuentasCaja.js`, `TasasCambioModal.jsx`, `PanelPrincipal.jsx`, `ResumenCaja.jsx`) a la transacción única de `capitalSocios.js`, y registrar spread cambiario (con signo correcto) en todas las operaciones y reversiones en Bs con `tasaUsada ≠ tasaGlobal`.
3. **Reembolsos 50/50:** incluir `collection(db, 'reembolsos')` en el cálculo de capital en `PanelPrincipal.jsx` y `ReportesCierre.jsx`.
4. **Venta Rápida con costo:** actualizar `handleGuardarVenta` en `PanelPrincipal.jsx` para exigir cuenta de salida del costo (con descuento en caja) o confirmación de gasto ya registrado.
5. **Cuentas dinámicas:** fijar saldo inicial en \$0 al crear cuenta y bloquear borrado si `saldo !== 0` en `useCuentasCaja.js`, `PanelPrincipal.jsx` y `ResumenCaja.jsx`.
6. **Ajuste manual unificado:** actualizar tanto `handleGestionAjuste` (`PanelPrincipal.jsx`) como `confirmarAjuste` (`ResumenCaja.jsx`) para guardar `diferencia_usd`, `moneda`, `tasa_cambio` y sumarlo 50/50 al patrimonio.
7. **Costos, cuentas e integridad de inventario/logística:**
   * Unificar `DeliveryNote.jsx` y `ComponentDeliveryNote.jsx` con `getCostoTotal(item)`, exigir cuenta destino obligatoria (también en `VentasNotas.jsx`), registrar spread en pagos en Bs y corregir el rollback por cuenta en `Movimientos.jsx`.
   * Blindar `GastosAdicionalesModal.jsx` (contrapartida para `yaRegistradoEnCaja` + spread en Bs al crear/eliminar), `TrackingModal.jsx` (reparto de flete a laptops y componentes activos con redondeo exacto, o a `gastos_operativos` si no hay ítems activos) y `Dashboard.jsx` / `ComponentsDashboard.jsx` (bloquear borrado directo de ítems activos con costo > 0).

### Fase 2 — Cierre mensual automático e inmutable + Interfaz
8. Auto-cierre mensual al abrir el panel a partir del día 1 (`AdminLayout.jsx` / `FinanzasDashboard.jsx` + `ReportesCierre.jsx`) usando ID fijo `YYYY-MM` (`setDoc`/transacción) y rangos `[inicioMes, inicioMesSiguiente)`, eliminando `capital_acum_*` de `finanzas/config`.
9. **Bloqueo de meses cerrados:** impedir crear (con fecha retroactiva), editar o borrar movimientos cuya fecha pertenezca a un período ya cerrado en `Movimientos.jsx` y `VentasNotas.jsx` (mostrando aviso claro de registrar el ajuste en el mes en curso).
10. Actualizar tarjetas en `PanelPrincipal.jsx`:
    * Tarjeta superior: **Activos del negocio**, **Capital total socios** y semáforo **Diferencia por conciliar (\$0.00)**.
    * Tarjetas por socio: **Capital cerrado (mes anterior)** + desglose del mes en curso (ganancia ventas, reembolsos, gastos op., diferenciales, revaluación Bs, ajustes, aportes, retiros) = **Capital actual**.
11. Agregar validación de cuadre (`Activos === Capital Ysmael + Capital Víctor`) en `ConfiguracionCorte.jsx`.
12. Vincular gastos operativos postventa/garantía al equipo y mostrar **Margen real** en `InteligenciaVentas.jsx`.

### Fase 3 — Migración controlada de datos (con aprobación previa)
13. Ejecutar el **asiento de apertura dinámico** en vivo (calculando la diferencia exacta en ese instante, repartiéndola 50/50 y manejando cualquier centavo impar para dejar la diferencia en **\$0.00**).
14. Limpiar los dos campos basura de `caja/saldos` (`ventas_no_asignadas` y `"efectivo, binance"`) sin tocar ningún saldo real.
15. Generar/recalcular los cierres históricos (septiembre, octubre, noviembre) con la fórmula unificada y verificar en pantalla que **Diferencia por conciliar = \$0.00**.

---

## 7. Archivos del sistema a modificar

| Archivo | Cambios |
|---|---|
| `smartbits_catalog/smartbits-admin/src/utils/capitalSocios.js` *(nuevo)* | Motor único de capital, transacción centralizada de cambio de tasa + revaluación de Bs, helper de spread cambiario (entrada/salida), conciliación y helper de mes cerrado |
| `smartbits_catalog/smartbits-admin/src/components/layout/AdminLayout.jsx` | Enrutar `autoSyncTasas()` a la transacción única de revaluación y disparar verificación de auto-cierre mensual a partir del día 1 |
| `smartbits_catalog/smartbits-admin/src/utils/useCuentasCaja.js` | Enrutar todos los cambios de tasa a la transacción única de revaluación; forzar saldo inicial \$0 al crear cuentas y bloquear borrado con saldo ≠ \$0 |
| `smartbits_catalog/smartbits-admin/src/components/TasasCambioModal.jsx` | Usar el flujo transaccional de `useCuentasCaja.js` / `capitalSocios.js` al cambiar o sincronizar tasas |
| `smartbits_catalog/smartbits-admin/src/pages/admin/finanzas/PanelPrincipal.jsx` | Fórmula unificada con reembolsos/revaluación/ajustes, tarjetas con capital cerrado/actual + semáforo \$0.00, Venta Rápida con costo, spread en Bs en modales rápidos, cuentas nuevas en \$0, bloqueo de borrado con saldo, `handleGestionAjuste` 50/50 |
| `smartbits_catalog/smartbits-admin/src/pages/admin/finanzas/ResumenCaja.jsx` | Ajuste manual unificado 50/50 en USD y uso de transacción única al cambiar tasa |
| `smartbits_catalog/smartbits-admin/src/pages/admin/finanzas/Movimientos.jsx` | Bloqueo de creación retroactiva/edición/borrado en meses cerrados, rollback por cuenta, spread cambiario en Bs (crear y eliminar) |
| `smartbits_catalog/smartbits-admin/src/pages/admin/finanzas/ReportesCierre.jsx` | Cierre mensual con ID `YYYY-MM` y rangos semiabiertos `[inicio, inicioSiguiente)`, fórmula unificada, eliminación de `capital_acum_*` |
| `smartbits_catalog/smartbits-admin/src/pages/admin/finanzas/ConfiguracionCorte.jsx` | Validación obligatoria Activos = Capital socios + herramienta de asiento de apertura |
| `smartbits_catalog/smartbits-admin/src/pages/admin/finanzas/VentasNotas.jsx` | Cuenta obligatoria al editar pagos y respeto a meses cerrados |
| `smartbits_catalog/smartbits-admin/src/pages/admin/finanzas/InteligenciaVentas.jsx` | Gasto postventa/garantía vinculado y columna de margen real por equipo |
| `smartbits_catalog/smartbits-admin/src/pages/admin/DeliveryNote.jsx` | Cuenta obligatoria + costo calculado con `getCostoTotal()` + spread cambiario en pagos en Bs |
| `smartbits_catalog/smartbits-admin/src/pages/admin/ComponentDeliveryNote.jsx` | Cuenta obligatoria + costo calculado con `getCostoTotal()` + spread cambiario en pagos en Bs |
| `smartbits_catalog/smartbits-admin/src/components/GastosAdicionalesModal.jsx` | Contrapartida contable para gastos marcados como *"Stock / Ya en caja"* y spread cambiario en Bs al crear/eliminar |
| `smartbits_catalog/smartbits-admin/src/pages/admin/trackings/TrackingModal.jsx` | Distribución de flete a laptops y componentes activos (con redondeo exacto) o a `gastos_operativos` si no hay ítems activos + spread en Bs |
| `smartbits_catalog/smartbits-admin/src/pages/admin/Dashboard.jsx` | Bloquear borrado directo de laptops activas con costo > 0 (exigir baja/ajuste contable o reversión) |
| `smartbits_catalog/smartbits-admin/src/pages/admin/ComponentsDashboard.jsx` | Bloquear borrado directo de componentes activos con costo > 0 (exigir baja/ajuste contable o reversión) |

---

**Ningún cambio de código ni base de datos se ha ejecutado todavía.** Una vez revisen este documento y den luz verde, procedemos con la Fase 1 y Fase 2 en código y luego la Fase 3 en datos.
