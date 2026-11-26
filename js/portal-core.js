const API_BASE = window.ZIVANTA_API_BASE || '/api';
let token = localStorage.getItem('zv_admin_token');
let currentUser = JSON.parse(localStorage.getItem('zv_admin_user') || 'null');

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (options.body) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (res.status === 401) { logout(); throw new Error('unauthorized'); }
  if (res.status === 204) {
    if (!res.ok) throw new Error('Request failed');
    return null;
  }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;
  const errBox = document.getElementById('login-error');
  errBox.style.display = 'none';
  try {
    const data = await api('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) });
    if (!['admin', 'super'].includes(data.user.role)) {
      errBox.textContent = 'This account does not have ZMC access.';
      errBox.style.display = 'block';
      return;
    }
    token = data.token; currentUser = data.user;
    localStorage.setItem('zv_admin_token', token);
    localStorage.setItem('zv_admin_user', JSON.stringify(currentUser));
    boot();
  } catch (err) {
    errBox.textContent = 'Invalid username or password.';
    errBox.style.display = 'block';
  }
});

function logout() {
  token = null; currentUser = null;
  try { if (adminNavStore()) adminNavStore().removeItem('zv_admin_nav'); } catch (e) { /* nothing to clear */ }
  localStorage.removeItem('zv_admin_token'); localStorage.removeItem('zv_admin_user');
  document.getElementById('app-screen').style.display = 'none';
  document.getElementById('login-screen').style.display = 'flex';
}

function todayStr(offsetDays=0) {
  // today's date in India (IST), not UTC — so "Today" is right at any hour, on any computer
  return new Date(Date.now() + 5.5 * 3600 * 1000 - offsetDays * 86400000).toISOString().slice(0, 10);
}
function setQuickDate(offset) {
  document.getElementById('f-date').value = todayStr(offset);
  document.getElementById('qd-0').classList.toggle('active', offset===0);
  document.getElementById('qd-1').classList.toggle('active', offset===1);
  loadActivity();
}

async function boot() {
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('app-screen').style.display = 'block';
  document.getElementById('f-date').value = todayStr(0);
  document.getElementById('qd-0').classList.add('active');
  // Super Users get Home and Reports. Admins get everything.
  const isAdmin = currentUser?.role === 'admin';
  document.getElementById('flagged-panel').style.display = isAdmin ? '' : 'none';
  ['products', 'areas', 'audit', 'users'].forEach(n => { document.getElementById('nav-' + n).style.display = isAdmin ? '' : 'none'; });
  ['reports', 'calldays', 'plancalls', 'coverage', 'directory', 'calendar', 'checklist', 'summary', 'commission', 'targets', 'maps', 'health'].forEach(n => { document.getElementById('nav-' + n).style.display = ''; }); // Admin and Super User
  try {
    const mrs = await api('/admin/mrs');
    const sel = document.getElementById('f-mr');
    mrs.forEach(m => {
      const opt = document.createElement('option');
      opt.value = m.id; opt.textContent = `${m.full_name}${m.role==='admin'?' (Admin)':m.role==='super'?' (Super User)':''}`;
      sel.appendChild(opt);
    });
  } catch (err) { /* the filters still work without the MR list */ }
  loadSchemaBanner();
  const nav = readAdminNav();                                            // where you were before a refresh
  const start = nav && ADMIN_VIEWS.includes(nav.view) ? nav.view : 'activity';
  if (nav && ['calls', 'times', 'find'].includes(nav.repTab)) repTab = nav.repTab;
  if (window.location && window.location.hash === '#map') {                // v2.24.1: the Map opened in its own browser tab: the map and nothing else, the whole screen
    document.body.classList.add('map-tab');
    showAdminView('maps');
    return;
  }
  const prof = window.location && /^#profile=(doctor|chemist):(\d+)$/.exec(window.location.hash || '');
  if (prof) {                                                              // this tab was opened from a name: show that profile and nothing else
    document.title = 'Profile — Zivanta';
    profileTab = true;
    $id('reports-view').classList.add('profile-mode');                       // no Calls / MR day times tabs here: only the profile
    showAdminView('reports');
    await openHistory(prof[1], Number(prof[2]));
    return;
  }
  showAdminView(start);
  loadActivity();
  if (isAdmin) { loadWallMessage(); loadWallTasks(); }
  if (isAdmin) loadFlaggedQueue();
  if (nav && nav.hist && start === 'reports') openHistory(nav.hist.type, nav.hist.id);
}

// ===== Reports (admin / super user) =====
const IST_MS = 5.5 * 3600 * 1000;
const rp = { rows: [], total: 0, loading: false, optionsLoaded: false };
const STOCK_WORDS = { supply: 'supplied', sold: 'sold', check: 'counted' };
const CAT_WORDS = { visit: 'Visit', samples: 'Samples', gift: 'Gift' };

const istDate = (off = 0) => new Date(Date.now() + IST_MS + off * 86400000).toISOString().slice(0, 10);
function monthRange(back) {
  const d = new Date(Date.now() + IST_MS);
  const y = d.getUTCFullYear(), m = d.getUTCMonth() - back;
  return [new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10), new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10)];
}
function fillSelect(id, pairs, allLabel) {
  document.getElementById(id).innerHTML = `<option value="">${allLabel}</option>` + pairs.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
}
function fillDatalist(id, names) {
  document.getElementById(id).innerHTML = names.map(n => `<option value="${esc(n)}"></option>`).join('');
}

let repTab = 'calls'; // calls | times | find
function applyReportTab() {
  saveAdminNav(repTab === 'find' ? { repTab } : { repTab, hist: null });
  ['calls', 'times', 'find'].forEach(n => {
    $id('rep-' + n).style.display = n === repTab ? '' : 'none';
    const b = document.getElementById('rep-tab-' + n);            // 'find' has no button any more: it only holds a profile opened in its own tab
    if (b) b.classList.toggle('active', n === repTab);
  });
}
function showReportTab(t) {
  if (repTab === 'find' && t !== 'find') resetRecordSearch(); // a search belongs to the tab it was typed in
  repTab = t;
  applyReportTab();
  if (t === 'calls') runReport(true);
  if (t === 'times') initTimes();
}
function toggleMoreFilters() {
  const box = $id('rf-more'), open = box.style.display === 'none';
  box.style.display = open ? 'grid' : 'none';
  $id('rf-more-toggle').textContent = open ? 'Fewer filters ▴' : 'More filters ▾';
}

async function initReports() {
  applyReportTab();
  const go = () => (repTab === 'calls' ? runReport(true) : repTab === 'times' ? initTimes() : null);
  if (rp.optionsLoaded) return go();
  try {
    const o = await api('/reports/filters');
    rp.options = o;
    const mrs = o.mrs.map(m => [m.id, m.full_name + (m.role === 'mr' ? '' : ` (${ROLE_LABEL[m.role] || m.role})`) + (m.active ? '' : ' — inactive')]);
    fillSelect('rf-mr', mrs, 'All');
    fillSelect('rt-mr', mrs, 'All');
    fillSelect('rf-sample', o.products.map(p => [p.id, p.name]), 'Any');
    fillSelect('rf-stock', o.products.map(p => [p.id, p.name]), 'Any');
    fillDatalist('rf-area-list', o.areas);
    fillCityCluster('rf'); fillCityCluster('rs');
    rp.optionsLoaded = true;
  } catch (e) { /* the date and type filters still work */ }
  if (repTab === 'calls') quickReportRange('today'); else go();
}

