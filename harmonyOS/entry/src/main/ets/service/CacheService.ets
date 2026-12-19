import { i18n } from './I18n';
import { request } from '@kit.BasicServicesKit';
import { fileIo as fs, picker } from '@kit.CoreFileKit';
import { common } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { CachedTrack, TrackItem } from '../model/Types';
import { StorageService } from '../store/StorageService';

const LOG_DOMAIN = 0x0000;
const LOG_TAG = 'MymusicCache';

interface CacheErrorLike {
  code?: number;
  name?: string;
  message?: string;
}

function logInfo(msg: string): void {
  hilog.info(LOG_DOMAIN, LOG_TAG, '%{public}s', msg);
}

function errDetail(e: Object): string {
  if (!e) {
    return '';
  }
  const err = e as CacheErrorLike;
  if (err && err.message) {
    return `code=${err.code ?? '?'} name=${err.name ?? ''} msg=${err.message}`;
  }
  return String(e);
}

function logError(msg: string, e?: Object): void {
  hilog.error(LOG_DOMAIN, LOG_TAG, '%{public}s: %{public}s', msg, e ? errDetail(e) : '');
}

function errMsg(e: Object): string {
  const err = e as Error;
  return err && err.message ? err.message : String(e);
}

export interface CacheStats {
  count: number;
  bytes: number;
}

export interface CachedFd {
  fd: number;
  size: number;
}

export interface CacheExportResult {
  exported: number;
  failed: number;
  missing: number;
  cancelled: boolean;
  failedTitles: string[];
}

interface ExportJob {
  rec: CachedTrack;
  src: string;
  filename: string;
}

function sanitizeFilename(input: string): string {
  return input.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
}

// 清理歌名/歌手里的文件系统非法字符，避免导出时文件名异常。
function safeNamePart(input: string): string {
  const cleaned = (input || '')
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 60) : 'unknown';
}

// 导出文件名：“歌名 - 歌手_歌曲ID后8位.ext”，ID 后缀防止同名覆盖。
function buildAudioFilename(title: string, artist: string, id: string, ext: string): string {
  const t = safeNamePart(title);
  const a = safeNamePart(artist);
  let base = (a && a !== 'unknown') ? `${t} - ${a}` : t;
  base = base.slice(0, 70);
  const idPart = sanitizeFilename(id).slice(-8);
  return `${base}_${idPart}.${ext}`;
}

