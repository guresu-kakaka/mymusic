import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Image } from 'expo-image';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  runOnJS,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';
import { useAppStore } from '@/store/useAppStore';
import { getCardShadow, getGlassPalette, isEndfieldTheme, useTheme } from '@/theme/themes';
import { useI18n } from '@/i18n';
import { ThemedBackdrop } from '@/theme/ThemedBackdrop';
import { TrackMeta } from '@/types';
import {
  DISCOVERY_CATEGORIES,
  DiscoveryCard,
  DiscoveryCategoryId,
  fetchDiscoveryPage,
} from '@/services/discovery/discoveryFeed';
import { PodcastTabView } from '@/components/PodcastTabView';
import { StaticTabStrip } from '@/components/StaticTabs';
import { EndfieldChamferBox } from '@/components/EndfieldPrimitives';
import {
  RecommendHeroKind,
  RecommendHeroSection,
} from '@/components/RecommendHeroSection';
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

type HomeTopTabId = DiscoveryCategoryId | 'podcast';

const HOME_TAB_IDS: HomeTopTabId[] = [
  'recommend',
  'podcast',
  ...DISCOVERY_CATEGORIES.filter((c) => c.id !== 'recommend').map(
    (c) => c.id as HomeTopTabId
  ),
];

/**
 * One pager page. Instead of fading / scaling the whole (heavy) page tree on
 * the JS thread, a cheap solid veil driven on the UI thread cross-dims the
 * outgoing page and lifts the incoming one. Zero layout work, no layer scaling.
 */
const PagerPage: React.FC<{
  index: number;
  progress: SharedValue<number>;
  width: number;
  veilColor: string;
  children: React.ReactNode;
}> = ({ index, progress, width, veilColor, children }) => {
  const veilStyle = useAnimatedStyle(() => {
    const distance = Math.min(1, Math.abs(progress.value - index));
    return { opacity: Math.min(1, distance * 1.35) * 0.6 };
  });

  return (
    <View style={{ width, flex: 1 }}>
      {children}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: veilColor },
          veilStyle,
        ]}
      />
    </View>
  );
};

/** Podcast tab is heavy; keep it out of the tab-switch re-render path. */
const PodcastPage = React.memo(PodcastTabView);

interface DiscoveryCategoryPageProps {
  categoryId: DiscoveryCategoryId;
  active: boolean;
  activatedOnce: boolean;
  pageWidth: number;
  topInset?: number;
  bottomInset?: number;
  onLockParentPager?: (locked: boolean) => void;
  onOpenRecommendHero?: (kind: RecommendHeroKind, pool: TrackMeta[]) => void;
  onOpenHotChart?: (chartId: MusicHotChartId, preloaded?: MusicHotChartData[]) => void;
}

/**
 * Self-contained lazy-loaded infinite masonry page for one music category.
 * Keeps its own scroll state & cards when the user swipes left/right between tabs.
 */
