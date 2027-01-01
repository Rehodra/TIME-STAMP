import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import { CheckpointDetector } from '../engine/checkpointDetector';
import { RollingBuffer60s } from '../engine/rollingBuffer';
import type { Checkpoint, ExtensionMessage, SessionSource, SessionState, TranscriptSegment } from '../types';

// Configure local-only ONNX WASM paths bundled inside the extension
if (env.backends.onnx.wasm) {
  env.backends.onnx.wasm.wasmPaths = chrome.runtime.getURL('ort-wasm/');
  env.backends.onnx.wasm.numThreads = 1;
}
env.useBrowserCache = true;

let transcriberPromise: Promise<AutomaticSpeechRecognitionPipeline> | null = null;
let activeStream: MediaStream | null = null;
let audioContext: AudioContext | null = null;
let workletNode: AudioWorkletNode | null = null;

const detector = new CheckpointDetector();
const rollingBuffer = new RollingBuffer60s();

let isCapturing = false;
let isAdPaused = false;
let chunkQueue: Float32Array[] = [];
let isProcessingQueue = false;
let chunkCounter = 0;

let sessionState: SessionState = {
  sessionId: crypto.randomUUID(),
  source: 'YOUTUBE',
  url: '',
  title: '',
  isRecording: false,
  isAdPaused: false,
  isOfflineReady: false,
  checkpoints: [],
  rollingBuffer60s: [],
};
let initialOffsetSec = 0;
let liveVideoTimeSec: number | null = null;

function emitSessionState() {
  void chrome.runtime
    .sendMessage({
      type: 'SESSION_STATE_UPDATE',
      payload: { ...sessionState },
    } satisfies ExtensionMessage)
    .catch(() => {});
}

async function getTranscriber(): Promise<AutomaticSpeechRecognitionPipeline> {
  if (!transcriberPromise) {
    transcriberPromise = (async () => {
      const asr = await pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny', {
        dtype: 'q8',
        device: 'wasm',
        progress_callback: (info: { status?: string; progress?: number }) => {
          if (typeof info.progress === 'number') {
            sessionState = { ...sessionState, modelProgress: info.progress };
            emitSessionState();
          }
        },
      });
      sessionState = { ...sessionState, isOfflineReady: true, modelProgress: 100 };
      emitSessionState();
      return asr;
    })();
  }
  return transcriberPromise;
}

function computeRms(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.sqrt(sum / samples.length);
}

async function processAudioQueue(): Promise<void> {
  if (isProcessingQueue || !isCapturing) return;
  isProcessingQueue = true;

  try {
    const asr = await getTranscriber();

    while (chunkQueue.length > 0 && isCapturing) {
      const samples = chunkQueue.shift()!;
      if (isAdPaused) {
        continue;
      }
      const currentChunkIdx = chunkCounter++;
      const endSec =
        liveVideoTimeSec !== null
          ? liveVideoTimeSec
          : initialOffsetSec + (currentChunkIdx + 1) * 5;
      const startSec = Math.max(0, endSec - 5);

      // Skip near-silent chunks to save CPU
      if (computeRms(samples) < 0.004) {
        continue;
      }

      const result = await asr(samples, {
        language: 'english',
        task: 'transcribe',
        no_repeat_ngram_size: 3,
        repetition_penalty: 1.2,
      });

      const text = (Array.isArray(result) ? result[0]?.text : result.text)?.trim() ?? '';
      if (!text || text === '[BLANK_AUDIO]' || text.startsWith('[Music]')) {
        continue;
      }

      const segment: TranscriptSegment = {
        id: `seg-${currentChunkIdx}`,
        startSec,
        endSec,
        text,
        isFinal: true,
      };

      const updatedBuffer = rollingBuffer.addSegment(segment);
      const newCheckpoint: Checkpoint | null = detector.processSegment(segment);

      sessionState = {
        ...sessionState,
        rollingBuffer60s: updatedBuffer,
        checkpoints: newCheckpoint
          ? [...sessionState.checkpoints, newCheckpoint]
          : sessionState.checkpoints,
      };
      emitSessionState();
    }
  } catch (err) {
    void chrome.runtime
      .sendMessage({
        type: 'CAPTURE_ERROR',
        error: err instanceof Error ? err.message : String(err),
      } satisfies ExtensionMessage)
      .catch(() => {});
  } finally {
    isProcessingQueue = false;
  }
}

