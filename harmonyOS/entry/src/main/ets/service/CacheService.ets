import { request } from '@kit.BasicServicesKit';
import { fileIo as fs, picker, fileShare } from '@kit.CoreFileKit';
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

export interface CacheMigrateResult {
  moved: number;
  failed: number;
}

// 公共音乐目录下的独立子文件夹名（ASCII，避免 URI 编码问题）。
const PUBLIC_SUBDIR = 'mymusic';
const AUDIO_EXT_RE = /\.(mp3|flac|m4a|ogg|aac|wav)$/i;
// 目录持久化授权只使用 READ/WRITE（API11 起）。创建/删除由写权限隐含；
// CREATE/DELETE 扩展位（API20+）若超出选择器实际授予范围，persist/activate 会报 13900001。
const DIR_RW_MODE: fileShare.OperationMode =
  (fileShare.OperationMode.READ_MODE |
    fileShare.OperationMode.WRITE_MODE) as fileShare.OperationMode;

function sanitizeFilename(input: string): string {
  return input.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
}

// 清理歌名/歌手里的文件系统非法字符，避免在公共目录创建失败。
function safeNamePart(input: string): string {
  const cleaned = (input || '')
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 60) : 'unknown';
}

// 公共目录里使用可读文件名：“歌名 - 歌手_歌曲ID后8位.ext”，ID 后缀防止同名覆盖。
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
 * 播放时优先命中本地 file:// 路径。对齐安卓 cacheManager。
 */
