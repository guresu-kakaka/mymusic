import { http } from '@kit.NetworkKit';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { util } from '@kit.ArkTS';
import {
  AppSettings,
  BilingualSubtitleLine,
  PodcastEpisode,
  PodcastFeed,
  PodcastLanguage,
  TrackItem,
} from '../model/Types';
import { httpRequestText, upgradeHttps } from './HttpUtil';

export const DEFAULT_PODCAST_FEEDS: PodcastFeed[] = [
  {
    id: 'bbc_global_news',
    title: 'Global News Podcast',
    author: 'BBC World Service',
    description: 'BBC 全球每日新闻播客，英式标准发音精听首选',
    feedUrl: 'https://podcasts.files.bbci.co.uk/p02nq0gn.rss',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/f1/4f/d1/f14fd1cf-7b5c-0bb7-683d-325c83bb089e/mza_17540730169954302156.jpg/600x600bb.jpg',
    language: 'en',
    category: '新闻资讯',
    sortOrder: 0,
  },
  {
    id: 'npr_life_kit',
    title: 'Life Kit',
    author: 'NPR',
    description: 'NPR 实用生活技巧指南，清晰美式口语与实用表达',
    feedUrl: 'https://feeds.npr.org/510338/podcast.xml',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/ef/be/84/efbe842a-b2b0-53fd-efe7-3b90eaeda8f0/mza_266205389945852937.jpg/600x600bb.jpg',
    language: 'en',
    category: '生活技能',
    sortOrder: 1,
  },
  {
    id: 'bbc_6min_english',
    title: '6 Minute English',
    author: 'BBC Learning English',
    description: '每期 6 分钟地道英式对话，话题轻松易跟读',
    feedUrl: 'https://podcasts.files.bbci.co.uk/p02pc9tn.rss',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/ba/98/35/ba9835eb-1ef3-60e4-bf05-3d141b8d1c7a/mza_3844641997714022659.jpg/600x600bb.jpg',
    language: 'en',
    category: '英语精听',
    sortOrder: 2,
  },
  {
    id: 'ted_talks_daily',
    title: 'TED Talks Daily',
    author: 'TED',
    description: '每日精选 TED 英文演讲，涵盖科技、心理与前沿思想',
    feedUrl: 'https://feeds.acast.com/public/shows/67587e77c705e441797aff96',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts116/v4/2e/cf/99/2ecf996f-71f7-604f-b0a0-43116b9d6619/mza_10257768296573848480.png/600x600bb.jpg',
    language: 'en',
    category: '演讲思想',
    sortOrder: 3,
  },
  {
    id: 'npr_planet_money',
    title: 'Planet Money',
    author: 'NPR',
    description: '用生动故事讲解全球经济与商业现象的王牌美语播客',
    feedUrl: 'https://feeds.npr.org/510289/podcast.xml',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/85/df/53/85df5334-0fae-28a9-2bc4-b97b81061d0e/mza_10839245066228881011.jpg/600x600bb.jpg',
    language: 'en',
    category: '商业经济',
    sortOrder: 4,
  },
  {
    id: 'nhk_radio_news',
    title: 'NHKラジオニュース',
    author: 'NHK',
    description: 'NHK 官方日语新闻广播，最标准播音腔日语精听',
    feedUrl: 'https://www.nhk.or.jp/s-media/news/podcast/list/v1/all.xml',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts116/v4/74/18/13/741813fb-4590-7f98-9723-6129532d5402/mza_12541061958878865421.png/600x600bb.jpg',
    language: 'ja',
    category: '日语新闻',
    sortOrder: 5,
  },
  {
    id: 'yuyu_nihongo',
    title: 'YUYUの日本語Podcast',
    author: 'YUYU',
    description: '自然清晰的慢速/中速日语日常文化聊天，N3-N1 必听',
    feedUrl: 'https://anchor.fm/s/cda85d4/podcast/rss',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts125/v4/d4/3a/fe/d43afe57-d9d9-d4ee-7bf4-58c4e9b765a9/mza_14976061900079999822.jpg/600x600bb.jpg',
    language: 'ja',
    category: '日语学习',
    sortOrder: 6,
  },
  {
    id: 'teppei_beginner',
    title: 'Nihongo con Teppei (初級)',
    author: 'Teppei',
    description: '超人气日语初学者播客，每期 4-5 分钟轻松磨耳朵',
    feedUrl: 'http://nihongoconteppei.com/feed/podcast',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts123/v4/6a/30/4c/6a304ce0-6794-5472-f436-c687bdda2745/mza_7253643594919702969.png/600x600bb.jpg',
    language: 'ja',
    category: '日语入门',
    sortOrder: 7,
  },
  {
    id: 'rebuild_fm',
    title: 'Rebuild',
    author: 'Tatsuhiko Miyagawa',
    description: '日本知名科技、软件开发与互联网文化深度对谈播客',
    feedUrl: 'https://feeds.rebuild.fm/rebuildfm',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts125/v4/d6/20/fe/d620fea4-8f14-8402-1041-0388a31720e6/mza_1949949944137970976.jpg/600x600bb.jpg',
    language: 'ja',
    category: '日语科技',
    sortOrder: 8,
  },
  {
    id: 'coten_radio',
    title: 'コテンラジオ (COTEN RADIO)',
    author: 'COTEN',
    description: '日本 Apple 榜单常驻冠军，轻松有趣的历史文化日语播客',
    feedUrl: 'https://anchor.fm/s/8c2088c/podcast/rss',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts115/v4/e3/bd/be/e3bdbe9a-ebe1-03be-2fd2-658c5e64825a/mza_10324805544078569436.jpg/600x600bb.jpg',
    language: 'ja',
    category: '日本历史',
    sortOrder: 9,
  },
];

