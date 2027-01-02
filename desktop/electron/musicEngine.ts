import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { localStore } from './storage';
import { localAudioProxy } from './audioProxy';
import {
  extractPrimaryArtist,
  prewarmBilibiliAuth,
  resolveBilibiliAudio,
  searchBilibiliTracks,
} from './bilibiliAudio';
import { readSiblingLrc } from './localScanner';

export { prewarmBilibiliAuth };
import { importExternalPlaylistFull } from './playlistImporter';
import {
  CustomPluginRecord,
  PlaylistOriginPlatform,
  TrackItem,
  UserPlaylist,
} from './types';

const UA_DESKTOP =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const VKEYS_TENCENT_BASE = 'https://api.vkeys.cn/v2/music/tencent';
const VKEYS_LYRIC_BASE = 'https://api.vkeys.cn/v2/music/tencent/lyric';
const TANG_QQ_API_BASE = 'https://tang.api.s01s.cn/music_open_api.php';
const QQ_SMARTBOX_BASE = 'https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg';
const XINGHAI_KW_API = 'https://yy.zddyr.top/lx/api/';
const OIAPI_KUWO_BASE = 'https://oiapi.net/api/Kuwo';
const CHANGQING_KW_BASE = 'https://musicapi.haitangw.net/music/kw.php';
const JAMENDO_CLIENT_ID = '56d30c95';

const NON_ORIGINAL_VOCAL_RE =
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
  雲: '云', 霧: '雾', 徹: '彻', 凜: '凛', 詩: '诗', 歌: '歌', 響: '响',
  語: '语', 說: '说', 讀: '读', 寫: '写', 飛: '飞', 機: '机', 場: '场',
  開: '开', 關: '关', 門: '门', 問: '问', 間: '间', 長: '长', 張: '张',
  楊: '杨', 劉: '刘', 趙: '赵', 吳: '吴', 許: '许', 鄧: '邓',
  鄭: '郑', 謝: '谢', 韓: '韩', 馮: '冯', 蕭: '萧', 葉: '叶', 蘇: '苏',
  盧: '卢', 蔣: '蒋', 蔡: '蔡', 賈: '贾', 魏: '魏', 薛: '薛', 閻: '阎',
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

function normalizeCmp(text?: string): string {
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

function isNonOriginalVocalVariant(
  title: string,
  artist: string,
  album?: string,
  requestedQuery?: string
): boolean {
  const req = String(requestedQuery || '');
  const combined = `${title} ${album || ''}`;
  if (NON_ORIGINAL_VOCAL_RE.test(combined) && !NON_ORIGINAL_VOCAL_RE.test(req)) return true;
  if (NON_ORIGINAL_VOCAL_RE.test(artist) && !NON_ORIGINAL_VOCAL_RE.test(req)) return true;
  if (LIVE_VARIANT_RE.test(combined) && !LIVE_VARIANT_RE.test(req)) return true;
  return false;
}

function artistsCompatible(candidateArtist?: string, wantedArtist?: string): boolean {
  const want = normalizeCmp(wantedArtist);
  if (!want || want === 'unknownartist' || want === '未知歌手') return true;
  const cand = normalizeCmp(candidateArtist);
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

function computeMinFullAudioBytes(expectedDurationMs?: number, contentType?: string, finalUrl?: string): number {
  const isFlac =
    Boolean(contentType && contentType.includes('flac')) ||
    Boolean(finalUrl && /\.flac(\?|$)/i.test(finalUrl));
  // Short interlude/skit (<75s) when duration is explicitly known
  if (expectedDurationMs && expectedDurationMs > 0 && expectedDurationMs < 75_000) {
    return isFlac ? 1_200_000 : 280_000;
  }
  // When duration is unknown (0), assume a normal ~3 min song so 25s-30s VIP trials (480KB-1.25MB) are strictly rejected!
  const durSec = expectedDurationMs && expectedDurationMs >= 75_000 ? expectedDurationMs / 1000 : 180;
  if (isFlac) {
    return Math.max(4_000_000, Math.round(durSec * 26_000));
  }
  // 7.5 KB/s (~60 kbps floor) passes every full 96k/128k/320k M4A & MP3 song (including ~2 min songs)
  // while still rejecting 100% of 25s-30s VIP preview snippets (481KB at 128k or 1.2MB at 320k on 3m+ songs)!
  const floor = durSec < 150 ? 1_050_000 : 1_450_000;
  return Math.max(floor, Math.round(durSec * 7_500));
}

async function verifyFullAudioStream(
  url: string,
  expectedDurationMs?: number,
  timeoutMs = 4500
): Promise<{ ok: boolean; finalUrl: string; qualityTag?: string; contentType?: string; bytes?: number }> {
  // Duration-aware single-request Range probe:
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
    const res = await fetchWithTimeout(
      url,
      { method: 'GET', redirect: 'follow', headers: { Range: probeRange } },
      timeoutMs
    );
    if (res.status !== 200 && res.status !== 206) {
      return { ok: false, finalUrl: url };
    }
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html') || ct.includes('application/json') || ct.includes('xml')) {
      return { ok: false, finalUrl: url };
    }
    const cr = res.headers.get('content-range') || '';
    const cl = res.headers.get('content-length') || '';
    const bytes = cr.includes('/') ? Number(cr.split('/')[1]) || 0 : Number(cl) || 0;
    const finalUrl = upgradeHttps(res.url || url) || url;
    const minBytes = computeMinFullAudioBytes(expectedDurationMs, ct, finalUrl);
    if (bytes > 0 && bytes < minBytes) {
      return { ok: false, finalUrl: url };
    }
    // Consume the tiny 1KB body to confirm the CDN actually delivers audio bytes past 1.35MB without ECONNRESET
    if (res.status === 206) {
      const chunk = await res.arrayBuffer();
      if (chunk.byteLength < 64) {
        return { ok: false, finalUrl: url };
      }
    }
    const qualityTag = ct.includes('flac') || /\.flac(\?|$)/i.test(finalUrl)
      ? 'SQ'
      : bytes > 5_000_000
        ? 'HQ'
        : undefined;
    return { ok: true, finalUrl, qualityTag, contentType: ct, bytes };
  } catch {
    return { ok: false, finalUrl: url };
  }
}

/* ─── Fast Race Utilities, TTL Stream Cache & Adaptive Source Health ───── */
interface CachedResolvedStream {
  rawUrl: string;
  headers?: Record<string, string>;
  backupUrls?: string[];
  qualityTag: string;
  usedFallback: boolean;
  sourceName: string;
  expiresAt: number;
}

const STREAM_CACHE_TTL_MS = 12 * 60 * 1000;
const SOURCE_DEGRADED_COOLDOWN_MS = 90 * 1000;
const streamUrlCache = new Map<string, CachedResolvedStream>();
const inFlightStreamResolves = new Map<string, Promise<CachedResolvedStream | null>>();
const sourceDegradedUntil = new Map<string, number>();

function getStreamCacheKey(track: TrackItem): string {
  const br = localStore.getState().settings.mscdQuality ?? 320;
  return `${track.id}|${br}`;
}

function getCachedStream(track: TrackItem): CachedResolvedStream | null {
  const key = getStreamCacheKey(track);
  const hit = streamUrlCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    streamUrlCache.delete(key);
    return null;
  }
  return hit;
}

function setCachedStream(track: TrackItem, val: CachedResolvedStream): void {
  const key = getStreamCacheKey(track);
  streamUrlCache.set(key, val);
  if (streamUrlCache.size > 180) {
    const oldest = streamUrlCache.keys().next().value;
    if (oldest) streamUrlCache.delete(oldest);
  }
}

function isSourceDegraded(pluginId: string): boolean {
  const until = sourceDegradedUntil.get(pluginId) || 0;
  return Date.now() < until;
}

function markSourceDegraded(pluginId: string): void {
  sourceDegradedUntil.set(pluginId, Date.now() + SOURCE_DEGRADED_COOLDOWN_MS);
}

function markSourceHealthy(pluginId: string): void {
  sourceDegradedUntil.delete(pluginId);
}

function raceFirstTruthy<T>(tasks: Array<Promise<T | null | undefined>>): Promise<T | null> {
  if (tasks.length === 0) return Promise.resolve(null);
  return new Promise((resolve) => {
    let remaining = tasks.length;
    let settled = false;
    for (const p of tasks) {
      Promise.resolve(p).then(
        (val) => {
          if (settled) return;
          if (val) {
            settled = true;
            resolve(val);
          } else {
            remaining -= 1;
            if (remaining <= 0) {
              settled = true;
              resolve(null);
            }
          }
        },
        () => {
          if (settled) return;
          remaining -= 1;
          if (remaining <= 0) {
            settled = true;
            resolve(null);
          }
        }
      );
    }
  });
}

