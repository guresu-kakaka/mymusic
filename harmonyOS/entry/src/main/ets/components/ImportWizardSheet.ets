import {
  AppSettings,
  PlaylistPlatform,
  RawImportTrack,
  ThemePalette,
  UserPlaylist,
} from '../model/Types';
import {
  buildMatchedPlaylist,
  fetchExternalPlaylist,
  parseBatchText,
  ParsedPlaylistMeta,
} from '../service/PlaylistImporter';
import { AppIcon } from './AppIcon';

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
export struct ImportWizardSheet {
  @Prop theme: ThemePalette;
  @Prop settings: AppSettings;

  onClose: () => void = () => {};
  onImported: (pl: UserPlaylist) => void = () => {};

  @StorageProp('safeTopVp') safeTopVp: number = 0;
  @StorageProp('safeBottomVp') safeBottomVp: number = 0;
  @State mode: 'url' | 'text' = 'url';
  @State platform: PlaylistPlatform = 'netease';
  @State urlInput: string = '';
  @State textInput: string = '';
  @State playlistName: string = '';
  @State parsedMeta: ParsedPlaylistMeta | null = null;
  @State notice: string = '';
  @State busy: boolean = false;
  @State parsing: boolean = false;
  @State matching: boolean = false;
  @State progressText: string = '';

  private async handleParseUrl(): Promise<void> {
    const raw = this.urlInput.trim();
    console.info(`[QQImport] parse click len=${raw.length} busy=${this.busy} platform=${this.platform}`);
    if (!raw) {
      this.notice = '请先粘贴歌单链接或输入数字 ID';
      return;
    }
    if (this.busy) {
      return;
    }
    this.busy = true;
    this.parsing = true;
    this.notice = '';
    try {
      const meta = await fetchExternalPlaylist(raw, this.platform);
      console.info(`[QQImport] parse ok name=${meta.name} tracks=${meta.tracks.length}`);
      this.parsedMeta = meta;
      this.playlistName = meta.name;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '链接解析失败';
      console.error(`[QQImport] parse fail: ${msg}`);
      this.notice = msg;
    } finally {
      this.busy = false;
      this.parsing = false;
    }
  }

  private handleParseText(): void {
    const tracks: RawImportTrack[] = parseBatchText(this.textInput);
    if (tracks.length === 0) {
      this.notice = '未识别到曲目，请每行输入「歌名 - 歌手」';
      return;
    }
    this.notice = '';
    const name = this.playlistName.trim() || `批量导入歌单 (${tracks.length}首)`;
    this.playlistName = name;
    this.parsedMeta = {
      platform: this.platform,
      originId: '',
      originUrl: '',
      name: name,
      description: '',
      coverUrl: '',
      tracks: tracks,
    };
  }

  private async handleStartMatch(): Promise<void> {
    if (!this.parsedMeta || this.busy) {
      return;
    }
    this.busy = true;
    this.matching = true;
    this.notice = '';
    try {
      const metaToUse: ParsedPlaylistMeta = {
        platform: this.parsedMeta.platform,
        originId: this.parsedMeta.originId,
        originUrl: this.parsedMeta.originUrl,
        name: this.playlistName.trim() || this.parsedMeta.name,
        description: this.parsedMeta.description,
        coverUrl: this.parsedMeta.coverUrl,
        tracks: this.parsedMeta.tracks,
      };
      const built = await buildMatchedPlaylist(metaToUse, this.settings, (done: number, total: number) => {
        this.progressText = `正在以 MSCD 优先匹配 ${done} / ${total}...`;
      });
      this.onImported(built);
    } catch (err) {
      this.notice = err instanceof Error ? err.message : '匹配导入失败';
    } finally {
      this.busy = false;
      this.matching = false;
      this.progressText = '';
    }
  }

  build() {
    Column() {
      Stack({ alignContent: Alignment.Center }) {
        Row() {
          Row({ space: 4 }) {
            AppIcon({ iconResource: $r('app.media.ic_back'), iconSize: 18, iconColor: this.theme.primary })
            Text('返回')
              .fontSize(14)
              .fontColor(this.theme.primary)
          }
          .padding({ left: 12, right: 14, top: 8, bottom: 8 })
          .borderRadius(this.theme.radiusPill)
          .backdropBlur(18)
          .backgroundColor(withAlpha(this.theme.surface, this.theme.isDark ? 0.72 : 0.86))
          .border({ width: 1, color: withAlpha('#FFFFFF', this.theme.isDark ? 0.10 : 0.65) })
          .onClick(() => this.onClose())
          Blank()
        }
        .width('100%')
        Text('导入歌单（MSCD 优先匹配）')
          .fontSize(15.5)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.theme.textPrimary)
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 12 + this.safeTopVp, bottom: 10 })

