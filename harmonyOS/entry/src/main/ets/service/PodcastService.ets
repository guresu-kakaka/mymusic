import { i18n } from './I18n';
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
    description: i18n.str($r('app.string.podcastservice_001')),
    feedUrl: 'https://podcasts.files.bbci.co.uk/p02nq0gn.rss',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/f1/4f/d1/f14fd1cf-7b5c-0bb7-683d-325c83bb089e/mza_17540730169954302156.jpg/600x600bb.jpg',
    language: 'en',
    category: i18n.str($r('app.string.podcastservice_002')),
    sortOrder: 0,
  },
  {
    id: 'npr_life_kit',
    title: 'Life Kit',
    author: 'NPR',
    description: i18n.str($r('app.string.podcastservice_003')),
    feedUrl: 'https://feeds.npr.org/510338/podcast.xml',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/ef/be/84/efbe842a-b2b0-53fd-efe7-3b90eaeda8f0/mza_266205389945852937.jpg/600x600bb.jpg',
    language: 'en',
    category: i18n.str($r('app.string.podcastservice_004')),
    sortOrder: 1,
  },
  {
    id: 'bbc_6min_english',
    title: '6 Minute English',
    author: 'BBC Learning English',
    description: i18n.str($r('app.string.podcastservice_005')),
    feedUrl: 'https://podcasts.files.bbci.co.uk/p02pc9tn.rss',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/ba/98/35/ba9835eb-1ef3-60e4-bf05-3d141b8d1c7a/mza_3844641997714022659.jpg/600x600bb.jpg',
    language: 'en',
    category: i18n.str($r('app.string.podcastservice_006')),
    sortOrder: 2,
  },
  {
    id: 'ted_talks_daily',
    title: 'TED Talks Daily',
    author: 'TED',
    description: i18n.str($r('app.string.podcastservice_007')),
    feedUrl: 'https://feeds.acast.com/public/shows/67587e77c705e441797aff96',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts116/v4/2e/cf/99/2ecf996f-71f7-604f-b0a0-43116b9d6619/mza_10257768296573848480.png/600x600bb.jpg',
    language: 'en',
    category: i18n.str($r('app.string.podcastservice_008')),
    sortOrder: 3,
  },
  {
    id: 'npr_planet_money',
    title: 'Planet Money',
    author: 'NPR',
    description: i18n.str($r('app.string.podcastservice_009')),
    feedUrl: 'https://feeds.npr.org/510289/podcast.xml',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/85/df/53/85df5334-0fae-28a9-2bc4-b97b81061d0e/mza_10839245066228881011.jpg/600x600bb.jpg',
    language: 'en',
    category: i18n.str($r('app.string.podcastservice_010')),
    sortOrder: 4,
  },
  {
    id: 'nhk_radio_news',
    title: 'NHKラジオニュース',
    author: 'NHK',
    description: i18n.str($r('app.string.podcastservice_011')),
    feedUrl: 'https://www.nhk.or.jp/s-media/news/podcast/list/v1/all.xml',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts116/v4/74/18/13/741813fb-4590-7f98-9723-6129532d5402/mza_12541061958878865421.png/600x600bb.jpg',
    language: 'ja',
    category: i18n.str($r('app.string.podcastservice_012')),
    sortOrder: 5,
  },
  {
    id: 'yuyu_nihongo',
    title: i18n.str($r('app.string.podcastservice_013')),
    author: 'YUYU',
    description: i18n.str($r('app.string.podcastservice_014')),
    feedUrl: 'https://anchor.fm/s/cda85d4/podcast/rss',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts125/v4/d4/3a/fe/d43afe57-d9d9-d4ee-7bf4-58c4e9b765a9/mza_14976061900079999822.jpg/600x600bb.jpg',
    language: 'ja',
    category: i18n.str($r('app.string.podcastservice_015')),
    sortOrder: 6,
  },
  {
    id: 'teppei_beginner',
    title: i18n.str($r('app.string.podcastservice_016')),
    author: 'Teppei',
    description: i18n.str($r('app.string.podcastservice_017')),
    feedUrl: 'http://nihongoconteppei.com/feed/podcast',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts123/v4/6a/30/4c/6a304ce0-6794-5472-f436-c687bdda2745/mza_7253643594919702969.png/600x600bb.jpg',
    language: 'ja',
    category: i18n.str($r('app.string.podcastservice_018')),
    sortOrder: 7,
  },
  {
    id: 'rebuild_fm',
    title: 'Rebuild',
    author: 'Tatsuhiko Miyagawa',
    description: i18n.str($r('app.string.podcastservice_019')),
    feedUrl: 'https://feeds.rebuild.fm/rebuildfm',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts125/v4/d6/20/fe/d620fea4-8f14-8402-1041-0388a31720e6/mza_1949949944137970976.jpg/600x600bb.jpg',
    language: 'ja',
    category: i18n.str($r('app.string.podcastservice_020')),
    sortOrder: 8,
  },
  {
    id: 'coten_radio',
    title: 'コテンラジオ (COTEN RADIO)',
    author: 'COTEN',
    description: i18n.str($r('app.string.podcastservice_021')),
    feedUrl: 'https://anchor.fm/s/8c2088c/podcast/rss',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts115/v4/e3/bd/be/e3bdbe9a-ebe1-03be-2fd2-658c5e64825a/mza_10324805544078569436.jpg/600x600bb.jpg',
    language: 'ja',
    category: i18n.str($r('app.string.podcastservice_022')),
    sortOrder: 9,
  },
];

