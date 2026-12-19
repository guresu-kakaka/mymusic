import { i18n } from '../service/I18n';
import { preferences } from '@kit.ArkData';
import { common } from '@kit.AbilityKit';
import {
  AppSettings,
  BilingualSubtitleLine,
  CachedTrack,
  DailyRecommendation,
  PodcastFeed,
  PlaylistPlatform,
  PlaylistTrackRow,
  RecentPlaylistEntry,
  PluginRecord,
  TasteSignal,
  TrackItem,
  ThemeId,
  UserPlaylist,
} from '../model/Types';
import { getThemeById } from '../theme/Themes';

const STORE_NAME = 'onkyo_unit01_prefs_v1';
const KEY_SETTINGS = 'settings_json';
const KEY_PLAYLISTS = 'playlists_json';
const KEY_RECENT_PLAYLISTS = 'recent_playlists_json';
const KEY_FAVORITES = 'favorites_json';
const KEY_PODCAST_FEEDS = 'podcast_feeds_json';
const KEY_HISTORY = 'play_history_json';
const KEY_SEARCH_HISTORY = 'search_history_json';
const KEY_CACHED_TRACKS = 'cached_tracks_json';
const KEY_TRANSCRIPT_PREFIX = 'transcript_';
const KEY_TASTE_SIGNALS = 'taste_signals_json';
const KEY_RECOMMEND_PREFIX = 'recommend_daily_';
const KEY_MIGRATION_VERSION = 'migration_version_v1';
const KEY_PLUGINS = 'plugin_records_json';

// 旧版本落盘的宽松结构：字段可能缺失，歌单 items 甚至可能直接是 TrackItem[]。
interface StoredTrack {
  id?: string;
  pluginId?: string;
  title?: string;
  artist?: string;
  album?: string;
  durationMs?: number;
  coverUrl?: string;
  audioUrl?: string;
  language?: string;
  description?: string;
  transcriptUrl?: string;
}

interface StoredPlaylistRow {
  rowId?: string;
  rawTitle?: string;
  rawArtist?: string;
  rawDurationMs?: number;
  matchStatus?: string;
  track?: StoredTrack | null;
  // 旧版歌单直接存 TrackItem 时的字段。
  id?: string;
  title?: string;
  artist?: string;
  album?: string;
  durationMs?: number;
  coverUrl?: string;
  audioUrl?: string;
  pluginId?: string;
}

interface StoredPlaylist {
  id?: string;
  name?: string;
  description?: string;
  coverUrl?: string;
  originPlatform?: string;
  originId?: string;
  originUrl?: string;
  createdAt?: number;
  favorite?: boolean;
  items?: StoredPlaylistRow[];
}

