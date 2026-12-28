import {
  PodcastEpisodeItem,
  PodcastFeedItem,
  PodcastLanguage,
  TrackItem,
} from './types';

export interface PcDiscoveredPodcast {
  id: string;
  title: string;
  author: string;
  artworkUrl: string;
  feedUrl?: string;
  appleId?: string;
  language: PodcastLanguage;
  category: string;
  description?: string;
}

/**
 * Default verified multilingual podcasts seeded on first launch (1:1 aligned with Mobile catalog).
 */
export const PC_DEFAULT_PODCAST_FEEDS: PodcastFeedItem[] = [
  {
    id: 'pod_bbc_global_news',
    title: 'Global News Podcast',
    author: 'BBC World Service',
    description: 'BBC 全球每日新闻播客，纯正英式新闻英语精听首选',
    feedUrl: 'https://podcasts.files.bbci.co.uk/p02nq0gn.rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/f1/4f/d1/f14fd1cf-7b5c-0bb7-683d-325c83bb089e/mza_17540730169954302156.jpg/600x600bb.jpg',
    language: 'en',
    category: '国际新闻',
    libraryGroup: 'en',
  },
  {
    id: 'pod_npr_life_kit',
    title: 'Life Kit',
    author: 'NPR',
    description: 'NPR 实用生活指南播客，地道美式英语与生活心理学干货',
    feedUrl: 'https://feeds.npr.org/510338/podcast.xml',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/ef/be/84/efbe842a-b2b0-53fd-efe7-3b90eaeda8f0/mza_266205389945852937.jpg/600x600bb.jpg',
    language: 'en',
    category: '生活实用',
    libraryGroup: 'en',
  },
  {
    id: 'pod_bbc_6min',
    title: '6 Minute English',
    author: 'BBC Learning English',
    description: '每期 6 分钟话题英语精听，适合日常跟读与词汇积累',
    feedUrl: 'https://podcasts.files.bbci.co.uk/p02pc9tn.rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/ba/98/35/ba9835eb-1ef3-60e4-bf05-3d141b8d1c7a/mza_3844641997714022659.jpg/600x600bb.jpg',
    language: 'en',
    category: '英语精听',
    libraryGroup: 'en',
  },
  {
    id: 'pod_ted_daily',
    title: 'TED Talks Daily',
    author: 'TED',
    description: '每日精选 TED 英文演讲，涵盖科技、心理与前沿思想',
    feedUrl: 'https://feeds.acast.com/public/shows/67587e77c705e441797aff96',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts116/v4/2e/cf/99/2ecf996f-71f7-604f-b0a0-43116b9d6619/mza_10257768296573848480.png/600x600bb.jpg',
    language: 'en',
    category: '演讲思想',
    libraryGroup: 'en',
  },
  {
    id: 'pod_npr_planet_money',
    title: 'Planet Money',
    author: 'NPR',
    description: '用生动故事讲解全球经济与商业现象的王牌美语播客',
    feedUrl: 'https://feeds.npr.org/510289/podcast.xml',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/85/df/53/85df5334-0fae-28a9-2bc4-b97b81061d0e/mza_10839245066228881011.jpg/600x600bb.jpg',
    language: 'en',
    category: '商业经济',
    libraryGroup: 'en',
  },
  {
    id: 'pod_nhk_news_ja',
    title: 'NHK ラジオニュース',
    author: 'NHK',
    description: '日本 NHK 官方日语广播新闻，标准东京音日语听力首选',
    feedUrl: 'https://www.nhk.or.jp/s-media/news/podcast/list/v1/all.xml',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts116/v4/74/18/13/741813fb-4590-7f98-9723-6129532d5402/mza_12541061958878865421.png/600x600bb.jpg',
    language: 'ja',
    category: '日本新闻',
    libraryGroup: 'ja',
  },
  {
    id: 'pod_yuyu_japanese',
    title: 'YUYUの日本語Podcast',
    author: 'YUYU',
    description: '自然清晰的慢速/中速日语日常文化聊天，N3-N1 必听',
    feedUrl: 'https://anchor.fm/s/cda85d4/podcast/rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts125/v4/d4/3a/fe/d43afe57-d9d9-d4ee-7bf4-58c4e9b765a9/mza_14976061900079999822.jpg/600x600bb.jpg',
    language: 'ja',
    category: '日语学习',
    libraryGroup: 'ja',
  },
  {
    id: 'pod_zh_gushifm',
    title: '故事FM',
    author: '爱哲',
    description: '用亲历者的声音讲述中国普通人的真实故事，国内口碑天花板纪实播客',
    feedUrl: 'https://storyfm.cn/feed/episodes',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts126/v4/54/1e/7b/541e7b84-8f33-69c5-670e-334a0877cb13/mza_16879238282909800422.jpg/600x600bb.jpg',
    language: 'zh',
    category: '纪实故事',
    libraryGroup: 'zh_ent',
  },
  {
    id: 'pod_zh_zaokafei',
    title: '声动早咖啡',
    author: '声动活泼',
    description: '工作日每天 15 分钟，轻松听懂全球商业、科技与消费热点',
    feedUrl: 'https://www.ximalaya.com/album/51076156.xml',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts112/v4/a9/7f/7a/a97f7a8f-4451-05bc-bacc-637773b1b06a/mza_16067595309054880476.png/600x600bb.jpg',
    language: 'zh',
    category: '科技商业',
    libraryGroup: 'zh_tech',
  },
];

