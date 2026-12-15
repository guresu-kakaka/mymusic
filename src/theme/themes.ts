import { Platform } from 'react-native';
import { ThemeId } from '@/types';
import { useAppStore } from '@/store/useAppStore';

export interface AppTheme {
  id: ThemeId;
  name: string;
  subtitle: string;
  isDark: boolean;
  statusBarStyle: 'light' | 'dark';
  decorKind: 'endfield' | 'clay' | 'hex' | 'eva';
  vinylStyle:
    | 'endfieldLight'
    | 'endfieldDark'
    | 'eva01'
    | 'lavender'
    | 'ivoryGold'
    | 'obsidianGold';

  // Core surface palette
  bgBase: string;
  bgGradient: [string, string, string];
  surface: string;
  surfaceElevated: string;
  surfaceSoft: string;
  surfaceGlass: string;

  // Brand & accents
  primary: string;
  primaryLight: string;
  primarySoft: string;
  primaryGradient: [string, string, string];
  secondary: string;
  secondarySoft: string;
  coral: string;
  coralSoft: string;
  success: string;
  successSoft: string;
  danger: string;
  dangerSoft: string;

  // Typography colors
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textOnPrimary: string;

  // Lines & elevation
  border: string;
  borderStrong: string;
  shadowColor: string;
  radiusCard: number;
  radiusButton: number;
  radiusPill: number;

  // Bottom persistent bar
  dockBg: string;
  dockBorder: string;
  dockActive: string;
  dockInactive: string;

  // Fullscreen Player palette
  playerBgGradient: [string, string, string];
  playerTextPrimary: string;
  playerTextSecondary: string;
  playerTextMuted: string;
  playerProgressTrack: string;
  playerProgressFill: string;
  playerProgressThumb: string;
  playerPlayBtnBg: string;
  playerPlayBtnIcon: string;
  playerDotActive: string;
  playerDotInactive: string;
  playerPillBg: string;
  playerControlIcon: string;

  // Font families
  fontHeading: string | undefined;
  fontDisplay: string | undefined;
  fontBody: string | undefined;
  fontMono: string | undefined;

  // Endfield industrial extras (signal fill vs trace line)
  signal?: string;
  onSignal?: string;
  trace?: string;
  commandBar?: string;
  commandBarText?: string;

  // Swatch preview for theme picker
  previewSwatches: [string, string, string, string];
}

const SANS = Platform.select({ ios: 'System', android: 'sans-serif', default: 'System' });
const SERIF = Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' });
const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });
const SAIRA = 'Saira';

