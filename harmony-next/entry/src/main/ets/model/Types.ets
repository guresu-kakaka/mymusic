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
}

export interface RawImportTrack {
  title: string;
  artist: string;
  album: string;
  durationMs: number;
}

export interface LyricLine {
  timeMs: number;
  text: string;
}

export interface BilingualSubtitleLine {
  timeMs: number;
  original: string;
  translated: string;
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
  repeatMode: RepeatMode;
  mscdSiteUrl: string;
  mscdMetingBaseUrl: string;
  mscdNeteaseBaseUrl: string;
  mscdQuality: number; // 128 | 192 | 320 | 2000
  asrApiKey: string;
  asrBaseUrl: string;
  asrModel: string;
  subtitleDisplayMode: SubtitleDisplayMode;
  playbackRate: number;
  autoCheckUpdate: boolean;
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
