import { describe, expect, it } from 'vitest';
import {
  CheckpointDetector,
  extractComplexityBadge,
  formatTimestamp,
} from '../checkpointDetector';
import { RollingBuffer60s } from '../rollingBuffer';
import { exportSessionToMarkdown } from '../markdownExporter';
import type { SessionState, TranscriptSegment } from '../../types';

function seg(id: string, startSec: number, endSec: number, text: string): TranscriptSegment {
  return { id, startSec, endSec, text, isFinal: true };
}

describe('CheckpointDetector (Tier 1 Hinglish + English)', () => {
  it('detects CONCEPT, CODE, EDGE_CASE, COMPLEXITY, and SYSTEM_DESIGN in a Hinglish DSA lecture', () => {
    const detector = new CheckpointDetector();

    const cp1 = detector.processSegment(
      seg(
        '1',
        10,
        22,
        'Ab dekhte hain binary search ka core intuition. Toh basically sorted array mein search space half hota hai.'
      )
    );
    expect(cp1).not.toBeNull();
    expect(cp1?.category).toBe('CONCEPT');
    expect(cp1?.formattedTime).toBe('00:10');

    // Within 25s cooldown -> should be ignored
    const blocked = detector.processSegment(
      seg('2', 23, 35, "Let's code the while loop right away.")
    );
    expect(blocked).toBeNull();

    // After 25s cooldown -> CODE
    const cp2 = detector.processSegment(
      seg(
        '3',
        50,
        65,
        'Code karte hain: yahan loop chalega jab tak left pointer <= right pointer hai.'
      )
    );
    expect(cp2).not.toBeNull();
    expect(cp2?.category).toBe('CODE');

    // EDGE_CASE
    const cp3 = detector.processSegment(
      seg(
        '4',
        95,
        110,
        'Dhyan rakhna agar array empty ho toh ye edge case miss mat karna.'
      )
    );
    expect(cp3).not.toBeNull();
    expect(cp3?.category).toBe('EDGE_CASE');

    // COMPLEXITY with Big-O badge
    const cp4 = detector.processSegment(
      seg(
        '5',
        140,
        155,
        'Iski time complexity hogi O(log n) kyunki har step pe array half hota hai.'
      )
    );
    expect(cp4).not.toBeNull();
    expect(cp4?.category).toBe('COMPLEXITY');
    expect(cp4?.complexityBadge).toBe('O(log n)');

    // SYSTEM_DESIGN
    const cp5 = detector.processSegment(
      seg(
        '6',
        190,
        205,
        'High traffic pe database down na ho isliye caching aur load balancer use karte hain.'
      )
    );
    expect(cp5).not.toBeNull();
    expect(cp5?.category).toBe('SYSTEM_DESIGN');
  });

  it('triggers a 180-second fallback checkpoint when no keywords appear', () => {
    const detector = new CheckpointDetector();
    const first = detector.processSegment(
      seg('1', 0, 10, 'Welcome everyone to today session on arrays and pointers.')
    );
    expect(first).toBeNull();

    const mid = detector.processSegment(
      seg('2', 100, 110, 'We are walking through a few dry examples on the whiteboard.')
    );
    expect(mid).toBeNull();

    const fallback = detector.processSegment(
      seg('3', 180, 190, 'Now moving to the next example on the board.')
    );
    expect(fallback).not.toBeNull();
    expect(fallback?.category).toBe('CONCEPT');
  });

  it('runs in under 5ms per chunk', () => {
    const detector = new CheckpointDetector();
    const t0 = performance.now();
    for (let i = 0; i < 50; i++) {
      detector.processSegment(
        seg(
          `s-${i}`,
          i * 30,
          i * 30 + 15,
          'Toh basically time complexity hogi O(n log n) aur yahan loop mein dhyan rakhna.'
        )
      );
    }
    const elapsedPerChunk = (performance.now() - t0) / 50;
    expect(elapsedPerChunk).toBeLessThan(5);
  });

  it('extracts Big-O badges and formats timestamps cleanly', () => {
    expect(extractComplexityBadge('Time is O( n log n )')).toBe('O(n log n)');
    expect(extractComplexityBadge('Space is O(1)')).toBe('O(1)');
    expect(formatTimestamp(134)).toBe('02:14');
    expect(formatTimestamp(3665)).toBe('1:01:05');
  });
});

describe('RollingBuffer60s', () => {
  it('retains only segments within the last 60 seconds', () => {
    const buffer = new RollingBuffer60s();
    buffer.addSegment(seg('1', 0, 15, 'Oldest speech'));
    buffer.addSegment(seg('2', 40, 55, 'Middle speech'));
    buffer.addSegment(seg('3', 70, 85, 'Latest speech'));

    // 85 - 15 = 70 > 60 -> segment 1 pruned
    // 85 - 55 = 30 <= 60 -> segment 2 kept
    const text = buffer.getBufferText();
    expect(text).not.toContain('Oldest speech');
    expect(text).toContain('Middle speech');
    expect(text).toContain('Latest speech');
  });
});

describe('exportSessionToMarkdown', () => {
  it('formats checkpoints with YouTube &t=...s jump links', () => {
    const session: SessionState = {
      sessionId: 'test-1',
      source: 'YOUTUBE',
      url: 'https://www.youtube.com/watch?v=VIDEO_ID',
      title: 'Binary Search Fundamentals',
      isRecording: false,
      isOfflineReady: true,
      checkpoints: [
        {
          id: 'cp-1',
          timestampSec: 134,
          formattedTime: '02:14',
          category: 'CONCEPT',
          title: 'Binary Search Intuition',
          summary: 'Sorted-array requirement and halving search space.',
          rawText: '...',
        },
        {
          id: 'cp-2',
          timestampSec: 402,
          formattedTime: '06:42',
          category: 'COMPLEXITY',
          title: 'Time Complexity Analysis',
          summary: 'Search space halved every step.',
          rawText: '...',
          complexityBadge: 'O(log n)',
        },
      ],
      rollingBuffer60s: [],
    };

    const md = exportSessionToMarkdown(session, 'Dec 31, 2026');
    expect(md).toContain('# Binary Search Fundamentals');
    expect(md).toContain('Generated offline with LecturePulse • Dec 31, 2026');
    expect(md).toContain('([Jump](https://youtube.com/watch?v=VIDEO_ID&t=134s))');
    expect(md).toContain('`COMPLEXITY` `O(log n)`');
    expect(md).toContain('([Jump](https://youtube.com/watch?v=VIDEO_ID&t=402s))');
  });
});
