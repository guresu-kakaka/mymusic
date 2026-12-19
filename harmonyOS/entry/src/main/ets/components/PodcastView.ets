import { i18n } from '../service/I18n';
import {
  formatDurationMs,
  PodcastEpisode,
  PodcastFeed,
  PodcastLanguage,
  ThemePalette,
  TrackItem,
} from '../model/Types';
import {
  ALL_CURATED_PODCASTS,
  DEFAULT_PODCAST_FEEDS,
  episodeToTrack,
  fetchFeedEpisodes,
  searchPodcastDirectory,
  PodcastDirectoryEntry,
} from '../service/PodcastService';
import uiMaterial from '@ohos.arkui.uiMaterial';
import { AppIcon } from './AppIcon';
import { backDispatcher } from '../service/BackDispatcher';
import { promptAction } from '@kit.ArkUI';

type PodcastSubTab = 'all' | 'zh' | 'en' | 'ja' | 'library';

/** 相对发布时间：今天 / 昨天 / N天前 / M/D。 */
function formatPubDate(ms: number): string {
  if (!ms) {
    return '';
  }
  const diffDays = Math.floor((Date.now() - ms) / 86400000);
  if (diffDays <= 0) {
    return i18n.str($r('app.string.podcastview_001'));
  }
  if (diffDays === 1) {
    return i18n.str($r('app.string.podcastview_002'));
  }
  if (diffDays < 7) {
    return i18n.format($r('app.string.podcastview_003'), diffDays);
  }
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function langLabel(lang: PodcastLanguage): string {
  if (lang === 'zh') {
    return i18n.str($r('app.string.podcastview_004'));
  }
  if (lang === 'ja') {
    return i18n.str($r('app.string.podcastview_005'));
  }
  return i18n.str($r('app.string.podcastview_006'));
}

function langColor(lang: PodcastLanguage): string {
  if (lang === 'zh') {
    return '#1A9E6C';
  }
  if (lang === 'ja') {
    return '#E85C66';
  }
  return '#6656E0';
}

function langSoft(lang: PodcastLanguage): string {
  if (lang === 'zh') {
    return '#E3F6EE';
  }
  if (lang === 'ja') {
    return '#FDECEE';
  }
  return '#EFEAFF';
}

function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) {
    return hex;
  }
  const a = Math.max(0, Math.min(255, Math.round(alpha * 255)));
  const ah = a.toString(16).padStart(2, '0').toUpperCase();
  return `#${ah}${clean.toUpperCase()}`;
}

interface CuratedFilter {
  id: string;
  label: string;
}

const CURATED_FILTERS: CuratedFilter[] = [
  { id: 'all', label: i18n.str($r('app.string.podcastview_007')) },
  { id: 'zh', label: i18n.str($r('app.string.common_011')) },
  { id: 'en', label: i18n.str($r('app.string.common_012')) },
  { id: 'ja', label: i18n.str($r('app.string.common_013')) },
];

@Component
export struct PodcastView {
  @Prop theme: ThemePalette;
  @Prop feeds: PodcastFeed[];
  @Prop podcastIndexApiKey: string = '';
  @Prop podcastIndexApiSecret: string = '';
  // 底部悬浮 Dock（迷你条+Tab）占位高度，由 Index 按播放状态与安全区计算。
  @Prop bottomInset: number = 150;
  onSaveFeeds: (next: PodcastFeed[]) => void = () => {};
  onPlayEpisode: (track: TrackItem, queue: TrackItem[]) => void = () => {};
  // 播客库点击节目：把单集列表交给外层歌单详情弹层（单曲/全部播放）。
  onOpenEpisodeList: (title: string, subtitle: string, cover: string, tracks: TrackItem[]) => void = () => {};
  onOpenSettings: () => void = () => {};

  @State subTab: PodcastSubTab = 'all';
  @State selectedFeedId: string = '';
  @State episodes: PodcastEpisode[] = [];
  @State loading: boolean = false;
  @State loadError: boolean = false;
  @State customRssUrl: string = '';
  @State orderSheetVisible: boolean = false;
  @State dirQuery: string = '';
  @State dirSearching: boolean = false;
  @State dirSearched: boolean = false;
  @State dirEntries: PodcastDirectoryEntry[] = [];
  @State dirAppleError: string = '';
  @State dirIndexError: string = '';
  @State dirIndexConfigured: boolean = false;
  @State curatedLang: PodcastLanguage | 'all' = 'all';
  // 正在拉取单集的节目 id（行内 loading，防止重复点击）。
  @State openingFeedId: string = '';
  private unregisterBack: (() => void) | null = null;
  // 各频道已拉取的单集（按发布时间倒序）；排序变化时本地轮转重排，避免重复网络请求。
  private feedEpisodeCache: Map<string, PodcastEpisode[]> = new Map<string, PodcastEpisode[]>();

  private podcastGlass(): uiMaterial.ImmersiveMaterial {
    return new uiMaterial.ImmersiveMaterial({
      style: uiMaterial.ImmersiveStyle.THIN,
      materialColor: withAlpha(this.theme.surface, this.theme.isDark ? 0.30 : 0.48),
      colorInvert: false,
      applyShadow: false,
      interactive: true,
      lightEffect: { color: '#FFFFFF' },
    });
  }

