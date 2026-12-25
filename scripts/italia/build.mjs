// Giro Vagabondo (windowdude.com/italia/) — page generator.
// Reads italia/content/ (settings.json, itinerary.json, posts/*.md, pages/*.md,
// photos/*) and writes plain HTML pages into italia/**/index.html, which Vite
// then builds like every other page. Runs automatically from vite.config.js on
// every `npm run dev` / `npm run build`, so editing content is all you do.
//
// Photos are resized to 1600px and 800px JPEGs with all metadata stripped
// (that removes the GPS location phones embed) into public/italia/photos/.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, appendFileSync } from 'node:fs';
import { join, dirname, extname, basename } from 'node:path';
import { Marked } from 'marked';
import sharp from 'sharp';
import { HERO, ROUTE, HOST, JOURNAL } from './art.mjs';

const SITE = 'https://windowdude.com';
const BUILD_TIME = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
const BASE = '/italia';

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** Normalize "text" or {en, it} → {en, it}; Italian falls back to English. */
const L = (v) => (v == null ? { en: '', it: '' } : typeof v === 'string' ? { en: v, it: v } : { en: v.en ?? '', it: v.it || v.en || '' });
/** Bilingual HTML (already-safe strings). Same text → one element. */
const t = (en, it = en, tag = 'span', cls = '') => {
  const c = cls ? ` ${cls}` : '';
  if (en === it) return cls ? `<${tag} class="${cls}">${en}</${tag}>` : tag === 'span' ? en : `<${tag}>${en}</${tag}>`;
  return `<${tag} class="l-en${c}" lang="en">${en}</${tag}><${tag} class="l-it${c}" lang="it">${it}</${tag}>`;
};
/** Bilingual from content (escaped). */
const tx = (v, tag = 'span', cls = '') => { const { en, it } = L(v); return t(esc(en), esc(it), tag, cls); };
/** Google Maps search link (official Maps URLs format: no API key, no billing). */
const mapsUrl = (q) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
/**
 * Content text with links, everything else escaped:
 *   [Comacchio](map)            → Google Maps for "Comacchio, Italy"
 *   [Bari vecchia](map:Bari+Vecchia) → Google Maps for "Bari Vecchia, Italy"
 *   [Pasta Grammar](https://…)  → ordinary link (new tab)
 */
function richText(str) {
  const re = /\[([^\]]+)\]\((map(?::[^)\s]+)?|https:\/\/[^)\s]+)\)/g;
  let out = '', last = 0, m;
  while ((m = re.exec(String(str ?? '')))) {
    out += esc(str.slice(last, m.index));
    const [, text, target] = m;
    if (target.startsWith('map')) {
      const q = target.length > 3 ? target.slice(4).replace(/\+/g, ' ') : text;
      out += `<a class="g-maplink" href="${esc(mapsUrl(`${q}, Italy`))}" target="_blank" rel="noopener" title="Google Maps">${esc(text)}</a>`;
    } else {
      out += `<a href="${esc(target)}" target="_blank" rel="noopener">${esc(text)}</a>`;
    }
    last = m.index + m[0].length;
  }
  return out + esc(String(str ?? '').slice(last));
}
/** Bilingual rich text. */
const tr = (v, tag = 'span', cls = '') => { const { en, it } = L(v); return t(richText(en), richText(it), tag, cls); };
const clip = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…');
const plain = (md) => md.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#*_>`]/g, '').replace(/\s+/g, ' ').trim();

const MONTHS = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  it: ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'],
};
const MONTHS_LONG = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  it: ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'],
};
const ymd = (s) => { const [y, m, d] = String(s).split('-').map(Number); return { y, m: m - 1, d }; };
const fmtDate = (s, lang) => { const { y, m, d } = ymd(s); return lang === 'it' ? `${d} ${MONTHS_LONG.it[m]} ${y}` : `${MONTHS_LONG.en[m]} ${d}, ${y}`; };
function fmtRange(a, b, lang) {
  const A = ymd(a), B = ymd(b || a);
  const M = MONTHS[lang];
  if (a === (b || a)) return lang === 'it' ? `${A.d} ${M[A.m]}` : `${M[A.m]} ${A.d}`;
  if (A.m === B.m) return lang === 'it' ? `${A.d}–${B.d} ${M[A.m]}` : `${M[A.m]} ${A.d}–${B.d}`;
  return lang === 'it' ? `${A.d} ${M[A.m]} – ${B.d} ${M[B.m]}` : `${M[A.m]} ${A.d} – ${M[B.m]} ${B.d}`;
}
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

// ---------------------------------------------------------------------------
// Fixed vocabulary (edit labels here)
// ---------------------------------------------------------------------------
export const CATEGORIES = {
  planning: { en: 'Planning the Adventure', it: "Preparare l'avventura" },
  motorcycle: { en: 'The Motorcycle', it: 'La moto' },
  logistics: { en: 'Logistics and Preparation', it: 'Logistica e preparativi' },
  people: { en: 'People and Friendships', it: 'Persone e amicizie' },
  road: { en: 'On the Road', it: 'Sulla strada' },
  food: { en: 'Italian Food', it: 'Cucina italiana' },
  places: { en: 'Places and Discoveries', it: 'Luoghi e scoperte' },
  reflections: { en: 'Reflections', it: 'Riflessioni' },
};
const STATUS = {
  planned: { en: 'Planned', it: 'In programma' },
  confirmed: { en: 'Confirmed', it: 'Confermato' },
  visited: { en: 'Visited', it: 'Visitato' },
  skipped: { en: 'Skipped', it: 'Saltato' },
};
// Who I'll see at a stop (anonymous: never names or addresses; see content README)
const MEETUPS = {
  stay: { en: 'Staying with', it: 'Ospite di' },
  dinner: { en: 'Dinner with', it: 'Cena con' },
  coffee: { en: 'Coffee with', it: 'Caffè con' },
  tour: { en: 'Showing me around:', it: 'Mi fa da guida:' },
  ride: { en: 'Riding with', it: 'In moto con' },
  meet: { en: 'Meeting', it: 'Incontro con' },
};
const AREAS = {
  north: { en: 'The North', it: 'Il Nord' },
  centre: { en: 'Central Italy', it: 'Il Centro' },
  south: { en: 'The South', it: 'Il Sud' },
  islands: { en: 'The Islands', it: 'Le Isole' },
};
export const REGIONS = ['Abruzzo', 'Basilicata', 'Calabria', 'Campania', 'Emilia-Romagna', 'Friuli-Venezia Giulia', 'Lazio', 'Liguria', 'Lombardia', 'Marche', 'Molise', 'Piemonte', 'Puglia', 'Sardegna', 'Sicilia', 'Toscana', 'Trentino-Alto Adige', 'Umbria', "Valle d'Aosta", 'Veneto'];
export const SUGGEST_CATS = {
  town: { en: 'Small town', it: 'Piccolo paese' },
  road: { en: 'Scenic motorcycle road', it: 'Strada panoramica in moto' },
  restaurant: { en: 'Restaurant', it: 'Ristorante / trattoria' },
  dish: { en: 'Local dish', it: 'Piatto tipico' },
  coffee: { en: 'Coffee / bar', it: 'Bar / caffè' },
  gelato: { en: 'Gelateria', it: 'Gelateria' },
  landmark: { en: 'Historic landmark', it: 'Luogo storico' },
  beach: { en: 'Beach', it: 'Spiaggia' },
  festival: { en: 'Festival / sagra', it: 'Festa / sagra' },
  gem: { en: 'Hidden gem', it: 'Gemma nascosta' },
};
export const OFFERS = {
  bedroom: { en: 'A spare bedroom', it: 'Una camera libera' },
  couch: { en: 'A couch', it: 'Un divano' },
  dinner: { en: 'Dinner together', it: 'Una cena insieme' },
  coffee: { en: 'A coffee', it: 'Un caffè' },
  tour: { en: 'A local sightseeing tour', it: 'Un giro turistico in zona' },
  ride: { en: 'A day riding together', it: 'Una giornata in moto insieme' },
  tips: { en: 'Recommendations for my region', it: 'Consigli sulla mia regione' },
};

// ---------------------------------------------------------------------------
// Reading content
// ---------------------------------------------------------------------------
function readJSON(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')); }
  catch (e) { throw new Error(`${file} is not valid JSON (check for a missing comma or quote): ${e.message}`); }
}