export const EXTRA_PODCAST_LIBRARY: PodcastFeed[] = [
  {
    id: 'zh_gushi_fm',
    title: '故事FM',
    author: '故事FM',
    description: '用声音记录普通人的真实人生故事',
    feedUrl: 'https://storyfm.cn/feed/episodes',
    artworkUrl: 'https://storyfm.cn/wp-content/uploads/2021/03/storyfm-logo.png',
    language: 'zh',
    category: '中文故事',
    sortOrder: 10,
  },
  {
    id: 'zh_shengdong_zaokafei',
    title: '声动早咖啡',
    author: '声动活泼',
    description: '工作日清晨 15 分钟全球商业与科技轻解读',
    feedUrl: 'https://feeds.fireside.fm/shengdongzaokafei/rss',
    artworkUrl: 'https://assets.fireside.fm/file/fireside-images/podcasts/images/3/3c2a1b4e-8f2a-4c6e-9e3b-5f7d1c8e2a10/cover.jpg',
    language: 'zh',
    category: '中文商业',
    sortOrder: 11,
  },
  {
    id: 'zh_gcores_gadio',
    title: '机核 GADIO',
    author: '机核网',
    description: '游戏、电影、文化与硬核专题讨论播客',
    feedUrl: 'https://www.gcores.com/rss',
    artworkUrl: 'https://image.gcores.com/gcores-logo.png',
    language: 'zh',
    category: '游戏影视',
    sortOrder: 12,
  },
  {
    id: 'zh_buda_xingqiu',
    title: '忽左忽右',
    author: 'JustPod',
    description: '历史、文化与社会议题深度对谈',
    feedUrl: 'https://justpodmedia.com/rss/left-right.xml',
    artworkUrl: 'https://justpodmedia.com/images/left-right.jpg',
    language: 'zh',
    category: '中文文化',
    sortOrder: 13,
  },
  {
    id: 'en_lex_fridman',
    title: 'Lex Fridman Podcast',
    author: 'Lex Fridman',
    description: 'AI、科学与哲学长篇深度访谈',
    feedUrl: 'https://lexfridman.com/feed/podcast/',
    artworkUrl: 'https://lexfridman.com/wordpress/wp-content/uploads/powerpress/artwork_3000-230.png',
    language: 'en',
    category: '科技访谈',
    sortOrder: 14,
  },
  {
    id: 'ja_coten_radio',
    title: '歴史を面白く学ぶコテンラジオ',
    author: 'COTEN RADIO',
    description: '日本超人气历史人文播客',
    feedUrl: 'https://anchor.fm/s/8c2088c/podcast/rss',
    artworkUrl: 'https://d3t3ozftmdmh3i.cloudfront.net/production/podcast_uploaded_nologo/1406200/1406200-1565850469155-f47439c1ef91e.jpg',
    language: 'ja',
    category: '日语人文',
    sortOrder: 15,
  },
];