function quickReportRange(q) {
  const r = q === 'today' ? [istDate(0), istDate(0)] : q === 'yesterday' ? [istDate(-1), istDate(-1)]
    : q === 'week' ? [istDate(-6), istDate(0)] : q === 'month' ? [monthRange(0)[0], istDate(0)] : monthRange(1);
  document.getElementById('rf-from').value = r[0];
  document.getElementById('rf-to').value = r[1];
  document.getElementById('rf-month').value = '';
  document.querySelectorAll('.rq').forEach(b => b.classList.toggle('active', b.dataset.q === q));
  runReport(true);
}

function monthPicked(v) {
  if (!v) return;
  const [y, m] = v.split('-').map(Number);
  document.getElementById('rf-from').value = `${v}-01`;
  document.getElementById('rf-to').value = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  document.querySelectorAll('.rq').forEach(b => b.classList.remove('active'));
  runReport(true);
}

function reportQuery(extra = {}) {
  const v = (id) => document.getElementById(id).value.trim();
  const p = { from: v('rf-from'), to: v('rf-to'), user_id: v('rf-mr'), entity_type: v('rf-type'), category: v('rf-cat'),
    area: v('rf-area'), city: v('rf-city'), cluster_id: v('rf-cluster'), sample_product_id: v('rf-sample'), stock_product_id: v('rf-stock'), location: v('rf-location'), meet: v('rf-meet'), ...extra };
  return new URLSearchParams(Object.entries(p).filter(([, x]) => x !== '' && x != null)).toString();
}

// How many doctors had their 1st, 2nd and 3rd call in the chosen dates (for the chosen MR, if one is chosen)
async function loadVisitStages() {
  const v = (id) => document.getElementById(id).value.trim();
  const from = v('rf-from'), to = v('rf-to'), mr = v('rf-mr');
  const set = (a, b, c) => { $id('rs-1').textContent = a; $id('rs-2').textContent = b; $id('rs-3').textContent = c; };
  if (!from || !to) return set('–', '–', '–');
  try {
    const q = new URLSearchParams({ from, to, ...(mr ? { mr_id: mr } : {}) });
    const r = await api('/reports/visit-stages?' + q);
    set(r.first, r.second, r.third);
  } catch (e) { set('–', '–', '–'); }                      // the counts are a bonus: the report itself never depends on them
}

function resetReportFilters() {
  ['rf-mr', 'rf-type', 'rf-cat', 'rf-area', 'rf-city', 'rf-cluster', 'rf-location', 'rf-sample', 'rf-stock', 'rf-meet'].forEach(id => { document.getElementById(id).value = ''; });
  document.getElementById('rf-sort').value = 'new';
  quickReportRange('today');
}

async function runReport(reset) {
  if (rp.loading) return;
  rp.loading = true;
  const body = document.getElementById('rp-tbody');
  if (reset) { rp.rows = []; body.innerHTML = `<tr><td colspan="10" class="loading-row">Loading…</td></tr>`; }
  try {
    if (reset) loadVisitStages();                          // the 1st / 2nd / 3rd visit counts for the same dates
    const res = await api('/reports/visits?' + reportQuery({ sort: document.getElementById('rf-sort').value, limit: 100, offset: rp.rows.length }));
    rp.rows = rp.rows.concat(res.rows);
    rp.total = res.total;
    renderReport(res);
  } catch (e) {
    body.innerHTML = `<tr><td colspan="10" class="loading-row">Couldn't load the report — ${esc(e.message)}</td></tr>`;
  } finally {
    rp.loading = false;
  }
}

// One place that turns a visit into readable values — used by the table AND the CSV
function rpFields(v) {
  const dt = new Date(v.visited_at);
  return {
    date: dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }),
    time: dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }),
    type: v.entity_type === 'doctor' ? 'Doctor' : 'Chemist',
    status: v.entity_type !== 'doctor' ? '' : v.doctor_rx_status_at_time === 'NON_RX' ? 'Non-RX' : v.doctor_rx_status_at_time === 'RX' ? 'RX' : v.doctor_rx_status_at_time === 'POTENTIAL' ? 'Potential' : '',
    category: CAT_WORDS[v.category] || v.category,
    samples: (v.samples || []).map(s => `${s.product} x${s.quantity}`).join('; '),
    stock: (v.stock_updates || []).map(s => `${s.product}: ${STOCK_WORDS[s.type] || s.type} ${s.quantity}`).join('; '),
    selfie: v.photo_url || '',
    map: v.lat != null && v.lng != null ? `https://www.google.com/maps/search/?api=1&query=${v.lat},${v.lng}` : ''
  };
}

// the MR who ADDED a doctor (so you can see whose doctor is bringing in the business)
const ownerChip = (name) => (name ? `<span class="owner-chip" title="Added by ${esc(name)}">👤 ${esc(name)}</span>` : '');

// the call-location check: shown when a call was logged far from the saved location of the doctor / chemist
// ===== A doctor's / chemist's profile opens in its own browser tab (the same page, opened by #profile=type:id) =====
const isStaffUser = () => !!currentUser && ['admin', 'super'].includes(currentUser.role);
// A notice that does not stop the page (replaces the browser's pop-up boxes). Falls back to the pop-up only if the page has no notice area.
let notifyTimer;
function notify(message) {
  const el = document.getElementById('portal-toast');
  if (!el) { window.alert && window.alert(message); return; }
  el.textContent = String(message);
  el.classList.add('show');
  clearTimeout(notifyTimer);
  notifyTimer = setTimeout(() => el.classList.remove('show'), 6000);
}

const hereUrl = () => (window.location ? window.location.origin + window.location.pathname : '');
const profileUrl = (type, id) => `${hereUrl()}#profile=${type}:${id}`;
const recLink = (type, id, name) => `<a href="${profileUrl(type, id)}" target="_blank" rel="noopener" data-hist="${type}:${id}" title="Open the profile in a new tab">${esc(name)}</a>`;

const fmtDist = (m) => (m == null ? '' : m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);
const locTag = (v) => (v && v.location_status === 'far' ? `<span class="rp-tag often" title="This call was logged ${fmtDist(v.distance_m)} from the saved location of this doctor / chemist">📍 ${fmtDist(v.distance_m)} away</span>` : '');

