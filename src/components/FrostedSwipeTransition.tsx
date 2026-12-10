import React, { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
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
 * Apple iOS 26 Liquid Glass swipe optical layer:
 * - Zero milky/frosted blur veil; content stays crystal clear.
 * - While swiping between pages, a crystal-clear liquid glass prism ridge with
 *   subtle chromatic dispersion (cyan -> specular white -> lavender -> champagne)
 *   and a razor-sharp glass meniscus sweeps across the page seam.
 */
export const FrostedSwipeVeil: React.FC<FrostedSwipeVeilProps> = ({
  progress,
  theme,
}) => {
  const { width } = useWindowDimensions();

  // Chromatic liquid prism ridge riding the exact boundary between incoming & outgoing pages
  const seamPrismStyle = useAnimatedStyle(() => {
    const frac = progress.value - Math.floor(progress.value);
    const active = Math.sin(Math.max(0, Math.min(1, frac)) * Math.PI);
    // Boundary travels across screen from right edge (frac=0) to left edge (frac=1)
    const seamX = interpolate(frac, [0, 1], [width, 0]);
    const stretch = 1 + active * 0.35;
    return {
      opacity: active > 0.01 ? active : 0,
      transform: [{ translateX: seamX - 44 }, { scaleX: stretch }],
    };
  }, [width]);

  // Curved specular glass lens reflection gliding softly opposite the finger
  const causticGlintStyle = useAnimatedStyle(() => {
    const frac = progress.value - Math.floor(progress.value);
    const active = Math.sin(Math.max(0, Math.min(1, frac)) * Math.PI);
    const glintX = interpolate(frac, [0, 1], [width * 0.48, -width * 0.48]);
    return {
      opacity: active > 0.01 ? active * (theme.isDark ? 0.58 : 0.72) : 0,
      transform: [{ translateX: glintX }, { skewX: '-18deg' }],
    };
  }, [width, theme.isDark]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* 1. Liquid Glass Seam Prism (tracks exact boundary between the two pages) */}
      <Animated.View style={[styles.seamPrismWrap, seamPrismStyle]}>
        <LinearGradient
          colors={
            theme.isDark
              ? [
                  'rgba(120, 224, 255, 0.0)',
                  'rgba(130, 226, 255, 0.20)',
                  'rgba(255, 255, 255, 0.46)',
                  'rgba(220, 185, 255, 0.22)',
                  'rgba(255, 218, 158, 0.16)',
                  'rgba(255, 218, 158, 0.0)',
                ]
              : [
                  'rgba(135, 222, 255, 0.0)',
                  'rgba(135, 222, 255, 0.28)',
                  'rgba(255, 255, 255, 0.85)',
                  'rgba(205, 175, 255, 0.30)',
                  'rgba(255, 200, 185, 0.22)',
                  'rgba(255, 200, 185, 0.0)',
                ]
          }
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
        {/* Razor-thin crystal specular core line */}
        <View
          style={[
            styles.crystalCoreLine,
            {
              backgroundColor: theme.isDark
                ? 'rgba(255, 255, 255, 0.52)'
                : 'rgba(255, 255, 255, 0.92)',
            },
          ]}
        />
      </Animated.View>

      {/* 2. Sweeping Clear Caustic Light Glint (no opaque fog) */}
      <Animated.View style={[styles.causticRibbon, causticGlintStyle]}>
        <LinearGradient
          colors={
            theme.isDark
              ? [
                  'rgba(255, 255, 255, 0)',
                  'rgba(175, 232, 255, 0.08)',
                  'rgba(255, 255, 255, 0.22)',
                  'rgba(235, 208, 155, 0.10)',
                  'rgba(255, 255, 255, 0)',
                ]
              : [
                  'rgba(255, 255, 255, 0)',
                  'rgba(170, 225, 255, 0.16)',
                  'rgba(255, 255, 255, 0.52)',
                  'rgba(218, 195, 255, 0.18)',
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
 * Apple Liquid Glass page surface-tension wrapper:
 * - At rest: flat full-bleed crystal clear page (borderRadius=0, scale=1).
 * - While swiping: page morphs with liquid surface tension (subtle elastic
 *   scaleX/scaleY squash-and-stretch, floating rounded glass corners, and a
 *   crisp specular liquid rim highlight around the page edge).
 */
export const FrostedSwipePage: React.FC<FrostedSwipePageProps> = ({
  index,
  progress,
  width,
  children,
}) => {
  const pageStyle = useAnimatedStyle(() => {
    const delta = progress.value - index;
    const dist = Math.min(1, Math.abs(delta));
    // Liquid droplet surface tension: gently contracts & rounds corners mid-swipe
    const scaleX = interpolate(dist, [0, 0.5, 1], [1, 0.968, 0.945], Extrapolation.CLAMP);
    const scaleY = interpolate(dist, [0, 0.5, 1], [1, 0.986, 0.965], Extrapolation.CLAMP);
    const borderRadius = interpolate(dist, [0, 0.18, 0.5, 1], [0, 18, 28, 24], Extrapolation.CLAMP);
    const opacity = interpolate(dist, [0, 0.75, 1], [1, 0.92, 0.82], Extrapolation.CLAMP);
    return {
      opacity,
      borderRadius,
      overflow: 'hidden',
      transform: [{ scaleX }, { scaleY }],
    };
  });

  // Specular crystalline rim border that illuminates ONLY while the page is gliding
  const rimStyle = useAnimatedStyle(() => {
    const dist = Math.min(1, Math.abs(progress.value - index));
    const rimOpacity = interpolate(dist, [0, 0.12, 0.5, 1], [0, 0.85, 1, 0.45], Extrapolation.CLAMP);
    const borderRadius = interpolate(dist, [0, 0.18, 0.5, 1], [0, 18, 28, 24], Extrapolation.CLAMP);
    return {
      opacity: rimOpacity,
      borderRadius,
    };
  });

  return (
    <Animated.View style={[{ width, flex: 1, position: 'relative' }, pageStyle]}>
      {children}

      {/* Liquid Glass Specular Rim Highlight (only visible mid-swipe) */}
      <Animated.View pointerEvents="none" style={[styles.liquidRim, rimStyle]}>
        <LinearGradient
          colors={[
            'rgba(255, 255, 255, 0.42)',
            'rgba(155, 232, 255, 0.12)',
            'rgba(255, 255, 255, 0.0)',
            'rgba(215, 185, 255, 0.14)',
            'rgba(255, 255, 255, 0.28)',
          ]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.liquidRimTopSheen}
        />
      </Animated.View>
    </Animated.View>
  );
};

interface FrostedContentPulseProps {
  /** Changing this key triggers a crystal-clear Liquid Glass refraction sweep */
  transitionKey: string;
  direction?: number;
  theme: AppTheme;
  children: React.ReactNode;
}

/**
 * Triggered Apple Liquid Glass horizontal refraction transition for segmented switches
 * (e.g. Podcast Bilingual / Original / Chinese mode & Podcast sub-filters).
 * Zero milky fog: uses elastic liquid glide + clear chromatic glass light sweep.
 */
export const FrostedContentPulse: React.FC<FrostedContentPulseProps> = ({
  transitionKey,
  direction = 1,
  theme,
  children,
}) => {
  const { width } = useWindowDimensions();
  const sweepProgress = useSharedValue(0);
  const sweepOpacity = useSharedValue(0);
  const slideX = useSharedValue(0);
  const scaleX = useSharedValue(1);
  const scaleY = useSharedValue(1);
  const mountedRef = React.useRef(false);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    slideX.value = direction * 22;
    scaleX.value = 0.975;
    scaleY.value = 1.012;
    slideX.value = withTiming(0, {
      duration: 300,
      easing: Easing.out(Easing.cubic),
    });
    scaleX.value = withTiming(1, {
      duration: 320,
      easing: Easing.out(Easing.back(1.25)),
    });
    scaleY.value = withTiming(1, {
      duration: 320,
      easing: Easing.out(Easing.cubic),
    });

    sweepProgress.value = direction >= 0 ? 0 : 1;
    sweepProgress.value = withTiming(direction >= 0 ? 1 : 0, {
      duration: 360,
      easing: Easing.inOut(Easing.cubic),
    });
    sweepOpacity.value = withSequence(
      withTiming(1, { duration: 90, easing: Easing.out(Easing.quad) }),
      withTiming(0, { duration: 270, easing: Easing.in(Easing.cubic) })
    );
  }, [transitionKey, direction, sweepProgress, sweepOpacity, slideX, scaleX, scaleY]);

  const contentAnimStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: slideX.value },
      { scaleX: scaleX.value },
      { scaleY: scaleY.value },
    ],
  }));

  const sweepRibbonStyle = useAnimatedStyle(() => {
    const tx = interpolate(sweepProgress.value, [0, 1], [-width * 0.65, width * 0.65]);
    return {
      opacity: sweepOpacity.value,
      transform: [{ translateX: tx }, { skewX: '-16deg' }],
    };
  }, [width]);

  return (
    <View style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
      <Animated.View style={[{ flex: 1 }, contentAnimStyle]}>
        {children}
      </Animated.View>

      {/* Crystal-clear chromatic liquid light sweep (zero fog) */}
      <Animated.View
        pointerEvents="none"
        style={[styles.pulseSweepRibbon, sweepRibbonStyle]}
      >
        <LinearGradient
          colors={
            theme.isDark
              ? [
                  'rgba(255, 255, 255, 0)',
                  'rgba(130, 226, 255, 0.16)',
                  'rgba(255, 255, 255, 0.36)',
                  'rgba(218, 188, 255, 0.18)',
                  'rgba(255, 255, 255, 0)',
                ]
              : [
                  'rgba(255, 255, 255, 0)',
                  'rgba(130, 224, 255, 0.24)',
                  'rgba(255, 255, 255, 0.72)',
                  'rgba(210, 180, 255, 0.24)',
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

const styles = StyleSheet.create({
  seamPrismWrap: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: 88,
    alignItems: 'center',
    justifyContent: 'center',
  },
  crystalCoreLine: {
    width: 1.5,
    height: '100%',
  },
  causticRibbon: {
    position: 'absolute',
    top: -30,
    bottom: -30,
    width: 120,
    alignSelf: 'center',
  },
  liquidRim: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 1.25,
    borderColor: 'rgba(255, 255, 255, 0.42)',
    overflow: 'hidden',
  },
  liquidRimTopSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 44,
  },
  pulseSweepRibbon: {
    position: 'absolute',
    top: -20,
    bottom: -20,
    width: 110,
    alignSelf: 'center',
  },
});
