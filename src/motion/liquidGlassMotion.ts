/**
 * Physics constants & pure Reanimated UI-thread worklets ported directly from
 * `Kyant0/AndroidLiquidGlass`:
 *   - DampedDragAnimation.kt
 *   - InteractiveHighlight.kt
 *   - LiquidButton.kt
 *   - LiquidBottomTabs.kt
 *   - LiquidSlider.kt
 *   - LiquidToggle.kt
 *
 * Compose `spring(dampingRatio = ζ, stiffness = k)` converts to Reanimated
 * `withSpring({ stiffness: k, damping: 2 * ζ * sqrt(k), mass: 1 })`.
 * Every worklet function below is 100% self-contained with primitive defaults so
 * Hermes UI-thread closures never fail to capture external module objects.
 */

export const ALG_SPRINGS = {
  /** DampedDragAnimation.valueAnimationSpec: spring(1f, 1000f) */
  value: { stiffness: 1000, damping: 63.25, mass: 1 },
  /** DampedDragAnimation.pressProgressAnimationSpec: spring(1f, 1000f) */
  press: { stiffness: 1000, damping: 63.25, mass: 1 },
  /** InteractiveHighlight.pressProgressAnimationSpec: spring(0.5f, 300f) */
  highlight: { stiffness: 300, damping: 17.32, mass: 1 },
  /** DampedDragAnimation.velocityAnimationSpec: spring(0.5f, 300f) */
  velocity: { stiffness: 300, damping: 17.32, mass: 1 },
  /** DampedDragAnimation.scaleXAnimationSpec: spring(0.6f, 250f) */
  scaleX: { stiffness: 250, damping: 18.97, mass: 1 },
  /** DampedDragAnimation.scaleYAnimationSpec: spring(0.7f, 250f) */
  scaleY: { stiffness: 250, damping: 22.14, mass: 1 },
  /** LiquidBottomTabs panelOffset settle: spring(1f, 300f) */
  panel: { stiffness: 300, damping: 34.64, mass: 1 },
  /** Modal / sheet / dialog buoyant settle: spring(0.76f, 280f) */
  modal: { stiffness: 280, damping: 25.43, mass: 1 },
} as const;

export function algClamp(v: number, min: number, max: number): number {
  'worklet';
  return Math.max(min, Math.min(max, v));
}

/**
 * Exact hyperbolic tangent helper for worklets (Hermes worklet-safe).
 */
export function algTanh(x: number): number {
  'worklet';
  const clamped = Math.max(-10, Math.min(10, x));
  const e2x = Math.exp(2 * clamped);
  return (e2x - 1) / (e2x + 1);
}

/**
 * Port of `LiquidButton.kt` lines 68-86:
 * Interactive press expansion + hyperbolic drag follow + directional squash/stretch.
 */
export function algLiquidButtonTransform(
  pressProgress: number,
  offsetX: number,
  offsetY: number,
  width: number,
  height: number
): {
  translateX: number;
  translateY: number;
  scaleX: number;
  scaleY: number;
} {
  'worklet';
  const safeW = Math.max(width, 36);
  const safeH = Math.max(height, 36);
  const minDim = Math.min(safeW, safeH);
  const maxDim = Math.max(safeW, safeH);
  const boost = Math.min(0.06, 4 / safeH);
  const baseScale = 1 + boost * pressProgress;

  const tx = minDim * algTanh((0.05 * offsetX) / minDim);
  const ty = minDim * algTanh((0.05 * offsetY) / minDim);

  const angle = Math.atan2(offsetY, offsetX);
  const dragScaleX =
    boost *
    Math.abs((Math.cos(angle) * offsetX) / maxDim) *
    Math.min(safeW / safeH, 1);
  const dragScaleY =
    boost *
    Math.abs((Math.sin(angle) * offsetY) / maxDim) *
    Math.min(safeH / safeW, 1);

  return {
    translateX: tx,
    translateY: ty,
    scaleX: baseScale + dragScaleX,
    scaleY: baseScale + dragScaleY,
  };
}

/**
 * Port of `LiquidBottomTabs.kt` lines 90-94:
 * Subtle 4dp damped panel drag displacement following finger drag.
 */
export function algPanelOffset(rawOffset: number, containerWidth: number): number {
  'worklet';
  const safeW = Math.max(containerWidth, 120);
  const frac = Math.max(-1, Math.min(1, rawOffset / safeW));
  const absF = Math.abs(frac);
  // EaseOut approximation: 1 - (1 - t)^2
  const eased = 1 - (1 - absF) * (1 - absF);
  return 4 * (frac >= 0 ? 1 : -1) * eased;
}

/**
 * Velocity-driven asymmetric damped stretch (Kyant0 DampedDragAnimation):
 * Stretches horizontally along drag/swipe speed (`scaleX` springs at 0.6/250,
 * `scaleY` springs at 0.7/250) with soft volume preservation.
 */
export function algVelocityStretch(
  velocityPxPerSec: number,
  maxStretch = 0.14
): { scaleX: number; scaleY: number } {
  'worklet';
  const s = Math.min(Math.abs(velocityPxPerSec) / 2600, maxStretch);
  return {
    scaleX: 1 + s,
    scaleY: 1 / (1 + s * 0.72),
  };
}
