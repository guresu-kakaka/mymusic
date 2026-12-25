import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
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
import { PodcastEpisode, PodcastFeed, PodcastLanguage } from '@/types';
import { PODCAST_LIBRARY_CATALOG } from '@/services/podcast/podcastCatalog';
import {
  DiscoveredPodcast,
  fetchFeedEpisodes,
  fetchLanguagePodcastDiscoverPage,
  lookupApplePodcastFeedUrl,
} from '@/services/podcast/podcastApis';
import { formatDurationMs } from '@/theme/tokens';
import { getCardShadow, isEndfieldTheme, useTheme } from '@/theme/themes';
import { useI18n } from '@/i18n';

export interface PodcastMasonryFeedProps {
  language: 'zh' | 'en' | 'ja';
  subscribedUrls: Set<string>;
  subscribedTitles: Set<string>;
  subscribingId: string | null;
  onSubscribeItem: (item: DiscoveredPodcast) => Promise<void>;
  onPlayEpisode: (ep: PodcastEpisode, openSubtitles: boolean) => Promise<void>;
}

function formatPubDate(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms);
  const diffDays = Math.floor((Date.now() - ms) / (24 * 3600 * 1000));
  if (diffDays <= 0) return '今天';
  if (diffDays === 1) return '昨天';
  if (diffDays < 7) return `${diffDays}天前`;
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function langBadgeText(lang: PodcastLanguage): string {
  if (lang === 'zh') return '中文';
  if (lang === 'ja') return '日语';
  return '英语';
}

function langBadgeColor(lang: PodcastLanguage): string {
  if (lang === 'zh') return 'rgba(26, 158, 108, 0.88)';
  if (lang === 'ja') return 'rgba(220, 82, 96, 0.88)';
  return 'rgba(102, 86, 224, 0.88)';
}

function normalizeKey(title: string, feedUrl?: string): string {
  if (feedUrl) return feedUrl.trim().toLowerCase();
  return title.trim().toLowerCase().replace(/\s+/g, ' ');
}

function getCuratedForLanguage(lang: 'zh' | 'en' | 'ja'): DiscoveredPodcast[] {
  return PODCAST_LIBRARY_CATALOG.filter((p) => p.language === lang).map((p) => ({
    id: p.id,
    title: p.title,
    author: p.author,
    artworkUrl: p.artworkUrl,
    feedUrl: p.feedUrl,
    language: p.language,
    category: p.category,
    source: 'apple' as const,
  }));
}

