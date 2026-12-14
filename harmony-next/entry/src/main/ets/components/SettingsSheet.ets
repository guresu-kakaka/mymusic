import { AppSettings, ThemeId, ThemePalette } from '../model/Types';
import { THEME_LIST } from '../theme/Themes';

@Component
export struct SettingsSheet {
  @Prop theme: ThemePalette;
  @Prop settings: AppSettings;

  onClose: () => void = () => {};
  onSaveSettings: (next: AppSettings) => void = () => {};

  @State metingUrl: string = '';
  @State neteaseUrl: string = '';
  @State asrKey: string = '';
  @State quality: number = 320;
  @State savedTip: string = '';

  aboutToAppear(): void {
    this.metingUrl = this.settings.mscdMetingBaseUrl;
    this.neteaseUrl = this.settings.mscdNeteaseBaseUrl;
    this.asrKey = this.settings.asrApiKey;
    this.quality = this.settings.mscdQuality;
  }

  private selectTheme(id: ThemeId): void {
    const next: AppSettings = {
      themeId: id,
      repeatMode: this.settings.repeatMode,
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
    };
    this.onSaveSettings(next);
  }

  private saveConfig(): void {
    const next: AppSettings = {
      themeId: this.settings.themeId,
      repeatMode: this.settings.repeatMode,
      mscdSiteUrl: this.settings.mscdSiteUrl,
      mscdMetingBaseUrl: this.metingUrl.trim() || 'https://api.qijieya.cn/meting/',
      mscdNeteaseBaseUrl: this.neteaseUrl.trim() || 'https://zm.wwoyun.cn/',
      mscdQuality: this.quality,
      asrApiKey: this.asrKey.trim(),
      asrBaseUrl: this.settings.asrBaseUrl,
      asrModel: this.settings.asrModel,
      subtitleDisplayMode: this.settings.subtitleDisplayMode,
      playbackRate: this.settings.playbackRate,
      autoCheckUpdate: this.settings.autoCheckUpdate,
    };
    this.onSaveSettings(next);
    this.savedTip = '设置已保存';
  }

  build() {
    Column() {
      Row() {
        Text('← 返回')
          .fontSize(14)
          .fontColor(this.theme.primary)
          .onClick(() => this.onClose())
        Blank()
        Text('设置与风格')
          .fontSize(16)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.theme.textPrimary)
        Blank()
        Text('v1.2.3')
          .fontSize(11.5)
          .fontColor(this.theme.textMuted)
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 12, bottom: 10 })

      Scroll() {
        Column({ space: 14 }) {
          // 1. 6-Theme Switcher
          Text('界面风格切换（6 套主题）')
            .fontSize(14.5)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
            .width('100%')

          Column({ space: 8 }) {
            ForEach(THEME_LIST, (item: ThemePalette) => {
              Row({ space: 12 }) {
                Row({ space: 4 }) {
                  ForEach(item.swatches, (hex: string) => {
                    Circle({ width: 14, height: 14 }).fill(hex)
                  })
                }
                Column({ space: 2 }) {
                  Text(item.name)
                    .fontSize(14)
                    .fontWeight(FontWeight.Bold)
                    .fontColor(this.theme.textPrimary)
                  Text(item.subtitle)
                    .fontSize(11)
                    .fontColor(this.theme.textSecondary)
                }
                .layoutWeight(1)
                .alignItems(HorizontalAlign.Start)

                Text(item.id === this.settings.themeId ? '✓ 当前' : '切换')
                  .fontSize(12)
                  .fontColor(item.id === this.settings.themeId ? this.theme.primary : this.theme.textMuted)
              }
              .width('100%')
              .padding(12)
              .backgroundColor(item.id === this.settings.themeId ? this.theme.primarySoft : this.theme.surfaceSoft)
              .borderRadius(this.theme.isEndfield ? 0 : 14)
              .border({
                width: 1,
                color: item.id === this.settings.themeId ? this.theme.primary : this.theme.border,
              })
              .onClick(() => this.selectTheme(item.id))
            })
          }
          .padding(12)
          .backgroundColor(this.theme.surface)
          .borderRadius(this.theme.radiusCard)
          .border({ width: 1, color: this.theme.border })

          // 2. MSCD & Quality Settings
          Text('MSCD 音源与音质设置')
            .fontSize(14.5)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
            .width('100%')

          Column({ space: 10 }) {
            Text('Meting 音频/歌词接口')
              .fontSize(12)
              .fontColor(this.theme.textSecondary)
              .width('100%')
            TextInput({ text: this.metingUrl })
              .height(40)
              .fontSize(13)
              .fontColor(this.theme.textPrimary)
              .backgroundColor(this.theme.surfaceSoft)
              .onChange((v: string) => {
                this.metingUrl = v;
              })

            Text('搜索接口（Netease API）')
              .fontSize(12)
              .fontColor(this.theme.textSecondary)
              .width('100%')
            TextInput({ text: this.neteaseUrl })
              .height(40)
              .fontSize(13)
              .fontColor(this.theme.textPrimary)
              .backgroundColor(this.theme.surfaceSoft)
              .onChange((v: string) => {
                this.neteaseUrl = v;
              })

            Row({ space: 8 }) {
              ForEach([128, 192, 320, 2000], (br: number) => {
                Text(br === 2000 ? '无损' : `${br}k`)
                  .fontSize(12)
                  .fontColor(this.quality === br ? this.theme.textOnPrimary : this.theme.textSecondary)
                  .backgroundColor(this.quality === br ? this.theme.primary : this.theme.surfaceSoft)
                  .padding({ left: 12, right: 12, top: 6, bottom: 6 })
                  .borderRadius(this.theme.radiusPill)
                  .onClick(() => {
                    this.quality = br;
                  })
              })
            }
            .width('100%')

            Text('Groq Whisper Key（用于播客音频精听转写）')
              .fontSize(12)
              .fontColor(this.theme.textSecondary)
              .width('100%')
            TextInput({ placeholder: 'gsk_...', text: this.asrKey })
              .height(40)
              .fontSize(13)
              .fontColor(this.theme.textPrimary)
              .backgroundColor(this.theme.surfaceSoft)
              .onChange((v: string) => {
                this.asrKey = v;
              })

            Button('保存设置')
              .width('100%')
              .height(42)
              .backgroundColor(this.theme.primary)
              .fontColor(this.theme.textOnPrimary)
              .onClick(() => this.saveConfig())

            if (this.savedTip) {
              Text(this.savedTip)
                .fontSize(12)
                .fontColor(this.theme.success)
                .width('100%')
            }
          }
          .padding(14)
          .backgroundColor(this.theme.surface)
          .borderRadius(this.theme.radiusCard)
          .border({ width: 1, color: this.theme.border })
        }
        .padding(16)
      }
      .layoutWeight(1)
    }
    .width('100%')
    .height('100%')
    .backgroundColor(this.theme.bgBase)
  }
}
