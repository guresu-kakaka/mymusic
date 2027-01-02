import { contextBridge, ipcRenderer } from 'electron';
import {
  AppSettings,
  CustomPluginRecord,
  DesktopLyricPayload,
  PersistedDatabase,
  PlaylistOriginPlatform,
  PodcastEpisodeItem,
  PodcastFeedItem,
  TrackItem,
  UserPlaylist,
} from './types';
import type { PcUpdateCheckResult, PcUpdateDownloadProgress } from './appUpdater';
import type { PcMusicHotChartData, PcMusicHotChartId } from './hotCharts';
import type { PcDiscoveredPodcast } from './podcastEngine';

export interface OnkyoDesktopAPI {
  // Window controls
  windowMinimize: () => Promise<void>;
  windowToggleMaximize: () => Promise<boolean>;
  windowClose: () => Promise<void>;
  windowIsMaximized: () => Promise<boolean>;
  onWindowMaximizedChange: (cb: (maximized: boolean) => void) => () => void;

  // Store & Persistence
  getInitialState: () => Promise<PersistedDatabase>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  savePlaylists: (playlists: UserPlaylist[]) => Promise<UserPlaylist[]>;
  saveFavorites: (favorites: TrackItem[]) => Promise<TrackItem[]>;
  pushHistory: (track: TrackItem) => Promise<TrackItem[]>;
  clearHistory: () => Promise<TrackItem[]>;
  pushSearchHistory: (query: string) => Promise<string[]>;
  clearSearchHistory: () => Promise<string[]>;
  savePlugins: (plugins: CustomPluginRecord[]) => Promise<CustomPluginRecord[]>;

  // Music Engine & Network (Zero CORS via Main Process)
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

  // Desktop Podcast Engine (Subscriptions, 4-Region Hot Charts, RSS, Global Search)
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

  // Offline Cache & Local Music Folders
  downloadTrack: (track: TrackItem) => Promise<{ track: TrackItem; cachedTracks: TrackItem[] }>;
  removeCachedTrack: (trackId: string) => Promise<TrackItem[]>;
  clearAllCache: () => Promise<TrackItem[]>;
  addLocalFolder: () => Promise<{ localFolders: string[]; localTracks: TrackItem[] } | null>;
  removeLocalFolder: (folder: string) => Promise<{ localFolders: string[]; localTracks: TrackItem[] }>;
  rescanLocalFolders: () => Promise<{ localFolders: string[]; localTracks: TrackItem[] }>;
  openPathInExplorer: (filePath: string) => Promise<void>;

  // Desktop Lyrics Window
  toggleDesktopLyrics: (enabled: boolean) => Promise<boolean>;
  setDesktopLyricsLocked: (locked: boolean) => Promise<boolean>;
  pushDesktopLyric: (payload: DesktopLyricPayload) => void;
  onDesktopLyricUpdate: (cb: (payload: DesktopLyricPayload) => void) => () => void;

  // Global Media Shortcut / Tray commands -> Renderer
  onMediaCommand: (cb: (cmd: 'toggle' | 'next' | 'prev' | 'toggleLyrics') => void) => () => void;
  sendLyricsControl: (cmd: 'toggle' | 'next' | 'prev' | 'close' | 'toggleLock') => void;

  // App Updater (pc-v* in-app)
  getAppVersion: () => Promise<string>;
  checkForUpdate: () => Promise<PcUpdateCheckResult>;
  downloadUpdate: (downloadUrl: string, latestVersion: string) => Promise<string>;
  cancelUpdateDownload: () => Promise<void>;
  installUpdate: (filePath: string, latestVersion: string) => Promise<void>;
  openExternalUrl: (url: string) => Promise<void>;
  onUpdateProgress: (cb: (progress: PcUpdateDownloadProgress) => void) => () => void;
}