export const DEFAULT_SETTINGS: AppSettings = {
  themeId: 'eva01',
  followSystemDark: false,
  lightThemeId: 'ivoryGold',
  darkThemeId: 'eva01',
  repeatMode: 'queue',
  mscdSiteUrl: 'https://mscdownload.pages.dev/',
  mscdMetingBaseUrl: 'https://api.qijieya.cn/meting/',
  mscdNeteaseBaseUrl: 'https://zm.wwoyun.cn/',
  mscdQuality: 320,
  asrApiKey: '',
  asrBaseUrl: 'https://api.groq.com/openai/v1',
  asrModel: 'whisper-large-v3-turbo',
  asrProvider: 'groq',
  translateProvider: 'mymemory',
  translateApiKey: '',
  translateBaseUrl: '',
  translateModel: '',
  subtitleDisplayMode: 'bilingual',
  playbackRate: 1.0,
  autoCheckUpdate: true,
  podcastIndexApiKey: '',
  podcastIndexApiSecret: '',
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

  // 歌单封面地址规整：在线链接原样；私有目录落盘的绝对路径补 file://；
  // 旧相册临时 URI（file://media/…、dataability://）授权失效，返回空串由上层走拼贴/占位。
  static normalizePlaylistCover(raw: string): string {
    if (!raw) {
      return '';
    }
    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      return raw;
    }
    if (raw.startsWith('dataability://')) {
      return '';
    }
    if (raw.startsWith('file://')) {
      if (raw.startsWith('file://media/')) {
        return '';
      }
      return raw;
    }
    if (raw.startsWith('/')) {
      return `file://${raw}`;
    }
    return '';
  }

  init(context: common.UIAbilityContext): void {
    try {
      this.prefs = preferences.getPreferencesSync(context, { name: STORE_NAME });
    } catch {
      this.prefs = null;
    }
    this.runMigrations();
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
        followSystemDark: DEFAULT_SETTINGS.followSystemDark,
        lightThemeId: DEFAULT_SETTINGS.lightThemeId,
        darkThemeId: DEFAULT_SETTINGS.darkThemeId,
        repeatMode: DEFAULT_SETTINGS.repeatMode,
        mscdSiteUrl: DEFAULT_SETTINGS.mscdSiteUrl,
        mscdMetingBaseUrl: DEFAULT_SETTINGS.mscdMetingBaseUrl,
        mscdNeteaseBaseUrl: DEFAULT_SETTINGS.mscdNeteaseBaseUrl,
        mscdQuality: DEFAULT_SETTINGS.mscdQuality,
        asrApiKey: DEFAULT_SETTINGS.asrApiKey,
        asrBaseUrl: DEFAULT_SETTINGS.asrBaseUrl,
        asrModel: DEFAULT_SETTINGS.asrModel,
        asrProvider: DEFAULT_SETTINGS.asrProvider,
        translateProvider: DEFAULT_SETTINGS.translateProvider,
        translateApiKey: DEFAULT_SETTINGS.translateApiKey,
        translateBaseUrl: DEFAULT_SETTINGS.translateBaseUrl,
        translateModel: DEFAULT_SETTINGS.translateModel,
        subtitleDisplayMode: DEFAULT_SETTINGS.subtitleDisplayMode,
        playbackRate: DEFAULT_SETTINGS.playbackRate,
        autoCheckUpdate: DEFAULT_SETTINGS.autoCheckUpdate,
        podcastIndexApiKey: DEFAULT_SETTINGS.podcastIndexApiKey,
        podcastIndexApiSecret: DEFAULT_SETTINGS.podcastIndexApiSecret,
      };
    }
    try {
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      const baseThemeId: ThemeId = parsed.themeId ?? DEFAULT_SETTINGS.themeId;
      const baseIsDark: boolean = getThemeById(baseThemeId).isDark;
      // 旧版本只有单一 themeId：按其深浅归入对应偏好，另一深浅给默认主题。
      const fallbackLight: ThemeId = baseIsDark ? 'ivoryGold' : baseThemeId;
      const fallbackDark: ThemeId = baseIsDark ? baseThemeId : 'eva01';
      return {
        themeId: baseThemeId,
        followSystemDark: parsed.followSystemDark ?? DEFAULT_SETTINGS.followSystemDark,
        lightThemeId: parsed.lightThemeId ?? fallbackLight,
        darkThemeId: parsed.darkThemeId ?? fallbackDark,
        repeatMode: parsed.repeatMode ?? DEFAULT_SETTINGS.repeatMode,
        mscdSiteUrl: parsed.mscdSiteUrl ?? DEFAULT_SETTINGS.mscdSiteUrl,
        mscdMetingBaseUrl: parsed.mscdMetingBaseUrl ?? DEFAULT_SETTINGS.mscdMetingBaseUrl,
        mscdNeteaseBaseUrl: parsed.mscdNeteaseBaseUrl ?? DEFAULT_SETTINGS.mscdNeteaseBaseUrl,
        mscdQuality: parsed.mscdQuality ?? DEFAULT_SETTINGS.mscdQuality,
        asrApiKey: parsed.asrApiKey ?? DEFAULT_SETTINGS.asrApiKey,
        asrBaseUrl: parsed.asrBaseUrl ?? DEFAULT_SETTINGS.asrBaseUrl,
        asrModel: parsed.asrModel ?? DEFAULT_SETTINGS.asrModel,
        asrProvider: parsed.asrProvider ?? DEFAULT_SETTINGS.asrProvider,
        translateProvider: parsed.translateProvider ?? DEFAULT_SETTINGS.translateProvider,
        translateApiKey: parsed.translateApiKey ?? DEFAULT_SETTINGS.translateApiKey,
        translateBaseUrl: parsed.translateBaseUrl ?? DEFAULT_SETTINGS.translateBaseUrl,
        translateModel: parsed.translateModel ?? DEFAULT_SETTINGS.translateModel,
        subtitleDisplayMode: parsed.subtitleDisplayMode ?? DEFAULT_SETTINGS.subtitleDisplayMode,
        playbackRate: parsed.playbackRate ?? DEFAULT_SETTINGS.playbackRate,
        autoCheckUpdate:
          parsed.autoCheckUpdate !== undefined
            ? parsed.autoCheckUpdate
            : DEFAULT_SETTINGS.autoCheckUpdate,
        podcastIndexApiKey: parsed.podcastIndexApiKey ?? DEFAULT_SETTINGS.podcastIndexApiKey,
        podcastIndexApiSecret:
          parsed.podcastIndexApiSecret ?? DEFAULT_SETTINGS.podcastIndexApiSecret,
      };
    } catch {
      return DEFAULT_SETTINGS;
    }
  }

  saveSettings(settings: AppSettings): void {
    this.putString(KEY_SETTINGS, JSON.stringify(settings));
  }

  loadPluginRecords(): PluginRecord[] {
    const raw = this.getString(KEY_PLUGINS);
    if (!raw) {
      return [];
    }
    try {
      const parsed = JSON.parse(raw) as PluginRecord[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  savePluginRecords(records: PluginRecord[]): void {
    this.putString(KEY_PLUGINS, JSON.stringify(records));
  }

  loadPlaylists(): UserPlaylist[] {
    const raw = this.getString(KEY_PLAYLISTS);
    if (!raw) {
      return [];
    }
    try {
      const parsed = JSON.parse(raw) as StoredPlaylist[];
      if (!Array.isArray(parsed)) {
        return [];
      }
      const out: UserPlaylist[] = [];
      for (let i = 0; i < parsed.length; i++) {
        const pl = this.migratePlaylist(parsed[i]);
        if (pl) {
          out.push(pl);
        }
      }
      return out;
    } catch {
      return [];
    }
  }

  savePlaylists(playlists: UserPlaylist[]): void {
    this.putString(KEY_PLAYLISTS, JSON.stringify(playlists));
  }

  loadRecentPlaylists(): RecentPlaylistEntry[] {
    const raw = this.getString(KEY_RECENT_PLAYLISTS);
    if (!raw) {
      return [];
    }
    try {
      const parsed = JSON.parse(raw) as RecentPlaylistEntry[];
      if (!Array.isArray(parsed)) {
        return [];
      }
      return parsed.slice(0, 5);
    } catch {
      return [];
    }
  }

  saveRecentPlaylists(list: RecentPlaylistEntry[]): void {
    this.putString(KEY_RECENT_PLAYLISTS, JSON.stringify(list.slice(0, 5)));
  }

  loadFavorites(): TrackItem[] {
    const raw = this.getString(KEY_FAVORITES);
    if (!raw) {
      return [];
    }
    try {
      const parsed = JSON.parse(raw) as StoredTrack[];
      if (!Array.isArray(parsed)) {
        return [];
      }
      const out: TrackItem[] = [];
      for (let i = 0; i < parsed.length; i++) {
        const t = this.normalizeTrack(parsed[i]);
        if (t) {
          out.push(t);
        }
      }
      return out;
    } catch {
      return [];
    }
  }

  saveFavorites(favorites: TrackItem[]): void {
    this.putString(KEY_FAVORITES, JSON.stringify(favorites));
  }

  loadHistory(): TrackItem[] {
    const raw = this.getString(KEY_HISTORY);
    if (!raw) {
      return [];
    }
    try {
      const parsed = JSON.parse(raw) as StoredTrack[];
      if (!Array.isArray(parsed)) {
        return [];
      }
      const out: TrackItem[] = [];
      for (let i = 0; i < parsed.length; i++) {
        const t = this.normalizeTrack(parsed[i]);
        if (t) {
          out.push(t);
        }
      }
      return out;
    } catch {
      return [];
    }
  }

  saveHistory(history: TrackItem[]): void {
    this.putString(KEY_HISTORY, JSON.stringify(history.slice(0, 30)));
  }

  // 补全旧版本缺失的 TrackItem 字段，并过滤无标题的脏数据。
  private normalizeTrack(raw: StoredTrack): TrackItem | null {
    if (!raw || !raw.title) {
      return null;
    }
    const title = raw.title;
    const artist = raw.artist || i18n.str($r('app.string.common_016'));
    const id = raw.id || `legacy_${title}_${artist}`;
    return {
      id: id,
      pluginId: raw.pluginId || 'builtin_mscd',
      title: title,
      artist: artist,
      album: raw.album || '',
      durationMs: typeof raw.durationMs === 'number' ? raw.durationMs : 0,
      coverUrl: raw.coverUrl || '',
      audioUrl: raw.audioUrl || '',
      description: raw.description,
      transcriptUrl: raw.transcriptUrl,
    };
  }

  // 旧版歌单 items 可能直接是 TrackItem[]，统一转换为 PlaylistTrackRow[]。
  private migratePlaylist(raw: StoredPlaylist): UserPlaylist | null {
    if (!raw || !raw.name) {
      return null;
    }
    const items: PlaylistTrackRow[] = [];
    const sourceItems = Array.isArray(raw.items) ? raw.items : [];
    for (let i = 0; i < sourceItems.length; i++) {
      const it = sourceItems[i];
      if (!it) {
        continue;
      }
      if (!it.rawTitle && it.title) {
        // 旧格式：元素本身就是歌曲。显式构造 StoredTrack（ArkTS 不支持结构化类型直接传参）。
        const legacy: StoredTrack = {
          id: it.id,
          pluginId: it.pluginId,
          title: it.title,
          artist: it.artist,
          album: it.album,
          durationMs: it.durationMs,
          coverUrl: it.coverUrl,
          audioUrl: it.audioUrl,
        };
        const track = this.normalizeTrack(legacy);
        items.push({
          rowId: it.rowId || `legacy_row_${it.id || it.title || i}`,
          rawTitle: it.title,
          rawArtist: it.artist || '',
          rawDurationMs: typeof it.durationMs === 'number' ? it.durationMs : 0,
          matchStatus: 'matched',
          track: track,
        });
      } else if (it.rawTitle) {
        const track = it.track ? this.normalizeTrack(it.track) : null;
        let status: 'matched' | 'manual' | 'unmatched' = track ? 'matched' : 'unmatched';
        if (it.matchStatus === 'matched' || it.matchStatus === 'manual' || it.matchStatus === 'unmatched') {
          status = it.matchStatus;
        }
        items.push({
          rowId: it.rowId || `row_${i}_${it.rawTitle}`,
          rawTitle: it.rawTitle,
          rawArtist: it.rawArtist || '',
          rawDurationMs: typeof it.rawDurationMs === 'number' ? it.rawDurationMs : 0,
          matchStatus: status,
          track: track,
        });
      }
    }

    const platforms: PlaylistPlatform[] = ['local', 'netease', 'apple', 'qq', 'kugou'];
    let platform: PlaylistPlatform = 'local';
    if (raw.originPlatform && platforms.indexOf(raw.originPlatform as PlaylistPlatform) >= 0) {
      platform = raw.originPlatform as PlaylistPlatform;
    }

    return {
      id: raw.id || `legacy_pl_${raw.name}_${raw.createdAt || 0}`,
      name: raw.name,
      description: raw.description || '',
      coverUrl: raw.coverUrl || '',
      originPlatform: platform,
      originId: raw.originId || '',
      originUrl: raw.originUrl || '',
      createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
      favorite: raw.favorite !== false,
      items: items,
    };
  }

  private migrateTrackListKey(key: string): void {
    const raw = this.getString(key);
    if (!raw) {
      return;
    }
    try {
      const parsed = JSON.parse(raw) as StoredTrack[];
      if (!Array.isArray(parsed)) {
        return;
      }
      const out: TrackItem[] = [];
      for (let i = 0; i < parsed.length; i++) {
        const t = this.normalizeTrack(parsed[i]);
        if (t) {
          out.push(t);
        }
      }
      this.putString(key, JSON.stringify(out));
    } catch {
      // 数据损坏时保持原样，避免覆盖用户数据。
    }
  }

  // 启动时执行一次性结构迁移并写入版本号。
  private runMigrations(): void {
    if (!this.prefs) {
      return;
    }
    let version = 0;
    const v = this.getString(KEY_MIGRATION_VERSION);
    if (v) {
      const n = Number(v);
      if (!Number.isNaN(n)) {
        version = n;
      }
    }
    if (version >= 2) {
      return;
    }
    this.migrateTrackListKey(KEY_FAVORITES);
    this.migrateTrackListKey(KEY_HISTORY);
    const plRaw = this.getString(KEY_PLAYLISTS);
    if (plRaw) {
      try {
        const parsed = JSON.parse(plRaw) as StoredPlaylist[];
        if (Array.isArray(parsed)) {
          const out: UserPlaylist[] = [];
          for (let i = 0; i < parsed.length; i++) {
            const pl = this.migratePlaylist(parsed[i]);
            if (pl) {
              out.push(pl);
            }
          }
          this.putString(KEY_PLAYLISTS, JSON.stringify(out));
        }
      } catch {
        // 歌单损坏时不覆盖。
      }
    }
    this.putString(KEY_MIGRATION_VERSION, '2');
  }

  loadSearchHistory(): string[] {
    const raw = this.getString(KEY_SEARCH_HISTORY);
    if (!raw) {
      return [];
    }
    try {
      const parsed = JSON.parse(raw) as string[];
      return Array.isArray(parsed) ? parsed.filter((h) => typeof h === 'string') : [];
    } catch {
      return [];
    }
  }

  saveSearchHistory(history: string[]): void {
    this.putString(KEY_SEARCH_HISTORY, JSON.stringify(history.slice(0, 15)));
  }

  loadCachedTracks(): CachedTrack[] {
    const raw = this.getString(KEY_CACHED_TRACKS);
    if (!raw) {
      return [];
    }
    try {
      const parsed = JSON.parse(raw) as CachedTrack[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  saveCachedTracks(tracks: CachedTrack[]): void {
    this.putString(KEY_CACHED_TRACKS, JSON.stringify(tracks));
  }

  upsertCachedTrack(record: CachedTrack): void {
    const list = this.loadCachedTracks().filter((t) => t.id !== record.id);
    list.unshift(record);
    this.saveCachedTracks(list);
  }

  removeCachedTrack(id: string): void {
    this.saveCachedTracks(this.loadCachedTracks().filter((t) => t.id !== id));
  }

  clearCachedTracks(): void {
    this.saveCachedTracks([]);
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

  loadTasteSignals(): TasteSignal[] {
    const raw = this.getString(KEY_TASTE_SIGNALS);
    if (!raw) {
      return [];
    }
    try {
      const parsed = JSON.parse(raw) as TasteSignal[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  saveTasteSignals(signals: TasteSignal[]): void {
    // 仅保留最近 500 条聚合信号，避免长期膨胀。
    const sorted = signals.slice().sort((a, b) => b.lastPlayAt - a.lastPlayAt).slice(0, 500);
    this.putString(KEY_TASTE_SIGNALS, JSON.stringify(sorted));
  }

  loadDailyRecommendations(dateKey: string): DailyRecommendation[] {
    const raw = this.getString(KEY_RECOMMEND_PREFIX + dateKey);
    if (!raw) {
      return [];
    }
    try {
      const parsed = JSON.parse(raw) as DailyRecommendation[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  saveDailyRecommendations(dateKey: string, items: DailyRecommendation[]): void {
    this.putString(KEY_RECOMMEND_PREFIX + dateKey, JSON.stringify(items));
  }
}
