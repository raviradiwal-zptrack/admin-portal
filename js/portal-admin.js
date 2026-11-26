// ===== Home: what needs attention today (alerts) and a summary you can paste into WhatsApp =====
let homeData = null, homeAlerts = null;
async function loadHomeAlerts() {
  const box = $id('home-alerts');
  try { homeAlerts = await api('/reminders/alerts'); renderHomeAlerts(homeAlerts); }
  catch (e) { homeAlerts = null; box.innerHTML = ''; }       // alerts are a bonus: the day's numbers never depend on them
}
function renderHomeAlerts(a) {
  const names = (l) => l.map(x => `<b>${esc(x.full_name)}</b>`).join(', ');
  const rows = [];
  if (a.not_started.length) rows.push(`<div class="ov-alert">⏰ Not started by ${esc(a.rules.start_by)}: ${names(a.not_started)}</div>`);
  if (a.not_ended.length) rows.push(`<div class="ov-alert info">🌙 Day not ended by ${esc(a.rules.end_by)}: ${names(a.not_ended)}</div>`);
  if (a.far_calls.count) rows.push(`<div class="ov-alert">📍 <b>${a.far_calls.count}</b> call${a.far_calls.count === 1 ? '' : 's'} today made far from the saved location —
      ${a.far_calls.items.slice(0, 4).map(x => `<a href="#" data-hist="${x.entity_type}:${x.entity_id}">${esc(x.entity_name)}</a> (${esc(x.mr_name)}, ${fmtDist(x.distance_m)})`).join('; ')}
      <a href="#" onclick="showFarCalls();return false" style="margin-left:6px">See all</a></div>`);
  if (a.low_sample.length) rows.push(`<div class="ov-alert info">📦 Low sample stock (${a.rules.low_sample} or fewer): ${a.low_sample.slice(0, 6).map(x => `<b>${esc(x.mr_name)}</b> – ${esc(x.product_name)} (${x.balance} left)`).join('; ')}</div>`);
  $id('home-alerts').innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin:0 0 8px"><div style="font-size:13px;color:var(--text-muted)">${rows.length ? 'Needs your attention' : '✅ No alerts right now'}</div>
      <button class="ua-btn" onclick="copyDaySummary()">Copy today's summary</button></div>${rows.join('')}`;
}
function showFarCalls() {
  showAdminView('reports'); showReportTab('calls'); quickReportRange('today'); $id('rf-location').value = 'far'; runReport(true);
}
function daySummaryText() {
  const o = homeData; if (!o) return '';
  const s = o.summary, label = new Date(o.date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const lines = [`Zivanta daily summary — ${label}`,
    `MRs started: ${s.mrs_started}/${s.mrs_total}   Calls: ${s.total_calls} (doctors ${s.doctor_calls}, chemists ${s.chemist_calls})`,
    `New doctors: ${s.new_doctors}   New chemists: ${s.new_chemists}   Sample calls: ${s.sample_calls} (${s.sample_units} units)   Gifts: ${s.gift_calls}`, ''];
  (o.mrs || []).filter(m => m.calls || m.status !== 'not_started').forEach(m => lines.push(`• ${m.full_name} — ${m.calls} calls (${m.doctor_calls} doctors, ${m.chemist_calls} chemists)${m.day_started_at ? `, ${hm(m.day_started_at)}–${m.day_ended_at ? hm(m.day_ended_at) : 'working'}` : ''}`));
  if ((o.not_started || []).length) lines.push('', `Not started: ${o.not_started.join(', ')}`);
  if (homeAlerts) {
    if (homeAlerts.far_calls.count) lines.push(`Calls far from the saved location: ${homeAlerts.far_calls.count}`);
    if (homeAlerts.low_sample.length) lines.push(`Low sample stock: ${homeAlerts.low_sample.slice(0, 5).map(x => `${x.mr_name} – ${x.product_name} (${x.balance})`).join('; ')}`);
  }
  return lines.join('\n');
}
async function copyDaySummary() {
  const text = daySummaryText();
  if (!text) return notify('The day is still loading.');
  try { await navigator.clipboard.writeText(text); notify("Copied to the clipboard."); }
  catch (e) { window.prompt('Copy this text (Ctrl+C):', text); }
}

// ===== A red banner when the database has not been upgraded for this version =====
async function loadSchemaBanner() {
  try {
    const h = await api('/health');
    const b = $id('schema-banner');
    if (h.schema && h.schema.ok === false) { b.style.display = ''; b.innerHTML = `⚠ <b>The database needs an upgrade</b> for this version (missing: ${esc(h.schema.missing.join(', '))}). ${esc(h.schema.upgrade || '')}.`; }
    else b.style.display = 'none';
  } catch (e) { /* the banner is only a helper */ }
}

// ===== Server-side sorting for the long paged lists =====
// On a list that loads 50-100 rows at a time, a column heading must NOT sort only the rows on screen. These headings set the list's own
// "Sort by" box, so the DATABASE sorts every matching row and the list restarts at page 1. (column number -> [first click, second click])
const SRV_SORT = {
  'rp-tbody':  { sel: 'rf-sort', cols: { 0: ['new', 'old'], 1: ['mr', 'mr_desc'], 2: ['name', 'name_desc'], 3: ['area', 'area_desc'], 5: ['category', 'category_desc'] } },
  'dr-tbody':  { sel: 'dr-sort', cols: { 0: ['name', 'name_desc'], 2: ['added_by'], 3: ['city'], 4: ['locality'], 5: ['visits'], 6: ['last'], 7: ['rx'], 8: ['rating'] } },
  'cm-tbody':  { sel: 'cm-sort', cols: { 0: ['new', 'old'], 1: ['doctor'], 2: ['area'], 3: ['amount_desc', 'amount'], 6: ['by'] } },
  'ss-ledger': { sel: 'ss-sort', cols: { 0: ['new', 'old'], 1: ['mr'], 2: ['product'], 3: ['quantity'], 5: ['doctor'] } },
  'au-tbody':  { sel: 'au-sort', cols: { 0: ['new', 'old'], 1: ['user'], 2: ['action'] } }
};
const srvCfg = (table) => (table.tBodies[0] && SRV_SORT[table.tBodies[0].id]) || null;
function srvIndicators(table, cfg) {
  const sel = $id(cfg.sel), cur = sel ? sel.value : '';
  Array.from(table.tHead.rows[0].cells).forEach((th, i) => {
    const keys = cfg.cols[i], ind = th.querySelector('.sort-ind');
    if (ind) ind.textContent = keys && keys[0] === cur ? '▲' : keys && keys[1] === cur ? '▼' : (keys && keys.length === 1 && keys[0] === cur ? '▼' : '');
  });
}
function srvHeaderClick(table, cfg, i) {
  const sel = $id(cfg.sel), keys = cfg.cols[i];
  if (!sel || !keys) return;
  const next = keys.length > 1 && sel.value === keys[0] ? keys[1] : keys[0];
  sel.value = next;
  sel.dispatchEvent(new Event('change'));      // the box's own handler reloads from page 1
  srvIndicators(table, cfg);
}

// ===== Sort and filter on every table =====
// Click a column heading to sort (again to reverse); the box above filters the rows. Works for numbers, rupee amounts and dates.
// On the long paged lists (Calls, Doctors & chemists, Commission, Sample ledger, Audit log) a heading sorts EVERY matching row on the server and restarts at page 1; the filter box above only searches the rows already loaded.
const TBL = { applying: false, timer: null };
function sortValue(text) {
  const t = String(text).trim(), n = t.replace(/[₹,\s%]/g, '');
  if (/^-?\d+(\.\d+)?$/.test(n)) return { n: parseFloat(n) };
  const d = Date.parse(t.replace(/(\d{1,2}) ([A-Za-z]{3}) (\d{4})/, '$1 $2 $3'));
  if (/\d{1,2} [A-Za-z]{3} \d{4}/.test(t) && !Number.isNaN(d)) return { n: d };
  return { s: t.toLowerCase() };
}
function compareCells(a, b) {
  const x = sortValue(a), y = sortValue(b);
  if (x.n !== undefined && y.n !== undefined) return x.n - y.n;
  if (x.n !== undefined) return -1;
  if (y.n !== undefined) return 1;
  return x.s.localeCompare(y.s, undefined, { numeric: true });
}
// Column filter: plain text = "contains"; for numbers/amounts you can type >5, <5, >=5, <=5 or =5. Several words must all appear. "!x" = does not contain x.
function cellMatches(text, f) {
  const t = String(text).trim().toLowerCase(), q = String(f).trim().toLowerCase();
  if (!q) return true;
  const m = q.match(/^(>=|<=|>|<|=)\s*(-?[\d.,]+)$/);
  if (m) {
    const v = sortValue(t); if (v.n === undefined) { const n = parseFloat(t.replace(/[^\d.\-]/g, '')); if (Number.isNaN(n)) return false; v.n = n; }
    const x = parseFloat(m[2].replace(/,/g, ''));
    return m[1] === '>' ? v.n > x : m[1] === '<' ? v.n < x : m[1] === '>=' ? v.n >= x : m[1] === '<=' ? v.n <= x : v.n === x;
  }
  return q.split(/\s+/).every(w => w[0] === '!' && w.length > 1 ? !t.includes(w.slice(1)) : t.includes(w));
}
const dataRows = (table) => Array.from((table.tBodies[0] || { rows: [] }).rows).filter(r => r.cells.length > 1);
function applyTableState(table) {
  const st = table._st || {}, body = table.tBodies[0];
  if (!body) return;
  if (st.col !== undefined) {
    const rows = dataRows(table).sort((a, b) => compareCells(a.cells[st.col] ? a.cells[st.col].textContent : '', b.cells[st.col] ? b.cells[st.col].textContent : '') * (st.dir === 'desc' ? -1 : 1));
    rows.forEach(r => body.appendChild(r));
  }
  const q = (st.q || '').toLowerCase(), cols = Object.entries(st.cols || {}).filter(([, v]) => v);
  dataRows(table).forEach(r => {
    let show = !q || r.textContent.toLowerCase().includes(q);
    for (const [i, v] of cols) { if (show && !cellMatches(r.cells[i] ? r.cells[i].textContent : '', v)) show = false; }
    r.style.display = show ? '' : 'none';
  });
  const shown = dataRows(table).filter(r => r.style.display !== 'none').length, all = dataRows(table).length;
  const cnt = table._fcount; if (cnt) cnt.textContent = (q || cols.length) && all ? `Showing ${shown} of ${all} loaded` : '';
  Array.from(table.tHead ? table.tHead.rows[0].cells : []).forEach((th, i) => { const ind = th.querySelector('.sort-ind'); if (ind) ind.textContent = st.col === i ? (st.dir === 'desc' ? '▼' : '▲') : ''; });
}
function enhanceTable(table) {
  if (table.dataset.enh || !table.tHead || !table.tBodies[0]) return;
  table.dataset.enh = '1'; table._st = {};
  const input = document.createElement('input');
  input.type = 'text'; input.className = 'tbl-filter'; input.placeholder = 'Filter this table…';
  input.oninput = () => { table._st.q = input.value; TBL.applying = true; applyTableState(table); TBL.applying = false; };
  const fcount = document.createElement('span'); fcount.className = 'tbl-fcount'; table._fcount = fcount;
  table.parentNode.insertBefore(input, table); table.parentNode.insertBefore(fcount, table);
  const cfg = srvCfg(table);
  // a filter box under every column heading
  const head = table.tHead.rows[0], frow = table.tHead.insertRow();
  frow.className = 'tbl-frow';
  Array.from(head.cells).forEach((th, i) => {
    const td = document.createElement('th');
    if (th.colSpan <= 1) {
      const fi = document.createElement('input');
      fi.type = 'text'; fi.className = 'col-filter'; fi.placeholder = 'Filter'; fi.title = 'Type to filter this column. Numbers: >5  <5  =5.  Words: !word hides rows containing it.';
      fi.oninput = () => { (table._st.cols = table._st.cols || {})[i] = fi.value; TBL.applying = true; applyTableState(table); TBL.applying = false; };
      fi.onclick = (e) => e.stopPropagation();
      if (!th.textContent.trim()) fi.disabled = true;
      td.appendChild(fi);
    }
    frow.appendChild(td);
  });
  Array.from(table.tHead.rows[0].cells).forEach((th, i) => {
    if (!th.textContent.trim()) return;
    if (cfg) {                                     // a paged list: only headings the server can sort are clickable
      if (!cfg.cols[i]) return;
      th.classList.add('sortable'); th.title = 'Click to sort the whole list';
      th.insertAdjacentHTML('beforeend', '<span class="sort-ind"></span>');
      th.onclick = () => srvHeaderClick(table, cfg, i);
      return;
    }
    th.classList.add('sortable'); th.title = 'Click to sort';
    th.insertAdjacentHTML('beforeend', '<span class="sort-ind"></span>');
    th.onclick = () => { table._st.dir = table._st.col === i && table._st.dir === 'asc' ? 'desc' : 'asc'; table._st.col = i; TBL.applying = true; applyTableState(table); TBL.applying = false; };
  });
}
function enhanceTables() {
  TBL.applying = true;
  document.querySelectorAll('table.user-table, table.rp-tbl, table.dm-t').forEach(t => { enhanceTable(t); const sc = srvCfg(t); if (sc) srvIndicators(t, sc); if (t._st && (t._st.col !== undefined || t._st.q || Object.values(t._st.cols || {}).some(Boolean))) applyTableState(t); });
  TBL.applying = false;
}
if (typeof MutationObserver !== 'undefined') {
  const tblObserver = new MutationObserver(() => { if (TBL.applying) return; clearTimeout(TBL.timer); TBL.timer = setTimeout(() => { enhanceTables(); if (tblObserver.takeRecords) tblObserver.takeRecords(); }, 120); });
  tblObserver.observe(document.body, { childList: true, subtree: true });
}

// ===== Sample stock: samples issued to each MR (with the date) and what they give to doctors =====
// The Admin issues samples to an MR here. Every time the MR logs samples for a doctor, that quantity comes off their stock.
const ss = { rows: [], total: 0, catalog: null };
const ssToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
async function initSampleStock() {
  try { await ensureOptions(); } catch (e) { /* the filters still work without the lists */ }
  const o = rp.options || {};
  const keep = { mr: $id('ss-mr').value, product: $id('ss-product').value };
  fillSelect('ss-mr', (o.mrs || []).filter(u => u.active !== false).map(u => [u.id, u.full_name]), 'All MRs');
  fillSelect('ss-product', (o.products || []).map(p => [p.id, p.name]), 'All products');
  $id('ss-mr').value = keep.mr || ''; $id('ss-product').value = keep.product || '';
  $id('ss-issue-btn').style.display = isAdminUser() ? '' : 'none';
  await loadSampleStock(true);
}
function ssFlash(text) { const el = $id('ss-msg'); el.textContent = text; setTimeout(() => { if (el.textContent === text) el.textContent = ''; }, 6000); }
async function loadSampleStock(reset) {
  const v = (id) => $id(id).value;
  if (reset) ss.rows = [];
  const qs = (extra) => new URLSearchParams(Object.entries({ user_id: v('ss-mr'), product_id: v('ss-product'), kind: v('ss-kind'), from: v('ss-from'), to: v('ss-to'), sort: v('ss-sort'), ...extra }).filter(([, x]) => x !== '' && x !== undefined));
  try {
    if (reset) {
      const sum = await api('/sample-stock/summary' + (v('ss-mr') ? `?user_id=${v('ss-mr')}` : ''));
      renderSampleSummary(sum.filter(r => !v('ss-product') || String(r.product_id) === v('ss-product')));
    }
    const res = await api('/sample-stock/ledger?' + qs({ limit: 50, offset: ss.rows.length }));
    ss.rows = ss.rows.concat(res.rows); ss.total = res.total;
    renderSampleLedger();
  } catch (e) {
    $id('ss-ledger').innerHTML = `<tr><td colspan="8" class="loading-row">Couldn't load — ${esc(e.message)}</td></tr>`;
  }
}
function renderSampleSummary(rows) {
  $id('ss-summary').innerHTML = rows.length ? rows.map(r => `<tr>
      <td><b>${esc(r.mr_name)}</b></td><td class="wrap">${esc(r.product_name)}</td><td>${r.issued}</td><td>${r.returned || 0}</td><td>${r.given}</td>
      <td><b style="color:${r.balance < 0 ? '#C0392B' : r.balance === 0 ? '#8A5A00' : 'inherit'}">${r.balance}</b>${r.balance < 0 ? ' <span class="rp-tag often">given more than issued</span>' : ''}</td>
      <td>${r.last_issue_on ? dmy(r.last_issue_on) : '—'}</td></tr>`).join('')
    : `<tr><td colspan="7" class="loading-row">No samples issued yet — use “+ Issue samples to an MR”.</td></tr>`;
}
function ssRowHtml(r) {
  const admin = isAdminUser();
  const what = r.kind === 'issue' ? 'Issued to MR' : r.kind === 'return' ? 'Returned by MR' : `Given to ${r.entity_type === 'chemist' ? 'chemist' : 'doctor'}`;
  const sign = r.kind === 'issue' ? '+' : '−', color = r.kind === 'issue' ? '#2E7D3A' : '#B03A2E';
  const who = r.kind === 'given' ? `<a href="#" data-hist="${r.entity_type}:${r.entity_id}">${esc(r.entity_name || 'Record')}</a>` : '—';
  const extra = r.kind === 'given' ? (r.counted ? '' : '<span class="rp-tag">before stock tracking</span>') : [r.note ? esc(r.note) : '', r.by_name ? `by ${esc(r.by_name)}` : ''].filter(Boolean).join(' · ');
  return `<tr><td>${dmy(r.entry_date)}${r.kind === 'given' ? `<br><span style="font-size:12px;color:var(--text-muted)">${hm(r.at)}</span>` : ''}</td>
    <td>${esc(r.mr_name)}</td><td class="wrap">${esc(r.product_name)}</td>
    <td><b style="color:${color}">${sign}${r.quantity}</b></td><td>${what}</td><td class="wrap">${who}</td><td class="wrap">${extra || '—'}</td>
    <td>${admin && r.kind !== 'given' ? `<button class="ua-btn danger" onclick="ssDelete(${r.ref_id})">Delete</button>` : ''}</td></tr>`;
}
function renderSampleLedger() {
  $id('ss-ledger').innerHTML = ss.rows.length ? ss.rows.map(ssRowHtml).join('') : `<tr><td colspan="8" class="loading-row">Nothing matches these filters.</td></tr>`;
  $id('ss-count').textContent = ss.total ? `· ${ss.rows.length} of ${ss.total}` : '';
  const more = $id('ss-more'); more.style.display = ss.rows.length < ss.total ? 'block' : 'none'; more.textContent = `Load more (${ss.total - ss.rows.length} left)`;
}
async function ssDelete(id) {
  if (!isAdminUser() || !confirm('Delete this entry? The MR\'s balance changes accordingly.')) return;
  try { await api(`/sample-stock/issues/${id}`, { method: 'DELETE' }); ssFlash('Entry deleted'); await loadSampleStock(true); } catch (e) { notify(e.message); }
}
async function ssToggleIssue() {
  if (!isAdminUser()) return;
  const box = $id('ss-issue-form');
  if (box.innerHTML) { box.innerHTML = ''; return; }
  try {
    if (!ss.catalog) ss.catalog = await api('/products?active=true');
    const users = ((rp.options || {}).mrs || []).filter(u => u.active !== false);
    box.innerHTML = `<div class="panel" style="background:var(--bg,#faf8fd);margin-bottom:12px">
      <b>Issue samples to an MR</b>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-top:8px">
        <div class="field"><label>MR</label><select id="ssi-mr"><option value="">Choose the MR</option>${users.map(u => `<option value="${u.id}"${String($id('ss-mr').value) === String(u.id) ? ' selected' : ''}>${esc(u.full_name)}</option>`).join('')}</select></div>
        <div class="field"><label>Date given</label><input type="date" id="ssi-date" value="${ssToday()}" max="${ssToday()}"></div>
        <div class="field"><label>This is</label><select id="ssi-kind"><option value="issue">Samples given to the MR</option><option value="return">Samples handed back by the MR</option></select></div>
      </div>
      <div style="max-height:260px;overflow-y:auto;border:1px solid var(--border);border-radius:8px;margin-top:8px">
        ${ss.catalog.filter(p => p.sample_available !== false).map(p => `<label style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-bottom:1px solid var(--border);font-size:13.5px">
          <input type="checkbox" class="ssi-check" value="${p.id}" onchange="ssTick(this)" style="width:18px;height:18px">
          <span style="flex:1">${esc(p.name)}<small style="display:block;color:var(--text-muted)">${esc(p.range || '')}</small></span>
          <input type="number" class="ssi-qty" data-product="${p.id}" min="1" disabled placeholder="quantity" style="width:110px;padding:6px 8px;border:1px solid var(--border);border-radius:8px"></label>`).join('')}
      </div>
      <div class="field" style="margin-top:8px"><label>Note (optional)</label><input type="text" id="ssi-note" maxlength="500" placeholder="e.g. October stock, handed over at the office"></div>
      <div class="modal-error" id="ssi-error"></div>
      <div style="text-align:right"><button class="load-btn" id="ssi-save" style="width:auto;padding:9px 16px" onclick="ssSave()">Save</button></div></div>`;
  } catch (e) { notify("Couldn't load products — " + e.message); }
}
function ssTick(cb) { const q = document.querySelector(`.ssi-qty[data-product="${cb.value}"]`); if (q) { q.disabled = !cb.checked; if (!cb.checked) q.value = ''; } }
async function ssSave() {
  const err = $id('ssi-error'), btn = $id('ssi-save'), fail = (m) => { err.textContent = m; err.style.display = 'block'; };
  err.style.display = 'none';
  if (!$id('ssi-mr').value) return fail('Choose the MR.');
  const date = $id('ssi-date').value;
  if (!date) return fail('Choose the date the samples were given.');
  if (date > ssToday()) return fail('The date cannot be in the future.');
  const items = [];
  for (const cb of document.querySelectorAll('.ssi-check:checked')) {
    const q = document.querySelector(`.ssi-qty[data-product="${cb.value}"]`), val = q ? String(q.value).trim() : '';
    if (!/^[1-9]\d*$/.test(val)) return fail('Enter a quantity (a whole number above 0) for every ticked product.');
    items.push({ product_id: Number(cb.value), quantity: Number(val) });
  }
  if (!items.length) return fail('Tick at least one product.');
  btn.disabled = true; btn.textContent = 'Saving…';
  try {
    const sel = $id('ssi-mr'), mrName = sel.options ? ((sel.options[sel.selectedIndex] || {}).text || '') : '', kind = $id('ssi-kind').value;
    await api('/sample-stock/issue', { method: 'POST', body: JSON.stringify({ user_id: Number(sel.value), issued_on: date, kind, items, note: $id('ssi-note').value.trim() || null }) });
    $id('ss-issue-form').innerHTML = '';
    ssFlash(`Saved: ${items.length} product${items.length === 1 ? '' : 's'} ${kind === 'return' ? 'taken back from' : 'issued to'} ${mrName || 'the MR'}, dated ${dmy(date)}`);
    await loadSampleStock(true);
  } catch (e) { fail(e.message); btn.disabled = false; btn.textContent = 'Save'; }
}

// ===== Data health: is the single source of truth clean? =====
const hl = { data: null, loc: null, dup: null, open: {} };
// copy text without a browser pop-up (works on http/https; falls back to a hidden text box)
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* try the older way */ }
  try {
    const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select();
    const ok = document.execCommand('copy'); document.body.removeChild(t); return ok;
  } catch (e) { return false; }
}
async function initHealth() {
  const sel = $id('hl-owner');
  if (sel.options.length <= 1) {
    try { const o = rp.options || (rp.options = await api('/reports/filters')); fillSelect('hl-owner', (o.mrs || []).map(m => [m.id, m.full_name]), 'All MRs'); } catch (e) { /* the filter stays on "All MRs" */ }
  }
  loadHealth(); loadHealthLocalities(); loadHealthDuplicates();
}
const hlOwner = () => $id('hl-owner').value;
const hlOwnerName = () => { const s = $id('hl-owner'); return s.value ? s.options[s.selectedIndex].text : ''; };
async function loadHealth() {
  hl.open = {};
  try { const d = await api('/data-health' + (hlOwner() ? `?owner_id=${hlOwner()}` : '')); if (!d || !Array.isArray(d.checks)) throw new Error('unexpected answer'); hl.data = d; renderHealth(); }
  catch (e) { $id('hl-cards').innerHTML = `<div class="empty-state">Couldn't run the checks — ${esc(e.message)}</div>`; }
}
function renderHealth() {
  const d = hl.data, clean = d.checks.filter(c => c.count === 0).length;
  $id('hl-when').textContent = 'Checked ' + stamp(d.generated_at);
  $id('hl-headline').innerHTML = `${hlOwnerName() ? esc(hlOwnerName()) + ': ' : ''}${clean} of ${d.checks.length} checks are clean${clean === d.checks.length ? ' ✅' : ''}`;
  const cls = (c) => (c.count === 0 ? 'hl-ok' : c.severity === 'high' ? 'hl-bad' : c.severity === 'medium' ? 'hl-warn' : 'hl-low');
  $id('hl-cards').innerHTML = d.checks.map(c => `<div class="hl-card"><div class="hl-count ${cls(c)}">${c.count === 0 ? '✓' : c.count}</div>
      <div style="min-width:0;flex:1"><b>${esc(c.label)}</b><div class="hl-hint">${c.count === 0 ? 'Nothing to fix.' : esc(c.hint)}</div>
      ${c.count && c.samples && c.samples.length ? `<div id="hl-body-${c.key}">${hlSampleHtml(c)}</div>
        <div class="hl-act">${c.count > c.samples.length ? `<button type="button" id="hl-toggle-${c.key}" onclick="hlToggle('${c.key}')">Show all ${c.count} ▾</button>` : ''}<button type="button" onclick="copyHealthCheck('${c.key}')">📋 Copy list</button></div>` : ''}
      ${c.key === 'duplicates' && c.count ? '<div class="hl-hint">See the list below.</div>' : ''}</div></div>`).join('');
}
function hlSampleHtml(c) {
  return `<ul>${c.samples.map(s => `<li>${recLink(c.entity_type, s.id, s.name)}${s.locality ? `<span>${esc(s.locality)}</span>` : ''}${!hlOwner() && s.owner_name ? `<span>· 👤 ${esc(s.owner_name)}</span>` : ''}</li>`).join('')}</ul>`;
}
function hlFullHtml(c, st) {
  return `<div class="hl-full">${st.rows.map(s => `<div class="hl-row"><span>${recLink(c.entity_type, s.id, s.name)}${s.locality ? ` <span style="color:var(--text-muted)">· ${esc(s.locality)}</span>` : ''}</span><span style="color:var(--text-muted)">${s.owner_name ? '👤 ' + esc(s.owner_name) : ''}</span></div>`).join('')}</div>
    <div class="hl-hint">Showing ${st.rows.length} of ${st.count}</div>${st.rows.length < st.count ? `<button type="button" class="ua-btn" style="margin-top:4px" onclick="hlMore('${c.key}')">Load more</button>` : ''}`;
}
// "Show all": the full list for one check, in a scrolling box (the old "and N more" line could not be opened)
async function hlToggle(key) {
  const c = hl.data.checks.find(x => x.key === key), body = $id('hl-body-' + key), btn = $id('hl-toggle-' + key);
  if (hl.open[key] && hl.open[key].shown) { hl.open[key].shown = false; body.innerHTML = hlSampleHtml(c); btn.textContent = `Show all ${c.count} ▾`; return; }
  btn.textContent = 'Loading…';
  try {
    if (!hl.open[key]) { const r = await api(`/data-health/items?key=${encodeURIComponent(key)}&limit=200${hlOwner() ? `&owner_id=${hlOwner()}` : ''}`); hl.open[key] = { rows: r.rows, count: r.count }; }
    hl.open[key].shown = true; body.innerHTML = hlFullHtml(c, hl.open[key]); btn.textContent = 'Show fewer ▴';
  } catch (e) { btn.textContent = `Show all ${c.count} ▾`; notify("Couldn't load the list — " + e.message); }
}
async function hlMore(key) {
  const c = hl.data.checks.find(x => x.key === key), st = hl.open[key];
  try {
    const r = await api(`/data-health/items?key=${encodeURIComponent(key)}&limit=200&offset=${st.rows.length}${hlOwner() ? `&owner_id=${hlOwner()}` : ''}`);
    st.rows = st.rows.concat(r.rows); st.count = r.count; $id('hl-body-' + key).innerHTML = hlFullHtml(c, st);
  } catch (e) { notify("Couldn't load more — " + e.message); }
}
// The to-do text for WhatsApp: one block per MR, each check as a numbered list
function healthText(checks) {
  const by = new Map();                                   // owner -> label -> [records]
  checks.forEach(c => c.rows.forEach(r => {
    const o = r.owner_name || 'No owner'; if (!by.has(o)) by.set(o, new Map());
    const m = by.get(o); if (!m.has(c.label)) m.set(c.label, []); m.get(c.label).push(r);
  }));
  const lines = [`*Zivanta – records to fix* (${dmy(new Date().toISOString())})`];
  [...by.entries()].sort((a, b) => a[0].localeCompare(b[0])).forEach(([owner, labels]) => {
    lines.push('', `*${owner}*`);
    let n = 0;
    labels.forEach((rows, label) => {
      lines.push(`${++n}. ${label} (${rows.length})`);
      rows.forEach(r => lines.push(`   • ${r.name}${r.locality ? ' – ' + r.locality : ''}`));
    });
  });
  lines.push('', 'Please fix these in the MR app (open the record → Edit) today. Thank you.');
  return lines.join('\n');
}
async function copyHealthCheck(key) {
  try {
    const r = await api(`/data-health/items?key=${encodeURIComponent(key)}&limit=300${hlOwner() ? `&owner_id=${hlOwner()}` : ''}`);
    const ok = await copyText(healthText([{ label: r.label, rows: r.rows }]));
    notify(ok ? `Copied ${r.rows.length} record${r.rows.length === 1 ? '' : 's'} to the clipboard.` : 'Could not copy automatically — try a different browser.');
  } catch (e) { notify("Couldn't copy — " + e.message); }
}
async function copyHealthTodo() {
  const btn = $id('hl-copy-all'); btn.disabled = true; const old = btn.textContent; btn.textContent = 'Preparing…';
  try {
    const q = [hlOwner() ? `owner_id=${hlOwner()}` : '', $id('hl-calls').checked ? 'include_calls=1' : ''].filter(Boolean).join('&');
    const r = await api('/data-health/todo' + (q ? '?' + q : ''));
    if (!r.checks.length) return notify('Nothing to fix for this selection. ✅');
    const ok = await copyText(healthText(r.checks));
    notify(ok ? 'Copied to the clipboard (one block per MR).' : 'Could not copy automatically — try a different browser.');
  } catch (e) { notify("Couldn't prepare the list — " + e.message); }
  finally { btn.disabled = false; btn.textContent = old; }
}
async function loadHealthLocalities() {
  const box = $id('hl-loc');
  try { hl.loc = await api('/data-health/localities'); } catch (e) { box.innerHTML = `<div class="empty-state">${esc(e.message)}</div>`; return; }
  const r = { list_size: 0, list: [], items: [], ...(hl.loc || {}) }, admin = isAdminUser();
  if (!r.list_size) { box.innerHTML = '<div class="hist-hint">The locality list is empty. Add localities in <b>Working clusters</b> first.</div>'; return; }
  if (!r.items.length) { box.innerHTML = '<div style="color:#2E7D3A;font-weight:700">✓ Every locality in use is on the list.</div>'; return; }
  box.innerHTML = `<div style="overflow-x:auto"><table class="user-table"><thead><tr><th>Entered as</th><th>Doctors</th><th>Chemists</th><th>Correct to</th>${admin ? '<th></th>' : ''}</tr></thead><tbody>
    ${r.items.map((x, i) => `<tr><td><b>${esc(x.locality)}</b>${x.suggestion ? `<div class="hl-hint">${esc(x.suggestion.how)}</div>` : '<div class="hl-hint">No close match: choose</div>'}</td><td>${x.doctors}</td><td>${x.chemists}</td>
      <td><select id="hl-sel-${i}"><option value="">Choose…</option>${r.list.map(n => `<option value="${esc(n)}"${x.suggestion && x.suggestion.to === n ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></td>
      ${admin ? `<td><button class="ua-btn" onclick="fixLocality(${i})">Apply</button></td>` : ''}</tr>`).join('')}</tbody></table></div>`;
}
async function fixLocality(i) {
  if (!isAdminUser()) return;
  const x = hl.loc && hl.loc.items[i], to = $id('hl-sel-' + i).value;
  if (!x) return;
  if (!to) return notify('Choose the correct locality first.');
  if (!confirm(`Change ${x.doctors} doctor${x.doctors === 1 ? '' : 's'} and ${x.chemists} chemist${x.chemists === 1 ? '' : 's'} from "${x.locality}" to "${to}"?`)) return;
  try {
    const r = await api('/data-health/localities/fix', { method: 'POST', body: JSON.stringify({ from: x.locality, to }) });
    notify(`Done: ${r.doctors} doctor${r.doctors === 1 ? '' : 's'} and ${r.chemists} chemist${r.chemists === 1 ? '' : 's'} now use "${r.to}".`);
    initHealth();
  } catch (e) { notify(e.message); }
}
async function loadHealthDuplicates() {
  const box = $id('hl-dup');
  try { hl.dup = await api('/data-health/duplicates'); } catch (e) { box.innerHTML = `<div class="empty-state">${esc(e.message)}</div>`; return; }
  const groups = [...((hl.dup && hl.dup.doctors) || []), ...((hl.dup && hl.dup.chemists) || [])];
  if (!groups.length) { box.innerHTML = '<div style="color:#2E7D3A;font-weight:700">✓ No duplicates found.</div>'; return; }
  box.innerHTML = groups.map(g => `<div style="padding:8px 0;border-bottom:1px solid var(--border)"><b>${esc(g.name)}</b> <span class="rp-tag">${g.entity_type === 'doctor' ? 'Doctor' : 'Chemist'}</span> <span style="color:var(--text-muted)">${esc(g.locality || '')}</span>
      <div style="font-size:13px;margin-top:4px">${g.records.map(r => `${recLink(g.entity_type, r.id, '#' + r.id)} — ${r.calls} entr${r.calls === 1 ? 'y' : 'ies'}, added ${r.created_at ? stamp(r.created_at) : '—'}`).join('<br>')}</div></div>`).join('');
}

// ===== Settings (Admin): call-location distance, how often calls are due, alert times =====
async function loadSettingsPanel() {
  const panel = $id('settings-panel');
  panel.style.display = isAdminUser() ? '' : 'none';
  if (!isAdminUser()) return;
  try {
    const s = await api('/settings');
    $id('st-loc-on').value = String(s.call_location.enabled); $id('st-loc-max').value = s.call_location.max_m;
    $id('st-f-core').value = s.visit_frequency.doctor_core; $id('st-f-non').value = s.visit_frequency.doctor_non_core; $id('st-f-chem').value = s.visit_frequency.chemist;
    $id('st-a-start').value = s.alerts.start_by; $id('st-a-end').value = s.alerts.end_by; $id('st-a-low').value = s.alerts.low_sample;
    $id('st-r-on').value = String(s.reminders.enabled); $id('st-r-morning').value = s.reminders.morning; $id('st-r-evening').value = s.reminders.evening;
    stQR = (s.quick_responses.items || []).map(x => ({ text: x.text, on: x.on !== false })); $id('qr-enabled').value = String(s.quick_responses.enabled); $id('qr-first').value = s.quick_responses.show_first; qrRender();
  } catch (e) { $id('st-msg').textContent = "Couldn't load the settings — " + e.message; }
}
async function saveSettingsPanel() {
  const n = (id) => Number($id(id).value);
  const body = { call_location: { enabled: $id('st-loc-on').value === 'true', max_m: n('st-loc-max') },
    visit_frequency: { doctor_core: n('st-f-core'), doctor_non_core: n('st-f-non'), chemist: n('st-f-chem') },
    alerts: { start_by: $id('st-a-start').value, end_by: $id('st-a-end').value, low_sample: n('st-a-low') },
    reminders: { enabled: $id('st-r-on').value === 'true', morning: $id('st-r-morning').value, evening: $id('st-r-evening').value },
    quick_responses: { enabled: $id('qr-enabled').value === 'true', show_first: n('qr-first'), items: stQR } };
  try { await api('/settings', { method: 'PUT', body: JSON.stringify(body) }); $id('st-msg').textContent = 'Settings saved.'; }
  catch (e) { $id('st-msg').textContent = e.message; }
  setTimeout(() => { $id('st-msg').textContent = ''; }, 5000);
}

// ===== Targets and scorecard =====
const tg = { month: '', board: null, plan: [] };
function initTargets() {
  if (!tg.month) tg.month = todayStr(0).slice(0, 7);
  $id('tg-month').value = tg.month;
  $id('tg-actions').style.display = isAdminUser() ? 'flex' : 'none';
  loadTargets();
}
function tgFlash(t) { $id('tg-msg').textContent = t; setTimeout(() => { if ($id('tg-msg').textContent === t) $id('tg-msg').textContent = ''; }, 5000); }
async function loadTargets() {
  tg.month = $id('tg-month').value || tg.month;
  const [y, m] = tg.month.split('-').map(Number), last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const from = `${tg.month}-01`, to = `${tg.month}-${String(last).padStart(2, '0')}`;
  try {
    const [board, plan] = await Promise.all([api(`/targets/scorecard?month=${tg.month}`), api(`/plan/report?from=${from}&to=${to}`)]);
    tg.board = board; tg.plan = plan.rows; renderTargets();
  } catch (e) { $id('tg-board').innerHTML = `<div class="empty-state">${esc(e.message)}</div>`; }
}
function renderTargets() {
  const b = tg.board, rows = b.rows.slice().sort((x, y) => (x.rank || 999) - (y.rank || 999) || String(x.full_name).localeCompare(String(y.full_name)));
  const cell = (r, k) => {
    const t = r.targets[k], a = r.actual[k] || 0, all = k === 'rx_conversions' ? `<div style="font-size:11px;color:var(--text-muted)">All-time: <b>${r.actual.rx_conv_total || 0}</b></div>` : '';
    if (!(t > 0)) return `<span style="color:var(--text-muted)">${a}</span>${all}`;
    const p = r.pct[k], good = p >= b.pace_pct;
    return `<div><b>${a}</b> / ${t} <span class="rp-tag ${good ? 'presc' : 'often'}">${p}%</span></div><div style="height:5px;background:#eee;border-radius:3px;margin-top:3px;width:120px"><div style="height:5px;border-radius:3px;width:${Math.min(100, p)}%;background:${good ? '#2E7D3A' : '#C0392B'}"></div></div>${all}`;
  };
  $id('tg-board').innerHTML = `<table class="user-table"><thead><tr><th>Rank</th><th>MR</th>${b.metrics.map(m => `<th>${esc(m.label)}</th>`).join('')}<th>Overall</th><th>Pace</th></tr></thead><tbody>${rows.length ? rows.map(r => `<tr>
      <td>${r.rank ? '#' + r.rank : '—'}</td><td><b>${esc(r.full_name)}</b></td>${b.metrics.map(m => `<td>${cell(r, m.key)}</td>`).join('')}
      <td><b>${r.overall_pct === null ? '—' : r.overall_pct + '%'}</b></td>
      <td>${r.on_track === null ? '<span style="color:var(--text-muted)">no targets</span>' : r.on_track ? '<span class="rp-tag presc">On track</span>' : '<span class="rp-tag often">Behind</span>'}</td></tr>`).join('') : `<tr><td colspan="${b.metrics.length + 4}" class="loading-row">No MRs yet.</td></tr>`}</tbody></table>`;
  $id('tg-note').textContent = `By now ${b.pace_pct}% of this month's working days (Sundays excluded) have passed, so an MR at or above ${b.pace_pct}% is on track. One call = one MR calling one doctor / chemist on one day; gifts and stock counts are not calls. Beating a target counts as at most 150% in the overall average.`;
  $id('tg-plan').innerHTML = tg.plan.length ? tg.plan.map(r => `<tr><td>${dmy(r.day + 'T12:00:00')}</td><td>${esc(r.mr_name)}</td><td>${r.planned}</td><td>${r.done}</td><td>${r.calls}</td><td>${r.unplanned}</td></tr>`).join('') : `<tr><td colspan="6" class="loading-row">Nobody planned any calls this month yet.</td></tr>`;
}
function toggleTargetEditor() {
  if (!isAdminUser()) return;
  const box = $id('tg-editor');
  if (box.innerHTML) { box.innerHTML = ''; return; }
  const b = tg.board;
  box.innerHTML = `<div style="margin-top:12px;overflow-x:auto"><table class="user-table"><thead><tr><th>MR</th>${b.metrics.map(m => `<th>${esc(m.label)}</th>`).join('')}</tr></thead><tbody>
    ${b.rows.map(r => `<tr><td><b>${esc(r.full_name)}</b></td>${b.metrics.map(m => `<td><input type="number" min="0" class="tg-in" data-u="${r.user_id}" data-m="${m.key}" data-old="${r.targets[m.key] ?? ''}" value="${r.targets[m.key] ?? ''}" style="width:90px;padding:6px 8px;border:1px solid var(--border);border-radius:8px"></td>`).join('')}</tr>`).join('')}
    </tbody></table><p style="font-size:12px;color:var(--text-muted)">Leave a box empty for "no target". The overall score uses only the measures that have a target.</p>
    <div style="text-align:right"><button class="load-btn" style="width:auto;padding:9px 16px" id="tg-save" onclick="saveTargets()">Save targets</button></div></div>`;
}
async function saveTargets() {
  const changes = [];
  document.querySelectorAll('.tg-in').forEach(i => { if (String(i.value) !== String(i.dataset.old)) changes.push({ user_id: Number(i.dataset.u), metric: i.dataset.m, target: i.value === '' ? '' : Number(i.value) }); });
  if (!changes.length) return tgFlash('Nothing changed.');
  try { await api('/targets', { method: 'PUT', body: JSON.stringify({ month: tg.month, targets: changes }) }); $id('tg-editor').innerHTML = ''; tgFlash(`Saved ${changes.length} target${changes.length === 1 ? '' : 's'}.`); loadTargets(); }
  catch (e) { notify(e.message); }
}
async function copyTargets() {
  if (!isAdminUser()) return;
  const [y, m] = tg.month.split('-').map(Number), prev = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  if (!confirm(`Copy the targets of ${prev} into ${tg.month}? Targets already set for ${tg.month} are kept.`)) return;
  try { const r = await api('/targets/copy', { method: 'POST', body: JSON.stringify({ from: prev, to: tg.month }) }); tgFlash(`Copied ${r.copied} target${r.copied === 1 ? '' : 's'}.`); loadTargets(); }
  catch (e) { notify(e.message); }
}

