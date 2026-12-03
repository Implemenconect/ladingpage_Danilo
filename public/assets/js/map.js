import { html, ic, raw, esc, safeHref, loadLeaflet, PLACE_META, state } from './lib.js';
import { icon } from './icons.js';

/**
 * Interactive city map (Leaflet + OpenStreetMap tiles) with category chips.
 * @param {HTMLElement} host  element that receives chips + map
 * @param {Array} places      published places
 */
export async function mountMap(host, places, { dark = true } = {}) {
  const cats = Object.keys(PLACE_META).filter((k) => places.some((p) => p.category === k));
  host.innerHTML = String(html`
    <div class="chips" role="toolbar" aria-label="Filtrar locais">
      <button class="chip" type="button" data-cat="" aria-pressed="true">Todos <span class="n">${places.length}</span></button>
      ${cats.map((k) => html`<button class="chip" type="button" data-cat="${k}" aria-pressed="false"><span class="legend-dot" style="background:${PLACE_META[k][2]}"></span>${PLACE_META[k][0]}</button>`)}
    </div>
    <div class="map-wrap"><div class="map" role="region" aria-label="Mapa interativo da cidade"></div></div>`);
  const el = host.querySelector('.map');
  let L;
  try { L = await loadLeaflet(); } catch {
    el.innerHTML = String(html`<div class="empty" style="height:100%;display:grid;place-items:center">Não foi possível carregar o mapa agora.</div>`);
    return;
  }
  const cfg = state.site.settings.map;
  const map = L.map(el, { scrollWheelZoom: false, attributionControl: true }).setView([cfg.centerLat, cfg.centerLng], cfg.zoom);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; OpenStreetMap',
  }).addTo(map);
  const layers = [];
  places.forEach((p) => {
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return;
    const meta = PLACE_META[p.category] || ['', 'pin'];
    const mk = L.marker([p.lat, p.lng], {
      icon: L.divIcon({ className: '', html: `<div class="pin ${esc(p.category)}">${icon(meta[1])}</div>`, iconSize: [34, 34], iconAnchor: [17, 34], popupAnchor: [0, -30] }),
      title: p.name, keyboard: true,
    });
    mk.bindPopup(String(html`${p.photo ? html`<img src="${safeHref(p.photo)}" alt="">` : ''}<h4>${p.name}</h4>
      <small>${meta[0]}</small>${p.description ? html`<p style="margin:6px 0 0">${p.description}</p>` : ''}${p.address ? html`<p style="margin:6px 0 0">${p.address}</p>` : ''}
      <p style="margin:8px 0 0"><a href="https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}" target="_blank" rel="noopener">Como chegar</a></p>`));
    mk.addTo(map);
    layers.push([p.category, mk]);
  });
  if (layers.length > 1) map.fitBounds(L.featureGroup(layers.map((l) => l[1])).getBounds().pad(0.25), { maxZoom: 16 });
  host.querySelector('.chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    host.querySelectorAll('[data-cat]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    layers.forEach(([cat, mk]) => { if (!b.dataset.cat || cat === b.dataset.cat) mk.addTo(map); else mk.remove(); });
  });
  // Enable wheel zoom only after the user interacts (avoids scroll traps on mobile/desktop).
  map.once('click focus', () => map.scrollWheelZoom.enable());
  void dark;
}

/**
 * Illustrative SVG "city radar" for the hero: a stylised linear town along the
 * highway, with real places projected as pulsing markers.
 */
export function cityRadar(places) {
  const W = 320; const H = 190;
  const pts = places.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  const lats = pts.map((p) => p.lat); const lngs = pts.map((p) => p.lng);
  const [minLat, maxLat] = [Math.min(...lats), Math.max(...lats)];
  const [minLng, maxLng] = [Math.min(...lngs), Math.max(...lngs)];
  const proj = (p) => {
    const x = maxLng > minLng ? (p.lng - minLng) / (maxLng - minLng) : 0.5;
    const y = maxLat > minLat ? (maxLat - p.lat) / (maxLat - minLat) : 0.5;
    return [70 + x * 180, 45 + y * 95];
  };
  const blocks = [];
  for (let r = 0; r < 5; r += 1) {
    for (let c = 0; c < 11; c += 1) {
      if ((r === 0 || r === 4) && (c < 2 || c > 8)) continue;
      blocks.push(`<rect x="${c * 22}" y="${r * 16}" width="18" height="12" rx="1.5"/>`);
    }
  }
  const markers = pts.map((p) => {
    const [x, y] = proj(p);
    const color = (PLACE_META[p.category] || [])[2] || '#FFD60A';
    return `<circle class="pulse" cx="${x}" cy="${y}" r="7" fill="${color}" opacity=".6"/><circle cx="${x}" cy="${y}" r="4.5" fill="${color}" stroke="#0A1733" stroke-width="2"/>`;
  }).join('');
  return raw(`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Mapa ilustrativo da cidade com ${pts.length} locais marcados">
    <defs><pattern id="g" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M12 0H0V12" fill="none" stroke="rgba(183,196,224,.08)"/></pattern></defs>
    <rect width="${W}" height="${H}" fill="url(#g)"/>
    <path d="M-10 175 L330 18" stroke="rgba(183,196,224,.35)" stroke-width="9"/>
    <path d="M-10 175 L330 18" stroke="#0D1F47" stroke-width="1.5" stroke-dasharray="7 6"/>
    <g transform="translate(48 70) rotate(-24.5)" fill="rgba(183,196,224,.14)">${blocks.join('')}</g>
    <circle cx="160" cy="92" r="9" fill="none" stroke="rgba(255,214,10,.5)" stroke-width="1.5"/>
    ${markers}
  </svg>`);
}

export const radarCard = (places) => html`<a class="citymap" href="/mapa" aria-label="Abrir mapa da cidade">
  ${cityRadar(places)}
  <span class="cm-label">${ic('pin')} Radar da cidade</span>
  <span class="cm-foot"><span><b>${places.length}</b> locais mapeados</span><span>Abrir mapa →</span></span>
</a>`;
