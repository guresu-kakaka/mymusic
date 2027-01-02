import {
  MediaSourceResult,
  MusicPlugin,
  PluginRecord,
  TrackMeta,
} from '@/types';
import { PluginRepo } from '@/db/repositories';
import { hasFlag, setFlag } from '@/db/settingsStorage';
import { internetArchivePlugin } from './builtin/internetArchivePlugin';
import { jamendoPlugin } from './builtin/jamendoPlugin';
import {
  bilibiliAudioPlugin,
  extractPrimaryArtist,
  prewarmBilibiliAuth,
} from './builtin/bilibiliAudioPlugin';
import {
  artistsCompatible,
  computeMinFullAudioBytes,
  isNonOriginalVocalVariant,
  kuwoStudioPlugin,
  normalizeCompareText,
} from './builtin/kuwoStudioPlugin';
import { mscdPlugin } from './builtin/mscdPlugin';
import { qqVkeysPlugin } from './builtin/qqVkeysPlugin';
import { PRESET_LX_SOURCES } from './presets/lxPresets';
import { loadPluginFromCode, withTimeout } from './runtime';

export interface ManagedPlugin {
  plugin: MusicPlugin;
  record: PluginRecord;
}

export interface AggregatedSearchResult {
  items: TrackMeta[];
  byPlugin: Record<string, TrackMeta[]>;
  errors: Record<string, string>;
}

export interface PluginUpdateResult {
  pluginId: string;
  name: string;
  status: 'updated' | 'up_to_date' | 'skipped' | 'failed';
  oldVersion: string;
  newVersion?: string;
  message: string;
}

const BUILTIN_PLUGINS: MusicPlugin[] = [
  kuwoStudioPlugin,
  mscdPlugin,
  qqVkeysPlugin,
  bilibiliAudioPlugin,
  jamendoPlugin,
  internetArchivePlugin,
];

