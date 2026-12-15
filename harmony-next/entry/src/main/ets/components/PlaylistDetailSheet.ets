import {
  AppSettings,
  formatDurationMs,
  PlaylistTrackRow,
  ThemePalette,
  TrackItem,
  UserPlaylist,
} from '../model/Types';
import { AppIcon } from './AppIcon';
import { extractCoreTitle, matchTrackWithMscd } from '../service/PlaylistImporter';import { searchMscdTracks } from '../service/MscdService';
import { backDispatcher } from '../service/BackDispatcher';

@Component
export struct PlaylistDetailSheet {
  @Prop theme: ThemePalette;
  @Prop playlist: UserPlaylist;
  @Prop settings: AppSettings;

  onClose: () => void = () => {};
  onPlayTrack: (track: TrackItem, queue: TrackItem[]) => void = () => {};
  onUpdatePlaylist: (updated: UserPlaylist) => void = () => {};

  @StorageProp('safeTopVp') safeTopVp: number = 0;
  @StorageProp('safeBottomVp') safeBottomVp: number = 0;
  @State rematchRow: PlaylistTrackRow | null = null;
  @State rematchQuery: string = '';
  @State rematchCandidates: TrackItem[] = [];
  @State searchingRematch: boolean = false;
  @State batchRematching: boolean = false;
  @State statusTip: string = '';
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
    };
    this.rematchRow = null;
    this.onUpdatePlaylist(updated);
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
    });
  }

  build() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column() {
        // Header Bar
        Row() {
        Row({ space: 2 }) {
          AppIcon({ iconResource: $r('app.media.ic_back'), iconSize: 18, iconColor: this.theme.primary })
          Text('返回')
            .fontSize(14)
            .fontColor(this.theme.primary)
        }
        .padding({ left: 4, right: 8, top: 6, bottom: 6 })
        .onClick(() => this.onClose())
          Blank()
          Text('歌单详情')
            .fontSize(16)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
          Blank()
          Text(`${this.playableTracks().length}/${this.playlist.items.length}`)
            .fontSize(12)
            .fontColor(this.theme.textSecondary)
        }
        .width('100%')
        .padding({ left: 16, right: 16, top: 12 + this.safeTopVp, bottom: 10 })

        // Playlist Info Card
        Column({ space: 10 }) {
          Text(this.playlist.name)
            .fontSize(19)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
            .width('100%')

          Row({ space: 10 }) {
            Button(`播放全部 (${this.playableTracks().length})`)
              .layoutWeight(1)
              .height(40)
              .backgroundColor(this.theme.primary)
              .fontColor(this.theme.textOnPrimary)
              .onClick(() => {
                const list = this.playableTracks();
                if (list.length > 0) {
                  this.onPlayTrack(list[0], list);
                }
              })

            Button(this.batchRematching ? '补匹配中...' : 'MSCD 补匹配')
              .height(40)
              .backgroundColor(this.theme.surfaceSoft)
              .fontColor(this.theme.primary)
              .onClick(() => {
                void this.rematchUnmatched();
              })
          }
          .width('100%')

          if (this.statusTip) {
            Text(this.statusTip)
              .fontSize(11.5)
              .fontColor(this.theme.textSecondary)
              .width('100%')
          }
        }
        .padding(14)
        .margin({ left: 16, right: 16, bottom: 10 })
        .backgroundColor(this.theme.surface)
        .borderRadius(this.theme.radiusCard)
        .border({ width: 1, color: this.theme.border })

        // Track Rows (in-place update preserves scroll offset)
        List({ space: 8 }) {
          ForEach(this.playlist.items, (row: PlaylistTrackRow, idx: number) => {
            ListItem() {
              Row({ space: 10 }) {
                Text(`${idx + 1}`)
                  .width(24)
                  .fontSize(12)
                  .fontColor(this.theme.textMuted)

                Column({ space: 2 }) {
                  Text(row.track ? row.track.title : row.rawTitle)
                    .fontSize(14)
                    .fontWeight(FontWeight.Bold)
                    .fontColor(row.track ? this.theme.textPrimary : this.theme.textMuted)
                    .maxLines(1)
                    .textOverflow({ overflow: TextOverflow.Ellipsis })
                  Text(row.track ? row.track.artist : row.rawArtist)
                    .fontSize(11.5)
                    .fontColor(this.theme.textSecondary)
                    .maxLines(1)
                }
                .layoutWeight(1)
                .alignItems(HorizontalAlign.Start)
                .onClick(() => {
                  if (row.track) {
                    this.onPlayTrack(row.track, this.playableTracks());
                  } else {
                    void this.openRematch(row);
                  }
                })

                Text(row.matchStatus === 'manual' ? '已换源' : (row.track ? 'MSCD' : '未匹配'))
                  .fontSize(10.5)
                  .fontColor(row.track ? this.theme.success : this.theme.danger)
                  .padding({ left: 7, right: 7, top: 3, bottom: 3 })
                  .backgroundColor(this.theme.surfaceSoft)
                  .borderRadius(6)

                Text('换源')
                  .fontSize(11.5)
                  .fontColor(this.theme.primary)
                  .padding({ left: 8, right: 8, top: 4, bottom: 4 })
                  .border({ width: 1, color: this.theme.border })
                  .borderRadius(8)
                  .onClick(() => {
                    void this.openRematch(row);
                  })
              }
              .width('100%')
              .padding(12)
              .backgroundColor(this.theme.surface)
              .borderRadius(this.theme.isEndfield ? 0 : 14)
              .border({ width: 1, color: this.theme.border })
            }
          }, (row: PlaylistTrackRow) => row.rowId)
        }
        .layoutWeight(1)
        .padding({ left: 16, right: 16, bottom: 16 + this.safeBottomVp })
      }
      .width('100%')
      .height('100%')
      .backgroundColor(this.theme.bgBase)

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
        .backgroundColor(this.theme.surfaceElevated)
        .border({ width: { top: 1 }, color: this.theme.borderStrong })
      }
    }
    .width('100%')
    .height('100%')
  }
}
