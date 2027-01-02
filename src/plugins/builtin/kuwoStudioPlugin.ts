import {
  MediaSourceResult,
  MusicPlugin,
  SearchTracksResult,
  TrackMeta,
} from '@/types';
import { loadSettings } from '@/db/settingsStorage';
import { withTimeout } from '../runtime';

const OIAPI_KUWO_BASE = 'https://oiapi.net/api/Kuwo';
const CHANGQING_KW_BASE = 'https://musicapi.haitangw.net/music/kw.php';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export const NON_ORIGINAL_VOCAL_RE =
  /(伴奏|ktv|消音|纯音乐|钢琴版|吉他版|古筝|翻唱|cover|串烧|dj版|remix|变速|加速|降调|0\.8x|片段|铃声|前奏|教学|和声伴奏|原版伴奏|\(原唱|（原唱)/i;

const LIVE_VARIANT_RE = /(live|现场|演唱会|音乐节|晚会|春晚)/i;

export function normalizeCompareText(text?: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[\(\[（【][^)\]）】]*[\)\]）】]/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fff\u3040-\u30ff]+/g, '')
    .trim();
}

/**
 * Returns true if the candidate track looks like a karaoke backing track,
 * instrumental, cover, DJ remix, or Live version that wasn't requested.
 */
export function isNonOriginalVocalVariant(
  title: string,
  artist: string,
  album?: string,
  requestedQuery?: string
): boolean {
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

/**
 * Checks whether a candidate artist matches the requested original singer
 * (prevents NetEase cover artists like "RyaVocal" from replacing "周杰伦").
 */
export function artistsCompatible(
  candidateArtist?: string,
  wantedArtist?: string
): boolean {
  const want = normalizeCompareText(wantedArtist);
  if (!want || want === 'unknownartist' || want === '未知歌手') return true;
  const cand = normalizeCompareText(candidateArtist);
  if (!cand) return false;
  if (cand === want || cand.includes(want) || want.includes(cand)) return true;

  // Multi-artist check (e.g. "周杰伦 / 费玉清")
  const wantTokens = String(wantedArtist || '')
    .split(/\s*(?:\/|、|&|,|，)\s*/)
    .map(normalizeCompareText)
    .filter((t) => t.length >= 2);
  return wantTokens.some((tok) => cand.includes(tok));
}

export async function verifyFullAudioStream(
  url: string,
  expectedDurationMs?: number,
  headers?: Record<string, string>
): Promise<{ ok: boolean; finalUrl: string; bytes: number; mime: string }> {
  try {
    const res = await withTimeout(
      fetch(url, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent': USER_AGENT,
          ...(headers || {}),
          Range: 'bytes=0-1023',
        },
      }),
      4500,
      'KuwoStudio.verify'
    );
    if (res.status !== 200 && res.status !== 206) {
      return { ok: false, finalUrl: res.url || url, bytes: 0, mime: '' };
    }
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html') || ct.includes('application/json') || ct.includes('xml')) {
      return { ok: false, finalUrl: res.url || url, bytes: 0, mime: ct };
    }
    const cr = res.headers.get('content-range') || '';
    const cl = res.headers.get('content-length') || '';
    const bytes = cr.includes('/') ? Number(cr.split('/')[1]) || 0 : Number(cl) || 0;

    // Reject broken 0.1MB stubs AND 30s VIP preview snippets (~0.5–0.95MB)
    const minBytes =
      expectedDurationMs && expectedDurationMs > 90_000 ? 1_250_000 : 350_000;
    if (bytes > 0 && bytes < minBytes) {
      return { ok: false, finalUrl: res.url || url, bytes, mime: ct };
    }

    const finalUrl = (res.url || url).replace(/^http:\/\//i, 'https://');
    return {
      ok: true,
      finalUrl: finalUrl.startsWith('http') ? finalUrl : url,
      bytes,
      mime: ct.includes('flac') ? 'audio/flac' : ct.includes('mp4') ? 'audio/mp4' : 'audio/mpeg',
    };
  } catch {
    return { ok: false, finalUrl: url, bytes: 0, mime: '' };
  }
}

interface OiapiKuwoItem {
  song?: string;
  singer?: string;
  time?: string | number;
  album?: string;
  rid?: string;
  picture?: string;
}

async function fetchOiapiKuwoItems(keyword: string): Promise<OiapiKuwoItem[]> {
  const clean = keyword.trim();
  if (!clean) return [];
  try {
    const url = `${OIAPI_KUWO_BASE}?msg=${encodeURIComponent(clean)}`;
    const res = await withTimeout(
      fetch(url, { headers: { 'User-Agent': USER_AGENT } }),
      7000,
      'KuwoStudio.search'
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      code?: number;
      data?: { items?: OiapiKuwoItem[] };
    };
    return Array.isArray(json?.data?.items) ? json.data.items : [];
  } catch {
    return [];
  }
}

