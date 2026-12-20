// smartbits-admin/api/ebay/_ebayTradingApi.js
// Cliente ligero para eBay Trading API (GetOrders con OrderRole=Buyer) + parser XML sin dependencias

const EBAY_TRADING_URL = 'https://api.ebay.com/ws/api.dll';

export function decodeXmlEntities(str = '') {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .trim();
}

function getTagValue(xml, tagName) {
  if (!xml) return '';
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = xml.match(regex);
  return m ? decodeXmlEntities(m[1]) : '';
}

function getAllTagBlocks(xml, tagName) {
  if (!xml) return [];
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'gi');
  const results = [];
  let m;
  while ((m = regex.exec(xml)) !== null) {
    results.push(m[1]);
  }
  return results;
}

export function normalizeCourierUsa(carrierRaw = '', trackingNum = '') {
  const carrier = String(carrierRaw || '').trim().toLowerCase();
  if (carrier.includes('ups')) return 'ups';
  if (carrier.includes('fedex') || carrier.includes('fed ex')) return 'fedex';
  if (carrier.includes('usps') || carrier.includes('postal')) return 'usps';
  if (carrier.includes('dhl')) return 'dhl';
  if (carrier.includes('amazon') || carrier.includes('amzl')) return 'amazon';

  const clean = String(trackingNum || '').replace(/[\s-]/g, '').toUpperCase();
  if (!clean) return 'otro';
  if (/^1Z[0-9A-Z]{16}$/i.test(clean)) return 'ups';
  if (/^(?:7489[0-9]{16,22}|96[0-9]{18,22}|[0-9]{12}|[0-9]{15}|DT[0-9]{12})$/i.test(clean)) return 'fedex';
  if (
    /^(?:94|93|92|95|91|420|03|82|23)[0-9]{16,28}$/.test(clean) ||
    /^[0-9]{20,24}$/.test(clean) ||
    /^(?:ESUS|EEUS|UPAA|LVS)[0-9A-Z]+$/i.test(clean) ||
    /^[A-Z]{2}[0-9]{9}US$/i.test(clean)
  ) {
    return 'usps';
  }
  if (/^[0-9]{10}$/.test(clean)) return 'dhl';
  return 'otro';
}

export function sanitizeTrackingUsa(rawTracking, orderId = '', itemId = '') {
  const raw = String(rawTracking || '').trim();
  if (!raw) return '';
  if (raw.startsWith('{') || raw.startsWith('[') || raw.includes('EVENTFAMILY') || raw.includes('"') || raw.length > 40) {
    return '';
  }

  const clean = raw.replace(/[\s-]/g, '').toUpperCase();
  const cleanOrder = String(orderId || '').replace(/[\s-]/g, '').toUpperCase();
  const cleanItem = String(itemId || '').replace(/_u[0-9]+$/, '').trim().toUpperCase();

  if ((cleanItem && clean === cleanItem) || (cleanOrder && clean === cleanOrder)) {
    return '';
  }
  const digitsOnly = clean.replace(/\D/g, '');
  if (
    digitsOnly.length < 4 ||
    /^(EXPERIENCE|DELIVERED|TRACKING|SHIPPED|PACKAGE|ORDER|NULL|UNDEFINED|TRUE|FALSE)$/i.test(clean)
  ) {
    return '';
  }
  return clean;
}

function formatFechaCompra(isoStr) {
  if (!isoStr) return '';
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return String(isoStr);
    return d.toISOString().split('T')[0];
  } catch {
    return String(isoStr);
  }
}

/**
 * Parsea el XML de respuesta de eBay Trading API `GetOrdersResponse`
 * y devuelve un arreglo normalizado compatible con `compras_ebay`.
 */
