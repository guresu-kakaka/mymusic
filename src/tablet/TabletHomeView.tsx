import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import {
  DISCOVERY_CATEGORIES,
  DiscoveryCategoryId,
  fetchDiscoveryPage,
} from '@/services/discovery/discoveryFeed';
import { DEFAULT_PODCAST_FEEDS } from '@/services/podcast/podcastCatalog';
import { TrackMeta } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { getCardShadow, isEndfieldTheme, useTheme } from '@/theme/themes';
import { useI18n } from '@/i18n';
import { ForYouSwipeModal } from '@/components/ForYouSwipeModal';
import {
  RecommendCollectionData,
  RecommendListModal,
} from '@/components/RecommendListModal';
import { HotChartsShelf } from '@/components/HotChartsShelf';
import { HotChartsModal } from '@/components/HotChartsModal';
import {
  MusicHotChartData,
  MusicHotChartId,
} from '@/services/discovery/hotCharts';

interface TabletHomeViewProps {
  onGoPodcasts: () => void;
}

export const TabletHomeView: React.FC<TabletHomeViewProps> = ({
  onGoPodcasts,
}) => {
  const theme = useTheme();
  const { t, categoryLabel } = useI18n();
  const cardShadow = getCardShadow(theme);
  const endfield = isEndfieldTheme(theme);
  const playTrack = useAppStore((s) => s.playTrack);
  const setPlayerModalVisible = useAppStore((s) => s.setPlayerModalVisible);

  const [categoryId, setCategoryId] = useState<DiscoveryCategoryId>('recommend');
  const [tracks, setTracks] = useState<TrackMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [seedOffset, setSeedOffset] = useState(0);

  const [forYouVisible, setForYouVisible] = useState(false);
  const [collectionVisible, setCollectionVisible] = useState(false);
  const [collectionLoading, setCollectionLoading] = useState(false);
  const [activeCollection, setActiveCollection] =
    useState<RecommendCollectionData | null>(null);
  const [hotChartVisible, setHotChartVisible] = useState(false);
  const [hotChartId, setHotChartId] = useState<MusicHotChartId>('chinese');
  const [hotChartPreloaded, setHotChartPreloaded] = useState<MusicHotChartData[]>([]);

  const loadFeed = useCallback(
    async (cat: DiscoveryCategoryId, seed: number, isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await fetchDiscoveryPage({
          categoryId: cat,
          page: 0,
          seedOffset: seed,
          seenTrackKeys: new Set(),
        });
        const res2 = await fetchDiscoveryPage({
          categoryId: cat,
          page: 1,
          seedOffset: seed + 1,
          seenTrackKeys: new Set(
            res.tracks.map((t) => `${t.title.toLowerCase()}|${t.artist.toLowerCase()}`)
          ),
        });
        setTracks([...res.tracks, ...res2.tracks]);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadFeed(categoryId, seedOffset, false);
  }, [categoryId, seedOffset, loadFeed]);

  const handlePlay = (track: TrackMeta) => {
    void playTrack(track, tracks.length > 0 ? tracks : [track]);
  };

  const openCollection = async (
    kind: 'daily30' | 'artist_drift' | 'new_releases'
  ) => {
    const meta = {
      daily30: {
        title: t('home.daily30Title'),
        subtitle: t('home.daily30Sub'),
        badge: 'DAILY 30',
        cats: ['recommend', 'chinese', 'western'] as DiscoveryCategoryId[],
      },
      artist_drift: {
        title: t('home.artistDriftTitle'),
        subtitle: t('home.artistDriftSub'),
        badge: 'ARTIST DRIFT',
        cats: ['chinese', 'japanese', 'western'] as DiscoveryCategoryId[],
      },
      new_releases: {
        title: t('home.newReleasesTitle'),
        subtitle: t('home.newReleasesSub'),
        badge: 'NEW RELEASES',
        cats: ['recommend', 'anime', 'japanese'] as DiscoveryCategoryId[],
      },
    }[kind];

    setActiveCollection({
      id: kind,
      title: meta.title,
      subtitle: meta.subtitle,
      badge: meta.badge,
      coverUrl: tracks[0]?.coverUrl,
      tracks: tracks.slice(0, 24),
    });
    setCollectionVisible(true);
    setCollectionLoading(true);
    try {
      const seen = new Set<string>();
      const merged: TrackMeta[] = [];
      for (const t of tracks) {
        const k = `${t.title.toLowerCase()}|${t.artist.toLowerCase()}`;
        if (!seen.has(k)) {
          seen.add(k);
          merged.push(t);
        }
      }
      for (let i = 0; i < meta.cats.length && merged.length < 30; i++) {
        const res = await fetchDiscoveryPage({
          categoryId: meta.cats[i],
          page: i,
          seedOffset: seedOffset + i + 2,
          seenTrackKeys: new Set(seen),
        });
        for (const t of res.tracks) {
          const k = `${t.title.toLowerCase()}|${t.artist.toLowerCase()}`;
          if (!seen.has(k)) {
            seen.add(k);
            merged.push(t);
          }
        }
      }
      setActiveCollection({
        id: kind,
        title: meta.title,
        subtitle: meta.subtitle,
        badge: meta.badge,
        coverUrl: merged[0]?.coverUrl,
        tracks: merged.slice(0, 30),
      });
    } finally {
      setCollectionLoading(false);
    }
  };

  const heroTrack = tracks[0];
  const hero2 = tracks[1];
  const quickHot = tracks.slice(0, 4);
  const gridTracks = tracks.slice(0, 18);

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => setSeedOffset((s) => s + 1)}
          tintColor={theme.primary}
          colors={[theme.primary]}
        />
      }
    >
      {/* Category Pills + Refresh */}
      <View style={styles.catRow}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          {DISCOVERY_CATEGORIES.map((cat) => {
            const active = cat.id === categoryId;
            return (
              <Pressable
                key={cat.id}
                onPress={() => setCategoryId(cat.id)}
                style={[
                  styles.catPill,
                  {
                    backgroundColor: active ? theme.primary : theme.surface,
                    borderColor: active ? theme.primary : theme.border,
                    borderRadius: endfield ? 0 : 999,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.catText,
                    {
                      color: active ? theme.textOnPrimary : theme.textSecondary,
                      fontWeight: active ? '800' : '600',
                    },
                  ]}
                >
                  {categoryLabel(cat.id)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <Pressable
          onPress={() => setSeedOffset((s) => s + 1)}
          style={[
            styles.refreshBtn,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: endfield ? 0 : 999,
            },
          ]}
        >
          <Ionicons name="refresh" size={14} color={theme.primary} />
          <Text style={[styles.refreshText, { color: theme.textSecondary }]}>
            {t('common.refresh')}
          </Text>
        </Pressable>
      </View>

      {loading && tracks.length === 0 ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text style={[styles.loadingText, { color: theme.textSecondary }]}>
            {t('home.loadingTablet')}
          </Text>
        </View>
      ) : (
        <>
          {/* Top Feature Row (Image 1 inspired: Hero + Quick Podcast Widget + Daily 30) */}
          <View style={styles.topFeatureRow}>
            {/* Left Hero: For You */}
            <Pressable
              onPress={() => setForYouVisible(true)}
              style={[
                styles.heroCard,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                  borderRadius: endfield ? 0 : 18,
                },
                cardShadow,
              ]}
            >
              {heroTrack?.coverUrl ? (
                <Image
                  source={{ uri: heroTrack.coverUrl }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                />
              ) : null}
              <LinearGradient
                colors={['rgba(10,12,18,0.18)', 'rgba(10,12,18,0.84)']}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.heroBadge}>
                <Text style={styles.heroBadgeText}>{t('tablet.forYouBadge')}</Text>
              </View>
              <View style={styles.heroBottom}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.heroTitle} numberOfLines={1}>
                    {t('home.heroTodayTitle')}
                  </Text>
                  <Text style={styles.heroSub} numberOfLines={1}>
                    {heroTrack
                      ? `${heroTrack.title} - ${heroTrack.artist}`
                      : t('home.heroTodayFallback')}
                  </Text>
                </View>
                <View
                  style={[
                    styles.heroPlayCircle,
                    { backgroundColor: theme.primary },
                  ]}
                >
                  <Ionicons name="play" size={18} color={theme.textOnPrimary} />
                </View>
              </View>
            </Pressable>

            {/* Right Column: Daily 30 / Artist Drift + Quick Podcast Strip */}
            <View style={styles.topFeatureRight}>
              <View style={styles.miniHeroRow}>
                <Pressable
                  onPress={() => void openCollection('daily30')}
                  style={[
                    styles.miniHeroCard,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                      borderRadius: endfield ? 0 : 16,
                    },
                    cardShadow,
                  ]}
                >
                  {hero2?.coverUrl ? (
                    <Image
                      source={{ uri: hero2.coverUrl }}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                    />
                  ) : null}
                  <LinearGradient
                    colors={['rgba(12,14,20,0.35)', 'rgba(12,14,20,0.86)']}
                    style={StyleSheet.absoluteFill}
                  />
                  <Text style={styles.miniHeroTitle}>Daily 30</Text>
                  <Text style={styles.miniHeroSub}>{t('home.daily30Short')}</Text>
                </Pressable>

                <Pressable
                  onPress={() => void openCollection('artist_drift')}
                  style={[
                    styles.miniHeroCard,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                      borderRadius: endfield ? 0 : 16,
                    },
                    cardShadow,
                  ]}
                >
                  <LinearGradient
                    colors={theme.primaryGradient}
                    style={[StyleSheet.absoluteFill, { opacity: 0.28 }]}
                  />
                  <Text
                    style={[styles.miniHeroTitle, { color: theme.textPrimary }]}
                  >
                    {t('home.artistDriftTitle')}
                  </Text>
                  <Text
                    style={[styles.miniHeroSub, { color: theme.textSecondary }]}
                  >
                    {t('home.artistDriftShort')}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => void openCollection('new_releases')}
                  style={[
                    styles.miniHeroCard,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                      borderRadius: endfield ? 0 : 16,
                    },
                    cardShadow,
                  ]}
                >
                  <LinearGradient
                    colors={[theme.secondary, theme.primary]}
                    style={[StyleSheet.absoluteFill, { opacity: 0.24 }]}
                  />
                  <Text
                    style={[styles.miniHeroTitle, { color: theme.textPrimary }]}
                  >
                    {t('home.newReleasesTitle')}
                  </Text>
                  <Text
                    style={[styles.miniHeroSub, { color: theme.textSecondary }]}
                  >
                    {t('home.newReleasesShort')}
                  </Text>
                </Pressable>
              </View>

              {/* Quick Podcast Strip (Image 1 inspired) */}
              <Pressable
                onPress={onGoPodcasts}
                style={[
                  styles.podcastStripCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                    borderRadius: endfield ? 0 : 16,
                  },
                  cardShadow,
                ]}
              >
                <View style={styles.stripHeader}>
                  <Text
                    style={[
                      styles.stripTitle,
                      { color: theme.textPrimary, fontFamily: theme.fontHeading },
                    ]}
                  >
                    {t('home.podcastQuickTitle')}
                  </Text>
                  <Text style={[styles.stripLink, { color: theme.primary }]}>
                    {t('home.viewAll')}
                  </Text>
                </View>
                <View style={styles.podMiniRow}>
                  {DEFAULT_PODCAST_FEEDS.slice(0, 4).map((p) => (
                    <View key={p.id} style={styles.podMiniItem}>
                      <Image
                        source={{ uri: p.artworkUrl }}
                        style={styles.podMiniCover}
                        contentFit="cover"
                      />
                      <Text
                        style={[styles.podMiniTitle, { color: theme.textSecondary }]}
                        numberOfLines={1}
                      >
                        {p.title}
                      </Text>
                    </View>
                  ))}
                </View>
              </Pressable>
            </View>
          </View>

          {/* Hot Quick Picks */}
          <Text
            style={[
              styles.sectionTitle,
              { color: theme.textPrimary, fontFamily: theme.fontHeading },
            ]}
          >
            {t('home.hotPicks')}
          </Text>
          <View style={styles.hotGrid}>
            {quickHot.map((t, idx) => (
              <Pressable
                key={`${t.id}_${idx}`}
                onPress={() => handlePlay(t)}
                style={[
                  styles.hotRowCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                    borderRadius: endfield ? 0 : 14,
                  },
                ]}
              >
                <Image
                  source={{ uri: t.coverUrl }}
                  style={styles.hotCover}
                  contentFit="cover"
                />
                <View style={{ flex: 1 }}>
                  <Text
                    style={[styles.hotTitle, { color: theme.textPrimary }]}
                    numberOfLines={1}
                  >
                    {t.title}
                  </Text>
                  <Text
                    style={[styles.hotArtist, { color: theme.textSecondary }]}
                    numberOfLines={1}
                  >
                    {t.artist}
                  </Text>
                </View>
                <Ionicons
                  name="play-circle"
                  size={24}
                  color={theme.primary}
                />
              </Pressable>
            ))}
          </View>

          {/* 3-Column Discovery Grid */}
          {categoryId === 'recommend' ? (
            <HotChartsShelf
              compactWidth
              onOpenChartModal={(chartId, preloaded) => {
                setHotChartId(chartId);
                if (preloaded) setHotChartPreloaded(preloaded);
                setHotChartVisible(true);
              }}
              onPlayTrack={(track, queue) => {
                void playTrack(track, queue.length > 0 ? queue : [track]);
              }}
            />
          ) : null}

          <Text
            style={[
              styles.sectionTitle,
              { color: theme.textPrimary, fontFamily: theme.fontHeading },
            ]}
          >
            {t('home.curatedPicks')}
          </Text>
          <View style={styles.cardGrid}>
            {gridTracks.map((t, idx) => (
              <Pressable
                key={`grid_${t.id}_${idx}`}
                onPress={() => {
                  handlePlay(t);
                  setPlayerModalVisible(false);
                }}
                style={[
                  styles.gridCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                    borderRadius: endfield ? 0 : 16,
                  },
                  cardShadow,
                ]}
              >
                <View
                  style={[
                    styles.gridCoverBox,
                    { backgroundColor: theme.surfaceSoft },
                  ]}
                >
                  {t.coverUrl ? (
                    <Image
                      source={{ uri: t.coverUrl }}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                    />
                  ) : (
                    <Ionicons name="musical-notes" size={28} color={theme.primary} />
                  )}
                  <View
                    style={[
                      styles.gridPlayFab,
                      { backgroundColor: 'rgba(14,16,22,0.72)' },
                    ]}
                  >
                    <Ionicons name="play" size={14} color="#FFFFFF" />
                  </View>
                </View>
                <View style={styles.gridMeta}>
                  <Text
                    style={[styles.gridTitle, { color: theme.textPrimary }]}
                    numberOfLines={1}
                  >
                    {t.title}
                  </Text>
                  <Text
                    style={[styles.gridArtist, { color: theme.textSecondary }]}
                    numberOfLines={1}
                  >
                    {t.artist}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        </>
      )}

      <ForYouSwipeModal
        visible={forYouVisible}
        initialTracks={tracks}
        onClose={() => setForYouVisible(false)}
      />

      <RecommendListModal
        visible={collectionVisible}
        collection={activeCollection}
        loading={collectionLoading}
        onRefresh={() => {
          if (activeCollection) void openCollection(activeCollection.id);
        }}
        onClose={() => setCollectionVisible(false)}
      />

      <HotChartsModal
        visible={hotChartVisible}
        initialChartId={hotChartId}
        preloaded={hotChartPreloaded}
        onClose={() => setHotChartVisible(false)}
        onPlayTrack={(track, queue) => {
          void playTrack(track, queue.length > 0 ? queue : [track]);
        }}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
    gap: 16,
  },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  catPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderWidth: 1,
  },
  catText: {
    fontSize: 13,
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
  },
  refreshText: {
    fontSize: 12,
    fontWeight: '700',
  },
  loadingBox: {
    paddingVertical: 80,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 13,
  },
  topFeatureRow: {
    flexDirection: 'row',
    gap: 14,
    minHeight: 204,
  },
  heroCard: {
    flex: 1.05,
    minHeight: 204,
    borderWidth: 1,
    overflow: 'hidden',
    padding: 16,
    justifyContent: 'space-between',
  },
  heroBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(14,16,22,0.68)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  heroBadgeText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  heroBottom: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
  },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '900',
  },
  heroSub: {
    color: 'rgba(255,255,255,0.82)',
    fontSize: 12.5,
    marginTop: 4,
  },
  heroPlayCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topFeatureRight: {
    flex: 1.25,
    gap: 12,
  },
  miniHeroRow: {
    flexDirection: 'row',
    gap: 10,
    height: 82,
  },
  miniHeroCard: {
    flex: 1,
    borderWidth: 1,
    overflow: 'hidden',
    padding: 10,
    justifyContent: 'flex-end',
  },
  miniHeroTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },
  miniHeroSub: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 11,
    marginTop: 2,
  },
  podcastStripCard: {
    flex: 1,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  stripHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stripTitle: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  stripLink: {
    fontSize: 12,
    fontWeight: '700',
  },
  podMiniRow: {
    flexDirection: 'row',
    gap: 10,
  },
  podMiniItem: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  podMiniCover: {
    width: 48,
    height: 48,
    borderRadius: 10,
  },
  podMiniTitle: {
    fontSize: 10,
    textAlign: 'center',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 2,
  },
  hotGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  hotRowCard: {
    width: '48.8%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 9,
    borderWidth: 1,
  },
  hotCover: {
    width: 44,
    height: 44,
    borderRadius: 8,
  },
  hotTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  hotArtist: {
    fontSize: 11.5,
    marginTop: 2,
  },
  cardGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  gridCard: {
    width: '31.8%',
    borderWidth: 1,
    overflow: 'hidden',
  },
  gridCoverBox: {
    width: '100%',
    aspectRatio: 1.15,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  gridPlayFab: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridMeta: {
    padding: 10,
    gap: 2,
  },
  gridTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  gridArtist: {
    fontSize: 11.5,
  },
});
