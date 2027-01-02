import {
  MediaSourceResult,
  MusicPlugin,
  SearchTracksResult,
  TrackMeta,
} from '@/types';
import { loadSettings } from '@/db/settingsStorage';
import { withTimeout } from '../runtime';
import { extractPrimaryArtist } from './bilibiliAudioPlugin';

const VKEYS_TENCENT_BASE = 'https://api.vkeys.cn/v2/music/tencent';
const VKEYS_LYRIC_BASE = 'https://api.vkeys.cn/v2/music/tencent/lyric';
const TANG_QQ_API_BASE = 'https://tang.api.s01s.cn/music_open_api.php';
const QQ_SMARTBOX_BASE = 'https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

interface VkeysTencentSongItem {
  id?: number | string;
  mid?: string;
  song?: string;
  subtitle?: string;
  singer?: string;
  album?: string;
  cover?: string;
  interval?: string;
  pay?: string;
  quality?: string;
  size?: string;
  url?: string;
}

export function parseVkeysIntervalMs(raw?: string): number | undefined {
  if (!raw) return undefined;
  const s = String(raw).trim();
  // Format 1: "5分2秒" or "3分24秒"
  const cn = s.match(/(?:(\d+)\s*分)?\s*(\d+)\s*秒/);
  if (cn) {
    const mins = parseInt(cn[1] || '0', 10);
    const secs = parseInt(cn[2] || '0', 10);
    const total = (mins * 60 + secs) * 1000;
    return total > 0 ? total : undefined;
  }
  // Format 2: "05:02"
  const colon = s.match(/^(\d+):(\d{1,2})$/);
  if (colon) {
    const total =
      (parseInt(colon[1], 10) * 60 + parseInt(colon[2], 10)) * 1000;
    return total > 0 ? total : undefined;
  }
  return undefined;
}

export function parseSizeMb(raw?: string): number | null {
  if (!raw) return null;
  const m = String(raw).match(/([\d.]+)\s*(MB|KB|GB)/i);
  if (!m) return null;
  const val = parseFloat(m[1]);
  if (!Number.isFinite(val)) return null;
  const unit = m[2].toUpperCase();
  if (unit === 'GB') return val * 1024;
  if (unit === 'KB') return val / 1024;
  return val;
}

function normalizeCmp(text?: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[\(\[（【][^)\]）】]*[\)\]）】]/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fff\u3040-\u30ff]+/g, '')
    .trim();
}

export function isVkeysPreviewOnly(
  qualityLabel?: string,
  sizeLabel?: string,
  expectedDurationMs?: number
): boolean {
  const q = String(qualityLabel || '');
  if (q.includes('试听')) return true;
  const mb = parseSizeMb(sizeLabel);
  if (mb !== null && mb <= 0) return true;
  // Reject 25s-30s VIP previews across standard/HQ/FLAC (even when expectedDurationMs is unknown)
  if (mb !== null) {
    if (expectedDurationMs !== undefined && expectedDurationMs > 0 && expectedDurationMs < 75_000) {
      return false;
    }
    const durSec = expectedDurationMs && expectedDurationMs >= 75_000 ? expectedDurationMs / 1000 : 180;
    const minMb = q.includes('无损') || q.toLowerCase().includes('flac')
      ? Math.max(4.0, (durSec * 28) / 1024)
      : Math.max(1.5, (durSec * 8.5) / 1024);
    if (mb < minMb) return true;
  }
  return false;
}

function upgradeHttps(url?: string): string | undefined {
  if (!url) return undefined;
  const clean = url.trim();
  if (!clean) return undefined;
  return clean.startsWith('http://') ? `https://${clean.slice(7)}` : clean;
}

async function searchQQSmartboxMobile(
  query: string,
  limit = 15,
  pluginId = 'builtin_qq_vkeys'
): Promise<TrackMeta[]> {
  const clean = query.trim();
  if (!clean) return [];
  try {
    const res = await withTimeout(
      fetch(
        `${QQ_SMARTBOX_BASE}?format=json&inCharset=utf-8&outCharset=utf-8&key=${encodeURIComponent(clean)}`,
        { headers: { 'User-Agent': USER_AGENT, Referer: 'https://y.qq.com/' } }
      ),
      4500,
      'QQSmartbox.search'
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: {
        song?: {
          itemlist?: Array<{ id?: string | number; mid?: string; name?: string; singer?: string }>;
        };
      };
    };
    return (json?.data?.song?.itemlist ?? [])
      .filter((it) => Boolean(it.mid && it.name))
      .slice(0, limit)
      .map((it) => ({
        id: String(it.mid),
        pluginId,
        title: String(it.name).trim(),
        artist: String(it.singer || 'Unknown Artist').trim(),
        extra: {
          lxSource: 'tx',
          songmid: String(it.mid),
          mediaMid: String(it.mid),
          numericId: it.id,
          source: 'qq_vkeys',
        },
      }));
  } catch {
    return [];
  }
}

