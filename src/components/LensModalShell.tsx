import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  ViewStyle,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { AppTheme } from '@/theme/themes';
import {
  LENS_SPRINGS,
  LENS_TOKENS,
  lensJellyScale,
} from '@/motion/lensMotion';

export type LensModalVariant = 'dialog' | 'sheet' | 'fullscreen';

interface LensModalShellProps {
  visible: boolean;
  onClose: () => void;
  variant: LensModalVariant;
  theme: AppTheme;
  /** If true, renders inline overlay without native RN Modal (e.g. inside FullPlayerModal) */
  inline?: boolean;
  backdropColor?: string;
  contentStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * Lens (透镜) animated modal / sheet / fullscreen shell:
 * - Replaces React Native's default rigid `slide`/`fade` transitions with Lens
 *   physical springs (`stiffness 260, damping 21`), area-preserving `jellyMatrix`
 *   entry stretch recoil (`stiffness 230, damping 15`), and a directional 1100ms
 *   top-edge optical arrival beam (`tokens.optics.flowDuration`).
 * - Handles graceful exit animation before unmounting so dismissing never snaps abruptly.
 */
export const LensModalShell: React.FC<LensModalShellProps> = ({
  visible,
  onClose,
  variant,
  theme,
  inline = false,
  backdropColor,
  contentStyle,
  children,
}) => {
  const { width, height } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);

  const progress = useSharedValue(visible ? 1 : 0);
  const jellyStretch = useSharedValue(0);
  const flowPos = useSharedValue(0);
  const flowOpacity = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      progress.value = 0;
      jellyStretch.value = variant === 'dialog' ? -0.045 : 0.045;

      progress.value = withSpring(1, LENS_SPRINGS.sheet);
      jellyStretch.value = withSpring(0, LENS_SPRINGS.stretch);

      // Directional Lens arrival light sweep along upper edge (1100ms)
      flowPos.value = 0;
      flowPos.value = withTiming(1, {
        duration: LENS_TOKENS.flowDuration,
        easing: Easing.out(Easing.quad),
      });
      flowOpacity.value = withSequence(
        withTiming(0.88, {
          duration: LENS_TOKENS.fast,
          easing: Easing.out(Easing.cubic),
        }),
        withTiming(0, {
          duration: LENS_TOKENS.flowDuration - LENS_TOKENS.fast,
          easing: Easing.out(Easing.cubic),
        })
      );
    } else if (mounted) {
      jellyStretch.value = withTiming(variant === 'dialog' ? -0.025 : 0.03, {
        duration: LENS_TOKENS.fast,
        easing: Easing.in(Easing.cubic),
      });
      progress.value = withTiming(
        0,
        {
          duration: variant === 'fullscreen' ? LENS_TOKENS.normal : 200,
          easing: Easing.in(Easing.cubic),
        },
        (finished) => {
          if (finished) {
            runOnJS(setMounted)(false);
          }
        }
      );
    }
  }, [visible, mounted, variant, progress, jellyStretch, flowPos, flowOpacity]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  const containerStyle = useAnimatedStyle(() => {
    const p = progress.value;
    if (variant === 'dialog') {
      const baseScale = interpolate(p, [0, 1], [0.91, 1]);
      const { scaleX, scaleY } = lensJellyScale(jellyStretch.value, 'y', baseScale);
      const ty = interpolate(p, [0, 1], [18, 0]);
      return {
        opacity: interpolate(p, [0, 0.35, 1], [0, 0.9, 1]),
        transform: [{ translateY: ty }, { scaleX }, { scaleY }],
      };
    }

    if (variant === 'sheet') {
      const ty = interpolate(p, [0, 1], [Math.min(height * 0.65, 420), 0]);
      const { scaleX, scaleY } = lensJellyScale(jellyStretch.value, 'y', 1);
      return {
        opacity: interpolate(p, [0, 0.25, 1], [0.4, 1, 1]),
        transform: [{ translateY: ty }, { scaleX }, { scaleY }],
      };
    }

    // fullscreen (FullPlayerModal)
    const ty = interpolate(p, [0, 1], [height * 0.22, 0]);
    const baseScale = interpolate(p, [0, 1], [0.955, 1]);
    const { scaleX, scaleY } = lensJellyScale(jellyStretch.value * 0.6, 'y', baseScale);
    const radius = interpolate(p, [0, 0.85, 1], [28, 12, 0]);
    return {
      opacity: interpolate(p, [0, 0.3, 1], [0, 0.96, 1]),
      borderRadius: radius,
      overflow: 'hidden',
      transform: [{ translateY: ty }, { scaleX }, { scaleY }],
    };
  }, [variant, height]);

  const flowStyle = useAnimatedStyle(() => {
    const tx = interpolate(flowPos.value, [0, 1], [-width * 0.55, width * 0.55]);
    return {
      opacity: flowOpacity.value,
      transform: [{ translateX: tx }],
    };
  }, [width]);

  if (!mounted) return null;

  const opticalColor = theme.isDark
    ? theme.id === 'eva01'
      ? LENS_TOKENS.optics.gold
      : LENS_TOKENS.optics.light
    : theme.primary;

  const resolvedBackdrop =
    backdropColor ??
    (variant === 'fullscreen'
      ? 'rgba(8, 8, 12, 0.62)'
      : 'rgba(12, 12, 20, 0.52)');

  const body = (
    <View
      style={[
        inline ? StyleSheet.absoluteFillObject : styles.fullOverlay,
        variant === 'dialog' && styles.dialogAlign,
        variant === 'sheet' && styles.sheetAlign,
        inline && styles.inlineZ,
      ]}
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFillObject,
          { backgroundColor: resolvedBackdrop },
          backdropStyle,
        ]}
      >
        {variant !== 'fullscreen' ? (
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        ) : null}
      </Animated.View>

      <Animated.View
        style={[
          variant === 'fullscreen' ? styles.fullscreenContainer : undefined,
          variant === 'dialog' ? styles.dialogContainer : undefined,
          variant === 'sheet' ? styles.sheetContainer : undefined,
          contentStyle,
          containerStyle,
        ]}
      >
        {children}

        {/* Directional thin Lens optical arrival rim beam */}
        <View pointerEvents="none" style={styles.rimTrack}>
          <Animated.View style={[styles.rimBeam, flowStyle]}>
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
      </Animated.View>
    </View>
  );

  if (inline) {
    return body;
  }

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent={variant === 'fullscreen'}
      onRequestClose={onClose}
    >
      <GestureHandlerRootView style={{ flex: 1 }}>{body}</GestureHandlerRootView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  fullOverlay: {
    flex: 1,
  },
  inlineZ: {
    zIndex: 60,
  },
  dialogAlign: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 22,
  },
  sheetAlign: {
    justifyContent: 'flex-end',
  },
  fullscreenContainer: {
    flex: 1,
    width: '100%',
    height: '100%',
    position: 'relative',
  },
  dialogContainer: {
    width: '100%',
    maxWidth: 400,
    position: 'relative',
    overflow: 'hidden',
  },
  sheetContainer: {
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  rimTrack: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    overflow: 'hidden',
  },
  rimBeam: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 150,
    alignSelf: 'center',
  },
});
