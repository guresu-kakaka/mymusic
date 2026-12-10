import React, { useState } from 'react';
import {
  LayoutChangeEvent,
  Pressable,
  StyleProp,
  StyleSheet,
  ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { algLiquidButtonTransform } from '@/motion/liquidGlassMotion';
import { LiquidGlassSurface } from './LiquidGlassSurface';

interface LiquidPressableProps {
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  hitSlop?: number;
  style?: StyleProp<ViewStyle>;
  /** Set true to wrap inside native AGSL LiquidGlassSurface */
  glass?: boolean;
  cornerRadius?: number;
  isDark?: boolean;
  tintColor?: string;
  surfaceColor?: string;
  /** Subtle scale intensity multiplier (1.0 = full Kyant0 LiquidButton boost, 0.55 = subtle for large cards) */
  intensity?: number;
  children: React.ReactNode;
}

/**
 * Port of `Kyant0/AndroidLiquidGlass` `LiquidButton.kt` + `InteractiveHighlight.kt`:
 * - Press triggers damped spring expansion (`spring(0.5f, 300f)` -> stiffness 300, damping 17.32)
 *   with asymmetric `scaleX` (250/18.97) / `scaleY` (250/22.14) settle.
 * - Optional native AGSL `LiquidGlassSurface` provides GPU Fresnel bevel + real touch-tracking
 *   `InteractiveHighlight` radial luminance shader directly on Android 13+.
 * - Uses native `Pressable` so it never blocks vertical/horizontal ScrollViews!
 */
export const LiquidPressable: React.FC<LiquidPressableProps> = ({
  onPress,
  onLongPress,
  disabled = false,
  hitSlop,
  style,
  glass = false,
  cornerRadius = 18,
  isDark = false,
  tintColor,
  surfaceColor,
  intensity = 1,
  children,
}) => {
  const [box, setBox] = useState({ w: 120, h: 48 });
  const pressProgress = useSharedValue(0);
  const offsetX = useSharedValue(0);
  const offsetY = useSharedValue(0);
  const [pressedState, setPressedState] = useState(false);

  const handleLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (Math.abs(width - box.w) > 2 || Math.abs(height - box.h) > 2) {
      setBox({ w: width, h: height });
    }
  };

  const handlePressIn = (e: any) => {
    if (disabled) return;
    setPressedState(true);
    const lx = e?.nativeEvent?.locationX ?? box.w * 0.5;
    const ly = e?.nativeEvent?.locationY ?? box.h * 0.5;
    offsetX.value = (lx - box.w * 0.5) * 0.45 * intensity;
    offsetY.value = (ly - box.h * 0.5) * 0.45 * intensity;
    pressProgress.value = withSpring(intensity, {
      stiffness: 300,
      damping: 17.32,
      mass: 1,
    });
  };

  const handlePressOut = () => {
    setPressedState(false);
    pressProgress.value = withSpring(0, {
      stiffness: 250,
      damping: 18.97,
      mass: 1,
    });
    offsetX.value = withSpring(0, {
      stiffness: 250,
      damping: 18.97,
      mass: 1,
    });
    offsetY.value = withSpring(0, {
      stiffness: 250,
      damping: 22.14,
      mass: 1,
    });
  };

  const animStyle = useAnimatedStyle(() => {
    const t = algLiquidButtonTransform(
      pressProgress.value,
      offsetX.value,
      offsetY.value,
      box.w,
      box.h
    );
    return {
      transform: [
        { translateX: t.translateX },
        { translateY: t.translateY },
        { scaleX: t.scaleX },
        { scaleY: t.scaleY },
      ],
    };
  }, [box.w, box.h]);

  return (
    <Animated.View style={animStyle} onLayout={handleLayout}>
      <Pressable
        disabled={disabled}
        onPress={onPress}
        onLongPress={onLongPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        hitSlop={hitSlop}
        style={!glass ? style : undefined}
      >
        {glass ? (
          <LiquidGlassSurface
            cornerRadius={cornerRadius}
            refractionHeight={10}
            refractionAmount={18}
            chromaticAberration={0.65}
            highlightAlpha={pressedState ? 1.05 : 0.78}
            pressProgress={pressedState ? 1 : 0}
            isDark={isDark}
            tintColor={tintColor}
            surfaceColor={surfaceColor}
            interactiveHighlight
            style={[styles.glassInner, style]}
          >
            {children}
          </LiquidGlassSurface>
        ) : (
          children
        )}
      </Pressable>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  glassInner: {
    overflow: 'hidden',
  },
});
