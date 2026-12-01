// server.js - tiny bridge: browser <-> engine.exe (C). No queue logic here.
const http = require('http'), fs = require('fs'), path = require('path');
const { execFile } = require('child_process');
const notif = require('./notifications');
const auth = require('./auth');

const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'web');
const ENGINE = path.join(ROOT, process.platform === 'win32' ? 'engine.exe' : 'engine');
const PORT = process.env.PORT || 3000;
// Listen on THIS computer only unless you ask otherwise (set HOST=0.0.0.0 to host for other computers).
const HOST = process.env.HOST || '127.0.0.1';
const BACKUP_RE = /^backup_\d{8}_\d{6}(_pre-restore|_pre-repair)?\.txt$/;   // same rule as the C engine
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };

// Run the C engine one at a time so two requests never edit patients.txt together.
let chain = Promise.resolve();
function runEngine(args) {
  const job = chain.then(() => new Promise(resolve => {
    execFile(ENGINE, args, { cwd: ROOT, timeout: 5000, windowsHide: true, maxBuffer: 5e6 },
      (err, stdout) => resolve({ err, stdout }));
  }));
  chain = job.catch(() => {});
  return job;
}

// Why could the engine not answer?  (err.code is a TEXT such as 'ENOENT' when the program could not even START)
function engineProblem(err) {
  if (!err) return null;
  if (err.code === 'ENOENT') return { engineStatus: 'missing', reason: 'the engine file was not found. Run build.bat first.' };
  if (typeof err.code === 'string')
    return { engineStatus: 'cannot-start', reason: `the operating system would not start the C engine (${err.code}). On Windows this usually means an Application Control / security policy blocks programs compiled on this computer. The project code is not the cause - see TESTING_ON_WINDOWS.md.` };
  return null;
}

async function callJson(args) {
  const { err, stdout } = await runEngine(args);
  try { return JSON.parse(stdout); }
  catch (e) {
    return Object.assign({ ok: false, error: 'C engine returned no valid answer' + (err ? ' (' + err.code + ')' : '') }, engineProblem(err) || {});
  }
}

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 10000) { reject(new Error('Body too large')); req.destroy(); } });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(new Error('Bad JSON')); } });
  });
}

const s = v => (v === undefined || v === null) ? '' : String(v).trim();

function listBackups() {
  return fs.readdirSync(ROOT).filter(n => BACKUP_RE.test(n)).sort().reverse().map(n => {   // names start with a timestamp
    const file = path.join(ROOT, n), st = fs.statSync(file);
    return { name: n, size: st.size, modified: st.mtime.toISOString(),
             records: fs.readFileSync(file, 'utf8').split('\n').filter(l => l.trim()).length,
             kind: n.includes('_pre-restore') ? 'Safety copy (before a restore)' : n.includes('_pre-repair') ? 'Safety copy (before repair)' : 'Manual backup' };
  });
}

// After a successful change: create notifications from the C engine's fresh state.
async function afterChange(fn) {
  try {
    const st = await callJson(['state']);
    if (st.ok) { fn(st); notif.checkApproaching(st); }
  } catch (e) { console.error('notification error:', e.message); }
}

