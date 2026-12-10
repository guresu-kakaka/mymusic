import React from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, {
  Circle,
  Defs,
  LinearGradient as SvgLinearGradient,
  Path,
  Polygon,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import { AppTheme } from './themes';

interface ThemedBackdropProps {
  theme: AppTheme;
  variant?: 'screen' | 'player';
}

/**
 * Renders each theme's signature ambient background:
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

      {theme.decorKind === 'clay' ? (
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

          {/* Soft ambient pastel glow spheres */}
          <Circle cx={width * 0.88} cy={height * 0.1} r={width * 0.38} fill="url(#clayBlob1)" />
          <Circle cx={width * 0.08} cy={height * 0.36} r={width * 0.3} fill="url(#clayBlob2)" />
          <Circle cx={width * 0.9} cy={height * 0.68} r={width * 0.28} fill="url(#clayBlob3)" />

          {/* Tactile matte 3D clay torus accent */}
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
          {/* Subtle gold hexagonal filigree lines (inspired by Images 2 & 3) */}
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
