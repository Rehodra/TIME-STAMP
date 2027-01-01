# PRODUCT.md — Offline-First AI Lecture Companion

## 1. Product Vision
A local-first Chrome extension (Side Panel) that turns YouTube technical tutorials (DSA, System Design, Programming) and live Google Meet lectures into a live, scrollable, searchable knowledge timeline—running 100% locally in the browser with zero cloud uploads and zero LLM API costs in the MVP.

**One-liner:** *Offline Ctrl+F & automatic checkpoints for technical lectures—built for English and Hinglish code-switched content.*

## 2. Target Audience
- Engineering students & self-taught developers watching long YouTube tutorials (Striver, NeetCode, System Design primers, etc.).
- Students attending live Google Meet classes who zone out and need instant local recall.
- Privacy-conscious learners and developers in India (Hinglish code-switching support is a core differentiator).

## 3. Core MVP Features (In-Scope)

### 3.1 Dual-Source Audio & Navigation
- **YouTube Tutorials (Primary MVP):** Captures tab audio locally via `tabCapture`, transcribes with word-level timestamps, and jumps the YouTube player (`video.currentTime`) when a checkpoint or search result is clicked.
- **Google Meet (Live Mode):** Captures live tab audio locally, builds a live scrollable timeline, and supports instant transcript search (no audio rewind beyond the 60s buffer).

### 3.2 Auto-Detect Code & Complexity Checkpoints
Instead of generic paragraph breaks, automatically classify and tag segments using deterministic Tier 1 rules:
- `Concept` — Core definitions, intuition, prerequisites.
- `Complexity` — Time/Space complexity mentions (`O(n)`, `O(log n)`, `O(n^2)`, etc.).
- `Code` — Implementation walkthroughs, loops, pointers, pseudocode.
- `Edge Case` — Common bugs, gotchas, empty arrays, null checks, interview traps.
- `System Design` — Bottlenecks, scaling, caching, load balancers, trade-offs.

### 3.3 "Wait, What Did He Just Say?" (60-Second Rolling Buffer)
- Maintains a rolling 60-second local transcript buffer (and optional in-memory audio ring buffer) during live sessions.
- One-click button or hotkey (`Alt+R`) displays the exact words spoken in the last 60 seconds in a highlighted popover card—solving the live-lecture "zone out" moment.

### 3.4 One-Click "Study Artifact" Export
- Exports the full session timeline to a clean, copy-ready or downloadable `.md` file.
- Every checkpoint includes its category badge, summary snippet, and a clickable YouTube timestamp link (`https://youtube.com/watch?v=...&t=728s`).
- Formatted for instant pasting into Notion, Obsidian, or GitHub READMEs.

### 3.5 Hinglish (Hindi-English) Code-Switch Support
- Tier 1 keyword triggers and normalization rules explicitly handle mixed English technical terms and romanized/Devanagari Hindi transition phrases (e.g., *"ab dekhte hain"*, *"yaha pe complexity"*, *"iska edge case"*, *"toh basically"*).

### 3.6 Offline-First Search (Ctrl+F for Lectures)
- Instant client-side substring and fuzzy search across all transcript chunks and checkpoints.
- Clicking any result scrolls to the checkpoint and (on YouTube) jumps `video.currentTime`.

## 4. Non-Goals (Out of Scope for MVP)
- **NO** user accounts, authentication, or cloud database.
- **NO** cloud LLM calls or multi-agent loops in the hot path (pure local deterministic Tier 1 detection first).
- **NO** full multi-hour audio recording persistence to disk (keep memory footprint small; rolling 60s buffer only).
- **NO** custom ASR model training (use existing TinyASR / Whisper WASM browser inference).

## 5. Success Metrics (Build-in-Public Launch)
- **Zero network requests** during active transcription & checkpoint generation (provable in Chrome DevTools Network tab).
- **Demo Clarity:** 30-second screen recording shows YouTube tutorial playing, live checkpoint popping into Side Panel, clicking to jump, hitting Export Markdown.
- **Hinglish Accuracy:** Reliably detects boundaries and technical terms in English + Hinglish DSA/System Design tutorials.