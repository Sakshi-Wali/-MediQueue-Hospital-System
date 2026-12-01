'use strict';
// notifications.js - notification history + simulated SMS.
// Pure bookkeeping: it never touches the C priority queue. It only READS
// patient data that the C engine returned.
const fs = require('fs'), path = require('path');

const FILE = process.env.NOTIFICATIONS_FILE || path.join(__dirname, '..', 'notifications.json');
const APPROACH_AT = Number(process.env.APPROACH_AT) || 3;     // "approaching" = in the first N places
const SMS_DELAY_MS = Number(process.env.SMS_DELAY_MS) || 1500; // how long an SMS stays "Pending"
const MAX_ITEMS = 500;
const PROVIDER = (process.env.SMS_PROVIDER || 'simulated').toLowerCase();

/* SMS providers. Only the simulated one exists. A real provider (Twilio, etc.) would be
   added here as another entry with the same send() shape - see the explanation in the guide. */
const providers = {
  simulated: {
    label: 'Simulated (no real SMS is sent)', real: false,
    async send() { return { ok: true, status: 'Sent (Simulated)', detail: 'Simulated only - no real message was sent.' }; }
  }
};

const MSG = {
  registered: p => `Hello ${p.name}, you are registered (ID ${p.displayId}, ${p.priority}). Your queue position is ${p.queuePosition} (${p.patientsAhead} ahead).`,
  approaching: p => `Hello ${p.name}, your turn is approaching. You are number ${p.queuePosition} in the queue (${p.patientsAhead} ahead). Please stay nearby.`,
  called: p => `Hello ${p.name}, it is your turn. Please go to the consultation room now.`,
  completed: p => `Hello ${p.name}, your consultation is complete. Thank you for visiting.`
};

let db = { nextId: 1, settings: { autoSms: true }, items: [] };
try {
  const d = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  db = { nextId: d.nextId || 1, settings: Object.assign({ autoSms: true }, d.settings), items: Array.isArray(d.items) ? d.items : [] };
} catch (e) { /* first run: no file yet */ }

function save() {
  try { fs.writeFileSync(FILE + '.tmp', JSON.stringify(db, null, 1)); fs.renameSync(FILE + '.tmp', FILE); }
  catch (e) { console.error('Could not save notifications:', e.message); }
}

function add(item) {
  item.id = db.nextId++;
  item.createdAt = item.updatedAt = new Date().toISOString();
  db.items.push(item);
  if (db.items.length > MAX_ITEMS) db.items.splice(0, db.items.length - MAX_ITEMS);
  return item;
}

/* SMS life cycle:  Pending  ->  Sent (Simulated)   or   Failed */
async function deliver(id) {
  const n = db.items.find(i => i.id === id);
  if (!n || n.status !== 'Pending') return;
  let res;
  if (!n.phone || n.phone === '-') res = { ok: false, detail: 'No phone number on record.' };
  else if (!providers[PROVIDER]) res = { ok: false, detail: `SMS provider "${PROVIDER}" is not implemented in this project.` };
  else res = await providers[PROVIDER].send(n).catch(e => ({ ok: false, detail: e.message }));
  n.status = res.ok ? res.status : 'Failed';
  n.statusDetail = res.detail;
  n.updatedAt = new Date().toISOString();
  save();
}

function queueSms(base) {
  const n = add(Object.assign({}, base, { channel: 'sms', status: 'Pending', statusDetail: 'Waiting to be sent' }));
  setTimeout(() => deliver(n.id), SMS_DELAY_MS);
  return n;
}

/* One event = one in-app notification (+ one simulated SMS if auto-SMS is on). */
function notify(event, p) {
  const base = { event, patientId: p.id, patientKey: p.id + '@' + p.registeredAt, displayId: p.displayId,
                 patientName: p.name, phone: p.phone, message: MSG[event](p) };
  add(Object.assign({}, base, { channel: 'in-app', status: 'Delivered (in-app)', statusDetail: 'Shown on the staff dashboard' }));
  if (db.settings.autoSms) queueSms(base);
  save();
}

/* state = the answer from the C engine. Its queue list is already in serving order. */
function checkApproaching(state) {
  if (!state || !state.ok) return;
  state.queue.slice(0, APPROACH_AT).forEach(id => {
    const p = state.patients.find(x => x.id === id);
    if (!p) return;
    const key = p.id + '@' + p.registeredAt;
    if (db.items.some(i => i.event === 'approaching' && i.patientKey === key)) return;   // only once per patient
    notify('approaching', p);
  });
}

function manualSms(p) {
  const text = p.status === 'Waiting' ? MSG.approaching(p) : p.status === 'In Progress' ? MSG.called(p) : MSG.completed(p);
  queueSms({ event: 'manual', patientId: p.id, patientKey: p.id + '@' + p.registeredAt, displayId: p.displayId,
             patientName: p.name, phone: p.phone, message: text });
  save();
}

function retry(id) {
  const n = db.items.find(i => i.id === id);
  if (!n || n.channel !== 'sms') return { ok: false, error: 'No such SMS notification.' };
  if (n.status !== 'Failed') return { ok: false, error: 'Only Failed notifications can be retried.' };
  n.status = 'Pending'; n.statusDetail = 'Retrying'; n.updatedAt = new Date().toISOString();
  save();
  setTimeout(() => deliver(n.id), SMS_DELAY_MS);
  return { ok: true };
}

function setAutoSms(on) { db.settings.autoSms = !!on; save(); }

function list() {
  const p = providers[PROVIDER];
  return { settings: db.settings, items: db.items.slice().reverse(),     // newest first
           provider: { name: PROVIDER, label: p ? p.label : `"${PROVIDER}" (not implemented)`, real: !!(p && p.real), configured: !!p } };
}

db.items.filter(i => i.status === 'Pending').forEach(n => setTimeout(() => deliver(n.id), SMS_DELAY_MS)); // resume after restart

module.exports = { notify, checkApproaching, manualSms, retry, setAutoSms, list };
