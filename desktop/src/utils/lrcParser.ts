import { LyricLine } from '../types';

const TIME_TAG_REGEX = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const OFFSET_TAG_REGEX = /^\[offset:\s*([+-]?\d+)\s*\]$/i;

export function parseLrc(rawLrc: string | null | undefined): LyricLine[] {
  if (!rawLrc || !rawLrc.trim()) return [];
  let offsetMs = 0;
  const parsed: LyricLine[] = [];
  for (const rawLine of rawLrc.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const off = trimmed.match(OFFSET_TAG_REGEX);
    if (off) {
      offsetMs = parseInt(off[1], 10) || 0;
      continue;
    }
    const timestamps: number[] = [];
    TIME_TAG_REGEX.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = TIME_TAG_REGEX.exec(trimmed)) !== null) {
      const mins = parseInt(m[1], 10);
      const secs = parseInt(m[2], 10);
      const frac = m[3] ?? '0';
      const ms =
        frac.length === 1
          ? parseInt(frac, 10) * 100
          : frac.length === 2
            ? parseInt(frac, 10) * 10
            : parseInt(frac.slice(0, 3), 10);
      timestamps.push(Math.max(0, mins * 60000 + secs * 1000 + ms + offsetMs));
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

export function findActiveLyricIndex(lines: LyricLine[], positionMs: number): number {
  if (lines.length === 0 || positionMs < lines[0].timeMs) return -1;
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

export function formatDurationMs(ms?: number): string {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return '--:--';
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
