import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolateColor,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { algClamp } from '@/motion/liquidGlassMotion';
import { LiquidGlassSurface } from './LiquidGlassSurface';

interface LiquidToggleProps {
  value: boolean;
  onValueChange: (next: boolean) => void;
  activeColor: string;
  inactiveColor: string;
  thumbColor?: string;
  isDark?: boolean;
  disabled?: boolean;
}

/**
 * Port of `Kyant0/AndroidLiquidGlass` `LiquidToggle.kt` + `DampedDragAnimation.kt`:
 * - 60x30 capsule rail supporting BOTH tap and horizontal drag.
 * - On press/drag, thumb expands (`pressedScale = 1.42` with asymmetric `scaleX` 250/18.97
 *   & `scaleY` 250/22.14) into a translucent native AGSL Liquid Glass refractive droplet.
 */
export const LiquidToggle: React.FC<LiquidToggleProps> = ({
  value,
  onValueChange,
  activeColor,
  inactiveColor,
  thumbColor = '#FFFFFF',
  isDark = false,
  disabled = false,
}) => {
  const TRACK_W = 58;
  const TRACK_H = 30;
  const PADDING = 3;
  const THUMB_W = 30;
  const THUMB_H = TRACK_H - PADDING * 2;
  const TRAVEL = TRACK_W - THUMB_W - PADDING * 2;

  const [pressedUi, setPressedUi] = useState(false);
  const fraction = useSharedValue(value ? 1 : 0);
  const dragStart = useSharedValue(value ? 1 : 0);
  const didDrag = useSharedValue(false);
  const scaleX = useSharedValue(1);
  const scaleY = useSharedValue(1);

  useEffect(() => {
    fraction.value = withSpring(value ? 1 : 0, {
      stiffness: 1000,
      damping: 63.25,
      mass: 1,
    });
  }, [value, fraction]);

  const commit = (next: boolean) => {
    setPressedUi(false);
    if (next !== value) {
      onValueChange(next);
    }
  };

  const panGesture = Gesture.Pan()
    .enabled(!disabled)
    .onBegin(() => {
      didDrag.value = false;
      dragStart.value = fraction.value;
      runOnJS(setPressedUi)(true);
      scaleX.value = withSpring(1.38, { stiffness: 250, damping: 18.97, mass: 1 });
      scaleY.value = withSpring(1.32, { stiffness: 250, damping: 22.14, mass: 1 });
    })
    .onUpdate((e) => {
      if (Math.abs(e.translationX) > 3) {
        didDrag.value = true;
      }
      const next = algClamp(dragStart.value + e.translationX / TRAVEL, 0, 1);
      fraction.value = next;
    })
    .onEnd(() => {
      const target = didDrag.value ? fraction.value >= 0.5 : !value;
      fraction.value = withSpring(target ? 1 : 0, {
        stiffness: 1000,
        damping: 63.25,
        mass: 1,
      });
      scaleX.value = withSpring(1, { stiffness: 250, damping: 18.97, mass: 1 });
      scaleY.value = withSpring(1, { stiffness: 250, damping: 22.14, mass: 1 });
      runOnJS(commit)(target);
    })
    .onFinalize(() => {
      scaleX.value = withSpring(1, { stiffness: 250, damping: 18.97, mass: 1 });
      scaleY.value = withSpring(1, { stiffness: 250, damping: 22.14, mass: 1 });
      runOnJS(setPressedUi)(false);
    });

  const tapGesture = Gesture.Tap()
    .enabled(!disabled)
    .onEnd(() => {
      const target = !value;
      fraction.value = withSpring(target ? 1 : 0, {
        stiffness: 1000,
        damping: 63.25,
        mass: 1,
      });
      scaleX.value = withSpring(1.32, { stiffness: 250, damping: 18.97, mass: 1 }, () => {
        scaleX.value = withSpring(1, { stiffness: 250, damping: 18.97, mass: 1 });
      });
      scaleY.value = withSpring(1.24, { stiffness: 250, damping: 22.14, mass: 1 }, () => {
        scaleY.value = withSpring(1, { stiffness: 250, damping: 22.14, mass: 1 });
      });
      runOnJS(commit)(target);
    });

  const gesture = Gesture.Race(panGesture, tapGesture);

  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      fraction.value,
      [0, 1],
      [inactiveColor, activeColor]
    ),
  }), [inactiveColor, activeColor]);

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: PADDING + fraction.value * TRAVEL },
      { scaleX: scaleX.value },
      { scaleY: scaleY.value },
    ],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <View
        style={[
          styles.wrap,
          { width: TRACK_W, height: TRACK_H, opacity: disabled ? 0.45 : 1 },
        ]}
      >
        <Animated.View style={[styles.track, trackStyle]} />
        <Animated.View
          pointerEvents="none"
          style={[
            styles.thumbWrap,
            { width: THUMB_W, height: THUMB_H, top: PADDING },
            thumbStyle,
          ]}
        >
          <LiquidGlassSurface
            cornerRadius={999}
            refractionHeight={6}
            refractionAmount={12}
            chromaticAberration={0.9}
            highlightAlpha={pressedUi ? 1.25 : 0.85}
            pressProgress={pressedUi ? 1 : 0.1}
            isDark={isDark}
            surfaceColor={
              pressedUi
                ? isDark
                  ? 'rgba(255,255,255,0.28)'
                  : 'rgba(255,255,255,0.48)'
                : thumbColor
            }
            refractContent={pressedUi}
            style={styles.thumbGlass}
          />
        </Animated.View>
      </View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  wrap: {
    justifyContent: 'center',
    position: 'relative',
  },
  track: {
    width: '100%',
    height: '100%',
    borderRadius: 999,
  },
  thumbWrap: {
    position: 'absolute',
    left: 0,
  },
  thumbGlass: {
    width: '100%',
    height: '100%',
  },
});
