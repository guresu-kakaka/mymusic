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
  lyricScale: number;
  lyricOpacity: number;
  particleDensity: number;
  rainAmbienceEnabled?: boolean;
  rainAmbienceVolume?: number;
}

export interface TrackItem {
  id: string;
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

export interface PcDiscoveredPodcast {
  id: string;
  title: string;
  author: string;
  artworkUrl: string;
  feedUrl?: string;
  appleId?: string;
  language: PodcastLanguage;
  category: string;
  description?: string;
}

export type PcMusicHotChartId = 'chinese' | 'soaring' | 'english' | 'japanese' | 'korean';

export interface PcMusicHotChartDef {
  id: PcMusicHotChartId;
  title: string;
  subtitle: string;
  badge: string;
  neteasePlaylistId: string;
  appleCountry: 'cn' | 'us' | 'jp' | 'kr';
  fallbackQueries: string[];
  gradient: [string, string];
  accent: string;
}

export interface PcMusicHotChartData {
  def: PcMusicHotChartDef;
  tracks: TrackItem[];
  updatedAt: number;
  source: 'netease' | 'apple' | 'search';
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

export interface PcUpdateCheckResult {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  tagName: string;
  releaseTitle: string;
  releaseNotes: string;
  downloadUrl: string;
  portableUrl?: string;
  setupUrl?: string;
  runtimeMode: 'portable' | 'installed';
  isDirectExe: boolean;
}

export interface PcUpdateDownloadProgress {
  bytesWritten: number;
  totalBytes: number;
  percent: number;
  speedBytesPerSec: number;
  usingMirror: boolean;
  mirrorLabel: string;
}

export type NavRoute =
  | { view: 'recommend' }
  | { view: 'podcast' }
  | { view: 'discover'; category?: string }
  | { view: 'foryou' }
  | { view: 'search'; query?: string }
  | { view: 'favorites' }
  | { view: 'local' }
  | { view: 'recent' }
  | { view: 'playlist'; playlistId: string }
  | { view: 'settings' };

export interface OnkyoDesktopAPI {
  windowMinimize: () => Promise<void>;
  windowToggleMaximize: () => Promise<boolean>;
  windowClose: () => Promise<void>;
  windowIsMaximized: () => Promise<boolean>;
  onWindowMaximizedChange: (cb: (maximized: boolean) => void) => () => void;

  getInitialState: () => Promise<PersistedDatabase>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  savePlaylists: (playlists: UserPlaylist[]) => Promise<UserPlaylist[]>;
  saveFavorites: (favorites: TrackItem[]) => Promise<TrackItem[]>;
  pushHistory: (track: TrackItem) => Promise<TrackItem[]>;
  clearHistory: () => Promise<TrackItem[]>;
  pushSearchHistory: (query: string) => Promise<string[]>;
  clearSearchHistory: () => Promise<string[]>;
  savePlugins: (plugins: CustomPluginRecord[]) => Promise<CustomPluginRecord[]>;

  searchTracks: (query: string, pluginId?: string, limit?: number) => Promise<TrackItem[]>;
  resolveStream: (track: TrackItem) => Promise<{
    proxyUrl: string;
    rawUrl?: string;
    qualityTag: string;
    usedFallback: boolean;
    sourceName: string;
  }>;
  prefetchStream: (track: TrackItem) => Promise<void>;
  fetchLyrics: (track: TrackItem) => Promise<string>;
  fetchDiscovery: (category: string) => Promise<TrackItem[]>;
  fetchAllHotCharts: (forceRefresh?: boolean) => Promise<PcMusicHotChartData[]>;
  fetchHotChart: (chartId: PcMusicHotChartId, forceRefresh?: boolean) => Promise<PcMusicHotChartData>;
  getPodcastCatalog: () => Promise<PodcastFeedItem[]>;
  savePodcastFeeds: (feeds: PodcastFeedItem[]) => Promise<PodcastFeedItem[]>;
  fetchPodcastEpisodes: (
    feed: Partial<PodcastFeedItem> & { feedUrl: string },
    forceRefresh?: boolean,
    maxEpisodes?: number
  ) => Promise<{ feedMeta: Partial<PodcastFeedItem>; episodes: PodcastEpisodeItem[] }>;
  fetchPodcastChart: (country: 'cn' | 'us' | 'gb' | 'jp', limit?: number) => Promise<PcDiscoveredPodcast[]>;
  fetchPodcastDiscoverPage: (lang: 'zh' | 'en' | 'ja', page: number) => Promise<PcDiscoveredPodcast[]>;
  searchPodcasts: (query: string, country?: 'cn' | 'us' | 'gb' | 'jp') => Promise<PcDiscoveredPodcast[]>;
  resolvePodcastLatest: (item: PcDiscoveredPodcast) => Promise<{ feedUrl: string; episodes: PodcastEpisodeItem[]; tracks: TrackItem[] }>;
  subscribeDiscoveredPodcast: (item: PcDiscoveredPodcast) => Promise<PodcastFeedItem[]>;
  addCustomPodcastRss: (rssUrl: string) => Promise<{ feeds: PodcastFeedItem[]; added: PodcastFeedItem }>;
  importPlaylist: (input: {
    mode: 'url' | 'text';
    urlOrId?: string;
    textContent?: string;
    textFormat?: 'title-artist' | 'artist-title';
    playlistName?: string;
    platformHint?: Exclude<PlaylistOriginPlatform, 'local'>;
  }) => Promise<UserPlaylist>;
  syncMscdConfig: (siteUrl: string) => Promise<{ metingBase: string; neteaseBase: string }>;
  testSources: () => Promise<{ ok: boolean; detail: string }>;
  importPluginUrl: (url: string) => Promise<CustomPluginRecord[]>;
  importPluginFile: () => Promise<CustomPluginRecord[] | null>;

  downloadTrack: (track: TrackItem) => Promise<{ track: TrackItem; cachedTracks: TrackItem[] }>;
  removeCachedTrack: (trackId: string) => Promise<TrackItem[]>;
  clearAllCache: () => Promise<TrackItem[]>;
  addLocalFolder: () => Promise<{ localFolders: string[]; localTracks: TrackItem[] } | null>;
  removeLocalFolder: (folder: string) => Promise<{ localFolders: string[]; localTracks: TrackItem[] }>;
  rescanLocalFolders: () => Promise<{ localFolders: string[]; localTracks: TrackItem[] }>;
  openPathInExplorer: (filePath: string) => Promise<void>;

  toggleDesktopLyrics: (enabled: boolean) => Promise<boolean>;
  setDesktopLyricsLocked: (locked: boolean) => Promise<boolean>;
  pushDesktopLyric: (payload: DesktopLyricPayload) => void;
  onDesktopLyricUpdate: (cb: (payload: DesktopLyricPayload) => void) => () => void;

  onMediaCommand: (cb: (cmd: 'toggle' | 'next' | 'prev' | 'toggleLyrics') => void) => () => void;
  sendLyricsControl: (cmd: 'toggle' | 'next' | 'prev' | 'close' | 'toggleLock') => void;

  getAppVersion: () => Promise<string>;
  checkForUpdate: () => Promise<PcUpdateCheckResult>;
  downloadUpdate: (downloadUrl: string, latestVersion: string) => Promise<string>;
  cancelUpdateDownload: () => Promise<void>;
  installUpdate: (filePath: string, latestVersion: string) => Promise<void>;
  openExternalUrl: (url: string) => Promise<void>;
  onUpdateProgress: (cb: (progress: PcUpdateDownloadProgress) => void) => () => void;
}

declare global {
  interface Window {
    onkyo: OnkyoDesktopAPI;
  }
}
