import { AppSettings, ThemeId, ThemePalette } from '../model/Types';
import { THEME_LIST } from '../theme/Themes';
import { AppIcon } from './AppIcon';

/** 将 #RRGGBB 转为 #AARRGGBB，用于半透明主题光带。 */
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
export struct SettingsSheet {
  @Prop theme: ThemePalette;
  @Prop settings: AppSettings;

  onClose: () => void = () => {};
  onSaveSettings: (next: AppSettings) => void = () => {};

  @StorageProp('safeTopVp') safeTopVp: number = 0;
  @StorageProp('safeBottomVp') safeBottomVp: number = 0;
  @State metingUrl: string = '';
  @State neteaseUrl: string = '';
  @State asrKey: string = '';
  @State piKey: string = '';
  @State piSecret: string = '';
  @State quality: number = 320;
  @State savedTip: string = '';

  aboutToAppear(): void {
    this.metingUrl = this.settings.mscdMetingBaseUrl;
    this.neteaseUrl = this.settings.mscdNeteaseBaseUrl;
    this.asrKey = this.settings.asrApiKey;
    this.piKey = this.settings.podcastIndexApiKey;
    this.piSecret = this.settings.podcastIndexApiSecret;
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
      podcastIndexApiKey: this.settings.podcastIndexApiKey,
      podcastIndexApiSecret: this.settings.podcastIndexApiSecret,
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
      podcastIndexApiKey: this.piKey.trim(),
      podcastIndexApiSecret: this.piSecret.trim(),
    };
    this.onSaveSettings(next);
    this.savedTip = '设置已保存';
  }

  build() {
    Column() {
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
      .padding({ left: 16, right: 16, top: 12 + this.safeTopVp, bottom: 10 })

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

                Row({ space: 3 }) {
                  if (item.id === this.settings.themeId) {
                    AppIcon({ iconResource: $r('app.media.ic_check'), iconSize: 13, iconColor: this.theme.primary })
                  }
                  Text(item.id === this.settings.themeId ? '当前' : '切换')
                    .fontSize(12)
                    .fontColor(item.id === this.settings.themeId ? this.theme.primary : this.theme.textMuted)
                }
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

          }
          .padding(14)
          .backgroundColor(this.theme.surface)
          .borderRadius(this.theme.radiusCard)
          .border({ width: 1, color: this.theme.border })

          // 3. Podcast Index 目录源（Apple 搜索无需密钥）
          Text('播客目录 · Podcast Index')
            .fontSize(14.5)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
            .width('100%')

          Column({ space: 10 }) {
            Text('Apple Podcasts 搜索无需密钥；Podcast Index 需在 podcastindex.org 免费申请 API Key 与 Secret，填写后在「播客库」搜索时自动聚合。')
              .fontSize(11.5)
              .fontColor(this.theme.textMuted)
              .width('100%')

            Text('API Key')
              .fontSize(12)
              .fontColor(this.theme.textSecondary)
              .width('100%')
            TextInput({ placeholder: 'Podcast Index API Key', text: this.piKey })
              .height(40)
              .fontSize(13)
              .fontColor(this.theme.textPrimary)
              .backgroundColor(this.theme.surfaceSoft)
              .onChange((v: string) => {
                this.piKey = v;
              })

            Text('API Secret')
              .fontSize(12)
              .fontColor(this.theme.textSecondary)
              .width('100%')
            TextInput({ placeholder: 'Podcast Index API Secret', text: this.piSecret })
              .type(InputType.Password)
              .height(40)
              .fontSize(13)
              .fontColor(this.theme.textPrimary)
              .backgroundColor(this.theme.surfaceSoft)
              .onChange((v: string) => {
                this.piSecret = v;
              })
          }
          .padding(14)
          .backgroundColor(this.theme.surface)
          .borderRadius(this.theme.radiusCard)
          .border({ width: 1, color: this.theme.border })
        }
        .padding({ left: 16, right: 16, top: 16, bottom: 28 })
      }
      .layoutWeight(1)
      .clip(true)

      // 固定底部玻璃操作栏（系统沉浸光感仅对 Tabs 底栏/标题栏/弹窗等生效，自定义底栏使用同规格毛玻璃）
      Column({ space: 6 }) {
        Button('保存设置')
          .width('100%')
          .height(44)
          .borderRadius(this.theme.radiusPill)
          .backgroundColor(this.theme.primary)
          .fontColor(this.theme.textOnPrimary)
          .onClick(() => this.saveConfig())

        if (this.savedTip) {
          Text(this.savedTip)
            .fontSize(12)
            .fontColor(this.theme.success)
        }
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 10, bottom: 10 + this.safeBottomVp })
      .backgroundBlurStyle(BlurStyle.COMPONENT_THICK, {
        colorMode: this.theme.isDark ? ThemeColorMode.DARK : ThemeColorMode.LIGHT,
        adaptiveColor: AdaptiveColor.AVERAGE,
        scale: 1.0,
      })
      .linearGradient({
        direction: GradientDirection.Top,
        colors: [
          [withAlpha(this.theme.primary, 0.20), 0.0],
          [withAlpha(this.theme.primarySoft, 0.12), 0.35],
          [withAlpha(this.theme.surface, 0.78), 1.0],
        ],
      })
      .border({ width: { top: 1 }, color: withAlpha(this.theme.primary, 0.25) })
    }
    .width('100%')
    .height('100%')
    .backgroundColor(this.theme.bgBase)
  }
}
