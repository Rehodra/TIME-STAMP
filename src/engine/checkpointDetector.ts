import type { Checkpoint, CheckpointCategory, TranscriptSegment } from '../types';

export const COOLDOWN_SEC = 25;
export const FALLBACK_SEC = 180;
export const WINDOW_SEC = 25;

export const BIG_O_REGEX = /\bO\s*\(\s*[a-zA-Z0-9\s\^\+\*\-log]+\s*\)/i;

export const CATEGORY_TRIGGERS: Record<CheckpointCategory, string[]> = {
  COMPLEXITY: [
    'time complexity',
    'space complexity',
    'big o',
    'complexity is',
    'o(1)',
    'o(n)',
    'o(log n)',
    'o(n log n)',
    'o(n^2)',
    'complexity hogi',
    'complexity hai',
    'kitna time lega',
    'space lega',
  ],
  CODE: [
    "let's code",
    'lets code',
    'implementation',
    'write the code',
    'while loop',
    'for loop',
    'run a loop',
    'loop from',
    'left pointer',
    'right pointer',
    'two pointer',
    'dry run',
    'pseudocode',
    'initialize',
    'code dekhte',
    'code karte',
    'yahan loop',
    'function banate',
  ],
  EDGE_CASE: [
    'edge case',
    'corner case',
    'gotcha',
    'common mistake',
    'empty array',
    'null check',
    'base case',
    'interview trap',
    'be careful',
    'dhyan rakhna',
    'galti karte',
    'agar array empty',
    'ye case miss',
  ],
  SYSTEM_DESIGN: [
    'bottleneck',
    'load balancer',
    'caching',
    'redis',
    'sharding',
    'horizontal scaling',
    'vertical scaling',
    'rate limit',
    'single point of failure',
    'scale kaise',
    'database down',
    'trade off',
  ],
  CONCEPT: [
    'basically',
    'intuition',
    'the idea is',
    "let's understand",
    'lets understand',
    'definition',
    'first approach',
    'brute force',
    'optimal approach',
    'sliding window',
    'constant window',
    'variable window',
    'pattern',
    'samajhte hain',
    'ab dekhte hain',
    'toh basically',
    'iska matlab',
  ],
};

const CATEGORY_PRIORITY: CheckpointCategory[] = [
  'COMPLEXITY',
  'EDGE_CASE',
  'SYSTEM_DESIGN',
  'CODE',
  'CONCEPT',
];

const DEFAULT_TITLES: Record<CheckpointCategory, string> = {
  COMPLEXITY: 'Time & Space Complexity Analysis',
  CODE: 'Code Implementation Walkthrough',
  EDGE_CASE: 'Edge Cases & Common Pitfalls',
  SYSTEM_DESIGN: 'System Design & Scaling Trade-offs',
  CONCEPT: 'Core Concept & Intuition',
};

export function formatTimestamp(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(rem).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function extractComplexityBadge(text: string): string | undefined {
  const match = text.match(BIG_O_REGEX);
  if (!match) return undefined;
  return match[0].replace(/\s+/g, ' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');
}

function scoreText(text: string): {
  scores: Record<CheckpointCategory, number>;
  matchedKeywords: string[];
} {
  const lower = text.toLowerCase();
  const scores: Record<CheckpointCategory, number> = {
    COMPLEXITY: 0,
    CODE: 0,
    EDGE_CASE: 0,
    SYSTEM_DESIGN: 0,
    CONCEPT: 0,
  };
  const matchedKeywords: string[] = [];

  for (const category of CATEGORY_PRIORITY) {
    for (const phrase of CATEGORY_TRIGGERS[category]) {
      if (lower.includes(phrase)) {
        scores[category] += 1;
        matchedKeywords.push(phrase);
      }
    }
  }

  if (BIG_O_REGEX.test(text)) {
    scores.COMPLEXITY += 2;
  }

  return { scores, matchedKeywords };
}

function pickBestCategory(scores: Record<CheckpointCategory, number>): {
  category: CheckpointCategory;
  maxScore: number;
} {
  let best: CheckpointCategory = 'CONCEPT';
  let maxScore = 0;

  for (const cat of CATEGORY_PRIORITY) {
    if (scores[cat] > maxScore) {
      maxScore = scores[cat];
      best = cat;
    }
  }

  return { category: best, maxScore };
}

function generateExtractiveSummary(rawText: string): string {
  const sentences = rawText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length === 0) return rawText.trim();
  if (sentences.length === 1) return sentences[0].slice(0, 180);

  let bestSentence = sentences[0];
  let bestScore = -1;

  for (const sentence of sentences) {
    const { scores } = scoreText(sentence);
    const total = Object.values(scores).reduce((a, b) => a + b, 0);
    if (total > bestScore) {
      bestScore = total;
      bestSentence = sentence;
    }
  }

  return bestSentence.slice(0, 200);
}

