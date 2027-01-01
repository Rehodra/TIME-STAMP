// AudioWorkletProcessor that downsamples incoming tab audio (e.g., 48kHz) to 16kHz mono Float32Array
// and emits 5-second chunks (80,000 samples) for local Whisper WASM inference.

const TARGET_SAMPLE_RATE = 16000;
const CHUNK_DURATION_SEC = 5;
const CHUNK_SAMPLE_COUNT = TARGET_SAMPLE_RATE * CHUNK_DURATION_SEC;

class PCM16kProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(CHUNK_SAMPLE_COUNT);
    this.writeIndex = 0;
    this.resampleOffset = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) {
      return true;
    }

    const left = input[0];
    const right = input[1];
    if (!left || left.length === 0) {
      return true;
    }

    // Mix down to mono
    const monoLength = left.length;
    const mono = new Float32Array(monoLength);
    if (right && right.length === monoLength) {
      for (let i = 0; i < monoLength; i++) {
        mono[i] = 0.5 * (left[i] + right[i]);
      }
    } else {
      mono.set(left);
    }

    // Linear interpolation downsample from global `sampleRate` to 16000Hz
    const ratio = sampleRate / TARGET_SAMPLE_RATE;
    let pos = this.resampleOffset;

    while (pos < monoLength) {
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = mono[idx];
      const s1 = idx + 1 < monoLength ? mono[idx + 1] : s0;
      const sample = s0 + frac * (s1 - s0);

      this.buffer[this.writeIndex++] = sample;

      if (this.writeIndex >= CHUNK_SAMPLE_COUNT) {
        const chunk = this.buffer.slice();
        this.port.postMessage({ type: 'AUDIO_CHUNK', samples: chunk }, [chunk.buffer]);
        this.writeIndex = 0;
      }

      pos += ratio;
    }

    this.resampleOffset = pos - monoLength;
    return true;
  }
}

registerProcessor('pcm-16k-processor', PCM16kProcessor);
