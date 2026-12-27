import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRoute } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Playlist, PlaylistTrackItem, TrackMeta } from '@/types';
import { PlaylistRepo, TrackRepo } from '@/db/repositories';
import { PluginManager } from '@/plugins/manager';
import { useAppStore } from '@/store/useAppStore';
import { formatDurationMs } from '@/theme/tokens';
import { formatOriginPlatformLabel } from '@/services/importer/urlParser';
import {
  rematchUnmatchedInPlaylist,
  syncExternalPlaylist,
} from '@/services/importer/importService';
import {
  extractCoreTitle,
  isExcludedPlaylistPlugin,
  isPreferredLxPlugin,
  SECONDARY_PLAYLIST_PLUGIN_ID,
} from '@/services/importer/trackMatcher';
import { getCardShadow, isEndfieldTheme, useTheme } from '@/theme/themes';
import { useI18n } from '@/i18n';
import { EndfieldTriStrip } from '@/components/EndfieldPrimitives';
import { ThemedBackdrop } from '@/theme/ThemedBackdrop';
import { TrackActionSheetModal } from '@/components/TrackActionSheetModal';

export const PlaylistDetailScreen: React.FC = () => {
  const route = useRoute<any>();
  const playlistId = route.params?.playlistId as string;
  const theme = useTheme();
  const { t } = useI18n();
  const cardShadow = getCardShadow(theme);

  const playTrack = useAppStore((s) => s.playTrack);
  const setPlayerModalVisible = useAppStore((s) => s.setPlayerModalVisible);
  const glassEnabled = useAppStore((s) => s.settings.glassEffectEnabled);

  const [playlist, setPlaylist] = useState<Playlist | null>(null);
  const [items, setItems] = useState<PlaylistTrackItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [rematchItem, setRematchItem] = useState<PlaylistTrackItem | null>(null);
  const [actionItem, setActionItem] = useState<PlaylistTrackItem | null>(null);
  const [rematchQuery, setRematchQuery] = useState('');
  const [rematchCandidates, setRematchCandidates] = useState<TrackMeta[]>([]);
  const [searchingRematch, setSearchingRematch] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState('');

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      const [pl, rows] = await Promise.all([
        PlaylistRepo.getById(playlistId),
        PlaylistRepo.getTracks(playlistId),
      ]);
      setPlaylist(pl);
      setItems(rows);
      if (!silent) setLoading(false);
    },
    [playlistId]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const playableTracks = items
    .map((it) => it.track)
    .filter((t): t is NonNullable<typeof t> => Boolean(t));
  const unmatchedCount = items.length - playableTracks.length;
  const canSyncRemote = Boolean(
    playlist &&
      playlist.originPlatform !== 'local' &&
      (playlist.originUrl || playlist.originId)
  );

  const matchRate =
    items.length > 0 ? Math.round((playableTracks.length / items.length) * 100) : 0;

  const sortRematchCandidates = (list: TrackMeta[]): TrackMeta[] =>
    list
      .filter((c) => !isExcludedPlaylistPlugin(c.pluginId))
      .sort((a, b) => {
        const rank = (id: string) =>
          isPreferredLxPlugin(id) ? 0 : id === SECONDARY_PLAYLIST_PLUGIN_ID ? 1 : 2;
        return rank(a.pluginId) - rank(b.pluginId);
      });

  const formatSourceTag = (pluginId: string): string => {
    if (pluginId === 'builtin_mscd') return 'MSCD';
    if (pluginId === 'builtin_qq_vkeys') return 'QQ';
    if (pluginId === 'builtin_jamendo') return 'Jamendo';
    if (pluginId === 'builtin_internet_archive') return 'Archive';
    const managed = PluginManager.getPlugin(pluginId);
    if (managed?.name) return managed.name.replace(/\s*\[LX\]$/i, '');
    return pluginId.replace(/^(builtin_|lx_)/, '');
  };

  const openRematch = async (item: PlaylistTrackItem) => {
    setRematchItem(item);
    const core = extractCoreTitle(item.rawTitle);
    const firstArtist = item.rawArtist
      ? item.rawArtist.split(/\s*(?:\/|、|&|,|，)\s*/)[0]?.trim() || ''
      : '';
    const q = `${core} ${firstArtist}`.trim() || item.rawTitle;
    setRematchQuery(q);
    setSearchingRematch(true);
    try {
      const res = await PluginManager.searchAll(q, { limit: 12 });
      setRematchCandidates(sortRematchCandidates(res.items));
    } finally {
      setSearchingRematch(false);
    }
  };

  const runRematchSearch = async () => {
    if (!rematchQuery.trim()) return;
    setSearchingRematch(true);
    try {
      const res = await PluginManager.searchAll(rematchQuery.trim(), { limit: 12 });
      setRematchCandidates(sortRematchCandidates(res.items));
    } finally {
      setSearchingRematch(false);
    }
  };

  const bindCandidate = async (candidate: TrackMeta) => {
    if (!rematchItem) return;
    const targetItemId = rematchItem.id;
    const saved = await TrackRepo.upsertFromMeta(candidate);
    await PlaylistRepo.updateItemMatch(targetItemId, saved.id, 'manual');
    setRematchItem(null);
    // Update item in-place so FlatList NEVER unmounts or scrolls back to top
    setItems((prev) =>
      prev.map((it) =>
        it.id === targetItemId
          ? {
              ...it,
              trackId: saved.id,
              matchStatus: 'manual',
              track: saved,
            }
          : it
      )
    );
  };

  const removePlaylistItem = useCallback(async (itemId: number) => {
    await PlaylistRepo.removeItem(itemId);
    setItems((prev) => prev.filter((it) => it.id !== itemId));
    await useAppStore.getState().refreshLibrary();
  }, []);

  const confirmRemoveItem = useCallback(
    (item: PlaylistTrackItem) => {
      const title = item.track?.title ?? item.rawTitle;
      Alert.alert(
        t('playlist.removeTrackTitle'),
        t('playlist.removeTrackConfirm', { title }),
        [
          { text: t('common.cancel'), style: 'cancel' },
          {
            text: t('common.delete'),
            style: 'destructive',
            onPress: async () => {
              try {
                await removePlaylistItem(item.id);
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
    },
    [removePlaylistItem, t]
  );

  const handleSyncPlaylist = async () => {
    if (syncing) return;
    setSyncing(true);
    setSyncStatus('准备拉取远端歌单更新...');
    try {
      const res = await syncExternalPlaylist(playlistId, (msg) =>
        setSyncStatus(msg)
      );
      await loadData(true);
      await useAppStore.getState().refreshLibrary();
      Alert.alert(
        '歌单更新完成',
        `远端共 ${res.remoteTotal} 首，新增 ${res.addedCount} 首（匹配成功 ${res.matchedAddedCount} 首），补匹配成功 ${res.rematchedCount} 首。`
      );
    } catch (err) {
      Alert.alert(
        '歌单更新失败',
        err instanceof Error ? err.message : '无法拉取远端歌单'
      );
    } finally {
      setSyncing(false);
      setSyncStatus('');
    }
  };

  const handleRematchUnmatched = async () => {
    if (syncing || unmatchedCount === 0) return;
    setSyncing(true);
    setSyncStatus('正在使用增强匹配算法重配未匹配曲目...');
    try {
      const res = await rematchUnmatchedInPlaylist(
        playlistId,
        (done, total, title) =>
          setSyncStatus(`补匹配中 (${done}/${total})：${title}`)
      );
      await loadData(true);
      Alert.alert(
        '补匹配完成',
        `共尝试 ${res.totalUnmatched} 首未匹配曲目，本次成功匹配 ${res.matchedNow} 首。`
      );
    } catch (err) {
      Alert.alert(
        '补匹配失败',
        err instanceof Error ? err.message : '请稍后重试'
      );
    } finally {
      setSyncing(false);
      setSyncStatus('');
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.bgBase }]}>
      <ThemedBackdrop theme={theme} />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.primary} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(it) => String(it.id)}
          contentContainerStyle={[
            styles.content,
            glassEnabled ? { paddingBottom: 152 } : undefined,
          ]}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <View
              style={[
                styles.headerCard,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                  borderRadius: theme.radiusCard,
                },
                cardShadow,
              ]}
            >
              <View style={styles.headerTop}>
                <View
                  style={[
                    styles.platformPill,
                    { backgroundColor: theme.primarySoft },
                  ]}
                >
                  <Text style={[styles.platformText, { color: theme.primary }]}>
                    {formatOriginPlatformLabel(playlist?.originPlatform, 'import')}
                  </Text>
                </View>
                <Text style={[styles.matchRateText, { color: theme.textSecondary }]}>
                  {t('playlist.matchRate', {
                    rate: matchRate,
                    matched: playableTracks.length,
                    total: items.length,
                  })}
                </Text>
              </View>

              <Text
                style={[
                  styles.title,
                  { color: theme.textPrimary, fontFamily: theme.fontHeading },
                ]}
              >
                {playlist?.name ?? t('nav.playlistDetail')}
              </Text>
              {isEndfieldTheme(theme) ? (
                <EndfieldTriStrip style={{ marginTop: 8, marginBottom: 4 }} />
              ) : null}
              {playlist?.description ? (
                <Text style={[styles.desc, { color: theme.textSecondary }]}>
                  {playlist.description}
                </Text>
              ) : null}

              <Pressable
                disabled={playableTracks.length === 0}
                onPress={() => {
                  if (playableTracks.length > 0) {
                    void playTrack(playableTracks[0], playableTracks);
                    setPlayerModalVisible(true);
                  }
                }}
                style={{ opacity: playableTracks.length === 0 ? 0.45 : 1, marginTop: 14 }}
              >
                <LinearGradient
                  colors={theme.primaryGradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[
                    styles.playAllBtn,
                    { borderRadius: theme.radiusPill },
                  ]}
                >
                  <Ionicons name="play" size={16} color={theme.textOnPrimary} />
                  <Text style={[styles.playAllText, { color: theme.textOnPrimary }]}>
                    {t('lib.playAllPlayable', { count: playableTracks.length })}
                  </Text>
                </LinearGradient>
              </Pressable>

              {(canSyncRemote || unmatchedCount > 0) ? (
                <View style={styles.headerActionRow}>
                  {canSyncRemote ? (
                    <Pressable
                      disabled={syncing}
                      onPress={() => void handleSyncPlaylist()}
                      style={[
                        styles.headerSecondaryBtn,
                        {
                          borderColor: theme.borderStrong,
                          opacity: syncing ? 0.55 : 1,
                        },
                      ]}
                    >
                      <Ionicons name="refresh" size={14} color={theme.primary} />
                      <Text style={[styles.headerSecondaryText, { color: theme.primary }]}>
                        {syncing ? t('lib.syncing') : t('lib.syncPlaylist')}
                      </Text>
                    </Pressable>
                  ) : null}

                  {unmatchedCount > 0 ? (
                    <Pressable
                      disabled={syncing}
                      onPress={() => void handleRematchUnmatched()}
                      style={[
                        styles.headerSecondaryBtn,
                        {
                          borderColor: theme.borderStrong,
                          opacity: syncing ? 0.55 : 1,
                        },
                      ]}
                    >
                      <Ionicons name="sparkles-outline" size={14} color={theme.primary} />
                      <Text style={[styles.headerSecondaryText, { color: theme.primary }]}>
                        {t('playlist.rematchBtn', { count: unmatchedCount })}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}

              {syncStatus ? (
                <Text
                  style={[styles.syncStatusText, { color: theme.textSecondary }]}
                  numberOfLines={1}
                >
                  {syncStatus}
                </Text>
              ) : null}
            </View>
          }
          renderItem={({ item, index }) => {
            const matched = Boolean(item.track);
            const badgeBg =
              item.matchStatus === 'manual'
                ? theme.primarySoft
                : matched
                  ? theme.successSoft
                  : theme.dangerSoft;
            const badgeColor =
              item.matchStatus === 'manual'
                ? theme.primary
                : matched
                  ? theme.success
                  : theme.danger;

            return (
              <View
                style={[
                  styles.row,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                    borderRadius: Math.min(18, theme.radiusCard),
                  },
                  cardShadow,
                ]}
              >
                <Pressable
                  style={styles.rowMain}
                  onPress={() => {
                    if (item.track) {
                      void playTrack(item.track, playableTracks);
                      setPlayerModalVisible(true);
                    } else {
                      void openRematch(item);
                    }
                  }}
                  onLongPress={() => {
                    if (item.track) {
                      setActionItem(item);
                    } else {
                      confirmRemoveItem(item);
                    }
                  }}
                >
                  <Text
                    style={[
                      styles.idx,
                      { color: theme.textMuted, fontFamily: theme.fontMono },
                    ]}
                  >
                    {String(index + 1).padStart(2, '0')}
                  </Text>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.trackTitle,
                        { color: matched ? theme.textPrimary : theme.textMuted },
                      ]}
                      numberOfLines={1}
                    >
                      {item.track?.title ?? item.rawTitle}
                    </Text>
                    <Text
                      style={[styles.trackArtist, { color: theme.textSecondary }]}
                      numberOfLines={1}
                    >
                      {item.track?.artist ?? item.rawArtist}
                    </Text>
                  </View>
                </Pressable>

                <View style={styles.rowRight}>
                  <View style={[styles.statusBadge, { backgroundColor: badgeBg }]}>
                    <Text style={[styles.statusBadgeText, { color: badgeColor }]}>
                      {item.matchStatus === 'manual'
                        ? t('lib.switched')
                        : matched
                          ? t('lib.matched')
                          : t('lib.unmatched')}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => void openRematch(item)}
                    style={[
                      styles.switchBtn,
                      {
                        backgroundColor: theme.surfaceSoft,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[styles.switchBtnText, { color: theme.textSecondary }]}
                    >
                      {t('lib.switchSource')}
                    </Text>
                  </Pressable>
                  {item.track ? (
                    <Pressable
                      onPress={() => setActionItem(item)}
                      hitSlop={8}
                      style={{ paddingHorizontal: 4, paddingVertical: 4 }}
                    >
                      <Ionicons
                        name="ellipsis-vertical"
                        size={17}
                        color={theme.textSecondary}
                      />
                    </Pressable>
                  ) : (
                    <Pressable
                      onPress={() => confirmRemoveItem(item)}
                      hitSlop={8}
                      style={{ paddingHorizontal: 4, paddingVertical: 4 }}
                    >
                      <Ionicons
                        name="trash-outline"
                        size={17}
                        color={theme.textMuted}
                      />
                    </Pressable>
                  )}
                </View>
              </View>
            );
          }}
        />
      )}

      {/* Track Action Sheet (Add to Playlist / Favorites / Download / Remove) */}
      <TrackActionSheetModal
        visible={Boolean(actionItem?.track)}
        track={actionItem?.track ?? null}
        playlistName={playlist?.name}
        onRemoveFromPlaylist={
          actionItem ? () => removePlaylistItem(actionItem.id) : undefined
        }
        onClose={() => setActionItem(null)}
      />

      {/* Manual Source Switch Modal */}
      <Modal
        visible={Boolean(rematchItem)}
        transparent
        animationType="none"
        onRequestClose={() => setRematchItem(null)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setRematchItem(null)}
          />
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: theme.surfaceElevated,
                borderTopColor: theme.borderStrong,
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text
                style={[
                  styles.modalTitle,
                  { color: theme.textPrimary, fontFamily: theme.fontHeading },
                ]}
              >
                {t('playlist.manualRematchTitle')}
              </Text>
              <Pressable onPress={() => setRematchItem(null)} hitSlop={8}>
                <Ionicons name="close" size={22} color={theme.textPrimary} />
              </Pressable>
            </View>

            <View style={styles.modalSearchRow}>
              <TextInput
                style={[
                  styles.modalInput,
                  {
                    backgroundColor: theme.surfaceSoft,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  },
                ]}
                value={rematchQuery}
                onChangeText={setRematchQuery}
                placeholder={t('playlist.rematchPlaceholder')}
                placeholderTextColor={theme.textMuted}
                onSubmitEditing={() => void runRematchSearch()}
              />
              <Pressable
                onPress={() => void runRematchSearch()}
                style={[
                  styles.modalSearchBtn,
                  { backgroundColor: theme.primary },
                ]}
              >
                <Text style={{ color: theme.textOnPrimary, fontWeight: '700' }}>
                  {t('common.search')}
                </Text>
              </Pressable>
            </View>

            {searchingRematch ? (
              <ActivityIndicator color={theme.primary} style={{ marginTop: 28 }} />
            ) : (
              <FlatList
                data={rematchCandidates}
                keyExtractor={(c, i) => `${c.pluginId}_${c.id}_${i}`}
                style={{ marginTop: 12 }}
                renderItem={({ item }) => (
                  <Pressable
                    style={[
                      styles.candRow,
                      {
                        backgroundColor: theme.surfaceSoft,
                        borderColor: theme.border,
                      },
                    ]}
                    onPress={() => void bindCandidate(item)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[styles.candTitle, { color: theme.textPrimary }]}
                        numberOfLines={1}
                      >
                        {item.title}
                      </Text>
                      <Text
                        style={[styles.candSub, { color: theme.textSecondary }]}
                        numberOfLines={1}
                      >
                        [{formatSourceTag(item.pluginId)}] {item.artist} · {formatDurationMs(item.durationMs)}
                      </Text>
                    </View>
                    <Text style={[styles.candBind, { color: theme.primary }]}>
                      {t('playlist.bindBtn')}
                    </Text>
                  </Pressable>
                )}
              />
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    padding: 16,
    paddingBottom: 28,
    gap: 10,
  },
  headerCard: {
    padding: 18,
    borderWidth: 1,
    marginBottom: 6,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  platformPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  platformText: {
    fontSize: 11,
    fontWeight: '700',
  },
  matchRateText: {
    fontSize: 11.5,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
  },
  desc: {
    fontSize: 12.5,
    marginTop: 5,
    lineHeight: 18,
  },
  playAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
  },
  playAllText: {
    fontSize: 14,
    fontWeight: '800',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderWidth: 1,
    gap: 10,
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  idx: {
    width: 24,
    fontSize: 12,
    fontWeight: '700',
  },
  trackTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  trackArtist: {
    fontSize: 12,
    marginTop: 2,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  statusBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  switchBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
  },
  switchBtnText: {
    fontSize: 11,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 14, 24, 0.48)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    height: '72%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    padding: 18,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  modalSearchRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modalInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  modalSearchBtn: {
    paddingHorizontal: 16,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  candRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 8,
    gap: 10,
  },
  candTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  candSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
  candBind: {
    fontSize: 13,
    fontWeight: '800',
  },
  headerActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  headerSecondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  headerSecondaryText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  syncStatusText: {
    fontSize: 11.5,
    marginTop: 8,
  },
});