export const PodcastMasonryFeed: React.FC<PodcastMasonryFeedProps> = ({
  language,
  subscribedUrls,
  subscribedTitles,
  subscribingId,
  onSubscribeItem,
  onPlayEpisode,
}) => {
  const theme = useTheme();
  const { t } = useI18n();
  const cardShadow = getCardShadow(theme);
  const endfield = isEndfieldTheme(theme);

  const formatPubDateLocal = (ms: number): string => {
    if (!ms) return '';
    const d = new Date(ms);
    const diffDays = Math.floor((Date.now() - ms) / (24 * 3600 * 1000));
    if (diffDays <= 0) return t('pod.today');
    if (diffDays === 1) return t('pod.yesterday');
    if (diffDays < 7) return t('pod.daysAgo', { n: diffDays });
    return `${d.getMonth() + 1}/${d.getDate()}`;
  };

  const langBadgeLocal = (lang: PodcastLanguage): string => {
    if (lang === 'zh') return t('pod.tabZh');
    if (lang === 'ja') return t('pod.tabJa');
    return t('pod.tabEn');
  };

  const [items, setItems] = useState<DiscoveredPodcast[]>(() =>
    getCuratedForLanguage(language)
  );
  const [page, setPage] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Episode drawer modal state when tapping a card
  const [activeShow, setActiveShow] = useState<DiscoveredPodcast | null>(null);
  const [showEpisodes, setShowEpisodes] = useState<PodcastEpisode[]>([]);
  const [loadingShowEpisodes, setLoadingShowEpisodes] = useState(false);
  const [showError, setShowError] = useState<string | null>(null);

  const seenKeysRef = useRef<Set<string>>(new Set());
  const loadingLockRef = useRef(false);

  const appendUnique = useCallback((incoming: DiscoveredPodcast[], reset = false) => {
    if (reset) {
      seenKeysRef.current = new Set();
    }
    const fresh: DiscoveredPodcast[] = [];
    for (const item of incoming) {
      const k1 = normalizeKey(item.title, item.feedUrl);
      const k2 = normalizeKey(item.title);
      if (seenKeysRef.current.has(k1) || seenKeysRef.current.has(k2)) continue;
      seenKeysRef.current.add(k1);
      seenKeysRef.current.add(k2);
      fresh.push(item);
    }
    if (reset) {
      setItems(fresh);
    } else if (fresh.length > 0) {
      setItems((prev) => [...prev, ...fresh]);
    }
  }, []);

  const loadInitial = useCallback(
    async (isRefresh = false) => {
      if (loadingLockRef.current) return;
      loadingLockRef.current = true;
      if (isRefresh) setRefreshing(true);
      else setLoadingMore(true);

      try {
        const curated = getCuratedForLanguage(language);
        appendUnique(curated, true);
        const chartItems = await fetchLanguagePodcastDiscoverPage(language, 0);
        appendUnique(chartItems, false);
        setPage(1);
      } catch {
        // Keep curated items visible even offline
      } finally {
        loadingLockRef.current = false;
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    [language, appendUnique]
  );

  const loadNextPage = useCallback(async () => {
    if (loadingLockRef.current) return;
    loadingLockRef.current = true;
    setLoadingMore(true);
    try {
      const nextItems = await fetchLanguagePodcastDiscoverPage(language, page);
      appendUnique(nextItems, false);
      setPage((p) => p + 1);
    } catch {
      // Ignore transient network errors
    } finally {
      loadingLockRef.current = false;
      setLoadingMore(false);
    }
  }, [language, page, appendUnique]);

  useEffect(() => {
    setPage(0);
    void loadInitial(false);
  }, [language, loadInitial]);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
      const distFromBottom =
        contentSize.height - (layoutMeasurement.height + contentOffset.y);
      if (distFromBottom < 380 && !loadingLockRef.current) {
        void loadNextPage();
      }
    },
    [loadNextPage]
  );

  const isItemSubscribed = useCallback(
    (item: DiscoveredPodcast) => {
      if (item.feedUrl && subscribedUrls.has(item.feedUrl)) return true;
      return subscribedTitles.has(item.title.trim().toLowerCase());
    },
    [subscribedUrls, subscribedTitles]
  );

  const handleOpenShow = useCallback(async (item: DiscoveredPodcast) => {
    setActiveShow(item);
    setShowEpisodes([]);
    setShowError(null);
    setLoadingShowEpisodes(true);

    try {
      let feedUrl = item.feedUrl;
      let artworkUrl = item.artworkUrl;
      if (!feedUrl && item.appleId) {
        const looked = await lookupApplePodcastFeedUrl(item.appleId);
        if (looked?.feedUrl) {
          feedUrl = looked.feedUrl;
          artworkUrl = looked.artworkUrl || artworkUrl;
          setActiveShow((prev) =>
            prev && prev.id === item.id ? { ...prev, feedUrl, artworkUrl } : prev
          );
        }
      }
      if (!feedUrl) {
        setShowError('未能解析到该播客的 RSS 音频源地址');
        return;
      }

      const tempFeed: PodcastFeed = {
        id: item.id,
        title: item.title,
        author: item.author,
        description: '',
        feedUrl,
        artworkUrl,
        language: item.language,
        category: item.category,
        sortOrder: 999,
        isBuiltin: false,
        source: item.source,
        createdAt: Date.now(),
      };
      const parsed = await fetchFeedEpisodes(tempFeed, { maxEpisodes: 15 });
      setShowEpisodes(parsed.episodes);
      if (parsed.episodes.length === 0) {
        setShowError('该播客暂未拉取到可播放单集');
      }
    } catch (err) {
      setShowError(err instanceof Error ? err.message : '加载播客单集失败');
    } finally {
      setLoadingShowEpisodes(false);
    }
  }, []);

  const { leftCol, rightCol } = useMemo(() => {
    const left: Array<{ item: DiscoveredPodcast; idx: number }> = [];
    const right: Array<{ item: DiscoveredPodcast; idx: number }> = [];
    items.forEach((item, idx) => {
      if (idx % 2 === 0) left.push({ item, idx });
      else right.push({ item, idx });
    });
    return { leftCol: left, rightCol: right };
  }, [items]);

  const renderCard = ({ item, idx }: { item: DiscoveredPodcast; idx: number }) => {
    const subscribed = isItemSubscribed(item);
    const busy = subscribingId === item.id;
    const tallCover = idx % 3 === 0;

    return (
      <Pressable
        key={`${item.id}_${idx}`}
        onPress={() => void handleOpenShow(item)}
        style={[
          styles.card,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: endfield ? 0 : Math.min(20, theme.radiusCard),
          },
          cardShadow,
        ]}
      >
        <View
          style={[
            styles.coverWrap,
            {
              aspectRatio: tallCover ? 0.94 : 1,
              backgroundColor: theme.surfaceSoft,
            },
          ]}
        >
          {item.artworkUrl ? (
            <Image
              source={{ uri: item.artworkUrl }}
              style={styles.fillImg}
              contentFit="cover"
            />
          ) : (
            <LinearGradient
              colors={theme.primaryGradient}
              style={styles.coverFallback}
            >
              <Ionicons name="mic" size={30} color={theme.textOnPrimary} />
            </LinearGradient>
          )}

          {/* Top-left badge */}
          <View
            style={[
              styles.langBadge,
              { backgroundColor: langBadgeColor(item.language) },
            ]}
          >
            <Text style={styles.langBadgeText}>
              {langBadgeLocal(item.language)}
            </Text>
          </View>

          {/* Top-right '+' Subscribe Button */}
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              if (subscribed) {
                Alert.alert(
                  t('pod.subscribed'),
                  t('pod.alreadySubAlert', { title: item.title })
                );
                return;
              }
              if (!busy) {
                void onSubscribeItem(item);
              }
            }}
            hitSlop={8}
            style={[
              styles.addBtn,
              {
                backgroundColor: subscribed
                  ? 'rgba(20, 22, 28, 0.78)'
                  : theme.primary,
                borderColor: subscribed
                  ? 'rgba(255,255,255,0.28)'
                  : 'rgba(255,255,255,0.35)',
              },
            ]}
          >
            {busy ? (
              <ActivityIndicator
                size="small"
                color={subscribed ? '#FFFFFF' : theme.textOnPrimary}
              />
            ) : (
              <Ionicons
                name={subscribed ? 'checkmark' : 'add'}
                size={17}
                color={subscribed ? '#7CE2A6' : theme.textOnPrimary}
              />
            )}
          </Pressable>
        </View>

        <View style={styles.cardBody}>
          <Text
            style={[
              styles.cardTitle,
              { color: theme.textPrimary, fontFamily: theme.fontHeading },
            ]}
            numberOfLines={2}
          >
            {item.title}
          </Text>
          <Text
            style={[styles.cardAuthor, { color: theme.textSecondary }]}
            numberOfLines={1}
          >
            {item.author || t('pod.channelFallback')}
          </Text>
          <View style={styles.cardFooter}>
            <View
              style={[
                styles.catPill,
                { backgroundColor: theme.surfaceSoft },
              ]}
            >
              <Text
                style={[styles.catPillText, { color: theme.textSecondary }]}
                numberOfLines={1}
              >
                {item.category || t('pod.curatedFallback')}
              </Text>
            </View>
            <Text style={[styles.statusHint, { color: theme.textMuted }]}>
              {subscribed ? t('pod.addedHint') : t('pod.tapAddHint')}
            </Text>
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={200}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadInitial(true)}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
      >
        <View style={styles.masonryRow}>
          <View style={styles.masonryCol}>{leftCol.map(renderCard)}</View>
          <View style={styles.masonryCol}>{rightCol.map(renderCard)}</View>
        </View>

        <View style={styles.footerWrap}>
          {loadingMore ? (
            <View style={styles.footerRow}>
              <ActivityIndicator size="small" color={theme.primary} />
              <Text style={[styles.footerText, { color: theme.textSecondary }]}>
                {t('pod.loadingMoreLang', { lang: langBadgeLocal(language) })}
              </Text>
            </View>
          ) : (
            <Pressable
              onPress={() => void loadNextPage()}
              style={[
                styles.loadMoreBtn,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text style={[styles.footerText, { color: theme.textSecondary }]}>
                {t('pod.loadMore')}
              </Text>
            </Pressable>
          )}
        </View>
      </ScrollView>

      {/* Episode Drawer Modal for tapped Podcast Card */}
      <Modal
        visible={Boolean(activeShow)}
        transparent
        animationType="none"
        onRequestClose={() => setActiveShow(null)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setActiveShow(null)}
          />
          {activeShow ? (
            <View
              style={[
                styles.modalSheet,
                {
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.borderStrong,
                  borderRadius: endfield ? 0 : 22,
                },
              ]}
            >
              <View style={styles.modalHeader}>
                <View
                  style={[
                    styles.modalCover,
                    { backgroundColor: theme.surfaceSoft },
                  ]}
                >
                  {activeShow.artworkUrl ? (
                    <Image
                      source={{ uri: activeShow.artworkUrl }}
                      style={styles.fillImg}
                      contentFit="cover"
                    />
                  ) : (
                    <Ionicons name="mic" size={24} color={theme.primary} />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.modalTitle,
                      { color: theme.textPrimary, fontFamily: theme.fontHeading },
                    ]}
                    numberOfLines={2}
                  >
                    {activeShow.title}
                  </Text>
                  <Text
                    style={[styles.modalSub, { color: theme.textSecondary }]}
                    numberOfLines={1}
                  >
                    {activeShow.author} · {activeShow.category}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setActiveShow(null)}
                  hitSlop={8}
                  style={styles.modalClose}
                >
                  <Ionicons name="close" size={21} color={theme.textSecondary} />
                </Pressable>
              </View>

              {/* Subscribe action bar */}
              <Pressable
                disabled={subscribingId === activeShow.id}
                onPress={() => {
                  if (isItemSubscribed(activeShow)) {
                    Alert.alert(
                      t('pod.subscribed'),
                      t('pod.alreadySubAlert', { title: activeShow.title })
                    );
                    return;
                  }
                  void onSubscribeItem(activeShow);
                }}
                style={[
                  styles.modalSubBtn,
                  {
                    backgroundColor: isItemSubscribed(activeShow)
                      ? theme.surfaceSoft
                      : theme.primary,
                    borderColor: theme.border,
                    borderWidth: isItemSubscribed(activeShow) ? 1 : 0,
                  },
                ]}
              >
                <Ionicons
                  name={
                    isItemSubscribed(activeShow)
                      ? 'checkmark-circle'
                      : 'add-circle-outline'
                  }
                  size={17}
                  color={
                    isItemSubscribed(activeShow)
                      ? theme.primary
                      : theme.textOnPrimary
                  }
                />
                <Text
                  style={{
                    color: isItemSubscribed(activeShow)
                      ? theme.textPrimary
                      : theme.textOnPrimary,
                    fontSize: 13,
                    fontWeight: '800',
                  }}
                >
                  {subscribingId === activeShow.id
                    ? t('pod.adding')
                    : isItemSubscribed(activeShow)
                      ? t('pod.alreadyInChannels')
                      : t('pod.joinMyChannels')}
                </Text>
              </Pressable>

              {/* Episodes list */}
              <ScrollView
                style={styles.modalEpisodesScroll}
                contentContainerStyle={{ gap: 8, paddingBottom: 14 }}
                showsVerticalScrollIndicator={false}
              >
                {loadingShowEpisodes ? (
                  <View style={styles.modalCenter}>
                    <ActivityIndicator color={theme.primary} />
                    <Text style={[styles.footerText, { color: theme.textSecondary }]}>
                      {t('pod.loadingEpisodes')}
                    </Text>
                  </View>
                ) : showError ? (
                  <View style={styles.modalCenter}>
                    <Ionicons
                      name="alert-circle-outline"
                      size={26}
                      color={theme.textMuted}
                    />
                    <Text style={[styles.footerText, { color: theme.textSecondary }]}>
                      {showError}
                    </Text>
                  </View>
                ) : (
                  showEpisodes.map((ep) => (
                    <Pressable
                      key={ep.id}
                      onPress={() => {
                        setActiveShow(null);
                        void onPlayEpisode(ep, false);
                      }}
                      style={[
                        styles.epRow,
                        {
                          backgroundColor: theme.surface,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[styles.epTitle, { color: theme.textPrimary }]}
                          numberOfLines={2}
                        >
                          {ep.title}
                        </Text>
                        <Text style={[styles.epMeta, { color: theme.textMuted }]}>
                          {formatPubDateLocal(ep.pubDateMs)}
                          {ep.durationMs > 0
                            ? ` · ${formatDurationMs(ep.durationMs)}`
                            : ''}
                        </Text>
                      </View>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          setActiveShow(null);
                          void onPlayEpisode(ep, true);
                        }}
                        hitSlop={6}
                        style={[
                          styles.bilingualChip,
                          { backgroundColor: theme.primarySoft },
                        ]}
                      >
                        <Ionicons
                          name="language-outline"
                          size={13}
                          color={theme.primary}
                        />
                        <Text
                          style={{
                            color: theme.primary,
                            fontSize: 11,
                            fontWeight: '700',
                          }}
                        >
                          {t('pod.bilingualShort')}
                        </Text>
                      </Pressable>
                    </Pressable>
                  ))
                )}
              </ScrollView>
            </View>
          ) : null}
        </View>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 156,
  },
  masonryRow: {
    flexDirection: 'row',
    gap: 11,
    alignItems: 'flex-start',
  },
  masonryCol: {
    flex: 1,
    gap: 11,
  },
  card: {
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
  coverFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  langBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 999,
  },
  langBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  addBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 4,
  },
  cardBody: {
    padding: 10,
    gap: 4,
  },
  cardTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    lineHeight: 18,
  },
  cardAuthor: {
    fontSize: 11.5,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    gap: 6,
  },
  catPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    maxWidth: '62%',
  },
  catPillText: {
    fontSize: 10,
    fontWeight: '600',
  },
  statusHint: {
    fontSize: 10,
    fontWeight: '600',
  },
  footerWrap: {
    paddingVertical: 18,
    alignItems: 'center',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  loadMoreBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  footerText: {
    fontSize: 12,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(10, 12, 18, 0.56)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    maxHeight: '78%',
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    padding: 16,
    gap: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  modalCover: {
    width: 56,
    height: 56,
    borderRadius: 12,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  modalSub: {
    fontSize: 12,
    marginTop: 3,
  },
  modalClose: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSubBtn: {
    height: 40,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  modalEpisodesScroll: {
    maxHeight: 380,
  },
  modalCenter: {
    paddingVertical: 32,
    alignItems: 'center',
    gap: 8,
  },
  epRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  epTitle: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  epMeta: {
    fontSize: 11,
    marginTop: 3,
  },
  bilingualChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
  },
});
