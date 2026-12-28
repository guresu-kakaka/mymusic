import { AbilityConstant, Configuration, ConfigurationConstant, UIAbility, Want } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { window } from '@kit.ArkUI';
import { StorageService } from '../store/StorageService';
import { WindowInsets } from '../store/WindowInsets';
import { AudioPlayerService } from '../service/AudioPlayerService';
import { CacheService } from '../service/CacheService';
import { UpdateService } from '../service/UpdateService';

export default class EntryAbility extends UIAbility {
  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    hilog.info(0x0000, 'OnkyoUnit01', 'EntryAbility onCreate');
    StorageService.getInstance().init(this.context);
    AudioPlayerService.getInstance().attachContext(this.context);
    CacheService.getInstance().init(this.context);
    UpdateService.getInstance().init(this.context);
    // 初始系统深浅，供 Index 通过 @StorageProp 监听。
    AppStorage.setOrCreate(
      'systemDark',
      this.context.config?.colorMode === ConfigurationConstant.ColorMode.COLOR_MODE_DARK
    );
  }

  onConfigurationUpdate(newConfig: Configuration): void {
    const dark: boolean =
      newConfig.colorMode === ConfigurationConstant.ColorMode.COLOR_MODE_DARK;
    AppStorage.setOrCreate('systemDark', dark);
  }

  onDestroy(): void {
    hilog.info(0x0000, 'OnkyoUnit01', 'EntryAbility onDestroy');
    void AudioPlayerService.getInstance().release();
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    // 先开启沉浸式并把系统栏底色置为全透明，再加载页面，
    // 避免导航栏使用默认半透明黑 #66000000 在底部形成独立黑块。
    try {
      const mainWin = windowStage.getMainWindowSync();
      void mainWin.setWindowLayoutFullScreen(true);
      mainWin.setWindowBackgroundColor('#121316');
      mainWin.setWindowSystemBarProperties({
        statusBarColor: '#00000000',
        statusBarContentColor: '#EAE4D3',
        navigationBarColor: '#00000000',
        navigationBarContentColor: '#EAE4D3',
      });
    } catch {
      // Ignore system bar customization error on unsupported devices
    }

    windowStage.loadContent('pages/Index', (err) => {
      if (err.code) {
        hilog.error(0x0000, 'OnkyoUnit01', 'Failed to load Index: %{public}s', JSON.stringify(err));
        return;
      }
      // 页面加载完成、窗口完成布局后再读取避让区，避免初始值为 0 导致顶栏与状态栏重叠。
      try {
        WindowInsets.attach(windowStage.getMainWindowSync());
      } catch {
        // Ignore avoid area error
      }
    });
  }
}
