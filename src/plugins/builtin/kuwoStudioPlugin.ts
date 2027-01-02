import {
  MediaSourceResult,
  MusicPlugin,
  SearchTracksResult,
  TrackMeta,
} from '@/types';
import { loadSettings } from '@/db/settingsStorage';
import { withTimeout } from '../runtime';
import { extractPrimaryArtist } from './bilibiliAudioPlugin';

const OIAPI_KUWO_BASE = 'https://oiapi.net/api/Kuwo';
const CHANGQING_KW_BASE = 'https://musicapi.haitangw.net/music/kw.php';
const XINGHAI_KW_API = 'https://yy.zddyr.top/lx/api/';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function encodeBase64Ascii(str: string): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
  let out = '';
  let i = 0;
  while (i < str.length) {
    const c1 = str.charCodeAt(i++) & 0xff;
    if (i === str.length) {
      out += chars.charAt(c1 >> 2);
      out += chars.charAt((c1 & 0x3) << 4);
      out += '==';
      break;
    }
    const c2 = str.charCodeAt(i++) & 0xff;
    if (i === str.length) {
      out += chars.charAt(c1 >> 2);
      out += chars.charAt(((c1 & 0x3) << 4) | ((c2 & 0xf0) >> 4));
      out += chars.charAt((c2 & 0xf) << 2);
      out += '=';
      break;
    }
    const c3 = str.charCodeAt(i++) & 0xff;
    out += chars.charAt(c1 >> 2);
    out += chars.charAt(((c1 & 0x3) << 4) | ((c2 & 0xf0) >> 4));
    out += chars.charAt(((c2 & 0xf) << 2) | ((c3 & 0xc0) >> 6));
    out += chars.charAt(c3 & 0x3f);
  }
  return out;
}

export const NON_ORIGINAL_VOCAL_RE =
  /(伴奏|ktv|消音|纯音乐|钢琴版|吉他版|古筝|翻唱|cover|串烧|dj版|remix|变速|加速|降调|0\.8x|片段|铃声|前奏|教学|和声伴奏|原版伴奏|\(原唱|（原唱)/i;

const LIVE_VARIANT_RE = /(live|现场|演唱会|音乐节|晚会|春晚)/i;

const CJK_VARIANT_MAP: Record<string, string> = {
  師: '师', 澤: '泽', 傑: '杰', 倫: '伦', 陳: '陈', 讓: '让', 譲: '让',
  龍: '龙', 風: '风', 時: '时', 樂: '乐', 華: '华', 東: '东', 國: '国',
  夢: '梦', 愛: '爱', 聲: '声', 電: '电', 聽: '听', 聴: '听', 廣: '广',
  車: '车', 馬: '马', 鳥: '鸟', 魚: '鱼', 黒: '黑', 櫻: '樱', 桜: '樱',
  繪: '绘', 絵: '绘', 亞: '亚', 麗: '丽', 蘭: '兰', 鈴: '铃', 輝: '辉',
  遙: '遥', 嵐: '岚', 濱: '滨', 島: '岛', 實: '实', 純: '纯', 線: '线',
  紅: '红', 藍: '蓝', 綠: '绿', 黃: '黄', 銀: '银', 鐵: '铁', 劍: '剑',
  雲: '云', 霧: '雾', 徹: '彻', 凜: '凛', 詩: '诗', 響: '响', 語: '语',
  說: '说', 讀: '读', 寫: '写', 飛: '飞', 機: '机', 場: '场', 開: '开',
  關: '关', 門: '门', 問: '问', 間: '间', 長: '长', 張: '张', 楊: '杨',
  劉: '刘', 趙: '赵', 吳: '吴', 許: '许', 鄧: '邓', 鄭: '郑', 謝: '谢',
  韓: '韩', 馮: '冯', 蕭: '萧', 葉: '叶', 蘇: '苏', 盧: '卢', 蔣: '蒋',
  鍾: '钟', 陸: '陆', 孫: '孙', 紀: '纪', 齊: '齐', 韋: '韦', 莊: '庄',
};

const ARTIST_STOP_WORDS = new Set([
  'from', 'the', 'and', 'with', 'feat', 'ft', 'by', 'of', 'in', 'on', 'to', 'a', 'an', 'vs', 'ver', 'version',
]);

function foldCjkVariants(s: string): string {
  let out = '';
  for (const ch of s) {
    out += CJK_VARIANT_MAP[ch] ?? ch;
  }
  return out;
}

export function normalizeCompareText(text?: string): string {
  return foldCjkVariants(String(text || '').toLowerCase())
    .replace(/[\(\[（【][^)\]）】]*[\)\]）】]/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fff\u3040-\u30ff]+/g, '')
    .trim();
}

