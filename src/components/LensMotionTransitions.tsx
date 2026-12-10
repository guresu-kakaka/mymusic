import React, { useEffect, useRef } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Extrapolation,
  interpolate,
  SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { AppTheme } from '@/theme/themes';
import {
  LENS_EASINGS,
  LENS_SPRINGS,
  LENS_TOKENS,
  lensClamp,
  lensJellyScale,
} from '@/motion/lensMotion';

interface LensSwipePageProps {
  index: number;
  /** Continuous pager position (0, 1, 2, ...). Rests at integer values. */
  progress: SharedValue<number>;
  width: number;
  theme: AppTheme;
  children: React.ReactNode;
}

/**
 * Lens (透镜) horizontal swipe page wrapper:
 * - Implements `jellyMatrix` area-preserving stretch along motion and compression
 *   perpendicular to motion (`along * across === 1`) driven by real swipe displacement
 *   and velocity (`jelly-physics.js`).
 * - Implements directional edge-lag (`bendX`) where trailing edges follow with spring lag.
 * - Upon settling onto a newly focused page, runs a single directional 1100ms optical
 *   rim flow beam (`optics.js` `flowDuration: 1100`) along the top edge and rests cleanly
 *   with zero idle jiggle and zero uniform white outline (`DESIGN.md`).
 */