async function api(req, res, url) {
  const route = req.method + ' ' + url.pathname;
  let r;
  if (route === 'GET /api/auth/me') return send(res, 200, { ok: true, user: auth.current(req) });
  if (req.method === 'POST' && (url.pathname === '/api/auth/register' || url.pathname === '/api/auth/login')) {
    const body = await readBody(req);
    r = url.pathname.endsWith('/register') ? auth.register(body, res) : auth.login(body, res);
    return send(res, r.ok ? 200 : 400, r);
  }
  if (route === 'POST /api/auth/logout') { auth.clearSession(req, res); return send(res, 200, { ok: true }); }
  if (!auth.current(req)) return send(res, 401, { ok: false, error: 'Please log in to continue.' });
  if (route === 'GET /api/ping')            r = await callJson(['ping']);
  else if (route === 'GET /api/state')      r = await callJson(['state']);
  else if (route === 'GET /api/search')     r = await callJson(['search', s(url.searchParams.get('q'))]);
  else if (route === 'GET /api/export.csv') {
    const q = url.searchParams, pick = (v, list) => list.includes(v) ? v : '';
    const day = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '';
    const from = day(q.get('from')), to = day(q.get('to'));
    const { stdout } = await runEngine(['csv', from, to, pick(q.get('status'), ['Waiting', 'In Progress', 'Completed']),
                                        pick(q.get('priority'), ['Emergency', 'Urgent', 'Normal'])]);
    res.setHeader('Content-Disposition', `attachment; filename="patients${from ? '_from_' + from : ''}${to ? '_to_' + to : ''}.csv"`);
    return send(res, 200, '\ufeff' + stdout, 'text/csv');          // BOM so Excel reads UTF-8 correctly
  }
  else if (route === 'GET /api/backups') return send(res, 200, { ok: true, backups: listBackups() });
  else if (route === 'GET /api/notifications') return send(res, 200, Object.assign({ ok: true }, notif.list()));
  else if (req.method === 'POST') {
    const b = await readBody(req), p = url.pathname;
    if (p === '/api/register') {
      r = await callJson(['register', s(b.name), s(b.age), s(b.gender), s(b.symptoms), s(b.phone), s(b.priority)]);
      if (r.ok) await afterChange(() => notif.notify('registered', r.patient));
    } else if (p === '/api/call-next') {
      r = await callJson(['call-next']);
      if (r.ok) await afterChange(() => notif.notify('called', r.patient));
    } else if (p === '/api/complete') {
      r = await callJson(['complete', s(b.id)]);
      if (r.ok) await afterChange(() => notif.notify('completed', r.patient));
    } else if (p === '/api/archive') {
      r = await callJson(['archive', s(b.id)]);
      if (r.ok) await afterChange(() => {});
    }else if (p === '/api/backup') r = await callJson(['backup']);
    }else if (p === '/api/restore') {
      if (!BACKUP_RE.test(s(b.file))) r = { ok: false, error: 'Invalid backup file name.' };
      else r = await callJson(['restore', s(b.file)]);
    }
    else if (p === '/api/load-sample') {
      const before = await callJson(['state']);
      r = await callJson(['sample']);
      if (r.ok) await afterChange(st => {
        const known = new Set(before.ok ? before.patients.map(x => x.id) : []);
        st.patients.filter(x => !known.has(x.id)).forEach(x => notif.notify('registered', x));
      });
    } else if (p === '/api/notifications/settings') { notif.setAutoSms(b.autoSms); r = { ok: true }; }
    else if (p === '/api/notifications/sms') {
      const st = await callJson(['state']);
      const pt = st.ok && st.patients.find(x => x.id === Number(b.id));
      if (pt) { notif.manualSms(pt); r = { ok: true }; } else r = { ok: false, error: 'Patient not found.' };
    } else if (p === '/api/notifications/retry') r = notif.retry(Number(b.id));
  }
  if (!r) return send(res, 404, { ok: false, error: 'Unknown API route' });
  send(res, r.ok ? 200 : 400, r);
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    let file = path.normalize(path.join(WEB, url.pathname === '/' ? 'index.html' : url.pathname));
    if (file !== WEB && !file.startsWith(WEB + path.sep)) return send(res, 403, 'Forbidden', 'text/plain');   // block ../ tricks
    fs.readFile(file, (e, data) => {
      if (e) return send(res, 404, 'Not found', 'text/plain');
      res.writeHead(200, { 'Content-Type': (TYPES[path.extname(file)] || 'application/octet-stream') + '; charset=utf-8' });
      res.end(data);
    });
  } catch (e) { send(res, 400, { ok: false, error: e.message }); }
}).on('error', e => {
  console.log(e.code === 'EADDRINUSE'
    ? `Port ${PORT} is already in use. Close the other server window, or run:  set PORT=3001 && node server\\server.js`
    : 'Server error: ' + e.message);
  process.exit(1);
}).listen(PORT, HOST, async () => {
  console.log('Hospital PQ server running:  http://localhost:' + PORT +
    (HOST === '127.0.0.1' ? '   (this computer only)' : '   (listening on ' + HOST + ' - other computers can reach it!)'));
  const p = await callJson(['ping']);
  console.log(p.ok ? 'C engine check: OK - the website will be connected to the C priority queue.'
                   : 'C engine check: NOT AVAILABLE - the website will show DEMO MODE.\n  Reason: ' + (p.reason || p.error));
});
