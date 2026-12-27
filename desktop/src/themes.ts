import { ThemeId } from './types';

export interface DesktopTheme {
  id: ThemeId;
  isDark: boolean;
  decorKind: 'endfield' | 'clay' | 'hex' | 'eva';
  bgBase: string;
  bgGradient: [string, string, string];
  sidebarBg: string;
  surface: string;
  surfaceElevated: string;
  surfaceSoft: string;
  surfaceGlass: string;
  primary: string;
  primaryLight: string;
  primarySoft: string;
  primaryGradient: string;
  secondary: string;
  coral: string;
  coralSoft: string;
  success: string;
  successSoft: string;
  danger: string;
  dangerSoft: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textOnPrimary: string;
  border: string;
  borderStrong: string;
  radiusCard: number;
  radiusButton: number;
  radiusPill: number;
  playerBgGradient: [string, string, string];
  playerTextPrimary: string;
  playerTextSecondary: string;
  fontHeading: string;
  fontMono: string;
  previewSwatches: [string, string, string, string];
  effectsPalette: [string, string, string];
}

const SANS =
  '"Segoe UI", "PingFang SC", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif';
const SERIF = '"Noto Serif SC", "Songti SC", "Georgia", serif';
const MONO = '"JetBrains Mono", "Cascadia Code", "Consolas", monospace';

