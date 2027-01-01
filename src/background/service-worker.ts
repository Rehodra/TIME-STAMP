import { CheckpointDetector } from '../engine/checkpointDetector';
import { RollingBuffer60s } from '../engine/rollingBuffer';
import type { Checkpoint, ExtensionMessage, SessionState, TabMetadata, TranscriptSegment } from '../types';
import { MOCK_CHECKPOINTS, MOCK_ROLLING_BUFFER } from '../sidepanel/mockData';

const OFFSCREEN_DOCUMENT_PATH = 'offscreen.html';
const STORAGE_KEY = 'lecturepulse_session';

const defaultSessionState: SessionState = {
  sessionId: crypto.randomUUID(),
  source: 'YOUTUBE',
  url: '',
  title: 'No active lecture',
  isRecording: false,
  isOfflineReady: true,
  checkpoints: [],
  rollingBuffer60s: [],
};

let currentSession: SessionState = { ...defaultSessionState };
let capturingTabId: number | null = null;
let adPollInterval: ReturnType<typeof setInterval> | null = null;

function stopAdPolling() {
  if (adPollInterval !== null) {
    clearInterval(adPollInterval);
    adPollInterval = null;
  }
  capturingTabId = null;
}

function startAdPolling(tabId: number) {
  stopAdPolling();
  capturingTabId = tabId;
  adPollInterval = setInterval(() => {
    if (capturingTabId === null) return;
    void chrome.scripting
      .executeScript({
        target: { tabId: capturingTabId },
        func: () => {
          const isAdPlaying = Boolean(
            document.querySelector(
              '.html5-video-player.ad-showing, .html5-video-player.ad-interrupting'
            )
          );
          const video =
            document.querySelector<HTMLVideoElement>('video.html5-main-video') ??
            document.querySelector<HTMLVideoElement>('video');
          return {
            isAdPlaying,
            currentTimeSec: video ? Math.floor(video.currentTime) : undefined,
          };
        },
      })
      .then((results) => {
        const info = results[0]?.result;
        if (info) {
          void chrome.runtime
            .sendMessage({
              type: 'OFFSCREEN_AD_STATE',
              isAdPlaying: info.isAdPlaying,
              currentTimeSec: info.currentTimeSec,
            } satisfies ExtensionMessage)
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, 1500);
}

// Restore persisted session on service worker startup
chrome.storage.local.get(STORAGE_KEY).then((res) => {
  const saved = res[STORAGE_KEY] as SessionState | undefined;
  if (saved) {
    currentSession = { ...saved, isRecording: false };
  }
});

// Use action.onClicked instead of openPanelOnActionClick so clicking the toolbar icon
// always grants `activeTab` permission for chrome.tabCapture.getMediaStreamId().
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: false })
  .catch((err) => console.error('Failed to set panel behavior:', err));

chrome.action.onClicked.addListener((tab) => {
  if (tab.windowId !== undefined) {
    void chrome.sidePanel.open({ windowId: tab.windowId }).catch((err) => {
      console.error('Failed to open side panel:', err);
    });
  }
});

async function getActiveTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab;
}

async function getTabMetadata(tab: chrome.tabs.Tab): Promise<TabMetadata> {
  const url = tab.url ?? '';
  const isYouTube = url.includes('youtube.com');
  const isMeet = url.includes('meet.google.com');
  const fallback: TabMetadata = {
    source: isYouTube ? 'YOUTUBE' : isMeet ? 'MEET' : 'OTHER',
    url,
    title: tab.title ?? 'Active Tab',
    currentTimeSec: 0,
  };

  if (!tab.id || (!isYouTube && !isMeet)) {
    return fallback;
  }

  try {
    const response = (await chrome.tabs.sendMessage(tab.id, {
      type: 'GET_TAB_METADATA',
    } satisfies ExtensionMessage)) as TabMetadata | undefined;
    return response ?? fallback;
  } catch {
    // Content script may not be injected yet on an already-open tab; read directly via scripting
    if (isYouTube) {
      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => {
            const video =
              document.querySelector<HTMLVideoElement>('video.html5-main-video') ??
              document.querySelector<HTMLVideoElement>('video');
            const titleEl =
              document.querySelector('h1.ytd-watch-metadata yt-formatted-string') ??
              document.querySelector('h1.title yt-formatted-string');
            const title =
              titleEl?.textContent?.trim() ||
              document.title.replace(/\s*-\s*YouTube$/i, '').trim() ||
              'YouTube Lecture';
            return {
              title,
              currentTimeSec: video ? Math.floor(video.currentTime) : 0,
            };
          },
        });
        const data = results[0]?.result;
        if (data) {
          return {
            source: 'YOUTUBE',
            url,
            title: data.title,
            currentTimeSec: data.currentTimeSec,
          };
        }
      } catch {
        // Ignore if scripting is blocked
      }
    }
    return fallback;
  }
}