// ===== Audit log (Admin) =====
const au = { rows: [], total: 0, users: false };
const AUDIT_WORDS = { 'doctor.edit': 'Doctor edited', 'doctor.delete': 'Doctor deleted', 'doctor.flag': 'Doctor flagged', 'doctor.unflag': 'Flag removed', 'doctor.products': 'Doctor products changed', 'chemist.edit': 'Chemist edited', 'chemist.delete': 'Chemist deleted', 'chemist.flag': 'Chemist flagged', 'chemist.unflag': 'Flag removed',
  'comment.delete': 'Comment deleted', 'commission.add': 'Commission logged', 'commission.edit': 'Commission edited', 'commission.delete': 'Commission deleted', 'chemist_payment.edit': 'Payment edited', 'chemist_payment.delete': 'Payment deleted',
  'user.create': 'User created', 'user.edit': 'User changed', 'user.password': 'Password reset', 'sample_stock.issue': 'Samples recorded', 'sample_stock.delete': 'Sample entry deleted', 'stock.delivery': 'Stock delivered',
  'cluster.create': 'Cluster added', 'cluster.edit': 'Cluster changed', 'cluster.delete': 'Cluster deleted', 'product.create': 'Product added', 'product.edit': 'Product changed', 'product.delete': 'Product deleted',
  'calendar.mark': 'Calendar marked', 'calendar.clear': 'Calendar cleared', 'calendar.delete': 'Calendar day removed', 'settings.change': 'Settings changed', 'targets.set': 'Targets set', 'targets.copy': 'Targets copied' };
