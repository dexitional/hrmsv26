# AGENT.md — AI Video Interview Module (Hybrid VPS Local Storage via RealtimeKit Webhook)

## 1. Deployment & Architecture Context
This repository is an existing **TanStack + Hono monorepo deployed on a VPS managed by PM2 and Nginx**.
Do **not** migrate the main TanStack/Hono app off the VPS. Instead, use a **Hybrid Architecture**:
1. **VPS App (Existing TanStack + Hono via PM2/Nginx):**
   - Serves all frontend routes (`/interview/$interviewId`, `/dashboard/interviews/*`).
   - Owns PostgreSQL (`pgvector` + Drizzle) and recruiter authentication.
   - **Server-Side Recording Download & Local Playback:** Starts cloud recording on **Cloudflare RealtimeKit**, listens for the `recording.statusUpdate` (`UPLOADED`) webhook, downloads the finalized `.mp4` directly onto the VPS local filesystem (`./storage/recordings/`), and serves it to recruiters with HTTP `206` byte-range streaming.
2. **Companion Cloudflare Worker (`apps/interview-worker`):**
   - Lightweight Cloudflare Worker hosting `InterviewAgentDO` (Durable Object).
   - Maintains persistent WebSocket connections to **Cloudflare RealtimeKit**, runs edge STT/LLM/TTS via **Workers AI**, drives the **Simli** real-time avatar, and posts final transcripts back to the VPS.

## 2. Prerequisites on VPS
Create a persistent directory outside your Vite/TanStack build output folder so deployments never overwrite saved candidate videos:
```bash
mkdir -p /var/www/app/storage/recordings
```
*(No `ffmpeg` transcoding or `MediaRecorder` chunking is required on the VPS because Cloudflare RealtimeKit produces a ready-to-stream `.mp4` with `faststart` metadata).*

## 3. Monorepo Directory Structure
```text
├── storage/
│   └── recordings/                             # Persistent local folder for .mp4 interviews (gitignored)
├── apps/
│   ├── web/ (existing TanStack + Hono VPS app)
│   │   ├── src/
│   │   │   ├── features/interviews/
│   │   │   │   ├── components/
│   │   │   │   │   ├── InterviewRoom.tsx       # RealtimeKit + Simli Avatar + PiP Webcam UI
│   │   │   │   │   ├── PreflightCheck.tsx      # Mic/cam test & recording consent
│   │   │   │   │   └── ScorecardPlayer.tsx     # Local MP4 player + clickable rubric timestamps
│   │   │   │   └── server/
│   │   │   │       ├── realtimekit.ts          # Create meetings, start recording, download MP4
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
# Local Storage Path (must be outside Vite/TanStack build directory)
RECORDINGS_DIR=/var/www/app/storage/recordings

# Cloudflare RealtimeKit
CF_ACCOUNT_ID=
CF_REALTIME_APP_ID=
CF_REALTIME_API_TOKEN=
CF_REALTIME_WEBHOOK_SECRET= # For verifying incoming RealtimeKit webhooks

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
*(Secrets on CF Worker via `wrangler secret put`: `CF_REALTIME_APP_ID`, `CF_REALTIME_API_TOKEN`, `SIMLI_API_KEY`, `SIMLI_FACE_ID`, `VPS_CALLBACK_URL`, `INTERVIEW_WORKER_SECRET`).*

## 5. Step-by-Step Implementation

### Phase 1: VPS Database Schema (`pgvector` + Drizzle)
Add to your existing PostgreSQL Drizzle schema:
1. Enable `CREATE EXTENSION IF NOT EXISTS vector;`.
2. Tables:
   - `positions`: `id` (uuid PK), `title` (text), `department` (text), `systemPersona` (text), `createdAt` (timestamp).
   - `positionQuestions`: `id` (uuid PK), `positionId` (FK), `orderIndex` (int), `questionText` (text), `expectedSignals` (jsonb `string[]`), `followUpTrigger` (text, nullable), `maxScore` (int, default 5).
   - `knowledgeChunks`: `id` (uuid PK), `positionId` (FK), `content` (text), `embedding` (`vector(1536)`).
   - `interviews`: `id` (uuid PK), `positionId` (FK), `candidateName` (text), `realtimeMeetingId` (text, unique), `realtimeRecordingId` (text, nullable), `localVideoFilename` (text, nullable), `transcript` (jsonb), `evaluationReport` (jsonb), `status` (`pending` | `in_progress` | `processing` | `completed`), `createdAt` (timestamp).

### Phase 2: VPS Hono Routes (RealtimeKit Recording & Webhook Downloader)
Add these routes to your existing Hono server on the VPS:
1. `POST /api/interviews/:id/start`:
   - Fetch interview + ordered `positionQuestions` + `systemPersona` from Postgres.
   - **Create Meeting:** Call `POST https://cloudflare.com` to get `meetingId`.
   - **Start Server-Side Recording:** Call `POST https://cloudflare.com` with `{ meeting_id: meetingId }` (without external S3 config so RealtimeKit hosts the temporary download URL). Save `realtimeRecordingId` on the `interviews` row.
   - **Add Candidate Participant:** Generate candidate `authToken`.
   - **Wake Durable Object:** Call `POST ${INTERVIEW_WORKER_URL}/sessions/start` passing `{ interviewId, meetingId, candidateName, systemPersona, questions }`.
   - Return `{ authToken, meetingId }` to the TanStack frontend.
