// Backup route map (Leaflet + OpenStreetMap's own tiles; no API key). Used when
// Google Maps isn't configured or fails. (CARTO's free tiles now require a key.)
// Points are approximate, town-level only, straight from itinerary.json.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function createMap(el, route, { mode, lang }) {
  el.innerHTML = '';
  const preview = mode === 'preview';
  const touch = matchMedia('(pointer: coarse)').matches;
  const map = L.map(el, {
    scrollWheelZoom: false,
    zoomControl: !preview,
    // On phones a full-width map would trap the page scroll, so dragging starts
    // off; one tap on "Move the map" turns it on.
    dragging: !preview && !touch,
    tap: false,
    attributionControl: true,
  });
  map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
  L.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 18 }).addTo(map);

  const all = route.flatMap((s) => s.points);
  if (!all.length) return map;

  // Route line: solid up to the last visited stop, dashed after
  let lastVisited = -1;
  route.forEach((s, i) => { if (s.status === 'visited') lastVisited = i; });
  const done = route.slice(0, lastVisited + 1).flatMap((s) => s.points);
  const ahead = route.slice(Math.max(0, lastVisited)).flatMap((s) => s.points);
  L.polyline(ahead, { color: '#C4552D', weight: preview ? 3 : 4, opacity: 0.85, dashArray: '8 8', interactive: false }).addTo(map);
  if (done.length > 1) L.polyline(done, { color: '#1F3A5F', weight: preview ? 3 : 4, opacity: 0.95, interactive: false }).addTo(map);

  const markers = new Map();
  const popup = (s) => {
    const l = lang();
    return `<div class="g-pop"><strong>${s.n}. ${esc(s.title[l])}</strong><br><span>${esc(s.dates[l])}${s.region ? ` · ${esc(s.region)}` : ''}</span>${
      preview ? '' : `<br><a href="#${esc(s.id)}" data-pop-card="${esc(s.id)}">${l === 'it' ? 'Dettagli ↓' : 'Details ↓'}</a>${s.maps ? ` · <a href="${esc(s.maps)}" target="_blank" rel="noopener">Google Maps ↗</a>` : ''}`}</div>`;
  };
  // Milano is both start and end: one pin, shared by both stops
  const byPlace = new Map();
  route.forEach((s) => {
    const [lat, lng] = s.points[0] || [];
    if (lat == null) return;
    const key = `${lat},${lng}`;
    if (byPlace.has(key)) { markers.set(s.id, byPlace.get(key)); return; }
    const icon = L.divIcon({ className: '', html: `<span class="g-pin g-pin--${s.status}">${s.n}</span>`, iconSize: [28, 28], iconAnchor: [14, 14] });
    const m = L.marker([lat, lng], { icon, title: s.title.en, keyboard: !preview }).addTo(map);
    if (!preview) m.bindPopup(() => popup(s));
    byPlace.set(key, m);
    markers.set(s.id, m);
  });

  map.fitBounds(L.latLngBounds(all), { padding: preview ? [16, 16] : [24, 24] });

  if (preview) {
    // The preview is a picture with a link: tapping it opens the full route
    el.classList.add('g-map--link');
    el.addEventListener('click', () => { location.href = '/italia/percorso/'; });
    map.doubleClickZoom.disable();
    map.boxZoom.disable();
    map.keyboard.disable();
    map.touchZoom.disable();
    return map;
  }

  if (touch) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'g-map-unlock';
    const label = () => (lang() === 'it' ? 'Tocca per muovere la mappa' : 'Tap to move the map');
    btn.textContent = label();
    document.addEventListener('giro:lang', () => { btn.textContent = label(); });
    btn.addEventListener('click', () => { map.dragging.enable(); btn.remove(); });
    el.appendChild(btn);
  }

  // "Show on map" buttons on the stop cards
  document.querySelectorAll('[data-fly]').forEach((b) => b.addEventListener('click', () => {
    const s = route.find((r) => r.id === b.dataset.fly);
    if (!s) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    map.flyToBounds(L.latLngBounds(s.points), { maxZoom: 9, padding: [40, 40], duration: 0.8 });
    const m = markers.get(s.id);
    if (m) setTimeout(() => m.openPopup(), 850);
  }));
  return map;
}
