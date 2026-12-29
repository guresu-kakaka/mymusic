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
import { pasteboard } from '@kit.BasicServicesKit';
import { promptAction } from '@kit.ArkUI';
import { pluginSourceLabel } from '../service/plugins/PluginManager';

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
  @Prop @Watch('onTrackChanged') track: TrackItem;
  @Prop isPlaying: boolean;
  @Prop @Watch('onPositionChange') positionMs: number;
  @Prop durationMs: number;
  @Prop @Watch('onLyricsChanged') lyrics: LyricLine[];
  @Prop @Watch('onBilingualChanged') bilingualSubtitles: BilingualSubtitleLine[];
  @Prop translatingPodcast: boolean;
  @Prop translateStatus: string;
  @Prop translateError: string = '';
  @Prop asrAvailable: boolean = false;
  @Prop asrBusy: boolean = false;
  @Prop asrStatus: string = '';
  @Prop asrError: string = '';
  @Prop settings: AppSettings;
  @Prop isFavorite: boolean;
  @Prop queue: TrackItem[];
  @Prop errorText: string = '';
  @Prop errorDetail: string = '';
  @Prop isLoading: boolean = false;

  onClose: () => void = () => {};
  onTogglePlay: () => void = () => {};
  onNext: () => void = () => {};
  onPrev: () => void = () => {};
  onRetry: () => void = () => {};
  onSeek: (ms: number) => void = () => {};
  onCycleRepeat: () => void = () => {};
  onCycleRate: () => void = () => {};
  onToggleFavorite: () => void = () => {};
  onChangeSubMode: (mode: SubtitleDisplayMode) => void = () => {};
  onTranslatePodcast: (manual: boolean) => void = () => {};
  onAsrTranscribe: () => void = () => {};
  onOpenSettings: () => void = () => {};
  onSearchArtist: (artist: string) => void = () => {};
  onSelectQueueTrack: (t: TrackItem) => void = () => {};
  onRemoveQueueTrack: (index: number) => void = () => {};
  onMoveQueueItem: (from: number, to: number) => void = () => {};
  @Prop cached: boolean = false;
  @Prop caching: boolean = false;
  @Prop cacheProgress: number = 0;
  onCache: () => void = () => {};

  // 复制完整失败诊断（取流端点 + AVPlayer 错误），便于反馈给开发者定位凌晨故障。
  private copyErrorDetail(): void {
    const text = this.errorDetail || this.errorText;
    if (!text) {
      return;
    }
    try {
      const data = pasteboard.createData(pasteboard.MIMETYPE_TEXT_PLAIN, text);
      void pasteboard.getSystemPasteboard().setData(data);
      promptAction.showToast({ message: '已复制错误详情', duration: 1800 });
    } catch {
      promptAction.showToast({ message: '复制失败', duration: 1800 });
    }
  }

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
  private lastTrackId: string = '';
  // 歌词/字幕内容指纹：父组件每 200ms 快照会经 @Prop 重新下发同内容数组，
  // 若不做指纹比对，@Watch 会高频复位手动暂停态与高亮，导致手动滑动被拽回。
  private lastLyricFingerprint: string = '';
  private lastBilingualFingerprint: string = '';
  private lyricUserPaused: boolean = false;
  // 手指是否正处于拖拽歌词列表中（由 onScrollFrameBegin 的 ScrollState 权威判定，
  // 避免程序化 scrollToIndex 动画触发的滚动生命周期被误判成用户拖拽）。
  private lyricDragging: boolean = false;
  private lyricResumeTimer: number = -1;
  private unregisterBack: (() => void) | null = null;

  // 背景线条纹路：静态绘制一次，不随播放/歌词进度重绘，避免增加合成开销（#36）。
  private bgPatternSettings: RenderingContextSettings = new RenderingContextSettings(true);
  private bgPatternCtx: CanvasRenderingContext2D = new CanvasRenderingContext2D(this.bgPatternSettings);
  private bgW: number = 0;
  private bgH: number = 0;

  // 玻璃圆钮背板：与底部 Dock 同档 THIN 强透明 + 对齐雾面底色，避免纯透明无玻璃质感。
  private immersiveGlass(): uiMaterial.ImmersiveMaterial {
    return new uiMaterial.ImmersiveMaterial({
      style: uiMaterial.ImmersiveStyle.THIN,
      materialColor: withAlpha(this.theme.surface, this.theme.isDark ? 0.30 : 0.40),
      colorInvert: false,
      applyShadow: false,
      interactive: true,
      lightEffect: { color: '#FFFFFF' },
    });
  }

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
    const cy1: number = -h * 0.04;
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
    const cy2: number = h * 1.06;
    const r2: number[] = [150, 205, 260];
    for (let i = 0; i < r2.length; i++) {
      ctx.globalAlpha = baseA * 0.72 * (1 - i * 0.18);
      ctx.strokeStyle = this.theme.primary;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(cx2, cy2, r2[i], 0, Math.PI * 2);
      ctx.stroke();
    }

    // 左侧上部声波柱（与页面左右边距 28 对齐）。
    this.drawWaveBars(ctx, 28, h * 0.20, [12, 22, 34, 20, 10], 7, 3, baseA * 1.05);
    // 右侧偏下声波柱，右缘对齐 28。
    const rightHeights: number[] = [10, 20, 32, 18, 9];
    const totalW: number = rightHeights.length * 3 + (rightHeights.length - 1) * 7;
    this.drawWaveBars(ctx, w - 28 - totalW, h * 0.82, rightHeights, 7, 3, baseA * 0.85);

    ctx.globalAlpha = 1;
  }

  @Builder
  backgroundPatternLayer() {
    Canvas(this.bgPatternCtx)
      .width('100%')
      .height('100%')
      .hitTestBehavior(HitTestMode.None)
      // 换主题色/深浅色时重建并重新绘制。
      .key(`${this.theme.primary}_${this.theme.isDark ? 1 : 0}`)
      .onAreaChange((_oldArea: Area, newArea: Area) => {
        this.bgW = newArea.width as number;
        this.bgH = newArea.height as number;
        this.drawBackgroundPattern();
      })
      .onReady(() => this.drawBackgroundPattern())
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
    // 用户手动拖动歌词期间，任何重排/出现都不强制居中，避免把用户拽回当前句。
    if (this.lyricUserPaused) {
      return;
    }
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
    const first = this.lyrics.length > 0 ? this.lyrics[0].timeMs : -1;
    const last = this.lyrics.length > 0 ? this.lyrics[this.lyrics.length - 1].timeMs : -1;
    const fp = this.lyrics.length + '@' + first + ':' + last;
    // 同首歌的歌词被父组件每 200ms 重复下发时，指纹不变：保留手动暂停态与高亮，
    // 不复位、不强制居中，避免手动滑动被拽回。
    if (fp === this.lastLyricFingerprint) {
      return;
    }
    this.lastLyricFingerprint = fp;
    if (this.lyricResumeTimer >= 0) {
      clearTimeout(this.lyricResumeTimer);
      this.lyricResumeTimer = -1;
    }
    this.lyricUserPaused = false;
    this.activeLyricIdx = -1;
    this.lastSnappedIdx = -1;
    this.snapSubtitleImmediate();
  }

  private onBilingualChanged(): void {
    const first = this.bilingualSubtitles.length > 0 ? this.bilingualSubtitles[0].timeMs : -1;
    const last = this.bilingualSubtitles.length > 0
      ? this.bilingualSubtitles[this.bilingualSubtitles.length - 1].timeMs : -1;
    const fp = this.bilingualSubtitles.length + '@' + first + ':' + last;
    if (fp === this.lastBilingualFingerprint) {
      return;
    }
    this.lastBilingualFingerprint = fp;
    if (this.lyricResumeTimer >= 0) {
      clearTimeout(this.lyricResumeTimer);
      this.lyricResumeTimer = -1;
    }
    this.lyricUserPaused = false;
    this.activeBilingualIdx = -1;
    this.snapSubtitleImmediate();
  }

  // 切到播客歌词页（或切歌后停留在该页）且没有字幕时，自动后台生成一次。
  // 父级对“同一首失败后不自动重试”做了去重，这里只负责在合适时机发起。
  private tryAutoTranslate(): void {
    if (!this.isPodcast() || this.pageIndex !== 1) {
      return;
    }
    if (this.translatingPodcast || this.bilingualSubtitles.length > 0) {
      return;
    }
    setTimeout(() => {
      if (!this.isPodcast() || this.pageIndex !== 1) {
        return;
      }
      if (this.translatingPodcast || this.bilingualSubtitles.length > 0) {
        return;
      }
      this.onTranslatePodcast(false);
    }, 350);
  }

  private onTrackChanged(): void {
    const nextId = this.track?.id ?? '';
    // 同曲快照每 200ms 重复下发：@Prop 对象每次都触发本回调，
    // 若无条件复位会反复清空指纹与手动暂停态，导致手动滑动被拽回当前句。
    // 仅在曲目 id 真正变化（切歌）时才复位跟随状态。
    if (nextId === this.lastTrackId) {
      return;
    }
    this.lastTrackId = nextId;
    this.activeBilingualIdx = -1;
    this.activeLyricIdx = -1;
    this.lastSnappedIdx = -1;
    this.lastLyricFingerprint = '';
    this.lastBilingualFingerprint = '';
    this.tryAutoTranslate();
  }

  private hasEstimatedSubtitle(): boolean {
    for (let i = 0; i < this.bilingualSubtitles.length; i++) {
      if (this.bilingualSubtitles[i].estimated === true) {
        return true;
      }
    }
    return false;
  }

  private isAsrSubtitle(): boolean {
    return this.bilingualSubtitles.length > 0 && this.bilingualSubtitles[0].source === 'asr';
  }

  private hasRssSubtitle(): boolean {
    for (let i = 0; i < this.bilingualSubtitles.length; i++) {
      if (this.bilingualSubtitles[i].source === 'rss') {
        return true;
      }
    }
    return false;
  }

  private currentSubtitleError(): string {
    if (this.asrError.length > 0) {
      return this.asrError;
    }
    return this.translateError;
  }

  private subtitleSourceHint(): string {
    if (this.asrError.length > 0) {
      return this.asrError;
    }
    if (this.isAsrSubtitle()) {
      return this.hasEstimatedSubtitle()
        ? 'AI 整段识别 · 时间为估算'
        : 'AI 逐句转写 · 时间轴精确';
    }
    if (this.hasRssSubtitle()) {
      return 'RSS 原生字幕 · 时间轴精确';
    }
    if (this.hasEstimatedSubtitle()) {
      return '简介分句为估算时间，可能与语音不同步';
    }
    return '';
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

  // 手指拖拽歌词列表期间暂停跟随：锁定当前位置，并取消待执行的回位倒计时。
  private pauseLyricFollow(): void {
    this.lyricDragging = true;
    this.lyricUserPaused = true;
    if (this.lyricResumeTimer >= 0) {
      clearTimeout(this.lyricResumeTimer);
      this.lyricResumeTimer = -1;
    }
  }

  // 松手/停止拖拽后，无操作 3 秒再跟随回当前句；拖拽期间再次触发会重置倒计时。
  private resumeLyricFollowLater(): void {
    this.lyricDragging = false;
    if (this.lyricResumeTimer >= 0) {
      clearTimeout(this.lyricResumeTimer);
    }
    this.lyricResumeTimer = setTimeout(() => {
      this.lyricUserPaused = false;
      if (this.isPodcast()) {
        const idx = this.getActiveBilingualIndex();
        if (idx >= 0) {
          this.activeBilingualIdx = idx;
          this.subScroller.scrollToIndex(idx, true, ScrollAlign.CENTER);
        }
      } else {
        const idx = this.getActiveLyricIndex();
        if (idx >= 0) {
          this.activeLyricIdx = idx;
          this.lastSnappedIdx = idx;
          this.lrcScroller.scrollToIndex(idx, true, ScrollAlign.CENTER);
        }
      }
    }, 3000);
  }

  // 每帧滚动状态回调：仅当处于手指拖拽(Scroll)时才暂停跟随；
  // 惯性(Fling)与程序化动画不视为用户拖拽，避免误锁后续自动跟随。
  private onLyricFrameBegin(offset: number, state: ScrollState): OnScrollFrameBeginHandlerResult {
    if (state === ScrollState.Scroll) {
      this.pauseLyricFollow();
    } else if (this.lyricDragging) {
      this.resumeLyricFollowLater();
    }
    return { offsetRemain: offset };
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
        .backdropBlur(14)
        .backgroundColor(withAlpha(this.theme.surface, this.theme.isDark ? 0.30 : 0.40))
        .linearGradient({
          direction: GradientDirection.LeftTop,
          colors: [
            [withAlpha('#FFFFFF', this.theme.isDark ? 0.16 : 0.30), 0.0],
            [withAlpha('#FFFFFF', this.theme.isDark ? 0.05 : 0.09), 0.5],
            [withAlpha(this.theme.primary, this.theme.isDark ? 0.30 : 0.22), 1.0],
          ],
        })
        .border({
          width: 1,
          color: withAlpha('#FFFFFF', this.theme.isDark ? 0.14 : 0.45),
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
      // 全局简约音乐线条纹路（最底层，不拦截触摸，不随播放进度重绘）。
      this.backgroundPatternLayer()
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
                  .onClick(() => {
                    if (this.isPodcast()) {
                      return;
                    }
                    const artist = (this.track.artist || '').trim();
                    if (artist) {
                      this.onSearchArtist(artist);
                    }
                  })
                Text(this.isPodcast() ? '播客' : pluginSourceLabel(this.track.pluginId))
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

                if (this.asrBusy) {
                  Row({ space: 6 }) {
                    LoadingProgress().width(16).height(16).color(this.theme.primary)
                    Text('转写中')
                      .fontSize(12)
                      .fontWeight(FontWeight.Bold)
                      .fontColor(this.theme.primary)
                  }
                } else if (this.asrAvailable) {
                  Text(this.isAsrSubtitle() ? '重新AI转写' : 'AI逐句转写')
                    .fontSize(12)
                    .fontWeight(FontWeight.Bold)
                    .fontColor(this.theme.textOnPrimary)
                    .backgroundColor(this.theme.primary)
                    .padding({ left: 12, right: 12, top: 6, bottom: 6 })
                    .borderRadius(this.theme.radiusPill)
                    .onClick(() => this.onAsrTranscribe())
                } else {
                  Text(this.translatingPodcast ? '翻译中...' : (this.translateError ? '重试翻译' : '翻译音频'))
                    .fontSize(12)
                    .fontWeight(FontWeight.Bold)
                    .fontColor(this.theme.textOnPrimary)
                    .backgroundColor(this.theme.primary)
                    .padding({ left: 12, right: 12, top: 6, bottom: 6 })
                    .borderRadius(this.theme.radiusPill)
                    .onClick(() => this.onTranslatePodcast(true))
                }
              }
              .width('100%')
              .padding({ left: 20, right: 20 })

              if (this.translatingPodcast || this.asrBusy) {
                Column({ space: 10 }) {
                  LoadingProgress().width(32).height(32).color(this.theme.primary)
                  Text(this.asrBusy
                    ? (this.asrStatus || '正在转写音频...')
                    : (this.translateStatus || '正在生成双语字幕...'))
                    .fontSize(13)
                    .fontColor(this.theme.textSecondary)
                    .textAlign(TextAlign.Center)
                    .padding({ left: 28, right: 28 })
                }
                .layoutWeight(1)
                .justifyContent(FlexAlign.Center)
              } else if (this.bilingualSubtitles.length === 0) {
                Column({ space: 12 }) {
                  Text(this.currentSubtitleError() || '支持中英 / 中日双语对照精听')
                    .fontSize(13.5)
                    .fontColor(this.currentSubtitleError() ? '#E5484D' : this.theme.textPrimary)
                    .textAlign(TextAlign.Center)
                    .padding({ left: 28, right: 28 })
                  if (this.asrAvailable) {
                    Button(this.asrError ? '重试 AI 转写' : 'AI 逐句转写（更准）')
                      .backgroundColor(this.theme.primary)
                      .fontColor(this.theme.textOnPrimary)
                      .onClick(() => this.onAsrTranscribe())
                    Text('或用节目简介免费生成')
                      .fontSize(12)
                      .fontColor(this.theme.primary)
                      .onClick(() => this.onTranslatePodcast(true))
                  } else {
                    Button(this.translateError ? '重试生成字幕' : '立即生成双语字幕')
                      .backgroundColor(this.theme.primary)
                      .fontColor(this.theme.textOnPrimary)
                      .onClick(() => this.onTranslatePodcast(true))
                    Text('配置转写 API Key 后可按音频逐句转写')
                      .fontSize(12)
                      .fontColor(this.theme.primary)
                      .onClick(() => this.onOpenSettings())
                  }
                }
                .layoutWeight(1)
                .justifyContent(FlexAlign.Center)
              } else {
                Row({ space: 8 }) {
                  Text(this.subtitleSourceHint())
                    .fontSize(11)
                    .fontColor(this.asrError.length > 0 ? '#E5484D' : this.theme.textMuted)
                    .layoutWeight(1)
                  if (this.asrAvailable && !this.isAsrSubtitle()) {
                    Text('AI精确转写')
                      .fontSize(11)
                      .fontWeight(FontWeight.Bold)
                      .fontColor(this.theme.primary)
                      .padding({ left: 10, right: 10, top: 4, bottom: 4 })
                      .borderRadius(12)
                      .backgroundColor(this.theme.primarySoft)
                      .onClick(() => this.onAsrTranscribe())
                  }
                }
                .width('100%')
                .padding({ left: 20, right: 20, top: 2 })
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
                  if (event.type === TouchType.Down || event.type === TouchType.Move) {
                    this.pauseLyricFollow();
                  } else if (event.type === TouchType.Up || event.type === TouchType.Cancel) {
                    this.resumeLyricFollowLater();
                  }
                })
                .onScrollFrameBegin((offset: number, state: ScrollState) => this.onLyricFrameBegin(offset, state))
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
                          .lineHeight(26)
                          .fontSize(idx === this.activeLyricIdx ? 18 : 14.5)
                          .fontWeight(idx === this.activeLyricIdx ? FontWeight.Bold : FontWeight.Normal)
                          .fontColor(idx === this.activeLyricIdx ? this.theme.primary : this.theme.textSecondary)
                          .animation({ duration: 450, curve: Curve.EaseOut })
                      }
                      if (this.settings.subtitleDisplayMode !== 'original' &&
                        line.translated !== undefined && line.translated.length > 0) {
                        Text(line.translated)
                          .width('100%')
                          .textAlign(TextAlign.Center)
                          .lineHeight(18)
                          .fontSize(idx === this.activeLyricIdx ? 13 : 12)
                          .fontWeight(idx === this.activeLyricIdx ? FontWeight.Medium : FontWeight.Normal)
                          .fontColor(idx === this.activeLyricIdx ? this.theme.primary : this.theme.textMuted)
                          .opacity(idx === this.activeLyricIdx ? 0.92 : 0.72)
                          .animation({ duration: 450, curve: Curve.EaseOut })
                      }
                      if (this.settings.subtitleDisplayMode === 'translated' &&
                        (line.translated === undefined || line.translated.length === 0)) {
                        Text(line.text)
                          .width('100%')
                          .textAlign(TextAlign.Center)
                          .lineHeight(26)
                          .fontSize(idx === this.activeLyricIdx ? 18 : 14.5)
                          .fontWeight(idx === this.activeLyricIdx ? FontWeight.Bold : FontWeight.Normal)
                          .fontColor(idx === this.activeLyricIdx ? this.theme.primary : this.theme.textSecondary)
                          .animation({ duration: 450, curve: Curve.EaseOut })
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
                // 兜底手势判定：Down/Move 保持暂停；Up/Cancel 启动 3 秒回位。
                // 权威拖拽态由 onScrollFrameBegin 的 ScrollState 判定，程序化滚动不会误暂停。
                if (event.type === TouchType.Down || event.type === TouchType.Move) {
                  this.pauseLyricFollow();
                } else if (event.type === TouchType.Up || event.type === TouchType.Cancel) {
                  this.resumeLyricFollowLater();
                }
              })
              .onScrollFrameBegin((offset: number, state: ScrollState) => this.onLyricFrameBegin(offset, state))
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
            this.tryAutoTranslate();
          }
        })
        .layoutWeight(1)

        // Bottom Dock: Seekbar + Transport（左：播放模式/倍速，中：上一首/播放/下一首，右：队列）
        Column({ space: 10 }) {
          // 操作行：播客为 收藏/缓存/倍速/快退/快进 五元素均匀排布；音乐模式收藏/缓存居中。
          Row({ space: this.isPodcast() ? 0 : 30 }) {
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
            .padding({ left: 10, right: 10, top: 8, bottom: 8 })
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
            .padding({ left: 10, right: 10, top: 8, bottom: 8 })
            .onClick(() => this.onCache())

            if (this.isPodcast()) {
              Text(`${this.settings.playbackRate}x 倍速`)
                .fontSize(13)
                .fontColor(this.theme.primary)
                .padding({ left: 10, right: 10, top: 8, bottom: 8 })
                .onClick(() => this.onCycleRate())
              Text('-15s')
                .fontSize(13)
                .fontColor(this.theme.textSecondary)
                .padding({ left: 10, right: 10, top: 8, bottom: 8 })
                .onClick(() => this.onSeek(Math.max(0, this.positionMs - 15000)))
              Text('+30s')
                .fontSize(13)
                .fontColor(this.theme.textSecondary)
                .padding({ left: 10, right: 10, top: 8, bottom: 8 })
                .onClick(() => this.onSeek(this.positionMs + 30000))
            }
          }
          .width('100%')
          .alignItems(VerticalAlign.Center)
          .justifyContent(this.isPodcast() ? FlexAlign.SpaceEvenly : FlexAlign.Center)

          if (this.errorText) {
            Column({ space: 8 }) {
              Text(this.errorText)
                .width('100%')
                .fontSize(12.5)
                .lineHeight(18)
                .fontColor(this.theme.textPrimary)
              if (!this.isLoading) {
                Row({ space: 18 }) {
                  if (this.errorDetail) {
                    Text('复制诊断')
                      .fontSize(12)
                      .fontColor(this.theme.primary)
                      .onClick(() => this.copyErrorDetail())
                  }
                  Text('重试')
                    .fontSize(12)
                    .fontColor(this.theme.primary)
                    .onClick(() => this.onRetry())
                  if (this.queue.length > 1) {
                    Text('下一首')
                      .fontSize(12)
                      .fontColor(this.theme.primary)
                      .onClick(() => this.onNext())
                  }
                }
                .width('100%')
              } else if (this.queue.length > 1) {
                Row({ space: 18 }) {
                  Text('下一首')
                    .fontSize(12)
                    .fontColor(this.theme.primary)
                    .onClick(() => this.onNext())
                }
                .width('100%')
              }
            }
            .width('100%')
            .padding({ left: 14, right: 14, top: 10, bottom: 10 })
            .margin({ top: 10, bottom: 4 })
            .borderRadius(14)
            .backgroundColor(this.theme.surface)
            .border({ width: 1, color: this.theme.border })
          }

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
        .backgroundBlurStyle(BlurStyle.COMPONENT_THICK, {
          colorMode: this.theme.isDark ? ThemeColorMode.DARK : ThemeColorMode.LIGHT,
          adaptiveColor: AdaptiveColor.AVERAGE,
          scale: 1.0,
        })
        .backgroundColor(withAlpha(this.theme.surface, this.theme.isDark ? 0.38 : 0.55))
        .borderRadius({ topLeft: 26, topRight: 26 })
        .clip(true)
        .transition(
          TransitionEffect.move(TransitionEdge.BOTTOM)
            .animation({ duration: 280, curve: Curve.EaseOut })
        )
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor(this.theme.bgBase)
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
