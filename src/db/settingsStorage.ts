import { AppSettings } from '@/types';

export const DEFAULT_SETTINGS: AppSettings = {
  themeId: 'eva01',
  repeatMode: 'queue',
  lastFmApiKey: '',
  cacheLimitMb: 512,
  mascotVisible: false,
  mascotMotionEnabled: true,
  mascotDockSide: 'right',
  mscdSiteUrl: 'https://mscdownload.pages.dev/',
  mscdMetingBaseUrl: 'https://api.qijieya.cn/meting/',
  mscdNeteaseBaseUrl: 'https://zm.wwoyun.cn/',
  mscdQuality: 320,
  desktopLyricsEnabled: false,
  desktopLyricsLocked: false,
  podcastIndexApiKey: '',
  podcastIndexApiSecret: '',
  asrProvider: 'groq',
  asrApiKey: '',
  asrBaseUrl: 'https://api.groq.com/openai/v1',
  asrModel: 'whisper-large-v3-turbo',
  subtitleDisplayMode: 'bilingual',
  playbackRate: 1.0,
  autoCheckUpdate: true,
  glassEffectEnabled: true,
  glassTransparency: 62,
  appLanguage: 'zh',
};

interface KVStore {
  getString(key: string): string | undefined;
  set(key: string, value: string): void;
}

const memoryFallback = new Map<string, string>();
let kvStore: KVStore | null = null;

function getStore(): KVStore {
  if (kvStore) return kvStore;
  try {
    // Use expo-sqlite synchronous KV table for zero-NDK Android/iOS compatibility
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const SQLite = require('expo-sqlite') as {
      openDatabaseSync?: (name: string) => {
        execSync: (sql: string) => void;
        getFirstSync: <T>(sql: string, params?: unknown[]) => T | null;
        runSync: (sql: string, params?: unknown[]) => void;
      };
    };
    if (typeof SQLite.openDatabaseSync === 'function') {
      const db = SQLite.openDatabaseSync('prts_kv_settings.db');
      db.execSync(
        'CREATE TABLE IF NOT EXISTS kv_store (key TEXT PRIMARY KEY, value TEXT NOT NULL);'
      );
      kvStore = {
        getString: (k) => {
          const row = db.getFirstSync<{ value: string }>(
            'SELECT value FROM kv_store WHERE key = ?',
            [k]
          );
          return row?.value;
        },
        set: (k, v) => {
          db.runSync(
            'INSERT INTO kv_store (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
            [k, v]
          );
        },
      };
      return kvStore;
    }
  } catch {
    // Fall through to in-memory fallback (e.g. Jest unit tests)
  }
  kvStore = {
    getString: (k) => memoryFallback.get(k),
    set: (k, v) => {
      memoryFallback.set(k, v);
    },
  };
  return kvStore;
}

const SETTINGS_KEY = 'app_settings_v1';
const SEARCH_HISTORY_KEY = 'search_history_v1';

export function loadSettings(): AppSettings {
  const raw = getStore().getString(SETTINGS_KEY);
  if (!raw) {
    setFlag('restore_original_ui_v1');
    return { ...DEFAULT_SETTINGS };
  }
  try {
    const merged: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...(JSON.parse(raw) as Partial<AppSettings>),
    };
    if (!hasFlag('restore_original_ui_v1')) {
      setFlag('restore_original_ui_v1');
      if (merged.themeId === 'endfieldLight' && hasFlag('endfield_default_v1')) {
        const restored: AppSettings = { ...merged, themeId: 'eva01' };
        getStore().set(SETTINGS_KEY, JSON.stringify(restored));
        return restored;
      }
    }
    return merged;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(partial: Partial<AppSettings>): AppSettings {
  const merged = { ...loadSettings(), ...partial };
  getStore().set(SETTINGS_KEY, JSON.stringify(merged));
  return merged;
}

export function loadSearchHistory(): string[] {
  const raw = getStore().getString(SEARCH_HISTORY_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 15)
      : [];
  } catch {
    return [];
  }
}

export function pushSearchHistory(query: string): string[] {
  const clean = query.trim();
  if (!clean) return loadSearchHistory();
  const next = [clean, ...loadSearchHistory().filter((q) => q !== clean)].slice(0, 15);
  getStore().set(SEARCH_HISTORY_KEY, JSON.stringify(next));
  return next;
}

export function clearSearchHistory(): void {
  getStore().set(SEARCH_HISTORY_KEY, JSON.stringify([]));
}

export function hasFlag(key: string): boolean {
  return getStore().getString(`flag_${key}`) === '1';
}

export function setFlag(key: string): void {
  getStore().set(`flag_${key}`, '1');
}

const LAST_UPDATE_CHECK_DATE_KEY = 'app_last_update_check_date_v1';
const IGNORED_UPDATE_VERSION_KEY = 'app_ignored_update_version_v1';

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLastUpdateCheckDate(): string {
  return getStore().getString(LAST_UPDATE_CHECK_DATE_KEY) ?? '';
}

export function setLastUpdateCheckDate(dateKey: string): void {
  getStore().set(LAST_UPDATE_CHECK_DATE_KEY, dateKey);
}

export function getIgnoredUpdateVersion(): string {
  return getStore().getString(IGNORED_UPDATE_VERSION_KEY) ?? '';
}

export function setIgnoredUpdateVersion(version: string): void {
  getStore().set(IGNORED_UPDATE_VERSION_KEY, version.trim());
}