function rpRowHtml(v) {
  const f = rpFields(v);
  const tag = f.status ? ` <span class="rp-tag ${f.status === 'Non-RX' ? 'target' : f.status === 'Potential' ? 'potential' : 'presc'}">${f.status}</span>` : '';
  const detail = [f.samples ? `<b>Samples:</b> ${esc(f.samples).replace(/; /g, ', ')}` : '', f.stock ? `<b>Stock:</b> ${esc(f.stock).replace(/; /g, ', ')}` : ''].filter(Boolean).join('<br>');
  return `<tr>
    <td>${f.date}<br><span style="color:var(--text-muted);font-size:12px">${f.time}</span></td>
    <td>${esc(v.mr_name)}</td>
    <td class="wrap">${ownerChip(v.entity_added_by)}<b>${v.entity_id ? recLink(v.entity_type, v.entity_id, v.entity_name || 'Record') : esc(v.entity_name || 'Record')}</b><br><span style="color:var(--text-muted);font-size:12px">${f.type}${v.is_first_visit ? ' · first visit' : ''}</span></td>
    <td>${esc(v.area || '—')}</td>
    <td>${esc(v.working_cluster || '—')}</td>
    <td>${esc(f.category)}${tag}</td>
    <td class="wrap">${detail || '—'}</td>
    <td class="wrap" title="${esc(v.comment_text || '')}">${esc((v.comment_text || '').slice(0, 140)) || '—'}</td>
    <td>${f.selfie ? `<a href="${esc(f.selfie)}" target="_blank" rel="noopener">${v.category === 'gift' ? 'View photo' : 'View selfie'}</a>` : ''}${f.selfie && f.map ? '<br>' : ''}${f.map ? `<a href="${f.map}" target="_blank" rel="noopener">View location</a>` : ''}${!f.selfie && !f.map ? '—' : ''}${locTag(v) ? '<br>' + locTag(v) : ''}</td>
  </tr>`;
}

function renderReport(res) {
  const s = res.summary;
  const stat = (n, l) => `<div class="rp-cardstat"><div class="n">${n}</div><div class="l">${l}</div></div>`;
  document.getElementById('rp-cards').innerHTML =
    stat(s.total, 'Total calls (met)') + stat(s.doctor_visits, 'Doctor calls (met)') + stat(s.chemist_visits, 'Chemist calls (met)') +
    stat(s.unique_doctors, 'Unique doctors met') + stat(s.unique_chemists, 'Unique chemists met') + stat(s.first_visits, 'First visits') +
    stat(s.doctor_not_met_calls || 0, 'Doctor NOT met (not counted)') + stat(s.doctor_assistant_calls || 0, 'Met doctor\'s assistant (not counted)') +
    stat(`${s.unique_doctors_not_met || 0} / ${s.unique_doctors_assistant || 0}`, 'Doctors not met / assistant only');
  document.getElementById('rp-samples-totals').innerHTML = (s.samples_by_product || []).length
    ? `<div class="panel"><h3>Samples given in this period</h3>${s.samples_by_product.map(p => `<span class="rp-tag" style="margin-right:6px;display:inline-block;margin-bottom:6px">${esc(p.product)} × ${p.quantity}</span>`).join('')}</div>`
    : '';
  document.getElementById('rp-tbody').innerHTML = rp.rows.length
    ? rp.rows.map(rpRowHtml).join('')
    : `<tr><td colspan="10" class="loading-row">No calls match these filters.</td></tr>`;
  document.getElementById('rp-count').textContent = rp.total ? `Showing ${rp.rows.length} of ${rp.total} calls` : '';
  document.getElementById('rp-more').style.display = rp.rows.length < rp.total ? '' : 'none';
}

