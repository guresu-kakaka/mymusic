import { create } from 'zustand';
import {
  AppSettings,
  CustomPluginRecord,
  EffectsSettings,
  LyricLine,
  NavRoute,
  PcUpdateCheckResult,
  PcUpdateDownloadProgress,
  PlaylistTrackRow,
  PodcastFeedItem,
  RepeatMode,
  TrackItem,
  UserPlaylist,
} from '../types';
import { audioEngine } from '../audio/audioEngine';
import { findActiveLyricIndex, parseLrc } from '../utils/lrcParser';
import { applyThemeCssVars, extractCoverPalette, getTheme } from '../themes';

export interface ContextMenuState {
  x: number;
  y: number;
  track: TrackItem;
  playlistId?: string;
  rowId?: string;
  isCacheView?: boolean;
}

export interface RematchTargetState {
  playlistId?: string;
  rowId?: string;
  track?: TrackItem;
  rawTitle: string;
  rawArtist: string;
}

const FALLBACK_SETTINGS: AppSettings = {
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

function pickTrueRandomIndex(length: number, currentIndex: number): number {
  if (length <= 1) return 0;
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  const candidate = Math.floor((arr[0] / 0x100000000) * (length - 1));
  return candidate >= currentIndex ? candidate + 1 : candidate;
}

let playSeq = 0;
let lastLyricKey = '';
let lastNonZeroVolume = 0.85;
let volumeSaveTimer: ReturnType<typeof setTimeout> | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let nextPrefetchTimer: ReturnType<typeof setTimeout> | null = null;

interface DesktopStoreState {
  ready: boolean;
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
  podcastRate: number;

  // Navigation (QQ Music Back/Forward history)
  navHistory: NavRoute[];
  navIndex: number;
  currentRoute: NavRoute;

  // Player
  queue: TrackItem[];
  queueIndex: number;
  shuffleHistory: number[];
  currentTrack: TrackItem | null;
  isPlaying: boolean;
  isLoadingTrack: boolean;
  positionMs: number;
  durationMs: number;
  lyrics: LyricLine[];
  activeSourceName: string;
  activeQualityTag: string;
  coverPalette: [string, string, string];

  // UI Overlays
  fullPlayerVisible: boolean;
  fullPlayerMode: 'vinyl' | 'effects';
  queueDrawerOpen: boolean;
  themePickerOpen: boolean;
  importModalOpen: boolean;
  createPlaylistOpen: boolean;
  contextMenu: ContextMenuState | null;
  rematchTarget: RematchTargetState | null;
  toastMessage: string | null;

  // App Updater (pc-v* channel)
  appVersion: string;
  availableUpdate: PcUpdateCheckResult | null;
  updateModalOpen: boolean;
  checkingUpdate: boolean;
  downloadingUpdate: boolean;
  installingUpdate: boolean;
  downloadProgress: PcUpdateDownloadProgress | null;
  downloadedInstallerPath: string | null;
  updateError: string | null;

  // Discovery Cache
  discoveryByCategory: Record<string, TrackItem[]>;
  loadingDiscovery: boolean;

  // Actions
  bootstrap: () => Promise<void>;
  showToast: (msg: string) => void;
  navigate: (route: NavRoute) => void;
  searchArtist: (artist: string) => void;
  goBack: () => void;
  goForward: () => void;

  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  updateEffects: (partial: Partial<EffectsSettings>) => Promise<void>;

  // Playback
  playTrack: (track: TrackItem, queueList?: TrackItem[]) => Promise<void>;
  insertNextInQueue: (track: TrackItem) => void;
  togglePlayPause: () => Promise<void>;
  playNext: (manual?: boolean) => Promise<void>;
  playPrevious: () => Promise<void>;
  seekToMs: (ms: number) => void;
  skipBySeconds: (deltaSec: number) => void;
  cyclePodcastRate: () => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  cycleRepeatMode: () => Promise<void>;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
  setPodcastFeeds: (feeds: PodcastFeedItem[]) => Promise<void>;
  resolveAndPlayPlaylistRow: (
    playlistId: string,
    rowId: string,
    rawTitle: string,
    rawArtist: string
  ) => Promise<void>;

  // Library & Playlists
  toggleFavorite: (track: TrackItem) => Promise<void>;
  addFavoritesBatch: (tracks: TrackItem[]) => Promise<void>;
  createPlaylist: (name: string) => Promise<UserPlaylist>;
  deletePlaylist: (playlistId: string) => Promise<void>;
  renamePlaylist: (playlistId: string, newName: string) => Promise<void>;
  addTracksToPlaylist: (playlistId: string, tracks: TrackItem[]) => Promise<number>;
  removePlaylistRows: (playlistId: string, rowIds: string[]) => Promise<void>;
  replacePlaylistRowTrack: (playlistId: string, rowId: string, track: TrackItem) => Promise<void>;
  registerImportedPlaylist: (pl: UserPlaylist) => void;
  clearHistory: () => Promise<void>;
  addSearchHistory: (q: string) => Promise<void>;
  clearSearchHistory: () => Promise<void>;

  // Offline Cache & Local Music
  downloadTrack: (track: TrackItem) => Promise<void>;
  removeCachedTrack: (trackId: string) => Promise<void>;
  clearAllCache: () => Promise<void>;
  addLocalFolder: () => Promise<void>;
  removeLocalFolder: (folder: string) => Promise<void>;
  rescanLocalFolders: () => Promise<void>;
  setPlugins: (plugins: CustomPluginRecord[]) => Promise<void>;

  // Discovery
  loadDiscovery: (category: string, force?: boolean) => Promise<TrackItem[]>;

  // Desktop Lyrics
  toggleDesktopLyrics: () => Promise<void>;
  toggleDesktopLyricsLock: () => Promise<void>;

  // UI Overlays
  openFullPlayer: (mode?: 'vinyl' | 'effects') => void;
  closeFullPlayer: () => void;
  setFullPlayerMode: (mode: 'vinyl' | 'effects') => void;
  setQueueDrawerOpen: (open: boolean) => void;
  setThemePickerOpen: (open: boolean) => void;
  setImportModalOpen: (open: boolean) => void;
  setCreatePlaylistOpen: (open: boolean) => void;
  setContextMenu: (menu: ContextMenuState | null) => void;
  setRematchTarget: (target: RematchTargetState | null) => void;

  // App Updater actions
  checkForUpdate: (manual?: boolean) => Promise<PcUpdateCheckResult | null>;
  startUpdateDownload: () => Promise<void>;
  cancelUpdateDownload: () => Promise<void>;
  installDownloadedUpdate: () => Promise<void>;
  ignoreAvailableUpdate: () => void;
  setUpdateModalOpen: (open: boolean) => void;
}

function pushDesktopLyricIfEnabled(state: DesktopStoreState, posMs: number): void {
  if (!state.settings.desktopLyricsEnabled || !window.onkyo) return;
  const track = state.currentTrack;
  const theme = getTheme(state.settings.themeId);
  if (!track) {
    const key = 'EMPTY';
    if (key !== lastLyricKey) {
      lastLyricKey = key;
      window.onkyo.pushDesktopLyric({
        currentLine: '音響再生装置 〇一 · 等待播放歌曲',
        nextLine: '',
        trackTitle: '',
        trackArtist: '',
        isPlaying: false,
        accentColor: theme.primary,
        locked: state.settings.desktopLyricsLocked,
      });
    }
    return;
  }

  let cur = track.title;
  let next = track.artist;
  if (state.lyrics.length > 0) {
    const idx = findActiveLyricIndex(state.lyrics, posMs);
    cur = idx >= 0 ? state.lyrics[idx].text : state.lyrics[0].text;
    next = idx >= 0 && idx + 1 < state.lyrics.length ? state.lyrics[idx + 1].text : '';
  }

  const key = `${track.id}|${cur}|${next}|${state.isPlaying}|${theme.primary}|${state.settings.desktopLyricsLocked}`;
  if (key !== lastLyricKey) {
    lastLyricKey = key;
    window.onkyo.pushDesktopLyric({
      currentLine: cur,
      nextLine: next,
      trackTitle: track.title,
      trackArtist: track.artist,
      isPlaying: state.isPlaying,
      accentColor: theme.primary,
      locked: state.settings.desktopLyricsLocked,
    });
  }
}

export const useDesktopStore = create<DesktopStoreState>((set, get) => ({
  ready: false,
  settings: FALLBACK_SETTINGS,
  playlists: [],
  favorites: [],
  recentHistory: [],
  cachedTracks: [],
  localFolders: [],
  localTracks: [],
  searchHistory: [],
  plugins: [],
  podcastFeeds: [],
  podcastRate: 1,

  navHistory: [{ view: 'recommend' }],
  navIndex: 0,
  currentRoute: { view: 'recommend' },

  queue: [],
  queueIndex: -1,
  shuffleHistory: [],
  currentTrack: null,
  isPlaying: false,
  isLoadingTrack: false,
  positionMs: 0,
  durationMs: 0,
  lyrics: [],
  activeSourceName: '',
  activeQualityTag: '',
  coverPalette: ['#9F7BFF', '#5DD3B6', '#FF8FB1'],

  fullPlayerVisible: false,
  fullPlayerMode: 'vinyl',
  queueDrawerOpen: false,
  themePickerOpen: false,
  importModalOpen: false,
  createPlaylistOpen: false,
  contextMenu: null,
  rematchTarget: null,
  toastMessage: null,

  appVersion: '1.0.0',
  availableUpdate: null,
  updateModalOpen: false,
  checkingUpdate: false,
  downloadingUpdate: false,
  installingUpdate: false,
  downloadProgress: null,
  downloadedInstallerPath: null,
  updateError: null,

  discoveryByCategory: {},
  loadingDiscovery: false,

  bootstrap: async () => {
    let initial = null;
    if (window.onkyo) {
      initial = await window.onkyo.getInitialState();
    }
    const settings = initial?.settings ?? FALLBACK_SETTINGS;
    const theme = getTheme(settings.themeId);
    applyThemeCssVars(theme, settings.glassEffectEnabled, settings.glassTransparency);
    audioEngine.setVolume(settings.volume);

    audioEngine.onTimeUpdate = (posMs, durMs) => {
      set((s) => ({
        positionMs: posMs,
        durationMs: durMs > 0 ? durMs : s.durationMs,
      }));
      pushDesktopLyricIfEnabled(get(), posMs);
    };
    audioEngine.onPlayStateChange = (playing) => {
      set({ isPlaying: playing });
      pushDesktopLyricIfEnabled(get(), get().positionMs);
    };
    audioEngine.onEnded = () => {
      void get().playNext(false);
    };
    audioEngine.onError = (msg) => {
      set({ isPlaying: false, isLoadingTrack: false });
      get().showToast(msg);
    };

    if (window.onkyo) {
      window.onkyo.onMediaCommand((cmd) => {
        if (cmd === 'toggle') void get().togglePlayPause();
        else if (cmd === 'next') void get().playNext(true);
        else if (cmd === 'prev') void get().playPrevious();
        else if (cmd === 'toggleLyrics') void get().toggleDesktopLyrics();
      });
      window.onkyo.onUpdateProgress((progress) => {
        set({ downloadProgress: progress });
      });
    }

    const appVersion = window.onkyo ? await window.onkyo.getAppVersion().catch(() => '1.0.0') : '1.0.0';

    set({
      ready: true,
      appVersion,
      settings,
      playlists: initial?.playlists ?? [],
      favorites: initial?.favorites ?? [],
      recentHistory: initial?.recentHistory ?? [],
      cachedTracks: initial?.cachedTracks ?? [],
      localFolders: initial?.localFolders ?? [],
      localTracks: initial?.localTracks ?? [],
      searchHistory: initial?.searchHistory ?? [],
      plugins: initial?.plugins ?? [],
      podcastFeeds: initial?.podcastFeeds ?? [],
      coverPalette: theme.effectsPalette,
    });

    // Preload initial recommendation feed
    void get().loadDiscovery('recommend');

    // Silent startup update check on pc-v* channel
    if (settings.autoCheckUpdate && window.onkyo) {
      setTimeout(() => {
        void get().checkForUpdate(false);
      }, 3500);
    }
  },

  showToast: (msg) => {
    set({ toastMessage: msg });
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => set({ toastMessage: null }), 2800);
  },

  navigate: (route) => {
    const { navHistory, navIndex } = get();
    const sliced = navHistory.slice(0, navIndex + 1);
    const nextHistory = [...sliced, route].slice(-40);
    set({
      navHistory: nextHistory,
      navIndex: nextHistory.length - 1,
      currentRoute: route,
      contextMenu: null,
    });
  },

  searchArtist: (artist) => {
    const clean = String(artist || '').trim();
    if (!clean) return;
    set({
      fullPlayerVisible: false,
      queueDrawerOpen: false,
      contextMenu: null,
      rematchTarget: null,
    });
    void get().addSearchHistory(clean);
    get().navigate({ view: 'search', query: clean });
  },

  goBack: () => {
    const { navHistory, navIndex } = get();
    if (navIndex <= 0) return;
    const nextIdx = navIndex - 1;
    set({ navIndex: nextIdx, currentRoute: navHistory[nextIdx], contextMenu: null });
  },

  goForward: () => {
    const { navHistory, navIndex } = get();
    if (navIndex >= navHistory.length - 1) return;
    const nextIdx = navIndex + 1;
    set({ navIndex: nextIdx, currentRoute: navHistory[nextIdx], contextMenu: null });
  },

  updateSettings: async (partial) => {
    const prev = get().settings;
    const optimistic: AppSettings = {
      ...prev,
      ...partial,
      effects: partial.effects ? { ...prev.effects, ...partial.effects } : prev.effects,
    };
    const theme = getTheme(optimistic.themeId);
    applyThemeCssVars(theme, optimistic.glassEffectEnabled, optimistic.glassTransparency);
    if (!optimistic.effects.colorFromCover || !get().currentTrack?.coverUrl) {
      set({ coverPalette: theme.effectsPalette });
    }
    set({ settings: optimistic });
    if (window.onkyo) {
      const saved = await window.onkyo.updateSettings(partial);
      set({ settings: saved });
    }
    lastLyricKey = '';
    pushDesktopLyricIfEnabled(get(), get().positionMs);
  },

  updateEffects: async (partial) => {
    const cur = get().settings.effects;
    await get().updateSettings({ effects: { ...cur, ...partial } });
    if (partial.colorFromCover === false) {
      set({ coverPalette: getTheme(get().settings.themeId).effectsPalette });
    } else if (partial.colorFromCover === true && get().currentTrack?.coverUrl) {
      const pal = await extractCoverPalette(
        get().currentTrack?.coverUrl,
        getTheme(get().settings.themeId).effectsPalette
      );
      set({ coverPalette: pal });
    }
  },

  playTrack: async (track, queueList) => {
    const seq = ++playSeq;
    let nextQueue = get().queue;
    let nextIdx = nextQueue.findIndex((t) => t.id === track.id);
    if (queueList && queueList.length > 0) {
      nextQueue = queueList;
      nextIdx = nextQueue.findIndex((t) => t.id === track.id);
      if (nextIdx < 0) {
        nextQueue = [track, ...queueList];
        nextIdx = 0;
      }
    } else if (nextIdx < 0) {
      nextQueue = [...nextQueue, track];
      nextIdx = nextQueue.length - 1;
    }

    set({
      queue: nextQueue,
      queueIndex: Math.max(0, nextIdx),
      currentTrack: track,
      isLoadingTrack: true,
      positionMs: 0,
      durationMs: track.durationMs || 0,
      lyrics: [],
    });

    const theme = getTheme(get().settings.themeId);
    if (get().settings.effects.colorFromCover && track.coverUrl) {
      void extractCoverPalette(track.coverUrl, theme.effectsPalette).then((pal) => {
        if (seq === playSeq) set({ coverPalette: pal });
      });
    } else {
      set({ coverPalette: theme.effectsPalette });
    }

    if (window.onkyo) {
      void window.onkyo.fetchLyrics(track).then((raw) => {
        if (seq === playSeq) {
          set({ lyrics: parseLrc(raw) });
          lastLyricKey = '';
          pushDesktopLyricIfEnabled(get(), get().positionMs);
        }
      });
    }

    try {
      if (!window.onkyo) throw new Error('Desktop audio backend unavailable');
      const stream = await window.onkyo.resolveStream(track);
      if (seq !== playSeq) return;
      await audioEngine.playUrl(stream.proxyUrl, get().settings.volume);
      audioEngine.setPlaybackRate(track.extra?.isPodcast ? get().podcastRate : 1);
      if (seq !== playSeq) return;

      const updatedHistory = await window.onkyo.pushHistory(track);
      set({
        isLoadingTrack: false,
        isPlaying: true,
        activeSourceName: stream.sourceName,
        activeQualityTag: stream.qualityTag,
        recentHistory: updatedHistory,
      });
      if (stream.usedFallback) {
        get().showToast(`已自动切源播放：${stream.sourceName} [${stream.qualityTag}]`);
      }
      lastLyricKey = '';
      pushDesktopLyricIfEnabled(get(), 0);

      // Silently pre-resolve the next 2 tracks in background so next-track skip is 0ms instant
      if (nextPrefetchTimer) clearTimeout(nextPrefetchTimer);
      nextPrefetchTimer = setTimeout(() => {
        if (seq !== playSeq || !window.onkyo?.prefetchStream) return;
        const st = get();
        if (st.queue.length <= 1 || st.settings.repeatMode === 'track') return;
        const upcoming1 = st.queue[(st.queueIndex + 1) % st.queue.length];
        if (upcoming1 && upcoming1.id !== track.id) {
          void window.onkyo.prefetchStream(upcoming1).catch(() => {});
        }
        if (st.queue.length > 2) {
          const upcoming2 = st.queue[(st.queueIndex + 2) % st.queue.length];
          if (upcoming2 && upcoming2.id !== track.id && upcoming2.id !== upcoming1?.id) {
            setTimeout(() => {
              if (seq !== playSeq || !window.onkyo?.prefetchStream) return;
              void window.onkyo.prefetchStream(upcoming2).catch(() => {});
            }, 1100);
          }
        }
      }, 650);
    } catch (err) {
      if (seq !== playSeq) return;
      set({ isLoadingTrack: false, isPlaying: false });
      const rawMsg = err instanceof Error ? err.message : '音频播放失败';
      const cleanMsg = rawMsg.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, '');
      get().showToast(cleanMsg || '音频播放失败');
    }
  },

  insertNextInQueue: (track) => {
    const { queue, queueIndex } = get();
    const filtered = queue.filter((t) => t.id !== track.id);
    const insertAt = Math.min(filtered.length, Math.max(0, queueIndex + 1));
    filtered.splice(insertAt, 0, track);
    set({ queue: filtered });
    get().showToast(`已添加到下一首播放：《${track.title}》`);
  },

  togglePlayPause: async () => {
    const { currentTrack, isPlaying } = get();
    if (!currentTrack) {
      const q = get().queue;
      if (q.length > 0) await get().playTrack(q[0], q);
      return;
    }
    if (isPlaying) {
      audioEngine.pause();
      set({ isPlaying: false });
    } else {
      try {
        await audioEngine.play();
        set({ isPlaying: true });
      } catch {
        await get().playTrack(currentTrack);
      }
    }
  },

  playNext: async (manual = true) => {
    const { queue, queueIndex, shuffleHistory, settings } = get();
    if (queue.length === 0) return;

    if (settings.repeatMode === 'track' && !manual) {
      audioEngine.seekToMs(0);
      await audioEngine.play();
      return;
    }

    let nextIndex = queueIndex + 1;
    if (settings.repeatMode === 'shuffle' && queue.length > 1) {
      nextIndex = pickTrueRandomIndex(queue.length, queueIndex);
      set({ shuffleHistory: [...shuffleHistory.slice(-30), queueIndex] });
    } else if (nextIndex >= queue.length) {
      nextIndex = 0;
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

  seekToMs: (ms) => {
    audioEngine.seekToMs(ms);
    set({ positionMs: ms });
    pushDesktopLyricIfEnabled(get(), ms);
  },

  skipBySeconds: (deltaSec) => {
    const { positionMs, durationMs } = get();
    const maxMs = durationMs > 0 ? durationMs : positionMs + 30_000;
    const nextMs = Math.max(0, Math.min(maxMs, positionMs + deltaSec * 1000));
    get().seekToMs(nextMs);
  },

  cyclePodcastRate: () => {
    const rates = [0.75, 1, 1.25, 1.5, 2];
    const cur = get().podcastRate;
    const next = rates[(rates.indexOf(cur) + 1) % rates.length];
    set({ podcastRate: next });
    if (get().currentTrack?.extra?.isPodcast) {
      audioEngine.setPlaybackRate(next);
    }
    get().showToast(`播客倍速：${next}x`);
  },

  setPodcastFeeds: async (feeds) => {
    set({ podcastFeeds: feeds });
    if (window.onkyo) {
      await window.onkyo.savePodcastFeeds(feeds);
    }
  },

  resolveAndPlayPlaylistRow: async (playlistId, rowId, rawTitle, rawArtist) => {
    if (!window.onkyo) return;
    get().showToast(`正在自动匹配音源：《${rawTitle}》...`);
    try {
      const kw = `${rawTitle} ${rawArtist === 'Unknown Artist' ? '' : rawArtist}`.trim();
      const hits = await window.onkyo.searchTracks(kw, undefined, 6);
      if (hits.length > 0) {
        const best = hits[0];
        const next = get().playlists.map((pl) => {
          if (pl.id !== playlistId) return pl;
          return {
            ...pl,
            updatedAt: Date.now(),
            items: pl.items.map((r) =>
              r.rowId === rowId
                ? {
                    ...r,
                    matchStatus: 'matched' as const,
                    track: best,
                    rawDurationMs: best.durationMs || r.rawDurationMs,
                  }
                : r
            ),
          };
        });
        set({ playlists: next });
        void window.onkyo.savePlaylists(next);
        const pl = next.find((p) => p.id === playlistId);
        const queue = (pl?.items ?? [])
          .map((r) => r.track)
          .filter((x): x is TrackItem => Boolean(x));
        await get().playTrack(best, queue.length > 0 ? queue : [best]);
      } else {
        get().setRematchTarget({ playlistId, rowId, rawTitle, rawArtist });
        get().showToast(`未自动匹配到《${rawTitle}》，请手动选源`);
      }
    } catch {
      get().setRematchTarget({ playlistId, rowId, rawTitle, rawArtist });
    }
  },

  setVolume: (vol) => {
    const clamped = Math.max(0, Math.min(1, Number(vol.toFixed(2))));
    if (clamped > 0.01) {
      lastNonZeroVolume = clamped;
    }
    audioEngine.setVolume(clamped);
    set((s) => ({ settings: { ...s.settings, volume: clamped } }));
    if (volumeSaveTimer) clearTimeout(volumeSaveTimer);
    volumeSaveTimer = setTimeout(() => {
      if (window.onkyo) {
        void window.onkyo.updateSettings({ volume: clamped });
      }
    }, 180);
  },

  toggleMute: () => {
    const cur = get().settings.volume;
    if (cur > 0.005) {
      lastNonZeroVolume = cur;
      get().setVolume(0);
      get().showToast('已静音');
    } else {
      const restore = lastNonZeroVolume > 0.05 ? lastNonZeroVolume : 0.8;
      get().setVolume(restore);
      get().showToast(`音量已恢复至 ${Math.round(restore * 100)}%`);
    }
  },

  cycleRepeatMode: async () => {
    const order: RepeatMode[] = ['queue', 'track', 'shuffle'];
    const cur = get().settings.repeatMode;
    const next = order[(order.indexOf(cur) + 1) % order.length];
    await get().updateSettings({ repeatMode: next });
    const label = next === 'shuffle' ? '真随机播放' : next === 'track' ? '单曲循环' : '顺序循环';
    get().showToast(`播放模式：${label}`);
  },

  removeFromQueue: (index) => {
    set((s) => {
      const next = s.queue.filter((_, i) => i !== index);
      let idx = s.queueIndex;
      if (index < idx) idx -= 1;
      if (idx >= next.length) idx = next.length - 1;
      return { queue: next, queueIndex: idx };
    });
  },

  clearQueue: () => {
    audioEngine.pause();
    set({
      queue: [],
      queueIndex: -1,
      currentTrack: null,
      isPlaying: false,
      positionMs: 0,
      durationMs: 0,
      lyrics: [],
    });
  },

  toggleFavorite: async (track) => {
    const favs = get().favorites;
    const exists = favs.some((f) => f.id === track.id);
    const next = exists ? favs.filter((f) => f.id !== track.id) : [{ ...track, isFavorite: true }, ...favs];
    set({ favorites: next });
    if (window.onkyo) await window.onkyo.saveFavorites(next);
    get().showToast(exists ? `已取消喜欢《${track.title}》` : `已加入我喜欢《${track.title}》`);
  },

  addFavoritesBatch: async (tracks) => {
    const favs = get().favorites;
    const existing = new Set(favs.map((f) => f.id));
    const toAdd = tracks.filter((t) => !existing.has(t.id)).map((t) => ({ ...t, isFavorite: true }));
    if (toAdd.length === 0) {
      get().showToast('所选歌曲已在「我喜欢」中');
      return;
    }
    const next = [...toAdd, ...favs];
    set({ favorites: next });
    if (window.onkyo) await window.onkyo.saveFavorites(next);
    get().showToast(`已将 ${toAdd.length} 首歌曲加入「我喜欢」`);
  },

  createPlaylist: async (name) => {
    const now = Date.now();
    const pl: UserPlaylist = {
      id: `pl_${now}_${Math.random().toString(36).slice(2, 7)}`,
      name: name.trim() || '新建歌单',
      originPlatform: 'local',
      createdAt: now,
      updatedAt: now,
      items: [],
    };
    const next = [pl, ...get().playlists];
    set({ playlists: next });
    if (window.onkyo) await window.onkyo.savePlaylists(next);
    get().showToast(`已创建歌单「${pl.name}」`);
    return pl;
  },

  deletePlaylist: async (playlistId) => {
    const target = get().playlists.find((p) => p.id === playlistId);
    const next = get().playlists.filter((p) => p.id !== playlistId);
    set({ playlists: next });
    if (window.onkyo) await window.onkyo.savePlaylists(next);
    if (get().currentRoute.view === 'playlist' && (get().currentRoute as { playlistId: string }).playlistId === playlistId) {
      get().navigate({ view: 'recommend' });
    }
    if (target) get().showToast(`已删除歌单「${target.name}」`);
  },

  renamePlaylist: async (playlistId, newName) => {
    const clean = newName.trim();
    if (!clean) return;
    const next = get().playlists.map((p) =>
      p.id === playlistId ? { ...p, name: clean, updatedAt: Date.now() } : p
    );
    set({ playlists: next });
    if (window.onkyo) await window.onkyo.savePlaylists(next);
  },

  addTracksToPlaylist: async (playlistId, tracks) => {
    let added = 0;
    const next = get().playlists.map((pl) => {
      if (pl.id !== playlistId) return pl;
      const existingIds = new Set(pl.items.map((r) => r.track?.id).filter(Boolean));
      const newRows: PlaylistTrackRow[] = [];
      for (let i = 0; i < tracks.length; i++) {
        const t = tracks[i];
        if (existingIds.has(t.id)) continue;
        existingIds.add(t.id);
        newRows.push({
          rowId: `row_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
          rawTitle: t.title,
          rawArtist: t.artist,
          rawDurationMs: t.durationMs || 0,
          matchStatus: 'matched',
          track: t,
        });
      }
      added = newRows.length;
      if (added === 0) return pl;
      return {
        ...pl,
        coverUrl: pl.coverUrl || newRows.find((r) => r.track?.coverUrl)?.track?.coverUrl,
        updatedAt: Date.now(),
        items: [...newRows, ...pl.items],
      };
    });
    if (added > 0) {
      set({ playlists: next });
      if (window.onkyo) await window.onkyo.savePlaylists(next);
      const plName = next.find((p) => p.id === playlistId)?.name || '歌单';
      get().showToast(`已添加 ${added} 首到「${plName}」`);
    } else {
      get().showToast('歌曲已在该歌单中');
    }
    return added;
  },

  removePlaylistRows: async (playlistId, rowIds) => {
    const idSet = new Set(rowIds);
    const next = get().playlists.map((pl) => {
      if (pl.id !== playlistId) return pl;
      return {
        ...pl,
        updatedAt: Date.now(),
        items: pl.items.filter((r) => !idSet.has(r.rowId)),
      };
    });
    set({ playlists: next });
    if (window.onkyo) await window.onkyo.savePlaylists(next);
    get().showToast(`已从歌单移除 ${rowIds.length} 首歌曲`);
  },

  replacePlaylistRowTrack: async (playlistId, rowId, track) => {
    const next = get().playlists.map((pl) => {
      if (pl.id !== playlistId) return pl;
      return {
        ...pl,
        updatedAt: Date.now(),
        items: pl.items.map((r) =>
          r.rowId === rowId
            ? { ...r, matchStatus: 'manual' as const, track, rawDurationMs: track.durationMs || r.rawDurationMs }
            : r
        ),
      };
    });
    set({ playlists: next });
    if (window.onkyo) await window.onkyo.savePlaylists(next);
    get().showToast(`已成功换源：《${track.title}》`);
  },

  registerImportedPlaylist: (pl) => {
    set((s) => ({
      playlists: [pl, ...s.playlists.filter((p) => p.id !== pl.id)],
    }));
    get().navigate({ view: 'playlist', playlistId: pl.id });
    get().showToast(`成功导入歌单「${pl.name}」（${pl.items.length} 首）`);
  },

  clearHistory: async () => {
    if (window.onkyo) await window.onkyo.clearHistory();
    set({ recentHistory: [] });
    get().showToast('已清空最近播放记录');
  },

  addSearchHistory: async (q) => {
    if (!q.trim()) return;
    if (window.onkyo) {
      const next = await window.onkyo.pushSearchHistory(q);
      set({ searchHistory: next });
    } else {
      set((s) => ({ searchHistory: [q, ...s.searchHistory.filter((x) => x !== q)].slice(0, 20) }));
    }
  },

  clearSearchHistory: async () => {
    if (window.onkyo) await window.onkyo.clearSearchHistory();
    set({ searchHistory: [] });
  },

  downloadTrack: async (track) => {
    if (!window.onkyo) return;
    get().showToast(`正在下载缓存《${track.title}》...`);
    try {
      const res = await window.onkyo.downloadTrack(track);
      set({ cachedTracks: res.cachedTracks });
      get().showToast(`离线缓存完成：《${track.title}》`);
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '下载失败');
    }
  },

  removeCachedTrack: async (trackId) => {
    if (!window.onkyo) return;
    const next = await window.onkyo.removeCachedTrack(trackId);
    set({ cachedTracks: next });
    get().showToast('已删除离线缓存文件');
  },

  clearAllCache: async () => {
    if (!window.onkyo) return;
    const next = await window.onkyo.clearAllCache();
    set({ cachedTracks: next });
    get().showToast('已清空全部离线音频缓存');
  },

  addLocalFolder: async () => {
    if (!window.onkyo) return;
    const res = await window.onkyo.addLocalFolder();
    if (res) {
      set({ localFolders: res.localFolders, localTracks: res.localTracks });
      get().showToast(`扫描完成，共发现 ${res.localTracks.length} 首本地音乐`);
    }
  },

  removeLocalFolder: async (folder) => {
    if (!window.onkyo) return;
    const res = await window.onkyo.removeLocalFolder(folder);
    set({ localFolders: res.localFolders, localTracks: res.localTracks });
  },

  rescanLocalFolders: async () => {
    if (!window.onkyo) return;
    const res = await window.onkyo.rescanLocalFolders();
    set({ localFolders: res.localFolders, localTracks: res.localTracks });
    get().showToast(`本地曲库已刷新：${res.localTracks.length} 首`);
  },

  setPlugins: async (plugins) => {
    if (window.onkyo) {
      const saved = await window.onkyo.savePlugins(plugins);
      set({ plugins: saved });
    } else {
      set({ plugins });
    }
  },

  loadDiscovery: async (category, force = false) => {
    const cached = get().discoveryByCategory[category];
    if (!force && cached && cached.length > 0) return cached;
    set({ loadingDiscovery: true });
    try {
      const list = window.onkyo ? await window.onkyo.fetchDiscovery(category) : [];
      set((s) => ({
        discoveryByCategory: { ...s.discoveryByCategory, [category]: list },
        loadingDiscovery: false,
      }));
      return list;
    } catch {
      set({ loadingDiscovery: false });
      return [];
    }
  },

  toggleDesktopLyrics: async () => {
    const next = !get().settings.desktopLyricsEnabled;
    if (window.onkyo) {
      await window.onkyo.toggleDesktopLyrics(next);
    }
    set((s) => ({ settings: { ...s.settings, desktopLyricsEnabled: next } }));
    lastLyricKey = '';
    pushDesktopLyricIfEnabled(get(), get().positionMs);
    get().showToast(next ? '已开启桌面悬浮歌词' : '已关闭桌面悬浮歌词');
  },

  toggleDesktopLyricsLock: async () => {
    const next = !get().settings.desktopLyricsLocked;
    if (window.onkyo) {
      await window.onkyo.setDesktopLyricsLocked(next);
    }
    set((s) => ({ settings: { ...s.settings, desktopLyricsLocked: next } }));
    lastLyricKey = '';
    pushDesktopLyricIfEnabled(get(), get().positionMs);
  },

  openFullPlayer: (mode) =>
    set((s) => ({
      fullPlayerVisible: true,
      fullPlayerMode: mode ?? s.fullPlayerMode,
    })),
  closeFullPlayer: () => set({ fullPlayerVisible: false }),
  setFullPlayerMode: (mode) => set({ fullPlayerMode: mode }),
  setQueueDrawerOpen: (open) => set({ queueDrawerOpen: open }),
  setThemePickerOpen: (open) => set({ themePickerOpen: open }),
  setImportModalOpen: (open) => set({ importModalOpen: open }),
  setCreatePlaylistOpen: (open) => set({ createPlaylistOpen: open }),
  setContextMenu: (menu) => set({ contextMenu: menu }),
  setRematchTarget: (target) => set({ rematchTarget: target }),

  checkForUpdate: async (manual = true) => {
    if (!window.onkyo || get().checkingUpdate) return null;
    set({ checkingUpdate: true, updateError: null });
    try {
      const res = await window.onkyo.checkForUpdate();
      set({ checkingUpdate: false, availableUpdate: res });
      if (res.hasUpdate) {
        const ignored = get().settings.ignoredUpdateVersion;
        if (manual || ignored !== res.latestVersion) {
          set({ updateModalOpen: true });
        }
      } else if (manual) {
        get().showToast(`当前已是最新版本 v${res.currentVersion}`);
      }
      return res;
    } catch (err) {
      const raw = err instanceof Error ? err.message : '检查更新失败';
      const clean = raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, '');
      set({ checkingUpdate: false, updateError: clean });
      if (manual) get().showToast(clean);
      return null;
    }
  },

  startUpdateDownload: async () => {
    const upd = get().availableUpdate;
    if (!upd || !window.onkyo || get().downloadingUpdate) return;
    set({
      downloadingUpdate: true,
      downloadProgress: {
        bytesWritten: 0,
        totalBytes: 0,
        percent: 0,
        speedBytesPerSec: 0,
        usingMirror: true,
        mirrorLabel: '正在连接高速更新线路...',
      },
      downloadedInstallerPath: null,
      updateError: null,
    });
    try {
      const filePath = await window.onkyo.downloadUpdate(upd.downloadUrl, upd.latestVersion);
      set({
        downloadingUpdate: false,
        downloadedInstallerPath: filePath,
      });
      get().showToast(`新版 v${upd.latestVersion} 已下载完成，点击立即更新并重启`);
    } catch (err) {
      const raw = err instanceof Error ? err.message : '下载更新失败';
      const clean = raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, '');
      set({
        downloadingUpdate: false,
        downloadProgress: null,
        updateError: clean === '已取消下载更新' ? null : clean,
      });
      if (clean === '已取消下载更新') {
        get().showToast('已取消下载');
      }
    }
  },

  cancelUpdateDownload: async () => {
    if (!window.onkyo) return;
    await window.onkyo.cancelUpdateDownload();
    set({ downloadingUpdate: false, downloadProgress: null });
  },

  installDownloadedUpdate: async () => {
    const filePath = get().downloadedInstallerPath;
    const latestVersion = get().availableUpdate?.latestVersion || '';
    if (!filePath || !window.onkyo || get().installingUpdate) return;
    set({ installingUpdate: true, updateError: null });
    try {
      await window.onkyo.installUpdate(filePath, latestVersion);
    } catch (err) {
      const raw = err instanceof Error ? err.message : '启动更新失败';
      set({
        installingUpdate: false,
        updateError: raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, ''),
      });
    }
  },

  ignoreAvailableUpdate: () => {
    const ver = get().availableUpdate?.latestVersion;
    if (ver) {
      void get().updateSettings({ ignoredUpdateVersion: ver });
    }
    set({ updateModalOpen: false });
  },

  setUpdateModalOpen: (open) => set({ updateModalOpen: open }),
}));
