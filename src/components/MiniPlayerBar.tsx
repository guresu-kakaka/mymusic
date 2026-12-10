import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/themes';

/**
 * Always-present mini player bar matching the top half of Image 5's red frame:
 * [Rounded Cover] [Track Title / Artist] [Heart] [Play/Pause] [Queue Drawer]
 */
export const MiniPlayerBar: React.FC = () => {
  const theme = useTheme();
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
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.dockBg,
          borderTopColor: theme.dockBorder,
        },
      ]}
    >
      {/* Subtle 2px top progress bar */}
      <View
        style={[
          styles.progressTrack,
          { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(125,92,246,0.08)' },
        ]}
      >
        <View
          style={[
            styles.progressFill,
            {
              width: `${progress * 100}%`,
              backgroundColor: theme.id === 'lavender' ? theme.primary : theme.secondary,
            },
          ]}
        />
      </View>

      <View style={styles.row}>
        {/* Cover + Track Title (tapping opens full player) */}
        <Pressable style={styles.trackTouch} onPress={handleOpenPlayer}>
          <View
            style={[
              styles.coverBox,
              {
                borderColor: theme.border,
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
                <Ionicons name="musical-notes" size={18} color={theme.textOnPrimary} />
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
              {currentTrack ? currentTrack.title : 'Lumina 音乐'}
            </Text>
            <Text
              style={[styles.subtitle, { color: theme.textSecondary }]}
              numberOfLines={1}
            >
              {currentTrack ? currentTrack.artist : '下滑首页发现喜欢的旋律'}
            </Text>
          </View>
        </Pressable>

        {/* Action buttons matching Image 5 red box: [Favorite] [Play/Pause] [Queue] */}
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
            color={isFav ? theme.coral : theme.textSecondary}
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
          style={[
            styles.playBtn,
            {
              backgroundColor: theme.primarySoft,
            },
          ]}
          hitSlop={6}
        >
          <Ionicons
            name={isPlaying ? 'pause' : 'play'}
            size={19}
            color={theme.primary}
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
    borderRadius: 12,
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
  playBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
