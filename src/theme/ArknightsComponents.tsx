import React, { useState } from 'react';
import {
  LayoutChangeEvent,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import Svg, { Line, Path, Polygon, Rect } from 'react-native-svg';
import { AKColors, AKFonts, AKSpacing } from './tokens';

interface ChamferCardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  cutSize?: number;
  borderColor?: string;
  backgroundColor?: string;
  accentColor?: string;
  showBrackets?: boolean;
  onPress?: () => void;
}

export const ChamferCard: React.FC<ChamferCardProps> = ({
  children,
  style,
  contentStyle,
  cutSize = 12,
  borderColor = AKColors.border,
  backgroundColor = AKColors.bgPanel,
  accentColor,
  showBrackets = true,
  onPress,
}) => {
  const [size, setSize] = useState({ width: 0, height: 0 });

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== size.width || height !== size.height) {
      setSize({ width, height });
    }
  };

  const w = size.width;
  const h = size.height;
  const c = Math.min(cutSize, Math.floor(Math.min(w, h) / 3));

  const points =
    w > 0 && h > 0
      ? `${c},0 ${w},0 ${w},${h - c} ${w - c},${h} 0,${h} 0,${c}`
      : '';

  const inner = (
    <View style={[styles.chamferWrapper, style]} onLayout={onLayout}>
      {w > 0 && h > 0 && (
        <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
          <Polygon
            points={points}
            fill={backgroundColor}
            stroke={borderColor}
            strokeWidth={1}
          />
          {accentColor ? (
            <Rect x={0} y={c} width={3} height={Math.max(0, h - c)} fill={accentColor} />
          ) : null}
          {showBrackets ? (
            <>
              <Path
                d={`M ${w - 10} 2 L ${w - 2} 2 L ${w - 2} 10`}
                stroke={accentColor ?? AKColors.cyan}
                strokeWidth={1.5}
                fill="none"
              />
              <Path
                d={`M 2 ${h - 10} L 2 ${h - 2} L 10 ${h - 2}`}
                stroke={accentColor ?? AKColors.cyan}
                strokeWidth={1.5}
                fill="none"
              />
            </>
          ) : null}
        </Svg>
      )}
      <View style={[styles.chamferContent, contentStyle]}>{children}</View>
    </View>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [pressed && styles.pressed]}
      >
        {inner}
      </Pressable>
    );
  }
  return inner;
};

interface HazardBarProps {
  height?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
}

export const HazardBar: React.FC<HazardBarProps> = ({
  height = 6,
  color = AKColors.yellow,
  style,
}) => {
  const [width, setWidth] = useState(0);
  const stripeCount = Math.ceil(width / 12) + 2;

  return (
    <View
      style={[{ height, overflow: 'hidden', backgroundColor: AKColors.bgDeep }, style]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      {width > 0 && (
        <Svg width={width} height={height}>
          {Array.from({ length: stripeCount }).map((_, idx) => {
            const x = idx * 12 - height;
            return (
              <Line
                key={idx}
                x1={x}
                y1={height}
                x2={x + height}
                y2={0}
                stroke={color}
                strokeWidth={4}
                strokeOpacity={0.75}
              />
            );
          })}
        </Svg>
      )}
    </View>
  );
};

interface TacticalBadgeProps {
  label: string;
  tone?: 'cyan' | 'yellow' | 'danger' | 'success' | 'neutral';
}

export const TacticalBadge: React.FC<TacticalBadgeProps> = ({
  label,
  tone = 'cyan',
}) => {
  const palette = {
    cyan: { bg: AKColors.cyanDim, fg: AKColors.cyanBright, border: AKColors.cyan },
    yellow: { bg: AKColors.yellowDim, fg: AKColors.yellow, border: AKColors.yellow },
    danger: { bg: AKColors.dangerDim, fg: AKColors.danger, border: AKColors.danger },
    success: { bg: AKColors.successDim, fg: AKColors.success, border: AKColors.success },
    neutral: { bg: AKColors.bgElevated, fg: AKColors.textSecondary, border: AKColors.border },
  }[tone];

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: palette.bg, borderColor: palette.border },
      ]}
    >
      <Text style={[styles.badgeText, { color: palette.fg }]}>{label}</Text>
    </View>
  );
};

