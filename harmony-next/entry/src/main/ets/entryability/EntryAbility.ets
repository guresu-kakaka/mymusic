import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { window } from '@kit.ArkUI';
import { StorageService } from '../store/StorageService';
import { AudioPlayerService } from '../service/AudioPlayerService';

export default class EntryAbility extends UIAbility {
  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    hilog.info(0x0000, 'OnkyoUnit01', 'EntryAbility onCreate');
    StorageService.getInstance().init(this.context);
    AudioPlayerService.getInstance().attachContext(this.context);
  }

  onDestroy(): void {
    hilog.info(0x0000, 'OnkyoUnit01', 'EntryAbility onDestroy');
    void AudioPlayerService.getInstance().release();
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', (err) => {
      if (err.code) {
        hilog.error(0x0000, 'OnkyoUnit01', 'Failed to load Index: %{public}s', JSON.stringify(err));
        return;
      }
      try {
        const mainWin = windowStage.getMainWindowSync();
        void mainWin.setWindowLayoutFullScreen(false);
        void mainWin.setWindowSystemBarProperties({
          statusBarColor: '#121316',
          statusBarContentColor: '#EAE4D3',
          navigationBarColor: '#121316',
          navigationBarContentColor: '#EAE4D3',
        });
      } catch {
        // Ignore system bar customization error on unsupported devices
      }
    });
  }
}
