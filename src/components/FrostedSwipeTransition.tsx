import React, { useEffect } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { AppTheme } from '@/theme/themes';

interface FrostedSwipeVeilProps {
  /** Continuous pager position (0, 1, 2, ...). Rests at integer values. */
  progress: SharedValue<number>;
  theme: AppTheme;
}

/**
 * Apple Frosted / Liquid Glass swipe transition veil.
 * - Completely invisible (opacity = 0) when resting on a page.
 * - While swiping horizontally between pages, smoothly blooms a frosted blur veil
 *   with a sweeping specular glass refraction beam peaking at the midpoint (0.5).
 */
export const FrostedSwipeVeil: React.FC<FrostedSwipeVeilProps> = ({
  progress,
  theme,
}) => {
  const { width } = useWindowDimensions();

  const veilStyle = useAnimatedStyle(() => {
    const frac = progress.value - Math.floor(progress.value);
    // Smooth bell curve: 0 at integer pages, 1.0 at midpoint (0.5)
    const intensity = Math.sin(Math.max(0, Math.min(1, frac)) * Math.PI);
    return {
      opacity: intensity > 0.015 ? intensity * 0.92 : 0,
    };
  });

  const sheenStyle = useAnimatedStyle(() => {
    const frac = progress.value - Math.floor(progress.value);
    const intensity = Math.sin(Math.max(0, Math.min(1, frac)) * Math.PI);
    const sweepX = interpolate(frac, [0, 1], [width * 0.75, -width * 0.75]);
    return {
      opacity: intensity > 0.015 ? intensity * 0.85 : 0,
      transform: [{ translateX: sweepX }, { skewX: '-14deg' }],
    };
  }, [width]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* Dynamic Frosted Glass Blur Layer */}
      <Animated.View style={[StyleSheet.absoluteFill, veilStyle]}>
        <BlurView
          intensity={Platform.OS === 'ios' ? 48 : 34}
          tint={theme.isDark ? 'dark' : 'light'}
          experimentalBlurMethod={
            Platform.OS === 'android' ? 'dimezisBlurView' : undefined
          }
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={
            theme.isDark
              ? [
                  'rgba(255, 248, 234, 0.09)',
                  'rgba(18, 20, 26, 0.24)',
                  'rgba(255, 248, 234, 0.07)',
                ]
              : [
                  'rgba(255, 255, 255, 0.42)',
                  'rgba(246, 242, 255, 0.26)',
                  'rgba(255, 255, 255, 0.38)',
                ]
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      {/* Sweeping Specular Liquid-Glass Refraction Ribbon */}
      <Animated.View style={[styles.sheenRibbon, sheenStyle]}>
        <LinearGradient
          colors={
            theme.isDark
              ? [
                  'rgba(255, 255, 255, 0)',
                  'rgba(255, 246, 224, 0.16)',
                  'rgba(255, 255, 255, 0.28)',
                  'rgba(255, 246, 224, 0.12)',
                  'rgba(255, 255, 255, 0)',
                ]
              : [
                  'rgba(255, 255, 255, 0)',
                  'rgba(255, 255, 255, 0.38)',
                  'rgba(255, 255, 255, 0.65)',
                  'rgba(255, 255, 255, 0.32)',
                  'rgba(255, 255, 255, 0)',
                ]
          }
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  );
};

interface FrostedSwipePageProps {
  index: number;
  progress: SharedValue<number>;
  width: number;
  children: React.ReactNode;
}

/**
 * Wraps each page inside a horizontal pager to add subtle Apple-style depth scale
 * and gentle fade as it glides into/out of the frosted glass transition.
 */
export const FrostedSwipePage: React.FC<FrostedSwipePageProps> = ({
  index,
  progress,
  width,
  children,
}) => {
  const pageStyle = useAnimatedStyle(() => {
    const dist = Math.abs(progress.value - index);
    const scale = interpolate(dist, [0, 0.5, 1], [1, 0.962, 0.94], Extrapolation.CLAMP);
    const opacity = interpolate(dist, [0, 0.55, 1], [1, 0.72, 0.48], Extrapolation.CLAMP);
    return {
      opacity,
      transform: [{ scale }],
    };
  });

  return (
    <Animated.View style={[{ width, flex: 1 }, pageStyle]}>
      {children}
    </Animated.View>
  );
};

interface FrostedContentPulseProps {
  /** Changing this key triggers a smooth frosted-glass slide & bloom transition */
  transitionKey: string;
  direction?: number;
  theme: AppTheme;
  children: React.ReactNode;
}

/**
 * Triggered frosted-glass horizontal transition for non-paged view switches
 * (e.g. Podcast Bilingual / Original / Chinese mode switches & sub-filters).
 */
export const FrostedContentPulse: React.FC<FrostedContentPulseProps> = ({
  transitionKey,
  direction = 1,
  theme,
  children,
}) => {
  const frostOpacity = useSharedValue(0);
  const slideX = useSharedValue(0);
  const scaleVal = useSharedValue(1);
  const mountedRef = React.useRef(false);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    slideX.value = direction * 18;
    scaleVal.value = 0.975;
    slideX.value = withTiming(0, {
      duration: 280,
      easing: Easing.out(Easing.cubic),
    });
    scaleVal.value = withTiming(1, {
      duration: 280,
      easing: Easing.out(Easing.cubic),
    });
    frostOpacity.value = withSequence(
      withTiming(0.86, { duration: 110, easing: Easing.out(Easing.quad) }),
      withTiming(0, { duration: 240, easing: Easing.inOut(Easing.cubic) })
    );
  }, [transitionKey, direction, frostOpacity, slideX, scaleVal]);

  const contentAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: slideX.value }, { scale: scaleVal.value }],
  }));

  const overlayAnimStyle = useAnimatedStyle(() => ({
    opacity: frostOpacity.value,
  }));

  return (
    <View style={{ flex: 1, position: 'relative' }}>
      <Animated.View style={[{ flex: 1 }, contentAnimStyle]}>
        {children}
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, overlayAnimStyle]}
      >
        <BlurView
          intensity={Platform.OS === 'ios' ? 42 : 30}
          tint={theme.isDark ? 'dark' : 'light'}
          experimentalBlurMethod={
            Platform.OS === 'android' ? 'dimezisBlurView' : undefined
          }
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={
            theme.isDark
              ? ['rgba(255, 248, 232, 0.10)', 'rgba(18, 20, 26, 0.22)']
              : ['rgba(255, 255, 255, 0.45)', 'rgba(246, 242, 255, 0.28)']
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  sheenRibbon: {
    position: 'absolute',
    top: -40,
    bottom: -40,
    width: 150,
    alignSelf: 'center',
  },
});
