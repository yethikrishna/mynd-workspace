# Mynd Drive storage engine (slice 1)

AGPL-3.0. Chunked, encrypted, replicated file storage behind one backend interface.

- Files are split into 8 MB chunks, each encrypted with AES-256-GCM (per-file key) before it leaves the client.
- Each chunk is stored on at least 2 backends. A manifest lists chunk hashes and where each replica lives.
- Upload is parallel and resumable. Download streams and supports byte ranges. `repair()` restores lost replicas.
- Backends: local directory (test), Telegram bot channel. Interface: `put`, `get`, optional `has`, `usage`.
- There is no per-file size cap. Total size is bounded by the pooled free quotas of the backends, which is not "unlimited".

Measured on a 1 CPU sandbox (test1.mjs): 3 GB file, 2 local replicas, 218 MB/s upload, 276 MB/s full read, SHA-256 of the read-back equals the source, ranged reads across chunk boundaries verified, 25 deleted replicas repaired, wrong key rejected. Telegram plus local, 48 MB: 4.5 MB/s up, 3.4 MB/s down, byte-identical.

## Slice 2: in production (engine-server.mjs)

The engine now runs behind the Mynd Apps worker at https://apps.mynd.web.id/drive/engine.

- Worker routes under `/api/edrive`: start / status / chunk / complete / file / chunk GET / delete / abort.
- Chunk refs live in D1 (`drive2_file_chunks` + a dedup store keyed by ciphertext hash), so parallel chunk uploads cannot clobber one another, and identical chunks share one backend object.
- The browser encrypts each 8 MB chunk with AES-256-GCM before upload (same IV derivation as slice 1); the backend only ever stores ciphertext. Chunks are hash-verified on the way in and out.
- The Telegram bot token is a Worker secret, not in this repo.
- Interim: file keys are stored with the manifest until Mynd ID key-wrapping lands; one replica (Telegram) until a second free backend joins.
