// server_tests.js - tests for the web server, Admin Login and Create Account.
// Needs only Node.js. Uses temporary files, so your real accounts and patients are never touched.
// Tests that need the C engine are SKIPPED (not failed) if this computer will not run engine.exe.
const http = require('http'), net = require('net'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const { checkNative } = require('./native_check');

const ROOT = path.join(__dirname, '..');
const ENGINE = path.join(ROOT, process.platform === 'win32' ? 'engine.exe' : 'engine');
const eng = checkNative(ENGINE, ['ping']);
const engineOk = eng.ok && /"ok":true/.test(eng.stdout);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hpq-srv-'));
const USERS = path.join(tmp, 'admin-users.json');
const baseEnv = Object.assign({}, process.env, { HOSPITAL_DATA_FILE: path.join(tmp, 'patients.txt'),
  NOTIFICATIONS_FILE: path.join(tmp, 'notifications.json'), ADMIN_USERS_FILE: USERS, SMS_DELAY_MS: '100' });

const freePort = () => new Promise(res => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
function start(port, extra) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'server', 'server.js')],
      { cwd: ROOT, env: Object.assign({}, baseEnv, { PORT: String(port) }, extra || {}), windowsHide: true });
    let out = '';
    const timer = setTimeout(() => reject(new Error('server did not start. Output: ' + out)), 10000);
    child.stdout.on('data', d => { out += d; if (/C engine check/.test(out)) { clearTimeout(timer); resolve({ child, out: () => out }); } });
    child.stderr.on('data', d => { out += d; });
  });
}
function req(port, method, p, body, cookie, host) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const headers = {}; if (data) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = Buffer.byteLength(data); }
    if (cookie) headers.Cookie = cookie;
    const r = http.request({ host: host || '127.0.0.1', port, method, path: p, headers, timeout: 8000 }, res => {
      let t = ''; res.on('data', c => t += c);
      res.on('end', () => { let j = null; try { j = JSON.parse(t); } catch (e) { } resolve({ status: res.statusCode, headers: res.headers, text: t, json: j }); });
    });
    r.on('error', reject); r.on('timeout', () => r.destroy(new Error('timeout')));
    if (data) r.write(data); r.end();
  });
}
const cookieOf = res => ((res.headers['set-cookie'] || [])[0] || '').split(';')[0];
const otherIp = () => { for (const l of Object.values(os.networkInterfaces())) for (const a of l) if (a.family === 'IPv4' && !a.internal) return a.address; return null; };

let pass = 0, fail = 0, skip = 0;
async function t(name, fn) {
  try { const r = await fn(); if (r && r.skip) { console.log('SKIP  ' + name + '  (' + r.skip + ')'); skip++; } else { console.log('PASS  ' + name); pass++; } }
  catch (e) { console.log('FAIL  ' + name + '  -> ' + e.message); fail++; }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' expected ' + JSON.stringify(b) + ' got ' + JSON.stringify(a)); };
const ok = (c, m) => { if (!c) throw new Error(m || 'condition false'); };
const GOOD = { name: 'Test Admin', email: 'Admin@School.edu', password: 'correct-horse-9' };