export class CacheService {
  private static instance: CacheService | null = null;
  private context: common.UIAbilityContext | null = null;
  private dir: string = '';
  private tasks: Map<string, request.DownloadTask> = new Map();
  // 用户授权的公共音乐目录（系统 Music 下的 mymusic 子文件夹）；为空时回退应用沙箱。
  private publicDirUri: string = '';
  private publicDirName: string = '';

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
    const store = StorageService.getInstance();
    this.publicDirUri = store.getCacheDirUri();
    this.publicDirName = store.getCacheDirName();
    // 重启后持久化授权需重新激活才能读写。
    if (this.publicDirUri.length > 0) {
      void this.activatePublicDir();
    }
  }

  hasPublicDir(): boolean {
    return this.publicDirUri.length > 0;
  }

  getPublicDirName(): string {
    return this.publicDirName;
  }

  getPublicDirUri(): string {
    return this.publicDirUri;
  }

  async activatePublicDir(): Promise<void> {
    if (!this.publicDirUri) {
      return;
    }
    try {
      await fileShare.activatePermission([{
        uri: this.publicDirUri,
        operationMode: DIR_RW_MODE,
      }]);
    } catch {
      // 授权被系统回收或目录被删时，播放会按文件缺失处理；不主动清空配置，避免误删用户选择。
    }
  }

  /**
   * 拉起系统文件夹选择器，引导用户选择 Music（或任意父目录）。
   * 选择后持久化读写授权，并在其下创建固定子文件夹 mymusic。
   * 用户取消时返回 null。
   */
  /**
   * 拉起系统文件夹选择器，引导用户选择 Music（或任意父目录）。
   * 选择后持久化读写授权，并在其下创建固定子文件夹 mymusic。
   * 用户取消时返回 null；系统不支持或授权/写入失败时抛出带中文信息的 Error。
   */
  async pickAndPersistMusicDir(): Promise<string | null> {
    if (!this.context) {
      throw new Error('缓存服务未初始化');
    }

    // 文件夹选择依赖 FolderSelection 系统能力；部分模拟器/设备不支持，选择器会退化成普通浏览。
    let folderSupported = true;
    try {
      folderSupported = canIUse('SystemCapability.FileManagement.UserFileService.FolderSelection');
    } catch (e) {
      logError('canIUse FolderSelection failed', e);
    }
    logInfo(`FolderSelection supported=${folderSupported}`);
    if (!folderSupported) {
      throw new Error('当前设备/系统不支持选择文件夹，缓存仍会保存在应用内（可正常播放）');
    }

    let picked = '';
    try {
      const docPicker = new picker.DocumentViewPicker(this.context);
      const result = await docPicker.select({
        selectMode: picker.DocumentSelectMode.FOLDER,
        maxSelectNumber: 1,
      });
      if (!result || result.length === 0) {
        return null;
      }
      picked = result[0];
    } catch (e) {
      const msg = errMsg(e);
      // 用户在选择器里取消（常见错误码 13900042 / 13900001 等），按取消处理，不弹错误。
      if (msg.includes('cancel') || msg.includes('Cancel') || msg.includes('13900042') ||
        msg.includes('13900001') || msg.includes('13900002')) {
        logInfo('picker cancelled');
        return null;
      }
      logError('picker select failed', e);
      throw new Error(`打开文件夹选择器失败：${msg}`);
    }
    logInfo(`picked uri=${picked}`);

    // 持久化授权（API12+ FILE_ACCESS_PERSIST 为 normal/system_grant），并立即激活。
    let persisted = false;
    try {
      await fileShare.persistPermission([{
        uri: picked,
        operationMode: DIR_RW_MODE,
      }]);
      persisted = true;
    } catch (e) {
      // 持久化失败时本次会话仍有选择器授予的临时权限，继续尝试建目录与写入。
      logError('persistPermission failed', e);
    }
    try {
      await fileShare.activatePermission([{
        uri: picked,
        operationMode: DIR_RW_MODE,
      }]);
    } catch (e) {
      logError('activatePermission failed', e);
    }

    let parentName = 'Music';
    try {
      const lastSeg = picked.split('/').pop();
      if (lastSeg) {
        parentName = decodeURIComponent(lastSeg);
      }
    } catch {
      parentName = 'Music';
    }

    // 在所选父目录下创建独立子文件夹 mymusic；已存在则直接复用，无创建权限时降级为所选目录本身。
    let finalUri = picked;
    let displayName = parentName;
    const subUri = `${picked}/${PUBLIC_SUBDIR}`;
    let subReady = false;
    try {
      fs.mkdirSync(subUri, true);
      subReady = true;
    } catch (e) {
      // mkdir 对“已存在”通常不抛；若仍失败，再用 access 判断一次。
      try {
        fs.accessSync(subUri);
        subReady = true;
      } catch (innerE) {
        subReady = false;
        logError('access subUri failed', innerE);
      }
      if (!subReady) {
        logError('mkdir mymusic failed, fallback to picked root', e);
      }
    }
    if (subReady) {
      finalUri = subUri;
      displayName = `${parentName}/${PUBLIC_SUBDIR}`;
    }

    // 写一个临时探针，确认当前授权确实可写，避免“选了目录但复制失败”。
    const writable = await this.probeWritable(finalUri);
    if (!writable) {
      throw new Error('已选择文件夹，但应用没有写入权限，请重新选择并在系统弹窗中允许访问');
    }

    this.publicDirUri = finalUri;
    this.publicDirName = displayName;
    StorageService.getInstance().setCacheDir(finalUri, displayName);
    logInfo(`cache dir set: ${finalUri} persisted=${persisted}`);
    return finalUri;
  }

  // 在目标目录写删一个隐藏探针文件，验证读写权限。
  private async probeWritable(dirUri: string): Promise<boolean> {
    const probeUri = `${dirUri}/.mymusic_write_test`;
    let fd = -1;
    try {
      const file = fs.openSync(probeUri, fs.OpenMode.READ_WRITE | fs.OpenMode.CREATE);
      fd = file.fd;
      fs.writeSync(fd, 'ok');
      fs.closeSync(fd);
      fd = -1;
      try {
        fs.unlinkSync(probeUri);
      } catch {
        // 探针删除失败不影响结论（隐藏文件）。
      }
      return true;
    } catch (e) {
      logError('probeWritable failed', e);
      if (fd >= 0) {
        try {
          fs.closeSync(fd);
        } catch {
          // ignore
        }
      }
      return false;
    }
  }

  clearPublicDir(): void {
    this.publicDirUri = '';
    this.publicDirName = '';
    StorageService.getInstance().clearCacheDir();
  }

  /**
   * 选择公共目录后，把仍在应用沙箱里的旧缓存复制到 Music/mymusic 并删除沙箱文件。
   * 已经在公共目录（URI）的记录跳过。返回成功迁移的数量。
   */
  async migrateSandboxToPublic(): Promise<CacheMigrateResult> {
    if (!this.publicDirUri) {
      const empty: CacheMigrateResult = { moved: 0, failed: 0 };
      return empty;
    }
    const store = StorageService.getInstance();
    const list = store.loadCachedTracks();
    const prefix = this.dir.endsWith('/') ? this.dir : `${this.dir}/`;
    let moved = 0;
    let failed = 0;
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      // 只迁移仍在应用沙箱里的文件；已是公共 URI（file://docs/...）的跳过。
      if (!rec.path || (!rec.path.startsWith(prefix) && rec.path !== this.dir)) {
        continue;
      }
      const ext = extFromPath(rec.path, 'mp3');
      const filename = buildAudioFilename(rec.title, rec.artist, rec.id, ext);
      const target = `${this.publicDirUri}/${filename}`;
      try {
        let targetExists = false;
        try {
          targetExists = fs.statSync(target).size > 0;
        } catch {
          targetExists = false;
        }
        if (!targetExists) {
          await fs.copyFile(rec.path, target);
        }
        try {
          fs.unlinkSync(rec.path);
        } catch {
          // 沙箱旧文件删除失败不影响迁移结果。
        }
        rec.path = target;
        moved++;
      } catch (e) {
        failed++;
        logError(`migrate failed: ${rec.id}`, e);
        // 单首迁移失败则保留原沙箱路径，下次可重试。
      }
    }
    if (moved > 0) {
      store.saveCachedTracks(list);
    }
    logInfo(`migrate done moved=${moved} failed=${failed}`);
    const result: CacheMigrateResult = { moved, failed };
    return result;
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
        // 公共目录记录本身已是 file://docs/... URI，不能再拼前缀。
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
      // 仅沙箱文件确认丢失时清理记录；公共 URI 可能只是授权临时失效，保留记录以便重新授权后重试。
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
        this.persistDownloadedFile(track, filename, sandboxPath, resolve, reject);
      });
      task.on('fail', (code: number) => {
        this.tasks.delete(track.id);
        reject(new Error(`音频下载失败（${code}）`));
      });
    });
  }

  // 下载完成：若配置了公共音乐目录，复制到该目录并删除沙箱临时文件；失败则降级保留沙箱文件。
  private async persistDownloadedFile(
    track: TrackItem,
    filename: string,
    sandboxPath: string,
    resolve: (record: CachedTrack) => void,
    reject: (error: Error) => void
  ): Promise<void> {
    let size = 0;
    try {
      size = fs.statSync(sandboxPath).size;
    } catch {
      size = 0;
    }
    if (size <= 0) {
      reject(new Error('音频文件为空'));
      return;
    }

    let finalPath = sandboxPath;
    if (this.publicDirUri.length > 0) {
      const targetPath = `${this.publicDirUri}/${filename}`;
      try {
        let targetExists = false;
        try {
          targetExists = fs.statSync(targetPath).size > 0;
        } catch {
          targetExists = false;
        }
        if (!targetExists) {
          await fs.copyFile(sandboxPath, targetPath);
        }
        try {
          fs.unlinkSync(sandboxPath);
        } catch {
          // 沙箱临时文件删除失败不影响播放。
        }
        finalPath = targetPath;
        try {
          size = fs.statSync(targetPath).size;
        } catch {
          // 复制后大小读取失败时沿用下载大小。
        }
      } catch (e) {
        // 公共目录写入失败（授权失效/空间不足等）：降级使用沙箱文件。
        logError('copy to public dir failed, fallback sandbox', e);
        finalPath = sandboxPath;
      }
    }

    const record: CachedTrack = {
      id: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      coverUrl: track.coverUrl,
      path: finalPath,
      size: size,
      cachedAt: Date.now(),
    };
    StorageService.getInstance().upsertCachedTrack(record);
    resolve(record);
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
    if (this.publicDirUri.length > 0) {
      // 公共目录是用户可见的 Music/mymusic，只删除音频文件，避免误删其他内容。
      try {
        const names = fs.listFileSync(this.publicDirUri);
        for (let i = 0; i < names.length; i++) {
          if (!AUDIO_EXT_RE.test(names[i])) {
            continue;
          }
          try {
            fs.unlinkSync(`${this.publicDirUri}/${names[i]}`);
          } catch {
            // 忽略单个文件删除失败。
          }
        }
      } catch {
        // 目录不存在或授权失效时忽略。
      }
    } else if (this.dir) {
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
