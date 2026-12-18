import { defineConfig, loadEnv } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { parseEbayAuctionUrl } from './api/subastas/_ebayParser.js'
import { sendAuctionNotification } from './api/subastas/_whatsapp.js'
import { runSubastasAlertsCheck } from './api/subastas/_alertsEngine.js'
import { queryZoomOfficialApi } from './api/zoom/_zoomApi.js'
import { renderZoomTrackingHtml } from './api/zoom/view.js'
import { authorizeAdminOrCron } from './api/ebay/_firestoreRest.js'
import {
  buildEbayAuthorizeUrl,
  parseAndVerifyOAuthState,
  exchangeCodeAndSaveAccount,
  loadEbayConfig,
  sanitizeAccountsForUi,
  removeEbayAccount,
} from './api/ebay/_ebayOAuth.js'
import { runUnifiedSync } from './api/ebay/_syncEngine.js'
import {
  buildDisponibleAgenciaTelegramPayload,
  buildNuevoTrackingTelegramPayload,
  sendLogisticsTelegramMessage,
  DEFAULT_TELEGRAM_LOGISTICA_CONFIG,
} from './api/ebay/_notificationsHook.js'
import { saveEbayConfig } from './api/ebay/_ebayOAuth.js'

function libertyProxyPlugin() {
  return {
    name: 'liberty-proxy-plugin',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url.startsWith('/api/liberty')) {
          return next();
        }

        try {
          const parsedUrl = new URL(req.url, 'http://localhost');
          
          // Endpoint optimizado para consultas completas de Liberty Express
          if (parsedUrl.pathname === '/api/liberty/query') {
            let guide = parsedUrl.searchParams.get('guide') || parsedUrl.searchParams.get('nGuia') || '';

            // Si vino por POST, leer el body
            if (req.method === 'POST') {
              const chunks = [];
              for await (const chunk of req) chunks.push(chunk);
              const rawBody = Buffer.concat(chunks).toString();
              try {
                const jsonBody = JSON.parse(rawBody);
                if (jsonBody.guide) guide = jsonBody.guide;
              } catch (_) {
                const params = new URLSearchParams(rawBody);
                if (params.get('guide')) guide = params.get('guide');
              }
            }

            // Conservar guiones en números de guía venezolanos (WR01-, WRTMP-, LIB-)
            const cleanGuide = String(guide).trim().replace(/\s+/g, '').toUpperCase();
            if (!cleanGuide) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              return res.end(JSON.stringify({ success: false, error: 'Guía vacía' }));
            }

            const fetchHeaders = {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
              'Accept-Language': 'es-VE,es;q=0.9,en;q=0.8'
            };

            // Si ya es un formato de guía Liberty (WR01-, WRTMP-, LIB-), intentar GET directo primero
            if (/^(?:WR|LIB|VE)[0-9A-Z_-]+$/i.test(cleanGuide)) {
              try {
                const directUrl = `https://iqpack.libertyexpress.com/Tracking?nGuia=${encodeURIComponent(cleanGuide)}`;
                const directResp = await fetch(directUrl, { headers: fetchHeaders });
                if (directResp.ok) {
                  const directHtml = await directResp.text();
                  if (directHtml.includes('tr-summary') || directHtml.includes('tr-timeline')) {
                    res.statusCode = 200;
                    res.setHeader('Content-Type', 'application/json');
                    return res.end(JSON.stringify({
                      success: true,
                      status: 200,
                      html: directHtml,
                      guide: cleanGuide
                    }));
                  }
                }
              } catch (_) {}
            }

            // 1. GET /SearchGuide para obtener token anti-falsificación y cookies ASP.NET
            const getResp = await fetch('https://iqpack.libertyexpress.com/SearchGuide', {
              headers: fetchHeaders
            });

            if (!getResp.ok) {
              res.statusCode = getResp.status;
              res.setHeader('Content-Type', 'application/json');
              return res.end(JSON.stringify({ success: false, error: `Error HTTP ${getResp.status} en página de Tracking` }));
            }

            const getHtml = await getResp.text();
            const tokenMatch = getHtml.match(/name=["']__RequestVerificationToken["'][^>]*value=["']([^"']+)["']/i) ||
                               getHtml.match(/value=["']([^"']+)["'][^>]*name=["']__RequestVerificationToken["']/i);
            const token = tokenMatch ? tokenMatch[1] : '';

            const rawCookies = typeof getResp.headers.getSetCookie === 'function' 
              ? getResp.headers.getSetCookie() 
              : [getResp.headers.get('set-cookie')];
            const cookieHeader = rawCookies.filter(Boolean).map(c => c.split(';')[0]).join('; ');

            // 2. POST /SearchGuide emparejando token y cookies
            const formData = new URLSearchParams();
            if (token) formData.append('__RequestVerificationToken', token);
            formData.append('FromMobileApp', 'False');
            formData.append('FromReactApp', 'True');
            formData.append('hreflang', '');
            formData.append('NGuia', cleanGuide);

            const postResp = await fetch('https://iqpack.libertyexpress.com/SearchGuide', {
              method: 'POST',
              headers: {
                ...fetchHeaders,
                'Content-Type': 'application/x-www-form-urlencoded',
                'Cookie': cookieHeader,
                'Referer': 'https://iqpack.libertyexpress.com/SearchGuide',
                'Origin': 'https://iqpack.libertyexpress.com'
              },
              body: formData.toString(),
              redirect: 'manual'
            });

            let finalHtml = '';
            let finalStatus = postResp.status;

            // Liberty redirige (302) a /Tracking?nGuia=... cuando encuentra la guía
            if (postResp.status === 302 || postResp.status === 301) {
              const location = postResp.headers.get('location');
              if (location) {
                const targetUrl = location.startsWith('http') 
                  ? location 
                  : `https://iqpack.libertyexpress.com${location.startsWith('/') ? '' : '/'}${location}`;
                
                const followResp = await fetch(targetUrl, {
                  headers: {
                    ...fetchHeaders,
                    'Cookie': cookieHeader
                  }
                });
                finalHtml = await followResp.text();
                finalStatus = followResp.status;
              }
            } else {
              finalHtml = await postResp.text();
            }

            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            return res.end(JSON.stringify({
              success: finalStatus >= 200 && finalStatus < 400,
              status: finalStatus,
              html: finalHtml,
              guide: cleanGuide
            }));
          }

          // Fallback para otras rutas directas
          const targetPath = req.url.replace(/^\/api\/liberty/, '');
          const targetUrl = `https://iqpack.libertyexpress.com${targetPath}`;

          let bodyBuffer = null;
          if (req.method === 'POST') {
            const chunks = [];
            for await (const chunk of req) {
              chunks.push(chunk);
            }
            bodyBuffer = Buffer.concat(chunks);
          }

          const fetchHeaders = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Referer': 'https://iqpack.libertyexpress.com/Tracking',
            'Origin': 'https://iqpack.libertyexpress.com'
          };

          if (req.headers['content-type']) {
            fetchHeaders['Content-Type'] = req.headers['content-type'];
          }
          if (req.headers['cookie']) {
            fetchHeaders['Cookie'] = req.headers['cookie'];
          }

          const upstreamRes = await fetch(targetUrl, {
            method: req.method,
            headers: fetchHeaders,
            body: bodyBuffer,
            redirect: 'follow'
          });

          res.statusCode = upstreamRes.status;
          const rawCookies = typeof upstreamRes.headers.getSetCookie === 'function' 
            ? upstreamRes.headers.getSetCookie() 
            : [upstreamRes.headers.get('set-cookie')];
          if (rawCookies.length > 0) {
            res.setHeader('Set-Cookie', rawCookies.filter(Boolean));
          }
          res.setHeader('Content-Type', upstreamRes.headers.get('content-type') || 'text/html; charset=utf-8');

          const responseText = await upstreamRes.text();
          res.end(responseText);
        } catch (err) {
          console.error('[Liberty Proxy Error]:', err);
          res.statusCode = 502;
          res.end(JSON.stringify({ error: err.message }));
        }
      });
    }
  };
}

