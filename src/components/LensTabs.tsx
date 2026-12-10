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
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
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
  LENS_SPRINGS,
  LENS_TOKENS,
  lensClamp,
  lensJellyScale,
  lensLiftFromPressure,
  lensStretchFromSpeed,
} from '@/motion/lensMotion';

export interface LensTabOption<T extends string = string> {
  id: T;
  label: string;
  badge?: string | number;
}

interface LensSegmentedProps<T extends string> {
  options: Array<LensTabOption<T>>;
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
 * Lens (透镜) Segmented Control — ported from `lens/lab/design-system/internal/jelly.js`
 * (`mode: 'segment'`) + `optics.js` (`opticalSelection` 1100ms directional rim flow):
 * - Clean solid theme pill (no cloudy blur on tabs).
 * - Press lifts the pill via Lens `press` spring (stiffness 310, damping 18).
 * - Horizontal drag / swipe stretches the pill along X and compresses along Y preserving
 *   area (`jellyMatrix`) + slight vertical elastic compliance (`clamp(dy * 0.18, -3.5, 3.5)`).
 * - Snaps with Lens `travel` spring (stiffness 260, damping 17) and fires a subtle
 *   directional top-edge optical glint (1100ms) on arrival.
 */
export function LensSegmented<T extends string>({
  options,
  activeId,
  onChange,
  theme,
  scrollProgress,
  height = 38,
  style,
  compact = false,
}: LensSegmentedProps<T>) {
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
  const press = useSharedValue(0);
  const stretch = useSharedValue(0);
  const dragBendY = useSharedValue(0);
  const flowPos = useSharedValue(0);
  const flowOpacity = useSharedValue(0);
  const prevIdxRef = useRef(activeIdx);
  const lastSyncedIdx = useSharedValue(activeIdx);

  useEffect(() => {
    const prevIdx = prevIdxRef.current;
    prevIdxRef.current = activeIdx;
    const delta = activeIdx - prevIdx;

    animIndex.value = withSpring(activeIdx, LENS_SPRINGS.travel);

    if (delta !== 0) {
      stretch.value = withSequence(
        withTiming(Math.min(0.18, Math.abs(delta) * 0.11) * LENS_TOKENS.elasticity, {
          duration: 95,
          easing: Easing.out(Easing.cubic),
        }),
        withSpring(0, LENS_SPRINGS.stretch)
      );
      flowPos.value = delta > 0 ? 0 : 1;
      flowPos.value = withTiming(delta > 0 ? 1 : 0, {
        duration: LENS_TOKENS.flowDuration,
        easing: Easing.out(Easing.quad),
      });
      flowOpacity.value = withSequence(
        withTiming(0.85, {
          duration: LENS_TOKENS.fast,
          easing: Easing.out(Easing.cubic),
        }),
        withTiming(0, {
          duration: LENS_TOKENS.flowDuration - LENS_TOKENS.fast,
          easing: Easing.out(Easing.cubic),
        })
      );
    }
  }, [activeIdx, animIndex, stretch, flowPos, flowOpacity]);

  // Also drive pill jelly stretch when external pager is swiped
  useAnimatedReaction(
    () => (scrollProgress !== undefined ? scrollProgress.value : activeIdx),
    (curr, prev) => {
      if (isDragging.value || scrollProgress === undefined) return;
      const prevVal = prev === null ? lastSyncedIdx.value : prev;
      lastSyncedIdx.value = curr;
      const diff = Math.abs(curr - prevVal);
      if (diff > 0.002 && segWidth > 0) {
        const speedPx = diff * segWidth * 60;
        stretch.value = withSpring(lensStretchFromSpeed(speedPx, 0.7, 0.2), {
          stiffness: 230,
          damping: 15,
          mass: 1,
        });
      } else {
        stretch.value = withSpring(0, {
          stiffness: 230,
          damping: 15,
          mass: 1,
        });
      }
    },
    [segWidth, activeIdx]
  );

  const commitIndex = (idx: number) => {
    const clamped = Math.max(0, Math.min(options.length - 1, idx));
    const opt = options[clamped];
    if (opt && opt.id !== activeId) {
      onChange(opt.id);
    }
  };

  const panGesture = Gesture.Pan()
    .activeOffsetX([-5, 5])
    .failOffsetY([-16, 16])
    .onBegin(() => {
      isDragging.value = true;
      dragStartIdx.value = animIndex.value;
      press.value = withSpring(1, { stiffness: 310, damping: 18, mass: 1 });
    })
    .onUpdate((e) => {
      if (segWidth <= 0) return;
      const next = dragStartIdx.value + e.translationX / segWidth;
      animIndex.value = lensClamp(next, 0, count - 1);
      dragBendY.value = lensClamp(e.translationY * 0.18, -3.5, 3.5);
      stretch.value = withSpring(lensStretchFromSpeed(e.velocityX, 0.7, 0.22), {
        stiffness: 230,
        damping: 15,
        mass: 1,
      });
    })
    .onEnd((e) => {
      isDragging.value = false;
      press.value = withSpring(0, { stiffness: 310, damping: 18, mass: 1 });
      dragBendY.value = withSpring(0, { stiffness: 190, damping: 14, mass: 1 });
      stretch.value = withSpring(0, { stiffness: 230, damping: 15, mass: 1 });
      const projected =
        animIndex.value +
        (Math.abs(e.velocityX) > 220 ? Math.sign(e.velocityX) * 0.35 : 0);
      const snapped = Math.max(0, Math.min(count - 1, Math.round(projected)));
      animIndex.value = withSpring(snapped, {
        stiffness: 260,
        damping: 17,
        mass: 1,
      });
      runOnJS(commitIndex)(snapped);
    })
    .onFinalize(() => {
      isDragging.value = false;
      press.value = withSpring(0, { stiffness: 310, damping: 18, mass: 1 });
      dragBendY.value = withSpring(0, { stiffness: 190, damping: 14, mass: 1 });
      stretch.value = withSpring(0, { stiffness: 230, damping: 15, mass: 1 });
    });

  const pillStyle = useAnimatedStyle(() => {
    const idx =
      !isDragging.value && scrollProgress !== undefined
        ? scrollProgress.value
        : animIndex.value;
    const clamped = lensClamp(idx, 0, count - 1);
    const lift = lensLiftFromPressure(press.value, 0.7);
    const { scaleX, scaleY } = lensJellyScale(stretch.value, 'x', lift);
    return {
      width: segWidth,
      transform: [
        { translateX: clamped * segWidth },
        { translateY: dragBendY.value },
        { scaleX },
        { scaleY },
      ],
    };
  }, [segWidth, count]);

  const opticalBeamStyle = useAnimatedStyle(() => {
    const tx = interpolate(flowPos.value, [0, 1], [-segWidth, segWidth]);
    return {
      opacity: flowOpacity.value,
      transform: [{ translateX: tx }],
    };
  }, [segWidth]);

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
          >
            {/* Directional thin top-edge optical sheen (Lens optics.js flow) */}
            <Animated.View style={[styles.pillTopGlint, opticalBeamStyle]}>
              <LinearGradient
                colors={[
                  'rgba(255,255,255,0)',
                  'rgba(255,255,255,0.72)',
                  'rgba(255,255,255,0)',
                ]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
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

interface LensTabStripProps<T extends string> {
  options: Array<LensTabOption<T>>;
  activeIndex: number;
  onSelectIndex: (index: number) => void;
  scrollProgress?: SharedValue<number>;
  theme: AppTheme;
  height?: number;
  contentPaddingHorizontal?: number;
}

/**
 * Lens (透镜) Scrollable Category Tab Strip:
 * - Clean solid theme pill indicator (no frosted haze on tab bar).
 * - Tracks horizontal pager swipes and taps with Lens `travel` spring (260/17)
 *   and area-preserving `jellyMatrix` horizontal stretch + vertical compression,
 *   plus a subtle 1100ms directional optical top sheen upon arrival.
 */
export function LensTabStrip<T extends string>({
  options,
  activeIndex,
  onSelectIndex,
  scrollProgress,
  theme,
  height = 42,
  contentPaddingHorizontal = 16,
}: LensTabStripProps<T>) {
  const scrollRef = useRef<ScrollView>(null);
  const [stripWidth, setStripWidth] = useState(0);
  const layoutsRef = useRef<Array<{ x: number; w: number }>>([]);
  const [measuredCount, setMeasuredCount] = useState(0);
  const prevIdxRef = useRef(activeIndex);

  const fallbackProgress = useSharedValue(activeIndex);
  const xsShared = useSharedValue<number[]>([]);
  const wsShared = useSharedValue<number[]>([]);
  const stretch = useSharedValue(0);
  const flowPos = useSharedValue(0);
  const flowOpacity = useSharedValue(0);
  const lastProg = useSharedValue(activeIndex);

  useEffect(() => {
    const prevIdx = prevIdxRef.current;
    prevIdxRef.current = activeIndex;
    const delta = activeIndex - prevIdx;

    fallbackProgress.value = withSpring(activeIndex, LENS_SPRINGS.travel);

    if (delta !== 0) {
      stretch.value = withSequence(
        withTiming(Math.min(0.2, Math.abs(delta) * 0.1) * LENS_TOKENS.elasticity, {
          duration: 95,
          easing: Easing.out(Easing.cubic),
        }),
        withSpring(0, LENS_SPRINGS.stretch)
      );
      flowPos.value = delta > 0 ? 0 : 1;
      flowPos.value = withTiming(delta > 0 ? 1 : 0, {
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
    }

    const lay = layoutsRef.current[activeIndex];
    if (lay && stripWidth > 0) {
      const targetX = Math.max(0, lay.x + lay.w / 2 - stripWidth / 2);
      scrollRef.current?.scrollTo({ x: targetX, animated: true });
    }
  }, [activeIndex, fallbackProgress, stripWidth, measuredCount, stretch, flowPos, flowOpacity]);

  // Velocity-coupled jelly stretch when swiping the Home pager
  useAnimatedReaction(
    () => (scrollProgress !== undefined ? scrollProgress.value : fallbackProgress.value),
    (curr, prev) => {
      const prevVal = prev === null ? lastProg.value : prev;
      lastProg.value = curr;
      const diff = Math.abs(curr - prevVal);
      if (diff > 0.002) {
        const speedPx = diff * 68 * 60;
        stretch.value = withSpring(lensStretchFromSpeed(speedPx, 0.7, 0.22), {
          stiffness: 230,
          damping: 15,
          mass: 1,
        });
      } else {
        stretch.value = withSpring(0, {
          stiffness: 230,
          damping: 15,
          mass: 1,
        });
      }
    }
  );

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
    const { scaleX, scaleY } = lensJellyScale(stretch.value, 'x', 1);
    return {
      opacity: 1,
      width,
      transform: [{ translateX: tx }, { scaleX }, { scaleY }],
    };
  });

  const stripBeamStyle = useAnimatedStyle(() => {
    const tx = interpolate(flowPos.value, [0, 1], [-56, 56]);
    return {
      opacity: flowOpacity.value,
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
          {/* Lens jelly-physics solid theme pill */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.stripPill,
              { backgroundColor: theme.primary },
              pillAnimatedStyle,
            ]}
          >
            <Animated.View style={[styles.pillTopGlint, stripBeamStyle]}>
              <LinearGradient
                colors={[
                  'rgba(255,255,255,0)',
                  'rgba(255,255,255,0.72)',
                  'rgba(255,255,255,0)',
                ]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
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
    overflow: 'hidden',
  },
  pillTopGlint: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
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
    overflow: 'hidden',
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