(async () => {
  const port = await freePort();
  const srv = await start(port);
  let cookie = '';
  console.log('(C engine usable on this computer: ' + (engineOk ? 'yes' : 'NO - engine tests below are skipped') + ')\n');

  await t('S01 login page is served', async () => { const r = await req(port, 'GET', '/'); eq(r.status, 200); ok(r.text.includes('js/auth.js'), 'index.html does not load auth.js'); });
  await t('S02 patient API is locked before login (401)', async () => {
    for (const [m, p, b] of [['GET', '/api/state'], ['GET', '/api/ping'], ['POST', '/api/register', {}], ['POST', '/api/call-next', {}], ['POST', '/api/restore', {}], ['GET', '/api/notifications']])
      eq((await req(port, m, p, b)).status, 401, m + ' ' + p);
  });
  await t('S03 Create Account works, cookie is HttpOnly + SameSite', async () => {
    const r = await req(port, 'POST', '/api/auth/register', GOOD); eq(r.status, 200); eq(r.json.ok, true);
    const sc = (r.headers['set-cookie'] || [''])[0]; ok(/HttpOnly/i.test(sc) && /SameSite=Lax/i.test(sc), sc);
    cookie = cookieOf(r); const me = await req(port, 'GET', '/api/auth/me', undefined, cookie); eq(me.json.user.email, 'admin@school.edu');
  });
  await t('S04 Create Account rules (name, email, password, duplicate)', async () => {
    const bad = [{ name: 'A', email: 'a@b.co', password: 'correct-horse-9' }, { name: 'Abc', email: 'nope', password: 'correct-horse-9' },
                 { name: 'Abc', email: 'x@y.co', password: 'short' }, { name: 'Abc', email: 'ADMIN@school.EDU', password: 'correct-horse-9' }];
    for (const b of bad) { const r = await req(port, 'POST', '/api/auth/register', b); ok(r.status === 400 && r.json && r.json.error, 'accepted ' + JSON.stringify(b)); }
  });
  await t('S05 password is stored only as a salted hash', async () => {
    const txt = fs.readFileSync(USERS, 'utf8'); ok(!txt.includes(GOOD.password), 'plain password found in file');
    const u = JSON.parse(txt)[0]; ok(/^[0-9a-f]{128}$/.test(u.passwordHash) && /^[0-9a-f]{32}$/.test(u.salt), 'hash or salt looks wrong');
  });
  await t('S06 login: right password ok, wrong / unknown email refused with the same message', async () => {
    const good = await req(port, 'POST', '/api/auth/login', { email: 'ADMIN@school.edu', password: GOOD.password }); eq(good.status, 200);
    const w1 = await req(port, 'POST', '/api/auth/login', { email: 'admin@school.edu', password: 'wrong-password-1' });
    const w2 = await req(port, 'POST', '/api/auth/login', { email: 'nobody@school.edu', password: 'wrong-password-1' });
    eq([w1.status, w2.status], [400, 400]); eq(w1.json.error, w2.json.error, 'messages differ (leaks which emails exist)');
  });
  await t('S07 logged in: ping tells the truth about the C engine', async () => {
    const r = await req(port, 'GET', '/api/ping', undefined, cookie);
    if (engineOk) eq(r.json.ok, true);
    else { eq(r.json.ok, false); ok(r.json.reason && r.json.engineStatus, 'no reason given: ' + r.text); }
  });
  await t('S08 startup message reports the engine status', async () => {
    ok(/C engine check: (OK|NOT AVAILABLE)/.test(srv.out()), srv.out()); ok(srv.out().includes('this computer only'), 'not loopback-only by default');
  });
  await t('S09 log out ends the session', async () => {
    await req(port, 'POST', '/api/auth/logout', {}, cookie);
    eq((await req(port, 'GET', '/api/auth/me', undefined, cookie)).json.user, null); eq((await req(port, 'GET', '/api/state', undefined, cookie)).status, 401);
  });
  await t('S10 files outside web/ cannot be downloaded', async () => {
    for (const p of ['/../server/server.js', '/..%2fserver%2fserver.js', '/%2e%2e/server/auth.js']) {
      const r = await req(port, 'GET', p); ok(r.status !== 200 && !/require\(/.test(r.text), p + ' -> ' + r.status);
    }
  });
  await t('S11 by default other computers cannot connect (loopback only)', async () => {
    const ip = otherIp(); if (!ip) return { skip: 'no network address on this computer' };
    let reached = false; try { await req(port, 'GET', '/', undefined, undefined, ip); reached = true; } catch (e) { }
    ok(!reached, 'server answered on ' + ip);
  });
  await t('S12 HOST=0.0.0.0 is an explicit opt-in for hosting', async () => {
    if (process.platform === 'win32' && !process.env.MQ_TEST_HOSTING) return { skip: 'this would make Windows Firewall show a prompt; set MQ_TEST_HOSTING=1 to run it' };
    const ip = otherIp(); if (!ip) return { skip: 'no network address on this computer' };
    const p2 = await freePort(); const s2 = await start(p2, { HOST: '0.0.0.0' });
    try { eq((await req(p2, 'GET', '/', undefined, undefined, ip)).status, 200); ok(/other computers can reach it/.test(s2.out()), 'no warning printed'); }
    finally { s2.child.kill(); }
  });
  await t('S13 (engine) register -> priority order -> call next -> notifications', async () => {
    if (!engineOk) return { skip: 'engine.exe cannot run on this computer' };
    const c = cookieOf(await req(port, 'POST', '/api/auth/login', { email: 'admin@school.edu', password: GOOD.password }));
    const reg = (n, p) => req(port, 'POST', '/api/register', { name: n, age: '30', symptoms: 'Cough', phone: '5550123', priority: p }, c);
    eq((await reg('Asha Rao', 'Normal')).status, 200); eq((await reg('Bilal Khan', 'Emergency')).status, 200);
    eq((await req(port, 'GET', '/api/state', undefined, c)).json.queue, [2, 1]);
    eq((await req(port, 'POST', '/api/call-next', {}, c)).json.patient.name, 'Bilal Khan');
    const ev = (await req(port, 'GET', '/api/notifications', undefined, c)).json.items.map(i => i.event);
    ok(['registered', 'approaching', 'called'].every(e => ev.includes(e)), ev.join(','));
  });

  srv.child.kill();
  console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + skip + ' skipped');
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* temp folder cleanup is not a test */ }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('TEST RUNNER ERROR: ' + e.message); process.exit(1); });
