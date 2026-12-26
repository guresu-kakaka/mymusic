export type AppVariant = 'phone' | 'tablet_hd';

/**
 * Compile-time variant selector:
 * - Default ('phone'): standard mobile app (com.prts.audioterminal, release tags v*)
 * - 'tablet_hd': dedicated Android Tablet HD app (com.prts.audioterminal.hd, release tags hd-v*)
 */
export const APP_VARIANT: AppVariant =
  process.env.EXPO_PUBLIC_APP_VARIANT === 'tablet_hd' ? 'tablet_hd' : 'phone';

export const IS_TABLET_HD = APP_VARIANT === 'tablet_hd';

export const APP_DISPLAY_NAME = IS_TABLET_HD
  ? '音響再生装置 〇一 HD'
  : '音響再生装置 〇一';

export const HD_APP_VERSION = '1.0.10';
