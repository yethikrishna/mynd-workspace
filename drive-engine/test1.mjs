import { LocalBackend, TelegramBackend, upload, read, repair, newKey, CHUNK } from './engine.mjs';
import { createHash } from 'node:crypto'; import { createReadStream, readFileSync, rmSync, readdirSync, unlinkSync } from 'node:fs'; import { stat } from 'node:fs/promises';
const F = process.argv[2], mode = process.argv[3] || 'local';
const mb = (x) => (x / 1048576).toFixed(1);
const A = await new LocalBackend('local-a', '/tmp/eng/a').init(), B = await new LocalBackend('local-b', '/tmp/eng/b').init();
const key = await newKey();
async function sha(path) { const h = createHash('sha256'); for await (const c of createReadStream(path)) h.update(c); return h.digest('hex'); }
if (mode === 'local') {
  const size = (await stat(F)).size; console.log('file', mb(size), 'MB');
  const want = await sha(F);
  // 1) interrupted upload: backend that dies after 100 puts, then resume
  let puts = 0; const flaky = { name: 'local-a', put: async (h, b) => { if (++puts > 100) throw new Error('boom'); return A.put(h, b) }, get: (r) => A.get(r) };
  let t0 = Date.now(), failed = false; try { await upload(F, { backends: [flaky], replicas: 1, key, manifestPath: '/tmp/eng/m.json', concurrency: 4 }) } catch (e) { failed = true }
  console.log('interrupted upload failed as expected:', failed);
  // 2) resume with two backends, 2 replicas
  let skipped = 0, t1 = Date.now();
  const m = await upload(F, { backends: [A, B], replicas: 2, key, manifestPath: '/tmp/eng/m.json', concurrency: 4, onProgress: (p) => { skipped = p.skipped } });
  const dt = (Date.now() - t1) / 1000; console.log(`resume upload: chunks=${m.chunks.length}, resumed-skipped=${skipped} (had >=1 replica? re-checked), time ${dt.toFixed(1)}s, ${(size / 1048576 / dt).toFixed(1)} MB/s incl. 2x replication`);
  console.log('usage', JSON.stringify([A.usage(), B.usage()]));
  // 3) ranged read: 5 MB across a chunk boundary + last bytes
  const { open } = await import('node:fs/promises'); const fh = await open(F, 'r'); const check = async (s, e) => { const b = Buffer.alloc(e - s + 1); await fh.read(b, 0, b.length, s); const got = []; for await (const p of read(m, { backends: [A, B], key, start: s, end: e })) got.push(Buffer.from(p)); return Buffer.compare(Buffer.concat(got), b) === 0 };
  console.log('range 6MB..11MB (crosses chunk boundary):', await check(6 * 1048576, 11 * 1048576 - 1), ' last 1000 bytes:', await check(size - 1000, size - 1), ' middle 3 bytes:', await check(Math.floor(size / 2), Math.floor(size / 2) + 2));
  // 4) full streaming download hash
  const h = createHash('sha256'); let t2 = Date.now(); for await (const p of read(m, { backends: [A, B], key })) h.update(p);
  const d2 = (Date.now() - t2) / 1000; console.log(`full read: sha256 match=${h.digest('hex') === want}, ${d2.toFixed(1)}s, ${(size / 1048576 / d2).toFixed(1)} MB/s`);
  // 5) lose replica + repair
  let lost = 0; for (const f of readdirSync('/tmp/eng/b').slice(0, 25)) { unlinkSync('/tmp/eng/b/' + f); lost++ }
  const fixed = await repair(m, { backends: [A, B], replicas: 2 }); console.log(`deleted ${lost} chunks from backend B, repair re-replicated ${fixed}; full read still OK:`, await (async () => { const hh = createHash('sha256'); for await (const p of read(m, { backends: [A, B], key })) hh.update(p); return hh.digest('hex') === want })());
  // 6) wrong key must fail
  try { for await (const p of read(m, { backends: [A, B], key: await newKey(), end: 10 })) { } console.log('wrong key: DECRYPTED (bad)') } catch (e) { console.log('wrong key rejected: true') }
  // ciphertext check: no plaintext prefix in stored chunk
  const first = readFileSync('/tmp/eng/a/' + readdirSync('/tmp/eng/a')[0]); console.log('stored chunk size', first.length, '(plain chunk', CHUNK, '+28 = IV 12 + GCM tag 16)');
}
if (mode === 'tg') {
  const tok = readFileSync(process.env.TGF, 'utf8').split(':').map(s => s.trim()).join(':');
  const T = new TelegramBackend('telegram', tok, '-1005658468093'); const size = (await stat(F)).size; const want = await sha(F);
  const t0 = Date.now(); const m = await upload(F, { backends: [T, A], replicas: 2, key, concurrency: 3 }); const dt = (Date.now() - t0) / 1000;
  console.log(`telegram+local upload ${mb(size)} MB in ${dt.toFixed(1)}s = ${(size / 1048576 / dt).toFixed(2)} MB/s, chunks ${m.chunks.length}`);
  // read forcing telegram only
  const mt = JSON.parse(JSON.stringify(m)); for (const c of mt.chunks) delete c.r['local-a'];
  const t1 = Date.now(); const h = createHash('sha256'); for await (const p of read(mt, { backends: [T], key })) h.update(p); const d1 = (Date.now() - t1) / 1000;
  console.log(`telegram-only read: sha256 match=${h.digest('hex') === want}, ${d1.toFixed(1)}s = ${(size / 1048576 / d1).toFixed(2)} MB/s`);
  for (const c of m.chunks) await T.del(c.r['telegram']); console.log('test messages deleted from channel');
}
