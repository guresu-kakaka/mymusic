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
import { AppIcon } from './AppIcon';
import uiMaterial from '@ohos.arkui.uiMaterial';
import { backDispatcher } from '../service/BackDispatcher';

/** 将 #RRGGBB 转为 #AARRGGBB，用于叠加半透明玻璃光感。 */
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
export struct FullPlayerSheet {
  @Prop theme: ThemePalette;
  @Prop track: TrackItem;
  @Prop isPlaying: boolean;
  @Prop @Watch('onPositionChange') positionMs: number;
  @Prop durationMs: number;
  @Prop @Watch('onLyricsChanged') lyrics: LyricLine[];
  @Prop @Watch('onBilingualChanged') bilingualSubtitles: BilingualSubtitleLine[];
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
  onRemoveQueueTrack: (index: number) => void = () => {};
  onMoveQueueItem: (from: number, to: number) => void = () => {};
  @Prop cached: boolean = false;
  @Prop caching: boolean = false;
  @Prop cacheProgress: number = 0;
  onCache: () => void = () => {};

  @StorageProp('safeTopVp') safeTopVp: number = 0;
  @StorageProp('safeBottomVp') safeBottomVp: number = 0;
  @State pageIndex: number = 0;
  private swiperController: SwiperController = new SwiperController();
  @State queueVisible: boolean = false;
  // 当前高亮行缓存：仅在行变化时更新，避免进度高频刷新时每个歌词项重复遍历计算
  @State activeLyricIdx: number = -1;
  @State activeBilingualIdx: number = -1;
  private subScroller: Scroller = new Scroller();
  private lrcScroller: Scroller = new Scroller();
  private lastSnappedIdx: number = -1;
  private lyricUserPaused: boolean = false;
  private lyricResumeTimer: number = -1;
  private unregisterBack: (() => void) | null = null;

  // 官方沉浸液态玻璃：THIN 材质 + 低透明染色 + 按压交互光感。
  private immersiveGlass(): uiMaterial.ImmersiveMaterial {
    return new uiMaterial.ImmersiveMaterial({
      style: uiMaterial.ImmersiveStyle.THIN,
      materialColor: withAlpha(this.theme.surface, this.theme.isDark ? 0.22 : 0.30),
      colorInvert: false,
      applyShadow: false,
      interactive: true,
      lightEffect: { color: '#FFFFFF' },
    });
  }

  aboutToAppear(): void {
    // 系统返回：播放队列抽屉打开时先关抽屉，否则交给 Index 关闭整个播放页。
    this.unregisterBack = backDispatcher.register(() => {
      if (this.queueVisible) {
        this.toggleQueue(false);
        return true;
      }
      return false;
    });
  }

