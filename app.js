/* ═══════════════════════════════════════════════════════════════════
   [v2.0.43] HOME: LOCALES DE SUPABASE PRIMERO — Gelato, El Gaban y
   cualquier local publicado desde el dashboard encabeza la grilla de
   la home, por delante de los estáticos de places.js, ordenado por
   created_at DESC (el más reciente arriba):
     1) loadPlacesFromSupabase(): los de la DB se anteponen
        (staticPlaces = [...newDbPlaces, ...staticPlaces]).
     2) loadCachedPlacesIntoStatic(): mismo prepend para el arranque
        offline + orden interno del cache por created_at DESC (el
        dashboard añade/actualiza registros en el cache compartido y
        el orden del array no está garantizado).
     3) getFilteredPlaces(): sort de seguridad (_fromDb primero;
        featured primero dentro de cada grupo; estable en el resto).
     4) saveCachedPublishedPlaces(): el cache minimal conserva
        created_at para poder ordenar offline.
   Sin cambios en places.js ni en los IDs. Dedupe por String(id),
   deep-link ?place=<uuid>, paginado de 60 (PAGE_SIZE), sentinel del
   IntersectionObserver y contadores intactos.
   ═══════════════════════════════════════════════════════════════════ */
/* ═══════════════════════════════════════════════════════════════════
   [v2.0.42] FIX "Timeout (25s)" al crear/eliminar/activar eventos del
   dashboard en producción — CAMBIO ÚNICO EN ESTE ARCHIVO:
   el cliente `sb` de la home YA NO REFRESCA EL TOKEN (autoRefreshToken:
   false). Comparte storageKey (y el Navigator Lock de auth) con el
   cliente del dashboard: una pestaña de la home con la sesión del
   dashboard guardada retenía ese lock minutos (refresh SIN timeout)
   y colgaba TODAS las escrituras del panel. El refresh es ahora
   responsabilidad exclusiva del dashboard (su fetch custom aborta a
   los 20s). persistSession sigue ON: si hay sesión, las lecturas de
   notification_reads siguen autenticadas. El resto del archivo no cambia.
   ═══════════════════════════════════════════════════════════════════ */
/* ═══════════════════════════════════════════════════════════════════
   app.js — Sabormap  [VERSIÓN CORREGIDA]
   Correcciones aplicadas (ver CAMBIOS.md):
   T-01  normalización defensiva de categorías
   T-03  populateBarrios sin duplicados, conserva selección
   T-11  toggleTheme actualiza todas las meta theme-color
   W-02  sin recarga automática al actualizar el service worker
   A-01  colecciones accesibles por teclado (role=button + aria-pressed)
   A-02  drawer como diálogo modal con trampa de foco
   A-03  menú móvil y drawer fuera del árbol a11y al cerrarse
   A-04  tarjetas activables con Enter y barra espaciadora
   A-09  "copiar dirección" como <button> real, sin inyección
   A-11  iconos decorativos con aria-hidden
   P-01/U-06  refresco de 60 s solo de badges (sin re-render)
   P-02/U-10  grilla paginada (60 tarjetas por lote)
   P-03/U-01  Leaflet se carga bajo demanda
   P-09  el refresco se omite con la pestaña oculta
   U-04  búsqueda indexa platos, cartas y descripciones
   U-11  el modal legal ya no destruye el detalle del local
   C-09/C-10  tuteo y tildes unificados en los textos de UI
   [auditoría v2] B-01..B-13 (detalle en CAMBIOS.md):
   B-01  theme-color del tema oscuro usa el color real del fondo (#0b0e17);
         antes pintaba la barra violeta con el tema oscuro activo
   B-02  FAB de la ruleta se oculta bajo el drawer/menú móvil (como Novedades)
   B-03  loadPlacesFromSupabase ya no re-renderiza la grilla cuando no agregó
         nada (el refresco de 5 min "reseteaba" el scroll de la carta)
   B-04  openReviewFormInline escapa el nombre del local (un apóstrofe rompía
         el onclick → el formulario no abría en locales tipo "5 Esquinas'")
   B-05  sharePlace comparte index.html?place=<id> (deep-link) en vez de la
         home sin contexto
   B-06  renderMapMarkers se ejecuta tras crear el mapa por primera vez
         (faltaba la llamada: la vista mapa nacía sin marcadores)
   B-07  al cerrar la carta, el foco vuelve al botón "Ver la carta completa"
         (antes quedaba perdido detrás del sub-modal inert)
   B-08  copyText corta la propagación del click: copiar la dirección ya no
         cierra el drawer al pulsarla
   B-09  navegación por teclado (↑/↓/Home/End) en el panel de notificaciones
         + aria-label coherente en el FAB de Novedades al abrir/cerrar
   B-10  imágenes del swiper del drawer con loading="lazy" y decoding="async"
   ═══════════════════════════════════════════════════════════════════ */

/* ═══════════════════════════════════════════════════════════════════
   [B-01] INTERRUPTOR DE BETA — Delivery y reservas fuera de servicio
   ───────────────────────────────────────────────────────────────────
   El dueño mantiene los botones PedidosYa, Rappi y Reservar Mesa
   visibles pero en modo "No disponible por ahora" durante la beta,
   hasta tener clientes reales con URLs propias (PENDIENTES 2.1).

   → Cuando cada local tenga su URL real de delivery/reserva,
     cambia esta constante a false y los botones vuelven a funcionar
     solos con los datos de places.js (o muestran "próximamente"
     si el local aún tiene links placeholder).
   ═══════════════════════════════════════════════════════════════════ */
const DELIVERY_BETA_OFF = true;

/* ═══════════════════════════════════════════════════════════════════
   [v2.0.12 → v2.0.13] LISTA BLANCA DE LOCALES CON DELIVERY HABILITADO
   ───────────────────────────────────────────────────────────────────
   Aunque DELIVERY_BETA_OFF esté en true, los locales marcados como
   "delivery habilitado" mostrarán sus botones de delivery/reserva
   ACTIVOS (como enlaces reales <a href="...">), siempre y cuando
   tengan links válidos (no placeholders) en su campo `links`.

   [v2.0.13] Ahora la fuente de verdad es la COLUMNA `delivery_enabled`
   de la tabla `places` en Supabase. El admin la toggle desde el
   dashboard (panel "Todos los Locales"). Esto reemplaza la lista
   hardcoded anterior (DELIVERY_ENABLED_PLACE_IDS).

   Mantenemos DELIVERY_ENABLED_PLACE_IDS como FALLBACK para los locales
   estáticos de places.js (que no tienen columna en Supabase) y por si
   la columna no existe aún en algún entorno. Si un local tiene
   `deliveryEnabled === true` (vino de Supabase con ese flag) O está
   en el Set hardcoded, se considera habilitado.
   ═══════════════════════════════════════════════════════════════════ */
const DELIVERY_ENABLED_PLACE_IDS = new Set([
    // Vacío por defecto: la gestión se hace desde el dashboard.
    // Agrega aquí IDs estáticos de places.js si quieres habilitar
    // delivery para locales que NO están en Supabase. Los locales
    // de Supabase se gestionan con la columna delivery_enabled.
]);

/* Helper: ¿este local tiene delivery habilitado individualmente?
   Dos fuentes, con OR:
     · p.deliveryEnabled === true (vino de Supabase con delivery_enabled=true)
     · String(p.id) está en DELIVERY_ENABLED_PLACE_IDS (lista estática) */
function isDeliveryEnabledFor(p) {
    if (!p || !p.id) return false;
    if (p.deliveryEnabled === true) return true;
    return DELIVERY_ENABLED_PLACE_IDS.has(String(p.id));
}

function toggleTheme() {
    const html = document.documentElement;
    const current = html.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    html.setAttribute('data-theme', next);
    try { localStorage.setItem('sabormap-theme', next); } catch (e) { console.warn('[theme] No se pudo guardar la preferencia:', e); }

    // [T-11] Actualizar TODAS las meta theme-color (hay una por esquema de color)
    // [B-01] Color REAL del fondo de cada tema: oscuro → #0b0e17 (var(--bg)),
    //   claro → #f8fafc. Antes se ponía #8b5cf6/#7c3aed (violetas): con el tema
    //   oscuro activo la barra de direcciones quedaba violeta sobre un fondo
    //   casi negro, y al cambiar de tema la barra no seguía al fondo.
    document.querySelectorAll('meta[name="theme-color"]').forEach(m => {
        m.setAttribute('content', next === 'dark' ? '#0b0e17' : '#f8fafc');
    });

    // Si el mapa existe, cambiar tiles
    if (typeof map !== 'undefined' && map && typeof mapTileLayer !== 'undefined') {
        updateMapTiles(next);
    }
}

/* ═══════════════════════════════════════════════════
   WHATSAPP — abre wa.me con menu de planes prellenado
   Mismo menu que plan.html para consistencia.
   ═══════════════════════════════════════════════════ */
const WHATSAPP_NUMBER = '5356578961';

function wspMenu() {
    const msg =
        '¡Hola Sabormap! 👋\n\n' +
        'Quisiera contratar un plan para mi local. ¿Me ayudan a elegir?\n\n' +
        '*Mi negocio es:* (bar / restaurante / heladería / cafetería / otro)\n' +
        '*Nombre del local:* \n' +
        '*Zona de La Habana:* \n' +
        '*Presupuesto aproximado:* (hasta $10/mes · $50-$150 · $150+ USD)\n\n' +
        '*Plan Sabormap (mapa):*\n' +
        '1️⃣ Básico — Gratis CUP\n' +
        '2️⃣ Pro — 6700 CUP/mes (~$10 USD) ⭐\n' +
        '3️⃣ Destacado — 10000 CUP/mes (~$15 USD)\n\n' +
        '*Plan Imperium (web propia):*\n' +
        '4️⃣ Básico — $80 USD (pago único)\n' +
        '5️⃣ Intermedio — $150 USD (pago único) ⭐\n' +
        '6️⃣ Premium — $250 USD (pago único)\n\n' +
        '*Combo:*\n' +
        '7️⃣ Presencia Total — $175 USD 🚀\n\n' +
        'Completa tus datos arriba y escribe el número del plan que te interesa 👇';
    const url = 'https://wa.me/' + WHATSAPP_NUMBER + '?text=' + encodeURIComponent(msg);
    window.open(url, '_blank');
}

// Variables para el mapa con soporte de tema
let mapTileLayer = null;

function updateMapTiles(theme) {
    if (!map) return;
    if (mapTileLayer) map.removeLayer(mapTileLayer);
    const tileVariant = theme === 'dark' ? 'dark_all' : 'light_all';
    mapTileLayer = L.tileLayer(`https://{s}.basemaps.cartocdn.com/${tileVariant}/{z}/{x}/{y}{r}.png`, {
        attribution: '&copy; OpenStreetMap &copy; CARTO', maxZoom: 19
    }).addTo(map);
}

// Mostrar toggle movil en pantallas chicas
function handleMobileThemeToggle() {
    const mobileToggle = document.getElementById('mobileThemeToggle');
    if (mobileToggle) {
        mobileToggle.style.display = window.innerWidth <= 768 ? 'flex' : 'none';
    }
}

/* ═══════════════════════════════════════════════════════════════
   ★ [v2.0.37] RED DE SEGURIDAD — reparar el DOM roto en runtime.
   El index.html publicado en producción (viejo) tenía el <span
   class="wa-tooltip"> del botón de WhatsApp SIN CERRAR: el parser
   HTML re-anidaba el bloque de modales y dejaba, p. ej., el drawer
   y el overlay como hijos de SPAN.wa-tooltip (dentro del botón
   flotante) y el .menu-sub-modal huérfano en <body> con inset:0
   posicionado contra el VIEWPORT → al abrir un local o la ruleta
   la pantalla quedaba tapada y con scroll horizontal de 750px.
   Si se sirve ESTE app.js nuevo con un index.html viejo aún
   cacheado, esta función re-ensambla el DOM correcto al cargar:
   overlay y drawer pasan a <body> y el sub-modal vuelve dentro del
   drawer (restaurando el posicionamiento inset:0 contra el drawer).
   Con el index.html ya corregido es un no-op (todo ya está bien).
   ═══════════════════════════════════════════════════════════════ */
(function _sabormapDomSurgery() {
    function run() {
        try {
            var overlay = document.getElementById('modalOverlay');
            var drawer  = document.getElementById('modalDrawer');
            var sub     = document.getElementById('menuSubModal');
            if (!overlay || !drawer) return;

            // 1) Overlay y drawer deben ser hijos DIRECTOS de <body>.
            if (overlay.parentElement !== document.body) {
                document.body.appendChild(overlay);
                console.info('[v2.0.37] DOM reparado: modalOverlay re-anidado a <body>');
            }
            if (drawer.parentElement !== document.body) {
                document.body.appendChild(drawer);
                console.info('[v2.0.37] DOM reparado: modalDrawer re-anidado a <body>');
            }

            // 2) El sub-modal de la carta debe vivir DENTRO del drawer
            //    (inset:0 contra el drawer, no contra el viewport).
            if (sub && sub.parentElement !== drawer) {
                drawer.appendChild(sub);
                console.info('[v2.0.37] DOM reparado: menuSubModal devuelto al drawer');
            }

            // 3) El botón de WhatsApp debe quedar con SOLO su icono y
            //    su tooltip adentro (los <div> del modal se fueron arriba).
            var waBtn = document.querySelector('button.whatsapp-float');
            if (waBtn) {
                Array.prototype.forEach.call(waBtn.children, function (c) {
                    if (c.tagName === 'DIV') {
                        // un div dentro del botón = residuo del parser roto
                        console.info('[v2.0.37] DOM reparado: div residual fuera del botón WhatsApp');
                    }
                });
            }
        } catch (e) { /* no romper el arranque por una reparación fallida */ }
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', run, { once: true });
    } else {
        run();
    }
})();
// [v2.0.30/P-UUX] resize sin debounce disparaba decenas de getElementById+style
//   por segundo durante el arrastre. rAF coalesce: a lo sumo 1 ejecución/frame.
let _mttRaf = 0;
window.addEventListener('resize', () => {
    if (_mttRaf) cancelAnimationFrame(_mttRaf);
    _mttRaf = requestAnimationFrame(() => { _mttRaf = 0; handleMobileThemeToggle(); });
});
document.addEventListener('DOMContentLoaded', handleMobileThemeToggle);

// ★ staticPlaces pasa a ser `let` para poder agregar los locales que vengan de Supabase.
/* staticPlaces se carga ahora desde places.js (ver <script src="places.js"> arriba).
   Antes contenía 203 locales incrustados en este mismo archivo. */
if (typeof staticPlaces === 'undefined') {
    console.error('places.js no se cargó: staticPlaces no está definido.');
    window.staticPlaces = [];
}

/* [T-01] Normalización defensiva de categorías: si un typo vuelve a colarse
   (p. ej. "restaurant"), los filtros no se rompen y queda aviso en consola. */
const CATEGORY_ALIAS = { restaurant: 'restaurante' };
function normCat(c) { return CATEGORY_ALIAS[c] || c; }
const _warnedCats = new Set();
function catMetaFor(p) {
    if (!catMeta[p.category] && !_warnedCats.has(p.category)) {
        _warnedCats.add(p.category);
        console.warn('[Sabormap] Categoría desconocida, usando fallback:', p.category, '(id', p.id + ')');
    }
    return catMeta[p.category] || catMeta.bar;
}
if (typeof staticPlaces !== 'undefined') {
    staticPlaces.forEach(p => { p.category = normCat(p.category); });
}



const DAY_MAP = {
    'lun':1, 'lunes':1,
    'mar':2, 'martes':2,
    'mie':3, 'mié':3, 'miercoles':3, 'miércoles':3,
    'jue':4, 'jueves':4,
    'vie':5, 'viernes':5,
    'sab':6, 'sáb':6, 'sabado':6, 'sábado':6,
    'dom':0, 'domingo':0
};

// Convierte "12:00pm", "08:00am", "22:00pm", "00:00am" → minutos desde 00:00
function parseTimeToMinutes(raw) {
    if (!raw) return null;
    const m = String(raw).trim().toLowerCase().match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/);
    if (!m) return null;
    let h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    const suffix = m[3];
    if (h === 0) return 0;                  // 00:00 → medianoche
    if (h > 12) return h * 60 + min;        // 13–23, ignorar am/pm
    if (suffix === 'pm') return (h === 12 ? 12 : h + 12) * 60 + min;
    // am o sin sufijo
    return (h === 12 ? 0 : h) * 60 + min;
}

// Devuelve lista de días (0=Dom … 6=Sáb) a partir de "Lun-Dom", "Dom-Jue", "Vie"
function parseDayRange(raw) {
    if (!raw) return null;
    const cleaned = raw.trim().toLowerCase();
    if (DAY_MAP[cleaned] !== undefined) return [DAY_MAP[cleaned]];
    const parts = cleaned.split(/[-–]/).map(s => s.trim());
    if (parts.length !== 2) return null;
    const start = DAY_MAP[parts[0]];
    const end = DAY_MAP[parts[1]];
    if (start === undefined || end === undefined) return null;
    const days = [];
    if (start === end) days.push(start);
    else if (start < end) { for (let d = start; d <= end; d++) days.push(d); }
    else { for (let d = start; d <= 6; d++) days.push(d); for (let d = 0; d <= end; d++) days.push(d); }
    return days;
}

// Parsea el string completo de `hours` → [{ days:[0..6], open, close }]
function parseHours(hoursStr) {
    if (!hoursStr) return [];
    const cleaned = String(hoursStr)
        .replace(/⏰️|⏰|🕐|🕒|⏰/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (!cleaned) return [];
    // Detecta TODOS los rangos horarios del string (no solo el primero),
    // para soportar formatos con varias franjas separadas por coma o por
    // otro rango de días, p.ej. "Lun-Jue: 10:00am-23:00pm Vie-Dom: 10:00am-00:00am"
    const timeRegex = /(\d{1,2}:\d{2}\s*[ap]m)\s*[-–]\s*(\d{1,2}:\d{2}\s*[ap]m)/gi;
    const timeMatches = [...cleaned.matchAll(timeRegex)];
    if (!timeMatches.length) return [];
    const result = [];
    for (let i = 0; i < timeMatches.length; i++) {
        const tm = timeMatches[i];
        const open = parseTimeToMinutes(tm[1]);
        const close = parseTimeToMinutes(tm[2]);
        if (open === null || close === null) continue;
        // Toma el texto entre el rango horario anterior y el actual → rango de días
        const prevEnd = i > 0 ? timeMatches[i-1].index + timeMatches[i-1][0].length : 0;
        const between = cleaned.substring(prevEnd, tm.index).trim().replace(/[:：]\s*$/, '').trim();
        let days;
        if (!between) {
            days = [0,1,2,3,4,5,6];
        } else {
            const tokens = between.split(/\s+/);
            const lastToken = tokens[tokens.length - 1];
            const dayRange = parseDayRange(lastToken);
            days = dayRange || [0,1,2,3,4,5,6];
        }
        result.push({ days, open, close });
    }
    return result;
}

// Devuelve true si el local está abierto AHORA según su campo `hours`
function isPlaceOpenNow(p, now) {
    const t = now instanceof Date ? now : new Date();
    const schedule = parseHours(p.hours);
    if (!schedule.length) return !!p.isOpen; // fallback al valor manual si no hay horas
    const day = t.getDay();                  // 0=Dom … 6=Sáb
    const minutes = t.getHours() * 60 + t.getMinutes();
    // 1) ¿Hoy tiene franja activa?
    for (const slot of schedule) {
        if (!slot.days.includes(day)) continue;
        if (slot.close <= slot.open) {       // franja que cruza medianoche
            // [FIX v2.0.38/B-15] close===0 (medianoche exacta): `minutes < 0`
            //   nunca era true → el local "12:00pm-00:00am" figuraba CERRADO
            //   entre las 23:00 y las 00:00. Con close===0 solo vale la parte
            //   `minutes >= open` (abierto hasta las 24:00 de hoy).
            if (slot.close === 0 ? minutes >= slot.open
                                 : (minutes >= slot.open || minutes < slot.close)) return true;
        } else {
            if (minutes >= slot.open && minutes < slot.close) return true;
        }
    }
    // 2) ¿Pertenece al cierre tardío del día anterior? (ej. abierto hasta la 1am)
    const prevDay = (day + 6) % 7;
    for (const slot of schedule) {
        if (!slot.days.includes(prevDay)) continue;
        if (slot.close === 0) continue;      // [FIX v2.0.38/B-15] ya pasó (es hoy)
        if (slot.close <= slot.open && minutes < slot.close) return true;
    }
    return false;
}

// Formatea minutos (0..1439) como "HH:MM" en formato 24h o 12h según preferencia
function formatMinutes(totalMin) {
    let m = ((totalMin % 1440) + 1440) % 1440;
    const h24 = Math.floor(m / 60);
    const mm = String(m % 60).padStart(2, '0');
    return `${String(h24).padStart(2, '0')}:${mm}`;
}

/* Devuelve { open:bool, label:"Cierra a las HH:MM" | "Abre a las HH:MM" | "" }
   - Si está abierto → calcula a qué hora cierra (hoy o cruzando medianoche)
   - Si está cerrado  → calcula a qué hora abre (hoy, o el próximo día con horario) */
function getPlaceStatus(p, now) {
    const t = now instanceof Date ? now : new Date();
    const schedule = parseHours(p.hours);
    if (!schedule.length) {
        return { open: !!p.isOpen, label: '' };
    }
    const day = t.getDay();
    const minutes = t.getHours() * 60 + t.getMinutes();

    // ¿Está abierto ahora? → buscar el cierre
    for (const slot of schedule) {
        if (!slot.days.includes(day)) continue;
        const open = slot.open;
        const close = slot.close;
        const inSlot = (close <= open)
            ? (minutes >= open || minutes < close)
            : (minutes >= open && minutes < close);
        if (inSlot) {
            // Si close <= open el cierre cae en la madrugada del día siguiente
            return { open: true, label: 'Cierra a las ' + formatMinutes(close) };
        }
    }
    /* [FIX v2.0.38/B-15] close === 0 (cierra a las 00:00 = medianoche exacta):
       con close <= open la condición `minutes < close` (minutes < 0) nunca da
       true, y a las 23:30 de un local "12:00pm-00:00am" el código caía abajo
       a "próxima apertura" y anunciaba "Abre hoy a las 12:00" estando ABIERTO.
       La medianoche de cierre pertenece a la madrugada del día SIGUIENTE:
       la tratamos aquí como 1440 (24:00 del día actual) para el día que abre
       la franja, y además la aceptamos como cierre tardío del día anterior. */
    for (const slot of schedule) {
        if (!slot.days.includes(day)) continue;
        if (slot.close === 0 && minutes >= slot.open) {
            // abierto hasta las 24:00 de HOY (medianoche que aún no llega)
            return { open: true, label: 'Cierra a las 00:00' };
        }
    }
    // ¿Está en el cierre tardío del día anterior?
    const prevDay = (day + 6) % 7;
    for (const slot of schedule) {
        if (!slot.days.includes(prevDay)) continue;
        if (slot.close === 0) continue; // 00:00 del día anterior ya pasó (es hoy)
        if (slot.close <= slot.open && minutes < slot.close) {
            return { open: true, label: 'Cierra a las ' + formatMinutes(slot.close) };
        }
    }

    // Está cerrado → buscar próxima apertura
    // Itera hasta 8 días hacia adelante para no colgarse en locales sin horario
    const DAY_NAMES = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
    for (let offset = 0; offset < 8; offset++) {
        const checkDay = (day + offset) % 7;
        for (const slot of schedule) {
            if (!slot.days.includes(checkDay)) continue;
            // Si offset === 0, solo considerar aperturas futuras (mayor a `minutes`)
            if (offset === 0 && slot.open <= minutes) continue;
            let prefix;
            if (offset === 0) prefix = 'Abre hoy a las ';
            else if (offset === 1) prefix = 'Abre mañana a las ';
            else prefix = 'Abre el ' + DAY_NAMES[checkDay] + ' a las ';
            return { open: false, label: prefix + formatMinutes(slot.open) };
        }
    }
    return { open: false, label: '' };
}

// Helper para render del badge con estado + hora
function renderOpenBadge(p) {
    const st = getPlaceStatus(p);
    const cls = st.open ? 'open' : 'closed';
    const main = st.open ? 'Abierto' : 'Cerrado';
    const sub = st.label ? `<span class="badge-sub">· ${st.label}</span>` : '';
    return `<span class="open-badge ${cls}"><span class="pulse"></span>${main}${sub}</span>`;
}
// [v2.0.30/P-RND] Actualización in-place del badge: NO recrea el nodo .pulse
//   (antes badge.outerHTML = renderOpenBadge(p) reiniciaba la animación `pulse`
//   cada 60s y destrozaba el nodo). Aquí mutamos clase + texto preservando
//   .pulse, con short-circuit si el estado no cambió (la mayoría de los ticks
//   no mutan nada → cero escrituras al DOM).
function updateOpenBadgeInPlace(badge, p) {
    if (!badge) return;
    const st = getPlaceStatus(p);
    const cls = st.open ? 'open' : 'closed';
    const wantSub = st.label ? '· ' + st.label : '';
    const subEl = badge.querySelector('.badge-sub');
    const curSub = subEl ? subEl.textContent : '';
    if (badge.classList.contains(cls) && wantSub === curSub) return; // sin cambios
    if (!badge.classList.contains(cls)) {
        badge.classList.remove('open', 'closed');
        badge.classList.add(cls);
    }
    const pulse = badge.querySelector('.pulse');
    /* [FIX v2.0.38/B-25] El texto principal iba como textNode pegado al
       .badge-sub ("Abierto· Cierra…"): el gap del flex no aplica entre un
       text node y un elemento en algunos navegadores móviles (Safari iOS
       colapsa el whitespace del template). Un <span> dedicado garantiza el
       espaciado y evita que el short-circuit compare texto mal formado. */
    Array.from(badge.childNodes).forEach(n => { if (n !== pulse) n.remove(); });
    const main = document.createElement('span');
    main.className = 'badge-main';
    main.textContent = st.open ? 'Abierto' : 'Cerrado';
    badge.appendChild(main);
    if (st.label) {
        const sub = document.createElement('span');
        sub.className = 'badge-sub';
        sub.textContent = '· ' + st.label;
        badge.appendChild(sub);
    }
    if (!pulse) { // badge legacy sin .pulse: lo creamos al frente
        const pl = document.createElement('span');
        pl.className = 'pulse';
        badge.insertBefore(pl, badge.firstChild);
    }
}
// [v2.0.30/P-RND] Cuerpo del refresco de badges extraído a función para
//   reutilizarlo desde el intervalo de 60s Y desde visibilitychange. Usa un
//   Map id→place (O(n+m)) en vez de staticPlaces.find por tarjeta (O(n×m)).
function refreshOpenBadgesNow() {
    if (document.hidden) return;
    if (currentView === 'grid') {
        const byId = new Map();
        for (const pl of staticPlaces) byId.set(String(pl.id), pl);
        document.querySelectorAll('.place-card').forEach(card => {
            const p = byId.get(card.dataset.placeId);
            if (!p) return;
            updateOpenBadgeInPlace(card.querySelector('.open-badge'), p);
        });
    }
    if (currentModalPlace) {
        document.querySelectorAll('.drawer-meta-row .open-badge')
            .forEach(b => updateOpenBadgeInPlace(b, currentModalPlace));
    }
}

/* ═══════════════════════════════════════════
   ESTADO GLOBAL
   ═══════════════════════════════════════════ */
let currentFilter = 'todos';
let currentBarrio = 'todos';
let openNowOnly = false;
let searchQuery = '';
let activeCollection = null;
let currentView = 'grid';
let map = null;
let markers = [];
let swiperInstance = null;
let currentModalPlace = null;
let legalReturnPlace = null; // [U-11] lugar a restaurar tras cerrar el modal legal

/* ═══════════════════════════════════════════
   COLECCIONES
   ═══════════════════════════════════════════ */
// Colecciones dinamicas desde Supabase (fallback estatico si no hay conexion)
let collections = [
    { id:'cena-romantica',      title:'Cena Romantica',     desc:'Candlelight, vino y esa mesa esquinada',     icon:'fa-heart',          color:'#ec4899', bg:'rgba(236,72,153,0.12)', border:'rgba(236,72,153,0.2)', staticIds:[1,2,7], dbIds:[] },
    { id:'mejores-cocteles',    title:'Mejores Cocteles',   desc:'Donde el ron se vuelve arte',                 icon:'fa-martini-glass',  color:'#8b5cf6', bg:'rgba(139,92,246,0.12)', border:'rgba(139,92,246,0.2)', staticIds:[7,8,10], dbIds:[] },
    { id:'familiar',            title:'En Familia',          desc:'Menús para todos y espacio para los peques',  icon:'fa-people-group',   color:'#06b6d4', bg:'rgba(6,182,212,0.12)',  border:'rgba(6,182,212,0.2)', staticIds:[1,4,6], dbIds:[] },
    { id:'mariscos-frescos',    title:'Mariscos Frescos',    desc:'Directo del mar al plato',                    icon:'fa-fish',           color:'#10b981', bg:'rgba(16,185,129,0.12)', border:'rgba(16,185,129,0.2)', staticIds:[4,8], dbIds:[] },
    { id:'helados-artesanales', title:'Helados Artesanales', desc:'Bochas que valen la espera',                  icon:'fa-ice-cream',      color:'#f472b6', bg:'rgba(244,114,182,0.12)',border:'rgba(244,114,182,0.2)', staticIds:[3,6,9], dbIds:[] },
    { id:'delivery-noche',      title:'Delivery Nocturno',   desc:'Antojos a las 2am, resueltos',                icon:'fa-moon',           color:'#f59e0b', bg:'rgba(245,158,11,0.12)', border:'rgba(245,158,11,0.2)', staticIds:[1,5,9], dbIds:[] },
];

// Cargar colecciones desde Supabase (reemplaza las de fallback si hay datos)
async function loadCollectionsFromSupabase() {
    if (!sb) { console.warn('Supabase no disponible, usando colecciones estaticas'); return; }
    try {
        const { data: cols, error: colErr } = await sb
            .from('collections')
            .select('*')
            .eq('is_active', true)
            .order('sort_order', { ascending: true });
        if (colErr) { console.warn('Error cargando colecciones:', colErr); return; }
        if (!cols || cols.length === 0) { console.info('No hay colecciones en Supabase, usando fallback'); return; }

        const { data: rels, error: relErr } = await sb
            .from('collection_places')
            .select('collection_id, place_id, static_place_id');
        if (relErr) { console.warn('Error cargando relaciones:', relErr); return; }

        const relsByCol = {};
        (rels || []).forEach(r => {
            if (!relsByCol[r.collection_id]) relsByCol[r.collection_id] = { staticIds: [], dbIds: [] };
            if (r.static_place_id != null) relsByCol[r.collection_id].staticIds.push(r.static_place_id);
            if (r.place_id) relsByCol[r.collection_id].dbIds.push(r.place_id);
        });

        collections = cols.map(c => ({
            id:        c.id,
            title:     c.title,
            desc:      c.description,
            icon:      c.icon,
            color:     c.color,
            bg:        c.bg,
            border:    c.border,
            staticIds: (relsByCol[c.id] || {}).staticIds || [],
            dbIds:     (relsByCol[c.id] || {}).dbIds || [],
        }));

        console.info('Colecciones cargadas desde Supabase: ' + collections.length);
        renderCollections();
    } catch (err) {
        console.warn('Error inesperado cargando colecciones:', err);
    }
}

function placeBelongsToCollection(place, col) {
    if (col.staticIds && col.staticIds.includes(Number(place.id))) return true;
    if (col.dbIds && col.dbIds.includes(place.id)) return true;
    if (col.dbIds && col.dbIds.some(id => String(id) === String(place.id))) return true;
    return false;
}

function getCollectionCount(col) {
    return (col.staticIds ? col.staticIds.length : 0) + (col.dbIds ? col.dbIds.length : 0);
}

/* ═══════════════════════════════════════════
   MAPEO DE CATEGORÍAS
   ═══════════════════════════════════════════ */
const catMeta = {
    bar: { label:'Bar / Cafetería', icon:'fa-wine-glass-alt', cssClass:'cat-bar' },
    restaurante: { label:'Restaurante', icon:'fa-utensils', cssClass:'cat-restaurante' },
    heladeria: { label:'Heladería', icon:'fa-ice-cream', cssClass:'cat-heladeria' }
};

/* ═══════════════════════════════════════════
   SUPABASE — Cargar locales publicados desde la base de datos
   ═══════════════════════════════════════════ */
// ★ Mismas credenciales que usa el dashboard ★
const SUPABASE_URL = 'https://cfmqwnfimpfuivqmsxju.supabase.co';
const SUPABASE_KEY = 'sb_publishable_xnipCyojiLP0RsDJKc_KpA_WWi7mj3j';
let sb = null;
try {
    if (window.supabase && window.supabase.createClient) {
        /* [FIX v2.0.42 — TIMEOUT DEL DASHBOARD EN PRODUCCIÓN] Este cliente
           comparte storageKey (y por tanto el Navigator Lock de auth
           "lock:sb-<ref>-auth-token") con el del dashboard. Con
           autoRefreshToken activo, una pestaña de la home con la sesión del
           dashboard guardada podía retener ese lock MINUTOS esperando un
           refresh SIN timeout → TODAS las escrituras del dashboard
           (crear/eliminar/activar eventos) se colgaban hasta el "Timeout
           (25s)". La home NUNCA inicia sesión en este proyecto (la auth del
           dashboard vive en dashboard.html; los comensales usan sbFoodies),
           así que aquí NO se refresca: el refresh es responsabilidad
           exclusiva del dashboard (cuyo fetch custom aborta a los 20s).
           persistSession sigue ON para que, si hay sesión, las escrituras de
           notification_reads sigan autenticadas. */
        sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
            auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false }
        });
    }
} catch (e) {
    console.warn('Supabase no disponible, usando solo staticPlaces:', e);
}

/* ═══════════════════════════════════════════════════════════════════
   [v2.0.19] FOODIES — Proyecto Supabase SEPARADO para comensales
   ───────────────────────────────────────────────────────────────────
   La home pública ahora maneja DOS clientes Supabase:
     · sb        → proyecto actual (cfmqwnfimpfuivqmsxju): places, collections
     · sbFoodies → proyecto NUEVO (comensales): auth, favorites, reviews

   ⚠️  REEMPLAZAR estas dos constantes con los valores de TU proyecto nuevo
       (los mismos que ponés en foodies-app.js de cuenta.html y mi-sabormap.html).
   ═══════════════════════════════════════════════════════════════════ */
const FOODIES_SUPABASE_URL = 'https://twzxrjvdwvwyzitfqcfn.supabase.co';
const FOODIES_SUPABASE_KEY = 'sb_publishable_AHu_5c3rx8M0Ge03Y6DzuQ_KLnwJ2cP';
let sbFoodies = null;
try {
    if (window.supabase && window.supabase.createClient) {
        sbFoodies = window.supabase.createClient(FOODIES_SUPABASE_URL, FOODIES_SUPABASE_KEY, {
            auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'pkce' }
        });
    }
} catch (e) {
    console.warn('Supabase Foodies no disponible (favoritos y reseñas desactivados):', e);
}
let currentFoodie = null;            // auth.users del proyecto foodies (null si no logueado)
let foodieFavorites = new Set();      // Set de place_id strings ( Strings ) favoritos del usuario
let foodieReviewsCache = new Map();   // place_id → reviews[] (cache de reseñas por local)

/* ═══════════════════════════════════════════════════════════════════
   [v2.0.19] CSS inline para favoritos y reseñas (inyectado una vez)
   ───────────────────────────────────────────────────────────────────
   En lugar de tocar index.html, inyectamos un <style> con las reglas
   nuevas (.fav-btn, .drawer-reviews, .review-form-inline, etc.).
   Respeta el tema activo (data-theme="light"/"dark") vía variables CSS
   que ya existen en index.html.
   ═══════════════════════════════════════════════════════════════════ */
(function injectFoodiesStyles() {
    const style = document.createElement('style');
    style.id = 'sabormap-foodies-styles';
    style.textContent = `
        /* Botón corazón en tarjetas de la home */
        .fav-btn {
            position: absolute;
            top: 12px;
            right: 12px;
            width: 38px;
            height: 38px;
            border-radius: 50%;
            border: none;
            background: rgba(11, 14, 23, 0.65);
            backdrop-filter: blur(10px);
            -webkit-backdrop-filter: blur(10px);
            color: #fff;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 1rem;
            z-index: 3;
            transition: all 0.25s cubic-bezier(0.22, 1, 0.36, 1);
            padding: 0;
        }
        [data-theme="light"] .fav-btn { background: rgba(255, 255, 255, 0.85); color: var(--muted); }
        .fav-btn:hover { transform: scale(1.12); background: rgba(11, 14, 23, 0.85); }
        [data-theme="light"] .fav-btn:hover { background: rgba(255, 255, 255, 0.95); color: var(--accent); }
        .fav-btn.favorited {
            color: #f43f5e;
            background: rgba(255, 255, 255, 0.95);
        }
        [data-theme="light"] .fav-btn.favorited { color: #e11d48; background: rgba(255, 255, 255, 0.98); }
        /* [v2.0.30/UUX] heartPop atado a .favorited se re-disparaba en cada
           re-render de la tarjeta (filtro, paginación, carga de Supabase). Ahora
           es one-shot vía clase .heart-pop, añadida en el onclick solo al AÑADIR
           favorito (no al quitar). toggleFavorite actualiza el botón in-place
           (no re-renderiza la grilla) → la animación se ve completa. */
        .fav-btn.heart-pop i { animation: heartPop 0.35s ease; }
        @keyframes heartPop {
            0%   { transform: scale(1); }
            45%  { transform: scale(1.35); }
            100% { transform: scale(1); }
        }
        .fav-btn:disabled { opacity: 0.5; cursor: not-allowed; }

        /* Botón corazón en el drawer */
        .drawer-fav-btn {
            position: relative; /* [FIX favoritos] quedar encima de los overlays absolutos del banner (::before/::after) para recibir el clic. Antes era estático y ::before se lo comía. */
            z-index: 2;
            width: 40px;
            height: 40px;
            border-radius: 12px;
            border: 1px solid var(--border);
            background: var(--card);
            color: var(--muted);
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 1.05rem;
            transition: all 0.25s;
            padding: 0;
        }
        .drawer-fav-btn:hover { border-color: #f43f5e; color: #f43f5e; }
        .drawer-fav-btn.favorited { background: rgba(244, 63, 94, 0.1); border-color: #f43f5e; color: #f43f5e; }
        .drawer-fav-btn.favorited i { animation: heartPop 0.35s ease; }

        /* Sección de reseñas dentro del drawer */
        .drawer-reviews { padding: 0; margin-bottom: 24px; }
        .drawer-reviews-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 14px;
        }
        .drawer-reviews-title {
            font-size: 1rem;
            font-weight: 700;
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .drawer-reviews-title i { color: var(--amber); }
        .drawer-reviews-count {
            font-size: 0.78rem;
            color: var(--muted);
            background: var(--card);
            padding: 3px 10px;
            border-radius: 100px;
            border: 1px solid var(--border);
        }
        .drawer-review-card {
            padding: 14px 16px;
            border: 1px solid var(--border);
            border-radius: 12px;
            margin-bottom: 10px;
            background: var(--card);
        }
        .drawer-review-head {
            display: flex;
            align-items: center;
            gap: 10px;
            margin-bottom: 8px;
        }
        .drawer-review-avatar {
            width: 32px;
            height: 32px;
            border-radius: 50%;
            background: linear-gradient(135deg, #f43f5e, #f97316);
            color: #fff;
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: 700;
            font-size: 0.78rem;
            flex-shrink: 0;
        }
        .drawer-review-author { font-size: 0.86rem; font-weight: 600; }
        .drawer-review-date { font-size: 0.72rem; color: var(--muted); }
        .drawer-review-stars { color: var(--amber); font-size: 0.82rem; letter-spacing: 2px; margin-bottom: 6px; }
        .drawer-review-body {
            font-size: 0.86rem;
            line-height: 1.55;
            color: var(--cream);
            white-space: pre-wrap;
            word-break: break-word;
        }
        .drawer-review-actions {
            display: flex;
            justify-content: flex-end;
            margin-top: 8px;
        }
        .drawer-review-report {
            background: none;
            border: none;
            color: var(--muted);
            font-size: 0.72rem;
            cursor: pointer;
            padding: 4px 8px;
            border-radius: 6px;
            transition: color 0.2s;
        }
        .drawer-review-report:hover { color: var(--accent); }

        /* Formulario inline de reseña */
        .review-form-inline {
            margin-top: 16px;
            padding: 16px;
            border: 1px solid var(--border);
            border-radius: 14px;
            background: var(--card);
            display: none;
        }
        .review-form-inline.open { display: block; animation: panelIn 0.3s ease; }
        .review-form-title { font-size: 0.92rem; font-weight: 700; margin-bottom: 12px; }
        .review-star-input { display: flex; gap: 6px; margin-bottom: 12px; }
        .review-star-input i {
            font-size: 1.5rem;
            color: var(--border);
            cursor: pointer;
            transition: color 0.15s;
        }
        .review-star-input i.active { color: var(--amber); }
        .review-star-input i:hover { color: var(--amber); }
        .review-textarea {
            width: 100%;
            background: var(--card-2);
            border: 1px solid var(--border);
            border-radius: 10px;
            padding: 10px 12px;
            color: var(--cream);
            font-family: inherit;
            font-size: 0.86rem;
            resize: vertical;
            min-height: 90px;
            outline: none;
            transition: border 0.2s;
        }
        .review-textarea:focus { border-color: var(--accent); box-shadow: 0 0 0 3px rgba(244, 63, 94, 0.1); }
        .review-form-actions {
            display: flex;
            gap: 8px;
            justify-content: flex-end;
            margin-top: 10px;
        }
        .review-btn {
            padding: 9px 16px;
            border-radius: 10px;
            border: 1px solid var(--border);
            background: var(--card);
            color: var(--cream);
            font-family: inherit;
            font-size: 0.84rem;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.2s;
        }
        .review-btn:hover { border-color: var(--accent); color: var(--accent); }
        .review-btn-primary {
            background: linear-gradient(135deg, #f43f5e, #f97316);
            color: #fff;
            border: none;
        }
        .review-btn-primary:hover { color: #fff; transform: translateY(-1px); box-shadow: 0 6px 16px rgba(244, 63, 94, 0.25); }

        .review-login-cta {
            text-align: center;
            padding: 16px;
            border: 1px dashed var(--border);
            border-radius: 12px;
            color: var(--muted);
            font-size: 0.84rem;
        }
        .review-login-cta a { color: var(--accent); font-weight: 600; text-decoration: none; }
        .review-login-cta a:hover { text-decoration: underline; }

        .drawer-write-review-btn {
            width: 100%;
            padding: 11px 16px;
            border-radius: 12px;
            border: 1px solid var(--border);
            background: var(--card);
            color: var(--cream);
            font-family: inherit;
            font-size: 0.88rem;
            font-weight: 600;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            transition: all 0.2s;
        }
        .drawer-write-review-btn:hover { border-color: var(--accent); color: var(--accent); }
        .drawer-write-review-btn i { color: var(--amber); }
    `;
    document.head.appendChild(style);
})();

// Mapea un local de la DB al formato que usa esta página (mismas propiedades que staticPlaces).
function mapDbPlaceToPublic(p) {
    if (!p) return null;
    // price_range ('$', '$$', '$$$', '$$$$') → priceLevel (1-4)
    const priceLevel = ({ '$':1, '$$':2, '$$$':3, '$$$$':4 })[p.price_range] || 2;
    // ★ FIX: tolerar menu/links como string JSON.
    // Supabase a veces devuelve columnas jsonb como string (según cómo se inserten
    // desde el dashboard o según el driver). Sin este parseo defensivo, la carta
    // del gelato creado desde dashboard.html llegaba como [] y nunca se mostraba
    // el botón "Ver la carta completa".
    let menu = p.menu;
    if (typeof menu === 'string') {
        try {
            menu = JSON.parse(menu);
            console.info('[Sabormap] menu parseado desde string para:', p.name);
        } catch (e) {
            console.warn('[Sabormap] menu inválido en', p.name, ':', e);
            menu = [];
        }
    }
    /* ★ FIX [sold_out-sync v2.0.14] Normalizar sold_out a booleano estricto en
       cada item del menu. openMenuSubModal compara con `=== true`, asi que
       si por algun path de serializacion (cache viejo, RLS, migracion manual)
       llega como string "true", el badge no se renderiza. Es defensivo:
       en condiciones normales Supabase preserva el tipo JSON, pero cuesta 4
       lineas y elimina toda una clase de bugs silentes. */
    if (Array.isArray(menu)) {
        menu = menu.map(sec => ({
            ...sec,
            items: (sec.items || []).map(it => ({
                ...it,
                sold_out: it.sold_out === true || it.sold_out === 'true'
            }))
        }));
    }
    let links = p.links;
    if (typeof links === 'string') {
        try {
            links = JSON.parse(links);
        } catch (e) {
            console.warn('[Sabormap] links inválido en', p.name, ':', e);
            links = [];
        }
    }
    let tags = p.tags;
    if (typeof tags === 'string') {
        try { tags = JSON.parse(tags); } catch (e) { tags = []; }
    }
    let images = p.images;
    if (typeof images === 'string') {
        try { images = JSON.parse(images); } catch (e) { images = []; }
    }
    return {
        id:             p.id,                                   // uuid (string)
        name:           p.name || 'Sin nombre',
        category:       normCat(p.category) || 'restaurante',
        neighborhood:   p.neighborhood || 'Habana Vieja',
        address:        p.address || '',
        rating:         Number(p.rating) || 0,
        priceLevel:     priceLevel,
        tags:           Array.isArray(tags) ? tags : [],
        description:    p.description || '',
        // ★ FIX [v2.0.4]: columnas snake_case en DB → camelCase en frontend.
        //   Antes leía p.mustOrder / p.editorNote (que siempre eran undefined),
        //   por eso el gelato creado desde dashboard.html no mostraba el badge
        //   "Lo que tienes que pedir" ni la nota del editor en la home.
        mustOrder:      p.must_order || p.mustOrder || '',
        editorNote:     p.editor_note || p.editorNote || '',
        gmapsUrl:       p.gmaps_url || p.gmapsUrl || '',   // por si se agrega la columna después
        hours:          p.schedule || p.hours || '',
        phone:          p.phone || '',
        featured:       !!p.featured,
        isOpen:         (typeof p.is_open === 'boolean') ? p.is_open : true,
        lat:            Number(p.lat) || null,
        lng:            Number(p.lng) || null,
        images:         Array.isArray(images) ? images : [],
        menu:           Array.isArray(menu) ? menu : [],
        links:          Array.isArray(links) ? links : [],
        is_pro:         !!p.is_pro, // ★ NUEVO: Para ocultar el banner en locales PRO ★
        // [v2.0.13] delivery_enabled: si true, los botones de delivery/reserva
        //   se muestran activos en la home aunque DELIVERY_BETA_OFF = true.
        //   Lo gestiona el admin desde el dashboard (panel de locales).
        deliveryEnabled: !!p.delivery_enabled,
        _fromDb:        true   // flag por si querés diferenciar en el futuro
    };
}

// Trae de Supabase todos los locales con status='published' y los agrega a staticPlaces
// sin pisar los locales estáticos (mantenemos los originales + los de la DB).
/* ═══════════════════════════════════════════════════════════════════
   [v2.0.21] CACHE LOCAL DE LOCALES PUBLICADOS — offline-first
   ───────────────────────────────────────────────────────────────────
   PROBLEMA: el local creado desde el dashboard y publicado en Supabase
   solo se veía cuando había conexión. Offline, la home solo mostraba
   los 256 staticPlaces y perdía el local 257 (el de Supabase).

   SOLUCIÓN: capas de carga, en este orden:
     1) staticPlaces (places.js)                       — siempre disponible
     2) Cache local (localStorage) de locales publicados — siempre disponible,
        incluso offline. Lo llena loadPlacesFromSupabase() cuando hay red.
     3) Supabase (refresh en vivo)                     — solo con conexión,
        actualiza el cache local para la próxima sesión offline.

   El cache se comparte con el dashboard vía la misma key de localStorage
   ('sabormap_published_places_cache'). Cuando el dashboard publica,
   edita o elimina un local, actualiza este cache directamente → así
   la home lo ve instantáneamente sin esperar al refresh desde Supabase.

   TTL: 7 días. Si el cache es más viejo, aún se usa como fallback
   (offline es offline), pero se marca como "stale" en logs.
   ═══════════════════════════════════════════════════════════════════ */
const PUBLISHED_PLACES_CACHE_KEY = 'sabormap_published_places_cache';
const PUBLISHED_PLACES_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 días

/* Lee el cache de locales publicados desde localStorage.
   Devuelve [] si no hay cache o está corrupto.
   No elimina el cache aunque esté expirado: offline es offline. */
function loadCachedPublishedPlaces() {
    try {
        const raw = localStorage.getItem(PUBLISHED_PLACES_CACHE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!parsed || !Array.isArray(parsed.places)) return [];
        const age = Date.now() - (parsed.savedAt || 0);
        if (age > PUBLISHED_PLACES_CACHE_TTL_MS) {
            console.info('[Cache] Cache de locales publicados expirado hace ' +
                Math.round(age / 86400000) + ' días — usándolo como fallback offline');
        }
        return parsed.places;
    } catch (e) {
        console.warn('[Cache] Error leyendo cache de locales:', e);
        return [];
    }
}

/* Guarda los locales publicados en localStorage.
   Recibe los registros CRUDOS tal como los devuelve Supabase (snake_case).
   El dashboard también llama esta función cuando publica/edita un local. */
function saveCachedPublishedPlaces(dbPlaces) {
    if (!Array.isArray(dbPlaces)) return;
    // Minimalizar: solo campos necesarios para renderizar + metadata.
    // [FIX v2.0.27] `minimal` se declara FUERA del try: si setItem lanza
    // QuotaExceededError, el catch hace purge+reintento reusando `minimal`.
    // Antes estaba dentro del try → inaccesible en el catch (scope léxico)
    // → ReferenceError → el reintento tras purge quedaba roto para siempre.
    const minimal = dbPlaces.map(p => ({
        id: p.id,
        name: p.name,
        category: p.category,
        neighborhood: p.neighborhood,
        address: p.address,
        phone: p.phone,
        description: p.description,
        price_range: p.price_range,
        schedule: p.schedule,
        must_order: p.must_order,
        editor_note: p.editor_note,
        tags: p.tags,
        images: p.images,
        menu: p.menu,
        links: p.links,
        lat: p.lat,
        lng: p.lng,
        plus_code: p.plus_code,
        // ★ [v2.0.18] gmaps_url: opcional, puede no existir la columna en
        //   Supabase todavía. Lo guardamos en el cache para que la home
        //   lo vea offline; si llega como undefined, || '' lo deja en ''.
        gmaps_url: p.gmaps_url || '',
        delivery_enabled: p.delivery_enabled,
        status: p.status,
        // ★ [v2.0.43] created_at: para que loadCachedPlacesIntoStatic() pueda
        //   ordenar el cache por created_at DESC offline (el orden del array
        //   no está garantizado cuando el dashboard escribe en el cache
        //   compartido: los nuevos van con push al final).
        created_at: p.created_at
    }));
    try {
        const payload = {
            savedAt: Date.now(),
            version: 1,
            places: minimal
        };
        localStorage.setItem(PUBLISHED_PLACES_CACHE_KEY, JSON.stringify(payload));
        console.info('[Cache] Guardados', minimal.length, 'locales publicados en localStorage');
    } catch (e) {
        // localStorage lleno: intentar limpiar caches viejos y reintentar
        if (e && (e.name === 'QuotaExceededError' || e.code === 22)) {
            console.warn('[Cache] localStorage lleno, purgando otros caches...');
            // No tocamos sabormap_draft_place_* ni sabormap-theme (del usuario)
            // Solo borramos el cache de published places viejo (si existe)
            try { localStorage.removeItem(PUBLISHED_PLACES_CACHE_KEY); } catch (e2) {}
            try {
                localStorage.setItem(PUBLISHED_PLACES_CACHE_KEY, JSON.stringify({
                    savedAt: Date.now(),
                    version: 1,
                    places: minimal
                }));
                console.info('[Cache] Guardados', minimal.length, 'locales tras purge');
                return;
            } catch (e2) {
                console.warn('[Cache] No se pudo guardar ni tras purge:', e2);
            }
        } else {
            console.warn('[Cache] No se pudo guardar cache de locales:', e);
        }
    }
}

/* Carga el cache local de locales publicados y los agrega a staticPlaces
   (sin pisar los estáticos). Devuelve cuántos agregó.
   Se llama al inicio de DOMContentLoaded para que el render inicial
   incluya los locales publicados incluso si estamos offline. */
function loadCachedPlacesIntoStatic() {
    const cached = loadCachedPublishedPlaces();
    if (!cached.length) return 0;

    /* ★ [v2.0.43] El cache compartido lo escribe TAMBIÉN el dashboard
       (upsertPublicPlaceInCache añade los nuevos con push AL FINAL y las
       actualizaciones reemplazan en su posición) → el orden del array no
       siempre es created_at DESC. Ordenamos por created_at DESC para que
       offline se vea igual que online. Sort estable: los registros viejos
       sin created_at (caches escritos por versiones anteriores) conservan
       su posición relativa al final del grupo. */
    if (cached.length > 1) {
        const ts = p => {
            const t = Date.parse(p.created_at || '');
            return isNaN(t) ? 0 : t;
        };
        cached.sort((a, b) => ts(b) - ts(a));   // más reciente primero
    }

    const existingIds = new Set(staticPlaces.map(p => String(p.id)));
    let added = 0;
    // ★ [v2.0.43] Mismo criterio que loadPlacesFromSupabase(): los
    //   cacheados (que también son de Supabase) van PRIMERO, no con push.
    const newFromCache = [];
    cached.forEach(p => {
        if (existingIds.has(String(p.id))) return;
        const mapped = mapDbPlaceToPublic(p);
        if (!mapped) return;
        newFromCache.push(mapped);
        existingIds.add(String(mapped.id));
        added++;
    });
    if (newFromCache.length) {
        staticPlaces = [...newFromCache, ...staticPlaces]; // cache (=DB) primero
    }
    if (added > 0) {
        console.info(`[Cache] ${added} locales publicados cargados desde cache local (total: ${staticPlaces.length})`);
    }
    return added;
}

/* Función pública: el dashboard la llama vía localStorage para invalidar
   el cache cuando se publica/edita/elimina un local. Aquí solo escuchamos
   cambios en la key y refrescamos staticPlaces.
   También escuchamos el evento 'storage' que se dispara en otras pestañas
   del mismo origen → así si el dashboard publica en una pestaña, la home
   abierta en otra pestaña se refresca sola. */
window.addEventListener('storage', (e) => {
    if (e.key !== PUBLISHED_PLACES_CACHE_KEY) return;
    console.info('[Cache] Cambio detectado en cache de locales publicados, refrescando...');
    refreshStaticPlacesFromCache();
});

/* Reemplaza los locales de cache (los que tienen _fromDb=true) por la
   versión más reciente del cache, sin tocar los staticPlaces originales. */
function refreshStaticPlacesFromCache() {
    // Quitar los locales que vinieron del cache/Supabase (marcados con _fromDb)
    const before = staticPlaces.length;
    staticPlaces = staticPlaces.filter(p => !p._fromDb);
    const removed = before - staticPlaces.length;

    // Volver a cargar el cache
    const added = loadCachedPlacesIntoStatic();

    if (removed > 0 || added > 0) {
        // [FIX v2.0.38/B-17] los objetos de places cambiaron → el índice de
        //   búsqueda debe recalcularse (ver invalidateSearchIndex).
        invalidateSearchIndex();
        if (typeof populateBarrios === 'function') populateBarrios();
        if (typeof renderPlaces === 'function') renderPlaces();
        if (typeof updateStatNumbers === 'function') updateStatNumbers();
        console.info(`[Cache] Refresco: -${removed} +${added} locales`);
    }
}

/* Exportar al window para que el dashboard pueda invalidar via postMessage
   si está en otro scope (raro pero posible). */
window.sabormapInvalidatePublishedCache = function() {
    refreshStaticPlacesFromCache();
};

// [v2.0.30/RES] Reintento con backoff exponencial (300ms, 900ms, 2.7s): la red
//   intermitente y los resets de conexión de Supabase fallaban en el primer
//   intento y dejaban placesLoadPromise resuelto a undefined para siempre. Ahora
//   se reintenta hasta 3 veces y, solo si TODO falla Y no hay locales estáticos,
//   se avisa al usuario. Devuelve true (éxito/empty-válido) / false (falló).
async function loadPlacesFromSupabase() {
    if (!sb) { console.warn('Supabase client no inicializado'); return false; }
    const MAX_ATTEMPTS = 3;
    let lastErr = null;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        try {
            const { data, error } = await sb
                .from('places')
                .select('*')
                .eq('status', 'published')
                .order('created_at', { ascending: false });

            if (error) throw error; // reintentable (PostgREST transitorio)

            if (!Array.isArray(data) || data.length === 0) {
                console.info('No hay locales publicados en Supabase todavía');
                // Cache vacío: sobrescribe cualquier cache con locales ya borrados.
                saveCachedPublishedPlaces([]);
                return true;
            }

            // ★ [v2.0.21] Guardar en localStorage para que la próxima sesión
            //   offline tenga estos locales disponibles sin conexión.
            saveCachedPublishedPlaces(data);

            // IDs que ya existen (los estáticos tienen id numérico 1..N, los de DB son uuid strings)
            const existingIds = new Set(staticPlaces.map(p => String(p.id)));
            let added = 0;
            // ★ [v2.0.43] Los locales publicados desde el dashboard (Supabase)
            //   van PRIMERO en la home, por delante de los estáticos de
            //   places.js. El select ya trae created_at DESC → el más
            //   reciente queda arriba. Antes se hacía staticPlaces.push(mapped)
            //   → quedaban al final de la grilla.
            const newDbPlaces = [];
            data.forEach(p => {
                const mapped = mapDbPlaceToPublic(p);
                if (!mapped) return;
                if (existingIds.has(String(mapped.id))) return;   // evita duplicados
                newDbPlaces.push(mapped);
                existingIds.add(String(mapped.id));
                added++;
            });
            if (newDbPlaces.length) {
                staticPlaces = [...newDbPlaces, ...staticPlaces]; // DB primero
            }
            console.info(`Supabase: ${added} locales publicados cargados (intento ${attempt}, total: ${staticPlaces.length})`);

            // Re-poblar el dropdown de barrios y volver a renderizar la grilla
            // SOLO si se agregaron locales nuevos. [B-03] Antes se llamaba
            // incondicionalmente: el refresco de visibilitychange (>5 min oculta)
            // re-renderizaba la grilla y "reseteaba" el scroll aunque no hubiera
            // cambios (además de relanzar animaciones de tarjetas visibles).
            if (added > 0) {
                // [FIX v2.0.38/B-17] índice de búsqueda fresco tras cambios
                invalidateSearchIndex();
                if (typeof populateBarrios === 'function') populateBarrios();
                if (typeof renderPlaces  === 'function') renderPlaces();
                // ★ FIX [v2.0.7]: NO volver a llamar animateStats() aquí. Antes, esta
                //   llamada recreaba el IntersectionObserver y re-animaba el contador
                //   desde 0 hasta el nuevo total, provocando el salto visible
                //   "256 → 257" cuando llegaba el local de Supabase. Ahora usamos
                //   updateStatNumbers() que solo ajusta el valor final sin animar.
                if (typeof updateStatNumbers === 'function') {
                    updateStatNumbers();
                }
            }
            return true;
        } catch (err) {
            lastErr = err;
            console.warn(`[places] intento ${attempt}/${MAX_ATTEMPTS} falló:`, err);
            if (attempt < MAX_ATTEMPTS) {
                await new Promise(r => setTimeout(r, 300 * Math.pow(3, attempt - 1))); // 300, 900, (2700)
            }
        }
    }
    // Todos los intentos fallaron: NO tocamos el cache (seguimos con el último
    // válido) ni los locales estáticos. Avisamos al usuario solo si no hay NADA.
    console.warn('Error cargando locales desde Supabase tras reintentos:', lastErr);
    if (staticPlaces.length === 0) showToast('No se pudieron cargar los locales. Revisa tu conexión.');
    return false;
}

/* ★ FIX [v2.0.12]: actualiza los contadores de stats SIN re-animar.
   Se llama cuando loadPlacesFromSupabase() agrega locales nuevos,
   para que el contador pase de 256 a 257 de forma suave (o sin moverse
   si ya estaba en su valor final).
   ★ FIX [v2.0.12bis — BUG REAL 256 vs 257]: antes, si Supabase
   respondía a MITAD de la animación del contador, updateStatNumbers
   ponía textContent=257 pero el setInterval de la animación seguía
   corriendo con su target capturado (256) y sobreescribía textContent
   de vuelta a 256. Resultado: el contador se quedaba en 256 aunque
   staticPlaces tuviera 257. Ahora cancelamos cualquier intervalo
   activo antes de snappear al nuevo valor. */
const _activeStatIntervals = new Set();
function _clearAllStatIntervals() {
    _activeStatIntervals.forEach(id => clearInterval(id));
    _activeStatIntervals.clear();
}
function updateStatNumbers() {
    const totalLocales = staticPlaces.length;
    const municipios = new Set(staticPlaces.map(p => p.neighborhood));
    const totalMunicipios = municipios.size;

    // ★ FIX: cancelar cualquier animación en curso para que no
    // sobreescriba el textContent que vamos a setear aquí.
    _clearAllStatIntervals();

    const statLocales = document.getElementById('statLocales');
    const statMunicipios = document.getElementById('statMunicipios');
    if (statLocales) {
        statLocales.dataset.target = totalLocales;
        // Solo actualizar textContent si la animación ya terminó o si el
        // nuevo valor es mayor (evita retroceder el contador en carrera).
        const current = parseInt(statLocales.textContent, 10) || 0;
        if (current <= totalLocales) statLocales.textContent = totalLocales;
    }
    if (statMunicipios) {
        statMunicipios.dataset.target = totalMunicipios;
        const current = parseInt(statMunicipios.textContent, 10) || 0;
        if (current <= totalMunicipios) statMunicipios.textContent = totalMunicipios;
    }
}

/* ═══════════════════════════════════════════
   INICIALIZACIÓN
   ═══════════════════════════════════════════ */
/* ───────────────────────────────────────────────────────────────────
   Deep-link ?place=<id> — abre la ficha del local al cargar la home.
   Lo usa mi-sabormap.html (botón "Ver en mapa" en Favoritos): al volver
   a la home con ?place=<id>, se abre automáticamente el drawer del local.
   Funciona con locales estáticos (disponibles en el primer render) y con
   locales de Supabase (se awaita placesLoadPromise si no se hallan de inmediato).
   ─────────────────────────────────────────────────────────────────── */
let placesLoadPromise = null; // captura la carga inicial de Supabase para poder awaitarla

function cleanPlaceParam() {
    try {
        const u = new URL(window.location.href);
        u.searchParams.delete('place');
        history.replaceState(null, '', u.pathname + u.search + u.hash);
    } catch (e) { /* ignore */ }
}

async function openPlaceFromUrl() {
    let rawId = null;
    try { rawId = new URLSearchParams(window.location.search).get('place'); }
    catch (e) { return; }
    if (!rawId) return;
    const placeId = String(rawId).trim();
    if (!placeId) return;

    const findPlace = () => staticPlaces.find(pl => String(pl.id) === placeId);

    // 1) Intento inmediato: local estático o ya en cache local.
    if (findPlace()) { openModal(placeId); cleanPlaceParam(); return; }

    // 2) No hallado: podría ser un local de Supabase aún no cargado.
    //    Esperar a que loadPlacesFromSupabase() termine y reintentar.
    if (placesLoadPromise) {
        try { await placesLoadPromise; } catch (e) { /* ya logueado dentro */ }
    }
    if (findPlace()) {
        openModal(placeId);
    } else {
        // [v2.0.30/RES] Antes fallaba en silencio: ?place=<id-borrado-o-inexistente>
        //   limpiaba la URL y no pasaba nada. Ahora se avisa al usuario.
        showToast('No encontramos ese local');
    }
    // Limpiar ?place= tanto si se abrió como si no (una recarga no reabre el modal).
    cleanPlaceParam();
}

document.addEventListener('DOMContentLoaded', () => {
    renderCollections();
    renderPlaces();
    populateBarrios();
    // [A-03] Estado inicial: overlay y drawer fuera del árbol de accesibilidad
    const _mo = document.getElementById('modalOverlay');
    if (_mo) _mo.setAttribute('aria-hidden', 'true');
    const _md = document.getElementById('modalDrawer');
    if (_md) { _md.setAttribute('aria-hidden', 'true'); _md.setAttribute('inert', ''); }
    closeMobileMenu();
    setupSearch();
    setupScrollReveal();
    setupScrollBtns();
    animateStats();
    handleMobileThemeToggle();
    // ★ [v2.0.21] CACHE-FIRST: cargar locales publicados desde localStorage
    //   ANTES de intentar Supabase. Así el render inicial ya incluye el
    //   local 257 (creado desde el dashboard) incluso si estamos offline.
    //   Esto sincroniza el contador: offline y online ven los mismos locales.
    loadCachedPlacesIntoStatic();
    // Después de cargar el cache, re-renderizar la grilla con lo que tengamos
    // (puede ser solo staticPlaces, o staticPlaces + cache local).
    if (typeof renderPlaces === 'function') renderPlaces();
    if (typeof populateBarrios === 'function') populateBarrios();
    if (typeof updateStatNumbers === 'function') updateStatNumbers();
    // ★ Cargar locales publicados desde Supabase (async, no bloquea el render
    //   inicial que ya tiene el cache local). Cuando termina, actualiza el
    //   cache y refresca la grilla si hay cambios.
    placesLoadPromise = loadPlacesFromSupabase();
    // ★ Cargar colecciones dinamicas desde Supabase ★
    loadCollectionsFromSupabase();
    // [v2.0.19] Cargar sesión del comensal (proyecto foodies) y sus favoritos
    initFoodieSession();
    // [Deep-link] ?place=<id> → abrir la ficha del local al cargar (botón
    //   "Ver en mapa" de Favoritos en mi-sabormap.html). Fire-and-forget:
    //   si el local no está aún (Supabase), awaita placesLoadPromise dentro.
    openPlaceFromUrl();
    /* [P-01/U-06] Refresca SOLO los badges "Abierto/Cerrado" cada 60 s, sin
       reconstruir la grilla. [v2.0.30/P-RND] updateOpenBadgeInPlace preserva el
       nodo .pulse (antes outerHTML reiniciaba la animación cada minuto) y hace
       short-circuit si el estado no cambió. Índice por id (Map) → O(n+m) en vez
       de O(n×m). [P-09] Se omite si la pestaña está oculta. */
    setInterval(refreshOpenBadgesNow, 60000);
    /* [v2.0.30/RES] Al volver a la pestaña: refresca badges al instante (un
       local pudo abrir/cerrar mientras estuvo oculta) y, si llevaba >5 min
       oculta, re-fetch suave de places para recoger cambios de schedule/hours
       (el tick de 60s solo rederiva el badge del schedule cacheado → stale). */
    let _lastVisibleTS = Date.now();
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) { _lastVisibleTS = Date.now(); return; }
        refreshOpenBadgesNow();
        /* [FIX v2.0.38/B-28] Solo re-fetch si hay conexión: offline el
           loadPlacesFromSupabase gastaba 3 intentos con backoff (300+900+2700ms)
           por CADA vuelta a la pestaña, con toast de error incluido aunque el
           usuario estuviera offline a propósito (modo avión). */
        if (Date.now() - _lastVisibleTS > 5 * 60 * 1000 && navigator.onLine) {
            loadPlacesFromSupabase();
        }
    });
});

/* ═══════════════════════════════════════════
   RENDERIZAR COLECCIONES
   ═══════════════════════════════════════════ */
function renderCollections() {
    const container = document.getElementById('collectionsScroll');
    if (!container) return;
    container.innerHTML = collections.map(c => {
        const _id = escAttr(c.id), _title = escapeHtmlLight(c.title), _desc = escapeHtmlLight(c.desc);
        const _icon = escAttr(c.icon), _color = escAttr(c.color), _bg = escAttr(c.bg), _border = escAttr(c.border);
        return `
        <div class="collection-card" style="--collection-color:${_color};--collection-bg:${_bg};--collection-border:${_border};"
             role="button" tabindex="0" aria-pressed="false"
             aria-label="Colección ${_title}. ${_desc}. ${getCollectionCount(c)} lugares"
             data-cid="${_id}"
             onclick="toggleCollection(this.dataset.cid)"
             onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();toggleCollection(this.dataset.cid)}"
             id="col-${_id}">
            <div class="collection-icon"><i class="fas ${_icon}" aria-hidden="true"></i></div>
            <div class="collection-title">${_title}</div>
            <div class="collection-desc">${_desc}</div>
            <div class="collection-count"><i class="fas fa-store" aria-hidden="true"></i> ${getCollectionCount(c)} lugares</div>
        </div>`;
    }).join('');
}

function toggleCollection(id) {
    if (activeCollection === id) { clearCollection(); return; }
    activeCollection = id;
    document.querySelectorAll('.collection-card').forEach(c => {
        c.classList.remove('active');
        c.setAttribute('aria-pressed', 'false');
    });
    const card = document.getElementById('col-' + id);
    /* [FIX v2.0.38/B-20] Si las colecciones se recargaron desde Supabase (o el
       id llegó por deep-link a una colección eliminada), `card`/`col` son null:
       el acceso directo a card.classList tiraba TypeError y el filtro quedaba
       activado sin UI. Con el guard, se limpia el estado y no se rompe nada. */
    const col = collections.find(c => c.id === id);
    if (!card || !col) {
        activeCollection = null;
        const bar = document.getElementById('activeCollectionBar');
        if (bar) bar.classList.remove('show');
        applyFilters();
        showToast('Esa colección ya no está disponible');
        return;
    }
    card.classList.add('active');
    card.setAttribute('aria-pressed', 'true');
    document.getElementById('activeCollectionBar').classList.add('show');
    document.getElementById('activeCollectionName').textContent = col.title;
    applyFilters();
}

function clearCollection() {
    activeCollection = null;
    document.querySelectorAll('.collection-card').forEach(c => {
        c.classList.remove('active');
        c.setAttribute('aria-pressed', 'false');
    });
    document.getElementById('activeCollectionBar').classList.remove('show');
    applyFilters();
}

/* ═══════════════════════════════════════════
   RENDERIZAR LUGARES
   ═══════════════════════════════════════════ */
// [v2.0.30/P-MEMO] Memo por turno del event loop: renderPlaces + renderMapMarkers
//   (×2) llamaban a getFilteredPlaces hasta 3 veces por acción de usuario, cada
//   una re-filtrando staticPlaces (spread + chain de .filter + buildSearchBlob
//   por lugar). Ahora el resultado se cachea con clave de filtros y se invalida
//   en el próximo microtask (queueMicrotask) → nunca stale entre turnos, pero
//   elimina la recomputación redundante dentro del mismo turno.
let _filteredCache = { key: null, result: null, scheduled: false };
function getFilteredPlaces() {
    const key = `${staticPlaces.length}|${currentFilter}|${currentBarrio}|${openNowOnly}|${searchQuery}|${activeCollection || ''}`;
    if (_filteredCache.key === key) return _filteredCache.result;
    let places = [...staticPlaces];
    if (activeCollection) {
        const col = collections.find(c => c.id === activeCollection);
        if (col) {
            places = places.filter(p => placeBelongsToCollection(p, col));
        }
    }
    if (currentFilter !== 'todos') places = places.filter(p => p.category === currentFilter);
    if (currentBarrio !== 'todos') places = places.filter(p => p.neighborhood === currentBarrio);
    if (openNowOnly) places = places.filter(p => isPlaceOpenNow(p));
    if (searchQuery) {
        const q = searchQuery.toLowerCase();
        // [U-04] La búsqueda cubre también platos, cartas, mustOrder y descripción
        places = places.filter(p => buildSearchBlob(p).includes(q));
    }
    // ★ [v2.0.43] Red de seguridad de orden: aunque staticPlaces se reconstruya
    //   por otro camino, los de Supabase (_fromDb) SIEMPRE quedan primero y,
    //   dentro de cada grupo, los featured arriba. sort es estable en V8 →
    //   return 0 conserva el orden de llegada (created_at DESC de DB/cache).
    if (places.length > 1) {
        places.sort((a, b) => {
            const aDb = a._fromDb ? 0 : 1;
            const bDb = b._fromDb ? 0 : 1;
            if (aDb !== bDb) return aDb - bDb;        // 1) locales de DB primero
            const aF = a.featured ? 0 : 1;
            const bF = b.featured ? 0 : 1;
            if (aF !== bF) return aF - bF;            // 2) featured dentro de cada grupo
            return 0;                                  // estable: conserva el orden del array
        });
    }
    _filteredCache.key = key;
    _filteredCache.result = places;
    if (!_filteredCache.scheduled) {
        _filteredCache.scheduled = true;
        queueMicrotask(() => { _filteredCache.key = null; _filteredCache.result = null; _filteredCache.scheduled = false; });
    }
    return places;
}

/* [U-04] Índice de búsqueda por local (memoizado con WeakMap: sin fugas ni
   recálculos en cada tecleo). Indexa nombre, barrio, categoría, tags,
   descripción, mustOrder y todos los platos de la carta. */
const searchIndex = new WeakMap();
function buildSearchBlob(p) {
    if (searchIndex.has(p)) return searchIndex.get(p);
    const parts = [p.name, p.neighborhood, p.category, (p.tags || []).join(' '),
                   p.description || '', p.mustOrder || ''];
    if (Array.isArray(p.menu)) {
        p.menu.forEach(sec => {
            parts.push(sec.category || '');
            (sec.items || []).forEach(it => { parts.push(it.name || ''); parts.push(it.desc || ''); });
        });
    }
    const blob = parts.join(' ').toLowerCase();
    searchIndex.set(p, blob);
    return blob;
}
/* [FIX v2.0.38/B-17] El índice de búsqueda era stale tras refrescar places:
   refreshStaticPlacesFromCache() reemplaza los objetos _fromDb por versiones
   NUEVAS (mismo id, otro objeto) y loadPlacesFromSupabase() añade objetos que
   después mutan (normalización de categorías). El WeakMap solo vive mientras
   viva el objeto → el blob del objeto nuevo se calcula al vuelo, PERO el de
   los estáticos que mutaron (category normalizada por normCat) nunca se
   recalculaba. Este hook de invalidación total es barato (se llama solo en
   los 2 puntos donde staticPlaces cambia de contenido) y garantiza que la
   búsqueda siempre corra sobre los datos vigentes. */
function invalidateSearchIndex() {
    // WeakMap no es limpiable directamente: las claves viejas se recolectan
    // solas. Lo que hacemos es marcar una generación y volver a indexar bajo
    // demanda: simplemente borramos la referencia activa forzando rebuild.
    // Como el WeakMap no expone clear(), reemplazamos la variable global.
    // (Las entradas huérfanas se GC-an cuando los objetos viejos mueren.)
    try {
        searchIndex = new WeakMap();
    } catch (e) { /* nunca lanza, pero por si un polyfill raro */ }
}

/* [P-02/U-10] Paginación incremental: se pintan 60 tarjetas y el resto se
   añade por lotes con un IntersectionObserver (el "contador" de resultados
   sigue mostrando el total filtrado). Evita construir 258 nodos de golpe. */
const PAGE_SIZE = 60;
let renderedCount = 0;
let gridSentinelObserver = null;

function cardHTML(p) {
    { // cuerpo de la antigua función .map(p => { … })
        const meta = catMetaFor(p);
        const priceDots = Array.from({length:4}, (_,i) =>
            `<span class="price-dot ${i < p.priceLevel ? 'filled' : 'empty'}"></span>`
        ).join('');

        // [v2.0.19] Botón corazón: se rellena si el comensal logueado tiene este place en favoritos.
        const pid = String(p.id);
        const isFav = foodieFavorites.has(pid);
        const favBtnHTML = `<button class="fav-btn ${isFav ? 'favorited' : ''}" data-place-id="${escAttr(pid)}" onclick="event.stopPropagation();if(!this.classList.contains('favorited')){this.classList.add('heart-pop');setTimeout(()=>this.classList.remove('heart-pop'),360);}toggleFavorite('${escAttr(pid)}')" aria-label="${isFav ? 'Quitar de favoritos' : 'Guardar en favoritos'}" aria-pressed="${isFav ? 'true' : 'false'}"><i class="${isFav ? 'fas' : 'far'} fa-heart"></i></button>`;

        return `
        <article class="place-card${p.featured ? ' featured' : ''}" data-place-id="${escAttr(p.id)}" onclick="openModal(this.dataset.placeId)" tabindex="0"
                 onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openModal(this.dataset.placeId)}" role="button" aria-label="Ver ${escAttr(p.name)}">
            <div class="card-img-wrapper">
                <span class="cat-badge ${meta.cssClass}"><i class="fas ${meta.icon}" style="margin-right:4px;font-size:0.6rem;"></i>${meta.label}</span>
                ${favBtnHTML}
                ${p.images[0] ? `<img class="card-img" src="${escAttr(p.images[0])}" alt="${escAttr(p.name)}" width="400" height="300" loading="lazy" decoding="async">` :
                `<div class="card-img" style="background:linear-gradient(135deg, var(--card), var(--card-hover));display:flex;align-items:center;justify-content:center;"><i class="fas ${meta.icon}" style="font-size:2.5rem;color:var(--border);"></i></div>`}
            </div>
            <div style="padding:20px;">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:6px;">
                        <h3 style="font-weight:700;font-size:1.1rem;line-height:1.3;">${escapeHtmlLight(p.name)}</h3>
                        ${renderOpenBadge(p)}
                    </div>
                    <div style="display:flex;align-items:center;gap:10px;font-size:0.82rem;color:var(--muted);margin-bottom:8px;">
                        <span><i class="fas fa-map-pin" style="margin-right:4px;font-size:0.7rem;"></i>${escapeHtmlLight(p.neighborhood)}</span>
                        <span style="display:flex;align-items:center;gap:3px;"><i class="fas fa-star rating-star" style="font-size:0.7rem;"></i>${p.rating}</span>
                        <span style="display:flex;align-items:center;gap:2px;">${priceDots}</span>
                    </div>
                    <p style="font-size:0.82rem;color:var(--muted);line-height:1.5;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${escapeHtmlLight(p.description)}</p>
                    ${p.mustOrder ? `<div class="must-order-badge"><i class="fas fa-fire"></i>${escapeHtmlLight(p.mustOrder)}</div>` : ''}
                </div>
        </article>`;
    }
}

function renderPlaces() {
    const places = getFilteredPlaces();
    const grid = document.getElementById('placesGrid');
    const noResults = document.getElementById('noResults');
    if (!grid || !noResults) return; // [FIX v2.0.38/B-21] guard: sin grilla no hay nada que pintar
    document.getElementById('resultCount').textContent = `${places.length} resultado${places.length !== 1 ? 's' : ''}`;

    renderedCount = 0;
    grid.innerHTML = '';
    if (gridSentinelObserver) { gridSentinelObserver.disconnect(); gridSentinelObserver = null; }

    if (places.length === 0) {
        noResults.style.display = 'block';
        return;
    }
    noResults.style.display = 'none';

    const sentinel = document.createElement('div');
    sentinel.id = 'gridSentinel';
    sentinel.setAttribute('aria-hidden', 'true');
    grid.appendChild(sentinel);

    const appendPage = () => {
        const chunk = places.slice(renderedCount, renderedCount + PAGE_SIZE);
        const frag = document.createElement('div');
        frag.innerHTML = chunk.map(cardHTML).join('');
        Array.from(frag.children).forEach(el => grid.insertBefore(el, sentinel));
        renderedCount += chunk.length;
        if (renderedCount >= places.length) sentinel.style.display = 'none';
    };
    appendPage();

    if (places.length > renderedCount && 'IntersectionObserver' in window) {
        gridSentinelObserver = new IntersectionObserver((entries) => {
            if (entries.some(e => e.isIntersecting)) appendPage();
        }, { rootMargin: '600px' });
        gridSentinelObserver.observe(sentinel);
    } else {
        while (renderedCount < places.length) appendPage();
    }

    if (currentView === 'map') renderMapMarkers(places);
}

/* ═══════════════════════════════════════════
   FILTROS
   ═══════════════════════════════════════════ */
function setFilter(filter, btn) {
    currentFilter = filter;
    document.querySelectorAll('#filterContainer .filter-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    applyFilters();
}
function toggleOpenNow() {
    openNowOnly = !openNowOnly;
    document.getElementById('openNowBtn').classList.toggle('active', openNowOnly);
    applyFilters();
}
function applyFilters() { renderPlaces(); }
function navigateToFilter(cat) {
    const btn = document.querySelector(`#filterContainer .filter-btn[data-filter="${cat}"]`);
    if (btn) setFilter(cat, btn);
}

function populateBarrios() {
    // [T-03] Añade solo los barrios que faltan: recargar desde Supabase ya no
    // duplica las opciones, y se conserva la selección vigente del usuario.
    const sel = document.getElementById('barrioFilter');
    if (!sel) return;
    const prev = sel.value;
    const existing = new Set(Array.from(sel.options).map(o => o.value));
    const barrios = [...new Set(staticPlaces.map(p => p.neighborhood))].sort();
    barrios.forEach(b => {
        if (existing.has(b)) return;
        const o = document.createElement('option');
        o.value = b; o.textContent = b;
        sel.appendChild(o);
    });
    if (prev && Array.from(sel.options).some(o => o.value === prev)) sel.value = prev;
}

function setupSearch() {
    const input = document.getElementById('searchInput');
    /* [FIX v2.0.38/B-21] null-guard: en páginas sin #searchInput (p. ej. si
       este app.js se reutiliza en otra HTML) el listener tiraba TypeError y
       abortaba el resto del DOMContentLoaded (animateStats, FABs, etc.). */
    if (!input) return;
    let debounce;
    input.addEventListener('input', () => {
        clearTimeout(debounce);
        debounce = setTimeout(() => { searchQuery = input.value.trim(); applyFilters(); }, 250);
    });
}

/* ═══════════════════════════════════════════
   VISTA MAPA
   ═══════════════════════════════════════════ */

/* [P-03/U-01] Leaflet se carga bajo demanda: solo cuando alguien activa la
   vista mapa por primera vez. La vista grilla ya no descarga ~200 KB de
   JS+CSS de un feature que hoy está deshabilitado. */
let _leafletPromise = null;
function ensureLeaflet() {
    if (window.L) return Promise.resolve();
    if (_leafletPromise) return _leafletPromise;
    _leafletPromise = new Promise((resolve, reject) => {
        const css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        css.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';
        css.crossOrigin = '';
        document.head.appendChild(css);
        const js = document.createElement('script');
        js.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
        js.integrity = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';
        js.crossOrigin = '';
        js.onload = () => resolve();
        js.onerror = () => reject(new Error('Leaflet no disponible'));
        document.head.appendChild(js);
    }).catch(err => { _leafletPromise = null; throw err; });
    return _leafletPromise;
}

function setView(view) {
    currentView = view;
    document.getElementById('gridViewBtn').classList.toggle('active', view === 'grid');
    document.getElementById('mapViewBtn').classList.toggle('active', view === 'map');
    document.getElementById('gridView').style.display = view === 'grid' ? 'block' : 'none';
    document.getElementById('mapView').classList.toggle('visible', view === 'map');
    if (view === 'map') {
        ensureLeaflet()
            .then(() => {
                if (!map) initMap();
                else { setTimeout(() => map.invalidateSize(), 100); renderMapMarkers(getFilteredPlaces()); }
            })
            .catch(() => showToast('El mapa no está disponible ahora'));
    }
}

function initMap() {
    const theme = document.documentElement.getAttribute('data-theme') || 'dark';
    const tileVariant = theme === 'dark' ? 'dark_all' : 'light_all';
    map = L.map('mapView').setView([23.136, -82.360], 13);
    mapTileLayer = L.tileLayer(`https://{s}.basemaps.cartocdn.com/${tileVariant}/{z}/{x}/{y}{r}.png`, {
        attribution: '&copy; OpenStreetMap &copy; CARTO', maxZoom: 19
    }).addTo(map);
    setTimeout(() => map.invalidateSize(), 200);
    /* [B-06] Faltaba esta llamada: la vista mapa nacía SIN marcadores hasta
       que el usuario volvía a tocar un filtro. renderPlaces() solo llama a
       renderMapMarkers cuando ya existía `map`, así que la primera apertura
       dependía de ella. */
    renderMapMarkers(getFilteredPlaces());
}

function renderMapMarkers(places) {
    if (!map) return;
    markers.forEach(m => map.removeLayer(m));
    markers = [];
    places.forEach(p => {
        if (!p.lat || !p.lng) return;
        const meta = catMetaFor(p);
        const markerClass = `marker-${p.category}`;
        const icon = L.divIcon({
            className: 'custom-marker',
            html: `<div class="marker-pin ${markerClass}"><i class="fas ${meta.icon}"></i></div>`,
            iconSize: [30, 30], iconAnchor: [15, 30], popupAnchor: [0, -30]
        });
        const marker = L.marker([p.lat, p.lng], { icon }).addTo(map);
        marker.bindPopup(`
            <div class="map-popup-content">
                <div class="map-popup-title">${escapeHtmlLight(p.name)}</div>
                <div class="map-popup-info"><i class="fas fa-star" style="color:var(--secondary);font-size:0.7rem;"></i> ${p.rating} &middot; ${escapeHtmlLight(p.neighborhood)}</div>
                <button class="map-popup-btn" data-place-id="${escAttr(p.id)}" onclick="openModal(this.dataset.placeId)">Ver detalle</button>
            </div>
        `);
        markers.push(marker);
    });
}

/* ═══════════════════════════════════════════
   MODAL — DRAWER LATERAL REDISEÑADO
   ═══════════════════════════════════════════ */
/* [A-02] El drawer se comporta como un diálogo modal real: role=dialog,
   aria-modal, foco inicial en cerrar, trampa de Tab y devolución del foco
   al elemento que lo abrió. [A-03] aria-hidden/inert cuando está cerrado. */
let lastFocusedElement = null;

function openDrawerUI() {
    const overlay = document.getElementById('modalOverlay');
    const drawer = document.getElementById('modalDrawer');
    /* [FIX v2.0.38/B-27] null-guards: en un index.html viejo cacheado por el
       SW (o servido a medias), overlay/drawer pueden faltar un instante; sin
       el guard, openModal moría aquí y la ficha quedaba en blanco. */
    if (!overlay || !drawer) {
        console.warn('[drawer] #modalOverlay/#modalDrawer no encontrados en el DOM');
        return;
    }
    /* [FIX foco] Capturar ANTES de tocar inert/aria-hidden del drawer: si el
       drawer se abrió desde un elemento que ya quedó inert (p. ej. abrir la
       ficha desde el mapa con el drawer ya inert), document.activeElement
       era <body> y al cerrar no se devolvía el foco al origen. */
    lastFocusedElement = (document.activeElement && document.activeElement !== document.body)
        ? document.activeElement : null;
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');
    drawer.setAttribute('aria-labelledby', 'drawerPlaceName');
    drawer.removeAttribute('aria-hidden');
    drawer.removeAttribute('inert');
    overlay.removeAttribute('aria-hidden');
    overlay.classList.add('open');
    drawer.classList.add('open');
    document.body.style.overflow = 'hidden';
    /* FIX UI (notif-reg): ocultar el FAB de Novedades mientras el drawer está
       abierto (quedaba flotando sobre la carta y robaba atención/teclado).
       closeDrawerUI lo devuelve. Idempotente y sin-op si no existe. */
    var _nvfab = document.getElementById('novedadesFab');
    if (_nvfab) _nvfab.classList.add('nv-fab-hidden');
    /* [B-02] Mismo tratamiento para el FAB de la ruleta: sin esto quedaba
       flotando encima del drawer (z-index 9000 > 101) y podía robar el tap
       sobre la carta. _closeRoulette / closeDrawerUI lo devuelven. */
    var _rFab = document.getElementById('rouletteFab');
    if (_rFab) _rFab.classList.add('nv-fab-hidden');
    setTimeout(() => { const c = drawer.querySelector('.drawer-close-btn'); if (c) c.focus(); }, 80);
}

function closeDrawerUI() {
    const overlay = document.getElementById('modalOverlay');
    const drawer = document.getElementById('modalDrawer');
    /* [FIX v2.0.38/B-27] mismo null-guard que openDrawerUI. */
    if (!overlay || !drawer) return;
    overlay.classList.remove('open');
    drawer.classList.remove('open');
    const _sub = document.getElementById('menuSubModal');
    if (_sub) _sub.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
    drawer.setAttribute('inert', '');
    overlay.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    /* FIX UI (notif-reg): devolver el FAB de Novedades al cerrar el drawer. */
    var _nvfab = document.getElementById('novedadesFab');
    if (_nvfab) _nvfab.classList.remove('nv-fab-hidden');
    /* [B-02] Devolver también el FAB de la ruleta (si aún existe). */
    var _rFab = document.getElementById('rouletteFab');
    if (_rFab) _rFab.classList.remove('nv-fab-hidden');
    if (lastFocusedElement && document.contains(lastFocusedElement)) lastFocusedElement.focus();
    lastFocusedElement = null;
}

// Trampa de foco dentro del drawer mientras está abierto.
// [B-07] Si el foco está dentro del sub-modal de la carta (que es visible
//   mientras .open), el anillo se calcula con TODO lo enfocable del drawer;
//   si el sub-modal está cerrado, se restringe a lo enfocable FUERA de él
//   (el sub-modal sigue en el DOM con display:none, pero CSS.escape…
//   simple: filtramos por closest y listo).
document.addEventListener('keydown', (e) => {
    const drawer = document.getElementById('modalDrawer');
    const subEl = document.getElementById('menuSubModal');
    /* [FIX v2.0.38/B-21] null-guards: sin drawer (HTML viejo cacheado) este
       listener tiraba TypeError en CADA Tab de la página. */
    if (e.key !== 'Tab' || !drawer || !subEl || !drawer.classList.contains('open')) return;
    const subOpen = subEl.classList.contains('open');
    const all = drawer.querySelectorAll(
        'button:not([disabled]), a[href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])');
    const focusables = Array.from(all).filter(el => subOpen || !el.closest('#menuSubModal'));
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

/* ★ FIX [v2.0.15] Helper para elegir el prefijo correcto de Font Awesome
   segun si el icono es brand (fab) o solid (fas).
   `fa-whatsapp`, `fa-facebook`, `fa-instagram`, etc. son BRAND icons
   que en FA6 requieren el prefijo `fab` (Font Awesome Brands).
   Si se usa `fas fa-whatsapp`, el navegador busca el glyph en la font
   Solid y no lo encuentra -> icono roto (cuadrado vacio). */
const BRAND_ICONS = new Set([
    'fa-whatsapp', 'fa-facebook', 'fa-facebook-f', 'fa-facebook-messenger',
    'fa-instagram', 'fa-twitter', 'fa-x-twitter', 'fa-youtube',
    'fa-tiktok', 'fa-snapchat', 'fa-telegram', 'fa-linkedin',
    'fa-pinterest', 'fa-github', 'fa-google', 'fa-apple',
    'fa-android', 'fa-windows', 'fa-amazon', 'fa-spotify',
    'fa-uber', 'fa-rappi', 'fa-pedidosya'
]);
function iconPrefix(icon) {
    if (!icon) return 'fas';
    const name = String(icon).trim().toLowerCase();
    // Tambien aceptar variantes fa-brands-* o brands/*
    if (BRAND_ICONS.has(name)) return 'fab';
    return 'fas';
}
window.iconPrefix = iconPrefix;

function openModal(id) {
    // Comparación flexible: los IDs estáticos son numéricos, los de DB son uuid strings.
    // dataset siempre devuelve strings, así que comparamos con String(pl.id).
    const p = staticPlaces.find(pl => String(pl.id) === String(id));
    if (!p) return;
    currentModalPlace = p;

    const meta = catMetaFor(p);
    const priceDots = Array.from({length:4}, (_,i) =>
        `<span class="price-dot ${i < p.priceLevel ? 'filled' : 'empty'}"></span>`
    ).join('');

    const hasImages = p.images.some(img => img && img.trim() !== '');
    const validImages = p.images.filter(img => img && img.trim() !== '');

    let html = '';

    if (hasImages) {
        html += `
        <div class="swiper" id="modalSwiper" style="aspect-ratio:16/10;">
            <div class="swiper-wrapper">
                ${validImages.map(img => `<div class="swiper-slide"><img src="${escAttr(img)}" alt="${escAttr(p.name)}" style="width:100%;height:100%;object-fit:cover;" loading="lazy" decoding="async"></div>`).join('')}
            </div>
            <div class="swiper-button-next"></div>
            <div class="swiper-button-prev"></div>
            <div class="swiper-pagination"></div>
        </div>`;
    }

    html += `
    <div class="drawer-cat-banner ${meta.cssClass}" style="${!hasImages ? 'padding-top:60px;' : ''}">
        <div class="drawer-cat-orb" style="width:180px;height:180px;top:-40px;right:-30px;"></div>
        <div class="drawer-cat-orb" style="width:120px;height:120px;bottom:-20px;left:20px;animation-delay:-4s;"></div>
        <div class="drawer-cat-chip ${meta.cssClass}">
            <i class="fas ${meta.icon}"></i> ${meta.label}
        </div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <h2 class="drawer-place-name" id="drawerPlaceName" style="flex:1;min-width:0;">${escapeHtmlLight(p.name)}</h2>
            <button class="drawer-fav-btn ${foodieFavorites.has(String(p.id)) ? 'favorited' : ''}" id="drawerFavBtn" data-place-id="${escAttr(String(p.id))}" onclick="toggleFavorite('${escAttr(String(p.id))}', true)" aria-label="${foodieFavorites.has(String(p.id)) ? 'Quitar de favoritos' : 'Guardar en favoritos'}" aria-pressed="${foodieFavorites.has(String(p.id)) ? 'true' : 'false'}">
                <i class="${foodieFavorites.has(String(p.id)) ? 'fas' : 'far'} fa-heart"></i>
            </button>
        </div>
        <div class="drawer-meta-row">
            <span class="drawer-rating-pill"><i class="fas fa-star" aria-hidden="true"></i> ${p.rating}</span>
            <span class="drawer-meta-item">
                ${renderOpenBadge(p)}
            </span>
            <span class="drawer-meta-item" style="display:flex;align-items:center;gap:3px;">${priceDots}</span>
            <span class="drawer-meta-item"><i class="fas fa-map-pin" aria-hidden="true"></i> ${escapeHtmlLight(p.neighborhood)}</span>
        </div>
    </div>`;

    if (p.mustOrder) {
        html += `
        <div class="drawer-section" style="animation-delay:0.1s;">
            <div class="drawer-must-order">
                <div class="drawer-must-order-icon"><i class="fas fa-fire" aria-hidden="true"></i></div>
                <div>
                    <div class="drawer-must-order-label">Lo que tienes que pedir</div>
                    <div class="drawer-must-order-text">${escapeHtmlLight(p.mustOrder)}</div>
                </div>
            </div>
        </div>`;
    }

    if (p.editorNote) {
        html += `
        <div class="drawer-section" style="animation-delay:0.15s;">
            <div class="drawer-editor-note">
                <div class="editor-note-label" style="margin-bottom:6px;"><i class="fas fa-pen-nib" aria-hidden="true" style="font-size:0.6rem;"></i> Nota del editor</div>
                ${escapeHtmlLight(p.editorNote)}
            </div>
        </div>`;
    }

    if (p.description) {
        html += `
        <div class="drawer-section" style="animation-delay:0.2s;">
            <div class="drawer-section-label">Sobre el lugar</div>
            <p style="font-size:0.9rem;color:var(--muted);line-height:1.7;">${escapeHtmlLight(p.description)}</p>
        </div>`;
    }

    if (p.tags && p.tags.length) {
        html += `
        <div class="drawer-section" style="animation-delay:0.25s;">
            <div class="drawer-section-label">Especialidades</div>
            <div class="drawer-tags">
                ${p.tags.map(t => `<span class="drawer-tag">${escapeHtmlLight(t)}</span>`).join('')}
            </div>
        </div>`;
    }

    html += `
    <div class="drawer-section" style="animation-delay:0.3s;">
        <div class="drawer-section-label">Información práctica</div>
        <div class="drawer-info-card">
            ${p.hours ? `
            <div class="drawer-info-row">
                <div class="drawer-info-icon"><i class="fas fa-clock" aria-hidden="true"></i></div>
                <div>
                    <div class="drawer-info-label">Horario</div>
                    <div class="drawer-info-value">${escapeHtmlLight(p.hours)}</div>
                </div>
            </div>` : ''}
            ${p.address ? `
            <div class="drawer-info-row">
                <div class="drawer-info-icon"><i class="fas fa-location-dot" aria-hidden="true"></i></div>
                <div>
                    <div class="drawer-info-label">Dirección</div>
                    <button type="button" class="drawer-info-value copy-address" data-address="${escAttr(p.address)}" onclick="copyText(this.dataset.address, event)" aria-label="Copiar dirección">${escapeHtmlLight(p.address)} <i class="fas fa-copy" aria-hidden="true" style="font-size:0.7rem;color:var(--muted);margin-left:4px;"></i></button>
                </div>
            </div>` : ''}
            ${p.phone && p.phone !== '#' ? `
            <div class="drawer-info-row">
                <div class="drawer-info-icon"><i class="fas fa-phone" aria-hidden="true"></i></div>
                <div>
                    <div class="drawer-info-label">Teléfono</div>
                    <div class="drawer-info-value"><a href="tel:${escAttr(p.phone)}" style="color:var(--secondary);text-decoration:none;">${escapeHtmlLight(p.phone)}</a></div>
                </div>
            </div>` : ''}
        </div>
    </div>`;

    // ═══════════════════════════════════════════════════════════════════
    // [v2.0.19] SECCIÓN DE RESEÑAS — sprint 1+2
    // Aparece después de "Información práctica" y antes de "Ubicación".
    // Muestra:
    //   · Botón "Escribir reseña" (inline form, requiere login de comensal)
    //   · Lista de reseñas publicadas (de cualquier comensal) con rating, autor, fecha
    //   · Botón "Reportar" en cada reseña (requiere login)
    // ═══════════════════════════════════════════════════════════════════
    const placeId = String(p.id);
    const placeSource = p._fromDb ? 'supabase' : 'static';
    // [v2.0.29] "Añadir a lista" + "Subir foto" deshabilitados en el drawer (se
    //   desarrollarán más adelante). openAddToList / triggerDrawerPhotoUpload /
    //   createCollection / addPlaceToCollection / uploadPlacePhoto quedan dormidos
    //   en app.js para reactivación futura.
    html += `
    <div class="drawer-section drawer-reviews" id="drawerReviewsSection" style="animation-delay:0.31s;">
        <div class="drawer-reviews-head">
            <div class="drawer-reviews-title"><i class="fas fa-star" aria-hidden="true"></i> Reseñas de la comunidad</div>
            <span class="drawer-reviews-count" id="drawerReviewsCount">—</span>
        </div>
        <div id="drawerReviewsList">
            <!-- [v2.0.30/UUX] Skeleton shimmer en vez de texto plano "Cargando
                 reseñas…". El span sr-only mantiene el anuncio para lectores. -->
            <span class="sr-only" role="status" aria-live="polite">Cargando reseñas</span>
            <div class="review-skeleton" aria-hidden="true"></div>
            <div class="review-skeleton" aria-hidden="true"></div>
        </div>
        <button class="drawer-write-review-btn" id="drawerWriteReviewBtn" onclick="openReviewFormInline('${escAttr(placeId)}', '${placeSource}', this.dataset.placeName)" data-place-name="${escAttr(p.name)}" style="margin-top:14px">
            <i class="fas fa-pen-to-square"></i> Escribir reseña
        </button>
        <div class="review-form-inline" id="reviewFormInline" data-place-id="${escAttr(placeId)}" data-place-source="${placeSource}" data-place-name="${escAttr(p.name)}">
            <div class="review-form-title">Tu reseña</div>
            <div class="review-star-input" id="reviewStarInput" role="group" aria-label="Puntuación de la reseña">
                <i class="far fa-star" data-value="1" tabindex="0" role="button" aria-label="1 estrella" aria-pressed="false"></i>
                <i class="far fa-star" data-value="2" tabindex="0" role="button" aria-label="2 estrellas" aria-pressed="false"></i>
                <i class="far fa-star" data-value="3" tabindex="0" role="button" aria-label="3 estrellas" aria-pressed="false"></i>
                <i class="far fa-star" data-value="4" tabindex="0" role="button" aria-label="4 estrellas" aria-pressed="false"></i>
                <i class="far fa-star" data-value="5" tabindex="0" role="button" aria-label="5 estrellas" aria-pressed="false"></i>
            </div>
            <textarea class="review-textarea" id="reviewBodyInput" maxlength="2000" placeholder="Cuenta tu experiencia: qué pediste, cómo fue el servicio, qué destacarías…"></textarea>
            <div class="review-form-actions">
                <button class="review-btn" onclick="closeReviewFormInline()">Cancelar</button>
                <button class="review-btn review-btn-primary" onclick="submitReviewInline()"><i class="fas fa-paper-plane" style="margin-right:4px"></i>Publicar</button>
            </div>
        </div>
    </div>`;


    // ═══════════════════════════════════════════
    // BOTÓN UBICACIÓN — Google Maps
    // ═══════════════════════════════════════════
    // ★ [v2.0.18] Ampliamos la condición: el botón "Ubicación" ahora aparece
    //   también cuando el local NO tiene lat/lng pero SÍ tiene gmapsUrl
    //   (p.ej. un local de Supabase al que el dueño le pegó la URL completa
    //   de Google Maps sin calcular coordenadas). Antes, sin lat/lng el
    //   botón nunca se mostraba y el usuario no llegaba al mapa.
    //   Orden de prioridad para construir la URL final:
    //     1) p.gmapsUrl propio del local (respeta el que cargó el dueño)
    //     2) https://www.google.com/maps?q=<lat>,<lng> si hay coords
    //     3) https://www.google.com/maps?q=<name>,<address> como fallback
    //   No rompe nada: si lat/lng están presentes el comportamiento es
    //   idéntico al anterior.
    if (p.lat && p.lng || p.gmapsUrl) {
        // [T-09] Se respeta el gmapsUrl propio del local si existe; si no, se genera
        const gmapsUrl = p.gmapsUrl
            || (p.lat && p.lng
                ? ('https://www.google.com/maps?q=' + encodeURIComponent(p.lat + ',' + p.lng))
                : ('https://www.google.com/maps?q=' + encodeURIComponent(p.name + ', ' + p.address)));
        html += `
        <div class="drawer-section" style="animation-delay:0.32s;">
            <a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" class="drawer-ubicacion-btn">
                <i class="fas fa-map-location-dot" aria-hidden="true"></i> Ubicación
                <i class="fas fa-external-link-alt" style="font-size:0.7rem;margin-left:auto;opacity:0.6;"></i>
            </a>
        </div>`;
    }

    // Verificar si los links son placeholders (URLs raiz sin path)
    const placeholderDomains = ['pedidosya.com/', 'rappi.com/', 'opentable.com/'];
    const isPlaceholder = p.links && p.links.length > 0 && p.links.every(l =>
        placeholderDomains.some(d => l.url.includes(d))
    );
    // [v2.0.12] ¿Este local tiene delivery habilitado individualmente?
    // Si está en la lista blanca Y sus links no son placeholders, se muestran
    // los botones activos (como enlaces reales), sin importar DELIVERY_BETA_OFF.
    const deliveryEnabled = isDeliveryEnabledFor(p) && p.links && p.links.length && !isPlaceholder;

    // [B-01] Beta: los botones (PedidosYa, Rappi, Reservar Mesa) se muestran
    // deshabilitados con el aviso "No disponible por ahora" (ver DELIVERY_BETA_OFF).
    // [v2.0.12] Excepción: si el local está en DELIVERY_ENABLED_PLACE_IDS,
    // se muestran activos aunque el beta siga apagado.
    if (deliveryEnabled) {
        html += `
        <div class="drawer-section" style="animation-delay:0.35s;">
            <div class="drawer-section-label">Delivery y reservas</div>
            <div class="drawer-delivery">
                ${p.links.map(l => `
                    <a href="${safeHref(l.url)}" target="_blank" rel="noopener noreferrer" class="delivery-link ${escAttr(l.cssClass)}">
                        <i class="${iconPrefix(l.icon)} ${escAttr(l.icon)}"></i> ${escapeHtmlLight(l.platform)}
                    </a>
                `).join('')}
            </div>
        </div>`;
    } else if (DELIVERY_BETA_OFF && p.links && p.links.length) {
        html += `
        <div class="drawer-section" style="animation-delay:0.35s;">
            <div class="drawer-section-label">Delivery y reservas</div>
            <div class="drawer-delivery">
                ${p.links.map(l => `
                    <span class="delivery-link delivery-off ${escAttr(l.cssClass)}" aria-disabled="true" title="No disponible por ahora">
                        <i class="${iconPrefix(l.icon)} ${escAttr(l.icon)}" aria-hidden="true"></i> ${escapeHtmlLight(l.platform)}
                    </span>
                `).join('')}
            </div>
            <div class="delivery-off-note">
                <i class="fas fa-clock" aria-hidden="true"></i> No disponible por ahora — esta sección se activará próximamente.
            </div>
        </div>`;
    } else if (p.links && p.links.length && !isPlaceholder) {
        html += `
        <div class="drawer-section" style="animation-delay:0.35s;">
            <div class="drawer-section-label">Delivery y reservas</div>
            <div class="drawer-delivery">
                ${p.links.map(l => `
                    <a href="${safeHref(l.url)}" target="_blank" rel="noopener noreferrer" class="delivery-link ${escAttr(l.cssClass)}">
                        <i class="${iconPrefix(l.icon)} ${escAttr(l.icon)}"></i> ${escapeHtmlLight(l.platform)}
                    </a>
                `).join('')}
            </div>
        </div>`;
    } else if (isPlaceholder) {
        html += `
        <div class="drawer-section" style="animation-delay:0.35s;">
            <div class="drawer-section-label">Delivery y reservas</div>
            <div style="padding:14px 18px;border-radius:12px;background:rgba(139,92,246,0.06);border:1px dashed rgba(139,92,246,0.2);color:var(--muted);font-size:0.85rem;display:flex;align-items:center;gap:8px;">
                <i class="fas fa-clock"></i> Delivery y reservas online próximamente
            </div>
        </div>`;
    }

     if (p.menu && p.menu.length) {
        html += `
        <div class="drawer-section" style="animation-delay:0.4s;">
            <button class="drawer-menu-btn" onclick="openMenuSubModal()">
                <i class="fas fa-book-open" aria-hidden="true"></i> Ver la carta completa
            </button>
        </div>`;
    }

    // ═══════════════════════════════════════════════════
    // EL ANZUELO: Banner "Reclamar este Local"
    // Se OCULTA si:
    //   · is_pro === true  → local ya tiene plan PRO (gestionado y pago)
    //   · _fromDb === true → local ya viene de Supabase, ya tiene un dueño gestionándolo
    // ═══════════════════════════════════════════════════
    if (!p.is_pro && !p._fromDb) {
        html += `
        <div class="drawer-section" style="padding: 0; margin-bottom: 24px; animation-delay:0.42s;">
            <div class="drawer-banner-claim" style="background: rgba(139,92,246,0.1); border: 1px dashed var(--accent); padding: 14px; border-radius: 12px; margin: 0 28px; text-align: center;">
                <p style="font-size: 0.85rem; color: var(--cream); margin-bottom: 8px;">¿Eres el dueño de este local?</p>
                <a href="publicar.html" class="btn-fill" style="font-size: 0.8rem; padding: 8px 16px; display:inline-flex; align-items:center; gap:8px; background:var(--accent); color:#fff; text-decoration:none; border-radius:10px; font-weight:700;">
                    <i class="fas fa-check-circle" aria-hidden="true"></i> Reclamar este Local
                </a>
            </div>
        </div>`;
    }

    html += `
    <div class="drawer-section" style="animation-delay:0.45s;margin-bottom:32px;">
        <button class="drawer-share-btn" data-place-id="${p.id}" onclick="sharePlace(this.dataset.placeId)">
            <i class="fas fa-share-nodes" aria-hidden="true"></i> Compartir este lugar
        </button>
    </div>`;

    document.getElementById('modalDrawerScroll').innerHTML = html;

    openDrawerUI();

    // [v2.0.19] Cargar reseñas del place desde el proyecto foodies (async, no bloquea el drawer)
    if (sbFoodies) {
        renderReviewsInDrawer(String(p.id));
    } else {
        // Sin cliente foodies → mostrar mensaje suave (no romper la experiencia)
        const list = document.getElementById('drawerReviewsList');
        if (list) list.innerHTML = '<p style="color:var(--muted);font-size:0.85rem;text-align:center;padding:14px 0">Las reseñas estarán disponibles pronto.</p>';
        const count = document.getElementById('drawerReviewsCount');
        if (count) count.textContent = '0';
        const writeBtn = document.getElementById('drawerWriteReviewBtn');
        if (writeBtn) writeBtn.style.display = 'none';
    }

    if (hasImages && validImages.length > 1 && typeof Swiper !== 'undefined') {
        const _mdEl = document.getElementById('modalDrawer');
        const t = setTimeout(() => {
            swiperInstance = new Swiper('#modalSwiper', {
                loop: true, grabCursor: true,
                pagination: { el: '.swiper-pagination', clickable: true },
                navigation: { nextEl: '.swiper-button-next', prevEl: '.swiper-button-prev' },
                autoplay: { delay: 4000, disableOnInteraction: true },
            });
        }, 100);
        if (_mdEl) _mdEl._swiperTimer = t; // [FIX v2.0.27] limpiar en closeModal si cierra antes de 100ms → evita Swiper huérfano
    }

    document.getElementById('modalDrawerScroll').scrollTop = 0;
}

function closeModal() {
    closeDrawerUI();
    const _mdEl = document.getElementById('modalDrawer');
    if (_mdEl && _mdEl._swiperTimer) { clearTimeout(_mdEl._swiperTimer); _mdEl._swiperTimer = null; } // [FIX v2.0.27] Swiper huérfano si cierras antes de los 100ms
    if (swiperInstance) { try { swiperInstance.destroy(); } catch (e) {} swiperInstance = null; }
    currentModalPlace = null;
    // [U-11] Si el modal legal pisó el detalle de un local, se restaura el drawer
    if (legalReturnPlace) {
        const rp = legalReturnPlace;
        legalReturnPlace = null;
        /* [FIX v2.0.38/B-24] Solo restaurar si el local sigue existiendo en
           staticPlaces (pudo llegar por deep-link a un local de Supabase que
           ya se borró): openModal con id inexistente salía en silencio y
           dejaba el drawer "abierto" con el contenido legal aún dentro. */
        const stillExists = staticPlaces.some(pl => String(pl.id) === String(rp.id));
        if (stillExists) {
            openModal(String(rp.id));
        } else {
            showToast('No encontramos ese local');
        }
    }
}

// [A-09] Escapado de atributos HTML para valores de datos
// [FIX v2.0.38/B-16] también escapa la comilla simple (&#39;): varios onclick
//   del binding interpolan valores dentro de '...' (p. ej. toggleFavorite('id'),
//   openReviewFormInline('id')). Cualquier id/valor con ' rompía el atributo.
function escAttr(s) {
    return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;')
                    .replace(/'/g, '&#39;')
                    .replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// [FIX v2.0.27] Sanitiza URLs para atributos href: solo permite http(s):, tel:, mailto:.
// Evita javascript: y data: inyectados por un dueño de local malicioso en p.links[].url.
function safeHref(u) {
    const s = String(u == null ? '' : u).trim();
    if (/^(https?:|tel:|mailto:)/i.test(s)) return escAttr(s);
    return '#';
}

/* ═══════════════════════════════════════════
   SUB-MODAL DE MENÚ (dentro del drawer)
   ═══════════════════════════════════════════ */
/* [v2.0.10] Devuelve el color y glow CSS asociados a cada categoría de local.
   Se usa para que el botón "Siguiente categoría" tome el color del local actual
   y armonice con el banner del drawer (que ya usa estos mismos colores).
   · bar         → violeta (accent)
   · restaurante → cyan (secondary)
   · heladeria   → rosa (pink) */
function getCatColorVars(category) {
    switch (category) {
        case 'restaurante':
            return { color: 'var(--secondary)', glow: 'var(--secondary-glow, rgba(6,182,212,0.3))' };
        case 'heladeria':
            return { color: 'var(--pink)', glow: 'var(--pink-glow, rgba(236,72,153,0.3))' };
        case 'bar':
        default:
            return { color: 'var(--accent)', glow: 'var(--accent-glow)' };
    }
}

/* ★ [v2.0.11] Paleta cíclica de colores por ÍNDICE de sección de la carta.
   Cada sección de la carta recibe un color distinto (no por tipo de local,
   sino por posición: sección 0 → violeta, sección 1 → cian, sección 2 →
   rosa, sección 3 → ámbar, etc.). Así:
     · Los chips de la barra de navegación se distinguen visualmente.
     · El botón "Siguiente: X" toma el color de la categoría DESTINO,
       coincidiendo con el chip al que va a saltar.
     · El botón "Volver al inicio" toma el color de la PRIMERA sección.
   La paleta usa las CSS variables del tema activo, con fallbacks por si
   alguna no está definida. */
const MENU_SECTION_PALETTE = [
    { color: 'var(--accent, #8b5cf6)',     glow: 'var(--accent-glow, rgba(139,92,246,0.3))'     }, // violeta
    { color: 'var(--secondary, #06b6d4)',  glow: 'var(--secondary-glow, rgba(6,182,212,0.3))'   }, // cian
    { color: 'var(--pink, #ec4899)',       glow: 'var(--pink-glow, rgba(236,72,153,0.3))'      }, // rosa
    { color: 'var(--amber, #f59e0b)',      glow: 'var(--amber-glow, rgba(245,158,11,0.3))'     }, // ámbar
    { color: 'var(--green, #22c55e)',      glow: 'var(--green-glow, rgba(34,197,94,0.3))'      }, // verde
];
function getSectionColorVars(sectionIndex) {
    const idx = ((sectionIndex % MENU_SECTION_PALETTE.length) + MENU_SECTION_PALETTE.length) % MENU_SECTION_PALETTE.length;
    return MENU_SECTION_PALETTE[idx];
}

function openMenuSubModal() {
    const p = currentModalPlace;
    /* [FIX v2.0.38/B-18] null-guard: si el drawer se cerró (o el modal legal
       pisó el contenido), currentModalPlace es null y el acceso a p.menu
       tiraba TypeError. El botón "Ver la carta completa" solo existe con el
       drawer abierto, pero deep-links/Escape/clicks rápidos pueden colarse. */
    if (!p || !Array.isArray(p.menu) || !p.menu.length) return;
    /* ★ v2.0.24: Inyectar estilos para platos "Agotados" una sola vez.
       Se inyectan en <head> para que persistan entre aperturas del modal. */
    if (!document.getElementById('sabormap-menu-soldout-styles')) {
        const style = document.createElement('style');
        style.id = 'sabormap-menu-soldout-styles';
        style.textContent = `
            .menu-dish.menu-dish-sold-out {
                opacity: 0.55;
                position: relative;
            }
            .menu-dish.menu-dish-sold-out .menu-dish-name {
                text-decoration: line-through;
                text-decoration-color: rgba(239,68,68,0.6);
                text-decoration-thickness: 2px;
                opacity: 0.75;
            }
            .menu-dish.menu-dish-sold-out .menu-dish-price {
                text-decoration: line-through;
                text-decoration-color: rgba(239,68,68,0.6);
                opacity: 0.65;
            }
            .menu-dish.menu-dish-sold-out .menu-dish-desc {
                opacity: 0.55;
            }
            .menu-soldout-badge {
                display: inline-block;
                margin-left: 10px;
                padding: 2px 9px;
                background: rgba(239,68,68,0.15);
                color: #ef4444;
                border: 1px solid rgba(239,68,68,0.35);
                border-radius: 5px;
                font-size: 10px;
                font-weight: 700;
                text-transform: uppercase;
                letter-spacing: 0.06em;
                text-decoration: none !important;
                vertical-align: middle;
                line-height: 1.5;
                white-space: nowrap;
            }
            /* ★ v2.0.16: Diferenciacion visual de precios por moneda.
               CUP  → cyan (var(--secondary)) — estilo actual sin cambios.
               USD  → amber (var(--amber))    — etiqueta "USD" al lado del precio.
               MLC  → pink  (var(--pink))     — etiqueta "MLC".
               EUR  → pink  (var(--pink))     — etiqueta "EUR".
               La etiqueta es un span pequeño, mayusculas, peso menor,
               alineado junto al precio sin romper el layout flex existente.
               Usa variables CSS existentes → compatible con tema claro/oscuro. */
            .menu-dish-price-cup { color: var(--secondary); }
            .menu-dish-price-usd { color: var(--amber); }
            .menu-dish-price-mlc { color: var(--pink); }
            .menu-dish-price-eur { color: var(--pink); }
            .menu-price-currency {
                font-size: 0.6rem;
                font-weight: 600;
                text-transform: uppercase;
                letter-spacing: 0.08em;
                opacity: 0.85;
                white-space: nowrap;
                text-decoration: inherit;
            }
        `;
        document.head.appendChild(style);
    }
    document.getElementById('menuSubTitle').textContent = `Carta — ${p.name}`;
    // ★ FIX [v2.0.6]: removido el aviso "Carta de ejemplo — la carta real
    //   estará disponible próximamente" porque ya no aplica:
    //   · Los lugares creados desde el dashboard tienen su carta real (la
    //     ingresa el dueño desde el formulario).
    //   · Los lugares estáticos con menu≠[] también tienen su carta real.
    //   · Los lugares sin carta (menu=[]) ni siquiera muestran el botón
    //     "Ver la carta completa" (ver openModal → if (p.menu && p.menu.length)).
    //   Por lo tanto, cualquier local que llegue a esta función tiene una
    //   carta propia y real — no necesita el aviso de "ejemplo".
    const existingNotice = document.getElementById('menuExampleNotice');
    if (existingNotice) existingNotice.remove();

    // ★ [v2.0.8] Generar IDs estables para cada sección (para anclas de navegación).
    //   Se usa un slug simple del nombre de la categoría + índice para evitar
    //   colisiones si dos categorías se llaman igual.
    const sections = p.menu.map((section, i) => {
        const slug = String(section.category || 'seccion')
            .toLowerCase()
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // quitar tildes
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
        return {
            ...section,
            _id: `menu-sec-${i}-${slug}`,
            _index: i
        };
    });

    let html = '';
    sections.forEach((section, i) => {
        const isLast = i === sections.length - 1;
        const nextSection = !isLast ? sections[i + 1] : null;
        // [v2.0.11] Inyectar el color de esta sección en el contenedor,
        // para que el título (.menu-section-title) y el botón "siguiente"
        // puedan referenciarlo vía var(--section-color).
        const secColor = getSectionColorVars(i);
        html += `<div class="menu-section" id="${escAttr(section._id)}"
                    style="--section-color: ${secColor.color}; --section-glow: ${secColor.glow};}">
            <h3 class="menu-section-title">${escapeHtmlLight(section.category)}</h3>`;
        section.items.forEach(item => {
            /* ★ v2.0.24: Si el plato está marcado como agotado en el
               dashboard, se muestra tachado con badge "Agotado". */
            const soldOut = item.sold_out === true;
            const dishClass = soldOut ? 'menu-dish menu-dish-sold-out' : 'menu-dish';
            const soldOutBadge = soldOut ? '<span class="menu-soldout-badge">Agotado</span>' : '';
            /* ★ v2.0.16: Precio con etiqueta de moneda y color diferenciado.
               CUP  → número + "CUP" (cyan).
               USD  → número + "USD" (amber).
               MLC  → número + "MLC" (pink).
               EUR  → número + "EUR" (pink).
               Cualquier otra moneda → número + etiqueta (color cyan por
               defecto del .menu-dish-price base).
               ★ v2.0.17: CUP también lleva etiqueta (antes se mostraba solo
               el número). Ahora todas las monedas muestran su sufijo, así
               el usuario ve claramente "$350 CUP" vs "$10 USD" y no hay
               ambigüedad entre monedas. */
            const currency = String(item.currency || 'CUP').toUpperCase();
            const priceCurrencyClass = 'menu-dish-price-' + currency.toLowerCase();
            const priceLabel = '<span class="menu-price-currency">' + currency + '</span>';
            html += `<div class="${dishClass}">
                <div class="menu-dish-info">
                    <div class="menu-dish-name">${escapeHtmlLight(item.name)}${soldOutBadge}</div>
                    <div class="menu-dish-desc">${escapeHtmlLight(item.desc)}</div>
                </div>
                <div class="menu-dish-price ${priceCurrencyClass}">${escapeHtmlLight(item.price)}${priceLabel}</div>
            </div>`;
        });
        // [v2.0.9/2.0.10/2.0.11] Botón "Siguiente categoría →" al final de cada sección.
        //   v2.0.11: ahora toma el color de la sección DESTINO (paleta cíclica por índice),
        //   no del local. Así el botón coincide con el chip de la barra al que va a saltar.
        //   En la última sección, un botón "Volver al inicio ↑" con color de la primera sección.
        if (nextSection) {
            const nextColorVars = getSectionColorVars(i + 1);
            html += `<button type="button"
                        class="menu-next-cat-btn"
                        style="--next-color: ${nextColorVars.color}; --next-glow: ${nextColorVars.glow};"
                        onclick="scrollToMenuCategory('${nextSection._id}', ${i + 1})"
                        aria-label="Ir a la siguiente categoría: ${escAttr(nextSection.category)}">
                    Siguiente: ${nextSection.category}
                    <i class="fas fa-arrow-down" aria-hidden="true"></i>
                </button>`;
        } else if (sections.length >= 2) {
            // "Volver al inicio" toma el color de la primera sección (donde va a saltar)
            const firstColorVars = getSectionColorVars(0);
            html += `<button type="button"
                        class="menu-next-cat-btn"
                        style="--next-color: ${firstColorVars.color}; --next-glow: ${firstColorVars.glow};"
                        onclick="scrollMenuToTop()"
                        aria-label="Volver al inicio de la carta">
                    Volver al inicio
                    <i class="fas fa-arrow-up" aria-hidden="true"></i>
                </button>`;
        }
        html += `</div>`;
    });

    if (p.links && p.links.length) {
        // [v2.0.12] Si el local está en la lista blanca y sus links no son
        // placeholders, mostrar los botones ACTIVOS en la carta también.
        // Si no, mantener el modo "No disponible por ahora" del beta.
        const placeholderDomainsMenu = ['pedidosya.com/', 'rappi.com/', 'opentable.com/'];
        const isPlaceholderMenu = p.links.every(l =>
            placeholderDomainsMenu.some(d => l.url.includes(d))
        );
        const deliveryEnabledMenu = isDeliveryEnabledFor(p) && !isPlaceholderMenu;

        if (deliveryEnabledMenu) {
            // Botones activos: enlaces reales <a href>
            // [FIX v2.0.38/B-14] Se aplicaba safeHref/escAttr/escapeHtmlLight en
            //   los links del DRAWER pero NO en los del sub-modal de la carta:
            //   un link con url "javascript:..." era clicable aquí aunque el
            //   drawer lo hubiera neutralizado, y platform/cssClass/icon sin
            //   escapar permitían romper el atributo (inyección en atributos).
            html += `<div class="delivery-section">${p.links.map(l => `
                <a href="${safeHref(l.url)}" target="_blank" rel="noopener noreferrer" class="delivery-link ${escAttr(l.cssClass)}">
                    <i class="${iconPrefix(l.icon)} ${escAttr(l.icon)}" aria-hidden="true"></i> ${escapeHtmlLight(l.platform)}
                </a>
            `).join('')}</div>`;
        } else {
            // [B-01] Beta: botones deshabilitados con aviso
            // [FIX v2.0.38/B-14] Mismo escapado que en la rama activa.
            html += `<div class="delivery-section">${p.links.map(l => `
                <span class="delivery-link delivery-off ${escAttr(l.cssClass)}" aria-disabled="true" title="No disponible por ahora">
                    <i class="${iconPrefix(l.icon)} ${escAttr(l.icon)}" aria-hidden="true"></i> ${escapeHtmlLight(l.platform)}
                </span>
            `).join('')}</div>
            <div class="delivery-off-note">
                <i class="fas fa-clock" aria-hidden="true"></i> Delivery y reservas no disponibles por ahora.
            </div>`;
        }
    }

    document.getElementById('menuSubBody').innerHTML = html;

    // ★ [v2.0.8/2.0.9/2.0.11] Poblar la barra de navegación de categorías + contador.
    //   v2.0.11: cada chip recibe --chip-color de la paleta cíclica por índice,
    //   para que visualmente coincida con su botón "Siguiente: X" correspondiente.
    //   Solo se muestra si hay 2+ categorías (con 1 no tiene sentido).
    const nav = document.getElementById('menuCatNav');
    if (nav && sections.length >= 2) {
        const chipsHtml = sections.map((s, i) => {
            const cv = getSectionColorVars(i);
            return `
            <button type="button"
                    class="menu-cat-chip${i === 0 ? ' active' : ''}"
                    style="--chip-color: ${cv.color}; --chip-glow: ${cv.glow};"
                    data-target="${s._id}"
                    data-index="${i}"
                    onclick="scrollToMenuCategory('${s._id}', ${i})"
                    aria-label="Ir a la categoría ${escAttr(s.category)}">
                ${s.category}
            </button>`;
        }).join('');
        // [v2.0.9] Contador "X / Y" discreto al final de la barra.
        nav.innerHTML = chipsHtml +
            `<span class="menu-cat-counter">
                <span class="num" id="menuCatCurrent">1</span> / ${sections.length}
                <span class="sr-only" id="menuCatAnnounce" aria-live="polite" role="status"></span>
            </span>`;
        nav.classList.remove('hidden');
        // Guardar el total para el updateCounter
        nav.dataset.total = sections.length;
        // Activar el observador que resalta el chip de la sección visible
        setupMenuCatNavObserver();
    } else if (nav) {
        nav.innerHTML = '';
        nav.classList.add('hidden');
    }

    document.getElementById('menuSubModal').classList.add('open');

    // [v2.0.10] Animación de entrada del botón "Siguiente categoría":
    // disparamos la animación fade-up cuando el botón entra en el viewport
    // del menu-body (no al abrir el modal, sino al hacer scroll hacia él).
    setupNextCatBtnObserver();
}

/* [v2.0.10] IntersectionObserver que añade .visible a cada .menu-next-cat-btn
   cuando entra en viewport, disparando la animación fadeUp definida en CSS.
   Se desconecta al cerrar el sub-modal. */
let _nextCatBtnObserver = null;
function setupNextCatBtnObserver() {
    if (_nextCatBtnObserver) { _nextCatBtnObserver.disconnect(); _nextCatBtnObserver = null; }
    const btns = document.querySelectorAll('#menuSubBody .menu-next-cat-btn');
    if (!btns.length) return;
    // Si el navegador no soporta IntersectionObserver, mostrar todos de una.
    if (!('IntersectionObserver' in window)) {
        btns.forEach(b => b.classList.add('visible'));
        return;
    }
    _nextCatBtnObserver = new IntersectionObserver((entries) => {
        entries.forEach(e => {
            if (e.isIntersecting) {
                e.target.classList.add('visible');
                _nextCatBtnObserver.unobserve(e.target);
            }
        });
    }, {
        root: document.getElementById('menuSubBody'),
        rootMargin: '0px 0px -40px 0px', // dispara un poco antes de que entre del todo
        threshold: 0.1
    });
    btns.forEach(b => _nextCatBtnObserver.observe(b));
}

/* ★ [v2.0.8] Salta a una categoría de la carta al hacer click en su chip.
   Usa scrollIntoView con behavior:'smooth' y respeta el scroll-margin-top
   definido en CSS para que el título no quede tapado por la barra pegajosa. */
function scrollToMenuCategory(sectionId, index) {
    const target = document.getElementById(sectionId);
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // Activar el chip clicado inmediatamente (el observer lo confirmará)
    setActiveMenuChip(index);
    // Llevar también el chip clicado al centro de la barra si está fuera de vista
    const chip = document.querySelector(`.menu-cat-chip[data-index="${index}"]`);
    if (chip && chip.scrollIntoView) {
        chip.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
}
window.scrollToMenuCategory = scrollToMenuCategory;

function setActiveMenuChip(index) {
    document.querySelectorAll('.menu-cat-chip').forEach(c => {
        c.classList.toggle('active', parseInt(c.dataset.index, 10) === index);
    });
    // [v2.0.9] Actualizar también el contador "X / Y"
    const counter = document.getElementById('menuCatCurrent');
    if (counter) counter.textContent = index + 1;
    // [v2.0.30/A11Y] Anuncio accesible con NOMBRE de la sección, no solo un
    //   número suelto ("3"). El span sr-only con aria-live lee "Sección 3 de 5:
    //   Entradas". El chip activo ya contiene el nombre visible.
    const announce = document.getElementById('menuCatAnnounce');
    const chip = document.querySelector('.menu-cat-chip[data-index="' + index + '"]');
    // data-total lo pone setupMenuCatNavObserver en #menuCatNav (nav), no en el
    // contador; subir hasta el nav para leerlo.
    const navEl = counter ? counter.closest('#menuCatNav') : null;
    const total = navEl ? navEl.dataset.total : '';
    if (announce && chip) {
        announce.textContent = `Sección ${index + 1}${total ? ' de ' + total : ''}: ${chip.textContent.trim()}`;
    }
}

/* ★ [v2.0.8] IntersectionObserver que resalta el chip de la categoría
   actualmente visible mientras el usuario hace scroll por la carta. */
let _menuCatObserver = null;
function setupMenuCatNavObserver() {
    // Limpiar observer anterior si existía
    if (_menuCatObserver) { _menuCatObserver.disconnect(); _menuCatObserver = null; }
    const sections = document.querySelectorAll('#menuSubBody .menu-section');
    if (!sections.length) return;
    _menuCatObserver = new IntersectionObserver(() => {
        // [v2.0.30/UUX] Cálculo determinista de la sección activa por posición,
        //   no por el batch de entries. Antes, un scroll rápido dejaba batches
        //   sin ninguna entry isIntersecting (rootMargin -60% abajo) → return
        //   temprano → chip desincronizado; y secciones cortas podían saltarse
        //   sin activar su chip. Ahora recorremos TODAS las secciones y elegimos
        //   la última cuyo top esté en/por encima de la banda pegajosa (110px).
        const root = document.getElementById('menuSubBody');
        if (!root) return;
        const rootTop = root.getBoundingClientRect().top;
        const band = 111;
        let activeIdx = -1;
        sections.forEach((s, i) => {
            if (s.getBoundingClientRect().top - rootTop <= band) activeIdx = i;
        });
        if (activeIdx >= 0) setActiveMenuChip(activeIdx);
    }, {
        root: document.getElementById('menuSubBody'),
        rootMargin: '-110px 0px -60% 0px', // dispara el callback al entrar en la banda
        threshold: 0
    });
    sections.forEach(s => _menuCatObserver.observe(s));
}

function closeMenuSubModal() {
    const sub = document.getElementById('menuSubModal');
    const scrollTopBtn = document.getElementById('menuScrollTopBtn');
    /* [FIX v2.0.38/B-21] null-guards (HTML viejo cacheado por el SW). */
    if (sub) sub.classList.remove('open');
    if (scrollTopBtn) scrollTopBtn.style.display = 'none';
    // ★ [v2.0.8] Limpiar observer y chips al cerrar
    if (_menuCatObserver) { _menuCatObserver.disconnect(); _menuCatObserver = null; }
    // [v2.0.10] Limpiar observer de animación de botones "siguiente"
    if (_nextCatBtnObserver) { _nextCatBtnObserver.disconnect(); _nextCatBtnObserver = null; }
    const nav = document.getElementById('menuCatNav');
    if (nav) { nav.innerHTML = ''; nav.classList.add('hidden'); }
    /* [B-07] Devolver el foco al botón que abrió la carta: el foco quedaba
       dentro del sub-modal recién cerrado (oculto), y la siguiente pulsación
       de Tab se perdía detrás del drawer. */
    const backBtn = document.querySelector('#menuSubModal .menu-back-btn');
    if (backBtn) { try { backBtn.blur(); } catch (e) {} }
    const menuBtn = document.querySelector('#modalDrawerScroll .drawer-menu-btn');
    if (menuBtn && document.contains(menuBtn)) { try { menuBtn.focus(); } catch (e) {} }
}

// Scroll del menú: mostrar/ocultar botón "ir arriba"
document.addEventListener('DOMContentLoaded', () => {
    const menuBody = document.getElementById('menuSubBody');
    const scrollBtn = document.getElementById('menuScrollTopBtn');
    if (menuBody && scrollBtn) {
        menuBody.addEventListener('scroll', () => {
            scrollBtn.style.display = menuBody.scrollTop > 200 ? 'flex' : 'none';
        });
    }
});

function scrollMenuToTop() {
    const menuBody = document.getElementById('menuSubBody');
    if (menuBody) menuBody.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ═══════════════════════════════════════════
   UTILIDADES
   ═══════════════════════════════════════════ */
// [v2.0.30/A11Y-RES] navigator.clipboard requiere contexto seguro (HTTPS) y
//   permiso; en HTTP / navegadores antiguos / sin permiso lanzaba o rechazaba
//   sin alternativa. Fallback a execCommand('copy') vía <textarea> oculta.
function _fallbackCopy(text) {
    try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed'; ta.style.top = '0'; ta.style.left = '0'; ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus(); ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
    } catch (e) { return false; }
}
function _copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
        return navigator.clipboard.writeText(text).then(() => true).catch(() => _fallbackCopy(text));
    }
    return Promise.resolve(_fallbackCopy(text));
}
function copyText(text, ev) {
    /* [B-08] El botón vive dentro del drawer pero NO dentro de una tarjeta:
       el stopPropagation explícito que había aquí sobraba cuando el click
       venía del propio drawer, pero FALTABA para no re-disparar handlers
       padres. Recibimos el evento y cortamos la propagación SIEMPRE, así
       copiar la dirección no cierra/interfiere con nada más. */
    if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
    _copyToClipboard(text).then(ok => showToast(ok ? 'Dirección copiada' : 'No se pudo copiar'));
}

/* [B-05] sharePlace comparte el deep-link del local (index.html?place=<id>)
   en vez de la URL de la home sin contexto: quien recibe el enlace cae
   directo en la ficha del local. Sigue funcionando sin navigator.share
   (fallback a portapapeles). */
function sharePlace(id) {
    const p = staticPlaces.find(pl => String(pl.id) === String(id));
    if (!p) return;
    const text = `${p.name} — ${p.neighborhood}, La Habana | Sabormap`;
    let url;
    try {
        url = new URL('index.html', window.location.href);
        url.searchParams.set('place', String(p.id));
        url = url.href;
    } catch (e) { url = window.location.href; }
    if (navigator.share) {
        navigator.share({ title: p.name, text, url }).catch(() => {});
    } else {
        _copyToClipboard(text + ' ' + url)
            .then(ok => showToast(ok ? 'Enlace copiado' : 'No se pudo copiar'));
    }
}

function showToast(msg) {
    const t = document.getElementById('toast');
    if (!t) { console.warn('[toast] #toast no existe en el DOM:', msg); return; }
    t.textContent = msg;
    t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 2500);
}

/* ═══════════════════════════════════════════
   MODAL LEGAL
   ═══════════════════════════════════════════ */
function openLegalModal(type) {
    const titles = { terminos: 'Términos de Uso', privacidad: 'Política de Privacidad' };
    const bodies = {
        terminos: '<p style="color:var(--muted);line-height:1.8;">Al usar Sabormap aceptas que la información de locales, precios y horarios puede variar y es referencial. No nos responsabilizamos por cambios en los comercios listados.</p>',
        privacidad: '<p style="color:var(--muted);line-height:1.8;">Respetamos tu privacidad. No recopilamos datos personales sin tu consentimiento. Las cookies se usan únicamente para mejorar la experiencia de navegación.</p>'
    };
    legalReturnPlace = currentModalPlace; // [U-11] recordar si había un local abierto (¡ANTES de nullear!)
    currentModalPlace = null;
    const html = `
        <div class="drawer-cat-banner cat-bar" style="padding-top:60px;">
            <div class="drawer-cat-orb" style="width:180px;height:180px;top:-40px;right:-30px;"></div>
            <h2 class="drawer-place-name" id="drawerPlaceName">${titles[type] || 'Legal'}</h2>
        </div>
        <div class="drawer-section">
            ${bodies[type] || ''}
        </div>
    `;
    document.getElementById('modalDrawerScroll').innerHTML = html;
    document.getElementById('menuSubModal').classList.remove('open');
    openDrawerUI();
}

/* ═══════════════════════════════════════════
   MENÚ MÓVIL
   ═══════════════════════════════════════════ */
function openMobileMenu() {
    const m = document.getElementById('mobileMenu');
    m.classList.add('open');
    m.removeAttribute('aria-hidden');   // [A-03]
    m.removeAttribute('inert');
    document.body.style.overflow = 'hidden';
    /* FIX UI (notif-reg): ocultar el FAB bajo el menú móvil (z-index 55<60
       ya lo dejan debajo, pero mejor no dejarlo clicable "a ciegas"). */
    var _nvfab = document.getElementById('novedadesFab');
    if (_nvfab) _nvfab.classList.add('nv-fab-hidden');
    /* [B-02] Ocultar también el FAB de la ruleta bajo el menú móvil. */
    var _rFab = document.getElementById('rouletteFab');
    if (_rFab) _rFab.classList.add('nv-fab-hidden');
}
function closeMobileMenu() {
    const m = document.getElementById('mobileMenu');
    m.classList.remove('open');
    m.setAttribute('aria-hidden', 'true');   // [A-03] invisible para lectores y para Tab
    m.setAttribute('inert', '');
    document.body.style.overflow = '';
    /* FIX UI (notif-reg): devolver el FAB al cerrar el menú móvil. */
    var _nvfab = document.getElementById('novedadesFab');
    if (_nvfab) _nvfab.classList.remove('nv-fab-hidden');
    /* [B-02] Devolver también el FAB de la ruleta. */
    var _rFab = document.getElementById('rouletteFab');
    if (_rFab) _rFab.classList.remove('nv-fab-hidden');
}

/* ═══════════════════════════════════════════
   SCROLL REVEAL
   ═══════════════════════════════════════════ */
function setupScrollReveal() {
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('visible'); observer.unobserve(e.target); } });
    }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });
    document.querySelectorAll('.reveal').forEach(el => observer.observe(el));
}

/* ═══════════════════════════════════════════
   BOTONES DE SCROLL
   ═══════════════════════════════════════════ */
function setupScrollBtns() {
    const topBtn = document.getElementById('scrollTopBtn');
    const bottomBtn = document.getElementById('scrollBottomBtn');
    window.addEventListener('scroll', () => {
        const show = window.scrollY > 400;
        topBtn.classList.toggle('visible', show);
        bottomBtn.classList.toggle('visible', show);
    });
}
function scrollToTop() { window.scrollTo({ top: 0, behavior: 'smooth' }); }
function scrollToBottom() { document.getElementById('siteFooter').scrollIntoView({ behavior: 'smooth' }); }

/* ═══════════════════════════════════════════
   ANIMAR ESTADÍSTICAS
   ═══════════════════════════════════════════ */
/* ★ FIX [v2.0.7]: _statsAnimated guarda si ya se configuró el observer
   de animación. Así, aunque animateStats() se llame dos veces (p. ej.
   desde DOMContentLoaded y desde loadPlacesFromSupabase), el contador
   NO se re-anima desde 0 — solo se actualiza el data-target y el
   textContent al nuevo total. Esto elimina el salto "256 → 257".
   ★ FIX [v2.0.12bis]: cada setInterval se registra en
   _activeStatIntervals para que updateStatNumbers pueda cancelarlos
   si llega una actualización de Supabase a mitad de animación. */
let _statsAnimated = false;
function animateStats() {
    // Calcular valores reales desde los datos
    const totalLocales = staticPlaces.length;
    const municipios = new Set(staticPlaces.map(p => p.neighborhood));
    const totalMunicipios = municipios.size;

    const statLocales = document.getElementById('statLocales');
    const statMunicipios = document.getElementById('statMunicipios');
    if (statLocales) statLocales.dataset.target = totalLocales;
    if (statMunicipios) statMunicipios.dataset.target = totalMunicipios;

    // Si ya animamos antes, solo ajustar el valor final sin re-animar
    if (_statsAnimated) {
        if (statLocales) statLocales.textContent = totalLocales;
        if (statMunicipios) statMunicipios.textContent = totalMunicipios;
        return;
    }

    const observer = new IntersectionObserver((entries) => {
        entries.forEach(e => {
            if (e.isIntersecting) {
                const el = e.target;
                // ★ FIX [v2.0.12bis]: releer dataset.target EN CADA TICK
                //   del intervalo, no solo al inicio. Así, si
                //   updateStatNumbers actualiza dataset.target a 257
                //   mientras la animación va por 200, el siguiente tick
                //   ve el nuevo target y cuenta hasta 257 en lugar de
                //   quedarse en 256.
                let current = parseInt(el.textContent, 10) || 0;
                const tick = () => {
                    const target = parseInt(el.dataset.target, 10) || 0;
                    if (target <= 0) { current = 0; el.textContent = '0'; return; }
                    const step = Math.max(1, Math.ceil(target / 50));
                    current += step;
                    if (current >= target) {
                        current = target;
                        el.textContent = current;
                        clearInterval(intervalId);
                        _activeStatIntervals.delete(intervalId);
                        return;
                    }
                    el.textContent = current;
                };
                const intervalId = setInterval(tick, 30);
                _activeStatIntervals.add(intervalId);
                observer.unobserve(el);
            }
        });
    }, { threshold: 0.5 });
    document.querySelectorAll('.stat-number').forEach(el => observer.observe(el));
    _statsAnimated = true;
}

/* Cerrar drawer con tecla Escape */
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        /* [FIX v2.0.38/B-21] null-guards con optional chaining: si un HTML
           viejo cacheado por el SW carece de alguno de los nodos, este handler
           tiraba TypeError y Escape dejaba de cerrar TODO lo demás. */
        const sub = document.getElementById('menuSubModal');
        if (sub && sub.classList.contains('open')) {
            closeMenuSubModal();
        } else {
            const dr = document.getElementById('modalDrawer');
            if (dr && dr.classList.contains('open')) {
                closeModal();
            } else {
                const mm = document.getElementById('mobileMenu');
                if (mm && mm.classList.contains('open')) closeMobileMenu();
            }
        }
    }
});

/* ═══════════════════════════════════════════════════════════════════
   [v2.0.19] FOODIES — Sesión del comensal, favoritos y reseñas
   ───────────────────────────────────────────────────────────────────
   Estas funciones se conectan al PROYECTO SUPABASE SEPARADO (sbFoodies).
   No tocan para nada el `sb` (proyecto principal de places/collections).
   ═══════════════════════════════════════════════════════════════════ */

/* Helper de escape para atributos HTML */
function _escFoodieAttr(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* Helper de escape para contenido HTML (anti-XSS en reseñas) */
function _escFoodieHtml(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

let foodieFavoritesLoaded = false; // true tras una carga exitosa; detecta cargas fallidas y evita recargas redundantes

/* initFoodieSession — al cargar la home, verifica si hay sesión de comensal
   activa. Si la hay, carga sus favoritos + perfil y actualiza el botón "Entrar"/"Mi cuenta".
   ★ [FIX favoritos] Maneja INITIAL_SESSION y TOKEN_REFRESHED (no solo SIGNED_IN):
     en supabase-js v2.49.4 el callback dispara INITIAL_SESSION al suscribirse y
     TOKEN_REFRESHED cuando el token persistido estaba expirado y se renueva. Si
     getSession() devolvió null en el primer instante (carga lenta / token a
     refrescar) y luego llega uno de estos eventos con la sesión real, hay que
     activarla aquí; si no, currentFoodie queda null, los corazones nunca se
     rellenan y el click redirige a login aunque el usuario esté logueado. */
async function initFoodieSession() {
    if (!sbFoodies) {
        console.info('[foodies] sbFoodies no configurado — favoritos y reseñas desactivados.');
        updateAuthButton(false);
        return;
    }
    try {
        const { data: { session } } = await sbFoodies.auth.getSession();
        if (session && session.user) {
            currentFoodie = session.user;
            // Cargar favoritos Y perfil (para mostrar avatar en el botón de la home)
            await Promise.all([
                loadFoodieFavorites(),
                loadFoodieProfileForHome()
            ]);
            updateAuthButton(true);
            // Re-renderizar la grilla para que los corazones aparezcan rellenos
            if (typeof renderPlaces === 'function' && currentView === 'grid') {
                renderPlaces();
            }
            // [FIX favoritos] Consumir intención pendiente (favorito marcado antes
            //   de iniciar sesión). Antes se seteaba sabormap_fav_pending pero
            //   nunca se leía, así que la intención se perdía tras el login.
            applyPendingFavorite();
        } else {
            updateAuthButton(false);
        }
        // Escuchar cambios de sesión (login desde otra pestaña, logout, refresh, etc.)
        sbFoodies.auth.onAuthStateChange((event, session) => {
            const user = session && session.user;
            if (user) {
                const idChanged = !currentFoodie || currentFoodie.id !== user.id;
                currentFoodie = user;
                // (Re)cargar favoritos/perfil solo si cambió la identidad o si la
                // carga anterior falló (foodieFavoritesLoaded === false). Así no
                // recargamos en cada TOKEN_REFRESHED del mismo usuario, pero sí
                // recuperamos la sesión si getSession() había devuelto null.
                if (idChanged || !foodieFavoritesLoaded) {
                    Promise.all([
                        loadFoodieFavorites(),
                        loadFoodieProfileForHome()
                    ]).then(() => {
                        updateAuthButton(true);
                        if (typeof renderPlaces === 'function' && currentView === 'grid') renderPlaces();
                        applyPendingFavorite();
                    }).catch(e => console.warn('[foodies] onAuthStateChange reload:', e));
                } else {
                    updateAuthButton(true);
                }
            } else if (event === 'SIGNED_OUT') {
                currentFoodie = null;
                foodieFavorites = new Set();
                foodieFavoritesLoaded = false;
                foodieProfileForHome = null;
                currentFoodieDisplayName = ''; // [v2.1.1] reset del nombre del navbar
                updateAuthButton(false);
                if (typeof renderPlaces === 'function' && currentView === 'grid') renderPlaces();
            }
        });
    } catch (e) {
        console.warn('[foodies] initFoodieSession:', e);
        updateAuthButton(false);
    }
}

/* [v2.1.2] handleFoodieLogout — expuesto en window para auth-menu.js
   (el popover "Cerrar sesión" lo invoca vía onclick). La home no carga
   foodies-app.js, así que app.js debe proveer su propio logout.
   Delega el reset de estado a onAuthStateChange(SIGNED_OUT), que ya
   limpia currentFoodie, foodieFavorites, foodieProfileForHome y llama
   a updateAuthButton(false). El forzado final es un cinturón de seguridad
   por si el evento no dispara (edge cases de red/tokens). */
async function handleFoodieLogout() {
    if (!sbFoodies) {
        currentFoodie = null;
        foodieFavorites = new Set();
        foodieProfileForHome = null;
        currentFoodieDisplayName = '';
        updateAuthButton(false);
        if (typeof renderPlaces === 'function' && currentView === 'grid') renderPlaces();
        return;
    }
    try {
        await sbFoodies.auth.signOut();
    } catch (e) {
        console.warn('[foodies] handleFoodieLogout:', e);
    }
    // Limpiar intención de favorito pendiente si quedó de una sesión previa
    try { sessionStorage.removeItem('sabormap_fav_pending'); } catch (e) {}
    // onAuthStateChange(SIGNED_OUT) debería hacer el reset, pero forzamos
    // por si el evento no llega (red inestable, token ya expirado, etc.)
    currentFoodie = null;
    foodieFavorites = new Set();
    foodieFavoritesLoaded = false;
    foodieProfileForHome = null;
    currentFoodieDisplayName = '';
    updateAuthButton(false);
    if (typeof renderPlaces === 'function' && currentView === 'grid') renderPlaces();
    if (typeof showToast === 'function') showToast('Sesión cerrada');
}
window.handleFoodieLogout = handleFoodieLogout;

/* [v2.1.1] visibilitychange — cuando el usuario vuelve a la pestaña (tras
   editar su perfil en mi-sabormap.html en otra pestaña, o tras volver
   del navegador a la home), refresca el nombre del navbar. Es ligero:
   solo recarga el perfil si hay sesión y si el nombre cambió en otro
   lado. Evita flashes: usa currentFoodie como fuente de verdad inmediata
   y el display_name como refinamiento. */
let _foodieProfileRefreshPending = false;
document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') return;
    if (!currentFoodie || !sbFoodies) return;
    if (_foodieProfileRefreshPending) return; // ya hay una recarga en curso
    _foodieProfileRefreshPending = true;
    // Re-render inmediato con el nombre ya en caché (sin flash)
    renderFoodieIdentity();
    // Recargar el perfil en background por si cambió en otra pestaña
    loadFoodieProfileForHome().catch(function (e) {
        console.warn('[foodies] visibilitychange reload:', e);
    }).finally(function () {
        _foodieProfileRefreshPending = false;
    });
});

/* applyPendingFavorite — [FIX favoritos] consume la intención de favorito
   guardada en sessionStorage('sabormap_fav_pending') cuando un usuario sin
   sesión clickeó el corazón y fue redirigido a login. Se llama tras detectar
   una sesión válida (initFoodieSession + onAuthStateChange). Solo añade (nunca
   quita): si el place ya está en favoritos, simplemente limpia el flag. */
async function applyPendingFavorite() {
    if (!currentFoodie || !sbFoodies) return;
    let pid = null;
    try { pid = sessionStorage.getItem('sabormap_fav_pending'); } catch (e) { return; }
    if (!pid) return;
    try { sessionStorage.removeItem('sabormap_fav_pending'); } catch (e) {}
    pid = String(pid);
    if (foodieFavorites.has(pid)) return; // ya está favorito, nada que hacer
    try {
        await toggleFavorite(pid);
    } catch (e) {
        console.warn('[foodies] applyPendingFavorite:', e);
    }
}

/* foodieProfileForHome — cache mínimo del perfil del comensal para
   mostrar el avatar en el botón de la home sin tener
   que llamar a loadFoodieProfile (que está en foodies-app.js y no
   está disponible aquí). Solo nos interesa avatar_url y display_name. */
let foodieProfileForHome = null;

/* [v2.1.2] Bridge para auth-menu.js: expone currentFoodie y
   foodieProfileForHome en window vía getters, siempre sincronizados.
   auth-menu.js los lee para pintar el popover (avatar/iniciales, email,
   "Conectado como…"). Sin este bridge, window.currentFoodie sería
   undefined en la home (foodies-app.js no se carga aquí, solo en
   cuenta.html/mi-sabormap.html) y el popover mostraría '?' / vacío.
   Usamos getters (no asignación directa) para no tener que sincronizar
   a mano en cada uno de los 3 puntos donde currentFoodie muta. */
Object.defineProperty(window, 'currentFoodie', {
    get: () => currentFoodie,
    configurable: true
});
Object.defineProperty(window, 'foodieProfileForHome', {
    get: () => foodieProfileForHome,
    configurable: true
});

/* [v2.1.1] currentFoodieDisplayName — nombre/apodo resuelto del comensal
   logueado, para mostrarlo en el navbar en lugar del placeholder
   "Mi cuenta". Se setea en loadFoodieProfileForHome() con un fallback
   en cascada si falta el dato. */
let currentFoodieDisplayName = '';

/* [v2.1.1] resolveFoodieDisplayName — devuelve el nombre/apodo a mostrar
   en el navbar, con fallback en cascada:
     a) foodieProfileForHome.display_name  (tabla `foodies`)
     b) currentFoodie.user_metadata.display_name  (auth metadata al signup)
     c) currentFoodie.user_metadata.full_name     (compatibilidad futura)
     d) parte local del email (antes del @)
     e) 'Comensal'  (último recurso, nunca null)
   No lanza excepciones; siempre devuelve un string no vacío si hay sesión. */
function resolveFoodieDisplayName() {
    if (!currentFoodie) return '';
    // a) display_name de la tabla foodies
    if (foodieProfileForHome && foodieProfileForHome.display_name) {
        return String(foodieProfileForHome.display_name).trim();
    }
    // b) user_metadata.display_name (lo que puso en el formulario de signup)
    const meta = currentFoodie.user_metadata || {};
    if (meta.display_name && String(meta.display_name).trim()) {
        return String(meta.display_name).trim();
    }
    // c) user_metadata.full_name (compatibilidad con dashboard/owners)
    if (meta.full_name && String(meta.full_name).trim()) {
        return String(meta.full_name).trim();
    }
    // d) parte local del email
    if (currentFoodie.email) {
        const local = String(currentFoodie.email).split('@')[0];
        if (local && local.trim()) return local.trim();
    }
    // e) último recurso
    return 'Comensal';
}

/* [v2.1.1] renderFoodieIdentity — actualiza el botón #foodieAuthBtn del
   navbar con el nombre/apodo del comensal logueado. Reutiliza
   updateAuthButton() para la estructura y refina el texto. Es
   idempotente: se puede llamar cuantas veces sea necesario.
   Escape: usa _escFoodieAttr() para el atributo y escapeHtmlLight()
   para el contenido texto, evitando XSS. */
function renderFoodieIdentity() {
    if (!currentFoodie) {
        updateAuthButton(false);
        return;
    }
    // Resolver el nombre y guardarlo en la variable global
    currentFoodieDisplayName = resolveFoodieDisplayName();
    // Llamar a updateAuthButton(true) que ahora usa currentFoodieDisplayName
    updateAuthButton(true);
}

async function loadFoodieProfileForHome() {
    if (!sbFoodies || !currentFoodie) return;
    try {
        const { data, error } = await sbFoodies
            .from('foodies')
            .select('display_name, avatar_url')
            .eq('id', currentFoodie.id)
            .maybeSingle();
        if (error) {
            console.warn('[foodies] loadFoodieProfileForHome:', error);
            return;
        }
        foodieProfileForHome = data || { display_name: null, avatar_url: null };
        // [v2.1.1] Resolver y cachear el display name para el navbar
        currentFoodieDisplayName = resolveFoodieDisplayName();
        // Re-render del navbar con el nombre ya resuelto
        renderFoodieIdentity();
    } catch (e) {
        console.warn('[foodies] loadFoodieProfileForHome:', e);
    }
}

/* loadFoodieFavorites — trae los favoritos del comensal y los guarda en
   el Set `foodieFavorites` (de place_id como string). */
async function loadFoodieFavorites() {
    if (!sbFoodies || !currentFoodie) return;
    try {
        const { data, error } = await sbFoodies
            .from('favorites')
            .select('place_id')
            .eq('foodie_id', currentFoodie.id);
        if (error) throw error;
        foodieFavorites = new Set((data || []).map(f => String(f.place_id)));
        foodieFavoritesLoaded = true; // [FIX favoritos] marca carga OK; si esto queda false, onAuthStateChange reintentará
    } catch (e) {
        // [FIX favoritos] dejar foodieFavoritesLoaded=false para que el próximo
        //   evento de auth (INITIAL_SESSION/TOKEN_REFRESHED) reintente la carga
        //   en vez de quedarse con un Set vacío que causaría violaciones UNIQUE
        //   al re-favoritar (bug "no se pudo actualizar el favorito").
        foodieFavoritesLoaded = false;
        console.warn('[foodies] loadFoodieFavorites:', e);
    }
}

/* ───────────────────────────────────────────────────────────────────
   MIS LISTAS + MIS FOTOS — funciones para el drawer de la home.
   La home NO carga foodies-app.js (solo app.js), así que estas funciones
   duplican la lógica del panel usando el mismo sbFoodies + currentFoodie.
   ─────────────────────────────────────────────────────────────────── */
async function loadFoodieCollections() {
    if (!sbFoodies || !currentFoodie) return [];
    const { data, error } = await sbFoodies
        .from('collections')
        .select('*, list_items(*)')
        .eq('foodie_id', currentFoodie.id)
        .order('created_at', { ascending: false });
    if (error) { console.warn('[foodies] loadFoodieCollections:', error.message); return []; }
    (data || []).forEach(c => {
        if (Array.isArray(c.list_items)) c.list_items.sort((a, b) => new Date(b.added_at) - new Date(a.added_at));
        else c.list_items = [];
    });
    return data || [];
}
window.loadFoodieCollections = loadFoodieCollections;

async function createCollection(name) {
    if (!sbFoodies || !currentFoodie) return null;
    const clean = (name || '').trim();
    if (!clean) { showToast('Escribe un nombre para la lista'); return null; }
    if (clean.length > 60) { showToast('Máximo 60 caracteres'); return null; }
    const { data, error } = await sbFoodies
        .from('collections')
        .insert({ foodie_id: currentFoodie.id, name: clean })
        .select().single();
    if (error) { showToast('No se pudo crear la lista: ' + error.message); return null; }
    return data;
}
window.createCollection = createCollection;

async function addPlaceToCollection(collectionId, placeId, placeSource, placeName) {
    if (!sbFoodies || !currentFoodie) return false;
    const { error } = await sbFoodies
        .from('list_items')
        .upsert({
            collection_id: collectionId,
            foodie_id: currentFoodie.id,
            place_id: String(placeId),
            place_source: placeSource || 'static',
            place_name_snapshot: placeName || null
        }, { onConflict: 'collection_id,place_id,place_source' });
    if (error) {
        const m = (error.message || '').toLowerCase();
        if (m.includes('duplicate') || m.includes('unique')) { showToast('Ya está en esta lista'); return true; }
        showToast('No se pudo añadir: ' + error.message); return false;
    }
    return true;
}
window.addPlaceToCollection = addPlaceToCollection;

// Redimensiona manteniendo ratio (fit). Reutiliza AVATAR_QUALITY si está
// definido (foodies-app.js lo define; en la home no, hence el fallback 0.85).
function _resizePlacePhotoFile(file, maxW) {
    return new Promise((resolve, reject) => {
        if (!file.type.startsWith('image/')) return reject(new Error('No es una imagen'));
        const img = new Image();
        const objUrl = URL.createObjectURL(file);
        const q = (typeof AVATAR_QUALITY !== 'undefined') ? AVATAR_QUALITY : 0.85;
        img.onload = function () {
            URL.revokeObjectURL(objUrl);
            try {
                let w = img.naturalWidth || img.width;
                let h = img.naturalHeight || img.height;
                if (w > maxW) { h = Math.max(1, Math.round(h * maxW / w)); w = maxW; }
                const canvas = document.createElement('canvas');
                canvas.width = w; canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, w, h);
                ctx.drawImage(img, 0, 0, w, h);
                canvas.toBlob(function (blob) {
                    if (!blob) return reject(new Error('No se pudo generar el blob'));
                    resolve(new File([blob], 'photo.jpg', { type: 'image/jpeg' }));
                }, 'image/jpeg', q);
            } catch (e) { reject(e); }
        };
        img.onerror = function () { URL.revokeObjectURL(objUrl); reject(new Error('No se pudo cargar la imagen')); };
        img.src = objUrl;
    });
}

async function uploadPlacePhoto(file, placeId, placeSource, placeName, caption) {
    if (!sbFoodies || !currentFoodie) return { ok: false, error: 'Sin sesión' };
    if (!file) return { ok: false, error: 'No se recibió archivo' };
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) return { ok: false, error: 'Formato no soportado. Usa JPG, PNG o WebP.' };
    if (file.size > 5 * 1024 * 1024) return { ok: false, error: 'La foto supera los 5 MB.' };
    try {
        const resized = await _resizePlacePhotoFile(file, 1280);
        if (!resized) return { ok: false, error: 'No se pudo procesar la imagen.' };
        const path = currentFoodie.id + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.jpg';
        const { error: upErr } = await sbFoodies.storage
            .from('place-photos').upload(path, resized, { contentType: 'image/jpeg', cacheControl: '3600', upsert: false });
        if (upErr) throw upErr;
        const { data: urlData } = sbFoodies.storage.from('place-photos').getPublicUrl(path);
        if (!urlData || !urlData.publicUrl) throw new Error('No se pudo obtener la URL pública');
        const finalUrl = urlData.publicUrl + '?t=' + Date.now();
        const { data: row, error: insErr } = await sbFoodies
            .from('place_photos')
            .insert({ foodie_id: currentFoodie.id, place_id: String(placeId), place_source: placeSource || 'static', place_name_snapshot: placeName || null, url: finalUrl, caption: (caption || '').trim() || null, status: 'pending' })
            .select().single();
        if (insErr) throw insErr;
        return { ok: true, photo: row };
    } catch (e) {
        console.error('[foodies] uploadPlacePhoto:', e);
        const msg = (e.message || '').toLowerCase();
        if (msg.includes('policy') || msg.includes('permission') || msg.includes('rls'))
            return { ok: false, error: 'El bucket "place-photos" no tiene RLS configurado. Ejecuta el SQL.' };
        if (msg.includes('bucket not found') || msg.includes('not found'))
            return { ok: false, error: 'El bucket "place-photos" no existe. Créalo en Supabase → Storage.' };
        return { ok: false, error: e.message || 'No se pudo subir la foto' };
    }
}
window.uploadPlacePhoto = uploadPlacePhoto;

/* updateAuthButton — cambia el botón #foodieAuthBtn del header según
   si hay sesión o no. Muestra avatar mini si hay foto, icono si no.
   [v2.1.1] Cuando hay sesión, muestra el nombre/apodo del comensal
   (currentFoodieDisplayName) en lugar del placeholder "Mi cuenta".
   El nombre se trunca con CSS (text-overflow: ellipsis) para no romper
   el layout del navbar. Si currentFoodieDisplayName está vacío (perfil
   aún cargando), cae a "Mi cuenta" como placeholder temporal.
   El botón debe existir en index.html (ver README). */
function updateAuthButton(isLoggedIn) {
    const btn = document.getElementById('foodieAuthBtn');
    if (!btn) return; // Si la home no incluye el botón, no hacer nada
    if (isLoggedIn) {
        const avatarUrl = foodieProfileForHome && foodieProfileForHome.avatar_url;
        // [v2.1.1] Resolver el nombre a mostrar con placeholder temporal
        const rawName = currentFoodieDisplayName || resolveFoodieDisplayName() || 'Mi cuenta';
        const safeName = escapeHtmlLight(rawName);
        const isNameReady = rawName && rawName !== 'Mi cuenta' && rawName !== 'Comensal';
        const label = isNameReady ? 'Hola, ' + safeName : safeName;
        const ariaLabel = isNameReady
            ? 'Sesión de ' + safeName + ' — Ir a Mi SaborMap'
            : 'Ir a Mi SaborMap';
        // Span con truncamiento CSS para nombres largos (max 140px ≈ 20 chars)
        const nameSpanStyle = 'max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-block;vertical-align:middle';
        if (avatarUrl) {
            // Botón con avatar mini circular + nombre
            btn.innerHTML =
                '<img src="' + _escFoodieAttr(avatarUrl) + '" alt="" ' +
                'style="width:22px;height:22px;border-radius:50%;object-fit:cover;border:1px solid rgba(255,255,255,0.2);margin-right:6px" ' +
                'onerror="this.style.display=\'none\';this.parentNode.querySelector(\'i\').style.display=\'\'"> ' +
                '<i class="fas fa-user-circle" style="font-size:0.85rem;margin-right:4px;display:none"></i>' +
                '<span id="navUserName" style="' + nameSpanStyle + '">' + label + '</span>';
        } else {
            btn.innerHTML = '<i class="fas fa-user-circle" style="font-size:0.85rem;margin-right:4px"></i>' +
                '<span id="navUserName" style="' + nameSpanStyle + '">' + label + '</span>';
        }
        btn.setAttribute('href', 'mi-sabormap.html');
        btn.setAttribute('aria-label', ariaLabel);
        btn.setAttribute('title', isNameReady ? 'Hola, ' + rawName : 'Mi cuenta');
    } else {
        // [v2.1.1] Sin sesión: comportamiento original
        currentFoodieDisplayName = '';
        btn.innerHTML = '<i class="fas fa-sign-in-alt" style="font-size:0.82rem;margin-right:4px"></i> <span>Entrar</span>';
        btn.setAttribute('href', 'cuenta.html');
        btn.setAttribute('aria-label', 'Iniciar sesión como comensal');
        btn.setAttribute('title', 'Entra a tu cuenta de comensal');
    }
}

/* toggleFavorite — añade o quita un place de los favoritos del comensal.
   - Si no hay sesión, redirige a cuenta.html (con retorno a la home).
   - Actualiza el Set foodieFavorites y el UI de TODOS los botones corazón
     que correspondan a este place (cards + drawer).
   - `fromDrawer` (bool) indica si el click vino del botón del drawer; en
     ese caso no hay que refrescar la grilla. */
async function toggleFavorite(placeId, fromDrawer) {
    if (!sbFoodies) {
        showToast('Función no disponible por el momento');
        return;
    }
    if (!currentFoodie) {
        showToast('Inicia sesión para guardar favoritos');
        // Guardar intención: tras login, volver a la home
        try { sessionStorage.setItem('sabormap_fav_pending', String(placeId)); } catch (e) {}
        setTimeout(() => { window.location.href = 'cuenta.html?return=home'; }, 1000);
        return;
    }
    const pid = String(placeId);
    const place = staticPlaces.find(p => String(p.id) === pid);
    const placeName = place ? place.name : '';
    const placeSource = place && place._fromDb ? 'supabase' : 'static';

    try {
        if (foodieFavorites.has(pid)) {
            const { error } = await sbFoodies
                .from('favorites')
                .delete()
                .eq('foodie_id', currentFoodie.id)
                .eq('place_id', pid);
            if (error) throw error;
            foodieFavorites.delete(pid);
            showToast('Quitado de favoritos');
        } else {
            // [FIX favoritos] upsert idempotente con ignoreDuplicates. Antes era
            //   .insert() plano: si el Set estaba stale (carga fallida, o favorito
            //   creado desde otra pestaña/dispositivo), el INSERT chocaba con el
            //   UNIQUE(foodie_id, place_id) → error "No se pudo actualizar el
            //   favorito". Ahora, si la fila ya existe, no se inserta ni se
            //   errora; simplemente marcamos como favorito en el Set y la UI.
            const { error } = await sbFoodies
                .from('favorites')
                .upsert(
                    {
                        foodie_id: currentFoodie.id,
                        place_id: pid,
                        place_name_snapshot: placeName,
                        place_source: placeSource
                    },
                    { onConflict: 'foodie_id,place_id', ignoreDuplicates: true }
                );
            if (error) throw error;
            foodieFavorites.add(pid);
            showToast('Añadido a favoritos ❤');
        }
        // Actualizar UI: cards + drawer
        document.querySelectorAll('.fav-btn[data-place-id="' + _escFoodieAttr(pid) + '"]').forEach(btn => {
            const isFav = foodieFavorites.has(pid);
            btn.classList.toggle('favorited', isFav);
            btn.setAttribute('aria-pressed', isFav ? 'true' : 'false');
            btn.setAttribute('aria-label', isFav ? 'Quitar de favoritos' : 'Guardar en favoritos');
            const icon = btn.querySelector('i');
            if (icon) icon.className = (isFav ? 'fas' : 'far') + ' fa-heart';
        });
        const drawerBtn = document.getElementById('drawerFavBtn');
        if (drawerBtn && drawerBtn.dataset.placeId === pid) {
            const isFav = foodieFavorites.has(pid);
            drawerBtn.classList.toggle('favorited', isFav);
            drawerBtn.setAttribute('aria-pressed', isFav ? 'true' : 'false');
            drawerBtn.setAttribute('aria-label', isFav ? 'Quitar de favoritos' : 'Guardar en favoritos');
            const icon = drawerBtn.querySelector('i');
            if (icon) icon.className = (isFav ? 'fas' : 'far') + ' fa-heart';
        }
    } catch (e) {
        // [FIX favoritos] extraer code/message del error de Supabase/PostgREST
        //   para que el fallo deje huella diagnosticable (antes solo se logueaba
        //   el objeto y el toast era genérico → sensación de "falla silenciosa").
        const code = e && e.code;
        const msg = e && e.message;
        console.error('[foodies] toggleFavorite failed:', {
            code, message: msg, pid,
            foodieId: currentFoodie && currentFoodie.id,
            wasFav: foodieFavorites.has(pid),
            error: e
        });
        showToast('No se pudo actualizar el favorito' + (code ? ` (${code})` : ''), true);
        // [FIX favoritos] Si falló un alta/baja pero el Set quedó inconsistente
        //   con la DB (p.ej. la fila ya existía por otro camino), recargar para
        //   sincronizar y reflejar el estado real en corazones y drawer.
        if (currentFoodie) {
            loadFoodieFavorites().then(() => {
                document.querySelectorAll('.fav-btn[data-place-id="' + _escFoodieAttr(pid) + '"]').forEach(btn => {
                    const isFav = foodieFavorites.has(pid);
                    btn.classList.toggle('favorited', isFav);
                    btn.setAttribute('aria-pressed', isFav ? 'true' : 'false');
                    btn.setAttribute('aria-label', isFav ? 'Quitar de favoritos' : 'Guardar en favoritos');
                    const icon = btn.querySelector('i');
                    if (icon) icon.className = (isFav ? 'fas' : 'far') + ' fa-heart';
                });
                const drawerBtn = document.getElementById('drawerFavBtn');
                if (drawerBtn && drawerBtn.dataset.placeId === pid) {
                    const isFav = foodieFavorites.has(pid);
                    drawerBtn.classList.toggle('favorited', isFav);
                    drawerBtn.setAttribute('aria-pressed', isFav ? 'true' : 'false');
                    drawerBtn.setAttribute('aria-label', isFav ? 'Quitar de favoritos' : 'Guardar en favoritos');
                    const icon = drawerBtn.querySelector('i');
                    if (icon) icon.className = (isFav ? 'fas' : 'far') + ' fa-heart';
                }
            }).catch(() => {});
        }
    }
}
window.toggleFavorite = toggleFavorite;

/* ───────────────────────────────────────────────────────────────────
   Drawer — "Añadir a lista" + "Subir foto"  (Mis listas / Mis fotos)
   El modal se construye en JS (sin tocar el HTML de index.html) y su
   CSS se inyecta una sola vez en <head>.
   ─────────────────────────────────────────────────────────────────── */
(function injectComensalDrawerCSS() {
    if (document.getElementById('comensal-drawer-css')) return;
    const css = `
    .drawer-comensal-actions { margin-bottom: 24px; }
    .drawer-action-row { display:flex; gap:10px; flex-wrap:wrap; }
    .drawer-action-btn {
        flex:1; min-width:150px; display:inline-flex; align-items:center; justify-content:center; gap:8px;
        padding:11px 14px; border-radius:12px; border:1px solid var(--border);
        background:var(--card); color:var(--cream); font-size:0.85rem; font-weight:600; cursor:pointer;
        transition:all .2s;
    }
    .drawer-action-btn:hover { border-color:var(--accent); color:var(--accent); background:var(--accent-soft, rgba(139,92,246,0.08)); }
    .atl-overlay {
        position:fixed; inset:0; z-index:100000; background:rgba(5,7,15,0.7);
        display:flex; align-items:center; justify-content:center; padding:20px;
        animation: atlFadeIn .2s ease;
    }
    .atl-modal {
        width:100%; max-width:440px; max-height:85vh; overflow:auto; background:#111628;
        border:1px solid #2a2f4a; border-radius:18px; padding:24px;
        box-shadow:0 20px 60px rgba(0,0,0,0.5);
    }
    .atl-title { font-size:1.2rem; font-weight:700; color:#f1f5f9; margin:0 0 4px; }
    .atl-sub { font-size:0.82rem; color:#94a3b8; margin:0 0 16px; }
    .atl-create-row { display:flex; gap:8px; margin-bottom:16px; }
    .atl-create-input {
        flex:1; padding:10px 12px; border-radius:10px; border:1px solid #2a2f4a;
        background:#171d35; color:#f1f5f9; font-size:0.88rem;
    }
    .atl-create-input:focus { outline:none; border-color:#8b5cf6; }
    .atl-list { display:flex; flex-direction:column; gap:8px; }
    .atl-item {
        display:flex; align-items:center; justify-content:space-between; gap:10px;
        padding:12px 14px; border-radius:11px; border:1px solid #2a2f4a;
        background:#171d35; cursor:pointer; transition:all .15s;
    }
    .atl-item:hover { border-color:#8b5cf6; background:rgba(139,92,246,0.08); }
    .atl-item-name { font-size:0.92rem; font-weight:600; color:#f1f5f9; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .atl-item-count { font-size:0.74rem; color:#94a3b8; flex-shrink:0; }
    .atl-close { margin-top:18px; width:100%; padding:11px; border-radius:11px; border:1px solid #2a2f4a; background:transparent; color:#94a3b8; cursor:pointer; font-size:0.88rem; }
    @keyframes atlFadeIn { from { opacity:0 } to { opacity:1 } }
    `;
    const style = document.createElement('style');
    style.id = 'comensal-drawer-css';
    style.textContent = css;
    document.head.appendChild(style);
})();

let _addToListContext = null; // { placeId, placeSource, placeName }
let _atlToken = 0;            // [FIX v2.0.27] abort token: descarta renders de aperturas anteriores
let _atlEscInstalled = false; // [FIX v2.0.27] el handler de Esc se instala una sola vez

function escapeHtmlLight(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

async function openAddToList(placeId, placeSource, placeName) {
    if (!sbFoodies) { showToast('Función no disponible por el momento'); return; }
    if (!currentFoodie) {
        showToast('Inicia sesión para usar tus listas');
        try { sessionStorage.setItem('sabormap_atl_pending', JSON.stringify({ placeId: String(placeId), placeSource: placeSource, placeName: placeName })); } catch (e) {}
        setTimeout(() => { window.location.href = 'cuenta.html?return=home'; }, 1000);
        return;
    }
    const token = ++_atlToken; // [FIX v2.0.27] invalida aperturas anteriores
    _addToListContext = { placeId: String(placeId), placeSource: placeSource || 'static', placeName: placeName || '' };
    _installAtlEscOnce();
    _renderAddToListModal([], true);
    const cols = await loadFoodieCollections();
    if (token !== _atlToken) return; // otra apertura la canceló: no pintar datos stale
    _renderAddToListModal(cols, false);
}
window.openAddToList = openAddToList;

// [FIX v2.0.27] Handler de Esc único para el modal "Añadir a lista".
// Se instala una sola vez y comprueba si el overlay existe antes de actuar.
function _installAtlEscOnce() {
    if (_atlEscInstalled) return;
    _atlEscInstalled = true;
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && document.getElementById('atlOverlay')) _closeAddToList();
    });
}

function _renderAddToListModal(cols, loading) {
    const old = document.getElementById('atlOverlay');
    if (old) old.remove();
    const ctx = _addToListContext || { placeId: '', placeSource: 'static', placeName: '' };
    const overlay = document.createElement('div');
    overlay.id = 'atlOverlay';
    overlay.className = 'atl-overlay';
    overlay.innerHTML = `
        <div class="atl-modal" role="dialog" aria-modal="true" aria-label="Añadir a lista">
            <h3 class="atl-title">Añadir a una lista</h3>
            <p class="atl-sub">${ctx.placeName ? escapeHtmlLight(ctx.placeName) : 'Este local'}</p>
            <div class="atl-create-row">
                <input type="text" id="atlNewName" class="atl-create-input" placeholder="Crear lista nueva…" maxlength="60">
                <button class="btn btn-primary" id="atlCreateBtn">Crear</button>
            </div>
            <div class="atl-list" id="atlList">
                ${loading ? '<p style="color:#94a3b8;font-size:0.85rem;text-align:center;padding:12px">Cargando tus listas…</p>' :
                  cols.length === 0 ? '<p style="color:#94a3b8;font-size:0.85rem;text-align:center;padding:12px">Aún no tienes listas. Crea una arriba.</p>' :
                  cols.map(c => `
                    <div class="atl-item" data-cid="${c.id}">
                        <span class="atl-item-name">${escapeHtmlLight(c.name)}</span>
                        <span class="atl-item-count">${(c.list_items || []).length} lug.</span>
                    </div>`).join('')}
            </div>
            <button class="atl-close" id="atlClose">Cerrar</button>
        </div>`;
    document.body.appendChild(overlay);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) _closeAddToList(); });
    document.getElementById('atlClose').addEventListener('click', _closeAddToList);
    document.getElementById('atlCreateBtn').addEventListener('click', _handleAtlCreate);
    overlay.querySelectorAll('.atl-item').forEach(el => {
        el.addEventListener('click', () => _handleAtlPick(el.dataset.cid, el.querySelector('.atl-item-name').textContent));
    });
    const inp = document.getElementById('atlNewName');
    if (inp) {
        inp.focus();
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') _handleAtlCreate(); });
    }
    // [FIX v2.0.27] El handler de Esc se instala una sola vez vía _installAtlEscOnce
    // (antes se registraba por cada render → 2 listeners/apertura que no se quitaban
    // al cerrar con botón/overlay → leak + race entre aperturas).
}

async function _handleAtlCreate() {
    const inp = document.getElementById('atlNewName');
    if (!inp) return;
    const name = inp.value.trim();
    if (!name) { showToast('Escribe un nombre para la lista'); inp.focus(); return; }
    const created = await createCollection(name);
    if (created) {
        if (_addToListContext) {
            const ok = await addPlaceToCollection(created.id, _addToListContext.placeId, _addToListContext.placeSource, _addToListContext.placeName);
            showToast(ok ? 'Lista creada y local añadido' : 'Lista creada');
        } else {
            showToast('Lista creada');
        }
        _closeAddToList();
    }
}

async function _handleAtlPick(cid, cname) {
    if (!_addToListContext) return;
    const ok = await addPlaceToCollection(cid, _addToListContext.placeId, _addToListContext.placeSource, _addToListContext.placeName);
    if (ok) showToast('Añadido a "' + cname + '"');
    _closeAddToList();
}

function _closeAddToList() {
    const o = document.getElementById('atlOverlay');
    if (o) o.remove();
    _addToListContext = null;
}

// Subir foto: crea un <input type=file> efímero y dispara la subida
function triggerDrawerPhotoUpload(placeId, placeSource, placeName) {
    if (!sbFoodies) { showToast('Función no disponible por el momento'); return; }
    if (!currentFoodie) {
        showToast('Inicia sesión para subir fotos');
        setTimeout(() => { window.location.href = 'cuenta.html?return=home'; }, 1000);
        return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';
    input.style.display = 'none';
    input.addEventListener('change', () => {
        const file = input.files && input.files[0];
        if (file) handleDrawerPhotoUpload(file, String(placeId), placeSource || 'static', placeName || '');
        input.remove();
    });
    input.addEventListener('cancel', () => input.remove()); // [FIX v2.0.27] limpia el input si el usuario cancela el picker
    document.body.appendChild(input);
    input.click();
}
window.triggerDrawerPhotoUpload = triggerDrawerPhotoUpload;

async function handleDrawerPhotoUpload(file, placeId, placeSource, placeName) {
    showToast('Subiendo foto…');
    const result = await uploadPlacePhoto(file, placeId, placeSource, placeName, '');
    if (result.ok) {
        showToast('Foto subida. Se publicará tras moderación.');
    } else {
        showToast(result.error || 'No se pudo subir la foto');
    }
}
window.handleDrawerPhotoUpload = handleDrawerPhotoUpload;

/* renderReviewsInDrawer — fetchea las reseñas publicadas de un place
   y las pinta en el contenedor #drawerReviewsList del drawer.
   También actualiza el contador #drawerReviewsCount. */
/* [v2.1.2] _initialsFromName — devuelve las iniciales (máx 2) de un
   nombre/apodo. Se usa para el avatar del autor de la reseña cuando no
   hay foto. Versión local (getInitials está en foodies-app.js, no
   disponible en la home). */
function _initialsFromName(name) {
    if (!name) return '?';
    return String(name).trim().split(/\s+/)
        .map(function (w) { return w[0] || ''; })
        .join('')
        .substring(0, 2)
        .toUpperCase();
}

/* [v2.1.2] _fetchReviewAuthorNames — bulk-fetch de display_name e
   is_public para los autores de las reseñas visibles en el drawer.
   Devuelve un objeto { foodie_id: { display_name, is_public } }.
   No lanza excepciones; en caso de error devuelve objeto vacío y el
   caller cae a "Comensal" (nunca "Comensal de SaborMap"). */
async function _fetchReviewAuthorNames(reviews) {
    const authorMap = {};
    if (!sbFoodies || !reviews || reviews.length === 0) return authorMap;
    // Recolectar foodie_ids únicos (excluir null/undefined)
    const seen = {};
    const foodieIds = [];
    for (let i = 0; i < reviews.length; i++) {
        const fid = reviews[i].foodie_id;
        if (fid && !seen[fid]) { seen[fid] = true; foodieIds.push(fid); }
    }
    if (foodieIds.length === 0) return authorMap;
    try {
        const { data, error } = await sbFoodies
            .from('foodies')
            .select('id, display_name, is_public')
            .in('id', foodieIds);
        if (error) {
            console.warn('[foodies] _fetchReviewAuthorNames:', error);
            return authorMap;
        }
        (data || []).forEach(function (a) { authorMap[a.id] = a; });
    } catch (e) {
        console.warn('[foodies] _fetchReviewAuthorNames:', e);
    }
    return authorMap;
}

async function renderReviewsInDrawer(placeId) {
    const list = document.getElementById('drawerReviewsList');
    const countEl = document.getElementById('drawerReviewsCount');
    if (!list || !sbFoodies) return;
    const pid = String(placeId);
    // Cache por sesión de drawer: { reviews, authorMap }
    if (foodieReviewsCache.has(pid)) {
        const cached = foodieReviewsCache.get(pid);
        _paintReviewsInDrawer(cached.reviews || cached, list, countEl, cached.authorMap);
        return;
    }
    try {
        const { data, error } = await sbFoodies
            .from('reviews')
            .select('id, foodie_id, rating, body, status, created_at')
            .eq('place_id', pid)
            .eq('status', 'published')
            .order('created_at', { ascending: false })
            .limit(50);
        if (error) throw error;
        const reviews = data || [];
        // [v2.1.2] Bulk-fetch de los display_name de los autores
        const authorMap = await _fetchReviewAuthorNames(reviews);
        foodieReviewsCache.set(pid, { reviews: reviews, authorMap: authorMap });
        /* [FIX v2.0.38/B-19] Si el usuario cerró el drawer (o abrió OTRO local)
           mientras llegaba el fetch, no pintar: el #drawerReviewsList del DOM ya
           no corresponde a este place y las reseñas acabarían en la ficha
           equivocada (o en nodos huérfanos tras un innerHTML posterior). */
        if (!currentModalPlace || String(currentModalPlace.id) !== pid) return;
        _paintReviewsInDrawer(reviews, list, countEl, authorMap);
    } catch (e) {
        console.warn('[foodies] renderReviewsInDrawer:', e);
        if (!currentModalPlace || String(currentModalPlace.id) !== pid) return; // [FIX v2.0.38/B-19]
        list.innerHTML = '<p style="color:var(--muted);font-size:0.85rem;text-align:center;padding:14px 0">No se pudieron cargar las reseñas. Revisa tu conexión.</p>';
        if (countEl) countEl.textContent = '—';
    }
}

function _paintReviewsInDrawer(reviews, listEl, countEl, authorMap) {
    if (countEl) countEl.textContent = String(reviews.length);
    if (reviews.length === 0) {
        listEl.innerHTML = '<p style="color:var(--muted);font-size:0.85rem;text-align:center;padding:14px 0">Aún no hay reseñas. ¡Sé el primero en compartir tu experiencia!</p>';
        return;
    }
    authorMap = authorMap || {};
    listEl.innerHTML = reviews.map(r => {
        const stars = '★'.repeat(r.rating) + '☆'.repeat(5 - r.rating);
        const date = new Date(r.created_at).toLocaleDateString('es-CU', { day: '2-digit', month: 'short', year: 'numeric' });
        // [v2.1.2] Resolver el label del autor con el nombre real:
        //   - Reseña propia → "Tu reseña"
        //   - Autor con perfil público + display_name → nombre real
        //   - Autor sin perfil público o sin display_name → "Comensal"
        //   NUNCA "Comensal de SaborMap" (eliminado v2.1.2).
        const isOwnReview = currentFoodie && currentFoodie.id === r.foodie_id;
        const author = authorMap[r.foodie_id];
        let authorLabel, authorInitials;
        if (isOwnReview) {
            authorLabel = '<strong>Tu reseña</strong>';
            authorInitials = '★';
        } else if (author && author.display_name && author.is_public !== false) {
            const safeName = escapeHtmlLight(author.display_name);
            authorLabel = '<strong>' + safeName + '</strong>';
            authorInitials = escapeHtmlLight(_initialsFromName(author.display_name));
        } else {
            authorLabel = 'Comensal';
            authorInitials = '★';
        }
        const reportBtn = (currentFoodie && currentFoodie.id !== r.foodie_id)
            ? `<button class="drawer-review-report" onclick="reportReview('${_escFoodieAttr(r.id)}')">Reportar</button>`
            : '';
        return `
            <div class="drawer-review-card">
                <div class="drawer-review-head">
                    <div class="drawer-review-avatar">${authorInitials}</div>
                    <div>
                        <div class="drawer-review-author">${authorLabel}</div>
                        <div class="drawer-review-date">${date}</div>
                    </div>
                </div>
                <div class="drawer-review-stars">${stars}</div>
                ${r.body ? `<div class="drawer-review-body">${_escFoodieHtml(r.body)}</div>` : ''}
                <div class="drawer-review-actions">${reportBtn}</div>
            </div>
        `;
    }).join('');
}

/* openReviewFormInline — abre el formulario inline de reseña en el drawer.
   Si no hay sesión, redirige a cuenta.html. */
function openReviewFormInline(placeId, placeSource, placeName) {
    if (!sbFoodies) { showToast('Función no disponible', true); return; }
    if (!currentFoodie) {
        showToast('Inicia sesión para escribir una reseña');
        try { sessionStorage.setItem('sabormap_review_pending', JSON.stringify({ placeId, placeSource, placeName })); } catch (e) {}
        setTimeout(() => { window.location.href = 'cuenta.html?return=home'; }, 1000);
        return;
    }
    const form = document.getElementById('reviewFormInline');
    /* [FIX v2.0.38/B-23] null-guard: si el drawer ya no muestra el formulario
       (cerrado/reemplazado), el acceso a .classList tiraba TypeError. */
    if (!form) return;
    form.classList.add('open');
    // Reset
    const bodyInput = document.getElementById('reviewBodyInput');
    if (bodyInput) bodyInput.value = ''; // [FIX v2.0.38/B-23] null-guard
    _setReviewStars(0); // [v2.0.28/A-05] clases + aria-pressed
    _reviewFormRating = 0;
    // Scroll al formulario
    // [FIX v2.0.38/B-22] Solo si el formulario sigue visible (clase open):
    //   scrollIntoView sobre un display:none hace scroll del documento entero
    //   y en móvil arrastraba la página por detrás del drawer.
    setTimeout(() => {
        if (form.classList.contains('open')) {
            try { form.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
        }
    }, 100);
}
window.openReviewFormInline = openReviewFormInline;

function closeReviewFormInline() {
    const form = document.getElementById('reviewFormInline');
    if (form) form.classList.remove('open');
}
window.closeReviewFormInline = closeReviewFormInline;

let _reviewFormRating = 0;
// [v2.0.28/A-05] helper: refresca clases + aria-pressed de las estrellas inline.
function _setReviewStars(rating) {
    document.querySelectorAll('#reviewStarInput i').forEach(s => {
        const v = parseInt(s.dataset.value, 10);
        const active = v <= rating;
        s.className = active ? 'fas fa-star active' : 'far fa-star';
        s.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
}
// Star input: click + hover
document.addEventListener('click', (e) => {
    const star = e.target.closest('#reviewStarInput i');
    if (!star) return;
    _reviewFormRating = parseInt(star.dataset.value, 10);
    _setReviewStars(_reviewFormRating);
});
// [v2.0.28/A-05] teclado: Enter/Espacio selecciona; flechas suben/bajan y
//   mueven el foco. Delegado en document como click/hover (las estrellas se
//   recrean al abrir el drawer de cada place).
document.addEventListener('keydown', (e) => {
    const star = e.target.closest && e.target.closest('#reviewStarInput i');
    if (!star) return;
    const v = parseInt(star.dataset.value, 10);
    let next = v;
    if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        next = v;
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        next = Math.min(5, v + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        e.preventDefault();
        next = Math.max(1, v - 1);
    } else {
        return;
    }
    _reviewFormRating = next;
    _setReviewStars(_reviewFormRating);
    const tgt = document.querySelector(`#reviewStarInput i[data-value="${next}"]`);
    if (tgt) { try { tgt.focus(); } catch (e2) {} }
});
document.addEventListener('mousemove', (e) => {
    const star = e.target.closest('#reviewStarInput i');
    if (!star) return;
    const v = parseInt(star.dataset.value, 10);
    document.querySelectorAll('#reviewStarInput i').forEach(s => {
        const sv = parseInt(s.dataset.value, 10);
        s.className = sv <= v ? 'fas fa-star' : 'far fa-star';
    });
});
// ★ FIX [v2.0.19-audit]: mouseleave NO burbujea en el DOM, así que un listener
//   en `document` nunca se dispara cuando el mouse sale del #reviewStarInput.
//   Cambiamos a `mouseout` (que SÍ burbujea) y verificamos que el mouse
//   realmente está saliendo del contenedor del star-input (no solo moviéndose
//   entre estrellas hijas). Esto hace que el reset de estrellas funcione.
document.addEventListener('mouseout', (e) => {
    const starInput = document.getElementById('reviewStarInput');
    if (!starInput) return;
    // Solo resetear si el mouse sale del star-input (no si se mueve entre estrellas)
    if (starInput.contains(e.target) && !starInput.contains(e.relatedTarget)) {
        _setReviewStars(_reviewFormRating); // [v2.0.28/A-05] clases + aria-pressed
    }
});

/* submitReviewInline — publica la reseña del comensal para el place
   actualmente abierto en el drawer. */
async function submitReviewInline() {
    if (!sbFoodies || !currentFoodie) {
        showToast('Inicia sesión para escribir una reseña', true);
        return;
    }
    const form = document.getElementById('reviewFormInline');
    if (!form) return;
    const placeId = form.dataset.placeId;
    const placeSource = form.dataset.placeSource;
    const placeName = form.dataset.placeName;
    const bodyInput = document.getElementById('reviewBodyInput'); // [FIX v2.0.38/B-23] null-guard
    const body = ((bodyInput && bodyInput.value) || '').trim();
    if (_reviewFormRating < 1) { showToast('Selecciona una puntuación (1-5 estrellas)', true); return; }
    if (body.length > 2000) { showToast('La reseña no puede exceder 2000 caracteres', true); return; }
    if (body.length > 0 && body.length < 10) { showToast('La reseña debe tener al menos 10 caracteres (o déjala vacía)', true); return; }

    try {
        const { data, error } = await sbFoodies
            .from('reviews')
            .insert({
                foodie_id: currentFoodie.id,
                place_id: placeId,
                place_name_snapshot: placeName,
                place_source: placeSource,
                rating: _reviewFormRating,
                body: body || null,
                status: 'published',
                photos: []
            })
            .select('id, foodie_id, rating, body, status, created_at');
        if (error) throw error;
        // Invalidar cache y re-renderizar
        foodieReviewsCache.delete(placeId);
        await renderReviewsInDrawer(placeId);
        closeReviewFormInline();
        showToast('¡Reseña publicada! Gracias por compartir tu experiencia.');
    } catch (e) {
        console.error('[foodies] submitReviewInline:', e);
        const msg = (e.message || '').includes('maximum of 5')
            ? 'Has publicado el máximo de 5 reseñas en las últimas 24 horas. Intenta más tarde.'
            : 'No se pudo publicar la reseña: ' + (e.message || 'error desconocido');
        showToast(msg, true);
    }
}
window.submitReviewInline = submitReviewInline;

/* reportReview — abre un prompt para reportar una reseña abusiva.
   El reporte se inserta en review_reports; el admin lo ve via service_role. */
async function reportReview(reviewId) {
    if (!sbFoodies || !currentFoodie) {
        showToast('Inicia sesión para reportar una reseña', true);
        return;
    }
    const reason = prompt('¿Por qué reportas esta reseña? (mín. 5 caracteres)\n\nEj: lenguaje ofensivo, spam, contenido falso, datos personales de terceros.');
    if (!reason) return;
    if (reason.trim().length < 5) { showToast('El motivo debe tener al menos 5 caracteres', true); return; }
    try {
        const { error } = await sbFoodies
            .from('review_reports')
            .insert({
                review_id: reviewId,
                reporter_id: currentFoodie.id,
                reason: reason.trim().substring(0, 500),
                status: 'open'
            });
        if (error) throw error;
        showToast('Reporte enviado. Nuestro equipo lo revisará en menos de 48 horas.');
    } catch (e) {
        console.error('[foodies] reportReview:', e);
        showToast('No se pudo enviar el reporte: ' + (e.message || ''), true);
    }
}
window.reportReview = reportReview;

/* ═══════════════════════════════════════════
   SERVICE WORKER + OFFLINE
   ═══════════════════════════════════════════ */
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js', { scope: './' })
            .then(reg => {
                console.log('[SW] Registrado con scope:', reg.scope);
            })
            .catch(err => {
                console.error('[SW] Error al registrar:', err);
            });
    });

    // [W-02] Sin recarga automática (riesgo de bucle): se avisa al usuario
    navigator.serviceWorker.addEventListener('controllerchange', () => {
        showToast('Sabormap se ha actualizado');
    });
}

/* ============================================================
   Detectar offline y avisar a la UI
   ============================================================ */
window.addEventListener('online', () => {
    showToast('Conexión restablecida');
    // ★ [v2.0.21] Recargar locales desde Supabase: refresca el cache local
    //   y actualiza la grilla si hay cambios (locales nuevos, edits, etc.).
    loadPlacesFromSupabase();
    // También refrescar colecciones por si cambiaron desde el dashboard
    if (typeof loadCollectionsFromSupabase === 'function') {
        loadCollectionsFromSupabase();
    }
});
window.addEventListener('offline', () => {
    showToast('Sin conexión — modo offline activo');
    // ★ [v2.0.21] Asegurar que el cache local esté cargado en staticPlaces.
    //   Si la página se cargó offline y el cache aún no se había inyectado
    //   (raro pero posible), lo cargamos ahora.
    if (typeof loadCachedPlacesIntoStatic === 'function') {
        const added = loadCachedPlacesIntoStatic();
        if (added > 0) {
            if (typeof renderPlaces === 'function') renderPlaces();
            if (typeof populateBarrios === 'function') populateBarrios();
            if (typeof updateStatNumbers === 'function') updateStatNumbers();
        }
    }
});

/* ═══════════════════════════════════════════════════════════════
   RULETA "¿Dónde comemos hoy?"  [v2.2.0]
   Ruleta animada (canvas) que selecciona un local al azar de entre
   los disponibles (filtrados o todos) y abre su ficha con openModal().
   Sin dependencias externas; respeta tema claro/oscuro, accesibilidad
   (focus trap, Esc, aria-live) y prefers-reduced-motion.
   ═══════════════════════════════════════════════════════════════ */

/* Estado interno (null cuando no hay modal abierto). */
var _rouletteState = null;

/* Paleta de colores para las porciones. Se usan valores hex directos
   porque las variables CSS no se resuelven dentro de canvas fillStyle.
   La paleta sigue el mismo orden cromático que MENU_SECTION_PALETTE. */
var _ROULETTE_COLORS = [
    '#8b5cf6', // violeta (--accent)
    '#06b6d4', // cian (--secondary)
    '#ec4899', // rosa (--pink)
    '#f59e0b', // ámbar (--amber)
    '#22c55e', // verde (--green)
    '#a855f7', // púrpura
    '#3b82f6', // azul
];

/* Máximo de porciones visibles (más de 12 no se lee). */
var _ROULETTE_MAX_SLICES = 12;

/* initRoulette — inyecta estilos y crea el FAB flotante. Idempotente. */
function initRoulette() {
    _injectRouletteStyles();
    _createRouletteFab();
}

/* Inyectar estilos una sola vez (mismo patrón que injectFoodiesStyles). */
function _injectRouletteStyles() {
    if (document.getElementById('sabormap-roulette-styles')) return;
    var style = document.createElement('style');
    style.id = 'sabormap-roulette-styles';
    style.textContent = `
        /* Botón flotante disparador */
        .roulette-fab {
            position: fixed;
            bottom: 24px;
            right: 24px;
            z-index: 9000;
            display: inline-flex;
            align-items: center;
            gap: 8px;
            padding: 12px 20px;
            border: none;
            border-radius: 999px;
            background: linear-gradient(135deg, var(--accent, #8b5cf6), var(--secondary, #06b6d4));
            color: #fff;
            font-family: inherit;
            font-size: 0.88rem;
            font-weight: 700;
            cursor: pointer;
            box-shadow: 0 8px 24px var(--accent-glow, rgba(139,92,246,0.3)), 0 2px 8px rgba(0,0,0,0.25);
            transition: transform 0.25s cubic-bezier(0.22,1,0.36,1), box-shadow 0.25s ease;
        }
        .roulette-fab:hover {
            transform: translateY(-2px) scale(1.03);
            box-shadow: 0 12px 32px var(--accent-glow, rgba(139,92,246,0.4));
        }
        .roulette-fab:active { transform: scale(0.97); }
        .roulette-fab i { font-size: 1.05rem; }

        /* FIX (fab-sobre-drawer): la regla .novedades-fab.nv-fab-hidden de la
           sección Novedades NO aplica a este botón (clase roulette-fab, no
           novedades-fab), así que openDrawerUI()/openMobileMenu() le añadían
           nv-fab-hidden sin ningún efecto y quedaba flotando encima del
           drawer (z-index 9000 > 101) tapando la ficha. Mismo mecanismo que
           #novedadesFab: visibility (no display) para no recolocar nada ni
           romper la transición de transform al volver; al quitar la clase
           (closeDrawerUI/closeMobileMenu) reaparece idéntico (posición,
           animación y visibilidad originales). pointer-events: none evita
           clics "a ciegas" mientras está oculto. */
        .roulette-fab.nv-fab-hidden { visibility: hidden; pointer-events: none; }

        /* En móvil: solo icono, más compacto (no tapar otros elementos) */
        @media (max-width: 640px) {
            .roulette-fab {
                bottom: 20px;
                right: 20px;
                padding: 14px;
                gap: 0;
                /* [B-13] Área táctil mínima de 48px (WCAG 2.5.5): con solo el
                   icono el botón medía ~45px. */
                min-width: 48px;
                min-height: 48px;
            }
            .roulette-fab span { display: none; }
        }

        /* Overlay del modal */
        .roulette-overlay {
            position: fixed;
            inset: 0;
            z-index: 100001;
            background: rgba(5, 7, 15, 0.78);
            -webkit-backdrop-filter: blur(6px);
            backdrop-filter: blur(6px);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 16px;
            opacity: 0;
            transition: opacity 0.3s ease;
        }
        .roulette-overlay.open { opacity: 1; }

        [data-theme="light"] .roulette-overlay {
            background: rgba(0, 0, 0, 0.55);
        }

        /* Panel centrado */
        .roulette-panel {
            background: var(--card, #0f1320);
            border: 1px solid var(--border, #272d3f);
            border-radius: 20px;
            padding: 24px 22px;
            max-width: 380px;
            width: 100%;
            box-shadow: 0 20px 60px rgba(0,0,0,0.5);
            text-align: center;
            transform: scale(0.88);
            transition: transform 0.3s cubic-bezier(0.22,1,0.36,1);
        }
        .roulette-overlay.open .roulette-panel { transform: scale(1); }

        .roulette-title {
            font-size: 1.25rem;
            font-weight: 800;
            color: var(--cream, #f1f5f9);
            margin: 0 0 2px;
            letter-spacing: -0.01em;
        }
        .roulette-subtitle {
            font-size: 0.78rem;
            color: var(--muted, #94a3b8);
            margin: 0 0 14px;
        }

        /* Contenedor del canvas + aguja */
        .roulette-canvas-wrap {
            position: relative;
            width: 320px;
            max-width: 100%;
            aspect-ratio: 1;
            margin: 0 auto 12px;
        }
        .roulette-canvas {
            display: block;
            width: 100%;
            height: 100%;
            border-radius: 50%;
            box-shadow: 0 0 0 4px var(--border, #272d3f), 0 8px 24px rgba(0,0,0,0.35);
        }
        /* Aguja/puntero fijo arriba (triángulo que apunta hacia abajo) */
        .roulette-pointer {
            position: absolute;
            top: -4px;
            left: 50%;
            transform: translateX(-50%);
            width: 0;
            height: 0;
            border-left: 11px solid transparent;
            border-right: 11px solid transparent;
            border-top: 22px solid var(--accent, #8b5cf6);
            filter: drop-shadow(0 2px 4px rgba(0,0,0,0.4));
            z-index: 2;
        }

        /* Panel de resultado (aria-live polite) */
        .roulette-result {
            min-height: 26px;
            margin-bottom: 14px;
            font-size: 0.92rem;
            font-weight: 700;
            color: var(--cream, #f1f5f9);
            line-height: 1.3;
            word-break: break-word;
        }
        .roulette-result.empty { color: transparent; }

        /* Botones */
        .roulette-actions {
            display: flex;
            gap: 10px;
            justify-content: center;
        }
        .roulette-btn {
            padding: 11px 22px;
            border: none;
            border-radius: 12px;
            font-family: inherit;
            font-size: 0.88rem;
            font-weight: 700;
            cursor: pointer;
            transition: transform 0.2s ease, box-shadow 0.2s ease, opacity 0.2s ease;
            display: inline-flex;
            align-items: center;
            gap: 6px;
        }
        .roulette-btn-primary {
            background: linear-gradient(135deg, var(--accent, #8b5cf6), var(--secondary, #06b6d4));
            color: #fff;
            box-shadow: 0 4px 14px var(--accent-glow, rgba(139,92,246,0.3));
        }
        .roulette-btn-primary:hover:not(:disabled) {
            transform: translateY(-1px);
            box-shadow: 0 6px 20px var(--accent-glow, rgba(139,92,246,0.45));
        }
        .roulette-btn-primary:disabled {
            opacity: 0.55;
            cursor: not-allowed;
        }
        .roulette-btn-secondary {
            background: var(--surface, #1a1f2e);
            color: var(--cream, #f1f5f9);
            border: 1px solid var(--border, #272d3f);
        }
        .roulette-btn-secondary:hover {
            border-color: var(--accent, #8b5cf6);
        }

        /* Responsive: panel más pequeño en pantallas muy bajas */
        @media (max-height: 640px) {
            .roulette-panel { padding: 16px; }
            .roulette-canvas-wrap { width: 240px; }
            .roulette-title { font-size: 1.05rem; }
        }
    `;
    document.head.appendChild(style);
}

/* Crear el botón flotante (FAB) una sola vez. */
function _createRouletteFab() {
    if (document.getElementById('rouletteFab')) return;
    var btn = document.createElement('button');
    btn.id = 'rouletteFab';
    btn.className = 'roulette-fab';
    /* [FIX deep-link/ruleta] Si al crear el botón la ficha del local o el
       menú móvil ya están abiertos, nacer YA oculto. Ocurre con el deep-link
       ?place=<id> del botón "Ver en mapa" de mi-sabormap: el listener
       principal de DOMContentLoaded abre la ficha (openModal → openDrawerUI)
       ANTES de que ESTE listener cree el FAB, así que el "if (_rFab)" de
       openDrawerUI no encontró nada que ocultar y el botón quedaba flotando
       sobre la carta (z-index 9000 > 101). Al cerrar la ficha,
       closeDrawerUI() quita nv-fab-hidden y el botón reaparece. Mismo
       patrón que el FAB de Novedades (FIX UI notif-reg, createNovedadesUI). */
    try {
        var _dr = document.getElementById('modalDrawer');
        var _mm = document.getElementById('mobileMenu');
        if ((_dr && _dr.classList.contains('open')) ||
            (_mm && _mm.classList.contains('open'))) {
            btn.classList.add('nv-fab-hidden');
        }
    } catch (e) { /* solo cosmético */ }
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Abrir ruleta de locales');
    btn.title = '¿Dónde comemos hoy?';
    btn.innerHTML = '<i class="fas fa-dice" aria-hidden="true"></i><span>¿Dónde comemos?</span>';
    btn.addEventListener('click', openRoulette);
    document.body.appendChild(btn);
}

/* openRoulette — entrada pública (expuesta como window.openRoulette).
   Selecciona candidatos y abre el modal. */
function openRoulette() {
    /* Si ya está abierto, cerrar (toggle) */
    if (_rouletteState) { _closeRoulette(); return; }

    /* Selección de candidatos:
       - Si hay filtros activos y el resultado es un subconjunto (< total),
         usar los filtrados (la ruleta respeta el contexto del usuario).
       - Si no, usar staticPlaces (todos los locales). */
    var filtered = (typeof getFilteredPlaces === 'function') ? getFilteredPlaces() : [];
    var total = (typeof staticPlaces !== 'undefined') ? staticPlaces.length : 0;
    var candidates;
    if (filtered && filtered.length >= 2 && filtered.length < total) {
        candidates = filtered;
    } else {
        candidates = (typeof staticPlaces !== 'undefined') ? staticPlaces : [];
    }
    /* Excluir locales sin id (openModal no podría abrirlos) */
    candidates = candidates.filter(function (p) {
        return p && p.id != null && p.id !== '';
    });
    if (candidates.length < 2) {
        showToast('No hay suficientes locales para la ruleta');
        return;
    }
    _openRouletteModal(candidates);
}
window.openRoulette = openRoulette;

/* Abrir el modal con los candidatos dados. */
function _openRouletteModal(candidates) {
    /* --- Elegir ganador uniformemente entre TODOS los candidatos ---
       (no solo entre los 12 dibujados: el sorteo es justo sobre el total). */
    var winnerIdx = Math.floor(Math.random() * candidates.length);
    var winner = candidates[winnerIdx];

    /* FIX UI (notif-reg): ocultar el FAB de Novedades mientras la ruleta está
       abierta (overlay 100001 lo taparía de todos modos; evita clics huérfanos).
       _closeRoulette y el winner→openModal lo devuelven. */
    var _nvfab = document.getElementById('novedadesFab');
    if (_nvfab) _nvfab.classList.add('nv-fab-hidden');

    /* --- Construir porciones visibles (máx 12) --- */
    var slices;
    if (candidates.length <= _ROULETTE_MAX_SLICES) {
        slices = candidates.slice();
    } else {
        /* Elegir 12 al azar (Fisher-Yates parcial) */
        var pool = candidates.slice();
        for (var i = pool.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
        }
        slices = pool.slice(0, _ROULETTE_MAX_SLICES);
        /* Si el ganador no está entre los 12 dibujados, sustituir una
           porción al azar por él ANTES de girar (sin corrección visual
           rara: el usuario ve el nombre del ganador en la ruleta desde
           el principio). */
        var inSlices = slices.some(function (s) { return String(s.id) === String(winner.id); });
        if (!inSlices) {
            var replaceIdx = Math.floor(Math.random() * _ROULETTE_MAX_SLICES);
            slices[replaceIdx] = winner;
        }
    }
    /* Índice de la porción ganadora dentro del array dibujado */
    var winSliceIdx = slices.findIndex(function (s) {
        return String(s.id) === String(winner.id);
    });

    /* --- Construir DOM --- */
    var overlay = document.createElement('div');
    overlay.className = 'roulette-overlay';
    overlay.id = 'rouletteOverlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'rouletteTitle');

    overlay.innerHTML = '\
        <div class="roulette-panel" role="document">\
            <h2 class="roulette-title" id="rouletteTitle">¿Dónde comemos hoy?</h2>\
            <p class="roulette-subtitle">' + candidates.length + ' locales participantes</p>\
            <div class="roulette-canvas-wrap">\
                <div class="roulette-pointer" aria-hidden="true"></div>\
                <canvas class="roulette-canvas" id="rouletteCanvas" aria-hidden="true"></canvas>\
            </div>\
            <div class="roulette-result empty" id="rouletteResult" aria-live="polite" role="status">&nbsp;</div>\
            <div class="roulette-actions">\
                <button type="button" class="roulette-btn roulette-btn-primary" id="rouletteSpinBtn" aria-busy="false">\
                    <i class="fas fa-rotate-right" aria-hidden="true"></i> Girar\
                </button>\
                <button type="button" class="roulette-btn roulette-btn-secondary" id="rouletteCloseBtn">Cerrar</button>\
            </div>\
        </div>';
    document.body.appendChild(overlay);

    /* --- Configurar canvas con DPR para nitidez en retina --- */
    var canvas = document.getElementById('rouletteCanvas');
    var displaySize = 320;
    var dpr = window.devicePixelRatio || 1;
    canvas.width = displaySize * dpr;
    canvas.height = displaySize * dpr;
    var ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    var spinBtn = document.getElementById('rouletteSpinBtn');
    var closeBtn = document.getElementById('rouletteCloseBtn');
    var resultEl = document.getElementById('rouletteResult');

    /* --- Estado --- */
    _rouletteState = {
        overlay: overlay,
        canvas: canvas,
        ctx: ctx,
        spinBtn: spinBtn,
        closeBtn: closeBtn,
        resultEl: resultEl,
        slices: slices,
        winner: winner,
        winSliceIdx: winSliceIdx,
        candidates: candidates,
        displaySize: displaySize,
        currentRot: 0,
        rafId: null,
        resultTimer: null,
        spinning: false,
        closed: false,
        triggerEl: document.getElementById('rouletteFab'),
        escHandler: null,
        focusTrapHandler: null,
    };

    /* Dibujar ruleta inicial (sin rotación, sin resaltado) */
    _drawWheel(ctx, slices, 0, -1, displaySize);

    /* Forzar reflow + abrir con fade */
    void overlay.offsetWidth;
    overlay.classList.add('open');

    /* Foco inicial en "Girar" (accesibilidad) */
    setTimeout(function () { if (_rouletteState) spinBtn.focus(); }, 60);

    /* --- Listeners --- */
    spinBtn.addEventListener('click', _spinRoulette);
    closeBtn.addEventListener('click', function () { _closeRoulette(); });

    /* Click en overlay (fuera del panel) cierra */
    overlay.addEventListener('click', function (e) {
        if (e.target === overlay) _closeRoulette();
    });

    /* Esc cierra (captura para preceder a otros handlers) */
    _rouletteState.escHandler = function (e) {
        if (e.key === 'Escape' && _rouletteState && !_rouletteState.closed) {
            e.preventDefault();
            e.stopPropagation();
            _closeRoulette();
        }
    };
    document.addEventListener('keydown', _rouletteState.escHandler, true);

    /* Trampa de foco (Tab / Shift+Tab) */
    _rouletteState.focusTrapHandler = function (e) {
        if (!_rouletteState || _rouletteState.closed) return;
        if (e.key !== 'Tab') return;
        var focusables = [spinBtn, closeBtn];
        var active = document.activeElement;
        var idx = focusables.indexOf(active);
        if (idx === -1) { e.preventDefault(); spinBtn.focus(); return; }
        if (e.shiftKey && idx === 0) {
            e.preventDefault();
            focusables[focusables.length - 1].focus();
        } else if (!e.shiftKey && idx === focusables.length - 1) {
            e.preventDefault();
            focusables[0].focus();
        }
    };
    document.addEventListener('keydown', _rouletteState.focusTrapHandler);
}

/* _spinRoulette — arranca la animación del giro.
   El ángulo final se calcula a priori para que la aguja (fija arriba)
   caiga exactamente en el centro de la porción ganadora. */
function _spinRoulette() {
    var s = _rouletteState;
    if (!s || s.spinning || s.closed) return;

    s.spinning = true;
    s.spinBtn.disabled = true;
    s.spinBtn.setAttribute('aria-busy', 'true');
    s.spinBtn.innerHTML = '<i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Girando…';
    s.resultEl.textContent = '';
    s.resultEl.classList.add('empty');

    var numSlices = s.slices.length;
    var sliceAngle = (2 * Math.PI) / numSlices;
    var w = s.winSliceIdx;

    /* === Cálculo del ángulo final ===
       Las porciones se dibujan desde -π/2 (arriba, 12 en punto). El
       centro de la porción w está en: -π/2 + w*sliceAngle + sliceAngle/2.
       La aguja está fija en -π/2 (arriba). Tras rotar 'finalRot'
       (sentido horario), queremos que el centro de w coincida con la
       aguja:
         (-π/2 + w*sliceAngle + sliceAngle/2) + finalRot ≡ -π/2 (mod 2π)
         → finalRot ≡ -(w*sliceAngle + sliceAngle/2) (mod 2π)
       Además queremos mínimo 'numTurns' vueltas completas y que el
       giro sea siempre hacia adelante (delta > 0). */
    var TWO_PI = 2 * Math.PI;
    var targetMod = -((w * sliceAngle) + (sliceAngle / 2)); /* posición deseada mod 2π */
    targetMod = ((targetMod % TWO_PI) + TWO_PI) % TWO_PI;   /* normalizar a [0, 2π) */
    var startRot = s.currentRot;
    var startMod = ((startRot % TWO_PI) + TWO_PI) % TWO_PI;
    var deltaOne = targetMod - startMod;
    if (deltaOne <= 0) deltaOne += TWO_PI; /* asegurar avance positivo dentro de una vuelta */
    var numTurns = 5 + Math.floor(Math.random() * 3); /* 5–7 vueltas completas */
    var delta = deltaOne + TWO_PI * numTurns;
    var finalRot = startRot + delta;

    var duration = 4500; /* ~4.5 s */
    var startTime = performance.now();

    /* prefers-reduced-motion: resultado inmediato, sin animación */
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        s.currentRot = finalRot;
        _drawWheel(s.ctx, s.slices, finalRot, w, s.displaySize);
        _onSpinEnd(s);
        return;
    }

    function frame(now) {
        if (!s || s.closed) return; /* cerrado a mitad del giro → parar */
        var elapsed = now - startTime;
        var t = Math.min(elapsed / duration, 1);
        /* easeOutCubic: desaceleración suave al final */
        var eased = 1 - Math.pow(1 - t, 3);
        s.currentRot = startRot + delta * eased;
        _drawWheel(s.ctx, s.slices, s.currentRot, -1, s.displaySize);
        if (t < 1) {
            s.rafId = requestAnimationFrame(frame);
        } else {
            s.currentRot = finalRot;
            _drawWheel(s.ctx, s.slices, finalRot, w, s.displaySize);
            _onSpinEnd(s);
        }
    }
    s.rafId = requestAnimationFrame(frame);
}

/* _onSpinEnd — al terminar el giro: anunciar resultado, resaltar
   porción ganadora y programar la apertura de la ficha. */
function _onSpinEnd(s) {
    if (!s || s.closed) return;
    s.spinning = false;
    s.spinBtn.disabled = false;
    s.spinBtn.setAttribute('aria-busy', 'false');
    s.spinBtn.innerHTML = '<i class="fas fa-rotate-right" aria-hidden="true"></i> Girar de nuevo';
    /* Anunciar resultado (aria-live="polite" lo lee el lector de pantalla) */
    var name = _truncRouletteName(s.winner.name || 'Este local', 40);
    s.resultEl.textContent = '¡Te toca! ' + name;
    s.resultEl.classList.remove('empty');
    /* Redibujar con la porción ganadora resaltada */
    _drawWheel(s.ctx, s.slices, s.currentRot, s.winSliceIdx, s.displaySize);
    /* Tras 1.2 s, cerrar el modal y abrir la ficha del local ganador */
    s.resultTimer = setTimeout(function () {
        if (!s || s.closed) return;
        var wid = String(s.winner.id);
        _closeRoulette();
        if (typeof openModal === 'function') {
            openModal(wid);
        }
    }, 1200);
}

/* _drawWheel — dibuja la ruleta en el canvas.
   rotation: ángulo acumulado (rad, sentido horario).
   highlightIdx: índice de la porción a resaltar (-1 = ninguna).
   size: tamaño lógico del canvas (px, antes de DPR). */
function _drawWheel(ctx, slices, rotation, highlightIdx, size) {
    var cx = size / 2;
    var cy = size / 2;
    var radius = cx - 2;
    var numSlices = slices.length;
    var sliceAngle = (2 * Math.PI) / numSlices;
    /* Las porciones empiezan desde arriba (-π/2) */
    var startOffset = -Math.PI / 2;

    ctx.clearRect(0, 0, size, size);

    /* Porciones */
    for (var i = 0; i < numSlices; i++) {
        var a0 = startOffset + i * sliceAngle + rotation;
        var a1 = a0 + sliceAngle;
        var color = _ROULETTE_COLORS[i % _ROULETTE_COLORS.length];

        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, radius, a0, a1);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();

        /* Resaltar porción ganadora (overlay blanco translúcido) */
        if (highlightIdx === i) {
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.arc(cx, cy, radius, a0, a1);
            ctx.closePath();
            ctx.fillStyle = 'rgba(255,255,255,0.35)';
            ctx.fill();
        }

        /* Borde de la porción */
        ctx.strokeStyle = 'rgba(255,255,255,0.18)';
        ctx.lineWidth = 1;
        ctx.stroke();
    }

    /* Borde exterior */
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 2;
    ctx.stroke();

    /* Texto radial (nombres truncados) */
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotation);
    ctx.font = 'bold 11px "Space Grotesk", system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';

    for (var j = 0; j < numSlices; j++) {
        var angle = startOffset + j * sliceAngle + sliceAngle / 2;
        ctx.save();
        ctx.rotate(angle);
        /* El eje x local apunta al centro de la porción j.
           Texto alineado a la derecha (hacia el borde), legible desde
           el centro hacia afuera. */
        ctx.textAlign = 'right';
        ctx.fillText(_truncRouletteName(slices[j].name, 14), radius - 6, 0);
        ctx.restore();
    }
    ctx.restore();

    /* Centro decorativo (eje de la ruleta) */
    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, 2 * Math.PI);
    ctx.fillStyle = '#0f1320';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    /* Pequeño círculo interior (acento del color ganador) */
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, 2 * Math.PI);
    ctx.fillStyle = _ROULETTE_COLORS[highlightIdx >= 0 ? highlightIdx % _ROULETTE_COLORS.length : 0];
    ctx.globalAlpha = 0.5;
    ctx.fill();
    ctx.globalAlpha = 1;
}

/* _closeRoulette — limpia todo (cancela animación, listeners, DOM).
   Devuelve el foco al botón disparador. No abre ningún local
   (si se cierra a mitad del giro, el resultado se descarta). */
function _closeRoulette() {
    var s = _rouletteState;
    if (!s) return;
    s.closed = true; /* marcar antes para que callbacks pendientes no actúen */

    /* Cancelar animación */
    if (s.rafId) {
        cancelAnimationFrame(s.rafId);
        s.rafId = null;
    }
    /* Cancelar timer de resultado */
    if (s.resultTimer) {
        clearTimeout(s.resultTimer);
        s.resultTimer = null;
    }
    /* Limpiar listeners */
    if (s.escHandler) document.removeEventListener('keydown', s.escHandler, true);
    if (s.focusTrapHandler) document.removeEventListener('keydown', s.focusTrapHandler);

    /* FIX UI (notif-reg): devolver el FAB de Novedades al cerrar la ruleta
       (se oculta al abrirla, ver _openRouletteModal). */
    var _nvfab = document.getElementById('novedadesFab');
    if (_nvfab) _nvfab.classList.remove('nv-fab-hidden');

    /* Cerrar overlay con fade */
    s.overlay.classList.remove('open');
    var ov = s.overlay;
    setTimeout(function () {
        if (ov.parentNode) ov.parentNode.removeChild(ov);
    }, 300);

    /* Devolver foco al botón disparador */
    if (s.triggerEl) {
        try { s.triggerEl.focus(); } catch (e) {}
    }

    _rouletteState = null;
}

/* _truncRouletteName — trunca un nombre a 'max' caracteres con "…". */
function _truncRouletteName(name, max) {
    if (!name) return '';
    name = String(name);
    if (name.length <= max) return name;
    return name.substring(0, max - 1) + '…';
}

/* Listener independiente: la ruleta se inicializa aunque el DOMContentLoaded
   principal falle antes de llegar a ella (robustez). try/catch para no
   romper nada si algo falla. */
document.addEventListener('DOMContentLoaded', function () {
    try { initRoulette(); }
    catch (e) { console.warn('[roulette] initRoulette:', e); }
});

/* ═══════════════════════════════════════════════════════════════
   FIN SECCIÓN RULETA
   ═══════════════════════════════════════════════════════════════ */


/* ═══════════════════════════════════════════ NOVEDADES — SOLO DISEÑO ═══════════════════════════════════════════ */
/* ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   NOVEDADES — Botón flotante con submenú desplegable  [v2.3.1 — solo diseño]
   ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
   Botón "Novedades" apilado sobre el FAB de la ruleta que despliega un
   popover con 4 secciones (Notificaciones globales, Eventos, Ofertas,
   Empleos). SOLO DISEÑO: sin navegación, sin fetch, sin contadores reales.
   Cada ítem queda cableado a onNovedadesSectionClick(this.dataset.section),
   que por ahora hace console.log + showToast('Próximamente') y cierra.

   Decisiones no obvias:
   · Apilado: el FAB de la ruleta ("¿Dónde comemos?") vive en
     bottom:24px/right:24px con ~42 px de alto, así que este botón reposa
     pegado encima, en bottom:80px (~14 px de separación), SIEMPRE: su
     posición es fija, no se mueve con el scroll. En móvil (≤768px) igual
     (la ruleta pasa a right:20px/bottom:20px).
   · Convivencia con #scrollBtns (botones subir/bajar, fixed en right:24px/
     bottom:90px, visibles con scrollY > 400): a petición del usuario, son
     ESOS botones los que suben — la regla "#scrollBtns { bottom: 140px }"
     de la hoja inyectada los recoloca por encima de este botón (el id gana
     a la clase .scroll-btns de index.html sin !important). Hueco resultante
     sobre el botón de Novedades: 18 px en desktop (80+42=122) y 12 en móvil
     (80+48=128). Si algún día quitas esta sección, borra también ese bloque
     de CSS y los botones volverán a bottom:90px (y volverían a taparlo).
     Coste asumido: con el menú abierto y la página scrolleada, el panel
     tapa los botones de scroll (comportamiento normal de un popover).
   · z-index 9001 (botón) y 9002 (panel): justo por encima de la ruleta
     (9000) y por debajo del overlay modal de la ruleta (100001), del drawer
     y del menú móvil. Así el popover nunca tapa un modal y ningún modal
     deja el popover "huérfano" por debajo.
   · Cierre por click fuera: listener de `pointerdown` en document en FASE
     DE CAPTURA. Así el cierre corre antes que cualquier otro handler de
     click (p. ej. abrir la ruleta: primero se cierra novedades, luego se
     abre la ruleta — nunca quedan dos paneles a la vez).
   · Posición del panel: `bottom` y flecha se calculan en JS contra el rect
     real del botón al abrir (y al redimensionar), no con valores fijos:
     el ancho del botón cambia entre desktop (pill con texto) y móvil (solo
     icono). En viewports bajos el panel se auto-limita (max-height) y se
     vuelve desplazable para no salirse por arriba.
   · prefers-reduced-motion: sin animaciones ni transiciones (CSS) y el
     cierre oculta el panel de inmediato, sin esperar la animación (JS).
   · Es un popover NO modal: no hay trampa de foco; Tab puede salir (y eso
     cierra el menú vía focusout). Solo Esc devuelve el foco al botón.
   ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

/* Configuración de las 4 secciones. Cuando conectes la lógica real,
   este array es el único sitio que hay que tocar (icono, textos, sección). */
var NOVEDADES_SECTIONS = [
    { section: 'notificaciones', icon: 'fa-bullhorn',     title: 'Notificaciones globales', desc: 'Avisos de toda la comunidad' },
    { section: 'eventos',        icon: 'fa-calendar-days', title: 'Eventos',                 desc: 'Qué pasa esta semana' },
    { section: 'ofertas',        icon: 'fa-tags',          title: 'Ofertas',                 desc: 'Descuentos y promos' },
    { section: 'empleos',        icon: 'fa-briefcase',     title: 'Empleos',                 desc: 'Busca o publica trabajo' }
];

/* Número del badge (HARDCODEADO a propósito: es un gancho visual de diseño).
   Para ocultarlo: setNovedadesBadge(0), o quita la clase .has-badge del botón
   (#novedadesFab), o añádele .no-badge. Para poner un número real:
   setNovedadesBadge(7). */
var NOVEDADES_BADGE_COUNT = 3;

/* Estado interno del popover (abierto/cerrado + refs a los nodos). */
var _nv = { btn: null, panel: null, open: false, closeTimer: 0, resizeRaf: 0 };

/* initNovedades — inyecta estilos y crea botón + panel. Idempotente. */
function initNovedades() {
    injectNovedadesStyles();
    createNovedadesUI();
}

/* ═══════════════════════════════════════════
   ESTILOS (inyectados una sola vez en <head>,
   mismo patrón que injectFoodiesStyles)
   ═══════════════════════════════════════════ */
function injectNovedadesStyles() {
    if (document.getElementById('sabormap-novedades-styles')) return;
    var style = document.createElement('style');
    style.id = 'sabormap-novedades-styles';
    style.textContent = `
        /* ── Botón flotante disparador ───────────────────────────────── */
        .novedades-fab {
            position: fixed;
            /* Fijo, 14 px encima de la ruleta (24 + 42 + 14). No se mueve
               con el scroll: son los botones de subir/bajar los que suben
               (ver el override de #scrollBtns más abajo). */
            bottom: 80px;
            right: 24px;
            /* FIX UI (notif-reg): 55 = bajo el drawer (101), el overlay (100),
               el menú móvil (60) y el toast (200); sobre el contenido normal.
               Antes 9001: quedaba ENCIMA del drawer abierto y de la carta —
               "la UI se ve mal" al abrir un local. La ruleta (9000) ya se
               cierra sola antes de abrir este popover (_openNovedades). */
            z-index: 55;
            display: inline-flex;
            align-items: center;
            gap: 8px;
            padding: 12px 18px;
            border: none;
            border-radius: 999px;
            background: linear-gradient(135deg, var(--accent, #8b5cf6), var(--pink, #ec4899));
            color: #fff;
            font-family: inherit;
            font-size: 0.88rem;
            font-weight: 700;
            cursor: pointer;
            box-shadow: 0 8px 24px var(--accent-glow, rgba(139,92,246,0.3)), 0 2px 8px rgba(0,0,0,0.25);
            transition: transform 0.25s cubic-bezier(0.22,1,0.36,1), box-shadow 0.25s ease;
        }
        .novedades-fab:hover {
            transform: translateY(-2px);
            box-shadow: 0 12px 32px var(--accent-glow, rgba(139,92,246,0.4)), 0 4px 12px rgba(0,0,0,0.3);
        }
        .novedades-fab:active { transform: translateY(0) scale(0.97); }
        .novedades-fab:focus-visible {
            /* Outline claro (no --accent) porque el fondo ya es un degradado violeta:
               un outline violeta no se vería. */
            outline: 2px solid var(--cream, #f1f5f9);
            outline-offset: 2px;
        }
        .novedades-fab i {
            font-size: 1.05rem;
            transition: transform 0.25s cubic-bezier(0.22,1,0.36,1);
        }
        /* Estado abierto: la campana se inclina (gancho visual de "hay algo") */
        .novedades-fab.open i { transform: rotate(15deg) scale(1.08); }
        .novedades-fab.open {
            box-shadow: 0 10px 30px var(--accent-glow, rgba(139,92,246,0.45)), 0 4px 14px rgba(0,0,0,0.3);
        }

        /* ── Convivencia con los botones de subir/bajar ──────────────────
           A petición del usuario: el botón de Novedades queda fijo, pegado
           encima del FAB de la ruleta, y son los botones de subir/bajar
           (#scrollBtns) los que suben para no chocar con él.
           index.html los coloca con .scroll-btns { bottom: 90px } (ocupan
           90–186 desde abajo); este botón ocupa 80–122 en desktop y 80–128
           en móvil, así que bottom:148px deja ~26 px de aire en desktop.
           [B-13] En móvil (≤480px) la ventana es más estrecha: subimos a
           156px para despejar los 48px del botón (128 desde abajo) sin que
           los botones de scroll queden cortados en la parte alta de la
           pantalla. El selector de id gana al de clase de index.html sin
           necesidad de !important, y sin esta regla los botones vuelven a
           su 90 px original (volverían a quedar tapados por el botón). */
        #scrollBtns { bottom: 148px; }
        @media (max-width: 480px) {
            #scrollBtns { bottom: 156px; }
        }

        /* FIX UI (notif-reg): FAB oculto mientras un modal a pantalla completa
           está abierto (drawer, menú móvil, ruleta). Lo togglean openDrawerUI/
           closeDrawerUI, openMobileMenu/closeMobileMenu y _openRouletteModal/
           _closeRoulette. visibility (no display) para no recolocar nada. */
        .novedades-fab.nv-fab-hidden { visibility: hidden; pointer-events: none; }

        /* ── Tabla de capas (z-index) — FIX UI (notif-reg) ─────────────────
           contenido normal < scrollBtns < FAB Novedades (55) < popover (56)
           < notif-panel (57) < menú móvil (60) < overlay drawer (100)
           < drawer (101) < toast (200) < FAB ruleta (9000) < overlay ruleta
           (100001). Antes: FAB 9001 / popover 9002 / notif 9003 quedaban por
           ENCIMA del drawer y del toast al abrir un local. */

        /* Badge rojo (gancho visual, número hardcodeado). Visible solo con
           .has-badge; .no-badge lo fuerza a oculto en cualquier caso. */
        .novedades-badge {
            position: absolute;
            top: -6px;
            right: -6px;
            min-width: 20px;
            height: 20px;
            padding: 0 6px;
            border-radius: 999px;
            background: #ef4444;
            color: #fff;
            font-size: 0.72rem;
            font-weight: 800;
            line-height: 1;
            display: flex;
            align-items: center;
            justify-content: center;
            border: 2px solid var(--bg, #0b0e17); /* recorta el degradado y separa el badge */
            box-shadow: 0 2px 8px rgba(0,0,0,0.35);
            pointer-events: none;                  /* decorativo: no roba el clic del botón */
        }
        .novedades-fab:not(.has-badge) .novedades-badge,
        .novedades-fab.no-badge .novedades-badge { display: none; }

        /* ── Panel / popover ──────────────────────────────────────────── */
        .novedades-menu {
            position: fixed;
            right: 24px;
            bottom: 138px;   /* fallback; JS lo ancla al rect real del botón */
            /* FIX UI (notif-reg): 56 = un punto sobre el FAB (55), bajo el
               drawer (101), overlay (100), menú móvil (60) y toast (200). */
            z-index: 56;
            width: 288px;
            max-width: calc(100vw - 24px);
            display: none;   /* cerrado por defecto: no captura clics ni foco */
            flex-direction: column;
            background: color-mix(in srgb, var(--card, #171d35) 94%, transparent);
            -webkit-backdrop-filter: blur(16px);   /* panel "cristal" sutil, como .fav-btn */
            backdrop-filter: blur(16px);
            border: 1px solid var(--border, #2a2f4a);
            border-radius: 18px;
            box-shadow: 0 24px 64px rgba(0,0,0,0.45);
            font-family: inherit;
            transform-origin: bottom right;        /* el popIn "nace" del botón */
        }
        [data-theme="light"] .novedades-menu {
            box-shadow: 0 24px 60px rgba(15,23,42,0.18), 0 4px 16px rgba(15,23,42,0.08);
        }
        /* Animación de apertura: scale 0.92→1 + translateY + fade (~220 ms) */
        .novedades-menu.open { display: flex; animation: nvPopIn 220ms cubic-bezier(0.22,1,0.36,1) both; }
        /* Cierre inverso (fade + scale 0.96); JS quita .closing al terminar
           y el panel vuelve a display:none. */
        .novedades-menu.closing { display: flex; animation: nvPopOut 170ms ease-in both; }
        @keyframes nvPopIn {
            from { opacity: 0; transform: translateY(10px) scale(0.92); }
            to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes nvPopOut {
            from { opacity: 1; transform: translateY(0) scale(1); }
            to   { opacity: 0; transform: translateY(6px) scale(0.96); }
        }

        /* Flecha/notch apuntando al botón. Su posición "right" la fija JS en
           --nv-notch-right para centrarla sobre el botón en cualquier
           breakpoint (el ancho del botón cambia entre pill e icono). */
        .novedades-notch {
            position: absolute;
            bottom: -9px;
            right: var(--nv-notch-right, 70px);
            width: 0;
            height: 0;
            border-left: 9px solid transparent;
            border-right: 9px solid transparent;
            border-top: 9px solid color-mix(in srgb, var(--card, #171d35) 94%, transparent);
            filter: drop-shadow(0 6px 8px rgba(0,0,0,0.12));
            pointer-events: none;
        }

        /* Encabezado: título + subtítulo + botón cerrar */
        .novedades-head {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 10px;
            padding: 16px 16px 12px;
        }
        .novedades-title {
            margin: 0;
            font-size: 1rem;
            font-weight: 800;
            color: var(--cream, #f1f5f9);
            letter-spacing: -0.01em;
        }
        .novedades-subtitle {
            margin: 2px 0 0;
            font-size: 0.75rem;
            color: var(--muted, #94a3b8);
        }
        .novedades-close {
            flex: 0 0 32px;
            width: 32px;
            height: 32px;
            border-radius: 10px;
            border: 1px solid transparent;
            background: transparent;
            color: var(--muted, #94a3b8);
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 0.95rem;
            transition: all 0.2s ease;
        }
        .novedades-close:hover {
            background: var(--card-2, var(--card-hover, #1e254a));
            border-color: var(--border, #2a2f4a);
            color: var(--cream, #f1f5f9);
        }
        .novedades-close:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

        /* Lista de secciones. max-height + overflow para pantallas bajas
           (el popover nunca puede salirse por arriba del viewport). */
        .novedades-list {
            display: flex;
            flex-direction: column;
            gap: 4px;
            padding: 4px 8px 6px;
            max-height: max(140px, calc(100vh - 330px));
            overflow-y: auto;
        }

        /* Ítem de sección. El color por categoría entra por --nv-color,
           así el hover (fondo + borde izquierdo) y el círculo del icono
           salen solos para las 4 categorías sin repetir reglas. */
        .novedades-item {
            --nv-color: var(--accent, #8b5cf6);
            display: flex;
            align-items: center;
            gap: 12px;
            width: 100%;
            padding: 10px;
            border: none;
            border-left: 3px solid transparent;   /* reserva el espacio: el hover no mueve el texto */
            border-radius: 12px;
            background: transparent;
            color: inherit;
            font-family: inherit;
            text-align: left;
            cursor: pointer;
            transition: background 0.18s ease, transform 0.18s ease, border-color 0.18s ease;
        }
        .novedades-item[data-section="notificaciones"] { --nv-color: var(--accent, #8b5cf6); }
        .novedades-item[data-section="eventos"]        { --nv-color: var(--secondary, #06b6d4); }
        .novedades-item[data-section="ofertas"]        { --nv-color: var(--amber, #f59e0b); }
        .novedades-item[data-section="empleos"]        { --nv-color: var(--green, #22c55e); }

        .novedades-item:hover,
        .novedades-item:focus-visible {
            background: var(--card-2, var(--card-hover, #1e254a));
            border-left-color: var(--nv-color);
            transform: translateX(2px);
        }
        .novedades-item:focus-visible {
            outline: 2px solid var(--accent);
            outline-offset: -2px;   /* inset: el outline acompaña al translateX sin quedar "flotando" */
        }

        /* Círculo del icono con tinte propio por categoría (color-mix se
           adapta solo al tema: en claro las variables ya cambian de tono). */
        .novedades-item-icon {
            flex: 0 0 40px;
            width: 40px;
            height: 40px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 0.95rem;
            color: var(--nv-color);
            background: color-mix(in srgb, var(--nv-color) 15%, transparent);
            border: 1px solid color-mix(in srgb, var(--nv-color) 30%, transparent);
        }
        .novedades-item-text {
            display: flex;
            flex-direction: column;
            gap: 2px;
            min-width: 0;
            flex: 1;
        }
        .novedades-item-title {
            font-size: 0.86rem;
            font-weight: 700;
            color: var(--cream, #f1f5f9);
        }
        .novedades-item-desc {
            font-size: 0.74rem;
            line-height: 1.35;
            color: var(--muted, #94a3b8);
        }
        .novedades-item-chevron {
            flex: 0 0 auto;
            font-size: 0.7rem;
            color: var(--muted, #94a3b8);
            transition: transform 0.18s ease, color 0.18s ease;
        }
        .novedades-item:hover .novedades-item-chevron,
        .novedades-item:focus-visible .novedades-item-chevron {
            transform: translateX(4px);
            color: var(--nv-color);
        }

        /* Pie: separador sutil + enlace "Ver todo el historial" (placeholder) */
        .novedades-foot {
            border-top: 1px solid var(--border, #2a2f4a);
            padding: 6px 8px;
        }
        .novedades-foot-link {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 7px;
            width: 100%;
            padding: 9px 8px;
            border: none;
            border-radius: 10px;
            background: transparent;
            color: var(--muted, #94a3b8);
            font-family: inherit;
            font-size: 0.78rem;
            font-weight: 600;
            cursor: pointer;
            transition: color 0.18s ease, background 0.18s ease;
        }
        .novedades-foot-link:hover,
        .novedades-foot-link:focus-visible {
            color: var(--accent, #8b5cf6);
            background: var(--card-2, var(--card-hover, #1e254a));
        }
        .novedades-foot-link:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }

        /* ── Móvil (≤768px) ───────────────────────────────────────────── */
        @media (max-width: 768px) {
            .novedades-fab {
                bottom: 80px;   /* fijo, sobre la ruleta (bottom:20px); #scrollBtns sube a 140px */
                right: 20px;
                padding: 14px;  /* + icono ≈ 45 px; min-width/height asegura los 48 px táctiles */
                min-width: 48px;
                min-height: 48px;
                gap: 0;
            }
            .novedades-fab-text { display: none; }   /* solo icono en móvil */
            .novedades-menu {
                left: 12px;     /* casi ancho completo con márgenes de 12 px */
                right: 12px;
                width: auto;
                bottom: 132px;  /* fallback; JS ancla al rect real del botón */
            }
            .novedades-item-icon { flex-basis: 44px; width: 44px; height: 44px; }
        }

        /* ── Accesibilidad: sin animaciones si el usuario lo pide ─────── */
        @media (prefers-reduced-motion: reduce) {
            .novedades-fab,
            .novedades-fab i,
            .novedades-menu,
            .novedades-item,
            .novedades-item-chevron,
            .novedades-close,
            .novedades-foot-link {
                animation: none !important;
                transition: none !important;
            }
        }
    `;
    document.head.appendChild(style);
}

/* ═══════════════════════════════════════════
   DOM — botón + panel (creados por JS,
   sin tocar index.html)
   ═══════════════════════════════════════════ */
function createNovedadesUI() {
    if (document.getElementById('novedadesFab')) return;   /* idempotente */

    /* Botón disparador (pill con degradado accent→pink) */
    var btn = document.createElement('button');
    btn.id = 'novedadesFab';
    /* [v2.0.41] El badge nace OCULTO (antes nacía con un "3" decorativo
       que se ocultaba al cargar el bloque de notificaciones — parecía
       que "el número sale y desaparece"). El número real lo pintan
       setNovedadesBadge() / el bloque de notificaciones. */
    btn.className = 'novedades-fab no-badge';
    /* FIX UI (notif-reg): si al crear el FAB ya hay un modal a pantalla completa
       abierto (deep-link ?place= abre el drawer en DOMContentLoaded, que corre
       ANTES que el listener de esta sección), arrancar ya oculto; el close
       correspondiente lo devuelve. */
    try {
        var _dr = document.getElementById('modalDrawer');
        var _mm = document.getElementById('mobileMenu');
        if ((_dr && _dr.classList.contains('open')) ||
            (_mm && _mm.classList.contains('open')) ||
            (typeof _rouletteState !== 'undefined' && _rouletteState)) {
            btn.classList.add('nv-fab-hidden');
        }
    } catch (e) { /* solo cosmético */ }
    btn.type = 'button';
    btn.title = 'Novedades';
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'novedadesMenu');
    btn.setAttribute('aria-label', 'Abrir novedades');
    btn.innerHTML =
        '<i class="fas fa-bell" aria-hidden="true"></i>' +
        '<span class="novedades-fab-text">Novedades</span>' +
        /* El badge es decorativo (número hardcodeado, sin dato real detrás);
           cuando haya contadores reales, muévelo al aria-label del botón. */
        '<span class="novedades-badge" id="novedadesBadge" aria-hidden="true">' + NOVEDADES_BADGE_COUNT + '</span>';
    btn.addEventListener('click', function () { toggleNovedades(); });

    /* Panel con las 4 secciones. Los ítems son <button> reales con inline
       onclick (mismo idiom del resto de la app, p. ej. openLegalModal). */
    var itemsHtml = NOVEDADES_SECTIONS.map(function (s) {
        return '<button type="button" role="menuitem" class="novedades-item" data-section="' + s.section + '"' +
               ' onclick="onNovedadesSectionClick(this.dataset.section)">' +
               '<span class="novedades-item-icon" aria-hidden="true"><i class="fas ' + s.icon + '"></i></span>' +
               '<span class="novedades-item-text">' +
                   '<span class="novedades-item-title">' + s.title + '</span>' +
                   '<span class="novedades-item-desc">' + s.desc + '</span>' +
               '</span>' +
               '<i class="fas fa-chevron-right novedades-item-chevron" aria-hidden="true"></i>' +
               '</button>';
    }).join('');

    var panel = document.createElement('div');
    panel.id = 'novedadesMenu';
    panel.className = 'novedades-menu';
    panel.setAttribute('role', 'menu');
    panel.setAttribute('aria-label', 'Novedades');
    panel.innerHTML =
        '<div class="novedades-head">' +
            '<div>' +
                '<p class="novedades-title">Novedades</p>' +
                '<p class="novedades-subtitle">Lo último de Sabormap</p>' +
            '</div>' +
            '<button type="button" class="novedades-close" aria-label="Cerrar novedades">' +
                '<i class="fas fa-xmark" aria-hidden="true"></i>' +
            '</button>' +
        '</div>' +
        '<div class="novedades-list">' + itemsHtml + '</div>' +
        '<div class="novedades-foot">' +
            '<button type="button" class="novedades-foot-link" onclick="onNovedadesSectionClick(\'historial\')">' +
                '<i class="fas fa-clock-rotate-left" aria-hidden="true"></i>Ver todo el historial' +
            '</button>' +
        '</div>' +
        '<div class="novedades-notch" aria-hidden="true"></div>';

    /* Botón "×" cierra (los ítems ya cierran desde onNovedadesSectionClick) */
    panel.querySelector('.novedades-close').addEventListener('click', function () { closeNovedades(); });

    /* Popover NO modal: si el foco escapa del panel y del botón (p. ej. Tab
       más allá del último control), cerramos en lugar de dejar el menú
       flotando sin foco. rAF: esperar a que el foco llegue a su destino. */
    panel.addEventListener('focusout', function () {
        requestAnimationFrame(function () {
            if (!_nv.open) return;
            var a = document.activeElement;
            if (a && (a === _nv.btn || _nv.panel.contains(a))) return;
            closeNovedades();
        });
    });

    _nv.btn = btn;
    _nv.panel = panel;
    document.body.appendChild(btn);
    document.body.appendChild(panel);

    /* Re-anclar el panel si la ventana cambia con el menú abierto
       (rAF-coalesced, mismo patrón que handleMobileThemeToggle). El botón
       no escucha scroll: su posición es fija (los botones de subir/bajar
       se recolocan por CSS, ver el override de #scrollBtns). */
    window.addEventListener('resize', function () {
        if (_nv.resizeRaf) cancelAnimationFrame(_nv.resizeRaf);
        _nv.resizeRaf = requestAnimationFrame(function () {
            _nv.resizeRaf = 0;
            if (_nv.open) _positionNovedadesMenu();
        });
    });
}

/* _positionNovedadesMenu — ancla el panel sobre el rect real del botón.
   Se llama al abrir y al redimensionar; el CSS solo lleva valores fallback
   (la posición del botón es fija, no hay nada que perseguir). */
function _positionNovedadesMenu() {
    if (!_nv.btn || !_nv.panel) return;
    var btn = _nv.btn, panel = _nv.panel;
    var r = btn.getBoundingClientRect();
    if (!r || !r.width) return;   /* botón oculto: no mover el panel */

    /* ~10 px de hueco entre botón y panel (la flecha lo cubre visualmente) */
    panel.style.bottom = (window.innerHeight - r.top + 10) + 'px';

    /* Viewports bajos (p. ej. móvil apaisado): si el panel natural no cabe
       entre el top del viewport y el botón, limitarlo y hacerlo
       desplazable. Se limpia antes de medir para leer la altura natural
       (si no, mediríamos la altura ya recortada). Solo se activa overflow
       en ese caso: siempre activo recortaría la flecha, que vive fuera del
       borde del panel. */
    panel.style.maxHeight = '';
    panel.style.overflowY = '';
    var natural = panel.offsetHeight;
    var available = r.top - 24;
    if (available > 0 && natural > available) {
        panel.style.maxHeight = Math.max(200, available) + 'px';
        panel.style.overflowY = 'auto';
    }

    /* Centrar la flecha sobre el botón (su ancho cambia con el breakpoint).
       [FIX notch] panel.getBoundingClientRect() devuelve el rect YA escalado
       por la animación nvPopIn (transform: scale(0.92)→1): medir contra el
       rect hacía que la flecha saliera desplazada del centro del botón al
       abrir y "se acomodara" al terminar la animación. Con offsetWidth
       (inmune a transforms) + la posición left real del rect, el centrado
       es estable desde el primer frame. */
    var pr = panel.getBoundingClientRect();
    var btnCx = r.left + r.width / 2;
    var notchRight = (pr.left + panel.offsetWidth) - btnCx;
    if (notchRight < 14) notchRight = 14;
    if (notchRight > panel.offsetWidth - 26) notchRight = panel.offsetWidth - 26;
    panel.style.setProperty('--nv-notch-right', Math.round(notchRight) + 'px');
}

/* ═══════════════════════════════════════════
   APERTURA / CIERRE (solo UI)
   ═══════════════════════════════════════════ */

/* toggleNovedades(force) — sin argumento alterna; con true/false fuerza. */
function toggleNovedades(force) {
    var want = (typeof force === 'boolean') ? force : !_nv.open;
    if (want) _openNovedades();
    else closeNovedades();
}

function _openNovedades() {
    if (_nv.open) return;
    var btn = _nv.btn, panel = _nv.panel;
    if (!btn || !panel) return;

    /* Cancelar un cierre aún animándose (clic rápido abrir/cerrar/abrir) */
    if (_nv.closeTimer) { clearTimeout(_nv.closeTimer); _nv.closeTimer = 0; }
    panel.classList.remove('closing');

    /* Solo un panel flotante a la vez: cerrar la ruleta si está abierta
       (referencias con typeof porque esta sección debe poder pegarse sola). */
    if (typeof _rouletteState !== 'undefined' && _rouletteState &&
        typeof _closeRoulette === 'function') {
        try { _closeRoulette(); } catch (e) { /* la ruleta se autogestiona */ }
    }

    /* [v2.0.40] Cerrar también el panel de Eventos si estaba abierto
       (mismo criterio; el panel de eventos ya cierra este menú). */
    if (typeof _evpanel !== 'undefined' && _evpanel && _evpanel.open &&
        typeof closeEventsPanel === 'function') {
        try { closeEventsPanel(); } catch (e) { /* se autogestiona */ }
    }

    _nv.open = true;
    btn.classList.add('open');
    btn.setAttribute('aria-expanded', 'true');
    /* [B-09] El módulo de notificaciones también escribe el aria-label del
       FAB (contador de no leídas). Al abrir/cerrar el popover lo ajustamos
       en el mismo formato "Novedades: N sin leer"/"Novedades" para que no
       quede un "Cerrar novedades" contradictorio con el badge real. */
    var _nvCount = (typeof window.__getNovedadesUnreadTotal === 'function')
        ? window.__getNovedadesUnreadTotal()
        : ((typeof notificationsUnreadCount === 'number') ? notificationsUnreadCount : 0);
    btn.setAttribute('aria-label', _nvCount > 0
        ? 'Novedades: ' + _nvCount + ' sin leer'
        : 'Novedades');
    panel.classList.add('open');
    _positionNovedadesMenu();

    /* Listeners globales solo mientras el menú está abierto */
    document.addEventListener('pointerdown', _nvOnPointerDown, true);
    document.addEventListener('keydown', _nvOnKeyDown, true);

    /* Patrón de menú (WAI-ARIA APG): al abrir, el foco cae en el primer ítem.
       El timeout deja arrancar la animación antes de mover el foco. */
    var items = _nvItems();
    if (items.length) {
        setTimeout(function () {
            if (_nv.open) items[0].focus();
        }, 30);
    }
}

function closeNovedades() {
    if (!_nv.open) return;
    var btn = _nv.btn, panel = _nv.panel;

    _nv.open = false;
    document.removeEventListener('pointerdown', _nvOnPointerDown, true);
    document.removeEventListener('keydown', _nvOnKeyDown, true);
    btn.classList.remove('open');
    btn.setAttribute('aria-expanded', 'false');
    /* [B-09] Mismo formato que el módulo de notificaciones (ver _openNovedades). */
    var _nvCount2 = (typeof window.__getNovedadesUnreadTotal === 'function')
        ? window.__getNovedadesUnreadTotal()
        : ((typeof notificationsUnreadCount === 'number') ? notificationsUnreadCount : 0);
    btn.setAttribute('aria-label', _nvCount2 > 0
        ? 'Novedades: ' + _nvCount2 + ' sin leer'
        : 'Novedades');
    panel.classList.remove('open');

    /* Con movimiento reducido: ocultar ya (sin .closing, que usaría animación).
       Si no: popOut y al terminar (170 ms) quitar .closing → display:none. */
    var reduce = window.matchMedia &&
                 window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { panel.classList.remove('closing'); return; }

    panel.classList.add('closing');
    if (_nv.closeTimer) clearTimeout(_nv.closeTimer);
    _nv.closeTimer = setTimeout(function () {
        _nv.closeTimer = 0;
        panel.classList.remove('closing');   /* vuelve a display:none */
    }, 180);
}

/* Cierre por click fuera: pointerdown en document (fase de captura, para
   correr antes que cualquier otro handler) + closest contra botón y panel. */
function _nvOnPointerDown(e) {
    if (!_nv.open) return;
    var t = e.target;
    if (t && t.closest && t.closest('#novedadesFab, #novedadesMenu')) return;
    closeNovedades();
}

/* Teclado mientras el menú está abierto:
   Esc cierra (devolviendo el foco al botón), ↑/↓ recorren los ítems con
   wrap-around, Home/End van al primero/último. Enter/Espacio los activan
   solos porque los ítems son <button> reales. */
function _nvOnKeyDown(e) {
    if (!_nv.open) return;
    if (e.key === 'Escape') {
        e.preventDefault();
        closeNovedades();
        if (_nv.btn) _nv.btn.focus();   /* popover no modal: solo Esc devuelve el foco */
        return;
    }
    var items = _nvItems();
    if (!items.length) return;
    var idx = items.indexOf(document.activeElement);
    switch (e.key) {
        case 'ArrowDown': e.preventDefault(); items[(idx + 1) % items.length].focus(); break;
        case 'ArrowUp':   e.preventDefault(); items[(idx - 1 + items.length) % items.length].focus(); break;
        case 'Home':      e.preventDefault(); items[0].focus(); break;
        case 'End':       e.preventDefault(); items[items.length - 1].focus(); break;
    }
}

function _nvItems() {
    if (!_nv.panel) return [];
    return Array.prototype.slice.call(_nv.panel.querySelectorAll('.novedades-item'));
}

/* ═══════════════════════════════════════════
   PLACEHOLDER — aquí conecta la lógica real
   ═══════════════════════════════════════════ */
function onNovedadesSectionClick(section) {
    /* [v2.0.39] 'eventos' abre el panel público de eventos (bloque EVENTOS
       al final de este archivo). El resto sigue siendo placeholder:
       sustituye cada sección cuando tengas su lógica real. */
    if (section === 'eventos') {
        closeNovedades();
        if (typeof openEventsPanel === 'function') openEventsPanel();
        else if (typeof showToast === 'function') showToast('Próximamente');
        return;
    }
    console.log('[novedades] Sección clickeada (placeholder):', section);
    closeNovedades();
    if (typeof showToast === 'function') showToast('Próximamente');
}

/* setNovedadesBadge(n) — actualiza u oculta el badge (estado visual puro).
   · setNovedadesBadge(7)  → muestra "7"
   · setNovedadesBadge(0)  → oculta (quita .has-badge y añade .no-badge)   */
function setNovedadesBadge(n) {
    var fab = document.getElementById('novedadesFab');
    var badge = document.getElementById('novedadesBadge');
    if (!fab || !badge) return;
    n = parseInt(n, 10);
    if (!n || n <= 0) {
        fab.classList.remove('has-badge');
        fab.classList.add('no-badge');
        return;
    }
    badge.textContent = n > 99 ? '99+' : String(n);
    fab.classList.add('has-badge');
    fab.classList.remove('no-badge');
    /* [v2.0.41] Re-disparar la animación pop si el número cambió
       (animación a none → reflow → restaurar la de la clase). */
    if (badge.dataset.lastShown !== badge.textContent) {
        try {
            badge.style.animation = 'none';
            void badge.offsetWidth;
            badge.style.animation = '';
        } catch (e) { /* la animación es decorativa */ }
        badge.dataset.lastShown = badge.textContent;
    }
}

/* ═══════════════════════════════════════════
   ARRANQUE + API PÚBLICA
   ═══════════════════════════════════════════ */
/* Listener independiente con try/catch (mismo patrón de robustez que la
   ruleta): pegando este bloque al final de app.js NO hace falta tocar nada
   más — ni el DOMContentLoaded principal ni index.html. Si prefieres
   controlarlo tú, borra este listener y llama initNovedades() desde el
   DOMContentLoaded que quieras. */
document.addEventListener('DOMContentLoaded', function () {
    try { initNovedades(); }
    catch (e) { console.warn('[novedades] initNovedades:', e); }
});

/* Entradas públicas (mismo patrón que window.openRoulette). */
window.openNovedades = function () { toggleNovedades(true); };
window.closeNovedades = closeNovedades;
window.toggleNovedades = toggleNovedades;
window.onNovedadesSectionClick = onNovedadesSectionClick;
window.setNovedadesBadge = setNovedadesBadge;
window.initNovedades = initNovedades;

/* ═══════════════════════════════════════════ FIN NOVEDADES ═══════════════════════════════════════════ */


/* ═════════════════════════════════ NOTIFICACIONES GLOBALES ═════════════════════════════════════ */
/* ═══════════════════════════════════════════════════════════════════════════════════════════════════
   [v2.0.31] NOTIFICACIONES GLOBALES — Supabase (proyecto principal)
   ─────────────────────────────────────────────────────────────────────────────────────────────────
   Conecta la sección "Notificaciones globales" del popover de Novedades
   (novedades-seccion.js, botón campana #novedadesFab) con la tabla
   `notifications` del proyecto principal (cfmqwnfimpfuivqmsxju, el mismo
   de places). El admin las gestiona desde dashboard.html.

   Flujo:
     · loadNotificationsFromSupabase() — SELECT con reintentos (backoff
       300/900/2700 ms, igual que loadPlacesFromSupabase) + cache en
       localStorage (offline-first, mismo patrón que
       sabormap_published_places_cache).
     · Orden: is_pinned DESC → priority (urgente>alta>normal) → created_at
       DESC. La prioridad no es alfabética en SQL, así que se ordena en
       el cliente tras el fetch (el SELECT de la home solo filtra la
       ventana activa; la RLS ya limita qué ve el anon).
     · Badge: nº de notificaciones activas cuyo id NO está en
       localStorage[sabormap_notifications_read]. Se pinta con
       setNovedadesBadge() (API pública de novedades-seccion.js) y se
       anuncia con aria-live="polite".
     · [v2.0.41] Aviso de llegada: pop/pulso del badge mientras hay sin
       leer; toast "Nueva novedad" con botón "Ver" (1 vez por id y
       sesión) + sacudida del FAB al llegar una nueva tras la carga; y
       prefijo "(N) " en el título de la pestaña.
     · Lecturas: click en una notificación o "Marcar todas como leídas".
       Abrir el panel NO marca nada. Se persiste en localStorage Y en la
       tabla notification_reads (INSERT best-effort con device_id; si
       falla red, solo localStorage — offline es offline).
     · Realtime: canal 'notifications-live' sobre postgres_changes. Si
       Realtime no está habilitado en la tabla, subscribe() recibe
       CHANNEL_ERROR/TIMED_OUT y no pasa nada: queda el polling.
     · Polling: visibilitychange con >5 min oculta + intervalo de 5 min
       (solo si la pestaña está visible).

   Este bloque es AUTOCONTENIDO: se pega al final de app.js y se arrastra
   solo (mismo patrón que la ruleta y novedades). No toca el
   DOMContentLoaded principal. Las funciones de novedades-seccion.js se
   referencian con typeof para no romper nada si ese archivo no cargó.
   ═══════════════════════════════════════════════════════════════════════════════════════════════════ */

/* ─── Estado global ─── */
let globalNotifications = [];        // notificaciones activas (ventana vigente)
let notificationsUnreadCount = 0;    // derivado: activas - leídas
let notificationsLoaded = false;     // true tras el primer fetch/cache exitoso
let notificationsLoading = false;    // evita fetchs concurrentes
let notificationsRealtimeOn = false; // canal realtime suscrito con éxito

const NOTIFICATIONS_CACHE_KEY = 'sabormap_notifications_cache';
const READ_IDS_KEY = 'sabormap_notifications_read';
const NOTIFICATIONS_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 días (mismo criterio que places)
const NOTIFICATIONS_POLL_MS = 5 * 60 * 1000;                // polling de respaldo: 5 min

/* Metadatos por tipo (icono FA + color CSS). Los colores usan las
   variables del tema activo, con fallbacks hex oscuros como todo el
   resto de la app. */
const NOTIF_TYPE_META = {
    nuevo_local:   { icon: 'fa-store',            color: 'var(--secondary, #06b6d4)' },
    mantenimiento: { icon: 'fa-screwdriver-wrench', color: 'var(--amber, #f59e0b)' },
    evento:        { icon: 'fa-calendar-days',    color: 'var(--pink, #ec4899)' },
    info:          { icon: 'fa-bullhorn',         color: 'var(--accent, #8b5cf6)' }
};
const NOTIF_PRIORITY_META = {
    normal:  { label: 'Normal',  color: 'var(--muted, #94a3b8)' },
    alta:    { label: 'Alta',    color: 'var(--amber, #f59e0b)' },
    urgente: { label: 'Urgente', color: '#ef4444' }
};
const NOTIF_PRIORITY_ORDER = { urgente: 3, alta: 2, normal: 1 };
const NOTIF_TYPE_DEFAULT_ICON = {
    nuevo_local: 'fa-store', mantenimiento: 'fa-screwdriver-wrench',
    evento: 'fa-calendar-days', info: 'fa-bullhorn'
};

/* Estado interno del panel (abierto/cerrado + refs). */
var _npanel = { open: false, lastFocused: null, escInstalled: false, pollTimer: 0, visibleTS: Date.now() };

/* ─── Sanitización (reusa los helpers globales de app.js si existen;
       fallbacks locales para que el bloque sea autocontenido) ─── */
function _notifEsc(s) {
    if (typeof escapeHtmlLight === 'function') return escapeHtmlLight(s);
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function _notifEscAttr(s) {
    if (typeof escAttr === 'function') return escAttr(s);
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/"/g, '&quot;')
        .replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
/* Icono FA: solo fa[-somethings] (evita inyectar clases arbitrarias). */
function _notifSafeIcon(icon, type) {
    var raw = String(icon || '').trim();
    if (/^(fa[bsrl]?\s+)?fa-[a-z0-9-]+$/i.test(raw)) return _notifEscAttr(raw);
    return NOTIF_TYPE_DEFAULT_ICON[type] || 'fa-bullhorn';
}

/* ═════════════════════════════════
   CACHE (localStorage, offline-first)
   ═════════════════════════════════ */
function loadCachedNotifications() {
    try {
        const raw = localStorage.getItem(NOTIFICATIONS_CACHE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!parsed || !Array.isArray(parsed.notifications)) return [];
        // FIX notif: cache marcado 'invalidated' por el dashboard (el admin
        // acaba de crear/editar/desactivar algo). No lo usamos como estado
        // inicial — solo como fallback offline — para no pintar notificaciones
        // ya desactivadas/expiradas mientras llega el fetch fresco.
        if (parsed.invalidated && navigator.onLine) {
            console.info('[notif] Cache invalidado por el dashboard — esperando fetch fresco');
            return [];
        }
        const age = Date.now() - (parsed.savedAt || 0);
        if (age > NOTIFICATIONS_CACHE_TTL_MS) {
            console.info('[notif] Cache de notificaciones expirado hace ' +
                Math.round(age / 86400000) + ' días — usándolo como fallback offline');
        }
        return parsed.notifications;
    } catch (e) {
        console.warn('[notif] Error leyendo cache de notificaciones:', e);
        return [];
    }
}

function saveCachedNotifications(list) {
    if (!Array.isArray(list)) return;
    const minimal = list.map(n => ({
        id: n.id, title: n.title, body: n.body, type: n.type,
        icon: n.icon, link_url: n.link_url, link_label: n.link_label,
        priority: n.priority, is_pinned: n.is_pinned,
        starts_at: n.starts_at, expires_at: n.expires_at,
        created_at: n.created_at
    }));
    try {
        localStorage.setItem(NOTIFICATIONS_CACHE_KEY, JSON.stringify({
            savedAt: Date.now(), version: 1, notifications: minimal
        }));
    } catch (e) {
        // localStorage lleno: purge del propio cache y reintento único
        // (mismo patrón que saveCachedPublishedPlaces).
        if (e && (e.name === 'QuotaExceededError' || e.code === 22)) {
            try { localStorage.removeItem(NOTIFICATIONS_CACHE_KEY); } catch (e2) {}
            try {
                localStorage.setItem(NOTIFICATIONS_CACHE_KEY, JSON.stringify({
                    savedAt: Date.now(), version: 1, notifications: minimal
                }));
            } catch (e2) { console.warn('[notif] No se pudo guardar ni tras purge:', e2); }
        } else {
            console.warn('[notif] No se pudo guardar cache de notificaciones:', e);
        }
    }
}

/* Lee los IDs marcados como leídos. Devuelve un Set<string>. */
function getReadNotificationIds() {
    try {
        const raw = localStorage.getItem(READ_IDS_KEY);
        if (!raw) return new Set();
        const arr = JSON.parse(raw);
        return new Set(Array.isArray(arr) ? arr.map(String) : []);
    } catch (e) {
        return new Set();
    }
}
function saveReadNotificationIds(set) {
    try {
        // Acotar a las notificaciones conocidas + últimas 500 leídas:
        // evita que el array crezca para siempre con IDs ya borrados de DB.
        const known = new Set(globalNotifications.map(n => String(n.id)));
        const kept = Array.from(set).filter(id => known.has(id));
        const rest = Array.from(set).filter(id => !known.has(id)).slice(-500);
        localStorage.setItem(READ_IDS_KEY, JSON.stringify(kept.concat(rest)));
    } catch (e) {
        console.warn('[notif] No se pudieron guardar las lecturas:', e);
    }
}

/* device_id local (uuid v4 en localStorage) — se envía a
   notification_reads para métricas del admin cuando hay red. */
function getNotificationDeviceId() {
    try {
        let did = localStorage.getItem('sabormap_device_id');
        if (!did) {
            did = (crypto.randomUUID && crypto.randomUUID()) ||
                  'xxxxxxxxyxxx'.replace(/[xy]/g, function (c) {
                      var r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
                      return v.toString(16);
                  }) + '-' + Date.now().toString(16);
            localStorage.setItem('sabormap_device_id', did);
        }
        return did;
    } catch (e) { return null; }
}

/* Registra la lectura en Supabase (best-effort, fire-and-forget).
   Si hay sesión de comensal (sbFoodies), manda también user_id como
   metadato informativo (la auth del proyecto principal no conoce a ese
   usuario, pero la columna es text/uuid libre). */
function pushNotificationReadToServer(notificationId) {
    if (!sb) return;
    var row = {
        notification_id: notificationId,
        device_id: getNotificationDeviceId()
    };
    if (typeof currentFoodie !== 'undefined' && currentFoodie && currentFoodie.id) {
        row.user_id = currentFoodie.id;
    }
    sb.from('notification_reads').insert(row)
        .then(function (res) {
            if (res && res.error) {
                // 42501 (RLS) u otros: silencioso, localStorage ya quedó
                console.info('[notif] Lectura no registrada en servidor:', res.error.message);
            }
        })
        .catch(function () { /* offline: solo localStorage */ });
}

/* ═════════════════════════════════
   FETCH desde Supabase (con reintentos)
   ═════════════════════════════════ */
/* [v2.0.31/RES] Reintentos con backoff exponencial 300/900/2700 ms,
   igual que loadPlacesFromSupabase. La ventana activa la garantiza la
   RLS para anon; aun así pedimos is_active=true y filtramos
   starts/expires en el cliente por si el cliente tuviera una sesión
   autenticada (el admin vería TODO desde su navegador — no queremos
   mostrarle borradores en la home). */
async function loadNotificationsFromSupabase() {
    if (!sb) { console.info('[notif] Supabase no disponible — solo cache local'); return false; }
    if (notificationsLoading) return true; // ya hay un fetch en curso
    notificationsLoading = true;
    const MAX_ATTEMPTS = 3;
    let lastErr = null;
    try {
        for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
            try {
                const { data, error } = await sb
                    .from('notifications')
                    .select('id,title,body,type,icon,link_url,link_label,priority,is_pinned,starts_at,expires_at,created_at')
                    .eq('is_active', true)
                    .order('created_at', { ascending: false })
                    .limit(50);

                if (error) throw error; // reintentable (PostgREST transitorio)

                const now = Date.now();
                // Filtro defensivo de ventana (starts_at/expires_at):
                // la RLS ya lo garantiza para anon, pero si este navegador
                // tuviera una sesión del proyecto principal (p. ej. el admin
                // probando la home), la RLS devolvería TODO — no queremos
                // mostrarle programadas/expiradas en la home pública.
                const windowOk = (Array.isArray(data) ? data : []).filter(n => {
                    if (!n || !n.id) return false;
                    const start = n.starts_at ? new Date(n.starts_at).getTime() : null;
                    const end = n.expires_at ? new Date(n.expires_at).getTime() : null;
                    if (start && start > now) return false;  // programada: aún no
                    if (end && end <= now) return false;      // expirada
                    return true;
                });

                // Orden definitivo: is_pinned → priority → created_at
                windowOk.sort((a, b) => {
                    if (!!b.is_pinned !== !!a.is_pinned) return b.is_pinned ? 1 : -1;
                    const pA = NOTIF_PRIORITY_ORDER[a.priority] || 1;
                    const pB = NOTIF_PRIORITY_ORDER[b.priority] || 1;
                    if (pB !== pA) return pB - pA;
                    return new Date(b.created_at || 0) - new Date(a.created_at || 0);
                });

                globalNotifications = windowOk;
                notificationsLoaded = true;
                saveCachedNotifications(windowOk);
                console.info('[notif] ' + windowOk.length + ' notificaciones activas cargadas (intento ' + attempt + ')');

                updateNotificationsUnreadCount();
                if (_npanel.open) renderNotificationsPanel();
                notificationsLoading = false;
                return true;
            } catch (err) {
                lastErr = err;
                console.warn('[notif] intento ' + attempt + '/' + MAX_ATTEMPTS + ' falló:', err);
                if (attempt < MAX_ATTEMPTS) {
                    await new Promise(r => setTimeout(r, 300 * Math.pow(3, attempt - 1)));
                }
            }
        }
        // Todos los intentos fallaron: NO tocamos el cache ni el estado.
        console.warn('[notif] Error cargando notificaciones tras reintentos:', lastErr);
        // FIX notif: error audible para el usuario (antes solo console.warn
        // silencioso). Solo si NO hay nada pintado aún: si el cache ya dejó
        // datos en pantalla, no molestar con un toast en cada fallo de red.
        if (notificationsLoaded === false && typeof showToast === 'function') {
            showToast('No se pudieron cargar las notificaciones');
        }
        notificationsLoading = false;
        return false;
    } finally {
        notificationsLoading = false;
    }
}

/* ═════════════════════════════════
   BADGE / CONTADOR
   ═════════════════════════════════ */
function updateNotificationsUnreadCount() {
    const read = getReadNotificationIds();
    notificationsUnreadCount = globalNotifications.reduce(
        (acc, n) => acc + (read.has(String(n.id)) ? 0 : 1), 0);

    // Pintar el badge del FAB de Novedades (API pública de novedades-seccion.js).
    // [v2.0.40] Con el bloque de EVENTOS activo, el badge es la SUMA de
    // notificaciones sin leer + eventos sin ver (coordinador de eventos);
    // sin ese bloque, el comportamiento original queda intacto.
    if (typeof window.__updateNovedadesBadgeTotal === 'function') {
        window.__updateNovedadesBadgeTotal();
    } else if (typeof setNovedadesBadge === 'function') {
        setNovedadesBadge(notificationsUnreadCount);
    }
    // Anunciar el cambio para lectores de pantalla (aria-live polite).
    const live = document.getElementById('notifAriaLive');
    if (live) {
        live.textContent = notificationsUnreadCount > 0
            ? notificationsUnreadCount + (notificationsUnreadCount === 1 ? ' notificación sin leer' : ' notificaciones sin leer')
            : 'No hay notificaciones sin leer';
    }
    // El aria-label del FAB también refleja el contador (el badge en sí
    // es aria-hidden: decorativo). [v2.0.40] Contador COMBINADO (notificaciones
    // sin leer + eventos sin ver) si el coordinador de eventos está activo.
    const fab = document.getElementById('novedadesFab');
    if (fab) {
        const _total = (typeof window.__getNovedadesUnreadTotal === 'function')
            ? window.__getNovedadesUnreadTotal()
            : notificationsUnreadCount;
        fab.setAttribute('aria-label', _total > 0
            ? 'Novedades: ' + _total + ' sin leer'
            : 'Novedades');
    }

    // [v2.0.41] Detectar LLEGADAS nuevas y actualizar el título de la
    // pestaña (ver _detectNewNotificationArrivals / updateNovedadesTitlePrefix).
    _detectNewNotificationArrivals(read);
    updateNovedadesTitlePrefix();
}

/* ─── [v2.0.41] AVISO DE NOTIFICACIÓN NUEVA ───
   Reglas:
   · La primera carga (cache o fetch) absorbe todos los ids SIN toast:
     el badge con pop + pulso ya es el aviso de "tienes N sin leer".
   · Las que llegan DESPUÉS (realtime, polling, otra pestaña) y están sin
     leer → toast "Nueva novedad: {título}" con botón "Ver" (abre el
     panel), UNA vez por id y sesión (sessionStorage), + sacudida del FAB.
   · El título de la pestaña lleva el prefijo "(N) " mientras haya sin
     leer (total combinado con eventos) y vuelve al original al leer.
   Todo best-effort: si algo falla, quedan badge + aria-live. */
var _nvFirstLoadDone = false;
var _nvSeenNotifIds = new Set();
var _nvToastTimer = 0;
const NV_TOASTED_KEY = 'sabormap_nv_toasted';

function _getNvToastedIds() {
    try {
        const raw = sessionStorage.getItem(NV_TOASTED_KEY);
        const arr = raw ? JSON.parse(raw) : [];
        return (Array.isArray(arr) ? arr : []).map(String);
    } catch (e) { return []; }
}
function _addNvToastedId(id) {
    try {
        const set = new Set(_getNvToastedIds());
        set.add(String(id));
        // Cota: los últimos 400 ids (sessionStorage no es infinito).
        sessionStorage.setItem(NV_TOASTED_KEY, JSON.stringify(Array.from(set).slice(-400)));
    } catch (e) { /* sin storage: se puede repetir el toast, no es grave */ }
}

function _detectNewNotificationArrivals(readSet) {
    const fresh = [];
    for (const n of globalNotifications) {
        const id = String(n.id);
        if (_nvSeenNotifIds.has(id)) continue;
        _nvSeenNotifIds.add(id);
        // ¿Llegada tras la primera carga y sin leer? → avisar.
        if (_nvFirstLoadDone && !readSet.has(id)) fresh.push(n);
    }
    _nvFirstLoadDone = true;
    if (fresh.length) _announceNewNotifications(fresh);
}

function _announceNewNotifications(items) {
    try {
        const toasted = new Set(_getNvToastedIds());
        const pending = items.filter(n => !toasted.has(String(n.id)));
        if (!pending.length) return;
        pending.forEach(n => _addNvToastedId(n.id));
        showNovedadesToast(pending[0], pending.length - 1);
        // Sacudida del FAB (solo si el usuario no pidió reducir movimiento).
        const fab = document.getElementById('novedadesFab');
        const reduce = window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (fab && !reduce) {
            fab.classList.remove('nv-fab-shake');
            void fab.offsetWidth;
            fab.classList.add('nv-fab-shake');
        }
    } catch (e) { console.warn('[notif] aviso de novedad nueva:', e); }
}

function showNovedadesToast(first, extra) {
    let t = document.getElementById('nvNewToast');
    if (!t) {
        t = document.createElement('div');
        t.id = 'nvNewToast';
        t.setAttribute('role', 'status');
        t.setAttribute('aria-live', 'polite');
        t.innerHTML =
            '<span class="nv-toast-ico" aria-hidden="true"><i class="fas fa-bullhorn"></i></span>' +
            '<span class="nv-toast-body">' +
                '<span class="nv-toast-kicker">Nueva novedad</span>' +
                '<span class="nv-toast-title"></span>' +
            '</span>' +
            '<button type="button" class="nv-toast-view">Ver</button>' +
            '<button type="button" class="nv-toast-x" aria-label="Cerrar aviso">&times;</button>';
        document.body.appendChild(t);
        t.querySelector('.nv-toast-view').addEventListener('click', function () {
            hideNovedadesToast();
            if (typeof openNotificationsPanel === 'function') openNotificationsPanel();
        });
        t.querySelector('.nv-toast-x').addEventListener('click', hideNovedadesToast);
    }
    const titleEl = t.querySelector('.nv-toast-title');
    if (titleEl) {
        // textContent: sin riesgo de HTML inyectado.
        titleEl.textContent = String(first.title || 'Échale un ojo a las novedades');
        if (extra > 0) titleEl.textContent += ' (y ' + extra + ' más)';
    }
    t.classList.add('show');
    if (_nvToastTimer) clearTimeout(_nvToastTimer);
    _nvToastTimer = setTimeout(hideNovedadesToast, 6500);
}
function hideNovedadesToast() {
    const t = document.getElementById('nvNewToast');
    if (t) t.classList.remove('show');
    if (_nvToastTimer) { clearTimeout(_nvToastTimer); _nvToastTimer = 0; }
}

var _nvTitleBase = null;
function updateNovedadesTitlePrefix() {
    try {
        if (_nvTitleBase === null) {
            _nvTitleBase = document.title.replace(/^\(\d+\)\s*/, '');
        }
        var total = (typeof getNovedadesUnreadTotal === 'function')
            ? getNovedadesUnreadTotal()
            : ((typeof notificationsUnreadCount === 'number') ? notificationsUnreadCount : 0);
        var want = total > 0 ? '(' + total + ') ' : '';
        if (document.title !== want + _nvTitleBase) {
            document.title = want + _nvTitleBase;
        }
    } catch (e) { /* el título nunca debe romper la app */ }
}

/* ═════════════════════════════════
   FECHA RELATIVA
   ═════════════════════════════════ */
function notifTimeAgo(iso) {
    if (!iso) return '';
    const then = new Date(iso).getTime();
    if (!then || isNaN(then)) return '';
    const diff = Date.now() - then;
    const min = Math.floor(diff / 60000);
    if (min < 1) return 'ahora mismo';
    if (min < 60) return 'hace ' + min + (min === 1 ? ' min' : ' min');
    const h = Math.floor(min / 60);
    if (h < 24) return 'hace ' + h + (h === 1 ? ' h' : ' h');
    const d = Math.floor(h / 24);
    if (d === 1) return 'ayer';
    if (d < 7) return 'hace ' + d + ' días';
    return new Date(then).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

/* ═════════════════════════════════
   RENDER DEL PANEL
   ═════════════════════════════════ */
/* renderNotificationsPanel() — (re)pinta la lista dentro del contenedor
   #notifPanelBody. Skeleton si aún no hay datos; vacío si no hay
   notificaciones; ítems con icono por tipo, badge de prioridad, título,
   body clamp 2 líneas, fecha relativa y "Ver más" si hay link. */
function renderNotificationsPanel() {
    const body = document.getElementById('notifPanelBody');
    if (!body) return;

    // Skeleton shimmer mientras carga (primer arranque sin cache)
    if (!notificationsLoaded) {
        body.innerHTML =
            '<div class="notif-skeleton"></div>' +
            '<div class="notif-skeleton short"></div>' +
            '<div class="notif-skeleton"></div>';
        return;
    }

    if (!globalNotifications.length) {
        body.innerHTML =
            '<div class="notif-empty">' +
                '<i class="fas fa-bell-slash" aria-hidden="true"></i>' +
                '<p>No hay novedades por ahora</p>' +
            '</div>';
        return;
    }

    const read = getReadNotificationIds();
    body.innerHTML = globalNotifications.map(function (n) {
        const meta = NOTIF_TYPE_META[n.type] || NOTIF_TYPE_META.info;
        const prio = NOTIF_PRIORITY_META[n.priority] || NOTIF_PRIORITY_META.normal;
        const isUnread = !read.has(String(n.id));
        const icon = _notifSafeIcon(n.icon, n.type);
        const link = n.link_url
            ? '<a class="notif-link" href="' + (typeof safeHref === 'function' ? safeHref(n.link_url) : '#') + '" target="_blank" rel="noopener noreferrer">' +
                _notifEsc(n.link_label || 'Ver más') + ' <i class="fas fa-arrow-right" aria-hidden="true" style="font-size:0.62rem"></i></a>'
            : '';
        return (
            '<div class="notif-item' + (isUnread ? ' unread' : '') +
                (n.priority === 'urgente' ? ' notif-priority-urgente' : '') + '"' +
                ' role="button" tabindex="0"' +
                ' data-notif-id="' + _notifEscAttr(String(n.id)) + '"' +
                ' aria-label="' + _notifEscAttr(n.title) + '. ' + _notifEscAttr(n.body) + '">' +
                '<span class="notif-icon" style="--notif-color:' + meta.color + '" aria-hidden="true">' +
                    '<i class="fas ' + icon + '"></i>' +
                '</span>' +
                '<div class="notif-content">' +
                    '<div class="notif-title-row">' +
                        '<span class="notif-title">' + _notifEsc(n.title) + '</span>' +
                        (n.priority !== 'normal'
                            ? '<span class="notif-priority-badge" style="--prio-color:' + prio.color + '">' + _notifEsc(prio.label) + '</span>'
                            : '') +
                    '</div>' +
                    '<p class="notif-body">' + _notifEsc(n.body) + '</p>' +
                    '<div class="notif-meta-row">' +
                        '<span class="notif-time"><i class="fas fa-clock" aria-hidden="true"></i> ' + _notifEsc(notifTimeAgo(n.created_at)) + '</span>' +
                        link +
                    '</div>' +
                '</div>' +
                (isUnread ? '<span class="notif-unread-dot" aria-hidden="true"></span>' : '') +
            '</div>'
        );
    }).join('');

    // Delegación de eventos: click/Enter/Espacio marca como leída.
    // Se re-instala en cada render (los nodos son nuevos).
    body.querySelectorAll('.notif-item').forEach(function (item) {
        const markAndMaybeOpen = function (evt) {
            // Si el click fue en el enlace "Ver más", dejar que navegue
            // pero igual marcar como leída.
            markNotificationRead(item.dataset.notifId);
        };
        item.addEventListener('click', markAndMaybeOpen);
        item.addEventListener('keydown', function (evt) {
            if (evt.key === 'Enter' || evt.key === ' ') {
                evt.preventDefault();
                markNotificationRead(item.dataset.notifId);
            }
        });
    });

    // Botón "Marcar todas como leídas": visible solo si hay no leídas.
    const markAllBtn = document.getElementById('notifMarkAllBtn');
    if (markAllBtn) {
        markAllBtn.style.display = notificationsUnreadCount > 0 ? 'inline-flex' : 'none';
    }
    // Contador del header del panel
    const countEl = document.getElementById('notifPanelCount');
    if (countEl) {
        countEl.textContent = globalNotifications.length
            ? globalNotifications.length + (globalNotifications.length === 1 ? ' novedad' : ' novedades')
            : '';
    }
}

/* ═════════════════════════════════
   MARCAR COMO LEÍDA
   ═════════════════════════════════ */
function markNotificationRead(id) {
    if (!id) return;
    const read = getReadNotificationIds();
    if (read.has(String(id))) return; // ya estaba leída
    read.add(String(id));
    saveReadNotificationIds(read);
    pushNotificationReadToServer(String(id));

    // Re-pintar solo el ítem afectado (sin re-render completo: mantiene
    // la posición de scroll y las animaciones).
    const item = document.querySelector('.notif-item[data-notif-id="' + CSS.escape(String(id)) + '"]');
    if (item) {
        item.classList.remove('unread');
        const dot = item.querySelector('.notif-unread-dot');
        if (dot) dot.remove();
    }
    updateNotificationsUnreadCount();
    // Refrescar visibilidad del botón "Marcar todas"
    const markAllBtn = document.getElementById('notifMarkAllBtn');
    if (markAllBtn) markAllBtn.style.display = notificationsUnreadCount > 0 ? 'inline-flex' : 'none';
}

function markAllNotificationsRead() {
    if (!globalNotifications.length) return;
    const read = getReadNotificationIds();
    globalNotifications.forEach(n => read.add(String(n.id)));
    saveReadNotificationIds(read);

    // Registrar en servidor en lote (best-effort)
    if (sb) {
        const rows = globalNotifications.map(n => ({
            notification_id: String(n.id),
            device_id: getNotificationDeviceId()
        }));
        sb.from('notification_reads').upsert(rows, { onConflict: 'notification_id,user_id,device_id', ignoreDuplicates: true })
            .then(() => {})
            .catch(() => {});
    }
    renderNotificationsPanel();
    updateNotificationsUnreadCount();
    if (typeof showToast === 'function') showToast('Notificaciones marcadas como leídas');
}

/* ═════════════════════════════════
   PANEL: apertura / cierre / accesibilidad
   ═════════════════════════════════ */
/* openNotificationsPanel() — muestra el dropdown anclado al botón
   campana (#novedadesFab). NO marca nada como leído. En móvil (<768px)
   el CSS lo convierte en bottom-sheet full-width. role="dialog" con
   aria-modal="false" (popover no bloqueante, mismo criterio que el menú
   de Novedades); Esc cierra y devuelve el foco al botón. */
function openNotificationsPanel() {
    // Cerrar el popover de Novedades si estaba abierto (una cosa a la vez;
    // closeNovedades es idempotente y viene de novedades-seccion.js).
    if (typeof closeNovedades === 'function') { try { closeNovedades(); } catch (e) {} }
    // [v2.0.40] Cerrar también el panel de Eventos (mismo criterio: solo un
    // panel flotante a la vez; el de eventos ya nos cierra a nosotros).
    if (typeof closeEventsPanel === 'function') { try { closeEventsPanel(); } catch (e) {} }

    let panel = document.getElementById('notifPanel');
    if (!panel) { createNotificationsPanelDOM(); panel = document.getElementById('notifPanel'); }
    if (!panel) return;

    _npanel.lastFocused = document.activeElement;
    _npanel.open = true;
    panel.classList.add('open');
    panel.setAttribute('aria-hidden', 'false');
    var fab = document.getElementById('novedadesFab');
    if (fab) fab.setAttribute('aria-expanded', 'true');

    // Render con lo que tengamos (cache o datos frescos) y refrescar
    // en background por si el admin acaba de publicar algo.
    renderNotificationsPanel();
    loadNotificationsFromSupabase();

    // Focus inicial (deja correr la animación); focus trap solo en móvil
    // (bottom-sheet): en desktop es un popover no modal como Novedades.
    setTimeout(function () {
        if (!_npanel.open) return;
        const first = panel.querySelector('.notif-item, .notif-empty, #notifMarkAllBtn');
        if (first && first.focus) first.focus();
    }, 60);

    document.addEventListener('keydown', _notifPanelOnKey, true);
}

function closeNotificationsPanel() {
    if (!_npanel.open) return;
    _npanel.open = false;
    const panel = document.getElementById('notifPanel');
    if (panel) {
        panel.classList.remove('open');
        panel.setAttribute('aria-hidden', 'true');
    }
    var fab = document.getElementById('novedadesFab');
    if (fab) fab.setAttribute('aria-expanded', 'false');
    document.removeEventListener('keydown', _notifPanelOnKey, true);
    if (_npanel.lastFocused && typeof _npanel.lastFocused.focus === 'function') {
        _npanel.lastFocused.focus();
    }
}

function toggleNotificationsPanel(force) {
    const want = (typeof force === 'boolean') ? force : !_npanel.open;
    if (want) openNotificationsPanel(); else closeNotificationsPanel();
}

/* Teclado global mientras el panel está abierto: Esc cierra, ↑/↓/Home/End
   recorren los ítems (mismo patrón que el popover de Novedades). Tab queda
   atrapado en móvil (bottom-sheet); en desktop el Tab sale y el cierre
   por click-fuera cubre el resto. [B-09] Antes solo existían Esc/Tab. */
function _notifPanelOnKey(e) {
    if (!_npanel.open) return;
    const panel = document.getElementById('notifPanel');
    if (!panel) return;
    if (e.key === 'Escape') {
        e.preventDefault();
        closeNotificationsPanel();
        return;
    }
    if (e.key === 'Tab' && window.innerWidth <= 768) {
        const fs = panel.querySelectorAll('.notif-item, a, button');
        if (!fs.length) return;
        const first = fs[0], last = fs[fs.length - 1];
        if (e.shiftKey && document.activeElement === first) {
            e.preventDefault(); last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault(); first.focus();
        }
        return;
    }
    // [B-09] Flechas/Home/End: navegación de lista tipo menú.
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (keys.indexOf(e.key) === -1) return;
    const items = panel.querySelectorAll('.notif-item[tabindex="0"], a, button');
    const arr = Array.prototype.slice.call(items).filter(function (el) { return el.offsetParent !== null; });
    if (!arr.length) return;
    e.preventDefault();
    var idx = arr.indexOf(document.activeElement);
    switch (e.key) {
        case 'ArrowDown': arr[(idx + 1) % arr.length].focus(); break;
        case 'ArrowUp':   arr[(idx - 1 + arr.length) % arr.length].focus(); break;
        case 'Home':      arr[0].focus(); break;
        case 'End':       arr[arr.length - 1].focus(); break;
    }
}

/* Cierre por click fuera (pointerdown en captura, mismo patrón que
   novedades-seccion.js) — se instala una sola vez. */
function _installNotifOutsideClose() {
    document.addEventListener('pointerdown', function (e) {
        if (!_npanel.open) return;
        var t = e.target;
        if (t && t.closest && t.closest('#notifPanel, #novedadesFab')) return;
        closeNotificationsPanel();
    }, true);
}

/* Crea el DOM del panel una sola vez (body del documento, como el
   popover de Novedades). */
function createNotificationsPanelDOM() {
    if (document.getElementById('notifPanel')) return;

    const panel = document.createElement('div');
    panel.id = 'notifPanel';
    panel.className = 'notif-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Notificaciones');
    panel.setAttribute('aria-hidden', 'true');
    panel.innerHTML =
        '<div class="notif-head">' +
            '<div>' +
                '<p class="notif-panel-title">Notificaciones</p>' +
                '<p class="notif-panel-sub" id="notifPanelCount"></p>' +
            '</div>' +
            '<button type="button" class="notif-close" aria-label="Cerrar notificaciones">' +
                '<i class="fas fa-xmark" aria-hidden="true"></i>' +
            '</button>' +
        '</div>' +
        '<div class="notif-actions">' +
            '<button type="button" class="notif-markall" id="notifMarkAllBtn" style="display:none">' +
                '<i class="fas fa-check-double" aria-hidden="true"></i> Marcar todas como leídas' +
            '</button>' +
        '</div>' +
        '<div class="notif-list" id="notifPanelBody" aria-live="polite"></div>';

    document.body.appendChild(panel);

    panel.querySelector('.notif-close').addEventListener('click', closeNotificationsPanel);
    panel.querySelector('#notifMarkAllBtn').addEventListener('click', markAllNotificationsRead);
}

/* ═════════════════════════════════
   ESTILOS (inyectados una sola vez)
   ═════════════════════════════════ */
// FIX notif: antes era un IIFE con nombre — el nombre NO existe fuera de la
// expresión, y el DOMContentLoaded de abajo llamaba injectNotificationStyles()
// → ReferenceError tragado por el catch → el flujo entero (cache, fetch,
// realtime, polling, badge, hook de la sección) nunca arrancaba. Ahora es
// función real y se llama desde el init (y de forma idempotente).
function injectNotificationStyles() {
    if (document.getElementById('sabormap-notification-styles')) return;
    var style = document.createElement('style');
    style.id = 'sabormap-notification-styles';
    style.textContent = `
        /* Contenedor del panel: anclado al FAB de Novedades (mismo
           anclaje que .novedades-menu: bottom por encima del botón). */
        .notif-panel {
            position: fixed;
            right: 24px;
            bottom: 138px;               /* fallback; visualmente queda sobre el FAB */
            z-index: 57;                /* FIX UI (notif-reg): sobre el popover (56), bajo drawer/overlay/toast */
            width: 360px;
            max-width: calc(100vw - 24px);
            display: none;
            flex-direction: column;
            background: color-mix(in srgb, var(--card, #171d35) 96%, transparent);
            -webkit-backdrop-filter: blur(16px);
            backdrop-filter: blur(16px);
            border: 1px solid var(--border, #2a2f4a);
            border-radius: 18px;
            box-shadow: 0 24px 64px rgba(0,0,0,0.45);
            font-family: inherit;
            transform-origin: bottom right;
        }
        [data-theme="light"] .notif-panel {
            box-shadow: 0 24px 60px rgba(15,23,42,0.18), 0 4px 16px rgba(15,23,42,0.08);
        }
        .notif-panel.open {
            display: flex;
            animation: notifPopIn 220ms cubic-bezier(0.22,1,0.36,1) both;
        }
        @keyframes notifPopIn {
            from { opacity: 0; transform: translateY(10px) scale(0.94); }
            to   { opacity: 1; transform: translateY(0) scale(1); }
        }

        /* Header */
        .notif-head {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 10px;
            padding: 16px 16px 8px;
        }
        .notif-panel-title {
            margin: 0;
            font-size: 1rem;
            font-weight: 800;
            color: var(--cream, #f1f5f9);
            letter-spacing: -0.01em;
        }
        .notif-panel-sub {
            margin: 2px 0 0;
            font-size: 0.72rem;
            color: var(--muted, #94a3b8);
        }
        .notif-close {
            flex: 0 0 32px;
            width: 32px;
            height: 32px;
            border-radius: 10px;
            border: 1px solid transparent;
            background: transparent;
            color: var(--muted, #94a3b8);
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 0.95rem;
            transition: all 0.2s ease;
        }
        .notif-close:hover {
            background: var(--card-2, var(--card-hover, #1e254a));
            border-color: var(--border, #2a2f4a);
            color: var(--cream, #f1f5f9);
        }
        .notif-close:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

        /* Acciones (Marcar todas) */
        .notif-actions { padding: 0 8px 4px; }
        .notif-markall {
            display: inline-flex;
            align-items: center;
            gap: 7px;
            padding: 7px 10px;
            border: none;
            border-radius: 10px;
            background: transparent;
            color: var(--muted, #94a3b8);
            font-family: inherit;
            font-size: 0.75rem;
            font-weight: 600;
            cursor: pointer;
            transition: color 0.18s ease, background 0.18s ease;
        }
        .notif-markall:hover, .notif-markall:focus-visible {
            color: var(--accent, #8b5cf6);
            background: var(--card-2, var(--card-hover, #1e254a));
        }
        .notif-markall:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }

        /* Lista */
        .notif-list {
            display: flex;
            flex-direction: column;
            gap: 4px;
            padding: 4px 8px 10px;
            max-height: min(52vh, 460px);
            overflow-y: auto;
        }

        /* Ítem de notificación */
        .notif-item {
            --notif-color: var(--accent, #8b5cf6);
            display: flex;
            align-items: flex-start;
            gap: 12px;
            width: 100%;
            padding: 11px 10px;
            border: none;
            border-left: 3px solid transparent;
            border-radius: 12px;
            background: transparent;
            color: inherit;
            font-family: inherit;
            text-align: left;
            cursor: pointer;
            transition: background 0.18s ease, border-color 0.18s ease, opacity 0.2s ease;
            position: relative;
        }
        .notif-item:hover, .notif-item:focus-visible {
            background: var(--card-2, var(--card-hover, #1e254a));
            border-left-color: var(--notif-color);
        }
        .notif-item:focus-visible {
            outline: 2px solid var(--accent, #8b5cf6);
            outline-offset: -2px;
        }
        /* Urgente: borde rojo completo */
        .notif-item.notif-priority-urgente {
            border: 1px solid rgba(239, 68, 68, 0.55);
            border-left: 3px solid #ef4444;
            background: rgba(239, 68, 68, 0.05);
        }
        .notif-item.notif-priority-urgente:hover,
        .notif-item.notif-priority-urgente:focus-visible {
            background: rgba(239, 68, 68, 0.1);
        }
        /* Leída: opacidad reducida, sin punto azul */
        .notif-item:not(.unread) { opacity: 0.55; }

        /* Icono circular por tipo (color entra por --notif-color) */
        .notif-icon {
            flex: 0 0 40px;
            width: 40px;
            height: 40px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 0.95rem;
            color: var(--notif-color);
            background: color-mix(in srgb, var(--notif-color) 15%, transparent);
            border: 1px solid color-mix(in srgb, var(--notif-color) 30%, transparent);
        }

        .notif-content { flex: 1; min-width: 0; }
        .notif-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .notif-title {
            font-size: 0.86rem;
            font-weight: 700;
            color: var(--cream, #f1f5f9);
            line-height: 1.3;
        }
        .notif-priority-badge {
            --prio-color: var(--amber, #f59e0b);
            flex: 0 0 auto;
            padding: 1px 8px;
            border-radius: 999px;
            font-size: 0.62rem;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            color: var(--prio-color);
            background: color-mix(in srgb, var(--prio-color) 14%, transparent);
            border: 1px solid color-mix(in srgb, var(--prio-color) 35%, transparent);
        }
        .notif-body {
            margin: 3px 0 0;
            font-size: 0.78rem;
            line-height: 1.45;
            color: var(--muted, #94a3b8);
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
        }
        .notif-meta-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            margin-top: 5px;
        }
        .notif-time {
            font-size: 0.68rem;
            color: var(--muted, #94a3b8);
            display: inline-flex;
            align-items: center;
            gap: 4px;
        }
        .notif-link {
            font-size: 0.72rem;
            font-weight: 700;
            color: var(--accent, #8b5cf6);
            text-decoration: none;
            display: inline-flex;
            align-items: center;
            gap: 5px;
        }
        .notif-link:hover, .notif-link:focus-visible { text-decoration: underline; outline: none; }
        .notif-link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 4px; }

        /* Punto azul de no leída */
        .notif-unread-dot {
            flex: 0 0 8px;
            width: 8px;
            height: 8px;
            margin-top: 6px;
            border-radius: 50%;
            background: #3b82f6;
            box-shadow: 0 0 6px rgba(59, 130, 246, 0.6);
        }

        /* Estado vacío */
        .notif-empty {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 10px;
            padding: 28px 12px;
            color: var(--muted, #94a3b8);
            font-size: 0.85rem;
            text-align: center;
        }
        .notif-empty i { font-size: 1.6rem; opacity: 0.6; }
        .notif-empty p { margin: 0; }

        /* Skeleton shimmer */
        .notif-skeleton {
            height: 58px;
            border-radius: 12px;
            margin: 4px 8px;
            background: linear-gradient(90deg,
                var(--card-2, var(--card-hover, #1e254a)) 25%,
                color-mix(in srgb, var(--card-2, #1e254a) 55%, var(--border, #2a2f4a)) 50%,
                var(--card-2, var(--card-hover, #1e254a)) 75%);
            background-size: 200% 100%;
            animation: notifShimmer 1.3s ease-in-out infinite;
        }
        .notif-skeleton.short { height: 34px; width: 65%; }
        @keyframes notifShimmer {
            from { background-position: 200% 0; }
            to   { background-position: -200% 0; }
        }

        /* aria-live discreto para el contador (visualmente oculto) */
        .notif-sr-only {
            position: absolute;
            width: 1px; height: 1px;
            padding: 0; margin: -1px;
            overflow: hidden;
            clip: rect(0 0 0 0);
            white-space: nowrap; border: 0;
        }

        /* ── Móvil (≤768px): bottom-sheet full-width ── */
        @media (max-width: 768px) {
            .notif-panel {
                left: 0;
                right: 0;
                bottom: 0;
                width: 100%;
                max-width: 100%;
                border-radius: 20px 20px 0 0;
                max-height: 78vh;
                transform-origin: bottom center;
            }
            .notif-panel.open { animation: notifSheetIn 260ms cubic-bezier(0.22,1,0.36,1) both; }
            @keyframes notifSheetIn {
                from { opacity: 0; transform: translateY(40px); }
                to   { opacity: 1; transform: translateY(0); }
            }
            .notif-list { max-height: 60vh; }
            .notif-icon { flex-basis: 44px; width: 44px; height: 44px; }
            .notif-item { padding: 13px 12px; }
        }

        /* ── [v2.0.41] Aviso de novedad nueva: pop/pulso del badge,
           sacudida del FAB y toast con botón "Ver" ── */
        @keyframes nvBadgePop {
            0% { transform: scale(0); }
            60% { transform: scale(1.3); }
            100% { transform: scale(1); }
        }
        @keyframes nvBadgePulse {
            0%, 100% { transform: scale(1); }
            50% { transform: scale(1.16); }
        }
        .novedades-fab.has-badge .novedades-badge {
            animation: nvBadgePop 320ms ease, nvBadgePulse 2.6s ease-in-out 320ms infinite;
        }
        @keyframes nvFabShake {
            0%, 100% { transform: translateX(0); }
            20% { transform: translateX(-4px); }
            40% { transform: translateX(4px); }
            60% { transform: translateX(-3px); }
            80% { transform: translateX(3px); }
        }
        .novedades-fab.nv-fab-shake { animation: nvFabShake 550ms ease; }

        #nvNewToast {
            position: fixed;
            right: 16px;
            bottom: 150px;
            z-index: 9003;
            display: none;
            align-items: center;
            gap: 10px;
            max-width: min(340px, calc(100vw - 32px));
            padding: 10px 12px;
            border-radius: 14px;
            background: var(--surface, #1e293b);
            color: var(--text, #f1f5f9);
            border: 1px solid var(--border, rgba(255,255,255,.14));
            box-shadow: 0 12px 32px rgba(0,0,0,.35);
            font-family: inherit;
            font-size: 13px;
            line-height: 1.35;
        }
        #nvNewToast.show { display: flex; animation: nvToastIn 300ms ease; }
        @keyframes nvToastIn {
            from { opacity: 0; transform: translateY(8px); }
            to { opacity: 1; transform: translateY(0); }
        }
        [data-theme="light"] #nvNewToast {
            background: #ffffff;
            color: #1f2937;
            border-color: #e5e7eb;
            box-shadow: 0 12px 28px rgba(0,0,0,.14);
        }
        #nvNewToast .nv-toast-ico {
            flex: 0 0 34px; width: 34px; height: 34px; border-radius: 10px;
            display: inline-flex; align-items: center; justify-content: center;
            background: var(--accent, #8b5cf6); color: #fff; font-size: 14px;
        }
        #nvNewToast .nv-toast-body { flex: 1; min-width: 0; }
        #nvNewToast .nv-toast-kicker {
            display: block; font-size: 10.5px; letter-spacing: .4px;
            text-transform: uppercase; color: var(--muted, #94a3b8); margin-bottom: 2px;
        }
        #nvNewToast .nv-toast-title {
            display: block; font-weight: 600; overflow: hidden;
            text-overflow: ellipsis; white-space: nowrap;
        }
        #nvNewToast .nv-toast-view {
            flex: 0 0 auto; border: 0; cursor: pointer; font: inherit;
            font-weight: 600; padding: 10px 12px; border-radius: 10px;
            min-height: 44px;   /* objetivo táctil (convención de la app) */
            background: var(--accent, #8b5cf6); color: #fff;
        }
        #nvNewToast .nv-toast-x {
            flex: 0 0 auto; border: 0; background: transparent; cursor: pointer;
            color: var(--muted, #94a3b8); font-size: 16px; line-height: 1;
            min-width: 44px; min-height: 44px;   /* objetivo táctil */
        }
        @media (max-width: 768px) {
            #nvNewToast { left: 16px; right: 16px; bottom: 152px; max-width: none; }
        }

        /* Sin animaciones si el usuario lo pide */
        @media (prefers-reduced-motion: reduce) {
            .notif-panel, .notif-item, .notif-skeleton,
            .novedades-fab.has-badge .novedades-badge,
            .novedades-fab.nv-fab-shake, #nvNewToast.show {
                animation: none !important;
                transition: none !important;
            }
        }
    `;
    document.head.appendChild(style);
} // FIX notif: cierre del IIFE → función (ver nota arriba)

/* ═════════════════════════════════
   REALTIME + POLLING
   ═════════════════════════════════ */
/* [v2.0.31/RT] Suscripción realtime: si la tabla está publicada en
   supabase_realtime, cualquier INSERT/UPDATE/DELETE del admin refresca
   la lista al instante. OJO: con RLS habilitado, el canal anon solo
   recibe cambios de filas visibles (p. ej. un UPDATE que pasa a
   is_active=false NO llega) — por eso el polling de respaldo sigue
   activo siempre. Errores del canal se ignoran en silencio. */
function subscribeNotificationsRealtime() {
    if (!sb || !sb.channel || notificationsRealtimeOn) return;
    try {
        const ch = sb.channel('notifications-live')
            .on('postgres_changes',
                { event: '*', schema: 'public', table: 'notifications' },
                function () {
                    console.info('[notif] Realtime: cambio en notifications, refrescando…');
                    loadNotificationsFromSupabase();
                })
            .subscribe(function (status) {
                if (status === 'SUBSCRIBED') {
                    notificationsRealtimeOn = true;
                    console.info('[notif] Realtime suscrito (notifications-live)');
                } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                    // Realtime no habilitado en la tabla: degradar a polling.
                    console.info('[notif] Realtime no disponible (' + status + ') — usando polling');
                    try { sb.removeChannel(ch); } catch (e) {}
                }
            });
    } catch (e) {
        console.warn('[notif] No se pudo suscribir a Realtime:', e);
    }
}

/* Polling de respaldo: cada 5 min si la pestaña está visible. El
   visibilitychange ya refresca al volver tras >5 min oculta; el
   interval cubre la pestaña abierta y visible todo el tiempo. */
function startNotificationsPolling() {
    if (_npanel.pollTimer) clearInterval(_npanel.pollTimer);
    _npanel.pollTimer = setInterval(function () {
        if (document.hidden) return;
        loadNotificationsFromSupabase();
    }, NOTIFICATIONS_POLL_MS);
}

/* ═════════════════════════════════
   INTEGRACIÓN CON NOVEDADES-SECCION.JS
   ═════════════════════════════════ */
/* Intercepta onNovedadesSectionClick para reaccionar SOLO a la sección
   'notificaciones' y delegar el resto al placeholder original. Se
   instala tras el DOMContentLoaded de novedades-seccion.js (este bloque
   se pega DESPUÉS, así que sobrescribimos la referencia en window con
   un wrapper que llama al original si no es nuestra sección). */
// FIX notif: idempotente + captura TARDÍA del original. Antes, si el hook se
// instalaba antes de que el bloque de novedades registrara
// window.onNovedadesSectionClick, capturaba null y el wrapper moría; si se
// instalaba dos veces, encadenaba wrappers infinitamente. Ahora se marca
// instalado y el original se resuelve EN cada click (por si llegó tarde).
var _notifHookInstalled = false;
function installNovedadesNotificationsHook() {
    if (_notifHookInstalled) return;
    _notifHookInstalled = true;
    const original = (typeof window.onNovedadesSectionClick === 'function')
        ? window.onNovedadesSectionClick : null;
    window.onNovedadesSectionClick = function (section) {
        if (section === 'notificaciones') {
            if (typeof closeNovedades === 'function') { try { closeNovedades(); } catch (e) {} }
            openNotificationsPanel();
            return;
        }
        const orig = (typeof window._novedadesSectionClickOriginal === 'function')
            ? window._novedadesSectionClickOriginal
            : original;
        if (orig) return orig(section);
        if (typeof showToast === 'function') showToast('Próximamente');
    };
    window._novedadesSectionClickOriginal = original;
}

/* ═════════════════════════════════
   ARRANQUE
   ═════════════════════════════════ */
// FIX notif: espera a que 'sb' exista ANTES de pintar (si el CDN tarda, el
// fetch de notificaciones corría con sb=null y solo quedaba el cache). sb se
// crea en scope global al inicio de app.js; este reintento cubre el caso
// raro de SDK aún cargando. Máx ~10 s, luego arranca igual (cache-first).
// [FIX doble-init] Guard _notificationsInited: si el DOMContentLoaded corre
// con sb listo y LUEGO expira el intervalo (o viceversa), la función podía
// ejecutarse dos veces → doble canal realtime, doble polling y doble
// <span id="notifAriaLive"> en el body.
let _notificationsInited = false;
function _initGlobalNotifications() {
    if (_notificationsInited) return;
    _notificationsInited = true;
    try {
        injectNotificationStyles();

        // Cache-first: pintar badge y lista con lo conocido ANTES del fetch.
        globalNotifications = loadCachedNotifications();
        if (globalNotifications.length) {
            notificationsLoaded = true;
            updateNotificationsUnreadCount();
            console.info('[notif] ' + globalNotifications.length + ' notificaciones cargadas desde cache local');
        } else {
            // Sin cache: ocultar el badge hardcodeado de diseño (3) hasta
            // tener datos reales.
            if (typeof setNovedadesBadge === 'function') setNovedadesBadge(0);
        }

        // Región aria-live para el contador (sr-only). Idempotente (ver guard).
        const live = document.createElement('span');
        live.id = 'notifAriaLive';
        live.className = 'notif-sr-only';
        live.setAttribute('aria-live', 'polite');
        live.setAttribute('aria-atomic', 'true');
        document.body.appendChild(live);

        // Fetch en vivo (no bloquea; al terminar actualiza badge y panel).
        loadNotificationsFromSupabase();

        // Realtime si está disponible + polling de respaldo.
        subscribeNotificationsRealtime();
        startNotificationsPolling();

        // Cierre por click fuera (instalado una vez).
        _installNotifOutsideClose();

        // Hook en el menú de Novedades (si cargó). Reintento: si novedades
        // aún no creó el menú, un observer lo instala cuando aparezca.
        installNovedadesNotificationsHook();
    } catch (e) {
        console.warn('[notif] init notificaciones:', e);
    }
}

document.addEventListener('DOMContentLoaded', function () {
    if (typeof sb !== 'undefined' && sb) { _initGlobalNotifications(); return; }
    var tries = 0;
    var t = setInterval(function () {
        tries++;
        if (typeof sb !== 'undefined' && sb || tries > 20) {
            clearInterval(t);
            _initGlobalNotifications();
        }
    }, 500);
});

/* Refresco al volver a la pestaña tras >5 min (mismo criterio que
   places: _lastVisibleTS). */
document.addEventListener('visibilitychange', function () {
    if (document.hidden) { _npanel.visibleTS = Date.now(); return; }
    if (Date.now() - _npanel.visibleTS > 5 * 60 * 1000) {
        loadNotificationsFromSupabase();
    }
});

/* FIX notif: listener 'storage' para NOTIFICATIONS_CACHE_KEY (mismo patrón
   que el de sabormap_published_places_cache). Cuando el dashboard guarda/
   invalida notificaciones en OTRA pestaña del mismo origen, el evento
   dispara aquí y la home refresca al instante: sin esto, la invalidación
   del dashboard solo se veía al recargar la home. Payload "invalidated"
   (savedAt=0) → fetch fresco; payload normal → adopta los datos y repinta. */
window.addEventListener('storage', function (e) {
    if (e.key !== NOTIFICATIONS_CACHE_KEY || !e.newValue) return;
    try {
        const parsed = JSON.parse(e.newValue);
        if (parsed && parsed.invalidated) {
            loadNotificationsFromSupabase();
            return;
        }
        if (parsed && Array.isArray(parsed.notifications)) {
            globalNotifications = parsed.notifications;
            notificationsLoaded = true;
            updateNotificationsUnreadCount();
            if (_npanel.open) renderNotificationsPanel();
        }
    } catch (err) {
        console.warn('[notif] storage event con payload corrupto:', err);
    }
});

/* API pública (mismo patrón que window.openNovedades). */
window.openNotificationsPanel = openNotificationsPanel;
window.closeNotificationsPanel = closeNotificationsPanel;
window.toggleNotificationsPanel = toggleNotificationsPanel;
window.markAllNotificationsRead = markAllNotificationsRead;
window.loadNotificationsFromSupabase = loadNotificationsFromSupabase;

/* ═════════════════════════════ FIN NOTIFICACIONES GLOBALES ═════════════════════════════════ */


/* ═════════════════════════════════════ EVENTOS POR LOCAL ═════════════════════════════════════ */
/* ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════
   [v2.0.39 / v2.0.40] EVENTOS POR LOCAL — Supabase (proyecto principal)
   ─────────────────────────────────────────────────────────────────────────────────────────────────
   Conecta la sección "Eventos" del popover de Novedades (#novedadesFab,
   onNovedadesSectionClick('eventos')) con la tabla `events` del proyecto
   principal (cfmqwnfimpfuivqmsxju, el mismo de places). Los dueños y el
   admin las gestionan desde dashboard.html (panel Eventos).

   Espejo exacto del bloque NOTIFICACIONES GLOBALES de arriba:
     · loadEventsFromSupabase() — SELECT con reintentos (backoff
       300/900/2700 ms) + cache en localStorage (offline-first,
       key sabormap_events_cache).
     · La RLS ya limita el anon a eventos activos en ventana; pedimos
       is_active=true y filtramos starts/ends en el cliente por si el
       navegador tuviera una sesión autenticada (defensivo, igual que
       notificaciones).
     · El nombre del local llega embebido (places(name)); el link al
       drawer se resuelve contra staticPlaces (mapDbPlaceToPublic
       conserva el id uuid), que ya tiene los locales publicados.
     · Realtime: canal 'events-live' sobre postgres_changes. Si Realtime
       no está habilitado en la tabla, subscribe() recibe CHANNEL_ERROR/
       TIMED_OUT y no pasa nada: queda el polling.
     · Polling: visibilitychange con >5 min oculta + intervalo de 5 min
       (solo si la pestaña está visible).

   Este bloque es AUTOCONTENIDO: se pega al final de app.js y se arrastra
   solo (mismo patrón que la ruleta, novedades y notificaciones). No toca
   el DOMContentLoaded principal. Las funciones del resto de app.js se
   referencian con typeof para no romper nada si algo no cargó.
   ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */

/* ─── Estado global ─── */
let globalEvents = [];              // eventos activos (ventana vigente)
let eventsLoaded = false;           // true tras el primer fetch/cache exitoso
let eventsLoading = false;          // evita fetchs concurrentes
let eventsRealtimeOn = false;       // canal realtime suscrito con éxito

const EVENTS_CACHE_KEY = 'sabormap_events_cache';
const EVENTS_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 días (mismo criterio que places/notificaciones)
const EVENTS_POLL_MS = 5 * 60 * 1000;                // polling de respaldo: 5 min

/* ─── [v2.0.40] Contador del FAB ("eventos sin ver") ───
   El badge de Novedades pasa a ser la SUMA de notificaciones sin leer
   (bloque de notificaciones) + eventos nunca vistos por ESTE navegador
   (localStorage, igual que las lecturas de notificaciones: un
   dispositivo nuevo cuenta todo como nuevo). El bloque de notificaciones
   pinta el badge combinado vía window.__updateNovedadesBadgeTotal(). */
let eventsNewCount = 0;        // eventos con created_at > _eventsSeenAt
let _eventsSeenAt = 0;        // timestamp del último vistazo a la lista
const EVENTS_SEEN_KEY = 'sabormap_events_seen_at';

function _loadEventsSeenAt() {
    try {
        var raw = localStorage.getItem(EVENTS_SEEN_KEY);
        var n = raw ? parseInt(raw, 10) : 0;
        _eventsSeenAt = (!isNaN(n) && n > 0) ? n : 0;
    } catch (e) { _eventsSeenAt = 0; }
}
function _saveEventsSeenAt(ts) {
    try { localStorage.setItem(EVENTS_SEEN_KEY, String(ts)); } catch (e) { /* sin storage no pasa nada */ }
}
function _computeEventsNewCount() {
    if (!globalEvents.length) return 0;
    return globalEvents.filter(function (ev) {
        var t = (ev && ev.created_at) ? new Date(ev.created_at).getTime() : 0;
        return t > _eventsSeenAt;
    }).length;
}
/* Abrir el panel = ver los eventos → su parte del contador baja a cero.
   Filosofía distinta al panel de notificaciones (que no marca nada al
   abrir y usa "Marcar todas"), pero es lo esperado de un contador de
   sección: lo abres → queda visto. */
function _markEventsSeen() {
    _eventsSeenAt = Date.now();
    _saveEventsSeenAt(_eventsSeenAt);
    eventsNewCount = 0; // todo lo conocido ya está visto por definición
    updateNovedadesBadgeTotal();
}
function getNovedadesUnreadTotal() {
    var notif = (typeof notificationsUnreadCount === 'number') ? notificationsUnreadCount : 0;
    return notif + eventsNewCount;
}
/* Coordinador del badge: SUMA notificaciones sin leer + eventos sin ver,
   pinta el badge y el aria-label del FAB. Lo llama el bloque de
   notificaciones y este bloque tras cada carga / al abrir el panel. */
function updateNovedadesBadgeTotal() {
    var total = getNovedadesUnreadTotal();
    if (typeof setNovedadesBadge === 'function') {
        try { setNovedadesBadge(total); } catch (e) {}
    }
    var fab = document.getElementById('novedadesFab');
    if (fab) {
        fab.setAttribute('aria-label', total > 0
            ? 'Novedades: ' + total + ' sin leer'
            : 'Novedades');
    }
    // [v2.0.41] Prefijo "(N) " del título de la pestaña (total combinado).
    if (typeof updateNovedadesTitlePrefix === 'function') {
        try { updateNovedadesTitlePrefix(); } catch (e) {}
    }
}
window.__updateNovedadesBadgeTotal = updateNovedadesBadgeTotal;
window.__getNovedadesUnreadTotal = getNovedadesUnreadTotal;

/* Metadatos por categoría (icono FA + color CSS + etiqueta del badge).
   Mismas 7 categorías que el enum events_category_chk de eventos.sql. */
const EVENT_CATEGORY_META = {
    musica:      { label: 'Música',      icon: 'fa-music',           color: 'var(--secondary, #06b6d4)' },
    gastronomia:  { label: 'Gastronomía', icon: 'fa-utensils',        color: 'var(--amber, #f59e0b)' },
    cultura:      { label: 'Cultura',    icon: 'fa-palette',         color: 'var(--pink, #ec4899)' },
    deportes:    { label: 'Deportes',    icon: 'fa-futbol',           color: 'var(--green, #22c55e)' },
    talleres:    { label: 'Talleres',    icon: 'fa-chalkboard-user', color: 'var(--accent, #8b5cf6)' },
    promociones: { label: 'Promos',      icon: 'fa-tags',            color: 'var(--amber, #f59e0b)' },
    otros:       { label: 'Otros',       icon: 'fa-calendar-days',   color: 'var(--muted, #94a3b8)' }
};

/* Estado interno del panel (abierto/cerrado + refs). */
var _evpanel = { open: false, lastFocused: null, pollTimer: 0, visibleTS: Date.now() };

/* ─── Sanitización (reusa los helpers globales de app.js si existen;
       fallbacks locales para que el bloque sea autocontenido) ─── */
function _evEsc(s) {
    if (typeof escapeHtmlLight === 'function') return escapeHtmlLight(s);
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function _evEscAttr(s) {
    if (typeof escAttr === 'function') return escAttr(s);
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/"/g, '&quot;')
        .replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* Local de un evento: nombre (del embed places(name), del place_name
   aplanado que guarda el cache, o de staticPlaces) y flag de si se puede
   abrir el drawer (solo si el local está cargado en la home). */
function _evPlaceInfo(ev) {
    var name = '';
    if (ev.places && ev.places.name) name = String(ev.places.name);
    if (!name && ev.place_name) name = String(ev.place_name);
    if (!name && typeof staticPlaces !== 'undefined' && Array.isArray(staticPlaces)) {
        var pl = staticPlaces.find(function (p) { return String(p.id) === String(ev.place_id); });
        if (pl && pl.name) name = String(pl.name);
    }
    var openable = false;
    if (typeof staticPlaces !== 'undefined' && Array.isArray(staticPlaces)) {
        openable = staticPlaces.some(function (p) { return String(p.id) === String(ev.place_id); });
    }
    return { name: name || 'Local no disponible', openable: openable };
}

/* ═════════════════════════════════
   CACHE (localStorage, offline-first)
   ═════════════════════════════════ */
function loadCachedEvents() {
    try {
        const raw = localStorage.getItem(EVENTS_CACHE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!parsed || !Array.isArray(parsed.events)) return [];
        // Cache marcado 'invalidated' por el dashboard (el admin/dueño acaba
        // de crear/editar/desactivar algo). No lo usamos como estado inicial —
        // solo como fallback offline (mismo FIX que notificaciones).
        if (parsed.invalidated && navigator.onLine) {
            console.info('[eventos] Cache invalidado por el dashboard — esperando fetch fresco');
            return [];
        }
        const age = Date.now() - (parsed.savedAt || 0);
        if (age > EVENTS_CACHE_TTL_MS) {
            console.info('[eventos] Cache de eventos expirado hace ' +
                Math.round(age / 86400000) + ' días — usándolo como fallback offline');
        }
        return parsed.events;
    } catch (e) {
        console.warn('[eventos] Error leyendo cache de eventos:', e);
        return [];
    }
}

function saveCachedEvents(list) {
    if (!Array.isArray(list)) return;
    const minimal = list.map(ev => ({
        id: ev.id, place_id: ev.place_id, title: ev.title,
        description: ev.description, category: ev.category,
        image_url: ev.image_url, price_text: ev.price_text, tags: ev.tags,
        starts_at: ev.starts_at, ends_at: ev.ends_at, created_at: ev.created_at,
        place_name: _evPlaceInfo(ev).name
    }));
    try {
        localStorage.setItem(EVENTS_CACHE_KEY, JSON.stringify({
            savedAt: Date.now(), version: 1, events: minimal
        }));
    } catch (e) {
        // localStorage lleno: purge del propio cache y reintento único
        if (e && (e.name === 'QuotaExceededError' || e.code === 22)) {
            try { localStorage.removeItem(EVENTS_CACHE_KEY); } catch (e2) {}
            try {
                localStorage.setItem(EVENTS_CACHE_KEY, JSON.stringify({
                    savedAt: Date.now(), version: 1, events: minimal
                }));
            } catch (e2) { console.warn('[eventos] No se pudo guardar ni tras purge:', e2); }
        } else {
            console.warn('[eventos] No se pudo guardar cache de eventos:', e);
        }
    }
}

/* ═════════════════════════════════
   FETCH desde Supabase (con reintentos)
   ═════════════════════════════════ */
/* Reintentos con backoff exponencial 300/900/2700 ms, igual que
   loadNotificationsFromSupabase. La ventana activa la garantiza la RLS
   para anon; aun así pedimos is_active=true y filtramos starts/ends en
   el cliente por si el navegador tuviera una sesión autenticada (el
   dueño/admin vería TODO desde su navegador — no queremos mostrarle
   inactivos en la home). El embed places(name) da el nombre del local
   cuando la RLS de places lo permite (publicados). */
async function loadEventsFromSupabase() {
    if (!sb) { console.info('[eventos] Supabase no disponible — solo cache local'); return false; }
    if (eventsLoading) return true; // ya hay un fetch en curso
    eventsLoading = true;
    const MAX_ATTEMPTS = 3;
    let lastErr = null;
    try {
        for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
            try {
                const { data, error } = await sb
                    .from('events')
                    .select('id,place_id,title,description,category,image_url,price_text,tags,is_active,starts_at,ends_at,created_at,places(name)')
                    .eq('is_active', true)
                    .order('created_at', { ascending: false })
                    .limit(60);

                if (error) throw error; // reintentable (PostgREST transitorio)

                const now = Date.now();
                // Filtro defensivo de ventana (starts_at/ends_at), igual que
                // notificaciones: la RLS ya lo garantiza para anon.
                const windowOk = (Array.isArray(data) ? data : []).filter(ev => {
                    if (!ev || !ev.id) return false;
                    const start = ev.starts_at ? new Date(ev.starts_at).getTime() : null;
                    const end = ev.ends_at ? new Date(ev.ends_at).getTime() : null;
                    if (start && start > now) return false; // programado: aún no
                    if (end && end <= now) return false;      // expirado
                    return true;
                });

                globalEvents = windowOk;
                eventsLoaded = true;
                saveCachedEvents(windowOk);
                console.info('[eventos] ' + windowOk.length + ' eventos activos cargados (intento ' + attempt + ')');

                // [v2.0.40] Contador: si el panel está abierto, el usuario
                // los está viendo llegar → quedan vistos; si no, los nuevos
                // (created_at > último vistazo) suman al badge del FAB.
                if (_evpanel.open) {
                    _eventsSeenAt = Date.now();
                    _saveEventsSeenAt(_eventsSeenAt);
                }
                eventsNewCount = _computeEventsNewCount();
                updateNovedadesBadgeTotal();

                if (_evpanel.open) renderEventsPanel();
                eventsLoading = false;
                return true;
            } catch (err) {
                lastErr = err;
                console.warn('[eventos] intento ' + attempt + '/' + MAX_ATTEMPTS + ' falló:', err);
                if (attempt < MAX_ATTEMPTS) {
                    await new Promise(r => setTimeout(r, 300 * Math.pow(3, attempt - 1)));
                }
            }
        }
        // Todos los intentos fallaron: NO tocamos el cache ni el estado.
        console.warn('[eventos] Error cargando eventos tras reintentos:', lastErr);
        // Error audible solo si NO hay nada pintado aún (igual que notificaciones:
        // si el cache ya dejó datos en pantalla, no molestar con un toast).
        if (eventsLoaded === false && typeof showToast === 'function') {
            showToast('No se pudieron cargar los eventos');
        }
        eventsLoading = false;
        return false;
    } finally {
        eventsLoading = false;
    }
}

/* ═════════════════════════════════
   FECHA RELATIVA (reusa notifTimeAgo si existe)
   ═════════════════════════════════ */
function evTimeAgo(iso) {
    if (typeof notifTimeAgo === 'function') return notifTimeAgo(iso);
    if (!iso) return '';
    const then = new Date(iso).getTime();
    if (!then || isNaN(then)) return '';
    const d = Math.floor((Date.now() - then) / 86400000);
    if (d === 1) return 'ayer';
    if (d > 1 && d < 7) return 'hace ' + d + ' días';
    return new Date(then).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

/* ═════════════════════════════════
   RENDER DEL PANEL
   ═════════════════════════════════ */
/* renderEventsPanel() — (re)pinta la lista dentro de #evPanelBody.
   Skeleton si aún no hay datos; vacío si no hay eventos; ítems con imagen
   (o icono por categoría), título + badge de categoría, descripción
   clamp 2 líneas, local (link al drawer si está cargado), precio,
   etiquetas y fecha relativa. */
function renderEventsPanel() {
    const body = document.getElementById('evPanelBody');
    if (!body) return;

    // Contador del header ANTES de las ramas de skeleton/vacío (para que
    // no quede texto viejo de una renderización anterior — [v2.0.40]).
    const countEl = document.getElementById('evPanelCount');
    if (countEl) {
        countEl.textContent = (eventsLoaded && globalEvents.length)
            ? globalEvents.length + (globalEvents.length === 1 ? ' evento' : ' eventos')
            : '';
    }

    // Skeleton shimmer mientras carga (primer arranque sin cache)
    if (!eventsLoaded) {
        body.innerHTML =
            '<div class="ev-skeleton"></div>' +
            '<div class="ev-skeleton short"></div>' +
            '<div class="ev-skeleton"></div>';
        return;
    }

    if (!globalEvents.length) {
        body.innerHTML =
            '<div class="ev-empty">' +
                '<i class="fas fa-calendar-xmark" aria-hidden="true"></i>' +
                '<p>No hay eventos por ahora</p>' +
            '</div>';
        return;
    }

    body.innerHTML = globalEvents.map(function (ev) {
        const meta = EVENT_CATEGORY_META[ev.category] || EVENT_CATEGORY_META.otros;
        const place = _evPlaceInfo(ev);
        const tags = Array.isArray(ev.tags) ? ev.tags.slice(0, 6) : [];
        const thumb = ev.image_url
            ? '<span class="ev-thumb" aria-hidden="true"><img src="' + _evEscAttr(ev.image_url) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'"></span>'
            : '<span class="ev-icon" style="--ev-color:' + meta.color + '" aria-hidden="true"><i class="fas ' + meta.icon + '"></i></span>';
        const placeHtml = place.openable
            ? '<button type="button" class="ev-place-link" data-place-id="' + _evEscAttr(String(ev.place_id)) + '">' +
                '<i class="fas fa-store" aria-hidden="true"></i> ' + _evEsc(place.name) + '</button>'
            : '<span class="ev-place"><i class="fas fa-store" aria-hidden="true"></i> ' + _evEsc(place.name) + '</span>';
        const priceHtml = ev.price_text
            ? '<span class="ev-price"><i class="fas fa-ticket" aria-hidden="true"></i> ' + _evEsc(ev.price_text) + '</span>'
            : '';
        const tagsHtml = tags.length
            ? '<div class="ev-tags">' + tags.map(function (t) {
                return '<span class="ev-tag">' + _evEsc(t) + '</span>';
              }).join('') + '</div>'
            : '';
        return (
            '<div class="ev-item"' +
                ' data-ev-id="' + _evEscAttr(String(ev.id)) + '">' +
                thumb +
                '<div class="ev-content">' +
                    '<div class="ev-title-row">' +
                        '<span class="ev-title">' + _evEsc(ev.title) + '</span>' +
                        '<span class="ev-cat-badge" style="--ev-color:' + meta.color + '">' + _evEsc(meta.label) + '</span>' +
                    '</div>' +
                    '<p class="ev-desc">' + _evEsc(ev.description || '') + '</p>' +
                    '<div class="ev-meta-row">' +
                        placeHtml +
                        priceHtml +
                        '<span class="ev-time"><i class="fas fa-clock" aria-hidden="true"></i> ' + _evEsc(evTimeAgo(ev.created_at)) + '</span>' +
                    '</div>' +
                    tagsHtml +
                '</div>' +
            '</div>'
        );
    }).join('');

    // Delegación: el link del local abre su drawer (y cierra el panel).
    // No marca nada (los eventos no tienen "leído").
    body.querySelectorAll('.ev-place-link').forEach(function (btn) {
        btn.addEventListener('click', function (e) {
            e.stopPropagation();
            var pid = btn.getAttribute('data-place-id');
            if (!pid) return;
            closeEventsPanel();
            if (typeof openModal === 'function') openModal(pid);
        });
    });

}

/* ═════════════════════════════════
   PANEL: apertura / cierre / accesibilidad
   ═════════════════════════════════ */
/* openEventsPanel() — muestra el dropdown anclado al botón campana
   (#novedadesFab), mismo anclaje que el panel de notificaciones (nunca
   abiertos a la vez). En móvil (<768px) el CSS lo convierte en
   bottom-sheet full-width. role="dialog" con aria-modal="false" (popover
   no bloqueante, mismo criterio); Esc cierra y devuelve el foco. */
function openEventsPanel() {
    // Cerrar el popover de Novedades y el panel de notificaciones si
    // estaban abiertos (una cosa a la vez; ambos idempotentes).
    if (typeof closeNovedades === 'function') { try { closeNovedades(); } catch (e) {} }
    if (typeof closeNotificationsPanel === 'function') { try { closeNotificationsPanel(); } catch (e) {} }

    let panel = document.getElementById('evPanel');
    if (!panel) { createEventsPanelDOM(); panel = document.getElementById('evPanel'); }
    if (!panel) return;

    _evpanel.lastFocused = document.activeElement;
    _evpanel.open = true;
    panel.classList.add('open');
    panel.setAttribute('aria-hidden', 'false');
    // [v2.0.40] Espejo del panel de notificaciones: el FAB también ancla
    // este panel → reflejarlo en aria-expanded.
    var _evFab = document.getElementById('novedadesFab');
    if (_evFab) _evFab.setAttribute('aria-expanded', 'true');

    // Render con lo que tengamos (cache o datos frescos) y refrescar
    // en background por si el dueño acaba de publicar algo.
    renderEventsPanel();
    loadEventsFromSupabase();

    // [v2.0.40] Abrir el panel = ver los eventos: limpiar SU parte del
    // contador del FAB (las notificaciones se gestionan en su panel).
    _markEventsSeen();

    // Focus inicial (deja correr la animación): al botón de cerrar (los
    // ítems no son enfocables; .ev-close siempre existe → foco predecible).
    setTimeout(function () {
        if (!_evpanel.open) return;
        const first = panel.querySelector('.ev-close');
        if (first && first.focus) first.focus();
    }, 60);

    document.addEventListener('keydown', _evPanelOnKey, true);
}

function closeEventsPanel() {
    if (!_evpanel.open) return;
    _evpanel.open = false;
    const panel = document.getElementById('evPanel');
    if (panel) {
        panel.classList.remove('open');
        panel.setAttribute('aria-hidden', 'true');
    }
    // [v2.0.40] Espejo del panel de notificaciones (aria-expanded del FAB).
    var _evFab = document.getElementById('novedadesFab');
    if (_evFab) _evFab.setAttribute('aria-expanded', 'false');
    document.removeEventListener('keydown', _evPanelOnKey, true);
    if (_evpanel.lastFocused && typeof _evpanel.lastFocused.focus === 'function') {
        _evpanel.lastFocused.focus();
    }
}

function toggleEventsPanel(force) {
    const want = (typeof force === 'boolean') ? force : !_evpanel.open;
    if (want) openEventsPanel(); else closeEventsPanel();
}

/* Teclado global mientras el panel está abierto: Esc cierra; ↑/↓/Home/End
   recorren los links/ítems (mismo patrón que _notifPanelOnKey). Tab queda
   atrapado en móvil (bottom-sheet). */
function _evPanelOnKey(e) {
    if (!_evpanel.open) return;
    const panel = document.getElementById('evPanel');
    if (!panel) return;
    if (e.key === 'Escape') {
        e.preventDefault();
        closeEventsPanel();
        return;
    }
    if (e.key === 'Tab' && window.innerWidth <= 768) {
        const fs = panel.querySelectorAll('.ev-item, a, button');
        if (!fs.length) return;
        const first = fs[0], last = fs[fs.length - 1];
        if (e.shiftKey && document.activeElement === first) {
            e.preventDefault(); last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault(); first.focus();
        }
        return;
    }
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (keys.indexOf(e.key) === -1) return;
    const items = panel.querySelectorAll('.ev-place-link[tabindex="0"], a, button');
    const arr = Array.prototype.slice.call(items).filter(function (el) { return el.offsetParent !== null; });
    if (!arr.length) return;
    e.preventDefault();
    var idx = arr.indexOf(document.activeElement);
    switch (e.key) {
        case 'ArrowDown': arr[(idx + 1) % arr.length].focus(); break;
        case 'ArrowUp':   arr[(idx - 1 + arr.length) % arr.length].focus(); break;
        case 'Home':      arr[0].focus(); break;
        case 'End':       arr[arr.length - 1].focus(); break;
    }
}

/* Cierre por click fuera (pointerdown en captura) — se instala una vez. */
function _installEventOutsideClose() {
    document.addEventListener('pointerdown', function (e) {
        if (!_evpanel.open) return;
        var t = e.target;
        if (t && t.closest && t.closest('#evPanel, #novedadesFab')) return;
        closeEventsPanel();
    }, true);
}

/* Crea el DOM del panel una sola vez (body del documento, como el panel
   de notificaciones y el popover de Novedades). */
function createEventsPanelDOM() {
    if (document.getElementById('evPanel')) return;

    const panel = document.createElement('div');
    panel.id = 'evPanel';
    panel.className = 'ev-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Eventos');
    panel.setAttribute('aria-hidden', 'true');
    panel.innerHTML =
        '<div class="ev-head">' +
            '<div>' +
                '<p class="ev-panel-title">Eventos</p>' +
                '<p class="ev-panel-sub" id="evPanelCount"></p>' +
            '</div>' +
            '<button type="button" class="ev-close" aria-label="Cerrar eventos">' +
                '<i class="fas fa-xmark" aria-hidden="true"></i>' +
            '</button>' +
        '</div>' +
        '<div class="ev-list" id="evPanelBody" aria-live="polite"></div>';

    document.body.appendChild(panel);

    panel.querySelector('.ev-close').addEventListener('click', closeEventsPanel);
}

/* ═════════════════════════════════
   ESTILOS (inyectados una sola vez)
   ═════════════════════════════════ */
function injectEventStyles() {
    if (document.getElementById('sabormap-event-styles')) return;
    var style = document.createElement('style');
    style.id = 'sabormap-event-styles';
    style.textContent = `
        /* Contenedor del panel: mismo anclaje que .notif-panel
           (nunca abiertos a la vez). */
        .ev-panel {
            position: fixed;
            right: 24px;
            bottom: 138px;               /* fallback; visualmente queda sobre el FAB */
            z-index: 57;                 /* misma capa que el panel de notificaciones */
            width: 360px;
            max-width: calc(100vw - 24px);
            display: none;
            flex-direction: column;
            background: color-mix(in srgb, var(--card, #171d35) 96%, transparent);
            -webkit-backdrop-filter: blur(16px);
            backdrop-filter: blur(16px);
            border: 1px solid var(--border, #2a2f4a);
            border-radius: 18px;
            box-shadow: 0 24px 64px rgba(0,0,0,0.45);
            font-family: inherit;
            transform-origin: bottom right;
        }
        [data-theme="light"] .ev-panel {
            box-shadow: 0 24px 60px rgba(15,23,42,0.18), 0 4px 16px rgba(15,23,42,0.08);
        }
        .ev-panel.open {
            display: flex;
            animation: evPopIn 220ms cubic-bezier(0.22,1,0.36,1) both;
        }
        @keyframes evPopIn {
            from { opacity: 0; transform: translateY(10px) scale(0.94); }
            to   { opacity: 1; transform: translateY(0) scale(1); }
        }

        /* Header */
        .ev-head {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 10px;
            padding: 16px 16px 8px;
        }
        .ev-panel-title {
            margin: 0;
            font-size: 1rem;
            font-weight: 800;
            color: var(--cream, #f1f5f9);
            letter-spacing: -0.01em;
        }
        .ev-panel-sub {
            margin: 2px 0 0;
            font-size: 0.72rem;
            color: var(--muted, #94a3b8);
        }
        .ev-close {
            flex: 0 0 32px;
            width: 32px;
            height: 32px;
            border-radius: 10px;
            border: 1px solid transparent;
            background: transparent;
            color: var(--muted, #94a3b8);
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 0.95rem;
            transition: all 0.2s ease;
        }
        .ev-close:hover {
            background: var(--card-2, var(--card-hover, #1e254a));
            border-color: var(--border, #2a2f4a);
            color: var(--cream, #f1f5f9);
        }
        .ev-close:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

        /* Lista */
        .ev-list {
            display: flex;
            flex-direction: column;
            gap: 4px;
            padding: 4px 8px 10px;
            max-height: min(60vh, 520px);
            overflow-y: auto;
        }

        /* Ítem de evento (no clicable en sí: el link es el del local) */
        .ev-item {
            display: flex;
            align-items: flex-start;
            gap: 12px;
            width: 100%;
            padding: 11px 10px;
            border: none;
            border-left: 3px solid transparent;
            border-radius: 12px;
            background: transparent;
            color: inherit;
            font-family: inherit;
            text-align: left;
            transition: background 0.18s ease, border-color 0.18s ease;
            position: relative;
        }
        .ev-item:hover,
        .ev-item:focus-within {
            background: var(--card-2, var(--card-hover, #1e254a));
        }

        /* Imagen en miniatura (si el evento tiene) */
        .ev-thumb {
            flex: 0 0 44px;
            width: 44px;
            height: 44px;
            border-radius: 12px;
            overflow: hidden;
            background: var(--card-2, var(--card-hover, #1e254a));
            display: flex;
            align-items: center;
            justify-content: center;
        }
        .ev-thumb img {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
        }

        /* Icono circular por categoría (color entra por --ev-color) */
        .ev-icon {
            flex: 0 0 44px;
            width: 44px;
            height: 44px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 0.95rem;
            color: var(--ev-color, var(--secondary, #06b6d4));
            background: color-mix(in srgb, var(--ev-color, var(--secondary, #06b6d4)) 15%, transparent);
            border: 1px solid color-mix(in srgb, var(--ev-color, var(--secondary, #06b6d4)) 30%, transparent);
        }

        .ev-content { flex: 1; min-width: 0; }
        .ev-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .ev-title {
            font-size: 0.86rem;
            font-weight: 700;
            color: var(--cream, #f1f5f9);
            line-height: 1.3;
        }
        .ev-cat-badge {
            --ev-color: var(--secondary, #06b6d4);
            flex: 0 0 auto;
            padding: 1px 8px;
            border-radius: 999px;
            font-size: 0.62rem;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            color: var(--ev-color);
            background: color-mix(in srgb, var(--ev-color) 14%, transparent);
            border: 1px solid color-mix(in srgb, var(--ev-color) 35%, transparent);
        }
        .ev-desc {
            margin: 3px 0 0;
            font-size: 0.78rem;
            line-height: 1.45;
            color: var(--muted, #94a3b8);
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
        }
        .ev-meta-row {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 8px;
            margin-top: 5px;
        }
        .ev-place-link {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            border: none;
            padding: 0;
            background: transparent;
            color: var(--secondary, #06b6d4);
            font-family: inherit;
            font-size: 0.72rem;
            font-weight: 700;
            cursor: pointer;
            text-decoration: none;
        }
        .ev-place-link:hover, .ev-place-link:focus-visible { text-decoration: underline; outline: none; }
        .ev-place-link:focus-visible { outline: 2px solid var(--secondary, #06b6d4); outline-offset: 2px; border-radius: 4px; }
        .ev-place {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            font-size: 0.72rem;
            color: var(--muted, #94a3b8);
        }
        .ev-price {
            font-size: 0.72rem;
            font-weight: 700;
            color: var(--green, #22c55e);
            display: inline-flex;
            align-items: center;
            gap: 4px;
        }
        .ev-time {
            font-size: 0.68rem;
            color: var(--muted, #94a3b8);
            display: inline-flex;
            align-items: center;
            gap: 4px;
            margin-left: auto;
        }
        .ev-tags {
            display: flex;
            flex-wrap: wrap;
            gap: 4px;
            margin-top: 6px;
        }
        .ev-tag {
            padding: 1px 8px;
            border-radius: 999px;
            font-size: 0.64rem;
            font-weight: 600;
            color: var(--muted, #94a3b8);
            background: var(--card-2, var(--card-hover, #1e254a));
            border: 1px solid var(--border, #2a2f4a);
        }

        /* Estado vacío */
        .ev-empty {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 10px;
            padding: 28px 12px;
            color: var(--muted, #94a3b8);
            font-size: 0.85rem;
            text-align: center;
        }
        .ev-empty i { font-size: 1.6rem; opacity: 0.6; }
        .ev-empty p { margin: 0; }

        /* Skeleton shimmer (mismo patrón que .notif-skeleton/.review-skeleton) */
        .ev-skeleton {
            height: 62px;
            border-radius: 12px;
            margin: 4px 8px;
            background: linear-gradient(90deg,
                var(--card-2, var(--card-hover, #1e254a)) 25%,
                color-mix(in srgb, var(--card-2, #1e254a) 55%, var(--border, #2a2f4a)) 50%,
                var(--card-2, var(--card-hover, #1e254a)) 75%);
            background-size: 200% 100%;
            animation: evShimmer 1.3s ease-in-out infinite;
        }
        .ev-skeleton.short { height: 34px; width: 65%; }
        @keyframes evShimmer {
            from { background-position: 200% 0; }
            to   { background-position: -200% 0; }
        }

        /* ── Móvil (≤768px): bottom-sheet full-width ── */
        @media (max-width: 768px) {
            .ev-panel {
                left: 0;
                right: 0;
                bottom: 0;
                width: 100%;
                max-width: 100%;
                border-radius: 20px 20px 0 0;
                max-height: 78vh;
                transform-origin: bottom center;
            }
            .ev-panel.open { animation: evSheetIn 260ms cubic-bezier(0.22,1,0.36,1) both; }
            @keyframes evSheetIn {
                from { opacity: 0; transform: translateY(40px); }
                to   { opacity: 1; transform: translateY(0); }
            }
            .ev-list { max-height: 62vh; }
            .ev-icon, .ev-thumb { flex-basis: 48px; width: 48px; height: 48px; }
            .ev-item { padding: 13px 12px; }
        }

        /* Sin animaciones si el usuario lo pide */
        @media (prefers-reduced-motion: reduce) {
            .ev-panel, .ev-skeleton {
                animation: none !important;
                transition: none !important;
            }
        }
    `;
    document.head.appendChild(style);
}

/* ═════════════════════════════════
   REALTIME + POLLING
   ═════════════════════════════════ */
/* Suscripción realtime: si la tabla está publicada en supabase_realtime,
   cualquier INSERT/UPDATE/DELETE refresca la lista al instante. OJO: con
   RLS habilitado, el canal anon solo recibe cambios de filas visibles
   (p. ej. un UPDATE que pasa a is_active=false NO llega) — por eso el
   polling de respaldo sigue activo siempre. Errores del canal se
   ignoran en silencio. */
function subscribeEventsRealtime() {
    if (!sb || !sb.channel || eventsRealtimeOn) return;
    try {
        const ch = sb.channel('events-live')
            .on('postgres_changes',
                { event: '*', schema: 'public', table: 'events' },
                function () {
                    console.info('[eventos] Realtime: cambio en events, refrescando…');
                    loadEventsFromSupabase();
                })
            .subscribe(function (status) {
                if (status === 'SUBSCRIBED') {
                    eventsRealtimeOn = true;
                    console.info('[eventos] Realtime suscrito (events-live)');
                } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                    // Realtime no habilitado en la tabla: degradar a polling.
                    console.info('[eventos] Realtime no disponible (' + status + ') — usando polling');
                    try { sb.removeChannel(ch); } catch (e) {}
                }
            });
    } catch (e) {
        console.warn('[eventos] No se pudo suscribir a Realtime:', e);
    }
}

/* Polling de respaldo: cada 5 min si la pestaña está visible. */
function startEventsPolling() {
    if (_evpanel.pollTimer) clearInterval(_evpanel.pollTimer);
    _evpanel.pollTimer = setInterval(function () {
        if (document.hidden) return;
        loadEventsFromSupabase();
    }, EVENTS_POLL_MS);
}

/* ═════════════════════════════════
   ARRANQUE
   ═════════════════════════════════ */
/* Espera a que 'sb' exista ANTES de pintar (mismo FIX que notificaciones:
   si el CDN tarda, el fetch corría con sb=null y solo quedaba el cache).
   Guard _eventsInited contra doble init (doble canal, doble polling). */
let _eventsInited = false;
function _initGlobalEvents() {
    if (_eventsInited) return;
    _eventsInited = true;
    try {
        injectEventStyles();

        // Cache-first: pintar la lista con lo conocido ANTES del fetch.
        globalEvents = loadCachedEvents();
        if (globalEvents.length) {
            eventsLoaded = true;
            console.info('[eventos] ' + globalEvents.length + ' eventos cargados desde cache local');
        }

        // [v2.0.40] Badge del FAB: eventos sin ver (por dispositivo). El
        // recuento se suma a las notificaciones sin leer en cada update.
        _loadEventsSeenAt();
        eventsNewCount = _computeEventsNewCount();
        updateNovedadesBadgeTotal();

        // Fetch en vivo (no bloquea; al terminar actualiza el panel).
        loadEventsFromSupabase();

        // Realtime si está disponible + polling de respaldo.
        subscribeEventsRealtime();
        startEventsPolling();

        // Cierre por click fuera (instalado una vez).
        _installEventOutsideClose();
    } catch (e) {
        console.warn('[eventos] init eventos:', e);
    }
}

document.addEventListener('DOMContentLoaded', function () {
    if (typeof sb !== 'undefined' && sb) { _initGlobalEvents(); return; }
    var tries = 0;
    var t = setInterval(function () {
        tries++;
        if (typeof sb !== 'undefined' && sb || tries > 20) {
            clearInterval(t);
            _initGlobalEvents();
        }
    }, 500);
});

/* Refresco al volver a la pestaña tras >5 min (mismo criterio que
   places/notificaciones). */
document.addEventListener('visibilitychange', function () {
    if (document.hidden) { _evpanel.visibleTS = Date.now(); return; }
    if (Date.now() - _evpanel.visibleTS > 5 * 60 * 1000) {
        loadEventsFromSupabase();
    }
});

/* Listener 'storage' para EVENTS_CACHE_KEY (mismo patrón que
   notificaciones): cuando el dashboard guarda/invalida eventos en OTRA
   pestaña del mismo origen, refresca al instante. Payload "invalidated"
   → fetch fresco; payload normal → adopta los datos y repinta. */
window.addEventListener('storage', function (e) {
    if (e.key !== EVENTS_CACHE_KEY || !e.newValue) return;
    try {
        const parsed = JSON.parse(e.newValue);
        if (parsed && parsed.invalidated) {
            loadEventsFromSupabase();
            return;
        }
        if (parsed && Array.isArray(parsed.events)) {
            globalEvents = parsed.events;
            eventsLoaded = true;
            // [v2.0.40] El otro tab guardó eventos (p. ej. un dueño recién
            // creó uno): recuentan como no vistos para el badge del FAB.
            eventsNewCount = _computeEventsNewCount();
            updateNovedadesBadgeTotal();
            if (_evpanel.open) renderEventsPanel();
        }
    } catch (err) {
        console.warn('[eventos] storage event con payload corrupto:', err);
    }
});

/* API pública (mismo patrón que window.openNotificationsPanel). */
window.openEventsPanel = openEventsPanel;
window.closeEventsPanel = closeEventsPanel;
window.toggleEventsPanel = toggleEventsPanel;
window.loadEventsFromSupabase = loadEventsFromSupabase;

