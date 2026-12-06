/* ═══════════════════════════════════════════════════════════════════
   sw1.js — Service Worker del Dashboard SaborMap
   [v2.0.42 — FIX "Error al guardar: Timeout (25s)" en Eventos del
    dashboard en producción (los cambios de lógica viven en
    dashboard.html y app.js; ver cabeceras de esos archivos). Este SW
    solo sube VERSION para re-precachear el shell y disparar el aviso de
    actualización en las pestañas abiertas: su estrategia NO cambia y
    sigue siendo correcta (PASSTHROUGH total de la API de Supabase y de
    los métodos no-GET: POST/DELETE/PATCH jamás se interceptan ni se
    cachean). Novedad del bump: el registro en dashboard.html ahora usa
    updateViaCache:'none', así que este archivo se actualiza con un F5
    normal, sin hard-refresh.
   [v2.0.37 — AUDITORÍA v2 + resiliencia del propio SW:
    · Bump de VERSION para re-precachear el shell del dashboard tras el
      despliegue de la auditoría v2 de la home (sw.js v2.0.34, app.js
      ?v=20261130a, index.html, auth-menu.js, cuenta.html,
      mi-sabormap.html). dashboard.html sigue network-first, así que el
      bump del SW no es estrictamente necesario para sus fixes, pero
      mantiene la familia de caches al día y dispara el aviso de
      actualización en las pestañas abiertas.
    · FIX (este archivo): la limpieza del activate ahora solo borra
      caches de la familia "sabormap-dashboard-(static|runtime)-*".
      Este SW y sw.js (home pública) comparten scope './' en el mismo
      origen: antes cada activate de uno borraba los caches del otro →
      ping-pong de reinstalaciones y precaches re-descargados en cada
      despliegue (el dashboard perdía su shell offline cada vez que se
      publicaba un cambio en la home, y al revés).
    · FIX (este archivo): networkFirst sirve la copia buena de
      RUNTIME_CACHE también ante respuestas 4xx/5xx (antes solo ante
      fallo de red → un deploy a medias mostraba el error en pantalla).
    · FIX (este archivo): eliminada la rama muerta `url.pathname === './'`
      (un pathname real nunca es './'; la navegación raíz llega como '/').
    · Hereda v2.0.33 (FIX botones flotantes de scroll), v2.0.32 (ocultos
      en login), v2.0.31 (sold_out-sync en cola offline) y toda la cola
      offline con IndexedDB (processQueueInSW / sendOpToClient).
   [v2.0.33_OLD — FIX: botones flotantes de scroll (subir/bajar):
    (1) tras logout+login los botones ya no reaparecian en add-place
        porque las variables _scrollDownBtn/_scrollUpBtn se quedaban
        apuntando a elementos huerfanos. Ahora handleLogout y
        showSessionExpiredModal llaman a destroyScrollButtons() que
        los remueve del DOM y nullifica las variables; setupScrollButtons
        ademas verifica document.body.contains() para recrear si faltan.
    (2) CSS responsive para mobile: <=768px botones 44x44 con right:16px,
        <=480px botones 40x40. Antes eran 48x48 con right:24px y se veian
        demasiado grandes y pegados al borde en celulares.
    Hereda v2.0.32 (botones ocultos en pantalla de login).
   [v2.0.32_OLD — FIX: botones flotantes de scroll (subir/bajar) ya no aparecen
    en la pantalla de login. setupScrollButtons los crea ocultos; switchPanel
    los hace visibles solo en add-place; handleLogout y showSessionExpiredModal
    los ocultan. Hereda v2.0.31 (fix sold_out-sync en cola offline).
   [v2.0.31_OLD — FIX del bug "Agotado no se refleja en la home offline/encolado":
    synchronize el cache publico (upsertPublicPlaceInCache) en processQueueNow
    y en el handler execute-op tras una op exitosa. executeOp ahora devuelve
    result.data para que los callers puedan reconstruir el place.
    Hereda v2.0.30 (Botones flotantes de scroll SIMPLES en el editor de carta.
    Dos botones siempre visibles (dentro del panel add-place):
      · ↓ (violeta): baja al FINAL ABSOLUTO del <form> (block:'end').
      · ↑ (cian):    sube al PRINCIPIO ABSOLUTO del <form> (block:'start').
    SIN detección de posición, SIN listener de scroll, SIN toggle.
    Se muestran al entrar a add-place, se ocultan al salir (hideScrollButtons).
    Reemplaza la v2.0.29 (toggle de un solo botón con detección de posición,
    considerada innecesariamente compleja). Hereda v2.0.27 (fix de window exports),
    v2.0.26 (colores), v2.0.25 (nav pegajosa), v2.0.24 (botón Agotado),
    v2.0.23 (8 fixes críticos).

   Estrategia:
   · Precache tolerante del shell local (allSettled) + CDNs críticos.
   · Navegación: network-first con cadena de fallback y página offline.
   · dashboard.html → network-first (siempre fresco cuando hay red).
   · Otros recursos propios y CDNs: stale-while-revalidate.
   · API de Supabase: PASSTHROUGH (nunca se cachea → no hay datos stale
     ni respuestas de auth en caché). El cache de locales publicados se
     maneja en localStorage, no en el SW.

   Para publicar una versión nueva: sube el valor de VERSION.
   ═══════════════════════════════════════════════════════════════════ */

