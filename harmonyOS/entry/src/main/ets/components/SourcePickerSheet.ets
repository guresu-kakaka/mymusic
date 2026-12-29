import { ThemePalette, TrackItem } from '../model/Types';
import { AppIcon } from './AppIcon';
import { pluginSourceLabel } from '../service/plugins/PluginManager';

/** 将 #RRGGBB 转为 #AARRGGBB，用于叠加半透明主题光感。 */
function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) {
    return hex;
  }
  const a = Math.max(0, Math.min(255, Math.round(alpha * 255)));
  const ah = a.toString(16).padStart(2, '0').toUpperCase();
  return `#${ah}${clean.toUpperCase()}`;
}

/**
 * 多音源选择底部弹层：同一首歌在不同音源下的多条结果，由用户选定后再播放。
 * 独立 @Component（而非 @Builder），确保行内点击事件在浮层上下文里稳定派发。
 */
@Component
export struct SourcePickerSheet {
  @Prop title: string = '';
  @Prop sources: TrackItem[] = [];
  @Prop theme: ThemePalette;
  onPick: (src: TrackItem) => void = () => {};
  onClose: () => void = () => {};

  build() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor('rgba(24,18,48,0.45)')
        .zIndex(0)
        .onClick(() => this.onClose())

      Column({ space: 0 }) {
        Row()
          .width(38)
          .height(4)
          .borderRadius(2)
          .backgroundColor(this.theme.borderStrong)
          .margin({ top: 10, bottom: 2 })

        Row() {
          Text(this.title)
            .fontSize(15)
            .fontWeight(FontWeight.Bold)
            .fontColor(this.theme.textPrimary)
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          Blank()
          Text(`共 ${this.sources.length} 个音源`)
            .fontSize(12)
            .fontColor(this.theme.textMuted)
        }
        .width('100%')
        .padding({ left: 18, right: 18, top: 8, bottom: 8 })

        List({ space: 0 }) {
          ForEach(this.sources, (src: TrackItem) => {
            ListItem() {
              Row({ space: 12 }) {
                Image(src.coverUrl)
                  .width(42)
                  .height(42)
                  .borderRadius(9)
                  .objectFit(ImageFit.Cover)
                  .backgroundColor(this.theme.surfaceSoft)
                Column({ space: 2 }) {
                  Text(pluginSourceLabel(src.pluginId))
                    .fontSize(14)
                    .fontWeight(FontWeight.Medium)
                    .fontColor(this.theme.textPrimary)
                    .maxLines(1)
                    .textOverflow({ overflow: TextOverflow.Ellipsis })
                  Text(src.artist)
                    .fontSize(11.5)
                    .fontColor(this.theme.textSecondary)
                    .maxLines(1)
                    .textOverflow({ overflow: TextOverflow.Ellipsis })
                }
                .layoutWeight(1)
                .alignItems(HorizontalAlign.Start)
                Row() {
                  AppIcon({ iconResource: $r('app.media.ic_play'), iconSize: 18, iconColor: this.theme.primary })
                }
                .width(36)
                .height(36)
                .borderRadius(18)
                .justifyContent(FlexAlign.Center)
                .onClick(() => this.onPick(src))
              }
              .width('100%')
              .padding({ left: 20, right: 16, top: 10, bottom: 10 })
              .onClick(() => this.onPick(src))
            }
          }, (src: TrackItem) => src.id)
        }
        .width('100%')
        .scrollBar(BarState.Off)
        .padding({ left: 0, right: 0, bottom: 12 })
      }
      .width('100%')
      .constraintSize({ maxHeight: '64%' })
      .backgroundBlurStyle(BlurStyle.COMPONENT_THICK, {
        colorMode: this.theme.isDark ? ThemeColorMode.DARK : ThemeColorMode.LIGHT,
        adaptiveColor: AdaptiveColor.AVERAGE,
        scale: 1.0,
      })
      .backgroundColor(withAlpha(this.theme.surface, this.theme.isDark ? 0.38 : 0.55))
      .borderRadius({ topLeft: 26, topRight: 26 })
      .clip(true)
      .zIndex(1)
    }
    .width('100%')
    .height('100%')
  }
}