function csvCell(val) {
  let t = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; // stops a spreadsheet treating text as a formula
  return '"' + t.replace(/"/g, '""') + '"';
}

function buildReportCsv(rows) {
  const head = ['Date', 'Time', 'MR', 'Call type', 'Name', 'Doctor added by', 'Locality', 'Working cluster', 'Distance from saved location (m)', 'Category', 'Doctor status at visit', 'First visit', 'Samples given', 'Chemist stock', 'Notes', 'Selfie link', 'Location link'];
  const lines = rows.map(v => {
    const f = rpFields(v);
    return [f.date, f.time, v.mr_name, f.type, v.entity_name, v.entity_added_by, v.area, v.working_cluster, v.distance_m ?? '', f.category, f.status, v.is_first_visit ? 'Yes' : '', f.samples, f.stock, v.comment_text, f.selfie, f.map].map(csvCell).join(',');
  });
  return '\ufeff' + [head.map(csvCell).join(','), ...lines].join('\r\n');
}

async function exportReportCsv() {
  const btn = document.getElementById('rf-export');
  btn.textContent = 'Preparing…'; btn.disabled = true;
  try {
    let all = [], total = Infinity;
    while (all.length < total && all.length < 5000) {
      const res = await api('/reports/visits?' + reportQuery({ sort: document.getElementById('rf-sort').value, limit: 500, offset: all.length }));
      if (!res.rows.length) break;
      all = all.concat(res.rows); total = res.total;
    }
    const url = URL.createObjectURL(new Blob([buildReportCsv(all)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `zivanta-call-report-${document.getElementById('rf-from').value}_to_${document.getElementById('rf-to').value}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    if (total > all.length) notify(`Exported the first ${all.length} of ${total} calls. Narrow the filters to export the rest.`);
  } catch (e) {
    notify("Couldn't export — " + e.message);
  } finally {
    btn.textContent = '⬇ Export to CSV'; btn.disabled = false;
  }
}
// ===== end admin reports =====

// ===== Users (admin only) =====
const ROLE_LABEL = { mr: 'Medical Representative', super: 'Super User', admin: 'Admin' };
let usersCache = [];
let editingUserId = null;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));

const ADMIN_VIEWS = ['activity', 'calldays', 'plancalls', 'reports', 'coverage', 'directory', 'calendar', 'checklist', 'summary', 'samplestock', 'maps', 'health', 'targets', 'products', 'areas', 'commission', 'audit', 'users'];
let adminView = 'activity', homeSearchCleared = false;
// ----- a refresh keeps you on the same tab (and the same open history); kept per browser tab, cleared when you sign out -----
const adminNavStore = () => { try { return typeof sessionStorage !== 'undefined' ? sessionStorage : null; } catch (e) { return null; } };
function readAdminNav() { const st = adminNavStore(); try { return st ? JSON.parse(st.getItem('zv_admin_nav') || 'null') : null; } catch (e) { return null; } }
function saveAdminNav(patch) {
  const st = adminNavStore();
  if (!st) return;
  try { st.setItem('zv_admin_nav', JSON.stringify({ ...(readAdminNav() || {}), ...patch })); } catch (e) { /* storage unavailable: a refresh simply goes Home */ }
}

// ----- browser Back / Forward walk through the screens you really visited (tab, open record history, scroll spot) -----
let adminPopping = false, adminNoPush = false;
const adminSeen = new Set();                    // tabs already loaded once: Back shows them as they were, without reloading
function adminPushState(st) {
  try {
    const cur = history.state || {};
    const same = cur.pv === st.pv && JSON.stringify(cur.hist || null) === JSON.stringify(st.hist || null);
    if (same) return;
    if (!cur.pv) { history.replaceState(st, ''); return; }                               // first screen: no extra entry
    history.replaceState(Object.assign({}, cur, { y: window.scrollY || 0 }), '');          // remember the scroll spot we are leaving
    history.pushState(st, '');
  } catch (e) { /* history API unavailable: the portal still works, Back just leaves it */ }
}
window.addEventListener('popstate', (e) => {
  const st = e.state;
  if (!st || !st.pv || !ADMIN_VIEWS.includes(st.pv)) return;
  adminPopping = true;
  try {
    if (st.pv === 'reports' && st.hist) { if (!(hs.type === st.hist.type && String(hs.id) === String(st.hist.id) && $id('rs-history').innerHTML)) openHistory(st.hist.type, st.hist.id); else showAdminView('reports'); }
    else { if (st.pv === 'reports') $id('rs-history').innerHTML = ''; showAdminView(st.pv); }
  } finally { adminPopping = false; }
  const y = st.y || 0, go = () => { try { window.scrollTo(0, y); } catch (err) { /* ignore */ } };
  requestAnimationFrame(go); setTimeout(go, 250); setTimeout(go, 700);
});

// The browser tab always names the screen you are on (Coverage · Zivanta, Maps · Zivanta, a doctor's name…), so several open tabs are easy to tell apart.
function adminTitle(v) {
  const b = document.getElementById('nav-' + v);
  const t = (b ? b.textContent : v).replace(/[^\p{L}\p{N}&\s]/gu, '').replace(/\s+/g, ' ').trim();
  return (window.ZIVANTA_ENV === 'uat' ? '[TEST] ' : '') + (t || 'ZMC') + ' · Zivanta';
}
function showAdminView(v) {
  if (['products', 'areas', 'audit', 'users'].includes(v) && currentUser?.role !== 'admin') v = 'activity'; // admin-only tabs (Activity / commission is visible to everyone, view-only for non-admins)
  saveAdminNav(v === 'reports' ? { view: v } : { view: v, hist: null });
  if (!adminPopping && !adminNoPush && !(v === 'reports' && history.state && history.state.hist && history.state.pv === 'reports')) adminPushState({ pv: v });
  if (!profileTab) { try { document.title = adminTitle(v); } catch (e) { /* the title is only a convenience */ } }
  const revisit = adminPopping && adminSeen.has(v);
  adminSeen.add(v);
  // A search belongs to the tab it was typed in: changing tab clears it.
  if (v !== adminView) {
    if (adminView === 'reports') resetRecordSearch();
    if (adminView === 'activity' && $id('f-q').value) { $id('f-q').value = ''; homeSearchCleared = true; }
    if (adminView === 'commission') $id('cm-q').value = '';
    if (adminView === 'products') $id('pv-q').value = '';
    if (adminView === 'coverage') $id('cv-q').value = '';
    if (adminView === 'directory') $id('dr-q').value = '';
    adminView = v;
  }
  const ids = { users: 'users-view', reports: 'reports-view', coverage: 'coverage-view', directory: 'directory-view', areas: 'areas-view', samplestock: 'samplestock-view', maps: 'maps-view', health: 'health-view', targets: 'targets-view', audit: 'audit-view', calendar: 'calendar-view', calldays: 'calldays-view', plancalls: 'plancalls-view', checklist: 'checklist-view', summary: 'summary-view', products: 'products-view', commission: 'commission-view' };
  Object.entries(ids).forEach(([name, id]) => { document.getElementById(id).style.display = name === v ? 'block' : 'none'; });
  document.querySelector('.layout').style.display = v === 'activity' ? '' : 'none';
  ADMIN_VIEWS.forEach(n => document.getElementById('nav-' + n).classList.toggle('active', n === v));
  if (!adminPopping) window.scrollTo(0, 0);
  if (revisit && v !== 'maps') return;                                   // Back: show the tab as it was left
  if (v === 'activity' && homeSearchCleared) { homeSearchCleared = false; loadActivity(); }
  if (v === 'users') { loadUsers(); loadSettingsPanel(); }
  if (v === 'targets') initTargets();
  if (v === 'maps') initMaps();
  if (v === 'health') initHealth();
  if (v === 'audit') initAudit();
  if (v === 'reports') initReports();
  if (v === 'coverage') initCoverage();
  if (v === 'directory') initDirectory();
  if (v === 'areas') initAreas();
  if (v === 'samplestock') initSampleStock();
  if (v === 'calendar') initCalendar();
  if (v === 'summary') initSummary();
  if (v === 'checklist') initChecklist();
  if (v === 'calldays') initCallDays();
  if (v === 'plancalls') initPlanCalls();
  if (v === 'products') loadProductsTab();
  if (v === 'commission') initCommission();
}

async function loadUsers() {
  try {
    usersCache = await api('/users');
    renderUsers();
  } catch (err) {
    document.getElementById('users-tbody').innerHTML = `<tr><td colspan="10" class="loading-row">Couldn't load users — ${esc(err.message)}</td></tr>`;
  }
}

// Yes / No buttons for the two selfie settings. Each one changes ONE person only.
function settingToggle(u, field) {
  const on = field === 'selfie_mandatory' ? u.selfie_mandatory !== false : !!u.gallery_upload_allowed;
  const bad = field === 'selfie_mandatory' ? !on : on;     // a selfie switched OFF, or the gallery switched ON, is the exception to watch
  return `<button class="ua-btn${bad ? ' danger' : ''}" id="set-${field}-${u.id}" onclick="toggleUserSetting(${u.id}, '${field}', ${!on})" title="Click to change">${on ? 'Yes' : 'No'}</button>`;
}
async function toggleUserSetting(id, field, value) {
  const u = usersCache.find(x => x.id === id);
  if (!u || !isAdminUser()) return;
  if (field === 'selfie_mandatory' && value === false && !confirm(`Turn OFF the mandatory selfie for ${u.full_name}?\n\nOnly ${u.full_name} will be able to post comments without a selfie. Every other user still needs one. You can turn it back on at any time.`)) return;
  if (field === 'gallery_upload_allowed' && value === true && !confirm(`Allow ${u.full_name} to choose the selfie from the phone's gallery?\n\nA gallery photo is not proof that it was taken live. It is marked "Gallery photo" in the timeline and reports. ${u.full_name} still has to provide a selfie if it is mandatory.`)) return;
  try {
    await api(`/users/${id}`, { method: 'PUT', body: JSON.stringify({ [field]: value }) });
    await loadUsers();
  } catch (e) { notify("Couldn't change that setting — " + e.message); }
}

function renderUsers() {
  const me = currentUser?.id;
  document.getElementById('users-tbody').innerHTML = usersCache.map(u => `
    <tr class="${u.active ? '' : 'inactive'}">
      <td>${u.photo_url ? `<img src="${esc(thumbUrl(u.photo_url, 64))}" alt="" style="width:28px;height:28px;border-radius:50%;object-fit:cover;vertical-align:middle;margin-right:8px">` : ''}<b>${esc(u.full_name)}</b></td>
      <td>${esc(u.username)}</td>
      <td><span class="role-badge ${u.role}">${ROLE_LABEL[u.role] || esc(u.role)}</span></td>
      <td>${esc(u.phone || '—')}</td>
      <td>${esc(u.email || '—')}</td>
      <td>${u.birthday ? esc(new Date(u.birthday + 'T12:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })) : '—'}</td>
      <td>${settingToggle(u, 'selfie_mandatory')}</td>
      <td>${settingToggle(u, 'gallery_upload_allowed')}</td>
      <td>${u.active ? 'Active' : 'Deactivated'}</td>
      <td style="white-space:nowrap">
        <button class="ua-btn" onclick="openUserModal(${u.id})">Edit</button>
        <button class="ua-btn" onclick="resetUserPassword(${u.id})">Reset password</button>
        ${u.id === me ? '' : `<button class="ua-btn ${u.active ? 'danger' : ''}" onclick="toggleUserActive(${u.id}, ${!u.active})">${u.active ? 'Deactivate' : 'Reactivate'}</button>`}
      </td>
    </tr>`).join('') || `<tr><td colspan="10" class="loading-row">No users yet.</td></tr>`;
}

function openUserModal(id) {
  editingUserId = id || null;
  const u = id ? usersCache.find(x => x.id === id) : null;
  document.getElementById('um-title').textContent = u ? 'Edit User' : 'Add User';
  document.getElementById('um-name').value = u?.full_name || '';
  document.getElementById('um-username').value = u?.username || '';
  document.getElementById('um-username').disabled = !!u; // username can't change after creation
  document.getElementById('um-role').value = u?.role || 'mr';
  document.getElementById('um-phone').value = u?.phone || '';
  document.getElementById('um-password').value = '';
  document.getElementById('um-password-field').style.display = u ? 'none' : '';
  document.getElementById('um-error').style.display = 'none';
  document.getElementById('user-modal').style.display = 'flex';
}

function closeUserModal() { document.getElementById('user-modal').style.display = 'none'; }

async function saveUser() {
  const err = document.getElementById('um-error');
  err.style.display = 'none';
  const body = {
    full_name: document.getElementById('um-name').value.trim(),
    role: document.getElementById('um-role').value,
    phone: document.getElementById('um-phone').value.trim()
  };
  try {
    if (editingUserId) {
      await api(`/users/${editingUserId}`, { method: 'PUT', body: JSON.stringify(body) });
    } else {
      body.username = document.getElementById('um-username').value.trim();
      body.password = document.getElementById('um-password').value;
      await api('/users', { method: 'POST', body: JSON.stringify(body) });
    }
    closeUserModal();
    loadUsers();
  } catch (e) {
    err.textContent = e.message;
    err.style.display = 'block';
  }
}

async function resetUserPassword(id) {
  const u = usersCache.find(x => x.id === id);
  const pw = prompt(`New password for ${u.full_name} (min 8 characters).\nTell them to use it to log in.`);
  if (pw === null) return;
  try {
    await api(`/users/${id}/reset-password`, { method: 'POST', body: JSON.stringify({ password: pw }) });
    notify('Password changed.');
  } catch (e) { notify("Couldn't reset — " + e.message); }
}

async function toggleUserActive(id, active) {
  const u = usersCache.find(x => x.id === id);
  const msg = active
    ? `Reactivate ${u.full_name}?`
    : `Deactivate ${u.full_name}? They will be signed out within seconds and cannot log in. Their visits and history are kept.`;
  if (!confirm(msg)) return;
  try {
    await api(`/users/${id}`, { method: 'PUT', body: JSON.stringify({ active }) });
    loadUsers();
  } catch (e) { notify("Couldn't update — " + e.message); }
}

async function loadFlaggedQueue() {
  const box = document.getElementById('flagged-list');
  try {
    const flagged = await api('/admin/flagged');
    renderFlaggedQueue(flagged);
  } catch (err) {
    box.innerHTML = `<div style="font-size:12px;color:var(--text-muted)">Couldn't load flagged items.</div>`;
  }
}

function renderFlaggedQueue(items) {
  const box = document.getElementById('flagged-list');
  if (!items.length) {
    box.innerHTML = `<div style="font-size:12px;color:var(--text-muted)">Nothing flagged right now.</div>`;
    return;
  }
  box.innerHTML = items.map(it => `
    <div class="flagged-item">
      <div class="fi-name">${it.entity_name} <span style="font-weight:400;color:var(--text-muted)">(${it.entity_type})</span></div>
      <div class="fi-meta">Flagged by ${it.flagged_by_name || 'Unknown'} · ${timeAgo(it.flagged_at)}${it.added_by_name ? ` · doctor added by ${esc(it.added_by_name)}` : ''}</div>
      <div class="fi-reason">${it.flag_reason || 'No reason given.'}</div>
      <div class="fi-actions">
        <button class="fi-delete" onclick="deleteFlagged('${it.entity_type}', ${it.id}, '${it.entity_name.replace(/'/g, "\\'")}')">Delete</button>
        <button class="fi-dismiss" onclick="dismissFlag('${it.entity_type}', ${it.id})">Not actually a problem</button>
      </div>
    </div>`).join('');
}

async function deleteFlagged(type, id, name) {
  if (!confirm(`Permanently delete "${name}"? This cannot be undone — all its visit history and comments go with it.`)) return;
  try {
    await api(`/${type}s/${id}`, { method: 'DELETE' });
    loadFlaggedQueue();
  } catch (err) {
    notify("Couldn't delete — " + err.message);
  }
}

async function dismissFlag(type, id) {
  try {
    await api(`/${type}s/${id}/unflag`, { method: 'POST' });
    loadFlaggedQueue();
  } catch (err) {
    notify("Couldn't dismiss — " + err.message);
  }
}

function timeAgo(iso) { return stamp(iso); }     // (kept by name) the exact date and time

async function loadActivity() {
  const date = document.getElementById('f-date').value;
  const user_id = document.getElementById('f-mr').value;
  const entity_type = document.getElementById('f-type').value;
  const q = document.getElementById('f-q').value.trim();
  if (!date) return;

  document.getElementById('qd-0').classList.toggle('active', date === todayStr(0));
  document.getElementById('qd-1').classList.toggle('active', date === todayStr(1));

  const ov = document.getElementById('home-overview'), tl = document.getElementById('home-timeline');
  ov.innerHTML = `<div class="loading-row">Loading the day…</div>`; tl.innerHTML = '';
  const base = new URLSearchParams({ date });
  if (user_id) base.set('user_id', user_id);
  const detail = new URLSearchParams(base);
  if (entity_type) detail.set('entity_type', entity_type);
  if (q) detail.set('q', q);
  try {
    const [overview, activity] = await Promise.all([api(`/admin/daily-overview?${base}`), api(`/admin/daily-activity?${detail}`)]);
    renderOverview(overview);
    renderTimeline(activity.activity);
    if (date === todayStr(0)) loadHomeAlerts(); else $id('home-alerts').innerHTML = '';
  } catch (err) {
    ov.innerHTML = `<div class="empty-state">Couldn't load activity — ${esc(err.message)}</div>`;
  }
}

// ----- small shared helpers -----
// the one exact date-and-time format used for every comment and update: 22 Oct 2026, 3:42 PM (Indian time); never a relative time
const stamp = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).replace(/\b(am|pm)\b/, (x) => x.toUpperCase()) : '—');
const hm = (iso) => iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '—';
const dmy = (iso) => iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—';
const dur = (min) => min == null ? '—' : `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m`;
const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const mapUrl = (lat, lng) => (lat != null && lng != null) ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}` : '';
const locLink = (lat, lng) => mapUrl(lat, lng) ? `<a href="${mapUrl(lat, lng)}" target="_blank" rel="noopener" title="View location">📍</a>` : '';
const stars = (n) => n ? '★'.repeat(n) + '☆'.repeat(5 - n) : '—';
const STATUS_WORDS = { in_progress: 'Working', closed: 'Day closed', not_started: 'Not started', off: 'Off' };
const DAY_LABELS = { field_work: 'Field work', team_meeting: 'Team meeting', team_bonding: 'Team bonding activity', training: 'Training', office_work: 'Office work', travel: 'Travel', other: 'Other' };
const MARK_LABELS = { holiday: 'Holiday', leave: 'Leave', leave_unpaid: 'Leave without pay', team_meeting: 'Team meeting', team_bonding: 'Team bonding activity', training: 'Training', office_work: 'Office work', travel: 'Travel', other: 'Other' };
const MARK_ORDER = ['holiday', 'leave', 'leave_unpaid', 'team_meeting', 'team_bonding', 'training', 'office_work', 'travel', 'other'];
const MARK_RETIRED = ['office_work', 'travel'];            // no longer offered; days saved earlier keep their names
const markPickList = () => Object.entries(MARK_LABELS).filter(([k]) => !MARK_RETIRED.includes(k));
const isAdminUser = () => currentUser?.role === 'admin';
// How an MR said they felt at Start Day (5 great .. 1 unwell)
const MOODS = { 5: { face: '😄', label: 'Great' }, 4: { face: '🙂', label: 'Good' }, 3: { face: '😐', label: 'Okay' }, 2: { face: '😕', label: 'Not great' }, 1: { face: '🤒', label: 'Unwell' } };
const CHECK_LABELS = { helmet: 'Helmet', icard: 'i-Card', brochure: 'Brochure', samples: 'Samples' };
const checkMissing = (c) => c ? Object.keys(CHECK_LABELS).filter(k => c[k] === false).map(k => CHECK_LABELS[k]) : [];
// Start-day checklist cell: all yes = ✔; any no = names of what was missing; none recorded = —
const checkCell = (c, dayType) => !c ? (dayType && dayType !== 'field_work' ? '—' : '<span style="color:var(--text-muted)">—</span>')
  : checkMissing(c).length ? `<span style="color:#C0392B;font-weight:700" title="Answered No at Start Day">✖ ${esc(checkMissing(c).join(', '))}</span>` : '<span style="color:#2E7D3A;font-weight:700" title="Helmet, i-Card, Brochure and Samples: all yes">✔ All</span>';
const moodCell = (v, note) => v && MOODS[v] ? `<span title="${esc(MOODS[v].label + (note ? ' — ' + note : ''))}" style="font-size:18px">${MOODS[v].face}</span>${note ? ` <span style="color:var(--text-muted);font-size:12px">${esc(note.slice(0, 40))}</span>` : ''}` : '—';
const PAY_MODES = { cash: 'Cash', upi: 'UPI', cheque: 'Cheque', bank_transfer: 'Bank transfer', other: 'Other' };
// Small version of a stored photo for lists (the full-size one opens on click)
function thumbUrl(url, w) {
  return typeof url === 'string' && url.includes('/image/upload/') && !/\/upload\/[a-z]_/.test(url)
    ? url.replace('/image/upload/', `/image/upload/w_${w},c_limit,q_auto,f_auto/`) : url;
}
const photoImg = (url, alt) => `<img class="ti-photo" src="${esc(thumbUrl(url, 220))}" alt="${esc(alt)}" title="Click to view full size" data-photo="${esc(url)}" data-ptype="image" loading="lazy">`;

function renderOverview(o) {
  homeData = o;
  const s = o.summary;
  const stat = (n, l) => `<div class="ov-stat"><div class="n">${n}</div><div class="l">${l}</div></div>`;
  const label = new Date(o.date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  let html = `<h2 style="margin:0 0 12px;font-size:18px">📅 ${label}</h2><div class="ov-stats">`
    + stat(`${s.mrs_started}/${s.mrs_total}`, 'MRs started') + stat(s.total_calls, 'Total calls (met)') + stat(s.doctor_calls, 'Doctor calls (met)') + stat(s.chemist_calls, 'Chemist calls (met)')
    + stat(s.unique_doctors, 'Doctors met') + stat(`${s.doctors_not_met || 0} / ${s.doctors_assistant || 0}`, 'Doctors not met / assistant only') + stat(s.unique_chemists, 'Chemists met') + stat(s.first_visits, 'First visits')
    + stat(`${s.sample_calls} · ${s.sample_units}`, 'Sample calls · units') + stat(s.gift_calls, 'Gifts') + stat(s.stock_entries, 'Stock updates')
    + stat(s.new_doctors, 'New doctors') + stat(s.new_chemists, 'New chemists')
    + (s.commission_amount !== undefined ? stat(money(s.commission_amount), `Commission paid (${s.commission_payments})`) : '')
    + '</div>';
  if (o.not_started.length && o.date !== todayStr(0)) html += `<div class="ov-alert">⚠ Not started yet: <b>${o.not_started.map(esc).join(', ')}</b></div>`;
  if ((o.health_alerts || []).length) html += `<div class="ov-alert">Not feeling well today: ${o.health_alerts.map(x => `<b>${esc(x.full_name)}</b> (${esc(MOODS[x.mood] ? MOODS[x.mood].face + ' ' + MOODS[x.mood].label : '')}${x.mood_note ? ' — ' + esc(x.mood_note) : ''})`).join(', ')}</div>`;
  const kitMiss = o.mrs.filter(m => checkMissing(m.checklist).length);
  if (kitMiss.length) html += `<div class="ov-alert">Field-work checklist — something missing: ${kitMiss.map(m => `<b>${esc(m.full_name)}</b> (${esc(checkMissing(m.checklist).join(', '))})`).join(', ')}</div>`;
  if ((o.off_today || []).length) html += `<div class="ov-alert info">Off today: ${o.off_today.map(x => `<b>${esc(x.full_name)}</b> (${esc(MARK_LABELS[x.day_type] || x.day_type)}${x.title ? ' — ' + esc(x.title) : ''})`).join(', ')}</div>`;

  const rows = o.mrs.map(m => `<tr>
      <td><b>${esc(m.full_name)}</b>${m.role !== 'mr' ? ` <span class="rp-tag">${esc(ROLE_LABEL[m.role] || m.role)}</span>` : ''}</td>
      <td><span class="ov-chip ${m.status}">${STATUS_WORDS[m.status]}</span></td>
      <td>${m.day_type ? esc(DAY_LABELS[m.day_type] || m.day_type) + (m.day_note ? ` <span style="color:var(--text-muted)">(${esc(m.day_note)})</span>` : '') : (m.mark ? esc(MARK_LABELS[m.mark.day_type] || m.mark.day_type) + (m.mark.title ? ` — ${esc(m.mark.title)}` : '') : '—')}</td>
      <td>${moodCell(m.mood, m.mood_note)}</td>
      <td>${checkCell(m.checklist, m.day_type)}</td>
      <td>${hm(m.day_started_at)} ${locLink(m.start_lat, m.start_lng)}</td>
      <td>${hm(m.day_ended_at)} ${locLink(m.end_lat, m.end_lng)}</td>
      <td>${dur(m.worked_minutes)}</td>
      <td><b>${m.calls}</b></td>
      <td>${m.doctor_calls} / ${m.chemist_calls}</td>
      <td>${m.first_visits}</td>
      <td>${m.sample_calls ? `${m.sample_calls} (${m.sample_units} units)` : '—'}</td>
      <td>${m.gifts || '—'}</td>
      <td>${m.stock_entries || '—'}</td>
      <td>${m.first_call_at ? `${hm(m.first_call_at)} – ${hm(m.last_call_at)}` : '—'}</td>
    </tr>`).join('');
  html += `<div class="panel" style="padding:0;overflow-x:auto"><table class="user-table rp-tbl">
      <thead><tr><th>MR</th><th>Status</th><th>Type of day</th><th>Feeling</th><th>Checklist</th><th>Day started</th><th>Day ended</th><th>Hours</th><th>Calls</th><th>Dr / Chem</th><th>1st visits</th><th>Samples</th><th>Gifts</th><th>Stock</th><th>First – last call</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="15" class="loading-row">No MR activity for this day.</td></tr>`}</tbody></table></div>`;

  const max = Math.max(1, ...o.areas.map(a => a.calls));
  const areaHtml = o.areas.length
    ? o.areas.map(a => `<div class="ov-bar"><span style="width:130px">${esc(a.area)}</span><span class="bar" style="width:${Math.round(a.calls / max * 160)}px"></span><b>${a.calls}</b></div>`).join('')
    : `<div style="font-size:12.5px;color:var(--text-muted)">No calls yet.</div>`;
  const newHtml = o.new_records.length
    ? o.new_records.map(r => `<div style="font-size:13px;margin-bottom:5px"><a href="#" data-hist="${r.entity_type}:${r.id}"><b>${esc(r.name)}</b></a> <span style="color:var(--text-muted)">(${r.entity_type}${r.area ? ' · ' + esc(r.area) : ''}${r.added_by ? ' · added by ' + esc(r.added_by) : ''} · ${hm(r.created_at)})</span></div>`).join('')
    : `<div style="font-size:12.5px;color:var(--text-muted)">None added.</div>`;
  html += `<div class="rf-grid" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr));margin-top:14px">
      <div class="panel"><h3>Where the calls were (by area)</h3>${areaHtml}</div>
      <div class="panel"><h3>New doctors &amp; chemists added</h3>${newHtml}</div></div>`;
  document.getElementById('home-overview').innerHTML = html;
}

