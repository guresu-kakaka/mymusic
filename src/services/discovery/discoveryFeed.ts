import { PluginManager } from '@/plugins/manager';
import { TrackMeta } from '@/types';

export type DiscoveryCategoryId =
  | 'recommend'
  | 'chinese'
  | 'western'
  | 'japanese'
  | 'anime'
  | 'chill'
  | 'classic';

export interface DiscoveryCategory {
  id: DiscoveryCategoryId;
  label: string;
  queries: string[];
  taglines: string[];
  trioTitles: string[];
  collectionTitles: string[];
}

export type DiscoveryCard =
  | {
      id: string;
      kind: 'track';
      track: TrackMeta;
      tagline: string;
      aspect: 'square' | 'tall';
      likesLabel: string;
    }
  | {
      id: string;
      kind: 'trio';
      title: string;
      subtitle: string;
      tracks: TrackMeta[];
    }
  | {
      id: string;
      kind: 'collection';
      badge: string;
      title: string;
      subtitle: string;
      coverUrl?: string;
      tracks: TrackMeta[];
      playsLabel: string;
    };

export const DISCOVERY_CATEGORIES: DiscoveryCategory[] = [
  {
    id: 'recommend',
    label: '推荐',
    queries: [
      '热门流行',
      '周杰伦',
      'YOASOBI',
      '陈奕迅',
      'Vaundy',
      'Coldplay',
      '林俊杰',
      'Adele',
      '毛不易',
      '米津玄师',
      '陶喆',
      'Taylor Swift',
      '告五人',
      '中岛美雪',
    ],
    taglines: [
      '今日循环率飙升的宝藏单曲',
      '戴上耳机，瞬间切换心情',
      '旋律一响就忍不住单曲循环',
      '适合通勤与放空的惬意节拍',
      '被无数乐迷私藏的耐听之选',
    ],
    trioTitles: ['今日私藏精选', '乐迷私藏三曲', '午后循环歌单', '夜色微醺必听'],
    collectionTitles: [
      '宝藏旋律 · 每日精选合集',
      '耳机里的微风 · 治愈系歌单',
      '高分耐听 · 私人珍藏歌单',
      '节奏漫游 · 城市晚风曲集',
    ],
  },
  {
    id: 'chinese',
    label: '华语',
    queries: [
      '周杰伦',
      '林俊杰',
      '陈奕迅',
      '邓紫棋',
      '陶喆',
      '方大同',
      '毛不易',
      '告五人',
      '王菲',
      '孙燕姿',
      '薛之谦',
      '李荣浩',
      '五月天',
      '许嵩',
    ],
    taglines: [
      '词曲皆入心，越听越有味道',
      '华语流行不可替代的经典声线',
      '每一句副歌都是青春的注脚',
      '温柔而有力量的人声演绎',
    ],
    trioTitles: ['华语私藏三曲', '深夜情歌循环', '华语金曲速听', '宝藏华语精选'],
    collectionTitles: [
      '华语精选 · 耳机里的故事感',
      '温柔人声 · 华语高分流行集',
      '千禧至今 · 必听华语旋律',
      '城市夜归 · 华语氛围歌单',
    ],
  },
  {
    id: 'western',
    label: '欧美',
    queries: [
      'Coldplay',
      'Taylor Swift',
      'Adele',
      'The Weeknd',
      'Bruno Mars',
      'Lana Del Rey',
      'Ed Sheeran',
      'Billie Eilish',
      'Imagine Dragons',
      'Maroon 5',
      'Charlie Puth',
      'Dua Lipa',
    ],
    taglines: [
      '节奏与编曲质感双在线',
      '律动满分的欧美热门单曲',
      '极具画面感的电影级声场',
      '一秒点燃状态的欧美佳作',
    ],
    trioTitles: ['欧美热歌私藏', '公路兜风三曲', '氛围欧美精选', '律动流行速听'],
    collectionTitles: [
      '欧美流行 · 质感旋律精选',
      '日落公路 · 欧美松弛感合集',
      '高能节拍 · 欧美热榜歌单',
      '微醺爵士与复古流行合集',
    ],
  },
  {
    id: 'japanese',
    label: '日语',
    queries: [
      '米津玄师',
      'Vaundy',
      'YOASOBI',
      '宇多田光',
      '中岛美雪',
      'Aimer',
      'Official髭男dism',
      'King Gnu',
      '藤井风',
      'RADWIMPS',
      '滨崎步',
      '坂井泉水',
    ],
    taglines: [
      '日系通透编曲与情绪张力',
      '像日剧片尾曲一样治愈人心',
      '精致细腻的东京都市旋律',
      '听一遍就能记住的抓耳副歌',
    ],
    trioTitles: ['日音私藏三曲', '东京晚风循环', '日系神曲速听', '温柔日音推荐'],
    collectionTitles: [
      '日音回响 · 温柔与力量并存',
      'City Pop 与现代日系精选',
      '日剧感满满 · 治愈日语曲集',
      '高分日音 · 单曲循环合集',
    ],
  },
  {
    id: 'anime',
    label: '动漫',
    queries: [
      '动漫主题曲',
      '泽野弘之',
      'LiSA',
      'YOASOBI',
      'Aimer',
      '林友树',
      '梶浦由记',
      'RADWIMPS',
      '鹭巢诗郎',
      '进击的巨人',
      '鬼灭之刃',
      '新海诚',
    ],
    taglines: [
      '前奏一响，名场面瞬间浮现',
      '燃到起鸡皮疙瘩的史诗配乐',
      '二次元乐迷公认的殿堂级神曲',
      '热血与感动交织的动漫旋律',
    ],
    trioTitles: ['燃向动漫私藏', '经典番剧三曲', '二次元神曲集', '史诗原声速听'],
    collectionTitles: [
      '00-20年代 · 经典动漫神曲集',
      '热血燃魂 · 动漫原声精选',
      '治愈番剧 · 温柔片尾曲合集',
      '神级配乐 · 动画电影原声集',
    ],
  },
  {
    id: 'chill',
    label: '轻音乐',
    queries: [
      '久石让',
      '坂本龙一',
      '钢琴轻音乐',
      '纯音乐',
      'Lo-Fi',
      '夜晚钢琴',
      '宗次郎',
      '岸部真明',
      '神思者',
      '雨声轻音乐',
      '大提琴纯音乐',
      '冥想纯音乐',
    ],
    taglines: [
      '适合专注学习与深度阅读',
      '卸下疲惫的轻柔器乐空间',
      '像阳光洒在窗台般清澈平静',
      '夜晚助眠与放空的纯净音色',
    ],
    trioTitles: ['专注纯音三曲', '静谧钢琴私藏', '午后放空歌单', '晚安舒缓轻音'],
    collectionTitles: [
      '白噪音与钢琴 · 深度专注合集',
      '光影独奏 · 现代纯音乐精选',
      '温柔入梦 · 夜间轻音乐歌单',
      '指弹吉他与治愈器乐集',
    ],
  },
  {
    id: 'classic',
    label: '经典',
    queries: [
      'Beyond',
      '张国荣',
      '邓丽君',
      '王杰',
      '张学友',
      '经典老歌',
      '粤语经典',
      '李宗盛',
      '罗大佑',
      '刘德华',
      '陈百强',
      '蔡琴',
    ],
    taglines: [
      '跨越时光依然动人的黄金旋律',
      '老歌回响，每一首都是礼物',
      '越沉淀越耐听的传世经典',
      '百听不厌的时代之声',
    ],
    trioTitles: ['时代金曲私藏', '粤语经典三曲', '怀旧老歌速听', '岁月留声精选'],
    collectionTitles: [
      '老歌回响 · 经典旋律流淌',
      '港乐黄金年代 · 珍藏粤语集',
      '时光唱片机 · 怀旧金曲合集',
      '百听不厌 · 经典人声合集',
    ],
  },
];