function zoomProxyPlugin() {
  return {
    name: 'zoom-proxy-plugin',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url.startsWith('/api/zoom')) {
          return next();
        }

        try {
          const parsedUrl = new URL(req.url, 'http://localhost');

          if (parsedUrl.pathname === '/api/zoom/query') {
            let guide = parsedUrl.searchParams.get('guide') || parsedUrl.searchParams.get('nro-guia') || '';

            if (req.method === 'POST') {
              const chunks = [];
              for await (const chunk of req) chunks.push(chunk);
              const rawBody = Buffer.concat(chunks).toString();
              try {
                const jsonBody = JSON.parse(rawBody);
                if (jsonBody.guide) guide = jsonBody.guide;
              } catch (_) {
                const params = new URLSearchParams(rawBody);
                if (params.get('guide')) guide = params.get('guide');
              }
            }

            const cleanGuide = String(guide).trim().replace(/\s+/g, '').toUpperCase();
            if (!cleanGuide) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              return res.end(JSON.stringify({ success: false, error: 'Guía o tracking vacío' }));
            }

            const result = await queryZoomOfficialApi(cleanGuide);
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            return res.end(JSON.stringify(result));
          }

          if (parsedUrl.pathname === '/api/zoom/view') {
            const guide = String(parsedUrl.searchParams.get('guide') || parsedUrl.searchParams.get('guia') || '').trim();
            if (!guide) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'text/html; charset=utf-8');
              return res.end('<h1>Falta el parámetro ?guide=</h1>');
            }
            const result = await queryZoomOfficialApi(guide);
            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            return res.end(renderZoomTrackingHtml(guide, result));
          }

          return next();
        } catch (err) {
          console.error('[Zoom Proxy Error]:', err);
          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ success: false, error: err.message }));
        }
      });
    }
  };
}