export const THEMES: Record<ThemeId, DesktopTheme> = {
  eva01: {
    id: 'eva01',
    isDark: true,
    decorKind: 'eva',
    bgBase: '#0C0E11',
    bgGradient: ['#121418', '#0F1115', '#0C0E11'],
    sidebarBg: 'rgba(18, 20, 24, 0.88)',
    surface: '#171A20',
    surfaceElevated: '#1D2027',
    surfaceSoft: '#1B1F27',
    surfaceGlass: 'rgba(23, 26, 32, 0.78)',
    primary: '#BEA26E',
    primaryLight: '#D4BC8B',
    primarySoft: 'rgba(190, 162, 110, 0.18)',
    primaryGradient: 'linear-gradient(135deg, #D4BC8B, #BEA26E, #8A734A)',
    secondary: '#942B2B',
    coral: '#C64343',
    coralSoft: 'rgba(176, 58, 58, 0.22)',
    success: '#78A878',
    successSoft: 'rgba(120, 168, 120, 0.18)',
    danger: '#D84E4E',
    dangerSoft: 'rgba(176, 58, 58, 0.22)',
    textPrimary: '#E8DAC0',
    textSecondary: '#A89470',
    textMuted: '#6E614B',
    textOnPrimary: '#0C0E11',
    border: 'rgba(138, 115, 74, 0.26)',
    borderStrong: 'rgba(190, 162, 110, 0.48)',
    radiusCard: 10,
    radiusButton: 8,
    radiusPill: 999,
    playerBgGradient: ['#191C24', '#121418', '#0A0B0E'],
    playerTextPrimary: '#E8DAC0',
    playerTextSecondary: '#BEA26E',
    fontHeading: SERIF,
    fontMono: MONO,
    previewSwatches: ['#0C0E11', '#171A20', '#BEA26E', '#942B2B'],
    effectsPalette: ['#BEA26E', '#942B2B', '#5A3D8A'],
  },

  lavender: {
    id: 'lavender',
    isDark: false,
    decorKind: 'clay',
    bgBase: '#F7F3FB',
    bgGradient: ['#F5EEFF', '#FAF7F5', '#F1E9FF'],
    sidebarBg: 'rgba(255, 255, 255, 0.72)',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    surfaceSoft: '#EFEAF8',
    surfaceGlass: 'rgba(255, 255, 255, 0.78)',
    primary: '#7D5CF6',
    primaryLight: '#B79DFF',
    primarySoft: 'rgba(125, 92, 246, 0.12)',
    primaryGradient: 'linear-gradient(135deg, #7A58F5, #A586FF, #CDB9FF)',
    secondary: '#5DD3B6',
    coral: '#FF7E79',
    coralSoft: 'rgba(255, 126, 121, 0.16)',
    success: '#42C7A2',
    successSoft: 'rgba(66, 199, 162, 0.16)',
    danger: '#F06464',
    dangerSoft: 'rgba(240, 100, 100, 0.14)',
    textPrimary: '#1F1A30',
    textSecondary: '#6F6887',
    textMuted: '#9B93B4',
    textOnPrimary: '#FFFFFF',
    border: 'rgba(125, 92, 246, 0.12)',
    borderStrong: 'rgba(125, 92, 246, 0.28)',
    radiusCard: 18,
    radiusButton: 12,
    radiusPill: 999,
    playerBgGradient: ['#3D2E78', '#261C52', '#171235'],
    playerTextPrimary: '#FFFFFF',
    playerTextSecondary: 'rgba(255, 255, 255, 0.76)',
    fontHeading: SANS,
    fontMono: MONO,
    previewSwatches: ['#F7F3FB', '#FFFFFF', '#7D5CF6', '#5DD3B6'],
    effectsPalette: ['#9F7BFF', '#5DD3B6', '#FF8FB1'],
  },

  ivoryGold: {
    id: 'ivoryGold',
    isDark: false,
    decorKind: 'hex',
    bgBase: '#FCFBF7',
    bgGradient: ['#FFFFFF', '#FCFBF7', '#F5EFE3'],
    sidebarBg: 'rgba(252, 249, 242, 0.84)',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFDF9',
    surfaceSoft: '#F5EFE3',
    surfaceGlass: 'rgba(255, 253, 249, 0.84)',
    primary: '#C29640',
    primaryLight: '#E3C376',
    primarySoft: 'rgba(194, 150, 64, 0.14)',
    primaryGradient: 'linear-gradient(135deg, #D7AF5A, #B88930, #E5C67B)',
    secondary: '#BA3A32',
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
    borderStrong: 'rgba(194, 150, 64, 0.45)',
    radiusCard: 14,
    radiusButton: 10,
    radiusPill: 999,
    playerBgGradient: ['#362A1B', '#211911', '#14100B'],
    playerTextPrimary: '#FDF7EA',
    playerTextSecondary: '#DFC081',
    fontHeading: SERIF,
    fontMono: MONO,
    previewSwatches: ['#FCFBF7', '#FFFFFF', '#C29640', '#BA3A32'],
    effectsPalette: ['#E5C67B', '#C29640', '#BA3A32'],
  },

  obsidianGold: {
    id: 'obsidianGold',
    isDark: true,
    decorKind: 'hex',
    bgBase: '#0A0A0C',
    bgGradient: ['#13110E', '#0A0A0C', '#060608'],
    sidebarBg: 'rgba(18, 17, 15, 0.90)',
    surface: '#151412',
    surfaceElevated: '#1D1B17',
    surfaceSoft: '#1E1C18',
    surfaceGlass: 'rgba(21, 20, 18, 0.80)',
    primary: '#D7AF5A',
    primaryLight: '#F0CF82',
    primarySoft: 'rgba(215, 175, 90, 0.16)',
    primaryGradient: 'linear-gradient(135deg, #E5BE6A, #BA8D36, #D9B15E)',
    secondary: '#D6453A',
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
    borderStrong: 'rgba(215, 175, 90, 0.38)',
    radiusCard: 14,
    radiusButton: 10,
    radiusPill: 999,
    playerBgGradient: ['#1A1610', '#0D0C0B', '#060608'],
    playerTextPrimary: '#F5EFE2',
    playerTextSecondary: '#D7AF5A',
    fontHeading: SERIF,
    fontMono: MONO,
    previewSwatches: ['#0A0A0C', '#1A1815', '#D7AF5A', '#D6453A'],
    effectsPalette: ['#F0CF82', '#D6453A', '#8B6B2E'],
  },

  endfieldLight: {
    id: 'endfieldLight',
    isDark: false,
    decorKind: 'endfield',
    bgBase: '#F4F4F2',
    bgGradient: ['#F4F4F2', '#F4F4F2', '#EAEAE6'],
    sidebarBg: 'rgba(255, 255, 255, 0.86)',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    surfaceSoft: '#E4E4E0',
    surfaceGlass: 'rgba(255, 255, 255, 0.82)',
    primary: '#FFFA00',
    primaryLight: '#FFF966',
    primarySoft: 'rgba(255, 250, 0, 0.42)',
    primaryGradient: 'linear-gradient(135deg, #FFFA00, #F2ED00)',
    secondary: '#161616',
    coral: '#161616',
    coralSoft: 'rgba(255, 250, 0, 0.36)',
    success: '#00A86B',
    successSoft: 'rgba(0, 255, 162, 0.24)',
    danger: '#C62828',
    dangerSoft: 'rgba(198, 40, 40, 0.14)',
    textPrimary: '#161616',
    textSecondary: '#5C5C5C',
    textMuted: '#7A7A76',
    textOnPrimary: '#161616',
    border: '#D6D6D2',
    borderStrong: '#161616',
    radiusCard: 0,
    radiusButton: 0,
    radiusPill: 0,
    playerBgGradient: ['#191919', '#141414', '#0F0F0F'],
    playerTextPrimary: '#EDEDED',
    playerTextSecondary: '#FFFA00',
    fontHeading: SANS,
    fontMono: MONO,
    previewSwatches: ['#F4F4F2', '#FFFFFF', '#161616', '#FFFA00'],
    effectsPalette: ['#FFFA00', '#00FFA2', '#EDEDED'],
  },

  endfieldDark: {
    id: 'endfieldDark',
    isDark: true,
    decorKind: 'endfield',
    bgBase: '#191919',
    bgGradient: ['#191919', '#171717', '#121212'],
    sidebarBg: 'rgba(25, 25, 25, 0.92)',
    surface: '#222222',
    surfaceElevated: '#262626',
    surfaceSoft: '#2E2E2E',
    surfaceGlass: 'rgba(34, 34, 34, 0.80)',
    primary: '#FFFA00',
    primaryLight: '#FFF966',
    primarySoft: 'rgba(255, 250, 0, 0.20)',
    primaryGradient: 'linear-gradient(135deg, #FFFA00, #E6E100)',
    secondary: '#EDEDED',
    coral: '#FFFA00',
    coralSoft: 'rgba(255, 250, 0, 0.18)',
    success: '#00FFA2',
    successSoft: 'rgba(0, 255, 162, 0.16)',
    danger: '#FF7066',
    dangerSoft: 'rgba(255, 112, 102, 0.16)',
    textPrimary: '#EDEDED',
    textSecondary: '#A3A3A3',
    textMuted: '#737373',
    textOnPrimary: '#161616',
    border: '#353535',
    borderStrong: '#EDEDED',
    radiusCard: 0,
    radiusButton: 0,
    radiusPill: 0,
    playerBgGradient: ['#191919', '#141414', '#0E0E0E'],
    playerTextPrimary: '#EDEDED',
    playerTextSecondary: '#FFFA00',
    fontHeading: SANS,
    fontMono: MONO,
    previewSwatches: ['#191919', '#222222', '#EDEDED', '#FFFA00'],
    effectsPalette: ['#FFFA00', '#00FFA2', '#38BDF8'],
  },
};

