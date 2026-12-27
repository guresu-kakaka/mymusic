import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useAppStore } from '@/store/useAppStore';
import { findActiveLyricIndex } from '@/services/player/lrcParser';
import { formatDurationMs } from '@/theme/tokens';
import { getGlassPalette, isEndfieldTheme, useTheme } from '@/theme/themes';
import { useI18n } from '@/i18n';
import { VinylTurntable } from '@/components/VinylTurntable';
import { BilingualSubtitleLine, RepeatMode, SubtitleDisplayMode } from '@/types';

const PLAYBACK_RATES = [0.75, 1.0, 1.25, 1.5, 2.0];

interface BookPageItem {
  line: BilingualSubtitleLine;
  globalIdx: number;
}

function estimateWeightedWidth(text: string): number {
  let w = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    // CJK / full-width chars take ~1.0em, ASCII takes ~0.55em
    w += code > 0x2e00 ? 1.0 : 0.56;
  }
  return w;
}

function estimateBookItemHeight(
  line: BilingualSubtitleLine,
  mode: SubtitleDisplayMode,
  pageWidth: number
): number {
  const innerTextWidth = Math.max(160, pageWidth - 60);
  let total = 18; // vertical padding (16) + 2px safety

  if (mode !== 'translated' && line.original) {
    const emPerLine = Math.max(10, innerTextWidth / 14.5);
    const origLines = Math.max(1, Math.ceil(estimateWeightedWidth(line.original) / emPerLine));
    total += origLines * 20;
  }
  if (mode !== 'original' && line.translated) {
    const emPerLine = Math.max(11, innerTextWidth / 13.0);
    const transLines = Math.max(1, Math.ceil(estimateWeightedWidth(line.translated) / emPerLine));
    total += transLines * 18;
  }
  if (mode === 'bilingual' && line.original && line.translated) {
    total += 3; // gap: 3
  }
  return total;
}

function paginateBookSpreads(
  subtitles: BilingualSubtitleLine[],
  mode: SubtitleDisplayMode,
  pageWidth: number,
  pageHeight: number
): Array<{ left: BookPageItem[]; right: BookPageItem[] }> {
  if (subtitles.length === 0) {
    return [{ left: [], right: [] }];
  }
  const usableHeight = Math.max(220, pageHeight - 36);
  const gapPx = 10;
  const pages: BookPageItem[][] = [];
  let curPage: BookPageItem[] = [];
  let curHeight = 0;

  for (let i = 0; i < subtitles.length; i++) {
    const item: BookPageItem = { line: subtitles[i], globalIdx: i };
    const h = estimateBookItemHeight(subtitles[i], mode, pageWidth);
    const added = curPage.length === 0 ? h : gapPx + h;

    if (curPage.length > 0 && curHeight + added > usableHeight) {
      pages.push(curPage);
      curPage = [item];
      curHeight = h;
    } else {
      curPage.push(item);
      curHeight += added;
    }
  }
  if (curPage.length > 0) {
    pages.push(curPage);
  }

  const spreads: Array<{ left: BookPageItem[]; right: BookPageItem[] }> = [];
  for (let p = 0; p < pages.length; p += 2) {
    spreads.push({
      left: pages[p] ?? [],
      right: pages[p + 1] ?? [],
    });
  }
  return spreads.length > 0 ? spreads : [{ left: [], right: [] }];
}