/** Minimal front matter: `key: value` lines; lists as `a, b` or `[a, b]`. */
function readMarkdown(file) {
  const raw = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const meta = {};
  if (m) for (const line of m[1].split('\n')) {
    const kv = line.match(/^([\w-]+):\s*(.*)$/);
    if (kv) meta[kv[1].toLowerCase()] = kv[2].trim().replace(/^["']|["']$/g, '');
  }
  return { meta, body: (m ? m[2] : raw).trim() };
}
const list = (v) => (v ? String(v).replace(/^\[|\]$/g, '').split(',').map((s) => s.trim()).filter(Boolean) : []);

// ---------------------------------------------------------------------------
// Photos
// ---------------------------------------------------------------------------
const SIZES = [1600, 800];
async function processPhotos(srcDir, outDir, warn) {
  const photos = new Map(); // name -> {w, h}
  if (!existsSync(srcDir)) return photos;
  mkdirSync(outDir, { recursive: true });
  for (const name of readdirSync(srcDir)) {
    if (name.startsWith('.')) continue;
    const ext = extname(name).toLowerCase();
    if (['.heic', '.heif'].includes(ext)) { warn(`Photo "${name}" is HEIC. Re-upload it as JPEG (iPhone: Settings → Camera → Formats → Most Compatible, or share it via Safari).`); continue; }
    if (!['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) { if (name !== 'README.md') warn(`Skipped "${name}" in photos/ (not a JPEG, PNG or WebP).`); continue; }
    const src = join(srcDir, name);
    const stem = basename(name, extname(name));
    const big = join(outDir, `${stem}-${SIZES[0]}.jpg`);
    try {
      if (!existsSync(big) || statSync(big).mtimeMs < statSync(src).mtimeMs) {
        for (const w of SIZES) {
          // .rotate() applies the phone's orientation, then metadata (incl. GPS) is dropped
          await sharp(src).rotate().resize({ width: w, withoutEnlargement: true }).jpeg({ quality: 80, mozjpeg: true }).toFile(join(outDir, `${stem}-${w}.jpg`));
        }
      }
      const meta = await sharp(big).metadata();
      photos.set(name, { w: meta.width, h: meta.height, stem });
      photos.set(stem, photos.get(name));
    } catch (e) {
      warn(`Couldn't process photo "${name}": ${e.message}`);
    }
  }
  return photos;
}

// ---------------------------------------------------------------------------
// The build
// ---------------------------------------------------------------------------
export async function buildItalia({ root, command = 'build' }) {
  const content = join(root, 'italia/content');
  const outRoot = join(root, 'italia');
  const pubRoot = join(root, 'public/italia');
  const warnings = [];
  const warn = (m) => { warnings.push(m); console.warn(`⚠️  Italia: ${m}`); };

  const S = readJSON(join(content, 'settings.json'));
  const IT = readJSON(join(content, 'itinerary.json'));
  const photos = await processPhotos(join(content, 'photos'), join(pubRoot, 'photos'), warn);

  // Default share image: the hero illustration (or the hero photo if one is set)
  const ogPath = join(pubRoot, 'og.jpg');
  if (!existsSync(ogPath) || command === 'build') {
    mkdirSync(pubRoot, { recursive: true });
    await sharp(Buffer.from(HERO)).resize(1200, 630, { fit: 'cover' }).jpeg({ quality: 82 }).toFile(ogPath);
  }

  // --- photo helpers --------------------------------------------------------
  const photo = (name) => (name ? photos.get(name) || photos.get(basename(name, extname(name))) : null);
  function img(name, alt, { cls = '', sizes = '(min-width: 900px) 900px, 100vw', eager = false } = {}) {
    const p = photo(name);
    if (!p) { if (name) warn(`Photo "${name}" is referenced but isn't in italia/content/photos/.`); return ''; }
    const a = L(alt);
    const src = (w) => `${BASE}/photos/${p.stem}-${w}.jpg`;
    const h = Math.round((p.h * 800) / p.w);
    return `<img${cls ? ` class="${cls}"` : ''} src="${src(800)}" srcset="${src(800)} ${Math.min(800, p.w)}w, ${src(1600)} ${p.w}w" sizes="${sizes}" width="800" height="${h}" alt="${esc(a.en)}"${a.it !== a.en ? ` data-alt-it="${esc(a.it)}"` : ''}${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async" />`;
  }
  const ogFor = (name) => { const p = photo(name); return p ? `${SITE}${BASE}/photos/${p.stem}-1600.jpg` : `${SITE}${BASE}/og.jpg`; };

  // Markdown → HTML; image paths may be bare filenames from photos/
  const md = new Marked({ gfm: true, breaks: false });
  md.use({ renderer: {
    image({ href, title, text }) {
      const p = photo(href);
      if (p) return `<figure>${img(href, text)}${title ? `<figcaption>${esc(title)}</figcaption>` : ''}</figure>`;
      return `<img src="${esc(href)}" alt="${esc(text)}" loading="lazy" />`;
    },
    link({ href, title, tokens }) {
      const inner = this.parser.parseInline(tokens);
      const ext = /^https?:\/\//.test(href) && !href.startsWith(SITE);
      return `<a href="${esc(href)}"${title ? ` title="${esc(title)}"` : ''}${ext ? ' target="_blank" rel="noopener"' : ''}>${inner}</a>`;
    },
  } });

  // --- itinerary ----------------------------------------------------------
  const allStops = (IT.stops || []).map((s, i) => {
    for (const k of ['id', 'arrive']) if (!s[k]) throw new Error(`itinerary.json stop #${i + 1} is missing "${k}"`);
    if (!STATUS[s.status]) warn(`Stop "${s.id}": status "${s.status}" should be planned, confirmed, visited or skipped.`);
    if (!Array.isArray(s.points) || !s.points.length) warn(`Stop "${s.id}" has no map points.`);
    return { ...s, status: STATUS[s.status] ? s.status : 'planned' };
  });
  const stops = allStops.filter((s) => s.published !== false).map((s, i) => ({ ...s, n: i + 1 }));
  const ids = new Set();
  for (const s of stops) { if (ids.has(s.id)) throw new Error(`itinerary.json: two stops share the id "${s.id}"`); ids.add(s.id); }

  // "Open in Google Maps" for a stop: its mapQuery, or its English title
  const stopMaps = (st) => mapsUrl(`${st.mapQuery || L(st.title).en}, Italy`);
  // Public map data: approximate town-level points only
  const routeData = stops.map((s) => ({
    id: s.id, n: s.n, status: s.status, points: s.points || [], area: s.area || '',
    title: L(s.title), region: s.region || '', arrive: s.arrive, depart: s.depart || s.arrive,
    dates: { en: fmtRange(s.arrive, s.depart, 'en'), it: fmtRange(s.arrive, s.depart, 'it') },
    maps: stopMaps(s),
  }));

  // --- posts ----------------------------------------------------------------
  const postDir = join(content, 'posts');
  const posts = [];
  if (existsSync(postDir)) for (const f of readdirSync(postDir).filter((f) => f.endsWith('.md') && !f.endsWith('.it.md'))) {
    const { meta, body } = readMarkdown(join(postDir, f));
    if ((meta.status || 'published') !== 'published') continue;
    const fm = f.match(/^(\d{4}-\d{2}-\d{2})-(.+)\.md$/);
    const date = meta.date || (fm && fm[1]);
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) { warn(`Post "${f}" has no valid date (use date: 2028-10-12). Skipped.`); continue; }
    const slug = (meta.slug || (fm ? fm[2] : f.replace(/\.md$/, ''))).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
    const itFile = join(postDir, f.replace(/\.md$/, '.it.md'));
    const it = existsSync(itFile) ? readMarkdown(itFile) : null;
    const cat = meta.category && CATEGORIES[meta.category] ? meta.category : meta.category ? (warn(`Post "${f}": unknown category "${meta.category}".`), 'road') : 'road';
    const location = meta.location || '';
    const autoTitle = { en: location ? `${location}, ${fmtDate(date, 'en')}` : fmtDate(date, 'en'), it: location ? `${location}, ${fmtDate(date, 'it')}` : fmtDate(date, 'it') };
    const title = { en: meta.title || autoTitle.en, it: (it && it.meta.title) || meta.title_it || meta.title || autoTitle.it };
    posts.push({
      file: f, slug, date, cat, location, title, short: !meta.title,
      tags: list(meta.tags), cover: meta.cover || '', coverAlt: { en: meta.cover_alt || title.en, it: meta.cover_alt_it || meta.cover_alt || title.it },
      photos: list(meta.photos), stop: meta.stop || '',
      body: { en: body, it: it ? it.body : '' },
      excerpt: { en: clip(plain(body), 160), it: clip(plain(it ? it.body : body), 160) },
    });
  }
  posts.sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
  const seenSlug = new Set();
  for (const p of posts) { if (seenSlug.has(p.slug)) throw new Error(`Two posts have the same slug "${p.slug}". Rename one file.`); seenSlug.add(p.slug); }

  // ---------------------------------------------------------------------------
  // Layout
  // ---------------------------------------------------------------------------
  const NAV = [
    ['percorso', 'The Route', 'Il percorso'],
    ['ospitami', 'Host Me', 'Ospitami'],
    ['diario', 'Journal', 'Diario'],
    ['consigliami', 'Suggest a Stop', 'Consigliami'],
    ['chi-sono', 'About', 'Chi sono'],
    ['segui', 'Follow', 'Segui'],
  ].filter(([k]) => (k !== 'ospitami' || S.show?.hostPage !== false) && (k !== 'segui' || S.show?.followForm !== false));

  function layout({ path, title, titleIt, description, image, body, section, type = 'website', extraHead = '' }) {
    const url = `${SITE}${path}`;
    const fullTitle = title.length > 52 ? title : `${title} · Giro Vagabondo`;
    const fullTitleIt = titleIt ? (titleIt.length > 52 ? titleIt : `${titleIt} · Giro Vagabondo`) : '';
    const desc = clip(description.length < 40 ? `${description} ${L(S.tagline).en}` : description, 165);
    const nav = NAV.map(([k, en, it]) => `<li><a href="${BASE}/${k}/"${section === k ? ' aria-current="page"' : ''}>${t(en, it)}</a></li>`).join('');
    return `<!doctype html>
<html lang="en"${fullTitleIt ? ` data-title-it="${esc(fullTitleIt)}"` : ''}>
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <script>try{var q=new URLSearchParams(location.search).get('lang'),l=q==='it'||q==='en'?q:localStorage.getItem('giro-lang')||((navigator.language||'').slice(0,2)==='it'?'it':'en');if(q)localStorage.setItem('giro-lang',q);if(l==='it')document.documentElement.classList.add('lang-it')}catch(e){}</script>
    <title>${esc(fullTitle)}</title>
    <meta name="description" content="${esc(desc)}" />
    <link rel="canonical" href="${url}" />
    <link rel="alternate" type="application/rss+xml" title="Giro Vagabondo — Diario" href="${SITE}${BASE}/diario/feed.xml" />
    <link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <meta name="theme-color" content="#F6EEDF" />
    <meta property="og:type" content="${type}" />
    <meta property="og:site_name" content="Giro Vagabondo" />
    <meta property="og:locale" content="en_US" />
    <meta property="og:locale:alternate" content="it_IT" />
    <meta property="og:title" content="${esc(fullTitle)}" />
    <meta property="og:description" content="${esc(desc)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${image || `${SITE}${BASE}/og.jpg`}" />
    <meta name="twitter:card" content="summary_large_image" />${extraHead}
  </head>
  <body class="giro">
    <a class="skip-link" href="#main">${t('Skip to content', 'Vai al contenuto')}</a>
    <header class="g-header">
      <div class="g-wrap g-header-inner">
        <a class="g-brand" href="${BASE}/">Giro <em>Vagabondo</em></a>
        <div class="g-lang" role="group" aria-label="Language / Lingua">
          <button type="button" data-setlang="en" aria-label="English">EN</button><button type="button" data-setlang="it" aria-label="Italiano">IT</button>
        </div>
        <button class="g-menu" type="button" aria-expanded="false" aria-controls="g-nav"><span class="g-menu-bars" aria-hidden="true"></span><span class="visually-hidden">Menu</span></button>
        <nav id="g-nav" class="g-nav" aria-label="Giro Vagabondo"><ul>${nav}</ul></nav>
      </div>
    </header>
    <main id="main">
${body}
    </main>
    <footer class="g-footer">
      <div class="g-wrap">
        <p class="g-footer-brand">Giro Vagabondo · <span lang="it">${esc(L(S.tagline).it)}</span></p>
        <p>${t('Every date and stop is provisional until I ride it.', 'Date e tappe sono provvisorie finché non le percorro.')}</p>
        <ul class="g-footer-links">${NAV.map(([k, en, it]) => `<li><a href="${BASE}/${k}/">${t(en, it)}</a></li>`).join('')}<li><a href="${BASE}/diario/feed.xml">RSS</a></li></ul>
        <p class="g-footer-small"><a href="/">← Window Dude</a> · <a href="${BASE}/privacy/">${t('Privacy', 'Privacy')}</a> · <span class="build-stamp">Build ${BUILD_TIME}</span></p>
      </div>
    </footer>
    <script type="module" src="/src/italia/italia.js"></script>
  </body>
</html>
`;
  }

  // Common fragments --------------------------------------------------------
  const provisional = `<p class="g-provisional">${t('Provisional plan: dates and stops will change.', 'Piano provvisorio: date e tappe cambieranno.')}</p>`;
  const art = (svg, cls) => `<div class="g-art ${cls}">${svg}</div>`;
  const statusBadge = (s) => `<span class="g-status g-status--${s}">${tx(STATUS[s])}</span>`;
  const dateRange = (s) => t(fmtRange(s.arrive, s.depart, 'en'), fmtRange(s.arrive, s.depart, 'it'));
  const dataScript = (id, data) => `<script type="application/json" id="${id}">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

  function stopCard(s, { full = false } = {}) {
    const photoHtml = s.photo ? img(s.photo, s.photoAlt?.en ? s.photoAlt : s.title, { sizes: '(min-width: 900px) 420px, 100vw' }) : '';
    const visual = photoHtml || `<div class="g-stop-poster g-area--${esc(s.area || 'north')}" aria-hidden="true"><span>${esc(L(s.title).it)}</span></div>`;
    if (!full) return `<a class="g-stop-mini" href="${BASE}/percorso/#${esc(s.id)}">
        <div class="g-stop-mini-visual">${visual}</div>
        <div class="g-stop-mini-text"><span class="g-stop-num">${s.n}</span>${(s.meetups || []).length ? ` <span class="g-meet-badge">${t('Friends here', 'Amici qui')}</span>` : ''}<h3>${tx(s.title)}</h3><p>${dateRange(s)} · ${esc(s.region)}</p></div>
      </a>`;
    const ex = L(s.explore && { en: (s.explore.en || []).map(richText).join('</li><li>'), it: (s.explore.it || s.explore.en || []).map(richText).join('</li><li>') });
    const sugg = (s.suggestions || []).filter((x) => x && x.name);
    const meet = (s.meetups || []).filter((m) => m && m.note);
    return `<article class="g-stop" id="${esc(s.id)}" data-area="${esc(s.area || '')}" data-n="${s.n}">
        <div class="g-stop-visual">${visual}</div>
        <div class="g-stop-body">
          <div class="g-stop-meta"><span class="g-stop-num">${s.n}</span>${statusBadge(s.status)}</div>
          <h3>${tx(s.title)}</h3>
          <p class="g-stop-when">${dateRange(s)} · ${esc(s.region)}</p>
          ${tr(s.description, 'p')}
          ${ex.en ? `<div class="g-stop-explore"><h4>${t('Things I might explore', 'Cosa potrei scoprire')}</h4>${t(`<ul><li>${ex.en}</li></ul>`, `<ul><li>${ex.it}</li></ul>`, 'div')}</div>` : ''}
          ${meet.length ? `<div class="g-stop-meet"><h4>${t("Who I'll see", 'Chi incontrerò')}</h4><ul>${meet.map((m) => `<li><span class="g-meet-type">${tx(MEETUPS[m.type] || MEETUPS.meet)}</span> ${tx(m.note)}</li>`).join('')}</ul></div>` : ''}
          ${sugg.length ? `<div class="g-stop-sugg"><h4>${t('Suggested by friends and fellow travelers', 'Consigliati da amici e altri viaggiatori')}</h4><ul>${sugg.map((x) => `<li><strong>${/^https:\/\//.test(x.link || '') ? `<a href="${esc(x.link)}" target="_blank" rel="noopener">${esc(x.name)}</a>` : `<a class="g-maplink" href="${esc(mapsUrl(`${x.map || x.name}, Italy`))}" target="_blank" rel="noopener" title="Google Maps">${esc(x.name)}</a>`}</strong>${x.note ? ` — ${tx(x.note)}` : ''}${x.by ? ` <span class="g-muted">(${esc(x.by)})</span>` : ''}${/^https:\/\//.test(x.link || '') ? ` · <a class="g-maplink" href="${esc(mapsUrl(`${x.map || x.name}, Italy`))}" target="_blank" rel="noopener">${t('Map', 'Mappa')}</a>` : ''}</li>`).join('')}</ul></div>` : ''}
          <div class="g-stop-actions">
            <button type="button" class="g-btn g-btn--small g-btn--ghost" data-fly="${esc(s.id)}">${t('Show on map', 'Mostra sulla mappa')}</button>
            <a class="g-btn g-btn--small g-btn--ghost" href="${esc(stopMaps(s))}" target="_blank" rel="noopener">${t('Google Maps ↗', 'Google Maps ↗')}</a>
            <a class="g-btn g-btn--small" href="${BASE}/consigliami/?stop=${encodeURIComponent(s.id)}#form">${t('Suggest a place nearby', 'Consigliami un posto qui')}</a>
          </div>
        </div>
      </article>`;
  }

  function postCard(p) {
    const cover = p.cover ? img(p.cover, p.coverAlt, { sizes: '(min-width: 900px) 360px, 100vw' }) : '';
    return `<article class="g-post-card${p.short ? ' g-post-card--short' : ''}" data-cat="${p.cat}">
        <a href="${BASE}/diario/${p.slug}/">
          ${cover ? `<div class="g-post-card-img">${cover}</div>` : ''}
          <div class="g-post-card-text">
            <p class="g-kicker">${tx(CATEGORIES[p.cat])} · ${t(fmtDate(p.date, 'en'), fmtDate(p.date, 'it'))}</p>
            <h3>${tx(p.title)}</h3>
            ${t(esc(p.excerpt.en), esc(p.excerpt.it), 'p')}
          </div>
        </a>
      </article>`;
  }

  const invite = `<section class="g-section g-invite">
      <div class="g-wrap g-invite-grid">
        <a class="g-invite-card" href="${BASE}/segui/"><h3>${t('Follow along', 'Segui il viaggio')}</h3><p>${t('Occasional email updates. No account needed.', 'Aggiornamenti via email ogni tanto. Nessun account.')}</p></a>
        ${S.show?.hostPage !== false ? `<a class="g-invite-card" href="${BASE}/ospitami/"><h3>${t('Host me', 'Ospitami')}</h3><p>${t('A coffee, a dinner, a ride, a couch.', 'Un caffè, una cena, un giro in moto, un divano.')}</p></a>` : ''}
        <a class="g-invite-card" href="${BASE}/consigliami/"><h3>${t('Suggest a stop', 'Consigliami un posto')}</h3><p>${t('Towns, roads, trattorie, gelato.', 'Paesi, strade, trattorie, gelato.')}</p></a>
      </div>
    </section>`;

  // Hidden fields + honeypot + feedback area shared by every form
  const formTail = (kind, submitEn, submitIt) => `
          <input type="hidden" name="form" value="${kind}" />
          <input type="hidden" name="t" value="" />
          <input type="hidden" name="lang" value="en" />
          <div class="g-hp" aria-hidden="true"><label>Website <input type="text" name="website" tabindex="-1" autocomplete="off" /></label></div>
          <button class="g-btn g-btn--primary g-btn--wide" type="submit"><span class="g-btn-label">${t(submitEn, submitIt)}</span><span class="g-btn-busy" hidden>${t('Sending…', 'Invio in corso…')}</span></button>
          <p class="g-hint g-form-privacy">${t(`How I handle what you send: <a href="${BASE}/privacy/">privacy</a>.`, `Come tratto quello che inviate: <a href="${BASE}/privacy/">privacy</a>.`)}</p>
          <div class="g-form-status" role="status" aria-live="polite" tabindex="-1"></div>`;
  const field = (name, en, it, input, { hintEn = '', hintIt = '', req = false } = {}) => `
          <div class="g-field" data-field="${name}">
            <label for="f-${name}">${t(en, it)}${req ? ' <span class="g-req" aria-hidden="true">*</span>' : ` <span class="g-opt">${t('(optional)', '(facoltativo)')}</span>`}</label>
            ${input}
            ${hintEn ? `<p class="g-hint">${t(hintEn, hintIt || hintEn)}</p>` : ''}
          </div>`;
  const ph = (en, it) => `placeholder="${esc(en)}" data-ph-en="${esc(en)}" data-ph-it="${esc(it)}"`;
  const regionOptions = `<option value="">—</option>${REGIONS.map((r) => `<option>${esc(r)}</option>`).join('')}`;
  const consent = (en, it) => `
          <div class="g-field g-check" data-field="consent">
            <input type="checkbox" id="f-consent" name="consent" value="yes" required />
            <label for="f-consent">${t(en, it)} <span class="g-req" aria-hidden="true">*</span></label>
          </div>`;

  // ---------------------------------------------------------------------------
  // Pages
  // ---------------------------------------------------------------------------
  const pages = {};
  const write = (rel, html) => {
    const file = join(outRoot, rel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, html);
    pages[`italia/${rel}`] = `italia_${rel.replace(/\/?index\.html$/, '').replace(/[^a-z0-9]+/gi, '_') || 'home'}`;
  };

  // Clear previous output (so deleted posts disappear), keeping content/
  for (const f of readdirSync(outRoot)) if (f !== 'content') rmSync(join(outRoot, f), { recursive: true, force: true });

  const start = S.tripStart || stops[0]?.arrive;
  const end = S.tripEnd || stops.at(-1)?.depart;
  const totalDays = start && end ? days(start, end) + 1 : 42;
  const phase = ['planning', 'traveling', 'completed'].includes(S.phase) ? S.phase : 'planning';
  const tripData = { phase, start, end, totalDays, showRegion: S.show?.currentRegion !== false };

  // HOME --------------------------------------------------------------------
  const heroImg = S.heroImage ? img(S.heroImage, S.heroImageAlt?.en ? S.heroImageAlt : { en: 'Motorcycle on an Italian road', it: 'Moto su una strada italiana' }, { eager: true, sizes: '(min-width: 1000px) 960px, 100vw' }) : '';
  const tile = (key, href, en, it, svg) => {
    const tl = S.tiles?.[key] || {};
    const pic = tl.image ? img(tl.image, tl.alt?.en ? tl.alt : { en, it }, { sizes: '(min-width: 900px) 300px, 33vw' }) : '';
    return `<a class="g-tile" href="${href}"><div class="g-tile-img">${pic || art(svg, 'g-art--tile')}</div><span class="g-tile-label">${t(en, it)}</span></a>`;
  };
  const upcoming = stops.filter((s) => s.status !== 'skipped' && s.status !== 'visited').slice(0, 4);
  const phaseBlock = phase === 'planning'
    ? (S.show?.countdown !== false ? `<section class="g-section g-countdown" aria-labelledby="cd-h">
      <div class="g-wrap">
        <h2 id="cd-h" class="g-eyebrow">${t('Until departure from Milano', 'Alla partenza da Milano')}</h2>
        <div class="g-cd" data-countdown="${start}T09:00:00+02:00">
          <div><span data-cd="d">${Math.max(0, Math.ceil((Date.parse(start) - Date.now()) / 86400000))}</span><small>${t('days', 'giorni')}</small></div>
          <div><span data-cd="h">–</span><small>${t('hours', 'ore')}</small></div>
          <div><span data-cd="m">–</span><small>${t('minutes', 'minuti')}</small></div>
        </div>
        <p class="g-cd-dates">${t(`${fmtDate(start, 'en')} – ${fmtDate(end, 'en')}`, `${fmtDate(start, 'it')} – ${fmtDate(end, 'it')}`)} · ${totalDays} ${t('days', 'giorni')} · ${tx(S.distance)}</p>
      </div>
    </section>` : '')
    : phase === 'traveling'
      ? `<section class="g-section g-progress" aria-labelledby="pr-h">
      <div class="g-wrap">
        <h2 id="pr-h" class="g-eyebrow">${t('On the road', 'In viaggio')}</h2>
        <p class="g-progress-day" data-progress><span data-pr="day">–</span> ${t(`of ${totalDays} days`, `di ${totalDays} giorni`)}</p>
        <div class="g-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${totalDays}" aria-valuenow="0"><span data-pr="bar"></span></div>
        <p class="g-progress-where" data-pr="where" hidden></p>
        <p>${stops.filter((s) => s.status === 'visited').length} ${t('stops visited so far', 'tappe già visitate')} · ${posts.length} ${t('journal entries', 'pagine di diario')}</p>
      </div>
    </section>`
      : `<section class="g-section g-stats" aria-labelledby="st-h">
      <div class="g-wrap">
        <h2 id="st-h" class="g-eyebrow">${t('The journey, complete', 'Il viaggio, completato')}</h2>
        <dl class="g-stat-grid">
          <div><dt>${t('Days', 'Giorni')}</dt><dd>${totalDays}</dd></div>
          <div><dt>${t('Stops', 'Tappe')}</dt><dd>${stops.filter((s) => s.status === 'visited').length}</dd></div>
          <div><dt>${t('Distance', 'Distanza')}</dt><dd>${tx(S.distance)}</dd></div>
          <div><dt>${t('Journal entries', 'Pagine di diario')}</dt><dd>${posts.length}</dd></div>
        </dl>
      </div>
    </section>`;

  write('index.html', layout({
    path: `${BASE}/`,
    title: `${S.title} — ${L(S.subtitle).en}: Italy by Motorcycle`,
    titleIt: `${S.title} — ${L(S.subtitle).it}: l'Italia in moto`,
    description: `${L(S.tagline).en} Dru Morgan's 60th-birthday solo motorcycle loop around Italy, October–November 2028. Follow the route, host me, suggest a stop.`,
    image: S.heroImage ? ogFor(S.heroImage) : '',
    section: 'home',
    extraHead: `\n    <script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebSite', name: 'Giro Vagabondo', url: `${SITE}${BASE}/`, inLanguage: ['en', 'it'], author: { '@type': 'Person', name: 'Dru Morgan' } })}</script>`,
    body: `      <section class="g-hero">
        <div class="g-wrap">
          <div class="g-hero-card">
            <div class="g-hero-img">${heroImg || art(HERO, 'g-art--hero')}</div>
            <div class="g-hero-text">
              <h1>${esc(S.title)}</h1>
              ${tx(S.subtitle, 'p', 'g-subtitle')}
              <p class="g-tagline" lang="it">${esc(L(S.tagline).it)}</p>
              <hr />
              ${tx(S.lead, 'p', 'g-lead')}
              <div class="g-tiles">
                ${tile('route', `${BASE}/percorso/`, 'The Route', 'Il percorso', ROUTE)}
                ${S.show?.hostPage !== false ? tile('host', `${BASE}/ospitami/`, 'Host Me', 'Ospitami', HOST) : ''}
                ${tile('journal', `${BASE}/diario/`, 'The Journal', 'Il diario', JOURNAL)}
              </div>
            </div>
          </div>
        </div>
      </section>
      ${phaseBlock}
      <section class="g-section g-section--paper">
        <div class="g-wrap g-prose g-intro">
          ${tx(S.intro, 'p')}
        </div>
      </section>
      <section class="g-section" aria-labelledby="map-h">
        <div class="g-wrap">
          <div class="g-section-head"><h2 id="map-h">${t('The route so far', 'Il percorso, per ora')}</h2><a href="${BASE}/percorso/">${t('Full route →', 'Tutto il percorso →')}</a></div>
          ${provisional}
          <div class="g-map g-map--preview" data-map="preview" role="region" aria-label="Map of the planned route around Italy"><p class="g-map-loading">${t('Loading map…', 'Caricamento mappa…')}</p></div>
        </div>
      </section>
      <section class="g-section" aria-labelledby="up-h">
        <div class="g-wrap">
          <div class="g-section-head"><h2 id="up-h">${t(phase === 'planning' ? 'First stops' : 'Coming up', phase === 'planning' ? 'Le prime tappe' : 'Prossime tappe')}</h2><a href="${BASE}/percorso/">${t('All stops →', 'Tutte le tappe →')}</a></div>
          <div class="g-stop-minis">${upcoming.map((s) => stopCard(s)).join('')}</div>
        </div>
      </section>
      ${posts.length ? `<section class="g-section g-section--paper" aria-labelledby="po-h">
        <div class="g-wrap">
          <div class="g-section-head"><h2 id="po-h">${t('From the journal', 'Dal diario')}</h2><a href="${BASE}/diario/">${t('All entries →', 'Tutte le pagine →')}</a></div>
          <div class="g-post-grid">${posts.slice(0, 3).map(postCard).join('')}</div>
        </div>
      </section>` : ''}
      ${invite}
      ${dataScript('route-data', routeData)}
      ${dataScript('trip-data', tripData)}`,
  }));

  // ROUTE -------------------------------------------------------------------
  write('percorso/index.html', layout({
    path: `${BASE}/percorso/`, section: 'percorso',
    title: 'The Route — a clockwise motorcycle loop around Italy',
    titleIt: "Il percorso — un giro d'Italia in moto in senso orario",
    description: `The provisional route of Giro Vagabondo: ${stops.length} stops from Milano through Trentino, Puglia, Calabria, Sicily, Rome and Tuscany, ${fmtDate(start, 'en')} to ${fmtDate(end, 'en')}.`,
    body: `      <section class="g-page-head">
        <div class="g-wrap">
          <p class="g-eyebrow">${t(`${stops.length} stops · ${totalDays} days`, `${stops.length} tappe · ${totalDays} giorni`)} · ${tx(S.distance)}</p>
          <h1>${t('The Route', 'Il percorso')}</h1>
          ${t('A slow, clockwise loop from Milano and back. Tap a pin or a stop to see what I have in mind, and tell me what I\'m missing.', "Un lento giro in senso orario, da Milano a Milano. Toccate un segnaposto o una tappa per vedere cosa ho in mente, e ditemi cosa mi manca.", 'p', 'g-lead')}
          ${provisional}
        </div>
      </section>
      <section class="g-section g-section--tight">
        <div class="g-wrap">
          <div class="g-map g-map--full" data-map="full" role="region" aria-label="Interactive map of the planned route"><p class="g-map-loading">${t('Loading map…', 'Caricamento mappa…')}</p></div>
          <ul class="g-legend" aria-label="Legend">${Object.keys(STATUS).map((k) => `<li><span class="g-dot g-dot--${k}" aria-hidden="true"></span>${tx(STATUS[k])}</li>`).join('')}</ul>
          <p class="g-muted g-small">${t('Locations are approximate, town or area only.', 'Le posizioni sono indicative: solo paese o zona.')}</p>
        </div>
      </section>
      <section class="g-section">
        <div class="g-wrap">
          <div class="g-toggle" role="group" aria-label="Sort stops">
            <button type="button" class="is-on" data-order="date" aria-pressed="true">${t('By date', 'Per data')}</button>
            <button type="button" data-order="area" aria-pressed="false">${t('By area', 'Per zona')}</button>
          </div>
          <div class="g-stops" data-stops>${stops.map((s) => stopCard(s, { full: true })).join('\n')}</div>
        </div>
      </section>
      ${invite}
      ${dataScript('route-data', routeData)}
      ${dataScript('area-labels', AREAS)}`,
  }));

  // HOST ME -----------------------------------------------------------------
  if (S.show?.hostPage !== false) write('ospitami/index.html', layout({
    path: `${BASE}/ospitami/`, section: 'ospitami',
    title: 'Host Me — coffee, dinner, a ride or a couch along the way',
    titleIt: 'Ospitami — un caffè, una cena, un giro o un divano lungo la strada',
    description: "Passing through your town in autumn 2028? I'd love to meet: a coffee, a dinner, a day riding together, or a place to sleep. Ospitalità e amicizia.",
    image: S.tiles?.host?.image ? ogFor(S.tiles.host.image) : '',
    body: `      <section class="g-page-head">
        <div class="g-wrap g-prose">
          <p class="g-eyebrow">${t('Ospitalità', 'Ospitalità')}</p>
          <h1>${t("Let's meet along the way", 'Incontriamoci lungo la strada')}</h1>
          ${t("The best part of any trip in Italy is the people. If I'm passing near you, I'd love to stop: for an espresso at your bar, dinner at your table, a ride on your favorite road, or a tour of the corner of Italy you know best.", "La parte più bella di ogni viaggio in Italia sono le persone. Se passo vicino a voi, mi farebbe piacere fermarmi: per un espresso al vostro bar, una cena alla vostra tavola, un giro sulla vostra strada preferita, o per scoprire l'angolo d'Italia che conoscete meglio.", 'p', 'g-lead')}
          ${t("I'm happy in guesthouses and small hotels, so a bed is never expected. But if you have a spare room or a couch and you'd enjoy the company, that's a gift I'd gladly accept, and I'll bring stories from Los Angeles in return.", "Sto benissimo anche in pensioni e piccoli alberghi, quindi un letto non è mai dovuto. Ma se avete una camera libera o un divano e vi fa piacere la compagnia, è un regalo che accetto volentieri, e in cambio porto storie da Los Angeles.", 'p')}
        </div>
      </section>
      <section class="g-section g-section--paper">
        <div class="g-wrap g-two">
          <div>
            <h2>${t('You could offer', 'Potete offrire')}</h2>
            <ul class="g-ticks">${Object.values(OFFERS).map((o) => `<li>${tx(o)}</li>`).join('')}</ul>
          </div>
          <div class="g-note">
            <h2>${t('Good to know', 'Da sapere')}</h2>
            <ul>
              <li>${t('An offer is just an offer, not a booking. I\'ll write to you personally if our dates and route line up.', "Un'offerta è solo un'offerta, non una prenotazione. Vi scriverò personalmente se date e percorso coincidono.")}</li>
              <li>${t('Nothing you send is published. Your name, email and address stay private and are only seen by me.', 'Niente di quello che inviate viene pubblicato. Nome, email e indirizzo restano privati: li vedo solo io.')}</li>
              <li>${t('No street address needed now. Town and region are enough.', "Non serve l'indirizzo adesso: bastano paese e regione.")}</li>
            </ul>
          </div>
        </div>
      </section>
      <section class="g-section" id="form">
        <div class="g-wrap g-form-wrap">
          <h2>${t('Offer hospitality', "Offri ospitalità")}</h2>
          <form class="g-form" method="post" action="${BASE}/api/submit.php" data-giro-form novalidate>
            ${field('name', 'Your name', 'Il tuo nome', `<input id="f-name" name="name" type="text" autocomplete="name" maxlength="100" required />`, { req: true })}
            ${field('email', 'Email', 'Email', `<input id="f-email" name="email" type="email" autocomplete="email" maxlength="200" required />`, { req: true })}
            <div class="g-row">
              ${field('town', 'City or village', 'Città o paese', `<input id="f-town" name="town" type="text" maxlength="100" required />`, { req: true })}
              ${field('region', 'Region', 'Regione', `<select id="f-region" name="region" required>${regionOptions}</select>`, { req: true })}
            </div>
            <fieldset class="g-field g-checks" data-field="offers">
              <legend>${t('What could you offer?', 'Cosa potresti offrire?')} <span class="g-req" aria-hidden="true">*</span></legend>
              ${Object.entries(OFFERS).map(([k, o]) => `<label class="g-chip"><input type="checkbox" name="offers[]" value="${k}" /> ${tx(o)}</label>`).join('')}
            </fieldset>
            <div class="g-row">
              ${field('dates', 'Available dates', 'Date disponibili', `<input id="f-dates" name="dates" type="text" maxlength="200" ${ph('e.g. around Oct 24–26, or flexible', 'es. verso il 24–26 ottobre, o flessibile')} />`)}
              ${field('nights', 'Number of nights, if staying', 'Numero di notti, se per dormire', `<input id="f-nights" name="nights" type="number" min="0" max="14" inputmode="numeric" />`)}
            </div>
            <div class="g-row">
              ${field('wifi', 'Wi-Fi', 'Wi-Fi', `<select id="f-wifi" name="wifi"><option value="">—</option><option value="yes">${'Yes / Sì'}</option><option value="no">No</option><option value="unsure">${"Not sure / Non so"}</option></select>`)}
              ${field('parking', 'Motorcycle parking', 'Parcheggio per la moto', `<select id="f-parking" name="parking"><option value="">—</option><option value="garage">Garage / coperto</option><option value="courtyard">${'Private courtyard / Cortile privato'}</option><option value="street">${'Street / In strada'}</option><option value="unsure">${'Not sure / Non so'}</option></select>`)}
            </div>
            ${field('message', 'Message', 'Messaggio', `<textarea id="f-message" name="message" rows="5" maxlength="2000" ${ph('Tell me a little about you and your town.', 'Raccontami qualcosa di te e del tuo paese.')}></textarea>`)}
            ${consent('I agree that Dru may contact me by email about this offer. My details will not be published.', 'Acconsento a essere contattato da Dru via email per questa offerta. I miei dati non saranno pubblicati.')}
            ${formTail('host', 'Send my offer', 'Invia la mia offerta')}
          </form>
        </div>
      </section>`,
  }));

  // SUGGEST -----------------------------------------------------------------
  write('consigliami/index.html', layout({
    path: `${BASE}/consigliami/`, section: 'consigliami',
    title: 'Suggest a Stop — towns, roads and food I should not miss',
    titleIt: 'Consigliami un posto — paesi, strade e piatti da non perdere',
    description: 'Recommend a small town, a scenic motorcycle road, a trattoria, a gelateria or a hidden gem for my 2028 motorcycle trip around Italy. Consigliami un posto.',
    body: `      <section class="g-page-head">
        <div class="g-wrap g-prose">
          <p class="g-eyebrow">${t('Consigliami un posto', 'Consigliami un posto')}</p>
          <h1>${t('Where should I stop?', 'Dove mi devo fermare?')}</h1>
          ${t('The places I remember best are always the ones a local told me about. A road with perfect curves, a village nobody visits, the bar with the best cornetto in the province: tell me.', 'I posti che ricordo meglio sono sempre quelli che mi ha consigliato qualcuno del posto. Una strada con le curve perfette, un paese che nessuno visita, il bar con il cornetto migliore della provincia: ditemelo.', 'p', 'g-lead')}
          ${t('I read every suggestion myself. The ones I add to the route may appear on the route page, by place name only, plus your first name if you say so below.', 'Leggo personalmente ogni consiglio. Quelli che aggiungo al percorso possono comparire nella pagina del percorso, solo con il nome del posto, e il vostro nome se lo indicate qui sotto.', 'p', 'g-muted')}
        </div>
      </section>
      <section class="g-section g-section--paper" id="form">
        <div class="g-wrap g-form-wrap">
          <form class="g-form" method="post" action="${BASE}/api/submit.php" data-giro-form novalidate>
            ${field('place', 'Name of the place', 'Nome del posto', `<input id="f-place" name="place" type="text" maxlength="150" required ${ph('e.g. Trattoria da Nino, or SS163 Amalfitana', 'es. Trattoria da Nino, o SS163 Amalfitana')} />`, { req: true })}
            <div class="g-row">
              ${field('location', 'Town or area', 'Paese o zona', `<input id="f-location" name="location" type="text" maxlength="150" required />`, { req: true })}
              ${field('region', 'Region', 'Regione', `<select id="f-region" name="region">${regionOptions}</select>`)}
            </div>
            <div class="g-row">
              ${field('category', 'Type of place', 'Tipo di posto', `<select id="f-category" name="category" required><option value="">—</option>${Object.entries(SUGGEST_CATS).map(([k, c]) => `<option value="${k}" data-en="${esc(c.en)}" data-it="${esc(c.it)}">${esc(c.en)}</option>`).join('')}</select>`, { req: true })}
              ${field('stop', 'Near which stop?', 'Vicino a quale tappa?', `<select id="f-stop" name="stop"><option value="">—</option>${stops.map((s) => `<option value="${esc(s.id)}" data-en="${esc(L(s.title).en)}" data-it="${esc(L(s.title).it)}">${esc(L(s.title).en)}</option>`).join('')}</select>`)}
            </div>
            ${field('description', 'Why should I go?', 'Perché ci devo andare?', `<textarea id="f-description" name="description" rows="5" maxlength="2000" required></textarea>`, { req: true })}
            ${field('maps', 'Google Maps link', 'Link a Google Maps', `<input id="f-maps" name="maps" type="url" inputmode="url" maxlength="500" placeholder="https://maps.app.goo.gl/…" />`)}
            <div class="g-row">
              ${field('name', 'Your name', 'Il tuo nome', `<input id="f-name" name="name" type="text" autocomplete="name" maxlength="100" required />`, { req: true })}
              ${field('email', 'Email', 'Email', `<input id="f-email" name="email" type="email" autocomplete="email" maxlength="200" />`, { hintEn: 'Only if you would like a reply.', hintIt: 'Solo se vuoi una risposta.' })}
            </div>
            <div class="g-field g-check" data-field="credit">
              <input type="checkbox" id="f-credit" name="credit" value="yes" />
              <label for="f-credit">${t('You may show my first name with this suggestion.', 'Puoi mostrare il mio nome insieme al consiglio.')}</label>
            </div>
            ${formTail('suggest', 'Send suggestion', 'Invia il consiglio')}
          </form>
        </div>
      </section>`,
  }));

  // FOLLOW ------------------------------------------------------------------
  if (S.show?.followForm !== false) write('segui/index.html', layout({
    path: `${BASE}/segui/`, section: 'segui',
    title: 'Follow the Journey — email updates from the road',
    titleIt: 'Segui il viaggio — aggiornamenti via email dalla strada',
    description: 'Get occasional email updates as the Giro Vagabondo route is planned and ridden, October–November 2028. No account needed; unsubscribe any time.',
    body: `      <section class="g-page-head">
        <div class="g-wrap g-prose">
          <p class="g-eyebrow">${t('Segui il viaggio', 'Segui il viaggio')}</p>
          <h1>${t('Follow the journey', 'Segui il viaggio')}</h1>
          ${t("Leave your email and I'll write now and then: when the route changes, when the bike is chosen, and from the road in autumn 2028. No account, no spam, and you can leave any time.", 'Lasciate la vostra email e vi scriverò ogni tanto: quando cambia il percorso, quando scelgo la moto, e dalla strada nell\'autunno 2028. Nessun account, niente spam, e potete andarvene quando volete.', 'p', 'g-lead')}
          <p>${t(`Prefer no email? The journal has an <a href="${BASE}/diario/feed.xml">RSS feed</a>.`, `Preferite niente email? Il diario ha un <a href="${BASE}/diario/feed.xml">feed RSS</a>.`)}</p>
        </div>
      </section>
      <section class="g-section g-section--paper" id="form">
        <div class="g-wrap g-form-wrap">
          <form class="g-form" method="post" action="${BASE}/api/submit.php" data-giro-form novalidate>
            <div class="g-row">
              ${field('email', 'Email', 'Email', `<input id="f-email" name="email" type="email" autocomplete="email" maxlength="200" required />`, { req: true })}
              ${field('name', 'Name', 'Nome', `<input id="f-name" name="name" type="text" autocomplete="name" maxlength="100" />`)}
            </div>
            ${field('pref', 'Updates in', 'Aggiornamenti in', `<select id="f-pref" name="pref"><option value="en">English</option><option value="it">Italiano</option><option value="both">${'Both / Entrambe'}</option></select>`)}
            ${consent('Yes, email me updates about Giro Vagabondo. I can unsubscribe at any time.', 'Sì, inviatemi aggiornamenti su Giro Vagabondo via email. Posso cancellarmi in qualsiasi momento.')}
            ${formTail('follow', 'Follow along', 'Seguimi')}
          </form>
        </div>
      </section>
      <section class="g-section" id="unsubscribe">
        <div class="g-wrap g-form-wrap">
          <h2>${t('Unsubscribe or delete my data', 'Cancellati o elimina i miei dati')}</h2>
          ${t("Enter the address you signed up with and I'll remove it from the list. You can also simply reply \"unsubscribe\" to any update.", 'Inserite l\'indirizzo con cui vi siete iscritti e lo toglierò dalla lista. Potete anche rispondere "cancellami" a qualsiasi aggiornamento.', 'p')}
          <form class="g-form g-form--inline" method="post" action="${BASE}/api/submit.php" data-giro-form novalidate>
            ${field('email', 'Email', 'Email', `<input id="f-unsub-email" name="email" type="email" autocomplete="email" maxlength="200" required />`, { req: true }).replace('for="f-email"', 'for="f-unsub-email"')}
            <div class="g-field g-check" data-field="delete_all">
              <input type="checkbox" id="f-delete-all" name="delete_all" value="yes" />
              <label for="f-delete-all">${t('Also delete everything else I sent (hosting offers, suggestions).', 'Elimina anche tutto il resto che ho inviato (offerte di ospitalità, consigli).')}</label>
            </div>
            ${formTail('unsubscribe', 'Send', 'Invia')}
          </form>
        </div>
      </section>`,
  }));

  // PRIVACY -----------------------------------------------------------------
  const pv = (en, it) => t(en, it, 'div');
  write('privacy/index.html', layout({
    path: `${BASE}/privacy/`, section: 'privacy',
    title: 'Privacy — how Giro Vagabondo handles your details',
    titleIt: 'Privacy — come Giro Vagabondo tratta i vostri dati',
    description: 'What the Giro Vagabondo forms collect, why, where it is kept, who sees it, and how to have it deleted. Plain language, in English and Italian.',
    body: `      <section class="g-page-head">
        <div class="g-wrap g-prose">
          <p class="g-eyebrow">Privacy</p>
          <h1>${t('Your details, plainly', 'I vostri dati, in parole semplici')}</h1>
          ${t('This is a personal travel site, not a business. Here is exactly what happens to what you send me.', 'Questo è un sito di viaggio personale, non un\'attività commerciale. Ecco esattamente cosa succede a quello che mi inviate.', 'p', 'g-lead')}
        </div>
      </section>
      <section class="g-section g-section--tight">
        <div class="g-wrap g-prose g-md">
          ${pv(`
            <h2>Who I am</h2>
            <p>Dru Morgan, Los Angeles, California. I run this site myself, as part of <a href="/">windowdude.com</a>.</p>
            <h2>What I collect</h2>
            <ul>
              <li><strong>Host Me:</strong> your name, email, town and region, what you could offer, dates, number of nights, Wi-Fi, motorcycle parking, and your message.</li>
              <li><strong>Suggest a Stop:</strong> the place, its town and region, type, your description, an optional Google Maps link, your name, an optional email, and whether I may show your first name.</li>
              <li><strong>Follow:</strong> your email, an optional name, and the language you prefer.</li>
              <li><strong>Unsubscribe:</strong> your email.</li>
            </ul>
            <p>With each message I also record the date and the language of the page. To limit spam, the server keeps a one-way scrambled code made from your internet address for up to an hour; it is not your address itself and I can't read it.</p>
            <h2>Why</h2>
            <p>Only to plan this trip: to reply to you, to arrange meeting up, to consider your suggestions, and, if you follow along, to send occasional updates. Nothing is used for advertising.</p>
            <h2>What is public</h2>
            <p><strong>Nothing you send is published automatically.</strong> Your name, email, phone and address are never shown. On the route page I may describe a meetup anonymously, for example "dinner with a local family". A suggestion I add to the route shows only the place, plus your first name if you ticked that box.</p>
            <h2>Where it is kept and who sees it</h2>
            <p>Each message is emailed to my personal Gmail account and saved in a private file on this website's server (InMotion Hosting, in the United States), outside the public part of the site. Only I can see it. I don't sell, rent or share it with anyone.</p>
            <h2>How long</h2>
            <p>Until the trip is over and the thank-yous are sent. I will delete it by the end of 2029. Follower emails are kept until you unsubscribe.</p>
            <h2>Your choices</h2>
            <p>To stop updates, or to have everything you sent deleted, use the <a href="${BASE}/segui/#unsubscribe">unsubscribe form</a> (tick "also delete everything else"), or simply reply to any email from me. I'll do it promptly and confirm by email.</p>
            <h2>The website itself</h2>
            <ul>
              <li>No analytics, no advertising trackers, no cookies.</li>
              <li>Your language choice (EN/IT) is remembered in your own browser only.</li>
              <li>The route map is provided by <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Google Maps</a> (or, as a backup, <a href="https://wiki.osmfoundation.org/wiki/Privacy_Policy" target="_blank" rel="noopener">OpenStreetMap</a>). When the map loads, your browser contacts them directly, under their own privacy policies.</li>
              <li>Fonts and photos are served from this site; nothing else is loaded from third parties.</li>
            </ul>
            <p class="g-muted">Last updated: December 2026.</p>`, `
            <h2>Chi sono</h2>
            <p>Dru Morgan, Los Angeles, California. Gestisco personalmente questo sito, che fa parte di <a href="/">windowdude.com</a>.</p>
            <h2>Cosa raccolgo</h2>
            <ul>
              <li><strong>Ospitami:</strong> nome, email, paese e regione, cosa potreste offrire, date, numero di notti, Wi-Fi, parcheggio per la moto e il vostro messaggio.</li>
              <li><strong>Consigliami un posto:</strong> il posto, paese e regione, il tipo, la vostra descrizione, un link facoltativo a Google Maps, il vostro nome, un'email facoltativa e se posso mostrare il vostro nome.</li>
              <li><strong>Segui il viaggio:</strong> la vostra email, un nome facoltativo e la lingua preferita.</li>
              <li><strong>Cancellazione:</strong> la vostra email.</li>
            </ul>
            <p>Con ogni messaggio registro anche la data e la lingua della pagina. Per limitare lo spam, il server conserva per al massimo un'ora un codice cifrato in modo irreversibile ricavato dal vostro indirizzo internet: non è il vostro indirizzo e non posso leggerlo.</p>
            <h2>Perché</h2>
            <p>Solo per organizzare questo viaggio: per rispondervi, per organizzare un incontro, per valutare i vostri consigli e, se seguite il viaggio, per inviarvi aggiornamenti ogni tanto. Niente viene usato per pubblicità.</p>
            <h2>Cosa è pubblico</h2>
            <p><strong>Niente di quello che inviate viene pubblicato automaticamente.</strong> Nome, email, telefono e indirizzo non vengono mai mostrati. Nella pagina del percorso posso descrivere un incontro in forma anonima, per esempio "cena con una famiglia del posto". Un consiglio che aggiungo al percorso mostra solo il posto, e il vostro nome se avete spuntato la casella.</p>
            <h2>Dove sono conservati e chi li vede</h2>
            <p>Ogni messaggio arriva via email al mio account Gmail personale e viene salvato in un file privato sul server di questo sito (InMotion Hosting, negli Stati Uniti), fuori dalla parte pubblica del sito. Solo io posso vederli. Non li vendo, non li affitto e non li condivido con nessuno.</p>
            <h2>Per quanto tempo</h2>
            <p>Fino alla fine del viaggio e dei ringraziamenti. Li eliminerò entro la fine del 2029. Le email di chi segue il viaggio restano finché non vi cancellate.</p>
            <h2>Le vostre scelte</h2>
            <p>Per non ricevere più aggiornamenti, o per far eliminare tutto quello che avete inviato, usate il <a href="${BASE}/segui/#unsubscribe">modulo di cancellazione</a> (spuntate "elimina anche tutto il resto"), oppure rispondete a qualsiasi mia email. Lo farò rapidamente e ve lo confermerò via email.</p>
            <h2>Il sito</h2>
            <ul>
              <li>Nessuna statistica, nessun tracciamento pubblicitario, nessun cookie.</li>
              <li>La lingua scelta (EN/IT) viene ricordata solo nel vostro browser.</li>
              <li>La mappa del percorso è fornita da <a href="https://policies.google.com/privacy?hl=it" target="_blank" rel="noopener">Google Maps</a> (o, in alternativa, da <a href="https://wiki.osmfoundation.org/wiki/Privacy_Policy" target="_blank" rel="noopener">OpenStreetMap</a>). Quando la mappa si carica, il vostro browser si collega direttamente a loro, secondo le loro informative sulla privacy.</li>
              <li>Caratteri e foto sono serviti da questo sito; nient'altro viene caricato da terzi.</li>
            </ul>
            <p class="g-muted">Ultimo aggiornamento: dicembre 2026.</p>`)}
        </div>
      </section>`,
  }));

  // ABOUT -------------------------------------------------------------------
  const aboutEn = existsSync(join(content, 'pages/chi-sono.md')) ? readMarkdown(join(content, 'pages/chi-sono.md')).body : '';
  const aboutIt = existsSync(join(content, 'pages/chi-sono.it.md')) ? readMarkdown(join(content, 'pages/chi-sono.it.md')).body : '';
  write('chi-sono/index.html', layout({
    path: `${BASE}/chi-sono/`, section: 'chi-sono',
    title: 'About Me — why I\'m riding around Italy at 60',
    titleIt: "Chi sono — perché giro l'Italia in moto a 60 anni",
    description: 'Dru Morgan: a childhood in Rome, family roots in Trentino, a love of motorcycles, and a slow way of traveling. Why I\'m celebrating 60 this way.',
    image: `${SITE}/images/dru.jpg`,
    body: `      <section class="g-page-head">
        <div class="g-wrap g-prose">
          <p class="g-eyebrow">${t('Chi sono', 'Chi sono')}</p>
          <h1>${t('Ciao, I\'m Dru.', 'Ciao, sono Dru.')}</h1>
        </div>
      </section>
      <section class="g-section g-section--tight">
        <div class="g-wrap g-about">
          <img class="g-portrait" src="/images/dru.jpg" alt="Dru Morgan standing in front of his motorcycle" data-alt-it="Dru Morgan davanti alla sua moto" width="900" height="1414" loading="lazy" />
          <div class="g-prose g-md">
            ${t(md.parse(aboutEn), aboutIt ? md.parse(aboutIt) : md.parse(aboutEn), 'div')}
            ${S.show?.yoinkLink !== false ? `<p class="g-yoink">${t('I also co-founded <a href="https://yoinkadventures.com" target="_blank" rel="noopener">Yoink Adventures</a>, a free app for collecting the places you\'ve been. Expect plenty of yoinks along this route.', 'Ho anche fondato <a href="https://yoinkadventures.com" target="_blank" rel="noopener">Yoink Adventures</a>, un\'app gratuita per collezionare i luoghi visitati. Lungo questo percorso ne raccoglierò parecchi.')}</p>` : ''}
          </div>
        </div>
      </section>
      ${invite}`,
  }));

  // JOURNAL INDEX -----------------------------------------------------------
  const usedCats = [...new Set(posts.map((p) => p.cat))];
  write('diario/index.html', layout({
    path: `${BASE}/diario/`, section: 'diario',
    title: 'The Journal — Diario di viaggio',
    titleIt: 'Diario di viaggio',
    description: 'Travel journal of Giro Vagabondo: planning the trip, the motorcycle, people, food and places, then daily notes from the road around Italy in 2028.',
    image: S.tiles?.journal?.image ? ogFor(S.tiles.journal.image) : '',
    body: `      <section class="g-page-head">
        <div class="g-wrap">
          <p class="g-eyebrow">${t('Diario di viaggio', 'Diario di viaggio')}</p>
          <h1>${t('The Journal', 'Il diario')}</h1>
          ${t('Planning notes now, notes from the road in autumn 2028.', "Appunti di preparazione adesso, note dalla strada nell'autunno 2028.", 'p', 'g-lead')}
        </div>
      </section>
      <section class="g-section g-section--tight">
        <div class="g-wrap">
          ${usedCats.length > 1 ? `<div class="g-filters" role="group" aria-label="Filter by category"><button type="button" class="is-on" data-cat="" aria-pressed="true">${t('All', 'Tutti')}</button>${usedCats.map((c) => `<button type="button" data-cat="${c}" aria-pressed="false">${tx(CATEGORIES[c])}</button>`).join('')}</div>` : ''}
          ${posts.length ? `<div class="g-post-grid g-post-grid--all">${posts.map(postCard).join('')}</div>` : `<p>${t('The first entry is coming soon.', 'La prima pagina arriva presto.')}</p>`}
        </div>
      </section>
      ${invite}`,
  }));

  // POSTS -------------------------------------------------------------------
  posts.forEach((p, i) => {
    const newer = posts[i - 1], older = posts[i + 1];
    const stop = stops.find((s) => s.id === p.stop);
    const bodyEn = md.parse(p.body.en);
    const bodyIt = p.body.it ? md.parse(p.body.it) : `<p class="g-note-inline">Questa pagina è disponibile solo in inglese.</p>${bodyEn}`;
    const gallery = p.photos.length ? `<div class="g-gallery">${p.photos.map((f) => img(f, p.title, { sizes: '(min-width: 700px) 50vw, 100vw' })).join('')}</div>` : '';
    write(`diario/${p.slug}/index.html`, layout({
      path: `${BASE}/diario/${p.slug}/`, section: 'diario', type: 'article',
      title: clip(p.title.en, 60), titleIt: clip(p.title.it, 60),
      description: p.excerpt.en,
      image: ogFor(p.cover || p.photos[0]),
      extraHead: `\n    <meta property="article:published_time" content="${p.date}" />\n    <script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'BlogPosting', headline: clip(p.title.en, 110), datePublished: p.date, author: { '@type': 'Person', name: 'Dru Morgan' }, image: ogFor(p.cover || p.photos[0]), mainEntityOfPage: `${SITE}${BASE}/diario/${p.slug}/` }).replace(/</g, '\\u003c')}</script>`,
      body: `      <article class="g-article">
        <header class="g-wrap g-prose g-article-head">
          <p class="g-kicker"><a href="${BASE}/diario/">${t('Journal', 'Diario')}</a> · ${tx(CATEGORIES[p.cat])}</p>
          <h1>${tx(p.title)}</h1>
          <p class="g-article-meta"><time datetime="${p.date}">${t(fmtDate(p.date, 'en'), fmtDate(p.date, 'it'))}</time>${p.location ? ` · ${esc(p.location)}` : ''}${stop ? ` · <a href="${BASE}/percorso/#${esc(stop.id)}">${tx(stop.title)}</a>` : ''}</p>
        </header>
        ${p.cover ? `<div class="g-wrap g-article-cover">${img(p.cover, p.coverAlt, { eager: true, sizes: '(min-width: 1000px) 960px, 100vw' })}</div>` : ''}
        <div class="g-wrap g-prose g-md">
          ${t(bodyEn, bodyIt, 'div')}
        </div>
        ${gallery ? `<div class="g-wrap">${gallery}</div>` : ''}
        <footer class="g-wrap g-prose g-article-foot">
          ${p.tags.length ? `<p class="g-tags">${p.tags.map((tg) => `<span>#${esc(tg)}</span>`).join(' ')}</p>` : ''}
          <button type="button" class="g-btn g-btn--ghost g-btn--small" data-share>${t('Share', 'Condividi')}</button>
          <nav class="g-pager" aria-label="More entries">
            ${older ? `<a href="${BASE}/diario/${older.slug}/">← ${tx(older.title)}</a>` : '<span></span>'}
            ${newer ? `<a href="${BASE}/diario/${newer.slug}/">${tx(newer.title)} →</a>` : ''}
          </nav>
        </footer>
      </article>
      ${invite}`,
    }));
  });

  // Form notification address: comes from the GitHub Actions variable GIRO_NOTIFY_TO,
  // never from this public repo. Written next to submit.php as config.php (PHP, so a
  // browser asking for it gets nothing). Missing = no emails, submissions still saved.
  mkdirSync(join(pubRoot, 'api'), { recursive: true });
  const notifyTo = (process.env.GIRO_NOTIFY_TO || '').trim();
  if (notifyTo && !/^[^\s@'"\\]+@[^\s@'"\\]+\.[^\s@'"\\]+$/.test(notifyTo)) throw new Error('GIRO_NOTIFY_TO is not a valid email address');
  writeFileSync(join(pubRoot, 'api/config.php'), `<?php\n// Generated at build from GIRO_NOTIFY_TO. Do not edit or commit.\nreturn ['notify_to' => '${notifyTo}'];\n`);
  if (!notifyTo) warn('GIRO_NOTIFY_TO is not set, so form submissions will be saved on the server but NOT emailed. Add it under GitHub → Settings → Secrets and variables → Actions → Variables.');

  // Stop titles for the form handler's emails (public route info only)
  mkdirSync(join(pubRoot, 'api'), { recursive: true });
  writeFileSync(join(pubRoot, 'api/stops.json'), JSON.stringify(Object.fromEntries(stops.map((x) => [x.id, `${x.n}. ${L(x.title).en} (${fmtRange(x.arrive, x.depart, 'en')})`]))));

  // RSS feed (lets people follow without an account or email)
  const feedItems = posts.slice(0, 30).map((p) => `    <item>
      <title>${esc(p.title.en)}</title>
      <link>${SITE}${BASE}/diario/${p.slug}/</link>
      <guid>${SITE}${BASE}/diario/${p.slug}/</guid>
      <pubDate>${new Date(`${p.date}T12:00:00Z`).toUTCString()}</pubDate>
      <description>${esc(p.excerpt.en)}</description>
    </item>`).join('\n');
  mkdirSync(join(pubRoot, 'diario'), { recursive: true });
  writeFileSync(join(pubRoot, 'diario/feed.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Giro Vagabondo — Diario</title>
    <link>${SITE}${BASE}/diario/</link>
    <description>${esc(L(S.tagline).en)} ${esc(L(S.tagline).it)}</description>
    <language>en</language>
${feedItems}
  </channel>
</rss>
`);

  // Report problems where Dru can see them: the GitHub run summary
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Italia content\n- ✅ ${stops.length} stops, ${posts.length} journal entries, ${photos.size ? new Set([...photos.values()]).size : 0} photos\n${warnings.map((w) => `- ⚠️ ${w}`).join('\n')}\n`);
  }
  return { pages, warnings };
}
