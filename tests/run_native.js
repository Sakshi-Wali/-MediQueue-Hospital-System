// run_native.js <program> - run a compiled test program and report clearly if the OS will not start it
// exit code: the program's own code (0 = passed), or 2 if it could not be started
const path = require('path');
const { checkNative, explainBlocked } = require('./native_check');
const exe = path.resolve(process.argv[2] || '');
const r = checkNative(exe, []);
if (!r.ok) { console.log(r.kind === 'blocked' ? 'NOT RUN.' + explainBlocked(exe, r) : r.detail); process.exit(r.kind === 'blocked' ? 2 : 1); }
process.stdout.write(r.stdout + r.stderr);
process.exit(r.status === 0 ? 0 : 1);
