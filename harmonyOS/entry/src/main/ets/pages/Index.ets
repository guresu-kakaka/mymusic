import {
  AppSettings,
  BilingualSubtitleLine,
  CachedTrack,
  LyricLine,
  PodcastFeed,
  RepeatMode,
  SubtitleDisplayMode,
  TasteSignal,
  ThemePalette,
  PlaylistTrackRow,
  RecentPlaylistEntry,
  TrackItem,
  UserPlaylist,
} from '../model/Types';
import { effectiveThemeId, getThemeById } from '../theme/Themes';
import { DEFAULT_SETTINGS, StorageService } from '../store/StorageService';
import { WindowInsets } from '../store/WindowInsets';
import { AudioPlayerService, PlayerSnapshot } from '../service/AudioPlayerService';
import { CacheService } from '../service/CacheService';
import { promptAction } from '@kit.ArkUI';
import { searchMscdTracks, resolveMscdAudioCandidates } from '../service/MscdService';
import { PluginManager, pluginSourceLabel } from '../service/plugins/PluginManager';
import { LxEngine } from '../service/plugins/LxEngine';
import { webview } from '@kit.ArkWeb';
import { common } from '@kit.AbilityKit';
import {
  generateDailyRecommendations,
  recordPlayOutcome,
  PlayOutcome,
} from '../service/RecommendationService';
import {
  DEFAULT_PODCAST_FEEDS,
  ALL_CURATED_PODCASTS,
  generatePodcastBilingualSubtitles,
} from '../service/PodcastService';
import { transcribePodcastAudio } from '../service/AsrService';
import { EvaBootSplash } from '../components/EvaBootSplash';
import { FullPlayerSheet } from '../components/FullPlayerSheet';
import { PodcastView } from '../components/PodcastView';
import { PlaylistDetailSheet } from '../components/PlaylistDetailSheet';
import { ImportWizardSheet } from '../components/ImportWizardSheet';
import {
  buildNeteaseDirectPlaylist,
  fetchExternalPlaylist,
  fetchNeteaseRecommendPlaylists,
  NeteaseRecommendPlaylist,
} from '../service/PlaylistImporter';
import { SettingsSheet } from '../components/SettingsSheet';
import { SourcePickerSheet } from '../components/SourcePickerSheet';
import { AppIcon } from '../components/AppIcon';
import uiMaterial from '@ohos.arkui.uiMaterial';
import { backDispatcher } from '../service/BackDispatcher';

interface CatRect {
  x: number;
  w: number;
}

const HOME_CATEGORIES: string[] = ['推荐', '华语', '欧美', '日语', '动漫'];

const SEARCH_PAGE_SIZE: number = 20;

/** 将 #RRGGBB 转为 #AARRGGBB，用于叠加半透明主题光感。 */
function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) {
    return hex;
  }
  const a = Math.max(0, Math.min(255, Math.round(alpha * 255)));
  const ah = a.toString(16).padStart(2, '0').toUpperCase();
  return `#${ah}${clean.toUpperCase()}`;
}

/** 主内容区切换：淡入 + 轻微上移。 */
function contentTransition(): TransitionEffect {
  return TransitionEffect.opacity(0)
    .combine(TransitionEffect.translate({ y: 14 }))
    .animation({ duration: 260, curve: Curve.EaseOut });
}

/** 全屏弹层：自底部滑入 + 淡入。 */
function sheetTransition(): TransitionEffect {
  return TransitionEffect.translate({ y: '100%' })
    .combine(TransitionEffect.opacity(0))
    .animation({ duration: 320, curve: Curve.EaseOut });
}

/** 纯淡入淡出（启动页等）。 */
function fadeTransition(): TransitionEffect {
  return TransitionEffect.opacity(0)
    .animation({ duration: 300, curve: Curve.EaseOut });
}

// 对齐安卓 discoveryFeed：每个分类维护一组轮转关键词，每页取两个词。
const CATEGORY_SEEDS: Record<string, string[]> = {
  '推荐': ['热门流行', '周杰伦', 'YOASOBI', '陈奕迅', 'Vaundy', 'Coldplay', '林俊杰', 'Adele', '毛不易', '米津玄师', '陶喆', 'Taylor Swift', '告五人', '中岛美雪'],
  '华语': ['周杰伦', '林俊杰', '陈奕迅', '邓紫棋', '陶喆', '方大同', '毛不易', '告五人', '王菲', '孙燕姿', '薛之谦', '李荣浩', '五月天', '许嵩'],
  '欧美': ['Coldplay', 'Taylor Swift', 'Adele', 'The Weeknd', 'Bruno Mars', 'Lana Del Rey', 'Ed Sheeran', 'Billie Eilish', 'Imagine Dragons', 'Maroon 5', 'Charlie Puth', 'Dua Lipa'],
  '日语': ['米津玄师', 'Vaundy', 'YOASOBI', '宇多田光', '中岛美雪', 'Aimer', 'Official髭男dism', 'King Gnu', '藤井风', 'RADWIMPS', '滨崎步', '坂井泉水'],
  '动漫': ['动漫主题曲', '泽野弘之', 'LiSA', 'YOASOBI', 'Aimer', '林友树', '梶浦由记', 'RADWIMPS', '鹭巢诗郎', '进击的巨人', '鬼灭之刃', '新海诚'],
};
const FEED_PAGE_SIZE = 12;
const FEED_MAX_PAGES = 15;

// 首页瀑布流卡片：对齐安卓 discoveryFeed 的三种形态。
interface FeedCard {
  id: string;
  kind: 'track' | 'collection' | 'trio';
  title: string;
  subtitle: string;
  badge: string;
  coverUrl: string;
  playsLabel: string;
  likesLabel: string;
  aspect: number; // 0=方图 1=长图
  tracks: TrackItem[];
  // 真实网易云歌单：存在时点击直接拉详情并打开，曲目数/播放量以接口为准。
  realPlaylistId?: string;
  realTrackCount?: number;
}

interface CategoryCopy {
  taglines: string[];
  trios: string[];
  collections: string[];
}

const CATEGORY_COPY: Record<string, CategoryCopy> = {
  '推荐': {
    taglines: ['今日循环率飙升的宝藏单曲', '戴上耳机，瞬间切换心情', '旋律一响就忍不住单曲循环', '适合通勤与放空的惬意节拍', '被无数乐迷私藏的耐听之选'],
    trios: ['今日私藏精选', '乐迷私藏三曲', '午后循环歌单', '夜色微醺必听'],
    collections: ['宝藏旋律 · 每日精选合集', '耳机里的微风 · 治愈系歌单', '高分耐听 · 私人珍藏歌单', '节奏漫游 · 城市晚风曲集'],
  },
  '华语': {
    taglines: ['词曲皆入心，越听越有味道', '华语流行不可替代的经典声线', '每一句副歌都是青春的注脚', '温柔而有力量的人声演绎'],
    trios: ['华语私藏三曲', '深夜情歌循环', '华语金曲速听', '宝藏华语精选'],
    collections: ['华语精选 · 耳机里的故事感', '温柔人声 · 华语高分流行集', '千禧至今 · 必听华语旋律', '城市夜归 · 华语氛围歌单'],
  },
  '欧美': {
    taglines: ['节奏与编曲质感双在线', '律动满分的欧美热门单曲', '极具画面感的电影级声场', '一秒点燃状态的欧美佳作'],
    trios: ['欧美热歌私藏', '公路兜风三曲', '氛围欧美精选', '律动流行速听'],
    collections: ['欧美流行 · 质感旋律精选', '日落公路 · 欧美松弛感合集', '高能节拍 · 欧美热榜歌单', '微醺爵士与复古流行合集'],
  },
  '日语': {
    taglines: ['日系通透编曲与情绪张力', '像日剧片尾曲一样治愈人心', '精致细腻的东京都市旋律', '听一遍就能记住的抓耳副歌'],
    trios: ['日音私藏三曲', '东京晚风循环', '日系神曲速听', '温柔日音推荐'],
    collections: ['日音回响 · 温柔与力量并存', 'City Pop 与现代日系精选', '日剧感满满 · 治愈日语曲集', '高分日音 · 单曲循环合集'],
  },
  '动漫': {
    taglines: ['前奏一响，名场面瞬间浮现', '燃到起鸡皮疙瘩的史诗配乐', '二次元乐迷公认的殿堂级神曲', '热血与感动交织的动漫旋律'],
    trios: ['燃向动漫私藏', '经典番剧三曲', '二次元神曲集', '史诗原声速听'],
    collections: ['00-20年代 · 经典动漫神曲集', '热血燃魂 · 动漫原声精选', '治愈番剧 · 温柔片尾曲合集', '神级配乐 · 动画电影原声集'],
  },
};

function feedHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function pseudoLikes(seed: string): string {
  const n = (feedHash(seed) % 85) + 12;
  return n > 50 ? `${(n / 10).toFixed(1)}w+` : `${n}k+`;
}

function pseudoPlays(seed: string): string {
  return `${((feedHash(seed) % 480) + 45).toFixed(1)}W 播放`;
}

/** 真实播放量格式化：万 / 亿。 */
function formatPlayCount(n: number): string {
  if (n >= 100000000) {
    return `${(n / 100000000).toFixed(1)}亿 播放`;
  }
  if (n >= 10000) {
    return `${(n / 10000).toFixed(1)}W 播放`;
  }
  return `${n} 播放`;
}

/** 卡片副标题优先展示个性化推荐理由，无理由时回退到分类文案。 */
function pickReason(
  reasons: Map<string, string> | undefined,
  id: string,
  fallback: string
): string {
  if (reasons) {
    const r = reasons.get(id);
    if (r) {
      return r;
    }
  }
  return fallback;
}

/** 用一页去重后的歌曲，按安卓 discoveryFeed 的游标节奏拼装混合瀑布流卡片。 */
function buildFeedCards(
  cat: string,
  page: number,
  seedOffset: number,
  fresh: TrackItem[],
  reasons?: Map<string, string>,
  recommend?: NeteaseRecommendPlaylist[]
): FeedCard[] {
  const copy: CategoryCopy = CATEGORY_COPY[cat] ?? CATEGORY_COPY['推荐'];
  const cards: FeedCard[] = [];
  let cursor = 0;
  const prefix = `${cat}_p${page}_s${seedOffset}`;

  if (fresh[cursor]) {
    const t = fresh[cursor++];
    const card: FeedCard = {
      id: `${prefix}_t0_${t.id}`,
      kind: 'track',
      title: t.title,
      subtitle: pickReason(reasons, t.id, copy.taglines[page % copy.taglines.length]),
      badge: '',
      coverUrl: t.coverUrl,
      playsLabel: '',
      likesLabel: pseudoLikes(t.title),
      aspect: 0,
      tracks: [t],
    };
    cards.push(card);
  }

  if (fresh.length - cursor >= 3) {
    const colTracks = fresh.slice(cursor, cursor + 5);
    cursor += Math.min(3, colTracks.length);
    const lead = colTracks[0] as TrackItem;
    // 推荐分类优先用真实网易云歌单填充合集卡；其他分类或接口失败时回退本地切片。
    const rp = cat === '推荐' && recommend && recommend.length > page ? recommend[page] : null;
    const card: FeedCard = {
      id: rp ? `${prefix}_col_real_${rp.id}` : `${prefix}_col_${lead.id}`,
      kind: 'collection',
      title: rp ? rp.name : copy.collections[(page + seedOffset) % copy.collections.length],
      subtitle: rp
        ? (rp.description && rp.description.trim().length > 0
          ? rp.description
          : `网易云音乐 · ${rp.trackCount} 首`)
        : pickReason(
          reasons,
          lead.id,
          `包含「${lead.title}」等 ${colTracks.length} 首精选`
        ),
      badge: '歌单',
      coverUrl: rp && rp.coverUrl.length > 0 ? rp.coverUrl : lead.coverUrl,
      playsLabel: rp ? formatPlayCount(rp.playCount) : pseudoPlays(lead.title),
      likesLabel: '',
      aspect: 0,
      tracks: colTracks,
      realPlaylistId: rp ? rp.id : undefined,
      realTrackCount: rp ? rp.trackCount : undefined,
    };
    cards.push(card);
  }

  if (fresh.length - cursor >= 3) {
    const trioTracks = fresh.slice(cursor, cursor + 3);
    cursor += 3;
    const lead = trioTracks[0] as TrackItem;
    const card: FeedCard = {
      id: `${prefix}_trio_${lead.id}`,
      kind: 'trio',
      title: copy.trios[(page + seedOffset) % copy.trios.length],
      subtitle: pickReason(reasons, lead.id, `${cat}精选 · 点击即播`),
      badge: '',
      coverUrl: '',
      playsLabel: '',
      likesLabel: '',
      aspect: 0,
      tracks: trioTracks,
    };
    cards.push(card);
  }

  let remainIdx = 0;
  // 推荐分类放宽单曲卡数量，避免一页很快到底；其他分类保持原有节奏。
  const maxRemain = cat === '推荐' ? 14 : 6;
  while (cursor < fresh.length && remainIdx < maxRemain) {
    const t = fresh[cursor++];
    const fallbackTagline = t.album && t.album !== t.title
      ? `收录于《${t.album}》`
      : copy.taglines[(page + remainIdx + 1) % copy.taglines.length];
    const tagline = pickReason(reasons, t.id, fallbackTagline);
    const card: FeedCard = {
      id: `${prefix}_tr_${remainIdx}_${t.id}`,
      kind: 'track',
      title: t.title,
      subtitle: tagline,
      badge: '',
      coverUrl: t.coverUrl,
      playsLabel: '',
      likesLabel: pseudoLikes(`${t.title}_${remainIdx}`),
      aspect: remainIdx % 2 === 0 ? 1 : 0,
      tracks: [t],
    };
    cards.push(card);
    remainIdx++;
  }

  // 推荐分类：把其余真实歌单按“每 3 张歌曲卡”穿插进瀑布流（最多 8 个），
  // 避免全部堆在列表末尾导致首屏只有一个歌单；穿插后仍有剩余的追加到末尾。
  if (cat === '推荐' && page === 0 && recommend && recommend.length > 1) {
    const recQueue = recommend.slice(1, 9);
    const merged: FeedCard[] = [];
    let recIdx = 0;
    let songSince = 0;
    const pushRecCard = (rp: NeteaseRecommendPlaylist, suffix: string): void => {
      merged.push({
        id: `${prefix}_recpl_${rp.id}_${suffix}`,
        kind: 'collection',
        title: rp.name,
        subtitle: rp.description && rp.description.trim().length > 0
          ? rp.description
          : `网易云音乐 · ${rp.trackCount} 首`,
        badge: '歌单',
        coverUrl: rp.coverUrl,
        playsLabel: formatPlayCount(rp.playCount),
        likesLabel: '',
        aspect: 0,
        tracks: [],
        realPlaylistId: rp.id,
        realTrackCount: rp.trackCount,
      });
    };

    for (let i = 0; i < cards.length; i++) {
      const c = cards[i];
      merged.push(c);
      // 首个 collection 本身就是歌单，不计入“歌曲卡”节奏。
      if (c.kind !== 'collection') {
        songSince++;
        if (songSince >= 3 && recIdx < recQueue.length) {
          pushRecCard(recQueue[recIdx], `ins_${recIdx}`);
          recIdx++;
          songSince = 0;
        }
      }
    }
    while (recIdx < recQueue.length) {
      pushRecCard(recQueue[recIdx], `tail_${recIdx}`);
      recIdx++;
    }
    return merged;
  }

  return cards;
}

// 同名聚类得到的原唱候选：歌手名 + 在该组结果中的出现次数。
interface OriginalArtist {
  artist: string;
  count: number;
}

// 搜索结果归并组：同一首歌（同名同歌手）在不同音源下的多条结果合并为一条。
interface SearchGroup {
  key: string;
  title: string;
  artist: string;
  coverUrl: string;
  sources: TrackItem[];
  primary: TrackItem;
}

@Entry
@Component
struct Index {
  @State bootSplashVisible: boolean = true;
  @StorageProp('safeTopVp') safeTopVp: number = 0;
  @StorageProp('safeBottomVp') safeBottomVp: number = 0;
  @StorageProp('systemDark') @Watch('onSystemDarkChange') systemDark: boolean = false;
  @State settings: AppSettings = DEFAULT_SETTINGS;
  @State theme: ThemePalette = getThemeById('eva01');
  @State rootTab: 'home' | 'podcast' | 'mine' = 'home';
  @State homeCatIndex: number = 0;
  // 列表是否已向下滚动：仅滚动时启用顶部磨砂，静止时保持紧凑清晰。
  @State topScrolled: boolean = false;

  // Discovery & Search
  @State feedTracks: TrackItem[] = [];
  // 混合瀑布流卡片（单曲 / 歌单 / 三曲），feedTracks 仍作为完整播放队列。
  @State feedCards: FeedCard[] = [];
  @State feedLeft: FeedCard[] = [];
  @State feedRight: FeedCard[] = [];
  @State loadingFeed: boolean = false;
  @State loadingMoreFeed: boolean = false;
  @State feedHasMore: boolean = true;
  @State feedPage: number = 0;
  @State feedSeedOffset: number = 0;
  // 首页真实网易云推荐歌单；为空时合集卡回退到本地切片。
  @State recommendPlaylists: NeteaseRecommendPlaylist[] = [];
  @State openingOnlinePlaylist: boolean = false;
  // 切换分类时列表的淡入淡出（0 隐藏 / 1 显示）。
  @State feedFade: number = 0;
  // 列表滚动中临时关闭卡片实时模糊、改用实色底，停止后再恢复毛玻璃，避免滑动掉帧。
  @State feedScrolling: boolean = false;
  // 分类选中滑块的位置与宽度（相对分类内容 Row）。
  @State catIndicatorX: number = 0;
  @State catIndicatorW: number = 0;
  @State catIndicatorReady: boolean = false;
  private feedSeenKeys: Set<string> = new Set<string>();
  private feedQueryPages: Map<string, number> = new Map<string, number>();
  // 推荐流连续没有新歌曲的页数，用于在音源耗尽时停止触底加载。
  private feedEmptyStreak: number = 0;
  private feedRequestId: number = 0;
  private catRects: CatRect[] = [];
  @State searchMode: boolean = false;
  @State searchQuery: string = '';
  @State searchResults: TrackItem[] = [];
  @State searching: boolean = false;
  @State searchLoadingMore: boolean = false;
  @State searchPage: number = 0;
  @State searchHasMore: boolean = true;
  @State searchGroups: SearchGroup[] = [];
  @State sourcePickerVisible: boolean = false;
  @State sourcePickerGroup: SearchGroup | null = null;
  @State sourcePickerSources: TrackItem[] = [];
  // 搜索结果/曲目行快捷“加入歌单”选择弹层。
  @State addToPlaylistVisible: boolean = false;
  @State addToPlaylistTracks: TrackItem[] = [];
  @State searchHistory: string[] = [];
  // 同名聚类得到的原唱候选歌手（normTitle -> OriginalArtist），非响应式，随搜索结果一起刷新。
  private originalArtists: Map<string, OriginalArtist> = new Map<string, OriginalArtist>();
  @State cachedTracks: CachedTrack[] = [];
  @State cachingId: string = '';
  @State cacheProgress: number = 0;
  @State cacheSheetVisible: boolean = false;
  @State exportingCache: boolean = false;

