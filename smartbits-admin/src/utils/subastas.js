export const ESTADOS_SUBASTA = {
  pendiente: {
    value: 'pendiente',
    label: 'Pendiente',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
    esActiva: true,
  },
  cargada_sniper: {
    value: 'cargada_sniper',
    label: 'Cargada en Sniper',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
    esActiva: true,
  },
  ganada: {
    value: 'ganada',
    label: 'Ganada',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    esActiva: false,
  },
  perdida: {
    value: 'perdida',
    label: 'Perdida',
    badgeClass: 'bg-red-100 text-red-800 border-red-200',
    esActiva: false,
  },
  descartada: {
    value: 'descartada',
    label: 'Descartada',
    badgeClass: 'bg-gray-100 text-gray-700 border-gray-200',
    esActiva: false,
  },
};

export const DEFAULT_TELEGRAM_TEMPLATE = `⏰ *SUBASTA POR TERMINAR ({minutos} min)*

━━━━━━━━━━━━━━━━━━
💵 *PUJA MÁXIMA: {puja_maxima}* 💵
━━━━━━━━━━━━━━━━━━

📦 *Artículo:* {titulo}
📊 *Cálculo:* Venta {precio_venta} − (USA {envio_usa} + Vzla {envio_vzla} + Extras {extras} + Gan. {ganancia})
{estado_sniper}
{nota}
🔗 {link}`;

export const DEFAULT_SUBASTAS_CONFIG = {
  minutosAlerta: [30, 10],
  avisarSiCargadaSniper: true,
  plantillaTelegram: DEFAULT_TELEGRAM_TEMPLATE,
  presets: {
    laptop: {
      label: 'Laptop',
      envioUsa: 15,
      envioVzla: 25,
      extras: 15,
      ganancia: 60,
    },
    componente: {
      label: 'Componente',
      envioUsa: 8,
      envioVzla: 10,
      extras: 5,
      ganancia: 25,
    },
  },
};

