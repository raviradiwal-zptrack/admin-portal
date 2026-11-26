// ===== Products tab (admin) =====
const pv = { rows: [], editingId: null };
async function loadProductsTab() {
  const tb = $id('pv-tbody');
  try { pv.rows = await api('/products/manage'); }
  catch (e) { tb.innerHTML = `<tr><td colspan="9" class="loading-row">Couldn't load products — ${esc(e.message)}</td></tr>`; return; }
  const ranges = [...new Set(pv.rows.map(p => p.range).filter(Boolean))].sort();
  const sel = $id('pv-range'), keep = sel.value;
  sel.innerHTML = `<option value="">All ranges</option>` + ranges.map(r => `<option value="${esc(r)}">${esc(r)}</option>`).join('');
  sel.value = ranges.includes(keep) ? keep : '';
  $id('pm-range-list').innerHTML = ranges.map(r => `<option value="${esc(r)}"></option>`).join('');
  renderProducts();
}

function renderProducts() {
  const q = $id('pv-q').value.trim().toLowerCase(), range = $id('pv-range').value, status = $id('pv-status').value, smp = $id('pv-samples').value;
  const rows = pv.rows.filter(p =>
    (!q || p.name.toLowerCase().includes(q) || (p.sku_code || '').toLowerCase().includes(q)) &&
    (!range || p.range === range) &&
    (status === '' || (status === 'active') === p.active) &&
    (smp === '' || (smp === 'yes') === p.sample_available));
  const all = pv.rows, stat = (n, l) => `<div class="rp-cardstat"><div class="n">${n}</div><div class="l">${l}</div></div>`;
  $id('pv-cards').innerHTML = stat(all.length, 'Products') + stat(all.filter(p => p.active).length, 'Active') + stat(all.filter(p => !p.active).length, 'Inactive')
    + stat(all.filter(p => p.active && p.sample_available).length, 'Available for samples') + stat(new Set(all.map(p => p.range).filter(Boolean)).size, 'Ranges');
  $id('pv-tbody').innerHTML = rows.length ? rows.map(p => {
    const used = [p.stock_rows ? `stocked at ${p.stock_rows} chemist${p.stock_rows === 1 ? '' : 's'}` : '', p.sample_units ? `${p.sample_units} sample units given` : '', p.link_rows ? `${p.link_rows} doctor-chemist link${p.link_rows === 1 ? '' : 's'}` : ''].filter(Boolean);
    return `<tr class="${p.active ? '' : 'inactive'}">
      <td class="wrap"><b>${esc(p.name)}</b>${p.description ? `<br><span style="font-size:12px;color:var(--text-muted)">${esc(p.description.slice(0, 90))}</span>` : ''}</td>
      <td>${esc(p.range || '—')}</td><td>${esc(p.sku_code || '—')}</td>
      <td>${esc([p.pack_size, p.unit].filter(Boolean).join(' · ') || '—')}</td>
      <td>${p.mrp != null ? money(p.mrp) : '—'}</td>
      <td><button class="ua-btn" title="Click to change" onclick="toggleProductField(${p.id}, 'sample_available', ${!p.sample_available})">${p.sample_available ? '✓ Yes' : '✗ No'}</button></td>
      <td class="wrap">${used.length ? esc(used.join(' · ')) : '<span style="color:var(--green)">Never used</span>'}</td>
      <td><span class="ov-chip ${p.active ? 'in_progress' : 'closed'}">${p.active ? 'Active' : 'Inactive'}</span></td>
      <td style="white-space:nowrap">
        <button class="ua-btn" onclick="openProductModal(${p.id})">Edit</button>
        <button class="ua-btn" onclick="toggleProductField(${p.id}, 'active', ${!p.active})">${p.active ? 'Deactivate' : 'Activate'}</button>
        <button class="ua-btn danger" onclick="removeProduct(${p.id})">Remove</button>
      </td></tr>`;
  }).join('') : `<tr><td colspan="9" class="loading-row">${all.length ? 'No products match these filters.' : 'No products yet — add your first one.'}</td></tr>`;
}

async function toggleProductField(id, field, value) {
  try { await api(`/products/${id}`, { method: 'PUT', body: JSON.stringify({ [field]: value }) }); loadProductsTab(); }
  catch (e) { notify("Couldn't update — " + e.message); }
}

async function removeProduct(id) {
  const p = pv.rows.find(x => x.id === id);
  if (!p || !confirm(`Remove "${p.name}" permanently?\n\nThis only works for a product that has never been used. If it has stock, sample or link history, deactivate it instead.`)) return;
  try { await api(`/products/${id}`, { method: 'DELETE' }); loadProductsTab(); }
  catch (e) { notify(e.message); }
}

function openProductModal(id) {
  pv.editingId = id || null;
  const p = id ? pv.rows.find(x => x.id === id) : null;
  $id('pm-title').textContent = p ? 'Edit product' : 'Add product';
  $id('pm-name').value = p?.name || ''; $id('pm-range').value = p?.range || ''; $id('pm-sku').value = p?.sku_code || '';
  $id('pm-unit').value = p ? (p.unit || '') : 'strip'; $id('pm-pack').value = p?.pack_size || ''; $id('pm-mrp').value = p?.mrp ?? '';
  $id('pm-desc').value = p?.description || '';
  $id('pm-active').checked = p ? p.active : true; $id('pm-samples').checked = p ? p.sample_available : true;
  $id('pm-error').style.display = 'none';
  $id('product-modal').style.display = 'flex';
}
function closeProductModal() { $id('product-modal').style.display = 'none'; }

async function saveProduct() {
  const err = $id('pm-error'); err.style.display = 'none';
  const v = (i) => $id(i).value.trim();
  const body = { name: v('pm-name'), range: v('pm-range'), sku_code: v('pm-sku'), unit: v('pm-unit') || 'strip', pack_size: v('pm-pack'),
    mrp: v('pm-mrp') === '' ? null : Number(v('pm-mrp')), description: v('pm-desc'), active: $id('pm-active').checked, sample_available: $id('pm-samples').checked };
  try {
    if (pv.editingId) await api(`/products/${pv.editingId}`, { method: 'PUT', body: JSON.stringify(body) });
    else await api('/products', { method: 'POST', body: JSON.stringify(body) });
    closeProductModal(); loadProductsTab();
  } catch (e) { err.textContent = e.message; err.style.display = 'block'; }
}

function openBulkModal() { $id('bm-text').value = ''; $id('bm-result').innerHTML = ''; $id('bm-error').style.display = 'none'; $id('bulk-modal').style.display = 'flex'; }
function closeBulkModal() { $id('bulk-modal').style.display = 'none'; }
function parseBulkProducts(text) {
  const products = [];
  for (const line of text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)) {
    const cells = (line.includes('\t') ? line.split('\t') : line.split(',')).map(c => c.trim());
    if (!products.length && /^(product\s*)?name$/i.test(cells[0])) continue; // a header row pasted from Excel
    const [name, range, sku_code, unit, mrp] = cells;
    const item = { name };
    if (range) item.range = range;
    if (sku_code) item.sku_code = sku_code;
    if (unit) item.unit = unit;
    if (mrp) { const n = Number(String(mrp).replace(/[₹, ]/g, '')); if (!Number.isNaN(n)) item.mrp = n; }
    products.push(item);
  }
  return products;
}
async function runBulkAdd() {
  const err = $id('bm-error'), out = $id('bm-result'), btn = $id('bm-go');
  err.style.display = 'none'; out.innerHTML = '';
  const products = parseBulkProducts($id('bm-text').value);
  if (!products.length) { err.textContent = 'Paste at least one product, one per line.'; err.style.display = 'block'; return; }
  btn.disabled = true; btn.textContent = 'Adding…';
  try {
    const r = await api('/products/bulk', { method: 'POST', body: JSON.stringify({ products }) });
    out.innerHTML = `<div style="color:var(--green);font-weight:700">✅ Added ${r.created} product${r.created === 1 ? '' : 's'}.</div>`
      + (r.skipped.length ? `<div style="margin-top:6px"><b>Skipped ${r.skipped.length}:</b><ul style="margin:4px 0 0 18px;padding:0">${r.skipped.map(s => `<li>Line ${s.row}${s.name ? ` (${esc(s.name)})` : ''}: ${esc(s.reason)}</li>`).join('')}</ul></div>` : '');
    loadProductsTab();
  } catch (e) { err.textContent = e.message; err.style.display = 'block'; }
  finally { btn.disabled = false; btn.textContent = 'Add products'; }
}

// ===== Reports: find a doctor or chemist, then see their whole history =====
const hs = { type: null, id: null, record: null, rows: [], total: 0, tab: 'comments', commission: null, products: [], catalog: null, chemPayments: [], stock: [], stockEvents: [], tools: { q: '', sort: 'new', days: '' } };

function resetRecordSearch() {
  $id('rs-history').innerHTML = '';
  saveAdminNav({ hist: null });
}

async function openHistory(type, id) {
  repTab = 'find';
  adminNoPush = true; try { showAdminView('reports'); } finally { adminNoPush = false; }
  applyReportTab();
  saveAdminNav({ hist: { type, id } });
  if (!adminPopping) adminPushState({ pv: 'reports', hist: { type, id } });
  Object.assign(hs, { type, id, tab: 'comments', commission: null, rows: [], record: null, total: 0, products: [], chemPayments: [], stock: [], stockEvents: [], tools: { q: '', sort: 'new', days: '' } });
  const box = $id('rs-history');
  box.innerHTML = `<div class="loading-row">Loading history…</div>`;
  if (box.scrollIntoView) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  try {
    const res = await api(`/reports/history?entity_type=${type}&entity_id=${id}&limit=500`);
    Object.assign(hs, { record: res.record, rows: res.rows, total: res.total, products: res.prescribed_products || [] });
    try { document.title = `${(res.record && res.record.name) || 'Record'} · Zivanta`; } catch (e) { /* ignore */ }
    renderHistory();
    if (type === 'doctor') loadHistoryCommission(); // everyone sees the commission payments in the history (read-only unless Admin)
    if (type === 'chemist') { loadChemPayments(); loadChemStock(); }                   // payments received + stock counts of this chemist
  } catch (e) { box.innerHTML = `<div class="panel"><div class="empty-state">${esc(e.message)}</div></div>`; }
}
async function loadMoreHistory() {
  try {
    const res = await api(`/reports/history?entity_type=${hs.type}&entity_id=${hs.id}&limit=500&offset=${hs.rows.length}`);
    hs.rows = hs.rows.concat(res.rows); renderHistory();
  } catch (e) { notify("Couldn't load more — " + e.message); }
}
let profileTab = false;                  // true in a tab that was opened from a name (#profile=type:id)
function closeHistory() {
  if (profileTab) {                      // this tab IS the profile: close it (the browser only allows this for a tab we opened); otherwise go to the directory
    if (window.close) window.close();
    setTimeout(() => { profileTab = false; $id('reports-view').classList.remove('profile-mode'); document.title = 'Zivanta Management Console (ZMC)'; if (window.location) window.location.hash = ''; showAdminView('directory'); }, 250);
    return;
  }
  $id('rs-history').innerHTML = '';
  try { document.title = adminTitle('reports'); } catch (e) { /* ignore */ }
}
function hsTab(t) { hs.tab = t; renderHistory(); if (t === 'activity') loadHistoryCommission(); }

// Under a comment's picture: a gallery photo is NOT a live capture; no picture means the selfie is switched off for that MR
function photoSourceNote(v) {
  if (v.category === 'gift') return '';
  if (!v.photo_url) return '<div class="ti-badges"><span class="rp-tag often">No selfie</span></div>';
  if (v.photo_source === 'gallery') return `<div class="ti-badges"><span class="rp-tag often">🖼 Gallery photo — not a live capture${v.photo_uploaded_at ? ' · uploaded ' + dmy(v.photo_uploaded_at) + ' ' + hm(v.photo_uploaded_at) : ''}</span></div>`;
  return '';
}

