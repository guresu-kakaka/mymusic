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
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { PodcastEpisode, PodcastFeed, PodcastLanguage } from '@/types';
import { PodcastRepo } from '@/db/podcastRepo';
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

type SubFilter = 'all' | 'en' | 'ja' | 'discover';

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

export const PodcastTabView: React.FC = () => {
  const theme = useTheme();
  const cardShadow = getCardShadow(theme);

  const settings = useAppStore((s) => s.settings);
  const playTrack = useAppStore((s) => s.playTrack);
  const setPlayerModalVisible = useAppStore((s) => s.setPlayerModalVisible);

  const [subFilter, setSubFilter] = useState<SubFilter>('all');
  const [feeds, setFeeds] = useState<PodcastFeed[]>([]);
  const [selectedFeedId, setSelectedFeedId] = useState<string | null>(null);
  const [episodesByFeed, setEpisodesByFeed] = useState<Record<string, PodcastEpisode[]>>({});
  const [loadingEpisodes, setLoadingEpisodes] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Discover state (Apple Marketing Tools RSS + Podcast Index)
  const [chartCountry, setChartCountry] = useState<'us' | 'gb' | 'jp'>('us');
  const [discoverList, setDiscoverList] = useState<DiscoveredPodcast[]>([]);
  const [discoverQuery, setDiscoverQuery] = useState('');
  const [loadingDiscover, setLoadingDiscover] = useState(false);
  const [subscribingId, setSubscribingId] = useState<string | null>(null);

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

  // Load Apple Marketing Tools RSS chart when entering discover view
  const loadAppleChart = useCallback(async (country: 'us' | 'gb' | 'jp') => {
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
    if (subFilter === 'discover' && !discoverQuery.trim()) {
      void loadAppleChart(chartCountry);
    }
  }, [subFilter, chartCountry, discoverQuery, loadAppleChart]);

  const handleDiscoverSearch = async () => {
    const q = discoverQuery.trim();
    if (!q) {
      void loadAppleChart(chartCountry);
      return;
    }
    setLoadingDiscover(true);
    try {
      const [itunesRes, piRes] = await Promise.all([
        searchItunesPodcasts(q, chartCountry, 15).catch(() => []),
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
      Alert.alert('订阅成功', `已将「${added.title}」加入你的播客列表顶部。`);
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
    if (subFilter === 'en') return feeds.filter((f) => f.language === 'en');
    if (subFilter === 'ja') return feeds.filter((f) => f.language === 'ja');
    return feeds;
  }, [feeds, subFilter]);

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

  const subscribedUrls = useMemo(
    () => new Set(feeds.map((f) => f.feedUrl)),
    [feeds]
  );

  return (
    <View style={styles.root}>
      {/* Sub-filter Pills: All / EN / JA / Apple & PodcastIndex Discover + Sort Manager */}
      <View style={styles.subBarWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.subBarContent}
        >
          {(
            [
              { id: 'all', label: '全部播客' },
              { id: 'en', label: '英语 EN' },
              { id: 'ja', label: '日语 JA' },
              { id: 'discover', label: 'Apple 榜单发现' },
            ] as Array<{ id: SubFilter; label: string }>
          ).map((tab) => {
            const active = subFilter === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => {
                  setSubFilter(tab.id);
                  if (tab.id !== 'discover') setSelectedFeedId(null);
                }}
                style={[
                  styles.subPill,
                  {
                    backgroundColor: active ? theme.primarySoft : theme.surfaceGlass,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.subPillText,
                    { color: active ? theme.primary : theme.textSecondary },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}

          <Pressable
            onPress={() => setManageVisible(true)}
            style={[
              styles.subPill,
              {
                backgroundColor: theme.surfaceGlass,
                borderColor: theme.borderStrong,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
              },
            ]}
          >
            <Ionicons name="swap-vertical" size={13} color={theme.primary} />
            <Text style={[styles.subPillText, { color: theme.primary }]}>
              自定义顺序
            </Text>
          </Pressable>
        </ScrollView>
      </View>

      {subFilter === 'discover' ? (
        /* Apple Marketing Tools RSS + Podcast Index Discovery View */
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
              placeholder="搜索 Apple / Podcast Index 全球播客..."
              placeholderTextColor={theme.textMuted}
              returnKeyType="search"
              onSubmitEditing={() => void handleDiscoverSearch()}
            />
            <Pressable
              onPress={() => void handleDiscoverSearch()}
              style={[styles.discoverSearchBtn, { backgroundColor: theme.primary }]}
            >
              <Text style={{ color: theme.textOnPrimary, fontWeight: '700', fontSize: 13 }}>
                搜索
              </Text>
            </Pressable>
          </View>

          <View style={styles.countryRow}>
            {(
              [
                { id: 'us', label: '美国 Apple 榜' },
                { id: 'gb', label: '英国 Apple 榜' },
                { id: 'jp', label: '日本 Apple 榜' },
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
                正在拉取 Apple Marketing Tools 实时播客榜单...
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
        </ScrollView>
      ) : (
        /* Subscribed Feeds Shelf + Ordered Episodes Stream */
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

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.channelRow}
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
                        transition={160}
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
                          backgroundColor:
                            feed.language === 'ja'
                              ? 'rgba(232, 92, 102, 0.88)'
                              : 'rgba(102, 86, 224, 0.88)',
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
          </ScrollView>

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
                              ep.language === 'ja'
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
                                ep.language === 'ja' ? theme.coral : theme.primary,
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
                          name="language"
                          size={12}
                          color={theme.primary}
                        />
                        <Text style={[styles.bilingualHintText, { color: theme.primary }]}>
                          双语翻译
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

      {/* Custom Order & Add RSS Modal */}
      <Modal
        visible={manageVisible}
        transparent
        animationType="slide"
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
    height: 40,
    justifyContent: 'center',
    marginBottom: 4,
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
});
