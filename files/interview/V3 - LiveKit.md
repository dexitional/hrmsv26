# AGENT.md — AI Video Interview Platform Implementation Guide

## 1. Objective & Context
Implement an end-to-end AI video recruiting interview module inside this existing **TanStack + Hono monorepo**.
- **Core Capabilities:**
  1. Recruiter knowledge base per job position (structured questions, grading rubrics, and `pgvector` embeddings).
  2. Real-time WebRTC interview room using **LiveKit** + **Simli** (low-latency, cost-effective lip-synced AI avatar).
  3. Server-side live video recording of the interview saved directly to **Cloudflare R2** (S3-compatible API).
  4. Post-interview asynchronous LLM grading producing structured JSON scorecards with clickable video timestamps.

## 2. Tech Stack & Conventions
- **Frontend:** TanStack Router / Start (`apps/web` or `src/routes`), `@livekit/components-react`, `livekit-client`.
- **Backend API:** Hono (`apps/server`), `livekit-server-sdk`, `@ai-sdk/openai`, `ai` (Vercel AI SDK), `zod`.
- **AI Agent Worker:** Standalone Node.js/TypeScript process (`apps/agent-worker`) running `@livekit/agents`, `@livekit/agents-plugin-deepgram`, `@livekit/agents-plugin-openai`, `@livekit/agents-plugin-cartesia`, `@livekit/agents-plugin-simli`, and `@livekit/agents-plugin-silero`.
- **Database:** PostgreSQL with `pgvector` extension enabled + Drizzle ORM.
- **Storage:** Cloudflare R2 (via LiveKit Egress S3-compatible configuration).

## 3. Environment Variables Required
Ensure these variables are added to `.env` and validated in the server and agent worker:
```env
# LiveKit
LIVEKIT_URL=wss://your-project.livekit.cloud
LIVEKIT_API_KEY=
LIVEKIT_API_SECRET=

# AI Pipeline (Low Latency & Cost Stack)
OPENAI_API_KEY=
DEEPGRAM_API_KEY=
CARTESIA_API_KEY=
SIMLI_API_KEY=
SIMLI_FACE_ID=

# Cloudflare R2 (S3-Compatible)
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=
R2_PUBLIC_DOMAIN=https://yourdomain.com
```

## 4. Implementation Roadmap (Execute in Order)

### Phase 1: Database Schema (`pgvector` + Drizzle)
1. Enable the `vector` extension in PostgreSQL (`CREATE EXTENSION IF NOT EXISTS vector;`).
2. Add the following tables to the Drizzle schema:
   - `positions`: `id` (uuid PK), `title` (text), `department` (text), `systemPersona` (text), `createdAt` (timestamp).
   - `positionQuestions`: `id` (uuid PK), `positionId` (FK), `orderIndex` (int), `questionText` (text), `expectedSignals` (jsonb `string[]`), `followUpTrigger` (text, nullable), `maxScore` (int, default 5).
   - `knowledgeChunks`: `id` (uuid PK), `positionId` (FK), `content` (text), `embedding` (`vector(1536)`).
   - `interviews`: `id` (uuid PK), `positionId` (FK), `candidateName` (text), `candidateEmail` (text), `roomName` (text, unique), `recordingKey` (text, nullable), `transcript` (jsonb), `evaluationReport` (jsonb), `status` (`pending` | `in_progress` | `processing` | `completed`), `createdAt` (timestamp).
3. Generate and run Drizzle migrations.

### Phase 2: Hono Backend Routes & Cloudflare R2 Egress
Create `routes/interviews.ts` in the Hono app with the following endpoints:
1. `POST /api/interviews/:id/start`:
   - Verify interview exists and status is `pending`.
   - Generate `roomName = interview-${id}`.
   - Initialize `EgressClient` and start `startRoomCompositeEgress` (or `startTrackEgress` for candidate-only video) pointing to **Cloudflare R2**:
     ```ts
     output: {
       case: 's3',
       value: {
         accessKey: process.env.R2_ACCESS_KEY_ID!,
         secret: process.env.R2_SECRET_ACCESS_KEY!,
         bucket: process.env.R2_BUCKET_NAME!,
         endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
         region: 'auto',
         forcePathStyle: true,
       },
     }
     ```
   - Save file to `interviews/${id}/recording.mp4`.
   - Issue a LiveKit `AccessToken` for `candidate-${id}` with `metadata: JSON.stringify({ interviewId: id })`.
   - Update interview status to `in_progress` and return `{ token, url: process.env.LIVEKIT_URL }`.