const VERSION = 'v2.0.42'; // [v2.0.42 — FIX "Timeout (25s)" EN EVENTOS DEL DASHBOARD: los cambios van en dashboard.html (abort real en escrituras via .abortSignal + withTimeout con onTimeout + ghost-check/recargas SIN await tras error + loadMyPlaces con tope + refreshSession con tope 10s + updateViaCache:'none' al registrar este SW) y app.js (el cliente de la home ya NO refresca el token: retenía el Navigator Lock de auth compartido y colgaba las escrituras del panel). Este SW solo sube VERSION para re-precachear y avisar; su lógica no cambia. // ↑ súbelo en cada despliegue — [v2.0.40 — FIX BUGS DE EVENTOS DEL DASHBOARD [dashboard.html]]: (1) botones Activar/Desactivar/Eliminar del panel Eventos "no hacían nada" tras abrir/cerrar el panel: ahora van por DELEGACIÓN en document.body con data-action/data-id (un solo listener con guard dataset.eventsDelegated, sobrevive a los re-renders del tbody con innerHTML) en vez de onclick inline en nodos regenerados; feedback + refresco si el evento ya no está en la lista (antes `if (!ev) return;` en silencio) y secuencia anti-empalme en loadEvents (_eventsLoadSeq) para que una carga vieja no pise la nueva (la tabla "revertía" el toggle tras el refresco realtime); (2) "Guardando…" eterno al pulsar Guardar: withTimeout (Promise.race 15s) en insert/update/delete/toggle de eventos → el await SIEMPRE termina y el finally libera el botón; reintento de sesión ÚNICO (antes handleAuthError re-entraba en saveEvent → recursión infinita con el botón clavado); console.error en los catch; botón por id eventSaveBtn; (3) buscador de eventos: debounce real (oninput creaba un debounce nuevo por tecla → re-render por pulsación). Sin cambios de estrategia de caché: dashboard.html sigue network-first, así que un F5 normal basta para recibir el fix (no hace falta hard-refresh); este bump re-precachea el shell y dispara el aviso W-02 en las pestañas abiertas. // ↑ súbelo en cada despliegue — v2.0.39 — FIX dashboard eventos]: onerror del preview de imagen del modal (this.parentElement tras replaceWith dejaba de aplicar el color y tiraba un TypeError tragado por el navegador). Hereda v2.0.38 (panel Eventos del dashboard). // ↑ súbelo en cada despliegue — v2.0.38] EVENTOS POR LOCAL [dashboard.html]: nuevo panel "Eventos" en el sidebar (dueños ven solo los eventos de sus locales, admin de todos, con filtro por local), modal eventModal (local/título/descripción/categoría/precio/etiquetas coma→text[]/imagen URL o subida al bucket place-images/activo — sin fechas), CRUD JS (loadEvents/renderEventsTable/openEventForm/saveEvent/deleteEvent/toggleEventActive/filterEvents), realtime events-admin-live e invalidación del cache de la home sabormap_events_cache. Requiere ejecutar eventos.sql. // ↑ súbelo en cada despliegue — v2.0.37] AUDITORÍA v2 + resiliencia del propio SW: (1) limpieza del activate restringida a la familia "sabormap-dashboard-(static|runtime)-*" — este SW y sw.js comparten scope './' en el mismo origen y antes cada activate borraba los caches del otro → ping-pong de reinstalaciones mutuas con cada despliegue; (2) networkFirst sirve la copia buena de RUNTIME_CACHE también ante 4xx/5xx (antes solo ante fallo de red → un deploy a medias mostraba el error en pantalla); (3) eliminada la rama muerta url.pathname === './'. El bump además re-precachea el shell y dispara el aviso de actualización tras desplegar la auditoría v2 de la home (sw.js v2.0.34 + app.js?v=20261130a + index.html + auth-menu.js + cuenta.html + mi-sabormap.html). // ↑ súbelo en cada despliegue — v2.0.36: NOTIFICACIONES GLOBALES [dashboard.html]: nuevo tab admin "Notificaciones" (sidebar + panel-admin-notifications + modal notificationModal + CRUD JS: renderNotificationsAdminTable/openNotificationForm/saveNotification/deleteNotification/toggleNotificationActive, loadAdminNotifications en loadAdminData, initNotificationFormListeners tras login admin). dashboard.html sigue network-first (ya cubierto). Requiere ejecutar 1-supabase-notificaciones.sql. // v2.0.35: FIX H1 botón "Actualizar Publicado" muerto tras fallo de validación (abort helper); FIX placeForm ReferenceError en savePlaceDraft
const STATIC_CACHE = `sabormap-dashboard-static-${VERSION}`;
const RUNTIME_CACHE = `sabormap-dashboard-runtime-${VERSION}`;

