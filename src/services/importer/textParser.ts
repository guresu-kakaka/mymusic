import { RawImportTrack } from './urlParser';

export type TextLineOrder = 'title-artist' | 'artist-title';

/**
 * Parses batch text, M3U, CSV, or JSON playlist exports into RawImportTrack[].
 * Serves as the resilient local fallback whenever external share URLs are restricted.
 */
export function parseBatchPlaylistText(
  rawText: string,
  order: TextLineOrder = 'title-artist'
): RawImportTrack[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  // 1. JSON array support
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : typeof parsed === 'object' &&
            parsed !== null &&
            Array.isArray((parsed as { tracks?: unknown[] }).tracks)
          ? (parsed as { tracks: unknown[] }).tracks
          : [];
      const fromJson: RawImportTrack[] = [];
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const title = String(rec.title ?? rec.name ?? rec.songname ?? '').trim();
        const artist = String(rec.artist ?? rec.singer ?? '').trim() || 'Unknown Artist';
        if (!title) continue;
        fromJson.push({
          title,
          artist,
          album: rec.album ? String(rec.album) : undefined,
          durationMs:
            typeof rec.durationMs === 'number'
              ? rec.durationMs
              : typeof rec.duration === 'number'
                ? rec.duration > 10000
                  ? rec.duration
                  : rec.duration * 1000
                : undefined,
        });
      }
      if (fromJson.length > 0) return fromJson;
    } catch {
      // Fall through to line-by-line parser
    }
  }

  const lines = trimmed.split(/\r?\n/);
  const tracks: RawImportTrack[] = [];

  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (!line) continue;

    // 2. M3U #EXTINF support: #EXTINF:215,Artist - Title
    if (line.startsWith('#EXTINF:')) {
      const extMatch = line.match(/^#EXTINF:(-?\d+)\s*,\s*(.+)$/);
      if (extMatch) {
        const sec = parseInt(extMatch[1], 10);
        const label = extMatch[2].trim();
        const split = splitTitleArtist(label, 'artist-title');
        if (split) {
          tracks.push({
            ...split,
            durationMs: sec > 0 ? sec * 1000 : undefined,
          });
        }
      }
      continue;
    }

    // Skip other M3U comment / URL / local audio file path lines
    if (
      line.startsWith('#') ||
      /^https?:\/\//i.test(line) ||
      /^[a-zA-Z]:[\\/]/.test(line) ||
      /^(?:\/|\.\.?\/)/.test(line) ||
      /\.(mp3|flac|m4a|ogg|wav|aac)$/i.test(line)
    ) {
      continue;
    }

    // Skip CSV header row
    if (/^(title|song|歌名)\s*,\s*(artist|singer|歌手)/i.test(line)) {
      continue;
    }

    // Strip leading numbering like "01. ", "1、", "1) "
    line = line.replace(/^\d+\s*[.、)\]]\s*/, '').trim();
    if (!line) continue;

    // 3. CSV line ("Title,Artist" or "Title,Artist,Album")
    if (line.includes(',') && !line.includes(' - ')) {
      const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      if (cols.length >= 2 && cols[0]) {
        const title = order === 'title-artist' ? cols[0] : cols[1];
        const artist = order === 'title-artist' ? cols[1] : cols[0];
        tracks.push({
          title,
          artist: artist || 'Unknown Artist',
          album: cols[2] || undefined,
        });
        continue;
      }
    }

    // 4. Standard delimiter line ("歌名 - 歌手", "歌名 — 歌手", "歌名 / 歌手")
    const split = splitTitleArtist(line, order);
    if (split) {
      tracks.push(split);
    }
  }

  return tracks;
}

function splitTitleArtist(
  line: string,
  order: TextLineOrder
): RawImportTrack | null {
  const dashMatch = line.match(/^(.+?)\s+[-—–]\s+(.+)$/);
  if (dashMatch) {
    const left = dashMatch[1].trim();
    const right = dashMatch[2].trim();
    return order === 'title-artist'
      ? { title: left, artist: right || 'Unknown Artist' }
      : { title: right, artist: left || 'Unknown Artist' };
  }

  const tightDash = line.match(/^(.+?)-(.+)$/);
  if (tightDash) {
    const left = tightDash[1].trim();
    const right = tightDash[2].trim();
    return order === 'title-artist'
      ? { title: left, artist: right || 'Unknown Artist' }
      : { title: right, artist: left || 'Unknown Artist' };
  }

  return {
    title: line,
    artist: 'Unknown Artist',
  };
}
