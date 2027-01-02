import { PermissionsAndroid, Platform } from 'react-native';
import TrackPlayer, {
  AppKilledPlaybackBehavior,
  Capability,
  RepeatMode as RNTPRepeatMode,
} from 'react-native-track-player';
import { LocalTrack, RepeatMode } from '@/types';
import { localTrackToMeta, PlayHistoryRepo, TrackRepo } from '@/db/repositories';
import { PluginManager } from '@/plugins/manager';
import { resolveBilibiliProgressiveMp4 } from '@/plugins/builtin/bilibiliAudioPlugin';
import { AKColors } from '@/theme/tokens';
import { CacheManager } from './cacheManager';
import { parseLrc } from './lrcParser';
import { extractPodcastExtra } from '@/services/podcast/podcastTranslator';

const DEFAULT_MEDIA_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

interface ActivePlaybackRecoveryState {
  trackId: string;
  resolvedPluginId: string;
  triedPlugins: Set<string>;
  remainingFallbackUrls: string[];
  headers?: Record<string, string>;
  mimeType?: string;
  biliBvid?: string;
  triedProgressiveMp4: boolean;
  attempts: number;
}

let activeRecoveryState: ActivePlaybackRecoveryState | null = null;
let isPlayerInitialized = false;
let notificationPermRequested = false;

async function ensureAndroidNotificationPermission(): Promise<void> {
  if (Platform.OS !== 'android' || notificationPermRequested) return;
  notificationPermRequested = true;
  if (Number(Platform.Version) < 33) return;
  try {
    const perm = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
    if (!perm) return;
    const granted = await PermissionsAndroid.check(perm);
    if (!granted) {
      await PermissionsAndroid.request(perm, {
        title: '开启后台播放通知栏权限',
        message:
          'Android / 小米澎湃 OS 需要通知栏媒体控制权限，才能在锁屏与后台持续播放音乐不被系统清理。',
        buttonPositive: '允许',
        buttonNegative: '稍后',
      });
    }
  } catch {
    // Ignore permission request errors on unsupported devices
  }
}

export async function ensureTrackPlayerReady(): Promise<void> {
  await ensureAndroidNotificationPermission();
  if (isPlayerInitialized) return;
  try {
    await TrackPlayer.setupPlayer({
      autoHandleInterruptions: true,
    });
    const caps = [
      Capability.Play,
      Capability.Pause,
      Capability.SkipToNext,
      Capability.SkipToPrevious,
      Capability.SeekTo,
      Capability.Stop,
    ];
    await TrackPlayer.updateOptions({
      android: {
        appKilledPlaybackBehavior:
          AppKilledPlaybackBehavior.ContinuePlayback,
        alwaysPauseOnInterruption: false,
      },
      capabilities: caps,
      notificationCapabilities: caps,
      compactCapabilities: [
        Capability.Play,
        Capability.Pause,
        Capability.SkipToNext,
      ],
      progressUpdateEventInterval: 1,
    });
    isPlayerInitialized = true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('already')) {
      isPlayerInitialized = true;
      return;
    }
    throw err;
  }
}

export async function extractCoverAccentColor(
  coverUrl?: string | null
): Promise<string> {
  if (!coverUrl) return AKColors.cyan;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { getColors } = require('react-native-image-colors') as {
      getColors: (
        uri: string,
        cfg: { fallback: string; cache: boolean; key: string }
      ) => Promise<{
        platform: string;
        vibrant?: string;
        dominant?: string;
        primary?: string;
        detail?: string;
      }>;
    };
    const colors = await getColors(coverUrl, {
      fallback: AKColors.cyan,
      cache: true,
      key: coverUrl,
    });
    return (
      colors.vibrant ||
      colors.primary ||
      colors.dominant ||
      colors.detail ||
      AKColors.cyan
    );
  } catch {
    return AKColors.cyan;
  }
}