export const ALL_CURATED_PODCASTS: PodcastFeed[] = DEFAULT_PODCAST_FEEDS.concat(EXTRA_PODCAST_LIBRARY);

function decodeXml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseDurationTag(raw: string): number {
  const clean = raw.trim();
  if (!clean) {
    return 0;
  }
  if (/^\d+$/.test(clean)) {
    return Number(clean) * 1000;
  }
  const parts = clean.split(':').map((p) => Number(p) || 0);
  if (parts.length === 3) {
    return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
  }
  if (parts.length === 2) {
    return (parts[0] * 60 + parts[1]) * 1000;
  }
  return 0;
}

export async function fetchFeedEpisodes(
  feed: PodcastFeed,
  limit: number = 8
): Promise<PodcastEpisode[]> {
  try {
    const res = await httpRequestText(feed.feedUrl, http.RequestMethod.GET, undefined, undefined, 10000);
    if (res.statusCode < 200 || res.statusCode >= 300 || !res.body) {
      return [];
    }

    const items: PodcastEpisode[] = [];
    const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
    let m = itemRe.exec(res.body);
    let idx = 0;

    while (m !== null && items.length < limit) {
      const block = m[1];
      const titleM = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const encM = block.match(/<enclosure[^>]*url=["']([^"']+)["']/i);
      const descM = block.match(/<description[^>]*>([\s\S]*?)<\/description>/i);
      const pubM = block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i);
      const durM = block.match(/<itunes:duration[^>]*>([\s\S]*?)<\/itunes:duration>/i);
      const imgM = block.match(/<itunes:image[^>]*href=["']([^"']+)["']/i);
      const trM = block.match(/<podcast:transcript[^>]*url=["']([^"']+)["']/i);

      const audioUrl = encM ? upgradeHttps(encM[1]) : '';
      const title = titleM ? decodeXml(titleM[1]) : '';
      if (audioUrl && title) {
        const pubMs = pubM ? Date.parse(pubM[1].trim()) : Date.now() - idx * 3600000;
        items.push({
          id: `${feed.id}_ep_${idx}_${audioUrl.length}`,
          feedId: feed.id,
          feedTitle: feed.title,
          feedAuthor: feed.author,
          language: feed.language,
          title: title,
          description: descM ? decodeXml(descM[1]) : '',
          audioUrl: audioUrl,
          coverUrl: imgM ? upgradeHttps(imgM[1]) : feed.artworkUrl,
          durationMs: durM ? parseDurationTag(durM[1]) : 0,
          pubDateMs: Number.isFinite(pubMs) ? pubMs : Date.now(),
          transcriptUrl: trM ? upgradeHttps(trM[1]) : '',
        });
        idx++;
      }
      m = itemRe.exec(res.body);
    }

    return items;
  } catch {
    return [];
  }
}

export function episodeToTrack(ep: PodcastEpisode): TrackItem {
  return {
    id: ep.id,
    pluginId: 'builtin_podcast',
    title: ep.title,
    artist: ep.feedTitle,
    album: ep.feedAuthor,
    durationMs: ep.durationMs,
    coverUrl: ep.coverUrl,
    audioUrl: ep.audioUrl,
    language: ep.language,
    description: ep.description,
    transcriptUrl: ep.transcriptUrl,
  };
}

interface MyMemoryResponseData {
  translatedText?: string;
}

interface MyMemoryResp {
  responseData?: MyMemoryResponseData;
}

