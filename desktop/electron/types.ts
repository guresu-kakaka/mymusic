export type ThemeId =
  | 'eva01'
  | 'lavender'
  | 'ivoryGold'
  | 'obsidianGold'
  | 'endfieldLight'
  | 'endfieldDark';

export type AppLanguage = 'zh' | 'ja' | 'en';
export type RepeatMode = 'queue' | 'track' | 'shuffle';
export type MscdBitrate = 128 | 192 | 320 | 2000;
export type PlaylistOriginPlatform = 'local' | 'netease' | 'apple' | 'qq' | 'kugou';

export type EffectsSceneId = 'nebula' | 'aurora' | 'kowloon' | 'shelf' | 'tactical';
export type EffectsQuality = 'low' | 'medium' | 'high';
export type LyricStagePosition = 'center' | 'bottom' | 'left';

export interface EffectsSettings {
  scene: EffectsSceneId;
  quality: EffectsQuality;
  cinematicCamera: boolean;
  cinematicBars: boolean;
  colorFromCover: boolean;
  ambientMainParticles: boolean;
  lyricPosition: LyricStagePosition;
  lyricScale: number; // 0.8 - 1.4
  lyricOpacity: number; // 0.5 - 1.0
  particleDensity: number; // 0.4 - 1.5
  rainAmbienceEnabled?: boolean;
  rainAmbienceVolume?: number;
}

export interface TrackItem {
  id: string; // `${pluginId}::${externalId}`
  pluginId: string;
  externalId: string;
  title: string;
  artist: string;
  album?: string;
  durationMs: number;
  coverUrl?: string;
  localPath?: string;
  cachedPath?: string;
  cacheSize?: number;
  isFavorite?: boolean;
  qualityTag?: string;
  extra?: Record<string, unknown>;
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
  description?: string;
  coverUrl?: string;
  originPlatform: PlaylistOriginPlatform;
  originId?: string;
  originUrl?: string;
  createdAt: number;
  updatedAt: number;
  items: PlaylistTrackRow[];
}

export interface CustomPluginRecord {
  id: string;
  name: string;
  version: string;
  sourceUrl?: string;
  code: string;
  enabled: boolean;
  priority: number;
  isBuiltin: boolean;
  createdAt: number;
}

export interface AppSettings {
  themeId: ThemeId;
  appLanguage: AppLanguage;
  glassEffectEnabled: boolean;
  glassTransparency: number;
  repeatMode: RepeatMode;
  volume: number;
  desktopLyricsEnabled: boolean;
  desktopLyricsLocked: boolean;
  closeToTray: boolean;
  autoCheckUpdate: boolean;
  ignoredUpdateVersion: string;
  mscdSiteUrl: string;
  mscdMetingBaseUrl: string;
  mscdNeteaseBaseUrl: string;
  mscdQuality: MscdBitrate;
  effects: EffectsSettings;
}

export type PodcastLanguage = 'zh' | 'en' | 'ja';
export type PodcastLibraryGroup = 'zh_tech' | 'zh_ent' | 'en' | 'ja';

export interface PodcastFeedItem {
  id: string;
  title: string;
  author: string;
  description?: string;
  feedUrl: string;
  artworkUrl: string;
  language: PodcastLanguage;
  category: string;
  libraryGroup?: PodcastLibraryGroup;
}

export interface PodcastEpisodeItem {
  id: string;
  feedId: string;
  feedTitle: string;
  feedAuthor: string;
  title: string;
  description: string;
  audioUrl: string;
  coverUrl: string;
  durationMs: number;
  pubDateMs: number;
  language: PodcastLanguage;
}

export interface PersistedDatabase {
  settings: AppSettings;
  playlists: UserPlaylist[];
  favorites: TrackItem[];
  recentHistory: TrackItem[];
  cachedTracks: TrackItem[];
  localFolders: string[];
  localTracks: TrackItem[];
  searchHistory: string[];
  plugins: CustomPluginRecord[];
  podcastFeeds: PodcastFeedItem[];
}

export interface LyricLine {
  timeMs: number;
  text: string;
}

export interface DesktopLyricPayload {
  currentLine: string;
  nextLine: string;
  trackTitle: string;
  trackArtist: string;
  isPlaying: boolean;
  accentColor: string;
  locked: boolean;
}
