import { preferences } from '@kit.ArkData';
import { common } from '@kit.AbilityKit';
import {
  AppSettings,
  BilingualSubtitleLine,
  PodcastFeed,
  TrackItem,
  UserPlaylist,
} from '../model/Types';

const STORE_NAME = 'onkyo_unit01_prefs_v1';
const KEY_SETTINGS = 'settings_json';
const KEY_PLAYLISTS = 'playlists_json';
const KEY_FAVORITES = 'favorites_json';
const KEY_PODCAST_FEEDS = 'podcast_feeds_json';
const KEY_TRANSCRIPT_PREFIX = 'transcript_';

export const DEFAULT_SETTINGS: AppSettings = {
  themeId: 'eva01',
  repeatMode: 'queue',
  mscdSiteUrl: 'https://mscdownload.pages.dev/',
  mscdMetingBaseUrl: 'https://api.qijieya.cn/meting/',
  mscdNeteaseBaseUrl: 'https://zm.wwoyun.cn/',
  mscdQuality: 320,
  asrApiKey: '',
  asrBaseUrl: 'https://api.groq.com/openai/v1',
  asrModel: 'whisper-large-v3-turbo',
  subtitleDisplayMode: 'bilingual',
  playbackRate: 1.0,
  autoCheckUpdate: true,
};

export class StorageService {
  private static instance: StorageService | null = null;
  private prefs: preferences.Preferences | null = null;

  static getInstance(): StorageService {
    if (!StorageService.instance) {
      StorageService.instance = new StorageService();
    }
    return StorageService.instance;
  }

  init(context: common.UIAbilityContext): void {
    try {
      this.prefs = preferences.getPreferencesSync(context, { name: STORE_NAME });
    } catch {
      this.prefs = null;
    }
  }

  private getString(key: string): string {
    if (!this.prefs) {
      return '';
    }
    try {
      const val = this.prefs.getSync(key, '');
      return typeof val === 'string' ? val : '';
    } catch {
      return '';
    }
  }

  private putString(key: string, value: string): void {
    if (!this.prefs) {
      return;
    }
    try {
      this.prefs.putSync(key, value);
      this.prefs.flushSync();
    } catch {
      // Ignore storage write error
    }
  }

  loadSettings(): AppSettings {
    const raw = this.getString(KEY_SETTINGS);
    if (!raw) {
      return {
        themeId: DEFAULT_SETTINGS.themeId,
        repeatMode: DEFAULT_SETTINGS.repeatMode,
        mscdSiteUrl: DEFAULT_SETTINGS.mscdSiteUrl,
        mscdMetingBaseUrl: DEFAULT_SETTINGS.mscdMetingBaseUrl,
        mscdNeteaseBaseUrl: DEFAULT_SETTINGS.mscdNeteaseBaseUrl,
        mscdQuality: DEFAULT_SETTINGS.mscdQuality,
        asrApiKey: DEFAULT_SETTINGS.asrApiKey,
        asrBaseUrl: DEFAULT_SETTINGS.asrBaseUrl,
        asrModel: DEFAULT_SETTINGS.asrModel,
        subtitleDisplayMode: DEFAULT_SETTINGS.subtitleDisplayMode,
        playbackRate: DEFAULT_SETTINGS.playbackRate,
        autoCheckUpdate: DEFAULT_SETTINGS.autoCheckUpdate,
      };
    }
    try {
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      return {
        themeId: parsed.themeId ?? DEFAULT_SETTINGS.themeId,
        repeatMode: parsed.repeatMode ?? DEFAULT_SETTINGS.repeatMode,
        mscdSiteUrl: parsed.mscdSiteUrl ?? DEFAULT_SETTINGS.mscdSiteUrl,
        mscdMetingBaseUrl: parsed.mscdMetingBaseUrl ?? DEFAULT_SETTINGS.mscdMetingBaseUrl,
        mscdNeteaseBaseUrl: parsed.mscdNeteaseBaseUrl ?? DEFAULT_SETTINGS.mscdNeteaseBaseUrl,
        mscdQuality: parsed.mscdQuality ?? DEFAULT_SETTINGS.mscdQuality,
        asrApiKey: parsed.asrApiKey ?? DEFAULT_SETTINGS.asrApiKey,
        asrBaseUrl: parsed.asrBaseUrl ?? DEFAULT_SETTINGS.asrBaseUrl,
        asrModel: parsed.asrModel ?? DEFAULT_SETTINGS.asrModel,
        subtitleDisplayMode: parsed.subtitleDisplayMode ?? DEFAULT_SETTINGS.subtitleDisplayMode,
        playbackRate: parsed.playbackRate ?? DEFAULT_SETTINGS.playbackRate,
        autoCheckUpdate:
          parsed.autoCheckUpdate !== undefined
            ? parsed.autoCheckUpdate
            : DEFAULT_SETTINGS.autoCheckUpdate,
      };
    } catch {
      return DEFAULT_SETTINGS;
    }
  }

  saveSettings(settings: AppSettings): void {
    this.putString(KEY_SETTINGS, JSON.stringify(settings));
  }

  loadPlaylists(): UserPlaylist[] {
    const raw = this.getString(KEY_PLAYLISTS);
    if (!raw) {
      return [];
    }
    try {
      const parsed = JSON.parse(raw) as UserPlaylist[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  savePlaylists(playlists: UserPlaylist[]): void {
    this.putString(KEY_PLAYLISTS, JSON.stringify(playlists));
  }

  loadFavorites(): TrackItem[] {
    const raw = this.getString(KEY_FAVORITES);
    if (!raw) {
      return [];
    }
    try {
      const parsed = JSON.parse(raw) as TrackItem[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  saveFavorites(favorites: TrackItem[]): void {
    this.putString(KEY_FAVORITES, JSON.stringify(favorites));
  }

  loadPodcastFeeds(defaults: PodcastFeed[]): PodcastFeed[] {
    const raw = this.getString(KEY_PODCAST_FEEDS);
    if (!raw) {
      return defaults.slice();
    }
    try {
      const parsed = JSON.parse(raw) as PodcastFeed[];
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : defaults.slice();
    } catch {
      return defaults.slice();
    }
  }

  savePodcastFeeds(feeds: PodcastFeed[]): void {
    this.putString(KEY_PODCAST_FEEDS, JSON.stringify(feeds));
  }

  loadTranscript(episodeId: string): BilingualSubtitleLine[] {
    const raw = this.getString(KEY_TRANSCRIPT_PREFIX + episodeId);
    if (!raw) {
      return [];
    }
    try {
      const parsed = JSON.parse(raw) as BilingualSubtitleLine[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  saveTranscript(episodeId: string, lines: BilingualSubtitleLine[]): void {
    this.putString(KEY_TRANSCRIPT_PREFIX + episodeId, JSON.stringify(lines));
  }
}