  aboutToDisappear(): void {
    if (this.unregisterBack) {
      this.unregisterBack();
      this.unregisterBack = null;
    }
    if (this.lyricResumeTimer >= 0) {
      clearTimeout(this.lyricResumeTimer);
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

  // 预览两行：当前句 + 下一句（跳过空行），用于固定高度的歌词预览区。
  private previewLyricLines(): LyricLine[] {
    const out: LyricLine[] = [];
    if (this.isPodcast() || this.lyrics.length === 0) {
      return out;
    }
    const idx = this.activeLyricIdx;
    if (idx < 0 || idx >= this.lyrics.length) {
      return out;
    }
    for (let k = 0; k < 2; k++) {
      const li = idx + k;
      if (li < this.lyrics.length && this.lyrics[li].text.trim().length > 0) {
        out.push(this.lyrics[li]);
      }
    }
    return out;
  }

  private snapSubtitleImmediate(): void {
    if (this.isPodcast()) {
      const idx = this.getActiveBilingualIndex();
      this.activeBilingualIdx = idx;
      if (idx >= 0) {
        this.lastSnappedIdx = idx;
        this.subScroller.scrollToIndex(idx, false, ScrollAlign.CENTER);
      }
    } else {
      const idx = this.getActiveLyricIndex();
      this.activeLyricIdx = idx;
      if (idx >= 0) {
        this.lastSnappedIdx = idx;
        this.lrcScroller.scrollToIndex(idx, false, ScrollAlign.CENTER);
      }
    }
  }

  // 切歌 / 歌词加载后重置高亮并立即定位，避免沿用上一首的行索引。
  private onLyricsChanged(): void {
    this.activeLyricIdx = -1;
    this.lastSnappedIdx = -1;
    this.snapSubtitleImmediate();
  }

  private onBilingualChanged(): void {
    this.activeBilingualIdx = -1;
    this.snapSubtitleImmediate();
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

  private repeatIcon(): Resource {
    if (this.settings.repeatMode === 'shuffle') {
      return $r('app.media.ic_shuffle');
    }
    if (this.settings.repeatMode === 'track') {
      return $r('app.media.ic_repeat_one');
    }
    return $r('app.media.ic_repeat');
  }

  // 播放进度变化时，把当前歌词/字幕平滑滚动到屏幕中央；用户手动拖动后短暂暂停跟随。
  private onPositionChange(): void {
    if (this.pageIndex !== 1) {
      return;
    }
    if (this.isPodcast()) {
      const idx = this.getActiveBilingualIndex();
      if (idx < 0 || idx === this.activeBilingualIdx) {
        return;
      }
      this.activeBilingualIdx = idx;
      if (!this.lyricUserPaused) {
        this.subScroller.scrollToIndex(idx, true, ScrollAlign.CENTER);
      }
      return;
    }
    const idx = this.getActiveLyricIndex();
    if (idx < 0 || idx === this.activeLyricIdx) {
      return;
    }
    this.activeLyricIdx = idx;
    this.lastSnappedIdx = idx;
    if (!this.lyricUserPaused) {
      this.lrcScroller.scrollToIndex(idx, true, ScrollAlign.CENTER);
    }
  }

  private pauseLyricFollow(): void {
    this.lyricUserPaused = true;
    if (this.lyricResumeTimer >= 0) {
      clearTimeout(this.lyricResumeTimer);
    }
    this.lyricResumeTimer = setTimeout(() => {
      this.lyricUserPaused = false;
      const idx = this.getActiveLyricIndex();
      if (idx >= 0) {
        this.activeLyricIdx = idx;
        this.lastSnappedIdx = idx;
        this.lrcScroller.scrollToIndex(idx, true, ScrollAlign.CENTER);
      }
    }, 4000);
  }

  private hasLyricTranslation(): boolean {
    for (let i = 0; i < this.lyrics.length; i++) {
      const t = this.lyrics[i].translated;
      if (t !== undefined && t.length > 0) {
        return true;
      }
    }
    return false;
  }

  private toggleQueue(visible: boolean): void {
    animateTo({ duration: 260, curve: Curve.EaseOut }, () => {
      this.queueVisible = visible;
    });
  }

  // 圆形液态玻璃表面：系统模糊材质 + 对角折射 + 顶部镜面高光 + 底部折射暗边 + 亮边。
  @Builder
  glassCircleSurface() {
    Stack() {
      Column()
        .width('100%')
        .height('100%')
        .borderRadius(21)
        .systemMaterial(this.immersiveGlass())
        .backdropBlur(18)
        .backgroundColor(withAlpha(this.theme.surface, this.theme.isDark ? 0.28 : 0.34))
        .linearGradient({
          direction: GradientDirection.LeftTop,
          colors: [
            [withAlpha('#FFFFFF', this.theme.isDark ? 0.22 : 0.6), 0.0],
            [withAlpha('#FFFFFF', this.theme.isDark ? 0.07 : 0.16), 0.45],
            [withAlpha(this.theme.primary, this.theme.isDark ? 0.30 : 0.22), 1.0],
          ],
        })
        .border({
          width: 1,
          color: withAlpha('#FFFFFF', this.theme.isDark ? 0.18 : 0.8),
        })
        .clip(true)

      // 顶部镜面反光（柔和衰减，不形成硬边）
      Column()
        .width('82%')
        .height('40%')
        .borderRadius({ topLeft: 21, topRight: 21 })
        .linearGradient({
          direction: GradientDirection.Bottom,
          colors: [
            [withAlpha('#FFFFFF', this.theme.isDark ? 0.30 : 0.85), 0.0],
            [withAlpha('#FFFFFF', 0.0), 1.0],
          ],
        })
        .position({ x: '9%', y: 0 })
    }
    .width('100%')
    .height('100%')
  }

  build() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column() {
        // Header：圆形毛玻璃图标按钮（收起 / 歌词·黑胶切换），不显示文字。
        Row() {
          Stack() {
            this.glassCircleSurface()
            AppIcon({ iconResource: $r('app.media.ic_chevron_down'), iconSize: 20, iconColor: this.theme.primary })
          }
          .width(42)
          .height(42)
          .borderRadius(21)
          .shadow({
            radius: 12,
            color: withAlpha('#2A1B5E', this.theme.isDark ? 0.4 : 0.14),
            offsetX: 0,
            offsetY: 5,
          })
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

          Stack() {
            this.glassCircleSurface()
            AppIcon({ iconResource: $r('app.media.ic_lyrics'), iconSize: 20, iconColor: this.theme.primary })
              .opacity(this.pageIndex === 0 ? 1 : 0)
              .rotate({ angle: this.pageIndex === 0 ? 0 : -90 })
              .animation({ duration: 280, curve: Curve.EaseInOut })
            AppIcon({ iconResource: $r('app.media.ic_disc'), iconSize: 20, iconColor: this.theme.primary })
              .opacity(this.pageIndex === 1 ? 1 : 0)
              .rotate({ angle: this.pageIndex === 1 ? 0 : 90 })
              .animation({ duration: 280, curve: Curve.EaseInOut })
          }
          .width(42)
          .height(42)
          .borderRadius(21)
          .shadow({
            radius: 12,
            color: withAlpha('#2A1B5E', this.theme.isDark ? 0.4 : 0.14),
            offsetX: 0,
            offsetY: 5,
          })
          .onClick(() => {
            const target = this.pageIndex === 0 ? 1 : 0;
            this.swiperController.changeIndex(target, true);
          })
        }
        .width('100%')
        .padding({ left: 16, right: 16, top: 10 + this.safeTopVp, bottom: 8 })

        // Main swipeable area: Page 0 = Vinyl Turntable, Page 1 = Lyrics / Bilingual Subtitles
        Swiper(this.swiperController) {
          // Page 0: Vinyl Turntable + Metadata
          Column() {
            Blank().height(30)

            Stack({ alignContent: Alignment.Center }) {
              // Spinning vinyl disc
              VinylDisc({
                theme: this.theme,
                coverUrl: this.track.coverUrl ?? '',
                isPlaying: this.isPlaying,
              })

              // Tonearm：转轴 + 臂杆 + 唱头/唱针；播放时落下搭在唱片上，暂停时向右抬起。
              Column() {
                Stack() {
                  Circle({ width: 27, height: 27 }).fill(this.theme.borderStrong)
                  Circle({ width: 17, height: 17 }).fill(this.theme.primary)
                  Circle({ width: 6, height: 6 }).fill(this.theme.bgBase)
                }
                .width(27)
                .height(27)

                Column({ space: 0 }) {
                  Rect()
                    .width(4)
                    .height(99)
                    .fill(this.theme.textSecondary)
                    .radius(2)
                  Column({ space: 0 }) {
                    Rect()
                      .width(15)
                      .height(17)
                      .fill(this.theme.primary)
                      .radius(3)
                    Rect()
                      .width(2)
                      .height(6)
                      .fill(this.theme.textOnPrimary)
                  }
                  .alignItems(HorizontalAlign.Center)
                  .margin({ top: -1 })
                }
                .alignItems(HorizontalAlign.Center)
              }
              .alignItems(HorizontalAlign.Center)
              .position({ x: 224, y: 7 })
              .rotate({
                angle: this.isPlaying ? 26 : -28,
                centerX: 14,
                centerY: 14,
              })
              .animation({ duration: 320, curve: Curve.EaseInOut })
            }
            .width(300)
            .height(292)

            Column({ space: 10 }) {
              // 大标题（左对齐，参考主流播放页排版）
              Text(this.track.title)
                .fontSize(23)
                .fontWeight(FontWeight.Bold)
                .fontColor(this.theme.textPrimary)
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
                .width('100%')

              // 歌手 + 音源标签
              Row({ space: 8 }) {
                Text(this.track.artist)
                  .fontSize(14)
                  .fontColor(this.theme.textSecondary)
                  .maxLines(1)
                  .textOverflow({ overflow: TextOverflow.Ellipsis })
                  .layoutWeight(1)
                Text(this.isPodcast() ? '播客' : 'MSCD')
                  .fontSize(10.5)
                  .fontColor(this.theme.textSecondary)
                  .backgroundColor(this.theme.surfaceSoft)
                  .padding({ left: 7, right: 7, top: 3, bottom: 3 })
                  .borderRadius(5)
              }
              .width('100%')
              .alignItems(VerticalAlign.Center)

              // 歌词预览：当前句 + 下一句，固定两行高度，歌词切换不顶动歌名与歌手；点击进入完整歌词页
              Column({ space: 3 }) {
                ForEach(this.previewLyricLines(), (line: LyricLine, li: number) => {
                  Text(line.text)
                    .fontSize(14.5)
                    .lineHeight(22)
                    .fontWeight(li === 0 ? FontWeight.Medium : FontWeight.Normal)
                    .fontColor(li === 0 ? this.theme.textSecondary : this.theme.textMuted)
                    .maxLines(1)
                    .textOverflow({ overflow: TextOverflow.Ellipsis })
                    .width('100%')
                }, (line: LyricLine) => `${line.timeMs}`)
              }
              .width('100%')
              .height(44)
              .justifyContent(FlexAlign.Start)
              .onClick(() => this.swiperController.changeIndex(1, true))
            }
            .width('100%')
            .padding({ left: 24, right: 24 })
            .margin({ top: 18 })
            .alignItems(HorizontalAlign.Start)

            Blank().layoutWeight(0.6)
          }
          .width('100%')
          .height('100%')

          // Page 1: Synchronized Lyrics OR Bilingual Podcast Subtitles
          Column({ space: 10 }) {
            Row({ space: 10 }) {
              Text(this.track.title)
                .fontSize(16)
                .fontWeight(FontWeight.Bold)
                .fontColor(this.theme.textPrimary)
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
                .layoutWeight(1)

              if (!this.isPodcast() && this.hasLyricTranslation()) {
                Row({ space: 6 }) {
                  ForEach(['bilingual', 'original', 'translated'] as SubtitleDisplayMode[], (m: SubtitleDisplayMode) => {
                    Text(m === 'bilingual' ? '双语' : (m === 'original' ? '原文' : '译文'))
                      .fontSize(11)
                      .fontWeight(FontWeight.Medium)
                      .fontColor(this.settings.subtitleDisplayMode === m ? this.theme.textOnPrimary : this.theme.textSecondary)
                      .backgroundColor(this.settings.subtitleDisplayMode === m ? this.theme.primary : this.theme.surfaceSoft)
                      .padding({ left: 9, right: 9, top: 4, bottom: 4 })
                      .borderRadius(this.theme.radiusPill)
                      .onClick(() => this.onChangeSubMode(m))
                  })
                }
              }
            }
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
                          .fontColor(idx === this.activeBilingualIdx ? this.theme.primary : this.theme.textMuted)
                        if (this.settings.subtitleDisplayMode !== 'translated') {
                          Text(line.original)
                            .fontSize(14.5)
                            .fontWeight(idx === this.activeBilingualIdx ? FontWeight.Bold : FontWeight.Normal)
                            .fontColor(idx === this.activeBilingualIdx ? this.theme.textPrimary : this.theme.textSecondary)
                        }
                        if (this.settings.subtitleDisplayMode !== 'original') {
                          Text(line.translated)
                            .fontSize(13)
                            .fontColor(idx === this.activeBilingualIdx ? this.theme.textPrimary : this.theme.textMuted)
                        }
                      }
                      .width('100%')
                      .padding(12)
                      .backgroundColor(idx === this.activeBilingualIdx ? this.theme.primarySoft : Color.Transparent)
                      .borderRadius(12)
                      .alignItems(HorizontalAlign.Start)
                      .onClick(() => this.onSeek(line.timeMs))
                    }
                  })
                }
                .layoutWeight(1)
                .padding({ left: 16, right: 16 })
                .scrollBar(BarState.Off)
                .onTouch((event: TouchEvent) => {
                  if (event.type === TouchType.Down) {
                    this.pauseLyricFollow();
                  }
                })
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
              List({ scroller: this.lrcScroller, space: 10 }) {
                ForEach(this.lyrics, (line: LyricLine, idx: number) => {
                  ListItem() {
                    Column({ space: 3 }) {
                      if (this.settings.subtitleDisplayMode !== 'translated') {
                        Text(line.text)
                          .width('100%')
                          .textAlign(TextAlign.Center)
                          .fontSize(idx === this.activeLyricIdx ? 18 : 14.5)
                          .fontWeight(idx === this.activeLyricIdx ? FontWeight.Bold : FontWeight.Normal)
                          .fontColor(idx === this.activeLyricIdx ? this.theme.primary : this.theme.textSecondary)
                          .animation({ duration: 220, curve: Curve.EaseOut })
                      }
                      if (this.settings.subtitleDisplayMode !== 'original' &&
                        line.translated !== undefined && line.translated.length > 0) {
                        Text(line.translated)
                          .width('100%')
                          .textAlign(TextAlign.Center)
                          .fontSize(idx === this.activeLyricIdx ? 13 : 12)
                          .fontWeight(idx === this.activeLyricIdx ? FontWeight.Medium : FontWeight.Normal)
                          .fontColor(idx === this.activeLyricIdx ? this.theme.primary : this.theme.textMuted)
                          .opacity(idx === this.activeLyricIdx ? 0.92 : 0.72)
                          .animation({ duration: 220, curve: Curve.EaseOut })
                      }
                      if (this.settings.subtitleDisplayMode === 'translated' &&
                        (line.translated === undefined || line.translated.length === 0)) {
                        Text(line.text)
                          .width('100%')
                          .textAlign(TextAlign.Center)
                          .fontSize(idx === this.activeLyricIdx ? 18 : 14.5)
                          .fontWeight(idx === this.activeLyricIdx ? FontWeight.Bold : FontWeight.Normal)
                          .fontColor(idx === this.activeLyricIdx ? this.theme.primary : this.theme.textSecondary)
                      }
                    }
                    .width('100%')
                    .padding({ top: 5, bottom: 5 })
                    .onClick(() => this.onSeek(line.timeMs))
                  }
                })
              }
              .layoutWeight(1)
              .padding({ left: 24, right: 24, top: 12, bottom: 12 })
              .scrollBar(BarState.Off)
              .onTouch((event: TouchEvent) => {
                if (event.type === TouchType.Down) {
                  this.pauseLyricFollow();
                }
              })
              .onAppear(() => this.snapSubtitleImmediate())
            }
          }
          .width('100%')
          .height('100%')
        }
        .index(this.pageIndex)
        .indicator(false)
        .loop(false)
        .duration(340)
        .curve(Curve.EaseInOut)
        .onChange((idx: number) => {
          this.pageIndex = idx;
          if (idx === 1) {
            setTimeout(() => this.snapSubtitleImmediate(), 340);
          }
        })
        .layoutWeight(1)

        // Bottom Dock: Seekbar + Transport（左：播放模式/倍速，中：上一首/播放/下一首，右：队列）
        Column({ space: 10 }) {
          // 操作行：收藏 / 缓存居中放大；播客右侧为倍速与快退快进
          Row() {
            Row({ space: 30 }) {
              Row({ space: 6 }) {
                AppIcon({
                  iconResource: this.isFavorite ? $r('app.media.ic_heart') : $r('app.media.ic_heart_outline'),
                  iconSize: 22,
                  iconColor: this.isFavorite ? this.theme.primary : this.theme.textSecondary,
                })
                Text(this.isFavorite ? '已收藏' : '收藏')
                  .fontSize(13.5)
                  .fontColor(this.isFavorite ? this.theme.primary : this.theme.textSecondary)
              }
              .padding({ left: 10, right: 10, top: 7, bottom: 7 })
              .onClick(() => this.onToggleFavorite())

              Row({ space: 6 }) {
                if (this.caching) {
                  LoadingProgress().width(20).height(20).color(this.theme.primary)
                  Text(`${Math.round(this.cacheProgress * 100)}%`)
                    .fontSize(13.5)
                    .fontColor(this.theme.primary)
                } else if (this.cached) {
                  // 已缓存：实心下载 + 右下角圆形对勾角标（描边取播放器底色，与主图标分离）。
                  Stack({ alignContent: Alignment.BottomEnd }) {
                    AppIcon({
                      iconResource: $r('app.media.ic_download'),
                      iconSize: 22,
                      iconColor: this.theme.primary,
                    })
                    Row() {
                      AppIcon({
                        iconResource: $r('app.media.ic_check'),
                        iconSize: 7,
                        iconColor: this.theme.textOnPrimary,
                      })
                    }
                    .width(11)
                    .height(11)
                    .borderRadius(5.5)
                    .backgroundColor(this.theme.primary)
                    .border({ width: 1.5, color: this.theme.bgBase })
                    .justifyContent(FlexAlign.Center)
                    .alignItems(VerticalAlign.Center)
                    .offset({ x: 3, y: 3 })
                  }
                  .width(22)
                  .height(22)
                  Text('已缓存')
                    .fontSize(13.5)
                    .fontColor(this.theme.primary)
                } else {
                  AppIcon({
                    iconResource: $r('app.media.ic_download'),
                    iconSize: 22,
                    iconColor: this.theme.textSecondary,
                  })
                  Text('缓存')
                    .fontSize(13.5)
                    .fontColor(this.theme.textSecondary)
                }
              }
              .padding({ left: 10, right: 10, top: 7, bottom: 7 })
              .onClick(() => this.onCache())
            }
            .layoutWeight(1)
            .justifyContent(FlexAlign.Center)

            if (this.isPodcast()) {
              Row({ space: 18 }) {
                Text(`${this.settings.playbackRate}x 倍速`)
                  .fontSize(13)
                  .fontColor(this.theme.primary)
                  .onClick(() => this.onCycleRate())
                Text('-15s')
                  .fontSize(13)
                  .fontColor(this.theme.textSecondary)
                  .onClick(() => this.onSeek(Math.max(0, this.positionMs - 15000)))
                Text('+30s')
                  .fontSize(13)
                  .fontColor(this.theme.textSecondary)
                  .onClick(() => this.onSeek(this.positionMs + 30000))
              }
              .alignItems(VerticalAlign.Center)
            }
          }
          .width('100%')
          .alignItems(VerticalAlign.Center)

          Slider({
            value: this.positionMs,
            min: 0,
            max: this.durationMs > 0 ? this.durationMs : 1000,
          })
            .selectedColor(this.theme.primary)
            .trackColor(this.theme.border)
            .trackThickness(3)
            .blockSize({ width: 12, height: 12 })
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

          // 五键：播放模式 / 上一首 / 播放 / 下一首 / 播放队列
          Row() {
            AppIcon({
              iconResource: this.repeatIcon(),
              iconSize: 23,
              iconColor: this.theme.primary,
            })
              .padding(10)
              .onClick(() => this.onCycleRepeat())

            AppIcon({ iconResource: $r('app.media.ic_prev'), iconSize: 30, iconColor: this.theme.textPrimary })
              .padding(10)
              .onClick(() => this.onPrev())

            Row() {
              AppIcon({
                iconResource: this.isPlaying ? $r('app.media.ic_pause') : $r('app.media.ic_play'),
                iconSize: 30,
                iconColor: this.theme.textOnPrimary,
              })
            }
            .width(66)
            .height(66)
            .borderRadius(33)
            .justifyContent(FlexAlign.Center)
            .backgroundColor(this.theme.primary)
            .onClick(() => this.onTogglePlay())

            AppIcon({ iconResource: $r('app.media.ic_next'), iconSize: 30, iconColor: this.theme.textPrimary })
              .padding(10)
              .onClick(() => this.onNext())

            AppIcon({ iconResource: $r('app.media.ic_queue'), iconSize: 23, iconColor: this.theme.textSecondary })
              .padding(10)
              .onClick(() => this.toggleQueue(true))
          }
          .width('100%')
          .justifyContent(FlexAlign.SpaceEvenly)
          .alignItems(VerticalAlign.Center)
          .padding({ bottom: 14 + this.safeBottomVp })
        }
        .padding({ left: 24, right: 24, top: 2 })
      }
      .width('100%')
      .height('100%')
      .backgroundColor(this.theme.bgBase)

      // Queue Drawer Overlay：半透明遮罩 + 底部圆角弹层，进出场带位移/淡入淡出。
      if (this.queueVisible) {
        Column()
          .width('100%')
          .height('100%')
          .backgroundColor('rgba(24,18,48,0.45)')
          .onClick(() => this.toggleQueue(false))
          .transition(TransitionEffect.OPACITY.animation({ duration: 220 }))

        Column() {
          Row() {
            Row()
              .width(38)
              .height(4)
              .borderRadius(2)
              .backgroundColor(this.theme.borderStrong)
          }
          .width('100%')
          .justifyContent(FlexAlign.Center)
          .padding({ top: 10, bottom: 2 })

          Row() {
            Text(`播放队列 · ${this.queue.length}`)
              .fontSize(15)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.theme.textPrimary)
            Blank()
            AppIcon({ iconResource: $r('app.media.ic_close'), iconSize: 18, iconColor: this.theme.textSecondary })
              .padding(6)
              .onClick(() => this.toggleQueue(false))
          }
          .width('100%')
          .padding({ left: 18, right: 12, top: 8, bottom: 8 })

          List({ space: 0 }) {
            if (this.queue.length === 0) {
              ListItem() {
                Column({ space: 8 }) {
                  AppIcon({ iconResource: $r('app.media.ic_queue'), iconSize: 30, iconColor: this.theme.textMuted })
                  Text('队列是空的，去首页选歌吧')
                    .fontSize(12.5)
                    .fontColor(this.theme.textMuted)
                }
                .width('100%')
                .padding({ top: 56, bottom: 56 })
                .justifyContent(FlexAlign.Center)
              }
            }
            ForEach(this.queue, (qItem: TrackItem, idx: number) => {
              ListItem() {
                Row({ space: 4 }) {
                  // 歌名 - 歌手 单行，点击播放并收起抽屉
                  Text() {
                    Span(qItem.title)
                      .fontSize(13.5)
                      .fontWeight(qItem.id === this.track.id ? FontWeight.Bold : FontWeight.Medium)
                      .fontColor(qItem.id === this.track.id ? this.theme.primary : this.theme.textPrimary)
                    Span('  -  ')
                      .fontSize(12.5)
                      .fontColor(this.theme.textMuted)
                    Span(qItem.artist)
                      .fontSize(12)
                      .fontColor(this.theme.textSecondary)
                  }
                  .layoutWeight(1)
                  .maxLines(1)
                  .textOverflow({ overflow: TextOverflow.Ellipsis })
                  .onClick(() => {
                    this.onSelectQueueTrack(qItem);
                    this.toggleQueue(false);
                  })

                  // 右侧：上移 / 下移 / 移除（轻量图标，兄弟节点不触发播放）
                  Row({ space: 0 }) {
                    if (idx > 0) {
                      AppIcon({ iconResource: $r('app.media.ic_chevron_down'), iconSize: 15, iconColor: this.theme.textMuted })
                        .rotate({ angle: 180 })
                        .padding(6)
                        .onClick(() => this.onMoveQueueItem(idx, idx - 1))
                    }
                    if (idx < this.queue.length - 1) {
                      AppIcon({ iconResource: $r('app.media.ic_chevron_down'), iconSize: 15, iconColor: this.theme.textMuted })
                        .padding(6)
                        .onClick(() => this.onMoveQueueItem(idx, idx + 1))
                    }
                    AppIcon({ iconResource: $r('app.media.ic_close'), iconSize: 15, iconColor: this.theme.textMuted })
                      .padding(6)
                      .onClick(() => this.onRemoveQueueTrack(idx))
                  }
                  .alignItems(VerticalAlign.Center)
                }
                .width('100%')
                .padding({ left: 20, right: 10, top: 5, bottom: 5 })
                .alignItems(VerticalAlign.Center)
              }
            }, (qItem: TrackItem, idx: number) => `${qItem.id}_${idx}`)
          }
          .padding({ left: 0, right: 0, bottom: 12 + this.safeBottomVp })
          .animation({ duration: 220, curve: Curve.EaseOut })
        }
        .width('100%')
        .constraintSize({ maxHeight: '62%' })
        .backgroundColor(this.theme.surface)
        .borderRadius({ topLeft: 26, topRight: 26 })
        .transition(
          TransitionEffect.move(TransitionEdge.BOTTOM)
            .animation({ duration: 280, curve: Curve.EaseOut })
        )
      }
    }
    .width('100%')
    .height('100%')
  }
}

