import React, { useEffect, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { AppTheme } from '@/theme/themes';

export interface GlassTabOption<T extends string = string> {
  id: T;
  label: string;
  badge?: string | number;
}

const TAB_SPRING = {
  damping: 20,
  stiffness: 240,
  mass: 0.78,
};

interface LiquidGlassSegmentedProps<T extends string> {
  options: Array<GlassTabOption<T>>;
  activeId: T;
  onChange: (id: T) => void;
  theme: AppTheme;
  /** Optional external pager progress (0 .. options.length - 1) for synced swipe */
  scrollProgress?: SharedValue<number>;
  height?: number;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}

/**
 * Clean solid theme-colored segmented control supporting tap + horizontal swipe drag.
 * (Frosted glass effect is applied to the swipe page transition, keeping tabs crisp.)
 */
export function LiquidGlassSegmented<T extends string>({
  options,
  activeId,
  onChange,
  theme,
  scrollProgress,
  height = 38,
  style,
  compact = false,
}: LiquidGlassSegmentedProps<T>) {
  const [trackWidth, setTrackWidth] = useState(0);
  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.id === activeId)
  );
  const count = Math.max(1, options.length);
  const padding = 3;
  const innerWidth = Math.max(0, trackWidth - padding * 2);
  const segWidth = innerWidth / count;

  const animIndex = useSharedValue(activeIdx);
  const isDragging = useSharedValue(false);
  const dragStartIdx = useSharedValue(activeIdx);

  useEffect(() => {
    animIndex.value = withSpring(activeIdx, TAB_SPRING);
  }, [activeIdx, animIndex]);

  const commitIndex = (idx: number) => {
    const clamped = Math.max(0, Math.min(options.length - 1, idx));
    const opt = options[clamped];
    if (opt && opt.id !== activeId) {
      onChange(opt.id);
    }
  };

  const panGesture = Gesture.Pan()
    .activeOffsetX([-6, 6])
    .failOffsetY([-12, 12])
    .onBegin(() => {
      isDragging.value = true;
      dragStartIdx.value = animIndex.value;
    })
    .onUpdate((e) => {
      if (segWidth <= 0) return;
      const next = dragStartIdx.value + e.translationX / segWidth;
      animIndex.value = Math.max(0, Math.min(count - 1, next));
    })
    .onEnd((e) => {
      isDragging.value = false;
      const projected =
        animIndex.value +
        (Math.abs(e.velocityX) > 220 ? Math.sign(e.velocityX) * 0.35 : 0);
      const snapped = Math.max(0, Math.min(count - 1, Math.round(projected)));
      animIndex.value = withSpring(snapped, TAB_SPRING);
      runOnJS(commitIndex)(snapped);
    })
    .onFinalize(() => {
      isDragging.value = false;
    });

  const pillStyle = useAnimatedStyle(() => {
    const idx =
      !isDragging.value && scrollProgress !== undefined
        ? scrollProgress.value
        : animIndex.value;
    const clamped = Math.max(0, Math.min(count - 1, idx));
    return {
      width: segWidth,
      transform: [{ translateX: clamped * segWidth }],
    };
  }, [segWidth, count]);

  return (
    <GestureDetector gesture={panGesture}>
      <View
        onLayout={(e: LayoutChangeEvent) =>
          setTrackWidth(e.nativeEvent.layout.width)
        }
        style={[
          styles.segTrack,
          {
            height,
            padding,
            backgroundColor: theme.surfaceSoft,
            borderColor: theme.border,
          },
          style,
        ]}
      >
        {segWidth > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.segPill,
              {
                height: height - padding * 2,
                backgroundColor: theme.primary,
              },
              pillStyle,
            ]}
          />
        ) : null}

        <View style={styles.segRow}>
          {options.map((opt) => {
            const active = opt.id === activeId;
            return (
              <Pressable
                key={opt.id}
                onPress={() => onChange(opt.id)}
                style={styles.segBtn}
              >
                <View style={styles.segLabelRow}>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.segText,
                      {
                        fontSize: compact ? 11.5 : 13,
                        color: active ? theme.textOnPrimary : theme.textSecondary,
                        fontWeight: active ? '800' : '600',
                      },
                    ]}
                  >
                    {opt.label}
                  </Text>
                  {opt.badge !== undefined ? (
                    <Text
                      style={[
                        styles.segBadge,
                        {
                          color: active ? theme.textOnPrimary : theme.textMuted,
                          opacity: active ? 0.85 : 1,
                        },
                      ]}
                    >
                      {opt.badge}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
    </GestureDetector>
  );
}

interface LiquidGlassTabStripProps<T extends string> {
  options: Array<GlassTabOption<T>>;
  activeIndex: number;
  onSelectIndex: (index: number) => void;
  scrollProgress?: SharedValue<number>;
  theme: AppTheme;
  height?: number;
  contentPaddingHorizontal?: number;
}

/**
 * Clean theme-colored scrollable category strip whose solid pill indicator smoothly
 * tracks horizontal pager swipes without putting frosted glass on the tab bar itself.
 */
export function LiquidGlassTabStrip<T extends string>({
  options,
  activeIndex,
  onSelectIndex,
  scrollProgress,
  theme,
  height = 42,
  contentPaddingHorizontal = 16,
}: LiquidGlassTabStripProps<T>) {
  const scrollRef = useRef<ScrollView>(null);
  const [stripWidth, setStripWidth] = useState(0);
  const layoutsRef = useRef<Array<{ x: number; w: number }>>([]);
  const [measuredCount, setMeasuredCount] = useState(0);

  const fallbackProgress = useSharedValue(activeIndex);
  const xsShared = useSharedValue<number[]>([]);
  const wsShared = useSharedValue<number[]>([]);

  useEffect(() => {
    fallbackProgress.value = withSpring(activeIndex, TAB_SPRING);
    const lay = layoutsRef.current[activeIndex];
    if (lay && stripWidth > 0) {
      const targetX = Math.max(0, lay.x + lay.w / 2 - stripWidth / 2);
      scrollRef.current?.scrollTo({ x: targetX, animated: true });
    }
  }, [activeIndex, fallbackProgress, stripWidth, measuredCount]);

  const handleTabLayout = (idx: number, x: number, w: number) => {
    layoutsRef.current[idx] = { x, w };
    const complete =
      layoutsRef.current.length >= options.length &&
      layoutsRef.current.slice(0, options.length).every((m) => m && m.w > 0);
    if (complete) {
      xsShared.value = options.map((_, i) => layoutsRef.current[i].x);
      wsShared.value = options.map((_, i) => layoutsRef.current[i].w);
      setMeasuredCount((c) => c + 1);
    }
  };

  const pillAnimatedStyle = useAnimatedStyle(() => {
    const xs = xsShared.value;
    const ws = wsShared.value;
    if (xs.length < 2 || ws.length < 2) {
      return { opacity: 0, width: 0, transform: [{ translateX: 0 }] };
    }
    const prog =
      scrollProgress !== undefined ? scrollProgress.value : fallbackProgress.value;
    const inputRange = xs.map((_, i) => i);
    const tx = interpolate(prog, inputRange, xs, Extrapolation.CLAMP);
    const width = interpolate(prog, inputRange, ws, Extrapolation.CLAMP);
    return {
      opacity: 1,
      width,
      transform: [{ translateX: tx }],
    };
  });

  return (
    <View
      style={[styles.stripWrap, { height }]}
      onLayout={(e) => setStripWidth(e.nativeEvent.layout.width)}
    >
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[
          styles.stripContent,
          { paddingHorizontal: contentPaddingHorizontal },
        ]}
      >
        <View style={styles.stripInner}>
          {/* Clean solid theme pill behind active tab */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.stripPill,
              { backgroundColor: theme.primary },
              pillAnimatedStyle,
            ]}
          />

          {options.map((opt, idx) => {
            const active = idx === activeIndex;
            return (
              <Pressable
                key={opt.id}
                onLayout={(e) =>
                  handleTabLayout(
                    idx,
                    e.nativeEvent.layout.x,
                    e.nativeEvent.layout.width
                  )
                }
                onPress={() => onSelectIndex(idx)}
                style={styles.stripTab}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.stripTabText,
                    {
                      color: active ? theme.textOnPrimary : theme.textSecondary,
                      fontWeight: active ? '800' : '600',
                    },
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  segTrack: {
    borderRadius: 999,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
  },
  segPill: {
    position: 'absolute',
    left: 3,
    top: 3,
    borderRadius: 999,
  },
  segRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: '100%',
  },
  segBtn: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  segLabelRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  segText: {
    letterSpacing: 0.2,
  },
  segBadge: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  stripWrap: {
    justifyContent: 'center',
  },
  stripContent: {
    alignItems: 'center',
  },
  stripInner: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
    gap: 6,
  },
  stripPill: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    left: 0,
    borderRadius: 999,
  },
  stripTab: {
    paddingHorizontal: 15,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stripTabText: {
    fontSize: 14,
  },
});
