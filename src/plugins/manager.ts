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
import { mscdPlugin } from './builtin/mscdPlugin';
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

const BUILTIN_PLUGINS: MusicPlugin[] = [
  mscdPlugin,
  jamendoPlugin,
  internetArchivePlugin,
];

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

    // Auto-install bundled verified LX Music presets (fish & helloworld) once on upgrade/first boot
    if (!hasFlag('lx_presets_fish_hw_v1')) {
      for (const preset of PRESET_LX_SOURCES) {
        try {
          const plugin = loadPluginFromCode(preset.code);
          if (!this.registry.has(plugin.id)) {
            const record: PluginRecord = {
              id: plugin.id,
              name: plugin.name,
              version: plugin.version,
              sourceUrl: preset.sourceUrl,
              code: preset.code,
              enabled: true,
              priority: preset.priority,
              isBuiltin: false,
              createdAt: Date.now(),
            };
            await PluginRepo.upsert(record);
            this.registry.set(plugin.id, { plugin, record });
          }
        } catch (err) {
          console.warn(`[PluginManager] Failed to seed preset ${preset.key}:`, err);
        }
      }
      setFlag('lx_presets_fish_hw_v1');
    }

    this.initialized = true;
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

  async resolveMediaSourceWithFallback(
    track: TrackMeta,
    maxFallbacks = 2
  ): Promise<{
    source: MediaSourceResult;
    resolvedPluginId: string;
    usedFallback: boolean;
  } | null> {
    const primary = this.getPlugin(track.pluginId);
    if (primary) {
      try {
        const res = await primary.getMediaSource(track);
        if (res?.url) {
          return {
            source: res,
            resolvedPluginId: primary.id,
            usedFallback: false,
          };
        }
      } catch (err) {
        console.warn(`[PluginManager] Primary source failed (${primary.id}):`, err);
      }
    }

    // Automatic fallback to alternative enabled plugins
    const others = this.listEnabled().filter((p) => p.plugin.id !== track.pluginId);
    let attempts = 0;

    for (const { plugin } of others) {
      if (attempts >= maxFallbacks) break;
      attempts += 1;
      try {
        const searchRes = await plugin.searchTracks(
          `${track.title} ${track.artist}`.trim(),
          1,
          5
        );
        const best = searchRes.items[0];
        if (!best) continue;
        const src = await plugin.getMediaSource(best);
        if (src?.url) {
          return {
            source: src,
            resolvedPluginId: plugin.id,
            usedFallback: true,
          };
        }
      } catch (err) {
        console.warn(`[PluginManager] Fallback source failed (${plugin.id}):`, err);
      }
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
