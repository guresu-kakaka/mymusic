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
import { AppTheme } from '@/theme/themes';

interface VinylTurntableProps {
  coverUrl?: string | null;
  isPlaying: boolean;
  theme: AppTheme;
}

/**
 * Multi-theme vinyl record turntable with physical pivoting tonearm.
 * - Playing: tonearm swings smoothly onto the grooves & disc spins continuously.
 * - Paused: tonearm lifts away from the platter & disc freezes at its current angle.
 */
export const VinylTurntable: React.FC<VinylTurntableProps> = ({
  coverUrl,
  isPlaying,
  theme,
}) => {
  const { width: screenWidth } = useWindowDimensions();
  const stageWidth = Math.min(screenWidth - 28, 356);
  const discSize = Math.round(Math.min(stageWidth * 0.74, 256));
  const coverSize = Math.round(discSize * 0.56);
  const stageHeight = discSize + 28;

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

  // Per-theme vinyl material palette
  const palette =
    theme.vinylStyle === 'endfieldLight'
      ? {
          haloBg: 'rgba(22, 22, 22, 0.04)',
          haloBorder: '#161616',
          discStops: ['#262626', '#161616', '#0F0F0F', '#2E2E2E'],
          grooveColor: '#FFFA00',
          grooveOpHigh: 0.22,
          grooveOpLow: 0.08,
          rimStroke: '#161616',
          coverRingBorder: '#FFFA00',
          armStops: ['#5C5C5C', '#161616', '#3A3A3A', '#161616'],
          pivotOuter: '#161616',
          pivotInner: '#FFFA00',
          headshellBg: '#161616',
          headshellAccent: '#FFFA00',
          centerRing: '#FFFA00',
          spindleBg: '#F4F4F2',
          spindleBorder: '#161616',
        }
      : theme.vinylStyle === 'endfieldDark'
        ? {
            haloBg: 'rgba(255, 250, 0, 0.05)',
            haloBorder: '#353535',
            discStops: ['#2B2B2B', '#1C1C1C', '#111111', '#343434'],
            grooveColor: '#FFFA00',
            grooveOpHigh: 0.24,
            grooveOpLow: 0.09,
            rimStroke: '#FFFA00',
            coverRingBorder: '#FFFA00',
            armStops: ['#EDEDED', '#A3A3A3', '#5C5C5C', '#EDEDED'],
            pivotOuter: '#2E2E2E',
            pivotInner: '#FFFA00',
            headshellBg: '#222222',
            headshellAccent: '#FFFA00',
            centerRing: '#FFFA00',
            spindleBg: '#191919',
            spindleBorder: '#FFFA00',
          }
        : theme.vinylStyle === 'eva01'
      ? {
          haloBg: 'rgba(148, 43, 43, 0.10)',
          haloBorder: 'rgba(190, 162, 110, 0.34)',
          discStops: ['#1D2027', '#14171D', '#0B0D10', '#252932'],
          grooveColor: '#BEA26E',
          grooveOpHigh: 0.16,
          grooveOpLow: 0.07,
          rimStroke: 'rgba(190, 162, 110, 0.45)',
          coverRingBorder: 'rgba(148, 43, 43, 0.78)',
          armStops: ['#D4BC8B', '#BEA26E', '#8A734A', '#D4BC8B'],
          pivotOuter: '#1D2027',
          pivotInner: '#942B2B',
          headshellBg: '#1D2027',
          headshellAccent: '#942B2B',
          stylusColor: '#B03A3A',
        }
      : theme.vinylStyle === 'lavender'
      ? {
          haloBg: 'rgba(255, 255, 255, 0.24)',
          haloBorder: 'rgba(255, 255, 255, 0.45)',
          discStops: ['#47387D', '#2F235C', '#241A4A', '#564396'],
          grooveColor: '#FFFFFF',
          grooveOpHigh: 0.14,
          grooveOpLow: 0.07,
          rimStroke: 'rgba(255, 255, 255, 0.42)',
          coverRingBorder: 'rgba(255, 255, 255, 0.52)',
          armStops: ['#FFFFFF', '#ECE7FF', '#CFC3F7', '#FBF9FF'],
          pivotOuter: '#FFFFFF',
          pivotInner: '#896BF7',
          headshellBg: '#F6F3FF',
          headshellAccent: '#7D5CF6',
          stylusColor: '#FF7E79',
        }
      : theme.vinylStyle === 'ivoryGold'
        ? {
            haloBg: 'rgba(194, 150, 64, 0.12)',
            haloBorder: 'rgba(194, 150, 64, 0.34)',
            discStops: ['#F2E6CC', '#E2CFA6', '#D2BA89', '#F8F0DC'],
            grooveColor: '#7C5E26',
            grooveOpHigh: 0.2,
            grooveOpLow: 0.1,
            rimStroke: 'rgba(194, 150, 64, 0.65)',
            coverRingBorder: 'rgba(194, 150, 64, 0.75)',
            armStops: ['#F7E6BE', '#D7AF5A', '#A87D2A', '#F1DB9F'],
            pivotOuter: '#EAD39B',
            pivotInner: '#B83A32',
            headshellBg: '#D4AB55',
            headshellAccent: '#B83A32',
            stylusColor: '#B83A32',
          }
        : {
            haloBg: 'rgba(215, 175, 90, 0.08)',
            haloBorder: 'rgba(215, 175, 90, 0.24)',
            discStops: ['#1F1C17', '#13110E', '#090807', '#262119'],
            grooveColor: '#E5C374',
            grooveOpHigh: 0.14,
            grooveOpLow: 0.06,
            rimStroke: 'rgba(215, 175, 90, 0.38)',
            coverRingBorder: 'rgba(215, 175, 90, 0.55)',
            armStops: ['#F4DC9E', '#D5AB53', '#8E6B24', '#E8C87A'],
            pivotOuter: '#2A241A',
            pivotInner: '#D7AF5A',
            headshellBg: '#2A2319',
            headshellAccent: '#D6453A',
            stylusColor: '#D6453A',
          };

  return (
    <View style={[styles.stage, { width: stageWidth, height: stageHeight }]}>
      <View
        style={[
          styles.platterHalo,
          {
            width: discSize + 18,
            height: discSize + 18,
            borderRadius: (discSize + 18) / 2,
            left: Math.max(4, (stageWidth - discSize - 46) / 2),
            backgroundColor: palette.haloBg,
            borderColor: palette.haloBorder,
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
          <Svg width={discSize} height={discSize} style={StyleSheet.absoluteFill}>
            <Defs>
              <RadialGradient id="vinylBase" cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor={palette.discStops[0]} />
                <Stop offset="58%" stopColor={palette.discStops[1]} />
                <Stop offset="85%" stopColor={palette.discStops[2]} />
                <Stop offset="100%" stopColor={palette.discStops[3]} />
              </RadialGradient>
              <LinearGradient id="vinylSheen" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
                <Stop offset="26%" stopColor="#FFFFFF" stopOpacity="0.02" />
                <Stop offset="50%" stopColor="#000000" stopOpacity="0" />
                <Stop offset="74%" stopColor="#FFFFFF" stopOpacity="0.04" />
                <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.18" />
              </LinearGradient>
            </Defs>

            <Circle cx={cx} cy={cy} r={outerR} fill="url(#vinylBase)" />
            <Circle cx={cx} cy={cy} r={outerR} fill="url(#vinylSheen)" />

            {grooveRadii.map((r, i) => (
              <Circle
                key={i}
                cx={cx}
                cy={cy}
                r={r}
                fill="none"
                stroke={palette.grooveColor}
                strokeOpacity={i % 2 === 0 ? palette.grooveOpHigh : palette.grooveOpLow}
                strokeWidth={1}
              />
            ))}

            <Circle
              cx={cx}
              cy={cy}
              r={outerR - 0.5}
              fill="none"
              stroke={palette.rimStroke}
              strokeWidth={1.3}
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
                borderColor: palette.coverRingBorder,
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
                  backgroundColor: theme.surfaceSoft,
                },
              ]}
            >
              {coverUrl ? (
                <Image
                  source={{ uri: coverUrl }}
                  style={styles.coverImage}
                  contentFit="cover"
                  transition={220}
                />
              ) : (
                <Ionicons name="musical-notes" size={44} color={theme.primary} />
              )}
              <View style={styles.spindleOuter}>
                <View style={styles.spindleInner} />
              </View>
            </View>
          </View>
        </Animated.View>
      </View>

      {/* Physical Pivoting Tonearm */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.armContainer,
          {
            width: armWidth,
            height: armHeight,
            right: Math.max(0, (stageWidth - discSize - 46) / 2 - 12),
            top: 2,
          },
          armAnimatedStyle,
        ]}
      >
        <Svg width={armWidth} height={armHeight} viewBox={`0 0 ${armWidth} ${armHeight}`}>
          <Defs>
            <LinearGradient id="armMetal" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor={palette.armStops[0]} />
              <Stop offset="45%" stopColor={palette.armStops[1]} />
              <Stop offset="75%" stopColor={palette.armStops[2]} />
              <Stop offset="100%" stopColor={palette.armStops[3]} />
            </LinearGradient>
          </Defs>

          {/* Counterweight */}
          <Rect
            x={pivotX - 4}
            y={4}
            width={8}
            height={14}
            rx={3}
            fill="url(#armMetal)"
          />

          {/* Arm tube with realistic headshell bend */}
          <Path
            d={`M ${pivotX} ${pivotY + 8} L ${pivotX} ${armHeight * 0.64} Q ${pivotX} ${armHeight * 0.77} ${pivotX - 18} ${armHeight * 0.87}`}
            fill="none"
            stroke="url(#armMetal)"
            strokeWidth={5.5}
            strokeLinecap="round"
          />
          <Path
            d={`M ${pivotX - 1} ${pivotY + 12} L ${pivotX - 1} ${armHeight * 0.63} Q ${pivotX - 1} ${armHeight * 0.75} ${pivotX - 17} ${armHeight * 0.85}`}
            fill="none"
            stroke="#FFFFFF"
            strokeOpacity={0.5}
            strokeWidth={1.2}
            strokeLinecap="round"
          />

          {/* Pivot Gimbal Base */}
          <Circle
            cx={pivotX}
            cy={pivotY}
            r={16}
            fill={palette.pivotOuter}
            stroke="rgba(128,128,128,0.22)"
            strokeWidth={1.5}
          />
          <Circle cx={pivotX} cy={pivotY} r={10} fill="url(#armMetal)" />
          <Circle cx={pivotX} cy={pivotY} r={4.5} fill={palette.pivotInner} />

          {/* Cartridge / Headshell */}
          <Rect
            x={pivotX - 30}
            y={armHeight * 0.82}
            width={17}
            height={28}
            rx={5}
            fill={palette.headshellBg}
            stroke={palette.headshellAccent}
            strokeWidth={1.3}
            transform={`rotate(24 ${pivotX - 21} ${armHeight * 0.88})`}
          />
          <Line
            x1={pivotX - 24}
            y1={armHeight * 0.85}
            x2={pivotX - 27}
            y2={armHeight * 0.91}
            stroke={palette.stylusColor}
            strokeWidth={2.2}
            strokeLinecap="round"
          />
        </Svg>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  stage: {
    alignSelf: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  platterHalo: {
    position: 'absolute',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.24,
    shadowRadius: 24,
    elevation: 10,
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
  },
  coverCircle: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  spindleOuter: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(16, 18, 24, 0.82)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  spindleInner: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#EAECEF',
  },
  armContainer: {
    position: 'absolute',
    zIndex: 10,
  },
});
