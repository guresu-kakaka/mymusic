import React, { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Defs,
  Line,
  Path,
  Pattern,
  Polygon,
  Rect,
} from 'react-native-svg';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const EVA_EMBLEM = require('../../assets/eva-emblem.png');

const SERIF_FONT = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'serif',
});

const MONO_FONT = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

const TOTAL_SEGMENTS = 16;

interface FlowingHazardStripProps {
  width: number;
  height?: number;
  reverse?: boolean;
}

/**
 * Seamlessly flowing crimson/obsidian diagonal caution stripe strip
 * (matches the top & bottom yellow-boxed regions of Reference Image 4).
 */
const FlowingHazardStrip: React.FC<FlowingHazardStripProps> = ({
  width,
  height = 14,
  reverse = false,
}) => {
  const period = 24;
  const offset = useSharedValue(0);

  useEffect(() => {
    offset.value = 0;
    offset.value = withRepeat(
      withTiming(reverse ? period : -period, {
        duration: 900,
        easing: Easing.linear,
      }),
      -1,
      false
    );
  }, [offset, reverse]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.value }],
  }));

  const extendedWidth = width + period * 3;
  const stripeCount = Math.ceil(extendedWidth / period) + 2;

  return (
    <View style={[styles.hazardClip, { width, height }]}>
      <Animated.View
        style={[
          {
            width: extendedWidth,
            height,
            marginLeft: -period,
          },
          animatedStyle,
        ]}
      >
        <Svg width={extendedWidth} height={height}>
          <Rect x="0" y="0" width={extendedWidth} height={height} fill="#0F1013" />
          {Array.from({ length: stripeCount }).map((_, i) => {
            const x = i * period;
            const skew = height * 0.9;
            return (
              <Polygon
                key={i}
                points={`${x},${height} ${x + skew},0 ${x + skew + 10},0 ${x + 10},${height}`}
                fill="#7D1E22"
              />
            );
          })}
        </Svg>
      </Animated.View>
    </View>
  );
};

interface EvaBootSplashProps {
  appReady: boolean;
  onFinished: () => void;
}

/**
 * Full-screen EVA-01 Audio Boot Screen matching Reference Images 3 & 4:
 * - Top & bottom crimson/black diagonal caution bands flow continuously
 * - Center segmented progress bar animates 0% -> 100% with live sync percentage
 * - Tap anywhere to skip immediately once ready
 */
