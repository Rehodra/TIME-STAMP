# DESIGN.md — System Architecture & Technical Design

## 1. Extension Architecture (Chrome Manifest V3)

Because MV3 service workers are ephemeral and cannot hold long-lived audio streams or WASM models, use the **Offscreen Document Pattern**:

```text
[Active Tab (YouTube / Meet)]
        │  chrome.tabCapture.getMediaStreamId() (user gesture required)
        ▼
[Background Service Worker]  ◄── Routes messages & manages Side Panel state
        │
        ├──► [Offscreen Document (Hidden)]
        │      • Captures MediaStream via getUserMedia(streamId)
        │      • AudioWorklet resamples PCM audio (16kHz mono)
        │      • Runs TinyASR (WebAssembly) streaming inference
        │      • Maintains 60-second Rolling Ring Buffer
        │      • Runs Tier 1 Deterministic Checkpoint Detector
        │      • Persists session state to chrome.storage.local
        │
        ├──► [Content Script (youtube.com / meet.google.com)]
        │      • YouTube: Controls `document.querySelector('video').currentTime`
        │      • YouTube: Reads video title, URL, and current video ID
        │      • Keyboard shortcut listener (`Alt+R` for 60s rewind popover)
        │
        └──► [Chrome Side Panel UI (React + TypeScript + Tailwind)]
               • Displays LIVE status, Search Bar, Checkpoint Timeline
               • "Wait, what did he just say?" 60s Buffer button
               • "Export Markdown" Study Artifact button
```

## 2. Core Modules & Data Models

### 2.1 Shared Types (`src/types.ts`)
```ts
export type CheckpointCategory =
  | 'CONCEPT'
  | 'COMPLEXITY'
  | 'CODE'
  | 'EDGE_CASE'
  | 'SYSTEM_DESIGN';

export interface TranscriptSegment {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
  isFinal: boolean;
}

export interface Checkpoint {
  id: string;
  timestampSec: number;
  formattedTime: string; // e.g., "12:08"
  category: CheckpointCategory;
  title: string;
  summary: string;       // 1-2 line extractive summary from segment
  rawText: string;       // Full transcript text inside this checkpoint
  complexityBadge?: string; // e.g., "O(log n)", "O(n)"
}

export interface SessionState {
  sessionId: string;
  source: 'YOUTUBE' | 'MEET' | 'OTHER';
  url: string;
  title: string;
  isRecording: boolean;
  isOfflineReady: boolean;
  checkpoints: Checkpoint[];
  rollingBuffer60s: TranscriptSegment[];
}
```

## 3. Tier 1 Deterministic Checkpoint Detector (`src/engine/checkpointDetector.ts`)

**Design Rule:** Zero LLM API calls in the hot path. Must run in `< 5ms` per chunk on the user's laptop.

### 3.1 Boundary Detection Logic
Evaluate every incoming `isFinal` transcript window (sliding window of ~20–30 seconds):
1. **Keyword / Transition Trigger:** Check for English + Hinglish boundary phrases.
2. **Complexity Regex Match:** Instant trigger if a Big-O expression is detected (`/\bO\s*\(\s*[a-zA-Z0-9\s\^\+\*\-log]+\s*\)/i`).
3. **Cooldown Guard:** Do not emit a new checkpoint within **25 seconds** of the previous checkpoint (prevents UI thrashing).
4. **Silence / Topic Shift Fallback:** If no checkpoint has been created for **180 seconds**, emit a checkpoint at the next sentence boundary using the highest-scoring keyword category.

### 3.2 Hinglish + English Trigger Dictionaries
```ts
export const CATEGORY_TRIGGERS: Record<CheckpointCategory, string[]> = {
  COMPLEXITY: [
    'time complexity', 'space complexity', 'big o', 'complexity is',
    'o(1)', 'o(n)', 'o(log n)', 'o(n log n)', 'o(n^2)',
    'complexity hogi', 'complexity hai', 'kitna time lega', 'space lega'
  ],
  CODE: [
    'let\'s code', 'implementation', 'write the code', 'while loop',
    'for loop', 'left pointer', 'right pointer', 'dry run', 'pseudocode',
    'code dekhte', 'code karte', 'yahan loop', 'function banate'
  ],
  EDGE_CASE: [
    'edge case', 'corner case', 'gotcha', 'common mistake', 'empty array',
    'null check', 'base case', 'interview trap', 'be careful',
    'dhyan rakhna', 'galti karte', 'agar array empty', 'ye case miss'
  ],
  SYSTEM_DESIGN: [
    'bottleneck', 'load balancer', 'caching', 'redis', 'sharding',
    'horizontal scaling', 'vertical scaling', 'rate limit', 'single point of failure',
    'scale kaise', 'database down', 'trade off'
  ],
  CONCEPT: [
    'basically', 'intuition', 'the idea is', 'let\'s understand', 'definition',
    'first approach', 'brute force', 'optimal approach',
    'samajhte hain', 'ab dekhte hain', 'toh basically', 'iska matlab'
  ]
};
```

## 4. "Wait, What Did He Just Say?" (60s Rolling Buffer)
- Every time a `TranscriptSegment` is finalized, append it to `rollingBuffer60s`.
- Prune any segment where `latestTimestamp - segment.endSec > 60`.
- When the user clicks the **Last 60s** button (or presses `Alt+R`), the Side Panel displays the joined `rollingBuffer60s` text in a high-contrast modal/card without interrupting live recording.

## 5. One-Click Markdown Export Format
```markdown
# {Video/Lecture Title}
> Generated offline with LecturePulse • {Date}

## Timeline Checkpoints

- **[02:14] `CONCEPT` — Binary Search Fundamentals** ([Jump](https://youtu.be/VIDEO_ID&t=134s))
  The instructor explains the sorted-array requirement and the basic idea.

- **[06:42] `COMPLEXITY` `O(log n)` — Time Complexity Analysis** ([Jump](https://youtu.be/VIDEO_ID&t=402s))
  Why the search space gets divided in half at every step.
```

## 6. UI/UX Guidelines (Side Panel)
- **Dark-first developer aesthetic** (zinc-950 background, subtle zinc-800 borders, crisp category badge colors):
  - `CONCEPT`: Blue (`bg-blue-500/15 text-blue-400`)
  - `COMPLEXITY`: Purple (`bg-purple-500/15 text-purple-400`)
  - `CODE`: Emerald (`bg-emerald-500/15 text-emerald-400`)
  - `EDGE_CASE`: Amber (`bg-amber-500/15 text-amber-400`)
  - `SYSTEM_DESIGN`: Rose (`bg-rose-500/15 text-rose-400`)
- **Top Bar:** Recording pill (`LIVE` / `IDLE`) + Offline indicator (`LOCAL WASM`) + `Last 60s` button + `Export .md` button.
- **Search Input:** Sticky directly under the top bar for instant Ctrl+F filtering.
- **Consent & Visibility:** Always display a clear red/green status indicator when tab audio capture is active. Audio capture ONLY starts on explicit user click.

## 7. Security & Privacy
- Never transmit audio or transcript text to any external server.
- All state lives in memory or `chrome.storage.local`.
- Permissions kept minimal: `sidePanel`, `tabCapture`, `offscreen`, `storage`, `activeTab`, `scripting`.