function histItemHtml(v) {
  const cls = v.doctor_rx_status_at_time === 'NON_RX' ? 'target' : v.doctor_rx_status_at_time === 'RX' ? 'presc' : v.doctor_rx_status_at_time === 'POTENTIAL' ? 'potential' : '';
  const link = mapUrl(v.lat, v.lng);
  const samples = (v.samples || []).map(s => `${esc(s.product)} × ${s.quantity}`).join(', ');
  const stock = (v.stock_updates || []).map(s => `${esc(s.product)} — ${STOCK_WORDS[s.type] || s.type} ${s.quantity}`).join('<br>');
  const replies = (v.replies || []).map(x => `<div class="reply-msg ${x.author_role === 'mr' ? 'mr' : 'admin'}"><div class="rm-head"><b>${esc(x.author_name)}${x.author_role === 'admin' ? ' (Admin)' : x.author_role === 'super' ? ' (Super User)' : ''}</b><span style="color:var(--text-muted)">${dmy(x.created_at)} · ${hm(x.created_at)}</span></div>${esc(x.message)}</div>`).join('');
  return `<div class="hist-item ${cls}">
    <div class="hi-head"><b>${esc(v.mr_name)}</b> ${locTag(v)}
      ${v.category === 'gift' ? '<span class="rp-tag" style="background:#FFF4DC;color:#8A5A00">🎁 Gift</span>' : v.category === 'samples' ? '<span class="rp-tag">📦 Samples</span>' : ''}
      ${v.is_manager_call ? `<span class="rp-tag" style="background:#EEF2FF;color:#3B4A9A">🧑‍💼 Manager call${v.manager_name ? ' with ' + esc(v.manager_name) : ''}</span>` : ''}
      ${v.meet_status ? `<span class="rp-tag" style="${v.meet_status === 'met' ? 'background:#E3F2EC;color:#0f6b4f' : v.meet_status === 'not_met' ? 'background:#FDECEA;color:#B3382C' : 'background:#FFF0CC;color:#8A5A00'}">${({ met: '✔ Met', not_met: '✖ Not met', assistant: '👥 Met assistant' })[v.meet_status] || ''}</span>` : ''}
      ${v.is_first_visit ? '<span class="rp-tag">📍 First visit</span>' : ''}
      ${cls ? `<span class="rp-tag ${cls}">${cls === 'target' ? 'Non-RX at the time' : cls === 'potential' ? 'Potential at the time' : 'RX at the time'}</span>` : ''}
      <span class="when">${dmy(v.visited_at)} · ${hm(v.visited_at)}</span></div>
    ${v.comment_text && v.category !== 'samples' ? `<div class="ti-body">${esc(v.comment_text)}</div>` : ''}
    ${samples ? `<div class="ti-body" style="font-size:14.4px"><b>Samples:</b> ${samples}</div>` : ''}
    ${stock ? `<div class="ti-body" style="font-size:14.4px"><b>Stock updates that day:</b><br>${stock}</div>` : ''}
    ${v.photo_url ? photoImg(v.photo_url, v.category === 'gift' ? 'Gift photo' : 'Verification selfie') : ''}
    ${photoSourceNote(v)}
    ${link ? `<div class="ti-badges"><a href="${link}" target="_blank" rel="noopener" class="badge" style="background:var(--purple-tint);color:var(--purple);text-decoration:none">🗺️ View location</a></div>` : ''}
    ${isAdminUser() ? `<div style="margin-top:6px"><button class="ua-btn danger" onclick="deleteVisitAdmin(${v.id}, 'history')">Delete this ${v.category === 'gift' ? 'gift' : v.category === 'samples' ? 'samples entry' : 'comment'}</button></div>` : ''}
    ${replies}</div>`;
}

// MR Day: which weekdays (Mon–Sat) a doctor takes MR calls, and when. No schedule = all six days, any time.
const MR_DAYS = [['mon', 'Mon', 'Monday'], ['tue', 'Tue', 'Tuesday'], ['wed', 'Wed', 'Wednesday'], ['thu', 'Thu', 'Thursday'], ['fri', 'Fri', 'Friday'], ['sat', 'Sat', 'Saturday']];
function normalizeMrDays(md) {
  const out = {};
  MR_DAYS.forEach(([k]) => { const d = md && md[k]; out[k] = d ? { available: d.available !== false, from: d.from || null, to: d.to || null } : { available: true, from: null, to: null }; });
  return out;
}
function mrDaySummary(md) {
  const days = normalizeMrDays(md), groups = new Map(), off = [];
  MR_DAYS.forEach(([k, short], i) => {
    const d = days[k];
    if (!d.available) { off.push(short); return; }
    const label = d.from && d.to ? `${d.from}–${d.to}` : 'any time';
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(i);
  });
  if (!groups.size) return 'Not available on any day';
  const range = (idx) => {
    const parts = []; let i = 0;
    while (i < idx.length) {
      let j = i;
      while (j + 1 < idx.length && idx[j + 1] === idx[j] + 1) j++;
      parts.push(j - i >= 2 ? `${MR_DAYS[idx[i]][1]}–${MR_DAYS[idx[j]][1]}` : idx.slice(i, j + 1).map(x => MR_DAYS[x][1]).join(', '));
      i = j + 1;
    }
    return parts.join(', ');
  };
  const text = [...groups.entries()].map(([label, idx]) => `${range(idx)} · ${label}`).join('  |  ');
  return off.length ? `${text}  (not ${off.join(', ')})` : text;
}

// Samples saved before structured lines existed only have "Samples given: A x10, B x5" in the text
function sampleLinesOf(v) {
  if (v.samples && v.samples.length) return v.samples;
  const t = String(v.comment_text || '').replace(/^.*?Samples given:\s*/i, '');
  return t.split(',').map(p => p.trim().match(/^(.*?)\s*x\s*(\d+)$/i)).filter(Boolean).map(m => ({ product: m[1], quantity: Number(m[2]) }));
}

function histCommissionHtml(p) {
  return `<div class="hist-item commission">
    <div class="hi-head"><b>Commission paid</b><span class="when">${ymd(p.payment_date)}</span></div>
    <div class="ti-body"><b>${money(p.amount)}</b>${p.notes ? ' — ' + esc(p.notes) : ''}</div>
    ${p.evidence_url ? `<div class="ti-badges">${evidenceHtml(p)}</div>` : ''}
    <div style="font-size:12px;color:var(--text-muted)">Logged by ${esc(p.logged_by_name || '—')}${p.created_at ? ' · ' + stamp(p.created_at) : ''}</div></div>`;
}

// Everything that ever happened with this doctor/chemist, newest first
function histAllItems() {
  const items = hs.rows.map(v => ({ at: new Date(v.visited_at).getTime(), html: () => histItemHtml(v) }));
  if (hs.type === 'doctor' && hs.commission) {
    hs.commission.rows.forEach(p => items.push({ at: new Date(p.payment_date + 'T12:00:00').getTime(), html: () => histCommissionHtml(p) }));
  }
  if (hs.type === 'chemist') hs.stockEvents.forEach(e => items.push({ at: new Date(e.created_at).getTime(), html: () => histStockEventHtml(e) }));
  if (hs.type === 'chemist') hs.chemPayments.forEach(p => items.push({ at: new Date(p.payment_date + 'T12:00:00').getTime(), html: () => histChemPaymentHtml(p) }));
  const q = hs.tools.q.trim().toLowerCase(), since = hs.tools.days ? Date.now() - Number(hs.tools.days) * 86400000 : 0;      // "last 30 / 60 / 90 days"
  const kept = items.filter(i => (!q || i.html().replace(/<[^>]+>/g, ' ').toLowerCase().includes(q)) && (!since || i.at >= since));
  return kept.sort((a, b) => hs.tools.sort === 'old' ? a.at - b.at : b.at - a.at);
}

function histSamplesHtml() {
  const rows = hs.rows.filter(v => v.category === 'samples');
  if (!rows.length) return `<div class="empty-state">No samples given to this doctor yet.</div>`;
  const totals = {};
  rows.forEach(v => sampleLinesOf(v).forEach(s => { totals[s.product] = (totals[s.product] || 0) + Number(s.quantity); }));
  return `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">${Object.entries(totals).sort((a, b) => b[1] - a[1]).map(([p, q]) => `<span class="rp-tag">${esc(p)} × ${q}</span>`).join('')}</div>`
    + rows.map(v => `<div class="hist-item"><div class="hi-head"><b>${dmy(v.visited_at)}</b> · ${esc(v.mr_name)}<span class="when">${hm(v.visited_at)}</span></div><div class="ti-body" style="font-size:14.4px">${sampleLinesOf(v).map(s => `${esc(s.product)} × ${s.quantity}`).join(', ')}</div></div>`).join('');
}

function histProductsHtml() {
  const isAdmin = currentUser?.role === 'admin', list = hs.products || [];
  const rows = list.length ? list.map(p => `<div class="rs-row">
      <div class="rs-main"><div class="rs-name">${esc(p.name)} <span style="color:var(--text-muted);font-weight:400;font-size:12px">${esc(p.range || '')}</span>${p.quantity ? ` <span style="color:var(--purple);font-weight:700;font-size:12.5px">· ${Number(p.quantity).toLocaleString('en-IN')} a month</span>` : ''}</div>
        ${p.notes ? `<div class="rs-sub" style="color:var(--text)">${esc(p.notes)}</div>` : ''}
        <div class="rs-sub">Added by ${esc(p.added_by_name || '—')} · ${dmy(p.added_at)}</div></div>
      ${isAdmin ? `<button class="ua-btn" onclick="hpEdit(${p.id})">Edit</button><button class="ua-btn danger" onclick="hpRemove(${p.id})">Remove</button>` : ''}</div>`).join('')
    : `<div class="empty-state">No products added yet.</div>`;
  return `<div style="display:flex;justify-content:flex-end;margin-bottom:8px"><button class="load-btn" style="width:auto;padding:9px 16px" onclick="hpToggleAdd()">+ Add products</button></div>
    <div id="hp-form"></div>
    <div style="border:1px solid var(--border);border-radius:10px;overflow:hidden;background:var(--surface)">${rows}</div>`;
}

