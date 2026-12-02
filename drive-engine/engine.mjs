// Mynd Drive storage engine, slice 1. AGPL-3.0 (with mynd-workspace).
// Chunk -> encrypt (AES-256-GCM, per-file key) -> replicate to N backends -> manifest. Resumable, parallel, ranged read.
import { webcrypto as C, createHash } from 'node:crypto';
import { open, mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
const sha = (b) => createHash('sha256').update(b).digest('hex');
export const CHUNK = 8 * 1024 * 1024;

export class LocalBackend {
  constructor(name, dir, { limit = Infinity } = {}) { this.name = name; this.dir = dir; this.limit = limit; this.used = 0; }
  async init() { await mkdir(this.dir, { recursive: true }); return this; }
  async put(h, bytes) { const p = join(this.dir, h); if (!existsSync(p)) { await writeFile(p, bytes); this.used += bytes.length; } return h; }
  async get(h) { return new Uint8Array(await readFile(join(this.dir, h))); }
  async has(h) { return existsSync(join(this.dir, h)); }
  usage() { return { backend: this.name, used: this.used, limit: this.limit }; }
}
export class TelegramBackend {
  constructor(name, token, chatId) { this.name = name; this.t = token; this.chat = chatId; this.used = 0; this.limit = Infinity; }
  async put(h, bytes) {
    const bd = '----mynd' + h.slice(0, 16);
    const head = Buffer.from(`--${bd}\r\nContent-Disposition: form-data; name="chat_id"\r\n\r\n${this.chat}\r\n--${bd}\r\nContent-Disposition: form-data; name="document"; filename="${h.slice(0, 24)}.bin"\r\nContent-Type: application/octet-stream\r\n\r\n`);
    const body = Buffer.concat([head, Buffer.from(bytes), Buffer.from(`\r\n--${bd}--\r\n`)]);
    for (let a = 0; a < 5; a++) {
      const r = await fetch(`https://api.telegram.org/bot${this.t}/sendDocument`, { method: 'POST', headers: { 'content-type': 'multipart/form-data; boundary=' + bd }, body });
      const j = await r.json();
      if (j.ok) { this.used += bytes.length; return { file_id: j.result.document.file_id, message_id: j.result.message_id }; }
      if (j.parameters?.retry_after) await new Promise(s => setTimeout(s, j.parameters.retry_after * 1000)); else await new Promise(s => setTimeout(s, 800 * (a + 1)));
    }
    throw new Error('telegram put failed');
  }
  async get(ref) {
    const j = await (await fetch(`https://api.telegram.org/bot${this.t}/getFile?file_id=${ref.file_id}`)).json();
    if (!j.ok) throw new Error('getFile failed');
    return new Uint8Array(await (await fetch(`https://api.telegram.org/file/bot${this.t}/${j.result.file_path}`)).arrayBuffer());
  }
  async del(ref) { await fetch(`https://api.telegram.org/bot${this.t}/deleteMessage?chat_id=${this.chat}&message_id=${ref.message_id}`); }
  usage() { return { backend: this.name, used: this.used, limit: this.limit }; }
}

async function pool(items, n, fn) { let i = 0; const w = Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }); await Promise.all(w); }