export const THEMES: Record<ThemeId, AppTheme> = {
  endfieldLight: {
    id: 'endfieldLight',
    name: '终末地 · 纸墨',
    subtitle: '工业纸白 · 酸黄 #FFFA00 · 切角与等高线',
    isDark: false,
    statusBarStyle: 'dark',
    decorKind: 'endfield',
    vinylStyle: 'endfieldLight',

    bgBase: '#F4F4F2',
    bgGradient: ['#F4F4F2', '#F4F4F2', '#EFEFED'],
    surface: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    surfaceSoft: '#E4E4E0',
    surfaceGlass: 'rgba(255, 255, 255, 0.86)',

    primary: '#FFFA00',
    primaryLight: '#FFF966',
    primarySoft: 'rgba(255, 250, 0, 0.42)',
    primaryGradient: ['#FFFA00', '#F5F000', '#E8E300'],
    secondary: '#161616',
    secondarySoft: 'rgba(22, 22, 22, 0.08)',
    coral: '#161616',
    coralSoft: 'rgba(255, 250, 0, 0.35)',
    success: '#161616',
    successSoft: 'rgba(0, 255, 162, 0.24)',
    danger: '#B3261E',
    dangerSoft: 'rgba(179, 38, 30, 0.12)',

    textPrimary: '#161616',
    textSecondary: '#5C5C5C',
    textMuted: '#7A7A76',
    textOnPrimary: '#161616',

    border: '#D9D9D6',
    borderStrong: '#161616',
    shadowColor: '#161616',
    radiusCard: 0,
    radiusButton: 0,
    radiusPill: 0,

    dockBg: 'rgba(255, 255, 255, 0.92)',
    dockBorder: '#D9D9D6',
    dockActive: '#161616',
    dockInactive: '#5C5C5C',

    playerBgGradient: ['#F4F4F2', '#F4F4F2', '#EAEAE6'],
    playerTextPrimary: '#161616',
    playerTextSecondary: '#5C5C5C',
    playerTextMuted: '#7A7A76',
    playerProgressTrack: '#D9D9D6',
    playerProgressFill: '#161616',
    playerProgressThumb: '#FFFA00',
    playerPlayBtnBg: '#FFFA00',
    playerPlayBtnIcon: '#161616',
    playerDotActive: '#161616',
    playerDotInactive: '#C8C8C4',
    playerPillBg: '#E4E4E0',
    playerControlIcon: '#161616',

    fontHeading: SANS,
    fontDisplay: SAIRA,
    fontBody: SANS,
    fontMono: SAIRA,

    signal: '#FFFA00',
    onSignal: '#161616',
    trace: '#161616',
    commandBar: '#161616',
    commandBarText: '#EDEDED',

    previewSwatches: ['#F4F4F2', '#FFFFFF', '#161616', '#FFFA00'],
  },

  endfieldDark: {
    id: 'endfieldDark',
    name: '终末地 · 夜班',
    subtitle: '炭黑控制台 · 酸黄 #FFFA00 · 细线等高线',
    isDark: true,
    statusBarStyle: 'light',
    decorKind: 'endfield',
    vinylStyle: 'endfieldDark',

    bgBase: '#191919',
    bgGradient: ['#191919', '#191919', '#141414'],
    surface: '#222222',
    surfaceElevated: '#262626',
    surfaceSoft: '#2E2E2E',
    surfaceGlass: 'rgba(34, 34, 34, 0.88)',

    primary: '#FFFA00',
    primaryLight: '#FFF966',
    primarySoft: 'rgba(255, 250, 0, 0.22)',
    primaryGradient: ['#FFFA00', '#EAE500', '#D8D300'],
    secondary: '#EDEDED',
    secondarySoft: 'rgba(237, 237, 237, 0.12)',
    coral: '#FFFA00',
    coralSoft: 'rgba(255, 250, 0, 0.18)',
    success: '#00FFA2',
    successSoft: 'rgba(0, 255, 162, 0.16)',
    danger: '#FF8A7A',
    dangerSoft: 'rgba(255, 138, 122, 0.16)',

    textPrimary: '#EDEDED',
    textSecondary: '#A3A3A3',
    textMuted: '#737373',
    textOnPrimary: '#161616',

    border: '#353535',
    borderStrong: '#EDEDED',
    shadowColor: '#000000',
    radiusCard: 0,
    radiusButton: 0,
    radiusPill: 0,

    dockBg: 'rgba(25, 25, 25, 0.94)',
    dockBorder: '#353535',
    dockActive: '#FFFA00',
    dockInactive: '#A3A3A3',

    playerBgGradient: ['#191919', '#191919', '#121212'],
    playerTextPrimary: '#EDEDED',
    playerTextSecondary: '#A3A3A3',
    playerTextMuted: '#737373',
    playerProgressTrack: '#353535',
    playerProgressFill: '#FFFA00',
    playerProgressThumb: '#FFFA00',
    playerPlayBtnBg: '#FFFA00',
    playerPlayBtnIcon: '#161616',
    playerDotActive: '#FFFA00',
    playerDotInactive: '#454545',
    playerPillBg: '#2E2E2E',
    playerControlIcon: '#EDEDED',

    fontHeading: SANS,
    fontDisplay: SAIRA,
    fontBody: SANS,
    fontMono: SAIRA,

    signal: '#FFFA00',
    onSignal: '#161616',
    trace: '#FFFA00',
    commandBar: '#161616',
    commandBarText: '#EDEDED',

    previewSwatches: ['#191919', '#222222', '#EDEDED', '#FFFA00'],
  },

  eva01: {
    id: 'eva01',
    name: '初号机音响 · 〇一',
    subtitle: 'EVA 战术曜石 · 哑光古金绯红',
    isDark: true,
    statusBarStyle: 'light',
    decorKind: 'eva',
    vinylStyle: 'eva01',

    bgBase: '#0C0E11',
    bgGradient: ['#121418', '#0F1115', '#0C0E11'],
    surface: '#171A20',
    surfaceElevated: '#1D2027',
    surfaceSoft: '#1B1F27',
    surfaceGlass: 'rgba(23, 26, 32, 0.88)',

    primary: '#BEA26E',
    primaryLight: '#D4BC8B',
    primarySoft: 'rgba(190, 162, 110, 0.16)',
    primaryGradient: ['#D4BC8B', '#BEA26E', '#8A734A'],
    secondary: '#942B2B',
    secondarySoft: 'rgba(148, 43, 43, 0.22)',
    coral: '#B03A3A',
    coralSoft: 'rgba(176, 58, 58, 0.20)',
    success: '#78A878',
    successSoft: 'rgba(120, 168, 120, 0.18)',
    danger: '#B03A3A',
    dangerSoft: 'rgba(176, 58, 58, 0.20)',

    textPrimary: '#E8DAC0',
    textSecondary: '#A89470',
    textMuted: '#6E614B',
    textOnPrimary: '#0C0E11',

    border: 'rgba(138, 115, 74, 0.28)',
    borderStrong: 'rgba(190, 162, 110, 0.48)',
    shadowColor: '#000000',
    radiusCard: 10,
    radiusButton: 8,
    radiusPill: 999,

    dockBg: 'rgba(18, 20, 24, 0.96)',
    dockBorder: 'rgba(138, 115, 74, 0.30)',
    dockActive: '#D4BC8B',
    dockInactive: '#78684D',

    playerBgGradient: ['#171A20', '#121418', '#0C0E11'],
    playerTextPrimary: '#E8DAC0',
    playerTextSecondary: '#BEA26E',
    playerTextMuted: '#7E6B4B',
    playerProgressTrack: '#232730',
    playerProgressFill: '#942B2B',
    playerProgressThumb: '#D4BC8B',
    playerPlayBtnBg: '#BEA26E',
    playerPlayBtnIcon: '#0C0E11',
    playerDotActive: '#D4BC8B',
    playerDotInactive: 'rgba(138, 115, 74, 0.36)',
    playerPillBg: 'rgba(29, 32, 39, 0.78)',
    playerControlIcon: '#BEA26E',

    fontHeading: SERIF,
    fontDisplay: MONO,
    fontBody: SANS,
    fontMono: MONO,

    previewSwatches: ['#0C0E11', '#171A20', '#BEA26E', '#942B2B'],
  },

  lavender: {
    id: 'lavender',
    name: '柔雾薰衣草',
    subtitle: '轻盈 3D 粘土 · 奶油柔紫玻璃感',
    isDark: false,
    statusBarStyle: 'dark',
    decorKind: 'clay',
    vinylStyle: 'lavender',

    bgBase: '#F7F3FB',
    bgGradient: ['#F5EEFF', '#FAF7F5', '#F1E9FF'],
    surface: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    surfaceSoft: '#EFEAF8',
    surfaceGlass: 'rgba(255, 255, 255, 0.88)',

    primary: '#7D5CF6',
    primaryLight: '#B79DFF',
    primarySoft: 'rgba(125, 92, 246, 0.12)',
    primaryGradient: ['#7A58F5', '#A586FF', '#CDB9FF'],
    secondary: '#5DD3B6',
    secondarySoft: 'rgba(93, 211, 182, 0.18)',
    coral: '#FF7E79',
    coralSoft: 'rgba(255, 126, 121, 0.15)',
    success: '#42C7A2',
    successSoft: 'rgba(66, 199, 162, 0.16)',
    danger: '#F06464',
    dangerSoft: 'rgba(240, 100, 100, 0.14)',

    textPrimary: '#1F1A30',
    textSecondary: '#6F6887',
    textMuted: '#A199B8',
    textOnPrimary: '#FFFFFF',

    border: 'rgba(125, 92, 246, 0.10)',
    borderStrong: 'rgba(125, 92, 246, 0.22)',
    shadowColor: '#7B61D6',
    radiusCard: 24,
    radiusButton: 18,
    radiusPill: 999,

    dockBg: 'rgba(255, 255, 255, 0.96)',
    dockBorder: 'rgba(125, 92, 246, 0.12)',
    dockActive: '#7D5CF6',
    dockInactive: '#9B94B2',

    playerBgGradient: ['#B8A0FF', '#9279F4', '#7256E6'],
    playerTextPrimary: '#FFFFFF',
    playerTextSecondary: 'rgba(255, 255, 255, 0.84)',
    playerTextMuted: 'rgba(255, 255, 255, 0.56)',
    playerProgressTrack: 'rgba(255, 255, 255, 0.28)',
    playerProgressFill: '#FFFFFF',
    playerProgressThumb: '#FFFFFF',
    playerPlayBtnBg: '#FFFFFF',
    playerPlayBtnIcon: '#7657EA',
    playerDotActive: 'rgba(255, 255, 255, 0.94)',
    playerDotInactive: 'rgba(255, 255, 255, 0.36)',
    playerPillBg: 'rgba(255, 255, 255, 0.18)',
    playerControlIcon: '#FFFFFF',

    fontHeading: SANS,
    fontDisplay: SANS,
    fontBody: SANS,
    fontMono: MONO,

    previewSwatches: ['#F7F3FB', '#FFFFFF', '#7D5CF6', '#5DD3B6'],
  },

  ivoryGold: {
    id: 'ivoryGold',
    name: '象牙鎏金',
    subtitle: '象牙暖白 · 鎏金绯红精密几何',
    isDark: false,
    statusBarStyle: 'dark',
    decorKind: 'hex',
    vinylStyle: 'ivoryGold',

    bgBase: '#FCFBF7',
    bgGradient: ['#FFFFFF', '#FCFBF7', '#F5EFE3'],
    surface: '#FFFFFF',
    surfaceElevated: '#FFFDF9',
    surfaceSoft: '#F5EFE3',
    surfaceGlass: 'rgba(252, 251, 247, 0.94)',

    primary: '#C29640',
    primaryLight: '#E3C376',
    primarySoft: 'rgba(194, 150, 64, 0.13)',
    primaryGradient: ['#D7AF5A', '#B88930', '#E5C67B'],
    secondary: '#BA3A32',
    secondarySoft: 'rgba(186, 58, 50, 0.12)',
    coral: '#C63D34',
    coralSoft: 'rgba(198, 61, 52, 0.12)',
    success: '#4B9B6F',
    successSoft: 'rgba(75, 155, 111, 0.14)',
    danger: '#BA3A32',
    dangerSoft: 'rgba(186, 58, 50, 0.13)',

    textPrimary: '#1E1A16',
    textSecondary: '#706557',
    textMuted: '#A89B89',
    textOnPrimary: '#FFFFFF',

    border: 'rgba(194, 150, 64, 0.22)',
    borderStrong: 'rgba(194, 150, 64, 0.42)',
    shadowColor: '#9C7F44',
    radiusCard: 16,
    radiusButton: 14,
    radiusPill: 999,

    dockBg: 'rgba(255, 253, 249, 0.97)',
    dockBorder: 'rgba(194, 150, 64, 0.24)',
    dockActive: '#B83A32',
    dockInactive: '#9E9280',

    playerBgGradient: ['#FFFFFF', '#FCF9F2', '#F3EBD9'],
    playerTextPrimary: '#1E1A16',
    playerTextSecondary: '#726657',
    playerTextMuted: '#A69A87',
    playerProgressTrack: 'rgba(194, 150, 64, 0.22)',
    playerProgressFill: '#C23B32',
    playerProgressThumb: '#C29640',
    playerPlayBtnBg: '#C89E4A',
    playerPlayBtnIcon: '#FFFFFF',
    playerDotActive: 'rgba(194, 150, 64, 0.92)',
    playerDotInactive: 'rgba(155, 139, 114, 0.34)',
    playerPillBg: 'rgba(194, 150, 64, 0.11)',
    playerControlIcon: '#6E5A36',

    fontHeading: SERIF,
    fontDisplay: SERIF,
    fontBody: SANS,
    fontMono: MONO,

    previewSwatches: ['#FCFBF7', '#FFFFFF', '#C29640', '#BA3A32'],
  },

  obsidianGold: {
    id: 'obsidianGold',
    name: '暗夜鎏金',
    subtitle: '极夜黑底 · 鎏金绯红沉浸典藏',
    isDark: true,
    statusBarStyle: 'light',
    decorKind: 'hex',
    vinylStyle: 'obsidianGold',

    bgBase: '#0A0A0C',
    bgGradient: ['#13110E', '#0A0A0C', '#060608'],
    surface: '#151412',
    surfaceElevated: '#1D1B17',
    surfaceSoft: '#1E1C18',
    surfaceGlass: 'rgba(18, 17, 15, 0.94)',

    primary: '#D7AF5A',
    primaryLight: '#F0CF82',
    primarySoft: 'rgba(215, 175, 90, 0.16)',
    primaryGradient: ['#E5BE6A', '#BA8D36', '#D9B15E'],
    secondary: '#D6453A',
    secondarySoft: 'rgba(214, 69, 58, 0.16)',
    coral: '#E04D42',
    coralSoft: 'rgba(224, 77, 66, 0.16)',
    success: '#59C186',
    successSoft: 'rgba(89, 193, 134, 0.16)',
    danger: '#E04D42',
    dangerSoft: 'rgba(224, 77, 66, 0.16)',

    textPrimary: '#F5EFE2',
    textSecondary: '#A89D88',
    textMuted: '#6A6254',
    textOnPrimary: '#14110B',

    border: 'rgba(215, 175, 90, 0.18)',
    borderStrong: 'rgba(215, 175, 90, 0.36)',
    shadowColor: '#000000',
    radiusCard: 16,
    radiusButton: 14,
    radiusPill: 999,

    dockBg: 'rgba(18, 17, 15, 0.97)',
    dockBorder: 'rgba(215, 175, 90, 0.18)',
    dockActive: '#D7AF5A',
    dockInactive: '#756C5C',

    playerBgGradient: ['#1A1610', '#0D0C0B', '#070709'],
    playerTextPrimary: '#F5EFE2',
    playerTextSecondary: '#ADA18B',
    playerTextMuted: '#6C6455',
    playerProgressTrack: 'rgba(215, 175, 90, 0.20)',
    playerProgressFill: '#D6453A',
    playerProgressThumb: '#E4BC66',
    playerPlayBtnBg: '#D7AF5A',
    playerPlayBtnIcon: '#14110B',
    playerDotActive: 'rgba(235, 200, 118, 0.92)',
    playerDotInactive: 'rgba(195, 177, 140, 0.32)',
    playerPillBg: 'rgba(215, 175, 90, 0.12)',
    playerControlIcon: '#D7AF5A',

    fontHeading: SERIF,
    fontDisplay: SERIF,
    fontBody: SANS,
    fontMono: MONO,

    previewSwatches: ['#0A0A0C', '#1A1815', '#D7AF5A', '#D6453A'],
  },
};