function initAudit() { if (!isAdminUser()) return; loadAudit(true); }
async function loadAudit(reset) {
  if (reset) au.rows = [];
  const v = (id) => $id(id).value;
  const qs = new URLSearchParams(Object.entries({ user_id: v('au-user'), action: v('au-action'), from: v('au-from'), to: v('au-to'), q: v('au-q').trim(), sort: v('au-sort'), limit: 50, offset: au.rows.length }).filter(([, x]) => x !== ''));
  try {
    const res = await api('/audit?' + qs);
    au.rows = au.rows.concat(res.rows); au.total = res.total;
    if (!au.users) { au.users = true; const sel = $id('au-user'); sel.innerHTML = '<option value="">Everyone</option>' + res.users.map(u => `<option value="${u.user_id}">${esc(u.user_name || ('User ' + u.user_id))}</option>`).join(''); }
    renderAudit();
  } catch (e) { $id('au-tbody').innerHTML = `<tr><td colspan="4" class="loading-row">Couldn't load — ${esc(e.message)}</td></tr>`; }
}
function renderAudit() {
  $id('au-tbody').innerHTML = au.rows.length ? au.rows.map((r, i) => {
    const sent = (r.details && r.details.sent) || {}, lines = Object.entries(sent).map(([k, val]) => `${k}: ${val}`).join('\n');
    return `<tr><td style="white-space:nowrap">${dmy(r.at)}<br><span style="font-size:12px;color:var(--text-muted)">${hm(r.at)}</span></td>
      <td>${esc(r.user_name || '—')} ${r.role ? `<span class="rp-tag">${esc(ROLE_LABEL[r.role] || r.role)}</span>` : ''}</td>
      <td class="wrap"><span class="rp-tag">${esc(AUDIT_WORDS[r.action] || r.action)}</span> ${esc(r.summary)}</td>
      <td>${lines ? `<a href="#" onclick="document.getElementById('au-d-${i}').style.display = document.getElementById('au-d-${i}').style.display === 'none' ? '' : 'none'; return false">Details</a>` : ''}</td></tr>
      ${lines ? `<tr id="au-d-${i}" style="display:none"><td colspan="4"><pre style="margin:0;white-space:pre-wrap;font-size:12px;color:var(--text-muted)">${esc(lines)}</pre></td></tr>` : ''}`;
  }).join('') : `<tr><td colspan="4" class="loading-row">Nothing logged for these filters.</td></tr>`;
  $id('au-count').textContent = au.total ? `Showing ${au.rows.length} of ${au.total}` : '';
  $id('au-more').style.display = au.rows.length < au.total ? '' : 'none';
}

