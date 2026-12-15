import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ScrollView as GHScrollView } from 'react-native-gesture-handler';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { PodcastEpisode, PodcastFeed, PodcastLanguage } from '@/types';
import { PodcastRepo } from '@/db/podcastRepo';
import {
  BuiltinPodcastPreset,
  PODCAST_LIBRARY_CATALOG,
} from '@/services/podcast/podcastCatalog';
import {
  DiscoveredPodcast,
  fetchAppleTopPodcasts,
  fetchFeedEpisodes,
  lookupApplePodcastFeedUrl,
  podcastEpisodeToTrackMeta,
  searchItunesPodcasts,
  searchPodcastIndex,
} from '@/services/podcast/podcastApis';
import { useAppStore } from '@/store/useAppStore';
import { formatDurationMs } from '@/theme/tokens';
import { getCardShadow, useTheme } from '@/theme/themes';
import { StaticSegmented } from './StaticTabs';
import { PodcastMasonryFeed } from './PodcastMasonryFeed';

type SubFilter = 'all' | 'zh' | 'en' | 'ja' | 'library';
type LibraryCategory =
  | 'all_curated'
  | 'zh_tech'
  | 'zh_ent'
  | 'en'
  | 'ja'
  | 'charts';

export interface PodcastTabViewProps {
  onLockParentPager?: (locked: boolean) => void;
  topInset?: number;
}

function formatPubDate(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms);
  const now = Date.now();
  const diffDays = Math.floor((now - ms) / (24 * 3600 * 1000));
  if (diffDays <= 0) return '今天';
  if (diffDays === 1) return '昨天';
  if (diffDays < 7) return `${diffDays}天前`;
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function langLabel(lang: PodcastLanguage): string {
  if (lang === 'en') return 'EN 英语';
  if (lang === 'ja') return 'JA 日语';
  if (lang === 'zh') return 'ZH 中文';
  return '播客';
}

function langBadgeBg(lang: PodcastLanguage): string {
  if (lang === 'zh') return 'rgba(26, 158, 108, 0.9)';
  if (lang === 'ja') return 'rgba(232, 92, 102, 0.88)';
  return 'rgba(102, 86, 224, 0.88)';
}