export async function newKey() { return new Uint8Array(await C.subtle.exportKey('raw', await C.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']))); }
const imp = (raw, use) => C.subtle.importKey('raw', raw, 'AES-GCM', false, [use]);
async function seal(key, plain) { // IV derived from key+plain hash: same plaintext under the same key dedups, never reused with different data
  const iv = createHash('sha256').update(key).update(plain).digest().subarray(0, 12);
  const ct = new Uint8Array(await C.subtle.encrypt({ name: 'AES-GCM', iv }, await imp(key, 'encrypt'), plain));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
}
async function unseal(key, blob) { return new Uint8Array(await C.subtle.decrypt({ name: 'AES-GCM', iv: blob.subarray(0, 12) }, await imp(key, 'decrypt'), blob.subarray(12))); }

// upload: file path -> manifest. backends: array, each chunk goes to `replicas` of them (round-robin start for balance).
export async function upload(path, { backends, key, replicas = 2, concurrency = 4, chunk = CHUNK, manifestPath, onProgress } = {}) {
  const size = (await stat(path)).size, n = Math.ceil(size / chunk);
  let m = manifestPath && existsSync(manifestPath) ? JSON.parse(await readFile(manifestPath, 'utf8')) : null;
  if (!m || m.size !== size) m = { v: 1, name: path.split('/').pop(), size, chunk, alg: 'AES-256-GCM', chunks: new Array(n).fill(null) };
  const fh = await open(path, 'r'); const todo = []; for (let i = 0; i < n; i++) if (!m.chunks[i] || Object.keys(m.chunks[i].r).length < replicas) todo.push(i);
  let done = n - todo.length, skipped = done, t0 = Date.now(), bytes = 0, last = 0;
  await pool(todo, concurrency, async (i) => {
    const len = Math.min(chunk, size - i * chunk), buf = Buffer.alloc(len); await fh.read(buf, 0, len, i * chunk);
    const blob = await seal(key, buf), h = sha(blob), r = m.chunks[i]?.r || {};
    const order = backends.map((b, k) => backends[(k + i) % backends.length]);
    for (const b of order) { if (Object.keys(r).length >= replicas) break; if (r[b.name] !== undefined) continue; try { r[b.name] = await b.put(h, blob); } catch (e) { /* try next backend */ } }
    if (Object.keys(r).length < replicas) throw new Error('chunk ' + i + ' under-replicated');
    m.chunks[i] = { i, h, len, r }; done++; bytes += len;
    if (manifestPath && done - last >= 8) { last = done; await writeFile(manifestPath, JSON.stringify(m)); }
    onProgress?.({ done, n, skipped, mbps: bytes / 1048576 / ((Date.now() - t0) / 1000) });
  });
  await fh.close(); if (manifestPath) await writeFile(manifestPath, JSON.stringify(m)); return m;
}

// ranged read: yields plaintext for [start, end] inclusive, fetching only the chunks it needs, falling back to any replica
export async function* read(m, { backends, key, start = 0, end = m.size - 1 }) {
  const by = Object.fromEntries(backends.map(b => [b.name, b]));
  for (let i = Math.floor(start / m.chunk); i <= Math.floor(end / m.chunk); i++) {
    const c = m.chunks[i]; let plain = null;
    for (const [bn, ref] of Object.entries(c.r)) { try { const blob = await by[bn].get(ref); if (sha(blob) !== c.h) continue; plain = await unseal(key, blob); break; } catch (e) { } }
    if (!plain) throw new Error('chunk ' + i + ' unavailable on all replicas');
    const s = Math.max(start - i * m.chunk, 0), e = Math.min(end - i * m.chunk + 1, plain.length); yield plain.subarray(s, e);
  }
}
// repair: re-replicate chunks that lost a replica (checks has() where available, else trial get)
export async function repair(m, { backends, replicas = 2 }) {
  const by = Object.fromEntries(backends.map(b => [b.name, b])); let fixed = 0;
  for (const c of m.chunks) {
    for (const [bn, ref] of Object.entries(c.r)) { let ok = false; try { const b = await by[bn].get(ref); ok = sha(b) === c.h } catch (e) { } if (!ok) delete c.r[bn]; }
    if (Object.keys(c.r).length === 0) throw new Error('chunk ' + c.i + ' lost');
    if (Object.keys(c.r).length < replicas) { const [bn0, ref0] = Object.entries(c.r)[0]; const blob = await by[bn0].get(ref0); for (const b of backends) { if (c.r[b.name] === undefined && Object.keys(c.r).length < replicas) { c.r[b.name] = await b.put(c.h, blob); fixed++ } } }
  }
  return fixed;
}
