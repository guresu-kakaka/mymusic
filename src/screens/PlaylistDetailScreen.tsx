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
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Playlist, PlaylistTrackItem, TrackMeta } from '@/types';
import { PlaylistRepo, TrackRepo } from '@/db/repositories';
import { PluginManager } from '@/plugins/manager';
import { useAppStore } from '@/store/useAppStore';
import { formatDurationMs } from '@/theme/tokens';
import { LiquidGlassModalShell } from '@/components/LiquidGlassControls';
import { LiquidPressable } from '@/components/LiquidButton';
import { formatOriginPlatformLabel } from '@/services/importer/urlParser';
import { getCardShadow, isEndfieldTheme, useTheme } from '@/theme/themes';
import { EndfieldTriStrip } from '@/components/EndfieldPrimitives';
import { ThemedBackdrop } from '@/theme/ThemedBackdrop';

export const PlaylistDetailScreen: React.FC = () => {
  const route = useRoute<any>();
  const playlistId = route.params?.playlistId as string;
  const theme = useTheme();
  const cardShadow = getCardShadow(theme);

  const playTrack = useAppStore((s) => s.playTrack);
  const setPlayerModalVisible = useAppStore((s) => s.setPlayerModalVisible);

  const [playlist, setPlaylist] = useState<Playlist | null>(null);
  const [items, setItems] = useState<PlaylistTrackItem[]>([]);
  const [loading, setLoading] = useState(true);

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
    await loadData();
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
          contentContainerStyle={styles.content}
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
                  匹配率 {matchRate}%（{playableTracks.length}/{items.length}）
                </Text>
              </View>

              <Text
                style={[
                  styles.title,
                  { color: theme.textPrimary, fontFamily: theme.fontHeading },
                ]}
              >
                {playlist?.name ?? '歌单详情'}
              </Text>
              {isEndfieldTheme(theme) ? (
                <EndfieldTriStrip style={{ marginTop: 8, marginBottom: 4 }} />
              ) : null}
              {playlist?.description ? (
                <Text style={[styles.desc, { color: theme.textSecondary }]}>
                  {playlist.description}
                </Text>
              ) : null}

              <LiquidPressable
                disabled={playableTracks.length === 0}
                onPress={() => {
                  if (playableTracks.length > 0) {
                    void playTrack(playableTracks[0], playableTracks);
                    setPlayerModalVisible(true);
                  }
                }}
                glass
                cornerRadius={isEndfieldTheme(theme) ? 8 : 999}
                isDark={theme.isDark}
                tintColor={theme.primary}
                surfaceColor={isEndfieldTheme(theme) ? '#FFFA00' : theme.primary}
                style={{ opacity: playableTracks.length === 0 ? 0.45 : 1, marginTop: 14 }}
              >
                <LinearGradient
                  colors={theme.primaryGradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[
                    styles.playAllBtn,
                    { borderRadius: isEndfieldTheme(theme) ? 8 : theme.radiusPill },
                  ]}
                >
                  <Ionicons name="play" size={16} color={theme.textOnPrimary} />
                  <Text style={[styles.playAllText, { color: theme.textOnPrimary }]}>
                    播放全部可播曲目（{playableTracks.length}）
                  </Text>
                </LinearGradient>
              </LiquidPressable>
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
                        ? '已换源'
                        : matched
                          ? '已匹配'
                          : '未匹配'}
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
                      换源
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          }}
        />
      )}

      {/* Manual Source Switch Modal (AndroidLiquidGlass Sheet Transition) */}
      <LiquidGlassModalShell
        visible={Boolean(rematchItem)}
        onClose={() => setRematchItem(null)}
        variant="sheet"
        theme={theme}
        contentStyle={[
          styles.modalSheet,
          {
            backgroundColor: theme.surfaceElevated,
            borderTopColor: theme.borderStrong,
          },
        ]}
      >
        <View style={{ flex: 1 }}>
            <View style={styles.modalHeader}>
              <Text
                style={[
                  styles.modalTitle,
                  { color: theme.textPrimary, fontFamily: theme.fontHeading },
                ]}
              >
                手动搜索换源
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
                placeholder="输入关键词重新匹配..."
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
                  搜索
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
                        {item.artist} · {formatDurationMs(item.durationMs)}
                      </Text>
                    </View>
                    <Text style={[styles.candBind, { color: theme.primary }]}>
                      绑定
                    </Text>
                  </Pressable>
                )}
              />
            )}
        </View>
      </LiquidGlassModalShell>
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
});
