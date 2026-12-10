import React, { useEffect, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { algClamp } from '@/motion/liquidGlassMotion';
import { LiquidGlassSurface } from './LiquidGlassSurface';

interface LiquidSliderProps {
  /** Normalized progress in [0, 1] */
  value: number;
  onChange?: (next: number) => void;
  onCommit: (next: number) => void;
  trackColor: string;
  fillColor: string;
  thumbColor: string;
  isDark?: boolean;
  squareTrack?: boolean;
}

/**
 * Port of `Kyant0/AndroidLiquidGlass` `LiquidSlider.kt` + `DampedDragAnimation.kt`:
 * - Tracks finger drag with damped value spring (`1000/63.25`).
 * - On press/drag, thumb expands (`pressedScale = 1.48` via asymmetric `scaleX` 250/18.97
 *   & `scaleY` 250/22.14 springs) into a glowing native AGSL Liquid Glass refractive lens
 *   with chromatic dispersion (`refractContent` + `chromaticAberration`).
 * - Supports both tap-to-seek and smooth drag scrubbing.
 */
export const LiquidSlider: React.FC<LiquidSliderProps> = ({
  value,
  onChange,
  onCommit,
  trackColor,
  fillColor,
  thumbColor,
  isDark = false,
  squareTrack = false,
}) => {
  const [trackWidth, setTrackWidth] = useState(0);
  const [draggingUi, setDraggingUi] = useState(false);

  const THUMB_W = 28;
  const THUMB_H = 16;

  const progressVal = useSharedValue(Math.max(0, Math.min(1, value)));
  const isDragging = useSharedValue(false);
  const scaleX = useSharedValue(1);
  const scaleY = useSharedValue(1);
  const pressProgress = useSharedValue(0);

  useEffect(() => {
    if (!isDragging.value) {
      progressVal.value = withSpring(Math.max(0, Math.min(1, value)), {
        stiffness: 1000,
        damping: 63.25,
        mass: 1,
      });
    }
  }, [value, isDragging, progressVal]);

  const emitChange = (v: number) => {
    onChange?.(v);
  };

  const emitCommit = (v: number) => {
    setDraggingUi(false);
    onCommit(v);
  };

  const panGesture = Gesture.Pan()
    .activeOffsetX([-2, 2])
    .hitSlop({ top: 14, bottom: 14, left: 10, right: 10 })
    .onBegin((e) => {
      isDragging.value = true;
      runOnJS(setDraggingUi)(true);
      pressProgress.value = withSpring(1, {
        stiffness: 1000,
        damping: 63.25,
        mass: 1,
      });
      scaleX.value = withSpring(1.48, { stiffness: 250, damping: 18.97, mass: 1 });
      scaleY.value = withSpring(1.42, { stiffness: 250, damping: 22.14, mass: 1 });
      if (trackWidth > 0) {
        const next = algClamp(e.x / trackWidth, 0, 1);
        progressVal.value = withSpring(next, {
          stiffness: 1000,
          damping: 63.25,
          mass: 1,
        });
        runOnJS(emitChange)(next);
      }
    })
    .onUpdate((e) => {
      if (trackWidth <= 0) return;
      const next = algClamp(e.x / trackWidth, 0, 1);
      progressVal.value = next;
      const velBoost = Math.min(Math.abs(e.velocityX) / 2800, 0.22);
      scaleX.value = withSpring(1.48 + velBoost, {
        stiffness: 250,
        damping: 18.97,
        mass: 1,
      });
      scaleY.value = withSpring(1.42 - velBoost * 0.45, {
        stiffness: 250,
        damping: 22.14,
        mass: 1,
      });
      runOnJS(emitChange)(next);
    })
    .onEnd(() => {
      isDragging.value = false;
      pressProgress.value = withSpring(0, {
        stiffness: 1000,
        damping: 63.25,
        mass: 1,
      });
      scaleX.value = withSpring(1, { stiffness: 250, damping: 18.97, mass: 1 });
      scaleY.value = withSpring(1, { stiffness: 250, damping: 22.14, mass: 1 });
      runOnJS(emitCommit)(progressVal.value);
    })
    .onFinalize(() => {
      isDragging.value = false;
      pressProgress.value = withSpring(0, {
        stiffness: 1000,
        damping: 63.25,
        mass: 1,
      });
      scaleX.value = withSpring(1, { stiffness: 250, damping: 18.97, mass: 1 });
      scaleY.value = withSpring(1, { stiffness: 250, damping: 22.14, mass: 1 });
      runOnJS(setDraggingUi)(false);
    });

  const tapGesture = Gesture.Tap().onEnd((e) => {
    if (trackWidth <= 0) return;
    const next = algClamp(e.x / trackWidth, 0, 1);
    progressVal.value = withSpring(next, {
      stiffness: 1000,
      damping: 63.25,
      mass: 1,
    });
    scaleX.value = withSpring(1.26, { stiffness: 250, damping: 18.97, mass: 1 }, () => {
      scaleX.value = withSpring(1, { stiffness: 250, damping: 18.97, mass: 1 });
    });
    scaleY.value = withSpring(1.2, { stiffness: 250, damping: 22.14, mass: 1 }, () => {
      scaleY.value = withSpring(1, { stiffness: 250, damping: 22.14, mass: 1 });
    });
    runOnJS(emitCommit)(next);
  });

  const gesture = Gesture.Race(panGesture, tapGesture);

  const fillStyle = useAnimatedStyle(() => ({
    width: Math.max(0, trackWidth * progressVal.value),
  }), [trackWidth]);

  const thumbStyle = useAnimatedStyle(() => {
    const rawX = trackWidth * progressVal.value - THUMB_W / 2;
    const tx = algClamp(rawX, -THUMB_W * 0.15, Math.max(0, trackWidth - THUMB_W * 0.85));
    return {
      transform: [
        { translateX: tx },
        { scaleX: scaleX.value },
        { scaleY: scaleY.value },
      ],
    };
  }, [trackWidth]);

  const trackRadius = squareTrack ? 0 : 999;

  return (
    <GestureDetector gesture={gesture}>
      <View
        style={styles.hitArea}
        onLayout={(e: LayoutChangeEvent) =>
          setTrackWidth(e.nativeEvent.layout.width)
        }
      >
        <View
          style={[
            styles.track,
            { backgroundColor: trackColor, borderRadius: trackRadius },
          ]}
        >
          <Animated.View
            style={[
              styles.fill,
              { backgroundColor: fillColor, borderRadius: trackRadius },
              fillStyle,
            ]}
          />
        </View>

        <Animated.View
          pointerEvents="none"
          style={[styles.thumbWrap, { width: THUMB_W, height: THUMB_H }, thumbStyle]}
        >
          <LiquidGlassSurface
            cornerRadius={999}
            refractionHeight={8}
            refractionAmount={14}
            chromaticAberration={0.95}
            highlightAlpha={draggingUi ? 1.25 : 0.9}
            pressProgress={draggingUi ? 1 : 0.15}
            isDark={isDark}
            tintColor={thumbColor}
            surfaceColor={
              draggingUi
                ? isDark
                  ? 'rgba(255,255,255,0.22)'
                  : 'rgba(255,255,255,0.45)'
                : thumbColor
            }
            refractContent={draggingUi}
            style={styles.thumbGlass}
          />
        </Animated.View>
      </View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  hitArea: {
    height: 36,
    justifyContent: 'center',
    position: 'relative',
  },
  track: {
    height: 6,
    overflow: 'hidden',
    width: '100%',
  },
  fill: {
    height: 6,
  },
  thumbWrap: {
    position: 'absolute',
    left: 0,
    top: 10,
  },
  thumbGlass: {
    width: '100%',
    height: '100%',
  },
});