// ===== Home (Admin): the message for the MRs' Wall =====
let wallMsg = { today: '' };
async function loadWallMessage() {
  const box = $id('wall-msg');
  if (!isAdminUser()) { box.style.display = 'none'; return; }
  try {
    const rows = await api('/wall/messages');
    const todayRow = rows.find(r => r.date === todayStr(0));
    box.style.display = '';
    $id('wall-msg-text').value = todayRow ? todayRow.message : '';
    $id('wall-msg-state').textContent = todayRow ? "Today's message is published" : (rows[0] ? `Latest: ${dmy(rows[0].date + 'T12:00:00')} (MRs see it until you publish a new one)` : 'Nothing published yet');
    $id('wall-msg-recent').innerHTML = rows.slice(0, 3).map(r => `<div><b>${dmy(r.date + 'T12:00:00')}</b> — ${esc(r.message)}</div>`).join('');
    wallMsgCount();
  } catch (e) { box.style.display = 'none'; }     // not upgraded yet / no access: the Home page is unaffected
}
function wallMsgCount() { $id('wall-msg-count').textContent = `${$id('wall-msg-text').value.length} / 300`; }
async function publishWallMessage() {
  const text = $id('wall-msg-text').value.trim();
  if (!text) return notify('Write a message first, or use "Take it down".');
  try { await api('/wall/message', { method: 'PUT', body: JSON.stringify({ message: text }) }); await loadWallMessage(); $id('wall-msg-state').textContent = "Published — the MRs see it on their Wall now"; }
  catch (e) { notify(e.message); }
}
async function takeDownWallMessage() {
  try { await api('/wall/message', { method: 'PUT', body: JSON.stringify({ message: '' }) }); await loadWallMessage(); }
  catch (e) { notify(e.message); }
}