// ===== payments received from a chemist =====
async function loadChemPayments() {
  try {
    hs.chemPayments = await api(`/chemists/${hs.id}/payments`);
    if (['comments', 'payments'].includes(hs.tab)) renderHistory();
  } catch (e) { /* the history still shows; the Payments tab says it could not load */ }
}
function histChemPaymentHtml(p) {
  return `<div class="hist-item commission">
    <div class="hi-head"><b>Payment received</b><span class="when">${ymd(p.payment_date)}</span></div>
    <div class="ti-body"><b>${money(p.amount)}</b> · ${esc(PAY_MODES[p.mode] || p.mode)}${p.reference ? ' · ' + esc(p.reference) : ''}${p.notes ? ' — ' + esc(p.notes) : ''}</div>
    ${p.evidence_url ? `<div class="ti-badges">${evidenceHtml(p)}</div>` : ''}
    <div style="font-size:12px;color:var(--text-muted)">Recorded by ${esc(p.logged_by_name || '—')}</div></div>`;
}
function histPaymentsHtml() {
  const admin = isAdminUser(), list = hs.chemPayments, total = list.reduce((n, p) => n + Number(p.amount), 0);
  const month = istDate(0).slice(0, 7), thisMonth = list.filter(p => p.payment_date.startsWith(month)).reduce((n, p) => n + Number(p.amount), 0);
  return `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;flex-wrap:wrap">
      <div style="font-size:14px"><b>${money(total)}</b> received in ${list.length} payment${list.length === 1 ? '' : 's'} · this month <b>${money(thisMonth)}</b></div>
      ${admin ? `<button class="load-btn" style="width:auto;padding:9px 16px" onclick="openChemPayModal()">+ Record payment</button>` : ''}</div>
    <div class="panel" style="padding:0;overflow-x:auto"><table class="user-table"><thead><tr><th>Date</th><th>Amount</th><th>Paid by</th><th>Reference</th><th>Notes</th><th>Proof</th><th>Recorded by</th>${admin ? '<th></th>' : ''}</tr></thead><tbody>
      ${list.length ? list.map(p => `<tr><td>${ymd(p.payment_date)}</td><td><b>${money(p.amount)}</b></td><td>${esc(PAY_MODES[p.mode] || p.mode)}</td><td>${esc(p.reference || '—')}</td><td class="wrap">${esc(p.notes || '—')}</td><td>${evidenceHtml(p)}</td><td>${esc(p.logged_by_name || '—')}</td>
        ${admin ? `<td style="white-space:nowrap"><button class="ua-btn" onclick="openChemPayModal(${p.id})">Edit</button> <button class="ua-btn danger" onclick="deleteChemPay(${p.id})">Delete</button></td>` : ''}</tr>`).join('') : `<tr><td colspan="${admin ? 8 : 7}" class="loading-row">No payments recorded for this chemist yet.</td></tr>`}
    </tbody></table></div>`;
}
const cpay = { id: null, existing: null };
function openChemPayModal(id) {
  if (!isAdminUser()) return;
  const p = id ? hs.chemPayments.find(x => x.id === id) : null;
  Object.assign(cpay, { id: id || null, existing: p ? p.evidence_url : null });
  $id('cp-title').textContent = p ? 'Edit payment' : 'Record a payment';
  $id('cp-mode').innerHTML = Object.entries(PAY_MODES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  $id('cp-amount').value = p ? p.amount : ''; $id('cp-date').value = p ? p.payment_date : istDate(0); $id('cp-mode').value = p ? p.mode : 'cash';
  $id('cp-ref').value = p ? (p.reference || '') : ''; $id('cp-notes').value = p ? (p.notes || '') : ''; $id('cp-file').value = '';
  $id('cp-existing').innerHTML = p && p.evidence_url ? `Current: ${evidenceHtml(p)}` : '';
  $id('cp-error').style.display = 'none';
  $id('chem-pay-modal').style.display = 'flex';
}
function closeChemPayModal() { $id('chem-pay-modal').style.display = 'none'; }
async function saveChemPay() {
  const err = $id('cp-error'), btn = $id('cp-save'), fail = (m) => { err.textContent = m; err.style.display = 'block'; };
  err.style.display = 'none';
  const amount = $id('cp-amount').value, payment_date = $id('cp-date').value, file = $id('cp-file').files[0];
  if (amount === '' || !(Number(amount) > 0)) return fail('Enter the amount received.');
  if (!payment_date) return fail('Choose the payment date.');
  btn.disabled = true; btn.textContent = 'Saving…';
  try {
    const body = { amount: Number(amount), payment_date, mode: $id('cp-mode').value, reference: $id('cp-ref').value.trim() || null, notes: $id('cp-notes').value.trim() || null };
    if (file) { const up = await apiUpload(file); body.evidence_url = up.url; body.evidence_type = up.type; }
    if (cpay.id) await api(`/chemists/${hs.id}/payments/${cpay.id}`, { method: 'PUT', body: JSON.stringify(body) });
    else await api(`/chemists/${hs.id}/payments`, { method: 'POST', body: JSON.stringify(body) });
    closeChemPayModal();
    await loadChemPayments();
  } catch (e) { fail(e.message); }
  finally { btn.disabled = false; btn.textContent = 'Save'; }
}
async function deleteChemPay(id) {
  const p = hs.chemPayments.find(x => x.id === id);
  if (!p || !confirm(`Delete the payment of ${money(p.amount)} on ${ymd(p.payment_date)}? Its receipt photo is deleted too.`)) return;
  try { await api(`/chemists/${hs.id}/payments/${id}`, { method: 'DELETE' }); await loadChemPayments(); }
  catch (e) { notify("Couldn't delete — " + e.message); }
}

function histMrDayHtml() {
  const md = hs.record.mr_days, days = normalizeMrDays(md);
  return `<div class="mrday-summary">${esc(mrDaySummary(md))}</div>
    <div class="panel" style="padding:0"><table class="user-table"><thead><tr><th>Day</th><th>Hours</th></tr></thead><tbody>
      ${MR_DAYS.map(([k, , full]) => `<tr><td>${full}</td><td>${days[k].available ? (days[k].from ? `${days[k].from} – ${days[k].to}` : 'Any time') : 'Not available'}</td></tr>`).join('')}
    </tbody></table></div>`;
}

function renderHistory() {
  const r = hs.record, isDoc = r.entity_type === 'doctor', isAdmin = currentUser?.role === 'admin';
  const all = histAllItems();
  const nSamples = hs.rows.filter(v => v.category === 'samples').length, nGifts = hs.rows.filter(v => v.category === 'gift').length;
  const allowed = isDoc ? ['comments', 'samples', 'gifts', 'products', 'mrday'].concat(['activity']) : ['comments', 'stock', 'payments'];
  const tab = allowed.includes(hs.tab) ? hs.tab : 'comments';
  const place = [r.locality, r.city].filter(Boolean).join(', ');
  const detail = isDoc ? [r.qualification, r.speciality].filter(Boolean).join(' · ') : (r.chemist_name || '');
  let body = '';
  if (tab === 'activity') body = `<div id="hs-activity"><div class="loading-row">Loading…</div></div>`;
  else if (tab === 'samples') body = histSamplesHtml();
  else if (tab === 'products') body = histProductsHtml();
  else if (tab === 'mrday') body = histMrDayHtml();
  else if (tab === 'payments') body = histPaymentsHtml();
  else if (tab === 'stock') body = histStockHtml();
  else if (tab === 'gifts') {
    const gifts = hs.rows.filter(v => v.category === 'gift');
    body = gifts.length ? gifts.map(histItemHtml).join('') : `<div class="empty-state">No gifts logged for this doctor yet.</div>`;
  } else {
    body = all.length ? all.map(i => i.html()).join('') : `<div class="empty-state">No comments logged yet.</div>`;
    if (hs.rows.length < hs.total) body += `<button class="ua-btn" onclick="loadMoreHistory()">Load older comments (${hs.total - hs.rows.length} more)</button>`;
  }
  const tabBtn = (key, label) => `<button class="${tab === key ? 'active' : ''}" onclick="hsTab('${key}')">${label}</button>`;
  $id('rs-history').innerHTML = `
    <div class="hist-head">
      <div style="float:right;display:flex;gap:6px"><button class="ua-btn" onclick="openOwnerPicker('${r.entity_type}', ${r.id})">👤 Change owner</button> ${isAdmin ? `<button class="ua-btn" onclick="openRecordEditor('${r.entity_type}', ${r.id}, 'history')">Edit details</button>` : ''}<button class="ua-btn" onclick="closeHistory()">✕ Close</button></div>
      <h4>${esc(r.name)}</h4>
      ${r.added_by_name ? `<div class="owner-line">👤 Added by <b>${esc(r.added_by_name)}</b></div>` : ''}
      <div style="font-size:13px;color:var(--text-muted)">${esc(detail)}</div>
      <div style="font-size:13px;margin-top:4px">📍 ${esc(place || 'No location details')} ${locLink(r.lat, r.lng)}</div>
      <div style="font-size:13px;margin-top:4px">Rating ${stars(r.rating)}${isDoc && r.rx_status ? ` · ${rxTag(r.rx_status)}` : ''}${!isDoc && r.billing_category ? ` · ${esc(r.billing_category)} billing` : ''} · <b>${hs.total}</b> comment${hs.total === 1 ? '' : 's'} in total</div>
      ${!isDoc && hs.chemPayments.length ? `<div style="font-size:13px;margin-top:4px">Payments received: <b>${money(hs.chemPayments.reduce((n, p) => n + Number(p.amount), 0))}</b> in ${hs.chemPayments.length}</div>` : ''}
      ${isDoc ? `<div style="font-size:13px;margin-top:4px">MR calls: <b>${esc(mrDaySummary(r.mr_days))}</b></div>` : ''}
      ${histFactsHtml(r)}
    </div>
    <div class="hs-tabs">
      ${tabBtn('comments', `Comments (${all.length})`)}
      ${!isDoc ? tabBtn('stock', `Stock (${hs.stockEvents.length})`) : ''}
      ${!isDoc ? tabBtn('payments', `Payments (${hs.chemPayments.length})`) : ''}
      ${isDoc ? tabBtn('samples', `Samples (${nSamples})`) + tabBtn('gifts', `Gifts (${nGifts})`) + tabBtn('products', `Products (${(hs.products || []).length})`) + tabBtn('mrday', 'MR Day') : ''}
      ${isDoc ? tabBtn('activity', isAdminUser() ? 'Commission' : 'Commission · view only') : ''}
    </div>${tab === 'comments' ? histToolsHtml() : ''}${body}`;
  if (hs.tools.focus) { const el = $id('hs-q'); if (el && el.focus) { el.focus(); try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) { /* not a text box */ } } }
}

// ----- the doctor's product list: anyone on staff adds; only an admin edits/removes -----
async function hpReload() {
  const d = await api(`/doctors/${hs.id}`);
  hs.products = d.prescribed_products || [];
  renderHistory();
}
async function hpToggleAdd() {
  const box = $id('hp-form');
  if (box.innerHTML) { box.innerHTML = ''; return; }
  try {
    if (!hs.catalog) hs.catalog = await api('/products?active=true');
    const have = new Set((hs.products || []).map(p => p.product_id)), opts = hs.catalog.filter(p => !have.has(p.id));
    box.innerHTML = opts.length ? `<div class="panel">
        <div style="max-height:260px;overflow-y:auto;border:1px solid var(--border);border-radius:8px">
          ${opts.map(p => `<label style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-bottom:1px solid var(--border);font-size:13.5px">
            <input type="checkbox" class="hpp-check" value="${p.id}" onchange="hpTick(this)" style="width:18px;height:18px">
            <span style="flex:1">${esc(p.name)}<small style="display:block;color:var(--text-muted)">${esc(p.range || '')}</small></span>
            <input type="number" class="hpp-qty" data-product="${p.id}" min="1" disabled placeholder="per month" style="width:110px;padding:6px 8px;border:1px solid var(--border);border-radius:8px"></label>`).join('')}
        </div>
        <div style="margin-top:10px;text-align:right"><button class="load-btn" id="hp-add" style="width:auto;padding:9px 16px" onclick="hpSave()">Add selected</button></div></div>`
      : `<div class="empty-state">Every product is already in this list.</div>`;
  } catch (e) { notify("Couldn't load products — " + e.message); }
}
function hpTick(cb) {
  const q = document.querySelector(`.hpp-qty[data-product="${cb.value}"]`);
  if (q) { q.disabled = !cb.checked; if (!cb.checked) q.value = ''; }
}
async function hpSave() {
  const items = [];
  for (const cb of document.querySelectorAll('.hpp-check:checked')) {
    const q = document.querySelector(`.hpp-qty[data-product="${cb.value}"]`), v = q ? String(q.value).trim() : '';
    if (v !== '' && !/^\d+$/.test(v)) { notify('Quantities must be whole numbers.'); return; }
    items.push({ product_id: Number(cb.value), quantity: v === '' ? null : Number(v) });
  }
  if (!items.length) { notify('Tick at least one product.'); return; }
  const btn = $id('hp-add'); if (btn) btn.disabled = true;
  try { await api(`/doctors/${hs.id}/products`, { method: 'POST', body: JSON.stringify({ items }) }); await hpReload(); }
  catch (e) { notify(e.message); if (btn) btn.disabled = false; }
}
async function hpEdit(linkId) {
  const p = hs.products.find(x => x.id === linkId); if (!p) return;
  const qty = prompt(`How many a month? (${p.name})`, p.quantity || '');
  if (qty === null) return;
  const note = prompt(`Note for ${p.name}`, p.notes || '');
  if (note === null) return;
  try { await api(`/doctors/${hs.id}/products/${linkId}`, { method: 'PUT', body: JSON.stringify({ quantity: qty.trim() === '' ? null : qty.trim(), notes: note }) }); await hpReload(); }
  catch (e) { notify(e.message); }
}
async function hpRemove(linkId) {
  const p = hs.products.find(x => x.id === linkId);
  if (!p || !confirm(`Remove ${p.name} from this doctor's products?`)) return;
  try { await api(`/doctors/${hs.id}/products/${linkId}`, { method: 'DELETE' }); await hpReload(); }
  catch (e) { notify(e.message); }
}

