export type PluginFeature = 'search' | 'getMediaSource' | 'getLyric' | 'getPlaylist';

export interface TrackMeta {
  id: string;
  pluginId: string;
  title: string;
  artist: string;
  album?: string;
  durationMs?: number;
  coverUrl?: string;
  extra?: Record<string, unknown>;
}

export interface MediaSourceResult {
  url: string;
  headers?: Record<string, string>;
  quality?: 'standard' | 'high' | 'lossless';
  mimeType?: string;
  fallbackUrls?: string[];
  biliBvid?: string;
}

export interface SearchTracksResult {
  items: TrackMeta[];
  hasMore: boolean;
}

export interface MusicPlugin {
  id: string;
  name: string;
  version: string;
  author?: string;
  description?: string;
  isBuiltin?: boolean;
  supportedFeatures: PluginFeature[];
  searchTracks(query: string, page?: number, limit?: number): Promise<SearchTracksResult>;
  getMediaSource(track: TrackMeta, quality?: string): Promise<MediaSourceResult | null>;
  getLyric?(track: TrackMeta): Promise<string | null>;
}

export interface PluginRecord {
  id: string;
  name: string;
  version: string;
  sourceUrl: string | null;
  code: string;
  enabled: boolean;
  priority: number;
  isBuiltin: boolean;
  createdAt: number;
}

export interface LocalTrack {
  id: string;
  pluginId: string;
  externalId: string;
  title: string;
  artist: string;
  album: string | null;
  durationMs: number;
  coverUrl: string | null;
  extraJson: string | null;
  cachedPath: string | null;
  cacheSize: number;
  isFavorite: boolean;
  createdAt: number;
}

export type PlaylistOriginPlatform = 'local' | 'qq' | 'kugou' | 'netease' | 'apple';

export interface Playlist {
  id: string;
  name: string;
  description: string | null;
  coverUrl: string | null;
  originPlatform: PlaylistOriginPlatform;
  originId: string | null;
  originUrl: string | null;
  trackCount?: number;
  createdAt: number;
  updatedAt: number;
}

export type MatchStatus = 'matched' | 'unmatched' | 'manual';

export interface PlaylistTrackItem {
  id: number;
  playlistId: string;
  trackId: string | null;
  position: number;
  matchStatus: MatchStatus;
  rawTitle: string;
  rawArtist: string;
  rawDurationMs: number;
  track?: LocalTrack | null;
}

export interface PlayHistoryRecord {
  id: number;
  trackId: string;
  playedAt: number;
  playDurationMs: number;
  completed: boolean;
  skipped: boolean;
}

export interface RecommendationItem {
  id?: number;
  batchDate: string;
  trackId: string;
  reason: string;
  score: number;
  seedInfo: string;
  track?: LocalTrack;
}

export type RepeatMode = 'off' | 'queue' | 'track' | 'shuffle';

export interface LyricLine {
  timeMs: number;
  text: string;
}

export type MascotSpriteKey =
  | 'annoyed'
  | 'asking'
  | 'busy_left'
  | 'busy_right'
  | 'bye'
  | 'coaxed'
  | 'compact'
  | 'delegating'
  | 'dizzy'
  | 'drawing'
  | 'edge_left'
  | 'edge_left_peek'
  | 'edge_right'
  | 'edge_right_peek'
  | 'fest_christmas'
  | 'fest_dragonboat'
  | 'fest_halloween'
  | 'fest_lantern'
  | 'fest_midautumn'
  | 'fest_national'
  | 'fest_newyear'
  | 'fest_spring'
  | 'float'
  | 'forgiven'
  | 'greet_afternoon'
  | 'greet_dawn'
  | 'greet_evening'
  | 'greet_morning'
  | 'greet_night'
  | 'greet_noon'
  | 'happy'
  | 'hum'
  | 'idle'
  | 'idle-2'
  | 'idle-3'
  | 'listening'
  | 'oops'
  | 'pat'
  | 'proud'
  | 'puffed'
  | 'reading'
  | 'redhot'
  | 'running'
  | 'searching'
  | 'sleeping'
  | 'stretch'
  | 'sulk'
  | 'surprised'
  | 'swamped_left'
  | 'swamped_right'
  | 'thinking'
  | 'tired'
  | 'update'
  | 'writing'
  | 'yawn';

