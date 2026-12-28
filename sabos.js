/* ═══════════════════════════════════════════════════════════════════
   sabos.js — Moneda virtual "Sabos" de Sabormap · FASE 0
   (design system v1.1)
   ═══════════════════════════════════════════════════════════════════
   Identidad: bocha de sabor (círculo con "S" caligráfica), NO una moneda
   bancaria. Tiers: bronce (base), plata y oro (hitos). Tope diario de
   ganancia en bronce: 300 (validado en el servidor por la RPC
   public.acreditar_sabos del proyecto Foodies). Los sabos no caducan.

   CLIENTE: usa SIEMPRE `sbFoodies` (proyecto de comensales
   twzxrjvdwvwyzitfqcfn), nunca el cliente `sb` del proyecto principal.
   Todo el módulo vive en `window.SabormapSabos` (IIFE, sin variables
   globales sueltas) para no colisionar con foodies-app.js / misiones.js.

   INTEGRACIÓN (mi-sabormap.html):
     1) Cargar DESPUÉS de foodies-app.js y ANTES del script del panel:
          <script src="foodies-app.js?v=6"></script>
          <script src="sabos.js?v=1"></script>
     2) Tras initFoodieAuth(true), el panel invoca:
          window.SabormapSabos.initSabosUI()
        sabos.js NO se auto-inicializa en DOMContentLoaded (el panel
        decide cuándo, con la sesión ya resuelta).
     3) Ganar/gastar desde flujos futuros (reseñas, check-ins, misiones):
          window.SabormapSabos.addSabos(40, 'resena_verificada', reviewId)

   SPRITE: el símbolo `<symbol id="sabo-coin">` se define UNA sola vez.
   mi-sabormap.html ya lo trae inline; ensureSabosSprite() solo lo inyecta
   si no existe (para usar el mismo archivo en otras páginas).

   CSS: TODO el CSS de sabos (variables de tier + componentes +
   animaciones) se inyecta UNA sola vez en <head> (<style id="sabos-styles-v1">).
   No hay CSS "crítico" duplicado en la página que pueda divergir de este.

   DEBUG: abrir con ?debug=sabos → panel flotante con saldo por tier,
   botones +50/-50/+100 y las últimas 20 filas del ledger (solo propias;
   la RLS de sabos_ledger filtra por auth.uid()).

   Sin dependencias nuevas. Vanilla JS, funciones nombradas, ES2020.
   ═══════════════════════════════════════════════════════════════════ */
