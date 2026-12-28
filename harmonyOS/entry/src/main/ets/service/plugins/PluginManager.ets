import { AppSettings, MusicPlugin, PluginFeature, PluginRecord, TrackExtra, TrackItem } from '../../model/Types';
import { StorageService } from '../../store/StorageService';
import { resolveMscdAudioCandidates, searchMscdTracks } from '../MscdService';
import { httpGetText, internetArchivePlugin, jamendoPlugin, oiapiKuwoPlugin, vkeysTencentPlugin } from './BuiltinSources';
import { httpProbeStream } from '../HttpUtil';
import { common } from '@kit.AbilityKit';
import { util } from '@kit.ArkTS';
import { LxEngine, LxMusicInfo, LxScriptMeta } from './LxEngine';

// ===== 原唱人声守卫（对齐安卓 kuwoStudioPlugin）=====
const NON_ORIGINAL_VOCAL_RE =
  /(伴奏|ktv|消音|纯音乐|钢琴版|吉他版|古筝|翻唱|cover|串烧|dj版|remix|变速|加速|降调|0\.8x|片段|铃声|前奏|教学|和声伴奏|原版伴奏|\(原唱|（原唱)/i;
const LIVE_VARIANT_RE = /(live|现场|演唱会|音乐节|晚会|春晚)/i;

function normalizeCompareText(text?: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[\(\[（【][^)\]）】]*[\)\]）】]/g, '')
    .replace(/[^a-z0-9一-龥ぁ-んァ-ヶ]+/g, '')
    .trim();
}

// 候选歌手是否与目标原唱一致（避免兜底成翻唱歌手）。
function artistsCompatible(candidateArtist?: string, wantedArtist?: string): boolean {
  const want = normalizeCompareText(wantedArtist);
  if (!want || want === 'unknownartist' || want === '未知歌手' || want === '未知艺人') {
    return true;
  }
  const cand = normalizeCompareText(candidateArtist);
  if (!cand) {
    return false;
  }
  if (cand === want || cand.includes(want) || want.includes(cand)) {
    return true;
  }
  const tokens = String(wantedArtist || '').split(/\s*(?:\/|、|&|,|，)\s*/)
    .map(normalizeCompareText)
    .filter((t: string) => t.length >= 2);
  return tokens.some((tok: string) => cand.includes(tok));
}

// 是否为伴奏/纯音乐/翻唱/DJ/Remix/Live 等非原唱变体。
function isNonOriginalVocalVariant(title: string, artist: string, album?: string, requestedQuery?: string): boolean {
  const req = String(requestedQuery || '');
  const combined = `${title} ${album || ''}`;
  if (NON_ORIGINAL_VOCAL_RE.test(combined) && !NON_ORIGINAL_VOCAL_RE.test(req)) {
    return true;
  }
  if (NON_ORIGINAL_VOCAL_RE.test(artist) && !NON_ORIGINAL_VOCAL_RE.test(req)) {
    return true;
  }
  if (LIVE_VARIANT_RE.test(combined) && !LIVE_VARIANT_RE.test(req)) {
    return true;
  }
  return false;
}

interface FallbackSourceResult {
  url: string;
  pluginId: string;
}

interface ManagedPlugin {
  record: PluginRecord;
  plugin: MusicPlugin;
}

interface ScriptMeta {
  name: string;
  version: string;
}

interface SearchAllResult {
  items: TrackItem[];
  hasMore: boolean;
}

interface PluginUpdateResult {
  ok: boolean;
  message: string;
  version: string;
}

interface LxPresetManifestItem {
  key: string;
  file: string;
  sourceUrl: string;
  priority: number;
  bytes: number;
}

const MSCd_ID = 'builtin_mscd';
const JAMENDO_ID = 'builtin_jamendo';
const ARCHIVE_ID = 'builtin_internet_archive';
const VKEYS_TX_ID = 'builtin_vkeys_tencent';
const OIAPI_KW_ID = 'builtin_oiapi_kuwo';
const LX_PRESET_DIR = 'lx_presets';

