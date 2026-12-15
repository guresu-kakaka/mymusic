import React, { useEffect, useState } from 'react';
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
  /** Optional override size (e.g. inside For You vertical discovery cards) */
  sizeOverride?: number;
}

interface AlbumWatercolorPalette {
  primary: string;
  secondary: string;
  detail: string;
}

const colorCache = new Map<string, AlbumWatercolorPalette>();

async function extractAlbumWatercolor(
  coverUrl: string,
  fallback: AlbumWatercolorPalette
): Promise<AlbumWatercolorPalette> {
  const hit = colorCache.get(coverUrl);
  if (hit) return hit;

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { getColors } = require('react-native-image-colors') as {
      getColors: (
        uri: string,
        cfg: { fallback: string; cache: boolean; key: string }
      ) => Promise<{
        vibrant?: string;
        lightVibrant?: string;
        darkVibrant?: string;
        dominant?: string;
        muted?: string;
        primary?: string;
        secondary?: string;
        detail?: string;
      }>;
    };
    const res = await getColors(coverUrl, {
      fallback: fallback.primary,
      cache: true,
      key: `wc_${coverUrl}`,
    });
    const palette: AlbumWatercolorPalette = {
      primary:
        res.vibrant || res.primary || res.dominant || fallback.primary,
      secondary:
        res.lightVibrant ||
        res.secondary ||
        res.muted ||
        res.dominant ||
        fallback.secondary,
      detail:
        res.darkVibrant || res.detail || res.dominant || fallback.detail,
    };
    colorCache.set(coverUrl, palette);
    return palette;
  } catch {
    return fallback;
  }
}

/**
 * Minimalist Watercolor-Swirl Vinyl Turntable (Image 2 / 图五 redesign):
 * - Extracts album cover's primary/secondary/detail colors into a luminous translucent watercolor platter
 * - Dual-speed layered rotation makes the watercolor pigment swirl naturally while playing
 * - Sleek frosted-glass tonearm pivots onto the disc when playing and lifts away when paused
 */
