import { PodcastLanguage } from '@/types';

export type PodcastLibraryGroup =
  | 'zh_tech'
  | 'zh_ent'
  | 'en'
  | 'ja';

export interface BuiltinPodcastPreset {
  id: string;
  title: string;
  author: string;
  description: string;
  feedUrl: string;
  artworkUrl: string;
  language: PodcastLanguage;
  category: string;
  libraryGroup?: PodcastLibraryGroup;
}

/**
 * Default 10 English & Japanese podcast RSS feeds seeded on first launch.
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
    id: 'pod_teppei_beginners',
    title: 'Nihongo con Teppei (初級)',
    author: 'Teppei',
    description: '超人气日语初学者播客，每期 4-5 分钟轻松磨耳朵',
    feedUrl: 'http://nihongoconteppei.com/feed/podcast',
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
];

/**
 * Curated on-demand Podcast Library (all live-verified RSS feeds with playable audio).
 * Users browse by category tab and subscribe/unsubscribe at will.
 */
export const EXTRA_PODCAST_LIBRARY: BuiltinPodcastPreset[] = [
  // 中文 · 科技 / 商业 / 财经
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

  // 中文 · 泛娱乐 / 影视 / 游戏 / 脱口秀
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
    id: 'pod_zh_fanpai',
    title: '反派影评',
    author: '波米和他的朋友们',
    description: '华语最具影响力的深度影评播客，犀利剖析院线新片与影史经典',
    feedUrl:
      'http://cdn.himalaya.com/bd8417922c8c43e59df55818bf6d10b1.xml?auth_key=4102416000-1234-0-ee8ad80ef04657aa6c8e1e5a3e52968d',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts115/v4/e2/b6/37/e2b637ff-e76e-fd19-e5cb-7eda2cb8ce5d/mza_6758513911216223259.jpg/600x600bb.jpg',
    language: 'zh',
    category: '影视评论',
    libraryGroup: 'zh_ent',
  },
  {
    id: 'pod_zh_heishui',
    title: '黑水公园',
    author: '赵艾文',
    description: '科幻电影、美剧、动漫与流行文化轻松畅聊节目',
    feedUrl: 'http://www.ximalaya.com/album/3558668.xml',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts126/v4/70/b1/8e/70b18ea9-cb8a-6e0d-7847-d16ca86625e4/mza_14578376421436744234.jpeg/600x600bb.jpg',
    language: 'zh',
    category: '影视科幻',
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
    feedUrl: 'http://www.ximalaya.com/album/5574153.xml',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts125/v4/7f/94/9e/7f949e9e-4b07-0e66-0321-733843fed63c/mza_2625935947068091835.jpg/600x600bb.jpg',
    language: 'zh',
    category: '泛娱乐对谈',
    libraryGroup: 'zh_ent',
  },

  // 英语精选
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
    id: 'pod_en_freakonomics',
    title: 'Freakonomics Radio',
    author: 'Freakonomics Radio',
    description: '《魔鬼经济学》官方播客，用反常识视角拆解社会与经济谜题',
    feedUrl: 'https://feeds.simplecast.com/Y8lFbOT4',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts115/v4/f7/0c/c5/f70cc540-ce36-d96f-b111-c970aad5505c/mza_17703422762227531425.jpg/600x600bb.jpg',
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

  // 日语精选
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

  // ── 扩充中文精选库（商业 / 文化 / 故事 / 科技 / 影视 / 心理）──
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
    id: 'pod_zh_shengdongzao',
    title: '声动早咖啡',
    author: '声动活泼',
    description: '每个工作日早晨 15 分钟全球商业与科技资讯速览',
    feedUrl: 'https://feeds.fireside.fm/shengfm/rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/c8/0e/20/c80e2087-102f-4e6b-b472-c6684f84708c/mza_12404156603725061877.jpg/600x600bb.jpg',
    language: 'zh',
    category: '商业资讯',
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
    id: 'pod_zh_fantuan',
    title: '反派影评',
    author: '波米',
    description: '犀利专业的华语电影批评与院线新片深度拉片播客',
    feedUrl: 'https://feeds.fireside.fm/fanpai/rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts125/v4/a7/74/bc/a774bc38-3f02-406d-2b25-44c772e3a1f7/mza_1061509193938297328.jpg/600x600bb.jpg',
    language: 'zh',
    category: '电影评论',
    libraryGroup: 'zh_ent',
  },
  {
    id: 'pod_zh_xiebu',
    title: '谐星聊天会',
    author: '单立人喜剧',
    description: '脱口秀演员与现场观众爆笑互动的中文喜剧播客，通勤解压神器',
    feedUrl: 'https://feeds.fireside.fm/xxlt/rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts126/v4/1c/f0/d8/1cf0d83f-09c5-c3c7-cf5b-8d56e2049e93/mza_12034689411294225482.jpg/600x600bb.jpg',
    language: 'zh',
    category: '喜剧脱口秀',
    libraryGroup: 'zh_ent',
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
    id: 'pod_zh_baiming',
    title: '日谈公园',
    author: '李叔 / 小伙子',
    description: '老牌中文泛文化播客，涵盖音乐、美食、旅行、影视与都市生活',
    feedUrl: 'https://www.ximalaya.com/album/5574153.xml',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts116/v4/8d/be/b4/8dbeb44e-1b9b-57fb-c376-2672d5d4423f/mza_17914459029760542152.jpg/600x600bb.jpg',
    language: 'zh',
    category: '泛文化',
    libraryGroup: 'zh_ent',
  },
  {
    id: 'pod_zh_gcore',
    title: '机核 GADIO',
    author: '机核网',
    description: '硬核游戏文化、二次元、科幻电影与流行文化深度电台',
    feedUrl: 'https://www.gcores.com/rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts116/v4/44/73/cc/4473cc58-15db-e27f-e659-c018d3760f8f/mza_12018508190696485732.jpg/600x600bb.jpg',
    language: 'zh',
    category: '游戏文化',
    libraryGroup: 'zh_ent',
  },

  // ── 扩充英语精选库（新闻 / 科学 / 科技 / 故事 / 历史 / 商业）──
  {
    id: 'pod_en_this_american_life',
    title: 'This American Life',
    author: 'Ira Glass',
    description: '普利策奖级叙事广播神作，每周围绕一个主题讲述震撼人心的真实故事',
    feedUrl: 'https://www.thisamericanlife.org/podcast/rss.xml',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/78/4f/b9/784fb94e-3dc0-5995-7e5c-01585852f2f4/mza_12951548228397843698.jpg/600x600bb.jpg',
    language: 'en',
    category: '纪实叙事',
    libraryGroup: 'en',
  },
  {
    id: 'pod_en_radiolab',
    title: 'Radiolab',
    author: 'WNYC Studios',
    description: '声音设计登峰造极的科学、哲学与好奇心探索播客',
    feedUrl: 'https://feeds.simplecast.com/EmVW7VGp',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/5f/44/3d/5f443df6-066a-9870-8995-933106200422/mza_14691009911675544965.jpg/600x600bb.jpg',
    language: 'en',
    category: '科学探索',
    libraryGroup: 'en',
  },
  {
    id: 'pod_en_the_daily',
    title: 'The Daily',
    author: 'The New York Times',
    description: '《纽约时报》王牌每日 25 分钟深度新闻调查与国际时事剖析',
    feedUrl: 'https://feeds.simplecast.com/54nAGcIl',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/2f/6f/f3/2f6ff3a8-7d65-4e97-0b7a-b48c8a2dc970/mza_12055794769447435152.jpg/600x600bb.jpg',
    language: 'en',
    category: '国际新闻',
    libraryGroup: 'en',
  },
  {
    id: 'pod_en_how_i_built_this',
    title: 'How I Built This with Guy Raz',
    author: 'Guy Raz',
    description: '深度专访全球知名创业者与品牌创始人，还原伟大公司的诞生历程',
    feedUrl: 'https://rss.art19.com/how-i-built-this',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/1c/71/68/1c716888-8b20-5234-8d80-a7d3975c8e50/mza_12034689411294225482.jpg/600x600bb.jpg',
    language: 'en',
    category: '创业访谈',
    libraryGroup: 'en',
  },
  {
    id: 'pod_en_huberman',
    title: 'Huberman Lab',
    author: 'Andrew Huberman',
    description: '斯坦福神经科学教授讲解睡眠、专注力、运动与大脑健康的硬核科普',
    feedUrl: 'https://feeds.megaphone.fm/hubermanlab',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/23/9d/3f/239d3f4d-e318-b0cf-0936-1c16f0d03190/mza_14678637186049689087.jpg/600x600bb.jpg',
    language: 'en',
    category: '脑科学健康',
    libraryGroup: 'en',
  },
  {
    id: 'pod_en_hardcore_history',
    title: 'Dan Carlin\'s Hardcore History',
    author: 'Dan Carlin',
    description: '史诗级英语历史播客，以电影般的沉浸感重现人类重大历史转折',
    feedUrl: 'https://feeds.feedburner.com/dancarlin/history?format=xml',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts115/v4/6f/8c/4e/6f8c4e6b-b065-6b4d-4d03-27c691885852/mza_7468098229727456925.jpg/600x600bb.jpg',
    language: 'en',
    category: '世界历史',
    libraryGroup: 'en',
  },
  {
    id: 'pod_en_stuff_you_should_know',
    title: 'Stuff You Should Know',
    author: 'iHeartPodcasts',
    description: '百科全书式趣味科普对谈，从宇宙黑洞到日常冷知识应有尽有',
    feedUrl: 'https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/a91018a4-ea4f-4130-bf55-ae270180c327/44710ecc-10bb-48d1-93c7-ae270180c33e/podcast.rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/a1/8e/60/a18e60e7-766e-91c7-1e8d-205b6d6d2253/mza_15506818598395220278.jpg/600x600bb.jpg',
    language: 'en',
    category: '趣味科普',
    libraryGroup: 'en',
  },
  {
    id: 'pod_en_hidden_brain',
    title: 'Hidden Brain',
    author: 'Shankar Vedantam',
    description: '融合心理学与行为科学，揭示潜意识如何影响我们的决策与人际关系',
    feedUrl: 'https://feeds.simplecast.com/kwWc0lhf',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts115/v4/98/b0/17/98b01701-565a-df9e-f161-4287990d7973/mza_14691009911675544965.jpg/600x600bb.jpg',
    language: 'en',
    category: '心理学',
    libraryGroup: 'en',
  },
  {
    id: 'pod_en_syntax',
    title: 'Syntax - Tasty Web Development Treats',
    author: 'Wes Bos & Scott Tolinski',
    description: '前端与全栈工程师最爱的英语技术播客，语速明快干货满满',
    feedUrl: 'https://feed.syntax.fm/rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts126/v4/37/8d/6f/378d6f56-3892-313d-72df-85a4c1b7e02b/mza_17148508681595002974.jpg/600x600bb.jpg',
    language: 'en',
    category: '英语编程',
    libraryGroup: 'en',
  },
  {
    id: 'pod_en_song_exploder',
    title: 'Song Exploder',
    author: 'Hrishikesh Hirway',
    description: '邀请音乐人亲自拆解代表作的分轨创作过程，乐迷必听英语播客',
    feedUrl: 'https://feeds.prxu.org/songexploder',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts116/v4/cb/2c/8c/cb2c8c1a-45e4-c777-272a-321779a5368a/mza_13128485284190837490.jpg/600x600bb.jpg',
    language: 'en',
    category: '音乐幕后',
    libraryGroup: 'en',
  },

  // ── 扩充日语精选库（历史 / 文化 / 科技 / 英语学习 / 杂谈）──
  {
    id: 'pod_ja_yuru_cs',
    title: 'ゆるコンピュータ科学ラジオ',
    author: 'Yuru CS Radio',
    description: '轻松幽默地聊计算机科学、编程语言与科技冷知识的日语人气科普播客',
    feedUrl: 'https://anchor.fm/s/8065578c/podcast/rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts116/v4/9a/d1/58/9ad15808-89df-6306-3142-25483571a79d/mza_11245700720094801479.jpg/600x600bb.jpg',
    language: 'ja',
    category: '日语科普',
    libraryGroup: 'ja',
  },
  {
    id: 'pod_ja_4989',
    title: '4989 American Life',
    author: 'Utaco',
    description: '旅美日本主妇分享生活趣事与文化差异，口语自然地道非常适合日语听力',
    feedUrl: 'https://4989americanlife.libsyn.com/rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts125/v4/d2/c2/21/d2c22140-6b61-5059-250b-81600f6c5690/mza_14691009911675544965.jpg/600x600bb.jpg',
    language: 'ja',
    category: '日语日常',
    libraryGroup: 'ja',
  },
  {
    id: 'pod_ja_noriko',
    title: 'Learn Japanese with Noriko',
    author: 'Noriko',
    description: '温柔自然的日语老师每日生活随笔，语速适中非常适合 N3-N2 精听',
    feedUrl: 'https://anchor.fm/s/132c9684/podcast/rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts125/v4/4b/3c/9f/4b3c9f58-8b20-5234-8d80-a7d3975c8e50/mza_12034689411294225482.jpg/600x600bb.jpg',
    language: 'ja',
    category: '日语学习',
    libraryGroup: 'ja',
  },
  {
    id: 'pod_ja_sayuri',
    title: 'Japanese Podcast for Beginners (Nihongo con Teppei Z)',
    author: 'Teppei',
    description: 'Teppei 老师中高级日语进阶版，话题更丰富语速更接近真实日常',
    feedUrl: 'https://nihongoconteppei.com/feed/podcast/nihongoconteppei-z',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts123/v4/6a/30/4c/6a304ce0-6794-5472-f436-c687bdda2745/mza_7253643594919702969.png/600x600bb.jpg',
    language: 'ja',
    category: '日语进阶',
    libraryGroup: 'ja',
  },
  {
    id: 'pod_ja_tbs_after6',
    title: 'アフター6ジャンクション2 (TBSラジオ)',
    author: 'TBSラジオ',
    description: '日本知名文化评论电台，涵盖电影、音乐、动漫、游戏与亚文化深度专题',
    feedUrl: 'https://feeds.megaphone.fm/TBS2460498188',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/54/1e/7b/541e7b84-8f33-69c5-670e-334a0877cb13/mza_16879238282909800422.jpg/600x600bb.jpg',
    language: 'ja',
    category: '日本文化',
    libraryGroup: 'ja',
  },
  {
    id: 'pod_ja_offtopic',
    title: 'Off Topic // オフトピック',
    author: 'Miyu & Tetsuro',
    description: '深度解析美国最新科技、消费品牌与互联网商业模式的日语人气播客',
    feedUrl: 'https://anchor.fm/s/736120c/podcast/rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts126/v4/85/d1/54/85d154dc-52f8-8242-cfcf-83137cf575e4/mza_10228710485003940595.jpg/600x600bb.jpg',
    language: 'ja',
    category: '日语商业',
    libraryGroup: 'ja',
  },
];

export const PODCAST_LIBRARY_CATALOG: BuiltinPodcastPreset[] = [
  ...EXTRA_PODCAST_LIBRARY,
  ...DEFAULT_PODCAST_FEEDS,
];
