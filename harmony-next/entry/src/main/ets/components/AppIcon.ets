/**
 * 统一的单色矢量图标组件。
 * 所有图标均为填充型 SVG，通过 fillColor 跟随主题色，
 * 避免 emoji / 字符字形在不同字体下基线、尺寸不一致。
 * 注意：不能使用 size/color/name 作为成员名，它们与组件基类通用属性冲突。
 */
@Component
export struct AppIcon {
  @Prop @Require iconResource: Resource;
  @Prop iconSize: number = 22;
  @Prop iconColor: ResourceColor = Color.Black;

  build() {
    Image(this.iconResource)
      .width(this.iconSize)
      .height(this.iconSize)
      .fillColor(this.iconColor)
      .objectFit(ImageFit.Contain)
  }
}
