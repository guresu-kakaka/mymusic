import { display, window } from '@kit.ArkUI';

export const SAFE_TOP_KEY = 'safeTopVp';
export const SAFE_BOTTOM_KEY = 'safeBottomVp';
const FALLBACK_DENSITY = 3;

/**
 * HarmonyOS NEXT 沉浸式安全区服务。
 * 负责监听系统栏 / 挖孔 / 导航条的避让区变化，并以 vp 为单位写入 AppStorage，
 * 供页面顶栏与沉浸式底栏动态避让。
 */
export class WindowInsets {
  private static mainWin: window.Window | null = null;

  static attach(win: window.Window): void {
    WindowInsets.mainWin = win;
    WindowInsets.refresh(win);
    try {
      win.on('avoidAreaChange', () => {
        WindowInsets.refresh(win);
      });
    } catch {
      // Ignore avoidAreaChange registration errors
    }
  }

  static refresh(win: window.Window): void {
    try {
      const density = display.getDefaultDisplaySync().densityPixels || FALLBACK_DENSITY;
      const sysArea = win.getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM);
      let topPx = sysArea.topRect.height;
      let bottomPx = sysArea.bottomRect.height;

      try {
        const cutout = win.getWindowAvoidArea(window.AvoidAreaType.TYPE_CUTOUT);
        topPx = Math.max(topPx, cutout.topRect.height);
      } catch {
        // Cutout area may be unavailable
      }

      try {
        const indicator = win.getWindowAvoidArea(window.AvoidAreaType.TYPE_NAVIGATION_INDICATOR);
        bottomPx = Math.max(bottomPx, indicator.bottomRect.height);
      } catch {
        // Navigation indicator area may be unavailable
      }

      AppStorage.setOrCreate(SAFE_TOP_KEY, Math.round(topPx / density));
      AppStorage.setOrCreate(SAFE_BOTTOM_KEY, Math.round(bottomPx / density));
    } catch {
      // Keep previous values when querying avoid area fails
    }
  }

  /** 让状态栏 / 导航栏内容图标颜色跟随当前主题深浅色。 */
  static setBarContentColor(isDark: boolean): void {
    if (!WindowInsets.mainWin) {
      return;
    }
    const contentColor = isDark ? '#EAE4D3' : '#1F1B33';
    try {
      WindowInsets.mainWin.setWindowSystemBarProperties({
        statusBarColor: '#00000000',
        statusBarContentColor: contentColor,
        navigationBarColor: '#00000000',
        navigationBarContentColor: contentColor,
      });
    } catch {
      // Ignore system bar property errors
    }
  }
}
