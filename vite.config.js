import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { buildItalia } from './scripts/italia/build.mjs';

const root = import.meta.dirname;

// Each build gets an ID that's added to the CSS/JS links (site.css?v=ID). Caches
// (InMotion's NGINX ignores our no-cache headers) then always pair a page with
// the CSS/JS from the same build, so a page can never mix new HTML with old CSS.
const BUILD_ID = Date.now().toString(36);
const versionAssets = {
  name: 'version-assets',
  transformIndexHtml: {
    order: 'post',
    handler: (html) => html.replace(/(\/assets\/[\w-]+\.(?:css|js))(?=")/g, `$1?v=${BUILD_ID}`),
  },
};

// ---------------------------------------------------------------------------
// Las Vegas launch switch — the ONE place to change the launch date.
// Before this date pages said "Coming January 2027"; from this date on, every
// build says "Now serving". (Switched on 2026-11-26 when the crew arrived.) The deploy workflow also rebuilds on its own on the
// 1st and 15th of each month, so the switch flips without anyone touching it.
// In HTML, wrap text in <!--vegas-soon-->…<!--/vegas-soon--> or
// <!--vegas-open-->…<!--/vegas-open-->; only the matching one is kept.
// ---------------------------------------------------------------------------
const VEGAS_LAUNCH = '2026-11-26';
const VEGAS_OPEN = new Date() >= new Date(`${VEGAS_LAUNCH}T00:00:00-08:00`);
const vegasSwitch = {
  name: 'vegas-switch',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) =>
      html
        .replace(/<!--vegas-(soon|open)-->([\s\S]*?)<!--\/vegas-\1-->/g, (_, phase, inner) =>
          (phase === 'open') === VEGAS_OPEN ? inner : '',
        ),
  },
};

// ---------------------------------------------------------------------------
// Las Vegas details — the ONE place to fill these in. Leave a value '' until
// it's real: anything that depends on an empty value stays hidden, and the
// phone falls back to the LA number. Never put a placeholder here.
//   In HTML: %VEGAS_PHONE%, %VEGAS_PHONE_TEL% (+17025551234 form) and
//   %VEGAS_PHONE_LD% (+1-702-555-1234 form) are swapped in at build time, and
//   <!--if:KEY-->…<!--/if:KEY--> is kept only when VEGAS.KEY is filled in.
// ---------------------------------------------------------------------------
const VEGAS = {
  phone: '', // e.g. '(702) 555-1234' — the 702 number
  nvBusinessLicense: '', // Nevada State Business License number
  clarkCountyLicense: '', // Clark County / City of Las Vegas / Henderson business license number
  crewLead: '', // first name of the Vegas crew lead, e.g. 'Carlos'
  crewLeadYears: '', // years with Window Dude, e.g. '9'
  // Vegas-only listings (Google Business Profile, Yelp, Nextdoor…) once they exist
  sameAs: [],
};
const LA_PHONE = '(818) 584-1969';
const digits = (p) => p.replace(/\D/g, '').replace(/^1?(\d{10})$/, '$1');
const vegasPhone = VEGAS.phone || LA_PHONE;
if (VEGAS.phone && digits(VEGAS.phone).length !== 10) throw new Error(`VEGAS.phone "${VEGAS.phone}" isn't a 10-digit US number`);
const d = digits(vegasPhone);
const VEGAS_TOKENS = {
  '%VEGAS_PHONE%': vegasPhone,
  '%VEGAS_PHONE_TEL%': `+1${d}`,
  '%VEGAS_PHONE_LD%': `+1-${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`,
  '%VEGAS_NV_LICENSE%': VEGAS.nvBusinessLicense,
  '%VEGAS_CLARK_LICENSE%': VEGAS.clarkCountyLicense,
  '%VEGAS_CREW_LEAD%': VEGAS.crewLead,
  '%VEGAS_CREW_YEARS%': VEGAS.crewLeadYears,
  '"%VEGAS_SAME_AS%"': JSON.stringify(VEGAS.sameAs),
};
const vegasDetails = {
  name: 'vegas-details',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => {
      // Repeat so <!--if:--> blocks nested inside other blocks are handled too
      let out = html;
      for (let prev = ''; prev !== out; ) {
        prev = out;
        out = out.replace(/<!--if:(\w+)-->([\s\S]*?)<!--\/if:\1-->/g, (_, key, inner) => {
          if (!(key in VEGAS)) throw new Error(`<!--if:${key}--> doesn't match a VEGAS setting in vite.config.js`);
          const v = VEGAS[key];
          return (Array.isArray(v) ? v.length : String(v).trim()) ? inner : '';
        });
      }
      return Object.entries(VEGAS_TOKENS).reduce((s, [token, value]) => s.split(token).join(value), out);
    },
  },
};