  aboutToAppear(): void {
    // 系统返回：排序弹层 / 单频道详情优先逐级退出，否则不消费（交给 Index）。
    this.unregisterBack = backDispatcher.register(() => {
      if (this.orderSheetVisible) {
        this.orderSheetVisible = false;
        return true;
      }
      if (this.dirSearched) {
        this.clearDirectorySearch();
        return true;
      }
      if (this.selectedFeedId) {
        this.selectedFeedId = '';
        void this.loadEpisodes();
        return true;
      }
      return false;
    });
    void this.loadEpisodes();
  }

  aboutToDisappear(): void {
    if (this.unregisterBack) {
      this.unregisterBack();
      this.unregisterBack = null;
    }
  }

  private async loadEpisodes(): Promise<void> {
    if (this.loading) {
      return;
    }
    this.loading = true;
    this.loadError = false;
    try {
      const targets = this.selectedFeedId
        ? this.orderedFeeds().filter((f: PodcastFeed) => f.id === this.selectedFeedId)
        : this.orderedFeeds();
      // 并发拉取所有订阅源；每个源内部先按发布时间倒序，再按频道顺序轮转聚合。
      const lists: PodcastEpisode[][] = await Promise.all(
        targets.map((f: PodcastFeed) => fetchFeedEpisodes(f, this.selectedFeedId ? 15 : 4))
      );
      for (let i = 0; i < targets.length; i++) {
        const sorted = lists[i].slice().sort((a: PodcastEpisode, b: PodcastEpisode) => b.pubDateMs - a.pubDateMs);
        this.feedEpisodeCache.set(targets[i].id, sorted);
      }
      this.assembleFromOrder(targets);
    } catch (err) {
      this.loadError = true;
    } finally {
      this.loading = false;
    }
  }

  // 对齐安卓：聚合视图按用户频道顺序，每轮每源取最新一集，共 3 轮（round-robin）。
  private assembleFromOrder(ordered: PodcastFeed[]): void {
    if (this.selectedFeedId) {
      this.episodes = this.feedEpisodeCache.get(this.selectedFeedId) ?? [];
      return;
    }
    const rr: PodcastEpisode[] = [];
    const rounds = 3;
    for (let r = 0; r < rounds; r++) {
      for (let i = 0; i < ordered.length; i++) {
        const list = this.feedEpisodeCache.get(ordered[i].id);
        if (list && r < list.length) {
          rr.push(list[r]);
        }
      }
    }
    this.episodes = rr;
  }

  private isSubscribed(feedId: string): boolean {
    for (let i = 0; i < this.feeds.length; i++) {
      if (this.feeds[i].id === feedId) {
        return true;
      }
    }
    return false;
  }

  private filteredCurated(): PodcastFeed[] {
    if (this.curatedLang === 'all') {
      return ALL_CURATED_PODCASTS;
    }
    return ALL_CURATED_PODCASTS.filter((f: PodcastFeed): boolean => f.language === this.curatedLang);
  }

  private toggleSubscribe(feed: PodcastFeed): void {
    if (this.isSubscribed(feed.id)) {
      const next = this.feeds.filter((f) => f.id !== feed.id);
      this.onSaveFeeds(next);
    } else {
      const next = this.feeds.concat([feed]);
      this.onSaveFeeds(next);
    }
  }

  private directoryFeedId(e: PodcastDirectoryEntry): string {
    return `${e.source === 'apple' ? 'apple' : 'pi'}_${e.sourceId}`;
  }

  private normalizeFeedKey(url: string): string {
    return (url || '').trim().replace(/\/+$/, '').toLowerCase();
  }

  // 目录结果可能与已订阅源是同一个 RSS（Apple/Index 重复或手动添加），按 id + feedUrl 双重判定。
  private findSubscribedDirectoryFeed(e: PodcastDirectoryEntry): PodcastFeed | null {
    const dirId = this.directoryFeedId(e);
    const urlKey = this.normalizeFeedKey(e.feedUrl);
    for (let i = 0; i < this.feeds.length; i++) {
      const f = this.feeds[i];
      if (f.id === dirId) {
        return f;
      }
      if (urlKey && this.normalizeFeedKey(f.feedUrl) === urlKey) {
        return f;
      }
    }
    return null;
  }

  private toggleDirectorySubscribe(e: PodcastDirectoryEntry): void {
    const existing = this.findSubscribedDirectoryFeed(e);
    if (existing) {
      this.onSaveFeeds(this.feeds.filter((f) => f.id !== existing.id));
      return;
    }
    const feed: PodcastFeed = {
      id: this.directoryFeedId(e),
      title: e.title,
      author: e.author,
      description: e.description,
      feedUrl: e.feedUrl,
      artworkUrl: e.artworkUrl,
      language: e.language,
      category: e.category || (e.source === 'apple' ? 'Apple Podcasts' : 'Podcast Index'),
      sortOrder: this.feeds.length + 1,
    };
    this.onSaveFeeds(this.feeds.concat([feed]));
  }

  private stripFeedPrefix(title: string): string {
    return title.replace(/^\s*\[(\u4e2d\u6587|\u82f1\u8bed|\u65e5\u8bed|EN|ZH|JA)\]\s*/i, '').trim();
  }

  private directoryToFeed(e: PodcastDirectoryEntry): PodcastFeed {
    return {
      id: this.directoryFeedId(e),
      title: e.title,
      author: e.author,
      description: e.description,
      feedUrl: e.feedUrl,
      artworkUrl: e.artworkUrl,
      language: e.language,
      category: e.category || (e.source === 'apple' ? 'Apple Podcasts' : 'Podcast Index'),
      sortOrder: this.feeds.length + 1,
    };
  }

