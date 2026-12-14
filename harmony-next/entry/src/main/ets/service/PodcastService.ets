import { http } from '@kit.NetworkKit';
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
    artworkUrl: 'https://ichef.bbci.co.uk/images/ic/640x640/p02nq0gn.jpg',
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
    artworkUrl: 'https://media.npr.org/assets/img/2022/09/23/life-kit_tile_npr-network-01_sq-7252748b2d5b20d1741579a0f1215499c2f0c526.jpg',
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
    artworkUrl: 'https://ichef.bbci.co.uk/images/ic/640x640/p02pc9tn.jpg',
    language: 'en',
    category: '英语精听',
    sortOrder: 2,
  },
  {
    id: 'ted_talks_daily',
    title: 'TED Talks Daily',
    author: 'TED',
    description: '每日精选 TED 演讲音频，拓宽视野与进阶听力',
    feedUrl: 'https://feeds.feedburner.com/TEDTalks_audio',
    artworkUrl: 'https://pi.tedcdn.com/r/talkstar-assets.s3.amazonaws.com/production/playlists/playlist_398/reconnect_with_nature.jpg',
    language: 'en',
    category: '演讲思辨',
    sortOrder: 3,
  },
  {
    id: 'nhk_radio_news',
    title: 'NHKラジオニュース',
    author: 'NHK',
    description: 'NHK 官方日语新闻广播，最标准播音腔日语精听',
    feedUrl: 'https://www.nhk.or.jp/s-media/news/podcast/list/v1/all.xml',
    artworkUrl: 'https://www.nhk.or.jp/radionews/images/podcast_logo.png',
    language: 'ja',
    category: '日语新闻',
    sortOrder: 4,
  },
  {
    id: 'yuyu_nihongo',
    title: 'YUYUの日本語Podcast',
    author: 'YUYU',
    description: '语速自然清晰的中高级日语日常话题播客',
    feedUrl: 'https://anchor.fm/s/404b8e7c/podcast/rss',
    artworkUrl: 'https://d3t3ozftmdmh3i.cloudfront.net/production/podcast_uploaded_nologo/10644300/10644300-1657579779706-c04d348f5a755.jpg',
    language: 'ja',
    category: '日语精听',
    sortOrder: 5,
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

interface MyMemoryResp {
  responseData?: {
    translatedText?: string;
  };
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

function parseSrtOrVtt(raw: string): Array<{ timeMs: number; text: string }> {
  const blocks = raw.replace(/\r/g, '').split(/\n\n+/);
  const out: Array<{ timeMs: number; text: string }> = [];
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
