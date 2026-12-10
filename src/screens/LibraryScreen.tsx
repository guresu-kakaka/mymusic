import React, { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { PlayHistoryRepo, PlaylistRepo } from '@/db/repositories';
import { formatBytes } from '@/theme/tokens';
import { LiquidGlassModalShell } from '@/components/LiquidGlassControls';
import { LiquidPressable } from '@/components/LiquidButton';
import { formatOriginPlatformLabel } from '@/services/importer/urlParser';
import { getCardShadow, isEndfieldTheme, useTheme } from '@/theme/themes';
import { EndfieldSectionHeader } from '@/components/EndfieldPrimitives';
import { ThemedBackdrop } from '@/theme/ThemedBackdrop';
import { LocalTrack } from '@/types';

/**
 * "我的" screen inspired by Image 5's clean structure:
 * - Top capsule search bar + theme switcher + settings
 * - 4 quick entry icons (收藏 / 本地 / 最近 / 导入)
 * - Horizontal "最近播放" visual cover cards
 * - "我的歌单" list with quick create & import buttons
 */
export const LibraryScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const isFocused = useIsFocused();
  const theme = useTheme();
  const cardShadow = getCardShadow(theme);

  const playlists = useAppStore((s) => s.playlists);
  const favorites = useAppStore((s) => s.favorites);
  const cachedTracks = useAppStore((s) => s.cachedTracks);
  const playTrack = useAppStore((s) => s.playTrack);
  const setPlayerModalVisible = useAppStore((s) => s.setPlayerModalVisible);
  const setQueueDrawerVisible = useAppStore((s) => s.setQueueDrawerVisible);
  const setThemePickerVisible = useAppStore((s) => s.setThemePickerVisible);
  const refreshLibrary = useAppStore((s) => s.refreshLibrary);

  const [recentTracks, setRecentTracks] = useState<LocalTrack[]>([]);
  const [createVisible, setCreateVisible] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  useEffect(() => {
    if (!isFocused) return;
    void PlayHistoryRepo.listRecentTracks(30)
      .then(setRecentTracks)
      .catch(() => setRecentTracks([]));
  }, [isFocused]);

  const totalCacheBytes = cachedTracks.reduce(
    (acc, t) => acc + (t.cacheSize || 0),
    0
  );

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

  const playAndOpen = (list: LocalTrack[]) => {
    if (list.length === 0) return;
    void playTrack(list[0], list);
    setPlayerModalVisible(true);
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.bgBase }]}>
      <ThemedBackdrop theme={theme} />

      {/* Top Capsule Search Header + Theme Switch & Settings */}
      <View style={styles.topHeader}>
        <Pressable
          style={[
            styles.searchCapsule,
            {
              backgroundColor: theme.surfaceGlass,
              borderColor: theme.border,
            },
            theme.id === 'lavender' ? cardShadow : undefined,
          ]}
          onPress={() => navigation.navigate('Search')}
        >
          <View
            style={[styles.searchBadge, { backgroundColor: theme.primarySoft }]}
          >
            <Ionicons name="search" size={15} color={theme.primary} />
          </View>
          <Text
            style={[styles.searchPlaceholder, { color: theme.textSecondary }]}
            numberOfLines={1}
          >
            搜索我的收藏或在线曲库...
          </Text>
        </Pressable>

        <Pressable
          style={[
            styles.topIconBtn,
            {
              backgroundColor: theme.surfaceGlass,
              borderColor: theme.border,
            },
          ]}
          onPress={() => setThemePickerVisible(true)}
          hitSlop={6}
        >
          <Ionicons name="color-palette-outline" size={20} color={theme.primary} />
        </Pressable>

        <Pressable
          style={[
            styles.topIconBtn,
            {
              backgroundColor: theme.surfaceGlass,
              borderColor: theme.border,
            },
          ]}
          onPress={() => navigation.navigate('Settings')}
          hitSlop={6}
        >
          <Ionicons name="settings-outline" size={20} color={theme.textPrimary} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Clean Music Profile Banner Card */}
        <View
          style={[
            styles.profileCard,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: theme.radiusCard,
            },
            cardShadow,
          ]}
        >
          <LinearGradient
            colors={theme.primaryGradient}
            style={styles.avatarCircle}
          >
            <Ionicons name="headset" size={26} color={theme.textOnPrimary} />
          </LinearGradient>
          <View style={{ flex: 1 }}>
            <Text
              style={[
                styles.profileTitle,
                { color: theme.textPrimary, fontFamily: theme.fontHeading },
              ]}
            >
              音響再生装置 〇一
            </Text>
            <Text style={[styles.profileSub, { color: theme.textSecondary }]}>
              当前风格：{theme.name} · 离线缓存 {formatBytes(totalCacheBytes)}
            </Text>
          </View>
          <LiquidPressable
            onPress={() => setThemePickerVisible(true)}
            glass
            cornerRadius={isEndfieldTheme(theme) ? 8 : 999}
            isDark={theme.isDark}
            tintColor={theme.primary}
            surfaceColor={isEndfieldTheme(theme) ? '#FFFA00' : theme.primarySoft}
            style={[
              styles.themeChip,
              {
                borderRadius: isEndfieldTheme(theme) ? 8 : theme.radiusPill,
              },
            ]}
          >
            <Text
              style={[
                styles.themeChipText,
                { color: isEndfieldTheme(theme) ? '#161616' : theme.primary },
              ]}
            >
              换肤
            </Text>
          </LiquidPressable>
        </View>

        {isEndfieldTheme(theme) ? (
          <EndfieldSectionHeader
            eyebrow="ARCHIVE"
            title="个人曲库"
            meta={`${playlists.length} 歌单 │ ${favorites.length} 收藏`}
            theme={theme}
            style={{ marginBottom: 4 }}
          />
        ) : null}

        {/* 4-Icon Quick Row (收藏 / 本地 / 最近 / 导入) */}
        <View
          style={[
            styles.quickGrid,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: theme.radiusCard,
            },
            cardShadow,
          ]}
        >
          <View style={{ flex: 1 }}>
            <LiquidPressable
              style={styles.quickItem}
              onPress={() => {
                if (favorites.length > 0) {
                  playAndOpen(favorites);
                } else {
                  Alert.alert('红心收藏', '还没有收藏歌曲，去首页挑几首喜欢的吧。');
                }
              }}
            >
              <View style={[styles.quickIconBox, { backgroundColor: theme.coralSoft, borderRadius: isEndfieldTheme(theme) ? 6 : 16 }]}>
                <Ionicons name="heart" size={22} color={isEndfieldTheme(theme) ? '#161616' : theme.coral} />
              </View>
              <Text style={[styles.quickLabel, { color: theme.textPrimary }]}>
                收藏 {favorites.length}
              </Text>
            </LiquidPressable>
          </View>

          <View style={{ flex: 1 }}>
            <LiquidPressable
              style={styles.quickItem}
              onPress={() => {
                if (cachedTracks.length > 0) {
                  playAndOpen(cachedTracks);
                } else {
                  Alert.alert('本地缓存', '暂无离线缓存曲目，可在播放页点击「缓存」。');
                }
              }}
            >
              <View style={[styles.quickIconBox, { backgroundColor: theme.successSoft, borderRadius: isEndfieldTheme(theme) ? 6 : 16 }]}>
                <Ionicons name="arrow-down-circle" size={22} color={isEndfieldTheme(theme) ? theme.textPrimary : theme.success} />
              </View>
              <Text style={[styles.quickLabel, { color: theme.textPrimary }]}>
                本地 {cachedTracks.length}
              </Text>
            </LiquidPressable>
          </View>

          <View style={{ flex: 1 }}>
            <LiquidPressable
              style={styles.quickItem}
              onPress={() => {
                if (recentTracks.length > 0) {
                  playAndOpen(recentTracks);
                } else {
                  setQueueDrawerVisible(true);
                }
              }}
            >
              <View style={[styles.quickIconBox, { backgroundColor: isEndfieldTheme(theme) ? '#FFFA00' : theme.primarySoft, borderRadius: isEndfieldTheme(theme) ? 6 : 16 }]}>
                <Ionicons name="time" size={22} color={isEndfieldTheme(theme) ? '#161616' : theme.primary} />
              </View>
              <Text style={[styles.quickLabel, { color: theme.textPrimary }]}>
                最近 {recentTracks.length}
              </Text>
            </LiquidPressable>
          </View>

          <View style={{ flex: 1 }}>
            <LiquidPressable
              style={styles.quickItem}
              onPress={() => navigation.navigate('ImportWizard')}
            >
              <View style={[styles.quickIconBox, { backgroundColor: theme.secondarySoft, borderRadius: isEndfieldTheme(theme) ? 6 : 16 }]}>
                <Ionicons name="cloud-upload" size={22} color={theme.secondary} />
              </View>
              <Text style={[styles.quickLabel, { color: theme.textPrimary }]}>
                导入歌单
              </Text>
            </LiquidPressable>
          </View>
        </View>

        {/* Horizontal "最近播放" Visual Shelf (Image 5 middle section) */}
        <View style={styles.sectionHeader}>
          <Text
            style={[
              styles.sectionTitle,
              { color: theme.textPrimary, fontFamily: theme.fontHeading },
            ]}
          >
            最近播放
          </Text>
          <Pressable onPress={() => setQueueDrawerVisible(true)} hitSlop={8}>
            <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.recentRow}
        >
          {/* Card 1: Played history stack */}
          <Pressable
            style={styles.recentCard}
            onPress={() => {
              if (recentTracks.length > 0) {
                playAndOpen(recentTracks);
              } else {
                setQueueDrawerVisible(true);
              }
            }}
          >
            <View
              style={[
                styles.recentCover,
                {
                  backgroundColor: theme.surfaceSoft,
                  borderColor: theme.border,
                },
                cardShadow,
              ]}
            >
              {recentTracks[0]?.coverUrl ? (
                <Image
                  source={{ uri: recentTracks[0].coverUrl }}
                  style={styles.fillImg}
                  contentFit="cover"
                />
              ) : (
                <LinearGradient
                  colors={theme.primaryGradient}
                  style={styles.fillCenter}
                >
                  <Ionicons name="play-circle" size={32} color={theme.textOnPrimary} />
                </LinearGradient>
              )}
              <View style={styles.recentPlayBadge}>
                <Ionicons name="play" size={12} color="#FFFFFF" />
              </View>
            </View>
            <Text
              style={[styles.recentTitle, { color: theme.textPrimary }]}
              numberOfLines={1}
            >
              已播歌曲
            </Text>
            <Text style={[styles.recentMeta, { color: theme.textMuted }]}>
              {recentTracks.length} 首
            </Text>
          </Pressable>

          {/* Card 2: Favorites quick cover */}
          <Pressable
            style={styles.recentCard}
            onPress={() => {
              if (favorites.length > 0) playAndOpen(favorites);
            }}
          >
            <View
              style={[
                styles.recentCover,
                {
                  backgroundColor: theme.coralSoft,
                  borderColor: theme.border,
                },
                cardShadow,
              ]}
            >
              {favorites[0]?.coverUrl ? (
                <Image
                  source={{ uri: favorites[0].coverUrl }}
                  style={styles.fillImg}
                  contentFit="cover"
                />
              ) : (
                <View style={styles.fillCenter}>
                  <Ionicons name="heart" size={32} color={theme.coral} />
                </View>
              )}
            </View>
            <Text
              style={[styles.recentTitle, { color: theme.textPrimary }]}
              numberOfLines={1}
            >
              我喜欢的音乐
            </Text>
            <Text style={[styles.recentMeta, { color: theme.textMuted }]}>
              {favorites.length} 首
            </Text>
          </Pressable>

          {/* Recent individual tracks */}
          {recentTracks.slice(0, 6).map((track, idx) => (
            <Pressable
              key={`${track.id}_${idx}`}
              style={styles.recentCard}
              onPress={() => {
                void playTrack(track, recentTracks);
                setPlayerModalVisible(true);
              }}
            >
              <View
                style={[
                  styles.recentCover,
                  {
                    backgroundColor: theme.surfaceSoft,
                    borderColor: theme.border,
                  },
                  cardShadow,
                ]}
              >
                {track.coverUrl ? (
                  <Image
                    source={{ uri: track.coverUrl }}
                    style={styles.fillImg}
                    contentFit="cover"
                  />
                ) : (
                  <View style={styles.fillCenter}>
                    <Ionicons name="musical-notes" size={28} color={theme.primary} />
                  </View>
                )}
              </View>
              <Text
                style={[styles.recentTitle, { color: theme.textPrimary }]}
                numberOfLines={1}
              >
                {track.title}
              </Text>
              <Text
                style={[styles.recentMeta, { color: theme.textMuted }]}
                numberOfLines={1}
              >
                {track.artist}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        {/* My Playlists Section (Image 5 bottom section) */}
        <View style={styles.sectionHeader}>
          <Text
            style={[
              styles.sectionTitle,
              { color: theme.textPrimary, fontFamily: theme.fontHeading },
            ]}
          >
            我的歌单 {playlists.length}
          </Text>
          <View style={styles.sectionActions}>
            <Pressable
              onPress={() => setCreateVisible(true)}
              style={[styles.smallActionBtn, { backgroundColor: theme.surfaceSoft }]}
              hitSlop={6}
            >
              <Ionicons name="add" size={18} color={theme.textPrimary} />
            </Pressable>
            <Pressable
              onPress={() => navigation.navigate('ImportWizard')}
              style={[styles.smallActionBtn, { backgroundColor: theme.primarySoft }]}
              hitSlop={6}
            >
              <Ionicons name="download-outline" size={16} color={theme.primary} />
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
                borderRadius: theme.radiusCard,
              },
              cardShadow,
            ]}
          >
            <Ionicons name="albums-outline" size={32} color={theme.textMuted} />
            <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
              还没有歌单
            </Text>
            <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
              点击右上角「+」新建本地歌单，或导入网易云 / Apple Music / QQ / 酷狗歌单
            </Text>
            <Pressable
              style={[
                styles.emptyBtn,
                { backgroundColor: theme.primary, borderRadius: theme.radiusPill },
              ]}
              onPress={() => navigation.navigate('ImportWizard')}
            >
              <Text style={[styles.emptyBtnText, { color: theme.textOnPrimary }]}>
                立即导入歌单
              </Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.playlistList}>
            {playlists.map((item) => (
              <Pressable
                key={item.id}
                style={({ pressed }) => [
                  styles.playlistRow,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                    borderRadius: Math.min(20, theme.radiusCard),
                    opacity: pressed ? 0.92 : 1,
                  },
                  cardShadow,
                ]}
                onPress={() =>
                  navigation.navigate('PlaylistDetail', { playlistId: item.id })
                }
              >
                <View
                  style={[
                    styles.plCover,
                    { backgroundColor: theme.primarySoft },
                  ]}
                >
                  {item.coverUrl ? (
                    <Image
                      source={{ uri: item.coverUrl }}
                      style={styles.fillImg}
                      contentFit="cover"
                    />
                  ) : (
                    <Ionicons name="musical-notes" size={22} color={theme.primary} />
                  )}
                </View>

                <View style={{ flex: 1 }}>
                  <Text
                    style={[styles.plName, { color: theme.textPrimary }]}
                    numberOfLines={1}
                  >
                    {item.name}
                  </Text>
                  <Text
                    style={[styles.plMeta, { color: theme.textSecondary }]}
                    numberOfLines={1}
                  >
                    {item.trackCount ?? 0} 首 ·{' '}
                    {formatOriginPlatformLabel(item.originPlatform, 'short')}
                  </Text>
                </View>

                <Pressable
                  onPress={() => handleDeletePlaylist(item.id, item.name)}
                  hitSlop={10}
                  style={{ padding: 6 }}
                >
                  <Ionicons name="trash-outline" size={18} color={theme.textMuted} />
                </Pressable>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Create Local Playlist Modal (AndroidLiquidGlass Dialog Transition) */}
      <LiquidGlassModalShell
        visible={createVisible}
        onClose={() => setCreateVisible(false)}
        variant="dialog"
        theme={theme}
        contentStyle={[
          styles.modalCard,
          {
            backgroundColor: theme.surfaceElevated,
            borderColor: theme.borderStrong,
            borderRadius: isEndfieldTheme(theme) ? 12 : theme.radiusCard,
          },
          cardShadow,
        ]}
      >
        <View>
            <Text
              style={[
                styles.modalTitle,
                { color: theme.textPrimary, fontFamily: theme.fontHeading },
              ]}
            >
              新建本地歌单
            </Text>
            <TextInput
              style={[
                styles.modalInput,
                {
                  backgroundColor: theme.surfaceSoft,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
              value={newPlaylistName}
              onChangeText={setNewPlaylistName}
              placeholder="输入歌单名称..."
              placeholderTextColor={theme.textMuted}
              autoFocus
            />
            <View style={styles.modalActions}>
              <Pressable
                style={[
                  styles.modalBtn,
                  { backgroundColor: theme.surfaceSoft, borderRadius: theme.radiusPill },
                ]}
                onPress={() => setCreateVisible(false)}
              >
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>
                  取消
                </Text>
              </Pressable>
              <Pressable
                style={[
                  styles.modalBtn,
                  { backgroundColor: theme.primary, borderRadius: theme.radiusPill },
                ]}
                onPress={() => void handleCreatePlaylist()}
              >
                <Text style={[styles.modalBtnText, { color: theme.textOnPrimary }]}>
                  创建
                </Text>
              </Pressable>
            </View>
        </View>
      </LiquidGlassModalShell>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 10,
  },
  searchCapsule: {
    flex: 1,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    gap: 8,
  },
  searchBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchPlaceholder: {
    flex: 1,
    fontSize: 13.5,
  },
  topIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 28,
    gap: 16,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderWidth: 1,
    gap: 12,
  },
  avatarCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  profileSub: {
    fontSize: 12,
    marginTop: 3,
  },
  themeChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  themeChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  quickGrid: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 16,
    paddingHorizontal: 8,
    borderWidth: 1,
  },
  quickItem: {
    alignItems: 'center',
    gap: 7,
    minWidth: 68,
  },
  quickIconBox: {
    width: 44,
    height: 44,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  sectionActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  smallActionBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentRow: {
    gap: 12,
    paddingVertical: 2,
  },
  recentCard: {
    width: 102,
  },
  recentCover: {
    width: 102,
    height: 102,
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  recentPlayBadge: {
    position: 'absolute',
    right: 7,
    bottom: 7,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(18, 16, 28, 0.56)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    marginTop: 7,
  },
  recentMeta: {
    fontSize: 11,
    marginTop: 2,
  },
  fillImg: {
    width: '100%',
    height: '100%',
  },
  fillCenter: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playlistList: {
    gap: 10,
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderWidth: 1,
    gap: 12,
  },
  plCover: {
    width: 52,
    height: 52,
    borderRadius: 14,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  plName: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  plMeta: {
    fontSize: 11.5,
    marginTop: 3,
  },
  emptyCard: {
    padding: 28,
    borderWidth: 1,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  emptySub: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  emptyBtn: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  emptyBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 14, 24, 0.48)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    borderWidth: 1,
    padding: 20,
    gap: 14,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  modalBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  modalBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
});
