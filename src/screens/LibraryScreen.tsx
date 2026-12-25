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
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { PlayHistoryRepo, PlaylistRepo } from '@/db/repositories';
import { formatBytes } from '@/theme/tokens';
import { formatOriginPlatformLabel } from '@/services/importer/urlParser';
import { getCardShadow, getGlassPalette, isEndfieldTheme, useTheme } from '@/theme/themes';
import { useI18n } from '@/i18n';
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
  const { t, themeName } = useI18n();
  const glassEnabled = useAppStore((s) => s.settings.glassEffectEnabled);
  const glassTransparency = useAppStore(
    (s) => s.settings.glassTransparency ?? 62
  );
  const glass = getGlassPalette(theme, glassTransparency);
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
  const [topHeaderHeight, setTopHeaderHeight] = useState(64);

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
    Alert.alert(
      t('lib.deletePlaylistTitle'),
      t('lib.deletePlaylistConfirm', { name }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            await PlaylistRepo.remove(id);
            await refreshLibrary();
          },
        },
      ]
    );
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
      <View
        onLayout={(e) => setTopHeaderHeight(Math.round(e.nativeEvent.layout.height))}
        style={[
          styles.topHeader,
          glassEnabled ? styles.topHeaderFloating : undefined,
        ]}
      >
        {glassEnabled ? (
          <LinearGradient
            pointerEvents="none"
            colors={glass.topFade}
            locations={glass.topFadeLocations}
            style={styles.topMistScrim}
          />
        ) : null}
        <Pressable
          style={[
            styles.searchCapsule,
            {
              backgroundColor: glassEnabled ? glass.capsuleBg : theme.surfaceGlass,
              borderColor: glassEnabled ? glass.capsuleBorder : theme.border,
              borderWidth: glassEnabled ? 0.75 : 1,
              overflow: 'hidden',
            },
            theme.id === 'lavender' ? cardShadow : undefined,
          ]}
          onPress={() => navigation.navigate('Search')}
        >
          {glassEnabled ? (
            <>
              <BlurView
                intensity={Math.max(18, glass.intensity - 8)}
                tint={glass.blurTint}
                experimentalBlurMethod="dimezisBlurView"
                style={StyleSheet.absoluteFill}
              />
              {!theme.isDark ? (
                <LinearGradient
                  pointerEvents="none"
                  colors={glass.capsuleSheen}
                  style={StyleSheet.absoluteFill}
                />
              ) : null}
            </>
          ) : null}
          <View
            style={[styles.searchBadge, { backgroundColor: theme.primarySoft }]}
          >
            <Ionicons name="search" size={15} color={theme.primary} />
          </View>
          <Text
            style={[styles.searchPlaceholder, { color: theme.textSecondary }]}
            numberOfLines={1}
          >
            {t('lib.searchPlaceholder')}
          </Text>
        </Pressable>

        <Pressable
          style={styles.topIconBtn}
          onPress={() => setThemePickerVisible(true)}
          hitSlop={6}
        >
          <Ionicons name="color-palette-outline" size={20} color={theme.primary} />
        </Pressable>

        <Pressable
          style={styles.topIconBtn}
          onPress={() => navigation.navigate('Settings')}
          hitSlop={6}
        >
          <Ionicons name="settings-outline" size={20} color={theme.textPrimary} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          glassEnabled
            ? { paddingTop: topHeaderHeight + 8, paddingBottom: 152 }
            : undefined,
        ]}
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
              {t('lib.currentTheme', {
                name: themeName(theme.id),
                size: formatBytes(totalCacheBytes),
              })}
            </Text>
          </View>
          <Pressable
            onPress={() => setThemePickerVisible(true)}
            style={styles.themeChip}
          >
            <Text
              style={[
                styles.themeChipText,
                { color: isEndfieldTheme(theme) ? theme.textPrimary : theme.primary },
              ]}
            >
              {t('lib.switchTheme')}
            </Text>
          </Pressable>
        </View>

        {isEndfieldTheme(theme) ? (
          <EndfieldSectionHeader
            eyebrow="ARCHIVE"
            title={t('lib.personalArchive')}
            meta={t('lib.archiveMeta', {
              playlists: playlists.length,
              favs: favorites.length,
            })}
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
          <Pressable
            style={styles.quickItem}
            onPress={() => {
              if (favorites.length > 0) {
                playAndOpen(favorites);
              } else {
                Alert.alert(t('lib.myFavorites'), t('search.emptyFavorites'));
              }
            }}
          >
            <View style={styles.quickIconBox}>
              <Ionicons name="heart" size={24} color={isEndfieldTheme(theme) ? theme.textPrimary : theme.coral} />
            </View>
            <Text style={[styles.quickLabel, { color: theme.textPrimary }]}>
              {t('lib.quickFav', { count: favorites.length })}
            </Text>
          </Pressable>

          <Pressable
            style={styles.quickItem}
            onPress={() => {
              if (cachedTracks.length > 0) {
                playAndOpen(cachedTracks);
              } else {
                Alert.alert(t('lib.offlineCache'), t('search.emptyCache'));
              }
            }}
          >
            <View style={styles.quickIconBox}>
              <Ionicons name="arrow-down-circle" size={24} color={isEndfieldTheme(theme) ? theme.textPrimary : theme.success} />
            </View>
            <Text style={[styles.quickLabel, { color: theme.textPrimary }]}>
              {t('lib.quickLocal', { count: cachedTracks.length })}
            </Text>
          </Pressable>

          <Pressable
            style={styles.quickItem}
            onPress={() => {
              if (recentTracks.length > 0) {
                playAndOpen(recentTracks);
              } else {
                setQueueDrawerVisible(true);
              }
            }}
          >
            <View style={styles.quickIconBox}>
              <Ionicons name="time" size={24} color={isEndfieldTheme(theme) ? theme.textPrimary : theme.primary} />
            </View>
            <Text style={[styles.quickLabel, { color: theme.textPrimary }]}>
              {t('lib.quickRecent', { count: recentTracks.length })}
            </Text>
          </Pressable>

          <Pressable
            style={styles.quickItem}
            onPress={() => navigation.navigate('ImportWizard')}
          >
            <View style={styles.quickIconBox}>
              <Ionicons name="cloud-upload" size={24} color={theme.secondary} />
            </View>
            <Text style={[styles.quickLabel, { color: theme.textPrimary }]}>
              {t('nav.importPlaylist')}
            </Text>
          </Pressable>
        </View>

        {/* Horizontal "最近播放" Visual Shelf (Image 5 middle section) */}
        <View style={styles.sectionHeader}>
          <Text
            style={[
              styles.sectionTitle,
              { color: theme.textPrimary, fontFamily: theme.fontHeading },
            ]}
          >
            {t('player.recentTab')}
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
              {t('lib.playedSongs')}
            </Text>
            <Text style={[styles.recentMeta, { color: theme.textMuted }]}>
              {t('common.songsCount', { count: recentTracks.length })}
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
              {t('lib.myFavoritesTitle')}
            </Text>
            <Text style={[styles.recentMeta, { color: theme.textMuted }]}>
              {t('common.songsCount', { count: favorites.length })}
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
            {t('lib.myPlaylists')} {playlists.length}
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
              {t('lib.noPlaylists')}
            </Text>
            <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
              {t('lib.emptyPlSub')}
            </Text>
            <Pressable
              style={[
                styles.emptyBtn,
                { backgroundColor: theme.primary, borderRadius: theme.radiusPill },
              ]}
              onPress={() => navigation.navigate('ImportWizard')}
            >
              <Text style={[styles.emptyBtnText, { color: theme.textOnPrimary }]}>
                {t('lib.importNowBtn')}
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
                    {t('common.songsCount', { count: item.trackCount ?? 0 })} ·{' '}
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

      {/* Create Local Playlist Modal */}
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
              styles.modalCard,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.borderStrong,
                borderRadius: theme.radiusCard,
              },
              cardShadow,
            ]}
          >
            <Text
              style={[
                styles.modalTitle,
                { color: theme.textPrimary, fontFamily: theme.fontHeading },
              ]}
            >
              {t('lib.newLocalPlaylist')}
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
              placeholder={t('lib.playlistNamePlaceholder')}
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
                  {t('common.cancel')}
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
                  {t('common.create')}
                </Text>
              </Pressable>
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
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 10,
  },
  topHeaderFloating: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    paddingBottom: 14,
  },
  topMistScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: -34,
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
