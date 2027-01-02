import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import {
  AppSettings,
  CustomPluginRecord,
  PersistedDatabase,
  PodcastFeedItem,
  TrackItem,
  UserPlaylist,
} from './types';
import { PC_DEFAULT_PODCAST_FEEDS } from './podcastEngine';

export const DEFAULT_SETTINGS: AppSettings = {
  themeId: 'lavender',
  appLanguage: 'zh',
  glassEffectEnabled: true,
  glassTransparency: 58,
  repeatMode: 'queue',
  volume: 0.85,
  desktopLyricsEnabled: false,
  desktopLyricsLocked: false,
  closeToTray: true,
  autoCheckUpdate: true,
  ignoredUpdateVersion: '',
  mscdSiteUrl: 'https://mscdownload.pages.dev/',
  mscdMetingBaseUrl: 'https://api.qijieya.cn/meting/',
  mscdNeteaseBaseUrl: 'https://zm.wwoyun.cn/',
  mscdQuality: 320,
  effects: {
    scene: 'nebula',
    quality: 'high',
    cinematicCamera: true,
    cinematicBars: false,
    colorFromCover: true,
    ambientMainParticles: false,
    lyricPosition: 'center',
    lyricScale: 1.05,
    lyricOpacity: 0.96,
    particleDensity: 1.0,
    rainAmbienceEnabled: false,
    rainAmbienceVolume: 0.28,
  },
};

export const BUILTIN_PLUGINS: CustomPluginRecord[] = [
  {
    id: 'builtin_kuwo_studio',
    name: '酷我原唱 (HQ/FLAC)',
    version: '1.0.0',
    code: '',
    enabled: true,
    priority: 5,
    isBuiltin: true,
    createdAt: 0,
  },
  {
    id: 'builtin_qq_vkeys',
    name: 'QQ 音乐 (VKeys HQ/FLAC)',
    version: '1.0.0',
    code: '',
    enabled: true,
    priority: 10,
    isBuiltin: true,
    createdAt: 1,
  },
  {
    id: 'builtin_mscd',
    name: 'MSCD (网易云聚合音源)',
    version: '1.0.0',
    code: '',
    enabled: true,
    priority: 20,
    isBuiltin: true,
    createdAt: 2,
  },
  {
    id: 'builtin_bilibili_audio',
    name: 'B站高清音频 (全曲库极速保底)',
    version: '1.0.0',
    code: '',
    enabled: true,
    priority: 25,
    isBuiltin: true,
    createdAt: 3,
  },
  {
    id: 'builtin_jamendo',
    name: 'Jamendo (CC 免费曲库)',
    version: '1.0.0',
    code: '',
    enabled: true,
    priority: 40,
    isBuiltin: true,
    createdAt: 4,
  },
];

function createDefaultDb(): PersistedDatabase {
  return {
    settings: { ...DEFAULT_SETTINGS, effects: { ...DEFAULT_SETTINGS.effects } },
    playlists: [],
    favorites: [],
    recentHistory: [],
    cachedTracks: [],
    localFolders: [],
    localTracks: [],
    searchHistory: [],
    plugins: BUILTIN_PLUGINS.map((p) => ({ ...p })),
    podcastFeeds: PC_DEFAULT_PODCAST_FEEDS.map((p) => ({ ...p })),
  };
}

class LocalStore {
  private data: PersistedDatabase = createDefaultDb();
  private loaded = false;

  getStorePath(): string {
    const dir = app.getPath('userData');
    return path.join(dir, 'onkyo-pc-store.json');
  }

  getCacheDir(): string {
    const dir = path.join(app.getPath('userData'), 'audio-cache');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
  }

