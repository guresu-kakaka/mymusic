import {
  MediaSourceResult,
  MusicPlugin,
  SearchTracksResult,
  TrackMeta,
} from '@/types';
import { withTimeout } from '../runtime';

const UA_DESKTOP =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
export const BILIBILI_REFERER = 'https://www.bilibili.com/';

const MIXIN_KEY_ENC_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49,
  33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40,
  61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11,
  36, 20, 34, 44, 52,
];

const BILI_BAD_RE =
  /(翻唱|cover|钢琴版|吉他版|指弹|古筝|二胡|笛子|伴奏|消音|ktv|教学|教程|扒谱|reaction|反应|乐评|赏析|鬼畜|ai翻唱|ai翻|翻弹|手书|混剪|串烧|合集|盘点|1小时|一小时|循环|0\.8x|0\.85x|加速|降调|dj版|remix|踩点|慢放|剪辑|mad|amv)/i;
const BILI_GOOD_RE =
  /(官方|原版|原唱|hi-?res|无损|纯享|歌词|official|audio|mv|音源|完整版|高清|flac|studio)/i;

const CJK_FOLD: Record<string, string> = {
  師: '师', 澤: '泽', 傑: '杰', 倫: '伦', 陳: '陈', 讓: '让', 譲: '让',
  龍: '龙', 風: '风', 時: '时', 樂: '乐', 華: '华', 東: '东', 國: '国',
  夢: '梦', 愛: '爱', 聲: '声', 電: '电', 聽: '听', 聴: '听', 廣: '广',
  黒: '黑', 櫻: '樱', 桜: '樱', 繪: '绘', 絵: '绘', 凜: '凛', 詩: '诗',
  響: '响', 語: '语', 說: '说', 讀: '读', 寫: '写', 飛: '飞', 機: '机',
  長: '长', 張: '张', 楊: '杨', 劉: '刘', 趙: '赵', 吳: '吴', 許: '许',
  鄧: '邓', 鄭: '郑', 謝: '谢', 韓: '韩', 馮: '冯', 蕭: '萧', 葉: '叶',
};

/**
 * Pure TypeScript UTF-8 MD5 (zero native/Node dependencies, runs identically on Hermes & Node).
 */
export function md5Hex(input: string): string {
  // Encode UTF-8 string into byte array
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    let code = input.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const low = input.charCodeAt(++i);
      code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }

  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 0; i < 4; i++) bytes.push((bitLen >>> (i * 8)) & 0xff);
  for (let i = 0; i < 4; i++) bytes.push((Math.floor(bitLen / 0x100000000) >>> (i * 8)) & 0xff);

  const s = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const M = new Uint32Array(16);
  for (let offset = 0; offset < bytes.length; offset += 64) {
    for (let j = 0; j < 16; j++) {
      const idx = offset + j * 4;
      M[j] =
        (bytes[idx] |
          (bytes[idx + 1] << 8) |
          (bytes[idx + 2] << 16) |
          (bytes[idx + 3] << 24)) >>>
        0;
    }
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i++) {
      let F: number;
      let g: number;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      const tmp = (A + F + K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + ((tmp << s[i]) | (tmp >>> (32 - s[i])))) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const toHex = (n: number): string => {
    let out = '';
    for (let i = 0; i < 4; i++) {
      out += ((n >>> (i * 8)) & 0xff).toString(16).padStart(2, '0');
    }
    return out;
  };
  return toHex(a0) + toHex(b0) + toHex(c0) + toHex(d0);
}

interface BiliAuthContext {
  cookie: string;
  imgKey: string;
  subKey: string;
  expiresAt: number;
}

export interface BiliSearchCandidate {
  bvid?: string;
  title?: string;
  author?: string;
  description?: string;
  tag?: string;
  typename?: string;
  duration?: string;
  play?: number;
  pic?: string;
}

let cachedAuth: BiliAuthContext | null = null;
let authInFlight: Promise<BiliAuthContext | null> | null = null;

