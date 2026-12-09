import { Playlist, PlaylistOriginPlatform } from '@/types';
import { PlaylistRepo, TrackRepo } from '@/db/repositories';
import { matchPlaylistTracks, TrackMatchOutcome } from './trackMatcher';
import { RawImportTrack } from './urlParser';

export interface SaveImportedPlaylistResult {
  playlist: Playlist;
  totalCount: number;
  matchedCount: number;
  unmatchedCount: number;
  outcomes: TrackMatchOutcome[];
}

export async function importAndMatchPlaylist(params: {
  name: string;
  description?: string;
  coverUrl?: string;
  originPlatform: PlaylistOriginPlatform;
  originId?: string;
  originUrl?: string;
  rawTracks: RawImportTrack[];
  onProgress?: (completed: number, total: number, current?: RawImportTrack) => void;
}): Promise<SaveImportedPlaylistResult> {
  const outcomes = await matchPlaylistTracks(params.rawTracks, (c, t, cur) => {
    params.onProgress?.(c, t, cur);
  });

  const playlist = await PlaylistRepo.create({
    name: params.name.trim() || '未命名导入歌单',
    description: params.description ?? null,
    coverUrl:
      params.coverUrl ??
      outcomes.find((o) => o.matchedTrack?.coverUrl)?.matchedTrack?.coverUrl ??
      null,
    originPlatform: params.originPlatform,
    originId: params.originId ?? null,
    originUrl: params.originUrl ?? null,
  });

  let matchedCount = 0;

  for (let i = 0; i < outcomes.length; i++) {
    const outcome = outcomes[i];
    let trackId: string | null = null;
    if (outcome.matchedTrack) {
      const persisted = await TrackRepo.upsertFromMeta(outcome.matchedTrack);
      trackId = persisted.id;
      matchedCount += 1;
    }

    await PlaylistRepo.addTrackItem({
      playlistId: playlist.id,
      trackId,
      position: i,
      matchStatus: outcome.status,
      rawTitle: outcome.raw.title,
      rawArtist: outcome.raw.artist,
      rawDurationMs: outcome.raw.durationMs ?? 0,
    });
  }

  return {
    playlist: { ...playlist, trackCount: outcomes.length },
    totalCount: outcomes.length,
    matchedCount,
    unmatchedCount: outcomes.length - matchedCount,
    outcomes,
  };
}
