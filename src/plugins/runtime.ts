import {
  MediaSourceResult,
  MusicPlugin,
  PluginFeature,
  SearchTracksResult,
  TrackMeta,
} from '@/types';
import { isLxMusicScript, loadLxMusicPlugin } from './lxAdapter';

export const DEFAULT_PLUGIN_TIMEOUT_MS = 8000;

export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs = DEFAULT_PLUGIN_TIMEOUT_MS,
  label = 'Plugin operation'
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${label} timed out after ${timeoutMs}ms`)),
          timeoutMs
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface PluginSandboxContext {
  request: (
    url: string,
    options?: {
      method?: 'GET' | 'POST';
      headers?: Record<string, string>;
      body?: string;
      timeoutMs?: number;
    }
  ) => Promise<{
    status: number;
    ok: boolean;
    text: string;
    json: <T = unknown>() => T;
    headers: Record<string, string>;
  }>;
  encodeURIComponent: typeof encodeURIComponent;
  decodeURIComponent: typeof decodeURIComponent;
}

export function createPluginSandboxContext(): PluginSandboxContext {
  return {
    encodeURIComponent,
    decodeURIComponent,
    request: async (url, options = {}) => {
      const timeoutMs = Math.min(options.timeoutMs ?? DEFAULT_PLUGIN_TIMEOUT_MS, 15000);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, {
          method: options.method ?? 'GET',
          headers: {
            'User-Agent': 'PRTS-Audio-Terminal/1.0',
            ...options.headers,
          },
          body: options.body,
          signal: controller.signal,
        });
        const text = await res.text();
        const headers: Record<string, string> = {};
        res.headers.forEach((v: string, k: string) => {
          headers[k.toLowerCase()] = v;
        });
        return {
          status: res.status,
          ok: res.ok,
          text,
          json: <T = unknown>() => JSON.parse(text) as T,
          headers,
        };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

interface RawPluginExport {
  id?: string;
  name?: string;
  platform?: string;
  version?: string;
  author?: string;
  description?: string;
  supportedFeatures?: PluginFeature[];
  searchTracks?: (
    query: string,
    page?: number,
    limit?: number
  ) => Promise<SearchTracksResult>;
  search?: (
    query: string,
    page?: number,
    type?: string
  ) => Promise<{ data?: Array<Record<string, unknown>>; isEnd?: boolean }>;
  getMediaSource?: (
    track: TrackMeta,
    quality?: string
  ) => Promise<MediaSourceResult | null>;
  getLyric?: (track: TrackMeta) => Promise<string | { rawLrc?: string } | null>;
}

/**
 * Safely evaluates user-provided JS music plugin code inside a controlled function scope
 * with strict timeout and error boundaries.
 * Supports PRTS MusicPlugin format, MusicFree-like module.exports plugins,
 * and LX Music (洛雪音乐 globalThis.lx) custom source scripts.
 */
export function loadPluginFromCode(
  code: string,
  fallbackId?: string
): MusicPlugin {
  if (isLxMusicScript(code)) {
    return loadLxMusicPlugin(code, fallbackId);
  }

  const moduleObj: { exports: RawPluginExport } = { exports: {} };
  const ctx = createPluginSandboxContext();

  const factory = new Function(
    'module',
    'exports',
    'ctx',
    'fetch',
    `"use strict";\n${code}\nreturn module.exports;`
  );

  const exported = (factory(
    moduleObj,
    moduleObj.exports,
    ctx,
    fetch
  ) ?? moduleObj.exports) as RawPluginExport;

  if (!exported || typeof exported !== 'object') {
    throw new Error('Plugin script did not export a valid object');
  }

  const pluginId =
    (typeof exported.id === 'string' && exported.id.trim()) ||
    (typeof exported.platform === 'string' &&
      exported.platform.trim().toLowerCase().replace(/\s+/g, '_')) ||
    fallbackId;

  if (!pluginId) {
    throw new Error('Plugin must define an "id" or "platform" field');
  }

  const pluginName = exported.name ?? exported.platform ?? pluginId;
  const version = exported.version ?? '1.0.0';

  if (typeof exported.searchTracks !== 'function' && typeof exported.search !== 'function') {
    throw new Error('Plugin must implement searchTracks() or search()');
  }
  if (typeof exported.getMediaSource !== 'function') {
    throw new Error('Plugin must implement getMediaSource()');
  }

  const features: PluginFeature[] = exported.supportedFeatures ?? [
    'search',
    'getMediaSource',
    ...(typeof exported.getLyric === 'function' ? (['getLyric'] as PluginFeature[]) : []),
  ];

  return {
    id: pluginId,
    name: pluginName,
    version,
    author: exported.author,
    description: exported.description,
    isBuiltin: false,
    supportedFeatures: features,
    async searchTracks(query, page = 1, limit = 20): Promise<SearchTracksResult> {
      if (typeof exported.searchTracks === 'function') {
        const res = await withTimeout(
          exported.searchTracks(query, page, limit),
          DEFAULT_PLUGIN_TIMEOUT_MS,
          `${pluginName}.searchTracks`
        );
        return {
          items: (res?.items ?? []).map((item) => ({
            ...item,
            pluginId,
          })),
          hasMore: Boolean(res?.hasMore),
        };
      }

      // MusicFree compatibility adapter
      const mfRes = await withTimeout(
        exported.search!(query, page, 'music'),
        DEFAULT_PLUGIN_TIMEOUT_MS,
        `${pluginName}.search`
      );
      const items: TrackMeta[] = (mfRes?.data ?? []).map((raw, idx) => ({
        id: String(raw.id ?? `${page}_${idx}`),
        pluginId,
        title: String(raw.title ?? 'Unknown Title'),
        artist: String(raw.artist ?? 'Unknown Artist'),
        album: raw.album ? String(raw.album) : undefined,
        durationMs:
          typeof raw.duration === 'number'
            ? raw.duration > 10000
              ? raw.duration
              : raw.duration * 1000
            : undefined,
        coverUrl: raw.artwork ? String(raw.artwork) : undefined,
        extra: raw,
      }));
      return {
        items,
        hasMore: !mfRes?.isEnd,
      };
    },

    async getMediaSource(track, quality = 'standard'): Promise<MediaSourceResult | null> {
      const res = await withTimeout(
        exported.getMediaSource!(track, quality),
        DEFAULT_PLUGIN_TIMEOUT_MS,
        `${pluginName}.getMediaSource`
      );
      if (!res || !res.url) return null;
      return res;
    },

    async getLyric(track): Promise<string | null> {
      if (typeof exported.getLyric !== 'function') return null;
      const res = await withTimeout(
        exported.getLyric(track),
        DEFAULT_PLUGIN_TIMEOUT_MS,
        `${pluginName}.getLyric`
      );
      if (!res) return null;
      if (typeof res === 'string') return res;
      return res.rawLrc ?? null;
    },
  };
}