/**
 * Full curated multilingual Podcast Library (synced 1:1 with Mobile PODCAST_LIBRARY_CATALOG).
 */
export const PC_PODCAST_CATALOG: PodcastFeedItem[] = [
  ...PC_DEFAULT_PODCAST_FEEDS,
  {
    id: 'pod_zh_sv101',
    title: '硅谷101',
    author: '硅谷101',
    description: '深度追踪硅谷 AI、半导体、创投与科技行业前沿变化',
    feedUrl: 'https://feeds.fireside.fm/sv101/rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts126/v4/96/d6/82/96d682e0-e42f-d8bf-68c3-c18ff9c20c8f/mza_15727650922171364471.jpg/600x600bb.jpg',
    language: 'zh',
    category: '科技商业',
    libraryGroup: 'zh_tech',
  },
  {
    id: 'pod_zh_whatsnext',
    title: "What's Next｜科技早知道",
    author: '声动活泼',
    description: '对话一线科技创业者与投资人，拆解全球科技商业趋势',
    feedUrl: 'https://feeds.fireside.fm/guiguzaozhidao/rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts116/v4/f8/99/2a/f8992af8-b391-a6e9-72a2-dda4c223ace8/mza_3325716517235553759.jpg/600x600bb.jpg',
    language: 'zh',
    category: '科技商业',
    libraryGroup: 'zh_tech',
  },
  {
    id: 'pod_zh_zhiqing',
    title: '知行小酒馆',
    author: '有知有行',
    description: '聊投资、个人成长、消费与幸福生活的温暖理财与认知播客',
    feedUrl: 'https://feeds.fireside.fm/youzhiyouxing/rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts116/v4/02/8d/e7/028de788-d708-f0b6-d7d2-d1d34ef47402/mza_14697028492819967921.jpg/600x600bb.jpg',
    language: 'zh',
    category: '商业认知',
    libraryGroup: 'zh_tech',
  },
  {
    id: 'pod_zh_keji_luandun',
    title: '科技乱炖',
    author: '科技乱炖',
    description: '聚焦人工智能、开源生态、产品设计与互联网创业的中文科技谈话',
    feedUrl: 'https://feeds.fireside.fm/kejiluandun/rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts126/v4/85/d1/54/85d154dc-52f8-8242-cfcf-83137cf575e4/mza_10228710485003940595.jpg/600x600bb.jpg',
    language: 'zh',
    category: '科技产品',
    libraryGroup: 'zh_tech',
  },
  {
    id: 'pod_zh_huran',
    title: '忽左忽右',
    author: 'JustPod',
    description: '深度历史、国际政治、文化与社会专题对谈，信息密度极高',
    feedUrl: 'https://justpodmedia.com/rss/left-right.xml',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/81/48/77/814877c0-69bc-5880-6902-322c4a21614c/mza_11240560919801479497.jpg/600x600bb.jpg',
    language: 'zh',
    category: '人文历史',
    libraryGroup: 'zh_ent',
  },
  {
    id: 'pod_zh_gcores',
    title: '机核游戏频道',
    author: '机核网 GCORES',
    description: '硬核主机/PC 游戏专题、ACG 次文化与制作人幕后故事',
    feedUrl: 'https://alioss.gcores.com/feeds/apple_podcast_v1.xml',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts126/v4/fb/c2/66/fbc26663-f3b2-37dc-0f3e-32430843d7e1/mza_11184489343271545713.png/600x600bb.jpg',
    language: 'zh',
    category: '游戏文化',
    libraryGroup: 'zh_ent',
  },
  {
    id: 'pod_zh_xiexing',
    title: '谐星聊天会',
    author: '单立人喜剧',
    description: '单立人脱口秀演员与嘉宾们的爆笑日常聊天与段子现场',
    feedUrl: 'https://feeds.danlirencomedy.com/xxlth.xml',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/63/5b/4e/635b4e6d-e2be-364f-eeaa-de7899c0a6ed/mza_8978952534818963368.jpeg/600x600bb.jpg',
    language: 'zh',
    category: '喜剧脱口秀',
    libraryGroup: 'zh_ent',
  },
  {
    id: 'pod_zh_ritan',
    title: '日谈公园',
    author: '日谈公园',
    description: '涵盖音乐、电影、旅行、奇闻与都市文化的王牌中文谈话播客',
    feedUrl: 'https://www.ximalaya.com/album/5574153.xml',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts125/v4/7f/94/9e/7f949e9e-4b07-0e66-0321-733843fed63c/mza_2625935947068091835.jpg/600x600bb.jpg',
    language: 'zh',
    category: '泛娱乐对谈',
    libraryGroup: 'zh_ent',
  },
  {
    id: 'pod_zh_wuyeshu',
    title: '文化有限',
    author: '大壹 / 杨大壹 / 星光',
    description: '每周共读一本书或一部经典电影，轻松有温度的文化漫谈',
    feedUrl: 'https://feeds.fireside.fm/wenhuayouxian/rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts126/v4/8f/b1/c2/8fb1c25b-97d3-90ef-d4a2-82c5b8c25420/mza_15503179725465722949.jpg/600x600bb.jpg',
    language: 'zh',
    category: '书影文化',
    libraryGroup: 'zh_ent',
  },
  {
    id: 'pod_en_lex_fridman',
    title: 'Lex Fridman Podcast',
    author: 'Lex Fridman',
    description: '深度长对话播客，涵盖 AI、科学、历史与科技领袖访谈',
    feedUrl: 'https://lexfridman.com/feed/podcast/',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/ea/42/d7/ea42d7b1-8d4e-dd97-da5d-c508756550ca/mza_16782152345430036863.jpg/600x600bb.jpg',
    language: 'en',
    category: '英语科技',
    libraryGroup: 'en',
  },
  {
    id: 'pod_en_hard_fork',
    title: 'Hard Fork',
    author: 'The New York Times',
    description: '纽约时报科技双主持周更播客，幽默犀利追踪 AI 与硅谷动态',
    feedUrl: 'https://feeds.simplecast.com/6HKOhNgS',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/de/c5/20/dec52092-6be0-9007-875c-6aa8e690a905/mza_12490014444602578825.jpg/600x600bb.jpg',
    language: 'en',
    category: '英语科技',
    libraryGroup: 'en',
  },
  {
    id: 'pod_en_acquired',
    title: 'Acquired',
    author: 'Ben Gilbert & David Rosenthal',
    description: '全球最受欢迎的商业史播客，深度复盘顶级科技与消费巨头',
    feedUrl: 'https://feeds.transistor.fm/acquired',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/a8/e1/de/a8e1deff-9f88-4e55-a541-b0dc793c0cdc/mza_11539673419613154037.jpg/600x600bb.jpg',
    language: 'en',
    category: '英语商业',
    libraryGroup: 'en',
  },
  {
    id: 'pod_en_all_ears',
    title: 'All Ears English Podcast',
    author: 'Lindsay & Michelle',
    description: '轻松自然的美式日常口语与地道表达精听，实用性极高',
    feedUrl: 'https://feeds.megaphone.fm/allearsenglish',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/cb/a1/13/cba113a7-999d-3c3d-a594-900adb69624e/mza_7992161192502469150.jpg/600x600bb.jpg',
    language: 'en',
    category: '英语精听',
    libraryGroup: 'en',
  },
  {
    id: 'pod_en_99pi',
    title: '99% Invisible',
    author: 'Roman Mars',
    description: '讲述建筑、工业设计与城市日常背后被忽视的精妙故事',
    feedUrl: 'https://feeds.simplecast.com/BqbsxVfO',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/79/d0/35/79d035ea-9043-b43e-7380-33cd47bd968b/mza_2606971010425550919.jpg/600x600bb.jpg',
    language: 'en',
    category: '文化设计',
    libraryGroup: 'en',
  },
  {
    id: 'pod_teppei_beginners',
    title: 'Nihongo con Teppei (初級)',
    author: 'Teppei',
    description: '超人气日语初学者播客，每期 4-5 分钟轻松磨耳朵',
    feedUrl: 'https://nihongoconteppei.com/feed/podcast',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts123/v4/6a/30/4c/6a304ce0-6794-5472-f436-c687bdda2745/mza_7253643594919702969.png/600x600bb.jpg',
    language: 'ja',
    category: '日语入门',
    libraryGroup: 'ja',
  },
  {
    id: 'pod_rebuild_ja',
    title: 'Rebuild',
    author: 'Tatsuhiko Miyagawa',
    description: '日本知名科技、软件开发与互联网文化深度对谈播客',
    feedUrl: 'https://feeds.rebuild.fm/rebuildfm',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts125/v4/d6/20/fe/d620fea4-8f14-8402-1041-0388a31720e6/mza_1949949944137970976.jpg/600x600bb.jpg',
    language: 'ja',
    category: '日语科技',
    libraryGroup: 'ja',
  },
  {
    id: 'pod_coten_radio',
    title: 'コテンラジオ (COTEN RADIO)',
    author: 'COTEN',
    description: '日本 Apple 榜单常驻冠军，轻松有趣的历史文化日语播客',
    feedUrl: 'https://anchor.fm/s/8c2088c/podcast/rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts115/v4/e3/bd/be/e3bdbe9a-ebe1-03be-2fd2-658c5e64825a/mza_10324805544078569436.jpg/600x600bb.jpg',
    language: 'ja',
    category: '日本历史',
    libraryGroup: 'ja',
  },
  {
    id: 'pod_ja_yuru_gengo',
    title: 'ゆる言語学ラジオ',
    author: 'Yuru Gengogaku Radio',
    description: '超人气日本语言学与冷知识杂谈播客，幽默生动适合中高级日语',
    feedUrl: 'https://api.robotstart.jp/api/v1/feeds/35d00481/get-feeds/podcast',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts114/v4/cc/37/04/cc370489-c6c8-9408-9347-59f1f65e74da/mza_10976010736501395871.jpg/600x600bb.jpg',
    language: 'ja',
    category: '日语文化',
    libraryGroup: 'ja',
  },
  {
    id: 'pod_ja_bilingual_news',
    title: 'バイリンガルニュース (Bilingual News)',
    author: 'Michael & Mami',
    description: '日英双语自由对话新闻播客，一次锻炼日语和英语双耳听力',
    feedUrl: 'https://rss.libsyn.com/shows/46528/destinations/154797.xml',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts115/v4/d8/68/49/d868497c-f3b5-f40d-00d7-514cbdc3ac8b/mza_12097083422146527699.jpg/600x600bb.jpg',
    language: 'ja',
    category: '日英双语',
    libraryGroup: 'ja',
  },
  {
    id: 'pod_ja_backspace',
    title: 'backspace.fm',
    author: 'backspace.fm',
    description: '日本知名数码硬件、极客科技与硅谷一周新闻对谈节目',
    feedUrl: 'https://rss.art19.com/backspace',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts123/v4/e7/16/ff/e716ff5d-f02e-5a20-e7ae-a633db93ec13/mza_6747962940494780924.jpeg/600x600bb.jpg',
    language: 'ja',
    category: '日语科技',
    libraryGroup: 'ja',
  },
];