async function loadHistoryCommission() {
  try {
    hs.commission = await api(`/commission?doctor_id=${hs.id}&limit=200`);
    if (hs.tab === 'activity') renderHistoryCommission(); else if (hs.tab === 'comments') renderHistory(); // fills the payments into the full history
  } catch (e) {
    const box = $id('hs-activity');
    if (box) box.innerHTML = `<div class="empty-state">Couldn't load — ${esc(e.message)}</div>`;
  }
}
function renderHistoryCommission() {
  const box = $id('hs-activity'), c = hs.commission;
  if (!box || !c) return;
  box.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
      <div style="font-size:14px"><b>${money(c.summary.total_amount)}</b> paid in ${c.summary.payments} payment${c.summary.payments === 1 ? '' : 's'}</div>
      ${isAdminUser() ? `<button class="load-btn" style="width:auto;padding:9px 16px" onclick="openCommissionModal(${hs.id}, ${JSON.stringify(hs.record.name).replace(/"/g, '&quot;')}, 'history')">+ Add payment</button>` : '<span style="font-size:12px;color:var(--text-muted)">View only</span>'}</div>
    <div class="panel" style="padding:0;overflow-x:auto"><table class="user-table rp-tbl">
      <thead><tr><th>Date</th><th>Amount</th><th>Notes</th><th>Evidence</th><th>Logged by</th><th></th></tr></thead>
      <tbody>${c.rows.length ? c.rows.map(p => commissionRowHtml(p, 'history')).join('') : `<tr><td colspan="6" class="loading-row">No commission paid to this doctor yet.</td></tr>`}</tbody></table></div>`;
}

// ===== Activity tab: commission paid (visible to everyone; only the Admin can add, edit or delete) =====
const cm = { rows: [], total: 0, loading: false, opened: false, id: null, doctorId: null, existingUrl: null, removeEvidence: false, after: 'list', timer: null };
const ymd = (s) => new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const evidenceHtml = (p) => p.evidence_url
  ? (p.evidence_type === 'pdf' ? `<a href="${esc(p.evidence_url)}" target="_blank" rel="noopener">📄 PDF</a>` : `<a href="#" data-photo="${esc(p.evidence_url)}" data-ptype="image">🖼 View</a>`)
  : '—';
function commissionRowHtml(p, after) {
  const place = p.locality || '';
  const doctorCell = after === 'history' ? '' : `<td class="wrap"><a href="#" data-hist="doctor:${p.doctor_id}"><b>${esc(p.doctor_name)}</b></a>${ownerChip(p.added_by_name)}</td><td>${esc(place || '—')}</td>`;
  return `<tr><td>${ymd(p.payment_date)}</td>${doctorCell}<td><b>${money(p.amount)}</b></td><td class="wrap">${esc(p.notes || '—')}</td><td>${evidenceHtml(p)}</td><td>${esc(p.logged_by_name || '—')}</td>
    <td style="white-space:nowrap">${isAdminUser() ? `<button class="ua-btn" onclick="editCommission(${p.id}, '${after}')">Edit</button> <button class="ua-btn danger" onclick="deleteCommission(${p.id}, '${after}')">Delete</button>` : ''}</td></tr>`;
}

function initCommission() {
  $id('cm-add-btn').style.display = isAdminUser() ? '' : 'none';   // everyone else sees the payments, read-only
  if (cm.opened) loadCommission(true); else { cm.opened = true; quickCommissionRange('month'); } }
function quickCommissionRange(r) {
  let from = '', to = '';
  if (r === 'month') { from = monthRange(0)[0]; to = istDate(0); }
  else if (r === 'lastmonth') [from, to] = monthRange(1);
  else if (r === 'year') { from = istDate(0).slice(0, 4) + '-01-01'; to = istDate(0); }
  $id('cm-from').value = from; $id('cm-to').value = to;
  document.querySelectorAll('[data-cq]').forEach(b => b.classList.toggle('active', b.dataset.cq === r));
  loadCommission(true);
}
async function loadCommission(reset) {
  if (cm.loading) return;
  cm.loading = true;
  const tb = $id('cm-tbody');
  if (reset) { cm.rows = []; tb.innerHTML = `<tr><td colspan="11" class="loading-row">Loading…</td></tr>`; }
  const p = new URLSearchParams({ limit: '100', offset: String(cm.rows.length) });
  [['from', 'cm-from'], ['to', 'cm-to'], ['q', 'cm-q'], ['sort', 'cm-sort']].forEach(([k, i]) => { const x = $id(i).value.trim(); if (x) p.set(k, x); });
  try {
    const res = await api(`/commission?${p}`);
    cm.rows = cm.rows.concat(res.rows); cm.total = res.total;
    renderCommission(res.summary);
  } catch (e) { tb.innerHTML = `<tr><td colspan="11" class="loading-row">Couldn't load — ${esc(e.message)}</td></tr>`; }
  finally { cm.loading = false; }
}
function renderCommission(s) {
  const stat = (n, l) => `<div class="rp-cardstat"><div class="n">${n}</div><div class="l">${l}</div></div>`;
  $id('cm-cards').innerHTML = stat(money(s.total_amount), 'Total paid') + stat(s.payments, 'Payments') + stat(s.doctors, 'Doctors paid');
  const max = Math.max(1, ...s.top_doctors.map(d => d.amount));
  $id('cm-top').innerHTML = s.top_doctors.length
    ? `<div class="panel"><h3>Top doctors in this period</h3>${s.top_doctors.map(d => `<div class="ov-bar"><span style="width:190px">${esc(d.doctor_name)}</span><span class="bar" style="width:${Math.round(d.amount / max * 180)}px"></span><b>${money(d.amount)}</b></div>`).join('')}</div>` : '';
  $id('cm-tbody').innerHTML = cm.rows.length ? cm.rows.map(p => commissionRowHtml(p, 'list')).join('') : `<tr><td colspan="11" class="loading-row">No commission payments in this period.</td></tr>`;
  $id('cm-count').textContent = cm.total ? `Showing ${cm.rows.length} of ${cm.total} payments` : '';
  $id('cm-more').style.display = cm.rows.length < cm.total ? '' : 'none';
}

function openCommissionModal(doctorId, doctorName, after) {
  if (!isAdminUser()) return;
  Object.assign(cm, { id: null, doctorId: doctorId || null, existingUrl: null, removeEvidence: false, after: after || 'list' });
  $id('cmm-title').textContent = 'Add commission payment';
  $id('cmm-error').style.display = 'none';
  $id('cmm-doctor-q').value = ''; $id('cmm-doctor-q').style.display = doctorId ? 'none' : '';
  $id('cmm-doctor-results').style.display = 'none';
  $id('cmm-doctor-chosen').textContent = doctorId ? `Doctor: ${doctorName}` : '';
  $id('cmm-amount').value = ''; $id('cmm-date').value = istDate(0); $id('cmm-notes').value = ''; $id('cmm-file').value = ''; $id('cmm-existing').innerHTML = '';
  $id('commission-modal').style.display = 'flex';
}
function editCommission(id, after) {
  if (!isAdminUser()) return;
  const src = after === 'history' ? (hs.commission?.rows || []) : cm.rows;
  const p = src.find(x => x.id === id);
  if (!p) return;
  Object.assign(cm, { id, doctorId: p.doctor_id, existingUrl: p.evidence_url, removeEvidence: false, after: after || 'list' });
  $id('cmm-title').textContent = 'Edit commission payment';
  $id('cmm-error').style.display = 'none';
  $id('cmm-doctor-q').style.display = 'none'; $id('cmm-doctor-results').style.display = 'none';
  $id('cmm-doctor-chosen').textContent = `Doctor: ${p.doctor_name}`;
  $id('cmm-amount').value = p.amount; $id('cmm-date').value = p.payment_date; $id('cmm-notes').value = p.notes || ''; $id('cmm-file').value = '';
  $id('cmm-existing').innerHTML = p.evidence_url
    ? `Current evidence: ${evidenceHtml(p)} · <button class="ua-btn danger" onclick="removeCommissionEvidence()">Remove it</button>` : 'No evidence attached.';
  $id('commission-modal').style.display = 'flex';
}
function removeCommissionEvidence() { cm.removeEvidence = true; $id('cmm-existing').innerHTML = 'The evidence will be removed when you save.'; }
function closeCommissionModal() { $id('commission-modal').style.display = 'none'; }
function pickCommissionDoctor(id, name) {
  cm.doctorId = id; $id('cmm-doctor-chosen').textContent = `Doctor: ${name}`;
  $id('cmm-doctor-results').style.display = 'none'; $id('cmm-doctor-q').value = '';
}
function searchCommissionDoctors(q) {
  clearTimeout(cm.timer);
  const box = $id('cmm-doctor-results');
  if (q.trim().length < 2) { box.style.display = 'none'; return; }
  cm.timer = setTimeout(async () => {
    try {
      const res = await api(`/reports/records?type=doctor&limit=8&q=${encodeURIComponent(q.trim())}`);
      box.innerHTML = res.rows.length
        ? res.rows.map(d => `<button type="button" data-pick-doc="${d.id}" data-name="${esc(d.name)}">${esc(d.name)} <span style="color:var(--text-muted)">${esc([d.detail, d.locality].filter(Boolean).join(' · '))}</span></button>`).join('')
        : `<div style="padding:8px 10px;font-size:13px;color:var(--text-muted)">No doctor found</div>`;
      box.style.display = 'block';
    } catch (e) { box.style.display = 'none'; }
  }, 250);
}
async function saveCommission() {
  if (!isAdminUser()) return;
  const err = $id('cmm-error'), btn = $id('cmm-save');
  const fail = (m) => { err.textContent = m; err.style.display = 'block'; };
  err.style.display = 'none';
  const amount = $id('cmm-amount').value, date = $id('cmm-date').value, notes = $id('cmm-notes').value.trim(), file = $id('cmm-file').files[0];
  if (!cm.id && !cm.doctorId) return fail('Choose a doctor first.');
  if (amount === '' || Number(amount) < 0) return fail('Enter the amount paid.');
  if (!date) return fail('Choose the payment date.');
  btn.disabled = true; btn.textContent = 'Saving…';
  try {
    let evidence = {};
    if (file) { const up = await apiUpload(file); evidence = { evidence_url: up.url, evidence_type: up.type }; } // the photo/PDF is optional
    else if (cm.removeEvidence) evidence = { evidence_url: null };
    const body = { amount: Number(amount), payment_date: date, notes: notes || null, ...evidence };
    if (cm.id) await api(`/commission/${cm.id}`, { method: 'PUT', body: JSON.stringify(body) });
    else await api('/commission', { method: 'POST', body: JSON.stringify({ doctor_id: cm.doctorId, ...body }) });
    closeCommissionModal();
    if (cm.after === 'history') loadHistoryCommission(); else loadCommission(true);
  } catch (e) { fail(e.message); }
  finally { btn.disabled = false; btn.textContent = 'Save'; }
}
async function deleteCommission(id, after) {
  if (!isAdminUser()) return;
  if (!confirm('Delete this commission payment? Its evidence photo is deleted too.')) return;
  try { await api(`/commission/${id}`, { method: 'DELETE' }); if (after === 'history') loadHistoryCommission(); else loadCommission(true); }
  catch (e) { notify("Couldn't delete — " + e.message); }
}