async function ensureOffscreenDocument(): Promise<void> {
  const offscreenUrl = chrome.runtime.getURL(OFFSCREEN_DOCUMENT_PATH);
  const existingContexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [offscreenUrl],
  });
  if (existingContexts.length > 0) return;

  await chrome.offscreen.createDocument({
    url: OFFSCREEN_DOCUMENT_PATH,
    reasons: [chrome.offscreen.Reason.USER_MEDIA],
    justification: 'Capture tab audio and run local WebAssembly speech-to-text offline.',
  });
}

function broadcastSessionState(state: SessionState) {
  currentSession = state;
  void chrome.storage.local.set({ [STORAGE_KEY]: state });
  void chrome.runtime.sendMessage({
    type: 'SESSION_STATE_UPDATE',
    payload: state,
  } satisfies ExtensionMessage).catch(() => {
    // Side panel may be closed; state is persisted in storage.
  });
}

async function startCapture(): Promise<void> {
  const tab = await getActiveTab();
  if (!tab?.id) {
    void chrome.runtime.sendMessage({
      type: 'CAPTURE_ERROR',
      error: 'No active tab found to capture.',
    } satisfies ExtensionMessage).catch(() => {});
    return;
  }

  const url = tab.url ?? '';
  if (
    url.startsWith('chrome://') ||
    url.startsWith('edge://') ||
    url.startsWith('chrome-extension://') ||
    url.startsWith('about:')
  ) {
    void chrome.runtime.sendMessage({
      type: 'CAPTURE_ERROR',
      error: 'Switch to a YouTube or Google Meet tab first — browser system pages cannot be captured.',
    } satisfies ExtensionMessage).catch(() => {});
    return;
  }

  const metadata = await getTabMetadata(tab);

  try {
    await ensureOffscreenDocument();
    const streamId = await new Promise<string>((resolve, reject) => {
      chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id }, (id) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(id);
        }
      });
    });

    const isSameVideo = currentSession.url === metadata.url;
    const preservedCheckpoints = isSameVideo ? currentSession.checkpoints : [];
    const preservedBuffer = isSameVideo ? currentSession.rollingBuffer60s : [];

    const nextState: SessionState = {
      ...currentSession,
      sessionId: isSameVideo ? currentSession.sessionId : crypto.randomUUID(),
      source: metadata.source,
      url: metadata.url,
      title: metadata.title,
      isRecording: true,
      isAdPaused: false,
      checkpoints: preservedCheckpoints,
      rollingBuffer60s: preservedBuffer,
    };
    broadcastSessionState(nextState);

    await chrome.runtime.sendMessage({
      type: 'OFFSCREEN_START_CAPTURE',
      streamId,
      source: metadata.source,
      url: metadata.url,
      title: metadata.title,
      initialTimeSec: metadata.currentTimeSec ?? 0,
      existingCheckpoints: preservedCheckpoints,
      existingRollingBuffer: preservedBuffer,
    } satisfies ExtensionMessage);

    if (metadata.source === 'YOUTUBE') {
      startAdPolling(tab.id);
    }
  } catch (err) {
    const rawMessage = err instanceof Error ? err.message : String(err);
    const friendlyMessage = rawMessage.includes('activeTab')
      ? 'Permission needed for this tab: click the LecturePulse icon in Chrome’s toolbar once while on the YouTube/Meet tab, then click Start Listening.'
      : rawMessage;
    broadcastSessionState({ ...currentSession, isRecording: false });
    void chrome.runtime.sendMessage({
      type: 'CAPTURE_ERROR',
      error: friendlyMessage,
    } satisfies ExtensionMessage).catch(() => {});
  }
}

async function stopCapture(): Promise<void> {
  stopAdPolling();
  try {
    await chrome.runtime.sendMessage({
      type: 'OFFSCREEN_STOP_CAPTURE',
    } satisfies ExtensionMessage);
  } catch {
    // Offscreen might not be open; fall back to latest stored session
    const res = await chrome.storage.local.get(STORAGE_KEY);
    const saved = (res[STORAGE_KEY] as SessionState | undefined) ?? currentSession;
    broadcastSessionState({ ...saved, isRecording: false });
  }
}

chrome.commands.onCommand.addListener((command) => {
  if (command === 'toggle-60s-rewind') {
    void chrome.runtime.sendMessage({
      type: 'TOGGLE_60S_REWIND',
    } satisfies ExtensionMessage).catch(() => {});
  }
});

// Keep Side Panel tab context synced when user switches tabs while idle
async function syncActiveTabContext() {
  if (currentSession.isRecording) return;
  const tab = await getActiveTab();
  if (!tab) return;
  const meta = await getTabMetadata(tab);
  if (meta.source !== currentSession.source || meta.url !== currentSession.url) {
    broadcastSessionState({
      ...currentSession,
      source: meta.source,
      url: meta.url,
      title: meta.title,
    });
  }
}