const PRECACHE_URLS = [
    './',
    './dashboard.html',
    './manifest1.json',
    'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=Playfair+Display:wght@700;900&display=swap',
    'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.0/css/all.min.css',
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4'
];

const CDN_HOSTS = [
    'fonts.googleapis.com',
    'fonts.gstatic.com',
    'cdnjs.cloudflare.com',
    'cdn.jsdelivr.net'
];

self.addEventListener('install', (event) => {
    event.waitUntil((async () => {
        const cache = await caches.open(STATIC_CACHE);
        await Promise.allSettled(
            PRECACHE_URLS.map((u) =>
                cache.add(u).catch((err) => console.warn('[SW] Sin precache:', u, err))
            )
        );
        await precacheFontFiles(cache);
        await self.skipWaiting();
    })());
});

async function precacheFontFiles(cache) {
    try {
        const cssUrl = PRECACHE_URLS.find((u) => u.includes('fonts.googleapis.com'));
        const res = await fetch(cssUrl, { cache: 'no-cache' });
        if (!res.ok) return;
        const css = await res.text();
        const files = [...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com[^)]+)\)/g)]
            .map((m) => m[1]);
        await Promise.allSettled(files.map((u) => cache.add(u).catch(() => {})));
        if (files.length) console.log('[SW] woff2 precacheados:', files.length);
    } catch (err) {
        console.warn('[SW] woff2 no precacheados:', err);
    }
}

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const keep = new Set([STATIC_CACHE, RUNTIME_CACHE]);
        const keys = await caches.keys();
        /* ★ FIX [v2.0.37]: borrar SOLO los caches de esta familia de SW.
           Este worker y sw.js (home pública) comparten scope './' en el
           mismo origen, pero cada uno gestiona sus propios caches
           ('sabormap-dashboard-static-*' vs 'sabormap-static-*'). Antes el
           filtro era "todo lo que no sea mío" → cada activate del SW del
           dashboard borraba los caches de la home (y viceversa): dos
           reinstalaciones en ping-pong, precaches re-descargados y shell
           offline perdido con cada despliegue. */
        const OWN = /^sabormap-dashboard-(static|runtime)-/;
        await Promise.all(
            keys.filter((k) => OWN.test(k) && !keep.has(k)).map((k) => caches.delete(k))
        );
        await self.clients.claim();
        const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        clients.forEach(c => c.postMessage({ type: 'sw-updated', version: VERSION }));
    })());
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);

    if (req.mode === 'navigate') {
        event.respondWith(networkFirst(req));
        return;
    }

    if (url.hostname.includes('supabase.co')) return;

    if (url.origin === self.location.origin) {
        if (url.pathname.endsWith('/dashboard.html') ||
            url.pathname.endsWith('/app.js') ||
            url.pathname.endsWith('/places.js') ||
            url.pathname.endsWith('/index.html') ||
            url.pathname === '/') {
            event.respondWith(networkFirst(req));
            return;
        }
        event.respondWith(staleWhileRevalidate(req, false));
        return;
    }

    if (CDN_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith('.' + h))) {
        event.respondWith(staleWhileRevalidate(req, true));
        return;
    }
});