// ===== Home (Admin): paste tasks, give them to an MR — one line becomes one to-do on that MR's Wall =====
const wtLines = () => $id('wt-text').value.split(/\r?\n/).map(l => l.replace(/^\s*(?:[-*•–—]+|\d{1,3}[.)])\s+/, '').replace(/\s+/g, ' ').trim()).filter((l, i, a) => l && a.findIndex(x => x.toLowerCase() === l.toLowerCase()) === i);
function wtCount() { const n = wtLines().length; $id('wt-count').textContent = `${n} task${n === 1 ? '' : 's'}${n > 50 ? ' — at most 50 at a time' : ''}`; }
async function loadWallTasks() {
  const box = $id('wall-tasks');
  if (!isAdminUser()) { box.style.display = 'none'; return; }
  try {
    const [mrs, recent] = await Promise.all([api('/admin/mrs'), api('/wall/tasks/recent')]);
    box.style.display = '';
    const sel = $id('wt-mr'), keep = sel.value;
    sel.innerHTML = '<option value="">Give to…</option>' + mrs.map(u => `<option value="${u.id}">${esc(u.full_name)}${u.role === 'admin' ? ' (Admin)' : ''}</option>`).join('');
    if (keep) sel.value = keep;
    const wtAge = (d) => { const n = Math.floor((Date.now() - new Date(d).getTime()) / 86400000); return n >= 1 ? ` <b style="color:${n >= 7 ? '#C0392B' : '#B26A00'}">· pending ${n} day${n === 1 ? '' : 's'}</b>` : ''; };
    const openN = recent.filter(t => t.status !== 'done').length;
    $id('wt-recent').innerHTML = recent.length ? `<b>Open tasks (${openN}) stay on the MR's phone until the MR marks them done</b>` + recent.slice(0, 25).map(t => `<div>${t.status === 'done' ? '✅' : '⬜'} ${esc(t.title)} — ${esc(t.mr_name)} · ${t.status === 'done' ? 'done ' + stamp(t.completed_at) : 'given ' + stamp(t.created_at) + wtAge(t.created_at)} <button class="ua-btn" onclick="deleteWallTask(${t.id})">Delete</button></div>`).join('') : '';
    wtCount();
  } catch (e) { box.style.display = 'none'; }     // not upgraded yet / no access: the Home page is unaffected
}
async function assignWallTasks() {
  const n = wtLines().length, mr = $id('wt-mr').value;
  if (!n) return notify('Paste at least one task first (one per line).');
  if (!mr) return notify('Choose the MR to give the tasks to.');
  if (n > 50) return notify('At most 50 tasks at a time.');
  const btn = $id('wt-send'); btn.disabled = true;
  try {
    const r = await api('/wall/tasks/bulk', { method: 'POST', body: JSON.stringify({ user_id: Number(mr), text: $id('wt-text').value }) });
    $id('wt-text').value = ''; notify(`${r.created} task${r.created === 1 ? '' : 's'} given to ${r.mr_name}`);
    await loadWallTasks();
  } catch (e) { notify(e.message); }
  btn.disabled = false;
}
async function deleteWallTask(id) {
  if (!confirm('Delete this task?')) return;
  try { await api(`/wall/tasks/${id}`, { method: 'DELETE' }); await loadWallTasks(); } catch (e) { notify(e.message); }
}


