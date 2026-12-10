import React, { useEffect, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  Modal,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  ViewStyle,
} from 'react-native';
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { AppTheme, isEndfieldTheme } from '@/theme/themes';
import { algClamp, algVelocityStretch } from '@/motion/liquidGlassMotion';
import { LiquidGlassSurface } from './LiquidGlassSurface';

/* ============================================================================
 * 1. LiquidGlassSegmented & LiquidGlassTabStrip
 *    Ported from Kyant0/AndroidLiquidGlass DampedDragAnimation + LiquidGlassSurface
 * ========================================================================== */

export interface LiquidTabOption<T extends string = string> {
  id: T;
  label: string;
  badge?: string | number;
}

interface LiquidGlassSegmentedProps<T extends string> {
  options: Array<LiquidTabOption<T>>;
  activeId: T;
  onChange: (id: T) => void;
  theme: AppTheme;
  scrollProgress?: SharedValue<number>;
  height?: number;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}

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
  const endfield = isEndfieldTheme(theme);
  const [trackWidth, setTrackWidth] = useState(0);
  const [draggingUi, setDraggingUi] = useState(false);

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
  const scaleX = useSharedValue(1);
  const scaleY = useSharedValue(1);
  const lastSyncedIdx = useSharedValue(activeIdx);
  const prevIdxRef = useRef(activeIdx);

  useEffect(() => {
    const prevIdx = prevIdxRef.current;
    prevIdxRef.current = activeIdx;

    animIndex.value = withSpring(activeIdx, {
      stiffness: 1000,
      damping: 63.25,
      mass: 1,
    });

    if (prevIdx !== activeIdx) {
      scaleX.value = withSpring(1.16, { stiffness: 250, damping: 18.97, mass: 1 }, () => {
        scaleX.value = withSpring(1, { stiffness: 250, damping: 18.97, mass: 1 });
      });
      scaleY.value = withSpring(1.1, { stiffness: 250, damping: 22.14, mass: 1 }, () => {
        scaleY.value = withSpring(1, { stiffness: 250, damping: 22.14, mass: 1 });
      });
    }
  }, [activeIdx, animIndex, scaleX, scaleY]);

  useAnimatedReaction(
    () => (scrollProgress !== undefined ? scrollProgress.value : activeIdx),
    (curr, prev) => {
      if (isDragging.value || scrollProgress === undefined) return;
      const prevVal = prev === null ? lastSyncedIdx.value : prev;
      lastSyncedIdx.value = curr;
      const diff = Math.abs(curr - prevVal);
      if (diff > 0.002 && segWidth > 0) {
        const speedPx = diff * segWidth * 60;
        const st = algVelocityStretch(speedPx, 0.16);
        scaleX.value = withSpring(st.scaleX, { stiffness: 250, damping: 18.97, mass: 1 });
        scaleY.value = withSpring(st.scaleY, { stiffness: 250, damping: 22.14, mass: 1 });
      } else {
        scaleX.value = withSpring(1, { stiffness: 250, damping: 18.97, mass: 1 });
        scaleY.value = withSpring(1, { stiffness: 250, damping: 22.14, mass: 1 });
      }
    },
    [segWidth, activeIdx]
  );

  const commitIndex = (idx: number) => {
    setDraggingUi(false);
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
      runOnJS(setDraggingUi)(true);
      scaleX.value = withSpring(1.22, { stiffness: 250, damping: 18.97, mass: 1 });
      scaleY.value = withSpring(1.16, { stiffness: 250, damping: 22.14, mass: 1 });
    })
    .onUpdate((e) => {
      if (segWidth <= 0) return;
      const next = dragStartIdx.value + e.translationX / segWidth;
      animIndex.value = algClamp(next, 0, count - 1);
      const st = algVelocityStretch(e.velocityX, 0.16);
      scaleX.value = withSpring(1.14 * st.scaleX, { stiffness: 250, damping: 18.97, mass: 1 });
      scaleY.value = withSpring(1.12 * st.scaleY, { stiffness: 250, damping: 22.14, mass: 1 });
    })
    .onEnd((e) => {
      isDragging.value = false;
      scaleX.value = withSpring(1, { stiffness: 250, damping: 18.97, mass: 1 });
      scaleY.value = withSpring(1, { stiffness: 250, damping: 22.14, mass: 1 });
      const projected =
        animIndex.value +
        (Math.abs(e.velocityX) > 220 ? Math.sign(e.velocityX) * 0.35 : 0);
      const snapped = Math.max(0, Math.min(count - 1, Math.round(projected)));
      animIndex.value = withSpring(snapped, {
        stiffness: 1000,
        damping: 63.25,
        mass: 1,
      });
      runOnJS(commitIndex)(snapped);
    })
    .onFinalize(() => {
      isDragging.value = false;
      scaleX.value = withSpring(1, { stiffness: 250, damping: 18.97, mass: 1 });
      scaleY.value = withSpring(1, { stiffness: 250, damping: 22.14, mass: 1 });
      runOnJS(setDraggingUi)(false);
    });

  const pillStyle = useAnimatedStyle(() => {
    const idx =
      !isDragging.value && scrollProgress !== undefined
        ? scrollProgress.value
        : animIndex.value;
    const clamped = algClamp(idx, 0, count - 1);
    return {
      width: segWidth,
      transform: [
        { translateX: clamped * segWidth },
        { scaleX: scaleX.value },
        { scaleY: scaleY.value },
      ],
    };
  }, [segWidth, count]);

  // Per endfield-ui-skill: segmented control uses ink active pill (high contrast),
  // other themes use theme.primary.
  const activePillBg = endfield
    ? theme.isDark
      ? '#FFFA00'
      : '#161616'
    : theme.primary;
  const activeTextColor = endfield
    ? theme.isDark
      ? '#161616'
      : '#FFFFFF'
    : theme.textOnPrimary;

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
            borderRadius: endfield ? 10 : 999,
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
              styles.segPillWrap,
              { height: height - padding * 2 },
              pillStyle,
            ]}
          >
            <LiquidGlassSurface
              cornerRadius={endfield ? 8 : 999}
              refractionHeight={8}
              refractionAmount={16}
              chromaticAberration={draggingUi ? 1.0 : 0.6}
              highlightAlpha={draggingUi ? 1.2 : 0.82}
              pressProgress={draggingUi ? 1 : 0.15}
              isDark={theme.isDark}
              tintColor={activePillBg}
              surfaceColor={activePillBg}
              refractContent={draggingUi}
              style={styles.fillBox}
            />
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
                        color: active ? activeTextColor : theme.textSecondary,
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
                          color: active ? activeTextColor : theme.textMuted,
                          opacity: active ? 0.85 : 1,
                          fontFamily: theme.fontDisplay,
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
  options: Array<LiquidTabOption<T>>;
  activeIndex: number;
  onSelectIndex: (index: number) => void;
  scrollProgress?: SharedValue<number>;
  theme: AppTheme;
  height?: number;
  contentPaddingHorizontal?: number;
}

