import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Playlist, PlaylistTrackItem, TrackMeta } from '@/types';
import { PlaylistRepo, TrackRepo } from '@/db/repositories';
import { PluginManager } from '@/plugins/manager';
import { useAppStore } from '@/store/useAppStore';
import { AKColors, AKFonts, AKSpacing, formatDurationMs } from '@/theme/tokens';
import {
  GridBackdrop,
  HazardBar,
  TacticalBadge,
  TacticalButton,
} from '@/theme/ArknightsComponents';
import { MiniPlayerBar } from '@/components/MiniPlayerBar';

export const PlaylistDetailScreen: React.FC = () => {
  const route = useRoute<any>();
  const playlistId = route.params?.playlistId as string;

  const playTrack = useAppStore((s) => s.playTrack);
  const setPlayerModalVisible = useAppStore((s) => s.setPlayerModalVisible);
  const triggerMascot = useAppStore((s) => s.triggerMascot);

  const [playlist, setPlaylist] = useState<Playlist | null>(null);
  const [items, setItems] = useState<PlaylistTrackItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Manual source switch modal state
  const [rematchItem, setRematchItem] = useState<PlaylistTrackItem | null>(null);
  const [rematchQuery, setRematchQuery] = useState('');
  const [rematchCandidates, setRematchCandidates] = useState<TrackMeta[]>([]);
  const [searchingRematch, setSearchingRematch] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [pl, rows] = await Promise.all([
      PlaylistRepo.getById(playlistId),
      PlaylistRepo.getTracks(playlistId),
    ]);
    setPlaylist(pl);
    setItems(rows);
    setLoading(false);
  }, [playlistId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const playableTracks = items
    .map((it) => it.track)
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  const matchRate =
    items.length > 0 ? Math.round((playableTracks.length / items.length) * 100) : 0;

  const openRematch = async (item: PlaylistTrackItem) => {
    setRematchItem(item);
    const q = `${item.rawTitle} ${item.rawArtist}`.trim();
    setRematchQuery(q);
    triggerMascot('need_user_input', `PRTS // 请为《${item.rawTitle}》选择目标音源。`);
    setSearchingRematch(true);
    try {
      const res = await PluginManager.searchAll(q, { limit: 10 });
      setRematchCandidates(res.items);
    } finally {
      setSearchingRematch(false);
    }
  };

  const runRematchSearch = async () => {
    if (!rematchQuery.trim()) return;
    setSearchingRematch(true);
    try {
      const res = await PluginManager.searchAll(rematchQuery.trim(), { limit: 10 });
      setRematchCandidates(res.items);
    } finally {
      setSearchingRematch(false);
    }
  };

  const bindCandidate = async (candidate: TrackMeta) => {
    if (!rematchItem) return;
    const saved = await TrackRepo.upsertFromMeta(candidate);
    await PlaylistRepo.updateItemMatch(rematchItem.id, saved.id, 'manual');
    setRematchItem(null);
    triggerMascot('import_done', `PRTS // 已手动换源绑定《${saved.title}》！`);
    await loadData();
  };

  return (
    <View style={styles.root}>
      <GridBackdrop />
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={AKColors.cyan} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(it) => String(it.id)}
          contentContainerStyle={styles.content}
          ListHeaderComponent={
            <View style={styles.headerBox}>
              <View style={styles.headerTop}>
                <TacticalBadge
                  label={
                    playlist?.originPlatform === 'qq'
                      ? 'QQ音乐'
                      : playlist?.originPlatform === 'kugou'
                        ? '酷狗'
                        : '本地'
                  }
                  tone="cyan"
                />
                <Text style={styles.matchRateText}>
                  匹配率 {matchRate}%（{playableTracks.length}/{items.length}）
                </Text>
              </View>
              <Text style={styles.title}>{playlist?.name ?? '歌单详情'}</Text>
              {playlist?.description ? (
                <Text style={styles.desc}>{playlist.description}</Text>
              ) : null}
              <HazardBar height={4} color={AKColors.cyan} style={{ marginVertical: 12 }} />
              <TacticalButton
                label={`播放全部可播曲目 (${playableTracks.length})`}
                variant="primary"
                disabled={playableTracks.length === 0}
                onPress={() => {
                  if (playableTracks.length > 0) {
                    void playTrack(playableTracks[0], playableTracks);
                    setPlayerModalVisible(true);
                  }
                }}
              />
            </View>
          }
          renderItem={({ item, index }) => {
            const matched = Boolean(item.track);
            return (
              <View style={styles.row}>
                <Pressable
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
                  onPress={() => {
                    if (item.track) {
                      void playTrack(item.track, playableTracks);
                      setPlayerModalVisible(true);
                    } else {
                      void openRematch(item);
                    }
                  }}
                >
                  <Text style={styles.idx}>{String(index + 1).padStart(2, '0')}</Text>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[styles.trackTitle, !matched && { color: AKColors.textMuted }]}
                      numberOfLines={1}
                    >
                      {item.track?.title ?? item.rawTitle}
                    </Text>
                    <Text style={styles.trackArtist} numberOfLines={1}>
                      {item.track?.artist ?? item.rawArtist}
                    </Text>
                  </View>
                </Pressable>

                <View style={styles.rowRight}>
                  <TacticalBadge
                    label={
                      item.matchStatus === 'manual'
                        ? '已换源'
                        : matched
                          ? '已匹配'
                          : '未匹配'
                    }
                    tone={
                      item.matchStatus === 'manual'
                        ? 'yellow'
                        : matched
                          ? 'success'
                          : 'danger'
                    }
                  />
                  <Pressable
                    onPress={() => void openRematch(item)}
                    style={styles.switchBtn}
                  >
                    <Text style={styles.switchBtnText}>换源</Text>
                  </Pressable>
                </View>
              </View>
            );
          }}
        />
      )}

      {/* Persistent Mini Player Bar for quick return to FullPlayerModal */}
      <MiniPlayerBar />

      {/* Manual Source Switch Modal */}
      <Modal
        visible={Boolean(rematchItem)}
        transparent
        animationType="slide"
        onRequestClose={() => setRematchItem(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>手动搜索换源</Text>
              <Pressable onPress={() => setRematchItem(null)}>
                <Ionicons name="close" size={22} color={AKColors.textPrimary} />
              </Pressable>
            </View>

            <View style={styles.modalSearchRow}>
              <TextInput
                style={styles.modalInput}
                value={rematchQuery}
                onChangeText={setRematchQuery}
                placeholder="输入关键词重新匹配..."
                placeholderTextColor={AKColors.textMuted}
                onSubmitEditing={() => void runRematchSearch()}
              />
              <TacticalButton label="搜索" onPress={() => void runRematchSearch()} />
            </View>

            {searchingRematch ? (
              <ActivityIndicator color={AKColors.cyan} style={{ marginTop: 24 }} />
            ) : (
              <FlatList
                data={rematchCandidates}
                keyExtractor={(c, i) => `${c.pluginId}_${c.id}_${i}`}
                renderItem={({ item }) => (
                  <Pressable
                    style={styles.candRow}
                    onPress={() => void bindCandidate(item)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.candTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.candArtist} numberOfLines={1}>
                        {item.artist} · {formatDurationMs(item.durationMs)}
                      </Text>
                    </View>
                    <TacticalBadge
                      label={item.pluginId.replace('builtin_', '').slice(0, 8).toUpperCase()}
                      tone="cyan"
                    />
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
    backgroundColor: AKColors.bgDeep,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    padding: AKSpacing.lg,
    paddingBottom: 110,
  },
  headerBox: {
    backgroundColor: AKColors.bgPanel,
    borderWidth: 1,
    borderColor: AKColors.borderStrong,
    padding: 14,
    marginBottom: 14,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  matchRateText: {
    fontFamily: AKFonts.mono,
    fontSize: 11,
    color: AKColors.cyanBright,
    fontWeight: '700',
  },
  title: {
    color: AKColors.textPrimary,
    fontSize: 19,
    fontWeight: '900',
    marginTop: 8,
  },
  desc: {
    color: AKColors.textSecondary,
    fontSize: 12,
    marginTop: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: AKColors.bgPanel,
    borderWidth: 1,
    borderColor: AKColors.border,
    padding: 10,
    marginBottom: 8,
    gap: 8,
  },
  idx: {
    fontFamily: AKFonts.mono,
    fontSize: 12,
    color: AKColors.textMuted,
    width: 22,
  },
  trackTitle: {
    color: AKColors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  trackArtist: {
    color: AKColors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  rowRight: {
    alignItems: 'flex-end',
    gap: 5,
  },
  switchBtn: {
    borderWidth: 1,
    borderColor: AKColors.borderStrong,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  switchBtnText: {
    fontFamily: AKFonts.mono,
    fontSize: 10,
    color: AKColors.cyanBright,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    height: '72%',
    backgroundColor: AKColors.bgPanel,
    borderTopWidth: 2,
    borderTopColor: AKColors.yellow,
    padding: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontFamily: AKFonts.mono,
    color: AKColors.yellow,
    fontSize: 12,
    fontWeight: '700',
  },
  modalSearchRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  modalInput: {
    flex: 1,
    backgroundColor: AKColors.bgDeep,
    borderWidth: 1,
    borderColor: AKColors.borderStrong,
    color: AKColors.textPrimary,
    paddingHorizontal: 10,
    fontSize: 13,
  },
  candRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: AKColors.border,
    gap: 8,
  },
  candTitle: {
    color: AKColors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  candArtist: {
    color: AKColors.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
});