  load(): PersistedDatabase {
    if (this.loaded) return this.data;
    const filePath = this.getStorePath();
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<PersistedDatabase>;
        const defaults = createDefaultDb();
        const mergedSettings: AppSettings = {
          ...defaults.settings,
          ...(parsed.settings ?? {}),
          effects: {
            ...defaults.settings.effects,
            ...(parsed.settings?.effects ?? {}),
          },
        };

        // Ensure all built-in plugins exist
        const storedPlugins = Array.isArray(parsed.plugins) ? parsed.plugins : [];
        const pluginMap = new Map<string, CustomPluginRecord>();
        for (const bp of BUILTIN_PLUGINS) {
          pluginMap.set(bp.id, { ...bp });
        }
        for (const sp of storedPlugins) {
          if (sp && sp.id) {
            const existing = pluginMap.get(sp.id);
            pluginMap.set(sp.id, existing ? { ...existing, ...sp, isBuiltin: existing.isBuiltin } : sp);
          }
        }

        // Verify cached files still exist on disk
        const validCached = (Array.isArray(parsed.cachedTracks) ? parsed.cachedTracks : []).filter(
          (t) => Boolean(t.cachedPath && fs.existsSync(t.cachedPath))
        );

        this.data = {
          settings: mergedSettings,
          playlists: Array.isArray(parsed.playlists) ? parsed.playlists : [],
          favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
          recentHistory: Array.isArray(parsed.recentHistory) ? parsed.recentHistory : [],
          cachedTracks: validCached,
          localFolders: Array.isArray(parsed.localFolders) ? parsed.localFolders : [],
          localTracks: Array.isArray(parsed.localTracks) ? parsed.localTracks : [],
          searchHistory: Array.isArray(parsed.searchHistory) ? parsed.searchHistory : [],
          plugins: Array.from(pluginMap.values()).sort((a, b) => a.priority - b.priority),
          podcastFeeds:
            Array.isArray(parsed.podcastFeeds) && parsed.podcastFeeds.length > 0
              ? parsed.podcastFeeds
              : PC_DEFAULT_PODCAST_FEEDS.map((p) => ({ ...p })),
        };
      } else {
        this.data = createDefaultDb();
        this.save();
      }
    } catch (err) {
      console.warn('[LocalStore] Failed to load store, resetting:', err);
      this.data = createDefaultDb();
    }
    this.loaded = true;
    return this.data;
  }

  save(): void {
    const filePath = this.getStorePath();
    const tmpPath = `${filePath}.tmp`;
    try {
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf-8');
      fs.renameSync(tmpPath, filePath);
    } catch (err) {
      console.error('[LocalStore] Save error:', err);
    }
  }

  getState(): PersistedDatabase {
    return this.load();
  }

  updateSettings(partial: Partial<AppSettings>): AppSettings {
    const db = this.load();
    db.settings = {
      ...db.settings,
      ...partial,
      effects: partial.effects
        ? { ...db.settings.effects, ...partial.effects }
        : db.settings.effects,
    };
    this.save();
    return db.settings;
  }

  setPlaylists(playlists: UserPlaylist[]): UserPlaylist[] {
    const db = this.load();
    db.playlists = playlists;
    this.save();
    return db.playlists;
  }

  setFavorites(favorites: TrackItem[]): TrackItem[] {
    const db = this.load();
    db.favorites = favorites;
    this.save();
    return db.favorites;
  }

  pushHistory(track: TrackItem): TrackItem[] {
    const db = this.load();
    const filtered = db.recentHistory.filter((t) => t.id !== track.id);
    db.recentHistory = [track, ...filtered].slice(0, 120);
    this.save();
    return db.recentHistory;
  }

  clearHistory(): TrackItem[] {
    const db = this.load();
    db.recentHistory = [];
    this.save();
    return [];
  }

  pushSearchHistory(query: string): string[] {
    const clean = query.trim();
    if (!clean) return this.load().searchHistory;
    const db = this.load();
    db.searchHistory = [clean, ...db.searchHistory.filter((q) => q !== clean)].slice(0, 20);
    this.save();
    return db.searchHistory;
  }

  clearSearchHistory(): string[] {
    const db = this.load();
    db.searchHistory = [];
    this.save();
    return [];
  }

  upsertCachedTrack(track: TrackItem): TrackItem[] {
    const db = this.load();
    const idx = db.cachedTracks.findIndex((t) => t.id === track.id);
    if (idx >= 0) {
      db.cachedTracks[idx] = track;
    } else {
      db.cachedTracks.unshift(track);
    }
    this.save();
    return db.cachedTracks;
  }

  removeCachedTrack(trackId: string): TrackItem[] {
    const db = this.load();
    const target = db.cachedTracks.find((t) => t.id === trackId);
    if (target?.cachedPath && fs.existsSync(target.cachedPath)) {
      try {
        fs.unlinkSync(target.cachedPath);
      } catch {
        // ignore unlink errors
      }
    }
    db.cachedTracks = db.cachedTracks.filter((t) => t.id !== trackId);
    this.save();
    return db.cachedTracks;
  }

  clearAllCache(): TrackItem[] {
    const db = this.load();
    const dir = this.getCacheDir();
    try {
      for (const file of fs.readdirSync(dir)) {
        try {
          fs.unlinkSync(path.join(dir, file));
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
    db.cachedTracks = [];
    this.save();
    return [];
  }

  setLocalLibrary(folders: string[], tracks: TrackItem[]): { localFolders: string[]; localTracks: TrackItem[] } {
    const db = this.load();
    db.localFolders = folders;
    db.localTracks = tracks;
    this.save();
    return { localFolders: db.localFolders, localTracks: db.localTracks };
  }

  setPlugins(plugins: CustomPluginRecord[]): CustomPluginRecord[] {
    const db = this.load();
    db.plugins = plugins.sort((a, b) => a.priority - b.priority);
    this.save();
    return db.plugins;
  }

  setPodcastFeeds(feeds: PodcastFeedItem[]): PodcastFeedItem[] {
    const db = this.load();
    db.podcastFeeds = feeds;
    this.save();
    return db.podcastFeeds;
  }
}

export const localStore = new LocalStore();