      Scroll() {
        Column({ space: 12 }) {
          Row({ space: 8 }) {
            Button('链接 / ID 解析')
              .layoutWeight(1)
              .height(38)
              .backgroundColor(this.mode === 'url' ? this.theme.primary : this.theme.surfaceSoft)
              .fontColor(this.mode === 'url' ? this.theme.textOnPrimary : this.theme.textSecondary)
              .onClick(() => {
                this.mode = 'url';
              })
            Button('文本批量导入')
              .layoutWeight(1)
              .height(38)
              .backgroundColor(this.mode === 'text' ? this.theme.primary : this.theme.surfaceSoft)
              .fontColor(this.mode === 'text' ? this.theme.textOnPrimary : this.theme.textSecondary)
              .onClick(() => {
                this.mode = 'text';
              })
          }
          .width('100%')

          if (this.notice) {
            Text(this.notice)
              .fontSize(12)
              .fontColor(this.theme.danger)
              .width('100%')
              .padding(10)
              .backgroundColor(this.theme.surfaceSoft)
              .borderRadius(10)
          }

          if (this.mode === 'url') {
            Column({ space: 10 }) {
              Row({ space: 8 }) {
                ForEach(['netease', 'qq'] as PlaylistPlatform[], (p: PlaylistPlatform) => {
                  Text(p === 'netease' ? '网易云音乐' : 'QQ 音乐')
                    .fontSize(12)
                    .fontColor(this.platform === p ? this.theme.textOnPrimary : this.theme.textSecondary)
                    .backgroundColor(this.platform === p ? this.theme.primary : this.theme.surfaceSoft)
                    .padding({ left: 12, right: 12, top: 6, bottom: 6 })
                    .borderRadius(this.theme.radiusPill)
                    .onClick(() => {
                      this.platform = p;
                    })
                })
              }
              .width('100%')

              TextInput({ placeholder: '粘贴网易云/QQ 音乐歌单链接或纯数字 ID...', text: this.urlInput })
                .height(44)
                .fontSize(13.5)
                .fontColor(this.theme.textPrimary)
                .placeholderColor(this.theme.textMuted)
                .backgroundColor(this.theme.surfaceSoft)
                .borderRadius(12)
                .onChange((v: string) => {
                  this.urlInput = v;
                })

              Button(this.parsing ? '正在解析...' : '解析歌单曲目')
                .width('100%')
                .height(42)
                .enabled(!this.busy)
                .backgroundColor(this.theme.primary)
                .fontColor(this.theme.textOnPrimary)
                .opacity(this.busy ? 0.6 : 1)
                .onClick(() => {
                  void this.handleParseUrl();
                })
            }
            .padding(14)
            .backgroundColor(this.theme.surface)
            .borderRadius(this.theme.radiusCard)
            .border({ width: 1, color: this.theme.border })
          } else {
            Column({ space: 10 }) {
              TextArea({ placeholder: '每行一首，例如：\n晴天 - 周杰伦\n夜曲 - 周杰伦', text: this.textInput })
                .height(140)
                .fontSize(13)
                .fontColor(this.theme.textPrimary)
                .placeholderColor(this.theme.textMuted)
                .backgroundColor(this.theme.surfaceSoft)
                .borderRadius(12)
                .onChange((v: string) => {
                  this.textInput = v;
                })

              Button('识别曲目')
                .width('100%')
                .height(42)
                .backgroundColor(this.theme.primary)
                .fontColor(this.theme.textOnPrimary)
                .onClick(() => this.handleParseText())
            }
            .padding(14)
            .backgroundColor(this.theme.surface)
            .borderRadius(this.theme.radiusCard)
            .border({ width: 1, color: this.theme.border })
          }

          if (this.parsedMeta && this.parsedMeta.tracks.length > 0) {
            Column({ space: 10 }) {
              Text(`已识别 ${this.parsedMeta.tracks.length} 首曲目`)
                .fontSize(15)
                .fontWeight(FontWeight.Bold)
                .fontColor(this.theme.textPrimary)
                .width('100%')

              TextInput({ placeholder: '歌单名称', text: this.playlistName })
                .height(42)
                .fontSize(13.5)
                .fontColor(this.theme.textPrimary)
                .backgroundColor(this.theme.surfaceSoft)
                .borderRadius(12)
                .onChange((v: string) => {
                  this.playlistName = v;
                })

              if (this.progressText) {
                Text(this.progressText)
                  .fontSize(12)
                  .fontColor(this.theme.primary)
                  .width('100%')
              }

              Button(this.matching ? '匹配导入中...' : '开始 MSCD 优先匹配并导入')
                .width('100%')
                .height(44)
                .enabled(!this.busy)
                .backgroundColor(this.theme.primary)
                .fontColor(this.theme.textOnPrimary)
                .opacity(this.busy ? 0.6 : 1)
                .onClick(() => {
                  void this.handleStartMatch();
                })
            }
            .padding(14)
            .backgroundColor(this.theme.surface)
            .borderRadius(this.theme.radiusCard)
            .border({ width: 1, color: this.theme.border })
          }
        }
        .width('100%')
        .padding({ left: 16, right: 16, top: 16, bottom: 16 + this.safeBottomVp })
      }
      .layoutWeight(1)
      .align(Alignment.TopStart)
    }
    .width('100%')
    .height('100%')
    .backgroundColor(this.theme.bgBase)
  }
}
