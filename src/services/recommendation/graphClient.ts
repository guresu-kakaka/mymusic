import { withTimeout } from '@/plugins/runtime';

export interface GraphCandidate {
  title: string;
  artist: string;
  reason: string;
  score: number;
  seedInfo: string;
}

const APP_UA = 'PRTS-Audio-Terminal/1.0 (local-music-app)';

/**
 * Fetches similar tracks / artist recordings from open MusicBrainz public API (no API key needed).
 */
export async function fetchMusicBrainzArtistRecordings(
  artistName: string,
  reason: string,
  seedInfo: string,
  limit = 6
): Promise<GraphCandidate[]> {
  try {
    const url =
      `https://musicbrainz.org/ws/2/recording/?query=artist:${encodeURIComponent(artistName)}` +
      `&limit=${limit}&fmt=json`;

    const res = await withTimeout(
      fetch(url, {
        headers: {
          'User-Agent': APP_UA,
          Accept: 'application/json',
        },
      }),
      6500,
      'MusicBrainz.recordings'
    );
    if (!res.ok) return [];

    const data = (await res.json()) as {
      recordings?: Array<{
        title?: string;
        score?: number;
        'artist-credit'?: Array<{ name?: string }>;
      }>;
    };

    return (data.recordings ?? [])
      .filter((r) => Boolean(r.title))
      .map((r) => ({
        title: r.title!.trim(),
        artist: r['artist-credit']?.[0]?.name?.trim() || artistName,
        reason,
        score: (r.score ?? 70) / 100,
        seedInfo,
      }));
  } catch {
    return [];
  }
}

/**
 * Fetches similar tracks from Last.fm public API when the user provides a free Last.fm API key.
 */
export async function fetchLastFmSimilarTracks(
  title: string,
  artist: string,
  apiKey: string,
  seedInfo: string,
  limit = 6
): Promise<GraphCandidate[]> {
  if (!apiKey.trim()) return [];
  try {
    const url =
      `https://ws.audioscrobbler.com/2.0/?method=track.getsimilar` +
      `&artist=${encodeURIComponent(artist)}&track=${encodeURIComponent(title)}` +
      `&api_key=${encodeURIComponent(apiKey.trim())}&limit=${limit}&format=json`;

    const res = await withTimeout(
      fetch(url, { headers: { 'User-Agent': APP_UA } }),
      6500,
      'LastFm.track.getSimilar'
    );
    if (!res.ok) return [];

    const data = (await res.json()) as {
      similartracks?: {
        track?: Array<{
          name?: string;
          match?: number;
          artist?: { name?: string };
        }>;
      };
    };

    return (data.similartracks?.track ?? [])
      .filter((t) => Boolean(t.name && t.artist?.name))
      .map((t) => ({
        title: t.name!.trim(),
        artist: t.artist!.name!.trim(),
        reason: `与你常听的《${title}》曲风高度相似`,
        score: typeof t.match === 'number' ? t.match : 0.75,
        seedInfo,
      }));
  } catch {
    return [];
  }
}

export async function fetchLastFmSimilarArtists(
  artist: string,
  apiKey: string,
  limit = 4
): Promise<string[]> {
  if (!apiKey.trim()) return [];
  try {
    const url =
      `https://ws.audioscrobbler.com/2.0/?method=artist.getsimilar` +
      `&artist=${encodeURIComponent(artist)}` +
      `&api_key=${encodeURIComponent(apiKey.trim())}&limit=${limit}&format=json`;

    const res = await withTimeout(
      fetch(url, { headers: { 'User-Agent': APP_UA } }),
      6500,
      'LastFm.artist.getSimilar'
    );
    if (!res.ok) return [];

    const data = (await res.json()) as {
      similarartists?: { artist?: Array<{ name?: string }> };
    };
    return (data.similarartists?.artist ?? [])
      .map((a) => a.name?.trim())
      .filter((n): n is string => Boolean(n));
  } catch {
    return [];
  }
}
