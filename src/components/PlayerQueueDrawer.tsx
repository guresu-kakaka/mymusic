import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import { LensSegmented } from './LensTabs';
import { LensSwipePage } from './LensMotionTransitions';
import { LensModalShell } from './LensModalShell';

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
    tracks: LocalTrack[];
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

  const modeMeta = {
    queue: { label: '顺序播放', icon: 'repeat-outline' as const },
    track: { label: '单曲播放', icon: 'sync-outline' as const },
    shuffle: { label: '随机播放（真随机）', icon: 'shuffle-outline' as const },
    off: { label: '顺序播放', icon: 'repeat-outline' as const },
  }[repeatMode];

  const handleCycleMode = async () => {
    await cycleRepeatMode();
    const next = useAppStore.getState().settings.repeatMode;
    const msg =
      next === 'shuffle'
        ? '已切换：随机播放（真随机）'
        : next === 'track'
          ? '已切换：单曲播放'
          : '已切换：顺序播放';
    onModeToast?.(msg);
  };

  const openPlaylistTracks = async (pl: Playlist) => {
    setLoadingPlaylist(true);
    try {
      const items = await PlaylistRepo.getTracks(pl.id);
      const tracks = items
        .map((it) => it.track)
        .filter((t): t is LocalTrack => Boolean(t));
      setOpenedPlaylist({ id: pl.id, name: pl.name, tracks });
    } finally {
      setLoadingPlaylist(false);
    }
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
    <LensModalShell
      visible={visible}
      onClose={onClose}
      variant="sheet"
      inline
      theme={theme}
      backdropColor="rgba(12, 10, 22, 0.5)"
      contentStyle={[
        styles.sheet,
        {
          backgroundColor: theme.surfaceElevated,
          borderTopColor: theme.borderStrong,
        },
      ]}
    >
      <View style={{ flex: 1 }}>
        <View
          style={[
            styles.handleBar,
            { backgroundColor: theme.borderStrong },
          ]}
        />

        {/* Lens Jelly-Physics 3-Tab Switcher (Draggable + Synced with Horizontal Swipe) */}
        <LensSegmented<DrawerTab>
          options={[
            { id: 'queue', label: '正在播放', badge: queue.length },
            {
              id: 'playlists',
              label: '我的歌单',
              badge: playlists.length + (favorites.length > 0 ? 1 : 0),
            },
            { id: 'recent', label: '最近播放', badge: recentTracks.length },
          ]}
          activeId={activeTab}
          scrollProgress={drawerProgress}
          onChange={(tabKey) => {
            setActiveTab(tabKey);
            if (tabKey !== 'playlists') setOpenedPlaylist(null);
            const idx = tabKey === 'queue' ? 0 : tabKey === 'playlists' ? 1 : 2;
            pagerRef.current?.scrollTo({ x: idx * drawerPageWidth, animated: true });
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
          <LensSwipePage index={0} progress={drawerProgress} width={drawerPageWidth} theme={theme}>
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
                    当前播放队列为空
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
          </LensSwipePage>

        {/* Tab 2: My Playlists */}
          <LensSwipePage index={1} progress={drawerProgress} width={drawerPageWidth} theme={theme}>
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
                      {openedPlaylist.name}（{openedPlaylist.tracks.length}）
                    </Text>
                  </Pressable>
                  {openedPlaylist.tracks.length > 0 ? (
                    <Pressable
                      onPress={() => {
                        void playTrack(openedPlaylist.tracks[0], openedPlaylist.tracks);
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
                        播放全部
                      </Text>
                    </Pressable>
                  ) : null}
                </View>

                <FlatList
                  data={openedPlaylist.tracks}
                  keyExtractor={(item, idx) => `${item.id}_${idx}`}
                  showsVerticalScrollIndicator={false}
                  ListEmptyComponent={
                    <View style={styles.emptyBox}>
                      <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                        该歌单暂无可播放曲目
                      </Text>
                    </View>
                  }
                  renderItem={({ item }) => {
                    const isActive = currentTrack?.id === item.id;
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
                            void playTrack(item, openedPlaylist.tracks);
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
                          name: '我喜欢的音乐',
                          tracks: favorites,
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
                          我喜欢的音乐
                        </Text>
                        <Text style={[styles.plMeta, { color: theme.textSecondary }]}>
                          {favorites.length} 首收藏曲目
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
                        暂无歌单，可在「我的」页面创建或导入歌单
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
                        {item.trackCount ?? 0} 首 ·{' '}
                        {item.originPlatform === 'qq'
                          ? 'QQ音乐导入'
                          : item.originPlatform === 'kugou'
                            ? '酷狗导入'
                            : '本地歌单'}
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
          </LensSwipePage>

        {/* Tab 3: Recent Play History */}
          <LensSwipePage index={2} progress={drawerProgress} width={drawerPageWidth} theme={theme}>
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
                      还没有播放记录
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
          </LensSwipePage>
        </ScrollView>
        </View>
      </View>
    </LensModalShell>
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
