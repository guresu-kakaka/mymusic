import * as FileSystem from 'expo-file-system';
import { LocalTrack, MediaSourceResult } from '@/types';
import { TrackRepo } from '@/db/repositories';

const CACHE_DIR = `${FileSystem.documentDirectory ?? ''}audio_cache/`;

function sanitizeFilename(input: string): string {
  return input.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
}

function guessExtension(source: MediaSourceResult): string {
  if (source.mimeType?.includes('flac') || /\.flac(\?|$)/i.test(source.url)) {
    return 'flac';
  }
  if (source.mimeType?.includes('ogg') || /\.ogg(\?|$)/i.test(source.url)) {
    return 'ogg';
  }
  if (source.mimeType?.includes('mp4') || /\.m4a(\?|$)/i.test(source.url)) {
    return 'm4a';
  }
  return 'mp3';
}

export const CacheManager = {
  async ensureDir(): Promise<void> {
    if (!FileSystem.documentDirectory) return;
    const info = await FileSystem.getInfoAsync(CACHE_DIR);
    if (!info.exists) {
      await FileSystem.makeDirectoryAsync(CACHE_DIR, { intermediates: true });
    }
  },

  async verifyCachedPath(track: LocalTrack): Promise<string | null> {
    if (!track.cachedPath) return null;
    try {
      const info = await FileSystem.getInfoAsync(track.cachedPath);
      if (info.exists && !info.isDirectory) {
        return track.cachedPath;
      }
      await TrackRepo.updateCacheInfo(track.id, null, 0);
      return null;
    } catch {
      return null;
    }
  },

  async downloadTrack(
    track: LocalTrack,
    source: MediaSourceResult,
    onProgress?: (ratio: number) => void
  ): Promise<{ path: string; size: number }> {
    await this.ensureDir();
    const ext = guessExtension(source);
    const targetUri = `${CACHE_DIR}${sanitizeFilename(track.id)}.${ext}`;

    const downloadResumable = FileSystem.createDownloadResumable(
      source.url,
      targetUri,
      { headers: source.headers },
      (progress) => {
        if (progress.totalBytesExpectedToWrite > 0) {
          onProgress?.(
            progress.totalBytesWritten / progress.totalBytesExpectedToWrite
          );
        }
      }
    );

    const result = await downloadResumable.downloadAsync();
    if (!result || result.status < 200 || result.status >= 300) {
      throw new Error(`音频缓存下载失败（HTTP ${result?.status ?? 'ERR'}）`);
    }

    const fileInfo = await FileSystem.getInfoAsync(result.uri);
    const size = fileInfo.exists && 'size' in fileInfo ? fileInfo.size ?? 0 : 0;

    await TrackRepo.updateCacheInfo(track.id, result.uri, size);
    return { path: result.uri, size };
  },

  async removeTrackCache(track: LocalTrack): Promise<void> {
    if (track.cachedPath) {
      try {
        await FileSystem.deleteAsync(track.cachedPath, { idempotent: true });
      } catch {
        // Ignore deletion failure
      }
    }
    await TrackRepo.updateCacheInfo(track.id, null, 0);
  },

  async getStats(): Promise<{ count: number; totalBytes: number }> {
    const cached = await TrackRepo.listCached();
    const totalBytes = cached.reduce((acc, t) => acc + (t.cacheSize || 0), 0);
    return { count: cached.length, totalBytes };
  },

  async clearAll(): Promise<void> {
    try {
      await FileSystem.deleteAsync(CACHE_DIR, { idempotent: true });
    } catch {
      // Ignore if directory does not exist
    }
    await TrackRepo.clearAllCacheRecords();
  },
};
