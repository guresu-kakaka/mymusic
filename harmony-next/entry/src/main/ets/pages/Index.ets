import {
  AppSettings,
  BilingualSubtitleLine,
  LyricLine,
  PodcastFeed,
  RepeatMode,
  SubtitleDisplayMode,
  ThemePalette,
  TrackItem,
  UserPlaylist,
} from '../model/Types';
import { getThemeById } from '../theme/Themes';
import { DEFAULT_SETTINGS, StorageService } from '../store/StorageService';
import { AudioPlayerService, PlayerSnapshot } from '../service/AudioPlayerService';
import { searchMscdTracks } from '../service/MscdService';
import {
  DEFAULT_PODCAST_FEEDS,
  generatePodcastBilingualSubtitles,
} from '../service/PodcastService';
import { EvaBootSplash } from '../components/EvaBootSplash';
import { FullPlayerSheet } from '../components/FullPlayerSheet';
import { PodcastView } from '../components/PodcastView';
import { PlaylistDetailSheet } from '../components/PlaylistDetailSheet';
import { ImportWizardSheet } from '../components/ImportWizardSheet';
import { SettingsSheet } from '../components/SettingsSheet';

const HOME_CATEGORIES: string[] = ['推荐', '播客', '华语', '欧美', '日语', '动漫'];
const CATEGORY_SEEDS: Record<string, string[]> = {
  '推荐': ['周杰伦', '毛不易', '米津玄師', 'Adele'],
  '华语': ['周杰伦 晴天', '林俊杰', '陈奕迅', '邓紫棋'],
  '欧美': ['Adele', 'Taylor Swift', 'Imagine Dragons', 'Coldplay'],
  '日语': ['YOASOBI', '米津玄師', '宇多田ヒカル', 'Vaundy'],
  '动漫': ['红莲华', 'One Last Kiss', '残酷天使的行动纲领', '打上花火'],
};

@Entry
@Component
struct Index {
  @State bootSplashVisible: boolean = true;
  @State settings: AppSettings = DEFAULT_SETTINGS;
  @State theme: ThemePalette = getThemeById('eva01');
  @State rootTab: 'home' | 'mine' = 'home';
  @State homeCatIndex: number = 0;

  // Discovery & Search
  @State feedTracks: TrackItem[] = [];
  @State loadingFeed: boolean = false;
  @State searchMode: boolean = false;
  @State searchQuery: string = '';
  @State searchResults: TrackItem[] = [];
  @State searching: boolean = false;

  // Library & Podcasts
  @State playlists: UserPlaylist[] = [];
  @State favorites: TrackItem[] = [];
  @State podcastFeeds: PodcastFeed[] = DEFAULT_PODCAST_FEEDS;

  // Player state
  @State currentTrack: TrackItem | null = null;
  @State queue: TrackItem[] = [];
  @State isPlaying: boolean = false;
  @State positionMs: number = 0;
  @State durationMs: number = 0;
  @State lyrics: LyricLine[] = [];
  @State bilingualSubtitles: BilingualSubtitleLine[] = [];
  @State translatingPodcast: boolean = false;
  @State translateStatus: string = '';

  // Modals / Sub-screens
  @State fullPlayerVisible: boolean = false;
  @State settingsVisible: boolean = false;
  @State importVisible: boolean = false;
  @State activePlaylistId: string = '';

  private unsubscribePlayer: (() => void) | null = null;

  aboutToAppear(): void {
    const store = StorageService.getInstance();
    this.settings = store.loadSettings();
    this.theme = getThemeById(this.settings.themeId);
    this.playlists = store.loadPlaylists();
    this.favorites = store.loadFavorites();
    this.podcastFeeds = store.loadPodcastFeeds(DEFAULT_PODCAST_FEEDS);

    this.unsubscribePlayer = AudioPlayerService.getInstance().subscribe((snap: PlayerSnapshot) => {
      const changedTrack = snap.currentTrack?.id !== this.currentTrack?.id;
      this.currentTrack = snap.currentTrack;
      this.queue = snap.queue;
      this.isPlaying = snap.isPlaying;
      this.positionMs = snap.positionMs;
      this.durationMs = snap.durationMs;
      this.lyrics = snap.lyrics;
      if (changedTrack && snap.currentTrack?.pluginId === 'builtin_podcast') {
        this.bilingualSubtitles = StorageService.getInstance().loadTranscript(snap.currentTrack.id);
      }
    });

    void this.loadHomeCategory('推荐');
  }