function generateTitle(
  category: CheckpointCategory,
  rawText: string,
  complexityBadge?: string
): string {
  if (category === 'COMPLEXITY' && complexityBadge) {
    return `Complexity Analysis (${complexityBadge})`;
  }
  const lower = rawText.toLowerCase();
  for (const phrase of CATEGORY_TRIGGERS[category]) {
    if (lower.includes(phrase)) {
      const cleaned = phrase.replace(/^['"]|['"]$/g, '');
      const titled = cleaned.replace(/\b\w/g, (c) => c.toUpperCase());
      return `${DEFAULT_TITLES[category].split('&')[0].trim()} — ${titled}`;
    }
  }
  const words = rawText
    .replace(/[^\w\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6);
  if (words.length >= 3) {
    const snippet = words.join(' ');
    return snippet.charAt(0).toUpperCase() + snippet.slice(1);
  }
  return DEFAULT_TITLES[category];
}

export class CheckpointDetector {
  private windowSegments: TranscriptSegment[] = [];
  private lastCheckpointSec: number | null = null;
  private firstSegmentSec: number | null = null;
  private checkpointCounter = 0;

  reset(): void {
    this.windowSegments = [];
    this.lastCheckpointSec = null;
    this.firstSegmentSec = null;
    this.checkpointCounter = 0;
  }

  /**
   * Evaluates an incoming finalized transcript segment against Tier 1 rules.
   * Returns a new Checkpoint if a boundary is triggered, or null otherwise.
   */
  processSegment(segment: TranscriptSegment): Checkpoint | null {
    if (!segment.isFinal || !segment.text.trim()) {
      return null;
    }

    if (this.firstSegmentSec === null) {
      this.firstSegmentSec = segment.startSec;
    }
    this.windowSegments.push(segment);

    // Keep sliding window of ~25s
    const latestSec = segment.endSec;
    const rawText = this.windowSegments.map((s) => s.text.trim()).join(' ');
    const windowStartSec = this.windowSegments[0]?.startSec ?? segment.startSec;

    const anchorSec = this.lastCheckpointSec ?? this.firstSegmentSec;
    const sinceLast = latestSec - anchorSec;

    // 1. Cooldown Guard: never emit within 25s of previous checkpoint
    if (this.lastCheckpointSec !== null && sinceLast < COOLDOWN_SEC) {
      return null;
    }

    const { scores } = scoreText(rawText);
    const { category, maxScore } = pickBestCategory(scores);
    const complexityBadge = extractComplexityBadge(rawText);

    const hasTrigger = maxScore > 0 || Boolean(complexityBadge);
    const hitFallback = sinceLast >= FALLBACK_SEC;

    if (!hasTrigger && !hitFallback) {
      this.windowSegments = this.windowSegments.filter(
        (s) => latestSec - s.startSec <= WINDOW_SEC
      );
      return null;
    }

    // If fallback triggered on sentence boundary, ensure text ends cleanly or emit now
    this.checkpointCounter += 1;
    const timestampSec = Math.floor(windowStartSec);
    this.lastCheckpointSec = latestSec;
    this.windowSegments = [];

    return {
      id: `cp-${this.checkpointCounter}-${timestampSec}`,
      timestampSec,
      formattedTime: formatTimestamp(timestampSec),
      category,
      title: generateTitle(category, rawText, complexityBadge),
      summary: generateExtractiveSummary(rawText),
      rawText,
      ...(complexityBadge ? { complexityBadge } : {}),
    };
  }

  /**
   * Flushes any remaining buffered segments into a checkpoint when recording stops.
   */
  flush(): Checkpoint | null {
    if (this.windowSegments.length === 0) {
      return null;
    }

    const rawText = this.windowSegments.map((s) => s.text.trim()).join(' ').trim();
    if (!rawText) {
      this.windowSegments = [];
      return null;
    }

    const windowStartSec = this.windowSegments[0].startSec;
    const { scores } = scoreText(rawText);
    const { category } = pickBestCategory(scores);
    const complexityBadge = extractComplexityBadge(rawText);

    this.checkpointCounter += 1;
    const timestampSec = Math.floor(windowStartSec);
    this.lastCheckpointSec = this.windowSegments[this.windowSegments.length - 1].endSec;
    this.windowSegments = [];

    return {
      id: `cp-${this.checkpointCounter}-${timestampSec}`,
      timestampSec,
      formattedTime: formatTimestamp(timestampSec),
      category,
      title: generateTitle(category, rawText, complexityBadge),
      summary: generateExtractiveSummary(rawText),
      rawText,
      ...(complexityBadge ? { complexityBadge } : {}),
    };
  }
}