  // 播客库点节目：未订阅先订阅，拉取最新单集后交给歌单详情弹层。
  private async openFeedEpisodes(feed: PodcastFeed): Promise<void> {
    if (this.openingFeedId.length > 0) {
      return;
    }
    if (!this.isSubscribed(feed.id)) {
      this.onSaveFeeds(this.feeds.concat([feed]));
    }
    this.openingFeedId = feed.id;
    try {
      const list = await fetchFeedEpisodes(feed, 30);
      const sorted = list.slice().sort((a: PodcastEpisode, b: PodcastEpisode) => b.pubDateMs - a.pubDateMs);
      if (sorted.length === 0) {
        promptAction.showToast({ message: i18n.str($r('app.string.podcastview_008')), duration: 1800 });
        return;
      }
      const tracks: TrackItem[] = sorted.map((ep: PodcastEpisode) => episodeToTrack(ep));
      const author = feed.author ? feed.author : i18n.str($r('app.string.common_001'));
      this.onOpenEpisodeList(
        this.stripFeedPrefix(feed.title),
        i18n.format($r('app.string.podcastview_009'), author, tracks.length),
        feed.artworkUrl,
        tracks
      );
    } catch (err) {
      console.error('[Podcast] openFeedEpisodes failed', err);
      promptAction.showToast({ message: i18n.str($r('app.string.podcastview_010')), duration: 1800 });
    } finally {
      this.openingFeedId = '';
    }
  }

  private async runDirectorySearch(): Promise<void> {
    const q = this.dirQuery.trim();
    if (!q || this.dirSearching) {
      return;
    }
    this.dirSearching = true;
    this.dirSearched = true;
    this.dirAppleError = '';
    this.dirIndexError = '';
    try {
      const r = await searchPodcastDirectory(
        q,
        this.podcastIndexApiKey,
        this.podcastIndexApiSecret
      );
      this.dirEntries = r.entries;
      this.dirAppleError = r.appleError;
      this.dirIndexError = r.indexError;
      this.dirIndexConfigured = r.indexConfigured;
    } finally {
      this.dirSearching = false;
    }
  }

  private clearDirectorySearch(): void {
    this.dirSearched = false;
    this.dirEntries = [];
    this.dirAppleError = '';
    this.dirIndexError = '';
    this.dirQuery = '';
  }

  private copyFeed(f: PodcastFeed, order: number): PodcastFeed {
    const copy: PodcastFeed = {
      id: f.id,
      title: f.title,
      author: f.author,
      description: f.description,
      feedUrl: f.feedUrl,
      artworkUrl: f.artworkUrl,
      language: f.language,
      category: f.category,
      sortOrder: order,
    };
    return copy;
  }

  private orderedFeeds(): PodcastFeed[] {
    return this.feeds.slice().sort((a: PodcastFeed, b: PodcastFeed) => a.sortOrder - b.sortOrder);
  }

  private moveFeed(from: number, to: number): void {
    if (from < 0 || to < 0 || from >= this.feeds.length || to >= this.feeds.length) {
      return;
    }
    const next = this.orderedFeeds();
    const item = next[from];
    next.splice(from, 1);
    next.splice(to, 0, item);
    const saved: PodcastFeed[] = next.map((f: PodcastFeed, i: number) => this.copyFeed(f, i));
    this.onSaveFeeds(saved);
    // @Prop 回传是异步的，这里直接用新顺序本地轮转，列表即时刷新。
    if (!this.selectedFeedId && this.feedEpisodeCache.size > 0) {
      this.assembleFromOrder(saved);
    }
  }

  private defaultOrderIndex(id: string): number {
    for (let i = 0; i < DEFAULT_PODCAST_FEEDS.length; i++) {
      if (DEFAULT_PODCAST_FEEDS[i].id === id) {
        return i;
      }
    }
    return -1;
  }

  private resetFeedOrder(): void {
    const builtin: PodcastFeed[] = [];
    const custom: PodcastFeed[] = [];
    this.feeds.forEach((f: PodcastFeed) => {
      if (this.defaultOrderIndex(f.id) >= 0) {
        builtin.push(f);
      } else {
        custom.push(f);
      }
    });
    builtin.sort((a: PodcastFeed, b: PodcastFeed) => {
      return this.defaultOrderIndex(a.id) - this.defaultOrderIndex(b.id);
    });
    const merged = builtin.concat(custom);
    const saved: PodcastFeed[] = merged.map((f: PodcastFeed, i: number) => this.copyFeed(f, i));
    this.onSaveFeeds(saved);
    if (!this.selectedFeedId && this.feedEpisodeCache.size > 0) {
      this.assembleFromOrder(saved);
    }
  }

  private filteredFeeds(): PodcastFeed[] {
    const ordered = this.orderedFeeds();
    if (this.subTab === 'all' || this.subTab === 'library') {
      return ordered;
    }
    return ordered.filter((f) => f.language === this.subTab);
  }

  private filteredEpisodes(): PodcastEpisode[] {
    if (this.subTab === 'all' || this.subTab === 'library') {
      return this.episodes;
    }
    return this.episodes.filter((e) => e.language === this.subTab);
  }

  private langBadge(lang: PodcastLanguage): string {
    if (lang === 'zh') {
      return i18n.str($r('app.string.common_011'));
    }
    if (lang === 'ja') {
      return 'JA';
    }
    return 'EN';
  }