function getCategory(id: DiscoveryCategoryId): DiscoveryCategory {
  return (
    DISCOVERY_CATEGORIES.find((c) => c.id === id) ?? DISCOVERY_CATEGORIES[0]
  );
}

function stableHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function formatPseudoMetric(seed: string, suffix: string): string {
  const n = (stableHash(seed) % 85) + 12;
  if (n > 50) return `${(n / 10).toFixed(1)}w+ ${suffix}`.trim();
  return `${n}k+ ${suffix}`.trim();
}

/**
 * Fetch a page of tracks from active music sources using rotating category keywords,
 * then compose rich varied waterfall cards (single cover cards, 3-track mini-collection
 * cards, and playlist collection cards) for infinite downward scrolling.
 */
export async function fetchDiscoveryPage(params: {
  categoryId: DiscoveryCategoryId;
  page: number;
  seedOffset: number;
  seenTrackKeys: Set<string>;
}): Promise<{ cards: DiscoveryCard[]; tracks: TrackMeta[]; hasMore: boolean }> {
  const { categoryId, page, seedOffset, seenTrackKeys } = params;
  const cat = getCategory(categoryId);
  const queries = cat.queries;

  const qIdx1 = (seedOffset + page * 2) % queries.length;
  const qIdx2 = (seedOffset + page * 2 + 1) % queries.length;
  const subPage = Math.floor((seedOffset + page * 2) / queries.length) + 1;

  // Prefer MSCD first for fast high-res cover metadata; fallback to all enabled sources
  const enabled = PluginManager.listEnabled();
  const preferred =
    enabled.find((p) => p.plugin.id === 'builtin_mscd') ?? enabled[0];

  const fetchBatch = async (query: string): Promise<TrackMeta[]> => {
    try {
      if (preferred) {
        const res = await preferred.plugin.searchTracks(query, subPage, 12);
        if (res.items.length > 0) return res.items;
      }
      const multi = await PluginManager.searchAll(query, {
        page: subPage,
        limit: 10,
      });
      return multi.items;
    } catch {
      return [];
    }
  };

  const [batchA, batchB] = await Promise.all([
    fetchBatch(queries[qIdx1]),
    fetchBatch(queries[qIdx2]),
  ]);

  // Interleave both batches & deduplicate by normalized title+artist
  const interleaved: TrackMeta[] = [];
  const maxLen = Math.max(batchA.length, batchB.length);
  for (let i = 0; i < maxLen; i++) {
    if (batchA[i]) interleaved.push(batchA[i]);
    if (batchB[i]) interleaved.push(batchB[i]);
  }

  const freshTracks: TrackMeta[] = [];
  for (const t of interleaved) {
    const key = `${t.title.trim().toLowerCase()}|${t.artist.trim().toLowerCase()}`;
    if (seenTrackKeys.has(key)) continue;
    seenTrackKeys.add(key);
    freshTracks.push(t);
  }

  if (freshTracks.length === 0) {
    return { cards: [], tracks: [], hasMore: page < 10 };
  }

  // Build varied masonry cards matching Image 4's visual rhythm
  const cards: DiscoveryCard[] = [];
  let cursor = 0;
  const prefix = `${categoryId}_p${page}_s${seedOffset}`;

  // Card 1: Tall hero track card
  if (freshTracks[cursor]) {
    const t = freshTracks[cursor++];
    cards.push({
      id: `${prefix}_t0_${t.id}`,
      kind: 'track',
      track: t,
      tagline: cat.taglines[(page + 0) % cat.taglines.length],
      aspect: 'square',
      likesLabel: formatPseudoMetric(t.title, ''),
    });
  }

  // Card 2: Curated collection card (4-6 tracks)
  if (freshTracks.length - cursor >= 3) {
    const colTracks = freshTracks.slice(cursor, cursor + 5);
    cursor += Math.min(3, colTracks.length);
    const lead = colTracks[0];
    cards.push({
      id: `${prefix}_col_${lead.id}`,
      kind: 'collection',
      badge: '歌单',
      title: cat.collectionTitles[(page + seedOffset) % cat.collectionTitles.length],
      subtitle: `包含「${lead.title}」等 ${colTracks.length} 首精选`,
      coverUrl: lead.coverUrl,
      tracks: colTracks,
      playsLabel: `${((stableHash(lead.title) % 480) + 45).toFixed(1)}W 播放`,
    });
  }

  // Card 3: 3-track mini private collection card (like Image 4 middle-left)
  if (freshTracks.length - cursor >= 3) {
    const trioTracks = freshTracks.slice(cursor, cursor + 3);
    cursor += 3;
    cards.push({
      id: `${prefix}_trio_${trioTracks[0].id}`,
      kind: 'trio',
      title: cat.trioTitles[(page + seedOffset) % cat.trioTitles.length],
      subtitle: `${cat.label}精选 · 点击即播`,
      tracks: trioTracks,
    });
  }

  // Remaining individual track cards with alternating aspect ratios
  let remainIdx = 0;
  while (cursor < freshTracks.length && remainIdx < 6) {
    const t = freshTracks[cursor++];
    cards.push({
      id: `${prefix}_tr_${remainIdx}_${t.id}`,
      kind: 'track',
      track: t,
      tagline:
        t.album && t.album !== t.title
          ? `收录于《${t.album}》`
          : cat.taglines[(page + remainIdx + 1) % cat.taglines.length],
      aspect: remainIdx % 2 === 0 ? 'tall' : 'square',
      likesLabel: formatPseudoMetric(`${t.title}_${remainIdx}`, ''),
    });
    remainIdx++;
  }

  return {
    cards,
    tracks: freshTracks,
    hasMore: page < 15,
  };
}
