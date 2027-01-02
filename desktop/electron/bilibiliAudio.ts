import crypto from 'crypto';
import { TrackItem } from './types';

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

interface BiliAuthContext {
  cookie: string;
  imgKey: string;
  subKey: string;
  expiresAt: number;
}

interface BiliSearchCandidate {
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

export interface BilibiliResolvedAudio {
  url: string;
  backupUrls: string[];
  headers: Record<string, string>;
  qualityTag: string;
  bandwidth: number;
  matchedTitle: string;
}

let cachedAuth: BiliAuthContext | null = null;
let authInFlight: Promise<BiliAuthContext | null> | null = null;

async function fetchBiliWithTimeout(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 3800
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': UA_DESKTOP,
        ...headers,
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function ensureBiliAuth(): Promise<BiliAuthContext | null> {
  if (cachedAuth && Date.now() < cachedAuth.expiresAt) {
    return cachedAuth;
  }
  if (authInFlight) return authInFlight;

  authInFlight = (async () => {
    try {
      const [spiRes, navRes] = await Promise.all([
        fetchBiliWithTimeout(
          'https://api.bilibili.com/x/frontend/finger/spi',
          { Referer: BILIBILI_REFERER },
          4000
        ),
        fetchBiliWithTimeout(
          'https://api.bilibili.com/x/web-interface/nav',
          { Referer: BILIBILI_REFERER },
          4000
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
  const wRid = crypto.createHash('md5').update(query + mixinKey).digest('hex');
  return `${query}&w_rid=${wRid}`;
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

function foldCjk(s: string): string {
  let out = '';
  for (const ch of s) out += CJK_FOLD[ch] ?? ch;
  return out;
}

function normalizeForScore(s?: string): string {
  return foldCjk(stripHtmlTags(s).toLowerCase())
    .replace(/[\(\[（【][^)\]）】]*[\)\]）】]/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fff\u3040-\u30ff]+/g, '');
}

function parseBiliDurationSec(raw?: string): number {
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

function scoreBilibiliCandidate(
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
  const res = await fetchBiliWithTimeout(
    `https://api.bilibili.com/x/web-interface/wbi/search/type?${qs}`,
    { Referer: BILIBILI_REFERER, Cookie: auth.cookie },
    3800
  );
  if (!res.ok) return [];
  const json = (await res.json()) as {
    code?: number;
    data?: { result?: BiliSearchCandidate[] };
  };
  return Array.isArray(json?.data?.result) ? json.data.result : [];
}

async function resolveDashAudioByBvid(
  bvid: string,
  matchedTitle: string
): Promise<BilibiliResolvedAudio | null> {
  // IMPORTANT: pagelist & playurl MUST NOT carry Cookie to avoid Bilibili HTTP 412 WAF!
  const pRes = await fetchBiliWithTimeout(
    `https://api.bilibili.com/x/player/pagelist?bvid=${encodeURIComponent(bvid)}`,
    { Referer: BILIBILI_REFERER },
    3200
  );
  if (!pRes.ok) return null;
  const pJson = (await pRes.json()) as { data?: Array<{ cid?: number }> };
  const cid = pJson?.data?.[0]?.cid;
  if (!cid) return null;

  const aRes = await fetchBiliWithTimeout(
    `https://api.bilibili.com/x/player/playurl?bvid=${encodeURIComponent(bvid)}&cid=${cid}&qn=64&fnval=16`,
    { Referer: BILIBILI_REFERER },
    3600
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

  const backupUrls = (best?.backupUrl || best?.backup_url || [])
    .filter((u) => /^https?:\/\//i.test(u))
    .map((u) => u.replace(/^http:\/\//i, 'https://'));
  const bw = Number(best?.bandwidth || 0);

  return {
    url: primaryUrl.replace(/^http:\/\//i, 'https://'),
    backupUrls,
    headers: {
      Referer: BILIBILI_REFERER,
      Origin: 'https://www.bilibili.com',
      'User-Agent': UA_DESKTOP,
    },
    qualityTag: bw >= 180_000 ? 'HQ' : 'STD',
    bandwidth: bw,
    matchedTitle,
  };
}

export async function searchBilibiliTracks(
  query: string,
  limit = 10
): Promise<TrackItem[]> {
  const auth = await ensureBiliAuth();
  if (!auth) return [];
  const list = await searchBiliCandidates(query, auth, Math.max(limit, 12)).catch(() => []);
  return list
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
        id: `builtin_bilibili_audio::${String(c.bvid)}`,
        pluginId: 'builtin_bilibili_audio',
        externalId: String(c.bvid),
        title: stripHtmlTags(c.title),
        artist: c.author || 'Bilibili',
        durationMs: durSec > 0 ? durSec * 1000 : 0,
        coverUrl: pic,
        qualityTag: 'HQ',
        extra: { bvid: String(c.bvid), source: 'bilibili_audio' },
      };
    });
}

export async function resolveBilibiliAudio(
  track: Pick<TrackItem, 'title' | 'artist' | 'durationMs' | 'extra'>
): Promise<BilibiliResolvedAudio | null> {
  const extra = (track.extra ?? {}) as Record<string, unknown>;
  const existingBvid =
    typeof extra.bvid === 'string' && /^BV[0-9A-Za-z]+$/i.test(extra.bvid)
      ? extra.bvid
      : '';
  if (existingBvid) {
    const direct = await resolveDashAudioByBvid(existingBvid, track.title).catch(() => null);
    if (direct) return direct;
  }

  const auth = await ensureBiliAuth();
  if (!auth) return null;

  const cleanTitle =
    track.title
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
    const hit = await resolveDashAudioByBvid(
      item.c.bvid,
      stripHtmlTags(item.c.title)
    ).catch(() => null);
    if (hit) return hit;
  }

  return null;
}
