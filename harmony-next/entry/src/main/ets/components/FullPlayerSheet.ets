import {
  AppSettings,
  BilingualSubtitleLine,
  formatDurationMs,
  LyricLine,
  RepeatMode,
  SubtitleDisplayMode,
  ThemePalette,
  TrackItem,
} from '../model/Types';

@Component
export struct FullPlayerSheet {
  @Prop theme: ThemePalette;
  @Prop track: TrackItem;
  @Prop isPlaying: boolean;
  @Prop positionMs: number;
  @Prop durationMs: number;
  @Prop lyrics: LyricLine[];
  @Prop bilingualSubtitles: BilingualSubtitleLine[];
  @Prop translatingPodcast: boolean;
  @Prop translateStatus: string;
  @Prop settings: AppSettings;
  @Prop isFavorite: boolean;
  @Prop queue: TrackItem[];

  onClose: () => void = () => {};
  onTogglePlay: () => void = () => {};
  onNext: () => void = () => {};
  onPrev: () => void = () => {};
  onSeek: (ms: number) => void = () => {};
  onCycleRepeat: () => void = () => {};
  onCycleRate: () => void = () => {};
  onToggleFavorite: () => void = () => {};
  onChangeSubMode: (mode: SubtitleDisplayMode) => void = () => {};
  onTranslatePodcast: () => void = () => {};
  onSelectQueueTrack: (t: TrackItem) => void = () => {};

  @State pageIndex: number = 0;
  @State queueVisible: boolean = false;
  @State discAngle: number = 0;
  private spinTimer: number = -1;
  private subScroller: Scroller = new Scroller();
  private lrcScroller: Scroller = new Scroller();
  private lastSnappedIdx: number = -1;

  aboutToAppear(): void {
    this.spinTimer = setInterval(() => {
      if (this.isPlaying) {
        this.discAngle = (this.discAngle + 1.5) % 360;
      }
    }, 33);
  }

  aboutToDisappear(): void {
    if (this.spinTimer >= 0) {
      clearInterval(this.spinTimer);
    }
  }

  private isPodcast(): boolean {
    return this.track.pluginId === 'builtin_podcast';
  }