chrome.tabs.onActivated.addListener(() => {
  void syncActiveTabContext();
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (tab.active && (changeInfo.status === 'complete' || changeInfo.title)) {
    void syncActiveTabContext();
  }
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  if (message.type === 'GET_SESSION_STATE') {
    void (async () => {
      const tab = await getActiveTab();
      if (tab && !currentSession.isRecording) {
        const meta = await getTabMetadata(tab);
        if (meta.source !== 'OTHER' && !currentSession.url) {
          currentSession = {
            ...currentSession,
            source: meta.source,
            url: meta.url,
            title: meta.title,
          };
        }
      }
      sendResponse(currentSession);
    })();
    return true;
  }

  if (message.type === 'START_CAPTURE') {
    void startCapture().then(() => sendResponse({ ok: true }));
    return true;
  }

  if (message.type === 'STOP_CAPTURE') {
    void stopCapture().then(() => sendResponse({ ok: true }));
    return true;
  }

  if (message.type === 'SEEK_VIDEO') {
    void getActiveTab().then(async (tab) => {
      if (!tab?.id) {
        sendResponse({ ok: false, error: 'No active tab' });
        return;
      }
      try {
        const res = await chrome.tabs.sendMessage(tab.id, message);
        sendResponse(res);
      } catch {
        // Fallback if YouTube tab was open before extension reload
        try {
          const ts = message.timestampSec;
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: (targetSec: number) => {
              const video =
                document.querySelector<HTMLVideoElement>('video.html5-main-video') ??
                document.querySelector<HTMLVideoElement>('video');
              if (video) {
                video.currentTime = Math.max(0, targetSec);
                if (video.paused) void video.play().catch(() => {});
              }
            },
            args: [ts],
          });
          sendResponse({ ok: true });
        } catch (err) {
          sendResponse({ ok: false, error: String(err) });
        }
      }
    });
    return true;
  }

  if (message.type === 'SESSION_STATE_UPDATE') {
    broadcastSessionState(message.payload);
    sendResponse({ ok: true });
    return true;
  }

  if (message.type === 'SCAN_YOUTUBE_CAPTIONS') {
    void (async () => {
      const tab = await getActiveTab();
      if (!tab?.id || !tab.url?.includes('youtube.com/watch')) {
        sendResponse({
          ok: false,
          error: 'Open a YouTube video (youtube.com/watch?v=...) to run Instant Scan.',
        });
        return;
      }

      try {
        let scanRes:
          | { ok: boolean; title?: string; url?: string; segments?: TranscriptSegment[]; error?: string }
          | undefined;
        try {
          scanRes = (await chrome.tabs.sendMessage(tab.id, message)) as typeof scanRes;
        } catch {
          // Tab was open before extension reload; inject content-youtube.js and retry
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['content-youtube.js'],
          });
          scanRes = (await chrome.tabs.sendMessage(tab.id, message)) as typeof scanRes;
        }

        if (!scanRes?.ok || !scanRes.segments) {
          sendResponse({ ok: false, error: scanRes?.error ?? 'Failed to scan YouTube captions.' });
          return;
        }

        const detector = new CheckpointDetector();
        const buffer = new RollingBuffer60s();
        const checkpoints: Checkpoint[] = [];

        for (const seg of scanRes.segments) {
          buffer.addSegment(seg);
          const cp = detector.processSegment(seg);
          if (cp) checkpoints.push(cp);
        }
        const flushed = detector.flush();
        if (flushed) checkpoints.push(flushed);

        const nextState: SessionState = {
          sessionId: crypto.randomUUID(),
          source: 'YOUTUBE',
          url: scanRes.url ?? tab.url,
          title: scanRes.title ?? tab.title ?? 'YouTube Lecture',
          isRecording: false,
          isAdPaused: false,
          isOfflineReady: true,
          checkpoints,
          rollingBuffer60s: buffer.getSegments(),
        };
        broadcastSessionState(nextState);
        sendResponse({ ok: true, count: checkpoints.length });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();
    return true;
  }

  if (message.type === 'LOAD_MOCK_DEMO') {
    void getActiveTab().then(async (tab) => {
      const meta = tab ? await getTabMetadata(tab) : null;
      const demoState: SessionState = {
        ...currentSession,
        sessionId: 'demo-session',
        source: meta?.source === 'MEET' ? 'MEET' : 'YOUTUBE',
        url: meta?.url || 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        title: meta?.title || 'Binary Search in 1D Array (Hinglish DSA Demo)',
        isRecording: false,
        isOfflineReady: true,
        checkpoints: MOCK_CHECKPOINTS,
        rollingBuffer60s: MOCK_ROLLING_BUFFER,
      };
      broadcastSessionState(demoState);
      sendResponse(demoState);
    });
    return true;
  }

  if (message.type === 'CLEAR_SESSION') {
    const cleared: SessionState = {
      ...defaultSessionState,
      sessionId: crypto.randomUUID(),
    };
    broadcastSessionState(cleared);
    sendResponse(cleared);
    return true;
  }

  return false;
});