export const EXTRA_PODCAST_LIBRARY: PodcastFeed[] = [
  {
    id: 'zh_gushi_fm',
    title: i18n.str($r('app.string.podcastservice_023')),
    author: i18n.str($r('app.string.podcastservice_023')),
    description: i18n.str($r('app.string.podcastservice_024')),
    feedUrl: 'https://storyfm.cn/feed/episodes',
    artworkUrl: 'https://media-one.wavpub.com/covers/1ebcbf5d-9dd2-4b69-b681-b54c22541cf2/977035cf6ab63b6e.png',
    language: 'zh',
    category: i18n.str($r('app.string.podcastservice_025')),
    sortOrder: 10,
  },
  {
    id: 'zh_shengdong_zaokafei',
    title: i18n.str($r('app.string.podcastservice_026')),
    author: i18n.str($r('app.string.podcastservice_027')),
    description: i18n.str($r('app.string.podcastservice_028')),
    feedUrl: 'https://www.ximalaya.com/album/51076156.xml',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts112/v4/a9/7f/7a/a97f7a8f-4451-05bc-bacc-637773b1b06a/mza_16067595309054880476.png/600x600bb.jpg',
    language: 'zh',
    category: i18n.str($r('app.string.podcastservice_029')),
    sortOrder: 11,
  },
  {
    id: 'zh_gcores_gadio',
    title: i18n.str($r('app.string.podcastservice_030')),
    author: i18n.str($r('app.string.podcastservice_031')),
    description: i18n.str($r('app.string.podcastservice_032')),
    feedUrl: 'https://www.gcores.com/rss',
    artworkUrl: 'https://alioss.gcores.com/page_resources/misc/logo-red.png',
    language: 'zh',
    category: i18n.str($r('app.string.podcastservice_033')),
    sortOrder: 12,
  },
  {
    id: 'zh_buda_xingqiu',
    title: i18n.str($r('app.string.podcastservice_034')),
    author: 'JustPod',
    description: i18n.str($r('app.string.podcastservice_035')),
    feedUrl: 'https://www.ximalaya.com/album/12817863.xml',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts114/v4/af/dc/11/afdc113a-000b-9b01-0864-092fc781ebc2/mza_13382010269595592052.png/600x600bb.jpg',
    language: 'zh',
    category: i18n.str($r('app.string.podcastservice_036')),
    sortOrder: 13,
  },
  {
    id: 'en_lex_fridman',
    title: 'Lex Fridman Podcast',
    author: 'Lex Fridman',
    description: i18n.str($r('app.string.podcastservice_037')),
    feedUrl: 'https://lexfridman.com/feed/podcast/',
    artworkUrl: 'https://lexfridman.com/wordpress/wp-content/uploads/powerpress/artwork_3000-230.png',
    language: 'en',
    category: i18n.str($r('app.string.podcastservice_038')),
    sortOrder: 14,
  },
  {
    id: 'ja_coten_radio',
    title: i18n.str($r('app.string.podcastservice_039')),
    author: 'COTEN RADIO',
    description: i18n.str($r('app.string.podcastservice_040')),
    feedUrl: 'https://anchor.fm/s/8c2088c/podcast/rss',
    artworkUrl: 'https://d3t3ozftmdmh3i.cloudfront.net/production/podcast_uploaded_nologo/1406200/1406200-1565850469155-f47439c1ef91e.jpg',
    language: 'ja',
    category: i18n.str($r('app.string.podcastservice_041')),
    sortOrder: 15,
  },
  // ===== 国内中文精选（RSS 均已实测可解析；喜马拉雅/荔枝为官方公开 RSS）=====
  {
    id: 'zh_shengdongjixi',
    title: i18n.str($r('app.string.podcastservice_042')),
    author: 'ETW Studio',
    description: i18n.str($r('app.string.podcastservice_043')),
    feedUrl: 'https://feeds.fireside.fm/shengdongjixi/rss',
    artworkUrl: 'https://cdn.fireside.fm/file/fireside-images-2024/podcasts/images/8/8dd8a56f-9636-415a-8c00-f9ca6778e511/cover.jpg?v=4',
    language: 'zh',
    category: i18n.str($r('app.string.podcastservice_044')),
    sortOrder: 16,
  },
  {
    id: 'zh_stovol',
    title: i18n.str($r('app.string.podcastservice_045')),
    author: i18n.str($r('app.string.podcastservice_046')),
    description: i18n.str($r('app.string.podcastservice_047')),
    feedUrl: 'https://feeds.fireside.fm/stovol/rss',
    artworkUrl: 'https://cdn.fireside.fm/file/fireside-images-2024/podcasts/images/a/a05075d5-4f3a-45ac-afff-580f795c5d77/cover.jpg?v=1',
    language: 'zh',
    category: i18n.str($r('app.string.podcastservice_036')),
    sortOrder: 17,
  },
  {
    id: 'zh_aotu',
    title: i18n.str($r('app.string.podcastservice_048')),
    author: i18n.str($r('app.string.podcastservice_048')),
    description: i18n.str($r('app.string.podcastservice_049')),
    feedUrl: 'https://www.ximalaya.com/album/19206382.xml',
    artworkUrl: 'https://fdfs.xmcdn.com/group83/M08/14/01/wKg5HV71rrvTnZWxAAJT7OHrgyU819.jpg',
    language: 'zh',
    category: i18n.str($r('app.string.podcastservice_050')),
    sortOrder: 18,
  },
  {
    id: 'zh_shangye',
    title: i18n.str($r('app.string.podcastservice_051')),
    author: i18n.str($r('app.string.podcastservice_051')),
    description: i18n.str($r('app.string.podcastservice_052')),
    feedUrl: 'https://www.ximalaya.com/album/46587439.xml',
    artworkUrl: 'https://fdfs.xmcdn.com/storages/2b5c-audiofreehighqps/22/03/GKwRIaIJ7ZTwAAPiRgLE4sXp.jpeg',
    language: 'zh',
    category: i18n.str($r('app.string.podcastservice_029')),
    sortOrder: 19,
  },
  {
    id: 'zh_guigu',
    title: i18n.str($r('app.string.podcastservice_053')),
    author: i18n.str($r('app.string.podcastservice_054')),
    description: i18n.str($r('app.string.podcastservice_055')),
    feedUrl: 'https://www.ximalaya.com/album/14233547.xml',
    artworkUrl: 'https://fdfs.xmcdn.com/group73/M04/26/0E/wKgO0V5aHUSh0s4TAAPZGUDflSw539.jpg',
    language: 'zh',
    category: i18n.str($r('app.string.podcastservice_056')),
    sortOrder: 20,
  },
  {
    id: 'zh_ritang',
    title: i18n.str($r('app.string.podcastservice_057')),
    author: i18n.str($r('app.string.podcastservice_057')),
    description: i18n.str($r('app.string.podcastservice_058')),
    feedUrl: 'https://www.ximalaya.com/album/5574153.xml',
    artworkUrl: 'https://fdfs.xmcdn.com/group53/M08/04/7F/wKgLfFxFi1DyK_sOAAIVVH_yP2g776.jpg',
    language: 'zh',
    category: i18n.str($r('app.string.podcastservice_059')),
    sortOrder: 21,
  },
  {
    id: 'zh_zongheng',
    title: i18n.str($r('app.string.podcastservice_060')),
    author: i18n.str($r('app.string.podcastservice_061')),
    description: i18n.str($r('app.string.podcastservice_062')),
    feedUrl: 'https://www.ximalaya.com/album/67531569.xml',
    artworkUrl: 'https://fdfs.xmcdn.com/storages/6577-audiofreehighqps/51/A1/GAqhcW4Nvm6IAAVJ9wSObs6r.jpeg',
    language: 'zh',
    category: i18n.str($r('app.string.podcastservice_063')),
    sortOrder: 22,
  },
  {
    id: 'zh_danei',
    title: i18n.str($r('app.string.podcastservice_064')),
    author: i18n.str($r('app.string.podcastservice_064')),
    description: i18n.str($r('app.string.podcastservice_065')),
    feedUrl: 'https://rss.lizhi.fm/rss/14275.xml',
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Podcasts126/v4/2d/57/59/2d5759d5-a2e7-1eac-f692-6e7ab41caa2a/mza_12105036362162660893.jpg/600x600bb.jpg',
    language: 'zh',
    category: i18n.str($r('app.string.podcastservice_066')),
    sortOrder: 23,
  },
  {
    id: 'zh_fengyan',
    title: i18n.str($r('app.string.podcastservice_067')),
    author: i18n.str($r('app.string.podcastservice_068')),
    description: i18n.str($r('app.string.podcastservice_069')),
    feedUrl: 'https://justinyan.me/feed/podcast',
    artworkUrl: 'https://cdn.justinbot.com/wp-content/uploads/2020/02/Podcast-Cover1400.png',
    language: 'zh',
    category: i18n.str($r('app.string.podcastservice_070')),
    sortOrder: 24,
  },
  {
    id: 'zh_suancai',
    title: i18n.str($r('app.string.podcastservice_071')),
    author: i18n.str($r('app.string.podcastservice_071')),
    description: i18n.str($r('app.string.podcastservice_072')),
    feedUrl: 'https://wzzgg.com/feed/wasai',
    artworkUrl: 'https://wzzgg.com/wp-content/uploads/2025/01/GAqh4zILXX17AAWN5ANVjYlp.jpeg',
    language: 'zh',
    category: i18n.str($r('app.string.podcastservice_073')),
    sortOrder: 25,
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

interface LlmChatMessage {
  role: string;
  content: string;
}

interface LlmChatRequest {
  model: string;
  temperature: number;
  messages: LlmChatMessage[];
}

interface LlmChoice {
  message?: LlmChatMessage;
}

interface LlmChatResp {
  choices?: LlmChoice[];
}

async function mymemoryTranslate(text: string, src: string): Promise<string> {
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

// 通用 OpenAI 兼容 Chat Completions 翻译：DeepSeek / 豆包方舟 / 自定义网关。
async function llmTranslate(text: string, lang: PodcastLanguage, settings: AppSettings): Promise<string> {
  const base = (settings.translateBaseUrl || '').trim().replace(/\/+$/, '');
  const key = (settings.translateApiKey || '').trim();
  const model = (settings.translateModel || '').trim();
  if (!base || !key || !model) {
    throw new Error(i18n.str($r('app.string.podcastservice_074')));
  }
  const langName = lang === 'ja' ? i18n.str($r('app.string.common_013')) : lang === 'zh' ? i18n.str($r('app.string.common_011')) : i18n.str($r('app.string.common_012'));
  const payload: LlmChatRequest = {
    model: model,
    temperature: 0,
    messages: [
      {
        role: 'system',
        content: i18n.format($r('app.string.podcastservice_075'), langName),
      },
      { role: 'user', content: text },
    ],
  };
  const res = await httpRequestText(
    `${base}/chat/completions`,
    http.RequestMethod.POST,
    {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${key}`,
    },
    JSON.stringify(payload),
    15000
  );
  if (res.statusCode < 200 || res.statusCode >= 300) {
    throw new Error(i18n.format($r('app.string.podcastservice_076'), res.statusCode));
  }
  const data = JSON.parse(res.body) as LlmChatResp;
  const out = data.choices?.[0]?.message?.content?.trim() ?? '';
  if (!out) {
    throw new Error(i18n.str($r('app.string.podcastservice_077')));
  }
  return out;
}

export async function translateLineToZh(
  text: string,
  lang: PodcastLanguage,
  settings?: AppSettings
): Promise<string> {
  if (lang === 'zh' || !text.trim()) {
    return text;
  }
  const provider = (settings?.translateProvider || 'mymemory').trim();
  if (provider !== 'mymemory' && settings) {
    try {
      return await llmTranslate(text, lang, settings);
    } catch {
      // 自定义/付费翻译失败时回退免费 MyMemory，保证仍有译文。
    }
  }
  const src = lang === 'ja' ? 'ja' : 'en';
  return mymemoryTranslate(text, src);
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
 * RSS 原生字幕为真实时间轴；简介兜底为按句均分的估算时间轴（estimated=true）。
 */
export async function generatePodcastBilingualSubtitles(
  track: TrackItem,
  _settings: AppSettings,
  onStatus?: (msg: string) => void
): Promise<BilingualSubtitleLine[]> {
  const lang: PodcastLanguage = track.language ?? 'en';
  const BATCH = 4;

  // 1. Try native RSS SRT/VTT transcript when present
  if (track.transcriptUrl) {
    onStatus?.(i18n.str($r('app.string.podcastservice_078')));
    try {
      const res = await httpRequestText(track.transcriptUrl, http.RequestMethod.GET, undefined, undefined, 9000);
      if (res.statusCode >= 200 && res.statusCode < 300 && res.body) {
        const cues = parseSrtOrVtt(res.body);
        if (cues.length > 0) {
          const capped = cues.slice(0, 120);
          const result: BilingualSubtitleLine[] = [];
          for (let start = 0; start < capped.length; start += BATCH) {
            const end = Math.min(start + BATCH, capped.length);
            const tasks: Promise<void>[] = [];
            for (let i = start; i < end; i++) {
              const idx = i;
              tasks.push((async () => {
                const zh = await translateLineToZh(capped[idx].text, lang, _settings);
                result[idx] = {
                  timeMs: capped[idx].timeMs,
                  original: capped[idx].text,
                  translated: zh,
                  source: 'rss',
                };
              })());
            }
            await Promise.all(tasks);
            onStatus?.(i18n.format($r('app.string.podcastservice_079'), end, capped.length));
          }
          return result;
        }
      }
    } catch {
      // Fall through to summary split
    }
  }

  // 2. Split episode description / title into timed study sentences.
  //    注意：这是简介分句的估算时间轴，并非真实语音对齐，UI 会明确标注。
  const sourceText = (track.description || track.title || '').trim();
  const rawSentences = sourceText
    .split(/(?<=[.!?。！？])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 3)
    .slice(0, 40);

  const sentences = rawSentences.length > 0 ? rawSentences : [track.title];
  const stepMs = track.durationMs > 0
    ? Math.floor(track.durationMs / sentences.length)
    : 12000;

  onStatus?.(i18n.str($r('app.string.podcastservice_080')));
  const lines: BilingualSubtitleLine[] = [];
  for (let start = 0; start < sentences.length; start += BATCH) {
    const end = Math.min(start + BATCH, sentences.length);
    const tasks: Promise<void>[] = [];
    for (let i = start; i < end; i++) {
      const idx = i;
      tasks.push((async () => {
        const zh = await translateLineToZh(sentences[idx], lang, _settings);
        lines[idx] = {
          timeMs: idx * stepMs,
          original: sentences[idx],
          translated: zh,
          estimated: true,
          source: 'summary',
        };
      })());
    }
    await Promise.all(tasks);
    onStatus?.(i18n.format($r('app.string.podcastservice_081'), end, sentences.length));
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
function appleCountryForTerm(term: string): string {
  // 含中文走中国区（可搜到喜马拉雅/小宇宙等国内源），含日文走日本区，其余默认美区。
  if (/[\u4e00-\u9fff]/.test(term)) {
    return 'CN';
  }
  if (/[\u3040-\u30ff]/.test(term)) {
    return 'JP';
  }
  return 'US';
}

export async function searchApplePodcasts(
  term: string,
  limit: number = 20
): Promise<PodcastDirectoryEntry[]> {
  const q = term.trim();
  if (!q) {
    return [];
  }
  const country = appleCountryForTerm(q);
  const url =
    `https://itunes.apple.com/search?country=${country}&media=podcast&limit=${limit}` +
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
    result.appleError = i18n.str($r('app.string.podcastservice_082'));
  }

  if (result.indexConfigured) {
    try {
      pushUnique(await searchPodcastIndex(term, piApiKey.trim(), piApiSecret.trim()));
    } catch {
      result.indexError = i18n.str($r('app.string.podcastservice_083'));
    }
  }

  return result;
}