async function translateLineToZh(text: string, lang: PodcastLanguage): Promise<string> {
  if (lang === 'zh' || !text.trim()) {
    return text;
  }
  const src = lang === 'ja' ? 'ja' : 'en';
  try {
    const url =
      `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.slice(0, 450))}&langpair=${src}|zh-CN`;
    const res = await httpRequestText(url, http.RequestMethod.GET, undefined, undefined, 7000);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      const data = JSON.parse(res.body) as MyMemoryResp;
      const out = data.responseData?.translatedText?.trim() ?? '';
      if (out) {
        return out;
      }
    }
  } catch {
    // Fall back to original
  }
  return text;
}

interface SubtitleCue {
  timeMs: number;
  text: string;
}

function parseSrtOrVtt(raw: string): SubtitleCue[] {
  const blocks = raw.replace(/\r/g, '').split(/\n\n+/);
  const out: SubtitleCue[] = [];
  const tsRe = /(\d{1,2}:)?(\d{2}):(\d{2})[.,](\d{3})\s*-->/;

  for (let i = 0; i < blocks.length; i++) {
    const lines = blocks[i].split('\n').map((l) => l.trim()).filter((l) => l.length > 0);
    let tsIdx = -1;
    let timeMs = 0;
    for (let j = 0; j < lines.length; j++) {
      const m = lines[j].match(tsRe);
      if (m) {
        tsIdx = j;
        const hrs = m[1] ? Number(m[1].replace(':', '')) : 0;
        const mins = Number(m[2]);
        const secs = Number(m[3]);
        const ms = Number(m[4]);
        timeMs = (hrs * 3600 + mins * 60 + secs) * 1000 + ms;
        break;
      }
    }
    if (tsIdx >= 0 && tsIdx + 1 < lines.length) {
      const text = lines.slice(tsIdx + 1).join(' ').replace(/<[^>]+>/g, '').trim();
      if (text) {
        out.push({ timeMs: timeMs, text: text });
      }
    }
  }
  return out;
}

/**
 * Generates bilingual subtitles from RSS transcript or episode summary (with zh passthrough).
 */
export async function generatePodcastBilingualSubtitles(
  track: TrackItem,
  _settings: AppSettings,
  onStatus?: (msg: string) => void
): Promise<BilingualSubtitleLine[]> {
  const lang: PodcastLanguage = track.language ?? 'en';

  // 1. Try native RSS SRT/VTT transcript when present
  if (track.transcriptUrl) {
    onStatus?.('正在读取 RSS 原生字幕...');
    try {
      const res = await httpRequestText(track.transcriptUrl, http.RequestMethod.GET, undefined, undefined, 9000);
      if (res.statusCode >= 200 && res.statusCode < 300 && res.body) {
        const cues = parseSrtOrVtt(res.body);
        if (cues.length > 0) {
          const capped = cues.slice(0, 60);
          const result: BilingualSubtitleLine[] = [];
          for (let i = 0; i < capped.length; i++) {
            onStatus?.(`正在翻译双语字幕 (${i + 1}/${capped.length})...`);
            const zh = await translateLineToZh(capped[i].text, lang);
            result.push({
              timeMs: capped[i].timeMs,
              original: capped[i].text,
              translated: zh,
            });
          }
          return result;
        }
      }
    } catch {
      // Fall through to summary split
    }
  }

  // 2. Split episode description / title into timed study sentences
  const sourceText = (track.description || track.title || '').trim();
  const rawSentences = sourceText
    .split(/(?<=[.!?。！？])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 3)
    .slice(0, 20);

  const sentences = rawSentences.length > 0 ? rawSentences : [track.title];
  const stepMs = track.durationMs > 0
    ? Math.floor(track.durationMs / sentences.length)
    : 12000;

  const lines: BilingualSubtitleLine[] = [];
  for (let i = 0; i < sentences.length; i++) {
    onStatus?.(`正在翻译播客内容 (${i + 1}/${sentences.length})...`);
    const zh = await translateLineToZh(sentences[i], lang);
    lines.push({
      timeMs: i * stepMs,
      original: sentences[i],
      translated: zh,
    });
  }
  return lines;
}

// ==================== 播客目录搜索：Apple Podcasts / Podcast Index ====================