function tlVisitHtml(item) {
  const area = item.area || '';
  const icon = item.category === 'gift' ? '🎁' : item.category === 'samples' ? '📦' : '💬';
  const samples = (item.samples || []).map(s => `${esc(s.product)} × ${s.quantity}`).join(', ');
  const link = mapUrl(item.lat, item.lng);
  return `
    <div class="timeline-item">
      <div class="ti-head">
        <div class="ti-icon visit">${icon}</div>
        <span class="ti-mr">${esc(item.author_name)}</span><span>→</span>
        <a href="#" class="ti-entity" data-hist="${item.entity_type}:${item.entity_id}" title="Open full history" style="text-decoration:none">${esc(item.entity_name || 'Record')} <span style="color:var(--text-muted);font-weight:400">(${item.entity_type})</span></a>
        ${ownerChip(item.entity_added_by)}
        ${locTag(item)}
        <span class="ti-time">${hm(item.occurred_at)}</span>
      </div>
      ${area ? `<div style="font-size:12px;color:var(--text-muted);margin:-4px 0 8px">${esc(area)}</div>` : ''}
      ${item.comment_text ? `<div class="ti-body">${esc(item.comment_text)}</div>` : ''}
      ${samples ? `<div class="ti-body" style="font-size:14.4px"><b>Samples:</b> ${samples}</div>` : ''}
      ${item.photo_url ? photoImg(item.photo_url, item.category === 'gift' ? 'Gift photo' : 'Verification selfie') : ''}
      ${photoSourceNote(item)}
      <div class="ti-badges">
        ${item.category === 'gift' ? `<span class="badge" style="background:#FFF4DC;color:#8A5A00">🎁 Gift</span>` : ''}
        ${item.category === 'samples' ? `<span class="badge badge-check">📦 Samples</span>` : ''}
        ${item.is_first_visit ? `<span class="badge badge-geo">📍 First visit — verified</span>` : (link ? `<span class="badge badge-geo">📍 Location verified</span>` : '')}
        ${link ? `<a href="${link}" target="_blank" rel="noopener" class="badge" style="background:var(--purple-tint);color:var(--purple);text-decoration:none">🗺️ View exact location (${Number(item.lat).toFixed(4)}, ${Number(item.lng).toFixed(4)})</a>` : ''}
      </div>
      <button class="reply-toggle" onclick="toggleReply(${item.id})">💬 ${item.reply_count > 0 ? `${item.reply_count} repl${item.reply_count === 1 ? 'y' : 'ies'}` : 'Add comment / ask a question'}</button>
      ${isAdminUser() ? `<button class="ua-btn danger" style="margin-left:8px" onclick="deleteVisitAdmin(${item.id}, 'home')">Delete</button>` : ''}
      <div id="reply-box-${item.id}"></div>
    </div>`;
}

