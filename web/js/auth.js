(() => {
  const root = document.createElement('div'); root.className = 'auth-screen';
  root.innerHTML = `<section class="auth-card"><div class="auth-brand"><div class="mark">+</div><h2>MediQueue</h2><div style="color:#718096;font-size:13px">Demo Administration Portal</div></div><div class="auth-tabs"><button type="button" class="active" data-mode="login">Log in</button><button type="button" data-mode="register">Create account</button></div><form id="authForm"><div id="nameWrap" hidden><label for="authName">Full name</label><input id="authName" autocomplete="name" maxlength="60" placeholder="Your name"></div><label for="authEmail">Email address</label><input id="authEmail" type="email" required autocomplete="username" maxlength="254" placeholder="you@example.com"><label for="authPassword">Password</label><input id="authPassword" type="password" required autocomplete="current-password" minlength="10" maxlength="128" placeholder="At least 10 characters"><button class="auth-submit" id="authSubmit">Log in</button><div class="auth-error" id="authError" role="alert"></div></form><div class="auth-note">Demo project only. Use fictional patient information. Anyone can create a demo administrator account; all demo administrators can access the shared demonstration records.</div></section>`;
  document.body.appendChild(root);
  let mode = 'login';
  const $ = id => document.getElementById(id);
  function setMode(next) { mode = next; root.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === mode)); $('nameWrap').hidden = mode !== 'register'; $('authPassword').autocomplete = mode === 'register' ? 'new-password' : 'current-password'; $('authSubmit').textContent = mode === 'register' ? 'Create administrator account' : 'Log in'; $('authError').textContent = ''; }
  root.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
  async function request(path, data) { const r = await fetch(path, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data), credentials:'same-origin' }); return r.json(); }
  function enter() { root.remove();
    if (!window.__mqFetch) { window.__mqFetch = true; const realFetch = window.fetch.bind(window);
      window.fetch = async (input, init) => { const res = await realFetch(input, init); const u = typeof input === 'string' ? input : ((input && input.url) || '');
        if (res.status === 401 && u.startsWith('/api/') && !u.startsWith('/api/auth/')) location.reload(); return res; }; } const script = document.createElement('script'); script.src = 'js/app.js'; script.onload = () => { const btn = document.getElementById('logoutBtn'); if (btn) btn.addEventListener('click', async () => { try { await fetch('/api/auth/logout', { method:'POST', credentials:'same-origin' }); } finally { location.reload(); } }); }; document.body.appendChild(script); }
  $('authForm').addEventListener('submit', async e => { e.preventDefault(); $('authSubmit').disabled = true; $('authError').textContent = 'Please wait…';
    try { const payload = { name:$('authName').value, email:$('authEmail').value, password:$('authPassword').value }; const result = await request(mode === 'register' ? '/api/auth/register' : '/api/auth/login', payload); if (!result.ok) throw new Error(result.error || 'Unable to sign in.'); enter(); }
    catch (err) { $('authError').textContent = err.message; } finally { $('authSubmit').disabled = false; }
  });
  fetch('/api/auth/me', { credentials:'same-origin' }).then(r => r.json()).then(r => { if (r.ok && r.user) enter(); }).catch(() => {});
})();