export function parseGetOrdersXml(xml, accountMeta = {}) {
  const ack = getTagValue(xml, 'Ack');
  const hasMoreOrders = getTagValue(xml, 'HasMoreOrders').toLowerCase() === 'true';
  const totalPages = Number(getTagValue(xml, 'TotalNumberOfPages')) || 1;
  const pageNumber = Number(getTagValue(xml, 'PageNumber')) || 1;

  if (ack === 'Failure') {
    const errMsg =
      getTagValue(xml, 'LongMessage') ||
      getTagValue(xml, 'ShortMessage') ||
      'Error desconocido en eBay GetOrders';
    const errCode = getTagValue(xml, 'ErrorCode');
    throw new Error(`eBay GetOrders falló (${errCode || 'ERR'}): ${errMsg}`);
  }

  const orderBlocks = getAllTagBlocks(xml, 'Order');
  const parsedItems = [];

  for (const orderXml of orderBlocks) {
    const orderStatus = getTagValue(orderXml, 'OrderStatus');
    const cancelStatus = getTagValue(orderXml, 'CancelStatus');
    // Omitir órdenes canceladas explícitamente
    if (
      /cancel/i.test(orderStatus) ||
      /CancelComplete|CancelClosed/i.test(cancelStatus)
    ) {
      continue;
    }

    const extendedOrderId = getTagValue(orderXml, 'ExtendedOrderID');
    const legacyOrderId = getTagValue(orderXml, 'OrderID');
    const orderId = extendedOrderId || legacyOrderId;
    if (!orderId) continue;

    const createdTime = getTagValue(orderXml, 'CreatedTime');
    const paidTime = getTagValue(orderXml, 'PaidTime');
    const checkoutBlock = getTagValue(orderXml, 'CheckoutStatus');
    const checkoutStatus = getTagValue(checkoutBlock, 'Status');
    const sinPagar = Boolean(
      !paidTime &&
      (
        orderStatus.toLowerCase() === 'active' ||
        (checkoutStatus && checkoutStatus.toLowerCase() !== 'complete')
      )
    );
    const shippedTimeOrder = getTagValue(orderXml, 'ShippedTime');
    const sellerUserIdOrder = getTagValue(orderXml, 'SellerUserID');
    const orderTotal = parseFloat(getTagValue(orderXml, 'Total')) || 0;

    // Tracking a nivel de orden (fallback si no viene dentro de la transacción)
    const orderShippingBlock = getTagValue(orderXml, 'ShippingDetails');
    const orderTrackingBlocks = getAllTagBlocks(orderShippingBlock, 'ShipmentTrackingDetails');
    let orderTrackingNum = '';
    let orderCarrier = '';
    for (const tb of orderTrackingBlocks) {
      const candidate = sanitizeTrackingUsa(getTagValue(tb, 'ShipmentTrackingNumber'), orderId);
      if (candidate) {
        orderTrackingNum = candidate;
        orderCarrier = getTagValue(tb, 'ShippingCarrierUsed');
        break;
      }
    }

    const txBlocks = getAllTagBlocks(orderXml, 'Transaction');
    if (txBlocks.length === 0) continue;

    const splitOrderShipping =
      txBlocks.length === 1
        ? parseFloat(getTagValue(getTagValue(orderXml, 'ShippingServiceSelected'), 'ShippingServiceCost')) || 0
        : 0;

    for (let idx = 0; idx < txBlocks.length; idx++) {
      const txXml = txBlocks[idx];
      const itemBlock = getTagValue(txXml, 'Item');
      const itemId = getTagValue(itemBlock, 'ItemID') || `item_${idx + 1}`;
      const titulo = getTagValue(itemBlock, 'Title') || `Artículo eBay #${itemId}`;
      const sellerFromItem = getTagValue(getTagValue(itemBlock, 'Seller'), 'UserID');
      const vendedor = sellerFromItem || sellerUserIdOrder || '';

      const txPrice = parseFloat(getTagValue(txXml, 'TransactionPrice')) || 0;
      const qty = Math.max(1, parseInt(getTagValue(txXml, 'QuantityPurchased'), 10) || 1);
      const actualShipping =
        parseFloat(getTagValue(txXml, 'ActualShippingCost')) || splitOrderShipping || 0;
      const precio =
        txBlocks.length === 1 && orderTotal > 0
          ? Math.round(orderTotal * 100) / 100
          : Math.round((txPrice * qty + actualShipping) * 100) / 100;

      // Tracking específico de la transacción
      const txShippingBlock = getTagValue(txXml, 'ShippingDetails');
      const txTrackingBlocks = getAllTagBlocks(txShippingBlock, 'ShipmentTrackingDetails');
      let trackingUsa = '';
      let carrierRaw = '';
      for (const tb of txTrackingBlocks) {
        const candidate = sanitizeTrackingUsa(getTagValue(tb, 'ShipmentTrackingNumber'), orderId, itemId);
        if (candidate) {
          trackingUsa = candidate;
          carrierRaw = getTagValue(tb, 'ShippingCarrierUsed');
          break;
        }
      }
      if (!trackingUsa && orderTrackingNum) {
        trackingUsa = sanitizeTrackingUsa(orderTrackingNum, orderId, itemId);
        carrierRaw = orderCarrier;
      }

      const courierUsa = trackingUsa ? normalizeCourierUsa(carrierRaw, trackingUsa) : 'otro';
      const txShippedTime = getTagValue(txXml, 'ShippedTime') || shippedTimeOrder;
      const deliveryStatus = getTagValue(txXml, 'DeliveryStatus');
      const isDelivered = /delivered/i.test(deliveryStatus);

      let shippingStatus = 'pendiente';
      let trackingUsaUltimoEstado = '';
      if (isDelivered) {
        shippingStatus = 'delivered';
        trackingUsaUltimoEstado = 'Delivered';
      } else if (trackingUsa || txShippedTime) {
        shippingStatus = 'shipped';
        trackingUsaUltimoEstado = txShippedTime
          ? `Shipped on ${formatFechaCompra(txShippedTime)}`
          : 'Shipped';
      }

      const cleanItemId = String(itemId).replace(/_u[0-9]+$/, '').trim();
      const transactionId = getTagValue(txXml, 'TransactionID').trim();
      const rawLineItemId = getTagValue(txXml, 'OrderLineItemID').trim();
      const orderLineItemId =
        rawLineItemId ||
        (/^\d{8,16}$/.test(cleanItemId) && transactionId ? `${cleanItemId}-${transactionId}` : '');
      const itemUrl = /^\d{9,16}$/.test(cleanItemId)
        ? `https://www.ebay.com/itm/${cleanItemId}`
        : '';

      parsedItems.push({
        orderId,
        orderLineItemId,
        transactionId,
        itemId: cleanItemId,
        titulo,
        precio,
        cantidad: qty,
        fecha_compra: formatFechaCompra(createdTime),
        fecha_compra_iso: createdTime || null,
        vendedor,
        item_url: itemUrl,
        tracking_usa: trackingUsa,
        courier_usa: courierUsa,
        shipping_status: shippingStatus,
        tracking_usa_ultimo_estado: trackingUsaUltimoEstado,
        isDelivered,
        sin_pagar: sinPagar,
        estado_pago: sinPagar ? 'pendiente' : 'pagado',
        cuenta_ebay: accountMeta.label || accountMeta.username || '',
        cuenta_ebay_username: accountMeta.username || '',
      });
    }
  }

  return {
    ack,
    hasMoreOrders,
    pageNumber,
    totalPages,
    ordersCount: orderBlocks.length,
    items: parsedItems,
  };
}