async function startAudioCapture(params: {
  streamId: string;
  source: SessionSource;
  url: string;
  title: string;
  initialTimeSec: number;
  existingCheckpoints?: Checkpoint[];
  existingRollingBuffer?: TranscriptSegment[];
}): Promise<void> {
  stopAudioCapture();

  detector.reset();
  rollingBuffer.clear();
  if (params.existingRollingBuffer?.length) {
    for (const seg of params.existingRollingBuffer) {
      rollingBuffer.addSegment(seg);
    }
  }
  chunkQueue = [];
  chunkCounter = 0;
  initialOffsetSec = params.initialTimeSec;
  liveVideoTimeSec = params.source === 'YOUTUBE' ? params.initialTimeSec : null;
  isAdPaused = false;
  isCapturing = true;

  sessionState = {
    sessionId: crypto.randomUUID(),
    source: params.source,
    url: params.url,
    title: params.title,
    isRecording: true,
    isAdPaused: false,
    isOfflineReady: sessionState.isOfflineReady,
    checkpoints: params.existingCheckpoints ?? [],
    rollingBuffer60s: rollingBuffer.getSegments(),
  };
  emitSessionState();

  activeStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      mandatory: {
        chromeMediaSource: 'tab',
        chromeMediaSourceId: params.streamId,
      },
    } as MediaTrackConstraints,
    video: false,
  });

  audioContext = new AudioContext();
  const sourceNode = audioContext.createMediaStreamSource(activeStream);

  // Route tab audio back to speakers so the user can still hear the lecture
  sourceNode.connect(audioContext.destination);

  await audioContext.audioWorklet.addModule(chrome.runtime.getURL('audio-worklet.js'));
  workletNode = new AudioWorkletNode(audioContext, 'pcm-16k-processor');
  workletNode.port.onmessage = (event: MessageEvent<{ type: string; samples?: Float32Array }>) => {
    if (event.data?.type === 'AUDIO_CHUNK' && event.data.samples && isCapturing && !isAdPaused) {
      chunkQueue.push(event.data.samples);
      void processAudioQueue();
    }
  };
  sourceNode.connect(workletNode);

  // Pre-warm local Whisper WASM model immediately
  void getTranscriber().catch((err) => {
    void chrome.runtime
      .sendMessage({
        type: 'CAPTURE_ERROR',
        error: err instanceof Error ? err.message : String(err),
      } satisfies ExtensionMessage)
      .catch(() => {});
  });
}

function stopAudioCapture(): void {
  isCapturing = false;
  chunkQueue = [];

  if (workletNode) {
    workletNode.disconnect();
    workletNode = null;
  }
  if (audioContext) {
    void audioContext.close().catch(() => {});
    audioContext = null;
  }
  if (activeStream) {
    activeStream.getTracks().forEach((t) => t.stop());
    activeStream = null;
  }

  if (sessionState.isRecording) {
    const flushedCp = detector.flush();
    sessionState = {
      ...sessionState,
      isRecording: false,
      checkpoints: flushedCp
        ? [...sessionState.checkpoints, flushedCp]
        : sessionState.checkpoints,
    };
    emitSessionState();
  }
}

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  if (message.type === 'OFFSCREEN_START_CAPTURE') {
    void startAudioCapture({
      streamId: message.streamId,
      source: message.source,
      url: message.url,
      title: message.title,
      initialTimeSec: message.initialTimeSec,
      existingCheckpoints: message.existingCheckpoints,
      existingRollingBuffer: message.existingRollingBuffer,
    })
      .then(() => sendResponse({ ok: true }))
      .catch((err) => {
        void chrome.runtime.sendMessage({
          type: 'CAPTURE_ERROR',
          error: err instanceof Error ? err.message : String(err),
        } satisfies ExtensionMessage);
        sendResponse({ ok: false });
      });
    return true;
  }

  if (message.type === 'OFFSCREEN_STOP_CAPTURE') {
    stopAudioCapture();
    sendResponse({ ok: true });
    return true;
  }

  if (message.type === 'OFFSCREEN_AD_STATE') {
    if (typeof message.currentTimeSec === 'number' && !message.isAdPlaying) {
      liveVideoTimeSec = message.currentTimeSec;
    }
    if (isAdPaused !== message.isAdPlaying) {
      isAdPaused = message.isAdPlaying;
      if (isAdPaused) {
        chunkQueue = [];
      }
      sessionState = { ...sessionState, isAdPaused };
      emitSessionState();
    }
    sendResponse({ ok: true });
    return true;
  }

  return false;
});
