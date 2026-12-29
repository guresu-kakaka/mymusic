import {
  AppSettings,
  formatDurationMs,
  PlaylistPlatform,
  PlaylistTrackRow,
  ThemePalette,
  TrackItem,
  UserPlaylist,
} from '../model/Types';
import { AppIcon } from './AppIcon';
import { StorageService } from '../store/StorageService';
import { extractCoreTitle, matchTrackWithMscd } from '../service/PlaylistImporter';import { searchMscdTracks } from '../service/MscdService';
import { backDispatcher } from '../service/BackDispatcher';
import { common } from '@kit.AbilityKit';
import { promptAction } from '@kit.ArkUI';
import { fileIo as fs } from '@kit.CoreFileKit';
import uiMaterial from '@ohos.arkui.uiMaterial';
import photoAccessHelper from '@ohos.file.photoAccessHelper';

function withAlpha(hex: string, alpha: number): string {
  if (!hex || hex.length < 7) {
    return hex;
  }
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function hexToRgb(hex: string): number[] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c: string) => c + c).join('') : h;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

// 歌曲行内“我喜欢”心形：点击时只翻转本组件的本地状态，不触发整行 ForEach 重建，
// 避免封面重新解码/布局重排造成的“闪一下”；外部收藏态变化（换歌单、我喜欢列表重建等）经 @Watch 同步。
@Component
struct FavoriteHeartButton {
  @Prop theme: ThemePalette;
  @Prop @Watch('syncFromProp') isFavorite: boolean = false;
  @State private localFav: boolean = false;
  onToggle: () => void = () => {};

  aboutToAppear(): void {
    this.localFav = this.isFavorite;
  }

  syncFromProp(): void {
    this.localFav = this.isFavorite;
  }

  build() {
    Row() {
      AppIcon({
        iconResource: this.localFav ? $r('app.media.ic_heart') : $r('app.media.ic_heart_outline'),
        iconSize: 18,
        iconColor: this.localFav ? this.theme.primary : this.theme.textMuted,
      })
    }
    .width(36)
    .height(36)
    .borderRadius(18)
    .justifyContent(FlexAlign.Center)
    .onClick(() => {
      this.localFav = !this.localFav;
      this.onToggle();
    })
  }
}

@Component
export struct PlaylistDetailSheet {
  @Prop theme: ThemePalette;
  @Prop playlist: UserPlaylist;
  @Prop settings: AppSettings;
  @Prop currentTrack: TrackItem | null = null;
  @Prop isPlaying: boolean = false;

  onClose: () => void = () => {};
  onPlayTrack: (track: TrackItem, queue: TrackItem[]) => void = () => {};
  onUpdatePlaylist: (updated: UserPlaylist) => void = () => {};
  onTogglePlay: () => void = () => {};
  onNext: () => void = () => {};
  onOpenPlayer: () => void = () => {};

  // 只读聚合列表模式（我喜欢 / 最近播放 / 离线缓存）：隐藏补匹配、换源、歌单收藏等导入专属操作。
  @Prop simpleMode: boolean = false;
  @Prop showRemove: boolean = false;
  @Prop showClear: boolean = false;
  // 离线缓存列表：头部“导出”入口（系统保存选择器，把缓存写到用户指定目录）。
  @Prop showExportAll: boolean = false;
  @Prop exportLabel: string = '导出';
  onRemoveTrack: (track: TrackItem) => void = () => {};
  onClearAll: () => void = () => {};
  onExportAll: () => void = () => {};

  // 行内“我喜欢”：已收藏 id 列表 + 切换回调（导入歌单与我喜欢/最近等聚合列表共用）。
  @Prop favoriteIds: string[] = [];
  onToggleFavoriteTrack: (track: TrackItem) => void = () => {};

  // 歌单收藏（未入库的临时在线歌单点收藏后由外层补录）。
  onToggleFavoritePlaylist: (playlist: UserPlaylist) => void = () => {};
  // 可加入的自建歌单列表（供“加入歌单”选择器展示）。
  @Prop candidatePlaylists: UserPlaylist[] = [];
  onAddToPlaylist: (track: TrackItem, playlistId: string) => void = () => {};
  // 批量：多选曲目加入我喜欢 / 加入自建歌单。
  onAddToFavorites: (tracks: TrackItem[]) => void = () => {};
  onAddTracksToPlaylist: (tracks: TrackItem[], playlistId: string) => void = () => {};

  // 自建歌单“添加歌曲”候选：我喜欢 / 最近播放。
  @Prop candidateFavorites: TrackItem[] = [];
  @Prop candidateRecent: TrackItem[] = [];

  @StorageProp('safeTopVp') safeTopVp: number = 0;
  @StorageProp('safeBottomVp') safeBottomVp: number = 0;
  @State rematchRow: PlaylistTrackRow | null = null;
  // “加入歌单”选择弹层：单曲待加入行（批量时为 null）。
  @State addRow: PlaylistTrackRow | null = null;
  @State addSheetOpen: boolean = false;
  @State addBatchTracks: TrackItem[] = [];
  // “添加歌曲”多选弹层：候选来自我喜欢 / 最近播放。
  @State addTracksOpen: boolean = false;
  @State addTracksSelected: string[] = [];
  // 多选模式：选中曲目 id 集合。
  @State multiSelect: boolean = false;
  @State selectedIds: string[] = [];
  @State rematchQuery: string = '';
  @State rematchCandidates: TrackItem[] = [];
  @State searchingRematch: boolean = false;
  @State batchRematching: boolean = false;
  @State statusTip: string = '';
  // 顶部滚动进度 0（封面）~1（完全滚过），驱动返回键收缩与顶部渐进毛玻璃。
  @State headerProgress: number = 0;
  private lastHeaderProgress: number = -1;
  private listScroller: Scroller = new Scroller();
  private unregisterBack: (() => void) | null = null;

