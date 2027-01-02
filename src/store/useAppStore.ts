import { create } from 'zustand';
import { Alert, Platform } from 'react-native';
import TrackPlayer from 'react-native-track-player';
import {
  AppSettings,
  BilingualSubtitleLine,
  LocalTrack,
  LyricLine,
  MascotContextEvent,
  Playlist,
  PodcastTranscriptRecord,
  RecommendationItem,
  RepeatMode,
  SubtitleDisplayMode,
  TrackMeta,
} from '@/types';
import {
  localTrackToMeta,
  PlaylistRepo,
  RecommendationRepo,
  TrackRepo,
} from '@/db/repositories';
import { PodcastRepo } from '@/db/podcastRepo';
import {
  getIgnoredUpdateVersion,
  getLastUpdateCheckDate,
  getLocalDateKey,
  loadSearchHistory,
  loadSettings,
  pushSearchHistory,
  saveSettings,
  setIgnoredUpdateVersion,
  setLastUpdateCheckDate,
} from '@/db/settingsStorage';
import {
  ApkDownloadProgress,
  AppUpdateCheckResult,
  checkAppUpdate,
  downloadAndInstallAndroidApk,
  isInAppApkInstallSupported,
  triggerInstallLocalApk,
} from '@/services/updater/appUpdater';
import { ManagedPlugin, PluginManager } from '@/plugins/manager';
import {
  createInitialMascotState,
  MascotState,
  transitionMascotState,
} from '@/mascot/fsm';
import { AKColors } from '@/theme/tokens';
import {
  cacheTrackOffline,
  extractCoverAccentColor,
  loadLyricsForTrack,
  recordTrackHistory,
  resolveAndPlayTrack,
  syncNativeRepeatMode,
  syncPlaybackRate,
  tryRecoverPlaybackError,
} from '@/services/player/playerController';
import { findActiveLyricIndex } from '@/services/player/lrcParser';
import { DesktopLyricsBridge } from '@/services/player/desktopLyrics';
import {
  generateBilingualPodcastTranscript,
  getPodcastTranscriptCacheKey,
} from '@/services/podcast/podcastTranslator';

/**
 * True uniform random index selector (excludes current index when length > 1).
 */
export function pickTrueRandomIndex(length: number, currentIndex: number): number {
  if (length <= 1) return 0;
  let rand = Math.random();
  // Prefer WebCrypto / Hermes crypto random bytes when available
  try {
    const g = globalThis as { crypto?: { getRandomValues?: (arr: Uint32Array) => void } };
    if (g.crypto?.getRandomValues) {
      const arr = new Uint32Array(1);
      g.crypto.getRandomValues(arr);
      rand = arr[0] / 0x100000000;
    }
  } catch {
    // Fallback to Math.random()
  }
  const candidate = Math.floor(rand * (length - 1));
  return candidate >= currentIndex ? candidate + 1 : candidate;
}

let lastPushedDesktopKey = '';
let playRequestSeq = 0;
let mobilePrefetchTimer: ReturnType<typeof setTimeout> | null = null;

function metaToOptimisticLocalTrack(meta: TrackMeta): LocalTrack {
  return {
    id: `${meta.pluginId}:${meta.id}`,
    pluginId: meta.pluginId,
    externalId: meta.id,
    title: meta.title,
    artist: meta.artist,
    album: meta.album ?? null,
    durationMs: meta.durationMs ?? 0,
    coverUrl: meta.coverUrl ?? null,
    extraJson: meta.extra ? JSON.stringify(meta.extra) : null,
    cachedPath: null,
    cacheSize: 0,
    isFavorite: false,
    createdAt: Date.now(),
  };
}

function findActiveBilingualIndex(
  lines: BilingualSubtitleLine[],
  positionMs: number
): number {
  if (lines.length === 0) return -1;
  let active = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].timeMs <= positionMs + 250) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

