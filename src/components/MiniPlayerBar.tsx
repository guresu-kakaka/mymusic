import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { AKColors, AKFonts } from '@/theme/tokens';

export const MiniPlayerBar: React.FC = () => {
  const currentTrack = useAppStore((s) => s.currentTrack);
  const isPlaying = useAppStore((s) => s.isPlaying);
  const positionMs = useAppStore((s) => s.positionMs);
  const durationMs = useAppStore((s) => s.durationMs);
  const accentColor = useAppStore((s) => s.accentColor);
  const togglePlayPause = useAppStore((s) => s.togglePlayPause);
  const playNext = useAppStore((s) => s.playNext);
  const setPlayerModalVisible = useAppStore((s) => s.setPlayerModalVisible);

  if (!currentTrack) return null;

  const progress =
    durationMs > 0 ? Math.min(1, Math.max(0, positionMs / durationMs)) : 0;

  return (
    <View style={styles.container}>
      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            { width: `${progress * 100}%`, backgroundColor: accentColor || AKColors.cyan },
          ]}
        />
      </View>

      <Pressable
        style={styles.row}
        onPress={() => setPlayerModalVisible(true)}
      >
        <View style={styles.coverBox}>
          {currentTrack.coverUrl ? (
            <Image
              source={{ uri: currentTrack.coverUrl }}
              style={styles.cover}
              contentFit="cover"
            />
          ) : (
            <Ionicons name="musical-notes" size={20} color={AKColors.cyan} />
          )}
        </View>

        <View style={styles.info}>
          <Text style={styles.title} numberOfLines={1}>
            {currentTrack.title}
          </Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {currentTrack.artist} ·{' '}
            {currentTrack.pluginId === 'builtin_mscd'
              ? 'MSCD 音源'
              : currentTrack.pluginId.startsWith('lx_')
                ? '洛雪音源'
                : currentTrack.pluginId.replace('builtin_', '')}
          </Text>
        </View>

        <Pressable
          onPress={() => void togglePlayPause()}
          style={styles.iconBtn}
          hitSlop={8}
        >
          <Ionicons
            name={isPlaying ? 'pause' : 'play'}
            size={22}
            color={AKColors.yellow}
          />
        </Pressable>

        <Pressable
          onPress={() => void playNext(true)}
          style={styles.iconBtn}
          hitSlop={8}
        >
          <Ionicons
            name="play-skip-forward"
            size={20}
            color={AKColors.textPrimary}
          />
        </Pressable>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: AKColors.bgPanel,
    borderTopWidth: 1,
    borderTopColor: AKColors.borderStrong,
  },
  progressTrack: {
    height: 2,
    backgroundColor: AKColors.bgElevated,
    width: '100%',
  },
  progressFill: {
    height: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 10,
  },
  coverBox: {
    width: 40,
    height: 40,
    backgroundColor: AKColors.bgSurface,
    borderWidth: 1,
    borderColor: AKColors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cover: {
    width: '100%',
    height: '100%',
  },
  info: {
    flex: 1,
  },
  title: {
    color: AKColors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  subtitle: {
    color: AKColors.textSecondary,
    fontFamily: AKFonts.mono,
    fontSize: 10,
    marginTop: 2,
  },
  iconBtn: {
    padding: 6,
  },
});
