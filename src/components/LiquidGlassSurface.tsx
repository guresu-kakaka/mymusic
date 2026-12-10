import React from 'react';
import {
  Platform,
  requireNativeComponent,
  StyleProp,
  StyleSheet,
  UIManager,
  View,
  ViewProps,
  ViewStyle,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';

interface NativeLiquidGlassProps extends ViewProps {
  cornerRadius?: number;
  refractionHeight?: number;
  refractionAmount?: number;
  chromaticAberration?: number;
  highlightAlpha?: number;
  pressProgress?: number;
  isDark?: boolean;
  tintColorHex?: string;
  interactiveHighlight?: boolean;
  refractContent?: boolean;
}

const HAS_NATIVE_ANDROID_GLASS =
  Platform.OS === 'android' &&
  typeof UIManager.getViewManagerConfig === 'function' &&
  Boolean(UIManager.getViewManagerConfig('PRTSLiquidGlassView'));

const NativeLiquidGlassView = HAS_NATIVE_ANDROID_GLASS
  ? requireNativeComponent<NativeLiquidGlassProps>('PRTSLiquidGlassView')
  : null;

export interface LiquidGlassSurfaceProps {
  cornerRadius?: number;
  refractionHeight?: number;
  refractionAmount?: number;
  chromaticAberration?: number;
  highlightAlpha?: number;
  pressProgress?: number;
  isDark?: boolean;
  tintColor?: string;
  surfaceColor?: string;
  interactiveHighlight?: boolean;
  refractContent?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

/**
 * Cross-platform Liquid Glass lens surface:
 * - On Android 13+ (API 33+): backed by native Kotlin AGSL `PRTSLiquidGlassView`
 *   (ported from `Kyant0/AndroidLiquidGlass` Shaders.kt + InteractiveHighlight.kt).
 * - On iOS & Android < 13: uses native hardware `BlurView` (iOS) + crystal-clear
 *   directional specular rim gradient fallback.
 */
export const LiquidGlassSurface: React.FC<LiquidGlassSurfaceProps> = ({
  cornerRadius = 24,
  refractionHeight = 12,
  refractionAmount = 20,
  chromaticAberration = 0.65,
  highlightAlpha = 0.85,
  pressProgress = 0,
  isDark = false,
  tintColor,
  surfaceColor,
  interactiveHighlight = true,
  refractContent = false,
  style,
  children,
}) => {
  if (NativeLiquidGlassView) {
    return (
      <NativeLiquidGlassView
        cornerRadius={cornerRadius}
        refractionHeight={refractionHeight}
        refractionAmount={refractionAmount}
        chromaticAberration={chromaticAberration}
        highlightAlpha={highlightAlpha}
        pressProgress={pressProgress}
        isDark={isDark}
        tintColorHex={tintColor}
        interactiveHighlight={interactiveHighlight}
        refractContent={refractContent}
        style={[
          {
            borderRadius: cornerRadius,
            backgroundColor:
              surfaceColor ??
              (isDark ? 'rgba(26, 26, 30, 0.72)' : 'rgba(255, 255, 255, 0.72)'),
          },
          style,
        ]}
      >
        {children}
      </NativeLiquidGlassView>
    );
  }

  return (
    <View
      style={[
        {
          borderRadius: cornerRadius,
          overflow: 'hidden',
          backgroundColor:
            surfaceColor ??
            (isDark ? 'rgba(26, 26, 30, 0.72)' : 'rgba(255, 255, 255, 0.78)'),
          borderWidth: 1,
          borderColor: isDark
            ? 'rgba(255, 255, 255, 0.18)'
            : 'rgba(255, 255, 255, 0.72)',
        },
        style,
      ]}
    >
      {Platform.OS === 'ios' ? (
        <BlurView
          intensity={isDark ? 36 : 42}
          tint={isDark ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <LinearGradient
        pointerEvents="none"
        colors={
          isDark
            ? [
                'rgba(255, 255, 255, 0.14)',
                'rgba(255, 255, 255, 0.02)',
                'rgba(180, 225, 255, 0.06)',
              ]
            : [
                'rgba(255, 255, 255, 0.52)',
                'rgba(255, 255, 255, 0.06)',
                'rgba(180, 225, 255, 0.16)',
              ]
        }
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {children}
    </View>
  );
};
