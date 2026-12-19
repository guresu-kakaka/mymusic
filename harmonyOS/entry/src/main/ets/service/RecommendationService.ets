import { i18n } from './I18n';
import {
  AppSettings,
  DailyRecommendation,
  TasteSignal,
  TrackItem,
  UserPlaylist,
} from '../model/Types';
import { StorageService } from '../store/StorageService';
import { searchMscdTracks } from './MscdService';

// ===== 口味画像（移植安卓 tasteProfiler，权重：收藏+5 / 完播+3 / 歌单+2 / 跳过-2 / 普通+1）=====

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

export interface TasteProfile {
  topArtists: ArtistAffinity[];
  seedTracks: SeedTrack[];
  knownKeys: Set<string>;
}

export interface TasteInput {
  favorites: TrackItem[];
  playlists: UserPlaylist[];
  signals: TasteSignal[];
  history: TrackItem[];
}

interface ArtistAccum {
  display: string;
  score: number;
  playlist?: string;
}

interface TrackAccum {
  title: string;
  artist: string;
  score: number;
  sourceLabel: string;
}

/** 归一化：仅保留中英文与数字，用于歌名/歌手去重。 */
export function normalizeText(raw: string): string {
  const s = (raw ?? '').toLowerCase();
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s.charAt(i);
    if ((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || (ch >= '一' && ch <= '龥')) {
      out += ch;
    }
  }
  return out;
}

export function buildTrackDedupKey(title: string, artist: string): string {
  return `${normalizeText(title)}::${normalizeText(artist)}`;
}

export function buildLocalTasteProfile(input: TasteInput): TasteProfile {
  const artistMap = new Map<string, ArtistAccum>();
  const trackMap = new Map<string, TrackAccum>();
  const knownKeys = new Set<string>();

  const bumpArtist = (rawArtist: string, delta: number, playlistName?: string): void => {
    const clean = (rawArtist ?? '').trim();
    const norm = normalizeText(clean);
    if (!norm || norm === 'unknownartist') {
      return;
    }
    const prev = artistMap.get(norm);
    artistMap.set(norm, {
      display: prev ? prev.display : clean,
      score: (prev ? prev.score : 0) + delta,
      playlist: prev && prev.playlist ? prev.playlist : playlistName,
    });
  };

  const bumpTrack = (title: string, artist: string, delta: number, sourceLabel: string): void => {
    const key = buildTrackDedupKey(title, artist);
    if (!key || key.startsWith('::')) {
      return;
    }
    knownKeys.add(key);
    const prev = trackMap.get(key);
    trackMap.set(key, {
      title: prev ? prev.title : title.trim(),
      artist: prev ? prev.artist : artist.trim(),
      score: (prev ? prev.score : 0) + delta,
      sourceLabel: prev ? prev.sourceLabel : sourceLabel,
    });
  };

  // 收藏权重最高。
  for (let i = 0; i < input.favorites.length; i++) {
    const f = input.favorites[i];
    bumpArtist(f.artist, 5);
    bumpTrack(f.title, f.artist, 5, i18n.str($r('app.string.common_014')));
  }

  // 歌单成员（优先原始导入信息，未匹配曲目也能贡献口味）。
  for (let p = 0; p < input.playlists.length; p++) {
    const pl = input.playlists[p];
    for (let i = 0; i < pl.items.length; i++) {
      const row = pl.items[i];
      const title = row.rawTitle || (row.track ? row.track.title : '');
      const artist = row.rawArtist || (row.track ? row.track.artist : '');
      if (title) {
        bumpArtist(artist, 2, pl.name);
        bumpTrack(title, artist, 2, i18n.format($r('app.string.recommend_003'), pl.name));
      }
    }
  }

  // 播放行为：优先使用聚合信号（完播/跳过）；旧用户无信号时回退到最近播放记录。
  if (input.signals.length > 0) {
    for (let i = 0; i < input.signals.length; i++) {
      const sig = input.signals[i];
      const normal = Math.max(0, sig.playCount - sig.completeCount - sig.skipCount);
      const delta = sig.completeCount * 3 + sig.skipCount * -2 + normal;
      bumpArtist(sig.artist, delta);
      bumpTrack(sig.title, sig.artist, delta, i18n.str($r('app.string.common_015')));
    }
  } else {
    for (let i = 0; i < input.history.length; i++) {
      const h = input.history[i];
      bumpArtist(h.artist, 1);
      bumpTrack(h.title, h.artist, 1, i18n.str($r('app.string.common_015')));
    }
  }

  const topArtists: ArtistAffinity[] = [];
  artistMap.forEach((v: ArtistAccum) => {
    if (v.score > 0) {
      topArtists.push({ artist: v.display, score: v.score, sourcePlaylist: v.playlist });
    }
  });
  topArtists.sort((a: ArtistAffinity, b: ArtistAffinity) => b.score - a.score);
  const trimmedArtists = topArtists.slice(0, 8);

  const seedTracks: SeedTrack[] = [];
  trackMap.forEach((v: TrackAccum) => {
    if (v.score > 0) {
      seedTracks.push({
        title: v.title,
        artist: v.artist,
        score: v.score,
        sourceLabel: v.sourceLabel,
      });
    }
  });
  seedTracks.sort((a: SeedTrack, b: SeedTrack) => b.score - a.score);
  const trimmedSeeds = seedTracks.slice(0, 10);

  return { topArtists: trimmedArtists, seedTracks: trimmedSeeds, knownKeys: knownKeys };
}