/**
 * Consulta las compras de una cuenta de eBay entre `modTimeFrom` y `modTimeTo` (ISO UTC).
 */
export async function fetchBuyerOrdersFromEbay({
  accessToken,
  modTimeFrom,
  modTimeTo = new Date().toISOString(),
  accountMeta = {},
  maxPages = 3,
}) {
  const allItems = [];
  let pageNumber = 1;
  let hasMore = true;

  while (hasMore && pageNumber <= maxPages) {
    const xmlBody = `<?xml version="1.0" encoding="utf-8"?>
<GetOrdersRequest xmlns="urn:ebay:apis:eBLBaseComponents">
  <ModTimeFrom>${modTimeFrom}</ModTimeFrom>
  <ModTimeTo>${modTimeTo}</ModTimeTo>
  <OrderRole>Buyer</OrderRole>
  <OrderStatus>All</OrderStatus>
  <DetailLevel>ReturnAll</DetailLevel>
  <Pagination>
    <EntriesPerPage>50</EntriesPerPage>
    <PageNumber>${pageNumber}</PageNumber>
  </Pagination>
</GetOrdersRequest>`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    let xmlText = '';
    try {
      const resp = await fetch(EBAY_TRADING_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/xml; charset=utf-8',
          'X-EBAY-API-CALL-NAME': 'GetOrders',
          'X-EBAY-API-SITEID': '0',
          'X-EBAY-API-COMPATIBILITY-LEVEL': '1271',
          'X-EBAY-API-IAF-TOKEN': accessToken,
        },
        body: xmlBody,
        signal: controller.signal,
      });

      xmlText = await resp.text();
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status} en eBay Trading API: ${xmlText.slice(0, 200)}`);
      }
    } finally {
      clearTimeout(timer);
    }

    const parsed = parseGetOrdersXml(xmlText, accountMeta);
    allItems.push(...parsed.items);
    hasMore = parsed.hasMoreOrders && pageNumber < parsed.totalPages;
    pageNumber++;
  }

  return allItems;
}

/**
 * Obtiene la URL de la foto principal del anuncio en eBay (GalleryURL / PictureURL)
 * usando Trading API GetItem con OutputSelector mínimo (~1KB).
 */
export async function fetchEbayItemPhotoUrl(accessToken, itemId) {
  const cleanId = String(itemId || '').replace(/_u[0-9]+$/, '').trim();
  if (!accessToken || !/^\d{9,16}$/.test(cleanId)) return '';

  const xmlBody = `<?xml version="1.0" encoding="utf-8"?>
<GetItemRequest xmlns="urn:ebay:apis:eBLBaseComponents">
  <ItemID>${cleanId}</ItemID>
  <OutputSelector>Item.PictureDetails.GalleryURL</OutputSelector>
  <OutputSelector>Item.PictureDetails.PictureURL</OutputSelector>
</GetItemRequest>`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const resp = await fetch(EBAY_TRADING_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/xml; charset=utf-8',
        'X-EBAY-API-CALL-NAME': 'GetItem',
        'X-EBAY-API-SITEID': '0',
        'X-EBAY-API-COMPATIBILITY-LEVEL': '1271',
        'X-EBAY-API-IAF-TOKEN': accessToken,
      },
      body: xmlBody,
      signal: controller.signal,
    });
    if (!resp.ok) return '';
    const xml = await resp.text();
    const picUrl = getTagValue(xml, 'PictureURL') || getTagValue(xml, 'GalleryURL') || '';
    if (picUrl && /^https?:\/\//i.test(picUrl)) {
      return picUrl.replace(/^http:\/\//i, 'https://');
    }
    return '';
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}
