import {
  PodcastEpisode,
  PodcastFeed,
  PodcastLanguage,
  TrackMeta,
} from '@/types';
import {
  detectLanguageFromCode,
  ParsedRssChannel,
  parsePodcastRssXml,
} from './rssParser';

export interface DiscoveredPodcast {
  id: string;
  title: string;
  author: string;
  artworkUrl: string;
  feedUrl?: string;
  appleId?: string;
  language: PodcastLanguage;
  category: string;
  source: 'apple' | 'podcastindex';
}

// In-memory episode cache per feed URL (5 min TTL)
const episodeCache = new Map<string, { ts: number; channel: ParsedRssChannel }>();
const CACHE_TTL_MS = 5 * 60 * 1000;

async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs = 12000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Pure JS SHA-1 (RFC 3174) for Podcast Index API X-Auth header signing
 * (zero Node crypto dependency, works identically on iOS/Android Hermes & Jest).
 */
export function pureSha1Hex(input: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }

  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);

  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  for (let i = 24; i >= 0; i -= 8) bytes.push((highBits >>> i) & 0xff);
  for (let i = 24; i >= 0; i -= 8) bytes.push((lowBits >>> i) & 0xff);

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;

  const w = new Uint32Array(80);
  const rol = (n: number, bits: number) => ((n << bits) | (n >>> (32 - bits))) >>> 0;

  for (let off = 0; off < bytes.length; off += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] =
        ((bytes[off + i * 4] << 24) |
          (bytes[off + i * 4 + 1] << 16) |
          (bytes[off + i * 4 + 2] << 8) |
          bytes[off + i * 4 + 3]) >>>
        0;
    }
    for (let i = 16; i < 80; i++) {
      w[i] = rol(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;

    for (let i = 0; i < 80; i++) {
      let f = 0;
      let k = 0;
      if (i < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (i < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const temp = (rol(a, 5) + f + e + k + w[i]) >>> 0;
      e = d;
      d = c;
      c = rol(b, 30);
      b = a;
      a = temp;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }

  return [h0, h1, h2, h3, h4]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

/**
 * Fetch and parse episodes for a podcast RSS feed (with 5-min in-memory cache).
 */
export async function fetchFeedEpisodes(
  feed: Partial<PodcastFeed> & { feedUrl: string },
  options?: { forceRefresh?: boolean; maxEpisodes?: number }
): Promise<ParsedRssChannel> {
  const maxEpisodes = options?.maxEpisodes ?? 12;
  const cached = episodeCache.get(feed.feedUrl);
  if (
    !options?.forceRefresh &&
    cached &&
    Date.now() - cached.ts < CACHE_TTL_MS &&
    cached.channel.episodes.length > 0
  ) {
    return cached.channel;
  }

  const res = await fetchWithTimeout(
    feed.feedUrl,
    {
      headers: {
        Accept: 'application/rss+xml, application/xml, text/xml, */*',
        'User-Agent': 'LuminaMusic/1.1 PodcastClient',
      },
    },
    12000
  );
  if (!res.ok) {
    throw new Error(`RSS 请求失败 (${res.status})`);
  }
  // Cap XML read to first 450KB to keep huge historical feeds (e.g. NPR 3MB) instant on mobile
  const fullText = await res.text();
  const capped = fullText.length > 480000 ? fullText.slice(0, 480000) : fullText;
  const channel = parsePodcastRssXml(capped, feed, maxEpisodes);
  episodeCache.set(feed.feedUrl, { ts: Date.now(), channel });
  return channel;
}

/**
 * Apple Marketing Tools RSS Top Podcasts (zero API key required).
 * Supports CN, US, GB (UK), and JP charts.
 */
export async function fetchAppleTopPodcasts(
  country: 'cn' | 'us' | 'gb' | 'jp' = 'us',
  limit = 20
): Promise<DiscoveredPodcast[]> {
  const url = `https://rss.applemarketingtools.com/api/v2/${country}/podcasts/top/${limit}/podcasts.json`;
  const res = await fetchWithTimeout(url, undefined, 10000);
  if (!res.ok) throw new Error(`Apple 榜单请求失败 (${res.status})`);
  const json = (await res.json()) as {
    feed?: {
      results?: Array<{
        id?: string;
        name?: string;
        artistName?: string;
        artworkUrl100?: string;
        genres?: Array<{ name?: string }>;
      }>;
    };
  };
  const list = json.feed?.results ?? [];
  const defaultLang: PodcastLanguage =
    country === 'cn' ? 'zh' : country === 'jp' ? 'ja' : 'en';
  const fallbackCategory =
    country === 'cn' ? '中文榜' : country === 'jp' ? '日本榜' : '英美榜';
  return list
    .filter((x) => Boolean(x.id && x.name))
    .map((x) => ({
      id: `apple_${x.id}`,
      appleId: x.id,
      title: x.name || 'Untitled',
      author: x.artistName || '',
      artworkUrl: (x.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
      language: defaultLang,
      category: x.genres?.[0]?.name || fallbackCategory,
      source: 'apple' as const,
    }));
}

/**
 * Resolve an Apple Podcast numeric ID to its real RSS feedUrl via free iTunes Lookup API.
 */
export async function lookupApplePodcastFeedUrl(
  appleId: string
): Promise<{ feedUrl: string; artworkUrl?: string; title?: string; author?: string } | null> {
  const url = `https://itunes.apple.com/lookup?id=${encodeURIComponent(appleId)}&entity=podcast`;
  const res = await fetchWithTimeout(url, undefined, 10000);
  if (!res.ok) return null;
  const json = (await res.json()) as {
    results?: Array<{
      feedUrl?: string;
      artworkUrl600?: string;
      collectionName?: string;
      artistName?: string;
    }>;
  };
  const hit = json.results?.[0];
  if (!hit?.feedUrl) return null;
  return {
    feedUrl: hit.feedUrl,
    artworkUrl: hit.artworkUrl600,
    title: hit.collectionName,
    author: hit.artistName,
  };
}

/**
 * Free global podcast search via Apple iTunes Search API (returns direct RSS feedUrls).
 */
export async function searchItunesPodcasts(
  query: string,
  country: 'cn' | 'us' | 'gb' | 'jp' = 'us',
  limit = 15
): Promise<DiscoveredPodcast[]> {
  const url = `https://itunes.apple.com/search?media=podcast&country=${country}&limit=${limit}&term=${encodeURIComponent(
    query.trim()
  )}`;
  const res = await fetchWithTimeout(url, undefined, 10000);
  if (!res.ok) return [];
  const json = (await res.json()) as {
    results?: Array<{
      collectionId?: number;
      collectionName?: string;
      artistName?: string;
      feedUrl?: string;
      artworkUrl600?: string;
      primaryGenreName?: string;
    }>;
  };
  return (json.results ?? [])
    .filter((x) => Boolean(x.feedUrl && x.collectionName))
    .map((x) => ({
      id: `apple_${x.collectionId}`,
      appleId: String(x.collectionId ?? ''),
      title: x.collectionName || '',
      author: x.artistName || '',
      artworkUrl: x.artworkUrl600 || '',
      feedUrl: x.feedUrl,
      language: detectLanguageFromCode(
        country === 'cn' ? 'zh' : country === 'jp' ? 'ja' : 'en',
        `${x.collectionName} ${x.artistName}`
      ),
      category: x.primaryGenreName || '播客',
      source: 'apple' as const,
    }));
}

const LANG_DISCOVER_QUERIES: Record<'zh' | 'en' | 'ja', string[]> = {
  zh: [
    '故事',
    '科技',
    '商业',
    '文化',
    '历史',
    '影视',
    '心理',
    '新闻',
    '喜剧',
    '音乐',
    '访谈',
    '播客',
    '财经',
    '读书',
    '科学',
    '旅行',
  ],
  en: [
    'news',
    'science',
    'technology',
    'history',
    'storytelling',
    'business',
    'english',
    'comedy',
    'culture',
    'psychology',
    'design',
    'music',
    'economics',
    'philosophy',
    'documentary',
    'interview',
  ],
  ja: [
    'ニュース',
    '雑談',
    '歴史',
    'テクノロジー',
    'カルチャー',
    'お笑い',
    '日本語',
    'ラジオ',
    'ビジネス',
    '科学',
    '映画',
    '音楽',
    '本',
    '英語',
    'ゲーム',
    '旅行',
  ],
};

/**
 * Infinite-scroll paginated podcast discovery per language ('zh' | 'en' | 'ja'):
 * - Page 0: Apple Podcasts Top 50 regional charts (CN / US+GB / JP)
 * - Page 1+: Live iTunes Search API topic rotation (20 shows per query, deduplicated by caller)
 */
export async function fetchLanguagePodcastDiscoverPage(
  lang: 'zh' | 'en' | 'ja',
  page: number
): Promise<DiscoveredPodcast[]> {
  if (page <= 0) {
    if (lang === 'en') {
      const [us, gb] = await Promise.all([
        fetchAppleTopPodcasts('us', 40).catch(() => []),
        fetchAppleTopPodcasts('gb', 30).catch(() => []),
      ]);
      return [...us, ...gb].map((item) => ({ ...item, language: 'en' }));
    }
    const country = lang === 'zh' ? 'cn' : 'jp';
    const chart = await fetchAppleTopPodcasts(country, 50).catch(() => []);
    return chart.map((item) => ({ ...item, language: lang }));
  }

  const queries = LANG_DISCOVER_QUERIES[lang];
  const q1 = queries[(page - 1) % queries.length];
  const q2 = queries[(page + 4) % queries.length];
  const country: 'cn' | 'us' | 'gb' | 'jp' =
    lang === 'zh' ? 'cn' : lang === 'ja' ? 'jp' : page % 2 === 0 ? 'gb' : 'us';

  const [r1, r2] = await Promise.all([
    searchItunesPodcasts(q1, country, 18).catch(() => []),
    searchItunesPodcasts(q2, country, 14).catch(() => []),
  ]);
  return [...r1, ...r2].map((item) => ({
    ...item,
    language: lang,
  }));
}

/**
 * Podcast Index API v1.0 search (uses official SHA-1 X-Auth headers when user provides Key & Secret).
 */
export async function searchPodcastIndex(
  query: string,
  apiKey: string,
  apiSecret: string,
  limit = 15
): Promise<DiscoveredPodcast[]> {
  if (!apiKey.trim() || !apiSecret.trim()) return [];
  const authDate = String(Math.floor(Date.now() / 1000));
  const authHash = pureSha1Hex(`${apiKey.trim()}${apiSecret.trim()}${authDate}`);

  const url = `https://api.podcastindex.org/api/1.0/search/byterm?q=${encodeURIComponent(
    query.trim()
  )}&max=${limit}`;
  const res = await fetchWithTimeout(
    url,
    {
      headers: {
        'User-Agent': 'LuminaMusic/1.1',
        'X-Auth-Key': apiKey.trim(),
        'X-Auth-Date': authDate,
        Authorization: authHash,
      },
    },
    10000
  );
  if (!res.ok) {
    throw new Error(`Podcast Index 请求失败 (${res.status})`);
  }
  const json = (await res.json()) as {
    feeds?: Array<{
      id?: number;
      title?: string;
      author?: string;
      url?: string;
      image?: string;
      artwork?: string;
      language?: string;
      categories?: Record<string, string>;
    }>;
  };
  return (json.feeds ?? [])
    .filter((f) => Boolean(f.url && f.title))
    .map((f) => ({
      id: `pi_${f.id}`,
      title: f.title || '',
      author: f.author || '',
      artworkUrl: f.artwork || f.image || '',
      feedUrl: f.url,
      language: detectLanguageFromCode(f.language, f.title),
      category: f.categories ? Object.values(f.categories)[0] || 'Podcast Index' : 'Podcast Index',
      source: 'podcastindex' as const,
    }));
}

/**
 * Convert a PodcastEpisode into a unified TrackMeta so it plays seamlessly through
 * TrackPlayer, MiniPlayerBar, FullPlayerModal, QueueDrawer, and Favorites!
 */
export function podcastEpisodeToTrackMeta(ep: PodcastEpisode): TrackMeta {
  return {
    id: ep.id,
    pluginId: 'builtin_podcast',
    title: ep.title,
    artist: ep.feedTitle,
    album: ep.feedAuthor,
    durationMs: ep.durationMs,
    coverUrl: ep.coverUrl,
    extra: {
      isPodcast: true,
      audioUrl: ep.audioUrl,
      language: ep.language,
      feedId: ep.feedId,
      feedTitle: ep.feedTitle,
      description: ep.description,
      pubDateMs: ep.pubDateMs,
      transcripts: ep.transcripts,
    },
  };
}
