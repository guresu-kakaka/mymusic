import { Platform } from 'react-native';

export const AKColors = {
  bgDeep: '#0D0F12',
  bgPanel: '#15181E',
  bgSurface: '#1E232B',
  bgElevated: '#262C36',
  bgOverlay: 'rgba(13, 15, 18, 0.88)',

  textPrimary: '#F2F4F8',
  textSecondary: '#9AA4B2',
  textMuted: '#5B6573',
  textInverse: '#0D0F12',

  cyan: '#00B8F0',
  cyanBright: '#22BBFF',
  cyanDim: 'rgba(0, 184, 240, 0.16)',

  yellow: '#F5C400',
  orange: '#FF6B00',
  yellowDim: 'rgba(245, 196, 0, 0.16)',

  danger: '#E53935',
  dangerDim: 'rgba(229, 57, 53, 0.16)',

  success: '#2ECC71',
  successDim: 'rgba(46, 204, 113, 0.16)',

  border: 'rgba(255, 255, 255, 0.12)',
  borderStrong: 'rgba(255, 255, 255, 0.24)',
  gridLine: 'rgba(255, 255, 255, 0.04)',
} as const;

export const AKFonts = {
  mono: Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    default: 'monospace',
  }),
  sans: Platform.select({
    ios: 'System',
    android: 'sans-serif',
    default: 'System',
  }),
} as const;

export const AKSpacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const;

export function formatDurationMs(ms?: number | null): string {
  if (!ms || ms <= 0 || !Number.isFinite(ms)) {
    return '00:00';
  }
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0.0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)} GB`;
  }
  return `${mb.toFixed(1)} MB`;
}