function subastasProxyPlugin(env) {
  return {
    name: 'subastas-proxy-plugin',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url.startsWith('/api/subastas/')) {
          return next();
        }

        const mergedEnv = { ...process.env, ...env };

        try {
          const parsedUrl = new URL(req.url, 'http://localhost');
          let jsonBody = {};

          if (req.method === 'POST') {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const rawBody = Buffer.concat(chunks).toString();
            try {
              jsonBody = JSON.parse(rawBody);
            } catch (_) {}
          }

          if (parsedUrl.pathname === '/api/subastas/parse-ebay') {
            const url = parsedUrl.searchParams.get('url') || jsonBody.url || '';
            const result = await parseEbayAuctionUrl(url, mergedEnv);
            res.statusCode = result.status || (result.success ? 200 : 400);
            res.setHeader('Content-Type', 'application/json');
            return res.end(JSON.stringify(result));
          }

          if (parsedUrl.pathname === '/api/subastas/test-whatsapp') {
            const result = await sendAuctionNotification({
              env: mergedEnv,
              subasta: jsonBody.subasta || {
                titulo: 'Laptop Dell Latitude 5420 i5 (Prueba)',
                url: 'https://www.ebay.com/itm/123456789012',
                precioVenta: 280,
                envioUsa: 15,
                envioVzla: 25,
                extras: 15,
                ganancia: 60,
                estado: 'pendiente',
                notas: 'Alerta de prueba desde Smartbits Admin',
              },
              minutosRestantes: jsonBody.minutos || 10,
              plantilla: jsonBody.plantilla || null,
            });
            res.statusCode = result.status || (result.success ? 200 : 400);
            res.setHeader('Content-Type', 'application/json');
            return res.end(JSON.stringify(result));
          }

          if (parsedUrl.pathname === '/api/subastas/check-alerts') {
            const expectedSecret = (mergedEnv.CRON_SECRET || '').trim();
            if (expectedSecret) {
              const authHeader = req.headers.authorization || '';
              const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
              const providedSecret =
                req.headers['x-cron-secret'] || bearer || parsedUrl.searchParams.get('secret') || '';
              if (providedSecret !== expectedSecret) {
                res.statusCode = 401;
                res.setHeader('Content-Type', 'application/json');
                return res.end(JSON.stringify({ success: false, error: 'No autorizado (CRON_SECRET inválido).' }));
              }
            }
            const summary = await runSubastasAlertsCheck(mergedEnv);
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            return res.end(JSON.stringify({ success: true, timestamp: new Date().toISOString(), ...summary }));
          }

          return next();
        } catch (err) {
          console.error('[Subastas Proxy Error]:', err);
          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json');
          return res.end(JSON.stringify({ success: false, error: err.message }));
        }
      });
    },
  };
}

