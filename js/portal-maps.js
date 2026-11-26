// ===== Maps: the MR app's map, on a desktop =====
// The same map as in the MR app (same pins, filters, distances, circle, clustering, popups and list), with the controls in a left pane.
const MP_QUALS = ['MBBS', 'MBBS, MD', 'MBBS, MS', 'MBBS, DNB', 'MBBS, DM', 'MBBS, MCh', 'MBBS, D.Ortho', 'MBBS, DGO', 'MBBS, DCH', 'MBBS, Diploma', 'BDS', 'BDS, MDS', 'BAMS', 'BHMS', 'BPT', 'MPT'];
const MP_SPECS = ['General Physician', 'Consulting Physician', 'Orthopaedic Surgeon', 'Rheumatologist', 'Neurologist', 'Diabetologist', 'Pain Management', 'Physiotherapist', 'Paediatrician', 'Gynaecologist', 'Dermatologist', 'ENT Specialist', 'Ophthalmologist', 'Cardiologist', 'General Surgeon', 'Urologist', 'Dentist', 'Ayurvedic Doctor', 'Homeopath'];
const mp = { map: null, cluster: null, circleLayer: null, ready: false, seq: 0, index: {}, center: null, source: null, radiusKm: 3, status: 'all', q: '', picking: false, area: null, draw: { on: false, pts: [] }, polyLayer: null, last: null, geo: null, team: [], places: [], timer: null, f: { owner: '', nv: '', rating: '', core: '', comm: [], noMobile: false, rxNoChem: false, locality: '', sort: 'near' }, mrOn: false, mrLayer: null, all: false };
const getL = () => (typeof L !== 'undefined' ? L : (window && window.L));
const mpMsg = (t) => { $id('mp-msg').textContent = t || ''; };
const mpNorm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const mpDist = (m) => { const n = Number(m); return n < 1000 ? `${Math.round(n / 10) * 10} m` : `${(n / 1000).toFixed(1)} km`; };
// Recent comments inside the pin pop-up (latest 2, newest first) — no tab change.
const cmtStamp = (iso) => (iso ? `${dmy(iso)}, ${hm(iso)}` : '');
const cmtHtml = (rows) => (rows && rows.length
  ? rows.map(c => `<div class="pc-item"><div class="pc-text">${esc(c.comment_text)}</div><div class="pc-date">${esc(cmtStamp(c.visited_at))}</div></div>`).join('')
  : '<div class="pc-empty">No comments available</div>');