// ----- Quick responses editor (Settings) -----
let stQR = [];
function qrRender() {
  const box = $id('qr-list'); if (!box) return;
  const first = Number($id('qr-first').value) || 4;
  let seen = 0, cutAt = -1;                                   // the phone counts only phrases that are On: the line goes after the first N of those
  stQR.forEach((x, i) => { if (x.on) { seen++; if (seen === first) cutAt = i + 1; } });
  box.innerHTML = stQR.length ? stQR.map((x, i) => `<div class="qr-line${x.on ? '' : ' off'}${i === cutAt ? ' cut' : ''}">
      <span class="qr-n">${i + 1}</span>
      <input type="text" value="${esc(x.text)}" maxlength="60" onchange="qrEdit(${i}, this.value)">
      <button type="button" title="Move up" ${i === 0 ? 'disabled' : ''} onclick="qrMove(${i}, -1)">↑</button>
      <button type="button" title="Move down" ${i === stQR.length - 1 ? 'disabled' : ''} onclick="qrMove(${i}, 1)">↓</button>
      <button type="button" class="qr-sw" title="${x.on ? 'Switch off (hide)' : 'Switch on'}" onclick="qrToggle(${i})">${x.on ? 'On' : 'Off'}</button>
      <button type="button" title="Delete" onclick="qrDel(${i})">✕</button></div>`).join('') : '<div style="color:var(--text-muted);font-size:13px">No phrases yet.</div>';
  const on = stQR.filter(x => x.on).length;
  $id('qr-count').textContent = `${on} on of ${stQR.length}. The dashed line marks where "More" starts on the phone.`;
}
function qrEdit(i, v) { const t = String(v).replace(/\s+/g, ' ').trim(); if (!t) { stQR.splice(i, 1); } else stQR[i].text = t; qrRender(); }
function qrMove(i, d) { const j = i + d; if (j < 0 || j >= stQR.length) return; [stQR[i], stQR[j]] = [stQR[j], stQR[i]]; qrRender(); }
function qrToggle(i) { stQR[i].on = !stQR[i].on; qrRender(); }
function qrDel(i) { stQR.splice(i, 1); qrRender(); }
function qrAdd() {
  const el = $id('qr-new'), t = el.value.replace(/\s+/g, ' ').trim();
  if (!t) return;
  if (stQR.some(x => x.text.toLowerCase() === t.toLowerCase())) { $id('st-msg').textContent = 'That phrase is already in the list.'; return; }
  if (stQR.length >= 40) { $id('st-msg').textContent = 'At most 40 phrases.'; return; }
  stQR.push({ text: t, on: true }); el.value = ''; qrRender();
}
document.addEventListener('input', (e) => { if (e.target && e.target.id === 'qr-first') qrRender(); });

// ===== Version check: which portal build is open, and which version the server is running =====
const PORTAL_VERSION = window.ZIVANTA_VERSION || '?';
async function showVersions() {
  const chip = $id('ver-chip');
  try {
    const h = await api('/health');
    const same = h.version === PORTAL_VERSION;
    notify(`Portal v${PORTAL_VERSION} · Server v${h.version || '?'}${window.ZIVANTA_ENV === 'uat' ? ' · TEST' : ''} · Database ${h.schema && h.schema.ok === false ? 'needs upgrade' : 'OK'}${same ? '' : ' — versions differ: refresh this page (Ctrl+F5) or finish the deploy'}`);
    if (chip) chip.classList.toggle('stale', !same);
  } catch (e) { notify(`Portal v${PORTAL_VERSION} · couldn't reach the server (${e.message})`); }
}
(function () { const c = document.getElementById('ver-chip'); if (c) { c.textContent = 'v' + PORTAL_VERSION; setTimeout(() => { try { api('/health').then(h => { if (h.version && h.version !== PORTAL_VERSION) c.classList.add('stale'); }).catch(() => {}); } catch (e) { /* the chip is only a helper */ } }, 2500); } })();