2. `POST /api/webhooks/livekit`:
   - Verify webhook signature using `WebhookReceiver` from `livekit-server-sdk`.
   - On `egress_ended`: save `recordingKey` to the `interviews` table.
   - On `room_finished`: set status to `processing`, trigger the asynchronous `evaluateInterview(interviewId)` job, and update status to `completed` once finished.
3. `GET /api/interviews/:id/recording-url`:
   - Generate a short-lived presigned GET URL from Cloudflare R2 (`@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`) so private candidate videos are never publicly exposed.

### Phase 3: Node.js LiveKit AI Agent Worker (`apps/agent-worker`)
Create a standalone TypeScript worker package that connects to LiveKit Cloud/Server:
1. **Prewarm:** Load `silero.VAD.load()`.
2. **Entry:**
   - Connect to room and wait for candidate participant; parse `interviewId` from `participant.metadata`.
   - Query PostgreSQL for the position's `systemPersona`, ordered `positionQuestions`, and candidate name.
   - Register an LLM tool `searchRoleKnowledge(query)` that embeds the query (`text-embedding-3-small`) and runs a cosine similarity search against `knowledgeChunks` for that `positionId`.
   - Instantiate `multimodal.MultimodalAgent` with:
     - `stt`: Deepgram `nova-2`
     - `llm`: OpenAI `gpt-4o-mini`
     - `tts`: Cartesia (low-latency voice)
   - Attach `simli.AvatarSession` and call `avatar.start(agent, ctx.room)` so TTS audio is converted to a live WebRTC video track.
   - Listen to transcription/conversation events and persist timestamped speaker turns (`{ speaker, text, timestampSeconds }`) to the `interviews.transcript` column in PostgreSQL.
   - Enforce a hard 20-minute room timeout to prevent runaway Simli/LiveKit billing.

### Phase 4: Post-Interview Scoring Service
Create `services/evaluator.ts` using Vercel AI SDK (`generateObject`) + Zod:
- Input: Saved timestamped `transcript` + `positionQuestions` (including `expectedSignals`).
- Output Schema:
  - `overallScore` (0–100)
  - `recommendation` (`strong_hire` | `hire` | `lean_no` | `no_hire`)
  - `executiveSummary` (string)
  - `questionBreakdown`: array of `{ questionId, score (1-5), matchedSignals, missedSignals, evidenceQuote, timestampSeconds }`
  - `redFlags`: `string[]`
- Persist result to `interviews.evaluationReport`.

### Phase 5: TanStack Frontend Routes
Build two primary route groups in the TanStack frontend:
1. **Candidate Interview Experience (`/interview/$interviewId`)**:
   - **Step 1 (Consent & Pre-flight Check):** Explicit recording consent checkbox + local `navigator.mediaDevices.getUserMedia` camera/mic preview and audio level meter before hitting `/api/interviews/:id/start`.
   - **Step 2 (Live Interview Stage):** Wrap in `<LiveKitRoom>`. Display the Simli AI avatar video track as the main stage, candidate webcam as Picture-in-Picture with a live `REC` badge, real-time captions overlay, and an "End Interview" button.
   - **Step 3 (Completion Screen):** Confirmation message once disconnected.
2. **Recruiter Review Dashboard (`/dashboard/interviews/$interviewId`)**:
   - Render the presigned R2 `<video>` player alongside the structured `evaluationReport`.
   - Make every item in `questionBreakdown` clickable so clicking a question seeks the HTML5 video player (`videoRef.current.currentTime = item.timestampSeconds`).

## 5. Coding Standards & Constraints
- **Do not expose R2 buckets publicly:** Always serve candidate interview videos via presigned URLs.
- **Strict TypeScript:** Share Zod schemas and Drizzle types across `apps/web`, `apps/server`, and `apps/agent-worker` via a shared workspace package (`packages/shared`).
- **Graceful Disconnection:** If the candidate refreshes or drops connection, handle room cleanup cleanly without crashing the agent worker.
