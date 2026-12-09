import { MediaSourceResult, MusicPlugin, SearchTracksResult, TrackMeta } from '@/types';
import { withTimeout } from '../runtime';

interface ArchiveDoc {
  identifier: string;
  title?: string;
  creator?: string | string[];
  description?: string;
}

interface ArchiveMetadataFile {
  name: string;
  format?: string;
  length?: string;
  title?: string;
  artist?: string;
  album?: string;
}

function parseLengthToMs(length?: string): number | undefined {
  if (!length) return undefined;
  if (length.includes(':')) {
    const parts = length.split(':').map(Number);
    if (parts.some(Number.isNaN)) return undefined;
    if (parts.length === 2) {
      return (parts[0] * 60 + parts[1]) * 1000;
    }
    if (parts.length === 3) {
      return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
    }
  }
  const sec = Number(length);
  return Number.isFinite(sec) ? Math.round(sec * 1000) : undefined;
}

/**
 * Built-in compliant open-access audio plugin powered by Internet Archive Audio.
 * Works out of the box with zero API key required.
 */
export const internetArchivePlugin: MusicPlugin = {
  id: 'builtin_internet_archive',
  name: 'Internet Archive',
  version: '1.0.0',
  author: 'PRTS Builtin',
  description: '开源公共领域与免费音频档案库（免 Key 开箱可用）',
  isBuiltin: true,
  supportedFeatures: ['search', 'getMediaSource'],

  async searchTracks(query: string, page = 1, limit = 15): Promise<SearchTracksResult> {
    const clean = query.trim();
    if (!clean) return { items: [], hasMore: false };

    const q = encodeURIComponent(
      `(${clean}) AND mediatype:(audio) AND format:(VBR MP3 OR MP3 OR Ogg Vorbis)`
    );
    const url =
      `https://archive.org/advancedsearch.php?q=${q}` +
      `&fl[]=identifier&fl[]=title&fl[]=creator` +
      `&rows=${limit}&page=${page}&output=json`;

    const res = await withTimeout(
      fetch(url, { headers: { 'User-Agent': 'PRTS-Audio-Terminal/1.0' } }),
      8000,
      'InternetArchive.search'
    );
    if (!res.ok) {
      throw new Error(`Internet Archive HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      response?: { numFound?: number; docs?: ArchiveDoc[] };
    };
    const docs = data.response?.docs ?? [];
    const numFound = data.response?.numFound ?? 0;

    const items: TrackMeta[] = docs.map((doc) => {
      const creator = Array.isArray(doc.creator)
        ? doc.creator.join(', ')
        : doc.creator || 'Internet Archive';
      return {
        id: doc.identifier,
        pluginId: 'builtin_internet_archive',
        title: doc.title || doc.identifier,
        artist: creator,
        album: 'Internet Archive Audio',
        coverUrl: `https://archive.org/services/img/${encodeURIComponent(doc.identifier)}`,
        extra: { identifier: doc.identifier },
      };
    });

    return {
      items,
      hasMore: page * limit < numFound,
    };
  },

  async getMediaSource(track: TrackMeta): Promise<MediaSourceResult | null> {
    const identifier = String(track.extra?.identifier ?? track.id);
    const metaUrl = `https://archive.org/metadata/${encodeURIComponent(identifier)}`;

    const res = await withTimeout(
      fetch(metaUrl, { headers: { 'User-Agent': 'PRTS-Audio-Terminal/1.0' } }),
      8000,
      'InternetArchive.metadata'
    );
    if (!res.ok) return null;

    const data = (await res.json()) as { files?: ArchiveMetadataFile[] };
    const files = data.files ?? [];

    const audioFile =
      files.find((f) => /\.mp3$/i.test(f.name) && !f.name.includes('_64kb')) ??
      files.find((f) => /\.mp3$/i.test(f.name)) ??
      files.find((f) => /\.(m4a|ogg|flac)$/i.test(f.name));

    if (!audioFile) return null;

    const durationMs = parseLengthToMs(audioFile.length);
    if (durationMs && !track.durationMs) {
      track.durationMs = durationMs;
    }

    return {
      url: `https://archive.org/download/${encodeURIComponent(identifier)}/${encodeURIComponent(audioFile.name)}`,
      quality: audioFile.name.endsWith('.flac') ? 'lossless' : 'standard',
      mimeType: audioFile.name.endsWith('.ogg') ? 'audio/ogg' : 'audio/mpeg',
    };
  },
};