async function networkFirst(req) {
    const cache = await caches.open(RUNTIME_CACHE);
    /* ★ FIX [v2.0.37]: la última versión BUENA se consulta ANTES del fetch
       y se sirve también ante 4xx/5xx — antes solo se usaba en el catch de
       red, y un deploy a medias (404/500) llegaba directo al documento. */
    const cachedCopy = await cache.match(req);
    try {
        const fresh = await fetch(req);
        if (fresh && (fresh.status === 200 || fresh.type === 'opaque')) {
            cache.put(req, fresh.clone()).catch(() => {});
            return fresh;
        }
        if (cachedCopy) return cachedCopy;
        return fresh;
    } catch (err) {
        const cached = cachedCopy ||
                       (await caches.match(req)) ||
                       (await caches.match('./dashboard.html')) ||
                       (await caches.match('./'));
        if (cached) return cached;
        return offlinePage();
    }
}

async function staleWhileRevalidate(req, acceptOpaque) {
    const cache = await caches.open(RUNTIME_CACHE);
    const cached = (await cache.match(req)) || (await caches.match(req));
    const network = fetch(req)
        .then((res) => {
            const ok = res && (res.status === 200 ||
                               (acceptOpaque && res.type === 'opaque'));
            if (ok) cache.put(req, res.clone()).catch(() => {});
            return res;
        })
        .catch(() => null);
    if (cached) return cached;
    const fresh = await network;
    return fresh || new Response('', { status: 504, statusText: 'Offline' });
}