function ebayProxyPlugin(env) {
  return {
    name: 'ebay-proxy-plugin',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url.startsWith('/api/ebay/')) {
          return next();
        }

        const mergedEnv = { ...process.env, ...env };

        try {
          const parsedUrl = new URL(req.url, 'http://localhost');
          let jsonBody = {};
          if (req.method === 'POST' || req.method === 'DELETE' || req.method === 'PUT') {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const rawBody = Buffer.concat(chunks).toString();
            try {
              jsonBody = JSON.parse(rawBody);
            } catch (_) {}
          }

          const fakeReq = {
            method: req.method,
            headers: req.headers,
            query: Object.fromEntries(parsedUrl.searchParams.entries()),
            body: jsonBody,
          };

          if (parsedUrl.pathname === '/api/ebay/oauth/start') {
            const auth = await authorizeAdminOrCron(fakeReq, mergedEnv, { allowCron: false });
            if (!auth.authorized) {
              res.statusCode = 401;
              res.setHeader('Content-Type', 'application/json');
              return res.end(JSON.stringify({ success: false, error: 'Sesión de administrador requerida.' }));
            }
            const authUrl = buildEbayAuthorizeUrl({
              label: fakeReq.query.label || jsonBody.label || 'Principal',
              uid: auth.user?.uid || '',
              env: mergedEnv,
            });
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            return res.end(JSON.stringify({ success: true, authUrl }));
          }

          if (parsedUrl.pathname === '/api/ebay/oauth/callback') {
            const { code, state, error, error_description } = fakeReq.query;
            if (error || error_description || !code || !state) {
              res.statusCode = 302;
              res.setHeader(
                'Location',
                `/admin/compras-ebay?ebay_oauth=error&msg=${encodeURIComponent(error_description || error || 'Parámetros OAuth incompletos')}`
              );
              return res.end();
            }
            const parsedState = parseAndVerifyOAuthState(state, mergedEnv);
            if (!parsedState) {
              res.statusCode = 302;
              res.setHeader('Location', `/admin/compras-ebay?ebay_oauth=error&msg=${encodeURIComponent('Estado OAuth inválido o expirado')}`);
              return res.end();
            }
            const saved = await exchangeCodeAndSaveAccount({
              code,
              label: parsedState.label || 'Principal',
              env: mergedEnv,
            });
            res.statusCode = 302;
            res.setHeader(
              'Location',
              `/admin/compras-ebay?ebay_oauth=ok&account=${encodeURIComponent(saved.username)}&label=${encodeURIComponent(saved.label)}`
            );
            return res.end();
          }

          if (parsedUrl.pathname === '/api/ebay/oauth/accounts') {
            const auth = await authorizeAdminOrCron(fakeReq, mergedEnv, { allowCron: false });
            if (!auth.authorized) {
              res.statusCode = 401;
              res.setHeader('Content-Type', 'application/json');
              return res.end(JSON.stringify({ success: false, error: 'Sesión de administrador requerida.' }));
            }
            if (req.method === 'DELETE') {
              const result = await removeEbayAccount(fakeReq.query.username || jsonBody.username || '', mergedEnv);
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json');
              return res.end(JSON.stringify({ success: true, ...result }));
            }
            const config = await loadEbayConfig(mergedEnv);
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            return res.end(JSON.stringify({ success: true, ...sanitizeAccountsForUi(config) }));
          }

          if (parsedUrl.pathname === '/api/ebay/telegram-config') {
            const auth = await authorizeAdminOrCron(fakeReq, mergedEnv, { allowCron: false });
            if (!auth.authorized) {
              res.statusCode = 401;
              res.setHeader('Content-Type', 'application/json');
              return res.end(JSON.stringify({ success: false, error: 'Sesión de administrador requerida.' }));
            }
            const cfg = await loadEbayConfig(mergedEnv);
            const current = { ...DEFAULT_TELEGRAM_LOGISTICA_CONFIG, ...(cfg.telegramConfig || {}) };
            if (req.method === 'PUT' || req.method === 'POST') {
              const updated = {
                enabledDisponible: jsonBody.enabledDisponible !== undefined ? Boolean(jsonBody.enabledDisponible) : current.enabledDisponible,
                enabledNuevoTracking: jsonBody.enabledNuevoTracking !== undefined ? Boolean(jsonBody.enabledNuevoTracking) : current.enabledNuevoTracking,
                plantillaDisponible: typeof jsonBody.plantillaDisponible === 'string' && jsonBody.plantillaDisponible.trim() ? jsonBody.plantillaDisponible : DEFAULT_TELEGRAM_LOGISTICA_CONFIG.plantillaDisponible,
                plantillaNuevoTracking: typeof jsonBody.plantillaNuevoTracking === 'string' && jsonBody.plantillaNuevoTracking.trim() ? jsonBody.plantillaNuevoTracking : DEFAULT_TELEGRAM_LOGISTICA_CONFIG.plantillaNuevoTracking,
              };
              cfg.telegramConfig = updated;
              await saveEbayConfig(cfg, mergedEnv);
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json');
              return res.end(JSON.stringify({ success: true, telegramConfig: updated }));
            }
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            return res.end(JSON.stringify({
              success: true,
              telegramConfig: current,
              botConfigured: Boolean((mergedEnv.TELEGRAM_LOGISTICA_BOT_TOKEN || '').trim() && (mergedEnv.TELEGRAM_LOGISTICA_CHAT_ID || '').trim()),
            }));
          }

          if (parsedUrl.pathname === '/api/ebay/test-telegram') {
            const auth = await authorizeAdminOrCron(fakeReq, mergedEnv, { allowCron: false });
            if (!auth.authorized) {
              res.statusCode = 401;
              res.setHeader('Content-Type', 'application/json');
              return res.end(JSON.stringify({ success: false, error: 'Sesión de administrador requerida.' }));
            }
            const tipo = jsonBody.tipo === 'nuevo_tracking_sin_prealertar' ? 'nuevo_tracking_sin_prealertar' : 'disponible_agencia';
            const courier = jsonBody.courier === 'liberty' ? 'liberty' : 'zoom';
            const plantilla = typeof jsonBody.plantilla === 'string' && jsonBody.plantilla.trim() ? jsonBody.plantilla : null;
            const built = tipo === 'nuevo_tracking_sin_prealertar'
              ? buildNuevoTrackingTelegramPayload({
                  tipo,
                  trackingUsa: '1Z999AA10123456784',
                  courierUsa: 'ups',
                  orderId: '11-22334-55667',
                  titulo: 'Lenovo ThinkPad T14 Gen 2 i5 16GB (Prueba)',
                  ebayUrl: 'https://www.ebay.com/itm/123456789012',
                  cuentaEbay: 'Socio',
                }, mergedEnv, plantilla)
              : buildDisponibleAgenciaTelegramPayload({
                  tipo,
                  courier,
                  trackingVzla: courier === 'zoom' ? '1319998887' : 'WR01-502771879',
                  sucursal: courier === 'zoom' ? 'Oficina Zoom Destino' : 'Sucursal Liberty Express',
                  costoBcvUsd: courier === 'zoom' ? 28.5 : null,
                  pagoCompleto: false,
                  items: [{
                    nombreInventario: 'Dell Latitude 5420 (Prueba)',
                    inventarioId: 'ejemplo_laptop_id',
                    tipoInventario: 'laptop',
                    ebayUrl: 'https://www.ebay.com/itm/123456789012',
                    orderId: '11-22334-55667',
                    cuentaEbay: 'Socio',
                  }],
                }, mergedEnv, plantilla);
            const tgRes = await sendLogisticsTelegramMessage({
              botToken: mergedEnv.TELEGRAM_LOGISTICA_BOT_TOKEN,
              chatId: mergedEnv.TELEGRAM_LOGISTICA_CHAT_ID,
              htmlText: built.htmlText,
              replyMarkup: built.replyMarkup,
            });
            res.statusCode = tgRes.success ? 200 : tgRes.status || 400;
            res.setHeader('Content-Type', 'application/json');
            return res.end(JSON.stringify(tgRes));
          }

          if (parsedUrl.pathname === '/api/ebay/sync-all') {
            const auth = await authorizeAdminOrCron(fakeReq, mergedEnv, { allowCron: true });
            if (!auth.authorized) {
              res.statusCode = 401;
              res.setHeader('Content-Type', 'application/json');
              return res.end(JSON.stringify({ success: false, error: 'No autorizado.' }));
            }
            const summary = await runUnifiedSync({
              env: mergedEnv,
              mode: String(fakeReq.query.mode || jsonBody.mode || 'all').toLowerCase(),
              days: Number(fakeReq.query.days || jsonBody.days || 30),
              forceFull: String(fakeReq.query.force || jsonBody.force || '') === '1',
            });
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            return res.end(JSON.stringify({ success: true, actor: auth.actor, timestamp: new Date().toISOString(), ...summary }));
          }

          return next();
        } catch (err) {
          console.error('[eBay Proxy Error]:', err);
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ success: false, error: err.message }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [
      react(),
      tailwindcss(),
      libertyProxyPlugin(),
      zoomProxyPlugin(),
      subastasProxyPlugin(env),
      ebayProxyPlugin(env),
    ],
    server: {
      port: 3000,
    },
  };
})
