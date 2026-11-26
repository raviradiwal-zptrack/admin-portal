// ===== v2.24.0: sidebar + sub-tabs (C2), the Home dashboard (C1) and the charts on the Calls report (C9) =====
// This file only ADDS a layer on top of the screens that already exist. The old top buttons (#nav-*) stay in the page, hidden:
// they still decide what each role may open, and showAdminView() still switches the screens exactly as before.

const NAV_GROUPS = [
  { id: 'home',   label: 'Home',                icon: '🏠', views: ['activity', 'calldays', 'plancalls'] },
  { id: 'perf',   label: 'Performance',         icon: '📊', views: ['reports', 'coverage', 'targets'] },
  { id: 'att',    label: 'Attendance',          icon: '🗓', views: ['calendar', 'checklist', 'summary'] },
  { id: 'rec',    label: 'Doctors & chemists',  icon: '🩺', views: ['directory', 'maps'] },
  { id: 'stock',  label: 'Products & stock',    icon: '📦', views: ['products', 'samplestock'] },
  { id: 'money',  label: 'Commission',          icon: '💰', views: ['commission'] },
  { id: 'people', label: 'Users & territories', icon: '👥', views: ['users', 'areas'] },
  { id: 'data',   label: 'Data & audit',        icon: '🛡', views: ['health', 'audit'] }
];
const NAV_TAB_LABEL = { activity: 'Home', calldays: 'Call-day plan', plancalls: 'Planned calls', reports: 'Calls & reports', coverage: 'Coverage', targets: 'Targets', calendar: 'Calendar', checklist: 'Start-day checklist', summary: 'Month summary',
  directory: 'List', maps: 'Map', products: 'Products', samplestock: 'Sample stock', commission: 'Commission', users: 'Users', areas: 'Territories (working clusters)', health: 'Data health', audit: 'Audit log' };
const navLast = {};          // the tab you were last on in each group, so clicking a group takes you back there

function navAllowed(v) { const b = document.getElementById('nav-' + v); return !!b && b.style.display !== 'none'; }
function navGroupOf(v) { return NAV_GROUPS.find(g => g.views.includes(v)) || NAV_GROUPS[0]; }

function navBuild() {
  if (document.getElementById('sidebar')) return;
  const side = document.createElement('nav');
  side.id = 'sidebar'; side.setAttribute('aria-label', 'Main menu');
  const brand = document.createElement('div'); brand.className = 'sb-brand';
  brand.innerHTML = '<span class="sb-logo">Z</span><span>Zivanta<small>Management Console · ZMC</small></span>';
  brand.onclick = () => showAdminView('activity');
  side.appendChild(brand);
  NAV_GROUPS.forEach(g => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'sb-item'; b.id = 'sb-' + g.id;
    b.innerHTML = `<span class="sb-ic" aria-hidden="true">${g.icon}</span><span>${g.label}</span>`;
    b.onclick = () => { const vs = g.views.filter(navAllowed); showAdminView(navLast[g.id] && vs.includes(navLast[g.id]) ? navLast[g.id] : vs[0]); document.body.classList.remove('side-open'); };
    side.appendChild(b);
  });
  const sub = document.createElement('div'); sub.id = 'subtabs'; sub.className = 'subtabs'; sub.setAttribute('role', 'tablist');
  const screen = document.getElementById('app-screen');
  screen.insertBefore(side, screen.firstChild);
  const after = document.getElementById('schema-banner');
  after.parentNode.insertBefore(sub, after.nextSibling);
  const burger = document.createElement('button'); burger.type = 'button'; burger.id = 'sb-burger'; burger.setAttribute('aria-label', 'Open the menu'); burger.textContent = '☰';
  burger.onclick = () => document.body.classList.toggle('side-open');
  const top = document.querySelector('.topbar'); top.insertBefore(burger, top.firstChild);
  const veil = document.createElement('div'); veil.id = 'sb-veil'; veil.onclick = () => document.body.classList.remove('side-open'); screen.appendChild(veil);
  document.body.classList.add('has-side');
}

