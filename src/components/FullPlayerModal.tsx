import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useSharedValue } from 'react-native-reanimated';
import { useAppStore } from '@/store/useAppStore';
import { formatDurationMs } from '@/theme/tokens';
import { isEndfieldTheme, useTheme } from '@/theme/themes';
import { useI18n } from '@/i18n';
import { ThemedBackdrop } from '@/theme/ThemedBackdrop';
import { findActiveLyricIndex } from '@/services/player/lrcParser';
import { DesktopLyricsBridge } from '@/services/player/desktopLyrics';
import { extractPodcastExtra } from '@/services/podcast/podcastTranslator';
import { SubtitleDisplayMode } from '@/types';
import { VinylTurntable } from './VinylTurntable';
import { PlayerQueueDrawer } from './PlayerQueueDrawer';
import { StaticSegmented } from './StaticTabs';

const PLAYBACK_RATES = [0.75, 1.0, 1.25, 1.5, 2.0];

function formatSourceDisplay(pluginId: string): string {
  if (pluginId === 'builtin_podcast') return '播客';
  if (pluginId === 'builtin_mscd') return 'MSCD 音源';
  if (pluginId === 'builtin_qq_vkeys') return 'QQ 音乐';
  if (pluginId === 'builtin_jamendo') return 'Jamendo';
  if (pluginId === 'builtin_internet_archive') return 'Archive';
  if (pluginId.startsWith('lx_fish')) return 'Fish 音源';
  if (pluginId.startsWith('lx_')) return '洛雪音源';
  return pluginId.replace('builtin_', '');
}

