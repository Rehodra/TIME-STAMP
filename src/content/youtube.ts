import type { ExtensionMessage, TabMetadata, TranscriptSegment } from '../types';

function getVideoElement(): HTMLVideoElement | null {
  return document.querySelector<HTMLVideoElement>('video.html5-main-video') ?? document.querySelector<HTMLVideoElement>('video');
}

function getYouTubeTitle(): string {
  const titleEl =
    document.querySelector('h1.ytd-watch-metadata yt-formatted-string') ??
    document.querySelector('h1.title yt-formatted-string') ??
    document.querySelector('title');
  const raw = titleEl?.textContent?.trim() ?? document.title;
  return raw.replace(/\s*-\s*YouTube$/i, '').trim() || 'YouTube Lecture';
}

interface CaptionTrack {
  baseUrl: string;
  languageCode: string;
  kind?: string;
}

interface Json3Event {
  tStartMs?: number;
  dDurationMs?: number;
  segs?: Array<{ utf8?: string }>;
}

async function fetchYouTubeTranscriptSegments(): Promise<TranscriptSegment[]> {
  const params = new URLSearchParams(window.location.search);
  const videoId = params.get('v');
  if (!videoId) {
    throw new Error('Open a YouTube watch page (?v=...) to scan captions.');
  }

  const html = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`).then(
    (r) => r.text()
  );
  const match = html.match(/"captionTracks":(\[.*?\])/);
  if (!match) {
    throw new Error('No captions available for this video. Use "Start Listening" for local Whisper audio.');
  }

  const tracks = JSON.parse(match[1]) as CaptionTrack[];
  if (!tracks.length) {
    throw new Error('No caption tracks found for this video.');
  }

  // Prefer manual English, then auto-generated English, then first track
  const preferred =
    tracks.find((t) => t.languageCode.startsWith('en') && t.kind !== 'asr') ??
    tracks.find((t) => t.languageCode.startsWith('en')) ??
    tracks[0];

  const jsonUrl = `${preferred.baseUrl}&fmt=json3`;
  const data = (await fetch(jsonUrl).then((r) => r.json())) as { events?: Json3Event[] };
  const events = data.events ?? [];

  const segments: TranscriptSegment[] = [];
  let bucketText = '';
  let bucketStartSec = 0;
  let bucketEndSec = 0;
  let idx = 0;

  for (const ev of events) {
    if (!ev.segs || typeof ev.tStartMs !== 'number') continue;
    const text = ev.segs
      .map((s) => s.utf8 ?? '')
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;

    const startSec = ev.tStartMs / 1000;
    const endSec = (ev.tStartMs + (ev.dDurationMs ?? 2000)) / 1000;

    if (!bucketText) {
      bucketStartSec = startSec;
      bucketText = text;
      bucketEndSec = endSec;
    } else if (endSec - bucketStartSec <= 10) {
      bucketText += ' ' + text;
      bucketEndSec = endSec;
    } else {
      segments.push({
        id: `yt-${idx++}`,
        startSec: bucketStartSec,
        endSec: bucketEndSec,
        text: bucketText,
        isFinal: true,
      });
      bucketStartSec = startSec;
      bucketEndSec = endSec;
      bucketText = text;
    }
  }

  if (bucketText) {
    segments.push({
      id: `yt-${idx++}`,
      startSec: bucketStartSec,
      endSec: bucketEndSec,
      text: bucketText,
      isFinal: true,
    });
  }

  if (segments.length === 0) {
    throw new Error('Caption track was empty. Try "Start Listening" instead.');
  }

  return segments;
}

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  if (message.type === 'SEEK_VIDEO') {
    const video = getVideoElement();
    if (video) {
      video.currentTime = Math.max(0, message.timestampSec);
      if (video.paused) {
        void video.play().catch(() => {
          // Autoplay may be blocked if user hasn't interacted; seeking still succeeded.
        });
      }
      sendResponse({ ok: true, currentTime: video.currentTime });
    } else {
      sendResponse({ ok: false, error: 'No video element found on page' });
    }
    return true;
  }

  if (message.type === 'GET_TAB_METADATA') {
    const video = getVideoElement();
    const metadata: TabMetadata = {
      source: 'YOUTUBE',
      url: window.location.href,
      title: getYouTubeTitle(),
      currentTimeSec: video ? Math.floor(video.currentTime) : 0,
    };
    sendResponse(metadata);
    return true;
  }

  if (message.type === 'SCAN_YOUTUBE_CAPTIONS') {
    void fetchYouTubeTranscriptSegments()
      .then((segments) => {
        sendResponse({
          ok: true,
          title: getYouTubeTitle(),
          url: window.location.href,
          segments,
        });
      })
      .catch((err) => {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      });
    return true;
  }

  return false;
});

// Fallback Alt+R listener inside the YouTube tab in case Chrome command shortcut is unbound
window.addEventListener('keydown', (e) => {
  if (e.altKey && (e.key === 'r' || e.key === 'R')) {
    void chrome.runtime.sendMessage({ type: 'TOGGLE_60S_REWIND' } satisfies ExtensionMessage);
  }
});