async function loadAndPlayUrlInTrackPlayer(
  track: LocalTrack,
  url: string,
  headers?: Record<string, string>,
  mimeType?: string
): Promise<void> {
  const userAgent = headers?.['User-Agent'] || DEFAULT_MEDIA_USER_AGENT;
  await TrackPlayer.reset();
  await TrackPlayer.add({
    id: track.id,
    url,
    title: track.title,
    artist: track.artist,
    album: track.album ?? undefined,
    artwork: track.coverUrl ?? undefined,
    duration: track.durationMs > 0 ? track.durationMs / 1000 : undefined,
    headers,
    userAgent,
    contentType: mimeType,
  });
  await TrackPlayer.play();
}

export async function resolveAndPlayTrack(
  track: LocalTrack,
  onFallbackNotice?: (msg: string) => void
): Promise<{
  playedUrl: string;
  usedFallback: boolean;
  fromCache: boolean;
}> {
  await ensureTrackPlayerReady();

  // 1. Offline local cache takes top priority
  const cachedPath = await CacheManager.verifyCachedPath(track);
  let playedUrl = cachedPath;
  let headers: Record<string, string> | undefined;
  let mimeType: string | undefined;
  let usedFallback = false;
  let fromCache = Boolean(cachedPath);

  activeRecoveryState = null;

  if (!playedUrl) {
    // Direct stream playback for podcast RSS audio enclosures
    if (track.pluginId === 'builtin_podcast') {
      const podExtra = extractPodcastExtra(track);
      if (!podExtra?.audioUrl) {
        throw new Error(`播客《${track.title}》缺少音频链接`);
      }
      playedUrl = podExtra.audioUrl;
      headers = { 'User-Agent': 'LuminaMusic/1.1 PodcastClient' };
    } else {
      const meta = localTrackToMeta(track);
      const resolved = await PluginManager.resolveMediaSourceWithFallback(meta, 8);
      if (!resolved) {
        throw new Error(`所有已启用音源均无法播放《${track.title}》`);
      }
      playedUrl = resolved.source.url;
      headers = resolved.source.headers;
      mimeType = resolved.source.mimeType;
      usedFallback = resolved.usedFallback;

      activeRecoveryState = {
        trackId: track.id,
        resolvedPluginId: resolved.resolvedPluginId,
        triedPlugins: new Set([resolved.resolvedPluginId]),
        remainingFallbackUrls: [...(resolved.source.fallbackUrls ?? [])],
        headers,
        mimeType,
        biliBvid: resolved.source.biliBvid,
        triedProgressiveMp4: false,
        attempts: 0,
      };

      if (usedFallback) {
        onFallbackNotice?.(`原音源不可用，已自动切换至 ${resolved.resolvedPluginId}`);
      }
    }
  }

  await loadAndPlayUrlInTrackPlayer(track, playedUrl, headers, mimeType);

  return { playedUrl, usedFallback, fromCache };
}

/**
 * Automatic ExoPlayer runtime recovery: if an audio stream URL fails asynchronously inside
 * Android ExoPlayer (403/410/502/codec error on .m4s or edge CDN), transparently fail over to:
 *   1. Backup CDN URL (e.g. Bilibili backup mirror)
 *   2. Bilibili progressive MP4 (platform=html5) if .m4s failed on older ExoPlayer
 *   3. Next alternative music plugin (excluding failed plugin)
 */
