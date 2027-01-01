import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Download,
  Loader2,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { exportSessionToMarkdown } from '../engine/markdownExporter';
import type {
  Checkpoint,
  CheckpointCategory,
  ExtensionMessage,
  SessionState,
} from '../types';

const CATEGORY_STYLES: Record<
  CheckpointCategory,
  { label: string; badge: string; dot: string }
> = {
  CONCEPT: {
    label: 'CONCEPT',
    badge: 'bg-blue-500/15 text-blue-400 border-blue-500/25',
    dot: 'bg-blue-400',
  },
  COMPLEXITY: {
    label: 'COMPLEXITY',
    badge: 'bg-purple-500/15 text-purple-400 border-purple-500/25',
    dot: 'bg-purple-400',
  },
  CODE: {
    label: 'CODE',
    badge: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25',
    dot: 'bg-emerald-400',
  },
  EDGE_CASE: {
    label: 'EDGE CASE',
    badge: 'bg-amber-500/15 text-amber-400 border-amber-500/25',
    dot: 'bg-amber-400',
  },
  SYSTEM_DESIGN: {
    label: 'SYSTEM DESIGN',
    badge: 'bg-rose-500/15 text-rose-400 border-rose-500/25',
    dot: 'bg-rose-400',
  },
};

export default function App() {
  const [session, setSession] = useState<SessionState>({
    sessionId: '',
    source: 'YOUTUBE',
    url: '',
    title: 'No active lecture',
    isRecording: false,
    isOfflineReady: true,
    checkpoints: [],
    rollingBuffer60s: [],
  });
  const [query, setQuery] = useState('');
  const [activeCheckpointId, setActiveCheckpointId] = useState<string | null>(null);
  const [expandedCheckpointId, setExpandedCheckpointId] = useState<string | null>(null);
  const [show60sSheet, setShow60sSheet] = useState(false);
  const [copied60s, setCopied60s] = useState(false);
  const [exportedToast, setExportedToast] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const timelineEndRef = useRef<HTMLDivElement>(null);
  const timelineContainerRef = useRef<HTMLDivElement>(null);

  // Initial load + message listener
  useEffect(() => {
    void chrome.runtime
      .sendMessage({ type: 'GET_SESSION_STATE' } satisfies ExtensionMessage)
      .then((res) => {
        if (res) setSession(res as SessionState);
      })
      .catch(() => {});

    const listener = (message: ExtensionMessage) => {
      if (message.type === 'SESSION_STATE_UPDATE') {
        setSession(message.payload);
        setErrorMsg(null);
      } else if (message.type === 'TOGGLE_60S_REWIND') {
        setShow60sSheet((prev) => !prev);
      } else if (message.type === 'CAPTURE_ERROR') {
        setErrorMsg(message.error);
      }
    };

    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  // Keyboard shortcuts: / or Ctrl+F -> search, Alt+R -> 60s sheet, Esc -> close overlay
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.altKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        setShow60sSheet((prev) => !prev);
      } else if (e.key === 'Escape') {
        setShow60sSheet(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Auto-scroll when new checkpoints arrive if user is near bottom
  useEffect(() => {
    const el = timelineContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 120) {
      timelineEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [session.checkpoints.length]);

  const filteredCheckpoints = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return session.checkpoints;
    return session.checkpoints.filter(
      (cp) =>
        cp.title.toLowerCase().includes(q) ||
        cp.summary.toLowerCase().includes(q) ||
        cp.rawText.toLowerCase().includes(q) ||
        cp.category.toLowerCase().includes(q) ||
        (cp.complexityBadge?.toLowerCase().includes(q) ?? false)
    );
  }, [session.checkpoints, query]);

  const rolling60sText = useMemo(() => {
    if (session.rollingBuffer60s.length === 0) return '';
    return session.rollingBuffer60s.map((s) => s.text.trim()).join(' ');
  }, [session.rollingBuffer60s]);

  const handleToggleCapture = () => {
    setErrorMsg(null);
    if (session.isRecording) {
      void chrome.runtime.sendMessage({ type: 'STOP_CAPTURE' } satisfies ExtensionMessage);
    } else {
      void chrome.runtime.sendMessage({ type: 'START_CAPTURE' } satisfies ExtensionMessage);
    }
  };

  const handleCheckpointClick = (cp: Checkpoint) => {
    setActiveCheckpointId(cp.id);
    if (session.source === 'MEET') {
      setExpandedCheckpointId((prev) => (prev === cp.id ? null : cp.id));
      return;
    }

    void chrome.runtime
      .sendMessage({
        type: 'SEEK_VIDEO',
        timestampSec: cp.timestampSec,
      } satisfies ExtensionMessage)
      .catch(() => {});

    setTimeout(() => {
      setActiveCheckpointId((curr) => (curr === cp.id ? null : curr));
    }, 1200);
  };

  const handleExportMarkdown = async () => {
    if (session.checkpoints.length === 0) return;
    const md = exportSessionToMarkdown(session);
    try {
      await navigator.clipboard.writeText(md);
      setExportedToast(true);
      setTimeout(() => setExportedToast(false), 2000);
    } catch {
      // Fallback: download .md file
    }

    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeTitle = (session.title || 'lecture-notes')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
    a.download = `${safeTitle || 'lecture-notes'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopy60s = async () => {
    if (!rolling60sText) return;
    await navigator.clipboard.writeText(rolling60sText);
    setCopied60s(true);
    setTimeout(() => setCopied60s(false), 1800);
  };

  const handleLoadDemo = () => {
    setErrorMsg(null);
    void chrome.runtime
      .sendMessage({ type: 'LOAD_MOCK_DEMO' } satisfies ExtensionMessage)
      .then((res) => {
        if (res) setSession(res as SessionState);
      });
  };

  const handleInstantScan = () => {
    setErrorMsg(null);
    setIsScanning(true);
    void chrome.runtime
      .sendMessage({ type: 'SCAN_YOUTUBE_CAPTIONS' } satisfies ExtensionMessage)
      .then((res: { ok?: boolean; error?: string } | undefined) => {
        if (res && !res.ok && res.error) {
          setErrorMsg(res.error);
        }
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        setIsScanning(false);
      });
  };

  const handleClear = () => {
    void chrome.runtime
      .sendMessage({ type: 'CLEAR_SESSION' } satisfies ExtensionMessage)
      .then((res) => {
        if (res) setSession(res as SessionState);
      });
  };

  const isMeetMode = session.source === 'MEET';

  return (
    <div className="flex h-screen w-full flex-col bg-zinc-950 text-zinc-100 select-none">
      {/* Sticky Header (44px) */}
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-zinc-800 bg-zinc-950/95 px-3 backdrop-blur">
        <div className="flex items-center gap-2 min-w-0">
          {/* Recording Pill */}
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-mono font-semibold tracking-wider uppercase ${
              session.isRecording
                ? session.isAdPaused
                  ? 'border-amber-500/30 bg-amber-500/15 text-amber-300'
                  : 'border-rose-500/30 bg-rose-500/15 text-rose-400'
                : 'border-zinc-800 bg-zinc-900 text-zinc-400'
            }`}
          >
            <span className="relative flex h-1.5 w-1.5">
              {session.isRecording && !session.isAdPaused && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
              )}
              <span
                className={`relative inline-flex h-1.5 w-1.5 rounded-full ${
                  session.isRecording
                    ? session.isAdPaused
                      ? 'bg-amber-400'
                      : 'bg-rose-500'
                    : 'bg-zinc-500'
                }`}
              />
            </span>
            {session.isRecording ? (session.isAdPaused ? 'AD PAUSED' : 'LIVE') : 'IDLE'}
          </span>

          {/* Offline Trust Pill */}
          <span
            title="100% Local Processing — Zero Cloud Uploads"
            className="inline-flex items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-mono font-medium tracking-wide text-emerald-400"
          >
            <ShieldCheck className="h-3 w-3" />
            LOCAL WASM
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {/* 60s Rewind Button */}
          <button
            type="button"
            onClick={() => setShow60sSheet((prev) => !prev)}
            title="Wait, what did he just say? (Alt+R)"
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-mono font-medium transition-colors ${
              isMeetMode
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100'
            }`}
          >
            <RotateCcw className="h-3 w-3" />
            60s
          </button>

          {/* Export Markdown Button */}
          <button
            type="button"
            onClick={handleExportMarkdown}
            disabled={session.checkpoints.length === 0}
            title="Export & Copy Markdown Study Artifact"
            className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] font-medium text-zinc-200 transition-colors hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none"
          >
            {exportedToast ? (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                <span className="text-emerald-400">Copied!</span>
              </>
            ) : (
              <>
                <Download className="h-3 w-3 text-zinc-400" />
                <span>Export</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Model Loading Progress Bar (First Run) */}
      {typeof session.modelProgress === 'number' &&
        session.modelProgress > 0 &&
        session.modelProgress < 100 && (
          <div className="border-b border-zinc-800 bg-zinc-900/70 px-3 py-1.5">
            <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1">
              <span>Loading local ASR model...</span>
              <span className="font-mono">{Math.round(session.modelProgress)}%</span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full bg-emerald-500 transition-all duration-200"
                style={{ width: `${session.modelProgress}%` }}
              />
            </div>
          </div>
        )}

      {/* Sticky Search Bar (44px) */}
      <div className="flex h-11 shrink-0 items-center border-b border-zinc-800 bg-zinc-950 px-3">
        <div className="relative flex w-full items-center">
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-500" />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search lecture (Ctrl+F or /)..."
            className="h-7 w-full rounded-md border border-zinc-800 bg-zinc-900 pl-8 pr-7 text-[12px] text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-700 focus:outline-none focus:ring-1 focus:ring-zinc-700"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2 text-zinc-500 hover:text-zinc-300"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Session Context Strip */}
      {(session.checkpoints.length > 0 || isMeetMode) && (
        <div className="flex items-center justify-between border-b border-zinc-900 bg-zinc-950 px-3 py-1.5 text-[11px] text-zinc-400">
          <div className="flex items-center gap-1.5 min-w-0">
            {isMeetMode && (
              <span className="shrink-0 rounded border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wide text-amber-300">
                MEET LIVE
              </span>
            )}
            <span className="truncate font-medium text-zinc-300" title={session.title}>
              {session.title}
            </span>
          </div>
          {session.checkpoints.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              title="Clear timeline"
              className="ml-2 shrink-0 text-zinc-500 hover:text-zinc-300 transition-colors"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>
      )}

      {/* Error Banner */}
      {errorMsg && (
        <div className="mx-3 mt-2 flex items-start justify-between gap-2 rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-300">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="shrink-0 text-rose-400 hover:text-rose-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Scrollable Timeline Area */}
      <main
        ref={timelineContainerRef}
        className="relative flex-1 overflow-y-auto px-3 py-3"
      >
        {session.checkpoints.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-4 text-center">
            {session.isRecording ? (
              <div className="w-full rounded-xl border border-emerald-500/25 bg-zinc-900/70 p-5">
                <div className="mx-auto mb-3 flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
                  </span>
                </div>
                <h2 className="text-[13px] font-semibold text-zinc-100">
                  Listening to Lecture…
                </h2>
                <p className="mt-1.5 text-[12px] leading-relaxed text-zinc-400">
                  Transcribing audio locally. Checkpoints will pop in automatically as concepts, code, or complexity come up.
                </p>
                {rolling60sText && (
                  <div className="mt-3 max-h-28 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-950/80 p-2.5 text-left text-[11px] leading-relaxed text-zinc-300 select-text">
                    {rolling60sText}
                  </div>
                )}
              </div>
            ) : (
              <div className="w-full rounded-xl border border-zinc-800 bg-zinc-900/70 p-5">
                <div className="mx-auto mb-3 flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-emerald-400">
                  <Sparkles className="h-4 w-4" />
                </div>
                <h2 className="text-[13px] font-semibold text-zinc-100">
                  Offline Lecture Companion
                </h2>
                <p className="mt-1.5 text-[12px] leading-relaxed text-zinc-400">
                  Auto-detects concepts, Big-O complexity, code walkthroughs &amp; edge cases in English and Hinglish.
                </p>

                {!isMeetMode && (
                  <button
                    type="button"
                    onClick={handleInstantScan}
                    disabled={isScanning}
                    className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-3 py-2 text-[12px] font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-60"
                  >
                    {isScanning ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Scanning Full Video…
                      </>
                    ) : (
                      <>
                        <Zap className="h-3.5 w-3.5 fill-current" />
                        Instant Scan (Full Video)
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleToggleCapture}
                  className={`${
                    isMeetMode
                      ? 'mt-4 bg-emerald-500 text-zinc-950 hover:bg-emerald-400 font-semibold'
                      : 'mt-2 border border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700 font-medium'
                  } inline-flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-[12px] transition-colors`}
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Start Listening to Tab
                </button>

                <button
                  type="button"
                  onClick={handleLoadDemo}
                  className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-zinc-800"
                >
                  Load Demo Checkpoints
                </button>

                <p className="mt-3 text-[11px] text-zinc-500">
                  Audio stays on your device. Zero uploads.
                </p>
              </div>
            )}
          </div>
        ) : filteredCheckpoints.length === 0 ? (
          <div className="flex h-40 items-center justify-center text-center text-[12px] text-zinc-500">
            No checkpoints match <span className="ml-1 font-mono text-zinc-300">“{query}”</span>.
          </div>
        ) : (
          <div className="relative pl-4">
            {/* Vertical Timeline Rail */}
            <div className="absolute left-[5px] top-2 bottom-2 w-px bg-zinc-800" />

            <div className="space-y-2.5">
              {filteredCheckpoints.map((cp) => {
                const style = CATEGORY_STYLES[cp.category];
                const isActive = activeCheckpointId === cp.id;
                const isExpanded = expandedCheckpointId === cp.id;

                return (
                  <div key={cp.id} className="relative animate-checkpoint-in">
                    {/* Timeline Node Dot */}
                    <span
                      className={`absolute -left-[14px] top-3.5 h-2 w-2 rounded-full ring-2 ring-zinc-950 ${style.dot}`}
                    />

                    <button
                      type="button"
                      onClick={() => handleCheckpointClick(cp)}
                      className={`group w-full rounded-lg border bg-zinc-900/90 p-2.5 text-left transition-all hover:border-zinc-700 hover:bg-zinc-800/80 ${
                        isActive
                          ? 'border-emerald-500/60 ring-1 ring-emerald-500/50'
                          : 'border-zinc-800'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] font-medium text-zinc-400 group-hover:text-zinc-200">
                          [{cp.formattedTime}]
                        </span>
                        <span
                          className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide ${style.badge}`}
                        >
                          {style.label}
                        </span>
                        {cp.complexityBadge && (
                          <span className="inline-flex items-center rounded border border-purple-500/30 bg-purple-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-purple-300">
                            {cp.complexityBadge}
                          </span>
                        )}
                      </div>

                      <h3 className="mt-1.5 text-[13px] font-medium leading-snug text-zinc-100">
                        {cp.title}
                      </h3>

                      <p className="mt-1 text-[12px] leading-relaxed text-zinc-400 select-text">
                        {cp.summary}
                      </p>

                      {isMeetMode && isExpanded && (
                        <div className="mt-2 rounded border border-zinc-800 bg-zinc-950/80 p-2 text-[11px] leading-relaxed text-zinc-300 select-text">
                          {cp.rawText}
                        </div>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
            <div ref={timelineEndRef} />
          </div>
        )}
      </main>

      {/* "Wait, what did he just say?" 60-Second Overlay Sheet */}
      {show60sSheet && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 backdrop-blur-xs">
          <div className="w-full rounded-xl border border-zinc-700 bg-zinc-900 p-3.5 shadow-2xl animate-checkpoint-in">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
              <div className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-amber-400" />
                <span className="text-[12px] font-semibold text-zinc-100">
                  Last 60 Seconds
                </span>
                <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                  Alt+R
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShow60sSheet(false)}
                className="text-zinc-400 hover:text-zinc-200"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-2.5 max-h-56 overflow-y-auto text-[12px] leading-relaxed text-zinc-200 select-text">
              {rolling60sText ? (
                <p>{rolling60sText}</p>
              ) : (
                <p className="text-zinc-500">
                  No speech captured in the last 60 seconds yet. Start listening to populate the rolling buffer.
                </p>
              )}
            </div>

            <div className="mt-3 flex items-center justify-end gap-2 border-t border-zinc-800 pt-2.5">
              <button
                type="button"
                onClick={handleCopy60s}
                disabled={!rolling60sText}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
              >
                {copied60s ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShow60sSheet(false)}
                className="rounded-md bg-zinc-100 px-2.5 py-1 text-[11px] font-semibold text-zinc-950 hover:bg-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sticky Footer (44px) */}
      <footer className="flex h-11 shrink-0 items-center justify-between border-t border-zinc-800 bg-zinc-950 px-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleToggleCapture}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-semibold transition-colors ${
              session.isRecording
                ? 'border border-rose-500/30 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                : 'bg-zinc-100 text-zinc-950 hover:bg-white'
            }`}
          >
            {session.isRecording ? (
              <>
                <Square className="h-3 w-3 fill-current" />
                Stop Listening
              </>
            ) : (
              <>
                <Play className="h-3 w-3 fill-current" />
                Start Listening
              </>
            )}
          </button>

          {!isMeetMode && !session.isRecording && (
            <button
              type="button"
              onClick={handleInstantScan}
              disabled={isScanning}
              title="Instant Scan full YouTube video captions"
              className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25 disabled:opacity-50"
            >
              {isScanning ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Zap className="h-3 w-3" />
              )}
              Scan
            </button>
          )}
        </div>

        <span className="font-mono text-[11px] text-zinc-500">
          {session.checkpoints.length}{' '}
          {session.checkpoints.length === 1 ? 'checkpoint' : 'checkpoints'}
        </span>
      </footer>
    </div>
  );
}