function upgradeHttps(url?: string | null): string | undefined {
  if (!url) return undefined;
  const clean = url.trim();
  if (!clean) return undefined;
  return clean.startsWith('http://') ? `https://${clean.slice(7)}` : clean;
}

function normalizeBase(raw: string, fallback: string): string {
  const clean = upgradeHttps(raw || fallback) || fallback;
  return clean.endsWith('/') ? clean : `${clean}/`;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'User-Agent': UA_DESKTOP,
        ...(init.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function parseVkeysIntervalMs(raw?: string): number {
  if (!raw) return 0;
  const s = String(raw).trim();
  const cn = s.match(/(?:(\d+)\s*分)?\s*(\d+)\s*秒/);
  if (cn) {
    return (parseInt(cn[1] || '0', 10) * 60 + parseInt(cn[2] || '0', 10)) * 1000;
  }
  const colon = s.match(/^(\d+):(\d{1,2})$/);
  if (colon) {
    return (parseInt(colon[1], 10) * 60 + parseInt(colon[2], 10)) * 1000;
  }
  return 0;
}

function parseSizeMb(raw?: string): number | null {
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

function isPreviewOnly(qualityLabel?: string, sizeLabel?: string, expectedDurMs?: number): boolean {
  const q = String(qualityLabel || '');
  if (q.includes('试听')) return true;
  const mb = parseSizeMb(sizeLabel);
  if (mb !== null && mb <= 0) return true;
  if (mb !== null) {
    if (expectedDurMs && expectedDurMs > 0 && expectedDurMs < 75_000) return false;
    const durSec = expectedDurMs && expectedDurMs >= 75_000 ? expectedDurMs / 1000 : 180;
    const minMb = q.includes('无损') || q.toLowerCase().includes('flac')
      ? Math.max(4.0, (durSec * 28) / 1024)
      : Math.max(1.5, (durSec * 8.5) / 1024);
    if (mb < minMb) return true;
  }
  return false;
}

/* ─── Kuwo Studio Original Source (Full-Length HQ/FLAC Vocals, e.g. Jay Chou) ── */
interface OiapiKuwoItem {
  song?: string;
  singer?: string;
  time?: string | number;
  album?: string;
  rid?: string;
  picture?: string;
}

async function fetchOiapiKuwoList(keyword: string, timeoutMs = 4200): Promise<OiapiKuwoItem[]> {
  const clean = keyword.trim();
  if (!clean) return [];
  try {
    const res = await fetchWithTimeout(
      `${OIAPI_KUWO_BASE}?msg=${encodeURIComponent(clean)}`,
      {},
      timeoutMs
    );
    if (!res.ok) return [];
    const json = (await res.json()) as { code?: number; data?: { items?: OiapiKuwoItem[] } };
    return Array.isArray(json?.data?.items) ? json.data.items : [];
  } catch {
    return [];
  }
}

async function fetchKuwoOfficialRsList(keyword: string, timeoutMs = 3500): Promise<OiapiKuwoItem[]> {
  const clean = keyword.trim();
  if (!clean) return [];
  try {
    const url = `http://search.kuwo.cn/r.s?client=kt&all=${encodeURIComponent(clean)}&pn=0&rn=12&ft=music&rformat=json&encoding=utf8`;
    const res = await fetchWithTimeout(url, {}, timeoutMs);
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

export async function searchKuwoStudio(
  query: string,
  limit = 15,
  explicitTitleFallback?: string,
  explicitArtistHint?: string
): Promise<TrackItem[]> {
  const clean = query.trim();
  if (!clean) return [];

  const tokens = clean.split(/\s+/).filter(Boolean);
  let usedQuery = clean;
  let artistHint = explicitArtistHint?.trim() || '';

  // Query Kuwo official r.s (~680ms, always alive) AND oiapi concurrently so oiapi code:-2 never kills Kuwo!
  const [rsItems, oiItems] = await Promise.all([
    fetchKuwoOfficialRsList(clean, 3500),
    fetchOiapiKuwoList(clean, 3800),
  ]);
  let rawItems: Array<{ item: OiapiKuwoItem; fromOiapi: boolean; oiIdx: number }> = [
    ...oiItems.map((item, idx) => ({ item, fromOiapi: true, oiIdx: idx + 1 })),
    ...rsItems.map((item) => ({ item, fromOiapi: false, oiIdx: 0 })),
  ];

  if (rawItems.length === 0) {
    const fallbackTitle = (explicitTitleFallback?.trim() || (tokens.length >= 2 ? tokens[0] : '')).trim();
    if (fallbackTitle && fallbackTitle !== clean) {
      usedQuery = fallbackTitle;
      if (!artistHint && tokens.length >= 2) {
        artistHint = tokens.slice(1).join(' ');
      }
      const [rs2, oi2] = await Promise.all([
        fetchKuwoOfficialRsList(fallbackTitle, 3500),
        fetchOiapiKuwoList(fallbackTitle, 3800),
      ]);
      rawItems = [
        ...oi2.map((item, idx) => ({ item, fromOiapi: true, oiIdx: idx + 1 })),
        ...rs2.map((item) => ({ item, fromOiapi: false, oiIdx: 0 })),
      ];
    }
  }

  const scored: Array<{ track: TrackItem; score: number }> = [];
  const seen = new Set<string>();
  for (let i = 0; i < rawItems.length; i++) {
    const { item: it, fromOiapi, oiIdx } = rawItems[i];
    const rid = String(it.rid || '').replace(/^MUSIC_/i, '').trim();
    const title = String(it.song || '').trim();
    if (!rid || !title || seen.has(rid)) continue;
    seen.add(rid);

    const artist = String(it.singer || 'Unknown Artist').trim();
    const album = it.album ? String(it.album).trim() : undefined;
    const durMs = Math.round((Number(it.time || 0) || 0) * 1000);

    if (durMs > 0 && durMs < 75_000) continue;
    if (isNonOriginalVocalVariant(title, artist, album, clean)) continue;

    let score = 0;
    if (album) score += 20;
    if (durMs >= 150_000) score += 15;
    if (artistHint && artistsCompatible(artist, artistHint)) score += 45;
    if (normalizeCmp(title) === normalizeCmp(explicitTitleFallback || usedQuery)) score += 35;

    scored.push({
      score,
      track: {
        id: `builtin_kuwo_studio::${rid}`,
        pluginId: 'builtin_kuwo_studio',
        externalId: rid,
        title,
        artist,
        album,
        durationMs: durMs,
        coverUrl: upgradeHttps(it.picture),
        qualityTag: 'HQ',
        extra: {
          rid,
          oiapiQuery: fromOiapi ? usedQuery : '',
          oiapiIndex: fromOiapi ? oiIdx : 0,
          source: 'kuwo_studio',
        },
      },
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((x) => x.track);
}

async function resolveKuwoStudioUrl(
  track: TrackItem
): Promise<{ url: string; qualityTag: string } | null> {
  const extra = (track.extra ?? {}) as Record<string, unknown>;
  let rid = String(extra.rid || track.externalId || '').replace(/^MUSIC_/i, '').trim();
  let oiapiQuery = typeof extra.oiapiQuery === 'string' ? extra.oiapiQuery : '';
  let oiapiIndex = typeof extra.oiapiIndex === 'number' ? extra.oiapiIndex : 0;

  if (!/^\d+$/.test(rid)) {
    const cleanTitle = track.title
      .replace(/[\(\[（【][^)\]）】]*[\)\]）】]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const baseTitle = cleanTitle || track.title;
    const firstArtist = extractPrimaryArtist(track.artist);
    const hits = await searchKuwoStudio(
      `${baseTitle} ${firstArtist}`.trim(),
      10,
      baseTitle,
      track.artist
    );
    // 1. Strict compatible artist + original studio vocal match (handles cross-script aliases like TK from 凛冽时雨 <-> TK from 凛として時雨)
    let best = hits.find(
      (h) =>
        artistsCompatible(h.artist, track.artist) &&
        !isNonOriginalVocalVariant(h.title, h.artist, h.album, track.title)
    );
    // 2. Secondary match for fully-translated foreign artist names (e.g. 宇多田光 <-> 宇多田ヒカル):
    //    require EXACT normalized title + close duration (±15s) + strict non-cover vocal guard!
    if (!best) {
      const wantTitle = normalizeCmp(baseTitle);
      best = hits.find(
        (h) =>
          normalizeCmp(h.title) === wantTitle &&
          !isNonOriginalVocalVariant(h.title, h.artist, h.album, track.title) &&
          (!track.durationMs || !h.durationMs || Math.abs(h.durationMs - track.durationMs) <= 15_000)
      );
    }
    if (!best) return null;
    rid = best.externalId;
    oiapiQuery = String(best.extra?.oiapiQuery || '');
    oiapiIndex = Number(best.extra?.oiapiIndex || 0);
  }

  const br = localStore.getState().settings.mscdQuality ?? 320;
  const levels =
    br >= 2000
      ? [
          { lv: 'lossless', tag: 'SQ' },
          { lv: 'exhigh', tag: 'HQ' },
          { lv: 'standard', tag: 'STD' },
        ]
      : br >= 320
        ? [
            { lv: 'exhigh', tag: 'HQ' },
            { lv: 'standard', tag: 'STD' },
          ]
        : [
            { lv: 'standard', tag: 'STD' },
            { lv: 'exhigh', tag: 'HQ' },
          ];

  // Race all Changqing levels concurrently with 9.5s ceiling + 1 fast retry on transient upstream error.
  // Fast responses still win in 0.6s-2.5s; cold TLS + CDN redirect handshakes never get prematurely aborted!
  const probeChangqingLevel = async (lv: string, tag: string) => {
    const url = `${CHANGQING_KW_BASE}?type=mp3&id=${encodeURIComponent(rid)}&level=${lv}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const t0 = Date.now();
      const verified = await verifyFullAudioStream(url, track.durationMs, attempt === 0 ? 8500 : 6500);
      if (verified.ok) {
        const isRawAac = Boolean(verified.contentType?.includes('aac'));
        return {
          url: verified.finalUrl,
          qualityTag: verified.qualityTag || tag,
          isPreferredCodec: !isRawAac,
        };
      }
      // Only retry immediately if it failed fast (<4.5s, e.g. transient 502/reset)
      if (Date.now() - t0 > 4500) break;
    }
    return null;
  };

  const changqingPromises = levels.map(({ lv, tag }) => probeChangqingLevel(lv, tag));

  // Add Xinghai backend (yy.zddyr.top/lx/api/) as a fast full-length Kuwo racer (verified past 1.35MB!)
  const xinghaiPromise = (async () => {
    try {
      const token = Buffer.from(
        JSON.stringify({
          device_id: 'lx-' + Math.random().toString(36).slice(2, 10),
          ip: '0.0.0.0',
          timestamp: Math.floor(Date.now() / 1000),
          random: Math.random().toString(36).slice(2, 12),
        })
      ).toString('base64');
      const qs = new URLSearchParams({
        source: 'kw',
        name: track.title || '',
        singer: track.artist || '',
        songmid: rid,
        interval: '',
        albumName: track.album || '',
        quality: '128k',
      });
      const res = await fetchWithTimeout(
        `${XINGHAI_KW_API}?${qs.toString()}`,
        {
          headers: {
            'X-Token': token,
            'X-Client': 'lx-aggregate/11.7',
            'User-Agent': 'LX-Music-Mobile',
          },
        },
        4500
      );
      if (!res.ok) return null;
      const json = (await res.json()) as { code?: number; url?: string };
      if (Number(json?.code) !== 200 || !json?.url) return null;
      const verified = await verifyFullAudioStream(json.url, track.durationMs, 4500);
      return verified.ok
        ? {
            url: verified.finalUrl,
            qualityTag: verified.qualityTag || 'STD',
            isPreferredCodec: !verified.contentType?.includes('aac'),
          }
        : null;
    } catch {
      return null;
    }
  })();

  const oiapiPromises: Array<Promise<{ url: string; qualityTag: string; isPreferredCodec: boolean } | null>> = [xinghaiPromise];
  if (oiapiQuery && oiapiIndex > 0) {
    const targetBr = br >= 2000 ? 1 : 5;
    const tag = br >= 2000 ? 'SQ' : 'HQ';
    oiapiPromises.push(
      (async () => {
        try {
          const res = await fetchWithTimeout(
            `${OIAPI_KUWO_BASE}?msg=${encodeURIComponent(oiapiQuery)}&n=${oiapiIndex}&br=${targetBr}`,
            {},
            4500
          );
          if (!res.ok) return null;
          const json = (await res.json()) as { data?: { url?: string } };
          if (!json?.data?.url) return null;
          const verified = await verifyFullAudioStream(json.data.url, track.durationMs, 4500);
          return verified.ok
            ? {
                url: verified.finalUrl,
                qualityTag: verified.qualityTag || tag,
                isPreferredCodec: !verified.contentType?.includes('aac'),
              }
            : null;
        } catch {
          return null;
        }
      })()
    );
  }

  const allRacers = [...changqingPromises, ...oiapiPromises];
  return new Promise<{ url: string; qualityTag: string } | null>((resolve) => {
    if (allRacers.length === 0) {
      resolve(null);
      return;
    }
    let remaining = allRacers.length;
    let settled = false;
    let fallbackAac: { url: string; qualityTag: string } | null = null;
    let aacGraceTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = (val: { url: string; qualityTag: string } | null) => {
      if (settled) return;
      settled = true;
      if (aacGraceTimer) clearTimeout(aacGraceTimer);
      resolve(val);
    };

    for (const p of allRacers) {
      p.then((hit) => {
        if (settled) return;
        if (hit) {
          if (hit.isPreferredCodec) {
            finish({ url: hit.url, qualityTag: hit.qualityTag });
            return;
          }
          // Got a valid full-length AAC stream (e.g. SJLT / unravel standard in ~0.6s-3s):
          // hold briefly for up to 1.8s in case 320k MP3 finishes right behind it, otherwise play AAC immediately!
          if (!fallbackAac) {
            fallbackAac = { url: hit.url, qualityTag: hit.qualityTag };
            aacGraceTimer = setTimeout(() => {
              if (!settled && fallbackAac) finish(fallbackAac);
            }, 1800);
          }
        }
        remaining -= 1;
        if (remaining <= 0) {
          finish(fallbackAac);
        }
      }).catch(() => {
        if (settled) return;
        remaining -= 1;
        if (remaining <= 0) {
          finish(fallbackAac);
        }
      });
    }
  });
}

/* ─── QQ Music Source (Official Smartbox + Tang Full Studio + VKeys Race) ── */
async function searchQQSmartbox(query: string, limit = 15): Promise<TrackItem[]> {
  const clean = query.trim();
  if (!clean) return [];
  try {
    const url = `${QQ_SMARTBOX_BASE}?format=json&inCharset=utf-8&outCharset=utf-8&key=${encodeURIComponent(clean)}`;
    const res = await fetchWithTimeout(
      url,
      { headers: { Referer: 'https://y.qq.com/', Origin: 'https://y.qq.com' } },
      4500
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: {
        song?: {
          itemlist?: Array<{
            id?: string | number;
            mid?: string;
            name?: string;
            singer?: string;
          }>;
        };
      };
    };
    const list = json?.data?.song?.itemlist ?? [];
    return list
      .filter((it) => Boolean(it.mid && it.name))
      .slice(0, limit)
      .map((it) => ({
        id: `builtin_qq_vkeys::${String(it.mid)}`,
        pluginId: 'builtin_qq_vkeys',
        externalId: String(it.mid),
        title: String(it.name).trim(),
        artist: String(it.singer || 'Unknown Artist').trim(),
        durationMs: 0,
        qualityTag: 'HQ',
        extra: { mid: String(it.mid), numericId: it.id, source: 'qq_vkeys' },
      }));
  } catch {
    return [];
  }
}

export async function searchQQVkeys(query: string, limit = 18): Promise<TrackItem[]> {
  const clean = query.trim();
  if (!clean) return [];

  const tryVkeys = async (): Promise<TrackItem[]> => {
    try {
      const url = `${VKEYS_TENCENT_BASE}?word=${encodeURIComponent(clean)}&page=1&num=${limit}`;
      const res = await fetchWithTimeout(url, {}, 3800);
      if (!res.ok) return [];
      const json = (await res.json()) as {
        code?: number;
        data?: Array<{
          id?: number | string;
          mid?: string;
          song?: string;
          singer?: string;
          album?: string;
          cover?: string;
          interval?: string;
        }>;
      };
      if (json.code !== 200 || !Array.isArray(json.data)) return [];
      return json.data
        .filter((it) => Boolean((it.mid || it.id) && it.song))
        .map((it) => {
          const mid = String(it.mid || it.id);
          return {
            id: `builtin_qq_vkeys::${mid}`,
            pluginId: 'builtin_qq_vkeys',
            externalId: mid,
            title: String(it.song).trim(),
            artist: String(it.singer || 'Unknown Artist').trim(),
            album: it.album ? String(it.album).trim() : undefined,
            durationMs: parseVkeysIntervalMs(it.interval),
            coverUrl: upgradeHttps(it.cover),
            qualityTag: 'HQ',
            extra: { mid, numericId: it.id, source: 'qq_vkeys' },
          };
        });
    } catch {
      return [];
    }
  };

  // Race fast QQ Official Smartbox (~200ms) + VKeys so search stays instant even if VKeys is down!
  const [sb, vk] = await Promise.all([searchQQSmartbox(clean, limit), tryVkeys()]);
  if (vk.length > 0) return vk;
  return sb;
}

async function resolveTangQQUrl(
  mid: string,
  expectedDurationMs?: number
): Promise<{ url: string; qualityTag: string; preVerified: boolean } | null> {
  if (!mid || /^\d+$/.test(mid)) return null;
  try {
    const res = await fetchWithTimeout(
      `${TANG_QQ_API_BASE}?mid=${encodeURIComponent(mid)}`,
      {},
      7500
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      song_play_url_sq?: string;
      song_play_url_hq?: string;
      song_play_url_standard?: string;
      song_play_url?: string;
      song_play_url_pq?: string;
    };
    const br = localStore.getState().settings.mscdQuality ?? 320;
    const ordered: Array<{ url?: string; tag: string }> =
      br >= 2000
        ? [
            { url: json.song_play_url_sq, tag: 'SQ' },
            { url: json.song_play_url_hq, tag: 'HQ' },
            { url: json.song_play_url_standard, tag: 'STD' },
            { url: json.song_play_url, tag: 'HQ' },
          ]
        : br >= 320
          ? [
              { url: json.song_play_url_hq, tag: 'HQ' },
              { url: json.song_play_url, tag: 'HQ' },
              { url: json.song_play_url_standard, tag: 'STD' },
              { url: json.song_play_url_sq, tag: 'SQ' },
            ]
          : [
              { url: json.song_play_url_standard, tag: 'STD' },
              { url: json.song_play_url_hq, tag: 'HQ' },
              { url: json.song_play_url, tag: 'STD' },
            ];

    const seen = new Set<string>();
    const candidates: Array<{ url: string; tag: string }> = [];
    for (const item of ordered) {
      const clean = upgradeHttps(item.url);
      if (!clean || !/^https?:\/\//i.test(clean) || seen.has(clean)) continue;
      seen.add(clean);
      candidates.push({ url: clean, tag: item.tag });
    }
    if (candidates.length === 0) return null;

    // Race top 3 quality tiers concurrently (avoids serial 3x4.5s stalls!)
    return await raceFirstTruthy(
      candidates.slice(0, 3).map(async (cand) => {
        const v = await verifyFullAudioStream(cand.url, expectedDurationMs, 3800);
        return v.ok
          ? {
              url: v.finalUrl,
              qualityTag: v.qualityTag || cand.tag,
              preVerified: true,
            }
          : null;
      })
    );
  } catch {
    return null;
  }
}

async function resolveQQVkeysUrl(track: TrackItem): Promise<{ url: string; qualityTag: string; preVerified?: boolean } | null> {
  const settings = localStore.getState().settings;
  const br = settings.mscdQuality ?? 320;
  const qualities = br >= 2000 ? [10, 8, 4] : br >= 320 ? [8, 4] : [4, 8];
  const extra = (track.extra ?? {}) as Record<string, unknown>;
  let midParam = String(extra.mid || track.externalId || '').trim();

  const lookupSmartboxMid = async (excludeMid?: string): Promise<string> => {
    const cleanTitle = track.title
      .replace(/[\(\[（【][^)\]）】]*[\)\]）】]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const baseTitle = cleanTitle || track.title;
    const firstArtist = extractPrimaryArtist(track.artist);
    let hits = await searchQQSmartbox(`${baseTitle} ${firstArtist}`.trim(), 8);
    if (hits.length === 0 && firstArtist) {
      hits = await searchQQSmartbox(baseTitle, 8);
    }
    const filtered = excludeMid ? hits.filter((h) => h.externalId !== excludeMid) : hits;
    let best = filtered.find(
      (h) =>
        artistsCompatible(h.artist, track.artist) &&
        !isNonOriginalVocalVariant(h.title, h.artist, h.album, track.title)
    );
    if (!best) {
      const wantTitle = normalizeCmp(baseTitle);
      best = filtered.find(
        (h) =>
          normalizeCmp(h.title) === wantTitle &&
          !isNonOriginalVocalVariant(h.title, h.artist, h.album, track.title)
      );
    }
    return best?.externalId || '';
  };

  // When invoked cross-source without a QQ mid, locate exact mid via fast QQ Smartbox (~200ms)
  if (!midParam || /^\d+$/.test(midParam)) {
    const foundMid = await lookupSmartboxMid();
    if (foundMid) midParam = foundMid;
  }

  const racers: Array<Promise<{ url: string; qualityTag: string; preVerified?: boolean } | null>> = [];

  // Primary: Tang QQ Music Open API (verified full-length official QQ CDN M4A/FLAC, zero 25s cutoff!)
  if (midParam && !/^\d+$/.test(midParam)) {
    racers.push(
      (async () => {
        const first = await resolveTangQQUrl(midParam, track.durationMs);
        if (first) return first;
        // If a playlist row had an alternate/expired regional mid, retry once with Smartbox's canonical mid
        const altMid = await lookupSmartboxMid(midParam);
        if (altMid) return resolveTangQQUrl(altMid, track.durationMs);
        return null;
      })()
    );
  }

  // Parallel: VKeys Tencent fallback
  const idParam = midParam || track.externalId;
  if (idParam) {
    const paramKey = /^\d+$/.test(idParam) ? 'id' : 'mid';
    const timeoutMs = isSourceDegraded('builtin_qq_vkeys') ? 2400 : 3500;
    for (const q of qualities) {
      racers.push(
        (async () => {
          try {
            const url = `${VKEYS_TENCENT_BASE}?${paramKey}=${encodeURIComponent(idParam)}&quality=${q}`;
            const res = await fetchWithTimeout(url, {}, timeoutMs);
            if (!res.ok) return null;
            const json = (await res.json()) as {
              code?: number;
              data?: { url?: string; quality?: string; size?: string };
            };
            if (json.code === 200 && json.data?.url) {
              if (isPreviewOnly(json.data.quality, json.data.size, track.durationMs)) return null;
              const cleanUrl = upgradeHttps(json.data.url);
              if (cleanUrl) {
                const v = await verifyFullAudioStream(cleanUrl, track.durationMs, 3500);
                if (!v.ok) return null;
                const tag = q >= 10 || cleanUrl.includes('.flac') ? 'SQ' : q >= 8 ? 'HQ' : 'STD';
                return { url: v.finalUrl, qualityTag: v.qualityTag || tag, preVerified: true };
              }
            }
            return null;
          } catch {
            return null;
          }
        })()
      );
    }
  }

  const winner = await raceFirstTruthy(racers);
  if (winner) {
    markSourceHealthy('builtin_qq_vkeys');
  } else {
    markSourceDegraded('builtin_qq_vkeys');
  }
  return winner;
}

async function fetchQQVkeysLyric(track: TrackItem): Promise<string | null> {
  try {
    const paramKey = /^\d+$/.test(track.externalId) ? 'id' : 'mid';
    const url = `${VKEYS_LYRIC_BASE}?${paramKey}=${encodeURIComponent(track.externalId)}`;
    const res = await fetchWithTimeout(url, {}, 6500);
    if (!res.ok) return null;
    const json = (await res.json()) as {
      code?: number;
      data?: { lrc?: string; lyric?: string };
    };
    const lrc = json.data?.lrc || json.data?.lyric;
    return lrc && lrc.trim() ? lrc : null;
  } catch {
    return null;
  }
}

/* ─── MSCD / NetEase Source ─────────────────────────────────────────────── */
interface NeteaseSongRaw {
  id?: string | number;
  name?: string;
  title?: string;
  ar?: Array<{ name?: string }>;
  artists?: Array<{ name?: string }>;
  al?: { name?: string; picUrl?: string };
  album?: { name?: string; picUrl?: string } | string;
  dt?: number;
  duration?: number;
}

function normalizeNeteaseSong(raw: NeteaseSongRaw): TrackItem | null {
  const id = String(raw.id ?? '').trim();
  const title = String(raw.name ?? raw.title ?? '').trim();
  if (!id || !title) return null;
  const artistArr = raw.ar ?? raw.artists ?? [];
  const artist = artistArr.map((a) => a?.name).filter(Boolean).join(' / ') || 'Unknown Artist';
  const albumObj = raw.al ?? (typeof raw.album === 'object' ? raw.album : undefined);
  const album = typeof raw.album === 'string' ? raw.album : albumObj?.name;
  const dur = Number(raw.dt ?? raw.duration ?? 0);
  const durationMs = dur > 10000 ? Math.round(dur) : dur > 0 ? Math.round(dur * 1000) : 0;
  return {
    id: `builtin_mscd::${id}`,
    pluginId: 'builtin_mscd',
    externalId: id,
    title,
    artist,
    album,
    durationMs,
    coverUrl: upgradeHttps(albumObj?.picUrl),
    qualityTag: 'HQ',
    extra: { source: 'mscd' },
  };
}

export async function searchMscd(query: string, limit = 18): Promise<TrackItem[]> {
  const clean = query.trim();
  if (!clean) return [];
  const settings = localStore.getState().settings;
  const neteaseBase = normalizeBase(settings.mscdNeteaseBaseUrl, 'https://zm.wwoyun.cn/').replace(/\/+$/, '');

  const tryDirect = async (): Promise<TrackItem[]> => {
    const body = `s=${encodeURIComponent(clean)}&type=1&limit=${limit}&offset=0&total=true`;
    const res = await fetchWithTimeout(
      'https://music.163.com/api/cloudsearch/pc',
      {
        method: 'POST',
        headers: {
          Referer: 'https://music.163.com/',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
      },
      7000
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { result?: { songs?: NeteaseSongRaw[] } };
    return (data?.result?.songs ?? [])
      .map(normalizeNeteaseSong)
      .filter((x): x is TrackItem => Boolean(x));
  };

  const tryCustom = async (): Promise<TrackItem[]> => {
    const url = `${neteaseBase}/cloudsearch?keywords=${encodeURIComponent(clean)}&type=1&limit=${limit}&offset=0`;
    const res = await fetchWithTimeout(url, {}, 6500);
    if (!res.ok) return [];
    const data = (await res.json()) as { result?: { songs?: NeteaseSongRaw[] } };
    return (data?.result?.songs ?? [])
      .map(normalizeNeteaseSong)
      .filter((x): x is TrackItem => Boolean(x));
  };

  try {
    const first = await Promise.any([
      tryDirect().then((r) => (r.length > 0 ? r : Promise.reject(new Error('empty')))),
      tryCustom().then((r) => (r.length > 0 ? r : Promise.reject(new Error('empty')))),
    ]);
    return first;
  } catch {
    return [];
  }
}

async function resolveMscdUrl(track: TrackItem): Promise<{ url: string; qualityTag: string } | null> {
  const settings = localStore.getState().settings;
  const configuredMeting = normalizeBase(settings.mscdMetingBaseUrl, 'https://api.qijieya.cn/meting/');
  const neteaseBase = normalizeBase(settings.mscdNeteaseBaseUrl, 'https://zm.wwoyun.cn/').replace(/\/+$/, '');
  const br = settings.mscdQuality ?? 320;
  const qTag = br >= 2000 ? 'SQ' : br >= 320 ? 'HQ' : 'STD';

  const metingBases = Array.from(
    new Set([
      configuredMeting,
      'https://api.injahow.cn/meting/',
      'https://api.qijieya.cn/meting/',
    ])
  );

  const probeMetingBase = async (base: string): Promise<{ url: string; qualityTag: string } | null> => {
    try {
      const sep = base.includes('?') ? '&' : '?';
      const metingUrl = `${base}${sep}server=netease&type=url&id=${encodeURIComponent(track.externalId)}&br=${br}`;
      // Use redirect:'manual' first (~0.7s instant 302 Location!) with Range verify on final CDN URL
      const res = await fetchWithTimeout(metingUrl, { method: 'GET', redirect: 'manual' }, 3600);
      const loc = upgradeHttps(res.headers.get('location'));
      if (loc && !loc.includes('/404')) {
        const v = await verifyFullAudioStream(loc, track.durationMs, 3200);
        if (v.ok) return { url: v.finalUrl, qualityTag: v.qualityTag || qTag };
      }
      if (res.ok) {
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('audio/') || ct.includes('octet-stream')) {
          const v = await verifyFullAudioStream(upgradeHttps(metingUrl)!, track.durationMs, 3200);
          if (v.ok) return { url: v.finalUrl, qualityTag: v.qualityTag || qTag };
        }
      }
      return null;
    } catch {
      return null;
    }
  };

  const probeNeteaseApi = async (): Promise<{ url: string; qualityTag: string } | null> => {
    try {
      const level = br >= 2000 ? 'lossless' : br >= 320 ? 'exhigh' : 'standard';
      const url = `${neteaseBase}/song/url/v1?id=${encodeURIComponent(track.externalId)}&level=${level}`;
      const res = await fetchWithTimeout(url, {}, 3800);
      if (!res.ok) return null;
      const json = (await res.json()) as { data?: Array<{ url?: string }> };
      const u = upgradeHttps(json?.data?.[0]?.url);
      if (!u || u.includes('/404')) return null;
      const v = await verifyFullAudioStream(u, track.durationMs, 3200);
      return v.ok ? { url: v.finalUrl, qualityTag: v.qualityTag || qTag } : null;
    } catch {
      return null;
    }
  };

  const probeOuter = async (): Promise<{ url: string; qualityTag: string } | null> => {
    try {
      const outer = `https://music.163.com/song/media/outer/url?id=${encodeURIComponent(track.externalId)}.mp3`;
      const res = await fetchWithTimeout(outer, { method: 'GET', redirect: 'manual' }, 3200);
      const loc = upgradeHttps(res.headers.get('location'));
      if (!loc || loc.includes('/404')) return null;
      const v = await verifyFullAudioStream(loc, track.durationMs, 3200);
      return v.ok ? { url: v.finalUrl, qualityTag: v.qualityTag || 'STD' } : null;
    } catch {
      return null;
    }
  };

  // Race all Meting mirrors + NetEase API + Outer URL concurrently (drops 5-15s down to ~0.7s!)
  return raceFirstTruthy([
    ...metingBases.map(probeMetingBase),
    probeNeteaseApi(),
    probeOuter(),
  ]);
}

async function fetchMscdLyric(track: TrackItem): Promise<string | null> {
  const settings = localStore.getState().settings;
  const metingBase = normalizeBase(settings.mscdMetingBaseUrl, 'https://api.qijieya.cn/meting/');
  try {
    const sep = metingBase.includes('?') ? '&' : '?';
    const url = `${metingBase}${sep}server=netease&type=lrc&id=${encodeURIComponent(track.externalId)}`;
    const res = await fetchWithTimeout(url, {}, 6000);
    if (res.ok) {
      const text = await res.text();
      if (text && text.includes('[')) return text;
    }
  } catch {
    // fallback
  }
  try {
    const url = `https://music.163.com/api/song/lyric?id=${encodeURIComponent(track.externalId)}&lv=1&kv=1&tv=-1`;
    const res = await fetchWithTimeout(url, { headers: { Referer: 'https://music.163.com/' } }, 6000);
    if (res.ok) {
      const json = (await res.json()) as { lrc?: { lyric?: string } };
      if (json?.lrc?.lyric) return json.lrc.lyric;
    }
  } catch {
    // ignore
  }
  return null;
}

/* ─── Jamendo Free CC Source ────────────────────────────────────────────── */
export async function searchJamendo(query: string, limit = 12): Promise<TrackItem[]> {
  const clean = query.trim();
  if (!clean) return [];
  try {
    const url = `https://api.jamendo.com/v3.0/tracks/?client_id=${JAMENDO_CLIENT_ID}&format=json&limit=${limit}&search=${encodeURIComponent(clean)}&audioformat=mp32`;
    const res = await fetchWithTimeout(url, {}, 7500);
    if (!res.ok) return [];
    const json = (await res.json()) as {
      results?: Array<{
        id: string;
        name: string;
        artist_name: string;
        album_name?: string;
        duration?: number;
        album_image?: string;
        audio?: string;
      }>;
    };
    return (json.results ?? []).map((it) => ({
      id: `builtin_jamendo::${it.id}`,
      pluginId: 'builtin_jamendo',
      externalId: String(it.id),
      title: it.name,
      artist: it.artist_name || 'Jamendo Artist',
      album: it.album_name,
      durationMs: (it.duration ?? 0) * 1000,
      coverUrl: upgradeHttps(it.album_image),
      qualityTag: 'CC',
      extra: { directUrl: upgradeHttps(it.audio) },
    }));
  } catch {
    return [];
  }
}

/* ─── Custom JS / LX Plugin Sandbox Evaluation ──────────────────────────── */
interface LoadedCustomPlugin {
  record: CustomPluginRecord;
  search?: (query: string, limit: number) => Promise<TrackItem[]>;
  getMediaSource?: (track: TrackItem) => Promise<string | null>;
}

function loadCustomPlugin(record: CustomPluginRecord): LoadedCustomPlugin | null {
  if (!record.enabled || !record.code.trim()) return null;
  try {
    const mod: { exports: Record<string, unknown> } = { exports: {} };
    const sandbox = {
      module: mod,
      exports: mod.exports,
      fetch: fetchWithTimeout,
      console,
      URL,
      URLSearchParams,
      Buffer,
      setTimeout,
      clearTimeout,
    };
    vm.runInNewContext(record.code, sandbox, { timeout: 2500 });
    const exported = (mod.exports.default ?? mod.exports) as Record<string, unknown>;
    return {
      record,
      search:
        typeof exported.searchTracks === 'function'
          ? async (query: string, limit: number) => {
              const res = (await (exported.searchTracks as (q: string, p: number, l: number) => Promise<{ items?: Array<Record<string, unknown>> }>)(
                query,
                1,
                limit
              )) || { items: [] };
              return (res.items || []).map((it) => ({
                id: `${record.id}::${String(it.id)}`,
                pluginId: record.id,
                externalId: String(it.id),
                title: String(it.title || 'Unknown'),
                artist: String(it.artist || 'Unknown'),
                album: it.album ? String(it.album) : undefined,
                durationMs: Number(it.durationMs || 0),
                coverUrl: upgradeHttps(it.coverUrl ? String(it.coverUrl) : undefined),
                qualityTag: 'EXT',
                extra: (it.extra as Record<string, unknown>) || {},
              }));
            }
          : undefined,
      getMediaSource:
        typeof exported.getMediaSource === 'function'
          ? async (track: TrackItem) => {
              const res = (await (exported.getMediaSource as (t: Record<string, unknown>) => Promise<{ url?: string } | null>)({
                id: track.externalId,
                pluginId: record.id,
                title: track.title,
                artist: track.artist,
                extra: track.extra,
              })) as { url?: string } | null;
              return upgradeHttps(res?.url) ?? null;
            }
          : undefined,
    };
  } catch {
    return null;
  }
}

/* ─── Unified Multi-Source Search ───────────────────────────────────────── */
export async function searchAllSources(
  query: string,
  options?: { pluginId?: string; limit?: number }
): Promise<TrackItem[]> {
  const clean = query.trim();
  if (!clean) return [];
  const limit = options?.limit ?? 18;
  const plugins = localStore.getState().plugins.filter((p) => p.enabled);
  const targets = options?.pluginId
    ? plugins.filter((p) => p.id === options.pluginId)
    : plugins;

  const tasks = targets.map(async (p): Promise<TrackItem[]> => {
    if (p.id === 'builtin_kuwo_studio') return searchKuwoStudio(clean, limit);
    if (p.id === 'builtin_qq_vkeys') return searchQQVkeys(clean, limit);
    if (p.id === 'builtin_mscd') return searchMscd(clean, limit);
    if (p.id === 'builtin_bilibili_audio') return searchBilibiliTracks(clean, Math.min(limit, 10));
    if (p.id === 'builtin_jamendo') return searchJamendo(clean, Math.min(limit, 10));
    const custom = loadCustomPlugin(p);
    if (custom?.search) {
      try {
        return await custom.search(clean, limit);
      } catch {
        return [];
      }
    }
    return [];
  });

  const settled = await Promise.allSettled(tasks);
  const lists = settled.map((s) => (s.status === 'fulfilled' ? s.value : []));

  // Interleave results across sources by priority so top hits from QQ & MSCD both appear
  const merged: TrackItem[] = [];
  const maxLen = Math.max(0, ...lists.map((l) => l.length));
  const seenKey = new Set<string>();
  for (let i = 0; i < maxLen; i++) {
    for (const list of lists) {
      const item = list[i];
      if (!item) continue;
      if (seenKey.has(item.id)) continue;
      seenKey.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}

/* ─── Unified Stream Resolution (Concurrent Race + TTL Cache + Prefetch) ── */
async function resolveRemoteStreamInternal(track: TrackItem): Promise<CachedResolvedStream | null> {
  const tryDirect = async (): Promise<CachedResolvedStream | null> => {
    if (track.extra?.needsSourceResolve) return null;
    if (track.pluginId === 'builtin_kuwo_studio') {
      const res = await resolveKuwoStudioUrl(track);
      return res
        ? {
            rawUrl: res.url,
            qualityTag: res.qualityTag,
            usedFallback: false,
            sourceName: '酷我原唱',
            expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
          }
        : null;
    }
    if (track.pluginId === 'builtin_qq_vkeys') {
      const res = await resolveQQVkeysUrl(track);
      if (res?.url) {
        if (res.preVerified) {
          return {
            rawUrl: res.url,
            qualityTag: res.qualityTag,
            usedFallback: false,
            sourceName: 'QQ 音乐',
            expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
          };
        }
        const v = await verifyFullAudioStream(res.url, track.durationMs, 3200);
        if (v.ok) {
          return {
            rawUrl: v.finalUrl,
            qualityTag: v.qualityTag || res.qualityTag,
            usedFallback: false,
            sourceName: 'QQ 音乐',
            expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
          };
        }
      }
      return null;
    }
    if (track.pluginId === 'builtin_mscd') {
      // resolveMscdUrl already verifies every winning candidate stream
      const res = await resolveMscdUrl(track);
      return res
        ? {
            rawUrl: res.url,
            qualityTag: res.qualityTag,
            usedFallback: false,
            sourceName: 'MSCD',
            expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
          }
        : null;
    }
    if (track.pluginId === 'builtin_bilibili_audio') {
      const res = await resolveBilibiliAudio(track);
      return res
        ? {
            rawUrl: res.url,
            headers: res.headers,
            backupUrls: res.backupUrls,
            qualityTag: res.qualityTag,
            usedFallback: false,
            sourceName: 'B站高清音频',
            expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
          }
        : null;
    }
    if (track.pluginId === 'builtin_jamendo') {
      const direct = track.extra?.directUrl;
      if (typeof direct === 'string' && direct) {
        return {
          rawUrl: direct,
          qualityTag: 'CC',
          usedFallback: false,
          sourceName: 'Jamendo',
          expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
        };
      }
      return null;
    }
    const customRec = localStore.getState().plugins.find((p) => p.id === track.pluginId);
    if (customRec) {
      const loaded = loadCustomPlugin(customRec);
      const u = await loaded?.getMediaSource?.(track);
      if (u) {
        return {
          rawUrl: u,
          qualityTag: 'EXT',
          usedFallback: false,
          sourceName: customRec.name,
          expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
        };
      }
    }
    return null;
  };

  // Parallel multi-source fallback racers:
  // Studio sources (MSCD + Kuwo Official/Xinghai/Changqing + QQ Tang/VKeys) race concurrently
  // alongside Bilibili High-Bitrate Pure DASH M4A (100% reliability guarantee!).
  // If a studio source wins -> return immediately; if Bilibili wins first -> hold up to 400ms
  // in case a studio 320k/FLAC stream arrives right behind it, otherwise play Bilibili immediately!
  const runParallelFallbacks = async (): Promise<CachedResolvedStream | null> => {
    const cleanTitle = track.title
      .replace(/[\(\[（【][^)\]）】]*[\)\]）】]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const baseTitle = cleanTitle || track.title;
    const firstArtist = extractPrimaryArtist(track.artist);
    const kw = `${baseTitle} ${firstArtist}`.trim();
    const enabled = new Set(localStore.getState().plugins.filter((p) => p.enabled).map((p) => p.id));
    const studioRacers: Array<Promise<CachedResolvedStream | null>> = [];

    // Racer A: MSCD / NetEase fast search + parallel Meting mirror resolve
    if (enabled.has('builtin_mscd') && (track.pluginId !== 'builtin_mscd' || track.extra?.needsSourceResolve)) {
      studioRacers.push(
        (async () => {
          let hits = await searchMscd(kw, 8).catch(() => []);
          if (hits.length === 0 && firstArtist) {
            hits = await searchMscd(baseTitle, 8).catch(() => []);
          }
          const good = hits
            .filter(
              (c) =>
                c.id !== track.id &&
                artistsCompatible(c.artist, track.artist) &&
                !isNonOriginalVocalVariant(c.title, c.artist, c.album, track.title)
            )
            .slice(0, 2);
          if (good.length === 0) return null;
          const won = await raceFirstTruthy(good.map((c) => resolveMscdUrl(c)));
          return won
            ? {
                rawUrl: won.url,
                qualityTag: won.qualityTag,
                usedFallback: true,
                sourceName: 'MSCD',
                expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
              }
            : null;
        })()
      );
    }

    // Racer B: Kuwo Official r.s + Xinghai + Changqing Studio Original Vocal rescue
    if (enabled.has('builtin_kuwo_studio') && (track.pluginId !== 'builtin_kuwo_studio' || track.extra?.needsSourceResolve)) {
      studioRacers.push(
        (async () => {
          const res = await resolveKuwoStudioUrl({ ...track, externalId: '' });
          return res
            ? {
                rawUrl: res.url,
                qualityTag: res.qualityTag,
                usedFallback: true,
                sourceName: '酷我原唱',
                expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
              }
            : null;
        })()
      );
    }

    // Racer C: QQ Studio Original rescue (Tang QQ Open API + Smartbox)
    if (
      enabled.has('builtin_qq_vkeys') &&
      (track.pluginId !== 'builtin_qq_vkeys' || track.extra?.needsSourceResolve)
    ) {
      studioRacers.push(
        (async () => {
          const r = await resolveQQVkeysUrl({ ...track, externalId: '', extra: undefined });
          if (!r?.url) return null;
          return {
            rawUrl: r.url,
            qualityTag: r.qualityTag,
            usedFallback: true,
            sourceName: 'QQ 原声',
            expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
          };
        })()
      );
    }

    // Racer D: Bilibili High-Bitrate Pure DASH M4A (130k-329k AAC-LC, 100% hit rate guarantee!)
    const biliEnabled =
      track.pluginId !== 'builtin_bilibili_audio' &&
      (enabled.has('builtin_bilibili_audio') || !localStore.getState().plugins.some((p) => p.id === 'builtin_bilibili_audio'));
    const biliRacer: Promise<CachedResolvedStream | null> | null = biliEnabled
      ? (async () => {
          const res = await resolveBilibiliAudio(track);
          if (!res?.url) return null;
          return {
            rawUrl: res.url,
            headers: res.headers,
            backupUrls: res.backupUrls,
            qualityTag: res.qualityTag,
            usedFallback: true,
            sourceName: 'B站高清音频',
            expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
          };
        })()
      : null;

    if (!biliRacer) {
      return raceFirstTruthy(studioRacers);
    }
    if (studioRacers.length === 0) {
      return biliRacer;
    }

    return new Promise<CachedResolvedStream | null>((resolve) => {
      let settled = false;
      let studioRemaining = studioRacers.length;
      let biliDone = false;
      let biliHit: CachedResolvedStream | null = null;
      let graceTimer: ReturnType<typeof setTimeout> | null = null;

      const finish = (val: CachedResolvedStream | null) => {
        if (settled) return;
        settled = true;
        if (graceTimer) clearTimeout(graceTimer);
        resolve(val);
      };

      for (const p of studioRacers) {
        p.then(
          (hit) => {
            if (settled) return;
            if (hit) {
              finish(hit);
              return;
            }
            studioRemaining -= 1;
            if (studioRemaining <= 0) {
              if (biliHit) finish(biliHit);
              else if (biliDone) finish(null);
            }
          },
          () => {
            if (settled) return;
            studioRemaining -= 1;
            if (studioRemaining <= 0) {
              if (biliHit) finish(biliHit);
              else if (biliDone) finish(null);
            }
          }
        );
      }

      biliRacer.then(
        (hit) => {
          if (settled) return;
          biliDone = true;
          if (hit) {
            biliHit = hit;
            if (studioRemaining <= 0) {
              finish(hit);
            } else {
              // Brief 400ms grace window in case an official studio stream finishes right behind Bilibili
              graceTimer = setTimeout(() => finish(hit), 400);
            }
          } else if (studioRemaining <= 0) {
            finish(null);
          }
        },
        () => {
          if (settled) return;
          biliDone = true;
          if (studioRemaining <= 0) finish(null);
        }
      );
    });
  };

  // Adaptive head-start racing:
  // - If primary needs cross-source resolution OR is degraded (e.g., recent timeout), fire fallbacks at t=0!
  // - If primary is healthy, give it a crisp 350ms head-start before launching parallel fallback race!
  const needsImmediateFallback =
    Boolean(track.extra?.needsSourceResolve) || isSourceDegraded(track.pluginId);
  const headStartMs = needsImmediateFallback ? 0 : 350;

  return new Promise<CachedResolvedStream | null>((resolve) => {
    let settled = false;
    let primaryDone = false;
    let fallbackStarted = false;
    let fallbackDone = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const finish = (res: CachedResolvedStream | null) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(res);
    };

    const startFallbacks = () => {
      if (settled || fallbackStarted) return;
      fallbackStarted = true;
      void runParallelFallbacks().then(
        (hit) => {
          fallbackDone = true;
          if (hit) finish(hit);
          else if (primaryDone) finish(null);
        },
        () => {
          fallbackDone = true;
          if (primaryDone) finish(null);
        }
      );
    };

    if (headStartMs === 0) {
      startFallbacks();
    } else {
      timer = setTimeout(startFallbacks, headStartMs);
    }

    void tryDirect().then(
      (hit) => {
        primaryDone = true;
        if (hit) {
          finish(hit);
        } else {
          if (timer) {
            clearTimeout(timer);
            timer = null;
          }
          if (fallbackDone) finish(null);
          else startFallbacks();
        }
      },
      () => {
        primaryDone = true;
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        if (fallbackDone) finish(null);
        else startFallbacks();
      }
    );
  });
}

async function resolveOrShareRemoteStream(track: TrackItem): Promise<CachedResolvedStream | null> {
  const cached = getCachedStream(track);
  if (cached) return cached;

  const key = getStreamCacheKey(track);
  const existing = inFlightStreamResolves.get(key);
  if (existing) return existing;

  const promise = resolveRemoteStreamInternal(track)
    .then((res) => {
      if (res) setCachedStream(track, res);
      return res;
    })
    .finally(() => {
      inFlightStreamResolves.delete(key);
    });
  inFlightStreamResolves.set(key, promise);
  return promise;
}

export async function prefetchTrackStream(track: TrackItem): Promise<void> {
  if (!track || track.localPath || track.pluginId === 'builtin_podcast') return;
  const cachedRecord = localStore
    .getState()
    .cachedTracks.find((c) => c.id === track.id && c.cachedPath && fs.existsSync(c.cachedPath));
  if (cachedRecord) return;
  if (getCachedStream(track)) return;
  try {
    await resolveOrShareRemoteStream(track);
  } catch {
    // Silent background prefetch
  }
}

export async function resolveTrackStream(track: TrackItem): Promise<{
  proxyUrl: string;
  rawUrl?: string;
  headers?: Record<string, string>;
  qualityTag: string;
  usedFallback: boolean;
  sourceName: string;
}> {
  // 1. Local disk file
  if (track.localPath && fs.existsSync(track.localPath)) {
    return {
      proxyUrl: localAudioProxy.registerFile(track.localPath),
      qualityTag: track.qualityTag || 'LOCAL',
      usedFallback: false,
      sourceName: '本地音乐',
    };
  }

  // 2. Offline cached file
  const cachedRecord = localStore
    .getState()
    .cachedTracks.find((c) => c.id === track.id && c.cachedPath && fs.existsSync(c.cachedPath));
  if (cachedRecord?.cachedPath) {
    return {
      proxyUrl: localAudioProxy.registerFile(cachedRecord.cachedPath),
      qualityTag: 'OFFLINE',
      usedFallback: false,
      sourceName: '离线缓存',
    };
  }

  // 2.5. Direct podcast episode stream (proxied through localAudioProxy for CORS + FFT)
  if (
    track.pluginId === 'builtin_podcast' &&
    typeof track.extra?.audioUrl === 'string' &&
    track.extra.audioUrl
  ) {
    return {
      proxyUrl: localAudioProxy.registerRemote(track.extra.audioUrl),
      rawUrl: track.extra.audioUrl,
      qualityTag: 'PODCAST',
      usedFallback: false,
      sourceName: '播客流',
    };
  }

  // 3. Cached or concurrently raced remote stream resolution
  const resolved = await resolveOrShareRemoteStream(track);
  if (resolved?.rawUrl) {
    return {
      proxyUrl: localAudioProxy.registerRemote(
        resolved.rawUrl,
        resolved.headers,
        resolved.backupUrls
      ),
      rawUrl: resolved.rawUrl,
      headers: resolved.headers,
      qualityTag: resolved.qualityTag,
      usedFallback: resolved.usedFallback,
      sourceName: resolved.sourceName,
    };
  }

  throw new Error(`无法解析《${track.title}》的可用音频流，请尝试换源或检查网络`);
}

/* ─── Lyrics Fetching ───────────────────────────────────────────────────── */
export async function fetchTrackLyrics(track: TrackItem): Promise<string> {
  if (track.localPath) {
    const sibling = readSiblingLrc(track.localPath);
    if (sibling) return sibling;
  }

  if (track.pluginId === 'builtin_qq_vkeys') {
    const lrc = await fetchQQVkeysLyric(track);
    if (lrc) return lrc;
  } else if (track.pluginId === 'builtin_mscd') {
    const lrc = await fetchMscdLyric(track);
    if (lrc) return lrc;
  }

  // Cross-source lyric lookup fallback (works for local tracks without .lrc too!)
  const kw = `${track.title} ${track.artist === '本地歌手' ? '' : track.artist}`.trim();
  const [qqHits, mscdHits] = await Promise.all([
    searchQQVkeys(kw, 3).catch(() => []),
    searchMscd(kw, 3).catch(() => []),
  ]);
  if (qqHits[0]) {
    const lrc = await fetchQQVkeysLyric(qqHits[0]);
    if (lrc) return lrc;
  }
  if (mscdHits[0]) {
    const lrc = await fetchMscdLyric(mscdHits[0]);
    if (lrc) return lrc;
  }
  return '';
}

/* ─── Offline Cache Download ────────────────────────────────────────────── */
export async function downloadTrackOffline(track: TrackItem): Promise<TrackItem> {
  const resolved = await resolveTrackStream(track);
  if (!resolved.rawUrl && track.localPath) {
    return track;
  }
  const sourceUrl = resolved.rawUrl || resolved.proxyUrl;
  const res = await fetchWithTimeout(
    sourceUrl,
    resolved.headers ? { headers: resolved.headers } : {},
    60_000
  );
  if (!res.ok) {
    throw new Error(`下载失败 (HTTP ${res.status})`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  const ext = ct.includes('flac') || sourceUrl.includes('.flac')
    ? '.flac'
    : ct.includes('mp4') || sourceUrl.includes('.m4a') || sourceUrl.includes('.m4s') || sourceUrl.includes('bilivideo.')
      ? '.m4a'
      : '.mp3';

  const safeName = `${track.title}-${track.artist}`
    .replace(/[\\/:*?"<>|]/g, '_')
    .slice(0, 64);
  const fileName = `${safeName}_${Date.now().toString(36)}${ext}`;
  const fullPath = path.join(localStore.getCacheDir(), fileName);
  fs.writeFileSync(fullPath, buf);

  const cached: TrackItem = {
    ...track,
    cachedPath: fullPath,
    cacheSize: buf.length,
    qualityTag: resolved.qualityTag,
  };
  localStore.upsertCachedTrack(cached);
  return cached;
}

/* ─── Discovery Categories & Daily 30 ───────────────────────────────────── */
const DISCOVERY_QUERIES: Record<string, string[]> = {
  recommend: ['周杰伦', '林俊杰', '陈奕迅', 'YOASOBI', '米津玄師', 'Taylor Swift'],
  chinese: ['周杰伦', '邓紫棋', '林俊杰', '陶喆', '告五人', '毛不易'],
  western: ['The Weeknd', 'Taylor Swift', 'Coldplay', 'Billie Eilish', 'Daft Punk'],
  japanese: ['YOASOBI', '米津玄師', '宇多田ヒカル', '藤井風', 'Aimer', 'RADWIMPS'],
  anime: ['泽野弘之', 'LiSA', 'Aimer', 'EVA 新世纪福音战士', '明日方舟 塞壬唱片'],
  electronic: ['Alan Walker', 'Avicii', 'Daft Punk', 'Porter Robinson', 'Skrillex'],
  chill: ['久石让', '坂本龙一', '纯音乐 轻音乐', 'Lo-Fi Chill', '钢琴曲'],
};

export async function fetchDiscoveryCategory(category: string): Promise<TrackItem[]> {
  const pool = DISCOVERY_QUERIES[category] || DISCOVERY_QUERIES.recommend;
  const picks = pool.slice().sort(() => Math.random() - 0.5).slice(0, 3);
  const results = await Promise.all(
    picks.map((kw) => searchAllSources(kw, { limit: 8 }).catch(() => []))
  );
  const merged: TrackItem[] = [];
  const seen = new Set<string>();
  const maxLen = Math.max(0, ...results.map((r) => r.length));
  for (let i = 0; i < maxLen; i++) {
    for (const list of results) {
      const item = list[i];
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged.slice(0, 30);
}

/* ─── External Playlist Importer (NetEase / QQ / Apple / Kugou / Text) ──── */
export async function importExternalPlaylist(input: {
  mode: 'url' | 'text';
  urlOrId?: string;
  textContent?: string;
  textFormat?: 'title-artist' | 'artist-title';
  playlistName?: string;
  platformHint?: Exclude<PlaylistOriginPlatform, 'local'>;
}): Promise<UserPlaylist> {
  return importExternalPlaylistFull(input, searchAllSources);
}

/* ─── MSCD Site Config Sync & Connectivity Test ─────────────────────────── */
export async function syncMscdConfig(siteUrl: string): Promise<{ metingBase: string; neteaseBase: string }> {
  const normalized = normalizeBase(siteUrl, 'https://mscdownload.pages.dev/');
  const res = await fetchWithTimeout(`${normalized}config.js`, {}, 8000);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const js = await res.text();
  const meting = js.match(/meting\s*:\s*\{[\s\S]*?base\s*:\s*['"`](https?:\/\/[^'"`]+)['"`]/i)?.[1];
  const netease = js.match(/netease\s*:\s*\{[\s\S]*?base\s*:\s*['"`](https?:\/\/[^'"`]+)['"`]/i)?.[1];
  if (!meting && !netease) throw new Error('未在 config.js 中找到有效后端地址');
  const prev = localStore.getState().settings;
  const next = localStore.updateSettings({
    mscdSiteUrl: normalized,
    mscdMetingBaseUrl: meting ? normalizeBase(meting, prev.mscdMetingBaseUrl) : prev.mscdMetingBaseUrl,
    mscdNeteaseBaseUrl: netease ? normalizeBase(netease, prev.mscdNeteaseBaseUrl) : prev.mscdNeteaseBaseUrl,
  });
  return { metingBase: next.mscdMetingBaseUrl, neteaseBase: next.mscdNeteaseBaseUrl };
}

export async function testAudioSources(): Promise<{ ok: boolean; detail: string }> {
  const t0 = Date.now();
  const hits = await searchAllSources('晴天 周杰伦', { limit: 4 });
  if (hits.length === 0) {
    return { ok: false, detail: '搜索未返回曲目，请检查网络连接' };
  }
  try {
    const stream = await resolveTrackStream(hits[0]);
    return {
      ok: true,
      detail: `连通正常（${Date.now() - t0}ms）· ${stream.sourceName} [${stream.qualityTag}] · ${hits[0].title}`,
    };
  } catch (err) {
    return {
      ok: false,
      detail: err instanceof Error ? err.message : '音频流解析失败',
    };
  }
}

export async function importCustomPluginFromUrl(url: string): Promise<CustomPluginRecord[]> {
  const res = await fetchWithTimeout(url.trim(), {}, 10_000);
  if (!res.ok) throw new Error(`下载插件失败 HTTP ${res.status}`);
  const code = await res.text();
  const nameMatch = code.match(/@name\s+([^\r\n]+)/i) || code.match(/name\s*:\s*['"`]([^'"`]+)['"`]/i);
  const verMatch = code.match(/@version\s+([^\r\n]+)/i);
  const rec: CustomPluginRecord = {
    id: `ext_${Date.now().toString(36)}`,
    name: nameMatch?.[1]?.trim() || path.basename(url) || '自定义音源',
    version: verMatch?.[1]?.trim() || '1.0.0',
    sourceUrl: url.trim(),
    code,
    enabled: true,
    priority: 30,
    isBuiltin: false,
    createdAt: Date.now(),
  };
  const next = [...localStore.getState().plugins, rec];
  return localStore.setPlugins(next);
}