export async function searchVkeysTencent(
  query: string,
  page = 1,
  limit = 15,
  pluginId = 'builtin_qq_vkeys'
): Promise<TrackMeta[]> {
  const clean = query.trim();
  if (!clean) return [];

  const url =
    `${VKEYS_TENCENT_BASE}?word=${encodeURIComponent(clean)}` +
    `&page=${encodeURIComponent(String(page))}&num=${encodeURIComponent(String(limit))}`;

  try {
    const res = await withTimeout(
      fetch(url, { headers: { 'User-Agent': USER_AGENT } }),
      4000,
      'QQVkeys.search'
    );
    if (res.ok) {
      const json = (await res.json()) as {
        code?: number;
        data?: VkeysTencentSongItem[];
      };
      if (json.code === 200 && Array.isArray(json.data) && json.data.length > 0) {
        return json.data
          .filter((item) => Boolean((item.mid || item.id) && item.song))
          .map((item) => {
            const mid = String(item.mid || item.id);
            return {
              id: mid,
              pluginId,
              title: String(item.song).trim(),
              artist: String(item.singer || 'Unknown Artist').trim(),
              album: item.album ? String(item.album).trim() : undefined,
              durationMs: parseVkeysIntervalMs(item.interval),
              coverUrl: upgradeHttps(item.cover),
              extra: {
                lxSource: 'tx',
                songmid: mid,
                mediaMid: mid,
                numericId: item.id,
                source: 'qq_vkeys',
              },
            };
          });
      }
    }
  } catch {
    // Fall through to official QQ Smartbox search
  }

  return page === 1 ? searchQQSmartboxMobile(clean, limit, pluginId) : [];
}

function qualityCandidatesForSetting(): Array<{
  q: number;
  tag: 'lossless' | 'high' | 'standard';
}> {
  const br = loadSettings().mscdQuality ?? 320;
  if (br >= 2000) {
    return [
      { q: 10, tag: 'lossless' },
      { q: 8, tag: 'high' },
      { q: 4, tag: 'standard' },
    ];
  }
  if (br >= 320) {
    return [
      { q: 8, tag: 'high' },
      { q: 4, tag: 'standard' },
    ];
  }
  return [
    { q: 4, tag: 'standard' },
    { q: 8, tag: 'high' },
  ];
}

function inferMime(url: string, qualityLabel?: string): string {
  const lower = url.toLowerCase();
  const ql = String(qualityLabel || '').toLowerCase();
  if (lower.includes('.flac') || ql.includes('无损') || ql.includes('flac')) {
    return 'audio/flac';
  }
  if (lower.includes('.m4a') || lower.includes('.mp4')) {
    return 'audio/mp4';
  }
  return 'audio/mpeg';
}

