import { Playlist, PlaylistOriginPlatform } from '@/types';
import { PlaylistRepo, TrackRepo } from '@/db/repositories';
import { getDatabase } from '@/db/schema';
import {
  matchPlaylistTracks,
  matchSingleTrack,
  normalizeText,
  TrackMatchOutcome,
} from './trackMatcher';
import {
  fetchExternalPlaylist,
  parsePlaylistReference,
  RawImportTrack,
} from './urlParser';

export interface SaveImportedPlaylistResult {
  playlist: Playlist;
  totalCount: number;
  matchedCount: number;
  unmatchedCount: number;
  outcomes: TrackMatchOutcome[];
}

export interface SyncPlaylistResult {
  addedCount: number;
  matchedAddedCount: number;
  rematchedCount: number;
  remoteTotal: number;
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

  const persistAll = async () => {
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
  };

  const db = await getDatabase();
  if (typeof (db as { withTransactionAsync?: (fn: () => Promise<void>) => Promise<void> }).withTransactionAsync === 'function') {
    await (db as { withTransactionAsync: (fn: () => Promise<void>) => Promise<void> }).withTransactionAsync(persistAll);
  } else {
    await persistAll();
  }

  return {
    playlist: { ...playlist, trackCount: outcomes.length },
    totalCount: outcomes.length,
    matchedCount,
    unmatchedCount: outcomes.length - matchedCount,
    outcomes,
  };
}

/**
 * Incrementally syncs an externally imported playlist (NetEase / Apple / QQ / Kugou):
 * - Fetches latest remote track list from originUrl
 * - Preserves all existing items and user manual source bindings
 * - Appends & matches newly added tracks
 * - Also re-tries matching previously unmatched items
 */
export async function syncExternalPlaylist(
  playlistId: string,
  onProgress?: (statusText: string) => void
): Promise<SyncPlaylistResult> {
  const playlist = await PlaylistRepo.getById(playlistId);
  if (!playlist) {
    throw new Error('未找到该歌单');
  }
  const sourceLink = playlist.originUrl || playlist.originId || '';
  const hint =
    playlist.originPlatform !== 'local' ? playlist.originPlatform : undefined;
  const ref = sourceLink ? parsePlaylistReference(sourceLink, hint) : null;
  if (!ref) {
    throw new Error('该歌单不是从外部链接导入的，无法拉取远端更新');
  }

  onProgress?.('正在拉取远端歌单最新曲目...');
  const remote = await fetchExternalPlaylist(ref.normalizedUrl, ref.platform);
  if (remote.blockedByPlatform || remote.tracks.length === 0) {
    throw new Error(remote.blockReason || '远端歌单暂未返回新曲目');
  }

  const existingItems = await PlaylistRepo.getTracks(playlistId);
  const existingKeySet = new Set(
    existingItems.map(
      (it) => `${normalizeText(it.rawTitle)}|${normalizeText(it.rawArtist)}`
    )
  );

  const newTracks = remote.tracks.filter((rt) => {
    const k = `${normalizeText(rt.title)}|${normalizeText(rt.artist)}`;
    return !existingKeySet.has(k);
  });

  let matchedAddedCount = 0;

  if (newTracks.length > 0) {
    // Shift existing items down so newly synced tracks appear at the very top (0..newTracks.length-1)
    await PlaylistRepo.shiftPositions(playlistId, newTracks.length);

    for (let i = 0; i < newTracks.length; i++) {
      const raw = newTracks[i];
      onProgress?.(`正在匹配新增曲目 (${i + 1}/${newTracks.length})：${raw.title}`);
      const outcome = await matchSingleTrack(raw);
      let trackId: string | null = null;
      if (outcome.matchedTrack) {
        const persisted = await TrackRepo.upsertFromMeta(outcome.matchedTrack);
        trackId = persisted.id;
        matchedAddedCount += 1;
      }
      await PlaylistRepo.addTrackItem({
        playlistId,
        trackId,
        position: i,
        matchStatus: outcome.status,
        rawTitle: raw.title,
        rawArtist: raw.artist,
        rawDurationMs: raw.durationMs ?? 0,
      });
    }
  }

  // Also retry matching any previously unmatched items
  const unmatched = existingItems.filter((it) => !it.track);
  let rematchedCount = 0;
  for (let i = 0; i < unmatched.length; i++) {
    const it = unmatched[i];
    onProgress?.(`正在补匹配未匹配曲目 (${i + 1}/${unmatched.length})：${it.rawTitle}`);
    const outcome = await matchSingleTrack({
      title: it.rawTitle,
      artist: it.rawArtist,
      durationMs: it.rawDurationMs,
    });
    if (outcome.matchedTrack) {
      const persisted = await TrackRepo.upsertFromMeta(outcome.matchedTrack);
      await PlaylistRepo.updateItemMatch(it.id, persisted.id, 'matched');
      rematchedCount += 1;
    }
  }

  return {
    addedCount: newTracks.length,
    matchedAddedCount,
    rematchedCount,
    remoteTotal: remote.tracks.length,
  };
}

/**
 * Re-runs the improved multi-round matcher on all unmatched items in a playlist.
 */
export async function rematchUnmatchedInPlaylist(
  playlistId: string,
  onProgress?: (completed: number, total: number, title: string) => void
): Promise<{ totalUnmatched: number; matchedNow: number }> {
  const existingItems = await PlaylistRepo.getTracks(playlistId);
  const unmatched = existingItems.filter((it) => !it.track);
  let matchedNow = 0;

  for (let i = 0; i < unmatched.length; i++) {
    const it = unmatched[i];
    onProgress?.(i + 1, unmatched.length, it.rawTitle);
    const outcome = await matchSingleTrack({
      title: it.rawTitle,
      artist: it.rawArtist,
      durationMs: it.rawDurationMs,
    });
    if (outcome.matchedTrack) {
      const persisted = await TrackRepo.upsertFromMeta(outcome.matchedTrack);
      await PlaylistRepo.updateItemMatch(it.id, persisted.id, 'matched');
      matchedNow += 1;
    }
  }

  return { totalUnmatched: unmatched.length, matchedNow };
}