export const EvaBootSplash: React.FC<EvaBootSplashProps> = ({
  appReady,
  onFinished,
}) => {
  const { width, height } = useWindowDimensions();
  const [percent, setPercent] = useState(0);
  const fadeOpacity = useSharedValue(1);
  const emblemPulse = useSharedValue(0.96);

  useEffect(() => {
    emblemPulse.value = withRepeat(
      withTiming(1.02, { duration: 1100, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );
  }, [emblemPulse]);

  useEffect(() => {
    const startTime = Date.now();
    const durationMs = 2100;
    const timer = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const ratio = Math.min(1, elapsed / durationMs);
      // Slight tactical stepped easing (0 -> 100)
      const eased = 1 - Math.pow(1 - ratio, 1.85);
      const nextPct = Math.min(100, Math.round(eased * 100));
      setPercent(nextPct);
      if (ratio >= 1) {
        clearInterval(timer);
      }
    }, 45);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (percent >= 100 && appReady) {
      const t = setTimeout(() => {
        fadeOpacity.value = withTiming(0, { duration: 320 });
        setTimeout(onFinished, 340);
      }, 220);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [percent, appReady, fadeOpacity, onFinished]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: fadeOpacity.value,
  }));

  const emblemAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: emblemPulse.value }],
  }));

  const filledSegments = Math.round((percent / 100) * TOTAL_SEGMENTS);
  const sideHazardWidth = Math.max(46, Math.floor((width - 196) / 2));

  return (
    <Animated.View style={[styles.overlay, containerStyle]}>
      <Pressable
        style={styles.pressWrap}
        onPress={() => {
          if (appReady) {
            fadeOpacity.value = withTiming(0, { duration: 180 });
            setTimeout(onFinished, 190);
          }
        }}
      >
        {/* Background Tech Filigree: Hexagons, Vertical Rulers & Side HUD Borders */}
        <Svg
          width={width}
          height={height}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        >
          <Defs>
            <Pattern
              id="bootHex"
              width="34"
              height="30"
              patternUnits="userSpaceOnUse"
            >
              <Path
                d="M8.5 1 L25.5 1 L33 15 L25.5 29 L8.5 29 L1 15 Z"
                fill="none"
                stroke="#8A734A"
                strokeOpacity="0.16"
                strokeWidth="0.9"
              />
            </Pattern>
          </Defs>

          {/* Subtle top-right & lower-left hex clusters matching Image 3 */}
          <Rect
            x={width * 0.62}
            y={height * 0.08}
            width={width * 0.36}
            height={height * 0.16}
            fill="url(#bootHex)"
          />
          <Rect
            x={width * 0.02}
            y={height * 0.72}
            width={width * 0.3}
            height={height * 0.14}
            fill="url(#bootHex)"
          />

          {/* Left & Right symmetric vertical precision ruler scales */}
          <Line
            x1="20"
            y1={height * 0.16}
            x2="20"
            y2={height * 0.84}
            stroke="#8A734A"
            strokeOpacity="0.32"
            strokeWidth="1"
          />
          <Line
            x1={width - 20}
            y1={height * 0.16}
            x2={width - 20}
            y2={height * 0.84}
            stroke="#8A734A"
            strokeOpacity="0.32"
            strokeWidth="1"
          />
          {Array.from({ length: 21 }).map((_, idx) => {
            const y = height * 0.34 + idx * ((height * 0.3) / 20);
            const major = idx % 5 === 0;
            return (
              <React.Fragment key={idx}>
                <Line
                  x1="28"
                  y1={y}
                  x2={major ? 44 : 36}
                  y2={y}
                  stroke="#BEA26E"
                  strokeOpacity={major ? 0.52 : 0.25}
                  strokeWidth={major ? 1.4 : 1}
                />
                <Line
                  x1={width - 28}
                  y1={y}
                  x2={width - (major ? 44 : 36)}
                  y2={y}
                  stroke="#BEA26E"
                  strokeOpacity={major ? 0.52 : 0.25}
                  strokeWidth={major ? 1.4 : 1}
                />
              </React.Fragment>
            );
          })}
        </Svg>

        <SafeAreaView style={styles.safeInner} edges={['top', 'bottom']}>
          {/* TOP YELLOW BOX: Flowing Caution Stripes Flanking Header Title */}
          <View style={styles.topBandWrap}>
            <View style={styles.topBandRow}>
              <FlowingHazardStrip width={sideHazardWidth} height={15} />
              <View style={styles.topTitleCenter}>
                <Text style={styles.topMainTitle}>初号機 音響システム</Text>
              </View>
              <FlowingHazardStrip width={sideHazardWidth} height={15} reverse />
            </View>
            <View style={styles.topSubBadge}>
              <Text style={styles.topSubTitle}>特務機関音響</Text>
            </View>
          </View>

          {/* HERO TITLE: 音響再生装置 / 初号機 〇一 */}
          <View style={styles.heroTitleBlock}>
            <Text style={styles.heroMainTitle}>音響再生装置</Text>
            <Text style={styles.heroSubTitle}>初号機 〇一</Text>
          </View>

          {/* CENTERPIECE MECHA TRIANGLE EMBLEM */}
          <Animated.View style={[styles.emblemWrap, emblemAnimStyle]}>
            <Image
              source={EVA_EMBLEM}
              style={{
                width: Math.min(width * 0.72, 290),
                height: Math.min(width * 0.72 * 0.86, 250),
              }}
              contentFit="contain"
            />
          </Animated.View>

          {/* RED BOX: Animated Segmented Boot Progress Bar & Live Sync Readout */}
          <View style={styles.progressPanel}>
            <Text style={styles.bootStatusHeading}>
              {percent >= 100 ? 'システム起動完了' : 'システム起動中'}
            </Text>

            <View style={styles.bracketBox}>
              {/* 4 Tactical L-Corner Brackets */}
              <View style={[styles.lCorner, styles.lTL]} />
              <View style={[styles.lCorner, styles.lTR]} />
              <View style={[styles.lCorner, styles.lBL]} />
              <View style={[styles.lCorner, styles.lBR]} />

              <View style={styles.segmentTrack}>
                {Array.from({ length: TOTAL_SEGMENTS }).map((_, i) => {
                  const lit = i < filledSegments;
                  const edge = i === filledSegments - 1 && percent < 100;
                  return (
                    <View
                      key={i}
                      style={[
                        styles.segmentBlock,
                        {
                          backgroundColor: lit
                            ? edge
                              ? '#E2CA98'
                              : '#BEA26E'
                            : 'rgba(138, 115, 74, 0.16)',
                        },
                      ]}
                    />
                  );
                })}
              </View>
            </View>

            <Text style={styles.syncLine}>
              音響回路：{percent >= 100 ? '接続完了' : '接続中'}
            </Text>
            <Text style={styles.syncPercent}>
              信号同調率：{percent}%
            </Text>
          </View>

          {/* THREE-CELL TELEMETRY STATUS STRIP + CREDITS */}
          <View style={styles.bottomMeta}>
            <View style={styles.statusTripleRow}>
              <View style={styles.statusCell}>
                <Text style={styles.statusCellText}>
                  音声出力：{percent >= 85 ? '稼働' : '待機'}
                </Text>
              </View>
              <View style={styles.statusCell}>
                <Text style={styles.statusCellText}>周波数制御：同調</Text>
              </View>
              <View style={styles.statusCell}>
                <Text style={styles.statusCellText}>稼働状態：良好</Text>
              </View>
            </View>

            <Text style={styles.creditLine}>特務機関 音響開発部 監修</Text>
            <Text style={styles.creditSubLine}>第三新東京市 音響接続</Text>
          </View>

          {/* BOTTOM YELLOW BOX: Full-Width Flowing Caution Stripe */}
          <View style={styles.bottomHazardWrap}>
            <FlowingHazardStrip width={width} height={15} reverse />
          </View>
        </SafeAreaView>
      </Pressable>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#121316',
    zIndex: 999,
  },
  pressWrap: {
    flex: 1,
  },
  safeInner: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  hazardClip: {
    overflow: 'hidden',
  },
  topBandWrap: {
    width: '100%',
    alignItems: 'center',
    paddingTop: 8,
  },
  topBandRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topTitleCenter: {
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  topMainTitle: {
    fontFamily: SERIF_FONT,
    fontSize: 16.5,
    fontWeight: '800',
    color: '#D4BC8B',
    letterSpacing: 1.2,
  },
  topSubBadge: {
    marginTop: 4,
    paddingHorizontal: 22,
    paddingVertical: 3,
    borderBottomWidth: 1,
    borderColor: 'rgba(138, 115, 74, 0.45)',
  },
  topSubTitle: {
    fontFamily: SERIF_FONT,
    fontSize: 13,
    fontWeight: '700',
    color: '#C7B084',
    letterSpacing: 2.2,
  },
  heroTitleBlock: {
    alignItems: 'center',
    marginTop: 6,
  },
  heroMainTitle: {
    fontFamily: SERIF_FONT,
    fontSize: 38,
    fontWeight: '900',
    color: '#D4BC8B',
    letterSpacing: 3,
  },
  heroSubTitle: {
    fontFamily: SERIF_FONT,
    fontSize: 22,
    fontWeight: '800',
    color: '#C9B286',
    letterSpacing: 4,
    marginTop: 4,
  },
  emblemWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 2,
  },
  progressPanel: {
    width: '82%',
    alignItems: 'center',
  },
  bootStatusHeading: {
    fontFamily: SERIF_FONT,
    fontSize: 18,
    fontWeight: '800',
    color: '#D4BC8B',
    letterSpacing: 2,
    marginBottom: 10,
  },
  bracketBox: {
    width: '100%',
    paddingHorizontal: 12,
    paddingVertical: 10,
    position: 'relative',
  },
  lCorner: {
    position: 'absolute',
    width: 11,
    height: 11,
    borderColor: '#BEA26E',
  },
  lTL: {
    top: 0,
    left: 0,
    borderTopWidth: 1.8,
    borderLeftWidth: 1.8,
  },
  lTR: {
    top: 0,
    right: 0,
    borderTopWidth: 1.8,
    borderRightWidth: 1.8,
  },
  lBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 1.8,
    borderLeftWidth: 1.8,
  },
  lBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 1.8,
    borderRightWidth: 1.8,
  },
  segmentTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    padding: 4,
    borderWidth: 1,
    borderColor: 'rgba(190, 162, 110, 0.45)',
    backgroundColor: 'rgba(12, 14, 17, 0.85)',
  },
  segmentBlock: {
    flex: 1,
    height: 12,
    borderRadius: 1,
  },
  syncLine: {
    fontFamily: SERIF_FONT,
    fontSize: 13.5,
    fontWeight: '700',
    color: '#C7B084',
    letterSpacing: 1.4,
    marginTop: 10,
  },
  syncPercent: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '700',
    color: '#D4BC8B',
    letterSpacing: 1,
    marginTop: 3,
  },
  bottomMeta: {
    width: '92%',
    alignItems: 'center',
    gap: 5,
  },
  statusTripleRow: {
    flexDirection: 'row',
    width: '100%',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: 6,
  },
  statusCell: {
    flex: 1,
    borderWidth: 1,
    borderColor: 'rgba(138, 115, 74, 0.48)',
    backgroundColor: 'rgba(20, 22, 26, 0.78)',
    paddingVertical: 5,
    paddingHorizontal: 4,
    alignItems: 'center',
  },
  statusCellText: {
    fontFamily: SERIF_FONT,
    fontSize: 10.5,
    fontWeight: '700',
    color: '#D4BC8B',
  },
  creditLine: {
    fontFamily: SERIF_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: '#C6AF84',
    letterSpacing: 1.5,
  },
  creditSubLine: {
    fontFamily: SERIF_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: '#A7926A',
    letterSpacing: 1.8,
  },
  bottomHazardWrap: {
    width: '100%',
    paddingBottom: 2,
  },
});
