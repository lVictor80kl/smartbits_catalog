const fmtUsd = (n) => `$${(Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const escapeHtml = (str) => String(str ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const SEV_STYLES = {
  success: { bg: '#ecfdf5', border: '#10b981', badge: '#047857', label: 'Óptimo' },
  warning: { bg: '#fffbeb', border: '#f59e0b', badge: '#b45309', label: 'Atención' },
  danger: { bg: '#fef2f2', border: '#ef4444', badge: '#b91c1c', label: 'Acción Urgente' },
  info: { bg: '#eff6ff', border: '#3b82f6', badge: '#1d4ed8', label: 'Diagnóstico' },
};

const CAT_LABELS = {
  compras: '1. Decisiones de Compra en eBay',
  stock: '2. Decisiones de Stock y Pricing',
  contable: '3. Decisiones Contables y de Crecimiento',
  comercial: '4. Decisiones Comerciales y de Caja',
};

/**
 * Abre una ventana optimizada de impresión/PDF con el reporte ejecutivo de Inteligencia de Ventas.
 */
export function exportarInteligenciaPdf({ data, filtrosLabel = '' }) {
  if (!data) return;

  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  const fileName = `Inteligencia_Ventas_SmartBits_${dd}-${mm}-${yyyy}`;

  const { kpis, contable, catalogo, inventario, comercial, tarjetasInteligencia } = data;

  const bloquesTarjetas = ['compras', 'stock', 'contable', 'comercial'].map((cat) => {
    const items = tarjetasInteligencia.filter((t) => t.categoria === cat);
    if (items.length === 0) return '';
    return `
      <div class="block-title">${CAT_LABELS[cat]}</div>
      <div class="cards-grid">
        ${items.map((t) => {
          const st = SEV_STYLES[t.severidad] || SEV_STYLES.info;
          return `
            <div class="insight-card" style="background:${st.bg}; border-left: 4px solid ${st.border};">
              <div class="insight-head">
                <span class="insight-title">${escapeHtml(t.titulo)}</span>
                <span class="insight-badge" style="color:${st.badge};">${st.label}</span>
              </div>
              <div class="insight-metric">${escapeHtml(t.metricaPrincipal)}</div>
              <div class="insight-sub">${escapeHtml(t.metricaSecundaria)}</div>
              <p class="insight-text">${escapeHtml(t.resumen)}</p>
              <p class="insight-rec"><strong>Recomendación:</strong> ${escapeHtml(t.recomendacion)}</p>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }).join('');

  const filasMensual = contable.serieMensual.map((m) => `
    <tr>
      <td><strong>${escapeHtml(m.label)}</strong></td>
      <td class="num">${m.unidadesVendidas}</td>
      <td class="num">${fmtUsd(m.ingresos)}</td>
      <td class="num">${fmtUsd(m.gananciaBruta)}</td>
      <td class="num">${fmtUsd(m.gastosOp)}</td>
      <td class="num" style="font-weight:700; color:${m.utilidadNeta >= 0 ? '#047857' : '#b91c1c'};">${fmtUsd(m.utilidadNeta)}</td>
      <td class="num">${fmtUsd(m.comprasUsd)} (${m.unidadesCompradas})</td>
    </tr>
  `).join('');

  const filasGastosCat = (contable.gastosPorCategoria || []).map((c) => `
    <tr>
      <td><strong>${escapeHtml(c.label)}</strong></td>
      <td class="num">${c.cantidad}</td>
      <td class="num" style="font-weight:700; color:#c2410c;">${fmtUsd(c.totalUsd)}</td>
      <td class="num">${c.pctDelTotal}%</td>
      <td class="num">${c.pctDeIngresos}%</td>
    </tr>
  `).join('');

  const filasMarcas = catalogo.porMarca.slice(0, 8).map((m) => `
    <tr>
      <td><strong>${escapeHtml(m.name)}</strong></td>
      <td class="num">${m.unidades}</td>
      <td class="num">${fmtUsd(m.ingresos)}</td>
      <td class="num" style="color:#047857; font-weight:700;">${fmtUsd(m.ganancia)}</td>
      <td class="num">${m.roiPct.toFixed(1)}%</td>
      <td class="num">${m.diasProm !== null ? `${m.diasProm} d` : '—'}</td>
      <td class="num">${m.gananciaPorDia !== null ? `$${m.gananciaPorDia.toFixed(2)}/d` : '—'}</td>
    </tr>
  `).join('');

  const filasEstancadas = inventario.equiposEstancados.slice(0, 12).map((e) => `
    <tr>
      <td><strong>${escapeHtml(e.nombre)}</strong><div style="font-size:10px;color:#64748b;">${escapeHtml(e.marca)}</div></td>
      <td class="num" style="font-weight:700; color:${e.nivel === 'critica' ? '#b91c1c' : e.nivel === 'estancada' ? '#c2410c' : '#b45309'};">${e.dias} días</td>
      <td class="num">${fmtUsd(e.pisoCosto)}</td>
      <td class="num">${fmtUsd(e.precioActual)}</td>
      <td class="num" style="font-weight:700; color:#047857;">${fmtUsd(e.precioSugeridoLiquidacion)}</td>
    </tr>
  `).join('');

  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Por favor permite las ventanas emergentes para generar el reporte PDF.');
    return;
  }

  printWindow.document.write(`<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(fileName)}</title>
  <style>
    @page { size: letter; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px;
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      color: #0f172a;
      background: #ffffff;
      font-size: 12px;
      line-height: 1.4;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 12px;
      margin-bottom: 16px;
    }
    .header h1 { margin: 0; font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }
    .header p { margin: 4px 0 0; color: #475569; font-size: 11px; }
    .meta { text-align: right; font-size: 11px; color: #475569; }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
      margin-bottom: 18px;
    }
    .kpi {
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 10px 12px;
      background: #f8fafc;
    }
    .kpi-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; color: #64748b; font-weight: 700; }
    .kpi-val { font-size: 16px; font-weight: 800; margin-top: 2px; color: #0f172a; }
    .kpi-sub { font-size: 10px; color: #64748b; margin-top: 2px; }
    .section { margin-top: 18px; page-break-inside: avoid; }
    .section h2 {
      font-size: 14px;
      font-weight: 800;
      border-bottom: 1px solid #cbd5e1;
      padding-bottom: 4px;
      margin: 0 0 10px;
      color: #0f172a;
    }
    .block-title {
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #334155;
      margin: 12px 0 6px;
    }
    .cards-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 8px;
    }
    .insight-card {
      padding: 9px 11px;
      border-radius: 6px;
      border: 1px solid #e2e8f0;
      page-break-inside: avoid;
    }
    .insight-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
    .insight-title { font-weight: 700; font-size: 11px; color: #0f172a; }
    .insight-badge { font-size: 9px; font-weight: 800; text-transform: uppercase; }
    .insight-metric { font-size: 15px; font-weight: 800; margin-top: 3px; color: #0f172a; }
    .insight-sub { font-size: 10px; color: #475569; margin-bottom: 4px; }
    .insight-text { margin: 4px 0; font-size: 11px; color: #1e293b; }
    .insight-rec { margin: 4px 0 0; font-size: 10.5px; color: #334155; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 11px; }
    th {
      background: #f1f5f9;
      color: #334155;
      font-weight: 700;
      text-transform: uppercase;
      font-size: 9.5px;
      letter-spacing: 0.03em;
      padding: 6px 8px;
      border-bottom: 1px solid #cbd5e1;
      text-align: left;
    }
    td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .footer {
      margin-top: 22px;
      padding-top: 8px;
      border-top: 1px solid #e2e8f0;
      font-size: 10px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
    }
    @media print {
      body { padding: 0; }
      .no-print { display: none; }
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>SmartBits — Reporte de Inteligencia de Ventas</h1>
      <p>${escapeHtml(filtrosLabel || 'Resumen ejecutivo y analítica financiera')}</p>
    </div>
    <div class="meta">
      <div><strong>Fecha de emisión:</strong> ${dd}/${mm}/${yyyy}</div>
      <div><strong>Crecimiento MoM:</strong> ${contable.crecimientoMoM.ingresosPct > 0 ? '+' : ''}${contable.crecimientoMoM.ingresosPct}%</div>
    </div>
  </div>

  <div class="kpi-grid">
    <div class="kpi">
      <div class="kpi-label">Ingresos Totales</div>
      <div class="kpi-val">${fmtUsd(kpis.ingresos)}</div>
      <div class="kpi-sub">${kpis.unidadesVendidas} ventas · Ticket ${fmtUsd(kpis.ticketPromedio)}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Ganancia Bruta</div>
      <div class="kpi-val" style="color:#047857;">${fmtUsd(kpis.gananciaBruta)}</div>
      <div class="kpi-sub">ROI ${kpis.roiPct}% · Margen ${kpis.margenBrutoPct}%</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Utilidad Neta</div>
      <div class="kpi-val" style="color:${kpis.utilidadNeta >= 0 ? '#047857' : '#b91c1c'};">${fmtUsd(kpis.utilidadNeta)}</div>
      <div class="kpi-sub">Gastos Op: ${fmtUsd(kpis.gastosOperativos)}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Rotación & Capital</div>
      <div class="kpi-val">${kpis.diasPromedioInv} días</div>
      <div class="kpi-sub">$${kpis.gananciaPorDiaPromedio.toFixed(2)}/día · Stock ${fmtUsd(inventario.capitalDisponible)}</div>
    </div>
  </div>

  <div class="section">
    <h2>Centro de Inteligencia — Diagnóstico y Decisiones</h2>
    ${bloquesTarjetas}
  </div>

  ${filasMensual ? `
  <div class="section">
    <h2>Evolución Contable Mensual (Ventas vs Compras)</h2>
    <table>
      <thead>
        <tr>
          <th>Mes</th>
          <th class="num">Unid.</th>
          <th class="num">Ingresos</th>
          <th class="num">Gan. Bruta</th>
          <th class="num">Gastos Op.</th>
          <th class="num">Utilidad Neta</th>
          <th class="num">Compras Inv.</th>
        </tr>
      </thead>
      <tbody>${filasMensual}</tbody>
    </table>
  </div>` : ''}

  ${filasGastosCat ? `
  <div class="section">
    <h2>Desglose de Gastos Operativos por Categoría</h2>
    <table>
      <thead>
        <tr>
          <th>Categoría</th>
          <th class="num">Movimientos</th>
          <th class="num">Total USD</th>
          <th class="num">% del Gasto</th>
          <th class="num">% de Ingresos</th>
        </tr>
      </thead>
      <tbody>${filasGastosCat}</tbody>
    </table>
  </div>` : ''}

  ${filasMarcas ? `
  <div class="section">
    <h2>Rendimiento por Marca (Velocidad de Capital)</h2>
    <table>
      <thead>
        <tr>
          <th>Marca</th>
          <th class="num">Unid.</th>
          <th class="num">Ingresos</th>
          <th class="num">Ganancia</th>
          <th class="num">ROI</th>
          <th class="num">Días Prom.</th>
          <th class="num">Gan./Día</th>
        </tr>
      </thead>
      <tbody>${filasMarcas}</tbody>
    </table>
  </div>` : ''}

  ${filasEstancadas ? `
  <div class="section">
    <h2>Equipos en Atención / Estancados (+${data.umbrales.diasAtencion} días)</h2>
    <table>
      <thead>
        <tr>
          <th>Equipo</th>
          <th class="num">Antigüedad</th>
          <th class="num">Piso Costo</th>
          <th class="num">Precio Actual</th>
          <th class="num">Oferta Sugerida</th>
        </tr>
      </thead>
      <tbody>${filasEstancadas}</tbody>
    </table>
  </div>` : ''}

  <div class="section">
    <h2>Resumen Comercial (Monedas, Descuentos y Clientes)</h2>
    <div class="kpi-grid">
      <div class="kpi">
        <div class="kpi-label">Mix Monedas</div>
        <div class="kpi-val">${comercial.mixMoneda.pctUsd}% USD / ${comercial.mixMoneda.pctBs}% Bs</div>
        <div class="kpi-sub">USD ${fmtUsd(comercial.mixMoneda.usdTotal)} · Bs eq. ${fmtUsd(comercial.mixMoneda.bsEnUsdTotal)}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Descuentos Cedidos</div>
        <div class="kpi-val">${fmtUsd(comercial.descuentos.totalDescuentoUsd)}</div>
        <div class="kpi-sub">${comercial.descuentos.ventasConDescuento} ventas (${comercial.descuentos.descuentoPromedioPct}% prom.)</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Cuentas por Cobrar</div>
        <div class="kpi-val">${fmtUsd(comercial.cuentasPorCobrar.totalPendienteUsd)}</div>
        <div class="kpi-sub">${comercial.cuentasPorCobrar.cantidadVentas} nota(s) con saldo</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Clientes</div>
        <div class="kpi-val">${comercial.clientes.unicos} únicos</div>
        <div class="kpi-sub">${comercial.clientes.recurrentes} recurrentes (${comercial.clientes.pctIngresosRecurrentes}% ing.)</div>
      </div>
    </div>
  </div>

  <div class="footer">
    <span>Generado por SmartBits Admin — Inteligencia de Ventas</span>
    <span>Run-rate cierre de mes: ${fmtUsd(contable.proyecciones.runRateMesActual.ingresosProyectados)}</span>
  </div>
  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 250);
    };
  </script>
</body>
</html>`);
  printWindow.document.close();
}
