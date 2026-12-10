import React, { useEffect, useState } from 'react';
import {
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { AppTheme, isEndfieldTheme } from '@/theme/themes';
import { algClamp, algPanelOffset } from '@/motion/liquidGlassMotion';
import { LiquidGlassSurface } from './LiquidGlassSurface';

export interface LiquidBottomTabItem<T extends string = string> {
  key: T;
  label: string;
  eyebrow: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconOutline: keyof typeof Ionicons.glyphMap;
}

interface LiquidBottomTabsProps<T extends string> {
  items: Array<LiquidBottomTabItem<T>>;
  activeKey: T;
  onSelect: (key: T) => void;
  theme: AppTheme;
}

/**
 * Port of `Kyant0/AndroidLiquidGlass` `LiquidBottomTabs.kt` + `DampedDragAnimation.kt`:
 * - Native AGSL Liquid Glass floating dock bar with damped `panelOffset` (±4dp elastic drift).
 * - Draggable Liquid Glass refractive indicator lens (`pressedScale = 1.24`, asymmetric
 *   `scaleX` 250/18.97 & `scaleY` 250/22.14 springs, chromatic dispersion while dragging).
 * - In Endfield themes: renders wide Saira uppercase eyebrow (`// HOME`, `// ARCHIVE`) over
 *   bold Chinese labels with `#FFFA00` acid yellow signal indicator inside the refractive lens.
 */
export function LiquidBottomTabs<T extends string>({
  items,
  activeKey,
  onSelect,
  theme,
}: LiquidBottomTabsProps<T>) {
  const endfield = isEndfieldTheme(theme);
  const [barWidth, setBarWidth] = useState(0);
  const [draggingUi, setDraggingUi] = useState(false);

  const count = Math.max(1, items.length);
  const activeIdx = Math.max(
    0,
    items.findIndex((i) => i.key === activeKey)
  );
  const pad = 4;
  const tabWidth = Math.max(0, (barWidth - pad * 2) / count);

  const animIndex = useSharedValue(activeIdx);
  const panelDragOffset = useSharedValue(0);
  const scaleX = useSharedValue(1);
  const scaleY = useSharedValue(1);
  const barScale = useSharedValue(1);
  const dragStartIdx = useSharedValue(activeIdx);

  useEffect(() => {
    animIndex.value = withSpring(activeIdx, {
      stiffness: 1000,
      damping: 63.25,
      mass: 1,
    });
  }, [activeIdx, animIndex]);

  const commitIndex = (idx: number) => {
    setDraggingUi(false);
    const clamped = Math.max(0, Math.min(items.length - 1, idx));
    const item = items[clamped];
    if (item && item.key !== activeKey) {
      onSelect(item.key);
    }
  };

  const panGesture = Gesture.Pan()
    .activeOffsetX([-6, 6])
    .failOffsetY([-18, 18])
    .onBegin(() => {
      dragStartIdx.value = animIndex.value;
      runOnJS(setDraggingUi)(true);
      scaleX.value = withSpring(1.22, { stiffness: 250, damping: 18.97, mass: 1 });
      scaleY.value = withSpring(1.18, { stiffness: 250, damping: 22.14, mass: 1 });
      barScale.value = withSpring(1.022, { stiffness: 300, damping: 20, mass: 1 });
    })
    .onUpdate((e) => {
      if (tabWidth <= 0) return;
      const next = algClamp(
        dragStartIdx.value + e.translationX / tabWidth,
        0,
        count - 1
      );
      animIndex.value = next;
      panelDragOffset.value = e.translationX;
      const velStretch = Math.min(Math.abs(e.velocityX) / 2800, 0.16);
      scaleX.value = withSpring(1.22 + velStretch, {
        stiffness: 250,
        damping: 18.97,
        mass: 1,
      });
      scaleY.value = withSpring(1.18 - velStretch * 0.4, {
        stiffness: 250,
        damping: 22.14,
        mass: 1,
      });
    })
    .onEnd((e) => {
      const projected =
        animIndex.value +
        (Math.abs(e.velocityX) > 220 ? Math.sign(e.velocityX) * 0.32 : 0);
      const target = Math.max(0, Math.min(count - 1, Math.round(projected)));
      animIndex.value = withSpring(target, {
        stiffness: 1000,
        damping: 63.25,
        mass: 1,
      });
      panelDragOffset.value = withSpring(0, {
        stiffness: 300,
        damping: 34.64,
        mass: 1,
      });
      scaleX.value = withSpring(1, { stiffness: 250, damping: 18.97, mass: 1 });
      scaleY.value = withSpring(1, { stiffness: 250, damping: 22.14, mass: 1 });
      barScale.value = withSpring(1, { stiffness: 300, damping: 24, mass: 1 });
      runOnJS(commitIndex)(target);
    })
    .onFinalize(() => {
      panelDragOffset.value = withSpring(0, {
        stiffness: 300,
        damping: 34.64,
        mass: 1,
      });
      scaleX.value = withSpring(1, { stiffness: 250, damping: 18.97, mass: 1 });
      scaleY.value = withSpring(1, { stiffness: 250, damping: 22.14, mass: 1 });
      barScale.value = withSpring(1, { stiffness: 300, damping: 24, mass: 1 });
      runOnJS(setDraggingUi)(false);
    });

  const barAnimStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: algPanelOffset(panelDragOffset.value, barWidth) },
      { scale: barScale.value },
    ],
  }), [barWidth]);

  const indicatorAnimStyle = useAnimatedStyle(() => ({
    width: tabWidth,
    transform: [
      { translateX: animIndex.value * tabWidth },
      { scaleX: scaleX.value },
      { scaleY: scaleY.value },
    ],
  }), [tabWidth]);

  const handleTap = (idx: number, key: T) => {
    scaleX.value = withSpring(1.16, { stiffness: 250, damping: 18.97, mass: 1 }, () => {
      scaleX.value = withSpring(1, { stiffness: 250, damping: 18.97, mass: 1 });
    });
    scaleY.value = withSpring(1.12, { stiffness: 250, damping: 22.14, mass: 1 }, () => {
      scaleY.value = withSpring(1, { stiffness: 250, damping: 22.14, mass: 1 });
    });
    onSelect(key);
  };

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View
        onLayout={(e: LayoutChangeEvent) => setBarWidth(e.nativeEvent.layout.width)}
        style={[styles.outerWrap, barAnimStyle]}
      >
        <LiquidGlassSurface
          cornerRadius={endfield ? 16 : 999}
          refractionHeight={14}
          refractionAmount={22}
          chromaticAberration={0.75}
          highlightAlpha={0.95}
          pressProgress={draggingUi ? 1 : 0.12}
          isDark={theme.isDark}
          surfaceColor={
            endfield
              ? theme.isDark
                ? 'rgba(30, 30, 32, 0.86)'
                : 'rgba(255, 255, 255, 0.86)'
              : theme.dockBg
          }
          style={[
            styles.glassBar,
            {
              borderWidth: endfield ? 1 : 0,
              borderColor: theme.border,
            },
          ]}
        >
          {/* Active Refractive Indicator Lens */}
          {tabWidth > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={[styles.indicatorWrap, indicatorAnimStyle]}
            >
              <LiquidGlassSurface
                cornerRadius={endfield ? 12 : 999}
                refractionHeight={10}
                refractionAmount={18}
                chromaticAberration={draggingUi ? 1.1 : 0.65}
                highlightAlpha={draggingUi ? 1.25 : 0.9}
                pressProgress={draggingUi ? 1 : 0.2}
                isDark={theme.isDark}
                tintColor={theme.primary}
                surfaceColor={
                  endfield
                    ? '#FFFA00'
                    : theme.isDark
                      ? 'rgba(255, 255, 255, 0.16)'
                      : theme.primarySoft
                }
                refractContent={draggingUi}
                style={styles.indicatorLens}
              />
            </Animated.View>
          ) : null}

          <View style={styles.tabRow}>
            {items.map((item, idx) => {
              const active = item.key === activeKey;
              const iconColor = active
                ? endfield
                  ? '#161616'
                  : theme.dockActive
                : theme.dockInactive;
              const textColor = active
                ? endfield
                  ? '#161616'
                  : theme.dockActive
                : theme.dockInactive;

              return (
                <Pressable
                  key={item.key}
                  onPress={() => handleTap(idx, item.key)}
                  style={styles.tabBtn}
                >
                  <Ionicons
                    name={active ? item.icon : item.iconOutline}
                    size={20}
                    color={iconColor}
                  />
                  {endfield ? (
                    <View style={styles.efLabelCol}>
                      <Text
                        style={[
                          styles.efEyebrow,
                          {
                            color: textColor,
                            opacity: active ? 0.78 : 0.6,
                            fontFamily: theme.fontDisplay,
                          },
                        ]}
                        numberOfLines={1}
                      >
                        // {item.eyebrow}
                      </Text>
                      <Text
                        style={[
                          styles.tabLabel,
                          { color: textColor, fontWeight: active ? '800' : '600' },
                        ]}
                        numberOfLines={1}
                      >
                        {item.label}
                      </Text>
                    </View>
                  ) : (
                    <Text
                      style={[
                        styles.tabLabel,
                        { color: textColor, fontWeight: active ? '800' : '600' },
                      ]}
                      numberOfLines={1}
                    >
                      {item.label}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        </LiquidGlassSurface>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  outerWrap: {
    marginHorizontal: 14,
    marginTop: 4,
    marginBottom: 4,
  },
  glassBar: {
    height: 54,
    padding: 4,
    position: 'relative',
    justifyContent: 'center',
  },
  indicatorWrap: {
    position: 'absolute',
    left: 4,
    top: 4,
    bottom: 4,
  },
  indicatorLens: {
    width: '100%',
    height: '100%',
  },
  tabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: '100%',
  },
  tabBtn: {
    flex: 1,
    height: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  efLabelCol: {
    alignItems: 'flex-start',
  },
  efEyebrow: {
    fontSize: 8.5,
    fontWeight: '700',
    letterSpacing: 1.1,
    lineHeight: 10,
  },
  tabLabel: {
    fontSize: 12.5,
    letterSpacing: 0.3,
  },
});
