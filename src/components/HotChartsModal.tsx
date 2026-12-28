import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import {
  fetchMusicHotChart,
  MUSIC_HOT_CHARTS,
  MusicHotChartData,
  MusicHotChartId,
} from '@/services/discovery/hotCharts';
import { TrackMeta } from '@/types';
import { isEndfieldTheme, useTheme } from '@/theme/themes';

interface HotChartsModalProps {
  visible: boolean;
  initialChartId: MusicHotChartId;
  preloaded?: MusicHotChartData[];
  onClose: () => void;
  onPlayTrack: (track: TrackMeta, queue: TrackMeta[]) => void;
}

const MEDAL_COLORS = ['#F6C453', '#CBD5E1', '#E59866'];

export const HotChartsModal: React.FC<HotChartsModalProps> = ({
  visible,
  initialChartId,
  preloaded,
  onClose,
  onPlayTrack,
}) => {
  const theme = useTheme();
  const endfield = isEndfieldTheme(theme);

  const [activeId, setActiveId] = useState<MusicHotChartId>(initialChartId);
  const [chartMap, setChartMap] = useState<Partial<Record<MusicHotChartId, MusicHotChartData>>>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (visible) {
      setActiveId(initialChartId);
      if (preloaded && preloaded.length > 0) {
        const next: Partial<Record<MusicHotChartId, MusicHotChartData>> = {};
        for (const item of preloaded) {
          if (item.tracks.length > 0) next[item.def.id] = item;
        }
        setChartMap((prev) => ({ ...prev, ...next }));
      }
    }
  }, [visible, initialChartId, preloaded]);

  useEffect(() => {
    if (!visible) return;
    if (chartMap[activeId] && (chartMap[activeId]?.tracks.length ?? 0) > 0) return;
    let alive = true;
    setLoading(true);
    fetchMusicHotChart(activeId, { limit: 50 })
      .then((data) => {
        if (!alive) return;
        setChartMap((prev) => ({ ...prev, [activeId]: data }));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [visible, activeId, chartMap]);

  const activeDef =
    MUSIC_HOT_CHARTS.find((c) => c.id === activeId) ?? MUSIC_HOT_CHARTS[0];
  const activeData = chartMap[activeId];
  const tracks = activeData?.tracks ?? [];

  const handleRefresh = async () => {
    setLoading(true);
    try {
      const data = await fetchMusicHotChart(activeId, { forceRefresh: true, limit: 50 });
      setChartMap((prev) => ({ ...prev, [activeId]: data }));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.root, { backgroundColor: theme.bgBase }]}>
        {/* Top Bar */}
        <View style={[styles.topBar, { borderBottomColor: theme.border }]}>
          <Pressable onPress={onClose} style={styles.iconBtn} hitSlop={8}>
            <Ionicons name="chevron-down" size={24} color={theme.textPrimary} />
          </Pressable>
          <Text
            style={[
              styles.topTitle,
              { color: theme.textPrimary, fontFamily: theme.fontHeading },
            ]}
          >
            音乐实时热播榜
          </Text>
          <Pressable onPress={() => void handleRefresh()} style={styles.iconBtn} hitSlop={8}>
            <Ionicons name="refresh" size={20} color={theme.primary} />
          </Pressable>
        </View>

        {/* 5 Mainstream Chart Switcher Chips */}
        <View style={styles.tabsWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabsRow}
          >
            {MUSIC_HOT_CHARTS.map((chart) => {
              const active = chart.id === activeId;
              return (
                <Pressable
                  key={chart.id}
                  onPress={() => setActiveId(chart.id)}
                  style={[
                    styles.tabChip,
                    {
                      backgroundColor: active ? theme.primary : theme.surface,
                      borderColor: active ? theme.primary : theme.border,
                      borderRadius: endfield ? 0 : 999,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: active ? theme.textOnPrimary : theme.textSecondary,
                      fontSize: 13,
                      fontWeight: active ? '800' : '600',
                    }}
                  >
                    {chart.defaultTitle}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Active Chart Hero Banner */}
        <LinearGradient
          colors={activeDef.gradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[
            styles.heroBanner,
            { borderRadius: endfield ? 0 : Math.min(20, theme.radiusCard) },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.heroTitle, { fontFamily: theme.fontHeading }]}>
              {activeDef.defaultTitle}
            </Text>
            <Text style={styles.heroSub}>
              {activeDef.subtitle} · 共 {tracks.length} 首
            </Text>
          </View>
          <Pressable
            disabled={tracks.length === 0}
            onPress={() => {
              if (tracks.length > 0) {
                onPlayTrack(tracks[0], tracks);
                onClose();
              }
            }}
            style={[
              styles.playAllBtn,
              {
                backgroundColor: activeDef.accent,
                opacity: tracks.length === 0 ? 0.5 : 1,
                borderRadius: endfield ? 0 : 999,
              },
            ]}
          >
            <Ionicons name="play" size={15} color="#11131A" />
            <Text style={styles.playAllText}>播放全部</Text>
          </Pressable>
        </LinearGradient>

        {/* Top 50 Track List */}
        {loading && tracks.length === 0 ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.primary} />
            <Text style={{ color: theme.textSecondary, marginTop: 10 }}>
              正在加载「{activeDef.defaultTitle}」...
            </Text>
          </View>
        ) : (
          <FlatList
            data={tracks}
            keyExtractor={(item, idx) => `${activeId}_${item.id}_${idx}`}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            renderItem={({ item, index }) => (
              <Pressable
                onPress={() => {
                  onPlayTrack(item, tracks);
                  onClose();
                }}
                style={({ pressed }) => [
                  styles.trackRow,
                  {
                    backgroundColor: pressed ? theme.primarySoft : theme.surface,
                    borderColor: theme.border,
                    borderRadius: endfield ? 0 : 14,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.rankIndex,
                    {
                      color: MEDAL_COLORS[index] ?? theme.textMuted,
                      fontFamily: theme.fontMono,
                    },
                  ]}
                >
                  {index + 1}
                </Text>

                <View
                  style={[
                    styles.coverBox,
                    {
                      backgroundColor: theme.surfaceSoft,
                      borderRadius: endfield ? 0 : 10,
                    },
                  ]}
                >
                  {item.coverUrl ? (
                    <Image
                      source={{ uri: item.coverUrl }}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                    />
                  ) : (
                    <Ionicons name="musical-note" size={18} color={theme.primary} />
                  )}
                </View>

                <View style={{ flex: 1 }}>
                  <Text
                    style={[styles.trackTitle, { color: theme.textPrimary }]}
                    numberOfLines={1}
                  >
                    {item.title}
                  </Text>
                  <Text
                    style={[styles.trackArtist, { color: theme.textSecondary }]}
                    numberOfLines={1}
                  >
                    {item.artist}
                    {item.album ? ` · ${item.album}` : ''}
                  </Text>
                </View>

                <Ionicons name="play-circle" size={24} color={theme.primary} />
              </Pressable>
            )}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  tabsWrap: {
    paddingVertical: 10,
  },
  tabsRow: {
    paddingHorizontal: 16,
    gap: 8,
  },
  tabChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderWidth: 1,
  },
  heroBanner: {
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '900',
  },
  heroSub: {
    color: 'rgba(255,255,255,0.78)',
    fontSize: 12,
    marginTop: 4,
  },
  playAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  playAllText: {
    color: '#11131A',
    fontSize: 13,
    fontWeight: '800',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 28,
    gap: 8,
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderWidth: 1,
  },
  rankIndex: {
    width: 26,
    textAlign: 'center',
    fontSize: 14.5,
    fontWeight: '900',
  },
  coverBox: {
    width: 46,
    height: 46,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  trackArtist: {
    fontSize: 12,
    marginTop: 2,
  },
});
