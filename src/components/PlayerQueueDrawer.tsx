import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSharedValue } from 'react-native-reanimated';
import { LocalTrack, Playlist } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { PlayHistoryRepo, PlaylistRepo } from '@/db/repositories';
import { useTheme } from '@/theme/themes';
import { useI18n } from '@/i18n';
import { StaticSegmented } from './StaticTabs';
import { formatOriginPlatformLabel } from '@/services/importer/urlParser';

type DrawerTab = 'queue' | 'playlists' | 'recent';

interface PlayerQueueDrawerProps {
  visible: boolean;
  onClose: () => void;
  onModeToast?: (label: string) => void;
}

export const PlayerQueueDrawer: React.FC<PlayerQueueDrawerProps> = ({
  visible,
  onClose,
  onModeToast,
}) => {
  const theme = useTheme();
  const { t } = useI18n();
  const { width: screenWidth } = useWindowDimensions();
  const drawerPageWidth = Math.max(260, screenWidth - 36);
  const pagerRef = useRef<ScrollView>(null);
  const drawerProgress = useSharedValue(0);
  const queue = useAppStore((s) => s.queue);
  const queueIndex = useAppStore((s) => s.queueIndex);
  const currentTrack = useAppStore((s) => s.currentTrack);
  const playlists = useAppStore((s) => s.playlists);
  const favorites = useAppStore((s) => s.favorites);
  const repeatMode = useAppStore((s) => s.settings.repeatMode);

  const playTrack = useAppStore((s) => s.playTrack);
  const removeFromQueue = useAppStore((s) => s.removeFromQueue);
  const toggleFavoriteTrack = useAppStore((s) => s.toggleFavoriteTrack);
  const cycleRepeatMode = useAppStore((s) => s.cycleRepeatMode);

  const [activeTab, setActiveTab] = useState<DrawerTab>('queue');
  const [recentTracks, setRecentTracks] = useState<LocalTrack[]>([]);
  const [loadingRecent, setLoadingRecent] = useState(false);

  const [openedPlaylist, setOpenedPlaylist] = useState<{
    id: string;
    name: string;
    items: Array<{ itemId?: number; track: LocalTrack }>;
  } | null>(null);
  const [loadingPlaylist, setLoadingPlaylist] = useState(false);

  useEffect(() => {
    if (!visible) {
      setOpenedPlaylist(null);
      return;
    }
    setLoadingRecent(true);
    void PlayHistoryRepo.listRecentTracks(60)
      .then(setRecentTracks)
      .catch(() => setRecentTracks([]))
      .finally(() => setLoadingRecent(false));
  }, [visible]);

  if (!visible) return null;

  const modeMeta = {
    queue: { label: t('player.modeQueue'), icon: 'repeat-outline' as const },
    track: { label: t('player.modeTrack'), icon: 'sync-outline' as const },
    shuffle: { label: t('player.modeShuffleTrue'), icon: 'shuffle-outline' as const },
    off: { label: t('player.modeQueue'), icon: 'repeat-outline' as const },
  }[repeatMode];

  const handleCycleMode = async () => {
    await cycleRepeatMode();
    const next = useAppStore.getState().settings.repeatMode;
    const modeStr =
      next === 'shuffle'
        ? t('player.modeShuffleTrue')
        : next === 'track'
          ? t('player.modeTrack')
          : t('player.modeQueue');
    onModeToast?.(t('player.switchedMode', { mode: modeStr }));
  };

  const openPlaylistTracks = async (pl: Playlist) => {
    setLoadingPlaylist(true);
    try {
      const rows = await PlaylistRepo.getTracks(pl.id);
      const items = rows
        .filter((it): it is typeof it & { track: LocalTrack } => Boolean(it.track))
        .map((it) => ({ itemId: it.id, track: it.track }));
      setOpenedPlaylist({ id: pl.id, name: pl.name, items });
    } finally {
      setLoadingPlaylist(false);
    }
  };

  const confirmRemoveFromOpenedPlaylist = (itemId: number, trackTitle: string) => {
    Alert.alert(
      t('playlist.removeTrackTitle'),
      t('playlist.removeTrackConfirm', { title: trackTitle }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await PlaylistRepo.removeItem(itemId);
              setOpenedPlaylist((prev) =>
                prev
                  ? {
                      ...prev,
                      items: prev.items.filter((it) => it.itemId !== itemId),
                    }
                  : null
              );
              await useAppStore.getState().refreshLibrary();
            } catch (err) {
              Alert.alert(
                t('common.failed'),
                err instanceof Error ? err.message : t('common.failed')
              );
            }
          },
        },
      ]
    );
  };

  const playWholePlaylist = async (pl: Playlist) => {
    const items = await PlaylistRepo.getTracks(pl.id);
    const tracks = items
      .map((it) => it.track)
      .filter((t): t is LocalTrack => Boolean(t));
    if (tracks.length > 0) {
      void playTrack(tracks[0], tracks);
      onClose();
    }
  };

  return (
    <View style={styles.overlay}>
      <Pressable style={styles.backdrop} onPress={onClose} />

      <View
        style={[
          styles.sheet,
          {
            backgroundColor: theme.surfaceElevated,
            borderTopColor: theme.borderStrong,
          },
        ]}
      >
        <View
          style={[
            styles.handleBar,
            { backgroundColor: theme.borderStrong },
          ]}
        />

        {/* Clean Static 3-Tab Switcher */}
        <StaticSegmented<DrawerTab>
          options={[
            { id: 'queue', label: t('player.nowPlaying'), badge: queue.length },
            {
              id: 'playlists',
              label: t('lib.myPlaylists'),
              badge: playlists.length + (favorites.length > 0 ? 1 : 0),
            },
            { id: 'recent', label: t('player.recentTab'), badge: recentTracks.length },
          ]}
          activeId={activeTab}
          onChange={(tabKey) => {
            setActiveTab(tabKey);
            if (tabKey !== 'playlists') setOpenedPlaylist(null);
            const idx = tabKey === 'queue' ? 0 : tabKey === 'playlists' ? 1 : 2;
            pagerRef.current?.scrollTo({ x: idx * drawerPageWidth, animated: false });
          }}
          theme={theme}
          height={40}
          style={{ marginBottom: 10 }}
        />

        {/* Swipeable 3-Page Body with Lens Jelly-Physics Transition */}
        <View style={{ flex: 1, position: 'relative' }}>
        <ScrollView
          ref={pagerRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
            if (drawerPageWidth <= 0) return;
            const p = e.nativeEvent.contentOffset.x / drawerPageWidth;
            drawerProgress.value = p;
            const idx = Math.max(0, Math.min(2, Math.round(p)));
            const nextTab: DrawerTab =
              idx === 0 ? 'queue' : idx === 1 ? 'playlists' : 'recent';
            if (nextTab !== activeTab) {
              setActiveTab(nextTab);
              if (nextTab !== 'playlists') setOpenedPlaylist(null);
            }
          }}
          style={{ flex: 1 }}
        >
        {/* Tab 1: Queue */}
          <View style={{ width: drawerPageWidth, flex: 1 }}>
          <View style={[styles.tabBody, { width: drawerPageWidth }]}>
            <View style={styles.subBar}>
              <Pressable
                onPress={() => void handleCycleMode()}
                style={[styles.modeSwitchBtn, { backgroundColor: theme.surfaceSoft }]}
              >
                <Ionicons name={modeMeta.icon} size={15} color={theme.primary} />
                <Text style={[styles.modeSwitchText, { color: theme.textPrimary }]}>
                  {modeMeta.label}
                </Text>
              </Pressable>
              <Pressable onPress={onClose} hitSlop={8}>
                <Ionicons name="close" size={20} color={theme.textMuted} />
              </Pressable>
            </View>

            <FlatList
              data={queue}
              keyExtractor={(item, idx) => `${item.id}_${idx}`}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={
                <View style={styles.emptyBox}>
                  <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                    {t('player.queueEmpty')}
                  </Text>
                </View>
              }
              renderItem={({ item, index }) => {
                const isActive = index === queueIndex || currentTrack?.id === item.id;
                const isFav =
                  item.isFavorite || favorites.some((f) => f.id === item.id);
                return (
                  <View
                    style={[
                      styles.trackRow,
                      isActive && { backgroundColor: theme.primarySoft },
                    ]}
                  >
                    <Pressable
                      style={styles.trackMain}
                      onPress={() => {
                        void playTrack(item, queue);
                      }}
                    >
                      {isActive ? (
                        <Ionicons
                          name="stats-chart"
                          size={14}
                          color={theme.primary}
                          style={{ marginRight: 8 }}
                        />
                      ) : null}
                      <Text
                        style={[
                          styles.trackTitle,
                          { color: isActive ? theme.primary : theme.textPrimary },
                        ]}
                        numberOfLines={1}
                      >
                        {item.title}
                        <Text
                          style={[
                            styles.trackArtist,
                            { color: isActive ? theme.primary : theme.textSecondary },
                          ]}
                        >
                          {' '}
                          - {item.artist}
                        </Text>
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => void toggleFavoriteTrack(item)}
                      style={styles.rowIconBtn}
                      hitSlop={6}
                    >
                      <Ionicons
                        name={isFav ? 'heart' : 'heart-outline'}
                        size={17}
                        color={isFav ? theme.coral : theme.textMuted}
                      />
                    </Pressable>

                    <Pressable
                      onPress={() => removeFromQueue(index)}
                      style={styles.rowIconBtn}
                      hitSlop={6}
                    >
                      <Ionicons name="close" size={17} color={theme.textMuted} />
                    </Pressable>
                  </View>
                );
              }}
            />
          </View>
          </View>

        {/* Tab 2: My Playlists */}
          <View style={{ width: drawerPageWidth, flex: 1 }}>
          <View style={[styles.tabBody, { width: drawerPageWidth }]}>
            {openedPlaylist ? (
              <>
                <View style={styles.subBar}>
                  <Pressable
                    onPress={() => setOpenedPlaylist(null)}
                    style={styles.backBtn}
                    hitSlop={8}
                  >
                    <Ionicons name="chevron-back" size={18} color={theme.textPrimary} />
                    <Text
                      style={[styles.openedTitle, { color: theme.textPrimary }]}
                      numberOfLines={1}
                    >
                      {openedPlaylist.name}（{openedPlaylist.items.length}）
                    </Text>
                  </Pressable>
                  {openedPlaylist.items.length > 0 ? (
                    <Pressable
                      onPress={() => {
                        const list = openedPlaylist.items.map((it) => it.track);
                        void playTrack(list[0], list);
                        onClose();
                      }}
                      style={[
                        styles.playAllChip,
                        { backgroundColor: theme.primary },
                      ]}
                    >
                      <Ionicons name="play" size={12} color={theme.textOnPrimary} />
                      <Text
                        style={[styles.playAllText, { color: theme.textOnPrimary }]}
                      >
                        {t('common.playAll')}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>

                <FlatList
                  data={openedPlaylist.items}
                  keyExtractor={(entry, idx) =>
                    entry.itemId != null ? String(entry.itemId) : `${entry.track.id}_${idx}`
                  }
                  showsVerticalScrollIndicator={false}
                  ListEmptyComponent={
                    <View style={styles.emptyBox}>
                      <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                        {t('lib.playlistNoPlayable')}
                      </Text>
                    </View>
                  }
                  renderItem={({ item: entry }) => {
                    const track = entry.track;
                    const isActive = currentTrack?.id === track.id;
                    return (
                      <View
                        style={[
                          styles.trackRow,
                          isActive && { backgroundColor: theme.primarySoft },
                        ]}
                      >
                        <Pressable
                          style={styles.trackMain}
                          onPress={() => {
                            const list = openedPlaylist.items.map((it) => it.track);
                            void playTrack(track, list);
                            onClose();
                          }}
                        >
                          {isActive ? (
                            <Ionicons
                              name="stats-chart"
                              size={14}
                              color={theme.primary}
                              style={{ marginRight: 8 }}
                            />
                          ) : null}
                          <Text
                            style={[
                              styles.trackTitle,
                              { color: isActive ? theme.primary : theme.textPrimary },
                            ]}
                            numberOfLines={1}
                          >
                            {track.title}
                            <Text
                              style={[
                                styles.trackArtist,
                                { color: theme.textSecondary },
                              ]}
                            >
                              {' '}
                              - {track.artist}
                            </Text>
                          </Text>
                        </Pressable>

                        {openedPlaylist.id !== '__favorites__' &&
                        entry.itemId != null ? (
                          <Pressable
                            onPress={() =>
                              confirmRemoveFromOpenedPlaylist(
                                entry.itemId!,
                                track.title
                              )
                            }
                            style={styles.rowIconBtn}
                            hitSlop={6}
                          >
                            <Ionicons
                              name="trash-outline"
                              size={16}
                              color={theme.textMuted}
                            />
                          </Pressable>
                        ) : null}
                      </View>
                    );
                  }}
                />
              </>
            ) : loadingPlaylist ? (
              <View style={styles.emptyBox}>
                <ActivityIndicator color={theme.primary} />
              </View>
            ) : (
              <FlatList
                data={playlists}
                keyExtractor={(item) => item.id}
                showsVerticalScrollIndicator={false}
                ListHeaderComponent={
                  favorites.length > 0 ? (
                    <Pressable
                      style={[
                        styles.playlistCard,
                        {
                          backgroundColor: theme.surfaceSoft,
                          borderColor: theme.border,
                        },
                      ]}
                      onPress={() =>
                        setOpenedPlaylist({
                          id: '__favorites__',
                          name: t('lib.myFavoritesTitle'),
                          items: favorites.map((track) => ({ track })),
                        })
                      }
                    >
                      <View
                        style={[
                          styles.plIconBox,
                          { backgroundColor: theme.coralSoft },
                        ]}
                      >
                        <Ionicons name="heart" size={18} color={theme.coral} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.plName, { color: theme.textPrimary }]}>
                          {t('lib.myFavoritesTitle')}
                        </Text>
                        <Text style={[styles.plMeta, { color: theme.textSecondary }]}>
                          {t('lib.favTracksCount', { count: favorites.length })}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => {
                          void playTrack(favorites[0], favorites);
                          onClose();
                        }}
                        style={[
                          styles.plPlayCircle,
                          { backgroundColor: theme.primarySoft },
                        ]}
                        hitSlop={8}
                      >
                        <Ionicons name="play" size={14} color={theme.primary} />
                      </Pressable>
                    </Pressable>
                  ) : null
                }
                ListEmptyComponent={
                  favorites.length === 0 ? (
                    <View style={styles.emptyBox}>
                      <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                        {t('lib.noPlaylistsInMine')}
                      </Text>
                    </View>
                  ) : null
                }
                renderItem={({ item }) => (
                  <Pressable
                    style={[
                      styles.playlistCard,
                      {
                        backgroundColor: theme.surfaceSoft,
                        borderColor: theme.border,
                      },
                    ]}
                    onPress={() => void openPlaylistTracks(item)}
                  >
                    <View
                      style={[
                        styles.plIconBox,
                        { backgroundColor: theme.primarySoft },
                      ]}
                    >
                      <Ionicons name="musical-notes" size={18} color={theme.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[styles.plName, { color: theme.textPrimary }]}
                        numberOfLines={1}
                      >
                        {item.name}
                      </Text>
                      <Text style={[styles.plMeta, { color: theme.textSecondary }]}>
                        {t('common.songsCount', { count: item.trackCount ?? 0 })} ·{' '}
                        {formatOriginPlatformLabel(item.originPlatform, 'import')}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => void playWholePlaylist(item)}
                      style={[
                        styles.plPlayCircle,
                        { backgroundColor: theme.primarySoft },
                      ]}
                      hitSlop={8}
                    >
                      <Ionicons name="play" size={14} color={theme.primary} />
                    </Pressable>
                  </Pressable>
                )}
              />
            )}
          </View>
          </View>

        {/* Tab 3: Recent Play History */}
          <View style={{ width: drawerPageWidth, flex: 1 }}>
          <View style={[styles.tabBody, { width: drawerPageWidth }]}>
            {loadingRecent ? (
              <View style={styles.emptyBox}>
                <ActivityIndicator color={theme.primary} />
              </View>
            ) : (
              <FlatList
                data={recentTracks}
                keyExtractor={(item, idx) => `${item.id}_${idx}`}
                showsVerticalScrollIndicator={false}
                ListEmptyComponent={
                  <View style={styles.emptyBox}>
                    <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                      {t('player.noRecentHistory')}
                    </Text>
                  </View>
                }
                renderItem={({ item }) => {
                  const isActive = currentTrack?.id === item.id;
                  const isFav =
                    item.isFavorite || favorites.some((f) => f.id === item.id);
                  return (
                    <View
                      style={[
                        styles.trackRow,
                        isActive && { backgroundColor: theme.primarySoft },
                      ]}
                    >
                      <Pressable
                        style={styles.trackMain}
                        onPress={() => {
                          void playTrack(item, recentTracks);
                          onClose();
                        }}
                      >
                        {isActive ? (
                          <Ionicons
                            name="stats-chart"
                            size={14}
                            color={theme.primary}
                            style={{ marginRight: 8 }}
                          />
                        ) : null}
                        <Text
                          style={[
                            styles.trackTitle,
                            { color: isActive ? theme.primary : theme.textPrimary },
                          ]}
                          numberOfLines={1}
                        >
                          {item.title}
                          <Text
                            style={[
                              styles.trackArtist,
                              { color: theme.textSecondary },
                            ]}
                          >
                            {' '}
                            - {item.artist}
                          </Text>
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => void toggleFavoriteTrack(item)}
                        style={styles.rowIconBtn}
                        hitSlop={6}
                      >
                        <Ionicons
                          name={isFav ? 'heart' : 'heart-outline'}
                          size={17}
                          color={isFav ? theme.coral : theme.textMuted}
                        />
                      </Pressable>
                    </View>
                  );
                }}
              />
            )}
          </View>
          </View>
        </ScrollView>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 40,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(12, 10, 22, 0.5)',
  },
  sheet: {
    height: '64%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 16,
  },
  handleBar: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    marginBottom: 12,
  },
  tabHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: 8,
  },
  tabBtn: {
    paddingVertical: 4,
  },
  tabLabelRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  tabText: {
    fontSize: 15,
  },
  tabCount: {
    fontSize: 11,
    fontWeight: '700',
  },
  tabUnderline: {
    height: 3,
    borderRadius: 2,
    marginTop: 6,
  },
  tabBody: {
    flex: 1,
    marginTop: 10,
  },
  subBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  modeSwitchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  modeSwitchText: {
    fontSize: 12,
    fontWeight: '700',
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 12,
    marginBottom: 2,
  },
  trackMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 8,
  },
  trackTitle: {
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
  },
  trackArtist: {
    fontSize: 12,
    fontWeight: '400',
  },
  rowIconBtn: {
    padding: 6,
  },
  backBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  openedTitle: {
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  playAllChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  playAllText: {
    fontSize: 12,
    fontWeight: '700',
  },
  playlistCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 8,
  },
  plIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plName: {
    fontSize: 14,
    fontWeight: '700',
  },
  plMeta: {
    fontSize: 11,
    marginTop: 2,
  },
  plPlayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: 13,
  },
});
