import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LocalTrack, Playlist } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { PlayHistoryRepo, PlaylistRepo } from '@/db/repositories';
import { AKColors } from '@/theme/tokens';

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

  // Drill-down inside "我的歌单"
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

  if (!visible) return null;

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
    <View style={styles.overlay}>
      <Pressable style={styles.backdrop} onPress={onClose} />

      <View style={styles.sheet}>
        {/* Drag handle */}
        <View style={styles.handleBar} />

        {/* 3-Tab Header (inspired by Image 4) */}
        <View style={styles.tabHeader}>
          {(
            [
              { key: 'queue' as DrawerTab, label: '正在播放', count: queue.length },
              {
                key: 'playlists' as DrawerTab,
                label: '我的歌单',
                count: playlists.length + (favorites.length > 0 ? 1 : 0),
              },
              { key: 'recent' as DrawerTab, label: '最近播放', count: recentTracks.length },
            ]
          ).map((tab) => {
            const active = activeTab === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => {
                  setActiveTab(tab.key);
                  if (tab.key !== 'playlists') setOpenedPlaylist(null);
                }}
                style={styles.tabBtn}
              >
                <View style={styles.tabLabelRow}>
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>
                    {tab.label}
                  </Text>
                  <Text style={[styles.tabCount, active && styles.tabCountActive]}>
                    {tab.count}
                  </Text>
                </View>
                <View style={[styles.tabUnderline, active && styles.tabUnderlineActive]} />
              </Pressable>
            );
          })}
        </View>

        {/* Tab 1: Current Playback Queue */}
        {activeTab === 'queue' ? (
          <View style={styles.tabBody}>
            <View style={styles.subBar}>
              <Pressable onPress={() => void handleCycleMode()} style={styles.modeSwitchBtn}>
                <Ionicons name={modeMeta.icon} size={16} color={AKColors.textSecondary} />
                <Text style={styles.modeSwitchText}>{modeMeta.label}</Text>
              </Pressable>
              <Pressable onPress={onClose} hitSlop={8}>
                <Ionicons name="close" size={20} color={AKColors.textMuted} />
              </Pressable>
            </View>

            <FlatList
              data={queue}
              keyExtractor={(item, idx) => `${item.id}_${idx}`}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={
                <View style={styles.emptyBox}>
                  <Text style={styles.emptyText}>当前播放队列为空</Text>
                </View>
              }
              renderItem={({ item, index }) => {
                const isActive =
                  index === queueIndex || currentTrack?.id === item.id;
                return (
                  <View style={styles.trackRow}>
                    <Pressable
                      style={styles.trackMain}
                      onPress={() => void playTrack(item)}
                    >
                      {isActive ? (
                        <Ionicons
                          name="stats-chart"
                          size={14}
                          color={AKColors.yellow}
                          style={{ marginRight: 8 }}
                        />
                      ) : null}
                      <Text
                        style={[
                          styles.trackTitle,
                          isActive && styles.trackTitleActive,
                        ]}
                        numberOfLines={1}
                      >
                        {item.title}
                        <Text
                          style={[
                            styles.trackArtistInline,
                            isActive && styles.trackArtistActive,
                          ]}
                        >
                          {' '}
                          - {item.artist}
                        </Text>
                      </Text>
                    </Pressable>

                    <View style={styles.rowActions}>
                      <Pressable
                        onPress={() => void toggleFavoriteTrack(item)}
                        hitSlop={8}
                        style={styles.actionIconBtn}
                      >
                        <Ionicons
                          name={item.isFavorite ? 'heart' : 'heart-outline'}
                          size={18}
                          color={
                            item.isFavorite ? AKColors.danger : AKColors.textMuted
                          }
                        />
                      </Pressable>
                      <Pressable
                        onPress={() => removeFromQueue(index)}
                        hitSlop={8}
                        style={styles.actionIconBtn}
                      >
                        <Ionicons
                          name="close"
                          size={18}
                          color={AKColors.textMuted}
                        />
                      </Pressable>
                    </View>
                  </View>
                );
              }}
            />
          </View>
        ) : null}

        {/* Tab 2: My Playlists (with inline song browser) */}
        {activeTab === 'playlists' ? (
          <View style={styles.tabBody}>
            {openedPlaylist ? (
              <>
                <View style={styles.subBar}>
                  <Pressable
                    onPress={() => setOpenedPlaylist(null)}
                    style={styles.modeSwitchBtn}
                  >
                    <Ionicons
                      name="chevron-back"
                      size={18}
                      color={AKColors.textPrimary}
                    />
                    <Text style={styles.playlistDrillTitle} numberOfLines={1}>
                      {openedPlaylist.name}（{openedPlaylist.tracks.length}首）
                    </Text>
                  </Pressable>
                  {openedPlaylist.tracks.length > 0 ? (
                    <Pressable
                      onPress={() => {
                        void playTrack(
                          openedPlaylist.tracks[0],
                          openedPlaylist.tracks
                        );
                        onClose();
                      }}
                      style={styles.playAllChip}
                    >
                      <Ionicons name="play" size={12} color={AKColors.textInverse} />
                      <Text style={styles.playAllChipText}>播放全部</Text>
                    </Pressable>
                  ) : null}
                </View>

                <FlatList
                  data={openedPlaylist.tracks}
                  keyExtractor={(item, idx) => `${item.id}_${idx}`}
                  showsVerticalScrollIndicator={false}
                  ListEmptyComponent={
                    <View style={styles.emptyBox}>
                      <Text style={styles.emptyText}>该歌单暂无可播曲目</Text>
                    </View>
                  }
                  renderItem={({ item }) => {
                    const isActive = currentTrack?.id === item.id;
                    return (
                      <View style={styles.trackRow}>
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
                              color={AKColors.yellow}
                              style={{ marginRight: 8 }}
                            />
                          ) : null}
                          <Text
                            style={[
                              styles.trackTitle,
                              isActive && styles.trackTitleActive,
                            ]}
                            numberOfLines={1}
                          >
                            {item.title}
                            <Text
                              style={[
                                styles.trackArtistInline,
                                isActive && styles.trackArtistActive,
                              ]}
                            >
                              {' '}
                              - {item.artist}
                            </Text>
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => void toggleFavoriteTrack(item)}
                          hitSlop={8}
                          style={styles.actionIconBtn}
                        >
                          <Ionicons
                            name={item.isFavorite ? 'heart' : 'heart-outline'}
                            size={18}
                            color={
                              item.isFavorite ? AKColors.danger : AKColors.textMuted
                            }
                          />
                        </Pressable>
                      </View>
                    );
                  }}
                />
              </>
            ) : loadingPlaylist ? (
              <View style={styles.emptyBox}>
                <ActivityIndicator color={AKColors.cyan} />
              </View>
            ) : (
              <FlatList
                data={playlists}
                keyExtractor={(item) => item.id}
                showsVerticalScrollIndicator={false}
                ListHeaderComponent={
                  favorites.length > 0 ? (
                    <View style={styles.playlistRow}>
                      <Pressable
                        style={styles.playlistMain}
                        onPress={() =>
                          setOpenedPlaylist({
                            id: '__favorites__',
                            name: '我喜欢的音乐',
                            tracks: favorites,
                          })
                        }
                      >
                        <View style={[styles.playlistIconBox, { borderColor: AKColors.danger }]}>
                          <Ionicons name="heart" size={18} color={AKColors.danger} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.playlistName}>我喜欢的音乐</Text>
                          <Text style={styles.playlistMeta}>{favorites.length} 首红心曲目</Text>
                        </View>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          void playTrack(favorites[0], favorites);
                          onClose();
                        }}
                        style={styles.playlistPlayBtn}
                        hitSlop={8}
                      >
                        <Ionicons name="play-circle" size={26} color={AKColors.yellow} />
                      </Pressable>
                    </View>
                  ) : null
                }
                ListEmptyComponent={
                  favorites.length === 0 ? (
                    <View style={styles.emptyBox}>
                      <Text style={styles.emptyText}>暂无歌单，可在「歌单」页创建或导入</Text>
                    </View>
                  ) : null
                }
                renderItem={({ item }) => (
                  <View style={styles.playlistRow}>
                    <Pressable
                      style={styles.playlistMain}
                      onPress={() => void openPlaylistTracks(item)}
                    >
                      <View style={styles.playlistIconBox}>
                        <Ionicons name="albums-outline" size={18} color={AKColors.cyan} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.playlistName} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <Text style={styles.playlistMeta}>
                          {item.trackCount ?? 0} 首 ·{' '}
                          {item.originPlatform === 'qq'
                            ? 'QQ 音乐'
                            : item.originPlatform === 'kugou'
                              ? '酷狗音乐'
                              : '本地歌单'}
                        </Text>
                      </View>
                    </Pressable>
                    <Pressable
                      onPress={() => void playWholePlaylist(item)}
                      style={styles.playlistPlayBtn}
                      hitSlop={8}
                    >
                      <Ionicons name="play-circle" size={26} color={AKColors.cyan} />
                    </Pressable>
                  </View>
                )}
              />
            )}
          </View>
        ) : null}

        {/* Tab 3: Recent Play History */}
        {activeTab === 'recent' ? (
          <View style={styles.tabBody}>
            {loadingRecent ? (
              <View style={styles.emptyBox}>
                <ActivityIndicator color={AKColors.cyan} />
              </View>
            ) : (
              <FlatList
                data={recentTracks}
                keyExtractor={(item, idx) => `${item.id}_${idx}`}
                showsVerticalScrollIndicator={false}
                ListEmptyComponent={
                  <View style={styles.emptyBox}>
                    <Text style={styles.emptyText}>暂无最近播放记录</Text>
                  </View>
                }
                renderItem={({ item }) => {
                  const isActive = currentTrack?.id === item.id;
                  return (
                    <View style={styles.trackRow}>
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
                            color={AKColors.yellow}
                            style={{ marginRight: 8 }}
                          />
                        ) : null}
                        <Text
                          style={[
                            styles.trackTitle,
                            isActive && styles.trackTitleActive,
                          ]}
                          numberOfLines={1}
                        >
                          {item.title}
                          <Text
                            style={[
                              styles.trackArtistInline,
                              isActive && styles.trackArtistActive,
                            ]}
                          >
                            {' '}
                            - {item.artist}
                          </Text>
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => void toggleFavoriteTrack(item)}
                        hitSlop={8}
                        style={styles.actionIconBtn}
                      >
                        <Ionicons
                          name={item.isFavorite ? 'heart' : 'heart-outline'}
                          size={18}
                          color={
                            item.isFavorite ? AKColors.danger : AKColors.textMuted
                          }
                        />
                      </Pressable>
                    </View>
                  );
                }}
              />
            )}
          </View>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
    zIndex: 50,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
  },
  sheet: {
    height: '64%',
    backgroundColor: '#171A1F',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 18,
  },
  handleBar: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    marginBottom: 12,
  },
  tabHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 22,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
    paddingBottom: 10,
  },
  tabBtn: {
    alignItems: 'flex-start',
  },
  tabLabelRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  tabText: {
    fontSize: 15,
    fontWeight: '600',
    color: AKColors.textMuted,
  },
  tabTextActive: {
    color: AKColors.textPrimary,
    fontWeight: '800',
  },
  tabCount: {
    fontSize: 11,
    color: AKColors.textMuted,
  },
  tabCountActive: {
    color: AKColors.textSecondary,
  },
  tabUnderline: {
    marginTop: 6,
    height: 2.5,
    width: '100%',
    borderRadius: 2,
    backgroundColor: 'transparent',
  },
  tabUnderlineActive: {
    backgroundColor: AKColors.yellow,
  },
  tabBody: {
    flex: 1,
    paddingTop: 10,
  },
  subBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
  },
  modeSwitchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  modeSwitchText: {
    color: AKColors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  playlistDrillTitle: {
    color: AKColors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
    flex: 1,
  },
  playAllChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: AKColors.yellow,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  playAllChipText: {
    color: AKColors.textInverse,
    fontSize: 11,
    fontWeight: '800',
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  trackMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 8,
  },
  trackTitle: {
    color: AKColors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
  },
  trackTitleActive: {
    color: AKColors.yellow,
    fontWeight: '800',
  },
  trackArtistInline: {
    color: AKColors.textMuted,
    fontSize: 12,
    fontWeight: '400',
  },
  trackArtistActive: {
    color: AKColors.cyan,
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  actionIconBtn: {
    padding: 4,
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  playlistMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  playlistIconBox: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: AKColors.bgPanel,
    borderWidth: 1,
    borderColor: AKColors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playlistName: {
    color: AKColors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  playlistMeta: {
    color: AKColors.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  playlistPlayBtn: {
    padding: 4,
  },
  emptyBox: {
    paddingTop: 48,
    alignItems: 'center',
  },
  emptyText: {
    color: AKColors.textMuted,
    fontSize: 13,
  },
});