export function LiquidGlassTabStrip<T extends string>({
  options,
  activeIndex,
  onSelectIndex,
  scrollProgress,
  theme,
  height = 42,
  contentPaddingHorizontal = 16,
}: LiquidGlassTabStripProps<T>) {
  const endfield = isEndfieldTheme(theme);
  const scrollRef = useRef<ScrollView>(null);
  const [stripWidth, setStripWidth] = useState(0);
  const layoutsRef = useRef<Array<{ x: number; w: number }>>([]);
  const [measuredCount, setMeasuredCount] = useState(0);
  const prevIdxRef = useRef(activeIndex);

  const fallbackProgress = useSharedValue(activeIndex);
  const xsShared = useSharedValue<number[]>([]);
  const wsShared = useSharedValue<number[]>([]);
  const scaleX = useSharedValue(1);
  const scaleY = useSharedValue(1);
  const lastProg = useSharedValue(activeIndex);

  useEffect(() => {
    const prevIdx = prevIdxRef.current;
    prevIdxRef.current = activeIndex;

    fallbackProgress.value = withSpring(activeIndex, {
      stiffness: 1000,
      damping: 63.25,
      mass: 1,
    });

    if (prevIdx !== activeIndex) {
      scaleX.value = withSpring(1.18, { stiffness: 250, damping: 18.97, mass: 1 }, () => {
        scaleX.value = withSpring(1, { stiffness: 250, damping: 18.97, mass: 1 });
      });
      scaleY.value = withSpring(0.92, { stiffness: 250, damping: 22.14, mass: 1 }, () => {
        scaleY.value = withSpring(1, { stiffness: 250, damping: 22.14, mass: 1 });
      });
    }

    const lay = layoutsRef.current[activeIndex];
    if (lay && stripWidth > 0) {
      const targetX = Math.max(0, lay.x + lay.w / 2 - stripWidth / 2);
      scrollRef.current?.scrollTo({ x: targetX, animated: true });
    }
  }, [activeIndex, fallbackProgress, stripWidth, measuredCount, scaleX, scaleY]);

  useAnimatedReaction(
    () => (scrollProgress !== undefined ? scrollProgress.value : fallbackProgress.value),
    (curr, prev) => {
      const prevVal = prev === null ? lastProg.value : prev;
      lastProg.value = curr;
      const diff = Math.abs(curr - prevVal);
      if (diff > 0.002) {
        const speedPx = diff * 72 * 60;
        const st = algVelocityStretch(speedPx, 0.2);
        scaleX.value = withSpring(st.scaleX, { stiffness: 250, damping: 18.97, mass: 1 });
        scaleY.value = withSpring(st.scaleY, { stiffness: 250, damping: 22.14, mass: 1 });
      } else {
        scaleX.value = withSpring(1, { stiffness: 250, damping: 18.97, mass: 1 });
        scaleY.value = withSpring(1, { stiffness: 250, damping: 22.14, mass: 1 });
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
    return {
      opacity: 1,
      width,
      transform: [
        { translateX: tx },
        { scaleX: scaleX.value },
        { scaleY: scaleY.value },
      ],
    };
  });

  return (
    <View
      style={[
        styles.stripWrap,
        {
          height,
          borderBottomWidth: endfield ? 1 : 0,
          borderBottomColor: theme.border,
        },
      ]}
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
          {/* Native AGSL Liquid Glass Indicator Lens */}
          <Animated.View
            pointerEvents="none"
            style={[styles.stripPillWrap, pillAnimatedStyle]}
          >
            <LiquidGlassSurface
              cornerRadius={endfield ? 8 : 999}
              refractionHeight={9}
              refractionAmount={16}
              chromaticAberration={0.7}
              highlightAlpha={0.85}
              pressProgress={0.18}
              isDark={theme.isDark}
              tintColor={theme.primary}
              surfaceColor={theme.primary}
              style={styles.fillBox}
            />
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
                  {endfield && active ? `▪ ${opt.label}` : opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

/* ============================================================================
 * 2. LiquidGlassSwipePage & LiquidGlassContentTransition
 *    Kyant0 DampedDragAnimation asymmetric scaleX (250/18.97) / scaleY (250/22.14)
 * ========================================================================== */

interface LiquidGlassSwipePageProps {
  index: number;
  progress: SharedValue<number>;
  width: number;
  theme: AppTheme;
  children: React.ReactNode;
}

export const LiquidGlassSwipePage: React.FC<LiquidGlassSwipePageProps> = ({
  index,
  progress,
  width,
  children,
}) => {
  const stretchX = useSharedValue(1);
  const stretchY = useSharedValue(1);
  const lastProgress = useSharedValue(progress.value);

  useAnimatedReaction(
    () => progress.value,
    (curr, prev) => {
      const prevVal = prev === null ? lastProgress.value : prev;
      lastProgress.value = curr;
      const delta = curr - prevVal;
      const dist = Math.abs(curr - index);

      if (dist < 1.05 && Math.abs(delta) > 0.0006) {
        const speedPx = Math.abs(delta) * width * 60;
        const st = algVelocityStretch(speedPx, 0.048);
        stretchX.value = withSpring(st.scaleX, {
          stiffness: 250,
          damping: 18.97,
          mass: 1,
        });
        stretchY.value = withSpring(st.scaleY, {
          stiffness: 250,
          damping: 22.14,
          mass: 1,
        });
      } else {
        stretchX.value = withSpring(1, { stiffness: 250, damping: 18.97, mass: 1 });
        stretchY.value = withSpring(1, { stiffness: 250, damping: 22.14, mass: 1 });
      }
    },
    [index, width]
  );

  const pageStyle = useAnimatedStyle(() => {
    const dist = Math.min(1, Math.abs(progress.value - index));
    const depth = interpolate(dist, [0, 1], [1, 0.968], Extrapolation.CLAMP);
    const opacity = interpolate(dist, [0, 0.85, 1], [1, 0.92, 0.8], Extrapolation.CLAMP);
    return {
      opacity,
      transform: [
        { scaleX: stretchX.value * depth },
        { scaleY: stretchY.value * depth },
      ],
    };
  });

  return (
    <Animated.View style={[{ width, flex: 1 }, pageStyle]}>{children}</Animated.View>
  );
};

interface LiquidGlassContentTransitionProps {
  transitionKey: string;
  direction?: number;
  theme: AppTheme;
  children: React.ReactNode;
}

export const LiquidGlassContentTransition: React.FC<
  LiquidGlassContentTransitionProps
> = ({ transitionKey, direction = 1, children }) => {
  const translateX = useSharedValue(0);
  const scaleX = useSharedValue(1);
  const scaleY = useSharedValue(1);
  const opacity = useSharedValue(1);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    const dir = direction >= 0 ? 1 : -1;
    translateX.value = dir * 16;
    scaleX.value = 1.035;
    scaleY.value = 0.975;
    opacity.value = 0.82;

    translateX.value = withSpring(0, { stiffness: 1000, damping: 63.25, mass: 1 });
    scaleX.value = withSpring(1, { stiffness: 250, damping: 18.97, mass: 1 });
    scaleY.value = withSpring(1, { stiffness: 250, damping: 22.14, mass: 1 });
    opacity.value = withTiming(1, {
      duration: 220,
      easing: Easing.out(Easing.cubic),
    });
  }, [transitionKey, direction, translateX, scaleX, scaleY, opacity]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [
      { translateX: translateX.value },
      { scaleX: scaleX.value },
      { scaleY: scaleY.value },
    ],
  }));

  return <Animated.View style={[{ flex: 1 }, animStyle]}>{children}</Animated.View>;
};