  // Library & Podcasts
  @State playlists: UserPlaylist[] = [];
  @State favorites: TrackItem[] = [];
  @State recentTracks: TrackItem[] = [];
  @State podcastFeeds: PodcastFeed[] = DEFAULT_PODCAST_FEEDS;
  // 未入库的临时在线歌单（推荐页点开，收藏后才补录进 playlists）。
  @State tempPlaylist: UserPlaylist | null = null;
  // 最近点开过的歌单快照（最多 5 条）。
  @State recentPlaylists: RecentPlaylistEntry[] = [];
  // 个性化推荐：播放行为信号、换一批强制刷新标记、曲目 id -> 推荐理由。
  private tasteSignals: TasteSignal[] = [];
  private recForceNext: boolean = false;
  private recReasonMap: Map<string, string> = new Map<string, string>();

  // Player state
  @State currentTrack: TrackItem | null = null;
  @State queue: TrackItem[] = [];
  @State isPlaying: boolean = false;
  @State positionMs: number = 0;
  @State durationMs: number = 0;
  @State lyrics: LyricLine[] = [];
  @State playerLoading: boolean = false;
  @State playerErrorText: string = '';
  @State playerErrorDetail: string = '';
  @State bilingualSubtitles: BilingualSubtitleLine[] = [];
  @State translatingPodcast: boolean = false;
  @State translateStatus: string = '';
  @State translateError: string = '';
  @State asrBusy: boolean = false;
  @State asrStatus: string = '';
  @State asrError: string = '';
  // 自动生成只在“进入字幕页/切歌”时尝试一次；失败后等用户手动重试，避免反复打翻译接口。
  private autoTriedPodcastId: string = '';

  // Modals / Sub-screens
  @State fullPlayerVisible: boolean = false;
  @State settingsVisible: boolean = false;
  @State importVisible: boolean = false;
  @State activePlaylistId: string = '';
  // 我喜欢 / 最近播放 / 离线缓存等系统聚合列表，以虚拟歌单形式复用歌单详情页。
  @State virtualPlaylist: UserPlaylist | null = null;
  @State createPlaylistVisible: boolean = false;
  @State newPlaylistName: string = '';

  private unsubscribePlayer: (() => void) | null = null;
  private lastErrorShown: string = '';

  private lxController: webview.WebviewController = new webview.WebviewController();

  aboutToAppear(): void {
    const store = StorageService.getInstance();
    this.settings = store.loadSettings();
    this.applyTheme();
    this.playlists = store.loadPlaylists();
    this.favorites = store.loadFavorites();
    this.recentTracks = store.loadHistory();
    this.tasteSignals = store.loadTasteSignals();
    this.searchHistory = store.loadSearchHistory();
    this.cachedTracks = store.loadCachedTracks();
    this.recentPlaylists = store.loadRecentPlaylists();
    this.podcastFeeds = this.mergeBuiltinPodcastFeeds(
      store.loadPodcastFeeds(DEFAULT_PODCAST_FEEDS)
    );

    this.unsubscribePlayer = AudioPlayerService.getInstance().subscribe((snap: PlayerSnapshot) => {
      const changedTrack = snap.currentTrack?.id !== this.currentTrack?.id;
      // 切歌瞬间用旧曲的进度结算完播/跳过，再更新当前曲目。
      if (changedTrack && this.currentTrack && this.currentTrack.id) {
        this.settlePreviousTrack();
      }
      this.currentTrack = snap.currentTrack;
      this.queue = snap.queue;
      this.isPlaying = snap.isPlaying;
      this.playerLoading = snap.isLoading;
      this.positionMs = snap.positionMs;
      this.durationMs = snap.durationMs;
      this.lyrics = snap.lyrics;
      if (changedTrack && snap.currentTrack?.pluginId === 'builtin_podcast') {
        this.translateError = '';
        this.asrError = '';
        this.asrStatus = '';
        this.autoTriedPodcastId = '';
        this.bilingualSubtitles = StorageService.getInstance().loadTranscript(snap.currentTrack.id);
      }
      if (changedTrack && snap.currentTrack) {
        this.pushHistory(snap.currentTrack);
      }
      if (snap.errorText) {
        this.playerErrorText = snap.errorText;
        this.playerErrorDetail = snap.errorDetail;
        if (this.lastErrorShown !== snap.errorText) {
          this.lastErrorShown = snap.errorText;
          promptAction.showToast({ message: snap.errorText, duration: 3500 });
        }
      } else {
        this.playerErrorText = '';
        this.playerErrorDetail = '';
        this.lastErrorShown = '';
      }
    });

    // 系统播控（控制中心/锁屏/车机）点收藏时，复用 Index 的收藏逻辑，保证 UI 与持久化一致。
    AudioPlayerService.getInstance().setFavoriteToggleHandler((t: TrackItem): boolean => {
      return this.toggleFavoriteTrack(t);
    });

    const abilityCtx = this.getUIContext().getHostContext() as common.UIAbilityContext;
    LxEngine.getInstance().attach(this.lxController, abilityCtx);
    PluginManager.getInstance().setContext(abilityCtx);
    void PluginManager.getInstance().seedBundledLx(abilityCtx);

    void this.loadHomeCategory('推荐');
  }

  aboutToDisappear(): void {
    if (this.unsubscribePlayer) {
      this.unsubscribePlayer();
    }
    AudioPlayerService.getInstance().setFavoriteToggleHandler(null);
  }

  // 系统返回（侧滑手势 / 返回键）统一分发：
  // 本应用没有使用 router/Navigation 路由栈，覆盖层与子页面都是状态切换，
  // 不拦截的话侧滑会直接退出到桌面。这里按“最深层优先”逐级关闭。
  onBackPress(): boolean {
    // 1. 子组件内部更深一层的面板（播放队列、播客排序/单源、歌单换源等）优先消费。
    if (backDispatcher.dispatch()) {
      return true;
    }
    // 2. Index 内联弹层。
    if (this.createPlaylistVisible) {
      this.setCreatePlaylistVisible(false);
      return true;
    }
    if (this.cacheSheetVisible) {
      this.cacheSheetVisible = false;
      return true;
    }
    if (this.sourcePickerVisible) {
      this.sourcePickerVisible = false;
      return true;
    }
    // 3. 一级全屏覆盖层（播放器可盖在歌单详情之上，故先判播放器）。
    if (this.fullPlayerVisible) {
      this.setFullPlayerVisible(false);
      return true;
    }
    if (this.settingsVisible) {
      this.setSettingsVisible(false);
      return true;
    }
    if (this.importVisible) {
      this.setImportVisible(false);
      return true;
    }
    if (this.getActivePlaylist() !== null) {
      this.setActivePlaylist('');
      return true;
    }
    // 4. 搜索模式先退出。
    if (this.searchMode) {
      this.setSearchMode(false);
      return true;
    }
    // 5. 非首页 Tab 先回到首页。
    if (this.rootTab !== 'home') {
      this.switchTab('home');
      return true;
    }
    // 6. 启动屏展示期间拦截，避免误退。
    if (this.bootSplashVisible) {
      return true;
    }
    // 首页：交给系统默认行为（退出应用）。
    return false;
  }

  private async loadHomeCategory(cat: string): Promise<void> {
    const isFirstLoad = this.feedTracks.length === 0;
    this.loadingFeed = true;
    this.loadingMoreFeed = false;
    this.feedPage = 0;
    this.feedHasMore = true;
    this.feedSeedOffset = Math.floor(Math.random() * 1000);
    this.feedSeenKeys = new Set<string>();
    this.feedQueryPages = new Map<string, number>();
    this.feedEmptyStreak = 0;
    // 推荐分类首次进入时拉真实歌单（失败返回空数组，不阻塞歌曲流）；
    // 之后切回该分类直接用缓存，避免重复网络请求拖慢切换。
    if (cat === '推荐' && this.recommendPlaylists.length === 0) {
      this.recommendPlaylists = await this.loadRecommendPlaylists();
    }
    // 切换分类时保留旧列表，先淡出；新数据到达后再淡入，避免清空 + 转圈的硬切。
    if (!isFirstLoad) {
      animateTo({ duration: 180, curve: Curve.EaseIn }, () => {
        this.feedFade = 0;
      });
    }
    if (cat === '推荐') {
      await this.fetchPersonalFeed(true);
    } else {
      await this.fetchFeedPage(cat, true);
    }
    this.loadingFeed = false;
    if (isFirstLoad) {
      setTimeout(() => {
        animateTo({ duration: 320, curve: Curve.EaseOut }, () => {
          this.feedFade = 1;
        });
      }, 30);
    } else {
      animateTo({ duration: 320, curve: Curve.EaseOut }, () => {
        this.feedFade = 1;
      });
    }
  }

  // 点击分类：紫色滑块滑动到目标项，同时切换列表内容转场。
  private selectCategory(idx: number): void {
    if (this.homeCatIndex === idx) {
      return;
    }
    const rect = this.catRects[idx];
    if (rect) {
      animateTo({ duration: 280, curve: Curve.EaseInOut }, () => {
        this.catIndicatorX = rect.x;
        this.catIndicatorW = rect.w;
      });
    }
    const cat = HOME_CATEGORIES[idx];
    this.homeCatIndex = idx;
    void this.loadHomeCategory(cat);
  }

  private async loadMoreFeed(): Promise<void> {
    if (this.loadingFeed || this.loadingMoreFeed || !this.feedHasMore) {
      return;
    }
    const cat = HOME_CATEGORIES[this.homeCatIndex];
    this.loadingMoreFeed = true;
    await this.fetchFeedPage(cat, false);
    this.loadingMoreFeed = false;
  }

  // 对齐安卓 discoveryFeed：每页轮转两个关键词、各取 12 首，交错后按「歌名|歌手」去重。
  private async fetchFeedPage(cat: string, isReset: boolean): Promise<void> {
    const requestId = ++this.feedRequestId;
    const seeds = CATEGORY_SEEDS[cat] ?? ['周杰伦'];
    const page = this.feedPage;
    const qIdx1 = (this.feedSeedOffset + page * 2) % seeds.length;
    const qIdx2 = (this.feedSeedOffset + page * 2 + 1) % seeds.length;
    const query1 = seeds[qIdx1];
    const query2 = seeds[qIdx2];
    const offset1 = (this.feedQueryPages.get(query1) ?? 0) * FEED_PAGE_SIZE;
    const offset2 = (this.feedQueryPages.get(query2) ?? 0) * FEED_PAGE_SIZE;

    const batches: TrackItem[][] = await Promise.all([
      searchMscdTracks(query1, this.settings, FEED_PAGE_SIZE, offset1),
      searchMscdTracks(query2, this.settings, FEED_PAGE_SIZE, offset2),
    ]);
    const batchA: TrackItem[] = batches[0];
    const batchB: TrackItem[] = batches[1];
    // 切换分类后旧请求作废，避免覆盖新分类数据。
    if (requestId !== this.feedRequestId) {
      return;
    }
    this.feedQueryPages.set(query1, (this.feedQueryPages.get(query1) ?? 0) + 1);
    this.feedQueryPages.set(query2, (this.feedQueryPages.get(query2) ?? 0) + 1);

    const interleaved: TrackItem[] = [];
    const maxLen = Math.max(batchA.length, batchB.length);
    for (let i = 0; i < maxLen; i++) {
      if (batchA[i]) {
        interleaved.push(batchA[i]);
      }
      if (batchB[i]) {
        interleaved.push(batchB[i]);
      }
    }

    const fresh: TrackItem[] = [];
    for (const track of interleaved) {
      const key = `${track.title.trim().toLowerCase()}|${track.artist.trim().toLowerCase()}`;
      if (this.feedSeenKeys.has(key)) {
        continue;
      }
      this.feedSeenKeys.add(key);
      fresh.push(track);
    }

    // 真实歌单只在推荐首屏（reset）穿插；触底追加页不再重复插入同一批歌单。
    const playlistArg = cat === '推荐' && isReset ? this.recommendPlaylists : undefined;
    const newCards = buildFeedCards(cat, page, this.feedSeedOffset, fresh, undefined, playlistArg);
    if (isReset) {
      this.feedTracks = fresh;
      this.feedCards = newCards;
    } else {
      this.feedTracks = this.feedTracks.concat(fresh);
      this.feedCards = this.feedCards.concat(newCards);
    }
    this.rebuildFeedColumns();

    this.feedPage = page + 1;
    if (fresh.length === 0) {
      this.feedEmptyStreak++;
    } else {
      this.feedEmptyStreak = 0;
    }
    if (cat === '推荐') {
      // 推荐不设固定页数上限：只要还有去重后的新歌就继续；连续 3 页无新增才停止。
      this.feedHasMore = this.feedEmptyStreak < 3;
    } else {
      this.feedHasMore = page + 1 < FEED_MAX_PAGES;
    }
  }

  // 个性化推荐：口味画像 -> 种子搜索 -> 去重 -> 带理由的混合瀑布流。
  private async fetchPersonalFeed(isReset: boolean): Promise<void> {
    const requestId = ++this.feedRequestId;
    const force = this.recForceNext;
    this.recForceNext = false;
    this.recReasonMap = new Map<string, string>();

    try {
      const recs = await generateDailyRecommendations({
        settings: this.settings,
        favorites: this.favorites,
        playlists: this.playlists,
        signals: this.tasteSignals,
        history: this.recentTracks,
        forceRefresh: force,
        targetCount: 36,
      });
      if (requestId !== this.feedRequestId) {
        return;
      }

      const fresh: TrackItem[] = [];
      for (let i = 0; i < recs.length; i++) {
        const r = recs[i];
        const t = r.track;
        if (!t || !t.id) {
          continue;
        }
        const key = `${t.title.trim().toLowerCase()}|${t.artist.trim().toLowerCase()}`;
        if (this.feedSeenKeys.has(key)) {
          continue;
        }
        this.feedSeenKeys.add(key);
        fresh.push(t);
        this.recReasonMap.set(t.id, r.reason);
      }

      const cards = buildFeedCards(
        '推荐',
        0,
        this.feedSeedOffset,
        fresh,
        this.recReasonMap,
        this.recommendPlaylists
      );
      if (isReset) {
        this.feedTracks = fresh;
        this.feedCards = cards;
      } else {
        this.feedTracks = this.feedTracks.concat(fresh);
        this.feedCards = this.feedCards.concat(cards);
      }
      this.rebuildFeedColumns();
      this.feedPage = 1;
      // 首批个性化之后允许触底继续用关键词分页追加，保证推荐可一直下滑。
      this.feedHasMore = true;
      this.feedEmptyStreak = 0;
    } catch (e) {
      // 个性化生成失败时回退到原关键词推荐，保证首页不空白。
      if (requestId === this.feedRequestId) {
        await this.fetchFeedPage('推荐', true);
      }
    }
  }

  // 拉取首页真实网易云推荐歌单；失败返回空数组，合集卡回退到本地切片。
  private async loadRecommendPlaylists(): Promise<NeteaseRecommendPlaylist[]> {
    try {
      const list = await fetchNeteaseRecommendPlaylists(this.settings, 12);
      this.recommendPlaylists = list;
      return list;
    } catch (e) {
      console.warn(`[NeteaseRec] load failed: ${(e as Error)?.message ?? e}`);
      return [];
    }
  }

  // 点击首页真实歌单卡：拉详情 -> 直接用歌曲 id 构造可播放歌单 -> 保存并打开详情。
  private async openOnlinePlaylist(playlistId: string): Promise<void> {
    if (this.openingOnlinePlaylist) {
      return;
    }
    this.openingOnlinePlaylist = true;
    promptAction.showToast({ message: '正在加载歌单…', duration: 1500 });
    try {
      const meta = await fetchExternalPlaylist(playlistId, 'netease');
      if (!meta.tracks || meta.tracks.length === 0) {
        promptAction.showToast({ message: '歌单为空或暂时无法读取', duration: 2000 });
        return;
      }
      const built = buildNeteaseDirectPlaylist(meta);
      const existingIdx = this.playlists.findIndex(
        (p: UserPlaylist) => p.originPlatform === 'netease' && p.originId === built.originId
      );
      if (existingIdx >= 0) {
        // 同一网易云歌单已导入：保留本地 id/创建时间，更新曲目与封面，避免重复。
        const old = this.playlists[existingIdx];
        built.id = old.id;
        built.createdAt = old.createdAt;
        built.favorite = old.favorite !== false;
        const next = this.playlists.slice();
        next[existingIdx] = built;
        this.playlists = next;
        StorageService.getInstance().savePlaylists(next);
        this.tempPlaylist = null;
        this.recordRecentPlaylist(built);
      } else {
        // 推荐页点开的在线歌单先以临时对象打开，不进入“我的歌单”；
        // 用户在详情页点收藏心形后才补录入库。
        built.favorite = false;
        this.tempPlaylist = built;
        this.recordRecentPlaylist(built);
      }
      this.setActivePlaylist(built.id);
    } catch (e) {
      console.error(`[NeteaseRec] open playlist failed: ${(e as Error)?.message ?? e}`);
      promptAction.showToast({ message: '歌单加载失败，请稍后重试', duration: 2000 });
    } finally {
      this.openingOnlinePlaylist = false;
    }
  }

  private togglePlaylistFavorite(pl: UserPlaylist): void {
    const existingIdx = this.playlists.findIndex((p: UserPlaylist) => p.id === pl.id);
    if (existingIdx >= 0) {
      // 已入库：切换收藏标记。
      const fav = pl.favorite === false;
      const next = this.playlists.map((p: UserPlaylist) => {
        if (p.id !== pl.id) {
          return p;
        }
        return {
          id: p.id,
          name: p.name,
          description: p.description,
          coverUrl: p.coverUrl,
          originPlatform: p.originPlatform,
          originId: p.originId,
          originUrl: p.originUrl,
          createdAt: p.createdAt,
          items: p.items,
          favorite: fav,
        };
      });
      this.playlists = next;
      StorageService.getInstance().savePlaylists(next);
      return;
    }
    // 未入库的临时在线歌单：点收藏即补录进“我的歌单”。
    const added: UserPlaylist = {
      id: pl.id,
      name: pl.name,
      description: pl.description,
      coverUrl: pl.coverUrl,
      originPlatform: pl.originPlatform,
      originId: pl.originId,
      originUrl: pl.originUrl,
      createdAt: pl.createdAt,
      items: pl.items,
      favorite: true,
    };
    this.playlists = [added, ...this.playlists];
    this.tempPlaylist = added;
    StorageService.getInstance().savePlaylists(this.playlists);
  }

  // 记录最近点开过的歌单快照（去重、置顶、最多 5 条）。
  private recordRecentPlaylist(pl: UserPlaylist): void {
    const entry: RecentPlaylistEntry = {
      id: pl.id,
      name: pl.name,
      coverUrl: pl.coverUrl,
      originPlatform: pl.originPlatform,
      originId: pl.originId,
      originUrl: pl.originUrl,
      visitedAt: Date.now(),
    };
    // 在线歌单按“平台 + 平台曲目 id”去重（本地 id 每次打开都重新生成）；本地歌单按 id。
    const sameEntry = (r: RecentPlaylistEntry): boolean => {
      if (pl.originId) {
        return r.originPlatform === pl.originPlatform && r.originId === pl.originId;
      }
      return r.id === pl.id;
    };
    let list = this.recentPlaylists.filter((r: RecentPlaylistEntry) => !sameEntry(r));
    list = [entry, ...list].slice(0, 5);
    this.recentPlaylists = list;
    StorageService.getInstance().saveRecentPlaylists(list);
  }