function tlStockHtml(item) {
  const word = { supply: 'Delivered', check: 'Counted on shelf', sold: 'Sold (old entry)' }[item.entry_type] || item.entry_type;
  return `
    <div class="timeline-item">
      <div class="ti-head">
        <div class="ti-icon stock">📦</div>
        <span class="ti-mr">${esc(item.author_name)}</span><span>→</span>
        <a href="#" class="ti-entity" data-hist="chemist:${item.entity_id}" style="text-decoration:none">${esc(item.entity_name)}</a>
        <span class="ti-time">${hm(item.occurred_at)}</span>
      </div>
      <div class="ti-body"><b>${esc(item.product_name)}</b> — ${word} <b>${item.quantity}</b> units</div>
      ${item.comment_text ? `<div class="ti-body" style="color:var(--text-muted);font-size:15.6px">${esc(item.comment_text)}</div>` : ''}
      ${item.photo_url ? photoImg(item.photo_url, 'Stock photo') : ''}
      <div class="ti-badges"><span class="badge ${item.entry_type === 'supply' ? 'badge-supply' : 'badge-check'}">${item.entry_type === 'supply' ? '📦 Stock supplied' : item.entry_type === 'sold' ? '🛒 Stock sold' : '🔍 Stock checked'}</span></div>
    </div>`;
}

