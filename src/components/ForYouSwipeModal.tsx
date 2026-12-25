import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/themes';
import { useI18n } from '@/i18n';
import { ThemedBackdrop } from '@/theme/ThemedBackdrop';
import { formatDurationMs } from '@/theme/tokens';
import { TrackMeta } from '@/types';
import { fetchDiscoveryPage } from '@/services/discovery/discoveryFeed';
import { VinylTurntable } from './VinylTurntable';

interface ForYouSwipeModalProps {
  visible: boolean;
  initialTracks: TrackMeta[];
  onClose: () => void;
}

/**
 * Full-screen vertical swipe music discovery player ("For You / 猜你喜欢"):
 * - Swipe UP / DOWN to switch seamlessly to the next / previous recommended track
 * - Auto-fetches fresh recommended tracks endlessly as you approach the end
 */
export const ForYouSwipeModal: React.FC<ForYouSwipeModalProps> = ({
  visible,
  initialTracks,
  onClose,
}) => {
  const theme = useTheme();
  const { t } = useI18n();
  const { height: winHeight } = useWindowDimensions();
  const [pageHeight, setPageHeight] = useState(Math.max(540, winHeight - 40));

  const currentTrack = useAppStore((s) => s.currentTrack);
  const isPlaying = useAppStore((s) => s.isPlaying);
  const positionMs = useAppStore((s) => s.positionMs);
  const durationMs = useAppStore((s) => s.durationMs);
  const favorites = useAppStore((s) => s.favorites);
  const playTrack = useAppStore((s) => s.playTrack);
  const togglePlayPause = useAppStore((s) => s.togglePlayPause);
  const toggleFavoriteCurrent = useAppStore((s) => s.toggleFavoriteCurrent);
  const setPlayerModalVisible = useAppStore((s) => s.setPlayerModalVisible);

  const [tracks, setTracks] = useState<TrackMeta[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);

  const listRef = useRef<FlatList<TrackMeta>>(null);
  const seenRef = useRef<Set<string>>(new Set());
  const pageNumRef = useRef<number>(0);
  const seedRef = useRef<number>(Math.floor(Math.random() * 14));
  const loadingRef = useRef<boolean>(false);
  const lastPlayedKeyRef = useRef<string>('');

  const appendMoreTracks = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoadingMore(true);
    try {
      const categories = ['recommend', 'chinese', 'western', 'japanese', 'anime'] as const;
      const cat = categories[pageNumRef.current % categories.length];
      const res = await fetchDiscoveryPage({
        categoryId: cat,
        page: Math.floor(pageNumRef.current / categories.length),
        seedOffset: seedRef.current,
        seenTrackKeys: seenRef.current,
      });
      pageNumRef.current += 1;
      if (res.tracks.length > 0) {
        const shuffled = [...res.tracks].sort(() => Math.random() - 0.5);
        setTracks((prev) => {
          const existingIds = new Set(prev.map((t) => `${t.pluginId}:${t.id}`));
          const fresh = shuffled.filter((t) => !existingIds.has(`${t.pluginId}:${t.id}`));
          return [...prev, ...fresh];
        });
      }
    } finally {
      loadingRef.current = false;
      setLoadingMore(false);
    }
  }, []);

  // Initialize shuffled feed & start playing the first track whenever opened
  useEffect(() => {
    if (!visible) return;
    seenRef.current = new Set();
    pageNumRef.current = 0;
    seedRef.current = Math.floor(Math.random() * 14);
    lastPlayedKeyRef.current = '';
    setActiveIndex(0);

    const seeded = [...initialTracks].sort(() => Math.random() - 0.5);
    for (const t of seeded) {
      seenRef.current.add(`${t.title.toLowerCase()}|${t.artist.toLowerCase()}`);
    }
    setTracks(seeded);

    if (seeded.length > 0) {
      lastPlayedKeyRef.current = `${seeded[0].pluginId}:${seeded[0].id}`;
      void playTrack(seeded[0], seeded);
      if (seeded.length < 6) {
        void appendMoreTracks();
      }
    } else {
      void appendMoreTracks();
    }
  }, [visible, initialTracks, playTrack, appendMoreTracks]);

  // If feed was initially empty and first batch just arrived, start playing index 0
  useEffect(() => {
    if (!visible || tracks.length === 0) return;
    const target = tracks[activeIndex];
    if (!target) return;
    const key = `${target.pluginId}:${target.id}`;
    if (lastPlayedKeyRef.current !== key) {
      lastPlayedKeyRef.current = key;
      void playTrack(target, tracks);
    }
    if (tracks.length - activeIndex <= 3) {
      void appendMoreTracks();
    }
  }, [visible, tracks, activeIndex, playTrack, appendMoreTracks]);

  const handleMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (pageHeight <= 0) return;
    const y = e.nativeEvent.contentOffset.y;
    const nextIdx = Math.max(
      0,
      Math.min(tracks.length - 1, Math.round(y / pageHeight))
    );
    if (nextIdx !== activeIndex) {
      setActiveIndex(nextIdx);
    }
  };

  const jumpDelta = (delta: number) => {
    const next = Math.max(0, Math.min(tracks.length - 1, activeIndex + delta));
    if (next === activeIndex) return;
    setActiveIndex(next);
    listRef.current?.scrollToIndex({ index: next, animated: true });
  };

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      animationType="none"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView
        style={[styles.root, { backgroundColor: theme.bgBase }]}
        edges={['top', 'bottom', 'left', 'right']}
      >
        <ThemedBackdrop theme={theme} variant="player" />

        {/* Fixed Top Overlay Header */}
        <View style={styles.topBar}>
          <Pressable onPress={onClose} hitSlop={10} style={styles.topBtn}>
            <Ionicons name="chevron-down" size={24} color={theme.playerTextPrimary} />
          </Pressable>

          <View
            style={[
              styles.forYouPill,
              { backgroundColor: theme.playerPillBg },
            ]}
          >
            <Ionicons name="sparkles" size={13} color={theme.primary} />
            <Text style={[styles.forYouPillText, { color: theme.playerTextPrimary }]}>
              {t('home.forYouSwipePill')}
            </Text>
          </View>

          <Pressable
            onPress={() => {
              onClose();
              setPlayerModalVisible(true);
            }}
            hitSlop={10}
            style={styles.topBtn}
          >
            <Ionicons name="expand-outline" size={20} color={theme.playerTextPrimary} />
          </Pressable>
        </View>

        {/* Vertical Paged Discovery Feed */}
        <View
          style={{ flex: 1 }}
          onLayout={(e) => {
            const h = Math.round(e.nativeEvent.layout.height);
            if (h > 200 && Math.abs(h - pageHeight) > 4) {
              setPageHeight(h);
            }
          }}
        >
          {tracks.length === 0 ? (
            <View style={styles.centerEmpty}>
              <ActivityIndicator size="large" color={theme.primary} />
              <Text style={[styles.emptyText, { color: theme.playerTextSecondary }]}>
                {t('home.forYouLoading')}
              </Text>
            </View>
          ) : (
            <FlatList
              ref={listRef}
              data={tracks}
              keyExtractor={(item, i) => `fy_${item.pluginId}_${item.id}_${i}`}
              pagingEnabled
              snapToInterval={pageHeight}
              snapToAlignment="start"
              decelerationRate="fast"
              showsVerticalScrollIndicator={false}
              getItemLayout={(_, index) => ({
                length: pageHeight,
                offset: pageHeight * index,
                index,
              })}
              onMomentumScrollEnd={handleMomentumEnd}
              renderItem={({ item, index }) => {
                const isActiveCard = index === activeIndex;
                const isSameAsPlaying =
                  currentTrack &&
                  currentTrack.title === item.title &&
                  currentTrack.artist === item.artist;
                const playingThis = Boolean(isActiveCard && isSameAsPlaying && isPlaying);
                const progress =
                  isActiveCard && isSameAsPlaying && durationMs > 0
                    ? Math.min(1, Math.max(0, positionMs / durationMs))
                    : 0;
                const isFav = Boolean(
                  isSameAsPlaying &&
                    (currentTrack?.isFavorite ||
                      favorites.some((f) => f.id === currentTrack?.id))
                );

                return (
                  <View style={[styles.page, { height: pageHeight }]}>
                    {/* Watercolor Vinyl Centerpiece */}
                    <View style={styles.discStage}>
                      <VinylTurntable
                        coverUrl={item.coverUrl}
                        isPlaying={playingThis}
                        theme={theme}
                      />
                    </View>

                    {/* Track Info + Controls */}
                    <View style={styles.bottomCard}>
                      <View style={styles.metaRow}>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              styles.title,
                              {
                                color: theme.playerTextPrimary,
                                fontFamily: theme.fontHeading,
                              },
                            ]}
                            numberOfLines={2}
                          >
                            {item.title}
                          </Text>
                          <Text
                            style={[
                              styles.artist,
                              { color: theme.playerTextSecondary },
                            ]}
                            numberOfLines={1}
                          >
                            {item.artist}
                            {item.album ? ` · ${item.album}` : ''}
                          </Text>
                        </View>

                        <Pressable
                          onPress={() => {
                            if (isSameAsPlaying) {
                              void toggleFavoriteCurrent();
                            }
                          }}
                          hitSlop={10}
                          style={styles.favBtn}
                        >
                          <Ionicons
                            name={isFav ? 'heart' : 'heart-outline'}
                            size={26}
                            color={isFav ? theme.coral : theme.playerTextSecondary}
                          />
                        </Pressable>
                      </View>

                      {/* Progress Bar */}
                      <View style={styles.progressWrap}>
                        <View
                          style={[
                            styles.progressTrack,
                            { backgroundColor: theme.playerProgressTrack },
                          ]}
                        >
                          <View
                            style={[
                              styles.progressFill,
                              {
                                width: `${progress * 100}%`,
                                backgroundColor: theme.playerProgressFill,
                              },
                            ]}
                          />
                        </View>
                        <View style={styles.timeRow}>
                          <Text
                            style={[
                              styles.timeText,
                              { color: theme.playerTextMuted, fontFamily: theme.fontMono },
                            ]}
                          >
                            {formatDurationMs(isActiveCard && isSameAsPlaying ? positionMs : 0)}
                          </Text>
                          <Text
                            style={[
                              styles.timeText,
                              { color: theme.playerTextMuted, fontFamily: theme.fontMono },
                            ]}
                          >
                            {formatDurationMs(
                              isActiveCard && isSameAsPlaying && durationMs > 0
                                ? durationMs
                                : item.durationMs || 0
                            )}
                          </Text>
                        </View>
                      </View>

                      {/* Transport Controls */}
                      <View style={styles.controlsRow}>
                        <Pressable
                          onPress={() => jumpDelta(-1)}
                          hitSlop={12}
                          style={{ opacity: index === 0 ? 0.35 : 1 }}
                        >
                          <Ionicons
                            name="chevron-up-circle-outline"
                            size={30}
                            color={theme.playerTextSecondary}
                          />
                        </Pressable>

                        <Pressable
                          onPress={() => {
                            if (isSameAsPlaying) {
                              void togglePlayPause();
                            } else {
                              void playTrack(item, tracks);
                            }
                          }}
                          style={[
                            styles.playBtn,
                            { backgroundColor: theme.playerPlayBtnBg },
                          ]}
                        >
                          <Ionicons
                            name={playingThis ? 'pause' : 'play'}
                            size={28}
                            color={theme.playerPlayBtnIcon}
                            style={!playingThis ? { marginLeft: 3 } : undefined}
                          />
                        </Pressable>

                        <Pressable onPress={() => jumpDelta(1)} hitSlop={12}>
                          <Ionicons
                            name="chevron-down-circle-outline"
                            size={30}
                            color={theme.playerTextSecondary}
                          />
                        </Pressable>
                      </View>

                      <Text style={[styles.swipeHint, { color: theme.playerTextMuted }]}>
                        {loadingMore
                          ? t('home.forYouLoadingMore')
                          : t('home.forYouSwipeHint', { index: index + 1 })}
                      </Text>
                    </View>
                  </View>
                );
              }}
            />
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  topBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  forYouPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  forYouPillText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  centerEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  emptyText: {
    fontSize: 13,
  },
  page: {
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingBottom: 22,
  },
  discStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomCard: {
    gap: 14,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 28,
  },
  artist: {
    fontSize: 13.5,
    marginTop: 4,
  },
  favBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressWrap: {
    gap: 6,
  },
  progressTrack: {
    height: 3,
    borderRadius: 1.5,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 1.5,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  timeText: {
    fontSize: 11,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 34,
    marginTop: 2,
  },
  playBtn: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swipeHint: {
    fontSize: 11.5,
    textAlign: 'center',
  },
});
