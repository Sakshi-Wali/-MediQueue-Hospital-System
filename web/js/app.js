'use strict';
/* MediQueue front end. It only DISPLAYS what the C engine returns.
   The waiting order (state.queue) comes from the C heap - this file never sorts patients. */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtWait = s => s == null ? '-' : s < 60 ? Math.round(s) + ' sec' : (s / 60).toFixed(1) + ' min';

/* ---------- DEMO DATA: used ONLY when the C engine cannot be reached ----------
   Fictional patients. The queue order below is written by hand for display.   */
const DEMO = (() => {
  const rank = { Emergency: 1, Urgent: 2, Normal: 3 };
  const rows = [
    [1, 'Aarav Sharma', 34, 'M', 'Mild fever and cough', '5550101', 'Normal', 'Waiting', '09:02:10'],
    [2, 'Meera Nair', 67, 'F', 'Chest pain', '5550102', 'Emergency', 'In Progress', '09:05:42'],
    [3, 'Rohan Das', 25, 'M', 'Sprained ankle', '5550103', 'Urgent', 'Waiting', '09:07:15'],
    [4, 'Sana Khan', 41, 'F', 'Routine check-up', '-', 'Normal', 'Waiting', '09:10:03'],
    [5, 'Karan Mehta', 52, 'M', 'Difficulty breathing', '5550105', 'Emergency', 'Waiting', '09:12:30'],
    [6, 'Lata Iyer', 29, 'F', 'Deep cut on hand', '5550106', 'Urgent', 'Waiting', '09:15:48'],
    [7, 'Dev Patel', 8, 'M', 'Fever', '5550107', 'Normal', 'Completed', '08:40:00'],
    [8, 'Isha Rao', 36, 'F', 'Migraine', '5550108', 'Urgent', 'Waiting', '09:20:21']];
  const queue = [5, 3, 6, 8, 1, 4];                       // hand-written demo order
  const patients = rows.map(r => ({ id: r[0], displayId: 'P' + String(r[0]).padStart(3, '0'), name: r[1], age: r[2], gender: r[3],
    symptoms: r[4], phone: r[5], priority: r[6], priorityRank: rank[r[6]], status: r[7], regDate: '2026-11-05', regTime: r[8],
    registeredAt: 0, calledAt: 0, completedAt: 0, arrivalSeq: r[0], queuePosition: 0, patientsAhead: 0, estimatedWaitMin: 0 }));
  queue.forEach((id, i) => { const p = patients.find(x => x.id === id); p.queuePosition = i + 1; p.patientsAhead = i; p.estimatedWaitMin = i * 10; });
  return { ok: true, demo: true, nextId: 9, queue, patients, daily: [{ date: '2026-11-05', count: 8, registered: 8, emergency: 2, urgent: 3, normal: 3, waiting: 6, inProgress: 1, completed: 1, avgWaitSeconds: 540 }],
    stats: { total: 8, waiting: 6, inProgress: 1, completed: 1, byPriority: { emergency: 2, urgent: 3, normal: 3 },
             waitingByPriority: { emergency: 1, urgent: 3, normal: 2 }, avgWaitSeconds: 540, avgConsultMinutes: 10, consultSource: 'default', consultSamples: 0, skippedLines: 0 } };
})();

let S = DEMO, live = false, route = 'dashboard', engineReason = '';
let N = { items: [], settings: { autoSms: true }, provider: null }, knownMax = null, seenId = 0, notesTimer;
const NF = { st: '' };
try { seenId = +localStorage.getItem('hpq_seen') || 0; } catch (e) { }
const F = { q: '', pri: '', st: '', from: '', to: '', ids: null };
let RD = null, B = [];

