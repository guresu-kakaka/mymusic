import React, { useEffect, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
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

const LIQUID_SPRING = {
  damping: 19,
  stiffness: 230,
  mass: 0.78,
};

/**
 * Reusable Apple iOS 26 "Liquid Glass" frosted pill surface:
 * Combines real BlurView frost, specular top-edge glass highlight,
 * inner refractive luminance gradient, and crisp hairline rim.
 */
const LiquidGlassLens: React.FC<{
  theme: AppTheme;
  borderRadius?: number;
}> = ({ theme, borderRadius = 999 }) => {
  const isDark = theme.isDark;
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          borderRadius,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: isDark
            ? 'rgba(255, 245, 225, 0.34)'
            : 'rgba(255, 255, 255, 0.92)',
          shadowColor: isDark ? theme.primary : '#6C56C9',
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: isDark ? 0.28 : 0.16,
          shadowRadius: 10,
          elevation: 5,
        },
      ]}
    >
      <BlurView
        intensity={Platform.OS === 'ios' ? 42 : 28}
        tint={isDark ? 'dark' : 'light'}
        experimentalBlurMethod={
          Platform.OS === 'android' ? 'dimezisBlurView' : undefined
        }
        style={StyleSheet.absoluteFill}
      />

      {/* Frosted glass body tint */}
      <LinearGradient
        colors={
          isDark
            ? [
                'rgba(255, 248, 232, 0.24)',
                `${theme.primary}38`,
                'rgba(255, 255, 255, 0.08)',
              ]
            : [
                'rgba(255, 255, 255, 0.92)',
                'rgba(255, 255, 255, 0.68)',
                `${theme.primary}22`,
              ]
        }
        start={{ x: 0.15, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Top curved specular rim reflection (Liquid Glass signature) */}
      <LinearGradient
        colors={['rgba(255, 255, 255, 0.52)', 'rgba(255, 255, 255, 0.0)']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.specularTop}
      />
    </View>
  );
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
 * Equal-width Apple Liquid Glass segmented control:
 * Supports BOTH tapping AND smooth horizontal finger dragging right on the pill bar
 * (used for Podcast Bilingual Switcher & Queue Drawer tabs).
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
    animIndex.value = withSpring(activeIdx, LIQUID_SPRING);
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
        animIndex.value + (Math.abs(e.velocityX) > 220 ? Math.sign(e.velocityX) * 0.35 : 0);
      const snapped = Math.max(0, Math.min(count - 1, Math.round(projected)));
      animIndex.value = withSpring(snapped, LIQUID_SPRING);
      runOnJS(commitIndex)(snapped);
    })
    .onFinalize(() => {
      isDragging.value = false;
    });

  const lensStyle = useAnimatedStyle(() => {
    const idx =
      !isDragging.value && scrollProgress !== undefined
        ? scrollProgress.value
        : animIndex.value;
    const clamped = Math.max(0, Math.min(count - 1, idx));
    const scale = withSpring(isDragging.value ? 1.055 : 1.0, {
      damping: 16,
      stiffness: 280,
    });
    return {
      width: segWidth,
      transform: [{ translateX: clamped * segWidth }, { scale }],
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
            backgroundColor: theme.isDark
              ? 'rgba(255, 255, 255, 0.08)'
              : 'rgba(125, 92, 246, 0.08)',
            borderColor: theme.isDark
              ? 'rgba(255, 255, 255, 0.14)'
              : 'rgba(255, 255, 255, 0.72)',
          },
          style,
        ]}
      >
        <BlurView
          intensity={Platform.OS === 'ios' ? 24 : 16}
          tint={theme.isDark ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
        />

        {segWidth > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.segLens,
              { height: height - padding * 2 },
              lensStyle,
            ]}
          >
            <LiquidGlassLens theme={theme} borderRadius={999} />
          </Animated.View>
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
                        color: active
                          ? theme.isDark
                            ? '#FFF9EB'
                            : theme.primary
                          : theme.textSecondary,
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
                          color: active ? theme.primary : theme.textMuted,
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
  /** Continuous pager progress (0 .. options.length - 1) driven by horizontal swipe */
  scrollProgress?: SharedValue<number>;
  theme: AppTheme;
  height?: number;
  contentPaddingHorizontal?: number;
}

/**
 * Scrollable Apple Liquid Glass tab strip (for Home 8-category bar & Podcast filters):
 * The frosted liquid-glass lens dynamically glides and resizes across variable-width
 * tabs in real time as the user swipes horizontally between pages!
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
    fallbackProgress.value = withSpring(activeIndex, LIQUID_SPRING);
    // Keep active tab centered inside horizontal ScrollView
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

  const lensAnimatedStyle = useAnimatedStyle(() => {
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
    // Subtle liquid stretch while gliding mid-way between two tabs
    const frac = Math.abs(prog - Math.round(prog));
    const stretchX = 1 + frac * 0.08;
    const stretchY = 1 - frac * 0.04;
    return {
      opacity: 1,
      width,
      transform: [{ translateX: tx }, { scaleX: stretchX }, { scaleY: stretchY }],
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
          {/* Animated Liquid Glass Pill behind active tab */}
          <Animated.View
            pointerEvents="none"
            style={[styles.stripLens, lensAnimatedStyle]}
          >
            <LiquidGlassLens theme={theme} borderRadius={999} />
          </Animated.View>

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
                      color: active
                        ? theme.isDark
                          ? '#FFF8E8'
                          : theme.primary
                        : theme.textSecondary,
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
  specularTop: {
    position: 'absolute',
    top: 0,
    left: 6,
    right: 6,
    height: '44%',
    borderRadius: 999,
  },
  segTrack: {
    borderRadius: 999,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
  },
  segLens: {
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
    gap: 4,
  },
  stripLens: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: 999,
  },
  stripTab: {
    paddingHorizontal: 15,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stripTabText: {
    fontSize: 14,
  },
});