const mpCmtCache = {};   // "doctor-12" -> rendered comments (Leaflet rebuilds a pop-up from its template on update)
async function mpFillComments(popup) {
  const el = popup && popup.getElement && popup.getElement().querySelector('.pop-cmts');
  if (!el) return;
  const kind = el.dataset.kind, id = el.dataset.id, key = kind + '-' + id;
  try {
    const rows = await api(`/visits/recent-comments?entity_type=${encodeURIComponent(kind)}&entity_id=${encodeURIComponent(id)}&limit=2`);
    mpCmtCache[key] = cmtHtml(rows);
  } catch (e) {
    mpCmtCache[key] = '<div class="pc-empty">Comments could not be loaded</div>';
    setTimeout(() => { delete mpCmtCache[key]; }, 0);
  }
  const live = popup.getElement && popup.getElement() && popup.getElement().querySelector('.pop-cmts');
  if (live) { live.innerHTML = mpCmtCache[key]; popup._updateLayout && popup._updateLayout(); popup._updatePosition && popup._updatePosition(); }
}
const RX_LABEL = { RX: 'RX', NON_RX: 'Non-RX', POTENTIAL: 'Potential' };
const rxCls = (x) => (x === 'RX' ? 'presc' : x === 'POTENTIAL' ? 'potential' : 'target');
const rxTag = (x) => (x ? `<span class="rp-tag ${rxCls(x)}">${RX_LABEL[x] || x}</span>` : '');
const mpColor = (kind, rx) => (kind === 'chemist' ? '#3FA34D' : (rx === 'NON_RX' ? '#C98A1E' : rx === 'POTENTIAL' ? '#2F6FDB' : '#4B1F7A'));
// doctor pins: purple = prescribing, amber = target (not yet prescribing); chemists green; higher-rated ones are bigger
function mpPinIcon(kind, rating, rx) {
  const color = mpColor(kind, rx), size = Number(rating) >= 4 ? 30 : 24;
  return getL().divIcon({ className: '', html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;color:#fff;font-size:${Math.round(size * 0.5)}px;">${kind === 'doctor' ? '⚕' : '💊'}</div>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
}
function initMaps() {
  const Lib = getL();
  if (!Lib) { mpMsg('The map library could not be loaded. Check your internet connection and reload the page.'); return; }
  if (!mp.ready) {
    mp.ready = true;
    mp.map = Lib.map('mp-map', { zoomControl: false }).setView([18.5204, 73.8567], 12);          // default: Pune
    mp.map.on('popupopen', (e) => mpFillComments(e.popup));
    Lib.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors', maxZoom: 19 }).addTo(mp.map);
    Lib.control.zoom({ position: 'bottomright' }).addTo(mp.map);
    mp.cluster = (typeof Lib.markerClusterGroup === 'function') ? Lib.markerClusterGroup({ maxClusterRadius: 45, showCoverageOnHover: false, chunkedLoading: true }) : Lib.layerGroup();
    mp.cluster.addTo(mp.map);
    mp.circleLayer = Lib.layerGroup().addTo(mp.map);
    mp.polyLayer = Lib.layerGroup().addTo(mp.map);
    mp.map.on('click', (e) => { if (mp.draw.on) return mpAreaAdd(e.latlng.lat, e.latlng.lng); if (!mp.picking) return; mpSetCenter(e.latlng.lat, e.latlng.lng, 'picked'); mpSetPicking(false); });
    api('/admin/mrs').then(t => { mp.team = t; }).catch(() => {});
    loadPortalLocalities();
  }
  mpInitResizers();
  setTimeout(() => mp.map && mp.map.invalidateSize && mp.map.invalidateSize(), 100);
  if (!mp.center) mpLocate(true);                    // first time: this computer's location, else the Pune centre
}
function mpLocate(first) {
  const nav = window.navigator || (typeof navigator !== 'undefined' ? navigator : null);
  const fallback = () => { if (first) { mpSetCenter(18.5204, 73.8567, 'default'); } else mpMsg("Couldn't get this computer's location — click 🎯 and then the map to choose a spot."); };
  if (!nav || !nav.geolocation) return fallback();
  nav.geolocation.getCurrentPosition((pos) => { mpMsg(''); mpSetCenter(pos.coords.latitude, pos.coords.longitude, 'gps'); }, fallback, { enableHighAccuracy: true, timeout: 10000 });
}
function mpSetPicking(on) {
  mp.picking = on;
  $id('mp-pick').classList.toggle('active', on); $id('mp-wrap').classList.toggle('picking', on);
  $id('mp-hint').style.display = on ? 'block' : 'none';
}
function mpTogglePick() { if (mp.draw.on) mpAreaClear(true); mpSetPicking(!mp.picking); }
async function mpSetCenter(lat, lng, source) {
  if (mp.area || mp.draw.on) mpAreaClear(true);             // choosing a spot goes back to the radius search
  mp.center = { lat, lng }; mp.source = source; mp.geo = null;
  $id('mp-add').style.display = (source === 'picked' && isStaffUser()) ? 'flex' : 'none';
  mpRunSearch();
  if (source === 'picked') { try { const g = await api(`/geocode/reverse?lat=${lat}&lng=${lng}`); if (mp.center && mp.center.lat === lat && mp.center.lng === lng) mp.geo = g; } catch (e) { /* the form just starts empty */ } }
}
function mpRadius(km) { if (mp.area || mp.draw.on) mpAreaClear(true); mp.radiusKm = km; document.querySelectorAll('#mp-radius-row .mp-chip').forEach(b => b.classList.toggle('active', Number(b.dataset.radius) === km)); mpRunSearch(); }
function mpStatus(s) { mp.status = s; document.querySelectorAll('#mp-status-row .mp-chip').forEach(b => b.classList.toggle('active', b.dataset.status === s)); if (mp.last) mpRender(mp.last); }   // a filter change never calls the server
function mpDrawCenter() {
  const Lib = getL(); mp.circleLayer.clearLayers();
  const { lat, lng } = mp.center;
  Lib.circle([lat, lng], { radius: mp.radiusKm * 1000, color: '#3FA34D', weight: 2, fillColor: '#3FA34D', fillOpacity: 0.07, interactive: false }).addTo(mp.circleLayer);
  Lib.marker([lat, lng], { icon: Lib.divIcon({ className: '', html: '<div class="you-are-here"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false, keyboard: false }).addTo(mp.circleLayer);
}
async function mpRunSearch() {
  mpLeaveAll();
  if (mp.area) return mpRunArea();
  if (!mp.center || !mp.ready) return;
  const seq = ++mp.seq;                               // a slow answer never overwrites a newer one
  mpDrawCenter(); $id('mp-title').textContent = 'Searching…';
  try {
    const qs = new URLSearchParams({ lat: mp.center.lat, lng: mp.center.lng, radius_km: mp.radiusKm, type: 'both', q: mp.q, limit: 500 });
    const res = await api('/nearby?' + qs);
    if (seq !== mp.seq) return;
    mp.last = res; mpRender(res);
  } catch (e) { if (seq === mp.seq) $id('mp-title').textContent = 'Map search failed — ' + e.message; }
}
function mpApplyStatus(items) {
  if (mp.status === 'rx') return items.filter(i => i._kind === 'doctor' && i.rx_status !== 'NON_RX' && i.rx_status !== 'POTENTIAL');
  if (mp.status === 'potential') return items.filter(i => i._kind === 'doctor' && i.rx_status === 'POTENTIAL');
  if (mp.status === 'nonrx') return items.filter(i => i._kind === 'doctor' && i.rx_status === 'NON_RX');
  if (mp.status === 'chemist') return items.filter(i => i._kind === 'chemist');
  return items;
}
function mpRender(res) {
  const Lib = getL();
  mp.cluster.clearLayers(); mp.index = {};
  const all0 = [...(res.doctors || []).map(d => ({ ...d, _kind: 'doctor' })), ...(res.chemists || []).map(c => ({ ...c, _kind: 'chemist' }))].sort((a, b) => (res.area ? String(a.display_name || a.name || a.store_name).localeCompare(String(b.display_name || b.name || b.store_name)) : a.distance_m - b.distance_m));
  const all = mpSortF(all0.filter(i => mpMatchF(i, mp.f)), !!res.area);                // the composite filter (client side: no server call)
  const items = mpApplyStatus(all);
  mp.shown = items; mpAssignBar();
  const markers = items.map(it => {
    const name = it._kind === 'doctor' ? (it.hospital_name ? `${it.name} - ${it.hospital_name}` : it.name) : (it.display_name || it.store_name);
    const sub = it._kind === 'doctor' ? [it.speciality, it.locality].filter(Boolean).join(' · ') : (it.locality || '');
    const rxLine = it._kind === 'doctor' ? (it.rx_status === 'POTENTIAL' ? '<span style="color:#2F6FDB;font-weight:700">Potential</span><br>' : it.rx_status === 'NON_RX' ? '<span style="color:#C98A1E;font-weight:700">Non-RX</span><br>' : '<span style="color:#4B1F7A;font-weight:700">RX</span><br>') : '';
    const m = Lib.marker([it.lat, it.lng], { icon: mpPinIcon(it._kind, it.rating, it.rx_status) });
    const extra = `${it.added_by_name ? `<div class="pop-comm">👤 ${esc(it.added_by_name)}${it.last_visit_at ? ` · last call ${esc(dmy(it.last_visit_at))}` : ' · never called'}</div>` : ''}${it._kind === 'doctor' ? `<div class="pop-comm"><b>Commission:</b> ${esc(commissionLabel(it.commission_type) || 'Not set')}${it.doctor_commission_details ? ' — ' + esc(String(it.doctor_commission_details).slice(0, 160)) : ''}</div>` : ''}`;
    m.bindPopup(() => `<b>${esc(name)}</b>${esc(sub)}<br>${rxLine}${res.area ? '' : mpDist(it.distance_m) + ' away<br>'}${extra}
      <div class="pop-cmts" data-kind="${it._kind}" data-id="${Number(it.id)}">${mpCmtCache[it._kind + '-' + it.id] || '<div class="pc-load">Loading comments…</div>'}</div>
      <a href="https://www.google.com/maps/dir/?api=1&destination=${it.lat},${it.lng}" target="_blank" rel="noopener">Navigate →</a>
      &nbsp;|&nbsp; ${recLink(it._kind, Number(it.id), 'View profile')}${isAdminUser() ? ` &nbsp;|&nbsp; <a href="#" onclick="mapEdit('${it._kind}', ${Number(it.id)}); return false;">Edit / owner</a>` : ''}`);
    mp.index[`${it._kind}-${it.id}`] = m; it._name = name; it._sub = sub;
    return m;
  });
  if (mp.cluster.addLayers) mp.cluster.addLayers(markers); else markers.forEach(m => mp.cluster.addLayer(m));
  if (res.all) { const pts = items.map(i => [i.lat, i.lng]); if (pts.length) mp.map.fitBounds(Lib.latLngBounds(pts), { padding: [30, 30] }); }
  else if (res.area && mp.area) mp.map.fitBounds(Lib.latLngBounds(mp.area.pts), { padding: [30, 30] });
  else mp.map.fitBounds(Lib.latLng(mp.center.lat, mp.center.lng).toBounds(mp.radiusKm * 2000), { padding: [20, 20] });
  const nRx = all.filter(i => i._kind === 'doctor' && i.rx_status !== 'NON_RX' && i.rx_status !== 'POTENTIAL').length, nPot = all.filter(i => i._kind === 'doctor' && i.rx_status === 'POTENTIAL').length, nTarget = all.filter(i => i._kind === 'doctor' && i.rx_status === 'NON_RX').length, nChem = all.filter(i => i._kind === 'chemist').length;
  const where = mp.source === 'picked' ? 'the selected spot' : (mp.source === 'default' ? 'the Pune centre' : 'you');
  $id('mp-title').innerHTML = `${nRx} RX · ${nTarget} Non-RX · ${nPot} Potential · ${nChem} chemist${nChem === 1 ? '' : 's'} <small>${res.all ? 'everywhere — no distance or area limit' : res.area ? 'inside the drawn area' : `within ${mp.radiusKm} km of ${where}`}</small>`;
  mpRenderList(items, res.truncated, res.area);
}
function mpRenderList(items, truncated, area) {
  const list = $id('mp-list');
  if (!items.length) { list.innerHTML = `<div style="padding:18px 6px;text-align:center;color:var(--text-muted);font-size:13px">${area ? 'Nothing matches this filter inside the drawn area. Try a different filter or draw the area again.' : 'Nothing matches this filter in this radius. Try a bigger radius, a different filter, or another spot.'}</div>`; return; }
  const warn = truncated ? `<div class="mp-warn">Showing the first ${items.length} — ${area ? 'draw a smaller area' : 'pick a smaller radius'} to see everything.</div>` : '';
  list.innerHTML = warn + items.map(it => {
    const tag = it._kind === 'doctor' && it.rx_status === 'NON_RX' ? '<span style="color:#C98A1E;font-weight:700"> · Non-RX</span>' : it._kind === 'doctor' && it.rx_status === 'POTENTIAL' ? '<span style="color:#2F6FDB;font-weight:700"> · Potential</span>' : '';
    return `<div class="mp-row ${it._kind === 'doctor' ? (it.rx_status === 'RX' ? 'rx-bg' : it.rx_status === 'POTENTIAL' ? 'pot-bg' : 'nonrx-bg') : ''}" onclick="mpFocus('${it._kind}', ${Number(it.id)})">
      <div class="mp-dot" style="background:${mpColor(it._kind, it.rx_status)}">${it._kind === 'doctor' ? '⚕' : '💊'}</div>
      <div class="mp-body"><div class="mp-name">${esc(it._name)}</div><div class="mp-sub">${esc(it._sub || it.locality || '')}${tag}${it._kind === 'doctor' && it.added_by_name ? ` · 👤 ${esc(it.added_by_name)}` : ''}</div>
        <div class="mp-more">${it.last_visit_at ? `Last call ${esc(dmy(it.last_visit_at))}` : 'Never called'}${it.commission_type ? ` · ${esc(commissionLabel(it.commission_type))}` : ''}${it.has_mobile === false ? ' · no mobile' : ''}</div></div>
      <div class="mp-dist">${area ? '' : mpDist(it.distance_m)}</div>
      <a class="mp-go" href="https://www.google.com/maps/dir/?api=1&destination=${it.lat},${it.lng}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="Navigate">➤</a></div>`;
  }).join('');
}
function mpFocus(kind, id) {
  const m = mp.index[`${kind}-${id}`]; if (!m) return;
  const show = () => { mp.map.setView(m.getLatLng(), Math.max(mp.map.getZoom ? mp.map.getZoom() : 16, 16)); m.openPopup(); };
  if (mp.cluster.zoomToShowLayer) mp.cluster.zoomToShowLayer(m, show); else show();
}
function mapEdit(type, id) { if (mp.map && mp.map.closePopup) mp.map.closePopup(); openRecordEditor(type, id, 'map'); }

// ---- Draw an area: click corners around a locality; the last corner joins the first; only records INSIDE are shown ----

// ---- The composite filter (like a shopping app): owner, last call, rating, core, commission type, locality, data gaps, sort. Distance and RX status stay on the map toolbar. ----
const mpDaysSince = (iso) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86400000) : null);
function mpMatchF(it, f) {
  const doc = it._kind === 'doctor';
  if (f.owner && String(it.owner_id) !== String(f.owner)) return false;
  if (f.nv) { const d = mpDaysSince(it.last_visit_at); if (f.nv === 'never') { if (d !== null) return false; } else if (d !== null && d < Number(f.nv)) return false; }
  if (f.rating && !(Number(it.rating) >= Number(f.rating))) return false;
  if (f.locality && mpNorm(it.locality) !== mpNorm(f.locality)) return false;
  if (f.noMobile && it.has_mobile) return false;
  if (f.core && !(doc && it.core_status === f.core)) return false;
  if (f.comm.length && !(doc && f.comm.includes(it.commission_type || 'UNSET'))) return false;
  if (f.rxNoChem && !(doc && it.rx_status === 'RX' && !Number(it.chem_links))) return false;
  return true;
}
function mpSortF(list, area) {
  const nm = (a) => String(a.display_name || a.name || a.store_name || '');
  const by = {
    near: (a, b) => (area ? nm(a).localeCompare(nm(b)) : a.distance_m - b.distance_m),
    stale: (a, b) => { const x = a.last_visit_at ? new Date(a.last_visit_at).getTime() : -1, y = b.last_visit_at ? new Date(b.last_visit_at).getTime() : -1; return x - y || nm(a).localeCompare(nm(b)); },   // never called first
    name: (a, b) => nm(a).localeCompare(nm(b)),
    rating: (a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0) || nm(a).localeCompare(nm(b))
  };
  return list.sort(by[mp.f.sort] || by.near);
}
const mpFilterCount = (f) => (f.owner ? 1 : 0) + (f.nv ? 1 : 0) + (f.rating ? 1 : 0) + (f.core ? 1 : 0) + (f.comm.length ? 1 : 0) + (f.noMobile ? 1 : 0) + (f.rxNoChem ? 1 : 0) + (f.locality ? 1 : 0) + (f.sort !== 'near' ? 1 : 0);
function mpFilterRead() {
  const nv = document.querySelector('input[name="mf-nv"]:checked');
  return { owner: $id('mf-owner').value, nv: nv ? nv.value : '', rating: $id('mf-rating').value, core: $id('mf-core').value,
    comm: [...document.querySelectorAll('.mf-comm:checked')].map(x => x.value), noMobile: $id('mf-nomobile').checked, rxNoChem: $id('mf-rxnochem').checked,
    locality: $id('mf-locality').value, sort: $id('mf-sort').value };
}
function mpFilterWrite(f) {
  $id('mf-owner').value = f.owner; $id('mf-rating').value = f.rating; $id('mf-core').value = f.core; $id('mf-locality').value = f.locality; $id('mf-sort').value = f.sort;
  document.querySelectorAll('input[name="mf-nv"]').forEach(r => { r.checked = r.value === f.nv; });
  document.querySelectorAll('.mf-comm').forEach(c => { c.checked = f.comm.includes(c.value); });
  $id('mf-nomobile').checked = f.noMobile; $id('mf-rxnochem').checked = f.rxNoChem;
}
async function mpFilterOpen() {
  try {
    const o = rp.options || (rp.options = await api('/reports/filters'));
    if ($id('mf-owner').options.length <= 1) fillSelect('mf-owner', (o.mrs || []).map(m => [m.id, m.full_name]), 'Anyone');
  } catch (e) { /* the owner list stays short */ }
  if ($id('mf-locality').options.length <= 1) { if (!portalLocalities.length) await loadPortalLocalities(); fillSelect('mf-locality', portalLocalities.map(n => [n, n]), 'Any'); }
  mpFilterWrite(mp.f); $id('mp-drawer').style.display = 'flex'; mpFilterPreview();
}
function mpFilterClose() { $id('mp-drawer').style.display = 'none'; }
function mpFilterPreview() {
  const f = mpFilterRead(), n = mp.last ? [...(mp.last.doctors || []).map(d => ({ ...d, _kind: 'doctor' })), ...(mp.last.chemists || []).map(c => ({ ...c, _kind: 'chemist' }))].filter(i => mpMatchF(i, f)).length : 0;
  $id('mf-apply').textContent = `Show ${n} result${n === 1 ? '' : 's'}`;
}
function mpFilterApply() { mp.f = mpFilterRead(); mpFilterClose(); mpFilterBadge(); if (mp.last) mpRender(mp.last); }
function mpFilterClear() { mp.f = { owner: '', nv: '', rating: '', core: '', comm: [], noMobile: false, rxNoChem: false, locality: '', sort: 'near' }; mpFilterWrite(mp.f); mpFilterBadge(); mpFilterPreview(); if (mp.last) mpRender(mp.last); }
function mpFilterBadge() { const n = mpFilterCount(mp.f); $id('mp-fcount').textContent = n ? n : ''; $id('mp-fbtn').classList.toggle('active', n > 0); }
function mpToggleAddr() { const r = $id('mp-addr-row'), on = r.style.display === 'none'; r.style.display = on ? 'flex' : 'none'; if (on) $id('mp-addr').focus(); }

// ---- Where each MR was last seen (from calls with a location, and Start / End Day). Not live tracking. ----
async function mpToggleMrs() {
  const Lib = getL(); mp.mrOn = !mp.mrOn; $id('mp-mrbtn').classList.toggle('active', mp.mrOn);
  if (!mp.mrLayer) mp.mrLayer = Lib.layerGroup().addTo(mp.map);
  mp.mrLayer.clearLayers();
  if (!mp.mrOn) { mpMsg(''); return; }
  try {
    const rows = await api('/nearby/mr-locations');
    if (!rows.length) { mpMsg('No MR location recorded in the last 30 days.'); return; }
    const pts = [];
    rows.forEach(r => {
      const first = String(r.full_name || '?').split(/\s+/)[0], ini = String(r.full_name || '?').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
      const what = r.source === 'call' ? `Call${r.place ? ' at ' + esc(r.place) : ''}` : r.source === 'day_start' ? 'Started the day here' : 'Ended the day here';
      const m = Lib.marker([r.lat, r.lng], { icon: Lib.divIcon({ className: '', html: `<div class="mr-pin"><div class="mr-dot">${esc(ini)}</div><div class="mr-name">${esc(first)}</div></div>`, iconSize: [60, 48], iconAnchor: [30, 15] }), zIndexOffset: 1000 });
      m.bindPopup(`<b>👤 ${esc(r.full_name)}</b><div class="pop-comm">Last recorded: <b>${esc(dmy(r.at))}, ${esc(hm(r.at))}</b></div><div class="pop-comm">${what}</div><a href="https://www.google.com/maps/search/?api=1&query=${r.lat},${r.lng}" target="_blank" rel="noopener">Open in Google Maps →</a>`);
      m.addTo(mp.mrLayer); pts.push([r.lat, r.lng]);
    });
    mp.map.fitBounds(Lib.latLngBounds(pts), { padding: [50, 50], maxZoom: 15 });
    mpMsg(`${rows.length} MR${rows.length === 1 ? '' : 's'} shown — the last place each one was recorded (a call or Start/End Day), not live tracking.`);
    $id('mp-msg').style.color = 'var(--text-muted)';
  } catch (e) { mp.mrOn = false; $id('mp-mrbtn').classList.remove('active'); mpMsg('Could not load MR locations — ' + e.message); $id('mp-msg').style.color = '#8A1C12'; }
}

// ---- Resizable panes: drag the bar between the list and the map, and the bar under the filter area. Remembered on this computer. ----
const mpLs = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* not remembered */ } } };
function mpDrag(handle, onStart, onMove, onEnd) {
  handle.addEventListener('pointerdown', (e) => {
    e.preventDefault(); handle.setPointerCapture(e.pointerId); handle.classList.add('drag');
    const st = onStart(e);
    const move = (ev) => onMove(ev, st);
    const up = (ev) => { handle.classList.remove('drag'); handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up); if (onEnd) onEnd(ev, st); if (mp.map && mp.map.invalidateSize) mp.map.invalidateSize(); };
    handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
  });
}
function mpInitResizers() {
  if (mp.resizers) return; mp.resizers = true;
  const side = $id('mp-side'), top = $id('mp-top');
  const w = Number(mpLs.get('zv_mp_w')), h = Number(mpLs.get('zv_mp_h'));
  if (w >= 260) side.style.width = w + 'px';
  if (h >= 60) top.style.maxHeight = h + 'px';
  // whenever the panel width changes (drag, window resize, collapse) the map takes the remaining space
  try { if (window.ResizeObserver) new ResizeObserver(() => { if (mp.map && mp.map.invalidateSize) mp.map.invalidateSize(); }).observe(side); } catch (e) { /* older browser: the map still resizes when the drag ends */ }
  mpDrag($id('mp-hres'), (e) => ({ x: e.clientX, w: side.getBoundingClientRect().width }),
    (e, st) => { const nw = Math.min(Math.max(st.w + (e.clientX - st.x), 220), Math.floor($id('mp-wrap').getBoundingClientRect().width * 0.75)); side.style.width = nw + 'px'; if (mp.map) mp.map.invalidateSize(); },
    () => mpLs.set('zv_mp_w', Math.round(side.getBoundingClientRect().width)));
  mpDrag($id('mp-vres'), (e) => ({ y: e.clientY, h: top.getBoundingClientRect().height }),
    (e, st) => { const nh = Math.min(Math.max(st.h + (e.clientY - st.y), 60), Math.floor(side.getBoundingClientRect().height * 0.8)); top.style.maxHeight = nh + 'px'; top.style.height = nh + 'px'; },
    () => mpLs.set('zv_mp_h', Math.round(top.getBoundingClientRect().height)));
  $id('mp-hres').addEventListener('dblclick', () => { side.style.width = '390px'; mpLs.set('zv_mp_w', 390); if (mp.map) mp.map.invalidateSize(); });
  $id('mp-vres').addEventListener('dblclick', () => { top.style.height = ''; top.style.maxHeight = '46vh'; mpLs.set('zv_mp_h', ''); });
}
// "Show all": clear every filter and show every doctor and chemist that has a saved location, with no radius or area limit
function mpLeaveAll() { if (mp.all) { mp.all = false; const b = $id('mp-allbtn'); if (b) b.classList.remove('active'); } }
async function mpShowAll() {
  if (!mp.ready) return;
  if (mp.area || mp.draw.on) mpAreaClear(true);
  if (mp.picking) mpSetPicking(false);
  mp.f = { owner: '', nv: '', rating: '', core: '', comm: [], noMobile: false, rxNoChem: false, locality: '', sort: 'near' }; mpFilterBadge();
  mp.status = 'all'; document.querySelectorAll('#mp-status-row .mp-chip').forEach(b => b.classList.toggle('active', b.dataset.status === 'all'));
  document.querySelectorAll('#mp-radius-row .mp-chip').forEach(b => b.classList.remove('active'));
  if (mp.circleLayer) mp.circleLayer.clearLayers();
  $id('mp-add').style.display = 'none';
  const seq = ++mp.seq; mp.all = true; $id('mp-allbtn').classList.add('active'); $id('mp-title').textContent = 'Loading every doctor and chemist…'; mpMsg('');
  try {
    const res = await api('/nearby/all');
    if (seq !== mp.seq || !mp.all) return;
    mp.last = res; mpRender(res);
  } catch (e) { if (seq === mp.seq) { $id('mp-title').textContent = 'Could not load everything — ' + e.message; mpLeaveAll(); } }
}
function mpAreaButtons() {
  const d = mp.draw.on, done = !!mp.area;
  $id('mp-draw').style.display = d || done ? 'none' : ''; $id('mp-area-undo').style.display = d ? '' : 'none';
  $id('mp-area-finish').style.display = d ? '' : 'none'; $id('mp-area-clear').style.display = d || done ? '' : 'none';
  $id('mp-area-finish').disabled = mp.draw.pts.length < 3;
  $id('mp-wrap').classList.toggle('picking', d || mp.picking);
  $id('mp-hint').textContent = d ? 'Click points around the area. Click the first point (or "Close shape") to finish — the last point joins the first.' : 'Click anywhere on the map to set the search location';
  $id('mp-hint').style.display = d || mp.picking ? 'block' : 'none';
  if (d || done) document.querySelectorAll('#mp-radius-row .mp-chip').forEach(b => b.classList.remove('active'));
}
function mpAreaDraw() {
  const Lib = getL(); mp.polyLayer.clearLayers();
  const pts = mp.area ? mp.area.pts : mp.draw.pts;
  if (!pts.length) return;
  if (mp.area) { Lib.polygon(pts, { color: '#4B1F7A', weight: 3, fillColor: '#4B1F7A', fillOpacity: 0.08, interactive: false }).addTo(mp.polyLayer); return; }
  if (pts.length > 1) Lib.polyline(pts, { color: '#4B1F7A', weight: 3, interactive: false }).addTo(mp.polyLayer);
  if (pts.length > 2) Lib.polyline([pts[pts.length - 1], pts[0]], { color: '#4B1F7A', weight: 2, dashArray: '6 6', interactive: false }).addTo(mp.polyLayer);   // preview of the closing side
  pts.forEach((p, i) => {
    const c = Lib.circleMarker(p, { radius: i === 0 ? 9 : 5, color: '#fff', weight: 2, fillColor: i === 0 ? '#3FA34D' : '#4B1F7A', fillOpacity: 1, interactive: i === 0 }).addTo(mp.polyLayer);
    if (i === 0) c.on('click', (e) => { if (Lib.DomEvent) Lib.DomEvent.stopPropagation(e); if (mp.draw.pts.length >= 3) mpAreaFinish(); });
  });
}
function mpAreaStart() {
  if (!mp.ready || !mp.map) return;
  mpSetPicking(false); mpAreaClear(true);
  mp.draw = { on: true, pts: [] }; if (mp.map.doubleClickZoom) mp.map.doubleClickZoom.disable();
  mpMsg(''); mpAreaButtons();
}
function mpAreaAdd(lat, lng) { mp.draw.pts.push([lat, lng]); mpAreaDraw(); mpAreaButtons(); }
function mpAreaUndo() { mp.draw.pts.pop(); mpAreaDraw(); mpAreaButtons(); }
function mpAreaFinish() {
  if (mp.draw.pts.length < 3) return mpMsg('Click at least 3 points to make an area.');
  mp.area = { pts: mp.draw.pts.slice() }; mp.draw = { on: false, pts: [] };
  if (mp.map.doubleClickZoom) mp.map.doubleClickZoom.enable();
  mpMsg(''); mp.circleLayer.clearLayers(); mp.center = mp.center || null; $id('mp-add').style.display = 'none';
  mpAreaDraw(); mpAreaButtons(); mpRunArea();
}
function mpAreaClear(silent) {
  const had = !!mp.area || mp.draw.on;
  mp.area = null; mp.draw = { on: false, pts: [] };
  if (mp.polyLayer) mp.polyLayer.clearLayers();
  if (mp.map && mp.map.doubleClickZoom) mp.map.doubleClickZoom.enable();
  mpAreaButtons();
  if (!silent && had) { document.querySelectorAll('#mp-radius-row .mp-chip').forEach(b => b.classList.toggle('active', Number(b.dataset.radius) === mp.radiusKm)); if (mp.center) mpRunSearch(); }
}
async function mpRunArea() {
  if (!mp.area) return;
  mpLeaveAll();
  const seq = ++mp.seq; $id('mp-title').textContent = 'Searching the area…';
  try {
    const res = await api('/nearby/polygon', { method: 'POST', body: JSON.stringify({ points: mp.area.pts.map(p => ({ lat: p[0], lng: p[1] })), type: 'both', q: mp.q }) });
    if (seq !== mp.seq || !mp.area) return;
    mp.last = res; mpRender(res);
  } catch (e) {
    if (seq !== mp.seq) return;
    $id('mp-title').textContent = 'Area search failed — ' + e.message;
    if (/crosses itself|too large|at least 3/.test(e.message)) { mpMsg(e.message); mpAreaClear(true); mpAreaButtons(); }
  }
}