  aboutToAppear(): void {
    // 系统返回：手动换源面板打开时先关闭它，否则交给 Index 关闭整个歌单详情。
    this.unregisterBack = backDispatcher.register(() => {
      if (this.rematchRow !== null) {
        this.rematchRow = null;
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
  }

  private playableTracks(): TrackItem[] {
    const out: TrackItem[] = [];
    for (let i = 0; i < this.playlist.items.length; i++) {
      const t = this.playlist.items[i].track;
      if (t) {
        out.push(t);
      }
    }
    return out;
  }

  private isRowFavorite(row: PlaylistTrackRow): boolean {
    if (!row.track) {
      return false;
    }
    return this.favoriteIds.indexOf(row.track.id) >= 0;
  }

  private platformLabel(p: PlaylistPlatform): string {
    if (p === 'netease') {
      return '网易云音乐';
    }
    if (p === 'qq') {
      return 'QQ音乐';
    }
    if (p === 'apple') {
      return 'Apple Music';
    }
    if (p === 'kugou') {
      return '酷狗音乐';
    }
    return '本地歌单';
  }

  private isFavPlaylist(): boolean {
    return this.playlist.favorite !== false;
  }

  // 可加入的本地自建歌单（在线导入歌单不列为落盘目标）。
  private localCandidatePlaylists(): UserPlaylist[] {
    return this.candidatePlaylists.filter((p: UserPlaylist) => p.originPlatform === 'local');
  }

  private selectedTracks(): TrackItem[] {
    return this.playlist.items
      .filter((r: PlaylistTrackRow) => r.track && this.selectedIds.indexOf(r.track.id) >= 0)
      .map((r: PlaylistTrackRow) => r.track as TrackItem);
  }

  private isSelected(row: PlaylistTrackRow): boolean {
    return row.track !== null && this.selectedIds.indexOf(row.track.id) >= 0;
  }

  private toggleSelect(row: PlaylistTrackRow): void {
    if (!row.track) {
      return;
    }
    const id = row.track.id;
    if (this.selectedIds.indexOf(id) >= 0) {
      this.selectedIds = this.selectedIds.filter((x: string) => x !== id);
    } else {
      this.selectedIds = [id].concat(this.selectedIds);
    }
  }

  private enterMultiSelect(row: PlaylistTrackRow): void {
    this.multiSelect = true;
    this.selectedIds = [];
    if (row.track) {
      this.selectedIds = [row.track.id];
    }
  }

  private exitMultiSelect(): void {
    this.multiSelect = false;
    this.selectedIds = [];
  }

  private toggleAll(): void {
    const all = this.playableTracks();
    if (this.selectedIds.length >= all.length) {
      this.selectedIds = [];
    } else {
      this.selectedIds = all.map((t: TrackItem) => t.id);
    }
  }

  private addSelectedToFavorites(): void {
    const tracks = this.selectedTracks();
    if (tracks.length === 0) {
      return;
    }
    this.onAddToFavorites(tracks);
    this.exitMultiSelect();
  }

  private openAddSelectedSheet(): void {
    const tracks = this.selectedTracks();
    if (tracks.length === 0) {
      return;
    }
    // 复用单曲加入弹层：addRow 置空表示批量，弹窗内调用批量回调。
    this.addRow = null;
    this.addBatchTracks = tracks;
    this.addSheetOpen = true;
  }

  private closeAddSheet(): void {
    this.addSheetOpen = false;
    this.addRow = null;
    this.addBatchTracks = [];
  }

  // ---- 自建歌单：从“我喜欢 / 最近播放”多选添加歌曲 ----

  private existingTrackIds(): Set<string> {
    const ids: Set<string> = new Set();
    for (const row of this.playlist.items) {
      if (row.track && row.track.id) {
        ids.add(row.track.id);
      }
    }
    return ids;
  }

  private favoriteCandidates(): TrackItem[] {
    const exist = this.existingTrackIds();
    return this.candidateFavorites.filter((t: TrackItem) => t && t.id && !exist.has(t.id));
  }

  private recentCandidates(): TrackItem[] {
    const exist = this.existingTrackIds();
    const favIds: Set<string> = new Set(this.favoriteCandidates().map((t: TrackItem) => t.id));
    return this.candidateRecent.filter((t: TrackItem) => t && t.id && !exist.has(t.id) && !favIds.has(t.id));
  }

  private openAddTracksSheet(): void {
    this.addTracksSelected = [];
    this.addTracksOpen = true;
  }

  private closeAddTracksSheet(): void {
    this.addTracksOpen = false;
    this.addTracksSelected = [];
  }

  private isAddTrackSelected(id: string): boolean {
    return this.addTracksSelected.indexOf(id) >= 0;
  }

  private toggleAddTrack(id: string): void {
    const idx = this.addTracksSelected.indexOf(id);
    if (idx >= 0) {
      this.addTracksSelected.splice(idx, 1);
    } else {
      this.addTracksSelected.push(id);
    }
  }

  private selectedCandidateTracks(): TrackItem[] {
    const all: TrackItem[] = this.favoriteCandidates().concat(this.recentCandidates());
    const sel: TrackItem[] = [];
    for (const t of all) {
      if (this.isAddTrackSelected(t.id)) {
        sel.push(t);
      }
    }
    return sel;
  }

  private confirmAddTracks(): void {
    const tracks = this.selectedCandidateTracks();
    if (tracks.length === 0) {
      promptAction.showToast({ message: '先选择要加入的歌曲', duration: 1500 });
      return;
    }
    this.onAddTracksToPlaylist(tracks, this.playlist.id);
    this.closeAddTracksSheet();
  }

  @Builder
  private addTrackRow(t: TrackItem) {
    Row({ space: 12 }) {
      Column() {
        if (this.isAddTrackSelected(t.id)) {
          AppIcon({ iconResource: $r('app.media.ic_check'), iconSize: 14, iconColor: this.theme.textOnPrimary })
        }
      }
      .width(22)
      .height(22)
      .borderRadius(11)
      .justifyContent(FlexAlign.Center)
      .backgroundColor(this.isAddTrackSelected(t.id) ? this.theme.primary : this.theme.surfaceSoft)
      .border({ width: this.isAddTrackSelected(t.id) ? 0 : 1, color: this.theme.border })

      Column() {
        AppIcon({ iconResource: $r('app.media.ic_music_note'), iconSize: 18, iconColor: this.theme.primary })
      }
      .width(40)
      .height(40)
      .borderRadius(10)
      .backgroundColor(this.theme.primarySoft)
      .justifyContent(FlexAlign.Center)

      Column({ space: 2 }) {
        Text(t.title)
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.theme.textPrimary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        Text(t.artist)
          .fontSize(11.5)
          .fontColor(this.theme.textSecondary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
      .layoutWeight(1)
      .alignItems(HorizontalAlign.Start)
    }
    .width('100%')
    .padding(10)
    .backgroundColor(this.theme.surfaceSoft)
    .borderRadius(12)
    .onClick(() => this.toggleAddTrack(t.id))
  }

  private addSheetTitle(): string {
    if (this.addRow && this.addRow.track) {
      return `加入歌单 · ${this.addRow.track.title}`;
    }
    return `加入歌单 · 已选 ${this.addBatchTracks.length} 首`;
  }

  private isCurrentRow(row: PlaylistTrackRow): boolean {
    return this.currentTrack !== null && row.track !== null &&
      row.track.id === this.currentTrack.id;
  }

  private mixColor(a: string, b: string, t: number): string {
    const ca = hexToRgb(a);
    const cb = hexToRgb(b);
    const r = Math.round(ca[0] + (cb[0] - ca[0]) * t);
    const g = Math.round(ca[1] + (cb[1] - ca[1]) * t);
    const bl = Math.round(ca[2] + (cb[2] - ca[2]) * t);
    return `rgb(${r},${g},${bl})`;
  }

  private updateHeaderProgress(y: number): void {
    const p = Math.min(1, Math.max(0, y / 180));
    if (Math.abs(p - this.lastHeaderProgress) >= 0.01) {
      this.lastHeaderProgress = p;
      this.headerProgress = p;
    }
  }

  // 顶部模糊：16 段半径沿 y 用幂曲线平滑归零，模糊从返回钮附近才开始，
  // 向上逐渐增强；段高很小、半径差不足 1vp，不会出现分层台阶。
  private topBlurRadius(i: number): number {
    const segments: number = 16;
    const t: number = i / (segments - 1); // 0=顶部，1=底部
    const k: number = Math.pow(1 - t, 2.2);
    return 22 * k * this.headerProgress;
  }

  @Builder
  topBlurLayer() {
    Stack() {
      // 连续底色：顶部实，向返回钮下缘平滑透明，本身无分段。
      Column()
        .width('100%')
        .height(this.safeTopVp + 60)
        .linearGradient({
          direction: GradientDirection.Bottom,
          colors: [
            [withAlpha(this.theme.surface, (this.theme.isDark ? 0.92 : 0.95) * this.headerProgress), 0],
            [withAlpha(this.theme.surface, (this.theme.isDark ? 0.70 : 0.78) * this.headerProgress), 0.30],
            [withAlpha(this.theme.surface, (this.theme.isDark ? 0.26 : 0.32) * this.headerProgress), 0.62],
            [withAlpha(this.theme.surface, 0), 1],
          ],
        })

      // 分段实时模糊：半径向下平滑衰减到 0，避免层底硬切出一条分界线。
      Column() {
        ForEach([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], (i: number) => {
          Column()
            .layoutWeight(1)
            .width('100%')
            .backdropBlur(this.topBlurRadius(i))
        }, (i: number) => `pl_topblur_${i}`)
      }
      .width('100%')
      .height(this.safeTopVp + 60)
    }
    .width('100%')
    .height(this.safeTopVp + 60)
    .position({ x: 0, y: 0 })
    .hitTestBehavior(HitTestMode.None)
  }

  // 顶部胶囊按钮：封面阶段为“图标+文字”，上滑后文字收缩、只剩圆形图标。
  // 左侧返回与右侧“全部播放”共用同一套动画、玻璃/黑底与定位逻辑。
  @Builder
  headerCapsuleButton(
    iconResource: Resource,
    label: string,
    labelWidth: number,
    onTap: () => void,
    iconSize: number = 22
  ) {
    Stack() {
      // 封面阶段的半透明黑底，随滚动淡出。
      Column()
        .width('100%')
        .height('100%')
        .borderRadius(21)
        .backgroundColor(`rgba(0,0,0,${0.28 * (1 - this.headerProgress)})`)

      // 滚动后的液态玻璃圆底。
      Column()
        .width('100%')
        .height('100%')
        .borderRadius(21)
        .backdropBlur(18 * this.headerProgress)
        .backgroundColor(withAlpha(
          this.theme.surface,
          (this.theme.isDark ? 0.72 : 0.86) * this.headerProgress))
        .border({
          width: 1,
          color: withAlpha('#FFFFFF',
            (this.theme.isDark ? 0.10 : 0.65) * this.headerProgress),
        })

      Row() {
        Row() {
          AppIcon({
            iconResource: iconResource,
            iconSize: iconSize,
            iconColor: this.mixColor('#FFFFFF', this.theme.primary, this.headerProgress),
          })
        }
        .width(42)
        .height(42)
        .justifyContent(FlexAlign.Center)

        Text(label)
          .fontSize(14)
          .fontColor(this.mixColor('#FFFFFF', this.theme.primary, this.headerProgress))
          .opacity(1 - this.headerProgress)
          .width(labelWidth * (1 - this.headerProgress))
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Clip })
      }
      .width('100%')
      .height('100%')
      .justifyContent(FlexAlign.Start)
      .alignItems(VerticalAlign.Center)
      .clip(true)
    }
    .width(42 + labelWidth * (1 - this.headerProgress))
    .height(42)
    .borderRadius(21)
    .onClick(() => onTap())
  }

  private toggleFavPlaylist(): void {
    const next: UserPlaylist = {
      id: this.playlist.id,
      name: this.playlist.name,
      description: this.playlist.description,
      coverUrl: this.playlist.coverUrl,
      originPlatform: this.playlist.originPlatform,
      originId: this.playlist.originId,
      originUrl: this.playlist.originUrl,
      createdAt: this.playlist.createdAt,
      items: this.playlist.items,
      favorite: !this.isFavPlaylist(),
    };
    this.onToggleFavoritePlaylist(next);
  }

  private async openRematch(row: PlaylistTrackRow): Promise<void> {
    this.rematchRow = row;
    const core = extractCoreTitle(row.rawTitle);
    const firstArtist = row.rawArtist ? row.rawArtist.split(/[\/、&,，]/)[0].trim() : '';
    this.rematchQuery = `${core} ${firstArtist}`.trim() || row.rawTitle;
    await this.runSearch();
  }

  private async runSearch(): Promise<void> {
    if (!this.rematchQuery.trim()) {
      return;
    }
    this.searchingRematch = true;
    const results = await searchMscdTracks(this.rematchQuery.trim(), this.settings, 12);
    this.rematchCandidates = results.filter((c) => !c.pluginId.startsWith('lx_fish'));
    this.searchingRematch = false;
  }

  private bindCandidate(cand: TrackItem): void {
    if (!this.rematchRow) {
      return;
    }
    const targetId = this.rematchRow.rowId;
    const nextItems: PlaylistTrackRow[] = this.playlist.items.map((it: PlaylistTrackRow) => {
      if (it.rowId === targetId) {
        return {
          rowId: it.rowId,
          rawTitle: it.rawTitle,
          rawArtist: it.rawArtist,
          rawDurationMs: it.rawDurationMs,
          matchStatus: 'manual',
          track: cand,
        };
      }
      return it;
    });
    const updated: UserPlaylist = {
      id: this.playlist.id,
      name: this.playlist.name,
      description: this.playlist.description,
      coverUrl: this.playlist.coverUrl,
      originPlatform: this.playlist.originPlatform,
      originId: this.playlist.originId,
      originUrl: this.playlist.originUrl,
      createdAt: this.playlist.createdAt,
      items: nextItems,
      favorite: this.playlist.favorite !== false,
    };
    this.rematchRow = null;
    this.onUpdatePlaylist(updated);
  }

  private canDeletePlaylistRows(): boolean {
    return !this.simpleMode && this.isFavPlaylist();
  }

  private removeRowsByIds(rowIds: string[]): void {
    if (rowIds.length === 0) {
      return;
    }
    const nextItems: PlaylistTrackRow[] = this.playlist.items.filter(
      (it: PlaylistTrackRow) => rowIds.indexOf(it.rowId) < 0
    );
    const updated: UserPlaylist = {
      id: this.playlist.id,
      name: this.playlist.name,
      description: this.playlist.description,
      coverUrl: this.playlist.coverUrl,
      originPlatform: this.playlist.originPlatform,
      originId: this.playlist.originId,
      originUrl: this.playlist.originUrl,
      createdAt: this.playlist.createdAt,
      items: nextItems,
      favorite: this.playlist.favorite !== false,
    };
    this.onUpdatePlaylist(updated);
  }

  private requestRemoveRow(row: PlaylistTrackRow): void {
    const title = row.track ? row.track.title : row.rawTitle;
    AlertDialog.show({
      title: '移除歌曲',
      message: `确定将「${title}」从当前歌单中删除吗？`,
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
          this.removeRowsByIds([row.rowId]);
          try {
            promptAction.showToast({ message: `已从歌单移除「${title}」`, duration: 1500 });
          } catch (_e) {}
        },
      },
    });
  }

  private requestRemoveSelected(): void {
    const targetRowIds: string[] = this.playlist.items
      .filter((r: PlaylistTrackRow) => r.track !== null && this.selectedIds.indexOf(r.track.id) >= 0)
      .map((r: PlaylistTrackRow) => r.rowId);
    if (targetRowIds.length === 0) {
      return;
    }
    AlertDialog.show({
      title: '移出歌单',
      message: `确定将已选的 ${targetRowIds.length} 首歌曲从当前歌单中删除吗？`,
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
          this.removeRowsByIds(targetRowIds);
          this.exitMultiSelect();
          try {
            promptAction.showToast({ message: `已从歌单移除 ${targetRowIds.length} 首歌曲`, duration: 1500 });
          } catch (_e) {}
        },
      },
    });
  }

  private async rematchUnmatched(): Promise<void> {
    if (this.batchRematching) {
      return;
    }
    this.batchRematching = true;
    const nextItems: PlaylistTrackRow[] = this.playlist.items.slice();
    let matchedNow = 0;
    for (let i = 0; i < nextItems.length; i++) {
      if (!nextItems[i].track) {
        this.statusTip = `MSCD 补匹配中 (${i + 1}/${nextItems.length})：${nextItems[i].rawTitle}`;
        const found = await matchTrackWithMscd(
          {
            title: nextItems[i].rawTitle,
            artist: nextItems[i].rawArtist,
            album: '',
            durationMs: nextItems[i].rawDurationMs,
          },
          this.settings
        );
        if (found) {
          nextItems[i] = {
            rowId: nextItems[i].rowId,
            rawTitle: nextItems[i].rawTitle,
            rawArtist: nextItems[i].rawArtist,
            rawDurationMs: nextItems[i].rawDurationMs,
            matchStatus: 'matched',
            track: found,
          };
          matchedNow++;
        }
      }
    }
    this.statusTip = `补匹配完成：新增匹配 ${matchedNow} 首`;
    this.batchRematching = false;
    this.onUpdatePlaylist({
      id: this.playlist.id,
      name: this.playlist.name,
      description: this.playlist.description,
      coverUrl: this.playlist.coverUrl,
      originPlatform: this.playlist.originPlatform,
      originId: this.playlist.originId,
      originUrl: this.playlist.originUrl,
      createdAt: this.playlist.createdAt,
      items: nextItems,
      favorite: this.playlist.favorite !== false,
    });
  }

  // 未设自定义封面时，取歌单内最多 9 首封面做 3×3 拼贴，避免头部只体现第一首。
  private collageCovers(): string[] {
    const out: string[] = [];
    for (const row of this.playlist.items) {
      if (row.track && row.track.coverUrl && row.track.coverUrl.length > 0) {
        out.push(row.track.coverUrl);
      }
      if (out.length >= 9) {
        break;
      }
    }
    return out;
  }

  private coverAt(idx: number): string {
    const list: string[] = this.collageCovers();
    return idx < list.length ? list[idx] : '';
  }

  // 封面落盘目录：相册临时 URI 重启/换进程后授权失效，需拷贝到应用私有目录持久化。
  private coverDir(ctx: common.UIAbilityContext): string {
    return `${ctx.filesDir}/playlist_covers`;
  }

  private sanitizeCoverId(id: string): string {
    return id.replace(/[^A-Za-z0-9_-]/g, '_');
  }

  // 把相册临时 URI 拷贝到私有目录，返回可持久化的私有绝对路径；拷贝失败抛异常由调用方提示。
  private async persistPlaylistCover(photoUri: string, playlistId: string): Promise<string> {
    const ctx = this.getUIContext().getHostContext() as common.UIAbilityContext;
    const dir = this.coverDir(ctx);
    fs.mkdirSync(dir, true);
    const seg = decodeURIComponent(photoUri).split('/').pop() ?? '';
    const dot = seg.lastIndexOf('.');
    let ext = dot > 0 ? seg.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '') : 'jpg';
    ext = ext.length > 0 && ext.length <= 4 ? ext : 'jpg';
    const dst = `${dir}/${this.sanitizeCoverId(playlistId)}.${ext}`;

    // 首选：系统级拷贝，源支持相册 file://media URI。
    try {
      await fs.copyFile(photoUri, dst, 0);
      if (fs.accessSync(dst)) {
        return dst;
      }
    } catch (copyErr) {
      // 落到 fd 手动拷贝兜底。
    }

    // 兜底：fd 循环读写。
    let srcFd = -1;
    let dstFd = -1;
    try {
      srcFd = fs.openSync(photoUri, fs.OpenMode.READ_ONLY).fd;
      dstFd = fs.openSync(dst, fs.OpenMode.WRITE_ONLY | fs.OpenMode.CREATE | fs.OpenMode.TRUNC).fd;
      const buffer = new ArrayBuffer(256 * 1024);
      let readLen = 0;
      while ((readLen = fs.readSync(srcFd, buffer)) > 0) {
        fs.writeSync(dstFd, buffer, { length: readLen });
      }
      if (fs.accessSync(dst)) {
        return dst;
      }
      throw new Error('封面文件未生成');
    } finally {
      if (srcFd >= 0) { try { fs.closeSync(srcFd); } catch { } }
      if (dstFd >= 0) { try { fs.closeSync(dstFd); } catch { } }
    }
  }

  // 给 Image 使用的封面地址：在线链接原样；本地私有文件校验存在后返回 file://；
  // 失效的旧相册临时 URI（授权失效/文件被清理）回退空串，由头部走 3×3 拼贴。
  private coverImageUrl(): string {
    const raw = this.playlist.coverUrl;
    if (!raw) {
      return '';
    }
    const url = StorageService.normalizePlaylistCover(raw);
    if (!url) {
      return '';
    }
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return url;
    }
    const localPath = url.startsWith('file://') ? url.slice(7) : url;
    try {
      if (fs.accessSync(localPath)) {
        return url;
      }
    } catch {
      // 私有文件被清理或旧相册 URI 授权失效：回退拼贴。
    }
    return '';
  }

  // 非虚拟歌单：点击头部封面从手机相册选一张，拷贝到私有目录后回写持久化。
  private async pickAndApplyCover(): Promise<void> {
    try {
      const picker = new photoAccessHelper.PhotoViewPicker();
      const options = new photoAccessHelper.PhotoSelectOptions();
      options.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE;
      options.maxSelectNumber = 1;
      const result = await picker.select(options);
      if (!result.photoUris || result.photoUris.length === 0) {
        return;
      }
      // 临时相册 URI 不落盘无法持久显示，先拷贝到私有目录再保存稳定路径。
      let coverPath: string;
      try {
        coverPath = await this.persistPlaylistCover(result.photoUris[0], this.playlist.id);
      } catch (persistErr) {
        promptAction.showToast({ message: '封面保存失败，请重试', duration: 1800 });
        return;
      }
      const updated: UserPlaylist = {
        id: this.playlist.id,
        name: this.playlist.name,
        description: this.playlist.description,
        coverUrl: coverPath,
        originPlatform: this.playlist.originPlatform,
        originId: this.playlist.originId,
        originUrl: this.playlist.originUrl,
        createdAt: this.playlist.createdAt,
        items: this.playlist.items,
        favorite: this.playlist.favorite,
      };
      this.onUpdatePlaylist(updated);
    } catch (e) {
      // 用户取消返回空结果时静默；真正异常（选择器未拉起/权限等）给提示便于定位。
      const msg = e instanceof Error ? e.message : String(e);
      promptAction.showToast({ message: `选图失败：${msg}`, duration: 2200 });
    }
  }

  @Builder
  collageCell(idx: number) {
    if (this.coverAt(idx).length > 0) {
      Image(this.coverAt(idx))
        .layoutWeight(1)
        .height('100%')
        .objectFit(ImageFit.Cover)
        .backgroundColor(this.theme.primarySoft)
        .onClick(() => this.onCoverTap())
    } else {
      Column()
        .layoutWeight(1)
        .height('100%')
        .backgroundColor(this.theme.primarySoft)
        .onClick(() => this.onCoverTap())
    }
  }

  // 非虚拟歌单：点击封面从相册选图。
  private onCoverTap(): void {
    if (!this.simpleMode) {
      void this.pickAndApplyCover();
    }
  }

  @Builder
  coverHeader() {
    Column() {
      Stack({ alignContent: Alignment.BottomStart }) {
        if (!this.simpleMode && this.coverImageUrl()) {
          Image(this.coverImageUrl())
            .width('100%')
            .height(300)
            .objectFit(ImageFit.Cover)
            .backgroundColor(this.theme.primarySoft)
            .onClick(() => this.onCoverTap())
        } else if (this.collageCovers().length >= 1) {
          Column({ space: 2 }) {
            Row({ space: 2 }) {
              this.collageCell(0)
              this.collageCell(1)
              this.collageCell(2)
            }
            .layoutWeight(1)
            Row({ space: 2 }) {
              this.collageCell(3)
              this.collageCell(4)
              this.collageCell(5)
            }
            .layoutWeight(1)
            Row({ space: 2 }) {
              this.collageCell(6)
              this.collageCell(7)
              this.collageCell(8)
            }
            .layoutWeight(1)
          }
          .width('100%')
          .height(300)
          .onClick(() => this.onCoverTap())
        } else {
          Column() {
            AppIcon({ iconResource: $r('app.media.ic_playlist'), iconSize: 56, iconColor: this.theme.primary })
          }
          .width('100%')
          .height(300)
          .justifyContent(FlexAlign.Center)
          .backgroundColor(this.theme.primarySoft)
          .onClick(() => this.onCoverTap())
        }

        // 顶部压暗渐变，保证状态栏与返回键可读。
        Column()
          .width('100%')
          .height(this.safeTopVp + 58)
          .linearGradient({
            direction: GradientDirection.Bottom,
            colors: [['rgba(0,0,0,0.42)', 0], ['rgba(0,0,0,0)', 1]],
          })
          .position({ x: 0, y: 0 })
          .hitTestBehavior(HitTestMode.None)

        // 底部过渡到页面底色，封面与信息区柔和衔接。
        Column()
          .width('100%')
          .height(110)
          .linearGradient({
            direction: GradientDirection.Bottom,
            colors: [[withAlpha(this.theme.bgBase, 0), 0], [this.theme.bgBase, 1]],
          })
          .position({ x: 0, y: 190 })
          .hitTestBehavior(HitTestMode.None)
      }
      .width('100%')
      .height(300)
    }
    .width('100%')
    .height(300)
    .backgroundColor(this.theme.primarySoft)
    .onClick(() => this.onCoverTap())
  }

  @Builder
  infoBlock() {
    Column({ space: 10 }) {
      Text(this.playlist.name)
        .fontSize(21)
        .fontWeight(FontWeight.Bold)
        .fontColor(this.theme.textPrimary)
        .width('100%')
        .maxLines(2)
        .textOverflow({ overflow: TextOverflow.Ellipsis })

      Text(this.simpleMode
        ? (this.playlist.description || `${this.playlist.items.length} 首`)
        : `${this.platformLabel(this.playlist.originPlatform)} · ${this.playlist.items.length} 首`)
        .fontSize(12)
        .fontColor(this.theme.textSecondary)
        .width('100%')

      if (!this.simpleMode && this.playlist.description) {
        Text(this.playlist.description)
          .fontSize(12.5)
          .fontColor(this.theme.textSecondary)
          .width('100%')
          .maxLines(2)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .lineHeight(18)
      }

      Row({ space: 10 }) {
        Row({ space: 8 }) {
          AppIcon({ iconResource: $r('app.media.ic_play'), iconSize: 18, iconColor: this.theme.textOnPrimary })
          Text(`播放全部 ${this.playableTracks().length}`)
            .fontSize(15)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textOnPrimary)
        }
        .layoutWeight(1)
        .height(44)
        .borderRadius(22)
        .justifyContent(FlexAlign.Center)
        .backgroundColor(this.theme.primary)
        .onClick(() => {
          const list = this.playableTracks();
          if (list.length > 0) {
            this.onPlayTrack(list[0], list);
          }
        })

        if (!this.simpleMode) {
          if (this.playlist.originPlatform === 'local') {
            Row() {
              AppIcon({ iconResource: $r('app.media.ic_upload'), iconSize: 21, iconColor: this.theme.textSecondary })
            }
            .width(44)
            .height(44)
            .borderRadius(22)
            .justifyContent(FlexAlign.Center)
            .backgroundColor(this.theme.surface)
            .border({ width: 1, color: this.theme.border })
            .onClick(() => this.onCoverTap())

            Row() {
              AppIcon({ iconResource: $r('app.media.ic_plus'), iconSize: 21, iconColor: this.theme.textSecondary })
            }
            .width(44)
            .height(44)
            .borderRadius(22)
            .justifyContent(FlexAlign.Center)
            .backgroundColor(this.theme.surface)
            .border({ width: 1, color: this.theme.border })
            .onClick(() => this.openAddTracksSheet())
          }

          Row() {
            AppIcon({
              iconResource: this.isFavPlaylist() ? $r('app.media.ic_heart') : $r('app.media.ic_heart_outline'),
              iconSize: 21,
              iconColor: this.isFavPlaylist() ? this.theme.primary : this.theme.textSecondary,
            })
          }
          .width(44)
          .height(44)
          .borderRadius(22)
          .justifyContent(FlexAlign.Center)
          .backgroundColor(this.theme.surface)
          .border({ width: 1, color: this.theme.border })
          .onClick(() => this.toggleFavPlaylist())
        }

        if (this.simpleMode && this.showExportAll && this.playlist.items.length > 0) {
          Row({ space: 6 }) {
            AppIcon({ iconResource: $r('app.media.ic_upload'), iconSize: 16, iconColor: this.theme.primary })
            Text(this.exportLabel)
              .fontSize(13)
              .fontColor(this.theme.primary)
          }
          .height(44)
          .padding({ left: 16, right: 16 })
          .borderRadius(22)
          .justifyContent(FlexAlign.Center)
          .backgroundColor(this.theme.surface)
          .border({ width: 1, color: this.theme.border })
          .onClick(() => this.onExportAll())
        }

        if (this.simpleMode && this.showClear && this.playlist.items.length > 0) {
          Row({ space: 6 }) {
            AppIcon({ iconResource: $r('app.media.ic_trash'), iconSize: 17, iconColor: '#E5484D' })
            Text('清空')
              .fontSize(13)
              .fontColor('#E5484D')
          }
          .height(44)
          .padding({ left: 16, right: 16 })
          .borderRadius(22)
          .justifyContent(FlexAlign.Center)
          .backgroundColor(this.theme.surface)
          .border({ width: 1, color: this.theme.border })
          .onClick(() => this.onClearAll())
        }
      }
      .width('100%')

      if (!this.simpleMode) {
        Row({ space: 8 }) {
          Text(this.batchRematching ? '补匹配中...' : 'MSCD 补匹配')
            .fontSize(12.5)
            .fontColor(this.theme.primary)
            .padding({ left: 14, right: 14, top: 7, bottom: 7 })
            .borderRadius(16)
            .backgroundColor(this.theme.primarySoft)
            .onClick(() => {
              void this.rematchUnmatched();
            })

          if (this.statusTip) {
            Text(this.statusTip)
              .fontSize(11.5)
              .fontColor(this.theme.textSecondary)
              .layoutWeight(1)
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
          }
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)
      }
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 2, bottom: 12 })
  }

  @Builder
  trackRow(row: PlaylistTrackRow, idx: number) {
    Column() {
      Row({ space: 10 }) {
        // 多选态：左侧圆形勾选框。
        if (this.multiSelect) {
          Row() {
            if (this.isSelected(row)) {
              AppIcon({ iconResource: $r('app.media.ic_check'), iconSize: 14, iconColor: '#FFFFFF' })
            }
          }
          .width(24)
          .height(24)
          .borderRadius(12)
          .justifyContent(FlexAlign.Center)
          .backgroundColor(this.isSelected(row) ? this.theme.primary : Color.Transparent)
          .border({ width: 1.5, color: this.isSelected(row) ? this.theme.primary : this.theme.border })
        }

        if (row.track && row.track.coverUrl) {
          Image(row.track.coverUrl)
            .width(46)
            .height(46)
            .borderRadius(9)
            .objectFit(ImageFit.Cover)
            .backgroundColor(this.theme.primarySoft)
        } else {
          Column() {
            AppIcon({ iconResource: $r('app.media.ic_music_note'), iconSize: 20, iconColor: this.theme.primary })
          }
          .width(46)
          .height(46)
          .borderRadius(9)
          .backgroundColor(this.theme.primarySoft)
          .justifyContent(FlexAlign.Center)
        }

        Column({ space: 3 }) {
          Text(row.track ? row.track.title : row.rawTitle)
            .fontSize(14)
            .fontWeight(this.isCurrentRow(row) ? FontWeight.Bold : FontWeight.Medium)
            .fontColor(this.isCurrentRow(row)
              ? this.theme.primary
              : (row.track ? this.theme.textPrimary : this.theme.textMuted))
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          Text(row.track ? row.track.artist : row.rawArtist)
            .fontSize(11.5)
            .fontColor(this.theme.textSecondary)
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }
        .layoutWeight(1)
        .alignItems(HorizontalAlign.Start)

        if (!this.multiSelect) {
        if (this.simpleMode) {
          FavoriteHeartButton({
            theme: this.theme,
            isFavorite: this.isRowFavorite(row),
            onToggle: () => {
              if (row.track) {
                this.onToggleFavoriteTrack(row.track);
              }
            }
          })
          if (row.track) {
            Row() {
              AppIcon({
                iconResource: $r('app.media.ic_playlist'),
                iconSize: 17,
                iconColor: this.theme.textMuted,
              })
            }
            .width(36)
            .height(36)
            .borderRadius(18)
            .justifyContent(FlexAlign.Center)
            .onClick(() => {
              this.addRow = row;
              this.addBatchTracks = [];
              this.addSheetOpen = true;
            })
          }
          if (this.showRemove && row.track) {
            Row() {
              AppIcon({
                iconResource: $r('app.media.ic_trash'),
                iconSize: 17,
                iconColor: this.theme.textMuted,
              })
            }
            .width(36)
            .height(36)
            .borderRadius(18)
            .justifyContent(FlexAlign.Center)
            .onClick(() => {
              this.onRemoveTrack(row.track as TrackItem);
            })
          } else if (row.track && row.track.durationMs > 0) {
            Text(formatDurationMs(row.track.durationMs))
              .fontSize(11)
              .fontColor(this.theme.textMuted)
          }
        } else {
          Text(row.matchStatus === 'manual' ? '已换源' : (row.track ? 'MSCD' : '未匹配'))
            .fontSize(10)
            .fontColor(row.track ? this.theme.success : this.theme.danger)
            .padding({ left: 7, right: 7, top: 3, bottom: 3 })
            .backgroundColor(this.theme.surfaceSoft)
            .borderRadius(6)

          FavoriteHeartButton({
            theme: this.theme,
            isFavorite: this.isRowFavorite(row),
            onToggle: () => {
              if (row.track) {
                this.onToggleFavoriteTrack(row.track);
              }
            }
          })

          Row() {
            AppIcon({
              iconResource: $r('app.media.ic_playlist'),
              iconSize: 17,
              iconColor: this.theme.textMuted,
            })
          }
          .width(36)
          .height(36)
          .borderRadius(18)
          .justifyContent(FlexAlign.Center)
          .onClick(() => {
            if (row.track) {
              this.addRow = row;
              this.addBatchTracks = [];
              this.addSheetOpen = true;
            }
          })

          Text('换源')
            .fontSize(11.5)
            .fontColor(this.theme.primary)
            .padding({ left: 8, right: 8, top: 4, bottom: 4 })
            .border({ width: 1, color: this.theme.border })
            .borderRadius(8)
            .onClick(() => {
              void this.openRematch(row);
            })

          if (this.canDeletePlaylistRows()) {
            Row() {
              AppIcon({
                iconResource: $r('app.media.ic_trash'),
                iconSize: 17,
                iconColor: this.theme.textMuted,
              })
            }
            .width(34)
            .height(34)
            .borderRadius(17)
            .justifyContent(FlexAlign.Center)
            .onClick(() => {
              this.requestRemoveRow(row);
            })
          }
        }
        }
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 9, bottom: 9 })
      .onClick(() => {
        if (this.multiSelect) {
          this.toggleSelect(row);
        } else if (row.track) {
          this.onPlayTrack(row.track, this.playableTracks());
        } else {
          void this.openRematch(row);
        }
      })
      .gesture(
        LongPressGesture({ duration: 400 })
          .onAction(() => {
            if (row.track) {
              this.enterMultiSelect(row);
            }
          })
      )

      if (idx < this.playlist.items.length - 1) {
        Divider()
          .strokeWidth(0.5)
          .color(this.theme.border)
          .margin({ left: 72, right: 16 })
      }
    }
    .width('100%')
  }

  // 与首页 Dock 一致的官方沉浸液态玻璃：ULTRA_THIN 强透明档位 + 低透明度染色。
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

  @Builder
  miniPlayerBar() {
    Row({ space: 12 }) {
      Image(this.currentTrack?.coverUrl || this.coverImageUrl() || $r('app.media.startIcon'))
        .width(42)
        .height(42)
        .borderRadius(10)
        .objectFit(ImageFit.Cover)
        .backgroundColor(this.theme.surfaceSoft)

      Column({ space: 2 }) {
        Text(this.currentTrack ? this.currentTrack.title : `播放全部 ${this.playableTracks().length} 首`)
          .fontSize(13)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.theme.textPrimary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        Text(this.currentTrack ? this.currentTrack.artist : '点击播放第一首')
          .fontSize(11)
          .fontColor(this.theme.textSecondary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
      .layoutWeight(1)
      .alignItems(HorizontalAlign.Start)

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
        if (this.currentTrack) {
          this.onTogglePlay();
        } else {
          const list = this.playableTracks();
          if (list.length > 0) {
            this.onPlayTrack(list[0], list);
          }
        }
      })

      if (this.currentTrack) {
        Row() {
          AppIcon({ iconResource: $r('app.media.ic_next'), iconSize: 20, iconColor: this.theme.textSecondary })
        }
        .width(36)
        .height(36)
        .borderRadius(18)
        .justifyContent(FlexAlign.Center)
        .onClick(() => this.onNext())
      }
    }
    .width('100%')
    .padding({ left: 14, right: 14, top: 10, bottom: 10 })
    .borderRadius(22)
    .clip(true)
    .systemMaterial(this.dockGlassMaterial())
    .backdropBlur(10)
    .backgroundColor(withAlpha(this.theme.surface, this.theme.isDark ? 0.16 : 0.10))
    .linearGradient({
      direction: GradientDirection.Top,
      colors: [
        [withAlpha('#FFFFFF', this.theme.isDark ? 0.16 : 0.30), 0.0],
        [withAlpha('#FFFFFF', this.theme.isDark ? 0.05 : 0.09), 0.5],
        [withAlpha('#FFFFFF', 0.0), 1.0],
      ],
    })
    .border({ width: 1, color: withAlpha('#FFFFFF', this.theme.isDark ? 0.14 : 0.45) })
    .shadow({
      radius: 14,
      color: withAlpha('#2A1B5E', this.theme.isDark ? 0.35 : 0.08),
      offsetX: 0,
      offsetY: 5,
    })
    .onClick(() => {
      if (this.currentTrack) {
        this.onOpenPlayer();
      }
    })
  }

  build() {
    Stack({ alignContent: Alignment.Bottom }) {
      // 列表铺满整页；底部播放条悬浮覆盖，歌曲可从玻璃条下方穿过，
      // 不再因播放条占位而在列表末尾形成硬分界。
      Column() {
        List({ scroller: this.listScroller, space: 0 }) {
          ListItem() {
            this.coverHeader()
          }
          ListItem() {
            this.infoBlock()
          }
          ForEach(this.playlist.items, (row: PlaylistTrackRow, idx: number) => {
            ListItem() {
              this.trackRow(row, idx)
            }
          }, (row: PlaylistTrackRow) => row.rowId)

          if (this.playlist.items.length === 0 && this.showExportAll) {
            ListItem() {
              Column({ space: 10 }) {
                AppIcon({ iconResource: $r('app.media.ic_music_note'), iconSize: 34, iconColor: this.theme.textMuted })
                Text('还没有缓存歌曲')
                  .fontSize(14)
                  .fontWeight(FontWeight.Medium)
                  .fontColor(this.theme.textSecondary)
                Text('在播放页点击「缓存」即可离线保存；缓存后可点上方「导出」保存到文件。')
                  .fontSize(12)
                  .fontColor(this.theme.textMuted)
                  .textAlign(TextAlign.Center)
                  .lineHeight(18)
              }
              .width('100%')
              .padding({ left: 36, right: 36, top: 54 })
              .alignItems(HorizontalAlign.Center)
            }
          }

          // 末尾占位：高度=悬浮播放条+顶部间距+底部安全区，
          // 让最后一行能滚到播放条上方；滚动过程中歌曲可从玻璃条后方穿过。
          ListItem() {
            Column()
              .width('100%')
              .height(92 + this.safeBottomVp)
          }
        }
        .layoutWeight(1)
        .width('100%')
        .scrollBar(BarState.Off)
        .onScroll(() => {
          // 不依赖回调参数语义（部分版本为帧增量），直接取累计偏移。
          const offset = this.listScroller.currentOffset().yOffset;
          this.updateHeaderProgress(offset);
        })
      }
      .width('100%')
      .height('100%')
      .backgroundColor(this.theme.bgBase)

      // 悬浮底部播放条（不占列表布局空间）；多选模式下替换为批量操作条。
      if (!this.multiSelect) {
      Column() {
        Column() {
          this.miniPlayerBar()
        }
        .width('100%')
        .borderRadius(22)
        // 与首页 Dock 完全一致：弱模糊保留轮廓 + 顶部镜面高光，呈透明玻璃片质感。
        .backdropBlur(8)
        .backgroundColor(withAlpha(this.theme.surface, this.theme.isDark ? 0.12 : 0.14))
        .linearGradient({
          direction: GradientDirection.Top,
          colors: [
            [withAlpha('#FFFFFF', this.theme.isDark ? 0.22 : 0.32), 0.0],
            [withAlpha('#FFFFFF', this.theme.isDark ? 0.06 : 0.10), 0.5],
            [withAlpha('#FFFFFF', 0.0), 1.0],
          ],
        })
        .border({ width: 1, color: withAlpha('#FFFFFF', this.theme.isDark ? 0.10 : 0.70) })
        .shadow({
          radius: 18,
          color: withAlpha('#2A1B5E', this.theme.isDark ? 0.45 : 0.12),
          offsetX: 0,
          offsetY: 8,
        })
      }
      .width('100%')
      .padding({ left: 28, right: 28, bottom: 10 + this.safeBottomVp })
      }

      // 多选模式底部批量操作条：加入我喜欢 / 加入歌单 / 全选。
      if (this.multiSelect) {
        Column({ space: 12 }) {
          Row({ space: 12 }) {
            Row({ space: 7 }) {
              AppIcon({ iconResource: $r('app.media.ic_heart'), iconSize: 18, iconColor: this.theme.primary })
              Text('加入我喜欢')
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .fontColor(this.theme.textPrimary)
            }
            .layoutWeight(1)
            .height(46)
            .justifyContent(FlexAlign.Center)
            .backgroundColor(this.theme.surfaceSoft)
            .borderRadius(this.theme.radiusPill)
            .onClick(() => this.addSelectedToFavorites())

            Row({ space: 7 }) {
              AppIcon({ iconResource: $r('app.media.ic_playlist'), iconSize: 18, iconColor: this.theme.primary })
              Text('加入歌单')
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .fontColor(this.theme.textPrimary)
            }
            .layoutWeight(1)
            .height(46)
            .justifyContent(FlexAlign.Center)
            .backgroundColor(this.theme.primarySoft)
            .borderRadius(this.theme.radiusPill)
            .onClick(() => this.openAddSelectedSheet())

            if (this.canDeletePlaylistRows()) {
              Row({ space: 7 }) {
                AppIcon({ iconResource: $r('app.media.ic_trash'), iconSize: 18, iconColor: this.theme.danger })
                Text('移出歌单')
                  .fontSize(14)
                  .fontWeight(FontWeight.Medium)
                  .fontColor(this.theme.danger)
              }
              .layoutWeight(1)
              .height(46)
              .justifyContent(FlexAlign.Center)
              .backgroundColor(this.theme.surfaceSoft)
              .borderRadius(this.theme.radiusPill)
              .onClick(() => this.requestRemoveSelected())
            }
          }
          .width('100%')

          Row() {
            Text(this.selectedIds.length >= this.playableTracks().length ? '取消全选' : '全选')
              .fontSize(13)
              .fontColor(this.theme.textSecondary)
            Blank()
            Text(`已选 ${this.selectedIds.length} 首`)
              .fontSize(13)
              .fontWeight(FontWeight.Medium)
              .fontColor(this.theme.textPrimary)
          }
          .width('100%')
          .padding({ left: 6, right: 6 })
          .onClick(() => this.toggleAll())
        }
        .width('100%')
        .padding({ left: 20, right: 20, bottom: 12 + this.safeBottomVp, top: 12 })
        .backgroundBlurStyle(BlurStyle.COMPONENT_THICK, {
          colorMode: this.theme.isDark ? ThemeColorMode.DARK : ThemeColorMode.LIGHT,
          adaptiveColor: AdaptiveColor.AVERAGE,
          scale: 1.0,
        })
        .backgroundColor(withAlpha(this.theme.surfaceElevated, this.theme.isDark ? 0.40 : 0.56))
        .border({ width: { top: 1 }, color: this.theme.borderStrong })
        .clip(true)
        .transition(
          TransitionEffect.translate({ y: 60 })
            .combine(TransitionEffect.opacity(0))
            .animation({ duration: 260, curve: Curve.EaseOut })
        )
      }

      // 顶部渐进毛玻璃 + 随滚动收缩为液态玻璃圆钮的返回键。
      this.topBlurLayer()

      // 顶部按钮行：左右各 16vp 严格对称；返回与“全部播放”共用同一套
      // 上滑收缩动画。Row 空白区域透传触摸，不影响列表滚动。
      if (!this.multiSelect) {
      Row() {
        this.headerCapsuleButton($r('app.media.ic_back'), '返回', 52, () => this.onClose(), 18)
        Blank()
        if (this.simpleMode) {
          this.headerCapsuleButton($r('app.media.ic_play'), '全部播放', 76, () => {
            const list = this.playableTracks();
            if (list.length > 0) {
              this.onPlayTrack(list[0], list);
            }
          })
        }
      }
      .width('100%')
      .height(42)
      .padding({ left: 16, right: 16 })
      .position({ x: 0, y: 12 + this.safeTopVp })
      .hitTestBehavior(HitTestMode.None)
      }

      // 多选顶部栏：取消 / 已选计数 / 全选。
      if (this.multiSelect) {
        Row() {
          Text('取消')
            .fontSize(14)
            .fontColor(this.theme.textSecondary)
            .onClick(() => this.exitMultiSelect())
          Blank()
          Text(`已选 ${this.selectedIds.length} 首`)
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.theme.textPrimary)
          Blank()
          Text(this.selectedIds.length >= this.playableTracks().length ? '取消全选' : '全选')
            .fontSize(14)
            .fontColor(this.theme.primary)
            .onClick(() => this.toggleAll())
        }
        .width('100%')
        .height(42)
        .padding({ left: 16, right: 16 })
        .position({ x: 0, y: 12 + this.safeTopVp })
      }

      // Manual Source Switch Modal
      if (this.rematchRow) {
        Column({ space: 10 }) {
          Row() {
            Text('手动搜索换源（MSCD 优先）')
              .fontSize(15)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.theme.textPrimary)
            Blank()
            Text('关闭')
              .fontSize(13)
              .fontColor(this.theme.primary)
              .onClick(() => {
                this.rematchRow = null;
              })
          }
          .width('100%')

          Row({ space: 8 }) {
            TextInput({ text: this.rematchQuery, placeholder: '输入歌名或歌手...' })
              .layoutWeight(1)
              .height(38)
              .fontSize(13)
              .fontColor(this.theme.textPrimary)
              .backgroundColor(this.theme.surfaceSoft)
              .onChange((v: string) => {
                this.rematchQuery = v;
              })
            Button('搜索')
              .height(38)
              .backgroundColor(this.theme.primary)
              .fontColor(this.theme.textOnPrimary)
              .onClick(() => {
                void this.runSearch();
              })
          }
          .width('100%')

          if (this.searchingRematch) {
            LoadingProgress().width(28).height(28).color(this.theme.primary)
          } else {
            List({ space: 8 }) {
              ForEach(this.rematchCandidates, (cand: TrackItem) => {
                ListItem() {
                  Row() {
                    Column({ space: 2 }) {
                      Text(cand.title)
                        .fontSize(13.5)
                        .fontWeight(FontWeight.Bold)
                        .fontColor(this.theme.textPrimary)
                        .maxLines(1)
                      Text(`[MSCD] ${cand.artist} · ${formatDurationMs(cand.durationMs)}`)
                        .fontSize(11.5)
                        .fontColor(this.theme.textSecondary)
                        .maxLines(1)
                    }
                    .layoutWeight(1)
                    .alignItems(HorizontalAlign.Start)

                    Text('绑定')
                      .fontSize(13)
                      .fontWeight(FontWeight.Bold)
                      .fontColor(this.theme.primary)
                  }
                  .width('100%')
                  .padding(10)
                  .backgroundColor(this.theme.surfaceSoft)
                  .borderRadius(10)
                  .onClick(() => this.bindCandidate(cand))
                }
              })
            }
            .height(280)
          }
        }
        .width('100%')
        .padding({ left: 16, right: 16, top: 16, bottom: 16 + this.safeBottomVp })
        .backgroundBlurStyle(BlurStyle.COMPONENT_THICK, {
          colorMode: this.theme.isDark ? ThemeColorMode.DARK : ThemeColorMode.LIGHT,
          adaptiveColor: AdaptiveColor.AVERAGE,
          scale: 1.0,
        })
        .backgroundColor(withAlpha(this.theme.surfaceElevated, this.theme.isDark ? 0.40 : 0.56))
        .border({ width: { top: 1 }, color: this.theme.borderStrong })
        .clip(true)
        .transition(
          TransitionEffect.translate({ y: 60 })
            .combine(TransitionEffect.opacity(0))
            .animation({ duration: 260, curve: Curve.EaseOut })
        )
      }

      // 加入歌单：选择一个本地自建歌单把当前曲目加入。
      if (this.addSheetOpen) {
        Stack() {
          Column()
            .width('100%')
            .height('100%')
            .backgroundColor('rgba(24,18,48,0.45)')
            .transition(TransitionEffect.OPACITY.animation({ duration: 260, curve: Curve.EaseOut }))
            .onClick(() => {
              this.closeAddSheet();
            })

          Column({ space: 14 }) {
            Text(this.addSheetTitle())
              .fontSize(15)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.theme.textPrimary)
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .width('100%')

            if (this.localCandidatePlaylists().length === 0) {
              Text('还没有自建歌单，可先在“我的”页新建')
                .fontSize(13)
                .fontColor(this.theme.textSecondary)
                .width('100%')
                .textAlign(TextAlign.Center)
                .padding({ top: 20, bottom: 20 })
            } else {
              List({ space: 10 }) {
                ForEach(this.localCandidatePlaylists(), (pl: UserPlaylist) => {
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
                      if (this.addRow && this.addRow.track) {
                        this.onAddToPlaylist(this.addRow.track, pl.id);
                      } else {
                        this.onAddTracksToPlaylist(this.addBatchTracks, pl.id);
                      }
                      this.closeAddSheet();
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
              .onClick(() => {
                this.closeAddSheet();
              })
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

      // 自建歌单：从“我喜欢 / 最近播放”多选添加歌曲。
      if (this.addTracksOpen) {
        Stack() {
          Column()
            .width('100%')
            .height('100%')
            .backgroundColor('rgba(24,18,48,0.45)')
            .transition(TransitionEffect.OPACITY.animation({ duration: 260, curve: Curve.EaseOut }))
            .onClick(() => this.closeAddTracksSheet())

          Column({ space: 14 }) {
            Row({ space: 8 }) {
              Text('添加歌曲')
                .fontSize(15)
                .fontWeight(FontWeight.Bold)
                .fontColor(this.theme.textPrimary)
              Blank()
              Text(this.addTracksSelected.length > 0 ? `已选 ${this.addTracksSelected.length} 首` : '')
                .fontSize(12)
                .fontColor(this.theme.textSecondary)
            }
            .width('100%')

            if (this.favoriteCandidates().length === 0 && this.recentCandidates().length === 0) {
              Text('我喜欢和最近播放中暂无可添加的歌曲')
                .fontSize(13)
                .fontColor(this.theme.textSecondary)
                .width('100%')
                .textAlign(TextAlign.Center)
                .padding({ top: 20, bottom: 20 })
            } else {
              Scroll() {
                Column({ space: 14 }) {
                  if (this.favoriteCandidates().length > 0) {
                    Text('我喜欢')
                      .fontSize(12)
                      .fontWeight(FontWeight.Medium)
                      .fontColor(this.theme.textSecondary)
                      .width('100%')
                    ForEach(this.favoriteCandidates(), (t: TrackItem) => {
                      this.addTrackRow(t)
                    }, (t: TrackItem) => t.id)
                  }
                  if (this.recentCandidates().length > 0) {
                    Text('最近播放')
                      .fontSize(12)
                      .fontWeight(FontWeight.Medium)
                      .fontColor(this.theme.textSecondary)
                      .width('100%')
                    ForEach(this.recentCandidates(), (t: TrackItem) => {
                      this.addTrackRow(t)
                    }, (t: TrackItem) => t.id)
                  }
                }
                .width('100%')
              }
              .height(280)
            }

            Row({ space: 10 }) {
              Text('取消')
                .layoutWeight(1)
                .height(42)
                .textAlign(TextAlign.Center)
                .fontSize(14)
                .fontColor(this.theme.textSecondary)
                .backgroundColor(this.theme.surfaceSoft)
                .borderRadius(this.theme.radiusPill)
                .onClick(() => this.closeAddTracksSheet())
              Text(`加入 ${this.addTracksSelected.length} 首`)
                .layoutWeight(1)
                .height(42)
                .textAlign(TextAlign.Center)
                .fontSize(14)
                .fontWeight(FontWeight.Bold)
                .fontColor(this.theme.textOnPrimary)
                .backgroundColor(this.theme.primary)
                .borderRadius(this.theme.radiusPill)
                .onClick(() => this.confirmAddTracks())
            }
            .width('100%')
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
    }
    .width('100%')
    .height('100%')
  }
}
