import { normalizeText } from '@/services/importer/trackMatcher';

export interface TasteInputPlaylistEntry {
  playlistName: string;
  title: string;
  artist: string;
}

export interface TasteInputFavorite {
  title: string;
  artist: string;
}

export interface TasteInputHistory {
  title: string;
  artist: string;
  completed: boolean;
  skipped: boolean;
}

export interface ArtistAffinity {
  artist: string;
  score: number;
  sourcePlaylist?: string;
}

export interface SeedTrack {
  title: string;
  artist: string;
  score: number;
  sourceLabel: string;
}

export interface LocalTasteProfile {
  topArtists: ArtistAffinity[];
  seedTracks: SeedTrack[];
  knownTrackKeys: Set<string>;
}

export function buildTrackDedupKey(title: string, artist: string): string {
  return `${normalizeText(title)}::${normalizeText(artist)}`;
}

/**
 * Pure local taste profiler computing artist & track affinity weights:
 * Favorite (+5) > Completed Play (+3) > Playlist Membership (+2) > Skipped (-2).
 */
export function buildLocalTasteProfile(input: {
  playlistEntries: TasteInputPlaylistEntry[];
  favorites: TasteInputFavorite[];
  history: TasteInputHistory[];
  maxArtists?: number;
  maxSeeds?: number;
}): LocalTasteProfile {
  const artistScores = new Map<string, { display: string; score: number; playlist?: string }>();
  const trackScores = new Map<string, SeedTrack>();
  const knownTrackKeys = new Set<string>();

  const bumpArtist = (rawArtist: string, delta: number, playlistName?: string) => {
    const clean = rawArtist.trim();
    const norm = normalizeText(clean);
    if (!norm || norm === 'unknown artist') return;
    const prev = artistScores.get(norm);
    artistScores.set(norm, {
      display: prev?.display ?? clean,
      score: (prev?.score ?? 0) + delta,
      playlist: prev?.playlist ?? playlistName,
    });
  };

  const bumpTrack = (
    title: string,
    artist: string,
    delta: number,
    sourceLabel: string
  ) => {
    const key = buildTrackDedupKey(title, artist);
    if (!key || key.startsWith('::')) return;
    knownTrackKeys.add(key);
    const prev = trackScores.get(key);
    trackScores.set(key, {
      title: prev?.title ?? title.trim(),
      artist: prev?.artist ?? artist.trim(),
      score: (prev?.score ?? 0) + delta,
      sourceLabel: prev?.sourceLabel ?? sourceLabel,
    });
  };

  for (const fav of input.favorites) {
    bumpArtist(fav.artist, 5);
    bumpTrack(fav.title, fav.artist, 5, '我喜欢的音乐');
  }

  for (const entry of input.playlistEntries) {
    bumpArtist(entry.artist, 2, entry.playlistName);
    bumpTrack(entry.title, entry.artist, 2, `歌单「${entry.playlistName}」`);
  }

  for (const h of input.history) {
    if (h.completed) {
      bumpArtist(h.artist, 3);
      bumpTrack(h.title, h.artist, 3, '最近常听');
    } else if (h.skipped) {
      bumpArtist(h.artist, -2);
      bumpTrack(h.title, h.artist, -2, '播放记录');
    } else {
      bumpArtist(h.artist, 1);
      bumpTrack(h.title, h.artist, 1, '最近播放');
    }
  }

  const topArtists: ArtistAffinity[] = Array.from(artistScores.values())
    .filter((a) => a.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, input.maxArtists ?? 8)
    .map((a) => ({
      artist: a.display,
      score: a.score,
      sourcePlaylist: a.playlist,
    }));

  const seedTracks: SeedTrack[] = Array.from(trackScores.values())
    .filter((t) => t.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, input.maxSeeds ?? 10);

  return {
    topArtists,
    seedTracks,
    knownTrackKeys,
  };
}