const LANG_DISCOVER_QUERIES: Record<'zh' | 'en' | 'ja', string[]> = {
  zh: [
    '故事', '科技', '商业', '文化', '历史', '影视', '心理', '新闻',
    '喜剧', '音乐', '访谈', '播客', '财经', '读书', '科学', '旅行',
  ],
  en: [
    'news', 'science', 'technology', 'history', 'storytelling', 'business',
    'english', 'comedy', 'culture', 'psychology', 'design', 'music',
    'economics', 'philosophy', 'documentary', 'interview',
  ],
  ja: [
    'ニュース', '雑談', '歴史', 'テクノロジー', 'カルチャー', 'お笑い',
    '日本語', 'ラジオ', 'ビジネス', '科学', '映画', '音楽', '本', '英語',
  ],
};

const UA = 'OnkyoUnit01-Desktop/1.0 PodcastClient';
const episodeCache = new Map<
  string,
  { ts: number; episodes: PodcastEpisodeItem[]; meta?: Partial<PodcastFeedItem> }
>();
const chartCache = new Map<string, { ts: number; items: PcDiscoveredPodcast[] }>();

async function fetchWithTimeout(url: string, timeoutMs = 11_000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': UA,
        Accept: 'application/rss+xml, application/xml, text/xml, application/json, */*',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function decodeXmlEntities(s: string): string {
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

function extractTag(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1]) : '';
}