// ===== CSV helper (shared by the new reports) =====
function downloadCsv(filename, head, rows) {
  const text = '\ufeff' + [head.map(csvCell).join(','), ...rows.map(r => r.map(csvCell).join(','))].join('\r\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

// ===== Reports → MR day times: when each MR started and ended each day =====
const rt = { rows: [], summary: null, loaded: false };
function initTimes() {
  if (!rt.loaded) {
    rt.loaded = true;
    fillSelect('rt-type', Object.entries(DAY_LABELS), 'All');
    quickTimesRange('week');
  } else loadDayTimes();
}
function quickTimesRange(q) {
  const r = q === 'today' ? [istDate(0), istDate(0)] : q === 'yesterday' ? [istDate(-1), istDate(-1)]
    : q === 'week' ? [istDate(-6), istDate(0)] : q === 'month' ? [monthRange(0)[0], istDate(0)] : monthRange(1);
  $id('rt-from').value = r[0]; $id('rt-to').value = r[1];
  document.querySelectorAll('.rtq').forEach(b => b.classList.toggle('active', b.dataset.q === q));
  loadDayTimes();
}
function timesQuery() {
  const v = (id) => $id(id).value.trim();
  return new URLSearchParams(Object.entries({ from: v('rt-from'), to: v('rt-to'), user_id: v('rt-mr'), day_type: v('rt-type') }).filter(([, x]) => x)).toString();
}
const wdLabel = (r) => (DAY_LABELS[r.day_type] || 'Field work') + (r.day_note ? ` (${r.day_note})` : '');
function rtEnded(r) {
  if (r.ended_at) return hm(r.ended_at);
  return r.work_date < istDate(0) ? 'Not ended' : 'Still working';
}
async function loadDayTimes() {
  const body = $id('rt-tbody');
  body.innerHTML = `<tr><td colspan="11" class="loading-row">Loading…</td></tr>`;
  try {
    const res = await api('/reports/day-times?' + timesQuery());
    rt.rows = res.rows; rt.summary = res.summary;
    const s = res.summary, stat = (n, l) => `<div class="rp-cardstat"><div class="n">${n}</div><div class="l">${l}</div></div>`;
    $id('rt-cards').innerHTML = stat(s.days, 'Days started') + stat(s.field_days, 'Field work days') + stat(s.days - s.field_days, 'Non-field days')
      + stat(s.avg_hours ? s.avg_hours.toFixed(1) + ' h' : '—', 'Average hours') + stat(s.not_ended, 'Days not ended');
    body.innerHTML = res.rows.length ? res.rows.map(r => `<tr>
        <td>${new Date(r.work_date + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}</td>
        <td><b>${esc(r.mr_name)}</b></td>
        <td>${esc(wdLabel(r))}</td>
        <td>${moodCell(r.mood, r.mood_note)}</td>
        <td>${checkCell(r.checklist, r.day_type)}</td>
        <td>${hm(r.started_at)} ${locLink(r.start_lat, r.start_lng)}</td>
        <td>${r.ended_at ? `${hm(r.ended_at)} ${locLink(r.end_lat, r.end_lng)}` : `<span style="color:${r.work_date < istDate(0) ? '#C0392B' : 'var(--text-muted)'}">${rtEnded(r)}</span>`}</td>
        <td>${dur(r.worked_minutes)}</td><td>${r.doctor_calls}</td><td>${r.chemist_calls}</td><td>${esc(r.areas || '—')}</td></tr>`).join('')
      : `<tr><td colspan="12" class="loading-row">No days started in this period.</td></tr>`;
    $id('rt-count').textContent = res.rows.length ? `${res.rows.length} day${res.rows.length === 1 ? '' : 's'}` : '';
  } catch (e) { body.innerHTML = `<tr><td colspan="9" class="loading-row">Couldn't load — ${esc(e.message)}</td></tr>`; }
}
function exportTimesCsv() {
  downloadCsv(`zivanta-mr-day-times-${$id('rt-from').value}_to_${$id('rt-to').value}.csv`,
    ['Date', 'MR', 'Type of day', 'Note', 'Feeling', 'Feeling message', 'Checklist (No answers)', 'Day started', 'Start location', 'Day ended', 'End location', 'Hours', 'Doctor calls', 'Chemist calls', 'Areas'],
    rt.rows.map(r => [r.work_date, r.mr_name, DAY_LABELS[r.day_type] || 'Field work', r.day_note, r.mood && MOODS[r.mood] ? MOODS[r.mood].label : '', r.mood_note, r.checklist ? (checkMissing(r.checklist).join(', ') || 'All yes') : '', hm(r.started_at), mapUrl(r.start_lat, r.start_lng), r.ended_at ? hm(r.ended_at) : rtEnded(r), mapUrl(r.end_lat, r.end_lng), r.worked_minutes == null ? '' : (r.worked_minutes / 60).toFixed(2), r.doctor_calls, r.chemist_calls, r.areas]));
}


// ===== Attendance → Start-day checklist: what each MR declared at Start Day, over time =====
const ck = { rows: [], people: [], loaded: false };
const CK_KEYS = [['helmet', 'Helmet'], ['icard', 'i-Card'], ['brochure', 'Brochure'], ['samples', 'Samples']];
async function initChecklist() {
  if (!ck.loaded) {
    ck.loaded = true;
    try { await ensureOptions(); } catch (e) { /* the filters still work without the list */ }
    fillSelect('ck-mr', ((rp.options || {}).mrs || []).map(u => [u.id, u.full_name]), 'All');
    quickChecklistRange('30');
  } else loadChecklist();
}
function quickChecklistRange(q) {
  const r = q === 'week' ? [istDate(-6), istDate(0)] : q === '30' ? [istDate(-29), istDate(0)] : q === '90' ? [istDate(-89), istDate(0)] : q === 'month' ? [monthRange(0)[0], istDate(0)] : monthRange(1);
  $id('ck-from').value = r[0]; $id('ck-to').value = r[1];
  document.querySelectorAll('.ckq').forEach(b => b.classList.toggle('active', b.dataset.q === q));
  loadChecklist();
}
const ckYN = (c, k) => !c ? '<span style="color:var(--text-muted)">—</span>' : c[k] === false ? '<b style="color:#C0392B">No</b>' : '<span style="color:#2E7D3A">Yes</span>';
const ckNo = (n) => n ? `<b style="color:#C0392B">${n}</b>` : '0';
async function loadChecklist() {
  const qs = new URLSearchParams(Object.entries({ from: $id('ck-from').value, to: $id('ck-to').value, user_id: $id('ck-mr').value }).filter(([, x]) => x)).toString();
  $id('ck-tbody').innerHTML = `<tr><td colspan="8" class="loading-row">Loading…</td></tr>`;
  try {
    const res = await api('/reports/checklist?' + qs);
    ck.rows = res.rows; ck.people = res.people;
    const s = res.summary, stat = (n, l) => `<div class="rp-cardstat"><div class="n">${n}</div><div class="l">${l}</div></div>`;
    const pct = s.answered ? Math.round(s.all_yes / s.answered * 100) : null;
    $id('ck-cards').innerHTML = stat(s.field_days, 'Field-work days') + stat(s.answered, 'Checklist answered') + stat(s.all_yes, 'All yes') + stat(s.with_no, 'Days with a "No"') + stat(s.not_reported, 'Not reported') + stat(pct === null ? '—' : pct + '%', 'All-yes rate');
    $id('ck-people').innerHTML = res.people.length ? res.people.map(m => `<tr><td><b>${esc(m.mr_name)}</b></td><td>${m.field_days}</td><td>${m.answered}</td><td>${m.all_yes}</td><td>${ckNo(m.with_no)}</td><td>${m.not_reported || 0}</td>
      <td>${m.answered ? Math.round(m.all_yes / m.answered * 100) + '%' : '—'}</td><td>${ckNo(m.no_helmet)}</td><td>${ckNo(m.no_icard)}</td><td>${ckNo(m.no_brochure)}</td><td>${ckNo(m.no_samples)}</td><td>${m.last_no_date ? dmy(m.last_no_date) : '—'}</td></tr>`).join('')
      : `<tr><td colspan="12" class="loading-row">No field-work days in this period.</td></tr>`;
    const only = $id('ck-only').value;
    const rows = res.rows.filter(r => only === 'no' ? checkMissing(r.checklist).length : only === 'none' ? !r.checklist : true);
    $id('ck-tbody').innerHTML = rows.length ? rows.map(r => `<tr><td>${new Date(r.work_date + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}</td><td><b>${esc(r.mr_name)}</b></td><td>${hm(r.started_at)}</td>
      <td>${ckYN(r.checklist, 'helmet')}</td><td>${ckYN(r.checklist, 'icard')}</td><td>${ckYN(r.checklist, 'brochure')}</td><td>${ckYN(r.checklist, 'samples')}</td><td>${checkCell(r.checklist, 'field_work').replace('✔ All', '✔ All yes')}${r.checklist ? '' : ' not reported'}</td></tr>`).join('')
      : `<tr><td colspan="8" class="loading-row">Nothing for this selection.</td></tr>`;
    $id('ck-count').textContent = `${rows.length} day${rows.length === 1 ? '' : 's'}`;
  } catch (e) { $id('ck-tbody').innerHTML = `<tr><td colspan="8" class="loading-row">Couldn't load — ${esc(e.message)}</td></tr>`; }
}
function exportChecklistCsv() {
  downloadCsv(`zivanta-start-day-checklist-${istDate(0)}.csv`,
    ['Date', 'MR', 'Day started', 'Helmet', 'i-Card', 'Brochure', 'Samples', 'Result'],
    ck.rows.map(r => [r.work_date, r.mr_name, hm(r.started_at), ...CK_KEYS.map(([k]) => r.checklist ? (r.checklist[k] === false ? 'No' : 'Yes') : 'Not reported'), r.checklist ? (checkMissing(r.checklist).length ? 'Missing: ' + checkMissing(r.checklist).join(', ') : 'All yes') : 'Not reported']));
}


// ===== Home → Call-day plan: RX and Potential doctors due a call (from the MR-call days), with remind / hand-over =====
// A period can be a day, a week, the rest of the month, the next 2-3 weeks, next month or any dates (up to 92 days), so the coming weeks can be handed to the MRs in one go.
const cd = { rows: [], sel: new Set(), loaded: false };
const cdAdd = (ymd, n) => new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10) + n)).toISOString().slice(0, 10);
function cdPeriod() {
  const v = $id('cd-range').value, t = istDate(0), dow = new Date(t + 'T12:00:00Z').getUTCDay();
  const eom = new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7), 0)).toISOString().slice(0, 10);
  const nm1 = new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7), 1)).toISOString().slice(0, 10), nm2 = new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7) + 1, 0)).toISOString().slice(0, 10);
  return v === 'today' ? [t, t] : v === 'two' ? [t, cdAdd(t, 1)] : v === 'week' ? [t, cdAdd(t, dow === 0 ? 0 : 7 - dow)]
    : v === 'n7' ? [t, cdAdd(t, 6)] : v === 'n14' ? [t, cdAdd(t, 13)] : v === 'n21' ? [t, cdAdd(t, 20)] : v === 'month' ? [t, eom] : v === 'nextmonth' ? [nm1, nm2]
    : [$id('cd-from').value || t, $id('cd-to').value || cdAdd($id('cd-from').value || t, 6)];
}
function cdRangeChanged() {
  const custom = $id('cd-range').value === 'custom';
  $id('cd-from-f').style.display = custom ? '' : 'none'; $id('cd-to-f').style.display = custom ? '' : 'none';
  if (custom && !$id('cd-from').value) { $id('cd-from').value = istDate(0); $id('cd-to').value = cdAdd(istDate(0), 20); }
  $id('cd-group').value = ['today', 'two'].includes($id('cd-range').value) ? 'date' : 'doctor';
  loadCallDays();
}
async function initCallDays() {
  if (!cd.loaded) {
    cd.loaded = true;
    try { await ensureOptions(); } catch (e) { /* the filters still work without the list */ }
    const mrs = ((rp.options || {}).mrs || []).filter(u => u.active !== false);
    fillSelect('cd-mr', mrs.map(u => [u.id, u.full_name]), 'All MRs');
    fillSelect('cd-give', mrs.map(u => [u.id, u.full_name]), 'Plan for another MR…');
  }
  loadCallDays();
}
async function loadCallDays() {
  $id('cd-tbody').innerHTML = `<tr><td colspan="9" class="loading-row">Loading…</td></tr>`;
  try {
    const [from, to] = cdPeriod();
    const qs = new URLSearchParams({ from, to, scope: 'team' });
    if ($id('cd-mr').value) qs.set('mr_id', $id('cd-mr').value);
    const res = await api('/wall?' + qs.toString());
    cd.rows = [];
    (res.calls || []).forEach(day => day.doctors.forEach(d => cd.rows.push({ ...d, date: day.date })));
    cd.sel = new Set();
    renderCallDays();
  } catch (e) { $id('cd-tbody').innerHTML = `<tr><td colspan="9" class="loading-row">Couldn't load — ${esc(e.message)}</td></tr>`; }
}
// one display item per doctor (all their call days in the period) or one per doctor and date
function cdItems() {
  const byDoc = $id('cd-group').value === 'doctor', m = new Map();
  cd.rows.forEach(r => {
    const key = byDoc ? 'd' + r.id : r.date + '|' + r.id;
    if (!m.has(key)) m.set(key, { key, id: r.id, name: r.name, locality: r.locality, rx_status: r.rx_status, owner_id: r.owner_id, owner_name: r.owner_name, dates: [] });
    m.get(key).dates.push({ date: r.date, from: r.from, to: r.to, done: !!r.done });
  });
  const show = $id('cd-show').value, rx = $id('cd-rx').value;
  m.forEach(it => it.dates.sort((a, b) => a.date.localeCompare(b.date)));
  return [...m.values()].filter(it => (!rx || it.rx_status === rx) && (!show || (show === 'done' ? it.dates.every(x => x.done) : it.dates.some(x => !x.done))))
    .sort((a, b) => String(a.owner_name).localeCompare(String(b.owner_name)) || String(a.name).localeCompare(String(b.name)) || a.dates[0].date.localeCompare(b.dates[0].date));
}
const cdDmy = (d) => new Date(d + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
function renderCallDays() {
  const items = cdItems(), all = cd.rows, admin = isAdminUser();
  const rx = $id('cd-rx').value, base = all.filter(r => !rx || r.rx_status === rx);
  const stat = (n, l) => `<div class="rp-cardstat"><div class="n">${n}</div><div class="l">${l}</div></div>`;
  $id('cd-cards').innerHTML = stat(new Set(base.map(r => r.id)).size, 'Doctors') + stat(base.length, 'Calls due') + stat(base.filter(r => r.done).length, 'Called') + stat(base.filter(r => !r.done).length, 'Not called yet') + stat(new Set(base.map(r => r.owner_id)).size, 'MRs involved');
  $id('cd-bar').style.display = admin && items.length ? '' : 'none';
  $id('cd-tbody').innerHTML = items.length ? items.map(it => {
    const total = it.dates.length, done = it.dates.filter(x => x.done).length;
    const wins = [...new Set(it.dates.map(x => x.from || x.to ? (x.from || '') + ' – ' + (x.to || '') : 'Any time'))];
    const status = total === 1 ? (done ? '<span style="color:#2E7D3A;font-weight:700">✔ Called</span>' : '<span style="color:#C0392B;font-weight:700">Not yet</span>')
      : `<span style="font-weight:700;color:${done === total ? '#2E7D3A' : done ? '#8A5A00' : '#C0392B'}">${done} of ${total} called</span>`;
    return `<tr>
      <td>${admin ? `<input type="checkbox" class="cd-chk" ${cd.sel.has(it.key) ? 'checked' : ''} onchange="cdToggle('${it.key}', this.checked)">` : ''}</td>
      <td><b>${esc(it.owner_name || '—')}</b></td>
      <td><a href="#" data-hist="doctor:${it.id}">${esc(it.name)}</a></td>
      <td>${rxTag(it.rx_status)}</td><td>${esc(it.locality || '—')}</td>
      <td class="wrap">${it.dates.map(x => `<span class="cd-date${x.done ? ' done' : ''}">${cdDmy(x.date)}${x.done ? ' ✔' : ''}</span>`).join(' ')}</td>
      <td>${esc(wins.join(', '))}</td><td>${status}</td>
      <td>${admin ? `<a href="#" onclick="openRecordEditor('doctor', ${it.id}, 'calldays'); return false;">Edit call days</a><br><a href="#" onclick="openOwnerPicker('doctor', ${it.id}); return false;">Change owner</a>` : ''}</td></tr>`;
  }).join('') : `<tr><td colspan="9" class="loading-row">${all.length ? 'Nothing matches these choices.' : 'No RX or Potential doctors have a call day in this period.'}</td></tr>`;
  $id('cd-count').textContent = items.length ? `${items.length} ${$id('cd-group').value === 'doctor' ? 'doctor' : 'row'}${items.length === 1 ? '' : 's'}` : '';
  cdSelUi();
}
function cdToggle(k, on) { if (on) cd.sel.add(k); else cd.sel.delete(k); cdSelUi(); }
function cdSelect(mode) {
  cd.sel = new Set(mode === 'open' ? cdItems().filter(it => it.dates.some(x => !x.done)).map(it => it.key) : []);
  renderCallDays();
}
function cdSelUi() { const n = cd.sel.size; $id('cd-selcount').textContent = `${n} selected`; $id('cd-remind').disabled = !n; $id('cd-giveGo').disabled = !n; }
// one task per doctor: it lists the call days still to do (days already called are left out)
function cdLine(it, extra) {
  const todo = it.dates.filter(x => !x.done).map(x => x.date), days = (todo.length ? todo : it.dates.map(x => x.date)).map(d => new Date(d + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }));
  return `Call ${it.name}${it.locality ? ' – ' + it.locality : ''} (${days.length > 1 ? 'call days: ' : 'call day '}${days.join(', ')})${extra || ''}`;
}
async function cdSend(groups, doneText) {                     // groups: Map(user_id -> [lines])
  let n = 0;
  for (const [uid, lines] of groups) {
    for (let i = 0; i < lines.length; i += 40) { await api('/wall/tasks/bulk', { method: 'POST', body: JSON.stringify({ user_id: uid, text: lines.slice(i, i + 40).join('\n') }) }); }
    n += lines.length;
  }
  notify(`${doneText}: ${n} task${n === 1 ? '' : 's'} sent.`);
  cd.sel = new Set(); renderCallDays();
}
async function cdRemind() {
  const picked = cdItems().filter(it => cd.sel.has(it.key) && it.owner_id), g = new Map();
  picked.forEach(it => { if (!g.has(it.owner_id)) g.set(it.owner_id, []); g.get(it.owner_id).push(cdLine(it)); });
  if (!g.size) return;
  try { await cdSend(g, 'Reminder sent to ' + g.size + ' MR' + (g.size === 1 ? '' : 's')); } catch (e) { notify("Couldn't send — " + e.message); }
}
// Give calls to another MR as real planned calls: they appear on that MR's Wall and plan for each call day, with a notification
async function cdGive() {
  const to = Number($id('cd-give').value);
  if (!to) return notify('Choose the MR to give these calls to.');
  const picked = cdItems().filter(it => cd.sel.has(it.key)), today = istDate(0);
  if (!picked.length) return;
  let made = 0, skipped = 0;
  try {
    for (const it of picked) {
      const dates = it.dates.filter(x => !x.done && x.date >= today).map(x => x.date);
      if (!dates.length) { skipped++; continue; }
      for (let i = 0; i < dates.length; i += 31) { const r = await api('/plan', { method: 'POST', body: JSON.stringify({ items: [{ entity_type: 'doctor', entity_id: it.id }], dates: dates.slice(i, i + 31), user_id: to }) }); made += r.added; }
    }
    notify(`Planned ${made} call${made === 1 ? '' : 's'} for ${$id('cd-give').selectedOptions[0].textContent}${skipped ? ` (${skipped} doctor${skipped === 1 ? ' has' : 's have'} no upcoming call day left)` : ''}.`);
    cd.sel = new Set(); renderCallDays();
  } catch (e) { notify("Couldn't plan — " + e.message); }
}

