import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { LocalTrack, Playlist } from '@/types';
import { PlaylistRepo } from '@/db/repositories';
import { useAppStore } from '@/store/useAppStore';
import { formatDurationMs } from '@/theme/tokens';
import { getCardShadow, isEndfieldTheme, useTheme } from '@/theme/themes';
import { TrackActionSheetModal } from '@/components/TrackActionSheetModal';

interface TabletPlaylistsViewProps {
  onOpenImport: () => void;
}

export const TabletPlaylistsView: React.FC<TabletPlaylistsViewProps> = ({
  onOpenImport,
}) => {
  const theme = useTheme();
  const cardShadow = getCardShadow(theme);
  const endfield = isEndfieldTheme(theme);

  const playlists = useAppStore((s) => s.playlists);
  const queue = useAppStore((s) => s.queue);
  const currentTrack = useAppStore((s) => s.currentTrack);
  const refreshLibrary = useAppStore((s) => s.refreshLibrary);
  const playTrack = useAppStore((s) => s.playTrack);

  const [selectedPlaylist, setSelectedPlaylist] = useState<Playlist | null>(null);
  const [tracks, setTracks] = useState<LocalTrack[]>([]);
  const [loadingTracks, setLoadingTracks] = useState(false);

  const [createVisible, setCreateVisible] = useState(false);
  const [newName, setNewName] = useState('');
  const [actionTrack, setActionTrack] = useState<LocalTrack | null>(null);

  const loadPlaylistTracks = useCallback(async (pl: Playlist) => {
    setSelectedPlaylist(pl);
    setLoadingTracks(true);
    try {
      const items = await PlaylistRepo.getTracks(pl.id);
      const list: LocalTrack[] = items
        .map((it) => it.track)
        .filter((t): t is LocalTrack => Boolean(t));
      setTracks(list);
    } finally {
      setLoadingTracks(false);
    }
  }, []);

  useEffect(() => {
    if (selectedPlaylist) {
      const stillExists = playlists.find((p) => p.id === selectedPlaylist.id);
      if (!stillExists) {
        setSelectedPlaylist(null);
        setTracks([]);
      }
    }
  }, [playlists, selectedPlaylist]);

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name) return;
    await PlaylistRepo.create({ name, originPlatform: 'local' });
    await refreshLibrary();
    setNewName('');
    setCreateVisible(false);
  };

  const handleDeletePlaylist = (pl: Playlist) => {
    Alert.alert('删除歌单', `确定删除歌单「${pl.name}」吗？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: async () => {
          await PlaylistRepo.remove(pl.id);
          await refreshLibrary();
          if (selectedPlaylist?.id === pl.id) {
            setSelectedPlaylist(null);
            setTracks([]);
          }
        },
      },
    ]);
  };

  const handleRemoveTrack = async (trackId: string) => {
    if (!selectedPlaylist) return;
    const items = await PlaylistRepo.getTracks(selectedPlaylist.id);
    const target = items.find((it) => it.track?.id === trackId);
    if (target) {
      await PlaylistRepo.removeItem(target.id);
    }
    const nextItems = await PlaylistRepo.getTracks(selectedPlaylist.id);
    setTracks(
      nextItems
        .map((it) => it.track)
        .filter((t): t is LocalTrack => Boolean(t))
    );
    await refreshLibrary();
  };

  // Mode B: 3-Column Playlist Editor & Queue View (Image 3 inspired)
  if (selectedPlaylist) {
    return (
      <View style={styles.editorRoot}>
        {/* Left Column: My Playlists Switcher */}
        <View
          style={[
            styles.editorLeft,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: endfield ? 0 : 16,
            },
          ]}
        >
          <View style={styles.colHeader}>
            <Pressable
              onPress={() => setSelectedPlaylist(null)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
            >
              <Ionicons name="chevron-back" size={16} color={theme.primary} />
              <Text style={[styles.colTitle, { color: theme.textPrimary }]}>
                我的歌单
              </Text>
            </Pressable>
            <Pressable onPress={() => setCreateVisible(true)} hitSlop={8}>
              <Ionicons name="add" size={20} color={theme.primary} />
            </Pressable>
          </View>
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ gap: 6 }}
            showsVerticalScrollIndicator={false}
          >
            {playlists.map((pl) => {
              const active = pl.id === selectedPlaylist.id;
              return (
                <Pressable
                  key={pl.id}
                  onPress={() => void loadPlaylistTracks(pl)}
                  style={[
                    styles.sidePlRow,
                    {
                      backgroundColor: active ? theme.primarySoft : 'transparent',
                      borderColor: active ? theme.primary : 'transparent',
                      borderRadius: endfield ? 0 : 10,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.sidePlCover,
                      { backgroundColor: theme.surfaceSoft },
                    ]}
                  >
                    {pl.coverUrl ? (
                      <Image
                        source={{ uri: pl.coverUrl }}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                      />
                    ) : (
                      <Ionicons name="musical-notes" size={16} color={theme.primary} />
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.sidePlName,
                        { color: active ? theme.primary : theme.textPrimary },
                      ]}
                      numberOfLines={1}
                    >
                      {pl.name}
                    </Text>
                    <Text style={[styles.sidePlMeta, { color: theme.textMuted }]}>
                      {pl.trackCount ?? 0} 首
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Center Column: Active Playlist Track Table */}
        <View
          style={[
            styles.editorCenter,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: endfield ? 0 : 16,
            },
          ]}
        >
          <View style={styles.plBannerRow}>
            <View
              style={[
                styles.plBannerCover,
                { backgroundColor: theme.surfaceSoft },
              ]}
            >
              {selectedPlaylist.coverUrl ? (
                <Image
                  source={{ uri: selectedPlaylist.coverUrl }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                />
              ) : (
                <Ionicons name="disc" size={28} color={theme.primary} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.plBannerTitle,
                  { color: theme.textPrimary, fontFamily: theme.fontHeading },
                ]}
                numberOfLines={1}
              >
                {selectedPlaylist.name}
              </Text>
              <Text style={[styles.plBannerSub, { color: theme.textSecondary }]}>
                {tracks.length} 首曲目 · 点击歌曲立即播放
              </Text>
            </View>
            <Pressable
              onPress={() => {
                if (tracks.length > 0) void playTrack(tracks[0], tracks);
              }}
              style={[
                styles.actionPill,
                {
                  backgroundColor: theme.primary,
                  borderRadius: endfield ? 0 : 999,
                },
              ]}
            >
              <Ionicons name="play" size={14} color={theme.textOnPrimary} />
              <Text
                style={{
                  color: theme.textOnPrimary,
                  fontSize: 12,
                  fontWeight: '800',
                }}
              >
                播放全部
              </Text>
            </Pressable>
            <Pressable
              onPress={() => handleDeletePlaylist(selectedPlaylist)}
              hitSlop={8}
              style={{ padding: 6 }}
            >
              <Ionicons name="trash-outline" size={18} color={theme.textMuted} />
            </Pressable>
          </View>

          <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
            {loadingTracks ? (
              <View style={styles.centerBox}>
                <ActivityIndicator color={theme.primary} />
              </View>
            ) : tracks.length === 0 ? (
              <View style={styles.centerBox}>
                <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                  该歌单暂无歌曲，可通过顶部「导入外部歌单」批量导入
                </Text>
              </View>
            ) : (
              tracks.map((t, idx) => {
                const isCur = currentTrack?.id === t.id;
                return (
                  <Pressable
                    key={`${t.id}_${idx}`}
                    onPress={() => void playTrack(t, tracks)}
                    style={[
                      styles.trackRow,
                      {
                        backgroundColor: isCur ? theme.primarySoft : 'transparent',
                        borderBottomColor: theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.rowIdx,
                        { color: isCur ? theme.primary : theme.textMuted },
                      ]}
                    >
                      {isCur ? '▶' : idx + 1}
                    </Text>
                    <View style={{ flex: 1.5 }}>
                      <Text
                        style={[
                          styles.rowTitle,
                          { color: isCur ? theme.primary : theme.textPrimary },
                        ]}
                        numberOfLines={1}
                      >
                        {t.title}
                      </Text>
                    </View>
                    <Text
                      style={[styles.rowArtist, { color: theme.textSecondary }]}
                      numberOfLines={1}
                    >
                      {t.artist}
                    </Text>
                    <Text style={[styles.rowDur, { color: theme.textMuted }]}>
                      {t.durationMs > 0 ? formatDurationMs(t.durationMs) : '--:--'}
                    </Text>
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        setActionTrack(t);
                      }}
                      hitSlop={8}
                      style={{ padding: 4 }}
                    >
                      <Ionicons
                        name="ellipsis-vertical"
                        size={16}
                        color={theme.textSecondary}
                      />
                    </Pressable>
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        void handleRemoveTrack(t.id);
                      }}
                      hitSlop={8}
                      style={{ padding: 4 }}
                    >
                      <Ionicons name="close" size={16} color={theme.textMuted} />
                    </Pressable>
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </View>

        {/* Right Column: Live Play Queue */}
        <View
          style={[
            styles.editorRight,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: endfield ? 0 : 16,
            },
          ]}
        >
          <View style={styles.colHeader}>
            <Text style={[styles.colTitle, { color: theme.textPrimary }]}>
              播放队列
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 11.5 }}>
              {queue.length} 首
            </Text>
          </View>
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ gap: 6 }}
            showsVerticalScrollIndicator={false}
          >
            {queue.length === 0 ? (
              <Text
                style={{
                  color: theme.textMuted,
                  fontSize: 12,
                  textAlign: 'center',
                  marginTop: 28,
                }}
              >
                队列为空
              </Text>
            ) : (
              queue.map((q, i) => {
                const active = currentTrack?.id === q.id;
                return (
                  <Pressable
                    key={`q_${q.id}_${i}`}
                    onPress={() => void playTrack(q, queue)}
                    style={[
                      styles.queueRow,
                      {
                        backgroundColor: active ? theme.primarySoft : theme.surfaceSoft,
                        borderRadius: endfield ? 0 : 10,
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.queueTitle,
                          { color: active ? theme.primary : theme.textPrimary },
                        ]}
                        numberOfLines={1}
                      >
                        {q.title}
                      </Text>
                      <Text
                        style={[styles.queueArtist, { color: theme.textMuted }]}
                        numberOfLines={1}
                      >
                        {q.artist}
                      </Text>
                    </View>
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </View>

        <TrackActionSheetModal
          visible={Boolean(actionTrack)}
          track={actionTrack}
          onClose={() => setActionTrack(null)}
        />
      </View>
    );
  }

  // Mode A: Playlist Grid View (Image 2 inspired)
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={styles.gridContent}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.gridHeader}>
        <View>
          <Text
            style={[
              styles.pageTitle,
              { color: theme.textPrimary, fontFamily: theme.fontHeading },
            ]}
          >
            我的歌单
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 12.5, marginTop: 2 }}>
            共 {playlists.length} 个歌单 · 点击进入三栏歌单编辑器
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable
            onPress={onOpenImport}
            style={[
              styles.actionPill,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                borderWidth: 1,
                borderRadius: endfield ? 0 : 999,
              },
            ]}
          >
            <Ionicons name="cloud-download-outline" size={15} color={theme.primary} />
            <Text style={{ color: theme.textPrimary, fontSize: 12.5, fontWeight: '700' }}>
              导入外部歌单
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setCreateVisible(true)}
            style={[
              styles.actionPill,
              {
                backgroundColor: theme.primary,
                borderRadius: endfield ? 0 : 999,
              },
            ]}
          >
            <Ionicons name="add" size={16} color={theme.textOnPrimary} />
            <Text
              style={{
                color: theme.textOnPrimary,
                fontSize: 12.5,
                fontWeight: '800',
              }}
            >
              新建歌单
            </Text>
          </Pressable>
        </View>
      </View>

      {playlists.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: endfield ? 0 : 18,
            },
          ]}
        >
          <Ionicons name="albums-outline" size={36} color={theme.primary} />
          <Text style={{ color: theme.textPrimary, fontSize: 15, fontWeight: '700' }}>
            还没有歌单
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 12.5 }}>
            点击右上角「新建歌单」或「导入外部歌单」（支持网易云 / QQ 音乐 / Apple Music）
          </Text>
        </View>
      ) : (
        <View style={styles.cardsWrap}>
          {playlists.map((pl) => (
            <Pressable
              key={pl.id}
              onPress={() => void loadPlaylistTracks(pl)}
              style={[
                styles.plCard,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                  borderRadius: endfield ? 0 : 16,
                },
                cardShadow,
              ]}
            >
              <View
                style={[
                  styles.plCardCover,
                  { backgroundColor: theme.surfaceSoft },
                ]}
              >
                {pl.coverUrl ? (
                  <Image
                    source={{ uri: pl.coverUrl }}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                  />
                ) : (
                  <Ionicons name="musical-notes" size={32} color={theme.primary} />
                )}
              </View>
              <View style={styles.plCardBody}>
                <Text
                  style={[styles.plCardName, { color: theme.textPrimary }]}
                  numberOfLines={1}
                >
                  {pl.name}
                </Text>
                <Text style={[styles.plCardMeta, { color: theme.textSecondary }]}>
                  {pl.trackCount ?? 0} 首曲目
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      )}

      {/* Create Playlist Modal */}
      <Modal
        visible={createVisible}
        transparent
        animationType="none"
        onRequestClose={() => setCreateVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setCreateVisible(false)}
          />
          <View
            style={[
              styles.modalBox,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.borderStrong,
                borderRadius: endfield ? 0 : 18,
              },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              新建本地歌单
            </Text>
            <TextInput
              style={[
                styles.modalInput,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
              value={newName}
              onChangeText={setNewName}
              placeholder="输入歌单名称..."
              placeholderTextColor={theme.textMuted}
              autoFocus
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
              <Pressable
                onPress={() => setCreateVisible(false)}
                style={[
                  styles.actionPill,
                  { backgroundColor: theme.surfaceSoft, borderRadius: 999 },
                ]}
              >
                <Text style={{ color: theme.textSecondary, fontWeight: '700' }}>
                  取消
                </Text>
              </Pressable>
              <Pressable
                onPress={() => void handleCreate()}
                style={[
                  styles.actionPill,
                  { backgroundColor: theme.primary, borderRadius: 999 },
                ]}
              >
                <Text style={{ color: theme.textOnPrimary, fontWeight: '800' }}>
                  创建
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  gridContent: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
    gap: 16,
  },
  gridHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pageTitle: {
    fontSize: 20,
    fontWeight: '900',
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  emptyCard: {
    borderWidth: 1,
    padding: 40,
    alignItems: 'center',
    gap: 8,
  },
  cardsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  plCard: {
    width: '23.2%',
    borderWidth: 1,
    overflow: 'hidden',
  },
  plCardCover: {
    width: '100%',
    aspectRatio: 1.05,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plCardBody: {
    padding: 10,
    gap: 2,
  },
  plCardName: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  plCardMeta: {
    fontSize: 11.5,
  },
  editorRoot: {
    flex: 1,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 16,
  },
  editorLeft: {
    width: '22%',
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  editorCenter: {
    flex: 1,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  editorRight: {
    width: '25%',
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  colHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  colTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  sidePlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 7,
    borderWidth: 1,
  },
  sidePlCover: {
    width: 34,
    height: 34,
    borderRadius: 6,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sidePlName: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  sidePlMeta: {
    fontSize: 10.5,
  },
  plBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  plBannerCover: {
    width: 54,
    height: 54,
    borderRadius: 10,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  plBannerTitle: {
    fontSize: 17,
    fontWeight: '900',
  },
  plBannerSub: {
    fontSize: 12,
    marginTop: 2,
  },
  centerBox: {
    paddingVertical: 48,
    alignItems: 'center',
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
  },
  rowIdx: {
    width: 24,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '700',
  },
  rowTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  rowArtist: {
    flex: 1,
    fontSize: 12.5,
  },
  rowDur: {
    width: 44,
    textAlign: 'right',
    fontSize: 11.5,
  },
  queueRow: {
    padding: 8,
  },
  queueTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  queueArtist: {
    fontSize: 11,
    marginTop: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(10,12,18,0.52)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBox: {
    width: 360,
    borderWidth: 1,
    padding: 20,
    gap: 14,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  modalInput: {
    height: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
  },
});