  private getActiveBilingualIndex(): number {
    if (this.bilingualSubtitles.length === 0) {
      return -1;
    }
    let idx = 0;
    for (let i = 0; i < this.bilingualSubtitles.length; i++) {
      if (this.bilingualSubtitles[i].timeMs <= this.positionMs + 250) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }

  private getActiveLyricIndex(): number {
    if (this.lyrics.length === 0) {
      return -1;
    }
    let idx = 0;
    for (let i = 0; i < this.lyrics.length; i++) {
      if (this.lyrics[i].timeMs <= this.positionMs + 250) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }

  private snapSubtitleImmediate(): void {
    if (this.isPodcast()) {
      const idx = this.getActiveBilingualIndex();
      if (idx >= 0) {
        this.lastSnappedIdx = idx;
        this.subScroller.scrollToIndex(idx, false, ScrollAlign.CENTER);
      }
    } else {
      const idx = this.getActiveLyricIndex();
      if (idx >= 0) {
        this.lastSnappedIdx = idx;
        this.lrcScroller.scrollToIndex(idx, false, ScrollAlign.CENTER);
      }
    }
  }

  private getRepeatLabel(mode: RepeatMode): string {
    if (mode === 'shuffle') {
      return '随机';
    }
    if (mode === 'track') {
      return '单曲';
    }
    return '顺序';
  }

  build() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column() {
        // Header
        Row() {
          Text('收起')
            .fontSize(14)
            .fontColor(this.theme.textSecondary)
            .padding({ left: 8, right: 8, top: 6, bottom: 6 })
            .onClick(() => this.onClose())

          Blank()

          Row({ space: 6 }) {
            Rect()
              .width(this.pageIndex === 0 ? 18 : 6)
              .height(6)
              .radius(3)
              .fill(this.pageIndex === 0 ? this.theme.primary : this.theme.borderStrong)
            Rect()
              .width(this.pageIndex === 1 ? 18 : 6)
              .height(6)
              .radius(3)
              .fill(this.pageIndex === 1 ? this.theme.primary : this.theme.borderStrong)
          }

          Blank()

          Text(this.pageIndex === 0 ? (this.isPodcast() ? '字幕' : '歌词') : '黑胶')
            .fontSize(13)
            .fontColor(this.theme.primary)
            .padding({ left: 8, right: 8, top: 6, bottom: 6 })
            .onClick(() => {
              this.pageIndex = this.pageIndex === 0 ? 1 : 0;
              if (this.pageIndex === 1) {
                setTimeout(() => this.snapSubtitleImmediate(), 40);
              }
            })
        }
        .width('100%')
        .padding({ left: 14, right: 14, top: 10, bottom: 8 })

        // Main swipeable area: Page 0 = Vinyl Turntable, Page 1 = Lyrics / Bilingual Subtitles
        Swiper() {
          // Page 0: Vinyl Turntable + Metadata
          Column({ space: 18 }) {
            Blank()

            Stack({ alignContent: Alignment.TopEnd }) {
              // Spinning vinyl disc
              Stack({ alignContent: Alignment.Center }) {
                Circle({ width: 248, height: 248 })
                  .fill('#141518')
                  .stroke(this.theme.borderStrong)
                  .strokeWidth(2)

                Circle({ width: 204, height: 204 })
                  .fill(Color.Transparent)
                  .stroke('#2A2C32')
                  .strokeWidth(1)

                if (this.track.coverUrl) {
                  Image(this.track.coverUrl)
                    .width(152)
                    .height(152)
                    .borderRadius(76)
                    .objectFit(ImageFit.Cover)
                } else {
                  Circle({ width: 152, height: 152 })
                    .fill(this.theme.primarySoft)
                }

                Circle({ width: 16, height: 16 })
                  .fill(this.theme.bgBase)
                  .stroke(this.theme.primary)
                  .strokeWidth(2)
              }
              .rotate({ angle: this.discAngle })

              // Tonearm (pivots onto disc when playing, lifts away when paused)
              Column() {
                Circle({ width: 16, height: 16 })
                  .fill(this.theme.primary)
                Rect()
                  .width(4)
                  .height(84)
                  .fill(this.theme.primary)
                  .radius(2)
              }
              .alignItems(HorizontalAlign.Center)
              .margin({ right: 12, top: -6 })
              .rotate({
                angle: this.isPlaying ? 18 : -24,
                centerX: '50%',
                centerY: '0%',
              })
            }
            .width(268)
            .height(260)

            Column({ space: 6 }) {
              Text(this.track.title)
                .fontSize(20)
                .fontWeight(FontWeight.Bold)
                .fontColor(this.theme.textPrimary)
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
              Text(`${this.track.artist} · ${this.isPodcast() ? '播客' : 'MSCD'}`)
                .fontSize(13)
                .fontColor(this.theme.textSecondary)
                .maxLines(1)
            }
            .width('100%')
            .padding({ left: 24, right: 24 })
            .alignItems(HorizontalAlign.Start)

            Blank()
          }
          .width('100%')
          .height('100%')

          // Page 1: Synchronized Lyrics OR Bilingual Podcast Subtitles
          Column({ space: 10 }) {
            Text(this.track.title)
              .fontSize(16)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.theme.textPrimary)
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .width('100%')
              .padding({ left: 20, right: 20 })

            if (this.isPodcast()) {
              Row({ space: 8 }) {
                ForEach(['bilingual', 'original', 'translated'] as SubtitleDisplayMode[], (m: SubtitleDisplayMode) => {
                  Text(m === 'bilingual' ? '双语' : (m === 'original' ? '原文' : '仅汉语'))
                    .fontSize(12)
                    .fontWeight(FontWeight.Medium)
                    .fontColor(this.settings.subtitleDisplayMode === m ? this.theme.textOnPrimary : this.theme.textSecondary)
                    .backgroundColor(this.settings.subtitleDisplayMode === m ? this.theme.primary : this.theme.surfaceSoft)
                    .padding({ left: 12, right: 12, top: 6, bottom: 6 })
                    .borderRadius(this.theme.radiusPill)
                    .onClick(() => this.onChangeSubMode(m))
                })

                Blank()

                Text(this.translatingPodcast ? '翻译中...' : '翻译音频')
                  .fontSize(12)
                  .fontWeight(FontWeight.Bold)
                  .fontColor(this.theme.textOnPrimary)
                  .backgroundColor(this.theme.primary)
                  .padding({ left: 12, right: 12, top: 6, bottom: 6 })
                  .borderRadius(this.theme.radiusPill)
                  .onClick(() => this.onTranslatePodcast())
              }
              .width('100%')
              .padding({ left: 20, right: 20 })

              if (this.translatingPodcast) {
                Column({ space: 10 }) {
                  LoadingProgress().width(32).height(32).color(this.theme.primary)
                  Text(this.translateStatus || '正在生成双语字幕...')
                    .fontSize(13)
                    .fontColor(this.theme.textSecondary)
                }
                .layoutWeight(1)
                .justifyContent(FlexAlign.Center)
              } else if (this.bilingualSubtitles.length === 0) {
                Column({ space: 12 }) {
                  Text('支持中英 / 中日双语对照精听')
                    .fontSize(14)
                    .fontColor(this.theme.textPrimary)
                  Button('立即翻译本期播客')
                    .backgroundColor(this.theme.primary)
                    .fontColor(this.theme.textOnPrimary)
                    .onClick(() => this.onTranslatePodcast())
                }
                .layoutWeight(1)
                .justifyContent(FlexAlign.Center)
              } else {
                List({ scroller: this.subScroller, space: 10 }) {
                  ForEach(this.bilingualSubtitles, (line: BilingualSubtitleLine, idx: number) => {
                    ListItem() {
                      Column({ space: 4 }) {
                        Text(formatDurationMs(line.timeMs))
                          .fontSize(10.5)
                          .fontColor(idx === this.getActiveBilingualIndex() ? this.theme.primary : this.theme.textMuted)
                        if (this.settings.subtitleDisplayMode !== 'translated') {
                          Text(line.original)
                            .fontSize(14.5)
                            .fontWeight(idx === this.getActiveBilingualIndex() ? FontWeight.Bold : FontWeight.Normal)
                            .fontColor(idx === this.getActiveBilingualIndex() ? this.theme.textPrimary : this.theme.textSecondary)
                        }
                        if (this.settings.subtitleDisplayMode !== 'original') {
                          Text(line.translated)
                            .fontSize(13)
                            .fontColor(idx === this.getActiveBilingualIndex() ? this.theme.textPrimary : this.theme.textMuted)
                        }
                      }
                      .width('100%')
                      .padding(12)
                      .backgroundColor(idx === this.getActiveBilingualIndex() ? this.theme.primarySoft : Color.Transparent)
                      .borderRadius(this.theme.isEndfield ? 0 : 12)
                      .alignItems(HorizontalAlign.Start)
                      .onClick(() => this.onSeek(line.timeMs))
                    }
                  })
                }
                .layoutWeight(1)
                .padding({ left: 16, right: 16 })
                .onAppear(() => this.snapSubtitleImmediate())
              }
            } else if (this.lyrics.length === 0) {
              Column() {
                Text('当前音源暂未提供同步歌词')
                  .fontSize(13.5)
                  .fontColor(this.theme.textSecondary)
              }
              .layoutWeight(1)
              .justifyContent(FlexAlign.Center)
            } else {
              List({ scroller: this.lrcScroller, space: 12 }) {
                ForEach(this.lyrics, (line: LyricLine, idx: number) => {
                  ListItem() {
                    Text(line.text)
                      .width('100%')
                      .textAlign(TextAlign.Center)
                      .fontSize(idx === this.getActiveLyricIndex() ? 18 : 14.5)
                      .fontWeight(idx === this.getActiveLyricIndex() ? FontWeight.Bold : FontWeight.Normal)
                      .fontColor(idx === this.getActiveLyricIndex() ? this.theme.primary : this.theme.textSecondary)
                      .padding({ top: 4, bottom: 4 })
                      .onClick(() => this.onSeek(line.timeMs))
                  }
                })
              }
              .layoutWeight(1)
              .padding({ left: 20, right: 20 })
              .onAppear(() => this.snapSubtitleImmediate())
            }
          }
          .width('100%')
          .height('100%')
        }
        .index(this.pageIndex)
        .indicator(false)
        .loop(false)
        .onChange((idx: number) => {
          this.pageIndex = idx;
          if (idx === 1) {
            setTimeout(() => this.snapSubtitleImmediate(), 40);
          }
        })
        .layoutWeight(1)

        // Bottom Dock: Quick Actions + Seekbar + Transport
        Column({ space: 12 }) {
          Row() {
            Text(this.isFavorite ? '♥ 已收藏' : '♡ 收藏')
              .fontSize(12.5)
              .fontColor(this.isFavorite ? this.theme.accent : this.theme.textSecondary)
              .onClick(() => this.onToggleFavorite())

            Blank()

            if (this.isPodcast()) {
              Text(`${this.settings.playbackRate}x 倍速`)
                .fontSize(12.5)
                .fontColor(this.theme.primary)
                .onClick(() => this.onCycleRate())
              Blank()
              Text('-15s')
                .fontSize(12.5)
                .fontColor(this.theme.textSecondary)
                .onClick(() => this.onSeek(Math.max(0, this.positionMs - 15000)))
              Blank()
              Text('+30s')
                .fontSize(12.5)
                .fontColor(this.theme.textSecondary)
                .onClick(() => this.onSeek(this.positionMs + 30000))
            } else {
              Text(`模式：${this.getRepeatLabel(this.settings.repeatMode)}`)
                .fontSize(12.5)
                .fontColor(this.theme.textSecondary)
                .onClick(() => this.onCycleRepeat())
            }

            Blank()

            Text(`队列 (${this.queue.length})`)
              .fontSize(12.5)
              .fontColor(this.theme.textSecondary)
              .onClick(() => {
                this.queueVisible = !this.queueVisible;
              })
          }
          .width('100%')

          Slider({
            value: this.positionMs,
            min: 0,
            max: this.durationMs > 0 ? this.durationMs : 1000,
          })
            .selectedColor(this.theme.primary)
            .trackColor(this.theme.border)
            .onChange((val: number, mode: SliderChangeMode) => {
              if (mode === SliderChangeMode.End) {
                this.onSeek(Math.round(val));
              }
            })

          Row() {
            Text(formatDurationMs(this.positionMs))
              .fontSize(11)
              .fontColor(this.theme.textMuted)
            Blank()
            Text(formatDurationMs(this.durationMs))
              .fontSize(11)
              .fontColor(this.theme.textMuted)
          }
          .width('100%')

          Row({ space: 28 }) {
            Text('⏮')
              .fontSize(26)
              .fontColor(this.theme.textPrimary)
              .onClick(() => this.onPrev())

            Button(this.isPlaying ? '⏸' : '▶')
              .width(62)
              .height(62)
              .borderRadius(31)
              .fontSize(24)
              .backgroundColor(this.theme.primary)
              .fontColor(this.theme.textOnPrimary)
              .onClick(() => this.onTogglePlay())

            Text('⏭')
              .fontSize(26)
              .fontColor(this.theme.textPrimary)
              .onClick(() => this.onNext())
          }
          .width('100%')
          .justifyContent(FlexAlign.Center)
          .padding({ bottom: 16 })
        }
        .padding({ left: 22, right: 22, top: 8 })
      }
      .width('100%')
      .height('100%')
      .backgroundColor(this.theme.bgBase)

      // Queue Drawer Overlay
      if (this.queueVisible) {
        Column() {
          Row() {
            Text(`当前播放队列 (${this.queue.length})`)
              .fontSize(15)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.theme.textPrimary)
            Blank()
            Text('关闭')
              .fontSize(13)
              .fontColor(this.theme.primary)
              .onClick(() => {
                this.queueVisible = false;
              })
          }
          .width('100%')
          .padding(14)

          List({ space: 6 }) {
            ForEach(this.queue, (qItem: TrackItem, idx: number) => {
              ListItem() {
                Row() {
                  Text(`${idx + 1}. ${qItem.title}`)
                    .fontSize(13.5)
                    .fontColor(qItem.id === this.track.id ? this.theme.primary : this.theme.textPrimary)
                    .maxLines(1)
                    .textOverflow({ overflow: TextOverflow.Ellipsis })
                    .layoutWeight(1)
                  Text(qItem.artist)
                    .fontSize(11.5)
                    .fontColor(this.theme.textSecondary)
                    .maxLines(1)
                }
                .width('100%')
                .padding({ left: 14, right: 14, top: 9, bottom: 9 })
                .onClick(() => {
                  this.onSelectQueueTrack(qItem);
                  this.queueVisible = false;
                })
              }
            })
          }
          .height(260)
        }
        .width('100%')
        .backgroundColor(this.theme.surfaceElevated)
        .border({ width: { top: 1 }, color: this.theme.borderStrong })
      }
    }
    .width('100%')
    .height('100%')
  }
}
