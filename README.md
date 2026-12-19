# Aragon.ai — Async Photo Upload & Validation

Users upload up to 20 photos for AI-avatar training. The API accepts the upload immediately (`202`), validates every photo **asynchronously** in a background worker, and the React client streams progress live until each photo is **accepted** or **rejected with an exact reason**.

**Author:** Chittaranjan Sahoo · GitHub [@Chittaranjans](https://github.com/Chittaranjans)

```
┌──────────────────────┐   POST /api/uploads (multipart)    ┌───────────────────────────────┐
│  React client (5173) │ ─────────────────────────────────► │  Express API (4000)           │
│  • client pre-checks │ ◄───────────────────────────────── │  • multer (≤20 × 15 MB)       │
│  • XHR upload %      │      202 { uploadId }              │  • StorageProvider (local /   │
│  • poll every 1.5 s  │                                    │    Supabase)                  │
│  • ?upload= in URL   │   GET /api/uploads/:id (poll)      │  • Prisma → PostgreSQL        │
│  • 3 result sections │ ◄───────────────────────────────── │  • SequentialImageQueue       │
└──────────────────────┘   counts + grouped images          └──────────────┬────────────────┘
          ▲                                                                │ jobs (sequential, CPU-bound)
          │  <img src="…/files/…"> or Supabase public URL                  ▼
          └───────────────────────────────────────────────  Validation pipeline (src/validators)
                                                            1 format (magic bytes) + HEIC→JPEG
                                                            2 size & resolution (≥512×512)
                                                            3 blur (Laplacian variance)
                                                            4 duplicate (64-bit dHash)
                                                            5 face rules (TinyFaceDetector)
                                                            → ACCEPTED | REJECTED (+ code, reason, metrics)
```

## Repository layout

```
.
├── docker-compose.yml        # optional local Postgres 16 fallback (host port 5433, user/pass/db: argon)
├── server/
│   ├── prisma/               # schema + initial migration
│   ├── models/tiny_face_detector/   # committed weights (2 files)
│   ├── vendor/face-api.node.cjs     # committed pure-JS face-api bundle (see "Face detection")
│   ├── scripts/              # build-face-bundle.mjs, test-fixture generators
│   ├── src/
│   │   ├── routes/           # uploads.ts, images.ts, health.ts
│   │   ├── services/         # uploadQueue.ts, imageProcessor.ts
│   │   ├── validators/       # magicBytes, heic, dimensions, blur, dhash, face/, pipeline
│   │   ├── storage/          # StorageProvider interface + local & Supabase implementations
│   │   ├── middleware/       # multer wrapper, error handler
│   │   └── lib/              # config, logger, errors, filename, serialize
│   └── tests/                # 31 unit tests + fixtures
└── client/
    └── src/
        ├── hooks/useImageUpload.ts, useUploadHistory.ts   # upload, 1.5 s polling, ?upload= sync, delete, localStorage history
        ├── components/               # UploadPanel, SummaryCard, ImageSection, ImageCard, modal…
        └── lib/                      # api client, constants, formatting, client-side validation
```

## Quick start

Requirements: Node 20+ (tested on 24), npm. Docker is only needed if you prefer a local Postgres instead of Supabase.

```bash
# 1. API (terminal 1)
cd server
cp .env.example .env                       # then set DATABASE_URL (see "Database" below)
npm install
npm run prisma:generate                    # usually run automatically by postinstall
npm run prisma:deploy                      # applies prisma/migrations to the database
npm run dev                                # http://localhost:4000

# 2. Client (terminal 2)
cd client
npm install
npm run dev                                # http://localhost:5173  (Vite proxies /api → :4000)
```

**Database.** `server/.env` points at a hosted **Supabase Postgres** project (region `eu-west-1`) through its IPv4-compatible **session pooler**:

```
DATABASE_URL=postgresql://postgres.<project-ref>:<url-encoded-db-password>@aws-0-eu-west-1.pooler.supabase.com:5432/postgres?schema=public
```

The direct `db.<project-ref>.supabase.co` host resolves to IPv6 only, hence the pooler. Note that Supabase's default database is named `postgres` (not `argon`), and special characters in the DB password must be percent-encoded (`&`→`%26`, `$`→`%24`, `%`→`%25`). File storage remains on local disk (`STORAGE_PROVIDER=local`), so the migrated rows keep working with their existing `/files/...` URLs. The Supabase publishable/secret API keys and JWKS URL are not required for database access and are not stored by the app.

A local Postgres fallback is still available: `docker compose up -d`, then set `DATABASE_URL=postgresql://argon:argon@localhost:5433/argon?schema=public` and re-run `npm run prisma:deploy`.

`npm run build:face` regenerates `server/vendor/face-api.node.cjs`; the bundle is committed, so it is **not** required for a normal setup. The TinyFaceDetector weights are committed in `server/models/tiny_face_detector/`.

> **Windows note:** if `npm install` fails in esbuild's postinstall with exit code `3221225794`, run `npm install --ignore-scripts` (then `npm run prisma:generate` inside `server/`). Everything works with the prebuilt optional-dependency binaries.

**Production builds**

```bash
cd server && npm run build && npm start     # runs dist/index.js (NodeNext ESM, .js import paths)
cd client && npm run build                  # type-check (tsc) + Vite bundle in client/dist
```

### Configuration

All server variables are documented in `server/.env.example`. The important ones:

| Variable | Default | Notes |
| --- | --- | --- |
| `PORT` / `CLIENT_ORIGIN` | `4000` / `http://localhost:5173` | CORS allows the comma-separated origins |
| `DATABASE_URL` | hosted Supabase session-pooler URL (see "Database") | required; Postgres connection string used by Prisma (local fallback: `postgresql://argon:argon@localhost:5433/argon?schema=public`) |
| `STORAGE_PROVIDER` | `local` | `local` or `supabase` |
| `LOCAL_STORAGE_DIR` / `PUBLIC_BASE_URL` | `./storage` / `http://localhost:4000` | local files are served from `PUBLIC_BASE_URL/files/*` |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET` | — | required for `supabase`; use the server-side service-role key, never in the client. Bucket must be public so stored `Image.url`s are directly previewable. |
| `MAX_FILE_SIZE_MB`, `MAX_FILES_PER_UPLOAD` | `15`, `20` | enforced by multer and mirrored in the UI |
| `MIN_FILE_SIZE_BYTES`, `MIN_DIMENSION_PX` | `10240`, `512` | size + resolution gate |
| `BLUR_THRESHOLD`, `BLUR_ANALYSIS_WIDTH` | `100`, `500` | Laplacian-variance blur gate |
| `DUPLICATE_HAMMING_THRESHOLD` | `10` | dHash Hamming distance ≤ threshold ⇒ `DUPLICATE` |
| `MIN_FACE_AREA_RATIO` | `0.04` | largest face must cover ≥ 4% of the frame |
| `FACE_MODEL_DIR` | `<server>/models/tiny_face_detector` | optional override |

Client build-time override: `VITE_API_BASE_URL` (defaults to same-origin `/api`).

## API reference

Base URL `http://localhost:4000`. Errors always have the shape `{ "error": { "code": "…", "message": "…" } }`.

| Method & path | Success | Notes |
| --- | --- | --- |
| `POST /api/uploads` | `202` · `Location: /api/uploads/:id` · `{ "uploadId": "…" }` | `multipart/form-data`, field **`files`** (repeat per file). Buffers are stored, rows inserted as `PENDING`, ids queued, response returned immediately. `400 NO_FILES`, `400 TOO_MANY_FILES`, `413 FILE_TOO_LARGE`, `502 STORAGE_UNAVAILABLE`. |
| `GET /api/uploads/:id` | `200` · `{ upload, counts, groups }` | One consistent snapshot for the UI. `counts = { total, pending, processing, accepted, rejected }`; `groups = { processing, accepted, rejected }` (processing holds both `PENDING` and `PROCESSING`). `404 UPLOAD_NOT_FOUND`. |
| `GET /api/images` | `200` · `{ items, nextCursor, hasMore }` | Cursor pagination, newest first. Query: `uploadId`, `status` (`PENDING\|PROCESSING\|ACCEPTED\|REJECTED`), `limit` (1–100, default 20), `cursor` (last item's `id`; page 1 omits it). Invalid values → `400 INVALID_QUERY` / `INVALID_CURSOR`. |
| `GET /api/images/:id` | `200` · `{ image }` | `404 IMAGE_NOT_FOUND`. |
| `DELETE /api/images/:id` | `204` (no body) | Deletes the DB row first, then the stored blob (blob cleanup failure is logged, not surfaced). `404 IMAGE_NOT_FOUND`. |
| `GET /api/health` | `200` `{ status: "ok", db: "up", … }` | `503` when the database ping fails. |
| `GET /files/*` | stored blob | Local storage provider only. `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, immutable caching. |

Image object (internal `storageKey` is never exposed):

```json
{
  "id": "…", "uploadId": "…", "originalName": "single-face.jpg",
  "url": "http://localhost:4000/files/<uploadId>/<id>.jpg",
  "mimeType": "image/jpeg", "fileSize": 91234, "width": 800, "height": 800,
  "status": "ACCEPTED", "rejectionCode": null, "rejectionReason": null,
  "perceptualHash": "193c34b27775d898",
  "metadata": { "blurScore": 151.01, "faceCount": 1, "faceAreaRatio": 0.0568 },
  "createdAt": "…", "updatedAt": "…"
}
```

`status` lifecycle: `PENDING → PROCESSING → ACCEPTED | REJECTED`. Unexpected infrastructure failures while validating mark the image `REJECTED` with `rejectionCode: "PROCESSING_ERROR"`.

### Try it with curl

```bash
# upload
UPLOAD_ID=$(curl -s -F files=@server/tests/fixtures/single-face.jpg \
  -F files=@server/tests/fixtures/blurry.jpg \
  http://localhost:4000/api/uploads | node -pe "JSON.parse(require('fs').readFileSync(0)).uploadId")

# poll (repeat after a second or two)
curl -s http://localhost:4000/api/uploads/$UPLOAD_ID

# list / filter / paginate
curl -s "http://localhost:4000/api/images?status=REJECTED&limit=10"
curl -s "http://localhost:4000/api/images?uploadId=$UPLOAD_ID&cursor=<lastId>"

# delete
curl -s -X DELETE -o /dev/null -w "%{http_code}\n" http://localhost:4000/api/images/<imageId>
```

## Validation pipeline

Steps run cheapest-first inside `runValidationPipeline` and **short-circuit on the first failure**:

1. **Format — magic bytes** (never the extension or client MIME): JPEG (`FF D8 FF`), PNG, HEIC/HEIF (`ftyp` + brand). Anything else ⇒ `INVALID_FORMAT`.
   **HEIC** is converted to JPEG immediately (`heic-convert`); the converted JPEG is stored under a new key, the row's `url`/`mimeType`/`storageKey` are repointed before further checks, and the original HEIC blob is deleted. An undecodable HEIC ⇒ `INVALID_FORMAT` ("could not be decoded").
2. **Size & resolution** — file `< 10 KB` ⇒ `TOO_SMALL`; pixel dimensions (EXIF orientation applied) `< 512` on either side ⇒ `TOO_SMALL`.
3. **Blur** — variance of a 3×3 Laplacian on a grayscale copy resized to 500 px wide; below `BLUR_THRESHOLD` (100) ⇒ `BLURRY`. Score is rounded to 2 decimals and stored.
4. **Duplicate** — 64-bit difference hash (dHash) compared against **all currently `ACCEPTED` images** (including ones accepted earlier in the same batch); Hamming distance ≤ 10 ⇒ `DUPLICATE`. Closest distance is stored.
5. **Face rules** — TinyFaceDetector (tfjs, `inputSize 320`, `inferenceWidth 640`, score threshold `0.5`): 0 faces ⇒ `NO_FACE`; >1 face ⇒ `MULTIPLE_FACES`; largest face area `< 4%` of the frame ⇒ `FACE_TOO_SMALL`. Otherwise `ACCEPTED`.

Debug metrics (`metadata`: `blurScore`, `faceCount`, `faceAreaRatio`, `hammingDistance`) are persisted with every row and shown as compact hints on the cards and in full in the preview modal.

| Code | Meaning |
| --- | --- |
| `INVALID_FORMAT` | Not a decodable JPG/PNG/HEIC |
| `TOO_SMALL` | File < 10 KB or resolution < 512×512 |
| `BLURRY` | Sharpness score below threshold |
| `DUPLICATE` | dHash within distance 10 of an accepted photo |
| `NO_FACE` | No face detected |
| `MULTIPLE_FACES` | More than one face detected |
| `FACE_TOO_SMALL` | Largest face covers less than 4% of the image |
| `PROCESSING_ERROR` | Unexpected server-side failure during validation |

### Reliability & failure handling

- **Sequential in-process queue** (`SequentialImageQueue`): work is claimed from Postgres (`PENDING → PROCESSING` with an atomic `updateMany`), so concurrent requests or a double enqueue cannot process the same image twice. Face detection is CPU-bound; running one job at a time keeps latency predictable.
- **Crash recovery**: on boot `requeueStaleImages` resets rows stuck in `PROCESSING` back to `PENDING` and re-enqueues every `PENDING` row.
- **Graceful shutdown**: `SIGINT`/`SIGTERM` stops accepting connections, drains the current job, disconnects Prisma and exits (15 s hard deadline).
- **Deletes during processing** are detected (`ImageDeletedError`) and stop quietly; blobs created meanwhile are cleaned up.
- **Rollbacks**: a failed DB insert after storing blobs deletes the blobs; a failed blob write returns `502 STORAGE_UNAVAILABLE`.
- `DELETE /api/images/:id` removes the user-visible row first, then the blob.

## Frontend

Vite + React 19 + TypeScript (strict) + Tailwind CSS v4, Inter font, lucide icons. State lives in `useImageUpload`; components are presentation-only.

- **Staging & client-side validation** — selected/dropped files are sniffed locally (first 64 bytes: JPEG/PNG/HEIC brands), checked for 0-byte / >15 MB, and capped at 20 per batch. Invalid files never reach the network and are listed as dismissible amber errors. Previews use `URL.createObjectURL` (HEIC shows a placeholder until the server converts it).
- **Upload** — `XMLHttpRequest` with real upload progress, then the `uploadId` is written to `?upload=…` via `history.replaceState`.
- **Polling** — `GET /api/uploads/:id` immediately and then every 1.5 s until `pending + processing === 0`. Transient network errors show a retry notice; a `404` clears the URL param and explains that the upload no longer exists. Refreshing a `?upload=<id>` URL resumes tracking/fetches the finished result (also lets you share a result).
- **Sections** — summary card with count tiles and a segmented progress bar (emerald accepted / rose rejected / amber pulsing in-progress), then always-visible **Processing**, **Accepted**, and **Rejected** sections (in that order) with empty states and a `0` count.
- **Image cards** — square preview (lazy-loaded), status check/cross/spinner badge, filename, rejection-code pill, prominent reason box for rejections, compact metrics line (`sharp 151.0 · faces 1 · face 5.7%`), format + size; trash button reveals an inline "Remove this photo?" confirm overlay; delete is applied optimistically (no refetch needed).
- **Preview modal** — click a previewable image for a full lightbox (portalled, Esc/backdrop close, scroll lock, focus on close button): large image, status/reason, format, dimensions, sharpness, faces, face area, duplicate Δ, perceptual hash, upload time, and a two-step delete action.
- **Upload history** — every upload the browser polls or starts is saved to `localStorage` (latest 20, newest first) with preview thumbnail, photo count, and accepted/rejected/checking chips. The landing page lists them so any past upload can be reopened (it updates `?upload=` and reloads live status); entries can be removed individually or all at once with an inline confirmation, and missing uploads (404) drop out of history automatically. History is per-browser — clearing it never deletes photos on the server; uploads in other browsers/devices are not listed.
- **Accessibility/responsiveness** — semantic landmarks, labelled buttons/regions, `aria-live` for upload errors, progressbar roles, visible focus rings, reduced-motion media query, 2→3→4 column card grids; modal stacks on mobile.

Build/typecheck: `cd client && npm run build`.

## Tests & fixtures

```bash
cd server
npm test                # 31 unit tests: validators, pipeline, queue
npm run typecheck
```

- `tests/validators.test.ts` — magic bytes, HEIC conversion errors, dimensions/orientation, blur, dHash, HEIC helper.
- `tests/pipeline.test.ts` — every rejection code/short-circuit, metrics recording, HEIC repointing, duplicate comparison set.
- `tests/queue.test.ts` — sequential execution, error isolation, idle draining, pending counts.
- `tests/helpers.ts` — in-memory storage, stub face detector, fixture loader.

Fixtures in `server/tests/fixtures/` (generated by `scripts/make-test-fixtures.mjs`, re-inspect scores with `npx tsx scripts/inspect-fixtures.ts`):

| Fixture | Expected outcome |
| --- | --- |
| `single-face.jpg` (800×800) | `ACCEPTED` — the only photo accepted in a fresh database |
| `single-face-copy.jpg` — re-encoded copy | `REJECTED / DUPLICATE` (Δ 0, after `single-face.jpg` is accepted) |
| `group.jpg` — three people | `REJECTED / MULTIPLE_FACES` |
| `no-face.jpg` | `REJECTED / NO_FACE` |
| `blurry.jpg` | `REJECTED / BLURRY` (score ≈ 3.9) |
| `small.jpg` (400×400) | `REJECTED / TOO_SMALL` |
| `face-too-small.jpg` | `REJECTED / FACE_TOO_SMALL` (1.5%) |
| `tiny.png` (238 B) | `REJECTED / TOO_SMALL` (file size) |
| `not-an-image.jpg`, `pixel.gif` | rejected client-side before upload; via API `REJECTED / INVALID_FORMAT` |
| `sample.heic` (1280×854) | converted to JPEG, row URL/key repointed, original removed ⇒ `REJECTED / NO_FACE` |

`single-face-copy.jpg`, `group.jpg`, `face-too-small.jpg` and the HEIC conversion take ~0.5–2.5 s each; the rest complete in tens of milliseconds. Note that duplicates are checked against **all** accepted photos in the database, so re-uploading `single-face.jpg` later in another batch is also `DUPLICATE` until the earlier accepted row is deleted.

## Design decisions & trade-offs

- **Async from the start, but no external queue.** A DB-backed state machine plus an in-process sequential worker gives immediate `202` responses, crash recovery, and atomic claiming with zero extra infrastructure. It is single-process by design; scaling out requires a cross-process claim/lease (e.g. `SELECT … FOR UPDATE SKIP LOCKED` / `pg-boss` / BullMQ with a Redis backend) — the `queue.ts`/`services` boundary is where that swap happens. There is no automatic retry of `PROCESSING_ERROR` rows (they surface honestly as rejected with that code).
- **Hosted Postgres on Supabase.** The database runs on Supabase (PostgreSQL 17, `eu-west-1`) and is reached through the session pooler on port 5432, which supports Prisma's prepared statements and migrations without extra `pgbouncer=true` flags. The original local test data (upload + images, including every validation outcome) was copied over with `pg_dump`/`psql`; the local Docker Postgres stays available as a disposable fallback thanks to `docker-compose.yml`. Only the DB password is needed for database access — the Supabase `sb_publishable_…` / `sb_secret_…` API keys and JWKS URL are unrelated to Postgres and are not stored.
- **`StorageProvider` interface** keeps routes, pipeline and deletion logic identical for local disk and Supabase Storage. Local disk is for development only (single node, no CDN). In production, prefer `STORAGE_PROVIDER=supabase` with a public bucket, or move to signed URLs / CDN.
- **HEIC → JPEG at the edge of validation** means browsers and downstream training always see JPEG/PNG, and the original HEIC is deleted to avoid orphaned blobs. The row is repointed before the remaining checks so mid-pipeline crashes leave a consistent, viewable record.
- **Server is the source of truth.** The client's magic-byte sniffing, size and count checks only improve feedback; every rule is enforced again server-side.
- **Face detection without native TensorFlow builds.** `@vladmandic/face-api`'s Node entry points require `@tensorflow/tfjs-node` (native binary) and crash on plain `@tensorflow/tfjs`. `scripts/build-face-bundle.mjs` bundles `face-api.esm-nobundle.js` with pure-JS tfjs (`tf.node.js`) into `vendor/face-api.node.cjs`, stubbing unused webgl/wasm backends. The model is warmed up at boot so the first upload is not penalised. Pure-JS CPU inference takes ~0.5–2.5 s per photo on this machine; production would use a native/GPU backend and/or a more accurate model (e.g. SSD MobileNet / MediaPipe) behind the same `FaceDetector` interface.
- **Duplicate detection uses a 64-bit dHash** (fast, zero dependencies) rather than embeddings. It catches re-compressed/re-uploads (Δ 0 here) but is not semantic. dHash is computed on the working JPEG so converted HEICs are covered.
- **Deletes are row-first, blob-second, best-effort.** Users immediately lose the photo; a failed blob delete is logged for a future orphan-sweeper rather than failing the request or resurrecting the row.
- **Uploads are buffered in memory** by multer (`memoryStorage`) because they are capped at 20 × 15 MB; multer enforces limits while streaming so a single request cannot grow without bound. A production deployment should stream to object storage (e.g. S3 presigned multipart) and validate from the stored object.

### Known limitations / next steps

- No authentication, per-user ownership, rate limiting, or upload-deletion endpoint yet; every client can list all images in the pool.
- Removed blobs after a failed storage delete are not retried (would need a periodic sweeper that cross-checks storage keys).
- Duplicate detection is global across all accepted photos and ignores a deleted accepted photo's history once its row is gone.
- No processing concurrency setting: one worker, one job at a time (a deliberate v1 trade-off for CPU-bound inference).
- With more time: DB lease-based multi-instance workers, signed URLs, virus/malware scanning, structured request logging/metrics, integration tests against Postgres + real storage, and image EXIF privacy stripping on stored originals.