// 预置 LX 源的展示名（真实 @name 在脚本首次加载后可回写）。
function presetDisplayName(key: string): string {
  switch (key) {
    case 'doubao_agg':
      return '豆包定制 [LX]';
    case 'dujia_v7':
      return '独家音源 [LX]';
    case 'changqing_svip':
      return '长青SVIP [LX]';
    case 'fish':
      return 'Fish [LX]';
    case 'helloworld':
      return 'HelloWorld [LX]';
    default:
      return key;
  }
}

function defaultRecords(): PluginRecord[] {
  const now = Date.now();
  const list: PluginRecord[] = [
    {
      id: MSCd_ID,
      name: 'MSCD 音源 (Meting)',
      version: '1.1.0',
      sourceUrl: '',
      code: '// builtin',
      enabled: true,
      priority: 0,
      isBuiltin: true,
      createdAt: now,
      engineReady: true,
    },
    {
      id: JAMENDO_ID,
      name: 'Jamendo CC',
      version: '1.0.0',
      sourceUrl: '',
      code: '// builtin',
      enabled: true,
      priority: 1,
      isBuiltin: true,
      createdAt: now,
      engineReady: true,
    },
    {
      id: ARCHIVE_ID,
      name: 'Internet Archive',
      version: '1.0.0',
      sourceUrl: '',
      code: '// builtin',
      enabled: true,
      priority: 2,
      isBuiltin: true,
      createdAt: now,
      engineReady: true,
    },
    {
      id: VKEYS_TX_ID,
      name: 'QQ音乐 (Vkeys)',
      version: '1.0.0',
      sourceUrl: '',
      code: '// builtin',
      enabled: true,
      priority: 3,
      isBuiltin: true,
      createdAt: now,
      engineReady: true,
    },
    {
      id: OIAPI_KW_ID,
      name: '酷我 (OIAPI)',
      version: '1.0.0',
      sourceUrl: '',
      code: '// builtin',
      enabled: true,
      priority: 4,
      isBuiltin: true,
      createdAt: now,
      engineReady: true,
    },
  ];
  return list;
}

function parseScriptMeta(code: string): ScriptMeta {
  const head = code.slice(0, 2000);
  const nameMatch = head.match(/@name\s+([^\r\n]+)/);
  const versionMatch = head.match(/@version\s+([^\r\n]+)/);
  const name = nameMatch && nameMatch[1] ? nameMatch[1].trim() : '自定义音源';
  const version = versionMatch && versionMatch[1] ? versionMatch[1].trim() : '1.0.0';
  const meta: ScriptMeta = { name, version };
  return meta;
}