// ===== Home → Planned calls: dated calls per MR (plan the coming weeks, hand over, move, called / missed) =====
const pl = { rows: [], loaded: false, picked: [] };
function plPeriod() {
  const v = $id('pl-range').value, t = istDate(0), dow = new Date(t + 'T12:00:00Z').getUTCDay();
  const eom = new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7), 0)).toISOString().slice(0, 10);
  const nm1 = new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7), 1)).toISOString().slice(0, 10), nm2 = new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7) + 1, 0)).toISOString().slice(0, 10);
  return v === 'today' ? [t, t] : v === 'week' ? [t, cdAdd(t, dow === 0 ? 0 : 7 - dow)] : v === 'n7' ? [t, cdAdd(t, 6)] : v === 'n14' ? [t, cdAdd(t, 13)] : v === 'n21' ? [t, cdAdd(t, 20)]
    : v === 'month' ? [t, eom] : v === 'nextmonth' ? [nm1, nm2] : v === 'past7' ? [cdAdd(t, -7), cdAdd(t, -1)] : [$id('pl-from').value || t, $id('pl-to').value || cdAdd($id('pl-from').value || t, 20)];
}
function plRangeChanged() {
  const custom = $id('pl-range').value === 'custom';
  $id('pl-from-f').style.display = custom ? '' : 'none'; $id('pl-to-f').style.display = custom ? '' : 'none';
  if (custom && !$id('pl-from').value) { $id('pl-from').value = istDate(0); $id('pl-to').value = cdAdd(istDate(0), 20); }
  loadPlanCalls();
}
async function initPlanCalls() {
  if (!pl.loaded) {
    pl.loaded = true;
    try { await ensureOptions(); } catch (e) { /* the filters still work without the list */ }
    const mrs = ((rp.options || {}).mrs || []).filter(u => u.active !== false);
    fillSelect('pl-mr', mrs.map(u => [u.id, u.full_name]), 'Choose the MR…');
    fillSelect('pl-filter-mr', mrs.map(u => [u.id, u.full_name]), 'All MRs');
    $id('pl-date').value = cdAdd(istDate(0), 1); $id('pl-date').min = istDate(0);
  }
  loadPlanCalls(); plPickedUi();
}
async function loadPlanCalls() {
  $id('pl-tbody').innerHTML = `<tr><td colspan="7" class="loading-row">Loading…</td></tr>`;
  try {
    const [from, to] = plPeriod(), mr = $id('pl-filter-mr').value;
    const res = await api(`/plan?from=${from}&to=${to}&${mr ? 'user_id=' + mr : 'all=1'}`);
    pl.rows = res.rows; renderPlanCalls();
  } catch (e) { $id('pl-tbody').innerHTML = `<tr><td colspan="7" class="loading-row">Couldn't load — ${esc(e.message)}</td></tr>`; }
}
const plStatus = (r) => r.done ? 'done' : r.plan_date < istDate(0) ? 'missed' : 'planned';
function renderPlanCalls() {
  const show = $id('pl-show').value, all = pl.rows, rows = all.filter(r => !show || plStatus(r) === show), admin = isAdminUser();
  const stat = (n, l) => `<div class="rp-cardstat"><div class="n">${n}</div><div class="l">${l}</div></div>`;
  $id('pl-cards').innerHTML = stat(all.length, 'Planned calls') + stat(all.filter(r => r.done).length, 'Called') + stat(all.filter(r => plStatus(r) === 'planned').length, 'Still to call') + stat(all.filter(r => plStatus(r) === 'missed').length, 'Missed') + stat(new Set(all.map(r => r.user_id)).size, 'MRs');
  const colour = { done: '#2E7D3A', missed: '#C0392B', planned: '#8A5A00' }, word = { done: '✔ Called', missed: 'Missed', planned: 'To call' };
  $id('pl-tbody').innerHTML = rows.length ? rows.map(r => {
    const st = plStatus(r), by = r.handed_from_name ? `Handed over by ${esc(r.handed_from_name)}` : r.assigned_by_name ? esc(r.assigned_by_name) : esc(r.mr_name) + ' (self)';
    return `<tr><td>${esc(cdDmy(r.plan_date))}</td><td><b>${esc(r.mr_name)}</b></td><td><a href="#" data-hist="${r.entity_type}:${r.entity_id}">${esc(r.name)}</a>${r.rx_status ? ' ' + rxTag(r.rx_status) : ''}</td><td>${esc(r.locality || '—')}</td>
      <td><span style="font-weight:700;color:${colour[st]}">${word[st]}</span></td><td>${by}</td>
      <td>${admin && st !== 'done' ? `${st === 'planned' ? `<a href="#" onclick="plHand(${r.id}); return false;">Hand over</a> · <a href="#" onclick="plMove(${r.id}); return false;">Move</a> · ` : ''}<a href="#" onclick="plRemove(${r.id}); return false;">Remove</a>` : ''}</td></tr>`;
  }).join('') : `<tr><td colspan="7" class="loading-row">${all.length ? 'Nothing matches these choices.' : 'No calls are planned in this period. Use the box above, or the Call-day plan, to plan some.'}</td></tr>`;
  $id('pl-count').textContent = rows.length ? `${rows.length} call${rows.length === 1 ? '' : 's'}` : '';
}
async function plRemove(id) { if (!confirm('Remove this planned call?')) return; try { await api('/plan/' + id, { method: 'DELETE' }); loadPlanCalls(); } catch (e) { notify(e.message); } }
// a small dialog (same look as Change owner) for Hand over / Move
function plDialog(title, intro, bodyHtml, go) {
  const old = $id('own-modal'); if (old) old.remove();
  const el = document.createElement('div'); el.id = 'own-modal'; el.className = 'own-modal';
  el.innerHTML = `<div class="own-card"><h3>${esc(title)}</h3><div style="font-size:13px;color:var(--text-muted);margin-bottom:8px">${esc(intro)}</div>${bodyHtml}<div class="own-msg" id="own-msg"></div>
    <div class="own-actions"><button class="ua-btn" onclick="$id('own-modal').remove()">Cancel</button><button class="primary ua-btn" id="own-go">Save</button></div></div>`;
  el.addEventListener('click', (e) => { if (e.target === el) el.remove(); });
  document.body.appendChild(el);
  $id('own-go').onclick = async () => { const b = $id('own-go'); b.disabled = true; try { await go(); $id('own-modal').remove(); loadPlanCalls(); } catch (e) { $id('own-msg').textContent = e.message || 'Could not save'; b.disabled = false; } };
}
function plHand(id) {
  const r = pl.rows.find(x => x.id === id); if (!r) return;
  const mrs = ((rp.options || {}).mrs || []).filter(u => u.active !== false && u.id !== r.user_id);
  plDialog('Hand over', `${r.name} · ${cdDmy(r.plan_date)} · now with ${r.mr_name}`, `<div class="field"><label>Hand over to</label><select id="pl-h-sel">${mrs.map(u => `<option value="${u.id}">${esc(u.full_name)}</option>`).join('')}</select></div>`,
    async () => { await api('/plan/' + id, { method: 'PUT', body: JSON.stringify({ user_id: Number($id('pl-h-sel').value) }) }); notify('Handed over'); });
}
function plMove(id) {
  const r = pl.rows.find(x => x.id === id); if (!r) return;
  plDialog('Move to another day', `${r.name} · ${r.mr_name} · now ${cdDmy(r.plan_date)}`, `<div class="field"><label>New date</label><input type="date" id="pl-m-date" min="${istDate(0)}" value="${r.plan_date}"></div>`,
    async () => { const d = $id('pl-m-date').value; if (!d) throw new Error('Choose a date.'); await api('/plan/' + id, { method: 'PUT', body: JSON.stringify({ plan_date: d }) }); notify('Moved'); });
}
// choosing the doctors / chemists to plan
let plTimer;
function plSearch() {
  clearTimeout(plTimer);
  plTimer = setTimeout(async () => {
    const q = $id('pl-q').value.trim(), box = $id('pl-res');
    if (q.length < 2) { box.innerHTML = ''; return; }
    try {
      const [d, c] = await Promise.all(['doctor', 'chemist'].map(t => api(`/reports/records?q=${encodeURIComponent(q)}&type=${t}&limit=6`).then(r => r.rows.map(x => ({ ...x, entity_type: t })))));
      const rows = [...d, ...c];
      box.innerHTML = rows.length ? rows.map(r => `<div class="rec-li pick" onclick="plPick('${r.entity_type}', ${r.id}, '${esc(String(r.name).replace(/'/g, ''))}')"><span>${esc(r.name)}${r.locality ? ' · ' + esc(r.locality) : ''} <span style="color:var(--text-muted)">(${r.entity_type})</span></span><span class="rp-tag">Add</span></div>`).join('') : '<div class="rec-li" style="color:var(--text-muted)">No match</div>';
    } catch (e) { box.innerHTML = `<div class="rec-li" style="color:#C0392B">${esc(e.message)}</div>`; }
  }, 250);
}
function plPick(type, id, name) { if (!pl.picked.some(x => x.type === type && x.id === id)) pl.picked.push({ type, id, name }); $id('pl-q').value = ''; $id('pl-res').innerHTML = ''; plPickedUi(); }
function plUnpick(i) { pl.picked.splice(i, 1); plPickedUi(); }
function plPickedUi() {
  $id('pl-picked').innerHTML = pl.picked.length ? pl.picked.map((x, i) => `<span class="cd-date">${esc(x.name)} <a href="#" onclick="plUnpick(${i}); return false;" title="Remove">✕</a></span>`).join(' ') : '<span style="font-size:12px;color:var(--text-muted)">Nobody chosen yet.</span>';
}
async function plSave() {
  const mr = Number($id('pl-mr').value), d = $id('pl-date').value, n = Number($id('pl-rep').value) || 1;
  if (!mr) return notify('Choose the MR.');
  if (!d) return notify('Choose the first day.');
  if (!pl.picked.length) return notify('Add at least one doctor or chemist.');
  const dates = Array.from({ length: n }, (_, i) => cdAdd(d, 7 * i)), btn = $id('pl-save'); btn.disabled = true;
  try {
    let added = 0, had = 0;
    for (let i = 0; i < pl.picked.length; i += 50) { const r = await api('/plan', { method: 'POST', body: JSON.stringify({ items: pl.picked.slice(i, i + 50).map(x => ({ entity_type: x.type, entity_id: x.id })), dates, user_id: mr }) }); added += r.added; had += r.already_planned; }
    notify(`Planned ${added} call${added === 1 ? '' : 's'}${had ? ` (${had} already planned)` : ''}. The MR has been told.`);
    pl.picked = []; plPickedUi(); $id('pl-range').value = 'n21'; loadPlanCalls();
  } catch (e) { notify("Couldn't plan — " + e.message); } finally { btn.disabled = false; }
}