function extractDistinctiveArtistTokens(raw?: string): string[] {
  const folded = foldCjkVariants(String(raw || '').toLowerCase())
    .replace(/[\(\[（【\)\]）】]/g, ' ');
  const parts = folded
    .split(/[\s\/、&,，;；×+·•\-_]+/)
    .map((p) => p.replace(/[^a-z0-9\u4e00-\u9fff\u3040-\u30ff]/g, '').trim())
    .filter((p) => p.length >= 2 && !ARTIST_STOP_WORDS.has(p));
  return Array.from(new Set(parts));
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

  // Cross-script & multi-artist token overlap (handles "TK from 凛冽时雨" <-> "TK from 凛として時雨",
  // "The Chainsmokers / Coldplay" <-> "The Chainsmokers&Coldplay", "米津玄师" <-> "米津玄師", etc.)
  const wantTokens = extractDistinctiveArtistTokens(wantedArtist);
  const candTokens = extractDistinctiveArtistTokens(candidateArtist);
  for (const wt of wantTokens) {
    if (cand.includes(wt)) return true;
    for (const ct of candTokens) {
      if (ct === wt || (wt.length >= 3 && ct.includes(wt)) || (ct.length >= 3 && wt.includes(ct))) {
        return true;
      }
    }
  }
  return false;
}

export function computeMinFullAudioBytes(
  expectedDurationMs?: number,
  contentType?: string,
  finalUrl?: string
): number {
  const isFlac =
    Boolean(contentType && contentType.includes('flac')) ||
    Boolean(finalUrl && /\.flac(\?|$)/i.test(finalUrl));
  if (expectedDurationMs && expectedDurationMs > 0 && expectedDurationMs < 75_000) {
    return isFlac ? 1_200_000 : 280_000;
  }
  const durSec = expectedDurationMs && expectedDurationMs >= 75_000 ? expectedDurationMs / 1000 : 180;
  if (isFlac) {
    return Math.max(4_000_000, Math.round(durSec * 26_000));
  }
  const floor = durSec < 150 ? 1_050_000 : 1_450_000;
  return Math.max(floor, Math.round(durSec * 7_500));
}