export type PodcastDirectorySource = 'apple' | 'podcastindex';

export interface PodcastDirectoryEntry {
  source: PodcastDirectorySource;
  sourceId: string;
  title: string;
  author: string;
  description: string;
  feedUrl: string;
  artworkUrl: string;
  language: PodcastLanguage;
  category: string;
}

export interface PodcastDirectoryResult {
  entries: PodcastDirectoryEntry[];
  appleError: string;
  indexError: string;
  indexConfigured: boolean;
}

function detectPodcastLanguage(text: string): PodcastLanguage {
  if (/[\u3040-\u30ff]/.test(text)) {
    return 'ja';
  }
  if (/[\u4e00-\u9fff]/.test(text)) {
    return 'zh';
  }
  return 'en';
}

function upgradeAppleArtwork(url: string): string {
  if (!url) {
    return '';
  }
  return url.replace(/\/\d+x\d+bb\.(jpg|jpeg|png|webp)/i, '/600x600bb.$1');
}

function normalizeFeedUrl(url: string): string {
  return (url || '').trim().replace(/\/+$/, '').toLowerCase();
}

interface ApplePodcastRaw {
  collectionId?: number;
  collectionName?: string;
  artistName?: string;
  feedUrl?: string;
  artworkUrl100?: string;
  primaryGenreName?: string;
  description?: string;
}

interface AppleSearchResponse {
  resultCount?: number;
  results?: ApplePodcastRaw[];
}

/** Apple iTunes Search：免密钥，返回可直接订阅的 RSS feedUrl。 */
export async function searchApplePodcasts(
  term: string,
  limit: number = 20
): Promise<PodcastDirectoryEntry[]> {
  const q = term.trim();
  if (!q) {
    return [];
  }
  const url =
    `https://itunes.apple.com/search?media=podcast&limit=${limit}` +
    `&term=${encodeURIComponent(q)}`;
  const res = await httpRequestText(url, http.RequestMethod.GET, undefined, undefined, 10000);
  if (res.statusCode < 200 || res.statusCode >= 300 || !res.body) {
    throw new Error(`Apple search HTTP ${res.statusCode}`);
  }
  const data = JSON.parse(res.body) as AppleSearchResponse;
  const out: PodcastDirectoryEntry[] = [];
  const results = data.results ?? [];
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    const feedUrl = upgradeHttps((r.feedUrl ?? '').trim());
    const title = (r.collectionName ?? '').trim();
    if (!feedUrl || !title) {
      continue;
    }
    const author = (r.artistName ?? '').trim();
    const genre = (r.primaryGenreName ?? '').trim();
    const description = (r.description ?? '').trim() || genre;
    out.push({
      source: 'apple',
      sourceId: String(r.collectionId ?? feedUrl),
      title,
      author,
      description,
      feedUrl,
      artworkUrl: upgradeAppleArtwork(r.artworkUrl100 ?? ''),
      language: detectPodcastLanguage(`${title} ${author} ${description}`),
      category: genre,
    });
  }
  return out;
}

async function sha1Hex(text: string): Promise<string> {
  const md = cryptoFramework.createMd('SHA1');
  const encoder = new util.TextEncoder();
  const bytes = encoder.encodeInto(text);
  md.updateSync({ data: bytes });
  const digest = md.digestSync();
  let hex = '';
  for (let i = 0; i < digest.data.length; i++) {
    hex += digest.data[i].toString(16).padStart(2, '0');
  }
  return hex;
}

interface PiFeedRaw {
  id?: number;
  title?: string;
  author?: string;
  url?: string;
  artwork?: string;
  description?: string;
  language?: string;
  categories?: Object;
}

interface PiSearchResponse {
  status?: string;
  feeds?: PiFeedRaw[];
}

function piCategoriesToString(cats: Object | undefined): string {
  if (!cats) {
    return '';
  }
  if (Array.isArray(cats)) {
    const arr = cats as string[];
    const parts: string[] = [];
    for (let i = 0; i < arr.length; i++) {
      parts.push(String(arr[i]));
    }
    return parts.join(' / ');
  }
  const rec = cats as Record<string, Object>;
  const keys = Object.keys(rec);
  const parts: string[] = [];
  for (let i = 0; i < keys.length; i++) {
    parts.push(String(rec[keys[i]]));
  }
  return parts.join(' / ');
}

