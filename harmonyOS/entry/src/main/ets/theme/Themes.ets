import { i18n } from '../service/I18n';
import { ThemeId, ThemePalette } from '../model/Types';

export const THEME_LIST: ThemePalette[] = [
  {
    id: 'eva01',
    name: i18n.str($r('app.string.theme_001')),
    subtitle: i18n.str($r('app.string.theme_002')),
    isDark: true,
    isEndfield: false,
    bgBase: '#121316',
    surface: '#1A1C21',
    surfaceSoft: '#22252C',
    surfaceElevated: '#1F2228',
    border: '#2E3139',
    borderStrong: '#4A4332',
    primary: '#D4B06A',
    primarySoft: '#2B261C',
    accent: '#C44536',
    textPrimary: '#F2EDE1',
    textSecondary: '#A8A399',
    textMuted: '#6F6C65',
    textOnPrimary: '#141310',
    success: '#58C48B',
    danger: '#E05A4E',
    radiusCard: 18,
    radiusPill: 999,
    swatches: ['#121316', '#D4B06A', '#C44536'],
  },
  {
    id: 'lavender',
    name: i18n.str($r('app.string.theme_003')),
    subtitle: i18n.str($r('app.string.theme_004')),
    isDark: false,
    isEndfield: false,
    bgBase: '#F4F1FC',
    surface: '#FFFFFF',
    surfaceSoft: '#EFEAFB',
    surfaceElevated: '#FFFFFF',
    border: '#E4DCF6',
    borderStrong: '#C8B8F2',
    primary: '#7D5CF6',
    primarySoft: '#EFEAFF',
    accent: '#FF7D8A',
    textPrimary: '#1F1B33',
    textSecondary: '#6A6385',
    textMuted: '#9992B3',
    textOnPrimary: '#FFFFFF',
    success: '#2FB380',
    danger: '#E55365',
    radiusCard: 22,
    radiusPill: 999,
    swatches: ['#F4F1FC', '#7D5CF6', '#FF7D8A'],
  },
  {
    id: 'ivoryGold',
    name: i18n.str($r('app.string.theme_005')),
    subtitle: i18n.str($r('app.string.theme_006')),
    isDark: false,
    isEndfield: false,
    bgBase: '#FAF7F0',
    surface: '#FFFFFF',
    surfaceSoft: '#F3EDE0',
    surfaceElevated: '#FFFFFF',
    border: '#E8DFCC',
    borderStrong: '#D4BE94',
    primary: '#B8893A',
    primarySoft: '#F7EEDB',
    accent: '#C96A4B',
    textPrimary: '#241E16',
    textSecondary: '#736857',
    textMuted: '#A19684',
    textOnPrimary: '#FFFFFF',
    success: '#3B9E70',
    danger: '#CF4F43',
    radiusCard: 20,
    radiusPill: 999,
    swatches: ['#FAF7F0', '#B8893A', '#C96A4B'],
  },
  {
    id: 'obsidianGold',
    name: i18n.str($r('app.string.theme_007')),
    subtitle: i18n.str($r('app.string.theme_008')),
    isDark: true,
    isEndfield: false,
    bgBase: '#0C0D10',
    surface: '#16181D',
    surfaceSoft: '#1F2229',
    surfaceElevated: '#1C1F26',
    border: '#2B2F38',
    borderStrong: '#5B4B2A',
    primary: '#E0B96B',
    primarySoft: '#2A2417',
    accent: '#D97B4A',
    textPrimary: '#F5F1E8',
    textSecondary: '#A4A198',
    textMuted: '#6D6B65',
    textOnPrimary: '#12100C',
    success: '#4EC287',
    danger: '#E35B52',
    radiusCard: 18,
    radiusPill: 999,
    swatches: ['#0C0D10', '#E0B96B', '#D97B4A'],
  },
  {
    id: 'endfieldLight',
    name: i18n.str($r('app.string.theme_009')),
    subtitle: i18n.str($r('app.string.theme_010')),
    isDark: false,
    isEndfield: true,
    bgBase: '#ECEEEF',
    surface: '#F7F8F9',
    surfaceSoft: '#E2E5E8',
    surfaceElevated: '#FFFFFF',
    border: '#C8CDD2',
    borderStrong: '#161616',
    primary: '#161616',
    primarySoft: '#FFFA00',
    accent: '#FFFA00',
    textPrimary: '#121314',
    textSecondary: '#4E5358',
    textMuted: '#7E848B',
    textOnPrimary: '#FFFA00',
    success: '#1D8F5A',
    danger: '#D6382E',
    radiusCard: 16,
    radiusPill: 999,
    swatches: ['#ECEEEF', '#FFFA00', '#161616'],
  },
  {
    id: 'endfieldDark',
    name: i18n.str($r('app.string.theme_011')),
    subtitle: i18n.str($r('app.string.theme_012')),
    isDark: true,
    isEndfield: true,
    bgBase: '#111214',
    surface: '#191B1E',
    surfaceSoft: '#22252A',
    surfaceElevated: '#1F2227',
    border: '#30343B',
    borderStrong: '#FFFA00',
    primary: '#FFFA00',
    primarySoft: '#2B2B14',
    accent: '#FFFA00',
    textPrimary: '#F3F5F7',
    textSecondary: '#9EA4AC',
    textMuted: '#6C727A',
    textOnPrimary: '#111214',
    success: '#4CD48B',
    danger: '#F05248',
    radiusCard: 16,
    radiusPill: 999,
    swatches: ['#111214', '#FFFA00', '#30343B'],
  },
];

export function getThemeById(id: ThemeId): ThemePalette {
  for (let i = 0; i < THEME_LIST.length; i++) {
    if (THEME_LIST[i].id === id) {
      return THEME_LIST[i];
    }
  }
  return THEME_LIST[0];
}

// 主题是否为深色。
export function isDarkTheme(id: ThemeId): boolean {
  return getThemeById(id).isDark;
}

// 计算实际生效的主题：
// 关闭跟随系统时用单一 themeId；开启时按系统深浅取 lightThemeId/darkThemeId。
export function effectiveThemeId(
  themeId: ThemeId,
  followSystem: boolean,
  systemDark: boolean,
  lightThemeId: ThemeId,
  darkThemeId: ThemeId
): ThemeId {
  if (!followSystem) {
    return themeId;
  }
  return systemDark ? darkThemeId : lightThemeId;
}
