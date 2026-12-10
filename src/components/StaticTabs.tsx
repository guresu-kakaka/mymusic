import React, { useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { AppTheme, isEndfieldTheme } from '@/theme/themes';

export interface StaticTabOption<T extends string = string> {
  id: T;
  label: string;
  badge?: string | number;
}

interface StaticSegmentedProps<T extends string> {
  options: Array<StaticTabOption<T>>;
  activeId: T;
  onChange: (id: T) => void;
  theme: AppTheme;
  height?: number;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}

/**
 * Clean, zero-animation segmented control. Instant state switching, crisp theme colors.
 */
export function StaticSegmented<T extends string>({
  options,
  activeId,
  onChange,
  theme,
  height = 38,
  style,
  compact = false,
}: StaticSegmentedProps<T>) {
  const endfield = isEndfieldTheme(theme);
  const activeBg = endfield
    ? theme.isDark
      ? '#FFFA00'
      : '#161616'
    : theme.primary;
  const activeText = endfield
    ? theme.isDark
      ? '#161616'
      : '#FFFFFF'
    : theme.textOnPrimary;

  return (
    <View
      style={[
        styles.segTrack,
        {
          height,
          borderRadius: endfield ? 0 : 999,
          backgroundColor: theme.surfaceSoft,
          borderColor: theme.border,
        },
        style,
      ]}
    >
      {options.map((opt) => {
        const active = opt.id === activeId;
        return (
          <Pressable
            key={opt.id}
            onPress={() => onChange(opt.id)}
            style={[
              styles.segBtn,
              {
                borderRadius: endfield ? 0 : 999,
                backgroundColor: active ? activeBg : 'transparent',
              },
            ]}
          >
            <View style={styles.segLabelRow}>
              <Text
                numberOfLines={1}
                style={[
                  styles.segText,
                  {
                    fontSize: compact ? 11.5 : 13,
                    color: active ? activeText : theme.textSecondary,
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
                      color: active ? activeText : theme.textMuted,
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
  );
}

interface StaticTabStripProps<T extends string> {
  options: Array<StaticTabOption<T>>;
  activeIndex: number;
  onSelectIndex: (index: number) => void;
  theme: AppTheme;
  height?: number;
  contentPaddingHorizontal?: number;
}

/**
 * Clean, zero-animation category strip matching the 19:45 screenshot:
 * solid active pill, transparent inactive tabs, no spring/scale motion.
 */
export function StaticTabStrip<T extends string>({
  options,
  activeIndex,
  onSelectIndex,
  theme,
  height = 42,
  contentPaddingHorizontal = 16,
}: StaticTabStripProps<T>) {
  const endfield = isEndfieldTheme(theme);
  const scrollRef = useRef<ScrollView>(null);
  const [stripWidth, setStripWidth] = useState(0);
  const layoutsRef = useRef<Array<{ x: number; w: number }>>([]);

  useEffect(() => {
    const lay = layoutsRef.current[activeIndex];
    if (lay && stripWidth > 0) {
      const targetX = Math.max(0, lay.x + lay.w / 2 - stripWidth / 2);
      scrollRef.current?.scrollTo({ x: targetX, animated: false });
    }
  }, [activeIndex, stripWidth]);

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
        {options.map((opt, idx) => {
          const active = idx === activeIndex;
          return (
            <Pressable
              key={opt.id}
              onLayout={(e) => {
                layoutsRef.current[idx] = {
                  x: e.nativeEvent.layout.x,
                  w: e.nativeEvent.layout.width,
                };
              }}
              onPress={() => onSelectIndex(idx)}
              style={[
                styles.stripTab,
                {
                  borderRadius: endfield ? 0 : 999,
                  backgroundColor: active ? theme.primary : 'transparent',
                },
              ]}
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
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  segTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 3,
    borderWidth: 1,
    gap: 2,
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
    gap: 6,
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
