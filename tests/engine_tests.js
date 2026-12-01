// engine_tests.js - automated tests for the C engine (run:  node tests/engine_tests.js)
// Uses a temporary folder, so your real patients.txt is never touched.
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const ENGINE = path.join(__dirname, '..', process.platform === 'win32' ? 'engine.exe' : 'engine');
const { checkNative, explainBlocked } = require('./native_check');
const pre = checkNative(ENGINE, ['ping']);
if (!pre.ok && pre.kind === 'blocked') { console.log('NOT RUN: all 14 engine tests need to start engine.exe.' + explainBlocked(ENGINE, pre)); process.exit(2); }
if (!pre.ok) { console.log(pre.detail); process.exit(1); }
if (!/"ok":true/.test(pre.stdout)) { console.log('engine started but did not answer correctly:\n' + pre.stdout + pre.stderr); process.exit(1); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hpq-'));
const DATA = path.join(tmp, 'patients.txt');

const run = args => execFileSync(ENGINE, args, { cwd: tmp, env: Object.assign({}, process.env, { HOSPITAL_DATA_FILE: DATA }),
                                                  encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const j = args => JSON.parse(run(args));
const reg = (n, age, pri, phone = '5550123', sym = 'Cough') => j(['register', n, String(age), '', sym, phone, pri]);
const backups = () => fs.readdirSync(tmp).filter(f => f.startsWith('backup_'));
function reset(lines) {
  try { fs.unlinkSync(DATA); } catch (e) { }
  backups().forEach(f => fs.unlinkSync(path.join(tmp, f)));
  if (lines) fs.writeFileSync(DATA, lines.join('\n') + '\n');
}
// id|name|age|gender|symptoms|phone|priority|status|date|time|registeredAt|calledAt|completedAt|arrivalSeq
const L = (id, name, pri, st, date, reg, called, done) =>
  [id, name, 30, '-', 'Cough', '-', pri, st, date, '09:00:00', reg, called, done, id].join('|');
const BASE = 1790000000;

let pass = 0, fail = 0;
function t(name, fn) { try { fn(); console.log('PASS  ' + name); pass++; } catch (e) { console.log('FAIL  ' + name + '  -> ' + e.message); fail++; } }
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' expected ' + JSON.stringify(b) + ' got ' + JSON.stringify(a)); };
const ok = (c, m) => { if (!c) throw new Error(m || 'condition false'); };

t('T01 automatic patient IDs (1,2,3 -> P001..P003)', () => {
  reset(); const a = reg('Asha Rao', 30, 'Normal'), b = reg('Bilal Khan', 40, 'Normal'), c = reg('Chitra Sen', 20, 'Normal');
  eq([a.patient.id, b.patient.id, c.patient.id], [1, 2, 3]); eq(c.patient.displayId, 'P003');
});
t('T02 registration date and time are stamped by C', () => {
  reset(); const p = reg('Asha Rao', 30, 'Normal').patient;
  ok(/^\d{4}-\d{2}-\d{2}$/.test(p.regDate) && /^\d{2}:\d{2}:\d{2}$/.test(p.regTime), p.regDate + ' ' + p.regTime);
});
t('T03 queue order Emergency>Urgent>Normal, patients ahead, default wait estimate', () => {
  reset(); reg('N One', 30, 'Normal'); reg('U Two', 30, 'Urgent'); reg('E Three', 30, 'Emergency'); reg('N Four', 30, 'Normal');
  const s = j(['state']); eq(s.queue, [3, 2, 1, 4]);
  const p4 = s.patients.find(p => p.id === 4);
  eq([p4.queuePosition, p4.patientsAhead, p4.estimatedWaitMin], [4, 3, 30]); eq(s.stats.consultSource, 'default');
});
t('T04 equal priority = first come, first served', () => {
  reset(); for (let i = 1; i <= 5; i++) reg('Patient ' + String.fromCharCode(64 + i), 30, 'Normal');
  eq(j(['state']).queue, [1, 2, 3, 4, 5]);
});
t('T05 input validation (name, age, phone, priority, symptoms)', () => {
  reset();
  const bad = [['B0b', 30, 'Normal', '5550123', 'x'], ['Bob', 121, 'Normal', '5550123', 'x'], ['Bob', 30, 'Normal', '12ab', 'x'],
               ['Bob', 30, 'High', '5550123', 'x'], ['Bob', 30, 'Normal', '5550123', ''], ['Bob', 30, 'Normal', '5550123', 'a|b']];
  bad.forEach(b => { const r = reg(...b); ok(r.ok === false && r.error, 'accepted ' + JSON.stringify(b)); });
  eq(j(['state']).stats.total, 0);
});
t('T06 duplicate patient ID prevention (+ damaged line, + safety copy)', () => {
  reset([L(1, 'Asha Rao', 3, 0, '2026-11-05', BASE, 0, 0), L(1, 'Dup Licate', 1, 0, '2026-11-05', BASE, 0, 0), 'garbage line']);
  const s = j(['state']); eq([s.stats.total, s.stats.skippedLines], [1, 2]); eq(s.patients[0].name, 'Asha Rao');
  const p = reg('New Person', 20, 'Normal').patient; eq(p.id, 2);
  ok(backups().some(f => f.endsWith('_pre-repair.txt')), 'no pre-repair backup');
  const ids = fs.readFileSync(DATA, 'utf8').trim().split('\n').map(l => l.split('|')[0]); eq(ids, ['1', '2']);
});
t('T07 search by ID and by name', () => {
  reset(); reg('Asha Rao', 30, 'Normal'); reg('Bilal Khan', 40, 'Normal');
  eq(j(['search', 'P002']).ids, [2]); eq(j(['search', '2']).ids, [2]); eq(j(['search', 'RAO']).ids, [1]); eq(j(['search', 'zzz']).ids, []);
});
t('T08 call next / complete rules, empty queue, no double completion', () => {
  reset(); eq(j(['call-next']).ok, false); reg('Asha Rao', 30, 'Normal');
  eq(j(['complete', '1']).ok, false, 'complete while waiting');
  eq(j(['call-next']).ok, true); eq(j(['call-next']).ok, false);
  eq(j(['complete', '1']).ok, true); eq(j(['complete', '1']).ok, false, 'second completion');
});
t('T15 archive completed patient and keep it searchable', () => {
  reset();
  reg('Asha Rao', 30, 'Normal');
  j(['call-next']);
  j(['complete', '1']);

  const a = j(['archive', '1']);
  eq(a.ok, true);

  const s = j(['state']);
  eq(s.stats.total, 0);
  eq(s.stats.completed, 0);
  eq(s.patients.length, 1);
  eq(s.patients[0].archived, 1);
  eq(j(['search', 'Asha Rao']).ids, [1]);
  eq(j(['archive', '1']).ok, false);
});
t('T09 estimated wait uses measured consultation length (15 min)', () => {
  reset([L(1, 'Done One', 3, 2, '2026-11-05', BASE, BASE + 60, BASE + 960), L(2, 'Done Two', 3, 2, '2026-11-05', BASE, BASE + 60, BASE + 960),
         L(3, 'Done Three', 3, 2, '2026-11-05', BASE, BASE + 60, BASE + 960), L(4, 'Wait Four', 3, 0, '2026-11-05', BASE, 0, 0),
         L(5, 'Wait Five', 3, 0, '2026-11-05', BASE, 0, 0), L(6, 'Wait Six', 3, 0, '2026-11-05', BASE, 0, 0)]);
  const s = j(['state']); eq([s.stats.avgConsultMinutes, s.stats.consultSource, s.stats.consultSamples], [15, 'measured', 3]);
  eq(s.patients.find(p => p.id === 6).estimatedWaitMin, 30);
});
const DAILY = [L(1, 'A One', 1, 2, '2026-11-05', BASE, BASE + 120, BASE + 900), L(2, 'A Two', 2, 0, '2026-11-05', BASE, 0, 0),
               L(3, 'A Three', 3, 0, '2026-11-05', BASE, 0, 0), L(4, 'B Four', 3, 1, '2026-11-06', BASE + 90000, BASE + 90300, 0)];
t('T10 daily report per date (counts, priorities, status, average wait)', () => {
  reset(DAILY); const d = j(['state']).daily; eq(d.length, 2);
  eq([d[0].date, d[0].registered, d[0].emergency, d[0].urgent, d[0].normal, d[0].completed, d[0].waiting, d[0].avgWaitSeconds], ['2026-11-05', 3, 1, 1, 1, 1, 2, 120]);
  eq([d[1].date, d[1].registered, d[1].inProgress, d[1].avgWaitSeconds], ['2026-11-06', 1, 1, 300]);
});
t('T11 CSV export with filters and correct quoting', () => {
  reset(DAILY); const rows = a => run(['csv'].concat(a)).trim().split('\n').length - 1;
  eq(rows([]), 4); eq(rows(['2026-11-06', '']), 1); eq(rows(['', '', 'Completed']), 1); eq(rows(['', '', '', 'Normal']), 2);
  eq(rows(['2026-11-05', '2026-11-05', 'Waiting']), 2);
  reset(); reg('Asha Rao', 30, 'Normal', '5550123', 'Pain, "sharp"');
  ok(run(['csv']).includes('"Pain, ""sharp"""'), 'quote escaping');
});
t('T12 backup then restore (heap rebuilt, safety copy made, IDs continue)', () => {
  reset(); reg('Asha Rao', 30, 'Normal'); reg('Bilal Khan', 40, 'Emergency');
  const b = j(['backup']); ok(/^backup_\d{8}_\d{6}\.txt$/.test(b.file), b.file);
  reg('Chitra Sen', 20, 'Urgent'); eq(j(['state']).stats.total, 3);
  const r = j(['restore', b.file]); eq([r.ok, r.records], [true, 2]);
  const safe = fs.readFileSync(path.join(tmp, r.safetyBackup), 'utf8').trim().split('\n').length; eq(safe, 3);
  const s = j(['state']); eq([s.stats.total, s.queue], [2, [2, 1]]); eq(reg('Dev Roy', 25, 'Normal').patient.id, 3);
});
t('T13 restore refuses bad names, missing files, damaged files', () => {
  reset(); reg('Asha Rao', 30, 'Normal');
  ['../x', 'patients.txt', 'backup_1.txt', 'backup_20200101_000000.txt/..'].forEach(n => eq(j(['restore', n]).ok, false, n));
  eq(j(['restore', 'backup_20200101_000000.txt']).error, 'Backup file not found.');
  fs.writeFileSync(path.join(tmp, 'backup_20200101_000001.txt'), 'garbage\n');
  const r = j(['restore', 'backup_20200101_000001.txt']); eq(r.ok, false); ok(/damaged/.test(r.error), r.error);
  fs.writeFileSync(path.join(tmp, 'backup_20200101_000002.txt'), L(1, 'A One', 3, 0, '2026-11-05', BASE, 0, 0) + '\n' + L(1, 'A Dup', 3, 0, '2026-11-05', BASE, 0, 0) + '\n');
  eq(j(['restore', 'backup_20200101_000002.txt']).ok, false, 'duplicate IDs in backup');
  eq(j(['state']).stats.total, 1, 'data must be unchanged');
});
t('T14 empty system', () => {
  reset(); const s = j(['state']); eq([s.ok, s.queue, s.daily, s.stats.avgWaitSeconds], [true, [], [], null]);
});
console.log('\n' + pass + ' passed, ' + fail + ' failed');
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