export const qqVkeysPlugin: MusicPlugin = {
  id: 'builtin_qq_vkeys',
  name: 'QQ 音乐 (VKeys)',
  version: '1.0.0',
  author: 'Onkyo Built-in',
  description:
    'QQ 音乐全曲库检索 + HQ 320k / SQ 无损直链与官方滚动歌词（自动过滤 30 秒试听）',
  isBuiltin: true,
  supportedFeatures: ['search', 'getMediaSource', 'getLyric'],

  async searchTracks(
    query: string,
    page = 1,
    limit = 15
  ): Promise<SearchTracksResult> {
    const items = await searchVkeysTencent(query, page, limit, 'builtin_qq_vkeys');
    return {
      items,
      hasMore: items.length >= limit,
    };
  },

  async getMediaSource(track: TrackMeta): Promise<MediaSourceResult | null> {
    const extra = (track.extra ?? {}) as Record<string, unknown>;
    let targetMid = String(extra.songmid || track.id || '').trim();
    const firstArtist = extractPrimaryArtist(track.artist);
    const searchPhrase = `${track.title} ${firstArtist}`.trim();
    if (!targetMid && !searchPhrase) return null;

    if (!targetMid || /^\d+$/.test(targetMid)) {
      const sbHits = await searchQQSmartboxMobile(searchPhrase || track.title, 6);
      const sbHit =
        sbHits.find((h) => normalizeCmp(h.title) === normalizeCmp(track.title)) ??
        sbHits[0];
      if (sbHit?.id) targetMid = sbHit.id;
    }

    const candidates = qualityCandidatesForSetting();
    const wantTitle = normalizeCmp(track.title);
    const paramKey = /^\d+$/.test(targetMid) ? 'id' : 'mid';

    const validateItem = (
      item: VkeysTencentSongItem | undefined,
      tag: 'lossless' | 'high' | 'standard'
    ): MediaSourceResult | null => {
      if (!item || Array.isArray(item) || !item.url || !/^https?:\/\//i.test(item.url)) {
        return null;
      }
      if (
        isVkeysPreviewOnly(
          item.quality,
          item.size,
          track.durationMs ?? parseVkeysIntervalMs(item.interval)
        )
      ) {
        return null;
      }
      const gotTitle = normalizeCmp(item.song);
      if (
        wantTitle &&
        gotTitle &&
        !gotTitle.includes(wantTitle) &&
        !wantTitle.includes(gotTitle)
      ) {
        return null;
      }
      return {
        url: item.url.trim(),
        quality: item.quality?.includes('无损') ? 'lossless' : tag,
        mimeType: inferMime(item.url, item.quality),
      };
    };

    const probeUrl = async (
      url: string,
      tag: 'lossless' | 'high' | 'standard',
      label: string
    ): Promise<MediaSourceResult | null> => {
      try {
        const res = await withTimeout(
          fetch(url, { headers: { 'User-Agent': USER_AGENT } }),
          3800,
          label
        );
        if (!res.ok) return null;
        const json = (await res.json()) as {
          code?: number;
          data?: VkeysTencentSongItem;
        };
        if (json.code !== 200) return null;
        return validateItem(json.data, tag);
      } catch {
        return null;
      }
    };

    // Race Tang QQ Open API (full studio M4A/FLAC) + VKeys mid/choose concurrently!
    const racers: Array<Promise<MediaSourceResult | null>> = [];

    if (targetMid && !/^\d+$/.test(targetMid)) {
      racers.push(
        (async (): Promise<MediaSourceResult | null> => {
          try {
            const res = await withTimeout(
              fetch(`${TANG_QQ_API_BASE}?mid=${encodeURIComponent(targetMid)}`, {
                headers: { 'User-Agent': USER_AGENT },
              }),
              7000,
              'QQTang.getUrl'
            );
            if (!res.ok) return null;
            const json = (await res.json()) as {
              song_play_url_sq?: string;
              song_play_url_hq?: string;
              song_play_url_standard?: string;
              song_play_url?: string;
            };
            const br = loadSettings().mscdQuality ?? 320;
            const picks: Array<{ url?: string; quality: 'lossless' | 'high' | 'standard' }> =
              br >= 2000
                ? [
                    { url: json.song_play_url_sq, quality: 'lossless' },
                    { url: json.song_play_url_hq, quality: 'high' },
                    { url: json.song_play_url_standard, quality: 'standard' },
                  ]
                : br >= 320
                  ? [
                      { url: json.song_play_url_hq, quality: 'high' },
                      { url: json.song_play_url, quality: 'high' },
                      { url: json.song_play_url_standard, quality: 'standard' },
                    ]
                  : [
                      { url: json.song_play_url_standard, quality: 'standard' },
                      { url: json.song_play_url_hq, quality: 'high' },
                    ];
            for (const p of picks) {
              const clean = upgradeHttps(p.url);
              if (clean && /^https?:\/\//i.test(clean)) {
                return {
                  url: clean,
                  quality: p.quality,
                  mimeType: inferMime(clean),
                };
              }
            }
            return null;
          } catch {
            return null;
          }
        })()
      );
    }

    for (const { q, tag } of candidates) {
      if (targetMid) {
        racers.push(
          probeUrl(
            `${VKEYS_TENCENT_BASE}?${paramKey}=${encodeURIComponent(targetMid)}&quality=${q}`,
            tag,
            `QQVkeys.mid.q${q}`
          )
        );
      }
      if (searchPhrase) {
        racers.push(
          probeUrl(
            `${VKEYS_TENCENT_BASE}?word=${encodeURIComponent(searchPhrase)}&choose=1&quality=${q}`,
            tag,
            `QQVkeys.choose.q${q}`
          )
        );
      }
    }

    return new Promise<MediaSourceResult | null>((resolve) => {
      if (racers.length === 0) {
        resolve(null);
        return;
      }
      let remaining = racers.length;
      let settled = false;
      for (const p of racers) {
        p.then((hit) => {
          if (settled) return;
          if (hit) {
            settled = true;
            resolve(hit);
          } else {
            remaining -= 1;
            if (remaining <= 0) {
              settled = true;
              resolve(null);
            }
          }
        }).catch(() => {
          if (settled) return;
          remaining -= 1;
          if (remaining <= 0) {
            settled = true;
            resolve(null);
          }
        });
      }
    });
  },

  async getLyric(track: TrackMeta): Promise<string | null> {
    const extra = (track.extra ?? {}) as Record<string, unknown>;
    const mid = String(extra.songmid || track.id || '').trim();
    if (!mid) return null;

    try {
      const res = await withTimeout(
        fetch(`${VKEYS_LYRIC_BASE}?mid=${encodeURIComponent(mid)}`, {
          headers: { 'User-Agent': USER_AGENT },
        }),
        6500,
        'QQVkeys.getLyric'
      );
      if (!res.ok) return null;
      const json = (await res.json()) as {
        code?: number;
        data?: { lrc?: string; trans?: string };
      };
      const lrc = json?.data?.lrc?.trim();
      return lrc || null;
    } catch {
      return null;
    }
  },
};