export const THEME_LIST: DesktopTheme[] = [
  THEMES.lavender,
  THEMES.eva01,
  THEMES.ivoryGold,
  THEMES.obsidianGold,
  THEMES.endfieldLight,
  THEMES.endfieldDark,
];

export function getTheme(id?: ThemeId): DesktopTheme {
  return (id && THEMES[id]) || THEMES.lavender;
}

export function applyThemeCssVars(
  theme: DesktopTheme,
  glassEnabled: boolean,
  glassTransparency: number
): void {
  const root = document.documentElement;
  const pct = Math.max(15, Math.min(88, glassTransparency));
  const alpha = glassEnabled ? Number((1 - pct / 100 * 0.72).toFixed(2)) : 0.98;
  const blurPx = glassEnabled ? Math.round(12 + (pct / 100) * 18) : 0;

  root.dataset.theme = theme.id;
  root.dataset.decor = theme.decorKind;
  root.style.setProperty('--bg-base', theme.bgBase);
  root.style.setProperty(
    '--bg-grad',
    `linear-gradient(145deg, ${theme.bgGradient[0]} 0%, ${theme.bgGradient[1]} 52%, ${theme.bgGradient[2]} 100%)`
  );
  root.style.setProperty('--sidebar-bg', theme.sidebarBg);
  root.style.setProperty('--surface', theme.surface);
  root.style.setProperty('--surface-elevated', theme.surfaceElevated);
  root.style.setProperty('--surface-soft', theme.surfaceSoft);
  root.style.setProperty('--surface-glass', theme.surfaceGlass);
  root.style.setProperty('--glass-alpha', String(alpha));
  root.style.setProperty('--glass-blur', `${blurPx}px`);
  root.style.setProperty('--primary', theme.primary);
  root.style.setProperty('--primary-light', theme.primaryLight);
  root.style.setProperty('--primary-soft', theme.primarySoft);
  root.style.setProperty('--primary-grad', theme.primaryGradient);
  root.style.setProperty('--secondary', theme.secondary);
  root.style.setProperty('--coral', theme.coral);
  root.style.setProperty('--coral-soft', theme.coralSoft);
  root.style.setProperty('--success', theme.success);
  root.style.setProperty('--success-soft', theme.successSoft);
  root.style.setProperty('--danger', theme.danger);
  root.style.setProperty('--danger-soft', theme.dangerSoft);
  root.style.setProperty('--text-primary', theme.textPrimary);
  root.style.setProperty('--text-secondary', theme.textSecondary);
  root.style.setProperty('--text-muted', theme.textMuted);
  root.style.setProperty('--text-on-primary', theme.textOnPrimary);
  root.style.setProperty('--border', theme.border);
  root.style.setProperty('--border-strong', theme.borderStrong);
  root.style.setProperty('--radius-card', `${theme.radiusCard}px`);
  root.style.setProperty('--radius-btn', `${theme.radiusButton}px`);
  root.style.setProperty('--radius-pill', `${theme.radiusPill}px`);
  root.style.setProperty('--font-heading', theme.fontHeading);
  root.style.setProperty('--font-mono', theme.fontMono);
  // Endfield Light uses acid yellow primary, so active text on primarySoft should stay dark
  root.style.setProperty(
    '--accent-text',
    theme.id === 'endfieldLight' ? '#161616' : theme.primary
  );
}

