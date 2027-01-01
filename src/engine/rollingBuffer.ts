import type { TranscriptSegment } from '../types';

export const ROLLING_BUFFER_WINDOW_SEC = 60;

export class RollingBuffer60s {
  private segments: TranscriptSegment[] = [];

  addSegment(segment: TranscriptSegment): TranscriptSegment[] {
    if (!segment.isFinal || !segment.text.trim()) {
      return this.getSegments();
    }
    this.segments.push(segment);
    this.prune(segment.endSec);
    return this.getSegments();
  }

  prune(latestTimestampSec: number): void {
    this.segments = this.segments.filter(
      (seg) => latestTimestampSec - seg.endSec <= ROLLING_BUFFER_WINDOW_SEC
    );
  }

  getSegments(): TranscriptSegment[] {
    return [...this.segments];
  }

  getBufferText(): string {
    return this.segments.map((s) => s.text.trim()).join(' ');
  }

  clear(): void {
    this.segments = [];
  }
}
