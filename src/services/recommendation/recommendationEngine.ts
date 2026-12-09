import { RecommendationItem, TrackMeta } from '@/types';
import {
  PlayHistoryRepo,
  PlaylistRepo,
  RecommendationRepo,
  TrackRepo,
} from '@/db/repositories';
import { PluginManager } from '@/plugins/manager';
import { selectBestMatch } from '@/services/importer/trackMatcher';
import {
  fetchLastFmSimilarArtists,
  fetchLastFmSimilarTracks,
  fetchMusicBrainzArtistRecordings,
  GraphCandidate,
} from './graphClient';
import { buildLocalTasteProfile, buildTrackDedupKey } from './tasteProfiler';

function getTodayBatchKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

const COLD_START_QUERIES = [
  { query: 'electronic ambient', reason: 'PRTS 新手冷启动 // 赛博氛围精选' },
  { query: 'lofi chill beats', reason: 'PRTS 新手冷启动 // 深夜专注节拍' },
  { query: 'piano instrumental', reason: 'PRTS 新手冷启动 // 器乐纯音推荐' },
  { query: 'synthwave', reason: 'PRTS 新手冷启动 // 合成器浪潮' },
];

export async function generateDailyRecommendations(options: {
  lastFmApiKey?: string;
  forceRefresh?: boolean;
  playlistId?: string;
  targetCount?: number;
}): Promise<RecommendationItem[]> {
  const batchDate = options.playlistId
    ? `pl_${options.playlistId}_${getTodayBatchKey()}`
    : getTodayBatchKey();
  const targetCount = options.targetCount ?? 18;

  if (!options.forceRefresh) {
    const cached = await RecommendationRepo.getByBatchDate(batchDate);
    if (cached.length > 0) {
      return cached;
    }
  }

  let playlistEntries: Array<{
    playlistName: string;
    title: string;
    artist: string;
  }> = [];

  if (options.playlistId) {
    const pl = await PlaylistRepo.getById(options.playlistId);
    const items = await PlaylistRepo.getTracks(options.playlistId);
    playlistEntries = items.map((it) => ({
      playlistName: pl?.name ?? '当前歌单',
      title: it.rawTitle,
      artist: it.rawArtist,
    }));
  } else {
    const all = await PlaylistRepo.listAllRawEntries();
    playlistEntries = all.map((e) => ({
      playlistName: e.playlistName,
      title: e.rawTitle,
      artist: e.rawArtist,
    }));
  }

  const [favorites, history] = options.playlistId
    ? [[], []]
    : await Promise.all([
        TrackRepo.listFavorites(),
        PlayHistoryRepo.listRecent(150),
      ]);

  const profile = buildLocalTasteProfile({
    playlistEntries,
    favorites: favorites.map((f) => ({ title: f.title, artist: f.artist })),
    history: history.map((h) => ({
      title: h.title,
      artist: h.artist,
      completed: h.completed,
      skipped: h.skipped,
    })),
  });

  const resolvedItems: RecommendationItem[] = [];
  const addedKeys = new Set<string>(profile.knownTrackKeys);

  const tryAddPlayableTrack = async (
    meta: TrackMeta,
    reason: string,
    score: number,
    seedInfo: string
  ) => {
    const key = buildTrackDedupKey(meta.title, meta.artist);
    if (addedKeys.has(key)) return;
    addedKeys.add(key);

    const localTrack = await TrackRepo.upsertFromMeta(meta);
    resolvedItems.push({
      batchDate,
      trackId: localTrack.id,
      reason,
      score,
      seedInfo,
      track: localTrack,
    });
  };

  // Cold start when user has no playlists or listening history yet
  if (profile.topArtists.length === 0 && profile.seedTracks.length === 0) {
    for (const seed of COLD_START_QUERIES) {
      if (resolvedItems.length >= targetCount) break;
      const res = await PluginManager.searchAll(seed.query, { limit: 6 });
      for (const item of res.items) {
        if (resolvedItems.length >= targetCount) break;
        await tryAddPlayableTrack(item, seed.reason, 0.7, seed.query);
      }
    }
  } else {
    // 1. Gather graph candidates from Last.fm (if key provided) + open MusicBrainz
    const candidates: GraphCandidate[] = [];
    const apiKey = options.lastFmApiKey?.trim() ?? '';

    if (apiKey) {
      for (const seed of profile.seedTracks.slice(0, 3)) {
        const sim = await fetchLastFmSimilarTracks(
          seed.title,
          seed.artist,
          apiKey,
          seed.sourceLabel,
          5
        );
        candidates.push(...sim);
      }
      for (const artist of profile.topArtists.slice(0, 2)) {
        const simArtists = await fetchLastFmSimilarArtists(artist.artist, apiKey, 3);
        for (const simArtist of simArtists) {
          const recs = await fetchMusicBrainzArtistRecordings(
            simArtist,
            `因为你常听「${artist.artist}」· 相似艺人推荐`,
            artist.artist,
            3
          );
          candidates.push(...recs);
        }
      }
    }

    // Always enrich with zero-key MusicBrainz artist recordings
    for (const artist of profile.topArtists.slice(0, 4)) {
      const reason = artist.sourcePlaylist
        ? `来自你的歌单「${artist.sourcePlaylist}」· 相似风格`
        : `因为你常听「${artist.artist}」`;
      const recs = await fetchMusicBrainzArtistRecordings(
        artist.artist,
        reason,
        artist.artist,
        4
      );
      candidates.push(...recs);
    }

    // 2. Map graph candidates to playable tracks via enabled free music plugins
    for (const cand of candidates) {
      if (resolvedItems.length >= targetCount) break;
      const key = buildTrackDedupKey(cand.title, cand.artist);
      if (addedKeys.has(key)) continue;

      const search = await PluginManager.searchAll(`${cand.title} ${cand.artist}`, {
        limit: 4,
      });
      const { track } = selectBestMatch(
        { title: cand.title, artist: cand.artist },
        search.items,
        40
      );
      if (track) {
        await tryAddPlayableTrack(track, cand.reason, cand.score, cand.seedInfo);
      }
    }

    // 3. Offline / rate-limit fallback: direct plugin search by top seed artists
    if (resolvedItems.length < Math.min(8, targetCount)) {
      for (const artist of profile.topArtists.slice(0, 5)) {
        if (resolvedItems.length >= targetCount) break;
        const search = await PluginManager.searchAll(artist.artist, { limit: 6 });
        const reason = artist.sourcePlaylist
          ? `基于歌单「${artist.sourcePlaylist}」扩展检索`
          : `因为你常听「${artist.artist}」`;
        for (const item of search.items) {
          if (resolvedItems.length >= targetCount) break;
          await tryAddPlayableTrack(item, reason, 0.65, artist.artist);
        }
      }
    }
  }

  if (resolvedItems.length > 0) {
    await RecommendationRepo.replaceBatch(
      batchDate,
      resolvedItems.map((it) => ({
        batchDate: it.batchDate,
        trackId: it.trackId,
        reason: it.reason,
        score: it.score,
        seedInfo: it.seedInfo,
      }))
    );
  }

  return resolvedItems;
}