function offlinePage() {
    return new Response(
        '<!doctype html><html lang="es"><head><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width, initial-scale=1">' +
        '<title>Sin conexión — SaborMap Dashboard</title></head>' +
        '<body style="margin:0;height:100vh;display:grid;place-items:center;' +
        'background:#070912;color:#f1f5f9;font-family:system-ui,sans-serif;' +
        'text-align:center;padding:1rem">' +
        '<div style="max-width:400px">' +
        '<div style="font-size:3rem;margin-bottom:16px">📡</div>' +
        '<h1 style="font-size:1.5rem;margin:0 0 .5rem;color:#fbbf24">Sin conexión</h1>' +
        '<p style="opacity:.7;margin:0 0 20px;line-height:1.6">El panel necesita internet la primera vez que se carga.</p>' +
        '<button onclick="location.reload()" style="padding:12px 24px;border:none;border-radius:10px;' +
        'background:linear-gradient(135deg,#8b5cf6,#6d28d9);color:#fff;font-weight:600;cursor:pointer;' +
        'font-size:0.9rem">Reintentar conexión</button>' +
        '</div></body></html>',
        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
}

self.addEventListener('message', (event) => {
    if (event.data === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

/* BACKGROUND SYNC */
const SYNC_TAG = 'sabormap-sync-queue';
const SYNC_OP_TIMEOUT = 30000;

self.addEventListener('sync', (event) => {
    if (event.tag === SYNC_TAG) {
        event.waitUntil(processQueueInSW());
    }
});

async function processQueueInSW() {
    const db = await openSWOpsDB();
    if (!db) return;

    const ops = await new Promise((resolve) => {
        const tx = db.transaction('ops', 'readonly');
        const req = tx.objectStore('ops').getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
    });

    const pending = ops.filter(o => o.status === 'pending' || o.status === 'retry');
    if (pending.length === 0) return;

    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (clients.length === 0) {
        console.log('[SW] No hay clientes activos para procesar cola de', pending.length, 'ops');
        return;
    }
    const client = clients[0];

    for (const op of pending) {
        try {
            const result = await sendOpToClient(client, op);
            if (result && result.ok) {
                await swDeleteOp(db, op.id);
            } else if (result && result.fatal) {
                await swUpdateOpStatus(db, op.id, 'failed', result.error);
            } else {
                await swUpdateOpStatus(db, op.id, 'retry', (result && result.error) || 'unknown');
            }
        } catch (err) {
            console.warn('[SW] Op', op.id, 'no procesada:', err);
            await swUpdateOpStatus(db, op.id, 'retry', err.message || String(err));
        }
    }

    client.postMessage({ type: 'queue-processed' });
}

function sendOpToClient(client, op) {
    return new Promise((resolve) => {
        const messageId = 'op-' + op.id + '-' + Date.now();
        let settled = false;

        const timeout = setTimeout(() => {
            if (!settled) {
                settled = true;
                resolve({ ok: false, fatal: false, error: 'timeout' });
            }
        }, SYNC_OP_TIMEOUT);

        const handler = (event) => {
            if (!event.data || event.data.type !== 'op-result' || event.data.messageId !== messageId) return;
            if (settled) return;
            settled = true;
            clearTimeout(timeout);
            self.removeEventListener('message', handler);
            resolve(event.data.result);
        };
        self.addEventListener('message', handler);

        client.postMessage({
            type: 'execute-op',
            messageId: messageId,
            op: op
        });
    });
}

function openSWOpsDB() {
    return new Promise((resolve) => {
        const req = indexedDB.open('sabormap_pending_ops', 1);
        req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains('ops')) {
                const store = db.createObjectStore('ops', { keyPath: 'id', autoIncrement: true });
                store.createIndex('status', 'status', { unique: false });
                store.createIndex('type', 'type', { unique: false });
            }
        };
        req.onsuccess = (e) => resolve(e.target.result);
        req.onerror = () => resolve(null);
    });
}

function swDeleteOp(db, id) {
    return new Promise((resolve) => {
        const tx = db.transaction('ops', 'readwrite');
        tx.objectStore('ops').delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
    });
}

function swUpdateOpStatus(db, id, status, errorMsg) {
    return new Promise((resolve) => {
        const tx = db.transaction('ops', 'readwrite');
        const store = tx.objectStore('ops');
        const getReq = store.get(id);
        getReq.onsuccess = () => {
            const op = getReq.result;
            if (!op) return resolve();
            op.status = status;
            op.attempts = (op.attempts || 0) + 1;
            op.last_error = errorMsg || op.last_error;
            op.last_attempt_at = new Date().toISOString();
            store.put(op);
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
    });
}
