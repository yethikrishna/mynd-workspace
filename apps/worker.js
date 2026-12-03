const ISS = 'https://id.mynd.web.id';
const CLIENT = 'mynd-apps';
const enc = new TextEncoder();
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const rnd = n => b64u(crypto.getRandomValues(new Uint8Array(n)));
const sha = async s => b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const J = (o, s = 200) => new Response(JSON.stringify(o), {status:s, headers:{'content-type':'application/json','cache-control':'no-store','strict-transport-security':'max-age=31536000','x-content-type-options':'nosniff'}});
const SEC = {'strict-transport-security':'max-age=31536000','x-content-type-options':'nosniff','referrer-policy':'same-origin','x-frame-options':'DENY','content-security-policy':"default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'"};
const H = (body, s = 200, extra) => new Response(body, {status:s, headers:{'content-type':'text/html;charset=utf-8','cache-control':'no-store', ...SEC, ...(extra || {})}});
const CSPENG = "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; frame-src 'self' blob:; child-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'";
const ED_SW = String.raw`const FILES = new Map();
self.addEventListener('install', function(e) { self.skipWaiting(); });
self.addEventListener('activate', function(e) { e.waitUntil(clients.claim()); });
function unb64(s) { const d = atob(s), b = new Uint8Array(d.length); for (let i = 0; i < d.length; i++) b[i] = d.charCodeAt(i); return b; }
self.addEventListener('message', function(e) {
  const d = e.data || {};
  if (d.type === 'ed-key' && d.id && d.key) {
    const lens = d.lens || [], offs = []; let o = 0;
    for (const l of lens) { offs.push(o); o += l; }
    FILES.set(d.id, { key: unb64(d.key), lens, offs, size: d.size || o, mime: d.mime || 'application/octet-stream', cache: new Map(), ck: null });
  }
});
async function getChunk(id, n) {
  const f = FILES.get(id); if (!f) throw new Error('stream closed');
  if (f.cache.has(n)) return f.cache.get(n);
  const pub = id.startsWith('s/');
  const u = pub ? '/api/edrive/s/' + id.slice(2) + '/chunk?n=' + n : '/api/edrive/chunk?id=' + id + '&n=' + n;
  const r = await fetch(u, { credentials: 'same-origin' });
  if (!r.ok) throw new Error('chunk ' + n + ' failed (' + r.status + ')');
  const ct = new Uint8Array(await r.arrayBuffer());
  if (!f.ck) f.ck = await crypto.subtle.importKey('raw', f.key, 'AES-GCM', false, ['decrypt']);
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ct.slice(0, 12) }, f.ck, ct.slice(12)));
  if (f.cache.size > 8) f.cache.clear();
  f.cache.set(n, pt);
  return pt;
}
self.addEventListener('fetch', function(e) {
  const u = new URL(e.request.url);
  if (!u.pathname.startsWith('/drive/engine/stream/')) return;
  e.respondWith(serve(e.request, decodeURIComponent(u.pathname.slice('/drive/engine/stream/'.length))));
});
async function serve(req, id) {
  const f = FILES.get(id);
  if (!f) return new Response('This stream is not open on this device', { status: 404 });
  const rh = req.headers.get('range');
  let start = 0, end = f.size - 1, status = 200;
  if (rh) {
    const mm = /^bytes=(\d*)-(\d*)$/.exec(rh.trim());
    if (mm && (mm[1] || mm[2])) {
      if (mm[1] === '') { start = Math.max(0, f.size - parseInt(mm[2], 10)); }
      else { start = parseInt(mm[1], 10); if (mm[2]) end = Math.min(end, parseInt(mm[2], 10)); }
      if (start > end || start >= f.size) return new Response(null, { status: 416, headers: { 'content-range': 'bytes */' + f.size } });
      status = 206;
    }
  }
  let first = 0; while (first < f.lens.length - 1 && f.offs[first] + f.lens[first] <= start) first++;
  let last = first; while (last < f.lens.length - 1 && f.offs[last] + f.lens[last] <= end) last++;
  const total = end - start + 1, out = new Uint8Array(total);
  let p = 0;
  for (let n = first; n <= last; n++) {
    const pt = await getChunk(id, n);
    const a = Math.max(0, start - f.offs[n]), b = Math.min(pt.length, end + 1 - f.offs[n]);
    out.set(pt.slice(a, b), p); p += b - a;
  }
  const h = { 'content-type': f.mime, 'accept-ranges': 'bytes', 'content-length': String(total), 'cache-control': 'no-store' };
  if (status === 206) h['content-range'] = 'bytes ' + start + '-' + end + '/' + f.size;
  return new Response(out, { status, headers: h });
}`;
const CSPCDN = "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com; img-src 'self' data: https://cdn.jsdelivr.net https://unpkg.com; font-src 'self' data: https://cdn.jsdelivr.net https://unpkg.com; connect-src 'self' https://cdn.jsdelivr.net https://unpkg.com; worker-src 'self' blob:; frame-ancestors 'none'";
let ready = false;
async function init(env) {
  if (ready) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS sessions (h TEXT PRIMARY KEY, sub TEXT, email TEXT, name TEXT, exp INTEGER)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS authreq (s TEXT PRIMARY KEY, v TEXT, exp INTEGER)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, sub TEXT, title TEXT, start TEXT, end TEXT, allday INTEGER, place TEXT, notes TEXT, color TEXT, updated INTEGER)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS contacts (id TEXT PRIMARY KEY, sub TEXT, name TEXT, email TEXT, phone TEXT, org TEXT, notes TEXT, updated INTEGER)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, sub TEXT, title TEXT, due TEXT, done INTEGER, notes TEXT, updated INTEGER)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS sheets (id TEXT PRIMARY KEY, sub TEXT, title TEXT, data TEXT, updated INTEGER)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS ev_sub ON events(sub,start)'),
  ]);
  for (const t of ['events','contacts','tasks']) { try { await env.DB.prepare('ALTER TABLE ' + t + ' ADD COLUMN raw TEXT').run(); } catch (e) {} }
  try { await env.DB.prepare('ALTER TABLE events ADD COLUMN rrule TEXT').run(); } catch (e) {}
  try { await env.DB.prepare('ALTER TABLE events ADD COLUMN attendees TEXT').run(); } catch (e) {}
  try { await env.DB.prepare('ALTER TABLE events ADD COLUMN remind INTEGER').run(); } catch (e) {}
  try { await env.DB.prepare('ALTER TABLE events ADD COLUMN reminded TEXT').run(); } catch (e) {}
  try { await env.DB.prepare('ALTER TABLE events ADD COLUMN tz TEXT').run(); } catch (e) {}
  try { await env.DB.prepare('ALTER TABLE events ADD COLUMN exdates TEXT').run(); } catch (e) {}
  try { await env.DB.prepare('ALTER TABLE events ADD COLUMN seq INTEGER').run(); } catch (e) {}
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS ev_overrides (event_id TEXT, sub TEXT, occ_ms INTEGER, ostart INTEGER, oend INTEGER, PRIMARY KEY (event_id, occ_ms))').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS ev_occ_responses (event_id TEXT, sub TEXT, occ_ms INTEGER, guest TEXT, status TEXT, updated INTEGER, PRIMARY KEY (event_id, occ_ms, guest))').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS cal_feed_keys (key TEXT PRIMARY KEY, sub TEXT, created INTEGER)').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)').run();
  if (!(await env.DB.prepare("SELECT v FROM meta WHERE k='mig_remind0'").first())) { await env.DB.prepare('UPDATE events SET remind=NULL WHERE remind=0').run(); await env.DB.prepare("INSERT INTO meta VALUES ('mig_remind0','1')").run(); }
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS apppw (h TEXT PRIMARY KEY, sub TEXT, email TEXT, label TEXT, created INTEGER, used INTEGER)').run();
  ready = true;
}
const cookie = (req, n) => (req.headers.get('cookie') || '').split(/;\s*/).map(x => x.split('=')).find(x => x[0] === n)?.[1];
async function session(req, env) {
  const t = cookie(req, 'mynd_apps'); if (!t) return null;
  const r = await env.DB.prepare('SELECT * FROM sessions WHERE h=? AND exp>?').bind(await sha(t), Date.now()).first();
  return r || null;
}
async function login(req, env, url) {
  const s = rnd(16), ver = rnd(32), nonce = rnd(8);
  await env.DB.prepare('INSERT INTO authreq VALUES (?,?,?)').bind(s, JSON.stringify({ver, back:url.searchParams.get('back') || '/'}), Date.now() + 600000).run();
  const q = new URLSearchParams({client_id:CLIENT, redirect_uri:url.origin + '/callback', response_type:'code', scope:'openid email profile offline_access', state:s, nonce, code_challenge:await sha(ver), code_challenge_method:'S256'});
  return Response.redirect(ISS + '/authorize?' + q, 302);
}
async function callback(req, env, url) {
  const s = url.searchParams.get('state'), code = url.searchParams.get('code');
  const row = s && await env.DB.prepare('SELECT v FROM authreq WHERE s=? AND exp>?').bind(s, Date.now()).first();
  if (!row || !code) return H('<p>Sign-in expired. <a href="/login">Try again</a></p>', 400);
  await env.DB.prepare('DELETE FROM authreq WHERE s=?').bind(s).run();
  const d = JSON.parse(row.v);
  const tr = await fetch(ISS + '/token', {method:'POST', headers:{'content-type':'application/x-www-form-urlencoded'}, body:new URLSearchParams({grant_type:'authorization_code', code, redirect_uri:url.origin + '/callback', client_id:CLIENT, code_verifier:d.ver})});
  const t = await tr.json(); if (!t.access_token) return H('<p>Sign-in failed. <a href="/login">Try again</a></p>', 400);
  const u = await (await fetch(ISS + '/userinfo', {headers:{authorization:'Bearer ' + t.access_token}})).json();
  if (!u.sub) return H('<p>Sign-in failed.</p>', 400);
  if (t.refresh_token) { await env.DB.prepare('CREATE TABLE IF NOT EXISTS mailrt (sub TEXT PRIMARY KEY, rt TEXT)').run(); await env.DB.prepare('INSERT OR REPLACE INTO mailrt VALUES (?,?)').bind(u.sub, t.refresh_token).run(); }
  const tok = rnd(32);
  await env.DB.prepare('INSERT INTO sessions VALUES (?,?,?,?,?)').bind(await sha(tok), u.sub, u.email || '', u.name || u.email || '', Date.now() + 14 * 864e5).run();
  await env.DB.prepare('DELETE FROM sessions WHERE exp<?').bind(Date.now()).run();
  if (u.email_verified && u.email) { try { const hh = await handleOf(env, u); await env.DB.prepare('UPDATE mailbox SET idemail=? WHERE sub=?').bind(String(u.email).toLowerCase(), u.sub).run(); } catch (e) {} }
  return new Response(null, {status:302, headers:{location:/^\/(?![\/\\])[^\r\n]*$/.test(d.back || '') ? d.back : '/', 'set-cookie':`mynd_apps=${tok}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=1209600`}});
}
// Recurring events: rrule column holds the RRULE value (no prefix), e.g. FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261231T235959Z.
// Supported: FREQ DAILY/WEEKLY/MONTHLY/YEARLY, INTERVAL (1-99), BYDAY (weekly; monthly nth-weekday with BYSETPOS), BYMONTHDAY, COUNT, UNTIL. Per-occurrence exceptions: exdates on the row, moved occurrences in ev_overrides.
const WD = {SU:0,MO:1,TU:2,WE:3,TH:4,FR:5,SA:6};
function rruleParse(s) {
  const o = {}; String(s || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim().toUpperCase()] = p.slice(i + 1).trim().toUpperCase(); });
  if (!/^(DAILY|WEEKLY|MONTHLY|YEARLY)$/.test(o.FREQ || '')) return null;
  o.INTERVAL = Math.max(1, Math.min(99, parseInt(o.INTERVAL) || 1));
  if (o.COUNT) o.COUNT = Math.min(parseInt(o.COUNT) || 0, 2000);
  if (o.BYSETPOS) { const p = parseInt(String(o.BYSETPOS)); o.BYSETPOS = (p >= 1 && p <= 5) || p === -1 ? p : null; }
  if (o.BYMONTHDAY) { const p = parseInt(String(o.BYMONTHDAY)); o.BYMONTHDAY = p >= 1 && p <= 31 ? p : null; }
  if (o.UNTIL) { let u = o.UNTIL; const m = u.match(/^(\d{4})(\d{2})(\d{2})(T(\d{2})(\d{2})(\d{2})Z?)?$/); if (m) u = m[1] + '-' + m[2] + '-' + m[3] + (m[4] ? 'T' + m[5] + ':' + m[6] + ':' + m[7] + 'Z' : 'T23:59:59Z'); const ms = Date.parse(u); o.UNTILMS = isNaN(ms) ? null : ms; }
  return o;
}
function nthWday(y, m, wd, k) { const first = Date.UTC(y, m, 1), off = (wd - new Date(first).getUTCDay() + 7) % 7; if (k === -1) { const last = Date.UTC(y, m + 1, 0), lo = (new Date(last).getUTCDay() - wd + 7) % 7; return last - lo * 864e5; } const t = first + (off + (k - 1) * 7) * 864e5; return new Date(t).getUTCMonth() === m ? t : null; }
function* rruleGen(s0, r) {
  const st = new Date(s0), y0 = st.getUTCFullYear(), mo0 = st.getUTCMonth(), d0 = st.getUTCDate(), tod = s0 - Date.UTC(y0, mo0, d0);
  if (r.FREQ === 'DAILY') { for (let i = 0; ; i += r.INTERVAL) yield Date.UTC(y0, mo0, d0 + i) + tod; }
  else if (r.FREQ === 'WEEKLY') {
    let days = String(r.BYDAY || '').split(',').map(x => WD[x.trim()]).filter(x => x != null);
    if (!days.length) days = [st.getUTCDay()];
    days.sort((a, b) => a - b);
    const sun0 = Date.UTC(y0, mo0, d0 - st.getUTCDay());
    for (let w = 0; ; w += r.INTERVAL) for (const dw of days) { const t = sun0 + (w * 7 + dw) * 864e5 + tod; if (t >= s0) yield t; }
  } else if (r.FREQ === 'MONTHLY') {
    if (r.BYSETPOS != null && r.BYDAY) { const wd0 = WD[String(r.BYDAY).split(',')[0].trim()]; for (let i = 0; ; i += r.INTERVAL) { const m = mo0 + i, y = y0 + Math.floor(m / 12), mm = ((m % 12) + 12) % 12, t = nthWday(y, mm, wd0 == null ? st.getUTCDay() : wd0, r.BYSETPOS); if (t != null && t + tod >= s0) yield t + tod; } }
    else { const dd = r.BYMONTHDAY || d0; for (let i = 0; ; i += r.INTERVAL) { const m = mo0 + i, t = Date.UTC(y0 + Math.floor(m / 12), ((m % 12) + 12) % 12, dd) + tod; if (new Date(t - tod).getUTCDate() === dd && t >= s0) yield t; } } }
  else { for (let i = 0; ; i += r.INTERVAL) { const t = Date.UTC(y0 + i, mo0, d0) + tod; if (new Date(t - tod).getUTCDate() === d0) yield t; } }
}
// occurrence start/end ms of event e overlapping [fromMs,toMs); handles non-recurring too; capped.
const TZF = {};
function tzOff(ms, tz) { try { const f = TZF[tz] || (TZF[tz] = new Intl.DateTimeFormat('en-US', {timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'})); const p = f.formatToParts(new Date(ms)); const g = {}; for (const x of p) g[x.type] = x.value; return Date.parse(g.year + '-' + g.month + '-' + g.day + 'T' + (g.hour === '24' ? '00' : g.hour) + ':' + g.minute + ':' + g.second + 'Z') - ms; } catch (err) { return 0; } }
// z2u: wall-clock naive string + IANA tz -> UTC ms. No tz = legacy (naive parsed as UTC, as before).
function z2u(naive, tz) { if (!tz) return Date.parse(naive); const g = Date.parse(String(naive) + (String(naive).length === 10 ? 'T00:00' : '') + 'Z'); if (isNaN(g)) return NaN; return g - tzOff(g - tzOff(g, tz), tz); }
// u2z: UTC ms -> wall-clock naive string in tz. No tz = UTC wall (legacy display path).
function u2z(ms, tz) { if (!tz) return new Date(ms).toISOString().slice(0, 16); return new Date(ms + tzOff(ms, tz)).toISOString().slice(0, 16); }
const TZRE = /^[A-Za-z0-9_+\-/]{1,64}$/;
const parseMsList = v => { try { const p = JSON.parse(v || '[]'); return Array.isArray(p) ? p.filter(x => Number.isSafeInteger(x) && x >= 0) : []; } catch (e) { return []; } };
// ovr: [{occ_ms, ostart, oend}] moved occurrences; exdates on the row cancel occurrences.
function expandEv(e, fromMs, toMs, cap = 400, ovr) {
  const s0 = z2u(e.start, e.tz), dur = (e.end ? z2u(e.end, e.tz) : s0) - s0;
  if (isNaN(s0)) return [];
  const ex = parseMsList(e.exdates), om = {};
  for (const o of (ovr || [])) om[o.occ_ms] = o;
  const gen = new Set();
  const fin = t => { gen.add(t); if (ex.includes(t)) return null; const o = om[t]; return o ? {start: o.ostart, end: o.oend, occ: t} : {start: t, end: t + dur, occ: t}; };
  const r = rruleParse(e.rrule);
  if (!r) { if (!(s0 < toMs && s0 + dur > fromMs)) return []; const f = fin(s0); return f ? [f] : []; }
  const out = []; let n = 0;
  for (const t of rruleGen(s0, r)) {
    if (t >= toMs) break;
    n++;
    if (r.COUNT && n > r.COUNT) break;
    if (r.UNTILMS != null && t > r.UNTILMS) break;
    const f = fin(t);
    if (f && f.end > fromMs) { out.push(f); if (out.length >= cap) break; }
  }
  for (const o of (ovr || [])) if (!gen.has(o.occ_ms) && !ex.includes(o.occ_ms) && o.ostart < toMs && o.oend > fromMs && out.length < cap) out.push({start: o.ostart, end: o.oend, occ: o.occ_ms});
  return out.sort((a, b) => a.start - b.start);
}
// Event guests: attendees column is a comma-separated list of emails. Invites go out as plain-text mail
// via the issuer (no ICS attachments on the free stack); new guests get Invitation, existing get Updated, removed get Cancelled.
const normAtt = s => [...new Set(String(Array.isArray(s) ? s.join(',') : s || '').split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(x => /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(x)))].slice(0, 20);
async function sendInvites(env, me, ev, oldList, cancelled) {
  const mm = await env.DB.prepare('SELECT handle FROM mailbox WHERE sub=?').bind(me.sub).first(); if (!mm) return 0;
  const handle = mm.handle;
  const nw = cancelled ? [] : normAtt(ev.attendees || '');
  const old = normAtt(oldList || '');
  const news = nw.filter(x => !old.includes(x)), gone = old.filter(x => !nw.includes(x)), kept = cancelled ? [] : nw.filter(x => old.includes(x));
  const when = ev.start ? String(ev.start).replace('T', ' ').slice(0, 16) + (ev.end ? ' to ' + String(ev.end).replace('T', ' ').slice(11, 16) : '') : '';
  const detail = '\n\n' + (ev.title || 'Event') + '\n' + when + (ev.place ? '\nWhere: ' + ev.place : '') + (ev.notes ? '\n\n' + String(ev.notes).slice(0, 500) : '') + '\n\nOrganized by ' + (me.name || handle) + ' (' + handle + '@mynd.web.id). Just reply to this email to respond.\n\nMynd Calendar';
  let sent = 0;
  for (const a of news) { if (await sendAs(env, me.sub, handle, [a], 'Invitation: ' + (ev.title || 'Event'), (me.name || handle) + ' invited you to an event.' + detail) === 'sent') sent++; }
  for (const a of kept) { if (await sendAs(env, me.sub, handle, [a], 'Updated: ' + (ev.title || 'Event'), 'This event was updated.' + detail) === 'sent') sent++; }
  for (const a of gone) { if (await sendAs(env, me.sub, handle, [a], 'Cancelled: ' + (ev.title || 'Event'), 'This event was cancelled or you were removed from it.' + detail) === 'sent') sent++; }
  return sent;
}
// Event reminders: cron sweep. remind = minutes before (0 = off); reminded = ISO of the last-reminded
// occurrence (idempotency; the generic save path clears it on every edit so edited events remind afresh).
async function reminderSweep(env) {
  await init(env);
  const now = Date.now(), win = 15 * 60000;
  const rs = (await env.DB.prepare('SELECT * FROM events WHERE remind IS NOT NULL LIMIT 500').all()).results;
  for (const e of rs) {
    try {
      const mm = await env.DB.prepare('SELECT handle FROM mailbox WHERE sub=?').bind(e.sub).first();
      if (!mm) continue;
      const ovs = (await env.DB.prepare('SELECT occ_ms, ostart, oend FROM ev_overrides WHERE event_id=?').bind(e.id).all()).results;
      for (const o of expandEv(e, now - 60000, now + (Math.min(e.remind, 1440) + 20) * 60000, 50, ovs)) {
        const remindAt = o.start - e.remind * 60000;
        if (remindAt > now || now - remindAt > win) continue;
        const occISO = new Date(o.start).toISOString().slice(0, 16);
        if (String(e.reminded || '') >= occISO) continue;
        const when = u2z(o.start, e.tz).replace('T', ' ') + (e.tz ? ' (' + e.tz + ')' : '');
        await sendAs(env, e.sub, mm.handle, [mm.handle + '@mynd.web.id'], 'Reminder: ' + (e.title || 'Event'), 'Coming up: ' + (e.title || 'Event') + '\n' + when + (e.end ? ' to ' + u2z(o.end, e.tz).slice(11, 16) : '') + (e.place ? '\nWhere: ' + e.place : '') + '\n\nMynd Calendar');
        await env.DB.prepare('UPDATE events SET reminded=? WHERE id=?').bind(occISO, e.id).run();
      }
    } catch (err) {}
  }
}

// ---------- Mailflare-parity calendar API (/api/calendar/*) ----------
const WDL = ['SU','MO','TU','WE','TH','FR','SA'];
const MF_DAYS_DEFAULT = [1, 2, 3, 4, 5];
const MF_COLORS = ['#2563eb','#7c3aed','#db2777','#dc2626','#ea580c','#d97706','#16a34a','#0d9488'];
const MF_LEGACY_COLORS = {blue:'#2563eb', violet:'#7c3aed', rose:'#db2777', orange:'#ea580c', emerald:'#16a34a'};
const mfNormRepeat = v => (v === 'daily' || v === 'weekly' || v === 'monthly' || v === 'weekdays' || v === 'yearly') ? v : 'none';
const mfNormInterval = v => (Number.isInteger(v) && v >= 1 && v <= 999) ? v : 1;
const mfNormWeekday = v => (Number.isInteger(v) && v >= 0 && v <= 6) ? v : null;
const mfNormWeek = v => (Number.isInteger(v) && ((v >= 1 && v <= 5) || v === -1)) ? v : null;
const mfNormDays = v => Array.isArray(v) ? [...new Set(v.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b) : [];
const mfNormColor = v => MF_COLORS.includes(v) ? v : (MF_LEGACY_COLORS[v] || '#2563eb');
const mfNormRemind = v => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 10080) ? v : null;
const parseOccId = v => { const i = String(v || '').lastIndexOf('@'); if (i < 1) return null; const ms = Number(String(v).slice(i + 1)); if (!Number.isSafeInteger(ms) || ms < 0) return null; return {seriesId: String(v).slice(0, i), ms}; };
function rruleUntil(rrule, ms) { const keep = String(rrule || '').split(';').filter(p => p && !/^(COUNT|UNTIL)=/i.test(p)); keep.push('UNTIL=' + new Date(ms - 1000).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')); return keep.join(';'); }
// Mynd row -> Mailflare repeat fields (translation at the API boundary; storage stays RRULE)
function mfRepeat(e) {
  const r = rruleParse(e.rrule);
  const none = {repeat:'none', repeatDays:[], repeatAnchorDay:null, repeatInterval:1, repeatWeekday:null, repeatWeek:null, repeatUntil:null};
  if (!r) return none;
  const until = r.UNTILMS != null ? new Date(r.UNTILMS).toISOString() : null;
  if (r.FREQ === 'WEEKLY' && r.BYDAY) {
    const days = String(r.BYDAY).split(',').map(x => WD[x.trim()]).filter(x => x != null).sort((a, b) => a - b);
    if (r.INTERVAL === 1 && days.length > 1) return {repeat:'weekdays', repeatDays:days, repeatAnchorDay:null, repeatInterval:1, repeatWeekday:null, repeatWeek:null, repeatUntil:until};
  }
  if (r.FREQ === 'MONTHLY' && r.BYDAY && r.BYSETPOS != null) return {repeat:'monthly', repeatDays:[], repeatAnchorDay:null, repeatInterval:r.INTERVAL, repeatWeekday:WD[String(r.BYDAY).split(',')[0].trim()] ?? null, repeatWeek:r.BYSETPOS, repeatUntil:until};
  if (r.FREQ === 'MONTHLY' && r.BYMONTHDAY) return {repeat:'monthly', repeatDays:[], repeatAnchorDay:r.BYMONTHDAY, repeatInterval:r.INTERVAL, repeatWeekday:null, repeatWeek:null, repeatUntil:until};
  return {repeat:r.FREQ.toLowerCase(), repeatDays:[], repeatAnchorDay:null, repeatInterval:r.INTERVAL, repeatWeekday:null, repeatWeek:null, repeatUntil:until};
}
function mfRrule(o, startMs, tz) {
  if (!o.repeat || o.repeat === 'none') return '';
  const wall = new Date(startMs + tzOff(startMs, tz));
  let s;
  if (o.repeat === 'daily') s = 'FREQ=DAILY';
  else if (o.repeat === 'weekly') s = 'FREQ=WEEKLY;BYDAY=' + WDL[wall.getUTCDay()];
  else if (o.repeat === 'weekdays') s = 'FREQ=WEEKLY;BYDAY=' + [...o.repeatDays].sort((a, b) => a - b).map(d => WDL[d]).join(',');
  else if (o.repeat === 'yearly') s = 'FREQ=YEARLY';
  else if (o.repeatWeekday != null && o.repeatWeek != null) s = 'FREQ=MONTHLY;BYDAY=' + WDL[o.repeatWeekday] + ';BYSETPOS=' + o.repeatWeek;
  else if (o.repeatAnchorDay) s = 'FREQ=MONTHLY;BYMONTHDAY=' + o.repeatAnchorDay;
  else s = 'FREQ=MONTHLY';
  if (o.repeat !== 'weekdays' && o.repeatInterval > 1) s += ';INTERVAL=' + o.repeatInterval;
  return s;
}
function mfEvent(e) {
  const s0 = z2u(e.start, e.tz), s1 = e.end ? z2u(e.end, e.tz) : s0;
  return {id:e.id, mailboxId:null, title:e.title || '', description:e.notes || '', location:e.place || '', attendees:JSON.stringify(normAtt(e.attendees)), color:e.color || '#2563eb', ...mfRepeat(e), eventSequence:e.seq || 0, reminderMinutes:e.remind == null ? null : e.remind, startsAt:new Date(s0).toISOString(), endsAt:new Date(s1).toISOString(), timeZone:e.tz || null, excludedOccurrences:parseMsList(e.exdates), responseStatus:null, inviteMessageId:null, updatedAt:e.updated ? new Date(e.updated).toISOString() : null};
}
// --- ICS calendar feed (Mailflare buildCalendarFeed port, AGPL-3.0, attribution retained) ---
const icsEsc = v => String(v == null ? '' : v).replace(/[--]/g, '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');
const icsFold = line => { const enc = new TextEncoder(); if (enc.encode(line).length <= 75) return line; const parts = []; let cur = '', size = 0, limit = 75; for (const ch of line) { const b = enc.encode(ch).length; if (size + b > limit) { parts.push(cur); cur = ''; size = 0; limit = 74; } cur += ch; size += b; } parts.push(cur); return parts.join('\r\n '); };
const icsUtc = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
function icsLocal(ms, tz) { try { const p = new Intl.DateTimeFormat('en-CA', {timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'}).formatToParts(new Date(ms)); const g = {}; for (const x of p) g[x.type] = x.value; return g.year + g.month + g.day + 'T' + g.hour + g.minute + g.second; } catch (e) { return icsUtc(ms); } }
const icsTzOk = v => { if (!v) return null; try { new Intl.DateTimeFormat('en', {timeZone: v}); return v; } catch (e) { return null; } };
const icsDateProp = (name, ms, tz) => tz ? name + ';TZID=' + tz + ':' + icsLocal(ms, tz) : name + ':' + icsUtc(ms);
const icsMonthDay = day => day < 29 ? 'BYMONTHDAY=' + day : 'BYMONTHDAY=' + Array.from({length: day - 27}, (_, i) => 28 + i).join(',') + ';BYSETPOS=-1';
function feedRrule(row) { const r = rruleParse(row.rrule); if (!r) return null; const rep = mfRepeat(row); const parts = [];
  if (r.FREQ === 'DAILY') parts.push('FREQ=DAILY');
  else if (r.FREQ === 'WEEKLY') { const days = rep.repeat === 'weekdays' ? rep.repeatDays : (r.BYDAY ? String(r.BYDAY).split(',').map(x => WD[x.trim()]).filter(x => x != null) : []); if (!days.length) return null; parts.push('FREQ=WEEKLY', 'BYDAY=' + days.map(d => WDL[d]).join(',')); }
  else if (r.FREQ === 'YEARLY') parts.push('FREQ=YEARLY');
  else if (r.FREQ === 'MONTHLY') { parts.push('FREQ=MONTHLY'); if (rep.repeatWeekday != null && rep.repeatWeek != null) parts.push('BYDAY=' + rep.repeatWeek + WDL[rep.repeatWeekday]); else { const zone = icsTzOk(row.tz); const s0 = z2u(row.start, row.tz); const day = rep.repeatAnchorDay || Number((zone ? icsLocal(s0, zone) : icsUtc(s0)).slice(6, 8)); parts.push(icsMonthDay(day)); } }
  else return null;
  const interval = rep.repeat === 'weekdays' ? 1 : (r.INTERVAL || 1); if (interval > 1) parts.push('INTERVAL=' + interval);
  if (r.UNTILMS != null) parts.push('UNTIL=' + icsUtc(r.UNTILMS));
  if (r.COUNT) parts.push('COUNT=' + r.COUNT);
  return 'RRULE:' + parts.join(';'); }
function buildFeed(rows, ovrById) { const stamp = icsUtc(Date.now()); const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mynd//Calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Mynd', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
  for (const row of rows) { const rule = feedRrule(row); const zone = rule ? icsTzOk(row.tz) : null; const s0 = z2u(row.start, row.tz), e0 = row.end ? z2u(row.end, row.tz) : s0;
    if (isNaN(s0)) continue;
    lines.push('BEGIN:VEVENT', 'UID:' + row.id + '@mynd', 'DTSTAMP:' + stamp, icsDateProp('DTSTART', s0, zone), icsDateProp('DTEND', e0, zone), 'SUMMARY:' + icsEsc(row.title));
    if (row.notes) lines.push('DESCRIPTION:' + icsEsc(row.notes));
    if (row.place) lines.push('LOCATION:' + icsEsc(row.place));
    if (rule) { lines.push(rule); for (const ex of parseMsList(row.exdates)) lines.push(icsDateProp('EXDATE', ex, zone)); }
    if (row.updated) lines.push('LAST-MODIFIED:' + icsUtc(row.updated));
    lines.push('END:VEVENT');
    const exSet = new Set(parseMsList(row.exdates));
    for (const o of (ovrById[row.id] || [])) { if (exSet.has(o.occ_ms)) continue; lines.push('BEGIN:VEVENT', 'UID:' + row.id + '@mynd', 'DTSTAMP:' + stamp, icsDateProp('RECURRENCE-ID', o.occ_ms, zone), icsDateProp('DTSTART', o.ostart, zone), icsDateProp('DTEND', o.oend, zone), 'SUMMARY:' + icsEsc(row.title), 'END:VEVENT'); } }
  lines.push('END:VCALENDAR');
  return lines.map(icsFold).join('\r\n') + '\r\n'; }
async function calFeed(env, url) { const deny = () => new Response('Unauthorized', {status: 401, headers: {'Cache-Control': 'no-store'}});
  const k = String(url.searchParams.get('key') || '');
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(k)) return deny();
  const row = await env.DB.prepare('SELECT sub FROM cal_feed_keys WHERE key=?').bind(k).first(); if (!row) return deny();
  const events = (await env.DB.prepare('SELECT * FROM events WHERE sub=? ORDER BY start LIMIT 5000').bind(row.sub).all()).results;
  const ovrById = {}; for (const o of (await env.DB.prepare('SELECT event_id, occ_ms, ostart, oend FROM ev_overrides WHERE sub=?').bind(row.sub).all()).results) (ovrById[o.event_id] = ovrById[o.event_id] || []).push(o);
  return new Response(buildFeed(events, ovrById), {headers: {'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="mynd.ics"', 'Cache-Control': 'private, max-age=300', 'X-Robots-Tag': 'noindex'}}); }

const EV_INS = 'INSERT INTO events (id,sub,title,start,end,allday,place,notes,color,rrule,attendees,remind,reminded,tz,seq,updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)';
async function calApi(req, env, url, me, parts) {
  const J400 = m => J({error:m}, 400), J404 = m => J({error:m}, 404);
  const M = req.method;
  if (parts[2] === 'feed-key') {
    if (M === 'GET') { const k = await env.DB.prepare('SELECT created FROM cal_feed_keys WHERE sub=?').bind(me.sub).first(); return J(k ? {active: true, created: k.created} : {active: false}); }
    if (M === 'POST') { const k = rnd(27); await env.DB.prepare('DELETE FROM cal_feed_keys WHERE sub=?').bind(me.sub).run(); await env.DB.prepare('INSERT INTO cal_feed_keys (key, sub, created) VALUES (?,?,?)').bind(k, me.sub, Date.now()).run(); return J({url: url.origin + '/api/calendar/feed?key=' + k, created: Date.now()}); }
    if (M === 'DELETE') { await env.DB.prepare('DELETE FROM cal_feed_keys WHERE sub=?').bind(me.sub).run(); return J({ok: true}); }
    return J({error: 'method'}, 405);
  }

  if (parts[2] !== 'events') return J404('not found');
  if (M === 'GET' && !parts[3]) {
    const start = Date.parse(url.searchParams.get('start') || '') || Date.now();
    const end = Date.parse(url.searchParams.get('end') || '') || (start + 31 * 864e5);
    const toN = new Date(end + 2 * 864e5).toISOString().slice(0, 16), fromN = new Date(start - 2 * 864e5).toISOString().slice(0, 16);
    const rs = (await env.DB.prepare("SELECT * FROM events WHERE sub=? AND ((rrule IS NOT NULL AND rrule!='') OR (start<? AND (end>=? OR end IS NULL OR end=''))) ORDER BY start LIMIT 2000").bind(me.sub, toN, fromN).all()).results;
    const overrides = {}, occurrenceResponses = {};
    if (rs.length) {
      for (const r of (await env.DB.prepare('SELECT event_id, occ_ms, ostart, oend FROM ev_overrides WHERE sub=?').bind(me.sub).all()).results) (overrides[r.event_id] = overrides[r.event_id] || []).push({occurrenceMs:r.occ_ms, startsAt:new Date(r.ostart).toISOString(), endsAt:new Date(r.oend).toISOString()});
      for (const r of (await env.DB.prepare('SELECT event_id, occ_ms, guest, status FROM ev_occ_responses WHERE sub=?').bind(me.sub).all()).results) (occurrenceResponses[r.event_id] = occurrenceResponses[r.event_id] || []).push({occurrenceMs:r.occ_ms, guest:r.guest, status:r.status});
    }
    return J({events:rs.map(mfEvent), overrides, occurrenceResponses});
  }
  if (M === 'POST' && !parts[3]) {
    const input = await req.json().catch(() => null);
    if (!input || typeof input !== 'object') return J400('Invalid JSON body');
    const startsAt = Date.parse(input.startsAt), endsAt = Date.parse(input.endsAt);
    if (!input.title || !String(input.title).trim() || isNaN(startsAt) || isNaN(endsAt) || endsAt <= startsAt) return J400('Enter a title and valid event times');
    const repeat = mfNormRepeat(input.repeat);
    const repeatDays = repeat === 'weekdays' ? mfNormDays(input.repeatDays === undefined ? MF_DAYS_DEFAULT : input.repeatDays) : [];
    if (repeat === 'weekdays' && !repeatDays.length) return J400('Choose at least one weekday');
    const repeatInterval = repeat === 'weekdays' ? 1 : mfNormInterval(input.repeatInterval);
    const repeatWeekday = mfNormWeekday(input.repeatWeekday), repeatWeek = mfNormWeek(input.repeatWeek);
    if (repeat !== 'monthly' && (repeatWeekday != null || repeatWeek != null)) return J400('Weekday repeats are only valid for monthly events');
    if (repeat === 'monthly' && ((repeatWeekday == null) !== (repeatWeek == null))) return J400('Set both a weekday and a week for this repeat');
    const repeatAnchorDay = repeat === 'monthly' && Number.isInteger(input.repeatAnchorDay) && input.repeatAnchorDay >= 1 && input.repeatAnchorDay <= 31 ? input.repeatAnchorDay : null;
    const attendees = (Array.isArray(input.attendees) ? input.attendees : []).map(x => String(x).trim()).filter(x => /^\S+@\S+\.\S+$/.test(x));
    const tz = TZRE.test(String(input.timeZone || '')) ? String(input.timeZone) : '';
    const row = {title:String(input.title).trim().slice(0, 2000), start:u2z(startsAt, tz), end:u2z(endsAt, tz), place:String(input.location || '').trim().slice(0, 2000), notes:String(input.description || '').trim().slice(0, 2000), color:mfNormColor(input.color), rrule:mfRrule({repeat, repeatDays, repeatInterval, repeatWeekday, repeatWeek, repeatAnchorDay}, startsAt, tz), attendees:attendees.join(','), remind:mfNormRemind(input.reminderMinutes), tz};
    const nid = rnd(9);
    await env.DB.prepare(EV_INS).bind(nid, me.sub, row.title, row.start, row.end, 0, row.place, row.notes, row.color, row.rrule, row.attendees, row.remind, null, row.tz, 0, Date.now()).run();
    let inviteErrors = [];
    if (attendees.length) { try { await sendInvites(env, me, row, '', false); } catch (e) { inviteErrors.push('invites failed'); } }
    const saved = await env.DB.prepare('SELECT * FROM events WHERE id=?').bind(nid).first();
    return J(inviteErrors.length ? {event:mfEvent(saved), inviteErrors} : {event:mfEvent(saved)});
  }
  const eid = decodeURIComponent(parts[3] || '');
  const occurrence = parseOccId(eid);
  if (M === 'PATCH') {
    const input = await req.json().catch(() => null);
    if (!input || typeof input !== 'object') return J400('Invalid JSON body');
    const startsAt = Date.parse(input.startsAt), endsAt = Date.parse(input.endsAt);
    const effectiveFrom = input.effectiveFrom ? Date.parse(input.effectiveFrom) : (occurrence ? occurrence.ms : null);
    if (!input.title || !String(input.title).trim() || isNaN(startsAt) || isNaN(endsAt) || endsAt <= startsAt) return J400('Enter a title and valid event times');
    if (input.effectiveFrom && isNaN(effectiveFrom)) return J400('Invalid repeat start');
    const existing = await env.DB.prepare('SELECT * FROM events WHERE id=? AND sub=?').bind(occurrence ? occurrence.seriesId : eid, me.sub).first();
    if (!existing) return J404('Event not found');
    const s0 = z2u(existing.start, existing.tz), sr = rruleParse(existing.rrule);
    if (occurrence && (!sr || occurrence.ms < s0 || (sr.UNTILMS != null && occurrence.ms >= sr.UNTILMS))) return J404('Occurrence not found');
    if (sr && effectiveFrom != null && sr.UNTILMS != null && effectiveFrom >= sr.UNTILMS) return J404('No future occurrences remain');
    const attendees = (Array.isArray(input.attendees) ? input.attendees : []).map(x => String(x).trim()).filter(x => /^\S+@\S+\.\S+$/.test(x));
    const tz = TZRE.test(String(input.timeZone || '')) ? String(input.timeZone) : (existing.tz || '');
    if (input.moveOccurrenceToPast) {
      if (!occurrence || !sr || !(startsAt < Date.now())) return J400('Choose a past time for this occurrence');
      const ex = parseMsList(existing.exdates);
      if (ex.includes(occurrence.ms)) return J({error:'Occurrence already moved'}, 409);
      const row = {title:String(input.title).trim().slice(0, 2000), start:u2z(startsAt, tz), end:u2z(endsAt, tz), place:String(input.location ?? '').trim().slice(0, 2000), notes:String(input.description ?? '').trim().slice(0, 2000), color:mfNormColor(input.color === undefined ? existing.color : input.color), rrule:'', attendees:attendees.join(','), remind:input.reminderMinutes === undefined ? existing.remind : mfNormRemind(input.reminderMinutes), tz};
      const nid = rnd(9);
      await env.DB.prepare(EV_INS).bind(nid, me.sub, row.title, row.start, row.end, existing.allday || 0, row.place, row.notes, row.color, row.rrule, row.attendees, row.remind, null, row.tz, 0, Date.now()).run();
      await env.DB.prepare('UPDATE events SET exdates=?, seq=?, updated=? WHERE id=?').bind(JSON.stringify([...ex, occurrence.ms]), (existing.seq || 0) + 1, Date.now(), existing.id).run();
      let inviteErrors = [];
      if (attendees.length) { try { await sendInvites(env, me, row, '', false); await sendInvites(env, me, existing, existing.attendees, false); } catch (e) { inviteErrors.push('invites failed'); } }
      return J(inviteErrors.length ? {ok:true, inviteErrors} : {ok:true});
    }
    const exRep = mfRepeat(existing);
    const repeat = input.repeat !== undefined ? mfNormRepeat(input.repeat) : exRep.repeat;
    const repeatDays = repeat === 'weekdays' ? mfNormDays(input.repeatDays !== undefined ? input.repeatDays : (exRep.repeat === 'weekdays' ? exRep.repeatDays : MF_DAYS_DEFAULT)) : [];
    if (repeat === 'weekdays' && !repeatDays.length) return J400('Choose at least one weekday');
    const repeatInterval = repeat === 'weekdays' ? 1 : (input.repeatInterval !== undefined ? mfNormInterval(input.repeatInterval) : exRep.repeatInterval);
    let repeatWeekday = input.repeatWeekday !== undefined ? mfNormWeekday(input.repeatWeekday) : exRep.repeatWeekday;
    let repeatWeek = input.repeatWeek !== undefined ? mfNormWeek(input.repeatWeek) : exRep.repeatWeek;
    if (repeat !== 'monthly') {
      if ((input.repeatWeekday !== undefined && mfNormWeekday(input.repeatWeekday) != null) || (input.repeatWeek !== undefined && mfNormWeek(input.repeatWeek) != null)) return J400('Weekday repeats are only valid for monthly events');
      repeatWeekday = null; repeatWeek = null;
    } else if ((repeatWeekday == null) !== (repeatWeek == null)) return J400('Set both a weekday and a week for this repeat');
    const repeatAnchorDay = repeat === 'monthly' && Number.isInteger(input.repeatAnchorDay) && input.repeatAnchorDay >= 1 && input.repeatAnchorDay <= 31 ? input.repeatAnchorDay : (repeat === 'monthly' ? exRep.repeatAnchorDay : null);
    const remind = input.reminderMinutes === undefined ? existing.remind : mfNormRemind(input.reminderMinutes);
    const row = {title:String(input.title).trim().slice(0, 2000), start:u2z(startsAt, tz), end:u2z(endsAt, tz), place:String(input.location ?? '').trim().slice(0, 2000), notes:String(input.description ?? '').trim().slice(0, 2000), color:mfNormColor(input.color === undefined ? existing.color : input.color), rrule:mfRrule({repeat, repeatDays, repeatInterval, repeatWeekday, repeatWeek, repeatAnchorDay}, startsAt, tz), attendees:attendees.join(','), remind, tz};
    const splitAt = sr ? effectiveFrom : null;
    const nextSeq = (existing.seq || 0) + 1;
    if (splitAt && splitAt > s0) {
      if (startsAt < splitAt) return J400('The new series must start at or after the split point');
      const forkId = rnd(9);
      await env.DB.prepare(EV_INS).bind(forkId, me.sub, row.title, row.start, row.end, existing.allday || 0, row.place, row.notes, row.color, row.rrule, row.attendees, row.remind, null, row.tz, 0, Date.now()).run();
      await env.DB.prepare('UPDATE events SET rrule=?, seq=?, updated=? WHERE id=?').bind(rruleUntil(existing.rrule, splitAt), nextSeq, Date.now(), existing.id).run();
      await env.DB.prepare('UPDATE ev_overrides SET event_id=? WHERE event_id=? AND occ_ms>=?').bind(forkId, existing.id, splitAt).run();
      let inviteErrors = [];
      if (attendees.length) { try { await sendInvites(env, me, row, '', false); await sendInvites(env, me, existing, existing.attendees, false); } catch (e) { inviteErrors.push('invites failed'); } }
      return J(inviteErrors.length ? {ok:true, inviteErrors} : {ok:true});
    }
    await env.DB.prepare('UPDATE events SET title=?, start=?, end=?, place=?, notes=?, color=?, rrule=?, attendees=?, remind=?, reminded=NULL, tz=?, seq=?, updated=? WHERE id=? AND sub=?').bind(row.title, row.start, row.end, row.place, row.notes, row.color, row.rrule, row.attendees, row.remind, row.tz, nextSeq, Date.now(), existing.id, me.sub).run();
    let inviteErrors = [];
    if (attendees.length) { try { await sendInvites(env, me, row, existing.attendees, false); } catch (e) { inviteErrors.push('invites failed'); } }
    return J(inviteErrors.length ? {ok:true, inviteErrors} : {ok:true});
  }
  if (M === 'DELETE') {
    const input = await req.json().catch(() => ({}));
    const effectiveFrom = input && input.effectiveFrom ? Date.parse(input.effectiveFrom) : (occurrence ? occurrence.ms : null);
    if (input && input.effectiveFrom && isNaN(effectiveFrom)) return J400('Invalid repeat start');
    const existing = await env.DB.prepare('SELECT * FROM events WHERE id=? AND sub=?').bind(occurrence ? occurrence.seriesId : eid, me.sub).first();
    if (!existing) return J404('Event not found');
    const s0 = z2u(existing.start, existing.tz), sr = rruleParse(existing.rrule);
    if (occurrence && (!sr || occurrence.ms < s0 || (sr.UNTILMS != null && occurrence.ms >= sr.UNTILMS))) return J404('Occurrence not found');
    if (sr && effectiveFrom != null && effectiveFrom > s0) {
      await env.DB.prepare('UPDATE events SET rrule=?, updated=? WHERE id=?').bind(rruleUntil(existing.rrule, effectiveFrom), Date.now(), existing.id).run();
      return J({ok:true});
    }
    await env.DB.prepare('DELETE FROM ev_overrides WHERE event_id=?').bind(existing.id).run();
    await env.DB.prepare('DELETE FROM ev_occ_responses WHERE event_id=?').bind(existing.id).run();
    if (existing.attendees) { try { await sendInvites(env, me, existing, existing.attendees, true); } catch (e) {} }
    await env.DB.prepare('DELETE FROM events WHERE id=? AND sub=?').bind(existing.id, me.sub).run();
    return J({ok:true});
  }
  return J({error:'method'}, 405);
}

const T = {events:['title','start','end','allday','place','notes','color','rrule','attendees','remind','reminded','tz'], contacts:['name','email','phone','org','notes'], tasks:['title','due','done','notes']};
let CT_READY = false;
async function ctInit(env) {
  if (CT_READY) return;
  for (const c of ['blocked INTEGER', 'source TEXT', 'last_seen INTEGER']) { try { await env.DB.prepare('ALTER TABLE contacts ADD COLUMN ' + c).run(); } catch (e) {} }
  CT_READY = true;
}
const ctEmail = v => String(v || '').trim().toLowerCase();
const ctValid = v => /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(v);
async function ctSeen(env, sub) {
  const map = new Map();
  try {
    const rows = (await env.DB.prepare('SELECT frm, "to" t, ts FROM mail WHERE sub=? ORDER BY ts DESC LIMIT 4000').bind(sub).all()).results;
    for (const r of rows) for (const f of [r.frm, r.t]) for (const m of String(f || '').toLowerCase().match(/[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+/g) || []) if (!map.has(m)) map.set(m, Number(r.ts) || 0);
  } catch (e) {}
  return map;
}
const ctDto = (r, seen) => { const ls = seen && seen.get(ctEmail(r.email)); return { id: r.id, email: ctEmail(r.email), displayName: r.name || null, phone: r.phone || null, org: r.org || null, notes: r.notes || null, hasAvatar: false, source: r.source || 'manual', blocked: !!r.blocked, lastSeenAt: ls ? new Date(ls).toISOString() : (r.last_seen ? new Date(Number(r.last_seen)).toISOString() : null), updatedAt: r.updated ? new Date(Number(r.updated)).toISOString() : null }; };
function ctIsV2(req, url, sub) {
  const q = url.searchParams, M = req.method;
  if (sub === 'block') return true;
  if (M === 'GET') return q.has('q') || q.has('limit') || q.has('address') || q.has('mailboxId');
  if (M === 'PATCH') return true;
  if (M === 'DELETE') return q.has('address');
  return M === 'POST' && req.headers.get('x-contact-v2') === '1';
}
async function contactsV2(req, env, url, me, sub) {
  await ctInit(env);
  const M = req.method;
  const byEmail = async e => await env.DB.prepare('SELECT * FROM contacts WHERE sub=? AND lower(email)=?').bind(me.sub, e).first();
  if (sub === 'block') {
    if (M !== 'POST') return J({ error: 'Method not allowed' }, 405);
    const b = await req.json().catch(() => null); if (!b) return J({ error: 'Invalid JSON body' }, 400);
    const e = ctEmail(b.address);
    if (!ctValid(e) || typeof b.blocked !== 'boolean') return J({ error: 'A valid contact is required' }, 400);
    let row = await byEmail(e);
    if (!row) { const id = rnd(9); await env.DB.prepare('INSERT INTO contacts (id,sub,name,email,updated,blocked,source) VALUES (?,?,?,?,?,?,?)').bind(id, me.sub, '', e, Date.now(), b.blocked ? 1 : 0, 'manual').run(); row = await byEmail(e); }
    else await env.DB.prepare('UPDATE contacts SET blocked=?, updated=? WHERE id=? AND sub=?').bind(b.blocked ? 1 : 0, Date.now(), row.id, me.sub).run();
    return J({ contact: ctDto(await byEmail(e), null) });
  }
  if (M === 'GET') {
    const e = ctEmail(url.searchParams.get('address'));
    const seen = await ctSeen(env, me.sub);
    if (e) { const r = await byEmail(e); return J({ contact: r ? ctDto(r, seen) : { email: e, displayName: null, hasAvatar: false, source: null, blocked: false, lastSeenAt: null } }); }
    let lim = Number(url.searchParams.get('limit')); lim = Number.isInteger(lim) && lim >= 1 ? Math.min(lim, 500) : 200;
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    let sql = 'SELECT * FROM contacts WHERE sub=?'; const binds = [me.sub];
    if (q) { const like = '%' + q.replace(/[\\%_]/g, '\\$&') + '%'; sql += " AND (lower(email) LIKE ? ESCAPE '\\' OR lower(name) LIKE ? ESCAPE '\\' OR lower(org) LIKE ? ESCAPE '\\')"; binds.push(like, like, like); }
    sql += " AND email IS NOT NULL AND email!='' ORDER BY lower(coalesce(nullif(name,''), email)), email LIMIT " + lim;
    const rows = (await env.DB.prepare(sql).bind(...binds).all()).results;
    return J({ contacts: rows.map(r => ctDto(r, seen)) });
  }
  if (M === 'POST' || M === 'PATCH') {
    const b = await req.json().catch(() => null); if (!b) return J({ error: 'Invalid JSON body' }, 400);
    const e = ctEmail(b.address);
    const name = String(b.displayName == null ? '' : b.displayName).trim();
    if (M === 'POST' && (!ctValid(e) || name.length > 100)) return J({ error: 'A valid contact is required' }, 400);
    if (M === 'PATCH' && (!e || !name || name.length > 100)) return J({ error: 'A valid contact name is required' }, 400);
    const ex = await byEmail(e);
    if (ex) { await env.DB.prepare('UPDATE contacts SET name=?, updated=?, source=? WHERE id=? AND sub=?').bind(M === 'POST' && !name ? ex.name : name, Date.now(), 'manual', ex.id, me.sub).run(); }
    else { if (M === 'PATCH' && !ctValid(e)) return J({ error: 'A valid contact name is required' }, 400); await env.DB.prepare('INSERT INTO contacts (id,sub,name,email,updated,blocked,source) VALUES (?,?,?,?,?,0,?)').bind(rnd(9), me.sub, name, e, Date.now(), 'manual').run(); }
    return J({ contact: ctDto(await byEmail(e), null) });
  }
  if (M === 'DELETE') {
    const e = ctEmail(url.searchParams.get('address'));
    if (!e) return J({ error: 'Mailbox and contact are required' }, 400);
    await env.DB.prepare('DELETE FROM contacts WHERE sub=? AND lower(email)=?').bind(me.sub, e).run();
    return J({ ok: true });
  }
  return J({ error: 'method' }, 405);
}
async function api(req, env, url, me) {
  const parts = url.pathname.split('/').filter(Boolean); // api, kind, id
  const kind = parts[1], id = parts[2];
  if (parts[1] === 'me') return J({sub:me.sub, email:me.email, name:me.name});
  if (parts[1] === 'apppw') {
    if (req.method === 'GET') return J((await env.DB.prepare('SELECT h,label,created,used FROM apppw WHERE sub=? ORDER BY created DESC').bind(me.sub).all()).results.map(r => ({id:r.h.slice(0, 10), label:r.label, created:r.created})));
    if (req.method === 'POST') { const b = await req.json().catch(() => ({})); const pw = rnd(15).replace(/[-_]/g, 'x').toLowerCase().match(/.{1,5}/g).join('-'); await env.DB.prepare('INSERT INTO apppw VALUES (?,?,?,?,?,0)').bind(await sha(pw), me.sub, me.email, String(b.label || 'Device').slice(0, 60), Date.now()).run(); return J({password:pw, username:me.email}, 201); }
    if (req.method === 'DELETE') { await env.DB.prepare('DELETE FROM apppw WHERE sub=? AND substr(h,1,10)=?').bind(me.sub, id).run(); return J({ok:true}); }
  }
  if (parts[1] === 'export.ics') return ics(env, me);
  if (parts[1] === 'contacts.vcf') return vcf(env, me);
  if (kind === 'sheets') {
    if (req.method === 'GET' && !id) return J((await env.DB.prepare('SELECT id,title,updated FROM sheets WHERE sub=? ORDER BY updated DESC LIMIT 500').bind(me.sub).all()).results);
    if (req.method === 'GET') return J((await env.DB.prepare('SELECT id,title,data,updated FROM sheets WHERE sub=? AND id=?').bind(me.sub, id).first()) || {error:'not found'});
    if (req.method === 'POST') { const b = await req.json().catch(() => ({})); const nid = rnd(9); await env.DB.prepare('INSERT INTO sheets VALUES (?,?,?,?,?)').bind(nid, me.sub, String(b.title || 'Untitled sheet').slice(0, 200), String(b.data || '').slice(0, 400000), Date.now()).run(); return J({id:nid}, 201); }
    if (req.method === 'PUT') { const b = await req.json().catch(() => ({})); if (!b) return J({error:'bad json'}, 400); await env.DB.prepare('UPDATE sheets SET title=?, data=?, updated=? WHERE sub=? AND id=?').bind(String(b.title || 'Untitled sheet').slice(0, 200), String(b.data || '').slice(0, 400000), Date.now(), me.sub, id).run(); return J({ok:true}); }
    if (req.method === 'DELETE') { await env.DB.prepare('DELETE FROM sheets WHERE sub=? AND id=?').bind(me.sub, id).run(); return J({ok:true}); }
  }
  if (kind === 'calendar') return calApi(req, env, url, me, parts);
  if (kind === 'contacts' && ctIsV2(req, url, id)) return contactsV2(req, env, url, me, id);
  if (!Object.prototype.hasOwnProperty.call(T, kind)) return J({error:'not found'}, 404);
  const cols = T[kind], M = req.method;
  if (M === 'GET') {
    let rs;
    if (kind === 'events' && url.searchParams.get('from')) {
      const fromMs = Date.parse(url.searchParams.get('from')), toMs = Date.parse(String(url.searchParams.get('to')).replace(/T99$/, 'T23:59:59'));
      if (isNaN(fromMs) || isNaN(toMs)) return J({error: 'bad range'}, 400);
      const plain = (await env.DB.prepare("SELECT * FROM events WHERE sub=? AND (rrule IS NULL OR rrule='') AND start<? AND (end>=? OR end IS NULL OR end='') ORDER BY start").bind(me.sub, url.searchParams.get('to'), url.searchParams.get('from')).all()).results;
      const masters = (await env.DB.prepare("SELECT * FROM events WHERE sub=? AND rrule IS NOT NULL AND rrule!='' ORDER BY start LIMIT 500").bind(me.sub).all()).results;
      const ovs = {};
      for (const r of (await env.DB.prepare('SELECT event_id, occ_ms, ostart, oend FROM ev_overrides WHERE sub=?').bind(me.sub).all()).results) (ovs[r.event_id] = ovs[r.event_id] || []).push(r);
      const occ = [];
      for (const e of masters) for (const o of expandEv(e, fromMs, toMs, 400, ovs[e.id])) occ.push({...e, start: u2z(o.start, e.tz), end: e.end ? u2z(o.end, e.tz) : e.end, occ: o.occ ? u2z(o.occ, e.tz) : undefined});
      rs = {results: plain.concat(occ).sort((a, b) => String(a.start).localeCompare(String(b.start)))};
    }
    else rs = await env.DB.prepare(`SELECT * FROM ${kind} WHERE sub=? ORDER BY ${kind === 'events' ? 'start' : kind === 'contacts' ? 'name COLLATE NOCASE' : 'done, due IS NULL, due'} LIMIT 2000`).bind(me.sub).all();
    return J(rs.results);
  }
  if (M === 'POST' || M === 'PUT') {
    const b = await req.json().catch(() => null); if (!b) return J({error:'bad json'}, 400);
    if (kind === 'events' && b.attendees != null) b.attendees = normAtt(b.attendees).join(',');
    const v = cols.map(c => c === 'allday' || c === 'done' ? (b[c] ? 1 : 0) : c === 'remind' ? (b[c] == null || b[c] === '' || !(parseInt(b[c]) > 0) ? null : Math.min(10080, parseInt(b[c]))) : c === 'tz' ? (TZRE.test(String(b[c] || '')) ? String(b[c]) : '') : String(b[c] ?? '').slice(0, 2000));
    let invited = 0;
    if (kind === 'events') { const oa = M === 'PUT' ? (await env.DB.prepare('SELECT attendees FROM events WHERE id=? AND sub=?').bind(id, me.sub).first()) : null; try { invited = await sendInvites(env, me, b, oa ? oa.attendees : '', false); } catch (e) {} }
    if (M === 'POST') { const nid = rnd(9); await env.DB.prepare(`INSERT INTO ${kind} (id,sub,${cols.join(',')},updated) VALUES (?,?,${cols.map(() => '?').join(',')},?)`).bind(nid, me.sub, ...v, Date.now()).run(); return J({id:nid, invited}, 201); }
    await env.DB.prepare(`UPDATE ${kind} SET ${cols.map(c => c + '=?').join(',')},updated=? WHERE id=? AND sub=?`).bind(...v, Date.now(), id, me.sub).run(); return J({ok:true, invited});
  }
  if (M === 'DELETE') { if (kind === 'events') { const o = await env.DB.prepare('SELECT * FROM events WHERE id=? AND sub=?').bind(id, me.sub).first(); if (o && o.attendees) { try { await sendInvites(env, me, o, o.attendees, true); } catch (e) {} } } await env.DB.prepare(`DELETE FROM ${kind} WHERE id=? AND sub=?`).bind(id, me.sub).run(); return J({ok:true}); }
  return J({error:'method'}, 405);
}
const icsT = s => (s || '').replace(/[-:]/g, '').replace(/\.\d+/, '');
const icsE = s => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
async function ics(env, me) {
  const r = await env.DB.prepare('SELECT * FROM events WHERE sub=?').bind(me.sub).all();
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mynd Labs//Mynd Calendar//EN'];
  for (const e of r.results) { L.push('BEGIN:VEVENT', 'UID:' + e.id + '@mynd.web.id', 'DTSTAMP:' + icsT(new Date(e.updated).toISOString()));
    if (e.allday) { L.push('DTSTART;VALUE=DATE:' + e.start.slice(0, 10).replace(/-/g, '')); } else if (e.tz) { L.push('DTSTART' + dtOut(e.start, 0, e.tz)); if (e.end) L.push('DTEND' + dtOut(e.end, 0, e.tz)); } else { L.push('DTSTART:' + icsT(new Date(e.start).toISOString())); if (e.end) L.push('DTEND:' + icsT(new Date(e.end).toISOString())); }
    if (e.rrule) L.push('RRULE:' + e.rrule); normAtt(e.attendees).forEach(a => L.push('ATTENDEE:mailto:' + a)); if (e.remind) L.push('BEGIN:VALARM', 'TRIGGER:-PT' + e.remind + 'M', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsE(e.title), 'END:VALARM'); L.push('SUMMARY:' + icsE(e.title)); if (e.place) L.push('LOCATION:' + icsE(e.place)); if (e.notes) L.push('DESCRIPTION:' + icsE(e.notes)); L.push('END:VEVENT'); }
  L.push('END:VCALENDAR');
  return new Response(L.join('\r\n') + '\r\n', {headers:{'content-type':'text/calendar;charset=utf-8', 'content-disposition':'attachment; filename="mynd-calendar.ics"'}});
}
async function vcf(env, me) {
  const r = await env.DB.prepare('SELECT * FROM contacts WHERE sub=?').bind(me.sub).all();
  const out = r.results.map(c => ['BEGIN:VCARD', 'VERSION:3.0', 'FN:' + icsE(c.name), c.org && 'ORG:' + icsE(c.org), c.email && 'EMAIL:' + icsE(c.email), c.phone && 'TEL:' + icsE(c.phone), c.notes && 'NOTE:' + icsE(c.notes), 'END:VCARD'].filter(Boolean).join('\r\n')).join('\r\n') + '\r\n';
  return new Response(out, {headers:{'content-type':'text/vcard;charset=utf-8', 'content-disposition':'attachment; filename="mynd-contacts.vcf"'}});
}

// ---------- CalDAV / CardDAV ----------
const NS = 'xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:A="urn:ietf:params:xml:ns:carddav" xmlns:CS="http://calendarserver.org/ns/"';
const xe = s => String(s ?? '').replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
const DAVH = {dav:'1, 3, calendar-access, addressbook', allow:'OPTIONS, PROPFIND, REPORT, GET, PUT, DELETE'};
const MS = items => new Response('<?xml version="1.0" encoding="utf-8"?><D:multistatus ' + NS + '>' + items.join('') + '</D:multistatus>', {status:207, headers:{'content-type':'application/xml;charset=utf-8', ...DAVH}});
const COL = {cal:{table:'events', ext:'ics', ct:'text/calendar; charset=utf-8', comp:'VEVENT', name:'Calendar'}, tasks:{table:'tasks', ext:'ics', ct:'text/calendar; charset=utf-8', comp:'VTODO', name:'Tasks'}, card:{table:'contacts', ext:'vcf', ct:'text/vcard; charset=utf-8', name:'Contacts'}};
const unfold = t => String(t || '').replace(/\r?\n[ \t]/g, '').split(/\r?\n/).filter(Boolean);
const unesc = s => String(s || '').replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\');
const esc2 = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const fold = l => { const o = []; while (l.length > 74) { o.push(l.slice(0, 74)); l = ' ' + l.slice(74); } o.push(l); return o.join('\r\n'); };
function prop(lines, name) { for (const l of lines) { const i = l.indexOf(':'); if (i < 0) continue; const head = l.slice(0, i), [n, ...ps] = head.split(';'); if (n.toUpperCase() === name) return {params:ps.join(';'), value:l.slice(i + 1)}; } return null; }
function inner(raw, comp) { const L = unfold(raw); const a = L.findIndex(x => x.toUpperCase() === 'BEGIN:' + comp); if (a < 0) return []; const b = L.findIndex((x, i) => i > a && x.toUpperCase() === 'END:' + comp); return L.slice(a + 1, b < 0 ? undefined : b); }
function topLevel(lines) { let d = 0; return lines.map(l => { const u = l.toUpperCase(); if (u.startsWith('BEGIN:')) { d++; return [l, d - 1]; } if (u.startsWith('END:')) { d--; return [l, d]; } return [l, d]; }); }
const tzOf = p => { const m = p && String(p.params || '').match(/TZID=([^;]+)/i); return m && TZRE.test(m[1]) ? m[1] : ''; };
const dtIn = p => { if (!p) return ''; const v = p.value.trim(); if (/^\d{8}$/.test(v)) return v.slice(0, 4) + '-' + v.slice(4, 6) + '-' + v.slice(6, 8); const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/); return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}` : ''; };
const dtOut = (s, allday, tz) => { s = String(s || ''); if (allday || !s.includes('T')) return ';VALUE=DATE:' + s.slice(0, 10).replace(/-/g, ''); let t = s.replace(/[-:]/g, ''); if (t.length === 13) t += '00'; return (tz && TZRE.test(tz) ? ';TZID=' + tz : '') + ':' + t.slice(0, 15); };
const stamp = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
function keep(raw, comp, drop, firstOnly = []) {
  const seen = {}, out = [];
  for (const [l, d] of topLevel(inner(raw, comp))) { const n = l.split(/[;:]/)[0].toUpperCase(); if (d === 0 && drop.includes(n)) continue; if (d === 0 && firstOnly.includes(n) && !seen[n]) { seen[n] = 1; continue; } out.push(l); }
  return out;
}
function genEvent(e) {
  const k = e.raw ? keep(e.raw, 'VEVENT', ['UID','DTSTAMP','SUMMARY','DTSTART','DTEND','LOCATION','DESCRIPTION','LAST-MODIFIED','RRULE','ATTENDEE']) : [];
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mynd Labs//Mynd Calendar//EN', 'BEGIN:VEVENT', 'UID:' + (e.uid || e.id + '@mynd.web.id'), 'DTSTAMP:' + stamp(e.updated || Date.now()), 'SUMMARY:' + esc2(e.title), 'DTSTART' + dtOut(e.start, e.allday, e.tz)];
  if (e.end) L.push('DTEND' + dtOut(e.end, e.allday, e.tz)); if (e.rrule) L.push('RRULE:' + e.rrule); normAtt(e.attendees).forEach(a => L.push('ATTENDEE:mailto:' + a)); if (e.remind) L.push('BEGIN:VALARM', 'TRIGGER:-PT' + e.remind + 'M', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc2(e.title), 'END:VALARM'); if (e.place) L.push('LOCATION:' + esc2(e.place)); if (e.notes) L.push('DESCRIPTION:' + esc2(e.notes));
  return [...L, ...k, 'END:VEVENT', 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
function genTask(t) {
  const k = t.raw ? keep(t.raw, 'VTODO', ['UID','DTSTAMP','SUMMARY','DUE','STATUS','COMPLETED','DESCRIPTION','LAST-MODIFIED']) : [];
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mynd Labs//Mynd Tasks//EN', 'BEGIN:VTODO', 'UID:' + (t.uid || t.id + '@mynd.web.id'), 'DTSTAMP:' + stamp(t.updated || Date.now()), 'SUMMARY:' + esc2(t.title), 'STATUS:' + (t.done ? 'COMPLETED' : 'NEEDS-ACTION')];
  if (t.due) L.push('DUE' + dtOut(t.due, !String(t.due).includes('T'))); if (t.notes) L.push('DESCRIPTION:' + esc2(t.notes));
  return [...L, ...k, 'END:VTODO', 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
function genCard(c) {
  const k = c.raw ? keep(c.raw, 'VCARD', ['UID','VERSION','FN','N','ORG','NOTE','REV'], ['EMAIL','TEL']) : [];
  const L = ['BEGIN:VCARD', 'VERSION:3.0', 'UID:' + (c.uid || c.id + '@mynd.web.id'), 'FN:' + esc2(c.name), 'N:' + (() => { const w = String(c.name || '').trim().split(/\s+/); const fam = w.length > 1 ? w.pop() : ''; return esc2(fam) + ';' + esc2(w.join(' ')) + ';;;'; })()];
  if (c.org) L.push('ORG:' + esc2(c.org)); if (c.email) L.push('EMAIL;TYPE=INTERNET:' + esc2(c.email)); if (c.phone) L.push('TEL;TYPE=CELL:' + esc2(c.phone)); if (c.notes) L.push('NOTE:' + esc2(c.notes));
  return [...L, ...k, 'END:VCARD'].map(fold).join('\r\n') + '\r\n';
}
const body = (kind, r) => { if (r.raw && !r.uid) { const m = unfold(r.raw).find(l => /^UID[:;]/i.test(l)); if (m) r = {...r, uid:m.slice(m.indexOf(':') + 1)}; } return body2(kind, r); };
const body2 = (kind, r) => kind === 'card' ? genCard(r) : kind === 'tasks' ? genTask(r) : genEvent(r);
function parseObj(kind, text) {
  if (kind === 'card') { const L = inner(text, 'VCARD'); if (!L.length) return null; const g = n => unesc(prop(L, n)?.value || ''); return {uid:g('UID'), cols:{name:g('FN') || g('N').replace(/;+/g, ' ').trim(), email:g('EMAIL'), phone:g('TEL'), org:g('ORG').replace(/;+$/, ''), notes:g('NOTE')}}; }
  const comp = COL[kind].comp, L = inner(text, comp); if (!L.length) return null; const g = n => unesc(prop(L, n)?.value || '');
  if (comp === 'VEVENT') { const s = prop(L, 'DTSTART'); const d = prop(L, 'DTEND'); const al = inner(text, 'VALARM'), tr = al.length ? prop(al, 'TRIGGER') : null, rm = tr ? (parseInt(((tr.value.match(/PT(\d+)M/) || [])[1]) || '0') || 0) : 0; return {uid:g('UID'), cols:{title:g('SUMMARY'), start:dtIn(s), end:dtIn(d), allday:s && /^\d{8}$/.test(s.value.trim()) ? 1 : 0, place:g('LOCATION'), notes:g('DESCRIPTION'), color:'', rrule:g('RRULE'), tz:tzOf(s) || tzOf(d), attendees:L.filter(l => /^ATTENDEE[:;]/i.test(l)).map(l => unesc(l.slice(l.indexOf(':') + 1)).replace(/^mailto:/i, '')).filter(Boolean).join(','), remind:rm}}; }
  return {uid:g('UID'), cols:{title:g('SUMMARY'), due:dtIn(prop(L, 'DUE')), done:/COMPLETED/i.test(g('STATUS')) ? 1 : 0, notes:g('DESCRIPTION')}};
}
const etag = r => '"' + (r.updated || 0).toString(36) + '-' + (r.id || '').slice(0, 6) + '"';
function resp(href, status200, extraProps = '') { return `<D:response><D:href>${xe(href)}</D:href><D:propstat><D:prop>${extraProps}</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>`; }
const PRINC = '<D:current-user-principal><D:href>/dav/me/</D:href></D:current-user-principal><D:principal-URL><D:href>/dav/me/</D:href></D:principal-URL><C:calendar-home-set><D:href>/dav/me/</D:href></C:calendar-home-set><A:addressbook-home-set><D:href>/dav/me/</D:href></A:addressbook-home-set>';
async function ctag(env, kind, me) { const r = await env.DB.prepare(`SELECT COUNT(*) n, COALESCE(MAX(updated),0) m FROM ${COL[kind].table} WHERE sub=?`).bind(me.sub).first(); return r.m.toString(36) + '-' + r.n; }
async function colProps(env, kind, me) {
  const c = COL[kind], t = await ctag(env, kind, me);
  const rt = kind === 'card' ? '<D:collection/><A:addressbook/>' : '<D:collection/><C:calendar/>';
  const comp = kind === 'card' ? '' : `<C:supported-calendar-component-set><C:comp name="${c.comp}"/></C:supported-calendar-component-set>`;
  return `<D:resourcetype>${rt}</D:resourcetype><D:displayname>${c.name}</D:displayname>${comp}<CS:getctag>${t}</CS:getctag><D:getetag>"${t}"</D:getetag><D:sync-token>https://mynd.web.id/sync/${t}</D:sync-token>${PRINC}`;
}
async function davAuth(req, env) {
  const a = req.headers.get('authorization') || '';
  if (/^basic /i.test(a)) { try { const [u, ...p] = atob(a.slice(6)).split(':'); const pw = p.join(':'); const r = await env.DB.prepare('SELECT * FROM apppw WHERE h=?').bind(await sha(pw)).first(); if (r && r.email.toLowerCase() === u.toLowerCase()) { return {sub:r.sub, email:r.email, name:r.email}; } } catch (e) {} }
  return null;
}
async function dav(req, env, url) {
  const M = req.method;
  if (M === 'OPTIONS') return new Response(null, {status:200, headers:DAVH});
  const me = await davAuth(req, env);
  if (!me) return new Response('Sign in with your Mynd ID email and a device password.', {status:401, headers:{'www-authenticate':'Basic realm="Mynd DAV", charset="UTF-8"', ...DAVH}});
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const parts = path.split('/').filter(Boolean); // dav, me, kind, obj
  const depth = req.headers.get('depth') === '0' ? 0 : 1;
  const txt = ['PUT', 'REPORT', 'PROPFIND'].includes(M) ? await req.text() : '';
  if (parts.length === 1 && M === 'PROPFIND') {
    const out = [resp('/dav/', 0, '<D:resourcetype><D:collection/></D:resourcetype><D:displayname>Mynd</D:displayname>' + PRINC)];
    if (depth) out.push(resp('/dav/me/', 0, '<D:resourcetype><D:collection/><D:principal/></D:resourcetype><D:displayname>' + xe(me.email) + '</D:displayname>' + PRINC)); return MS(out);
  }
  if (parts[1] !== 'me') return new Response('Not found', {status:404});
  if (parts.length === 2 && M === 'PROPFIND') {
    const out = [resp('/dav/me/', 0, '<D:resourcetype><D:collection/><D:principal/></D:resourcetype><D:displayname>' + xe(me.email) + '</D:displayname>' + PRINC)];
    if (depth) for (const k of ['cal', 'tasks', 'card']) out.push(resp(`/dav/me/${k}/`, 0, await colProps(env, k, me))); return MS(out);
  }
  const kind = parts[2], c = COL[kind]; if (!c) return new Response('Not found', {status:404});
  const t = c.table, objName = parts[3], id = objName ? objName.replace(/\.(ics|vcf)$/i, '') : null;
  const objProps = async r => `<D:getetag>${etag(r)}</D:getetag><D:getcontenttype>${c.ct}</D:getcontenttype><D:resourcetype/>`;
  const href = r => `/dav/me/${kind}/${encodeURIComponent(r.id)}.${c.ext}`;
  const data = (r, wrap) => kind === 'card' ? `<A:address-data>${xe(body(kind, r))}</A:address-data>` : `<C:calendar-data>${xe(body(kind, r))}</C:calendar-data>`;
  if (!id) {
    if (M === 'PROPFIND') {
      const out = [resp(`/dav/me/${kind}/`, 0, await colProps(env, kind, me))];
      if (depth) { const rs = await env.DB.prepare(`SELECT * FROM ${t} WHERE sub=?`).bind(me.sub).all(); for (const r of rs.results) out.push(resp(href(r), 0, await objProps(r))); }
      return MS(out);
    }
    if (M === 'REPORT') {
      let rows;
      if (/multiget/i.test(txt)) { const ids = [...txt.matchAll(/<(?:\w+:)?href[^>]*>([^<]+)</gi)].map(m => decodeURIComponent(m[1].split('/').pop()).replace(/\.(ics|vcf)$/i, '')); rows = []; for (const i of ids) { const r = await env.DB.prepare(`SELECT * FROM ${t} WHERE sub=? AND id=?`).bind(me.sub, i).first(); if (r) rows.push(r); } }
      else rows = (await env.DB.prepare(`SELECT * FROM ${t} WHERE sub=?`).bind(me.sub).all()).results;
      if (/sync-collection/i.test(txt)) { const tg = await ctag(env, kind, me); return new Response('<?xml version="1.0" encoding="utf-8"?><D:multistatus ' + NS + '>' + rows.map(r => resp(href(r), 0, `<D:getetag>${etag(r)}</D:getetag>`)).join('') + `<D:sync-token>https://mynd.web.id/sync/${tg}</D:sync-token></D:multistatus>`, {status:207, headers:{'content-type':'application/xml;charset=utf-8', ...DAVH}}); }
      return MS(rows.map(r => resp(href(r), 0, `<D:getetag>${etag(r)}</D:getetag>` + data(r))));
    }
    return new Response('Method not allowed', {status:405, headers:DAVH});
  }
  const row = await env.DB.prepare(`SELECT * FROM ${t} WHERE sub=? AND id=?`).bind(me.sub, id).first();
  if (M === 'GET' || M === 'HEAD') { if (!row) return new Response('Not found', {status:404}); return new Response(M === 'HEAD' ? null : body(kind, row), {headers:{'content-type':c.ct, etag:etag(row)}}); }
  if (M === 'PROPFIND') return row ? MS([resp(href(row), 0, await objProps(row))]) : new Response('Not found', {status:404});
  if (M === 'DELETE') { if (!row) return new Response('Not found', {status:404}); const im = req.headers.get('if-match'); if (im && im !== '*' && im !== etag(row)) return new Response('Precondition failed', {status:412}); await env.DB.prepare(`DELETE FROM ${t} WHERE sub=? AND id=?`).bind(me.sub, id).run(); return new Response(null, {status:204}); }
  if (M === 'PUT') {
    if (!/^[\w.@+-]{1,120}$/.test(id)) return new Response('Bad name', {status:400});
    const im = req.headers.get('if-match'), inm = req.headers.get('if-none-match');
    if (inm === '*' && row) return new Response('Precondition failed', {status:412});
    if (im && im !== '*' && (!row || im !== etag(row))) return new Response('Precondition failed', {status:412});
    if (txt.length > 200000) return new Response('Too large', {status:413});
    const p = parseObj(kind, txt); if (!p) return new Response('Invalid ' + (kind === 'card' ? 'vCard' : 'iCalendar'), {status:400});
    const keys = Object.keys(p.cols), vals = keys.map(k => typeof p.cols[k] === 'number' ? p.cols[k] : String(p.cols[k]).slice(0, 2000)), now = Date.now();
    if (row) await env.DB.prepare(`UPDATE ${t} SET ${keys.map(k => k + '=?').join(',')},raw=?,updated=? WHERE sub=? AND id=?`).bind(...vals, txt, now, me.sub, id).run();
    else await env.DB.prepare(`INSERT INTO ${t} (id,sub,${keys.join(',')},raw,updated) VALUES (?,?,${keys.map(() => '?').join(',')},?,?)`).bind(id, me.sub, ...vals, txt, now).run();
    return new Response(null, {status:row ? 204 : 201, headers:{etag:etag({id, updated:now})}});
  }
  return new Response('Method not allowed', {status:405, headers:DAVH});
}

const landing = () => H(`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Mynd Apps</title><style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;background:radial-gradient(900px 500px at 70% -10%,#ffe3f0,transparent),#fafafa;color:#111}
.c{max-width:420px;padding:40px;text-align:center}.m{font-size:44px;font-weight:800;letter-spacing:-2px}.m i{color:#ff3d9a;font-style:normal}h1{font-size:28px;margin:12px 0 6px;letter-spacing:-.5px}p{color:#555;margin:0 0 28px}
a.b{display:inline-block;background:#111;color:#fff;text-decoration:none;padding:13px 26px;border-radius:12px;font-weight:600}a.b:hover{background:#ff3d9a}</style>
<div class=c><div class=m>M<i>.</i></div><h1>Mynd Calendar, Contacts and Tasks</h1><p>One place for your schedule, people and to-dos. Sign in with your Mynd ID.</p><a class=b href="/login">Continue with Mynd ID</a></div>`);
const app = me => H(`<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Mynd Apps</title><style>
:root{--p:#ff3d9a;--bg:#fafafa;--c:#fff;--t:#111;--m:#666;--l:#ececec}
@media(prefers-color-scheme:dark){:root{--bg:#0e0e10;--c:#18181b;--t:#f4f4f5;--m:#a1a1aa;--l:#2a2a2e}}
*{box-sizing:border-box}body{margin:0;font:15px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;background:var(--bg);color:var(--t)}
header{display:flex;align-items:center;gap:18px;padding:14px 24px;background:var(--c);border-bottom:1px solid var(--l);position:sticky;top:0;z-index:5}
.logo{font-weight:800;font-size:22px;letter-spacing:-1px}.logo i{color:var(--p);font-style:normal}
.ev.tk{background:transparent;border:1.5px dashed var(--p);color:var(--t)}
nav{display:flex;gap:4px}nav button{border:0;background:none;color:var(--m);font:inherit;font-weight:600;padding:8px 14px;border-radius:10px;cursor:pointer}nav button.on{background:var(--t);color:var(--bg)}
.sp{flex:1}.who{color:var(--m);font-size:13px}.who a{color:var(--m);margin-left:10px}
main{max-width:1000px;margin:24px auto;padding:0 16px}.card{background:var(--c);border:1px solid var(--l);border-radius:16px;padding:18px}
.bar{display:flex;align-items:center;gap:10px;margin-bottom:14px;flex-wrap:wrap}.bar h2{margin:0;font-size:22px;letter-spacing:-.5px;flex:1}
button.pb{background:var(--p);color:#fff;border:0;padding:9px 16px;border-radius:10px;font:inherit;font-weight:600;cursor:pointer}button.gb{background:none;border:1px solid var(--l);color:var(--t);padding:8px 12px;border-radius:10px;font:inherit;cursor:pointer}
.grid{display:grid;grid-template-columns:repeat(7,1fr);gap:1px;background:var(--l);border:1px solid var(--l);border-radius:12px;overflow:hidden}
.dh{background:var(--c);padding:6px;text-align:center;font-size:12px;color:var(--m);font-weight:600}
.d{background:var(--c);min-height:92px;padding:5px;cursor:pointer;overflow:hidden}.d.o{opacity:.45}.d .n{font-size:12px;color:var(--m)}.d.t .n{background:var(--p);color:#fff;border-radius:99px;display:inline-block;padding:0 7px}
.ev{font-size:12px;background:color-mix(in srgb,var(--p) 16%,transparent);border-left:3px solid var(--p);padding:1px 5px;margin-top:3px;border-radius:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.row{display:flex;align-items:center;gap:12px;padding:12px 4px;border-bottom:1px solid var(--l);cursor:pointer}.row:last-child{border:0}
.av{width:38px;height:38px;border-radius:50%;background:var(--p);color:#fff;display:grid;place-items:center;font-weight:700}.sub{color:var(--m);font-size:13px}
.done{text-decoration:line-through;color:var(--m)}input[type=checkbox]{width:19px;height:19px;accent-color:var(--p)}
dialog{border:0;border-radius:18px;padding:22px;width:min(440px,94vw);background:var(--c);color:var(--t);box-shadow:0 30px 80px #0006}dialog::backdrop{background:#0006}
label{display:block;font-size:12px;color:var(--m);margin:10px 0 0;font-weight:600}label input,label textarea{margin-top:3px;font-weight:400}label input[type=checkbox]{width:auto;margin-right:6px}input,textarea{width:100%;font:inherit;padding:9px 11px;border:1px solid var(--l);border-radius:10px;background:var(--bg);color:var(--t)}
.wk{border:1px solid var(--l);border-radius:12px;overflow:hidden;background:var(--c)}.wh{display:grid;grid-template-columns:52px repeat(7,1fr);border-bottom:1px solid var(--l)}.wh div{padding:8px 4px;text-align:center;font-size:12px;color:var(--m);font-weight:600}.wh div b{display:block;font-size:20px;color:var(--t)}.wh .t b{background:var(--p);color:#fff;border-radius:99px;width:34px;height:34px;line-height:34px;margin:2px auto}.wb{display:grid;grid-template-columns:52px repeat(7,1fr);max-height:640px;overflow:auto}.wg{position:relative}.wg i{display:block;height:48px;font-style:normal;font-size:11px;color:var(--m);text-align:right;padding:0 6px;transform:translateY(-7px)}.wc{position:relative;border-left:1px solid var(--l);background-image:linear-gradient(var(--l) 1px,transparent 1px);background-size:100% 48px;cursor:pointer}.we{position:absolute;left:2px;right:2px;font-size:12px;background:color-mix(in srgb,var(--p) 18%,var(--c));border-left:3px solid var(--p);border-radius:6px;padding:2px 6px;overflow:hidden;cursor:pointer}.we b{display:block}.now{position:absolute;left:0;right:0;height:2px;background:var(--p);z-index:2}.now:before{content:"";position:absolute;left:-4px;top:-3px;width:8px;height:8px;border-radius:50%;background:var(--p)}.ad{padding:2px 4px;min-height:4px}.vsw{display:inline-flex;border:1px solid var(--l);border-radius:10px;overflow:hidden}.vsw button{border:0;background:none;padding:8px 12px;font:inherit;font-weight:600;color:var(--m);cursor:pointer}.vsw button.on{background:var(--t);color:var(--bg)}.we{cursor:grab}.we .rz{position:absolute;left:0;right:0;bottom:0;height:8px;cursor:ns-resize}
.acts{display:flex;gap:8px;margin-top:16px}.acts .sp{flex:1}.empty{color:var(--m);text-align:center;padding:40px}
</style><header><div class=logo>M<i>.</i></div><nav id=nav><button data-t=cal class=on>Calendar</button><button data-t=con>Contacts</button><button data-t=tsk>Tasks</button><button onclick="location.href='/drive'">Drive</button><button onclick="location.href='/booking'">Booking</button><button onclick="location.href='/mail'">Mail</button><button onclick="location.href='/notes'">Notes</button><button onclick="location.href='/sheets'">Sheets</button></nav><div class=sp></div><div class=who>${esc(me.name)}<a href="#" id=cd>Connect devices</a><a href="/logout">Sign out</a></div></header>
<main><div class=card id=v></div></main><dialog id=dlg><form method=dialog id=f></form></dialog>
<script>
window._me='${esc(me.email)}';
const $=s=>document.querySelector(s),api=async(m,p,b)=>{const r=await fetch('/api/'+p,{method:m,headers:{'content-type':'application/json'},body:b?JSON.stringify(b):undefined});return r.json()};
const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let tab='cal',cur=new Date();cur.setDate(1);
const pad=n=>String(n).padStart(2,'0'),ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{document.querySelectorAll('nav button').forEach(x=>x.classList.remove('on'));b.classList.add('on');tab=b.dataset.t;draw()});
function form(title,fields,vals,onSave,onDel){const f=$('#f');f.innerHTML='<h3 style="margin:0 0 6px">'+E(title)+'</h3>'+fields.map(([k,l,t])=>t=='area'?'<label>'+l+'<textarea name='+k+' rows=3>'+E(vals[k])+'</textarea></label>':t=='check'?'<label><input type=checkbox name='+k+(vals[k]?' checked':'')+'> '+l+'</label>':t&&t.slice(0,4)=='sel|'?'<label>'+l+'<select name='+k+'>'+t.slice(4).split('|').map(o=>{const i=o.indexOf('=');const v=o.slice(0,i),nm=o.slice(i+1);return '<option value="'+E(v)+'"'+(String(vals[k]||'')==v?' selected':'')+'>'+nm+'</option>'}).join('')+'</select></label>':'<label>'+l+'<input name='+k+' type='+(t||'text')+' value="'+E(vals[k])+'"></label>').join('')+'<div class=acts>'+(onDel?'<button type=button class=gb id=del>Delete</button>':'')+'<span class=sp></span><button type=button class=gb id=cx>Cancel</button><button class=pb id=sv value=ok>Save</button></div>';
 $('#dlg').showModal();$('#cx').onclick=()=>$('#dlg').close();if(onDel)$('#del').onclick=async()=>{await onDel();$('#dlg').close();draw()};
 f.onsubmit=async e=>{e.preventDefault();const o={};fields.forEach(([k,,t])=>{const el=f.elements[k];o[k]=t=='check'?el.checked:el.value});await onSave(o);$('#dlg').close();draw()}}
let cv='week',wk=new Date();try{const _sv=localStorage.getItem('mynd.calendar.view');if(_sv=='month'||_sv=='week'||_sv=='day')cv=_sv}catch(e){}
const WD = {SU:0,MO:1,TU:2,WE:3,TH:4,FR:5,SA:6};
const TZF = {};
const WDL = ['SU','MO','TU','WE','TH','FR','SA'];
const parseMsList = v => { try { const p = JSON.parse(v || '[]'); return Array.isArray(p) ? p.filter(x => Number.isSafeInteger(x) && x >= 0) : []; } catch (e) { return []; } };
function rruleParse(s) {
  const o = {}; String(s || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim().toUpperCase()] = p.slice(i + 1).trim().toUpperCase(); });
  if (!/^(DAILY|WEEKLY|MONTHLY|YEARLY)$/.test(o.FREQ || '')) return null;
  o.INTERVAL = Math.max(1, Math.min(99, parseInt(o.INTERVAL) || 1));
  if (o.COUNT) o.COUNT = Math.min(parseInt(o.COUNT) || 0, 2000);
  if (o.BYSETPOS) { const p = parseInt(String(o.BYSETPOS)); o.BYSETPOS = (p >= 1 && p <= 5) || p === -1 ? p : null; }
  if (o.BYMONTHDAY) { const p = parseInt(String(o.BYMONTHDAY)); o.BYMONTHDAY = p >= 1 && p <= 31 ? p : null; }
  if (o.UNTIL) { let u = o.UNTIL; const m = u.match(/^(\d{4})(\d{2})(\d{2})(T(\d{2})(\d{2})(\d{2})Z?)?$/); if (m) u = m[1] + '-' + m[2] + '-' + m[3] + (m[4] ? 'T' + m[5] + ':' + m[6] + ':' + m[7] + 'Z' : 'T23:59:59Z'); const ms = Date.parse(u); o.UNTILMS = isNaN(ms) ? null : ms; }
  return o;
}
function nthWday(y, m, wd, k) { const first = Date.UTC(y, m, 1), off = (wd - new Date(first).getUTCDay() + 7) % 7; if (k === -1) { const last = Date.UTC(y, m + 1, 0), lo = (new Date(last).getUTCDay() - wd + 7) % 7; return last - lo * 864e5; } const t = first + (off + (k - 1) * 7) * 864e5; return new Date(t).getUTCMonth() === m ? t : null; }
function* rruleGen(s0, r) {
  const st = new Date(s0), y0 = st.getUTCFullYear(), mo0 = st.getUTCMonth(), d0 = st.getUTCDate(), tod = s0 - Date.UTC(y0, mo0, d0);
  if (r.FREQ === 'DAILY') { for (let i = 0; ; i += r.INTERVAL) yield Date.UTC(y0, mo0, d0 + i) + tod; }
  else if (r.FREQ === 'WEEKLY') {
    let days = String(r.BYDAY || '').split(',').map(x => WD[x.trim()]).filter(x => x != null);
    if (!days.length) days = [st.getUTCDay()];
    days.sort((a, b) => a - b);
    const sun0 = Date.UTC(y0, mo0, d0 - st.getUTCDay());
    for (let w = 0; ; w += r.INTERVAL) for (const dw of days) { const t = sun0 + (w * 7 + dw) * 864e5 + tod; if (t >= s0) yield t; }
  } else if (r.FREQ === 'MONTHLY') {
    if (r.BYSETPOS != null && r.BYDAY) { const wd0 = WD[String(r.BYDAY).split(',')[0].trim()]; for (let i = 0; ; i += r.INTERVAL) { const m = mo0 + i, y = y0 + Math.floor(m / 12), mm = ((m % 12) + 12) % 12, t = nthWday(y, mm, wd0 == null ? st.getUTCDay() : wd0, r.BYSETPOS); if (t != null && t + tod >= s0) yield t + tod; } }
    else { const dd = r.BYMONTHDAY || d0; for (let i = 0; ; i += r.INTERVAL) { const m = mo0 + i, t = Date.UTC(y0 + Math.floor(m / 12), ((m % 12) + 12) % 12, dd) + tod; if (new Date(t - tod).getUTCDate() === dd && t >= s0) yield t; } } }
  else { for (let i = 0; ; i += r.INTERVAL) { const t = Date.UTC(y0 + i, mo0, d0) + tod; if (new Date(t - tod).getUTCDate() === d0) yield t; } }
}
function tzOff(ms, tz) { try { const f = TZF[tz] || (TZF[tz] = new Intl.DateTimeFormat('en-US', {timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'})); const p = f.formatToParts(new Date(ms)); const g = {}; for (const x of p) g[x.type] = x.value; return Date.parse(g.year + '-' + g.month + '-' + g.day + 'T' + (g.hour === '24' ? '00' : g.hour) + ':' + g.minute + ':' + g.second + 'Z') - ms; } catch (err) { return 0; } }
function z2u(naive, tz) { if (!tz) return Date.parse(naive); const g = Date.parse(String(naive) + (String(naive).length === 10 ? 'T00:00' : '') + 'Z'); if (isNaN(g)) return NaN; return g - tzOff(g - tzOff(g, tz), tz); }
function u2z(ms, tz) { if (!tz) return new Date(ms).toISOString().slice(0, 16); return new Date(ms + tzOff(ms, tz)).toISOString().slice(0, 16); }
function expandEv(e, fromMs, toMs, cap = 400, ovr) {
  const s0 = z2u(e.start, e.tz), dur = (e.end ? z2u(e.end, e.tz) : s0) - s0;
  if (isNaN(s0)) return [];
  const ex = parseMsList(e.exdates), om = {};
  for (const o of (ovr || [])) om[o.occ_ms] = o;
  const gen = new Set();
  const fin = t => { gen.add(t); if (ex.includes(t)) return null; const o = om[t]; return o ? {start: o.ostart, end: o.oend, occ: t} : {start: t, end: t + dur, occ: t}; };
  const r = rruleParse(e.rrule);
  if (!r) { if (!(s0 < toMs && s0 + dur > fromMs)) return []; const f = fin(s0); return f ? [f] : []; }
  const out = []; let n = 0;
  for (const t of rruleGen(s0, r)) {
    if (t >= toMs) break;
    n++;
    if (r.COUNT && n > r.COUNT) break;
    if (r.UNTILMS != null && t > r.UNTILMS) break;
    const f = fin(t);
    if (f && f.end > fromMs) { out.push(f); if (out.length >= cap) break; }
  }
  for (const o of (ovr || [])) if (!gen.has(o.occ_ms) && !ex.includes(o.occ_ms) && o.ostart < toMs && o.oend > fromMs && out.length < cap) out.push({start: o.ostart, end: o.oend, occ: o.occ_ms});
  return out.sort((a, b) => a.start - b.start);
}
function mfRrule(o, startMs, tz) {
  if (!o.repeat || o.repeat === 'none') return '';
  const wall = new Date(startMs + tzOff(startMs, tz));
  let s;
  if (o.repeat === 'daily') s = 'FREQ=DAILY';
  else if (o.repeat === 'weekly') s = 'FREQ=WEEKLY;BYDAY=' + WDL[wall.getUTCDay()];
  else if (o.repeat === 'weekdays') s = 'FREQ=WEEKLY;BYDAY=' + [...o.repeatDays].sort((a, b) => a - b).map(d => WDL[d]).join(',');
  else if (o.repeat === 'yearly') s = 'FREQ=YEARLY';
  else if (o.repeatWeekday != null && o.repeatWeek != null) s = 'FREQ=MONTHLY;BYDAY=' + WDL[o.repeatWeekday] + ';BYSETPOS=' + o.repeatWeek;
  else if (o.repeatAnchorDay) s = 'FREQ=MONTHLY;BYMONTHDAY=' + o.repeatAnchorDay;
  else s = 'FREQ=MONTHLY';
  if (o.repeat !== 'weekdays' && o.repeatInterval > 1) s += ';INTERVAL=' + o.repeatInterval;
  return s;
}
const RM_OPTS=[['','No reminder'],['0','At time of event'],['5','5 minutes before'],['10','10 minutes before'],['15','15 minutes before'],['30','30 minutes before'],['60','1 hour before'],['120','2 hours before'],['1440','1 day before'],['2880','2 days before'],['10080','1 week before']];
const CLRS=['#2563eb','#7c3aed','#db2777','#dc2626','#ea580c','#d97706','#16a34a','#0d9488'];
const WD_SHORT=['Su','Mo','Tu','We','Th','Fr','Sa'],WD_LONG=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const WK_OPTS=[['1','First'],['2','Second'],['3','Third'],['4','Fourth'],['5','Fifth'],['-1','Last']];
const REP_OPTS=[['none','Does not repeat'],['daily','Daily'],['weekly','Weekly'],['monthly','Monthly'],['yearly','Yearly'],['weekdays','Weekdays']];
const REP_UNIT={daily:'day(s)',weekly:'week(s)',monthly:'month(s)',yearly:'year(s)',weekdays:'day(s)'};
const VSW='<span class=vsw><button id=vd>Day</button><button id=vw>Week</button><button id=vm>Month</button></span>';
function setCv(t){if(cv=='month'){wk=new Date(cur)}else{cur=new Date(wk);cur.setDate(1)}cv=t;try{localStorage.setItem('mynd.calendar.view',t)}catch(e){}draw()}
function bindVsw(v){v.querySelector('#vd').classList.toggle('on',cv=='day');v.querySelector('#vw').classList.toggle('on',cv=='week');v.querySelector('#vm').classList.toggle('on',cv=='month');v.querySelector('#vd').onclick=()=>setCv('day');v.querySelector('#vw').onclick=()=>setCv('week');v.querySelector('#vm').onclick=()=>setCv('month')}
const cIso=ms=>new Date(ms).toISOString();
const wallMs=(ms,tz)=>Date.parse(u2z(ms,tz)+'Z');
async function loadCal(fromMs,toMs){const g=await api('GET','calendar/events?start='+encodeURIComponent(cIso(fromMs))+'&end='+encodeURIComponent(cIso(toMs)));const out=[];(g.events||[]).forEach(ev=>{const tz=ev.timeZone||'';const rr=mfRrule({repeat:ev.repeat,repeatDays:ev.repeatDays||[],repeatInterval:ev.repeatInterval||1,repeatWeekday:ev.repeatWeekday,repeatWeek:ev.repeatWeek,repeatAnchorDay:ev.repeatAnchorDay},Date.parse(ev.startsAt),tz)+(ev.repeatUntil?';UNTIL='+cIso(Date.parse(ev.repeatUntil)).replace(/[-:]/g,'').replace(/\.\d{3}/,''):'');const row={start:u2z(Date.parse(ev.startsAt),tz),end:u2z(Date.parse(ev.endsAt),tz),tz,rrule:rr,exdates:JSON.stringify(ev.excludedOccurrences||[])};const ov=((g.overrides||{})[ev.id]||[]).map(o=>({occ_ms:o.occurrenceMs,ostart:Date.parse(o.startsAt),oend:Date.parse(o.endsAt)}));expandEv(row,fromMs,toMs,500,ov).forEach(o=>out.push({sid:ev.id,occ:o.occ,s:o.start,e:o.end,ev}))});out.sort((a,b)=>a.s-b.s);return out}
const col=ev=>ev.color&&/^#[0-9a-f]{6}$/i.test(ev.color)?ev.color:'var(--p)';
function calErr(r){if(r&&r.error)alert(r.error);return r&&r.error}
function calBody(ev,f){const tz=f.tz||'';const b={title:f.title.trim(),startsAt:cIso(z2u(f.start,tz)),endsAt:cIso(z2u(f.end,tz)),timeZone:tz,location:f.place||'',description:f.notes||'',color:f.color||'',repeat:f.repeat,repeatDays:f.repeat==='weekdays'?f.repeatDays.slice().sort((a,b)=>a-b):[],repeatInterval:f.repeat==='weekdays'?1:(parseInt(f.repeatInterval)||1),repeatWeekday:f.repeat==='monthly'&&f.monthlyMode==='weekday'?f.repeatWeekday:null,repeatWeek:f.repeat==='monthly'&&f.monthlyMode==='weekday'?f.repeatWeek:null,repeatAnchorDay:f.repeat==='monthly'&&f.monthlyMode!=='weekday'?parseInt(f.start.slice(8,10)):null,reminderMinutes:f.remind===''?null:parseInt(f.remind),attendees:String(f.attendees||'').split(',').map(x=>x.trim()).filter(Boolean)};return b}
function resched(ev,ovr,newStartMs,newEndMs,effFrom,tz){const shift=wallMs(newStartMs,tz)-wallMs(Date.parse(ev.startsAt),tz);const threshold=effFrom-shift;const row={start:u2z(Date.parse(ev.startsAt),tz),end:u2z(Date.parse(ev.endsAt),tz),tz,rrule:mfRrule({repeat:ev.repeat,repeatDays:ev.repeatDays||[],repeatInterval:ev.repeatInterval||1,repeatWeekday:ev.repeatWeekday,repeatWeek:ev.repeatWeek,repeatAnchorDay:ev.repeatAnchorDay},Date.parse(ev.startsAt),tz)+(ev.repeatUntil?';UNTIL='+cIso(Date.parse(ev.repeatUntil)).replace(/[-:]/g,'').replace(/\.\d{3}/,''):''),exdates:JSON.stringify(ev.excludedOccurrences||[])};const ovl=(ovr||[]).map(o=>({occ_ms:o.occurrenceMs,ostart:Date.parse(o.startsAt),oend:Date.parse(o.endsAt)}));let from=threshold;for(let i=0;i<40;i++){const occ=expandEv(row,from,from+370*864e5,500,ovl);let found=null;for(const o of occ){const ss=o.occ+shift;if(ss>=effFrom){found=ss;break}}if(found!=null)return{s:found,e:found+(newEndMs-newStartMs)};if(!occ.length)return null;from=occ[occ.length-1].start+1}return null}
function calForm(oc,day,hr){const ev=oc?oc.ev:null;const tz0=ev?(ev.timeZone||''):(Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC');const bt=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
 const st0=ev?u2z(Date.parse(ev.startsAt),tz0):(day||ymd(new Date()))+'T'+pad(hr==null?9:hr)+':00';
 const en0=ev?u2z(Date.parse(ev.endsAt),tz0):(day||ymd(new Date()))+'T'+pad(hr==null?10:Math.min(23,hr+1))+':00';
 const rep0=ev?ev.repeat:'none',mm0=ev&&ev.repeat==='monthly'?(ev.repeatWeekday!=null?'weekday':'day'):'day';
 const F={title:ev?ev.title:'',start:st0,end:en0,allday:false,place:ev?ev.location:'',notes:ev?ev.description:'',color:ev?ev.color:'',repeat:rep0,repeatInterval:ev?ev.repeatInterval||1:1,repeatDays:ev&&ev.repeat==='weekdays'?(ev.repeatDays||[]):[1,2,3,4,5],repeatWeekday:ev&&ev.repeatWeekday!=null?ev.repeatWeekday:1,repeatWeek:ev&&ev.repeatWeek!=null?ev.repeatWeek:1,monthlyMode:mm0,remind:ev&&ev.reminderMinutes!=null?String(ev.reminderMinutes):'',attendees:ev?JSON.parse(ev.attendees||'[]').join(', '):'',tz:tz0||bt};
 const TZS=(Intl.supportedValuesOf?Intl.supportedValuesOf('timeZone'):['UTC',bt]);
 const f=$('#f');
 f.innerHTML='<h3 style="margin:0 0 6px">'+E(ev?'Edit event':'New event')+'</h3>'
 +'<label>Title<input name=title value="'+E(F.title)+'"></label>'
 +'<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><label>Starts<input name=start type=datetime-local value="'+E(F.start)+'"></label><label>Ends<input name=end type=datetime-local value="'+E(F.end)+'"></label></div>'
 +'<label>Repeat<select name=repeat>'+REP_OPTS.map(([v,l])=>'<option value="'+v+'"'+(F.repeat===v?' selected':'')+'>'+l+'</option>').join('')+'</select></label>'
 +'<div id=ri style="margin-top:4px"><label style="display:flex;align-items:center;gap:8px;margin-top:0"><span style="white-space:nowrap">Repeat every</span><input name=repeatInterval type=number min=1 max=999 value="'+F.repeatInterval+'" style="width:70px"><span id=riu>'+E(REP_UNIT[F.repeat]||'')+'</span></label></div>'
 +'<div id=mm style="margin-top:6px"><button type=button class=gb id=mmd style="margin-right:6px">On month day</button><button type=button class=gb id=mmw>On weekday</button></div>'
 +'<div id=mw style="margin-top:6px;display:flex;gap:10px;align-items:center"><label style="margin:0">Week <select name=repeatWeek>'+WK_OPTS.map(([v,l])=>'<option value="'+v+'"'+(String(F.repeatWeek)===v?' selected':'')+'>'+l+'</option>').join('')+'</select></label><label style="margin:0">Weekday <select name=repeatWeekday>'+WD_LONG.map((l,i)=>'<option value="'+i+'"'+(F.repeatWeekday===i?' selected':'')+'>'+l+'</option>').join('')+'</select></label></div>'
 +'<div id=wd style="margin-top:6px">'+WD_SHORT.map((l,i)=>'<button type=button class="gb wdc" data-d="'+i+'" style="margin:0 4px 4px 0">'+l+'</button>').join('')+'</div>'
 +'<label>Reminder<select name=remind>'+RM_OPTS.map(([v,l])=>'<option value="'+v+'"'+(F.remind===v?' selected':'')+'>'+l+'</option>').join('')+'</select></label>'
 +'<label>Color</label><div id=cl style="display:flex;gap:8px;margin:2px 0 4px">'+CLRS.map(c=>'<button type=button class=clb data-c="'+c+'" style="width:26px;height:26px;border-radius:50%;border:2px solid '+(F.color===c?'var(--t)':'transparent')+';background:'+c+';cursor:pointer"></button>').join('')+'</div>'
 +'<label>Place<input name=place value="'+E(F.place)+'"></label>'
 +'<label>Notes<textarea name=notes rows=2>'+E(F.notes)+'</textarea></label>'
 +'<label>Guests (emails, comma separated)<input name=attendees value="'+E(F.attendees)+'"></label>'
 +'<label>Time zone<select name=tz>'+TZS.map(z=>'<option'+(z===F.tz?' selected':'')+'>'+z+'</option>').join('')+'</select></label>'
 +'<div class=acts>'+(ev?'<button type=button class=gb id=del style="color:#dc2626">Delete</button>':'')+'<span class=sp></span><button type=button class=gb id=cx>Cancel</button><button class=pb id=sv value=ok>Save</button></div>';
 const sync=()=>{const r=f.elements.repeat.value;f.querySelector('#ri').style.display=r==='none'?'none':'block';f.querySelector('#riu').textContent=REP_UNIT[r]||'';f.querySelector('#mm').style.display=r==='monthly'?'block':'none';const mm=r==='monthly'&&F.monthlyMode==='weekday';f.querySelector('#mw').style.display=mm?'flex':'none';f.querySelector('#wd').style.display=r==='weekdays'?'block':'none';f.querySelector('#mmd').style.fontWeight=!mm&&r==='monthly'?'700':'400';f.querySelector('#mmw').style.fontWeight=mm?'700':'400';f.querySelectorAll('.wdc').forEach(b=>{const d=+b.dataset.d;b.style.background=F.repeatDays.includes(d)?'var(--t)':'';b.style.color=F.repeatDays.includes(d)?'var(--bg)':''})};
 f.elements.repeat.onchange=sync;
 f.querySelector('#mmd').onclick=()=>{F.monthlyMode='day';sync()};
 f.querySelector('#mmw').onclick=()=>{F.monthlyMode='weekday';if(F.repeatWeekday==null)F.repeatWeekday=1;if(F.repeatWeek==null)F.repeatWeek=1;sync()};
 f.querySelectorAll('.wdc').forEach(b=>b.onclick=()=>{const d=+b.dataset.d;F.repeatDays=F.repeatDays.includes(d)?F.repeatDays.filter(x=>x!==d):[...F.repeatDays,d].sort((a,b)=>a-b);sync()});
 f.querySelectorAll('.clb').forEach(b=>b.onclick=()=>{F.color=b.dataset.c;f.querySelectorAll('.clb').forEach(x=>x.style.borderColor=x.dataset.c===F.color?'var(--t)':'transparent')});
 $('#dlg').showModal();sync();
 $('#cx').onclick=()=>$('#dlg').close();
 if(ev)$('#del').onclick=async()=>{if(!confirm(ev.repeat!=='none'?'Delete this and future events?':'Delete this event?'))return;const r=await api('DELETE','calendar/events/'+ev.id,ev.repeat!=='none'?{effectiveFrom:cIso(Date.now())}:{}).catch(e=>({error:'Network error'}));$('#dlg').close();if(!calErr(r))draw()};
 $('#sv').onclick=async e=>{e.preventDefault();const el=f.elements;const g=k=>el[k]?el[k].value:'';const nf={title:g('title'),start:g('start'),end:g('end'),place:g('place'),notes:g('notes'),repeat:g('repeat'),repeatInterval:g('repeatInterval'),remind:g('remind'),attendees:g('attendees'),tz:g('tz'),color:F.color,repeatDays:F.repeatDays,repeatWeekday:parseInt(el.repeatWeekday?el.repeatWeekday.value:'1'),repeatWeek:parseInt(el.repeatWeek?el.repeatWeek.value:'1'),monthlyMode:F.monthlyMode};
  if(!nf.title.trim()||!nf.start||!nf.end){alert('Enter a title and valid event times');return}
  const b=calBody(ev,nf);const nStart=Date.parse(b.startsAt),nEnd=Date.parse(b.endsAt);
  if(!(nEnd>nStart)){alert('Enter a title and valid event times');return}
  let r;
  if(!ev){r=await api('POST','calendar/events',b).catch(e=>({error:'Network error'}))}
  else if(ev.repeat==='none'){r=await api('PATCH','calendar/events/'+ev.id,b).catch(e=>({error:'Network error'}))}
  else{const eff=Date.now();const rs=resched(ev,(window._ovr||{})[ev.id]||[],nStart,nEnd,eff,nf.tz);if(!rs){alert('No future occurrences remain');return}
   r=await api('PATCH','calendar/events/'+ev.id,{...b,startsAt:cIso(rs.s),endsAt:cIso(rs.e),effectiveFrom:cIso(eff)}).catch(e=>({error:'Network error'}))}
  if(!calErr(r)){$('#dlg').close();draw()}}}
async function drawGrid(){const v=$('#v');const one=cv=='day';const ws=new Date(wk);ws.setHours(0,0,0,0);if(!one)ws.setDate(ws.getDate()-ws.getDay());const we=new Date(ws);we.setDate(we.getDate()+(one?1:7));
 const oc=await loadCal(ws.getTime(),we.getTime());window._occ=oc;const gr=await api('GET','calendar/events?start='+encodeURIComponent(cIso(ws.getTime()))+'&end='+encodeURIComponent(cIso(we.getTime())));window._ovr=gr.overrides||{};window._ev=(gr.events||[]);
 const H0=0,H1=24,PX=48,days=[];for(let i=0;i<(one?1:7);i++){const d=new Date(ws);d.setDate(ws.getDate()+i);days.push(d)}
 const last=days[days.length-1];const title=one?ws.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'}):ws.toLocaleDateString(undefined,{month:'long',day:'numeric'})+' to '+last.toLocaleDateString(undefined,{month:'long',day:'numeric',year:'numeric'});
 let h='<div class=bar><h2>'+title+'</h2><button class=gb id=pv>&lsaquo;</button><button class=gb id=td>Today</button><button class=gb id=nx>&rsaquo;</button>'+VSW+'<button class="pb" id=ad>New event</button></div><div class=wk><div class=wh style="grid-template-columns:52px repeat('+days.length+',1fr)"><div></div>'+days.map(d=>'<div class="'+(ymd(d)==ymd(new Date())?'t':'')+'">'+d.toLocaleDateString(undefined,{weekday:'short'})+'<b>'+d.getDate()+'</b>'+'</div>').join('')+'</div><div class=wb id=wb style="grid-template-columns:52px repeat('+days.length+',1fr)"><div class=wg>';
 for(let x=H0;x<H1;x++)h+='<i>'+(x%12||12)+(x<12?' AM':' PM')+'</i>';h+='</div>';
 days.forEach(d=>{h+='<div class=wc data-d="'+ymd(d)+'" style="height:'+(H1-H0)*PX+'px">';oc.forEach(o=>{const s=new Date(o.s),en=new Date(o.e);if(ymd(s)!=ymd(d))return;const t0=(s.getHours()+s.getMinutes()/60-H0)*PX,t1=Math.max(t0+22,((en.getHours()+en.getMinutes()/60)-H0)*PX);if(t0>(H1-H0)*PX)return;const c=col(o.ev);h+='<div class=we data-sid="'+o.sid+'" data-occ="'+o.occ+'" style="top:'+Math.max(0,t0)+'px;height:'+(Math.min(t1,(H1-H0)*PX)-Math.max(0,t0)-2)+'px;background:color-mix(in srgb,'+c+' 18%,var(--c));border-left-color:'+c+'"><b>'+E(o.ev.title)+'</b>'+s.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+'<span class=rz></span></div>'});
  if(ymd(d)==ymd(new Date())){const n=new Date(),y=(n.getHours()+n.getMinutes()/60-H0)*PX;if(y>0&&y<(H1-H0)*PX)h+='<div class=now style="top:'+y+'px"></div>'}h+='</div>'});
 v.innerHTML=h+'</div></div>';
 const wb=$('#wb');wb.scrollTop=Math.max(0,(new Date().getHours()-1)*PX);
 const step=one?1:7;
 $('#pv').onclick=()=>{wk.setDate(wk.getDate()-step);draw()};$('#nx').onclick=()=>{wk.setDate(wk.getDate()+step);draw()};$('#td').onclick=()=>{wk=new Date();draw()};bindVsw(v);
 $('#ad').onclick=()=>calForm(null);
 const isoL=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes());
 v.querySelectorAll('.we').forEach(el=>{el.onpointerdown=x=>{x.preventDefault();x.stopPropagation();const o=window._occ.find(z=>z.sid==el.dataset.sid&&z.occ==+el.dataset.occ);if(!o)return;const rzr=x.target.classList&&x.target.classList.contains('rz');const s=new Date(o.s),en0=new Date(o.e),dur=en0-s,y0=x.clientY,top0=parseFloat(el.style.top),h0=parseFloat(el.style.height);let moved=false;try{el.setPointerCapture(x.pointerId)}catch(e){}
  el.onpointermove=mv=>{const dy=mv.clientY-y0;if(Math.abs(dy)>3)moved=true;if(!moved)return;if(rzr)el.style.height=Math.max(14,h0+dy)+'px';else el.style.top=Math.max(0,Math.min((H1-H0)*PX-14,top0+dy))+'px'};
  el.onpointerup=async()=>{el.onpointermove=el.onpointerup=null;if(!moved){calForm(o);return}const snap=p=>Math.round(p/(PX/4))*(PX/4);let ns,nen;
   if(rzr){ns=s;nen=new Date(s.getTime()+Math.max(15,(snap(parseFloat(el.style.height))+2)/PX*60)*60e3)}else{ns=new Date(s);ns.setHours(0,0,0,0);ns=new Date(ns.getTime()+(snap(parseFloat(el.style.top))/PX+H0)*3600e3);nen=new Date(ns.getTime()+dur)}
   const ev=o.ev,tz=ev.timeZone||'';const base={title:ev.title,timeZone:tz,location:ev.location||'',description:ev.description||'',color:ev.color||'',repeat:ev.repeat,repeatDays:ev.repeatDays||[],repeatInterval:ev.repeatInterval||1,repeatWeekday:ev.repeatWeekday,repeatWeek:ev.repeatWeek,repeatAnchorDay:ev.repeatAnchorDay,reminderMinutes:ev.reminderMinutes==null?null:ev.reminderMinutes,attendees:JSON.parse(ev.attendees||'[]')};let r;
   if(ev.repeat==='none'){r=await api('PATCH','calendar/events/'+ev.id,{...base,startsAt:ns.toISOString(),endsAt:nen.toISOString()})}
   else if(ns.getTime()<Date.now()){r=await api('PATCH','calendar/events/'+ev.id+'@'+o.occ,{title:ev.title,startsAt:ns.toISOString(),endsAt:nen.toISOString(),moveOccurrenceToPast:true})}
   else{const eff=Date.now();const rs=resched(ev,(window._ovr||{})[ev.id]||[],ns.getTime(),nen.getTime(),eff,tz);if(!rs){alert('No future occurrences remain');draw();return}
    r=await api('PATCH','calendar/events/'+ev.id,{...base,startsAt:cIso(rs.s),endsAt:cIso(rs.e),effectiveFrom:cIso(eff)})}
   if(!calErr(r))draw()}}});
 v.querySelectorAll('.wc').forEach(c=>c.onclick=x=>{const r=c.getBoundingClientRect();calForm(null,c.dataset.d,H0+Math.floor((x.clientY-r.top)/PX))})}
async function drawMonth(){const v=$('#v');const y=cur.getFullYear(),m=cur.getMonth(),first=new Date(y,m,1),start=new Date(y,m,1-first.getDay()),end=new Date(start);end.setDate(end.getDate()+42);
 const oc=await loadCal(start.getTime(),end.getTime());window._occ=oc;const gr=await api('GET','calendar/events?start='+encodeURIComponent(cIso(start.getTime()))+'&end='+encodeURIComponent(cIso(end.getTime())));window._ovr=gr.overrides||{};window._ev=(gr.events||[]);
 const by={},tb={};oc.forEach(o=>{const k=ymd(new Date(o.s));(by[k]=by[k]||[]).push(o)});const tks=await api('GET','tasks');window._tk=tks;tks.forEach(t=>{if(t.due&&!t.done){const k=String(t.due).slice(0,10);(tb[k]=tb[k]||[]).push(t)}});
 let h='<div class=bar><h2>'+cur.toLocaleString(undefined,{month:'long',year:'numeric'})+'</h2><button class=gb id=pv>&#8249;</button><button class=gb id=td>Today</button><button class=gb id=nx>&#8250;</button>'+VSW+'<button class=pb id=ad>New event</button></div><div class=grid>'+['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d=>'<div class=dh>'+d+'</div>').join('');
 for(let i=0;i<42;i++){const d=new Date(start);d.setDate(start.getDate()+i);const k=ymd(d);h+='<div class="d'+(d.getMonth()!=m?' o':'')+(k==ymd(new Date())?' t':'')+'" data-d="'+k+'"><span class=n>'+d.getDate()+'</span>'+(by[k]||[]).map(o=>'<div class=ev data-sid="'+o.sid+'" data-occ="'+o.occ+'">'+E(o.ev.title)+'</div>').join('')+(tb[k]||[]).map(t=>'<div class="ev tk" data-tid="'+t.id+'">&#9744; '+E(t.title)+'</div>').join('')+'</div>'}
 v.innerHTML=h+'</div><p class=sub style="margin:12px 0 0"><a href="/api/export.ics">Download .ics</a> &middot; <a href=# id=fl>Calendar feed link</a></p>';
 bindVsw(v);$('#pv').onclick=()=>{cur.setMonth(cur.getMonth()-1);draw()};$('#nx').onclick=()=>{cur.setMonth(cur.getMonth()+1);draw()};$('#td').onclick=()=>{cur=new Date();cur.setDate(1);draw()};
 $('#ad').onclick=()=>calForm(null);
 $('#fl').onclick=async e=>{e.preventDefault();calFeedDlg()};
 v.querySelectorAll('.d').forEach(el=>el.onclick=x=>{if(x.target.dataset.tid){const t=window._tk.find(z=>z.id==x.target.dataset.tid);form('Edit task',[['title','Task'],['due','Due','date'],['notes','Notes','area']],t,o=>api('PUT','tasks/'+t.id,{...t,...o}),()=>api('DELETE','tasks/'+t.id))}else if(x.target.classList.contains('ev')){const o=window._occ.find(z=>z.sid==x.target.dataset.sid&&z.occ==+x.target.dataset.occ);if(o)calForm(o)}else calForm(null,el.dataset.d)})}
async function calFeedDlg(){const f=$('#f');const k=await api('GET','calendar/feed-key');
 f.innerHTML='<h3 style="margin:0 0 6px">Calendar feed link</h3><p class=sub style="margin:0 0 8px">Subscribe from Google Calendar, Outlook or Apple Calendar. The link is read-only; revoke it here to cut off access.</p>'+(k.active?'<p class=sub>Link active since '+new Date(k.created).toLocaleDateString()+'.</p>':'<p class=sub>No active link.</p>')+'<div id=flk></div><div class=acts>'+(k.active?'<button type=button class=gb id=rv style="color:#dc2626">Revoke</button>':'')+'<span class=sp></span><button type=button class=gb id=cx>Close</button><button type=button class=pb id=mk>'+(k.active?'Regenerate':'Create link')+'</button></div>';
 $('#dlg').showModal();$('#cx').onclick=()=>$('#dlg').close();
 if(k.active)$('#rv').onclick=async()=>{await api('DELETE','calendar/feed-key');$('#dlg').close()};
 $('#mk').onclick=async()=>{const r=await api('POST','calendar/feed-key',{});$('#flk').innerHTML='<p class=sub>Feed URL (shown once):</p><input readonly style="user-select:all" value="'+E(r.url)+'">'};
}

async function draw(){const v=$('#v');
 if(tab=='cal'&&cv!='month')return drawGrid();
 if(tab=='cal')return drawMonth();
 if(tab=='con'){const c=await api('GET','contacts');v.innerHTML='<div class=bar><h2>Contacts</h2><button class=pb id=ad>New contact</button></div>'+(c.length?c.map(x=>'<div class=row data-id="'+x.id+'"><div class=av>'+E((x.name||'?')[0].toUpperCase())+'</div><div><b>'+E(x.name)+'</b><div class=sub>'+E([x.org,x.email,x.phone].filter(Boolean).join(' · '))+'</div></div></div>').join(''):'<div class=empty>No contacts yet.</div>')+'<p class=sub><a href="/api/contacts.vcf">Download .vcf</a></p>';
  const edit=x=>form(x?'Edit contact':'New contact',[['name','Name'],['email','Email','email'],['phone','Phone','tel'],['org','Organisation'],['notes','Notes','area']],x||{},o=>x?api('PUT','contacts/'+x.id,o):api('POST','contacts',o),x?()=>api('DELETE','contacts/'+x.id):null);
  $('#ad').onclick=()=>edit();v.querySelectorAll('.row').forEach(r=>r.onclick=()=>edit(c.find(x=>x.id==r.dataset.id)))}
 if(tab=='tsk'){const t=await api('GET','tasks');v.innerHTML='<div class=bar><h2>Tasks</h2><button class=pb id=ad>New task</button></div>'+(t.length?t.map(x=>'<div class=row data-id="'+x.id+'"><input type=checkbox '+(x.done?'checked':'')+' data-c="'+x.id+'"><div><div class="'+(x.done?'done':'')+'">'+E(x.title)+'</div>'+(x.due?'<div class=sub>Due '+E(x.due)+'</div>':'')+'</div></div>').join(''):'<div class=empty>Nothing to do. Nice.</div>');
  const edit=x=>form(x?'Edit task':'New task',[['title','Task'],['due','Due','date'],['notes','Notes','area']],x||{},o=>x?api('PUT','tasks/'+x.id,{...x,...o}):api('POST','tasks',o),x?()=>api('DELETE','tasks/'+x.id):null);
  $('#ad').onclick=()=>edit();v.querySelectorAll('.row').forEach(r=>r.onclick=e=>{const x=t.find(z=>z.id==r.dataset.id);if(e.target.dataset.c){api('PUT','tasks/'+x.id,{...x,done:e.target.checked}).then(draw)}else edit(x)})}
}
$('#cd').onclick=async e=>{e.preventDefault();const f=$('#f');const l=await api('GET','apppw');f.innerHTML='<h3 style="margin:0 0 6px">Connect devices</h3><p class=sub style="margin:0 0 8px">Use your phone, Thunderbird or DAVx5 with these settings.</p><label>Server<input readonly value="'+location.origin+'/dav/"></label><label>Username<input readonly value="'+E(window._me||'')+'"></label><div id=pw class=sub style="margin:10px 0">Make a device password, then use it as the password. Calendar: /dav/me/cal/ · Contacts: /dav/me/card/ · Tasks: /dav/me/tasks/</div>'+(l.length?'<p class=sub>Existing device passwords: '+l.map(x=>E(x.label)+' <a href=# data-r="'+x.id+'">remove</a>').join(', ')+'</p>':'')+'<div class=acts><span class=sp></span><button type=button class=gb id=cx>Close</button><button type=button class=pb id=mk>New device password</button></div>';$('#dlg').showModal();$('#cx').onclick=()=>$('#dlg').close();f.querySelectorAll('[data-r]').forEach(a=>a.onclick=async x=>{x.preventDefault();await api('DELETE','apppw/'+a.dataset.r);$('#cd').click()});$('#mk').onclick=async()=>{const r=await api('POST','apppw',{label:'Device '+new Date().toLocaleDateString()});$('#pw').innerHTML='Device password (shown once): <b style="user-select:all;font-size:16px;color:var(--t)">'+E(r.password)+'</b>'}};
draw();
</script>`);
async function mailInit(env) {
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS mail (id TEXT PRIMARY KEY, sub TEXT, thread TEXT, folder TEXT, frm TEXT, "to" TEXT, subject TEXT, body TEXT, ts INTEGER, read INTEGER, star INTEGER, labels TEXT, snooze INTEGER, status TEXT)').run();
  await env.DB.prepare('CREATE INDEX IF NOT EXISTS mail_sub ON mail(sub,folder,ts)').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS mailrules (id TEXT PRIMARY KEY, sub TEXT, pos INTEGER, enabled INTEGER, field TEXT, op TEXT, value TEXT, act TEXT, arg TEXT, created INTEGER)').run();
}
// Mail rules (Mailflare-style: store/forward/reject/sort + newsletter rule, AGPL-3.0 port).
function ruleMatches(r, m) {
  if (r.op === 'newsletter') return !!m.newsletter;
  const v = String(r.value || '').toLowerCase(); if (!v) return false;
  const addr = s => { const x = String(s || ''); const mm = x.match(/<([^>]+)>/); return (mm ? mm[1] : x).trim().toLowerCase(); };
  const f = String(r.field || 'any');
  const pool = f === 'from' ? [m.frm] : f === 'to' ? [m.to] : f === 'subject' ? [m.subject] : [m.frm, m.to, m.subject];
  return pool.some(x => { const s = String(x || '').toLowerCase(), a = addr(x); return r.op === 'is' ? (s === v || a === v) : (s.includes(v) || a.includes(v)); });
}
async function applyMailRules(env, sub, msg, dry) {
  const rules = (await env.DB.prepare('SELECT * FROM mailrules WHERE sub=? AND enabled=1 ORDER BY pos LIMIT 50').bind(sub).all()).results;
  const applied = [];
  let folder = null, star = null, read = null, fidSet = null; const labels = new Set();
  for (const r of rules) {
    if (!ruleMatches(r, msg)) continue;
    applied.push({id: r.id, act: r.act, arg: r.arg});
    if (r.act === 'folder' && ['inbox', 'archive', 'trash', 'spam'].includes(r.arg)) folder = r.arg;
    else if (r.act === 'folder' && /^f:[\w-]{3,40}$/.test(String(r.arg))) { const fx = await env.DB.prepare('SELECT id FROM mailfolders WHERE id=? AND sub=?').bind(r.arg.slice(2), sub).first(); if (fx) { folder = 'inbox'; fidSet = fx.id; } }
    else if (r.act === 'label' && r.arg) labels.add(String(r.arg).replace(/[^\w -]/g, '').slice(0, 40));
    else if (r.act === 'star') star = 1;
    else if (r.act === 'read') read = 1;
    else if (r.act === 'forward' && r.arg && !dry) { try { await sendAs(env, sub, msg.handle, [String(r.arg).slice(0, 200)], 'Fwd: ' + msg.subject, '---------- Forwarded message ----------\nFrom: ' + msg.frm + '\nTo: ' + msg.to + '\nSubject: ' + msg.subject + '\n\n' + msg.body); } catch (e) {} }
  }
  if (!dry && (folder !== null || star !== null || read !== null || labels.size)) {
    const set = [], vals = [];
    if (folder !== null) { set.push('folder=?'); vals.push(folder); if (fidSet) { set.push('fid=?'); vals.push(fidSet); } }
    if (star !== null) { set.push('star=?'); vals.push(star); }
    if (read !== null) { set.push('read=?'); vals.push(read); }
    if (labels.size) { set.push('labels=?'); vals.push([...labels].join(',').slice(0, 200)); }
    await env.DB.prepare('UPDATE mail SET ' + set.join(',') + ' WHERE id=? AND sub=?').bind(...vals, msg.id, sub).run();
  }
  return applied;
}
// ---- Mail 5a: Mailflare-shaped messages/folders/drafts/templates API over the mail table ----
let MSG_READY = false;
async function msgInit(env) {
  if (MSG_READY) return;
  await mailInit(env);
  for (const c of ['cc TEXT', 'bcc TEXT', 'html TEXT', 'sched INTEGER', 'fid TEXT']) { try { await env.DB.prepare('ALTER TABLE mail ADD COLUMN ' + c).run(); } catch (e) {} }
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS mailfolders (id TEXT PRIMARY KEY, sub TEXT, name TEXT, created INTEGER)').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS mailprefs (sub TEXT PRIMARY KEY, signature TEXT, ar_on INTEGER, ar_subject TEXT, ar_body TEXT, ar_until INTEGER)').run();
    try { await env.DB.prepare('ALTER TABLE mailprefs ADD COLUMN inbox TEXT').run(); } catch (e) {}
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS mailarlog (sub TEXT, addr TEXT, ts INTEGER, PRIMARY KEY (sub, addr))').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS mailtemplates (id TEXT PRIMARY KEY, sub TEXT, name TEXT, subject TEXT, body TEXT, created INTEGER, updated INTEGER)').run();
  MSG_READY = true;
}
const MSG_STATUS = { inbox: 'received', archive: 'archived', trash: 'trash', spam: 'spam', sent: 'sent', drafts: 'draft' };
const MSG_FOLDER = { received: 'inbox', archived: 'archive', trash: 'trash', spam: 'spam', sent: 'sent', draft: 'drafts' };
const msgStatus = m => MSG_STATUS[m.folder] || 'received';
const msgIso = t => (t ? new Date(Number(t)).toISOString() : null);
const msgOut = (m, me) => m.folder === 'sent' || m.folder === 'drafts' || String(m.frm || '').toLowerCase().includes(String(me.email || '\u0000').toLowerCase());
function msgSnippet(b) { return String(b || '').replace(/\s+/g, ' ').trim().slice(0, 140); }
function msgAddr(s) { const m = String(s || '').match(/<([^>]+)>/); return (m ? m[1] : String(s || '')).trim().toLowerCase(); }
function msgName(s, names) { const a = msgAddr(s), str = String(s || ''); const m = str.match(/^\s*"?([^"<]+?)"?\s*</); return (names && names.get(a)) || (m && m[1].trim()) || a; }
function msgDto(m, me, names, th) {
  const first = String(m.to || '').split(/[,;]/)[0];
  const o = msgOut(m, me);
  const d = { id: m.id, mailboxId: null, userId: me.sub, threadId: m.thread, folderId: m.fid || null, direction: o ? 'outbound' : 'inbound', status: msgStatus(m), read: !!m.read, starred: !!m.star, fromAddr: m.frm, toAddr: m.to, ccAddr: m.cc || null, subject: m.subject, snippet: msgSnippet(m.body), createdAt: msgIso(m.ts), snoozedUntil: m.snooze > 0 ? msgIso(m.snooze) : null, fromContactName: msgName(m.frm, names), toContactName: msgName(first, names), threadCount: th ? th.total : 1, threadUnread: th ? th.unread : (m.read ? 0 : 1), sendStatus: m.status };
  if (m.sched) d.scheduledAt = msgIso(m.sched);
  return d;
}
async function msgNames(env, sub) {
  await ctInit(env);
  const rs = (await env.DB.prepare("SELECT lower(email) e, name FROM contacts WHERE sub=? AND email!='' AND name!=''").bind(sub).all()).results;
  return new Map(rs.map(r => [r.e, r.name]));
}
function msgMatchQuery(m, q) {
  let text = q; const conds = [];
  text = text.replace(/\b(from|to|subject|label):("[^"]+"|\S+)/gi, (_, k, v) => { conds.push([k.toLowerCase(), v.replace(/^"|"$/g, '').toLowerCase()]); return ''; });
  text = text.replace(/\bis:(unread|read|starred)\b/gi, (_, v) => { conds.push(['is', v.toLowerCase()]); return ''; }).trim().toLowerCase();
  for (const [k, v] of conds) {
    if (k === 'from' && !String(m.frm).toLowerCase().includes(v)) return false;
    if (k === 'to' && !String(m.to).toLowerCase().includes(v)) return false;
    if (k === 'subject' && !String(m.subject).toLowerCase().includes(v)) return false;
    if (k === 'label' && !(',' + String(m.labels || '').toLowerCase() + ',').includes(',' + v + ',')) return false;
    if (k === 'is' && ((v === 'unread' && m.read) || (v === 'read' && !m.read) || (v === 'starred' && !m.star))) return false;
  }
  return !text || (m.subject + ' ' + m.body + ' ' + m.frm + ' ' + m.to + ' ' + (m.labels || '')).toLowerCase().includes(text);
}
function msgView(m, p, now) {
  const st = msgStatus(m), snoozed = m.snooze > now && st === 'received' && !m.fid;
  if (p.status) { if (st !== p.status) return false; if (p.status === 'received' && !p.folderId && (m.fid || snoozed)) return false; }
  if (p.folderId && m.fid !== p.folderId) return false;
  if (p.starred && !m.star) return false;
  if (p.snoozed && !snoozed) return false;
  if (p.scheduled && !(m.sched > now && st !== 'trash')) return false;
  if (p.status === 'sent' && m.sched > now) return false;
  if (p.direction && (msgOut(m, p.me) ? 'outbound' : 'inbound') !== p.direction) return false;
  if (p.read === 'read' && !m.read) return false;
  if (p.read === 'unread' && m.read) return false;
  if (p.q && !msgMatchQuery(m, p.q)) return false;
  return true;
}
async function msgAll(env, sub) { return (await env.DB.prepare('SELECT * FROM mail WHERE sub=? ORDER BY ts DESC LIMIT 3000').bind(sub).all()).results; }
function msgState(m) { return { status: msgStatus(m), read: !!m.read, starred: !!m.star, folderId: m.fid || null, snoozedUntil: m.snooze > 0 ? msgIso(Math.floor(m.snooze / 1000) * 1000) : null }; }
function msgPatch(action, input, m, me) {
  const inbound = !msgOut(m, me);
  switch (action) {
    case 'archive': return { status: 'archived', folderId: null };
    case 'trash': return { status: 'trash', folderId: null };
    case 'spam': return inbound ? { status: 'spam', folderId: null } : { reason: 'not_applicable' };
    case 'inbox': return { status: 'received', folderId: null, snoozedUntil: null };
    case 'folder': return input.folderId ? { status: 'received', folderId: input.folderId } : { reason: 'invalid_target' };
    case 'read': return { read: true };
    case 'unread': return { read: false };
    case 'star': return { starred: true };
    case 'unstar': return { starred: false };
    case 'snooze': { const t = Date.parse(input.snoozedUntil || ''); if (!(t > Date.now()) || !inbound) return { reason: 'invalid_target' }; return { snoozedUntil: new Date(Math.floor(t / 1000) * 1000).toISOString() }; }
    case 'unsnooze': return inbound ? { snoozedUntil: null } : { reason: 'not_applicable' };
  }
  return { reason: 'invalid_target' };
}
async function msgWrite(env, sub, id, patch) {
  const set = [], vals = [];
  if ('status' in patch) { set.push('folder=?'); vals.push(MSG_FOLDER[patch.status] || 'inbox'); }
  if ('read' in patch) { set.push('read=?'); vals.push(patch.read ? 1 : 0); }
  if ('starred' in patch) { set.push('star=?'); vals.push(patch.starred ? 1 : 0); }
  if ('folderId' in patch) { set.push('fid=?'); vals.push(patch.folderId); }
  if ('snoozedUntil' in patch) { set.push('snooze=?'); vals.push(patch.snoozedUntil ? Date.parse(patch.snoozedUntil) : 0); }
  if (!set.length) return;
  await env.DB.prepare('UPDATE mail SET ' + set.join(',') + ' WHERE id=? AND sub=?').bind(...vals, id, sub).run();
}
const MSG_ACTIONS = ['archive', 'trash', 'spam', 'inbox', 'folder', 'read', 'unread', 'star', 'unstar', 'snooze', 'unsnooze'];
async function messagesApi(req, env, url, me) {
  await msgInit(env);
  const parts = url.pathname.split('/').filter(Boolean), id = parts[2], sub2 = parts[3], M = req.method, sp = url.searchParams, now = Date.now();
  if (!id && M === 'GET') {
    const lim = Math.min(100, Math.max(1, parseInt(sp.get('limit'), 10) || 50)), off = Math.max(0, parseInt(sp.get('offset'), 10) || 0);
    const status = sp.get('status') || '', group = sp.get('group') === 'thread' && status !== 'draft';
    if (sp.get('category') && (sp.get('category') !== 'promotions' || status !== 'received' || sp.get('folderId'))) return J({ error: 'category=promotions needs status=received and no folderId' }, 400);
    const p = { status, folderId: sp.get('folderId') || '', starred: sp.get('starred') === 'true', snoozed: sp.get('snoozed') === 'true', scheduled: sp.get('scheduled') === 'true', direction: sp.get('direction') || '', read: sp.get('read') || '', q: (sp.get('q') || '').trim(), me };
    if (sp.get('category')) return J({ messages: [], total: 0, messageTotal: 0, limit: lim, offset: off, grouped: group });
    const all = await msgAll(env, me.sub), hit = all.filter(m => msgView(m, p, now));
    const tstat = new Map();
    for (const m of all) { if (msgStatus(m) === 'trash' || m.folder === 'drafts') continue; const s = tstat.get(m.thread) || { total: 0, unread: 0 }; s.total++; if (!m.read) s.unread++; tstat.set(m.thread, s); }
    let rows = hit, scoped = null;
    if (group) {
      const seen = new Map(); scoped = new Map();
      for (const m of hit) { if (!seen.has(m.thread)) seen.set(m.thread, m); const s = scoped.get(m.thread) || { total: 0, unread: 0, ids: [] }; s.total++; if (!m.read) s.unread++; s.ids.push(m.id); scoped.set(m.thread, s); }
      rows = [...seen.values()];
    }
    const names = await msgNames(env, me.sub), page = rows.slice(off, off + lim);
    return J({ messages: page.map(m => { const d = msgDto(m, me, names, tstat.get(m.thread)); if (group) { const s = scoped.get(m.thread); d.threadUnread = s.unread; d.threadMessageIds = s.ids; } return d; }), total: rows.length, messageTotal: hit.length, limit: lim, offset: off, grouped: group });
  }
  if (id === 'counts' && M === 'GET') {
    const all = await msgAll(env, me.sub), folders = {}; for (const k of ['inbox', 'promotions', 'starred', 'snoozed', 'sent', 'scheduled', 'drafts', 'archived', 'spam', 'trash']) folders[k] = { total: 0, unread: 0 };
    const custom = {}, bump = (k, un) => { folders[k].total++; if (un) folders[k].unread++; };
    for (const m of all) {
      const st = msgStatus(m), un = !msgOut(m, me) && !m.read;
      if (m.star) bump('starred', un);
      if (m.snooze > now && st === 'received' && !m.fid) bump('snoozed', un);
      else if (st === 'received' && !m.fid) bump('inbox', un);
      else if (st === 'sent') bump('sent', false);
      else if (st === 'draft') bump('drafts', false);
      else if (st === 'archived') bump('archived', un);
      else if (st === 'spam') bump('spam', un);
      else if (st === 'trash') bump('trash', un);
      if (m.sched > now && st !== 'trash') bump('scheduled', false);
      if (m.fid) { const c = custom[m.fid] || { total: 0, unread: 0 }; c.total++; if (un) c.unread++; custom[m.fid] = c; }
    }
    return J({ counts: { folders, customFolders: custom, mailboxes: [], promotionModes: {} } });
  }
  if (id === 'actions' && M === 'POST') {
    const b = await req.json().catch(() => null); if (!b) return J({ error: 'Invalid request' }, 400);
    if (b.op === 'undo') {
      let tok; try { tok = JSON.parse(atob(String(b.token || '').replace(/-/g, '+').replace(/_/g, '/'))); } catch (e) { return J({ error: 'Undo token is required' }, 400); }
      if (!tok || !Array.isArray(tok.r) || Date.now() - tok.t > 600000) return J({ error: 'Undo expired' }, 410);
      let restored = 0; const skipped = [];
      for (const r of tok.r) {
        const m = (await env.DB.prepare('SELECT * FROM mail WHERE id=? AND sub=?').bind(r.id, me.sub).first());
        if (!m) { skipped.push({ id: r.id, reason: 'not_found' }); continue; }
        const cur = msgState(m); let stale = false; for (const f of r.fields) if (cur[f] !== r.applied[f]) stale = true;
        if (stale) { skipped.push({ id: r.id, reason: 'stale' }); continue; }
        const patch = {}; for (const f of r.fields) patch[f] = r.previous[f];
        await msgWrite(env, me.sub, r.id, patch); restored++;
      }
      return J({ restored, skipped });
    }
    if (!MSG_ACTIONS.includes(b.action) || !Array.isArray(b.messageIds)) return J({ error: 'Invalid message action' }, 400);
    const ids = [...new Set(b.messageIds.filter(x => typeof x === 'string' && x))];
    if (!ids.length) return J({ error: 'Message IDs are required' }, 400);
    if (ids.length > 5000) return J({ error: 'Select up to 5000 messages at a time' }, 400);
    if (b.action === 'folder') { const f = b.folderId && await env.DB.prepare('SELECT id FROM mailfolders WHERE id=? AND sub=?').bind(b.folderId, me.sub).first(); if (!f) return J({ error: 'Folder not found' }, 404); }
    const records = [], skipped = []; let changed = 0;
    for (let i = 0; i < ids.length; i += 90) {
      const ch = ids.slice(i, i + 90), rows = (await env.DB.prepare('SELECT * FROM mail WHERE sub=? AND id IN (' + ch.map(() => '?').join(',') + ')').bind(me.sub, ...ch).all()).results, by = new Map(rows.map(r => [r.id, r]));
      for (const mid of ch) {
        const m = by.get(mid); if (!m) { skipped.push({ id: mid, reason: 'not_found' }); continue; }
        const res = msgPatch(b.action, b, m, me); if (res.reason) { skipped.push({ id: mid, reason: res.reason }); continue; }
        const prev = msgState(m), applied = Object.assign({}, prev, res), fields = Object.keys(res).filter(k => prev[k] !== applied[k]);
        if (!fields.length) { skipped.push({ id: mid, reason: 'no_change' }); continue; }
        await msgWrite(env, me.sub, mid, res); changed++; records.push({ id: mid, previous: prev, applied, fields });
      }
    }
    const token = btoa(JSON.stringify({ t: Date.now(), r: records })).replace(/\+/g, '-').replace(/\//g, '_');
    return J({ ok: true, action: b.action, changed, skipped, undoToken: records.length ? token : null });
  }
  if (id === 'bulk' && M === 'POST') {
    const b = await req.json().catch(() => null); if (!b || b.action !== 'delete' || !Array.isArray(b.messageIds) || !b.messageIds.length) return J({ error: 'Invalid bulk request' }, 400);
    let deleted = 0, blocked = 0;
    for (const mid of b.messageIds.slice(0, 5000)) { const r = await env.DB.prepare("DELETE FROM mail WHERE id=? AND sub=? AND folder IN ('trash','spam','drafts')").bind(mid, me.sub).run(); if (r.meta && r.meta.changes) deleted++; else blocked++; }
    return J({ ok: true, deleted, skipped: blocked });
  }
  if (id === 'empty' && M === 'POST') {
    const b = await req.json().catch(() => ({})); if (!['trash', 'spam'].includes(b.folder)) return J({ error: 'A Trash or Spam folder is required' }, 400);
    const r = await env.DB.prepare('DELETE FROM mail WHERE sub=? AND folder=?').bind(me.sub, b.folder).run();
    return J({ ok: true, deleted: (r.meta && r.meta.changes) || 0, remaining: 0 });
  }
  if (id && M === 'GET' && (!sub2 || sub2 === 'thread')) {
    const m = await env.DB.prepare('SELECT * FROM mail WHERE id=? AND sub=?').bind(id, me.sub).first(); if (!m) return J({ error: 'Not found' }, 404);
    const names = await msgNames(env, me.sub);
    if (sub2 === 'thread') {
      const rs = (await env.DB.prepare("SELECT * FROM mail WHERE sub=? AND thread=? AND folder!='trash' ORDER BY ts").bind(me.sub, m.thread).all()).results;
      return J({ messages: rs.map(x => Object.assign(msgDto(x, me, names, null), { textBody: x.body, htmlBody: x.html || null })), threadId: m.thread });
    }
    return J({ message: Object.assign(msgDto(m, me, names, null), { textBody: m.body, htmlBody: m.html || null }) });
  }
  return J({ error: 'Not found' }, 404);
}
async function foldersApi(req, env, url, me) {
  await msgInit(env);
  const id = url.pathname.split('/').filter(Boolean)[2], M = req.method;
  const list = async () => (await env.DB.prepare('SELECT id,name,created FROM mailfolders WHERE sub=? ORDER BY lower(name)').bind(me.sub).all()).results.map(f => ({ id: f.id, mailboxId: null, name: f.name, createdAt: msgIso(f.created) }));
  if (M === 'GET') return J({ folders: await list() });
  const b = await req.json().catch(() => null); const name = b ? String(b.name == null ? '' : b.name).replace(/\s+/g, ' ').trim() : '';
  if (M === 'POST') {
    if (!name || name.length > 60) return J({ error: 'Folder name must be 1 to 60 characters' }, 400);
    if (await env.DB.prepare('SELECT id FROM mailfolders WHERE sub=? AND lower(name)=?').bind(me.sub, name.toLowerCase()).first()) return J({ error: 'A folder with that name already exists' }, 409);
    const nid = rnd(9); await env.DB.prepare('INSERT INTO mailfolders VALUES (?,?,?,?)').bind(nid, me.sub, name, Date.now()).run();
    return J({ folder: { id: nid, mailboxId: null, name, createdAt: msgIso(Date.now()) } }, 201);
  }
  if (M === 'PATCH' && id) {
    if (!name || name.length > 60) return J({ error: 'Folder name must be 1 to 60 characters' }, 400);
    const r = await env.DB.prepare('UPDATE mailfolders SET name=? WHERE id=? AND sub=?').bind(name, id, me.sub).run();
    if (!(r.meta && r.meta.changes)) return J({ error: 'Folder not found' }, 404); return J({ ok: true });
  }
  if (M === 'DELETE' && id) {
    const r = await env.DB.prepare('DELETE FROM mailfolders WHERE id=? AND sub=?').bind(id, me.sub).run();
    if (!(r.meta && r.meta.changes)) return J({ error: 'Folder not found' }, 404);
    await env.DB.prepare("UPDATE mail SET fid=NULL WHERE sub=? AND fid=?").bind(me.sub, id).run(); return J({ ok: true });
  }
  return J({ error: 'Method not allowed' }, 405);
}
async function draftsApi(req, env, url, me) {
  await msgInit(env);
  const id = url.pathname.split('/').filter(Boolean)[2], M = req.method;
  const fix = b => ({ to: String(b.to == null ? '' : b.to).slice(0, 1000), cc: b.cc ? String(b.cc).slice(0, 1000) : null, bcc: b.bcc ? String(b.bcc).slice(0, 1000) : null, subject: String(b.subject == null ? '' : b.subject).slice(0, 300), body: String(b.body == null ? (b.textBody == null ? '' : b.textBody) : b.body).slice(0, 50000), html: b.html || b.htmlBody ? String(b.html || b.htmlBody).slice(0, 200000) : null });
  const out = m => Object.assign(msgDto(m, me, null, null), { textBody: m.body, htmlBody: m.html || null, bccAddr: m.bcc || null });
  if (M === 'GET' && id) { const m = await env.DB.prepare("SELECT * FROM mail WHERE id=? AND sub=? AND folder='drafts'").bind(id, me.sub).first(); return m ? J({ draft: out(m) }) : J({ error: 'Draft not found' }, 404); }
  if (M === 'POST' && !id) {
    const b = await req.json().catch(() => null); if (!b) return J({ error: 'Invalid JSON body' }, 400); const f = fix(b), nid = rnd(9);
    await env.DB.prepare("INSERT INTO mail (id,sub,thread,folder,frm,\"to\",subject,body,ts,read,star,labels,snooze,status,cc,bcc,html) VALUES (?,?,?,'drafts',?,?,?,?,?,1,0,'',0,'draft',?,?,?)").bind(nid, me.sub, b.threadId || rnd(6), me.name + ' <' + me.email + '>', f.to, f.subject, f.body, Date.now(), f.cc, f.bcc, f.html).run();
    return J({ draft: out(await env.DB.prepare('SELECT * FROM mail WHERE id=?').bind(nid).first()) }, 201);
  }
  if (M === 'PATCH' && id) {
    const b = await req.json().catch(() => null); if (!b) return J({ error: 'Invalid JSON body' }, 400); const f = fix(b);
    const r = await env.DB.prepare("UPDATE mail SET \"to\"=?,subject=?,body=?,cc=?,bcc=?,html=?,ts=? WHERE id=? AND sub=? AND folder='drafts'").bind(f.to, f.subject, f.body, f.cc, f.bcc, f.html, Date.now(), id, me.sub).run();
    if (!(r.meta && r.meta.changes)) return J({ error: 'Draft not found' }, 404);
    return J({ draft: out(await env.DB.prepare('SELECT * FROM mail WHERE id=?').bind(id).first()) });
  }
  if (M === 'DELETE' && id) { const r = await env.DB.prepare("DELETE FROM mail WHERE id=? AND sub=? AND folder='drafts'").bind(id, me.sub).run(); return (r.meta && r.meta.changes) ? J({ ok: true }) : J({ error: 'Draft not found' }, 404); }
  return J({ error: 'Method not allowed' }, 405);
}
async function templatesApi(req, env, url, me) {
  await msgInit(env);
  const id = url.pathname.split('/').filter(Boolean)[2], M = req.method;
  const dto = t => ({ id: t.id, name: t.name, subject: t.subject, body: t.body, createdAt: msgIso(t.created), updatedAt: msgIso(t.updated) });
  if (M === 'GET') return J({ templates: (await env.DB.prepare('SELECT * FROM mailtemplates WHERE sub=? ORDER BY lower(name)').bind(me.sub).all()).results.map(dto) });
  const b = await req.json().catch(() => null); if (M !== 'DELETE' && !b) return J({ error: 'Invalid JSON body' }, 400);
  const name = b ? String(b.name == null ? '' : b.name).trim() : '', subject = b ? String(b.subject || '').slice(0, 300) : '', body = b ? String(b.body || '').slice(0, 50000) : '';
  if (M === 'POST') { if (!name || name.length > 80) return J({ error: 'Template name must be 1 to 80 characters' }, 400); const nid = rnd(9), t = Date.now(); await env.DB.prepare('INSERT INTO mailtemplates VALUES (?,?,?,?,?,?,?)').bind(nid, me.sub, name, subject, body, t, t).run(); return J({ template: dto({ id: nid, name, subject, body, created: t, updated: t }) }, 201); }
  if (M === 'PATCH' && id) { if (!name || name.length > 80) return J({ error: 'Template name must be 1 to 80 characters' }, 400); const r = await env.DB.prepare('UPDATE mailtemplates SET name=?,subject=?,body=?,updated=? WHERE id=? AND sub=?').bind(name, subject, body, Date.now(), id, me.sub).run(); return (r.meta && r.meta.changes) ? J({ ok: true }) : J({ error: 'Template not found' }, 404); }
  if (M === 'DELETE' && id) { const r = await env.DB.prepare('DELETE FROM mailtemplates WHERE id=? AND sub=?').bind(id, me.sub).run(); return (r.meta && r.meta.changes) ? J({ ok: true }) : J({ error: 'Template not found' }, 404); }
  return J({ error: 'Method not allowed' }, 405);
}

function mailPage2(me) {
  const css = "*{box-sizing:border-box}html,body{height:100%}body{margin:0;background:#f6f8fc;color:#171717;font:14px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;display:flex;flex-direction:column;overflow:hidden}\nbutton{font:inherit;color:inherit;background:none;border:0;cursor:pointer;padding:0}a{color:inherit}\n.top{display:flex;align-items:center;gap:14px;padding:8px 16px;flex:none}.brand{display:flex;align-items:center;gap:10px;text-decoration:none;width:232px}\n.mlogo{width:30px;height:30px;border-radius:9px;background:linear-gradient(135deg,#2563eb,#7c3aed);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:16px}\n.sw{position:relative;flex:1;max-width:640px}.sw svg{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:#737373}\n#q{width:100%;border:0;border-radius:9999px;padding:10px 16px 10px 40px;font-size:14px;background:#e9eef6;outline:none}#q:focus{background:#fff;box-shadow:0 1px 6px rgb(0 0 0/.18)}\n.apps{margin-left:auto;display:flex;gap:4px;align-items:center}.apps a{text-decoration:none;color:#525252;padding:6px 12px;border-radius:9999px;font-size:13px}.apps a:hover{background:#e6e9ef}.apps a.on{background:#dbe7ff;color:#1d4ed8;font-weight:500}\n.main{flex:1;min-height:0;display:flex}.side{width:248px;flex:none;padding:4px 8px 12px 8px;overflow-y:auto;display:flex;flex-direction:column}\n.cmpb{display:flex;align-items:center;gap:10px;background:#c2e7ff;color:#001d35;border-radius:16px;padding:14px 22px;font-weight:500;font-size:14px;margin:4px 0 14px;width:max-content}.cmpb:hover{box-shadow:0 1px 3px rgb(0 0 0/.3)}\n.ni{display:flex;align-items:center;gap:14px;height:34px;padding:0 12px 0 16px;border-radius:0 17px 17px 0;text-decoration:none;color:#404040;position:relative;font-size:14px}.ni:hover{background:#e6e9ef}.ni.on{background:#d3e3fd;color:#041e49;font-weight:600}\n.ni .nl{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.nc{font-size:12px;font-weight:600}.nm{margin:2px 16px;color:#737373;font-size:12px}\n.nh{display:flex;align-items:center;justify-content:space-between;padding:14px 8px 4px 16px;font-size:12px;font-weight:600;color:#525252;letter-spacing:.02em}.nh button{width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center}.nh button:hover{background:#e0e4ea}\n.fx{opacity:0;width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center}.ni:hover .fx{opacity:1}.fx:hover{background:#cfd6e0}\n.sl{margin-top:auto;padding:14px 16px 0;font-size:12.5px;display:flex;flex-direction:column;gap:6px}.sl a{color:#525252;text-decoration:none}.sl a:hover{text-decoration:underline}\n.card{flex:1;min-width:0;display:flex;background:#fff;border-radius:16px 16px 0 0;margin-right:12px;overflow:hidden}\n.col{display:flex;flex-direction:column;min-width:0;flex:1}.lc{border-right:1px solid #e5e7eb}\n.head{height:48px;flex:none;display:flex;align-items:center;gap:8px;padding:0 16px;border-bottom:1px solid #e5e7eb}.ht{font-size:15px;font-weight:600;margin:0}.hn{color:#737373;font-size:12px}.hc{font-size:14px}.hb{margin-left:auto;display:flex;align-items:center;gap:2px}\n.cbw{display:flex;align-items:center;justify-content:center;width:20px}.cbw input{width:16px;height:16px;accent-color:#2563eb;cursor:pointer}\n.ib{width:34px;height:34px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;color:#525252}.ib:hover{background:#e6e9ef}.ib.on{background:#dbe7ff;color:#1d4ed8}\n.btn{background:#2563eb;color:#fff;border-radius:9999px;padding:8px 16px;font-size:13px;font-weight:500;display:inline-flex;align-items:center;gap:6px}.btn:hover{background:#1d4ed8}.btn:disabled{opacity:.5}.btn.g{background:none;color:#525252;border:1px solid #d4d4d4}.btn.g:hover{background:#f3f4f6}.btn.dg{background:#fff;color:#dc2626;border:1px solid #fecaca;margin-left:8px}.btn.dg:hover{background:#fef2f2}\n.rows{flex:1;overflow-y:auto}.row{display:grid;grid-template-columns:20px 24px minmax(0,1fr) auto;align-items:center;gap:0 10px;padding:0 16px;min-height:44px;border-bottom:1px solid #f1f3f6;cursor:pointer;position:relative;border-left:2px solid transparent}\n.row:hover{background:#f4f7fb;box-shadow:inset 0 -1px 0 #e5e7eb}.row.act{background:#e8f0fe;border-left-color:#2563eb}.row.fc{outline:2px solid #93b4f8;outline-offset:-2px}.row.un{background:#fff}.row:not(.un){background:#f8fafd}.row.un:hover{background:#f4f7fb}\n.st{color:#d4d4d4;display:flex}.st:hover{color:#a3a3a3}.st.on{color:#f59e0b}.st.on svg{fill:#fbbf24}\n.rb{display:grid;grid-template-columns:minmax(120px,200px) minmax(0,1fr) auto;gap:12px;align-items:center;min-width:0;padding:8px 0}.rf{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13.5px}.un .rf{font-weight:700}.tc{font-style:normal;color:#737373;font-weight:400;font-size:12px;margin-left:6px}\n.rs{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13.5px;color:#737373}.rs b{font-weight:400;color:#404040}.un .rs b{font-weight:700;color:#171717}.rd{font-size:12px;color:#737373;white-space:nowrap;min-width:64px;text-align:right}.un .rd{font-weight:700;color:#171717}\n.ra{display:none;position:absolute;right:8px;top:50%;transform:translateY(-50%);background:inherit;padding-left:8px}.row:hover .ra{display:flex}.row:hover .rd{visibility:hidden}.ra .ib{width:30px;height:30px}\n.row.sk{display:grid;grid-template-columns:20px 24px 1fr;min-height:50px}.skl{display:block;background:#eceef3;border-radius:4px;animation:pl 1.2s infinite}@keyframes pl{50%{opacity:.5}}\n.emp{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;color:#c4c8d0;padding:60px 20px}.emp p{margin:0;color:#737373;font-size:14px}.er{padding:16px 20px;color:#dc2626;margin:0}.lk{color:#2563eb;text-decoration:underline;font-size:inherit}\n.rc{flex:1.15;display:none;min-width:0}.rd2{display:flex;flex-direction:column;min-width:0;flex:1}\nbody.ro .rc{display:flex}.reader{display:flex;flex-direction:column;min-height:0;flex:1}\n.rtb{height:48px;flex:none;display:flex;align-items:center;gap:2px;padding:0 12px;border-bottom:1px solid #e5e7eb}.rsc{flex:1;overflow-y:auto;padding:18px 24px 40px}.rsj{font-size:21px;font-weight:400;margin:0 0 14px}\n.mc{border:1px solid #e5e7eb;border-radius:14px;margin-bottom:10px;padding:12px 16px;background:#fff}.mc.op{padding-bottom:16px}.mh2{display:flex;align-items:center;gap:12px;cursor:pointer}.mw{flex:1;min-width:0}.mn{margin:0;font-size:13.5px}.ma{color:#737373;font-size:12px}.mt{margin:0;color:#737373;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.md{font-size:12px;color:#737373;white-space:nowrap}\n.av{width:36px;height:36px;border-radius:50%;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:15px;flex:none}\n.mb{margin-top:14px;white-space:pre-wrap;word-wrap:break-word;font-size:14px;line-height:1.6}.mb a{color:#2563eb}.mf{width:100%;border:0;margin-top:12px;min-height:60px}.rim{margin-top:12px;background:#fffbeb;border:1px solid #fde68a;color:#92400e;border-radius:10px;padding:8px 12px;font-size:12.5px}\n.rr{display:flex;gap:8px;margin-top:6px}.rr .btn{padding:9px 18px}\n.menu{position:fixed;z-index:500;background:#fff;border-radius:12px;box-shadow:0 6px 28px rgb(0 0 0/.22);padding:6px 0;min-width:210px;max-width:280px}.menu button{display:flex;align-items:center;gap:10px;width:100%;padding:8px 16px;text-align:left;font-size:13.5px}.menu button:hover{background:#f3f4f6}.menu button i{margin-left:auto;font-style:normal;color:#737373;font-size:12px}.dgt{color:#dc2626}\n.mh{margin:2px 16px 6px;font-size:12px;color:#737373;font-weight:600}.mc input{border:1px solid #d4d4d4;border-radius:8px;padding:6px 8px;font-size:12.5px}.menu .mc{border:0;margin:6px 12px 6px;padding:0;display:flex;gap:6px}.menu .mc input{flex:1;min-width:0}\n.dwrap{position:fixed;inset:0;z-index:400;background:rgb(0 0 0/.4);display:flex;align-items:center;justify-content:center;padding:20px}.dbox{background:#fff;border-radius:18px;box-shadow:0 12px 44px rgb(0 0 0/.25);padding:22px;width:100%;max-width:400px}\n.dtt{font-size:17px;font-weight:500;margin:0 0 6px}label{display:block;font-size:13px;font-weight:500;margin:10px 0 6px}.inp{border:1px solid #e5e7eb;border-radius:10px;padding:9px 12px;font-size:14px;outline:none;width:100%}.inp:focus{border-color:#2563eb;box-shadow:0 0 0 2px #dbeafe}.fe{color:#dc2626;font-size:12.5px;min-height:18px;margin:8px 0 0}.drow{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}\n#cmp{position:fixed;right:24px;bottom:0;width:560px;max-width:calc(100vw - 16px);background:#fff;border-radius:14px 14px 0 0;box-shadow:0 8px 40px rgb(0 0 0/.3);display:none;flex-direction:column;z-index:300;max-height:calc(100vh - 20px)}\n.ch{display:flex;align-items:center;justify-content:space-between;background:#404040;color:#fff;border-radius:14px 14px 0 0;padding:8px 10px 8px 14px;font-size:13.5px;font-weight:500}.ch button{color:#fff;opacity:.8;width:26px;height:26px;border-radius:6px}.ch button:hover{opacity:1;background:#ffffff22}\n#cmp.on{display:flex}#cmp.big{width:min(900px,calc(100vw - 16px));height:calc(100vh - 40px)}#cmp.min .cbody,#cmp.min .cf{display:none}\n.cha{display:flex;gap:2px}.ch .cha button{font-size:15px}\n.cbody{display:flex;flex-direction:column;min-height:0;flex:1;overflow:hidden}\n.crow{display:flex;align-items:center;flex-wrap:wrap;gap:4px;padding:4px 14px;border-bottom:1px solid #eceef3;cursor:text;min-height:40px}.crow[hidden]{display:none}\n.crow label{color:#737373;font-size:13px;width:28px;flex:none}.crow input{flex:1;min-width:120px;border:0;outline:none;padding:6px 0;font:inherit;background:#fff;width:auto}\n#cm-s input{padding:8px 0}.ccb{margin-left:auto;display:flex;gap:6px}.ccb button{color:#525252;font-size:13px;padding:2px 6px;border-radius:6px}.ccb button:hover{background:#f1f3f4;text-decoration:underline}\n.chip{display:inline-flex;align-items:center;gap:4px;background:#e9eef6;border-radius:9999px;padding:2px 4px 2px 10px;font-size:13px;max-width:100%}.chip>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.chip.bad{background:#fee2e2;color:#991b1b}\n.chip button{width:20px;height:20px;border-radius:50%;font-size:10px;color:#525252}.chip button:hover{background:#cbd5e1}\n.tb{display:flex;gap:2px;padding:4px 10px;border-bottom:1px solid #eceef3}.tb button{min-width:30px;height:28px;border-radius:6px;font-size:13px;color:#404040;padding:0 6px}.tb button:hover{background:#f1f3f4}\n#cb{min-height:200px;flex:1;overflow-y:auto;padding:12px 14px;outline:none;font-size:14px;line-height:1.55;word-break:break-word}#cb:empty:before{content:attr(data-ph);color:#9ca3af}#cb a{color:#1d4ed8}#cb blockquote{margin:0 0 0 4px;padding-left:10px;border-left:3px solid #d4d4d4;color:#525252}\n.sbw{display:inline-flex}.sbw #snd{border-radius:9999px 0 0 9999px;padding-right:14px}.sbw #sch{border-radius:0 9999px 9999px 0;padding:9px 11px 9px 9px;border-left:1px solid #ffffff55}\n.pop{position:absolute;left:14px;bottom:54px;background:#fff;border-radius:12px;box-shadow:0 4px 24px rgb(0 0 0/.25);padding:6px;min-width:260px;display:none;z-index:5}.pop.on{display:block}\n.pop .mh{padding:8px 12px;font-size:12px;color:#737373;font-weight:600}.pop button{display:flex;justify-content:space-between;width:100%;text-align:left;padding:9px 12px;border-radius:8px;gap:16px}.pop button:hover{background:#f1f3f4}.pop small{color:#737373}.pop .me{padding:8px 12px;color:#737373;font-size:13px}.pop .sv{color:#1d4ed8;border-top:1px solid #eceef3;border-radius:0 0 8px 8px;margin-top:4px}\n.pmc{padding:8px 12px;display:flex;flex-direction:column;gap:6px;border-top:1px solid #eceef3;margin-top:4px}.pmc label{font-size:12px;color:#737373;margin:0}.pmc input{border:1px solid #d4d4d4;border-radius:8px;padding:6px 8px;font:inherit;width:100%}.pmc .btn{justify-content:center}\n#sg{position:fixed;background:#fff;border-radius:10px;box-shadow:0 4px 24px rgb(0 0 0/.28);padding:4px;min-width:260px;display:none;z-index:900}#sg.on{display:block}.sgi{padding:7px 12px;border-radius:8px;cursor:pointer;display:flex;flex-direction:column}.sgi.on,.sgi:hover{background:#e8f0fe}.sgi span{font-size:12px;color:#737373}\n.cf{display:flex;align-items:center;gap:10px;padding:10px 14px;border-top:1px solid #eceef3;position:relative}#cst{font-size:12.5px;color:#737373;margin-left:auto}\n#toast{position:fixed;left:24px;bottom:24px;background:#202124;color:#fff;font-size:13.5px;padding:12px 18px;border-radius:10px;display:flex;gap:18px;align-items:center;opacity:0;transform:translateY(12px);pointer-events:none;transition:.2s;z-index:700}#toast.on{opacity:1;transform:none;pointer-events:auto}#toast.err{background:#b91c1c}#toast button{color:#8ab4f8;font-weight:600}\n.rbk{display:none}\n@media(max-width:900px){.side{display:none}.brand{width:auto}.card{margin:0}body.ro .lc{display:none}.rbk{display:inline-flex}.rb{grid-template-columns:minmax(0,1fr) auto}.rs{grid-column:1/3;grid-row:2}.apps{display:none}}\n\n:root{--c1:oklch(.141 0 0);--c3:oklch(.51 0 0);--c5:oklch(.871 0 0);--c7:oklch(.92 0 0);--c8:oklch(.967 0 0);--c9:oklch(1 0 0);--ac:oklch(.65 .22 45);--act:oklch(.52 .22 45);--un:oklch(.62 .19 255);--hov:color-mix(in oklch,oklch(.141 0 0) 5%,transparent);--act2:color-mix(in oklch,oklch(.141 0 0) 8%,transparent);--ring:0 0 0 .75px oklch(.141 0 0/.06);--el1:0 0 0 .75px oklch(.141 0 0/.06),0 .5px .5px oklch(.141 0 0/.04),0 1px 3px oklch(.141 0 0/.04)}\nhtml,body{font-family:'Inter Variable',Inter,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;font-feature-settings:'cv11','ss01'}\nbody{background:var(--c8);color:var(--c1);font-size:13.5px;letter-spacing:-.003em}\n.mlogo{background:var(--c1);color:var(--c9);border-radius:9px}\n#q{background:var(--c9);box-shadow:var(--el1);border-radius:10px;padding:9px 14px 9px 38px}#q:focus{background:var(--c9);box-shadow:var(--el1),0 0 0 2px color-mix(in oklch,var(--ac) 55%,transparent)}.sw svg{color:var(--c3)}\n.apps a{border-radius:8px;color:var(--c3)}.apps a:hover{background:var(--hov)}.apps a.on{background:var(--c9);color:var(--c1);box-shadow:var(--el1);font-weight:500}\n.cmpb{background:linear-gradient(oklch(1 0 0/.4) 0,transparent 40px),var(--ac);color:oklch(1 0 0);border-radius:12px;padding:10px 18px;font-weight:600;box-shadow:inset 0 1px 0 oklch(1 0 0/.5),0 0 0 .75px color-mix(in oklch,var(--ac) 45%,oklch(.141 0 0/.06)),0 4px 6px -3px color-mix(in oklch,var(--ac) 30%,oklch(.141 0 0/.04));width:100%;justify-content:flex-start;margin:4px 0 14px}.cmpb:hover{filter:brightness(1.04);box-shadow:inset 0 1px 0 oklch(1 0 0/.5),0 0 0 .75px color-mix(in oklch,var(--ac) 45%,oklch(.141 0 0/.06)),0 6px 10px -3px color-mix(in oklch,var(--ac) 35%,oklch(.141 0 0/.06))}\n.side{width:232px;padding:4px 10px 12px}\n.ni{height:32px;border-radius:8px;padding:0 10px;color:var(--c3);font-weight:500;gap:10px}.ni:hover{background:var(--hov);color:var(--c1)}.ni.on{background:var(--c9);color:var(--c1);box-shadow:var(--el1);font-weight:600}\n.nh{color:var(--c3);font-weight:500;padding:16px 6px 4px 10px;text-transform:none;letter-spacing:0}.nh button:hover{background:var(--hov)}.nc{color:var(--c3);font-weight:500}.nm{color:var(--c3)}.fx:hover{background:var(--act2)}\n.sl a{color:var(--c3)}\n.card{background:var(--c9);border-radius:12px;margin:0 12px 12px 0;box-shadow:var(--el1)}\n.lc{border-right:1px solid var(--c7)}.head{border-bottom:1px solid var(--c7);height:46px}.ht{font-size:14px;font-weight:600}.hn{color:var(--c3)}\n.ib{color:var(--c3);border-radius:8px}.ib:hover{background:var(--hov)}.ib.on{background:var(--act2);color:var(--c1)}\n.btn{background:var(--c1);color:var(--c9);border-radius:10px;font-weight:500;box-shadow:inset 0 1px 0 oklch(1 0 0/.2),0 0 0 .75px oklch(0 0 0/.2)}.btn:hover{background:oklch(.25 0 0)}.btn.g{background:var(--c9);color:var(--c1);border:0;box-shadow:var(--el1)}.btn.g:hover{background:var(--c8)}.btn.dg{border:0;box-shadow:var(--el1);color:oklch(.48 .18 25)}\n.cbw input{accent-color:var(--ac)}\n.row{border-bottom:1px solid var(--c7);border-left:0;padding:0 14px;min-height:42px}.row:hover{background:var(--c8);box-shadow:none}.row.act{background:color-mix(in oklch,var(--ac) 9%,var(--c9));border-left:0;box-shadow:inset 2px 0 0 var(--ac)}.row.fc{outline:2px solid color-mix(in oklch,var(--ac) 50%,transparent)}.row.un{background:var(--c9)}.row:not(.un){background:var(--c9);color:var(--c3)}.row.un:hover{background:var(--c8)}\n.un .rf,.un .rd{color:var(--c1)}.rf{font-size:13px}.rs{color:var(--c3);font-size:13px}.rs b{color:var(--c1)}.rd{color:var(--c3)}.tc{color:var(--c3)}\n.un .rf::before{content:'';display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--un);margin-right:8px;vertical-align:1px}\n.st{color:var(--c5)}.st.on{color:var(--ac)}.st.on svg{fill:var(--ac)}\n.lk{color:var(--act)}.emp{color:var(--c5)}.emp p{color:var(--c3)}\n@media (prefers-color-scheme:dark){html:not([data-theme=light]){--c1:oklch(.985 0 0);--c3:oklch(.78 0 0);--c5:oklch(.4 0 0);--c7:oklch(.27 0 0);--c8:oklch(.16 0 0);--c9:oklch(.191 0 0);--hov:color-mix(in oklch,oklch(.985 0 0) 6%,transparent);--act2:color-mix(in oklch,oklch(.985 0 0) 10%,transparent);--ring:0 0 0 .75px oklch(1 0 0/.08);--el1:0 0 0 .75px oklch(1 0 0/.09),0 1px 3px oklch(0 0 0/.3)}html:not([data-theme=light]) .btn{background:var(--c1);color:var(--c8)}html:not([data-theme=light]) .btn:hover{background:oklch(.88 0 0)}html:not([data-theme=light]) .mlogo{background:var(--c1);color:var(--c8)}}html[data-theme=dark]{--c1:oklch(.985 0 0);--c3:oklch(.78 0 0);--c5:oklch(.4 0 0);--c7:oklch(.27 0 0);--c8:oklch(.16 0 0);--c9:oklch(.191 0 0);--hov:color-mix(in oklch,oklch(.985 0 0) 6%,transparent);--act2:color-mix(in oklch,oklch(.985 0 0) 10%,transparent);--ring:0 0 0 .75px oklch(1 0 0/.08);--el1:0 0 0 .75px oklch(1 0 0/.09),0 1px 3px oklch(0 0 0/.3)}html[data-theme=dark] .btn{background:var(--c1);color:var(--c8)}html[data-theme=dark] .btn:hover{background:oklch(.88 0 0)}html[data-theme=dark] .mlogo{background:var(--c1);color:var(--c8)}\n.rtb,.head{border-bottom:1px solid var(--c7)}.rsj{font-size:19px;font-weight:600;letter-spacing:-.01em}\n.mc{border:0;border-radius:12px;background:var(--c9);box-shadow:var(--el1)}.ma,.mt,.md{color:var(--c3)}.av{border-radius:10px}.mb a{color:var(--act)}\n.rim{background:color-mix(in oklch,var(--ac) 10%,var(--c9));border:0;box-shadow:var(--el1);color:var(--act);border-radius:8px}\n.menu{background:var(--c9);border-radius:12px;box-shadow:0 0 0 .75px oklch(.141 0 0/.06),0 8px 24px oklch(.141 0 0/.12),0 24px 48px oklch(.141 0 0/.08)}.menu button:hover{background:var(--hov)}.menu button i,.mh,.dgt{color:var(--c3)}.dgt{color:oklch(.48 .18 25)}\n.dbox{background:var(--c9);border-radius:14px;box-shadow:0 0 0 .75px oklch(.141 0 0/.06),0 16px 48px oklch(.141 0 0/.2)}.dtt{font-weight:600}.inp{border:0;box-shadow:var(--el1);background:var(--c9);color:var(--c1);border-radius:8px}.inp:focus{border:0;box-shadow:var(--el1),0 0 0 2px color-mix(in oklch,var(--ac) 55%,transparent)}.fe{color:oklch(.48 .18 25)}\n#cmp{background:var(--c9);border-radius:12px 12px 0 0;box-shadow:0 0 0 .75px oklch(.141 0 0/.08),0 12px 40px oklch(.141 0 0/.22)}\n.ch{background:var(--c1);color:var(--c9);border-radius:12px 12px 0 0}.ch button{color:var(--c9)}\n.crow{border-bottom:1px solid var(--c7)}.crow label{color:var(--c3)}.crow input{background:var(--c9);color:var(--c1)}.ccb button{color:var(--c3)}.ccb button:hover{background:var(--hov)}\n.chip{background:var(--c8);box-shadow:var(--el1)}.chip.bad{background:color-mix(in oklch,oklch(.48 .18 25) 12%,var(--c9));color:oklch(.48 .18 25)}.chip button{color:var(--c3)}.chip button:hover{background:var(--hov)}\n.un .rs b{color:var(--c1)}.row.un:hover{background:var(--c8)}.cbw input{color-scheme:light dark}.ni.on{color:var(--c1)}\nbody.cd .row{min-height:30px}body.cd .rb{padding:3px 0}";
  const js = String.raw`var $=function(s){return document.querySelector(s)},$$=function(s){return Array.prototype.slice.call(document.querySelectorAll(s))};
var E=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var esc=encodeURIComponent;
var VIEWS=[['inbox','Inbox','M2.5 9.5l2-6h7l2 6v4h-11zM2.5 9.5h3.5l.5 1.5h3l.5-1.5h3.5'],['starred','Starred','M8 1.8l1.9 4 4.3.5-3.2 3 .9 4.3L8 11.4l-3.9 2.2.9-4.3-3.2-3 4.3-.5z'],['snoozed','Snoozed','M8 14a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM8 5v3.2l2 1.3'],['sent','Sent','M14 2L7 9M14 2l-4.5 12-2.5-5.2L2 6.5z'],['scheduled','Scheduled','M2.5 3.5h11v10h-11zM2.5 6.5h11M5.5 2v3M10.5 2v3'],['drafts','Drafts','M4 1.8h5.5L13 5.3V14H4zM9.5 1.8v3.5H13'],['archived','Archived','M2 3h12v3H2zM3 6v7.5h10V6M6.5 9h3'],['spam','Spam','M8 1.8l5.5 2v4c0 3-2.3 5.2-5.5 6.4C4.8 13 2.5 10.800 2.500 7.800v-4zM8 5.500v3M8 10.500v.1'],['trash','Trash','M2.5 4h11M6.5 4V2.500h3V4M3.500 4l.7 9.500h7.600L12.500 4']];
var TITLES={};VIEWS.forEach(function(v){TITLES[v[0]]=v[1]});
var S={view:'inbox',items:[],total:0,counts:null,folders:[],sel:{},open:null,thread:null,q:'',unread:false,loading:true,failed:false,focus:-1,imgs:{},seq:0};
var apiJ=function(m,p,b){return fetch(p,{method:m,headers:b?{'content-type':'application/json'}:undefined,body:b?JSON.stringify(b):undefined}).then(function(r){return r.json().catch(function(){return {}}).then(function(d){if(!r.ok)throw new Error(d.error||('Request failed ('+r.status+')'));return d})})};
var ico=function(d,sz){return '<svg viewBox="0 0 16 16" width='+(sz||16)+' height='+(sz||16)+' fill=none stroke=currentColor stroke-width=1.4 stroke-linecap=round stroke-linejoin=round><path d="'+d+'"/></svg>'};
var IC={arch:'M2 3h12v3H2zM3 6v7.500h10V6M6.500 9h3',trash:'M2.500 4h11M6.500 4V2.500h3V4M3.500 4l.7 9.500h7.600L12.500 4',unread:'M2 3.500h12v9H2zM2.500 4l5.500 4.500L13.500 4',read:'M2 6.500l6-4 6 4v6.500H2zM2.500 7l5.500 4 5.500-4',snooze:'M8 14a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM8 5v3.200l2 1.300',spam:'M8 1.800l5.500 2v4c0 3-2.300 5.200-5.500 6.400C4.800 13 2.500 10.800 2.500 7.800v-4zM8 5.500v3M8 10.500v.1',folder:'M1.800 4.500v8h12.400v-7H8L6.500 3.500H1.800z',back:'M10 3L5 8l5 5',star:'M8 1.800l1.900 4 4.300.5-3.200 3 .9 4.300L8 11.400l-3.900 2.200.9-4.300-3.200-3 4.300-.5z',reply:'M6.500 3L2 7.500 6.500 12M2 7.500h7a5 5 0 0 1 5 5',fwd:'M9.500 3L14 7.500 9.500 12M14 7.500H7a5 5 0 0 0-5 5',refresh:'M13.500 3v3.500H10M2.500 13V9.500H6M3.500 6.500A5 5 0 0 1 12.800 5.500M12.500 9.500a5 5 0 0 1-9.300 1',inbox:'M2.500 9.500l2-6h7l2 6v4h-11zM2.500 9.500h3.500l.5 1.500h3l.5-1.500h3.500',del:'M4 4l8 8M12 4l-8 8'};
var toastT;function toast(msg,undo,bad){var t=$('#toast');t.innerHTML='<span>'+E(msg)+'</span>'+(undo?'<button id=tu>Undo</button>':'');t.className=bad?'on err':'on';if(undo)$('#tu').onclick=function(){t.className='';undo()};clearTimeout(toastT);toastT=setTimeout(function(){t.className=''},undo?7000:2800)}
function when(ts){var d=new Date(ts),n=new Date();if(d.toDateString()===n.toDateString())return d.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});if(d.getFullYear()===n.getFullYear())return d.toLocaleDateString([], {month:'short',day:'numeric'});return d.toLocaleDateString([], {month:'short',day:'numeric',year:'numeric'})}
function full(ts){return new Date(ts).toLocaleString([], {weekday:'short',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'})}
var COLORS=['#2563eb','#7c3aed','#db2777','#ea580c','#059669','#0891b2','#ca8a04','#4f46e5'];
function avatar(name,addr){var h=0,a=String(addr||name);for(var i=0;i<a.length;i++)h=(h*31+a.charCodeAt(i))>>>0;return '<span class=av style="background:'+COLORS[h%COLORS.length]+'">'+E((String(name||addr||'?').trim()[0]||'?').toUpperCase())+'</span>'}
function addrOf(s){var m=String(s||'').match(/<([^>]+)>/);return (m?m[1]:String(s||'')).trim()}
function query(){var v=S.view,p=['limit=50'];if(S.q)p.push('q='+esc(S.q));else{
 if(v==='inbox')p.push('status=received');else if(v==='starred')p.push('starred=true');else if(v==='snoozed')p.push('snoozed=true');else if(v==='sent')p.push('status=sent');else if(v==='scheduled')p.push('scheduled=true');else if(v==='drafts')p.push('status=draft');else if(v==='archived')p.push('status=archived');else if(v==='spam')p.push('status=spam');else if(v==='trash')p.push('status=trash');else if(v.slice(0,2)==='f:'){p.push('status=received');p.push('folderId='+esc(v.slice(2)))}}
 if(S.unread)p.push('read=unread');if(v!=='drafts')p.push('group=thread');return '/api/messages?'+p.join('&')}
function title(){if(S.q)return 'Search results';if(S.view.slice(0,2)==='f:'){var f=S.folders.filter(function(x){return x.id===S.view.slice(2)})[0];return f?f.name:'Folder'}return TITLES[S.view]||'Mail'}
function loadCounts(){return apiJ('GET','/api/messages/counts').then(function(d){S.counts=d.counts;drawNav()}).catch(function(){})}
function loadFolders(){return apiJ('GET','/api/folders').then(function(d){S.folders=d.folders||[];drawNav()}).catch(function(){})}
function load(keep){var my=++S.seq;if(!keep){S.loading=true;S.failed=false;drawList()}
 return apiJ('GET',query()).then(function(d){if(my!==S.seq)return;S.items=d.messages||[];S.total=d.total||0;S.loading=false;S.failed=false;var ok={};S.items.forEach(function(m){ok[m.id]=1});Object.keys(S.sel).forEach(function(k){if(!ok[k])delete S.sel[k]});drawList();drawHead()}).catch(function(){if(my!==S.seq)return;S.loading=false;S.failed=true;drawList()}).then(loadCounts)}
function cnt(k){var c=S.counts&&S.counts.folders[k];return c?c:{total:0,unread:0}}
function drawNav(){var h='';VIEWS.forEach(function(v){var c=cnt(v[0]);if(v[0]==='scheduled'&&!c.total)return;var n=(v[0]==='inbox'||v[0]==='spam')?c.unread:(v[0]==='drafts'||v[0]==='starred'||v[0]==='snoozed')?c.total:0;
 h+='<a class="ni'+(S.view===v[0]&&!S.q?' on':'')+'" data-v="'+v[0]+'" href="#'+v[0]+'">'+ico(v[2])+'<span class=nl>'+v[1]+'</span>'+(n?'<span class=nc>'+n+'</span>':'')+'</a>'});
 h+='<div class=nh><span>Folders</span><button id=nf title="New folder" aria-label="New folder">'+ico('M8 3v10M3 8h10',14)+'</button></div>';
 S.folders.forEach(function(f){var c=S.counts&&S.counts.customFolders[f.id];h+='<a class="ni'+(S.view==='f:'+f.id&&!S.q?' on':'')+'" data-v="f:'+E(f.id)+'" href="#f:'+E(f.id)+'">'+ico(IC.folder)+'<span class=nl>'+E(f.name)+'</span>'+(c&&c.unread?'<span class=nc>'+c.unread+'</span>':'')+'<button class=fx data-fx="'+E(f.id)+'" title="Folder options" aria-label="Folder options">'+ico('M3 8h.01M8 8h.01M13 8h.01',14)+'</button></a>'});
 if(!S.folders.length)h+='<p class=nm>No folders yet</p>';
 $('#nav').innerHTML=h}
function drawHead(){var sel=Object.keys(S.sel),all=S.items.length&&sel.length===S.items.length;
 var h='<label class=cbw><input type=checkbox id=sa '+(all?'checked':'')+' aria-label="Select all"></label>';
 if(sel.length){h+='<b class=hc>'+sel.length+' selected</b><div class=hb>'+bulkBtns()+'</div>'}
 else{h+='<h1 class=ht>'+E(title())+'</h1><span class=hn>'+(S.loading?'':S.total+' '+(S.total===1?'conversation':'conversations'))+'</span><div class=hb><button class="ib'+(S.unread?' on':'')+'" id=fu title="Unread only" aria-label="Unread only" aria-pressed='+(S.unread?'true':'false')+'>'+ico('M2 3.500h12M4.500 8h7M6.500 12.500h3')+'</button><button class=ib id=fr title="Refresh" aria-label="Refresh">'+ico(IC.refresh)+'</button>'+((S.view==='trash'||S.view==='spam')&&S.items.length?'<button class="btn dg" id=fe>Empty '+S.view+'</button>':'')+'</div>'}
 $('#head').innerHTML=h}
function bulkBtns(){var v=S.view,b='';var B=function(a,i,t){return '<button class=ib data-b="'+a+'" title="'+t+'" aria-label="'+t+'">'+ico(i)+'</button>'};
 if(v==='trash'||v==='spam'||v==='drafts'){b+=B('delete',IC.del,'Delete forever');if(v!=='drafts')b+=B('inbox',IC.inbox,'Move to inbox')}else{if(v!=='archived')b+=B('archive',IC.arch,'Archive');b+=B('trash',IC.trash,'Move to trash');if(v!=='spam'&&v!=='sent')b+=B('spam',IC.spam,'Report spam');b+=B('read',IC.read,'Mark read')+B('unread',IC.unread,'Mark unread')+B('snooze',IC.snooze,'Snooze')+B('folder',IC.folder,'Move to folder')}return b}
function drawList(){var w=$('#rows');if(S.loading&&!S.items.length){var sk='';for(var i=0;i<7;i++)sk+='<div class="row sk"><i class=skl style="width:16px;height:16px"></i><i class=skl style="width:16px;height:16px"></i><div><i class=skl style="width:'+(20+i*4)+'%;height:12px"></i><i class=skl style="width:'+(50+i*3)+'%;height:10px;margin-top:8px"></i></div></div>';w.innerHTML=sk;return}
 if(S.failed){w.innerHTML='<p class=er role=alert>Could not load messages. <button class=lk id=rt>Try again</button></p>';return}
 if(!S.items.length){var em={inbox:'No emails',starred:'No starred emails',snoozed:'No snoozed emails',sent:'No sent emails',scheduled:'No scheduled emails',drafts:'No drafts',archived:'No archived emails',spam:'No spam',trash:'Trash is empty'};w.innerHTML='<div class=emp>'+ico(IC.inbox,34)+'<p>'+(S.q?'No messages match your search':S.unread?'No unread emails':(em[S.view]||'No emails'))+'</p></div>';return}
 var out=S.view==='sent'||S.view==='drafts'||S.view==='scheduled';
 w.innerHTML=S.items.map(function(m,i){var un=!m.read&&m.direction==='inbound'||(m.threadUnread>0&&m.direction==='inbound'),nm=out?('To: '+(m.toContactName||m.toAddr)):(m.fromContactName||addrOf(m.fromAddr));if(S.view==='drafts'&&!m.toAddr)nm='(no recipient)';
  return '<div class="row'+(un?' un':'')+(S.open===m.id?' act':'')+(S.focus===i?' fc':'')+'" role=listitem data-id="'+E(m.id)+'" data-i='+i+'><label class=cbw><input type=checkbox data-ck '+(S.sel[m.id]?'checked':'')+' aria-label="Select"></label><button class="st'+(m.starred?' on':'')+'" data-star title="'+(m.starred?'Unstar':'Star')+'" aria-label="'+(m.starred?'Unstar':'Star')+'">'+ico(IC.star,17)+'</button><div class=rb><span class=rf>'+E(nm)+(m.threadCount>1?'<i class=tc>'+m.threadCount+'</i>':'')+'</span><span class=rs><b>'+E(m.subject||'(no subject)')+'</b><span class=rp> - '+E(m.snippet)+'</span></span><span class=rd>'+E(m.scheduledAt?'Sends '+when(m.scheduledAt):m.snoozedUntil&&S.view==='snoozed'?'Until '+when(m.snoozedUntil):when(m.createdAt))+'</span></div><div class=ra>'+rowBtns(m)+'</div></div>'}).join('')}
function rowBtns(m){var v=S.view,B=function(a,i,t){return '<button class=ib data-r="'+a+'" title="'+t+'" aria-label="'+t+'">'+ico(i)+'</button>'};if(v==='trash'||v==='spam'||v==='drafts')return B('delete',IC.del,'Delete forever');return (v!=='archived'?B('archive',IC.arch,'Archive'):'')+B('trash',IC.trash,'Trash')+B(m.read?'unread':'read',m.read?IC.unread:IC.read,m.read?'Mark unread':'Mark read')+B('snooze',IC.snooze,'Snooze')}
function ids(m){return m.threadMessageIds&&m.threadMessageIds.length?m.threadMessageIds:[m.id]}
function selIds(){var o=[];S.items.forEach(function(m){if(S.sel[m.id])o=o.concat(ids(m))});return o}
function act(action,idl,extra,label){var body={action:action,messageIds:idl};for(var k in extra)body[k]=extra[k];
 return apiJ('POST','/api/messages/actions',body).then(function(r){var tok=r.undoToken;toast(label||('Done'),tok?function(){apiJ('POST','/api/messages/actions',{op:'undo',token:tok}).then(function(){toast('Undone');load(true);if(S.open)openMsg(S.open,true)}).catch(function(e){toast(e.message,0,1)})}:null);if(S.open&&idl.length&&['archive','trash','spam','inbox','folder'].indexOf(action)>-1){closeReader()}S.sel={};return load(true)}).catch(function(e){toast(e.message,0,1)})}
var MENU=null;function closeMenu(){if(MENU){MENU.remove();MENU=null}}
function menu(anchor,html){closeMenu();var d=document.createElement('div');d.className='menu';d.innerHTML=html;document.body.appendChild(d);var r=anchor.getBoundingClientRect(),w=d.offsetWidth,h=d.offsetHeight;d.style.left=Math.max(8,Math.min(r.left,innerWidth-w-8))+'px';d.style.top=(r.bottom+h+12>innerHeight?Math.max(8,r.top-h-4):r.bottom+4)+'px';MENU=d;return d}
function snoozeMenu(anchor,done){var n=new Date(),t8=function(d){d.setHours(8,0,0,0);return d},tm=t8(new Date(n.getTime()+864e5)),later=new Date(n.getTime()+3*36e5),wk=t8(new Date(n.getTime()+((6-n.getDay()+7)%7||7)*864e5)),nx=t8(new Date(n.getTime()+((8-n.getDay())%7||7)*864e5));
 var opts=[['Later today',later],['Tomorrow',tm],['This weekend',wk],['Next week',nx]];
 var d=menu(anchor,'<p class=mh>Snooze until</p>'+opts.map(function(o,i){return '<button data-o='+i+'><span>'+o[0]+'</span><i>'+when(o[1])+'</i></button>'}).join('')+'<div class=mc><input type=datetime-local id=sdt aria-label="Pick date and time"><button class=btn id=sgo>Set</button></div>');
 d.addEventListener('click',function(e){var b=e.target.closest('[data-o]');if(b){closeMenu();done(opts[b.getAttribute('data-o')][1])}if(e.target.id==='sgo'){var v=$('#sdt').value;if(!v)return;var dt=new Date(v);if(!(dt>new Date())){toast('Pick a future time',0,1);return}closeMenu();done(dt)}})}
function folderMenu(anchor,done){var d=menu(anchor,'<p class=mh>Move to</p>'+(S.folders.length?S.folders.map(function(f){return '<button data-f="'+E(f.id)+'">'+ico(IC.folder)+'<span>'+E(f.name)+'</span></button>'}).join(''):'<p class=nm>No folders yet</p>')+'<button data-new>+ New folder</button>');
 d.addEventListener('click',function(e){var b=e.target.closest('[data-f]');if(b){closeMenu();done(b.getAttribute('data-f'))}else if(e.target.closest('[data-new]')){closeMenu();folderDlg(null)}})}
var DLG=null;function closeDlg(){if(DLG){DLG.remove();DLG=null}}
function dlg(html){closeDlg();var d=document.createElement('div');d.className='dwrap';d.innerHTML='<div class=dbox>'+html+'</div>';d.addEventListener('mousedown',function(e){if(e.target===d)closeDlg()});document.body.appendChild(d);DLG=d;return d}
function folderDlg(f){var d=dlg('<h2 class=dtt>'+(f?'Rename folder':'New folder')+'</h2><form id=ff><label for=fn>Name</label><input class=inp id=fn maxlength=60 value="'+E(f?f.name:'')+'"><p class=fe id=fer></p><div class=drow><button type=button class="btn g" id=fc>Cancel</button><button class=btn id=fo>'+(f?'Save':'Create')+'</button></div></form>');
 var i=d.querySelector('#fn');i.focus();i.select();d.querySelector('#fc').onclick=closeDlg;
 d.querySelector('#ff').onsubmit=function(e){e.preventDefault();var n=i.value.trim();if(!n){d.querySelector('#fer').textContent='Enter a name';return}
  apiJ(f?'PATCH':'POST',f?'/api/folders/'+esc(f.id):'/api/folders',{name:n}).then(function(r){closeDlg();toast(f?'Folder renamed':'Folder created');loadFolders();if(!f&&r.folder){go('f:'+r.folder.id)}}).catch(function(x){d.querySelector('#fer').textContent=x.message})}}
function go(v){S.view=v;S.q='';$('#q').value='';S.open=null;S.thread=null;S.sel={};S.focus=-1;if(location.hash!=='#'+v)history.replaceState(null,'','#'+v);document.body.classList.remove('ro');drawNav();drawReader();load()}
function closeReader(){S.open=null;S.thread=null;document.body.classList.remove('ro');drawReader();drawList()}
function openMsg(id,silent){var m=S.items.filter(function(x){return x.id===id})[0];if(S.view==='drafts'&&m){return editDraft(id)}
 S.open=id;document.body.classList.add('ro');if(!silent){S.thread=null;drawReader()}drawList();
 apiJ('GET','/api/messages/'+esc(id)+'/thread').then(function(d){if(S.open!==id)return;S.thread=d.messages||[];drawReader();var un=S.thread.filter(function(x){return !x.read&&x.direction==='inbound'}).map(function(x){return x.id});
  if(un.length)apiJ('POST','/api/messages/actions',{action:'read',messageIds:un}).then(function(){load(true)}).catch(function(){})}).catch(function(e){if(S.open===id){S.thread=[];drawReader(e.message)}})}
var LINK=/(https?:\/\/[^\s<>"')]+)/g;
function bodyHtml(m){var t=E(m.textBody||'');return t.replace(LINK,function(u){return '<a href="'+u+'" target=_blank rel="noopener noreferrer nofollow">'+u+'</a>'})}
function frameDoc(m){var allow=S.imgs[m.id]||(window.INB&&INB.remote==='allow');return '<!doctype html><meta charset=utf-8><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: '+(allow?'https: http:':'')+'; style-src \'unsafe-inline\'"><base target=_blank><style>body{margin:0;font:14px/1.5 system-ui,sans-serif;color:#171717;word-wrap:break-word}img{max-width:100%;height:auto}a{color:#2563eb}blockquote{margin:0 0 0 8px;padding-left:12px;border-left:2px solid #e5e7eb;color:#525252}</style>'+m.htmlBody}
function msgCard(m,last,i){var nm=m.fromContactName||addrOf(m.fromAddr),open=last||m._open;
 var h='<article class="mc'+(open?' op':'')+'" data-mi='+i+'><header class=mh2 data-tg>'+avatar(nm,m.fromAddr)+'<div class=mw><p class=mn><b>'+E(nm)+'</b> <span class=ma>&lt;'+E(addrOf(m.fromAddr))+'&gt;</span></p><p class=mt>'+(open?'to '+E(m.toAddr||'')+(m.ccAddr?', cc '+E(m.ccAddr):''):E(m.snippet))+'</p></div><time class=md title="'+E(full(m.createdAt))+'">'+E(when(m.createdAt))+'</time></header>';
 if(open){if(m.htmlBody){var remote=/<img[^>]+src=["']?https?:/i.test(m.htmlBody);h+=(remote&&!S.imgs[m.id]&&!(window.INB&&INB.remote==='allow')?'<div class=rim>Remote images are blocked to protect your privacy. <button class=lk data-img="'+E(m.id)+'">Load images</button></div>':'')+'<iframe class=mf sandbox="allow-popups allow-popups-to-escape-sandbox" srcdoc="'+E(frameDoc(m))+'" onload="try{this.style.height=(this.contentDocument.documentElement.scrollHeight+6)+\'px\'}catch(e){}"></iframe>'}else h+='<div class=mb>'+bodyHtml(m)+'</div>'}
 return h+'</article>'}
function drawReader(err){var r=$('#reader');if(!S.open){r.innerHTML='<div class=emp>'+ico(IC.inbox,40)+'<p>Select a message to read</p></div>';return}
 var m=S.items.filter(function(x){return x.id===S.open})[0],t=S.thread;var subj=(t&&t.length?t[t.length-1].subject:m&&m.subject)||'(no subject)';var last=t&&t.length?t[t.length-1]:null;
 var B=function(a,i,tt){return '<button class=ib data-t="'+a+'" title="'+tt+'" aria-label="'+tt+'">'+ico(i)+'</button>'};
 var tb='<div class=rtb><button class="ib rbk" data-t=back title="Back" aria-label="Back">'+ico(IC.back)+'</button>'+(S.view==='trash'||S.view==='spam'?B('delete',IC.del,'Delete forever')+B('inbox',IC.inbox,'Move to inbox'):(S.view!=='archived'?B('archive',IC.arch,'Archive'):B('inbox',IC.inbox,'Move to inbox'))+B('trash',IC.trash,'Trash')+B('spam',IC.spam,'Report spam')+B('unread',IC.unread,'Mark unread')+B('snooze',IC.snooze,'Snooze')+B('folder',IC.folder,'Move to folder'))+'</div>';
 var h=tb+'<div class=rsc><h2 class=rsj>'+E(subj)+'</h2>';
 if(err)h+='<p class=er role=alert>'+E(err)+'</p>';
 else if(!t)h+='<div class=mc><i class=skl style="width:40%;height:14px"></i><i class=skl style="width:90%;height:10px;margin-top:12px"></i><i class=skl style="width:80%;height:10px;margin-top:8px"></i></div>';
 else{h+=t.map(function(x,i){return msgCard(x,i===t.length-1,i)}).join('');
  if(last)h+='<div class=rr><button class=btn data-t=reply>'+ico(IC.reply)+' Reply</button><button class="btn g" data-t=fwd>'+ico(IC.fwd)+' Forward</button></div>'}
 r.innerHTML=h+'</div>'}
function quote(m){return '\n\nOn '+full(m.createdAt)+', '+(m.fromContactName||addrOf(m.fromAddr))+' wrote:\n'+String(m.textBody||'').split('\n').map(function(l){return '> '+l}).join('\n')}
var CMP=null;
var CMP=null,SENDT=null,CT=[];fetch('/api/mail/prefs').then(function(r){return r.json()}).then(function(r){window.SIG=r.signature||'';window.INB=r.inbox||{};document.body.classList.toggle('cd',INB.density==='compact');if(INB.theme)document.documentElement.dataset.theme=INB.theme}).catch(function(){});
var EMRE=/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
function loadContacts(){if(window.CTL)return;window.CTL=[];fetch('/api/contacts?limit=500',{headers:{'x-contact-v2':'1'}}).then(function(r){return r.json()}).then(function(r){var a=Array.isArray(r)?r:(r.contacts||r.items||[]);window.CTL=a.filter(function(x){return x&&x.email}).map(function(x){return {e:String(x.email).toLowerCase(),n:x.displayName||x.name||''}})}).catch(function(){})}
function chipParse(str){return String(str||'').split(/[,;\n]/).map(function(x){var m=x.match(/<([^>]+)>/);return (m?m[1]:x).trim().toLowerCase()}).filter(Boolean)}
function rowOf(k){return $('#cm-'+k)}
function drawChips(k){var w=rowOf(k),inp=w.querySelector('input');Array.prototype.slice.call(w.querySelectorAll('.chip')).forEach(function(c){c.remove()});CMP.r[k].forEach(function(a,i){var c=document.createElement('span');c.className='chip'+(EMRE.test(a)?'':' bad');c.innerHTML='<span>'+E(a)+'</span><button data-k='+k+' data-i='+i+' aria-label="Remove '+E(a)+'">&#x2715;</button>';w.insertBefore(c,inp)})}
function addRcpt(k,str){var added=false;chipParse(str).forEach(function(a){if(CMP.r[k].indexOf(a)<0){CMP.r[k].push(a);added=true}});drawChips(k);if(added)cmpDirty()}
function flushRcpt(k){var inp=rowOf(k).querySelector('input');if(inp.value.trim()){addRcpt(k,inp.value);inp.value=''}}
function suggest(k){var inp=rowOf(k).querySelector('input'),q=inp.value.trim().toLowerCase(),box=$('#sg');if(!q||!window.CTL){box.className='';return}
 var m=window.CTL.filter(function(c){return CMP.r[k].indexOf(c.e)<0&&(c.e.indexOf(q)>=0||c.n.toLowerCase().indexOf(q)>=0)}).slice(0,6);if(!m.length){box.className='';return}
 box.innerHTML=m.map(function(c,i){return '<div class="sgi'+(i?'':' on')+'" data-e="'+E(c.e)+'" data-k='+k+'><b>'+E(c.n||c.e)+'</b>'+(c.n?'<span>'+E(c.e)+'</span>':'')+'</div>'}).join('');var r=inp.getBoundingClientRect();box.style.left=Math.max(8,r.left)+'px';box.style.top=(r.bottom+4)+'px';box.className='on'}
function cleanHtml(h){var d=document.createElement('div');d.innerHTML=h;var OK={B:1,STRONG:1,I:1,EM:1,U:1,A:1,UL:1,OL:1,LI:1,BR:1,DIV:1,P:1,BLOCKQUOTE:1};
 (function walk(n){Array.prototype.slice.call(n.childNodes).forEach(function(c){if(c.nodeType===3)return;if(c.nodeType!==1){c.remove();return}
  walk(c);if(!OK[c.tagName]){while(c.firstChild)n.insertBefore(c.firstChild,c);c.remove();return}
  var href=c.tagName==='A'?c.getAttribute('href'):null;Array.prototype.slice.call(c.attributes).forEach(function(a){c.removeAttribute(a.name)});
  if(c.tagName==='A'){if(href&&/^(https?:|mailto:)/i.test(href)){c.setAttribute('href',href);c.setAttribute('rel','noopener noreferrer');c.setAttribute('target','_blank')}else{while(c.firstChild)n.insertBefore(c.firstChild,c);c.remove()}}})})(d);return d.innerHTML}
function textOf(el){var c=el.cloneNode(true);Array.prototype.slice.call(c.querySelectorAll('br')).forEach(function(b){b.replaceWith('\n')});Array.prototype.slice.call(c.querySelectorAll('div,p,li,blockquote')).forEach(function(b){b.insertAdjacentText('beforebegin','\n')});Array.prototype.slice.call(c.querySelectorAll('a')).forEach(function(a){var h=a.getAttribute('href');if(h&&a.textContent.trim()!==h)a.insertAdjacentText('beforeend',' ('+h+')')});return c.textContent.replace(/\n{3,}/g,'\n\n').replace(/^\n+/,'').trim()}
function plainToHtml(t){return E(t).replace(/\n/g,'<br>')}
function cmpState(){flushRcpt('to');flushRcpt('cc');flushRcpt('bcc');var ed=$('#cb');return {to:CMP.r.to.join(', '),cc:CMP.r.cc.join(', '),bcc:CMP.r.bcc.join(', '),subject:$('#cs').value,body:textOf(ed),html:cleanHtml(ed.innerHTML),threadId:CMP.thread}}
function cmpEmpty(st){return !st.to&&!st.cc&&!st.bcc&&!st.subject&&!st.body}
function cmpDirty(){if(!CMP)return;clearTimeout(CMP.t);$('#cst').textContent='';CMP.t=setTimeout(saveDraft,1500)}
function composer(v){v=v||{};if(CMP&&!cmpEmpty(cmpState())&&!confirm('Discard the message you are writing?'))return;if(CMP)clearTimeout(CMP.t);
 CMP={draft:v.draft||null,thread:v.thread||null,t:null,r:{to:[],cc:[],bcc:[]}};loadContacts();var c=$('#cmp');c.classList.add('on');c.classList.remove('min');['to','cc','bcc'].forEach(function(k){rowOf(k).querySelector('input').value=''});
 $('#cm-cc').hidden=!v.cc;$('#cm-bcc').hidden=!v.bcc;$('#cst').textContent='';
 addRcpt('to',v.to||'');addRcpt('cc',v.cc||'');addRcpt('bcc',v.bcc||'');$('#cs').value=v.subject||'';$('#cb').innerHTML=v.html?cleanHtml(v.html):plainToHtml(v.body||'')+((!v.draft&&window.SIG)?'<br><br>-- <br>'+plainToHtml(window.SIG):'');
 if(!v.to)rowOf('to').querySelector('input').focus();else{$('#cb').focus();var s=window.getSelection(),r=document.createRange();r.setStart($('#cb'),0);r.collapse(true);s.removeAllRanges();s.addRange(r)}}
function composeClose(){if(CMP)clearTimeout(CMP.t);CMP=null;$('#cmp').classList.remove('on');$('#sg').className='';$('#schm').className='';$('#tpm').className=''}
function saveDraft(){if(!CMP)return Promise.resolve();var b=cmpState();if(cmpEmpty(b))return Promise.resolve();
 var p=CMP.draft?apiJ('PATCH','/api/drafts/'+esc(CMP.draft),b):apiJ('POST','/api/drafts',b);return p.then(function(r){if(CMP&&r.draft)CMP.draft=r.draft.id;$('#cst').textContent='Draft saved';if(S.view==='drafts')load(true);else loadCounts()}).catch(function(){$('#cst').textContent='Could not save draft'})}
function editDraft(id){apiJ('GET','/api/drafts/'+esc(id)).then(function(r){var d=r.draft;if(CMP){clearTimeout(CMP.t);CMP=null}composer({draft:d.id,thread:d.threadId,to:d.toAddr,cc:d.ccAddr,bcc:d.bccAddr,subject:d.subject,body:d.textBody,html:d.htmlBody})}).catch(function(e){toast(e.message,0,1)})}
function fmtWhen(t){var d=new Date(t);return d.toLocaleString(undefined,{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}
function finishSend(payload,draftId,when){apiJ('POST','/api/mail',payload).then(function(r){SENDT=null;if(draftId)apiJ('DELETE','/api/drafts/'+esc(draftId)).catch(function(){});
  if(r.status==='scheduled'){var id=r.id;toast('Scheduled for '+fmtWhen(r.scheduledAt),function(){apiJ('POST','/api/messages/actions',{action:'trash',messageIds:[id]}).then(function(){toast('Schedule cancelled');loadCounts();load(true)})})}
  else toast(r.status==='sent'?'Message sent':r.status==='partial'?'Sent to some recipients; Bcc delivery failed for others':r.status==='needs_signin'?'Not sent: sign out and in once to enable sending':'Send failed, kept in Sent',0,r.status!=='sent'&&r.status!=='scheduled');loadCounts();load(true)}).catch(function(e){SENDT=null;toast('Not sent: '+e.message,0,1);if(!CMP)composer(payload.restore)})}
function send(at){if(!CMP)return;var st=cmpState();if(!st.to){toast('Add a recipient',0,1);return}
 var all=chipParse(st.to+','+st.cc+','+st.bcc);var bad=all.filter(function(a){return !EMRE.test(a)});if(bad.length){toast('Fix the address: '+bad[0],0,1);return}
 if(!st.subject&&!st.body&&!confirm('Send this message with no subject and no text?'))return;
 var payload={to:st.to,cc:st.cc,bcc:st.bcc,subject:st.subject,body:st.body,html:st.html,thread:CMP.thread};var did=CMP.draft;if(at)payload.scheduledAt=at;
 var restore={to:st.to,cc:st.cc,bcc:st.bcc,subject:st.subject,html:st.html,body:st.body,thread:CMP.thread,draft:did};
 composeClose();
 if(at){finishSend(payload,did);return}
 var tm=setTimeout(function(){$('#toast').className='';finishSend(payload,did)},8000);SENDT=tm;
 toast('Sending...',function(){clearTimeout(tm);SENDT=null;composer(restore);toast('Send cancelled')});$('#toast').classList.add('on');clearTimeout(toastT);toastT=setTimeout(function(){},0)}
window.addEventListener('beforeunload',function(e){if(SENDT){e.preventDefault();e.returnValue=''}});
function schedMenu(){var m=$('#schm'),n=new Date(),opts=[],t=new Date(n);t.setDate(t.getDate()+1);t.setHours(8,0,0,0);opts.push(['Tomorrow morning',new Date(t)]);t.setHours(13,0,0,0);opts.push(['Tomorrow afternoon',new Date(t)]);
 var mo=new Date(n);mo.setDate(mo.getDate()+((8-mo.getDay())%7||7));mo.setHours(8,0,0,0);opts.push(['Monday morning',mo]);
 m.innerHTML='<div class=mh>Schedule send</div>'+opts.map(function(o,i){return '<button data-at="'+o[1].getTime()+'"><span>'+o[0]+'</span><small>'+E(fmtWhen(o[1]))+'</small></button>'}).join('')+'<div class=pmc><label>Pick date and time</label><input type=datetime-local id=schc><button class=btn id=schg>Schedule</button></div>';m.className=m.className==='on'?'':'on'}
function tplMenu(){var m=$('#tpm');if(m.className==='on'){m.className='';return}m.innerHTML='<div class=mh>Templates</div><div class=me>Loading...</div>';m.className='on';
 apiJ('GET','/api/templates').then(function(r){var a=r.templates||[];m.innerHTML='<div class=mh>Templates</div>'+(a.length?a.map(function(t){return '<button data-t="'+E(t.id)+'"><span>'+E(t.name)+'</span></button>'}).join(''):'<div class=me>No templates yet</div>')+'<button id=tpsv class=sv>Save this message as template</button>';window.TPL=a})}
function fmt(cmd,val){$('#cb').focus();document.execCommand(cmd,false,val||null);cmpDirty()}
function pick(){var m=S.items.filter(function(x){return x.id===S.open})[0];return m}
document.addEventListener('click',function(e){var t=e.target;if(MENU&&!t.closest('.menu'))closeMenu();
 var nv=t.closest('.ni');if(nv&&!t.closest('.fx')){e.preventDefault();go(nv.getAttribute('data-v'));return}
 var fx=t.closest('.fx');if(fx){e.preventDefault();e.stopPropagation();var fid=fx.getAttribute('data-fx'),f=S.folders.filter(function(x){return x.id===fid})[0];var d=menu(fx,'<button data-fr>Rename</button><button data-fd class=dgt>Delete folder</button>');d.addEventListener('click',function(ev){if(ev.target.closest('[data-fr]')){closeMenu();folderDlg(f)}else if(ev.target.closest('[data-fd]')){closeMenu();if(confirm('Delete folder "'+f.name+'"? Messages move back to the inbox.'))apiJ('DELETE','/api/folders/'+esc(fid)).then(function(){toast('Folder deleted');if(S.view==='f:'+fid)go('inbox');loadFolders();load(true)}).catch(function(x){toast(x.message,0,1)})}});return}
 if(t.closest('#nf')){folderDlg(null);return}
 if(t.id==='fu'||t.closest('#fu')){S.unread=!S.unread;load();return}
 if(t.closest('#fr')){load();loadFolders();return}
 if(t.id==='rt'){load();return}
 if(t.closest('#fe')){if(confirm('Permanently delete every message in '+S.view+'? This cannot be undone.'))apiJ('POST','/api/messages/empty',{folder:S.view}).then(function(r){toast('Deleted '+r.deleted+' messages');load()}).catch(function(x){toast(x.message,0,1)});return}
 if(t.id==='sa'){S.sel={};if(t.checked)S.items.forEach(function(m){S.sel[m.id]=1});drawHead();drawList();return}
 var bb=t.closest('[data-b]');if(bb){var a=bb.getAttribute('data-b'),l=selIds();if(!l.length)return;
  if(a==='snooze')snoozeMenu(bb,function(d){act('snooze',l,{snoozedUntil:d.toISOString()},'Snoozed until '+when(d))});
  else if(a==='folder')folderMenu(bb,function(f){act('folder',l,{folderId:f},'Moved to folder')});
  else if(a==='delete'){if(confirm('Permanently delete '+l.length+' message(s)?'))apiJ('POST','/api/messages/bulk',{action:'delete',messageIds:l}).then(function(){S.sel={};toast('Deleted forever');load()}).catch(function(x){toast(x.message,0,1)})}
  else act(a,l,{},{archive:'Archived',trash:'Moved to trash',spam:'Reported as spam',read:'Marked read',unread:'Marked unread',inbox:'Moved to inbox'}[a]);return}
 var row=t.closest('.row[data-id]');
 if(row){var id=row.getAttribute('data-id'),m=S.items.filter(function(x){return x.id===id})[0];if(!m)return;
  if(t.closest('[data-ck]')){if(t.checked)S.sel[id]=1;else delete S.sel[id];drawHead();return}
  if(t.closest('[data-star]')){act(m.starred?'unstar':'star',ids(m),{},m.starred?'Star removed':'Starred');return}
  var rb=t.closest('[data-r]');if(rb){var a2=rb.getAttribute('data-r');
   if(a2==='snooze')snoozeMenu(rb,function(d){act('snooze',ids(m),{snoozedUntil:d.toISOString()},'Snoozed until '+when(d))});
   else if(a2==='delete'){if(confirm('Permanently delete this message?'))apiJ('POST','/api/messages/bulk',{action:'delete',messageIds:ids(m)}).then(function(){toast('Deleted forever');load()}).catch(function(x){toast(x.message,0,1)})}
   else act(a2,ids(m),{},{archive:'Archived',trash:'Moved to trash',read:'Marked read',unread:'Marked unread'}[a2]);return}
  if(t.closest('.cbw'))return;S.focus=+row.getAttribute('data-i');openMsg(id);return}
 var tb=t.closest('[data-t]');if(tb){var a3=tb.getAttribute('data-t'),cur=pick(),th=S.thread||[],lastm=th[th.length-1],idl=cur?ids(cur):[S.open];
  if(a3==='back')closeReader();
  else if(a3==='snooze')snoozeMenu(tb,function(d){act('snooze',idl,{snoozedUntil:d.toISOString()},'Snoozed until '+when(d))});
  else if(a3==='folder')folderMenu(tb,function(f){act('folder',idl,{folderId:f},'Moved to folder')});
  else if(a3==='delete'){if(confirm('Permanently delete this conversation?'))apiJ('POST','/api/messages/bulk',{action:'delete',messageIds:idl}).then(function(){toast('Deleted forever');closeReader();load()}).catch(function(x){toast(x.message,0,1)})}
  else if(a3==='reply'&&lastm){var rt=lastm.direction==='outbound'?lastm.toAddr:addrOf(lastm.fromAddr);composer({to:rt,subject:/^re:/i.test(lastm.subject)?lastm.subject:'Re: '+lastm.subject,thread:lastm.threadId,body:quote(lastm)})}
  else if(a3==='fwd'&&lastm)composer({to:'',subject:/^fwd?:/i.test(lastm.subject)?lastm.subject:'Fwd: '+lastm.subject,body:'\n\n---------- Forwarded message ----------\nFrom: '+lastm.fromAddr+'\nTo: '+lastm.toAddr+'\nSubject: '+lastm.subject+'\n\n'+(lastm.textBody||'')})
  else act(a3==='unread'?'unread':a3,idl,{},{archive:'Archived',trash:'Moved to trash',spam:'Reported as spam',unread:'Marked unread',inbox:'Moved to inbox'}[a3]);return}
 var im=t.closest('[data-img]');if(im){S.imgs[im.getAttribute('data-img')]=1;drawReader();return}
 var tg=t.closest('[data-tg]');if(tg&&S.thread){var i=+tg.parentNode.getAttribute('data-mi');if(i<S.thread.length-1){S.thread[i]._open=!S.thread[i]._open;drawReader()}return}
 if(!t.closest('#schm,#sch'))$('#schm').className='';if(!t.closest('#tpm,#tpb'))$('#tpm').className='';if(!t.closest('#sg,#cmp input'))$('#sg').className='';
 if(t.closest('#cl')){composer();return}if(t.closest('#snd')){send();return}
 var tg=t.closest('[data-at]');if(tg&&t.closest('#schm')){send(Number(tg.dataset.at));return}
 if(t.closest('#schg')){var v=$('#schc').value;if(!v){toast('Pick a date and time',0,1);return}send(new Date(v).getTime());return}
 if(t.closest('#sch')){schedMenu();return}if(t.closest('#tpb')){tplMenu();return}
 var tt=t.closest('[data-t]');if(tt&&t.closest('#tpm')){var tp=(window.TPL||[]).filter(function(x){return x.id===tt.dataset.t})[0];if(tp){if(tp.subject&&!$('#cs').value)$('#cs').value=tp.subject;$('#cb').innerHTML+=(textOf($('#cb'))?'<br>':'')+plainToHtml(tp.body);cmpDirty()}$('#tpm').className='';return}
 if(t.closest('#tpsv')){var sb=cmpState(),nm=prompt('Template name',sb.subject||'');if(nm)apiJ('POST','/api/templates',{name:nm,subject:sb.subject,body:sb.body}).then(function(){toast('Template saved')}).catch(function(e){toast(e.message,0,1)});$('#tpm').className='';return}
 var x=t.closest('.chip button');if(x){CMP.r[x.dataset.k].splice(Number(x.dataset.i),1);drawChips(x.dataset.k);cmpDirty();return}
 var si=t.closest('.sgi');if(si){addRcpt(si.dataset.k,si.dataset.e);var ii=rowOf(si.dataset.k).querySelector('input');ii.value='';ii.focus();$('#sg').className='';return}
 if(t.closest('#cmcc')){$('#cm-cc').hidden=false;rowOf('cc').querySelector('input').focus();return}if(t.closest('#cmbc')){$('#cm-bcc').hidden=false;rowOf('bcc').querySelector('input').focus();return}
 if(t.closest('#cfs')){$('#cmp').classList.toggle('big');return}
 var fb=t.closest('[data-f]');if(fb){if(fb.dataset.f==='link'){var u=prompt('Link address (https://...)');if(u&&/^(https?:|mailto:)/i.test(u))fmt('createLink',u)}else fmt(fb.dataset.f);return}
 var rw=t.closest('.crow');if(rw&&!t.closest('input')&&!t.closest('.chip')){var ri=rw.querySelector('input');if(ri)ri.focus()}
 if(t.closest('#dsc')){var dd=CMP&&CMP.draft;if(dd)apiJ('DELETE','/api/drafts/'+esc(dd)).then(function(){loadCounts();if(S.view==='drafts')load(true)}).catch(function(){});composeClose();return}
 if(t.closest('#cmm')){$('#cmp').classList.toggle('min');return}if(t.closest('#cmn')){if(CMP){var q=cmpState();if(!cmpEmpty(q)){saveDraft().then(function(){toast('Draft saved')})}}composeClose();return}});
document.addEventListener('input',function(e){if(e.target.closest('#cmp')&&CMP){var k=e.target.closest('.crow');if(k&&e.target.tagName==='INPUT'&&k.id!=='cm-s'){var kk=k.id.slice(3);if(/[,;]\s*$/.test(e.target.value)){addRcpt(kk,e.target.value);e.target.value=''}suggest(kk)}cmpDirty()}});
document.addEventListener('keydown',function(e){if(!CMP||!e.target.closest('#cmp'))return;var k=e.key;
 if((e.metaKey||e.ctrlKey)&&k==='Enter'){e.preventDefault();send();return}
 if(e.target.closest('.crow')&&e.target.tagName==='INPUT'&&e.target.id!=='cs'){var kk=e.target.closest('.crow').id.slice(3),sg=$('#sg');
  if((k==='Enter'||k==='Tab')&&sg.className==='on'){var on=sg.querySelector('.sgi.on');if(on){e.preventDefault();addRcpt(kk,on.dataset.e);e.target.value='';sg.className='';return}}
  if(k==='ArrowDown'||k==='ArrowUp'){var its=Array.prototype.slice.call(sg.querySelectorAll('.sgi')),ci=its.findIndex(function(x){return x.classList.contains('on')});if(its.length){e.preventDefault();its.forEach(function(x){x.classList.remove('on')});its[(ci+(k==='ArrowDown'?1:-1)+its.length)%its.length].classList.add('on')}return}
  if(k==='Enter'||k===' '&&EMRE.test(e.target.value.trim())){if(e.target.value.trim()){e.preventDefault();addRcpt(kk,e.target.value);e.target.value=''}return}
  if(k==='Backspace'&&!e.target.value&&CMP.r[kk].length){CMP.r[kk].pop();drawChips(kk);cmpDirty()}}
 if(k==='Escape'){$('#sg').className=''}
 if((e.metaKey||e.ctrlKey)&&e.target.id==='cb'){var m={b:'bold',i:'italic',u:'underline'}[k.toLowerCase()];if(m){e.preventDefault();fmt(m)}}});
document.addEventListener('focusout',function(e){if(CMP&&e.target.closest&&e.target.closest('.crow')&&e.target.tagName==='INPUT'&&e.target.id!=='cs'){var kk=e.target.closest('.crow').id.slice(3);setTimeout(function(){if(CMP&&document.activeElement!==e.target)flushRcpt(kk)},150)}});
document.addEventListener('paste',function(e){if(e.target&&e.target.id==='cb'){e.preventDefault();var t=(e.clipboardData||window.clipboardData).getData('text/plain');document.execCommand('insertText',false,t)}else if(e.target&&e.target.closest&&e.target.closest('.crow')&&e.target.tagName==='INPUT'&&e.target.id!=='cs'){var t2=(e.clipboardData||window.clipboardData).getData('text');if(/[,;\s]/.test(t2.trim())){e.preventDefault();addRcpt(e.target.closest('.crow').id.slice(3),t2.replace(/\s+/g,','))}}});
document.addEventListener('keydown',function(e){if(window.INB&&INB.shortcuts===false)return;var tg=e.target,typing=/^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)||tg.isContentEditable;
 if(e.key==='Escape'){if(MENU)closeMenu();else if(DLG)closeDlg();else if(S.open)closeReader();else if(typing)tg.blur();return}
 if((e.metaKey||e.ctrlKey)&&e.key==='Enter'&&CMP){send();return}
 if(typing||e.metaKey||e.ctrlKey||e.altKey)return;var k=e.key;
 if(k==='/'){e.preventDefault();$('#q').focus();return}if(k==='c'){e.preventDefault();composer();return}
 var n=S.items.length;if(k==='j'||k==='k'){S.focus=Math.max(0,Math.min(n-1,S.focus+(k==='j'?1:-1)));drawList();var el=$('.row.fc');if(el)el.scrollIntoView({block:'nearest'});return}
 var cur=S.focus>=0?S.items[S.focus]:null;if(S.open&&!cur)cur=pick();
 if(k==='Enter'&&cur){openMsg(cur.id);return}if(!cur)return;
 if(k==='e')act('archive',ids(cur),{},'Archived');else if(k==='#')act('trash',ids(cur),{},'Moved to trash');else if(k==='s')act(cur.starred?'unstar':'star',ids(cur),{},cur.starred?'Star removed':'Starred');else if(k==='u')act('unread',ids(cur),{},'Marked unread');else if(k==='r'&&S.thread&&S.thread.length){e.preventDefault();var lm=S.thread[S.thread.length-1];composer({to:lm.direction==='outbound'?lm.toAddr:addrOf(lm.fromAddr),subject:/^re:/i.test(lm.subject)?lm.subject:'Re: '+lm.subject,thread:lm.threadId,body:quote(lm)})}});
var qt;$('#q').addEventListener('input',function(){clearTimeout(qt);qt=setTimeout(function(){S.q=$('#q').value.trim();S.open=null;S.thread=null;drawReader();drawNav();load()},250)});
window.addEventListener('hashchange',function(){var v=location.hash.slice(1);if(v&&v!==S.view&&(TITLES[v]||v.slice(0,2)==='f:'))go(v)});
var h0=location.hash.slice(1);if(h0&&(TITLES[h0]||h0.slice(0,2)==='f:'))S.view=h0;
drawNav();drawHead();drawReader();loadFolders().then(function(){load()});
var sp=new URLSearchParams(location.search);if(sp.get('compose')){composer({to:sp.get('to')||'',subject:sp.get('subject')||''});history.replaceState(null,'','/mail'+(location.hash||''))}
`;
  return H('<!doctype html><html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Mail - Mynd</title><style>' + css + '</style></head><body>'
    + '<div class=top><a class=brand href="/"><span class=mlogo>M</span><b>Mynd</b><small style="color:#737373">Mail</small></a>'
    + '<div class=sw><svg viewBox="0 0 16 16" width=16 height=16 fill=none stroke=currentColor stroke-width=1.4><circle cx=7 cy=7 r=4.5 /><path d="M10.5 10.5L14 14"/></svg><input id=q type=search placeholder="Search mail ( / )" autocomplete=off aria-label="Search mail"></div>'
    + '<nav class=apps><a href="/">Calendar</a><a href="/mail" class=on>Mail</a><a href="/drive">Drive</a><a href="/contacts">Contacts</a><a href="/notes">Notes</a></nav></div>'
    + '<div class=main><aside class=side><button class=cmpb id=cl><svg viewBox="0 0 16 16" width=18 height=18 fill=none stroke=currentColor stroke-width=1.5><path d="M2 14l1-3.500L11.500 2 14 4.500 5.500 13zM9.500 4l2.500 2.500"/></svg>Compose</button><nav id=nav></nav><div class=sl><a href="/mail/settings#rules">Rules</a><a href="/mail/settings#account">Settings</a><a href="/mail/settings#import">Import &amp; export</a><a href="/mail/ui?v=redakt">Switch to Redakt view</a></div></aside>'
    + '<div class=card><section class="col lc"><div class=head id=head></div><div class=rows id=rows role=list></div></section><section class=rc><div class=reader id=reader></div></section></div></div>'
    + '<div id=cmp><div class=ch><span>New message</span><span class=cha><button id=cmm title="Minimize" aria-label=Minimize>&#x2013;</button><button id=cfs title="Expand" aria-label=Expand>&#x2922;</button><button id=cmn title="Save and close" aria-label=Close>&#x2715;</button></span></div><div class=cbody><div class="crow" id=cm-to><label>To</label><input autocomplete=off aria-label=To><span class=ccb><button id=cmcc>Cc</button><button id=cmbc>Bcc</button></span></div><div class="crow" id=cm-cc hidden><label>Cc</label><input autocomplete=off aria-label=Cc></div><div class="crow" id=cm-bcc hidden><label>Bcc</label><input autocomplete=off aria-label=Bcc></div><div class="crow" id=cm-s><input id=cs placeholder=Subject aria-label=Subject></div><div class=tb><button data-f=bold title="Bold (Ctrl+B)"><b>B</b></button><button data-f=italic title="Italic (Ctrl+I)"><i>I</i></button><button data-f=underline title="Underline (Ctrl+U)"><u>U</u></button><button data-f=insertUnorderedList title=Bullets>&#x2022;&#x2261;</button><button data-f=insertOrderedList title=Numbered>1.</button><button data-f=link title=Link>&#x1F517;</button><button data-f=removeFormat title="Clear formatting">Tx</button></div><div id=cb contenteditable=true role=textbox aria-multiline=true aria-label="Message body" data-ph="Write your message"></div></div><div class=cf><span class=sbw><button class=btn id=snd title="Send (Ctrl+Enter)">Send</button><button class=btn id=sch title="Schedule send" aria-label="Schedule send">&#x25BE;</button></span><button class="btn g" id=tpb>Templates</button><button class="btn g" id=dsc>Discard</button><span id=cst></span></div><div id=schm class=pop></div><div id=tpm class=pop></div></div><div id=sg></div</div></div><div id=toast role=status></div>'
    + '<script>' + js + '</scr' + 'ipt></body></html>');
}

async function mailDeliver(env, sub, handle, id) {
  const m = await env.DB.prepare('SELECT * FROM mail WHERE id=? AND sub=?').bind(id, sub).first(); if (!m) return 'failed';
  const list = v => String(v || '').split(/[,;]/).map(x => { const q = x.match(/<([^>]+)>/); return (q ? q[1] : x).trim(); }).filter(Boolean);
  let st = 'failed';
  try {
    const main = list(m.to).concat(list(m.cc));
    const hdr = list(m.cc).length ? 'Cc: ' + list(m.cc).join(', ') + '\n\n' : '';
    st = await sendAs(env, sub, handle, main, m.subject, hdr + m.body);
    if (st === 'sent') for (const b of list(m.bcc)) { const r = await sendAs(env, sub, handle, [b], m.subject, m.body); if (r !== 'sent') st = 'partial'; }
  } catch (e) { st = 'failed'; }
  await env.DB.prepare('UPDATE mail SET status=?, ts=CASE WHEN ?=1 THEN ? ELSE ts END WHERE id=?').bind(st, m.sched ? 1 : 0, Date.now(), id).run();
  return st;
}
async function mailSweep(env) {
  await msgInit(env);
  const rs = (await env.DB.prepare("SELECT id, sub FROM mail WHERE status='scheduled' AND sched<=? LIMIT 20").bind(Date.now()).all()).results;
  for (const r of rs) {
    const c = await env.DB.prepare("UPDATE mail SET status='sending' WHERE id=? AND status='scheduled'").bind(r.id).run();
    if (!(c.meta && c.meta.changes)) continue;
    const h = await env.DB.prepare('SELECT handle FROM mailbox WHERE sub=?').bind(r.sub).first();
    if (!h) { await env.DB.prepare("UPDATE mail SET status='failed' WHERE id=?").bind(r.id).run(); continue; }
    await mailDeliver(env, r.sub, h.handle, r.id);
  }
}
const MAIL_RESERVED = new Set(['admin','administrator','root','support','help','info','mail','postmaster','abuse','security','noreply','no-reply','donotreply','mynd','myndlabs','mynd-labs','id','team','staff','owner','billing','sales','contact','hello','webmaster','hostmaster','system','api','www','ftp','smtp','imap','pop','test','null','undefined','official','press','legal','privacy','terms','careers','jobs','news','newsletter','welcome','mailer-daemon','daemon','nobody','dmarc','bounce','bounces','notifications','alerts','accounts','account','booking','bookings','calendar','drive','notes','contacts','yethikrishna','founder','ceo']);
async function addrInit(env) {
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS mailalias (handle TEXT PRIMARY KEY, sub TEXT, until INTEGER)').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS mailhandlelog (id TEXT PRIMARY KEY, sub TEXT, ts INTEGER, old TEXT, new TEXT)').run();
}
async function addrAvail(env, sub, h) {
  if (!/^[a-z][a-z0-9._-]{2,29}$/.test(h) || /[._-]{2}/.test(h) || /[._-]$/.test(h)) return {ok: false, why: 'Use 3 to 30 letters, numbers, dots, dashes or underscores, starting with a letter.'};
  if (MAIL_RESERVED.has(h) || /^(admin|root|support|postmaster|abuse|noreply|no-reply)[._-]?\d*$/.test(h)) return {ok: false, why: 'That name is reserved.'};
  const t = await env.DB.prepare('SELECT sub FROM mailbox WHERE handle=?').bind(h).first(); if (t && t.sub !== sub) return {ok: false, why: 'That address is taken.', code: 409};
  const al = await env.DB.prepare('SELECT sub FROM mailalias WHERE handle=? AND until>?').bind(h, Date.now()).first(); if (al && al.sub !== sub) return {ok: false, why: 'That address is taken.', code: 409};
  const ie = await env.DB.prepare('SELECT sub FROM mailbox WHERE lower(idemail)=?').bind(h + '@mynd.web.id').first(); if (ie && ie.sub !== sub) return {ok: false, why: 'That address is taken.', code: 409};
  return {ok: true};
}
async function mailApi(req, env, url, me) {
  await mailInit(env);
  const parts = url.pathname.split('/').filter(Boolean), id = parts[2], M = req.method;
  const addr = (await handleOf(env, me)) + '@mynd.web.id';
  if (id === 'whoami') return J({address: addr});
  if (id === 'account' && M === 'GET') {
    const q = async (sql, ...b) => { try { return await env.DB.prepare(sql).bind(...b).first(); } catch (e) { return null; } };
    const h = await handleOf(env, me);
    const mc = await q("SELECT COUNT(*) n, COALESCE(MIN(ts),0) f FROM mail WHERE sub=? AND folder NOT IN ('trash','spam')", me.sub);
    const ur = await q("SELECT COUNT(*) n FROM mail WHERE sub=? AND folder='inbox' AND read=0", me.sub);
    const dr = await q('SELECT COALESCE(SUM(size),0) s, COUNT(*) n FROM drive_items WHERE sub=?', me.sub);
    const rl = await q('SELECT COUNT(*) n FROM mailrules WHERE sub=?', me.sub);
    return J({name: me.name || '', email: me.email || '', address: h + '@mynd.web.id', messages: (mc && mc.n) || 0, unread: (ur && ur.n) || 0, firstMessage: mc && mc.f ? new Date(mc.f).toISOString() : null, driveUsed: (dr && dr.s) || 0, driveFiles: (dr && dr.n) || 0, driveQuota: 250 * 1024 * 1024, rules: (rl && rl.n) || 0, idUrl: 'https://id.mynd.web.id/account'});
  }
  if (id === 'address') {
    await addrInit(env);
    const cur = await handleOf(env, me), now = Date.now(), WIN = 30 * 86400000;
    const log = (await env.DB.prepare('SELECT ts,old,new FROM mailhandlelog WHERE sub=? ORDER BY ts DESC LIMIT 20').bind(me.sub).all()).results;
    const recent = log.filter(l => now - l.ts < WIN);
    if (M === 'GET') {
      const chk = url.searchParams.get('check');
      if (chk !== null) { const v = String(chk).trim().toLowerCase(), r = await addrAvail(env, me.sub, v); return J({handle: v, available: r.ok, reason: r.ok ? '' : r.why}); }
      const al = (await env.DB.prepare('SELECT handle,until FROM mailalias WHERE sub=? AND until>? ORDER BY until DESC').bind(me.sub, now).all()).results;
      return J({address: cur + '@mynd.web.id', handle: cur, changesLeft: Math.max(0, 2 - recent.length), nextChangeAt: recent.length >= 2 ? msgIso(recent[recent.length - 1].ts + WIN) : null, aliases: al.map(a => ({address: a.handle + '@mynd.web.id', until: msgIso(a.until)})), history: log.map(l => ({at: msgIso(l.ts), from: l.old + '@mynd.web.id', to: l.new + '@mynd.web.id'}))});
    }
    if (M === 'POST' || M === 'PUT') {
      const b = await req.json().catch(() => null); if (!b) return J({error: 'Invalid JSON body'}, 400);
      const nh = String(b.handle || '').trim().toLowerCase();
      if (nh === cur) return J({error: 'That is already your address.'}, 400);
      if (recent.length >= 2) return J({error: 'You can change your address twice every 30 days. Try again after ' + msgIso(recent[recent.length - 1].ts + WIN).slice(0, 10) + '.'}, 429);
      const a = await addrAvail(env, me.sub, nh); if (!a.ok) return J({error: a.why}, a.code || 400);
      try {
        await env.DB.prepare('DELETE FROM mailalias WHERE handle=? AND sub=?').bind(nh, me.sub).run();
        const up = await env.DB.prepare('UPDATE mailbox SET handle=? WHERE sub=? AND handle=?').bind(nh, me.sub, cur).run();
        if (!(up.meta && up.meta.changes)) return J({error: 'Could not change the address. Try again.'}, 409);
      } catch (e) { return J({error: 'That address was just taken. Pick another.'}, 409); }
      await env.DB.prepare('INSERT OR REPLACE INTO mailalias (handle,sub,until) VALUES (?,?,?)').bind(cur, me.sub, now + WIN).run();
      await env.DB.prepare('INSERT INTO mailhandlelog (id,sub,ts,old,new) VALUES (?,?,?,?,?)').bind(rnd(9), me.sub, now, cur, nh).run();
      return J({ok: true, address: nh + '@mynd.web.id', oldAddress: cur + '@mynd.web.id', oldAddressForwardsUntil: msgIso(now + WIN), changesLeft: Math.max(0, 1 - recent.length)});
    }
    return J({error: 'Method not allowed'}, 405);
  }
  if (id === 'prefs') {
    await msgInit(env);
    if (M === 'GET') { const r = await env.DB.prepare('SELECT * FROM mailprefs WHERE sub=?').bind(me.sub).first() || {}; let inb = {}; try { inb = JSON.parse(r.inbox || '{}'); } catch (e) {}
      return J({inbox: {density: inb.density === 'compact' ? 'compact' : 'comfortable', theme: ['light', 'dark'].includes(inb.theme) ? inb.theme : 'system', remote: inb.remote === 'allow' ? 'allow' : 'block', shortcuts: inb.shortcuts !== false}, signature: r.signature || '', autoReply: {on: !!r.ar_on, subject: r.ar_subject || '', body: r.ar_body || '', until: r.ar_until ? msgIso(r.ar_until) : null}}); }
    if (M === 'PUT') {
      const b = await req.json().catch(() => null); if (!b) return J({error: 'Invalid JSON body'}, 400);
      const cur = await env.DB.prepare('SELECT * FROM mailprefs WHERE sub=?').bind(me.sub).first() || {};
      let sig = 'signature' in b ? String(b.signature || '').slice(0, 2000) : (cur.signature || '');
      let on = cur.ar_on || 0, sj = cur.ar_subject || '', bd = cur.ar_body || '', un = cur.ar_until || null;
      if (b.autoReply) { const a = b.autoReply; on = a.on ? 1 : 0; sj = String(a.subject || '').replace(/[\r\n]/g, ' ').slice(0, 200); bd = String(a.body || '').slice(0, 5000); un = a.until ? Date.parse(a.until) || null : null; if (on && !bd.trim()) return J({error: 'Write the auto-reply message first'}, 400); }
      if (b.inbox && typeof b.inbox === 'object') { let ci = {}; try { ci = JSON.parse(cur.inbox || '{}'); } catch (e) {} const i2 = b.inbox; if ('density' in i2) ci.density = i2.density === 'compact' ? 'compact' : 'comfortable'; if ('theme' in i2) ci.theme = ['light', 'dark'].includes(i2.theme) ? i2.theme : 'system'; if ('remote' in i2) ci.remote = i2.remote === 'allow' ? 'allow' : 'block'; if ('shortcuts' in i2) ci.shortcuts = !!i2.shortcuts; await env.DB.prepare('INSERT INTO mailprefs (sub,inbox) VALUES (?,?) ON CONFLICT(sub) DO UPDATE SET inbox=excluded.inbox').bind(me.sub, JSON.stringify(ci)).run(); }
      await env.DB.prepare('INSERT INTO mailprefs (sub,signature,ar_on,ar_subject,ar_body,ar_until) VALUES (?,?,?,?,?,?) ON CONFLICT(sub) DO UPDATE SET signature=excluded.signature, ar_on=excluded.ar_on, ar_subject=excluded.ar_subject, ar_body=excluded.ar_body, ar_until=excluded.ar_until').bind(me.sub, sig, on, sj, bd, un).run();
      return J({ok: true});
    }
    return J({error: 'Method not allowed'}, 405);
  }
  if (id === 'export' && M === 'GET') {
    const rs = (await env.DB.prepare("SELECT * FROM mail WHERE sub=? AND folder!='drafts' ORDER BY ts LIMIT 20000").bind(me.sub).all()).results;
    const out = rs.map(m => { const d = new Date(Number(m.ts) || 0); return 'From ' + (String(m.frm).match(/<([^>]+)>/) || [0, 'unknown@mynd'])[1] + ' ' + d.toUTCString().replace(',', '') + '\r\nFrom: ' + String(m.frm).replace(/[\r\n]/g, ' ') + '\r\nTo: ' + String(m.to || '').replace(/[\r\n]/g, ' ') + (m.cc ? '\r\nCc: ' + String(m.cc).replace(/[\r\n]/g, ' ') : '') + '\r\nSubject: ' + String(m.subject).replace(/[\r\n]/g, ' ') + '\r\nDate: ' + d.toUTCString() + '\r\nMessage-ID: <' + m.id + '@mynd.web.id>\r\nX-Mynd-Folder: ' + m.folder + '\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n' + String(m.body || '').replace(/\r?\n/g, '\r\n').replace(/^(>*From )/gm, '>$1') + '\r\n'; }).join('\r\n');
    return new Response(out, {headers: {'content-type': 'application/mbox; charset=utf-8', 'content-disposition': 'attachment; filename="' + addr.split('@')[0] + '.mbox"', 'cache-control': 'no-store'}});
  }
  if (id === 'rules') {
    const rid = parts[3];
    if (M === 'GET') return J({items: (await env.DB.prepare('SELECT * FROM mailrules WHERE sub=? ORDER BY pos LIMIT 100').bind(me.sub).all()).results});
    if (M === 'POST') {
      const b = await req.json().catch(() => ({}));
      if (b.test) { const matched = await applyMailRules(env, me.sub, {id: 'dry', frm: String(b.from || ''), to: String(b.to || ''), subject: String(b.subject || ''), body: String(b.body || ''), newsletter: !!b.newsletter, handle: ''}, true); return J({matched}); }
      const field = ['from', 'to', 'subject', 'any'].includes(b.field) ? b.field : 'any';
      const op = ['contains', 'is', 'newsletter'].includes(b.op) ? b.op : 'contains';
      const act = ['folder', 'label', 'star', 'read', 'forward'].includes(b.act) ? b.act : null;
      if (!act) return J({error: 'bad action'}, 400);
      const value = String(b.value || '').slice(0, 200), arg = String(b.arg || '').slice(0, 200);
      if (op !== 'newsletter' && !value.trim()) return J({error: 'Match value required'}, 400);
      if (act === 'folder' && !['inbox', 'archive', 'trash', 'spam'].includes(arg) && !/^f:[\w-]{3,40}$/.test(arg)) return J({error: 'Choose Inbox, Archive, Spam, Trash or one of your folders'}, 400);
      if (act === 'forward' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(arg)) return J({error: 'Forward needs an email address'}, 400);
      if (act === 'label' && !arg.trim()) return J({error: 'Label required'}, 400);
      const pos = (((await env.DB.prepare('SELECT COALESCE(MAX(pos),0) m FROM mailrules WHERE sub=?').bind(me.sub).first()) || {}).m || 0) + 1;
      const nid = rnd(9);
      await env.DB.prepare('INSERT INTO mailrules VALUES (?,?,?,1,?,?,?,?,?,?)').bind(nid, me.sub, pos, field, op, value, act, arg, Date.now()).run();
      return J({id: nid}, 201);
    }
    if (M === 'PATCH' && rid) {
      const b = await req.json().catch(() => ({})), set = [], vals = [];
      if ('enabled' in b) { set.push('enabled=?'); vals.push(b.enabled ? 1 : 0); }
      if ('pos' in b) { set.push('pos=?'); vals.push(Number(b.pos) || 0); }
      if (!set.length) return J({error: 'nothing'}, 400);
      await env.DB.prepare('UPDATE mailrules SET ' + set.join(',') + ' WHERE id=? AND sub=?').bind(...vals, rid, me.sub).run(); return J({ok: true});
    }
    if (M === 'DELETE' && rid) { await env.DB.prepare('DELETE FROM mailrules WHERE id=? AND sub=?').bind(rid, me.sub).run(); return J({ok: true}); }
    return J({error: 'method'}, 405);
  }
  if (id === 'import' && M === 'POST') {
    const fd = await req.formData().catch(() => null); if (!fd) return J({error: 'form data required'}, 400);
    const file = fd.get('file'); if (!file || typeof file === 'string') return J({error: 'file required'}, 400);
    const folder = fd.get('folder') === 'inbox' ? 'inbox' : 'archive';
    const fname = String(file.name || 'upload').toLowerCase();
    if (file.size > 80000000) return J({error: 'File is over the 80 MB import limit.'}, 413);
    const text = await file.text();
    let raws;
    if (fname.endsWith('.eml') || !/^From \S/m.test(text)) raws = [text];
    else { raws = []; let cur = []; for (const ln of text.split('\n')) { if (/^From \S/.test(ln)) { if (cur.length) raws.push(cur.join('\n')); cur = []; } else cur.push(ln); } if (cur.length) raws.push(cur.join('\n')); }
    raws = raws.map(r => r.trim()).filter(r => r.length > 20).slice(0, 5000);
    if (!raws.length) return J({error: 'No messages found in that file.'}, 400);
    const existing = new Set((await env.DB.prepare('SELECT thread, ts FROM mail WHERE sub=?').bind(me.sub).all()).results.map(r => r.thread + '|' + r.ts));
    const seen = new Set(); const rows = []; let skipped = 0;
    for (const raw of raws) {
      const cut = raw.search(/\r?\n\r?\n/), h = mimeHeaders(raw.slice(0, cut < 0 ? raw.length : cut)), t = mimeText(raw);
      const subject = (hdrWords(h.subject) || '(no subject)').slice(0, 300);
      const frm = (hdrWords(h.from || '') || 'unknown').slice(0, 300), to = hdrWords(h.to || '').slice(0, 300);
      const ts = Date.parse(h.date || '') || Date.now();
      const norm = subject.replace(/^((re|fwd?):\s*)+/i, '').trim().toLowerCase();
      const thread = 't' + (await sha(me.sub + '|' + norm)).slice(0, 10), key = thread + '|' + ts;
      if (existing.has(key) || seen.has(key)) { skipped++; continue; }
      seen.add(key);
      rows.push([rnd(9), me.sub, thread, folder, frm, to, subject, (t.text || '(no text content)').slice(0, 50000), ts, 'imported', 'in']);
    }
    for (let i = 0; i < rows.length; i += 50) {
      await env.DB.batch(rows.slice(i, i + 50).map(r => env.DB.prepare('INSERT INTO mail (id,sub,thread,folder,frm,"to",subject,body,ts,read,star,labels,snooze,status) VALUES (?,?,?,?,?,?,?,?,?,1,0,?,0,?)').bind(...r)));
    }
    return J({imported: rows.length, skipped, total: raws.length}, 201);
  }
  const n = await env.DB.prepare('SELECT COUNT(*) c FROM mail WHERE sub=?').bind(me.sub).first();
  if (!n.c) {
    const t = rnd(6);
    await env.DB.prepare('INSERT INTO mail (id,sub,thread,folder,frm,"to",subject,body,ts,read,star,labels,snooze,status) VALUES (?,?,?,?,?,?,?,?,?,0,0,?,0,?)').bind(rnd(9), me.sub, t, 'inbox', 'Mynd Mail <welcome@mynd.web.id>', addr, 'Welcome to Mynd Mail', 'This is your inbox.\n\nPress c to write, j and k to move, e to archive, s to star, z to snooze, r to reply, # to delete, / to search, and Cmd or Ctrl K for the command palette.\n\nYou can turn any message into a task with t. Contacts from Mynd Contacts autocomplete when you write.\n\nYour address is ' + addr + '. Mail sent to it arrives here. Sending to other people is not switched on yet; messages you write are saved in Sent as queued.', Date.now(), 'Welcome', 'in').run();
  }
  if (M === 'GET') {
    if (url.searchParams.get('thread')) return J({items: (await env.DB.prepare('SELECT * FROM mail WHERE sub=? AND thread=? ORDER BY ts').bind(me.sub, url.searchParams.get('thread')).all()).results});
    const f = url.searchParams.get('folder') || 'inbox', q = (url.searchParams.get('q') || '').trim().toLowerCase(), now = Date.now();
    let rs = (await env.DB.prepare('SELECT * FROM mail WHERE sub=? ORDER BY ts DESC LIMIT 1500').bind(me.sub).all()).results;
    if (q) rs = rs.filter(m => m.folder !== 'trash' && (m.subject + ' ' + m.body + ' ' + m.frm + ' ' + m.to + ' ' + m.labels).toLowerCase().includes(q));
    else if (f === 'starred') rs = rs.filter(m => m.star && m.folder !== 'trash');
    else if (f === 'snoozed') rs = rs.filter(m => m.snooze > now && m.folder === 'inbox');
    else if (f === 'inbox') rs = rs.filter(m => m.folder === 'inbox' && !(m.snooze > now));
    else if (f.startsWith('label:')) rs = rs.filter(m => m.folder !== 'trash' && (',' + m.labels + ',').includes(',' + f.slice(6) + ','));
    else rs = rs.filter(m => m.folder === f);
    const counts = (await env.DB.prepare("SELECT folder, COUNT(*) c FROM mail WHERE sub=? AND read=0 AND folder='inbox' AND (snooze IS NULL OR snooze<=?) GROUP BY folder").bind(me.sub, now).all()).results;
    return J({items: rs, unread: counts[0]?.c || 0});
  }
  if (M === 'POST') {
    const b = await req.json().catch(() => null); if (!b || !b.to) return J({error:'to required'}, 400);
    const list = v => String(v || '').split(/[,;]/).map(x => { const m = x.match(/<([^>]+)>/); return (m ? m[1] : x).trim(); }).filter(Boolean);
    const okAddr = a => /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(a);
    const tos = list(b.to), ccs = list(b.cc), bccs = list(b.bcc);
    if (!tos.length || [...tos, ...ccs, ...bccs].some(a => !okAddr(a))) return J({error:'Enter valid email addresses'}, 400);
    if (tos.length + ccs.length > 10 || bccs.length > 20) return J({error:'Too many recipients'}, 400);
    const t = b.thread || rnd(6), nid = rnd(9), sched = Number(b.scheduledAt) || 0;
    if (sched && (sched < Date.now() + 30000 || sched > Date.now() + 365 * 864e5)) return J({error:'Choose a send time between 1 minute and 1 year from now'}, 400);
    const html = b.html ? String(b.html).slice(0, 200000) : null;
    await msgInit(env);
    await env.DB.prepare('INSERT INTO mail (id,sub,thread,folder,frm,"to",subject,body,ts,read,star,labels,snooze,status,cc,bcc,html,sched) VALUES (?,?,?,?,?,?,?,?,?,1,0,?,0,?,?,?,?,?)').bind(nid, me.sub, t, 'sent', me.name + ' <' + me.email + '>', tos.join(', ').slice(0, 500), String(b.subject || '(no subject)').slice(0, 300), String(b.body || '').slice(0, 50000), Date.now(), '', sched ? 'scheduled' : 'queued', ccs.join(', ') || null, bccs.join(', ') || null, html, sched || null).run();
    if (sched) return J({id: nid, status: 'scheduled', scheduledAt: sched}, 201);
    const st = await mailDeliver(env, me.sub, await handleOf(env, me), nid);
    return J({id: nid, status: st}, 201);
  }
  if (M === 'PATCH') {
    const b = await req.json().catch(() => ({})), set = [], vals = [];
    for (const k of ['read', 'star', 'snooze']) if (k in b) { set.push(k + '=?'); vals.push(Number(b[k]) || 0); }
    if ('folder' in b && ['inbox', 'archive', 'trash', 'sent', 'drafts'].includes(b.folder)) { set.push('folder=?'); vals.push(b.folder); }
    if ('labels' in b) { set.push('labels=?'); vals.push(String(b.labels).replace(/[^\w, -]/g, '').slice(0, 200)); }
    if (!set.length) return J({error:'nothing'}, 400);
    await env.DB.prepare('UPDATE mail SET ' + set.join(',') + ' WHERE id=? AND sub=?').bind(...vals, id, me.sub).run();
    return J({ok: true});
  }
  if (M === 'DELETE') { await env.DB.prepare("DELETE FROM mail WHERE id=? AND sub=? AND folder='trash'").bind(id, me.sub).run(); return J({ok: true}); }
  return J({error: 'method'}, 405);
}
const MAILCSS = String.raw`:root{--p:#ff3d9a;--pt:#d6247f;--c1:oklch(.141 0 0);--c3:oklch(.51 0 0);--c4:oklch(.54 0 0);--c7:oklch(.92 0 0);--c8:oklch(.967 0 0);--c9:oklch(1 0 0);--cast:oklch(.141 0 0/.04);--ring:0 0 0 .75px var(--cast);--e1:var(--ring),0 .5px .5px var(--cast),0 1px 3px var(--cast);--e3:inset 0 .75px 0 oklch(1 0 0/.5),var(--ring),0 6px 32px var(--cast),0 40px 56px -32px oklch(.141 0 0/.02);--hov:color-mix(in oklch,var(--c1) 5%,transparent);--act:color-mix(in oklch,var(--c1) 8%,transparent);--bg:var(--c8);--c:var(--c9);--t:var(--c1);--m:var(--c3);--l:var(--c7);--sel:color-mix(in oklch,var(--p) 9%,transparent)}
@media(prefers-color-scheme:dark){:root{--c1:oklch(.985 0 0);--c3:oklch(.78 0 0);--c4:oklch(.64 0 0);--c7:oklch(.274 0 0);--c8:oklch(.141 0 0);--c9:oklch(.191 0 0);--cast:oklch(0 0 0/.5);--pt:#ff6db4;--bg:var(--c8);--c:var(--c9);--t:var(--c1);--m:var(--c3);--l:var(--c7)}}
*{box-sizing:border-box}html,body{height:100%}body{margin:0;font:14px/1.5 "Inter Variable",Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;font-feature-settings:"cv11","ss01";-webkit-font-smoothing:antialiased;background:var(--bg);color:var(--t);display:flex;flex-direction:column}
header{display:flex;align-items:center;gap:14px;padding:10px 18px;background:transparent}
.logo{font-weight:800;font-size:21px;letter-spacing:-1px}.logo i{color:var(--p);font-style:normal}.apps{display:flex;gap:2px}.apps a{color:var(--m);text-decoration:none;font-weight:550;padding:6px 11px;border-radius:9px;transition:background .12s}.apps a:hover{background:var(--hov)}.apps a.on{background:var(--c);color:var(--t);box-shadow:var(--e1)}
#q{flex:1;max-width:520px;margin:0 auto;padding:8px 14px;border:0;border-radius:11px;background:var(--c);box-shadow:var(--e1);color:var(--t);font:inherit;outline:0;transition:box-shadow .15s}#q:focus{box-shadow:var(--ring),0 0 0 2px var(--p)}
.who{color:var(--m);font-size:13px}.who a{color:var(--m);margin-left:10px}
.app{flex:1;display:grid;grid-template-columns:200px 380px 1fr;gap:10px;padding:0 10px 10px;min-height:0}
.side{padding:6px 2px;overflow:auto}.side button.cb{width:100%;background:linear-gradient(oklch(1 0 0/.22),transparent 40px),var(--p);color:#fff;border:0;padding:10px;border-radius:11px;font:inherit;font-weight:650;cursor:pointer;margin-bottom:12px;box-shadow:inset 0 1px 0 oklch(1 0 0/.4),0 0 0 .75px color-mix(in oklch,var(--p) 55%,black),0 4px 8px -3px color-mix(in oklch,var(--p) 40%,transparent);transition:transform .1s}.side button.cb:active{transform:scale(.98)}
.f{display:flex;align-items:center;padding:7px 12px;border-radius:9px;cursor:pointer;color:var(--m);font-weight:550;transition:background .12s}.f:hover{background:var(--hov)}.f.on{background:var(--act);color:var(--t)}.f.on::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--p);margin-right:8px;margin-left:-4px}.f b{margin-left:auto;font-size:12px;color:var(--pt)}
.list{overflow:auto;background:var(--c);border-radius:14px;box-shadow:var(--e3)}.tabs{display:flex;gap:2px;padding:10px 12px;position:sticky;top:0;background:var(--c);z-index:1}.tabs span{padding:4px 12px;border-radius:99px;cursor:pointer;color:var(--m);font-weight:550;font-size:13px}.tabs span:hover{background:var(--hov)}.tabs span.on{background:var(--act);color:var(--t)}
.m{padding:10px 16px;margin:0 6px 2px;border-radius:10px;cursor:pointer;position:relative;transition:background .1s}.m:hover{background:var(--hov)}.m.sel{background:var(--sel)}.m:not(.rd)::after{content:"";position:absolute;left:-1px;top:20px;width:6px;height:6px;border-radius:50%;background:var(--p)}.m .fr{font-weight:650;display:flex;gap:8px}.m .fr span{margin-left:auto;font-weight:400;color:var(--c4);font-size:12px}.m.rd .fr,.m.rd .sj{font-weight:450;color:var(--m)}.m .sj{font-weight:550;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.m .pv{color:var(--c4);font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.lb{font-size:11px;background:var(--sel);color:var(--pt);border-radius:6px;padding:0 6px;margin-left:6px;font-weight:650}
.read{overflow:auto;padding:28px 44px;background:var(--c);border-radius:14px;box-shadow:var(--e3)}.read h1{font-size:22px;letter-spacing:-.5px;margin:0 0 6px;font-weight:650}.meta{color:var(--m);margin-bottom:14px;font-size:13px}.body{white-space:pre-wrap;font-size:15px;line-height:1.65;max-width:680px}.acts{display:flex;gap:6px;margin:12px 0 18px;flex-wrap:wrap}.acts button{border:0;background:var(--c);box-shadow:var(--e1);color:var(--t);padding:6px 11px;border-radius:9px;font:inherit;font-weight:500;cursor:pointer;transition:background .1s}.acts button:hover{background:var(--hov)}.acts kbd{color:var(--c4);font:11px ui-monospace,monospace;margin-left:7px;padding:0 4px;border-radius:4px;background:var(--bg)}
.empty{color:var(--m);text-align:center;margin-top:90px}
#cmp{position:fixed;right:24px;bottom:0;width:480px;background:var(--c);border-radius:14px 14px 0 0;box-shadow:var(--e3),0 20px 60px #0003;display:none}#cmp.on{display:block}#cmp h4{margin:0;padding:12px 16px;border-bottom:1px solid var(--l);font-weight:650}#cmp input,#cmp textarea{width:100%;border:0;border-bottom:1px solid var(--l);padding:10px 16px;font:inherit;background:none;color:var(--t);outline:0}#cmp textarea{height:220px;resize:none}#cmp .ab{display:flex;gap:8px;padding:10px 16px}#cmp .ab button{border:0;padding:8px 16px;border-radius:10px;font:inherit;font-weight:650;cursor:pointer}.snd{background:var(--p);color:#fff}.dsc{background:var(--bg);color:var(--t)}
#pal{position:fixed;inset:0;background:#0006;display:none;align-items:flex-start;justify-content:center;padding-top:14vh}#pal.on{display:flex}#pal div{width:min(540px,92vw);background:var(--c);border-radius:16px;overflow:hidden;box-shadow:var(--e3),0 30px 90px #0005}#pal input{width:100%;border:0;border-bottom:1px solid var(--l);padding:16px 18px;font:inherit;font-size:16px;background:none;color:var(--t);outline:0}#pal li{list-style:none;padding:10px 18px;cursor:pointer;margin:0 6px;border-radius:9px}#pal li.on{background:var(--sel)}#pal ul{margin:0;padding:6px 0;max-height:320px;overflow:auto}
#toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);background:var(--t);color:var(--bg);padding:10px 18px;border-radius:12px;display:none}
@media(max-width:900px){.app{grid-template-columns:1fr}.side,.read{display:none}}`;
const MAILJS = String.raw`
const $=s=>document.querySelector(s),E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const api=async(m,p,b)=>{const r=await fetch('/api/'+p,{method:m,headers:{'content-type':'application/json'},body:b?JSON.stringify(b):undefined});return r.json()};
let folder='inbox',items=[],sel=0,split='all',contacts=[],q='',last=null;
const FOLDERS=[['inbox','Inbox'],['starred','Starred'],['snoozed','Snoozed'],['sent','Sent'],['archive','Archive'],['trash','Trash']];
const ago=t=>{const d=Date.now()-t;if(d<6e4)return 'now';if(d<36e5)return Math.floor(d/6e4)+'m';if(d<864e5)return Math.floor(d/36e5)+'h';return new Date(t).toLocaleDateString(undefined,{month:'short',day:'numeric'})};
const nm=s=>((String(s).split('<')[0].trim().replace(/^"|"$/g,''))||s);
const threads=()=>{const seen={},out=[];items.forEach(m=>{if(!seen[m.thread]){seen[m.thread]=1;out.push(m)}});return out};
const vis=()=>{let t=threads();if(folder==='inbox'&&!q&&split!=='all'){const known=new Set(contacts.map(c=>(c.email||'').toLowerCase()).filter(Boolean));const isK=m=>known.has(((m.frm.match(/<([^>]+)>/)||[])[1]||m.frm).toLowerCase());t=t.filter(m=>split==='people'?isK(m):!isK(m))}return t};
async function load(){const r=await api('GET','mail?folder='+encodeURIComponent(folder)+(q?'&q='+encodeURIComponent(q):''));items=r.items;window._unread=r.unread;if(sel>=vis().length)sel=Math.max(0,vis().length-1);draw()}
function draw(){const t=vis();$('#fl').innerHTML=FOLDERS.map(([k,l])=>'<div class="f'+(folder===k&&!q?' on':'')+'" data-f="'+k+'">'+l+(k==='inbox'&&window._unread?'<b>'+window._unread+'</b>':'')+'</div>').join('');
 $('#fl').querySelectorAll('.f').forEach(e=>e.onclick=()=>{folder=e.dataset.f;q='';$('#q').value='';sel=0;load()});
 $('#tb').innerHTML=folder==='inbox'&&!q?['all','people','other'].map(s=>'<span class="'+(split===s?'on':'')+'" data-s="'+s+'">'+({all:'All',people:'People',other:'Other'})[s]+'</span>').join(''):'<span class=on>'+(q?'Search':FOLDERS.find(f=>f[0]===folder)?.[1])+'</span>';
 $('#tb').querySelectorAll('[data-s]').forEach(e=>e.onclick=()=>{split=e.dataset.s;sel=0;draw()});
 $('#ml').innerHTML=t.length?t.map((m,i)=>'<div class="m'+(i===sel?' sel':'')+(m.read?' rd':'')+'" data-i="'+i+'"><div class=fr>'+(m.star?'<span style="margin:0;color:var(--p)">★</span>':'')+E(folder==='sent'?'To: '+nm(m.to):nm(m.frm))+'<span>'+ago(m.ts)+'</span></div><div class=sj>'+E(m.subject)+(m.labels?m.labels.split(',').filter(Boolean).map(l=>'<i class=lb>'+E(l)+'</i>').join(''):'')+'</div><div class=pv>'+E(m.body.replace(/\s+/g,' ').slice(0,90))+'</div></div>').join(''):'<div class=empty>Inbox zero.<br>Nothing here.</div>';
 $('#ml').querySelectorAll('.m').forEach(e=>e.onclick=()=>{sel=+e.dataset.i;draw();openM()});
 const m=t[sel];if(!m){$('#rd').innerHTML='<div class=empty>Select a message</div>';return}
 $('#rd').innerHTML='<h1>'+E(m.subject)+'</h1><div class=meta>'+E(m.frm)+' to '+E(m.to)+' · '+new Date(m.ts).toLocaleString()+(m.status==='queued'?' · <b style="color:var(--p)">queued</b>':m.status==='needs_signin'?' · <b style="color:var(--p)">not sent: sign out and in once to enable sending</b>':m.status==='failed'?' · <b style="color:var(--p)">send failed</b>':'')+'</div><div class=acts><button data-a=reply>Reply<kbd>r</kbd></button><button data-a=archive>Done<kbd>e</kbd></button><button data-a=snooze>Snooze<kbd>z</kbd></button><button data-a=star>Star<kbd>s</kbd></button><button data-a=task>Make task<kbd>t</kbd></button><button data-a=label>Label<kbd>l</kbd></button><button data-a=trash>Delete<kbd>#</kbd></button></div><div class=body>'+E(m.body)+'</div>';
 $('#rd').querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>act(b.dataset.a))}
async function openM(){const m=vis()[sel];if(m&&!m.read){m.read=1;api('PATCH','mail/'+m.id,{read:1});if(window._unread)window._unread--;draw()}}
function toast(s,undo){const e=$('#toast');e.textContent=s;e.style.display='block';clearTimeout(window._tt);window._tt=setTimeout(()=>e.style.display='none',2600)}
async function act(a){const m=vis()[sel];if(!m&&a!=='compose')return;
 if(a==='compose')return compose();
 if(a==='reply')return compose({to:(m.frm.match(/<([^>]+)>/)||[])[1]||m.frm,subject:/^re:/i.test(m.subject)?m.subject:'Re: '+m.subject,thread:m.thread,body:'\n\n> '+m.body.split('\n').join('\n> ')});
 if(a==='task'){await api('POST','tasks',{title:m.subject,notes:'From mail: '+nm(m.frm)});return toast('Task created in Mynd Tasks')}
 if(a==='label'){const l=prompt('Label (comma separated)',m.labels||'');if(l===null)return;await api('PATCH','mail/'+m.id,{labels:l});toast('Labelled');return load()}
 if(a==='star'){await api('PATCH','mail/'+m.id,{star:m.star?0:1});return load()}
 if(a==='snooze'){const o=prompt('Snooze until: 1h, 3h, tomorrow, nextweek','tomorrow');if(!o)return;const h={'1h':1,'3h':3,tomorrow:18,nextweek:24*7}[o]||3;await api('PATCH','mail/'+m.id,{snooze:Date.now()+h*36e5});toast('Snoozed');return load()}
 const to={archive:'archive',trash:'trash'}[a];await api('PATCH','mail/'+m.id,{folder:to});toast(a==='archive'?'Done':'Deleted');load()}
function compose(v){v=v||{};const c=$('#cmp');c.classList.add('on');$('#ct').value=v.to||'';$('#cs').value=v.subject||'';$('#cb').value=v.body||'';c.dataset.thread=v.thread||'';(v.to?$('#cb'):$('#ct')).focus();if(v.to)$('#cb').setSelectionRange(0,0)}
$('#snd').onclick=async()=>{const c=$('#cmp');const r=await api('POST','mail',{to:$('#ct').value,subject:$('#cs').value,body:$('#cb').value,thread:c.dataset.thread});if(r.error)return toast(r.error);c.classList.remove('on');toast(r.status==='sent'?'Sent':r.status==='needs_signin'?'Not sent: sign out and in once to enable sending':'Send failed, saved in Sent');if(folder==='sent')load()};
$('#dsc').onclick=()=>$('#cmp').classList.remove('on');
$('#cl').onclick=()=>compose();
$('#q').addEventListener('keydown',e=>{if(e.key==='Enter'){q=e.target.value;sel=0;load();e.target.blur()}if(e.key==='Escape'){q='';e.target.value='';e.target.blur();load()}});
const CMDS=[['Compose','compose'],['Reply','reply'],['Mark done','archive'],['Snooze','snooze'],['Star','star'],['Make task','task'],['Label','label'],['Delete','trash'],['Go to Inbox','g:inbox'],['Go to Starred','g:starred'],['Go to Sent','g:sent'],['Go to Archive','g:archive'],['Open Calendar','url:/'],['Open Contacts','url:/']];
let pi=0;function pal(){const p=$('#pal');p.classList.add('on');$('#pi').value='';pl();$('#pi').focus()}
function pl(){const f=$('#pi').value.toLowerCase(),r=CMDS.filter(c=>c[0].toLowerCase().includes(f));pi=Math.min(pi,Math.max(0,r.length-1));$('#pu').innerHTML=r.map((c,i)=>'<li class="'+(i===pi?'on':'')+'" data-c="'+c[1]+'">'+c[0]+'</li>').join('');$('#pu').querySelectorAll('li').forEach(l=>l.onclick=()=>run(l.dataset.c));return r}
function run(c){$('#pal').classList.remove('on');if(c.startsWith('g:')){folder=c.slice(2);q='';sel=0;load()}else if(c.startsWith('url:'))location.href=c.slice(4);else act(c)}
$('#pi').addEventListener('input',()=>{pi=0;pl()});$('#pi').addEventListener('keydown',e=>{const r=pl();if(e.key==='ArrowDown'){pi=Math.min(pi+1,r.length-1);pl();e.preventDefault()}if(e.key==='ArrowUp'){pi=Math.max(pi-1,0);pl();e.preventDefault()}if(e.key==='Enter'&&r[pi])run(r[pi][1]);if(e.key==='Escape')$('#pal').classList.remove('on')});
$('#pal').onclick=e=>{if(e.target.id==='pal')$('#pal').classList.remove('on')};
document.addEventListener('keydown',e=>{if(e.metaKey||e.ctrlKey){if(e.key==='k'){e.preventDefault();pal()}return}
 if(/INPUT|TEXTAREA/.test(document.activeElement.tagName)){if(e.key==='Escape')document.activeElement.blur();return}
 const k=e.key,n=vis().length;
 if(k==='j'||k==='ArrowDown'){sel=Math.min(sel+1,n-1);draw();openM();e.preventDefault()}
 else if(k==='k'||k==='ArrowUp'){sel=Math.max(sel-1,0);draw();openM();e.preventDefault()}
 else if(k==='c'){e.preventDefault();act('compose')}else if(k==='r'){e.preventDefault();act('reply')}else if(k==='e')act('archive');else if(k==='s')act('star');else if(k==='z')act('snooze');else if(k==='t')act('task');else if(k==='l'){e.preventDefault();act('label')}else if(k==='#'||k==='Delete')act('trash');
 else if(k==='/'){e.preventDefault();$('#q').focus()}
 else if(k==='g'){window._g=1;setTimeout(()=>window._g=0,900)}
 else if(window._g&&k==='i'){folder='inbox';q='';sel=0;load()}else if(window._g&&k==='s'){folder='sent';q='';sel=0;load()}});
api('GET','mail/whoami').then(r=>{if(r.address)$('#ad').innerHTML='Your address<br><b style="color:var(--t)">'+E(r.address)+'</b>'});
(async()=>{try{contacts=await api('GET','contacts');$('#cdl').innerHTML=contacts.filter(c=>c.email).map(c=>'<option value="'+E(c.email)+'">'+E(c.name||'')+'</option>').join('')}catch(e){}load();setInterval(()=>{if(!/INPUT|TEXTAREA/.test(document.activeElement.tagName))load()},60000)})();
`;
function mailPage(me) {
  return H('<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Mynd Mail</title><style>' + MAILCSS + '</style><header><div class=logo>M<i>.</i></div><div class=apps><a href="/">Calendar</a><a href="/mail" class=on>Mail</a><a href="/notes">Notes</a></div><input id=q placeholder="Search mail ( / )" autocomplete=off><div class=who>' + esc(me.name) + '<a href="/logout">Sign out</a></div></header><div class=app><div class=side><button class=cb id=cl>Compose</button><div id=fl></div><div id=ad style="margin:18px 12px 6px;color:var(--m);font-size:12px;word-break:break-all"></div><a href="/mail/rules" style="display:block;margin:0 12px;color:var(--m);font-size:13px">Rules</a><a href="/mail/import" style="display:block;margin:2px 12px;color:var(--m);font-size:13px">Import</a></div><div class=list><div class=tabs id=tb></div><div id=ml></div></div><div class=read id=rd></div></div><div id=cmp><h4>New message</h4><input id=ct placeholder="To" list=cdl><datalist id=cdl></datalist><input id=cs placeholder="Subject"><textarea id=cb placeholder="Write something good"></textarea><div class=ab><button class=snd id=snd>Send</button><button class=dsc id=dsc>Discard</button></div></div><div id=pal><div><input id=pi placeholder="Type a command"><ul id=pu></ul></div></div><div id=toast></div><script>' + MAILJS + '</script>');
}

function mimeDecode(txt, enc) {
  enc = (enc || '').toLowerCase();
  if (enc === 'base64') { try { return new TextDecoder().decode(Uint8Array.from(atob(txt.replace(/\s+/g, '')), c => c.charCodeAt(0))); } catch (e) { return txt; } }
  if (enc === 'quoted-printable') { const s = txt.replace(/=\r?\n/g, ''); const bytes = []; for (let i = 0; i < s.length; i++) { if (s[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(s.substr(i + 1, 2))) { bytes.push(parseInt(s.substr(i + 1, 2), 16)); i += 2; } else bytes.push(s.charCodeAt(i) & 255); } return new TextDecoder().decode(Uint8Array.from(bytes)); }
  return txt;
}
function mimeHeaders(block) {
  const h = {}; block.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/).forEach(l => { const i = l.indexOf(':'); if (i > 0) { const k = l.slice(0, i).toLowerCase(); if (!(k in h)) h[k] = l.slice(i + 1).trim(); } }); return h;
}
function hdrWords(s) { return String(s || '').replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (m, cs, e, t) => { try { return e.toLowerCase() === 'b' ? mimeDecode(t, 'base64') : mimeDecode(t.replace(/_/g, ' '), 'quoted-printable'); } catch (x) { return t; } }); }
function mimeText(raw) {
  const cut = raw.search(/\r?\n\r?\n/); const head = mimeHeaders(raw.slice(0, cut < 0 ? raw.length : cut)); const body = cut < 0 ? '' : raw.slice(cut).replace(/^\r?\n\r?\n/, '');
  const ct = head['content-type'] || 'text/plain', m = /boundary="?([^";]+)"?/i.exec(ct);
  if (/multipart/i.test(ct) && m) {
    const parts = body.split('--' + m[1]).slice(1).filter(p => !p.startsWith('--')); let plain = '', html = '';
    for (const p of parts) { const r = mimeText(p.replace(/^\r?\n/, '')); if (r.type === 'html') html = html || r.text; else if (r.text) plain = plain || r.text; }
    return {type: plain ? 'plain' : 'html', text: plain || html};
  }
  const txt = mimeDecode(body, head['content-transfer-encoding']);
  if (/text\/html/i.test(ct)) return {type: 'html', text: txt.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, '').replace(/<br\s*\/?>|<\/p>|<\/div>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\n{3,}/g, '\n\n').trim()};
  if (/^text\//i.test(ct) || !/\//.test(ct)) return {type: 'plain', text: txt.trim()};
  return {type: 'other', text: ''};
}
async function handleOf(env, me) {
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS mailbox (handle TEXT PRIMARY KEY, sub TEXT)').run();
  try { await env.DB.prepare('ALTER TABLE mailbox ADD COLUMN idemail TEXT').run(); } catch (e) {}
  if (me.email_verified && me.email) await env.DB.prepare('UPDATE mailbox SET idemail=? WHERE sub=?').bind(String(me.email).toLowerCase(), me.sub).run();
  const ex = await env.DB.prepare('SELECT handle FROM mailbox WHERE sub=?').bind(me.sub).first(); if (ex) return ex.handle;
  let base = (me.email || 'user').split('@')[0].split('+')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 30) || 'user', h = base;
  for (let i = 2; i < 50; i++) { const t = await env.DB.prepare('SELECT 1 x FROM mailbox WHERE handle=?').bind(h).first(); if (!t) break; h = base + i; }
  await env.DB.prepare('INSERT OR IGNORE INTO mailbox VALUES (?,?)').bind(h, me.sub).run(); return h;
}
async function inbound(message, env) {
  await init(env); await mailInit(env);
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS mailbox (handle TEXT PRIMARY KEY, sub TEXT)').run();
  try { await env.DB.prepare('ALTER TABLE mailbox ADD COLUMN idemail TEXT').run(); } catch (e) {}
  const toFull = message.to.toLowerCase(), local = toFull.split('@')[0].split('+')[0], tagless = local + '@' + (toFull.split('@')[1] || '');
  let row = await env.DB.prepare('SELECT sub FROM mailbox WHERE idemail IS NOT NULL AND lower(idemail) IN (?,?)').bind(toFull, tagless).first();
  if (!row) row = await env.DB.prepare('SELECT sub FROM mailbox WHERE handle=?').bind(local).first();
  if (!row) { try { await addrInit(env); row = await env.DB.prepare('SELECT sub FROM mailalias WHERE handle=? AND until>?').bind(local, Date.now()).first(); } catch (e) {} }
  if (!row) { message.setReject('550 No such mailbox'); return; }
  if (message.rawSize > 1500000) { message.setReject('552 Message too large'); return; }
  const raw = await new Response(message.raw).text();
  const cut = raw.search(/\r?\n\r?\n/), h = mimeHeaders(raw.slice(0, cut < 0 ? raw.length : cut)), t = mimeText(raw);
  const subject = (hdrWords(h.subject) || '(no subject)').slice(0, 300), norm = subject.replace(/^((re|fwd?):\s*)+/i, '').trim().toLowerCase();
  const thread = 't' + (await sha(row.sub + '|' + norm)).slice(0, 10);
  const nid = rnd(9), inb = (t.text || '(no text content)').slice(0, 50000), frm = hdrWords(h.from || message.from).slice(0, 300);
  await env.DB.prepare('INSERT INTO mail (id,sub,thread,folder,frm,"to",subject,body,ts,read,star,labels,snooze,status) VALUES (?,?,?,?,?,?,?,?,?,0,0,?,0,?)').bind(nid, row.sub, thread, 'inbox', frm, message.to, subject, inb, Date.now(), '', 'in').run();
  try { await applyMailRules(env, row.sub, {id: nid, frm, to: message.to, subject, body: inb, newsletter: !!h['list-unsubscribe'], handle: local}, false); } catch (e) {}
  try { await autoReply(env, row.sub, local, frm, subject, h); } catch (e) {}
}
async function autoReply(env, sub, handle, frm, subject, h) {
  await msgInit(env);
  const pr = await env.DB.prepare('SELECT * FROM mailprefs WHERE sub=?').bind(sub).first();
  if (!pr || !pr.ar_on || (pr.ar_until && pr.ar_until < Date.now())) return;
  const m = String(frm).match(/<([^>]+)>/), a = (m ? m[1] : String(frm)).trim().toLowerCase();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(a) || /(^|[._-])(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounce|notifications?)([._+-]|@)/.test(a) || a.startsWith(handle + '@')) return;
  if (h['list-unsubscribe'] || /bulk|list|junk/i.test(h.precedence || '') || (h['auto-submitted'] && !/^no$/i.test(h['auto-submitted'].trim()))) return;
  const last = await env.DB.prepare('SELECT ts FROM mailarlog WHERE sub=? AND addr=?').bind(sub, a).first();
  if (last && Date.now() - last.ts < 7 * 864e5) return;
  await env.DB.prepare('INSERT INTO mailarlog (sub,addr,ts) VALUES (?,?,?) ON CONFLICT(sub,addr) DO UPDATE SET ts=excluded.ts').bind(sub, a, Date.now()).run();
  await sendAs(env, sub, handle, [a], (pr.ar_subject || ('Auto-reply: ' + subject)).slice(0, 200), pr.ar_body);
}

async function notesInit(env) {
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, sub TEXT, title TEXT, body TEXT, color TEXT, pinned INTEGER, labels TEXT, state TEXT, updated INTEGER)').run();
}
async function notesApi(req, env, url, me) {
  await notesInit(env);
  const parts = url.pathname.split('/').filter(Boolean), id = parts[2], M = req.method;
  if (M === 'GET') {
    const view = url.searchParams.get('view') || 'notes', q = (url.searchParams.get('q') || '').toLowerCase();
    let rs = (await env.DB.prepare('SELECT * FROM notes WHERE sub=? ORDER BY pinned DESC, updated DESC').bind(me.sub).all()).results;
    rs = rs.filter(n => (view === 'notes' ? n.state === 'active' : n.state === view));
    if (view.startsWith('label:')) rs = (await env.DB.prepare('SELECT * FROM notes WHERE sub=? AND state=? ORDER BY pinned DESC, updated DESC').bind(me.sub, 'active').all()).results.filter(n => (',' + n.labels + ',').includes(',' + view.slice(6) + ','));
    if (q) rs = rs.filter(n => (n.title + ' ' + n.body + ' ' + n.labels).toLowerCase().includes(q));
    const all = (await env.DB.prepare("SELECT labels FROM notes WHERE sub=? AND state='active'").bind(me.sub).all()).results;
    const labels = [...new Set(all.flatMap(r => String(r.labels || '').split(',').map(x => x.trim()).filter(Boolean)))].sort();
    return J({items: rs, labels});
  }
  if (M === 'POST' && !id) {
    const b = await req.json().catch(() => null); if (!b) return J({error:'bad request'}, 400);
    const title = String(b.title || '').slice(0, 200), body = String(b.body || '').slice(0, 100000);
    if (!title && !body) return J({error:'empty note'}, 400);
    const nid = rnd(9);
    await env.DB.prepare('INSERT INTO notes VALUES (?,?,?,?,?,?,?,?,?)').bind(nid, me.sub, title, body, String(b.color || '').slice(0, 12), b.pinned ? 1 : 0, String(b.labels || '').slice(0, 200), 'active', Date.now()).run();
    return J({id: nid}, 201);
  }
  if (!id) return J({error:'not found'}, 404);
  const n = await env.DB.prepare('SELECT * FROM notes WHERE id=? AND sub=?').bind(id, me.sub).first(); if (!n) return J({error:'not found'}, 404);
  if (M === 'PATCH') {
    const b = await req.json().catch(() => ({})); const sets = [], vals = [];
    for (const k of ['title', 'body', 'color', 'labels']) if (k in b) { sets.push(k + '=?'); vals.push(String(b[k] ?? '').slice(0, k === 'body' ? 100000 : 200)); }
    if ('pinned' in b) { sets.push('pinned=?'); vals.push(b.pinned ? 1 : 0); }
    if ('state' in b && ['active', 'archive', 'trash'].includes(b.state)) { sets.push('state=?'); vals.push(b.state); }
    if (!sets.length) return J({ok: true});
    sets.push('updated=?'); vals.push(Date.now());
    await env.DB.prepare('UPDATE notes SET ' + sets.join(',') + ' WHERE id=? AND sub=?').bind(...vals, id, me.sub).run();
    return J({ok: true});
  }
  if (M === 'DELETE') { await env.DB.prepare('DELETE FROM notes WHERE id=? AND sub=?').bind(id, me.sub).run(); return J({ok: true}); }
  return J({error:'method'}, 405);
}
async function searchApi(env, url, me) {
  const q = (url.searchParams.get('q') || '').trim().toLowerCase(); if (q.length < 2) return J({results: []});
  const like = '%' + q.replace(/[%_]/g, '') + '%', out = [];
  await notesInit(env); await mailInit(env);
  const add = (type, rows, f) => rows.forEach(r => out.push({type, ...f(r)}));
  add('event', (await env.DB.prepare('SELECT id,title,start FROM events WHERE sub=? AND (lower(title) LIKE ? OR lower(notes) LIKE ? OR lower(place) LIKE ?) ORDER BY start DESC LIMIT 6').bind(me.sub, like, like, like).all()).results, r => ({title: r.title, sub: String(r.start || '').slice(0, 16).replace('T', ' '), url: '/'}));
  add('contact', (await env.DB.prepare('SELECT id,name,email FROM contacts WHERE sub=? AND (lower(name) LIKE ? OR lower(email) LIKE ? OR lower(org) LIKE ?) LIMIT 6').bind(me.sub, like, like, like).all()).results, r => ({title: r.name || r.email, sub: r.email || '', url: '/'}));
  add('task', (await env.DB.prepare('SELECT id,title,due,done FROM tasks WHERE sub=? AND (lower(title) LIKE ? OR lower(notes) LIKE ?) LIMIT 6').bind(me.sub, like, like).all()).results, r => ({title: r.title, sub: (r.done ? 'Done' : 'Open') + (r.due ? ' · due ' + r.due : ''), url: '/'}));
  add('note', (await env.DB.prepare("SELECT id,title,body FROM notes WHERE sub=? AND state!='trash' AND (lower(title) LIKE ? OR lower(body) LIKE ?) ORDER BY updated DESC LIMIT 6").bind(me.sub, like, like).all()).results, r => ({title: r.title || String(r.body).slice(0, 60), sub: 'Note', url: '/notes'}));
  add('sheet', (await env.DB.prepare('SELECT id,title FROM sheets WHERE sub=? AND lower(title) LIKE ? ORDER BY updated DESC LIMIT 6').bind(me.sub, like).all()).results, r => ({title: r.title, sub: 'Sheet', url: '/sheet?id=' + r.id}));
  add('mail', (await env.DB.prepare("SELECT id,subject,frm FROM mail WHERE sub=? AND folder!='trash' AND (lower(subject) LIKE ? OR lower(body) LIKE ? OR lower(frm) LIKE ?) ORDER BY ts DESC LIMIT 6").bind(me.sub, like, like, like).all()).results, r => ({title: r.subject, sub: String(r.frm).split('<')[0].trim(), url: '/mail'}));
  return J({results: out});
}
const NOTESCSS = String.raw`:root{--p:#ff3d9a;--bg:#f6f6f7;--c:#fff;--t:#111;--m:#71717a;--l:#e8e8ea;--sel:#fff0f7;--n1:#fff1d6;--n2:#dff5e6;--n3:#dcecff;--n4:#f1e2ff;--n5:#ffe0ea}
@media(prefers-color-scheme:dark){:root{--bg:#0b0b0d;--c:#151518;--t:#f4f4f5;--m:#a1a1aa;--l:#26262a;--sel:#2a1220;--n1:#3b2f14;--n2:#163222;--n3:#17283d;--n4:#2d1c3d;--n5:#3d1827}}
*{box-sizing:border-box}html,body{height:100%}body{margin:0;font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;background:var(--bg);color:var(--t);display:flex;flex-direction:column}
header{display:flex;align-items:center;gap:14px;padding:10px 18px;background:var(--c);border-bottom:1px solid var(--l)}
.logo{font-weight:800;font-size:22px}.logo i{color:var(--p);font-style:normal}
.apps{display:flex;gap:4px}.apps a{color:var(--m);text-decoration:none;font-weight:600;padding:7px 13px;border-radius:10px}.apps a.on{background:var(--t);color:var(--bg)}
#q{flex:1;max-width:560px;margin:0 auto;border:1px solid var(--l);background:var(--bg);color:var(--t);border-radius:12px;padding:10px 14px;font:inherit}#q:focus{outline:2px solid var(--p);background:var(--c)}
.who{color:var(--m);font-size:13px}.who a{margin-left:12px;color:var(--m)}
.app{flex:1;display:flex;min-height:0}.side{width:220px;padding:14px 8px;border-right:1px solid var(--l);overflow:auto}
.f{padding:9px 14px;border-radius:0 24px 24px 0;margin-right:8px;cursor:pointer;color:var(--m);font-weight:600}.f:hover{background:var(--l)}.f.on{background:var(--sel);color:var(--p)}
.main{flex:1;overflow:auto;padding:22px}
#cmp{max-width:560px;margin:0 auto 26px;background:var(--c);border:1px solid var(--l);border-radius:14px;box-shadow:0 2px 10px #0001;overflow:hidden}
#cmp input,#cmp textarea,.ed input,.ed textarea{width:100%;border:0;background:transparent;color:var(--t);font:inherit;padding:12px 16px;resize:none;outline:0}
#cmp #ct,#cmp #cl{font-weight:700;display:none}#cmp.open #ct,#cmp.open #cl{display:block}#cmp #cl{font-weight:400}
.bar{display:none;align-items:center;gap:6px;padding:6px 10px 10px}#cmp.open .bar{display:flex}
.sw{width:22px;height:22px;border-radius:50%;border:1px solid var(--l);cursor:pointer}.sw.on{outline:2px solid var(--p)}
.btn{border:0;background:var(--p);color:#fff;font:inherit;font-weight:700;padding:8px 16px;border-radius:10px;cursor:pointer}.btn.g{background:none;color:var(--m)}
#grid{columns:240px;column-gap:14px;max-width:1100px;margin:0 auto}
.card{break-inside:avoid;margin:0 0 14px;border:1px solid var(--l);border-radius:14px;padding:14px 16px;background:var(--c);cursor:pointer;position:relative;transition:box-shadow .15s}
.card:hover{box-shadow:0 4px 16px #0002}.card h4{margin:0 0 6px;font-size:15px}.card .b{white-space:pre-wrap;word-break:break-word;color:var(--t);opacity:.88;max-height:260px;overflow:hidden}
.card .pin{position:absolute;right:10px;top:10px;opacity:0;color:var(--m)}.card:hover .pin,.card.pinned .pin{opacity:1}.card.pinned .pin{color:var(--p)}
.chip{display:inline-block;margin:8px 4px 0 0;padding:2px 9px;border-radius:99px;background:var(--l);font-size:12px;color:var(--m)}
.ck{display:flex;gap:8px;align-items:flex-start}.ck.d span{text-decoration:line-through;opacity:.6}
.empty{text-align:center;color:var(--m);margin-top:80px}
#md{position:fixed;inset:0;background:#0007;display:none;align-items:center;justify-content:center;z-index:9}#md.on{display:flex}
.ed{width:min(620px,94vw);max-height:90vh;overflow:auto;border-radius:16px;border:1px solid var(--l)}
.ed .bar{display:flex;flex-wrap:wrap}.ed textarea{min-height:200px}.ed .acts{display:flex;gap:6px;flex-wrap:wrap;padding:0 10px 12px}
.ed .acts button{border:1px solid var(--l);background:var(--c);color:var(--t);border-radius:9px;padding:6px 11px;font:inherit;cursor:pointer}
#sr{position:absolute;top:50px;left:50%;transform:translateX(-50%);width:min(560px,92vw);background:var(--c);border:1px solid var(--l);border-radius:12px;box-shadow:0 10px 30px #0003;display:none;z-index:8;overflow:hidden}
#sr a{display:flex;gap:10px;padding:9px 14px;text-decoration:none;color:var(--t);border-bottom:1px solid var(--l)}#sr a:hover{background:var(--sel)}#sr b{width:62px;color:var(--p);font-size:11px;text-transform:uppercase;padding-top:2px}#sr small{display:block;color:var(--m)}
#toast{position:fixed;bottom:22px;left:50%;transform:translateX(-50%);background:var(--t);color:var(--bg);padding:10px 18px;border-radius:12px;display:none;z-index:20}
@media(max-width:720px){.side{display:none}.main{padding:12px}}`;
const NOTESJS = String.raw`
const $=s=>document.querySelector(s),E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const api=async(m,p,b)=>{const r=await fetch('/api/'+p,{method:m,headers:{'content-type':'application/json'},body:b?JSON.stringify(b):undefined});return r.json()};
const COLORS=['','n1','n2','n3','n4','n5'];let view='notes',q='',items=[],labels=[],cur=null,ccol='',ecol='';
const bg=c=>c?'background:var(--'+c+')':'';
function toast(s){const e=$('#toast');e.textContent=s;e.style.display='block';clearTimeout(window._t);window._t=setTimeout(()=>e.style.display='none',2400)}
function body(t){return E(t).split('\n').map(l=>{const m=l.match(/^- \[( |x)\] (.*)$/);return m?'<div class="ck'+(m[1]==='x'?' d':'')+'"><input type=checkbox disabled'+(m[1]==='x'?' checked':'')+'><span>'+m[2]+'</span></div>':l}).join('\n')}
async function load(){const r=await api('GET','notes?view='+encodeURIComponent(view)+(q?'&q='+encodeURIComponent(q):''));items=r.items;labels=r.labels;draw()}
function draw(){const side=[['notes','Notes'],['archive','Archive'],['trash','Trash']].map(([k,l])=>'<div class="f'+(view===k?' on':'')+'" data-v="'+k+'">'+l+'</div>').join('')+(labels.length?'<div style="margin:14px 14px 4px;color:var(--m);font-size:11px;text-transform:uppercase">Labels</div>'+labels.map(l=>'<div class="f'+(view==='label:'+l?' on':'')+'" data-v="label:'+E(l)+'">'+E(l)+'</div>').join(''):'');$('#fl').innerHTML=side;
$('#grid').innerHTML=items.length?items.map((n,i)=>'<div class="card'+(n.pinned?' pinned':'')+'" data-i="'+i+'" style="'+bg(n.color)+'"><span class=pin>'+(n.pinned?'Pinned':'Pin')+'</span>'+(n.title?'<h4>'+E(n.title)+'</h4>':'')+'<div class=b>'+body(n.body)+'</div>'+String(n.labels||'').split(',').filter(x=>x.trim()).map(l=>'<span class=chip>'+E(l.trim())+'</span>').join('')+'</div>').join(''):'<div class=empty>'+(q?'No notes match.':view==='trash'?'Trash is empty.':view==='archive'?'Nothing archived.':'Notes you add appear here.')+'</div>'}
function sw(id,sel,fn){$(id).innerHTML=COLORS.map(c=>'<span class="sw'+(c===sel?' on':'')+'" data-c="'+c+'" style="'+(c?'background:var(--'+c+')':'background:var(--c)')+'"></span>').join('');$(id).onclick=e=>{const c=e.target.dataset.c;if(c===undefined)return;fn(c)}}
function openC(){$('#cmp').classList.add('open');sw('#csw',ccol,c=>{ccol=c;$('#cmp').style.background=c?'var(--'+c+')':'';openC()})}
async function addNote(){const t=$('#ct').value.trim(),b=$('#cb').value.trim();if(t||b){await api('POST','notes',{title:t,body:b,color:ccol,labels:$('#cl').value});toast('Note added')}$('#ct').value=$('#cb').value=$('#cl').value='';ccol='';$('#cmp').classList.remove('open');$('#cmp').style.background='';load()}
function edit(n){cur=n;ecol=n.color||'';$('#ed').style.background=ecol?'var(--'+ecol+')':'var(--c)';$('#et').value=n.title||'';$('#eb').value=n.body||'';$('#el').value=n.labels||'';const tr=n.state==='trash';$('#acts').innerHTML=(tr?'<button data-a=restore>Restore</button><button data-a=purge>Delete forever</button>':'<button data-a=pin>'+(n.pinned?'Unpin':'Pin')+'</button><button data-a=task>Make task</button><button data-a=event>Add to calendar</button><button data-a=check>Add checklist item</button><button data-a=archive>'+(n.state==='archive'?'Unarchive':'Archive')+'</button><button data-a=trash>Delete</button>');eSw();$('#md').classList.add('on')}
function eSw(){sw('#esw',ecol,c=>{ecol=c;$('#ed').style.background=c?'var(--'+c+')':'var(--c)';eSw()})}
async function save(){if(!cur)return;await api('PATCH','notes/'+cur.id,{title:$('#et').value,body:$('#eb').value,labels:$('#el').value,color:ecol});$('#md').classList.remove('on');cur=null;load()}
async function act(a){const n=cur;if(a==='pin'){await api('PATCH','notes/'+n.id,{pinned:n.pinned?0:1,title:$('#et').value,body:$('#eb').value,color:ecol,labels:$('#el').value})}
else if(a==='archive'){await api('PATCH','notes/'+n.id,{state:n.state==='archive'?'active':'archive'});toast('Done')}
else if(a==='trash'){await api('PATCH','notes/'+n.id,{state:'trash'});toast('Moved to trash')}
else if(a==='restore'){await api('PATCH','notes/'+n.id,{state:'active'});toast('Restored')}
else if(a==='purge'){await api('DELETE','notes/'+n.id);toast('Deleted')}
else if(a==='task'){await api('POST','tasks',{title:$('#et').value||$('#eb').value.split('\n')[0].slice(0,100),notes:'From note: '+(n.title||'untitled')});toast('Task created in Mynd Tasks');return}
else if(a==='event'){const d=prompt('Date and time (YYYY-MM-DD HH:MM)',new Date(Date.now()+864e5).toISOString().slice(0,10)+' 09:00');if(!d)return;const s=d.trim().replace(' ','T');await api('POST','events',{title:$('#et').value||$('#eb').value.split('\n')[0].slice(0,100),start:s,end:s,allday:0,notes:'From note: '+(n.title||'untitled')});toast('Added to Mynd Calendar');return}
else if(a==='check'){$('#eb').value+=($('#eb').value&&!$('#eb').value.endsWith('\n')?'\n':'')+'- [ ] ';$('#eb').focus();return}
$('#md').classList.remove('on');cur=null;load()}
$('#fl').onclick=e=>{const v=e.target.dataset.v;if(v){view=v;q='';$('#q').value='';load()}};
$('#grid').onclick=e=>{const c=e.target.closest('.card');if(c)edit(Object.assign({state:view==='trash'?'trash':view==='archive'?'archive':'active'},items[+c.dataset.i]))};
$('#ct').onfocus=$('#cb').onfocus=openC;$('#cadd').onclick=addNote;$('#cx').onclick=()=>{$('#ct').value=$('#cb').value='';$('#cmp').classList.remove('open')};
$('#esave').onclick=save;$('#acts').onclick=e=>{const a=e.target.dataset.a;if(a)act(a)};$('#md').onclick=e=>{if(e.target.id==='md')save()};
$('#eb').onkeydown=e=>{if(e.key==='Enter'){const v=$('#eb').value,i=v.lastIndexOf('\n',$('#eb').selectionStart-1)+1,l=v.slice(i,$('#eb').selectionStart);if(/^- \[[ x]\] .+/.test(l)){e.preventDefault();document.execCommand('insertText',false,'\n- [ ] ')}else if(l==='- [ ] '){e.preventDefault();$('#eb').setRangeText('',i,i+6,'end')}}};
let st;$('#q').oninput=()=>{clearTimeout(st);const v=$('#q').value.trim();st=setTimeout(async()=>{if(v.length<2){$('#sr').style.display='none';return}const r=await api('GET','search?q='+encodeURIComponent(v));$('#sr').innerHTML=r.results.length?r.results.map(x=>'<a href="'+x.url+'"><b>'+x.type+'</b><span>'+E(x.title)+'<small>'+E(x.sub)+'</small></span></a>').join(''):'<a><span>No results<small>Search covers calendar, contacts, tasks, notes and mail</small></span></a>';$('#sr').style.display='block'},200)};
document.addEventListener('click',e=>{if(!e.target.closest('#sr')&&e.target.id!=='q')$('#sr').style.display='none'});
document.addEventListener('keydown',e=>{if(e.key==='/'&&!/INPUT|TEXTAREA/.test(document.activeElement.tagName)){e.preventDefault();$('#q').focus()}if(e.key==='Escape'){$('#md').classList.remove('on');$('#sr').style.display='none'}});
load();`;
function notesPage(me) {
  return H('<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Mynd Notes</title><style>' + NOTESCSS + '</style><header><div class=logo>M<i>.</i></div><div class=apps><a href="/">Calendar</a><a href="/mail">Mail</a><a href="/notes" class=on>Notes</a><a href="/sheets">Sheets</a></div><input id=q placeholder="Search everything ( / )" autocomplete=off><div id=sr></div><div class=who>' + esc(me.name) + '<a href="/logout">Sign out</a></div></header><div class=app><div class=side id=fl></div><div class=main><div id=cmp><input id=ct placeholder="Title"><textarea id=cb rows=2 placeholder="Take a note... (use - [ ] for a checklist)"></textarea><input id=cl placeholder="Labels, comma separated" style="font-size:13px"><div class=bar><span id=csw style="display:flex;gap:6px;flex:1"></span><button class="btn g" id=cx>Cancel</button><button class=btn id=cadd>Add note</button></div></div><div id=grid></div></div></div><div id=md><div class=ed id=ed><input id=et placeholder=Title style="font-weight:700;font-size:17px"><textarea id=eb></textarea><input id=el placeholder="Labels, comma separated" style="font-size:13px"><div class=bar><span id=esw style="display:flex;gap:6px;flex:1"></span><button class=btn id=esave>Done</button></div><div class=acts id=acts></div></div></div><div id=toast></div><script>' + NOTESJS + '</script>');
}


// Mynd Sheets: collaborative-style spreadsheets in the browser, powered by Univer (Apache-2.0,
// https://univer.ai) loaded from CDN. Snapshots stored per-account in D1. Part of Mynd Workspace.
const SHEETSCSS = String.raw`:root{--p:#ff3d9a;--bg:#f6f6f7;--c:#fff;--t:#111;--m:#71717a;--l:#e8e8ea}
@media(prefers-color-scheme:dark){:root{--bg:#0b0b0d;--c:#151518;--t:#f4f4f5;--m:#a1a1aa;--l:#26262a}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--t);font:15px/1.5 Inter,system-ui,-apple-system,Segoe UI,sans-serif}
header{display:flex;align-items:center;gap:16px;padding:12px 22px;background:var(--c);border-bottom:1px solid var(--l)}
.logo{font-weight:800;font-size:20px;text-decoration:none;color:var(--t)}.logo i{color:var(--p);font-style:normal}
nav{display:flex;gap:2px}nav a{color:var(--m);text-decoration:none;font-weight:600;font-size:14px;padding:7px 12px;border-radius:9px}nav a.on{background:var(--t);color:var(--c)}
.who{margin-left:auto;color:var(--m);font-size:13px}.who a{color:var(--m);margin-left:10px}
.wrap{max-width:860px;margin:26px auto;padding:0 18px}.bar2{display:flex;align-items:center;gap:12px;margin-bottom:16px}.bar2 h1{margin:0;font-size:24px;flex:1;letter-spacing:-.02em}
.list{display:grid;gap:10px}.row{display:flex;align-items:center;gap:14px;background:var(--c);border:1px solid var(--l);border-radius:14px;padding:14px 18px}.row .t{font-weight:600;text-decoration:none;flex:1}.row .t:hover{color:var(--p)}
.m{color:var(--m);font-size:13px}
.btn{background:var(--p);color:#fff;border:0;border-radius:10px;padding:9px 16px;font:inherit;font-weight:600;cursor:pointer}.btn.g{background:transparent;color:var(--t);border:1px solid var(--l);padding:7px 12px;font-size:13px}`;

const SHEETLISTJS = String.raw`
const E=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function load(){const r=await(await fetch('/api/sheets')).json();document.getElementById('list').innerHTML=r.length?r.map(s=>'<div class=row><a class=t href="/sheet?id='+s.id+'">'+E(s.title)+'</a><span class=m>'+new Date(s.updated).toLocaleString()+'</span><button class="btn g" data-d="'+s.id+'">Delete</button></div>').join(''):'<div class="row m">No sheets yet. Create your first one.</div>'}
document.getElementById('add').onclick=async()=>{const r=await fetch('/api/sheets',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});const j=await r.json();if(j.id)location.href='/sheet?id='+j.id};
document.addEventListener('click',async e=>{const d=e.target.closest('[data-d]');if(d&&confirm('Delete this sheet?')){await fetch('/api/sheets/'+d.dataset.d,{method:'DELETE'});load()}});
load();`;

const SHEETEDCSS = String.raw`html,body{margin:0;padding:0;height:100%;font:14px/1.4 Inter,system-ui,-apple-system,Segoe UI,sans-serif}
#app{height:calc(100vh - 51px)}
.bar2{display:flex;align-items:center;gap:10px;height:51px;padding:0 14px;border-bottom:1px solid #e8e8ea;background:#fff;box-sizing:border-box}
@media(prefers-color-scheme:dark){.bar2{background:#151518;border-color:#26262a;color:#f4f4f5}.bar2 input{background:#0b0b0d;color:#f4f4f5}}
.back{color:#71717a;text-decoration:none;font-weight:600;white-space:nowrap;font-size:13px}.back:hover{color:#ff3d9a}
#t{border:1px solid transparent;background:transparent;color:inherit;font:inherit;font-weight:700;font-size:15px;padding:6px 10px;border-radius:8px;min-width:100px;width:260px}
#t:hover,#t:focus{border-color:#e8e8ea;outline:none}
#st{color:#71717a;font-size:12px;margin-left:auto;white-space:nowrap}
.btn{background:#ff3d9a;color:#fff;border:0;border-radius:9px;padding:7px 14px;font:inherit;font-weight:600;cursor:pointer;font-size:13px}`;

const SHEETEDJS = String.raw`
const SHEET_ID=new URLSearchParams(location.search).get('id');
const cdnBases=['https://cdn.jsdelivr.net/npm/','https://unpkg.com/'];
async function loadResource(path,tag){tag=tag||'script';for(const base of cdnBases){const el=document.createElement(tag);const url=base+path;el.crossOrigin='anonymous';if(tag==='link'){el.rel='stylesheet';el.href=url}else{el.src=url}
try{await new Promise((res,rej)=>{el.onload=()=>res();el.onerror=()=>rej(new Error(url));document.head.appendChild(el)});return}catch(e){el.remove()}}
throw new Error('Could not load '+path)}
const styles=['@univerjs/design@1.6.2/lib/index.css','@univerjs/ui@1.6.2/lib/index.css','@univerjs/docs-ui@1.6.2/lib/index.css','@univerjs/sheets-ui@1.6.2/lib/index.css','@univerjs/sheets-formula-ui@1.6.2/lib/index.css','@univerjs/sheets-numfmt-ui@1.6.2/lib/index.css'];
const reactScripts=['react@18.3.1/umd/react.production.min.js','react-dom@18.3.1/umd/react-dom.production.min.js'];
const sdkScripts=['rxjs@7.8.2/dist/bundles/rxjs.umd.min.js','@wendellhu/redi@1.1.3/dist/umd/index.js','@wendellhu/redi@1.1.3/dist/umd/react-bindings/index.js','@univerjs/themes@1.6.2/lib/umd/index.js','@univerjs/protocol@1.6.2/lib/umd/index.js','@univerjs/core@1.6.2/lib/umd/index.js','@univerjs/network@1.6.2/lib/umd/index.js','@univerjs/rpc@1.6.2/lib/umd/index.js','@univerjs/design@1.6.2/lib/umd/index.js','@univerjs/engine-render@1.6.2/lib/umd/index.js','@univerjs/engine-formula@1.6.2/lib/umd/index.js','@univerjs/drawing@1.6.2/lib/umd/index.js','@univerjs/telemetry@1.6.2/lib/umd/index.js','@univerjs/ui@1.6.2/lib/umd/index.js','@univerjs/docs@1.6.2/lib/umd/index.js','@univerjs/docs-ui@1.6.2/lib/umd/index.js','@univerjs/sheets@1.6.2/lib/umd/index.js','@univerjs/sheets-ui@1.6.2/lib/umd/index.js','@univerjs/sheets-formula@1.6.2/lib/umd/index.js','@univerjs/sheets-formula-ui@1.6.2/lib/umd/index.js','@univerjs/sheets-numfmt@1.6.2/lib/umd/index.js','@univerjs/sheets-numfmt-ui@1.6.2/lib/umd/index.js','@univerjs/core@1.6.2/lib/umd/facade.js','@univerjs/engine-formula@1.6.2/lib/umd/facade.js','@univerjs/ui@1.6.2/lib/umd/facade.js','@univerjs/docs@1.6.2/lib/umd/facade.js','@univerjs/docs-ui@1.6.2/lib/umd/facade.js','@univerjs/sheets@1.6.2/lib/umd/facade.js','@univerjs/sheets-ui@1.6.2/lib/umd/facade.js','@univerjs/sheets-formula@1.6.2/lib/umd/facade.js','@univerjs/sheets-numfmt@1.6.2/lib/umd/facade.js','@univerjs/design@1.6.2/lib/umd/locale/en-US.js','@univerjs/ui@1.6.2/lib/umd/locale/en-US.js','@univerjs/sheets@1.6.2/lib/umd/locale/en-US.js','@univerjs/sheets-ui@1.6.2/lib/umd/locale/en-US.js','@univerjs/docs-ui@1.6.2/lib/umd/locale/en-US.js','@univerjs/sheets-formula-ui@1.6.2/lib/umd/locale/en-US.js','@univerjs/sheets-numfmt-ui@1.6.2/lib/umd/locale/en-US.js'];
function setSt(s){document.getElementById('st').textContent=s}
async function main(){
for(const p of styles)await loadResource(p,'link');
for(const p of reactScripts)await loadResource(p);
React.jsx=(type,props,key)=>React.createElement(type,key===undefined?props:Object.assign({},props,{key:key}));React.jsxs=React.jsx;
for(const p of sdkScripts)await loadResource(p);
document.getElementById('app').textContent='';
const {Univer,LocaleType,mergeLocales,UniverInstanceType}=UniverCore;
const {FUniver}=UniverCoreFacade;
const univer=new Univer({locale:LocaleType.EN_US,locales:{[LocaleType.EN_US]:mergeLocales(UniverDesignEnUS,UniverUiEnUS,UniverSheetsEnUS,UniverSheetsUiEnUS,UniverDocsUiEnUS,UniverSheetsFormulaUiEnUS,UniverSheetsNumfmtUiEnUS)}});
univer.registerPlugin(UniverEngineRender.UniverRenderEnginePlugin);
univer.registerPlugin(UniverEngineFormula.UniverFormulaEnginePlugin);
univer.registerPlugin(UniverUi.UniverUIPlugin,{container:'app'});
univer.registerPlugin(UniverDocs.UniverDocsPlugin);
univer.registerPlugin(UniverDocsUi.UniverDocsUIPlugin);
univer.registerPlugin(UniverSheets.UniverSheetsPlugin);
univer.registerPlugin(UniverSheetsUi.UniverSheetsUIPlugin);
univer.registerPlugin(UniverSheetsFormula.UniverSheetsFormulaPlugin);
univer.registerPlugin(UniverSheetsFormulaUi.UniverSheetsFormulaUIPlugin);
univer.registerPlugin(UniverSheetsNumfmt.UniverSheetsNumfmtPlugin);
univer.registerPlugin(UniverSheetsNumfmtUi.UniverSheetsNumfmtUIPlugin);
const st=await(await fetch('/api/sheets/'+SHEET_ID)).json();
if(st.error){setSt('Sheet not found');return}
let snap=null;try{snap=st.data?JSON.parse(st.data):null}catch(e){}
document.getElementById('t').value=st.title||'Untitled sheet';
univer.createUnit(UniverInstanceType.UNIVER_SHEET,snap||{});
const univerAPI=FUniver.newAPI(univer);
window.univerAPI=univerAPI;
let dirty=false,saving=false;
try{univerAPI.onCommandExecuted(function(){dirty=true})}catch(e){dirty=true}
async function save(manual){
if(saving)return;if(!dirty&&!manual)return;
saving=true;setSt('Saving...');
try{const data=JSON.stringify(univerAPI.getActiveWorkbook().save());
const r=await fetch('/api/sheets/'+SHEET_ID,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({title:document.getElementById('t').value,data:data}),keepalive:true});
if(r.ok){dirty=false;setSt('Saved '+new Date().toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}))}else{setSt('Save failed')}
}catch(e){setSt('Save failed')}
saving=false}
setInterval(save,12000);
window.addEventListener('beforeunload',function(){if(dirty)save()});
document.getElementById('sv').onclick=function(){save(true)};
document.getElementById('t').oninput=function(){dirty=true};
setSt('Ready')}
main().catch(function(err){console.error(err);const a=document.getElementById('app');a.style.cssText='padding:24px;font:14px/1.5 system-ui;white-space:pre-wrap';a.textContent='Mynd Sheets could not load. Check your connection and refresh the page.\n'+err.message});`;

function sheetsPage(me) {
  return H('<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Mynd Sheets</title><style>' + SHEETSCSS + '</style><header><a class=logo href="/">M<i>.</i></a><nav><a href="/">Calendar</a><a href="/mail">Mail</a><a href="/notes">Notes</a><a href="/drive">Drive</a><a href="/booking">Booking</a><a href="/sheets" class=on>Sheets</a></nav><div class=who>' + esc(me.name) + '<a href="/logout">Sign out</a></div></header><div class=wrap><div class=bar2><h1>Sheets</h1><button class=btn id=add>New sheet</button></div><div class=list id=list></div></div><script>' + SHEETLISTJS + '</script>');
}
function sheetEditPage(me) {
  return H('<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Mynd Sheets</title><style>' + SHEETEDCSS + '</style><div class=bar2><a class=back href="/sheets">&larr; Sheets</a><input id=t value="Loading..." spellcheck=false><span id=st></span><button class=btn id=sv>Save</button></div><div id=app><p style="padding:24px;font-family:system-ui">Loading Mynd Sheets...</p></div><script>' + SHEETEDJS + '</script>', 200, {'content-security-policy': CSPCDN});
}

// Mynd Mail Rules: Mailflare-style rules UI (AGPL-3.0 port, attribution in header comment).
const MRULCSS = String.raw`:root{--p:#ff3d9a;--bg:#f6f6f7;--c:#fff;--t:#111;--m:#71717a;--l:#e8e8ea;--sel:#ffe3f1}
*{box-sizing:border-box}body{margin:0;font:14px/1.5 Inter,ui-sans-serif,system-ui,sans-serif;background:var(--bg);color:var(--t)}
header{display:flex;align-items:center;gap:14px;padding:12px 20px;background:var(--c);border-bottom:1px solid var(--l)}
.logo{font-weight:800;font-size:20px;letter-spacing:-1px;text-decoration:none;color:var(--t)}.logo i{color:var(--p);font-style:normal}
nav{display:flex;gap:4px}nav a{color:var(--m);text-decoration:none;font-weight:550;padding:6px 11px;border-radius:9px}nav a:hover{background:var(--sel)}nav a.on{background:var(--sel);color:var(--p);font-weight:650}
.who{margin-left:auto;color:var(--m);font-size:13px}.who a{color:var(--m);margin-left:10px}
.wrap{max-width:820px;margin:24px auto;padding:0 16px}
.bar2{display:flex;align-items:center;gap:10px;margin-bottom:14px}h1{font-size:22px;margin:0;letter-spacing:-.02em;flex:1}
.btn{background:var(--p);color:#fff;border:0;padding:9px 16px;border-radius:10px;font:inherit;font-weight:600;cursor:pointer}.btn.g{background:var(--c);color:var(--t);border:1px solid var(--l)}
.card{background:var(--c);border:1px solid var(--l);border-radius:14px;padding:16px;margin-bottom:14px}
.row{display:flex;align-items:center;gap:10px;padding:10px 4px;border-bottom:1px solid var(--l)}.row:last-child{border:0}
.row .d{flex:1}.row .m{color:var(--m);font-size:12px}
select,input{font:inherit;padding:8px 10px;border:1px solid var(--l);border-radius:9px;background:var(--c);color:var(--t)}
.off{opacity:.45}
#tst pre{background:var(--bg);border-radius:9px;padding:10px;font-size:12px;white-space:pre-wrap}`;
const MRULJS = String.raw`const E=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const api=async(m,p,b)=>{const r=await fetch('/api/mail/rules'+p,{method:m,headers:{'content-type':'application/json'},body:b?JSON.stringify(b):undefined});return r.json()};
const FL={from:'From',to:'To',subject:'Subject',any:'Anything'},OP={contains:'contains',is:'is exactly',newsletter:'is a newsletter'},AC={folder:'move to folder',label:'add label',star:'star it',read:'mark read',forward:'forward to'};
function describe(r){return 'If <b>'+FL[r.field]+'</b> '+OP[r.op]+(r.op==='newsletter'?'':' &ldquo;'+E(r.value)+'&rdquo;')+' &rarr; '+AC[r.act]+(r.arg?' <b>'+E(r.arg)+'</b>':'')}
async function load(){const r=await api('GET','');const el=document.getElementById('list');el.innerHTML=r.items.length?r.items.map(x=>'<div class="row'+(x.enabled?'':' off')+'"><span class=d>'+describe(x)+'</span><button class="btn g" data-t="'+x.id+'">'+(x.enabled?'Disable':'Enable')+'</button><button class="btn g" data-d="'+x.id+'">Delete</button></div>').join(''):'<div class="row m">No rules yet. Rules run on new mail as it arrives.</div>'}
function syncArg(){const a=document.getElementById('act').value,o=document.getElementById('op').value;document.getElementById('arg').style.display=(a==='star'||a==='read')?'none':'';document.getElementById('val').style.display=o==='newsletter'?'none':''}
document.getElementById('op').onchange=syncArg;document.getElementById('act').onchange=syncArg;syncArg();
document.getElementById('add').onclick=async()=>{const b={field:document.getElementById('field').value,op:document.getElementById('op').value,value:document.getElementById('val').value,act:document.getElementById('act').value,arg:document.getElementById('arg').value};const r=await api('POST','',b);if(r.error){alert(r.error);return}document.getElementById('val').value='';document.getElementById('arg').value='';load()};
document.getElementById('run').onclick=async()=>{const b={test:true,from:document.getElementById('tf').value,to:document.getElementById('tt').value,subject:document.getElementById('ts').value,newsletter:document.getElementById('tn').checked};const r=await api('POST','',b);document.getElementById('tout').textContent=r.matched&&r.matched.length?r.matched.map(x=>'- '+x.act+(x.arg?' '+x.arg:'')).join('\n'):'No rules matched.'};
document.addEventListener('click',async e=>{const t=e.target.closest('[data-t]');if(t){const cur=t.textContent==='Disable';await api('PATCH','/'+t.dataset.t,{enabled:!cur});load();return}const d=e.target.closest('[data-d]');if(d&&confirm('Delete this rule?')){await api('DELETE','/'+d.dataset.d);load()}});
load();`;
function mailSettingsPage(me) {
  const css = "*{box-sizing:border-box}body{margin:0;background:#f6f8fc;color:#171717;font:14px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;padding:0}\n.top{display:flex;align-items:center;gap:14px;padding:8px 16px}.brand{display:flex;align-items:center;gap:10px;text-decoration:none;color:inherit}.mlogo{width:30px;height:30px;border-radius:9px;background:linear-gradient(135deg,#2563eb,#7c3aed);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700}.top a.bk{margin-left:auto;color:#1d4ed8;text-decoration:none;font-size:13px}\n.wrap{max-width:860px;margin:8px auto 60px;padding:0 16px}h1{font-size:22px;font-weight:500;margin:10px 0 14px}.tabs{display:flex;gap:4px;border-bottom:1px solid #dfe3ea;margin-bottom:18px;overflow-x:auto}.tabs button{padding:10px 16px;color:#525252;border-bottom:2px solid transparent;white-space:nowrap}.tabs button.on{color:#1d4ed8;border-color:#1d4ed8;font-weight:600}\n.card{background:#fff;border-radius:16px;padding:20px;box-shadow:0 1px 2px #0001;margin-bottom:16px}.card h2{font-size:15px;margin:0 0 4px}.sub{color:#737373;font-size:13px;margin:0 0 14px}label{display:block;font-size:13px;font-weight:500;margin:12px 0 5px}.inp,select,textarea{border:1px solid #d4d4d8;border-radius:10px;padding:9px 12px;font:inherit;background:#fff;width:100%;outline:none}.inp:focus,select:focus,textarea:focus{border-color:#2563eb;box-shadow:0 0 0 2px #dbeafe}textarea{min-height:130px;resize:vertical}\n.btn{background:#2563eb;color:#fff;border-radius:9999px;padding:9px 18px;font-weight:500;display:inline-flex;gap:6px;text-decoration:none}.btn:hover{background:#1d4ed8}.btn:disabled{opacity:.5}.btn.g{background:none;color:#404040;border:1px solid #d4d4d8}.btn.g:hover{background:#f3f4f6}.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.row>*{flex:1;min-width:130px}.row .btn{flex:none}\n.rl{display:flex;align-items:center;gap:12px;padding:12px 4px;border-top:1px solid #eef0f4}.rl:first-child{border-top:0}.rl .d{flex:1;min-width:0}.rl b{font-weight:600}.rl small{display:block;color:#737373}.sw{position:relative;width:38px;height:22px;flex:none}.sw input{opacity:0;width:100%;height:100%;position:absolute;margin:0;cursor:pointer;z-index:1}.sw i{position:absolute;inset:0;background:#d4d4d8;border-radius:11px;transition:.15s}.sw i:after{content:'';position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;transition:.15s}.sw input:checked+i{background:#2563eb}.sw input:checked+i:after{left:19px}\n.x{color:#b91c1c;width:30px;height:30px;border-radius:50%}.x:hover{background:#fee2e2}.mv{width:28px;height:28px;border-radius:50%;color:#525252}.mv:hover{background:#eef0f4}.emp{color:#737373;padding:18px 4px}.ok{color:#15803d;font-size:13px}.er{color:#b91c1c;font-size:13px}.pill{display:inline-block;background:#e9eef6;border-radius:9999px;padding:1px 9px;font-size:12px;margin-right:4px}\n#toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);background:#202124;color:#fff;padding:11px 18px;border-radius:10px;opacity:0;transition:.2s;pointer-events:none}#toast.on{opacity:1}#toast.err{background:#b91c1c}\n:root{--c1:oklch(.141 0 0);--c3:oklch(.51 0 0);--c5:oklch(.871 0 0);--c7:oklch(.92 0 0);--c8:oklch(.967 0 0);--c9:oklch(1 0 0);--ac:oklch(.65 .22 45);--act:oklch(.52 .22 45);--hov:color-mix(in oklch,oklch(.141 0 0) 5%,transparent);--el1:0 0 0 .75px oklch(.141 0 0/.06),0 .5px .5px oklch(.141 0 0/.04),0 1px 3px oklch(.141 0 0/.04)}\nbody{font-family:'Inter Variable',Inter,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;background:var(--c8);color:var(--c1);font-size:13.5px;letter-spacing:-.003em}\n.mlogo{background:var(--c1);color:var(--c9)}.top a.bk{color:var(--c3)}\nh1{font-size:20px;font-weight:600;letter-spacing:-.01em}\n.tabs{border-bottom:1px solid var(--c7)}.tabs button{color:var(--c3);font-weight:500;border-radius:8px 8px 0 0}.tabs button:hover{color:var(--c1);background:var(--hov)}.tabs button.on{color:var(--c1);border-color:var(--ac);font-weight:600}\n.card{background:var(--c9);border-radius:12px;box-shadow:var(--el1)}.sub{color:var(--c3)}\n.inp,select,textarea{border:0;border-radius:8px;box-shadow:var(--el1);background:var(--c9);color:var(--c1)}.inp:focus,select:focus,textarea:focus{box-shadow:var(--el1),0 0 0 2px color-mix(in oklch,var(--ac) 55%,transparent)}\n.btn{background:var(--c1);color:var(--c9);border-radius:10px;box-shadow:inset 0 1px 0 oklch(1 0 0/.2),0 0 0 .75px oklch(0 0 0/.2)}.btn:hover{background:oklch(.25 0 0)}.btn.g{background:var(--c9);color:var(--c1);border:0;box-shadow:var(--el1)}.btn.g:hover{background:var(--c8)}\n.rl{border-top:1px solid var(--c7)}.rl small,.emp{color:var(--c3)}.mv{color:var(--c3)}.mv:hover{background:var(--hov)}.pill{background:var(--c8);box-shadow:var(--el1)}\n.sw input:checked+i{background:var(--ac)}.sw i{background:var(--c5)}\n@media (prefers-color-scheme:dark){html:not([data-theme=light]){--c1:oklch(.985 0 0);--c3:oklch(.78 0 0);--c5:oklch(.4 0 0);--c7:oklch(.27 0 0);--c8:oklch(.16 0 0);--c9:oklch(.191 0 0);--hov:color-mix(in oklch,oklch(.985 0 0) 6%,transparent);--el1:0 0 0 .75px oklch(1 0 0/.09),0 1px 3px oklch(0 0 0/.3)}html:not([data-theme=light]) .btn{color:var(--c8)}html:not([data-theme=light]) .btn:hover{background:oklch(.88 0 0)}html:not([data-theme=light]) .mlogo{color:var(--c8)}}html[data-theme=dark]{--c1:oklch(.985 0 0);--c3:oklch(.78 0 0);--c5:oklch(.4 0 0);--c7:oklch(.27 0 0);--c8:oklch(.16 0 0);--c9:oklch(.191 0 0);--hov:color-mix(in oklch,oklch(.985 0 0) 6%,transparent);--el1:0 0 0 .75px oklch(1 0 0/.09),0 1px 3px oklch(0 0 0/.3)}html[data-theme=dark] .btn{color:var(--c8)}html[data-theme=dark] .btn:hover{background:oklch(.88 0 0)}html[data-theme=dark] .mlogo{color:var(--c8)}";
  const js = String.raw`var $=function(s){return document.querySelector(s)},E=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
function toast(m,bad){var t=$('#toast');t.textContent=m;t.className=bad?'on err':'on';clearTimeout(window._t);window._t=setTimeout(function(){t.className=''},2800)}
function api(m,p,b){return fetch(p,{method:m,headers:b?{'content-type':'application/json'}:undefined,body:b?JSON.stringify(b):undefined}).then(function(r){return r.json().catch(function(){return {}}).then(function(j){if(!r.ok)throw new Error(j.error||'Request failed');return j})})}
fetch('/api/mail/prefs').then(function(r){return r.json()}).then(function(r){if(r.inbox&&r.inbox.theme)document.documentElement.dataset.theme=r.inbox.theme}).catch(function(){});
var TABS=[['account','Account'],['inbox','Inbox'],['rules','Rules'],['address','Address'],['signature','Signature'],['autoreply','Auto-reply'],['import','Import'],['export','Export']],FOLD=[],RULES=[];
function tab(t){if(!TABS.some(function(x){return x[0]===t}))t='account';location.hash=t;$('#tabs').innerHTML=TABS.map(function(x){return '<button data-t='+x[0]+(x[0]===t?' class=on':'')+'>'+x[1]+'</button>'}).join('');({account:vAcc,inbox:vInb,rules:vRules,address:vAddr,signature:vSig,autoreply:vAR,import:vImp,export:vExp})[t]()}
var FL={from:'From',to:'To',subject:'Subject',any:'Anything'},OL={contains:'contains',is:'is exactly',newsletter:'is a newsletter'};
function actText(r){var a=r.arg;if(r.act==='folder'){if(/^f:/.test(a)){var f=FOLD.filter(function(x){return 'f:'+x.id===a})[0];return 'Move to '+(f?f.name:'a deleted folder')}return 'Move to '+a.charAt(0).toUpperCase()+a.slice(1)}if(r.act==='label')return 'Add label "'+a+'"';if(r.act==='forward')return 'Forward to '+a;if(r.act==='star')return 'Star';return 'Mark as read'}
function vRules(){Promise.all([api('GET','/api/mail/rules'),api('GET','/api/folders').catch(function(){return {}})]).then(function(r){RULES=r[0].items||[];FOLD=r[1].folders||[];drawRules()}).catch(function(e){$('#v').innerHTML='<p class=er>'+E(e.message)+'</p>'})}
function drawRules(){var h='<div class=card><h2>Inbox rules</h2><p class=sub>Rules run top to bottom on every message that arrives.</p>';
 h+=RULES.length?RULES.map(function(r,i){return '<div class=rl data-i='+i+'><label class=sw><input type=checkbox data-en'+(r.enabled?' checked':'')+' aria-label="Enabled"><i></i></label><div class=d><b>'+(r.op==='newsletter'?'Newsletters':'When '+FL[r.field]+' '+OL[r.op]+' "'+E(r.value)+'"')+'</b><small>'+E(actText(r))+'</small></div><button class=mv data-up title="Move up"'+(i?'':' disabled')+'>&#x2191;</button><button class=mv data-dn title="Move down"'+(i<RULES.length-1?'':' disabled')+'>&#x2193;</button><button class=x data-del title="Delete" aria-label="Delete rule">&#x2715;</button></div>'}).join(''):'<p class=emp>No rules yet. Add one below.</p>';
 h+='</div><div class=card><h2>New rule</h2><p class=sub>Pick what to match and what to do.</p><div class=row><select id=rf><option value=from>From</option><option value=to>To</option><option value=subject>Subject</option><option value=any>Anything</option></select><select id=ro><option value=contains>contains</option><option value=is>is exactly</option><option value=newsletter>is a newsletter</option></select><input class=inp id=rv placeholder="Value, e.g. billing@example.com"></div>';
 h+='<label>Then</label><div class=row><select id=ra><option value=folder>Move to folder</option><option value=label>Add label</option><option value=star>Star it</option><option value=read>Mark as read</option><option value=forward>Forward to</option></select><select id=rg><option value=inbox>Inbox</option><option value=archive>Archive</option><option value=spam>Spam</option><option value=trash>Trash</option>'+FOLD.map(function(f){return '<option value="f:'+E(f.id)+'">'+E(f.name)+'</option>'}).join('')+'</select><input class=inp id=rx style="display:none"></div><p id=rm class=er></p><div class=row style="margin-top:6px"><button class=btn id=radd>Add rule</button><span style="flex:1"></span><input class=inp id=tf placeholder="Test: sender address" style="max-width:240px"><button class="btn g" id=rtest>Test rules</button></div><p id=rt class=sub></p></div>';
 $('#v').innerHTML=h;syncAct()}
function syncAct(){var a=$('#ra').value;$('#rg').style.display=a==='folder'?'':'none';$('#rx').style.display=(a==='label'||a==='forward')?'':'none';$('#rx').placeholder=a==='label'?'Label name':'destination@example.com';$('#rv').style.display=$('#ro').value==='newsletter'?'none':''}
function vAddr(){api('GET','/api/mail/address').then(function(a){var h='<div class=card><h2>Your address</h2><p class=sub>People write to <b>'+E(a.address)+'</b>. You can change the name before the @ twice every 30 days.</p>';
 h+='<label>New address</label><div class=row><input class=inp id=ahd maxlength=30 placeholder="yourname" value="" autocomplete=off spellcheck=false style="max-width:260px"><span class=sub style="margin:0">@mynd.web.id</span></div><p id=ahm class=sub style="min-height:20px"></p>';
 h+='<div class=row><button class=btn id=asv2 disabled>Change address</button><span class=sub style="margin:0">'+(a.changesLeft>0?a.changesLeft+' of 2 changes left':'No changes left until '+E((a.nextChangeAt||'').slice(0,10)))+'</span></div>';
 h+='<p class=sub style="margin-top:14px">After a change, your old address keeps delivering to this inbox for 30 days, then it is released. New mail goes out from the new address.</p></div>';
 if(a.aliases.length)h+='<div class=card><h2>Old addresses still forwarding</h2>'+a.aliases.map(function(x){return '<div class=rl><div class=d><b>'+E(x.address)+'</b><small>Delivers here until '+E(x.until.slice(0,10))+'</small></div></div>'}).join('')+'</div>';
 if(a.history.length)h+='<div class=card><h2>Address history</h2>'+a.history.map(function(x){return '<div class=rl><div class=d><b>'+E(x.from)+' to '+E(x.to)+'</b><small>'+E(x.at.slice(0,16).replace('T',' '))+' UTC</small></div></div>'}).join('')+'</div>';
 $('#v').innerHTML=h;window._ah=a.handle}).catch(function(e){$('#v').innerHTML='<p class=er>'+E(e.message)+'</p>'})}
function vAcc(){api('GET','/api/mail/account').then(function(a){var pct=Math.min(100,Math.round(a.driveUsed/a.driveQuota*1000)/10),mb=function(b){return b>=1048576?(b/1048576).toFixed(1)+' MB':Math.round(b/1024)+' KB'};$('#v').innerHTML='<div class=card><h2>Account</h2><p class=sub>Your Mynd ID powers every Mynd app. Name, password, passkeys and two-step verification live there.</p><div class=rl><div class=d><b>'+E(a.name||'Mynd user')+'</b><small>'+E(a.email)+'</small></div><a class="btn g" href="'+E(a.idUrl)+'/profile" target=_blank rel=noopener>Edit profile</a></div><div class=rl><div class=d><b>'+E(a.address)+'</b><small>Your Mynd Mail address</small></div><a class="btn g" href="#address">Change</a></div><div class=rl><div class=d><b>Security</b><small>Password, passkeys, two-step verification, signed-in devices</small></div><a class="btn g" href="'+E(a.idUrl)+'/security" target=_blank rel=noopener>Manage</a></div></div><div class=card><h2>Your mailbox</h2><div class=rl><div class=d><b>'+a.messages+' messages</b><small>'+a.unread+' unread in the inbox'+(a.firstMessage?' · since '+E(a.firstMessage.slice(0,10)):'')+'</small></div></div><div class=rl><div class=d><b>'+a.rules+' inbox rules</b><small>Filters that sort new mail for you</small></div><a class="btn g" href="#rules">Open rules</a></div></div><div class=card><h2>Drive storage</h2><p class=sub>'+mb(a.driveUsed)+' of '+mb(a.driveQuota)+' used across '+a.driveFiles+' items. Free.</p><div style="height:8px;border-radius:99px;background:var(--c8);box-shadow:var(--el1);overflow:hidden"><i style="display:block;height:100%;width:'+Math.max(pct,pct>0?1:0)+'%;background:var(--ac)"></i></div></div>'}).catch(function(e){$('#v').innerHTML='<p class=er>'+E(e.message)+'</p>'})}
function vInb(){api('GET','/api/mail/prefs').then(function(p){var n=p.inbox||{};$('#v').innerHTML='<div class=card><h2>Inbox</h2><p class=sub>How your mailbox looks and behaves. Saved to your account.</p><label>Theme</label><select id=ith><option value=system'+(n.theme==='light'||n.theme==='dark'?'':' selected')+'>Match my device</option><option value=light'+(n.theme==='light'?' selected':'')+'>Light</option><option value=dark'+(n.theme==='dark'?' selected':'')+'>Dark</option></select><label>List density</label><select id=idn><option value=comfortable'+(n.density==='compact'?'':' selected')+'>Comfortable</option><option value=compact'+(n.density==='compact'?' selected':'')+'>Compact</option></select><label>Remote images in messages</label><select id=irm><option value=block'+(n.remote==='allow'?'':' selected')+'>Block until I choose (private)</option><option value=allow'+(n.remote==='allow'?' selected':'')+'>Always load</option></select><div class=rl style="margin-top:10px"><div class=d><b>Keyboard shortcuts</b><small>c, j, k, e, s, z, r, # and / in the inbox.</small></div><label class=sw><input type=checkbox id=ish'+(n.shortcuts===false?'':' checked')+'><i></i></label></div><div class=row style="margin-top:12px"><button class=btn id=isv>Save</button></div></div>'})}
function vSig(){api('GET','/api/mail/prefs').then(function(p){$('#v').innerHTML='<div class=card><h2>Signature</h2><p class=sub>Added to the bottom of every new message you write. Plain text.</p><textarea id=sg maxlength=2000 placeholder="Best,&#10;Your name">'+E(p.signature)+'</textarea><div class=row style="margin-top:12px"><button class=btn id=ssv>Save signature</button></div></div>'})}
function vAR(){api('GET','/api/mail/prefs').then(function(p){var a=p.autoReply,u=a.until?new Date(new Date(a.until).getTime()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16):'';$('#v').innerHTML='<div class=card><h2>Auto-reply</h2><p class=sub>Reply once to each sender per week while you are away. Never sent to newsletters, no-reply addresses or other automatic mail.</p><div class=rl><label class=sw><input type=checkbox id=aon'+(a.on?' checked':'')+'><i></i></label><div class=d><b>Auto-reply is on</b></div></div><label>Subject</label><input class=inp id=asj maxlength=200 value="'+E(a.subject)+'" placeholder="Out of office"><label>Message</label><textarea id=abd maxlength=5000 placeholder="Thanks for your message. I will reply when I am back.">'+E(a.body)+'</textarea><label>Stop automatically on (optional)</label><input class=inp type=datetime-local id=aun value="'+u+'"><div class=row style="margin-top:12px"><button class=btn id=asv>Save</button></div></div>'})}
function vImp(){$('#v').innerHTML='<div class=card><h2>Import mail</h2><p class=sub>Bring in messages from another provider. Accepts .mbox files and single .eml files up to 80 MB. Duplicates are skipped.</p><label>Put imported mail in</label><select id=ifd><option value=archive>Archive</option><option value=inbox>Inbox</option></select><label>File</label><input type=file id=if accept=".mbox,.eml,.txt,message/rfc822"><div class=row style="margin-top:14px"><button class=btn id=igo>Import</button></div><p id=ir class=sub></p></div>'}
function vExp(){api('GET','/api/messages/counts').then(function(c){var f=(c.counts||{}).folders||{},n=0;['inbox','sent','archived','spam','trash'].forEach(function(k){n+=(f[k]||{}).total||0});$('#v').innerHTML='<div class=card><h2>Export mail</h2><p class=sub>Download everything in your mailbox (except drafts) as one .mbox file that Thunderbird, Apple Mail and most other clients can import.</p><p><span class=pill>about '+n+' messages</span></p><a class=btn href="/api/export/messages" download>Download .mbox</a></div>'}).catch(function(){$('#v').innerHTML='<div class=card><a class=btn href="/api/export/messages" download>Download .mbox</a></div>'})}
document.addEventListener('click',function(e){var t=e.target;
 var tb=t.closest('#tabs button');if(tb)return tab(tb.dataset.t);
 var rl=t.closest('.rl[data-i]'),r=rl&&RULES[Number(rl.dataset.i)];
 if(r&&t.closest('[data-del]')){if(confirm('Delete this rule?'))api('DELETE','/api/mail/rules/'+encodeURIComponent(r.id)).then(vRules).catch(function(x){toast(x.message,1)});return}
 if(r&&(t.closest('[data-up]')||t.closest('[data-dn]'))){var up=!!t.closest('[data-up]'),o=RULES[Number(rl.dataset.i)+(up?-1:1)];if(!o)return;Promise.all([api('PATCH','/api/mail/rules/'+encodeURIComponent(r.id),{pos:o.pos}),api('PATCH','/api/mail/rules/'+encodeURIComponent(o.id),{pos:r.pos})]).then(vRules).catch(function(x){toast(x.message,1)});return}
 if(t.closest('#radd')){var a=$('#ra').value,b={field:$('#rf').value,op:$('#ro').value,value:$('#rv').value,act:a,arg:a==='folder'?$('#rg').value:(a==='label'||a==='forward')?$('#rx').value:''};$('#rm').textContent='';api('POST','/api/mail/rules',b).then(function(){toast('Rule added');vRules()}).catch(function(x){$('#rm').textContent=x.message});return}
 if(t.closest('#rtest')){var f=$('#tf').value.trim();api('POST','/api/mail/rules',{test:1,from:f,to:'',subject:'',body:''}).then(function(r){var m=r.matched||r.applied||[];$('#rt').textContent=m.length?m.length+' rule(s) would match: '+m.map(function(x){return actText(x)}).join('; '):'No rules match that sender.'}).catch(function(x){$('#rt').textContent=x.message});return}
 if(t.closest('#asv2')){var nh=$('#ahd').value.trim().toLowerCase();if(!nh||!confirm('Change your address to '+nh+'@mynd.web.id? Your old address keeps delivering here for 30 days.'))return;var b3=$('#asv2');b3.disabled=true;api('POST','/api/mail/address',{handle:nh}).then(function(r){toast('Address changed to '+r.address);vAddr()}).catch(function(x){toast(x.message,1);b3.disabled=false});return}
 if(t.closest('#isv')){api('PUT','/api/mail/prefs',{inbox:{theme:$('#ith').value,density:$('#idn').value,remote:$('#irm').value,shortcuts:$('#ish').checked}}).then(function(){document.documentElement.dataset.theme=$('#ith').value;toast('Inbox settings saved')}).catch(function(x){toast(x.message,1)});return}
 if(t.closest('#ssv')){api('PUT','/api/mail/prefs',{signature:$('#sg').value}).then(function(){toast('Signature saved')}).catch(function(x){toast(x.message,1)});return}
 if(t.closest('#asv')){api('PUT','/api/mail/prefs',{autoReply:{on:$('#aon').checked,subject:$('#asj').value,body:$('#abd').value,until:$('#aun').value?new Date($('#aun').value).toISOString():null}}).then(function(){toast($('#aon').checked?'Auto-reply is on':'Saved')}).catch(function(x){toast(x.message,1)});return}
 if(t.closest('#igo')){var f2=$('#if').files[0];if(!f2){toast('Choose a file first',1);return}var b2=$('#igo');b2.disabled=true;b2.textContent='Importing...';var fd=new FormData();fd.append('file',f2);fd.append('folder',$('#ifd').value);fetch('/api/mail/import',{method:'POST',body:fd}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||'Import failed');return j})}).then(function(j){$('#ir').innerHTML='<span class=ok>Imported '+j.imported+' of '+j.total+' messages'+(j.skipped?' ('+j.skipped+' duplicates skipped)':'')+'.</span> <a href="/mail">Open inbox</a>'}).catch(function(x){$('#ir').innerHTML='<span class=er>'+E(x.message)+'</span>'}).then(function(){b2.disabled=false;b2.textContent='Import'});return}});
document.addEventListener('change',function(e){var t=e.target;if(t.id==='ra'||t.id==='ro')syncAct();if(t.matches&&t.matches('[data-en]')){var r=RULES[Number(t.closest('.rl').dataset.i)];api('PATCH','/api/mail/rules/'+encodeURIComponent(r.id),{enabled:t.checked}).then(function(){r.enabled=t.checked?1:0;toast(t.checked?'Rule on':'Rule off')}).catch(function(x){t.checked=!t.checked;toast(x.message,1)})}});
var AHT;document.addEventListener('input',function(e){if(e.target.id!=='ahd')return;var v=e.target.value.trim().toLowerCase(),m=$('#ahm'),b=$('#asv2');b.disabled=true;clearTimeout(AHT);if(!v){m.textContent='';m.className='sub';return}m.textContent='Checking...';m.className='sub';AHT=setTimeout(function(){api('GET','/api/mail/address?check='+encodeURIComponent(v)).then(function(r){if($('#ahd').value.trim().toLowerCase()!==v)return;if(v===window._ah){m.textContent='That is your current address.';m.className='sub';return}m.textContent=r.available?v+'@mynd.web.id is available':r.reason;m.className=r.available?'sub':'er';b.disabled=!r.available}).catch(function(x){m.textContent=x.message;m.className='er'})},350)});
tab((location.hash||'').slice(1));window.addEventListener('hashchange',function(){tab((location.hash||'').slice(1))});`;
  return H('<!doctype html><html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Mail settings - Mynd</title><style>' + css + '</style></head><body><div class=top><a class=brand href="/mail"><span class=mlogo>M</span><b>Mynd</b><small style="color:#737373">Mail settings</small></a><a class=bk href="/mail">&larr; Back to inbox</a></div><div class=wrap><h1>Settings</h1><div class=tabs id=tabs></div><div id=v></div></div><div id=toast role=status></div><script>' + js + '</scr' + 'ipt></body></html>');
}
function mailRulesPage(me) {
  return H('<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Mail Rules - Mynd Mail</title><style>' + MRULCSS + '</style><header><a class=logo href="/">M<i>.</i></a><nav><a href="/">Calendar</a><a href="/mail" class=on>Mail</a><a href="/notes">Notes</a><a href="/drive">Drive</a><a href="/booking">Booking</a><a href="/sheets">Sheets</a></nav><div class=who>' + esc(me.name) + '<a href="/mail">&larr; Inbox</a><a href="/logout">Sign out</a></div></header><div class=wrap><div class=bar2><h1>Mail rules</h1></div><div class=card><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><select id=field><option value=from>From</option><option value=to>To</option><option value=subject>Subject</option><option value=any>Anything</option></select><select id=op><option value=contains>contains</option><option value=is>is exactly</option><option value=newsletter>is a newsletter</option></select><input id=val placeholder="text to match" style="flex:1;min-width:140px"><select id=act><option value=label>add label</option><option value=folder>move to folder</option><option value=star>star it</option><option value=read>mark read</option><option value=forward>forward to</option></select><input id=arg placeholder="label / folder / address"><button class=btn id=add>Add rule</button></div><p class=m style="color:var(--m);font-size:12px;margin:10px 0 0">Rules run in order on new mail as it arrives. Folder must be inbox, archive or trash. Forwarding uses your stored sign-in and only runs on real incoming mail.</p></div><div class=card id=list></div><div class=card id=tst><b>Test rules</b><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><input id=tf placeholder="From"><input id=tt placeholder="To"><input id=ts placeholder="Subject"><label style="display:flex;gap:4px;align-items:center;color:var(--m)"><input type=checkbox id=tn> newsletter</label><button class="btn g" id=run>Test</button></div><pre id=tout style="margin:10px 0 0"></pre></div></div><script>' + MRULJS + '</script>');
}

function mailImportPage(me) {
  const js = "document.getElementById('go').onclick=async()=>{const f=document.getElementById('f').files[0];if(!f){alert('Choose a file');return}const b=document.getElementById('go');b.disabled=true;b.textContent='Importing...';const fd=new FormData();fd.append('file',f);fd.append('folder',document.getElementById('fo').value);const r=await fetch('/api/mail/import',{method:'POST',body:fd});const j=await r.json().catch(()=>({error:'Import failed'}));document.getElementById('out').textContent=j.error?j.error:('Imported '+j.imported+' of '+j.total+' messages'+(j.skipped?' ('+j.skipped+' duplicates skipped)':'')+' into '+document.getElementById('fo').value+'.');b.disabled=false;b.textContent='Import'};";
  return H('<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Import mail - Mynd Mail</title><style>' + MRULCSS + '</style><header><a class=logo href="/">M<i>.</i></a><nav><a href="/">Calendar</a><a href="/mail" class=on>Mail</a><a href="/notes">Notes</a><a href="/drive">Drive</a><a href="/booking">Booking</a><a href="/sheets">Sheets</a></nav><div class=who>' + esc(me.name) + '<a href="/mail">&larr; Inbox</a><a href="/logout">Sign out</a></div></header><div class=wrap><div class=bar2><h1>Import mail</h1></div><div class=card><p class=m style="color:var(--m);margin-top:0">Bring in mail from a <b>.mbox</b> file (this is what Google Takeout exports) or a single <b>.eml</b> message. Imported mail lands read, with the label <b>imported</b>. Duplicates are skipped. Limit 80 MB and 5,000 messages per file.</p><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input type=file id=f accept=".mbox,.eml,.txt"><select id=fo><option value=archive>Archive</option><option value=inbox>Inbox</option></select><button class=btn id=go>Import</button></div><pre id=out style="margin:12px 0 0;background:var(--bg);border-radius:9px;padding:10px;font-size:13px"></pre></div></div><script>' + js + '</script>');
}

// Mynd Booking: booking links for Mynd Calendar.
// Design and feature set ported faithfully from Mailflare (https://github.com/hieunc229/mailflare, AGPL-3.0):
// multiple time windows per day, 15-minute slot grid, 60-day window, month-calendar guest page,
// per-event timezone, slug + username public URLs, custom confirmation templates, rate-limited
// public booking, host-mailbox confirmation with calendar file. This file is part of Mynd
// Workspace and is released under AGPL-3.0, same as the original.
const BKCSS = String.raw`:root{--p:#ff3d9a;--bg:#f6f6f7;--c:#fff;--t:#111;--m:#71717a;--l:#e8e8ea;--sel:#fff0f7}
@media(prefers-color-scheme:dark){:root{--bg:#0b0b0d;--c:#151518;--t:#f4f4f5;--m:#a1a1aa;--l:#26262a;--sel:#2a1220}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--t);font:15px/1.5 Inter,system-ui,-apple-system,Segoe UI,sans-serif;-webkit-font-smoothing:antialiased}
a{color:inherit}.top{display:flex;align-items:center;gap:10px;padding:16px 24px}.logo{width:30px;height:30px;border-radius:9px;background:var(--t);color:var(--c);display:grid;place-items:center;font-weight:800;font-size:15px}.logo i{color:var(--p);font-style:normal}
.wrap{max-width:880px;margin:24px auto;padding:0 20px}.card{background:var(--c);border:1px solid var(--l);border-radius:20px;box-shadow:0 1px 2px rgba(0,0,0,.04),0 12px 40px -16px rgba(0,0,0,.12)}
h1{font-size:28px;letter-spacing:-.02em;margin:0 0 6px}h2{font-size:17px;margin:0 0 4px}.m{color:var(--m)}
.list{display:grid;gap:12px;margin-top:20px}.ev{display:flex;justify-content:space-between;align-items:center;padding:18px 20px;text-decoration:none;transition:.15s}.ev:hover{border-color:var(--p);transform:translateY(-1px)}
.pill{font-size:12px;padding:3px 10px;border-radius:99px;background:var(--sel);color:var(--p);font-weight:600}
input,textarea,select{width:100%;border:1px solid var(--l);background:var(--c);color:var(--t);border-radius:10px;padding:10px 12px;font:inherit;margin:6px 0 12px}input:focus,textarea:focus,select:focus{outline:2px solid var(--p);outline-offset:-1px}
.btn{background:var(--p);color:#fff;border:0;border-radius:12px;padding:11px 18px;font:inherit;font-weight:600;cursor:pointer}.btn.g{background:transparent;color:var(--t);border:1px solid var(--l)}.btn:disabled{opacity:.5}
.ok{padding:40px;text-align:center}.ok .tick{width:56px;height:56px;border-radius:50%;background:var(--sel);color:var(--p);display:grid;place-items:center;margin:0 auto 14px;font-size:28px}
.row{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid var(--l)}.row:last-child{border:0}
label{font-size:13px;color:var(--m);font-weight:600}.grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.dot{width:22px;height:22px;border-radius:50%;flex:none}
.wdp{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 12px}.wdp button{border:1px solid var(--l);background:var(--c);color:var(--m);border-radius:99px;padding:5px 12px;font:inherit;font-size:13px;cursor:pointer}.wdp button.on{background:var(--p);border-color:var(--p);color:#fff}
.tr{display:flex;gap:8px;align-items:flex-end;margin-bottom:4px}.tr label{flex:1}.tr input{margin:2px 0 6px;padding:7px 9px}.tr button{flex:none;border:0;background:transparent;color:var(--m);cursor:pointer;font-size:17px;padding:8px}.tr button:disabled{opacity:.3}
.sw{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 12px}.sw button{width:28px;height:28px;border-radius:50%;border:2px solid var(--c);box-shadow:0 0 0 2px transparent;cursor:pointer}.sw button.on{box-shadow:0 0 0 2px var(--t)}
.sec{border-bottom:1px solid var(--l);padding:16px 0}.sec:last-child{border:0}.sec>h3{display:flex;justify-content:space-between;align-items:center;font-size:15px;margin:0;cursor:pointer}.sec .chev{transition:.15s;color:var(--m)}.sec.open .chev{transform:rotate(180deg)}
.panel{position:fixed;inset:0;background:rgba(0,0,0,.35);display:none;z-index:40}.panel.open{display:block}.sheet{position:absolute;top:0;right:0;bottom:0;width:min(420px,100vw);background:var(--c);padding:20px;overflow:auto;box-shadow:-20px 0 60px rgba(0,0,0,.2)}
.panes{display:grid;grid-template-columns:minmax(240px,.95fr) minmax(380px,1.65fr) minmax(240px,.95fr)}@media(max-width:900px){.panes{grid-template-columns:1fr}}.panes>div{padding:28px}.panes>div+div{border-left:1px solid var(--l)}@media(max-width:900px){.panes>div+div{border-left:0;border-top:1px solid var(--l)}}
.panes.two{grid-template-columns:minmax(260px,1fr) minmax(420px,2fr)}@media(max-width:900px){.panes.two{grid-template-columns:1fr}}
.cal{display:grid;grid-template-columns:repeat(7,1fr);gap:2px;text-align:center}.cal .hd{color:var(--m);font-size:12px;padding:6px 0}.cal button{aspect-ratio:1;border:0;background:transparent;color:var(--m);border-radius:10px;font:inherit;cursor:not-allowed;font-size:15px}.cal button.av{color:var(--p);cursor:pointer}.cal button.av span{display:inline-grid;place-items:center;width:38px;height:38px;border-radius:50%;background:var(--sel);font-weight:600}.cal button.today span{box-shadow:0 0 0 2px var(--p)}.cal button.sel{background:var(--p);color:#fff;cursor:pointer}.cal button.sel span{background:var(--p);color:#fff}
.sl{display:flex;flex-direction:column;gap:8px;max-height:60vh;overflow:auto}.sl button{border:1px solid var(--l);background:var(--c);color:var(--p);border-radius:10px;padding:11px;font:inherit;font-weight:600;cursor:pointer;text-align:center}.sl button:hover{border-color:var(--p);background:var(--sel)}
.mnav{display:flex;align-items:center;justify-content:space-between;max-width:440px;margin:0 auto 10px}.mnav h3{margin:0;font-size:17px}.mnav button{border:1px solid var(--l);background:var(--c);color:var(--p);border-radius:8px;width:34px;height:34px;font:inherit;cursor:pointer}.mnav button:disabled{opacity:.3;cursor:default}
.meta{display:flex;gap:10px;align-items:flex-start;margin:10px 0;color:var(--m);font-size:14px;font-weight:500}.meta b{color:var(--t)}`;
const BKHEAD = (t, brand) => '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>' + esc(t) + '</title><style>' + BKCSS + '</style><div class=top><div class=logo>M<i>.</i></div><b>' + esc(brand || 'Mynd Booking') + '</b></div>';
const DAYN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const BKCOLORS = ['#ff3d9a', '#f43f5e', '#f97316', '#f59e0b', '#84cc16', '#10b981', '#06b6d4', '#3b82f6', '#8b5cf6', '#a855f7', '#64748b', '#111111'];
const BKTPAT = /^([01]\d|2[0-3]):[0-5]\d$/;
const bkT2M = v => { const [h, m] = String(v).split(':').map(Number); return h * 60 + m; };
const bkM2T = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
function bkSlugify(v) { return String(v).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80).replace(/-$/, ''); }
const bkSlugOk = v => v.length >= 1 && v.length <= 80 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v);
function bkTzOk(v) { try { new Intl.DateTimeFormat('en-US', {timeZone: v}); return true; } catch (e) { return false; } }
const BK_TZ_FROM_OFF = {330: 'Asia/Kolkata', 0: 'UTC', 60: 'Europe/Paris', 120: 'Europe/Helsinki', 180: 'Europe/Moscow', 210: 'Asia/Tehran', 240: 'Asia/Dubai', 270: 'Asia/Tehran', 300: 'Asia/Karachi', 345: 'Asia/Kathmandu', 360: 'Asia/Dhaka', 390: 'Asia/Yangon', 420: 'Asia/Bangkok', 480: 'Asia/Shanghai', 525: 'Australia/Darwin', 540: 'Asia/Tokyo', 570: 'Australia/Sydney', 600: 'Australia/Brisbane', 630: 'Australia/Sydney', 660: 'Pacific/Noumea', 720: 'Pacific/Auckland', 765: 'Pacific/Chatham', 780: 'Pacific/Tongatapu', '-60': 'Atlantic/Azores', '-120': 'America/Godthab', '-180': 'America/Sao_Paulo', '-210': 'America/St_Johns', '-240': 'America/Halifax', '-300': 'America/New_York', '-360': 'America/Chicago', '-420': 'America/Denver', '-480': 'America/Los_Angeles', '-540': 'America/Anchorage', '-600': 'Pacific/Honolulu', '-660': 'Pacific/Midway', '-720': 'Pacific/Baker'};
async function bkInit(env) {
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS bookevents (id TEXT PRIMARY KEY, sub TEXT, name TEXT, slug TEXT, description TEXT, color TEXT, duration INTEGER, location TEXT, weekdays TEXT, ranges TEXT, tz TEXT, enabled INTEGER, confirm_subj TEXT, confirm_body TEXT, created INTEGER)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS bookings (id TEXT PRIMARY KEY, tid TEXT, sub TEXT, name TEXT, email TEXT, note TEXT, guests TEXT, start INTEGER, end INTEGER, created INTEGER)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS bkratelimit (ip TEXT PRIMARY KEY, n INTEGER, ts INTEGER)'),
  ]);
  try { await env.DB.prepare('ALTER TABLE bookings ADD COLUMN guests TEXT').run(); } catch (e) {}
  // One-time migration of legacy booktypes rows into the Mailflare-shaped bookevents table.
  const legacy = (await env.DB.prepare('SELECT * FROM booktypes').all().catch(() => ({results: []}))).results || [];
  for (const t of legacy) {
    const weekdays = String(t.days || '1,2,3,4,5').split(',').map(Number).filter(d => d >= 0 && d <= 6);
    const ranges = [{startTime: bkM2T((t.sh || 9) * 60), endTime: bkM2T(Math.min(24, t.eh || 17) * 60 === 1440 ? 1439 - (1439 % 15) : Math.min(24, t.eh || 17) * 60)}];
    if (bkT2M(ranges[0].endTime) <= bkT2M(ranges[0].startTime)) ranges[0].endTime = '23:45';
    await env.DB.prepare('INSERT OR IGNORE INTO bookevents VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(
      t.id, t.sub, t.title, t.slug, t.descr || '', '#ff3d9a', t.minutes || 30, '', JSON.stringify(weekdays), JSON.stringify(ranges),
      BK_TZ_FROM_OFF[String(t.tzo)] || BK_TZ_FROM_OFF[t.tzo] || 'UTC', t.active ? 1 : 0, '', '', t.created || Date.now()).run();
  }
}
async function sendAs(env, sub, handle, to, subject, text) {
  const rr = await env.DB.prepare('SELECT rt FROM mailrt WHERE sub=?').bind(sub).first(); if (!rr) return 'needs_signin';
  const tr = await (await fetch(ISS + '/token', {method:'POST', headers:{'content-type':'application/x-www-form-urlencoded'}, body:new URLSearchParams({grant_type:'refresh_token', refresh_token:rr.rt, client_id:CLIENT})})).json();
  if (!tr.access_token) return 'needs_signin';
  if (tr.refresh_token) await env.DB.prepare('UPDATE mailrt SET rt=? WHERE sub=?').bind(tr.refresh_token, sub).run();
  const sr = await fetch(ISS + '/mailsend', {method:'POST', headers:{authorization:'Bearer ' + tr.access_token, 'content-type':'application/json'}, body:JSON.stringify({to, subject, text, handle})});
  return sr.ok ? 'sent' : 'failed';
}
async function bkOwner(env, handle) {
  const m = await env.DB.prepare('SELECT sub FROM mailbox WHERE handle=?').bind(String(handle).toLowerCase()).first();
  if (!m) return null;
  const s = await env.DB.prepare('SELECT name FROM sessions WHERE sub=? ORDER BY exp DESC LIMIT 1').bind(m.sub).first();
  return {sub: m.sub, name: (s && s.name) || handle, handle: String(handle).toLowerCase()};
}
const bkRanges = ev => { try { const r = JSON.parse(ev.ranges); if (Array.isArray(r) && r.length) return r; } catch (e) {} return [{startTime: '09:00', endTime: '17:00'}]; };
const bkDays = ev => { try { const d = JSON.parse(ev.weekdays); if (Array.isArray(d)) return d.filter(x => Number.isInteger(x) && x >= 0 && x <= 6); } catch (e) {} return [1, 2, 3, 4, 5]; };
// Input validation, mirroring Mailflare's parseBookingEventInput.
function bkParse(b) {
  const name = String(b.name || '').trim(); if (!name || name.length > 120) return {error: 'Enter a name (up to 120 characters).'};
  const slug = String(b.slug || '').trim().toLowerCase() || bkSlugify(name); if (!bkSlugOk(slug)) return {error: 'The link name can only use lowercase letters, numbers and dashes.'};
  const description = String(b.description || '').trim(); if (description.length > 2000) return {error: 'Description is too long.'};
  const location = String(b.location || '').trim(); if (location.length > 240) return {error: 'Location is too long.'};
  const duration = Number(b.durationMinutes); if (!Number.isInteger(duration) || duration < 5 || duration > 480) return {error: 'Pick a length between 5 and 480 minutes.'};
  let weekdays = b.weekdays; if (!Array.isArray(weekdays) || !weekdays.length || weekdays.some(d => !Number.isInteger(d) || d < 0 || d > 6) || new Set(weekdays).size !== weekdays.length) return {error: 'Pick at least one day.'};
  weekdays = [...weekdays].sort();
  let ranges = b.timeRanges; if (!Array.isArray(ranges) || !ranges.length || ranges.length > 12) return {error: 'Add between 1 and 12 time windows.'};
  for (const r of ranges) {
    if (!r || !BKTPAT.test(String(r.startTime)) || !BKTPAT.test(String(r.endTime))) return {error: 'Times must be HH:MM.'};
    if (bkT2M(r.startTime) % 15 || bkT2M(r.endTime) % 15) return {error: 'Times must be in 15-minute steps.'};
    if (bkT2M(r.endTime) - bkT2M(r.startTime) < duration) return {error: 'Every window must be at least as long as the meeting.'};
  }
  ranges = ranges.map(r => ({startTime: r.startTime, endTime: r.endTime})).sort((a, b2) => a.startTime < b2.startTime ? -1 : 1);
  for (let i = 1; i < ranges.length; i++) if (ranges[i].startTime < ranges[i - 1].endTime) return {error: 'Time windows cannot overlap.'};
  const tz = String(b.timeZone || ''); if (!bkTzOk(tz)) return {error: 'Pick a valid time zone.'};
  const cs = String(b.confirmationSubject || '').replace(/[\r\n]+/g, ' ').trim(), cb = String(b.confirmationBody || '').replace(/\r\n?/g, '\n').trim();
  if (cs.length > 200 || cb.length > 5000) return {error: 'Confirmation text is too long.'};
  const color = BKCOLORS.includes(b.color) ? b.color : BKCOLORS[0];
  return {name, slug, description, color, durationMinutes: duration, location, weekdays, timeRanges: ranges, timeZone: tz, enabled: !!b.enabled, confirmationSubject: cs, confirmationBody: cb};
}
// Available slots for the next `days` days: 15-minute grid, at least 1 hour from now,
// conflicting with every calendar event (recurrence-aware) and existing bookings.
async function bkAvail(env, ev, days = 60) {
  const now = Date.now(), earliest = now + 3600000, toMs = now + (days + 2) * 86400000;
  const busy = [];
  for (const b of (await env.DB.prepare('SELECT start, end FROM bookings WHERE sub=? AND end>?').bind(ev.sub, now).all()).results) busy.push({start: b.start, end: b.end});
  const bevs = (await env.DB.prepare('SELECT id, start, end, rrule, tz, exdates FROM events WHERE sub=? AND allday=0').bind(ev.sub).all()).results;
  const bovs = {};
  for (const r of (await env.DB.prepare('SELECT event_id, occ_ms, ostart, oend FROM ev_overrides WHERE sub=?').bind(ev.sub).all()).results) (bovs[r.event_id] = bovs[r.event_id] || []).push(r);
  for (const e of bevs) for (const o of expandEv(e, now, toMs, 400, bovs[e.id])) busy.push(o);
  const todayNaive = Date.parse(u2z(now, ev.tz).slice(0, 10) + 'T00:00Z');
  const out = [], weekdays = bkDays(ev), ranges = bkRanges(ev);
  for (let off = 0; off < days; off++) {
    const day = todayNaive + off * 86400000, dow = new Date(day).getUTCDay();
    if (!weekdays.includes(dow)) continue;
    const localDate = new Date(day).toISOString().slice(0, 10);
    for (const r of ranges) {
      let startsAt = z2u(localDate + 'T' + bkM2T(bkT2M(r.startTime)), ev.tz);
      for (let minute = bkT2M(r.startTime); minute + ev.duration <= bkT2M(r.endTime); minute += 15, startsAt += 900000) {
        if (isNaN(startsAt) || startsAt < earliest) continue;
        const endsAt = startsAt + ev.duration * 60000;
        if (busy.some(b => startsAt < b.end && endsAt > b.start)) continue;
        out.push({startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString(), localDate, time: bkM2T(minute)});
      }
    }
  }
  return out;
}
const bkType = (env, owner, slug) => env.DB.prepare('SELECT * FROM bookevents WHERE sub=? AND slug=? AND enabled=1').bind(owner, String(slug)).first();
// Confirmation templates, mirroring Mailflare's confirmation-utils. {notes} is deliberately not in the
// default body: the page is public, so booker text must not go out as the host unless the host chose it.
const BK_PLACEHOLDERS = ['guestName', 'eventName', 'hostName', 'when', 'location', 'notes', 'ics'];
const BK_DEF_SUBJ = 'Confirmed: {eventName} with {hostName}';
const BK_DEF_BODY = 'Hi {guestName},\n\nyour booking is confirmed: {eventName} with {hostName}.\n\nWhen: {when}\nWhere: {location}\n\nAdd it to your calendar: {ics}\n\nReply to this email if you need to change or cancel it.';
function bkTpl(tpl, vals) {
  return String(tpl).split('\n').filter(line => { const ns = [...line.matchAll(/\{(\w+)\}/g)].map(x => x[1]).filter(n => n in vals); return !ns.length || ns.some(n => String(vals[n]).trim()); })
    .map(line => line.replace(/\{(\w+)\}/g, (m, n) => (n in vals ? vals[n] : m))).join('\n');
}
function bkLocale(req) {
  for (const part of String(req.headers.get('accept-language') || '').split(',')) {
    const tag = part.split(';')[0].trim(); if (!tag || tag === '*') continue;
    try { if (Intl.DateTimeFormat.supportedLocalesOf([tag]).length) return tag; } catch (e) {}
  }
  return 'en-GB';
}
function bkWhenFmt(startsAt, endsAt, tz, locale) {
  let zone = tz; try { new Intl.DateTimeFormat(locale, {timeZone: zone}); } catch (e) { zone = 'UTC'; }
  const day = new Intl.DateTimeFormat(locale, {timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'}).format(startsAt);
  const tf = new Intl.DateTimeFormat(locale, {timeZone: zone, hour: '2-digit', minute: '2-digit'});
  return day + ', ' + tf.format(startsAt) + '–' + tf.format(endsAt) + ' (' + zone + ')';
}
function bkIcsText(ev, hostName, startMs, endMs) {
  const dt = ms => u2z(ms, ev.tz).replace(/[-:]/g, '') + '00';
  const t = s => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mynd//Booking//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    'UID:bk' + rnd(12) + '@mynd.web.id', 'DTSTAMP:' + new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''),
    'DTSTART;TZID=' + ev.tz + ':' + dt(startMs), 'DTEND;TZID=' + ev.tz + ':' + dt(endMs),
    'SUMMARY:' + t(ev.name + ' (' + hostName + ')'), 'DESCRIPTION:' + t(ev.description || ''), 'LOCATION:' + t(ev.location || ''), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}
function bkGuestList(value, booker) {
  if (value === undefined || value === '') return [];
  if (typeof value !== 'string' || value.length > 2000) return null;
  const emails = value.split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  if (emails.length > 20 || emails.some(x => x.length > 254 || !/^\S+@\S+\.\S+$/.test(x))) return null;
  return [...new Set(emails.filter(x => x !== booker))];
}
async function bkAllow(env, req) {
  const ip = req.headers.get('cf-connecting-ip') || 'unknown', now = Date.now();
  const row = await env.DB.prepare('SELECT n, ts FROM bkratelimit WHERE ip=?').bind('bk:' + ip).first();
  if (!row || now - row.ts > 60000) { await env.DB.prepare('INSERT OR REPLACE INTO bkratelimit VALUES (?,1,?)').bind('bk:' + ip, now).run(); return true; }
  if (row.n >= 10) return false;
  await env.DB.prepare('UPDATE bkratelimit SET n=n+1 WHERE ip=?').bind('bk:' + ip).run(); return true;
}
function bkPublicList(handle, owner, events) {
  return H(BKHEAD(owner.name + ' booking') + '<div class=wrap><h1>' + esc(owner.name) + '</h1><div class=m>Pick a time that works for you.</div><div class=list>' +
    (events.length ? events.map(t => '<a class="card ev" href="/c/' + esc(handle) + '/' + esc(t.slug) + '"><div style="display:flex;gap:12px;align-items:center"><span class=dot style="background:' + esc(t.color || '#ff3d9a') + '"></span><div><h2>' + esc(t.name) + '</h2><div class=m>' + esc(t.description || '') + '</div></div></div><span class=pill>' + t.duration + ' min</span></a>').join('') : '<div class="card ev m">No booking links yet.</div>') + '</div></div>');
}
function bkPublicPage(handle, owner, ev) {
  const cfg = JSON.stringify({h: handle, s: ev.slug, id: ev.id, name: ev.name, host: owner.name, description: ev.description || '', duration: ev.duration, location: ev.location || '', color: ev.color || '#ff3d9a', tz: ev.tz}).replace(/</g, '\\u003c');
  const js = `const C=${cfg};const $=s=>document.querySelector(s);const WD=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
let SLOTS=[],TZ=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',MONTH='',DATE='',SLOT=null,BYD=new Map(),GE=false;
const P=new URLSearchParams(location.search);if(P.get('timeZone'))try{new Intl.DateTimeFormat('en-US',{timeZone:P.get('timeZone')});TZ=P.get('timeZone')}catch(e){}
const ld=iso=>{const p=new Intl.DateTimeFormat('en-US',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(iso)),g={};for(const x of p)g[x.type]=x.value;return g.year+'-'+g.month+'-'+g.day};
const todayD=()=>ld(new Date().toISOString());
function group(){BYD=new Map();for(const s of SLOTS){const d=ld(s.startsAt);if(!BYD.has(d))BYD.set(d,[]);BYD.get(d).push(s)}}
function calDays(m){const[y,mo]=m.split('-').map(Number);const first=new Date(Date.UTC(y,mo-1,1));const n=new Date(Date.UTC(y,mo,0)).getUTCDate();const b=(first.getUTCDay()+6)%7;const t=(7-(b+n)%7)%7;return[...Array(b).fill(''),...Array.from({length:n},(_,i)=>m+'-'+String(i+1).padStart(2,'0')),...Array(t).fill('')]}
const moveM=(m,o)=>{const[y,mo]=m.split('-').map(Number);return new Date(Date.UTC(y,mo-1+o,1)).toISOString().slice(0,7)};
const fmtD=(d,o)=>new Intl.DateTimeFormat(undefined,{...o,timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));
const fmtT=iso=>new Intl.DateTimeFormat(undefined,{timeZone:TZ,hour:'numeric',minute:'2-digit',hour12:true}).format(new Date(iso));
function writeSel(replace){const u=new URL(location.href);u.searchParams.set('date',DATE);u.searchParams.set('timeZone',TZ);if(SLOT)u.searchParams.set('slot',SLOT.startsAt);else u.searchParams.delete('slot');history[replace?'replaceState':'pushState'](null,'',u.pathname+u.search)}
function renderCal(){$('#mtitle').textContent=fmtD(MONTH+'-01',{month:'long',year:'numeric'});const fm=todayD().slice(0,7),lm=moveM(todayD(),60).slice(0,7);$('#prev').disabled=MONTH<=fm;$('#next').disabled=MONTH>=lm;
$('#grid').innerHTML=WD.map(w=>'<div class=hd>'+w+'</div>').join('')+calDays(MONTH).map((d,i)=>{if(!d)return '<div></div>';const av=BYD.has(d),sel=d===DATE,td=d===todayD();return '<button data-d="'+d+'" class="'+(sel?'sel':av?'av':'')+(td?' today':'')+'" '+(av||td?'':'disabled')+'><span>'+(+d.slice(-2))+'</span></button>'}).join('');
if(!SLOTS.length)$('#none60').style.display='block'}
function renderSlots(){const list=BYD.get(DATE)||[];$('#sd').textContent=DATE?fmtD(DATE,{weekday:'long',month:'short',day:'numeric'}):'';$('#sl').innerHTML=list.length?list.map(s=>'<button data-s="'+s.startsAt+'">'+fmtT(s.startsAt)+'</button>').join(''):'<p class=m>'+(DATE?'No times available on this date.':'')+'</p>'}
function showForm(){$('#pick').style.display='none';$('#formpane').style.display='block';$('#back2').style.display='inline-flex';const st=new Date(SLOT.startsAt),en=new Date(SLOT.endsAt);
$('#whenmeta2').innerHTML='<div class=meta>&#128197; <span>'+new Intl.DateTimeFormat(undefined,{timeZone:TZ,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(st)+' – '+new Intl.DateTimeFormat(undefined,{timeZone:TZ,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(en)+', '+new Intl.DateTimeFormat(undefined,{timeZone:TZ,weekday:'long',month:'long',day:'numeric',year:'numeric'}).format(st)+'</span></div><div class=meta>&#127758; '+TZ.replace(/_/g,' ')+'</div>';writeSel(true)}
function showPick(){SLOT=null;$('#formpane').style.display='none';$('#whenmeta').innerHTML='';$('#pick').style.display='contents';$('#back2').style.display='none'}
$('#grid').onclick=e=>{const b=e.target.closest('button[data-d]');if(!b||b.disabled)return;DATE=b.dataset.d;SLOT=null;$('#err').textContent='';writeSel();renderCal();renderSlots()};
$('#prev').onclick=()=>{MONTH=moveM(MONTH,-1);renderCal()};$('#next').onclick=()=>{MONTH=moveM(MONTH,1);renderCal()};
$('#sl').onclick=e=>{const b=e.target.closest('button[data-s]');if(!b)return;SLOT=SLOTS.find(s=>s.startsAt===b.dataset.s);if(SLOT)showForm()};
$('#back2').onclick=showPick;
$('#addg').onclick=()=>{GE=true;$('#addg').style.display='none';$('#gwrap').style.display='block'};
$('#tzs').innerHTML=[...new Set([TZ,C.tz,'UTC',...(Intl.supportedValuesOf?Intl.supportedValuesOf('timeZone'):[])])].sort().map(z=>'<option '+(z===TZ?'selected':'')+'>'+z.replace(/_/g,' ')+'</option>').join('');
$('#tzs').onchange=()=>{const opts=[...$('#tzs').options];TZ=opts[$('#tzs').selectedIndex].text.replace(/ /g,'_');DATE=todayD();MONTH=DATE.slice(0,7);SLOT=null;group();writeSel(true);renderCal();renderSlots()};
$('#go').onclick=async()=>{const n=$('#n').value.trim(),m=$('#m').value.trim();if(!n||!/^\\S+@\\S+\\.\\S+$/.test(m)){$('#err').textContent='Enter your name and a valid email.';return}
$('#go').disabled=true;$('#go').textContent='Scheduling';const r=await fetch('/api/book/'+C.h+'/'+C.s+'/book',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({startsAt:SLOT.startsAt,name:n,email:m,guestEmails:$('#ge')?$('#ge').value:'',notes:$('#o').value})});const j=await r.json();
if(!r.ok){$('#err').textContent=j.error||'Could not book.';$('#go').disabled=false;$('#go').textContent='Schedule Event';return}
$('#card').innerHTML='<div class=ok><div class=tick>&#10003;</div><h1>You are booked</h1><p class=m>'+new Intl.DateTimeFormat(undefined,{timeZone:TZ,dateStyle:'full',timeStyle:'short'}).format(new Date(j.startsAt))+'</p><p style="margin-top:18px"><a class="btn g" style="text-decoration:none" href="'+j.ics+'">Add to calendar (.ics)</a></p></div>'};
(async()=>{const r=await fetch('/api/book/'+C.h+'/'+C.s+'/event');const j=await r.json();if(!r.ok){$('#sl').innerHTML='<p class=m>'+(j.error||'Not found')+'</p>';return}
SLOTS=j.slots||[];group();DATE=todayD();MONTH=DATE.slice(0,7);
if(P.get('date')&&/^\\d{4}-\\d{2}-\\d{2}$/.test(P.get('date'))){DATE=P.get('date');MONTH=DATE.slice(0,7)}
renderCal();renderSlots();
if(P.get('slot')){const s=SLOTS.find(x=>x.startsAt===P.get('slot'));if(s&&ld(s.startsAt)===DATE){SLOT=s;showForm()}}})();
`;
  return H(BKHEAD(ev.name) + '<div class=wrap style="max-width:1100px"><a class=m href="/c/' + esc(handle) + '">&larr; All meetings</a> <a class=m id=back2 style="display:none;cursor:pointer">&larr; Back to calendar</a><div class=card id=card style="margin-top:12px"><div class="panes" id=pick><div>' +
    '<div class="dot" style="background:' + esc(ev.color || '#ff3d9a') + ';margin-bottom:12px"></div><h1 style="font-size:22px">' + esc(ev.name) + '</h1><div class=m style="font-weight:600">' + esc(owner.name) + '</div>' +
    (ev.description ? '<p class=m style="white-space:pre-wrap">' + esc(ev.description) + '</p>' : '') +
    '<div style="border-top:1px solid var(--l);margin-top:14px;padding-top:14px"><div class=meta>&#9202; ' + ev.duration + ' min</div>' + (ev.location ? '<div class=meta>&#128205; ' + esc(ev.location) + '</div>' : '') + '<div class=meta>&#128100; ' + esc(owner.name) + '</div><div id=whenmeta></div></div>' +
    '<p class=m style="margin-top:28px;font-size:12px">Powered by Mynd</p></div>' +
    '<div><div class=mnav><h3 id=mtitle></h3><div style="display:flex;gap:6px"><button id=prev aria-label="Previous month">&lsaquo;</button><button id=next aria-label="Next month">&rsaquo;</button></div></div><div class=cal id=grid style="max-width:440px;margin:0 auto"></div>' +
    '<div style="max-width:440px;margin:14px auto 0"><label style="display:flex;align-items:center;gap:8px">&#127758; Time zone<select id=tzs style="margin:0"></select></label></div>' +
    '<p class=m id=none60 style="display:none;text-align:center">No times in the next 60 days</p></div>' +
    '<div><h3 id=sd style="font-size:17px"></h3><div class=sl id=sl></div></div></div>' +
    '<div class="panes two" id=formpane style="display:none"><div><div class="dot" style="background:' + esc(ev.color || '#ff3d9a') + ';margin-bottom:12px"></div><h1 style="font-size:22px">' + esc(ev.name) + '</h1><div class=m style="font-weight:600">' + esc(owner.name) + '</div><div style="border-top:1px solid var(--l);margin-top:14px;padding-top:14px"><div class=meta>&#9202; ' + ev.duration + ' min</div>' + (ev.location ? '<div class=meta>&#128205; ' + esc(ev.location) + '</div>' : '') + '<div id=whenmeta2></div></div></div>' +
    '<div><h2 style="font-size:22px;font-weight:600;margin-bottom:18px">Enter Details</h2><label>Name <span style="color:var(--p)">*</span></label><input id=n autocomplete=name maxlength=120><label>Email <span style="color:var(--p)">*</span></label><input id=m type=email autocomplete=email maxlength=254><button class="btn g" id=addg style="border-radius:99px">+ Add guests</button><div id=gwrap style="display:none"><label>Guest emails <span style="font-weight:400">(comma separated)</span></label><input id=ge placeholder="guest@example.com"></div><label>Notes</label><textarea id=o rows=4 maxlength=2000></textarea><div id=err style="color:#d6247f;min-height:20px"></div><button class=btn id=go style="border-radius:99px;padding:12px 26px">Schedule Event</button></div></div>' +
    '</div></div><script>' + js + '</script>');
}
const bkRecord = ev => ({id: ev.id, userId: ev.sub, name: ev.name, slug: ev.slug, description: ev.description || '', color: ev.color || '#ff3d9a', hostIds: JSON.stringify([ev.sub]), durationMinutes: ev.duration, location: ev.location || '', weekdays: ev.weekdays, startTime: bkRanges(ev)[0].startTime, endTime: bkRanges(ev)[0].endTime, timeRanges: ev.ranges, timeZone: ev.tz, enabled: !!ev.enabled, confirmationSubject: ev.confirm_subj || '', confirmationBody: ev.confirm_body || ''});
async function bookingPublic(req, env, url) {
  const p = url.pathname; await bkInit(env);
  // Mailflare-shaped public API (api parity): /api/public/booking?username= and /api/public/booking/<idOrSlug>?username=
  if (p === '/api/public/booking' && req.method === 'GET') {
    const u = url.searchParams.get('username'); if (!u) return J({error: 'Missing booking page'}, 400);
    const o = await bkOwner(env, u); if (!o) return J({error: 'Booking page not found'}, 404);
    const events = (await env.DB.prepare('SELECT * FROM bookevents WHERE sub=? AND enabled=1 ORDER BY created').bind(o.sub).all()).results
      .map(ev => ({id: ev.id, slug: ev.slug, name: ev.name, description: ev.description || '', durationMinutes: ev.duration, location: ev.location || '', weekdays: ev.weekdays, timeZone: ev.tz}));
    return J({name: o.name, username: u.toLowerCase(), events});
  }
  let pm = p.match(/^\/api\/public\/booking\/([^/]+)$/);
  if (pm) {
    const u = url.searchParams.get('username');
    const o = u ? await bkOwner(env, u) : null;
    if (u && !o) return J({error: 'Booking event not found'}, 404);
    const ev = o ? await bkType(env, o.sub, pm[1])
      : await env.DB.prepare('SELECT * FROM bookevents WHERE id=? AND enabled=1').bind(pm[1]).first();
    if (!ev) return J({error: 'Booking event not found'}, 404);
    const owner = o || await (async () => { const s = await env.DB.prepare('SELECT name FROM sessions WHERE sub=? ORDER BY exp DESC LIMIT 1').bind(ev.sub).first(); const mb = await env.DB.prepare('SELECT handle FROM mailbox WHERE sub=?').bind(ev.sub).first(); return {sub: ev.sub, name: (s && s.name) || (mb && mb.handle) || 'Mynd user', handle: mb && mb.handle}; })();
    if (req.method === 'GET') { const slots = await bkAvail(env, ev, 60); return J({event: bkRecord(ev), hostName: owner.name, slots}); }
    return bkDoBook(req, env, url, ev, owner);
  }
  let m = p.match(/^\/(?:book|c)\/([^/]+)\/?$/);
  if (m) { const o = await bkOwner(env, m[1]); if (!o) return H('<p>Not found.</p>', 404); const ts = (await env.DB.prepare('SELECT * FROM bookevents WHERE sub=? AND enabled=1 ORDER BY created').bind(o.sub).all()).results; return bkPublicList(m[1].toLowerCase(), o, ts); }
  m = p.match(/^\/(?:book|c)\/([^/]+)\/([^/]+)\/ics$/);
  if (m) {
    const o = await bkOwner(env, m[1]); const ev = o && await bkType(env, o.sub, m[2]); if (!ev) return H('<p>Not found.</p>', 404);
    const bk = await env.DB.prepare('SELECT * FROM bookings WHERE id=? AND tid=?').bind(String(url.searchParams.get('id') || ''), ev.id).first(); if (!bk) return H('<p>Not found.</p>', 404);
    return new Response(bkIcsText(ev, o.name, bk.start, bk.end), {headers: {'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'attachment; filename="invite.ics"'}});
  }
  m = p.match(/^\/(?:book|c)\/([^/]+)\/([^/]+)\/?$/);
  if (m) { const o = await bkOwner(env, m[1]); const bt = o && await bkType(env, o.sub, m[2]); if (!bt) return H('<p>Not found.</p>', 404); return bkPublicPage(m[1].toLowerCase(), o, bt); }
  m = p.match(/^\/api\/book\/([^/]+)\/([^/]+)\/(event|book)$/);
  if (m) {
    const o = await bkOwner(env, m[1]); const ev = o && await bkType(env, o.sub, m[2]); if (!ev) return J({error: 'Booking event not found'}, 404);
    if (m[3] === 'event') { const slots = await bkAvail(env, ev, 60); return J({event: bkRecord(ev), hostName: o.name, slots}); }
    return bkDoBook(req, env, url, ev, o, m[1].toLowerCase());
  }
  return null;
}
async function bkDoBook(req, env, url, ev, o, handleLower) {
    if (req.method !== 'POST') return J({error: 'method'}, 405);
    if (!(await bkAllow(env, req))) return J({error: 'Too many booking attempts. Try again in a minute.'}, 429);
    const b = await req.json().catch(() => null) || {}, name = String(b.name || '').trim(), email = String(b.email || '').trim().toLowerCase();
    if (!name || name.length > 120 || !/^\S+@\S+\.\S+$/.test(email) || email.length > 254 || typeof b.startsAt !== 'string') return J({error: 'Enter your name, email, and a time.'}, 400);
    const guests = bkGuestList(b.guestEmails, email), notes = String(b.notes || '').trim();
    if (guests === null || notes.length > 2000) return J({error: 'Check the guest emails and meeting notes.'}, 400);
    const slots = await bkAvail(env, ev, 60), slot = slots.find(s => s.startsAt === b.startsAt);
    if (!slot) return J({error: 'That time is no longer available.'}, 409);
    const start = Date.parse(slot.startsAt), end = Date.parse(slot.endsAt), id = rnd(9);
    await env.DB.prepare('INSERT INTO bookings (id, tid, sub, name, email, note, guests, start, end, created) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(id, ev.id, ev.sub, name, email, notes, guests.join(','), start, end, Date.now()).run();
    await env.DB.prepare('INSERT INTO events (id, sub, title, start, end, allday, place, notes, color, updated, tz, attendees) VALUES (?,?,?,?,?,0,?,?,?,?,?,?)').bind('bk' + id, ev.sub, ev.name + ' with ' + name, u2z(start, ev.tz), u2z(end, ev.tz), ev.location || '', ['Booked by ' + name + ' (' + email + ')', notes].filter(Boolean).join('\n\n'), ev.color || '#ff3d9a', Date.now(), ev.tz, [email, ...guests].join(',')).run();
    const handle = handleLower || (o.handle || '');
    const ics = '/book/' + handle + '/' + ev.slug + '/ics?id=' + id;
    let mailed = 'off';
    try {
      const when = bkWhenFmt(new Date(start), new Date(end), ev.tz, bkLocale(req));
      const vals = {guestName: name.replace(/\s+/g, ' ').trim(), eventName: ev.name, hostName: o.name, when, location: ev.location || '', notes, ics: url.origin + ics};
      const subject = bkTpl(ev.confirm_subj || BK_DEF_SUBJ, vals).replace(/[\r\n]+/g, ' ').trim() || bkTpl(BK_DEF_SUBJ, vals);
      const text = bkTpl(ev.confirm_body || BK_DEF_BODY, vals);
      const s1 = handle ? await sendAs(env, ev.sub, handle, [email], subject, text + '\n\n— Mynd Booking') : 'skipped';
      const s2 = handle ? await sendAs(env, ev.sub, handle, [handle + '@mynd.web.id'], 'New booking: ' + ev.name + ' with ' + name, name + ' (' + email + ') booked ' + ev.name + ':\n\nWhen: ' + when + (notes ? '\nNotes: ' + notes : '') + (guests.length ? '\nGuests: ' + guests.join(', ') : '') + '\n\nIt is in your Mynd Calendar.\n\n— Mynd Booking') : 'skipped';
      mailed = s1 === 'sent' && s2 === 'sent' ? 'sent' : (s1 === 'sent' || s2 === 'sent' ? 'partial' : s1);
    } catch (e) { mailed = 'error:' + String(e && e.message || e).slice(0, 150); }
    return J({booked: true, id, startsAt: slot.startsAt, endsAt: slot.endsAt, ics, mailed}, 201);
}
async function bookingApi(req, env, url, me) {
  await bkInit(env); const M = req.method, id = url.pathname.split('/')[3];
  if (M === 'GET') {
    const rows = (await env.DB.prepare('SELECT * FROM bookevents WHERE sub=? ORDER BY created').bind(me.sub).all()).results;
    const up = (await env.DB.prepare('SELECT b.*, t.name AS title FROM bookings b JOIN bookevents t ON t.id=b.tid WHERE b.sub=? AND b.end>? ORDER BY b.start LIMIT 50').bind(me.sub, Date.now()).all()).results;
    const handle = await handleOf(env, me);
    return J({events: rows.map(bkRecord), upcoming: up, handle, username: handle, currentUser: {id: me.sub, name: me.name || handle, email: handle + '@mynd.web.id'}, canManageHosts: false});
  }
  if (M === 'POST' || (M === 'PATCH' && id)) {
    const b = await req.json().catch(() => ({}));
    const v = bkParse(b); if (v.error) return J({error: v.error}, 400);
    if (M === 'POST') {
      if (await env.DB.prepare('SELECT 1 x FROM bookevents WHERE sub=? AND slug=?').bind(me.sub, v.slug).first()) return J({error: 'That link name is taken.'}, 409);
      const nid = rnd(6);
      await env.DB.prepare('INSERT INTO bookevents VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(nid, me.sub, v.name, v.slug, v.description, v.color, v.durationMinutes, v.location, JSON.stringify(v.weekdays), JSON.stringify(v.timeRanges), v.timeZone, v.enabled ? 1 : 0, v.confirmationSubject, v.confirmationBody, Date.now()).run();
      return J({event: bkRecord({id: nid, sub: me.sub, name: v.name, slug: v.slug, description: v.description, color: v.color, duration: v.durationMinutes, location: v.location, weekdays: JSON.stringify(v.weekdays), ranges: JSON.stringify(v.timeRanges), tz: v.timeZone, enabled: v.enabled ? 1 : 0, confirm_subj: v.confirmationSubject, confirm_body: v.confirmationBody})}, 201);
    }
    const own = await env.DB.prepare('SELECT id FROM bookevents WHERE id=? AND sub=?').bind(id, me.sub).first(); if (!own) return J({error: 'not found'}, 404);
    if (await env.DB.prepare('SELECT 1 x FROM bookevents WHERE sub=? AND slug=? AND id<>?').bind(me.sub, v.slug, id).first()) return J({error: 'That link name is taken.'}, 409);
    await env.DB.prepare('UPDATE bookevents SET name=?, slug=?, description=?, color=?, duration=?, location=?, weekdays=?, ranges=?, tz=?, enabled=?, confirm_subj=?, confirm_body=? WHERE id=? AND sub=?').bind(v.name, v.slug, v.description, v.color, v.durationMinutes, v.location, JSON.stringify(v.weekdays), JSON.stringify(v.timeRanges), v.timeZone, v.enabled ? 1 : 0, v.confirmationSubject, v.confirmationBody, id, me.sub).run();
    return J({event: bkRecord({id, sub: me.sub, name: v.name, slug: v.slug, description: v.description, color: v.color, duration: v.durationMinutes, location: v.location, weekdays: JSON.stringify(v.weekdays), ranges: JSON.stringify(v.timeRanges), tz: v.timeZone, enabled: v.enabled ? 1 : 0, confirm_subj: v.confirmationSubject, confirm_body: v.confirmationBody})});
  }
  if (M === 'DELETE' && id) { await env.DB.prepare('DELETE FROM bookevents WHERE id=? AND sub=?').bind(id, me.sub).run(); return J({ok: true}); }
  return J({error: 'method'}, 405);
}
function bookingPage(me, handle) {
  const js = `const $=s=>document.querySelector(s);const E=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const COLORS=${JSON.stringify(BKCOLORS)},WDN=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],DEFS='Confirmed: {eventName} with {hostName}',DEFB='Hi {guestName},\\n\\nyour booking is confirmed: {eventName} with {hostName}.\\n\\nWhen: {when}\\nWhere: {location}\\n\\nAdd it to your calendar: {ics}\\n\\nReply to this email if you need to change or cancel it.',PH=['guestName','eventName','hostName','when','location','notes','ics'];
let EVS=[],H='',F=null,EDIT=null,SEC=null;
const BTZ=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',TZS=(Intl.supportedValuesOf?Intl.supportedValuesOf('timeZone'):['UTC',BTZ]);
const t2m=v=>{const[a,b]=v.split(':').map(Number);return a*60+b};
const avl=e=>{const d=JSON.parse(e.weekdays||'[]');if(!d.length)return 'No days';const r=JSON.parse(e.timeRanges||'[]');return d.map(x=>WDN[x]).join(', ')+' \\u00b7 '+(r.length===1?r[0].startTime+'\\u2013'+r[0].endTime:r.length+' time windows')};
function empty(){return{name:'',slug:'',description:'',color:COLORS[0],durationMinutes:30,location:'',weekdays:[1,2,3,4,5],timeRanges:[{startTime:'09:00',endTime:'17:00'}],timeZone:BTZ,enabled:true,confirmationSubject:'',confirmationBody:''}}
function fromEv(e){return{name:e.name,slug:e.slug,description:e.description||'',color:e.color||COLORS[0],durationMinutes:e.durationMinutes,location:e.location||'',weekdays:JSON.parse(e.weekdays||'[]'),timeRanges:JSON.parse(e.timeRanges||'[]'),timeZone:e.timeZone,enabled:!!e.enabled,confirmationSubject:e.confirmationSubject||'',confirmationBody:e.confirmationBody||''}}
async function load(){const r=await(await fetch('/api/booking')).json();EVS=r.events;H=r.handle;$('#pub').href='/c/'+H;$('#pub').textContent=location.origin+'/c/'+H;
let evs=[...EVS];
if(!EVS.length)evs=[{id:'t30',name:'30 Minute Meeting',slug:'30-minute-meeting',durationMinutes:30,weekdays:'[1,2,3,4,5]',timeRanges:'[{"startTime":"09:00","endTime":"11:00"}]',timeZone:BTZ,enabled:0,tpl:1,color:COLORS[0],description:'',location:''},{id:'t15',name:'15 Minute Meeting',slug:'15-minute-meeting',durationMinutes:15,weekdays:'[1,2,3,4,5]',timeRanges:'[{"startTime":"14:00","endTime":"16:00"}]',timeZone:BTZ,enabled:0,tpl:1,color:COLORS[0],description:'',location:''}];
$('#types').innerHTML=evs.length?evs.map(t=>'<div class=row><div style="display:flex;gap:12px;align-items:center;min-width:0"><span class=dot style="background:'+E(t.color||COLORS[0])+'"></span><div style="min-width:0"><b>'+E(t.name)+'</b> <span class=pill>'+t.durationMinutes+' min</span> '+(t.tpl?'<span class="pill" style="background:var(--l);color:var(--m)">Template</span>':t.enabled?'':'<span class="pill" style="background:var(--l);color:var(--m)">Off</span>')+'<div class=m>'+E(avl(t))+'</div><div class=m style="font-size:12px">'+location.origin+'/c/'+H+'/'+E(t.slug)+'</div></div></div><div style="flex:none"><button class="btn g" data-copy="'+E(t.slug)+'">Copy link</button> <button class="btn g" data-edit="'+E(t.id)+'">Edit</button> '+(t.tpl?'':'<button class="btn g" data-tgl="'+E(t.id)+'">'+(t.enabled?'Turn off':'Turn on')+'</button> <button class="btn g" data-del="'+E(t.id)+'">Delete</button>')+'</div></div>').join(''):'<div class="row m">No booking links yet.</div>';
$('#up').innerHTML=r.upcoming.length?r.upcoming.map(b=>'<div class=row><div><b>'+E(b.name)+'</b> <span class=m>'+E(b.email)+'</span>'+(b.guests?'<div class=m>Guests: '+E(b.guests)+'</div>':'')+'<div class=m>'+E(b.title)+(b.note?' \\u00b7 '+E(b.note):'')+'</div></div><div style="flex:none">'+new Date(b.start).toLocaleString([],{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+'</div></div>').join(''):'<div class="row m">No upcoming bookings.</div>'}
function nextRange(){const len=Math.ceil(Math.max(F.durationMinutes,60)/15)*15;const occ=F.timeRanges.map(r=>({s:t2m(r.startTime),e:t2m(r.endTime)})).sort((a,b)=>a.s-b.s);let s=occ.length?occ[occ.length-1].e:540;if(s+len>1405){s=0;for(const r of occ){if(s+len<=r.s)break;s=Math.max(s,r.e)}}const e=Math.min(s+len,1405);const f=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');return{startTime:f(s),endTime:f(e)}}
function sec(t,open,body,preview){return '<div class="sec'+(SEC===t?' open':'')+'"><h3 data-sec="'+t+'">'+t[0].toUpperCase()+t.slice(1)+'<span class=chev>\\u25be</span></h3>'+(SEC===t?body:'<div class=m style="margin-top:6px;cursor:pointer" data-sec="'+t+'">'+preview+'</div>')+'</div>'}
function renderEditor(){if(!F)return;$('#panel').classList.add('open');
$('#etitle').innerHTML='<button class="dot" data-sec="event" style="border:0;cursor:pointer;background:'+F.color+'"></button><b style="font-size:20px;flex:1;min-width:0;word-break:break-word">'+E(F.name||'New meeting')+'</b>';
const dur=[15,30,45,60].includes(F.durationMinutes)?String(F.durationMinutes):'custom';
$('#ebody').innerHTML=
sec('event',0,'<label>Link name</label><input id=f-slug value="'+E(F.slug)+'" placeholder="30-minute-meeting"><div class=m style="font-size:12px;word-break:break-all">/c/'+H+'/'+E(F.slug||'event-slug')+'</div><label>Description</label><textarea id=f-desc rows=3 maxlength=2000>'+E(F.description)+'</textarea><label>Color</label><div class=sw>'+COLORS.map(c=>'<button data-color="'+c+'" class="'+(F.color===c?'on':'')+'" style="background:'+c+'"></button>').join('')+'</div>','Color, link name, description')
+sec('duration',0,'<label>Meeting length</label><select id=f-dur><option value=15'+(dur==='15'?' selected':'')+'>15 minutes</option><option value=30'+(dur==='30'?' selected':'')+'>30 minutes</option><option value=45'+(dur==='45'?' selected':'')+'>45 minutes</option><option value=60'+(dur==='60'?' selected':'')+'>1 hour</option><option value=custom'+(dur==='custom'?' selected':'')+'>Custom</option></select>'+(dur==='custom'?'<input id=f-durc type=number min=5 max=480 step=5 value="'+F.durationMinutes+'">':''),(F.durationMinutes===60?'1 hour':F.durationMinutes+' min'))
+sec('location',0,'<label>Location</label><input id=f-loc value="'+E(F.location)+'" maxlength=240 placeholder="Video call link, office, ">',(F.location||'No location'))
+sec('availability',0,'<label>Available days</label><div class=wdp>'+WDN.map((d,i)=>'<button data-day="'+i+'" class="'+(F.weekdays.includes(i)?'on':'')+'">'+d+'</button>').join('')+'</div><label>Times</label><div id=f-ranges>'+F.timeRanges.map((r,i)=>'<div class=tr><label>From<input type=time step=900 data-ri="'+i+'" data-rf="startTime" value="'+r.startTime+'"></label><label>To<input type=time step=900 data-ri="'+i+'" data-rf="endTime" value="'+r.endTime+'"></label><button data-rm="'+i+'" '+(F.timeRanges.length===1?'disabled':'')+' title="Remove">\\u00d7</button></div>').join('')+'</div><button class="btn g" id=f-addr '+(F.timeRanges.length>=12?'disabled':'')+'>+ Add time</button><div class=m style="font-size:12px;margin-top:8px">Times use <select id=f-tz style="width:auto;display:inline-block;padding:4px 8px;margin:0">'+TZS.map(z=>'<option'+(z===F.timeZone?' selected':'')+'>'+z+'</option>').join('')+'</select></div>',(F.weekdays.length?F.weekdays.map(d=>WDN[d]).join(', ')+' \\u00b7 '+(F.timeRanges.length===1?F.timeRanges[0].startTime+'\\u2013'+F.timeRanges[0].endTime:F.timeRanges.length+' time windows'):'No days'))
+sec('confirmation',0,'<p class=m style="font-size:12px">The email your guest gets after booking. Leave empty to use the default.</p><label>Subject</label><input id=f-cs value="'+E(F.confirmationSubject)+'" placeholder="'+DEFS+'" maxlength=200><label>Message</label><textarea id=f-cb rows=8 maxlength=5000 placeholder="'+DEFB.replace(/"/g,'&quot;')+'">'+E(F.confirmationBody)+'</textarea><button class="btn g" id=f-cdef>Use default text</button><div style="margin-top:10px">'+PH.map(p=>'<button class="pill" style="border:0;cursor:pointer;font-family:monospace" data-ph="'+p+'">{'+p+'}</button>').join(' ')+'</div>',(F.confirmationSubject||F.confirmationBody?'Custom confirmation':'Default confirmation'));
$('#esave').textContent=EDIT?'Save changes':'Create'}
function openEditor(f,id){F=f;EDIT=id;SEC=null;renderEditor()}
function closeEditor(){$('#panel').classList.remove('open');F=null;EDIT=null}
function readF(){if($('#f-slug'))F.slug=$('#f-slug').value.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,80);if($('#f-desc'))F.description=$('#f-desc').value;if($('#f-dur')){const v=$('#f-dur').value;F.durationMinutes=v==='custom'?Math.min(480,Math.max(5,+($('#f-durc')?$('#f-durc').value:90)||90)):+v}if($('#f-loc'))F.location=$('#f-loc').value;document.querySelectorAll('[data-ri]').forEach(i=>{F.timeRanges[+i.dataset.ri][i.dataset.rf]=i.value});if($('#f-tz'))F.timeZone=$('#f-tz').value;if($('#f-cs'))F.confirmationSubject=$('#f-cs').value;if($('#f-cb'))F.confirmationBody=$('#f-cb').value}
$('#panel').onclick=async e=>{
if(e.target.id==='panel'){closeEditor();return}
const se=e.target.closest('[data-sec]');if(se){readF();SEC=SEC===se.dataset.sec?null:se.dataset.sec;renderEditor();return}
const sw=e.target.closest('[data-color]');if(sw){readF();F.color=sw.dataset.color;renderEditor();return}
const wd=e.target.closest('[data-day]');if(wd){readF();const d=+wd.dataset.day;F.weekdays=F.weekdays.includes(d)?F.weekdays.filter(x=>x!==d):[...F.weekdays,d].sort();renderEditor();return}
const rm=e.target.closest('[data-rm]');if(rm){readF();F.timeRanges=F.timeRanges.filter((_,i)=>i!==+rm.dataset.rm);renderEditor();return}
if(e.target.id==='f-addr'){readF();F.timeRanges=[...F.timeRanges,nextRange()];renderEditor();return}
if(e.target.id==='f-dur'){readF();renderEditor();return}
if(e.target.id==='f-tz'){readF();renderEditor();return}
if(e.target.id==='f-cdef'){F.confirmationSubject=DEFS;F.confirmationBody=DEFB;renderEditor();return}
const ph=e.target.closest('[data-ph]');if(ph){const cb=$('#f-cb');if(cb){const s=cb.selectionStart||cb.value.length;cb.value=cb.value.slice(0,s)+'{'+ph.dataset.ph+'}'+cb.value.slice(cb.selectionEnd||s);F.confirmationBody=cb.value}return}
if(e.target.id==='ecancel'){closeEditor();return}
if(e.target.id==='esave'){readF();F.name=$('#ename')?$('#ename').value:F.name;
if(!F.name.trim()){SEC='event';renderEditor();$('#ename').focus();return}
if(!F.slug)F.slug=F.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,80);
e.target.disabled=true;const r=await fetch(EDIT?'/api/booking/'+EDIT:'/api/booking',{method:EDIT?'PATCH':'POST',headers:{'content-type':'application/json'},body:JSON.stringify(F)});const j=await r.json();e.target.disabled=false;
if(!r.ok){alert(j.error||'Could not save.');return}closeEditor();load()}};
document.addEventListener('click',async e=>{
const cp=e.target.closest('[data-copy]');if(cp){navigator.clipboard.writeText(location.origin+'/c/'+H+'/'+cp.dataset.copy);cp.textContent='Copied';setTimeout(()=>cp.textContent='Copy link',1500);return}
const ed=e.target.closest('[data-edit]');if(ed){const t=ed.dataset.edit==='t30'||ed.dataset.edit==='t15'?null:EVS.find(x=>x.id===ed.dataset.edit);if(t){openEditor(fromEv(t),t.id)}else{const tpl=ed.dataset.edit==='t30'?{name:'30 Minute Meeting',slug:'30-minute-meeting',durationMinutes:30,timeRanges:[{startTime:'09:00',endTime:'11:00'}]}:{name:'15 Minute Meeting',slug:'15-minute-meeting',durationMinutes:15,timeRanges:[{startTime:'14:00',endTime:'16:00'}]};openEditor({...empty(),...tpl},null)}return}
const tg=e.target.closest('[data-tgl]');if(tg){const t=EVS.find(x=>x.id===tg.dataset.tgl);const f=fromEv(t);f.enabled=!t.enabled;await fetch('/api/booking/'+t.id,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify(f)});load();return}
const del=e.target.closest('[data-del]');if(del&&confirm('Delete this booking link?')){await fetch('/api/booking/'+del.dataset.del,{method:'DELETE'});load()}});
$('#new').onclick=()=>openEditor(empty(),null);load();`;
  return H(BKHEAD('Mynd Booking') + '<div class=wrap><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><div><h1>Booking links</h1><div class=m>Share a link, people pick a free time, it lands in your Mynd Calendar. Your public page: <a id=pub></a></div></div><button class=btn id=new>+ New booking link</button></div><div class=card style="margin-top:20px"><div id=types></div></div><div class=card style="margin-top:20px"><div class=row><h2>Upcoming bookings</h2></div><div id=up></div></div><p><a class=m href="/">Back to Mynd Workspace</a></p></div><div class=panel id=panel><div class=sheet><div style="display:flex;gap:10px;align-items:center" id=etitle></div><input id=ename style="display:none"><div id=ebody></div><div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px"><button class="btn g" id=ecancel>Cancel</button><button class=btn id=esave>Create</button></div></div></div><script>' + js + '</script>');
}
// ===== Mynd Drive: Mailflare-parity API (slice 4a) =====
// Ported from Mailflare's Drive (https://github.com/hieunc229/mailflare, AGPL-3.0): same routes, shapes and
// error strings. Storage ported from R2 to D1 base64 chunks (R2 needs a card; Mynd is $0). AGPL-3.0.
const DR2_PART = 450000, DR2_MAXPARTS = 10000, DR2_RESUME_MS = 3 * 24 * 3600 * 1000, DR2_MAXDEPTH = 64;
const DR2_QUOTA = 250 * 1024 * 1024, DR2_MAXFILE = DR2_QUOTA, DR2_MAXNAME = 255;
async function dr2Init(env) {
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS drive_items (id TEXT PRIMARY KEY, sub TEXT, parent TEXT, name TEXT, kind TEXT, mime TEXT, size INTEGER, link_token TEXT, trashed INTEGER, created INTEGER, updated INTEGER, upload_id TEXT, upload_part_size INTEGER, upload_fingerprint TEXT)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS drive_shares (id TEXT PRIMARY KEY, item_id TEXT, user_sub TEXT, role TEXT, created INTEGER)'),
    env.DB.prepare('CREATE UNIQUE INDEX IF NOT EXISTS drive_shares_pair ON drive_shares (item_id, user_sub)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS drive_items_sub ON drive_items (sub, parent)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS drive_items_parent ON drive_items (parent)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS drive_items_token ON drive_items (link_token)'),
  ]);
  try { await env.DB.prepare('ALTER TABLE drive_items ADD COLUMN link_exp INTEGER').run(); } catch (e) {}
  const legacy = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='drivefiles'").first();
  if (legacy) {
    await env.DB.prepare("INSERT OR IGNORE INTO drive_items (id, sub, parent, name, kind, mime, size, link_token, link_exp, trashed, created, updated) SELECT id, sub, CASE WHEN parent='root' OR parent='' THEN NULL ELSE parent END, name, CASE WHEN folder=1 THEN 'folder' ELSE 'file' END, mime, size, share, NULL, CASE WHEN trashed=1 THEN updated ELSE NULL END, created, updated FROM drivefiles").run();
  }
  const cut = Date.now() - 30 * 864e5;
  await env.DB.prepare('DELETE FROM drivechunks WHERE fid IN (SELECT id FROM drive_items WHERE trashed IS NOT NULL AND trashed < ?)').bind(cut).run();
  await env.DB.prepare('DELETE FROM drive_items WHERE trashed IS NOT NULL AND trashed < ?').bind(cut).run();
}
const dr2Norm = v => { if (typeof v !== 'string') return null; const n = v.replace(/[\u0000-\u001f/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, DR2_MAXNAME).replace(/[\ud800-\udbff]$/, ''); return n && n !== '.' && n !== '..' ? n : null; };
const dr2B64e = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const dr2B64d = t => { const bin = atob(t); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
const dr2ShaB = async b => b64u(await crypto.subtle.digest('SHA-256', b));
const dr2Item = async (env, id) => await env.DB.prepare('SELECT * FROM drive_items WHERE id=?').bind(id).first();
async function dr2Chain(env, item) {
  const chain = [item]; let cur = item;
  while (cur.parent && chain.length < DR2_MAXDEPTH) { const p = await dr2Item(env, cur.parent); if (!p) break; chain.unshift(p); cur = p; }
  return chain;
}
async function dr2Role(env, sub, item, allowTrashed) {
  const chain = await dr2Chain(env, item);
  if (!allowTrashed && chain.some(e => e.trashed)) return null;
  if (item.sub === sub) return 'owner';
  const ids = chain.map(e => e.id), ph = ids.map(() => '?').join(',');
  const rs = (await env.DB.prepare('SELECT role FROM drive_shares WHERE user_sub=? AND item_id IN (' + ph + ')').bind(sub, ...ids).all()).results;
  if (rs.some(r => r.role === 'edit')) return 'edit';
  return rs.length ? 'view' : null;
}
const dr2CanEdit = role => role === 'owner' || role === 'edit';
async function dr2Descendants(env, rootIds) {
  const found = []; let level = rootIds;
  for (let d = 0; level.length && d < DR2_MAXDEPTH; d++) {
    const nx = [];
    for (let i = 0; i < level.length; i += 50) {
      const slice = level.slice(i, i + 50), ph = slice.map(() => '?').join(',');
      const rs = (await env.DB.prepare('SELECT id, kind FROM drive_items WHERE parent IN (' + ph + ')').bind(...slice).all()).results;
      for (const r of rs) { found.push(r); if (r.kind === 'folder') nx.push(r.id); }
    }
    level = nx;
  }
  return found;
}
async function dr2Delete(env, roots) {
  const desc = await dr2Descendants(env, roots.filter(r => r.kind === 'folder').map(r => r.id));
  const ids = roots.map(r => r.id).concat(desc.map(r => r.id));
  for (let i = 0; i < ids.length; i += 50) {
    const slice = ids.slice(i, i + 50), ph = slice.map(() => '?').join(',');
    await env.DB.prepare('DELETE FROM drivechunks WHERE fid IN (' + ph + ')').bind(...slice).run();
    await env.DB.prepare('DELETE FROM drive_shares WHERE item_id IN (' + ph + ')').bind(...slice).run();
    await env.DB.prepare('DELETE FROM drive_items WHERE id IN (' + ph + ')').bind(...slice).run();
  }
}
async function dr2WithoutTrashedAncestors(env, rows) {
  const cache = new Map();
  async function hidden(folderId) {
    const path = []; let cur = folderId, hid = false;
    while (cur && path.length < DR2_MAXDEPTH) {
      const k = cache.get(cur); if (k !== undefined) { hid = k; break; }
      const f = await dr2Item(env, cur); path.push(cur);
      if (!f) break;
      if (f.trashed) { hid = true; break; }
      cur = f.parent;
    }
    for (const id of path) cache.set(id, hid);
    return hid;
  }
  const kept = [];
  for (const r of rows) if (!(await hidden(r.parent))) kept.push(r);
  return kept;
}
async function dr2TrimShared(env, sub, chain) {
  for (let i = 0; i < chain.length; i++) {
    const s = await env.DB.prepare('SELECT id FROM drive_shares WHERE item_id=? AND user_sub=?').bind(chain[i].id, sub).first();
    if (s) return chain.slice(i);
  }
  return chain;
}
async function dr2OwnerInfo(env, subs) {
  const map = new Map();
  for (let i = 0; i < subs.length; i += 50) {
    const slice = subs.slice(i, i + 50), ph = slice.map(() => '?').join(',');
    const rs = (await env.DB.prepare('SELECT sub, email, name FROM sessions WHERE sub IN (' + ph + ') GROUP BY sub').bind(...slice).all()).results;
    for (const r of rs) map.set(r.sub, r.name || r.email || '');
  }
  return map;
}
async function dr2Dtos(env, rows, sub, roleFor) {
  if (!rows.length) return [];
  const owners = await dr2OwnerInfo(env, [...new Set(rows.map(r => r.sub))]);
  const sharedIds = new Set();
  for (let i = 0; i < rows.length; i += 50) {
    const slice = rows.slice(i, i + 50).map(r => r.id), ph = slice.map(() => '?').join(',');
    const rs = (await env.DB.prepare('SELECT item_id FROM drive_shares WHERE item_id IN (' + ph + ')').bind(...slice).all()).results;
    for (const r of rs) sharedIds.add(r.item_id);
  }
  const iso = ms => new Date(ms).toISOString();
  return rows.map(r => ({
    id: r.id, kind: r.kind, name: r.name, size: r.size, contentType: r.mime, parentId: r.parent,
    ownerId: r.sub, ownerName: owners.get(r.sub) || '', ownerHasAvatar: false,
    role: roleFor ? roleFor(r) : (r.sub === sub ? 'owner' : 'view'),
    shared: sharedIds.has(r.id) || !!r.link_token,
    linkToken: r.sub === sub ? (r.link_token || null) : null,
    trashedAt: r.trashed ? iso(r.trashed) : null, updatedAt: iso(r.updated),
  }));
}
// Category filters, ported from Mailflare's categories.ts. Constants only, never user input.
const DR2_PHOTO_EXT = ['jpg','jpeg','png','gif','webp','avif','heic','heif','bmp','tif','tiff','svg','raw','dng'];
const DR2_VIDEO_EXT = ['mp4','mov','m4v','mkv','webm','avi','wmv','mpg','mpeg','3gp'];
const DR2_DOC_EXT = ['pdf','doc','docx','xls','xlsx','ppt','pptx','txt','md','csv','rtf','odt','ods','odp','pages','numbers','key','epub'];
const DR2_CATS = ['photos', 'videos', 'documents', 'others'];
function dr2CatSql(cat) {
  const ext = l => l.map(e => "lower(name) LIKE '%." + e + "'").join(' OR ');
  const photo = "(mime LIKE 'image/%' OR " + ext(DR2_PHOTO_EXT) + ')';
  const video = "(mime LIKE 'video/%' OR " + ext(DR2_VIDEO_EXT) + ')';
  const doc = "(mime LIKE 'text/%' OR mime LIKE 'application/vnd.%' OR mime IN ('application/pdf','application/msword','application/rtf','application/json','application/epub+zip') OR " + ext(DR2_DOC_EXT) + ')';
  if (cat === 'photos') return photo;
  if (cat === 'videos') return video;
  if (cat === 'documents') return '((' + doc + ') AND NOT (' + photo + ') AND NOT (' + video + '))';
  return '(NOT (' + photo + ') AND NOT (' + video + ') AND NOT (' + doc + '))';
}
const dr2LikeEsc = q => q.replace(/[\\%_]/g, c => '\\' + c);
// Inline content-type whitelist, ported from Mailflare's http/content-type.ts: uploader-supplied types are
// untrusted, so only known-safe types render inline; everything else downloads as opaque bytes.
const DR2_INLINE = new Set(['application/pdf','application/json','text/plain','text/csv','image/png','image/jpeg','image/gif','image/webp','image/avif','image/bmp']);
function dr2InlineType(ct) {
  if (!ct || ct.includes(',')) return null;
  const essence = ct.split(';', 1)[0].trim().toLowerCase();
  if (!/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(essence)) return null;
  if (!DR2_INLINE.has(essence) && !essence.startsWith('audio/') && !essence.startsWith('video/')) return null;
  if (!essence.startsWith('text/')) return essence;
  const cs = ct.match(/;\s*charset\s*=\s*"?([a-z0-9_.:-]+)"?\s*(?:;|$)/i);
  return cs ? essence + '; charset=' + cs[1] : essence;
}
const dr2WF = s => { let o = ''; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) { const d = s.charCodeAt(i + 1); if (d >= 0xDC00 && d <= 0xDFFF) { o += s[i] + s[++i]; continue; } } o += (c >= 0xD800 && c <= 0xDFFF) ? '\ufffd' : s[i]; } return o; };
function dr2Disposition(filename, inline) {
  const name = dr2WF(String(filename));
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\%]/g, '_');
  const enc = encodeURIComponent(name).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  return (inline ? 'inline' : 'attachment') + '; filename="' + ascii + '"; filename*=UTF-8\'\'' + enc;
}
function dr2ParseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec((header || '').trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start, end;
  if (m[1] === '') { const suffix = Number(m[2]); if (suffix === 0) return 'invalid'; start = Math.max(size - suffix, 0); end = size - 1; }
  else { start = Number(m[1]); end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1); }
  return start >= size || start > end ? 'invalid' : { start, end };
}
// Streams a file from D1 chunks with Range/If-Range, ported from Mailflare's streamDriveFile (R2 -> D1 chunks).
function dr2Stream(env, req, item, download) {
  if (item.kind !== 'file') return new Response('Not a file', { status: 400 });
  const inlineType = download ? null : dr2InlineType(item.mime);
  const etag = '"' + item.id + '-' + Number(item.updated).toString(36) + '-' + Number(item.size).toString(36) + '"';
  const headers = new Headers();
  headers.set('Content-Type', inlineType || 'application/octet-stream');
  headers.set('Content-Disposition', dr2Disposition(item.name, inlineType !== null));
  headers.set('Accept-Ranges', 'bytes');
  headers.set('ETag', etag);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Content-Security-Policy', inlineType === 'application/pdf' ? "frame-ancestors 'self'" : "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('Cache-Control', 'private, no-store');
  const ifRange = req.headers.get('If-Range');
  const range = ifRange && ifRange !== etag ? null : dr2ParseRange(req.headers.get('Range'), item.size);
  if (range === 'invalid') { headers.set('Content-Range', 'bytes */' + item.size); return new Response(null, { status: 416, headers }); }
  const start = range ? range.start : 0, end = range ? range.end : item.size - 1;
  headers.set('Content-Length', String(item.size ? end - start + 1 : 0));
  if (range) headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + item.size);
  if (req.method === 'HEAD') return new Response(null, { status: range ? 206 : 200, headers });
  let ci = item.size ? Math.floor(start / DR2_PART) : 0;
  const lastCi = item.size ? Math.floor(end / DR2_PART) : -1;
  const stream = new ReadableStream({
    async pull(c) {
      if (ci > lastCi) { c.close(); return; }
      const row = await env.DB.prepare('SELECT data FROM drivechunks WHERE fid=? AND n=?').bind(item.id, ci).first();
      if (!row) { c.error(new Error('missing chunk')); return; }
      let bytes = dr2B64d(row.data);
      const cs = ci * DR2_PART;
      if (cs + bytes.length > end + 1) bytes = bytes.subarray(0, end + 1 - cs);
      if (cs < start) bytes = bytes.subarray(start - cs);
      c.enqueue(bytes); ci++;
    },
  });
  return new Response(stream, { status: range ? 206 : 200, headers });
}
async function dr2AccountByEmail(env, email) {
  const r = await env.DB.prepare('SELECT sub, email, name FROM sessions WHERE lower(email)=? GROUP BY sub').bind(email).first();
  if (r) return { sub: r.sub, name: r.name || r.email, email: r.email };
  if (email.endsWith('@mynd.web.id')) {
    const m = await env.DB.prepare('SELECT handle, sub FROM mailbox WHERE handle=?').bind(email.slice(0, -12)).first();
    if (m) return { sub: m.sub, name: m.handle, email };
  }
  return null;
}
async function dr2ListShares(env, itemId) {
  const rows = (await env.DB.prepare('SELECT id, user_sub, role, created FROM drive_shares WHERE item_id=? ORDER BY created').bind(itemId).all()).results;
  const names = await dr2OwnerInfo(env, rows.map(r => r.user_sub));
  const emails = new Map();
  for (let i = 0; i < rows.length; i += 50) {
    const slice = rows.slice(i, i + 50).map(r => r.user_sub); if (!slice.length) continue;
    const ph = slice.map(() => '?').join(',');
    const rs = (await env.DB.prepare('SELECT sub, email FROM sessions WHERE sub IN (' + ph + ') GROUP BY sub').bind(...slice).all()).results;
    for (const r of rs) emails.set(r.sub, r.email);
  }
  return rows.map(r => ({ id: r.id, userId: r.user_sub, name: names.get(r.user_sub) || '', email: emails.get(r.user_sub) || '', role: r.role }));
}
async function driveApi2(req, env, url, me) {
  await dr2Init(env);
  const M = req.method, parts = url.pathname.split('/').filter(Boolean), sec = parts[2], sub = me.sub;
  const meta = async () => ({ storageUsed: Number((await env.DB.prepare('SELECT COALESCE(SUM(size),0) s FROM drive_items WHERE sub=?').bind(sub).first()).s) || 0, storageLimit: DR2_QUOTA });
  // GET /api/drive/items — list. Views: my (default), shared, trash, attachments; filters: parent, q, types.
  if (M === 'GET' && sec === 'items' && parts.length === 3) {
    const view = url.searchParams.get('view') || 'my', parentId = url.searchParams.get('parent'), q = (url.searchParams.get('q') || '').trim();
    const types = [...new Set((url.searchParams.get('types') || '').split(',').filter(t => DR2_CATS.includes(t)))];
    const typeFilter = types.length ? "(kind='folder' OR " + types.map(dr2CatSql).join(' OR ') + ')' : '';
    const m = await meta();
    const respond = (items, extra) => J({ items, path: extra.path || [], role: extra.role, ...m });
    if (parentId) {
      const folder = await dr2Item(env, parentId);
      const role = folder && folder.kind === 'folder' ? await dr2Role(env, sub, folder) : null;
      if (!folder || !role) return J({ error: 'Folder not found' }, 404);
      let sql = 'SELECT * FROM drive_items WHERE parent=? AND trashed IS NULL AND upload_id IS NULL';
      if (typeFilter) sql += ' AND ' + typeFilter;
      const rows = (await env.DB.prepare(sql).bind(folder.id).all()).results;
      const chain = await dr2Chain(env, folder);
      const visible = role === 'owner' ? chain : await dr2TrimShared(env, sub, chain);
      return respond(await dr2Dtos(env, rows, sub, () => role), { path: visible.map(e => ({ id: e.id, name: e.name })), role });
    }
    // Attachments view: Mailflare lists email attachments as virtual items; Mynd maps none yet (see slice report).
    if (view === 'attachments') return respond([], { role: 'view' });
    if (view === 'shared') {
      let sql = 'SELECT drive_items.*, drive_shares.role srole FROM drive_shares JOIN drive_items ON drive_shares.item_id = drive_items.id WHERE drive_shares.user_sub=? AND drive_items.trashed IS NULL AND drive_items.upload_id IS NULL';
      if (typeFilter) sql += ' AND ' + typeFilter;
      const rows = (await env.DB.prepare(sql + ' ORDER BY drive_shares.created DESC').bind(sub).all()).results;
      const roles = new Map(rows.map(r => [r.id, r.srole]));
      const visible = await dr2WithoutTrashedAncestors(env, rows);
      return respond(await dr2Dtos(env, visible, sub, r => roles.get(r.id) || 'view'), { role: 'view' });
    }
    if (view === 'trash') {
      let sql = 'SELECT * FROM drive_items WHERE sub=? AND trashed IS NOT NULL';
      if (typeFilter) sql += ' AND ' + typeFilter;
      const rows = (await env.DB.prepare(sql + ' ORDER BY trashed DESC').bind(sub).all()).results;
      return respond(await dr2Dtos(env, rows, sub), { role: 'owner' });
    }
    if (types.length && !q) {
      const sql = "SELECT * FROM drive_items WHERE sub=? AND kind='file' AND trashed IS NULL AND upload_id IS NULL AND (" + types.map(dr2CatSql).join(' OR ') + ') ORDER BY updated DESC LIMIT 1000';
      const rows = (await env.DB.prepare(sql).bind(sub).all()).results;
      return respond(await dr2Dtos(env, await dr2WithoutTrashedAncestors(env, rows), sub), { role: 'owner' });
    }
    let sql = 'SELECT * FROM drive_items WHERE sub=? AND trashed IS NULL AND upload_id IS NULL', binds = [sub];
    if (q) { sql += " AND name LIKE ? ESCAPE '\\'"; binds.push('%' + dr2LikeEsc(q) + '%'); } else sql += ' AND parent IS NULL';
    if (typeFilter) sql += ' AND ' + typeFilter;
    sql += ' ORDER BY updated DESC LIMIT ' + (q ? 200 : 1000);
    const rows = (await env.DB.prepare(sql).bind(...binds).all()).results;
    return respond(await dr2Dtos(env, rows, sub), { role: 'owner' });
  }
  // POST /api/drive/items — create a folder
  if (M === 'POST' && sec === 'items' && parts.length === 3) {
    const b = await req.json().catch(() => ({}));
    const name = dr2Norm(b.name);
    if (!name) return J({ error: 'Enter a folder name' }, 400);
    let ownerId = sub, parentId = null;
    if (typeof b.parentId === 'string' && b.parentId) {
      const parent = await dr2Item(env, b.parentId);
      const role = parent && parent.kind === 'folder' ? await dr2Role(env, sub, parent) : null;
      if (!parent || !dr2CanEdit(role)) return J({ error: 'Folder not found' }, 404);
      parentId = parent.id; ownerId = parent.sub;
    }
    const now = Date.now(), id = rnd(12);
    await env.DB.prepare('INSERT INTO drive_items (id,sub,parent,name,kind,mime,size,link_token,trashed,created,updated,upload_id,upload_part_size,upload_fingerprint) VALUES (?,?,?,?,?,?,0,NULL,NULL,?,?,NULL,NULL,NULL)').bind(id, ownerId, parentId, name, 'folder', 'application/x-directory', now, now).run();
    const [item] = await dr2Dtos(env, [await dr2Item(env, id)], sub, () => (ownerId === sub ? 'owner' : 'edit'));
    return J({ item });
  }
  // GET /api/drive/folders — flat folder list for the move menu
  if (M === 'GET' && sec === 'folders' && parts.length === 3) {
    const rows = (await env.DB.prepare("SELECT id, name, parent FROM drive_items WHERE sub=? AND kind='folder' ORDER BY name").bind(sub).all()).results;
    return J({ folders: rows.map(r => ({ id: r.id, name: r.name, parentId: r.parent })) });
  }
  // GET /api/drive/upload — unfinished uploads (they already count against storage)
  if (M === 'GET' && sec === 'upload' && parts.length === 3) {
    const rows = (await env.DB.prepare('SELECT * FROM drive_items WHERE sub=? AND upload_id IS NOT NULL ORDER BY created DESC LIMIT 100').bind(sub).all()).results;
    const uploads = [];
    for (const r of rows) { const p = r.parent ? await dr2Item(env, r.parent) : null; uploads.push({ id: r.id, name: r.name, size: r.size, folder: p ? p.name : null, createdAt: new Date(r.created).toISOString() }); }
    return J({ uploads });
  }
  // POST /api/drive/upload — start an upload. File bytes follow as raw PUT bodies to /api/drive/upload/<id>?part=N
  // (same protocol as Mailflare; R2 multipart ported to D1 chunk rows).
  if (M === 'POST' && sec === 'upload' && parts.length === 3) {
    const b = await req.json().catch(() => ({}));
    const size = typeof b.size === 'number' && Number.isInteger(b.size) && b.size >= 0 ? b.size : null;
    const name = dr2Norm(b.name) || 'Untitled';
    if (size === null) return J({ error: 'Invalid file size' }, 400);
    if (size > DR2_MAXFILE || Math.ceil(size / DR2_PART) > DR2_MAXPARTS) return J({ error: 'File is too large' }, 413);
    let ownerId = sub, parentId = null;
    if (typeof b.parentId === 'string' && b.parentId) {
      const parent = await dr2Item(env, b.parentId);
      const role = parent && parent.kind === 'folder' ? await dr2Role(env, sub, parent) : null;
      if (!parent || !dr2CanEdit(role)) return J({ error: 'Folder not found' }, 404);
      parentId = parent.id; ownerId = parent.sub;
    }
    const fingerprint = typeof b.fingerprint === 'string' ? b.fingerprint.slice(0, 100) : '';
    // Uploads nobody came back to are discarded so they do not pile up.
    const stale = (await env.DB.prepare('SELECT id FROM drive_items WHERE sub=? AND upload_id IS NOT NULL AND updated<? LIMIT 20').bind(ownerId, Date.now() - DR2_RESUME_MS).all()).results;
    for (const old of stale) { await env.DB.prepare('DELETE FROM drivechunks WHERE fid=?').bind(old.id).run(); await env.DB.prepare('DELETE FROM drive_items WHERE id=?').bind(old.id).run(); }
    // The same file picked again continues the upload that was interrupted.
    if (fingerprint && size > 0) {
      const pending = await env.DB.prepare('SELECT * FROM drive_items WHERE sub=? AND ' + (parentId ? 'parent=?' : 'parent IS NULL') + ' AND name=? AND size=? AND upload_fingerprint=? AND upload_id IS NOT NULL LIMIT 1').bind(...[ownerId].concat(parentId ? [parentId] : []).concat([name, size, fingerprint])).first();
      if (pending && pending.upload_part_size) {
        const done = (await env.DB.prepare('SELECT n FROM drivechunks WHERE fid=?').bind(pending.id).all()).results.map(r => r.n + 1);
        await env.DB.prepare('UPDATE drive_items SET updated=? WHERE id=?').bind(Date.now(), pending.id).run();
        return J({ id: pending.id, partSize: pending.upload_part_size, parts: Math.ceil(size / pending.upload_part_size), uploaded: done, resumed: true });
      }
    }
    const used = Number((await env.DB.prepare('SELECT COALESCE(SUM(size),0) s FROM drive_items WHERE sub=?').bind(ownerId).first()).s) || 0;
    if (used + size > DR2_QUOTA) return J({ error: 'Not enough Drive storage left for this file' }, 413);
    const id = rnd(12), now = Date.now();
    const contentType = typeof b.contentType === 'string' && b.contentType ? b.contentType.slice(0, 255) : 'application/octet-stream';
    if (size === 0) {
      await env.DB.prepare('INSERT INTO drive_items (id,sub,parent,name,kind,mime,size,link_token,trashed,created,updated,upload_id,upload_part_size,upload_fingerprint) VALUES (?,?,?,?,?,?,?,NULL,NULL,?,?,NULL,NULL,NULL)').bind(id, ownerId, parentId, name, 'file', contentType, size, now, now).run();
      const [item] = await dr2Dtos(env, [await dr2Item(env, id)], sub, () => (ownerId === sub ? 'owner' : 'edit'));
      return J({ item, complete: true });
    }
    const parts = Math.ceil(size / DR2_PART), uid = rnd(16);
    await env.DB.prepare('INSERT INTO drive_items (id,sub,parent,name,kind,mime,size,link_token,trashed,created,updated,upload_id,upload_part_size,upload_fingerprint) VALUES (?,?,?,?,?,?,?,NULL,NULL,?,?,?,?,?)').bind(id, ownerId, parentId, name, 'file', contentType, size, now, now, uid, DR2_PART, fingerprint || null).run();
    return J({ id, partSize: DR2_PART, parts, uploaded: [] });
  }
  // PUT/POST/DELETE /api/drive/upload/<id> — upload one part (raw body), complete, abort
  if (sec === 'upload' && parts.length === 4) {
    const item = await dr2Item(env, parts[3]);
    const role = item ? await dr2Role(env, sub, item, true) : null;
    if (!item || !item.upload_id || !dr2CanEdit(role)) return J({ error: 'Upload not found' }, 404);
    if (M === 'PUT') {
      const partNumber = Number(url.searchParams.get('part'));
      const partSize = item.upload_part_size || 0, total = partSize ? Math.ceil(item.size / partSize) : 0;
      if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > Math.min(total, DR2_MAXPARTS)) return J({ error: 'Invalid part number' }, 400);
      const buf = await req.arrayBuffer();
      const expected = partNumber < total ? partSize : item.size - (total - 1) * partSize;
      if (buf.byteLength !== expected) return J({ error: 'Invalid part size' }, 400);
      const etag = await dr2ShaB(buf);
      await env.DB.prepare('INSERT OR REPLACE INTO drivechunks (fid, n, data) VALUES (?,?,?)').bind(item.id, partNumber - 1, dr2B64e(buf)).run();  // wire protocol is 1-based (Mailflare); storage rows stay 0-based like legacy chunks
      await env.DB.prepare('UPDATE drive_items SET updated=? WHERE id=?').bind(Date.now(), item.id).run();
      return J({ partNumber, etag });
    }
    if (M === 'POST') {
      const total = item.upload_part_size ? Math.ceil(item.size / item.upload_part_size) : 0;
      const have = Number((await env.DB.prepare('SELECT COUNT(*) c FROM drivechunks WHERE fid=?').bind(item.id).first()).c) || 0;
      if (!total || have !== total) return J({ error: 'Some parts are missing' }, 409);
      await env.DB.prepare('UPDATE drive_items SET upload_id=NULL, upload_part_size=NULL, upload_fingerprint=NULL, updated=? WHERE id=?').bind(Date.now(), item.id).run();
      const [dto] = await dr2Dtos(env, [await dr2Item(env, item.id)], sub, () => role);
      return J({ item: dto });
    }
    if (M === 'DELETE') {
      await env.DB.prepare('DELETE FROM drivechunks WHERE fid=?').bind(item.id).run();
      await env.DB.prepare('DELETE FROM drive_items WHERE id=?').bind(item.id).run();
      return J({ ok: true });
    }
  }
  // POST /api/drive/items/bulk — trash, restore, delete forever, move (checked before items/<id>)
  if (M === 'POST' && sec === 'items' && parts[3] === 'bulk') {
    const b = await req.json().catch(() => ({}));
    const ids = Array.isArray(b.ids) ? [...new Set(b.ids.filter(x => typeof x === 'string'))] : [];
    if (!ids.length || ids.length > 200) return J({ error: 'Select between 1 and 200 items' }, 400);
    const owned = [];
    for (let i = 0; i < ids.length; i += 50) {
      const slice = ids.slice(i, i + 50), ph = slice.map(() => '?').join(',');
      owned.push(...(await env.DB.prepare('SELECT * FROM drive_items WHERE id IN (' + ph + ')').bind(...slice).all()).results);
    }
    if (owned.length !== ids.length) return J({ error: 'Not found' }, 404);
    for (const row of owned) {
      const allowed = row.sub === sub || (b.action === 'trash' && dr2CanEdit(await dr2Role(env, sub, row)));
      if (!allowed) return J({ error: 'Only the owner can change these items' }, 403);
    }
    const now = Date.now();
    const upd = async (rows, set, mk) => { for (const r of rows) await env.DB.prepare('UPDATE drive_items SET ' + set + ', updated=? WHERE id=?').bind(...mk(r), now, r.id).run(); return rows.length; };
    if (b.action === 'trash') return J({ count: await upd(owned.filter(r => !r.trashed), 'trashed=?', () => [now]) });
    if (b.action === 'restore') return J({ count: await upd(owned.filter(r => r.trashed), 'trashed=NULL', () => []) });
    if (b.action === 'delete') { const trashed = owned.filter(r => r.trashed); if (trashed.length) await dr2Delete(env, trashed); return J({ count: trashed.length }); }
    if (b.action === 'move') {
      let parentId = null;
      if (typeof b.parentId === 'string' && b.parentId) {
        const dest = await dr2Item(env, b.parentId);
        if (!dest || dest.sub !== sub || dest.kind !== 'folder' || dest.trashed || dest.upload_id) return J({ error: 'Folder not found' }, 404);
        const chain = new Set((await dr2Chain(env, dest)).map(r => r.id));
        if (owned.some(r => chain.has(r.id))) return J({ error: 'Cannot move a folder into itself' }, 400);
        parentId = dest.id;
      }
      return J({ count: await upd(owned.filter(r => r.parent !== parentId || r.trashed), 'parent=?, trashed=NULL', () => [parentId]) });
    }
    return J({ error: 'Unknown action' }, 400);
  }
  // PATCH /api/drive/items/<id> — rename, trash, restore. DELETE — permanent, trashed items only.
  if (sec === 'items' && parts.length === 4 && (M === 'PATCH' || M === 'DELETE')) {
    const item = await dr2Item(env, parts[3]);
    if (M === 'PATCH') {
      if (!item) return J({ error: 'Not found' }, 404);
      const b = await req.json().catch(() => ({}));
      const restoring = b.trashed === false && !!item.trashed;
      const role = await dr2Role(env, sub, item, restoring);
      if (!dr2CanEdit(role)) return J({ error: 'Not found' }, 404);
      if (b.trashed === false && role !== 'owner') return J({ error: 'Only the owner can do that' }, 403);
      const set = [], v = [];
      if (b.name !== undefined) { const name = dr2Norm(b.name); if (!name) return J({ error: 'Enter a name' }, 400); set.push('name=?'); v.push(name); }
      if (typeof b.trashed === 'boolean') { set.push('trashed=?'); v.push(b.trashed ? Date.now() : null); }
      set.push('updated=?'); v.push(Date.now());
      await env.DB.prepare('UPDATE drive_items SET ' + set.join(',') + ' WHERE id=?').bind(...v, item.id).run();
      const [dto] = await dr2Dtos(env, [await dr2Item(env, item.id)], sub, () => role);
      return J({ item: dto });
    }
    if (!item || item.sub !== sub) return J({ error: 'Not found' }, 404);
    if (!item.trashed) return J({ error: 'Move the item to trash first' }, 409);
    await dr2Delete(env, [item]);
    return J({ ok: true });
  }
  // GET /api/drive/items/<id>/content?download=1 — stream with Range support
  if (M === 'GET' && sec === 'items' && parts.length === 5 && parts[4] === 'content') {
    const item = await dr2Item(env, parts[3]);
    if (!item || !(await dr2Role(env, sub, item))) return new Response('Not found', { status: 404 });
    return dr2Stream(env, req, item, url.searchParams.get('download') === '1');
  }
  // POST /api/drive/items/<id>/link — "anyone with the link can view" toggle; off invalidates the old token
  if (M === 'POST' && sec === 'items' && parts.length === 5 && parts[4] === 'link') {
    const item = await dr2Item(env, parts[3]);
    if (!item || item.sub !== sub || item.trashed) return J({ error: 'Not found' }, 404);
    const b = await req.json().catch(() => ({}));
    const linkToken = b.enabled ? (item.link_token || rnd(24).replace(/[^A-Za-z0-9]/g, '').slice(0, 32)) : null;
    await env.DB.prepare('UPDATE drive_items SET link_token=? WHERE id=?').bind(linkToken, item.id).run();
    return J({ linkToken });
  }
  // GET/POST/DELETE /api/drive/items/<id>/shares — share with another account by email, roles view/edit
  if (sec === 'items' && parts.length === 5 && parts[4] === 'shares') {
    const item = await dr2Item(env, parts[3]);
    if (!item || item.sub !== sub || item.trashed) return J({ error: 'Not found' }, 404);
    if (M === 'GET') return J({ shares: await dr2ListShares(env, item.id), linkToken: item.link_token || null });
    if (M === 'POST') {
      const b = await req.json().catch(() => ({}));
      const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
      const role = b.role === 'edit' ? 'edit' : 'view';
      if (!email) return J({ error: 'Enter an email address' }, 400);
      const target = await dr2AccountByEmail(env, email);
      if (!target) return J({ error: 'No account uses that email address' }, 404);
      if (target.sub === sub) return J({ error: 'You already own this item' }, 400);
      await env.DB.prepare('INSERT INTO drive_shares (id, item_id, user_sub, role, created) VALUES (?,?,?,?,?) ON CONFLICT(item_id, user_sub) DO UPDATE SET role=excluded.role').bind(rnd(9), item.id, target.sub, role, Date.now()).run();
      return J({ shares: await dr2ListShares(env, item.id) });
    }
    if (M === 'DELETE') {
      const shareId = url.searchParams.get('shareId');
      if (!shareId) return J({ error: 'Missing share' }, 400);
      await env.DB.prepare('DELETE FROM drive_shares WHERE id=? AND item_id=?').bind(shareId, item.id).run();
      return J({ shares: await dr2ListShares(env, item.id) });
    }
  }
  // Anything else keeps the pre-parity legacy behavior until the Drive UI switch (slice 4b).
  if (req.method === 'GET' && /^\/api\/drive\/file\/[^/]+\/(content|chunk\/\d+)$/.test(url.pathname) && url.searchParams.get('public') === '1') return driveApi(req, env, url, me);
  return J({ error: 'Not found' }, 404);
}
// GET /api/drive/public/<token>?item=<id>&content=1&download=1 — unauthenticated link access, ported from
// Mailflare's public/[token] route. A token on a folder opens its whole subtree.
async function drivePublic2(req, env, url) {
  await dr2Init(env);
  const token = decodeURIComponent(url.pathname.slice('/api/drive/public/'.length).replace(/\/+$/, ''));
  const pub = r => ({ id: r.id, kind: r.kind, name: r.name, size: r.size, contentType: r.mime, updatedAt: new Date(r.updated).toISOString() });
  const root = await env.DB.prepare('SELECT * FROM drive_items WHERE link_token=?').bind(token).first();
  if (!root || root.trashed) return J({ error: 'Link not found' }, 404);
  if (root.link_exp && Number(root.link_exp) < Date.now()) return J({ error: 'Link not found' }, 404);
  if ((await dr2Chain(env, root)).some(e => e.trashed)) return J({ error: 'Link not found' }, 404);
  let item = root;
  const target = url.searchParams.get('item');
  if (target && target !== root.id) {
    const t = await dr2Item(env, target);
    if (!t) return J({ error: 'Link not found' }, 404);
    const chain = await dr2Chain(env, t);
    if (chain.some(e => e.trashed) || !chain.some(e => e.id === root.id)) return J({ error: 'Link not found' }, 404);
    item = t;
  }
  if (url.searchParams.get('content') === '1' || url.searchParams.get('download') === '1') return dr2Stream(env, req, item, url.searchParams.get('download') === '1');
  const children = item.kind === 'folder' ? (await env.DB.prepare('SELECT * FROM drive_items WHERE parent=? AND trashed IS NULL AND upload_id IS NULL').bind(item.id).all()).results : [];
  const chain = await dr2Chain(env, item);
  const path = chain.slice(chain.findIndex(e => e.id === root.id)).map(e => ({ id: e.id, name: e.name }));
  return J({ item: pub(item), items: children.map(pub), path });
}

// Mynd Drive: file storage for Mynd Workspace.
// Feature set follows Mailflare's Drive (https://github.com/hieunc229/mailflare, AGPL-3.0):
// folders, upload, star, trash, share links, preview, storage meter.
// Files live in D1 as base64 chunks (free route, no R2). Released under AGPL-3.0, same as the original.
const DRQUOTA = 250 * 1024 * 1024, DRMAXFILE = 25 * 1024 * 1024, DRCHUNK = 600000;
async function drInit(env) {
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS drivefiles (id TEXT PRIMARY KEY, sub TEXT, parent TEXT, name TEXT, folder INTEGER, mime TEXT, size INTEGER, chunks INTEGER, star INTEGER, trashed INTEGER, share TEXT, created INTEGER, updated INTEGER)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS drivechunks (fid TEXT, n INTEGER, data TEXT, PRIMARY KEY (fid, n))'),
  ]);
  try { await env.DB.prepare('ALTER TABLE drivefiles ADD COLUMN share_exp INTEGER').run(); } catch (e) {}
}
async function drDescendants(env, sub, id) {
  const out = []; let q = [id];
  while (q.length && out.length < 5000) { const nx = []; for (const p of q) { const r = (await env.DB.prepare('SELECT id, folder FROM drivefiles WHERE sub=? AND parent=?').bind(sub, p).all()).results; for (const x of r) { out.push(x.id); if (x.folder) nx.push(x.id); } } q = nx; }
  return out;
}
function drivePublicPage2(req, env, url) {
  return dr2Init(env).then(async () => {
    const token = decodeURIComponent(url.pathname.replace(/^\/(api\/)?d\//, '').replace(/\/+$/, ''));
    if (!token) return null;
    const root = await env.DB.prepare('SELECT id, trashed, link_exp FROM drive_items WHERE link_token=?').bind(token).first();
    if (!root) return null;
    const gone = !root.id || root.trashed || (root.link_exp && Number(root.link_exp) < Date.now());
    const css = "\n*{box-sizing:border-box}body{margin:0;background:#f6f8fc;color:#171717;font:14px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}\n#pmain{max-width:960px;margin:0 auto;min-height:100dvh;display:flex;flex-direction:column;padding:max(1rem,env(safe-area-inset-top)) 1rem 2rem}\n@media(min-width:768px){#pmain{padding:2rem 2rem 3rem}}\n#pnav{display:flex;flex-wrap:wrap;align-items:center;gap:4px;font-size:18px;margin-bottom:14px}\n.cr{padding:4px 10px;border-radius:9999px;border:0;background:none;font:inherit;cursor:pointer;color:#171717}\n.cr:hover{background:#e6e9ef}\n.cr.end{cursor:default;font-weight:500}\n.crs{color:#737373}\n.pdl{margin-left:auto;display:inline-flex;align-items:center;gap:8px;background:#2563eb;color:#fff;border-radius:9999px;padding:9px 18px;font-size:13.5px;font-weight:500;text-decoration:none}\n.pdl:hover{background:#1d4ed8}\n.plist{background:#fff;border-radius:18px;padding:6px;border:1px solid #e5e7eb}\n.prowi{display:flex;align-items:center;gap:14px;border-radius:10px;padding:0 10px}\n.prowi:hover{background:#f8f9fb}\n.popen{flex:1;min-width:0;display:flex;align-items:center;gap:12px;padding:11px 0;border:0;background:none;font:inherit;font-size:14px;cursor:pointer;text-align:left}\n.pnm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.psz{color:#737373;font-size:13px;flex:none}\n.pdlb{flex:none;width:36px;height:36px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;color:#525252}\n.pdlb:hover{background:#eceef3}\n.pemp{text-align:center;color:#737373;padding:44px 0;font-size:14px}\n.pwrapv{flex:1;min-height:70vh;background:#202124;border-radius:18px;padding:12px;display:flex}\n.pvm{margin:auto;max-width:100%;max-height:78vh;object-fit:contain}\n.pvf{flex:1;border:0;border-radius:10px;background:#fff;color-scheme:light}\n.npv{margin:auto;display:flex;flex-direction:column;align-items:center;gap:14px;color:#e8eaed;font-size:14px}\n.npv .pdl{margin:0;background:#e8eaed;color:#202124}\n.pnf{margin:auto;text-align:center;color:#525252;padding:60px 20px}\n.pnf h1{font-size:19px;font-weight:500;color:#171717}\n.brandrow{display:flex;align-items:center;gap:8px;font-size:12px;color:#737373;margin-top:auto;padding-top:16px}\n.brandrow .mlogo{width:20px;height:20px;border-radius:6px;background:linear-gradient(135deg,#2563eb,#7c3aed);color:#fff;display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:11px}\n.ic-fo{color:#f59e0b;flex:none}.ic-im{color:#f43f5e;flex:none}.ic-vi{color:#a855f7;flex:none}.ic-au{color:#f97316;flex:none}.ic-pdf{color:#dc2626;flex:none}.ic-sh{color:#16a34a;flex:none}.ic-pr{color:#f97316;flex:none}.ic-ar{color:#a16207;flex:none}.ic-co{color:#14b8a6;flex:none}.ic-tx{color:#3b82f6;flex:none}.ic-f{color:#737373;flex:none}\n";
    const js = String.raw`
var $=function(s){return document.querySelector(s)};
var E=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var T=document.body.getAttribute('data-token');
var sz=function(n){n=+n||0;return n<1024?n+' B':n<1048576?Math.round(n/1024)+' KB':n<1073741824?(n/1048576).toFixed(1)+' MB':(n/1073741824).toFixed(2)+' GB'};
var ICO=function(it){if(it.kind==='folder')return '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" class="ic-fo"><path d="M1.5 3A1.5 1.5 0 0 1 3 1.5h3.2l1.6 2H13A1.5 1.5 0 0 1 14.5 5v7a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 12z"/></svg>';
var t=it.contentType||'',ext=(it.name||'').split('.').pop().toLowerCase(),cls='ic-f',p='';
if(/^image\//.test(t)){cls='ic-im';p='<rect x="1.5" y="2.5" width="13" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="5" cy="6" r="1.2" fill="currentColor"/><path d="M2 12.5l3.5-3.5 2.5 2.5 3-3 3 3.5" fill="none" stroke="currentColor" stroke-width="1.3"/>'}
else if(/^video\//.test(t)){cls='ic-vi';p='<rect x="1.5" y="3" width="9" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M10.5 7l4-2.2v6.4l-4-2.2z" fill="currentColor"/>'}
else if(/^audio\//.test(t)){cls='ic-au';p='<path d="M6 12.5V4.8l6-1.3v7.2" fill="none" stroke="currentColor" stroke-width="1.3"/><ellipse cx="4.3" cy="12.3" rx="1.8" ry="1.5" fill="currentColor"/><ellipse cx="10.3" cy="10.5" rx="1.8" ry="1.5" fill="currentColor"/>'}
else if(t==='application/pdf'||ext==='pdf'){cls='ic-pdf';p='<path d="M4 1.5h5.5L13 5v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-12a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M9.5 1.5V5H13" fill="none" stroke="currentColor" stroke-width="1.3"/>'}
else if(/spreadsheet|ms-excel|csv/.test(t)||['xls','xlsx','ods','csv','numbers'].indexOf(ext)>=0){cls='ic-sh';p='<rect x="2" y="2" width="12" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M2 6h12M2 10h12M6.5 2v12" stroke="currentColor" stroke-width="1.3" fill="none"/>'}
else if(/presentation|ms-powerpoint/.test(t)||['ppt','pptx','odp','key'].indexOf(ext)>=0){cls='ic-pr';p='<rect x="1.5" y="2.5" width="13" height="9" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 11.5v2M5.5 14h5" stroke="currentColor" stroke-width="1.3"/><path d="M5 8.5V6.8M8 8.5V5.5M11 8.5V4.8" stroke="currentColor" stroke-width="1.4" fill="none"/>'}
else if(/zip|compressed|x-tar|gzip|rar|7z/.test(t)||['zip','rar','7z','tar','gz'].indexOf(ext)>=0){cls='ic-ar';p='<path d="M3.5 1.5h6L13 5v8.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V2.5a1 1 0 0 1 .5-1z" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M7 1.5v1.4M7 4.3v1.4M7 7.1v1.4" stroke="currentColor" stroke-width="1.3"/><rect x="6.3" y="9.5" width="1.5" height="2" rx=".7" fill="currentColor"/>'}
else if(['js','ts','tsx','jsx','json','html','css','py','rb','go','rs','java','c','cpp','h','sh','sql','yml','yaml','xml'].indexOf(ext)>=0||t==='application/json'||/javascript|xml/.test(t)){cls='ic-co';p='<path d="M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>'}
else if(/^text\//.test(t)||/word|opendocument.text/.test(t)||['doc','docx','odt','rtf','txt','md','pages'].indexOf(ext)>=0){cls='ic-tx';p='<path d="M4 1.5h5.5L13 5v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-12a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M9.5 1.5V5H13M5.3 8h5.4M5.3 10.5h5.4" fill="none" stroke="currentColor" stroke-width="1.2"/>'}
else p='<path d="M4 1.5h5.5L13 5v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-12a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M9.5 1.5V5H13" fill="none" stroke="currentColor" stroke-width="1.3"/>';
return '<svg viewBox="0 0 16 16" width="16" height="16" class="'+cls+'">'+p+'</svg>'};
var canPreview=function(t){return (/^image\//.test(t)&&t!=='image/svg+xml')||/^video\//.test(t)||/^audio\//.test(t)||t==='application/pdf'||t==='text/plain'||t==='text/csv'||t==='application/json'};
var itemId=null;
function cUrl(id,dl){return '/api/drive/public/'+encodeURIComponent(T)+'?item='+encodeURIComponent(id)+'&'+(dl?'download=1':'content=1')}
function notFound(){$('#pnav').innerHTML='';$('#pbody').innerHTML='<div class=pnf><h1>This link is unavailable</h1><p>The link is invalid, expired, or the item was removed.</p></div>'}
function draw(data){var it=data.item,isFile=it.kind==='file';
 var nav=data.path.map(function(c,i){return (i?'<span class=crs>\u203A</span>':'')+'<button class="cr'+(i===data.path.length-1?' end':'')+'" data-c="'+E(c.id)+'">'+E(c.name)+'</button>'}).join('');
 if(isFile)nav+='<a class=pdl href="'+cUrl(it.id,1)+'"><svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 2v8M4.5 7L8 10.5 11.5 7M2.5 13.5h11"/></svg>Download</a>';
 $('#pnav').innerHTML=nav;
 if(isFile){var b;
  if(!canPreview(it.contentType))b='<div class=npv><p>No preview available</p><a class=pdl href="'+cUrl(it.id,1)+'">Download</a></div>';
  else if(/^image\//.test(it.contentType))b='<img class=pvm src="'+cUrl(it.id)+'" alt="'+E(it.name)+'">';
  else if(/^video\//.test(it.contentType))b='<video class=pvm src="'+cUrl(it.id)+'" controls></video>';
  else if(/^audio\//.test(it.contentType))b='<div class=npv><audio src="'+cUrl(it.id)+'" controls></audio></div>';
  else b='<iframe class=pvf src="'+cUrl(it.id)+'" title="'+E(it.name)+'"></iframe>';
  $('#pbody').innerHTML='<div class=pwrapv>'+b+'</div>';return}
 var rows=(data.items||[]).slice().sort(function(a,b2){if(a.kind!==b2.kind)return a.kind==='folder'?-1:1;return a.name.localeCompare(b2.name,undefined,{numeric:true,sensitivity:'base'})});
 $('#pbody').innerHTML='<div class=plist>'+(rows.length?rows.map(function(r){return '<div class=prowi><button class=popen data-c="'+E(r.id)+'">'+ICO(r)+'<span class=pnm>'+E(r.name)+'</span></button>'+(r.kind==='file'?'<span class=psz>'+sz(r.size)+'</span><a class=pdlb href="'+cUrl(r.id,1)+'" aria-label="Download '+E(r.name)+'"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M8 2v8M4.5 7L8 10.5 11.5 7M2.5 13.5h11"/></svg></a>':'')+'</div>'}).join(''):'<p class=pemp>This folder is empty</p>')+'</div>'}
function load(){var u='/api/drive/public/'+encodeURIComponent(T)+(itemId?'?item='+encodeURIComponent(itemId):'');
 fetch(u).then(function(r){if(!r.ok)throw new Error();return r.json()}).then(draw).catch(notFound)}
document.addEventListener('click',function(e){var b=e.target.closest('[data-c]');if(b){itemId=b.getAttribute('data-c');load()}});
var br=document.createElement('div');br.className='brandrow';br.innerHTML='<span class=mlogo>M</span> Shared with Mynd Drive';
$('#pmain').appendChild(br);
if(document.body.getAttribute('data-gone'))notFound();else load();
`;
    return H('<!doctype html><html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Shared - Mynd Drive</title><style>' + css + '</style></head><body data-token="' + esc(token) + '"' + (gone ? ' data-gone="1"' : '') + '><main id=pmain><nav id=pnav></nav><div id=pbody></div></main><script>' + js + '</scr' + 'ipt></body></html>');
  });
}

async function driveApi(req, env, url, me) {
  await drInit(env); const M = req.method, parts = url.pathname.split('/').filter(Boolean); // api drive ...
  const sub = me.sub, sec = parts[2];
  if (M === 'GET' && !sec) {
    const view = url.searchParams.get('view') || 'files', parent = url.searchParams.get('parent') || 'root', q = (url.searchParams.get('q') || '').trim();
    let rs;
    if (q) rs = (await env.DB.prepare("SELECT * FROM drivefiles WHERE sub=? AND trashed=0 AND name LIKE ? ORDER BY folder DESC, name LIMIT 200").bind(sub, '%' + q.replace(/[%_]/g, '') + '%').all()).results;
    else if (view === 'starred') rs = (await env.DB.prepare('SELECT * FROM drivefiles WHERE sub=? AND star=1 AND trashed=0 ORDER BY name').bind(sub).all()).results;
    else if (view === 'trash') rs = (await env.DB.prepare('SELECT * FROM drivefiles WHERE sub=? AND trashed=1 ORDER BY updated DESC').bind(sub).all()).results;
    else rs = (await env.DB.prepare('SELECT * FROM drivefiles WHERE sub=? AND parent=? AND trashed=0 ORDER BY folder DESC, name COLLATE NOCASE').bind(sub, parent).all()).results;
    const path = []; let c = parent;
    for (let i = 0; i < 12 && c && c !== 'root' && view === 'files' && !q; i++) { const f = await env.DB.prepare('SELECT id, name, parent FROM drivefiles WHERE id=? AND sub=?').bind(c, sub).first(); if (!f) break; path.unshift({id: f.id, name: f.name}); c = f.parent; }
    const used = (await env.DB.prepare('SELECT COALESCE(SUM(size),0) s FROM drivefiles WHERE sub=? AND folder=0').bind(sub).first()).s;
    return J({items: rs, path, used, quota: DRQUOTA, maxfile: DRMAXFILE, chunk: DRCHUNK});
  }
  if (M === 'POST' && sec === 'folder') {
    const b = await req.json().catch(() => ({})), name = String(b.name || '').trim().slice(0, 120); if (!name) return J({error: 'Name required'}, 400);
    const par0 = String(b.parent || 'root');
    if (par0 !== 'root') { const pf = await env.DB.prepare('SELECT id FROM drivefiles WHERE id=? AND sub=? AND folder=1 AND trashed=0').bind(par0, sub).first(); if (!pf) return J({error: 'Destination folder not found'}, 404); }
    const id = rnd(9), now = Date.now();
    await env.DB.prepare('INSERT INTO drivefiles (id,sub,parent,name,folder,mime,size,chunks,star,trashed,share,created,updated) VALUES (?,?,?,?,1,?,0,0,0,0,NULL,?,?)').bind(id, sub, String(b.parent || 'root'), name, 'folder', now, now).run(); return J({id}, 201);
  }
  if (M === 'POST' && sec === 'file') {
    const b = await req.json().catch(() => ({})), name = String(b.name || '').trim().slice(0, 200), size = Number(b.size) || 0, chunks = Math.max(1, Math.ceil(size / DRCHUNK));
    if (!name) return J({error: 'Name required'}, 400);
    if (size > DRMAXFILE) return J({error: 'File is over the 25 MB limit.'}, 413);
    const par0 = String(b.parent || 'root');
    if (par0 !== 'root') { const pf = await env.DB.prepare('SELECT id FROM drivefiles WHERE id=? AND sub=? AND folder=1 AND trashed=0').bind(par0, sub).first(); if (!pf) return J({error: 'Destination folder not found'}, 404); }
    const used = (await env.DB.prepare('SELECT COALESCE(SUM(size),0) s FROM drivefiles WHERE sub=? AND folder=0').bind(sub).first()).s;
    if (used + size > DRQUOTA) return J({error: 'Not enough storage left.'}, 413);
    const id = rnd(9), now = Date.now();
    await env.DB.prepare('INSERT INTO drivefiles (id,sub,parent,name,folder,mime,size,chunks,star,trashed,share,created,updated) VALUES (?,?,?,?,0,?,?,?,0,0,NULL,?,?)').bind(id, sub, String(b.parent || 'root'), name, String(b.mime || 'application/octet-stream').slice(0, 100), size, chunks, now, now).run(); return J({id, chunks}, 201);
  }
  if (sec === 'file' && parts[4] === 'chunk') {
    const f = await env.DB.prepare('SELECT id, chunks FROM drivefiles WHERE id=? AND sub=? AND folder=0').bind(parts[3], sub).first(); if (!f) return J({error: 'not found'}, 404);
    const n = Number(parts[5]); if (!(n >= 0 && n < f.chunks)) return J({error: 'chunk'}, 400);
    if (M === 'PUT') { const t = await req.text(); if (t.length > 900000 || !/^[A-Za-z0-9+/=]*$/.test(t)) return J({error: 'bad chunk'}, 400); await env.DB.prepare('INSERT OR REPLACE INTO drivechunks VALUES (?,?,?)').bind(f.id, n, t).run(); return J({ok: true}); }
    if (M === 'GET') { const r = await env.DB.prepare('SELECT data FROM drivechunks WHERE fid=? AND n=?').bind(f.id, n).first(); return new Response(r ? r.data : '', {headers: {'content-type': 'text/plain', 'cache-control': 'no-store'}}); }
  }
  if (sec === 'item' && parts[3]) {
    const id = parts[3], f = await env.DB.prepare('SELECT * FROM drivefiles WHERE id=? AND sub=?').bind(id, sub).first(); if (!f) return J({error: 'not found'}, 404);
    if (M === 'PATCH') {
      const b = await req.json().catch(() => ({})), set = [], v = [];
      if ('name' in b) { const n = String(b.name).trim().slice(0, 200); if (!n) return J({error: 'Name required'}, 400); set.push('name=?'); v.push(n); }
      if ('star' in b) { set.push('star=?'); v.push(b.star ? 1 : 0); }
      if ('trashed' in b) { set.push('trashed=?'); v.push(b.trashed ? 1 : 0); }
      if ('parent' in b) { const np = String(b.parent || 'root'); if (np === id) return J({error: 'invalid'}, 400); if (np !== 'root') { const pf = await env.DB.prepare('SELECT id FROM drivefiles WHERE id=? AND sub=? AND folder=1 AND trashed=0').bind(np, sub).first(); if (!pf) return J({error: 'Destination folder not found'}, 404); if ((await drDescendants(env, sub, id)).includes(np)) return J({error: 'Cannot move a folder into itself.'}, 400); } set.push('parent=?'); v.push(np); }
      if ('share' in b) { set.push('share=?'); v.push(b.share ? (f.share || rnd(12)) : null); }
      if ('share_exp' in b) { const x = Number(b.share_exp); set.push('share_exp=?'); v.push(x > 0 ? Math.min(x, Date.now() + 366 * 86400000) : null); }
      if (!set.length) return J({error: 'nothing'}, 400);
      set.push('updated=?'); v.push(Date.now());
      await env.DB.prepare('UPDATE drivefiles SET ' + set.join(',') + ' WHERE id=? AND sub=?').bind(...v, id, sub).run();
      return J(await env.DB.prepare('SELECT * FROM drivefiles WHERE id=?').bind(id).first());
    }
    if (M === 'DELETE') {
      const ids = [id].concat(f.folder ? await drDescendants(env, sub, id) : []);
      for (const x of ids) { await env.DB.prepare('DELETE FROM drivechunks WHERE fid=?').bind(x).run(); await env.DB.prepare('DELETE FROM drivefiles WHERE id=? AND sub=?').bind(x, sub).run(); }
      return J({ok: true, removed: ids.length});
    }
  }
  return J({error: 'method'}, 405);
}
async function drivePublic(req, env, url) {
  const m = url.pathname.match(/^\/(?:api\/)?d\/([A-Za-z0-9_-]+)(?:\/(meta|chunk)(?:\/(\d+))?)?\/?$/); if (!m) return null;
  await drInit(env);
  let f = await env.DB.prepare('SELECT id, name, mime, size, chunks, share_exp FROM drivefiles WHERE share=? AND folder=0 AND trashed=0').bind(m[1]).first();
  if (f && f.share_exp && Number(f.share_exp) < Date.now()) f = null;
  if (url.pathname.startsWith('/api/')) {
    if (!f) return J({error: 'not found'}, 404);
    if (m[2] === 'meta') return J({name: f.name, mime: f.mime, size: f.size, chunks: f.chunks});
    if (m[2] === 'chunk') { const r = await env.DB.prepare('SELECT data FROM drivechunks WHERE fid=? AND n=?').bind(f.id, Number(m[3])).first(); return new Response(r ? r.data : '', {headers: {'content-type': 'text/plain', 'cache-control': 'no-store'}}); }
    return null;
  }
  if (!f) return H(BKHEAD('Not found', 'Mynd Drive') + '<div class=wrap><div class="card ok"><h1>Link not found</h1><p class=m>This file is no longer shared.</p></div></div>', 404);
  const cfg = JSON.stringify({t: m[1], name: f.name, mime: f.mime, chunks: f.chunks, size: f.size}).replace(/</g, '\\u003c');
  const js = 'const C=' + cfg + ';document.querySelector("#dl").onclick=async()=>{const b=document.querySelector("#dl");b.disabled=true;try{const parts=[];let total=0;for(let i=0;i<C.chunks;i++){b.textContent="Downloading "+Math.round(i/C.chunks*100)+"%";let t="";for(let k=0;k<6&&!t.length;k++){const r=await fetch("/api/d/"+C.t+"/chunk/"+i);if(r.ok)t=await r.text();if(!t.length)await new Promise(res=>setTimeout(res,1200*(k+1)))}if(!t.length&&C.size>0)throw new Error("sync");const bin=atob(t);const u=new Uint8Array(bin.length);for(let k=0;k<bin.length;k++)u[k]=bin.charCodeAt(k);total+=u.length;parts.push(u)}if(total!==C.size)throw new Error("sync");const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(parts,{type:C.mime}));a.download=C.name;a.click();b.textContent="Download again";b.disabled=false}catch(e){b.textContent="Still syncing - tap to retry";b.disabled=false}};';
  return H(BKHEAD(f.name, 'Mynd Drive') + '<div class=wrap><div class="card ok"><div class=tick>&#128196;</div><h1>' + esc(f.name) + '</h1><p class=m>' + (f.size / 1024 < 1024 ? Math.max(1, Math.round(f.size / 1024)) + ' KB' : (f.size / 1048576).toFixed(1) + ' MB') + ' shared with you through Mynd Drive</p><button class=btn id=dl>Download</button></div></div><script>' + js + '</script>');
}
const DRCSS = String.raw`.dr{display:grid;grid-template-columns:220px 1fr;gap:20px;max-width:1180px;margin:8px auto;padding:0 20px}@media(max-width:800px){.dr{grid-template-columns:1fr}}
.side{display:flex;flex-direction:column;gap:4px}.side button.nv{text-align:left;border:0;background:none;color:var(--t);font:inherit;padding:9px 12px;border-radius:10px;cursor:pointer}.side button.nv.on{background:var(--sel);color:var(--p);font-weight:600}.side button.nv:hover{background:var(--sel)}
.meter{height:6px;border-radius:9px;background:var(--l);overflow:hidden;margin:6px 12px}.meter i{display:block;height:100%;background:var(--p)}
.tb{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:14px}.tb input[type=search]{flex:1;min-width:160px;margin:0}.crumb{display:flex;gap:6px;align-items:center;font-size:20px;font-weight:700;letter-spacing:-.02em;flex-wrap:wrap}.crumb a{cursor:pointer;color:var(--m);font-weight:600}.crumb a:hover{color:var(--p)}
.files{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px}.f{padding:14px;border:1px solid var(--l);border-radius:16px;background:var(--c);cursor:pointer;position:relative;transition:.12s}.f:hover{border-color:var(--p);transform:translateY(-1px)}.f .ic{font-size:34px;line-height:1}.f b{display:block;margin-top:10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.f small{color:var(--m)}.f .st{position:absolute;right:34px;top:12px;color:var(--p)}.f .mn{position:absolute;right:8px;top:8px;width:24px;height:24px;border-radius:8px;display:grid;place-items:center;color:var(--m);font-size:18px}.f .mn:hover{background:var(--sel);color:var(--p)}
.drop{outline:2px dashed var(--p);outline-offset:6px;border-radius:16px}.menu{position:fixed;z-index:20;background:var(--c);border:1px solid var(--l);border-radius:12px;box-shadow:0 14px 44px -10px rgba(0,0,0,.28);padding:6px;min-width:170px}.menu button{display:block;width:100%;text-align:left;border:0;background:none;color:var(--t);font:inherit;padding:8px 12px;border-radius:8px;cursor:pointer}.menu button:hover{background:var(--sel)}
.prog{position:fixed;right:18px;bottom:18px;background:var(--c);border:1px solid var(--l);border-radius:14px;padding:12px 16px;box-shadow:0 14px 44px -10px rgba(0,0,0,.28);min-width:240px;display:none}
.pv{position:fixed;inset:0;background:rgba(0,0,0,.6);display:none;place-items:center;z-index:30}.pv.on{display:grid}.pv>div{background:var(--c);border-radius:18px;padding:16px;max-width:90vw;max-height:90vh;overflow:auto}.pv img{max-width:80vw;max-height:72vh;display:block;border-radius:10px}.pv pre{max-width:80vw;max-height:70vh;overflow:auto;white-space:pre-wrap}
.files.ls{grid-template-columns:1fr;gap:6px}.files.ls .f{display:flex;align-items:center;gap:12px;padding:10px 14px}.files.ls .f .ic{font-size:22px}.files.ls .f b{margin:0;flex:1}.files.ls .f .st{position:static}.files.ls .f .mn{position:static;flex:none}
.tb select{font:inherit;padding:7px 10px;border:1px solid var(--l);border-radius:9px;background:var(--c);color:var(--t)}
.tb .vbtn{border:1px solid var(--l);background:var(--c);border-radius:9px;padding:7px 11px;cursor:pointer;color:var(--m)}`;
function drivePage(me) {
  const css = ":root{--bg:#f6f8fc;--bd:#e5e7eb;--tx:#171717;--tx2:#525252;--tx3:#737373;--bl:#2563eb;--bl2:#1d4ed8;--blbg:#eff6ff}\n*{box-sizing:border-box}\nhtml,body{height:100%}\nbody{margin:0;background:var(--bg);color:var(--tx);font:14px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;overflow:hidden}\nbutton{font:inherit;color:inherit;background:none;border:0;cursor:pointer;padding:0}\n.wrap{display:flex;height:100dvh;padding:10px;gap:10px}\n#side{width:252px;flex:none;display:flex;flex-direction:column;padding:6px 2px 6px 6px;min-height:0}\n.brand{display:flex;align-items:center;gap:10px;padding:8px 10px 14px;text-decoration:none}\n.brand .mlogo{width:30px;height:30px;border-radius:9px;background:linear-gradient(135deg,var(--bl),#7c3aed);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:16px}\n.brand b{font-size:16px;color:var(--tx)}\n.brand small{display:block;color:var(--tx3);font-size:11px;font-weight:400}\n#newbtn{display:flex;align-items:center;gap:10px;background:#fff;border-radius:16px;padding:12px 18px;font-size:14px;font-weight:500;box-shadow:0 1px 3px rgb(0 0 0/.12);margin:0 4px 14px;transition:box-shadow .15s}\n#newbtn:hover{box-shadow:0 2px 8px rgb(0 0 0/.18)}\n#newbtn svg{color:var(--bl)}\n#side nav{display:flex;flex-direction:column;gap:2px}\n.nv{display:flex;align-items:center;gap:12px;padding:8px 14px;border-radius:9999px;font-size:14px;color:var(--tx2);text-align:left}\n.nv:hover{background:#eceef3}\n.nv.on{background:var(--blbg);color:var(--bl2);font-weight:500}\n.nv.drop{background:#dbeafe;box-shadow:inset 0 0 0 2px var(--bl)}\n.nv svg{flex:none}\n#treechev{margin-left:auto;transition:transform .15s;color:var(--tx3)}\n#treechev svg{transform:rotate(90deg)}\n#treechev:not(.open) svg{transform:none}\n#tree{display:flex;flex-direction:column;gap:1px;max-height:38vh;overflow-y:auto}\n.trow{display:flex;align-items:center;gap:8px;padding:6px 14px 6px 14px;border-radius:8px;font-size:13px;color:var(--tx2);text-align:left}\n.trow span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.trow:hover{background:#eceef3}\n.trow.on{background:var(--blbg);color:var(--bl2)}\n.trow.drop{background:#dbeafe;box-shadow:inset 0 0 0 2px var(--bl)}\n.tm{color:var(--tx3);font-size:12px;padding:4px 14px}\n#meter{margin-top:auto;padding:10px 14px}\n.mbar{height:4px;border-radius:99px;background:#e2e5ea;overflow:hidden}\n.mbar i{display:block;height:100%;background:var(--bl);border-radius:99px}\n.mbar i.hot{background:#dc2626}\n.mlbl{font-size:12px;color:var(--tx2);margin-top:6px}\n.uchip{display:flex;align-items:center;gap:8px;padding:10px 14px 4px;font-size:12px;color:var(--tx2);border-top:1px solid var(--bd);margin-top:6px}\n.uchip span.e{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}\n.uchip a{color:var(--bl);text-decoration:none}\n#main{flex:1;min-width:0;background:#fff;border:1px solid var(--bd);border-radius:20px;display:flex;flex-direction:column;overflow:hidden;position:relative}\n.hd{padding:10px 20px 0}\n.hdrow1{display:flex;padding-bottom:8px}\n#q{flex:1;max-width:640px;background:#f1f3f6;border:0;border-radius:9999px;padding:10px 18px;font-size:14px;outline:none}\n#q:focus{background:#fff;box-shadow:0 1px 4px rgb(0 0 0/.15)}\n.hdrow2{display:flex;align-items:center;gap:10px;min-height:44px;border-bottom:1px solid var(--bd);padding-bottom:6px}\n#crumbs{display:flex;align-items:center;gap:2px;font-size:19px;color:var(--tx);overflow:hidden;white-space:nowrap}\n.cr{padding:4px 10px;border-radius:9999px}\n.cr:hover{background:#f1f3f6}\n.cr-end{font-weight:400;cursor:default;background:none}\n.crs{color:var(--tx3)}\n#selchip{display:none;align-items:center;gap:6px;font-size:13px;color:var(--tx2);flex:none}\n#selx{width:28px;height:28px;border-radius:50%;font-size:15px;color:var(--tx2)}\n#selx:hover{background:#f1f3f6}\n#bulkbar{display:none;gap:6px;flex:none}\n.bb{border:1px solid var(--bd);border-radius:9999px;padding:6px 14px;font-size:13px;color:var(--tx2)}\n.bb:hover{background:#f5f5f5}\n.bb.danger{color:#dc2626;border-color:#fecaca}\n#tfbtn{display:flex;align-items:center;gap:6px;border:1px solid var(--bd);border-radius:9999px;padding:7px 12px;font-size:13px;color:var(--tx2);flex:none}\n#tfbtn:hover{background:#f5f5f5}\n#tfbtn.on{background:var(--blbg);border-color:#bfdbfe;color:var(--bl2)}\n#tfbtn b{background:var(--bl);color:#fff;border-radius:9999px;padding:0 6px;font-size:11px}\n#pending{padding:10px 20px;border-bottom:1px solid var(--bd);display:none}\n#pending h2{font-size:13px;font-weight:500;color:var(--tx3);margin:0 0 6px}\n.prow{display:flex;align-items:center;gap:12px;padding:6px 0}\n.pn{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}\n.pm{font-size:12px;color:var(--tx3);flex:none}\n#trashnote{display:none;font-size:12px;color:var(--tx2);background:#fafafa;border-bottom:1px solid var(--bd);padding:8px 20px;margin:0}\n#colhead{display:grid;align-items:center;gap:0 16px;padding:8px 20px;border-bottom:1px solid var(--bd);font-size:13px;color:var(--tx2)}\n.hn{position:relative;min-width:0}\n.hbtn{display:inline-flex;align-items:center;gap:4px;border-radius:6px;padding:2px 6px;margin-left:-6px}\n.hbtn:hover{background:#f1f3f6}\n.hbtn.on{color:var(--tx)}\n.sa{font-size:9px;color:var(--bl)}\n.rzh{position:absolute;left:-9px;top:-4px;bottom:-4px;width:9px;cursor:col-resize;touch-action:none}\n.rzh:hover{background:#dbeafe}\n#rows{flex:1;overflow-y:auto;padding:4px 8px 20px}\n.row{display:grid;align-items:center;gap:0 16px;padding:0 12px;border-radius:10px;font-size:14px;min-height:44px}\n.row:hover{background:#f8f9fb}\n.row.on{background:var(--blbg)}\n.row.drop{background:#dbeafe;box-shadow:inset 0 0 0 2px var(--bl)}\n.row.moving{opacity:.5}\n.ckw{display:flex;justify-content:center}\ninput[type=checkbox]{accent-color:var(--bl);width:15px;height:15px;cursor:pointer}\n.rn{display:flex;align-items:center;gap:12px;min-width:0;text-align:left;padding:10px 0}\n.rn.dead{cursor:default;color:var(--tx3)}\n.rnm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--tx)}\n.rn.dead .rnm{color:var(--tx3)}\n.shic{color:var(--tx3);flex:none}\n.rc{color:var(--tx2);font-size:13px;overflow:hidden;white-space:nowrap}\n.avt{display:inline-flex;width:24px;height:24px;border-radius:50%;background:#dbeafe;color:var(--bl2);align-items:center;justify-content:center;font-size:10px;font-weight:600}\n.rmb{width:34px;height:34px;border-radius:50%;color:var(--tx2);display:inline-flex;align-items:center;justify-content:center}\n.rmb:hover{background:#eceef3}\n.emp{text-align:center;color:var(--tx3);font-size:14px;padding:60px 0}\n.skl{display:inline-block;background:#eceef3;border-radius:4px;animation:pl 1.2s infinite}\n@keyframes pl{50%{opacity:.5}}\n.ic-fo{color:#f59e0b;flex:none}.ic-im{color:#f43f5e;flex:none}.ic-vi{color:#a855f7;flex:none}.ic-au{color:#f97316;flex:none}.ic-pdf{color:#dc2626;flex:none}.ic-sh{color:#16a34a;flex:none}.ic-pr{color:#f97316;flex:none}.ic-ar{color:#a16207;flex:none}.ic-co{color:#14b8a6;flex:none}.ic-tx{color:#3b82f6;flex:none}.ic-f{color:#737373;flex:none}\n.menu{position:fixed;z-index:300;min-width:210px;background:#fff;border:1px solid var(--bd);border-radius:12px;box-shadow:0 8px 28px rgb(0 0 0/.16);padding:6px}\n.menu button{display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:8px 12px;border-radius:8px;font-size:13.5px;color:var(--tx)}\n.menu button:hover{background:#f1f3f6}\n.menu button.danger{color:#dc2626}\n.menu button:disabled{opacity:.45;cursor:default}\n.menu.move{max-height:300px;overflow-y:auto;min-width:240px}\n.menu .mt{font-size:12px;color:var(--tx3);padding:6px 12px}\n.mvrow{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block}\n.menu .nf{display:flex;gap:6px;padding:8px 6px 4px;border-top:1px solid var(--bd);margin-top:4px}\n.tck{display:inline-flex;width:16px;justify-content:center}\n.dwrap{position:fixed;inset:0;z-index:400;background:rgb(0 0 0/.4);display:flex;align-items:center;justify-content:center;padding:20px}\n.dbox{background:#fff;border-radius:18px;box-shadow:0 12px 44px rgb(0 0 0/.25);padding:22px;width:100%;max-width:440px;max-height:calc(100vh - 4rem);overflow-y:auto}\n.dwrap.dark{background:rgb(0 0 0/.65);backdrop-filter:blur(4px)}\n.dwrap.dark .dbox{background:transparent;box-shadow:none;padding:0;max-width:min(1100px,calc(100vw - 32px));height:min(85vh,900px);display:flex;flex-direction:column;width:100%}\n.dtt{font-size:16px;font-weight:500;margin:0 0 16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.dsh{font-size:13px;font-weight:500;margin:20px 0 8px}\n.drow{display:flex;justify-content:flex-end;gap:8px;margin-top:18px}\n.dm{font-size:13px;color:var(--tx3);margin:4px 0}\n.btn{background:var(--bl);color:#fff;border-radius:9999px;padding:8px 18px;font-size:13.5px;font-weight:500}\n.btn:hover{background:var(--bl2)}\n.btn:disabled{opacity:.5;cursor:default}\n.btn.g{background:none;color:var(--tx2)}\n.btn.g:hover{background:#f1f3f6}\n.btn.danger{background:#dc2626}\n.btn.sm{padding:6px 12px;font-size:12.5px}\n.inp{border:1px solid var(--bd);border-radius:10px;padding:9px 12px;font-size:14px;outline:none;width:100%;background:#fff;color:var(--tx)}\n.inp:focus{border-color:var(--bl);box-shadow:0 0 0 2px #dbeafe}\n.shrow{display:flex;gap:8px}\n.shrow .inp[type=email]{flex:1}\n.shrow select.inp{width:auto;flex:none}\n.shp{display:flex;align-items:center;gap:10px;padding:6px 8px;border-radius:8px}\n.shp:hover{background:#f8f9fb}\n.shpi{flex:1;min-width:0}\n.shpi b{display:block;font-size:13.5px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.shpi small{display:block;font-size:12px;color:var(--tx3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.shr{font-size:12px;color:var(--tx3);flex:none}\n.linkrow{display:flex;align-items:center;gap:10px;border:1px solid var(--bd);border-radius:12px;padding:10px 12px;font-size:13px;color:var(--tx2);flex-wrap:wrap}\n.lic{color:var(--tx3);flex:none}\n.ltxt{flex:1;min-width:140px}\n.lurl{display:flex;gap:8px;width:100%;margin-top:4px}\n.pvhead{display:flex;align-items:center;justify-content:space-between;gap:12px;height:56px;flex:none;padding:0 8px 0 20px;color:#fff}\n.pvn{font-size:15px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.pvacts{display:flex;gap:4px;flex:none}\n.pvb{width:38px;height:38px;border-radius:50%;color:#fff;display:inline-flex;align-items:center;justify-content:center}\n.pvb:hover{background:rgb(255 255 255/.15)}\n.pvbody{flex:1;min-height:0;padding:0 12px 12px;display:flex}\n.pvm{margin:auto;max-width:100%;max-height:100%;object-fit:contain}\n.pvf{flex:1;border:0;border-radius:10px;background:#fff;color-scheme:light}\n.npv{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;color:#e8eaed;font-size:14px}\n.npv .btn{background:#e8eaed;color:#202124}\n#dz{position:fixed;inset:0;z-index:500;display:none;align-items:center;justify-content:center;pointer-events:none}\n#dz.on{display:flex}\n.dzin{position:absolute;inset:18px;border:2px dashed var(--bl);border-radius:22px;background:rgb(239 246 255/.85);display:flex;align-items:center;justify-content:center;gap:12px;color:var(--bl2);font-size:16px;font-weight:500}\n#upanel{position:fixed;right:18px;bottom:18px;z-index:350;width:340px;max-height:45vh;overflow-y:auto;background:#fff;border:1px solid var(--bd);border-radius:16px;box-shadow:0 10px 34px rgb(0 0 0/.2);display:none}\n.uph{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid var(--bd);font-size:13.5px}\n.pvb2{width:26px;height:26px;border-radius:50%;font-size:15px;color:var(--tx2)}\n.pvb2:hover{background:#f1f3f6}\n.upr{padding:10px 14px;border-bottom:1px solid #f1f3f6}\n.upn{display:block;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.ups{display:block;font-size:11.5px;color:var(--tx3);margin:2px 0 6px}\n.upb{height:4px;border-radius:99px;background:#eceef3;overflow:hidden}\n.upb i{display:block;height:100%;background:var(--bl);border-radius:99px;transition:width .2s}\n.upb i.bad{background:#dc2626}\n#toast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%) translateY(20px);background:#202124;color:#fff;font-size:13px;padding:10px 18px;border-radius:10px;opacity:0;pointer-events:none;transition:.2s;z-index:600}\n#toast.on{opacity:1;transform:translateX(-50%)}\n#toast.err{background:#b91c1c}\n@media (max-width:900px){\n #side{width:64px}\n .brand b,.brand small,.nv span.lbl,#tree,#meter .mlbl,.uchip span.e,.uchip a{display:none}\n #newbtn{padding:12px;justify-content:center}\n #newbtn .nbl{display:none}\n .nv{justify-content:center;padding:10px}\n #treechev{display:none}\n .md{display:none!important}\n #colhead,.row{grid-template-columns:2rem minmax(0,1fr) 2.5rem!important}\n #crumbs{font-size:16px}\n}\n";
  const js = String.raw`var $=function(s){return document.querySelector(s)},$$=function(s){return Array.prototype.slice.call(document.querySelectorAll(s))};
var E=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var ATTRS={attrs:1};
var esc=encodeURIComponent;
var api=function(m,p,b){return fetch('/api/drive'+p,{method:m,headers:b?{'content-type':'application/json'}:undefined,body:b?JSON.stringify(b):undefined}).then(function(r){return r.json().catch(function(){return {}}).then(function(d){if(!r.ok){var e=new Error(d.error||('Request failed ('+r.status+')'));e.status=r.status;throw e}return d})})};
var sz=function(n){n=+n||0;return n<1024?n+' B':n<1048576?(n<10240?Math.round(n/102.4)/10:Math.round(n/1024))+' KB':n<1073741824?(n/1048576).toFixed(1)+' MB':(n/1073741824).toFixed(2)+' GB'};
var ICO=function(it){
 if(it.kind==='folder')return '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" class="ic-fo"><path d="M1.5 3A1.5 1.5 0 0 1 3 1.5h3.2l1.6 2H13A1.5 1.5 0 0 1 14.5 5v7a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 12z"/></svg>';
 var t=it.contentType||'',ext=(it.name||'').split('.').pop().toLowerCase(),cls='ic-f',p='';
 if(/^image\//.test(t)){cls='ic-im';p='<rect x="1.5" y="2.5" width="13" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="5" cy="6" r="1.2" fill="currentColor"/><path d="M2 12.5l3.5-3.5 2.5 2.5 3-3 3 3.5" fill="none" stroke="currentColor" stroke-width="1.3"/>'}
 else if(/^video\//.test(t)){cls='ic-vi';p='<rect x="1.5" y="3" width="9" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M10.5 7l4-2.2v6.4l-4-2.2z" fill="currentColor"/>'}
 else if(/^audio\//.test(t)){cls='ic-au';p='<path d="M6 12.5V4.8l6-1.3v7.2" fill="none" stroke="currentColor" stroke-width="1.3"/><ellipse cx="4.3" cy="12.3" rx="1.8" ry="1.5" fill="currentColor"/><ellipse cx="10.3" cy="10.5" rx="1.8" ry="1.5" fill="currentColor"/>'}
 else if(t==='application/pdf'||ext==='pdf'){cls='ic-pdf';p='<path d="M4 1.5h5.5L13 5v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-12a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M9.5 1.5V5H13" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M5.3 9.5c1.5-.4 2.6-1 3.6-2.4.5 1.7 1.2 2.6 2.4 3.1-1.6.3-2.8-.2-3.7-1.2-.9.8-1.7 1.1-2.3.5z" fill="currentColor"/>'}
 else if(/spreadsheet|ms-excel|csv/.test(t)||['xls','xlsx','ods','csv','numbers'].indexOf(ext)>=0){cls='ic-sh';p='<rect x="2" y="2" width="12" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M2 6h12M2 10h12M6.5 2v12" stroke="currentColor" stroke-width="1.3" fill="none"/>'}
 else if(/presentation|ms-powerpoint/.test(t)||['ppt','pptx','odp','key'].indexOf(ext)>=0){cls='ic-pr';p='<rect x="1.5" y="2.5" width="13" height="9" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 11.5v2M5.5 14h5" stroke="currentColor" stroke-width="1.3"/><path d="M5 8.5V6.8M8 8.5V5.5M11 8.5V4.8" stroke="currentColor" stroke-width="1.4" fill="none"/>'}
 else if(/zip|compressed|x-tar|gzip|rar|7z/.test(t)||['zip','rar','7z','tar','gz'].indexOf(ext)>=0){cls='ic-ar';p='<path d="M3.5 1.5h6L13 5v8.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V2.5a1 1 0 0 1 .5-1z" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M7 1.5v1.4M7 4.3v1.4M7 7.1v1.4" stroke="currentColor" stroke-width="1.3"/><rect x="6.3" y="9.5" width="1.5" height="2" rx=".7" fill="currentColor"/>'}
 else if(['js','ts','tsx','jsx','json','html','css','py','rb','go','rs','java','c','cpp','h','sh','sql','yml','yaml','xml'].indexOf(ext)>=0||t==='application/json'||/javascript|xml/.test(t)){cls='ic-co';p='<path d="M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>'}
 else if(/^text\//.test(t)||/word|opendocument.text/.test(t)||['doc','docx','odt','rtf','txt','md','pages'].indexOf(ext)>=0){cls='ic-tx';p='<path d="M4 1.5h5.5L13 5v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-12a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M9.5 1.5V5H13M5.3 8h5.4M5.3 10.5h5.4" fill="none" stroke="currentColor" stroke-width="1.2"/>'}
 else p='<path d="M4 1.5h5.5L13 5v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-12a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M9.5 1.5V5H13" fill="none" stroke="currentColor" stroke-width="1.3"/>';
 return '<svg viewBox="0 0 16 16" width="16" height="16" class="'+cls+'">'+p+'</svg>'};
var canPreview=function(t){return (/^image\//.test(t)&&t!=='image/svg+xml')||/^video\//.test(t)||/^audio\//.test(t)||t==='application/pdf'||t==='text/plain'||t==='text/csv'||t==='application/json'};
var canEdit=function(role){return role==='owner'||role==='edit'};
var fmtD=function(x){return new Date(x).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})};
var toast=function(msg,bad){var t=$('#toast');if(!t){t=document.createElement('div');t.id='toast';document.body.appendChild(t)}t.textContent=msg;t.className=bad?'on err':'on';clearTimeout(t._x);t._x=setTimeout(function(){t.className=''},2600)};
var S={view:'my',folder:null,q:'',types:[],sortK:'name',asc:true,items:[],path:[],storage:null,sel:{},cols:{owner:100,updatedAt:144,size:96},folders:null,treeOpen:false,loading:true,failed:false,naming:null,share:null,shareData:null,preview:null,uploads:[],pending:[],dropKey:null,dragging:false};
try{var sc=JSON.parse(localStorage.getItem('mynd-drive-columns')||'null');if(sc){S.cols={owner:Math.min(480,Math.max(72,sc.owner||100)),updatedAt:Math.min(480,Math.max(72,sc.updatedAt||144)),size:Math.min(480,Math.max(72,sc.size||96))}}}catch(e){}
try{S.treeOpen=localStorage.getItem('mynd-drive-folders-open')==='1'}catch(e){}
var PRM=new URLSearchParams(location.search);
S.view=PRM.get('view')||'my';S.folder=PRM.get('folder');S.q=PRM.get('q')||'';S.types=(PRM.get('types')||'').split(',').filter(function(t){return ['photos','videos','documents','others'].indexOf(t)>=0});
var ME={name:document.body.getAttribute('data-name')||'',email:document.body.getAttribute('data-email')||''};
var DRAG=null;
var gridTpl=function(){return 'grid-template-columns:2rem minmax(0,1fr) '+S.cols.owner+'px '+S.cols.updatedAt+'px '+S.cols.size+'px 2.5rem'};
function push(){var p=new URLSearchParams();if(S.view!=='my')p.set('view',S.view);if(S.folder)p.set('folder',S.folder);if(S.q)p.set('q',S.q);if(S.types.length)p.set('types',S.types.join(','));var u='/drive'+(p.toString()?'?'+p.toString():'');history.pushState(null,'',u);load()}
window.addEventListener('popstate',function(){var m=new URLSearchParams(location.search);S.view=m.get('view')||'my';S.folder=m.get('folder');S.q=m.get('q')||'';S.types=(m.get('types')||'').split(',').filter(function(t){return ['photos','videos','documents','others'].indexOf(t)>=0});S.sel={};load()});
var reqKey=0;
function load(){var key=++reqKey;S.loading=true;S.failed=false;render();
 var p='?view='+S.view+(S.folder?'&parent='+esc(S.folder):'')+(S.q?'&q='+esc(S.q):'')+(S.types.length?'&types='+S.types.join(','):'');
 api('GET','/items'+p).then(function(d){if(key!==reqKey)return;S.items=d.items||[];S.path=d.path||[];S.storage=d.storage||(d.storageUsed!=null?{used:d.storageUsed,limit:d.storageLimit}:null);S.loading=false;render();
  if(S.view==='my'&&!S.folder&&!S.q){api('GET','/upload').then(function(u){S.pending=u.uploads||[];renderPending()}).catch(function(){})}
 }).catch(function(e){if(key!==reqKey)return;S.loading=false;S.failed=true;render()});
 if(S.treeOpen||S.folders===null)api('GET','/folders').then(function(d){S.folders=d.folders||[];renderSide()}).catch(function(){})}
function sortItems(items){var dir=S.asc?1:-1;var tx=function(a,b){return a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'})};
 return items.slice().sort(function(a,b){if(a.kind!==b.kind)return a.kind==='folder'?-1:1;var c=0;
  if(S.sortK==='updatedAt')c=a.updatedAt.localeCompare(b.updatedAt);
  else if(S.sortK==='size')c=(a.size||0)-(b.size||0);
  else if(S.sortK==='owner')c=tx(a.role==='owner'?'':(a.ownerName||''),b.role==='owner'?'':(b.ownerName||''));
  return (c||tx(a.name,b.name))*dir})}
function selCount(){return Object.keys(S.sel).length}
function selItems(){return S.items.filter(function(i){return S.sel[i.id]})}
function viewLabel(){return S.q?'Search results':S.view==='shared'?'Shared with me':S.view==='atts'?'Attachments':S.view==='trash'?'Trash':'My Drive'}
function render(){renderSide();renderHead();renderRows()}
function renderSide(){var sb=$('#side');if(!sb)return;
 $$('#side .nv').forEach(function(b){b.classList.toggle('on',b.dataset.v===S.view&&!S.q)});
 var m=S.storage,mt=$('#meter');
 if(mt){if(m){var pct=m.limit?Math.min(100,Math.round(m.used/m.limit*100)):0;mt.innerHTML='<div class=mbar><i style="width:'+pct+'%'+(pct>90?' class=hot':'')+'"></i></div><div class=mlbl>'+sz(m.used)+' of '+sz(m.limit)+' used</div>'}else mt.innerHTML=''}
 var tr=$('#tree');if(tr){if(!S.treeOpen){tr.innerHTML='';tr.style.display='none'}else{tr.style.display='block';
  var fs=S.folders||[],known={};fs.forEach(function(f){known[f.id]=1});
  var kids={};fs.forEach(function(f){var k=f.parentId&&known[f.parentId]?f.parentId:'';(kids[k]=kids[k]||[]).push(f)});
  Object.keys(kids).forEach(function(k){kids[k].sort(function(a,b){return a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'})})});
  var rows=[];var walk=function(par,d){(kids[par]||[]).forEach(function(f){rows.push('<button class="trow'+(S.folder===f.id&&!S.q?' on':'')+'" data-folder="'+E(f.id)+'" style="padding-left:'+(14+d*16)+'px" data-dropfolder="'+E(f.id)+'"><svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" class="ic-fo"><path d="M1.5 3A1.5 1.5 0 0 1 3 1.5h3.2l1.6 2H13A1.5 1.5 0 0 1 14.5 5v7a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 12z"/></svg><span>'+E(f.name)+'</span></button>');walk(f.id,d+1)})};walk('',0);
  tr.innerHTML=rows.join('')||'<div class=tm> No folders</div>'}}
 var ch=$('#treechev');if(ch)ch.classList.toggle('open',S.treeOpen);
 $$('#side [data-dropfolder]').forEach(function(el){el.classList.toggle('drop',S.dropKey===el.getAttribute('data-dropfolder'))});
 var dt=$('#side [data-v=trash]');if(dt)dt.classList.toggle('drop',S.dropKey==='trash');
 var dm=$('#side [data-v=my]');if(dm)dm.classList.toggle('drop',S.dropKey==='')}
function headBtn(k,label){var arrow=S.sortK===k?'<span class=sa>'+(S.asc?'\u25B2':'\u25BC')+'</span>':'';
 return '<button class="hbtn'+(S.sortK===k?' on':'')+'" data-sort="'+k+'">'+label+arrow+'</button>'}
function renderHead(){var bc=$('#crumbs'),out='';
 if(S.q)out='<span class=cr-end>Search results for \u201C'+E(S.q)+'\u201D</span>';
 else{out='<button class="cr'+(S.path.length===0?' cr-end':'')+'" data-nav="root">'+viewLabel()+'</button>';
  S.path.forEach(function(c,i){out+='<span class=crs>\u203A</span>'+(i===S.path.length-1?'<span class="cr cr-end">'+E(c.name)+'</span>':'<button class=cr data-nav="'+E(c.id)+'">'+E(c.name)+'</button>')})}
 bc.innerHTML=out;
 var sel=selCount(),chip=$('#selchip');chip.style.display=sel?'flex':'none';
 if(sel)chip.innerHTML='<button id=selx aria-label="Clear selection">\u00D7</button><span>'+sel+' selected</span>';
 var bb=$('#bulkbar');bb.style.display=sel?'flex':'none';
 if(sel){var anyTrash=S.view==='trash';
  bb.innerHTML=(anyTrash?
   '<button class=bb data-bulk="restore">Restore</button><button class="bb danger" data-bulk="delete">Delete forever</button>':
   '<button class=bb data-bulk="moveto">Move to\u2026</button><button class=bb data-bulk="trash">Move to trash</button>')}
 var hd=$('#colhead');hd.style.cssText=gridTpl();
 hd.innerHTML='<span class=ckw><input type=checkbox id=selall'+(selCount()&&selCount()===S.items.length?' checked':'')+' aria-label="Select all"></span><span class=hn>'+headBtn('name','Name')+'</span><span class="hn md">'+headBtn('owner','Owner')+'<i class=rzh data-col="owner"></i></span><span class="hn md">'+headBtn('updatedAt','Modified')+'<i class=rzh data-col="updatedAt"></i></span><span class="hn md">'+headBtn('size','File size')+'<i class=rzh data-col="size"></i></span><span></span>';
 var tf=$('#tfbtn');if(tf){tf.classList.toggle('on',S.types.length>0);tf.innerHTML='<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2 3.5h12M4 8h8M6.2 12.5h3.6"/></svg>Type'+(S.types.length?'<b>'+S.types.length+'</b>':'')}}
function renderPending(){var w=$('#pending');if(!w)return;
 if(S.view!=='my'||S.folder||S.q||!S.pending.length){w.style.display='none';return}
 w.style.display='block';
 w.innerHTML='<h2>Pending uploads</h2>'+S.pending.map(function(u){return '<div class=prow><span class=pn>'+(u.folder?E(u.folder)+' / ':'')+E(u.name)+'</span><span class=pm>'+sz(u.size)+' \u00B7 '+new Date(u.createdAt).toLocaleString()+'</span><button class="bb" data-cancel="'+E(u.id)+'">Cancel</button></div>'}).join('')}
function emptyText(){if(S.q)return 'No results for \u201C'+S.q+'\u201D';
 return S.view==='trash'?'Trash is empty':S.view==='shared'?'Files shared with you will appear here':S.view==='atts'?'Attachments from your Mynd Mail will appear here':S.folder?'This folder is empty':'Drop files here or press New to upload'}
function renderRows(){var w=$('#rows');renderPending();
 var tn=$('#trashnote');tn.style.display=(S.view==='trash'&&!S.folder)?'block':'none';
 if(S.failed){w.innerHTML='<p class=emp>Couldn\'t load your files. <button class=bb id=retry>Retry</button></p>';return}
 if(S.loading){var sk='';for(var i=0;i<8;i++)sk+='<div class=row style="'+gridTpl()+'"><span class=ckw><i class=skl style="width:14px;height:14px"></i></span><span class=rn><i class=skl style="width:14px;height:14px;border-radius:3px"></i><i class=skl style="height:12px;width:'+(45+((i*17)%40))+'%"></i></span><i class="skl md" style="width:24px;height:24px;border-radius:50%"></i><i class="skl md" style="width:70%;height:12px"></i><i class="skl md" style="width:50%;height:12px"></i><span></span></div>';
  w.innerHTML=sk;return}
 var items=sortItems(S.items);
 if(!items.length){w.innerHTML='<p class=emp>'+E(emptyText())+'</p>';return}
 w.innerHTML=items.map(function(it){
  var selc=S.sel[it.id]?' on':'',dropc=S.dropKey===it.id?' drop':'',dragc=(DRAG&&DRAG.ids[it.id])?' moving':'';
  var canDropF=it.kind==='folder'&&it.role==='owner'&&!it.trashedAt;
  return '<div class="row'+selc+dropc+dragc+'" style="'+gridTpl()+'" data-id="'+E(it.id)+'"'+(draggable(it)?' draggable=true':'')+(canDropF?' data-dropfolder="'+E(it.id)+'"':'')+'>'+
  '<span class=ckw><input type=checkbox data-sel="'+E(it.id)+'"'+(S.sel[it.id]?' checked':'')+' aria-label="Select '+E(it.name)+'"></span>'+
  '<button class="rn'+(it.trashedAt?' dead':'')+'" data-open="'+E(it.id)+'">'+ICO(it)+'<span class=rnm>'+E(it.name)+'</span>'+(it.shared&&it.role==='owner'?'<svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.4" class=shic><circle cx="5" cy="8" r="2.2"/><circle cx="11" cy="4.5" r="2.2"/><circle cx="11" cy="11.5" r="2.2"/><path d="M7 7l2.2-1.6M7 9l2.2 1.6"/></svg>':'')+'</button>'+
  '<span class="rc md">'+avatarFor(it)+'</span>'+
  '<span class="rc md">'+fmtD(it.updatedAt)+'</span>'+
  '<span class="rc md">'+(it.kind==='file'?sz(it.size):'\u2014')+'</span>'+
  '<button class=rmb data-menu="'+E(it.id)+'" aria-label="Actions"><svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><circle cx="8" cy="3.2" r="1.4"/><circle cx="8" cy="8" r="1.4"/><circle cx="8" cy="12.8" r="1.4"/></svg></button></div>'}).join('')}
function avatarFor(it){if(it.role==='owner'&&S.view!=='shared')return '<span class=avt title="me">me</span>';
 var n=it.ownerName||'?',ini=n.trim()[0].toUpperCase();
 return '<span class=avt title="'+E(n)+'">'+E(ini)+'</span>'}
function draggable(it){return it.trashedAt?it.role==='owner':canEdit(it.role)}
function itemById(id){for(var i=0;i<S.items.length;i++)if(S.items[i].id===id)return S.items[i];return null}
var MENU=null;
function closeMenu(){if(MENU){MENU.remove();MENU=null}}
function openMenu(it,anchor){closeMenu();
 var m=document.createElement('div');m.className='menu';var opts=[];
 var A=function(label,fn,danger,svg){opts.push({label:label,fn:fn,danger:danger,svg:svg})};
 var svgo='<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M6 3l5 5-5 5"/></svg>';
 if(!it.trashedAt)A('Open',function(){openItem(it)},0,svgo);
 if(it.kind==='file')A('Download',function(){download(it)},0,'<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M8 2v8M4.5 7L8 10.5 11.5 7M2.5 13.5h11"/></svg>');
 if(it.role==='owner'&&!it.trashedAt)A('Share',function(){openShare(it)},0,'<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="5" cy="8" r="2.2"/><circle cx="11" cy="4.5" r="2.2"/><circle cx="11" cy="11.5" r="2.2"/><path d="M7 7l2.2-1.6M7 9l2.2 1.6"/></svg>');
 if(canEdit(it.role)&&!it.trashedAt)A('Rename',function(){openNaming('rename',it)},0,'<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M9.5 3.5l3 3L5 14H2v-3z"/></svg>');
 if(canEdit(it.role)&&!it.trashedAt)A('Move to trash',function(){mutate('/items/'+esc(it.id),{method:'PATCH',body:{trashed:true}},'Moved to trash')},0,'<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2.5 4h11M6.5 4V2.5h3V4M3.5 4l.7 9.5h7.6L12.5 4"/></svg>');
 if(it.trashedAt)A('Restore',function(){mutate('/items/'+esc(it.id),{method:'PATCH',body:{trashed:false}},'Restored')},0,'<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2.5 6.5a5.5 5.5 0 1 1 1.6 4.4M2.5 6.5V3M2.5 6.5H6"/></svg>');
 if(it.trashedAt)A('Delete forever',function(){confirmDlg('Delete \u201C'+it.name+'\u201D forever? You can\'t undo this.').then(function(ok){if(ok)mutate('/items/'+esc(it.id),{method:'DELETE'},'Deleted forever')})},1,'<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M4 4l8 8M12 4l-8 8"/></svg>');
 m.innerHTML=opts.map(function(o,i){return '<button data-i="'+i+'" class="'+(o.danger?'danger':'')+'">'+(o.svg||'')+E(o.label)+'</button>'}).join('');
 m.onclick=function(e){var b=e.target.closest('button');if(!b)return;closeMenu();opts[+b.dataset.i].fn()};
 document.body.appendChild(m);MENU=m;
 var r=anchor.getBoundingClientRect(),mh=opts.length*36+12;
 m.style.left=Math.max(8,Math.min(r.right-208,innerWidth-216))+'px';m.style.top=Math.min(r.bottom+4,innerHeight-mh-8)+'px'}
document.addEventListener('click',function(e){if(MENU&&!e.target.closest('.menu')&&!e.target.closest('[data-menu]'))closeMenu()});
function mutate(p,opt,okmsg){return api(opt.method||'POST',p,opt.body).then(function(){toast(okmsg);delete S.sel[p];load()}).catch(function(e){toast(e.message,1)})}
function openItem(it){if(it.trashedAt)return;
 if(it.kind==='folder'){S.folder=it.id;S.q='';$('#q').value='';S.sel={};push()}else openPreview(it)}
function download(it){var a=document.createElement('a');a.href='/api/drive/items/'+esc(it.id)+'/content?download=1';a.download=it.name;document.body.appendChild(a);a.click();a.remove()}
var DLG=null;
function closeDlg(){if(DLG){DLG.remove();DLG=null}}
function dlg(html,cls){closeDlg();var d=document.createElement('div');d.className='dwrap'+(cls?' '+cls:'');d.innerHTML='<div class=dbox>'+html+'</div>';
 d.addEventListener('mousedown',function(e){if(e.target===d)closeDlg()});document.body.appendChild(d);DLG=d;return d}
function confirmDlg(text){return new Promise(function(res){
 var d=dlg('<h2 class=dtt>'+E(text)+'</h2><div class=drow><button class="btn g" id=cno>Cancel</button><button class="btn danger" id=cyes>Delete forever</button></div>');
 d.querySelector('#cno').onclick=function(){closeDlg();res(false)};
 d.querySelector('#cyes').onclick=function(){closeDlg();res(true)}})}
function openNaming(mode,it){var d=dlg('<h2 class=dtt>'+(mode==='create'?'New folder':'Rename')+'</h2><form id=nform><input class=inp id=nname maxlength=255 value="'+E(it?it.name:'')+'" aria-label="Name" autocomplete=off><div class=drow><button type=button class="btn g" id=ncan>Cancel</button><button class=btn id=nok disabled>'+(mode==='create'?'Create':'Save')+'</button></div></form>');
 var inp=d.querySelector('#nname'),ok=d.querySelector('#nok');
 inp.focus();inp.select();
 inp.oninput=function(){ok.disabled=!inp.value.trim()};
 d.querySelector('#ncan').onclick=closeDlg;
 d.querySelector('#nform').onsubmit=function(e){e.preventDefault();var name=inp.value.trim();if(!name)return;ok.disabled=true;
  var req=mode==='create'?api('POST','/folders',{name:name,parentId:S.view==='my'?S.folder:null}):api('PATCH','/items/'+esc(it.id),{name:name});
  req.then(function(){closeDlg();toast(mode==='create'?'Folder created':'Renamed');load()}).catch(function(e2){ok.disabled=false;toast(e2.message,1)})}}
function openPreview(it){var body;
 if(!canPreview(it.contentType))body='<div class=npv><p>No preview available</p><button class="btn" id=pdll>Download</button></div>';
 else if(/^image\//.test(it.contentType))body='<img class=pvm src="/api/drive/items/'+esc(it.id)+'/content" alt="'+E(it.name)+'">';
 else if(/^video\//.test(it.contentType))body='<video class=pvm src="/api/drive/items/'+esc(it.id)+'/content" controls></video>';
 else if(/^audio\//.test(it.contentType))body='<div class=npv><audio src="/api/drive/items/'+esc(it.id)+'/content" controls></audio></div>';
 else body='<iframe class=pvf src="/api/drive/items/'+esc(it.id)+'/content" title="'+E(it.name)+'"></iframe>';
 var d=dlg('<div class=pvhead><span class=pvn>'+E(it.name)+'</span><span class=pvacts><button class=pvb id=pvdl aria-label="Download"><svg viewBox="0 0 16 16" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M8 2v8M4.5 7L8 10.5 11.5 7M2.5 13.5h11"/></svg></button><button class=pvb id=pvx aria-label="Close"><svg viewBox="0 0 16 16" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></span></div><div class=pvbody>'+body+'</div>','dark');
 d.querySelector('#pvx').onclick=closeDlg;
 var dl=function(){download(it)};
 d.querySelector('#pvdl').onclick=dl;var pd=d.querySelector('#pdll');if(pd)pd.onclick=dl}
function openShare(it){var d=dlg('<h2 class=dtt>Share \u201C'+E(it.name)+'\u201D</h2><form id=shform class=shrow><input class=inp type=email id=shemail placeholder="Email address" aria-label="Email address"><select class=inp id=shrole aria-label="Role"><option value=view>Can view</option><option value=edit>Can edit</option></select><button class=btn id=shadd disabled>Add</button></form><h3 class=dsh>People with access</h3><div id=shpeople><p class=dm>Loading\u2026</p></div><h3 class=dsh>General access</h3><div class=linkrow id=shlink></div>');
 var em=d.querySelector('#shemail'),add=d.querySelector('#shadd');em.focus();
 em.oninput=function(){add.disabled=!em.value.trim()};
 var paint=function(data){var p=d.querySelector('#shpeople');
  p.innerHTML=(data.shares&&data.shares.length)?data.shares.map(function(s){return '<div class=shp><span class=shpi><b>'+E(s.name)+'</b><small>'+E(s.email)+'</small></span><span class=shr>'+(s.role==='edit'?'Can edit':'Can view')+'</span><button class=rmb data-rm="'+E(s.id)+'" aria-label="Remove"><svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></div>'}).join(''):'<p class=dm>No one else has access</p>';
  var lt=data.linkToken,lr=d.querySelector('#shlink');
  lr.innerHTML='<svg viewBox="0 0 16 16" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.4" class=lic><path d="M6.5 9.5l3-3M7.5 4.8l1.6-1.6a2.6 2.6 0 0 1 3.7 3.7L11.2 8.5M8.5 11.2l-1.6 1.6a2.6 2.6 0 0 1-3.7-3.7l1.6-1.6"/></svg><span class=ltxt>'+(lt?'Anyone with the link can view':'Restricted to people with access')+'</span><button class="btn g sm" id=lnk>'+(lt?'Disable link':'Enable link')+'</button>'+(lt?'<div class=lurl><input class=inp readonly id=lurlv value="'+location.origin+'/d/'+lt+'"><button class="btn g sm" id=lcp>Copy</button></div>':'');
  d.querySelector('#lnk').onclick=function(){api('POST','/items/'+esc(it.id)+'/link',{enabled:!lt}).then(function(r2){S.shareData={shares:S.shareData&&S.shareData.shares||[],linkToken:r2.linkToken||null};paint(S.shareData);load()}).catch(function(e){toast(e.message,1)})};
  var lv=d.querySelector('#lurlv');if(lv)lv.onfocus=function(){lv.select()};
  var lc=d.querySelector('#lcp');if(lc)lc.onclick=function(){navigator.clipboard.writeText(lv.value).then(function(){toast('Link copied')})}};
 api('GET','/items/'+esc(it.id)+'/shares').then(function(data){S.shareData=data;paint(data)}).catch(function(e){d.querySelector('#shpeople').innerHTML='<p class=dm>'+E(e.message)+'</p>'});
 d.querySelector('#shpeople').addEventListener('click',function(e){var b=e.target.closest('[data-rm]');if(!b)return;
  api('DELETE','/items/'+esc(it.id)+'/shares?shareId='+esc(b.getAttribute('data-rm'))).then(function(r2){S.shareData.shares=r2.shares;paint({shares:r2.shares,linkToken:S.shareData.linkToken});load()}).catch(function(e2){toast(e2.message,1)})});
 d.querySelector('#shform').onsubmit=function(e){e.preventDefault();var v=em.value.trim();if(!v)return;add.disabled=true;
  api('POST','/items/'+esc(it.id)+'/shares',{email:v,role:d.querySelector('#shrole').value}).then(function(r2){em.value='';S.shareData.shares=r2.shares;paint({shares:r2.shares,linkToken:S.shareData.linkToken});load()}).catch(function(e2){toast(e2.message,1)}).finally(function(){add.disabled=false})}}
function bulkAct(action,extra){var ids=Object.keys(S.sel);if(!ids.length)return;
 var body={action:action,ids:ids};if(extra)for(var k in extra)body[k]=extra[k];
 api('POST','/items/bulk',body).then(function(r){
  toast(r.count+' '+(action==='trash'?'moved to trash':action==='restore'?'restored':action==='delete'?'deleted forever':'moved'));
  S.sel={};load()}).catch(function(e){toast(e.message,1)})}
function openMoveMenu(anchor){closeMenu();
 var go=function(){api('GET','/folders').then(function(d){S.folders=d.folders||[];paint()})};
 var paint=function(){var moving={};Object.keys(S.sel).forEach(function(id){moving[id]=1});
  var fs=S.folders||[],known={};fs.forEach(function(f){known[f.id]=1});
  var kids={};fs.forEach(function(f){var k=f.parentId&&known[f.parentId]?f.parentId:'';(kids[k]=kids[k]||[]).push(f)});
  Object.keys(kids).forEach(function(k){kids[k].sort(function(a,b){return a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'})})});
  var rows=[];
  var blocked=function(id){if(moving[id])return true;var f=known[id]&&fs.filter(function(x){return x.id===id})[0];while(f){if(moving[f.id])return true;f=f.parentId&&known[f.parentId]?fs.filter(function(x){return x.id===f.parentId})[0]:null}return false};
  var walk=function(par,d){(kids[par]||[]).forEach(function(f){rows.push('<button class=mvrow data-mv="'+E(f.id)+'" style="padding-left:'+(12+d*16)+'px"'+(blocked(f.id)?' disabled':'')+'>'+E(f.name)+'</button>');walk(f.id,d+1)})};
  walk('',0);
  var m=document.createElement('div');m.className='menu move';
  m.innerHTML='<div class=mt>Move to</div><button class=mvrow data-mv="">My Drive (root)</button>'+rows.join('')+'<div class=nf><input class=inp id=nfname placeholder="New folder name" maxlength=255><button class="btn sm" id=nfok disabled>Create</button></div>';
  document.body.appendChild(m);MENU=m;
  var r=anchor.getBoundingClientRect();m.style.left=Math.max(8,Math.min(r.left,innerWidth-260))+'px';m.style.top=Math.min(r.bottom+4,innerHeight-320)+'px';
  m.onclick=function(e){var b=e.target.closest('[data-mv]');if(b&&!b.disabled){closeMenu();bulkAct('move',{parentId:b.getAttribute('data-mv')||null})}};
  var ni=m.querySelector('#nfname'),no=m.querySelector('#nfok');
  ni.oninput=function(){no.disabled=!ni.value.trim()};
  no.onclick=function(){var nm=ni.value.trim();if(!nm)return;no.disabled=true;
   api('POST','/folders',{name:nm,parentId:null}).then(function(r2){closeMenu();bulkAct('move',{parentId:r2.id})}).catch(function(e2){toast(e2.message,1);no.disabled=false})}};
 if(S.folders)paint();else go()}
var TFMENU=null;
function openTypeFilter(){if(TFMENU){TFMENU.remove();TFMENU=null;return}
 var labels={photos:'Photos',videos:'Videos',documents:'Documents',others:'Others'};
 var m=document.createElement('div');m.className='menu';TFMENU=m;
 m.innerHTML=Object.keys(labels).map(function(c){return '<button data-tc="'+c+'"><span class=tck>'+(S.types.indexOf(c)>=0?'<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="#2563eb" stroke-width="2"><path d="M3 8.5l3.2 3.2L13 4.5"/></svg>':'')+'</span>'+labels[c]+'</button>'}).join('');
 m.onclick=function(e){var b=e.target.closest('[data-tc]');if(!b)return;var c=b.getAttribute('data-tc');
  var i=S.types.indexOf(c);if(i>=0)S.types.splice(i,1);else S.types.push(c);
  S.sel={};push()};
 document.body.appendChild(m);
 var tf=$('#tfbtn'),r=tf.getBoundingClientRect();m.style.left=Math.max(8,r.right-190)+'px';m.style.top=(r.bottom+4)+'px';
 document.addEventListener('click',function h(ev){if(!m.contains(ev.target)&&ev.target!==tf&&!tf.contains(ev.target)){m.remove();TFMENU=null;document.removeEventListener('click',h)}})}
var UPMIN=0;
function upanel(){var p=$('#upanel');var act=S.uploads.filter(function(u){return u.status==='queued'||u.status==='uploading'});
 if(!S.uploads.length){p.style.display='none';return}
 p.style.display='block';
 var done=S.uploads.filter(function(u){return u.status==='done'}).length;
 p.innerHTML='<div class=uph><b>'+(act.length?'Uploading '+act.length+' item'+(act.length>1?'s':''):'Upload complete ('+done+')')+'</b><button class=pvb2 id=upx aria-label="Close">\u00D7</button></div>'+
  S.uploads.map(function(u,i){return '<div class=upr><span class=upn>'+E(u.name)+'</span><span class=ups>'+(u.status==='done'?'Done':u.status==='failed'?'Failed: '+E(u.error||''):u.pct+'%'+(u.resumed?' \u00B7 resumed':u.status==='uploading'?'':'\u00B7 queued'))+'</span><div class=upb><i style="width:'+(u.status==='done'?100:u.pct)+'%"'+(u.status==='failed'?' class=bad':'')+'></i></div></div>'}).join('');
 $('#upx').onclick=function(){S.uploads=S.uploads.filter(function(u){return u.status==='queued'||u.status==='uploading'});upanel()}}
function putPart(url,chunk,onBytes,headers){return new Promise(function(res,rej){
 var x=new XMLHttpRequest();x.open('PUT',url);x.setRequestHeader('content-type','application/octet-stream');
 x.upload.onprogress=function(e){if(e.lengthComputable)onBytes(e.loaded)};
 x.onload=function(){if(x.status>=200&&x.status<300){res();return}var msg;try{msg=JSON.parse(x.responseText).error}catch(e){}var er=new Error(msg||('Upload failed ('+x.status+')'));er.status=x.status;rej(er)};
 x.onerror=function(){rej(new Error('Upload failed: network error'))};x.onabort=function(){rej(new Error('Upload failed: network error'))};
 x.send(chunk)})}
var sleep=function(ms){return new Promise(function(r){setTimeout(r,ms)})};
function uploadOne(u){var file=u.file;u.status='uploading';upanel();
 var fp=String(file.lastModified);
 var send=function(){return api('POST','/upload',{name:file.name,size:file.size,contentType:file.type||'application/octet-stream',parentId:u.parentId,fingerprint:fp})};
 var start;
 return retryAsync(send).then(function(s){start=s;
  if(s.complete){u.status='done';u.pct=100;upanel();return}
  u.resumed=!!s.resumed;
  var stored={};(s.uploaded||[]).forEach(function(n){stored[n]=1});
  var partBytes=function(idx){return Math.max(0,Math.min(s.partSize,file.size-idx*s.partSize))};
  var sent=0;Object.keys(stored).forEach(function(n){sent+=partBytes(+n-1)});
  var report=function(bytes){u.pct=file.size?Math.min(99,Math.floor(bytes/file.size*100)):99;upanel()};
  report(sent);
  var chain=Promise.resolve();
  var _loop=function(i){if(i>=s.parts)return Promise.resolve();
   if(stored[i+1])return _loop(i+1);
   var chunk=file.slice(i*s.partSize,(i+1)*s.partSize);
   return retryAsync(function(){return putPart('/api/drive/upload/'+esc(s.id)+'?part='+(i+1),chunk,function(ld){report(sent+ld)})}).then(function(){sent+=chunk.size;report(sent);return _loop(i+1)})};
  return _loop(0).then(function(){return retryAsync(function(){return api('POST','/upload/'+esc(s.id))})}).then(function(){u.status='done';u.pct=100;upanel()})})
 .catch(function(e){u.status='failed';u.error=e.message;upanel();throw e})}
function retryAsync(fn){var tries=5,wait=1000;
 var attempt=function(n){return fn().catch(function(e){if(n>=tries||!(e.status===undefined||e.status>=500||e.status===429))throw e;return sleep(wait*Math.pow(2,n-1)).then(function(){return attempt(n+1)})})};
 return attempt(1)}
function startUploads(files){if(!files.length)return;
 files.forEach(function(f){S.uploads.push({name:f.name,file:f,parentId:S.view==='my'?S.folder:null,pct:0,status:'queued',resumed:false})});
 upanel();
 var chain=Promise.resolve();
 S.uploads.forEach(function(u){if(u.status!=='queued')return;
  chain=chain.then(function(){return uploadOne(u).catch(function(){})})});
 chain.then(function(){load()})}
document.addEventListener('click',function(e){
 var t=e.target;
 var sb=t.closest('[data-sort]');if(sb){var k=sb.getAttribute('data-sort');if(S.sortK===k)S.asc=!S.asc;else{S.sortK=k;S.asc=true}renderHead();renderRows();return}
 var nv=t.closest('#side .nv');if(nv){S.view=nv.getAttribute('data-v');if(S.view==='my')S.folder=null;S.folder=S.view==='my'?S.folder:null;if(S.view!=='my')S.folder=null;S.q='';$('#q').value='';S.sel={};push();return}
 var fr=t.closest('#side [data-folder]');if(fr){S.view='my';S.folder=fr.getAttribute('data-folder');S.q='';$('#q').value='';S.sel={};push();return}
 var cr=t.closest('[data-nav]');if(cr){var v=cr.getAttribute('data-nav');S.folder=v==='root'?null:v;S.sel={};push();return}
 var op=t.closest('[data-open]');if(op){var it1=itemById(op.getAttribute('data-open'));if(it1)openItem(it1);return}
 var mn=t.closest('[data-menu]');if(mn){var it2=itemById(mn.getAttribute('data-menu'));if(it2)openMenu(it2,mn);return}
 var bb=t.closest('[data-bulk]');if(bb){var a=bb.getAttribute('data-bulk');
  if(a==='moveto')openMoveMenu(bb);
  else if(a==='delete')confirmDlg('Delete '+selCount()+' item(s) forever? You can\'t undo this.').then(function(ok){if(ok)bulkAct('delete')});
  else bulkAct(a);return}
 var cx=t.closest('[data-cancel]');if(cx){api('DELETE','/upload/'+esc(cx.getAttribute('data-cancel'))).then(function(){S.pending=S.pending.filter(function(u){return u.id!==cx.getAttribute('data-cancel')});renderPending();load()}).catch(function(e2){toast(e2.message,1)});return}
 if(t.id==='selx'){S.sel={};render();return}
 if(t.id==='retry'){load();return}
 if(t.id==='selall'){var on=t.checked;S.sel={};if(on)S.items.forEach(function(i){S.sel[i.id]=1});render();return}
 var sl=t.closest('[data-sel]');if(sl){return}
 if(t.id==='tfbtn'){openTypeFilter();return}
 if(t.id==='newbtn'){openNewMenu(t);return}
 if(t.id==='treechev'||t.closest('#treechev')){S.treeOpen=!S.treeOpen;try{localStorage.setItem('mynd-drive-folders-open',S.treeOpen?'1':'0')}catch(e2){}renderSide();return}
});
document.addEventListener('change',function(e){var sl=e.target.closest('[data-sel]');if(sl){var id=sl.getAttribute('data-sel');if(sl.checked)S.sel[id]=1;else delete S.sel[id];renderHead();renderRows()}
 if(e.target.id==='fi'){startUploads(Array.prototype.slice.call(e.target.files));e.target.value=''}});
function openNewMenu(btn){closeMenu();var m=document.createElement('div');m.className='menu';
 m.innerHTML='<button data-nm="up"><svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M8 11V3M4.5 6L8 2.5 11.5 6M2.5 13.5h11"/></svg>Upload files</button>'+(S.view==='my'?'<button data-nm="nf"><svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M1.5 3.5A1.5 1.5 0 0 1 3 2h3.2l1.6 2H13a1.5 1.5 0 0 1 1.5 1.5V12a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 12z"/><path d="M8 7v4M6 9h4"/></svg>New folder</button>':'');
 m.onclick=function(e){var b=e.target.closest('[data-nm]');if(!b)return;closeMenu();
  if(b.getAttribute('data-nm')==='up')$('#fi').click();else openNaming('create',null)};
 document.body.appendChild(m);MENU=m;
 var r=btn.getBoundingClientRect();m.style.left=r.left+'px';m.style.top=(r.bottom+4)+'px'}
var qt=null;
function wireSearch(){var q=$('#q');q.value=S.q;q.addEventListener('input',function(){clearTimeout(qt);qt=setTimeout(function(){S.q=q.value.trim();if(!S.q){S.folder=null}S.sel={};push()},300)})}
document.addEventListener('keydown',function(e){if(e.key==='Escape'){if(MENU)closeMenu();else if(DLG)closeDlg()}});
var DRTYPE='application/x-mynd-drive';
document.addEventListener('dragstart',function(e){var row=e.target.closest&&e.target.closest('.row[draggable]');if(!row)return;
 var id=row.getAttribute('data-id');var ids=S.sel[id]?Object.keys(S.sel):[id];
 DRAG={ids:{},folders:{},allTrashed:true,allOwner:true};
 ids.forEach(function(x){var it=itemById(x);if(!it)return;DRAG.ids[x]=1;if(it.kind==='folder')DRAG.folders[x]=1;if(!it.trashedAt)DRAG.allTrashed=false;if(it.role!=='owner')DRAG.allOwner=false});
 e.dataTransfer.effectAllowed='move';e.dataTransfer.setData(DRTYPE,ids.join(','));
 if(ids.length>1){var chip=document.createElement('div');chip.textContent=ids.length+' selected';chip.style.cssText='position:fixed;top:-100px;left:0;padding:6px 12px;border-radius:9999px;background:#1d4ed8;color:#fff;font:500 13px system-ui,sans-serif;white-space:nowrap';document.body.appendChild(chip);e.dataTransfer.setDragImage(chip,12,16);setTimeout(function(){chip.remove()},0)}
 renderRows()});
document.addEventListener('dragend',function(){DRAG=null;S.dropKey=null;render()});
function dragAllowed(key){if(!DRAG)return false;
 if(key==='trash')return !DRAG.allTrashed;
 if(!DRAG.allOwner)return false;
 if(key==='')return true;
 return !DRAG.ids[key]}
document.addEventListener('dragover',function(e){
 if(e.dataTransfer&&e.dataTransfer.types&&Array.prototype.indexOf.call(e.dataTransfer.types,DRTYPE)>=0){
  var tg=e.target.closest&&e.target.closest('[data-dropfolder],#side [data-v=trash],#side [data-v=my]');
  if(tg){var key=tg.hasAttribute('data-dropfolder')?tg.getAttribute('data-dropfolder'):tg.getAttribute('data-v')==='trash'?'trash':'';
   if(dragAllowed(key)){e.preventDefault();e.dataTransfer.dropEffect='move';if(S.dropKey!==key){S.dropKey=key;renderSide();var el=document.querySelector('.row[data-dropfolder="'+key+'"]');if(el)el.classList.add('drop')}}}
  return}
 if(e.dataTransfer&&e.dataTransfer.types&&Array.prototype.indexOf.call(e.dataTransfer.types,'Files')>=0){e.preventDefault();
  if(S.view==='my'&&!S.dragging){S.dragging=true;$('#dz').classList.add('on')}}});
document.addEventListener('dragleave',function(e){if(e.target===document.documentElement||(!e.relatedTarget)) {if(S.dragging){S.dragging=false;$('#dz').classList.remove('on')}}});
document.addEventListener('drop',function(e){
 if(e.dataTransfer&&e.dataTransfer.types&&Array.prototype.indexOf.call(e.dataTransfer.types,DRTYPE)>=0){
  e.preventDefault();var tg=e.target.closest&&e.target.closest('[data-dropfolder],#side [data-v=trash],#side [data-v=my]');
  var ids=(e.dataTransfer.getData(DRTYPE)||'').split(',').filter(Boolean);
  var key=tg?(tg.hasAttribute('data-dropfolder')?tg.getAttribute('data-dropfolder'):tg.getAttribute('data-v')==='trash'?'trash':''):null;
  var wasTrashed=DRAG&&DRAG.allTrashed;DRAG=null;S.dropKey=null;
  if(key===null||!ids.length){render();return}
  if(!dragAllowedQuiet(key,ids)){render();return}
  var body=key==='trash'?{action:'trash',ids:ids}:{action:'move',ids:ids,parentId:key||null};
  api('POST','/items/bulk',body).then(function(r){toast(r.count+' '+(key==='trash'?'moved to trash':wasTrashed?'restored':'moved'));S.sel={};load()}).catch(function(e2){toast(e2.message,1);load()});
  return}
 if(e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files.length){e.preventDefault();S.dragging=false;$('#dz').classList.remove('on');
  if(S.view==='my')startUploads(Array.prototype.slice.call(e.dataTransfer.files))}});
function dragAllowedQuiet(key,ids){if(key==='trash')return true;
 if(key==='')return true;return ids.indexOf(key)<0}
function wireResize(){$('#colhead').addEventListener('pointerdown',function(e){var h=e.target.closest('.rzh');if(!h)return;
 e.preventDefault();var col=h.getAttribute('data-col'),x0=e.clientX,w0=S.cols[col];
 var mv=function(ev){S.cols[col]=Math.min(480,Math.max(72,Math.round(w0-(ev.clientX-x0))));$$('#colhead,.row').forEach(function(r){r.style.cssText=gridTpl()})};
 var up=function(){window.removeEventListener('pointermove',mv);window.removeEventListener('pointerup',up);try{localStorage.setItem('mynd-drive-columns',JSON.stringify(S.cols))}catch(e2){}};
 window.addEventListener('pointermove',mv);window.addEventListener('pointerup',up)})}
wireSearch();wireResize();load();
`;
  const ini = esc((me.name || me.email || 'M').trim()[0] || 'M').toUpperCase();
  return H('<!doctype html><html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Mynd Drive</title><style>' + css + '</style></head><body data-name="' + esc(me.name || '') + '" data-email="' + esc(me.email || '') + '">'
    + '<div class=wrap><aside id=side>'
    + '<a class=brand href="/"><span class=mlogo>M</span><span><b>Mynd</b><small>Drive</small></span></a>'
    + '<button id=newbtn><svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M8 2.5v11M2.5 8h11"/></svg><span class=nbl>New</span></button>'
    + '<nav>'
    + '<button class="nv on" data-v=my><svg viewBox="0 0 16 16" width="17" height="17" fill="currentColor" class=ic-fo><path d="M1.5 3A1.5 1.5 0 0 1 3 1.5h3.2l1.6 2H13A1.5 1.5 0 0 1 14.5 5v7a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 12z"/></svg><span class=lbl>My Drive</span><span id=treechev><svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6 3.5l4.5 4.5L6 12.5"/></svg></span></button>'
    + '<div id=tree></div>'
    + '<button class=nv data-v=shared><svg viewBox="0 0 16 16" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="5.5" cy="5.5" r="2.5"/><circle cx="11.5" cy="7" r="2"/><path d="M1.5 13.5c.5-2.5 2-3.8 4-3.8s3.5 1.3 4 3.8M10 10.6c1.9.2 3.1 1.3 3.5 3.4"/></svg><span class=lbl>Shared with me</span></button>'
    + '<button class=nv data-v=atts><svg viewBox="0 0 16 16" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M12.5 7.5l-4.8 4.8a3.1 3.1 0 0 1-4.4-4.4l5.6-5.6a2.1 2.1 0 0 1 3 3L6.3 10a1 1 0 0 1-1.5-1.5l4.6-4.6"/></svg><span class=lbl>Attachments</span></button>'
    + '<button class=nv data-v=trash><svg viewBox="0 0 16 16" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2.5 4h11M6.5 4V2.5h3V4M3.5 4l.7 9.5h7.6L12.5 4"/></svg><span class=lbl>Trash</span></button>'
    + '<a class=nv href="/drive/engine" style="text-decoration:none"><svg viewBox="0 0 16 16" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M8 1.5l5.5 3v7L8 14.5 2.5 11.5v-7z"/><path d="M8 1.5v13M2.5 4.5l5.5 3 5.5-3"/></svg><span class=lbl>Engine <span style="font-size:10px;color:var(--bl);font-weight:600">BETA</span></span></a>'
    + '</nav>'
    + '<div id=meter></div>'
    + '<div class=uchip><span class=avt>' + ini + '</span><span class=e>' + esc(me.email || '') + '</span><a href="/logout">Sign out</a></div>'
    + '</aside><main id=main>'
    + '<div class=hd><div class=hdrow1><input id=q type=search placeholder="Search in Drive" aria-label="Search in Drive"></div>'
    + '<div class=hdrow2><nav id=crumbs aria-label="Breadcrumb"></nav><span id=selchip></span><span style="flex:1"></span><span id=bulkbar></span><button id=tfbtn aria-label="Type filter"></button></div></div>'
    + '<div id=pending></div>'
    + '<p id=trashnote>Items in the trash are deleted forever after 30 days</p>'
    + '<div id=colhead></div>'
    + '<div id=rows role=list aria-label="My Drive"></div>'
    + '</main></div>'
    + '<div id=dz><div class=dzin><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 16V5M7.5 9.5L12 5l4.5 4.5M4 19h16"/></svg>Drop files to upload</div></div>'
    + '<input type=file id=fi multiple hidden>'
    + '<div id=upanel></div>'
    + '<script>' + js + '</scr' + 'ipt></body></html>');
}
function contactsPage(me) {
  const css = "*{box-sizing:border-box}body{margin:0;background:#f6f8fc;color:#171717;font:14px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}\nbutton{font:inherit;color:inherit;background:none;border:0;cursor:pointer;padding:0}\n.top{display:flex;align-items:center;gap:10px;padding:12px 24px}.top a{display:flex;align-items:center;gap:10px;text-decoration:none;color:#171717}\n.mlogo{width:30px;height:30px;border-radius:9px;background:linear-gradient(135deg,#2563eb,#7c3aed);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:16px}\n.top small{color:#737373}.pg{padding:20px 24px 60px}.in{max-width:768px;display:flex;flex-direction:column;gap:22px}\n.h{display:flex;align-items:center;justify-content:space-between;gap:16px}h1{font-size:28px;font-weight:500;margin:0}\n.btn{background:#2563eb;color:#fff;border-radius:9999px;padding:9px 18px;font-size:13.5px;font-weight:500;display:inline-flex;align-items:center;gap:6px}.btn:hover{background:#1d4ed8}.btn:disabled{opacity:.5}\n.btn.g{background:none;color:#525252}.btn.g:hover{background:#eceef3}.btn.danger{background:#dc2626}\n.sw{position:relative}.sw svg{position:absolute;left:12px;top:50%;transform:translateY(-50%);color:#a3a3a3}\n#q{width:100%;border:1px solid #e5e7eb;border-radius:12px;padding:10px 14px 10px 36px;font-size:14px;background:#fff;outline:none}#q:focus{border-color:#2563eb;box-shadow:0 0 0 2px #dbeafe}\n.lst{background:#fff;border-radius:18px;overflow:hidden;border:1px solid #e5e7eb}\n.crow{display:grid;grid-template-columns:auto minmax(0,2fr) minmax(0,1fr) auto;align-items:center;gap:0 16px;padding:14px 20px;border-top:1px solid #f1f3f6}\n.crow:first-child{border-top:0}.crow:not(.chead):hover{background:rgb(239 246 255/.5)}\n.chead{font-size:11px;font-weight:500;color:#737373;padding:12px 20px;letter-spacing:.04em}\n.av{width:40px;height:40px;border-radius:50%;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:16px}\n.cn{min-width:0}.cl{margin:0;display:flex;align-items:center;gap:8px;font-weight:600;font-size:14px}.tr{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ce{margin:0;color:#737373;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.bdg{background:#fef2f2;color:#b91c1c;border-radius:9999px;padding:1px 8px;font-size:11.5px;font-weight:500;flex:none}\n.cs{color:#737373;font-size:13.5px}.acts{display:flex;gap:2px;width:120px;justify-content:flex-end;opacity:0;transition:opacity .15s}\n.crow:hover .acts,.crow:focus-within .acts{opacity:1}\n.ib{width:30px;height:30px;border-radius:8px;color:#525252;display:inline-flex;align-items:center;justify-content:center;text-decoration:none}.ib:hover{background:#e6e9ef}.ib.del:hover{color:#dc2626}\n.emp{background:#fff;border-radius:18px;padding:52px 20px;display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center;color:#d4d4d4}.et{margin:0;color:#404040;font-weight:500;font-size:14px}.eh{margin:0;color:#737373;font-size:12.5px}\n.err{background:#fff;border-radius:16px;padding:16px 20px;color:#dc2626}\n.skl{display:inline-block;background:#eceef3;border-radius:4px;animation:pl 1.2s infinite}@keyframes pl{50%{opacity:.5}}\n.dwrap{position:fixed;inset:0;z-index:400;background:rgb(0 0 0/.4);display:flex;align-items:center;justify-content:center;padding:20px}\n.dbox{background:#fff;border-radius:18px;box-shadow:0 12px 44px rgb(0 0 0/.25);padding:22px;width:100%;max-width:440px}\n.dtt{font-size:17px;font-weight:500;margin:0 0 6px}.dd{margin:0 0 16px;color:#737373;font-size:13px}label{display:block;font-size:13px;font-weight:500;margin:12px 0 6px}\n.inp{border:1px solid #e5e7eb;border-radius:10px;padding:9px 12px;font-size:14px;outline:none;width:100%;background:#fff}.inp:focus{border-color:#2563eb;box-shadow:0 0 0 2px #dbeafe}.inp:disabled{background:#f5f5f5;color:#737373}\n.er{color:#dc2626;font-size:12.5px;min-height:18px;margin:8px 0 0}.drow{display:flex;justify-content:flex-end;gap:8px;margin-top:14px}\n#toast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%) translateY(20px);background:#202124;color:#fff;font-size:13px;padding:10px 18px;border-radius:10px;opacity:0;pointer-events:none;transition:.2s;z-index:600}#toast.on{opacity:1;transform:translateX(-50%)}#toast.err{background:#b91c1c}\n@media(max-width:700px){.crow{grid-template-columns:auto minmax(0,1fr) auto}.md{display:none}.acts{opacity:1;width:auto}h1{font-size:24px}}\n";
  const js = String.raw`var $=function(s){return document.querySelector(s)};
var E=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var esc=encodeURIComponent;
var S={items:[],q:'',loading:true,failed:false};
var api=function(m,p,b){return fetch('/api/contacts'+p,{method:m,headers:b?{'content-type':'application/json','x-contact-v2':'1'}:undefined,body:b?JSON.stringify(b):undefined}).then(function(r){return r.json().catch(function(){return {}}).then(function(d){if(!r.ok)throw new Error(d.error||('Request failed ('+r.status+')'));return d})})};
var toast=function(msg,bad){var t=$('#toast');t.textContent=msg;t.className=bad?'on err':'on';clearTimeout(t._x);t._x=setTimeout(function(){t.className=''},2600)};
var COLORS=['#2563eb','#7c3aed','#db2777','#ea580c','#059669','#0891b2','#ca8a04','#4f46e5'];
function avatar(c){var n=(c.displayName||c.email||'?').trim(),ini=n[0].toUpperCase(),h=0;for(var i=0;i<c.email.length;i++)h=(h*31+c.email.charCodeAt(i))>>>0;return '<span class=av style="background:'+COLORS[h%COLORS.length]+'">'+E(ini)+'</span>'}
function fmtD(x){return new Date(x).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})}
function load(){S.loading=true;S.failed=false;draw();var key=S.q;
 api('GET','?limit=500'+(S.q?'&q='+esc(S.q):'')).then(function(d){if(key!==S.q)return;S.items=d.contacts||[];S.loading=false;draw()}).catch(function(){S.loading=false;S.failed=true;draw()})}
function draw(){var w=$('#list');
 if(S.loading&&!S.items.length){var sk='';for(var i=0;i<5;i++)sk+='<div class="crow"><i class=skl style="width:40px;height:40px;border-radius:50%"></i><div><i class=skl style="width:'+(35+i*8)+'%;height:12px"></i></div></div>';w.innerHTML='<div class=lst>'+sk+'</div>';return}
 if(S.failed){w.innerHTML='<p class=err role=alert>Could not load contacts.</p>';return}
 if(!S.items.length){w.innerHTML='<div class=emp><svg viewBox="0 0 24 24" width=32 height=32 fill=none stroke=currentColor stroke-width=1.4><circle cx=9 cy=8 r=3.5 /><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.8c2 .5 3.2 2.2 3.5 5.2"/></svg><p class=et>'+(S.q?'No contacts match your search':'No contacts yet')+'</p>'+(S.q?'':'<p class=eh>Add someone, or send and receive mail and they appear here once you save them.</p>')+'</div>';return}
 w.innerHTML='<div class=lst><div class="crow chead"><span style="width:40px"></span><span>NAME</span><span class=md>LAST SEEN</span><span style="width:120px"></span></div>'+S.items.map(function(c){var lbl=c.displayName||c.email;
  return '<div class=crow data-e="'+E(c.email)+'">'+avatar(c)+'<div class=cn><p class=cl><span class=tr>'+E(lbl)+'</span>'+(c.blocked?'<span class=bdg>Blocked</span>':'')+'</p>'+(c.displayName?'<p class=ce>'+E(c.email)+'</p>':'')+'</div><span class="cs md">'+(c.lastSeenAt?fmtD(c.lastSeenAt):'\u2014')+'</span><div class=acts>'+
  '<a class=ib href="/mail?compose=1&to='+esc(c.email)+'" title="Send email to '+E(lbl)+'" aria-label="Send email to '+E(lbl)+'"><svg viewBox="0 0 16 16" width=16 height=16 fill=none stroke=currentColor stroke-width=1.4><rect x=1.5 y=3 width=13 height=10 rx=1.5 /><path d="M2 4l6 4.5L14 4"/></svg></a>'+
  '<button class=ib data-act=edit title="Edit" aria-label="Edit"><svg viewBox="0 0 16 16" width=16 height=16 fill=none stroke=currentColor stroke-width=1.4><path d="M9.5 3.5l3 3L5 14H2v-3z"/></svg></button>'+
  '<button class=ib data-act=block title="'+(c.blocked?'Unblock':'Block')+'" aria-label="'+(c.blocked?'Unblock':'Block')+'"><svg viewBox="0 0 16 16" width=16 height=16 fill=none stroke=currentColor stroke-width=1.4><circle cx=8 cy=8 r=6 /><path d="M3.8 3.8l8.4 8.4"/></svg></button>'+
  '<button class="ib del" data-act=del title="Delete" aria-label="Delete"><svg viewBox="0 0 16 16" width=16 height=16 fill=none stroke=currentColor stroke-width=1.4><path d="M2.5 4h11M6.5 4V2.5h3V4M3.5 4l.7 9.5h7.6L12.5 4"/></svg></button></div></div>'}).join('')+'</div>'}
var DLG=null;function closeDlg(){if(DLG){DLG.remove();DLG=null}}
function dlg(html){closeDlg();var d=document.createElement('div');d.className='dwrap';d.innerHTML='<div class=dbox>'+html+'</div>';d.addEventListener('mousedown',function(e){if(e.target===d)closeDlg()});document.body.appendChild(d);DLG=d;return d}
function openEdit(c){var editing=!!c;
 var d=dlg('<h2 class=dtt>'+(editing?'Edit contact':'New contact')+'</h2><p class=dd>Contacts appear as suggestions when you write mail.</p><form id=cf><label for=cname>Name</label><input class=inp id=cname maxlength=100 value="'+E(editing&&c.displayName||'')+'"><label for=cmail>Email</label><input class=inp id=cmail type=email placeholder="name@example.com" '+(editing?'disabled':'required')+' value="'+E(editing?c.email:'')+'"><p class=er id=cerr></p><div class=drow><button type=button class="btn g" id=ccan>Cancel</button><button class=btn id=cok>'+(editing?'Save':'Add contact')+'</button></div></form>');
 var nm=d.querySelector('#cname'),em=d.querySelector('#cmail');(editing?nm:em).focus();
 d.querySelector('#ccan').onclick=closeDlg;
 d.querySelector('#cf').onsubmit=function(e){e.preventDefault();var name=nm.value.trim(),er=d.querySelector('#cerr');
  if(editing&&!name){er.textContent='Enter a name';return}
  if(!editing&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em.value.trim())){er.textContent='Enter a valid email address';return}
  var ok=d.querySelector('#cok');ok.disabled=true;
  var req=editing?api('PATCH','',{address:c.email,displayName:name}):api('POST','',{address:em.value.trim(),displayName:name||undefined});
  req.then(function(){closeDlg();toast(editing?'Contact updated':'Contact added');load()}).catch(function(x){ok.disabled=false;er.textContent=x.message})}}
function openDel(c){var d=dlg('<h2 class=dtt>Delete contact?</h2><p class=dd>'+E(c.displayName||c.email)+' will be removed from your contacts. Mail from them is not affected.</p><div class=drow><button class="btn g" id=dno>Cancel</button><button class="btn danger" id=dyes>Delete</button></div>');
 d.querySelector('#dno').onclick=closeDlg;
 d.querySelector('#dyes').onclick=function(){this.disabled=true;api('DELETE','?address='+esc(c.email)).then(function(){closeDlg();toast('Contact deleted');load()}).catch(function(x){toast(x.message,1);closeDlg()})}}
document.addEventListener('click',function(e){var b=e.target.closest('[data-act]');if(b){var row=b.closest('.crow'),em=row.getAttribute('data-e'),c=S.items.filter(function(x){return x.email===em})[0];if(!c)return;
 var a=b.getAttribute('data-act');if(a==='edit')openEdit(c);else if(a==='del')openDel(c);else api('POST','/block',{address:c.email,blocked:!c.blocked}).then(function(){toast(c.blocked?'Unblocked':'Blocked');load()}).catch(function(x){toast(x.message,1)});return}
 if(e.target.id==='addbtn'||e.target.closest('#addbtn'))openEdit(null)});
document.addEventListener('keydown',function(e){if(e.key==='Escape')closeDlg()});
var qt;$('#q').addEventListener('input',function(){clearTimeout(qt);qt=setTimeout(function(){S.q=$('#q').value.trim();load()},250)});
load();
`;
  return H('<!doctype html><html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Contacts - Mynd</title><style>' + css + '</style></head><body>'
    + '<div class=top><a href="/"><span class=mlogo>M</span><b>Mynd</b><small>Contacts</small></a></div>'
    + '<div class=pg><div class=in><div class=h><h1>Contacts</h1><button class=btn id=addbtn><svg viewBox="0 0 16 16" width=15 height=15 fill=none stroke=currentColor stroke-width=1.7><path d="M8 2.5v11M2.5 8h11"/></svg>Add contact</button></div>'
    + '<div class=sw><svg viewBox="0 0 16 16" width=16 height=16 fill=none stroke=currentColor stroke-width=1.4><circle cx=7 cy=7 r=4.5 /><path d="M10.5 10.5L14 14"/></svg><input id=q type=search placeholder="Search contacts" aria-label="Search contacts"></div>'
    + '<section id=list></section></div></div><div id=toast></div>'
    + '<script>' + js + '</scr' + 'ipt></body></html>');
}

// ===== Mynd Drive engine (slice 2): browser-encrypted (AES-256-GCM), 8 MB chunks, Telegram-backed =====
// Chunks leave the browser already encrypted; backends only ever store ciphertext. Chunk refs live in
// drive2_file_chunks + drive2_chunks (dedup by ciphertext hash); the manifest is derived at read time.
const ED_CHUNK = 8 * 1024 * 1024, ED_CHAT = '-1005658468093', ED_CHAT2 = '-1005853037599', ED_MAXFILE = 4 * 1024 * 1024 * 1024;
async function edInit(env) {
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS drive2_files (id TEXT PRIMARY KEY, sub TEXT, name TEXT, mime TEXT, size INTEGER, chunk INTEGER, nchunks INTEGER, status TEXT, key_b64 TEXT, created INTEGER, updated INTEGER)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS drive2_file_chunks (file_id TEXT, n INTEGER, h TEXT, len INTEGER, PRIMARY KEY (file_id, n))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS drive2_chunks (h TEXT PRIMARY KEY, file_id TEXT, message_id INTEGER, size INTEGER, created INTEGER)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS drive2_shares (token TEXT PRIMARY KEY, file_id TEXT, sub TEXT, created INTEGER)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS drive2_health (id INTEGER PRIMARY KEY CHECK(id=1), checked INTEGER, ok INTEGER, detail TEXT)')
  ]);
  for (const q of ['ALTER TABLE drive2_shares ADD COLUMN expires INTEGER', 'ALTER TABLE drive2_shares ADD COLUMN maxdl INTEGER', 'ALTER TABLE drive2_shares ADD COLUMN dls INTEGER DEFAULT 0', 'ALTER TABLE drive2_chunks ADD COLUMN b2 TEXT', 'ALTER TABLE drive2_chunks ADD COLUMN tg2_file_id TEXT', 'ALTER TABLE drive2_chunks ADD COLUMN tg2_message_id INTEGER']) { try { await env.DB.prepare(q).run(); } catch (e) {} }
}
const edHex = (buf) => Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
async function edTgPut(env, bytes, fname, chat) {
  for (let a = 0; a < 5; a++) {
    try {
      const fd = new FormData();
      fd.append('chat_id', chat || ED_CHAT);
      fd.append('document', new Blob([bytes]), fname);
      const r = await fetch('https://api.telegram.org/bot' + env.TG_TOKEN + '/sendDocument', { method: 'POST', body: fd });
      const j = await r.json();
      if (j.ok) return { file_id: j.result.document.file_id, message_id: j.result.message_id };
      const ra = j.parameters && j.parameters.retry_after;
      await new Promise(s => setTimeout(s, ra ? ra * 1000 : 800 * (a + 1)));
    } catch (e) { await new Promise(s => setTimeout(s, 800 * (a + 1))); }
  }
  throw new Error('storage backend upload failed');
}
async function edTgGet(env, fileId) {
  const j = await (await fetch('https://api.telegram.org/bot' + env.TG_TOKEN + '/getFile?file_id=' + encodeURIComponent(fileId))).json();
  if (!j.ok) throw new Error('backend lookup failed');
  const r = await fetch('https://api.telegram.org/file/bot' + env.TG_TOKEN + '/' + j.result.file_path);
  if (!r.ok) throw new Error('backend download failed');
  return new Uint8Array(await r.arrayBuffer());
}
async function edTgDel(env, messageId, chat) {
  try { await fetch('https://api.telegram.org/bot' + env.TG_TOKEN + '/deleteMessage?chat_id=' + (chat || ED_CHAT) + '&message_id=' + messageId); } catch (e) {}
}

// --- Second replica: Backblaze B2 (native b2 api, free 10 GB, private bucket) ---
let edB2A = null;
async function edB2Auth(env) {
  if (edB2A && edB2A.at > Date.now() - 3500e3) return edB2A;
  const r = await fetch('https://api.backblazeb2.com/b2api/v2/b2_authorize_account', { headers: { authorization: 'Basic ' + btoa(env.B2_KEY_ID + ':' + env.B2_APP_KEY) } });
  const j = await r.json();
  if (!j.apiUrl) throw new Error('replica auth failed');
  edB2A = { at: Date.now(), api: j.apiUrl, token: j.authorizationToken, dl: j.downloadUrl };
  return edB2A;
}
async function edB2Put(env, h, bytes) {
  if (!env.B2_KEY_ID || !env.B2_APP_KEY || !env.B2_BUCKET) return false;
  try {
    const a = await edB2Auth(env);
    const uj = await (await fetch(a.api + '/b2api/v2/b2_get_upload_url?bucketId=' + env.B2_BUCKET, { headers: { authorization: a.token } })).json();
    if (!uj.uploadUrl) return false;
    const sha1 = edHex(await crypto.subtle.digest('SHA-1', bytes));
    const r = await fetch(uj.uploadUrl, { method: 'POST', headers: { authorization: uj.authorizationToken, 'X-Bz-File-Name': encodeURIComponent('c/' + h), 'X-Bz-Content-Sha1': sha1, 'Content-Type': 'application/octet-stream' }, body: bytes });
    return r.ok;
  } catch (e) { return false; }
}
async function edB2Get(env, h) {
  const a = await edB2Auth(env);
  const r = await fetch(a.dl + '/file/' + env.B2_BUCKET_NAME + '/c/' + h, { headers: { authorization: a.token } });
  if (!r.ok) throw new Error('replica read failed');
  return new Uint8Array(await r.arrayBuffer());
}
async function edB2Del(env, h) {
  if (!env.B2_KEY_ID) return;
  try {
    const a = await edB2Auth(env);
    const lj = await (await fetch(a.api + '/b2api/v2/b2_list_file_versions', { method: 'POST', headers: { authorization: a.token }, body: JSON.stringify({ bucketId: env.B2_BUCKET, prefix: 'c/' + h, maxFileCount: 10 }) })).json();
    for (const f of (lj.files || [])) await fetch(a.api + '/b2api/v2/b2_delete_file_version', { method: 'POST', headers: { authorization: a.token }, body: JSON.stringify({ fileName: f.fileName, fileId: f.fileId }) });
  } catch (e) {}
}
async function edStoreGet(env, h, fileId) {
  try { return await edTgGet(env, fileId); } catch (e) {}
  let bytes = null;
  if (env.B2_KEY_ID) { try { bytes = await edB2Get(env, h); } catch (e) {} }
  if (!bytes) {
    const r = await env.DB.prepare('SELECT tg2_file_id FROM drive2_chunks WHERE h=?').bind(h).first();
    if (r && r.tg2_file_id) { try { bytes = await edTgGet(env, r.tg2_file_id); } catch (e) {} }
  }
  if (!bytes) throw new Error('storage backend unavailable');
  try {
    const up = await edTgPut(env, bytes, h.slice(0, 24) + '.bin');
    await env.DB.prepare('UPDATE drive2_chunks SET file_id=?,message_id=? WHERE h=?').bind(up.file_id, up.message_id, h).run();
  } catch (e2) {}
  return bytes;
}

// Backend health: fetch one stored chunk, verify its ciphertext hash, record the outcome.
async function edHealthProbe(env) {
  const chunk = await env.DB.prepare('SELECT h,file_id,size FROM drive2_chunks ORDER BY RANDOM() LIMIT 1').first();
  let ok = 1, detail = 'no chunks stored yet';
  if (chunk) {
    try {
      const bytes = await edStoreGet(env, chunk.h, chunk.file_id);
      const hh = edHex(await crypto.subtle.digest('SHA-256', bytes));
      ok = hh === chunk.h ? 1 : 0;
      detail = ok ? 'chunk verified (' + bytes.length + ' B)' : 'hash mismatch on stored chunk';
    } catch (e) { ok = 0; detail = 'read failed: ' + (e && e.message || 'unknown'); }
  }
  await env.DB.prepare('INSERT INTO drive2_health (id,checked,ok,detail) VALUES (1,?,?,?) ON CONFLICT(id) DO UPDATE SET checked=excluded.checked,ok=excluded.ok,detail=excluded.detail').bind(Date.now(), ok, detail.slice(0, 200)).run();
  return { ok, detail, checked: Date.now() };
}
async function edHealthSweep(env) {
  try {
    if (!env.TG_TOKEN) return;
    const last = await env.DB.prepare('SELECT checked FROM drive2_health WHERE id=1').first();
    if (last && Date.now() - last.checked < 6 * 3600e3) return;
    await edHealthProbe(env);
  } catch (e) {}
}
const edOwn = async (env, id, sub) => await env.DB.prepare('SELECT * FROM drive2_files WHERE id=? AND sub=?').bind(id, sub).first();
async function edAccessToken(env, sub) {
  const row = await env.DB.prepare('SELECT rt FROM mailrt WHERE sub=?').bind(sub).first();
  if (!row || !row.rt) return null;
  const tr = await fetch(ISS + '/token', {method:'POST', headers:{'content-type':'application/x-www-form-urlencoded'}, body:new URLSearchParams({grant_type:'refresh_token', refresh_token:row.rt, client_id:CLIENT})});
  const t = await tr.json().catch(() => ({}));
  if (t.refresh_token) await env.DB.prepare('UPDATE mailrt SET rt=? WHERE sub=?').bind(t.refresh_token, sub).run();
  return t.access_token || null;
}
async function edWrap(env, sub, key) {
  const at = await edAccessToken(env, sub); if (!at) return {error:'relink'};
  const r = await fetch(ISS + '/drive/wrap', {method:'POST', headers:{authorization:'Bearer ' + at, 'content-type':'application/json'}, body:JSON.stringify({key})});
  const d = await r.json().catch(() => ({}));
  return d.wrapped ? {wrapped:'w1:' + d.wrapped} : {error:'wrap_failed'};
}
async function edUnwrap(env, sub, stored) {
  if (!String(stored || '').startsWith('w1:')) return stored;
  const at = await edAccessToken(env, sub); if (!at) return null;
  const r = await fetch(ISS + '/drive/unwrap', {method:'POST', headers:{authorization:'Bearer ' + at, 'content-type':'application/json'}, body:JSON.stringify({wrapped:String(stored).slice(3)})});
  const d = await r.json().catch(() => ({}));
  return d.key || null;
}
async function edriveApi(req, env, url, me, ctx) {
  await edInit(env);
  const M = req.method, sub = me.sub, res = url.pathname.split('/').filter(Boolean)[2];
  let body = {};
  if (M === 'POST') body = await req.json().catch(() => ({}));
  const id = url.searchParams.get('id') || String(body.id || '');
  if (!env.TG_TOKEN) return J({ error: 'Drive engine is being set up. Try again soon.' }, 503);
  if (M === 'GET' && res === 'health') {
    const force = url.searchParams.get('probe') === '1';
    if (force) return J(await edHealthProbe(env));
    const row = await env.DB.prepare('SELECT checked,ok,detail FROM drive2_health WHERE id=1').first();
    return J(row ? { ok: row.ok, detail: row.detail, checked: row.checked } : { ok: -1, detail: 'not checked yet', checked: 0 });
  }
  if (M === 'GET' && res === 'files') {
    const rs = (await env.DB.prepare("SELECT id,name,mime,size,chunk,nchunks,created FROM drive2_files WHERE sub=? AND status='ready' ORDER BY created DESC").bind(sub).all()).results;
    const used = (await env.DB.prepare("SELECT COALESCE(SUM(size),0) s FROM drive2_files WHERE sub=? AND status='ready'").bind(sub).first()).s || 0;
    return J({ files: rs.map(r => ({ id: r.id, name: r.name, contentType: r.mime, size: r.size, chunks: r.nchunks, createdAt: new Date(r.created).toISOString() })), storage: { used: Number(used), backend: 'telegram', replicas: (env.B2_KEY_ID ? 3 : 2), encrypted: true, keyWrapping: 'mynd-id', health: (await env.DB.prepare('SELECT checked,ok FROM drive2_health WHERE id=1').first()) || null } });
  }
  if (M === 'POST' && res === 'start') {
    const b = body;
    const name = String(b.name || '').slice(0, 255), size = Math.floor(+b.size || 0), mime = String(b.mime || 'application/octet-stream').slice(0, 120);
    if (!name) return J({ error: 'File name is missing' }, 400);
    if (!size || size < 1 || size > ED_MAXFILE) return J({ error: 'File size must be between 1 byte and 4 GB' }, 400);
    const fid = crypto.randomUUID().replace(/-/g, '').slice(0, 22), now = Date.now(), nchunks = Math.ceil(size / ED_CHUNK);
    await env.DB.prepare('INSERT INTO drive2_files (id,sub,name,mime,size,chunk,nchunks,status,key_b64,created,updated) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .bind(fid, sub, name, mime, size, ED_CHUNK, nchunks, 'uploading', '', now, now).run();
    return J({ id: fid, chunk: ED_CHUNK, chunks: nchunks });
  }
  if (!id) return J({ error: 'Missing id' }, 400);
  const f = await edOwn(env, id, sub);
  if (!f) return J({ error: 'File not found' }, 404);
  if (M === 'GET' && res === 'status') {
    const rs = (await env.DB.prepare('SELECT n,h FROM drive2_file_chunks WHERE file_id=?').bind(id).all()).results;
    const uploaded = {}; rs.forEach(r => { uploaded[r.n] = r.h; });
    return J({ status: f.status, chunks: f.nchunks, uploaded });
  }
  if (M === 'PUT' && res === 'chunk') {
    if (f.status !== 'uploading') return J({ error: 'Upload already finished' }, 409);
    const n = Math.floor(+(url.searchParams.get('n') || -1)), h = String(url.searchParams.get('h') || '');
    if (n < 0 || n >= f.nchunks) return J({ error: 'Chunk number out of range' }, 400);
    if (!/^[0-9a-f]{64}$/.test(h)) return J({ error: 'Missing chunk hash' }, 400);
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (!bytes.length || bytes.length > ED_CHUNK + 28) return J({ error: 'Bad chunk size' }, 400);
    if (edHex(await crypto.subtle.digest('SHA-256', bytes)) !== h) return J({ error: 'Chunk hash mismatch' }, 400);
    let ref = await env.DB.prepare('SELECT file_id,message_id FROM drive2_chunks WHERE h=?').bind(h).first();
    if (!ref) {
      const up = await edTgPut(env, bytes, h.slice(0, 24) + '.bin');
      await env.DB.prepare('INSERT OR IGNORE INTO drive2_chunks (h,file_id,message_id,size,created) VALUES (?,?,?,?,?)').bind(h, up.file_id, up.message_id, bytes.length, Date.now()).run();
      if (ctx && ctx.waitUntil) ctx.waitUntil(edB2Put(env, h, bytes).then(function (ok) { return ok ? env.DB.prepare("UPDATE drive2_chunks SET b2='y' WHERE h=?").bind(h).run() : null; }).catch(function () {}));
      if (ctx && ctx.waitUntil) ctx.waitUntil(edTgPut(env, bytes, h.slice(0, 24) + '.bin', ED_CHAT2).then(function (up2) { return env.DB.prepare('UPDATE drive2_chunks SET tg2_file_id=?,tg2_message_id=? WHERE h=?').bind(up2.file_id, up2.message_id, h).run(); }).catch(function () {}));
    }
    await env.DB.prepare('INSERT OR REPLACE INTO drive2_file_chunks (file_id,n,h,len) VALUES (?,?,?,?)').bind(id, n, h, bytes.length).run();
    return J({ ok: true, n, h });
  }
  if (M === 'POST' && res === 'complete') {
    const b = body;
    const key = String(b.key || '');
    if (!/^[A-Za-z0-9+/=]{40,48}$/.test(key)) return J({ error: 'Missing file key' }, 400);
    const have = (await env.DB.prepare('SELECT COUNT(*) c FROM drive2_file_chunks WHERE file_id=?').bind(id).first()).c || 0;
    if (have !== f.nchunks) return J({ error: 'Upload is incomplete: ' + have + ' of ' + f.nchunks + ' chunks stored' }, 409);
    const w = await edWrap(env, sub, key);
    if (w.error) return J({ error: w.error === 'relink' ? 'Your Mynd ID sign-in needs refreshing. Sign out and back in, then retry the upload.' : 'Key wrapping failed. Retry the upload.' }, 502);
    await env.DB.prepare("UPDATE drive2_files SET status='ready', key_b64=?, updated=? WHERE id=?").bind(w.wrapped, Date.now(), id).run();
    return J({ ok: true });
  }
  if (M === 'GET' && res === 'file') {
    if (f.status !== 'ready') return J({ error: 'Upload not finished' }, 409);
    const rs = (await env.DB.prepare('SELECT c.n,c.h,c.len,s.file_id,s.message_id,s.tg2_file_id,s.tg2_message_id FROM drive2_file_chunks c JOIN drive2_chunks s ON s.h=c.h WHERE c.file_id=? ORDER BY c.n').bind(id).all()).results;
    const key = await edUnwrap(env, sub, f.key_b64);
    if (!key) return J({ error: 'Your Mynd ID sign-in needs refreshing. Sign out and back in, then retry the download.' }, 409);
    return J({ id: f.id, name: f.name, contentType: f.mime, size: f.size, chunk: f.chunk, key,
      chunks: rs.map(r => ({ n: r.n, h: r.h, len: r.len, r: { tg: { file_id: r.file_id, message_id: r.message_id }, tg2: r.tg2_file_id ? { file_id: r.tg2_file_id, message_id: r.tg2_message_id } : null } })) });
  }
  if (M === 'GET' && res === 'chunk') {
    const n = Math.floor(+(url.searchParams.get('n') || -1));
    const row = await env.DB.prepare('SELECT c.h,s.file_id FROM drive2_file_chunks c JOIN drive2_chunks s ON s.h=c.h WHERE c.file_id=? AND c.n=?').bind(id, n).first();
    if (!row) return J({ error: 'Chunk not found' }, 404);
    const bytes = await edStoreGet(env, row.h, row.file_id);
    if (edHex(await crypto.subtle.digest('SHA-256', bytes)) !== row.h) return J({ error: 'Chunk failed integrity check' }, 502);
    return new Response(bytes, { headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store', 'x-chunk-hash': row.h } });
  }
  if (M === 'DELETE' && res === 'file') {
    const rs = (await env.DB.prepare('SELECT s.h,s.message_id,s.tg2_message_id FROM drive2_file_chunks c JOIN drive2_chunks s ON s.h=c.h WHERE c.file_id=? AND c.h NOT IN (SELECT h FROM drive2_file_chunks WHERE file_id!=?)').bind(id, id).all()).results;
    for (const r of rs) { await edTgDel(env, r.message_id); if (r.tg2_message_id) await edTgDel(env, r.tg2_message_id, ED_CHAT2); await edB2Del(env, r.h); }
    await env.DB.prepare('DELETE FROM drive2_chunks WHERE h IN (SELECT h FROM drive2_file_chunks WHERE file_id=?) AND h NOT IN (SELECT h FROM drive2_file_chunks WHERE file_id!=?)').bind(id, id).run();
    await env.DB.prepare('DELETE FROM drive2_file_chunks WHERE file_id=?').bind(id).run();
    await env.DB.prepare('DELETE FROM drive2_shares WHERE file_id=?').bind(id).run();
    await env.DB.prepare('DELETE FROM drive2_files WHERE id=?').bind(id).run();
    return J({ ok: true });
  }
  if (M === 'POST' && res === 'abort') {
    const rs = (await env.DB.prepare('SELECT s.h,s.message_id,s.tg2_message_id FROM drive2_file_chunks c JOIN drive2_chunks s ON s.h=c.h WHERE c.file_id=? AND c.h NOT IN (SELECT h FROM drive2_file_chunks WHERE file_id!=?)').bind(id, id).all()).results;
    for (const r of rs) { await edTgDel(env, r.message_id); if (r.tg2_message_id) await edTgDel(env, r.tg2_message_id, ED_CHAT2); await edB2Del(env, r.h); }
    await env.DB.prepare('DELETE FROM drive2_chunks WHERE h IN (SELECT h FROM drive2_file_chunks WHERE file_id=?) AND h NOT IN (SELECT h FROM drive2_file_chunks WHERE file_id!=?)').bind(id, id).run();
    await env.DB.prepare('DELETE FROM drive2_file_chunks WHERE file_id=?').bind(id).run();
    await env.DB.prepare('DELETE FROM drive2_shares WHERE file_id=?').bind(id).run();
    await env.DB.prepare('DELETE FROM drive2_files WHERE id=?').bind(id).run();
    return J({ ok: true });
  }
  if (M === 'POST' && res === 'share') {
    if (f.status !== 'ready') return J({ error: 'Upload not finished' }, 409);
    await env.DB.prepare('DELETE FROM drive2_shares WHERE file_id=?').bind(id).run();
    const token = rnd(16);
    const expIn = Math.min(Math.max(+body.expiresIn || 0, 0), 7776000);
    const expires = expIn > 0 ? Date.now() + expIn * 1000 : null;
    const maxDl = Math.min(Math.max(Math.floor(+body.maxDl || 0), 0), 100000);
    await env.DB.prepare('INSERT INTO drive2_shares (token,file_id,sub,created,expires,maxdl,dls) VALUES (?,?,?,?,?,?,0)').bind(token, id, sub, Date.now(), expires, maxDl || null).run();
    return J({ token, expires, maxDl });
  }
  if (M === 'DELETE' && res === 'share') {
    const t = String(url.searchParams.get('token') || '');
    await env.DB.prepare('DELETE FROM drive2_shares WHERE token=? AND sub=?').bind(t, sub).run();
    return J({ ok: true });
  }
  return J({ error: 'Not found' }, 404);
}

async function edriveSharePublic(req, env, url) {
  await edInit(env);
  const parts = url.pathname.split('/').filter(Boolean);
  const token = parts[3] || '';
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return J({ error: 'Not found' }, 404);
  const sh = await env.DB.prepare('SELECT * FROM drive2_shares WHERE token=?').bind(token).first();
  if (!sh) return J({ error: 'This link was removed or never existed' }, 404);
  const f = await env.DB.prepare("SELECT * FROM drive2_files WHERE id=? AND status='ready'").bind(sh.file_id).first();
  if (!f) return J({ error: 'This file is no longer available' }, 410);
  if (sh.expires && Date.now() > sh.expires) return J({ error: 'This link has expired' }, 410);
  if (parts[4] === 'done') {
    if (req.method !== 'POST') return J({ error: 'Not found' }, 404);
    await env.DB.prepare('UPDATE drive2_shares SET dls=COALESCE(dls,0)+1 WHERE token=?').bind(token).run();
    const cur = await env.DB.prepare('SELECT dls,maxdl FROM drive2_shares WHERE token=?').bind(token).first();
    return J({ dls: (cur && cur.dls) || 0, maxDl: (cur && cur.maxdl) || 0 });
  }
  if (sh.maxdl && (sh.dls || 0) >= sh.maxdl) return J({ error: 'This link has reached its download limit' }, 410);
  if (parts[4] === 'chunk') {
    const n = Math.floor(+(url.searchParams.get('n') || -1));
    const row = await env.DB.prepare('SELECT c.h,s.file_id FROM drive2_file_chunks c JOIN drive2_chunks s ON s.h=c.h WHERE c.file_id=? AND c.n=?').bind(f.id, n).first();
    if (!row) return J({ error: 'Chunk not found' }, 404);
    const bytes = await edStoreGet(env, row.h, row.file_id);
    if (edHex(await crypto.subtle.digest('SHA-256', bytes)) !== row.h) return J({ error: 'Chunk failed integrity check' }, 502);
    return new Response(bytes, { headers: { 'content-type': 'application/octet-stream', 'cache-control': 'private, max-age=3600', 'x-chunk-hash': row.h } });
  }
  const rs = (await env.DB.prepare('SELECT n,h,len FROM drive2_file_chunks WHERE file_id=? ORDER BY n').bind(f.id).all()).results;
  return J({ name: f.name, contentType: f.mime, size: f.size, chunk: f.chunk, chunks: rs, expires: sh.expires || null, maxDl: sh.maxdl || 0, dls: sh.dls || 0 });
}

function driveEnginePage(me) {
  const ini = esc((me.name || 'M').trim().charAt(0).toUpperCase() || 'M');
  const css = "*{box-sizing:border-box}body{margin:0;background:#f6f8fc;color:#171717;font:14px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;padding:0}\n"
    + ".top{display:flex;align-items:center;gap:10px;padding:12px 24px}.top a.brand{display:flex;align-items:center;gap:10px;text-decoration:none;color:#171717}.mlogo{width:30px;height:30px;border-radius:9px;background:linear-gradient(135deg,#2563eb,#7c3aed);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:16px}\n"
    + ".top nav{display:flex;gap:2px;margin-left:14px}.top nav a{color:#525252;text-decoration:none;font-size:13.5px;padding:7px 12px;border-radius:9999px}.top nav a:hover{background:#eceef3}.top nav a.on{background:#eff6ff;color:#1d4ed8;font-weight:500}\n"
    + ".who{margin-left:auto;display:flex;align-items:center;gap:10px;font-size:13px;color:#525252}.who a{color:#2563eb;text-decoration:none}.avt{display:inline-flex;width:28px;height:28px;border-radius:50%;background:#dbeafe;color:#1d4ed8;align-items:center;justify-content:center;font-size:11px;font-weight:600}\n"
    + ".pg{padding:16px 24px 60px}.in{max-width:860px;margin:0 auto;display:flex;flex-direction:column;gap:18px}\n"
    + ".hero{background:linear-gradient(135deg,#172554,#1d4ed8 55%,#6d28d9);color:#fff;border-radius:22px;padding:26px 28px;position:relative;overflow:hidden}.hero:after{content:'';position:absolute;right:-60px;top:-80px;width:260px;height:260px;border-radius:50%;background:rgb(255 255 255/.08)}.hero h1{margin:0 0 6px;font-size:24px;font-weight:600;display:flex;align-items:center;gap:10px}.beta{background:rgb(255 255 255/.18);border-radius:9999px;font-size:11px;font-weight:600;padding:3px 10px;letter-spacing:.06em}\n"
    + ".hero p{margin:0;color:#dbeafe;font-size:13.5px;max-width:560px}\n"
    + ".feats{display:flex;gap:8px;margin-top:14px;flex-wrap:wrap}.feat{background:rgb(255 255 255/.12);border-radius:10px;padding:6px 12px;font-size:12px;color:#e0e7ff;display:flex;align-items:center;gap:6px}\n"
    + "#dz{background:#fff;border:2px dashed #c7d2fe;border-radius:20px;padding:34px 20px;text-align:center;transition:.15s;cursor:pointer}#dz:hover,#dz.over{border-color:#2563eb;background:#eff6ff}#dz b{font-size:15px;font-weight:500}#dz p{margin:6px 0 0;color:#737373;font-size:13px}\n"
    + ".card{background:#fff;border:1px solid #e5e7eb;border-radius:18px;overflow:hidden}.card h2{font-size:13px;font-weight:600;color:#737373;margin:0;padding:14px 20px 10px;letter-spacing:.03em;text-transform:uppercase}\n"
    + ".urow{padding:12px 20px;border-top:1px solid #f1f3f6}.urow:first-of-type{border-top:0}.un{display:flex;justify-content:space-between;font-size:13.5px;margin-bottom:7px}.un b{font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.un span{color:#737373;font-size:12px;flex:none;margin-left:10px}\n"
    + ".ubar{height:5px;border-radius:99px;background:#eceef3;overflow:hidden}.ubar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#2563eb,#7c3aed);border-radius:99px;transition:width .25s cubic-bezier(.2,.8,.2,1)}.ubar i.bad{background:#dc2626}.ubar i.done{background:#16a34a}\n"
    + ".frow{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto auto;align-items:center;gap:0 14px;padding:12px 20px;border-top:1px solid #f1f3f6}.frow:first-of-type{border-top:0}.frow:hover{background:#f8f9fb}\n"
    + ".fic{width:34px;height:34px;border-radius:10px;background:#eff6ff;color:#2563eb;display:flex;align-items:center;justify-content:center;flex:none}\n"
    + ".fn{min-width:0}.fn b{display:block;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fn small{color:#737373;font-size:12px}\n"
    + ".fs{color:#525252;font-size:12.5px;white-space:nowrap}.fd{color:#737373;font-size:12.5px;white-space:nowrap}\n"
    + ".acts{display:flex;gap:2px}.ib{width:32px;height:32px;border-radius:8px;color:#525252;display:inline-flex;align-items:center;justify-content:center}.ib:hover{background:#eceef3}.ib.del:hover{color:#dc2626}\n"
    + ".emp{padding:44px 20px;text-align:center;color:#a3a3a3}.emp b{display:block;color:#525252;font-weight:500;margin-bottom:4px}\n"
    + ".note{font-size:12.5px;color:#737373;padding:0 4px}.note b{color:#525252}\n"
    + "#toast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%) translateY(20px);background:#202124;color:#fff;font-size:13px;padding:10px 18px;border-radius:10px;opacity:0;pointer-events:none;transition:.2s;z-index:600}#toast.on{opacity:1;transform:translateX(-50%)}#toast.err{background:#b91c1c}\n"
    + "#pv{position:fixed;inset:0;background:rgba(10,10,14,.78);z-index:700;display:none;align-items:center;justify-content:center;padding:22px}#pv.on{display:flex}#pv .box{background:#fff;border-radius:16px;max-width:min(1080px,94vw);max-height:90vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 64px rgba(0,0,0,.45)}#pv .bar{display:flex;align-items:center;gap:10px;padding:10px 16px;border-bottom:1px solid #eee;font-weight:600;font-size:13.5px}#pv .bar span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#pv .bar button{margin-left:auto;color:#737373;font-size:18px;line-height:1;padding:4px 8px}#pv .bar button:hover{color:#171717}#pv .cnt{overflow:auto;display:flex;align-items:center;justify-content:center;background:#f6f8fc;min-height:220px;min-width:min(680px,82vw)}#pv img,#pv video{max-width:100%;max-height:76vh;display:block}#pv iframe{width:min(960px,86vw);height:74vh;border:0;background:#fff}#pv pre{padding:20px;font:12.5px/1.6 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;word-break:break-word;max-height:74vh;max-width:min(960px,86vw);margin:0;align-self:flex-start}#pv audio{width:min(480px,80vw);padding:44px 24px}#pv .msg{padding:48px;color:#737373;font-size:13px}#pv .msg.err{color:#b91c1c}\n"
    + ".skl{display:inline-block;background:#eceef3;border-radius:4px;animation:pl 1.2s infinite}@keyframes pl{50%{opacity:.5}}\n"
    + ".shm{position:fixed;inset:0;background:rgba(15,18,28,.45);z-index:650;display:none;align-items:center;justify-content:center;padding:22px}.shm.on{display:flex}.shb{background:#fff;border-radius:18px;width:min(440px,94vw);padding:22px;box-shadow:0 24px 64px rgba(0,0,0,.28)}.shb h3{margin:0 0 4px;font-size:16px;font-weight:600}.shb .sub2{color:#737373;font-size:12.5px;margin:0}.shb label{display:block;font-size:12px;font-weight:600;color:#525252;margin:12px 0 5px}.shb select{width:100%;padding:9px 10px;border:1px solid #d5dae3;border-radius:10px;font:inherit;background:#fff;color:#171717}.shb .row{display:flex;gap:10px;margin-top:18px}.shb .btn{flex:1;background:#2563eb;color:#fff;border-radius:10px;padding:10px;font-weight:600}.shb .btn:hover{background:#1d4ed8}.shb .gho{flex:1;border:1px solid #d5dae3;border-radius:10px;padding:10px;font-weight:500;color:#525252}.shb .gho:hover{background:#f3f4f6}.shl{margin-top:14px;background:#f6f8fc;border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px;font-size:12.5px;word-break:break-all;color:#1d4ed8;display:none}.shb .meta{font-size:12px;color:#737373;margin-top:8px}\n"
    + "@media(max-width:700px){.fd,.fs{display:none}.top nav{display:none}}\n";
  const js = String.raw`var $=function(s){return document.querySelector(s)};
var E=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var eapi=function(m,p,b){return fetch('/api/edrive'+p,{method:m,headers:b?{'content-type':'application/json'}:undefined,body:b?JSON.stringify(b):undefined}).then(function(r){return r.json().catch(function(){return {}}).then(function(d){if(!r.ok){var e=new Error(d.error||('Request failed ('+r.status+')'));e.status=r.status;throw e}return d})})};
var sz=function(n){n=+n||0;return n<1024?n+' B':n<1048576?(n<10240?Math.round(n/102.4)/10:Math.round(n/1024))+' KB':n<1073741824?(n/1048576).toFixed(1)+' MB':(n/1073741824).toFixed(2)+' GB'};
var toast=function(m,b){var t=$('#toast');t.textContent=m;t.className=b?'on err':'on';clearTimeout(t._x);t._x=setTimeout(function(){t.className=''},2600)};
function sha(b){return crypto.subtle.digest('SHA-256',b).then(function(d){return new Uint8Array(d)})}
function hex(b){return Array.from(b).map(function(x){return ('0'+x.toString(16)).slice(-2)}).join('')}
function b64(b){var s='';for(var i=0;i<b.length;i++)s+=String.fromCharCode(b[i]);return btoa(s)}
function unb64(s){var d=atob(s),b=new Uint8Array(d.length);for(var i=0;i<d.length;i++)b[i]=d.charCodeAt(i);return b}
function cat(a,b){var o=new Uint8Array(a.length+b.length);o.set(a);o.set(b,a.length);return o}
function seal(key,plain){return sha(cat(key,plain)).then(function(h){var iv=h.slice(0,12);return crypto.subtle.importKey('raw',key,'AES-GCM',false,['encrypt']).then(function(k){return crypto.subtle.encrypt({name:'AES-GCM',iv:iv},k,plain)}).then(function(ct){var out=new Uint8Array(12+ct.byteLength);out.set(iv);out.set(new Uint8Array(ct),12);return out})})}
function unseal(key,blob){return crypto.subtle.importKey('raw',key,'AES-GCM',false,['decrypt']).then(function(k){return crypto.subtle.decrypt({name:'AES-GCM',iv:blob.slice(0,12)},k,blob.slice(12))}).then(function(p){return new Uint8Array(p)})}
var ups=[],files=null,stor=null;
function renderUps(){var el=$('#ups');if(!ups.length){el.style.display='none';el.innerHTML='';return}el.style.display='block';
 el.innerHTML='<h2>Uploads</h2>'+ups.map(function(u){var pct=u.size?Math.min(100,Math.round(u.bytes/u.size*100)):0;
  return '<div class=urow><div class=un><b>'+E(u.name)+'</b><span>'+(u.fail?'failed':u.done>=u.n?'finishing':sz(u.bytes)+' of '+sz(u.size))+'</span></div><div class=ubar><i style="width:'+pct+'%" class="'+(u.fail?'bad':u.done>=u.n?'done':'')+'"></i></div></div>'}).join('')}
function renderFiles(){var el=$('#flist');
 if(files===null){el.innerHTML='<h2>Engine files</h2><div class=emp><span class=skl style="width:180px;height:14px"></span></div>';return}
 var rows=files.map(function(f){return '<div class=frow><div class=fic><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M4 1.5h5.5L13 5v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-12a1 1 0 0 1 1-1z"/><path d="M9.5 1.5V5H13"/></svg></div><div class=fn><b>'+E(f.name)+'</b><small>'+new Date(f.createdAt).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})+' · '+f.chunks+' chunk'+(f.chunks>1?'s':'')+' · encrypted</small></div><span class=fs>'+sz(f.size)+'</span><span class=fd></span><div class=acts><button class=ib data-sh="'+f.id+'" title="Copy secure link"><svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M7 9l2-2M5.5 7.5l-2 2a2.83 2.83 0 0 0 4 4l2-2M10.5 8.5l2-2a2.83 2.83 0 0 0-4-4l-2 2"/></svg></button><button class=ib data-pv="'+f.id+'" title="Preview"><svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></svg></button><button class=ib data-dl="'+f.id+'" title="Download"><svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 2.5v8M4.5 7.5L8 11l3.5-3.5M2.5 13.5h11"/></svg></button><button class="ib del" data-rm="'+f.id+'" title="Delete"><svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2.5 4h11M6.5 4V2.5h3V4M3.5 4l.7 9.5h7.6L12.5 4"/></svg></button></div></div>'}).join('');
 el.innerHTML='<h2>Engine files'+(stor?' · '+sz(stor.used)+' stored':'')+(stor&&stor.health?' · <span style=color:'+(stor.health.ok?'#18794e':'#b91c1c')+'>'+(stor.health.ok?'backend healthy':'backend issue')+(stor.health.checked?' · checked '+new Date(stor.health.checked).toLocaleTimeString():'')+'</span>':'')+'</h2>'+(rows||'<div class=emp><b>Nothing here yet</b>Drop a file above to try the engine.</div>')}
function load(){eapi('GET','/files').then(function(d){files=d.files||[];stor=d.storage;renderFiles()}).catch(function(e){files=[];stor=null;renderFiles();toast(e.message,1)})}
function uploadFile(file){
 var key=crypto.getRandomValues(new Uint8Array(32));
 eapi('POST','/start',{name:file.name,size:file.size,mime:file.type||'application/octet-stream'}).then(function(st){
  var id=st.id,chunk=st.chunk,n=st.chunks,up={id:id,name:file.name,size:file.size,bytes:0,done:0,n:n,fail:false};ups.push(up);renderUps();
  return eapi('GET','/status?id='+id).catch(function(){return {uploaded:{}}}).then(function(s){
   var have=s.uploaded||{},idx=[],i;
   for(i=0;i<n;i++)if(!have[i])idx.push(i);
   up.done=n-idx.length;up.bytes=Math.min(up.done*chunk,file.size);renderUps();
   var cur=0,err=null;
   function worker(){if(cur>=idx.length||err)return Promise.resolve();
    var i2=idx[cur++];
    return file.slice(i2*chunk,Math.min((i2+1)*chunk,file.size)).arrayBuffer().then(function(ab){return seal(key,new Uint8Array(ab))}).then(function(blob){
     return sha(blob).then(function(dg){var h=hex(dg);
      var tries=0;
      function attempt(){return fetch('/api/edrive/chunk?id='+id+'&n='+i2+'&h='+h,{method:'PUT',headers:{'content-type':'application/octet-stream'},body:blob}).then(function(r){return r.json().catch(function(){return {}}).then(function(d){
        if(!r.ok)throw new Error(d.error||('chunk failed ('+r.status+')'));
        up.done++;up.bytes=Math.min(up.done*chunk,file.size);renderUps();
       })}).catch(function(e){tries++;if(tries>=3){err=e;up.fail=true;renderUps();toast('Upload failed: '+e.message,1);throw err}return new Promise(function(s2){setTimeout(s2,800*tries)}).then(attempt)})}
      return attempt()})}).then(worker)}
   var ws=[];for(var w=0;w<3;w++)ws.push(worker());
   return Promise.all(ws).then(function(){
    return eapi('POST','/complete',{id:id,key:b64(key)}).then(function(){up.bytes=up.size;up.done=n;renderUps();toast('Uploaded '+file.name);
     setTimeout(function(){ups=ups.filter(function(u){return u!==up});renderUps()},2500);load()})
   }).catch(function(){});
  })
 }).catch(function(e){toast(e.message,1)})}
function grab(id,prog){return eapi('GET','/file?id='+id).then(function(m){
 var key=unb64(m.key),parts=[],i=0;
 function next(){if(i>=m.chunks.length)return {m:m,parts:parts};
  var n2=m.chunks[i].n;
  return fetch('/api/edrive/chunk?id='+id+'&n='+n2).then(function(r){if(!r.ok)throw new Error('chunk '+n2+' failed');return r.arrayBuffer()}).then(function(ab){return unseal(key,new Uint8Array(ab))}).then(function(p){parts.push(p);i++;if(prog)prog(i/m.chunks.length);return next()})}
 return next()})}
function dl(id){toast('Preparing download');
 grab(id).then(function(r){
  var out=new Blob(r.parts,{type:r.m.contentType||'application/octet-stream'});
  var a=document.createElement('a');a.href=URL.createObjectURL(out);a.download=r.m.name;document.body.appendChild(a);a.click();a.remove();
  setTimeout(function(){URL.revokeObjectURL(a.href)},5000);toast('Downloaded '+r.m.name)}).catch(function(e){toast(e.message,1)})}
var pvUrl=null;
function pvClose(){var p=$('#pv');if(!p)return;p.className='';$('#pv .cnt').innerHTML='';if(pvUrl){URL.revokeObjectURL(pvUrl);pvUrl=null}}
function pv(id){var f=null;for(var k=0;k<files.length;k++)if(files[k].id===id)f=files[k];if(!f)return;
 var mt=String(f.contentType||'').toLowerCase();
 var kind=mt.indexOf('image/')===0?'img':mt.indexOf('video/')===0?'vid':mt.indexOf('audio/')===0?'aud':mt==='application/pdf'?'pdf':(mt.indexOf('text/')===0||mt==='application/json'||mt==='application/javascript'||mt==='application/xml'||mt==='')?'txt':'';
 if(!kind){toast('No preview for this file type - download instead',1);return}
 if((kind==='vid'||kind==='aud')&&swOk&&navigator.serviceWorker.controller){pvStream(id,f,kind);return}
 if(kind==='txt'&&f.size>4194304){toast('Text preview is limited to 4 MB - download instead',1);return}
 if(kind!=='txt'&&f.size>100663296){toast('Preview is limited to 96 MB - download instead',1);return}
 $('#pvname').textContent=f.name;$('#pv').className='on';
 var c=$('#pv .cnt');c.innerHTML='<div class=msg id=pvmsg>Decrypting 0%</div>';
 grab(id,function(p){var g=$('#pvmsg');if(g)g.textContent='Decrypting '+Math.round(p*100)+'%'}).then(function(r){
  var blob=new Blob(r.parts,{type:r.m.contentType||'application/octet-stream'});
  var url=URL.createObjectURL(blob);pvUrl=url;c.innerHTML='';
  var el;
  if(kind==='img'){el=document.createElement('img');el.src=url;el.alt=r.m.name}
  else if(kind==='vid'){el=document.createElement('video');el.src=url;el.controls=true;el.autoplay=true}
  else if(kind==='aud'){el=document.createElement('audio');el.src=url;el.controls=true;el.autoplay=true}
  else if(kind==='pdf'){el=document.createElement('iframe');el.src=url}
  else{el=document.createElement('pre');c.appendChild(el);return blob.text().then(function(t){el.textContent=t})}
  c.appendChild(el)}).catch(function(e){c.innerHTML='';var d2=document.createElement('div');d2.className='msg err';d2.textContent=e.message;c.appendChild(d2)})}
var swOk='serviceWorker' in navigator;
if(swOk)navigator.serviceWorker.register('/drive/engine/sw.js',{scope:'/drive/engine/'}).catch(function(){});
function pvStream(id,f,kind){
 $('#pvname').textContent=f.name;$('#pv').className='on';
 var c=$('#pv .cnt');c.innerHTML='<div class=msg>Starting encrypted stream&#x2026;</div>';
 eapi('GET','/file?id='+id).then(function(m){
  var lens=m.chunks.map(function(x){return x.len-28});
  function go(){var w=navigator.serviceWorker.controller;if(!w)throw new Error('stream worker is not ready - close and reopen the preview');
   w.postMessage({type:'ed-key',id:m.id,key:m.key,lens:lens,size:m.size,mime:m.contentType});
   c.innerHTML='';var el=document.createElement(kind==='vid'?'video':'audio');el.src='/drive/engine/stream/'+m.id;el.controls=true;el.autoplay=true;c.appendChild(el)}
  navigator.serviceWorker.ready.then(go).catch(function(e){c.innerHTML='';var d2=document.createElement('div');d2.className='msg err';d2.textContent=e.message;c.appendChild(d2)})
 }).catch(function(e){c.innerHTML='';var d2=document.createElement('div');d2.className='msg err';d2.textContent=e.message;c.appendChild(d2)})}
var shmId='';
function sh(id){shmId=id;$('#shl').style.display='none';$('#shmeta').style.display='none';$('#shgo').style.display='';$('#shcancel').textContent='Cancel';$('#shm').classList.add('on')}
$('#shcancel').onclick=function(){$('#shm').classList.remove('on')};
$('#shm').addEventListener('click',function(e){if(e.target&&e.target.id==='shm')$('#shm').classList.remove('on')});
$('#shgo').onclick=function(){var b=$('#shgo');b.disabled=true;
 eapi('GET','/file?id='+shmId).then(function(m){return eapi('POST','/share',{id:shmId,expiresIn:+$('#shexp').value,maxDl:+$('#shmax').value}).then(function(r){
  var link=location.origin+'/drive/engine/s#'+r.token+'.'+m.key;
  var box=$('#shl');box.textContent=link;box.style.display='block';
  var bits=[];if(r.expires)bits.push('Expires '+new Date(r.expires).toLocaleString());else bits.push('Never expires');
  bits.push(r.maxDl?('Up to '+r.maxDl+' download'+(r.maxDl>1?'s':'')):'Unlimited downloads');
  var mt=$('#shmeta');mt.textContent=bits.join(' · ');mt.style.display='block';
  b.style.display='none';$('#shcancel').textContent='Done';
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(link).then(function(){toast('Secure link copied - the key is only in the link')},function(){});
 })}).catch(function(e){toast(e.message,1)}).finally(function(){b.disabled=false})};
document.addEventListener('keydown',function(e){if(e.key==='Escape')pvClose()});
document.addEventListener('click',function(e){
 if(e.target&&e.target.id==='pv'){pvClose();return}
 var cx=e.target.closest('[data-pvx]');if(cx){pvClose();return}
 var g=e.target.closest('[data-sh]');if(g){sh(g.getAttribute('data-sh'));return}
 var v=e.target.closest('[data-pv]');if(v){pv(v.getAttribute('data-pv'));return}
 var d=e.target.closest('[data-dl]');if(d){dl(d.getAttribute('data-dl'));return}
 var r=e.target.closest('[data-rm]');if(r){var id=r.getAttribute('data-rm');
  if(confirm('Delete this file forever? Its encrypted chunks are removed from the backend.'))eapi('DELETE','/file?id='+id).then(function(){toast('Deleted');load()}).catch(function(e2){toast(e2.message,1)});return}
});
var dz=$('#dz'),fi=$('#fi');
dz.addEventListener('click',function(){fi.click()});
fi.addEventListener('change',function(){Array.from(fi.files).forEach(uploadFile);fi.value=''});
['dragover','dragleave','drop'].forEach(function(ev){document.addEventListener(ev,function(e){e.preventDefault();dz.classList.toggle('over',ev==='dragover');
 if(ev==='drop'&&e.dataTransfer&&e.dataTransfer.files.length)Array.from(e.dataTransfer.files).forEach(uploadFile)})});
load();`;
  return H('<!doctype html><html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Engine · Mynd Drive</title><link rel=icon href="data:,"><style>' + css + '</style></head><body>'
    + '<div class=top><a class=brand href="/"><span class=mlogo>M</span><b>Mynd Drive</b></a>'
    + '<nav><a href="/drive">Files</a><a href="/drive?view=shared">Shared</a><a class=on href="/drive/engine">Engine</a></nav>'
    + '<div class=who><span class=avt>' + ini + '</span><span>' + esc(me.email || '') + '</span><a href="/logout">Sign out</a></div></div>'
    + '<div class=pg><div class=in>'
    + '<div class=hero><h1>Drive Engine <span class=beta>BETA</span></h1>'
    + '<p>Every file is encrypted in your browser with AES-256-GCM, split into 8 MB chunks, and stored on an independent backend. The backend only ever sees ciphertext.</p>'
    + '<div class=feats><span class=feat>AES-256-GCM</span><span class=feat>8 MB chunks</span><span class=feat>Resumable</span><span class=feat>Integrity-checked</span><span class=feat>Off-cloud backend</span><span class=feat>Streaming preview</span><span class=feat>Secure links</span></div></div>'
    + '<div id=dz><b>Drop files here, or click to choose</b><p>Uploads run in parallel and resume where they left off. Up to 4 GB per file.</p></div>'
    + '<input type=file id=fi multiple hidden>'
    + '<div class=card id=ups style="display:none"></div>'
    + '<div class=card id=flist></div>'
    + '<p class=note><b>How it works:</b> encryption happens on this page before anything is sent. Chunks travel over TLS and are stored encrypted; each one is verified by hash on the way in and out. The file key is itself wrapped by your Mynd ID, so the storage database never holds a usable key. Engine storage is pooled free storage, separate from your 250 MB Drive quota.</p>'
    + '</div></div><div class=shm id=shm><div class=shb><h3>Share a secure link</h3><p class=sub2>Anyone with the link can decrypt and download this file. The key is inside the link, after #.</p>'
    + '<label for=shexp>Link expires</label><select id=shexp><option value="3600">In 1 hour</option><option value="86400">In 24 hours</option><option value="604800" selected>In 7 days</option><option value="2592000">In 30 days</option><option value="0">Never</option></select>'
    + '<label for=shmax>Download limit</label><select id=shmax><option value="0" selected>Unlimited</option><option value="1">1 download</option><option value="5">5 downloads</option><option value="10">10 downloads</option><option value="25">25 downloads</option><option value="100">100 downloads</option></select>'
    + '<div class=row><button class=gho id=shcancel>Cancel</button><button class=btn id=shgo>Create link</button></div>'
    + '<div class=shl id=shl></div><div class=meta id=shmeta style="display:none"></div></div></div>'
    + '<div id=pv><div class=box><div class=bar><span id=pvname></span><button data-pvx=1 title=Close aria-label=Close>&#x2715;</button></div><div class=cnt></div></div></div><div id=toast></div><script>' + js + '</scr' + 'ipt></body></html>', 200, {'content-security-policy': CSPENG});
}

function driveSharePage() {
  const css = "*{box-sizing:border-box}body{margin:0;background:#f6f8fc;color:#171717;font:14px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}button{font:inherit;cursor:pointer}\n"
    + ".top{display:flex;align-items:center;gap:10px;padding:12px 24px}.top a.brand{display:flex;align-items:center;gap:10px;text-decoration:none;color:#171717}.mlogo{width:30px;height:30px;border-radius:9px;background:linear-gradient(135deg,#2563eb,#7c3aed);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:16px}\n"
    + ".pg{display:flex;justify-content:center;padding:34px 20px}.in{width:min(680px,100%)}\n"
    + ".hero{background:linear-gradient(135deg,#172554,#1d4ed8 55%,#6d28d9);color:#fff;border-radius:22px;padding:26px 28px;position:relative;overflow:hidden;margin-bottom:18px}.hero:after{content:'';position:absolute;right:-70px;top:-70px;width:230px;height:230px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.16),transparent 70%)}\n"
    + ".hero h1{margin:0 0 6px;font-size:24px;font-weight:700;letter-spacing:-.02em}.hero p{margin:0;color:#dbeafe;font-size:13.5px;max-width:560px}\n"
    + ".feats{display:flex;gap:8px;margin-top:14px;flex-wrap:wrap}.feat{background:rgb(255 255 255/.12);border-radius:10px;padding:6px 12px;font-size:12px;color:#e0e7ff}\n"
    + ".card{background:#fff;border:1px solid #e5e7eb;border-radius:18px;padding:22px;box-shadow:0 1px 3px rgba(23,23,23,.04)}\n"
    + ".fc{display:flex;align-items:center;gap:12px;margin-bottom:16px}.fic{width:38px;height:38px;border-radius:10px;background:#eff6ff;color:#1d4ed8;display:flex;align-items:center;justify-content:center;flex:none}\n"
    + ".fn b{display:block;font-size:15px;word-break:break-all}.fn small{color:#737373;font-size:12px}\n"
    + ".btn{display:inline-block;background:#2563eb;color:#fff;border:0;border-radius:10px;padding:10px 20px;font-weight:600;font-size:14px;transition:background .15s}.btn:hover{background:#1d4ed8}\n"
    + ".ubar{height:6px;background:#eceef3;border-radius:9999px;overflow:hidden;margin-top:16px}.ubar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#2563eb,#7c3aed);transition:width .2s;border-radius:9999px}\n"
    + ".emp{color:#a3a3a3;text-align:center;padding:14px 0}.errx{color:#b91c1c;padding:8px 0;font-size:13.5px}.ok{color:#18794e;font-size:13px;margin:12px 0 0}\n"
    + ".ply{display:block;margin:0 auto 16px;max-width:100%;max-height:52vh;border-radius:12px;background:#0b1020}audio.ply{width:100%;background:none}\n"
    + ".foot{text-align:center;color:#a3a3a3;font-size:12px;margin-top:22px}.foot a{color:#2563eb;text-decoration:none}\n";
  const js = String.raw`var $=function(s){return document.querySelector(s)};
var E=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var sz=function(n){n=+n||0;return n<1024?n+' B':n<1048576?(n<10240?Math.round(n/102.4)/10:Math.round(n/1024))+' KB':n<1073741824?(n/1048576).toFixed(1)+' MB':(n/1073741824).toFixed(2)+' GB'};
function sha(b){return crypto.subtle.digest('SHA-256',b).then(function(d){return new Uint8Array(d)})}
function unb64(s){var d=atob(s),b=new Uint8Array(d.length);for(var i=0;i<d.length;i++)b[i]=d.charCodeAt(i);return b}
function cat(a,b){var o=new Uint8Array(a.length+b.length);o.set(a);o.set(b,a.length);return o}
function unseal(key,blob){return crypto.subtle.importKey('raw',key,'AES-GCM',false,['decrypt']).then(function(k){return crypto.subtle.decrypt({name:'AES-GCM',iv:blob.slice(0,12)},k,blob.slice(12))}).then(function(p){return new Uint8Array(p)})}
var m=null,token='';
function fail(t){$('#st').innerHTML='<div class=errx>'+E(t)+'</div>'}
var h=location.hash.slice(1),dot=h.indexOf('.');
if(dot<10){fail('This link is incomplete. Ask the sender for the full link, including the part after #.')}
else{
 token=h.slice(0,dot);
 var keyb=h.slice(dot+1);
 fetch('/api/edrive/s/'+token).then(function(r){return r.json().then(function(d){if(!r.ok)throw new Error(d.error||'This link is not available');return d})}).then(function(d){
  m=d;
  var meta=[];
  if(d.expires){var left=d.expires-Date.now();if(left<86400000){var hh=Math.max(1,Math.round(left/3600000));meta.push('Expires in '+hh+' hour'+(hh>1?'s':''))}else{var dd=Math.round(left/86400000);meta.push('Expires in '+dd+' day'+(dd>1?'s':''))}}
  if(d.maxDl)meta.push((d.maxDl-(d.dls||0))+' of '+d.maxDl+' downloads left');
  $('#st').innerHTML='<div class=fc><div class=fic><svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M4 1.5h5.5L13 5v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-12a1 1 0 0 1 1-1z"/><path d="M9.5 1.5V5H13"/></svg></div><div class=fn><b>'+E(d.name)+'</b><small>'+sz(d.size)+' · '+d.chunks.length+' chunk'+(d.chunks.length>1?'s':'')+' · end-to-end encrypted'+(meta.length?' · '+E(meta.join(' · ')):'')+'</small></div></div><button class=btn id=go>Decrypt and download</button><div class=ubar id=ub style="display:none"><i id=ubi></i></div>';
  $('#go').onclick=function(){start(keyb)};
  var mt2=String(d.contentType||'').toLowerCase();
  if((mt2.indexOf('video/')===0||mt2.indexOf('audio/')===0)&&'serviceWorker' in navigator){
   navigator.serviceWorker.register('/drive/engine/sw.js',{scope:'/drive/engine/'}).then(function(){return navigator.serviceWorker.ready}).then(function(reg){
    var started=false;
    function startPly(w){if(!w||started)return;started=true;
     var lens=d.chunks.map(function(x){return x.len-28});
     w.postMessage({type:'ed-key',id:'s/'+token,key:keyb,lens:lens,size:d.size,mime:d.contentType});
     var el=document.createElement(mt2.indexOf('video/')===0?'video':'audio');
     el.className='ply';el.controls=true;el.src='/drive/engine/stream/s/'+token;
     $('#st').insertBefore(el,$('#st').firstChild)}
    startPly(navigator.serviceWorker.controller);
    if(!started)navigator.serviceWorker.addEventListener('controllerchange',function(){startPly(navigator.serviceWorker.controller)});
   }).catch(function(){})}
 }).catch(function(e){fail(e.message)});
}
function start(keyb){
 var key;try{key=unb64(keyb)}catch(e){fail('The key in this link is damaged.');return}
 $('#go').style.display='none';$('#ub').style.display='block';
 var parts=[],i=0;
 function next(){if(i>=m.chunks.length){
   var out=new Blob(parts,{type:m.contentType||'application/octet-stream'});
   var a=document.createElement('a');a.href=URL.createObjectURL(out);a.download=m.name;document.body.appendChild(a);a.click();a.remove();
   setTimeout(function(){URL.revokeObjectURL(a.href)},5000);
   fetch('/api/edrive/s/'+token+'/done',{method:'POST'}).then(function(r){return r.json().catch(function(){return{}})}).then(function(x){
    var msg='Decrypted and saved. The key never left your browser.';
    if(x&&x.maxDl&&x.dls>=x.maxDl)msg+=' That was the last download this link allows.';
    $('#st').insertAdjacentHTML('beforeend','<p class=ok>'+E(msg)+'</p>')});return}
  var n2=m.chunks[i].n;
  fetch('/api/edrive/s/'+token+'/chunk?n='+n2).then(function(r){if(!r.ok)throw new Error('chunk '+n2+' failed');return r.arrayBuffer()}).then(function(ab){return unseal(key,new Uint8Array(ab))}).then(function(p){parts.push(p);i++;$('#ubi').style.width=Math.round(i/m.chunks.length*100)+'%';return next()}).catch(function(e){fail(e.message)})}
 next()}`;
  return H('<!doctype html><html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Secure file · Mynd Drive</title><link rel=icon href="data:,"><style>' + css + '</style></head><body>'
    + '<div class=top><a class=brand href="/"><span class=mlogo>M</span><b>Mynd Drive</b></a></div>'
    + '<div class=pg><div class=in><div class=hero><h1>Secure file</h1><p>This file was shared end-to-end encrypted. The key sits in the part of your link after #, which browsers never send to any server.</p>'
    + '<div class=feats><span class=feat>AES-256-GCM</span><span class=feat>Key stays in your link</span><span class=feat>No account needed</span></div></div>'
    + '<div class=card id=st><div class=emp>Checking the link&#x2026;</div></div>'
    + '<div class=foot>Shared via <a href="/">Mynd Drive</a> Engine</div>'
    + '</div></div><script>' + js + '</scr' + 'ipt></body></html>');
}

export default {
  async email(message, env) { await inbound(message, env); },
  async fetch(req, env, ctx) {
    const url = new URL(req.url), p = url.pathname;
    await init(env);
    if (p === '/.well-known/caldav' || p === '/.well-known/carddav') return Response.redirect(url.origin + '/dav/', 301);
    if (p === '/dav' || p.startsWith('/dav/')) return dav(req, env, url);
    if (p === '/login') return login(req, env, url);
    if (p === '/callback') return callback(req, env, url);
    if (p === '/logout') { const t = cookie(req, 'mynd_apps'); if (t) await env.DB.prepare('DELETE FROM sessions WHERE h=?').bind(await sha(t)).run(); return new Response(null, {status:302, headers:{location:'/', 'set-cookie':'mynd_apps=; Path=/; Max-Age=0; Secure; HttpOnly'}}); }
    if (p.startsWith('/api/drive/public/')) return drivePublic2(req, env, url);
    if (p.startsWith('/d/') || p.startsWith('/api/d/')) { const dn = await drivePublicPage2(req, env, url); if (dn) return dn; const dr = await drivePublic(req, env, url); if (dr) return dr; }
    if (p.startsWith('/book/') || p.startsWith('/api/book/') || p.startsWith('/c/') || p.startsWith('/api/public/booking')) { const br = await bookingPublic(req, env, url); if (br) return br; }
    if (p === '/drive/engine/sw.js') return new Response(ED_SW, { headers: { 'content-type': 'text/javascript;charset=utf-8', 'cache-control': 'no-store', 'service-worker-allowed': '/drive/engine/' } });
    if (url.pathname.startsWith('/api/edrive/s/')) return edriveSharePublic(req, env, url);
    if (p === '/drive/engine/s') return driveSharePage();
    let me = await session(req, env);
    if (!me && p === '/api/mail' && /^Bearer /i.test(req.headers.get('authorization') || '')) {
      try { const ur = await fetch(ISS + '/userinfo', {headers:{authorization:req.headers.get('authorization')}}); const u = ur.ok ? await ur.json() : null; if (u && u.sub) me = {sub:u.sub, email:u.email || '', name:u.name || u.email || ''}; } catch (e) {}
    }
    if (!me && p.startsWith('/api/mail/') && /^Bearer /i.test(req.headers.get('authorization') || '')) {
      try { const ur = await fetch(ISS + '/userinfo', {headers:{authorization:req.headers.get('authorization')}}); const u = ur.ok ? await ur.json() : null; if (u && u.sub) me = {sub:u.sub, email:u.email || '', name:u.name || u.email || ''}; } catch (e) {}
    }
    if (p === '/contacts') return me ? contactsPage(me) : Response.redirect(url.origin + '/login?back=/contacts', 302);
    if (p === '/drive') return me ? drivePage(me) : Response.redirect(url.origin + '/login?back=/drive', 302);
    if (p === '/drive/engine') return Response.redirect(url.origin + '/drive/engine/', 301);
    if (p === '/drive/engine/') return me ? driveEnginePage(me) : Response.redirect(url.origin + '/login?back=/drive/engine/', 302);
    if (p === '/booking') return me ? bookingPage(me, '') : Response.redirect(url.origin + '/login?back=/booking', 302);
    if (p === '/notes') return me ? notesPage(me) : Response.redirect(url.origin + '/login?back=/notes', 302);
    if (p === '/sheets') return me ? sheetsPage(me) : Response.redirect(url.origin + '/login?back=/sheets', 302);
    if (p === '/sheet') return me ? sheetEditPage(me) : Response.redirect(url.origin + '/login?back=/sheets', 302);
    if (p === '/mail/settings') return me ? mailSettingsPage(me) : Response.redirect(url.origin + '/login?back=/mail/settings', 302);
    if (p === '/mail/rules') return Response.redirect(url.origin + '/mail/settings#rules', 302);
    if (p === '/mail/import') return Response.redirect(url.origin + '/mail/settings#import', 302);
    if (p === '/mail/ui') {
      const v = url.searchParams.get('v') === 'redakt' ? 'redakt' : 'mynd';
      return new Response(null, {status: 302, headers: {location: v === 'redakt' ? 'https://mynd-mail-v2.pages.dev/api/auth/mynd' : url.origin + '/mail?ui=mynd', 'set-cookie': 'mynd_ui=' + v + '; Path=/; Max-Age=31536000; Secure; SameSite=Lax', 'cache-control': 'no-store'}});
    }
    if (p === '/mail' && me && /(?:^|;\s*)mynd_ui=redakt(?:;|$)/.test(req.headers.get('cookie') || '') && url.searchParams.get('ui') !== 'mynd') return Response.redirect('https://mynd-mail-v2.pages.dev/api/auth/mynd', 302);
    if (p === '/mail') return me ? mailPage2(me) : Response.redirect(url.origin + '/login?back=/mail', 302);
    if (p === '/api/calendar/feed') return calFeed(env, url);
    if (p.startsWith('/api/')) {
      if (!me) return J({error:'sign in'}, 401);
      if (req.method !== 'GET') { const o = req.headers.get('origin'); if (o && o !== url.origin) return J({error:'blocked'}, 403); }
      if (url.pathname.startsWith('/api/drive')) return driveApi2(req, env, url, me);
      if (url.pathname.startsWith('/api/edrive')) return edriveApi(req, env, url, me, ctx);
      if (url.pathname.startsWith('/api/booking')) return bookingApi(req, env, url, me);
      if (url.pathname.startsWith('/api/messages')) return messagesApi(req, env, url, me);
      if (url.pathname.startsWith('/api/folders')) return foldersApi(req, env, url, me);
      if (url.pathname.startsWith('/api/drafts')) return draftsApi(req, env, url, me);
      if (url.pathname.startsWith('/api/templates')) return templatesApi(req, env, url, me);
      if (url.pathname === '/api/export/messages') return mailApi(req, env, new URL('/api/mail/export', url.origin), me);
      if (url.pathname.startsWith('/api/mail')) return mailApi(req, env, url, me);
      if (url.pathname.startsWith('/api/notes')) return notesApi(req, env, url, me);
      if (url.pathname === '/api/search') return searchApi(env, url, me);
      return api(req, env, url, me);
    }
    if (p === '/') return me ? app(me) : landing();
    return H('<p>Not found. <a href="/">Home</a></p>', 404);
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(reminderSweep(env)); ctx.waitUntil(mailSweep(env)); ctx.waitUntil(edHealthSweep(env)); }
};