// ---- go to an address or place (sets the search spot) ----
async function mpGoAddress() {
  const q = $id('mp-addr').value.trim(), box = $id('mp-places');
  if (q.length < 3) { box.innerHTML = '<div style="font-size:12.5px;color:var(--text-muted)">Type at least 3 letters.</div>'; return; }
  box.innerHTML = '<div style="font-size:12.5px;color:var(--text-muted)">Searching…</div>';
  try {
    mp.places = await api(`/geocode/search?q=${encodeURIComponent(q)}`);
    box.innerHTML = mp.places.length ? mp.places.map((p, i) => `<div class="mp-res" onclick="mpPickPlace(${i})">📍 ${esc(p.label)}</div>`).join('') : '<div style="font-size:12.5px;color:var(--text-muted)">No address found.</div>';
  } catch (e) { box.innerHTML = `<div style="font-size:12.5px;color:#8A1C12">${esc(e.message)}</div>`; }
}
function mpPickPlace(i) { const p = (mp.places || [])[i]; if (!p) return; $id('mp-places').innerHTML = ''; mpSetCenter(p.lat, p.lng, 'picked'); }

// ---- add a doctor / chemist at the selected spot (the same fields and checks as everywhere else; the mobile number is required for a new record) ----
function mpOpenAdd(type) {
  if (!mp.center) return;
  mp.addType = type;
  const g = mp.geo || {}, me = currentUser ? currentUser.id : '', opts = (a) => a.map(x => `<option value="${esc(x)}"></option>`).join('');
  $id('mp-form').innerHTML = `<div style="font-weight:800;font-size:13.5px;margin-bottom:6px">Add a ${type} at ${mp.center.lat.toFixed(5)}, ${mp.center.lng.toFixed(5)}</div><div id="mp-err" style="font-size:12.5px;color:#8A1C12;margin-bottom:6px"></div>
    ${type === 'doctor' ? `
    <div class="field"><label>Doctor name *</label><input id="mpf-name"></div>
    <div class="field"><label>Qualification *</label><input id="mpf-qualification" list="mp-qual-list" placeholder="Choose or type"></div>
    <div class="field"><label>Speciality *</label><input id="mpf-speciality" list="mp-spec-list" placeholder="Choose or type"></div>
    <div class="field"><label>Clinic / hospital</label><input id="mpf-hospital_name"></div>
    <datalist id="mp-qual-list">${opts(MP_QUALS)}</datalist><datalist id="mp-spec-list">${opts(MP_SPECS)}</datalist>` : `
    <div class="field"><label>Store name *</label><input id="mpf-store_name"></div>
    <div class="field"><label>Chemist / owner name</label><input id="mpf-chemist_name"></div>`}
    <div class="field"><label>Mobile number *</label><input id="mpf-mobile_number" type="tel" inputmode="tel" maxlength="20"></div>
    <div class="field"><label>Address</label><input id="mpf-address" value="${esc(g.address || '')}"></div>
    <div class="field"><label>City</label><input id="mpf-city" value="${esc(g.city || '')}"></div>
    <div class="field"><label>Locality (neighbourhood)</label>${locPickerHtml('mpf-locality', portalLocalities.length ? (portalLocalityMatch(g.locality) || '') : (g.locality || ''))}</div>
    ${type === 'doctor' ? `<div class="field"><label>RX status</label><select id="mpf-rx_status"><option value="NON_RX">Non-RX</option><option value="RX">RX</option><option value="POTENTIAL">Potential</option></select></div>
    <div class="field"><label>Core status</label><select id="mpf-core_status"><option value="NON_CORE">Non-core</option><option value="CORE">Core</option></select></div>` : ''}
    <div class="field"><label>Owner</label><select id="mpf-owner">${mp.team.map(u => `<option value="${u.id}"${String(u.id) === String(me) ? ' selected' : ''}>${esc(u.full_name)}${u.role === 'admin' ? ' (Admin)' : u.role === 'super' ? ' (Super User)' : ''}</option>`).join('')}</select></div>
    <div style="display:flex;gap:8px"><button class="load-btn" style="width:auto;padding:8px 16px" id="mp-save" onclick="mpSaveAdd()">Save</button><button class="ua-btn" onclick="$id('mp-form').innerHTML=''">Cancel</button></div>`;
}
function mpMobile(v) {
  const t = String(v || '').trim(); if (!t) return { value: null };
  const d = t.replace(/[\s\-().]/g, '').replace(/^(\+91|0091)/, '').replace(/^91(?=\d{10}$)/, '').replace(/^0(?=\d{10}$)/, '');
  return /^[6-9]\d{9}$/.test(d) ? { value: d } : { error: 'Enter a valid 10-digit Indian mobile number (starting with 6, 7, 8 or 9).' };
}
async function mpSaveAdd() {
  const type = mp.addType, v = (k) => { const el = $id('mpf-' + k); return el ? String(el.value).trim() : ''; }, fail = (m) => { $id('mp-err').textContent = m; };
  $id('mp-err').textContent = '';
  if (!mp.center) return fail('Choose a spot first.');
  const body = { lat: mp.center.lat, lng: mp.center.lng, address: v('address') || null, city: v('city') || null, locality: v('locality') || null };
  if (type === 'doctor') {
    if (!v('name')) return fail("Enter the doctor's name.");
    if (!v('qualification')) return fail('Enter the qualification.');
    if (!v('speciality')) return fail('Enter the speciality.');
    Object.assign(body, { name: v('name'), qualification: v('qualification'), speciality: v('speciality'), hospital_name: v('hospital_name') || null, rx_status: v('rx_status') || 'NON_RX', core_status: v('core_status') || 'NON_CORE' });
  } else {
    if (!v('store_name')) return fail('Enter the store name.');
    Object.assign(body, { store_name: v('store_name'), chemist_name: v('chemist_name') || null });
  }
  if (body.locality) { const loc = checkPortalLocality(body.locality); if (loc === null) return fail('Choose the locality from the list — it cannot be typed freely.'); body.locality = loc; }
  const mob = mpMobile(v('mobile_number')); if (mob.error) return fail(mob.error);
  if (!mob.value) return fail('Mobile number is required.');
  body.mobile_number = mob.value;
  const owner = Number(v('owner')); if (owner && currentUser && owner !== currentUser.id) body.owner_id = owner;   // the person adding it owns it unless another is chosen
  const nm = type === 'doctor' ? body.name : body.store_name, near = ((mp.last && (type === 'doctor' ? mp.last.doctors : mp.last.chemists)) || []);
  const dup = near.find(r => mpNorm(r.name || r.store_name).startsWith(mpNorm(nm)) && Number(r.distance_m) <= 150);
  if (dup && !confirm(`"${dup.name || dup.store_name}" is already saved ${Math.round(dup.distance_m)} m from here. Add another one anyway?`)) return;
  const btn = $id('mp-save'); btn.disabled = true; btn.textContent = 'Saving…';
  try {
    const saved = await api(`/${type === 'doctor' ? 'doctors' : 'chemists'}`, { method: 'POST', body: JSON.stringify(body) });
    $id('mp-form').innerHTML = '';
    await mpRunSearch();
    mpMsg(''); $id('mp-msg').style.color = '#2E7D3A'; $id('mp-msg').textContent = saved.already_saved ? 'Already saved (nothing duplicated).' : 'Saved — it is on the map now.';
    setTimeout(() => { $id('mp-msg').style.color = '#8A1C12'; }, 4000);
    mpFocus(type, saved.id);
  } catch (e) { fail(e.message); btn.disabled = false; btn.textContent = 'Save'; }
}