// ---------------------------------------------------------------------------
// FAQ structured data — built from the page's own visible FAQ, so what Google
// reads always matches what visitors see. Add data-faq-schema to a section and
// every <details><summary>Question</summary><p>Answer</p></details> inside it
// becomes a FAQPage entry. Runs after the Vegas switch, so only text that
// actually ships is included.
// ---------------------------------------------------------------------------
const plain = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const faqSchema = {
  name: 'faq-schema',
  transformIndexHtml: {
    order: 'post',
    handler: (html) => {
      const section = (html.match(/<section[^>]*data-faq-schema[^>]*>([\s\S]*?)<\/section>/) || [])[1];
      if (!section) return html;
      const mainEntity = [...section.matchAll(/<details>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g)].map(
        ([, q, a]) => ({ '@type': 'Question', name: plain(q), acceptedAnswer: { '@type': 'Answer', text: plain(a) } }),
      );
      if (!mainEntity.length) throw new Error('data-faq-schema section has no <details> questions');
      const json = JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity }, null, 2);
      return html.replace('</head>', `    <script type="application/ld+json">\n${json}\n    </script>\n  </head>`);
    },
  },
};

// ---------------------------------------------------------------------------
// Sitemap is generated from the pages below on every build (never goes stale).
// 404 is left out; everything else is listed with today's date.
// ---------------------------------------------------------------------------
const SITE_URL = 'https://windowdude.com';
const sitemap = {
  name: 'sitemap',
  apply: 'build',
  closeBundle() {
    const today = new Date().toISOString().slice(0, 10);
    const urls = Object.keys(PAGES)
      .filter((p) => !PRIVATE_PAGES.includes(p))
      .map((p) => `${SITE_URL}/${p.replace(/index\.html$/, '')}`)
      .map((loc) => `  <url><loc>${loc}</loc><lastmod>${today}</lastmod></url>`)
      .join('\n');
    writeFileSync(
      resolve(root, 'dist/sitemap.xml'),
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
    );
  },
};

// Vite only builds /index.html by default — every page must be listed here.
// When you add a page: create /<folder>/index.html, then add a line below.
// (The sitemap and the SEO check pick it up automatically.)
// Pages kept out of the sitemap and search (the SEO check requires noindex on them)
const PRIVATE_PAGES = ['404.html', 'quote-tool/index.html'];
const PAGES = {
  'index.html': 'home',
  'about/index.html': 'about',
  'las-vegas/index.html': 'lasVegas',
  'trusted-pros/index.html': 'trustedPros',
  'privacy-policy/index.html': 'privacyPolicy',
  '404.html': 'notFound',
  'quote-tool/index.html': 'quoteTool', // private: noindex, not in sitemap
};

// Giro Vagabondo (/italia/): pages are generated from italia/content/ on every
// dev/build run and added to PAGES here (so the sitemap includes them too).
export default defineConfig(async ({ command }) => {
  const italia = await buildItalia({ root, command });
  Object.assign(PAGES, italia.pages);
  return {
  base: '/',
  plugins: [vegasSwitch, vegasDetails, versionAssets, faqSchema, sitemap],
  define: {
    // Shown on the home page so you can confirm a deploy actually went live
    __BUILD_TIME__: JSON.stringify(
      new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC',
    ),
    __VEGAS_OPEN__: JSON.stringify(VEGAS_OPEN),
    // Italia route map: Google Maps key + Map ID from GitHub (Settings → Secrets
    // and variables → Actions). Empty = the free Leaflet map is used instead.
    __GMAPS_KEY__: JSON.stringify(process.env.GOOGLE_MAPS_KEY || ''),
    __GMAPS_MAP_ID__: JSON.stringify(process.env.GOOGLE_MAPS_MAP_ID || ''),
    __VEGAS_PHONE__: JSON.stringify({ display: vegasPhone, tel: `+1${d}` }),
  },
  build: {
    rollupOptions: {
      // Stable file names (no content hash). A stale cached HTML page then still
      // finds the current CSS/JS instead of a deleted hashed file (blank-page bug).
      // .htaccess makes browsers revalidate /assets/ so updates show immediately.
      output: {
        entryFileNames: 'assets/[name].js',
        // Exception: the lazily loaded Italia map code (gmap.js, map.js) gets a new
        // name each build. Pages import it from inside italia.js, so ?v= can't
        // reach it, and Safari/NGINX would keep serving an old copy.
        chunkFileNames: (chunk) => (['gmap', 'map'].includes(chunk.name) ? 'assets/[name]-[hash].js' : 'assets/[name].js'),
        assetFileNames: 'assets/[name][extname]',
      },
      input: Object.fromEntries(Object.entries(PAGES).map(([file, name]) => [name, resolve(root, file)])),
    },
  },
};
});