export const LensSwipePage: React.FC<LensSwipePageProps> = ({
  index,
  progress,
  width,
  theme,
  children,
}) => {
  const velocityStretch = useSharedValue(0);
  const edgeBend = useSharedValue(0);
  const flowPos = useSharedValue(-1);
  const flowOpacity = useSharedValue(0);
  const wasFocused = useSharedValue(Math.round(progress.value) === index);
  const lastProgress = useSharedValue(progress.value);

  useAnimatedReaction(
    () => progress.value,
    (curr, prev) => {
      const prevVal = prev === null ? lastProgress.value : prev;
      lastProgress.value = curr;
      const delta = curr - prevVal;
      const dist = Math.abs(curr - index);

      if (dist < 1.05 && Math.abs(delta) > 0.0005) {
        // Approximate px/s at 60fps from per-event page progress delta
        const speedPx = Math.abs(delta) * width * 60;
        const targetStretch =
          Math.min(speedPx / 3600, 0.065) * LENS_TOKENS.elasticity;
        velocityStretch.value = withSpring(targetStretch, LENS_SPRINGS.stretch);

        // Directional trailing edge bend (clamped subtle lean along travel)
        const targetBend =
          lensClamp(-delta * width * 0.08, -10, 10) * LENS_TOKENS.elasticity;
        edgeBend.value = withSpring(targetBend, LENS_SPRINGS.bend);
      } else {
        velocityStretch.value = withSpring(0, LENS_SPRINGS.stretch);
        edgeBend.value = withSpring(0, LENS_SPRINGS.bend);
      }

      // Detect arrival on this page to fire Lens 1100ms directional optical flow
      const isSettledHere = Math.abs(curr - index) < 0.04;
      const leftThisPage = Math.abs(curr - index) > 0.45;
      if (leftThisPage && wasFocused.value) {
        wasFocused.value = false;
      } else if (isSettledHere && !wasFocused.value) {
        wasFocused.value = true;
        // Recoil stretch gently to 0 with Lens spring damping
        velocityStretch.value = withSpring(0, LENS_SPRINGS.stretch);
        edgeBend.value = withSpring(0, LENS_SPRINGS.bend);
        // Directional optical flow across the top edge (1100ms per tokens.optics.flowDuration)
        const fromRight = delta >= 0;
        flowPos.value = fromRight ? 0 : 1;
        flowPos.value = withTiming(fromRight ? 1 : 0, {
          duration: LENS_TOKENS.flowDuration,
          easing: LENS_EASINGS.flow,
        });
        flowOpacity.value = withSequence(
          withTiming(1, {
            duration: LENS_TOKENS.fast,
            easing: LENS_EASINGS.settle,
          }),
          withTiming(0, {
            duration: LENS_TOKENS.flowDuration - LENS_TOKENS.fast,
            easing: LENS_EASINGS.settle,
          })
        );
      }
    },
    [index, width]
  );

  const pageStyle = useAnimatedStyle(() => {
    const delta = progress.value - index;
    const dist = Math.min(1, Math.abs(delta));
    // Mid-swipe elastic pull + real velocity jelly stretch (area-preserving)
    const arcStretch = Math.sin(dist * Math.PI) * 0.022 * LENS_TOKENS.elasticity;
    const totalStretch = lensClamp(arcStretch + velocityStretch.value, -0.05, 0.075);
    const { scaleX, scaleY } = lensJellyScale(totalStretch, 'x', 1);

    // Subtle depth recession on outgoing/incoming pages without milky blur
    const depthScale = interpolate(dist, [0, 1], [1, 0.972], Extrapolation.CLAMP);
    const opacity = interpolate(dist, [0, 0.85, 1], [1, 0.9, 0.78], Extrapolation.CLAMP);

    return {
      opacity,
      transform: [
        { translateX: edgeBend.value },
        { scaleX: scaleX * depthScale },
        { scaleY: scaleY * depthScale },
      ],
    };
  });

  // Directional narrow optical rim flow (top edge only, avoiding full-ring white border)
  const flowBeamStyle = useAnimatedStyle(() => {
    const tx = interpolate(flowPos.value, [0, 1], [-width * 0.55, width * 0.55]);
    return {
      opacity: flowOpacity.value,
      transform: [{ translateX: tx }],
    };
  }, [width]);

  const opticalColor = theme.isDark
    ? theme.id === 'eva01'
      ? LENS_TOKENS.optics.gold
      : LENS_TOKENS.optics.light
    : theme.primary;

  return (
    <Animated.View style={[{ width, flex: 1, position: 'relative' }, pageStyle]}>
      {children}

      {/* Lens directional top-edge optical arrival beam (1100ms, thin & directional) */}
      <View pointerEvents="none" style={styles.topRimTrack}>
        <Animated.View style={[styles.topRimBeam, flowBeamStyle]}>
          <LinearGradient
            colors={[
              'rgba(255,255,255,0)',
              opticalColor,
              'rgba(255,255,255,0.92)',
              opticalColor,
              'rgba(255,255,255,0)',
            ]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      </View>
    </Animated.View>
  );
};

interface LensContentTransitionProps {
  /** Changing this key triggers a Lens jelly-spring + directional optical flow transition */
  transitionKey: string;
  direction?: number;
  theme: AppTheme;
  children: React.ReactNode;
}

/**
 * Lens (透镜) triggered content transition for segmented filter / bilingual mode switches:
 * - Translates with Lens `travel` spring (stiffness 260, damping 17).
 * - Applies area-preserving `jellyMatrix` stretch-and-compress impulse along X, recoiling
 *   with `stretch` spring (stiffness 230, damping 15).
 * - Fires a thin directional top-edge optical flow beam (1100ms per `tokens.optics.flowDuration`).
 */
export const LensContentTransition: React.FC<LensContentTransitionProps> = ({
  transitionKey,
  direction = 1,
  theme,
  children,
}) => {
  const { width } = useWindowDimensions();
  const translateX = useSharedValue(0);
  const stretch = useSharedValue(0);
  const contentOpacity = useSharedValue(1);
  const flowPos = useSharedValue(0);
  const flowOpacity = useSharedValue(0);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }

    const dir = direction >= 0 ? 1 : -1;
    // Initial impulse matching Lens `jelly.pulse` + directional entry
    translateX.value = dir * 18;
    stretch.value = 0.048 * LENS_TOKENS.elasticity;
    contentOpacity.value = 0.84;

    translateX.value = withSpring(0, LENS_SPRINGS.travel);
    stretch.value = withSpring(0, LENS_SPRINGS.stretch);
    contentOpacity.value = withTiming(1, {
      duration: LENS_TOKENS.settleDuration,
      easing: LENS_EASINGS.settle,
    });

    // Directional optical rim flow along top edge (1100ms)
    flowPos.value = dir > 0 ? 0 : 1;
    flowPos.value = withTiming(dir > 0 ? 1 : 0, {
      duration: LENS_TOKENS.flowDuration,
      easing: LENS_EASINGS.flow,
    });
    flowOpacity.value = withSequence(
      withTiming(0.9, { duration: LENS_TOKENS.fast, easing: LENS_EASINGS.settle }),
      withTiming(0, {
        duration: LENS_TOKENS.flowDuration - LENS_TOKENS.fast,
        easing: LENS_EASINGS.settle,
      })
    );
  }, [transitionKey, direction, translateX, stretch, contentOpacity, flowPos, flowOpacity]);

  const animStyle = useAnimatedStyle(() => {
    const { scaleX, scaleY } = lensJellyScale(stretch.value, 'x', 1);
    return {
      opacity: contentOpacity.value,
      transform: [{ translateX: translateX.value }, { scaleX }, { scaleY }],
    };
  });

  const beamStyle = useAnimatedStyle(() => {
    const tx = interpolate(flowPos.value, [0, 1], [-width * 0.5, width * 0.5]);
    return {
      opacity: flowOpacity.value,
      transform: [{ translateX: tx }],
    };
  }, [width]);

  const opticalColor = theme.isDark
    ? theme.id === 'eva01'
      ? LENS_TOKENS.optics.gold
      : LENS_TOKENS.optics.light
    : theme.primary;

  return (
    <View style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
      <Animated.View style={[{ flex: 1 }, animStyle]}>{children}</Animated.View>

      <View pointerEvents="none" style={styles.topRimTrack}>
        <Animated.View style={[styles.topRimBeam, beamStyle]}>
          <LinearGradient
            colors={[
              'rgba(255,255,255,0)',
              opticalColor,
              'rgba(255,255,255,0.9)',
              opticalColor,
              'rgba(255,255,255,0)',
            ]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  topRimTrack: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    overflow: 'hidden',
  },
  topRimBeam: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 140,
    alignSelf: 'center',
  },
});
