// native_check.js - can this computer START a program we compiled?  (shared by the test scripts)
const { spawnSync } = require('child_process');
const fs = require('fs');

function checkNative(exe, args) {
  if (!fs.existsSync(exe)) return { ok: false, kind: 'missing', detail: exe + ' does not exist. Run build.bat first.' };
  const r = spawnSync(exe, args || [], { encoding: 'utf8', timeout: 8000, windowsHide: true });
  if (r.error) return { ok: false, kind: 'blocked', detail: 'The operating system would not start the program (' + (r.error.code || r.error.message) + ').' };
  return { ok: true, kind: 'ran', status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function explainBlocked(exe, res) {
  return [
    '',
    '  This is NOT a failed test. ' + (res && res.detail ? res.detail : 'The program could not be started.'),
    '  If Windows showed "An Application Control policy has blocked this file", that is the cause:',
    '  a security policy (for example Smart App Control, or a college / work policy) blocks programs',
    '  that were compiled on this computer and are not digitally signed.',
    '',
    '  This project does NOT try to get around that policy, and you should not turn security off.',
    '  Still works: Admin Login, Create Account, the website in clearly-labelled DEMO mode,',
    '  and every test that does not start ' + require('path').basename(exe) + '.',
    '  Next steps: see TESTING_ON_WINDOWS.md, section "If Windows blocks engine.exe".',
    ''
  ].join('\n');
}

module.exports = { checkNative, explainBlocked };
