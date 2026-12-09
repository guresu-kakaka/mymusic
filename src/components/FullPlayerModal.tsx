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
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { AKColors, AKFonts, formatDurationMs } from '@/theme/tokens';
import { MascotView } from '@/mascot/MascotView';
import { findActiveLyricIndex } from '@/services/player/lrcParser';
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

  const visible = useAppStore((s) => s.playerModalVisible);
  const setVisible = useAppStore((s) => s.setPlayerModalVisible);
  const currentTrack = useAppStore((s) => s.currentTrack);
  const isPlaying = useAppStore((s) => s.isPlaying);
  const positionMs = useAppStore((s) => s.positionMs);
  const durationMs = useAppStore((s) => s.durationMs);
  const lyrics = useAppStore((s) => s.lyrics);
  const accentColor = useAppStore((s) => s.accentColor);
  const repeatMode = useAppStore((s) => s.settings.repeatMode);
  const desktopLyricsEnabled = useAppStore((s) => s.settings.desktopLyricsEnabled);
  const desktopLyricsLocked = useAppStore((s) => s.settings.desktopLyricsLocked);
  const mascot = useAppStore((s) => s.mascot);
  const motionEnabled = useAppStore((s) => s.settings.mascotMotionEnabled);

  const togglePlayPause = useAppStore((s) => s.togglePlayPause);
  const playNext = useAppStore((s) => s.playNext);
  const playPrevious = useAppStore((s) => s.playPrevious);
  const seekToMs = useAppStore((s) => s.seekToMs);
  const cycleRepeatMode = useAppStore((s) => s.cycleRepeatMode);
  const toggleDesktopLyrics = useAppStore((s) => s.toggleDesktopLyrics);
  const toggleDesktopLyricsLock = useAppStore((s) => s.toggleDesktopLyricsLock);
  const toggleFavoriteCurrent = useAppStore((s) => s.toggleFavoriteCurrent);
  const downloadCurrentTrack = useAppStore((s) => s.downloadCurrentTrack);
  const triggerMascot = useAppStore((s) => s.triggerMascot);

  // 0 = 封面（黑胶唱片）, 1 = 歌词, 2 = 陪听看板娘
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

  // Auto-scroll lyrics to keep active line centered when on the lyrics page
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

  const companionSprite = isPlaying
    ? mascot.sprite === 'hum' || mascot.sprite === 'redhot'
      ? mascot.sprite
      : 'listening'
    : 'idle';

  const handlePagerScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    if (screenWidth <= 0) return;
    const next = Math.round(x / screenWidth);
    if (next >= 0 && next <= 2 && next !== pageIndex) {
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
      <SafeAreaView style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
        {/* Dark Ambient Cover-Tinted Gradient Background */}
        <LinearGradient
          colors={[`${accentColor}42`, '#12151B', '#0A0C10']}
          locations={[0, 0.48, 1]}
          style={StyleSheet.absoluteFill}
        />

        {/* Minimalist Top Bar: Collapse + 3 Translucent Gray Indicator Dots */}
        <View style={styles.header}>
          <Pressable
            onPress={() => setVisible(false)}
            style={styles.headerBtn}
            hitSlop={10}
          >
            <Ionicons name="chevron-down" size={26} color={AKColors.textPrimary} />
          </Pressable>

          {/* 3 Translucent Gray Dots representing 封面 / 歌词 / 陪听 */}
          <View style={styles.dotIndicatorRow}>
            {[0, 1, 2].map((idx) => {
              const active = pageIndex === idx;
              return (
                <View
                  key={idx}
                  style={[styles.dot, active && styles.dotActive]}
                />
              );
            })}
          </View>

          <View style={styles.headerBtn} />
        </View>

        {/* 3-Page Horizontal Swipeable Stage: 封面 ↔ 歌词 ↔ 陪听 */}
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
          {/* Page 0: Classic Black Vinyl Turntable + Track Metadata */}
          <View style={[styles.page, { width: screenWidth }]}>
            <View style={styles.turntableWrap}>
              <VinylTurntable
                coverUrl={currentTrack.coverUrl}
                isPlaying={isPlaying}
                accentColor={accentColor}
              />
            </View>

            <View style={styles.metaBlock}>
              <Text style={styles.trackTitle} numberOfLines={1}>
                {currentTrack.title}
              </Text>
              <Text style={styles.trackArtist} numberOfLines={1}>
                {currentTrack.artist}
                {currentTrack.album ? ` · ${currentTrack.album}` : ''}
              </Text>
              <View style={styles.sourcePill}>
                <Text style={styles.sourcePillText}>
                  {formatSourceDisplay(currentTrack.pluginId)}
                  {currentTrack.cachedPath ? ' · 已缓存' : ''}
                </Text>
              </View>
            </View>
          </View>

          {/* Page 1: Synchronized LRC Lyrics */}
          <View style={[styles.page, { width: screenWidth }]}>
            <View style={styles.lyricsHeader}>
              <Text style={styles.lyricsTitle} numberOfLines={1}>
                {currentTrack.title}
              </Text>
              <Text style={styles.lyricsArtist} numberOfLines={1}>
                {currentTrack.artist}
              </Text>
            </View>

            {lyrics.length === 0 ? (
              <View style={styles.emptyLyrics}>
                <Text style={styles.emptyLyricsTitle}>暂无同步歌词</Text>
                <Text style={styles.emptyLyricsSub}>
                  当前音源未提供歌词，可切换其他音源或在设置中调整优先级。
                </Text>
              </View>
            ) : (
              <FlatList
                ref={lyricsListRef}
                data={lyrics}
                keyExtractor={(item, idx) => `${item.timeMs}_${idx}`}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.lyricsList}
                onScrollToIndexFailed={() => {}}
                renderItem={({ item, index }) => {
                  const isActive = index === activeLyricIndex;
                  return (
                    <Pressable
                      onPress={() => void seekToMs(item.timeMs)}
                      style={styles.lyricRow}
                    >
                      <Text
                        style={[
                          styles.lyricText,
                          isActive && styles.lyricTextActive,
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

          {/* Page 2: Mascot Companion Stage */}
          <View style={[styles.page, styles.mascotPage, { width: screenWidth }]}>
            <MascotView
              sprite={companionSprite}
              dialogue={
                isPlaying
                  ? `♪ 正在陪你聆听《${currentTrack.title}》`
                  : '暂停中，点击下方播放键继续陪听。'
              }
              height={280}
              motionEnabled={motionEnabled}
              isPlaying={isPlaying}
              onPat={() => triggerMascot('touch_pat')}
              onPoke={() => triggerMascot('play_hum')}
            />
          </View>
        </ScrollView>

        {/* Floating Mode Change Toast */}
        {toastText ? (
          <View pointerEvents="none" style={styles.toastWrap}>
            <View style={styles.toastPill}>
              <Text style={styles.toastText}>{toastText}</Text>
            </View>
          </View>
        ) : null}

        {/* Controls Footer (inspired by Image 3 bottom bar) */}
        <View style={styles.controls}>
          {/* Quick Utility Icons Strip: Favorite / Cache / Desktop Lyrics */}
          <View style={styles.actionRow}>
            <Pressable
              onPress={() => void toggleFavoriteCurrent()}
              style={styles.smallAction}
              hitSlop={8}
            >
              <Ionicons
                name={currentTrack.isFavorite ? 'heart' : 'heart-outline'}
                size={22}
                color={
                  currentTrack.isFavorite ? AKColors.danger : AKColors.textSecondary
                }
              />
              <Text style={styles.smallActionLabel}>
                {currentTrack.isFavorite ? '已收藏' : '收藏'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => void downloadCurrentTrack()}
              style={styles.smallAction}
              hitSlop={8}
            >
              <Ionicons
                name={
                  currentTrack.cachedPath
                    ? 'cloud-done'
                    : 'cloud-download-outline'
                }
                size={22}
                color={
                  currentTrack.cachedPath ? AKColors.success : AKColors.textSecondary
                }
              />
              <Text style={styles.smallActionLabel}>
                {currentTrack.cachedPath ? '已缓存' : '缓存'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => void toggleDesktopLyrics()}
              style={styles.smallAction}
              hitSlop={8}
            >
              <Ionicons
                name={
                  desktopLyricsEnabled
                    ? 'chatbox-ellipses'
                    : 'chatbox-ellipses-outline'
                }
                size={22}
                color={
                  desktopLyricsEnabled ? AKColors.cyan : AKColors.textSecondary
                }
              />
              <Text
                style={[
                  styles.smallActionLabel,
                  desktopLyricsEnabled && { color: AKColors.cyan },
                ]}
              >
                {desktopLyricsEnabled ? '桌词已开' : '桌面歌词'}
              </Text>
            </Pressable>

            {desktopLyricsEnabled ? (
              <Pressable
                onPress={() => void toggleDesktopLyricsLock()}
                style={styles.smallAction}
                hitSlop={8}
              >
                <Ionicons
                  name={desktopLyricsLocked ? 'lock-closed' : 'lock-open-outline'}
                  size={20}
                  color={
                    desktopLyricsLocked ? AKColors.yellow : AKColors.textSecondary
                  }
                />
                <Text style={styles.smallActionLabel}>
                  {desktopLyricsLocked ? '解锁桌词' : '锁定桌词'}
                </Text>
              </Pressable>
            ) : null}
          </View>

          {/* Progress Bar with Accurate Tap-to-Seek */}
          <View style={styles.progressSection}>
            <Pressable
              style={styles.seekBarHit}
              onLayout={(e) => {
                const w = e.nativeEvent.layout.width;
                if (w > 0) setSeekBarWidth(w);
              }}
              onPress={(e) => {
                if (durationMs <= 0 || seekBarWidth <= 0) return;
                const ratio = Math.min(
                  1,
                  Math.max(0, e.nativeEvent.locationX / seekBarWidth)
                );
                void seekToMs(ratio * durationMs);
              }}
            >
              <View style={styles.seekBarBg}>
                <View
                  style={[
                    styles.seekBarFill,
                    { width: `${progress * 100}%` },
                  ]}
                />
                <View
                  style={[
                    styles.seekThumb,
                    { left: `${progress * 100}%` },
                  ]}
                />
              </View>
            </Pressable>
            <View style={styles.timeRow}>
              <Text style={styles.timeText}>{formatDurationMs(positionMs)}</Text>
              <Text style={styles.timeText}>{formatDurationMs(durationMs)}</Text>
            </View>
          </View>

          {/* 5-Button Bottom Transport Bar (Image 3 Bottom Red Box) */}
          <View style={styles.transportRow}>
            {/* 1. Playback Mode Cycle: 顺序 / 单曲 / 真随机 */}
            <Pressable
              onPress={() => void handleCycleMode()}
              style={styles.sideControlBtn}
              hitSlop={10}
            >
              <View style={styles.modeIconWrap}>
                <Ionicons
                  name={modeIconName}
                  size={23}
                  color={
                    repeatMode === 'shuffle' || repeatMode === 'track'
                      ? AKColors.yellow
                      : AKColors.textSecondary
                  }
                />
                {repeatMode === 'track' ? (
                  <View style={styles.singleBadge}>
                    <Text style={styles.singleBadgeText}>1</Text>
                  </View>
                ) : null}
              </View>
            </Pressable>

            {/* 2. Previous */}
            <Pressable
              onPress={() => void playPrevious()}
              style={styles.transportBtn}
              hitSlop={10}
            >
              <Ionicons
                name="play-skip-back"
                size={28}
                color={AKColors.textPrimary}
              />
            </Pressable>

            {/* 3. Large Circular Play / Pause */}
            <Pressable
              onPress={() => void togglePlayPause()}
              style={styles.playMainBtn}
            >
              <Ionicons
                name={isPlaying ? 'pause' : 'play'}
                size={32}
                color={AKColors.textInverse}
                style={!isPlaying ? { marginLeft: 3 } : undefined}
              />
            </Pressable>

            {/* 4. Next */}
            <Pressable
              onPress={() => void playNext(true)}
              style={styles.transportBtn}
              hitSlop={10}
            >
              <Ionicons
                name="play-skip-forward"
                size={28}
                color={AKColors.textPrimary}
              />
            </Pressable>

            {/* 5. Playlist & Queue Drawer Trigger (Image 4) */}
            <Pressable
              onPress={() => setQueueVisible(true)}
              style={styles.sideControlBtn}
              hitSlop={10}
            >
              <Ionicons
                name="list"
                size={25}
                color={AKColors.textSecondary}
              />
            </Pressable>
          </View>
        </View>

        {/* 3-Tab Bottom Playlist & Queue Drawer */}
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
    backgroundColor: '#0A0C10',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 6,
  },
  headerBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotIndicatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(203, 213, 225, 0.28)',
  },
  dotActive: {
    width: 18,
    backgroundColor: 'rgba(226, 232, 240, 0.72)',
  },
  pager: {
    flex: 1,
  },
  page: {
    flex: 1,
    paddingHorizontal: 20,
  },
  turntableWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaBlock: {
    alignItems: 'center',
    paddingBottom: 14,
    paddingHorizontal: 8,
  },
  trackTitle: {
    color: AKColors.textPrimary,
    fontSize: 21,
    fontWeight: '800',
    textAlign: 'center',
  },
  trackArtist: {
    color: AKColors.textSecondary,
    fontSize: 13,
    marginTop: 6,
    textAlign: 'center',
  },
  sourcePill: {
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  sourcePillText: {
    fontSize: 10,
    color: AKColors.textMuted,
  },
  lyricsHeader: {
    alignItems: 'center',
    paddingTop: 6,
    paddingBottom: 10,
  },
  lyricsTitle: {
    color: AKColors.textPrimary,
    fontSize: 17,
    fontWeight: '700',
  },
  lyricsArtist: {
    color: AKColors.textMuted,
    fontSize: 12,
    marginTop: 3,
  },
  lyricsList: {
    paddingVertical: 80,
  },
  lyricRow: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  lyricText: {
    color: 'rgba(203, 213, 225, 0.5)',
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 24,
  },
  lyricTextActive: {
    color: AKColors.yellow,
    fontWeight: '800',
    fontSize: 18,
  },
  emptyLyrics: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  emptyLyricsTitle: {
    color: AKColors.textSecondary,
    fontSize: 15,
    fontWeight: '700',
  },
  emptyLyricsSub: {
    color: AKColors.textMuted,
    fontSize: 12,
    marginTop: 8,
    textAlign: 'center',
    lineHeight: 18,
  },
  mascotPage: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastWrap: {
    position: 'absolute',
    bottom: 196,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 40,
  },
  toastPill: {
    backgroundColor: 'rgba(23, 26, 31, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(250, 204, 21, 0.45)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
  },
  toastText: {
    color: AKColors.yellow,
    fontSize: 12,
    fontWeight: '700',
  },
  controls: {
    paddingHorizontal: 22,
    paddingBottom: 18,
    gap: 12,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  smallAction: {
    alignItems: 'center',
    gap: 3,
    minWidth: 56,
  },
  smallActionLabel: {
    fontSize: 10,
    color: AKColors.textMuted,
  },
  progressSection: {
    gap: 6,
  },
  seekBarHit: {
    paddingVertical: 10,
    justifyContent: 'center',
  },
  seekBarBg: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    position: 'relative',
    justifyContent: 'center',
  },
  seekBarFill: {
    height: 3,
    borderRadius: 2,
    backgroundColor: AKColors.yellow,
  },
  seekThumb: {
    position: 'absolute',
    width: 11,
    height: 11,
    borderRadius: 6,
    marginLeft: -5.5,
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 3,
    elevation: 4,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  timeText: {
    fontFamily: AKFonts.mono,
    fontSize: 11,
    color: AKColors.textMuted,
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    paddingTop: 2,
  },
  sideControlBtn: {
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
    right: -6,
    top: -4,
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: AKColors.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  singleBadgeText: {
    color: AKColors.textInverse,
    fontSize: 9,
    fontWeight: '900',
  },
  transportBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playMainBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#EAB308',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#EAB308',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 8,
  },
});