  private clearRecentPlaylists(): void {
    this.recentPlaylists = [];
    StorageService.getInstance().saveRecentPlaylists([]);
  }

  // 打开最近歌单：已入库直接进详情；在线临时歌单重新拉取；本地临时用缓存对象。
  private openRecentPlaylist(entry: RecentPlaylistEntry): void {
    const existing = this.playlists.find((p: UserPlaylist) => p.id === entry.id);
    if (existing) {
      this.setActivePlaylist(existing.id);
      return;
    }
    if (this.tempPlaylist && this.tempPlaylist.id === entry.id) {
      this.setActivePlaylist(this.tempPlaylist.id);
      return;
    }
    if (entry.originPlatform === 'netease' && entry.originId) {
      void this.openOnlinePlaylist(entry.originId);
    }
  }

  // 把曲目加入指定自建歌单（已存在则提示，不重复追加）。
  private addTrackToPlaylist(track: TrackItem, playlistId: string): void {
    const idx = this.playlists.findIndex((p: UserPlaylist) => p.id === playlistId);
    if (idx < 0) {
      promptAction.showToast({ message: '歌单不存在', duration: 1800 });
      return;
    }
    const target = this.playlists[idx];
    const already = target.items.some((r: PlaylistTrackRow) => r.track && r.track.id === track.id);
    if (already) {
      promptAction.showToast({ message: '已在该歌单中', duration: 1800 });
      return;
    }
    const row: PlaylistTrackRow = {
      rowId: `local_${Date.now()}_${track.id}`,
      rawTitle: track.title,
      rawArtist: track.artist,
      rawDurationMs: track.durationMs,
      matchStatus: 'matched',
      track,
    };
    const newItems = target.items.slice();
    newItems.push(row);
    const next = this.playlists.slice();
    next[idx] = {
      id: target.id,
      name: target.name,
      description: target.description,
      coverUrl: target.coverUrl,
      originPlatform: target.originPlatform,
      originId: target.originId,
      originUrl: target.originUrl,
      createdAt: target.createdAt,
      items: newItems,
      favorite: target.favorite,
    };
    this.playlists = next;
    StorageService.getInstance().savePlaylists(next);
    promptAction.showToast({ message: `已加入「${target.name}」`, duration: 1800 });
  }

  private buildTrackRow(track: TrackItem): PlaylistTrackRow {
    return {
      rowId: `local_${Date.now()}_${track.id}`,
      rawTitle: track.title,
      rawArtist: track.artist,
      rawDurationMs: track.durationMs,
      matchStatus: 'matched',
      track,
    };
  }

  // 批量加入“我喜欢”：已收藏的跳过，返回实际新增数量。
  private addTracksToFavorites(tracks: TrackItem[]): void {
    if (tracks.length === 0) {
      return;
    }
    const next = this.favorites.slice();
    const existing = new Set(next.map((f: TrackItem) => f.id));
    let added = 0;
    for (const t of tracks) {
      if (!existing.has(t.id)) {
        next.push(t);
        existing.add(t.id);
        added++;
      }
    }
    this.favorites = next;
    StorageService.getInstance().saveFavorites(next);
    if (this.activePlaylistId === 'virtual_fav') {
      this.refreshVirtualFavorites();
    }
    promptAction.showToast({ message: added > 0 ? `已收藏 ${added} 首` : '已在我喜欢中', duration: 1800 });
  }

  // 批量加入指定自建歌单：已存在的曲目去重跳过。
  private addTracksToPlaylist(tracks: TrackItem[], playlistId: string): void {
    const idx = this.playlists.findIndex((p: UserPlaylist) => p.id === playlistId);
    if (idx < 0) {
      promptAction.showToast({ message: '歌单不存在', duration: 1800 });
      return;
    }
    const target = this.playlists[idx];
    const existingIds = new Set(target.items.map((r: PlaylistTrackRow) => (r.track ? r.track.id : '')));
    const newRows: PlaylistTrackRow[] = [];
    for (const t of tracks) {
      if (!existingIds.has(t.id)) {
        newRows.push(this.buildTrackRow(t));
        existingIds.add(t.id);
      }
    }
    if (newRows.length === 0) {
      promptAction.showToast({ message: '已在该歌单中', duration: 1800 });
      return;
    }
    const newItems = target.items.slice();
    for (const row of newRows) {
      newItems.push(row);
    }
    const next = this.playlists.slice();
    next[idx] = {
      id: target.id,
      name: target.name,
      description: target.description,
      coverUrl: target.coverUrl,
      originPlatform: target.originPlatform,
      originId: target.originId,
      originUrl: target.originUrl,
      createdAt: target.createdAt,
      items: newItems,
      favorite: target.favorite,
    };
    this.playlists = next;
    StorageService.getInstance().savePlaylists(next);
    promptAction.showToast({ message: `已加入「${target.name}」（${newRows.length} 首）`, duration: 1800 });
  }

  // 打开“加入歌单”选择弹层：支持单曲或批量曲目。
  private openAddToPlaylistSheet(tracks: TrackItem[]): void {
    if (tracks.length === 0) {
      return;
    }
    this.addToPlaylistTracks = tracks.slice();
    this.addToPlaylistVisible = true;
  }

  private closeAddToPlaylistSheet(): void {
    this.addToPlaylistVisible = false;
    this.addToPlaylistTracks = [];
  }

  // 仅本地自建歌单可作为落盘目标。
  private localPlaylists(): UserPlaylist[] {
    return this.playlists.filter((p: UserPlaylist) => p.originPlatform === 'local');
  }

  // 按卡片高度权重贪心分到左右两列，还原安卓错落瀑布流。
  private rebuildFeedColumns(): void {
    const left: FeedCard[] = [];
    const right: FeedCard[] = [];
    let leftWeight = 0;
    let rightWeight = 0;
    for (const card of this.feedCards) {
      const w = card.kind === 'trio' ? 1.15
        : card.kind === 'collection' ? 1.25
          : card.aspect === 1 ? 1.2 : 1.0;
      if (leftWeight <= rightWeight) {
        left.push(card);
        leftWeight += w;
      } else {
        right.push(card);
        rightWeight += w;
      }
    }
    this.feedLeft = left;
    this.feedRight = right;
  }