function navSync(v) {
  navBuild();
  const g = navGroupOf(v);
  navLast[g.id] = v;
  NAV_GROUPS.forEach(x => {
    const b = document.getElementById('sb-' + x.id);
    const ok = x.views.some(navAllowed);
    b.style.display = ok ? '' : 'none';
    b.classList.toggle('on', x.id === g.id);
    if (x.id === g.id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  const vs = g.views.filter(navAllowed), sub = document.getElementById('subtabs');
  sub.innerHTML = '';
  if (vs.length > 1) vs.forEach(x => {
    const t = document.createElement('button'); t.type = 'button'; t.className = 'st' + (x === v ? ' on' : ''); t.setAttribute('role', 'tab'); t.setAttribute('aria-selected', String(x === v));
    t.textContent = NAV_TAB_LABEL[x] || x;
    // the Map opens in its own browser tab so it gets the whole screen (if the browser blocks the new tab, it opens here instead)
    t.onclick = x === 'maps' ? () => { let w = null; try { w = window.open(location.pathname + location.search + '#map', '_blank'); } catch (e) { w = null; } if (!w) showAdminView('maps'); } : () => showAdminView(x);
    if (x === 'maps') t.textContent = 'Map ↗';
    sub.appendChild(t);
  });
  sub.style.display = vs.length > 1 ? '' : 'none';
  document.body.classList.toggle('has-subtabs', vs.length > 1);
  document.body.classList.remove('side-open');
  dashSync(v);
}

// every existing call to showAdminView (the buttons, Back / Forward, deep links) now also updates the sidebar
const _showAdminViewV223 = showAdminView;
showAdminView = function (v) {
  _showAdminViewV223(v);
  try { navSync(typeof adminView !== 'undefined' && adminView ? adminView : v); } catch (e) { /* the sidebar is a convenience: the screens work without it */ }
};

// ----- C1: the manager dashboard at the top of Home. Every number opens the list behind it. -----
const dash = { at: 0, busy: false, ov: null, ovPrev: null };
const dashDow = (ymd) => new Date(ymd + 'T00:00:00Z').getUTCDay();
function dashSync(v) {
  let box = document.getElementById('dash');
  if (!box) {
    box = document.createElement('div'); box.id = 'dash'; box.className = 'dash';
    const layout = document.querySelector('.layout'); layout.parentNode.insertBefore(box, layout);
  }
  box.style.display = v === 'activity' ? '' : 'none';
  if (v === 'activity' && Date.now() - dash.at > 60000 && !dash.busy) loadDash();
}
async function loadDash() {
  const box = document.getElementById('dash'); dash.busy = true;
  const today = todayStr(0), yest = todayStr(1), month = today.slice(0, 7);
  if (!dash.at) box.innerHTML = '<div class="loading-row">Loading the dashboard…</div>';
  const safe = (p) => p.catch(() => null);
  const [ov, ovPrev, cov, sc, cdw] = await Promise.all([
    safe(api('/admin/daily-overview?date=' + today)),
    dashDow(yest) === 0 ? Promise.resolve(null) : safe(api('/admin/daily-overview?date=' + yest)),   // a Sunday is not a missed day
    safe(api('/reports/coverage?limit=1&period_days=30')),
    safe(api('/targets/scorecard?month=' + month)),
    safe(api('/wall?range=today&scope=team'))
  ]);
  dash.ov = ov; dash.ovPrev = ovPrev; dash.at = Date.now(); dash.busy = false;
  const tiles = [];
  if (ov) {
    const s = ov.summary;
    tiles.push({ id: 'started', label: 'MRs started today', big: `${s.mrs_started} of ${s.mrs_total}`, sub: s.mrs_total - s.mrs_started - s.mrs_off > 0 ? `${s.mrs_total - s.mrs_started - s.mrs_off} not started yet` : 'Everyone is on the road', warn: s.mrs_total - s.mrs_started - s.mrs_off > 0 });
    tiles.push({ id: 'calls', label: 'Calls today', big: s.total_calls, sub: `${s.doctor_calls} doctor · ${s.chemist_calls} chemist` });
  }
  if (cov) {
    const c = cov.summary;
    tiles.push({ id: 'cold', label: 'Going cold', big: c.attention, sub: `${c.never} never called`, subHtml: `<span class="dt-link" onclick="event.stopPropagation();dashOpen('never')" title="List the ${c.never} never called">${c.never} never called ›</span>`, warn: c.attention > 0 });
    if (c.mgr_due !== undefined) tiles.push({ id: 'mgr', label: 'RX / Potential doctors due a manager call', big: c.mgr_due, sub: `every ${c.mgr_days || 30} days` });
  }
  if (sc) {
    const ranked = sc.rows.filter(r => r.overall_pct !== null), ok = ranked.filter(r => r.on_track).length;
    if (ranked.length) tiles.push({ id: 'targets', label: 'MRs on track for targets', big: `${ok} of ${ranked.length}`, sub: `${sc.pace_pct}% of the month gone`, warn: ok < ranked.length });
  }
  if (cdw && cdw.calls && cdw.calls[0]) {
    const list = cdw.calls[0].doctors, open = list.filter(d => !d.done).length;
    tiles.push({ id: 'calldays', label: 'Call-day doctors today', big: list.length, sub: list.length ? `${open} not called yet` : 'No RX / Potential call days', warn: open > 0 });
  }
  if (ovPrev) { const n = ovPrev.not_started.length; tiles.push({ id: 'missed', label: 'Missed yesterday', big: n, sub: n ? 'MRs with no start and no calls' : 'No missed days', warn: n > 0 }); }
  if (!tiles.length) { box.innerHTML = ''; return; }
  box.innerHTML = tiles.map(t => `<button type="button" class="dt${t.warn ? ' warn' : ''}" onclick="dashOpen('${t.id}')"><span class="dt-l">${esc(t.label)}</span><span class="dt-b">${esc(String(t.big))}</span><span class="dt-s">${t.subHtml || esc(t.sub)}</span></button>`).join('');
}
function dashModal(title, html) {
  let m = document.getElementById('dash-modal');
  if (!m) { m = document.createElement('div'); m.id = 'dash-modal'; m.className = 'dash-modal'; m.onclick = (e) => { if (e.target === m) m.style.display = 'none'; }; document.body.appendChild(m); }
  m.innerHTML = `<div class="dm-box" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="dm-head"><b>${esc(title)}</b><button type="button" class="dm-x" aria-label="Close" onclick="document.getElementById('dash-modal').style.display='none'">✕</button></div><div class="dm-body">${html}</div></div>`;
  m.style.display = 'flex';
}
function dashOpen(id) {
  const ov = dash.ov, prev = dash.ovPrev;
  if (id === 'calldays') return showAdminView('calldays');
  if (id === 'started' && ov) {
    const rows = ov.mrs.filter(m => m.role === 'mr').map(m => {
      const st = m.status === 'not_started' ? '<span class="dm-bad">Not started</span>' : m.status === 'off' ? `Off${m.mark ? ' · ' + esc(m.mark.title || m.mark.day_type) : ''}` : `Started ${esc(hm(m.day_started_at))}${m.status === 'closed' ? ' · day ended' : ''}`;
      return `<tr><td>${esc(m.full_name)}</td><td>${st}</td><td class="r">${m.calls}</td></tr>`;
    }).join('');
    return dashModal('MRs today', `<table class="dm-t"><thead><tr><th>MR</th><th>Status</th><th class="r">Calls</th></tr></thead><tbody>${rows}</tbody></table>`);
  }
  if (id === 'missed' && prev) {
    const names = prev.not_started;
    return dashModal('Missed yesterday', names.length ? `<ul class="dm-ul">${names.map(n => `<li>${esc(n)}</li>`).join('')}</ul><p class="dm-note">No start, no calls and no holiday or leave on the calendar.</p>` : '<p>Nobody missed a day.</p>');
  }
  if (id === 'calls') { document.getElementById('f-date').value = todayStr(0); document.getElementById('f-mr').value = ''; loadActivity(); const t = document.getElementById('home-overview'); if (t) t.scrollIntoView({ behavior: 'smooth' }); return; }
  if (id === 'cold' || id === 'mgr' || id === 'never') {
    // open Coverage with EXACTLY the filters the tile counted: doctors & chemists, 30 days, nothing else left over from an earlier visit
    ['cv-city', 'cv-area', 'cv-rx', 'cv-core', 'cv-rating', 'cv-mr', 'cv-owner', 'cv-q'].forEach(x => { const el = document.getElementById(x); if (el) el.value = ''; });
    document.getElementById('cv-type').value = 'both'; document.getElementById('cv-period').value = '30';
    cv.att = id === 'cold' ? '1' : ''; cv.focus = id === 'mgr' ? 'mgr_due' : id === 'never' ? 'never' : ''; cv.nv = ''; cv.sort = 'priority';
    showAdminView('coverage'); try { cvChips(); } catch (e) { /* chips are cosmetic */ } return;
  }
  if (id === 'targets') return showAdminView('targets');
}

// ----- C9: charts on the Calls report (same filters as the list below them) -----
const callCharts = { seq: 0, last: null };
const _runReportV223 = runReport;
runReport = async function (reset) {
  const r = await _runReportV223.apply(this, arguments);
  if (reset) loadCallCharts();
  return r;
};
const fmtMin = (m) => { if (m == null) return '–'; const h = Math.floor(m / 60), mm = String(m % 60).padStart(2, '0'); return `${((h + 11) % 12) + 1}:${mm} ${h < 12 ? 'AM' : 'PM'}`; };
const fmtSpan = (m) => (m == null ? '–' : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`);
const shortDay = (ymd) => new Date(ymd + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
async function loadCallCharts() {
  const rc = document.getElementById('rp-cards'); if (!rc) return;
  let box = document.getElementById('rp-charts');
  if (!box) { box = document.createElement('div'); box.id = 'rp-charts'; box.className = 'panel rp-charts'; rc.parentNode.insertBefore(box, rc); }
  const my = ++callCharts.seq;
  box.innerHTML = '<div class="loading-row">Loading the charts…</div>';
  try {
    const d = await api('/reports/call-stats?' + reportQuery({}));
    if (my !== callCharts.seq) return;                                     // a newer search has started
    callCharts.last = d;
    if (!d.per_day.length) { box.innerHTML = '<div class="empty-state">No calls in these dates and filters, so there is nothing to chart.</div>'; return; }
    box.innerHTML = renderCallCharts(d);
  } catch (e) { if (my === callCharts.seq) box.innerHTML = `<div class="empty-state">Couldn't load the charts — ${esc(e.message)}</div>`; }
}
function renderCallCharts(d) {
  const days = d.per_day, max = Math.max(...days.map(x => x.calls), 1), W = 720, H = 170, pad = 22, bw = (W - pad) / days.length;
  const step = Math.ceil(days.length / 12);
  const bars = days.map((x, i) => {
    const h = Math.round((x.calls / max) * (H - 40)), xx = pad + i * bw + bw * 0.12, ww = Math.max(2, bw * 0.76), y = H - 22 - h;
    return `<rect x="${xx.toFixed(1)}" y="${y}" width="${ww.toFixed(1)}" height="${h}" rx="2" class="ch-bar"><title>${esc(shortDay(x.date))}: ${x.calls} calls by ${x.mrs} MR${x.mrs === 1 ? '' : 's'}</title></rect>`
      + (days.length <= 31 ? `<text x="${(xx + ww / 2).toFixed(1)}" y="${y - 3}" text-anchor="middle" class="ch-v">${x.calls}</text>` : '')
      + (i % step === 0 ? `<text x="${(xx + ww / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" class="ch-x">${esc(shortDay(x.date))}</text>` : '');
  }).join('');
  const total = days.reduce((n, x) => n + x.calls, 0);
  const mrMax = Math.max(...d.per_mr.map(m => m.calls), 1);
  const rows = d.per_mr.map((m, i) => `<tr>
      <td><div class="ch-name">${esc(m.mr_name || '')}</div><div class="ch-track"><i style="width:${Math.max(2, Math.round(m.calls / mrMax * 100))}%"></i></div></td>
      <td class="r">${m.calls}</td><td class="r">${m.days_worked}</td><td class="r">${(m.calls / m.days_worked).toFixed(1)}</td>
      <td class="r">${fmtMin(m.avg_first_call_min)}</td><td class="r">${fmtMin(m.avg_last_call_min)}</td><td class="r">${fmtSpan(m.avg_span_min)}</td>
      <td><button type="button" class="ua-btn" onclick="copyMrCallNote(${i})" title="Copies a short message to the clipboard">Copy for MR</button></td></tr>`).join('');
  return `<div class="ch-head"><b>Calls per day</b><span>${total} calls on ${days.length} day${days.length === 1 ? '' : 's'}, ${esc(shortDay(d.from))} to ${esc(shortDay(d.to))}. One call is one doctor or chemist met by one MR in a day.</span></div>
    <svg viewBox="0 0 ${W} ${H}" class="ch-svg" role="img" aria-label="Calls per day">${bars}</svg>
    <div class="ch-head" style="margin-top:14px"><b>Per MR</b><span>Average times are over the days that MR worked. Time in the field is first call to last call, on days with two or more calls.</span></div>
    <div style="overflow-x:auto"><table class="user-table ch-tbl"><thead><tr><th>MR</th><th class="r">Calls</th><th class="r">Days</th><th class="r">Calls a day</th><th class="r">First call</th><th class="r">Last call</th><th class="r">First to last</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
async function copyMrCallNote(i) {
  const d = callCharts.last, m = d && d.per_mr[i]; if (!m) return;
  const first = String(m.mr_name || '').split(' ')[0];
  const text = `Hi ${first}, your call summary for ${shortDay(d.from)} to ${shortDay(d.to)}: ${m.calls} calls over ${m.days_worked} working day${m.days_worked === 1 ? '' : 's'} (${(m.calls / m.days_worked).toFixed(1)} a day). `
    + `On average your first call is at ${fmtMin(m.avg_first_call_min)} and your last at ${fmtMin(m.avg_last_call_min)}. Thank you.`;
  notify((await copyText(text)) ? 'Copied to the clipboard.' : 'Could not copy. Please select and copy by hand.');
}