let tlActivity = [], tlTools = { q: '', sort: 'new' };
function setTimelineTools(key, value) { tlTools[key] = value; renderTimeline(tlActivity, true); }
function timelineRows(activity) {
  const q = tlTools.q.trim().toLowerCase();
  const rows = activity.filter(it => !q || [it.author_name, it.entity_name, it.comment_text, it.product_name, it.category, it.area].join(' ').toLowerCase().includes(q));
  const by = { new: (a, b) => new Date(b.occurred_at) - new Date(a.occurred_at), old: (a, b) => new Date(a.occurred_at) - new Date(b.occurred_at),
    mr: (a, b) => String(a.author_name).localeCompare(String(b.author_name)) || new Date(b.occurred_at) - new Date(a.occurred_at),
    name: (a, b) => String(a.entity_name).localeCompare(String(b.entity_name)) || new Date(b.occurred_at) - new Date(a.occurred_at) };
  return rows.sort(by[tlTools.sort] || by.new);
}
function renderTimeline(activity, keepTools) {
  const box = document.getElementById('home-timeline');
  tlActivity = activity;
  if (!keepTools) { tlTools = { q: '', sort: 'new' }; $id('tl-q').value = ''; $id('tl-sort').value = 'new'; }
  $id('tl-tools').style.display = activity.length ? 'flex' : 'none';
  if (!activity.length) { box.innerHTML = `<div class="empty-state">No activity found for these filters.</div>`; return; }
  const rows = timelineRows(activity);
  box.innerHTML = `<h3 style="font-size:12px;text-transform:uppercase;letter-spacing:0.5px;color:var(--text-muted);margin:18px 0 10px">Call-by-call timeline · ${rows.length === activity.length ? activity.length : `${rows.length} of ${activity.length}`} entr${rows.length === 1 ? 'y' : 'ies'}</h3>`
    + (rows.length ? rows.map(it => it.record_type === 'visit' ? tlVisitHtml(it) : tlStockHtml(it)).join('') : `<div class="empty-state">Nothing matches this filter.</div>`);
}