2. `POST /api/webhooks/realtimekit` (Public Webhook Endpoint):
   - Verify webhook signature using `CF_REALTIME_WEBHOOK_SECRET`.
   - Listen for event `recording.statusUpdate` where `data.status === 'UPLOADED'`:
     - Extract `downloadUrl = data.download_url` and match `meeting_id` to your `interviews` table.
     - Stream-download the `.mp4` directly onto the VPS local filesystem using `node:stream/promises` (`pipeline(res.body, fs.createWriteStream(path.join(RECORDINGS_DIR, `${interview.id}.mp4`)))`) so large videos never buffer in RAM.
     - Update `localVideoFilename = "${interview.id}.mp4"` in Postgres.
   - Listen for event `meeting.ended`:
     - Ensure interview status moves to `processing` if not already completed.
3. `GET /api/interviews/:id/video` (Recruiter Auth Required):
   - Streams `${RECORDINGS_DIR}/${id}.mp4` from local disk with **HTTP `206 Partial Content` (`Range` header)** support so HTML5 `<video>` scrubbing and timestamp jumps work smoothly.
4. `POST /api/internal/interviews/:id/rag-search` & `POST /api/internal/interviews/:id/complete`:
   - Authenticated via `INTERVIEW_WORKER_SECRET` for `InterviewAgentDO` to query `pgvector` and submit the final transcript for `evaluateInterview(id)`.

### Phase 3: Companion Cloudflare Worker (`apps/interview-worker`)
Implement `InterviewAgentDO extends DurableObject<Env>`:
- Persists `questions_queue`, `system_persona`, and `transcript_log` in DO SQLite (`ctx.storage.sql`).
- Sets a 20-minute safety alarm (`ctx.storage.setAlarm(Date.now() + 20 * 60 * 1000)`) to auto-terminate abandoned calls.
- Connects via WebSocket to the RealtimeKit meeting as a hidden AI participant.
- On candidate `transcript.final`: queries VPS `rag-search` if needed -> generates concise response via `env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', ...)` -> synthesizes audio via `@cf/deepgram/aura-1` -> streams PCM audio to **Simli** for real-time avatar lip-sync.
- On interview completion: stops the active recording (`POST /v2/recordings/${recordingId}/stop` or ends the meeting via RealtimeKit API so the `UPLOADED` webhook fires immediately) and posts the timestamped transcript to `${VPS_CALLBACK_URL}/api/internal/interviews/${id}/complete`.

### Phase 4: Nginx Configuration Update on VPS
Ensure Nginx disables proxy buffering on your local video playback route so HTTP `206` byte-range seeking is instantaneous:
```nginx
location ~ ^/api/interviews/[^/]+/video\$ {
    proxy_pass http://localhost:3000; # Your Hono/TanStack PM2 port
    proxy_http_version 1.1;
    proxy_set_header Range \$http_range;
    proxy_set_header If-Range \$http_if_range;
    proxy_buffering off;             # Crucial for smooth video seeking
}
```
*(Also verify `/api/webhooks/realtimekit` is accessible over public HTTPS on your VPS domain so Cloudflare RealtimeKit can reach it).*

### Phase 5: TanStack Frontend Components
1. **`InterviewRoom.tsx` (`/interview/$interviewId`):**
   - Pure WebRTC playback/publish UI using `@cloudflare/realtimekit-react` + Simli avatar video + PiP candidate self-view with `REC` indicator + live captions. No browser `MediaRecorder` code needed.
   - Dynamically import WebRTC/Simli SDKs inside `<ClientOnly>` or `useEffect` so TanStack SSR builds on the VPS do not fail on `window`.
2. **`ScorecardPlayer.tsx` (`/dashboard/interviews/$interviewId`):**
   - Renders `<video ref={videoRef} src={`/api/interviews/${id}/video`} controls />` alongside `evaluationReport`.
   - Clicking any question in `questionBreakdown` sets `videoRef.current.currentTime = item.timestampSeconds`.
