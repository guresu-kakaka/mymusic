import React, { useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { PlaylistRepo } from '@/db/repositories';
import { AKColors, AKFonts, AKSpacing, formatBytes } from '@/theme/tokens';
import {
  ChamferCard,
  GridBackdrop,
  SectionHeader,
  TacticalBadge,
  TacticalButton,
} from '@/theme/ArknightsComponents';

export const LibraryScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const playlists = useAppStore((s) => s.playlists);
  const favorites = useAppStore((s) => s.favorites);
  const cachedTracks = useAppStore((s) => s.cachedTracks);
  const playTrack = useAppStore((s) => s.playTrack);
  const refreshLibrary = useAppStore((s) => s.refreshLibrary);

  const [createVisible, setCreateVisible] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  const totalCacheBytes = cachedTracks.reduce((acc, t) => acc + (t.cacheSize || 0), 0);

  const handleCreatePlaylist = async () => {
    const clean = newPlaylistName.trim();
    if (!clean) return;
    await PlaylistRepo.create({
      name: clean,
      originPlatform: 'local',
    });
    setNewPlaylistName('');
    setCreateVisible(false);
    await refreshLibrary();
  };

  const handleDeletePlaylist = (id: string, name: string) => {
    Alert.alert('删除歌单', `确定删除歌单「${name}」吗？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: async () => {
          await PlaylistRepo.remove(id);
          await refreshLibrary();
        },
      },
    ]);
  };

  return (
    <View style={styles.root}>
      <GridBackdrop />
      <FlatList
        data={playlists}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View>
            <SectionHeader
              code="音乐档案"
              title="我的歌单与缓存"
              rightElement={
                <TacticalButton
                  label="+ 导入歌单"
                  variant="primary"
                  onPress={() => navigation.navigate('ImportWizard')}
                />
              }
            />

            {/* Quick Summary Cards: Favorites + Offline Cache */}
            <View style={styles.summaryRow}>
              <ChamferCard
                style={{ flex: 1 }}
                accentColor={AKColors.danger}
                onPress={() => {
                  if (favorites.length > 0) {
                    void playTrack(favorites[0], favorites);
                  }
                }}
              >
                <View style={styles.summaryTop}>
                  <Ionicons name="heart" size={18} color={AKColors.danger} />
                  <Text style={styles.summaryCode}>红心收藏</Text>
                </View>
                <Text style={styles.summaryTitle}>我喜欢的音乐</Text>
                <Text style={styles.summaryMeta}>{favorites.length} 首曲目</Text>
              </ChamferCard>

              <ChamferCard
                style={{ flex: 1 }}
                accentColor={AKColors.success}
                onPress={() => {
                  if (cachedTracks.length > 0) {
                    void playTrack(cachedTracks[0], cachedTracks);
                  }
                }}
              >
                <View style={styles.summaryTop}>
                  <Ionicons name="cloud-done" size={18} color={AKColors.success} />
                  <Text style={styles.summaryCode}>本地离线</Text>
                </View>
                <Text style={styles.summaryTitle}>离线缓存仓</Text>
                <Text style={styles.summaryMeta}>
                  {cachedTracks.length} 首 · {formatBytes(totalCacheBytes)}
                </Text>
              </ChamferCard>
            </View>

            <View style={styles.subHeaderRow}>
              <Text style={styles.subHeaderText}>
                全部歌单（{playlists.length}）
              </Text>
              <Pressable onPress={() => setCreateVisible(true)}>
                <Text style={styles.newLocalBtn}>+ 新建本地歌单</Text>
              </Pressable>
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyCode}>暂无歌单</Text>
            <Text style={styles.emptySub}>
              点击右上角「+ 导入歌单」导入 QQ 音乐 / 酷狗歌单，或新建本地歌单。
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <ChamferCard
            style={{ marginBottom: 10 }}
            accentColor={
              item.originPlatform === 'qq'
                ? AKColors.success
                : item.originPlatform === 'kugou'
                  ? AKColors.cyan
                  : AKColors.textMuted
            }
            onPress={() =>
              navigation.navigate('PlaylistDetail', { playlistId: item.id })
            }
          >
            <View style={styles.plRow}>
              <View style={{ flex: 1 }}>
                <View style={styles.plTop}>
                  <TacticalBadge
                    label={
                      item.originPlatform === 'qq'
                        ? 'QQ音乐'
                        : item.originPlatform === 'kugou'
                          ? '酷狗'
                          : '本地'
                    }
                    tone={
                      item.originPlatform === 'qq'
                        ? 'success'
                        : item.originPlatform === 'kugou'
                          ? 'cyan'
                          : 'neutral'
                    }
                  />
                  <Text style={styles.plCount}>
                    {String(item.trackCount ?? 0).padStart(2, '0')} 首
                  </Text>
                </View>
                <Text style={styles.plName} numberOfLines={1}>
                  {item.name}
                </Text>
                {item.description ? (
                  <Text style={styles.plDesc} numberOfLines={1}>
                    {item.description}
                  </Text>
                ) : null}
              </View>

              <Pressable
                onPress={() => handleDeletePlaylist(item.id, item.name)}
                hitSlop={10}
                style={{ padding: 6 }}
              >
                <Ionicons name="trash-outline" size={18} color={AKColors.textMuted} />
              </Pressable>
            </View>
          </ChamferCard>
        )}
      />

      {/* Create Local Playlist Modal */}
      <Modal
        visible={createVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setCreateVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>新建本地歌单</Text>
            <TextInput
              style={styles.modalInput}
              value={newPlaylistName}
              onChangeText={setNewPlaylistName}
              placeholder="输入歌单名称..."
              placeholderTextColor={AKColors.textMuted}
              autoFocus
            />
            <View style={styles.modalActions}>
              <TacticalButton
                label="取消"
                variant="outline"
                onPress={() => setCreateVisible(false)}
              />
              <TacticalButton
                label="创建"
                variant="primary"
                onPress={() => void handleCreatePlaylist()}
              />
            </View>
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
  listContent: {
    padding: AKSpacing.lg,
    paddingBottom: 110,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 18,
  },
  summaryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  summaryCode: {
    fontFamily: AKFonts.mono,
    fontSize: 9,
    color: AKColors.textMuted,
  },
  summaryTitle: {
    color: AKColors.textPrimary,
    fontSize: 14,
    fontWeight: '800',
    marginTop: 6,
  },
  summaryMeta: {
    fontFamily: AKFonts.mono,
    color: AKColors.textSecondary,
    fontSize: 11,
    marginTop: 4,
  },
  subHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  subHeaderText: {
    fontFamily: AKFonts.mono,
    fontSize: 11,
    color: AKColors.textSecondary,
  },
  newLocalBtn: {
    fontFamily: AKFonts.mono,
    fontSize: 11,
    color: AKColors.cyanBright,
    fontWeight: '700',
  },
  plRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  plTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  plCount: {
    fontFamily: AKFonts.mono,
    fontSize: 10,
    color: AKColors.textMuted,
  },
  plName: {
    color: AKColors.textPrimary,
    fontSize: 15,
    fontWeight: '800',
    marginTop: 6,
  },
  plDesc: {
    color: AKColors.textSecondary,
    fontSize: 11,
    marginTop: 3,
  },
  emptyBox: {
    padding: 32,
    borderWidth: 1,
    borderColor: AKColors.border,
    backgroundColor: AKColors.bgPanel,
    alignItems: 'center',
  },
  emptyCode: {
    fontFamily: AKFonts.mono,
    fontSize: 13,
    color: AKColors.textSecondary,
  },
  emptySub: {
    color: AKColors.textMuted,
    fontSize: 12,
    marginTop: 8,
    textAlign: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    backgroundColor: AKColors.bgPanel,
    borderWidth: 1,
    borderColor: AKColors.cyan,
    padding: 16,
    gap: 12,
  },
  modalTitle: {
    fontFamily: AKFonts.mono,
    color: AKColors.cyanBright,
    fontSize: 12,
    fontWeight: '700',
  },
  modalInput: {
    backgroundColor: AKColors.bgDeep,
    borderWidth: 1,
    borderColor: AKColors.borderStrong,
    color: AKColors.textPrimary,
    paddingHorizontal: 10,
    paddingVertical: 10,
    fontSize: 14,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
});
