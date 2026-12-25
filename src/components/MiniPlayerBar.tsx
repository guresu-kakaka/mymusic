import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { getGlassPalette, isEndfieldTheme, useTheme } from '@/theme/themes';
import { useI18n } from '@/i18n';

interface MiniPlayerBarProps {
  floatingGlass?: boolean;
}

/**
 * Clean, zero-animation persistent MiniPlayerBar matching the original 19:45 layout,
 * with optional floating frosted glass capsule mode (Images 1 & 3).
 * [Cover] [Track Title / Artist] [Heart] [Play/Pause] [Queue]
 */
export const MiniPlayerBar: React.FC<MiniPlayerBarProps> = ({
  floatingGlass = false,
}) => {
  const theme = useTheme();
  const { t } = useI18n();
  const glassTransparency = useAppStore(
    (s) => s.settings.glassTransparency ?? 62
  );
  // Bottom capsules sit lower than the header, so they get extra transparency
  // to keep the album art behind the glass clearly visible.
  const glass = getGlassPalette(
    theme,
    Math.min(90, glassTransparency + 22)
  );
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

  const glassRadius = endfield ? 6 : 28;

  return (
    <View
      style={[
        floatingGlass ? styles.glassOuter : styles.container,
        floatingGlass
          ? {
              borderRadius: glassRadius,
              borderColor: glass.capsuleBorder,
            }
          : {
              backgroundColor: theme.dockBg,
              borderTopColor: endfield ? theme.border : theme.dockBorder,
            },
      ]}
    >
      {floatingGlass ? (
        <>
          <BlurView
            intensity={glass.intensity}
            tint={glass.blurTint}
            experimentalBlurMethod="dimezisBlurView"
            style={StyleSheet.absoluteFill}
          />
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: glass.capsuleBg },
            ]}
          />
          <LinearGradient
            pointerEvents="none"
            colors={glass.capsuleSheen}
            style={[StyleSheet.absoluteFill, { opacity: 0.4 }]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.glassSpecularLine,
              { backgroundColor: glass.specularTop },
            ]}
          />
        </>
      ) : null}

      {/* Subtle 2px progress bar */}
      <View
        style={[
          floatingGlass ? styles.glassProgressTrack : styles.progressTrack,
          {
            backgroundColor: endfield
              ? theme.border
              : theme.isDark
                ? 'rgba(255,255,255,0.08)'
                : 'rgba(125,92,246,0.10)',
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
        <Pressable style={styles.trackTouch} onPress={handleOpenPlayer}>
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
              style={[styles.subtitle, { color: theme.textSecondary }]}
              numberOfLines={1}
            >
              {currentTrack ? currentTrack.artist : t('player.idleSubtitle')}
            </Text>
          </View>
        </Pressable>

        {/* Original action buttons: [Favorite] [Play/Pause] [Queue], no extra backgrounds */}
        <Pressable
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
            size={21}
            color={
              isFav
                ? endfield
                  ? theme.danger
                  : theme.coral
                : theme.textSecondary
            }
          />
        </Pressable>

        <Pressable
          onPress={() => {
            if (currentTrack) {
              void togglePlayPause();
            } else {
              setQueueDrawerVisible(true);
            }
          }}
          style={styles.iconBtn}
          hitSlop={6}
        >
          <Ionicons
            name={isPlaying ? 'pause' : 'play'}
            size={21}
            color={endfield ? theme.textPrimary : theme.primary}
            style={!isPlaying ? { marginLeft: 2 } : undefined}
          />
        </Pressable>

        <Pressable
          onPress={() => setQueueDrawerVisible(true)}
          style={styles.iconBtn}
          hitSlop={8}
        >
          <Ionicons name="list" size={22} color={theme.textPrimary} />
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderTopWidth: 1,
  },
  glassOuter: {
    marginHorizontal: 14,
    borderWidth: 0.75,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 6,
  },
  glassSpecularLine: {
    position: 'absolute',
    top: 0,
    left: 16,
    right: 16,
    height: StyleSheet.hairlineWidth,
  },
  progressTrack: {
    height: 2,
    width: '100%',
  },
  glassProgressTrack: {
    position: 'absolute',
    bottom: 0,
    left: 18,
    right: 18,
    height: 2,
    borderRadius: 1,
    overflow: 'hidden',
  },
  progressFill: {
    height: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 8,
  },
  trackTouch: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  coverBox: {
    width: 42,
    height: 42,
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
    marginTop: 2,
  },
  iconBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
