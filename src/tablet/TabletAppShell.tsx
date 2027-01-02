import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { findActiveLyricIndex } from '@/services/player/lrcParser';
import { getGlassPalette, isEndfieldTheme, useTheme } from '@/theme/themes';
import { I18nKey, useI18n } from '@/i18n';
import { ThemedBackdrop } from '@/theme/ThemedBackdrop';
import { PodcastTabView } from '@/components/PodcastTabView';
import { PlayerQueueDrawer } from '@/components/PlayerQueueDrawer';
import { ThemePickerModal } from '@/components/ThemePickerModal';
import { AppUpdateModal } from '@/components/AppUpdateModal';
import { SettingsScreen } from '@/screens/SettingsScreen';
import { ImportWizardScreen } from '@/screens/ImportWizardScreen';
import { TabletHomeView } from './TabletHomeView';
import { TabletPlaylistsView } from './TabletPlaylistsView';
import { TabletTrackTableView } from './TabletTrackTableView';
import { TabletFullPlayerModal } from './TabletFullPlayerModal';
import { RepeatMode } from '@/types';

type TabletTabKey = 'home' | 'search' | 'playlists' | 'podcasts' | 'cache' | 'favorites';

const TABLET_TABS: Array<{ key: TabletTabKey; labelKey: I18nKey }> = [
  { key: 'home', labelKey: 'nav.home' },
  { key: 'search', labelKey: 'nav.search' },
  { key: 'playlists', labelKey: 'nav.playlists' },
  { key: 'podcasts', labelKey: 'nav.podcasts' },
  { key: 'cache', labelKey: 'nav.cache' },
  { key: 'favorites', labelKey: 'nav.favorites' },
];

const TabletLeftProgressBar: React.FC<{
  hasTrack: boolean;
  trackBg: string;
  fillBg: string;
}> = React.memo(({ hasTrack, trackBg, fillBg }) => {
  const positionMs = useAppStore((s) => s.positionMs);
  const durationMs = useAppStore((s) => s.durationMs);
  const progress =
    hasTrack && durationMs > 0
      ? Math.min(1, Math.max(0, positionMs / durationMs))
      : 0;
  return (
    <View style={[styles.leftProgressBg, { backgroundColor: trackBg }]}>
      <View
        style={[
          styles.leftProgressFill,
          { width: `${progress * 100}%`, backgroundColor: fillBg },
        ]}
      />
    </View>
  );
});

const TabletLeftMiniLyrics: React.FC<{
  hasTrack: boolean;
  isPodcast: boolean;
  primaryColor: string;
  mutedColor: string;
  onPress: () => void;
}> = React.memo(({ hasTrack, isPodcast, primaryColor, mutedColor, onPress }) => {
  const { t } = useI18n();
  const positionMs = useAppStore((s) => s.positionMs);
  const lyrics = useAppStore((s) => s.lyrics);
  const bilingualSubtitles = useAppStore((s) => s.bilingualSubtitles);

  const miniLyricLines = useMemo(() => {
    if (isPodcast && bilingualSubtitles.length > 0) {
      let idx = 0;
      for (let i = 0; i < bilingualSubtitles.length; i++) {
        if (bilingualSubtitles[i].timeMs <= positionMs + 250) idx = i;
        else break;
      }
      const start = Math.max(0, idx - 1);
      return bilingualSubtitles.slice(start, start + 5).map((item, offset) => ({
        text: item.translated || item.original,
        active: start + offset === idx,
      }));
    }
    if (lyrics.length > 0) {
      const idx = findActiveLyricIndex(lyrics, positionMs);
      const safeIdx = Math.max(0, idx);
      const start = Math.max(0, safeIdx - 1);
      return lyrics.slice(start, start + 6).map((item, offset) => ({
        text: item.text,
        active: start + offset === safeIdx,
      }));
    }
    return [];
  }, [isPodcast, bilingualSubtitles, lyrics, positionMs]);

  return (
    <Pressable onPress={onPress} style={styles.leftLyricsBox}>
      {miniLyricLines.length > 0 ? (
        miniLyricLines.map((line, i) => (
          <Text
            key={i}
            numberOfLines={2}
            style={[
              styles.miniLyricText,
              {
                color: line.active ? primaryColor : mutedColor,
                fontWeight: line.active ? '800' : '500',
                fontSize: line.active ? 13.5 : 12,
              },
            ]}
          >
            {line.text}
          </Text>
        ))
      ) : (
        <Text style={[styles.miniLyricPlaceholder, { color: mutedColor }]}>
          {hasTrack
            ? isPodcast
              ? t('player.tapPodcastHint')
              : t('player.tapMusicHint')
            : t('player.tapLyricsHint')}
        </Text>
      )}
    </Pressable>
  );
});