const DiscoveryCategoryPage: React.FC<DiscoveryCategoryPageProps> = React.memo(
  ({
    categoryId,
    activatedOnce,
    pageWidth,
    topInset = 0,
    bottomInset = 24,
    onLockParentPager,
    onOpenRecommendHero,
    onOpenHotChart,
  }) => {
    const theme = useTheme();
    const { t, categoryLabel } = useI18n();
    const cardShadow = getCardShadow(theme);
    const playTrack = useAppStore((s) => s.playTrack);
    const setPlayerModalVisible = useAppStore((s) => s.setPlayerModalVisible);

    const [cards, setCards] = useState<DiscoveryCard[]>([]);
    const [poolTracks, setPoolTracks] = useState<TrackMeta[]>([]);
    const [page, setPage] = useState(0);
    const [hasMore, setHasMore] = useState(true);
    const [loadingInitial, setLoadingInitial] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [refreshing, setRefreshing] = useState(false);

    const initializedRef = useRef(false);
    const seenRef = useRef<Set<string>>(new Set());
    const seedRef = useRef<number>(Math.floor(Math.random() * 8));
    const loadingGuardRef = useRef<boolean>(false);

    const loadCategory = useCallback(
      async (isRefresh = false) => {
        loadingGuardRef.current = true;
        seenRef.current = new Set();
        if (isRefresh) {
          seedRef.current = (seedRef.current + 3) % 14;
          setRefreshing(true);
        } else {
          setLoadingInitial(true);
        }
        setPage(0);
        setHasMore(true);

        try {
          const res = await fetchDiscoveryPage({
            categoryId,
            page: 0,
            seedOffset: seedRef.current,
            seenTrackKeys: seenRef.current,
          });
          setCards(res.cards);
          setPoolTracks(res.tracks);
          setPage(1);
          setHasMore(res.hasMore);
        } finally {
          setLoadingInitial(false);
          setRefreshing(false);
          loadingGuardRef.current = false;
        }
      },
      [categoryId]
    );

    const loadMore = useCallback(async () => {
      if (loadingGuardRef.current || !hasMore || loadingInitial) return;
      loadingGuardRef.current = true;
      setLoadingMore(true);
      try {
        const res = await fetchDiscoveryPage({
          categoryId,
          page,
          seedOffset: seedRef.current,
          seenTrackKeys: seenRef.current,
        });
        if (res.cards.length > 0) {
          setCards((prev) => [...prev, ...res.cards]);
          setPoolTracks((prev) => [...prev, ...res.tracks]);
          setPage((p) => p + 1);
        }
        setHasMore(res.hasMore && res.cards.length > 0);
      } finally {
        setLoadingMore(false);
        loadingGuardRef.current = false;
      }
    }, [categoryId, hasMore, loadingInitial, page]);

    useEffect(() => {
      if (activatedOnce && !initializedRef.current) {
        initializedRef.current = true;
        void loadCategory(false);
      }
    }, [activatedOnce, loadCategory]);

    const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
      const distanceToBottom =
        contentSize.height - (layoutMeasurement.height + contentOffset.y);
      if (distanceToBottom < 420) {
        void loadMore();
      }
    };

    const handlePlaySingle = (track: TrackMeta, customQueue?: TrackMeta[]) => {
      const queue = customQueue && customQueue.length > 0 ? customQueue : poolTracks;
      void playTrack(track, queue.length > 0 ? queue : [track]);
      setPlayerModalVisible(true);
    };

    const { leftCol, rightCol } = useMemo(() => {
      const left: DiscoveryCard[] = [];
      const right: DiscoveryCard[] = [];
      let leftWeight = 0;
      let rightWeight = 0;
      for (const c of cards) {
        const w =
          c.kind === 'trio'
            ? 1.15
            : c.kind === 'collection'
              ? 1.25
              : c.aspect === 'tall'
                ? 1.2
                : 1.0;
        if (leftWeight <= rightWeight) {
          left.push(c);
          leftWeight += w;
        } else {
          right.push(c);
          rightWeight += w;
        }
      }
      return { leftCol: left, rightCol: right };
    }, [cards]);

    const colWidth = Math.max(140, Math.floor((pageWidth - 16 * 2 - 12) / 2));

    const renderCard = (card: DiscoveryCard) => {
      if (card.kind === 'trio') {
        return (
          <View
            key={card.id}
            style={[
              styles.cardBase,
              styles.trioCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                borderRadius: theme.radiusCard,
              },
              cardShadow,
            ]}
          >
            <View style={styles.trioHeader}>
              <Text
                style={[
                  styles.trioTitle,
                  { color: theme.textPrimary, fontFamily: theme.fontHeading },
                ]}
                numberOfLines={1}
              >
                {card.title}
              </Text>
              <Text
                style={[styles.trioSub, { color: theme.textMuted }]}
                numberOfLines={1}
              >
                {card.subtitle}
              </Text>
            </View>

            <View style={styles.trioList}>
              {card.tracks.map((t, idx) => (
                <Pressable
                  key={`${card.id}_${idx}`}
                  style={({ pressed }) => [
                    styles.trioRow,
                    {
                      backgroundColor: pressed ? theme.primarySoft : 'transparent',
                      borderRadius: 10,
                    },
                  ]}
                  onPress={() => handlePlaySingle(t, card.tracks)}
                >
                  <View
                    style={[
                      styles.trioThumbWrap,
                      { backgroundColor: theme.surfaceSoft },
                    ]}
                  >
                    {t.coverUrl ? (
                      <Image
                        source={{ uri: t.coverUrl }}
                        style={styles.fillImg}
                        contentFit="cover"
                        transition={150}
                      />
                    ) : (
                      <Ionicons name="musical-note" size={16} color={theme.primary} />
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[styles.trioSong, { color: theme.textPrimary }]}
                      numberOfLines={1}
                    >
                      {t.title}
                    </Text>
                    <Text
                      style={[styles.trioArtist, { color: theme.textSecondary }]}
                      numberOfLines={1}
                    >
                      {t.artist}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </View>
          </View>
        );
      }

      if (card.kind === 'collection') {
        const imgHeight = Math.round(colWidth * 1.08);
        return (
          <Pressable
            key={card.id}
            style={[
              styles.cardBase,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                borderRadius: theme.radiusCard,
              },
              cardShadow,
            ]}
            onPress={() => {
              if (card.tracks[0]) {
                handlePlaySingle(card.tracks[0], card.tracks);
              }
            }}
          >
            <View
              style={[
                styles.coverWrap,
                { height: imgHeight, backgroundColor: theme.surfaceSoft },
              ]}
            >
              {card.coverUrl ? (
                <Image
                  source={{ uri: card.coverUrl }}
                  style={styles.fillImg}
                  contentFit="cover"
                  transition={180}
                />
              ) : (
                <LinearGradient
                  colors={theme.primaryGradient}
                  style={styles.fillPlaceholder}
                >
                  <Ionicons name="albums" size={34} color={theme.textOnPrimary} />
                </LinearGradient>
              )}

              <View
                style={[
                  styles.collectionBadge,
                  {
                    backgroundColor:
                      theme.id === 'lavender'
                        ? 'rgba(125, 92, 246, 0.86)'
                        : theme.id === 'eva01'
                          ? 'rgba(148, 43, 43, 0.88)'
                          : 'rgba(20, 18, 14, 0.74)',
                  },
                ]}
              >
                <Text style={styles.collectionBadgeText}>{card.badge}</Text>
              </View>

              <View style={styles.playOverlayBtn}>
                <Ionicons
                  name="play"
                  size={14}
                  color="#FFFFFF"
                  style={{ marginLeft: 1.5 }}
                />
              </View>
            </View>

            <View style={styles.cardBody}>
              <Text
                style={[
                  styles.cardTitle,
                  { color: theme.textPrimary, fontFamily: theme.fontHeading },
                ]}
                numberOfLines={2}
              >
                {card.title}
              </Text>
              <Text
                style={[styles.cardSub, { color: theme.textSecondary }]}
                numberOfLines={2}
              >
                {card.subtitle}
              </Text>
              <View style={styles.metaRow}>
                <View style={[styles.metaChip, { backgroundColor: theme.surfaceSoft }]}>
                  <Text
                    style={[styles.metaChipText, { color: theme.textSecondary }]}
                    numberOfLines={1}
                  >
                    {card.playsLabel}
                  </Text>
                </View>
                <View style={styles.likePill}>
                  <Ionicons
                    name="sparkles"
                    size={11}
                    color={isEndfieldTheme(theme) ? theme.textPrimary : theme.primary}
                  />
                  <Text style={[styles.likeText, { color: theme.textMuted }]}>
                    {t('common.songsCount', { count: card.tracks.length })}
                  </Text>
                </View>
              </View>
            </View>
          </Pressable>
        );
      }

      const imgHeight =
        card.aspect === 'tall'
          ? Math.round(colWidth * 1.14)
          : Math.round(colWidth * 0.96);

      return (
        <Pressable
          key={card.id}
          style={[
            styles.cardBase,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: theme.radiusCard,
            },
            cardShadow,
          ]}
          onPress={() => handlePlaySingle(card.track)}
        >
          <View
            style={[
              styles.coverWrap,
              { height: imgHeight, backgroundColor: theme.surfaceSoft },
            ]}
          >
            {card.track.coverUrl ? (
              <Image
                source={{ uri: card.track.coverUrl }}
                style={styles.fillImg}
                contentFit="cover"
                transition={180}
              />
            ) : (
              <LinearGradient
                colors={theme.primaryGradient}
                style={styles.fillPlaceholder}
              >
                <Ionicons name="musical-notes" size={32} color={theme.textOnPrimary} />
              </LinearGradient>
            )}

            <View style={styles.playOverlayBtn}>
              <Ionicons
                name="play"
                size={14}
                color="#FFFFFF"
                style={{ marginLeft: 1.5 }}
              />
            </View>
          </View>

          <View style={styles.cardBody}>
            <Text
              style={[
                styles.cardTitle,
                { color: theme.textPrimary, fontFamily: theme.fontHeading },
              ]}
              numberOfLines={2}
            >
              {card.track.title}
            </Text>
            <Text
              style={[styles.cardSub, { color: theme.textSecondary }]}
              numberOfLines={1}
            >
              {card.tagline}
            </Text>
            <View style={styles.metaRow}>
              <View
                style={[
                  styles.metaChip,
                  { backgroundColor: theme.surfaceSoft, flexShrink: 1 },
                ]}
              >
                <Text
                  style={[styles.metaChipText, { color: theme.textSecondary }]}
                  numberOfLines={1}
                >
                  {card.track.artist}
                </Text>
              </View>
              <View style={styles.likePill}>
                <Ionicons name="heart-outline" size={12} color={theme.textMuted} />
                <Text style={[styles.likeText, { color: theme.textMuted }]}>
                  {card.likesLabel}
                </Text>
              </View>
            </View>
          </View>
        </Pressable>
      );
    };

    if (!activatedOnce || (loadingInitial && cards.length === 0)) {
      return (
        <View style={[styles.loadingStage, { width: pageWidth }]}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text style={[styles.loadingText, { color: theme.textSecondary }]}>
            {t('home.loadingCategory', { cat: categoryLabel(categoryId) })}
          </Text>
        </View>
      );
    }

    return (
      <ScrollView
        style={{ width: pageWidth, flex: 1 }}
        contentContainerStyle={[
          styles.feedContent,
          topInset > 0 ? { paddingTop: topInset + 6 } : undefined,
          { paddingBottom: bottomInset },
        ]}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        onScroll={handleScroll}
        scrollEventThrottle={200}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadCategory(true)}
            tintColor={theme.primary}
            colors={[theme.primary]}
            progressViewOffset={topInset}
          />
        }
      >
        {categoryId === 'recommend' && poolTracks.length > 0 ? (
          <>
            <RecommendHeroSection
              poolTracks={poolTracks}
              onOpenHero={(kind) => onOpenRecommendHero?.(kind, poolTracks)}
              onPlayTrack={handlePlaySingle}
              onRefreshSeed={() => void loadCategory(true)}
              onLockParentPager={onLockParentPager}
            />
            <HotChartsShelf
              onOpenChartModal={(chartId, preloaded) =>
                onOpenHotChart?.(chartId, preloaded)
              }
              onPlayTrack={handlePlaySingle}
              onLockParentPager={onLockParentPager}
            />
          </>
        ) : null}

        {cards.length === 0 ? (
          <View style={styles.loadingStage}>
            <Ionicons name="cloud-offline-outline" size={38} color={theme.textMuted} />
            <Text style={[styles.loadingText, { color: theme.textSecondary }]}>
              {t('home.emptyFeed')}
            </Text>
            <Pressable
              style={[
                styles.retryBtn,
                { backgroundColor: theme.primary, borderRadius: theme.radiusPill },
              ]}
              onPress={() => void loadCategory(true)}
            >
              <Text style={[styles.retryBtnText, { color: theme.textOnPrimary }]}>
                {t('common.retry')}
              </Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.masonryRow}>
              <View style={styles.masonryCol}>{leftCol.map(renderCard)}</View>
              <View style={styles.masonryCol}>{rightCol.map(renderCard)}</View>
            </View>

            <View style={styles.footerWrap}>
              {loadingMore ? (
                <View style={styles.footerLoadingRow}>
                  <ActivityIndicator size="small" color={theme.primary} />
                  <Text style={[styles.footerText, { color: theme.textSecondary }]}>
                    {t('home.loadingMore')}
                  </Text>
                </View>
              ) : hasMore ? (
                <Pressable
                  onPress={() => void loadMore()}
                  style={[
                    styles.loadMorePill,
                    {
                      backgroundColor: theme.surfaceGlass,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text style={[styles.footerText, { color: theme.textSecondary }]}>
                    {t('home.loadMoreTap')}
                  </Text>
                </Pressable>
              ) : (
                <Text style={[styles.footerText, { color: theme.textMuted }]}>
                  {t('home.feedEnd')}
                </Text>
              )}
            </View>
          </>
        )}
      </ScrollView>
    );
  }
);

