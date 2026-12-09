import { MediaSourceResult, MusicPlugin, SearchTracksResult, TrackMeta } from '@/types';
import { withTimeout } from '../runtime';

interface JamendoTrack {
  id: string;
  name: string;
  artist_name: string;
  album_name?: string;
  duration?: number;
  album_image?: string;
  image?: string;
  audio?: string;
  audiodownload?: string;
}

// Public Jamendo developer demo client_id for open CC-licensed catalog preview
const JAMENDO_CLIENT_ID = '56d30c95';

/**
 * Built-in compliant Creative Commons free music plugin powered by Jamendo API v3.
 */
export const jamendoPlugin: MusicPlugin = {
  id: 'builtin_jamendo',
  name: 'Jamendo CC',
  version: '1.0.0',
  author: 'PRTS Builtin',
  description: 'Creative Commons 免版税独立音乐平台（开箱可用）',
  isBuiltin: true,
  supportedFeatures: ['search', 'getMediaSource'],

  async searchTracks(query: string, page = 1, limit = 15): Promise<SearchTracksResult> {
    const clean = query.trim();
    if (!clean) return { items: [], hasMore: false };

    const offset = (page - 1) * limit;
    const url =
      `https://api.jamendo.com/v3.0/tracks/?client_id=${JAMENDO_CLIENT_ID}` +
      `&format=json&limit=${limit}&offset=${offset}` +
      `&namesearch=${encodeURIComponent(clean)}&audioformat=mp32`;

    const res = await withTimeout(
      fetch(url, { headers: { 'User-Agent': 'PRTS-Audio-Terminal/1.0' } }),
      8000,
      'Jamendo.search'
    );
    if (!res.ok) {
      throw new Error(`Jamendo HTTP ${res.status}`);
    }

    const payload = (await res.json()) as {
      headers?: { status?: string };
      results?: JamendoTrack[];
    };

    const results = payload.results ?? [];
    const items: TrackMeta[] = results.map((t) => ({
      id: String(t.id),
      pluginId: 'builtin_jamendo',
      title: t.name,
      artist: t.artist_name,
      album: t.album_name,
      durationMs: t.duration ? t.duration * 1000 : undefined,
      coverUrl: t.album_image || t.image,
      extra: {
        audioUrl: t.audio || t.audiodownload,
      },
    }));

    return {
      items,
      hasMore: results.length >= limit,
    };
  },

  async getMediaSource(track: TrackMeta): Promise<MediaSourceResult | null> {
    const cachedUrl = track.extra?.audioUrl;
    if (typeof cachedUrl === 'string' && cachedUrl.startsWith('http')) {
      return {
        url: cachedUrl,
        quality: 'high',
        mimeType: 'audio/mpeg',
      };
    }

    const url =
      `https://api.jamendo.com/v3.0/tracks/?client_id=${JAMENDO_CLIENT_ID}` +
      `&format=json&id=${encodeURIComponent(track.id)}&audioformat=mp32`;

    const res = await withTimeout(
      fetch(url, { headers: { 'User-Agent': 'PRTS-Audio-Terminal/1.0' } }),
      8000,
      'Jamendo.getMediaSource'
    );
    if (!res.ok) return null;

    const payload = (await res.json()) as { results?: JamendoTrack[] };
    const first = payload.results?.[0];
    const audioUrl = first?.audio || first?.audiodownload;
    if (!audioUrl) return null;

    return {
      url: audioUrl,
      quality: 'high',
      mimeType: 'audio/mpeg',
    };
  },
};
