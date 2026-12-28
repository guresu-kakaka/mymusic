export type ThemeId =
  | 'eva01'
  | 'lavender'
  | 'ivoryGold'
  | 'obsidianGold'
  | 'endfieldLight'
  | 'endfieldDark';

export type RepeatMode = 'queue' | 'track' | 'shuffle';

export type PlaylistPlatform = 'local' | 'netease' | 'apple' | 'qq' | 'kugou';

export type PodcastLanguage = 'en' | 'ja' | 'zh' | 'other';

export type SubtitleDisplayMode = 'bilingual' | 'original' | 'translated';

export interface TrackItem {
  id: string;
  pluginId: string; // 'builtin_mscd' | 'builtin_podcast' | 'lx_custom'
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  coverUrl: string;
  audioUrl: string;
  language?: PodcastLanguage;
  description?: string;
  transcriptUrl?: string;
  // LX/扩展音源的平台元数据（lxSource/songmid/mediaMid/numericId/albumMid 等）。
  extra?: TrackExtra;
}

export interface TrackExtra {
  lxSource?: string;
  songmid?: string;
  mediaMid?: string;
  numericId?: string | number;
  albumMid?: string;
  // oiapi 酷我：搜索关键词 + 序号（取流按 n 解析）+ 酷我 rid
  kw?: string;
  pos?: number;
  rid?: string;
}

// 本地播放行为信号：按「歌名|歌手」聚合，用于口味画像（完播/跳过/普通播放）。
export interface TasteSignal {
  key: string;
  title: string;
  artist: string;
  playCount: number;
  completeCount: number;
  skipCount: number;
  lastPlayAt: number;
}

// 个性化推荐条目：曲目 + 推荐理由 + 权重分 + 种子来源。
export interface DailyRecommendation {
  track: TrackItem;
  reason: string;
  score: number;
  seedInfo: string;
}

export interface PlaylistTrackRow {
  rowId: string;
  rawTitle: string;
  rawArtist: string;
  rawDurationMs: number;
  matchStatus: 'matched' | 'manual' | 'unmatched';
  track: TrackItem | null;
}

export interface UserPlaylist {
  id: string;
  name: string;
  description: string;
  coverUrl: string;
  originPlatform: PlaylistPlatform;
  originId: string;
  originUrl: string;
  createdAt: number;
  items: PlaylistTrackRow[];
  // 歌单收藏标记；旧数据缺省视为 true（打开即入库的历史行为）。
  favorite?: boolean;
}

// 最近点开过的歌单记录（最多 5 条）：仅存快照元数据，不入库“我的歌单”。
export interface RecentPlaylistEntry {
  id: string;
  name: string;
  coverUrl: string;
  originPlatform: PlaylistPlatform;
  originId: string;
  originUrl: string;
  visitedAt: number;
}

export interface RawImportTrack {
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  // 网易云歌单详情自带的歌曲 id 与封面，可直接构造可播放 TrackItem，无需再按歌名搜索匹配。
  sourceId?: string;
  coverUrl?: string;
}

export interface LyricLine {
  timeMs: number;
  text: string;
  translated?: string;
}

export interface CachedTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  coverUrl: string;
  path: string;
  size: number;
  cachedAt: number;
}

export interface BilingualSubtitleLine {
  timeMs: number;
  original: string;
  translated: string;
  // true=由节目简介按句均分时间生成，并非真实语音时间轴，高亮可能错位。
  estimated?: boolean;
  // 字幕来源：rss=节目自带字幕；summary=简介估算；asr=语音识别逐句转写。
  source?: 'rss' | 'summary' | 'asr';
}

export interface PodcastFeed {
  id: string;
  title: string;
  author: string;
  description: string;
  feedUrl: string;
  artworkUrl: string;
  language: PodcastLanguage;
  category: string;
  sortOrder: number;
}

export interface PodcastEpisode {
  id: string;
  feedId: string;
  feedTitle: string;
  feedAuthor: string;
  language: PodcastLanguage;
  title: string;
  description: string;
  audioUrl: string;
  coverUrl: string;
  durationMs: number;
  pubDateMs: number;
  transcriptUrl: string;
}

export interface AppSettings {
  themeId: ThemeId;
  // 是否跟随系统深浅：开启后浅色/深色分别使用 lightThemeId/darkThemeId。
  followSystemDark: boolean;
  lightThemeId: ThemeId;
  darkThemeId: ThemeId;
  repeatMode: RepeatMode;
  mscdSiteUrl: string;
  mscdMetingBaseUrl: string;
  mscdNeteaseBaseUrl: string;
  mscdQuality: number; // 128 | 192 | 320 | 2000
  asrApiKey: string;
  asrBaseUrl: string;
  asrModel: string;
  // 语音转写服务商：groq | siliconflow | custom（可选，旧数据缺省按 groq）
  asrProvider?: string;
  // 翻译引擎：mymemory | deepseek | doubao | custom（可选，旧数据缺省 mymemory）
  translateProvider?: string;
  translateApiKey?: string;
  translateBaseUrl?: string;
  translateModel?: string;
  subtitleDisplayMode: SubtitleDisplayMode;
  playbackRate: number;
  autoCheckUpdate: boolean;
  podcastIndexApiKey: string;
  podcastIndexApiSecret: string;
}

// ===== 音源插件体系（对齐安卓 src/plugins）=====

export type PluginFeature = 'search' | 'getMediaSource' | 'getLyric' | 'getPlaylist';

// 插件搜索/解析的统一接口。鸿蒙直接复用 TrackItem 作为曲目模型。
export interface MusicPlugin {
  id: string;
  name: string;
  version: string;
  author?: string;
  description?: string;
  isBuiltin: boolean;
  supportedFeatures: PluginFeature[];
  searchTracks(query: string, page: number, limit: number): Promise<TrackItem[]>;
  // 解析可播放直链；返回 null 表示该源无法提供。
  resolvePlayUrl?(track: TrackItem, settings: AppSettings): Promise<string | null>;
}

// 音源管理记录：内置源 code 为占位注释；自定义 JS/LX 源保存脚本原文。
export interface PluginRecord {
  id: string;
  name: string;
  version: string;
  sourceUrl: string;
  code: string;
  enabled: boolean;
  priority: number;
  isBuiltin: boolean;
  createdAt: number;
  // JS/LX 脚本是否已在沙箱中成功加载（内置源恒为 true）。
  engineReady?: boolean;
  // 预置脚本在 rawfile 中的相对路径（如 lx_presets/doubao_agg.js）；
  // 非空时运行时从 rawfile 读取 code，避免把数百 KB 脚本写入 preferences。
  bundledFile?: string;
}

export interface ThemePalette {
  id: ThemeId;
  name: string;
  subtitle: string;
  isDark: boolean;
  isEndfield: boolean;
  bgBase: string;
  surface: string;
  surfaceSoft: string;
  surfaceElevated: string;
  border: string;
  borderStrong: string;
  primary: string;
  primarySoft: string;
  accent: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textOnPrimary: string;
  success: string;
  danger: string;
  radiusCard: number;
  radiusPill: number;
  swatches: string[];
}

export function formatDurationMs(ms: number): string {
  if (!ms || ms <= 0 || !Number.isFinite(ms)) {
    return '00:00';
  }
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const mm = mins < 10 ? `0${mins}` : `${mins}`;
  const ss = secs < 10 ? `0${secs}` : `${secs}`;
  return `${mm}:${ss}`;
}