// ===== 播放信号聚合（切歌时结算上一首：完播 / 跳过 / 普通）=====

export type PlayOutcome = 'complete' | 'skip' | 'play';

export function recordPlayOutcome(
  list: TasteSignal[],
  track: TrackItem,
  outcome: PlayOutcome
): TasteSignal[] {
  if (!track || !track.title) {
    return list;
  }
  const key = buildTrackDedupKey(track.title, track.artist);
  const now = Date.now();
  const next = list.slice();
  const idx = next.findIndex((s: TasteSignal) => s.key === key);
  if (idx >= 0) {
    const old = next[idx];
    next[idx] = {
      key: key,
      title: old.title || track.title,
      artist: old.artist || track.artist,
      playCount: old.playCount + 1,
      completeCount: old.completeCount + (outcome === 'complete' ? 1 : 0),
      skipCount: old.skipCount + (outcome === 'skip' ? 1 : 0),
      lastPlayAt: now,
    };
  } else {
    next.push({
      key: key,
      title: track.title,
      artist: track.artist,
      playCount: 1,
      completeCount: outcome === 'complete' ? 1 : 0,
      skipCount: outcome === 'skip' ? 1 : 0,
      lastPlayAt: now,
    });
  }
  return next;
}

// ===== 每日推荐生成 =====

interface ColdQuery {
  query: string;
  reason: string;
}

const COLD_START_QUERIES: ColdQuery[] = [
  { query: i18n.str($r('app.string.recommend_004')), reason: i18n.str($r('app.string.recommend_005')) },
  { query: i18n.str($r('app.string.recommend_006')), reason: i18n.str($r('app.string.recommend_007')) },
  { query: i18n.str($r('app.string.recommend_008')), reason: i18n.str($r('app.string.recommend_009')) },
  { query: i18n.str($r('app.string.recommend_010')), reason: i18n.str($r('app.string.recommend_011')) },
];

export interface GenerateOptions {
  settings: AppSettings;
  favorites: TrackItem[];
  playlists: UserPlaylist[];
  signals: TasteSignal[];
  history: TrackItem[];
  forceRefresh?: boolean;
  targetCount?: number;
}

export function todayKey(): string {
  const d = new Date();
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

async function searchTracks(
  query: string,
  settings: AppSettings,
  offset: number
): Promise<TrackItem[]> {
  try {
    return await searchMscdTracks(query, settings, 12, offset);
  } catch {
    return [];
  }
}

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  return a;
}

/**
 * 生成当日个性化推荐：
 * 冷启动走固定氛围词；有行为时按种子歌曲/常听艺人搜索扩展，去重已听/已收藏，
 * 结果按权重排序并按日缓存。forceRefresh 时随机分页偏移并洗牌，供「换一批」使用。
 */