export const TabletFullPlayerModal: React.FC = () => {
  const theme = useTheme();
  const { t } = useI18n();
  const endfield = isEndfieldTheme(theme);
  const glassTransparency = useAppStore(
    (s) => s.settings.glassTransparency ?? 62
  );
  const glass = getGlassPalette(theme, glassTransparency);

  const visible = useAppStore((s) => s.playerModalVisible);
  const setVisible = useAppStore((s) => s.setPlayerModalVisible);
  const currentTrack = useAppStore((s) => s.currentTrack);
  const isPlaying = useAppStore((s) => s.isPlaying);
  const positionMs = useAppStore((s) => s.positionMs);
  const durationMs = useAppStore((s) => s.durationMs);
  const lyrics = useAppStore((s) => s.lyrics);
  const accentColor = useAppStore((s) => s.accentColor);
  const favorites = useAppStore((s) => s.favorites);
  const settings = useAppStore((s) => s.settings);

  const bilingualSubtitles = useAppStore((s) => s.bilingualSubtitles);
  const translatingPodcast = useAppStore((s) => s.translatingPodcast);
  const translateStatusText = useAppStore((s) => s.translateStatusText);

  const togglePlayPause = useAppStore((s) => s.togglePlayPause);
  const playNext = useAppStore((s) => s.playNext);
  const playPrevious = useAppStore((s) => s.playPrevious);
  const seekToMs = useAppStore((s) => s.seekToMs);
  const setRepeatMode = useAppStore((s) => s.setRepeatMode);
  const toggleFavoriteCurrent = useAppStore((s) => s.toggleFavoriteCurrent);
  const downloadCurrentTrack = useAppStore((s) => s.downloadCurrentTrack);
  const setQueueDrawerVisible = useAppStore((s) => s.setQueueDrawerVisible);
  const setPlaybackRate = useAppStore((s) => s.setPlaybackRate);
  const setSubtitleDisplayMode = useAppStore((s) => s.setSubtitleDisplayMode);
  const translateCurrentPodcast = useAppStore((s) => s.translateCurrentPodcast);
  const requestArtistSearch = useAppStore((s) => s.requestArtistSearch);

  // Music left visual mode: shimmering watercolor vinyl vs crisp square album cover
  const [showVinyl, setShowVinyl] = useState(true);
  const [barWidth, setBarWidth] = useState(320);

  // Podcast two-page book spread state (height-aware dynamic pagination)
  const [manualSpread, setManualSpread] = useState<number | null>(null);
  const [bookPageSize, setBookPageSize] = useState({ width: 420, height: 480 });
  const lyricsScrollRef = useRef<ScrollView>(null);

  // Shimmering wave halo around the watercolor vinyl
  const shimmerPulse = useSharedValue(0);
  useEffect(() => {
    if (visible && isPlaying && showVinyl) {
      shimmerPulse.value = withRepeat(
        withTiming(1, { duration: 3600, easing: Easing.inOut(Easing.sin) }),
        -1,
        true
      );
    } else {
      shimmerPulse.value = withTiming(0.2, { duration: 400 });
    }
  }, [visible, isPlaying, showVinyl, shimmerPulse]);

  const shimmerStyle = useAnimatedStyle(() => ({
    opacity: 0.22 + shimmerPulse.value * 0.34,
    transform: [{ scale: 0.96 + shimmerPulse.value * 0.08 }],
  }));

  const isPodcast = Boolean(
    currentTrack && currentTrack.pluginId === 'builtin_podcast'
  );

  const isFav = Boolean(
    currentTrack &&
      (currentTrack.isFavorite || favorites.some((f) => f.id === currentTrack.id))
  );

  const progress =
    durationMs > 0 ? Math.min(1, Math.max(0, positionMs / durationMs)) : 0;

  const activeLyricIdx = useMemo(
    () => findActiveLyricIndex(lyrics, positionMs),
    [lyrics, positionMs]
  );

  // Auto-scroll music lyrics cleanly to center active line
  useEffect(() => {
    if (!visible || isPodcast || activeLyricIdx < 0) return;
    const targetY = Math.max(0, activeLyricIdx * 44 - 180);
    lyricsScrollRef.current?.scrollTo({ y: targetY, animated: true });
  }, [visible, isPodcast, activeLyricIdx]);

  // Active podcast subtitle index & current two-page book spread
  const activeSubIdx = useMemo(() => {
    if (bilingualSubtitles.length === 0) return -1;
    let idx = 0;
    for (let i = 0; i < bilingualSubtitles.length; i++) {
      if (bilingualSubtitles[i].timeMs <= positionMs + 250) idx = i;
      else break;
    }
    return idx;
  }, [bilingualSubtitles, positionMs]);

  const bookSpreads = useMemo(
    () =>
      paginateBookSpreads(
        bilingualSubtitles,
        settings.subtitleDisplayMode,
        bookPageSize.width,
        bookPageSize.height
      ),
    [
      bilingualSubtitles,
      settings.subtitleDisplayMode,
      bookPageSize.width,
      bookPageSize.height,
    ]
  );

  const totalSpreads = bookSpreads.length;
  const autoSpread = useMemo(() => {
    if (activeSubIdx < 0) return 0;
    const found = bookSpreads.findIndex(
      (sp) =>
        sp.left.some((it) => it.globalIdx === activeSubIdx) ||
        sp.right.some((it) => it.globalIdx === activeSubIdx)
    );
    return found >= 0 ? found : 0;
  }, [bookSpreads, activeSubIdx]);

  const currentSpread =
    manualSpread !== null
      ? Math.max(0, Math.min(totalSpreads - 1, manualSpread))
      : autoSpread;

  useEffect(() => {
    setManualSpread(null);
  }, [currentTrack?.id, visible]);

  const activeSpread = bookSpreads[currentSpread] ?? { left: [], right: [] };
  const leftPageLines = activeSpread.left;
  const rightPageLines = activeSpread.right;

  const cycleRepeat = () => {
    const order: RepeatMode[] = ['queue', 'track', 'shuffle'];
    const next = order[(order.indexOf(settings.repeatMode) + 1) % order.length];
    void setRepeatMode(next);
  };

  const repeatIcon =
    settings.repeatMode === 'shuffle'
      ? 'shuffle'
      : settings.repeatMode === 'track'
        ? 'repeat-outline'
        : 'repeat';

  const cycleRate = () => {
    const cur = settings.playbackRate || 1.0;
    const idx = PLAYBACK_RATES.findIndex((r) => Math.abs(r - cur) < 0.05);
    const next = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    void setPlaybackRate(next);
  };

  const cycleSubMode = () => {
    const modes: SubtitleDisplayMode[] = ['bilingual', 'original', 'translated'];
    const idx = modes.indexOf(settings.subtitleDisplayMode);
    setSubtitleDisplayMode(modes[(idx + 1) % modes.length]);
  };

  const subModeLabel =
    settings.subtitleDisplayMode === 'bilingual'
      ? t('pod.modeBilingual')
      : settings.subtitleDisplayMode === 'original'
        ? t('pod.modeOriginal')
        : t('pod.modeTranslated');

  const handleSeekPress = (locationX: number) => {
    if (durationMs <= 0 || barWidth <= 0) return;
    const ratio = Math.max(0, Math.min(1, locationX / barWidth));
    void seekToMs(Math.round(ratio * durationMs));
  };

  if (!currentTrack) return null;

  return (
    <Modal
      visible={visible}
      animationType="none"
      statusBarTranslucent
      onRequestClose={() => setVisible(false)}
    >
      <View style={[styles.root, { backgroundColor: theme.bgBase }]}>
        <LinearGradient
          colors={theme.playerBgGradient}
          style={StyleSheet.absoluteFill}
        />

        {/* Ambient cover glow backdrop */}
        {currentTrack.coverUrl ? (
          <Image
            source={{ uri: currentTrack.coverUrl }}
            style={[StyleSheet.absoluteFill, { opacity: theme.isDark ? 0.14 : 0.08 }]}
            contentFit="cover"
            blurRadius={40}
          />
        ) : null}

        {/* Top Bar */}
        <View style={styles.topBar}>
          <Pressable
            onPress={() => setVisible(false)}
            hitSlop={10}
            style={[
              styles.topBackBtn,
              {
                backgroundColor: theme.surfaceGlass,
                borderColor: theme.border,
              },
            ]}
          >
            <Ionicons name="chevron-down" size={20} color={theme.playerTextPrimary} />
            <Text style={{ color: theme.playerTextPrimary, fontSize: 13, fontWeight: '700' }}>
              {t('player.backHome')}
            </Text>
          </Pressable>

          {isPodcast ? (
            <View style={styles.bookSpreadHeader}>
              <Pressable
                disabled={currentSpread <= 0}
                onPress={() => setManualSpread(Math.max(0, currentSpread - 1))}
                style={[
                  styles.pageBtn,
                  {
                    backgroundColor: theme.surfaceGlass,
                    borderColor: theme.border,
                    opacity: currentSpread <= 0 ? 0.4 : 1,
                  },
                ]}
              >
                <Ionicons name="chevron-back" size={16} color={theme.playerTextPrimary} />
                <Text style={{ color: theme.playerTextPrimary, fontSize: 12, fontWeight: '700' }}>
                  {t('pod.prevPage')}
                </Text>
              </Pressable>

              <Text style={[styles.spreadCounter, { color: theme.playerTextSecondary }]}>
                {t('pod.spreadCounter', { cur: currentSpread + 1, total: totalSpreads })}
              </Text>

              <Pressable
                disabled={currentSpread >= totalSpreads - 1}
                onPress={() =>
                  setManualSpread(Math.min(totalSpreads - 1, currentSpread + 1))
                }
                style={[
                  styles.pageBtn,
                  {
                    backgroundColor: theme.surfaceGlass,
                    borderColor: theme.border,
                    opacity: currentSpread >= totalSpreads - 1 ? 0.4 : 1,
                  },
                ]}
              >
                <Text style={{ color: theme.playerTextPrimary, fontSize: 12, fontWeight: '700' }}>
                  {t('pod.nextPage')}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={theme.playerTextPrimary} />
              </Pressable>

              {manualSpread !== null ? (
                <Pressable
                  onPress={() => setManualSpread(null)}
                  style={[
                    styles.pageBtn,
                    { backgroundColor: theme.primarySoft, borderColor: theme.primary },
                  ]}
                >
                  <Text style={{ color: theme.primary, fontSize: 12, fontWeight: '800' }}>
                    {t('pod.backToCurrent')}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <Text style={[styles.topSourceLabel, { color: theme.playerTextMuted }]}>
              {t('player.hdConsole')} · {currentTrack.pluginId.replace(/^builtin_/, '').toUpperCase()}
            </Text>
          )}

          <Pressable
            onPress={() => setQueueDrawerVisible(true)}
            hitSlop={10}
            style={[
              styles.topIconBtn,
              { backgroundColor: theme.surfaceGlass, borderColor: theme.border },
            ]}
          >
            <Ionicons name="list" size={20} color={theme.playerTextPrimary} />
          </Pressable>
        </View>

        {isPodcast ? (
          /* ═══════════════════════════════════════════════════════════════
             MODE B: PODCAST TWO-PAGE BILINGUAL BOOK + COMPACT CORNER DOCK
             ═══════════════════════════════════════════════════════════════ */
          <View style={styles.podcastBody}>
            {bilingualSubtitles.length === 0 ? (
              <View style={styles.podcastEmptyCenter}>
                {translatingPodcast ? (
                  <>
                    <ActivityIndicator size="large" color={theme.primary} />
                    <Text style={[styles.emptyTitle, { color: theme.playerTextPrimary }]}>
                      {translateStatusText || t('pod.generatingSub')}
                    </Text>
                  </>
                ) : (
                  <>
                    <Ionicons name="book-outline" size={44} color={theme.primary} />
                    <Text style={[styles.emptyTitle, { color: theme.playerTextPrimary }]}>
                      {currentTrack.title}
                    </Text>
                    <Text style={[styles.emptySub, { color: theme.playerTextSecondary }]}>
                      {t('pod.generateSubDesc')}
                    </Text>
                    <Pressable
                      onPress={() => void translateCurrentPodcast(false)}
                      style={[
                        styles.generateSubBtn,
                        { backgroundColor: theme.primary },
                      ]}
                    >
                      <Ionicons
                        name="language"
                        size={18}
                        color={theme.textOnPrimary}
                      />
                      <Text
                        style={{
                          color: theme.textOnPrimary,
                          fontSize: 14,
                          fontWeight: '800',
                        }}
                      >
                        {t('pod.generateSubBtn')}
                      </Text>
                    </Pressable>
                  </>
                )}
              </View>
            ) : (
              <View style={styles.bookSpreadContainer}>
                {/* Left Book Page (height-packed, zero bottom clipping) */}
                <ScrollView
                  onLayout={(e) => {
                    const w = Math.round(e.nativeEvent.layout.width);
                    const h = Math.round(e.nativeEvent.layout.height);
                    if (
                      w > 120 &&
                      h > 120 &&
                      (Math.abs(w - bookPageSize.width) > 4 ||
                        Math.abs(h - bookPageSize.height) > 4)
                    ) {
                      setBookPageSize({ width: w, height: h });
                    }
                  }}
                  style={[
                    styles.bookPage,
                    {
                      backgroundColor: theme.isDark
                        ? 'rgba(20, 22, 28, 0.52)'
                        : 'rgba(255, 255, 255, 0.72)',
                      borderColor: theme.border,
                      borderRadius: endfield ? 0 : 18,
                    },
                  ]}
                  contentContainerStyle={styles.bookPageContent}
                  showsVerticalScrollIndicator={false}
                >
                  {leftPageLines.map(({ line, globalIdx }) => {
                    const active = globalIdx === activeSubIdx;
                    return (
                      <Pressable
                        key={`L_${globalIdx}`}
                        onPress={() => void seekToMs(line.timeMs)}
                        style={[
                          styles.bookLine,
                          active
                            ? {
                                backgroundColor: theme.primarySoft,
                                borderLeftColor: theme.primary,
                              }
                            : { borderLeftColor: 'transparent' },
                        ]}
                      >
                        {settings.subtitleDisplayMode !== 'translated' ? (
                          <Text
                            style={[
                              styles.bookOrigText,
                              {
                                color: active
                                  ? theme.playerTextPrimary
                                  : theme.playerTextSecondary,
                                fontWeight: active ? '800' : '600',
                              },
                            ]}
                          >
                            {line.original}
                          </Text>
                        ) : null}
                        {settings.subtitleDisplayMode !== 'original' &&
                        line.translated ? (
                          <Text
                            style={[
                              styles.bookTransText,
                              {
                                color: active
                                  ? theme.primary
                                  : theme.playerTextMuted,
                              },
                            ]}
                          >
                            {line.translated}
                          </Text>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </ScrollView>

                {/* Subtle center book spine */}
                <View style={[styles.bookSpine, { backgroundColor: theme.border }]} />

                {/* Right Book Page (Lines 9..16 of spread) */}
                <ScrollView
                  style={[
                    styles.bookPage,
                    {
                      backgroundColor: theme.isDark
                        ? 'rgba(20, 22, 28, 0.52)'
                        : 'rgba(255, 255, 255, 0.72)',
                      borderColor: theme.border,
                      borderRadius: endfield ? 0 : 18,
                    },
                  ]}
                  contentContainerStyle={styles.bookPageContent}
                  showsVerticalScrollIndicator={false}
                >
                  {rightPageLines.length === 0 ? (
                    <View style={styles.endOfSpreadHint}>
                      <Text style={{ color: theme.playerTextMuted, fontSize: 13 }}>
                        {t('pod.endOfSub')}
                      </Text>
                    </View>
                  ) : (
                    rightPageLines.map(({ line, globalIdx }) => {
                      const active = globalIdx === activeSubIdx;
                      return (
                        <Pressable
                          key={`R_${globalIdx}`}
                          onPress={() => void seekToMs(line.timeMs)}
                          style={[
                            styles.bookLine,
                            active
                              ? {
                                  backgroundColor: theme.primarySoft,
                                  borderLeftColor: theme.primary,
                                }
                              : { borderLeftColor: 'transparent' },
                          ]}
                        >
                          {settings.subtitleDisplayMode !== 'translated' ? (
                            <Text
                              style={[
                                styles.bookOrigText,
                                {
                                  color: active
                                    ? theme.playerTextPrimary
                                    : theme.playerTextSecondary,
                                  fontWeight: active ? '800' : '600',
                                },
                              ]}
                            >
                              {line.original}
                            </Text>
                          ) : null}
                          {settings.subtitleDisplayMode !== 'original' &&
                          line.translated ? (
                            <Text
                              style={[
                                styles.bookTransText,
                                {
                                  color: active
                                    ? theme.primary
                                    : theme.playerTextMuted,
                                },
                              ]}
                            >
                              {line.translated}
                            </Text>
                          ) : null}
                        </Pressable>
                      );
                    })
                  )}
                </ScrollView>
              </View>
            )}

            {/* Bottom-Left Compact Floating Podcast Cover + Controls Capsule */}
            <View
              style={[
                styles.podcastCornerDock,
                {
                  borderColor: glass.capsuleBorder,
                  borderRadius: endfield ? 0 : 20,
                },
              ]}
            >
              <BlurView
                intensity={glass.intensity}
                tint={glass.blurTint}
                experimentalBlurMethod="dimezisBlurView"
                style={StyleSheet.absoluteFill}
              />
              <View
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, { backgroundColor: glass.capsuleBg }]}
              />

              {/* Compact Small Cover Thumbnail */}
              <View style={styles.smallPodCover}>
                {currentTrack.coverUrl ? (
                  <Image
                    source={{ uri: currentTrack.coverUrl }}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                  />
                ) : (
                  <Ionicons name="mic" size={18} color={theme.primary} />
                )}
              </View>

              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <Text
                  style={[styles.smallPodTitle, { color: theme.playerTextPrimary }]}
                  numberOfLines={1}
                >
                  {currentTrack.title}
                </Text>
                <Pressable
                  onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
                  onPress={(e) => handleSeekPress(e.nativeEvent.locationX)}
                  style={styles.compactTrackTouch}
                >
                  <View
                    style={[
                      styles.compactTrackBg,
                      { backgroundColor: theme.playerProgressTrack },
                    ]}
                  >
                    <View
                      style={[
                        styles.compactTrackFill,
                        {
                          width: `${progress * 100}%`,
                          backgroundColor: theme.primary,
                        },
                      ]}
                    />
                  </View>
                </Pressable>
                <View style={styles.compactTimeRow}>
                  <Text style={[styles.timeText, { color: theme.playerTextMuted }]}>
                    {formatDurationMs(positionMs)} / {formatDurationMs(durationMs)}
                  </Text>
                </View>
              </View>

              {/* Compact Controls: -15s / Play / +15s / Rate / SubMode / Translate */}
              <View style={styles.compactCtrlRow}>
                <Pressable
                  onPress={() => void seekToMs(Math.max(0, positionMs - 15000))}
                  hitSlop={8}
                >
                  <Ionicons
                    name="play-back-outline"
                    size={19}
                    color={theme.playerControlIcon}
                  />
                </Pressable>
                <Pressable
                  onPress={() => void togglePlayPause()}
                  style={[
                    styles.smallPlayBtn,
                    { backgroundColor: theme.playerPlayBtnBg },
                  ]}
                >
                  <Ionicons
                    name={isPlaying ? 'pause' : 'play'}
                    size={18}
                    color={theme.playerPlayBtnIcon}
                  />
                </Pressable>
                <Pressable
                  onPress={() =>
                    void seekToMs(Math.min(durationMs || positionMs + 15000, positionMs + 15000))
                  }
                  hitSlop={8}
                >
                  <Ionicons
                    name="play-forward-outline"
                    size={19}
                    color={theme.playerControlIcon}
                  />
                </Pressable>

                <Pressable
                  onPress={cycleRate}
                  style={[styles.miniPill, { backgroundColor: theme.surfaceSoft }]}
                >
                  <Text style={{ color: theme.playerTextPrimary, fontSize: 11, fontWeight: '800' }}>
                    {(settings.playbackRate || 1.0).toFixed(2).replace(/\.00$/, '')}x
                  </Text>
                </Pressable>

                <Pressable
                  onPress={cycleSubMode}
                  style={[styles.miniPill, { backgroundColor: theme.surfaceSoft }]}
                >
                  <Text style={{ color: theme.primary, fontSize: 11, fontWeight: '800' }}>
                    {subModeLabel}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => void translateCurrentPodcast(true)}
                  disabled={translatingPodcast}
                  hitSlop={8}
                  style={[styles.miniPill, { backgroundColor: theme.primarySoft }]}
                >
                  {translatingPodcast ? (
                    <ActivityIndicator size="small" color={theme.primary} />
                  ) : (
                    <Ionicons name="language" size={14} color={theme.primary} />
                  )}
                </Pressable>
              </View>
            </View>
          </View>
        ) : (
          /* ═══════════════════════════════════════════════════════════════
             MODE A: MUSIC HD PLAYER (LEFT COVER/VINYL + CONTROLS | RIGHT LARGE LYRICS)
             ═══════════════════════════════════════════════════════════════ */
          <View style={styles.musicSplitBody}>
            {/* Left Column (~42%): Shimmering Watercolor Vinyl / Cover + Below Controls */}
            <View style={styles.musicLeftCol}>
              <Pressable
                onPress={() => setShowVinyl((v) => !v)}
                style={styles.visualStage}
              >
                {showVinyl ? (
                  <View style={styles.vinylWrap}>
                    {/* Dynamic shimmering watercolor halo */}
                    <Animated.View
                      pointerEvents="none"
                      style={[
                        styles.shimmerHalo,
                        {
                          backgroundColor: accentColor || theme.primary,
                        },
                        shimmerStyle,
                      ]}
                    />
                    <VinylTurntable
                      coverUrl={currentTrack.coverUrl}
                      isPlaying={isPlaying}
                      theme={theme}
                      sizeOverride={268}
                    />
                  </View>
                ) : (
                  <View
                    style={[
                      styles.hdAlbumCover,
                      {
                        borderColor: theme.borderStrong,
                        borderRadius: endfield ? 0 : 22,
                      },
                    ]}
                  >
                    {currentTrack.coverUrl ? (
                      <Image
                        source={{ uri: currentTrack.coverUrl }}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                      />
                    ) : (
                      <LinearGradient
                        colors={theme.primaryGradient}
                        style={styles.coverFallback}
                      >
                        <Ionicons
                          name="musical-notes"
                          size={52}
                          color={theme.textOnPrimary}
                        />
                      </LinearGradient>
                    )}
                  </View>
                )}
                <Text style={[styles.visualHint, { color: theme.playerTextMuted }]}>
                  {t('player.tapSwitchVisual', {
                    mode: showVinyl ? t('player.vinylMode') : t('player.coverMode'),
                  })}
                </Text>
              </Pressable>

              {/* Song Info + Progress + Full Controls directly below album art */}
              <View style={styles.controlsBlock}>
                <View style={styles.titleActionRow}>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.musicTitle,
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
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}
                    >
                      <Text
                        style={[
                          styles.musicArtist,
                          { color: theme.playerTextSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        {currentTrack.artist}
                      </Text>
                      {!isPodcast ? (
                        <Ionicons
                          name="chevron-forward"
                          size={14}
                          color={theme.playerTextSecondary}
                          style={{ opacity: 0.8 }}
                        />
                      ) : null}
                    </Pressable>
                  </View>
                  <Pressable
                    onPress={() => void toggleFavoriteCurrent()}
                    hitSlop={10}
                    style={{ padding: 6 }}
                  >
                    <Ionicons
                      name={isFav ? 'heart' : 'heart-outline'}
                      size={23}
                      color={isFav ? theme.coral : theme.playerTextSecondary}
                    />
                  </Pressable>
                  <Pressable
                    onPress={() => void downloadCurrentTrack()}
                    hitSlop={10}
                    style={{ padding: 6 }}
                  >
                    <Ionicons
                      name="cloud-download-outline"
                      size={22}
                      color={theme.playerTextSecondary}
                    />
                  </Pressable>
                </View>

                {/* Progress Bar */}
                <Pressable
                  onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
                  onPress={(e) => handleSeekPress(e.nativeEvent.locationX)}
                  style={styles.progressTouch}
                >
                  <View
                    style={[
                      styles.progressTrack,
                      { backgroundColor: theme.playerProgressTrack },
                    ]}
                  >
                    <View
                      style={[
                        styles.progressFill,
                        {
                          width: `${progress * 100}%`,
                          backgroundColor: theme.playerProgressFill,
                        },
                      ]}
                    />
                  </View>
                </Pressable>
                <View style={styles.timeRow}>
                  <Text style={[styles.timeText, { color: theme.playerTextMuted }]}>
                    {formatDurationMs(positionMs)}
                  </Text>
                  <Text style={[styles.timeText, { color: theme.playerTextMuted }]}>
                    {formatDurationMs(durationMs)}
                  </Text>
                </View>

                {/* Transport Buttons */}
                <View style={styles.transportRow}>
                  <Pressable onPress={cycleRepeat} hitSlop={10}>
                    <Ionicons
                      name={repeatIcon}
                      size={22}
                      color={theme.playerTextSecondary}
                    />
                  </Pressable>
                  <Pressable onPress={() => void playPrevious()} hitSlop={10}>
                    <Ionicons
                      name="play-skip-back"
                      size={28}
                      color={theme.playerControlIcon}
                    />
                  </Pressable>
                  <Pressable
                    onPress={() => void togglePlayPause()}
                    style={[
                      styles.bigPlayBtn,
                      {
                        backgroundColor: theme.playerPlayBtnBg,
                        borderRadius: endfield ? 0 : 28,
                      },
                    ]}
                  >
                    <Ionicons
                      name={isPlaying ? 'pause' : 'play'}
                      size={28}
                      color={theme.playerPlayBtnIcon}
                      style={!isPlaying ? { marginLeft: 3 } : undefined}
                    />
                  </Pressable>
                  <Pressable onPress={() => void playNext(true)} hitSlop={10}>
                    <Ionicons
                      name="play-skip-forward"
                      size={28}
                      color={theme.playerControlIcon}
                    />
                  </Pressable>
                  <Pressable
                    onPress={() => setQueueDrawerVisible(true)}
                    hitSlop={10}
                  >
                    <Ionicons
                      name="list"
                      size={23}
                      color={theme.playerTextSecondary}
                    />
                  </Pressable>
                </View>
              </View>
            </View>

            {/* Right Column (~58%): Large Multi-Line Lyrics Showcase (10-14 visible lines) */}
            <View style={styles.musicRightCol}>
              {lyrics.length === 0 ? (
                <View style={styles.noLyricCenter}>
                  <Ionicons
                    name="musical-notes-outline"
                    size={42}
                    color={theme.playerTextMuted}
                  />
                  <Text
                    style={{
                      color: theme.playerTextSecondary,
                      fontSize: 15,
                      fontWeight: '600',
                    }}
                  >
                    {t('player.noLyrics')}
                  </Text>
                </View>
              ) : (
                <ScrollView
                  ref={lyricsScrollRef}
                  style={{ flex: 1 }}
                  contentContainerStyle={styles.lyricsScrollContent}
                  showsVerticalScrollIndicator={false}
                >
                  {lyrics.map((line, idx) => {
                    const active = idx === activeLyricIdx;
                    return (
                      <Pressable
                        key={`${line.timeMs}_${idx}`}
                        onPress={() => void seekToMs(line.timeMs)}
                        style={styles.lyricRow}
                      >
                        <Text
                          style={[
                            styles.lyricLineText,
                            {
                              color: active
                                ? theme.playerTextPrimary
                                : theme.playerTextMuted,
                              fontSize: active ? 22 : 16,
                              fontWeight: active ? '900' : '600',
                              opacity: active ? 1 : 0.72,
                            },
                          ]}
                        >
                          {line.text}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 18,
    paddingBottom: 18,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  topBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 0.75,
  },
  topSourceLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
  },
  topIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 0.75,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /* Music Split Layout */
  musicSplitBody: {
    flex: 1,
    flexDirection: 'row',
    gap: 28,
  },
  musicLeftCol: {
    width: '42%',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  visualStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  vinylWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  shimmerHalo: {
    position: 'absolute',
    width: 286,
    height: 286,
    borderRadius: 143,
  },
  hdAlbumCover: {
    width: 260,
    height: 260,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.32,
    shadowRadius: 24,
    elevation: 10,
  },
  coverFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  visualHint: {
    fontSize: 11,
    fontWeight: '600',
  },
  controlsBlock: {
    gap: 10,
    paddingHorizontal: 6,
  },
  titleActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  musicTitle: {
    fontSize: 21,
    fontWeight: '900',
  },
  musicArtist: {
    fontSize: 13.5,
    marginTop: 2,
  },
  progressTouch: {
    paddingVertical: 8,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -6,
  },
  timeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    paddingHorizontal: 8,
  },
  bigPlayBtn: {
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  musicRightCol: {
    flex: 1,
    paddingLeft: 8,
  },
  noLyricCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  lyricsScrollContent: {
    paddingVertical: 110,
    gap: 14,
  },
  lyricRow: {
    paddingVertical: 3,
  },
  lyricLineText: {
    lineHeight: 30,
  },
  /* Podcast Two-Page Bilingual Book Layout */
  bookSpreadHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 0.75,
  },
  spreadCounter: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  podcastBody: {
    flex: 1,
    position: 'relative',
  },
  podcastEmptyCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingBottom: 72,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptySub: {
    fontSize: 13.5,
    textAlign: 'center',
    maxWidth: 460,
  },
  generateSubBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 999,
    marginTop: 6,
  },
  bookSpreadContainer: {
    flex: 1,
    flexDirection: 'row',
    gap: 14,
    paddingBottom: 80,
    overflow: 'hidden',
  },
  bookPage: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    borderWidth: 0.75,
  },
  bookPageContent: {
    padding: 16,
    gap: 10,
  },
  bookSpine: {
    width: 1,
    marginVertical: 20,
    opacity: 0.5,
  },
  bookLine: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderLeftWidth: 3,
    borderRadius: 10,
    gap: 3,
    minWidth: 0,
    overflow: 'hidden',
  },
  bookOrigText: {
    fontSize: 14.5,
    lineHeight: 20,
    flexShrink: 1,
  },
  bookTransText: {
    fontSize: 13,
    lineHeight: 18,
    flexShrink: 1,
  },
  endOfSpreadHint: {
    paddingVertical: 60,
    alignItems: 'center',
  },
  podcastCornerDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 68,
    borderWidth: 0.75,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 14,
  },
  smallPodCover: {
    width: 46,
    height: 46,
    borderRadius: 10,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(128,128,128,0.2)',
  },
  smallPodTitle: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  compactTrackTouch: {
    paddingVertical: 4,
  },
  compactTrackBg: {
    height: 3,
    borderRadius: 1.5,
    overflow: 'hidden',
  },
  compactTrackFill: {
    height: '100%',
  },
  compactTimeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  compactCtrlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  smallPlayBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniPill: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
