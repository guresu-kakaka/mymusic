import { LyricLine } from '@/types';

const TIME_TAG_REGEX = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const OFFSET_TAG_REGEX = /^\[offset:\s*([+-]?\d+)\s*\]$/i;

/**
 * Parses standard LRC text into a chronologically sorted array of LyricLine entries.
 * Supports multi-timestamp lines, millisecond/centisecond precision, and [offset:] tags.
 */
export function parseLrc(rawLrc: string | null | undefined): LyricLine[] {
  if (!rawLrc || !rawLrc.trim()) {
    return [];
  }

  let offsetMs = 0;
  const parsed: LyricLine[] = [];
  const lines = rawLrc.split(/\r?\n/);

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const offsetMatch = trimmed.match(OFFSET_TAG_REGEX);
    if (offsetMatch) {
      offsetMs = parseInt(offsetMatch[1], 10) || 0;
      continue;
    }

    const timestamps: number[] = [];
    TIME_TAG_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = TIME_TAG_REGEX.exec(trimmed)) !== null) {
      const mins = parseInt(match[1], 10);
      const secs = parseInt(match[2], 10);
      const fracStr = match[3] ?? '0';
      let ms = 0;
      if (fracStr.length === 1) {
        ms = parseInt(fracStr, 10) * 100;
      } else if (fracStr.length === 2) {
        ms = parseInt(fracStr, 10) * 10;
      } else {
        ms = parseInt(fracStr.slice(0, 3), 10);
      }
      const totalMs = Math.max(0, mins * 60 * 1000 + secs * 1000 + ms + offsetMs);
      timestamps.push(totalMs);
    }

    if (timestamps.length === 0) continue;

    const text = trimmed.replace(TIME_TAG_REGEX, '').trim();
    if (!text) continue;

    for (const timeMs of timestamps) {
      parsed.push({ timeMs, text });
    }
  }

  parsed.sort((a, b) => a.timeMs - b.timeMs);
  return parsed;
}

/**
 * Binary search to find the currently active lyric line index for a given playback position.
 */
export function findActiveLyricIndex(
  lines: LyricLine[],
  positionMs: number
): number {
  if (lines.length === 0) return -1;
  if (positionMs < lines[0].timeMs) return -1;

  let low = 0;
  let high = lines.length - 1;
  let result = 0;

  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lines[mid].timeMs <= positionMs) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return result;
}
