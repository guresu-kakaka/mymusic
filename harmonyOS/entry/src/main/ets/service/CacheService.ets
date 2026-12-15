import { request } from '@kit.BasicServicesKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { common } from '@kit.AbilityKit';
import { CachedTrack, TrackItem } from '../model/Types';
import { StorageService } from '../store/StorageService';

export interface CacheStats {
  count: number;
  bytes: number;
}

export interface CachedFd {
  fd: number;
  size: number;
}

function sanitizeFilename(input: string): string {
  return input.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
}

function guessExtension(url: string): string {
  if (/\.flac(\?|$)/i.test(url) || url.toLowerCase().includes('flac')) {
    return 'flac';
  }
  if (/\.ogg(\?|$)/i.test(url) || url.toLowerCase().includes('ogg')) {
    return 'ogg';
  }
  if (/\.m4a(\?|$)/i.test(url) || url.toLowerCase().includes('m4a')) {
    return 'm4a';
  }
  return 'mp3';
}

/**
 * 离线音频缓存：下载到应用沙箱 audio_cache，记录元数据与大小；
 * 播放时优先命中本地 file:// 路径。对齐安卓 cacheManager。
 */
export class CacheService {
  private static instance: CacheService | null = null;
  private context: common.UIAbilityContext | null = null;
  private dir: string = '';
  private tasks: Map<string, request.DownloadTask> = new Map();

  static getInstance(): CacheService {
    if (!CacheService.instance) {
      CacheService.instance = new CacheService();
    }
    return CacheService.instance;
  }

  init(context: common.UIAbilityContext): void {
    this.context = context;
    this.dir = `${context.filesDir}/audio_cache`;
    this.ensureDir();
  }

  private ensureDir(): void {
    if (!this.dir) {
      return;
    }
    try {
      if (!fs.accessSync(this.dir)) {
        fs.mkdirSync(this.dir, true);
      }
    } catch {
      // 目录创建失败时下载会报错，由调用方提示。
    }
  }

  private findRecord(id: string): CachedTrack | null {
    const list = StorageService.getInstance().loadCachedTracks();
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        return list[i];
      }
    }
    return null;
  }

  /** 返回可直接交给 AVPlayer 的 file:// URL；文件丢失时清理失效记录。 */
  getPlayableUrl(id: string): string | null {
    const record = this.findRecord(id);
    if (!record) {
      return null;
    }
    try {
      if (fs.accessSync(record.path)) {
        return `file://${record.path}`;
      }
    } catch {
      // 文件已被系统清理，移除数据库记录。
    }
    StorageService.getInstance().removeCachedTrack(id);
    return null;
  }

  /**
   * 以只读方式打开缓存文件，返回 AVPlayer fdSrc 所需的 fd 与大小。
   * AVPlayer 不接受 file:// 路径，本地播放必须走文件描述符。
   * 文件损坏/被清理时移除失效记录并返回 null，由调用方回退在线解析。
   */
  openCachedFd(id: string): CachedFd | null {
    const record = this.findRecord(id);
    if (!record) {
      return null;
    }
    try {
      const stat = fs.statSync(record.path);
      if (!stat || stat.size <= 0) {
        throw new Error('empty cache file');
      }
      const file = fs.openSync(record.path, fs.OpenMode.READ_ONLY);
      return { fd: file.fd, size: stat.size };
    } catch {
      StorageService.getInstance().removeCachedTrack(id);
      return null;
    }
  }

  closeCachedFd(fd: number): void {
    if (fd < 0) {
      return;
    }
    try {
      fs.closeSync(fd);
    } catch {
      // 已关闭或句柄失效时忽略。
    }
  }

  isCached(id: string): boolean {
    return this.getPlayableUrl(id) !== null;
  }

  async downloadTrack(
    track: TrackItem,
    audioUrl: string,
    onProgress?: (ratio: number) => void
  ): Promise<CachedTrack> {
    if (!this.context) {
      throw new Error('缓存服务未初始化');
    }
    this.ensureDir();

    const existing = this.findRecord(track.id);
    if (existing) {
      try {
        if (fs.accessSync(existing.path)) {
          return existing;
        }
      } catch {
        // 旧文件失效，继续重新下载。
      }
    }

    const ext = guessExtension(audioUrl);
    const filePath = `${this.dir}/${sanitizeFilename(track.id)}.${ext}`;
    const config: request.DownloadConfig = {
      url: audioUrl,
      filePath: filePath,
      enableMetered: true,
      enableRoaming: true,
    };

    const task = await request.downloadFile(this.context, config);
    this.tasks.set(track.id, task);

    return new Promise<CachedTrack>((resolve, reject) => {
      task.on('progress', (receivedSize: number, totalSize: number) => {
        if (totalSize > 0 && onProgress) {
          onProgress(receivedSize / totalSize);
        }
      });
      task.on('complete', () => {
        this.tasks.delete(track.id);
        let size = 0;
        try {
          size = fs.statSync(filePath).size;
        } catch {
          size = 0;
        }
        const record: CachedTrack = {
          id: track.id,
          title: track.title,
          artist: track.artist,
          album: track.album,
          coverUrl: track.coverUrl,
          path: filePath,
          size: size,
          cachedAt: Date.now(),
        };
        StorageService.getInstance().upsertCachedTrack(record);
        resolve(record);
      });
      task.on('fail', (code: number) => {
        this.tasks.delete(track.id);
        reject(new Error(`音频下载失败（${code}）`));
      });
    });
  }

  removeTrack(id: string): void {
    const record = this.findRecord(id);
    if (record) {
      try {
        fs.unlinkSync(record.path);
      } catch {
        // 文件可能已不存在。
      }
    }
    StorageService.getInstance().removeCachedTrack(id);
  }

  clearAll(): void {
    if (this.dir) {
      try {
        const names = fs.listFileSync(this.dir);
        for (let i = 0; i < names.length; i++) {
          try {
            fs.unlinkSync(`${this.dir}/${names[i]}`);
          } catch {
            // 忽略单个文件删除失败。
          }
        }
      } catch {
        // 目录不存在时忽略。
      }
    }
    StorageService.getInstance().clearCachedTracks();
  }

  stats(): CacheStats {
    const list = StorageService.getInstance().loadCachedTracks();
    let bytes = 0;
    for (let i = 0; i < list.length; i++) {
      bytes += list[i].size;
    }
    const result: CacheStats = { count: list.length, bytes: bytes };
    return result;
  }
}
