// Giro Vagabondo (/italia/) — language switch, menu, countdown/progress,
// maps, route sorting, journal filters, forms. Errors show on the page
// (toast + "Page errors" box), never only in a console.
import '@fontsource-variable/fraunces';
import '@fontsource-variable/fraunces/wght-italic.css';
import '@fontsource-variable/dm-sans';
import './italia.css';

// ---------------------------------------------------------------------------
// Visible messages and errors
// ---------------------------------------------------------------------------
let toastHost;
export function showToast(message, type = 'info', ms = 6000) {
  if (!toastHost) {
    toastHost = document.createElement('div');
    toastHost.className = 'g-toasts';
    toastHost.setAttribute('role', 'status');
    toastHost.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastHost);
  }
  const el = document.createElement('div');
  el.className = `g-toast g-toast--${type}`;
  el.textContent = message;
  el.addEventListener('click', () => el.remove());
  toastHost.appendChild(el);
  if (ms) setTimeout(() => el.remove(), ms);
}

export function reportError(label, err) {
  const text = err && err.stack ? err.stack : String(err);
  showToast(`${label}: ${err && err.message ? err.message : text}`, 'error', 10000);
  let box = document.getElementById('error-log');
  if (!box) {
    box = document.createElement('details');
    box.id = 'error-log';
    box.className = 'g-error-log';
    box.innerHTML = '<summary>Page errors (tap to view)</summary><pre></pre>';
    document.body.appendChild(box);
  }
  box.querySelector('pre').textContent += `[${new Date().toLocaleTimeString()}] ${label}\n${text}\n\n`;
}
window.addEventListener('error', (e) => reportError('Error', e.error || e.message));
window.addEventListener('unhandledrejection', (e) => reportError('Promise error', e.reason));

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const readJSON = (id) => { const el = document.getElementById(id); return el ? JSON.parse(el.textContent) : null; };

// ---------------------------------------------------------------------------
// Language (EN / IT). The inline script in <head> sets the class before paint;
// this keeps buttons, titles, placeholders, alts and option labels in step.
// ---------------------------------------------------------------------------
const html = document.documentElement;
const titleEn = document.title;
export const lang = () => (html.classList.contains('lang-it') ? 'it' : 'en');

function applyLang(l) {
  html.classList.toggle('lang-it', l === 'it');
  html.lang = l;
  try { localStorage.setItem('giro-lang', l); } catch { /* private mode */ }
  document.title = l === 'it' && html.dataset.titleIt ? html.dataset.titleIt : titleEn;
  $$('[data-setlang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.setlang === l)));
  $$('[data-ph-en]').forEach((el) => { el.placeholder = el.dataset[l === 'it' ? 'phIt' : 'phEn']; });
  $$('img[data-alt-it]').forEach((img) => {
    if (!img.dataset.altEn) img.dataset.altEn = img.alt;
    img.alt = l === 'it' ? img.dataset.altIt : img.dataset.altEn;
  });
  $$('option[data-en]').forEach((o) => { o.textContent = o.dataset[l]; });
  $$('input[name="lang"]').forEach((i) => { i.value = l; });
  document.dispatchEvent(new CustomEvent('giro:lang', { detail: l }));
}

// ---------------------------------------------------------------------------
// Header menu
// ---------------------------------------------------------------------------
function initMenu() {
  const btn = $('.g-menu');
  const nav = $('#g-nav');
  if (!btn || !nav) return;
  btn.addEventListener('click', () => {
    const open = btn.getAttribute('aria-expanded') !== 'true';
    btn.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('is-open', open);
  });
}

// ---------------------------------------------------------------------------
// Countdown (planning) and progress (traveling)
// ---------------------------------------------------------------------------
function initCountdown() {
  const el = $('[data-countdown]');
  if (!el) return;
  const target = Date.parse(el.dataset.countdown);
  const tick = () => {
    const ms = Math.max(0, target - Date.now());
    $('[data-cd="d"]', el).textContent = Math.floor(ms / 86400000).toLocaleString();
    $('[data-cd="h"]', el).textContent = Math.floor((ms / 3600000) % 24);
    $('[data-cd="m"]', el).textContent = Math.floor((ms / 60000) % 60);
  };
  tick();
  setInterval(tick, 30000);
}

function initProgress() {
  const el = $('[data-progress]');
  const trip = readJSON('trip-data');
  if (!el || !trip) return;
  const day = Math.min(trip.totalDays, Math.max(0, Math.floor((Date.now() - Date.parse(`${trip.start}T00:00:00+01:00`)) / 86400000) + 1));
  $('[data-pr="day"]').textContent = (lang() === 'it' ? 'Giorno ' : 'Day ') + day;
  const bar = $('[data-pr="bar"]');
  bar.style.width = `${(day / trip.totalDays) * 100}%`;
  bar.parentElement.setAttribute('aria-valuenow', String(day));
  // Approximate area only: the planned stop for today's date (never a live position)
  const route = readJSON('route-data') || [];
  const today = new Date().toISOString().slice(0, 10);
  const here = route.find((s) => s.arrive <= today && today <= s.depart);
  const where = $('[data-pr="where"]');
  if (trip.showRegion && here && where) {
    const set = () => { where.textContent = `${lang() === 'it' ? 'Più o meno da queste parti: ' : 'Somewhere around: '}${here.title[lang()]}${here.region ? `, ${here.region}` : ''}`; };
    set();
    where.hidden = false;
    document.addEventListener('giro:lang', set);
  }
}

// ---------------------------------------------------------------------------
// Maps (Leaflet loads only when a map scrolls near the screen)
// ---------------------------------------------------------------------------
// Google Maps when a key was set at build time (GitHub secret GOOGLE_MAPS_KEY),
// otherwise, or if Google fails or rejects the key, the free Leaflet map.
/* global __GMAPS_KEY__, __GMAPS_MAP_ID__ */
const GMAPS_KEY = typeof __GMAPS_KEY__ === 'string' ? __GMAPS_KEY__ : '';
const GMAPS_MAP_ID = typeof __GMAPS_MAP_ID__ === 'string' ? __GMAPS_MAP_ID__ : '';
let googleFailed = false;

function loadLeaflet(el, route) {
  return import('./map.js').then((m) => m.createMap(el, route, { mode: el.dataset.map, lang }));
}

function initMaps() {
  const els = $$('[data-map]');
  if (!els.length) return;
  const route = readJSON('route-data') || [];
  const unavailable = (el, e) => {
    el.innerHTML = `<p class="g-map-loading">${lang() === 'it' ? 'Mappa non disponibile.' : 'Map unavailable.'}</p>`;
    reportError('Map failed to load', e);
  };
  const fallBack = (el, e) => {
    googleFailed = true;
    showToast(`Google Maps: ${e.message}. Showing the backup map.`, 'error', 12000);
    el.innerHTML = '';
    el.classList.remove('g-map--link');
    loadLeaflet(el, route).catch((e2) => unavailable(el, e2));
  };
  const load = (el) => {
    if (!GMAPS_KEY || googleFailed) return loadLeaflet(el, route).catch((e) => unavailable(el, e));
    return import('./gmap.js')
      .then((m) => m.createMap(el, route, {
        mode: el.dataset.map, lang, key: GMAPS_KEY, mapId: GMAPS_MAP_ID,
        onAuthFail: (e) => els.forEach((x) => fallBack(x, e)),
      }))
      .catch((e) => fallBack(el, e));
  };
  if (!('IntersectionObserver' in window)) { els.forEach(load); return; }
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (e.isIntersecting) { io.unobserve(e.target); load(e.target); }
  }), { rootMargin: '300px' });
  els.forEach((el) => io.observe(el));
}

