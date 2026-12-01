const ISS = 'https://id.mynd.web.id';
const CLIENT = 'mynd-apps';
const enc = new TextEncoder();
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const rnd = n => b64u(crypto.getRandomValues(new Uint8Array(n)));
const sha = async s => b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const J = (o, s = 200) => new Response(JSON.stringify(o), {status:s, headers:{'content-type':'application/json','cache-control':'no-store'}});
const SEC = {'x-content-type-options':'nosniff','referrer-policy':'same-origin','x-frame-options':'DENY','content-security-policy':"default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'"};
const H = (body, s = 200, extra) => new Response(body, {status:s, headers:{'content-type':'text/html;charset=utf-8','cache-control':'no-store', ...SEC, ...(extra || {})}});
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
  return new Response(null, {status:302, headers:{location:d.back.startsWith('/') ? d.back : '/', 'set-cookie':`mynd_apps=${tok}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=1209600`}});
}
// Recurring events: rrule column holds the RRULE value (no prefix), e.g. FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261231T235959Z.
// Supported: FREQ DAILY/WEEKLY/MONTHLY/YEARLY, INTERVAL (1-99), BYDAY (weekly), COUNT, UNTIL. Occurrence edits apply to the whole series.
const WD = {SU:0,MO:1,TU:2,WE:3,TH:4,FR:5,SA:6};
function rruleParse(s) {
  const o = {}; String(s || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim().toUpperCase()] = p.slice(i + 1).trim().toUpperCase(); });
  if (!/^(DAILY|WEEKLY|MONTHLY|YEARLY)$/.test(o.FREQ || '')) return null;
  o.INTERVAL = Math.max(1, Math.min(99, parseInt(o.INTERVAL) || 1));
  if (o.COUNT) o.COUNT = Math.min(parseInt(o.COUNT) || 0, 2000);
  if (o.UNTIL) { let u = o.UNTIL; const m = u.match(/^(\d{4})(\d{2})(\d{2})(T(\d{2})(\d{2})(\d{2})Z?)?$/); if (m) u = m[1] + '-' + m[2] + '-' + m[3] + (m[4] ? 'T' + m[5] + ':' + m[6] + ':' + m[7] + 'Z' : 'T23:59:59Z'); const ms = Date.parse(u); o.UNTILMS = isNaN(ms) ? null : ms; }
  return o;
}
function* rruleGen(s0, r) {
  const st = new Date(s0), y0 = st.getUTCFullYear(), mo0 = st.getUTCMonth(), d0 = st.getUTCDate(), tod = s0 - Date.UTC(y0, mo0, d0);
  if (r.FREQ === 'DAILY') { for (let i = 0; ; i += r.INTERVAL) yield Date.UTC(y0, mo0, d0 + i) + tod; }
  else if (r.FREQ === 'WEEKLY') {
    let days = String(r.BYDAY || '').split(',').map(x => WD[x.trim()]).filter(x => x != null);
    if (!days.length) days = [st.getUTCDay()];
    days.sort((a, b) => a - b);
    const sun0 = Date.UTC(y0, mo0, d0 - st.getUTCDay());
    for (let w = 0; ; w += r.INTERVAL) for (const dw of days) { const t = sun0 + (w * 7 + dw) * 864e5 + tod; if (t >= s0) yield t; }
  } else if (r.FREQ === 'MONTHLY') { for (let i = 0; ; i += r.INTERVAL) { const m = mo0 + i, t = Date.UTC(y0 + Math.floor(m / 12), ((m % 12) + 12) % 12, d0) + tod; if (new Date(t - tod).getUTCDate() === d0) yield t; } }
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
function expandEv(e, fromMs, toMs, cap = 400) {
  const s0 = z2u(e.start, e.tz), dur = (e.end ? z2u(e.end, e.tz) : s0) - s0;
  if (isNaN(s0)) return [];
  const r = rruleParse(e.rrule);
  if (!r) return (s0 < toMs && s0 + dur > fromMs) ? [{start: s0, end: s0 + dur}] : [];
  const out = []; let n = 0;
  for (const t of rruleGen(s0, r)) {
    if (t >= toMs) break;
    n++;
    if (r.COUNT && n > r.COUNT) break;
    if (r.UNTILMS != null && t > r.UNTILMS) break;
    if (t + dur > fromMs) { out.push({start: t, end: t + dur}); if (out.length >= cap) break; }
  }
  return out;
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
  const rs = (await env.DB.prepare('SELECT * FROM events WHERE remind > 0 LIMIT 500').all()).results;
  for (const e of rs) {
    try {
      const mm = await env.DB.prepare('SELECT handle FROM mailbox WHERE sub=?').bind(e.sub).first();
      if (!mm) continue;
      for (const o of expandEv(e, now - 60000, now + (Math.min(e.remind, 1440) + 20) * 60000, 50)) {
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
const T = {events:['title','start','end','allday','place','notes','color','rrule','attendees','remind','reminded','tz'], contacts:['name','email','phone','org','notes'], tasks:['title','due','done','notes']};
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
  if (!T[kind]) return J({error:'not found'}, 404);
  const cols = T[kind], M = req.method;
  if (M === 'GET') {
    let rs;
    if (kind === 'events' && url.searchParams.get('from')) {
      const fromMs = Date.parse(url.searchParams.get('from')), toMs = Date.parse(String(url.searchParams.get('to')).replace(/T99$/, 'T23:59:59'));
      if (isNaN(fromMs) || isNaN(toMs)) return J({error: 'bad range'}, 400);
      const plain = (await env.DB.prepare("SELECT * FROM events WHERE sub=? AND (rrule IS NULL OR rrule='') AND start<? AND (end>=? OR end IS NULL OR end='') ORDER BY start").bind(me.sub, url.searchParams.get('to'), url.searchParams.get('from')).all()).results;
      const masters = (await env.DB.prepare("SELECT * FROM events WHERE sub=? AND rrule IS NOT NULL AND rrule!='' ORDER BY start LIMIT 500").bind(me.sub).all()).results;
      const occ = [];
      for (const e of masters) for (const o of expandEv(e, fromMs, toMs)) occ.push({...e, start: u2z(o.start, e.tz), end: e.end ? u2z(o.end, e.tz) : e.end});
      rs = {results: plain.concat(occ).sort((a, b) => String(a.start).localeCompare(String(b.start)))};
    }
    else rs = await env.DB.prepare(`SELECT * FROM ${kind} WHERE sub=? ORDER BY ${kind === 'events' ? 'start' : kind === 'contacts' ? 'name COLLATE NOCASE' : 'done, due IS NULL, due'} LIMIT 2000`).bind(me.sub).all();
    return J(rs.results);
  }
  if (M === 'POST' || M === 'PUT') {
    const b = await req.json().catch(() => null); if (!b) return J({error:'bad json'}, 400);
    if (kind === 'events' && b.attendees != null) b.attendees = normAtt(b.attendees).join(',');
    const v = cols.map(c => c === 'allday' || c === 'done' ? (b[c] ? 1 : 0) : c === 'remind' ? Math.max(0, Math.min(10080, parseInt(b[c]) || 0)) : c === 'tz' ? (TZRE.test(String(b[c] || '')) ? String(b[c]) : '') : String(b[c] ?? '').slice(0, 2000));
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
const RM_OPTS='sel|=No reminder|5=5 minutes before|10=10 minutes before|15=15 minutes before|30=30 minutes before|60=1 hour before|120=2 hours before|1440=1 day before|2880=2 days before|10080=1 week before';
const CLR_OPTS='sel|=Default color|#2563eb=Blue|#7c3aed=Purple|#db2777=Pink|#dc2626=Red|#ea580c=Orange|#d97706=Amber|#16a34a=Green|#0d9488=Teal';
const VSW='<span class=vsw><button id=vd>Day</button><button id=vw>Week</button><button id=vm>Month</button></span>';
function setCv(t){if(cv=='month'){wk=new Date(cur)}else{cur=new Date(wk);cur.setDate(1)}cv=t;try{localStorage.setItem('mynd.calendar.view',t)}catch(e){}draw()}
function bindVsw(v){v.querySelector('#vd').classList.toggle('on',cv=='day');v.querySelector('#vw').classList.toggle('on',cv=='week');v.querySelector('#vm').classList.toggle('on',cv=='month');v.querySelector('#vd').onclick=()=>setCv('day');v.querySelector('#vw').onclick=()=>setCv('week');v.querySelector('#vm').onclick=()=>setCv('month')}
async function drawGrid(){const v=$('#v');const one=cv=='day';const ws=new Date(wk);ws.setHours(0,0,0,0);if(!one)ws.setDate(ws.getDate()-ws.getDay());const we=new Date(ws);we.setDate(we.getDate()+(one?1:7));
 const ev=await api('GET','events?from='+ymd(ws)+'&to='+encodeURIComponent(ymd(we)+'T99'));window._ev=ev;const H0=0,H1=24,PX=48,days=[];for(let i=0;i<(one?1:7);i++){const d=new Date(ws);d.setDate(ws.getDate()+i);days.push(d)}
 const last=days[days.length-1];const title=one?ws.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'}):ws.toLocaleDateString(undefined,{month:'long',day:'numeric'})+' to '+last.toLocaleDateString(undefined,{month:'long',day:'numeric',year:'numeric'});
 const col=e=>e.color&&/^#[0-9a-f]{6}$/i.test(e.color)?e.color:'var(--p)';
 let h='<div class=bar><h2>'+title+'</h2><button class=gb id=pv>&lsaquo;</button><button class=gb id=td>Today</button><button class=gb id=nx>&rsaquo;</button>'+VSW+'<button class="pb" id=ad>New event</button></div><div class=wk><div class=wh style="grid-template-columns:52px repeat('+days.length+',1fr)"><div></div>'+days.map(d=>'<div class="'+(ymd(d)==ymd(new Date())?'t':'')+'">'+d.toLocaleDateString(undefined,{weekday:'short'})+'<b>'+d.getDate()+'</b>'+ev.filter(e=>e.allday&&ymd(new Date(e.start))==ymd(d)).map(e=>'<div class="ev ad" data-id="'+e.id+'" style="border-left-color:'+col(e)+';background:color-mix(in srgb,'+col(e)+' 16%,transparent)">'+E(e.title)+'</div>').join('')+'</div>').join('')+'</div><div class=wb id=wb style="grid-template-columns:52px repeat('+days.length+',1fr)"><div class=wg>';
 for(let x=H0;x<H1;x++)h+='<i>'+(x%12||12)+(x<12?' AM':' PM')+'</i>';h+='</div>';
 days.forEach(d=>{h+='<div class=wc data-d="'+ymd(d)+'" style="height:'+(H1-H0)*PX+'px">';ev.filter(e=>!e.allday).forEach(e=>{const s=new Date(e.start),en=new Date(e.end||e.start);if(ymd(s)!=ymd(d))return;const t0=(s.getHours()+s.getMinutes()/60-H0)*PX,t1=Math.max(t0+22,((en.getHours()+en.getMinutes()/60)-H0)*PX);if(t0>(H1-H0)*PX)return;h+='<div class=we data-id="'+e.id+'" style="top:'+Math.max(0,t0)+'px;height:'+(Math.min(t1,(H1-H0)*PX)-Math.max(0,t0)-2)+'px;background:color-mix(in srgb,'+col(e)+' 18%,var(--c));border-left-color:'+col(e)+'"><b>'+E(e.title)+'</b>'+s.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+'<span class=rz></span></div>'});
  if(ymd(d)==ymd(new Date())){const n=new Date(),y=(n.getHours()+n.getMinutes()/60-H0)*PX;if(y>0&&y<(H1-H0)*PX)h+='<div class=now style="top:'+y+'px"></div>'}h+='</div>'});
 v.innerHTML=h+'</div></div>';
 const wb=$('#wb');wb.scrollTop=Math.max(0,(new Date().getHours()-1)*PX);
 const step=one?1:7;
 $('#pv').onclick=()=>{wk.setDate(wk.getDate()-step);draw()};$('#nx').onclick=()=>{wk.setDate(wk.getDate()+step);draw()};$('#td').onclick=()=>{wk=new Date();draw()};bindVsw(v);
 const edit=(e,day,hr)=>{const dd=day||ymd(new Date()),a=pad(hr==null?9:hr),b=pad(hr==null?10:Math.min(23,hr+1)),BTZ=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',TZS=(Intl.supportedValuesOf?Intl.supportedValuesOf('timeZone'):['UTC',BTZ]).map(z=>z+'='+z).join('|');return form(e?'Edit event':'New event',[['title','Title'],['start','Starts','datetime-local'],['end','Ends','datetime-local'],['allday','All day','check'],['place','Place'],['notes','Notes','area'],['color','Color',CLR_OPTS],['rrule','Repeats','sel|=Does not repeat|FREQ=DAILY=Daily|FREQ=WEEKLY=Weekly|FREQ=MONTHLY=Monthly|FREQ=YEARLY=Yearly'],['attendees','Guests (emails, comma separated)'],['remind','Reminder',RM_OPTS],['tz','Time zone','sel|'+TZS]],e?{...e,tz:e.tz||BTZ}:{start:dd+'T'+a+':00',end:dd+'T'+b+':00',tz:BTZ},o=>e?api('PUT','events/'+e.id,o):api('POST','events',o),e?()=>api('DELETE','events/'+e.id):null)};
 $('#ad').onclick=()=>edit();
 v.querySelectorAll('.ad').forEach(el=>el.onclick=x=>{x.stopPropagation();edit(window._ev.find(e=>e.id==el.dataset.id))});
 const isoL=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes());
 v.querySelectorAll('.we').forEach(el=>{el.onpointerdown=x=>{x.preventDefault();x.stopPropagation();const e=window._ev.find(z=>z.id==el.dataset.id);if(!e)return;const rzr=x.target.classList&&x.target.classList.contains('rz');const s=new Date(e.start),en0=new Date(e.end||e.start),dur=en0-s,y0=x.clientY,top0=parseFloat(el.style.top),h0=parseFloat(el.style.height);let moved=false;el.setPointerCapture(x.pointerId);
  el.onpointermove=mv=>{const dy=mv.clientY-y0;if(Math.abs(dy)>3)moved=true;if(!moved)return;if(rzr)el.style.height=Math.max(14,h0+dy)+'px';else el.style.top=Math.max(0,Math.min((H1-H0)*PX-14,top0+dy))+'px'};
  el.onpointerup=async()=>{el.onpointermove=el.onpointerup=null;if(!moved){edit(e);return}const snap=p=>Math.round(p/(PX/4))*(PX/4);let ns,nen;
   if(rzr){ns=s;nen=new Date(s.getTime()+Math.max(15,(snap(parseFloat(el.style.height))+2)/PX*60)*60e3)}else{ns=new Date(s);ns.setHours(0,0,0,0);ns=new Date(ns.getTime()+(snap(parseFloat(el.style.top))/PX+H0)*3600e3);nen=new Date(ns.getTime()+dur)}
   await api('PUT','events/'+e.id,{...e,start:isoL(ns),end:isoL(nen)});draw()}}});
 v.querySelectorAll('.wc').forEach(c=>c.onclick=x=>{const r=c.getBoundingClientRect();edit(null,c.dataset.d,H0+Math.floor((x.clientY-r.top)/PX))})}
async function draw(){const v=$('#v');
 if(tab=='cal'&&cv!='month')return drawGrid();
 if(tab=='cal'){const y=cur.getFullYear(),m=cur.getMonth(),first=new Date(y,m,1),start=new Date(y,m,1-first.getDay()),end=new Date(start);end.setDate(end.getDate()+42);
  const ev=await api('GET','events?from='+encodeURIComponent(start.toISOString().slice(0,10))+'&to='+encodeURIComponent(end.toISOString().slice(0,10)+'T99'));const by={},tb={};ev.forEach(e=>{const k=e.start.slice(0,10);(by[k]=by[k]||[]).push(e)});window._ev=ev;const tks=await api('GET','tasks');window._tk=tks;tks.forEach(t=>{if(t.due&&!t.done){const k=String(t.due).slice(0,10);(tb[k]=tb[k]||[]).push(t)}});
  let h='<div class=bar><h2>'+cur.toLocaleString(undefined,{month:'long',year:'numeric'})+'</h2><button class=gb id=pv>‹</button><button class=gb id=td>Today</button><button class=gb id=nx>›</button>'+VSW+'<button class=pb id=ad>New event</button></div><div class=grid>'+['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d=>'<div class=dh>'+d+'</div>').join('');
  for(let i=0;i<42;i++){const d=new Date(start);d.setDate(start.getDate()+i);const k=ymd(d);h+='<div class="d'+(d.getMonth()!=m?' o':'')+(k==ymd(new Date())?' t':'')+'" data-d="'+k+'"><span class=n>'+d.getDate()+'</span>'+(by[k]||[]).map(e=>'<div class=ev data-id="'+e.id+'">'+E(e.title)+'</div>').join('')+(tb[k]||[]).map(t=>'<div class="ev tk" data-tid="'+t.id+'">&#9744; '+E(t.title)+'</div>').join('')+'</div>'}
  v.innerHTML=h+'</div><p class=sub style="margin:12px 0 0"><a href="/api/export.ics">Download .ics</a></p>';
  bindVsw(v);$('#pv').onclick=()=>{cur.setMonth(cur.getMonth()-1);draw()};$('#nx').onclick=()=>{cur.setMonth(cur.getMonth()+1);draw()};$('#td').onclick=()=>{cur=new Date();cur.setDate(1);draw()};
  const edit=(e,day)=>{const BTZ=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',TZS=(Intl.supportedValuesOf?Intl.supportedValuesOf('timeZone'):['UTC',BTZ]).map(z=>z+'='+z).join('|');return form(e?'Edit event':'New event',[['title','Title'],['start','Starts','datetime-local'],['end','Ends','datetime-local'],['allday','All day','check'],['place','Place'],['notes','Notes','area'],['color','Color',CLR_OPTS],['rrule','Repeats','sel|=Does not repeat|FREQ=DAILY=Daily|FREQ=WEEKLY=Weekly|FREQ=MONTHLY=Monthly|FREQ=YEARLY=Yearly'],['attendees','Guests (emails, comma separated)'],['remind','Reminder',RM_OPTS],['tz','Time zone','sel|'+TZS]],e?{...e,tz:e.tz||BTZ}:{start:(day||ymd(new Date()))+'T09:00',end:(day||ymd(new Date()))+'T10:00',tz:BTZ},o=>e?api('PUT','events/'+e.id,o):api('POST','events',o),e?()=>api('DELETE','events/'+e.id):null)};
  $('#ad').onclick=()=>edit();v.querySelectorAll('.d').forEach(el=>el.onclick=x=>{if(x.target.dataset.tid){const t=window._tk.find(z=>z.id==x.target.dataset.tid);form('Edit task',[['title','Task'],['due','Due','date'],['notes','Notes','area']],t,o=>api('PUT','tasks/'+t.id,{...t,...o}),()=>api('DELETE','tasks/'+t.id))}else if(x.target.classList.contains('ev')){edit(window._ev.find(e=>e.id==x.target.dataset.id))}else edit(null,el.dataset.d)});}
 if(tab=='con'){const c=await api('GET','contacts');v.innerHTML='<div class=bar><h2>Contacts</h2><button class=pb id=ad>New contact</button></div>'+(c.length?c.map(x=>'<div class=row data-id="'+x.id+'"><div class=av>'+E((x.name||'?')[0].toUpperCase())+'</div><div><b>'+E(x.name)+'</b><div class=sub>'+E([x.org,x.email,x.phone].filter(Boolean).join(' · '))+'</div></div></div>').join(''):'<div class=empty>No contacts yet.</div>')+'<p class=sub><a href="/api/contacts.vcf">Download .vcf</a></p>';
  const edit=x=>form(x?'Edit contact':'New contact',[['name','Name'],['email','Email','email'],['phone','Phone','tel'],['org','Organisation'],['notes','Notes','area']],x||{},o=>x?api('PUT','contacts/'+x.id,o):api('POST','contacts',o),x?()=>api('DELETE','contacts/'+x.id):null);
  $('#ad').onclick=()=>edit();v.querySelectorAll('.row').forEach(r=>r.onclick=()=>edit(c.find(x=>x.id==r.dataset.id)))}
 if(tab=='tsk'){const t=await api('GET','tasks');v.innerHTML='<div class=bar><h2>Tasks</h2><button class=pb id=ad>New task</button></div>'+(t.length?t.map(x=>'<div class=row data-id="'+x.id+'"><input type=checkbox '+(x.done?'checked':'')+' data-c="'+x.id+'"><div><div class="'+(x.done?'done':'')+'">'+E(x.title)+'</div>'+(x.due?'<div class=sub>Due '+E(x.due)+'</div>':'')+'</div></div>').join(''):'<div class=empty>Nothing to do. Nice.</div>');
  const edit=x=>form(x?'Edit task':'New task',[['title','Task'],['due','Due','date'],['notes','Notes','area']],x||{},o=>x?api('PUT','tasks/'+x.id,{...x,...o}):api('POST','tasks',o),x?()=>api('DELETE','tasks/'+x.id):null);
  $('#ad').onclick=()=>edit();v.querySelectorAll('.row').forEach(r=>r.onclick=e=>{const x=t.find(z=>z.id==r.dataset.id);if(e.target.dataset.c){api('PUT','tasks/'+x.id,{...x,done:e.target.checked}).then(draw)}else edit(x)})}}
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
  let folder = null, star = null, read = null; const labels = new Set();
  for (const r of rules) {
    if (!ruleMatches(r, msg)) continue;
    applied.push({id: r.id, act: r.act, arg: r.arg});
    if (r.act === 'folder' && ['inbox', 'archive', 'trash'].includes(r.arg)) folder = r.arg;
    else if (r.act === 'label' && r.arg) labels.add(String(r.arg).replace(/[^\w -]/g, '').slice(0, 40));
    else if (r.act === 'star') star = 1;
    else if (r.act === 'read') read = 1;
    else if (r.act === 'forward' && r.arg && !dry) { try { await sendAs(env, sub, msg.handle, [String(r.arg).slice(0, 200)], 'Fwd: ' + msg.subject, '---------- Forwarded message ----------\nFrom: ' + msg.frm + '\nTo: ' + msg.to + '\nSubject: ' + msg.subject + '\n\n' + msg.body); } catch (e) {} }
  }
  if (!dry && (folder !== null || star !== null || read !== null || labels.size)) {
    const set = [], vals = [];
    if (folder !== null) { set.push('folder=?'); vals.push(folder); }
    if (star !== null) { set.push('star=?'); vals.push(star); }
    if (read !== null) { set.push('read=?'); vals.push(read); }
    if (labels.size) { set.push('labels=?'); vals.push([...labels].join(',').slice(0, 200)); }
    await env.DB.prepare('UPDATE mail SET ' + set.join(',') + ' WHERE id=? AND sub=?').bind(...vals, msg.id, sub).run();
  }
  return applied;
}
async function mailApi(req, env, url, me) {
  await mailInit(env);
  const parts = url.pathname.split('/').filter(Boolean), id = parts[2], M = req.method;
  const addr = (await handleOf(env, me)) + '@mynd.web.id';
  if (id === 'whoami') return J({address: addr});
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
      if (act === 'folder' && !['inbox', 'archive', 'trash'].includes(arg)) return J({error: 'Folder must be inbox, archive or trash'}, 400);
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
      await env.DB.batch(rows.slice(i, i + 50).map(r => env.DB.prepare('INSERT INTO mail VALUES (?,?,?,?,?,?,?,?,?,1,0,?,0,?)').bind(...r)));
    }
    return J({imported: rows.length, skipped, total: raws.length}, 201);
  }
  const n = await env.DB.prepare('SELECT COUNT(*) c FROM mail WHERE sub=?').bind(me.sub).first();
  if (!n.c) {
    const t = rnd(6);
    await env.DB.prepare('INSERT INTO mail VALUES (?,?,?,?,?,?,?,?,?,0,0,?,0,?)').bind(rnd(9), me.sub, t, 'inbox', 'Mynd Mail <welcome@mynd.web.id>', addr, 'Welcome to Mynd Mail', 'This is your inbox.\n\nPress c to write, j and k to move, e to archive, s to star, z to snooze, r to reply, # to delete, / to search, and Cmd or Ctrl K for the command palette.\n\nYou can turn any message into a task with t. Contacts from Mynd Contacts autocomplete when you write.\n\nYour address is ' + addr + '. Mail sent to it arrives here. Sending to other people is not switched on yet; messages you write are saved in Sent as queued.', Date.now(), 'Welcome', 'in').run();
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
    const t = b.thread || rnd(6), nid = rnd(9);
    await env.DB.prepare('INSERT INTO mail VALUES (?,?,?,?,?,?,?,?,?,1,0,?,0,?)').bind(nid, me.sub, t, 'sent', me.name + ' <' + me.email + '>', String(b.to).slice(0, 500), String(b.subject || '(no subject)').slice(0, 300), String(b.body || '').slice(0, 50000), Date.now(), '', 'queued').run();
    let st = 'queued';
    try {
      await env.DB.prepare('CREATE TABLE IF NOT EXISTS mailrt (sub TEXT PRIMARY KEY, rt TEXT)').run();
      const rr = await env.DB.prepare('SELECT rt FROM mailrt WHERE sub=?').bind(me.sub).first();
      if (!rr) st = 'needs_signin'; else {
        const tr = await (await fetch(ISS + '/token', {method:'POST', headers:{'content-type':'application/x-www-form-urlencoded'}, body:new URLSearchParams({grant_type:'refresh_token', refresh_token:rr.rt, client_id:CLIENT})})).json();
        if (!tr.access_token) st = 'needs_signin'; else {
          if (tr.refresh_token) await env.DB.prepare('UPDATE mailrt SET rt=? WHERE sub=?').bind(tr.refresh_token, me.sub).run();
          const tos = String(b.to).split(/[,;]/).map(x => { const m = x.match(/<([^>]+)>/); return (m ? m[1] : x).trim(); }).filter(Boolean);
          const sr = await fetch(ISS + '/mailsend', {method:'POST', headers:{authorization:'Bearer ' + tr.access_token, 'content-type':'application/json'}, body:JSON.stringify({to:tos, subject:String(b.subject || '(no subject)'), text:String(b.body || ''), handle:await handleOf(env, me)})});
          st = sr.ok ? 'sent' : 'failed';
        }
      }
    } catch (e) { st = 'failed'; }
    await env.DB.prepare('UPDATE mail SET status=? WHERE id=?').bind(st, nid).run();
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
  if (!row) { message.setReject('550 No such mailbox'); return; }
  if (message.rawSize > 1500000) { message.setReject('552 Message too large'); return; }
  const raw = await new Response(message.raw).text();
  const cut = raw.search(/\r?\n\r?\n/), h = mimeHeaders(raw.slice(0, cut < 0 ? raw.length : cut)), t = mimeText(raw);
  const subject = (hdrWords(h.subject) || '(no subject)').slice(0, 300), norm = subject.replace(/^((re|fwd?):\s*)+/i, '').trim().toLowerCase();
  const thread = 't' + (await sha(row.sub + '|' + norm)).slice(0, 10);
  const nid = rnd(9), inb = (t.text || '(no text content)').slice(0, 50000), frm = hdrWords(h.from || message.from).slice(0, 300);
  await env.DB.prepare('INSERT INTO mail VALUES (?,?,?,?,?,?,?,?,?,0,0,?,0,?)').bind(nid, row.sub, thread, 'inbox', frm, message.to, subject, inb, Date.now(), '', 'in').run();
  try { await applyMailRules(env, row.sub, {id: nid, frm, to: message.to, subject, body: inb, newsletter: !!h['list-unsubscribe'], handle: local}, false); } catch (e) {}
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
  for (const e of (await env.DB.prepare('SELECT start, end, rrule, tz FROM events WHERE sub=? AND allday=0').bind(ev.sub).all()).results) for (const o of expandEv(e, now, toMs)) busy.push(o);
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
  const js = String.raw`const $=s=>document.querySelector(s),E=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let view='files',parent='root',q='',S=null,sort=localStorage.getItem('drsort')||'name',vlist=localStorage.getItem('drvlist')==='1';const api=async(m,p,b)=>{const r=await fetch('/api/drive'+p,{method:m,headers:{'content-type':'application/json'},body:b?JSON.stringify(b):undefined});return r.json()};
const sz=n=>n<1024?n+' B':n<1048576?Math.round(n/1024)+' KB':(n/1048576).toFixed(1)+' MB';
const ico=f=>f.folder?'&#128193;':/^image\//.test(f.mime)?'&#128444;':/pdf/.test(f.mime)?'&#128211;':/^text\//.test(f.mime)||/json|xml/.test(f.mime)?'&#128221;':/^audio\//.test(f.mime)?'&#127925;':/^video\//.test(f.mime)?'&#127916;':/zip|gzip|tar/.test(f.mime)?'&#128230;':'&#128196;';
async function load(){S=await api('GET','?view='+view+'&parent='+parent+(q?'&q='+encodeURIComponent(q):''));draw()}
function draw(){document.querySelectorAll('.nv').forEach(b=>b.classList.toggle('on',b.dataset.v===view&&!q));
const p=S.path,cr=view==='files'&&!q?'<a data-p=root>My Drive</a>'+p.map(x=>' / <a data-p='+x.id+'>'+E(x.name)+'</a>').join(''):q?'Results for "'+E(q)+'"':view==='starred'?'Starred':'Trash';
$('#crumb').innerHTML=cr;$('#meterbar').style.width=Math.min(100,S.used/S.quota*100)+'%';$('#meterlbl').textContent=sz(S.used)+' of '+sz(S.quota)+' used';
$('#sort').value=sort;$('#files').classList.toggle('ls',vlist);$('#vm').innerHTML=vlist?'&#9783;':'&#9776;';
const items=[...S.items].sort((a,b)=>{if(a.folder!==b.folder)return b.folder-a.folder;if(sort==='new')return b.updated-a.updated;if(sort==='old')return a.updated-b.updated;if(sort==='big')return b.size-a.size;if(sort==='small')return a.size-b.size;return a.name.localeCompare(b.name)});
$('#files').innerHTML=items.length?items.map(f=>'<div class=f data-id='+f.id+'><span class=ic>'+ico(f)+'</span>'+(f.star?'<span class=st>&#9733;</span>':'')+'<span class=mn>&#8942;</span>'+'<b>'+E(f.name)+'</b><small>'+(f.folder?'Folder':sz(f.size))+(f.share?' &middot; shared'+(f.share_exp?' until '+new Date(Number(f.share_exp)).toLocaleDateString():''):'')+'</small></div>').join(''):'<div class=m style="padding:50px 0;text-align:center">'+(view==='trash'?'Trash is empty.':q?'Nothing found.':'Drop files here or press Upload.')+'</div>'}
document.addEventListener('click',e=>{const m=$('.menu');if(m&&!e.target.closest('.menu'))m.remove();const c=e.target.closest('a[data-p]');if(c){parent=c.dataset.p;view='files';q='';$('#q').value='';load()}});
document.querySelectorAll('.nv').forEach(b=>b.onclick=()=>{view=b.dataset.v;parent='root';q='';$('#q').value='';load()});
$('#sort').onchange=()=>{sort=$('#sort').value;localStorage.setItem('drsort',sort);draw()};
$('#vm').onclick=()=>{vlist=!vlist;localStorage.setItem('drvlist',vlist?'1':'0');draw()};
let qt;$('#q').oninput=()=>{clearTimeout(qt);qt=setTimeout(()=>{q=$('#q').value.trim();load()},250)};
function menu(x,y,items){const o=$('.menu');if(o)o.remove();const d=document.createElement('div');d.className='menu';d.style.left=Math.min(x,innerWidth-200)+'px';d.style.top=Math.min(y,innerHeight-items.length*38-20)+'px';d.innerHTML=items.map((t,i)=>'<button data-i='+i+'>'+t[0]+'</button>').join('');d.onclick=async e=>{const b=e.target.closest('button');if(!b)return;d.remove();await items[+b.dataset.i][1]()};document.body.appendChild(d)}
async function fetchChunk(f,i){for(let a=0;a<6;a++){try{const r=await fetch('/api/drive/file/'+f.id+'/chunk/'+i);if(r.ok){const t=await r.text();if(t.length>0||f.size===0)return t}}catch(_){}
await new Promise(res=>setTimeout(res,1200*(a+1)))}throw new Error('chunk '+i)}
async function fetchAll(f){const out=[];for(let i=0;i<f.chunks;i++)out.push(await fetchChunk(f,i));return out}
function toBytes(chunks){const parts=chunks.map(t=>{const b=atob(t),u=new Uint8Array(b.length);for(let k=0;k<b.length;k++)u[k]=b.charCodeAt(k);return u});return parts}
function assemble(chunks){const parts=toBytes(chunks);let n=0;parts.forEach(b=>n+=b.length);const all=new Uint8Array(n);let o=0;parts.forEach(b=>{all.set(b,o);o+=b.length});return all}
async function download(f){try{const all=assemble(await fetchAll(f));if(all.length!==f.size)throw new Error('incomplete');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([all],{type:f.mime}));a.download=f.name;a.click()}catch(e){alert('Download failed: this file is still syncing. Please try again shortly.')}}
async function preview(f){const pv=$('#pv');$('#pvb').innerHTML='<p class=m>Loading '+E(f.name)+'</p>';pv.classList.add('on');let ch;try{ch=await fetchAll(f)}catch(e){$('#pvb').innerHTML='<h2>'+E(f.name)+'</h2><p class=m>Preview failed: this file is still syncing. Close and try again shortly.</p>';return}
{const all=assemble(ch);if(all.length!==f.size){$('#pvb').innerHTML='<h2>'+E(f.name)+'</h2><p class=m>Preview incomplete: this file is still syncing. Close and try again shortly.</p>';return}
if(/^image\//.test(f.mime)&&f.mime!=='image/svg+xml')$('#pvb').innerHTML='<h2>'+E(f.name)+'</h2><img src="data:'+f.mime+';base64,'+ch.join('')+'">';
else if((/^text\//.test(f.mime)||/json|xml|javascript/.test(f.mime))&&f.size<1048576){$('#pvb').innerHTML='<h2>'+E(f.name)+'</h2><pre>'+E(new TextDecoder().decode(all))+'</pre>'}
else $('#pvb').innerHTML='<h2>'+E(f.name)+'</h2><p class=m>No preview for this type.</p>';}
const bt=document.createElement('button');bt.className='btn';bt.textContent='Download';bt.onclick=()=>download(f);$('#pvb').appendChild(bt)}
$('#pv').onclick=e=>{if(e.target.id==='pv')$('#pv').classList.remove('on')};
$('#files').onclick=e=>{const el=e.target.closest('.f');if(!el)return;const f=S.items.find(x=>x.id===el.dataset.id);if(view==='trash'||e.target.closest('.mn'))return ctx(e,f);if(f.folder){parent=f.id;view='files';q='';$('#q').value='';load()}else preview(f)};
function ctx(e,f){e.preventDefault();e.stopPropagation();const r=e.clientX?[e.clientX,e.clientY]:[100,100];let it=[];
if(view==='trash')it=[['Restore',async()=>{await api('PATCH','/item/'+f.id,{trashed:false});load()}],['Delete forever',async()=>{if(confirm('Delete forever?')){await api('DELETE','/item/'+f.id);load()}}]];
else{if(!f.folder)it.push(['Download',()=>download(f)]);it.push(['Rename',async()=>{const n=prompt('New name',f.name);if(n){await api('PATCH','/item/'+f.id,{name:n});load()}}]);
it.push([f.star?'Remove star':'Star',async()=>{await api('PATCH','/item/'+f.id,{star:!f.star});load()}]);
if(!f.folder)it.push([f.share?'Stop sharing':'Share link',async()=>{if(f.share){await api('PATCH','/item/'+f.id,{share:false,share_exp:0});load();return}
const h=prompt('Link expiry in hours (0 = never)','168');if(h===null)return;const hrs=Math.max(0,Number(h)||0);
const r=await api('PATCH','/item/'+f.id,{share:true,share_exp:hrs?Date.now()+hrs*3600000:0});if(r.error){alert(r.error);return}
if(r.share){const u=location.origin+'/d/'+r.share;try{await navigator.clipboard.writeText(u)}catch(_){}prompt('Anyone with this link can download the file'+(hrs?' until '+new Date(Date.now()+hrs*3600000).toLocaleString():'')+'. Link copied:',u)}load()}]);
if(f.share)it.push(['Copy share link',async()=>{const u=location.origin+'/d/'+f.share;try{await navigator.clipboard.writeText(u)}catch(_){}prompt('Link:',u)}]);
it.push(['Move to...',async()=>{const n=prompt('Move to folder name (blank for My Drive)','');if(n===null)return;let id='root';if(n.trim()){const all=await api('GET','?q='+encodeURIComponent(n.trim()));const fo=all.items.find(x=>x.folder&&x.name.toLowerCase()===n.trim().toLowerCase());if(!fo){alert('Folder not found');return}id=fo.id}const r=await api('PATCH','/item/'+f.id,{parent:id});if(r.error)alert(r.error);load()}]);
it.push(['Move to trash',async()=>{await api('PATCH','/item/'+f.id,{trashed:true});load()}])}
menu(r[0],r[1],it)}
$('#files').oncontextmenu=e=>{const el=e.target.closest('.f');if(!el)return;ctx(e,S.items.find(x=>x.id===el.dataset.id))};
$('#files').addEventListener('click',e=>{const el=e.target.closest('.f');if(el&&e.shiftKey)ctx(e,S.items.find(x=>x.id===el.dataset.id))},true);
$('#nf').onclick=async()=>{const n=prompt('Folder name');if(n){await api('POST','/folder',{name:n,parent});load()}};
async function upload(files){const box=$('#prog');box.style.display='block';for(const file of files){if(file.size>S.maxfile){alert(file.name+' is over the '+sz(S.maxfile)+' limit');continue}
box.innerHTML='Uploading '+E(file.name)+'<div class=meter><i id=pb style="width:0"></i></div>';const m=await api('POST','/file',{name:file.name,parent,mime:file.type||'application/octet-stream',size:file.size});if(m.error){alert(m.error);continue}
for(let i=0;i<m.chunks;i++){const sl=file.slice(i*S.chunk,(i+1)*S.chunk);const b64=await new Promise(res=>{const r=new FileReader();r.onload=()=>res(String(r.result).split(',')[1]||'');r.readAsDataURL(sl)});
const r=await fetch('/api/drive/file/'+m.id+'/chunk/'+i,{method:'PUT',body:b64});if(!r.ok){alert('Upload failed');break}$('#pb').style.width=Math.round((i+1)/m.chunks*100)+'%'}}
box.style.display='none';load()}
$('#up').onclick=()=>$('#fi').click();$('#fi').onchange=e=>{upload([...e.target.files]);e.target.value=''};
const dz=$('#files');['dragenter','dragover'].forEach(t=>document.addEventListener(t,e=>{e.preventDefault();dz.classList.add('drop')}));['dragleave','drop'].forEach(t=>document.addEventListener(t,e=>{e.preventDefault();dz.classList.remove('drop')}));
document.addEventListener('drop',e=>{if(e.dataTransfer&&e.dataTransfer.files.length&&view==='files')upload([...e.dataTransfer.files])});
load();`;
  return H(BKHEAD('Mynd Drive', 'Mynd Drive') + '<style>' + DRCSS + '</style><div class=dr><div class=side><button class="btn" id=up>+ Upload</button><button class="btn g" id=nf>New folder</button><div style="height:10px"></div><button class="nv on" data-v=files>My Drive</button><button class=nv data-v=starred>Starred</button><button class=nv data-v=trash>Trash</button><div style="height:14px"></div><div class=meter><i id=meterbar></i></div><div class=m style="padding:0 12px;font-size:12px" id=meterlbl></div><div style="height:14px"></div><a class=m style="padding:0 12px;font-size:13px" href="/">Back to Mynd Workspace</a></div><div><div class=tb><div class=crumb id=crumb></div><span style="flex:1"></span><select id=sort title="Sort"><option value=name>Name</option><option value=new>Newest</option><option value=old>Oldest</option><option value=big>Largest</option><option value=small>Smallest</option></select><button class=vbtn id=vm title="Toggle list view">&#9776;</button><input type=search id=q placeholder="Search in Drive"></div><div class=files id=files></div></div></div><input type=file id=fi multiple hidden><div class=prog id=prog></div><div class=pv id=pv><div id=pvb></div></div><script>' + js + '</script>');
}

export default {
  async email(message, env) { await inbound(message, env); },
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname;
    await init(env);
    if (p === '/.well-known/caldav' || p === '/.well-known/carddav') return Response.redirect(url.origin + '/dav/', 301);
    if (p === '/dav' || p.startsWith('/dav/')) return dav(req, env, url);
    if (p === '/login') return login(req, env, url);
    if (p === '/callback') return callback(req, env, url);
    if (p === '/logout') { const t = cookie(req, 'mynd_apps'); if (t) await env.DB.prepare('DELETE FROM sessions WHERE h=?').bind(await sha(t)).run(); return new Response(null, {status:302, headers:{location:'/', 'set-cookie':'mynd_apps=; Path=/; Max-Age=0; Secure; HttpOnly'}}); }
    if (p.startsWith('/d/') || p.startsWith('/api/d/')) { const dr = await drivePublic(req, env, url); if (dr) return dr; }
    if (p.startsWith('/book/') || p.startsWith('/api/book/') || p.startsWith('/c/') || p.startsWith('/api/public/booking')) { const br = await bookingPublic(req, env, url); if (br) return br; }
    let me = await session(req, env);
    if (!me && p === '/api/mail' && /^Bearer /i.test(req.headers.get('authorization') || '')) {
      try { const ur = await fetch(ISS + '/userinfo', {headers:{authorization:req.headers.get('authorization')}}); const u = ur.ok ? await ur.json() : null; if (u && u.sub) me = {sub:u.sub, email:u.email || '', name:u.name || u.email || ''}; } catch (e) {}
    }
    if (!me && p.startsWith('/api/mail/') && /^Bearer /i.test(req.headers.get('authorization') || '')) {
      try { const ur = await fetch(ISS + '/userinfo', {headers:{authorization:req.headers.get('authorization')}}); const u = ur.ok ? await ur.json() : null; if (u && u.sub) me = {sub:u.sub, email:u.email || '', name:u.name || u.email || ''}; } catch (e) {}
    }
    if (p === '/drive') return me ? drivePage(me) : Response.redirect(url.origin + '/login?back=/drive', 302);
    if (p === '/booking') return me ? bookingPage(me, '') : Response.redirect(url.origin + '/login?back=/booking', 302);
    if (p === '/notes') return me ? notesPage(me) : Response.redirect(url.origin + '/login?back=/notes', 302);
    if (p === '/sheets') return me ? sheetsPage(me) : Response.redirect(url.origin + '/login?back=/sheets', 302);
    if (p === '/sheet') return me ? sheetEditPage(me) : Response.redirect(url.origin + '/login?back=/sheets', 302);
    if (p === '/mail/rules') return me ? mailRulesPage(me) : Response.redirect(url.origin + '/login?back=/mail/rules', 302);
    if (p === '/mail/import') return me ? mailImportPage(me) : Response.redirect(url.origin + '/login?back=/mail/import', 302);
    if (p === '/mail') return me ? mailPage(me) : Response.redirect(url.origin + '/login?back=/mail', 302);
    if (p.startsWith('/api/')) {
      if (!me) return J({error:'sign in'}, 401);
      if (req.method !== 'GET') { const o = req.headers.get('origin'); if (o && o !== url.origin) return J({error:'blocked'}, 403); }
      if (url.pathname.startsWith('/api/drive')) return driveApi(req, env, url, me);
      if (url.pathname.startsWith('/api/booking')) return bookingApi(req, env, url, me);
      if (url.pathname.startsWith('/api/mail')) return mailApi(req, env, url, me);
      if (url.pathname.startsWith('/api/notes')) return notesApi(req, env, url, me);
      if (url.pathname === '/api/search') return searchApi(env, url, me);
      return api(req, env, url, me);
    }
    if (p === '/') return me ? app(me) : landing();
    return H('<p>Not found. <a href="/">Home</a></p>', 404);
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(reminderSweep(env)); }
};
