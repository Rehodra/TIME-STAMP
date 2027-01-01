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

export type SessionSource = 'YOUTUBE' | 'MEET' | 'OTHER';

export interface SessionState {
  sessionId: string;
  source: SessionSource;
  url: string;
  title: string;
  isRecording: boolean;
  isAdPaused?: boolean;
  isOfflineReady: boolean;
  modelProgress?: number; // 0..100 when loading local WASM model
  checkpoints: Checkpoint[];
  rollingBuffer60s: TranscriptSegment[];
}

export interface TabMetadata {
  source: SessionSource;
  url: string;
  title: string;
  currentTimeSec?: number;
}

export type ExtensionMessage =
  | { type: 'SEEK_VIDEO'; timestampSec: number }
  | { type: 'GET_TAB_METADATA' }
  | { type: 'TAB_METADATA'; payload: TabMetadata }
  | { type: 'START_CAPTURE' }
  | { type: 'STOP_CAPTURE' }
  | {
      type: 'OFFSCREEN_START_CAPTURE';
      streamId: string;
      source: SessionSource;
      url: string;
      title: string;
      initialTimeSec: number;
      existingCheckpoints?: Checkpoint[];
      existingRollingBuffer?: TranscriptSegment[];
    }
  | { type: 'OFFSCREEN_STOP_CAPTURE' }
  | { type: 'OFFSCREEN_AD_STATE'; isAdPlaying: boolean; currentTimeSec?: number }
  | { type: 'SESSION_STATE_UPDATE'; payload: SessionState }
  | { type: 'GET_SESSION_STATE' }
  | { type: 'TOGGLE_60S_REWIND' }
  | { type: 'SCAN_YOUTUBE_CAPTIONS' }
  | { type: 'LOAD_MOCK_DEMO' }
  | { type: 'CLEAR_SESSION' }
  | { type: 'CAPTURE_ERROR'; error: string };
