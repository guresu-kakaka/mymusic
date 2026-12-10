import { PodcastLanguage } from '@/types';

export interface BuiltinPodcastPreset {
  id: string;
  title: string;
  author: string;
  description: string;
  feedUrl: string;
  artworkUrl: string;
  language: PodcastLanguage;
  category: string;
}

/**
 * Verified real English & Japanese podcast RSS feeds (all live-tested with playable audio).
 */
export const DEFAULT_PODCAST_FEEDS: BuiltinPodcastPreset[] = [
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
  },
  {
    id: 'pod_teppei_beginners',
    title: 'Nihongo con Teppei (初級)',
    author: 'Teppei',
    description: '超人气日语初学者播客，每期 4-5 分钟轻松磨耳朵',
    feedUrl: 'http://nihongoconteppei.com/feed/podcast',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts123/v4/6a/30/4c/6a304ce0-6794-5472-f436-c687bdda2745/mza_7253643594919702969.png/600x600bb.jpg',
    language: 'ja',
    category: '日语入门',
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
  },
];