function syncDesktopLyricsDisplay(
  enabled: boolean,
  track: LocalTrack | null,
  lyrics: LyricLine[],
  positionMs: number,
  bilingualSubtitles?: BilingualSubtitleLine[]
): void {
  if (!enabled || !DesktopLyricsBridge.isSupported()) return;
  if (!track) {
    const key = 'EMPTY';
    if (key !== lastPushedDesktopKey) {
      lastPushedDesktopKey = key;
      DesktopLyricsBridge.updateLyric('等待播放歌曲...', '', '桌面歌词');
    }
    return;
  }
  const title = `${track.title} - ${track.artist}`;
  if (bilingualSubtitles && bilingualSubtitles.length > 0) {
    const activeIdx = findActiveBilingualIndex(bilingualSubtitles, positionMs);
    const cur = bilingualSubtitles[Math.max(0, activeIdx)];
    const key = `POD|${track.id}|${activeIdx}|${cur.original}`;
    if (key !== lastPushedDesktopKey) {
      lastPushedDesktopKey = key;
      DesktopLyricsBridge.updateLyric(cur.original, cur.translated, title);
    }
    return;
  }
  if (lyrics.length === 0) {
    const key = `NOLRC|${track.id}`;
    if (key !== lastPushedDesktopKey) {
      lastPushedDesktopKey = key;
      DesktopLyricsBridge.updateLyric(track.title, track.artist, '暂无同步歌词');
    }
    return;
  }
  const activeIdx = findActiveLyricIndex(lyrics, positionMs);
  const currentLine =
    activeIdx >= 0 ? lyrics[activeIdx].text : lyrics[0]?.text ?? track.title;
  const nextLine =
    activeIdx >= 0 && activeIdx + 1 < lyrics.length
      ? lyrics[activeIdx + 1].text
      : '';
  const key = `${track.id}|${activeIdx}|${currentLine}|${nextLine}`;
  if (key !== lastPushedDesktopKey) {
    lastPushedDesktopKey = key;
    DesktopLyricsBridge.updateLyric(currentLine, nextLine, title);
  }
}

interface AppStoreState {
  ready: boolean;
  settings: AppSettings;
  plugins: ManagedPlugin[];
  playlists: Playlist[];
  favorites: LocalTrack[];
  cachedTracks: LocalTrack[];
  recommendations: RecommendationItem[];
  searchHistory: string[];
  pendingSearchQuery: string | null;

  // Player state
  queue: LocalTrack[];
  queueIndex: number;
  shuffleHistory: number[];
  currentTrack: LocalTrack | null;
  isPlaying: boolean;
  isLoadingTrack: boolean;
  positionMs: number;
  durationMs: number;
  lyrics: LyricLine[];
  bilingualSubtitles: BilingualSubtitleLine[];
  podcastTranscriptKind: PodcastTranscriptRecord['sourceKind'] | null;
  translatingPodcast: boolean;
  translateStatusText: string | null;
  accentColor: string;
  playerModalVisible: boolean;
  queueDrawerVisible: boolean;
  themePickerVisible: boolean;
  statusBanner: string | null;

  // Global App Update state (shared across startup daily check & Settings)
  updateModalVisible: boolean;
  availableUpdate: AppUpdateCheckResult | null;
  checkingAppUpdate: boolean;
  downloadingUpdate: boolean;
  downloadProgress: ApkDownloadProgress | null;
  downloadedApkUri: string | null;
  updateInstallNeedsPermission: boolean;
  updateError: string | null;

  // Mascot state
  mascot: MascotState;
  mascotBubbleVisible: boolean;

  // Actions
  bootstrap: () => Promise<void>;
  refreshLibrary: () => Promise<void>;
  refreshPlugins: () => Promise<void>;
  updateSettings: (partial: Partial<AppSettings>) => void;
  addSearchHistory: (query: string) => void;
  requestArtistSearch: (artist: string) => void;
  consumePendingSearchQuery: () => string | null;

  // Mascot actions
  triggerMascot: (event: MascotContextEvent, customDialogue?: string) => void;
  dismissMascotBubble: () => void;

  // Player actions
  playTrack: (trackOrMeta: LocalTrack | TrackMeta, queueList?: Array<LocalTrack | TrackMeta>) => Promise<void>;
  handlePlaybackError: (reason?: string) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  playNext: (manualSkip?: boolean) => Promise<void>;
  playPrevious: () => Promise<void>;
  seekToMs: (ms: number) => Promise<void>;
  seekBySeconds: (deltaSec: number) => Promise<void>;
  setPlaybackRate: (rate: number) => Promise<void>;
  setSubtitleDisplayMode: (mode: SubtitleDisplayMode) => void;
  translateCurrentPodcast: (forceRefresh?: boolean) => Promise<void>;
  setRepeatMode: (mode: RepeatMode) => Promise<void>;
  cycleRepeatMode: () => Promise<void>;
  toggleDesktopLyrics: () => Promise<void>;
  toggleDesktopLyricsLock: () => Promise<void>;
  toggleFavoriteCurrent: () => Promise<void>;
  toggleFavoriteTrack: (track: LocalTrack) => Promise<void>;
  downloadCurrentTrack: () => Promise<void>;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (from: number, to: number) => void;
  setPlayerModalVisible: (visible: boolean) => void;
  setQueueDrawerVisible: (visible: boolean) => void;
  setThemePickerVisible: (visible: boolean) => void;
  syncPlaybackProgress: (positionMs: number, durationMs: number, isPlaying: boolean) => void;
  setRecommendations: (items: RecommendationItem[]) => void;
  clearStatusBanner: () => void;

