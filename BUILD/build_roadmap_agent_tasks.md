# BUILD_ROADMAP.md — Step-by-Step Execution Plan

Instructions for the AI coding agent: Build and verify **one phase at a time**. Do not skip ahead to ASR integration until the Side Panel ↔ YouTube jump loop works cleanly with mock data.

---

## Phase 1: MV3 Extension Scaffold & Side Panel UI (Day 1)
**Goal:** Working Chrome extension with a Side Panel that can jump a YouTube video to a clicked timestamp.

- [ ] Initialize Vite + React + TypeScript + Tailwind CSS project configured for Chrome Extension Manifest V3 (`@crxjs/vite-plugin` or custom `vite.config.ts`).
- [ ] Create `manifest.json` with permissions: `sidePanel`, `tabCapture`, `offscreen`, `storage`, `activeTab`, `scripting`.
- [ ] Build `src/types.ts` from `DESIGN.md`.
- [ ] Build the Side Panel UI (`src/sidepanel/App.tsx`):
  - Top bar with `Start / Stop` button, `LOCAL WASM` badge, `Last 60s` button, and `Export .md` button.
  - Sticky search input.
  - Scrollable list of Checkpoint cards with category badges and clickable timestamps.
- [ ] Build YouTube Content Script (`src/content/youtube.ts`) that listens for `{ type: 'SEEK_VIDEO', timestampSec }` and sets `video.currentTime`.
- [ ] Seed mock checkpoints to verify clicking a checkpoint jumps the active YouTube video.

**Acceptance Check:** Load unpacked extension in Chrome, open any YouTube video, open Side Panel, click a mock checkpoint → video jumps immediately.

---

## Phase 2: Tier 1 Checkpoint Detector & Hinglish Triggers (Day 2)
**Goal:** Deterministic, zero-API checkpoint detection engine with unit tests.

- [ ] Implement `src/engine/checkpointDetector.ts`:
  - English + Hinglish trigger dictionaries (`COMPLEXITY`, `CODE`, `EDGE_CASE`, `SYSTEM_DESIGN`, `CONCEPT`).
  - Regex Big-O extractor (`O(n)`, `O(log n)`, `O(n log n)`, etc.).
  - 25-second cooldown guard & 180-second fallback boundary.
  - Extractive 1–2 line summary generator (pick the highest-keyword-density sentence in the chunk).
- [ ] Implement `src/engine/rollingBuffer.ts` for the 60-second local buffer (`addSegment`, `getBufferText`, `prune`).
- [ ] Implement `src/engine/markdownExporter.ts` to generate and download/copy the `.md` Study Artifact with clickable `&t=...s` YouTube links.
- [ ] Write unit tests simulating a Hinglish DSA tutorial transcript (Binary Search / Two Pointers) and verify accurate tags and complexity badges.

**Acceptance Check:** Feeding sample Hinglish transcript chunks produces structured checkpoints in `< 5ms` with zero external calls.

---

## Phase 3: Offscreen Document, Tab Audio Capture & TinyASR WASM (Day 3–4)
**Goal:** Real-time local audio capture and transcription inside Chrome.

- [ ] Create `src/offscreen/offscreen.html` and `src/offscreen/offscreen.ts`.
- [ ] Wire `chrome.tabCapture.getMediaStreamId()` from Background Service Worker on user click.
- [ ] Set up `AudioContext` + `AudioWorklet` to downsample tab audio to 16kHz mono PCM.
- [ ] Integrate TinyASR WebAssembly (or fallback WASM Whisper model) to emit streaming `TranscriptSegment` objects.
- [ ] Connect Offscreen Document → `checkpointDetector` & `rollingBuffer` → broadcast updates to Side Panel UI.
- [ ] Add visible `LIVE` recording indicator and clean teardown on `Stop` button click.

**Acceptance Check:** Play a YouTube DSA tutorial with Chrome DevTools Network tab showing **no outbound API requests**; live checkpoints appear automatically in the Side Panel.

---

## Phase 4: Google Meet Support & Polish for X Launch (Day 5)
**Goal:** Make the demo unmistakably viral-ready.

- [ ] Add `src/content/meet.ts` detection so when the active tab is `meet.google.com`, the UI switches to **Live Meet Mode** (disables video-seek button, highlights `Last 60s` button prominently).
- [ ] Add global hotkey `Alt+R` to trigger the **"Wait, what did he just say?"** 60-second popover card.
- [ ] Add smooth scroll + active-highlight animation when a new checkpoint arrives or is clicked.
- [ ] Add empty-state instructions and a one-click "Copy Markdown" toast confirmation.
- [ ] Record 30-second X demo video:
  1. Show Network tab / offline proof.
  2. Play Hinglish/English DSA video.
  3. Watch `COMPLEXITY O(log n)` and `EDGE_CASE` checkpoints pop up live.
  4. Click checkpoint to snap video → hit `Export .md`.