export async function tryRecoverPlaybackError(
  track: LocalTrack,
  onStatus?: (msg: string) => void
): Promise<boolean> {
  if (!track || track.pluginId === 'builtin_podcast' || track.cachedPath) {
    return false;
  }
  const st = activeRecoveryState;
  if (!st || st.trackId !== track.id || st.attempts >= 3) {
    return false;
  }
  st.attempts += 1;

  // 1. Try next backup CDN URL from the same resolved source (instant, 0 API calls)
  if (st.remainingFallbackUrls.length > 0) {
    const nextUrl = st.remainingFallbackUrls.shift()!;
    onStatus?.('主节点异常，正在秒切备用线路...');
    await loadAndPlayUrlInTrackPlayer(track, nextUrl, st.headers, st.mimeType);
    return true;
  }

  // 2. If Bilibili DASH .m4s failed on ExoPlayer, try Bilibili progressive MP4 (100% ExoPlayer compatible!)
  if (st.biliBvid && !st.triedProgressiveMp4) {
    st.triedProgressiveMp4 = true;
    const mp4 = await resolveBilibiliProgressiveMp4(st.biliBvid);
    if (mp4?.url) {
      onStatus?.('正在切换兼容流播放...');
      await loadAndPlayUrlInTrackPlayer(track, mp4.url, mp4.headers, 'video/mp4');
      return true;
    }
  }

  // 3. Evict broken stream from cache and re-resolve from remaining enabled plugins
  const meta = localTrackToMeta(track);
  PluginManager.invalidateMediaCache(meta);
  const nextResolved = await PluginManager.resolveMediaSourceWithFallback(
    meta,
    8,
    st.triedPlugins
  );
  if (!nextResolved?.source?.url) {
    return false;
  }

  st.resolvedPluginId = nextResolved.resolvedPluginId;
  st.triedPlugins.add(nextResolved.resolvedPluginId);
  st.remainingFallbackUrls = [...(nextResolved.source.fallbackUrls ?? [])];
  st.headers = nextResolved.source.headers;
  st.mimeType = nextResolved.source.mimeType;
  st.biliBvid = nextResolved.source.biliBvid;
  st.triedProgressiveMp4 = false;

  onStatus?.(`线路异常，已自动切换至 ${nextResolved.resolvedPluginId}`);
  await loadAndPlayUrlInTrackPlayer(
    track,
    nextResolved.source.url,
    nextResolved.source.headers,
    nextResolved.source.mimeType
  );
  return true;
}

export async function syncNativeRepeatMode(mode: RepeatMode): Promise<void> {
  await ensureTrackPlayerReady();
  if (mode === 'track') {
    await TrackPlayer.setRepeatMode(RNTPRepeatMode.Track);
  } else {
    await TrackPlayer.setRepeatMode(RNTPRepeatMode.Off);
  }
}

export async function syncPlaybackRate(rate: number): Promise<void> {
  await ensureTrackPlayerReady();
  const safeRate = Math.min(2.0, Math.max(0.5, rate));
  try {
    await TrackPlayer.setRate(safeRate);
  } catch {
    // Ignore unsupported platform rate errors
  }
}

export async function loadLyricsForTrack(track: LocalTrack) {
  if (track.pluginId === 'builtin_podcast') return [];
  const raw = await PluginManager.fetchLyric(localTrackToMeta(track));
  return parseLrc(raw);
}

export async function recordTrackHistory(
  track: LocalTrack,
  playDurationMs: number,
  completed: boolean,
  skipped: boolean
): Promise<void> {
  try {
    await PlayHistoryRepo.record({
      trackId: track.id,
      playDurationMs: Math.max(0, Math.round(playDurationMs)),
      completed,
      skipped,
    });
  } catch (err) {
    console.warn('[PlayerController] Failed to write play history:', err);
  }
}

export async function cacheTrackOffline(
  track: LocalTrack,
  onProgress?: (ratio: number) => void
): Promise<LocalTrack> {
  const existing = await CacheManager.verifyCachedPath(track);
  if (existing) return track;

  let mediaSource: { url: string; headers?: Record<string, string> } | null = null;
  if (track.pluginId === 'builtin_podcast') {
    const podExtra = extractPodcastExtra(track);
    if (podExtra?.audioUrl) {
      mediaSource = {
        url: podExtra.audioUrl,
        headers: { 'User-Agent': 'LuminaMusic/1.1 PodcastClient' },
      };
    }
  } else {
    const resolved = await PluginManager.resolveMediaSourceWithFallback(
      localTrackToMeta(track),
      8
    );
    mediaSource = resolved?.source ?? null;
  }
  if (!mediaSource) {
    throw new Error('无法解析音频流地址，缓存失败');
  }

  const { path, size } = await CacheManager.downloadTrack(
    track,
    mediaSource,
    onProgress
  );
  const updated = await TrackRepo.getById(track.id);
  return (
    updated ?? {
      ...track,
      cachedPath: path,
      cacheSize: size,
    }
  );
}