(function SabosModule() {
    'use strict';

    /* ═══════════ Constantes del design system v1.1 ═══════════ */

    var TOPE_DIARIO_BRONCE = 300;      // validado también en el servidor
    var TIERS = ['bronce', 'plata', 'oro'];
    var SPRITE_ID = 'sabo-coin';
    var STYLE_ID = 'sabos-styles-v1';

    /* Copy cubano por motivo (la clave es el `reason` que se manda a
       acreditar_sabos). Los 4 textos marcados con [DS] son literales del
       design system; el resto sigue el mismo tono. */
    var REASON_TOASTS = {
        'registro':         function (d) { return '¡Bienvenido! +' + d + ' sabos para arrancar.'; },
        'resena_verificada':function (d) { return 'Reseña verificada: +' + d + ' sabos. ¡Vaya detalle el que le echaste!'; }, /* [DS] */
        'checkin':          function (d) { return 'Check-in listo: +' + d + ' sabos. Disfruta lo que pediste.'; },              /* [DS] */
        'racha_7_dias':     function (d) { return '¡Racha de 7 días! +' + d + ' sabos. Esto ya es costumbre (de las buenas).'; },  /* [DS] */
        'local_aprobado':   function (d) { return 'Local aprobado: +' + d + ' sabos. Este barrio te lo agradece.'; },
        'perfil_completo':  function (d) { return 'Perfil completo: +' + d + ' sabos. Se te nota.'; },
        'hito_10_resenas':  function ()  { return 'Hito cumplido: +1 sabo de plata. ¡Sigue así!'; },
        'hito_50_resenas':  function ()  { return 'Hito cumplido: +1 sabo de oro. Respeto.'; },
        'insignia':         function (d) { return 'Insignia puesta: -' + d + ' sabos. Tu avatar agarra clase.'; }                   /* [DS] */
    };

    var TITLE_BADGE = 'Sabos: la moneda de Sabormap. Gánalos comiendo bien.'; /* [DS] */
    var COPY_TOPE = 'Ya llegaste a los 300 sabos de hoy, mi hermano. Vuelve mañana que hay más.'; /* [DS] */
    var COPY_SIN_SESION_BADGE = 'Inicia sesión · sabos'; /* [DS] */
    var COPY_SIN_SESION_TOAST = 'Inicia sesión para ganar sabos.';
    var COPY_NOTA = 'Los sabos no caducan. Gánalos comiendo bien.'; /* [DS] */

    /* ═══════════ Estado interno ═══════════ */

    var balances = { bronce: 0, plata: 0, oro: 0 };
    var saldoCargado = false;     // ¿obtener_saldo devolvió algo alguna vez?
    var inicializado = false;    // initSabosUI ya corrió
    var refreshEnVuelo = null;   // deduplica refreshes concurrentes

    /* ═══════════ Utilidades ═══════════ */

    function $(id) { return document.getElementById(id); }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function prefersReducedMotion() {
        try {
            return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        } catch (e) { return false; }
    }

    /* Separador de miles estilo cubano: 1250 → "1.250" (el punto separa
       miles; la coma queda para decimales, p. ej. "1,2k" en el badge). */
    function formatSabos(n) {
        n = Math.floor(Number(n) || 0);
        return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    }

    /* Compacto SOLO para el badge del header:
       ≤999 → "340"; ≥1000 → "1,2k", "12k" (truncado, nunca sobrestado). */
    function formatSabosCompact(n) {
        n = Math.floor(Number(n) || 0);
        if (n < 1000) return String(n);
        var k = n / 1000;
        if (k >= 100) return Math.floor(k) + 'k';
        var kStr = (Math.floor(k * 10) / 10).toFixed(1).replace('.', ',');
        if (kStr.charAt(kStr.length - 1) === '0') kStr = kStr.slice(0, -2); // "12,0" → "12"
        return kStr + 'k';
    }

    /* Toast reutilizando el de la página (foodies-app.js) si existe. */
    function showToastSafe(msg, isError) {
        if (typeof window.showToast === 'function') {
            try { window.showToast(msg, !!isError); return; } catch (e) { /* cae abajo */ }
        }
        console.log('[sabos] ' + (isError ? 'ERROR: ' : '') + msg);
    }

    /* [FIX audit/INTEGRACIÓN] foodies-app.js declara `let sbFoodies` y
       `let currentFoodie` a nivel global: son enlaces LEXICOS del script,
       NO propiedades de window (window.currentFoodie es undefined). Hay
       que leerlos como identificadores directos con typeof (que no lanza
       ReferenceError si no existen), y caer a window.* por si una página
       futura los define como propiedades. */
    function clienteSabos() {
        var c = null;
        try { if (typeof sbFoodies !== 'undefined' && sbFoodies) c = sbFoodies; } catch (e) { /* sin binding */ }
        if (!c) { try { c = window.sbFoodies || null; } catch (e) { c = null; } }
        return c;
    }

    function foodieActual() {
        var u = null;
        try { if (typeof currentFoodie !== 'undefined' && currentFoodie) u = currentFoodie; } catch (e) { /* sin binding */ }
        if (!u) { try { u = window.currentFoodie || null; } catch (e) { u = null; } }
        return u;
    }

    /* Ícono de bocha (usa el sprite #sabo-coin). Safari/iOS viejo necesita
       xlink:href además de href, por eso se escriben los dos. */
    function saboIconHTML(size, tier, extraClass) {
        var t = TIERS.indexOf(tier) !== -1 ? tier : 'bronce';
        var s = parseInt(size, 10) || 24;
        return '<svg class="sabo-icon tier-' + t + (extraClass ? ' ' + extraClass : '') + '"' +
            ' width="' + s + '" height="' + s + '" viewBox="0 0 24 24"' +
            ' aria-hidden="true" focusable="false">' +
            '<use href="#' + SPRITE_ID + '" xlink:href="#' + SPRITE_ID + '"></use></svg>';
    }

    function tierValido(tier) { return TIERS.indexOf(tier) !== -1 ? tier : 'bronce'; }

    /* ═══════════ Sprite (UNA sola vez en el documento) ═══════════ */

    function spriteHTML() {
        return '<svg xmlns="http://www.w3.org/2000/svg" style="display:none" aria-hidden="true">' +
            '<symbol id="' + SPRITE_ID + '" viewBox="0 0 24 24">' +
            '<circle cx="12" cy="12" r="10" fill="var(--sabo-fill,#b45309)" stroke="var(--sabo-edge,#78350f)" stroke-width="1.5"/>' +
            '<path d="M8.2 8.6c0-1.7 1.6-2.8 3.8-2.8 2.1 0 3.7 1 3.8 2.6h-2.1c-.1-.6-.8-1-1.7-1-.9 0-1.6.5-1.6 1.1 0 .6.6.9 1.9 1.2l1.2.3c2 .5 2.9 1.3 2.9 2.8 0 1.8-1.7 3-4 3-2.3 0-3.9-1.1-4-2.8h2.1c.1.7.9 1.1 1.9 1.1 1 0 1.7-.4 1.7-1.1 0-.6-.5-.9-1.8-1.2l-1.3-.3c-1.9-.4-2.8-1.3-2.8-2.7z" fill="#fffdf7"/>' +
            '<ellipse cx="9.5" cy="8.5" rx="5" ry="3" fill="rgba(255,255,255,.25)"/>' +
            '</symbol></svg>';
    }

    function ensureSabosSprite() {
        if ($(SPRITE_ID)) return;                      // ya existe (mi-sabormap lo define inline)
        document.body.insertAdjacentHTML('afterbegin', spriteHTML());
    }

    /* ═══════════ CSS (UNA sola vez; única fuente de verdad) ═══════════ */

    function cssTexto() {
        return '' +
        /* ── Colores por tier (design system v1.1) ── */
        ':root, [data-theme="dark"] {' +
        '  --sabo-bronce: #f5a24b; --sabo-bronce-edge: #7c3a12;' +
        '  --sabo-plata: #cbd5e1;  --sabo-plata-edge: #475569;' +
        '  --sabo-oro: #fbbf24;    --sabo-oro-edge: #92400e;' +
        '}' +
        '[data-theme="light"] {' +
        '  --sabo-bronce: #b45309; --sabo-bronce-edge: #78350f;' +
        '  --sabo-plata: #475569;  --sabo-plata-edge: #1e293b;' +
        '  --sabo-oro: #a16207;    --sabo-oro-edge: #713f12;' +
        '}' +
        /* ── Ícono (el symbol lee --sabo-fill/--sabo-edge) ── */
        '.sabo-icon { display:inline-block; width:24px; height:24px; vertical-align:-0.15em; flex-shrink:0; }' +
        '.sabo-icon.tier-bronce { --sabo-fill: var(--sabo-bronce); --sabo-edge: var(--sabo-bronce-edge); }' +
        '.sabo-icon.tier-plata  { --sabo-fill: var(--sabo-plata);  --sabo-edge: var(--sabo-plata-edge); }' +
        '.sabo-icon.tier-oro    { --sabo-fill: var(--sabo-oro);    --sabo-edge: var(--sabo-oro-edge); }' +
        /* ── Badge del header (16×16) ── */
        '.sabos-badge {' +
        '  display:inline-flex; align-items:center; gap:6px; min-height:38px; padding:8px 13px;' +
        '  border-radius:100px; border:1px solid var(--border, #2a2f4a); background:var(--card, #171d35);' +
        '  color:var(--cream, #f1f5f9); font:inherit; font-size:0.82rem; font-weight:600; cursor:pointer;' +
        '  font-variant-numeric:tabular-nums; white-space:nowrap; transition:border-color .25s ease, box-shadow .25s ease, transform .25s ease;' +
        '}' +
        '.sabos-badge:hover { border-color: var(--sabo-bronce); box-shadow:0 0 0 4px rgba(245,162,75,.12); transform:translateY(-1px); }' +
        '.sabos-badge .sabo-icon { width:16px; height:16px; }' +
        '.sabos-badge.sin-sesion { color: var(--muted, #94a3b8); font-weight:500; }' +
        '.sabos-badge.datos-no { opacity:.75; }' +
        /* Móvil: compacto (ícono + número, sin label) y target táctil ≥44px */
        '@media (max-width:600px) {' +
        '  .sabos-badge { min-height:44px; padding:10px 12px; }' +
        '  .sabos-badge .sabos-badge-word { display:none; }' +
        '}' +
        /* ── Tarjeta "Mis sabos" (ceremonia, ícono 48×48) ── */
        '.sabos-card {' +
        '  background:linear-gradient(160deg, var(--card, #171d35) 0%, var(--card-hover, #1e254a) 100%);' +
        '  border:1px solid var(--border, #2a2f4a); border-radius:18px; padding:22px; margin-bottom:24px;' +
        '  box-shadow:0 1px 0 rgba(255,255,255,.02) inset, 0 24px 60px -20px rgba(0,0,0,.45);' +
        '}' +
        '.sabos-card-main { display:flex; align-items:center; gap:18px; flex-wrap:wrap; }' +
        '.sabos-card-coin .sabo-icon { width:48px; height:48px; }' +
        '.sabos-card-info { flex:1 1 200px; min-width:0; }' +
        '.sabos-card-title { font-size:1.02rem; font-weight:700; margin:0 0 4px; color:var(--cream, #f1f5f9); }' +
        '.sabos-card-total { display:flex; align-items:baseline; gap:7px; font-size:1.9rem; font-weight:800;' +
        '  letter-spacing:-.02em; line-height:1; font-variant-numeric:tabular-nums; color:var(--cream, #f1f5f9); }' +
        '.sabos-card-total .sabos-card-word { font-size:.95rem; font-weight:600; color:var(--muted, #94a3b8); }' +
        '.sabos-card-note { font-size:.78rem; color:var(--muted, #94a3b8); margin:6px 0 0; }' +
        '.sabos-card-tiers { display:flex; gap:10px; flex-wrap:wrap; margin-top:16px; }' +
        '.sabos-tier { display:inline-flex; align-items:center; gap:6px; padding:6px 12px; border-radius:100px;' +
        '  background:var(--surface, #111628); border:1px solid var(--border, #2a2f4a); font-size:.8rem;' +
        '  font-weight:600; color:var(--cream, #f1f5f9); font-variant-numeric:tabular-nums; }' +
        '.sabos-tier .sabo-icon { width:16px; height:16px; }' +
        '.sabos-tier b { font-weight:700; }' +
        /* ── Manual "Cómo ganar sabos" ── */
        '.sabos-manual { margin-top:16px; border-top:1px dashed var(--border, #2a2f4a); padding-top:12px; }' +
        '.sabos-manual summary { cursor:pointer; font-size:.86rem; font-weight:600; color:var(--muted, #94a3b8);' +
        '  display:inline-flex; align-items:center; gap:8px; transition:color .2s ease; }' +
        '.sabos-manual summary:hover { color:var(--cream, #f1f5f9); }' +
        '.sabos-manual summary::-webkit-details-marker { display:none; }' +
        '.sabos-manual[open] .sabos-manual-summary-icon { transform:rotate(90deg); }' +
        '.sabos-manual-summary-icon { transition:transform .2s ease; font-size:.72rem; }' +
        '.sabos-manual ul { margin:12px 0 8px 4px; padding:0; list-style:none; }' +
        '.sabos-manual li { font-size:.84rem; color:var(--cream, #f1f5f9); line-height:1.75; display:flex; gap:8px; align-items:baseline; }' +
        '.sabos-manual li::before { content:"·"; color:var(--sabo-bronce); font-weight:900; flex-shrink:0; }' +
        '.sabos-manual li b { font-variant-numeric:tabular-nums; white-space:nowrap; }' +
        '.sabos-manual li span { color:var(--muted, #94a3b8); }' +
        '.sabos-manual-note { font-size:.78rem; color:var(--muted, #94a3b8); margin:10px 0 0; line-height:1.5; }' +
        /* ── Animaciones (bump al ganar, shake al gastar, chip flotante) ── */
        '@keyframes sabosBump { 0% { transform:scale(1); } 40% { transform:scale(1.14); } 100% { transform:scale(1); } }' +
        '@keyframes sabosShake { 0%,100% { transform:translateX(0); } 25% { transform:translateX(-3px); } 50% { transform:translateX(3px); } 75% { transform:translateX(-2px); } }' +
        '@keyframes sabosFloatUp { 0% { opacity:0; transform:translate(-50%,0); } 12% { opacity:1; } 100% { opacity:0; transform:translate(-50%,-26px); } }' +
        '.sabos-anim-bump  { animation:sabosBump 450ms cubic-bezier(.22,1,.36,1); }' +
        '.sabos-anim-shake { animation:sabosShake 240ms ease; }' +
        '.sabos-float-chip { position:fixed; z-index:350; pointer-events:none; font-size:.95rem; font-weight:800;' +
        '  font-variant-numeric:tabular-nums; text-shadow:0 2px 10px rgba(0,0,0,.5);' +
        '  animation:sabosFloatUp 1.1s ease-out forwards; }' +
        '.sabos-float-chip.ganancia { color:var(--green, #22c55e); }' +
        '.sabos-float-chip.gasto { color:var(--red, #ef4444); }' +
        /* ── Panel de debug (?debug=sabos) ── */
        '#sabosDebugPanel { position:fixed; left:14px; bottom:14px; z-index:400; width:min(320px, calc(100vw - 28px));' +
        '  background:var(--card, #171d35); border:1px solid var(--border, #2a2f4a); border-radius:14px; padding:14px;' +
        '  box-shadow:0 18px 50px rgba(0,0,0,.5); font-size:.8rem; color:var(--cream, #f1f5f9); }' +
        '#sabosDebugPanel h3 { font-size:.85rem; margin:0 0 8px; display:flex; justify-content:space-between; align-items:center; gap:8px; }' +
        '#sabosDebugPanel h3 button { background:none; border:none; color:var(--muted); cursor:pointer; font-size:1rem; line-height:1; padding:2px 6px; }' +
        '#sabosDebugBalances { display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px; font-variant-numeric:tabular-nums; }' +
        '#sabosDebugBalances span { padding:3px 9px; border-radius:8px; background:var(--surface); border:1px solid var(--border); font-size:.74rem; }' +
        '#sabosDebugBtns { display:flex; gap:6px; margin-bottom:10px; }' +
        '#sabosDebugBtns button { flex:1; padding:8px 0; border-radius:9px; border:1px solid var(--border);' +
        '  background:var(--surface); color:var(--cream); font:inherit; font-size:.78rem; font-weight:700; cursor:pointer; }' +
        '#sabosDebugBtns button:hover:not(:disabled) { border-color:var(--sabo-bronce); }' +
        '#sabosDebugBtns button:disabled { opacity:.5; cursor:not-allowed; }' +
        '#sabosDebugLedger { max-height:220px; overflow-y:auto; display:flex; flex-direction:column; gap:4px; }' +
        '.sabos-debug-row { display:grid; grid-template-columns:52px 62px 1fr auto; gap:6px; align-items:center;' +
        '  padding:5px 8px; border-radius:8px; background:var(--surface); font-variant-numeric:tabular-nums; }' +
        '.sabos-debug-row.pos span:first-child { color:var(--green, #22c55e); font-weight:800; }' +
        '.sabos-debug-row.neg span:first-child { color:var(--red, #ef4444); font-weight:800; }' +
        '.sabos-debug-row b { font-size:.72rem; color:var(--sabo-bronce); text-transform:uppercase; letter-spacing:.04em; }' +
        '.sabos-debug-reason { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--muted, #94a3b8); }' +
        '.sabos-debug-row time { font-size:.68rem; color:var(--muted, #94a3b8); }' +
        '.sabos-debug-empty { color:var(--muted); font-style:italic; padding:6px 2px; }' +
        /* ── Accesibilidad: respetar prefers-reduced-motion ── */
        '@media (prefers-reduced-motion: reduce) {' +
        '  .sabos-anim-bump, .sabos-anim-shake, .sabos-float-chip { animation:none !important; }' +
        '  .sabos-manual-summary-icon { transition:none !important; }' +
        '}';
    }

    function ensureSabosStyles() {
        if ($(STYLE_ID)) return;
        var style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = cssTexto();
        document.head.appendChild(style);
    }

    /* ═══════════ Pintado (badge + tarjeta, in-place, sin re-render) ═══════════ */

    function ariaSabosLabel() {
        var partes = [];
        TIERS.forEach(function (t) {
            if (balances[t] > 0) partes.push(balances[t] + ' de ' + t);
        });
        if (partes.length === 0) partes.push('0');
        return 'Tu saldo de sabos: ' + partes.join(', '); /* [DS] */
    }

    function paintSabos() {
        var conSesion = !!(clienteSabos() && foodieActual());

        /* Badge del header */
        var badge = $('sabosHeaderBadge');
        if (badge) {
            var valueEl = badge.querySelector('.sabos-badge-value');
            var wordEl = badge.querySelector('.sabos-badge-word');
            if (conSesion) {
                badge.classList.remove('sin-sesion');
                badge.classList.toggle('datos-no', !saldoCargado);
                if (valueEl) valueEl.textContent = saldoCargado ? formatSabosCompact(balances.bronce) : '—';
                if (wordEl) wordEl.textContent = 'sabos';
                badge.setAttribute('aria-label', ariaSabosLabel());
            } else {
                badge.classList.add('sin-sesion');
                badge.classList.remove('datos-no');
                if (valueEl) valueEl.textContent = 'Inicia sesión';
                if (wordEl) wordEl.textContent = '· sabos';
                badge.setAttribute('aria-label', COPY_SIN_SESION_BADGE);
            }
            badge.setAttribute('title', TITLE_BADGE);
        }

        /* Tarjeta "Mis sabos" del panel. El total muestra el saldo de
           BRONCE (la moneda base); plata y oro son fichas de hito y se
           muestran por separado, no se suman. */
        var card = $('misSabosCard');
        if (card) {
            card.setAttribute('aria-label', ariaSabosLabel());
            card.setAttribute('title', TITLE_BADGE);
        }
        var total = $('sabosCardTotal');
        if (total) total.textContent = saldoCargado ? formatSabos(balances.bronce) : '—';
        var bronce = $('sabosCardBronce');
        if (bronce) bronce.textContent = formatSabos(balances.bronce);
        var plata = $('sabosCardPlata');
        if (plata) plata.textContent = formatSabos(balances.plata);
        var oro = $('sabosCardOro');
        if (oro) oro.textContent = formatSabos(balances.oro);
    }

    /* ═══════════ Animaciones ═══════════ */

    function animarContador(el, desde, hasta, duracionMs, formatter) {
        if (!el) return;
        if (prefersReducedMotion() || desde === hasta) {
            el.textContent = formatter(hasta);
            return;
        }
        var inicio = null;
        function paso(now) {
            if (inicio === null) inicio = now;
            var t = Math.min(1, (now - inicio) / duracionMs);
            var suavizado = 1 - Math.pow(1 - t, 3);
            var valor = Math.round(desde + (hasta - desde) * suavizado);
            el.textContent = formatter(valor);
            if (t < 1) window.requestAnimationFrame(paso);
            else el.textContent = formatter(hasta);
        }
        window.requestAnimationFrame(paso);
    }

    function pulsarElemento(el, clase) {
        if (!el || prefersReducedMotion()) return;
        el.classList.remove('sabos-anim-bump', 'sabos-anim-shake');
        void el.offsetWidth; /* reflow: reinicia la animación si ya estaba */
        el.classList.add(clase);
        function alTerminar() {
            el.classList.remove(clase);
            el.removeEventListener('animationend', alTerminar);
        }
        el.addEventListener('animationend', alTerminar);
    }

    function mostrarChipFlotante(delta, anchorEl) {
        if (prefersReducedMotion()) return;
        var anchor = anchorEl || $('sabosHeaderBadge') || $('misSabosCard');
        if (!anchor) return;
        var rect = anchor.getBoundingClientRect();
        var chip = document.createElement('span');
        chip.className = 'sabos-float-chip ' + (delta > 0 ? 'ganancia' : 'gasto');
        chip.textContent = (delta > 0 ? '+' : '-') + Math.abs(delta);
        chip.style.left = Math.round(rect.left + (rect.width / 2)) + 'px';
        chip.style.top = Math.round(rect.bottom + 8) + 'px';
        document.body.appendChild(chip);
        window.setTimeout(function () { if (chip.parentNode) chip.parentNode.removeChild(chip); }, 1200);
    }

    function animarCambio(delta, tier, saldoAnterior, saldoNuevo) {
        var ganancia = delta > 0;
        var duracion = ganancia ? 450 : 250; /* [DS] 450ms subiendo / 250ms bajando */
        var badge = $('sabosHeaderBadge');
        var badgeValue = badge ? badge.querySelector('.sabos-badge-value') : null;

        var idPorTier = { bronce: 'sabosCardBronce', plata: 'sabosCardPlata', oro: 'sabosCardOro' };
        var chipTier = $(idPorTier[tier]);

        if (tier === 'bronce') {
            /* Badge: pulso/sacudida + contador compacto. El chip flotante
               (UNO solo) cuelga del badge, que es el elemento fijo visible. */
            pulsarElemento(badge, ganancia ? 'sabos-anim-bump' : 'sabos-anim-shake');
            if (badgeValue && saldoCargado) {
                animarContador(badgeValue, saldoAnterior, saldoNuevo, duracion, formatSabosCompact);
            }
            /* Tarjeta: número completo de bronce + chip del tier */
            pulsarElemento($('sabosCardTotal'), ganancia ? 'sabos-anim-bump' : 'sabos-anim-shake');
            animarContador($('sabosCardTotal'), saldoAnterior, saldoNuevo, duracion, formatSabos);
            pulsarElemento(chipTier, ganancia ? 'sabos-anim-bump' : 'sabos-anim-shake');
            animarContador(chipTier, saldoAnterior, saldoNuevo, duracion, formatSabos);
            mostrarChipFlotante(delta, badge);
        } else {
            /* Plata/oro (hitos): animar el chip del tier en la tarjeta */
            pulsarElemento(chipTier, ganancia ? 'sabos-anim-bump' : 'sabos-anim-shake');
            animarContador(chipTier, saldoAnterior, saldoNuevo, duracion, formatSabos);
            mostrarChipFlotante(delta, chipTier || $('misSabosCard'));
        }
    }

    /* ═══════════ Toasts ═══════════ */

    function toastPorMotivo(reason, delta) {
        var fn = REASON_TOASTS[reason];
        if (typeof fn === 'function') {
            showToastSafe(fn(Math.abs(delta)));
        } else {
            showToastSafe((delta > 0 ? '+' : '-') + Math.abs(delta) + ' sabos.');
        }
    }

    function toastPorError(error, delta, tier, saldoAnterior) {
        var msg = String((error && (error.message || error.msg)) || '');
        if (msg.indexOf('Tope diario') !== -1) {
            showToastSafe(COPY_TOPE, true); /* [DS] */
        } else if (msg.indexOf('Saldo insuficiente') !== -1) {
            var faltan = Math.abs(delta) - (saldoAnterior || 0);
            var texto = 'No te alcanza: te faltan ' + (faltan > 0 ? faltan : 'unos') + ' sabos.';
            if (faltan > 0 && faltan <= 80) texto += ' Una reseña verificada te da 40, dos y listo.'; /* [DS] */
            showToastSafe(texto, true);
        } else {
            console.warn('[sabos] acreditar_sabos:', msg);
            showToastSafe('No se pudieron mover tus sabos. Revisa tu conexión.', true);
        }
    }

    /* ═══════════ API: saldo ═══════════ */

    function getSabosBalance(tier) {
        return balances[tierValido(tier)] || 0;
    }

    function refreshSabosBalance() {
        if (!clienteSabos() || !foodieActual()) return Promise.resolve(null);
        if (refreshEnVuelo) return refreshEnVuelo; /* deduplica llamadas simultáneas */
        refreshEnVuelo = (async function () {
            try {
                var res = await clienteSabos().rpc('obtener_saldo', { p_user_id: foodieActual().id });
                if (res.error) {
                    console.warn('[sabos] obtener_saldo:', res.error.message);
                    saldoCargado = false;
                    paintSabos();
                    return null;
                }
                balances = { bronce: 0, plata: 0, oro: 0 };
                (res.data || []).forEach(function (fila) {
                    if (TIERS.indexOf(fila.tier) !== -1) balances[fila.tier] = Number(fila.balance) || 0;
                });
                saldoCargado = true;
                paintSabos();
                return { bronce: balances.bronce, plata: balances.plata, oro: balances.oro };
            } catch (e) {
                console.warn('[sabos] refreshSabosBalance:', e);
                return null;
            } finally {
                refreshEnVuelo = null;
            }
        })();
        return refreshEnVuelo;
    }

    /* ═══════════ API: ganar / gastar ═══════════ */

    async function addSabos(delta, reason, refId, tier) {
        delta = Math.floor(Number(delta) || 0);
        tier = tierValido(tier);

        /* [FIX audit/F] currentFoodie puede ser null (sesión expirada a
           mitad del flujo): guard antes de tocar nada. */
        if (!foodieActual() || !clienteSabos()) {
            showToastSafe(COPY_SIN_SESION_TOAST, true);
            return null;
        }
        if (!delta) return getSabosBalance(tier);

        var saldoAnterior = getSabosBalance(tier);
        var res;
        try {
            res = await clienteSabos().rpc('acreditar_sabos', {
                p_user_id: foodieActual().id,
                p_delta: delta,
                p_tier: tier,
                p_reason: reason || 'ajuste',
                p_ref_id: refId || null
            });
        } catch (e) {
            toastPorError(e, delta, tier, saldoAnterior);
            return null;
        }
        if (res.error) {
            toastPorError(res.error, delta, tier, saldoAnterior);
            /* Refrescar por si el servidor y el cache divergieron */
            refreshSabosBalance();
            return null;
        }

        var saldoNuevo = Math.max(0, Math.floor(Number(res.data) || saldoAnterior + delta));
        balances[tier] = saldoNuevo;
        saldoCargado = true;
        paintSabos();
        animarCambio(delta, tier, saldoAnterior, saldoNuevo);
        toastPorMotivo(reason, delta);
        return saldoNuevo;
    }

    /* ═══════════ Badge: interacción ═══════════ */

    function conectarBadge() {
        var badge = $('sabosHeaderBadge');
        if (!badge || badge._sabosConectado) return;
        badge._sabosConectado = true;
        badge.addEventListener('click', function () {
            if (!foodieActual()) {
                window.location.href = 'cuenta.html';
                return;
            }
            /* En el panel: llevar a Inicio y hacer scroll a la tarjeta */
            if (typeof window.switchPanel === 'function') {
                var btn = document.querySelector('.sidebar-link[data-panel="inicio"]');
                try { window.switchPanel('inicio', btn || null); } catch (e) { /* no romper */ }
            }
            var card = $('misSabosCard');
            if (card && typeof card.scrollIntoView === 'function') {
                card.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
            }
        });
    }

    /* ═══════════ Inicialización (la invoca el panel tras initFoodieAuth) ═══════════ */

    async function initSabosUI() {
        ensureSabosSprite();
        ensureSabosStyles();
        conectarBadge();
        inicializado = true;

        if (!clienteSabos() || !foodieActual()) {
            /* Estado "sin sesión": el panel redirige a cuenta.html, pero
               la UI queda coherente mientras tanto (y sirve para la home). */
            balances = { bronce: 0, plata: 0, oro: 0 };
            saldoCargado = false;
            paintSabos();
            return null;
        }
        var resultado = await refreshSabosBalance();
        initSabosDebug(); /* solo actúa con ?debug=sabos */
        return resultado;
    }

    /* ═══════════ Debug (?debug=sabos) ═══════════ */

    function initSabosDebug() {
        var params;
        try { params = new URLSearchParams(window.location.search); }
        catch (e) { return; }
        if (params.get('debug') !== 'sabos') return;
        if ($('sabosDebugPanel')) return;
        if (!clienteSabos() || !foodieActual()) return; /* debug requiere sesión */

        var panel = document.createElement('div');
        panel.id = 'sabosDebugPanel';
        panel.setAttribute('role', 'region');
        panel.setAttribute('aria-label', 'Debug de Sabos (solo tu cuenta)');
        panel.innerHTML =
            '<h3><span>Debug sabos</span><button type="button" id="sabosDebugClose" aria-label="Cerrar debug">×</button></h3>' +
            '<div id="sabosDebugBalances"></div>' +
            '<div id="sabosDebugBtns">' +
            '  <button type="button" data-delta="50">+50</button>' +
            '  <button type="button" data-delta="-50">-50</button>' +
            '  <button type="button" data-delta="100">+100 (tope)</button>' +
            '</div>' +
            '<div id="sabosDebugLedger"><div class="sabos-debug-empty">Cargando…</div></div>';
        document.body.appendChild(panel);

        function pintarBalancesDebug() {
            var cont = $('sabosDebugBalances');
            if (!cont) return;
            cont.innerHTML = TIERS.map(function (t) {
                return '<span>' + esc(t) + ': <b>' + formatSabos(getSabosBalance(t)) + '</b></span>';
            }).join('');
        }

        async function pintarLedgerDebug() {
            var cuerpo = $('sabosDebugLedger');
            if (!cuerpo) return;
            try {
                var res = await clienteSabos()
                    .from('sabos_ledger')
                    .select('delta, tier, reason, ref_id, created_at')
                    .order('created_at', { ascending: false })
                    .limit(20);
                if (res.error) { cuerpo.innerHTML = '<div class="sabos-debug-empty">' + esc(res.error.message) + '</div>'; return; }
                var filas = res.data || [];
                if (filas.length === 0) {
                    cuerpo.innerHTML = '<div class="sabos-debug-empty">Sin movimientos todavía.</div>';
                    return;
                }
                cuerpo.innerHTML = filas.map(function (f) {
                    var fecha = new Date(f.created_at).toLocaleString('es-CU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
                    return '<div class="sabos-debug-row ' + (f.delta > 0 ? 'pos' : 'neg') + '">' +
                        '<span>' + (f.delta > 0 ? '+' : '') + esc(f.delta) + '</span>' +
                        '<b>' + esc(f.tier) + '</b>' +
                        '<span class="sabos-debug-reason" title="' + esc(f.reason) + '">' + esc(f.reason) + '</span>' +
                        '<time>' + esc(fecha) + '</time>' +
                        '</div>';
                }).join('');
            } catch (e) {
                cuerpo.innerHTML = '<div class="sabos-debug-empty">No se pudo leer el ledger: ' + esc(e.message || e) + '</div>';
            }
        }

        panel.addEventListener('click', async function (e) {
            var cerrar = e.target.closest('#sabosDebugClose');
            if (cerrar) { panel.parentNode.removeChild(panel); return; }
            var btn = e.target.closest('button[data-delta]');
            if (!btn) return;
            btn.disabled = true;
            try {
                await addSabos(parseInt(btn.dataset.delta, 10), 'ajuste_debug', 'debug-' + Date.now(), 'bronce');
            } finally {
                btn.disabled = false;
                pintarBalancesDebug();
                pintarLedgerDebug();
            }
        });

        pintarBalancesDebug();
        pintarLedgerDebug();
    }

    /* ═══════════ Refresco al volver a la pestaña ═══════════ */

    document.addEventListener('visibilitychange', function () {
        if (document.hidden || !inicializado) return;
        if (!foodieActual()) return;
        refreshSabosBalance();
    });

    /* ═══════════ Exportar API (namespace + alias sin colisiones) ═══════════ */

    var SabormapSabos = {
        init: initSabosUI,
        initSabosUI: initSabosUI,
        addSabos: addSabos,
        getSabosBalance: getSabosBalance,
        refreshSabosBalance: refreshSabosBalance,
        initSabosDebug: initSabosDebug,
        formatSabos: formatSabos,
        formatSabosCompact: formatSabosCompact,
        saboIcon: saboIconHTML,
        TOPE_DIARIO_BRONCE: TOPE_DIARIO_BRONCE,
        COPY_NOTA: COPY_NOTA
    };
    window.SabormapSabos = SabormapSabos;

    /* Alias directos por compatibilidad con el spec — solo si el nombre
       está libre (no pisamos nada de foodies-app.js / misiones.js). */
    if (typeof window.initSabosUI === 'undefined') window.initSabosUI = initSabosUI;
    if (typeof window.addSabos === 'undefined') window.addSabos = addSabos;
    if (typeof window.getSabosBalance === 'undefined') window.getSabosBalance = getSabosBalance;
    if (typeof window.refreshSabosBalance === 'undefined') window.refreshSabosBalance = refreshSabosBalance;
    if (typeof window.initSabosDebug === 'undefined') window.initSabosDebug = initSabosDebug;
})();