// ===== Coverage: neglected vs over-visited doctors and chemists =====
const cv = { rows: [], total: 0, summary: null, byRx: [], owners: [], threshold: 4, sort: 'priority', nv: '', att: '', focus: '', loading: false, ready: false };
async function initCoverage() {
  if (!cv.ready) {
    cv.ready = true;
    try {
      const o = rp.options || (rp.options = await api('/reports/filters'));
      fillSelect('cv-mr', o.mrs.map(m => [m.id, m.full_name]), 'Any MR');
      fillSelect('cv-owner', o.mrs.map(m => [m.id, m.full_name]), 'Any owner');
      fillCityCluster('cv'); fillDatalist('cv-area-list', o.areas);
    } catch (e) { /* the filters that need lists simply stay empty */ }
  }
  loadCoverage(true);
}
function cvParams(extra = {}) {
  const v = (id) => $id(id).value.trim();
  const p = { type: v('cv-type'), city: v('cv-city'), area: v('cv-area'), rx_status: v('cv-rx'), core_status: v('cv-core'),
    min_rating: v('cv-rating'), period_days: v('cv-period'), user_id: v('cv-mr'), owner_id: v('cv-owner'), meet: v('cv-meet'), q: v('cv-q'), not_visited: cv.nv, attention: cv.att, focus: cv.focus, sort: cv.sort, ...extra };
  return new URLSearchParams(Object.entries(p).filter(([, x]) => x !== '' && x != null)).toString();
}
function cvChips() {
  document.querySelectorAll('.cvq').forEach(b => b.classList.toggle('active', b.dataset.nv === cv.nv));
  document.querySelectorAll('.cvs').forEach(b => b.classList.toggle('active', b.dataset.sort === cv.sort));
  document.querySelectorAll('.cva').forEach(b => b.classList.toggle('active', b.dataset.att === cv.att));
}
function cvSetNotVisited(nv) { cv.nv = (cv.nv === nv ? '' : nv); cv.focus = ''; cvChips(); loadCoverage(true); }
// a number box lists exactly what it counts; click it again to clear
const CV_FOCUS_TITLES = { never: 'Never called', rx_due: 'RX doctors due for a call', pot_due: 'Potential follow-ups due', no_mobile: 'Doctors with no mobile', rx_no_chemist: 'RX doctors with no chemist', mgr_due: 'RX / Potential doctors due a manager call' };
function cvSetFocus(f) { cv.focus = (cv.focus === f ? '' : f); cv.nv = ''; cv.att = ''; if (cv.focus) { $id('cv-rx').value = ''; } cvChips(); loadCoverage(true); }
function cvClearAll() { cv.nv = ''; cv.att = ''; cv.focus = ''; cvChips(); loadCoverage(true); }
function cvSetSort(s2) { cv.sort = s2; cvChips(); loadCoverage(true); }
function cvSetAttention(a) { cv.att = (cv.att === a ? '' : a); cv.focus = ''; cvChips(); loadCoverage(true); }
function cvSetOwner(id) { $id('cv-owner').value = String(id || ''); loadCoverage(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }
function cvReset() {
  ['cv-city', 'cv-area', 'cv-rx', 'cv-core', 'cv-rating', 'cv-mr', 'cv-owner', 'cv-meet', 'cv-q'].forEach(id => { $id(id).value = ''; });
  $id('cv-type').value = 'doctor'; $id('cv-period').value = '30';
  cv.nv = ''; cv.att = ''; cv.focus = ''; cv.sort = 'priority'; cvChips(); loadCoverage(true);
}
// If you click another filter while one is loading, the newest choice is loaded next
// (it is never silently dropped).
async function loadCoverage(reset) {
  if (cv.busy) { if (reset) cv.again = true; return cv.busy; }
  cv.busy = (async () => {
    try {
      let first = reset;
      do { cv.again = false; await cvFetch(first); first = true; } while (cv.again);
    } finally { cv.busy = null; }
  })();
  return cv.busy;
}
async function cvFetch(reset) {
  const body = $id('cv-tbody');
  if (reset) { cv.rows = []; body.innerHTML = `<tr><td colspan="11" class="loading-row">Loading…</td></tr>`; }
  try {
    const res = await api('/reports/coverage?' + cvParams({ limit: 100, offset: cv.rows.length }));
    cv.rows = cv.rows.concat(res.rows); cv.total = res.total; cv.summary = res.summary; cv.threshold = res.frequent_threshold; cv.period = res.period_days;
    cv.byRx = res.by_rx || []; cv.owners = res.owners || [];
    renderCoverage();
  } catch (e) { body.innerHTML = `<tr><td colspan="11" class="loading-row">Couldn't load — ${esc(e.message)}</td></tr>`; }
}
// 'did not meet' / 'met the assistant' are tracked but never counted as a call
function notMetLine(r, period) {
  const nm = Number(period ? r.not_met_period : r.not_met_total) || 0, as = Number(period ? r.assistant_period : r.assistant_total) || 0;
  return nm || as ? `<br><span style="font-size:11px;color:var(--text-muted)">${nm ? `✖ not met ${nm}` : ''}${nm && as ? ' · ' : ''}${as ? `👥 assistant ${as}` : ''}</span>` : '';
}
function cvRowHtml(r) {
  const often = r.period_visits >= cv.threshold, d = r.days_since;
  const ago = r.last_visit_at
    ? `${dmy(r.last_visit_at)}<br><span class="cv-ago ${d >= 30 ? 'bad' : d >= 14 ? 'warn' : 'ok'}">${d === 0 ? 'today' : `${d} day${d === 1 ? '' : 's'} ago`}</span>`
    : `<span class="cv-ago bad">Never visited</span>`;
  const tags = [r.rx_status ? `${rxTag(r.rx_status)}` : '', r.core_status ? `<span class="rp-tag">${r.core_status === 'CORE' ? 'Core' : 'Non-core'}</span>` : ''].join(' ');
  const gaps = [r.entity_type === 'doctor' && !r.has_mobile ? '<span class="rp-tag often">📵 no mobile</span>' : '', r.rx_status === 'RX' && !r.chem_links ? '<span class="rp-tag often">🔗 no chemist</span>' : ''].join(' ');
  return `<tr>
    <td class="wrap">${ownerChip(r.added_by_name)}<b>${recLink(r.entity_type, r.id, r.name)}</b><br><span style="color:var(--text-muted);font-size:12px">${r.entity_type === 'doctor' ? esc(r.detail || 'Doctor') : 'Chemist' + (r.detail ? ' · ' + esc(r.detail) : '')}</span></td>
    <td>${tags || '—'}${r.commission_type ? `<br><span style="font-size:11px;color:var(--text-muted)">${esc(commissionLabel(r.commission_type))}</span>` : ''}</td>
    <td class="wrap">${r.attention ? `<span class="cv-ago bad" style="white-space:normal">${esc(r.attention)}</span>` : '<span class="cv-ago ok">On track</span>'}${gaps ? `<br>${gaps}` : ''}${r.is_major ? `<br><span class="cv-mgr${r.mgr_due ? ' due' : ''}">🧑‍💼 ${r.last_mgr_at ? `Manager: ${esc(dmy(r.last_mgr_at))} (${r.mgr_days_since}d)${r.last_mgr_name ? ' · ' + esc(r.last_mgr_name) : ''}` : 'No manager call yet'}${r.mgr_due ? ' — due' : ''}</span><br><span class="cv-ago" style="font-size:11px">${r.mgr_period || 0} in ${(cv.period || 90)} days · ${r.mgr_total || 0} total${(r.mgr_recent || []).length > 1 ? ' · earlier: ' + r.mgr_recent.slice(1).map(m => esc(dmy(m.at)) + (m.manager ? ' (' + esc(m.manager) + ')' : '')).join(', ') : ''}</span>` : ''}</td>
    <td>${stars(r.rating)}</td>
    <td class="wrap">${esc(r.locality || '—')}</td>
    <td><b>${r.period_visits}</b>${often ? '<span class="rp-tag often">Visited often</span>' : ''}${notMetLine(r, true)}</td>
    <td>${r.total_visits}${notMetLine(r, false)}</td><td>${ago}</td><td>${r.days_since == null ? '<span class="cv-ago bad">—</span>' : `<b class="cv-ago ${d >= 30 ? 'bad' : d >= 14 ? 'warn' : 'ok'}" style="font-size:15px">${d}</b>`}</td><td>${esc(r.last_mr || '—')}</td>
    <td><a href="#" data-hist="${r.entity_type}:${r.id}">View history</a><br><a href="#" onclick="openOwnerPicker('${r.entity_type}', ${r.id}); return false;">Change owner</a></td></tr>`;
}
function renderCoverage() {
  const s = cv.summary, n = cv.period || 30;
  $id('cv-period-th').textContent = `Met visits (${n} days)`;
  // every number box is a filter: it lists exactly the records it counts. The numbers always cover ALL records in scope (not just the 100 on screen).
  const card = (v, l, on, key) => `<div class="rp-cardstat${on ? ' click' : ''}${key && key === cv.active ? ' sel' : ''}"${on ? ` onclick="${on}" title="Click to list these (click again to clear)"` : ''}><div class="n">${v}</div><div class="l">${l}</div></div>`;
  const rxRow = cv.byRx.find(x => x.rx_status === 'RX'), potRow = cv.byRx.find(x => x.rx_status === 'POTENTIAL');
  cv.active = cv.focus || (cv.att ? 'att' : cv.nv ? 'nv' + cv.nv : '');
  $id('cv-cards').innerHTML = card(s.attention, '⚠ Need attention', `cvSetAttention('1')`, 'att')
    + card(s.total, 'All in scope', 'cvClearAll()', '')
    + card(s.never, 'Never called', `cvSetFocus('never')`, 'never')
    + card(`${rxRow ? rxRow.attention : 0} / ${rxRow ? rxRow.total : 0}`, 'RX doctors to call', `cvSetFocus('rx_due')`, 'rx_due') + card(`${potRow ? potRow.attention : 0} / ${potRow ? potRow.total : 0}`, 'Potential follow-ups due', `cvSetFocus('pot_due')`, 'pot_due')
    + card(`${s.mgr_due} / ${s.majors}`, `RX / Potential doctors due a manager call (${s.mgr_days || 60}+ days)`, `cvSetFocus('mgr_due')`, 'mgr_due') + card(s.mgr_calls, `Manager calls (${n} days)`)
    + card(s.not_visited[14], 'Not called 14+ days', `cvSetNotVisited('14')`, 'nv14') + card(s.not_visited[30], '30+ days', `cvSetNotVisited('30')`, 'nv30')
    + card(s.no_mobile, 'Doctors with no mobile', `cvSetFocus('no_mobile')`, 'no_mobile') + card(s.rx_no_chemist, 'RX with no chemist', `cvSetFocus('rx_no_chemist')`, 'rx_no_chemist')
    + card(s.avg_period_visits, `Average calls (${n} days)`) + card(s.max_period_visits, 'Most calls to one');
  const fl = CV_FOCUS_TITLES[cv.focus] || (cv.att ? 'Needs attention (going cold)' : '') || (cv.nv ? `Not called for ${cv.nv}+ days` : '');
  $id('cv-count-note') && ($id('cv-count-note').innerHTML = fl ? `Showing: <b>${fl}</b> · <a href="#" onclick="cvClearAll();return false">clear</a>` : '');
  // the MR scorecard and the RX split
  const own = cv.owners.filter(o => o.owner_id);
  $id('cv-owners-panel').style.display = own.length ? '' : 'none';
  $id('cv-owners').innerHTML = own.map(o => `<tr><td><a href="#" onclick="cvSetOwner(${o.owner_id}); return false;"><b>${esc(o.owner_name || 'Unknown')}</b></a></td><td>${o.total}</td>
    <td><b class="${o.attention ? 'cv-ago bad' : ''}">${o.attention}</b></td><td>${o.rx_attention}</td><td>${o.never}</td><td>${o.data_gaps}</td></tr>`).join('');
  $id('cv-rx-split').innerHTML = cv.byRx.map(x => `<span class="rp-tag ${rxCls(x.rx_status)}">${RX_LABEL[x.rx_status] || x.rx_status}: ${x.total} doctors · ${x.attention} need attention · ${x.never} never called</span>`).join('');
  $id('cv-tbody').innerHTML = cv.rows.length ? cv.rows.map(cvRowHtml).join('') : `<tr><td colspan="11" class="loading-row">Nothing matches these filters.</td></tr>`;
  $id('cv-count').textContent = cv.total ? `Showing ${cv.rows.length} of ${cv.total}` : '';
  $id('cv-more').style.display = cv.rows.length < cv.total ? '' : 'none';
}
// A plain-text summary of what the current filters show: per MR, every doctor/chemist who needs a call and why (all of them, one per line, no numbering)
async function cvFetchAll(over) {
  let all = [], total = 0, first = null;
  do {
    const res = await api('/reports/coverage?' + cvParams({ limit: 500, offset: all.length, ...over }));
    if (!first) first = res;
    total = res.total; all = all.concat(res.rows);
    if (!res.rows.length) break;
  } while (all.length < total);
  return { rows: all, total, summary: first.summary };
}
async function copyCoverageSummary() {
  const btn = $id('cv-wa'); const old = btn.textContent; btn.disabled = true; btn.textContent = 'Preparing…';
  try {
    const res = await cvFetchAll({ attention: '1', focus: '', sort: 'priority', not_visited: '' });
    if (!res.rows.length) return notify('Nobody needs attention for this selection. ✅');
    const by = new Map();
    res.rows.forEach(r => { const o = r.added_by_name || 'No owner'; if (!by.has(o)) by.set(o, []); by.get(o).push(r); });
    const lines = [`Zivanta – doctors who need a call (${dmy(new Date().toISOString())})`, `${res.summary.attention} need attention · ${res.summary.never} never called`];
    [...by.entries()].sort((a, b) => b[1].length - a[1].length).forEach(([owner, rows]) => {
      lines.push('', `${owner} – ${rows.length} to call`);
      rows.forEach(r => lines.push(`${r.name}${r.locality ? ' – ' + r.locality : ''} [${RX_LABEL[r.rx_status] || 'Chemist'}] – ${r.attention}`));
    });
    try {                                                              // major doctors who have not had a manager call lately
      const mg = await cvFetchAll({ attention: '', focus: 'mgr_due', sort: 'manager', not_visited: '' });
      if (mg.rows.length) {
        lines.push('', `Manager calls due – ${mg.total} major doctor${mg.total === 1 ? '' : 's'} (no manager call in ${mg.summary.mgr_days || 60}+ days)`);
        mg.rows.forEach(r => lines.push(`${r.name}${r.locality ? ' – ' + r.locality : ''} [${r.added_by_name || 'no owner'}] – ${r.last_mgr_at ? 'last ' + dmy(r.last_mgr_at) : 'never'}`));
      }
    } catch (e) { /* the summary still works without this block */ }
    lines.push('', 'Priority: RX doctors first, then Potential follow-ups. Please plan these calls this week.');
    const ok = await copyText(lines.join('\n'));
    notify(ok ? `Copied ${res.rows.length} rows to the clipboard.` : 'Could not copy automatically — try a different browser.');
  } catch (e) { notify("Couldn't prepare the summary — " + e.message); }
  finally { btn.disabled = false; btn.textContent = old; }
}
async function exportCoverageCsv() {
  const btn = $id('cv-export'); btn.textContent = 'Preparing…'; btn.disabled = true;
  try {
    const res = await api('/reports/coverage?' + cvParams({ limit: 2000, offset: 0 }));
    downloadCsv(`zivanta-coverage-${istDate(0)}.csv`,
      ['Type', 'Name', 'Detail', 'Owner', 'RX status', 'Core status', 'Commission type', 'Rating', 'City', 'Location', 'Needs attention', `Visits (${res.period_days} days)`, 'All-time visits', 'Last visit', 'Days since last visit', 'Last called by', 'RX / Potential doctor (manager calls apply)', 'Last manager call', 'Manager', 'Manager calls in period', 'Manager calls total', 'Manager call due'],
      res.rows.map(r => [r.entity_type, r.name, r.detail, r.added_by_name, r.rx_status, r.core_status, commissionLabel(r.commission_type), r.rating, r.city, r.locality, r.attention || '', r.period_visits, r.total_visits, r.last_visit_at ? dmy(r.last_visit_at) : 'Never', r.days_since == null ? '' : r.days_since, r.last_mr, r.is_major ? 'Yes' : '', r.last_mgr_at ? dmy(r.last_mgr_at) : (r.is_major ? 'Never' : ''), r.last_mgr_name || '', r.is_major ? (r.mgr_period || 0) : '', r.is_major ? (r.mgr_total || 0) : '', r.mgr_due ? 'Yes' : '']));
    if (res.total > res.rows.length) notify(`Exported the first ${res.rows.length} of ${res.total}. Narrow the filters to export the rest.`);
  } catch (e) { notify("Couldn't export — " + e.message); }
  finally { btn.textContent = '⬇ Export to CSV'; btn.disabled = false; }
}