export const TabletAppShell: React.FC = () => {
  const theme = useTheme();
  const { t } = useI18n();
  const endfield = isEndfieldTheme(theme);
  const glassEnabled = useAppStore((s) => s.settings.glassEffectEnabled);
  const glassTransparency = useAppStore(
    (s) => s.settings.glassTransparency ?? 62
  );
  const glass = getGlassPalette(theme, glassTransparency);

  const currentTrack = useAppStore((s) => s.currentTrack);
  const isPlaying = useAppStore((s) => s.isPlaying);
  const favorites = useAppStore((s) => s.favorites);
  const repeatMode = useAppStore((s) => s.settings.repeatMode);

  const togglePlayPause = useAppStore((s) => s.togglePlayPause);
  const playNext = useAppStore((s) => s.playNext);
  const playPrevious = useAppStore((s) => s.playPrevious);
  const setRepeatMode = useAppStore((s) => s.setRepeatMode);
  const toggleFavoriteCurrent = useAppStore((s) => s.toggleFavoriteCurrent);
  const setPlayerModalVisible = useAppStore((s) => s.setPlayerModalVisible);
  const queueDrawerVisible = useAppStore((s) => s.queueDrawerVisible);
  const setQueueDrawerVisible = useAppStore((s) => s.setQueueDrawerVisible);
  const themePickerVisible = useAppStore((s) => s.themePickerVisible);
  const setThemePickerVisible = useAppStore((s) => s.setThemePickerVisible);
  const pendingSearchQuery = useAppStore((s) => s.pendingSearchQuery);
  const requestArtistSearch = useAppStore((s) => s.requestArtistSearch);

  const [activeTab, setActiveTab] = useState<TabletTabKey>('home');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const handleOpenImport = useCallback(() => setImportOpen(true), []);
  const handleGoPodcasts = useCallback(() => setActiveTab('podcasts'), []);

  useEffect(() => {
    if (pendingSearchQuery) {
      setActiveTab('search');
    }
  }, [pendingSearchQuery]);

  const isFav = Boolean(
    currentTrack &&
      (currentTrack.isFavorite || favorites.some((f) => f.id === currentTrack.id))
  );

  const isPodcast = Boolean(
    currentTrack && currentTrack.pluginId === 'builtin_podcast'
  );

  const cycleRepeat = () => {
    const order: RepeatMode[] = ['queue', 'track', 'shuffle'];
    const next = order[(order.indexOf(repeatMode) + 1) % order.length];
    void setRepeatMode(next);
  };

  const repeatIcon =
    repeatMode === 'shuffle'
      ? 'shuffle'
      : repeatMode === 'track'
        ? 'repeat-outline'
        : 'repeat';

  const handleOpenFullPlayer = useCallback(() => {
    if (useAppStore.getState().currentTrack) {
      setPlayerModalVisible(true);
    } else {
      setQueueDrawerVisible(true);
    }
  }, [setPlayerModalVisible, setQueueDrawerVisible]);

  return (
    <SafeAreaView
      style={[styles.safeRoot, { backgroundColor: theme.bgBase }]}
      edges={['top', 'left', 'right', 'bottom']}
    >
      <ThemedBackdrop theme={theme} />

      <View style={styles.splitContainer}>
        {/* ═════════════════════════════════════════════════════════════
            LEFT PERSISTENT PLAYER SIDEBAR (~26.5% width, New Image 1 & 2)
            ═════════════════════════════════════════════════════════════ */}
        <View
          style={[
            styles.leftSidebar,
            {
              backgroundColor: theme.isDark
                ? 'rgba(14, 16, 21, 0.72)'
                : 'rgba(255, 255, 255, 0.68)',
              borderRightColor: theme.border,
            },
          ]}
        >
          {/* Left Top Row: App Emblem + Search Pill */}
          <View style={styles.leftTopRow}>
            <View
              style={[
                styles.emblemCircle,
                {
                  backgroundColor: theme.primarySoft,
                  borderColor: theme.primary,
                },
              ]}
            >
              <Ionicons name="musical-notes" size={16} color={theme.primary} />
            </View>
            <Pressable
              onPress={() => setActiveTab('search')}
              style={[
                styles.leftSearchPill,
                {
                  backgroundColor: glassEnabled ? glass.capsuleBg : theme.surface,
                  borderColor: glassEnabled ? glass.capsuleBorder : theme.border,
                  borderRadius: endfield ? 0 : 999,
                },
              ]}
            >
              <Ionicons name="search" size={15} color={theme.textSecondary} />
              <Text
                style={[styles.leftSearchText, { color: theme.textSecondary }]}
                numberOfLines={1}
              >
                {t('tablet.searchPill')}
              </Text>
            </Pressable>
          </View>

          {/* Left Album Art (tap to open HD Fullscreen Player) */}
          <Pressable
            onPress={handleOpenFullPlayer}
            style={[
              styles.leftCoverWrap,
              {
                backgroundColor: theme.surfaceSoft,
                borderColor: theme.border,
                borderRadius: endfield ? 0 : 18,
              },
            ]}
          >
            {currentTrack?.coverUrl ? (
              <Image
                source={{ uri: currentTrack.coverUrl }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
              />
            ) : (
              <LinearGradient
                colors={theme.primaryGradient}
                style={styles.leftCoverFallback}
              >
                <Ionicons
                  name="disc-outline"
                  size={44}
                  color={theme.textOnPrimary}
                />
                <Text
                  style={{
                    color: theme.textOnPrimary,
                    fontSize: 11.5,
                    fontWeight: '800',
                    marginTop: 6,
                  }}
                >
                  音響再生装置 HD
                </Text>
              </LinearGradient>
            )}
          </Pressable>

          {/* Track Title + Heart + Artist + Slim Progress Bar */}
          <View style={styles.leftMetaBlock}>
            <View style={styles.leftTitleRow}>
              <Text
                style={[
                  styles.leftTitle,
                  { color: theme.textPrimary, fontFamily: theme.fontHeading },
                ]}
                numberOfLines={1}
              >
                {currentTrack ? currentTrack.title : '音響再生装置 〇一 HD'}
              </Text>
              <Pressable
                onPress={() => {
                  if (currentTrack) void toggleFavoriteCurrent();
                }}
                hitSlop={8}
              >
                <Ionicons
                  name={isFav ? 'heart' : 'heart-outline'}
                  size={19}
                  color={isFav ? theme.coral : theme.textMuted}
                />
              </Pressable>
            </View>
            <Pressable
              disabled={!currentTrack || isPodcast}
              onPress={() => {
                if (currentTrack) requestArtistSearch(currentTrack.artist);
              }}
              hitSlop={6}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
            >
              <Text
                style={[styles.leftArtist, { color: theme.textSecondary }]}
                numberOfLines={1}
              >
                {currentTrack ? currentTrack.artist : t('player.tabletIdleSubtitle')}
              </Text>
              {currentTrack && !isPodcast ? (
                <Ionicons name="chevron-forward" size={12} color={theme.textSecondary} />
              ) : null}
            </Pressable>

            <TabletLeftProgressBar
              hasTrack={Boolean(currentTrack)}
              trackBg={theme.border}
              fillBg={theme.primary}
            />
          </View>

          {/* Live Scrolling Mini-Lyrics Area — isolated so 1Hz progress ticks NEVER re-render right workspace */}
          <TabletLeftMiniLyrics
            hasTrack={Boolean(currentTrack)}
            isPodcast={isPodcast}
            primaryColor={theme.primary}
            mutedColor={theme.textMuted}
            onPress={handleOpenFullPlayer}
          />

          {/* Left Bottom Frosted Glass Transport Capsule */}
          <View
            style={[
              styles.leftTransportCapsule,
              {
                borderColor: glassEnabled ? glass.capsuleBorder : theme.border,
                borderRadius: endfield ? 0 : 999,
                backgroundColor: glassEnabled ? 'transparent' : theme.surface,
              },
            ]}
          >
            {glassEnabled ? (
              <>
                <BlurView
                  intensity={glass.intensity}
                  tint={glass.blurTint}
                  experimentalBlurMethod="dimezisBlurView"
                  style={StyleSheet.absoluteFill}
                />
                <View
                  pointerEvents="none"
                  style={[
                    StyleSheet.absoluteFill,
                    { backgroundColor: glass.capsuleBg },
                  ]}
                />
              </>
            ) : null}

            <Pressable onPress={cycleRepeat} hitSlop={8}>
              <Ionicons
                name={repeatIcon}
                size={18}
                color={theme.textSecondary}
              />
            </Pressable>
            <Pressable onPress={() => void playPrevious()} hitSlop={8}>
              <Ionicons
                name="play-skip-back"
                size={20}
                color={theme.textPrimary}
              />
            </Pressable>
            <Pressable
              onPress={() => {
                if (currentTrack) void togglePlayPause();
                else setQueueDrawerVisible(true);
              }}
              hitSlop={8}
            >
              <Ionicons
                name={isPlaying ? 'pause' : 'play'}
                size={24}
                color={theme.primary}
              />
            </Pressable>
            <Pressable onPress={() => void playNext(true)} hitSlop={8}>
              <Ionicons
                name="play-skip-forward"
                size={20}
                color={theme.textPrimary}
              />
            </Pressable>
            <Pressable
              onPress={() => setQueueDrawerVisible(true)}
              hitSlop={8}
            >
              <Ionicons name="list" size={20} color={theme.textPrimary} />
            </Pressable>
          </View>
        </View>

        {/* ═════════════════════════════════════════════════════════════
            RIGHT WORKSPACE (~73.5% width): TOP HORIZONTAL NAV + FULL CANVAS
            ═════════════════════════════════════════════════════════════ */}
        <View style={styles.rightWorkspace}>
          {/* Top Navigation Bar: 首页 / 搜索 / 歌单 / 播客 / 缓存 / 收藏 + Palette & Settings */}
          <View
            style={[
              styles.topNavBar,
              { borderBottomColor: theme.border },
            ]}
          >
            <View style={styles.navTabsRow}>
              {TABLET_TABS.map((tab) => {
                const active = activeTab === tab.key;
                return (
                  <Pressable
                    key={tab.key}
                    onPress={() => setActiveTab(tab.key)}
                    style={[
                      styles.navTabPill,
                      active
                        ? {
                            backgroundColor: theme.primarySoft,
                            borderColor: theme.primary,
                            borderRadius: endfield ? 0 : 999,
                          }
                        : { borderColor: 'transparent' },
                    ]}
                  >
                    <Text
                      style={[
                        styles.navTabText,
                        {
                          color: active ? theme.primary : theme.textSecondary,
                          fontWeight: active ? '800' : '600',
                        },
                      ]}
                    >
                      {t(tab.labelKey)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.topRightActions}>
              <Pressable
                onPress={() => setThemePickerVisible(true)}
                hitSlop={8}
                style={[
                  styles.topActionCircle,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Ionicons
                  name="color-palette-outline"
                  size={19}
                  color={theme.primary}
                />
              </Pressable>
              <Pressable
                onPress={() => setSettingsOpen(true)}
                hitSlop={8}
                style={[
                  styles.topActionCircle,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Ionicons
                  name="settings-outline"
                  size={19}
                  color={theme.textPrimary}
                />
              </Pressable>
            </View>
          </View>

          {/* Full-Height Main Content Canvas */}
          <View style={styles.canvasArea}>
            {activeTab === 'home' ? (
              <TabletHomeView onGoPodcasts={handleGoPodcasts} />
            ) : activeTab === 'search' ? (
              <TabletTrackTableView mode="search" />
            ) : activeTab === 'playlists' ? (
              <TabletPlaylistsView onOpenImport={handleOpenImport} />
            ) : activeTab === 'podcasts' ? (
              <PodcastTabView />
            ) : activeTab === 'cache' ? (
              <TabletTrackTableView mode="cache" />
            ) : (
              <TabletTrackTableView mode="favorites" />
            )}
          </View>
        </View>
      </View>

      {/* HD Fullscreen Player (Left Cover/Vinyl + Right Large Lyrics | Two-Page Bilingual Podcast Book) */}
      <TabletFullPlayerModal />

      {/* Shared Queue, Theme Picker & Update Modals */}
      <Modal
        visible={queueDrawerVisible}
        transparent
        animationType="none"
        onRequestClose={() => setQueueDrawerVisible(false)}
      >
        <PlayerQueueDrawer
          visible={queueDrawerVisible}
          onClose={() => setQueueDrawerVisible(false)}
        />
      </Modal>
      <ThemePickerModal
        visible={themePickerVisible}
        onClose={() => setThemePickerVisible(false)}
      />
      <AppUpdateModal />

      {/* Settings Sheet Modal (reuses full SettingsScreen cleanly on Tablet) */}
      <Modal
        visible={settingsOpen}
        animationType="none"
        onRequestClose={() => setSettingsOpen(false)}
      >
        <View style={[styles.subModalRoot, { backgroundColor: theme.bgBase }]}>
          <View
            style={[
              styles.subModalHeader,
              { borderBottomColor: theme.border },
            ]}
          >
            <Pressable
              onPress={() => setSettingsOpen(false)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
            >
              <Ionicons name="arrow-back" size={20} color={theme.textPrimary} />
              <Text
                style={{
                  color: theme.textPrimary,
                  fontSize: 16,
                  fontWeight: '800',
                }}
              >
                {t('settings.hdHeaderTitle')}
              </Text>
            </Pressable>
          </View>
          <SettingsScreen />
        </View>
      </Modal>

      {/* External Playlist Importer Modal */}
      <Modal
        visible={importOpen}
        animationType="none"
        onRequestClose={() => setImportOpen(false)}
      >
        <View style={[styles.subModalRoot, { backgroundColor: theme.bgBase }]}>
          <View
            style={[
              styles.subModalHeader,
              { borderBottomColor: theme.border },
            ]}
          >
            <Pressable
              onPress={() => setImportOpen(false)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
            >
              <Ionicons name="arrow-back" size={20} color={theme.textPrimary} />
              <Text
                style={{
                  color: theme.textPrimary,
                  fontSize: 16,
                  fontWeight: '800',
                }}
              >
                {t('lib.importExternal')}
              </Text>
            </Pressable>
          </View>
          <ImportWizardScreen
            onImported={() => {
              setImportOpen(false);
              setActiveTab('playlists');
            }}
          />
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeRoot: {
    flex: 1,
  },
  splitContainer: {
    flex: 1,
    flexDirection: 'row',
  },
  leftSidebar: {
    width: '26.5%',
    minWidth: 230,
    maxWidth: 320,
    borderRightWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 12,
    justifyContent: 'space-between',
    gap: 10,
  },
  leftTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  emblemCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  leftSearchPill: {
    flex: 1,
    height: 34,
    borderWidth: 0.75,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 6,
  },
  leftSearchText: {
    fontSize: 12,
    flex: 1,
  },
  leftCoverWrap: {
    width: '100%',
    aspectRatio: 1,
    borderWidth: 0.75,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  leftCoverFallback: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  leftMetaBlock: {
    gap: 4,
  },
  leftTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  leftTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '800',
  },
  leftArtist: {
    fontSize: 12,
  },
  leftProgressBg: {
    height: 3,
    borderRadius: 1.5,
    overflow: 'hidden',
    marginTop: 4,
  },
  leftProgressFill: {
    height: '100%',
  },
  leftLyricsBox: {
    flex: 1,
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 4,
  },
  miniLyricText: {
    lineHeight: 18,
  },
  miniLyricPlaceholder: {
    fontSize: 11.5,
    lineHeight: 17,
  },
  leftTransportCapsule: {
    height: 46,
    borderWidth: 0.75,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 6,
  },
  rightWorkspace: {
    flex: 1,
  },
  topNavBar: {
    height: 54,
    paddingHorizontal: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  navTabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  navTabPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 0.75,
  },
  navTabText: {
    fontSize: 14,
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  topActionCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 0.75,
    alignItems: 'center',
    justifyContent: 'center',
  },
  canvasArea: {
    flex: 1,
  },
  subModalRoot: {
    flex: 1,
  },
  subModalHeader: {
    height: 52,
    paddingHorizontal: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
  },
});
