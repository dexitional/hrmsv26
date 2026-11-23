# AGENT.md — AI Video Interview Module (Hybrid VPS Local Storage + Cloudflare Worker/DO)

## 1. Deployment & Architecture Context
This repository is an existing **TanStack + Hono monorepo deployed on a VPS managed by PM2 and Nginx**.
- **VPS App (Existing TanStack + Hono via PM2/Nginx):**
  - Serves all frontend routes (`/interview/$interviewId`, `/dashboard/interviews/*`).
  - Owns PostgreSQL (`pgvector` + Drizzle) and recruiter authentication.
  - **Local Video Recording Storage:** Receives live `MediaRecorder` video/audio chunks from the candidate's browser, writes them directly to the VPS local filesystem (`./storage/recordings/`), and finalizes seekable `.mp4` files using `ffmpeg` (with HTTP `Range` support for instant recruiter timestamp seeking).
- **Companion Cloudflare Worker (`apps/interview-worker`):**
  - Lightweight Cloudflare Worker hosting `InterviewAgentDO` (Durable Object).
  - Maintains persistent WebSocket connections to **Cloudflare RealtimeKit**, runs edge STT/LLM/TTS via **Workers AI**, drives the **Simli** real-time avatar, and posts final transcripts back to the VPS.

## 2. Prerequisites on VPS
Ensure `ffmpeg` is installed on the VPS so streamed WebM/MP4 chunks are remuxed with `faststart` metadata (required for HTML5 `<video>` timestamp seeking):
```bash
sudo apt update && sudo apt install -y ffmpeg
mkdir -p /var/www/app/storage/recordings
```
*(Ensure PM2 runs with a `cwd` or `RECORDINGS_DIR` env variable pointing to a persistent directory outside the build folder so deployments do not wipe saved videos).*

## 3. Monorepo Directory Structure
```text
├── storage/
│   └── recordings/                             # Persistent local folder for .mp4 interviews (gitignored)
├── apps/
│   ├── web/ (existing TanStack + Hono VPS app)
│   │   ├── src/
│   │   │   ├── features/interviews/
│   │   │   │   ├── components/
│   │   │   │   │   ├── InterviewRoom.tsx       # RealtimeKit + Simli Avatar + Local Chunk Recorder
│   │   │   │   │   ├── PreflightCheck.tsx      # Mic/cam test & recording consent
│   │   │   │   │   └── ScorecardPlayer.tsx     # Local MP4 player + clickable rubric timestamps
│   │   │   │   └── server/
│   │   │   │       ├── realtimekit.ts          # Create RealtimeKit meetings & participant tokens
│   │   │   │       ├── localRecorder.ts        # Append incoming chunks + FFmpeg MP4 finalizer
│   │   │   │       └── evaluator.ts            # Post-interview Zod structured JSON scoring
│   │   │   └── routes/
│   │   │       ├── interview.\$interviewId.tsx  # Candidate full-screen interview route
│   │   │       └── dashboard/interviews/...    # Recruiter management & review routes
│   └── interview-worker/                       # Companion Cloudflare Worker + DO
│       ├── wrangler.jsonc
│       ├── package.json
│       └── src/
│           ├── index.ts                        # HTTP trigger to wake DO + exports InterviewAgentDO
│           └── InterviewAgentDO.ts             # Stateful WebSocket + SQLite AI Interviewer
```

## 4. Environment Variables

### A. Existing VPS App (`.env` loaded by PM2)
```env
# Local Storage Path (must be outside Vite/TanStack build output directory)
RECORDINGS_DIR=/var/www/app/storage/recordings

# Cloudflare RealtimeKit
CF_ACCOUNT_ID=
CF_REALTIME_APP_ID=
CF_REALTIME_API_TOKEN=

# Companion Worker Bridge
INTERVIEW_WORKER_URL=https://workers.dev
INTERVIEW_WORKER_SECRET=

# Post-Interview Grading
OPENAI_API_KEY=
```

### B. Companion Cloudflare Worker (`apps/interview-worker/wrangler.jsonc`)
```jsonc
{
  "name": "interview-agent-worker",
  "main": "src/index.ts",
  "compatibility_date": "2026-11-01",
  "compatibility_flags": ["nodejs_compat"],
  "durable_objects": {
    "bindings": [
      {
        "name": "INTERVIEW_AGENT",
        "class_name": "InterviewAgentDO"
      }
    ]
  },
  "migrations": [
    {
      "tag": "v1",
      "new_sqlite_classes": ["InterviewAgentDO"]
    }
  ],
  "ai": {
    "binding": "AI"
  }
}
```

## 5. Step-by-Step Implementation