  // 标题规范化：去掉括号内容与常见分隔符，用于同名聚类。
  private normalizeTitle(title: string): string {
    return (title || '')
      .replace(/[（(【\[][^）)】\]]*[）)】\]]/g, '')
      .replace(/[\s·_\-.,!！?？·]/g, '')
      .toLowerCase();
  }

  // 取主歌手（多人合唱取第一段），归一化用于同源比对。
  private mainArtist(artist: string): string {
    return (artist || '').split(/[/、,，]/)[0].trim().toLowerCase();
  }

  // 启发式判定标题是否为原版（无现场/翻唱/伴奏/各乐器或曲风版本后缀）。
  private isNonCoverTitle(title: string): boolean {
    const t = (title || '').trim();
    if (!t) {
      return false;
    }
    const lower = t.toLowerCase();
    const versionKeywords = [
      'live', '现场', '演唱会', '翻唱', 'cover', '伴奏', '纯音乐', 'instrumental',
      'remix', 'dj', '男声', '女声', '男生', '女生', '合唱', '齐唱', '钢琴', '吉他',
      '古筝', '弦乐', '古风', '民谣', '摇滚', '电子', '说唱', '戏曲', '改编', '铃声',
      '加速', '慢速', 'demo', '重制', '发烧', '串烧', '哼唱', '口哨', '搞笑', '方言',
      '童谣', '儿歌', '动画', '主题曲', '片尾曲', '插曲', '纯享', '慢板', '轻快版',
      '国语版', '粤语版', '英文版', '中文版', '伴奏版', '独奏', '原唱',
      '古诗', '儿童', '少儿', '课本', '教材', '朗诵', '诵读', '改编版',
      '粤语', '国语', '英语', '日语', '韩语', '闽南语', '台语'
    ];
    for (const kw of versionKeywords) {
      if (lower.includes(kw)) {
        return false;
      }
    }
    // 括号内标注“××版”（原版除外）也视为改编版本。
    const segments = t.match(/[（(【\[][^）)】\]]*[）)】\]]/g) ?? [];
    for (const seg of segments) {
      if (seg.includes('版') && !seg.includes('原版')) {
        return false;
      }
    }
    return true;
  }

  // 同名聚类统计主歌手频次，取每组最高频歌手作为“原唱候选”。
  // 公益音源未返回原唱字段，原唱条目通常在结果中出现次数最多，以此近似；
  // 同组仅 1 条（孤本/无关结果）不足以判定原唱，不予标记。
  private computeOriginalArtists(items: TrackItem[]): Map<string, OriginalArtist> {
    const groups = new Map<string, Map<string, number>>();
    for (const it of items) {
      const key = this.normalizeTitle(it.title);
      const ar = this.mainArtist(it.artist);
      if (!key || !ar) {
        continue;
      }
      let bucket = groups.get(key);
      if (!bucket) {
        bucket = new Map<string, number>();
        groups.set(key, bucket);
      }
      bucket.set(ar, (bucket.get(ar) ?? 0) + 1);
    }
    const result = new Map<string, OriginalArtist>();
    groups.forEach((bucket, key) => {
      let best = '';
      let bestN = 0;
      bucket.forEach((n, ar) => {
        if (n > bestN) {
          bestN = n;
          best = ar;
        }
      });
      if (bestN >= 2) {
        result.set(key, { artist: best, count: bestN });
      }
    });
    return result;
  }

  // 原唱标签：标题非翻唱版本，且主歌手与同名聚类的最高频（原唱候选）一致。
  private showOriginalBadge(track: TrackItem): boolean {
    if (!this.isNonCoverTitle(track.title)) {
      return false;
    }
    const key = this.normalizeTitle(track.title);
    const orig = this.originalArtists.get(key);
    return !!orig && this.mainArtist(track.artist) === orig.artist;
  }

  // 按音源分桶后轮询交错，避免单一源（如 MSCD）把其他源结果压到底部。
  private interleaveBySource(items: TrackItem[]): TrackItem[] {
    const buckets = new Map<string, TrackItem[]>();
    for (const it of items) {
      const k = it.pluginId || 'builtin_mscd';
      let bucket = buckets.get(k);
      if (!bucket) {
        bucket = [];
        buckets.set(k, bucket);
      }
      bucket.push(it);
    }
    const lists = Array.from(buckets.values());
    const out: TrackItem[] = [];
    let pushed = true;
    while (pushed) {
      pushed = false;
      for (const list of lists) {
        const head = list.shift();
        if (head) {
          out.push(head);
          pushed = true;
        }
      }
    }
    return out;
  }

  // 稳定排序：原版候选置顶（桶内按音源交错），其余版本在后。
  private sortOriginalFirst(items: TrackItem[]): TrackItem[] {
    const originals: TrackItem[] = [];
    const others: TrackItem[] = [];
    for (const it of items) {
      if (this.isNonCoverTitle(it.title)) {
        originals.push(it);
      } else {
        others.push(it);
      }
    }
    return this.interleaveBySource(originals).concat(this.interleaveBySource(others));
  }

  // 把同名同歌手、仅音源不同的结果合并为一条，保留首次出现顺序。
  private mergeSearchGroups(items: TrackItem[]): SearchGroup[] {
    const order: string[] = [];
    const map = new Map<string, SearchGroup>();
    for (const it of items) {
      const key = this.normalizeTitle(it.title) + '|' + this.mainArtist(it.artist);
      if (key === '|') {
        continue;
      }
      let group = map.get(key);
      if (!group) {
        group = {
          key: key,
          title: it.title,
          artist: it.artist,
          coverUrl: it.coverUrl,
          sources: [],
          primary: it,
        };
        map.set(key, group);
        order.push(key);
      }
      group.sources.push(it);
      if (!group.coverUrl && it.coverUrl) {
        group.coverUrl = it.coverUrl;
      }
    }
    return order.map((k) => map.get(k) as SearchGroup);
  }

  // 搜索结果副标题：歌手 + 音源名；多音源时列出音源并标注数量。
  private searchGroupSubtitle(group: SearchGroup): string {
    const labels = Array.from(new Set(group.sources.map((s: TrackItem) => pluginSourceLabel(s.pluginId))));
    if (group.sources.length > 1) {
      return `${group.artist} · ${labels.join('/')} · ${group.sources.length}个音源`;
    }
    return `${group.artist} · ${labels[0] ?? ''}`;
  }

  // 点击搜索结果：单音源直接播放；多音源打开底部音源选择弹层。
  private onSearchGroupTap(group: SearchGroup): void {
    if (group.sources.length <= 1) {
      this.playTrackKeepQueue(group.primary);
      this.setFullPlayerVisible(true);
      return;
    }
    this.sourcePickerGroup = group;
    this.sourcePickerSources = group.sources.slice();
    this.sourcePickerVisible = true;
  }

  // 弹层内选定某个音源后播放。
  private pickSource(src: TrackItem): void {
    this.sourcePickerVisible = false;
    this.sourcePickerSources = [];
    this.playTrackKeepQueue(src);
    this.setFullPlayerVisible(true);
  }

  private async runSearch(): Promise<void> {
    const q = this.searchQuery.trim();
    if (!q) {
      return;
    }
    this.addSearchHistory(q);
    this.searching = true;
    this.searchPage = 0;
    this.searchHasMore = true;
    try {
      const result = await PluginManager.getInstance().searchAll(q, this.settings, SEARCH_PAGE_SIZE, 1);
      this.originalArtists = this.computeOriginalArtists(result.items);
      this.searchResults = this.sortOriginalFirst(result.items);
      this.searchGroups = this.mergeSearchGroups(this.searchResults);
      this.searchHasMore = result.hasMore;
    } catch {
      this.searchResults = [];
      this.searchGroups = [];
      this.searchHasMore = false;
    } finally {
      this.searching = false;
    }
  }

  // 滚动到底加载下一页；按歌曲 id 去重，避免网易云 offset 边界重复。
  private async loadMoreSearch(): Promise<void> {
    const q = this.searchQuery.trim();
    if (!q || this.searching || this.searchLoadingMore || !this.searchHasMore) {
      return;
    }
    this.searchLoadingMore = true;
    const nextPage = this.searchPage + 1;
    try {
      const result = await PluginManager.getInstance().searchAll(
        q,
        this.settings,
        SEARCH_PAGE_SIZE,
        nextPage
      );
      const items = result.items;
      const existing = new Set<string>(this.searchResults.map((t) => t.id));
      const merged = this.searchResults.slice();
      for (let i = 0; i < items.length; i++) {
        if (!existing.has(items[i].id)) {
          merged.push(items[i]);
          existing.add(items[i].id);
        }
      }
      this.originalArtists = this.computeOriginalArtists(merged);
      this.searchResults = this.sortOriginalFirst(merged);
      this.searchGroups = this.mergeSearchGroups(this.searchResults);
      this.searchPage = nextPage;
      this.searchHasMore = result.hasMore;
    } catch {
      // 保留已加载结果，下次触底可重试。
    } finally {
      this.searchLoadingMore = false;
    }
  }

  private addSearchHistory(q: string): void {
    const next = [q, ...this.searchHistory.filter((h) => h !== q)].slice(0, 15);
    this.searchHistory = next;
    StorageService.getInstance().saveSearchHistory(next);
  }

  private clearSearchHistory(): void {
    this.searchHistory = [];
    StorageService.getInstance().saveSearchHistory([]);
  }

  private playTrack(track: TrackItem, list?: TrackItem[]): void {
    void AudioPlayerService.getInstance().playTrack(track, this.settings, list);
  }

  // 搜索结果点歌：保留当前歌单队列，仅把所选歌曲插入当前曲目之后，不整表替换队列。
  private playTrackKeepQueue(track: TrackItem): void {
    void AudioPlayerService.getInstance().playTrackKeepQueue(track, this.settings);
  }

  // 关闭跟随用单一 themeId；开启跟随则按系统深浅取 lightThemeId/darkThemeId。
  private applyTheme(): void {
    const id = effectiveThemeId(
      this.settings.themeId,
      this.settings.followSystemDark,
      this.systemDark,
      this.settings.lightThemeId,
      this.settings.darkThemeId
    );
    this.theme = getThemeById(id);
    WindowInsets.setBarContentColor(this.theme.isDark);
  }

  private onSystemDarkChange(): void {
    if (!this.settings.followSystemDark) {
      return;
    }
    const id = effectiveThemeId(
      this.settings.themeId,
      true,
      this.systemDark,
      this.settings.lightThemeId,
      this.settings.darkThemeId
    );
    if (id !== this.settings.themeId) {
      const next: AppSettings = {
        themeId: id,
        followSystemDark: this.settings.followSystemDark,
        lightThemeId: this.settings.lightThemeId,
        darkThemeId: this.settings.darkThemeId,
        repeatMode: this.settings.repeatMode,
        mscdSiteUrl: this.settings.mscdSiteUrl,
        mscdMetingBaseUrl: this.settings.mscdMetingBaseUrl,
        mscdNeteaseBaseUrl: this.settings.mscdNeteaseBaseUrl,
        mscdQuality: this.settings.mscdQuality,
        asrApiKey: this.settings.asrApiKey,
        asrBaseUrl: this.settings.asrBaseUrl,
        asrModel: this.settings.asrModel,
        asrProvider: this.settings.asrProvider,
        translateProvider: this.settings.translateProvider,
        translateApiKey: this.settings.translateApiKey,
        translateBaseUrl: this.settings.translateBaseUrl,
        translateModel: this.settings.translateModel,
        subtitleDisplayMode: this.settings.subtitleDisplayMode,
        playbackRate: this.settings.playbackRate,
        autoCheckUpdate: this.settings.autoCheckUpdate,
        podcastIndexApiKey: this.settings.podcastIndexApiKey,
        podcastIndexApiSecret: this.settings.podcastIndexApiSecret,
      };
      this.saveSettings(next);
    } else {
      this.applyTheme();
    }
  }

  private saveSettings(next: AppSettings): void {
    this.settings = next;
    this.applyTheme();
    StorageService.getInstance().saveSettings(next);
    AudioPlayerService.getInstance().setRepeatMode(next.repeatMode);
    AudioPlayerService.getInstance().setPlaybackRate(next.playbackRate);
  }

  private isFavoriteTrack(track: TrackItem | null): boolean {
    if (!track) {
      return false;
    }
    for (let i = 0; i < this.favorites.length; i++) {
      if (this.favorites[i].id === track.id) {
        return true;
      }
    }
    return false;
  }

  // 返回翻转后是否为“已收藏”，供系统播控回调回传 AVSession 心形状态。
  private toggleFavoriteTrack(track: TrackItem): boolean {
    const exists = this.isFavoriteTrack(track);
    const next = exists
      ? this.favorites.filter((f) => f.id !== track.id)
      : [track].concat(this.favorites);
    this.favorites = next;
    StorageService.getInstance().saveFavorites(next);
    // 正在查看“我喜欢”虚拟列表时就地刷新，取消收藏后该行立即移除。
    if (this.activePlaylistId === 'virtual_fav') {
      this.refreshVirtualFavorites();
    }
    // 若操作的是当前播放曲，同步系统播控心形（App 内按钮与控制中心保持一致）。
    if (this.currentTrack && this.currentTrack.id === track.id) {
      AudioPlayerService.getInstance().setCurrentFavorite(!exists);
    }
    return !exists;
  }

  private toggleFavoriteCurrent(): void {
    if (!this.currentTrack) {
      return;
    }
    this.toggleFavoriteTrack(this.currentTrack);
  }

  private refreshVirtualFavorites(): void {
    const tracks = this.favorites;
    if (tracks.length === 0) {
      this.setActivePlaylist('');
      promptAction.showToast({ message: '已取消收藏', duration: 1500 });
      return;
    }
    const createdAt = this.virtualPlaylist ? this.virtualPlaylist.createdAt : Date.now();
    this.virtualPlaylist = this.buildVirtualPlaylist(
      'fav',
      '我喜欢的音乐',
      `${tracks.length} 首`,
      tracks[0].coverUrl,
      tracks,
      createdAt
    );
  }

  private cycleRepeatMode(): void {
    const order: RepeatMode[] = ['queue', 'track', 'shuffle'];
    const idx = order.indexOf(this.settings.repeatMode);
    const nextMode = order[(idx + 1) % order.length];
    this.saveSettings({
      themeId: this.settings.themeId,
      followSystemDark: this.settings.followSystemDark,
      lightThemeId: this.settings.lightThemeId,
      darkThemeId: this.settings.darkThemeId,
      repeatMode: nextMode,
      mscdSiteUrl: this.settings.mscdSiteUrl,
      mscdMetingBaseUrl: this.settings.mscdMetingBaseUrl,
      mscdNeteaseBaseUrl: this.settings.mscdNeteaseBaseUrl,
      mscdQuality: this.settings.mscdQuality,
      asrApiKey: this.settings.asrApiKey,
      asrBaseUrl: this.settings.asrBaseUrl,
      asrModel: this.settings.asrModel,
      asrProvider: this.settings.asrProvider,
      translateProvider: this.settings.translateProvider,
      translateApiKey: this.settings.translateApiKey,
      translateBaseUrl: this.settings.translateBaseUrl,
      translateModel: this.settings.translateModel,
      subtitleDisplayMode: this.settings.subtitleDisplayMode,
      playbackRate: this.settings.playbackRate,
      autoCheckUpdate: this.settings.autoCheckUpdate,
      podcastIndexApiKey: this.settings.podcastIndexApiKey,
      podcastIndexApiSecret: this.settings.podcastIndexApiSecret,
    });
  }

  private cyclePlaybackRate(): void {
    const rates: number[] = [0.75, 1.0, 1.25, 1.5, 2.0];
    const idx = rates.indexOf(this.settings.playbackRate);
    const nextRate = rates[(idx + 1) % rates.length];
    this.saveSettings({
      themeId: this.settings.themeId,
      followSystemDark: this.settings.followSystemDark,
      lightThemeId: this.settings.lightThemeId,
      darkThemeId: this.settings.darkThemeId,
      repeatMode: this.settings.repeatMode,
      mscdSiteUrl: this.settings.mscdSiteUrl,
      mscdMetingBaseUrl: this.settings.mscdMetingBaseUrl,
      mscdNeteaseBaseUrl: this.settings.mscdNeteaseBaseUrl,
      mscdQuality: this.settings.mscdQuality,
      asrApiKey: this.settings.asrApiKey,
      asrBaseUrl: this.settings.asrBaseUrl,
      asrModel: this.settings.asrModel,
      asrProvider: this.settings.asrProvider,
      translateProvider: this.settings.translateProvider,
      translateApiKey: this.settings.translateApiKey,
      translateBaseUrl: this.settings.translateBaseUrl,
      translateModel: this.settings.translateModel,
      subtitleDisplayMode: this.settings.subtitleDisplayMode,
      playbackRate: nextRate,
      autoCheckUpdate: this.settings.autoCheckUpdate,
      podcastIndexApiKey: this.settings.podcastIndexApiKey,
      podcastIndexApiSecret: this.settings.podcastIndexApiSecret,
    });
  }

  private async translateCurrentPodcast(manual: boolean = false): Promise<void> {
    const track = this.currentTrack;
    if (!track || track.pluginId !== 'builtin_podcast' || this.translatingPodcast) {
      return;
    }
    // 自动触发：已有字幕不重复生成；同一首失败后不自动重试，等用户手动点重试。
    if (!manual) {
      if (this.bilingualSubtitles.length > 0) {
        return;
      }
      if (this.autoTriedPodcastId === track.id && this.translateError.length > 0) {
        return;
      }
    }
    this.autoTriedPodcastId = track.id;
    this.translatingPodcast = true;
    this.translateError = '';
    this.translateStatus = '正在准备双语字幕...';
    try {
      const lines = await generatePodcastBilingualSubtitles(
        track,
        this.settings,
        (msg: string) => {
          this.translateStatus = msg;
        }
      );
      if (!lines || lines.length === 0) {
        this.translateError = '未能生成字幕：节目简介为空且无可用字幕源，可稍后重试。';
      } else {
        this.bilingualSubtitles = lines;
        StorageService.getInstance().saveTranscript(track.id, lines);
      }
    } catch {
      this.translateError = '字幕生成失败：网络或翻译服务暂时不可用，可点击重试。';
    } finally {
      this.translatingPodcast = false;
      this.translateStatus = '';
    }
  }

  // Groq Whisper 整集转写：下载音频→识别时间轴→翻译→按集缓存。
  private async transcribeCurrentPodcast(): Promise<void> {
    const track = this.currentTrack;
    if (!track || track.pluginId !== 'builtin_podcast' || this.asrBusy) {
      return;
    }
    const apiKey = (this.settings.asrApiKey || '').trim();
    if (!apiKey) {
      this.asrError = '请先在「设置 → 语音转写」选择服务商并填写 API Key';
      return;
    }

    this.asrBusy = true;
    this.asrError = '';
    this.asrStatus = '正在准备音频...';
    const targetId = track.id;
    try {
      const lines = await transcribePodcastAudio(track, this.settings, (msg: string) => {
        this.asrStatus = msg;
      });
      // 转写期间用户可能切歌：仅当仍是当前曲目时覆盖界面并写缓存。
      if (this.currentTrack?.id === targetId) {
        this.bilingualSubtitles = lines;
        StorageService.getInstance().saveTranscript(targetId, lines);
      }
    } catch (e) {
      if (this.currentTrack?.id === targetId) {
        this.asrError = e instanceof Error ? e.message : 'AI 转写失败，请稍后重试';
      }
    } finally {
      this.asrBusy = false;
      this.asrStatus = '';
    }
  }

  private getActivePlaylist(): UserPlaylist | null {
    if (!this.activePlaylistId) {
      return null;
    }
    if (this.activePlaylistId.startsWith('virtual_')) {
      return this.virtualPlaylist;
    }
    if (this.tempPlaylist && this.tempPlaylist.id === this.activePlaylistId) {
      return this.tempPlaylist;
    }
    for (let i = 0; i < this.playlists.length; i++) {
      if (this.playlists[i].id === this.activePlaylistId) {
        return this.playlists[i];
      }
    }
    return null;
  }

  private runAnim(duration: number, action: () => void): void {
    animateTo({ duration, curve: Curve.EaseOut }, action);
  }

  // 官方沉浸液态玻璃：ULTRA_THIN 强透明档位 + 低透明度染色，保留后方轮廓与镜面光感。
  private dockGlassMaterial(): uiMaterial.ImmersiveMaterial {
    return new uiMaterial.ImmersiveMaterial({
      style: uiMaterial.ImmersiveStyle.ULTRA_THIN,
      materialColor: withAlpha(this.theme.surface, this.theme.isDark ? 0.16 : 0.10),
      colorInvert: false,
      applyShadow: false,
      interactive: true,
      lightEffect: { color: '#FFFFFF' },
    });
  }

  // —— 内容区自绘透明玻璃片（官方沉浸材料在普通组件作用域内不生效，以下为统一兜底视觉）——
  // 玻璃底色染色：浅色略提不透明保证文字可读，深色压深保证对比。
  private glassTintColor(): string {
    return withAlpha(this.theme.surface, this.theme.isDark ? 0.30 : 0.40);
  }
  // 轻微折射模糊半径：对齐旧版底部 Dock 的柔化强度，保证文字可读。
  private glassBlurRadius(): number {
    return 14;
  }
  // 顶部镜面高光：由上到下的白色反光渐变，模拟玻璃上缘折射。
  private glassHighlight(): Array<[ResourceColor, number]> {
    const top = this.theme.isDark ? 0.16 : 0.30;
    const mid = this.theme.isDark ? 0.05 : 0.09;
    return [
      [withAlpha('#FFFFFF', top), 0.0],
      [withAlpha('#FFFFFF', mid), 0.5],
      [withAlpha('#FFFFFF', 0.0), 1.0],
    ];
  }
  // 玻璃细亮边：浅色提亮反光，深色弱描边。
  private glassBorderColor(): string {
    return withAlpha('#FFFFFF', this.theme.isDark ? 0.08 : 0.40);
  }

  // 推荐瀑布流卡片：比 Dock 略高的染色，保证文字在滚动穿透时仍清晰。
  private feedCardMaterial(): uiMaterial.ImmersiveMaterial {
    return new uiMaterial.ImmersiveMaterial({
      style: uiMaterial.ImmersiveStyle.THIN,
      materialColor: withAlpha(this.theme.surface, this.theme.isDark ? 0.26 : 0.34),
      colorInvert: false,
      applyShadow: false,
      interactive: true,
      lightEffect: { color: '#FFFFFF' },
    });
  }

  // 滚动中：模糊归零、底色加深为近实色（保证内容不花）；静止时恢复液态玻璃参数。
  private cardBlurRadius(): number {
    return this.feedScrolling ? 0 : 20;
  }

  private cardBgAlpha(): number {
    if (this.feedScrolling) {
      return this.theme.isDark ? 0.88 : 0.95;
    }
    return this.theme.isDark ? 0.24 : 0.38;
  }

  // 全局背景线条纹路：静态绘制一次，不随滚动/动画重绘，避免增加合成开销（#36）。
  private bgPatternSettings: RenderingContextSettings = new RenderingContextSettings(true);
  private bgPatternCtx: CanvasRenderingContext2D = new CanvasRenderingContext2D(this.bgPatternSettings);
  private bgW: number = 0;
  private bgH: number = 0;

  private drawWaveBars(ctx: CanvasRenderingContext2D, x: number, yCenter: number,
    heights: number[], gap: number, lineWidth: number, alpha: number): void {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = this.theme.primary;
    ctx.lineWidth = lineWidth;
    const step: number = gap + lineWidth;
    for (let i = 0; i < heights.length; i++) {
      const x0: number = x + i * step;
      ctx.beginPath();
      ctx.moveTo(x0, yCenter - heights[i] / 2);
      ctx.lineTo(x0, yCenter + heights[i] / 2);
      ctx.stroke();
    }
  }

  private drawBackgroundPattern(): void {
    const ctx: CanvasRenderingContext2D = this.bgPatternCtx;
    const w: number = this.bgW;
    const h: number = this.bgH;
    if (w <= 0 || h <= 0) {
      return;
    }
    ctx.clearRect(0, 0, w, h);
    const dark: boolean = this.theme.isDark;
    const baseA: number = dark ? 0.22 : 0.16;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 右上角：黑胶/声波扩散同心弧，圆心在屏外，只露左下一段。
    const cx1: number = w * 1.12;
    const cy1: number = -h * 0.03;
    const r1: number[] = [118, 158, 198, 238, 278];
    for (let i = 0; i < r1.length; i++) {
      ctx.globalAlpha = baseA * (1 - i * 0.14);
      ctx.strokeStyle = this.theme.primary;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(cx1, cy1, r1[i], 0, Math.PI * 2);
      ctx.stroke();
    }

    // 左下角：更大、更淡的同心弧。
    const cx2: number = -w * 0.24;
    const cy2: number = h * 1.05;
    const r2: number[] = [150, 205, 260];
    for (let i = 0; i < r2.length; i++) {
      ctx.globalAlpha = baseA * 0.72 * (1 - i * 0.18);
      ctx.strokeStyle = this.theme.primary;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(cx2, cy2, r2[i], 0, Math.PI * 2);
      ctx.stroke();
    }

    // 左侧中部声波柱（与页面左右边距 28 对齐）。
    this.drawWaveBars(ctx, 28, h * 0.42, [12, 22, 34, 20, 10], 7, 3, baseA * 1.05);
    // 右侧偏下声波柱，右缘对齐 28。
    const rightHeights: number[] = [10, 20, 32, 18, 9];
    const totalW: number = rightHeights.length * 3 + (rightHeights.length - 1) * 7;
    this.drawWaveBars(ctx, w - 28 - totalW, h * 0.70, rightHeights, 7, 3, baseA * 0.85);

    ctx.globalAlpha = 1;

    // 顶部搜索框+分类悬浮区：把纹路平滑擦除，避免弧线透过半透明搜索框形成斜穿线。
    const headerH: number = this.safeTopVp + 128;
    const fadeH: number = 48;
    const fadeEnd: number = headerH + fadeH;
    const stop: number = headerH / fadeEnd;
    const mask: CanvasGradient = ctx.createLinearGradient(0, 0, 0, fadeEnd);
    mask.addColorStop(0, 'rgba(0,0,0,1)');
    mask.addColorStop(stop, 'rgba(0,0,0,1)');
    mask.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, w, fadeEnd);
    ctx.globalCompositeOperation = 'source-over';
  }

  @Builder
  backgroundPatternLayer() {
    Canvas(this.bgPatternCtx)
      .width('100%')
      .height('100%')
      .hitTestBehavior(HitTestMode.None)
      // 换主题色/深浅色/安全区就绪时重建并重新绘制。
      .key(`${this.theme.primary}_${this.theme.isDark ? 1 : 0}_${this.safeTopVp}`)
      .onAreaChange((_oldArea: Area, newArea: Area) => {
        this.bgW = newArea.width as number;
        this.bgH = newArea.height as number;
        this.drawBackgroundPattern();
      })
      .onReady(() => this.drawBackgroundPattern())
  }

  @Builder
  feedCardView(card: FeedCard) {
    if (card.kind === 'trio') {
      Column({ space: 10 }) {
        Column({ space: 2 }) {
          Text(card.title)
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          Text(card.subtitle)
            .fontSize(10.5)
            .fontColor(this.theme.textMuted)
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)

        Column({ space: 4 }) {
          ForEach(card.tracks, (t: TrackItem) => {
            Row({ space: 8 }) {
              Image(t.coverUrl)
                .width(38)
                .height(38)
                .borderRadius(10)
                .backgroundColor(this.theme.surfaceSoft)
                .objectFit(ImageFit.Cover)
              Column({ space: 1 }) {
                Text(t.title)
                  .fontSize(12.5)
                  .fontWeight(FontWeight.Medium)
                  .fontColor(this.theme.textPrimary)
                  .maxLines(1)
                  .textOverflow({ overflow: TextOverflow.Ellipsis })
                Text(t.artist)
                  .fontSize(10.5)
                  .fontColor(this.theme.textSecondary)
                  .maxLines(1)
                  .textOverflow({ overflow: TextOverflow.Ellipsis })
              }
              .layoutWeight(1)
              .alignItems(HorizontalAlign.Start)
            }
            .width('100%')
            .padding(2)
            .borderRadius(10)
            .onClick(() => {
              this.playTrack(t, card.tracks);
              this.setFullPlayerVisible(true);
            })
          }, (t: TrackItem) => t.id)
        }
        .width('100%')
      }
      .width('100%')
      .padding(12)
      .borderRadius(this.theme.radiusCard)
      .clip(true)
      .systemMaterial(this.feedCardMaterial())
      .backdropBlur(this.cardBlurRadius())
      .backgroundColor(withAlpha(this.theme.surface, this.cardBgAlpha()))
      .border({ width: 1, color: withAlpha('#FFFFFF', this.theme.isDark ? 0.10 : 0.62) })
      .shadow({
        radius: 14,
        color: withAlpha('#2A1B5E', this.theme.isDark ? 0.40 : 0.10),
        offsetX: 0,
        offsetY: 6,
      })
    } else if (card.kind === 'collection') {
      Column({ space: 0 }) {
        Stack({ alignContent: Alignment.TopStart }) {
          if (card.coverUrl.length > 0) {
            Image(card.coverUrl)
              .width('100%')
              .height('100%')
              .objectFit(ImageFit.Cover)
          } else {
            Column() {
              AppIcon({ iconResource: $r('app.media.ic_playlist'), iconSize: 34, iconColor: this.theme.textOnPrimary })
            }
            .width('100%')
            .height('100%')
            .justifyContent(FlexAlign.Center)
            .backgroundColor(this.theme.primary)
          }

          // 右下播放钮：Stack 高度已由 aspectRatio 确定，Column 撑满不会再反向撑高父级。
          Column() {
            Blank()
            Row() {
              AppIcon({ iconResource: $r('app.media.ic_play'), iconSize: 14, iconColor: '#FFFFFF' })
            }
            .width(30)
            .height(30)
            .borderRadius(15)
            .justifyContent(FlexAlign.Center)
            .backgroundColor('#59000000')
            .margin(10)
          }
          .width('100%')
          .height('100%')
          .alignItems(HorizontalAlign.End)

          Text(card.badge)
            .fontSize(10)
            .fontWeight(FontWeight.Bold)
            .fontColor('#FFFFFF')
            .padding({ left: 8, right: 8, top: 3, bottom: 3 })
            .borderRadius(8)
            .backgroundColor(this.theme.primary)
            .margin(10)
        }
        .width('100%')
        .aspectRatio(1.08)
        .clip(true)

        Column({ space: 5 }) {
          Text(card.title)
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          Text(card.subtitle)
            .fontSize(11.5)
            .fontColor(this.theme.textSecondary)
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          Row() {
            Text(card.playsLabel)
              .fontSize(10.5)
              .fontWeight(FontWeight.Medium)
              .fontColor(this.theme.textSecondary)
              .padding({ left: 8, right: 8, top: 3, bottom: 3 })
              .borderRadius(8)
              .backgroundColor(this.theme.surfaceSoft)
              .maxLines(1)
            Blank()
            Row({ space: 3 }) {
              AppIcon({ iconResource: $r('app.media.ic_playlist'), iconSize: 11, iconColor: this.theme.primary })
              Text(`${card.realTrackCount ?? card.tracks.length}首`)
                .fontSize(10.5)
                .fontColor(this.theme.textMuted)
            }
          }
          .width('100%')
          .margin({ top: 2 })
        }
        .width('100%')
        .padding(11)
        .alignItems(HorizontalAlign.Start)
      }
      .width('100%')
      .borderRadius(this.theme.radiusCard)
      .clip(true)
      .systemMaterial(this.feedCardMaterial())
      .backdropBlur(this.cardBlurRadius())
      .backgroundColor(withAlpha(this.theme.surface, this.cardBgAlpha()))
      .border({ width: 1, color: withAlpha('#FFFFFF', this.theme.isDark ? 0.10 : 0.62) })
      .shadow({
        radius: 14,
        color: withAlpha('#2A1B5E', this.theme.isDark ? 0.40 : 0.10),
        offsetX: 0,
        offsetY: 6,
      })
      .onClick(() => {
        if (card.realPlaylistId) {
          void this.openOnlinePlaylist(card.realPlaylistId);
          return;
        }
        const first = card.tracks[0];
        if (first) {
          this.playTrack(first, card.tracks);
          this.setFullPlayerVisible(true);
        }
      })
    } else {
      Column({ space: 8 }) {
        Stack({ alignContent: Alignment.BottomEnd }) {
          if (card.coverUrl.length > 0) {
            Image(card.coverUrl)
              .width('100%')
              .aspectRatio(card.aspect === 1 ? 1.14 : 0.96)
              .borderRadius(16)
              .objectFit(ImageFit.Cover)
          } else {
            Column() {
              AppIcon({ iconResource: $r('app.media.ic_music_note'), iconSize: 32, iconColor: this.theme.textOnPrimary })
            }
            .width('100%')
            .aspectRatio(card.aspect === 1 ? 1.14 : 0.96)
            .borderRadius(16)
            .justifyContent(FlexAlign.Center)
            .backgroundColor(this.theme.primary)
          }
          Row() {
            AppIcon({ iconResource: $r('app.media.ic_play'), iconSize: 16, iconColor: '#FFFFFF' })
          }
          .width(34)
          .height(34)
          .borderRadius(17)
          .justifyContent(FlexAlign.Center)
          .backgroundColor('#59000000')
          .margin(10)
        }
        .width('100%')

        Column({ space: 3 }) {
          Text(card.title)
            .fontSize(13.5)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          Text(card.subtitle)
            .fontSize(11.5)
            .fontColor(this.theme.textSecondary)
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          Row() {
            Text(card.tracks.length > 0 ? card.tracks[0].artist : '')
              .fontSize(10.5)
              .fontWeight(FontWeight.Medium)
              .fontColor(this.theme.textSecondary)
              .padding({ left: 8, right: 8, top: 3, bottom: 3 })
              .borderRadius(8)
              .backgroundColor(this.theme.surfaceSoft)
              .layoutWeight(1)
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
            Row({ space: 3 }) {
              AppIcon({ iconResource: $r('app.media.ic_heart_outline'), iconSize: 12, iconColor: this.theme.textMuted })
              Text(card.likesLabel)
                .fontSize(10.5)
                .fontColor(this.theme.textMuted)
            }
            .margin({ left: 6 })
          }
          .width('100%')
          .margin({ top: 2 })
        }
        .width('100%')
        .alignItems(HorizontalAlign.Start)
      }
      .width('100%')
      .padding(10)
      .borderRadius(18)
      .clip(true)
      .systemMaterial(this.feedCardMaterial())
      .backdropBlur(this.cardBlurRadius())
      .backgroundColor(withAlpha(this.theme.surface, this.cardBgAlpha()))
      .border({ width: 1, color: withAlpha('#FFFFFF', this.theme.isDark ? 0.10 : 0.62) })
      .shadow({
        radius: 14,
        color: withAlpha('#2A1B5E', this.theme.isDark ? 0.40 : 0.10),
        offsetX: 0,
        offsetY: 6,
      })
      .onClick(() => {
        const first = card.tracks[0];
        if (first) {
          this.playTrack(first, this.feedTracks);
          this.setFullPlayerVisible(true);
        }
      })
    }
  }

  private switchTab(tab: 'home' | 'podcast' | 'mine'): void {
    this.topScrolled = false;
    this.searchMode = false;
    this.rootTab = tab;
  }

  private onContentScroll(y: number): void {
    if (y !== 0) {
      this.topScrolled = true;
    }
  }

  private onContentReachStart(): void {
    this.topScrolled = false;
  }

  private setSearchMode(v: boolean): void {
    this.topScrolled = false;
    this.runAnim(260, () => {
      this.searchMode = v;
      if (!v) {
        this.searchQuery = '';
        this.searchResults = [];
        this.searchGroups = [];
        this.originalArtists = new Map<string, OriginalArtist>();
        this.searching = false;
        this.searchLoadingMore = false;
        this.searchPage = 0;
        this.searchHasMore = true;
      }
    });
  }

  private setSettingsVisible(v: boolean): void {
    this.runAnim(300, () => {
      this.settingsVisible = v;
    });
  }

  private setFullPlayerVisible(v: boolean): void {
    this.runAnim(320, () => {
      this.fullPlayerVisible = v;
    });
  }

  private setImportVisible(v: boolean): void {
    this.runAnim(300, () => {
      this.importVisible = v;
    });
  }

  private setActivePlaylist(id: string): void {
    this.runAnim(300, () => {
      this.activePlaylistId = id;
      if (!id) {
        this.virtualPlaylist = null;
      }
    });
  }

  private setCreatePlaylistVisible(v: boolean): void {
    this.runAnim(260, () => {
      this.createPlaylistVisible = v;
    });
  }

  // 切歌时按播放比例结算上一首：>=85% 完播，播放超15s且不足25%为跳过，其余普通播放。
  private settlePreviousTrack(): void {
    const track = this.currentTrack;
    if (!track || !track.id) {
      return;
    }
    const dur = this.durationMs;
    const pos = this.positionMs;
    let outcome: PlayOutcome = 'play';
    if (dur > 0 && pos / dur >= 0.85) {
      outcome = 'complete';
    } else if (pos >= 15000 && dur > 0 && pos / dur < 0.25) {
      outcome = 'skip';
    }
    this.tasteSignals = recordPlayOutcome(this.tasteSignals, track, outcome);
    StorageService.getInstance().saveTasteSignals(this.tasteSignals);
  }

  private pushHistory(track: TrackItem): void {
    if (!track || !track.id) {
      return;
    }
    const next = [track]
      .concat(this.recentTracks.filter((t) => t.id !== track.id))
      .slice(0, 30);
    this.recentTracks = next;
    StorageService.getInstance().saveHistory(next);
  }

  private formatCacheSize(bytes: number): string {
    if (bytes <= 0) {
      return '0 MB';
    }
    const mb = bytes / (1024 * 1024);
    if (mb >= 1024) {
      return `${(mb / 1024).toFixed(1)} GB`;
    }
    return `${mb.toFixed(1)} MB`;
  }

  private cachedBytes(): number {
    let total = 0;
    for (let i = 0; i < this.cachedTracks.length; i++) {
      total += this.cachedTracks[i].size;
    }
    return total;
  }

  private cachedToTrack(c: CachedTrack): TrackItem {
    return {
      id: c.id,
      pluginId: 'builtin_mscd',
      title: c.title,
      artist: c.artist,
      album: c.album,
      durationMs: 0,
      coverUrl: c.coverUrl,
      audioUrl: '',
    };
  }

  private isCurrentCached(): boolean {
    return this.currentTrack !== null &&
      CacheService.getInstance().isCached(this.currentTrack.id);
  }

  // 把缓存音频通过系统“保存文件”选择器导出到用户指定目录（文件管理可见）。
  private async exportCachedTracks(ids: string[]): Promise<void> {
    if (this.exportingCache || ids.length === 0) {
      return;
    }
    this.exportingCache = true;
    try {
      const result = await CacheService.getInstance().exportTracks(ids);
      if (result.cancelled) {
        return;
      }
      if (result.exported > 0 && result.failed === 0 && result.missing === 0) {
        promptAction.showToast({ message: `已导出 ${result.exported} 首到所选位置`, duration: 2000 });
      } else if (result.exported > 0) {
        let message = `成功导出 ${result.exported} 首`;
        if (result.failed > 0) {
          message += `，${result.failed} 首失败`;
        }
        if (result.missing > 0) {
          message += `，${result.missing} 首文件缺失`;
        }
        promptAction.showToast({ message, duration: 2400 });
      } else if (result.missing > 0) {
        promptAction.showToast({ message: '缓存文件已缺失，无法导出', duration: 2200 });
      } else {
        promptAction.showToast({ message: '导出失败，请稍后重试', duration: 2200 });
      }
    } catch (e) {
      const message = (e as Error)?.message || '导出失败';
      promptAction.showToast({ message, duration: 2400 });
    } finally {
      this.exportingCache = false;
    }
  }

  private exportAllCached(): void {
    if (this.cachedTracks.length === 0) {
      promptAction.showToast({ message: '暂无缓存可导出', duration: 1600 });
      return;
    }
    const ids = this.cachedTracks.map((c: CachedTrack) => c.id);
    void this.exportCachedTracks(ids);
  }

  private exportOneCached(c: CachedTrack): void {
    void this.exportCachedTracks([c.id]);
  }

  private async cacheCurrentTrack(): Promise<void> {
    const track = this.currentTrack;
    if (!track || this.cachingId.length > 0) {
      return;
    }
    if (CacheService.getInstance().isCached(track.id)) {
      try {
        const res = await promptAction.showDialog({
          title: '删除离线缓存？',
          message: `将删除《${track.title}》的本地音频文件。`,
          buttons: [
            { text: '取消', color: this.theme.textSecondary },
            { text: '删除', color: '#E5484D' },
          ],
        });
        if (res.index === 1) {
          CacheService.getInstance().removeTrack(track.id);
          this.cachedTracks = StorageService.getInstance().loadCachedTracks();
          promptAction.showToast({ message: '已删除缓存', duration: 1600 });
        }
      } catch {
        // 用户取消
      }
      return;
    }

    this.cachingId = track.id;
    this.cacheProgress = 0;
    try {
      // LX/JS/QQ 等非 MSCD 音源没有 MSCD 匹配，直接复用当前正在播放的真实地址；
      // MSCD 源仍重新解析，优先拿到完整可下载链接。
      let audioUrl = '';
      if (track.pluginId && track.pluginId !== 'builtin_mscd') {
        audioUrl = AudioPlayerService.getInstance().getCurrentOnlineUrl();
      }
      if (!audioUrl) {
        const candidates = await resolveMscdAudioCandidates(track, this.settings);
        if (candidates.length === 0) {
          throw new Error('no audio');
        }
        audioUrl = candidates[0];
      }
      await CacheService.getInstance().downloadTrack(track, audioUrl, (ratio: number) => {
        this.cacheProgress = ratio;
      });
      this.cachedTracks = StorageService.getInstance().loadCachedTracks();
      promptAction.showToast({ message: `已缓存《${track.title}》`, duration: 1800 });
    } catch {
      promptAction.showToast({ message: '缓存失败，请稍后重试', duration: 2000 });
    } finally {
      this.cachingId = '';
      this.cacheProgress = 0;
    }
  }

  private removeCachedTrack(id: string): void {
    CacheService.getInstance().removeTrack(id);
    this.cachedTracks = StorageService.getInstance().loadCachedTracks();
  }

  private clearCachedTracks(): void {
    if (this.cachedTracks.length === 0) {
      return;
    }
    promptAction.showDialog({
      title: '清空全部缓存？',
      message: `将删除 ${this.cachedTracks.length} 首离线音频。`,
      buttons: [
        { text: '取消', color: this.theme.textSecondary },
        { text: '清空', color: '#E5484D' },
      ],
    }).then((res) => {
      if (res.index === 1) {
        CacheService.getInstance().clearAll();
        this.cachedTracks = [];
        promptAction.showToast({ message: '已清空缓存', duration: 1600 });
      }
    });
  }

  private playCachedTrack(c: CachedTrack): void {
    const queue = this.cachedTracks.map((x: CachedTrack) => this.cachedToTrack(x));
    this.playTrack(this.cachedToTrack(c), queue);
    this.setFullPlayerVisible(true);
  }

  // 把收藏 / 最近 / 缓存聚合列表包装成歌单详情所需的 UserPlaylist。
  private buildVirtualPlaylist(
    key: 'fav' | 'recent' | 'cache' | 'podcast',
    title: string,
    subtitle: string,
    cover: string,
    tracks: TrackItem[],
    createdAt: number
  ): UserPlaylist {
    const rows: PlaylistTrackRow[] = tracks.map((t: TrackItem, i: number): PlaylistTrackRow => {
      return {
        rowId: `${key}_${t.id}_${i}`,
        rawTitle: t.title,
        rawArtist: t.artist,
        rawDurationMs: t.durationMs,
        matchStatus: 'matched',
        track: t,
      };
    });
    return {
      id: `virtual_${key}`,
      name: title,
      description: subtitle,
      coverUrl: cover,
      originPlatform: 'local',
      originId: '',
      originUrl: '',
      createdAt,
      items: rows,
      favorite: false,
    };
  }

  // 打开“我喜欢 / 最近播放 / 离线缓存”的歌单式列表详情。
  private openVirtualList(key: 'fav' | 'recent' | 'cache'): void {
    let title = '';
    let subtitle = '';
    let cover = '';
    let tracks: TrackItem[] = [];
    if (key === 'fav') {
      title = '我喜欢的音乐';
      tracks = this.favorites;
      subtitle = `${tracks.length} 首`;
      cover = tracks.length > 0 ? tracks[0].coverUrl : '';
    } else if (key === 'recent') {
      title = '最近播放';
      tracks = this.recentTracks;
      subtitle = `${tracks.length} 首`;
      cover = tracks.length > 0 ? tracks[0].coverUrl : '';
    } else {
      title = '离线缓存';
      tracks = this.cachedTracks.map((c: CachedTrack) => this.cachedToTrack(c));
      subtitle = `${tracks.length} 首 · ${this.formatCacheSize(this.cachedBytes())}`;
      cover = tracks.length > 0 ? tracks[0].coverUrl : '';
    }

    if (tracks.length === 0 && key !== 'cache') {
      const emptyMsg = key === 'fav' ? '还没有收藏歌曲' : '还没有播放记录';
      promptAction.showToast({
        message: emptyMsg,
        duration: 2000,
        bottom: this.currentTrack ? 218 : 120,
      });
      return;
    }
    // 离线缓存为空时也打开详情：头部提供“位置”入口，便于先选择系统 Music 目录。

    this.virtualPlaylist = this.buildVirtualPlaylist(
      key, title, subtitle, cover, tracks, Date.now());
    this.setActivePlaylist(this.virtualPlaylist.id);
  }

  // 播客库点节目：用歌单详情弹层展示该节目的单集列表（单曲 / 全部播放）。
  private openPodcastEpisodeList(title: string, subtitle: string, cover: string, tracks: TrackItem[]): void {
    if (tracks.length === 0) {
      promptAction.showToast({
        message: '暂无可播放的单集',
        duration: 1800,
        bottom: this.currentTrack ? 218 : 120,
      });
      return;
    }
    this.virtualPlaylist = this.buildVirtualPlaylist(
      'podcast', title, subtitle, cover, tracks, Date.now());
    this.setActivePlaylist(this.virtualPlaylist.id);
  }

  // 老用户本地已订阅的内置源可能保留失效封面/已迁移的 feed；按 id 用最新内置元数据刷新，
  // 但保留用户的排序（sortOrder）与“是否订阅”（数组中存在即订阅），自定义/搜索源原样保留。
  private mergeBuiltinPodcastFeeds(saved: PodcastFeed[]): PodcastFeed[] {
    const latest = new Map<string, PodcastFeed>();
    ALL_CURATED_PODCASTS.forEach((f: PodcastFeed) => latest.set(f.id, f));
    return saved.map((f: PodcastFeed): PodcastFeed => {
      const base = latest.get(f.id);
      if (!base) {
        return f;
      }
      return {
        id: base.id,
        title: base.title,
        author: base.author,
        description: base.description,
        feedUrl: base.feedUrl,
        artworkUrl: base.artworkUrl,
        language: base.language,
        category: base.category,
        sortOrder: f.sortOrder,
      };
    });
  }

  // 缓存单曲删除后，就地刷新虚拟列表（保持在详情页）。
  private refreshVirtualCache(): void {
    if (this.activePlaylistId !== 'virtual_cache') {
      return;
    }
    const tracks = this.cachedTracks.map((c: CachedTrack) => this.cachedToTrack(c));
    const createdAt = this.virtualPlaylist ? this.virtualPlaylist.createdAt : Date.now();
    this.virtualPlaylist = this.buildVirtualPlaylist(
      'cache',
      '离线缓存',
      `${tracks.length} 首 · ${this.formatCacheSize(this.cachedBytes())}`,
      tracks.length > 0 ? tracks[0].coverUrl : '',
      tracks,
      createdAt
    );
  }

  private removeCachedFromList(t: TrackItem): void {
    CacheService.getInstance().removeTrack(t.id);
    this.cachedTracks = StorageService.getInstance().loadCachedTracks();
    if (this.cachedTracks.length === 0) {
      this.virtualPlaylist = null;
      this.setActivePlaylist('');
      promptAction.showToast({ message: '已删除缓存', duration: 1600 });
    } else {
      this.refreshVirtualCache();
    }
  }

  private clearCachedFromList(): void {
    if (this.cachedTracks.length === 0) {
      return;
    }
    promptAction.showDialog({
      title: '清空全部缓存？',
      message: `将删除 ${this.cachedTracks.length} 首离线音频。`,
      buttons: [
        { text: '取消', color: this.theme.textSecondary },
        { text: '清空', color: '#E5484D' },
      ],
    }).then((res) => {
      if (res.index === 1) {
        CacheService.getInstance().clearAll();
        this.cachedTracks = [];
        this.virtualPlaylist = null;
        this.setActivePlaylist('');
        promptAction.showToast({ message: '已清空缓存', duration: 1600 });
      }
    });
  }

  private createPlaylist(): void {
    const name = this.newPlaylistName.trim();
    if (!name) {
      promptAction.showToast({ message: '请输入歌单名称', duration: 1800 });
      return;
    }
    const now = Date.now();
    const pl: UserPlaylist = {
      id: `local_${now}`,
      name,
      description: '',
      coverUrl: '',
      originPlatform: 'local',
      originId: '',
      originUrl: '',
      createdAt: now,
      items: [],
    };
    this.playlists = [pl].concat(this.playlists);
    StorageService.getInstance().savePlaylists(this.playlists);
    this.newPlaylistName = '';
    this.createPlaylistVisible = false;
  }

  private requestDeletePlaylist(pl: UserPlaylist): void {
    AlertDialog.show({
      title: '删除歌单',
      message: `确定删除「${pl.name}」吗？此操作不可恢复。`,
      autoCancel: true,
      alignment: DialogAlignment.Center,
      primaryButton: {
        value: '取消',
        action: () => {},
      },
      secondaryButton: {
        value: '删除',
        fontColor: this.theme.danger,
        action: () => {
          const next = this.playlists.filter((p) => p.id !== pl.id);
          this.playlists = next;
          StorageService.getInstance().savePlaylists(next);
        },
      },
    });
  }

  private playlistPlatformLabel(platform: string): string {
    if (platform === 'netease') {
      return '网易云';
    }
    if (platform === 'qq') {
      return 'QQ音乐';
    }
    if (platform === 'kugou') {
      return '酷狗';
    }
    if (platform === 'apple') {
      return 'Apple Music';
    }
    return '本地';
  }

  private quickEntryCount(key: string): number {
    if (key === 'fav') {
      return this.favorites.length;
    }
    if (key === 'cache') {
      return this.cachedTracks.length;
    }
    if (key === 'recent') {
      return this.recentTracks.length;
    }
    return 0;
  }

  @Builder
  mineQuickEntry(icon: Resource, color: string, label: string, countKey: string, action: () => void) {
    Column({ space: 7 }) {
      Stack() {
        Column()
          .width(40)
          .height(40)
          .borderRadius(13)
          .backgroundColor(withAlpha(color, this.theme.isDark ? 0.24 : 0.14))
        AppIcon({ iconResource: icon, iconSize: 21, iconColor: color })
      }
      .width(40)
      .height(40)

      Text(`${label} ${this.quickEntryCount(countKey)}`)
        .fontSize(11.5)
        .fontColor(this.theme.textPrimary)
        .maxLines(1)
    }
    .layoutWeight(1)
    .padding({ top: 12, bottom: 12 })
    .onClick(action)
  }

  // 边缘渐进模糊：当前兼容 SDK 的 mask 不支持 LinearGradient，改用多层递减 backdropBlur 模拟连续衰减。
  private edgeBlurRadius(edge: string, i: number, active: boolean): number {
    // 滚动中顶部多层模糊也归零，仅保留渐变底色做内容淡出，停止后恢复。
    if (!active || this.feedScrolling) {
      return 0;
    }
    // 8 段阶梯（原 12 段）：层数减少约 1/3，渐变仍连续，降低滚动/转场时的模糊合成开销。
    const radii: number[] = [28, 27, 26, 25, 23, 21, 15, 0];
    const step: number = edge === 'top' ? i : 7 - i;
    return radii[step];
  }

  private edgeBlurAlpha(edge: string, i: number, active: boolean): number {
    if (!active) {
      return 0;
    }
    if (edge === 'top') {
      // 状态栏区域必须足够不透明，避免滚动时卡片标题与系统时间重叠；向下快速渐隐。
      const topAlphas: number[] = this.theme.isDark
        ? [0.92, 0.90, 0.86, 0.80, 0.70, 0.54, 0.28, 0]
        : [0.95, 0.93, 0.89, 0.83, 0.73, 0.57, 0.30, 0];
      return topAlphas[i];
    }
    const alphas: number[] = this.theme.isDark
      ? [0.30, 0.29, 0.28, 0.27, 0.24, 0.21, 0.12, 0]
      : [0.40, 0.39, 0.38, 0.37, 0.34, 0.30, 0.18, 0];
    const step: number = 7 - i;
    return alphas[step];
  }

  @Builder
  edgeBlurLayers(edge: string, active: boolean) {
    ForEach([0, 1, 2, 3, 4, 5, 6, 7], (i: number) => {
      Column()
        .layoutWeight(1)
        .width('100%')
        .backdropBlur(this.edgeBlurRadius(edge, i, active))
        .backgroundColor(withAlpha(this.theme.surface, this.edgeBlurAlpha(edge, i, active)))
    }, (i: number) => `${edge}_${i}`)
  }

  @Builder
  edgeBlurStack(edge: string, active: boolean, height: Length, fill: boolean = false) {
    if (fill) {
      // 顶部：绝对定位填充 header，不参与父 Stack 高度计算，避免把头部撑成全屏而拦截触摸。
      Column() {
        this.edgeBlurLayers(edge, active)
      }
      .width('100%')
      .height('100%')
      .position({ x: 0, y: 0 })
      .hitTestBehavior(HitTestMode.None)
    } else {
      Column() {
        this.edgeBlurLayers(edge, active)
      }
      .width('100%')
      .height(height)
      // 纯视觉层：自身与所有子层都不参与触摸命中，避免挡住下方列表的滑动与点击。
      .hitTestBehavior(HitTestMode.None)
    }
  }

  // 顶部毛玻璃只覆盖搜索栏 + 分类行（到「推荐」那一行），末端短淡出，不向下铺到卡片列表。
  private topBlurHeight(): number {
    return this.safeTopVp + (this.searchMode ? 80 : 112);
  }

  @Builder
  searchEmptyView() {
    Column({ space: 0 }) {
      if (this.searchHistory.length > 0) {
        Row() {
          Text('最近搜索')
            .fontSize(13)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textSecondary)
          Blank()
          Text('清空')
            .fontSize(12)
            .fontColor(this.theme.textMuted)
            .padding({ left: 8, top: 4, bottom: 4 })
            .onClick(() => this.clearSearchHistory())
        }
        .width('100%')
        .margin({ bottom: 12 })

        Flex({ wrap: FlexWrap.Wrap, justifyContent: FlexAlign.Start }) {
          ForEach(this.searchHistory, (h: string) => {
            Text(h)
              .fontSize(12.5)
              .fontColor(this.theme.textPrimary)
              .padding({ left: 13, right: 13, top: 7, bottom: 7 })
              .margin({ right: 8, bottom: 8 })
              .borderRadius(999)
              .backgroundColor(this.theme.surface)
              .border({ width: 1, color: this.theme.border })
              .onClick(() => {
                this.searchQuery = h;
                void this.runSearch();
              })
          }, (h: string) => h)
        }
        .width('100%')
      } else {
        Column({ space: 10 }) {
          AppIcon({ iconResource: $r('app.media.ic_search'), iconSize: 34, iconColor: this.theme.textMuted })
          Text('输入歌名、歌手或专辑')
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
          Text('支持网易云曲库，回车或点「搜索」')
            .fontSize(12)
            .fontColor(this.theme.textSecondary)
        }
        .width('100%')
        .margin({ top: 72 })
        .alignItems(HorizontalAlign.Center)
      }
    }
    .width('100%')
    .height('100%')
    .padding({ left: 16, right: 16, top: this.safeTopVp + 64, bottom: 150 })
    .alignItems(HorizontalAlign.Start)
    .justifyContent(FlexAlign.Start)
  }

  @Builder
  cacheManagerSheet() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor('rgba(24,18,48,0.45)')
        .onClick(() => {
          this.cacheSheetVisible = false;
        })

      Column({ space: 0 }) {
        Row()
          .width(38)
          .height(4)
          .borderRadius(2)
          .backgroundColor(this.theme.borderStrong)
          .margin({ top: 10, bottom: 2 })

        Row() {
          Text(`离线缓存 · ${this.cachedTracks.length} 首`)
            .fontSize(15)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
          Blank()
          if (this.cachedTracks.length > 0) {
            Row({ space: 3 }) {
              AppIcon({ iconResource: $r('app.media.ic_upload'), iconSize: 13, iconColor: this.theme.primary })
              Text(this.exportingCache ? '导出中' : '导出')
                .fontSize(12)
                .fontColor(this.theme.primary)
            }
            .padding({ left: 8, right: 8, top: 4, bottom: 4 })
            .onClick(() => this.exportAllCached())
            Text('清空')
              .fontSize(12.5)
              .fontColor('#E5484D')
              .padding({ left: 8, right: 8, top: 4, bottom: 4 })
              .onClick(() => this.clearCachedTracks())
          }
          AppIcon({ iconResource: $r('app.media.ic_close'), iconSize: 18, iconColor: this.theme.textSecondary })
            .padding(6)
            .onClick(() => {
              this.cacheSheetVisible = false;
            })
        }
        .width('100%')
        .padding({ left: 18, right: 12, top: 8, bottom: 8 })

        if (this.cachedTracks.length === 0) {
          Column({ space: 10 }) {
            AppIcon({ iconResource: $r('app.media.ic_download'), iconSize: 32, iconColor: this.theme.textMuted })
            Text('暂无离线缓存')
              .fontSize(13.5)
              .fontWeight(FontWeight.Medium)
              .fontColor(this.theme.textSecondary)
            Text('在播放页点击「缓存」即可离线收听')
              .fontSize(11.5)
              .fontColor(this.theme.textMuted)
            Text('缓存保存在应用内，可点右上角「导出」保存到文件')
              .fontSize(11)
              .fontColor(this.theme.textMuted)
              .textAlign(TextAlign.Center)
              .padding({ left: 28, right: 28 })
          }
          .width('100%')
          .padding({ top: 52, bottom: 52 })
          .justifyContent(FlexAlign.Center)
        } else {
          List({ space: 0 }) {
            ForEach(this.cachedTracks, (c: CachedTrack) => {
              ListItem() {
                Row({ space: 12 }) {
                  Image(c.coverUrl)
                    .width(42)
                    .height(42)
                    .borderRadius(9)
                    .backgroundColor(this.theme.surfaceSoft)
                  Column({ space: 2 }) {
                    Text(c.title)
                      .fontSize(14)
                      .fontWeight(this.currentTrack && this.currentTrack.id === c.id
                        ? FontWeight.Bold : FontWeight.Medium)
                      .fontColor(this.currentTrack && this.currentTrack.id === c.id
                        ? this.theme.primary : this.theme.textPrimary)
                      .maxLines(1)
                      .textOverflow({ overflow: TextOverflow.Ellipsis })
                      .width('100%')
                    Text(`${c.artist} · ${this.formatCacheSize(c.size)}`)
                      .fontSize(11.5)
                      .fontColor(this.theme.textSecondary)
                      .maxLines(1)
                      .textOverflow({ overflow: TextOverflow.Ellipsis })
                      .width('100%')
                  }
                  .layoutWeight(1)
                  .alignItems(HorizontalAlign.Start)

                  AppIcon({ iconResource: $r('app.media.ic_upload'), iconSize: 15, iconColor: this.theme.textSecondary })
                    .padding(8)
                    .onClick(() => this.exportOneCached(c))
                  AppIcon({ iconResource: $r('app.media.ic_play'), iconSize: 15, iconColor: this.theme.primary })
                    .padding(8)
                    .onClick(() => this.playCachedTrack(c))
                  AppIcon({ iconResource: $r('app.media.ic_close'), iconSize: 15, iconColor: this.theme.textMuted })
                    .padding(8)
                    .onClick(() => this.removeCachedTrack(c.id))
                }
                .width('100%')
                .padding({ left: 20, right: 12, top: 7, bottom: 7 })
                .alignItems(VerticalAlign.Center)
              }
            }, (c: CachedTrack) => c.id)
          }
          .padding({ left: 0, right: 0, bottom: 12 + this.safeBottomVp })
        }
      }
      .width('100%')
      .constraintSize({ maxHeight: '64%' })
      .backgroundBlurStyle(BlurStyle.COMPONENT_THICK, {
        colorMode: this.theme.isDark ? ThemeColorMode.DARK : ThemeColorMode.LIGHT,
        adaptiveColor: AdaptiveColor.AVERAGE,
        scale: 1.0,
      })
      .backgroundColor(withAlpha(this.theme.surface, this.theme.isDark ? 0.38 : 0.55))
      .borderRadius({ topLeft: 26, topRight: 26 })
      .clip(true)
      .zIndex(1)
      .transition(
        TransitionEffect.move(TransitionEdge.BOTTOM)
          .animation({ duration: 280, curve: Curve.EaseOut })
      )
    }
    .width('100%')
    .height('100%')
    .transition(TransitionEffect.OPACITY.animation({ duration: 220 }))
  }

  @Builder
  dockTabItem(label: string, icon: Resource, tab: 'home' | 'podcast' | 'mine') {
    Column({ space: 3 }) {
      AppIcon({
        iconResource: icon,
        iconSize: 22,
        iconColor: this.rootTab === tab ? this.theme.primary : this.theme.textMuted,
      })
      Text(label)
        .fontSize(10.5)
        .fontWeight(this.rootTab === tab ? FontWeight.Medium : FontWeight.Normal)
        .fontColor(this.rootTab === tab ? this.theme.primary : this.theme.textMuted)
    }
    .layoutWeight(1)
    .justifyContent(FlexAlign.Center)
    .height('100%')
    .onClick(() => {
      this.switchTab(tab);
    })
  }

  /**
   * 底部悬浮 Dock（迷你播放条 + Tab）占用的滚动占位高度（vp）。
   * 迷你播放条常驻（无播放时显示默认引导），故始终计入；
   * 列表铺满整页、末尾用透明占位，滚动时内容可从玻璃 Dock 后方穿过，
   * 最后一项停在 Dock 上方，不被永久遮挡。
   */
  private dockBottomInset(): number {
    const miniH = 62;
    const gap = 12;
    return 58 + miniH + gap + 10 + this.safeBottomVp + 14;
  }

  build() {
    Stack() {
      // LX 音源常驻隐藏 WebView：仅用于脚本执行与原生网络桥，不拦截触摸。
      Web({ src: 'about:blank', controller: this.lxController })
        .width(1)
        .height(1)
        .opacity(0)
        .hitTestBehavior(HitTestMode.None)
        .onPageEnd(() => {
          LxEngine.getInstance().markPageReady();
        })
        .javaScriptProxy({
          object: LxEngine.getInstance().getNativeBridge(),
          name: 'nativeBridge',
          methodList: ['ping', 'report', 'onInited', 'scriptError', 'invokeResult', 'httpRequest'],
          controller: this.lxController
        })
      // Main App Shell
      Column() {
        // 内容 + 顶部毛玻璃 Header + 底部液态玻璃 Dock 叠加层
        Stack({ alignContent: Alignment.Bottom }) {
        // 全局简约音乐线条纹路（最底层，不拦截触摸，不随列表滚动）。
        this.backgroundPatternLayer()
        // Main Content Area（Stack 叠加，转场时新旧页面重叠，避免 Column 权重挤压）
        Stack() {
        Stack() {
        if (this.searchMode) {
          if (this.searching) {
            Column() {
              LoadingProgress().width(32).height(32).color(this.theme.primary)
            }
            .width('100%')
            .height('100%')
            .justifyContent(FlexAlign.Center)
            .transition(contentTransition())
          } else if (this.searchResults.length === 0) {
            this.searchEmptyView()
          } else {
            List({ space: 0 }) {
              ForEach(this.searchGroups, (group: SearchGroup) => {
                ListItem() {
                  Row({ space: 12 }) {
                    Image(group.coverUrl)
                      .width(46)
                      .height(46)
                      .borderRadius(8)
                      .backgroundColor(this.theme.surfaceSoft)
                    Column({ space: 3 }) {
                      Row({ space: 6 }) {
                        Text(group.title)
                          .fontSize(15)
                          .fontWeight(FontWeight.Medium)
                          .fontColor(this.theme.textPrimary)
                          .maxLines(1)
                          .textOverflow({ overflow: TextOverflow.Ellipsis })
                          .layoutWeight(1)
                        if (this.showOriginalBadge(group.primary)) {
                          Text('原唱')
                            .fontSize(10)
                            .fontWeight(FontWeight.Medium)
                            .fontColor(this.theme.primary)
                            .backgroundColor(this.theme.primarySoft)
                            .borderRadius(4)
                            .padding({ left: 5, right: 5, top: 1, bottom: 1 })
                        }
                      }
                      Text(this.searchGroupSubtitle(group))
                        .fontSize(12)
                        .fontColor(this.theme.textSecondary)
                        .maxLines(1)
                        .textOverflow({ overflow: TextOverflow.Ellipsis })
                    }
                    .layoutWeight(1)
                    .alignItems(HorizontalAlign.Start)

                    Row() {
                      AppIcon({
                        iconResource: this.isFavoriteTrack(group.primary)
                          ? $r('app.media.ic_heart')
                          : $r('app.media.ic_heart_outline'),
                        iconSize: 18,
                        iconColor: this.isFavoriteTrack(group.primary)
                          ? this.theme.primary
                          : this.theme.textMuted,
                      })
                    }
                    .width(36)
                    .height(36)
                    .borderRadius(18)
                    .justifyContent(FlexAlign.Center)
                    .onClick(() => {
                      this.toggleFavoriteTrack(group.primary);
                    })

                    Row() {
                      AppIcon({
                        iconResource: $r('app.media.ic_playlist'),
                        iconSize: 18,
                        iconColor: this.theme.textMuted,
                      })
                    }
                    .width(36)
                    .height(36)
                    .borderRadius(18)
                    .justifyContent(FlexAlign.Center)
                    .onClick(() => {
                      this.openAddToPlaylistSheet([group.primary]);
                    })
                  }
                  .width('100%')
                  .padding({ left: 12, right: 12, top: 11, bottom: 11 })
                  .onClick(() => {
                    this.onSearchGroupTap(group);
                  })
                }
              }, (group: SearchGroup) => group.key)

              if (this.searchResults.length > 0) {
                ListItem() {
                  Row({ space: 8 }) {
                    if (this.searchLoadingMore) {
                      LoadingProgress().width(18).height(18).color(this.theme.primary)
                      Text('正在加载更多...')
                        .fontSize(12)
                        .fontColor(this.theme.textMuted)
                    } else if (!this.searchHasMore) {
                      Text('没有更多结果了')
                        .fontSize(12)
                        .fontColor(this.theme.textMuted)
                    }
                  }
                  .width('100%')
                  .justifyContent(FlexAlign.Center)
                  .padding({ top: 8, bottom: 8 })
                }
              }

              // 末尾透明占位：最后一条可滚到悬浮 Dock 上方，滚动时内容从玻璃后方穿过。
              ListItem() {
                Column()
                  .width('100%')
                  .height(this.dockBottomInset())
              }
            }
            .width('100%')
            .height('100%')
            .padding({ left: 16, right: 16, top: this.safeTopVp + 64 })
            .onScroll((_x: number, y: number) => this.onContentScroll(y))
            .onReachStart(() => this.onContentReachStart())
            .onReachEnd(() => {
              void this.loadMoreSearch();
            })
            .transition(contentTransition())
          }
        }
        }
        .zIndex(10)
        .width('100%')
        .height('100%')
        .hitTestBehavior(this.searchMode ? HitTestMode.Default : HitTestMode.None)

        Stack() {
          if (this.rootTab === 'home') {
          Column({ space: 10 }) {
            if (this.loadingFeed && this.feedTracks.length === 0) {
              Column({ space: 8 }) {
                LoadingProgress().width(30).height(30).color(this.theme.primary)
                Text('正在刷新精选曲库...')
                  .fontSize(12.5)
                  .fontColor(this.theme.textSecondary)
              }
              .layoutWeight(1)
              .padding({ top: this.safeTopVp + 104 })
              .justifyContent(FlexAlign.Center)
            } else {
              Scroll() {
                Column({ space: 12 }) {
                  Row({ space: 10 }) {
                    Column({ space: 12 }) {
                      ForEach(this.feedLeft, (card: FeedCard) => {
                        this.feedCardView(card)
                      }, (card: FeedCard) => card.id)
                    }
                    .layoutWeight(1)
                    .alignItems(HorizontalAlign.Start)

                    Column({ space: 12 }) {
                      ForEach(this.feedRight, (card: FeedCard) => {
                        this.feedCardView(card)
                      }, (card: FeedCard) => card.id)
                    }
                    .layoutWeight(1)
                    .alignItems(HorizontalAlign.Start)
                  }
                  .width('100%')
                  .alignItems(VerticalAlign.Top)

                  if (this.loadingMoreFeed) {
                    Row({ space: 8 }) {
                      LoadingProgress().width(20).height(20).color(this.theme.primary)
                      Text('正在加载更多...')
                        .fontSize(12)
                        .fontColor(this.theme.textSecondary)
                    }
                    .width('100%')
                    .justifyContent(FlexAlign.Center)
                    .padding({ top: 6, bottom: 10 })
                  } else if (!this.feedHasMore && this.feedTracks.length > 0) {
                    Text('已经到底啦')
                      .fontSize(12)
                      .fontColor(this.theme.textMuted)
                      .width('100%')
                      .textAlign(TextAlign.Center)
                      .padding({ top: 6, bottom: 10 })
                  }

                  // 末尾透明占位：内容可滚到悬浮 Dock 后方，最后一项不被遮挡。
                  Column()
                    .width('100%')
                    .height(this.dockBottomInset())
                }
                .width('100%')
              }
              .layoutWeight(1)
              .width('100%')
              .scrollBar(BarState.Off)
              .align(Alignment.Top)
              .padding({ left: 16, right: 16, top: this.safeTopVp + 104 })
              .onScroll((_x: number, y: number) => this.onContentScroll(y))
              .onScrollStart(() => {
                this.feedScrolling = true;
              })
              .onScrollStop(() => {
                // 惯性滚动结束后再柔和恢复毛玻璃，避免停止瞬间硬切。
                animateTo({ duration: 220, curve: Curve.EaseOut }, () => {
                  this.feedScrolling = false;
                });
              })
              .onReachStart(() => this.onContentReachStart())
              .onReachEnd(() => this.loadMoreFeed())
              .opacity(this.feedFade)
              .translate({ y: (1 - this.feedFade) * 16 })
            }
          }
          .width('100%')
          .height('100%')
          } else if (this.rootTab === 'podcast') {
          Column({ space: 10 }) {
            PodcastView({
              theme: this.theme,
              feeds: this.podcastFeeds,
              podcastIndexApiKey: this.settings.podcastIndexApiKey,
              podcastIndexApiSecret: this.settings.podcastIndexApiSecret,
              bottomInset: this.dockBottomInset(),
              onOpenSettings: () => {
                this.setSettingsVisible(true);
              },
              onSaveFeeds: (next: PodcastFeed[]) => {
                this.podcastFeeds = next;
                StorageService.getInstance().savePodcastFeeds(next);
              },
              onPlayEpisode: (track: TrackItem, q: TrackItem[]) => {
                this.playTrack(track, q);
                this.setFullPlayerVisible(true);
              },
              onOpenEpisodeList: (title: string, subtitle: string, cover: string, tracks: TrackItem[]) => {
                this.openPodcastEpisodeList(title, subtitle, cover, tracks);
              },
            })
              .layoutWeight(1)
              .padding({ top: this.safeTopVp + 64 })
          }
          .width('100%')
          .height('100%')
          } else {
          // Mine / Library Screen
          Scroll() {
            Column({ space: 14 }) {
              // Profile Card：渐变耳机头像 + 当前风格/缓存（换肤统一在设置页）
              Row({ space: 12 }) {
                Stack() {
                  Column()
                    .width(52)
                    .height(52)
                    .borderRadius(16)
                    .clip(true)
                    .linearGradient({
                      direction: GradientDirection.RightBottom,
                      colors: [
                        [withAlpha(this.theme.primary, 0.22), 0.0],
                        [withAlpha(this.theme.accent, 0.18), 1.0],
                      ],
                    })
                  AppIcon({ iconResource: $r('app.media.ic_headset'), iconSize: 26, iconColor: this.theme.primary })
                }
                .width(52)
                .height(52)

                Column({ space: 3 }) {
                  Text('音響再生装置 〇一')
                    .fontSize(16.5)
                    .fontWeight(FontWeight.Bold)
                    .fontColor(this.theme.textPrimary)
                  Text(`当前风格：${this.theme.name} · 离线缓存 ${this.formatCacheSize(this.cachedBytes())}`)
                    .fontSize(11.5)
                    .fontColor(this.theme.textSecondary)
                }
                .layoutWeight(1)
                .alignItems(HorizontalAlign.Start)
              }
              .width('100%')
              .padding(14)
              .borderRadius(this.theme.radiusCard)
              .clip(true)
              .systemMaterial(this.feedCardMaterial())
              .backdropBlur(this.cardBlurRadius())
              .backgroundColor(withAlpha(this.theme.surface, this.cardBgAlpha()))
              .border({ width: 1, color: withAlpha('#FFFFFF', this.theme.isDark ? 0.10 : 0.62) })

              // 四宫格：收藏 / 本地 / 最近 / 导入（整体一张卡片）
              Row() {
                this.mineQuickEntry($r('app.media.ic_heart'), this.theme.accent, '收藏',
                  'fav', () => this.openVirtualList('fav'))
                this.mineQuickEntry($r('app.media.ic_download'), this.theme.success, '本地',
                  'cache', () => this.openVirtualList('cache'))
                this.mineQuickEntry($r('app.media.ic_history'), this.theme.primary, '最近',
                  'recent', () => this.openVirtualList('recent'))
                this.mineQuickEntry($r('app.media.ic_upload'),
                  this.theme.isDark ? '#5B9DFF' : '#2F7FE0', '导入', 'import',
                  () => this.setImportVisible(true))
              }
              .width('100%')
              .padding({ left: 8, right: 8 })
              .borderRadius(this.theme.radiusCard)
              .clip(true)
              .systemMaterial(this.feedCardMaterial())
              .backdropBlur(this.cardBlurRadius())
              .backgroundColor(withAlpha(this.theme.surface, this.cardBgAlpha()))
              .border({ width: 1, color: withAlpha('#FFFFFF', this.theme.isDark ? 0.10 : 0.62) })

              // 我的歌单：标题 + 新建（导入入口保留在上方四宫格）
              Row() {
                Text(`我的歌单 ${this.playlists.length}`)
                  .fontSize(15)
                  .fontWeight(FontWeight.Bold)
                  .fontColor(this.theme.textPrimary)
                Blank()
                Row() {
                  AppIcon({ iconResource: $r('app.media.ic_plus'), iconSize: 17, iconColor: this.theme.textPrimary })
                }
                .width(32)
                .height(32)
                .borderRadius(16)
                .justifyContent(FlexAlign.Center)
                .systemMaterial(this.feedCardMaterial())
                .backdropBlur(this.cardBlurRadius())
                .backgroundColor(withAlpha(this.theme.surface, this.cardBgAlpha()))
                .border({ width: 1, color: withAlpha('#FFFFFF', this.theme.isDark ? 0.10 : 0.62) })
                .onClick(() => this.setCreatePlaylistVisible(true))
              }
              .width('100%')

              if (this.playlists.length === 0) {
                Column({ space: 10 }) {
                  AppIcon({ iconResource: $r('app.media.ic_playlist'), iconSize: 34, iconColor: this.theme.textMuted })
                  Text('还没有歌单')
                    .fontSize(14.5)
                    .fontWeight(FontWeight.Bold)
                    .fontColor(this.theme.textPrimary)
                  Text('点击右上角「+」新建本地歌单，或导入网易云 / Apple Music / QQ / 酷狗歌单')
                    .fontSize(12)
                    .fontColor(this.theme.textSecondary)
                    .textAlign(TextAlign.Center)
                    .lineHeight(18)
                  Text('立即导入歌单')
                    .fontSize(13)
                    .fontWeight(FontWeight.Medium)
                    .fontColor(this.theme.textOnPrimary)
                    .padding({ left: 20, right: 20, top: 9, bottom: 9 })
                    .backgroundColor(this.theme.primary)
                    .borderRadius(this.theme.radiusPill)
                    .margin({ top: 4 })
                    .onClick(() => this.setImportVisible(true))
                }
                .width('100%')
                .padding({ left: 20, right: 20, top: 26, bottom: 26 })
                .borderRadius(this.theme.radiusCard)
                .clip(true)
                .systemMaterial(this.feedCardMaterial())
                .backdropBlur(this.cardBlurRadius())
                .backgroundColor(withAlpha(this.theme.surface, this.cardBgAlpha()))
                .border({ width: 1, color: withAlpha('#FFFFFF', this.theme.isDark ? 0.10 : 0.62) })
                .alignItems(HorizontalAlign.Center)
              } else {
                Column({ space: 10 }) {
                  ForEach(this.playlists, (pl: UserPlaylist) => {
                    Row({ space: 12 }) {
                      Row({ space: 12 }) {
                        if (StorageService.normalizePlaylistCover(pl.coverUrl)) {
                          Image(StorageService.normalizePlaylistCover(pl.coverUrl))
                            .width(50)
                            .height(50)
                            .borderRadius(12)
                            .objectFit(ImageFit.Cover)
                            .backgroundColor(this.theme.primarySoft)
                        } else {
                          Column() {
                            AppIcon({ iconResource: $r('app.media.ic_music_note'), iconSize: 22, iconColor: this.theme.primary })
                          }
                          .width(50)
                          .height(50)
                          .borderRadius(12)
                          .backgroundColor(this.theme.primarySoft)
                          .justifyContent(FlexAlign.Center)
                        }
                        Column({ space: 3 }) {
                          Text(pl.name)
                            .fontSize(14.5)
                            .fontWeight(FontWeight.Bold)
                            .fontColor(this.theme.textPrimary)
                            .maxLines(1)
                          Text(`${pl.items.length} 首 · ${this.playlistPlatformLabel(pl.originPlatform)}`)
                            .fontSize(11.5)
                            .fontColor(this.theme.textSecondary)
                            .maxLines(1)
                        }
                        .layoutWeight(1)
                        .alignItems(HorizontalAlign.Start)

                        AppIcon({ iconResource: $r('app.media.ic_chevron_right'), iconSize: 18, iconColor: this.theme.textMuted })
                      }
                      .layoutWeight(1)
                      .onClick(() => {
                        this.setActivePlaylist(pl.id);
                      })

                      Row() {
                        AppIcon({
                          iconResource: (pl.favorite !== false) ? $r('app.media.ic_heart') : $r('app.media.ic_heart_outline'),
                          iconSize: 18,
                          iconColor: (pl.favorite !== false) ? this.theme.primary : this.theme.textMuted,
                        })
                      }
                      .width(34)
                      .height(34)
                      .justifyContent(FlexAlign.Center)
                      .onClick(() => this.togglePlaylistFavorite(pl))

                      Row() {
                        AppIcon({ iconResource: $r('app.media.ic_trash'), iconSize: 18, iconColor: this.theme.textMuted })
                      }
                      .width(34)
                      .height(34)
                      .justifyContent(FlexAlign.Center)
                      .onClick(() => {
                        this.requestDeletePlaylist(pl);
                      })
                    }
                    .width('100%')
                    .padding(12)
                    .backgroundColor(this.theme.surface)
                    .borderRadius(this.theme.radiusCard)
                    .border({ width: 1, color: this.theme.border })
                  }, (pl: UserPlaylist) => `${pl.id}_${pl.items.length}_${pl.favorite === false ? 0 : 1}`)
                }
                .width('100%')
              }

              // 最近歌单：标题常驻（空态保留分区，不隐藏功能），最多 5 条，同一歌单只保留一条；右侧一键清空。
              Row() {
                Text('最近歌单')
                  .fontSize(15)
                  .fontWeight(FontWeight.Bold)
                  .fontColor(this.theme.textPrimary)
                Blank()
                Row() {
                  AppIcon({
                    iconResource: $r('app.media.ic_trash'),
                    iconSize: 16,
                    iconColor: this.recentPlaylists.length > 0 ? this.theme.textMuted : this.theme.border,
                  })
                }
                .width(32)
                .height(32)
                .borderRadius(16)
                .justifyContent(FlexAlign.Center)
                .systemMaterial(this.feedCardMaterial())
                .backdropBlur(this.cardBlurRadius())
                .backgroundColor(withAlpha(this.theme.surface, this.cardBgAlpha()))
                .border({ width: 1, color: withAlpha('#FFFFFF', this.theme.isDark ? 0.10 : 0.62) })
                .onClick(() => {
                  if (this.recentPlaylists.length > 0) {
                    this.clearRecentPlaylists();
                  }
                })
              }
              .width('100%')

              if (this.recentPlaylists.length === 0) {
                Column({ space: 8 }) {
                  AppIcon({ iconResource: $r('app.media.ic_music_note'), iconSize: 26, iconColor: this.theme.textMuted })
                  Text('暂无最近播放的歌单')
                    .fontSize(12.5)
                    .fontColor(this.theme.textSecondary)
                }
                .width('100%')
                .padding({ left: 20, right: 20, top: 18, bottom: 18 })
                .borderRadius(this.theme.radiusCard)
                .backgroundColor(this.theme.surface)
                .alignItems(HorizontalAlign.Center)
              } else {
                Column({ space: 10 }) {
                  ForEach(this.recentPlaylists, (entry: RecentPlaylistEntry) => {
                    Row({ space: 12 }) {
                      Row({ space: 12 }) {
                        if (StorageService.normalizePlaylistCover(entry.coverUrl)) {
                          Image(StorageService.normalizePlaylistCover(entry.coverUrl))
                            .width(50)
                            .height(50)
                            .borderRadius(12)
                            .objectFit(ImageFit.Cover)
                            .backgroundColor(this.theme.primarySoft)
                        } else {
                          Column() {
                            AppIcon({ iconResource: $r('app.media.ic_music_note'), iconSize: 22, iconColor: this.theme.primary })
                          }
                          .width(50)
                          .height(50)
                          .borderRadius(12)
                          .backgroundColor(this.theme.primarySoft)
                          .justifyContent(FlexAlign.Center)
                        }
                        Column({ space: 3 }) {
                          Text(entry.name)
                            .fontSize(14.5)
                            .fontWeight(FontWeight.Bold)
                            .fontColor(this.theme.textPrimary)
                            .maxLines(1)
                            .textOverflow({ overflow: TextOverflow.Ellipsis })
                          Text(this.playlistPlatformLabel(entry.originPlatform))
                            .fontSize(11.5)
                            .fontColor(this.theme.textSecondary)
                            .maxLines(1)
                        }
                        .layoutWeight(1)
                        .alignItems(HorizontalAlign.Start)

                        AppIcon({ iconResource: $r('app.media.ic_chevron_right'), iconSize: 18, iconColor: this.theme.textMuted })
                      }
                      .layoutWeight(1)
                      .onClick(() => this.openRecentPlaylist(entry))
                    }
                    .width('100%')
                    .padding(12)
                    .backgroundColor(this.theme.surface)
                    .borderRadius(this.theme.radiusCard)
                    .border({ width: 1, color: this.theme.border })
                  }, (entry: RecentPlaylistEntry) => `${entry.originPlatform}_${entry.originId || entry.id}`)
                }
                .width('100%')
              }

              // 末尾透明占位：内容可滚到悬浮 Dock 后方，最后一项不被遮挡。
              Column()
                .width('100%')
                .height(this.dockBottomInset())
            }
            .padding({ left: 16, right: 16, top: this.safeTopVp + 64 })
          }
          .width('100%')
          .height('100%')
          .align(Alignment.Top)
          .onScroll((_x: number, y: number) => this.onContentScroll(y))
          .onReachStart(() => this.onContentReachStart())
          }
          }
        }
        .width('100%')
        .height('100%')

        // 顶部悬浮毛玻璃：搜索栏 + 首页分类。列表从其背后穿过，不预留实色头部。
        Stack({ alignContent: Alignment.TopStart }) {
          this.edgeBlurStack('top', this.topScrolled, this.topBlurHeight(), false)
          Column() {
          Row({ space: 10 }) {
            if (this.searchMode) {
              TextInput({ placeholder: '搜索歌曲、歌手或专辑...', text: this.searchQuery })
                .layoutWeight(1)
                .height(38)
                .fontSize(13.5)
                .fontColor(this.theme.textPrimary)
                .placeholderColor(this.theme.textMuted)
                .backdropBlur(this.glassBlurRadius())
                .backgroundColor(this.glassTintColor())
                .linearGradient({ direction: GradientDirection.Top, colors: this.glassHighlight() })
                .border({ width: 1, color: this.glassBorderColor() })
                .borderRadius(19)
                .clip(true)
                .onChange((v: string) => {
                  this.searchQuery = v;
                })
                .onSubmit(() => {
                  void this.runSearch();
                })

              Text('搜索')
                .fontSize(13.5)
                .fontWeight(FontWeight.Bold)
                .fontColor(this.theme.primary)
                .onClick(() => {
                  void this.runSearch();
                })

              Text('取消')
                .fontSize(13)
                .fontColor(this.theme.textSecondary)
                .onClick(() => {
                  this.setSearchMode(false);
                })
            } else {
              Row({ space: 8 }) {
                AppIcon({ iconResource: $r('app.media.ic_search'), iconSize: 16, iconColor: this.theme.textMuted })
                Text('搜索歌曲、歌手或专辑...')
                  .fontSize(13)
                  .fontColor(this.theme.textSecondary)
              }
              .layoutWeight(1)
              .height(38)
              .padding({ left: 14, right: 14 })
              .backdropBlur(this.glassBlurRadius())
              .backgroundColor(this.glassTintColor())
              .linearGradient({ direction: GradientDirection.Top, colors: this.glassHighlight() })
              .border({ width: 1, color: this.glassBorderColor() })
              .borderRadius(19)
              .clip(true)
              .onClick(() => {
                this.setSearchMode(true);
              })

              Row() {
                AppIcon({ iconResource: $r('app.media.ic_settings'), iconSize: 20, iconColor: this.theme.textPrimary })
              }
              .width(38)
              .height(38)
              .borderRadius(19)
              .justifyContent(FlexAlign.Center)
              .backdropBlur(this.glassBlurRadius())
              .backgroundColor(this.glassTintColor())
              .linearGradient({ direction: GradientDirection.Top, colors: this.glassHighlight() })
              .border({ width: 1, color: this.glassBorderColor() })
              .clip(true)
              .onClick(() => {
                this.setSettingsVisible(true);
              })
            }
          }
          .width('100%')
          .padding({ left: 16, right: 16, top: 10 + this.safeTopVp, bottom: 8 })

          if (!this.searchMode && this.rootTab === 'home') {
            Row({ space: 8 }) {
              Scroll() {
                Stack({ alignContent: Alignment.Start }) {
                  // 选中滑块：位置/宽度由各标签 onAreaChange 测量，切换时平滑滑动。
                  Row()
                    .height(31)
                    .borderRadius(this.theme.radiusPill)
                    .backgroundColor(this.theme.primary)
                    .position({ x: this.catIndicatorX, y: 0 })
                    .width(this.catIndicatorW)
                    .animation({
                      duration: this.catIndicatorReady ? 280 : 0,
                      curve: Curve.EaseInOut,
                    })

                  Row({ space: 8 }) {
                    ForEach(HOME_CATEGORIES, (cat: string, idx: number) => {
                      Text(cat)
                        .fontSize(13.5)
                        .fontWeight(this.homeCatIndex === idx ? FontWeight.Bold : FontWeight.Normal)
                        .fontColor(this.homeCatIndex === idx ? this.theme.textOnPrimary : this.theme.textSecondary)
                        .padding({ left: 14, right: 14, top: 6, bottom: 6 })
                        .borderRadius(this.theme.radiusPill)
                        .animation({ duration: 240, curve: Curve.EaseOut })
                        .onAreaChange((_oldValue: Area, newValue: Area) => {
                          const x = Number(newValue.position.x);
                          const w = Number(newValue.width);
                          const rect: CatRect = { x, w };
                          this.catRects[idx] = rect;
                          if (idx === this.homeCatIndex) {
                            this.catIndicatorX = x;
                            this.catIndicatorW = w;
                            this.catIndicatorReady = true;
                          }
                        })
                        .onClick(() => this.selectCategory(idx))
                    })
                  }
                  .padding({ left: 10, right: 10 })
                }
              }
              .scrollable(ScrollDirection.Horizontal)
              .scrollBar(BarState.Off)
              .layoutWeight(1)
              .padding({ top: 5, bottom: 5 })
              .borderRadius(20)
              .clip(true)
              .backdropBlur(this.glassBlurRadius())
              .backgroundColor(this.glassTintColor())
              .linearGradient({ direction: GradientDirection.Top, colors: this.glassHighlight() })
              .border({ width: 1, color: this.glassBorderColor() })

              Text('换一批')
                .fontSize(12)
                .fontWeight(FontWeight.Medium)
                .fontColor(this.theme.primary)
                .padding({ left: 12, right: 12, top: 8, bottom: 8 })
                .borderRadius(16)
                .backdropBlur(this.glassBlurRadius())
                .backgroundColor(this.glassTintColor())
                .linearGradient({ direction: GradientDirection.Top, colors: this.glassHighlight() })
                .border({ width: 1, color: this.glassBorderColor() })
                .onClick(() => {
                  if (HOME_CATEGORIES[this.homeCatIndex] === '推荐') {
                    this.recForceNext = true;
                  }
                  void this.loadHomeCategory(HOME_CATEGORIES[this.homeCatIndex]);
                })
            }
            .width('100%')
            .padding({ left: 16, right: 16, bottom: 10 })
          }
          }
          .width('100%')
          .padding({ bottom: this.topScrolled ? 30 : 10 })
        }
        .width('100%')
        .position({ x: 0, y: 0 })
        // 顶部容器仅搜索/分类可交互，空白 padding 区域穿透给下方列表。
        .hitTestBehavior(HitTestMode.Transparent)

        // 底部不再叠加列表渐变遮罩：播放控件与 Tab 各自使用独立液态玻璃胶囊，中间留白。

        // 底部悬浮 Dock：播放器与 Tab 为两个独立液态玻璃胶囊，中间留白，不合并。
        Column({ space: 12 }) {
          // MiniPlayer floating glass card
          Column() {
          Row({ space: 12 }) {
            // 封面 + 歌名 + 中间弹性留白整体可点展开；右侧播放/下一首按钮独立响应。
            Row({ space: 12 }) {
              Image(this.currentTrack?.coverUrl || $r('app.media.startIcon'))
                .width(42)
                .height(42)
                .borderRadius(10)
                .backgroundColor(this.theme.surfaceSoft)

              Column({ space: 2 }) {
                Text(this.currentTrack ? this.currentTrack.title : '音響再生装置 〇一')
                  .fontSize(13.5)
                  .fontWeight(FontWeight.Bold)
                  .fontColor(this.theme.textPrimary)
                  .maxLines(1)
                  .textOverflow({ overflow: TextOverflow.Ellipsis })
                Text(this.currentTrack ? this.currentTrack.artist : '下滑首页发现喜欢的旋律')
                  .fontSize(11)
                  .fontColor(this.theme.textSecondary)
                  .maxLines(1)
              }
              .layoutWeight(1)
              .alignItems(HorizontalAlign.Start)
            }
            .layoutWeight(1)
            .onClick(() => {
              if (this.currentTrack) {
                this.setFullPlayerVisible(true);
              }
            })

            Row() {
              AppIcon({
                iconResource: this.isPlaying ? $r('app.media.ic_pause') : $r('app.media.ic_play'),
                iconSize: 18,
                iconColor: this.theme.primary,
              })
            }
            .width(36)
            .height(36)
            .borderRadius(18)
            .justifyContent(FlexAlign.Center)
            .backgroundColor(this.theme.primarySoft)
            .onClick(() => {
              void AudioPlayerService.getInstance().togglePlayPause();
            })

            Row() {
              AppIcon({ iconResource: $r('app.media.ic_next'), iconSize: 20, iconColor: this.theme.textSecondary })
            }
            .width(36)
            .height(36)
            .borderRadius(18)
            .justifyContent(FlexAlign.Center)
            .onClick(() => {
              void AudioPlayerService.getInstance().playNext();
            })
          }
            .width('100%')
            .padding({ left: 14, right: 14, top: 10, bottom: 10 })
            .borderRadius(22)
            .clip(true)
          }
          .width('88%')
          .alignSelf(ItemAlign.Center)
          .borderRadius(22)
          .backdropBlur(this.glassBlurRadius())
          .backgroundColor(this.glassTintColor())
          .linearGradient({ direction: GradientDirection.Top, colors: this.glassHighlight() })
          .border({ width: 1, color: this.glassBorderColor() })
          .shadow({
            radius: 14,
            color: withAlpha('#2A1B5E', this.theme.isDark ? 0.35 : 0.08),
            offsetX: 0,
            offsetY: 5,
          })
        // 自绘 Tab 胶囊：背板与顶部搜索栏 / 迷你栏同一套浅色玻璃，不挂官方悬浮壳材料。
        Column() {
          Row() {
            this.dockTabItem('首页', $r('app.media.ic_home'), 'home')
            this.dockTabItem('播客', $r('app.media.ic_podcast'), 'podcast')
            this.dockTabItem('我的', $r('app.media.ic_user'), 'mine')
          }
          .width('100%')
          .height(58)
          .borderRadius(29)
          .clip(true)
        }
        .height(58)
        .width('88%')
        .alignSelf(ItemAlign.Center)
        .borderRadius(29)
        .backdropBlur(this.glassBlurRadius())
        .backgroundColor(this.glassTintColor())
        .linearGradient({ direction: GradientDirection.Top, colors: this.glassHighlight() })
        .border({ width: 1, color: this.glassBorderColor() })
        .shadow({
          radius: 14,
          color: withAlpha('#2A1B5E', this.theme.isDark ? 0.35 : 0.08),
          offsetX: 0,
          offsetY: 5,
        })
        .hitTestBehavior(HitTestMode.Transparent)
        }
        .width('100%')
        .padding({ left: 28, right: 28, bottom: 10 + this.safeBottomVp })
        }
      }
      .width('100%')
      .height('100%')
      .backgroundColor(this.theme.bgBase)

      // Fullscreen Playlist Detail Overlay
      if (this.getActivePlaylist() !== null) {
        PlaylistDetailSheet({
          theme: this.theme,
          playlist: this.getActivePlaylist()!,
          settings: this.settings,
          currentTrack: this.currentTrack,
          isPlaying: this.isPlaying,
          onClose: () => {
            this.setActivePlaylist('');
          },
          onPlayTrack: (t: TrackItem, q: TrackItem[]) => {
            // 留在歌单页播放，由底部迷你播放条控制；点迷你条再进全屏。
            this.playTrack(t, q);
          },
          onUpdatePlaylist: (updated: UserPlaylist) => {
            const next = this.playlists.map((p: UserPlaylist) => (p.id === updated.id ? updated : p));
            this.playlists = next;
            StorageService.getInstance().savePlaylists(next);
            if (this.tempPlaylist && this.tempPlaylist.id === updated.id) {
              this.tempPlaylist = updated;
            }
          },
          onToggleFavoritePlaylist: (pl: UserPlaylist) => this.togglePlaylistFavorite(pl),
          candidatePlaylists: this.playlists,
          candidateFavorites: this.favorites,
          candidateRecent: this.recentTracks,
          onAddToPlaylist: (t: TrackItem, id: string) => this.addTrackToPlaylist(t, id),
          onAddToFavorites: (tracks: TrackItem[]) => this.addTracksToFavorites(tracks),
          onAddTracksToPlaylist: (tracks: TrackItem[], id: string) => this.addTracksToPlaylist(tracks, id),
          onTogglePlay: () => {
            void AudioPlayerService.getInstance().togglePlayPause();
          },
          onNext: () => {
            void AudioPlayerService.getInstance().playNext();
          },
          onOpenPlayer: () => {
            this.setFullPlayerVisible(true);
          },
          simpleMode: this.activePlaylistId.startsWith('virtual_'),
          showRemove: this.activePlaylistId === 'virtual_cache',
          showClear: this.activePlaylistId === 'virtual_cache',
          showExportAll: this.activePlaylistId === 'virtual_cache',
          exportLabel: '导出',
          onRemoveTrack: (t: TrackItem) => this.removeCachedFromList(t),
          onClearAll: () => this.clearCachedFromList(),
          onExportAll: () => {
            this.exportAllCached();
          },
          favoriteIds: this.favorites.map((f: TrackItem) => f.id),
          onToggleFavoriteTrack: (t: TrackItem) => this.toggleFavoriteTrack(t),
        })
        .transition(sheetTransition())
      }

      // Create Local Playlist Dialog
      if (this.createPlaylistVisible) {
        Stack() {
          Column()
            .width('100%')
            .height('100%')
            .backgroundColor('rgba(24,18,48,0.45)')
            .onClick(() => this.setCreatePlaylistVisible(false))

          Column({ space: 16 }) {
            Text('新建本地歌单')
              .fontSize(16)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.theme.textPrimary)
              .width('100%')

            TextInput({ placeholder: '输入歌单名称...', text: this.newPlaylistName })
              .width('100%')
              .height(44)
              .fontSize(14)
              .fontColor(this.theme.textPrimary)
              .placeholderColor(this.theme.textMuted)
              .backgroundColor(this.theme.surfaceSoft)
              .borderRadius(12)
              .border({ width: 1, color: this.theme.border })
              .padding({ left: 14, right: 14 })
              .defaultFocus(true)
              .onChange((v: string) => {
                this.newPlaylistName = v;
              })
              .onSubmit(() => this.createPlaylist())

            Row({ space: 12 }) {
              Text('取消')
                .layoutWeight(1)
                .height(42)
                .textAlign(TextAlign.Center)
                .fontSize(14)
                .fontColor(this.theme.textSecondary)
                .backgroundColor(this.theme.surfaceSoft)
                .borderRadius(this.theme.radiusPill)
                .onClick(() => this.setCreatePlaylistVisible(false))
              Text('创建')
                .layoutWeight(1)
                .height(42)
                .textAlign(TextAlign.Center)
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .fontColor(this.theme.textOnPrimary)
                .backgroundColor(this.theme.primary)
                .borderRadius(this.theme.radiusPill)
                .onClick(() => this.createPlaylist())
            }
            .width('100%')
          }
          .width('82%')
          .padding(20)
          .backgroundBlurStyle(BlurStyle.COMPONENT_THICK, {
            colorMode: this.theme.isDark ? ThemeColorMode.DARK : ThemeColorMode.LIGHT,
            adaptiveColor: AdaptiveColor.AVERAGE,
            scale: 1.0,
          })
          .backgroundColor(withAlpha(this.theme.surface, this.theme.isDark ? 0.38 : 0.55))
          .borderRadius(22)
          .border({ width: 1, color: this.theme.border })
          .clip(true)
          .transition(
            TransitionEffect.translate({ y: 24 })
              .combine(TransitionEffect.opacity(0))
              .animation({ duration: 260, curve: Curve.EaseOut })
          )
        }
        .width('100%')
        .height('100%')
        .transition(TransitionEffect.OPACITY)
      }

      // Import Wizard Overlay
      if (this.importVisible) {
        ImportWizardSheet({
          theme: this.theme,
          settings: this.settings,
          onClose: () => {
            this.setImportVisible(false);
          },
          onImported: (pl: UserPlaylist) => {
            const next = [pl].concat(this.playlists);
            this.playlists = next;
            StorageService.getInstance().savePlaylists(next);
            this.setImportVisible(false);
            this.setActivePlaylist(pl.id);
          },
        })
        .transition(sheetTransition())
      }

      // Settings Overlay
      if (this.settingsVisible) {
        SettingsSheet({
          theme: this.theme,
          settings: this.settings,
          onClose: () => {
            this.setSettingsVisible(false);
          },
          onSaveSettings: (next: AppSettings) => this.saveSettings(next),
        })
        .transition(sheetTransition())
      }

      // Fullscreen Vinyl Player Overlay
      if (this.fullPlayerVisible && this.currentTrack) {
        FullPlayerSheet({
          theme: this.theme,
          track: this.currentTrack,
          isPlaying: this.isPlaying,
          positionMs: this.positionMs,
          durationMs: this.durationMs,
          lyrics: this.lyrics,
          bilingualSubtitles: this.bilingualSubtitles,
          translatingPodcast: this.translatingPodcast,
          translateStatus: this.translateStatus,
          translateError: this.translateError,
          asrAvailable: (this.settings.asrApiKey || '').trim().length > 0,
          asrBusy: this.asrBusy,
          asrStatus: this.asrStatus,
          asrError: this.asrError,
          onAsrTranscribe: () => {
            void this.transcribeCurrentPodcast();
          },
          onOpenSettings: () => {
            this.setFullPlayerVisible(false);
            this.setSettingsVisible(true);
          },
          onSearchArtist: (artist: string) => {
            this.setFullPlayerVisible(false);
            this.rootTab = 'home';
            this.searchQuery = artist;
            this.setSearchMode(true);
            void this.runSearch();
          },
          settings: this.settings,
          isFavorite: this.isFavoriteTrack(this.currentTrack),
          queue: this.queue,
          errorText: this.playerErrorText,
          errorDetail: this.playerErrorDetail,
          isLoading: this.playerLoading,
          onClose: () => {
            this.setFullPlayerVisible(false);
          },
          onTogglePlay: () => {
            void AudioPlayerService.getInstance().togglePlayPause();
          },
          onNext: () => {
            void AudioPlayerService.getInstance().playNext();
          },
          onPrev: () => {
            void AudioPlayerService.getInstance().playPrevious();
          },
          onRetry: () => {
            void AudioPlayerService.getInstance().retryPlayback();
          },
          onSeek: (ms: number) => {
            AudioPlayerService.getInstance().seekToMs(ms);
          },
          onCycleRepeat: () => this.cycleRepeatMode(),
          onCycleRate: () => this.cyclePlaybackRate(),
          onToggleFavorite: () => this.toggleFavoriteCurrent(),
          onChangeSubMode: (mode: SubtitleDisplayMode) => {
            this.saveSettings({
              themeId: this.settings.themeId,
              followSystemDark: this.settings.followSystemDark,
              lightThemeId: this.settings.lightThemeId,
              darkThemeId: this.settings.darkThemeId,
              repeatMode: this.settings.repeatMode,
              mscdSiteUrl: this.settings.mscdSiteUrl,
              mscdMetingBaseUrl: this.settings.mscdMetingBaseUrl,
              mscdNeteaseBaseUrl: this.settings.mscdNeteaseBaseUrl,
              mscdQuality: this.settings.mscdQuality,
              asrApiKey: this.settings.asrApiKey,
              asrBaseUrl: this.settings.asrBaseUrl,
              asrModel: this.settings.asrModel,
              asrProvider: this.settings.asrProvider,
              translateProvider: this.settings.translateProvider,
              translateApiKey: this.settings.translateApiKey,
              translateBaseUrl: this.settings.translateBaseUrl,
              translateModel: this.settings.translateModel,
              subtitleDisplayMode: mode,
              playbackRate: this.settings.playbackRate,
              autoCheckUpdate: this.settings.autoCheckUpdate,
              podcastIndexApiKey: this.settings.podcastIndexApiKey,
              podcastIndexApiSecret: this.settings.podcastIndexApiSecret,
            });
          },
          onTranslatePodcast: (manual: boolean) => {
            void this.translateCurrentPodcast(manual);
          },
          onSelectQueueTrack: (t: TrackItem) => this.playTrack(t, this.queue),
          onRemoveQueueTrack: (idx: number) => {
            AudioPlayerService.getInstance().removeFromQueue(idx);
          },
          onMoveQueueItem: (from: number, to: number) => {
            AudioPlayerService.getInstance().moveQueueItem(from, to);
          },
          cached: this.isCurrentCached(),
          caching: this.cachingId.length > 0 && this.cachingId === this.currentTrack?.id,
          cacheProgress: this.cacheProgress,
          onCache: () => {
            void this.cacheCurrentTrack();
          },
        })
        .transition(sheetTransition())
      }

      if (this.cacheSheetVisible) {
        this.cacheManagerSheet()
      }

      if (this.sourcePickerVisible) {
        SourcePickerSheet({
          title: this.sourcePickerGroup ? this.sourcePickerGroup.title : '选择音源',
          sources: this.sourcePickerSources,
          theme: this.theme,
          onPick: (src: TrackItem) => this.pickSource(src),
          onClose: () => {
            this.sourcePickerVisible = false;
          },
        })
        .transition(sheetTransition())
      }

      // 搜索结果快捷“加入歌单”选择弹层。
      if (this.addToPlaylistVisible) {
        Stack() {
          Column()
            .width('100%')
            .height('100%')
            .backgroundColor('rgba(24,18,48,0.45)')
            .transition(TransitionEffect.OPACITY.animation({ duration: 260, curve: Curve.EaseOut }))
            .onClick(() => this.closeAddToPlaylistSheet())

          Column({ space: 14 }) {
            Text(`加入歌单 · ${this.addToPlaylistTracks.length} 首`)
              .fontSize(15)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.theme.textPrimary)
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .width('100%')

            if (this.localPlaylists().length === 0) {
              Text('还没有自建歌单，可先在“我的”页新建')
                .fontSize(13)
                .fontColor(this.theme.textSecondary)
                .width('100%')
                .textAlign(TextAlign.Center)
                .padding({ top: 20, bottom: 20 })
            } else {
              List({ space: 10 }) {
                ForEach(this.localPlaylists(), (pl: UserPlaylist) => {
                  ListItem() {
                    Row({ space: 12 }) {
                      if (StorageService.normalizePlaylistCover(pl.coverUrl)) {
                        Image(StorageService.normalizePlaylistCover(pl.coverUrl))
                          .width(44)
                          .height(44)
                          .borderRadius(10)
                          .objectFit(ImageFit.Cover)
                      } else {
                        Column() {
                          AppIcon({ iconResource: $r('app.media.ic_music_note'), iconSize: 19, iconColor: this.theme.primary })
                        }
                        .width(44)
                        .height(44)
                        .borderRadius(10)
                        .backgroundColor(this.theme.primarySoft)
                        .justifyContent(FlexAlign.Center)
                      }
                      Column({ space: 2 }) {
                        Text(pl.name)
                          .fontSize(14)
                          .fontWeight(FontWeight.Bold)
                          .fontColor(this.theme.textPrimary)
                          .maxLines(1)
                        Text(`${pl.items.length} 首`)
                          .fontSize(11.5)
                          .fontColor(this.theme.textSecondary)
                      }
                      .layoutWeight(1)
                      .alignItems(HorizontalAlign.Start)
                    }
                    .width('100%')
                    .padding(10)
                    .backgroundColor(this.theme.surfaceSoft)
                    .borderRadius(12)
                    .onClick(() => {
                      this.addTracksToPlaylist(this.addToPlaylistTracks, pl.id);
                      this.closeAddToPlaylistSheet();
                    })
                  }
                }, (pl: UserPlaylist) => pl.id)
              }
              .height(280)
            }

            Text('取消')
              .width('100%')
              .height(42)
              .textAlign(TextAlign.Center)
              .fontSize(14)
              .fontColor(this.theme.textSecondary)
              .backgroundColor(this.theme.surfaceSoft)
              .borderRadius(this.theme.radiusPill)
              .onClick(() => this.closeAddToPlaylistSheet())
          }
          .width('86%')
          .padding(20)
          .backgroundBlurStyle(BlurStyle.COMPONENT_THICK, {
            colorMode: this.theme.isDark ? ThemeColorMode.DARK : ThemeColorMode.LIGHT,
            adaptiveColor: AdaptiveColor.AVERAGE,
            scale: 1.0,
          })
          .backgroundColor(withAlpha(this.theme.surface, this.theme.isDark ? 0.38 : 0.55))
          .borderRadius(22)
          .border({ width: 1, color: this.theme.border })
          .clip(true)
          .transition(
            TransitionEffect.translate({ y: 24 })
              .combine(TransitionEffect.opacity(0))
              .animation({ duration: 260, curve: Curve.EaseOut })
          )
        }
        .width('100%')
        .height('100%')
        .transition(TransitionEffect.OPACITY.animation({ duration: 260, curve: Curve.EaseOut }))
      }

      // EVA-01 Boot Splash
      if (this.bootSplashVisible) {
        EvaBootSplash({
          onFinished: () => {
            animateTo({ duration: 300, curve: Curve.EaseOut }, () => {
              this.bootSplashVisible = false;
            });
          },
        })
        .transition(fadeTransition())
      }
    }
    .width('100%')
    .height('100%')
  }
}