export const VinylTurntable: React.FC<VinylTurntableProps> = ({
  coverUrl,
  isPlaying,
  theme,
  sizeOverride,
}) => {
  const { width: screenWidth } = useWindowDimensions();
  const stageWidth = Math.min(screenWidth - 20, 368);
  const discSize = sizeOverride
    ? sizeOverride
    : Math.round(Math.min(stageWidth * 0.78, 272));
  const coverSize = Math.round(discSize * 0.56);
  const stageHeight = discSize + 30;

  const armWidth = 92;
  const armHeight = Math.round(discSize * 0.86);
  const pivotX = armWidth - 26;
  const pivotY = 26;

  const fallbackPalette: AlbumWatercolorPalette = {
    primary: theme.primary,
    secondary: theme.primaryLight || theme.secondary,
    detail: theme.secondary || theme.primary,
  };

  const [wc, setWc] = useState<AlbumWatercolorPalette>(fallbackPalette);

  useEffect(() => {
    let active = true;
    if (!coverUrl) {
      setWc(fallbackPalette);
      return;
    }
    void extractAlbumWatercolor(coverUrl, fallbackPalette).then((pal) => {
      if (active) setWc(pal);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coverUrl, theme.id]);

  const discRotation = useSharedValue(0);
  const washRotation = useSharedValue(0);
  const armAngle = useSharedValue(isPlaying ? 18 : -10);

  useEffect(() => {
    armAngle.value = withTiming(isPlaying ? 18 : -10, {
      duration: 420,
      easing: Easing.out(Easing.cubic),
    });

    if (isPlaying) {
      const startDisc = discRotation.value % 360;
      discRotation.value = startDisc;
      discRotation.value = withRepeat(
        withTiming(startDisc + 360, {
          duration: 21000,
          easing: Easing.linear,
        }),
        -1,
        false
      );

      const startWash = washRotation.value % 360;
      washRotation.value = startWash;
      washRotation.value = withRepeat(
        withTiming(startWash + 360, {
          duration: 32000,
          easing: Easing.linear,
        }),
        -1,
        false
      );
    } else {
      cancelAnimation(discRotation);
      cancelAnimation(washRotation);
    }
  }, [isPlaying, armAngle, discRotation, washRotation]);

  const discAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${discRotation.value}deg` }],
  }));

  const washAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${washRotation.value}deg` }],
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
  const grooveRadii = [0.94, 0.89, 0.84, 0.79, 0.74, 0.69, 0.64].map(
    (f) => outerR * f
  );

  const discLeft = Math.max(4, (stageWidth - discSize - 34) / 2);
  const basePlateColor = theme.isDark ? '#181A22' : '#F8F9FD';
  const grooveStroke = theme.isDark ? '#FFFFFF' : '#FFFFFF';
  const rimStroke = theme.isDark
    ? 'rgba(255, 255, 255, 0.22)'
    : 'rgba(255, 255, 255, 0.85)';

  return (
    <View style={[styles.stage, { width: stageWidth, height: stageHeight }]}>
      {/* Soft diffused watercolor outer aura */}
      <View
        style={[
          styles.outerAura,
          {
            width: discSize + 22,
            height: discSize + 22,
            borderRadius: (discSize + 22) / 2,
            left: discLeft - 11,
            backgroundColor: theme.isDark
              ? 'rgba(255,255,255,0.03)'
              : 'rgba(255,255,255,0.45)',
            shadowColor: wc.primary,
          },
        ]}
      >
        {/* Rotating Platter Base + Watercolor Swirl Layer A */}
        <Animated.View
          style={[
            styles.discWrap,
            {
              width: discSize,
              height: discSize,
              borderRadius: discSize / 2,
              backgroundColor: basePlateColor,
            },
            discAnimatedStyle,
          ]}
        >
          <Svg width={discSize} height={discSize} style={StyleSheet.absoluteFill}>
            <Defs>
              {/* Main soft translucent vinyl disc wash */}
              <RadialGradient id="wcBase" cx="50%" cy="50%" r="52%">
                <Stop
                  offset="0%"
                  stopColor={wc.primary}
                  stopOpacity={theme.isDark ? '0.62' : '0.46'}
                />
                <Stop
                  offset="55%"
                  stopColor={wc.secondary}
                  stopOpacity={theme.isDark ? '0.38' : '0.32'}
                />
                <Stop
                  offset="85%"
                  stopColor={wc.primary}
                  stopOpacity={theme.isDark ? '0.24' : '0.18'}
                />
                <Stop
                  offset="100%"
                  stopColor={basePlateColor}
                  stopOpacity={theme.isDark ? '0.92' : '0.86'}
                />
              </RadialGradient>

              {/* Watercolor pigment blob 1 (top-left swirl) */}
              <RadialGradient id="wcBlob1" cx="28%" cy="24%" r="48%">
                <Stop
                  offset="0%"
                  stopColor={wc.primary}
                  stopOpacity={theme.isDark ? '0.72' : '0.58'}
                />
                <Stop
                  offset="60%"
                  stopColor={wc.secondary}
                  stopOpacity={theme.isDark ? '0.28' : '0.22'}
                />
                <Stop offset="100%" stopColor={wc.primary} stopOpacity="0" />
              </RadialGradient>

              {/* Watercolor pigment blob 2 (bottom-right swirl) */}
              <RadialGradient id="wcBlob2" cx="76%" cy="74%" r="46%">
                <Stop
                  offset="0%"
                  stopColor={wc.detail}
                  stopOpacity={theme.isDark ? '0.64' : '0.48'}
                />
                <Stop
                  offset="55%"
                  stopColor={wc.primary}
                  stopOpacity={theme.isDark ? '0.24' : '0.18'}
                />
                <Stop offset="100%" stopColor={wc.detail} stopOpacity="0" />
              </RadialGradient>

              {/* Delicate pearlescent sheen */}
              <LinearGradient id="wcSheen" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop
                  offset="0%"
                  stopColor="#FFFFFF"
                  stopOpacity={theme.isDark ? '0.22' : '0.62'}
                />
                <Stop offset="34%" stopColor="#FFFFFF" stopOpacity="0.04" />
                <Stop offset="66%" stopColor="#FFFFFF" stopOpacity="0.02" />
                <Stop
                  offset="100%"
                  stopColor="#FFFFFF"
                  stopOpacity={theme.isDark ? '0.18' : '0.48'}
                />
              </LinearGradient>
            </Defs>

            <Circle cx={cx} cy={cy} r={outerR} fill="url(#wcBase)" />
            <Circle cx={cx} cy={cy} r={outerR} fill="url(#wcBlob1)" />
            <Circle cx={cx} cy={cy} r={outerR} fill="url(#wcBlob2)" />
            <Circle cx={cx} cy={cy} r={outerR} fill="url(#wcSheen)" />

            {grooveRadii.map((r, i) => (
              <Circle
                key={i}
                cx={cx}
                cy={cy}
                r={r}
                fill="none"
                stroke={grooveStroke}
                strokeOpacity={
                  theme.isDark
                    ? i % 2 === 0
                      ? 0.12
                      : 0.05
                    : i % 2 === 0
                      ? 0.42
                      : 0.2
                }
                strokeWidth={0.9}
              />
            ))}

            <Circle
              cx={cx}
              cy={cy}
              r={outerR - 0.6}
              fill="none"
              stroke={rimStroke}
              strokeWidth={1.4}
            />
          </Svg>

          {/* Secondary Watercolor Wash Layer (rotates at offset speed for fluid watercolor drift) */}
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, washAnimatedStyle]}
          >
            <Svg width={discSize} height={discSize}>
              <Defs>
                <RadialGradient id="wcDriftA" cx="72%" cy="26%" r="44%">
                  <Stop
                    offset="0%"
                    stopColor={wc.secondary}
                    stopOpacity={theme.isDark ? '0.46' : '0.44'}
                  />
                  <Stop offset="100%" stopColor={wc.secondary} stopOpacity="0" />
                </RadialGradient>
                <RadialGradient id="wcDriftB" cx="24%" cy="76%" r="42%">
                  <Stop
                    offset="0%"
                    stopColor="#FFFFFF"
                    stopOpacity={theme.isDark ? '0.16' : '0.52'}
                  />
                  <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Circle cx={cx} cy={cy} r={outerR} fill="url(#wcDriftA)" />
              <Circle cx={cx} cy={cy} r={outerR} fill="url(#wcDriftB)" />
            </Svg>
          </Animated.View>

          {/* Center Album Art (cleanly embedded in the watercolor platter) */}
          <View
            style={[
              styles.coverRing,
              {
                width: coverSize + 6,
                height: coverSize + 6,
                borderRadius: (coverSize + 6) / 2,
                borderColor: theme.isDark
                  ? 'rgba(255,255,255,0.22)'
                  : 'rgba(255,255,255,0.82)',
                shadowColor: wc.primary,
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
                <Ionicons name="musical-notes" size={44} color={wc.primary} />
              )}
            </View>
          </View>
        </Animated.View>
      </View>

      {/* Minimalist Frosted-Glass Tonearm (Image 2 / 图五 style) */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.armContainer,
          {
            width: armWidth,
            height: armHeight,
            right: Math.max(0, (stageWidth - discSize - 34) / 2 - 14),
            top: 4,
          },
          armAnimatedStyle,
        ]}
      >
        <Svg width={armWidth} height={armHeight} viewBox={`0 0 ${armWidth} ${armHeight}`}>
          <Defs>
            <LinearGradient id="glassRod" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop
                offset="0%"
                stopColor={theme.isDark ? '#E4E7F2' : '#FFFFFF'}
                stopOpacity="0.95"
              />
              <Stop
                offset="50%"
                stopColor={theme.isDark ? '#A8B0C4' : '#CFD5E6'}
                stopOpacity="0.9"
              />
              <Stop
                offset="100%"
                stopColor={theme.isDark ? '#D9DEEC' : '#F4F6FC'}
                stopOpacity="0.95"
              />
            </LinearGradient>
            <LinearGradient id="glassHead" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop
                offset="0%"
                stopColor="#FFFFFF"
                stopOpacity={theme.isDark ? '0.78' : '0.96'}
              />
              <Stop
                offset="100%"
                stopColor={wc.secondary}
                stopOpacity={theme.isDark ? '0.62' : '0.45'}
              />
            </LinearGradient>
          </Defs>

          {/* Subtle frosted top counterweight tab */}
          <Rect
            x={pivotX - 3.5}
            y={2}
            width={7}
            height={14}
            rx={3.5}
            fill="url(#glassHead)"
          />

          {/* Slender gently curved metallic-glass tonearm rod */}
          <Path
            d={`M ${pivotX} ${pivotY + 10} L ${pivotX} ${armHeight * 0.62} Q ${pivotX} ${armHeight * 0.77} ${pivotX - 18} ${armHeight * 0.87}`}
            fill="none"
            stroke="url(#glassRod)"
            strokeWidth={4.2}
            strokeLinecap="round"
          />
          <Path
            d={`M ${pivotX - 0.8} ${pivotY + 12} L ${pivotX - 0.8} ${armHeight * 0.61} Q ${pivotX - 0.8} ${armHeight * 0.75} ${pivotX - 17} ${armHeight * 0.85}`}
            fill="none"
            stroke="#FFFFFF"
            strokeOpacity={0.75}
            strokeWidth={1.1}
            strokeLinecap="round"
          />

          {/* Translucent watercolor-tinted frosted pivot disc */}
          <Circle
            cx={pivotX}
            cy={pivotY}
            r={16}
            fill="url(#glassHead)"
            stroke={theme.isDark ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.9)'}
            strokeWidth={1.3}
          />
          <Circle
            cx={pivotX}
            cy={pivotY}
            r={6.5}
            fill={wc.primary}
            fillOpacity={theme.isDark ? 0.5 : 0.25}
          />

          {/* Minimalist frosted rectangular cartridge */}
          <Rect
            x={pivotX - 28}
            y={armHeight * 0.82}
            width={15}
            height={25}
            rx={4.5}
            fill="url(#glassHead)"
            stroke={theme.isDark ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.92)'}
            strokeWidth={1.2}
            transform={`rotate(24 ${pivotX - 20} ${armHeight * 0.88})`}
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
  outerAura: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.28,
    shadowRadius: 26,
    elevation: 8,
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
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 4,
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
  armContainer: {
    position: 'absolute',
    zIndex: 10,
  },
});
