import type { Checkpoint, TranscriptSegment } from '../types';

export const MOCK_CHECKPOINTS: Checkpoint[] = [
  {
    id: 'cp-1',
    timestampSec: 15,
    formattedTime: '00:15',
    category: 'CONCEPT',
    title: 'Binary Search Intuition & Sorted Array',
    summary: 'Toh basically binary search tabhi lagta hai jab search space monotonic ya sorted ho.',
    rawText:
      'Ab dekhte hain binary search ka core intuition kya hai. Toh basically binary search tabhi lagta hai jab array sorted ho aur hum har step pe search space ko half kar sakein.',
  },
  {
    id: 'cp-2',
    timestampSec: 45,
    formattedTime: '00:45',
    category: 'CODE',
    title: 'Two-Pointer Setup & Mid Overflow Guard',
    summary: 'Let’s code the while loop with low <= high and mid = low + (high - low) / 2.',
    rawText:
      'Let’s code the implementation: hum low pointer 0 pe aur high pointer n minus 1 pe rakhte hain. While loop chalega jab tak low <= high hai, aur mid nikalenge low + (high - low) / 2.',
  },
  {
    id: 'cp-3',
    timestampSec: 90,
    formattedTime: '01:30',
    category: 'EDGE_CASE',
    title: 'Integer Overflow & Empty Array Check',
    summary: 'Dhyan rakhna: (low + high) / 2 can overflow 32-bit int; handle empty array early.',
    rawText:
      'Yahan ek common mistake aur edge case hai — dhyan rakhna agar array empty hai toh return -1 karna hai, aur (low + high) / 2 se integer overflow ho sakta hai.',
  },
  {
    id: 'cp-4',
    timestampSec: 135,
    formattedTime: '02:15',
    category: 'COMPLEXITY',
    title: 'Time & Space Complexity Analysis',
    summary: 'Har iteration mein search space half hota hai, so time complexity is O(log n) and space O(1).',
    rawText:
      'Iski time complexity hogi O(log n) kyunki har step pe hum N ko N/2 kar rahe hain. Iterative approach mein koi extra stack nahi lagta toh space complexity O(1) hai.',
    complexityBadge: 'O(log n)',
  },
  {
    id: 'cp-5',
    timestampSec: 185,
    formattedTime: '03:05',
    category: 'SYSTEM_DESIGN',
    title: 'Binary Search in Distributed Log Indexing',
    summary: 'Used in SSTables and time-series DBs to locate blocks without scanning bottlenecks.',
    rawText:
      'System design interviews mein ye pattern SSTable sparse index aur distributed log sharding mein use hota hai taaki disk seek bottleneck na bane.',
  },
];

export const MOCK_ROLLING_BUFFER: TranscriptSegment[] = [
  {
    id: 'seg-1',
    startSec: 145,
    endSec: 162,
    text: 'Iski time complexity hogi O(log n) kyunki har step pe hum N ko N/2 kar rahe hain.',
    isFinal: true,
  },
  {
    id: 'seg-2',
    startSec: 163,
    endSec: 185,
    text: 'Iterative approach mein koi extra stack nahi lagta toh space complexity O(1) hai. System design mein ye SSTables mein bhi use hota hai.',
    isFinal: true,
  },
];