// ---------------------------------------------------------------------------
// Route page: by date / by area
// ---------------------------------------------------------------------------
function initRouteOrder() {
  const wrap = $('[data-stops]');
  if (!wrap) return;
  const cards = $$('.g-stop', wrap);
  const labels = readJSON('area-labels') || {};
  const order = ['north', 'centre', 'south', 'islands'];
  function render(mode) {
    wrap.innerHTML = '';
    if (mode === 'date') { cards.forEach((c) => wrap.appendChild(c)); return; }
    for (const area of order) {
      const group = cards.filter((c) => c.dataset.area === area);
      if (!group.length) continue;
      const h = document.createElement('h3');
      h.className = 'g-area-head';
      h.innerHTML = `<span class="l-en" lang="en">${labels[area]?.en || area}</span><span class="l-it" lang="it">${labels[area]?.it || area}</span>`;
      wrap.appendChild(h);
      group.forEach((c) => wrap.appendChild(c));
    }
    cards.filter((c) => !order.includes(c.dataset.area)).forEach((c) => wrap.appendChild(c));
  }
  $$('[data-order]').forEach((b) => b.addEventListener('click', () => {
    $$('[data-order]').forEach((x) => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    render(b.dataset.order);
  }));
}

// ---------------------------------------------------------------------------
// Journal: category filter
// ---------------------------------------------------------------------------
function initFilters() {
  const btns = $$('.g-filters [data-cat]');
  btns.forEach((b) => b.addEventListener('click', () => {
    btns.forEach((x) => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    $$('.g-post-card').forEach((c) => { c.hidden = !!b.dataset.cat && c.dataset.cat !== b.dataset.cat; });
  }));
}

// ---------------------------------------------------------------------------
// Share
// ---------------------------------------------------------------------------
function initShare() {
  $$('[data-share]').forEach((b) => b.addEventListener('click', async () => {
    const data = { title: document.title, url: location.href.split('?')[0] };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(data.url); showToast(lang() === 'it' ? 'Link copiato.' : 'Link copied.', 'success'); }
    } catch (e) { if (e.name !== 'AbortError') reportError('Share', e); }
  }));
}