function mapPiLanguage(raw: string, fallbackText: string): PodcastLanguage {
  const l = (raw || '').toLowerCase();
  if (l.startsWith('zh')) {
    return 'zh';
  }
  if (l.startsWith('ja')) {
    return 'ja';
  }
  if (l.startsWith('en')) {
    return 'en';
  }
  return detectPodcastLanguage(fallbackText);
}

/** Podcast Index：需在 podcastindex.org 申请 API Key/Secret，按官方规则生成 SHA1 鉴权头。 */
export async function searchPodcastIndex(
  term: string,
  apiKey: string,
  apiSecret: string,
  limit: number = 20
): Promise<PodcastDirectoryEntry[]> {
  const q = term.trim();
  if (!q || !apiKey || !apiSecret) {
    return [];
  }
  const date = Math.floor(Date.now() / 1000).toString();
  const auth = await sha1Hex(`${apiKey}${apiSecret}${date}`);
  const url =
    `https://api.podcastindex.org/api/1.0/search/byterm?q=${encodeURIComponent(q)}` +
    `&max=${limit}`;
  const headers: Record<string, string> = {};
  headers['X-Auth-Key'] = apiKey;
  headers['X-Auth-Date'] = date;
  headers['Authorization'] = auth;
  headers['User-Agent'] = 'MymusicHarmony/1.2';
  const res = await httpRequestText(url, http.RequestMethod.GET, headers, undefined, 10000);
  if (res.statusCode < 200 || res.statusCode >= 300 || !res.body) {
    throw new Error(`Podcast Index HTTP ${res.statusCode}`);
  }
  const data = JSON.parse(res.body) as PiSearchResponse;
  const out: PodcastDirectoryEntry[] = [];
  const feeds = data.feeds ?? [];
  for (let i = 0; i < feeds.length; i++) {
    const f = feeds[i];
    const feedUrl = upgradeHttps((f.url ?? '').trim());
    const title = (f.title ?? '').trim();
    if (!feedUrl || !title) {
      continue;
    }
    const author = (f.author ?? '').trim();
    const description = (f.description ?? '').trim();
    out.push({
      source: 'podcastindex',
      sourceId: String(f.id ?? feedUrl),
      title,
      author,
      description,
      feedUrl,
      artworkUrl: upgradeHttps((f.artwork ?? '').trim()),
      language: mapPiLanguage(f.language ?? '', `${title} ${author} ${description}`),
      category: piCategoriesToString(f.categories),
    });
  }
  return out;
}

/** 聚合两个目录源：Apple 优先，按 RSS 地址去重；单源失败不影响另一源。 */
export async function searchPodcastDirectory(
  term: string,
  piApiKey: string,
  piApiSecret: string
): Promise<PodcastDirectoryResult> {
  const result: PodcastDirectoryResult = {
    entries: [],
    appleError: '',
    indexError: '',
    indexConfigured: !!(piApiKey.trim() && piApiSecret.trim()),
  };
  const seen = new Set<string>();
  const pushUnique = (list: PodcastDirectoryEntry[]): void => {
    for (let i = 0; i < list.length; i++) {
      const key = normalizeFeedUrl(list[i].feedUrl);
      if (key && seen.has(key)) {
        continue;
      }
      if (key) {
        seen.add(key);
      }
      result.entries.push(list[i]);
    }
  };

  try {
    pushUnique(await searchApplePodcasts(term));
  } catch {
    result.appleError = 'Apple Podcasts 搜索失败，请检查网络后重试';
  }

  if (result.indexConfigured) {
    try {
      pushUnique(await searchPodcastIndex(term, piApiKey.trim(), piApiSecret.trim()));
    } catch {
      result.indexError = 'Podcast Index 搜索失败，请检查 Key/Secret 或网络';
    }
  }

  return result;
}