const api: OnkyoDesktopAPI = {
  windowMinimize: () => ipcRenderer.invoke('win:minimize'),
  windowToggleMaximize: () => ipcRenderer.invoke('win:toggleMaximize'),
  windowClose: () => ipcRenderer.invoke('win:close'),
  windowIsMaximized: () => ipcRenderer.invoke('win:isMaximized'),
  onWindowMaximizedChange: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, val: boolean) => cb(val);
    ipcRenderer.on('win:maximized', handler);
    return () => ipcRenderer.removeListener('win:maximized', handler);
  },

  getInitialState: () => ipcRenderer.invoke('store:getInitial'),
  updateSettings: (partial) => ipcRenderer.invoke('store:updateSettings', partial),
  savePlaylists: (playlists) => ipcRenderer.invoke('store:savePlaylists', playlists),
  saveFavorites: (favorites) => ipcRenderer.invoke('store:saveFavorites', favorites),
  pushHistory: (track) => ipcRenderer.invoke('store:pushHistory', track),
  clearHistory: () => ipcRenderer.invoke('store:clearHistory'),
  pushSearchHistory: (query) => ipcRenderer.invoke('store:pushSearchHistory', query),
  clearSearchHistory: () => ipcRenderer.invoke('store:clearSearchHistory'),
  savePlugins: (plugins) => ipcRenderer.invoke('store:savePlugins', plugins),

  searchTracks: (query, pluginId, limit) =>
    ipcRenderer.invoke('music:search', { query, pluginId, limit }),
  resolveStream: (track) => ipcRenderer.invoke('music:resolveStream', track),
  prefetchStream: (track) => ipcRenderer.invoke('music:prefetchStream', track),
  fetchLyrics: (track) => ipcRenderer.invoke('music:fetchLyrics', track),
  fetchDiscovery: (category) => ipcRenderer.invoke('music:discovery', category),
  fetchAllHotCharts: (forceRefresh) => ipcRenderer.invoke('music:hotCharts', Boolean(forceRefresh)),
  fetchHotChart: (chartId, forceRefresh) =>
    ipcRenderer.invoke('music:hotChart', { chartId, forceRefresh: Boolean(forceRefresh) }),
  getPodcastCatalog: () => ipcRenderer.invoke('podcast:catalog'),
  savePodcastFeeds: (feeds) => ipcRenderer.invoke('podcast:saveFeeds', feeds),
  fetchPodcastEpisodes: (feed, forceRefresh, maxEpisodes) =>
    ipcRenderer.invoke('podcast:episodes', { feed, forceRefresh: Boolean(forceRefresh), maxEpisodes }),
  fetchPodcastChart: (country, limit) => ipcRenderer.invoke('podcast:chart', { country, limit }),
  fetchPodcastDiscoverPage: (lang, page) => ipcRenderer.invoke('podcast:discoverPage', { lang, page }),
  searchPodcasts: (query, country) => ipcRenderer.invoke('podcast:search', { query, country }),
  resolvePodcastLatest: (item) => ipcRenderer.invoke('podcast:playLatest', item),
  subscribeDiscoveredPodcast: (item) => ipcRenderer.invoke('podcast:subscribeDiscovered', item),
  addCustomPodcastRss: (rssUrl) => ipcRenderer.invoke('podcast:addRss', rssUrl),
  importPlaylist: (input) => ipcRenderer.invoke('music:importPlaylist', input),
  syncMscdConfig: (siteUrl) => ipcRenderer.invoke('music:syncMscd', siteUrl),
  testSources: () => ipcRenderer.invoke('music:testSources'),
  importPluginUrl: (url) => ipcRenderer.invoke('music:importPluginUrl', url),
  importPluginFile: () => ipcRenderer.invoke('music:importPluginFile'),

  downloadTrack: (track) => ipcRenderer.invoke('cache:download', track),
  removeCachedTrack: (trackId) => ipcRenderer.invoke('cache:remove', trackId),
  clearAllCache: () => ipcRenderer.invoke('cache:clearAll'),
  addLocalFolder: () => ipcRenderer.invoke('local:addFolder'),
  removeLocalFolder: (folder) => ipcRenderer.invoke('local:removeFolder', folder),
  rescanLocalFolders: () => ipcRenderer.invoke('local:rescan'),
  openPathInExplorer: (filePath) => ipcRenderer.invoke('shell:reveal', filePath),

  toggleDesktopLyrics: (enabled) => ipcRenderer.invoke('lyrics:toggle', enabled),
  setDesktopLyricsLocked: (locked) => ipcRenderer.invoke('lyrics:setLocked', locked),
  pushDesktopLyric: (payload) => ipcRenderer.send('lyrics:push', payload),
  onDesktopLyricUpdate: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, payload: DesktopLyricPayload) => cb(payload);
    ipcRenderer.on('lyrics:update', handler);
    return () => ipcRenderer.removeListener('lyrics:update', handler);
  },

  onMediaCommand: (cb) => {
    const handler = (
      _e: Electron.IpcRendererEvent,
      cmd: 'toggle' | 'next' | 'prev' | 'toggleLyrics'
    ) => cb(cmd);
    ipcRenderer.on('media:command', handler);
    return () => ipcRenderer.removeListener('media:command', handler);
  },
  sendLyricsControl: (cmd) => ipcRenderer.send('lyrics:control', cmd),

  getAppVersion: () => ipcRenderer.invoke('updater:version'),
  checkForUpdate: () => ipcRenderer.invoke('updater:check'),
  downloadUpdate: (downloadUrl, latestVersion) =>
    ipcRenderer.invoke('updater:download', { downloadUrl, latestVersion }),
  cancelUpdateDownload: () => ipcRenderer.invoke('updater:cancel'),
  installUpdate: (filePath, latestVersion) =>
    ipcRenderer.invoke('updater:install', { filePath, latestVersion }),
  openExternalUrl: (url) => ipcRenderer.invoke('shell:openExternal', url),
  onUpdateProgress: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, progress: PcUpdateDownloadProgress) =>
      cb(progress);
    ipcRenderer.on('updater:progress', handler);
    return () => ipcRenderer.removeListener('updater:progress', handler);
  },
};

contextBridge.exposeInMainWorld('onkyo', api);
