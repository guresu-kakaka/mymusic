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
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { getCardShadow, useTheme } from '@/theme/themes';
import { ThemedBackdrop } from '@/theme/ThemedBackdrop';
import { TrackMeta } from '@/types';
import {
  DISCOVERY_CATEGORIES,
  DiscoveryCard,
  DiscoveryCategoryId,
  fetchDiscoveryPage,
} from '@/services/discovery/discoveryFeed';
import { PodcastTabView } from '@/components/PodcastTabView';

type HomeTopTabId = DiscoveryCategoryId | 'podcast';

const HOME_TABS: Array<{ id: HomeTopTabId; label: string }> = [
  { id: 'recommend', label: '推荐' },
  { id: 'podcast', label: '播客' },
  ...DISCOVERY_CATEGORIES.filter((c) => c.id !== 'recommend').map((c) => ({
    id: c.id as HomeTopTabId,
    label: c.label,
  })),
];

export const HomeScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const theme = useTheme();
  const { width: screenWidth } = useWindowDimensions();

  const playTrack = useAppStore((s) => s.playTrack);
  const setPlayerModalVisible = useAppStore((s) => s.setPlayerModalVisible);
  const setThemePickerVisible = useAppStore((s) => s.setThemePickerVisible);
  const statusBanner = useAppStore((s) => s.statusBanner);
  const clearStatusBanner = useAppStore((s) => s.clearStatusBanner);

  const [activeTab, setActiveTab] = useState<HomeTopTabId>('recommend');
  const categoryId: DiscoveryCategoryId =
    activeTab === 'podcast' ? 'recommend' : activeTab;
  const [cards, setCards] = useState<DiscoveryCard[]>([]);
  const [poolTracks, setPoolTracks] = useState<TrackMeta[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const seenRef = useRef<Set<string>>(new Set());
  const seedRef = useRef<number>(Math.floor(Math.random() * 8));
  const loadingGuardRef = useRef<boolean>(false);
  const activeCatRef = useRef<DiscoveryCategoryId>('recommend');

  const loadCategory = useCallback(
    async (catId: DiscoveryCategoryId, isRefresh = false) => {
      activeCatRef.current = catId;
      loadingGuardRef.current = true;
      seenRef.current = new Set();
      if (isRefresh) {
        seedRef.current = (seedRef.current + 3) % 14;
        setRefreshing(true);
      } else {
        setLoadingInitial(true);
        setCards([]);
      }
      setPage(0);
      setHasMore(true);

      try {
        const res = await fetchDiscoveryPage({
          categoryId: catId,
          page: 0,
          seedOffset: seedRef.current,
          seenTrackKeys: seenRef.current,
        });
        if (activeCatRef.current !== catId) return;
        setCards(res.cards);
        setPoolTracks(res.tracks);
        setPage(1);
        setHasMore(res.hasMore);
      } finally {
        if (activeCatRef.current === catId) {
          setLoadingInitial(false);
          setRefreshing(false);
        }
        loadingGuardRef.current = false;
      }
    },
    []
  );

  const loadMore = useCallback(async () => {
    if (loadingGuardRef.current || !hasMore || loadingInitial) return;
    loadingGuardRef.current = true;
    setLoadingMore(true);
    const catId = activeCatRef.current;

    try {
      const res = await fetchDiscoveryPage({
        categoryId: catId,
        page,
        seedOffset: seedRef.current,
        seenTrackKeys: seenRef.current,
      });
      if (activeCatRef.current !== catId) return;
      if (res.cards.length > 0) {
        setCards((prev) => [...prev, ...res.cards]);
        setPoolTracks((prev) => [...prev, ...res.tracks]);
        setPage((p) => p + 1);
      }
      setHasMore(res.hasMore && res.cards.length > 0);
    } finally {
      if (activeCatRef.current === catId) {
        setLoadingMore(false);
      }
      loadingGuardRef.current = false;
    }
  }, [hasMore, loadingInitial, page]);

  useEffect(() => {
    void loadCategory(categoryId, false);
  }, [categoryId, loadCategory]);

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

  // Split cards into balanced left & right masonry columns
  const { leftCol, rightCol } = useMemo(() => {
    const left: DiscoveryCard[] = [];
    const right: DiscoveryCard[] = [];
    let leftWeight = 0;
    let rightWeight = 0;
    for (const c of cards) {
      const w =
        c.kind === 'trio' ? 1.15 : c.kind === 'collection' ? 1.25 : c.aspect === 'tall' ? 1.2 : 1.0;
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

  const colWidth = Math.max(140, Math.floor((screenWidth - 16 * 2 - 12) / 2));
  const cardShadow = getCardShadow(theme);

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
            <Text style={[styles.trioSub, { color: theme.textMuted }]} numberOfLines={1}>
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
                    borderRadius: 12,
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
          style={({ pressed }) => [
            styles.cardBase,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: theme.radiusCard,
              opacity: pressed ? 0.92 : 1,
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
              {
                height: imgHeight,
                backgroundColor: theme.surfaceSoft,
              },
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
                      : 'rgba(20, 18, 14, 0.72)',
                },
              ]}
            >
              <Text style={styles.collectionBadgeText}>{card.badge}</Text>
            </View>

            <View style={styles.playOverlayBtn}>
              <Ionicons name="play" size={14} color="#FFFFFF" style={{ marginLeft: 1.5 }} />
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
                <Ionicons name="sparkles" size={11} color={theme.primary} />
                <Text style={[styles.likeText, { color: theme.textMuted }]}>
                  {card.tracks.length}首
                </Text>
              </View>
            </View>
          </View>
        </Pressable>
      );
    }

    // Single track visual card
    const imgHeight =
      card.aspect === 'tall' ? Math.round(colWidth * 1.14) : Math.round(colWidth * 0.96);

    return (
      <Pressable
        key={card.id}
        style={({ pressed }) => [
          styles.cardBase,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: theme.radiusCard,
            opacity: pressed ? 0.92 : 1,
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
            <Ionicons name="play" size={14} color="#FFFFFF" style={{ marginLeft: 1.5 }} />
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

  return (
    <View style={[styles.root, { backgroundColor: theme.bgBase }]}>
      <ThemedBackdrop theme={theme} />

      {/* Top Capsule Search Header + Theme Switch & Settings */}
      <View style={styles.topHeader}>
        <Pressable
          style={[
            styles.searchCapsule,
            {
              backgroundColor: theme.surfaceGlass,
              borderColor: theme.border,
            },
            theme.id === 'lavender' ? cardShadow : undefined,
          ]}
          onPress={() => navigation.navigate('Search')}
        >
          <View
            style={[styles.searchBadge, { backgroundColor: theme.primarySoft }]}
          >
            <Ionicons name="search" size={15} color={theme.primary} />
          </View>
          <Text
            style={[styles.searchPlaceholder, { color: theme.textSecondary }]}
            numberOfLines={1}
          >
            搜索歌曲、歌手或专辑...
          </Text>
        </Pressable>

        <Pressable
          style={[
            styles.topIconBtn,
            {
              backgroundColor: theme.surfaceGlass,
              borderColor: theme.border,
            },
          ]}
          onPress={() => setThemePickerVisible(true)}
          hitSlop={6}
        >
          <Ionicons name="color-palette-outline" size={20} color={theme.primary} />
        </Pressable>

        <Pressable
          style={[
            styles.topIconBtn,
            {
              backgroundColor: theme.surfaceGlass,
              borderColor: theme.border,
            },
          ]}
          onPress={() => navigation.navigate('Settings')}
          hitSlop={6}
        >
          <Ionicons name="settings-outline" size={20} color={theme.textPrimary} />
        </Pressable>
      </View>

      {/* Horizontal Category Tabs (推荐 -> 播客 -> 华语 / 欧美 / 日语 / 动漫 / 轻音乐 / 经典) */}
      <View style={styles.catBarWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catBarContent}
        >
          {HOME_TABS.map((tab) => {
            const active = tab.id === activeTab;
            return (
              <Pressable
                key={tab.id}
                onPress={() => setActiveTab(tab.id)}
                style={[
                  styles.catPill,
                  {
                    backgroundColor: active ? theme.primary : 'transparent',
                    borderColor: active ? theme.primary : 'transparent',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.catPillText,
                    {
                      color: active ? theme.textOnPrimary : theme.textSecondary,
                      fontWeight: active ? '800' : '600',
                    },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Status Toast Banner */}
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

      {activeTab === 'podcast' ? (
        <PodcastTabView />
      ) : (
      /* Infinite 2-Column Masonry Waterfall Feed */
      <ScrollView
        style={styles.feedScroll}
        contentContainerStyle={styles.feedContent}
        showsVerticalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={200}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadCategory(categoryId, true)}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
      >
        {loadingInitial ? (
          <View style={styles.loadingStage}>
            <ActivityIndicator size="large" color={theme.primary} />
            <Text style={[styles.loadingText, { color: theme.textSecondary }]}>
              正在加载「
              {DISCOVERY_CATEGORIES.find((c) => c.id === categoryId)?.label}
              」精选曲目...
            </Text>
          </View>
        ) : cards.length === 0 ? (
          <View style={styles.loadingStage}>
            <Ionicons name="cloud-offline-outline" size={38} color={theme.textMuted} />
            <Text style={[styles.loadingText, { color: theme.textSecondary }]}>
              暂时没有拉取到歌曲，下拉重试或切换音源
            </Text>
            <Pressable
              style={[
                styles.retryBtn,
                { backgroundColor: theme.primary, borderRadius: theme.radiusPill },
              ]}
              onPress={() => void loadCategory(categoryId, true)}
            >
              <Text style={[styles.retryBtnText, { color: theme.textOnPrimary }]}>
                重新加载
              </Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.masonryRow}>
              <View style={styles.masonryCol}>{leftCol.map(renderCard)}</View>
              <View style={styles.masonryCol}>{rightCol.map(renderCard)}</View>
            </View>

            {/* Infinite scroll footer */}
            <View style={styles.footerWrap}>
              {loadingMore ? (
                <View style={styles.footerLoadingRow}>
                  <ActivityIndicator size="small" color={theme.primary} />
                  <Text style={[styles.footerText, { color: theme.textSecondary }]}>
                    正在发现更多好歌...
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
                    继续下滑或点此加载更多卡片
                  </Text>
                </Pressable>
              ) : (
                <Text style={[styles.footerText, { color: theme.textMuted }]}>
                  已浏览完本批精选，下拉可换一批新卡片
                </Text>
              )}
            </View>
          </>
        )}
      </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 10,
  },
  searchCapsule: {
    flex: 1,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    gap: 8,
  },
  searchBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchPlaceholder: {
    flex: 1,
    fontSize: 13.5,
  },
  topIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catBarWrap: {
    height: 44,
    justifyContent: 'center',
  },
  catBarContent: {
    paddingHorizontal: 16,
    alignItems: 'center',
    gap: 8,
  },
  catPill: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  catPillText: {
    fontSize: 14,
  },
  banner: {
    marginHorizontal: 16,
    marginBottom: 8,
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
  feedScroll: {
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
  // 3-track mini private card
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
