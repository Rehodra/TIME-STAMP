import type { SessionState } from '../types';

function extractYouTubeVideoId(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes('youtu.be')) {
      return parsed.pathname.replace(/^\//, '') || null;
    }
    return parsed.searchParams.get('v');
  } catch {
    const match = url.match(/[?&]v=([^&]+)/);
    return match?.[1] ?? null;
  }
}

export function exportSessionToMarkdown(
  session: SessionState,
  dateLabel?: string
): string {
  const dateStr =
    dateLabel ??
    new Date().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });

  const lines: string[] = [
    `# ${session.title || 'Lecture Notes'}`,
    `> Generated offline with LecturePulse • ${dateStr}`,
    '',
    '## Timeline Checkpoints',
    '',
  ];

  const isYouTube =
    session.source === 'YOUTUBE' &&
    (session.url.includes('youtube.com') || session.url.includes('youtu.be'));
  const videoId = isYouTube ? extractYouTubeVideoId(session.url) : null;

  for (const cp of session.checkpoints) {
    const complexityPart = cp.complexityBadge ? ` \`${cp.complexityBadge}\`` : '';
    const linkPart = videoId
      ? ` ([Jump](https://youtube.com/watch?v=${videoId}&t=${Math.floor(cp.timestampSec)}s))`
      : '';

    lines.push(
      `- **[${cp.formattedTime}] \`${cp.category}\`${complexityPart} — ${cp.title}**${linkPart}`
    );
    lines.push(`  ${cp.summary}`);
    lines.push('');
  }

  return lines.join('\n');
}