  build() {
    Stack() {
    Column({ space: 12 }) {
      // Sub-tab bar
      Row({ space: 8 }) {
        ForEach(['all', 'zh', 'en', 'ja', 'library'] as PodcastSubTab[], (tab: PodcastSubTab) => {
          Text(
            tab === 'all'
              ? i18n.str($r('app.string.podcastview_007'))
              : tab === 'zh'
                ? i18n.str($r('app.string.common_011'))
                : tab === 'en'
                  ? i18n.str($r('app.string.common_012'))
                  : tab === 'ja'
                    ? i18n.str($r('app.string.common_013'))
                    : i18n.str($r('app.string.podcastview_011'))
          )
            .fontSize(12.5)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.subTab === tab ? this.theme.textOnPrimary : this.theme.textSecondary)
            .backgroundColor(this.subTab === tab ? this.theme.primary : this.theme.surfaceSoft)
            .padding({ left: 12, right: 12, top: 6, bottom: 6 })
            .borderRadius(this.theme.radiusPill)
            .onClick(() => {
              this.subTab = tab;
              this.selectedFeedId = '';
            })
        })
      }
      .width('100%')
      .padding({ left: 16, right: 16 })

      if (this.subTab === 'library') {
        // 播客库：目录搜索（Apple / Podcast Index）+ 自定义 RSS + 精选
        Column({ space: 10 }) {
          Row({ space: 8 }) {
            TextInput({ placeholder: i18n.str($r('app.string.podcastview_012')), text: this.dirQuery })
              .layoutWeight(1)
              .height(38)
              .fontSize(13)
              .fontColor(this.theme.textPrimary)
              .placeholderColor(this.theme.textMuted)
              .backgroundColor(this.theme.surfaceSoft)
              .borderRadius(12)
              .onChange((v: string) => {
                this.dirQuery = v;
              })
              .onSubmit(() => {
                void this.runDirectorySearch();
              })

            Button(i18n.str($r('app.string.common_010')))
              .height(38)
              .padding({ left: 16, right: 16 })
              .backgroundColor(this.theme.primary)
              .fontColor(this.theme.textOnPrimary)
              .fontSize(13)
              .onClick(() => {
                void this.runDirectorySearch();
              })
          }
          .padding({ left: 16, right: 16 })

          if (this.dirSearched) {
            if (!this.dirIndexConfigured) {
              Row({ space: 6 }) {
                Text(i18n.str($r('app.string.podcastview_013')))
                  .fontSize(11)
                  .fontColor(this.theme.textMuted)
                  .layoutWeight(1)
                Text(i18n.str($r('app.string.podcastview_014')))
                  .fontSize(11)
                  .fontWeight(FontWeight.Medium)
                  .fontColor(this.theme.primary)
                  .onClick(() => this.onOpenSettings())
              }
              .width('100%')
              .padding({ left: 16, right: 16 })
            }

            if (this.dirAppleError) {
              Text(this.dirAppleError)
                .fontSize(11)
                .fontColor('#E5484D')
                .width('100%')
                .padding({ left: 16, right: 16 })
            }
            if (this.dirIndexError) {
              Text(this.dirIndexError)
                .fontSize(11)
                .fontColor('#E5484D')
                .width('100%')
                .padding({ left: 16, right: 16 })
            }

            if (this.dirSearching) {
              Column({ space: 8 }) {
                LoadingProgress().width(30).height(30).color(this.theme.primary)
                Text(i18n.str($r('app.string.podcastview_015')))
                  .fontSize(12.5)
                  .fontColor(this.theme.textSecondary)
              }
              .layoutWeight(1)
              .width('100%')
              .justifyContent(FlexAlign.Center)
            } else if (this.dirEntries.length === 0) {
              Column({ space: 8 }) {
                Text(i18n.str($r('app.string.podcastview_016')))
                  .fontSize(14)
                  .fontWeight(FontWeight.Medium)
                  .fontColor(this.theme.textPrimary)
                Text(i18n.str($r('app.string.podcastview_017')))
                  .fontSize(12)
                  .fontColor(this.theme.textMuted)
                Button(i18n.str($r('app.string.podcastview_018')))
                  .height(34)
                  .margin({ top: 4 })
                  .padding({ left: 20, right: 20 })
                  .borderRadius(this.theme.radiusPill)
                  .backgroundColor(this.theme.surfaceSoft)
                  .fontColor(this.theme.textSecondary)
                  .fontSize(12.5)
                  .onClick(() => this.clearDirectorySearch())
              }
              .layoutWeight(1)
              .width('100%')
              .justifyContent(FlexAlign.Center)
              .padding({ left: 32, right: 32 })
            } else {
              List({ space: 10 }) {
                ForEach(this.dirEntries, (entry: PodcastDirectoryEntry) => {
                  ListItem() {
                    Row({ space: 12 }) {
                      Stack({ alignContent: Alignment.Center }) {
                        Image(entry.artworkUrl)
                          .width(52)
                          .height(52)
                          .borderRadius(12)
                          .backgroundColor(this.theme.surfaceSoft)
                          .objectFit(ImageFit.Cover)
                        if (this.openingFeedId === this.directoryFeedId(entry)) {
                          LoadingProgress().width(22).height(22).color('#FFFFFF')
                        } else {
                          Row() {
                            AppIcon({ iconResource: $r('app.media.ic_play'), iconSize: 14, iconColor: '#FFFFFF' })
                          }
                          .width(26)
                          .height(26)
                          .borderRadius(13)
                          .justifyContent(FlexAlign.Center)
                          .backgroundColor('#59000000')
                        }
                      }
                      .width(52)
                      .height(52)
                      Column({ space: 3 }) {
                        Text(entry.title)
                          .fontSize(14)
                          .fontWeight(FontWeight.Bold)
                          .fontColor(this.theme.textPrimary)
                          .maxLines(1)
                          .width('100%')
                        Row({ space: 6 }) {
                          Text(entry.author || i18n.str($r('app.string.podcastview_019')))
                            .fontSize(11.5)
                            .fontColor(this.theme.textSecondary)
                            .maxLines(1)
                            .layoutWeight(1)
                          Text(entry.source === 'apple' ? 'Apple' : 'Index')
                            .fontSize(9.5)
                            .fontWeight(FontWeight.Medium)
                            .fontColor(this.theme.primary)
                            .backgroundColor(this.theme.primarySoft)
                            .padding({ left: 6, right: 6, top: 2, bottom: 2 })
                            .borderRadius(6)
                        }
                        .width('100%')
                        Text(entry.description)
                          .fontSize(11.5)
                          .fontColor(this.theme.textMuted)
                          .maxLines(2)
                          .width('100%')
                      }
                      .layoutWeight(1)
                      .alignItems(HorizontalAlign.Start)

                      if (this.openingFeedId === this.directoryFeedId(entry)) {
                        LoadingProgress().width(24).height(24).color(this.theme.primary).margin({ right: 6 })
                      } else {
                        Button(this.findSubscribedDirectoryFeed(entry) ? i18n.str($r('app.string.podcastview_020')) : i18n.str($r('app.string.podcastview_021')))
                          .height(32)
                          .fontSize(12)
                          .backgroundColor(
                            this.findSubscribedDirectoryFeed(entry)
                              ? this.theme.surfaceSoft
                              : this.theme.primary
                          )
                          .fontColor(
                            this.findSubscribedDirectoryFeed(entry)
                              ? this.theme.textSecondary
                              : this.theme.textOnPrimary
                          )
                          .onClick(() => this.toggleDirectorySubscribe(entry))
                      }
                    }
                    .width('100%')
                    .padding(12)
                    .backgroundColor(this.theme.surface)
                    .borderRadius(this.theme.radiusCard)
                    .border({ width: 1, color: this.theme.border })
                    .onClick(() => {
                      const existing = this.findSubscribedDirectoryFeed(entry);
                      const feed = existing ? existing : this.directoryToFeed(entry);
                      void this.openFeedEpisodes(feed);
                    })
                  }
                }, (entry: PodcastDirectoryEntry) => `${entry.source}_${entry.sourceId}`)

                // 末尾透明占位：最后一项可滚到悬浮 Dock 上方，滚动时内容从玻璃后方穿过。
                ListItem() {
                  Column()
                    .width('100%')
                    .height(this.bottomInset)
                }
              }
              .layoutWeight(1)
              .padding({ left: 16, right: 16 })
            }
          } else {
            Row({ space: 8 }) {
              TextInput({ placeholder: i18n.str($r('app.string.podcastview_022')), text: this.customRssUrl })
                .layoutWeight(1)
                .height(38)
                .fontSize(13)
                .fontColor(this.theme.textPrimary)
                .placeholderColor(this.theme.textMuted)
                .backgroundColor(this.theme.surfaceSoft)
                .borderRadius(12)
                .onChange((v: string) => {
                  this.customRssUrl = v;
                })

              Button(i18n.str($r('app.string.podcastview_023')))
                .height(38)
                .backgroundColor(this.theme.primary)
                .fontColor(this.theme.textOnPrimary)
                .onClick(() => {
                  const url = this.customRssUrl.trim();
                  if (!url.startsWith('http')) {
                    return;
                  }
                  const custom: PodcastFeed = {
                    id: `custom_${Date.now()}`,
                    title: i18n.str($r('app.string.podcastview_024')),
                    author: 'RSS',
                    description: url,
                    feedUrl: url,
                    artworkUrl: '',
                    language: 'en',
                    category: i18n.str($r('app.string.podcastview_025')),
                    sortOrder: this.feeds.length + 1,
                  };
                  this.customRssUrl = '';
                  void this.openFeedEpisodes(custom);
                })
            }
            .padding({ left: 16, right: 16 })

            Text(i18n.str($r('app.string.podcastview_026')))
              .fontSize(11)
              .fontColor(this.theme.textMuted)
              .width('100%')
              .padding({ left: 16, right: 16 })

            Row({ space: 8 }) {
              Text(i18n.str($r('app.string.podcastview_027')))
                .fontSize(14.5)
                .fontWeight(FontWeight.Bold)
                .fontColor(this.theme.textPrimary)
                .layoutWeight(1)
              ForEach(CURATED_FILTERS, (f: CuratedFilter) => {
                Text(f.label)
                  .fontSize(12)
                  .fontWeight(FontWeight.Medium)
                  .fontColor(this.curatedLang === f.id ? this.theme.textOnPrimary : this.theme.textSecondary)
                  .backgroundColor(this.curatedLang === f.id ? this.theme.primary : this.theme.surfaceSoft)
                  .padding({ left: 12, right: 12, top: 6, bottom: 6 })
                  .borderRadius(this.theme.radiusPill)
                  .onClick(() => {
                    this.curatedLang = f.id as PodcastLanguage | 'all';
                  })
              }, (f: CuratedFilter) => f.id)
            }
            .width('100%')
            .padding({ left: 16, right: 16 })

            List({ space: 10 }) {
              if (this.filteredCurated().length === 0) {
                ListItem() {
                  Column({ space: 8 }) {
                    Text(i18n.str($r('app.string.podcastview_028')))
                      .fontSize(13.5)
                      .fontColor(this.theme.textSecondary)
                    Text(i18n.str($r('app.string.podcastview_029')))
                      .fontSize(12)
                      .fontColor(this.theme.textMuted)
                  }
                  .width('100%')
                  .padding({ top: 56, bottom: 56 })
                  .justifyContent(FlexAlign.Center)
                }
              }
              ForEach(this.filteredCurated(), (feed: PodcastFeed) => {
                ListItem() {
                  Row({ space: 12 }) {
                    Stack({ alignContent: Alignment.Center }) {
                      Image(feed.artworkUrl)
                        .width(52)
                        .height(52)
                        .borderRadius(12)
                        .backgroundColor(this.theme.surfaceSoft)
                        .objectFit(ImageFit.Cover)
                      if (this.openingFeedId === feed.id) {
                        LoadingProgress().width(22).height(22).color('#FFFFFF')
                      } else {
                        Row() {
                          AppIcon({ iconResource: $r('app.media.ic_play'), iconSize: 14, iconColor: '#FFFFFF' })
                        }
                        .width(26)
                        .height(26)
                        .borderRadius(13)
                        .justifyContent(FlexAlign.Center)
                        .backgroundColor('#59000000')
                      }
                    }
                    .width(52)
                    .height(52)
                    Column({ space: 3 }) {
                      Text(`[${this.langBadge(feed.language)}] ${feed.title}`)
                        .fontSize(14)
                        .fontWeight(FontWeight.Bold)
                        .fontColor(this.theme.textPrimary)
                        .maxLines(1)
                      Text(feed.description)
                        .fontSize(11.5)
                        .fontColor(this.theme.textSecondary)
                        .maxLines(2)
                    }
                    .layoutWeight(1)
                    .alignItems(HorizontalAlign.Start)

                    if (this.openingFeedId === feed.id) {
                      LoadingProgress().width(24).height(24).color(this.theme.primary).margin({ right: 6 })
                    } else {
                      Button(this.isSubscribed(feed.id) ? i18n.str($r('app.string.podcastview_020')) : i18n.str($r('app.string.podcastview_021')))
                        .height(32)
                        .fontSize(12)
                        .backgroundColor(this.isSubscribed(feed.id) ? this.theme.surfaceSoft : this.theme.primary)
                        .fontColor(this.isSubscribed(feed.id) ? this.theme.textSecondary : this.theme.textOnPrimary)
                        .onClick(() => this.toggleSubscribe(feed))
                    }
                  }
                  .width('100%')
                  .padding(12)
                  .backgroundColor(this.theme.surface)
                  .borderRadius(this.theme.radiusCard)
                  .border({ width: 1, color: this.theme.border })
                  .opacity(this.openingFeedId === feed.id ? 0.7 : 1)
                  .onClick(() => {
                    void this.openFeedEpisodes(feed);
                  })
                }
              })

              // 末尾透明占位：最后一项可滚到悬浮 Dock 上方。
              ListItem() {
                Column()
                  .width('100%')
                  .height(this.bottomInset)
              }
            }
            .layoutWeight(1)
            .padding({ left: 16, right: 16 })
          }
        }
        .layoutWeight(1)
      } else {
        // Horizontal Scrollable "我的播客频道" Shelf
        Column({ space: 8 }) {
          Row() {
            Text(i18n.format($r('app.string.podcastview_030'), this.filteredFeeds().length))
              .fontSize(14.5)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.theme.textPrimary)
            Blank()
            Row({ space: 16 }) {
              Text(i18n.str($r('app.string.podcastview_031')))
                .fontSize(12)
                .fontWeight(FontWeight.Medium)
                .fontColor(this.theme.primary)
                .onClick(() => {
                  this.orderSheetVisible = true;
                })
              Text(i18n.str($r('app.string.podcastview_032')))
                .fontSize(12)
                .fontWeight(FontWeight.Medium)
                .fontColor(this.theme.primary)
                .onClick(() => {
                  this.subTab = 'library';
                })
            }
          }
          .width('100%')
          .padding({ left: 16, right: 16 })

          Scroll() {
            Row({ space: 12 }) {
              ForEach(this.filteredFeeds(), (feed: PodcastFeed) => {
                Column({ space: 6 }) {
                  Stack({ alignContent: Alignment.TopStart }) {
                    Image(feed.artworkUrl)
                      .width(74)
                      .height(74)
                      .borderRadius(16)
                      .border({
                        width: this.selectedFeedId === feed.id ? 2 : 1,
                        color: this.selectedFeedId === feed.id ? this.theme.primary : this.theme.border,
                      })
                      .backgroundColor(this.theme.surfaceSoft)
                    Text(feed.language === 'zh' ? 'ZH' : feed.language === 'ja' ? 'JA' : 'EN')
                      .fontSize(9)
                      .fontWeight(FontWeight.Bold)
                      .fontColor('#FFFFFF')
                      .padding({ left: 5, right: 5, top: 2, bottom: 2 })
                      .borderRadius(6)
                      .backgroundColor(langColor(feed.language))
                      .margin(6)
                  }
                  .width(74)
                  .height(74)

                  Text(feed.title)
                    .width(78)
                    .fontSize(11.5)
                    .fontColor(this.theme.textPrimary)
                    .maxLines(2)
                    .textOverflow({ overflow: TextOverflow.Ellipsis })
                    .textAlign(TextAlign.Center)
                }
                .onClick(() => {
                  this.selectedFeedId = this.selectedFeedId === feed.id ? '' : feed.id;
                  void this.loadEpisodes();
                })
              })
            }
            .padding({ left: 16, right: 16 })
          }
          .scrollable(ScrollDirection.Horizontal)
          .scrollBar(BarState.Off)
        }

        // Latest Episodes List
        Row() {
          Text(this.selectedFeedId
            ? i18n.format($r('app.string.podcastview_033'), this.feeds.find((f: PodcastFeed) => f.id === this.selectedFeedId)?.title ?? '')
            : i18n.str($r('app.string.podcastview_034')))
            .fontSize(14.5)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          Blank()
          if (this.selectedFeedId) {
            Text(i18n.str($r('app.string.podcastview_035')))
              .fontSize(12)
              .fontColor(this.theme.primary)
              .onClick(() => {
                this.selectedFeedId = '';
                void this.loadEpisodes();
              })
          }
        }
        .width('100%')
        .padding({ left: 16, right: 16 })

        if (this.loading) {
          Column({ space: 8 }) {
            LoadingProgress().width(30).height(30).color(this.theme.primary)
            Text(i18n.str($r('app.string.podcastview_036')))
              .fontSize(12.5)
              .fontColor(this.theme.textSecondary)
          }
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
        } else if (this.filteredEpisodes().length === 0) {
          Column({ space: 10 }) {
            Text(this.loadError ? i18n.str($r('app.string.podcastview_037')) : i18n.str($r('app.string.podcastview_038')))
              .fontSize(14)
              .fontWeight(FontWeight.Medium)
              .fontColor(this.theme.textPrimary)
            Text(this.loadError ? i18n.str($r('app.string.podcastview_039')) : i18n.str($r('app.string.podcastview_040')))
              .fontSize(12)
              .fontColor(this.theme.textMuted)
              .textAlign(TextAlign.Center)
            Button(i18n.str($r('app.string.podcastview_041')))
              .height(38)
              .margin({ top: 6 })
              .padding({ left: 24, right: 24 })
              .borderRadius(this.theme.radiusPill)
              .backgroundColor(this.theme.primary)
              .fontColor(this.theme.textOnPrimary)
              .fontSize(13)
              .onClick(() => {
                void this.loadEpisodes();
              })
          }
          .width('100%')
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
          .padding({ left: 32, right: 32 })
        } else {
          List({ space: 10 }) {
            ForEach(this.filteredEpisodes(), (ep: PodcastEpisode) => {
              ListItem() {
                Row({ space: 12 }) {
                  Stack({ alignContent: Alignment.BottomEnd }) {
                    Image(ep.coverUrl)
                      .width(64)
                      .height(64)
                      .borderRadius(14)
                      .backgroundColor(this.theme.surfaceSoft)
                      .objectFit(ImageFit.Cover)
                    Row() {
                      AppIcon({ iconResource: $r('app.media.ic_play'), iconSize: 12, iconColor: '#FFFFFF' })
                    }
                    .width(24)
                    .height(24)
                    .borderRadius(12)
                    .justifyContent(FlexAlign.Center)
                    .backgroundColor('#59000000')
                    .margin(6)
                  }
                  .width(64)
                  .height(64)

                  Column({ space: 4 }) {
                    Row({ space: 6 }) {
                      Text(langLabel(ep.language))
                        .fontSize(10)
                        .fontWeight(FontWeight.Bold)
                        .fontColor(langColor(ep.language))
                        .backgroundColor(langSoft(ep.language))
                        .padding({ left: 7, right: 7, top: 2, bottom: 2 })
                        .borderRadius(7)
                      Text(ep.feedTitle)
                        .fontSize(11)
                        .fontColor(this.theme.textSecondary)
                        .maxLines(1)
                        .textOverflow({ overflow: TextOverflow.Ellipsis })
                        .layoutWeight(1)
                      if (ep.transcriptUrl.length > 0) {
                        Text(i18n.str($r('app.string.podcastview_042')))
                          .fontSize(10)
                          .fontWeight(FontWeight.Bold)
                          .fontColor('#1A9E6C')
                          .backgroundColor('#E3F6EE')
                          .padding({ left: 7, right: 7, top: 2, bottom: 2 })
                          .borderRadius(7)
                      }
                    }
                    .width('100%')

                    Text(ep.title)
                      .fontSize(14)
                      .fontWeight(FontWeight.Bold)
                      .fontColor(this.theme.textPrimary)
                      .maxLines(2)
                      .textOverflow({ overflow: TextOverflow.Ellipsis })

                    Row() {
                      Text(`${formatPubDate(ep.pubDateMs)}${ep.durationMs > 0 ? ` · ${formatDurationMs(ep.durationMs)}` : ''}`)
                        .fontSize(11)
                        .fontColor(this.theme.textMuted)
                        .maxLines(1)
                      Blank()
                      Row({ space: 3 }) {
                        AppIcon({ iconResource: $r('app.media.ic_lyrics'), iconSize: 12, iconColor: this.theme.primary })
                        Text(ep.language === 'zh' ? i18n.str($r('app.string.podcastview_043')) : i18n.str($r('app.string.podcastview_044')))
                          .fontSize(11)
                          .fontColor(this.theme.primary)
                      }
                    }
                    .width('100%')
                  }
                  .layoutWeight(1)
                  .alignItems(HorizontalAlign.Start)
                }
                .width('100%')
                .padding(12)
                .borderRadius(this.theme.radiusCard)
                .clip(true)
                .systemMaterial(this.podcastGlass())
                .backdropBlur(20)
                .backgroundColor(withAlpha(this.theme.surface, this.theme.isDark ? 0.30 : 0.50))
                .border({ width: 1, color: withAlpha('#FFFFFF', this.theme.isDark ? 0.10 : 0.60) })
                .onClick(() => {
                  const allTracks = this.filteredEpisodes().map((x) => episodeToTrack(x));
                  this.onPlayEpisode(episodeToTrack(ep), allTracks);
                })
              }
            })

            // 末尾透明占位：最后一集可滚到悬浮 Dock 上方。
            ListItem() {
              Column()
                .width('100%')
                .height(this.bottomInset)
            }
          }
          .layoutWeight(1)
          .padding({ left: 16, right: 16 })
        }
      }
    }
    .width('100%')
    .height('100%')

