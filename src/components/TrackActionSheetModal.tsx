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
import { useI18n } from '@/i18n';

export interface TrackActionSheetModalProps {
  visible: boolean;
  track: TrackMeta | LocalTrack | null;
  onClose: () => void;
  playlistName?: string;
  onRemoveFromPlaylist?: () => void | Promise<void>;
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
  playlistName,
  onRemoveFromPlaylist,
}) => {
  const theme = useTheme();
  const { t } = useI18n();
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
        isFav ? t('action.removedFavTitle') : t('action.addedFavTitle'),
        isFav
          ? t('action.removedFavMsg', { title: track.title })
          : t('action.addedFavMsg', { title: track.title })
      );
      onClose();
    } catch (err) {
      Alert.alert(t('common.failed'), err instanceof Error ? err.message : t('common.failed'));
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
      Alert.alert(t('action.downloadDone'), t('action.downloadDoneMsg', { title: track.title }));
      onClose();
    } catch (err) {
      Alert.alert(
        t('action.downloadFail'),
        err instanceof Error ? err.message : t('action.downloadFail')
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
        Alert.alert(
          t('action.alreadyInPlaylist'),
          t('action.alreadyInPlaylistMsg', { title: track.title, playlist: playlistName })
        );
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
      Alert.alert(
        t('action.addedPlaylist'),
        t('action.addedPlaylistMsg', { title: track.title, playlist: playlistName })
      );
      onClose();
    } catch (err) {
      Alert.alert(t('common.failed'), err instanceof Error ? err.message : t('common.failed'));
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
                    {isFav ? t('action.removeFav') : t('action.addFav')}
                  </Text>
                  <Text style={[styles.actionSub, { color: theme.textSecondary }]}>
                    {isFav ? t('action.inFavSub') : t('action.addFavSub')}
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
                    {t('action.addToPlaylist')}
                  </Text>
                  <Text style={[styles.actionSub, { color: theme.textSecondary }]}>
                    {t('action.addToPlaylistSub', { count: playlists.length })}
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
                      ? t('action.downloading', { pct: downloadPct })
                      : isCached
                        ? t('action.downloaded')
                        : t('action.download')}
                  </Text>
                  <Text style={[styles.actionSub, { color: theme.textSecondary }]}>
                    {t('action.downloadSub')}
                  </Text>
                </View>
              </Pressable>

              {onRemoveFromPlaylist ? (
                <Pressable
                  disabled={Boolean(busyAction)}
                  onPress={() => {
                    Alert.alert(
                      t('playlist.removeTrackTitle'),
                      t('playlist.removeTrackConfirm', { title: track.title }),
                      [
                        { text: t('common.cancel'), style: 'cancel' },
                        {
                          text: t('common.delete'),
                          style: 'destructive',
                          onPress: async () => {
                            setBusyAction('remove_from_pl');
                            try {
                              await onRemoveFromPlaylist();
                              onClose();
                            } catch (err) {
                              Alert.alert(
                                t('common.failed'),
                                err instanceof Error ? err.message : t('common.failed')
                              );
                            } finally {
                              setBusyAction(null);
                            }
                          },
                        },
                      ]
                    );
                  }}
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
                      { backgroundColor: theme.dangerSoft },
                    ]}
                  >
                    {busyAction === 'remove_from_pl' ? (
                      <ActivityIndicator size="small" color={theme.danger} />
                    ) : (
                      <Ionicons
                        name="trash-outline"
                        size={20}
                        color={theme.danger}
                      />
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.actionTitle, { color: theme.danger }]}>
                      {t('action.removeFromPlaylist')}
                    </Text>
                    <Text style={[styles.actionSub, { color: theme.textSecondary }]}>
                      {playlistName
                        ? t('action.removeFromPlaylistNamedSub', { playlist: playlistName })
                        : t('action.removeFromPlaylistSub')}
                    </Text>
                  </View>
                </Pressable>
              ) : null}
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
                  {t('action.backMenu')}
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
                  placeholder={t('action.createPlaceholder')}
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
                    {t('action.createAndAdd')}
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
                    {t('action.noLocalPlaylists')}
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
                          {t('common.tracksCount', { count: pl.trackCount ?? 0 })}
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
