// Route map on Google Maps (Maps JavaScript API + Advanced Markers).
// The key and Map ID are injected at build time from GitHub (see
// italia/content/README.md → Map). If the key is missing or Google rejects it,
// italia.js falls back to the free Leaflet map in map.js.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let loading;
function loadGoogle(key, lang) {
  if (window.google?.maps?.importLibrary) return Promise.resolve();
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    window.__giroMapsReady = () => resolve();
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&libraries=marker&language=${lang}&region=IT&callback=__giroMapsReady`;
    s.async = true;
    s.onerror = () => reject(new Error('Google Maps script could not be downloaded'));
    document.head.appendChild(s);
  });
  return loading;
}

export async function createMap(el, route, { mode, lang, key, mapId, onAuthFail }) {
  // Google calls this global when the key is invalid, restricted, or billing is off
  window.gm_authFailure = () => onAuthFail(new Error('Google rejected the Maps API key (check the website restriction, that the Maps JavaScript API is enabled, and billing)'));
  await loadGoogle(key, lang());
  // LatLngBounds lives in the 'core' library, not 'maps'
  const { Map, InfoWindow, Polyline } = await google.maps.importLibrary('maps');
  const { LatLngBounds } = await google.maps.importLibrary('core');
  const { AdvancedMarkerElement } = await google.maps.importLibrary('marker');

  const preview = mode === 'preview';
  el.innerHTML = '';
  const map = new Map(el, {
    mapId: mapId || 'DEMO_MAP_ID',
    center: { lat: 41.9, lng: 12.5 },
    zoom: 5,
    disableDefaultUI: preview,
    clickableIcons: false,
    mapTypeControl: false,
    streetViewControl: false,
    fullscreenControl: !preview,
    zoomControl: !preview,
    // Phones: two fingers move the map, one finger scrolls the page
    gestureHandling: preview ? 'none' : 'cooperative',
    keyboardShortcuts: !preview,
  });

  const all = route.flatMap((s) => s.points);
  if (!all.length) return map;
  const ll = ([lat, lng]) => ({ lat, lng });

  // Route line: solid blue up to the last visited stop, dashed terracotta after
  let lastVisited = -1;
  route.forEach((s, i) => { if (s.status === 'visited') lastVisited = i; });
  const done = route.slice(0, lastVisited + 1).flatMap((s) => s.points).map(ll);
  const ahead = route.slice(Math.max(0, lastVisited)).flatMap((s) => s.points).map(ll);
  const dash = { path: 'M 0,-1 0,1', strokeOpacity: 0.9, strokeColor: '#C4552D', scale: 3 };
  new Polyline({ map, path: ahead, strokeOpacity: 0, icons: [{ icon: dash, offset: '0', repeat: '14px' }], clickable: false });
  if (done.length > 1) new Polyline({ map, path: done, strokeColor: '#1F3A5F', strokeOpacity: 0.95, strokeWeight: 4, clickable: false });

  const info = new InfoWindow();
  const popup = (s) => {
    const l = lang();
    return `<div class="g-pop"><strong>${s.n}. ${esc(s.title[l])}</strong><br><span>${esc(s.dates[l])}${s.region ? ` · ${esc(s.region)}` : ''}</span><br><a href="#${esc(s.id)}">${l === 'it' ? 'Dettagli ↓' : 'Details ↓'}</a>${s.maps ? ` · <a href="${esc(s.maps)}" target="_blank" rel="noopener">Google Maps ↗</a>` : ''}</div>`;
  };

  // Milano is both start and end: one pin, shared by both stops
  const markers = new globalThis.Map();
  const byPlace = new globalThis.Map();
  route.forEach((s) => {
    const p = s.points[0];
    if (!p) return;
    const key2 = p.join();
    if (byPlace.has(key2)) { markers.set(s.id, byPlace.get(key2)); return; }
    const pin = document.createElement('span');
    pin.className = `g-pin g-pin--${s.status}`;
    pin.textContent = s.n;
    const m = new AdvancedMarkerElement({ map, position: ll(p), content: pin, title: `${s.n}. ${s.title.en}`, gmpClickable: !preview });
    if (!preview) m.addListener('click', () => { info.setContent(popup(s)); info.open({ map, anchor: m }); });
    const entry = { m, s };
    byPlace.set(key2, entry);
    markers.set(s.id, entry);
  });

  const bounds = new LatLngBounds();
  all.forEach((p) => bounds.extend(ll(p)));
  map.fitBounds(bounds, preview ? 16 : 32);

  if (preview) {
    el.classList.add('g-map--link');
    el.addEventListener('click', () => { location.href = '/italia/percorso/'; });
    return map;
  }

  // "Show on map" buttons on the stop cards
  document.querySelectorAll('[data-fly]').forEach((b) => b.addEventListener('click', () => {
    const s = route.find((r) => r.id === b.dataset.fly);
    if (!s) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const bb = new LatLngBounds();
    s.points.forEach((p) => bb.extend(ll(p)));
    map.fitBounds(bb, 60);
    if (s.points.length === 1) google.maps.event.addListenerOnce(map, 'idle', () => { if (map.getZoom() > 9) map.setZoom(9); });
    const e = markers.get(s.id);
    if (e) { info.setContent(popup(s)); info.open({ map, anchor: e.m }); }
  }));
  return map;
}