const byId = id => S.patients.find(p => p.id === id);
const waiting = () => S.queue.map(byId);
const inProg = () => S.patients.filter(p => p.status === 'In Progress');
const done = () => S.patients.filter(p => p.status.toLowerCase() === 'Completed');
const pri = p => `<span class="badge ${p.priority.toLowerCase()}">${p.priority}</span>`;
const stat = p => `<span class="st ${p.status.replace(' ', '').toLowerCase()}">${p.status}</span>`;
const pos = p => `<span class="pos ${p.queuePosition === 1 ? 'first' : ''}">${p.queuePosition}</span>`;
const empty = (t, s) => `<div class="empty"><b>${t}</b>${s || ''}</div>`;
const table = (heads, rows) => `<div class="tw"><table><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;

/* ---------- talking to the server ---------- */
async function api(path, body) {
  const opt = body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  const r = await fetch(path, opt);
  return r.json();
}
function busy(on) { $('#busy').hidden = !on; }
let toastTimer;
function toast(msg, bad) {
  const t = $('#toast'); t.textContent = msg; t.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.className = '', 4500);
}
async function run(fn) { busy(true); try { await fn(); } catch (e) { toast('Error: ' + e.message, true); } finally { busy(false); } }
function needLive() {
  if (live) return true;
  toast('DEMO MODE: this action needs the C engine. Start the server first (see setup steps).', true);
  return false;
}
const EV = { registered: 'Registered', approaching: 'Turn approaching', called: 'Patient called', completed: 'Consultation completed', manual: 'Manual SMS' };
const DEMO_N = { settings: { autoSms: true }, provider: { label: 'Simulated (no real SMS is sent)', real: false, configured: true }, items: [
  { id: 3, createdAt: '2026-11-05T09:21:05', event: 'called', channel: 'sms', displayId: 'P002', patientName: 'Meera Nair', phone: '5550102', message: 'Hello Meera Nair, it is your turn. Please go to the consultation room now.', status: 'Sent (Simulated)', statusDetail: 'Simulated only - no real message was sent.' },
  { id: 2, createdAt: '2026-11-05T09:21:04', event: 'called', channel: 'in-app', displayId: 'P002', patientName: 'Meera Nair', phone: '5550102', message: 'Hello Meera Nair, it is your turn. Please go to the consultation room now.', status: 'Delivered (in-app)', statusDetail: 'Shown on the staff dashboard' },
  { id: 1, createdAt: '2026-11-05T09:10:03', event: 'approaching', channel: 'sms', displayId: 'P004', patientName: 'Sana Khan', phone: '-', message: 'Hello Sana Khan, your turn is approaching.', status: 'Failed', statusDetail: 'No phone number on record.' }] };
const stClass = t => t.startsWith('Sent') ? 'sent' : t.startsWith('Failed') ? 'failed' : t.startsWith('Pending') ? 'pending' : 'ok';
const maxNoteId = () => N.items.reduce((m, i) => Math.max(m, i.id), 0);

function popNote(i) {                                    // small in-app notification popup
  const d = document.createElement('div');
  d.className = 'pop';
  d.innerHTML = `<b>🔔 ${esc(EV[i.event] || i.event)}</b><br>${esc(i.message)}`;
  $('#pop').appendChild(d);
  setTimeout(() => d.remove(), 7000);
}
function updateBadge() {
  const n = live ? N.items.filter(i => i.channel === 'in-app' && i.id > seenId).length : 0;
  const b = $('#nbadge'); b.hidden = !n; b.textContent = n;
}
async function loadNotes() {
  if (!live) { N = DEMO_N; updateBadge(); return; }
  const r = await api('/api/notifications');
  if (!r.ok) return;
  N = r;
  if (knownMax !== null)
    N.items.filter(i => i.id > knownMax && i.channel === 'in-app').reverse().slice(-3).forEach(popNote);
  knownMax = maxNoteId();
  updateBadge();
  clearTimeout(notesTimer);                              // an SMS is Pending: look again shortly
  if (N.items.some(i => i.status === 'Pending'))
    notesTimer = setTimeout(async () => { try { await loadNotes(); } catch (e) { } if (route === 'notifications') render(); }, 1800);
}
async function loadBackups() {
  if (!live) { B = []; return; }
  const r = await api('/api/backups');
  B = r.ok ? r.backups : [];
}
async function connect() {
  try {
    const r = await Promise.race([api('/api/ping'), new Promise((_, no) => setTimeout(no, 3000))]);
    live = !!(r && r.ok);
    engineReason = live ? '' : ((r && r.reason) || '');
  } catch (e) { live = false; engineReason = ''; }
  await refresh();
}
async function refresh(silent) {
  if (live) {
    try {
      const r = await api('/api/state');
      if (!r.ok) throw new Error(r.error);
      S = r;
      try { await loadNotes(); } catch (e) { }
      try { await loadBackups(); } catch (e) { }
    } catch (e) { live = false; S = DEMO; toast('Lost connection to the C engine - showing DEMO data.', true); }
  } else { S = DEMO; await loadNotes(); }
  banner();
  if (!silent || (route !== 'register' && route !== 'records')) render();
}
function banner() {
  const b = $('#banner');
  b.className = live ? 'live' : 'demo';
  b.innerHTML = live ? '● Connected to the C priority-queue engine (engine.exe, started by the local server)' +
    (S.stats && S.stats.skippedLines ? `<br>⚠ ${S.stats.skippedLines} damaged or duplicate line(s) in patients.txt were ignored (the original is copied to a safety backup before the next change).` : '')
    : '⚠ DEMO MODE - sample data only. NOT connected to the C program. <button class="sm" data-act="retry">Retry connection</button>' +
      (engineReason ? '<br>Why: ' + esc(engineReason) : '');
}

/* ---------- pages ---------- */
function dashCharts() {
  const s = S.stats, mx = Math.max(1, s.waiting, s.inProgress, s.completed);
  const hb = (l, v) => `<div class="small">${l}: <b>${v}</b></div><div class="bar"><i style="width:${v / mx * 100}%"></i></div>`;
  const days = S.daily.slice(-7), dm = Math.max(1, ...days.map(d => d.registered)), h = v => v / dm * 100;
  const cols = days.map(d => `<div class="col"><div class="sbar" title="${esc(d.date)}: ${d.registered} registered"><i class="e" style="height:${h(d.emergency)}%"></i><i class="u" style="height:${h(d.urgent)}%"></i><i class="n" style="height:${h(d.normal)}%"></i></div><span>${esc(d.date.slice(5))}<br><b>${d.registered}</b></span></div>`).join('');
  const nxt = S.queue.slice(0, 6).map(byId), wm = Math.max(1, ...nxt.map(p => p.estimatedWaitMin));
  return `<div class="two">
    <div class="card"><h2>Patient status</h2>${hb('Waiting', s.waiting)}${hb('In consultation', s.inProgress)}${hb('Completed', s.completed)}</div>
    <div class="card"><h2>Registrations - last 7 days</h2>${days.length ? `<div class="cols">${cols}</div><p class="small muted">Stacked by priority: <span class="badge emergency">Emergency</span> <span class="badge urgent">Urgent</span> <span class="badge normal">Normal</span></p>` : empty('No registrations yet')}</div></div>
    <div class="card"><h2>Estimated wait for the next patients (from the C queue)</h2>${nxt.length ? nxt.map(p => `<div class="small">${pos(p)} ${esc(p.name)} ${pri(p)} · about <b>${p.estimatedWaitMin}</b> min</div><div class="bar"><i style="width:${p.estimatedWaitMin / wm * 100}%"></i></div>`).join('') : empty('Queue is empty')}</div>`;
}
function backupCard() {
  const rows = B.map(b => `<tr><td>${esc(b.name)}</td><td>${esc(b.kind)}</td><td>${new Date(b.modified).toLocaleString()}</td><td>${b.records}</td><td><button class="sm sec" data-act="askRestore" data-id="${esc(b.name)}">Restore</button></td></tr>`).join('');
  return `<div class="card"><h2>Backup &amp; restore</h2>
    <p class="muted small">A backup is a dated copy of patients.txt. Restoring replaces the current records (a safety copy is made first) and the C program rebuilds the priority queue from the restored file.</p>
    <button class="sec" data-act="backup">Create backup now</button>
    <div style="margin-top:12px">${live ? (B.length ? table(['File', 'Type', 'Created', 'Records', ''], rows) : empty('No backups yet', 'Click "Create backup now".')) : '<p class="note">DEMO MODE: backup and restore need the C engine.</p>'}</div></div>`;
}
const csvUrl = o => '/api/export.csv?' + new URLSearchParams(Object.fromEntries(Object.entries(o).filter(e => e[1]))).toString();

const pages = {
  dashboard() {
    const s = S.stats, w = s.waitingByPriority, tot = w.emergency + w.urgent + w.normal;
    const a = tot ? w.emergency / tot * 100 : 0, b = a + (tot ? w.urgent / tot * 100 : 0);
    const bg = tot ? `conic-gradient(var(--red) 0 ${a}%,var(--amber) ${a}% ${b}%,var(--teal) ${b}% 100%)` : 'var(--line)';
    const cards = [['Total patients', s.total, ''], ['Waiting', s.waiting, ''], ['Emergency waiting', w.emergency, 'emergency'],
      ['Urgent waiting', w.urgent, 'urgent'], ['Normal waiting', w.normal, 'normal'], ['In consultation', s.inProgress, ''], ['Completed', s.completed, '']];
    const next = S.queue.length ? byId(S.queue[0]) : null, cur = inProg();
    return `<div class="grid">${cards.map(c => `<div class="stat ${c[2]}"><b>${c[1]}</b><span>${c[0]}</span></div>`).join('')}</div>
    <div class="two">
      <div class="card"><h2>Waiting patients by priority</h2><div class="row" style="flex-wrap:nowrap">
        <div class="donut" style="background:${bg}"><i>${tot}</i></div>
        <div><p><span class="badge emergency">Emergency</span> ${w.emergency}</p><p><span class="badge urgent">Urgent</span> ${w.urgent}</p><p><span class="badge normal">Normal</span> ${w.normal}</p></div></div></div>
      <div class="card"><h2>Next in line (from the C queue)</h2>${next ? `<p><b>${esc(next.name)}</b> ${pri(next)}<br><span class="muted">${next.displayId} · ${esc(next.symptoms)}</span></p>` : empty('Queue is empty', 'No patients are waiting.')}
        <h2>Currently consulting</h2>${cur.length ? cur.map(p => `<p>${esc(p.name)} ${pri(p)} <span class="muted">${p.displayId}</span></p>`).join('') : '<p class="muted">Nobody right now.</p>'}</div>
    </div>${dashCharts()}`;
  },

  register() {
    return `<div class="card"><h2>Register a new patient</h2>
    <p class="muted small">Patient ID: <b id="nextId">P${String(S.nextId).padStart(3, '0')}</b> (assigned automatically). Date and time are stamped by the C program at registration.</p>
    <form id="regForm" novalidate>
      <label>Name *</label><input name="name" maxlength="49" autocomplete="off"><div class="err" data-for="name"></div>
      <div class="row"><div><label>Age *</label><input name="age" type="number" min="0" max="120"><div class="err" data-for="age"></div></div>
        <div><label>Gender (optional)</label><select name="gender"><option value="">Not specified</option><option>M</option><option>F</option><option>O</option></select></div>
        <div><label>Phone (optional, fictional)</label><input name="phone" placeholder="e.g. 5550123" autocomplete="off"><div class="err" data-for="phone"></div></div></div>
      <label>Symptoms *</label><textarea name="symptoms" rows="2" maxlength="99"></textarea><div class="err" data-for="symptoms"></div>
      <label>Priority *</label><div class="prio">
        <label><input type="radio" name="priority" value="Emergency"> <span class="badge emergency">Emergency</span></label>
        <label><input type="radio" name="priority" value="Urgent"> <span class="badge urgent">Urgent</span></label>
        <label><input type="radio" name="priority" value="Normal"> <span class="badge normal">Normal</span></label></div><div class="err" data-for="priority"></div>
      <p><button type="submit">Register patient</button></p></form></div><div id="regResult"></div>`;
  },

  queue() {
    const q = waiting();
    return `<div class="card"><h2>Waiting queue</h2><p class="muted small">Order produced by the C heap: Emergency → Urgent → Normal, then arrival order. Waiting time is an estimate: ${S.stats.avgConsultMinutes || 10} min per patient (${S.stats.consultSource === 'measured' ? 'measured from your completed consultations' : 'default assumption until 3 consultations are completed'}).</p>
    ${q.length ? table(['Pos', 'ID', 'Name', 'Priority', 'Arrival', 'Status', 'Ahead', 'Est. wait'],
      q.map(p => `<tr><td>${pos(p)}</td><td>${p.displayId}</td><td>${esc(p.name)}</td><td>${pri(p)}</td><td>${p.regTime}</td><td>${stat(p)}</td><td>${p.patientsAhead}</td><td>~${p.estimatedWaitMin} min</td></tr>`).join(''))
      : empty('The queue is empty', 'Register a patient to see them here.')}</div>`;
  },

  manage() {
    const cur = inProg(), q = waiting(), dn = done();
    return `<div class="card"><h2>Call next patient</h2><p class="muted small">The C program removes the top of the heap (highest priority, earliest arrival).</p>
      <button class="big" data-act="callNext">Call Next Patient</button> <span class="muted small">${q.length} waiting</span></div>
    <div class="card"><h2>Currently in consultation</h2>${cur.length ? cur.map(p => `<div class="item"><div class="grow"><b>${esc(p.name)}</b> ${pri(p)}<br><span class="muted small">${p.displayId} · ${esc(p.symptoms)}</span></div><button class="sm" data-act="askComplete" data-id="${p.id}">Mark complete</button></div>`).join('') : empty('No one is in consultation', 'Use "Call Next Patient".')}</div>
    <div class="card"><h2>Waiting patients (${q.length})</h2>${q.length ? q.map(p => `<div class="item">${pos(p)}<div class="grow">${esc(p.name)} <span class="muted small">${p.displayId}</span></div>${pri(p)}</div>`).join('') : empty('Nobody is waiting')}</div>
    <div class="card"><h2>Completed (${dn.length})</h2>${dn.length ? dn.map(p => `<div class="item"><div class="grow">${esc(p.name)} <span class="muted small">${p.displayId}</span></div>${pri(p)} ${stat(p)}</div>`).join('') : empty('No completed consultations yet')}</div>
    ${backupCard()}<div class="card"><h2>Demo data</h2><button class="sec" data-act="sample">Add 6 demo patients (via C)</button></div>`;
  },

  records() {
    return `<div class="card"><h2>Patient records</h2>
    <div class="row"><input id="q" placeholder="Search by ID (P003) or name" value="${esc(F.q)}">
      <select id="fPri"><option value="">All priorities</option>${['Emergency', 'Urgent', 'Normal'].map(x => `<option ${F.pri === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
      <select id="fSt"><option value="">All statuses</option>${['Waiting', 'In Progress', 'Completed'].map(x => `<option ${F.st === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
      <input id="fFrom" type="date" title="From date" value="${esc(F.from)}"><input id="fTo" type="date" title="To date" value="${esc(F.to)}"></div>
    <div class="row" style="margin-top:8px"><span class="small muted">Dates = registration date (from / to).</span><button class="sm sec" data-act="today">Today</button><button class="sm sec" data-act="clearFilters">Clear filters</button><button class="sm" data-act="csvFiltered">Export CSV (current filters)</button></div>
    <p class="muted small">${live ? 'Text search is done by the C program (searchByName / findIndexById). Priority, status and date filters only hide rows on screen.' : 'Demo mode: text search is a simple on-screen filter.'}</p>
    <div id="recTable">${recTable()}</div></div>`;
  },

  notifications() {
    const first = S.queue.slice(0, 3).map(byId), pr = N.provider || {};
    const items = N.items.filter(i => !NF.st || i.status.startsWith(NF.st));
    const t = x => new Date(x).toLocaleString();
    return `<div class="card"><h2>SMS settings</h2>
      <p>Provider: <b>${esc(pr.label || 'Simulated')}</b> ${pr.real ? '' : '<span class="tag">SIMULATED</span>'}${pr.configured === false ? ' <span class="tag" style="background:var(--red)">NOT CONFIGURED</span>' : ''}</p>
      <label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" style="width:auto" data-act="toggleSms" ${N.settings.autoSms ? 'checked' : ''}> Automatically queue a simulated SMS with every event</label>
      <p class="note">No real SMS is ever sent by this project: no SMS provider is configured. Phone numbers are fictional. A real SMS gateway would need an account, an API key and usually a paid plan.</p></div>
    <div class="card"><h2>Turn approaching (top 3 in the C queue)</h2>
      ${first.length ? first.map(p => `<div class="item">${pos(p)}<div class="grow"><b>${esc(p.name)}</b> ${pri(p)}<br><span class="muted small">${p.displayId} · phone ${esc(p.phone)} (fictional)</span></div>
        <button class="sm sec" data-act="smsNow" data-id="${p.id}">Send simulated SMS</button></div>`).join('') : empty('Nobody is waiting')}</div>
    <div class="card"><h2>Notification history</h2>
      ${live ? '' : '<p class="note">DEMO MODE: these are sample entries, not real history.</p>'}
      <div class="row"><select id="nSt"><option value="">All statuses</option>${['Pending', 'Sent', 'Failed', 'Delivered'].map(x => `<option value="${x}" ${NF.st === x ? 'selected' : ''}>${x}</option>`).join('')}</select><span></span></div>
      ${items.length ? table(['Date & time', 'Event', 'Patient', 'Channel', 'Message', 'Status', ''],
        items.map(i => `<tr><td>${t(i.createdAt)}</td><td>${esc(EV[i.event] || i.event)}</td><td>${esc(i.patientName)}<br><span class="muted small">${esc(i.displayId)}</span></td>
          <td>${i.channel === 'sms' ? 'SMS ' + esc(i.phone) : 'In-app'}</td><td class="msg">${esc(i.message)}</td>
          <td><span class="ns ${stClass(i.status)}">${esc(i.status)}</span><br><span class="muted small">${esc(i.statusDetail || '')}</span></td>
          <td>${i.status === 'Failed' && i.channel === 'sms' ? `<button class="sm sec" data-act="retrySms" data-id="${i.id}">Retry</button>` : ''}</td></tr>`).join(''))
        : empty('No notifications yet', 'They appear when patients are registered, approaching, called or completed.')}</div>`;
  },

  reports() {
    const s = S.stats, b = s.byPriority, max = Math.max(1, b.emergency, b.urgent, b.normal);
    const days = S.daily, sel = days.find(d => d.date === RD) || days[days.length - 1];
    const bar = (l, v, m) => `<div class="small">${l}: <b>${v}</b></div><div class="bar"><i style="width:${v / m * 100}%"></i></div>`;
    const dayRows = days.map(d => `<tr><td><button class="sm sec" data-act="pickDay" data-id="${esc(d.date)}">${esc(d.date)}</button></td><td>${d.registered}</td><td>${d.emergency}</td><td>${d.urgent}</td><td>${d.normal}</td><td>${d.completed}</td><td>${fmtWait(d.avgWaitSeconds)}</td><td><button class="sm" data-act="csvDay" data-id="${esc(d.date)}">CSV</button></td></tr>`).join('');
    const dayList = sel ? S.patients.filter(p => p.regDate === sel.date) : [];
    return `<div class="grid"><div class="stat"><b>${s.total}</b><span>Total registered</span></div><div class="stat"><b>${s.completed}</b><span>Consultations completed</span></div>
      <div class="stat"><b>${fmtWait(s.avgWaitSeconds)}</b><span>Average waiting time</span></div><div class="stat"><b>${s.avgConsultMinutes} min</b><span>Consultation length used for estimates (${s.consultSource})</span></div></div>
    <div class="card"><h2>Patients by priority (all time)</h2>${bar('Emergency', b.emergency, max)}${bar('Urgent', b.urgent, max)}${bar('Normal', b.normal, max)}</div>
    <div class="card"><h2>Daily reports</h2><p class="muted small">One row per registration date. Click a date to see that day's report below.</p>
      ${days.length ? table(['Date', 'Registered', 'Emergency', 'Urgent', 'Normal', 'Completed', 'Avg wait', ''], dayRows) : empty('No registrations yet')}</div>
    ${sel ? `<div class="card"><h2>Report for ${esc(sel.date)}</h2>
      <div class="grid"><div class="stat"><b>${sel.registered}</b><span>Registered</span></div><div class="stat"><b>${sel.completed}</b><span>Completed</span></div>
        <div class="stat"><b>${sel.waiting}</b><span>Still waiting</span></div><div class="stat"><b>${sel.inProgress}</b><span>In consultation</span></div>
        <div class="stat"><b>${fmtWait(sel.avgWaitSeconds)}</b><span>Average wait</span></div></div>
      ${table(['ID', 'Name', 'Priority', 'Status', 'Time'], dayList.map(p => `<tr><td>${p.displayId}</td><td>${esc(p.name)}</td><td>${pri(p)}</td><td>${stat(p)}</td><td>${p.regTime}</td></tr>`).join(''))}</div>` : ''}
    <div class="card"><button data-act="csv">Export all records to CSV</button> <span class="muted small">Average wait = time from registration until the patient was called.</span></div>`;
  }
};
const titles = { dashboard: 'Dashboard', register: 'Register Patient', queue: 'Patient Queue', manage: 'Queue Management', records: 'Patient Records', notifications: 'Notifications', reports: 'Reports' };

function recTable() {
  const q = F.q.trim().toLowerCase();
  const rows = S.patients.filter(p =>
    (live ? (!q || (F.ids && F.ids.has(p.id))) : (!q || p.name.toLowerCase().includes(q) || p.displayId.toLowerCase() === q)) &&
    (!F.pri || p.priority === F.pri) && (!F.st || p.status === F.st) &&
    (!F.from || p.regDate >= F.from) && (!F.to || p.regDate <= F.to));

  return rows.length ? table(['ID', 'Name', 'Age', 'Priority', 'Status', 'Registered', ''],
    rows.map(p => `<tr>
      <td>${p.displayId}</td>
      <td>${esc(p.name)}</td>
      <td>${p.age}</td>
      <td>${pri(p)}</td>
      <td>${stat(p)}</td>
      <td>${p.regDate} ${p.regTime}</td>
      <td>
        <button class="sm sec" data-act="view" data-id="${p.id}">View</button>
        ${p.archived ? '<span>Archived</span>' :
          p.status === 'completed' ? `<button class="sm sec" data-act="archive" data-id="${p.id}">Archive</button>` : ''}
      </td>
    </tr>`).join(''))
    : empty('No matching records', 'Try clearing the search or filters.');
}

function showRecTable() { const el = $('#recTable'); el.innerHTML = recTable(); labelTables(el); }
function labelTables(root) {                              // mobile: each table row becomes a labelled card
  root.querySelectorAll('table').forEach(t => {
    t.classList.add('stack');
    const heads = [...t.querySelectorAll('thead th')].map(h => h.textContent);
    t.querySelectorAll('tbody tr').forEach(tr => [...tr.children].forEach((td, i) => td.setAttribute('data-label', heads[i] || '')));
  });
}
function render() {
  $('#view').innerHTML = pages[route]();
  labelTables($('#view'));
  $('#title').textContent = titles[route];
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.dataset.r === route));
  document.body.classList.remove('nav-open');
  if (route === 'notifications' && live) { seenId = maxNoteId(); try { localStorage.setItem('hpq_seen', seenId); } catch (e) { } }
  updateBadge();
}

/* ---------- events ---------- */
const dlg = $('#dlg');
function modal(html) { dlg.innerHTML = html + '<p style="text-align:right"><button class="ghost" data-act="close">Close</button></p>'; dlg.showModal(); }

const actions = {
  menu: () => document.body.classList.toggle('nav-open'),
  close: () => dlg.close(),
  theme() {
    const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('hpq_theme', t); } catch (e) { }
  },
  retry: () => run(connect),
  callNext() {
    if (!needLive()) return;
    run(async () => {
      const r = await api('/api/call-next', {});
      if (!r.ok) { toast(r.error, true); return; }
      toast(`Now calling ${r.patient.name} (${r.patient.displayId})`);
      await refresh();
    });
  },
  askComplete(id) {
    if (!needLive()) return;
    const p = byId(id);
    dlg.innerHTML = `<h2>Confirm</h2><p>Mark the consultation for <b>${esc(p.name)}</b> (${p.displayId}) as complete?</p>
      <p style="text-align:right"><button class="ghost" data-act="close">Cancel</button> <button data-act="doComplete" data-id="${id}">Yes, complete</button></p>`;
    dlg.showModal();
  },
  doComplete(id) {
    dlg.close();
    run(async () => {
      const r = await api('/api/complete', { id });
      if (!r.ok) { toast(r.error, true); return; }
      toast('Consultation completed.');
      await refresh();
    });
  },
  archive(id) {
    if (!needLive()) return;
    const p = byId(id);
    if (!confirm(`Archive ${p.name}? Their details will remain available in Patient Records.`)) return;

    run(async () => {
      const r = await api('/api/archive', { id });
      if (!r.ok) { toast(r.error, true); return; }
      toast('Patient archived successfully.');
      await refresh();
    });
  },
  view(id) {
    const p = byId(id), t = x => x ? new Date(x * 1000).toLocaleString() : '-';
    modal(`<h2>${esc(p.name)} ${pri(p)}</h2><dl><dt>Patient ID</dt><dd>${p.displayId}</dd><dt>Age / gender</dt><dd>${p.age} / ${esc(p.gender)}</dd>
      <dt>Symptoms</dt><dd>${esc(p.symptoms)}</dd><dt>Phone</dt><dd>${esc(p.phone)}</dd><dt>Status</dt><dd>${stat(p)}</dd>
      <dt>Registered</dt><dd>${p.regDate} ${p.regTime}</dd><dt>Arrival no.</dt><dd>${p.arrivalSeq}</dd>
      <dt>Queue position</dt><dd>${p.queuePosition || '-'}</dd><dt>Called at</dt><dd>${t(p.calledAt)}</dd><dt>Completed at</dt><dd>${t(p.completedAt)}</dd></dl>`);
  },
  backup() {
    if (!needLive()) return;
    run(async () => { const r = await api('/api/backup', {}); toast(r.ok ? 'Backup created: ' + r.file : r.error, !r.ok); await loadBackups(); render(); });
  },
  sample() {
    if (!needLive()) return;
    if (!confirm('Add 6 fictional demo patients to the real patient file?')) return;
    run(async () => { const r = await api('/api/load-sample', {}); toast(r.ok ? r.message : r.error, !r.ok); await refresh(); });
  },
  csv() { if (needLive()) location.href = csvUrl({}); },
  csvFiltered() { if (needLive()) location.href = csvUrl({ from: F.from, to: F.to, status: F.st, priority: F.pri }); },
  csvDay(date) { if (needLive()) location.href = csvUrl({ from: date, to: date }); },
  pickDay(date) { RD = date; render(); },
  today() { const d = new Date(), t = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); F.from = F.to = t; render(); },
  clearFilters() { Object.assign(F, { q: '', pri: '', st: '', from: '', to: '', ids: null }); render(); },
  askRestore(name) {
    if (!needLive()) return;
    const b = B.find(x => x.name === name);
    dlg.innerHTML = `<h2>Restore from backup?</h2><p><b>${esc(name)}</b> contains <b>${b ? b.records : '?'}</b> patient record(s).</p>
      <p>This <b>replaces ALL current patient records</b>. A safety copy of the current data is saved first, so you can undo it by restoring that copy.</p>
      <p style="text-align:right"><button class="ghost" data-act="close">Cancel</button> <button data-act="doRestore" data-id="${esc(name)}">Yes, restore</button></p>`;
    dlg.showModal();
  },
  doRestore(name) {
    dlg.close();
    run(async () => {
      const r = await api('/api/restore', { file: name });
      if (!r.ok) { toast(r.error, true); return; }
      toast(`Restored ${r.records} record(s). Safety copy: ${r.safetyBackup || 'none (there was no previous data)'}`);
      await refresh();
    });
  },
  smsNow(id) {
    if (!needLive()) return;
    run(async () => {
      const r = await api('/api/notifications/sms', { id });
      toast(r.ok ? 'Simulated SMS queued (nothing is really sent).' : r.error, !r.ok);
      await loadNotes(); render();
    });
  },
  retrySms(id) {
    if (!needLive()) return;
    run(async () => { const r = await api('/api/notifications/retry', { id }); if (!r.ok) toast(r.error, true); await loadNotes(); render(); });
  },
  toggleSms(id, b) {
    if (!needLive()) { b.checked = !b.checked; return; }
    run(async () => { const r = await api('/api/notifications/settings', { autoSms: b.checked }); if (!r.ok) toast(r.error, true); await loadNotes(); render(); });
  }
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b && actions[b.dataset.act]) actions[b.dataset.act](+b.dataset.id || b.dataset.id, b);
});

document.addEventListener('submit', e => {
  if (e.target.id !== 'regForm') return;
  e.preventDefault();
  const f = e.target, d = Object.fromEntries(new FormData(f)), err = {};
  d.name = (d.name || '').trim(); d.phone = (d.phone || '').trim(); d.symptoms = (d.symptoms || '').trim();
  if (!/^[A-Za-z .'-]{2,49}$/.test(d.name)) err.name = 'Name: 2-49 characters, letters, spaces, . - \' only.';
  const age = Number(d.age);
  if (d.age === '' || !Number.isInteger(age) || age < 0 || age > 120) err.age = 'Age must be a whole number from 0 to 120.';
  if (!d.symptoms || d.symptoms.length > 99 || d.symptoms.includes('|')) err.symptoms = 'Symptoms required (max 99 characters, no | character).';
  if (d.phone && !(/^\+?\d+$/.test(d.phone) && d.phone.length >= 7 && d.phone.length <= 14)) err.phone = 'Phone must be 7-14 digits.';
  if (!d.priority) err.priority = 'Please choose a priority.';
  f.querySelectorAll('.err').forEach(el => el.textContent = err[el.dataset.for] || '');
  if (Object.keys(err).length || !needLive()) return;
  run(async () => {
    const r = await api('/api/register', d);
    if (!r.ok) { toast(r.error, true); return; }
    const p = r.patient;
    $('#regResult').innerHTML = `<div class="card" style="border-color:var(--green)"><h2>✔ Patient registered</h2>
      <p><b>${esc(p.name)}</b> · ID <b>${p.displayId}</b> · ${pri(p)}</p><p>Queue position: <b>${p.queuePosition}</b> (${p.patientsAhead} ahead, about ${p.estimatedWaitMin} min estimated wait)</p></div>`;
    f.reset(); toast('Patient registered successfully.');
    await refresh(true);
    const n = $('#nextId'); if (n) n.textContent = 'P' + String(S.nextId).padStart(3, '0');
  });
});

let timer;
document.addEventListener('input', e => {
  if (e.target.id !== 'q') return;
  F.q = e.target.value; clearTimeout(timer);
  timer = setTimeout(async () => {
    F.ids = null;
    if (live && F.q.trim()) {
      try { const r = await api('/api/search?q=' + encodeURIComponent(F.q.trim())); F.ids = new Set(r.ok ? r.ids : []); } catch (x) { F.ids = new Set(); }
    }
    showRecTable();
  }, 250);
});
document.addEventListener('change', e => {
  const map = { fPri: 'pri', fSt: 'st', fFrom: 'from', fTo: 'to' };
  if (e.target.id === 'nSt') { NF.st = e.target.value; render(); return; }
  if (map[e.target.id]) { F[map[e.target.id]] = e.target.value; showRecTable(); }
});

function onRoute() { const r = location.hash.slice(2); route = pages[r] ? r : 'dashboard'; render(); }
window.addEventListener('hashchange', onRoute);
setInterval(() => { if (live && !document.hidden && !dlg.open) refresh(true); }, 8000);

try { document.documentElement.dataset.theme = localStorage.getItem('hpq_theme') || 'light'; } catch (e) { }
onRoute(); banner();
run(connect);