function mapOiapiItem(item: OiapiKuwoItem, listIndex: number, queryUsed: string): TrackMeta | null {
  const rid = String(item.rid || '').replace(/^MUSIC_/i, '').trim();
  const title = String(item.song || '').trim();
  if (!rid || !title) return null;
  const durSec = Number(item.time || 0);
  const cover = item.picture ? String(item.picture).replace(/^http:\/\//i, 'https://') : undefined;
  return {
    id: rid,
    pluginId: 'builtin_kuwo_studio',
    title,
    artist: String(item.singer || 'Unknown Artist').trim(),
    album: item.album ? String(item.album).trim() : undefined,
    durationMs: durSec > 0 ? Math.round(durSec * 1000) : undefined,
    coverUrl: cover,
    extra: {
      rid,
      oiapiQuery: queryUsed,
      oiapiIndex: listIndex + 1,
      source: 'kuwo_studio',
    },
  };
}

export async function searchKuwoStudioTracks(
  query: string,
  limit = 15
): Promise<TrackMeta[]> {
  const clean = query.trim();
  if (!clean) return [];

  // Fire exact query and title-only query concurrently when query has "Song Artist"
  // so oiapi code:-2 never wastes a serial 7s roundtrip!
  const tokens = clean.split(/\s+/).filter(Boolean);
  let usedQuery = clean;
  let artistHint = '';
  let rawItems: OiapiKuwoItem[] = [];

  if (tokens.length >= 2) {
    const [fullItems, titleItems] = await Promise.all([
      fetchOiapiKuwoItems(clean),
      fetchOiapiKuwoItems(tokens[0]),
    ]);
    if (fullItems.length > 0) {
      rawItems = fullItems;
      usedQuery = clean;
    } else if (titleItems.length > 0) {
      rawItems = titleItems;
      usedQuery = tokens[0];
      artistHint = tokens.slice(1).join(' ');
    }
  } else {
    rawItems = await fetchOiapiKuwoItems(clean);
  }

  const mapped: Array<{ track: TrackMeta; score: number }> = [];
  const seenRid = new Set<string>();

  for (let i = 0; i < rawItems.length; i++) {
    const t = mapOiapiItem(rawItems[i], i, usedQuery);
    if (!t || seenRid.has(t.id)) continue;
    seenRid.add(t.id);

    // Filter out ringtone fragments (< 75s) and non-original vocals (伴奏/KTV/翻唱/Live)
    if (t.durationMs && t.durationMs > 0 && t.durationMs < 75_000) continue;
    if (isNonOriginalVocalVariant(t.title, t.artist, t.album, clean)) continue;
    if (artistHint && !artistsCompatible(t.artist, artistHint)) continue;

    let score = 0;
    if (t.album) score += 20;
    if (t.durationMs && t.durationMs >= 150_000) score += 15;
    if (artistHint && artistsCompatible(t.artist, artistHint)) score += 40;
    if (normalizeCompareText(t.title) === normalizeCompareText(usedQuery)) score += 30;
    mapped.push({ track: t, score });
  }

  mapped.sort((a, b) => b.score - a.score);
  return mapped.slice(0, limit).map((x) => x.track);
}

export const kuwoStudioPlugin: MusicPlugin = {
  id: 'builtin_kuwo_studio',
  name: '酷我原唱 (HQ/FLAC)',
  version: '1.0.0',
  author: 'Onkyo Built-in',
  description:
    '官方母带原唱音源（支持周杰伦等华语完整原唱 320k / FLAC 无损，自动过滤伴奏、翻唱与 30 秒试听）',
  isBuiltin: true,
  supportedFeatures: ['search', 'getMediaSource', 'getLyric'],

  async searchTracks(
    query: string,
    _page = 1,
    limit = 15
  ): Promise<SearchTracksResult> {
    const items = await searchKuwoStudioTracks(query, limit);
    return { items, hasMore: false };
  },

  async getMediaSource(track: TrackMeta): Promise<MediaSourceResult | null> {
    const extra = (track.extra ?? {}) as Record<string, unknown>;
    let rid = String(extra.rid || track.id || '').replace(/^MUSIC_/i, '').trim();
    let oiapiQuery = typeof extra.oiapiQuery === 'string' ? extra.oiapiQuery : '';
    let oiapiIndex = typeof extra.oiapiIndex === 'number' ? extra.oiapiIndex : 0;

    // If invoked with a non-numeric ID (e.g. from another source), search studio original first
    if (!/^\d+$/.test(rid)) {
      const hits = await searchKuwoStudioTracks(`${track.title} ${track.artist}`.trim(), 5);
      const best = hits.find(
        (h) =>
          artistsCompatible(h.artist, track.artist) &&
          !isNonOriginalVocalVariant(h.title, h.artist, h.album, track.title)
      );
      if (!best) return null;
      rid = best.id;
      oiapiQuery = String(best.extra?.oiapiQuery || '');
      oiapiIndex = Number(best.extra?.oiapiIndex || 0);
    }

    const qualitySetting = loadSettings().mscdQuality ?? 320;
    const changqingLevels: Array<{ lv: string; tag: 'lossless' | 'high' | 'standard' }> =
      qualitySetting >= 2000
        ? [
            { lv: 'lossless', tag: 'lossless' },
            { lv: 'exhigh', tag: 'high' },
            { lv: 'standard', tag: 'standard' },
          ]
        : qualitySetting >= 320
          ? [
              { lv: 'exhigh', tag: 'high' },
              { lv: 'standard', tag: 'standard' },
            ]
          : [
              { lv: 'standard', tag: 'standard' },
              { lv: 'exhigh', tag: 'high' },
            ];

    // Race all Changqing levels AND oiapi bitrates concurrently so the fastest verified full-length track wins!
    const racers: Array<Promise<MediaSourceResult | null>> = changqingLevels.map(
      async ({ lv, tag }) => {
        const url = `${CHANGQING_KW_BASE}?type=mp3&id=${encodeURIComponent(rid)}&level=${lv}`;
        const verified = await verifyFullAudioStream(url, track.durationMs);
        if (verified.ok) {
          return {
            url: verified.finalUrl,
            quality: verified.mime.includes('flac') ? 'lossless' : tag,
            mimeType: verified.mime,
          };
        }
        return null;
      }
    );

    if (oiapiQuery && oiapiIndex > 0) {
      const brs: Array<{ br: number; tag: 'lossless' | 'high' | 'standard' }> =
        qualitySetting >= 2000
          ? [
              { br: 1, tag: 'lossless' },
              { br: 5, tag: 'high' },
            ]
          : [
              { br: 5, tag: 'high' },
              { br: 7, tag: 'standard' },
            ];
      for (const { br, tag } of brs) {
        racers.push(
          (async () => {
            try {
              const url = `${OIAPI_KUWO_BASE}?msg=${encodeURIComponent(oiapiQuery)}&n=${oiapiIndex}&br=${br}`;
              const res = await withTimeout(
                fetch(url, { headers: { 'User-Agent': USER_AGENT } }),
                3800,
                `KuwoStudio.oiapi.br${br}`
              );
              if (!res.ok) return null;
              const json = (await res.json()) as { data?: { url?: string } };
              const audioUrl = json?.data?.url?.trim();
              if (!audioUrl) return null;
              const verified = await verifyFullAudioStream(audioUrl, track.durationMs);
              if (verified.ok) {
                return {
                  url: verified.finalUrl,
                  quality: verified.mime.includes('flac') ? 'lossless' : tag,
                  mimeType: verified.mime,
                };
              }
              return null;
            } catch {
              return null;
            }
          })()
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
    // Official synced LRC via VKeys Tencent lyric lookup by title + artist
    try {
      const q = `${track.title} ${track.artist}`.trim();
      const sRes = await withTimeout(
        fetch(
          `https://api.vkeys.cn/v2/music/tencent?word=${encodeURIComponent(q)}&num=3`,
          { headers: { 'User-Agent': USER_AGENT } }
        ),
        6000,
        'KuwoStudio.lyricSearch'
      );
      if (sRes.ok) {
        const sJson = (await sRes.json()) as {
          code?: number;
          data?: Array<{ mid?: string; singer?: string }>;
        };
        const hit =
          (sJson.data ?? []).find((d) => artistsCompatible(d.singer, track.artist)) ??
          sJson.data?.[0];
        if (hit?.mid) {
          const lRes = await withTimeout(
            fetch(
              `https://api.vkeys.cn/v2/music/tencent/lyric?mid=${encodeURIComponent(hit.mid)}`,
              { headers: { 'User-Agent': USER_AGENT } }
            ),
            6000,
            'KuwoStudio.lyricFetch'
          );
          if (lRes.ok) {
            const lJson = (await lRes.json()) as { data?: { lrc?: string } };
            if (lJson?.data?.lrc?.trim()) return lJson.data.lrc.trim();
          }
        }
      }
    } catch {
      // ignore
    }
    return null;
  },
};
