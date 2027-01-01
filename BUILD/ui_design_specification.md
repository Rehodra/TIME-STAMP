# UI_DESIGN.md — Chrome Side Panel UI & Visual System

## 1. Design Philosophy
- **Developer-first, zero clutter:** Think Linear / Raycast / VS Code Dark. High contrast, crisp monospace timestamps, and scannable category badges.
- **Built for Side Panel constraints:** Optimized for narrow widths (`320px–420px` wide, `100vh` tall) with zero horizontal scrolling.
- **Demo-ready visuals:** Every state change (new checkpoint appearing, clicking to jump, hitting `Last 60s`) should feel snappy and visually clear in a 30-second screen recording on X.

## 2. Color Palette (Tailwind / Dark Mode Default)

| Token | Value | Usage |
| :--- | :--- | :--- |
| `--bg-canvas` | `#09090b` (`zinc-950`) | Main Side Panel background |
| `--bg-surface` | `#18181b` (`zinc-900`) | Checkpoint cards, search input, popover |
| `--bg-surface-hover` | `#27272a` (`zinc-800`) | Card hover & active focus state |
| `--border-subtle` | `#27272a` (`zinc-800`) | Dividers, card borders |
| `--text-primary` | `#f4f4f5` (`zinc-100`) | Checkpoint titles, main transcript |
| `--text-secondary` | `#a1a1aa` (`zinc-400`) | Summaries, helper text |
| `--text-muted` | `#71717a` (`zinc-500`) | Inactive timestamps, placeholders |

### Category Badge Colors
- **`CONCEPT`:** `bg-blue-500/15 text-blue-400 border-blue-500/25`
- **`COMPLEXITY`:** `bg-purple-500/15 text-purple-400 border-purple-500/25`
- **`CODE`:** `bg-emerald-500/15 text-emerald-400 border-emerald-500/25`
- **`EDGE_CASE`:** `bg-amber-500/15 text-amber-400 border-amber-500/25`
- **`SYSTEM_DESIGN`:** `bg-rose-500/15 text-rose-400 border-rose-500/25`

## 3. Typography
- **UI Sans:** `Inter, -apple-system, BlinkMacSystemFont, sans-serif`
- **Timestamps & Complexity Badges:** `JetBrains Mono, ui-monospace, SFMono-Regular, monospace` (`tabular-nums`)
- **Scale:**
  - Header title: `13px`, `font-semibold`
  - Checkpoint title: `13px`, `font-medium`, `leading-snug`
  - Summary snippet: `12px`, `text-zinc-400`, `leading-relaxed`
  - Timestamp & Badge: `10px–11px`, `font-mono`, `uppercase`, `tracking-wide`

## 4. Layout Structure (Top to Bottom)

```text
+------------------------------------------+
| [● LIVE]  [LOCAL WASM]   [60s] [Export]  |  <- Sticky Header (44px)
+------------------------------------------+
| [ 🔍 Search lecture (Ctrl+F)...        ] |  <- Sticky Search Bar (44px)
+------------------------------------------+
|                                          |
|  │                                       |
|  ● [02:14] CONCEPT                       |  <- Timeline Rail + Cards
|  │ Binary Search Fundamentals            |     (Scrollable Area)
|  │ Sorted-array requirement & intuition. |
|  │                                       |
|  ● [06:42] COMPLEXITY  [O(log n)]        |  <- Active / Highlighted Card
|  │ Time Complexity Analysis              |     (Glow border on click)
|  │ Search space halved every iteration.  |
|  │                                       |
|  ● [12:08] CODE                          |
|  │ Two-Pointer Loop Implementation       |
|  │                                       |
+------------------------------------------+
|  [  Stop Listening  ]    14 checkpoints  |  <- Sticky Footer (44px)
+------------------------------------------+
```

## 5. Key UI States & Micro-Interactions

### 5.1 Header Controls
- **Recording Pill:** Red pulsing dot + `LIVE` when capturing; static gray dot + `IDLE` when stopped.
- **Offline Trust Pill:** Subtle shield/chip icon + `LOCAL` to reinforce zero-upload privacy.
- **`60s` Button (Hotkey `Alt+R`):** Opens the **"Last 60 Seconds"** overlay sheet showing the exact words spoken recently with a `Copy` button and `Close` (`Esc`).
- **`Export` Button:** One-click download/copy of the Markdown Study Artifact with a brief green checkmark toast (`Copied .md!`).

### 5.2 Checkpoint Card Interaction
- **Hover:** Subtle lift / border brighten (`border-zinc-700`).
- **Click (YouTube):** Jumps `video.currentTime` immediately, flashes a brief accent ring (`ring-1 ring-emerald-500/50`) on the card, and scrolls smoothly into view.
- **Click (Google Meet):** Expands the card inline to reveal the full `rawText` transcript snippet (since live Meet cannot rewind past 60s).
- **New Checkpoint Arrival:** Slide-in from bottom with `150ms` ease-out fade; auto-scrolls only if the user is already near the bottom of the timeline.

### 5.3 Empty & Loading States
- **Before Capture Starts:** Clean centered card with a single primary button (`Start Listening to Tab`), plus a concise privacy line: *"Audio stays on your device. Zero uploads."*
- **Model Loading (First Run):** Thin horizontal progress bar showing local WASM model initialization (`Loading TinyASR locally...`).
- **Search No Match:** Subtle muted message: *"No checkpoints match `{query}`."*

## 6. Accessibility & Polish
- Full keyboard support: `/` or `Ctrl+F` focuses search inside panel, `Alt+R` toggles the 60s buffer sheet, `Esc` closes overlays.
- Respect `prefers-reduced-motion` for the live pulsing dot and card slide-ins.
- Keep contrast ratio `>= 4.5:1` for all readable transcript text.