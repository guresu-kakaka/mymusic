import { Easing } from 'react-native-reanimated';

/**
 * Motion tokens & physical spring parameters ported directly from
 * `ruiqichenbiec/design-systems` — System 01: Lens (透镜)
 * Source references:
 *   - lens/lab/design-system/tokens.json
 *   - lens/lab/design-system/internal/jelly-physics.js
 *   - lens/lab/design-system/internal/jelly.js
 *   - lens/lab/design-system/internal/optical-motion.js
 *   - lens/lab/design-system/internal/optics.js
 */
export const LENS_TOKENS = {
  elasticity: 0.7,
  fast: 160,
  normal: 240,
  settleDuration: 280,
  feedback: 520,
  flowDuration: 1100,
  optics: {
    gold: '#e2b54e',
    green: '#52bb83',
    light: '#90e8fa',
  },
} as const;

export const LENS_SPRINGS = {
  /** Released travel / snap to target (jelly.js: stiffness 260, damping 17) */
  travel: {
    stiffness: 260,
    damping: 17,
    mass: 1,
  },
  /** Held / active finger tracking (jelly.js: stiffness 260, damping 22) */
  held: {
    stiffness: 260,
    damping: 22,
    mass: 1,
  },
  /** Modal / fullscreen sheet settle (slightly higher damping to prevent bottom gap) */
  sheet: {
    stiffness: 260,
    damping: 21,
    mass: 1,
  },
  /** Press / lift elevation spring (jelly.js: stiffness 310, damping 18) */
  press: {
    stiffness: 310,
    damping: 18,
    mass: 1,
  },
  /** Area-preserving jelly stretch spring (jelly.js: stiffness 230, damping 15) */
  stretch: {
    stiffness: 230,
    damping: 15,
    mass: 1,
  },
  /** Directional edge-lag bend spring (jelly.js: stiffness 190, damping 14) */
  bend: {
    stiffness: 190,
    damping: 14,
    mass: 1,
  },
  /** Toggle rail spring (jelly.js: stiffness 260, damping 26) */
  toggle: {
    stiffness: 260,
    damping: 26,
    mass: 1,
  },
} as const;

export const LENS_EASINGS = {
  /** tokens.json motion.spring: cubic-bezier(.2,.9,.25,1.22) */
  spring: Easing.bezier(0.2, 0.9, 0.25, 1.22),
  /** optics.js sampleOpticalTransition: 1 - (1 - t)^3 */
  settle: Easing.out(Easing.cubic),
  /** Clean optical exit */
  exit: Easing.in(Easing.cubic),
  /** Optical beam flow sweep */
  flow: Easing.out(Easing.quad),
} as const;

/** Clamp helper usable inside Reanimated UI worklets. */
export function lensClamp(value: number, min: number, max: number): number {
  'worklet';
  return Math.max(min, Math.min(max, value));
}

/**
 * Port of `jellyMatrix` from `jelly-physics.js` for axis-aligned transforms:
 * Stretches along the axis of motion and compresses across it, preserving area
 * (`along * across === 1`) apart from the uniform press `lift`.
 */
export function lensJellyScale(
  stretch: number,
  axis: 'x' | 'y' = 'x',
  lift = 1
): { scaleX: number; scaleY: number } {
  'worklet';
  const clamped = lensClamp(stretch, -0.2, 0.34);
  const along = 1 + clamped;
  const across = 1 / along;
  if (axis === 'x') {
    return {
      scaleX: along * lift,
      scaleY: across * lift,
    };
  }
  return {
    scaleX: across * lift,
    scaleY: along * lift,
  };
}

/**
 * Port of `OpticalDragMotion.step` stretch target mapping:
 * `Math.min(speed / 2400, 0.25) * elasticity`
 */
export function lensStretchFromSpeed(
  speedPxPerSec: number,
  elasticity: number = LENS_TOKENS.elasticity,
  maxStretch = 0.25
): number {
  'worklet';
  return Math.min(Math.abs(speedPxPerSec) / 2400, maxStretch) * elasticity;
}

/**
 * Port of `togglePose` / lift elevation from `jelly.js`:
 * `lift = 1 + clamp(pressure, 0, 1.16) * elasticity * 0.035`
 */
export function lensLiftFromPressure(
  pressure: number,
  elasticity: number = LENS_TOKENS.elasticity
): number {
  'worklet';
  const clamped = lensClamp(pressure, 0, 1.16);
  return 1 + clamped * elasticity * 0.035;
}