  // Global App Update actions
  checkForAppUpdateDaily: () => Promise<void>;
  checkForAppUpdateManual: () => Promise<AppUpdateCheckResult>;
  openUpdateModal: () => void;
  closeUpdateModal: () => void;
  ignoreCurrentAvailableUpdate: () => void;
  startInAppUpdateDownload: () => Promise<void>;
  installDownloadedUpdate: () => Promise<void>;
}

function getTodayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function isLocalTrack(item: LocalTrack | TrackMeta): item is LocalTrack {
  return 'externalId' in item;
}

export const useAppStore = create<AppStoreState>((set, get) => ({
  ready: false,
  settings: loadSettings(),
  plugins: [],
  playlists: [],
  favorites: [],
  cachedTracks: [],
  recommendations: [],
  searchHistory: loadSearchHistory(),
  pendingSearchQuery: null,

  queue: [],
  queueIndex: -1,
  shuffleHistory: [],
  currentTrack: null,
  isPlaying: false,
  isLoadingTrack: false,
  positionMs: 0,
  durationMs: 0,
  lyrics: [],
  bilingualSubtitles: [],
  podcastTranscriptKind: null,
  translatingPodcast: false,
  translateStatusText: null,
  accentColor: '#7D5CF6',
  playerModalVisible: false,
  queueDrawerVisible: false,
  themePickerVisible: false,
  statusBanner: null,

  updateModalVisible: false,
  availableUpdate: null,
  checkingAppUpdate: false,
  downloadingUpdate: false,
  downloadProgress: null,
  downloadedApkUri: null,
  updateInstallNeedsPermission: false,
  updateError: null,

  mascot: createInitialMascotState(),
  mascotBubbleVisible: true,

  bootstrap: async () => {
    try {
      const plugins = await PluginManager.init();
      const [playlists, favorites, cachedTracks, recommendations] = await Promise.all([
        PlaylistRepo.listAll().catch(() => []),
        TrackRepo.listFavorites().catch(() => []),
        TrackRepo.listCached().catch(() => []),
        RecommendationRepo.getByBatchDate(getTodayKey()).catch(() => []),
      ]);
      const settings = loadSettings();
      set({
        ready: true,
        settings,
        plugins,
        playlists,
        favorites,
        cachedTracks,
        recommendations,
        searchHistory: loadSearchHistory(),
        mascot: createInitialMascotState(),
      });

      // Restore desktop lyrics overlay asynchronously without blocking startup
      if (settings.desktopLyricsEnabled && DesktopLyricsBridge.isSupported()) {
        void DesktopLyricsBridge.hasPermission().then(async (granted) => {
          if (granted) {
            await DesktopLyricsBridge.show();
            await DesktopLyricsBridge.setLocked(settings.desktopLyricsLocked);
            syncDesktopLyricsDisplay(true, get().currentTrack, get().lyrics, 0);
          } else {
            get().updateSettings({ desktopLyricsEnabled: false });
          }
        });
      }
    } catch (err) {
      console.warn('[Bootstrap] Initialization recovered from error:', err);
      set({
        ready: true,
        plugins: PluginManager.listAll(),
        settings: loadSettings(),
        mascot: createInitialMascotState(),
      });
    }
  },

  refreshLibrary: async () => {
    const [playlists, favorites, cachedTracks] = await Promise.all([
      PlaylistRepo.listAll(),
      TrackRepo.listFavorites(),
      TrackRepo.listCached(),
    ]);
    set({ playlists, favorites, cachedTracks });
  },

  refreshPlugins: async () => {
    const plugins = PluginManager.listAll();
    set({ plugins });
  },

  updateSettings: (partial) => {
    const prevLang = get().settings.appLanguage;
    const next = saveSettings(partial);
    set({ settings: next });

    // If display language changed while a podcast is loaded, switch cached bilingual subtitles accordingly
    if (partial.appLanguage && partial.appLanguage !== prevLang) {
      const track = get().currentTrack;
      if (track && track.pluginId === 'builtin_podcast') {
        const cacheKey = getPodcastTranscriptCacheKey(track.id, next.appLanguage);
        void PodcastRepo.getTranscript(cacheKey).then((cached) => {
          if (get().currentTrack?.id !== track.id) return;
          if (cached && cached.lines.length > 0) {
            set({
              bilingualSubtitles: cached.lines,
              podcastTranscriptKind: cached.sourceKind,
            });
          } else {
            set({
              bilingualSubtitles: [],
              podcastTranscriptKind: null,
            });
          }
        });
      }
    }
  },

  addSearchHistory: (query) => {
    set({ searchHistory: pushSearchHistory(query) });
  },

  requestArtistSearch: (artist) => {
    const clean = String(artist || '')
      .split(/\s*(?:\/|、|&|,|，)\s*/)[0]
      ?.trim();
    if (!clean || clean === 'Unknown Artist' || clean === '未知歌手') return;
    set({
      playerModalVisible: false,
      queueDrawerVisible: false,
      pendingSearchQuery: clean,
    });
  },

  consumePendingSearchQuery: () => {
    const q = get().pendingSearchQuery;
    if (q) set({ pendingSearchQuery: null });
    return q;
  },

  triggerMascot: (event, customDialogue) => {
    set((state) => ({
      mascot: transitionMascotState(state.mascot, event, { customDialogue }),
      mascotBubbleVisible: true,
    }));
  },

  dismissMascotBubble: () => set({ mascotBubbleVisible: false }),

  playTrack: async (trackOrMeta, queueList) => {
    const seq = ++playRequestSeq;
    const prevTrack = get().currentTrack;
    const prevPos = get().positionMs;
    const prevDur = get().durationMs;

    if (prevTrack && prevPos > 3000) {
      const completed = prevDur > 0 && prevPos >= prevDur * 0.85;
      void recordTrackHistory(prevTrack, prevPos, completed, !completed);
    }

    // 1. Instant optimistic UI switch (< 16ms) — never wait on SQLite batch or network resolution
    const optimisticTarget: LocalTrack = isLocalTrack(trackOrMeta)
      ? trackOrMeta
      : metaToOptimisticLocalTrack(trackOrMeta);

    let nextQueue = get().queue;
    let nextIndex = nextQueue.findIndex((t) => t.id === optimisticTarget.id);
    if (queueList && queueList.length > 0) {
      nextQueue = queueList.map((item) =>
        isLocalTrack(item) ? item : metaToOptimisticLocalTrack(item)
      );
      nextIndex = nextQueue.findIndex((t) => t.id === optimisticTarget.id);
    } else if (nextIndex < 0) {
      nextQueue = [...nextQueue, optimisticTarget];
      nextIndex = nextQueue.length - 1;
    }

    set({
      queue: nextQueue,
      queueIndex: Math.max(0, nextIndex),
      currentTrack: optimisticTarget,
      isPlaying: false,
      isLoadingTrack: true,
      statusBanner: '正在缓冲音频...',
      positionMs: 0,
      durationMs: optimisticTarget.durationMs,
      lyrics: [],
      bilingualSubtitles: [],
      podcastTranscriptKind: null,
      translatingPodcast: false,
      translateStatusText: null,
    });

    // Kick off lyrics & cover color extraction immediately in parallel
    void loadLyricsForTrack(optimisticTarget).then((lyrics) => {
      if (playRequestSeq === seq && get().currentTrack?.id === optimisticTarget.id) {
        set({ lyrics });
        lastPushedDesktopKey = '';
        syncDesktopLyricsDisplay(
          get().settings.desktopLyricsEnabled,
          optimisticTarget,
          lyrics,
          get().positionMs
        );
      }
    });
    void extractCoverAccentColor(optimisticTarget.coverUrl).then((accentColor) => {
      if (playRequestSeq === seq && get().currentTrack?.id === optimisticTarget.id) {
        set({ accentColor });
      }
    });

    try {
      const target = isLocalTrack(trackOrMeta)
        ? trackOrMeta
        : await TrackRepo.upsertFromMeta(trackOrMeta);

      // Persist non-local queue items lazily in background so playback starts immediately
      if (queueList && queueList.length > 0) {
        const metasToPersist = queueList.filter((it): it is TrackMeta => !isLocalTrack(it));
        if (metasToPersist.length > 0) {
          void Promise.all(
            metasToPersist.slice(0, 40).map((m) => TrackRepo.upsertFromMeta(m).catch(() => null))
          );
        }
      }

      if (seq !== playRequestSeq) return;

      const { usedFallback } = await resolveAndPlayTrack(target, (notice) => {
        if (seq === playRequestSeq) {
          set({ statusBanner: notice });
        }
      });
      if (seq !== playRequestSeq) return;

      await syncNativeRepeatMode(get().settings.repeatMode);
      await syncPlaybackRate(
        target.pluginId === 'builtin_podcast' ? get().settings.playbackRate : 1.0
      );
      if (seq !== playRequestSeq) return;

      set({
        currentTrack: target,
        isPlaying: true,
        isLoadingTrack: false,
        statusBanner: usedFallback ? get().statusBanner : null,
        durationMs: target.durationMs,
      });

      // Silently pre-resolve the next 2 tracks in background so next-track skip is 0ms instant
      if (mobilePrefetchTimer) clearTimeout(mobilePrefetchTimer);
      mobilePrefetchTimer = setTimeout(() => {
        if (playRequestSeq !== seq) return;
        const st = get();
        if (st.queue.length <= 1 || st.settings.repeatMode === 'track') return;
        const canPrefetch = (t?: LocalTrack): t is LocalTrack =>
          Boolean(t && t.id !== target.id && !t.cachedPath && t.pluginId !== 'builtin_podcast');
        const upcoming1 = st.queue[(st.queueIndex + 1) % st.queue.length];
        if (canPrefetch(upcoming1)) {
          void PluginManager.prefetchMediaSource(localTrackToMeta(upcoming1));
        }
        if (st.queue.length > 2) {
          const upcoming2 = st.queue[(st.queueIndex + 2) % st.queue.length];
          if (canPrefetch(upcoming2) && upcoming2.id !== upcoming1?.id) {
            setTimeout(() => {
              if (playRequestSeq !== seq) return;
              void PluginManager.prefetchMediaSource(localTrackToMeta(upcoming2));
            }, 1100);
          }
        }
      }, 650);

      lastPushedDesktopKey = '';
      syncDesktopLyricsDisplay(
        get().settings.desktopLyricsEnabled,
        target,
        get().lyrics,
        0,
        []
      );

      // Load cached bilingual transcript automatically for podcasts (keyed by appLanguage)
      if (target.pluginId === 'builtin_podcast') {
        const cacheKey = getPodcastTranscriptCacheKey(
          target.id,
          get().settings.appLanguage || 'zh'
        );
        void PodcastRepo.getTranscript(cacheKey).then((cached) => {
          if (cached && get().currentTrack?.id === target.id) {
            set({
              bilingualSubtitles: cached.lines,
              podcastTranscriptKind: cached.sourceKind,
            });
            lastPushedDesktopKey = '';
            syncDesktopLyricsDisplay(
              get().settings.desktopLyricsEnabled,
              target,
              [],
              get().positionMs,
              cached.lines
            );
          }
        });
      }

      get().triggerMascot(
        usedFallback ? 'play_hum' : 'play_start',
        usedFallback
          ? `PRTS // 已自动切源播放《${target.title}》`
          : `PRTS // 正在播放《${target.title}》 - ${target.artist}`
      );
    } catch (err) {
      if (seq !== playRequestSeq) return;
      const message = err instanceof Error ? err.message : '音频播放失败';
      set({ isLoadingTrack: false, isPlaying: false, statusBanner: message });
      get().triggerMascot('source_error', `PRTS // ${message}`);
    }
  },

  handlePlaybackError: async (reason?: string) => {
    const seq = playRequestSeq;
    const track = get().currentTrack;
    if (!track) return;
    try {
      const recovered = await tryRecoverPlaybackError(track, (notice) => {
        if (seq === playRequestSeq) {
          set({ statusBanner: notice });
        }
      });
      if (seq !== playRequestSeq) return;
      if (recovered) {
        set({ isPlaying: true, isLoadingTrack: false });
      } else {
        set({
          isPlaying: false,
          isLoadingTrack: false,
          statusBanner: `《${track.title}》播放中断（${reason || '流异常'}），请点击重试或切换下一首`,
        });
      }
    } catch {
      if (seq === playRequestSeq) {
        set({ isPlaying: false, isLoadingTrack: false });
      }
    }
  },

  togglePlayPause: async () => {
    const { isPlaying, currentTrack } = get();
    if (!currentTrack) return;
    if (isPlaying) {
      await TrackPlayer.pause();
      set({ isPlaying: false });
      get().triggerMascot('play_pause');
    } else {
      await TrackPlayer.play();
      set({ isPlaying: true });
      get().triggerMascot('play_start');
    }
  },

  playNext: async (manualSkip = true) => {
    const {
      queue,
      queueIndex,
      shuffleHistory,
      settings,
      currentTrack,
      positionMs,
      durationMs,
    } = get();
    if (queue.length === 0) return;

    if (currentTrack && manualSkip) {
      const completed = durationMs > 0 && positionMs >= durationMs * 0.85;
      void recordTrackHistory(currentTrack, positionMs, completed, !completed);
    }

    // In single-track mode: auto-finish replays current track; manual next advances
    if (settings.repeatMode === 'track' && !manualSkip) {
      await get().playTrack(queue[Math.max(0, queueIndex)]);
      return;
    }

    let nextIndex = queueIndex + 1;
    if (settings.repeatMode === 'shuffle' && queue.length > 1) {
      nextIndex = pickTrueRandomIndex(queue.length, queueIndex);
      set({
        shuffleHistory: [...shuffleHistory.slice(-30), queueIndex],
      });
    } else if (nextIndex >= queue.length) {
      if (settings.repeatMode === 'queue' || settings.repeatMode === 'track' || manualSkip) {
        nextIndex = 0;
      } else {
        set({ isPlaying: false });
        return;
      }
    }

    await get().playTrack(queue[nextIndex]);
  },

  playPrevious: async () => {
    const { queue, queueIndex, shuffleHistory, settings } = get();
    if (queue.length === 0) return;
    if (settings.repeatMode === 'shuffle' && shuffleHistory.length > 0) {
      const prevIdx = shuffleHistory[shuffleHistory.length - 1];
      set({ shuffleHistory: shuffleHistory.slice(0, -1) });
      if (prevIdx >= 0 && prevIdx < queue.length) {
        await get().playTrack(queue[prevIdx]);
        return;
      }
    }
    const prevIndex = queueIndex <= 0 ? queue.length - 1 : queueIndex - 1;
    await get().playTrack(queue[prevIndex]);
  },

  seekToMs: async (ms: number) => {
    const clamped = Math.max(0, ms);
    await TrackPlayer.seekTo(clamped / 1000);
    set({ positionMs: clamped });
    syncDesktopLyricsDisplay(
      get().settings.desktopLyricsEnabled,
      get().currentTrack,
      get().lyrics,
      clamped
    );
  },

  setRepeatMode: async (mode: RepeatMode) => {
    get().updateSettings({ repeatMode: mode });
    await syncNativeRepeatMode(mode);
  },

  cycleRepeatMode: async () => {
    const order: RepeatMode[] = ['queue', 'track', 'shuffle'];
    const current = get().settings.repeatMode;
    const idx = order.indexOf(current);
    const next = order[(idx + 1) % order.length];
    await get().setRepeatMode(next);
  },

  toggleDesktopLyrics: async () => {
    if (!DesktopLyricsBridge.isSupported()) {
      Alert.alert('暂不支持', '桌面歌词悬浮窗仅支持 Android 原生客户端。');
      return;
    }
    const enabled = get().settings.desktopLyricsEnabled;
    if (enabled) {
      await DesktopLyricsBridge.hide();
      get().updateSettings({ desktopLyricsEnabled: false, desktopLyricsLocked: false });
      return;
    }

    const granted = await DesktopLyricsBridge.hasPermission();
    if (!granted) {
      Alert.alert(
        '需要悬浮窗权限',
        '开启桌面歌词需要允许「显示在其他应用上层」权限。点击确认将跳转系统设置，授权后返回再点一次即可开启。',
        [
          { text: '取消', style: 'cancel' },
          {
            text: '前往授权',
            onPress: () => {
              void DesktopLyricsBridge.requestPermission();
            },
          },
        ]
      );
      return;
    }

    const ok = await DesktopLyricsBridge.show();
    if (ok) {
      get().updateSettings({ desktopLyricsEnabled: true, desktopLyricsLocked: false });
      await DesktopLyricsBridge.setLocked(false);
      lastPushedDesktopKey = '';
      syncDesktopLyricsDisplay(true, get().currentTrack, get().lyrics, get().positionMs);
    }
  },

  toggleDesktopLyricsLock: async () => {
    const nextLocked = !get().settings.desktopLyricsLocked;
    await DesktopLyricsBridge.setLocked(nextLocked);
    get().updateSettings({ desktopLyricsLocked: nextLocked });
  },

  toggleFavoriteCurrent: async () => {
    const current = get().currentTrack;
    if (!current) return;
    await get().toggleFavoriteTrack(current);
  },

  toggleFavoriteTrack: async (track) => {
    const nextFav = !track.isFavorite;
    await TrackRepo.toggleFavorite(track.id, nextFav);
    const updatedTrack = { ...track, isFavorite: nextFav };

    set((state) => ({
      currentTrack:
        state.currentTrack?.id === track.id ? updatedTrack : state.currentTrack,
      queue: state.queue.map((t) => (t.id === track.id ? updatedTrack : t)),
    }));

    if (nextFav) {
      get().triggerMascot('track_favorite');
    }
    await get().refreshLibrary();
  },

  downloadCurrentTrack: async () => {
    const current = get().currentTrack;
    if (!current) return;
    set({ statusBanner: `正在缓存《${current.title}》...` });
    try {
      const updated = await cacheTrackOffline(current);
      set((state) => ({
        currentTrack:
          state.currentTrack?.id === current.id ? updated : state.currentTrack,
        queue: state.queue.map((t) => (t.id === current.id ? updated : t)),
        statusBanner: `离线缓存完成：《${current.title}》`,
      }));
      get().triggerMascot('import_done', `PRTS // 《${current.title}》已存入离线缓存仓！`);
      await get().refreshLibrary();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '缓存失败';
      set({ statusBanner: msg });
      get().triggerMascot('source_error', `PRTS // ${msg}`);
    }
  },

  removeFromQueue: (index) => {
    set((state) => {
      if (index < 0 || index >= state.queue.length) return state;
      const nextQueue = state.queue.filter((_, i) => i !== index);
      let nextIdx = state.queueIndex;
      if (index < nextIdx) nextIdx -= 1;
      if (nextIdx >= nextQueue.length) nextIdx = nextQueue.length - 1;
      return { queue: nextQueue, queueIndex: nextIdx };
    });
  },

  moveQueueItem: (from, to) => {
    set((state) => {
      if (
        from < 0 ||
        to < 0 ||
        from >= state.queue.length ||
        to >= state.queue.length ||
        from === to
      ) {
        return state;
      }
      const nextQueue = [...state.queue];
      const [moved] = nextQueue.splice(from, 1);
      nextQueue.splice(to, 0, moved);
      const nextIdx = state.currentTrack
        ? nextQueue.findIndex((t) => t.id === state.currentTrack?.id)
        : state.queueIndex;
      return { queue: nextQueue, queueIndex: nextIdx };
    });
  },

  setPlayerModalVisible: (visible) => set({ playerModalVisible: visible }),
  setQueueDrawerVisible: (visible) => set({ queueDrawerVisible: visible }),
  setThemePickerVisible: (visible) => set({ themePickerVisible: visible }),

  syncPlaybackProgress: (positionMs, durationMs, isPlaying) => {
    const state = get();
    set({
      positionMs,
      durationMs: durationMs > 0 ? durationMs : state.durationMs,
      isPlaying,
    });
    syncDesktopLyricsDisplay(
      state.settings.desktopLyricsEnabled,
      state.currentTrack,
      state.lyrics,
      positionMs,
      state.bilingualSubtitles
    );
  },

  seekBySeconds: async (deltaSec) => {
    const { positionMs, durationMs, seekToMs } = get();
    const target = Math.max(
      0,
      durationMs > 0
        ? Math.min(durationMs, positionMs + deltaSec * 1000)
        : positionMs + deltaSec * 1000
    );
    await seekToMs(target);
  },

  setPlaybackRate: async (rate) => {
    get().updateSettings({ playbackRate: rate });
    if (get().currentTrack?.pluginId === 'builtin_podcast') {
      await syncPlaybackRate(rate);
    }
  },

  setSubtitleDisplayMode: (mode) => {
    get().updateSettings({ subtitleDisplayMode: mode });
  },

  translateCurrentPodcast: async (forceRefresh = false) => {
    const track = get().currentTrack;
    if (!track || track.pluginId !== 'builtin_podcast') return;
    if (get().translatingPodcast) return;

    set({
      translatingPodcast: true,
      translateStatusText: '正在准备播客音频双语翻译...',
    });

    try {
      const record = await generateBilingualPodcastTranscript({
        track,
        settings: get().settings,
        forceRefresh,
        onStatus: (msg) => {
          if (get().currentTrack?.id === track.id) {
            set({ translateStatusText: msg });
          }
        },
      });
      if (get().currentTrack?.id === track.id) {
        set({
          bilingualSubtitles: record.lines,
          podcastTranscriptKind: record.sourceKind,
          translatingPodcast: false,
          translateStatusText: null,
        });
        lastPushedDesktopKey = '';
        syncDesktopLyricsDisplay(
          get().settings.desktopLyricsEnabled,
          track,
          [],
          get().positionMs,
          record.lines
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '播客翻译失败';
      set({
        translatingPodcast: false,
        translateStatusText: null,
        statusBanner: msg,
      });
      Alert.alert('播客翻译提示', msg);
    }
  },

  setRecommendations: (items) => set({ recommendations: items }),

  clearStatusBanner: () => set({ statusBanner: null }),

  checkForAppUpdateDaily: async () => {
    const state = get();
    if (!state.settings.autoCheckUpdate) return;
    if (state.checkingAppUpdate || state.downloadingUpdate) return;

    const today = getLocalDateKey();
    if (getLastUpdateCheckDate() === today) return;

    set({ checkingAppUpdate: true });
    try {
      const info = await checkAppUpdate();
      setLastUpdateCheckDate(today);
      if (info.hasUpdate) {
        const ignored = getIgnoredUpdateVersion();
        set({ availableUpdate: info, updateError: null });
        if (ignored !== info.latestVersion) {
          set({ updateModalVisible: true });
        }
      }
    } catch {
      // Silent on startup — don't nag user when offline
    } finally {
      set({ checkingAppUpdate: false });
    }
  },

  checkForAppUpdateManual: async () => {
    set({ checkingAppUpdate: true, updateError: null });
    try {
      const info = await checkAppUpdate();
      setLastUpdateCheckDate(getLocalDateKey());
      if (info.hasUpdate) {
        set({
          availableUpdate: info,
          updateModalVisible: true,
          updateError: null,
        });
      } else {
        set({
          availableUpdate: info,
          updateModalVisible: true,
          updateError: null,
        });
      }
      return info;
    } finally {
      set({ checkingAppUpdate: false });
    }
  },

  openUpdateModal: () => set({ updateModalVisible: true }),

  closeUpdateModal: () => set({ updateModalVisible: false }),

  ignoreCurrentAvailableUpdate: () => {
    const ver = get().availableUpdate?.latestVersion;
    if (ver) {
      setIgnoredUpdateVersion(ver);
    }
    set({ updateModalVisible: false });
  },

  startInAppUpdateDownload: async () => {
    const info = get().availableUpdate;
    if (!info || !info.hasUpdate || get().downloadingUpdate) return;

    if (!isInAppApkInstallSupported()) {
      set({
        updateError:
          Platform.OS === 'ios'
            ? '当前系统受限于应用商店规则暂不支持直装 APK，请在应用内查看版本详情（不跳转外部网页）。'
            : '当前运行环境未启用原生安装器，请使用 Android 正式版安装包进行应用内更新。',
        updateModalVisible: true,
      });
      return;
    }

    set({
      downloadingUpdate: true,
      updateError: null,
      downloadedApkUri: null,
      updateInstallNeedsPermission: false,
      downloadProgress: {
        bytesWritten: 0,
        totalBytes: 0,
        percent: 0,
        usingMirror: true,
        mirrorLabel: '正在连接高速镜像...',
      },
    });

    try {
      const { localUri, installStatus } = await downloadAndInstallAndroidApk(
        info.downloadUrl,
        info.latestVersion,
        (prog) => set({ downloadProgress: prog })
      );
      set({
        downloadedApkUri: localUri,
        updateInstallNeedsPermission: installStatus === 'NEED_PERMISSION',
      });
      if (installStatus === 'NEED_PERMISSION') {
        set({ updateModalVisible: true });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '安装包下载失败';
      set({ updateError: msg, updateModalVisible: true });
    } finally {
      set({ downloadingUpdate: false });
    }
  },

  installDownloadedUpdate: async () => {
    const uri = get().downloadedApkUri;
    if (!uri) return;
    try {
      const status = await triggerInstallLocalApk(uri);
      set({
        updateInstallNeedsPermission: status === 'NEED_PERMISSION',
        updateError: null,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '无法拉起系统安装器';
      set({ updateError: msg });
    }
  },
}));