function extFromPath(path: string, fallback: string): string {
  const m = /\.([a-zA-Z0-9]{2,4})$/.exec(path);
  return m ? m[1].toLowerCase() : fallback;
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
 * 播放时优先命中本地文件。需要在系统文件管理中查看时，用 exportTracks 导出。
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
      // recursive=true 时目录已存在不会抛错；不能先 accessSync，因为不存在时它会 throw。
      fs.mkdirSync(this.dir, true);
    } catch (e) {
      logError('ensureDir failed', e);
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
        // 历史记录可能已是 file://docs/... URI，不能再拼前缀。
        return record.path.startsWith('file://') ? record.path : `file://${record.path}`;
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
    } catch (e) {
      logError(`openCachedFd failed: ${id} path=${record.path}`, e);
      // 仅沙箱文件确认丢失时清理记录；URI 可能只是授权临时失效，保留记录以便重试。
      if (!record.path.startsWith('file://')) {
        StorageService.getInstance().removeCachedTrack(id);
      }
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
      throw new Error(i18n.str($r('app.string.cache_001')));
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
    const filename = buildAudioFilename(track.title, track.artist, track.id, ext);
    const sandboxPath = `${this.dir}/${filename}`;
    const config: request.DownloadConfig = {
      url: audioUrl,
      filePath: sandboxPath,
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
        this.persistDownloadedFile(track, sandboxPath, resolve, reject);
      });
      task.on('fail', (code: number) => {
        this.tasks.delete(track.id);
        reject(new Error(i18n.format($r('app.string.cache_002'), code)));
      });
    });
  }

  // 下载完成：校验非空后写入缓存记录。
  private persistDownloadedFile(
    track: TrackItem,
    sandboxPath: string,
    resolve: (record: CachedTrack) => void,
    reject: (error: Error) => void
  ): void {
    let size = 0;
    try {
      size = fs.statSync(sandboxPath).size;
    } catch {
      size = 0;
    }
    if (size <= 0) {
      reject(new Error(i18n.str($r('app.string.cache_003'))));
      return;
    }

    const record: CachedTrack = {
      id: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      coverUrl: track.coverUrl,
      path: sandboxPath,
      size: size,
      cachedAt: Date.now(),
    };
    StorageService.getInstance().upsertCachedTrack(record);
    resolve(record);
  }

  /**
   * 把缓存音频通过系统“保存文件”选择器导出到用户指定位置（文件管理可见）。
   * 系统保存选择器会预置空文件并返回已授权 URI（autoCreateEmptyFile 默认 true），
   * 因此这里只需用 fd 把源文件内容写入目标 URI；不要对 docs URI 自行 CREATE，
   * 否则在手机端会报 13900002/13900001。支持一次批量导出（newFileNames 多个）。
   * 用户取消时 cancelled=true，不视为错误。
   */
  async exportTracks(ids: string[]): Promise<CacheExportResult> {
    const cancelledResult = (missing: number): CacheExportResult => {
      return { exported: 0, failed: 0, missing, cancelled: true, failedTitles: [] };
    };
    if (!this.context || ids.length === 0) {
      return { exported: 0, failed: 0, missing: 0, cancelled: false, failedTitles: [] };
    }

    const all = StorageService.getInstance().loadCachedTracks();
    const jobs: ExportJob[] = [];
    const usedNames = new Set<string>();
    let missing = 0;

    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      let rec: CachedTrack | null = null;
      for (let j = 0; j < all.length; j++) {
        if (all[j].id === id) {
          rec = all[j];
          break;
        }
      }
      if (!rec) {
        missing++;
        continue;
      }
      let readable = false;
      try {
        const st = fs.statSync(rec.path);
        readable = st.size > 0;
      } catch {
        readable = false;
      }
      if (!readable) {
        missing++;
        continue;
      }

      const ext = extFromPath(rec.path, 'mp3');
      let filename = buildAudioFilename(rec.title, rec.artist, rec.id, ext);
      // 同一批内文件名去重（ID 后 8 位理论上唯一，这里做兜底）。
      const dot = filename.lastIndexOf('.');
      const base = dot > 0 ? filename.slice(0, dot) : filename;
      const suffix = dot > 0 ? filename.slice(dot) : '';
      let n = 1;
      while (usedNames.has(filename.toLowerCase())) {
        filename = `${base}_${n}${suffix}`;
        n++;
      }
      usedNames.add(filename.toLowerCase());
      jobs.push({ rec, src: rec.path, filename });
    }

    if (jobs.length === 0) {
      return { exported: 0, failed: 0, missing, cancelled: false, failedTitles: [] };
    }

    let uris: string[] = [];
    try {
      const options = new picker.DocumentSaveOptions();
      options.newFileNames = jobs.map((j) => j.filename);
      const docPicker = new picker.DocumentViewPicker(this.context);
      uris = await docPicker.save(options);
    } catch (e) {
      const msg = errMsg(e);
      if (msg.includes('cancel') || msg.includes('Cancel') || msg.includes('13900042')) {
        return cancelledResult(missing);
      }
      logError('export save picker failed', e);
      throw new Error(i18n.format($r('app.string.cache_004'), msg));
    }
    if (!uris || uris.length === 0) {
      return cancelledResult(missing);
    }

    let exported = 0;
    let failed = 0;
    const failedTitles: string[] = [];
    const pairCount = Math.min(uris.length, jobs.length);

    for (let i = 0; i < pairCount; i++) {
      const job = jobs[i];
      let srcFd = -1;
      let dstFd = -1;
      try {
        srcFd = fs.openSync(job.src, fs.OpenMode.READ_ONLY).fd;
        // 目标文件已由系统选择器创建，仅截断写入；不带 CREATE。
        dstFd = fs.openSync(uris[i], fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC).fd;
        const buffer = new ArrayBuffer(256 * 1024);
        let readLen = 0;
        while ((readLen = fs.readSync(srcFd, buffer)) > 0) {
          fs.writeSync(dstFd, buffer, { length: readLen });
        }
        exported++;
      } catch (e) {
        failed++;
        failedTitles.push(job.rec.title);
        logError(`export copy failed: ${job.rec.id}`, e);
      } finally {
        if (srcFd >= 0) {
          try {
            fs.closeSync(srcFd);
          } catch {
            // ignore
          }
        }
        if (dstFd >= 0) {
          try {
            fs.closeSync(dstFd);
          } catch {
            // ignore
          }
        }
      }
    }

    // 系统返回 URI 少于请求数量时，剩余文件按失败计（用户可能在批量保存时取消了部分）。
    if (uris.length < jobs.length) {
      for (let i = uris.length; i < jobs.length; i++) {
        failed++;
        failedTitles.push(jobs[i].rec.title);
      }
    }

    logInfo(`export done exported=${exported} failed=${failed} missing=${missing}`);
    return { exported, failed, missing, cancelled: false, failedTitles };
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