      // 频道排序底部弹层：上移 / 下移 / 恢复默认，顺序随订阅一起持久化
      if (this.orderSheetVisible) {
        Column()
          .width('100%')
          .height('100%')
          .backgroundColor('rgba(24,18,48,0.45)')
          .onClick(() => {
            this.orderSheetVisible = false;
          })
          .transition(TransitionEffect.OPACITY.animation({ duration: 200 }))

        Column() {
          Row()
            .width(38)
            .height(4)
            .borderRadius(2)
            .backgroundColor(this.theme.borderStrong)
          Row() {
            Text(i18n.str($r('app.string.podcastview_045')))
              .fontSize(15)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.theme.textPrimary)
            Blank()
            AppIcon({ iconResource: $r('app.media.ic_close'), iconSize: 18, iconColor: this.theme.textSecondary })
              .padding(6)
              .onClick(() => {
                this.orderSheetVisible = false;
              })
          }
          .width('100%')
          .padding({ left: 18, right: 12, top: 8, bottom: 4 })

          Text(i18n.str($r('app.string.podcastview_046')))
            .fontSize(11.5)
            .fontColor(this.theme.textMuted)
            .width('100%')
            .padding({ left: 18, right: 18, bottom: 8 })

          List({ space: 0 }) {
            ForEach(this.orderedFeeds(), (feed: PodcastFeed, idx: number) => {
              ListItem() {
                Row({ space: 10 }) {
                  Image(feed.artworkUrl)
                    .width(42)
                    .height(42)
                    .borderRadius(10)
                    .backgroundColor(this.theme.surfaceSoft)
                    .objectFit(ImageFit.Cover)
                  Column({ space: 3 }) {
                    Text(feed.title)
                      .fontSize(13.5)
                      .fontWeight(FontWeight.Medium)
                      .fontColor(this.theme.textPrimary)
                      .maxLines(1)
                      .textOverflow({ overflow: TextOverflow.Ellipsis })
                      .width('100%')
                    Text(feed.author)
                      .fontSize(11.5)
                      .fontColor(this.theme.textSecondary)
                      .maxLines(1)
                      .textOverflow({ overflow: TextOverflow.Ellipsis })
                      .width('100%')
                  }
                  .layoutWeight(1)
                  .alignItems(HorizontalAlign.Start)

                  AppIcon({ iconResource: $r('app.media.ic_chevron_down'), iconSize: 15, iconColor: this.theme.textMuted })
                    .rotate({ angle: 180 })
                    .padding(6)
                    .opacity(idx > 0 ? 1 : 0.3)
                    .onClick(() => {
                      if (idx > 0) {
                        this.moveFeed(idx, idx - 1);
                      }
                    })
                  AppIcon({ iconResource: $r('app.media.ic_chevron_down'), iconSize: 15, iconColor: this.theme.textMuted })
                    .padding(6)
                    .opacity(idx < this.orderedFeeds().length - 1 ? 1 : 0.3)
                    .onClick(() => {
                      if (idx < this.orderedFeeds().length - 1) {
                        this.moveFeed(idx, idx + 1);
                      }
                    })
                }
                .width('100%')
                .padding({ left: 18, right: 10, top: 6, bottom: 6 })
              }
            }, (feed: PodcastFeed) => feed.id)
          }
          .layoutWeight(1)
          .width('100%')

          Row() {
            Text(i18n.str($r('app.string.podcastview_047')))
              .fontSize(13)
              .fontWeight(FontWeight.Medium)
              .fontColor(this.theme.primary)
              .padding({ left: 18, right: 18, top: 12, bottom: 14 })
              .onClick(() => {
                this.resetFeedOrder();
              })
            Blank()
          }
          .width('100%')
        }
        .width('92%')
        .constraintSize({ maxHeight: 560 })
        .margin({ bottom: 150 })
        .backgroundColor(this.theme.bgBase)
        .borderRadius(20)
        .alignItems(HorizontalAlign.Start)
        .transition(TransitionEffect.translate({ y: 120 }).animation({ duration: 240, curve: Curve.EaseOut }))
      }
    }
    .width('100%')
    .height('100%')
    .alignContent(Alignment.Bottom)
  }
}