/* ============================================================================
 * 3. LiquidGlassModalShell
 *    Kyant0 buoyant modal/sheet/fullscreen enter & exit with native AGSL glass shell
 * ========================================================================== */

export type LiquidModalVariant = 'dialog' | 'sheet' | 'fullscreen';

interface LiquidGlassModalShellProps {
  visible: boolean;
  onClose: () => void;
  variant: LiquidModalVariant;
  theme: AppTheme;
  inline?: boolean;
  backdropColor?: string;
  contentStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export const LiquidGlassModalShell: React.FC<LiquidGlassModalShellProps> = ({
  visible,
  onClose,
  variant,
  theme,
  inline = false,
  backdropColor,
  contentStyle,
  children,
}) => {
  const { height } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);

  const progress = useSharedValue(visible ? 1 : 0);
  const scaleX = useSharedValue(1);
  const scaleY = useSharedValue(1);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      progress.value = 0;
      scaleX.value = variant === 'dialog' ? 0.92 : 0.96;
      scaleY.value = variant === 'dialog' ? 0.96 : 1.04;

      progress.value = withSpring(1, { stiffness: 280, damping: 25.43, mass: 1 });
      scaleX.value = withSpring(1, { stiffness: 250, damping: 18.97, mass: 1 });
      scaleY.value = withSpring(1, { stiffness: 250, damping: 22.14, mass: 1 });
    } else if (mounted) {
      scaleX.value = withTiming(0.96, {
        duration: 170,
        easing: Easing.in(Easing.cubic),
      });
      scaleY.value = withTiming(0.98, {
        duration: 170,
        easing: Easing.in(Easing.cubic),
      });
      progress.value = withTiming(
        0,
        {
          duration: variant === 'fullscreen' ? 230 : 190,
          easing: Easing.in(Easing.cubic),
        },
        (finished) => {
          if (finished) {
            runOnJS(setMounted)(false);
          }
        }
      );
    }
  }, [visible, mounted, variant, progress, scaleX, scaleY]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  const containerStyle = useAnimatedStyle(() => {
    const p = progress.value;
    if (variant === 'dialog') {
      const ty = interpolate(p, [0, 1], [20, 0]);
      return {
        opacity: interpolate(p, [0, 0.3, 1], [0, 0.92, 1]),
        transform: [
          { translateY: ty },
          { scaleX: scaleX.value },
          { scaleY: scaleY.value },
        ],
      };
    }

    if (variant === 'sheet') {
      const ty = interpolate(p, [0, 1], [Math.min(height * 0.65, 420), 0]);
      return {
        opacity: interpolate(p, [0, 0.25, 1], [0.45, 1, 1]),
        transform: [
          { translateY: ty },
          { scaleX: scaleX.value },
          { scaleY: scaleY.value },
        ],
      };
    }

    const ty = interpolate(p, [0, 1], [height * 0.2, 0]);
    const radius = interpolate(p, [0, 0.85, 1], [28, 12, 0]);
    return {
      opacity: interpolate(p, [0, 0.28, 1], [0, 0.96, 1]),
      borderRadius: radius,
      overflow: 'hidden',
      transform: [
        { translateY: ty },
        { scaleX: scaleX.value },
        { scaleY: scaleY.value },
      ],
    };
  }, [variant, height]);

  if (!mounted) return null;

  const endfield = isEndfieldTheme(theme);
  const resolvedBackdrop =
    backdropColor ??
    (endfield
      ? theme.isDark
        ? 'rgba(0, 0, 0, 0.68)'
        : 'rgba(22, 22, 22, 0.50)'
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
        {variant === 'dialog' || variant === 'sheet' ? (
          <LiquidGlassSurface
            cornerRadius={variant === 'sheet' ? 22 : endfield ? 12 : 24}
            refractionHeight={12}
            refractionAmount={18}
            chromaticAberration={0.55}
            highlightAlpha={0.85}
            pressProgress={0.12}
            isDark={theme.isDark}
            surfaceColor="transparent"
            interactiveHighlight={false}
            style={{ flex: variant === 'sheet' ? 1 : undefined, width: '100%' }}
          >
            {children}
          </LiquidGlassSurface>
        ) : (
          children
        )}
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
  fillBox: {
    width: '100%',
    height: '100%',
  },
  segTrack: {
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
  },
  segPillWrap: {
    position: 'absolute',
    left: 3,
    top: 3,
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
    fontVariant: ['tabular-nums'],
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
  stripPillWrap: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    left: 0,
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
});
