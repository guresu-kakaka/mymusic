import { i18n } from '../service/I18n';
@Component
export struct EvaBootSplash {
  onFinished: () => void = () => {};
  @State progress: number = 0;
  private timerId: number = -1;

  aboutToAppear(): void {
    this.timerId = setInterval(() => {
      if (this.progress >= 100) {
        clearInterval(this.timerId);
        this.onFinished();
      } else {
        this.progress = Math.min(100, this.progress + 8);
      }
    }, 90);
  }

  aboutToDisappear(): void {
    if (this.timerId >= 0) {
      clearInterval(this.timerId);
    }
  }

  build() {
    Column() {
      Text(i18n.str($r('app.string.boot_001')))
        .fontSize(11)
        .fontColor('#D4B06A')
        .letterSpacing(2)
        .margin({ top: 44 })

      Blank()

      Column({ space: 10 }) {
        Text(i18n.str($r('app.string.boot_002')))
          .fontSize(34)
          .fontWeight(FontWeight.Bold)
          .fontColor('#EAE0C8')
          .letterSpacing(4)

        Text(i18n.str($r('app.string.boot_003')))
          .fontSize(18)
          .fontWeight(FontWeight.Medium)
          .fontColor('#D4B06A')
          .letterSpacing(6)

        Image($r('app.media.startIcon'))
          .width(124)
          .height(124)
          .borderRadius(26)
          .margin({ top: 18, bottom: 18 })

        Text(i18n.str($r('app.string.boot_004')))
          .fontSize(14)
          .fontColor('#D4B06A')
          .letterSpacing(3)

        Progress({ value: this.progress, total: 100, type: ProgressType.Linear })
          .width('68%')
          .height(6)
          .color('#D4B06A')
          .backgroundColor('#2A2C32')
          .margin({ top: 6 })

        Text(i18n.format($r('app.string.boot_005'), this.progress))
          .fontSize(11)
          .fontColor('#9C9688')
          .margin({ top: 4 })
      }
      .alignItems(HorizontalAlign.Center)

      Blank()

      Text(i18n.str($r('app.string.boot_006')))
        .fontSize(10)
        .fontColor('#6E6A60')
        .margin({ bottom: 28 })
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#121316')
    .alignItems(HorizontalAlign.Center)
  }
}
