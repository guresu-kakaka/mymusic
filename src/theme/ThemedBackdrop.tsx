import React from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient as SvgLinearGradient,
  Path,
  Pattern,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { AppTheme } from './themes';

interface ThemedBackdropProps {
  theme: AppTheme;
  variant?: 'screen' | 'player';
}

/**
 * Renders each theme's signature ambient background:
 * - eva01: EVA-01 obsidian industrial canvas with top gold-black hazard stripe,
 *          hexagonal watermark pattern, and tactical L-corner reticle accents (from eva.html)
 * - lavender: airy pastel lavender/cream gradient with soft 3D clay spheres & torus accents
 * - ivoryGold / obsidianGold: delicate golden hexagonal geometric filigree lines
 */
export const ThemedBackdrop: React.FC<ThemedBackdropProps> = ({
  theme,
  variant = 'screen',
}) => {
  const { width, height } = useWindowDimensions();
  const colors = variant === 'player' ? theme.playerBgGradient : theme.bgGradient;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient
        colors={colors}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {theme.decorKind === 'endfield' ? (
        <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
          {/* Endfield signature 3px tri-colour strip at top of screen: magenta / yellow / mint */}
          <Rect x="0" y="0" width={width / 3} height="3" fill="#FF00F0" />
          <Rect x={width / 3} y="0" width={width / 3} height="3" fill="#FFFA00" />
          <Rect x={(width * 2) / 3} y="0" width={width / 3 + 1} height="3" fill="#00FFA2" />

          {/* Subtle unclosed topographic contour lines in two opposite corners (9% ink opacity) */}
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const spread = i * 24;
            const strokeColor = theme.isDark ? '#EDEDED' : '#161616';
            return (
              <React.Fragment key={i}>
                {/* Top-right contour cluster */}
                <Path
                  d={`M ${width - 175 - spread * 0.7} 0 Q ${width - 135 - spread * 0.45} ${62 + spread * 0.52}, ${width - 58 - spread * 0.2} ${102 + spread * 0.62} T ${width} ${168 + spread * 0.85}`}
                  fill="none"
                  stroke={strokeColor}
                  strokeOpacity={0.09 - i * 0.01}
                  strokeWidth="1"
                />
                {/* Bottom-left contour cluster */}
                <Path
                  d={`M 0 ${height - 270 - spread * 0.65} Q ${66 + spread * 0.55} ${height - 236 - spread * 0.4}, ${118 + spread * 0.68} ${height - 164 - spread * 0.22} T ${198 + spread * 0.9} ${height}`}
                  fill="none"
                  stroke={strokeColor}
                  strokeOpacity={0.09 - i * 0.01}
                  strokeWidth="1"
                />
              </React.Fragment>
            );
          })}

          {/* Crisp 1px structural reference margin hairline */}
          <Line
            x1="0"
            y1="3.5"
            x2={width}
            y2="3.5"
            stroke={theme.border}
            strokeWidth="1"
          />
        </Svg>
      ) : theme.decorKind === 'eva' ? (
        <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
          <Defs>
            <Pattern
              id="evaHexGrid"
              width="36"
              height="31"
              patternUnits="userSpaceOnUse"
            >
              <Path
                d="M9 1 L27 1 L35 15.5 L27 30 L9 30 L1 15.5 Z"
                fill="none"
                stroke="#8A734A"
                strokeOpacity="0.075"
                strokeWidth="0.9"
              />
            </Pattern>
            <Pattern
              id="evaHazardTop"
              width="12"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(-45)"
            >
              <Rect width="5" height="12" fill="#8A734A" fillOpacity="0.62" />
              <Rect x="5" width="7" height="12" fill="#121418" />
            </Pattern>
          </Defs>

          {/* Subtle hexagonal tactical grid */}
          <Rect x="0" y="0" width={width} height={height} fill="url(#evaHexGrid)" />

          {/* Top ultra-thin matte-gold/black hazard bar (eva.html #top-hazard) */}
          <Rect x="0" y="0" width={width} height="4.5" fill="url(#evaHazardTop)" />

          {/* Side vertical micro-scale ticks */}
          {Array.from({ length: 14 }).map((_, i) => {
            const y = 120 + i * 28;
            const major = i % 4 === 0;
            return (
              <React.Fragment key={i}>
                <Line
                  x1="6"
                  y1={y}
                  x2={major ? 14 : 10}
                  y2={y}
                  stroke="#8A734A"
                  strokeOpacity={major ? 0.34 : 0.16}
                  strokeWidth="1"
                />
                <Line
                  x1={width - 6}
                  y1={y}
                  x2={width - (major ? 14 : 10)}
                  y2={y}
                  stroke="#8A734A"
                  strokeOpacity={major ? 0.34 : 0.16}
                  strokeWidth="1"
                />
              </React.Fragment>
            );
          })}

          {/* Corner HUD L-brackets */}
          <Path
            d={`M 10 22 L 10 12 L 22 12 M ${width - 10} 22 L ${width - 10} 12 L ${width - 22} 12`}
            fill="none"
            stroke="#BEA26E"
            strokeOpacity="0.32"
            strokeWidth="1.2"
          />
          <Path
            d={`M 10 ${height - 140} L 10 ${height - 128} L 22 ${height - 128} M ${width - 10} ${height - 140} L ${width - 10} ${height - 128} L ${width - 22} ${height - 128}`}
            fill="none"
            stroke="#942B2B"
            strokeOpacity="0.35"
            strokeWidth="1.2"
          />
        </Svg>
      ) : theme.decorKind === 'clay' ? (
        <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id="clayBlob1" cx="35%" cy="35%" r="65%">
              <Stop
                offset="0%"
                stopColor={variant === 'player' ? '#FFFFFF' : '#E5D8FF'}
                stopOpacity={variant === 'player' ? '0.28' : '0.68'}
              />
              <Stop
                offset="100%"
                stopColor={variant === 'player' ? '#CBB6FF' : '#D2BCFF'}
                stopOpacity="0.02"
              />
            </RadialGradient>
            <RadialGradient id="clayBlob2" cx="40%" cy="40%" r="65%">
              <Stop
                offset="0%"
                stopColor={variant === 'player' ? '#9FF0DC' : '#BCEFE1'}
                stopOpacity={variant === 'player' ? '0.24' : '0.45'}
              />
              <Stop offset="100%" stopColor="#7DE2C6" stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="clayBlob3" cx="40%" cy="35%" r="65%">
              <Stop
                offset="0%"
                stopColor={variant === 'player' ? '#FFD0CC' : '#FFD8D3'}
                stopOpacity={variant === 'player' ? '0.22' : '0.42'}
              />
              <Stop offset="100%" stopColor="#FF9E96" stopOpacity="0" />
            </RadialGradient>
            <SvgLinearGradient id="clayRing" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop
                offset="0%"
                stopColor="#FFFFFF"
                stopOpacity={variant === 'player' ? '0.48' : '0.78'}
              />
              <Stop
                offset="100%"
                stopColor="#B194FF"
                stopOpacity={variant === 'player' ? '0.18' : '0.32'}
              />
            </SvgLinearGradient>
          </Defs>

          <Circle cx={width * 0.88} cy={height * 0.1} r={width * 0.38} fill="url(#clayBlob1)" />
          <Circle cx={width * 0.08} cy={height * 0.36} r={width * 0.3} fill="url(#clayBlob2)" />
          <Circle cx={width * 0.9} cy={height * 0.68} r={width * 0.28} fill="url(#clayBlob3)" />

          <Circle
            cx={width * 0.14}
            cy={height * 0.16}
            r={26}
            fill="none"
            stroke="url(#clayRing)"
            strokeWidth={10}
            opacity={variant === 'player' ? 0.52 : 0.45}
          />
          <Circle
            cx={width * 0.87}
            cy={height * 0.42}
            r={16}
            fill="url(#clayRing)"
            opacity={variant === 'player' ? 0.45 : 0.4}
          />
        </Svg>
      ) : (
        <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
          <Polygon
            points={`${width - 42},46 ${width - 14},62 ${width - 14},94 ${width - 42},110 ${width - 70},94 ${width - 70},62`}
            fill="none"
            stroke={theme.primary}
            strokeOpacity={theme.isDark ? 0.16 : 0.22}
            strokeWidth={1}
          />
          <Polygon
            points={`${width - 96},78 ${width - 68},94 ${width - 68},126 ${width - 96},142 ${width - 124},126 ${width - 124},94`}
            fill="none"
            stroke={theme.primary}
            strokeOpacity={theme.isDark ? 0.12 : 0.18}
            strokeWidth={1}
          />
          <Polygon
            points={`36,${height - 230} 64,${height - 214} 64,${height - 182} 36,${height - 166} 8,${height - 182} 8,${height - 214}`}
            fill="none"
            stroke={theme.primary}
            strokeOpacity={theme.isDark ? 0.14 : 0.2}
            strokeWidth={1}
          />
          <Path
            d={`M ${width - 124} 110 L ${width - 168} 110 L ${width - 184} 126`}
            fill="none"
            stroke={theme.secondary}
            strokeOpacity={theme.isDark ? 0.24 : 0.22}
            strokeWidth={1}
          />
          <Path
            d={`M 64 ${height - 198} L 106 ${height - 198} L 124 ${height - 216}`}
            fill="none"
            stroke={theme.primary}
            strokeOpacity={theme.isDark ? 0.18 : 0.22}
            strokeWidth={1}
          />
        </Svg>
      )}
    </View>
  );
};