// 黑胶唱片：旋转状态收敛在子组件内部，16ms 驱动，避免每帧重建整个播放页造成掉帧。
@Component
struct VinylDisc {
  @Prop theme: ThemePalette;
  @Prop coverUrl: string = '';
  @Prop @Watch('onPlayingChanged') isPlaying: boolean = false;
  @State angle: number = 0;
  private spinTimer: number = -1;

  aboutToAppear(): void {
    this.startSpin();
  }

  aboutToDisappear(): void {
    this.stopSpin();
  }

  onPlayingChanged(): void {
    if (this.isPlaying) {
      this.startSpin();
    } else {
      this.stopSpin();
    }
  }

  private startSpin(): void {
    if (this.spinTimer >= 0) {
      return;
    }
    this.spinTimer = setInterval(() => {
      this.angle = (this.angle + 0.73) % 360;
    }, 16);
  }

  private stopSpin(): void {
    if (this.spinTimer >= 0) {
      clearInterval(this.spinTimer);
      this.spinTimer = -1;
    }
  }

  build() {
    Stack({ alignContent: Alignment.Center }) {
      Circle({ width: 278, height: 278 })
        .fill('#141518')
        .stroke(this.theme.borderStrong)
        .strokeWidth(2)

      Circle({ width: 228, height: 228 })
        .fill(Color.Transparent)
        .stroke('#2A2C32')
        .strokeWidth(1)

      if (this.coverUrl.length > 0) {
        Image(this.coverUrl)
          .width(170)
          .height(170)
          .borderRadius(85)
          .objectFit(ImageFit.Cover)
      } else {
        Circle({ width: 170, height: 170 })
          .fill(this.theme.primarySoft)
      }

      Circle({ width: 18, height: 18 })
        .fill(this.theme.bgBase)
        .stroke(this.theme.primary)
        .strokeWidth(2)
    }
    .rotate({ angle: this.angle })
  }
}
