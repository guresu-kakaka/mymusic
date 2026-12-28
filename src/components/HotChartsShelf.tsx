import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { ScrollView as GHScrollView } from 'react-native-gesture-handler';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import {
  fetchAllMusicHotChartPreviews,
  MUSIC_HOT_CHARTS,
  MusicHotChartData,
  MusicHotChartId,
} from '@/services/discovery/hotCharts';
import { TrackMeta } from '@/types';
import { getCardShadow, isEndfieldTheme, useTheme } from '@/theme/themes';

interface HotChartsShelfProps {
  onOpenChartModal: (chartId: MusicHotChartId, preloaded?: MusicHotChartData[]) => void;
  onPlayTrack: (track: TrackMeta, queue: TrackMeta[]) => void;
  onLockParentPager?: (locked: boolean) => void;
  compactWidth?: boolean;
}

const RANK_MEDAL_COLORS = ['#F6C453', '#CBD5E1', '#E59866'];

/**
 * Horizontal swipeable Hot Music Charts shelf (华语 / 飙升 / 英语 / 日语 / 韩语).
 * Each card displays the chart header + Top 3 numbered songs (tap song to play immediately,
 * tap header or "Top 50 ›" to open the full 5-chart HotChartsModal).
 */
export const HotChartsShelf: React.FC<HotChartsShelfProps> = ({
  onOpenChartModal,
  onPlayTrack,
  onLockParentPager,
  compactWidth = false,
}) => {
  const theme = useTheme();
  const endfield = isEndfieldTheme(theme);
  const cardShadow = getCardShadow(theme);
  const { width: screenWidth } = useWindowDimensions();

  const [charts, setCharts] = useState<MusicHotChartData[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async (force = false) => {
    setLoading(true);
    try {
      const list = await fetchAllMusicHotChartPreviews(force);
      setCharts(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(false);
  }, []);

  const cardWidth = compactWidth
    ? 292
    : Math.round(Math.min(312, Math.max(256, screenWidth - 52)));

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <Pressable
          style={styles.headerTitleWrap}
          onPress={() => onOpenChartModal('chinese', charts)}
        >
          <View
            style={[
              styles.fireBadge,
              {
                backgroundColor: theme.primarySoft,
                borderRadius: endfield ? 0 : 8,
              },
            ]}
          >
            <Ionicons name="flame" size={14} color={theme.primary} />
          </View>
          <Text
            style={[
              styles.sectionTitle,
              { color: theme.textPrimary, fontFamily: theme.fontHeading },
            ]}
          >
            实时热播榜
          </Text>
          <Text style={[styles.sectionSub, { color: theme.textMuted }]}>
            华语 · 英语 · 日语 · 飙升
          </Text>
        </Pressable>

        <Pressable
          onPress={() => onOpenChartModal('chinese', charts)}
          style={styles.allBtn}
          hitSlop={8}
        >
          <Text style={[styles.allBtnText, { color: theme.primary }]}>
            全部榜单
          </Text>
          <Ionicons name="chevron-forward" size={14} color={theme.primary} />
        </Pressable>
      </View>

      {loading && charts.length === 0 ? (
        <View
          style={[
            styles.loadingRow,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: endfield ? 0 : Math.min(18, theme.radiusCard),
            },
          ]}
        >
          <ActivityIndicator size="small" color={theme.primary} />
          <Text style={{ color: theme.textSecondary, fontSize: 12.5 }}>
            正在拉取华语 / 英语 / 日语实时热播榜...
          </Text>
        </View>
      ) : (
        <GHScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.cardsRow}
          onTouchStart={() => onLockParentPager?.(true)}
          onScrollBeginDrag={() => onLockParentPager?.(true)}
          onScrollEndDrag={() => onLockParentPager?.(false)}
          onMomentumScrollEnd={() => onLockParentPager?.(false)}
          onTouchCancel={() => onLockParentPager?.(false)}
        >
          {(charts.length > 0
            ? charts
            : MUSIC_HOT_CHARTS.map((def) => ({
                def,
                tracks: [] as TrackMeta[],
                updatedAt: 0,
                source: 'netease' as const,
              }))
          ).map((chart) => {
            const top3 = chart.tracks.slice(0, 3);
            return (
              <View
                key={chart.def.id}
                style={[
                  styles.chartCard,
                  {
                    width: cardWidth,
                    borderColor: theme.border,
                    borderRadius: endfield ? 0 : Math.min(20, theme.radiusCard),
                    backgroundColor: theme.surface,
                  },
                  cardShadow,
                ]}
              >
                {/* Chart Gradient Banner Header */}
                <Pressable onPress={() => onOpenChartModal(chart.def.id, charts)}>
                  <LinearGradient
                    colors={chart.def.gradient}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.cardBanner}
                  >
                    <View style={{ flex: 1 }}>
                      <View style={styles.bannerTitleRow}>
                        <Text
                          style={[
                            styles.bannerTitle,
                            { fontFamily: theme.fontHeading },
                          ]}
                          numberOfLines={1}
                        >
                          {chart.def.defaultTitle}
                        </Text>
                        <View
                          style={[
                            styles.badgePill,
                            { backgroundColor: `${chart.def.accent}33` },
                          ]}
                        >
                          <Text
                            style={[
                              styles.badgeText,
                              { color: chart.def.accent },
                            ]}
                          >
                            {chart.def.badge}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.bannerSub} numberOfLines={1}>
                        {chart.def.subtitle}
                      </Text>
                    </View>

                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        if (chart.tracks.length > 0) {
                          onPlayTrack(chart.tracks[0], chart.tracks);
                        } else {
                          onOpenChartModal(chart.def.id, charts);
                        }
                      }}
                      style={[
                        styles.bannerPlayBtn,
                        { backgroundColor: chart.def.accent },
                      ]}
                    >
                      <Ionicons
                        name="play"
                        size={14}
                        color="#11131A"
                        style={{ marginLeft: 1.5 }}
                      />
                    </Pressable>
                  </LinearGradient>
                </Pressable>

                {/* Top 3 Ranked Preview Tracks */}
                <View style={styles.top3Wrap}>
                  {top3.length === 0 ? (
                    <Text
                      style={{
                        fontSize: 12,
                        color: theme.textMuted,
                        paddingVertical: 18,
                        textAlign: 'center',
                      }}
                    >
                      点击进入查看实时榜单
                    </Text>
                  ) : (
                    top3.map((track, idx) => (
                      <Pressable
                        key={`${chart.def.id}_${track.id}_${idx}`}
                        onPress={() => onPlayTrack(track, chart.tracks)}
                        style={({ pressed }) => [
                          styles.rankRow,
                          idx > 0 && {
                            borderTopWidth: StyleSheet.hairlineWidth,
                            borderTopColor: theme.border,
                          },
                          pressed && { backgroundColor: theme.primarySoft },
                        ]}
                      >
                        <Text
                          style={[
                            styles.rankNum,
                            {
                              color: RANK_MEDAL_COLORS[idx] ?? theme.textMuted,
                              fontFamily: theme.fontMono,
                            },
                          ]}
                        >
                          {idx + 1}
                        </Text>

                        <View
                          style={[
                            styles.thumb,
                            {
                              backgroundColor: theme.surfaceSoft,
                              borderRadius: endfield ? 0 : 8,
                            },
                          ]}
                        >
                          {track.coverUrl ? (
                            <Image
                              source={{ uri: track.coverUrl }}
                              style={StyleSheet.absoluteFill}
                              contentFit="cover"
                            />
                          ) : (
                            <Ionicons
                              name="musical-note"
                              size={14}
                              color={theme.primary}
                            />
                          )}
                        </View>

                        <View style={{ flex: 1 }}>
                          <Text
                            style={[styles.songTitle, { color: theme.textPrimary }]}
                            numberOfLines={1}
                          >
                            {track.title}
                          </Text>
                          <Text
                            style={[styles.songArtist, { color: theme.textSecondary }]}
                            numberOfLines={1}
                          >
                            {track.artist}
                          </Text>
                        </View>

                        <Ionicons
                          name="play-circle-outline"
                          size={19}
                          color={theme.textMuted}
                        />
                      </Pressable>
                    ))
                  )}

                  <Pressable
                    onPress={() => onOpenChartModal(chart.def.id, charts)}
                    style={[
                      styles.cardFooter,
                      { borderTopColor: theme.border },
                    ]}
                  >
                    <Text style={[styles.footerText, { color: theme.primary }]}>
                      查看完整 Top {Math.max(30, chart.tracks.length)}
                    </Text>
                    <Ionicons
                      name="chevron-forward"
                      size={13}
                      color={theme.primary}
                    />
                  </Pressable>
                </View>
              </View>
            );
          })}
        </GHScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  section: {
    marginBottom: 16,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  fireBadge: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  sectionSub: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  allBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  allBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 22,
    borderWidth: 1,
  },
  cardsRow: {
    gap: 12,
    paddingRight: 16,
  },
  chartCard: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  cardBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  bannerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bannerTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
  },
  badgePill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  bannerSub: {
    color: 'rgba(255,255,255,0.74)',
    fontSize: 11,
    marginTop: 2,
  },
  bannerPlayBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  top3Wrap: {
    paddingHorizontal: 10,
  },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 8,
  },
  rankNum: {
    width: 18,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '900',
  },
  thumb: {
    width: 40,
    height: 40,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  songTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  songArtist: {
    fontSize: 11,
    marginTop: 1.5,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