export function toNumber(val) {
  const parsed = parseFloat(val);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatUSD(val) {
  const num = toNumber(val);
  const sign = num < 0 ? '-' : '';
  return `${sign}$${Math.abs(num).toFixed(2)}`;
}

/**
 * Fórmula oficial:
 * Puja Máxima = Precio de Venta - (Envío USA + Envío Vzla + Extras + Ganancia)
 */
export function calcularPujaMaxima({
  precioVenta = 0,
  envioUsa = 0,
  envioVzla = 0,
  extras = 0,
  ganancia = 0,
}) {
  const venta = toNumber(precioVenta);
  const usa = toNumber(envioUsa);
  const vzla = toNumber(envioVzla);
  const ext = toNumber(extras);
  const gan = toNumber(ganancia);

  const totalDeducciones = Number((usa + vzla + ext + gan).toFixed(2));
  const pujaMaxima = Number((venta - totalDeducciones).toFixed(2));

  return {
    precioVenta: venta,
    envioUsa: usa,
    envioVzla: vzla,
    extras: ext,
    ganancia: gan,
    totalDeducciones,
    pujaMaxima,
    esRentable: pujaMaxima > 0,
  };
}

/**
 * Extrae el Item ID numérico (típicamente 11-14 dígitos) de una URL de eBay.
 */
export function extraerEbayItemId(url = '') {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  const patterns = [
    /\/itm\/(?:[^/?#]+\/)?(\d{9,14})/i,
    /[?&]item=(\d{9,14})/i,
    /\/p\/(\d{9,14})/i,
  ];
  for (const regex of patterns) {
    const match = trimmed.match(regex);
    if (match?.[1]) return match[1];
  }
  return null;
}

export function esEstadoActivo(estado) {
  return estado === 'pendiente' || estado === 'cargada_sniper';
}

/**
 * Calcula el tiempo restante y nivel de urgencia de una subasta.
 */
export function formatearCuentaRegresiva(fechaCierreISO, nowMs = Date.now()) {
  if (!fechaCierreISO) {
    return {
      msRestantes: 0,
      vencida: true,
      texto: 'Sin fecha',
      urgencia: 'vencida',
    };
  }

  const cierreMs = new Date(fechaCierreISO).getTime();
  if (!Number.isFinite(cierreMs)) {
    return {
      msRestantes: 0,
      vencida: true,
      texto: 'Fecha inválida',
      urgencia: 'vencida',
    };
  }

  const diff = cierreMs - nowMs;
  if (diff <= 0) {
    return {
      msRestantes: 0,
      vencida: true,
      texto: '00:00:00',
      urgencia: 'vencida',
    };
  }

  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n) => String(n).padStart(2, '0');
  const texto =
    days > 0
      ? `${days}d ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
      : `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;

  let urgencia = 'normal';
  if (diff <= 30 * 60 * 1000) {
    urgencia = 'critica';
  } else if (diff <= 2 * 60 * 60 * 1000) {
    urgencia = 'pronta';
  }

  return {
    msRestantes: diff,
    vencida: false,
    texto,
    urgencia,
  };
}

/**
 * Ordena las subastas:
 * 1) Activas no vencidas primero, ordenadas por cierre más próximo.
 * 2) Activas recién vencidas (pendientes de marcar resultado).
 * 3) Finalizadas (ganada/perdida/descartada), más recientes primero.
 */
export function ordenarSubastas(subastas = [], nowMs = Date.now()) {
  return [...subastas].sort((a, b) => {
    const aActiva = esEstadoActivo(a.estado);
    const bActiva = esEstadoActivo(b.estado);
    const aCierre = new Date(a.fechaCierre).getTime() || 0;
    const bCierre = new Date(b.fechaCierre).getTime() || 0;
    const aVencida = aCierre <= nowMs;
    const bVencida = bCierre <= nowMs;

    const rank = (activa, vencida) => {
      if (activa && !vencida) return 0;
      if (activa && vencida) return 1;
      return 2;
    };

    const rA = rank(aActiva, aVencida);
    const rB = rank(bActiva, bVencida);
    if (rA !== rB) return rA - rB;

    if (rA === 0) return aCierre - bCierre;
    return bCierre - aCierre;
  });
}

/**
 * Convierte un Date o ISO string al formato YYYY-MM-DDTHH:mm en hora local
 * para usar en <input type="datetime-local" />.
 */
export function toDateTimeLocalValue(dateOrIso) {
  const d = dateOrIso instanceof Date ? dateOrIso : new Date(dateOrIso);
  if (!Number.isFinite(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatFechaCorta(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '—';
  return d.toLocaleString('es-VE', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function generarPreviewWhatsApp(subasta, minutos = 10, plantilla = null) {
  const calc = calcularPujaMaxima(subasta);
  const template =
    typeof plantilla === 'string' && plantilla.trim()
      ? plantilla
      : DEFAULT_TELEGRAM_TEMPLATE;

  const estadoSniper =
    subasta.estado === 'cargada_sniper'
      ? '✅ *Estado:* YA cargada en Sniper'
      : '⚠️ *Estado:* PENDIENTE de cargar en Sniper';

  const notaLine = subasta.notas ? `📝 *Nota:* ${subasta.notas}` : '';

  const replacements = {
    '{minutos}': String(Math.max(1, Math.round(toNumber(minutos) || 10))),
    '{puja_maxima}': formatUSD(Math.max(0, calc.pujaMaxima)),
    '{titulo}': subasta.titulo || 'Subasta eBay',
    '{precio_venta}': formatUSD(calc.precioVenta),
    '{envio_usa}': formatUSD(calc.envioUsa),
    '{envio_vzla}': formatUSD(calc.envioVzla),
    '{extras}': formatUSD(calc.extras),
    '{ganancia}': formatUSD(calc.ganancia),
    '{estado_sniper}': estadoSniper,
    '{nota}': notaLine,
    '{link}': subasta.url || 'https://www.ebay.com/itm/...',
  };

  let out = template;
  for (const [token, value] of Object.entries(replacements)) {
    out = out.split(token).join(value);
  }

  return out
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