export const PodcastTabView: React.FC<PodcastTabViewProps> = ({
  onLockParentPager,
  topInset = 0,
}) => {
  const theme = useTheme();
  const cardShadow = getCardShadow(theme);

  const settings = useAppStore((s) => s.settings);
  const playTrack = useAppStore((s) => s.playTrack);
  const setPlayerModalVisible = useAppStore((s) => s.setPlayerModalVisible);

  const [subFilter, setSubFilter] = useState<SubFilter>('all');
  const [libraryCategory, setLibraryCategory] =
    useState<LibraryCategory>('all_curated');
  const [feeds, setFeeds] = useState<PodcastFeed[]>([]);
  const [selectedFeedId, setSelectedFeedId] = useState<string | null>(null);
  const [episodesByFeed, setEpisodesByFeed] = useState<Record<string, PodcastEpisode[]>>({});
  const [loadingEpisodes, setLoadingEpisodes] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Discover state (Apple Marketing Tools RSS + Podcast Index)
  const [chartCountry, setChartCountry] = useState<'cn' | 'us' | 'gb' | 'jp'>('cn');
  const [discoverList, setDiscoverList] = useState<DiscoveredPodcast[]>([]);
  const [discoverQuery, setDiscoverQuery] = useState('');
  const [loadingDiscover, setLoadingDiscover] = useState(false);
  const [subscribingId, setSubscribingId] = useState<string | null>(null);

  // Ensure parent pager is always unlocked on unmount or sub-tab switch
  useEffect(() => {
    onLockParentPager?.(false);
    return () => {
      onLockParentPager?.(false);
    };
  }, [subFilter, onLockParentPager]);

  // Custom Order & RSS Manager Modal
  const [manageVisible, setManageVisible] = useState(false);
  const [customRssUrl, setCustomRssUrl] = useState('');
  const [addingRss, setAddingRss] = useState(false);

  const loadFeedsAndEpisodes = useCallback(async (force = false) => {
    if (force) setRefreshing(true);
    else setLoadingEpisodes(true);

    try {
      const savedFeeds = await PodcastRepo.listFeeds();
      setFeeds(savedFeeds);

      // Load top feeds in parallel batches so initial render is fast
      const targetFeeds = savedFeeds.slice(0, 12);
      const nextMap: Record<string, PodcastEpisode[]> = {};
      await Promise.all(
        targetFeeds.map(async (f) => {
          try {
            const ch = await fetchFeedEpisodes(f, {
              forceRefresh: force,
              maxEpisodes: 8,
            });
            nextMap[f.id] = ch.episodes;
          } catch {
            nextMap[f.id] = [];
          }
        })
      );
      setEpisodesByFeed((prev) => ({ ...prev, ...nextMap }));
    } finally {
      setLoadingEpisodes(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadFeedsAndEpisodes(false);
  }, [loadFeedsAndEpisodes]);

  // Ensure selected single feed loads fresh episodes if not loaded yet
  useEffect(() => {
    if (!selectedFeedId) return;
    if (episodesByFeed[selectedFeedId]?.length) return;
    const feed = feeds.find((f) => f.id === selectedFeedId);
    if (!feed) return;
    void fetchFeedEpisodes(feed, { maxEpisodes: 15 })
      .then((ch) => {
        setEpisodesByFeed((prev) => ({ ...prev, [feed.id]: ch.episodes }));
      })
      .catch(() => {});
  }, [selectedFeedId, feeds, episodesByFeed]);

  // Load Apple Marketing Tools RSS chart when viewing charts inside Library
  const loadAppleChart = useCallback(async (country: 'cn' | 'us' | 'gb' | 'jp') => {
    setLoadingDiscover(true);
    try {
      const items = await fetchAppleTopPodcasts(country, 20);
      setDiscoverList(items);
    } catch {
      setDiscoverList([]);
    } finally {
      setLoadingDiscover(false);
    }
  }, []);

  useEffect(() => {
    if (
      subFilter === 'library' &&
      libraryCategory === 'charts' &&
      !discoverQuery.trim()
    ) {
      void loadAppleChart(chartCountry);
    }
  }, [subFilter, libraryCategory, chartCountry, discoverQuery, loadAppleChart]);

  const handleDiscoverSearch = async () => {
    const q = discoverQuery.trim();
    if (!q) {
      if (libraryCategory === 'charts') {
        void loadAppleChart(chartCountry);
      }
      return;
    }
    setLibraryCategory('charts');
    setLoadingDiscover(true);
    try {
      const searchCountry: 'cn' | 'us' | 'gb' | 'jp' =
        /[\u4e00-\u9fff]/.test(q) ? 'cn' : /[\u3040-\u30ff]/.test(q) ? 'jp' : chartCountry;
      const [itunesRes, piRes] = await Promise.all([
        searchItunesPodcasts(q, searchCountry, 15).catch(() => []),
        settings.podcastIndexApiKey && settings.podcastIndexApiSecret
          ? searchPodcastIndex(
              q,
              settings.podcastIndexApiKey,
              settings.podcastIndexApiSecret,
              15
            ).catch(() => [])
          : Promise.resolve([]),
      ]);
      // Merge & deduplicate by feedUrl
      const seen = new Set<string>();
      const merged: DiscoveredPodcast[] = [];
      for (const item of [...piRes, ...itunesRes]) {
        const key = item.feedUrl || item.id;
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(item);
      }
      setDiscoverList(merged);
    } finally {
      setLoadingDiscover(false);
    }
  };

  const handleTogglePresetSubscription = async (preset: BuiltinPodcastPreset) => {
    const existing = feeds.find((f) => f.feedUrl === preset.feedUrl);
    setSubscribingId(preset.id);
    try {
      if (existing) {
        await PodcastRepo.removeFeed(existing.id);
        const updated = await PodcastRepo.listFeeds();
        setFeeds(updated);
        if (selectedFeedId === existing.id) setSelectedFeedId(null);
        return;
      }

      const added = await PodcastRepo.addOrUpdateFeed({
        id: preset.id,
        title: preset.title,
        author: preset.author,
        description: preset.description,
        feedUrl: preset.feedUrl,
        artworkUrl: preset.artworkUrl,
        language: preset.language,
        category: preset.category,
        source: 'builtin',
      });
      const updated = await PodcastRepo.listFeeds();
      setFeeds(updated);
      try {
        const ch = await fetchFeedEpisodes(added, { maxEpisodes: 10 });
        setEpisodesByFeed((prev) => ({ ...prev, [added.id]: ch.episodes }));
      } catch {
        // Feed will retry when selected or refreshed
      }
    } catch (err) {
      Alert.alert(
        '操作失败',
        err instanceof Error ? err.message : '无法更新订阅状态'
      );
    } finally {
      setSubscribingId(null);
    }
  };

  const handleSubscribeDiscovered = async (item: DiscoveredPodcast) => {
    setSubscribingId(item.id);
    try {
      let feedUrl = item.feedUrl;
      let artworkUrl = item.artworkUrl;
      if (!feedUrl && item.appleId) {
        const looked = await lookupApplePodcastFeedUrl(item.appleId);
        if (!looked?.feedUrl) {
          Alert.alert('暂无法获取 RSS', '该节目未公开标准 RSS 音频源。');
          return;
        }
        feedUrl = looked.feedUrl;
        artworkUrl = looked.artworkUrl || artworkUrl;
      }
      if (!feedUrl) return;

      const added = await PodcastRepo.addOrUpdateFeed({
        title: item.title,
        author: item.author,
        feedUrl,
        artworkUrl,
        language: item.language,
        category: item.category,
        source: item.source,
      });

      const updatedFeeds = await PodcastRepo.listFeeds();
      setFeeds(updatedFeeds);
      try {
        const ch = await fetchFeedEpisodes(added, { maxEpisodes: 10 });
        setEpisodesByFeed((prev) => ({ ...prev, [added.id]: ch.episodes }));
      } catch {
        // Ignore immediate fetch failure
      }
      Alert.alert(
        '订阅成功',
        `已将「${added.title}」加入「全部 → 我的播客频道」（原顺序不变）。`
      );
    } catch (err) {
      Alert.alert(
        '订阅失败',
        err instanceof Error ? err.message : '解析 RSS 失败'
      );
    } finally {
      setSubscribingId(null);
    }
  };

  const handleAddCustomRss = async () => {
    const url = customRssUrl.trim();
    if (!url || !/^https?:\/\//i.test(url)) {
      Alert.alert('无效链接', '请输入以 http:// 或 https:// 开头的播客 RSS 链接。');
      return;
    }
    setAddingRss(true);
    try {
      const ch = await fetchFeedEpisodes({ feedUrl: url }, { forceRefresh: true, maxEpisodes: 10 });
      if (ch.episodes.length === 0) {
        Alert.alert('未发现音频单集', '该 RSS 源中未解析出可播放音频。');
        return;
      }
      const added = await PodcastRepo.addOrUpdateFeed({
        title: ch.title,
        author: ch.author,
        description: ch.description,
        feedUrl: url,
        artworkUrl: ch.artworkUrl,
        language: ch.language,
        category: '自定义 RSS',
        source: 'custom',
      });
      const updated = await PodcastRepo.listFeeds();
      setFeeds(updated);
      setEpisodesByFeed((prev) => ({ ...prev, [added.id]: ch.episodes }));
      setCustomRssUrl('');
      Alert.alert('添加成功', `已订阅「${added.title}」（${ch.episodes.length} 期单集）`);
    } catch (err) {
      Alert.alert('解析失败', err instanceof Error ? err.message : '无法读取该 RSS');
    } finally {
      setAddingRss(false);
    }
  };

  const handleReorderFeed = async (
    index: number,
    action: 'top' | 'up' | 'down'
  ) => {
    const next = [...feeds];
    if (action === 'top' && index > 0) {
      const [moved] = next.splice(index, 1);
      next.unshift(moved);
    } else if (action === 'up' && index > 0) {
      [next[index - 1], next[index]] = [next[index], next[index - 1]];
    } else if (action === 'down' && index < next.length - 1) {
      [next[index + 1], next[index]] = [next[index], next[index + 1]];
    } else {
      return;
    }
    setFeeds(next);
    await PodcastRepo.saveCustomOrder(next.map((f) => f.id));
  };

  const handleDeleteFeed = async (feed: PodcastFeed) => {
    await PodcastRepo.removeFeed(feed.id);
    const updated = await PodcastRepo.listFeeds();
    setFeeds(updated);
    if (selectedFeedId === feed.id) setSelectedFeedId(null);
  };

  const visibleFeeds = useMemo(() => {
    if (subFilter === 'zh') return feeds.filter((f) => f.language === 'zh');
    if (subFilter === 'en') return feeds.filter((f) => f.language === 'en');
    if (subFilter === 'ja') return feeds.filter((f) => f.language === 'ja');
    return feeds;
  }, [feeds, subFilter]);

  const curatedLibraryList = useMemo(() => {
    const q = discoverQuery.trim().toLowerCase();
    return PODCAST_LIBRARY_CATALOG.filter((item) => {
      if (libraryCategory === 'zh_tech' && item.libraryGroup !== 'zh_tech') {
        return false;
      }
      if (libraryCategory === 'zh_ent' && item.libraryGroup !== 'zh_ent') {
        return false;
      }
      if (libraryCategory === 'en' && item.language !== 'en') return false;
      if (libraryCategory === 'ja' && item.language !== 'ja') return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.author.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [libraryCategory, discoverQuery]);

  // Assemble episodes strictly respecting the user's custom podcast order
  const displayedEpisodes = useMemo(() => {
    if (selectedFeedId) {
      return episodesByFeed[selectedFeedId] ?? [];
    }
    const list: PodcastEpisode[] = [];
    // Round-robin first 3 episodes per feed in user's exact custom sort order
    for (let round = 0; round < 3; round++) {
      for (const feed of visibleFeeds) {
        const ep = episodesByFeed[feed.id]?.[round];
        if (ep) list.push(ep);
      }
    }
    return list;
  }, [visibleFeeds, selectedFeedId, episodesByFeed]);

  const handlePlayEpisode = (ep: PodcastEpisode) => {
    const queue = displayedEpisodes.map(podcastEpisodeToTrackMeta);
    const meta = podcastEpisodeToTrackMeta(ep);
    void playTrack(meta, queue.length > 0 ? queue : [meta]);
    setPlayerModalVisible(true);
  };

  const handlePlayMasonryEpisode = async (
    ep: PodcastEpisode,
    openSubtitles: boolean
  ) => {
    const meta = podcastEpisodeToTrackMeta(ep);
    await playTrack(meta, [meta]);
    if (openSubtitles) {
      void useAppStore.getState().translateCurrentPodcast(false);
    }
    setPlayerModalVisible(true);
  };

  const subscribedUrls = useMemo(
    () => new Set(feeds.map((f) => f.feedUrl)),
    [feeds]
  );

  const subscribedTitles = useMemo(
    () => new Set(feeds.map((f) => f.title.trim().toLowerCase())),
    [feeds]
  );

  return (
    <View
      style={[
        styles.root,
        topInset > 0 ? { paddingTop: topInset } : undefined,
      ]}
    >
      {/* Clean Static Sub-filter Pills: All / ZH / EN / JA / Library + Sort Manager */}
      <View style={styles.subBarWrap}>
        <View style={styles.subBarFlexRow}>
          <StaticSegmented<SubFilter>
            options={[
              { id: 'all', label: '全部' },
              { id: 'zh', label: '中文' },
              { id: 'en', label: '英语' },
              { id: 'ja', label: '日语' },
              { id: 'library', label: '播客库' },
            ]}
            activeId={subFilter}
            onChange={(next) => {
              setSubFilter(next);
              if (next !== 'library') setSelectedFeedId(null);
            }}
            theme={theme}
            height={34}
            compact
            style={{ flex: 1 }}
          />
          <Pressable
            onPress={() => setManageVisible(true)}
            style={styles.sortPlainBtn}
            hitSlop={6}
          >
            <Ionicons name="swap-vertical" size={16} color={theme.primary} />
            <Text style={[styles.subPillText, { color: theme.primary }]}>
              排序
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={{ flex: 1 }}>
      {subFilter === 'library' ? (
        /* Curated Multi-language Podcast Library + Apple 4-Region Charts & Search */
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.discoverSearchRow}>
            <TextInput
              style={[
                styles.discoverInput,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
              value={discoverQuery}
              onChangeText={setDiscoverQuery}
              placeholder="筛选播客库，或点搜索查全球播客..."
              placeholderTextColor={theme.textMuted}
              returnKeyType="search"
              onSubmitEditing={() => void handleDiscoverSearch()}
            />
            <Pressable
              onPress={() => void handleDiscoverSearch()}
              style={[styles.discoverSearchBtn, { backgroundColor: theme.primary }]}
            >
              <Text style={{ color: theme.textOnPrimary, fontWeight: '700', fontSize: 13 }}>
                全网搜
              </Text>
            </Pressable>
          </View>

          <GHScrollView
            horizontal
            nestedScrollEnabled
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.libCategoryRow}
            onTouchStart={() => onLockParentPager?.(true)}
            onTouchEnd={() => onLockParentPager?.(false)}
            onTouchCancel={() => onLockParentPager?.(false)}
            onScrollBeginDrag={() => onLockParentPager?.(true)}
            onScrollEndDrag={() => onLockParentPager?.(false)}
            onMomentumScrollEnd={() => onLockParentPager?.(false)}
          >
            {(
              [
                { id: 'all_curated', label: `精选全部 (${PODCAST_LIBRARY_CATALOG.length})` },
                { id: 'zh_tech', label: '中文 · 科技商业' },
                { id: 'zh_ent', label: '中文 · 游戏影视' },
                { id: 'en', label: '英语精选' },
                { id: 'ja', label: '日语精选' },
                { id: 'charts', label: 'Apple 实时榜' },
              ] as const
            ).map((cat) => {
              const active = libraryCategory === cat.id;
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => {
                    setLibraryCategory(cat.id);
                    if (cat.id === 'charts') {
                      setDiscoverQuery('');
                    }
                  }}
                  style={[
                    styles.libCatChip,
                    {
                      backgroundColor: active ? theme.primary : theme.surface,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: active ? theme.textOnPrimary : theme.textSecondary,
                      fontSize: 12,
                      fontWeight: '700',
                    }}
                  >
                    {cat.label}
                  </Text>
                </Pressable>
              );
            })}
          </GHScrollView>

          {libraryCategory === 'charts' ? (
            <>
              <View style={styles.countryRow}>
                {(
                  [
                    { id: 'cn', label: '中国榜' },
                    { id: 'us', label: '美国榜' },
                    { id: 'gb', label: '英国榜' },
                    { id: 'jp', label: '日本榜' },
                  ] as const
                ).map((c) => {
                  const active = chartCountry === c.id;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => {
                        setDiscoverQuery('');
                        setChartCountry(c.id);
                      }}
                      style={[
                        styles.countryChip,
                        {
                          backgroundColor: active ? theme.primary : theme.surface,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? theme.textOnPrimary : theme.textSecondary,
                          fontSize: 12,
                          fontWeight: '700',
                        }}
                      >
                        {c.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {loadingDiscover ? (
                <View style={styles.centerBox}>
                  <ActivityIndicator color={theme.primary} size="large" />
                  <Text style={[styles.hintText, { color: theme.textSecondary }]}>
                    正在拉取 Apple 实时播客榜单...
                  </Text>
                </View>
              ) : (
                <View style={styles.episodeList}>
                  {discoverList.map((item, idx) => {
                    const alreadySub = Boolean(
                      item.feedUrl && subscribedUrls.has(item.feedUrl)
                    );
                    const busy = subscribingId === item.id;
                    return (
                      <View
                        key={`${item.id}_${idx}`}
                        style={[
                          styles.discoverCard,
                          {
                            backgroundColor: theme.surface,
                            borderColor: theme.border,
                            borderRadius: Math.min(20, theme.radiusCard),
                          },
                          cardShadow,
                        ]}
                      >
                        <View
                          style={[
                            styles.epCover,
                            { backgroundColor: theme.surfaceSoft },
                          ]}
                        >
                          {item.artworkUrl ? (
                            <Image
                              source={{ uri: item.artworkUrl }}
                              style={styles.fillImg}
                              contentFit="cover"
                            />
                          ) : (
                            <Ionicons name="mic" size={22} color={theme.primary} />
                          )}
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[styles.epTitle, { color: theme.textPrimary }]}
                            numberOfLines={1}
                          >
                            {idx + 1}. {item.title}
                          </Text>
                          <Text
                            style={[styles.epMeta, { color: theme.textSecondary }]}
                            numberOfLines={1}
                          >
                            {item.author} · {item.category}
                          </Text>
                        </View>
                        <Pressable
                          disabled={alreadySub || busy}
                          onPress={() => void handleSubscribeDiscovered(item)}
                          style={[
                            styles.subActionBtn,
                            {
                              backgroundColor: alreadySub
                                ? theme.surfaceSoft
                                : theme.primary,
                            },
                          ]}
                        >
                          <Text
                            style={{
                              color: alreadySub
                                ? theme.textMuted
                                : theme.textOnPrimary,
                              fontSize: 12,
                              fontWeight: '700',
                            }}
                          >
                            {busy ? '订阅中' : alreadySub ? '已订阅' : '+ 订阅'}
                          </Text>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              )}
            </>
          ) : (
            <View style={styles.episodeList}>
              {curatedLibraryList.length === 0 ? (
                <View style={styles.centerBox}>
                  <Ionicons name="search-outline" size={32} color={theme.textMuted} />
                  <Text style={[styles.hintText, { color: theme.textSecondary }]}>
                    精选库未匹配到「{discoverQuery}」，可点右上角「全网搜」查找
                  </Text>
                </View>
              ) : (
                curatedLibraryList.map((preset) => {
                  const alreadySub = subscribedUrls.has(preset.feedUrl);
                  const busy = subscribingId === preset.id;
                  return (
                    <View
                      key={preset.id}
                      style={[
                        styles.discoverCard,
                        {
                          backgroundColor: theme.surface,
                          borderColor: alreadySub ? theme.borderStrong : theme.border,
                          borderRadius: Math.min(20, theme.radiusCard),
                        },
                        cardShadow,
                      ]}
                    >
                      <View
                        style={[
                          styles.epCover,
                          { backgroundColor: theme.surfaceSoft },
                        ]}
                      >
                        <Image
                          source={{ uri: preset.artworkUrl }}
                          style={styles.fillImg}
                          contentFit="cover"
                        />
                        <View
                          style={[
                            styles.langBadge,
                            { backgroundColor: langBadgeBg(preset.language) },
                          ]}
                        >
                          <Text style={styles.langBadgeText}>
                            {preset.language.toUpperCase()}
                          </Text>
                        </View>
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text
                          style={[styles.epTitle, { color: theme.textPrimary }]}
                          numberOfLines={1}
                        >
                          {preset.title}
                        </Text>
                        <Text
                          style={[styles.epMeta, { color: theme.textSecondary }]}
                          numberOfLines={1}
                        >
                          {preset.author} · {preset.category}
                        </Text>
                        <Text
                          style={[styles.libDesc, { color: theme.textMuted }]}
                          numberOfLines={2}
                        >
                          {preset.description}
                        </Text>
                      </View>
                      <Pressable
                        disabled={busy}
                        onPress={() => void handleTogglePresetSubscription(preset)}
                        style={[
                          styles.subActionBtn,
                          {
                            backgroundColor: alreadySub
                              ? theme.surfaceSoft
                              : theme.primary,
                            borderWidth: alreadySub ? 1 : 0,
                            borderColor: theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: alreadySub
                              ? theme.textSecondary
                              : theme.textOnPrimary,
                            fontSize: 12,
                            fontWeight: '700',
                          }}
                        >
                          {busy ? '...' : alreadySub ? '已订阅' : '+ 订阅'}
                        </Text>
                      </Pressable>
                    </View>
                  );
                })
              )}
            </View>
          )}
        </ScrollView>
      ) : subFilter === 'zh' || subFilter === 'en' || subFilter === 'ja' ? (
        /* Infinite Masonry Discovery Stream for 中文 / 英语 / 日语 with '+' subscribe */
        <PodcastMasonryFeed
          language={subFilter}
          subscribedUrls={subscribedUrls}
          subscribedTitles={subscribedTitles}
          subscribingId={subscribingId}
          onSubscribeItem={handleSubscribeDiscovered}
          onPlayEpisode={handlePlayMasonryEpisode}
        />
      ) : (
        /* '全部' tab: preserved original My Podcasts Shelf + Ordered Episodes Stream */
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadFeedsAndEpisodes(true)}
              tintColor={theme.primary}
              colors={[theme.primary]}
            />
          }
        >
          {/* Horizontal My Podcasts Shelf (respecting custom sort order) */}
          <View style={styles.sectionHeader}>
            <Text
              style={[
                styles.sectionTitle,
                { color: theme.textPrimary, fontFamily: theme.fontHeading },
              ]}
            >
              我的播客频道（{visibleFeeds.length}）
            </Text>
            <Pressable onPress={() => setManageVisible(true)} hitSlop={8}>
              <Text style={[styles.sectionLink, { color: theme.primary }]}>
                排序 / 添加 RSS
              </Text>
            </Pressable>
          </View>

          {visibleFeeds.length === 0 ? (
            <View
              style={[
                styles.emptyChannelCard,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                  borderRadius: Math.min(20, theme.radiusCard),
                },
                cardShadow,
              ]}
            >
              <Ionicons name="library-outline" size={26} color={theme.primary} />
              <Text style={[styles.emptyChannelTitle, { color: theme.textPrimary }]}>
                暂无已订阅播客频道
              </Text>
              <Text style={[styles.hintText, { color: theme.textSecondary }]}>
                可在中文 / 英语 / 日语瀑布流卡片点「+」，或进入播客库一键订阅
              </Text>
              <Pressable
                onPress={() => {
                  setSubFilter('library');
                  setLibraryCategory('all_curated');
                }}
                style={[styles.goLibraryBtn, { backgroundColor: theme.primary }]}
              >
                <Text style={{ color: theme.textOnPrimary, fontSize: 12.5, fontWeight: '700' }}>
                  进入播客库挑选
                </Text>
              </Pressable>
            </View>
          ) : (
            <GHScrollView
              horizontal
              nestedScrollEnabled
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.channelRow}
              onTouchStart={() => onLockParentPager?.(true)}
              onTouchEnd={() => onLockParentPager?.(false)}
              onTouchCancel={() => onLockParentPager?.(false)}
              onScrollBeginDrag={() => onLockParentPager?.(true)}
              onScrollEndDrag={() => onLockParentPager?.(false)}
              onMomentumScrollEnd={() => onLockParentPager?.(false)}
            >
              {visibleFeeds.map((feed) => {
                const selected = selectedFeedId === feed.id;
                return (
                  <Pressable
                    key={feed.id}
                    onPress={() =>
                      setSelectedFeedId(selected ? null : feed.id)
                    }
                    style={styles.channelItem}
                  >
                    <View
                      style={[
                        styles.channelCoverWrap,
                        {
                          borderColor: selected ? theme.primary : theme.border,
                          borderWidth: selected ? 2.5 : 1,
                          backgroundColor: theme.surfaceSoft,
                        },
                        cardShadow,
                      ]}
                    >
                      {feed.artworkUrl ? (
                        <Image
                          source={{ uri: feed.artworkUrl }}
                          style={styles.fillImg}
                          contentFit="cover"
                        />
                      ) : (
                        <LinearGradient
                          colors={theme.primaryGradient}
                          style={styles.fillCenter}
                        >
                          <Ionicons name="mic" size={26} color={theme.textOnPrimary} />
                        </LinearGradient>
                      )}
                      <View
                        style={[
                          styles.langBadge,
                          {
                            backgroundColor: langBadgeBg(feed.language),
                          },
                        ]}
                      >
                        <Text style={styles.langBadgeText}>
                          {feed.language.toUpperCase()}
                        </Text>
                      </View>
                    </View>
                    <Text
                      style={[
                        styles.channelName,
                        {
                          color: selected ? theme.primary : theme.textPrimary,
                          fontWeight: selected ? '800' : '600',
                        },
                      ]}
                      numberOfLines={2}
                    >
                      {feed.title}
                    </Text>
                  </Pressable>
                );
              })}
            </GHScrollView>
          )}

          {/* Latest Episodes Feed */}
          <View style={[styles.sectionHeader, { marginTop: 6 }]}>
            <Text
              style={[
                styles.sectionTitle,
                { color: theme.textPrimary, fontFamily: theme.fontHeading },
              ]}
            >
              {selectedFeedId
                ? `${feeds.find((f) => f.id === selectedFeedId)?.title ?? ''} · 最新单集`
                : '最新单集（按你的播客顺序）'}
            </Text>
            {selectedFeedId ? (
              <Pressable onPress={() => setSelectedFeedId(null)} hitSlop={8}>
                <Text style={[styles.sectionLink, { color: theme.primary }]}>
                  查看全部
                </Text>
              </Pressable>
            ) : null}
          </View>

          {loadingEpisodes && displayedEpisodes.length === 0 ? (
            <View style={styles.centerBox}>
              <ActivityIndicator color={theme.primary} size="large" />
              <Text style={[styles.hintText, { color: theme.textSecondary }]}>
                正在拉取 BBC / NPR / NHK 等最新播客单集...
              </Text>
            </View>
          ) : displayedEpisodes.length === 0 ? (
            <View style={styles.centerBox}>
              <Ionicons name="radio-outline" size={34} color={theme.textMuted} />
              <Text style={[styles.hintText, { color: theme.textSecondary }]}>
                暂未拉取到单集，下拉刷新或切换其他播客频道
              </Text>
            </View>
          ) : (
            <View style={styles.episodeList}>
              {displayedEpisodes.map((ep) => (
                <Pressable
                  key={ep.id}
                  onPress={() => handlePlayEpisode(ep)}
                  style={({ pressed }) => [
                    styles.episodeCard,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                      borderRadius: Math.min(20, theme.radiusCard),
                      opacity: pressed ? 0.92 : 1,
                    },
                    cardShadow,
                  ]}
                >
                  <View
                    style={[
                      styles.epCover,
                      { backgroundColor: theme.surfaceSoft },
                    ]}
                  >
                    {ep.coverUrl ? (
                      <Image
                        source={{ uri: ep.coverUrl }}
                        style={styles.fillImg}
                        contentFit="cover"
                        transition={150}
                      />
                    ) : (
                      <Ionicons name="mic" size={24} color={theme.primary} />
                    )}
                    <View style={styles.epPlayOverlay}>
                      <Ionicons name="play" size={12} color="#FFFFFF" />
                    </View>
                  </View>

                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={styles.epTopMeta}>
                      <View
                        style={[
                          styles.epLangChip,
                          {
                            backgroundColor:
                              ep.language === 'zh'
                                ? theme.successSoft
                                : ep.language === 'ja'
                                  ? theme.coralSoft
                                  : theme.primarySoft,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.epLangText,
                            {
                              color:
                                ep.language === 'zh'
                                  ? theme.success
                                  : ep.language === 'ja'
                                    ? theme.coral
                                    : theme.primary,
                            },
                          ]}
                        >
                          {langLabel(ep.language)}
                        </Text>
                      </View>
                      <Text
                        style={[styles.epShowName, { color: theme.textSecondary }]}
                        numberOfLines={1}
                      >
                        {ep.feedTitle}
                      </Text>
                      {ep.transcripts.length > 0 ? (
                        <View
                          style={[
                            styles.epLangChip,
                            { backgroundColor: theme.successSoft },
                          ]}
                        >
                          <Text
                            style={[styles.epLangText, { color: theme.success }]}
                          >
                            字幕
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    <Text
                      style={[
                        styles.epTitle,
                        { color: theme.textPrimary, fontFamily: theme.fontHeading },
                      ]}
                      numberOfLines={2}
                    >
                      {ep.title}
                    </Text>

                    <View style={styles.epFooter}>
                      <Text style={[styles.epMeta, { color: theme.textMuted }]}>
                        {formatPubDate(ep.pubDateMs)}
                        {ep.durationMs > 0 ? ` · ${formatDurationMs(ep.durationMs)}` : ''}
                      </Text>
                      <View style={styles.bilingualHint}>
                        <Ionicons
                          name={ep.language === 'zh' ? 'document-text-outline' : 'language'}
                          size={12}
                          color={theme.primary}
                        />
                        <Text style={[styles.bilingualHintText, { color: theme.primary }]}>
                          {ep.language === 'zh' ? '中文字幕' : '双语翻译'}
                        </Text>
                      </View>
                    </View>
                  </View>
                </Pressable>
              ))}
            </View>
          )}
        </ScrollView>
      )}
      </View>

      {/* Custom Order & Add RSS Modal */}
      <Modal
        visible={manageVisible}
        transparent
        animationType="none"
        onRequestClose={() => setManageVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setManageVisible(false)}
          />
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: theme.surfaceElevated,
                borderTopColor: theme.borderStrong,
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text
                style={[
                  styles.modalTitle,
                  { color: theme.textPrimary, fontFamily: theme.fontHeading },
                ]}
              >
                自定义播客顺序与 RSS 订阅
              </Text>
              <Pressable onPress={() => setManageVisible(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={theme.textPrimary} />
              </Pressable>
            </View>

            {/* Add custom RSS input */}
            <View style={styles.rssAddRow}>
              <TextInput
                style={[
                  styles.discoverInput,
                  {
                    backgroundColor: theme.surfaceSoft,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  },
                ]}
                value={customRssUrl}
                onChangeText={setCustomRssUrl}
                placeholder="粘贴任意播客 RSS 链接（https://...）"
                placeholderTextColor={theme.textMuted}
                autoCapitalize="none"
              />
              <Pressable
                disabled={addingRss}
                onPress={() => void handleAddCustomRss()}
                style={[
                  styles.discoverSearchBtn,
                  {
                    backgroundColor: theme.primary,
                    opacity: addingRss ? 0.6 : 1,
                  },
                ]}
              >
                <Text style={{ color: theme.textOnPrimary, fontWeight: '700', fontSize: 13 }}>
                  {addingRss ? '解析中' : '添加'}
                </Text>
              </Pressable>
            </View>

            <ScrollView
              style={{ flex: 1, marginTop: 10 }}
              showsVerticalScrollIndicator={false}
            >
              {feeds.map((feed, idx) => (
                <View
                  key={feed.id}
                  style={[
                    styles.orderRow,
                    {
                      backgroundColor: theme.surfaceSoft,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.orderIndex,
                      { color: theme.primary, fontFamily: theme.fontMono },
                    ]}
                  >
                    {String(idx + 1).padStart(2, '0')}
                  </Text>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[styles.orderName, { color: theme.textPrimary }]}
                      numberOfLines={1}
                    >
                      {feed.title}
                    </Text>
                    <Text style={[styles.orderSub, { color: theme.textSecondary }]}>
                      {langLabel(feed.language)} · {feed.author}
                    </Text>
                  </View>

                  <View style={styles.orderActions}>
                    <Pressable
                      onPress={() => void handleReorderFeed(idx, 'top')}
                      style={styles.orderBtn}
                      hitSlop={6}
                    >
                      <Ionicons
                        name="arrow-up-circle-outline"
                        size={19}
                        color={idx === 0 ? theme.textMuted : theme.primary}
                      />
                    </Pressable>
                    <Pressable
                      onPress={() => void handleReorderFeed(idx, 'up')}
                      style={styles.orderBtn}
                      hitSlop={6}
                    >
                      <Ionicons
                        name="chevron-up"
                        size={19}
                        color={idx === 0 ? theme.textMuted : theme.textPrimary}
                      />
                    </Pressable>
                    <Pressable
                      onPress={() => void handleReorderFeed(idx, 'down')}
                      style={styles.orderBtn}
                      hitSlop={6}
                    >
                      <Ionicons
                        name="chevron-down"
                        size={19}
                        color={
                          idx === feeds.length - 1
                            ? theme.textMuted
                            : theme.textPrimary
                        }
                      />
                    </Pressable>
                    <Pressable
                      onPress={() => void handleDeleteFeed(feed)}
                      style={styles.orderBtn}
                      hitSlop={6}
                    >
                      <Ionicons name="trash-outline" size={17} color={theme.danger} />
                    </Pressable>
                  </View>
                </View>
              ))}

              <Pressable
                onPress={async () => {
                  await PodcastRepo.resetDefaults();
                  await loadFeedsAndEpisodes(true);
                }}
                style={[
                  styles.resetBtn,
                  {
                    backgroundColor: theme.surfaceSoft,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={[styles.resetBtnText, { color: theme.textSecondary }]}>
                  恢复默认 BBC / NPR / NHK 精选与排序
                </Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  subBarWrap: {
    paddingHorizontal: 16,
    marginTop: 2,
    marginBottom: 6,
  },
  subBarFlexRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sortIconBtn: {
    height: 34,
    paddingHorizontal: 11,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  subBarContent: {
    paddingHorizontal: 16,
    alignItems: 'center',
    gap: 8,
  },
  subPill: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  subPillText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 28,
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 15.5,
    fontWeight: '800',
  },
  sectionLink: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  channelRow: {
    gap: 12,
    paddingVertical: 2,
  },
  channelItem: {
    width: 86,
    alignItems: 'center',
  },
  channelCoverWrap: {
    width: 82,
    height: 82,
    borderRadius: 18,
    overflow: 'hidden',
    position: 'relative',
  },
  langBadge: {
    position: 'absolute',
    top: 5,
    left: 5,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  langBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '900',
  },
  channelName: {
    fontSize: 11.5,
    marginTop: 6,
    textAlign: 'center',
    lineHeight: 15,
  },
  episodeList: {
    gap: 10,
  },
  episodeCard: {
    flexDirection: 'row',
    padding: 11,
    borderWidth: 1,
    gap: 12,
    alignItems: 'center',
  },
  epCover: {
    width: 66,
    height: 66,
    borderRadius: 14,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  epPlayOverlay: {
    position: 'absolute',
    right: 5,
    bottom: 5,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(18, 16, 28, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  epTopMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  epLangChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  epLangText: {
    fontSize: 10,
    fontWeight: '800',
  },
  epShowName: {
    fontSize: 11.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  epTitle: {
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 19,
  },
  epFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  epMeta: {
    fontSize: 11,
  },
  bilingualHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  bilingualHintText: {
    fontSize: 11,
    fontWeight: '700',
  },
  discoverSearchRow: {
    flexDirection: 'row',
    gap: 8,
  },
  discoverInput: {
    flex: 1,
    height: 40,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    fontSize: 13.5,
  },
  discoverSearchBtn: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  countryChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  discoverCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderWidth: 1,
    gap: 11,
  },
  subActionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  centerBox: {
    paddingVertical: 56,
    alignItems: 'center',
    gap: 10,
  },
  hintText: {
    fontSize: 13,
    textAlign: 'center',
  },
  fillImg: {
    width: '100%',
    height: '100%',
  },
  fillCenter: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 14, 24, 0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    height: '76%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    padding: 18,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  rssAddRow: {
    flexDirection: 'row',
    gap: 8,
  },
  orderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 11,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 8,
    gap: 10,
  },
  orderIndex: {
    width: 24,
    fontSize: 12,
    fontWeight: '800',
  },
  orderName: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  orderSub: {
    fontSize: 11,
    marginTop: 2,
  },
  orderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  orderBtn: {
    padding: 5,
  },
  resetBtn: {
    marginTop: 8,
    marginBottom: 20,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
  },
  resetBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  sortPlainBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    height: 34,
  },
  libCategoryRow: {
    gap: 8,
    paddingRight: 8,
  },
  libCatChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  libDesc: {
    fontSize: 11,
    lineHeight: 15,
    marginTop: 1,
  },
  emptyChannelCard: {
    padding: 18,
    borderWidth: 1,
    alignItems: 'center',
    gap: 8,
  },
  emptyChannelTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  goLibraryBtn: {
    marginTop: 4,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
  },
});