function extractAttr(block: string, tagName: string, attrName: string): string {
  const re = new RegExp(`<${tagName}[^>]*\\s${attrName}=["']([^"']+)["'][^>]*>`, 'i');
  const m = block.match(re);
  return m ? m[1].replace(/&amp;/g, '&').trim() : '';
}

function parseDurationMs(raw: string): number {
  const clean = raw.trim();
  if (!clean) return 0;
  if (/^\d+$/.test(clean)) return parseInt(clean, 10) * 1000;
  const parts = clean.split(':').map((p) => parseInt(p, 10) || 0);
  if (parts.length === 3) return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
  if (parts.length === 2) return (parts[0] * 60 + parts[1]) * 1000;
  return 0;
}

export function detectPodcastLanguage(hint?: string, sample = ''): PodcastLanguage {
  const low = (hint || '').toLowerCase();
  if (low.startsWith('ja') || /[\u3040-\u30ff]/.test(sample)) return 'ja';
  if (low.startsWith('zh') || /[\u4e00-\u9fff]/.test(sample)) return 'zh';
  return 'en';
}

export async function fetchPcPodcastEpisodes(
  feed: Partial<PodcastFeedItem> & { feedUrl: string },
  forceRefresh = false,
  maxEpisodes = 15
): Promise<{ feedMeta: Partial<PodcastFeedItem>; episodes: PodcastEpisodeItem[] }> {
  const cached = episodeCache.get(feed.feedUrl);
  if (!forceRefresh && cached && Date.now() - cached.ts < 5 * 60 * 1000) {
    return { feedMeta: cached.meta || {}, episodes: cached.episodes.slice(0, maxEpisodes) };
  }

  const res = await fetchWithTimeout(feed.feedUrl, 12_000);
  if (!res.ok) throw new Error(`播客 RSS 请求失败 (HTTP ${res.status})`);
  const fullText = await res.text();
  const xml = fullText.length > 520_000 ? fullText.slice(0, 520_000) : fullText;

  const channelHead = xml.split(/<item[\s>]/i)[0] || xml;
  const parsedTitle = feed.title || extractTag(channelHead, 'title') || '播客节目';
  const parsedAuthor =
    feed.author || extractTag(channelHead, 'itunes:author') || extractTag(channelHead, 'author') || '';
  const parsedDesc = feed.description || extractTag(channelHead, 'description');
  const parsedArt =
    feed.artworkUrl ||
    extractAttr(channelHead, 'itunes:image', 'href') ||
    extractTag(channelHead, 'url');
  const langTag = extractTag(channelHead, 'language');
  const parsedLang = feed.language || detectPodcastLanguage(langTag, `${parsedTitle} ${parsedDesc}`);

  const itemRegex = /<item[\s>]([\s\S]*?)<\/item>/gi;
  const episodes: PodcastEpisodeItem[] = [];
  let m: RegExpExecArray | null;
  let idx = 0;

  while ((m = itemRegex.exec(xml)) !== null && episodes.length < Math.max(maxEpisodes, 20)) {
    const block = m[1];
    const audioUrl =
      extractAttr(block, 'enclosure', 'url') || extractAttr(block, 'media:content', 'url');
    if (!audioUrl || !/^https?:\/\//i.test(audioUrl)) continue;

    const epTitle = extractTag(block, 'title') || `第 ${idx + 1} 期`;
    const epDesc = extractTag(block, 'itunes:summary') || extractTag(block, 'description');
    const epArt = extractAttr(block, 'itunes:image', 'href') || parsedArt;
    const durRaw = extractTag(block, 'itunes:duration');
    const pubRaw = extractTag(block, 'pubDate');
    const pubDateMs = pubRaw ? Date.parse(pubRaw) || 0 : 0;
    const guid = extractTag(block, 'guid') || `${feed.id || feed.feedUrl}_${idx}`;

    episodes.push({
      id: `pod_ep_${Buffer.from(guid).toString('base64').slice(0, 20)}_${idx}`,
      feedId: feed.id || feed.feedUrl,
      feedTitle: parsedTitle,
      feedAuthor: parsedAuthor,
      title: epTitle,
      description: epDesc.slice(0, 260),
      audioUrl: audioUrl.replace(/^http:\/\//i, 'https://'),
      coverUrl: (epArt || '').replace(/^http:\/\//i, 'https://'),
      durationMs: parseDurationMs(durRaw),
      pubDateMs,
      language: parsedLang,
    });
    idx++;
  }

  const feedMeta: Partial<PodcastFeedItem> = {
    title: parsedTitle,
    author: parsedAuthor,
    description: parsedDesc.slice(0, 220),
    artworkUrl: (parsedArt || '').replace(/^http:\/\//i, 'https://'),
    language: parsedLang,
  };
  episodeCache.set(feed.feedUrl, { ts: Date.now(), episodes, meta: feedMeta });
  return { feedMeta, episodes: episodes.slice(0, maxEpisodes) };
}

export async function fetchPcApplePodcastChart(
  country: 'cn' | 'us' | 'gb' | 'jp' = 'cn',
  limit = 50
): Promise<PcDiscoveredPodcast[]> {
  const key = `${country}_${limit}`;
  const cached = chartCache.get(key);
  if (cached && Date.now() - cached.ts < 10 * 60 * 1000) return cached.items;

  const url = `https://rss.applemarketingtools.com/api/v2/${country}/podcasts/top/${limit}/podcasts.json`;
  const res = await fetchWithTimeout(url, 10_000);
  if (!res.ok) throw new Error(`Apple 播客热播榜请求失败 (${res.status})`);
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
  const lang: PodcastLanguage = country === 'cn' ? 'zh' : country === 'jp' ? 'ja' : 'en';
  const fallbackCat = country === 'cn' ? '华语播客' : country === 'jp' ? '日语播客' : '英语播客';

  const items: PcDiscoveredPodcast[] = (json.feed?.results ?? [])
    .filter((x) => Boolean(x.id && x.name))
    .map((x) => ({
      id: `apple_${x.id}`,
      appleId: x.id,
      title: x.name || 'Untitled',
      author: x.artistName || '',
      artworkUrl: (x.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
      language: lang,
      category: x.genres?.[0]?.name || fallbackCat,
    }));

  if (items.length > 0) chartCache.set(key, { ts: Date.now(), items });
  return items;
}

export async function lookupPcApplePodcastFeedUrl(
  appleId: string
): Promise<{ feedUrl: string; artworkUrl?: string; title?: string; author?: string } | null> {
  const url = `https://itunes.apple.com/lookup?id=${encodeURIComponent(appleId)}&entity=podcast`;
  const res = await fetchWithTimeout(url, 10_000);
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

export async function searchPcGlobalPodcasts(
  query: string,
  country: 'cn' | 'us' | 'gb' | 'jp' = 'cn',
  limit = 24
): Promise<PcDiscoveredPodcast[]> {
  const q = query.trim();
  if (!q) return [];
  const autoCountry: 'cn' | 'us' | 'gb' | 'jp' =
    /[\u3040-\u30ff]/.test(q) ? 'jp' : /[\u4e00-\u9fff]/.test(q) ? 'cn' : country;
  const url = `https://itunes.apple.com/search?media=podcast&country=${autoCountry}&limit=${limit}&term=${encodeURIComponent(
    q
  )}`;
  const res = await fetchWithTimeout(url, 10_000);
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
      language: detectPodcastLanguage(
        autoCountry === 'cn' ? 'zh' : autoCountry === 'jp' ? 'ja' : 'en',
        `${x.collectionName} ${x.artistName}`
      ),
      category: x.primaryGenreName || '播客',
    }));
}

/**
 * 1:1 with Mobile fetchLanguagePodcastDiscoverPage:
 * - Page 0: Apple Podcasts Top 50 regional charts (CN / US+GB / JP)
 * - Page 1+: Live iTunes topic rotation for infinite discovery
 */
export async function fetchPcLanguagePodcastDiscoverPage(
  lang: 'zh' | 'en' | 'ja',
  page: number
): Promise<PcDiscoveredPodcast[]> {
  if (page <= 0) {
    if (lang === 'en') {
      const [us, gb] = await Promise.all([
        fetchPcApplePodcastChart('us', 40).catch(() => []),
        fetchPcApplePodcastChart('gb', 30).catch(() => []),
      ]);
      return [...us, ...gb].map((item) => ({ ...item, language: 'en' }));
    }
    const country = lang === 'zh' ? 'cn' : 'jp';
    const chart = await fetchPcApplePodcastChart(country, 50).catch(() => []);
    return chart.map((item) => ({ ...item, language: lang }));
  }

  const queries = LANG_DISCOVER_QUERIES[lang];
  const q1 = queries[(page - 1) % queries.length];
  const q2 = queries[(page + 4) % queries.length];
  const country: 'cn' | 'us' | 'gb' | 'jp' =
    lang === 'zh' ? 'cn' : lang === 'ja' ? 'jp' : page % 2 === 0 ? 'gb' : 'us';

  const [r1, r2] = await Promise.all([
    searchPcGlobalPodcasts(q1, country, 18).catch(() => []),
    searchPcGlobalPodcasts(q2, country, 14).catch(() => []),
  ]);
  return [...r1, ...r2].map((item) => ({ ...item, language: lang }));
}

export function podcastEpisodeToTrackItem(ep: PodcastEpisodeItem): TrackItem {
  return {
    id: `builtin_podcast::${ep.id}`,
    pluginId: 'builtin_podcast',
    externalId: ep.id,
    title: ep.title,
    artist: ep.feedTitle,
    album: ep.feedAuthor || '播客节目',
    durationMs: ep.durationMs,
    coverUrl: ep.coverUrl,
    qualityTag: 'PODCAST',
    extra: {
      isPodcast: true,
      audioUrl: ep.audioUrl,
      language: ep.language,
      feedId: ep.feedId,
      feedTitle: ep.feedTitle,
      description: ep.description,
      pubDateMs: ep.pubDateMs,
    },
  };
}