// ===== Working clusters (Admin): the list MRs choose from at Start Day =====
// This list is separate from doctors' and chemists' city / locality. Nothing here changes any doctor or chemist.
const ar = { clusters: [] };
async function initAreas() { await loadAreas(); }
async function loadAreas() {
  try { ar.clusters = await api('/clusters?all=1'); renderAreas(); }
  catch (e) { $id('ar-clusters').innerHTML = `<tr><td colspan="4" class="loading-row">Couldn't load — ${esc(e.message)}</td></tr>`; }
}
function arFlash(text) { const el = $id('ar-msg'); el.textContent = text; setTimeout(() => { if (el.textContent === text) el.textContent = ''; }, 5000); }
function arChanged() { rp.options = null; rp.optionsLoaded = false; return loadAreas(); } // the filters read the new list next time
const statusChip = (active) => `<span class="ov-chip ${active ? 'in_progress' : 'closed'}">${active ? 'Active' : 'Inactive'}</span>`;
function renderAreas() {
  $id('ar-clusters').innerHTML = ar.clusters.length ? ar.clusters.map(c => `<tr class="${c.active ? '' : 'inactive'}">
      <td><b>${esc(c.name)}</b></td>
      <td>${c.days_used ? `${c.days_used} working day${c.days_used === 1 ? '' : 's'}` : '—'}</td>
      <td>${statusChip(c.active)}</td>
      <td style="white-space:nowrap"><button class="ua-btn" onclick="renameCluster(${c.id})">Rename</button> <button class="ua-btn" onclick="toggleCluster(${c.id})">${c.active ? 'Deactivate' : 'Activate'}</button> <button class="ua-btn danger" onclick="deleteCluster(${c.id})">Delete</button></td></tr>`).join('')
    : `<tr><td colspan="4" class="loading-row">No clusters yet — add the first one.</td></tr>`;
}
async function arCall(fn, doneText) {
  try { await fn(); await arChanged(); if (doneText) arFlash(doneText); } catch (e) { notify(e.message); }
}
async function addCluster() {
  const name = $id('ar-cluster-name').value.trim();
  if (!name) { notify('Type the cluster name first.'); return; }
  await arCall(() => api('/clusters', { method: 'POST', body: JSON.stringify({ name }) }), `Cluster "${name}" added`);
  $id('ar-cluster-name').value = '';
}
async function renameCluster(id) {
  const c = ar.clusters.find(x => x.id === id), name = prompt(`Rename ${c.name} to:`, c.name);
  if (name === null || name.trim() === '' || name.trim() === c.name) return;
  await arCall(() => api(`/clusters/${id}`, { method: 'PUT', body: JSON.stringify({ name }) }), `Cluster renamed to "${name.trim()}" (past days keep their link to it)`);
}
async function toggleCluster(id) { const c = ar.clusters.find(x => x.id === id); await arCall(() => api(`/clusters/${id}`, { method: 'PUT', body: JSON.stringify({ active: !c.active }) }), `${c.name} ${c.active ? 'deactivated — MRs no longer see it; past days keep it' : 'activated'}`); }
async function deleteCluster(id) {
  const c = ar.clusters.find(x => x.id === id);
  if (!confirm(`Delete the cluster "${c.name}"?`)) return;
  await arCall(() => api(`/clusters/${id}`, { method: 'DELETE' }), `Cluster "${c.name}" deleted`);
}

