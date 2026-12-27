import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { TrackItem } from './types';

const AUDIO_EXTS = new Set([
  '.mp3',
  '.flac',
  '.wav',
  '.m4a',
  '.ogg',
  '.aac',
  '.opus',
  '.webm',
]);

function parseFileNameMeta(filePath: string): { title: string; artist: string; album: string } {
  const base = path.basename(filePath, path.extname(filePath)).trim();
  const folder = path.basename(path.dirname(filePath)) || '本地音乐';

  // Common pattern: "Artist - Title" or "01. Artist - Title"
  const cleaned = base.replace(/^\d{1,3}[\s._-]+(?=\S)/, '').trim();
  const dashIdx = cleaned.indexOf(' - ');
  if (dashIdx > 0 && dashIdx < cleaned.length - 3) {
    return {
      artist: cleaned.slice(0, dashIdx).trim(),
      title: cleaned.slice(dashIdx + 3).trim(),
      album: folder,
    };
  }
  return {
    title: cleaned || base,
    artist: '本地歌手',
    album: folder,
  };
}

function walkAudioFiles(dir: string, out: string[], depth = 0): void {
  if (depth > 5 || !fs.existsSync(dir)) return;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkAudioFiles(full, out, depth + 1);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (AUDIO_EXTS.has(ext)) {
        out.push(full);
      }
    }
  }
}

export function scanLocalFolders(folders: string[]): TrackItem[] {
  const seen = new Set<string>();
  const tracks: TrackItem[] = [];

  for (const folder of folders) {
    const files: string[] = [];
    walkAudioFiles(folder, files, 0);
    for (const filePath of files) {
      if (seen.has(filePath)) continue;
      seen.add(filePath);
      try {
        const stat = fs.statSync(filePath);
        const meta = parseFileNameMeta(filePath);
        const hash = crypto.createHash('md5').update(filePath).digest('hex').slice(0, 14);
        const ext = path.extname(filePath).slice(1).toUpperCase();
        tracks.push({
          id: `local_disk::${hash}`,
          pluginId: 'local_disk',
          externalId: hash,
          title: meta.title,
          artist: meta.artist,
          album: meta.album,
          durationMs: 0,
          localPath: filePath,
          cacheSize: stat.size,
          qualityTag: ext === 'FLAC' || ext === 'WAV' ? 'SQ' : ext,
        });
      } catch {
        // skip unreadable file
      }
    }
  }

  return tracks;
}

export function readSiblingLrc(audioFilePath: string): string | null {
  try {
    const parsed = path.parse(audioFilePath);
    const lrcPath = path.join(parsed.dir, `${parsed.name}.lrc`);
    if (fs.existsSync(lrcPath)) {
      return fs.readFileSync(lrcPath, 'utf-8');
    }
  } catch {
    // ignore
  }
  return null;
}