export function isEndfieldTheme(theme: AppTheme): boolean {
  return theme.decorKind === 'endfield';
}

export const THEME_LIST: AppTheme[] = [
  THEMES.eva01,
  THEMES.lavender,
  THEMES.ivoryGold,
  THEMES.obsidianGold,
  THEMES.endfieldLight,
  THEMES.endfieldDark,
];

export function getTheme(id?: ThemeId): AppTheme {
  if (id && THEMES[id]) return THEMES[id];
  return THEMES.eva01;
}

export function useTheme(): AppTheme {
  const themeId = useAppStore((s) => s.settings.themeId);
  return getTheme(themeId);
}

export interface ThemeGlassPalette {
  blurTint: 'light' | 'dark' | 'default';
  intensity: number;
  /** Natural translucent fill over BlurView so text & icons stay crisp */
  capsuleBg: string;
  /** Subtle top-to-bottom liquid glass sheen inside capsules */
  capsuleSheen: [string, string];
  /** Specular outer border matching the theme palette */
  capsuleBorder: string;
  /** Top edge highlight line for glass depth */
  specularTop: string;
  /** Seamless 6-stop top header feather gradient (extends below header -> transparent) */
  topFade: [string, string, string, string, string, string];
  topFadeLocations: [number, number, number, number, number, number];
  /** Subtle bottom dock whisper gradient so album art shines brightly behind capsules */
  bottomFade: [string, string, string];
  bottomFadeLocations: [number, number, number];
}