async function ensureBiliAuth(): Promise<BiliAuthContext | null> {
  if (cachedAuth && Date.now() < cachedAuth.expiresAt) {
    return cachedAuth;
  }
  if (authInFlight) return authInFlight;

  authInFlight = (async () => {
    try {
      const [spiRes, navRes] = await Promise.all([
        withTimeout(
          fetch('https://api.bilibili.com/x/frontend/finger/spi', {
            credentials: 'omit',
            headers: { 'User-Agent': UA_DESKTOP, Referer: BILIBILI_REFERER },
          }),
          4000,
          'Bili.spi'
        ),
        withTimeout(
          fetch('https://api.bilibili.com/x/web-interface/nav', {
            credentials: 'omit',
            headers: { 'User-Agent': UA_DESKTOP, Referer: BILIBILI_REFERER },
          }),
          4000,
          'Bili.nav'
        ),
      ]);
      const spi = spiRes.ok
        ? ((await spiRes.json()) as { data?: { b_3?: string; b_4?: string } })
        : {};
      const nav = navRes.ok
        ? ((await navRes.json()) as {
            data?: { wbi_img?: { img_url?: string; sub_url?: string } };
          })
        : {};
      const imgUrl = nav?.data?.wbi_img?.img_url || '';
      const subUrl = nav?.data?.wbi_img?.sub_url || '';
      const imgKey = imgUrl.slice(imgUrl.lastIndexOf('/') + 1, imgUrl.lastIndexOf('.'));
      const subKey = subUrl.slice(subUrl.lastIndexOf('/') + 1, subUrl.lastIndexOf('.'));
      if (!imgKey || !subKey) return null;

      cachedAuth = {
        cookie: `buvid3=${spi?.data?.b_3 || 'infoc'}; buvid4=${spi?.data?.b_4 || ''};`,
        imgKey,
        subKey,
        expiresAt: Date.now() + 6 * 60 * 60 * 1000,
      };
      return cachedAuth;
    } catch {
      return null;
    } finally {
      authInFlight = null;
    }
  })();

  return authInFlight;
}

export function prewarmBilibiliAuth(): void {
  void ensureBiliAuth().catch(() => {});
}

function encodeWbiQuery(
  params: Record<string, string | number>,
  imgKey: string,
  subKey: string
): string {
  const rawKey = imgKey + subKey;
  const mixinKey = MIXIN_KEY_ENC_TAB.map((n) => rawKey[n] || '').join('').slice(0, 32);
  const full: Record<string, string | number> = {
    ...params,
    wts: Math.round(Date.now() / 1000),
  };
  const query = Object.keys(full)
    .sort()
    .map((k) => {
      const val = String(full[k]).replace(/[!'()*]/g, '');
      return `${encodeURIComponent(k)}=${encodeURIComponent(val)}`;
    })
    .join('&');
  const wRid = md5Hex(query + mixinKey);
  return `${query}&w_rid=${wRid}`;
}

function foldCjk(s: string): string {
  let out = '';
  for (const ch of s) out += CJK_FOLD[ch] ?? ch;
  return out;
}

function stripHtmlTags(s?: string): string {
  return String(s || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'")
    .trim();
}

function normalizeForScore(s?: string): string {
  return foldCjk(stripHtmlTags(s).toLowerCase())
    .replace(/[\(\[（【][^)\]）】]*[\)\]）】]/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fff\u3040-\u30ff]+/g, '');
}

