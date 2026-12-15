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
} from '../service/PodcastService';
import uiMaterial from '@ohos.arkui.uiMaterial';
import { AppIcon } from './AppIcon';

type PodcastSubTab = 'all' | 'zh' | 'en' | 'ja' | 'library';

/** 相对发布时间：今天 / 昨天 / N天前 / M/D。 */
function formatPubDate(ms: number): string {
  if (!ms) {
    return '';
  }
  const diffDays = Math.floor((Date.now() - ms) / 86400000);
  if (diffDays <= 0) {
    return '今天';
  }
  if (diffDays === 1) {
    return '昨天';
  }
  if (diffDays < 7) {
    return `${diffDays}天前`;
  }
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function langLabel(lang: PodcastLanguage): string {
  if (lang === 'zh') {
    return 'ZH 中文';
  }
  if (lang === 'ja') {
    return 'JA 日语';
  }
  return 'EN 英语';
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

@Component
export struct PodcastView {
  @Prop theme: ThemePalette;
  @Prop feeds: PodcastFeed[];
  onSaveFeeds: (next: PodcastFeed[]) => void = () => {};
  onPlayEpisode: (track: TrackItem, queue: TrackItem[]) => void = () => {};

  @State subTab: PodcastSubTab = 'all';
  @State selectedFeedId: string = '';
  @State episodes: PodcastEpisode[] = [];
  @State loading: boolean = false;
  @State customRssUrl: string = '';
  @State orderSheetVisible: boolean = false;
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
    void this.loadEpisodes();
  }

  private async loadEpisodes(): Promise<void> {
    if (this.loading) {
      return;
    }
    this.loading = true;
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
    this.loading = false;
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

  private toggleSubscribe(feed: PodcastFeed): void {
    if (this.isSubscribed(feed.id)) {
      const next = this.feeds.filter((f) => f.id !== feed.id);
      this.onSaveFeeds(next);
    } else {
      const next = this.feeds.concat([feed]);
      this.onSaveFeeds(next);
    }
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
      return '中文';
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
              ? '全部'
              : tab === 'zh'
                ? '中文'
                : tab === 'en'
                  ? '英语'
                  : tab === 'ja'
                    ? '日语'
                    : '播客库'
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
        // Selectable Podcast Library + Custom RSS
        Column({ space: 10 }) {
          Row({ space: 8 }) {
            TextInput({ placeholder: '输入自定义 RSS 播客地址...', text: this.customRssUrl })
              .layoutWeight(1)
              .height(38)
              .fontSize(13)
              .fontColor(this.theme.textPrimary)
              .placeholderColor(this.theme.textMuted)
              .backgroundColor(this.theme.surfaceSoft)
              .borderRadius(this.theme.isEndfield ? 0 : 12)
              .onChange((v: string) => {
                this.customRssUrl = v;
              })

            Button('添加')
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
                  title: '自定义 RSS 播客',
                  author: 'RSS',
                  description: url,
                  feedUrl: url,
                  artworkUrl: '',
                  language: 'en',
                  category: '自定义',
                  sortOrder: this.feeds.length + 1,
                };
                this.onSaveFeeds(this.feeds.concat([custom]));
                this.customRssUrl = '';
              })
          }
          .padding({ left: 16, right: 16 })

          List({ space: 10 }) {
            ForEach(ALL_CURATED_PODCASTS, (feed: PodcastFeed) => {
              ListItem() {
                Row({ space: 12 }) {
                  Image(feed.artworkUrl)
                    .width(52)
                    .height(52)
                    .borderRadius(this.theme.isEndfield ? 0 : 12)
                    .backgroundColor(this.theme.surfaceSoft)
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

                  Button(this.isSubscribed(feed.id) ? '已订阅' : '+ 订阅')
                    .height(32)
                    .fontSize(12)
                    .backgroundColor(this.isSubscribed(feed.id) ? this.theme.surfaceSoft : this.theme.primary)
                    .fontColor(this.isSubscribed(feed.id) ? this.theme.textSecondary : this.theme.textOnPrimary)
                    .onClick(() => this.toggleSubscribe(feed))
                }
                .width('100%')
                .padding(12)
                .backgroundColor(this.theme.surface)
                .borderRadius(this.theme.radiusCard)
                .border({ width: 1, color: this.theme.border })
              }
            })
          }
          .layoutWeight(1)
          .padding({ left: 16, right: 16, bottom: 150 })
        }
        .layoutWeight(1)
      } else {
        // Horizontal Scrollable "我的播客频道" Shelf
        Column({ space: 8 }) {
          Row() {
            Text(`我的播客频道 (${this.filteredFeeds().length})`)
              .fontSize(14.5)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.theme.textPrimary)
            Blank()
            Row({ space: 16 }) {
              Text('排序')
                .fontSize(12)
                .fontWeight(FontWeight.Medium)
                .fontColor(this.theme.primary)
                .onClick(() => {
                  this.orderSheetVisible = true;
                })
              Text('添加 RSS')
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
            ? `${this.feeds.find((f: PodcastFeed) => f.id === this.selectedFeedId)?.title ?? ''} · 最新单集`
            : '最新单集')
            .fontSize(14.5)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          Blank()
          if (this.selectedFeedId) {
            Text('查看全部')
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
            Text('正在拉取最新播客单集...')
              .fontSize(12.5)
              .fontColor(this.theme.textSecondary)
          }
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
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
                        Text('字幕')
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
                        Text(ep.language === 'zh' ? '中文字幕' : '双语翻译')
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
          }
          .layoutWeight(1)
          .padding({ left: 16, right: 16, bottom: 150 })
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
            Text('频道排序')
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

          Text('调整频道在横滑栏中的顺序，订阅与排序会自动保存')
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
            Text('恢复默认顺序')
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