### Phase 1: VPS Database Schema (`pgvector` + Drizzle)
Add to your existing PostgreSQL Drizzle schema:
1. Enable `CREATE EXTENSION IF NOT EXISTS vector;`.
2. Tables:
   - `positions`: `id` (uuid PK), `title` (text), `department` (text), `systemPersona` (text), `createdAt` (timestamp).
   - `positionQuestions`: `id` (uuid PK), `positionId` (FK), `orderIndex` (int), `questionText` (text), `expectedSignals` (jsonb `string[]`), `followUpTrigger` (text, nullable), `maxScore` (int, default 5).
   - `knowledgeChunks`: `id` (uuid PK), `positionId` (FK), `content` (text), `embedding` (`vector(1536)`).
   - `interviews`: `id` (uuid PK), `positionId` (FK), `candidateName` (text), `realtimeMeetingId` (text, unique), `localVideoFilename` (text, nullable), `transcript` (jsonb), `evaluationReport` (jsonb), `status` (`pending` | `in_progress` | `processing` | `completed`), `createdAt` (timestamp).

### Phase 2: VPS Hono Routes (Local Streaming Recorder & Video Range Server)
Add these endpoints to your existing Hono server on the VPS:
1. `POST /api/interviews/:id/start`:
   - Creates a **Cloudflare RealtimeKit** meeting (`POST https://cloudflare.com`) and candidate `authToken`.
   - Wakes the Durable Object at `${INTERVIEW_WORKER_URL}/sessions/start`.
   - Initializes an empty temp file `${RECORDINGS_DIR}/${id}.webm` on the VPS disk.
2. `POST /api/interviews/:id/recording-chunk`:
   - Receives binary `Blob` chunks (`audio/webm` / `video/webm`) sent every 3 seconds from the candidate's browser `MediaRecorder`.
   - Appends bytes directly to `${RECORDINGS_DIR}/${id}.webm` using `node:fs/promises` (`appendFile`).
   - *(Note: Validate a short-lived candidate upload token so unauthorized users cannot write files to disk).*
3. `POST /api/interviews/:id/finalize-recording`:
   - Called when the candidate clicks "End Interview" (or automatically triggered when `InterviewAgentDO` completes).
   - Spawns `ffmpeg -i ${id}.webm -c:v libx264 -preset veryfast -movflags +faststart -c:a aac ${id}.mp4` via `node:child_process`, deletes the `.webm` temp file, and updates `localVideoFilename = "${id}.mp4"` in Postgres.
4. `GET /api/interviews/:id/video` (Recruiter Auth Required):
   - Streams `${RECORDINGS_DIR}/${id}.mp4` from local disk with proper **HTTP `206 Partial Content` (`Range` header)** support so HTML5 `<video>` scrubbing and timestamp jumps work smoothly.
5. `POST /api/internal/interviews/:id/rag-search` & `POST /api/internal/interviews/:id/complete`:
   - Authenticated via `INTERVIEW_WORKER_SECRET` for `InterviewAgentDO` to run `pgvector` queries and submit the final transcript for `evaluateInterview(id)`.

### Phase 3: Companion Cloudflare Worker (`apps/interview-worker`)
Implement `InterviewAgentDO extends DurableObject<Env>`:
- Persists `questions_queue`, `system_persona`, and `transcript_log` in DO SQLite (`ctx.storage.sql`).
- Sets a 20-minute safety alarm (`ctx.storage.setAlarm(Date.now() + 20 * 60 * 1000)`).
- Connects via WebSocket to the RealtimeKit meeting as a hidden AI participant.
- On candidate `transcript.final`: queries VPS `rag-search` if needed -> generates concise response via `env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', ...)` -> synthesizes audio via `@cf/deepgram/aura-1` -> streams PCM audio to **Simli** for real-time avatar lip-sync.
- On interview completion: posts full timestamped transcript to `${VPS_CALLBACK_URL}/api/internal/interviews/${id}/complete`.

### Phase 4: Nginx Configuration Update on VPS
Ensure Nginx allows chunk uploads and supports video byte-range streaming without buffering delays:
```nginx
location /api/interviews/ {
    proxy_pass http://localhost:3000; # Your Hono/TanStack PM2 port
    client_max_body_size 25M;        # Allow video chunk uploads
    proxy_request_buffering off;     # Stream chunks straight to Node/Hono
    proxy_buffering off;             # Smooth HTTP 206 video range streaming
}
```

### Phase 5: TanStack Frontend Components
1. **`InterviewRoom.tsx` (`/interview/$interviewId`):**
   - Captures the candidate's local webcam + microphone stream (and optionally mixes in the AI avatar audio via Web Audio API `AudioContext.createMediaStreamDestination()` so the saved MP4 has **both** sides of the conversation).
   - Runs `new MediaRecorder(combinedStream, { mimeType: 'video/webm;codecs=vp8,opus' })` with `recorder.start(3000)` to POST chunks every 3 seconds to `/api/interviews/${id}/recording-chunk`.
   - Calls `/api/interviews/${id}/finalize-recording` on session end.
2. **`ScorecardPlayer.tsx` (`/dashboard/interviews/$interviewId`):**
   - Renders `<video ref={videoRef} src={`/api/interviews/${id}/video`} controls />` alongside the structured AI evaluation report.
   - Clicking any question in `questionBreakdown` sets `videoRef.current.currentTime = item.timestampSeconds`.
