import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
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
import { useAppStore } from '@/store/useAppStore';
import { formatDurationMs } from '@/theme/tokens';
import { useTheme } from '@/theme/themes';
import { ThemedBackdrop } from '@/theme/ThemedBackdrop';
import { findActiveLyricIndex } from '@/services/player/lrcParser';
import { DesktopLyricsBridge } from '@/services/player/desktopLyrics';
import { VinylTurntable } from './VinylTurntable';
import { PlayerQueueDrawer } from './PlayerQueueDrawer';

function formatSourceDisplay(pluginId: string): string {
  if (pluginId === 'builtin_mscd') return 'MSCD 音源';
  if (pluginId === 'builtin_jamendo') return 'Jamendo';
  if (pluginId === 'builtin_internet_archive') return 'Archive';
  if (pluginId.startsWith('lx_fish')) return 'Fish 音源';
  if (pluginId.startsWith('lx_')) return '洛雪音源';
  return pluginId.replace('builtin_', '');
}

export const FullPlayerModal: React.FC = () => {
  const { width: screenWidth } = useWindowDimensions();
  const theme = useTheme();

  const visible = useAppStore((s) => s.playerModalVisible);
  const setVisible = useAppStore((s) => s.setPlayerModalVisible);
  const setThemePickerVisible = useAppStore((s) => s.setThemePickerVisible);
  const currentTrack = useAppStore((s) => s.currentTrack);
  const isPlaying = useAppStore((s) => s.isPlaying);
  const positionMs = useAppStore((s) => s.positionMs);
  const durationMs = useAppStore((s) => s.durationMs);
  const lyrics = useAppStore((s) => s.lyrics);
  const repeatMode = useAppStore((s) => s.settings.repeatMode);
  const desktopLyricsEnabled = useAppStore((s) => s.settings.desktopLyricsEnabled);
  const desktopLyricsLocked = useAppStore((s) => s.settings.desktopLyricsLocked);

  const togglePlayPause = useAppStore((s) => s.togglePlayPause);
  const playNext = useAppStore((s) => s.playNext);
  const playPrevious = useAppStore((s) => s.playPrevious);
  const seekToMs = useAppStore((s) => s.seekToMs);
  const cycleRepeatMode = useAppStore((s) => s.cycleRepeatMode);
  const toggleDesktopLyrics = useAppStore((s) => s.toggleDesktopLyrics);
  const toggleDesktopLyricsLock = useAppStore((s) => s.toggleDesktopLyricsLock);
  const toggleFavoriteCurrent = useAppStore((s) => s.toggleFavoriteCurrent);
  const downloadCurrentTrack = useAppStore((s) => s.downloadCurrentTrack);

  // 0 = 黑胶唱片封面, 1 = 同步歌词
  const [pageIndex, setPageIndex] = useState(0);
  const [queueVisible, setQueueVisible] = useState(false);
  const [seekBarWidth, setSeekBarWidth] = useState(320);
  const [toastText, setToastText] = useState<string | null>(null);

  const pagerRef = useRef<ScrollView>(null);
  const lyricsListRef = useRef<FlatList>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeLyricIndex = useMemo(
    () => findActiveLyricIndex(lyrics, positionMs),
    [lyrics, positionMs]
  );

  const showToast = (msg: string) => {
    setToastText(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastText(null), 1800);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (pageIndex === 1 && activeLyricIndex >= 0 && lyrics.length > 0) {
      try {
        lyricsListRef.current?.scrollToIndex({
          index: activeLyricIndex,
          animated: true,
          viewPosition: 0.42,
        });
      } catch {
        // Ignore initial layout race
      }
    }
  }, [activeLyricIndex, pageIndex, lyrics.length]);

  if (!currentTrack) return null;

  const progress =
    durationMs > 0 ? Math.min(1, Math.max(0, positionMs / durationMs)) : 0;

  const handlePagerScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    if (screenWidth <= 0) return;
    const next = Math.round(x / screenWidth);
    if (next >= 0 && next <= 1 && next !== pageIndex) {
      setPageIndex(next);
    }
  };

  const handleCycleMode = async () => {
    await cycleRepeatMode();
    const next = useAppStore.getState().settings.repeatMode;
    const label =
      next === 'shuffle'
        ? '随机播放（真随机）'
        : next === 'track'
          ? '单曲播放'
          : '顺序播放';
    showToast(`已切换：${label}`);
  };

  const modeIconName: keyof typeof Ionicons.glyphMap =
    repeatMode === 'shuffle'
      ? 'shuffle'
      : repeatMode === 'track'
        ? 'sync'
        : 'repeat';

  const desktopLyricsSupported = DesktopLyricsBridge.isSupported();

  return (
    <Modal
      visible={visible}
      animationType="slide"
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
            style={[styles.headerBtn, { backgroundColor: theme.playerPillBg }]}
            hitSlop={10}
          >
            <Ionicons
              name="chevron-down"
              size={22}
              color={theme.playerTextPrimary}
            />
          </Pressable>

          {/* 2 Translucent Indicator Dots: 唱片封面 ↔ 同步歌词 */}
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
            style={[styles.headerBtn, { backgroundColor: theme.playerPillBg }]}
            hitSlop={10}
          >
            <Ionicons
              name="color-palette-outline"
              size={19}
              color={theme.playerTextPrimary}
            />
          </Pressable>
        </View>

        {/* 2-Page Horizontal Swipeable Body: Vinyl Cover <-> Synced Lyrics */}
        <ScrollView
          ref={pagerRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={handlePagerScroll}
          onScrollEndDrag={handlePagerScroll}
          scrollEventThrottle={32}
          style={styles.pager}
        >
          {/* Page 0: Multi-Theme Vinyl Turntable + Track Metadata */}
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
                    <Text
                      style={[
                        styles.trackArtist,
                        { color: theme.playerTextSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      {currentTrack.artist}
                    </Text>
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
                        {formatSourceDisplay(currentTrack.pluginId)}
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

              {/* Single-line lyric preview (tap to swipe to full lyrics) */}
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
                      : '左滑查看同步歌词'}
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Page 1: Full Synchronized Lyrics */}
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
              <Text
                style={[
                  styles.lyricsTrackArtist,
                  { color: theme.playerTextSecondary },
                ]}
                numberOfLines={1}
              >
                {currentTrack.artist}
              </Text>
            </View>

            {lyrics.length === 0 ? (
              <View style={styles.emptyLyrics}>
                <Ionicons
                  name="musical-notes-outline"
                  size={34}
                  color={theme.playerTextMuted}
                />
                <Text
                  style={[styles.emptyLyricText, { color: theme.playerTextSecondary }]}
                >
                  当前音源暂未提供同步歌词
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
                onScrollToIndexFailed={() => {}}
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
        </ScrollView>

        {/* Bottom Dock: Quick Actions + Progress Bar + 5-Button Transport Controls */}
        <View style={styles.bottomArea}>
          <View style={styles.quickActionRow}>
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
                {currentTrack.cachedPath ? '已缓存' : '缓存'}
              </Text>
            </Pressable>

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
                  {desktopLyricsEnabled ? '歌词已开' : '桌面歌词'}
                </Text>
              </Pressable>
            ) : null}

            {desktopLyricsSupported && desktopLyricsEnabled ? (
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
                  {desktopLyricsLocked ? '已锁定' : '锁定词窗'}
                </Text>
              </Pressable>
            ) : null}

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
                {pageIndex === 0 ? '看歌词' : '看唱片'}
              </Text>
            </Pressable>
          </View>

          {/* Seekable Progress Bar */}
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

          {/* 5-Button Transport Bar (kept consistent with Image 3 & themed) */}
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

        {/* Mode Toast */}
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

        {/* 3-Tab Queue / Playlists / Recent Drawer */}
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
  pager: {
    flex: 1,
  },
  page: {
    flex: 1,
    paddingHorizontal: 22,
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
    fontSize: 22,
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
    fontWeight: '600',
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
  lyricsHeader: {
    alignItems: 'center',
    paddingTop: 6,
    paddingBottom: 14,
  },
  lyricsTrackTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  lyricsTrackArtist: {
    fontSize: 12.5,
    marginTop: 3,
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
  },
  emptyLyricText: {
    fontSize: 14,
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
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  quickActionLabel: {
    fontSize: 11,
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
