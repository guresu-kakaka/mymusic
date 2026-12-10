import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { isEndfieldTheme, useTheme } from '@/theme/themes';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { LiquidPressable } from './LiquidButton';

/**
 * Always-present MiniPlayerBar wrapped in AndroidLiquidGlass AGSL surface
 * with tactile Kyant0 LiquidPressable controls and Endfield industrial styling.
 */
export const MiniPlayerBar: React.FC = () => {
  const theme = useTheme();
  const endfield = isEndfieldTheme(theme);
  const currentTrack = useAppStore((s) => s.currentTrack);
  const isPlaying = useAppStore((s) => s.isPlaying);
  const positionMs = useAppStore((s) => s.positionMs);
  const durationMs = useAppStore((s) => s.durationMs);
  const favorites = useAppStore((s) => s.favorites);
  const togglePlayPause = useAppStore((s) => s.togglePlayPause);
  const toggleFavoriteCurrent = useAppStore((s) => s.toggleFavoriteCurrent);
  const setPlayerModalVisible = useAppStore((s) => s.setPlayerModalVisible);
  const setQueueDrawerVisible = useAppStore((s) => s.setQueueDrawerVisible);

  const progress =
    currentTrack && durationMs > 0
      ? Math.min(1, Math.max(0, positionMs / durationMs))
      : 0;

  const isFav = Boolean(
    currentTrack &&
      (currentTrack.isFavorite || favorites.some((f) => f.id === currentTrack.id))
  );

  const handleOpenPlayer = () => {
    if (currentTrack) {
      setPlayerModalVisible(true);
    } else {
      setQueueDrawerVisible(true);
    }
  };

  return (
    <View style={styles.outerPad}>
      <LiquidGlassSurface
        cornerRadius={endfield ? 12 : 20}
        refractionHeight={12}
        refractionAmount={18}
        chromaticAberration={0.6}
        highlightAlpha={0.9}
        pressProgress={0.1}
        isDark={theme.isDark}
        surfaceColor={
          endfield
            ? theme.isDark
              ? 'rgba(34, 34, 34, 0.90)'
              : 'rgba(255, 255, 255, 0.90)'
            : theme.dockBg
        }
        style={[
          styles.container,
          {
            borderColor: endfield ? theme.border : theme.dockBorder,
          },
        ]}
      >
        {/* Top 2px progress trace */}
        <View
          style={[
            styles.progressTrack,
            {
              backgroundColor: endfield
                ? theme.border
                : theme.isDark
                  ? 'rgba(255,255,255,0.06)'
                  : 'rgba(125,92,246,0.08)',
            },
          ]}
        >
          <View
            style={[
              styles.progressFill,
              {
                width: `${progress * 100}%`,
                backgroundColor: endfield
                  ? theme.trace ?? '#161616'
                  : theme.id === 'lavender'
                    ? theme.primary
                    : theme.secondary,
              },
            ]}
          />
        </View>

        <View style={styles.row}>
          {/* Cover + Track Title */}
          <LiquidPressable
            onPress={handleOpenPlayer}
            intensity={0.45}
            style={styles.trackTouch}
          >
            <View
              style={[
                styles.coverBox,
                {
                  borderColor: endfield ? theme.borderStrong : theme.border,
                  borderRadius: endfield ? 0 : 12,
                  backgroundColor: theme.surfaceSoft,
                },
              ]}
            >
              {currentTrack?.coverUrl ? (
                <Image
                  source={{ uri: currentTrack.coverUrl }}
                  style={styles.cover}
                  contentFit="cover"
                  transition={160}
                />
              ) : (
                <LinearGradient
                  colors={theme.primaryGradient}
                  style={styles.coverPlaceholder}
                >
                  <Ionicons
                    name="musical-notes"
                    size={18}
                    color={theme.textOnPrimary}
                  />
                </LinearGradient>
              )}
            </View>

            <View style={styles.info}>
              <Text
                style={[
                  styles.title,
                  { color: theme.textPrimary, fontFamily: theme.fontBody },
                ]}
                numberOfLines={1}
              >
                {currentTrack ? currentTrack.title : '音響再生装置 〇一'}
              </Text>
              <Text
                style={[
                  styles.subtitle,
                  {
                    color: theme.textSecondary,
                    fontFamily: endfield ? theme.fontDisplay : theme.fontBody,
                  },
                ]}
                numberOfLines={1}
              >
                {currentTrack
                  ? currentTrack.artist
                  : endfield
                    ? '// READY · SELECT TRACK'
                    : '下滑首页发现喜欢的旋律'}
              </Text>
            </View>
          </LiquidPressable>

          {/* Action buttons: [Favorite] [Play/Pause] [Queue] */}
          <LiquidPressable
            onPress={() => {
              if (currentTrack) {
                void toggleFavoriteCurrent();
              }
            }}
            style={styles.iconBtn}
            hitSlop={8}
          >
            <Ionicons
              name={isFav ? 'heart' : 'heart-outline'}
              size={20}
              color={
                isFav
                  ? endfield
                    ? theme.danger
                    : theme.coral
                  : theme.textSecondary
              }
            />
          </LiquidPressable>

          <LiquidPressable
            onPress={() => {
              if (currentTrack) {
                void togglePlayPause();
              } else {
                setQueueDrawerVisible(true);
              }
            }}
            glass
            cornerRadius={endfield ? 8 : 17}
            isDark={theme.isDark}
            tintColor={theme.primary}
            surfaceColor={endfield ? '#FFFA00' : theme.primarySoft}
            style={styles.playBtn}
            hitSlop={6}
          >
            <Ionicons
              name={isPlaying ? 'pause' : 'play'}
              size={18}
              color={endfield ? '#161616' : theme.primary}
              style={!isPlaying ? { marginLeft: 2 } : undefined}
            />
          </LiquidPressable>

          <LiquidPressable
            onPress={() => setQueueDrawerVisible(true)}
            style={styles.iconBtn}
            hitSlop={8}
          >
            <Ionicons name="list" size={21} color={theme.textPrimary} />
          </LiquidPressable>
        </View>
      </LiquidGlassSurface>
    </View>
  );
};

const styles = StyleSheet.create({
  outerPad: {
    paddingHorizontal: 14,
    paddingTop: 4,
  },
  container: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  progressTrack: {
    height: 2,
    width: '100%',
  },
  progressFill: {
    height: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 6,
  },
  trackTouch: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  coverBox: {
    width: 40,
    height: 40,
    borderWidth: 1,
    overflow: 'hidden',
  },
  cover: {
    width: '100%',
    height: '100%',
  },
  coverPlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: {
    flex: 1,
  },
  title: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 11,
    marginTop: 1,
  },
  iconBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