export async function verifyFullAudioStream(
  url: string,
  expectedDurationMs?: number,
  headers?: Record<string, string>,
  timeoutMs = 5500
): Promise<{ ok: boolean; finalUrl: string; bytes: number; mime: string }> {
  // Duration-aware Range probe:
  //   - <75s interlude: bytes=0-1023
  //   - 75s..150s shorter songs: bytes=900000-901023 (passes 1.1MB+ full songs, rejects 481KB trials)
  //   - >=150s or unknown: bytes=1350000-1351023 (also catches dishonest 1.0MB/25s ECONNRESET CDNs!)
  const isShortInterlude = Boolean(expectedDurationMs && expectedDurationMs > 0 && expectedDurationMs < 75_000);
  const isMediumSong = Boolean(expectedDurationMs && expectedDurationMs >= 75_000 && expectedDurationMs < 150_000);
  const probeRange = isShortInterlude
    ? 'bytes=0-1023'
    : isMediumSong
      ? 'bytes=900000-901023'
      : 'bytes=1350000-1351023';
  try {
    const res = await withTimeout(
      fetch(url, {
        method: 'GET',
        redirect: 'follow',
        credentials: 'omit',
        headers: {
          'User-Agent': USER_AGENT,
          ...(headers || {}),
          Range: probeRange,
        },
      }),
      timeoutMs,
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
    const finalUrl = (res.url || url).replace(/^http:\/\//i, 'https://');

    // Reject broken stubs AND 25s-30s VIP preview snippets (even at 320k/FLAC or when durationMs=0)
    const minBytes = computeMinFullAudioBytes(expectedDurationMs, ct, finalUrl);
    if (bytes > 0 && bytes < minBytes) {
      return { ok: false, finalUrl, bytes, mime: ct };
    }
    // On React Native Android, OkHttp already fetches the 1KB 206 body before resolving fetch();
    // NEVER call res.arrayBuffer() here because RN's FileReader bridge can fail or buffer full 200 responses!
    if (res.status === 206 && cl && Number(cl) < 64) {
      return { ok: false, finalUrl, bytes, mime: ct };
    }

    return {
      ok: true,
      finalUrl: finalUrl.startsWith('http') ? finalUrl : url,
      bytes,
      mime: ct.includes('flac') || /\.flac(\?|$)/i.test(finalUrl)
        ? 'audio/flac'
        : ct.includes('aac') || /\.aac(\?|$)/i.test(finalUrl)
          ? 'audio/aac'
          : ct.includes('mp4') || /\.m4a(\?|$)/i.test(finalUrl)
            ? 'audio/mp4'
            : 'audio/mpeg',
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
      4200,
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

async function fetchKuwoOfficialRsItems(keyword: string): Promise<OiapiKuwoItem[]> {
  const clean = keyword.trim();
  if (!clean) return [];
  try {
    const url = `http://search.kuwo.cn/r.s?client=kt&all=${encodeURIComponent(clean)}&pn=0&rn=12&ft=music&rformat=json&encoding=utf8`;
    const res = await withTimeout(
      fetch(url, { headers: { 'User-Agent': USER_AGENT } }),
      3600,
      'KuwoOfficial.search'
    );
    if (!res.ok) return [];
    const raw = await res.text();
    const idx = raw.indexOf("'abslist':[");
    if (idx < 0) return [];
    const parts = raw.slice(idx).split(/'AARTIST':/);
    const items: OiapiKuwoItem[] = [];
    for (let i = 1; i < parts.length; i++) {
      const seg = parts[i];
      const get = (k: string): string => {
        const m = seg.match(new RegExp(`'${k}':'((?:[^'\\\\]|\\\\.)*)'`));
        return m ? m[1].replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim() : '';
      };
      const rid = (get('DC_TARGETID') || get('MUSICRID') || get('MP3RID')).replace(/^(MUSIC|MP3)_/i, '');
      const song = get('SONGNAME') || get('NAME');
      if (!rid || !/^\d+$/.test(rid) || !song) continue;
      items.push({
        rid,
        song,
        singer: get('ARTIST') || 'Unknown Artist',
        album: get('ALBUM') || undefined,
        time: Number(get('DURATION') || 0),
      });
    }
    return items;
  } catch {
    return [];
  }
}

function mapOiapiItem(
  item: OiapiKuwoItem,
  listIndex: number,
  queryUsed: string,
  fromOiapi: boolean
): TrackMeta | null {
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
      oiapiQuery: fromOiapi ? queryUsed : '',
      oiapiIndex: fromOiapi ? listIndex + 1 : 0,
      source: 'kuwo_studio',
    },
  };
}

export async function searchKuwoStudioTracks(
  query: string,
  limit = 15,
  explicitTitleFallback?: string,
  explicitArtistHint?: string
): Promise<TrackMeta[]> {
  const clean = query.trim();
  if (!clean) return [];

  const tokens = clean.split(/\s+/).filter(Boolean);
  let usedQuery = clean;
  let artistHint = explicitArtistHint?.trim() || '';

  // Query official Kuwo r.s (~680ms, always alive) AND oiapi concurrently so oiapi code:-2 never breaks Kuwo!
  const [rsItems, oiItems] = await Promise.all([
    fetchKuwoOfficialRsItems(clean),
    fetchOiapiKuwoItems(clean),
  ]);
  let combined: Array<{ item: OiapiKuwoItem; fromOiapi: boolean; oiIdx: number }> = [
    ...oiItems.map((item, idx) => ({ item, fromOiapi: true, oiIdx: idx })),
    ...rsItems.map((item) => ({ item, fromOiapi: false, oiIdx: -1 })),
  ];

  if (combined.length === 0) {
    const fallbackTitle = (explicitTitleFallback?.trim() || (tokens.length >= 2 ? tokens[0] : '')).trim();
    if (fallbackTitle && fallbackTitle !== clean) {
      usedQuery = fallbackTitle;
      if (!artistHint && tokens.length >= 2) {
        artistHint = tokens.slice(1).join(' ');
      }
      const [rs2, oi2] = await Promise.all([
        fetchKuwoOfficialRsItems(fallbackTitle),
        fetchOiapiKuwoItems(fallbackTitle),
      ]);
      combined = [
        ...oi2.map((item, idx) => ({ item, fromOiapi: true, oiIdx: idx })),
        ...rs2.map((item) => ({ item, fromOiapi: false, oiIdx: -1 })),
      ];
    }
  }

  const mapped: Array<{ track: TrackMeta; score: number }> = [];
  const seenRid = new Set<string>();

  for (let i = 0; i < combined.length; i++) {
    const { item, fromOiapi, oiIdx } = combined[i];
    const t = mapOiapiItem(item, oiIdx, usedQuery, fromOiapi);
    if (!t || seenRid.has(t.id)) continue;
    seenRid.add(t.id);

    // Filter out ringtone fragments (< 75s) and non-original vocals (伴奏/KTV/翻唱/Live)
    if (t.durationMs && t.durationMs > 0 && t.durationMs < 75_000) continue;
    if (isNonOriginalVocalVariant(t.title, t.artist, t.album, clean)) continue;

    let score = 0;
    if (t.album) score += 20;
    if (t.durationMs && t.durationMs >= 150_000) score += 15;
    if (artistHint && artistsCompatible(t.artist, artistHint)) score += 45;
    if (normalizeCompareText(t.title) === normalizeCompareText(explicitTitleFallback || usedQuery)) score += 35;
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
      const cleanTitle = track.title
        .replace(/[\(\[（【][^)\]）】]*[\)\]）】]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const baseTitle = cleanTitle || track.title;
      const firstArtist = extractPrimaryArtist(track.artist);
      const hits = await searchKuwoStudioTracks(
        `${baseTitle} ${firstArtist}`.trim(),
        10,
        baseTitle,
        track.artist
      );
      let best = hits.find(
        (h) =>
          artistsCompatible(h.artist, track.artist) &&
          !isNonOriginalVocalVariant(h.title, h.artist, h.album, track.title)
      );
      if (!best) {
        const wantTitle = normalizeCompareText(baseTitle);
        best = hits.find(
          (h) =>
            normalizeCompareText(h.title) === wantTitle &&
            !isNonOriginalVocalVariant(h.title, h.artist, h.album, track.title) &&
            (!track.durationMs || !h.durationMs || Math.abs(h.durationMs - track.durationMs) <= 15_000)
        );
      }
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

    // Race Changqing levels, Xinghai Kuwo backend, AND oiapi bitrates concurrently
    const racers: Array<Promise<MediaSourceResult | null>> = changqingLevels.map(
      async ({ lv, tag }) => {
        const url = `${CHANGQING_KW_BASE}?type=mp3&id=${encodeURIComponent(rid)}&level=${lv}`;
        for (let attempt = 0; attempt < 2; attempt++) {
          const t0 = Date.now();
          const verified = await verifyFullAudioStream(url, track.durationMs, undefined, attempt === 0 ? 5500 : 4500);
          if (verified.ok) {
            return {
              url: verified.finalUrl,
              quality: verified.mime.includes('flac') ? 'lossless' : tag,
              mimeType: verified.mime,
            };
          }
          if (Date.now() - t0 > 3500) break;
        }
        return null;
      }
    );

    // Fast Xinghai Kuwo backend racer (works reliably when Changqing/Oiapi time out!)
    racers.push(
      (async (): Promise<MediaSourceResult | null> => {
        try {
          const token = encodeBase64Ascii(
            JSON.stringify({
              device_id: 'lx-' + Math.random().toString(36).slice(2, 10),
              ip: '0.0.0.0',
              timestamp: Math.floor(Date.now() / 1000),
              random: Math.random().toString(36).slice(2, 12),
            })
          );
          const qs =
            `source=kw&name=${encodeURIComponent(track.title || '')}` +
            `&singer=${encodeURIComponent(track.artist || '')}` +
            `&songmid=${encodeURIComponent(rid)}&interval=&albumName=${encodeURIComponent(track.album || '')}&quality=128k`;
          const res = await withTimeout(
            fetch(`${XINGHAI_KW_API}?${qs}`, {
              headers: {
                'X-Token': token,
                'X-Client': 'lx-aggregate/11.7',
                'User-Agent': 'LX-Music-Mobile',
              },
            }),
            4000,
            'KuwoStudio.xinghai'
          );
          if (!res.ok) return null;
          const json = (await res.json()) as { code?: number; url?: string };
          if (Number(json?.code) !== 200 || !json?.url) return null;
          const verified = await verifyFullAudioStream(json.url, track.durationMs, undefined, 4500);
          if (!verified.ok) return null;
          return {
            url: verified.finalUrl,
            quality: verified.mime.includes('flac') ? 'lossless' : 'standard',
            mimeType: verified.mime,
          };
        } catch {
          return null;
        }
      })()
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