/**
 * Extracts a vivid accent color from album cover artwork on a tiny offscreen canvas.
 */
export async function extractCoverPalette(
  coverUrl: string | undefined,
  fallback: [string, string, string]
): Promise<[string, string, string]> {
  if (!coverUrl) return fallback;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(fallback), 3000);
    img.onload = () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(fallback);
        ctx.drawImage(img, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;
        let bestR = 125, bestG = 92, bestB = 246, bestSat = -1;
        let sumR = 0, sumG = 0, sumB = 0, cnt = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i], g = data[i + 1], b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const lum = (max + min) / 2;
          if (lum < 35 || lum > 235) continue;
          const sat = max === 0 ? 0 : (max - min) / max;
          sumR += r; sumG += g; sumB += b; cnt++;
          if (sat > bestSat) {
            bestSat = sat;
            bestR = r; bestG = g; bestB = b;
          }
        }
        if (cnt === 0) return resolve(fallback);
        const toHex = (r: number, g: number, b: number) =>
          '#' +
          [r, g, b]
            .map((v) => Math.max(40, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
            .join('');
        const c1 = toHex(bestR, bestG, bestB);
        const c2 = toHex(sumR / cnt, sumG / cnt, sumB / cnt);
        const c3 = toHex(
          (bestR * 0.5 + 120),
          (bestB * 0.6 + 80),
          (bestG * 0.5 + 140)
        );
        resolve([c1, c2, c3]);
      } catch {
        resolve(fallback);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(fallback);
    };
    img.src = coverUrl;
  });
}