let openReplies = new Set();
async function toggleReply(visitId) {
  const box = document.getElementById(`reply-box-${visitId}`);
  if (openReplies.has(visitId)) { openReplies.delete(visitId); box.innerHTML=''; return; }
  openReplies.add(visitId);
  box.innerHTML = `<div style="font-size:12px;color:var(--text-muted);padding:6px 0">Loading…</div>`;
  try {
    const replies = await api(`/visits/${visitId}/replies`);
    renderReplyBox(visitId, replies);
  } catch (err) {
    box.innerHTML = `<div style="font-size:12px;color:var(--danger)">Couldn't load replies.</div>`;
  }
}

function renderReplyBox(visitId, replies) {
  const box = document.getElementById(`reply-box-${visitId}`);
  const list = replies.map(r => `
    <div class="reply-msg ${r.author_role==='mr'?'mr':'admin'}">
      <div class="rm-head"><b>${r.author_name}${r.author_role==='admin'?' (Admin)':r.author_role==='super'?' (Super User)':''}</b><span style="color:var(--text-muted)">${timeAgo(r.created_at)}</span></div>
      ${esc(r.message)}
    </div>`).join('');
  box.innerHTML = `
    <div class="reply-box">
      ${list || `<div style="font-size:12px;color:var(--text-muted)">No replies yet — be the first to ask.</div>`}
      <div class="reply-input-row">
        <input type="text" id="reply-input-${visitId}" placeholder="Ask a question or leave a note for the MR…">
        <button onclick="sendReply(${visitId})">Send</button>
      </div>
    </div>`;
}

async function sendReply(visitId) {
  const input = document.getElementById(`reply-input-${visitId}`);
  const message = input.value.trim();
  if (!message) return;
  try {
    await api(`/visits/${visitId}/replies`, { method: 'POST', body: JSON.stringify({ message }) });
    const replies = await api(`/visits/${visitId}/replies`);
    renderReplyBox(visitId, replies);
  } catch (err) {
    notify("Couldn't send — " + err.message);
  }
}

// ===== Photos: full-size viewer + upload =====
const $id = (id) => document.getElementById(id);
function openPhoto(url, type) {
  if (!url) return;
  if (type === 'pdf') { window.open(url, '_blank', 'noopener'); return; }
  $id('lightbox-img').src = url;
  $id('lightbox-open').href = url;
  $id('lightbox').style.display = 'flex';
}
function closePhoto() {
  const lb = $id('lightbox');
  if (lb && lb.style.display !== 'none') { lb.style.display = 'none'; $id('lightbox-img').src = ''; }
}
// One listener handles every click on a photo, a record link or a doctor pick
document.addEventListener('click', (e) => {
  const t = e.target;
  const near = (sel) => (t && t.closest ? t.closest(sel) : null);
  const ph = near('[data-photo]');
  if (ph) { e.preventDefault(); openPhoto(ph.dataset.photo, ph.dataset.ptype); return; }
  const hi = near('[data-hist]');
  if (hi) { e.preventDefault(); const [type, id] = hi.dataset.hist.split(':'); window.open(profileUrl(type, Number(id)), '_blank', 'noopener'); return; }   // every doctor / chemist name opens its profile in a NEW tab
  const pd = near('[data-pick-doc]');
  if (pd) { e.preventDefault(); pickCommissionDoctor(Number(pd.dataset.pickDoc), pd.dataset.name); return; }
  if (near('#lightbox') && !near('#lightbox-open')) closePhoto();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePhoto(); });

// Phone photos are several MB. Shrink before sending so storage stays small.
async function shrinkImage(file, maxDim = 1280, quality = 0.75) {
  try {
    if (!file.type.startsWith('image/') || file.size < 250 * 1024) return file;
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', quality));
    return blob && blob.size < file.size ? new File([blob], 'evidence.jpg', { type: 'image/jpeg' }) : file;
  } catch (e) { return file; }
}
async function apiUpload(file) {
  const small = await shrinkImage(file);
  const form = new FormData();
  form.append('photo', small, small.name || 'evidence');
  const res = await fetch(`${API_BASE}/upload`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  if (res.status === 401) { logout(); throw new Error('unauthorized'); }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Upload failed');
  return data; // { url, type }
}