if (token && currentUser) boot();


// ---- Assign what is on the map (the drawn area + the filters) to one MR: make them his, and / or plan their calls over the coming days ----
function mpAssignBar() {
  let bar = $id('mp-assign');
  if (!bar) { bar = document.createElement('div'); bar.id = 'mp-assign'; bar.className = 'mp-assign'; $id('mp-title').after(bar); }
  const n = (mp.shown || []).length;
  bar.style.display = isAdminUser() && n ? '' : 'none';
  bar.innerHTML = n ? `<button class="primary ua-btn" onclick="mpAssignOpen()">Assign these ${n} to an MR…</button>` : '';
}
function mpAssignOpen() {
  const items = mp.shown || []; if (!items.length) return;
  const mrs = ((rp.options || {}).mrs || []).filter(u => u.active !== false);
  const nd = items.filter(i => i._kind === 'doctor').length, nc = items.length - nd;
  const old = $id('own-modal'); if (old) old.remove();
  const el = document.createElement('div'); el.id = 'own-modal'; el.className = 'own-modal';
  el.innerHTML = `<div class="own-card"><h3>Assign to an MR</h3>
    <div style="font-size:13px;color:var(--text-muted);margin-bottom:8px">${nd} doctor${nd === 1 ? '' : 's'}${nc ? ` and ${nc} chemist${nc === 1 ? '' : 's'}` : ''} currently shown on the map${mp.area ? ' (inside the drawn area)' : ''}, after the filters you chose.</div>
    <div class="field"><label>MR</label><select id="mpa-mr"><option value="">Choose the MR…</option>${mrs.map(u => `<option value="${u.id}">${esc(u.full_name)}</option>`).join('')}</select></div>
    <label style="display:flex;gap:8px;align-items:flex-start;margin:8px 0"><input type="checkbox" id="mpa-plan" checked onchange="mpAssignPrev()"><span><b>Plan their calls</b> for this MR on dates (the MR is notified and sees them on the Wall)</span></label>
    <div class="rf-grid" id="mpa-planrow"><div class="field"><label>First day</label><input type="date" id="mpa-date" min="${istDate(0)}" value="${istDate(1)}" onchange="mpAssignPrev()"></div>
      <div class="field"><label>Calls per day</label><input type="number" id="mpa-per" min="1" max="200" value="10" oninput="mpAssignPrev()"></div></div>
    <div id="mpa-prev" style="font-size:12px;color:var(--text-muted);margin:2px 0 8px"></div>
    <label style="display:flex;gap:8px;align-items:flex-start;margin:8px 0"><input type="checkbox" id="mpa-own"><span><b>Also make them this MR's doctors / chemists</b> (changes the owner for good; their call days, reminders and birthdays move too)</span></label>
    <div class="own-msg" id="own-msg"></div>
    <div class="own-actions"><button class="ua-btn" onclick="$id('own-modal').remove()">Cancel</button><button class="primary ua-btn" id="own-go" onclick="mpAssignGo()">Assign</button></div></div>`;
  el.addEventListener('click', (e) => { if (e.target === el) el.remove(); });
  document.body.appendChild(el); mpAssignPrev();
}
// Sundays are skipped; the calls are spread over the days, a set number per day
function mpAssignDays(count, first, per) {
  const days = []; let d = first, left = count;
  while (left > 0 && days.length < 120) { if (new Date(d + 'T12:00:00Z').getUTCDay() !== 0) { days.push([d, Math.min(per, left)]); left -= per; } d = cdAdd(d, 1); }
  return days;
}
function mpAssignPrev() {
  const on = $id('mpa-plan').checked; $id('mpa-planrow').style.display = on ? '' : 'none';
  if (!on) { $id('mpa-prev').textContent = ''; return; }
  const per = Math.max(1, Number($id('mpa-per').value) || 1), first = $id('mpa-date').value;
  if (!first) { $id('mpa-prev').textContent = ''; return; }
  const days = mpAssignDays((mp.shown || []).length, first, per);
  $id('mpa-prev').textContent = days.length ? `${(mp.shown || []).length} calls over ${days.length} working day${days.length === 1 ? '' : 's'}: ${cdDmy(days[0][0])} to ${cdDmy(days[days.length - 1][0])} (Sundays skipped).` : '';
}
async function mpAssignGo() {
  const mr = Number($id('mpa-mr').value), plan = $id('mpa-plan').checked, own = $id('mpa-own').checked, msg = $id('own-msg'), btn = $id('own-go');
  const items = (mp.shown || []).map(i => ({ entity_type: i._kind, entity_id: Number(i.id) }));
  if (!mr) { msg.textContent = 'Choose the MR.'; return; }
  if (!plan && !own) { msg.textContent = 'Tick what to do: plan their calls and / or make them this MR\'s.'; return; }
  const per = Math.max(1, Number($id('mpa-per').value) || 1), first = $id('mpa-date').value;
  if (plan && !first) { msg.textContent = 'Choose the first day.'; return; }
  btn.disabled = true; btn.textContent = 'Assigning…'; msg.textContent = '';
  try {
    let planned = 0, owned = 0, text = [];
    if (plan) {
      let at = 0;
      for (const [d, n] of mpAssignDays(items.length, first, per)) {
        const slice = items.slice(at, at + n); at += n;
        for (let i = 0; i < slice.length; i += 50) { const r = await api('/plan', { method: 'POST', body: JSON.stringify({ items: slice.slice(i, i + 50), plan_date: d, user_id: mr }) }); planned += r.added; }
      }
      text.push(`${planned} call${planned === 1 ? '' : 's'} planned`);
    }
    if (own) { const r = await api('/doctors/bulk-owner', { method: 'POST', body: JSON.stringify({ items, owner_id: mr }) }); owned = r.changed; text.push(`${owned} now owned by ${r.owner_name}`); }
    $id('own-modal').remove(); notify(text.join(' · ') + '.');
    if (own && mp.last) mpRunSearch();
  } catch (e) { msg.textContent = e.message || 'Could not assign'; btn.disabled = false; btn.textContent = 'Assign'; }
}