// ---------------------------------------------------------------------------
// Forms → /italia/api/submit.php
// ---------------------------------------------------------------------------
const MSG = {
  en: {
    host: 'Grazie! Your offer reached me. Remember it\'s an offer, not a booking: I\'ll write to you personally if our dates and route line up.',
    suggest: 'Grazie! Your suggestion reached me. I read every one before anything appears on the site.',
    follow: 'You\'re on the list. Nothing has been emailed to you yet; updates will come from me when there\'s news.',
    unsubscribe: 'Got it. I\'ll remove this address, and delete everything else you sent if you ticked that box. I\'ll confirm by email.',
    invalid: 'Please check the highlighted fields.',
    offers: 'Choose at least one thing you could offer.',
    network: 'Couldn\'t reach the server. Check your connection and try again; nothing was sent.',
    server: 'Something went wrong on the server, so your message may not have been saved. Please try again later.',
    rate: 'Too many messages from this connection. Please try again in an hour.',
  },
  it: {
    host: 'Grazie! La tua offerta mi è arrivata. Ricorda: è un\'offerta, non una prenotazione. Ti scriverò personalmente se date e percorso coincidono.',
    suggest: 'Grazie! Il tuo consiglio mi è arrivato. Li leggo tutti prima che qualcosa compaia sul sito.',
    follow: 'Sei nella lista. Per ora non ti è stata inviata nessuna email: gli aggiornamenti arriveranno da me quando ci saranno novità.',
    unsubscribe: 'Ricevuto. Toglierò questo indirizzo e, se avete spuntato la casella, eliminerò tutto il resto. Ve lo confermerò via email.',
    invalid: 'Controlla i campi evidenziati.',
    offers: 'Scegli almeno una cosa che potresti offrire.',
    network: 'Impossibile raggiungere il server. Controlla la connessione e riprova: non è stato inviato nulla.',
    server: 'Qualcosa è andato storto sul server: il messaggio potrebbe non essere stato salvato. Riprova più tardi.',
    rate: 'Troppi messaggi da questa connessione. Riprova tra un\'ora.',
  },
};

function initForms() {
  const loadedAt = Date.now();
  // Pre-select the stop when arriving from "Suggest a place nearby"
  const stop = new URLSearchParams(location.search).get('stop');
  if (stop && $('#f-stop')) $('#f-stop').value = stop;

  $$('[data-giro-form]').forEach((form) => {
    const status = $('.g-form-status', form);
    const btn = $('button[type="submit"]', form);
    const say = (text, type) => {
      status.textContent = text;
      status.className = `g-form-status g-form-status--${type}`;
      status.focus({ preventScroll: true });
      status.scrollIntoView({ block: 'center', behavior: 'smooth' });
    };
    form.addEventListener('input', (e) => {
      const f = e.target.closest('.g-field');
      if (f) f.classList.remove('is-invalid');
      e.target.removeAttribute('aria-invalid');
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const kind = form.elements.form.value;
      const m = MSG[lang()];
      form.elements.t.value = String(Math.round((Date.now() - loadedAt) / 1000));
      form.elements.lang.value = lang();

      // Client-side checks (the server checks everything again)
      $$('.is-invalid', form).forEach((f) => f.classList.remove('is-invalid'));
      let bad = $$('input, select, textarea', form).filter((el) => el.name !== 'website' && !el.checkValidity());
      bad.forEach((el) => { el.setAttribute('aria-invalid', 'true'); el.closest('.g-field')?.classList.add('is-invalid'); });
      let note = m.invalid;
      if (kind === 'host' && !$$('input[name="offers[]"]:checked', form).length) {
        $('[data-field="offers"]', form).classList.add('is-invalid');
        bad = bad.concat($('[data-field="offers"] input', form));
        if (bad.length === 1) note = m.offers;
      }
      if (bad.length) { say(note, 'error'); bad[0].focus(); return; }

      btn.disabled = true;
      $('.g-btn-label', btn).hidden = true;
      $('.g-btn-busy', btn).hidden = false;
      try {
        let res;
        try {
          res = await fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } });
        } catch {
          say(m.network, 'error');
          return;
        }
        let data = null;
        try { data = await res.json(); } catch { /* not JSON */ }
        if (res.ok && data && data.ok) {
          say(m[kind], 'success');
          form.reset();
          return;
        }
        if (data && data.error === 'validation' && Array.isArray(data.fields)) {
          data.fields.forEach((name) => {
            const f = $(`[data-field="${name}"]`, form);
            if (f) f.classList.add('is-invalid');
          });
          say(m.invalid, 'error');
          return;
        }
        if (res.status === 429) { say(m.rate, 'error'); return; }
        say(m.server, 'error');
        reportError(`Form "${kind}" HTTP ${res.status}`, new Error(data && data.detail ? data.detail : res.statusText || 'No JSON response'));
      } finally {
        btn.disabled = false;
        $('.g-btn-label', btn).hidden = false;
        $('.g-btn-busy', btn).hidden = true;
      }
    });
  });
}

// ---------------------------------------------------------------------------
function run(name, fn) { try { fn(); } catch (e) { reportError(name, e); } }
$$('[data-setlang]').forEach((b) => b.addEventListener('click', () => applyLang(b.dataset.setlang)));
applyLang(lang());
run('Menu', initMenu);
run('Countdown', initCountdown);
run('Progress', initProgress);
run('Map', initMaps);
run('Route', initRouteOrder);
run('Journal filter', initFilters);
run('Share', initShare);
run('Forms', initForms);