  aboutToDisappear(): void {
    if (this.unsubscribePlayer) {
      this.unsubscribePlayer();
    }
  }

  private async loadHomeCategory(cat: string): Promise<void> {
    if (cat === '播客') {
      return;
    }
    this.loadingFeed = true;
    const seeds = CATEGORY_SEEDS[cat] ?? ['周杰伦'];
    const pick = seeds[Math.floor(Math.random() * seeds.length)];
    const items = await searchMscdTracks(pick, this.settings, 14);
    this.feedTracks = items;
    this.loadingFeed = false;
  }

  private async runSearch(): Promise<void> {
    if (!this.searchQuery.trim()) {
      return;
    }
    this.searching = true;
    this.searchResults = await searchMscdTracks(this.searchQuery.trim(), this.settings, 20);
    this.searching = false;
  }

  private playTrack(track: TrackItem, list?: TrackItem[]): void {
    void AudioPlayerService.getInstance().playTrack(track, this.settings, list);
  }

  private saveSettings(next: AppSettings): void {
    this.settings = next;
    this.theme = getThemeById(next.themeId);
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

  private toggleFavoriteCurrent(): void {
    if (!this.currentTrack) {
      return;
    }
    const exists = this.isFavoriteTrack(this.currentTrack);
    const next = exists
      ? this.favorites.filter((f) => f.id !== this.currentTrack!.id)
      : [this.currentTrack].concat(this.favorites);
    this.favorites = next;
    StorageService.getInstance().saveFavorites(next);
  }

  private cycleRepeatMode(): void {
    const order: RepeatMode[] = ['queue', 'track', 'shuffle'];
    const idx = order.indexOf(this.settings.repeatMode);
    const nextMode = order[(idx + 1) % order.length];
    this.saveSettings({
      themeId: this.settings.themeId,
      repeatMode: nextMode,
      mscdSiteUrl: this.settings.mscdSiteUrl,
      mscdMetingBaseUrl: this.settings.mscdMetingBaseUrl,
      mscdNeteaseBaseUrl: this.settings.mscdNeteaseBaseUrl,
      mscdQuality: this.settings.mscdQuality,
      asrApiKey: this.settings.asrApiKey,
      asrBaseUrl: this.settings.asrBaseUrl,
      asrModel: this.settings.asrModel,
      subtitleDisplayMode: this.settings.subtitleDisplayMode,
      playbackRate: this.settings.playbackRate,
      autoCheckUpdate: this.settings.autoCheckUpdate,
    });
  }

  private cyclePlaybackRate(): void {
    const rates: number[] = [0.75, 1.0, 1.25, 1.5, 2.0];
    const idx = rates.indexOf(this.settings.playbackRate);
    const nextRate = rates[(idx + 1) % rates.length];
    this.saveSettings({
      themeId: this.settings.themeId,
      repeatMode: this.settings.repeatMode,
      mscdSiteUrl: this.settings.mscdSiteUrl,
      mscdMetingBaseUrl: this.settings.mscdMetingBaseUrl,
      mscdNeteaseBaseUrl: this.settings.mscdNeteaseBaseUrl,
      mscdQuality: this.settings.mscdQuality,
      asrApiKey: this.settings.asrApiKey,
      asrBaseUrl: this.settings.asrBaseUrl,
      asrModel: this.settings.asrModel,
      subtitleDisplayMode: this.settings.subtitleDisplayMode,
      playbackRate: nextRate,
      autoCheckUpdate: this.settings.autoCheckUpdate,
    });
  }

  private async translateCurrentPodcast(): Promise<void> {
    if (!this.currentTrack || this.currentTrack.pluginId !== 'builtin_podcast' || this.translatingPodcast) {
      return;
    }
    this.translatingPodcast = true;
    this.translateStatus = '正在准备双语字幕...';
    try {
      const lines = await generatePodcastBilingualSubtitles(
        this.currentTrack,
        this.settings,
        (msg: string) => {
          this.translateStatus = msg;
        }
      );
      this.bilingualSubtitles = lines;
      StorageService.getInstance().saveTranscript(this.currentTrack.id, lines);
    } finally {
      this.translatingPodcast = false;
      this.translateStatus = '';
    }
  }

  private getActivePlaylist(): UserPlaylist | null {
    if (!this.activePlaylistId) {
      return null;
    }
    for (let i = 0; i < this.playlists.length; i++) {
      if (this.playlists[i].id === this.activePlaylistId) {
        return this.playlists[i];
      }
    }
    return null;
  }

  build() {
    Stack() {
      // Main App Shell
      Column() {
        // Top Search & Theme/Settings Header
        Row({ space: 10 }) {
          if (this.searchMode) {
            TextInput({ placeholder: '搜索歌曲、歌手或专辑...', text: this.searchQuery })
              .layoutWeight(1)
              .height(38)
              .fontSize(13.5)
              .fontColor(this.theme.textPrimary)
              .placeholderColor(this.theme.textMuted)
              .backgroundColor(this.theme.surfaceSoft)
              .borderRadius(this.theme.radiusPill)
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
                this.searchMode = false;
              })
          } else {
            Row({ space: 8 }) {
              Text('🔍')
                .fontSize(14)
              Text('搜索歌曲、歌手或专辑...')
                .fontSize(13)
                .fontColor(this.theme.textSecondary)
            }
            .layoutWeight(1)
            .height(38)
            .padding({ left: 14, right: 14 })
            .backgroundColor(this.theme.surface)
            .borderRadius(this.theme.radiusPill)
            .border({ width: 1, color: this.theme.border })
            .onClick(() => {
              this.searchMode = true;
            })

            Text('⚙')
              .fontSize(20)
              .fontColor(this.theme.textPrimary)
              .padding({ left: 6, right: 6 })
              .onClick(() => {
                this.settingsVisible = true;
              })
          }
        }
        .width('100%')
        .padding({ left: 16, right: 16, top: 10, bottom: 8 })

        // Main Content Area
        if (this.searchMode) {
          if (this.searching) {
            Column() {
              LoadingProgress().width(32).height(32).color(this.theme.primary)
            }
            .layoutWeight(1)
            .justifyContent(FlexAlign.Center)
          } else {
            List({ space: 8 }) {
              ForEach(this.searchResults, (track: TrackItem) => {
                ListItem() {
                  Row({ space: 12 }) {
                    Image(track.coverUrl)
                      .width(48)
                      .height(48)
                      .borderRadius(this.theme.isEndfield ? 0 : 10)
                      .backgroundColor(this.theme.surfaceSoft)
                    Column({ space: 3 }) {
                      Text(track.title)
                        .fontSize(14.5)
                        .fontWeight(FontWeight.Bold)
                        .fontColor(this.theme.textPrimary)
                        .maxLines(1)
                      Text(`${track.artist} · MSCD`)
                        .fontSize(12)
                        .fontColor(this.theme.textSecondary)
                        .maxLines(1)
                    }
                    .layoutWeight(1)
                    .alignItems(HorizontalAlign.Start)
                  }
                  .width('100%')
                  .padding(11)
                  .backgroundColor(this.theme.surface)
                  .borderRadius(this.theme.radiusCard)
                  .border({ width: 1, color: this.theme.border })
                  .onClick(() => {
                    this.playTrack(track, this.searchResults);
                    this.fullPlayerVisible = true;
                  })
                }
              })
            }
            .layoutWeight(1)
            .padding({ left: 16, right: 16 })
          }
        } else if (this.rootTab === 'home') {
          Column({ space: 10 }) {
            // Category Bar
            Scroll() {
              Row({ space: 8 }) {
                ForEach(HOME_CATEGORIES, (cat: string, idx: number) => {
                  Text(cat)
                    .fontSize(13.5)
                    .fontWeight(this.homeCatIndex === idx ? FontWeight.Bold : FontWeight.Normal)
                    .fontColor(this.homeCatIndex === idx ? this.theme.textOnPrimary : this.theme.textSecondary)
                    .backgroundColor(this.homeCatIndex === idx ? this.theme.primary : Color.Transparent)
                    .padding({ left: 14, right: 14, top: 6, bottom: 6 })
                    .borderRadius(this.theme.radiusPill)
                    .onClick(() => {
                      this.homeCatIndex = idx;
                      void this.loadHomeCategory(cat);
                    })
                })
              }
              .padding({ left: 16, right: 16 })
            }
            .scrollable(ScrollDirection.Horizontal)
            .scrollBar(BarState.Off)

            if (HOME_CATEGORIES[this.homeCatIndex] === '播客') {
              PodcastView({
                theme: this.theme,
                feeds: this.podcastFeeds,
                onSaveFeeds: (next: PodcastFeed[]) => {
                  this.podcastFeeds = next;
                  StorageService.getInstance().savePodcastFeeds(next);
                },
                onPlayEpisode: (track: TrackItem, q: TrackItem[]) => {
                  this.playTrack(track, q);
                  this.fullPlayerVisible = true;
                },
              })
                .layoutWeight(1)
            } else if (this.loadingFeed) {
              Column({ space: 8 }) {
                LoadingProgress().width(30).height(30).color(this.theme.primary)
                Text('正在刷新精选曲库...')
                  .fontSize(12.5)
                  .fontColor(this.theme.textSecondary)
              }
              .layoutWeight(1)
              .justifyContent(FlexAlign.Center)
            } else {
              List({ space: 10 }) {
                ListItem() {
                  Row() {
                    Text(`${HOME_CATEGORIES[this.homeCatIndex]}精选`)
                      .fontSize(15)
                      .fontWeight(FontWeight.Bold)
                      .fontColor(this.theme.textPrimary)
                    Blank()
                    Text('换一批')
                      .fontSize(12.5)
                      .fontColor(this.theme.primary)
                      .onClick(() => {
                        void this.loadHomeCategory(HOME_CATEGORIES[this.homeCatIndex]);
                      })
                  }
                  .width('100%')
                }

                ForEach(this.feedTracks, (track: TrackItem) => {
                  ListItem() {
                    Row({ space: 12 }) {
                      Image(track.coverUrl)
                        .width(54)
                        .height(54)
                        .borderRadius(this.theme.isEndfield ? 0 : 12)
                        .backgroundColor(this.theme.surfaceSoft)
                      Column({ space: 4 }) {
                        Text(track.title)
                          .fontSize(14.5)
                          .fontWeight(FontWeight.Bold)
                          .fontColor(this.theme.textPrimary)
                          .maxLines(1)
                          .textOverflow({ overflow: TextOverflow.Ellipsis })
                        Text(`${track.artist}${track.album ? ' · ' + track.album : ''}`)
                          .fontSize(12)
                          .fontColor(this.theme.textSecondary)
                          .maxLines(1)
                          .textOverflow({ overflow: TextOverflow.Ellipsis })
                      }
                      .layoutWeight(1)
                      .alignItems(HorizontalAlign.Start)

                      Text('▶')
                        .fontSize(16)
                        .fontColor(this.theme.primary)
                    }
                    .width('100%')
                    .padding(12)
                    .backgroundColor(this.theme.surface)
                    .borderRadius(this.theme.radiusCard)
                    .border({ width: 1, color: this.theme.border })
                    .onClick(() => {
                      this.playTrack(track, this.feedTracks);
                      this.fullPlayerVisible = true;
                    })
                  }
                })
              }
              .layoutWeight(1)
              .padding({ left: 16, right: 16, bottom: 10 })
            }
          }
          .layoutWeight(1)
        } else {
          // Mine / Library Screen
          Scroll() {
            Column({ space: 14 }) {
              // Profile Card
              Row({ space: 12 }) {
                Image($r('app.media.startIcon'))
                  .width(50)
                  .height(50)
                  .borderRadius(14)
                Column({ space: 2 }) {
                  Text('音響再生装置 〇一')
                    .fontSize(16.5)
                    .fontWeight(FontWeight.Bold)
                    .fontColor(this.theme.textPrimary)
                  Text(`当前风格：${this.theme.name}`)
                    .fontSize(11.5)
                    .fontColor(this.theme.textSecondary)
                }
                .layoutWeight(1)
                .alignItems(HorizontalAlign.Start)

                Text('换肤')
                  .fontSize(12.5)
                  .fontColor(this.theme.primary)
                  .onClick(() => {
                    this.settingsVisible = true;
                  })
              }
              .width('100%')
              .padding(14)
              .backgroundColor(this.theme.surface)
              .borderRadius(this.theme.radiusCard)
              .border({ width: 1, color: this.theme.border })

              // Quick Entry Row
              Row({ space: 10 }) {
                Column({ space: 4 }) {
                  Text('♥')
                    .fontSize(20)
                    .fontColor(this.theme.accent)
                  Text(`收藏 (${this.favorites.length})`)
                    .fontSize(12)
                    .fontColor(this.theme.textPrimary)
                }
                .layoutWeight(1)
                .padding(12)
                .backgroundColor(this.theme.surface)
                .borderRadius(this.theme.radiusCard)
                .border({ width: 1, color: this.theme.border })
                .onClick(() => {
                  if (this.favorites.length > 0) {
                    this.playTrack(this.favorites[0], this.favorites);
                    this.fullPlayerVisible = true;
                  }
                })

                Column({ space: 4 }) {
                  Text('＋')
                    .fontSize(20)
                    .fontColor(this.theme.primary)
                  Text('导入歌单')
                    .fontSize(12)
                    .fontColor(this.theme.textPrimary)
                }
                .layoutWeight(1)
                .padding(12)
                .backgroundColor(this.theme.surface)
                .borderRadius(this.theme.radiusCard)
                .border({ width: 1, color: this.theme.border })
                .onClick(() => {
                  this.importVisible = true;
                })
              }
              .width('100%')

              // My Playlists
              Row() {
                Text(`我的歌单 (${this.playlists.length})`)
                  .fontSize(15)
                  .fontWeight(FontWeight.Bold)
                  .fontColor(this.theme.textPrimary)
                Blank()
                Text('+ 导入外部歌单')
                  .fontSize(12.5)
                  .fontColor(this.theme.primary)
                  .onClick(() => {
                    this.importVisible = true;
                  })
              }
              .width('100%')

              if (this.playlists.length === 0) {
                Text('还没有导入歌单，点击右上角「+ 导入外部歌单」支持网易云、QQ 音乐或文本批量导入。')
                  .fontSize(12.5)
                  .fontColor(this.theme.textSecondary)
                  .width('100%')
                  .padding(16)
                  .backgroundColor(this.theme.surface)
                  .borderRadius(this.theme.radiusCard)
              } else {
                ForEach(this.playlists, (pl: UserPlaylist) => {
                  Row({ space: 12 }) {
                    Image(pl.coverUrl || $r('app.media.startIcon'))
                      .width(50)
                      .height(50)
                      .borderRadius(this.theme.isEndfield ? 0 : 12)
                      .backgroundColor(this.theme.surfaceSoft)
                    Column({ space: 3 }) {
                      Text(pl.name)
                        .fontSize(14.5)
                        .fontWeight(FontWeight.Bold)
                        .fontColor(this.theme.textPrimary)
                        .maxLines(1)
                      Text(`${pl.items.length} 首曲目 · ${pl.originPlatform}`)
                        .fontSize(11.5)
                        .fontColor(this.theme.textSecondary)
                    }
                    .layoutWeight(1)
                    .alignItems(HorizontalAlign.Start)

                    Text('›')
                      .fontSize(20)
                      .fontColor(this.theme.textMuted)
                  }
                  .width('100%')
                  .padding(12)
                  .backgroundColor(this.theme.surface)
                  .borderRadius(this.theme.radiusCard)
                  .border({ width: 1, color: this.theme.border })
                  .onClick(() => {
                    this.activePlaylistId = pl.id;
                  })
                }, (pl: UserPlaylist) => pl.id)
              }
            }
            .padding(16)
          }
          .layoutWeight(1)
        }

        // Persistent MiniPlayer Bar
        Row({ space: 12 }) {
          Image(this.currentTrack?.coverUrl || $r('app.media.startIcon'))
            .width(42)
            .height(42)
            .borderRadius(this.theme.isEndfield ? 0 : 10)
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
          .onClick(() => {
            if (this.currentTrack) {
              this.fullPlayerVisible = true;
            }
          })

          Text(this.isPlaying ? '⏸' : '▶')
            .fontSize(22)
            .fontColor(this.theme.primary)
            .padding({ left: 8, right: 8 })
            .onClick(() => {
              void AudioPlayerService.getInstance().togglePlayPause();
            })

          Text('⏭')
            .fontSize(20)
            .fontColor(this.theme.textSecondary)
            .padding({ left: 4, right: 4 })
            .onClick(() => {
              void AudioPlayerService.getInstance().playNext();
            })
        }
        .width('100%')
        .padding({ left: 16, right: 16, top: 8, bottom: 8 })
        .backgroundColor(this.theme.surface)
        .border({ width: { top: 1 }, color: this.theme.border })

        // Persistent Bottom Dock
        Row() {
          Column({ space: 2 }) {
            Text('⌂')
              .fontSize(18)
              .fontColor(this.rootTab === 'home' ? this.theme.primary : this.theme.textMuted)
            Text('首页')
              .fontSize(11)
              .fontColor(this.rootTab === 'home' ? this.theme.primary : this.theme.textMuted)
          }
          .layoutWeight(1)
          .padding({ top: 6, bottom: 8 })
          .onClick(() => {
            this.searchMode = false;
            this.rootTab = 'home';
          })

          Column({ space: 2 }) {
            Text('☺')
              .fontSize(18)
              .fontColor(this.rootTab === 'mine' ? this.theme.primary : this.theme.textMuted)
            Text('我的')
              .fontSize(11)
              .fontColor(this.rootTab === 'mine' ? this.theme.primary : this.theme.textMuted)
          }
          .layoutWeight(1)
          .padding({ top: 6, bottom: 8 })
          .onClick(() => {
            this.searchMode = false;
            this.rootTab = 'mine';
          })
        }
        .width('100%')
        .backgroundColor(this.theme.surface)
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
          onClose: () => {
            this.activePlaylistId = '';
          },
          onPlayTrack: (t: TrackItem, q: TrackItem[]) => {
            this.playTrack(t, q);
            this.fullPlayerVisible = true;
          },
          onUpdatePlaylist: (updated: UserPlaylist) => {
            const next = this.playlists.map((p: UserPlaylist) => (p.id === updated.id ? updated : p));
            this.playlists = next;
            StorageService.getInstance().savePlaylists(next);
          },
        })
      }

      // Import Wizard Overlay
      if (this.importVisible) {
        ImportWizardSheet({
          theme: this.theme,
          settings: this.settings,
          onClose: () => {
            this.importVisible = false;
          },
          onImported: (pl: UserPlaylist) => {
            const next = [pl].concat(this.playlists);
            this.playlists = next;
            StorageService.getInstance().savePlaylists(next);
            this.importVisible = false;
            this.activePlaylistId = pl.id;
          },
        })
      }

      // Settings Overlay
      if (this.settingsVisible) {
        SettingsSheet({
          theme: this.theme,
          settings: this.settings,
          onClose: () => {
            this.settingsVisible = false;
          },
          onSaveSettings: (next: AppSettings) => this.saveSettings(next),
        })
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
          settings: this.settings,
          isFavorite: this.isFavoriteTrack(this.currentTrack),
          queue: this.queue,
          onClose: () => {
            this.fullPlayerVisible = false;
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
          onSeek: (ms: number) => {
            AudioPlayerService.getInstance().seekToMs(ms);
          },
          onCycleRepeat: () => this.cycleRepeatMode(),
          onCycleRate: () => this.cyclePlaybackRate(),
          onToggleFavorite: () => this.toggleFavoriteCurrent(),
          onChangeSubMode: (mode: SubtitleDisplayMode) => {
            this.saveSettings({
              themeId: this.settings.themeId,
              repeatMode: this.settings.repeatMode,
              mscdSiteUrl: this.settings.mscdSiteUrl,
              mscdMetingBaseUrl: this.settings.mscdMetingBaseUrl,
              mscdNeteaseBaseUrl: this.settings.mscdNeteaseBaseUrl,
              mscdQuality: this.settings.mscdQuality,
              asrApiKey: this.settings.asrApiKey,
              asrBaseUrl: this.settings.asrBaseUrl,
              asrModel: this.settings.asrModel,
              subtitleDisplayMode: mode,
              playbackRate: this.settings.playbackRate,
              autoCheckUpdate: this.settings.autoCheckUpdate,
            });
          },
          onTranslatePodcast: () => {
            void this.translateCurrentPodcast();
          },
          onSelectQueueTrack: (t: TrackItem) => this.playTrack(t, this.queue),
        })
      }

      // EVA-01 Boot Splash
      if (this.bootSplashVisible) {
        EvaBootSplash({
          onFinished: () => {
            this.bootSplashVisible = false;
          },
        })
      }
    }
    .width('100%')
    .height('100%')
  }
}