function formatInterval(durationMs: number): string {
  const totalSec = Math.max(0, Math.round(durationMs / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

class MscdPlugin implements MusicPlugin {
  id: string = MSCd_ID;
  name: string = 'MSCD 音源 (Meting)';
  version: string = '1.1.0';
  author: string = 'Builtin';
  description: string = '网易云搜索与多候选解析（Meting / wwoyun）';
  isBuiltin: boolean = true;
  supportedFeatures: PluginFeature[] = ['search', 'getMediaSource'];

  async searchTracks(query: string, page: number, limit: number): Promise<TrackItem[]> {
    const settings = StorageService.getInstance().loadSettings();
    const offset = Math.max(0, (Math.max(1, page) - 1) * limit);
    return searchMscdTracks(query, settings, limit, offset);
  }

  async resolvePlayUrl(track: TrackItem, settings: AppSettings): Promise<string | null> {
    const urls = await resolveMscdAudioCandidates(track, settings);
    return urls.length > 0 ? urls[0] : null;
  }
}

/**
 * LX Music 脚本音源。搜索不依赖脚本（宿主网易/QQ 回退），
 * 这里只负责用脚本的 musicUrl 事件取流。
 */
class LxPlugin implements MusicPlugin {
  id: string;
  name: string;
  version: string;
  author: string = 'LX Music';
  description: string;
  isBuiltin: boolean;
  supportedFeatures: PluginFeature[] = ['getMediaSource'];
  private record: PluginRecord;

  constructor(record: PluginRecord) {
    this.record = record;
    this.id = record.id;
    this.name = record.name;
    this.version = record.version;
    this.isBuiltin = record.isBuiltin;
    this.description = 'LX Music 自定义音源（脚本取流）';
  }

  // 搜索统一由 MSCD/网易源承担，避免多个 LX 脚本重复搜索产生重复结果。
  async searchTracks(): Promise<TrackItem[]> {
    return [];
  }

  async resolvePlayUrl(track: TrackItem, _settings: AppSettings): Promise<string | null> {
    const manager = PluginManager.getInstance();
    const code: string = await manager.loadLxCode(this.record);
    if (code.length === 0) {
      return null;
    }

    const engine = LxEngine.getInstance();
    if (engine.getCurrentScriptId() !== this.id) {
      const meta: LxScriptMeta = {
        name: this.name,
        version: this.version,
        author: this.author,
        description: this.description,
      };
      await engine.loadScript(this.id, code, meta);
    }

    const extra: TrackExtra = track.extra ?? {};
    const rawSource: string = extra.lxSource ?? '';
    let platform: string = 'wy';
    if (rawSource === 'tx' || rawSource === 'wy' || rawSource === 'mg' ||
      rawSource === 'kw' || rawSource === 'kg') {
      platform = rawSource;
    } else if (!/^\d+$/.test(track.id)) {
      // 非网易数字 id（如 QQ songmid）默认走 tx。
      platform = 'tx';
    }

    const musicInfo: LxMusicInfo = {
      name: track.title,
      singer: track.artist,
      songmid: String(extra.songmid ?? track.id),
      mediaId: String(extra.mediaMid ?? extra.songmid ?? track.id),
      strMediaMid: String(extra.mediaMid ?? extra.songmid ?? track.id),
      id: extra.numericId ?? track.id,
      albumName: track.album ?? '',
      interval: formatInterval(track.durationMs),
    };

    const qualities: string[] = engine.preferredQualities(platform);
    for (let i = 0; i < qualities.length; i++) {
      const url: string | null =
        await engine.invokeMusicUrl(platform, qualities[i], musicInfo, 8000);
      if (url !== null && url.length > 0) {
        manager.markEngineReady(this.id);
        return url;
      }
    }
    return null;
  }
}

export class PluginManager {
  private static instance: PluginManager | null = null;
  private records: PluginRecord[] = [];
  private registry: Map<string, ManagedPlugin> = new Map();
  private initialized: boolean = false;
  private context: common.UIAbilityContext | null = null;

  static getInstance(): PluginManager {
    if (!PluginManager.instance) {
      PluginManager.instance = new PluginManager();
    }
    return PluginManager.instance;
  }

  setContext(context: common.UIAbilityContext): void {
    this.context = context;
  }

  init(): void {
    if (this.initialized) {
      return;
    }
    const storage = StorageService.getInstance();
    let records = storage.loadPluginRecords();
    if (records.length === 0) {
      records = defaultRecords();
      storage.savePluginRecords(records);
    } else {
      // 升级时补齐新增内置源，同时保留用户的启用/排序/更新。
      const existing = new Set<string>();
      for (const r of records) {
        existing.add(r.id);
      }
      const defaults = defaultRecords();
      let changed = false;
      for (const d of defaults) {
        if (!existing.has(d.id)) {
          records.push(d);
          changed = true;
        }
      }
      if (changed) {
        storage.savePluginRecords(records);
      }
    }
    this.records = records;
    this.rebuildRegistry();
    this.initialized = true;
  }

  /**
   * 从 rawfile 播种预置 LX 脚本（幂等：已存在的 id 不覆盖用户开关/排序/更新）。
   * 脚本本体保留在 rawfile，不写入 preferences。
   */
  async seedBundledLx(context: common.UIAbilityContext): Promise<void> {
    this.setContext(context);
    this.init();

    let manifest: LxPresetManifestItem[] = [];
    try {
      const data: Uint8Array =
        await context.resourceManager.getRawFileContent(`${LX_PRESET_DIR}/manifest.json`);
      const text: string = util.TextDecoder.create('utf-8').decodeWithStream(data);
      manifest = JSON.parse(text) as LxPresetManifestItem[];
    } catch (e) {
      return;
    }

    let changed = false;
    for (let i = 0; i < manifest.length; i++) {
      const item = manifest[i];
      const id: string = `lx_${item.key}`;
      const existing: PluginRecord | undefined = this.records.find((r: PluginRecord) => r.id === id);
      if (existing !== undefined) {
        if (!existing.bundledFile) {
          existing.bundledFile = `${LX_PRESET_DIR}/${item.file}`;
          changed = true;
        }
        continue;
      }
      const record: PluginRecord = {
        id,
        name: presetDisplayName(item.key),
        version: '预置',
        sourceUrl: item.sourceUrl,
        code: '',
        // fish 与安卓 v3 迁移一致：默认关闭，其余预置默认启用。
        enabled: item.key !== 'fish',
        priority: item.priority,
        isBuiltin: true,
        createdAt: Date.now(),
        engineReady: false,
        bundledFile: `${LX_PRESET_DIR}/${item.file}`,
      };
      this.records.push(record);
      changed = true;
    }

    if (changed) {
      this.persist();
      this.rebuildRegistry();
    }
  }

  /**
   * 读取某个 LX 记录的脚本代码：用户更新/导入的 code 优先，否则读 rawfile。
   */
  async loadLxCode(record: PluginRecord): Promise<string> {
    if (record.code && record.code.length > 0) {
      return record.code;
    }
    if (record.bundledFile && this.context !== null) {
      try {
        const data: Uint8Array =
          await this.context.resourceManager.getRawFileContent(record.bundledFile);
        return util.TextDecoder.create('utf-8').decodeWithStream(data);
      } catch (e) {
        return '';
      }
    }
    return '';
  }

  private rebuildRegistry(): void {
    this.registry.clear();
    for (const record of this.records) {
      let impl: MusicPlugin | null = null;
      if (record.bundledFile || !record.isBuiltin) {
        // 预置 LX（rawfile）与用户导入的自定义脚本都走 LX 引擎。
        impl = new LxPlugin(record);
      } else {
        impl = this.resolveBuiltin(record.id);
      }
      if (impl !== null) {
        const managed: ManagedPlugin = { record, plugin: impl };
        this.registry.set(record.id, managed);
      }
    }
  }

  private resolveBuiltin(id: string): MusicPlugin | null {
    if (id === MSCd_ID) {
      return new MscdPlugin();
    }
    if (id === JAMENDO_ID) {
      return jamendoPlugin;
    }
    if (id === ARCHIVE_ID) {
      return internetArchivePlugin;
    }
    if (id === VKEYS_TX_ID) {
      return vkeysTencentPlugin;
    }
    if (id === OIAPI_KW_ID) {
      return oiapiKuwoPlugin;
    }
    return null;
  }

  private persist(): void {
    StorageService.getInstance().savePluginRecords(this.records);
  }

  listAll(): PluginRecord[] {
    this.init();
    return this.records.slice().sort((a: PluginRecord, b: PluginRecord) => a.priority - b.priority);
  }

  listEnabled(): PluginRecord[] {
    return this.listAll().filter((r: PluginRecord) => r.enabled);
  }

  getPlugin(id: string): MusicPlugin | null {
    this.init();
    const managed = this.registry.get(id);
    return managed ? managed.plugin : null;
  }

  setEnabled(id: string, enabled: boolean): void {
    this.init();
    const rec = this.records.find((r: PluginRecord) => r.id === id);
    if (!rec) {
      return;
    }
    rec.enabled = enabled;
    const managed = this.registry.get(id);
    if (managed) {
      managed.record = rec;
    }
    this.persist();
  }

  // LX 脚本成功 inited 或取到流后回写就绪状态。
  markEngineReady(id: string): void {
    this.init();
    const rec = this.records.find((r: PluginRecord) => r.id === id);
    if (rec !== undefined && !rec.engineReady) {
      rec.engineReady = true;
      this.persist();
    }
  }

  movePriority(id: string, direction: 'up' | 'down'): void {
    this.init();
    const sorted = this.listAll();
    const index = sorted.findIndex((r: PluginRecord) => r.id === id);
    if (index < 0) {
      return;
    }
    const swapIndex = direction === 'up' ? index - 1 : index + 1;
    if (swapIndex < 0 || swapIndex >= sorted.length) {
      return;
    }
    const a = sorted[index];
    const b = sorted[swapIndex];
    const pA = a.priority;
    const pB = b.priority;
    a.priority = pB;
    b.priority = pA;
    this.persist();
  }

  uninstall(id: string): boolean {
    this.init();
    const index = this.records.findIndex((r: PluginRecord) => r.id === id);
    if (index < 0) {
      return false;
    }
    if (this.records[index].isBuiltin) {
      return false;
    }
    this.records.splice(index, 1);
    this.registry.delete(id);
    this.persist();
    return true;
  }

  // 导入 JS/LX 脚本：先持久化并解析头部元信息；播放时由 LxEngine 加载。
  installFromCode(code: string, sourceUrl: string = ''): PluginRecord {
    this.init();
    const trimmed = code.trim();
    const meta = parseScriptMeta(trimmed);
    const existing = this.records.find((r: PluginRecord) =>
      r.sourceUrl === sourceUrl && sourceUrl.length > 0);
    if (existing) {
      existing.code = trimmed;
      existing.name = meta.name;
      existing.version = meta.version;
      existing.sourceUrl = sourceUrl || existing.sourceUrl;
      existing.engineReady = false;
      this.persist();
      this.rebuildRegistry();
      return existing;
    }
    const maxPriority = this.records.reduce((acc: number, r: PluginRecord) => Math.max(acc, r.priority), 0);
    const record: PluginRecord = {
      id: `custom_${Date.now().toString(36)}`,
      name: meta.name,
      version: meta.version,
      sourceUrl: sourceUrl,
      code: trimmed,
      enabled: true,
      priority: maxPriority + 1,
      isBuiltin: false,
      createdAt: Date.now(),
      engineReady: false,
    };
    this.records.push(record);
    this.persist();
    this.rebuildRegistry();
    return record;
  }

  async updateFromUrl(id: string): Promise<PluginUpdateResult> {
    this.init();
    const rec = this.records.find((r: PluginRecord) => r.id === id);
    if (!rec) {
      const result: PluginUpdateResult = { ok: false, message: '未找到该音源', version: '' };
      return result;
    }
    if (rec.isBuiltin && !rec.bundledFile) {
      const result: PluginUpdateResult = { ok: false, message: '内置音源无需脚本更新', version: '' };
      return result;
    }
    if (!rec.sourceUrl) {
      const result: PluginUpdateResult = { ok: false, message: '未配置远程更新地址', version: '' };
      return result;
    }
    try {
      const code = await httpGetText(rec.sourceUrl, 15000);
      const meta = parseScriptMeta(code);
      rec.code = code;
      rec.name = meta.name;
      rec.version = meta.version;
      rec.engineReady = false;
      this.persist();
      this.rebuildRegistry();
      const result: PluginUpdateResult = {
        ok: true,
        message: '已更新到 ' + meta.version,
        version: meta.version,
      };
      return result;
    } catch (e) {
      const msg = e instanceof Error ? e.message : '下载失败';
      const result: PluginUpdateResult = { ok: false, message: `更新失败：${msg}`, version: '' };
      return result;
    }
  }

  private withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    return new Promise<T>((resolve: (v: T) => void, reject: (e: Error) => void) => {
      const timer = setTimeout(() => reject(new Error('timeout')), ms);
      promise.then(
        (v: T) => {
          clearTimeout(timer);
          resolve(v);
        },
        (e: Error) => {
          clearTimeout(timer);
          reject(e);
        }
      );
    });
  }

  // 按优先级并发搜索，单源失败不影响其他源；结果按插件顺序拼接。
  // hasMore 为近似值：任一启用源本页返回满 limit 即认为可能还有下一页。
  async searchAll(
    query: string,
    settings: AppSettings,
    limit: number = 20,
    page: number = 1
  ): Promise<SearchAllResult> {
    this.init();
    const enabled = this.listEnabled();
    const buckets: TrackItem[][] = [];
    for (let i = 0; i < enabled.length; i++) {
      buckets.push([]);
    }
    let hasMore = false;
    await Promise.all(enabled.map(async (rec: PluginRecord, index: number): Promise<void> => {
      const managed = this.registry.get(rec.id);
      if (!managed) {
        return;
      }
      try {
        // MSCD / Vkeys / OIAPI 走国内接口给足超时；海外源（Jamendo/IA）在无代理网络下快速失败，避免拖慢整次搜索。
        const timeoutMs = rec.id === MSCd_ID || rec.id === VKEYS_TX_ID || rec.id === OIAPI_KW_ID ? 8000 : 3500;
        const items = await this.withTimeout(
          managed.plugin.searchTracks(query, page, limit),
          timeoutMs
        );
        buckets[index] = items;
        if (items.length >= limit) {
          hasMore = true;
        }
      } catch (e) {
        console.error(`[PluginSearch] ${rec.id} failed: ${e instanceof Error ? e.message : String(e)}`);
        buckets[index] = [];
      }
    }));
    const out: TrackItem[] = [];
    for (const bucket of buckets) {
      for (const item of bucket) {
        out.push(item);
      }
    }
    const count: Record<string, number> = {};
    for (const it of out) {
      count[it.pluginId] = (count[it.pluginId] ?? 0) + 1;
    }
    console.info(`[PluginSearch] total=${out.length} byPlugin=${JSON.stringify(count)}`);
    const result: SearchAllResult = { items: out, hasMore };
    return result;
  }

  // 播放解析：直链优先，其次按曲目来源插件解析；MSCD 走多候选逻辑。
  async resolvePlayUrl(track: TrackItem, settings: AppSettings): Promise<string | null> {
    this.init();
    if (track.audioUrl && /^https?:\/\//i.test(track.audioUrl)) {
      return track.audioUrl;
    }
    const managed = this.registry.get(track.pluginId);
    if (!managed || !managed.plugin.resolvePlayUrl) {
      return null;
    }
    try {
      return await managed.plugin.resolvePlayUrl(track, settings);
    } catch {
      return null;
    }
  }

  // 兜底源优先级：酷我原唱 > 非 fish LX > MSCD/QQ > 海外源 > fish。
  private fallbackRank(id: string): number {
    if (id === OIAPI_KW_ID) {
      return -3;
    }
    if (id.startsWith('lx_') && !id.startsWith('lx_fish')) {
      return -2;
    }
    if (id === MSCd_ID || id === VKEYS_TX_ID) {
      return -1;
    }
    if (id.startsWith('lx_fish')) {
      return 2;
    }
    return 0;
  }

  private cleanTitleForQuery(title: string): string {
    return title.replace(/[\(\[（【][^)\]）】]*[\)\]）】]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  // 单个兜底源：按歌名+歌手搜同曲，经原唱守卫选曲后取流并探活。
  private async tryFallbackPlugin(plugin: MusicPlugin, track: TrackItem,
    settings: AppSettings): Promise<FallbackSourceResult | null> {
    const query = `${track.title} ${track.artist}`.trim();
    let items: TrackItem[] = await this.withTimeout(plugin.searchTracks(query, 1, 8), 4500);
    const clean = this.cleanTitleForQuery(track.title);
    if (items.length === 0 && clean && clean !== track.title) {
      items = await this.withTimeout(plugin.searchTracks(clean, 1, 8), 4000);
    }
    let best: TrackItem | undefined = undefined;
    for (let i = 0; i < items.length; i++) {
      const cand = items[i];
      if (artistsCompatible(cand.artist, track.artist) &&
        !isNonOriginalVocalVariant(cand.title, cand.artist, cand.album, track.title)) {
        best = cand;
        break;
      }
    }
    if (!best || !plugin.resolvePlayUrl) {
      return null;
    }
    const url = await this.withTimeout(plugin.resolvePlayUrl(best, settings), 5000);
    if (!url || !/^https?:\/\//i.test(url)) {
      return null;
    }
    const probe = await httpProbeStream(url, track.durationMs, 3000);
    if (!probe.ok) {
      return null;
    }
    return { url, pluginId: plugin.id };
  }

  /**
   * 带跨源兜底的取流：主源先解析并探活；失败后并发竞速其余启用内置源
   * （原唱守卫过滤伴奏/翻唱/DJ/Live/不同歌手），任一探活通过即返回。
   * 与安卓 resolveMediaSourceWithFallback 对齐。
   */
  async resolveSourceWithFallback(track: TrackItem, settings: AppSettings): Promise<FallbackSourceResult | null> {
    this.init();

    // 1) 曲目自带直链，先探活。
    if (track.audioUrl && /^https?:\/\//i.test(track.audioUrl)) {
      const probe = await httpProbeStream(track.audioUrl, track.durationMs, 3000);
      if (probe.ok) {
        return { url: track.audioUrl, pluginId: track.pluginId };
      }
    }

    // 2) 主源解析 + 探活。
    const primary = this.registry.get(track.pluginId);
    if (primary && primary.plugin.resolvePlayUrl) {
      try {
        const url = await this.withTimeout(primary.plugin.resolvePlayUrl(track, settings), 3800);
        if (url && /^https?:\/\//i.test(url)) {
          const probe = await httpProbeStream(url, track.durationMs, 3000);
          if (probe.ok) {
            return { url, pluginId: primary.plugin.id };
          }
        }
      } catch {
        // 主源失败，进入兜底
      }
    }

    // 3) 并发竞速其余启用内置源（排除播客与主源自身）。
    const others = this.listEnabled()
      .filter((r: PluginRecord) => r.id !== track.pluginId && r.id !== 'builtin_podcast')
      .sort((a: PluginRecord, b: PluginRecord) =>
        this.fallbackRank(a.id) - this.fallbackRank(b.id) || a.priority - b.priority);
    if (others.length === 0) {
      return null;
    }

    return new Promise<FallbackSourceResult | null>((resolve) => {
      let remaining = others.length;
      let settled = false;
      const finish = (hit: FallbackSourceResult | null): void => {
        if (settled) {
          return;
        }
        settled = true;
        resolve(hit);
      };
      for (let i = 0; i < others.length; i++) {
        const managed = this.registry.get(others[i].id);
        if (!managed || !managed.plugin.resolvePlayUrl) {
          remaining -= 1;
          if (remaining <= 0) {
            finish(null);
          }
          continue;
        }
        void this.tryFallbackPlugin(managed.plugin, track, settings).then(
          (hit: FallbackSourceResult | null) => {
            if (hit) {
              finish(hit);
            } else {
              remaining -= 1;
              if (remaining <= 0) {
                finish(null);
              }
            }
          },
          () => {
            remaining -= 1;
            if (remaining <= 0) {
              finish(null);
            }
          }
        );
      }
    });
  }

  /**
   * MSCD 候选全部失败后的 LX 多源兜底：按优先级串行尝试所有启用的 LX/自定义脚本。
   * 同一时刻引擎只加载一个脚本，切换由 LxPlugin 内部完成。
   */
  // maxSources<=0 表示遍历全部启用的 LX 源；否则最多尝试前 N 个（自检/快速兜底用）。
  async resolveLxFallback(track: TrackItem, settings: AppSettings,
    maxSources: number = 0): Promise<string | null> {
    this.init();
    const lxRecords: PluginRecord[] = this.listEnabled().filter((r: PluginRecord) =>
      r.bundledFile !== undefined || !r.isBuiltin);
    let tried: number = 0;
    for (let i = 0; i < lxRecords.length; i++) {
      if (maxSources > 0 && tried >= maxSources) {
        break;
      }
      const managed = this.registry.get(lxRecords[i].id);
      if (!managed || !managed.plugin.resolvePlayUrl) {
        continue;
      }
      tried++;
      try {
        const url: string | null = await managed.plugin.resolvePlayUrl(track, settings);
        if (url !== null && url.length > 0) {
          return url;
        }
      } catch {
        // 单个 LX 源失败则继续下一个。
      }
    }
    return null;
  }
}

/** 曲目 pluginId -> 列表副标题展示的音源名。 */
export function pluginSourceLabel(pluginId: string): string {
  switch (pluginId) {
    case MSCd_ID:
      return 'MSCD';
    case JAMENDO_ID:
      return 'Jamendo';
    case ARCHIVE_ID:
      return 'Archive';
    case VKEYS_TX_ID:
      return 'QQ音乐';
    case OIAPI_KW_ID:
      return '酷我';
    case 'builtin_podcast':
      return '播客';
    default:
      if (pluginId.startsWith('lx_') || pluginId.startsWith('custom_')) {
        return '音源';
      }
      return pluginId || 'MSCD';
  }
}
