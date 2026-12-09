import React, { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { AKColors } from '@/theme/tokens';

interface VinylTurntableProps {
  coverUrl?: string | null;
  isPlaying: boolean;
  accentColor?: string;
}

/**
 * Classic glossy black vinyl record turntable with physical pivoting tonearm.
 * - Playing: tonearm swings onto the vinyl grooves and disc spins continuously.
 * - Paused: tonearm lifts/swings away from the disc and disc holds its current angle.
 */
export const VinylTurntable: React.FC<VinylTurntableProps> = ({
  coverUrl,
  isPlaying,
  accentColor = AKColors.cyan,
}) => {
  const { width: screenWidth } = useWindowDimensions();
  const stageWidth = Math.min(screenWidth - 28, 356);
  const discSize = Math.round(Math.min(stageWidth * 0.74, 258));
  const coverSize = Math.round(discSize * 0.56);
  const stageHeight = discSize + 28;

  // Arm SVG dimensions & pivot coordinate
  const armWidth = 96;
  const armHeight = Math.round(discSize * 0.88);
  const pivotX = armWidth - 26;
  const pivotY = 26;

  const discRotation = useSharedValue(0);
  const armAngle = useSharedValue(isPlaying ? 21 : -8);

  useEffect(() => {
    armAngle.value = withTiming(isPlaying ? 21 : -8, {
      duration: 420,
      easing: Easing.out(Easing.cubic),
    });

    if (isPlaying) {
      const startDeg = discRotation.value % 360;
      discRotation.value = startDeg;
      discRotation.value = withRepeat(
        withTiming(startDeg + 360, {
          duration: 22000,
          easing: Easing.linear,
        }),
        -1,
        false
      );
    } else {
      cancelAnimation(discRotation);
    }
  }, [isPlaying, armAngle, discRotation]);

  const discAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${discRotation.value}deg` }],
  }));

  // Pivot around (pivotX, pivotY) inside the arm view
  const dx = pivotX - armWidth / 2;
  const dy = pivotY - armHeight / 2;

  const armAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: dx },
      { translateY: dy },
      { rotate: `${armAngle.value}deg` },
      { translateX: -dx },
      { translateY: -dy },
    ],
  }));

  const cx = discSize / 2;
  const cy = discSize / 2;
  const outerR = discSize / 2 - 2;
  const grooveRadii = [0.93, 0.87, 0.81, 0.75, 0.69, 0.63].map((f) => outerR * f);

  return (
    <View style={[styles.stage, { width: stageWidth, height: stageHeight }]}>
      {/* Left-centered Vinyl Platter */}
      <View
        style={[
          styles.platterHalo,
          {
            width: discSize + 16,
            height: discSize + 16,
            borderRadius: (discSize + 16) / 2,
            left: Math.max(4, (stageWidth - discSize - 46) / 2),
          },
        ]}
      >
        <Animated.View
          style={[
            styles.discWrap,
            {
              width: discSize,
              height: discSize,
              borderRadius: discSize / 2,
            },
            discAnimatedStyle,
          ]}
        >
          {/* Glossy Black Vinyl SVG with Grooves & Specular Sheen */}
          <Svg width={discSize} height={discSize} style={StyleSheet.absoluteFill}>
            <Defs>
              <RadialGradient id="vinylBase" cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor="#1A1D22" />
                <Stop offset="58%" stopColor="#121418" />
                <Stop offset="84%" stopColor="#090A0D" />
                <Stop offset="100%" stopColor="#1F242B" />
              </RadialGradient>
              <LinearGradient id="vinylSheen" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.16" />
                <Stop offset="26%" stopColor="#FFFFFF" stopOpacity="0.02" />
                <Stop offset="50%" stopColor="#000000" stopOpacity="0.0" />
                <Stop offset="74%" stopColor="#FFFFFF" stopOpacity="0.03" />
                <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.14" />
              </LinearGradient>
            </Defs>

            <Circle cx={cx} cy={cy} r={outerR} fill="url(#vinylBase)" />
            <Circle cx={cx} cy={cy} r={outerR} fill="url(#vinylSheen)" />

            {/* Concentric vinyl micro-grooves */}
            {grooveRadii.map((r, i) => (
              <Circle
                key={i}
                cx={cx}
                cy={cy}
                r={r}
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity={i % 2 === 0 ? 0.08 : 0.045}
                strokeWidth={1}
              />
            ))}

            {/* Outer bevel rim */}
            <Circle
              cx={cx}
              cy={cy}
              r={outerR - 0.5}
              fill="none"
              stroke="rgba(255,255,255,0.18)"
              strokeWidth={1.2}
            />
          </Svg>

          {/* Center Album Art Label */}
          <View
            style={[
              styles.coverRing,
              {
                width: coverSize + 6,
                height: coverSize + 6,
                borderRadius: (coverSize + 6) / 2,
                borderColor: `${accentColor}66`,
              },
            ]}
          >
            <View
              style={[
                styles.coverCircle,
                {
                  width: coverSize,
                  height: coverSize,
                  borderRadius: coverSize / 2,
                },
              ]}
            >
              {coverUrl ? (
                <Image
                  source={{ uri: coverUrl }}
                  style={styles.coverImage}
                  contentFit="cover"
                />
              ) : (
                <View style={styles.coverPlaceholder}>
                  <Ionicons name="musical-notes" size={44} color={AKColors.cyan} />
                </View>
              )}
              {/* Center Spindle Hole */}
              <View style={styles.spindleOuter}>
                <View style={styles.spindleInner} />
              </View>
            </View>
          </View>
        </Animated.View>
      </View>

      {/* Right-side Pivoting Metallic Tonearm (唱臂 & 唱头) */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.armContainer,
          {
            width: armWidth,
            height: armHeight,
            right: Math.max(0, (stageWidth - discSize - 68) / 2),
            top: 4,
          },
          armAnimatedStyle,
        ]}
      >
        <Svg width={armWidth} height={armHeight}>
          <Defs>
            <LinearGradient id="armMetal" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#94A3B8" />
              <Stop offset="45%" stopColor="#F1F5F9" />
              <Stop offset="100%" stopColor="#64748B" />
            </LinearGradient>
            <LinearGradient id="headShell" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#E2E8F0" />
              <Stop offset="100%" stopColor="#94A3B8" />
            </LinearGradient>
          </Defs>

          {/* Counterweight top stem */}
          <Rect
            x={pivotX - 4}
            y={3}
            width={8}
            height={14}
            rx={3}
            fill="url(#armMetal)"
          />

          {/* Main metallic arm shaft curving slightly inward toward headshell */}
          <Path
            d={`M ${pivotX} ${pivotY + 12} L ${pivotX} ${armHeight - 66} Q ${pivotX} ${
              armHeight - 48
            } ${pivotX - 11} ${armHeight - 36}`}
            stroke="url(#armMetal)"
            strokeWidth={5.5}
            strokeLinecap="round"
            fill="none"
          />
          {/* Subtle inner specular line on shaft */}
          <Line
            x1={pivotX - 1}
            y1={pivotY + 14}
            x2={pivotX - 1}
            y2={armHeight - 66}
            stroke="rgba(255,255,255,0.55)"
            strokeWidth={1.2}
          />

          {/* Pivot Gimbal Base */}
          <Circle
            cx={pivotX}
            cy={pivotY}
            r={16}
            fill="#1E242D"
            stroke="#94A3B8"
            strokeWidth={2}
          />
          <Circle cx={pivotX} cy={pivotY} r={10} fill="#E2E8F0" />
          <Circle cx={pivotX} cy={pivotY} r={4} fill="#334155" />

          {/* Stylus Headshell (唱头) */}
          <Rect
            x={pivotX - 24}
            y={armHeight - 40}
            width={16}
            height={30}
            rx={4}
            transform={`rotate(24 ${pivotX - 16} ${armHeight - 25})`}
            fill="url(#headShell)"
            stroke="#475569"
            strokeWidth={1}
          />
          {/* Headshell LED accent */}
          <Circle
            cx={pivotX - 18}
            cy={armHeight - 16}
            r={2.5}
            fill={isPlaying ? AKColors.yellow : '#64748B'}
          />
        </Svg>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  stage: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  platterHalo: {
    position: 'absolute',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.55,
    shadowRadius: 18,
    elevation: 12,
  },
  discWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  coverRing: {
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0B0D10',
  },
  coverCircle: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#151920',
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  coverPlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  spindleOuter: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(13,15,18,0.85)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  spindleInner: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#090B0E',
  },
  armContainer: {
    position: 'absolute',
    zIndex: 20,
  },
});
