import React, { useEffect, useState } from 'react';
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
import { LocalTrack, TrackMeta } from '@/types';
import { PlaylistRepo, TrackRepo } from '@/db/repositories';
import { cacheTrackOffline } from '@/services/player/playerController';
import { useAppStore } from '@/store/useAppStore';
import { isEndfieldTheme, useTheme } from '@/theme/themes';

export interface TrackActionSheetModalProps {
  visible: boolean;
  track: TrackMeta | LocalTrack | null;
  onClose: () => void;
}

function isLocalTrack(t: TrackMeta | LocalTrack): t is LocalTrack {
  return 'externalId' in t;
}

async function ensureLocalTrack(t: TrackMeta | LocalTrack): Promise<LocalTrack> {
  if (isLocalTrack(t)) {
    const existing = await TrackRepo.getById(t.id);
    if (existing) return existing;
    return TrackRepo.upsertFromMeta({
      id: t.externalId,
      pluginId: t.pluginId,
      title: t.title,
      artist: t.artist,
      album: t.album ?? undefined,
      durationMs: t.durationMs,
      coverUrl: t.coverUrl ?? undefined,
    });
  }
  return TrackRepo.upsertFromMeta(t);
}

export const TrackActionSheetModal: React.FC<TrackActionSheetModalProps> = ({
  visible,
  track,
  onClose,
}) => {
  const theme = useTheme();
  const endfield = isEndfieldTheme(theme);

  const playlists = useAppStore((s) => s.playlists);
  const favorites = useAppStore((s) => s.favorites);
  const cachedTracks = useAppStore((s) => s.cachedTracks);
  const refreshLibrary = useAppStore((s) => s.refreshLibrary);
  const toggleFavoriteTrack = useAppStore((s) => s.toggleFavoriteTrack);

  const [pickingPlaylist, setPickingPlaylist] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [downloadPct, setDownloadPct] = useState(0);

  useEffect(() => {
    if (!visible) {
      setPickingPlaylist(false);
      setNewPlaylistName('');
      setBusyAction(null);
      setDownloadPct(0);
    }
  }, [visible]);

  if (!track) return null;

  const isFav = favorites.some(
    (f) =>
      f.id === track.id ||
      (f.pluginId === track.pluginId &&
        f.title === track.title &&
        f.artist === track.artist)
  );
  const isCached = cachedTracks.some(
    (c) =>
      c.id === track.id ||
      (c.pluginId === track.pluginId &&
        c.title === track.title &&
        c.artist === track.artist)
  );

  const handleToggleFavorite = async () => {
    setBusyAction('fav');
    try {
      const local = await ensureLocalTrack(track);
      await toggleFavoriteTrack(local);
      Alert.alert(
        isFav ? '已取消喜欢' : '已加入「我喜欢」',
        `「${track.title}」${isFav ? '已从我的收藏移除' : '已加入我喜欢的音乐'}`
      );
      onClose();
    } catch (err) {
      Alert.alert('操作失败', err instanceof Error ? err.message : '无法更新收藏状态');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownload = async () => {
    setBusyAction('download');
    setDownloadPct(0);
    try {
      const local = await ensureLocalTrack(track);
      await cacheTrackOffline(local, (ratio) => {
        setDownloadPct(Math.round(ratio * 100));
      });
      await refreshLibrary();
      Alert.alert('下载完成', `「${track.title}」已保存到离线缓存，可随时无网收听。`);
      onClose();
    } catch (err) {
      Alert.alert(
        '下载失败',
        err instanceof Error ? err.message : '当前音源暂不支持缓存该歌曲'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddToPlaylist = async (playlistId: string, playlistName: string) => {
    setBusyAction(`pl_${playlistId}`);
    try {
      const local = await ensureLocalTrack(track);
      const existingItems = await PlaylistRepo.getTracks(playlistId);
      const already = existingItems.some(
        (it) =>
          it.trackId === local.id ||
          (it.rawTitle === local.title && it.rawArtist === local.artist)
      );
      if (already) {
        Alert.alert('已在歌单中', `「${track.title}」已在歌单「${playlistName}」里啦。`);
        onClose();
        return;
      }
      await PlaylistRepo.addTrackItem({
        playlistId,
        trackId: local.id,
        position: existingItems.length,
        matchStatus: 'matched',
        rawTitle: local.title,
        rawArtist: local.artist,
        rawDurationMs: local.durationMs ?? 0,
      });
      await refreshLibrary();
      Alert.alert('已加入歌单', `已将「${track.title}」添加到「${playlistName}」。`);
      onClose();
    } catch (err) {
      Alert.alert('添加失败', err instanceof Error ? err.message : '无法添加到歌单');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateAndAdd = async () => {
    const name = newPlaylistName.trim();
    if (!name) return;
    setBusyAction('create_pl');
    try {
      const pl = await PlaylistRepo.create({ name, originPlatform: 'local' });
      await handleAddToPlaylist(pl.id, pl.name);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.borderStrong,
              borderRadius: endfield ? 0 : 20,
            },
          ]}
        >
          {/* Track Header */}
          <View style={styles.header}>
            <View
              style={[
                styles.coverBox,
                { backgroundColor: theme.surfaceSoft },
              ]}
            >
              {track.coverUrl ? (
                <Image
                  source={{ uri: track.coverUrl }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                />
              ) : (
                <Ionicons name="musical-notes" size={20} color={theme.primary} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.title,
                  { color: theme.textPrimary, fontFamily: theme.fontHeading },
                ]}
                numberOfLines={1}
              >
                {track.title}
              </Text>
              <Text
                style={[styles.subtitle, { color: theme.textSecondary }]}
                numberOfLines={1}
              >
                {track.artist}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={theme.textSecondary} />
            </Pressable>
          </View>

          {!pickingPlaylist ? (
            /* Primary Actions: Add to Favorites / Add to Playlist / Download */
            <View style={styles.actionsList}>
              <Pressable
                disabled={Boolean(busyAction)}
                onPress={() => void handleToggleFavorite()}
                style={[
                  styles.actionRow,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                    borderRadius: endfield ? 0 : 14,
                  },
                ]}
              >
                <View
                  style={[
                    styles.actionIcon,
                    { backgroundColor: theme.coralSoft },
                  ]}
                >
                  {busyAction === 'fav' ? (
                    <ActivityIndicator size="small" color={theme.coral} />
                  ) : (
                    <Ionicons
                      name={isFav ? 'heart' : 'heart-outline'}
                      size={20}
                      color={theme.coral}
                    />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.actionTitle, { color: theme.textPrimary }]}>
                    {isFav ? '取消加入「我喜欢」' : '加入歌单（我喜欢）'}
                  </Text>
                  <Text style={[styles.actionSub, { color: theme.textSecondary }]}>
                    {isFav ? '已收藏在我的喜欢列表中' : '同步收藏到「我的收藏 / 我喜欢」'}
                  </Text>
                </View>
              </Pressable>

              <Pressable
                disabled={Boolean(busyAction)}
                onPress={() => setPickingPlaylist(true)}
                style={[
                  styles.actionRow,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                    borderRadius: endfield ? 0 : 14,
                  },
                ]}
              >
                <View
                  style={[
                    styles.actionIcon,
                    { backgroundColor: theme.primarySoft },
                  ]}
                >
                  <Ionicons
                    name="add-circle-outline"
                    size={21}
                    color={theme.primary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.actionTitle, { color: theme.textPrimary }]}>
                    添加到指定歌单
                  </Text>
                  <Text style={[styles.actionSub, { color: theme.textSecondary }]}>
                    选择现有歌单（{playlists.length} 个）或新建歌单加入
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={theme.textMuted}
                />
              </Pressable>

              <Pressable
                disabled={Boolean(busyAction)}
                onPress={() => void handleDownload()}
                style={[
                  styles.actionRow,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                    borderRadius: endfield ? 0 : 14,
                  },
                ]}
              >
                <View
                  style={[
                    styles.actionIcon,
                    { backgroundColor: theme.successSoft },
                  ]}
                >
                  {busyAction === 'download' ? (
                    <ActivityIndicator size="small" color={theme.success} />
                  ) : (
                    <Ionicons
                      name={isCached ? 'checkmark-circle' : 'cloud-download-outline'}
                      size={20}
                      color={theme.success}
                    />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.actionTitle, { color: theme.textPrimary }]}>
                    {busyAction === 'download'
                      ? `正在下载离线缓存... ${downloadPct}%`
                      : isCached
                        ? '已下载（离线缓存可用）'
                        : '下载歌曲（离线缓存）'}
                  </Text>
                  <Text style={[styles.actionSub, { color: theme.textSecondary }]}>
                    保存到本地缓存，断网也能畅听
                  </Text>
                </View>
              </Pressable>
            </View>
          ) : (
            /* Playlist Picker View */
            <View style={styles.pickerWrap}>
              <Pressable
                onPress={() => setPickingPlaylist(false)}
                style={styles.backToActions}
              >
                <Ionicons name="chevron-back" size={16} color={theme.primary} />
                <Text style={{ color: theme.primary, fontSize: 13, fontWeight: '700' }}>
                  返回操作菜单
                </Text>
              </Pressable>

              {/* Inline Create + Add */}
              <View style={styles.newPlRow}>
                <TextInput
                  style={[
                    styles.newPlInput,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                      borderRadius: endfield ? 0 : 10,
                    },
                  ]}
                  value={newPlaylistName}
                  onChangeText={setNewPlaylistName}
                  placeholder="新建歌单名并直接加入..."
                  placeholderTextColor={theme.textMuted}
                  returnKeyType="done"
                  onSubmitEditing={() => void handleCreateAndAdd()}
                />
                <Pressable
                  disabled={!newPlaylistName.trim() || Boolean(busyAction)}
                  onPress={() => void handleCreateAndAdd()}
                  style={[
                    styles.newPlBtn,
                    {
                      backgroundColor: theme.primary,
                      borderRadius: endfield ? 0 : 10,
                      opacity: !newPlaylistName.trim() ? 0.45 : 1,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: theme.textOnPrimary,
                      fontSize: 12.5,
                      fontWeight: '800',
                    }}
                  >
                    新建并加入
                  </Text>
                </Pressable>
              </View>

              <ScrollView
                style={styles.plListScroll}
                contentContainerStyle={{ gap: 8 }}
                showsVerticalScrollIndicator={false}
              >
                {playlists.length === 0 ? (
                  <Text
                    style={{
                      color: theme.textMuted,
                      fontSize: 12.5,
                      textAlign: 'center',
                      paddingVertical: 20,
                    }}
                  >
                    暂无本地歌单，可在上方输入框直接新建
                  </Text>
                ) : (
                  playlists.map((pl) => (
                    <Pressable
                      key={pl.id}
                      disabled={Boolean(busyAction)}
                      onPress={() => void handleAddToPlaylist(pl.id, pl.name)}
                      style={[
                        styles.plPickRow,
                        {
                          backgroundColor: theme.surface,
                          borderColor: theme.border,
                          borderRadius: endfield ? 0 : 12,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.plCover,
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
                          <Ionicons
                            name="musical-notes"
                            size={16}
                            color={theme.primary}
                          />
                        )}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[styles.plName, { color: theme.textPrimary }]}
                          numberOfLines={1}
                        >
                          {pl.name}
                        </Text>
                        <Text style={[styles.plMeta, { color: theme.textMuted }]}>
                          {pl.trackCount ?? 0} 首曲目
                        </Text>
                      </View>
                      {busyAction === `pl_${pl.id}` ? (
                        <ActivityIndicator size="small" color={theme.primary} />
                      ) : (
                        <Ionicons name="add" size={20} color={theme.primary} />
                      )}
                    </Pressable>
                  ))
                )}
              </ScrollView>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(10, 12, 18, 0.54)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  sheet: {
    width: '100%',
    maxWidth: 420,
    borderWidth: 1,
    padding: 18,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  coverBox: {
    width: 46,
    height: 46,
    borderRadius: 10,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 15.5,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionsList: {
    gap: 10,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 1,
  },
  actionIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  actionSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
  pickerWrap: {
    gap: 10,
  },
  backToActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  newPlRow: {
    flexDirection: 'row',
    gap: 8,
  },
  newPlInput: {
    flex: 1,
    height: 40,
    borderWidth: 1,
    paddingHorizontal: 10,
    fontSize: 13,
  },
  newPlBtn: {
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  plListScroll: {
    maxHeight: 260,
  },
  plPickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 9,
    borderWidth: 1,
  },
  plCover: {
    width: 36,
    height: 36,
    borderRadius: 8,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  plName: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  plMeta: {
    fontSize: 11,
  },
});
