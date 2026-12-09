import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { AKColors, AKFonts, AKSpacing } from '@/theme/tokens';
import {
  ChamferCard,
  GridBackdrop,
  HazardBar,
  SectionHeader,
  StatusDot,
  TacticalBadge,
  TacticalButton,
} from '@/theme/ArknightsComponents';
import { MascotView } from '@/mascot/MascotView';
import { generateDailyRecommendations } from '@/services/recommendation/recommendationEngine';

export const HomeScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const settings = useAppStore((s) => s.settings);
  const mascot = useAppStore((s) => s.mascot);
  const mascotBubbleVisible = useAppStore((s) => s.mascotBubbleVisible);
  const isPlaying = useAppStore((s) => s.isPlaying);
  const playlists = useAppStore((s) => s.playlists);
  const recommendations = useAppStore((s) => s.recommendations);
  const plugins = useAppStore((s) => s.plugins);
  const statusBanner = useAppStore((s) => s.statusBanner);

  const triggerMascot = useAppStore((s) => s.triggerMascot);
  const dismissMascotBubble = useAppStore((s) => s.dismissMascotBubble);
  const playTrack = useAppStore((s) => s.playTrack);
  const setRecommendations = useAppStore((s) => s.setRecommendations);
  const clearStatusBanner = useAppStore((s) => s.clearStatusBanner);

  const [loadingRec, setLoadingRec] = useState(false);

  const runRecommendations = async (forceRefresh = false, playlistId?: string) => {
    setLoadingRec(true);
    triggerMascot('recommend_compute');
    try {
      const items = await generateDailyRecommendations({
        lastFmApiKey: settings.lastFmApiKey,
        forceRefresh,
        playlistId,
        targetCount: 20,
      });
      setRecommendations(items);
      triggerMascot(
        'recommend_ready',
        `PRTS // 已为你匹配 ${items.length} 首可播推荐曲目。`
      );
    } catch {
      triggerMascot('network_timeout');
    } finally {
      setLoadingRec(false);
    }
  };

  useEffect(() => {
    if (recommendations.length === 0) {
      void runRecommendations(false);
    }
  }, []);

  const enabledPluginCount = plugins.filter((p) => p.record.enabled).length;

  return (
    <View style={styles.root}>
      <GridBackdrop />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Top PRTS Status Bar */}
        <View style={styles.topBar}>
          <View>
            <Text style={styles.brandSub}>罗德岛音频终端 · 纯本地单机</Text>
            <Text style={styles.brandTitle}>PRTS 音乐终端</Text>
          </View>
          <View style={styles.statusCluster}>
            <StatusDot active={enabledPluginCount > 0} color={AKColors.cyan} />
            <Text style={styles.statusMono}>
              音源 {enabledPluginCount} · 歌单 {playlists.length}
            </Text>
          </View>
        </View>

        <HazardBar height={5} color={AKColors.yellow} style={{ marginBottom: 12 }} />

        {statusBanner ? (
          <Pressable onPress={clearStatusBanner} style={styles.banner}>
            <Text style={styles.bannerText}>{statusBanner}</Text>
            <Ionicons name="close" size={16} color={AKColors.yellow} />
          </Pressable>
        ) : null}

        {/* Arknights Lobby Main Stage: Mascot (Left) + Tactical Command Cards (Right) */}
        <View style={styles.lobbyRow}>
          {settings.mascotVisible ? (
            <View style={styles.mascotCol}>
              <MascotView
                sprite={mascot.sprite}
                dialogue={mascot.dialogue}
                height={230}
                motionEnabled={settings.mascotMotionEnabled}
                isPlaying={isPlaying}
                showBubble={mascotBubbleVisible}
                onPat={() => triggerMascot('touch_pat')}
                onPoke={() => triggerMascot('touch_poke')}
                onDismissBubble={dismissMascotBubble}
              />
            </View>
          ) : null}

          <View style={styles.commandCol}>
            <ChamferCard
              accentColor={AKColors.yellow}
              backgroundColor={AKColors.bgPanel}
              onPress={() => {
                const tracks = recommendations
                  .map((r) => r.track)
                  .filter((t): t is NonNullable<typeof t> => Boolean(t));
                if (tracks.length > 0) {
                  void playTrack(tracks[0], tracks);
                } else {
                  void runRecommendations(true);
                }
              }}
            >
              <Text style={styles.cardCode}>每日信号</Text>
              <Text style={styles.cardTitle}>每日推荐</Text>
              <Text style={styles.cardMeta}>
                {recommendations.length} 首可播曲目 · 一键启播
              </Text>
            </ChamferCard>

            <ChamferCard
              accentColor={AKColors.cyan}
              backgroundColor={AKColors.bgPanel}
              onPress={() => {
                const tracks = recommendations
                  .map((r) => r.track)
                  .filter((t): t is NonNullable<typeof t> => Boolean(t));
                if (tracks.length > 0) {
                  const shuffled = [...tracks].sort(() => Math.random() - 0.5);
                  void playTrack(shuffled[0], shuffled);
                  triggerMascot('play_hum', '相似风格漫游电台已启动。');
                }
              }}
            >
              <Text style={styles.cardCode}>随心漫游</Text>
              <Text style={styles.cardTitle}>相似漫游</Text>
              <Text style={styles.cardMeta}>基于歌单画像流式随机</Text>
            </ChamferCard>

            <ChamferCard
              accentColor={AKColors.orange}
              backgroundColor={AKColors.bgPanel}
              onPress={() => navigation.navigate('ImportWizard')}
            >
              <Text style={styles.cardCode}>歌单迁移</Text>
              <Text style={styles.cardTitle}>导入 QQ / 酷狗歌单</Text>
              <Text style={styles.cardMeta}>链接解析 · 文本批量兜底</Text>
            </ChamferCard>
          </View>
        </View>

        {/* Per-Playlist Quick Recommendation Strip */}
        {playlists.length > 0 ? (
          <View style={styles.section}>
            <SectionHeader
              code="歌单驱动"
              title="按歌单生成相似推荐"
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.playlistChipRow}
            >
              {playlists.map((pl) => (
                <Pressable
                  key={pl.id}
                  style={styles.playlistChip}
                  onPress={() => void runRecommendations(true, pl.id)}
                >
                  <TacticalBadge
                    label={
                      pl.originPlatform === 'qq'
                        ? 'QQ'
                        : pl.originPlatform === 'kugou'
                          ? '酷狗'
                          : '本地'
                    }
                    tone={pl.originPlatform === 'local' ? 'neutral' : 'cyan'}
                  />
                  <Text style={styles.playlistChipTitle} numberOfLines={1}>
                    {pl.name}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}

        {/* Recommendation List */}
        <View style={styles.section}>
          <SectionHeader
            code="个性推荐"
            title="为你推荐"
            rightElement={
              <TacticalButton
                label={loadingRec ? '计算中...' : '换一批'}
                variant="outline"
                disabled={loadingRec}
                onPress={() => void runRecommendations(true)}
              />
            }
          />

          {loadingRec && recommendations.length === 0 ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator color={AKColors.cyan} />
              <Text style={styles.loadingText}>
                PRTS // 正在分析歌单画像并匹配可播免费音源...
              </Text>
            </View>
          ) : (
            recommendations.map((item, idx) => {
              const track = item.track;
              if (!track) return null;
              return (
                <Pressable
                  key={`${item.trackId}_${idx}`}
                  style={styles.recRow}
                  onPress={() => {
                    const all = recommendations
                      .map((r) => r.track)
                      .filter((t): t is NonNullable<typeof t> => Boolean(t));
                    void playTrack(track, all);
                  }}
                >
                  <Text style={styles.recIndex}>
                    {String(idx + 1).padStart(2, '0')}
                  </Text>
                  <View style={styles.recInfo}>
                    <Text style={styles.recTitle} numberOfLines={1}>
                      {track.title}
                    </Text>
                    <Text style={styles.recArtist} numberOfLines={1}>
                      {track.artist}
                    </Text>
                    <Text style={styles.recReason} numberOfLines={1}>
                      ▸ {item.reason}
                    </Text>
                  </View>
                  <TacticalBadge
                    label={track.pluginId.replace('builtin_', '').slice(0, 8).toUpperCase()}
                    tone="cyan"
                  />
                </Pressable>
              );
            })
          )}
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: AKColors.bgDeep,
  },
  scrollContent: {
    padding: AKSpacing.lg,
    paddingBottom: 110,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: 8,
  },
  brandSub: {
    fontFamily: AKFonts.mono,
    fontSize: 9,
    color: AKColors.cyanBright,
    letterSpacing: 1.4,
  },
  brandTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: AKColors.textPrimary,
    letterSpacing: 1.5,
  },
  statusCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: AKColors.bgPanel,
    borderWidth: 1,
    borderColor: AKColors.border,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  statusMono: {
    fontFamily: AKFonts.mono,
    fontSize: 10,
    color: AKColors.textSecondary,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: AKColors.yellowDim,
    borderWidth: 1,
    borderColor: AKColors.yellow,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 12,
  },
  bannerText: {
    color: AKColors.yellow,
    fontSize: 12,
    flex: 1,
  },
  lobbyRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    marginBottom: 20,
  },
  mascotCol: {
    flex: 1,
    alignItems: 'center',
  },
  commandCol: {
    flex: 1.15,
    gap: 10,
  },
  cardCode: {
    fontFamily: AKFonts.mono,
    fontSize: 9,
    color: AKColors.textMuted,
    letterSpacing: 1,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: AKColors.textPrimary,
    marginTop: 2,
  },
  cardMeta: {
    fontSize: 11,
    color: AKColors.textSecondary,
    marginTop: 3,
  },
  section: {
    marginBottom: 20,
  },
  playlistChipRow: {
    gap: 10,
    paddingVertical: 4,
  },
  playlistChip: {
    backgroundColor: AKColors.bgPanel,
    borderWidth: 1,
    borderColor: AKColors.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    width: 148,
    gap: 6,
  },
  playlistChipTitle: {
    color: AKColors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  loadingBox: {
    padding: 28,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: AKColors.border,
    backgroundColor: AKColors.bgPanel,
  },
  loadingText: {
    fontFamily: AKFonts.mono,
    fontSize: 11,
    color: AKColors.textSecondary,
    textAlign: 'center',
  },
  recRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
    paddingHorizontal: 10,
    backgroundColor: AKColors.bgPanel,
    borderWidth: 1,
    borderColor: AKColors.border,
    marginBottom: 8,
  },
  recIndex: {
    fontFamily: AKFonts.mono,
    fontSize: 13,
    fontWeight: '700',
    color: AKColors.cyan,
    width: 24,
  },
  recInfo: {
    flex: 1,
  },
  recTitle: {
    color: AKColors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  recArtist: {
    color: AKColors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  recReason: {
    fontFamily: AKFonts.mono,
    color: AKColors.yellow,
    fontSize: 10,
    marginTop: 3,
  },
});