function extractUpdateUrlFromCode(code: string): string | null {
  const m = code.match(/@update_url\s+(https?:\/\/[^\s*]+)/i);
  return m ? m[1].trim() : null;
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split(/[^0-9]+/).filter(Boolean).map(Number);
  const pb = b.replace(/^v/i, '').split(/[^0-9]+/).filter(Boolean).map(Number);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

class PluginManagerImpl {
  private registry = new Map<string, ManagedPlugin>();
  private initialized = false;

  async init(): Promise<ManagedPlugin[]> {
    if (this.initialized) {
      return this.listAll();
    }

    // Ensure built-in plugins have persisted records for enable/priority controls
    const existingRecords = await PluginRepo.listAll();
    const recordMap = new Map(existingRecords.map((r) => [r.id, r]));

    for (let i = 0; i < BUILTIN_PLUGINS.length; i++) {
      const builtin = BUILTIN_PLUGINS[i];
      let record = recordMap.get(builtin.id);
      if (!record) {
        record = {
          id: builtin.id,
          name: builtin.name,
          version: builtin.version,
          sourceUrl: null,
          code: '// builtin',
          enabled: true,
          priority: i,
          isBuiltin: true,
          createdAt: Date.now(),
        };
        await PluginRepo.upsert(record);
      }
      this.registry.set(builtin.id, { plugin: builtin, record });
    }

    // Load user-installed custom JS plugins safely
    for (const record of existingRecords) {
      if (record.isBuiltin) continue;
      try {
        const plugin = loadPluginFromCode(record.code, record.id);
        this.registry.set(record.id, { plugin, record });
      } catch (err) {
        console.warn(`[PluginManager] Failed to load custom plugin ${record.id}:`, err);
      }
    }

    // Auto-install bundled verified LX Music presets (doubao, dujia v7, changqing SVIP + helloworld; fish disabled)
    if (!hasFlag('lx_presets_bundle_v2')) {
      for (const preset of PRESET_LX_SOURCES) {
        try {
          const plugin = loadPluginFromCode(preset.code);
          const existing = this.registry.get(plugin.id);
          const isNewTopPreset =
            preset.key === 'doubao_agg' ||
            preset.key === 'dujia_v7' ||
            preset.key === 'changqing_svip';
          const isFish = preset.key === 'fish' || plugin.id.startsWith('lx_fish');

          if (!existing || isNewTopPreset) {
            const record: PluginRecord = {
              id: plugin.id,
              name: plugin.name,
              version: plugin.version,
              sourceUrl: preset.sourceUrl,
              code: preset.code,
              enabled: !isFish,
              priority: preset.priority,
              isBuiltin: false,
              createdAt: existing?.record.createdAt ?? Date.now(),
            };
            await PluginRepo.upsert(record);
            this.registry.set(plugin.id, { plugin, record });
          }
        } catch (err) {
          console.warn(`[PluginManager] Failed to seed preset ${preset.key}:`, err);
        }
      }
      setFlag('lx_presets_fish_hw_v1');
      setFlag('lx_presets_bundle_v2');
    }

    // One-time v3 migration: prioritize MSCD first (-10) and disable fish source
    if (!hasFlag('lx_presets_bundle_v3')) {
      const mscdEntry = this.registry.get('builtin_mscd');
      if (mscdEntry && mscdEntry.record.priority !== -10) {
        await PluginRepo.setPriority('builtin_mscd', -10);
        mscdEntry.record = { ...mscdEntry.record, priority: -10, enabled: true };
        await PluginRepo.setEnabled('builtin_mscd', true);
      }
      for (const [id, entry] of this.registry.entries()) {
        if (id.startsWith('lx_fish') && entry.record.enabled) {
          await PluginRepo.setEnabled(id, false);
          entry.record = { ...entry.record, enabled: false };
        }
      }
      setFlag('lx_presets_bundle_v3');
    }

    // One-time v4 migration: put LX sources first (-5..-1), MSCD second (0), keep fish disabled
    if (!hasFlag('lx_first_mscd_second_v4')) {
      const mscdEntry = this.registry.get('builtin_mscd');
      if (mscdEntry) {
        await PluginRepo.setPriority('builtin_mscd', 0);
        await PluginRepo.setEnabled('builtin_mscd', true);
        mscdEntry.record = { ...mscdEntry.record, priority: 0, enabled: true };
      }
      for (const [id, entry] of this.registry.entries()) {
        if (id.startsWith('lx_fish') && entry.record.enabled) {
          await PluginRepo.setEnabled(id, false);
          entry.record = { ...entry.record, enabled: false };
        }
      }
      setFlag('lx_first_mscd_second_v4');
    }

    // One-time v5 migration: prioritize builtin_kuwo_studio (-8) so full-length studio original vocals (e.g. Jay Chou) always work
    if (!hasFlag('kuwo_studio_original_v5')) {
      const kwEntry = this.registry.get('builtin_kuwo_studio');
      if (kwEntry) {
        await PluginRepo.setPriority('builtin_kuwo_studio', -8);
        await PluginRepo.setEnabled('builtin_kuwo_studio', true);
        kwEntry.record = { ...kwEntry.record, priority: -8, enabled: true };
      }
      setFlag('kuwo_studio_original_v5');
    }

    this.initialized = true;
    prewarmBilibiliAuth();
    return this.listAll();
  }

  listAll(): ManagedPlugin[] {
    return Array.from(this.registry.values()).sort(
      (a, b) => a.record.priority - b.record.priority
    );
  }

  listEnabled(): ManagedPlugin[] {
    return this.listAll().filter((p) => p.record.enabled);
  }

  getPlugin(id: string): MusicPlugin | undefined {
    return this.registry.get(id)?.plugin;
  }

  async installFromCode(code: string, sourceUrl: string | null = null): Promise<ManagedPlugin> {
    const plugin = loadPluginFromCode(code);
    const maxPriority = this.listAll().reduce(
      (acc, cur) => Math.max(acc, cur.record.priority),
      0
    );
    const record: PluginRecord = {
      id: plugin.id,
      name: plugin.name,
      version: plugin.version,
      sourceUrl,
      code,
      enabled: true,
      priority: this.registry.get(plugin.id)?.record.priority ?? maxPriority + 1,
      isBuiltin: false,
      createdAt: Date.now(),
    };
    await PluginRepo.upsert(record);
    const managed = { plugin, record };
    this.registry.set(plugin.id, managed);
    return managed;
  }

  async installFromUrl(url: string): Promise<ManagedPlugin> {
    const trimmed = url.trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      throw new Error('插件地址必须以 http:// 或 https:// 开头');
    }
    const res = await withTimeout(
      fetch(trimmed, { headers: { 'User-Agent': 'PRTS-Audio-Terminal/1.0' } }),
      15000,
      'Download plugin'
    );
    if (!res.ok) {
      throw new Error(`下载插件失败（HTTP ${res.status}）`);
    }
    const code = await res.text();
    return this.installFromCode(code, trimmed);
  }

  async setEnabled(id: string, enabled: boolean): Promise<void> {
    const item = this.registry.get(id);
    if (!item) return;
    await PluginRepo.setEnabled(id, enabled);
    item.record = { ...item.record, enabled };
  }

  async movePriority(id: string, direction: 'up' | 'down'): Promise<void> {
    const sorted = this.listAll();
    const index = sorted.findIndex((p) => p.record.id === id);
    if (index < 0) return;
    const swapIdx = direction === 'up' ? index - 1 : index + 1;
    if (swapIdx < 0 || swapIdx >= sorted.length) return;

    const a = sorted[index];
    const b = sorted[swapIdx];
    const pA = a.record.priority;
    const pB = b.record.priority;

    await PluginRepo.setPriority(a.record.id, pB);
    await PluginRepo.setPriority(b.record.id, pA);
    a.record = { ...a.record, priority: pB };
    b.record = { ...b.record, priority: pA };
  }

  async uninstall(id: string): Promise<void> {
    const item = this.registry.get(id);
    if (!item || item.record.isBuiltin) return;
    await PluginRepo.remove(id);
    this.registry.delete(id);
  }

  async updatePluginFromRemote(id: string): Promise<PluginUpdateResult> {
    const item = this.registry.get(id);
    if (!item) {
      return {
        pluginId: id,
        name: id,
        status: 'failed',
        oldVersion: '0',
        message: '未找到该音源插件',
      };
    }
    const { record } = item;
    if (record.isBuiltin) {
      return {
        pluginId: record.id,
        name: record.name,
        status: 'skipped',
        oldVersion: record.version,
        message: '内置音源无需脚本更新',
      };
    }

    const remoteUrl =
      (record.sourceUrl && /^https?:\/\//i.test(record.sourceUrl)
        ? record.sourceUrl
        : null) || extractUpdateUrlFromCode(record.code);

    if (!remoteUrl) {
      return {
        pluginId: record.id,
        name: record.name,
        status: 'skipped',
        oldVersion: record.version,
        message: '未配置远程更新地址',
      };
    }

    try {
      const res = await withTimeout(
        fetch(remoteUrl, {
          headers: { 'User-Agent': 'PRTS-Audio-Terminal/1.2' },
        }),
        15000,
        'Check plugin update'
      );
      if (!res.ok) {
        return {
          pluginId: record.id,
          name: record.name,
          status: 'failed',
          oldVersion: record.version,
          message: `远程拉取失败 (HTTP ${res.status})`,
        };
      }

      const rawText = (await res.text()).trim();
      let scriptCode = rawText;
      let targetUrl = remoteUrl;

      // Support JSON update manifests (e.g. changqing.json with version + url/downloadUrl)
      if (rawText.startsWith('{')) {
        try {
          const manifest = JSON.parse(rawText) as {
            version?: string;
            url?: string;
            downloadUrl?: string;
            scriptUrl?: string;
            updateUrl?: string;
            code?: string;
          };
          if (
            manifest.version &&
            compareSemver(manifest.version, record.version) <= 0
          ) {
            return {
              pluginId: record.id,
              name: record.name,
              status: 'up_to_date',
              oldVersion: record.version,
              newVersion: manifest.version,
              message: `已是最新版本 (${record.version})`,
            };
          }
          const dlUrl =
            manifest.url ||
            manifest.downloadUrl ||
            manifest.scriptUrl ||
            manifest.updateUrl;
          if (manifest.code && manifest.code.length > 50) {
            scriptCode = manifest.code;
          } else if (dlUrl && /^https?:\/\//i.test(dlUrl)) {
            targetUrl = dlUrl;
            const dlRes = await withTimeout(
              fetch(dlUrl, {
                headers: { 'User-Agent': 'PRTS-Audio-Terminal/1.2' },
              }),
              15000,
              'Download plugin script'
            );
            if (!dlRes.ok) {
              return {
                pluginId: record.id,
                name: record.name,
                status: 'failed',
                oldVersion: record.version,
                message: `新脚本下载失败 (HTTP ${dlRes.status})`,
              };
            }
            scriptCode = await dlRes.text();
          } else {
            return {
              pluginId: record.id,
              name: record.name,
              status: 'up_to_date',
              oldVersion: record.version,
              message: '清单中未提供可直接下载的新脚本链接',
            };
          }
        } catch {
          // Not valid JSON manifest; treat as JS script
        }
      }

      if (scriptCode.trim() === record.code.trim()) {
        return {
          pluginId: record.id,
          name: record.name,
          status: 'up_to_date',
          oldVersion: record.version,
          newVersion: record.version,
          message: `已是最新版本 (${record.version})`,
        };
      }

      const nextPlugin = loadPluginFromCode(scriptCode, record.id);
      const updatedRecord: PluginRecord = {
        ...record,
        name: nextPlugin.name || record.name,
        version: nextPlugin.version || record.version,
        sourceUrl: record.sourceUrl || targetUrl,
        code: scriptCode,
      };
      await PluginRepo.upsert(updatedRecord);
      this.registry.set(record.id, { plugin: nextPlugin, record: updatedRecord });

      return {
        pluginId: record.id,
        name: updatedRecord.name,
        status: 'updated',
        oldVersion: record.version,
        newVersion: updatedRecord.version,
        message: `已更新：${record.version} → ${updatedRecord.version}`,
      };
    } catch (err) {
      return {
        pluginId: record.id,
        name: record.name,
        status: 'failed',
        oldVersion: record.version,
        message: err instanceof Error ? err.message : '更新检查失败',
      };
    }
  }

  async updateAllPlugins(): Promise<PluginUpdateResult[]> {
    const customList = this.listAll().filter((m) => !m.record.isBuiltin);
    const results: PluginUpdateResult[] = [];
    for (const m of customList) {
      results.push(await this.updatePluginFromRemote(m.record.id));
    }
    return results;
  }

  async searchAll(
    query: string,
    options?: {
      pluginId?: string;
      page?: number;
      limit?: number;
      onProgress?: (partial: AggregatedSearchResult) => void;
    }
  ): Promise<AggregatedSearchResult> {
    const targets = options?.pluginId
      ? this.listEnabled().filter((p) => p.record.id === options.pluginId)
      : this.listEnabled();

    const byPlugin: Record<string, TrackMeta[]> = {};
    const errors: Record<string, string> = {};
    const orderedIds = targets.map((t) => t.plugin.id);

    const buildSnapshot = (): AggregatedSearchResult => {
      const items: TrackMeta[] = [];
      const maxLen = orderedIds.reduce(
        (max, id) => Math.max(max, (byPlugin[id] ?? []).length),
        0
      );
      for (let i = 0; i < maxLen; i++) {
        for (const id of orderedIds) {
          const candidate = byPlugin[id]?.[i];
          if (candidate) {
            items.push(candidate);
          }
        }
      }
      return {
        items,
        byPlugin: { ...byPlugin },
        errors: { ...errors },
      };
    };

    await Promise.all(
      targets.map(async ({ plugin }) => {
        try {
          const result = await plugin.searchTracks(
            query,
            options?.page ?? 1,
            options?.limit ?? 15
          );
          byPlugin[plugin.id] = result.items;
        } catch (err) {
          errors[plugin.id] =
            err instanceof Error ? err.message : 'Unknown search error';
          byPlugin[plugin.id] = [];
        }
        options?.onProgress?.(buildSnapshot());
      })
    );

    return buildSnapshot();
  }

  private mediaUrlCache = new Map<
    string,
    {
      source: MediaSourceResult;
      resolvedPluginId: string;
      usedFallback: boolean;
      expiresAt: number;
    }
  >();
  private inFlightMediaResolves = new Map<
    string,
    Promise<{
      source: MediaSourceResult;
      resolvedPluginId: string;
      usedFallback: boolean;
    } | null>
  >();
  private sourceDegradedUntil = new Map<string, number>();

  private getMediaCacheKey(track: TrackMeta): string {
    return `${track.pluginId}::${track.id}`;
  }

  private isSourceDegraded(pluginId: string): boolean {
    return Date.now() < (this.sourceDegradedUntil.get(pluginId) ?? 0);
  }

  private markSourceDegraded(pluginId: string): void {
    this.sourceDegradedUntil.set(pluginId, Date.now() + 90_000);
  }

  private markSourceHealthy(pluginId: string): void {
    this.sourceDegradedUntil.delete(pluginId);
  }

  async prefetchMediaSource(track: TrackMeta): Promise<void> {
    if (!track || track.pluginId === 'builtin_podcast') return;
    const key = this.getMediaCacheKey(track);
    const cached = this.mediaUrlCache.get(key);
    if (cached && Date.now() < cached.expiresAt) return;
    try {
      await this.resolveMediaSourceWithFallback(track, 6);
    } catch {
      // Silent background prefetch
    }
  }

  invalidateMediaCache(track: TrackMeta): void {
    const key = this.getMediaCacheKey(track);
    this.mediaUrlCache.delete(key);
  }

  async resolveMediaSourceWithFallback(
    track: TrackMeta,
    maxFallbacks = 8,
    excludePluginIds?: Set<string>
  ): Promise<{
    source: MediaSourceResult;
    resolvedPluginId: string;
    usedFallback: boolean;
  } | null> {
    const cacheKey = this.getMediaCacheKey(track);
    const hasExclusions = Boolean(excludePluginIds && excludePluginIds.size > 0);
    if (!hasExclusions) {
      const cachedHit = this.mediaUrlCache.get(cacheKey);
      if (cachedHit && Date.now() < cachedHit.expiresAt) {
        return {
          source: cachedHit.source,
          resolvedPluginId: cachedHit.resolvedPluginId,
          usedFallback: cachedHit.usedFallback,
        };
      }

      const existingPromise = this.inFlightMediaResolves.get(cacheKey);
      if (existingPromise) {
        return existingPromise;
      }
    }

    const task = this.resolveMediaSourceUncached(track, maxFallbacks, excludePluginIds)
      .then((res) => {
        if (res) {
          this.mediaUrlCache.set(cacheKey, {
            ...res,
            expiresAt: Date.now() + 12 * 60 * 1000,
          });
          if (this.mediaUrlCache.size > 160) {
            const oldest = this.mediaUrlCache.keys().next().value;
            if (oldest) this.mediaUrlCache.delete(oldest);
          }
        }
        return res;
      })
      .finally(() => {
        if (!hasExclusions) {
          this.inFlightMediaResolves.delete(cacheKey);
        }
      });

    if (!hasExclusions) {
      this.inFlightMediaResolves.set(cacheKey, task);
    }
    return task;
  }

  private async resolveMediaSourceUncached(
    track: TrackMeta,
    maxFallbacks = 8,
    excludePluginIds?: Set<string>
  ): Promise<{
    source: MediaSourceResult;
    resolvedPluginId: string;
    usedFallback: boolean;
  } | null> {
    const isLikelyPlayableUrl = (url?: string | null): url is string =>
      Boolean(
        url &&
          /^https?:\/\//i.test(url) &&
          !/music\.163\.com\/404/i.test(url) &&
          !/\.html?(\?|$)/i.test(url)
      );

    const verifyStreamNotDead = async (
      url: string,
      headers?: Record<string, string>
    ): Promise<boolean> => {
      // Duration-aware Range probe:
      //   - <75s interlude: bytes=0-1023
      //   - 75s..150s shorter songs: bytes=900000-901023 (passes 1.1MB+ full songs, rejects 481KB trials)
      //   - >=150s or unknown: bytes=1350000-1351023 (also catches 1.0MB/25s ECONNRESET CDNs)
      const isShortInterlude = Boolean(
        track.durationMs && track.durationMs > 0 && track.durationMs < 75_000
      );
      const isMediumSong = Boolean(
        track.durationMs && track.durationMs >= 75_000 && track.durationMs < 150_000
      );
      const probeRange = isShortInterlude
        ? 'bytes=0-1023'
        : isMediumSong
          ? 'bytes=900000-901023'
          : 'bytes=1350000-1351023';
      try {
        const res = await withTimeout(
          fetch(url, {
            method: 'GET',
            credentials: 'omit',
            headers: {
              ...(headers || {}),
              Range: probeRange,
            },
          }),
          3500,
          'verifyStream'
        );
        if (res.status === 404 || res.status === 410 || res.status === 403 || res.status === 416) {
          return false;
        }
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('text/html') || ct.includes('application/xml') || ct.includes('application/json')) {
          return false;
        }
        const cr = res.headers.get('content-range') || '';
        const cl = res.headers.get('content-length') || '';
        const totalBytes = cr.includes('/')
          ? Number(cr.split('/')[1]) || 0
          : Number(cl) || 0;
        const minBytes = computeMinFullAudioBytes(track.durationMs, ct, res.url || url);
        if (totalBytes > 0 && totalBytes < minBytes) {
          return false;
        }
        // On React Native Android, OkHttp already fetches the tiny 1KB 206 body before resolving fetch();
        // NEVER invoke res.arrayBuffer() here (it triggers RN's slow/fragile FileReader bridge).
        if (res.status === 206 && cl && Number(cl) < 64) {
          return false;
        }
        return res.ok || res.status === 206;
      } catch {
        // Reject streams whose Range probe gets reset/aborted (e.g. 25s fake-length CDN cutoffs)
        return false;
      }
    };

    const tryPrimary = async () => {
      if (excludePluginIds?.has(track.pluginId)) return null;
      const primary = this.getPlugin(track.pluginId);
      if (!primary) return null;
      try {
        const primaryTimeout = this.isSourceDegraded(primary.id) ? 3500 : 6500;
        const res = await withTimeout(
          primary.getMediaSource(track),
          primaryTimeout,
          `primary:${primary.id}`
        );
        if (
          res &&
          isLikelyPlayableUrl(res.url) &&
          // Kuwo Studio & Bilibili Audio already return verified/signed CDN streams; skip duplicate Range roundtrip
          (primary.id === 'builtin_kuwo_studio' ||
            primary.id === 'builtin_bilibili_audio' ||
            (await verifyStreamNotDead(res.url, res.headers)))
        ) {
          this.markSourceHealthy(primary.id);
          return {
            source: res,
            resolvedPluginId: primary.id,
            usedFallback: false,
          };
        }
        this.markSourceDegraded(primary.id);
      } catch (err) {
        this.markSourceDegraded(primary.id);
        console.warn(`[PluginManager] Primary source failed (${primary.id}):`, err);
      }
      return null;
    };

    // Automatic fallback order: QQ Studio (-4), Kuwo Official/Xinghai (-3), MSCD/NetEase (-2.8),
    // Bilibili High-Bitrate Audio (-2.5), non-fish LX (-1.5), others (0), fish last (2).
    // Fast native sources stay in the top 4 so legacy LX scripts never crowd them out or starve OkHttp!
    const others = this.listEnabled()
      .filter((p) => p.plugin.id !== track.pluginId && !excludePluginIds?.has(p.plugin.id))
      .sort((a, b) => {
        const rank = (id: string) =>
          id === 'builtin_qq_vkeys'
            ? -4
            : id === 'builtin_kuwo_studio'
              ? -3
              : id === 'builtin_mscd'
                ? -2.8
                : id === 'builtin_bilibili_audio'
                  ? -2.5
                  : id.startsWith('lx_') && !id.startsWith('lx_fish')
                    ? -1.5
                    : id.startsWith('lx_fish')
                      ? 2
                      : 0;
        const diff = rank(a.plugin.id) - rank(b.plugin.id);
        return diff !== 0 ? diff : a.record.priority - b.record.priority;
      })
      .slice(0, maxFallbacks);

    const cleanTitle = track.title
      .replace(/[\(\[（【][^)\]）】]*[\)\]）】]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const baseTitle = cleanTitle || track.title;
    const firstArtist = extractPrimaryArtist(track.artist);

    const tryFallbackPlugin = async (plugin: (typeof others)[number]['plugin']) => {
      // Smart built-in sources handle their own multi-query search, scoring & verification directly
      if (
        plugin.id === 'builtin_bilibili_audio' ||
        plugin.id === 'builtin_kuwo_studio' ||
        plugin.id === 'builtin_qq_vkeys'
      ) {
        const src = await withTimeout(
          plugin.getMediaSource({ ...track, id: '', extra: undefined }),
          8000,
          `directFallback:${plugin.id}`
        );
        if (!src || !isLikelyPlayableUrl(src.url)) throw new Error('empty_url');
        if (plugin.id !== 'builtin_kuwo_studio' && plugin.id !== 'builtin_bilibili_audio') {
          const alive = await verifyStreamNotDead(src.url, src.headers);
          if (!alive) throw new Error('dead_stream');
        }
        this.markSourceHealthy(plugin.id);
        return {
          source: src,
          resolvedPluginId: plugin.id,
          usedFallback: true,
        };
      }

      const searchQuery = `${baseTitle} ${firstArtist}`.trim();
      let searchRes = await withTimeout(
        plugin.searchTracks(searchQuery, 1, 8),
        4500,
        `search:${plugin.id}`
      );
      if (searchRes.items.length === 0 && firstArtist) {
        searchRes = await withTimeout(
          plugin.searchTracks(baseTitle, 1, 8),
          4000,
          `search2:${plugin.id}`
        );
      }
      // Original Vocal Guard: prefer compatible artist (including cross-script aliases),
      // with exact-title + duration-matched non-cover secondary match for translated foreign artist names
      let best = searchRes.items.find(
        (cand) =>
          artistsCompatible(cand.artist, track.artist) &&
          !isNonOriginalVocalVariant(cand.title, cand.artist, cand.album, track.title)
      );
      if (!best) {
        const wantTitle = normalizeCompareText(baseTitle);
        best = searchRes.items.find(
          (cand) =>
            normalizeCompareText(cand.title) === wantTitle &&
            !isNonOriginalVocalVariant(cand.title, cand.artist, cand.album, track.title) &&
            (!track.durationMs || !cand.durationMs || Math.abs(cand.durationMs - track.durationMs) <= 15_000)
        );
      }
      if (!best) throw new Error('no_original_vocal_match');
      const src = await withTimeout(
        plugin.getMediaSource(best),
        7500,
        `source:${plugin.id}`
      );
      if (!src || !isLikelyPlayableUrl(src.url)) throw new Error('empty_url');
      const alive = await verifyStreamNotDead(src.url, src.headers);
      if (!alive) throw new Error('dead_stream');
      this.markSourceHealthy(plugin.id);
      return {
        source: src,
        resolvedPluginId: plugin.id,
        usedFallback: true,
      };
    };

    const runFallbacks = async () => {
      if (others.length === 0) return null;
      const studioOthers = others.filter((o) => o.plugin.id !== 'builtin_bilibili_audio');
      const biliEntry = others.find((o) => o.plugin.id === 'builtin_bilibili_audio');

      return await new Promise<{
        source: MediaSourceResult;
        resolvedPluginId: string;
        usedFallback: boolean;
      } | null>((resolve) => {
        let studioRemaining = studioOthers.length;
        let biliDone = !biliEntry;
        let biliHit: {
          source: MediaSourceResult;
          resolvedPluginId: string;
          usedFallback: boolean;
        } | null = null;
        let settled = false;
        let graceTimer: ReturnType<typeof setTimeout> | null = null;

        const finish = (
          val: {
            source: MediaSourceResult;
            resolvedPluginId: string;
            usedFallback: boolean;
          } | null
        ) => {
          if (settled) return;
          settled = true;
          if (graceTimer) clearTimeout(graceTimer);
          resolve(val);
        };

        for (const { plugin } of studioOthers) {
          void tryFallbackPlugin(plugin).then(
            (hit) => {
              if (!settled) finish(hit);
            },
            () => {
              studioRemaining -= 1;
              if (!settled && studioRemaining <= 0) {
                if (biliHit) finish(biliHit);
                else if (biliDone) finish(null);
              }
            }
          );
        }

        if (biliEntry) {
          void tryFallbackPlugin(biliEntry.plugin).then(
            (hit) => {
              biliDone = true;
              if (settled) return;
              biliHit = hit;
              if (studioRemaining <= 0) {
                finish(hit);
              } else {
                // Hold max 400ms for any official studio stream finishing right behind Bilibili
                graceTimer = setTimeout(() => finish(hit), 400);
              }
            },
            () => {
              biliDone = true;
              if (!settled && studioRemaining <= 0) {
                finish(null);
              }
            }
          );
        }
      });
    };

    // Adaptive head-start racing:
    // - Degraded primary (recent timeout/error): 0ms head-start — launch fallbacks immediately in parallel!
    // - Healthy primary: crisp 350ms head-start before launching parallel fallback race.
    const headStartMs = this.isSourceDegraded(track.pluginId) ? 0 : 350;
    const primaryHitOrNull = await new Promise<{
      source: MediaSourceResult;
      resolvedPluginId: string;
      usedFallback: boolean;
    } | null>((resolve) => {
      let settled = false;
      let primaryDone = false;
      let fallbackStarted = false;
      let fallbackDone = others.length === 0;
      let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

      const finish = (
        res: {
          source: MediaSourceResult;
          resolvedPluginId: string;
          usedFallback: boolean;
        } | null
      ) => {
        if (settled) return;
        settled = true;
        if (fallbackTimer) clearTimeout(fallbackTimer);
        resolve(res);
      };

      const startFallbacks = () => {
        if (settled || fallbackStarted || others.length === 0) return;
        fallbackStarted = true;
        void runFallbacks().then((hit) => {
          fallbackDone = true;
          if (hit) finish(hit);
          else if (primaryDone) finish(null);
        });
      };

      if (headStartMs === 0) {
        startFallbacks();
      } else {
        fallbackTimer = setTimeout(startFallbacks, headStartMs);
      }

      void tryPrimary().then((hit) => {
        primaryDone = true;
        if (hit) {
          finish(hit);
        } else {
          if (fallbackTimer) {
            clearTimeout(fallbackTimer);
            fallbackTimer = null;
          }
          if (fallbackDone) finish(null);
          else startFallbacks();
        }
      });
    });

    if (primaryHitOrNull) {
      return primaryHitOrNull;
    }

    // Last-resort emergency mirror (vkeys Tencent)
    try {
      const q = encodeURIComponent(`${cleanTitle || track.title} ${track.artist}`.trim());
      const vRes = await withTimeout(
        fetch(`https://api.vkeys.cn/v2/music/tencent?word=${q}&choose=1`, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
        }),
        4000,
        'emergency:vkeys'
      );
      if (vRes.ok) {
        const json = (await vRes.json()) as {
          code?: number;
          data?: { url?: string };
        };
        const u = json?.data?.url;
        if (isLikelyPlayableUrl(u) && (await verifyStreamNotDead(u))) {
          return {
            source: {
              url: u,
              quality: 'standard',
              mimeType: 'audio/mpeg',
            },
            resolvedPluginId: 'emergency_vkeys',
            usedFallback: true,
          };
        }
      }
    } catch {
      // Ignore emergency fallback errors
    }

    return null;
  }

  async fetchLyric(track: TrackMeta): Promise<string | null> {
    const plugin = this.getPlugin(track.pluginId);
    if (plugin?.getLyric) {
      try {
        const lrc = await plugin.getLyric(track);
        if (lrc) return lrc;
      } catch {
        // Fallback to other plugins supporting lyrics
      }
    }

    for (const { plugin: other } of this.listEnabled()) {
      if (other.id === track.pluginId || !other.getLyric) continue;
      try {
        const found = await other.searchTracks(`${track.title} ${track.artist}`, 1, 3);
        const first = found.items[0];
        if (!first) continue;
        const lrc = await other.getLyric(first);
        if (lrc) return lrc;
      } catch {
        continue;
      }
    }
    return null;
  }
}

export const PluginManager = new PluginManagerImpl();
