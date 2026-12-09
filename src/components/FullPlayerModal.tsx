import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { RepeatMode } from '@/types';
import { AKColors, AKFonts, formatDurationMs } from '@/theme/tokens';
import {
  GridBackdrop,
  HazardBar,
} from '@/theme/ArknightsComponents';
import { MascotView } from '@/mascot/MascotView';
import { findActiveLyricIndex } from '@/services/player/lrcParser';

function formatSourceDisplay(pluginId: string): string {
  if (pluginId === 'builtin_mscd') return 'MSCD 音源';
  if (pluginId === 'builtin_jamendo') return 'Jamendo';
  if (pluginId === 'builtin_internet_archive') return 'Archive';
  if (pluginId.startsWith('lx_fish')) return 'Fish 音源';
  if (pluginId.startsWith('lx_')) return '洛雪音源';
  return pluginId.replace('builtin_', '');
}

type PlayerViewMode = 'cover' | 'lyrics' | 'mascot';

export const FullPlayerModal: React.FC = () => {
  const visible = useAppStore((s) => s.playerModalVisible);
  const setVisible = useAppStore((s) => s.setPlayerModalVisible);
  const currentTrack = useAppStore((s) => s.currentTrack);
  const queue = useAppStore((s) => s.queue);
  const queueIndex = useAppStore((s) => s.queueIndex);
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
  const setRepeatMode = useAppStore((s) => s.setRepeatMode);
  const toggleDesktopLyrics = useAppStore((s) => s.toggleDesktopLyrics);
  const toggleDesktopLyricsLock = useAppStore((s) => s.toggleDesktopLyricsLock);
  const toggleFavoriteCurrent = useAppStore((s) => s.toggleFavoriteCurrent);
  const downloadCurrentTrack = useAppStore((s) => s.downloadCurrentTrack);
  const playTrack = useAppStore((s) => s.playTrack);
  const removeFromQueue = useAppStore((s) => s.removeFromQueue);
  const moveQueueItem = useAppStore((s) => s.moveQueueItem);
  const triggerMascot = useAppStore((s) => s.triggerMascot);

  const [viewMode, setViewMode] = useState<PlayerViewMode>('cover');
  const [queueVisible, setQueueVisible] = useState(false);

  const activeLyricIndex = useMemo(
    () => findActiveLyricIndex(lyrics, positionMs),
    [lyrics, positionMs]
  );

  if (!currentTrack) return null;

  const progress =
    durationMs > 0 ? Math.min(1, Math.max(0, positionMs / durationMs)) : 0;

  const companionSprite = isPlaying
    ? mascot.sprite === 'hum' || mascot.sprite === 'redhot'
      ? mascot.sprite
      : 'listening'
    : 'idle';

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={() => setVisible(false)}
    >
      <SafeAreaView style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
        <LinearGradient
          colors={[`${accentColor}26`, AKColors.bgDeep, AKColors.bgDeep]}
          style={StyleSheet.absoluteFill}
        />
        <GridBackdrop />

        {/* Header */}
        <View style={styles.header}>
          <Pressable onPress={() => setVisible(false)} style={styles.headerBtn}>
            <Ionicons name="chevron-down" size={24} color={AKColors.textPrimary} />
          </Pressable>
          <View style={styles.headerCenter}>
            <Text style={styles.headerCode}>正在播放</Text>
            <Text style={styles.headerSource} numberOfLines={1}>
              音源：{formatSourceDisplay(currentTrack.pluginId)}
              {currentTrack.cachedPath ? ' · 已离线缓存' : ''}
            </Text>
          </View>
          <Pressable
            onPress={() => setQueueVisible((v) => !v)}
            style={styles.headerBtn}
          >
            <Ionicons name="list" size={22} color={AKColors.cyan} />
          </Pressable>
        </View>

        <HazardBar height={4} color={accentColor || AKColors.cyan} />

        {/* 3-Mode Tactical Switcher */}
        <View style={styles.modeTabs}>
          {(
            [
              { key: 'cover', label: '封面' },
              { key: 'lyrics', label: '歌词' },
              { key: 'mascot', label: '陪听' },
            ] as const
          ).map((tab) => {
            const active = viewMode === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setViewMode(tab.key)}
                style={[styles.modeTab, active && styles.modeTabActive]}
              >
                <Text
                  style={[styles.modeTabText, active && styles.modeTabTextActive]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Center Stage */}
        <View style={styles.stage}>
          {viewMode === 'cover' ? (
            <View style={styles.coverStage}>
              <View style={[styles.coverFrame, { borderColor: accentColor }]}>
                {currentTrack.coverUrl ? (
                  <Image
                    source={{ uri: currentTrack.coverUrl }}
                    style={styles.coverImage}
                    contentFit="cover"
                  />
                ) : (
                  <Ionicons name="disc-outline" size={88} color={AKColors.cyan} />
                )}
              </View>
              <View style={styles.metaBlock}>
                <Text style={styles.trackTitle} numberOfLines={2}>
                  {currentTrack.title}
                </Text>
                <Text style={styles.trackArtist} numberOfLines={1}>
                  {currentTrack.artist}
                  {currentTrack.album ? `  //  ${currentTrack.album}` : ''}
                </Text>
              </View>
            </View>
          ) : viewMode === 'lyrics' ? (
            <View style={styles.lyricsStage}>
              {lyrics.length === 0 ? (
                <View style={styles.emptyLyrics}>
                  <Text style={styles.emptyLyricsCode}>暂无同步歌词</Text>
                  <Text style={styles.emptyLyricsSub}>
                    当前音源未提供同步歌词，可切换其他音源插件获取。
                  </Text>
                </View>
              ) : (
                <FlatList
                  data={lyrics}
                  keyExtractor={(item, idx) => `${item.timeMs}_${idx}`}
                  contentContainerStyle={styles.lyricsList}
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
                            isActive && {
                              color: AKColors.yellow,
                              fontWeight: '800',
                              fontSize: 17,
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
          ) : (
            <View style={styles.mascotStage}>
              <MascotView
                sprite={companionSprite}
                dialogue={
                  isPlaying
                    ? `♪ 正在陪你聆听《${currentTrack.title}》`
                    : 'PRTS // 暂停中，点击播放继续陪听。'
                }
                height={270}
                motionEnabled={motionEnabled}
                isPlaying={isPlaying}
                onPat={() => triggerMascot('touch_pat')}
                onPoke={() => triggerMascot('play_hum')}
              />
            </View>
          )}
        </View>

        {/* Controls Footer */}
        <View style={styles.controls}>
          {/* Playback Mode Selector: Sequential / Single / True Random */}
          <View style={styles.playModeBar}>
            {(
              [
                { mode: 'queue' as RepeatMode, label: '顺序播放', icon: 'repeat-outline' as const },
                { mode: 'track' as RepeatMode, label: '单曲播放', icon: 'sync-outline' as const },
                { mode: 'shuffle' as RepeatMode, label: '随机播放', icon: 'shuffle-outline' as const },
              ]
            ).map((opt) => {
              const active =
                repeatMode === opt.mode ||
                (repeatMode === 'off' && opt.mode === 'queue');
              return (
                <Pressable
                  key={opt.mode}
                  onPress={() => {
                    void setRepeatMode(opt.mode);
                    triggerMascot(
                      'play_hum',
                      `已切换为「${opt.label}${opt.mode === 'shuffle' ? '（真随机）' : ''}」`
                    );
                  }}
                  style={[
                    styles.playModePill,
                    active && styles.playModePillActive,
                  ]}
                >
                  <Ionicons
                    name={opt.icon}
                    size={14}
                    color={active ? AKColors.yellow : AKColors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.playModeText,
                      active && styles.playModeTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Action Strip */}
          <View style={styles.actionRow}>
            <Pressable
              onPress={() => void toggleFavoriteCurrent()}
              style={styles.smallAction}
            >
              <Ionicons
                name={currentTrack.isFavorite ? 'heart' : 'heart-outline'}
                size={22}
                color={currentTrack.isFavorite ? AKColors.danger : AKColors.textSecondary}
              />
              <Text style={styles.smallActionLabel}>
                {currentTrack.isFavorite ? '已收藏' : '收藏'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => void downloadCurrentTrack()}
              style={styles.smallAction}
            >
              <Ionicons
                name={currentTrack.cachedPath ? 'cloud-done' : 'cloud-download-outline'}
                size={22}
                color={currentTrack.cachedPath ? AKColors.success : AKColors.textSecondary}
              />
              <Text style={styles.smallActionLabel}>
                {currentTrack.cachedPath ? '已缓存' : '缓存'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => void toggleDesktopLyrics()}
              style={styles.smallAction}
            >
              <Ionicons
                name={desktopLyricsEnabled ? 'chatbox-ellipses' : 'chatbox-ellipses-outline'}
                size={22}
                color={desktopLyricsEnabled ? AKColors.cyan : AKColors.textSecondary}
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
              >
                <Ionicons
                  name={desktopLyricsLocked ? 'lock-closed' : 'lock-open-outline'}
                  size={20}
                  color={desktopLyricsLocked ? AKColors.yellow : AKColors.textSecondary}
                />
                <Text style={styles.smallActionLabel}>
                  {desktopLyricsLocked ? '解锁桌词' : '锁定桌词'}
                </Text>
              </Pressable>
            ) : null}
          </View>

          {/* Progress Bar with Tap-to-Seek */}
          <View style={styles.progressSection}>
            <Pressable
              style={styles.seekBarHit}
              onPress={(e) => {
                if (durationMs <= 0) return;
                const ratio = Math.min(1, Math.max(0, e.nativeEvent.locationX / 320));
                void seekToMs(ratio * durationMs);
              }}
            >
              <View style={styles.seekBarBg}>
                <View
                  style={[
                    styles.seekBarFill,
                    {
                      width: `${progress * 100}%`,
                      backgroundColor: AKColors.yellow,
                    },
                  ]}
                />
              </View>
            </Pressable>
            <View style={styles.timeRow}>
              <Text style={styles.timeText}>{formatDurationMs(positionMs)}</Text>
              <Text style={styles.timeText}>
                {String(queueIndex + 1).padStart(2, '0')} /{' '}
                {String(queue.length).padStart(2, '0')}
              </Text>
              <Text style={styles.timeText}>{formatDurationMs(durationMs)}</Text>
            </View>
          </View>

          {/* Transport Buttons */}
          <View style={styles.transportRow}>
            <Pressable
              onPress={() => void playPrevious()}
              style={styles.transportBtn}
            >
              <Ionicons
                name="play-skip-back"
                size={28}
                color={AKColors.textPrimary}
              />
            </Pressable>

            <Pressable
              onPress={() => void togglePlayPause()}
              style={styles.playMainBtn}
            >
              <Ionicons
                name={isPlaying ? 'pause' : 'play'}
                size={34}
                color={AKColors.textInverse}
              />
            </Pressable>

            <Pressable
              onPress={() => void playNext(true)}
              style={styles.transportBtn}
            >
              <Ionicons
                name="play-skip-forward"
                size={28}
                color={AKColors.textPrimary}
              />
            </Pressable>
          </View>
        </View>

        {/* Queue Drawer Overlay */}
        {queueVisible ? (
          <View style={styles.queueOverlay}>
            <View style={styles.queueSheet}>
              <View style={styles.queueHeader}>
                <Text style={styles.queueTitle}>
                  播放队列 · 共 {queue.length} 首
                </Text>
                <Pressable onPress={() => setQueueVisible(false)}>
                  <Ionicons name="close" size={22} color={AKColors.textPrimary} />
                </Pressable>
              </View>

              <FlatList
                data={queue}
                keyExtractor={(item, i) => `${item.id}_${i}`}
                renderItem={({ item, index }) => {
                  const active = index === queueIndex;
                  return (
                    <View
                      style={[
                        styles.queueRow,
                        active && styles.queueRowActive,
                      ]}
                    >
                      <Pressable
                        style={{ flex: 1 }}
                        onPress={() => void playTrack(item)}
                      >
                        <Text
                          style={[
                            styles.queueItemTitle,
                            active && { color: AKColors.yellow },
                          ]}
                          numberOfLines={1}
                        >
                          {String(index + 1).padStart(2, '0')}  {item.title}
                        </Text>
                        <Text style={styles.queueItemArtist} numberOfLines={1}>
                          {item.artist}
                        </Text>
                      </Pressable>
                      <View style={styles.queueActions}>
                        <Pressable
                          onPress={() => moveQueueItem(index, index - 1)}
                          style={styles.queueIconBtn}
                        >
                          <Ionicons
                            name="arrow-up"
                            size={16}
                            color={AKColors.textSecondary}
                          />
                        </Pressable>
                        <Pressable
                          onPress={() => moveQueueItem(index, index + 1)}
                          style={styles.queueIconBtn}
                        >
                          <Ionicons
                            name="arrow-down"
                            size={16}
                            color={AKColors.textSecondary}
                          />
                        </Pressable>
                        <Pressable
                          onPress={() => removeFromQueue(index)}
                          style={styles.queueIconBtn}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={16}
                            color={AKColors.danger}
                          />
                        </Pressable>
                      </View>
                    </View>
                  );
                }}
              />
            </View>
          </View>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: AKColors.bgDeep,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  headerBtn: {
    padding: 6,
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
  },
  headerCode: {
    fontFamily: AKFonts.mono,
    fontSize: 10,
    color: AKColors.cyanBright,
    letterSpacing: 1.2,
  },
  headerSource: {
    fontFamily: AKFonts.mono,
    fontSize: 10,
    color: AKColors.textMuted,
    marginTop: 2,
  },
  modeTabs: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 8,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: AKColors.border,
    backgroundColor: AKColors.bgPanel,
    alignItems: 'center',
  },
  modeTabActive: {
    borderColor: AKColors.cyan,
    backgroundColor: AKColors.cyanDim,
  },
  modeTabText: {
    fontFamily: AKFonts.mono,
    fontSize: 10,
    color: AKColors.textSecondary,
    fontWeight: '700',
  },
  modeTabTextActive: {
    color: AKColors.cyanBright,
  },
  stage: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  coverStage: {
    alignItems: 'center',
  },
  coverFrame: {
    width: 248,
    height: 248,
    backgroundColor: AKColors.bgSurface,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  metaBlock: {
    marginTop: 22,
    alignItems: 'center',
  },
  trackTitle: {
    color: AKColors.textPrimary,
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  trackArtist: {
    color: AKColors.textSecondary,
    fontSize: 13,
    marginTop: 6,
    fontFamily: AKFonts.mono,
  },
  lyricsStage: {
    flex: 1,
    paddingVertical: 16,
  },
  lyricsList: {
    paddingVertical: 32,
  },
  lyricRow: {
    paddingVertical: 9,
    alignItems: 'center',
  },
  lyricText: {
    color: AKColors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 22,
  },
  emptyLyrics: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyLyricsCode: {
    fontFamily: AKFonts.mono,
    color: AKColors.cyan,
    fontSize: 14,
    letterSpacing: 1.5,
  },
  emptyLyricsSub: {
    color: AKColors.textMuted,
    fontSize: 12,
    marginTop: 8,
    textAlign: 'center',
  },
  mascotStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controls: {
    paddingHorizontal: 20,
    paddingBottom: 20,
    gap: 12,
  },
  playModeBar: {
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
  },
  playModePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 7,
    backgroundColor: AKColors.bgPanel,
    borderWidth: 1,
    borderColor: AKColors.borderStrong,
  },
  playModePillActive: {
    borderColor: AKColors.yellow,
    backgroundColor: AKColors.yellowDim,
  },
  playModeText: {
    fontSize: 12,
    color: AKColors.textSecondary,
    fontWeight: '600',
  },
  playModeTextActive: {
    color: AKColors.yellow,
    fontWeight: '800',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  smallAction: {
    alignItems: 'center',
    gap: 3,
  },
  smallActionLabel: {
    fontFamily: AKFonts.mono,
    fontSize: 9,
    color: AKColors.textMuted,
  },
  progressSection: {
    gap: 6,
  },
  seekBarHit: {
    paddingVertical: 8,
  },
  seekBarBg: {
    height: 4,
    backgroundColor: AKColors.bgElevated,
    overflow: 'hidden',
  },
  seekBarFill: {
    height: 4,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  timeText: {
    fontFamily: AKFonts.mono,
    fontSize: 11,
    color: AKColors.textSecondary,
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 36,
  },
  transportBtn: {
    padding: 10,
    borderWidth: 1,
    borderColor: AKColors.border,
    backgroundColor: AKColors.bgPanel,
  },
  playMainBtn: {
    width: 64,
    height: 64,
    backgroundColor: AKColors.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  queueOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },
  queueSheet: {
    height: '62%',
    backgroundColor: AKColors.bgPanel,
    borderTopWidth: 2,
    borderTopColor: AKColors.cyan,
    padding: 16,
  },
  queueHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  queueTitle: {
    fontFamily: AKFonts.mono,
    color: AKColors.cyanBright,
    fontSize: 12,
    fontWeight: '700',
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: AKColors.border,
  },
  queueRowActive: {
    backgroundColor: AKColors.cyanDim,
    paddingHorizontal: 8,
  },
  queueItemTitle: {
    color: AKColors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  queueItemArtist: {
    color: AKColors.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  queueActions: {
    flexDirection: 'row',
    gap: 6,
  },
  queueIconBtn: {
    padding: 6,
  },
});