function rgba(r: number, g: number, b: number, a: number): string {
  const clamped = Math.max(0, Math.min(1, Number(a.toFixed(3))));
  return `rgba(${r}, ${g}, ${b}, ${clamped})`;
}

export function getGlassPalette(
  theme: AppTheme,
  transparencyPercent = 62
): ThemeGlassPalette {
  const clampedPct = Math.max(10, Math.min(90, transparencyPercent));
  const t = clampedPct / 100; // higher = more transparent
  const solid = 1 - t;

  // Dark themes use tint='dark' + low dark fillAlpha so glass stays deep, clear & non-milky;
  // Light themes use tint='light' + airy translucent white/pastel fill matching Image 2.
  const darkFillAlpha = Math.max(0.14, Math.min(0.76, 0.10 + solid * 0.68));
  const lightFillAlpha = Math.max(0.14, Math.min(0.74, 0.10 + solid * 0.66));
  const topMax = Math.max(0.58, Math.min(0.96, 0.56 + solid * 0.40));
  const bottomMax = Math.max(0.14, Math.min(0.56, 0.12 + solid * 0.44));
  const intensity = Math.round(24 + solid * 28);

  const buildTopFade = (
    r: number,
    g: number,
    b: number
  ): [string, string, string, string, string, string] => [
    rgba(r, g, b, topMax),
    rgba(r, g, b, topMax * 0.85),
    rgba(r, g, b, topMax * 0.60),
    rgba(r, g, b, topMax * 0.32),
    rgba(r, g, b, topMax * 0.10),
    rgba(r, g, b, 0),
  ];

  const buildBottomFade = (
    r: number,
    g: number,
    b: number
  ): [string, string, string] => [
    rgba(r, g, b, 0),
    rgba(r, g, b, bottomMax * 0.34),
    rgba(r, g, b, bottomMax),
  ];

  const topFadeLocations: [number, number, number, number, number, number] = [
    0, 0.22, 0.45, 0.68, 0.86, 1,
  ];
  const bottomFadeLocations: [number, number, number] = [0, 0.54, 1];

  const lightSheen: [string, string] = [
    rgba(255, 255, 255, 0.28 + t * 0.14),
    rgba(255, 255, 255, 0.03),
  ];
  // Zero milky white haze on dark themes: clean obsidian glass refraction
  const darkSheen: [string, string] = [
    rgba(255, 255, 255, 0.03),
    rgba(0, 0, 0, 0.12),
  ];

  switch (theme.id) {
    case 'lavender':
      return {
        blurTint: 'light',
        intensity,
        capsuleBg: rgba(250, 247, 255, lightFillAlpha),
        capsuleSheen: lightSheen,
        capsuleBorder: rgba(125, 92, 246, 0.24),
        specularTop: rgba(255, 255, 255, 0.92),
        topFade: buildTopFade(244, 241, 252),
        topFadeLocations,
        bottomFade: buildBottomFade(244, 241, 252),
        bottomFadeLocations,
      };
    case 'ivoryGold':
      return {
        blurTint: 'light',
        intensity,
        capsuleBg: rgba(252, 249, 242, lightFillAlpha),
        capsuleSheen: lightSheen,
        capsuleBorder: rgba(194, 150, 64, 0.34),
        specularTop: rgba(255, 255, 255, 0.88),
        topFade: buildTopFade(252, 251, 247),
        topFadeLocations,
        bottomFade: buildBottomFade(252, 251, 247),
        bottomFadeLocations,
      };
    case 'endfieldLight':
      return {
        blurTint: 'light',
        intensity,
        capsuleBg: rgba(244, 245, 247, lightFillAlpha),
        capsuleSheen: lightSheen,
        capsuleBorder: rgba(22, 22, 22, 0.22),
        specularTop: rgba(255, 255, 255, 0.86),
        topFade: buildTopFade(236, 238, 239),
        topFadeLocations,
        bottomFade: buildBottomFade(236, 238, 239),
        bottomFadeLocations,
      };
    case 'endfieldDark':
      return {
        blurTint: 'dark',
        intensity,
        capsuleBg: rgba(18, 20, 24, darkFillAlpha),
        capsuleSheen: darkSheen,
        capsuleBorder: rgba(255, 250, 0, 0.28),
        specularTop: rgba(255, 250, 0, 0.14),
        topFade: buildTopFade(17, 18, 20),
        topFadeLocations,
        bottomFade: buildBottomFade(17, 18, 20),
        bottomFadeLocations,
      };
    case 'obsidianGold':
      return {
        blurTint: 'dark',
        intensity,
        capsuleBg: rgba(16, 15, 13, darkFillAlpha),
        capsuleSheen: darkSheen,
        capsuleBorder: rgba(215, 175, 90, 0.36),
        specularTop: rgba(240, 207, 130, 0.20),
        topFade: buildTopFade(10, 10, 12),
        topFadeLocations,
        bottomFade: buildBottomFade(10, 10, 12),
        bottomFadeLocations,
      };
    case 'eva01':
    default:
      return {
        blurTint: 'dark',
        intensity,
        capsuleBg: rgba(16, 18, 22, darkFillAlpha),
        capsuleSheen: darkSheen,
        capsuleBorder: rgba(190, 162, 110, 0.36),
        specularTop: rgba(212, 188, 139, 0.20),
        topFade: buildTopFade(12, 14, 17),
        topFadeLocations,
        bottomFade: buildBottomFade(12, 14, 17),
        bottomFadeLocations,
      };
  }
}

export function getCardShadow(theme: AppTheme) {
  if (theme.decorKind === 'endfield') {
    return {};
  }
  if (theme.id === 'lavender') {
    return {
      shadowColor: theme.shadowColor,
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.12,
      shadowRadius: 20,
      elevation: 4,
    };
  }
  if (theme.id === 'ivoryGold') {
    return {
      shadowColor: theme.shadowColor,
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.1,
      shadowRadius: 14,
      elevation: 3,
    };
  }
  return {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 4,
  };
}
