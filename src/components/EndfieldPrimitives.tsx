import React, { useState } from 'react';
import {
  LayoutChangeEvent,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import Svg, { Defs, Line, Pattern, Polygon, Rect } from 'react-native-svg';
import { AppTheme } from '@/theme/themes';

/**
 * Endfield 3px tri-colour strip (magenta / yellow / mint)
 * Per endfield-ui-skill: used at screen start and under detail titles.
 */
export const EndfieldTriStrip: React.FC<{ style?: StyleProp<ViewStyle> }> = ({
  style,
}) => (
  <View style={[styles.triRow, style]}>
    <View style={[styles.triSeg, { backgroundColor: '#FF00F0' }]} />
    <View style={[styles.triSeg, { backgroundColor: '#FFFA00' }]} />
    <View style={[styles.triSeg, { backgroundColor: '#00FFA2' }]} />
  </View>
);

/**
 * Endfield `// EYEBROW` + bold Chinese title header with optional real tabular metadata.
 */
export const EndfieldSectionHeader: React.FC<{
  eyebrow: string;
  title: string;
  meta?: string;
  theme: AppTheme;
  style?: StyleProp<ViewStyle>;
}> = ({ eyebrow, title, meta, theme, style }) => (
  <View style={[styles.sectionHeader, { borderBottomColor: theme.border }, style]}>
    <View style={{ flex: 1 }}>
      <Text
        style={[
          styles.eyebrow,
          { color: theme.textSecondary, fontFamily: theme.fontDisplay },
        ]}
        numberOfLines={1}
      >
        // {eyebrow.toUpperCase()}
      </Text>
      <Text
        style={[
          styles.sectionTitle,
          { color: theme.textPrimary, fontFamily: theme.fontHeading },
        ]}
        numberOfLines={1}
      >
        {title}
      </Text>
    </View>
    {meta ? (
      <Text
        style={[
          styles.metaText,
          { color: theme.textSecondary, fontFamily: theme.fontDisplay },
        ]}
        numberOfLines={1}
      >
        {meta}
      </Text>
    ) : null}
  </View>
);

/**
 * Endfield chamfered cut-corner container (bottom-right cut by `cut` px).
 * Guarantees internal right/bottom safe padding so text never collides with the chamfer.
 */
export const EndfieldChamferBox: React.FC<{
  cut?: number;
  fillColor: string;
  strokeColor?: string;
  strokeWidth?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}> = ({
  cut = 8,
  fillColor,
  strokeColor = 'transparent',
  strokeWidth = 1,
  style,
  children,
}) => {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const handleLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (Math.abs(width - size.w) > 0.5 || Math.abs(height - size.h) > 0.5) {
      setSize({ w: width, h: height });
    }
  };

  const w = size.w;
  const h = size.h;
  const c = Math.min(cut, Math.min(w, h) * 0.42);
  const points =
    w > 0 && h > 0
      ? `0,0 ${w},0 ${w},${Math.max(0, h - c)} ${Math.max(0, w - c)},${h} 0,${h}`
      : '';

  return (
    <View onLayout={handleLayout} style={[styles.chamferRoot, style]}>
      {w > 0 && h > 0 ? (
        <Svg
          width={w}
          height={h}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        >
          <Polygon
            points={points}
            fill={fillColor}
            stroke={strokeColor}
            strokeWidth={strokeColor === 'transparent' ? 0 : strokeWidth}
          />
        </Svg>
      ) : null}
      {children}
    </View>
  );
};

/**
 * Endfield 45-degree ink hatching band (22% opacity, 1.5px stroke, 6.5px period).
 */
export const EndfieldHatchBand: React.FC<{
  theme: AppTheme;
  height?: number;
  style?: StyleProp<ViewStyle>;
}> = ({ theme, height = 10, style }) => {
  const [w, setW] = useState(0);
  const ink = theme.isDark ? '#EDEDED' : '#161616';
  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[{ height, overflow: 'hidden' }, style]}
      pointerEvents="none"
    >
      {w > 0 ? (
        <Svg width={w} height={height}>
          <Defs>
            <Pattern
              id="efHatch45"
              width="9.2"
              height="9.2"
              patternUnits="userSpaceOnUse"
            >
              <Line
                x1="0"
                y1="9.2"
                x2="9.2"
                y2="0"
                stroke={ink}
                strokeOpacity="0.22"
                strokeWidth="1.5"
              />
            </Pattern>
          </Defs>
          <Rect x="0" y="0" width={w} height={height} fill="url(#efHatch45)" />
        </Svg>
      ) : null}
    </View>
  );
};

/**
 * Endfield numbered index badge (`No.01` / `01`) with bottom-right cut corner.
 */
export const EndfieldIndexTag: React.FC<{
  label: string;
  active?: boolean;
  theme: AppTheme;
}> = ({ label, active = false, theme }) => (
  <EndfieldChamferBox
    cut={6}
    fillColor={active ? '#FFFA00' : theme.isDark ? '#3A3A3A' : '#161616'}
    style={styles.indexTag}
  >
    <Text
      style={[
        styles.indexTagText,
        {
          color: active ? '#161616' : theme.isDark ? '#EDEDED' : '#FFFFFF',
          fontFamily: theme.fontDisplay,
        },
      ]}
    >
      {label}
    </Text>
  </EndfieldChamferBox>
);

const styles = StyleSheet.create({
  triRow: {
    flexDirection: 'row',
    height: 3,
    width: '100%',
  },
  triSeg: {
    flex: 1,
    height: '100%',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingBottom: 8,
    borderBottomWidth: 1,
    gap: 10,
  },
  eyebrow: {
    fontSize: 10.5,
    fontWeight: '600',
    letterSpacing: 1.6,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '800',
    marginTop: 1,
  },
  metaText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  chamferRoot: {
    position: 'relative',
  },
  indexTag: {
    paddingHorizontal: 8,
    paddingRight: 11,
    paddingVertical: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexTagText: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.9,
    fontVariant: ['tabular-nums'],
  },
});