export function parseBiliDurationSec(raw?: string): number {
  const parts = String(raw || '0:0')
    .split(':')
    .map((p) => Number(p) || 0);
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

export function extractPrimaryArtist(artist?: string): string {
  const raw = String(artist || '').trim();
  if (!raw || raw === 'Unknown Artist' || raw === '未知歌手') return '';
  return raw
    .split(/[\/&,，;；×]/)[0]
    .replace(/[\(\[（【][^)\]）】]*[\)\]）】]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function scoreBilibiliCandidate(
  cand: BiliSearchCandidate,
  title: string,
  artist: string,
  expectedDurationMs?: number
): number {
  if (!cand.bvid) return -9999;
  const cleanTitle = stripHtmlTags(cand.title);
  const tn = String(cand.typename || '');
  const durSec = parseBiliDurationSec(cand.duration);
  const expectedSec = expectedDurationMs && expectedDurationMs > 0 ? expectedDurationMs / 1000 : 0;
  const req = `${title} ${artist}`;
  let score = 0;

  if (durSec < 40) score -= 120;
  else if (durSec > 600) score -= 110;

  if (expectedSec > 0) {
    const diff = Math.abs(durSec - expectedSec);
    if (diff <= 8) score += 70;
    else if (diff <= 20) score += 45;
    else if (diff <= 40) score += 20;
    else if (diff > 90) score -= 75;
  } else if (durSec >= 90 && durSec <= 420) {
    score += 25;
  }

  if (/^(MV|音乐综合|原创音乐)$/.test(tn)) score += 40;
  else if (/^(翻唱|演奏|音乐教学|鬼畜|舞蹈)/.test(tn) && !BILI_BAD_RE.test(req)) score -= 85;
  else if (tn === '音乐现场' && !/(live|现场|演唱会)/i.test(req)) score -= 35;

  if (BILI_GOOD_RE.test(cleanTitle)) score += 28;
  if (BILI_BAD_RE.test(cleanTitle) && !BILI_BAD_RE.test(req)) score -= 95;
  if (/(live|现场|演唱会)/i.test(cleanTitle) && !/(live|现场|演唱会)/i.test(req)) score -= 45;

  const haystack = normalizeForScore(
    `${cleanTitle} ${cand.description || ''} ${cand.tag || ''} ${cand.author || ''}`
  );
  const nTitle = normalizeForScore(title);
  if (nTitle && normalizeForScore(cleanTitle).includes(nTitle)) {
    score += 55;
  } else if (nTitle && haystack.includes(nTitle)) {
    score += 25;
  }

  const firstArtist = extractPrimaryArtist(artist);
  const nArt = normalizeForScore(firstArtist);
  if (nArt && nArt.length >= 2) {
    if (haystack.includes(nArt)) {
      score += 85;
    } else if (nArt.length >= 3) {
      // Penalize unrelated popular songs with the same title (e.g. "Countdown" by another artist)
      score -= 55;
    }
  }

  const play = Number(cand.play || 0);
  if (play > 0) score += Math.min(18, Math.log10(play) * 2.8);
  return score;
}

async function searchBiliCandidates(
  keyword: string,
  auth: BiliAuthContext,
  pageSize = 12
): Promise<BiliSearchCandidate[]> {
  const clean = keyword.trim();
  if (!clean) return [];
  const qs = encodeWbiQuery(
    { search_type: 'video', keyword: clean, page_size: pageSize },
    auth.imgKey,
    auth.subKey
  );
  const res = await withTimeout(
    fetch(`https://api.bilibili.com/x/web-interface/wbi/search/type?${qs}`, {
      credentials: 'omit',
      headers: {
        'User-Agent': UA_DESKTOP,
        Referer: BILIBILI_REFERER,
        Cookie: auth.cookie,
      },
    }),
    3800,
    'Bili.search'
  );
  if (!res.ok) return [];
  const json = (await res.json()) as {
    code?: number;
    data?: { result?: BiliSearchCandidate[] };
  };
  return Array.isArray(json?.data?.result) ? json.data.result : [];
}

export async function resolveBilibiliProgressiveMp4(bvid: string): Promise<{
  url: string;
  headers: Record<string, string>;
} | null> {
  if (!bvid) return null;
  try {
    const pRes = await withTimeout(
      fetch(`https://api.bilibili.com/x/player/pagelist?bvid=${encodeURIComponent(bvid)}`, {
        credentials: 'omit',
        headers: { 'User-Agent': UA_DESKTOP, Referer: BILIBILI_REFERER },
      }),
      3200,
      'Bili.pagelist.mp4'
    );
    if (!pRes.ok) return null;
    const pJson = (await pRes.json()) as { data?: Array<{ cid?: number }> };
    const cid = pJson?.data?.[0]?.cid;
    if (!cid) return null;

    const aRes = await withTimeout(
      fetch(
        `https://api.bilibili.com/x/player/playurl?bvid=${encodeURIComponent(bvid)}&cid=${cid}&qn=64&platform=html5&high_quality=1`,
        {
          credentials: 'omit',
          headers: { 'User-Agent': UA_DESKTOP, Referer: BILIBILI_REFERER },
        }
      ),
      3600,
      'Bili.playurl.mp4'
    );
    if (!aRes.ok) return null;
    const aJson = (await aRes.json()) as {
      data?: { durl?: Array<{ url?: string }> };
    };
    const mp4Url = aJson?.data?.durl?.[0]?.url;
    if (!mp4Url || !/^https?:\/\//i.test(mp4Url)) return null;
    return {
      url: mp4Url.replace(/^http:\/\//i, 'https://'),
      headers: {
        Referer: BILIBILI_REFERER,
        Origin: 'https://www.bilibili.com',
        'User-Agent': UA_DESKTOP,
      },
    };
  } catch {
    return null;
  }
}

async function resolveDashAudioByBvid(bvid: string): Promise<{
  url: string;
  backupUrls: string[];
  bandwidth: number;
  bvid: string;
  cid: number;
} | null> {
  // IMPORTANT: On React Native Android, XMLHttpRequest.withCredentials defaults to TRUE!
  // We MUST pass `credentials: 'omit'` so Android OkHttp uses CookieJar.NO_COOKIES
  // and never attaches stored bilibili cookies (which would trigger HTTP 412 on playurl!).
  const pRes = await withTimeout(
    fetch(`https://api.bilibili.com/x/player/pagelist?bvid=${encodeURIComponent(bvid)}`, {
      credentials: 'omit',
      headers: { 'User-Agent': UA_DESKTOP, Referer: BILIBILI_REFERER },
    }),
    3200,
    'Bili.pagelist'
  );
  if (!pRes.ok) return null;
  const pJson = (await pRes.json()) as { data?: Array<{ cid?: number }> };
  const cid = pJson?.data?.[0]?.cid;
  if (!cid) return null;

  const aRes = await withTimeout(
    fetch(
      `https://api.bilibili.com/x/player/playurl?bvid=${encodeURIComponent(bvid)}&cid=${cid}&qn=64&fnval=16`,
      {
        credentials: 'omit',
        headers: { 'User-Agent': UA_DESKTOP, Referer: BILIBILI_REFERER },
      }
    ),
    3600,
    'Bili.playurl'
  );
  if (!aRes.ok) return null;
  const aJson = (await aRes.json()) as {
    data?: {
      dash?: {
        audio?: Array<{
          baseUrl?: string;
          base_url?: string;
          backupUrl?: string[];
          backup_url?: string[];
          bandwidth?: number;
        }>;
      };
      durl?: Array<{ url?: string }>;
    };
  };
  const audios = (aJson?.data?.dash?.audio ?? [])
    .slice()
    .sort((a, b) => (b.bandwidth || 0) - (a.bandwidth || 0));
  const best = audios[0];
  const primaryUrl = best?.baseUrl || best?.base_url || aJson?.data?.durl?.[0]?.url;
  if (!primaryUrl || !/^https?:\/\//i.test(primaryUrl)) return null;

  // Collect alternate audio streams & backup CDN hosts so ExoPlayer can fail over instantly on 403/502
  const backups = new Set<string>();
  for (const u of best?.backupUrl || best?.backup_url || []) {
    if (/^https?:\/\//i.test(u)) backups.add(u.replace(/^http:\/\//i, 'https://'));
  }
  for (const alt of audios.slice(1, 3)) {
    const au = alt.baseUrl || alt.base_url;
    if (au && /^https?:\/\//i.test(au)) backups.add(au.replace(/^http:\/\//i, 'https://'));
  }
  const cleanPrimary = primaryUrl.replace(/^http:\/\//i, 'https://');
  backups.delete(cleanPrimary);

  return {
    url: cleanPrimary,
    backupUrls: Array.from(backups),
    bandwidth: Number(best?.bandwidth || 0),
    bvid,
    cid,
  };
}

export async function resolveBilibiliMediaSource(
  track: Pick<TrackMeta, 'title' | 'artist' | 'durationMs' | 'extra'>
): Promise<MediaSourceResult | null> {
  const extra = (track.extra ?? {}) as Record<string, unknown>;
  const existingBvid = typeof extra.bvid === 'string' && /^BV[0-9A-Za-z]+$/i.test(extra.bvid)
    ? extra.bvid
    : '';

  if (existingBvid) {
    const dash = await resolveDashAudioByBvid(existingBvid).catch(() => null);
    if (dash) {
      return {
        url: dash.url,
        fallbackUrls: dash.backupUrls,
        biliBvid: dash.bvid,
        quality: dash.bandwidth >= 180_000 ? 'high' : 'standard',
        mimeType: 'audio/mp4',
        headers: {
          Referer: BILIBILI_REFERER,
          Origin: 'https://www.bilibili.com',
          'User-Agent': UA_DESKTOP,
        },
      };
    }
  }

  const auth = await ensureBiliAuth();
  if (!auth) return null;

  const cleanTitle = track.title
    .replace(/[\(\[（【][^)\]）】]*[\)\]）】]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || track.title;
  const firstArtist = extractPrimaryArtist(track.artist);
  const kw = `${cleanTitle} ${firstArtist}`.trim();

  let list = await searchBiliCandidates(kw, auth, 12).catch(() => []);
  if (list.length === 0 && firstArtist) {
    list = await searchBiliCandidates(cleanTitle, auth, 12).catch(() => []);
  }
  if (list.length === 0) return null;

  const ranked = list
    .map((c) => ({
      c,
      score: scoreBilibiliCandidate(c, cleanTitle, track.artist, track.durationMs),
    }))
    .sort((a, b) => b.score - a.score);

  for (const item of ranked.slice(0, 2)) {
    if (!item.c.bvid) continue;
    const dash = await resolveDashAudioByBvid(item.c.bvid).catch(() => null);
    if (dash) {
      return {
        url: dash.url,
        fallbackUrls: dash.backupUrls,
        biliBvid: dash.bvid,
        quality: dash.bandwidth >= 180_000 ? 'high' : 'standard',
        mimeType: 'audio/mp4',
        headers: {
          Referer: BILIBILI_REFERER,
          Origin: 'https://www.bilibili.com',
          'User-Agent': UA_DESKTOP,
        },
      };
    }
  }

  return null;
}

export const bilibiliAudioPlugin: MusicPlugin = {
  id: 'builtin_bilibili_audio',
  name: 'B站高清音频 (全曲库极速保底)',
  version: '1.0.0',
  author: 'Onkyo Built-in',
  description:
    '官方高码率 DASH M4A 音频直连（覆盖华语 VIP / 日语 / 欧美 / 音乐剧 / 冷门独立曲目，零 25 秒试听截断）',
  isBuiltin: true,
  supportedFeatures: ['search', 'getMediaSource'],

  async searchTracks(
    query: string,
    _page = 1,
    limit = 12
  ): Promise<SearchTracksResult> {
    const auth = await ensureBiliAuth();
    if (!auth) return { items: [], hasMore: false };
    const list = await searchBiliCandidates(query, auth, Math.max(limit, 12));
    const items: TrackMeta[] = list
      .filter((c) => Boolean(c.bvid && c.title))
      .slice(0, limit)
      .map((c) => {
        const durSec = parseBiliDurationSec(c.duration);
        const pic = c.pic
          ? c.pic.startsWith('//')
            ? `https:${c.pic}`
            : c.pic.replace(/^http:\/\//i, 'https://')
          : undefined;
        return {
          id: String(c.bvid),
          pluginId: 'builtin_bilibili_audio',
          title: stripHtmlTags(c.title),
          artist: c.author || 'Bilibili',
          durationMs: durSec > 0 ? durSec * 1000 : undefined,
          coverUrl: pic,
          extra: {
            bvid: String(c.bvid),
            typename: c.typename,
            source: 'bilibili_audio',
          },
        };
      });
    return { items, hasMore: false };
  },

  async getMediaSource(track: TrackMeta): Promise<MediaSourceResult | null> {
    return resolveBilibiliMediaSource(track);
  },
};
