// smartbits-admin/scripts/test-ebay-sync.mjs
// Pruebas unitarias para cifrado AES-256-GCM, OAuth state HMAC, parser XML GetOrders y parser Liberty

import assert from 'node:assert/strict';
import {
  encryptSecret,
  decryptSecret,
  signOAuthState,
  verifyOAuthState,
} from '../api/ebay/_firestoreRest.js';
import {
  parseGetOrdersXml,
  sanitizeTrackingUsa,
  normalizeCourierUsa,
} from '../api/ebay/_ebayTradingApi.js';
import { parseLibertyHtmlServer } from '../api/ebay/_couriersBackend.js';
import {
  buildDisponibleAgenciaTelegramPayload,
  buildNuevoTrackingTelegramPayload,
} from '../api/ebay/_notificationsHook.js';

const testEnv = {
  EBAY_TOKEN_SECRET: 'super-secret-test-key-smartbits-2026',
};

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log('Ejecutando pruebas de eBay Sync & Couriers...\n');

test('AES-256-GCM cifra y descifra correctamente', () => {
  const plain = 'v^1.1#i^1#r^1#f^0#p^3#I^3#t^Ul4xMF85OkFCRD...';
  const enc = encryptSecret(plain, testEnv);
  assert.ok(enc.startsWith('v1:'));
  assert.notEqual(enc, plain);
  assert.equal(decryptSecret(enc, testEnv), plain);
});

test('AES-256-GCM rechaza texto manipulado', () => {
  const enc = encryptSecret('token-secreto', testEnv);
  const parts = enc.split(':');
  parts[3] = Buffer.from('tampered-data').toString('base64');
  assert.throws(() => decryptSecret(parts.join(':'), testEnv));
});

test('OAuth state HMAC valida firma y rechaza manipulación o expiración', () => {
  const state = signOAuthState({ label: 'Socio', uid: 'admin123' }, testEnv);
  const verified = verifyOAuthState(state, testEnv);
  assert.equal(verified.label, 'Socio');
  assert.equal(verified.uid, 'admin123');
  assert.equal(verifyOAuthState(`${state}x`, testEnv), null);
  assert.equal(verifyOAuthState(state, testEnv, -1), null);
});

test('sanitizeTrackingUsa rechaza itemId, orderId y cadenas inválidas', () => {
  assert.equal(sanitizeTrackingUsa('1Z999AA10123456784', '12-34567-89012', '285123456789'), '1Z999AA10123456784');
  assert.equal(sanitizeTrackingUsa('285123456789', '12-34567-89012', '285123456789'), '');
  assert.equal(sanitizeTrackingUsa('12-34567-89012', '12-34567-89012', '285123456789'), '');
  assert.equal(sanitizeTrackingUsa('experience', '12-34567-89012', '285123456789'), '');
  assert.equal(normalizeCourierUsa('UPS Ground', '1Z999AA10123456784'), 'ups');
  assert.equal(normalizeCourierUsa('', '9400111899223344556677'), 'usps');
});

