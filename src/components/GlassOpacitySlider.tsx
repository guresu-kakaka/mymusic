import React, { useMemo, useRef, useState } from 'react';
import {
  GestureResponderEvent,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AppTheme, isEndfieldTheme } from '@/theme/themes';
import { I18nKey, useI18n } from '@/i18n';

interface GlassOpacitySliderProps {
  value: number; // 10..90
  onChange: (nextValue: number) => void;
  theme: AppTheme;
}

const MIN_VAL = 10;
const MAX_VAL = 90;

const PRESETS: Array<{ labelKey: I18nKey; value: number }> = [
  { labelKey: 'theme.presetSolid', value: 20 },
  { labelKey: 'theme.presetMedium', value: 45 },
  { labelKey: 'theme.presetClear', value: 65 },
  { labelKey: 'theme.presetUltra', value: 82 },
];

export const GlassOpacitySlider: React.FC<GlassOpacitySliderProps> = ({
  value,
  onChange,
  theme,
}) => {
  const { t } = useI18n();
  const endfield = isEndfieldTheme(theme);
  const clamped = Math.max(MIN_VAL, Math.min(MAX_VAL, Math.round(value)));
  const [trackWidth, setTrackWidth] = useState(240);
  const trackWidthRef = useRef(240);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const updateFromX = (locationX: number) => {
    const w = Math.max(1, trackWidthRef.current);
    const ratio = Math.max(0, Math.min(1, locationX / w));
    const next = Math.round(MIN_VAL + ratio * (MAX_VAL - MIN_VAL));
    onChangeRef.current(next);
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt: GestureResponderEvent) => {
          updateFromX(evt.nativeEvent.locationX);
        },
        onPanResponderMove: (evt: GestureResponderEvent) => {
          updateFromX(evt.nativeEvent.locationX);
        },
      }),
    []
  );

  const ratio = (clamped - MIN_VAL) / (MAX_VAL - MIN_VAL);
  const thumbLeft = Math.max(0, Math.min(trackWidth - 18, ratio * trackWidth - 9));

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={[styles.label, { color: theme.textSecondary }]}>
          {t('theme.glassOpacity')}
        </Text>
        <View
          style={[
            styles.valuePill,
            {
              backgroundColor: theme.primarySoft,
              borderRadius: endfield ? 0 : 999,
            },
          ]}
        >
          <Text style={[styles.valueText, { color: theme.primary }]}>
            {clamped}%
          </Text>
        </View>
      </View>

      {/* Draggable & tappable track */}
      <View
        style={styles.sliderTouchArea}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 20) {
            trackWidthRef.current = w;
            setTrackWidth(w);
          }
        }}
        {...panResponder.panHandlers}
      >
        <View
          pointerEvents="none"
          style={[
            styles.trackBg,
            {
              backgroundColor: theme.border,
              borderRadius: endfield ? 0 : 3,
            },
          ]}
        >
          <View
            style={[
              styles.trackFill,
              {
                width: `${ratio * 100}%`,
                backgroundColor: theme.primary,
                borderRadius: endfield ? 0 : 3,
              },
            ]}
          />
        </View>
        <View
          pointerEvents="none"
          style={[
            styles.thumb,
            {
              left: thumbLeft,
              backgroundColor: theme.primary,
              borderColor: theme.surfaceElevated,
              borderRadius: endfield ? 0 : 9,
            },
          ]}
        />
      </View>

      {/* Quick preset chips */}
      <View style={styles.presetsRow}>
        {PRESETS.map((p) => {
          const active = Math.abs(clamped - p.value) <= 4;
          return (
            <Pressable
              key={p.value}
              onPress={() => onChange(p.value)}
              style={[
                styles.presetChip,
                {
                  backgroundColor: active ? theme.primarySoft : theme.surface,
                  borderColor: active ? theme.primary : theme.border,
                  borderRadius: endfield ? 0 : 999,
                },
              ]}
            >
              <Text
                style={[
                  styles.presetText,
                  {
                    color: active ? theme.primary : theme.textSecondary,
                    fontWeight: active ? '800' : '600',
                  },
                ]}
              >
                {t(p.labelKey)} {p.value}%
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: 8,
    paddingTop: 6,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
  },
  valuePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  valueText: {
    fontSize: 11,
    fontWeight: '800',
  },
  sliderTouchArea: {
    height: 28,
    justifyContent: 'center',
    position: 'relative',
  },
  trackBg: {
    height: 6,
    width: '100%',
    overflow: 'hidden',
  },
  trackFill: {
    height: '100%',
  },
  thumb: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderWidth: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  presetsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  presetChip: {
    flex: 1,
    paddingVertical: 5,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetText: {
    fontSize: 10.5,
  },
});
