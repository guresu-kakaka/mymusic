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
  episodeToTrack,
  fetchFeedEpisodes,
} from '../service/PodcastService';

type PodcastSubTab = 'all' | 'zh' | 'en' | 'ja' | 'library';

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

  aboutToAppear(): void {
    void this.loadEpisodes();
  }

  private async loadEpisodes(): Promise<void> {
    if (this.loading) {
      return;
    }
    this.loading = true;
    const targets = this.selectedFeedId
      ? this.feeds.filter((f) => f.id === this.selectedFeedId)
      : this.feeds.slice(0, 6);
    const collected: PodcastEpisode[] = [];
    for (let i = 0; i < targets.length; i++) {
      const list = await fetchFeedEpisodes(targets[i], this.selectedFeedId ? 15 : 4);
      for (let j = 0; j < list.length; j++) {
        collected.push(list[j]);
      }
    }
    collected.sort((a, b) => b.pubDateMs - a.pubDateMs);
    this.episodes = collected;
    this.loading = false;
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

  private filteredFeeds(): PodcastFeed[] {
    if (this.subTab === 'all' || this.subTab === 'library') {
      return this.feeds;
    }
    return this.feeds.filter((f) => f.language === this.subTab);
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
          .padding({ left: 16, right: 16, bottom: 16 })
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
            Text(this.selectedFeedId ? '显示全部单集' : '刷新单集')
              .fontSize(12)
              .fontColor(this.theme.primary)
              .onClick(() => {
                this.selectedFeedId = '';
                void this.loadEpisodes();
              })
          }
          .width('100%')
          .padding({ left: 16, right: 16 })

          Scroll() {
            Row({ space: 12 }) {
              ForEach(this.filteredFeeds(), (feed: PodcastFeed) => {
                Column({ space: 6 }) {
                  Image(feed.artworkUrl)
                    .width(74)
                    .height(74)
                    .borderRadius(this.theme.isEndfield ? 0 : 16)
                    .border({
                      width: this.selectedFeedId === feed.id ? 2 : 1,
                      color: this.selectedFeedId === feed.id ? this.theme.primary : this.theme.border,
                    })
                    .backgroundColor(this.theme.surfaceSoft)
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
                  Image(ep.coverUrl)
                    .width(56)
                    .height(56)
                    .borderRadius(this.theme.isEndfield ? 0 : 12)
                    .backgroundColor(this.theme.surfaceSoft)
                  Column({ space: 4 }) {
                    Text(`[${this.langBadge(ep.language)}] ${ep.feedTitle}`)
                      .fontSize(11)
                      .fontColor(this.theme.primary)
                    Text(ep.title)
                      .fontSize(14)
                      .fontWeight(FontWeight.Bold)
                      .fontColor(this.theme.textPrimary)
                      .maxLines(2)
                      .textOverflow({ overflow: TextOverflow.Ellipsis })
                    Text(ep.durationMs > 0 ? `${formatDurationMs(ep.durationMs)} · 支持双语翻译` : '支持双语翻译')
                      .fontSize(11)
                      .fontColor(this.theme.textMuted)
                  }
                  .layoutWeight(1)
                  .alignItems(HorizontalAlign.Start)
                }
                .width('100%')
                .padding(12)
                .backgroundColor(this.theme.surface)
                .borderRadius(this.theme.radiusCard)
                .border({ width: 1, color: this.theme.border })
                .onClick(() => {
                  const allTracks = this.filteredEpisodes().map((x) => episodeToTrack(x));
                  this.onPlayEpisode(episodeToTrack(ep), allTracks);
                })
              }
            })
          }
          .layoutWeight(1)
          .padding({ left: 16, right: 16, bottom: 12 })
        }
      }
    }
    .width('100%')
    .height('100%')
  }
}