test('parseGetOrdersXml extrae compras, trackings USA, omite canceladas y decodifica entidades', () => {
  const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
<GetOrdersResponse xmlns="urn:ebay:apis:eBLBaseComponents">
  <Ack>Success</Ack>
  <HasMoreOrders>false</HasMoreOrders>
  <PageNumber>1</PageNumber>
  <TotalNumberOfPages>1</TotalNumberOfPages>
  <OrderArray>
    <Order>
      <OrderID>11-22334-55667</OrderID>
      <ExtendedOrderID>11-22334-55667</ExtendedOrderID>
      <OrderStatus>Completed</OrderStatus>
      <CreatedTime>2026-12-15T14:20:00.000Z</CreatedTime>
      <Total currencyID="USD">245.50</Total>
      <SellerUserID>tech_outlet_usa</SellerUserID>
      <TransactionArray>
        <Transaction>
          <Item>
            <ItemID>387654321098</ItemID>
            <Title>Dell Latitude 5420 i5 &amp; 16GB RAM &apos;Grade A&apos;</Title>
          </Item>
          <QuantityPurchased>1</QuantityPurchased>
          <TransactionPrice currencyID="USD">230.00</TransactionPrice>
          <ActualShippingCost currencyID="USD">15.50</ActualShippingCost>
          <ShippedTime>2026-12-16T09:00:00.000Z</ShippedTime>
          <ShippingDetails>
            <ShipmentTrackingDetails>
              <ShippingCarrierUsed>UPS</ShippingCarrierUsed>
              <ShipmentTrackingNumber>1Z999AA10123456784</ShipmentTrackingNumber>
            </ShipmentTrackingDetails>
          </ShippingDetails>
        </Transaction>
      </TransactionArray>
    </Order>
    <Order>
      <OrderID>99-88776-65544</OrderID>
      <OrderStatus>Cancelled</OrderStatus>
      <TransactionArray>
        <Transaction>
          <Item><ItemID>111111111111</ItemID><Title>Orden Cancelada</Title></Item>
        </Transaction>
      </TransactionArray>
    </Order>
    <Order>
      <OrderID>22-33445-66778</OrderID>
      <OrderStatus>Completed</OrderStatus>
      <CreatedTime>2026-12-14T10:00:00.000Z</CreatedTime>
      <Total currencyID="USD">180.00</Total>
      <TransactionArray>
        <Transaction>
          <Item>
            <ItemID>295555555555</ItemID>
            <Title>Lenovo ThinkPad T14 Gen 2</Title>
          </Item>
          <QuantityPurchased>1</QuantityPurchased>
          <TransactionPrice currencyID="USD">180.00</TransactionPrice>
          <DeliveryStatus>Delivered</DeliveryStatus>
          <ShippingDetails>
            <ShipmentTrackingDetails>
              <ShippingCarrierUsed>USPS</ShippingCarrierUsed>
              <ShipmentTrackingNumber>9400111899223344556677</ShipmentTrackingNumber>
            </ShipmentTrackingDetails>
          </ShippingDetails>
        </Transaction>
      </TransactionArray>
    </Order>
  </OrderArray>
</GetOrdersResponse>`;

  const parsed = parseGetOrdersXml(sampleXml, { label: 'Socio', username: 'socio_ebay' });
  assert.equal(parsed.items.length, 2);

  const first = parsed.items[0];
  assert.equal(first.orderId, '11-22334-55667');
  assert.equal(first.itemId, '387654321098');
  assert.equal(first.titulo, "Dell Latitude 5420 i5 & 16GB RAM 'Grade A'");
  assert.equal(first.precio, 245.5);
  assert.equal(first.tracking_usa, '1Z999AA10123456784');
  assert.equal(first.courier_usa, 'ups');
  assert.equal(first.shipping_status, 'shipped');
  assert.equal(first.cuenta_ebay, 'Socio');

  const second = parsed.items[1];
  assert.equal(second.orderId, '22-33445-66778');
  assert.equal(second.isDelivered, true);
  assert.equal(second.shipping_status, 'delivered');
  assert.equal(second.courier_usa, 'usps');
  assert.equal(second.sin_pagar, false);
});

test('parseGetOrdersXml detecta órdenes Sin Pagar (Active / Checkout Incomplete sin PaidTime)', () => {
  const unpaidXml = `<?xml version="1.0" encoding="UTF-8"?>
<GetOrdersResponse xmlns="urn:ebay:apis:eBLBaseComponents">
  <Ack>Success</Ack>
  <HasMoreOrders>false</HasMoreOrders>
  <OrderArray>
    <Order>
      <OrderID>377719655412-10088556811213</OrderID>
      <OrderStatus>Active</OrderStatus>
      <CheckoutStatus><Status>Incomplete</Status></CheckoutStatus>
      <CreatedTime>2026-12-16T18:00:00.000Z</CreatedTime>
      <Total currencyID="USD">204.50</Total>
      <TransactionArray>
        <Transaction>
          <Item><ItemID>377719655412</ItemID><Title>Dell Precision 3560</Title></Item>
          <QuantityPurchased>1</QuantityPurchased>
          <TransactionPrice currencyID="USD">204.50</TransactionPrice>
        </Transaction>
      </TransactionArray>
    </Order>
  </OrderArray>
</GetOrdersResponse>`;
  const parsed = parseGetOrdersXml(unpaidXml, { label: 'Socio', username: 'socio_ebay' });
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].sin_pagar, true);
  assert.equal(parsed.items[0].estado_pago, 'pendiente');
});

test('parseLibertyHtmlServer distingue prealerta, tránsito intermedio, disponible y entregado', () => {
  const htmlPrealert = `<section class="tr-summary"><div><h2>Guía pre alertada, esperando paquete</h2><p>ID de seguimiento: <strong>WRTMP-502794637</strong></p></div></section>`;
  const rPre = parseLibertyHtmlServer(htmlPrealert, '1Z999');
  assert.equal(rPre.found, true);
  assert.equal(rPre.trackingVzla, 'WRTMP-502794637');
  assert.equal(rPre.isPrealertOnly, true);
  assert.equal(rPre.isDelivered, false);

  const htmlAero = `<section class="tr-summary"><div><h2>Entregado a la Aerolínea</h2><p>ID de seguimiento: <strong>WR01-502771879</strong></p></div></section>`;
  const rAero = parseLibertyHtmlServer(htmlAero, 'WR01-502771879');
  assert.equal(rAero.isDelivered, false);
  assert.equal(rAero.isTransitoVzla, true);

  const htmlDisp = `<section class="tr-summary"><div><h2>Disponible para su retiro</h2><p>ID de seguimiento: <strong>WR01-502771879</strong></p></div></section>`;
  const rDisp = parseLibertyHtmlServer(htmlDisp, 'WR01-502771879');
  assert.equal(rDisp.isDisponible, true);
  assert.equal(rDisp.isDelivered, false);

  const htmlEnt = `<section class="tr-summary"><div><h2>Facturado / Entregado</h2><p>ID de seguimiento: <strong>WR01-502771879</strong></p></div></section>`;
  const rEnt = parseLibertyHtmlServer(htmlEnt, 'WR01-502771879');
  assert.equal(rEnt.isDelivered, true);
});

test('Telegram payload Disponible en Agencia (Zoom) incluye costo BCV, link eBay y link inventario highlight', () => {
  const { htmlText, replyMarkup } = buildDisponibleAgenciaTelegramPayload(
    {
      tipo: 'disponible_agencia',
      courier: 'zoom',
      trackingVzla: '1319998887',
      costoBcvUsd: 28.5,
      pagoCompleto: false,
      items: [
        {
          nombre: 'Dell Latitude 5420 i5',
          nombreInventario: 'Dell Latitude 5420',
          inventarioId: 'lap_abc123',
          tipoInventario: 'laptop',
          ebayUrl: 'https://www.ebay.com/itm/387654321098',
          orderId: '11-22334-55667',
          cuentaEbay: 'Socio',
        },
      ],
    },
    {}
  );
  assert.ok(htmlText.includes('CASILLEROS ZOOM'));
  assert.ok(htmlText.includes('1319998887'));
  assert.ok(htmlText.includes('$28.50'));
  assert.ok(htmlText.includes('Dell Latitude 5420'));
  assert.equal(
    replyMarkup.inline_keyboard[0][0].url,
    'https://smartbits-catalog-eiyx.vercel.app/admin?highlight=lap_abc123'
  );
  assert.equal(
    replyMarkup.inline_keyboard[0][1].url,
    'https://www.ebay.com/itm/387654321098'
  );
});

test('Telegram payload Nuevo Tracking USA incluye tracking, courier y link Compras eBay', () => {
  const { htmlText, replyMarkup } = buildNuevoTrackingTelegramPayload(
    {
      tipo: 'nuevo_tracking_sin_prealertar',
      trackingUsa: '1Z999AA10123456784',
      courierUsa: 'ups',
      orderId: '11-22334-55667',
      titulo: 'Lenovo ThinkPad T14',
      ebayUrl: 'https://www.ebay.com/itm/295555555555',
      cuentaEbay: 'Socio',
    },
    {}
  );
  assert.ok(htmlText.includes('1Z999AA10123456784'));
  assert.ok(htmlText.includes('UPS'));
  assert.ok(htmlText.includes('Lenovo ThinkPad T14'));
  assert.equal(
    replyMarkup.inline_keyboard[0][0].url,
    'https://smartbits-catalog-eiyx.vercel.app/admin/compras-ebay'
  );
});

console.log(`\n✅ Todas las pruebas pasaron (${passed}/${passed}).`);