export const FullPlayerModal: React.FC = () => {
  const { width: screenWidth } = useWindowDimensions();
  const theme = useTheme();
  const { t } = useI18n();

  const visible = useAppStore((s) => s.playerModalVisible);
  const setVisible = useAppStore((s) => s.setPlayerModalVisible);
  const setThemePickerVisible = useAppStore((s) => s.setThemePickerVisible);
  const currentTrack = useAppStore((s) => s.currentTrack);
  const isPlaying = useAppStore((s) => s.isPlaying);
  const positionMs = useAppStore((s) => s.positionMs);
  const durationMs = useAppStore((s) => s.durationMs);
  const lyrics = useAppStore((s) => s.lyrics);
  const bilingualSubtitles = useAppStore((s) => s.bilingualSubtitles);
  const podcastTranscriptKind = useAppStore((s) => s.podcastTranscriptKind);
  const translatingPodcast = useAppStore((s) => s.translatingPodcast);
  const translateStatusText = useAppStore((s) => s.translateStatusText);
  const repeatMode = useAppStore((s) => s.settings.repeatMode);
  const playbackRate = useAppStore((s) => s.settings.playbackRate);
  const subtitleDisplayMode = useAppStore((s) => s.settings.subtitleDisplayMode);
  const desktopLyricsEnabled = useAppStore((s) => s.settings.desktopLyricsEnabled);
  const desktopLyricsLocked = useAppStore((s) => s.settings.desktopLyricsLocked);

  const togglePlayPause = useAppStore((s) => s.togglePlayPause);
  const playNext = useAppStore((s) => s.playNext);
  const playPrevious = useAppStore((s) => s.playPrevious);
  const seekToMs = useAppStore((s) => s.seekToMs);
  const seekBySeconds = useAppStore((s) => s.seekBySeconds);
  const setPlaybackRate = useAppStore((s) => s.setPlaybackRate);
  const setSubtitleDisplayMode = useAppStore((s) => s.setSubtitleDisplayMode);
  const translateCurrentPodcast = useAppStore((s) => s.translateCurrentPodcast);
  const requestArtistSearch = useAppStore((s) => s.requestArtistSearch);
  const cycleRepeatMode = useAppStore((s) => s.cycleRepeatMode);
  const toggleDesktopLyrics = useAppStore((s) => s.toggleDesktopLyrics);
  const toggleDesktopLyricsLock = useAppStore((s) => s.toggleDesktopLyricsLock);
  const toggleFavoriteCurrent = useAppStore((s) => s.toggleFavoriteCurrent);
  const downloadCurrentTrack = useAppStore((s) => s.downloadCurrentTrack);

  // 0 = 黑胶唱片封面, 1 = 同步歌词 / 双语播客字幕
  const [pageIndex, setPageIndex] = useState(0);
  const [queueVisible, setQueueVisible] = useState(false);
  const [seekBarWidth, setSeekBarWidth] = useState(320);
  const [toastText, setToastText] = useState<string | null>(null);

  const pagerRef = useRef<ScrollView>(null);
  const pagerProgress = useSharedValue(0);
  const lyricsListRef = useRef<FlatList>(null);
  const bilingualListRef = useRef<FlatList>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const snapTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const pendingSnapRef = useRef<boolean>(false);
  const prevVisibleRef = useRef<boolean>(false);
  const prevPageIndexRef = useRef<number>(0);
  const lastSubModeOrder = useRef<number>(0);
  const [subSlideDir, setSubSlideDir] = useState(1);

  const isPodcast = currentTrack?.pluginId === 'builtin_podcast';
  const podcastExtra = useMemo(
    () => extractPodcastExtra(currentTrack),
    [currentTrack]
  );
  const podcastLang = podcastExtra?.language || 'en';
  const bilingualPairLabel = t('player.bilingualPair');

  const activeLyricIndex = useMemo(
    () => findActiveLyricIndex(lyrics, positionMs),
    [lyrics, positionMs]
  );

  const activeBilingualIndex = useMemo(() => {
    if (bilingualSubtitles.length === 0) return -1;
    let active = 0;
    for (let i = 0; i < bilingualSubtitles.length; i++) {
      if (bilingualSubtitles[i].timeMs <= positionMs + 250) {
        active = i;
      } else {
        break;
      }
    }
    return active;
  }, [bilingualSubtitles, positionMs]);

  const showToast = (msg: string) => {
    setToastText(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastText(null), 1800);
  };

  const clearSnapTimers = () => {
    for (const t of snapTimersRef.current) clearTimeout(t);
    snapTimersRef.current = [];
  };

  const scrollActiveListToIndex = (animated: boolean) => {
    if (!visible || pageIndex !== 1) return;
    if (isPodcast && activeBilingualIndex >= 0 && bilingualSubtitles.length > 0) {
      const clamped = Math.min(activeBilingualIndex, bilingualSubtitles.length - 1);
      try {
        bilingualListRef.current?.scrollToIndex({
          index: clamped,
          animated,
          viewPosition: 0.36,
        });
      } catch {
        // Handled by onScrollToIndexFailed / retry timer
      }
    } else if (!isPodcast && activeLyricIndex >= 0 && lyrics.length > 0) {
      const clamped = Math.min(activeLyricIndex, lyrics.length - 1);
      try {
        lyricsListRef.current?.scrollToIndex({
          index: clamped,
          animated,
          viewPosition: 0.42,
        });
      } catch {
        // Handled by onScrollToIndexFailed / retry timer
      }
    }
  };

  const handleListScrollFailed = (
    listRef: React.RefObject<FlatList | null>,
    viewPosition: number,
    info: { index: number; averageItemLength: number }
  ) => {
    const estOffset = Math.max(0, info.averageItemLength * info.index - 120);
    listRef.current?.scrollToOffset({ offset: estOffset, animated: false });
    const t = setTimeout(() => {
      try {
        listRef.current?.scrollToIndex({
          index: info.index,
          animated: false,
          viewPosition,
        });
      } catch {
        // Ignore if modal closed before retry
      }
    }, 85);
    snapTimersRef.current.push(t);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      clearSnapTimers();
    };
  }, []);

  // Re-opening Modal on Android remounts ScrollView & FlatList at offset 0.
  // Restore pager page & immediately snap subtitle/lyric list to current playback position.
  useEffect(() => {
    const justOpened = visible && !prevVisibleRef.current;
    const justEnteredSubPage = visible && pageIndex === 1 && prevPageIndexRef.current !== 1;
    prevVisibleRef.current = visible;
    prevPageIndexRef.current = pageIndex;

    if (!visible) {
      clearSnapTimers();
      pendingSnapRef.current = false;
      return;
    }

    if (justOpened && pageIndex === 1) {
      clearSnapTimers();
      const tPager = setTimeout(() => {
        pagerRef.current?.scrollTo({ x: screenWidth, animated: false });
      }, 16);
      snapTimersRef.current.push(tPager);
    }

    if (pageIndex !== 1) return;

    const shouldSnapInstant = justOpened || justEnteredSubPage;
    if (shouldSnapInstant) {
      if (!justOpened) clearSnapTimers();
      pendingSnapRef.current = true;
      scrollActiveListToIndex(false);
      // Second snap after Modal + FlatList initial layout settles
      const t1 = setTimeout(() => {
        scrollActiveListToIndex(false);
      }, 70);
      const t2 = setTimeout(() => {
        scrollActiveListToIndex(false);
        pendingSnapRef.current = false;
      }, 220);
      snapTimersRef.current.push(t1, t2);
      return;
    }

    scrollActiveListToIndex(true);
  }, [
    visible,
    activeLyricIndex,
    activeBilingualIndex,
    pageIndex,
    lyrics.length,
    bilingualSubtitles.length,
    isPodcast,
    screenWidth,
  ]);

  if (!currentTrack) return null;

  const progress =
    durationMs > 0 ? Math.min(1, Math.max(0, positionMs / durationMs)) : 0;

  const handlePagerScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    if (screenWidth <= 0) return;
    const prog = x / screenWidth;
    pagerProgress.value = prog;
    const next = Math.round(prog);
    if (next >= 0 && next <= 1 && next !== pageIndex) {
      setPageIndex(next);
    }
  };

  const handleChangeSubtitleMode = (nextMode: SubtitleDisplayMode) => {
    const order = nextMode === 'bilingual' ? 0 : nextMode === 'original' ? 1 : 2;
    setSubSlideDir(order >= lastSubModeOrder.current ? 1 : -1);
    lastSubModeOrder.current = order;
    setSubtitleDisplayMode(nextMode);
  };

  const handleCycleMode = async () => {
    await cycleRepeatMode();
    const next = useAppStore.getState().settings.repeatMode;
    const label =
      next === 'shuffle'
        ? t('player.modeShuffleTrue')
        : next === 'track'
          ? t('player.modeTrack')
          : t('player.modeQueue');
    showToast(t('player.switchedMode', { mode: label }));
  };

  const handleCycleRate = async () => {
    const idx = PLAYBACK_RATES.findIndex((r) => Math.abs(r - playbackRate) < 0.05);
    const nextRate = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    await setPlaybackRate(nextRate);
    showToast(t('player.rateToast', { rate: nextRate }));
  };

  const handleTriggerTranslate = (forceRefresh = false) => {
    pagerRef.current?.scrollTo({ x: screenWidth, animated: true });
    setPageIndex(1);
    void translateCurrentPodcast(forceRefresh);
  };

  const modeIconName: keyof typeof Ionicons.glyphMap =
    repeatMode === 'shuffle'
      ? 'shuffle'
      : repeatMode === 'track'
        ? 'sync'
        : 'repeat';

  const desktopLyricsSupported = DesktopLyricsBridge.isSupported();
  const activeBilingual =
    activeBilingualIndex >= 0 ? bilingualSubtitles[activeBilingualIndex] : null;

  return (
    <Modal
      visible={visible}
      animationType="none"
      presentationStyle="fullScreen"
      onRequestClose={() => {
        if (queueVisible) {
          setQueueVisible(false);
        } else {
          setVisible(false);
        }
      }}
    >
      <SafeAreaView
        style={[styles.root, { backgroundColor: theme.bgBase }]}
        edges={['top', 'bottom', 'left', 'right']}
      >
        <ThemedBackdrop theme={theme} variant="player" />

        {/* Top Bar: Collapse + 2 Translucent Indicator Dots + Theme Switcher */}
        <View style={styles.header}>
          <Pressable
            onPress={() => setVisible(false)}
            style={styles.headerBtn}
            hitSlop={10}
          >
            <Ionicons
              name="chevron-down"
              size={22}
              color={theme.playerTextPrimary}
            />
          </Pressable>

          <View style={styles.dotIndicatorRow}>
            {[0, 1].map((idx) => {
              const active = pageIndex === idx;
              return (
                <View
                  key={idx}
                  style={[
                    styles.dot,
                    {
                      width: active ? 18 : 6,
                      backgroundColor: active
                        ? theme.playerDotActive
                        : theme.playerDotInactive,
                    },
                  ]}
                />
              );
            })}
          </View>

          <Pressable
            onPress={() => setThemePickerVisible(true)}
            style={styles.headerBtn}
            hitSlop={10}
          >
            <Ionicons
              name="color-palette-outline"
              size={20}
              color={theme.playerTextPrimary}
            />
          </Pressable>
        </View>

        {/* 2-Page Horizontal Swipeable Body with Lens Jelly-Physics Transition */}
        <View style={styles.pagerWrap}>
          <ScrollView
            ref={pagerRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onScroll={handlePagerScroll}
            onMomentumScrollEnd={handlePagerScroll}
            onScrollEndDrag={handlePagerScroll}
            scrollEventThrottle={16}
            style={styles.pager}
          >
            {/* Page 0: Multi-Theme Vinyl Turntable + Track Metadata */}
            <View style={{ width: screenWidth, flex: 1 }}>
              <View style={[styles.page, { width: screenWidth }]}>
            <View style={styles.vinylCenterWrap}>
              <VinylTurntable
                coverUrl={currentTrack.coverUrl}
                isPlaying={isPlaying}
                theme={theme}
              />
            </View>

            <View style={styles.metaBlock}>
              <View style={styles.metaTitleRow}>
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.trackTitle,
                      {
                        color: theme.playerTextPrimary,
                        fontFamily: theme.fontHeading,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {currentTrack.title}
                  </Text>
                  <View style={styles.artistTagRow}>
                    <Pressable
                      disabled={isPodcast}
                      onPress={() => requestArtistSearch(currentTrack.artist)}
                      hitSlop={8}
                      style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 2 }}
                    >
                      <Text
                        style={[
                          styles.trackArtist,
                          { color: theme.playerTextSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        {currentTrack.artist}
                      </Text>
                      {!isPodcast ? (
                        <Ionicons
                          name="chevron-forward"
                          size={13}
                          color={theme.playerTextSecondary}
                          style={{ opacity: 0.78 }}
                        />
                      ) : null}
                    </Pressable>
                    <View
                      style={[
                        styles.sourcePill,
                        { backgroundColor: theme.playerPillBg },
                      ]}
                    >
                      <Text
                        style={[
                          styles.sourcePillText,
                          { color: theme.playerTextSecondary },
                        ]}
                      >
                        {isPodcast
                          ? `${podcastLang.toUpperCase()} · ${bilingualPairLabel}`
                          : formatSourceDisplay(currentTrack.pluginId)}
                      </Text>
                    </View>
                  </View>
                </View>

                <Pressable
                  onPress={() => void toggleFavoriteCurrent()}
                  style={styles.heartBtn}
                  hitSlop={10}
                >
                  <Ionicons
                    name={currentTrack.isFavorite ? 'heart' : 'heart-outline'}
                    size={26}
                    color={
                      currentTrack.isFavorite
                        ? theme.coral
                        : theme.playerTextSecondary
                    }
                  />
                </Pressable>
              </View>

              {/* Lyric / Bilingual Preview */}
              {isPodcast ? (
                <Pressable
                  onPress={() => {
                    if (bilingualSubtitles.length === 0) {
                      handleTriggerTranslate(false);
                    } else {
                      pagerRef.current?.scrollTo({ x: screenWidth, animated: true });
                      setPageIndex(1);
                    }
                  }}
                  style={[
                    styles.bilingualPreviewBox,
                    { backgroundColor: theme.playerPillBg },
                  ]}
                >
                  {translatingPodcast ? (
                    <View style={styles.previewRow}>
                      <ActivityIndicator size="small" color={theme.playerTextPrimary} />
                      <Text
                        style={[
                          styles.lyricPreviewText,
                          { color: theme.playerTextPrimary, flex: 1 },
                        ]}
                        numberOfLines={1}
                      >
                        {translateStatusText || t('pod.generatingSub')}
                      </Text>
                    </View>
                  ) : activeBilingual ? (
                    <View style={{ gap: 2, minWidth: 0 }}>
                      <Text
                        style={[
                          styles.bilingualPreviewOrig,
                          { color: theme.playerTextPrimary },
                        ]}
                        numberOfLines={1}
                      >
                        {activeBilingual.original}
                      </Text>
                      <Text
                        style={[
                          styles.bilingualPreviewZh,
                          { color: theme.playerTextSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        {activeBilingual.translated}
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.previewRow}>
                      <Ionicons
                        name="language"
                        size={16}
                        color={theme.playerTextPrimary}
                      />
                      <Text
                        style={[
                          styles.lyricPreviewText,
                          { color: theme.playerTextPrimary, fontWeight: '700' },
                        ]}
                      >
                        {t('pod.clickToTranslate')}
                      </Text>
                    </View>
                  )}
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => {
                    pagerRef.current?.scrollTo({ x: screenWidth, animated: true });
                    setPageIndex(1);
                  }}
                  style={styles.lyricPreviewWrap}
                >
                  <Text
                    style={[
                      styles.lyricPreviewText,
                      { color: theme.playerTextMuted },
                    ]}
                    numberOfLines={1}
                  >
                    {activeLyricIndex >= 0 && lyrics[activeLyricIndex]
                      ? lyrics[activeLyricIndex].text
                      : lyrics.length > 0
                        ? lyrics[0].text
                        : t('player.swipeForLyrics')}
                  </Text>
                </Pressable>
              )}
            </View>
              </View>
            </View>

            {/* Page 1: Full Synchronized Lyrics OR Bilingual Podcast Study View */}
            <View style={{ width: screenWidth, flex: 1 }}>
              <View style={[styles.page, { width: screenWidth }]}>
            <View style={styles.lyricsHeader}>
              <Text
                style={[
                  styles.lyricsTrackTitle,
                  {
                    color: theme.playerTextPrimary,
                    fontFamily: theme.fontHeading,
                  },
                ]}
                numberOfLines={1}
              >
                {currentTrack.title}
              </Text>
              <Pressable
                disabled={isPodcast}
                onPress={() => requestArtistSearch(currentTrack.artist)}
                hitSlop={8}
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 }}
              >
                <Text
                  style={[
                    styles.lyricsTrackArtist,
                    { color: theme.playerTextSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {currentTrack.artist}
                </Text>
                {!isPodcast ? (
                  <Ionicons
                    name="chevron-forward"
                    size={12}
                    color={theme.playerTextSecondary}
                    style={{ opacity: 0.78 }}
                  />
                ) : null}
              </Pressable>
            </View>

            {isPodcast ? (
              <View style={{ flex: 1 }}>
                {/* Clean Static Bilingual Mode Switch + Translate Trigger */}
                <View style={styles.bilingualToolbar}>
                  <StaticSegmented<SubtitleDisplayMode>
                    options={[
                      { id: 'bilingual', label: t('player.bilingualPair') },
                      { id: 'original', label: t('player.onlyOriginal') },
                      { id: 'translated', label: t('player.onlyTranslated') },
                    ]}
                    activeId={subtitleDisplayMode}
                    onChange={handleChangeSubtitleMode}
                    theme={theme}
                    height={36}
                    compact
                    style={{ flex: 1 }}
                  />

                  <Pressable
                    disabled={translatingPodcast}
                    onPress={() =>
                      void translateCurrentPodcast(bilingualSubtitles.length > 0)
                    }
                    style={[
                      styles.translateChip,
                      {
                        backgroundColor: theme.playerPlayBtnBg,
                        opacity: translatingPodcast ? 0.65 : 1,
                      },
                    ]}
                  >
                    <Ionicons
                      name="language"
                      size={14}
                      color={theme.playerPlayBtnIcon}
                    />
                    <Text
                      style={[
                        styles.translateChipText,
                        { color: theme.playerPlayBtnIcon },
                      ]}
                    >
                      {translatingPodcast
                        ? t('player.translatingShort')
                        : bilingualSubtitles.length > 0
                          ? t('player.retranslate')
                          : t('player.translateAudio')}
                    </Text>
                  </Pressable>
                </View>

                {translatingPodcast ? (
                  <View style={styles.emptyLyrics}>
                    <ActivityIndicator size="large" color={theme.playerTextPrimary} />
                    <Text
                      style={[
                        styles.emptyLyricText,
                        { color: theme.playerTextPrimary, fontWeight: '700' },
                      ]}
                    >
                      {translateStatusText || t('player.parsingPodcast')}
                    </Text>
                  </View>
                ) : bilingualSubtitles.length === 0 ? (
                  <View style={styles.emptyLyrics}>
                    <Ionicons
                      name="language-outline"
                      size={40}
                      color={theme.playerTextSecondary}
                    />
                    <Text
                      style={[
                        styles.emptyLyricText,
                        { color: theme.playerTextPrimary, fontWeight: '700' },
                      ]}
                    >
                      {t('player.supportBilingualTitle')}
                    </Text>
                    <Text
                      style={[
                        styles.emptyLyricSub,
                        { color: theme.playerTextSecondary },
                      ]}
                    >
                      {t('player.supportBilingualDesc')}
                    </Text>
                    <Pressable
                      onPress={() => void translateCurrentPodcast(false)}
                      style={[
                        styles.startTranslateBtn,
                        { backgroundColor: theme.playerPlayBtnBg },
                      ]}
                    >
                      <Ionicons
                        name="sparkles"
                        size={16}
                        color={theme.playerPlayBtnIcon}
                      />
                      <Text
                        style={[
                          styles.startTranslateText,
                          { color: theme.playerPlayBtnIcon },
                        ]}
                      >
                        {t('pod.translateNowBtn')}
                      </Text>
                    </Pressable>
                  </View>
                ) : (
                  <>
                    {podcastTranscriptKind ? (
                      <View
                        style={[
                          styles.kindBanner,
                          { backgroundColor: theme.playerPillBg },
                        ]}
                      >
                        <Text
                          style={[
                            styles.kindBannerText,
                            { color: theme.playerTextSecondary },
                          ]}
                        >
                          {podcastTranscriptKind === 'whisper_asr'
                            ? t('player.kindWhisper')
                            : podcastTranscriptKind === 'rss_transcript'
                              ? t('player.kindRss')
                              : t('player.kindSummary')}
                        </Text>
                      </View>
                    ) : null}

                    <View style={{ flex: 1 }}>
                      <FlatList
                        ref={bilingualListRef}
                        data={bilingualSubtitles}
                        keyExtractor={(_, idx) => `bi_${idx}`}
                        style={styles.lyricsList}
                        contentContainerStyle={styles.bilingualListContent}
                        showsVerticalScrollIndicator={false}
                        onLayout={() => {
                          if (pendingSnapRef.current && visible && pageIndex === 1) {
                            scrollActiveListToIndex(false);
                          }
                        }}
                        onContentSizeChange={() => {
                          if (pendingSnapRef.current && visible && pageIndex === 1) {
                            scrollActiveListToIndex(false);
                          }
                        }}
                        onScrollToIndexFailed={(info) =>
                          handleListScrollFailed(bilingualListRef, 0.36, info)
                        }
                        renderItem={({ item, index }) => {
                          const active = index === activeBilingualIndex;
                          return (
                            <Pressable
                              onPress={() => void seekToMs(item.timeMs)}
                              style={[
                                styles.bilingualRow,
                                active && {
                                  backgroundColor: theme.playerPillBg,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.cueTime,
                                  {
                                    color: active
                                      ? theme.playerTextPrimary
                                      : theme.playerTextMuted,
                                    fontFamily: theme.fontMono,
                                  },
                                ]}
                              >
                                {formatDurationMs(item.timeMs)}
                              </Text>
                              <View style={{ flex: 1, minWidth: 0, flexShrink: 1, gap: 4 }}>
                                {subtitleDisplayMode !== 'translated' ? (
                                  <Text
                                    style={[
                                      styles.bilingualOrig,
                                      {
                                        color: active
                                          ? theme.playerTextPrimary
                                          : theme.playerTextSecondary,
                                        fontWeight: active ? '800' : '500',
                                      },
                                    ]}
                                  >
                                    {item.original}
                                  </Text>
                                ) : null}
                                {subtitleDisplayMode !== 'original' ? (
                                  <Text
                                    style={[
                                      styles.bilingualZh,
                                      {
                                        color: active
                                          ? theme.playerTextPrimary
                                          : theme.playerTextMuted,
                                        fontWeight: active ? '700' : '400',
                                      },
                                    ]}
                                  >
                                    {item.translated}
                                  </Text>
                                ) : null}
                              </View>
                            </Pressable>
                          );
                        }}
                      />
                    </View>
                  </>
                )}
              </View>
            ) : lyrics.length === 0 ? (
              <View style={styles.emptyLyrics}>
                <Ionicons
                  name="musical-notes-outline"
                  size={34}
                  color={theme.playerTextMuted}
                />
                <Text
                  style={[styles.emptyLyricText, { color: theme.playerTextSecondary }]}
                >
                  {t('player.noLyrics')}
                </Text>
              </View>
            ) : (
              <FlatList
                ref={lyricsListRef}
                data={lyrics}
                keyExtractor={(_, idx) => String(idx)}
                style={styles.lyricsList}
                contentContainerStyle={styles.lyricsContent}
                showsVerticalScrollIndicator={false}
                onLayout={() => {
                  if (pendingSnapRef.current && visible && pageIndex === 1) {
                    scrollActiveListToIndex(false);
                  }
                }}
                onScrollToIndexFailed={(info) =>
                  handleListScrollFailed(lyricsListRef, 0.42, info)
                }
                renderItem={({ item, index }) => {
                  const active = index === activeLyricIndex;
                  return (
                    <Pressable
                      onPress={() => void seekToMs(item.timeMs)}
                      style={styles.lyricRow}
                    >
                      <Text
                        style={[
                          styles.lyricLine,
                          {
                            color: active
                              ? theme.playerTextPrimary
                              : theme.playerTextMuted,
                            fontSize: active ? 18.5 : 15,
                            fontWeight: active ? '800' : '500',
                          },
                        ]}
                      >
                        {item.text}
                      </Text>
                    </Pressable>
                  );
                }}
              />
            )}
              </View>
            </View>
          </ScrollView>
        </View>

        {/* Bottom Dock: Quick Actions + Progress Bar + 5-Button Transport Controls */}
        <View style={styles.bottomArea}>
          <View style={styles.quickActionRow}>
            {isPodcast ? (
              <>
                <Pressable
                  onPress={() => void handleCycleRate()}
                  style={styles.quickActionBtn}
                  hitSlop={8}
                >
                  <Text
                    style={[
                      styles.rateBadgeText,
                      { color: theme.playerTextPrimary },
                    ]}
                  >
                    {playbackRate}x
                  </Text>
                  <Text
                    style={[
                      styles.quickActionLabel,
                      { color: theme.playerTextSecondary },
                    ]}
                  >
                    {t('player.speedLabel')}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => void seekBySeconds(-15)}
                  style={styles.quickActionBtn}
                  hitSlop={8}
                >
                  <Ionicons
                    name="play-back-outline"
                    size={20}
                    color={theme.playerTextSecondary}
                  />
                  <Text
                    style={[
                      styles.quickActionLabel,
                      { color: theme.playerTextSecondary },
                    ]}
                  >
                    {t('player.back15s')}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => void seekBySeconds(30)}
                  style={styles.quickActionBtn}
                  hitSlop={8}
                >
                  <Ionicons
                    name="play-forward-outline"
                    size={20}
                    color={theme.playerTextSecondary}
                  />
                  <Text
                    style={[
                      styles.quickActionLabel,
                      { color: theme.playerTextSecondary },
                    ]}
                  >
                    {t('player.fwd30s')}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => handleTriggerTranslate(false)}
                  style={styles.quickActionBtn}
                  hitSlop={8}
                >
                  <Ionicons
                    name="language"
                    size={20}
                    color={
                      bilingualSubtitles.length > 0
                        ? theme.playerTextPrimary
                        : theme.playerTextSecondary
                    }
                  />
                  <Text
                    style={[
                      styles.quickActionLabel,
                      { color: theme.playerTextSecondary },
                    ]}
                  >
                    {bilingualSubtitles.length > 0
                      ? t('player.bilingualSub')
                      : t('player.translateAudio')}
                  </Text>
                </Pressable>
              </>
            ) : (
              <>
                <Pressable
                  onPress={() => void downloadCurrentTrack()}
                  style={styles.quickActionBtn}
                  hitSlop={8}
                >
                  <Ionicons
                    name={currentTrack.cachedPath ? 'cloud-done' : 'cloud-download-outline'}
                    size={20}
                    color={
                      currentTrack.cachedPath
                        ? theme.success
                        : theme.playerTextSecondary
                    }
                  />
                  <Text
                    style={[
                      styles.quickActionLabel,
                      { color: theme.playerTextSecondary },
                    ]}
                  >
                    {currentTrack.cachedPath ? t('player.cached') : t('player.cache')}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    const targetPage = pageIndex === 0 ? 1 : 0;
                    pagerRef.current?.scrollTo({
                      x: targetPage * screenWidth,
                      animated: true,
                    });
                    setPageIndex(targetPage);
                  }}
                  style={styles.quickActionBtn}
                  hitSlop={8}
                >
                  <Ionicons
                    name={pageIndex === 0 ? 'document-text-outline' : 'disc-outline'}
                    size={20}
                    color={theme.playerTextSecondary}
                  />
                  <Text
                    style={[
                      styles.quickActionLabel,
                      { color: theme.playerTextSecondary },
                    ]}
                  >
                    {pageIndex === 0 ? t('player.viewLyrics') : t('player.viewVinyl')}
                  </Text>
                </Pressable>
              </>
            )}

            {desktopLyricsSupported ? (
              <Pressable
                onPress={() => void toggleDesktopLyrics()}
                style={styles.quickActionBtn}
                hitSlop={8}
              >
                <Ionicons
                  name={desktopLyricsEnabled ? 'chatbox-ellipses' : 'chatbox-outline'}
                  size={20}
                  color={
                    desktopLyricsEnabled
                      ? theme.playerTextPrimary
                      : theme.playerTextSecondary
                  }
                />
                <Text
                  style={[
                    styles.quickActionLabel,
                    { color: theme.playerTextSecondary },
                  ]}
                >
                  {desktopLyricsEnabled
                    ? t('player.lyricsWinOn')
                    : t('player.lyricsWinOff')}
                </Text>
              </Pressable>
            ) : null}

            {desktopLyricsSupported && desktopLyricsEnabled && !isPodcast ? (
              <Pressable
                onPress={() => void toggleDesktopLyricsLock()}
                style={styles.quickActionBtn}
                hitSlop={8}
              >
                <Ionicons
                  name={desktopLyricsLocked ? 'lock-closed' : 'lock-open-outline'}
                  size={20}
                  color={theme.playerTextSecondary}
                />
                <Text
                  style={[
                    styles.quickActionLabel,
                    { color: theme.playerTextSecondary },
                  ]}
                >
                  {desktopLyricsLocked ? t('player.locked') : t('player.lock')}
                </Text>
              </Pressable>
            ) : null}
          </View>

          {/* Clean Seekable Progress Bar */}
          <View style={styles.progressSection}>
            <Pressable
              style={styles.seekHitArea}
              onLayout={(e) => setSeekBarWidth(e.nativeEvent.layout.width)}
              onPress={(e) => {
                if (durationMs <= 0 || seekBarWidth <= 0) return;
                const ratio = Math.min(
                  1,
                  Math.max(0, e.nativeEvent.locationX / seekBarWidth)
                );
                void seekToMs(Math.round(ratio * durationMs));
              }}
            >
              <View
                style={[
                  styles.seekTrack,
                  { backgroundColor: theme.playerProgressTrack },
                ]}
              >
                <View
                  style={[
                    styles.seekFill,
                    {
                      width: `${progress * 100}%`,
                      backgroundColor: theme.playerProgressFill,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.seekThumb,
                    {
                      left: `${progress * 100}%`,
                      backgroundColor: theme.playerProgressThumb,
                    },
                  ]}
                />
              </View>
            </Pressable>

            <View style={styles.timeRow}>
              <Text
                style={[
                  styles.timeText,
                  { color: theme.playerTextMuted, fontFamily: theme.fontMono },
                ]}
              >
                {formatDurationMs(positionMs)}
              </Text>
              <Text
                style={[
                  styles.timeText,
                  { color: theme.playerTextMuted, fontFamily: theme.fontMono },
                ]}
              >
                {formatDurationMs(durationMs)}
              </Text>
            </View>
          </View>

          {/* 5-Button Transport Bar (Exact original positions, clean no-animation buttons) */}
          <View style={styles.transportRow}>
            <Pressable
              onPress={() => void handleCycleMode()}
              style={styles.sideCtrlBtn}
              hitSlop={10}
            >
              <View style={styles.modeIconWrap}>
                <Ionicons
                  name={modeIconName}
                  size={23}
                  color={theme.playerControlIcon}
                />
                {repeatMode === 'track' ? (
                  <Text
                    style={[
                      styles.singleBadge,
                      {
                        color: theme.playerTextPrimary,
                        backgroundColor: theme.playerPillBg,
                      },
                    ]}
                  >
                    1
                  </Text>
                ) : null}
              </View>
            </Pressable>

            <Pressable
              onPress={() => void playPrevious()}
              style={styles.sideCtrlBtn}
              hitSlop={10}
            >
              <Ionicons
                name="play-skip-back"
                size={28}
                color={theme.playerControlIcon}
              />
            </Pressable>

            <Pressable
              onPress={() => void togglePlayPause()}
              style={[
                styles.playMainBtn,
                {
                  backgroundColor: theme.playerPlayBtnBg,
                  shadowColor: theme.shadowColor,
                },
              ]}
            >
              <Ionicons
                name={isPlaying ? 'pause' : 'play'}
                size={32}
                color={theme.playerPlayBtnIcon}
                style={!isPlaying ? { marginLeft: 3 } : undefined}
              />
            </Pressable>

            <Pressable
              onPress={() => void playNext(true)}
              style={styles.sideCtrlBtn}
              hitSlop={10}
            >
              <Ionicons
                name="play-skip-forward"
                size={28}
                color={theme.playerControlIcon}
              />
            </Pressable>

            <Pressable
              onPress={() => setQueueVisible(true)}
              style={styles.sideCtrlBtn}
              hitSlop={10}
            >
              <Ionicons
                name="list"
                size={25}
                color={theme.playerControlIcon}
              />
            </Pressable>
          </View>
        </View>

        {toastText ? (
          <View pointerEvents="none" style={styles.toastWrap}>
            <View
              style={[
                styles.toastPill,
                {
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.borderStrong,
                },
              ]}
            >
              <Text style={[styles.toastText, { color: theme.textPrimary }]}>
                {toastText}
              </Text>
            </View>
          </View>
        ) : null}

        <PlayerQueueDrawer
          visible={queueVisible}
          onClose={() => setQueueVisible(false)}
          onModeToast={showToast}
        />
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 8,
  },
  headerBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotIndicatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  dot: {
    height: 6,
    borderRadius: 3,
  },
  pagerWrap: {
    flex: 1,
    position: 'relative',
  },
  pager: {
    flex: 1,
  },
  page: {
    flex: 1,
    paddingHorizontal: 20,
  },
  vinylCenterWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaBlock: {
    paddingTop: 6,
    paddingBottom: 8,
  },
  metaTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  trackTitle: {
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  artistTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 5,
  },
  trackArtist: {
    fontSize: 13.5,
    flexShrink: 1,
  },
  sourcePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  sourcePillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  heartBtn: {
    padding: 6,
  },
  lyricPreviewWrap: {
    marginTop: 10,
    paddingVertical: 4,
  },
  lyricPreviewText: {
    fontSize: 13,
  },
  bilingualPreviewBox: {
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
    overflow: 'hidden',
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bilingualPreviewOrig: {
    fontSize: 13,
    fontWeight: '700',
  },
  bilingualPreviewZh: {
    fontSize: 12,
  },
  lyricsHeader: {
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 10,
  },
  lyricsTrackTitle: {
    fontSize: 17.5,
    fontWeight: '800',
  },
  lyricsTrackArtist: {
    fontSize: 12,
    marginTop: 2,
  },
  bilingualToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },
  modeSegmentWrap: {
    flex: 1,
    flexDirection: 'row',
    borderRadius: 999,
    padding: 3,
  },
  modeSegmentBtn: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 999,
    alignItems: 'center',
  },
  modeSegmentText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  translateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  translateChipText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  kindBanner: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    marginBottom: 6,
  },
  kindBannerText: {
    fontSize: 11,
    textAlign: 'center',
  },
  bilingualListContent: {
    paddingTop: 6,
    paddingBottom: 60,
    gap: 6,
  },
  bilingualRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 11,
    paddingVertical: 10,
    borderRadius: 14,
    gap: 10,
    minWidth: 0,
    overflow: 'hidden',
  },
  cueTime: {
    fontSize: 10.5,
    marginTop: 2,
    minWidth: 44,
    flexShrink: 0,
  },
  bilingualOrig: {
    fontSize: 14.5,
    lineHeight: 21,
    flexShrink: 1,
  },
  bilingualZh: {
    fontSize: 13.5,
    lineHeight: 20,
    flexShrink: 1,
  },
  startTranslateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 999,
    marginTop: 6,
  },
  startTranslateText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  lyricsList: {
    flex: 1,
  },
  lyricsContent: {
    paddingVertical: 90,
  },
  lyricRow: {
    paddingVertical: 11,
    alignItems: 'center',
  },
  lyricLine: {
    textAlign: 'center',
    lineHeight: 26,
  },
  emptyLyrics: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 20,
  },
  emptyLyricText: {
    fontSize: 14.5,
    textAlign: 'center',
  },
  emptyLyricSub: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 19,
  },
  bottomArea: {
    paddingHorizontal: 22,
    paddingBottom: 18,
  },
  quickActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 6,
  },
  quickActionBtn: {
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  rateBadgeText: {
    fontSize: 14,
    fontWeight: '900',
    lineHeight: 20,
  },
  quickActionLabel: {
    fontSize: 10.5,
  },
  progressSection: {
    marginTop: 4,
  },
  seekHitArea: {
    paddingVertical: 10,
    justifyContent: 'center',
  },
  seekTrack: {
    height: 3.5,
    borderRadius: 2,
    position: 'relative',
  },
  seekFill: {
    height: 3.5,
    borderRadius: 2,
  },
  seekThumb: {
    position: 'absolute',
    top: -4.5,
    width: 12,
    height: 12,
    borderRadius: 6,
    marginLeft: -6,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  timeText: {
    fontSize: 11,
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingHorizontal: 6,
  },
  sideCtrlBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeIconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  singleBadge: {
    position: 'absolute',
    fontSize: 9,
    fontWeight: '900',
    paddingHorizontal: 2.5,
    borderRadius: 4,
    overflow: 'hidden',
  },
  playMainBtn: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 8,
  },
  toastWrap: {
    position: 'absolute',
    bottom: 132,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 30,
  },
  toastPill: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  toastText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
});