interface SectionHeaderProps {
  title: string;
  code: string;
  rightElement?: React.ReactNode;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  code,
  rightElement,
}) => (
  <View style={styles.sectionHeader}>
    <View style={styles.sectionLeft}>
      <View style={styles.sectionAccent} />
      <View>
        <Text style={styles.sectionCode}>{code}</Text>
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
    </View>
    {rightElement}
  </View>
);

interface TacticalButtonProps {
  label: string;
  sublabel?: string;
  onPress: () => void;
  variant?: 'primary' | 'accent' | 'outline' | 'danger';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const TacticalButton: React.FC<TacticalButtonProps> = ({
  label,
  sublabel,
  onPress,
  variant = 'primary',
  disabled = false,
  style,
}) => {
  const variantStyles = {
    primary: {
      bg: AKColors.yellow,
      fg: AKColors.textInverse,
      border: AKColors.yellow,
    },
    accent: {
      bg: AKColors.cyan,
      fg: AKColors.textInverse,
      border: AKColors.cyanBright,
    },
    outline: {
      bg: AKColors.bgSurface,
      fg: AKColors.textPrimary,
      border: AKColors.borderStrong,
    },
    danger: {
      bg: AKColors.dangerDim,
      fg: AKColors.danger,
      border: AKColors.danger,
    },
  }[variant];

  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: variantStyles.bg,
          borderColor: variantStyles.border,
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      <Text style={[styles.buttonLabel, { color: variantStyles.fg }]}>{label}</Text>
      {sublabel ? (
        <Text style={[styles.buttonSublabel, { color: variantStyles.fg }]}>
          {sublabel}
        </Text>
      ) : null}
    </Pressable>
  );
};

export const StatusDot: React.FC<{ active?: boolean; color?: string }> = ({
  active = true,
  color = AKColors.cyan,
}) => (
  <View
    style={[
      styles.statusDot,
      { backgroundColor: active ? color : AKColors.textMuted },
    ]}
  />
);

export const GridBackdrop: React.FC = () => (
  <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <Svg width="100%" height="100%">
      {Array.from({ length: 18 }).map((_, i) => (
        <Line
          key={`h-${i}`}
          x1="0"
          y1={i * 48}
          x2="100%"
          y2={i * 48}
          stroke={AKColors.gridLine}
          strokeWidth={1}
        />
      ))}
      {Array.from({ length: 10 }).map((_, i) => (
        <Line
          key={`v-${i}`}
          x1={i * 48}
          y1="0"
          x2={i * 48}
          y2="100%"
          stroke={AKColors.gridLine}
          strokeWidth={1}
        />
      ))}
    </Svg>
  </View>
);

const styles = StyleSheet.create({
  chamferWrapper: {
    position: 'relative',
  },
  chamferContent: {
    padding: AKSpacing.md,
  },
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.99 }],
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    alignSelf: 'flex-start',
    transform: [{ skewX: '-10deg' }],
  },
  badgeText: {
    fontFamily: AKFonts.mono,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
    transform: [{ skewX: '10deg' }],
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: AKSpacing.sm,
  },
  sectionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionAccent: {
    width: 4,
    height: 26,
    backgroundColor: AKColors.cyan,
  },
  sectionCode: {
    fontFamily: AKFonts.mono,
    fontSize: 10,
    color: AKColors.textMuted,
    letterSpacing: 1.2,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: AKColors.textPrimary,
    letterSpacing: 0.4,
  },
  button: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLabel: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  buttonSublabel: {
    fontFamily: AKFonts.mono,
    fontSize: 9,
    opacity: 0.75,
    marginTop: 2,
  },
  statusDot: {
    width: 7,
    height: 7,
  },
});
