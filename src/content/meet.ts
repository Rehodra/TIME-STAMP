import type { ExtensionMessage, TabMetadata } from '../types';

function getMeetTitle(): string {
  const meetingTitle =
    document.querySelector('[data-meeting-title]')?.getAttribute('data-meeting-title') ??
    document.title;
  return meetingTitle.replace(/^Meet\s*-\s*/i, '').trim() || 'Google Meet Lecture';
}

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  if (message.type === 'GET_TAB_METADATA') {
    const metadata: TabMetadata = {
      source: 'MEET',
      url: window.location.href,
      title: getMeetTitle(),
      currentTimeSec: 0,
    };
    sendResponse(metadata);
    return true;
  }
  return false;
});

window.addEventListener('keydown', (e) => {
  if (e.altKey && (e.key === 'r' || e.key === 'R')) {
    void chrome.runtime.sendMessage({ type: 'TOGGLE_60S_REWIND' } satisfies ExtensionMessage);
  }
});
