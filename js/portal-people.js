// ===== Month summary: per MR, for a month or any dates (month-end pay + the WhatsApp message to the MR) =====
const sm = { data: null, ready: false, open: new Set() };
async function initSummary() {
  if (!sm.ready) {
    sm.ready = true;
    try { const o = rp.options || (rp.options = await api('/reports/filters')); fillSelect('sm-mr', o.mrs.map(m => [m.id, m.full_name]), 'All MRs'); } catch (e) { /* the list simply stays on All MRs */ }
    $id('sm-month').value = istDate(0).slice(0, 7);
    $id('sm-from').value = istDate(0).slice(0, 7) + '-01'; $id('sm-to').value = istDate(0);
  }
  smLoad();
}
function smPeriodChanged() {
  const v = $id('sm-period').value;
  $id('sm-month-f').style.display = v === 'month' ? '' : 'none';
  $id('sm-from-f').style.display = $id('sm-to-f').style.display = v === 'custom' ? '' : 'none';
  if (v !== 'custom') smLoad();
}
function smRange() {
  const v = $id('sm-period').value, monthRange = (ym) => { const [y, m] = ym.split('-').map(Number); return [`${ym}-01`, new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)]; };
  if (v === 'custom') return [$id('sm-from').value, $id('sm-to').value];
  if (v === 'month') return monthRange($id('sm-month').value || istDate(0).slice(0, 7));
  const now = istDate(0); const [y, m] = now.split('-').map(Number);
  if (v === 'last') return monthRange(m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`);
  return monthRange(now.slice(0, 7));
}
async function smLoad() {
  const [from, to] = smRange();
  if (!from || !to) return notify('Choose both dates.');
  if (from > to) return notify('The first date must be on or before the last date.');
  $id('sm-tbody').innerHTML = `<tr><td colspan="12" class="loading-row">Loading…</td></tr>`;
  try {
    const qs = new URLSearchParams({ from, to, da: $id('sm-da').value }); if ($id('sm-mr').value) qs.set('user_id', $id('sm-mr').value);
    sm.data = await api('/calendar/summary?' + qs); sm.open.clear();
    smRender();
  } catch (e) { $id('sm-tbody').innerHTML = `<tr><td colspan="12" class="loading-row">Couldn't load — ${esc(e.message)}</td></tr>`; }
}
const smShort = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
// "3, 9 Nov · 2 Dec": dates grouped by month, short enough for a WhatsApp line
function smDates(list) {
  const by = new Map();
  list.forEach(d => { const mon = new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' }); if (!by.has(mon)) by.set(mon, []); by.get(mon).push(Number(d.slice(8))); });
  return [...by.entries()].map(([mon, ds]) => `${ds.join(', ')} ${mon}`).join(' · ');
}
function smPeriodLabel(d) {
  const a = new Date(d.from + 'T00:00:00Z'), last = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
  if (d.from.slice(8) === '01' && d.to === last) return a.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return `${dmy(d.from + 'T12:00:00+05:30')} to ${dmy(d.to + 'T12:00:00+05:30')}`;
}
function smRender() {
  const d = sm.data; if (!d) return;
  const t = d.totals;
  $id('sm-cards').innerHTML = [[d.rows.length, 'MRs'], [d.rows.reduce((n, r) => n + r.working_days, 0) / Math.max(d.rows.length, 1) || 0, 'Working days each'], [t.worked_days, 'Days worked (all)'], [t.da_days, 'DA days (all)'], [t.paid_leave, 'Leave days'], [t.lwp, 'Leave without pay'], [t.not_marked, 'Not marked (check)'], [`${t.doctor_calls} / ${t.chemist_calls}`, 'Calls (Dr / Chem)']]
    .map(([v, l]) => `<div class="rp-cardstat"><div class="n">${v}</div><div class="l">${l}</div></div>`).join('');
  $id('sm-tbody').innerHTML = d.rows.length ? d.rows.map(r => `<tr>
      <td class="wrap"><b>${esc(r.full_name)}</b></td><td>${r.working_days}<br><span style="font-size:11px;color:var(--text-muted)">${r.sundays} Sun · ${r.holidays} hol</span></td>
      <td><b>${r.worked_days}</b>${r.worked_on_off_days ? `<br><span style="font-size:11px;color:var(--text-muted)">${r.worked_on_off_days} on Sun/hol</span>` : ''}</td><td>${r.field_days}${r.calls_only_days ? `<span style="font-size:11px;color:var(--text-muted)"> (${r.calls_only_days} calls only)</span>` : ''}</td>
      <td>${r.meeting_days + r.bonding_days + r.training_days + r.other_days}${r.meeting_days || r.bonding_days || r.training_days || r.other_days ? `<br><span style="font-size:11px;color:var(--text-muted)">${[r.meeting_days && 'meet ' + r.meeting_days, r.training_days && 'train ' + r.training_days, r.bonding_days && 'bond ' + r.bonding_days, r.other_days && 'other ' + r.other_days].filter(Boolean).join(' · ')}</span>` : ''}</td>
      <td>${r.paid_leave}</td><td>${r.lwp ? `<b style="color:#9B1C55">${r.lwp}</b>` : 0}</td><td>${r.not_marked ? `<b style="color:#B03A2E">${r.not_marked}</b>` : 0}</td>
      <td><b style="color:var(--purple)">${r.da_days}</b></td><td>${r.working_days - r.lwp} / ${r.working_days}</td><td>${r.doctor_calls} / ${r.chemist_calls}</td>
      <td style="white-space:nowrap"><button class="ua-btn" onclick="smCopyOne(${r.user_id})">📋 Copy</button> <a href="#" onclick="smToggle(${r.user_id}); return false;">Dates</a></td></tr>
      ${sm.open.has(r.user_id) ? `<tr class="sm-dates"><td colspan="12">${smDetailHtml(r)}</td></tr>` : ''}`).join('') : `<tr><td colspan="12" class="loading-row">No MRs found.</td></tr>`;
}
function smDetailHtml(r) {
  const line = (label, list) => list.length ? `<div><b>${label}:</b> ${esc(smDates(list))}</div>` : '';
  return line('DA not paid (working days without a worked day)', r.da_not_paid_dates) + line('Leave', r.leave_dates) + line('Leave without pay', r.lwp_dates) + line('Not marked', r.not_marked_dates)
    + line('Marked leave but also has work or calls (counted as leave)', r.conflict_dates) || '<div>Nothing to list for this period.</div>';
}
function smToggle(id) { if (sm.open.has(id)) sm.open.delete(id); else sm.open.add(id); smRender(); }
// the WhatsApp message to one MR
function smText(r, d) {
  const L = [`*Zivanta – ${smPeriodLabel(d)}*`, `*${r.full_name}*`];
  L.push(`Working days: ${r.working_days}${r.sundays || r.holidays ? ` (excluding ${[r.sundays && r.sundays + ' Sunday' + (r.sundays === 1 ? '' : 's'), r.holidays && r.holidays + ' holiday' + (r.holidays === 1 ? '' : 's')].filter(Boolean).join(' and ')})` : ''}`);
  const parts = [r.field_days && `Field ${r.field_days}`, r.meeting_days && `Meeting ${r.meeting_days}`, r.training_days && `Training ${r.training_days}`, r.bonding_days && `Team bonding ${r.bonding_days}`, r.other_days && `Other ${r.other_days}`].filter(Boolean);
  L.push(`Days worked: ${r.worked_days}${parts.length ? ` (${parts.join(', ')})` : ''}${r.worked_on_off_days ? ` – includes ${r.worked_on_off_days} on a Sunday/holiday` : ''}`);
  L.push(`✅ Daily allowance (DA) days: ${r.da_days}${d.da_mode === 'field' ? ' (field-work days only)' : ''}`);
  if (r.paid_leave) L.push(`Leave: ${r.paid_leave} day${r.paid_leave === 1 ? '' : 's'} (${smDates(r.leave_dates)})`);
  if (r.lwp) L.push(`Leave without pay: ${r.lwp} day${r.lwp === 1 ? '' : 's'} (${smDates(r.lwp_dates)})`);
  if (r.not_marked) L.push(`⚠ No work or leave recorded: ${r.not_marked} day${r.not_marked === 1 ? '' : 's'} (${smDates(r.not_marked_dates)})`);
  L.push(`Calls: ${r.doctor_calls} doctor, ${r.chemist_calls} chemist`);
  if (r.da_not_paid_dates.length) L.push(`DA not paid on: ${smDates(r.da_not_paid_dates)}`);
  return L.join('\n');
}
async function smCopyOne(id) {
  const r = sm.data.rows.find(x => x.user_id === id); if (!r) return;
  notify((await copyText(smText(r, sm.data))) ? `Copied for ${r.full_name}.` : 'Could not copy automatically — try a different browser.');
}
async function smCopyAll() {
  if (!sm.data || !sm.data.rows.length) return notify('Show a summary first.');
  notify((await copyText(sm.data.rows.map(r => smText(r, sm.data)).join('\n\n'))) ? 'Copied every MR to the clipboard.' : 'Could not copy automatically — try a different browser.');
}
function smCsv() {
  if (!sm.data) return notify('Show a summary first.');
  const d = sm.data;
  downloadCsv(`zivanta-month-summary-${d.from}-to-${d.to}.csv`,
    ['MR', 'From', 'To', 'Calendar days', 'Sundays', 'Holidays', 'Working days', 'Days worked', 'Worked on Sunday/holiday', 'Field days', 'Calls-only days', 'Meeting days', 'Training days', 'Team bonding days', 'Other days', 'Leave', 'Leave without pay', 'Not marked', 'DA days', 'Base pay days (working - LWP)', 'Doctor calls', 'Chemist calls', 'DA not paid on', 'LWP dates', 'Not marked dates'],
    d.rows.map(r => [r.full_name, d.from, d.to, r.calendar_days, r.sundays, r.holidays, r.working_days, r.worked_days, r.worked_on_off_days, r.field_days, r.calls_only_days, r.meeting_days, r.training_days, r.bonding_days, r.other_days, r.paid_leave, r.lwp, r.not_marked, r.da_days, r.working_days - r.lwp, r.doctor_calls, r.chemist_calls, smDates(r.da_not_paid_dates), smDates(r.lwp_dates), smDates(r.not_marked_dates)]));
}

// ===== Calendar: days worked, holidays and non-field days =====
const cal = { month: null, user: '', data: null, selected: null, mrFilled: false };
async function initCalendar() {
  if (!cal.month) cal.month = istDate(0).slice(0, 7);
  $id('cal-add-btn').style.display = isAdminUser() ? '' : 'none'; // only the admin adds holidays
  $id('cal-mode-btn').style.display = isAdminUser() ? '' : 'none';
  $id('cal-tip').style.display = isAdminUser() ? '' : 'none';
  await calLoad();
}
async function calLoad() {
  cal.user = $id('cal-mr').value;
  const p = new URLSearchParams({ month: cal.month });
  if (cal.user) p.set('user_id', cal.user);
  try {
    cal.data = await api('/calendar?' + p);
    if (!cal.mrFilled) {
      cal.mrFilled = true;
      const sel = $id('cal-mr'), keep = sel.value;
      fillSelect('cal-mr', cal.data.users.filter(u => u.role === 'mr').map(u => [u.id, u.full_name]), 'All MRs');
      sel.value = keep;
    }
    renderCalendar();
    if (cal.selected && cal.selected.startsWith(cal.month)) renderCalDay(cal.selected); else $id('cal-detail').innerHTML = '';
  } catch (e) { $id('cal-grid').innerHTML = `<div class="empty-state" style="grid-column:1/-1">Couldn't load the calendar — ${esc(e.message)}</div>`; }
}
function calMove(n) {
  const [y, m] = cal.month.split('-').map(Number);
  cal.month = new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
  cal.selected = null; calClearSel(); calLoad();
}
function calToday() { cal.month = istDate(0).slice(0, 7); cal.selected = istDate(0); calLoad(); }
const calUserName = (id) => (cal.data.users.find(u => u.id === id) || {}).full_name || '—';

function calDayInfo(date) {
  const d = cal.data, all = !cal.user;
  const work = d.work.filter(w => w.work_date === date), marks = d.marks.filter(m => m.mark_date === date);
  const dow = new Date(date + 'T00:00:00Z').getUTCDay(); // 0 = Sunday
  const doctor = work.reduce((n, w) => n + w.doctor_calls, 0), chemist = work.reduce((n, w) => n + w.chemist_calls, 0);
  const top = marks.slice().sort((a, b) => MARK_ORDER.indexOf(a.day_type) - MARK_ORDER.indexOf(b.day_type))[0] || null;
  let label = '', cls = '';
  if (work.length) {
    if (all) { label = `${work.length} worked`; cls = 'cal-field'; }
    else {
      const w = work[0];
      if (!w.has_start) { label = 'Worked (no Start Day)'; cls = 'cal-field'; }
      else { label = DAY_LABELS[w.day_type] || 'Field work'; cls = w.day_type === 'field_work' ? 'cal-field' : 'cal-nonfield'; }
    }
  } else if (top) { label = MARK_LABELS[top.day_type]; cls = top.day_type === 'holiday' ? 'cal-holiday' : top.day_type === 'leave' ? 'cal-leave' : top.day_type === 'leave_unpaid' ? 'cal-lwp' : 'cal-nonfield'; }
  else if (dow === 0) { label = 'Sunday'; cls = 'cal-sun'; }
  else if (date < d.today) { label = 'No activity'; cls = 'cal-none'; }
  return { date, work, marks, top, doctor, chemist, label, cls, dow };
}

function renderCalendar() {
  const d = cal.data, [y, m] = cal.month.split('-').map(Number);
  $id('cal-title').textContent = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate(), lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // weeks start on Monday
  let cells = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(x => `<div class="cal-head">${x}</div>`).join('') + '<div class="cal-cell empty"></div>'.repeat(lead);
  for (let day = 1; day <= days; day++) {
    const date = `${cal.month}-${String(day).padStart(2, '0')}`, i = calDayInfo(date);
    const showCalls = i.work.length > 0;
    const markLine = i.top && i.work.length ? `<div class="ln">${esc(MARK_LABELS[i.top.day_type])}${i.top.title ? ': ' + esc(i.top.title) : ''}</div>` : (i.top && i.top.title ? `<div class="ln">${esc(i.top.title)}</div>` : '');
    cells += `<div class="cal-cell${cal.selected === date ? ' sel' : ''}${calSel.dates.has(date) ? ' picked' : ''}${i.top && i.top.day_type === 'holiday' ? ' holiday-day' : ''}${i.dow === 0 ? ' sun-day' : ''}" data-date="${date}" onpointerdown="calDown(event,'${date}')" onpointerenter="calEnter('${date}')">
      <span class="dn${date === d.today ? ' today' : ''}">${day}</span>
      ${i.label ? `<div><span class="st ${i.cls}">${esc(i.label)}</span></div>` : ''}
      ${showCalls ? `<div class="ln">Dr ${i.doctor} · Chem ${i.chemist}</div>` : ''}${markLine}</div>`;
  }
  $id('cal-grid').innerHTML = cells;
  $id('cal-legend').innerHTML = [['#E3F4E6', 'Field work'], ['#E6EEFB', 'Non-field work'], ['#FDECEA', 'Holiday'], ['#FFF4DC', 'Leave'], ['#F9DDE9', 'Leave without pay'], ['#ECE9F2', 'No activity'], ['#F1EFF5', 'Sunday']].map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('');
  const stat = (n, l) => `<div class="rp-cardstat"><div class="n">${n}</div><div class="l">${l}</div></div>`;
  const w = d.work, holidays = new Set(d.marks.filter(x => x.day_type === 'holiday').map(x => x.mark_date)).size;
  $id('cal-summary').innerHTML = stat(w.length, cal.user ? 'Days worked' : 'MR-days worked') + stat(w.filter(x => !x.has_start || x.day_type === 'field_work').length, 'Field work days')
    + stat(w.filter(x => x.has_start && x.day_type !== 'field_work').length, 'Non-field days') + stat(w.reduce((n, x) => n + x.doctor_calls, 0), 'Doctor calls')
    + stat(w.reduce((n, x) => n + x.chemist_calls, 0), 'Chemist calls') + stat(holidays, 'Holidays');
}

// ----- drag across days (or tap them in "Select days" mode), then set them all at once -----
// A plain click opens that day; dragging selects a run of days; Ctrl / ⌘-click (or tapping in select mode)
// picks single days. The panel under the grid then sets the type for every picked day.
const calSel = { dates: new Set(), anchor: null, base: new Set(), dragging: false, moved: false, additive: false, wasIn: false, mode: false, last: null };
const calDatesBetween = (a, b) => {
  const [x, y] = a <= b ? [a, b] : [b, a], out = [];
  for (let d = x; d <= y; d = new Date(new Date(d + 'T00:00:00Z').getTime() + 86400000).toISOString().slice(0, 10)) out.push(d);
  return out;
};
function calPaintSelection() { document.querySelectorAll('.cal-cell[data-date]').forEach(c => c.classList.toggle('picked', calSel.dates.has(c.dataset.date))); }
function calDown(e, date) {
  if (e && e.button > 0) return;                       // the main button only
  if (!isAdminUser()) { calSelect(date); return; }     // a Super User can look, not change
  const additive = !!(e && (e.ctrlKey || e.metaKey)) || calSel.mode;
  const shift = !!(e && e.shiftKey) && !!calSel.last;
  Object.assign(calSel, { dragging: true, moved: shift, anchor: date, wasIn: calSel.dates.has(date), additive });
  calSel.base = additive || shift ? new Set(calSel.dates) : new Set();
  calSel.dates = shift ? new Set([...calSel.base, ...calDatesBetween(calSel.last, date)]) : new Set([...calSel.base, date]);
  calPaintSelection();
}
function calEnter(date) {
  if (!calSel.dragging) return;
  calSel.moved = true;
  calSel.dates = new Set([...calSel.base, ...calDatesBetween(calSel.anchor, date)]);
  calPaintSelection();
}
function calUp() {
  if (!calSel.dragging) return;
  calSel.dragging = false;
  if (!calSel.moved && calSel.additive && calSel.wasIn) calSel.dates.delete(calSel.anchor); // Ctrl / tap on a picked day un-picks it
  calSel.last = calSel.anchor;
  calPaintSelection();
  renderCalEdit();
  if (!calSel.moved && !calSel.additive) calSelect(calSel.anchor); // a plain click also opens that day's details
}
function calToggleMode() {
  calSel.mode = !calSel.mode;
  $id('cal-grid').classList.toggle('selecting', calSel.mode);
  $id('cal-mode-btn').textContent = calSel.mode ? 'Done selecting' : 'Select days';
}
function calClearSel() { calSel.dates = new Set(); calSel.last = null; calPaintSelection(); renderCalEdit(); }
function renderCalEdit() {
  const box = $id('cal-edit');
  if (!box) return;
  const dates = [...calSel.dates].sort();
  if (!dates.length || !isAdminUser()) { box.innerHTML = ''; return; }
  const mrs = ((cal.data && cal.data.users) || []).filter(u => u.role === 'mr');
  // start from what these days already are (if they are all the same)
  const marks = cal.data ? cal.data.marks.filter(m => calSel.dates.has(m.mark_date) && m.user_id === null) : [];
  const types = [...new Set(marks.map(m => m.day_type))], preset = types.length === 1 ? types[0] : 'holiday';
  const label = dates.length === 1 ? ymd(dates[0]) : `${dates.length} days (${ymd(dates[0])} – ${ymd(dates[dates.length - 1])})`;
  box.innerHTML = `<div class="panel cal-edit">
    <div class="ce-head"><div><b>${label}</b> selected</div><button class="ua-btn" onclick="calClearSel()">Clear selection</button></div>
    <div class="rf-grid">
      <div class="field"><label>Set as</label><select id="ce-type">${markPickList().map(([k, v]) => `<option value="${k}"${k === preset ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="field"><label>Name (optional)</label><input type="text" id="ce-title" maxlength="120" value="${esc(marks.length && marks[0].title ? marks[0].title : '')}"></div>
      <div class="field"><label>Applies to</label><select id="ce-who"><option value="">All MRs</option>${mrs.map(u => `<option value="${u.id}"${String(u.id) === cal.user ? ' selected' : ''}>${esc(u.full_name)}</option>`).join('')}</select></div>
    </div>
    <div class="rf-actions"><button class="primary" id="ce-apply" onclick="calApplySel()">Set these days</button><button onclick="calRemoveSel()">Remove marks from these days</button></div>
    <div class="modal-error" id="ce-error"></div></div>`;
}
async function calApplySel() {
  const err = $id('ce-error'), btn = $id('ce-apply'), fail = (m) => { err.textContent = m; err.style.display = 'block'; };
  err.style.display = 'none';
  const dates = [...calSel.dates].sort(), day_type = $id('ce-type').value, who = $id('ce-who').value;
  if (!dates.length) return fail('Select some days first.');
  if ((day_type === 'leave' || day_type === 'leave_unpaid') && !who) return fail('Leave is for one MR — choose who.');
  const body = { dates, day_type, replace: true };           // replace: the day is updated, not piled up
  const title = $id('ce-title').value.trim(); if (title) body.title = title;
  if (who) body.user_ids = [Number(who)];
  btn.disabled = true; btn.textContent = 'Saving…';
  try {
    const r = await api('/calendar/days', { method: 'POST', body: JSON.stringify(body) });
    const n = dates.length;
    calClearSel(); cal.selected = null;
    await calLoad();
    calFlash(`${n} day${n === 1 ? '' : 's'} set as ${MARK_LABELS[day_type]}${r.removed ? ` (replaced ${r.removed})` : ''}`);
  } catch (e) { fail(e.message); btn.disabled = false; btn.textContent = 'Set these days'; }
}
async function calRemoveSel() {
  const dates = [...calSel.dates].sort(), who = $id('ce-who').value;
  if (!dates.length || !confirm(`Remove the marks from ${dates.length} day${dates.length === 1 ? '' : 's'}${who ? ' for this MR' : ''}?`)) return;
  try {
    const body = { dates }; if (who) body.user_ids = [Number(who)];
    const r = await api('/calendar/days/clear', { method: 'POST', body: JSON.stringify(body) });
    calClearSel(); cal.selected = null;
    await calLoad();
    calFlash(r.removed ? `Removed ${r.removed} mark${r.removed === 1 ? '' : 's'}` : 'Nothing to remove on those days');
  } catch (e) { notify("Couldn't remove — " + e.message); }
}
function calFlash(text) { const el = $id('cal-msg'); el.textContent = text; setTimeout(() => { if (el.textContent === text) el.textContent = ''; }, 5000); }
document.addEventListener('pointerup', () => calUp());
document.addEventListener('pointercancel', () => { calSel.dragging = false; });
document.addEventListener('pointermove', (e) => { // touch / pen: follow the finger across the grid
  if (!calSel.dragging || e.pointerType === 'mouse' || !document.elementFromPoint) return;
  const el = document.elementFromPoint(e.clientX, e.clientY), c = el && el.closest ? el.closest('[data-date]') : null;
  if (c) calEnter(c.dataset.date);
});

function calSelect(date) { cal.selected = date; renderCalendar(); renderCalDay(date); }
function renderCalDay(date) {
  const i = calDayInfo(date), box = $id('cal-detail'), admin = isAdminUser();
  const mrs = cal.data.users.filter(u => u.role === 'mr' && (!cal.user || String(u.id) === cal.user));
  const worked = new Set(i.work.map(w => w.user_id)), idle = mrs.filter(u => !worked.has(u.id));
  const label = new Date(date + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const marks = i.marks.map(x => `<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--border)">
      <span><b>${esc(MARK_LABELS[x.day_type])}</b>${x.title ? ' — ' + esc(x.title) : ''} <span style="color:var(--text-muted);font-size:12px">(${x.user_id ? esc(x.user_name || calUserName(x.user_id)) : 'all MRs'})</span></span>
      ${admin ? `<button class="ua-btn danger" onclick="calDeleteMark(${x.id})">Remove</button>` : ''}</div>`).join('');
  box.innerHTML = `<div class="panel"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><h3 style="margin:0">${label}</h3>
      ${admin ? `<button class="ua-btn" onclick="openCalendarModal('${date}')">+ Add holiday / non-field day</button>` : ''}</div>
    ${marks ? `<div style="margin-bottom:10px">${marks}</div>` : ''}
    ${i.work.length ? `<table class="user-table"><thead><tr><th>MR</th><th>Type of day</th><th>Feeling</th><th>Started – ended</th><th>Doctor calls</th><th>Chemist calls</th></tr></thead><tbody>
      ${i.work.map(w => `<tr><td><b>${esc(calUserName(w.user_id))}</b></td><td>${w.has_start ? esc(DAY_LABELS[w.day_type] || 'Field work') + (w.day_note ? ` (${esc(w.day_note)})` : '') : 'Worked — did not press Start Day'}</td>
        <td>${moodCell(w.mood, w.mood_note)}</td><td>${w.started_at ? hm(w.started_at) : '—'} – ${w.ended_at ? hm(w.ended_at) : (w.has_start ? 'not ended' : '—')}</td><td>${w.doctor_calls}</td><td>${w.chemist_calls}</td></tr>`).join('')}</tbody></table>`
      : `<div style="font-size:13px;color:var(--text-muted)">${i.marks.length ? '' : (i.dow === 0 ? 'Sunday — no MR started a day.' : 'No MR started a day.')}</div>`}
    ${idle.length && i.work.length && !i.marks.length ? `<div style="font-size:12.5px;color:var(--text-muted);margin-top:8px">No activity: ${idle.map(u => esc(u.full_name)).join(', ')}</div>` : ''}</div>`;
}

async function calDeleteMark(id) {
  if (!confirm('Remove this from the calendar?')) return;
  try { await api(`/calendar/days/${id}`, { method: 'DELETE' }); calLoad(); }
  catch (e) { notify("Couldn't remove — " + e.message); }
}

function openCalendarModal(date) {
  if (!isAdminUser()) return;
  $id('ck-from').value = date || cal.selected || istDate(0); $id('ck-to').value = '';
  $id('ck-type').innerHTML = markPickList().map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  $id('ck-type').value = 'holiday'; $id('ck-title').value = '';
  $id('ck-all').checked = true; $id('ck-all').disabled = false; $id('ck-some').checked = false;
  $id('ck-users').style.display = 'none';
  $id('ck-users').innerHTML = ((cal.data && cal.data.users) || []).filter(u => u.role === 'mr').map(u => `<label class="pm-check"><input type="checkbox" class="ck-user" value="${u.id}"> ${esc(u.full_name)}</label>`).join('');
  $id('ck-error').style.display = 'none';
  $id('calendar-modal').style.display = 'flex';
}
function closeCalendarModal() { $id('calendar-modal').style.display = 'none'; }
function onCkWhoChange() { $id('ck-users').style.display = $id('ck-some').checked ? 'block' : 'none'; }
function onCkTypeChange() { // leave belongs to named MRs
  const leave = ['leave', 'leave_unpaid'].includes($id('ck-type').value);
  if (leave) { $id('ck-some').checked = true; $id('ck-all').checked = false; }
  $id('ck-all').disabled = leave;
  onCkWhoChange();
}
async function saveCalendarMarks() {
  const err = $id('ck-error'), btn = $id('ck-save'), fail = (m) => { err.textContent = m; err.style.display = 'block'; };
  err.style.display = 'none';
  if (!$id('ck-from').value) return fail('Choose the date.');
  const body = { from: $id('ck-from').value, day_type: $id('ck-type').value };
  if ($id('ck-to').value) body.to = $id('ck-to').value;
  const title = $id('ck-title').value.trim(); if (title) body.title = title;
  if ($id('ck-some').checked) {
    const ids = [...document.querySelectorAll('.ck-user:checked')].map(c => Number(c.value));
    if (!ids.length) return fail('Choose at least one MR.');
    body.user_ids = ids;
  }
  btn.disabled = true; btn.textContent = 'Saving…';
  try {
    const r = await api('/calendar/days', { method: 'POST', body: JSON.stringify(body) });
    closeCalendarModal();
    if (r.skipped && !r.created) notify('That was already on the calendar.');
    cal.selected = body.from; calLoad();
  } catch (e) { fail(e.message); }
  finally { btn.disabled = false; btn.textContent = 'Save'; }
}

// ===== City and working-cluster dropdowns shared by the filters =====
// City = where a doctor / chemist is. Working cluster = where an MR worked that day (chosen at Start Day). They are not linked.
function fillCityCluster(prefix) {
  const o = rp.options || { cities: [], clusters: [] };
  if (document.getElementById(`${prefix}-city`)) fillSelect(`${prefix}-city`, (o.cities || []).map(c => [c, c]), 'Any city');
  if (document.getElementById(`${prefix}-cluster`)) fillSelect(`${prefix}-cluster`, (o.clusters || []).filter(c => c.active !== false).map(c => [c.id, c.name]), 'Any cluster');
}
function cityChanged() { /* nothing depends on the city any more */ }
async function ensureOptions() {
  if (!rp.options) rp.options = await api('/reports/filters');
  return rp.options;
}

// ===== Admin deletes a comment =====
async function deleteVisitAdmin(id, where) {
  const v = where === 'history' ? hs.rows.find(x => x.id === id) : null;
  const what = v && v.category === 'gift' ? 'gift' : v && v.category === 'samples' ? 'samples entry' : 'comment';
  if (!confirm(`Delete this ${what}${v ? ` by ${v.mr_name}` : ''}? Its photo, replies and sample lines are deleted too. This cannot be undone.`)) return;
  try {
    await api(`/visits/${id}`, { method: 'DELETE' });
    if (where === 'history') { hs.rows = hs.rows.filter(x => x.id !== id); hs.total = Math.max(0, hs.total - 1); renderHistory(); }
    else loadActivity();
  } catch (e) { notify("Couldn't delete — " + e.message); }
}

// ===== Doctors & chemists: find, filter, edit =====
const dr = { type: 'doctor', sel: new Set(), rows: [], total: 0, busy: null, again: false, ready: false };
async function initDirectory() {
  if (!dr.ready) {
    dr.ready = true;
    try { await ensureOptions(); fillCityCluster('dr'); fillSelect('dr-owner', (rp.options ? rp.options.mrs : []).map(m => [m.id, m.full_name]), 'Any owner'); } catch (e) { /* the other filters still work */ }
  }
  loadDirectory(true);
}
function dirSetType(t) {
  dr.type = t; dr.sel.clear();
  document.querySelectorAll('.dty').forEach(b => b.classList.toggle('active', b.dataset.type === t));
  $id('dr-name-th').textContent = t === 'doctor' ? 'Doctor' : 'Chemist store';
  $id('dr-detail-th').textContent = t === 'doctor' ? 'Speciality' : 'Chemist';
  $id('dr-rx-field').style.display = $id('dr-core-field').style.display = t === 'doctor' ? '' : 'none';
  if (t !== 'doctor') { $id('dr-rx').value = ''; $id('dr-core').value = ''; }
  loadDirectory(true);
}
function dirReset() {
  ['dr-q', 'dr-city', 'dr-area', 'dr-rx', 'dr-core', 'dr-rating', 'dr-show', 'dr-owner'].forEach(i => { $id(i).value = ''; });
  if (rp.options) fillCityCluster('dr');
  loadDirectory(true);
}
function dirParams(extra = {}) {
  const v = (id) => $id(id).value.trim(), show = v('dr-show');
  const p = { type: dr.type, q: v('dr-q'), city: v('dr-city'), area: v('dr-area'), rx_status: v('dr-rx'), core_status: v('dr-core'), min_rating: v('dr-rating'), owner_id: v('dr-owner'), sort: v('dr-sort'),
    flagged: show === 'flagged' ? '1' : '', duplicates: show === 'duplicates' ? '1' : '', ...extra };
  return new URLSearchParams(Object.entries(p).filter(([, x]) => x !== '' && x != null)).toString();
}
// A click on another filter while one is loading is queued, never dropped
async function loadDirectory(reset) {
  if (dr.busy) { if (reset) dr.again = true; return dr.busy; }
  dr.busy = (async () => {
    try { let first = reset; do { dr.again = false; await dirFetch(first); first = true; } while (dr.again); }
    finally { dr.busy = null; }
  })();
  return dr.busy;
}
async function dirFetch(reset) {
  const body = $id('dr-tbody');
  if (reset) { dr.rows = []; body.innerHTML = `<tr><td colspan="10" class="loading-row">Loading…</td></tr>`; }
  try {
    const res = await api('/reports/directory?' + dirParams({ limit: 50, offset: dr.rows.length }));
    dr.rows = dr.rows.concat(res.rows); dr.total = res.total;
    renderDirectory();
  } catch (e) { body.innerHTML = `<tr><td colspan="10" class="loading-row">Couldn't load — ${esc(e.message)}</td></tr>`; }
}
function dirRowHtml(r) {
  const admin = isAdminUser();
  const tags = [r.rx_status ? `${rxTag(r.rx_status)}` : '', r.core_status ? `<span class="rp-tag">${r.core_status === 'CORE' ? 'Core' : 'Non-core'}</span>` : '', r.flagged_invalid ? '<span class="rp-tag often">Flagged</span>' : ''].filter(Boolean).join(' ');
  return `<tr>
    <td style="width:26px"><input type="checkbox" class="dr-sel" data-id="${r.id}" ${dr.sel.has(r.id) ? 'checked' : ''} onchange="drToggleSel(${r.id}, this.checked)" aria-label="Select"></td>
    <td class="wrap"><b>${recLink(r.entity_type, r.id, r.name)}</b></td>
    <td class="wrap">${esc(r.detail || '—')}</td>
    <td>${esc(r.added_by_name || '—')} <a href="#" title="Change owner" onclick="openOwnerPicker('${r.entity_type}', ${r.id}); return false;">✎</a></td>
    <td>${esc(r.city || '—')}</td>
    <td class="wrap">${esc(r.locality || '—')}</td>
    <td>${r.visit_count || 0}</td>
    <td>${r.last_visit_at ? stamp(r.last_visit_at) : '—'}</td>
    <td>${tags || '—'}</td><td>${stars(r.rating)}</td>
    <td style="white-space:nowrap">${admin ? `<button class="ua-btn" onclick="openRecordEditor('${r.entity_type}', ${r.id}, 'directory')">Edit</button> ` : ''}<a href="#" data-hist="${r.entity_type}:${r.id}">History</a></td></tr>`;
}
function renderDirectory() {
  $id('dr-tbody').innerHTML = dr.rows.length ? dr.rows.map(dirRowHtml).join('') : `<tr><td colspan="11" class="loading-row">Nothing matches these filters.</td></tr>`;
  drBulkUi();
  $id('dr-count').textContent = dr.total ? `Showing ${dr.rows.length} of ${dr.total}` : '';
  $id('dr-more').style.display = dr.rows.length < dr.total ? '' : 'none';
}
// ----- change the owner: one record (✎ / History page / Coverage) or many at once (tick rows in this list) -----
let ownTeam = null;
async function loadOwnTeam() {
  if (ownTeam) return ownTeam;
  try { ownTeam = (await api('/admin/mrs')).filter(u => u); } catch (e) { ownTeam = []; }
  return ownTeam;
}
const ownOptions = (team, skipId) => team.filter(u => u.id !== skipId).map(u => `<option value="${u.id}">${esc(u.full_name)}${u.role === 'admin' ? ' (Admin)' : u.role === 'super' ? ' (Manager)' : ''}</option>`).join('');
function ownAfter() {
  if (adminView === 'directory') loadDirectory(true);
  else if (adminView === 'coverage') loadCoverage(true);
  else if (adminView === 'reports' && hs.type && $id('rs-history').innerHTML) openHistory(hs.type, hs.id);
}
async function openOwnerPicker(type, id) {
  const team = await loadOwnTeam();
  let cur = '';
  try { const row = await api(`/${type === 'doctor' ? 'doctors' : 'chemists'}/${id}`); cur = row.owner_id ?? row.created_by ?? ''; } catch (e) { /* the list still works without the current owner */ }
  const old = $id('own-modal'); if (old) old.remove();
  const el = document.createElement('div');
  el.id = 'own-modal'; el.className = 'own-modal';
  el.innerHTML = `<div class="own-card"><h3>Change owner</h3>
    <div class="field"><label>New owner</label><select id="own-sel">${ownOptions(team, Number(cur))}</select></div>
    <div class="own-msg" id="own-msg"></div>
    <div class="own-actions"><button class="ua-btn" onclick="$id('own-modal').remove()">Cancel</button><button class="primary ua-btn" id="own-go" onclick="ownSave('${type}', ${Number(id)})">Save</button></div></div>`;
  el.addEventListener('click', (e) => { if (e.target === el) el.remove(); });
  document.body.appendChild(el);
}
async function ownSave(type, id) {
  const btn = $id('own-go'); btn.disabled = true; btn.textContent = 'Saving…';
  try {
    const r = await api(`/${type === 'doctor' ? 'doctors' : 'chemists'}/${id}/owner`, { method: 'POST', body: JSON.stringify({ owner_id: Number($id('own-sel').value) }) });
    $id('own-modal').remove();
    notify(`Owner changed to ${r.owner_name}`);
    ownAfter();
  } catch (e) { $id('own-msg').textContent = e.message || 'Could not change the owner'; btn.disabled = false; btn.textContent = 'Save'; }
}
function drToggleSel(id, on) { if (on) dr.sel.add(id); else dr.sel.delete(id); drBulkUi(); }
function drSelectPage(on) { dr.rows.forEach(r => { if (on) dr.sel.add(r.id); else dr.sel.delete(r.id); }); document.querySelectorAll('.dr-sel').forEach(c => { c.checked = on; }); drBulkUi(); }
function drClearSel() { dr.sel.clear(); document.querySelectorAll('.dr-sel').forEach(c => { c.checked = false; }); drBulkUi(); }
async function drBulkUi() {
  const n = dr.sel.size, bar = $id('dr-bulk'); if (!bar) return;
  bar.style.display = n ? 'flex' : 'none'; $id('dr-bulk-n').textContent = `${n} selected`;
  if (n && !$id('dr-bulk-owner').options.length) $id('dr-bulk-owner').innerHTML = ownOptions(await loadOwnTeam());
  const all = $id('dr-sel-all'); if (all) all.checked = dr.rows.length > 0 && dr.rows.every(r => dr.sel.has(r.id));
}
async function drBulkAssign() {
  const ids = [...dr.sel], owner = Number($id('dr-bulk-owner').value);
  if (!ids.length || !owner) return;
  const type = dr.type || 'doctor', path = type === 'doctor' ? 'doctors' : 'chemists';
  let ok = 0, bad = 0;
  for (let i = 0; i < ids.length; i += 5) {
    await Promise.all(ids.slice(i, i + 5).map(id => api(`/${path}/${id}/owner`, { method: 'POST', body: JSON.stringify({ owner_id: owner }) }).then(() => { ok++; }).catch(() => { bad++; })));
  }
  dr.sel.clear();
  drFlash(`${ok} ${type}${ok === 1 ? '' : 's'} given to the new owner${bad ? ` · ${bad} could not be changed` : ''}.`);
  loadDirectory(true);
}
function drFlash(text) { const el = $id('dr-msg'); el.textContent = text; setTimeout(() => { if (el.textContent === text) el.textContent = ''; }, 5000); }

// ----- edit a doctor / chemist (Admin) -----
const RATING_OPTS = [['', 'Not rated'], ['1', '1 star'], ['2', '2 stars'], ['3', '3 stars'], ['4', '4 stars'], ['5', '5 stars']];
const COMMISSION_OPTS = [['', 'Not set'], ['ADVANCE_BILL', 'Advance — on bill basis'], ['ADVANCE_LUMPSUM', 'Advance — lumpsum'], ['MONTHLY', 'Monthly basis'], ['NONE', 'No commission']];
const commissionLabel = (k) => (COMMISSION_OPTS.find(x => x[0] === k) || ['', ''])[1];
const REC_FIELDS = {
  doctor: [['name', 'Doctor name *', 'text'], ['qualification', 'Qualification', 'text'], ['speciality', 'Speciality', 'text'], ['hospital_name', 'Clinic / hospital', 'text'], ['mobile_number', 'Mobile number', 'tel'],
    ['address', 'Address', 'text'], ['city', 'City', 'city'], ['locality', 'Locality (neighbourhood)', 'locality'],
    ['lat', 'Latitude', 'number'], ['lng', 'Longitude', 'number'], ['rx_status', 'RX status', 'select', [['NON_RX', 'Non-RX'], ['RX', 'RX'], ['POTENTIAL', 'Potential']]],
    ['core_status', 'Core status', 'select', [['CORE', 'Core'], ['NON_CORE', 'Non-core']]], ['rating', 'Rating', 'select', RATING_OPTS], 
    ['birthday_date', 'Birthday', 'date'], ['anniversary_date', 'Anniversary', 'date'],
    ['commission_type', 'Commission type', 'select', COMMISSION_OPTS],
    ['doctor_commission_details', 'Commission details', 'textarea'], ['special_notes', 'Special notes', 'textarea']],
  chemist: [['store_name', 'Store name *', 'text'], ['chemist_name', 'Chemist / owner name', 'text'], ['mobile_number', 'Mobile number', 'tel'], ['address', 'Address', 'text'], ['city', 'City', 'city'], ['locality', 'Locality (neighbourhood)', 'locality'],
    ['lat', 'Latitude', 'number'], ['lng', 'Longitude', 'number'], ['rating', 'Rating', 'select', RATING_OPTS],
    ['billing_category', 'Billing', 'select', [['own', 'Own'], ['distributor', 'Distributor'], ['hybrid', 'Hybrid']]],
    ['special_notes', 'Special notes', 'textarea']]
};
// ===== The locality list (the Working clusters): a locality is chosen from it, never typed freely =====
let portalLocalities = [];
// ---- Locality picker: tap to choose. (The old browser drop-down chose an entry the moment the list was touched, so it could not be scrolled.) ----
function locPickerHtml(id, val) {
  return `<input type="text" id="${id}" value="${esc(val)}" placeholder="Search and choose a locality" autocomplete="off" oninput="locPickFilter('${id}')" onfocus="locPickFilter('${id}')" onblur="locPickBlur('${id}')">
    <div class="loc-list" id="${id}-list" style="display:none"></div>`;
}
function locPickFilter(id) {
  const el = $id(id), box = $id(id + '-list'); if (!el || !box) return;
  const q = locNormP(el.value), hits = portalLocalities.filter(n => !q || locNormP(n).includes(q)).slice(0, 80);
  box.innerHTML = hits.length ? hits.map(n => `<div class="loc-opt${locNormP(el.value) === locNormP(n) ? ' on' : ''}" data-for="${esc(id)}" data-loc="${esc(n)}">${esc(n)}</div>`).join('')
    : `<div class="loc-opt" style="color:var(--text-muted)">${portalLocalities.length ? 'No locality matches — choose one from the list' : 'The list is not set up yet'}</div>`;
  box.style.display = '';
}
let locTouch = null;
function locPickBlur(id) {
  setTimeout(() => {
    if (locTouch && locTouch.active) return;                       // a finger is scrolling the list
    const box = $id(id + '-list'), el = $id(id); if (box) box.style.display = 'none';
    if (el && portalLocalities.length && el.value.trim()) { const m = portalLocalityMatch(el.value); if (m) el.value = m; }
  }, 250);
}
document.addEventListener('pointerdown', (e) => { const o = e.target.closest && e.target.closest('.loc-opt[data-loc]'); locTouch = o ? { o, x: e.clientX, y: e.clientY, t: Date.now(), active: true } : null; });
document.addEventListener('pointermove', (e) => { if (locTouch && (Math.abs(e.clientX - locTouch.x) > 8 || Math.abs(e.clientY - locTouch.y) > 8)) locTouch.moved = true; });
document.addEventListener('pointercancel', () => { locTouch = null; });
document.addEventListener('pointerup', (e) => {
  const d = locTouch; locTouch = null;
  if (!d || d.moved || Date.now() - d.t > 800) return;
  const o = e.target.closest && e.target.closest('.loc-opt[data-loc]');
  if (o !== d.o) return;
  const el = $id(o.dataset.for); if (el) { el.value = o.dataset.loc; el.style.borderColor = ''; }
  const box = $id(o.dataset.for + '-list'); if (box) box.style.display = 'none';
});
// ---- the on-screen keyboard: the page shrinks to the space above it, the tapped field is scrolled into view, and a "Done" button closes it ----
(function () {
  const vv = window.visualViewport; let done = null;
  const isField = (el) => el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !/^(checkbox|radio|button|submit|file|range|color)$/.test(el.type || '');
  function update() {
    const open = vv && (window.innerHeight - vv.height) > 120 && isField(document.activeElement);
    document.body.classList.toggle('kb-open', !!open);
    if (!done) { done = document.createElement('button'); done.type = 'button'; done.id = 'kb-done'; done.textContent = '⌄ Done';
      done.addEventListener('pointerdown', (e) => { e.preventDefault(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }); document.body.appendChild(done); }
    done.style.display = open ? 'block' : 'none';
    if (open) done.style.bottom = Math.max(0, window.innerHeight - (vv.offsetTop + vv.height)) + 8 + 'px';
  }
  function reveal() { const el = document.activeElement; if (!isField(el)) return; setTimeout(() => { try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { /* older browser */ } }, 320); }
  document.addEventListener('focusin', () => { update(); reveal(); });
  document.addEventListener('focusout', () => setTimeout(update, 120));
  if (vv) { vv.addEventListener('resize', () => { update(); reveal(); }); vv.addEventListener('scroll', update); }
})();

const locNormP = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const portalLocalityMatch = (v) => { const n = locNormP(v); return n ? (portalLocalities.find(x => locNormP(x) === n) || null) : null; };
async function loadPortalLocalities() { try { const l = await api('/clusters/names'); if (Array.isArray(l)) portalLocalities = l; } catch (e) { /* the server's own check still applies */ } return portalLocalities; }
// '' = empty (allowed) · the list's spelling · or null (not on the list)
function checkPortalLocality(v) {
  if (!String(v || '').trim() || !portalLocalities.length) return String(v || '').trim();
  return portalLocalityMatch(v);
}

const rec = { type: null, id: null, from: null, locality0: '' };
async function openRecordEditor(type, id, from) {
  if (!isAdminUser()) return;
  Object.assign(rec, { type, id, from: from || 'directory' });
  $id('rec-error').style.display = 'none';
  $id('rec-title').textContent = 'Loading…';
  $id('rec-body').innerHTML = '';
  $id('record-modal').style.display = 'flex';
  try {
    const [row, o, team] = await Promise.all([api(`/${type === 'doctor' ? 'doctors' : 'chemists'}/${id}`), ensureOptions(), api('/admin/mrs').catch(() => []), loadPortalLocalities()]);
    rec.locality0 = row.locality || '';                                   // an old value that is left unchanged is never blocked
    $id('rec-title').textContent = `Edit ${type === 'doctor' ? 'doctor' : 'chemist'} — ${type === 'doctor' ? row.name : row.store_name}`;
    $id('rec-body').innerHTML = REC_FIELDS[type].map(([key, label, kind, opts]) => {
      const val = row[key] === null || row[key] === undefined ? '' : row[key];
      const wide = kind === 'textarea' || key === 'address' ? ' style="grid-column:1/-1"' : '';
      let control;
      if (kind === 'textarea') control = `<textarea id="rec-${key}" rows="2" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px">${esc(val)}</textarea>`;
      else if (kind === 'select') control = `<select id="rec-${key}">${opts.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(val) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
      else if (kind === 'locality') control = locPickerHtml(`rec-${key}`, val);
      else if (kind === 'city') control = `<input type="text" id="rec-${key}" list="rec-city-list" value="${esc(val)}"><datalist id="rec-city-list">${(o.cities || []).map(c => `<option value="${esc(c)}"></option>`).join('')}</datalist>`;
      else control = `<input type="${kind}" id="rec-${key}" value="${esc(kind === 'date' ? String(val).slice(0, 10) : val)}"${kind === 'number' ? ' step="any"' : ''}>`;
      return `<div class="field"${wide}><label>${esc(label)}</label>${control}</div>`;
    }).join('');
    const effectiveOwner = row.owner_id ?? row.created_by ?? '';
    if (team.length) {
      $id('rec-body').innerHTML += `<div class="field" style="grid-column:1/-1"><label>Owner</label>
        <select id="rec-owner_id" data-initial="${esc(effectiveOwner)}">${team.map(u => `<option value="${u.id}"${String(u.id) === String(effectiveOwner) ? ' selected' : ''}>${esc(u.full_name)}${u.role === 'admin' ? ' (Admin)' : u.role === 'super' ? ' (Super User)' : ''}</option>`).join('')}</select>
        <div style="font-size:12px;color:var(--text-muted);margin-top:3px">The owner's Wall shows this ${type}'s scheduled calls, birthdays and anniversaries. Changing it updates every list, report and map at once.</div></div>`;
    }
    rec.row = row; recExtrasHtml(type, row, o);
  } catch (e) {
    $id('rec-title').textContent = 'Could not open this record';
    $id('rec-error').textContent = e.message; $id('rec-error').style.display = 'block';
  }
}
function closeRecordEditor() { $id('record-modal').style.display = 'none'; }
async function saveRecordEditor() {
  const err = $id('rec-error'), btn = $id('rec-save'), fail = (m) => { err.textContent = m; err.style.display = 'block'; };
  err.style.display = 'none';
  const body = {};
  for (const [key, , kind] of REC_FIELDS[rec.type]) {
    const el = $id(`rec-${key}`);
    if (!el) continue;
    const v = String(el.value).trim();
    if (kind === 'select' && key !== 'rating') body[key] = v;                   // RX / Core / Billing always have a value
    else if (kind === 'number') body[key] = v === '' ? null : Number(v);
    else if (key === 'rating') body[key] = v === '' ? null : Number(v);
    else body[key] = v === '' ? null : v;                                       // an emptied box clears that detail
  }
  if (body.mobile_number) {
    const d = body.mobile_number.replace(/[\s\-().]/g, '').replace(/^(\+91|0091)/, '').replace(/^91(?=\d{10}$)/, '').replace(/^0(?=\d{10}$)/, '');
    if (!/^[6-9]\d{9}$/.test(d)) return fail('Enter a valid 10-digit Indian mobile number (starting with 6, 7, 8 or 9).');
    body.mobile_number = d;
  }
  if (body.locality !== undefined && String(body.locality).trim() && locNormP(body.locality) !== locNormP(rec.locality0)) {   // a CHANGED locality must be one of the list
    const loc = checkPortalLocality(body.locality);
    if (loc === null) { $id('rec-error').textContent = 'Choose the locality from the list — it cannot be typed freely.'; $id('rec-error').style.display = 'block'; return; }
    body.locality = loc;
  }
  if (rec.type === 'doctor' && $id('mrd-mon-on')) { const md = readRecMrDays(); if (md.error) return fail(md.error); body.mr_days = md.value; }
  const ownerSel = $id('rec-owner_id');
  if (ownerSel && ownerSel.value !== ownerSel.dataset.initial) body.owner_id = Number(ownerSel.value);   // only when the Admin actually changed it
  const nameKey = rec.type === 'doctor' ? 'name' : 'store_name';
  if (!body[nameKey]) return fail(rec.type === 'doctor' ? "Enter the doctor's name." : 'Enter the store name.');
  btn.disabled = true; btn.textContent = 'Saving…';
  try {
    await api(`/${rec.type === 'doctor' ? 'doctors' : 'chemists'}/${rec.id}`, { method: 'PUT', body: JSON.stringify(body) });
    closeRecordEditor();
    if (rec.from === 'calldays') { await loadCallDays(); notify('Saved'); }
    else if (rec.from === 'history') await openHistory(rec.type, rec.id);
    else if (rec.from === 'map') await mpRunSearch();            // the map shows the change straight away
    else { await loadDirectory(true); drFlash('Saved'); }
  } catch (e) { fail(e.message); }
  finally { btn.disabled = false; btn.textContent = 'Save'; }
}
// ----- extra sections in the editor: MR call days, linked chemists / doctors, prescribed products (the same things the MR app can change) -----
const MRD_KEYS = [['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'], ['fri', 'Fri'], ['sat', 'Sat']];
function mrdNorm(md) { const o = {}; MRD_KEYS.forEach(([k]) => { const d = md && typeof md === 'object' ? md[k] : null; o[k] = { available: !d || d.available !== false, from: d && d.from || '', to: d && d.to || '' }; }); return o; }
function mrdRowsHtml(md) {
  const days = mrdNorm(md);
  return MRD_KEYS.map(([k, t]) => { const d = days[k], any = !d.from && !d.to;
    return `<div class="mrd-row"><label class="mrd-day"><input type="checkbox" id="mrd-${k}-on" ${d.available ? 'checked' : ''} onchange="mrdToggle('${k}')"> ${t}</label>
      <label class="mrd-any"><input type="checkbox" id="mrd-${k}-any" ${any ? 'checked' : ''} ${d.available ? '' : 'disabled'} onchange="mrdToggle('${k}')"> Any time</label>
      <input type="time" id="mrd-${k}-from" value="${esc(d.from)}" ${d.available && !any ? '' : 'disabled'}> – <input type="time" id="mrd-${k}-to" value="${esc(d.to)}" ${d.available && !any ? '' : 'disabled'}></div>`; }).join('');
}
function mrdToggle(k) {
  const on = $id(`mrd-${k}-on`).checked, any = $id(`mrd-${k}-any`);
  any.disabled = !on;
  ['from', 'to'].forEach(x => { $id(`mrd-${k}-${x}`).disabled = !on || any.checked; });
}
function mrdReset() { $id('mrd-rows').innerHTML = mrdRowsHtml(null); }
function readRecMrDays() {
  const days = {}; let allDefault = true;
  for (const [k, t] of MRD_KEYS) {
    const on = $id(`mrd-${k}-on`).checked, any = $id(`mrd-${k}-any`).checked, from = $id(`mrd-${k}-from`).value, to = $id(`mrd-${k}-to`).value;
    if (!on) { days[k] = { available: false, from: null, to: null }; allDefault = false; continue; }
    if (any) { days[k] = { available: true, from: null, to: null }; continue; }
    if (!from || !to) return { error: `${t}: give both a start and an end time, or tick "Any time".` };
    if (from >= to) return { error: `${t}: the start time must be before the end time.` };
    days[k] = { available: true, from, to }; allDefault = false;
  }
  return { value: allDefault ? null : days };
}
function recLinksHtml(type, row) {
  const list = type === 'doctor' ? (row.attached_chemists || []) : (row.attached_doctors || []);
  return `<div class="rec-sub"><b>${type === 'doctor' ? 'Linked chemists' : 'Linked doctors'}</b>
    ${list.length ? list.map(x => `<div class="rec-li"><span>${esc(type === 'doctor' ? (x.display_name || x.store_name) : x.name)}${x.hospital_name ? ' · ' + esc(x.hospital_name) : ''}</span><button type="button" class="ua-btn danger" onclick="recUnlink(${x.id})">Remove</button></div>`).join('') : '<div class="rec-li" style="color:var(--text-muted)">None linked yet</div>'}
    <input type="text" id="rec-link-q" placeholder="${type === 'doctor' ? 'Search a chemist to link…' : 'Search a doctor to link…'}" oninput="recLinkSearch()" autocomplete="off">
    <div id="rec-link-res" class="rec-res"></div></div>`;
}
function recProductsHtml(row) {
  const list = row.prescribed_products || [], prods = ((rp.options || {}).products || []);
  return `<div class="rec-sub"><b>Products this doctor prescribes</b>
    ${list.length ? list.map(x => `<div class="rec-li"><span>${esc(x.name)}${x.quantity ? ' × ' + Number(x.quantity).toLocaleString('en-IN') : ''}${x.notes ? ' · ' + esc(x.notes) : ''}</span><button type="button" class="ua-btn danger" onclick="recDelProduct(${x.id})">Remove</button></div>`).join('') : '<div class="rec-li" style="color:var(--text-muted)">None recorded yet</div>'}
    <div class="rec-add"><select id="rec-prod">${'<option value="">Add a product…</option>' + prods.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select>
    <input type="number" id="rec-prod-qty" min="1" placeholder="Quantity (optional)"><button type="button" class="ua-btn" onclick="recAddProduct()">Add</button></div></div>`;
}
function recExtrasHtml(type, row, o) {
  let h = '';
  if (type === 'doctor') h += `<div class="rec-sub"><b>MR call days</b><div style="font-size:12px;color:var(--text-muted);margin:2px 0 6px">The days (and hours) this doctor takes MR calls. RX and Potential doctors show on the MR's Wall and in the Call-day plan on these days. All six days open = no fixed call days.</div>
    <div id="mrd-rows">${mrdRowsHtml(row.mr_days)}</div><button type="button" class="ua-btn" onclick="mrdReset()">Reset to all days</button></div>`;
  h += `<div id="rec-links">${recLinksHtml(type, row)}</div>`;
  if (type === 'doctor') h += `<div id="rec-prods">${recProductsHtml(row)}</div>`;
  $id('rec-body').insertAdjacentHTML('beforeend', `<div style="grid-column:1/-1" id="rec-extras">${h}</div>`);
}
async function recRefreshExtras() {
  try {
    const row = await api(`/${rec.type === 'doctor' ? 'doctors' : 'chemists'}/${rec.id}`); rec.row = row;
    if ($id('rec-links')) $id('rec-links').innerHTML = recLinksHtml(rec.type, row);            // the call-days block is left alone, so nothing typed there is lost
    if ($id('rec-prods')) $id('rec-prods').innerHTML = recProductsHtml(row);
  } catch (e) { notify("Couldn't refresh — " + e.message); }
}
let recLinkTimer;
function recLinkSearch() {
  clearTimeout(recLinkTimer);
  recLinkTimer = setTimeout(async () => {
    const q = $id('rec-link-q').value.trim(), box = $id('rec-link-res');
    if (q.length < 2) { box.innerHTML = ''; return; }
    try {
      const res = await api(`/reports/records?q=${encodeURIComponent(q)}&type=${rec.type === 'doctor' ? 'chemist' : 'doctor'}&limit=8`);
      box.innerHTML = res.rows.length ? res.rows.map(r => `<div class="rec-li pick" onclick="recAddLink(${r.id})"><span>${esc(r.name)}${r.locality ? ' · ' + esc(r.locality) : ''}</span><span class="rp-tag">Link</span></div>`).join('') : '<div class="rec-li" style="color:var(--text-muted)">No match</div>';
    } catch (e) { box.innerHTML = `<div class="rec-li" style="color:#C0392B">${esc(e.message)}</div>`; }
  }, 250);
}
async function recAddLink(otherId) {
  const d = rec.type === 'doctor' ? rec.id : otherId, c = rec.type === 'doctor' ? otherId : rec.id;
  try { await api('/links/doctor-chemist', { method: 'POST', body: JSON.stringify({ doctor_id: d, chemist_id: c }) }); await recRefreshExtras(); } catch (e) { notify("Couldn't link — " + e.message); }
}
async function recUnlink(otherId) {
  if (!confirm('Remove this link (and the products linked through it)?')) return;
  const d = rec.type === 'doctor' ? rec.id : otherId, c = rec.type === 'doctor' ? otherId : rec.id;
  try { await api(`/links/doctor-chemist/${d}/${c}`, { method: 'DELETE' }); await recRefreshExtras(); } catch (e) { notify("Couldn't remove — " + e.message); }
}
async function recAddProduct() {
  const pid = Number($id('rec-prod').value), qty = $id('rec-prod-qty').value;
  if (!pid) return notify('Choose a product.');
  try { await api(`/doctors/${rec.id}/products`, { method: 'POST', body: JSON.stringify({ product_id: pid, quantity: qty ? Number(qty) : null }) }); await recRefreshExtras(); } catch (e) { notify("Couldn't add — " + e.message); }
}
async function recDelProduct(linkId) {
  if (!confirm('Remove this product from the doctor?')) return;
  try { await api(`/doctors/${rec.id}/products/${linkId}`, { method: 'DELETE' }); await recRefreshExtras(); } catch (e) { notify("Couldn't remove — " + e.message); }
}
async function deleteRecordFromEditor() {
  const name = $id('rec-title').textContent.replace(/^Edit [a-z]+ — /, '');
  if (!confirm(`Delete ${name} permanently?\n\nAll its comments, replies, samples, gifts, stock history, payments and photos are deleted too. This cannot be undone.`)) return;
  try {
    await api(`/${rec.type === 'doctor' ? 'doctors' : 'chemists'}/${rec.id}`, { method: 'DELETE' });
    closeRecordEditor();
    if (rec.from === 'history') closeHistory(); else drFlash('Deleted');
    loadDirectory(true);
  } catch (e) { $id('rec-error').textContent = e.message; $id('rec-error').style.display = 'block'; }
}

// ----- filter + sort the comments history -----
// Date added, how long since the last visit, and visits in the last 30 / 60 / 90 days (a visit = a call: comments or samples; one per day)
function histFactsHtml(r) {
  const n = r.days_since_visit;
  const last = r.last_visit_at ? `<b>${stamp(r.last_visit_at)}</b> · ${n === 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago'}` : '<b>Never visited</b>';
  return `<div class="hist-facts"><span>Added <b>${r.created_at ? stamp(r.created_at) : '—'}</b></span><span>Last visit ${last}</span><span>Visits: <b>${Number(r.visits_30 || 0)}</b> in 30 days · <b>${Number(r.visits_60 || 0)}</b> in 60 · <b>${Number(r.visits_90 || 0)}</b> in 90</span></div>`;
}
function histToolsHtml() {
  return `<div class="tools-row"><input type="text" id="hs-q" placeholder="Filter this history…" value="${esc(hs.tools.q)}" oninput="setHistTools('q', this.value)">
    <select id="hs-days" onchange="setHistTools('days', this.value)" aria-label="Period"><option value=""${hs.tools.days === '' ? ' selected' : ''}>All time</option><option value="30"${hs.tools.days === '30' ? ' selected' : ''}>Last 30 days</option><option value="60"${hs.tools.days === '60' ? ' selected' : ''}>Last 60 days</option><option value="90"${hs.tools.days === '90' ? ' selected' : ''}>Last 90 days</option></select>
    <select id="hs-sort" onchange="setHistTools('sort', this.value)" aria-label="Sort"><option value="new"${hs.tools.sort === 'new' ? ' selected' : ''}>Newest first</option><option value="old"${hs.tools.sort === 'old' ? ' selected' : ''}>Oldest first</option></select></div>`;
}
let histToolsTimer;
function setHistTools(key, value) {
  hs.tools[key] = value; hs.tools.focus = key === 'q';
  clearTimeout(histToolsTimer);
  histToolsTimer = setTimeout(() => renderHistory(), key === 'q' ? 250 : 0);
}

// ===== a chemist's stock: counts (MRs) and deliveries (Admin only) =====
async function loadChemStock() {
  try {
    const [chem, events] = await Promise.all([api(`/chemists/${hs.id}`), api(`/chemists/${hs.id}/stock/events`)]);
    hs.stock = chem.stock || []; hs.stockEvents = events;
    if (['comments', 'stock'].includes(hs.tab)) renderHistory();
  } catch (e) { /* the history still shows */ }
}
function histStockEventHtml(e) {
  const items = (e.items || []).map(i => `${esc(i.product_name)} × ${Number(i.quantity).toLocaleString('en-IN')}`).join(', ');
  return `<div class="hist-item commission">
    <div class="hi-head"><b>${e.kind === 'delivery' ? 'Stock delivered' : 'Stock counted on shelf'}</b><span class="when">${dmy(e.created_at)} ${hm(e.created_at)}</span></div>
    <div class="ti-body">${items || '—'}</div>
    ${e.notes ? `<div class="ti-body" style="color:var(--text-muted)">${esc(e.notes)}</div>` : ''}
    ${e.evidence_url ? `<div class="ti-badges">${evidenceHtml(e)}${e.photo_source === 'gallery' ? ' <span class="rp-tag often">from gallery</span>' : ''}</div>` : ''}
    <div style="font-size:12px;color:var(--text-muted)">Recorded by ${esc(e.author_name || '—')}</div></div>`;
}
function histStockHtml() {
  const admin = isAdminUser();
  const rows = hs.stock;
  return `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;flex-wrap:wrap">
      <div style="font-size:14px"><b>${rows.length}</b> product${rows.length === 1 ? '' : 's'} on record · <b>${hs.stockEvents.length}</b> count${hs.stockEvents.length === 1 ? '' : 's'} / deliver${hs.stockEvents.length === 1 ? 'y' : 'ies'}</div>
      ${admin ? `<button class="load-btn" style="width:auto;padding:9px 16px" onclick="dlvToggle()">+ Record delivered stock</button>` : '<span style="font-size:12px;color:var(--text-muted)">Delivered stock is recorded by the Admin.</span>'}</div>
    <div id="dlv-form"></div>
    <div class="panel" style="padding:0;overflow-x:auto"><table class="user-table"><thead><tr><th>Product</th><th>On shelf</th><th>Delivered in total</th><th>Last counted</th><th>Last delivered</th></tr></thead><tbody>
      ${rows.length ? rows.map(s => `<tr><td class="wrap"><b>${esc(s.product_name)}</b></td><td><b>${s.quantity_available}</b></td><td>${s.quantity_supplied_total}</td><td>${s.last_checked_at ? dmy(s.last_checked_at) : '—'}</td><td>${s.last_supplied_at ? dmy(s.last_supplied_at) : '—'}</td></tr>`).join('') : `<tr><td colspan="5" class="loading-row">No stock recorded for this chemist yet.</td></tr>`}
    </tbody></table></div>
    <h4 style="margin:16px 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:0.5px;color:var(--text-muted)">Counts and deliveries</h4>
    ${hs.stockEvents.length ? hs.stockEvents.map(histStockEventHtml).join('') : '<div class="empty-state">No counts or deliveries yet.</div>'}`;
}
async function dlvToggle() {
  if (!isAdminUser()) return;
  const box = $id('dlv-form');
  if (box.innerHTML) { box.innerHTML = ''; return; }
  try {
    if (!hs.catalog) hs.catalog = await api('/products?active=true');
    box.innerHTML = `<div class="panel" style="margin-bottom:12px">
      <b>Newly delivered stock</b> <span style="font-size:12px;color:var(--text-muted)">— adds to what is on the shelf</span>
      <div style="max-height:260px;overflow-y:auto;border:1px solid var(--border);border-radius:8px;margin-top:8px">
        ${hs.catalog.map(p => `<label style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-bottom:1px solid var(--border);font-size:13.5px">
          <input type="checkbox" class="dlv-check" value="${p.id}" onchange="dlvTick(this)" style="width:18px;height:18px">
          <span style="flex:1">${esc(p.name)}<small style="display:block;color:var(--text-muted)">${esc(p.range || '')}</small></span>
          <input type="number" class="dlv-qty" data-product="${p.id}" min="0" disabled placeholder="quantity" style="width:110px;padding:6px 8px;border:1px solid var(--border);border-radius:8px"></label>`).join('')}
      </div>
      <div class="field" style="margin-top:8px"><label>Note (optional)</label><input type="text" id="dlv-notes" maxlength="500"></div>
      <div class="field"><label>Photo (optional)</label><input type="file" id="dlv-file" accept="image/*"></div>
      <div class="modal-error" id="dlv-error"></div>
      <div style="text-align:right"><button class="load-btn" id="dlv-save" style="width:auto;padding:9px 16px" onclick="dlvSave()">Save delivery</button></div></div>`;
  } catch (e) { notify("Couldn't load products — " + e.message); }
}
function dlvTick(cb) { const q = document.querySelector(`.dlv-qty[data-product="${cb.value}"]`); if (q) { q.disabled = !cb.checked; if (!cb.checked) q.value = ''; } }
async function dlvSave() {
  const err = $id('dlv-error'), btn = $id('dlv-save'), fail = (m) => { err.textContent = m; err.style.display = 'block'; };
  err.style.display = 'none';
  const items = [];
  for (const cb of document.querySelectorAll('.dlv-check:checked')) {
    const q = document.querySelector(`.dlv-qty[data-product="${cb.value}"]`), v = q ? String(q.value).trim() : '';
    if (!/^\d+$/.test(v)) return fail('Enter a quantity (a whole number) for every ticked product.');
    items.push({ product_id: Number(cb.value), quantity: Number(v) });
  }
  if (!items.length) return fail('Tick at least one product.');
  btn.disabled = true; btn.textContent = 'Saving…';
  try {
    const body = { entry_type: 'supply', items, notes: $id('dlv-notes').value.trim() || null };
    const file = $id('dlv-file').files[0];
    if (file) { const up = await apiUpload(file); body.evidence_url = up.url; body.photo_source = 'gallery'; }
    await api(`/chemists/${hs.id}/stock/batch`, { method: 'POST', body: JSON.stringify(body) });
    await loadChemStock();
  } catch (e) { fail(e.message); btn.disabled = false; btn.textContent = 'Save delivery'; }
}
