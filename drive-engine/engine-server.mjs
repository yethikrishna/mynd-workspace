// ===== Mynd Drive engine (slice 2): browser-encrypted (AES-256-GCM), 8 MB chunks, Telegram-backed =====
// Chunks leave the browser already encrypted; backends only ever store ciphertext. Chunk refs live in
// drive2_file_chunks + drive2_chunks (dedup by ciphertext hash); the manifest is derived at read time.
const ED_CHUNK = 8 * 1024 * 1024, ED_CHAT = '-1005658468093', ED_MAXFILE = 4 * 1024 * 1024 * 1024;
async function edInit(env) {
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS drive2_files (id TEXT PRIMARY KEY, sub TEXT, name TEXT, mime TEXT, size INTEGER, chunk INTEGER, nchunks INTEGER, status TEXT, key_b64 TEXT, created INTEGER, updated INTEGER)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS drive2_file_chunks (file_id TEXT, n INTEGER, h TEXT, len INTEGER, PRIMARY KEY (file_id, n))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS drive2_chunks (h TEXT PRIMARY KEY, file_id TEXT, message_id INTEGER, size INTEGER, created INTEGER)')
  ]);
}
const edHex = (buf) => Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
async function edTgPut(env, bytes, fname) {
  for (let a = 0; a < 5; a++) {
    try {
      const fd = new FormData();
      fd.append('chat_id', ED_CHAT);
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
async function edTgDel(env, messageId) {
  try { await fetch('https://api.telegram.org/bot' + env.TG_TOKEN + '/deleteMessage?chat_id=' + ED_CHAT + '&message_id=' + messageId); } catch (e) {}
}
const edOwn = async (env, id, sub) => await env.DB.prepare('SELECT * FROM drive2_files WHERE id=? AND sub=?').bind(id, sub).first();
async function edriveApi(req, env, url, me) {
  await edInit(env);
  const M = req.method, sub = me.sub, res = url.pathname.split('/').filter(Boolean)[2];
  const id = url.searchParams.get('id') || '';
  if (!env.TG_TOKEN) return J({ error: 'Drive engine is being set up. Try again soon.' }, 503);
  if (M === 'GET' && res === 'files') {
    const rs = (await env.DB.prepare("SELECT id,name,mime,size,chunk,nchunks,created FROM drive2_files WHERE sub=? AND status='ready' ORDER BY created DESC").bind(sub).all()).results;
    const used = (await env.DB.prepare("SELECT COALESCE(SUM(size),0) s FROM drive2_files WHERE sub=? AND status='ready'").bind(sub).first()).s || 0;
    return J({ files: rs.map(r => ({ id: r.id, name: r.name, contentType: r.mime, size: r.size, chunks: r.nchunks, createdAt: new Date(r.created).toISOString() })), storage: { used: Number(used), backend: 'telegram', replicas: 1, encrypted: true } });
  }
  if (M === 'POST' && res === 'start') {
    const b = await req.json().catch(() => ({}));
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
    }
    await env.DB.prepare('INSERT OR REPLACE INTO drive2_file_chunks (file_id,n,h,len) VALUES (?,?,?,?)').bind(id, n, h, bytes.length).run();
    return J({ ok: true, n, h });
  }
  if (M === 'POST' && res === 'complete') {
    const b = await req.json().catch(() => ({}));
    const key = String(b.key || '');
    if (!/^[A-Za-z0-9+/=]{40,48}$/.test(key)) return J({ error: 'Missing file key' }, 400);
    const have = (await env.DB.prepare('SELECT COUNT(*) c FROM drive2_file_chunks WHERE file_id=?').bind(id).first()).c || 0;
    if (have !== f.nchunks) return J({ error: 'Upload is incomplete: ' + have + ' of ' + f.nchunks + ' chunks stored' }, 409);
    await env.DB.prepare("UPDATE drive2_files SET status='ready', key_b64=?, updated=? WHERE id=?").bind(key, Date.now(), id).run();
    return J({ ok: true });
  }
  if (M === 'GET' && res === 'file') {
    if (f.status !== 'ready') return J({ error: 'Upload not finished' }, 409);
    const rs = (await env.DB.prepare('SELECT c.n,c.h,c.len,s.file_id,s.message_id FROM drive2_file_chunks c JOIN drive2_chunks s ON s.h=c.h WHERE c.file_id=? ORDER BY c.n').bind(id).all()).results;
    return J({ id: f.id, name: f.name, contentType: f.mime, size: f.size, chunk: f.chunk, key: f.key_b64,
      chunks: rs.map(r => ({ n: r.n, h: r.h, len: r.len, r: { tg: { file_id: r.file_id, message_id: r.message_id } } })) });
  }
  if (M === 'GET' && res === 'chunk') {
    const n = Math.floor(+(url.searchParams.get('n') || -1));
    const row = await env.DB.prepare('SELECT c.h,s.file_id FROM drive2_file_chunks c JOIN drive2_chunks s ON s.h=c.h WHERE c.file_id=? AND c.n=?').bind(id, n).first();
    if (!row) return J({ error: 'Chunk not found' }, 404);
    const bytes = await edTgGet(env, row.file_id);
    if (edHex(await crypto.subtle.digest('SHA-256', bytes)) !== row.h) return J({ error: 'Chunk failed integrity check' }, 502);
    return new Response(bytes, { headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store', 'x-chunk-hash': row.h } });
  }
  if (M === 'DELETE' && res === 'file') {
    const rs = (await env.DB.prepare('SELECT s.message_id FROM drive2_file_chunks c JOIN drive2_chunks s ON s.h=c.h WHERE c.file_id=?').bind(id).all()).results;
    for (const r of rs) await edTgDel(env, r.message_id);
    await env.DB.prepare('DELETE FROM drive2_chunks WHERE h IN (SELECT h FROM drive2_file_chunks WHERE file_id=?)').bind(id).run();
    await env.DB.prepare('DELETE FROM drive2_file_chunks WHERE file_id=?').bind(id).run();
    await env.DB.prepare('DELETE FROM drive2_files WHERE id=?').bind(id).run();
    return J({ ok: true });
  }
  if (M === 'POST' && res === 'abort') {
    const rs = (await env.DB.prepare('SELECT s.message_id FROM drive2_file_chunks c JOIN drive2_chunks s ON s.h=c.h WHERE c.file_id=?').bind(id).all()).results;
    for (const r of rs) await edTgDel(env, r.message_id);
    await env.DB.prepare('DELETE FROM drive2_chunks WHERE h IN (SELECT h FROM drive2_file_chunks WHERE file_id=?)').bind(id).run();
    await env.DB.prepare('DELETE FROM drive2_file_chunks WHERE file_id=?').bind(id).run();
    await env.DB.prepare('DELETE FROM drive2_files WHERE id=?').bind(id).run();
    return J({ ok: true });
  }
  return J({ error: 'Not found' }, 404);
}
