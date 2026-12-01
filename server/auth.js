// Lightweight demo administrator authentication. Uses Node built-ins only.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const USERS_FILE = process.env.ADMIN_USERS_FILE || path.join(__dirname, '..', 'admin-users.json');
const sessions = new Map();
const COOKIE = 'mediqueue_session';
function readUsers() { try { return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')); } catch { return []; } }
function writeUsers(users) { fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), { mode: 0o600 }); }
function hashPassword(password, salt) { return crypto.scryptSync(password, salt, 64).toString('hex'); }
function safeEqual(a, b) { const x = Buffer.from(a || '', 'hex'), y = Buffer.from(b || '', 'hex'); return x.length === y.length && crypto.timingSafeEqual(x, y); }
function cookieOptions(value, maxAge) { return `${COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`; }
function getToken(req) { const cookies = (req.headers.cookie || '').split(';').map(x => x.trim()); const item = cookies.find(x => x.startsWith(COOKIE + '=')); return item ? decodeURIComponent(item.slice(COOKIE.length + 1)) : ''; }
function current(req) { const token = getToken(req); const session = sessions.get(token); if (!session || session.expires < Date.now()) { if (token) sessions.delete(token); return null; } return { name: session.name, email: session.email }; }
function createSession(res, user) { const token = crypto.randomBytes(32).toString('hex'); sessions.set(token, { name: user.name, email: user.email, expires: Date.now() + 7 * 86400000 }); res.setHeader('Set-Cookie', cookieOptions(token, 7 * 86400)); }
function clearSession(req, res) { sessions.delete(getToken(req)); res.setHeader('Set-Cookie', cookieOptions('', 0)); }
function register(body, res) {
  const name = String(body.name || '').trim(), email = String(body.email || '').trim().toLowerCase(), password = String(body.password || '');
  if (name.length < 2 || name.length > 60) return { ok: false, error: 'Enter a name between 2 and 60 characters.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return { ok: false, error: 'Enter a valid email address.' };
  if (password.length < 10 || password.length > 128) return { ok: false, error: 'Password must be at least 10 characters.' };
  const users = readUsers(); if (users.some(u => u.email === email)) return { ok: false, error: 'An account with this email already exists.' };
  const salt = crypto.randomBytes(16).toString('hex'); users.push({ name, email, salt, passwordHash: hashPassword(password, salt), createdAt: new Date().toISOString() }); writeUsers(users);
  createSession(res, { name, email }); return { ok: true, user: { name, email } };
}
function login(body, res) {
  const email = String(body.email || '').trim().toLowerCase(), password = String(body.password || ''), user = readUsers().find(u => u.email === email);
  if (!user || !safeEqual(hashPassword(password, user.salt), user.passwordHash)) return { ok: false, error: 'Email or password is incorrect.' };
  createSession(res, user); return { ok: true, user: { name: user.name, email: user.email } };
}
module.exports = { current, register, login, clearSession };