export interface MascotRigEntry {
  size: [number, number];
  eyes?: [[number, number], [number, number]];
  ahoge?: [number, number];
  earL?: [number, number];
  earR?: [number, number];
  tail?: Array<[number, number]>;
  blink?: [number, number];
  tailRect?: [number, number, number, number];
}

export type MascotRigMap = Partial<Record<MascotSpriteKey, MascotRigEntry>>;

export type MascotContextEvent =
  | 'app_launch'
  | 'idle_tick'
  | 'idle_sleep'
  | 'play_start'
  | 'play_hum'
  | 'play_redhot'
  | 'play_pause'
  | 'track_favorite'
  | 'search_start'
  | 'search_done'
  | 'import_parse'
  | 'import_matching'
  | 'import_swamped'
  | 'import_write'
  | 'import_done'
  | 'recommend_compute'
  | 'recommend_ready'
  | 'source_error'
  | 'network_timeout'
  | 'need_user_input'
  | 'plugin_update'
  | 'touch_pat'
  | 'touch_poke'
  | 'dock_left'
  | 'dock_right'
  | 'dock_peek_left'
  | 'dock_peek_right'
  | 'dock_compact';

export type MscdBitrate = 128 | 192 | 320 | 2000;

export type AppLanguage = 'zh' | 'ja' | 'en';

export type ThemeId =
  | 'endfieldLight'
  | 'endfieldDark'
  | 'eva01'
  | 'lavender'
  | 'ivoryGold'
  | 'obsidianGold';

export type PodcastLanguage = 'en' | 'ja' | 'zh' | 'other';

export type SubtitleDisplayMode = 'bilingual' | 'original' | 'translated';

export type AsrProvider = 'groq' | 'openai' | 'custom';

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
  isBuiltin: boolean;
  source: 'builtin' | 'apple' | 'podcastindex' | 'custom';
  createdAt: number;
}

export interface PodcastTranscriptLink {
  url: string;
  type: string; // e.g. application/srt, text/vtt, application/json, text/plain
  language?: string;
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
  transcripts: PodcastTranscriptLink[];
}

export interface BilingualSubtitleLine {
  timeMs: number;
  endMs?: number;
  original: string;
  translated: string;
}

export interface PodcastTranscriptRecord {
  episodeId: string;
  language: PodcastLanguage;
  sourceKind: 'rss_transcript' | 'whisper_asr' | 'summary_fallback';
  lines: BilingualSubtitleLine[];
  updatedAt: number;
}

export interface AppSettings {
  themeId: ThemeId;
  repeatMode: RepeatMode;
  lastFmApiKey: string;
  cacheLimitMb: number;
  mascotVisible: boolean;
  mascotMotionEnabled: boolean;
  mascotDockSide: 'left' | 'right';
  mscdSiteUrl: string;
  mscdMetingBaseUrl: string;
  mscdNeteaseBaseUrl: string;
  mscdQuality: MscdBitrate;
  desktopLyricsEnabled: boolean;
  desktopLyricsLocked: boolean;
  // Podcast & Bilingual Translation settings
  podcastIndexApiKey: string;
  podcastIndexApiSecret: string;
  asrProvider: AsrProvider;
  asrApiKey: string;
  asrBaseUrl: string;
  asrModel: string;
  subtitleDisplayMode: SubtitleDisplayMode;
  playbackRate: number;
  autoCheckUpdate: boolean;
  glassEffectEnabled: boolean;
  /** Glass translucency percentage (10 = solid/frosted, 90 = ultra-clear), default 62 */
  glassTransparency: number;
  /** UI display language & podcast translation target language */
  appLanguage: AppLanguage;
}