export async function generateDailyRecommendations(
  opts: GenerateOptions
): Promise<DailyRecommendation[]> {
  const target = opts.targetCount ?? 24;
  const date = todayKey();
  const store = StorageService.getInstance();

  if (!opts.forceRefresh) {
    const cached = store.loadDailyRecommendations(date);
    if (cached.length > 0) {
      return cached.slice(0, target);
    }
  }

  const profile = buildLocalTasteProfile({
    favorites: opts.favorites,
    playlists: opts.playlists,
    signals: opts.signals,
    history: opts.history,
  });

  const addedKeys = new Set<string>(profile.knownKeys);
  // 同一首歌的不同翻唱/版本最多保留 2 个，避免相似搜索结果刷屏。
  const titleCount = new Map<string, number>();
  const collected: DailyRecommendation[] = [];

  const pushTrack = (
    t: TrackItem,
    reason: string,
    score: number,
    seedInfo: string
  ): void => {
    if (!t || !t.title) {
      return;
    }
    const key = buildTrackDedupKey(t.title, t.artist);
    if (addedKeys.has(key)) {
      return;
    }
    const titleKey = normalizeText(t.title);
    const sameTitle = titleCount.get(titleKey) ?? 0;
    if (sameTitle >= 2) {
      return;
    }
    titleCount.set(titleKey, sameTitle + 1);
    addedKeys.add(key);
    collected.push({ track: t, reason: reason, score: score, seedInfo: seedInfo });
  };

  const randomOffset = (): number =>
    opts.forceRefresh ? Math.floor(Math.random() * 3) * 12 : 0;

  const isCold = profile.topArtists.length === 0 && profile.seedTracks.length === 0;

  if (isCold) {
    // 冷启动：无任何收听/收藏/歌单时给氛围精选。
    for (let q = 0; q < COLD_START_QUERIES.length; q++) {
      if (collected.length >= target) {
        break;
      }
      const seed = COLD_START_QUERIES[q];
      const tracks = await searchTracks(seed.query, opts.settings, randomOffset());
      for (let i = 0; i < tracks.length; i++) {
        if (collected.length >= target) {
          break;
        }
        pushTrack(tracks[i], seed.reason, 0.7, seed.query);
      }
    }
  } else {
    // 1) 种子歌曲：找相似曲风（用「歌名 歌手」检索，保证可播放）。
    const seeds = profile.seedTracks.slice(0, 3);
    for (let s = 0; s < seeds.length; s++) {
      if (collected.length >= target) {
        break;
      }
      const seed = seeds[s];
      const query = `${seed.title} ${seed.artist}`;
      const tracks = await searchTracks(query, opts.settings, randomOffset());
      const reason = i18n.format($r('app.string.recommend_012'), seed.title);
      for (let i = 0; i < tracks.length; i++) {
        if (collected.length >= target) {
          break;
        }
        pushTrack(tracks[i], reason, 0.9 - i * 0.01, seed.title);
      }
    }

    // 2) 常听艺人：按艺人扩展，歌单来源的艺人标注歌单。
    const artists = profile.topArtists.slice(0, 4);
    for (let a = 0; a < artists.length; a++) {
      if (collected.length >= target) {
        break;
      }
      const artist = artists[a];
      const reason = artist.sourcePlaylist
        ? i18n.format($r('app.string.recommend_013'), artist.sourcePlaylist)
        : i18n.format($r('app.string.recommend_014'), artist.artist);
      const tracks = await searchTracks(artist.artist, opts.settings, randomOffset());
      for (let i = 0; i < tracks.length; i++) {
        if (collected.length >= target) {
          break;
        }
        pushTrack(tracks[i], reason, 0.75 - i * 0.01, artist.artist);
      }
    }

    // 3) 结果不足时，用更多艺人兜底。
    if (collected.length < Math.min(10, target)) {
      const extra = profile.topArtists.slice(4, 8);
      for (let a = 0; a < extra.length; a++) {
        if (collected.length >= target) {
          break;
        }
        const artist = extra[a];
        const reason = artist.sourcePlaylist
          ? i18n.format($r('app.string.recommend_015'), artist.sourcePlaylist)
          : i18n.format($r('app.string.recommend_014'), artist.artist);
        const tracks = await searchTracks(artist.artist, opts.settings, randomOffset());
        for (let i = 0; i < tracks.length; i++) {
          if (collected.length >= target) {
            break;
          }
          pushTrack(tracks[i], reason, 0.65 - i * 0.01, artist.artist);
        }
      }
    }

    // 4) 网络失败导致几乎为空时，用冷启动词兜底，避免首页空白。
    if (collected.length < 4) {
      for (let q = 0; q < COLD_START_QUERIES.length; q++) {
        if (collected.length >= target) {
          break;
        }
        const seed = COLD_START_QUERIES[q];
        const tracks = await searchTracks(seed.query, opts.settings, 0);
        for (let i = 0; i < tracks.length; i++) {
          if (collected.length >= target) {
            break;
          }
          pushTrack(tracks[i], seed.reason, 0.6, seed.query);
        }
      }
    }
  }

  let result: DailyRecommendation[];
  if (opts.forceRefresh) {
    result = shuffle(collected).slice(0, target);
  } else {
    result = collected
      .slice()
      .sort((a: DailyRecommendation, b: DailyRecommendation) => b.score - a.score)
      .slice(0, target);
  }

  if (result.length > 0) {
    store.saveDailyRecommendations(date, result);
  }
  return result;
}