export const HomeScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const theme = useTheme();
  const { t, categoryLabel } = useI18n();
  const homeTabs = useMemo(
    () => HOME_TAB_IDS.map((id) => ({ id, label: categoryLabel(id) })),
    [categoryLabel]
  );
  const glassEnabled = useAppStore((s) => s.settings.glassEffectEnabled);
  const glassTransparency = useAppStore(
    (s) => s.settings.glassTransparency ?? 62
  );
  const glass = getGlassPalette(theme, glassTransparency);
  const cardShadow = getCardShadow(theme);
  const { width: screenWidth } = useWindowDimensions();

  const setThemePickerVisible = useAppStore((s) => s.setThemePickerVisible);
  const statusBanner = useAppStore((s) => s.statusBanner);
  const clearStatusBanner = useAppStore((s) => s.clearStatusBanner);

  const [activeIndex, setActiveIndex] = useState(0);
  const [pagerScrollEnabled, setPagerScrollEnabled] = useState(true);
  const [headerHeight, setHeaderHeight] = useState(112);
  const [forYouVisible, setForYouVisible] = useState(false);
  const [forYouSeedTracks, setForYouSeedTracks] = useState<TrackMeta[]>([]);
  const [collectionVisible, setCollectionVisible] = useState(false);
  const [collectionLoading, setCollectionLoading] = useState(false);
  const [activeCollection, setActiveCollection] =
    useState<RecommendCollectionData | null>(null);
  const [hotChartVisible, setHotChartVisible] = useState(false);
  const [hotChartId, setHotChartId] = useState<MusicHotChartId>('chinese');
  const [hotChartPreloaded, setHotChartPreloaded] = useState<MusicHotChartData[]>([]);
  const playTrack = useAppStore((s) => s.playTrack);
  const setPlayerModalVisible = useAppStore((s) => s.setPlayerModalVisible);
  const [visitedIndices, setVisitedIndices] = useState<Set<number>>(
    () => new Set([0, 1])
  );
  const pagerRef = useRef<ScrollView>(null);
  const scrollProgress = useSharedValue(0);
  // UI-thread mirrors so the pager never waits on React for motion values
  const pageWidthSV = useSharedValue(screenWidth);
  const lastPageSV = useSharedValue(0);
  const programmaticX = useSharedValue(-1);

  useEffect(() => {
    pageWidthSV.value = screenWidth;
  }, [screenWidth, pageWidthSV]);

  const buildCollectionTracks = useCallback(
    async (
      kind: 'daily30' | 'artist_drift' | 'new_releases',
      basePool: TrackMeta[]
    ) => {
      setCollectionLoading(true);
      const metaMap = {
        daily30: {
          title: t('home.daily30Title'),
          subtitle: t('home.daily30Sub'),
          badge: 'DAILY 30',
          cats: ['recommend', 'chinese', 'western'] as DiscoveryCategoryId[],
          targetCount: 30,
        },
        artist_drift: {
          title: t('home.artistDriftTitle'),
          subtitle: t('home.artistDriftSub'),
          badge: 'ARTIST DRIFT',
          cats: ['chinese', 'japanese', 'western'] as DiscoveryCategoryId[],
          targetCount: 24,
        },
        new_releases: {
          title: t('home.newReleasesTitle'),
          subtitle: t('home.newReleasesSub'),
          badge: 'NEW RELEASES',
          cats: ['recommend', 'anime', 'japanese'] as DiscoveryCategoryId[],
          targetCount: 24,
        },
      }[kind];

      setActiveCollection({
        id: kind,
        title: metaMap.title,
        subtitle: metaMap.subtitle,
        badge: metaMap.badge,
        coverUrl: basePool[0]?.coverUrl,
        tracks: basePool.slice(0, metaMap.targetCount),
      });
      setCollectionVisible(true);

      try {
        const seen = new Set<string>();
        const merged: TrackMeta[] = [];
        const addList = (list: TrackMeta[]) => {
          for (const t of list) {
            const k = `${t.title.toLowerCase()}|${t.artist.toLowerCase()}`;
            if (!seen.has(k)) {
              seen.add(k);
              merged.push(t);
            }
          }
        };
        addList(basePool);
        const seedBase = Math.floor(Math.random() * 12);
        for (let i = 0; i < metaMap.cats.length && merged.length < metaMap.targetCount; i++) {
          const res = await fetchDiscoveryPage({
            categoryId: metaMap.cats[i],
            page: i,
            seedOffset: seedBase + i * 2,
            seenTrackKeys: new Set(seen),
          });
          addList(res.tracks);
        }
        setActiveCollection({
          id: kind,
          title: metaMap.title,
          subtitle: metaMap.subtitle,
          badge: metaMap.badge,
          coverUrl: merged[0]?.coverUrl,
          tracks: merged.slice(0, metaMap.targetCount),
        });
      } finally {
        setCollectionLoading(false);
      }
    },
    []
  );

  const handleOpenRecommendHero = useCallback(
    (kind: RecommendHeroKind, pool: TrackMeta[]) => {
      if (kind === 'for_you') {
        setForYouSeedTracks(pool);
        setForYouVisible(true);
        return;
      }
      void buildCollectionTracks(kind, pool);
    },
    [buildCollectionTracks]
  );

  const handleLockParentPager = useCallback((locked: boolean) => {
    setPagerScrollEnabled(!locked);
  }, []);

  const markVisited = useCallback((idx: number) => {
    setVisitedIndices((prev) => {
      if (prev.has(idx)) return prev;
      const next = new Set(prev);
      next.add(idx);
      return next;
    });
  }, []);

  const handleSelectTabIndex = (idx: number) => {
    if (idx === activeIndex) return;
    setPagerScrollEnabled(true);
    setActiveIndex(idx);
    markVisited(idx);
    lastPageSV.value = idx;
    programmaticX.value = idx * screenWidth;
    pagerRef.current?.scrollTo({ x: idx * screenWidth, animated: true });
  };

  const handleSwipeIndex = useCallback(
    (idx: number) => {
      setActiveIndex(idx);
      markVisited(idx);
    },
    [markVisited]
  );

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (e) => {
      const width = pageWidthSV.value;
      if (width <= 0) return;
      const offset = e.contentOffset.x;
      scrollProgress.value = offset / width;

      // Programmatic jumps (tab tap) keep the strip pinned on the target tab,
      // so the pill glides once instead of hopping through every page.
      if (programmaticX.value >= 0) {
        if (Math.abs(offset - programmaticX.value) < 2) {
          programmaticX.value = -1;
        }
        return;
      }

      const nearest = Math.max(
        0,
        Math.min(HOME_TAB_IDS.length - 1, Math.round(offset / width))
      );
      if (nearest !== lastPageSV.value) {
        lastPageSV.value = nearest;
        runOnJS(handleSwipeIndex)(nearest);
      }
    },
  });

  const releaseProgrammaticLock = () => {
    programmaticX.value = -1;
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.bgBase }]}>
      <ThemedBackdrop theme={theme} />

      {/* Top Header Group: floats with natural theme-tinted frosted glass when glassEnabled */}
      <View
        onLayout={(e) => {
          const h = Math.round(e.nativeEvent.layout.height);
          if (h > 40 && Math.abs(h - headerHeight) > 2) {
            setHeaderHeight(h);
          }
        }}
        style={glassEnabled ? styles.floatingTopHeader : undefined}
      >
        {glassEnabled ? (
          <LinearGradient
            pointerEvents="none"
            colors={glass.topFade}
            locations={glass.topFadeLocations}
            style={styles.topMistScrim}
          />
        ) : null}

        {/* EVA-01 Tactical Telemetry Strip (only shown in eva01 theme, matching eva.html) */}
        {theme.id === 'eva01' ? (
          <View style={styles.evaTopBanner}>
            <View style={styles.evaBrandLeft}>
              <Text style={styles.evaBrandMain}>音響再生装置 〇一</Text>
            </View>
            <View style={styles.evaStatusPills}>
              <View style={styles.evaPill}>
                <Text style={styles.evaPillText}>稼働</Text>
              </View>
              <View style={styles.evaPill}>
                <View style={styles.evaRedDot} />
                <Text style={styles.evaPillText}>正常</Text>
              </View>
              <View style={[styles.evaPill, styles.evaPillCrimson]}>
                <Text style={[styles.evaPillText, { color: '#E8DAC0' }]}>音響専用</Text>
              </View>
            </View>
          </View>
        ) : null}

        {isEndfieldTheme(theme) ? (
          <View style={styles.efCommandBar}>
            <View style={styles.efCommandLeft}>
              <View style={styles.efSignalSq} />
              <Text style={[styles.efCommandEyebrow, { fontFamily: theme.fontDisplay }]}>
                // AUDIO.01 │ 音響再生装置
              </Text>
            </View>
            <Pressable
              onPress={() =>
                useAppStore.getState().updateSettings({
                  themeId: theme.isDark ? 'endfieldLight' : 'endfieldDark',
                })
              }
              hitSlop={6}
            >
              <EndfieldChamferBox
                cut={6}
                fillColor="#FFFA00"
                style={styles.efModeChip}
              >
                <Text
                  style={[styles.efModeChipText, { fontFamily: theme.fontDisplay }]}
                >
                  {theme.isDark ? 'NIGHT' : 'PAPER'}
                </Text>
              </EndfieldChamferBox>
            </Pressable>
          </View>
        ) : null}

        {/* Top Capsule Search Header + Theme Switch & Settings (Exact original 19:45 layout) */}
        <View style={styles.topHeader}>
          <Pressable
            style={[
              styles.searchCapsule,
              {
                backgroundColor: glassEnabled ? glass.capsuleBg : theme.surfaceGlass,
                borderColor: glassEnabled ? glass.capsuleBorder : theme.border,
                borderWidth: glassEnabled ? 0.75 : 1,
                borderRadius: isEndfieldTheme(theme) ? 0 : 20,
                overflow: 'hidden',
              },
              theme.id === 'lavender' ? cardShadow : undefined,
            ]}
            onPress={() => navigation.navigate('Search')}
          >
            {glassEnabled ? (
              <>
                <BlurView
                  intensity={Math.max(18, glass.intensity - 8)}
                  tint={glass.blurTint}
                  experimentalBlurMethod="dimezisBlurView"
                  style={StyleSheet.absoluteFill}
                />
                {!theme.isDark ? (
                  <LinearGradient
                    pointerEvents="none"
                    colors={glass.capsuleSheen}
                    style={StyleSheet.absoluteFill}
                  />
                ) : null}
              </>
            ) : null}
            <View
              style={[
                styles.searchBadge,
                {
                  backgroundColor: isEndfieldTheme(theme)
                    ? '#FFFA00'
                    : theme.primarySoft,
                  borderRadius: isEndfieldTheme(theme) ? 0 : 13,
                },
              ]}
            >
              <Ionicons
                name="search"
                size={15}
                color={isEndfieldTheme(theme) ? '#161616' : theme.primary}
              />
            </View>
            <Text
              style={[styles.searchPlaceholder, { color: theme.textSecondary }]}
              numberOfLines={1}
            >
              {t('home.searchPlaceholder')}
            </Text>
          </Pressable>

          <Pressable
            style={styles.topIconBtn}
            onPress={() => setThemePickerVisible(true)}
            hitSlop={6}
          >
            <Ionicons
              name="color-palette-outline"
              size={21}
              color={isEndfieldTheme(theme) ? theme.textPrimary : theme.primary}
            />
          </Pressable>

          <Pressable
            style={styles.topIconBtn}
            onPress={() => navigation.navigate('Settings')}
            hitSlop={6}
          >
            <Ionicons name="settings-outline" size={21} color={theme.textPrimary} />
          </Pressable>
        </View>

        {/* Category strip with a liquid, animated active pill */}
        <StaticTabStrip
          options={homeTabs}
          activeIndex={activeIndex}
          onSelectIndex={handleSelectTabIndex}
          theme={theme}
          height={44}
        />

        {statusBanner ? (
          <Pressable
            onPress={clearStatusBanner}
            style={[
              styles.banner,
              {
                backgroundColor: theme.surface,
                borderColor: theme.borderStrong,
              },
            ]}
          >
            <Ionicons name="information-circle" size={16} color={theme.primary} />
            <Text
              style={[styles.bannerText, { color: theme.textPrimary }]}
              numberOfLines={2}
            >
              {statusBanner}
            </Text>
            <Ionicons name="close" size={16} color={theme.textMuted} />
          </Pressable>
        ) : null}
      </View>

      {/* Full-Screen Horizontal Swipeable Pager */}
      <View style={styles.pagerWrap}>
        <Animated.ScrollView
          ref={pagerRef as any}
          horizontal
          pagingEnabled
          scrollEnabled={pagerScrollEnabled}
          showsHorizontalScrollIndicator={false}
          onScroll={scrollHandler}
          onScrollEndDrag={releaseProgrammaticLock}
          onMomentumScrollEnd={releaseProgrammaticLock}
          scrollEventThrottle={16}
          style={styles.pager}
        >
          {homeTabs.map((tab, idx) => (
            <PagerPage
              key={tab.id}
              index={idx}
              progress={scrollProgress}
              width={screenWidth}
              veilColor={theme.bgBase}
            >
              {tab.id === 'podcast' ? (
                <View style={{ flex: 1 }}>
                  {visitedIndices.has(idx) ? (
                    <PodcastPage
                      onLockParentPager={handleLockParentPager}
                      topInset={glassEnabled ? headerHeight : 0}
                    />
                  ) : null}
                </View>
              ) : (
                <DiscoveryCategoryPage
                  categoryId={tab.id}
                  active={idx === activeIndex}
                  activatedOnce={visitedIndices.has(idx)}
                  pageWidth={screenWidth}
                  topInset={glassEnabled ? headerHeight : 0}
                  bottomInset={glassEnabled ? 154 : 24}
                  onLockParentPager={handleLockParentPager}
                  onOpenRecommendHero={handleOpenRecommendHero}
                  onOpenHotChart={(chartId, preloaded) => {
                    setHotChartId(chartId);
                    if (preloaded) setHotChartPreloaded(preloaded);
                    setHotChartVisible(true);
                  }}
                />
              )}
            </PagerPage>
          ))}
        </Animated.ScrollView>
      </View>

      {/* For You Vertical Swipe Discovery Player */}
      <ForYouSwipeModal
        visible={forYouVisible}
        initialTracks={forYouSeedTracks}
        onClose={() => setForYouVisible(false)}
      />

      {/* Daily 30 / 歌手漫游 / 新歌推荐 List Screen */}
      <RecommendListModal
        visible={collectionVisible}
        collection={activeCollection}
        loading={collectionLoading}
        onRefresh={() => {
          if (activeCollection) {
            void buildCollectionTracks(activeCollection.id, []);
          }
        }}
        onClose={() => setCollectionVisible(false)}
      />

      {/* Full Top 50 Music Hot Charts Modal (华语 / 飙升 / 英语 / 日语 / 韩语) */}
      <HotChartsModal
        visible={hotChartVisible}
        initialChartId={hotChartId}
        preloaded={hotChartPreloaded}
        onClose={() => setHotChartVisible(false)}
        onPlayTrack={(track, queue) => {
          void playTrack(track, queue.length > 0 ? queue : [track]);
          setPlayerModalVisible(true);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  floatingTopHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    paddingBottom: 6,
  },
  topMistScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: -38,
  },
  efCommandBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#161616',
    paddingHorizontal: 14,
    paddingVertical: 7,
    marginTop: 3,
  },
  efCommandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  efSignalSq: {
    width: 7,
    height: 7,
    backgroundColor: '#FFFA00',
  },
  efCommandEyebrow: {
    color: '#EDEDED',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  efModeChip: {
    paddingHorizontal: 9,
    paddingRight: 12,
    paddingVertical: 3,
  },
  efModeChipText: {
    color: '#161616',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  evaTopBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 2,
  },
  evaBrandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  evaBrandMain: {
    color: '#D4BC8B',
    fontSize: 13.5,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  evaStatusPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  evaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: 'rgba(138, 115, 74, 0.42)',
    backgroundColor: 'rgba(23, 26, 32, 0.85)',
    borderRadius: 3,
  },
  evaPillCrimson: {
    borderColor: 'rgba(148, 43, 43, 0.72)',
    backgroundColor: 'rgba(110, 31, 31, 0.55)',
  },
  evaRedDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#B03A3A',
  },
  evaPillText: {
    color: '#BEA26E',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 6,
    gap: 10,
  },
  searchCapsule: {
    flex: 1,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    gap: 8,
  },
  searchBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchPlaceholder: {
    flex: 1,
    fontSize: 13.5,
  },
  topIconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  banner: {
    marginHorizontal: 16,
    marginBottom: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bannerText: {
    flex: 1,
    fontSize: 12,
  },
  pagerWrap: {
    flex: 1,
    position: 'relative',
  },
  pager: {
    flex: 1,
  },
  feedContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
  },
  masonryRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
  },
  masonryCol: {
    flex: 1,
    gap: 12,
  },
  cardBase: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  coverWrap: {
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  fillImg: {
    width: '100%',
    height: '100%',
  },
  fillPlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  collectionBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  collectionBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  playOverlayBtn: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(18, 16, 28, 0.54)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    padding: 11,
    gap: 5,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 19,
  },
  cardSub: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 4,
  },
  metaChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    maxWidth: '68%',
  },
  metaChipText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  likePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  likeText: {
    fontSize: 10.5,
  },
  trioCard: {
    padding: 12,
  },
  trioHeader: {
    marginBottom: 10,
  },
  trioTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  trioSub: {
    fontSize: 10.5,
    marginTop: 2,
  },
  trioList: {
    gap: 8,
  },
  trioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
    paddingHorizontal: 2,
  },
  trioThumbWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trioSong: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  trioArtist: {
    fontSize: 10.5,
    marginTop: 1,
  },
  loadingStage: {
    paddingVertical: 84,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 13,
  },
  retryBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    marginTop: 4,
  },
  retryBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  footerWrap: {
    paddingVertical: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  loadMorePill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  footerText: {
    fontSize: 12,
  },
});
