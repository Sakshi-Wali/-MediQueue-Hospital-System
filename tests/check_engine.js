// check_engine.js - used by build.bat:  can engine.exe run, and does it answer?
// exit code 0 = yes, 2 = Windows/OS would not run it, 1 = it ran but answered wrongly or is missing
const path = require('path');
const { checkNative, explainBlocked } = require('./native_check');
const exe = path.join(__dirname, '..', process.platform === 'win32' ? 'engine.exe' : 'engine');
const r = checkNative(exe, ['ping']);
if (!r.ok && r.kind === 'blocked') { console.log('RESULT: engine could NOT be started.' + explainBlocked(exe, r)); process.exit(2); }
if (!r.ok) { console.log('RESULT: ' + r.detail); process.exit(1); }
if (!/"ok":true/.test(r.stdout)) { console.log('RESULT: engine started but did not answer correctly (exit code ' + r.status + ').\n' + r.stdout + r.stderr); process.exit(1); }
console.log('RESULT: engine.exe started and answered: ' + r.stdout.trim());
