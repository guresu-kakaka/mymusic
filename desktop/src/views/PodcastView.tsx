import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Flame,
  Loader2,
  Mic,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Rss,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useDesktopStore } from '../store/useDesktopStore';
import {
  PcDiscoveredPodcast,
  PodcastEpisodeItem,
  PodcastFeedItem,
  PodcastLanguage,
  TrackItem,
} from '../types';
import { formatDurationMs } from '../utils/lrcParser';

type PodcastSubTab = 'all' | 'charts' | 'zh' | 'en' | 'ja' | 'library';
type LibraryCategory = 'all_curated' | 'zh_tech' | 'zh_ent' | 'en' | 'ja' | 'charts';
type ChartCountry = 'cn' | 'us' | 'gb' | 'jp';

const MEDAL_COLORS = ['#F6C453', '#CBD5E1', '#E59866'];

function formatPubDate(ms: number): string {
  if (!ms) return '';
  const diffDays = Math.floor((Date.now() - ms) / (24 * 3600 * 1000));
  if (diffDays <= 0) return '今天';
  if (diffDays === 1) return '昨天';
  if (diffDays < 7) return `${diffDays} 天前`;
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function langBadgeColor(lang: PodcastLanguage): string {
  if (lang === 'zh') return 'rgba(26, 158, 108, 0.9)';
  if (lang === 'ja') return 'rgba(220, 82, 96, 0.9)';
  return 'rgba(102, 86, 224, 0.9)';
}

function langLabel(lang: PodcastLanguage): string {
  if (lang === 'zh') return '中文';
  if (lang === 'ja') return '日语';
  return '英语';
}

function episodeToTrack(ep: PodcastEpisodeItem): TrackItem {
  return {
    id: `builtin_podcast::${ep.id}`,
    pluginId: 'builtin_podcast',
    externalId: ep.id,
    title: ep.title,
    artist: ep.feedTitle,
    album: ep.feedAuthor || '播客节目',
    durationMs: ep.durationMs,
    coverUrl: ep.coverUrl,
    qualityTag: 'PODCAST',
    extra: {
      isPodcast: true,
      audioUrl: ep.audioUrl,
      language: ep.language,
      feedId: ep.feedId,
      feedTitle: ep.feedTitle,
      description: ep.description,
      pubDateMs: ep.pubDateMs,
    },
  };
}

/**
 * PC Podcast View — 1:1 aligned with Mobile PodcastTabView + PodcastMasonryFeed logic:
 * - Tabs: 全部 | 热播榜 | 中文 | 英语 | 日语 | 播客库 + 排序与 RSS 管理弹窗
 * - '全部': My Subscribed Channels in custom order + Hot Podcast Quick Strip + Ordered Episodes Stream
 * - '热播榜': 4-Region Apple Podcasts Real-Time Top 50 (华语 CN / 美区 US / 英区 GB / 日语 JP)
 * - '中文/英语/日语': Curated + Apple Top 50 + Infinite iTunes Topic Discovery card grid
 * - Clicking any show opens the Show Episode Drawer Modal (browse & play any of latest 15 episodes + subscribe)
 */
export const PodcastView: React.FC = () => {
  const podcastFeeds = useDesktopStore((s) => s.podcastFeeds);
  const setPodcastFeeds = useDesktopStore((s) => s.setPodcastFeeds);
  const playTrack = useDesktopStore((s) => s.playTrack);
  const showToast = useDesktopStore((s) => s.showToast);

  const [tab, setTab] = useState<PodcastSubTab>('all');
  const [selectedFeedId, setSelectedFeedId] = useState<string | null>(null);
  const [episodesByFeed, setEpisodesByFeed] = useState<Record<string, PodcastEpisodeItem[]>>({});
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);

  // Hot Charts state (4-Region Apple Podcasts)
  const [chartCountry, setChartCountry] = useState<ChartCountry>('cn');
  const [chartItems, setChartItems] = useState<PcDiscoveredPodcast[]>([]);
  const [loadingChart, setLoadingChart] = useState(false);
  const [quickChartShows, setQuickChartShows] = useState<
    Array<PcDiscoveredPodcast & { rank: number; regionLabel: string }>
  >([]);

  // Paginated Language Discovery state (1:1 Mobile PodcastMasonryFeed)
  const [langItems, setLangItems] = useState<PcDiscoveredPodcast[]>([]);
  const [langPage, setLangPage] = useState(0);
  const [loadingLang, setLoadingLang] = useState(false);
  const seenLangKeysRef = useRef<Set<string>>(new Set());

  // Library & Search state (1:1 Mobile LibraryCategory)
  const [catalog, setCatalog] = useState<PodcastFeedItem[]>([]);
  const [libraryCategory, setLibraryCategory] = useState<LibraryCategory>('all_curated');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PcDiscoveredPodcast[]>([]);
  const [searching, setSearching] = useState(false);

  // Show Episode Drawer Modal (1:1 Mobile Show Drawer when tapping any show)
  const [activeShow, setActiveShow] = useState<PcDiscoveredPodcast | null>(null);
  const [showEpisodes, setShowEpisodes] = useState<PodcastEpisodeItem[]>([]);
  const [loadingShowEpisodes, setLoadingShowEpisodes] = useState(false);
  const [showError, setShowError] = useState<string | null>(null);

  // Channel Order & Custom RSS Manager Modal (1:1 Mobile Sort/RSS Modal)
  const [manageOpen, setManageOpen] = useState(false);
  const [rssInput, setRssInput] = useState('');
  const [addingRss, setAddingRss] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const subscribedUrls = useMemo(
    () => new Set(podcastFeeds.map((f) => f.feedUrl)),
    [podcastFeeds]
  );
  const subscribedTitles = useMemo(
    () => new Set(podcastFeeds.map((f) => f.title.trim().toLowerCase())),
    [podcastFeeds]
  );

  const isSubscribed = useCallback(
    (item: { feedUrl?: string; title: string }) =>
      Boolean(
        (item.feedUrl && subscribedUrls.has(item.feedUrl)) ||
          subscribedTitles.has(item.title.trim().toLowerCase())
      ),
    [subscribedUrls, subscribedTitles]
  );

  // Load curated catalog & compact multi-region Hot Podcast preview strip on mount
  useEffect(() => {
    if (!window.onkyo) return;
    void window.onkyo.getPodcastCatalog().then(setCatalog).catch(() => {});

    let alive = true;
    Promise.all([
      window.onkyo.fetchPodcastChart('cn', 5).catch(() => []),
      window.onkyo.fetchPodcastChart('us', 5).catch(() => []),
      window.onkyo.fetchPodcastChart('jp', 5).catch(() => []),
    ]).then(([cn, us, jp]) => {
      if (!alive) return;
      const merged: Array<PcDiscoveredPodcast & { rank: number; regionLabel: string }> = [];
      for (let i = 0; i < 4; i++) {
        if (cn[i]) merged.push({ ...cn[i], rank: i + 1, regionLabel: '华语榜' });
        if (us[i]) merged.push({ ...us[i], rank: i + 1, regionLabel: '英语榜' });
        if (jp[i]) merged.push({ ...jp[i], rank: i + 1, regionLabel: '日语榜' });
      }
      setQuickChartShows(merged);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Load episodes for subscribed channels (respecting user's custom sort order, 1:1 with Mobile)
  const loadSubscribedEpisodes = useCallback(
    async (force = false) => {
      if (!window.onkyo || podcastFeeds.length === 0) return;
      setLoadingEpisodes(true);
      try {
        const targets = selectedFeedId
          ? podcastFeeds.filter((f) => f.id === selectedFeedId)
          : podcastFeeds.slice(0, 12);
        const nextMap: Record<string, PodcastEpisodeItem[]> = {};
        await Promise.all(
          targets.map(async (f) => {
            try {
              const res = await window.onkyo.fetchPodcastEpisodes(
                f,
                force,
                selectedFeedId ? 15 : 8
              );
              nextMap[f.id] = res.episodes;
            } catch {
              nextMap[f.id] = [];
            }
          })
        );
        setEpisodesByFeed((prev) => ({ ...prev, ...nextMap }));
      } finally {
        setLoadingEpisodes(false);
      }
    },
    [podcastFeeds, selectedFeedId]
  );

  useEffect(() => {
    if (tab === 'all') {
      void loadSubscribedEpisodes(false);
    }
  }, [tab, loadSubscribedEpisodes]);

  // 1:1 Mobile ordered episodes stream: ordered by user's custom podcast channel order!
  const displayedEpisodes = useMemo(() => {
    if (selectedFeedId) {
      return episodesByFeed[selectedFeedId] || [];
    }
    // Interleave round-robin in user's exact channel order (1st episode of each feed, then 2nd, etc.)
    const result: PodcastEpisodeItem[] = [];
    const perFeed = podcastFeeds.map((f) => episodesByFeed[f.id] || []);
    const maxLen = Math.max(0, ...perFeed.map((arr) => arr.length));
    for (let round = 0; round < maxLen; round++) {
      for (const arr of perFeed) {
        if (arr[round]) result.push(arr[round]);
      }
    }
    return result;
  }, [episodesByFeed, podcastFeeds, selectedFeedId]);

  // Load 4-region Apple Podcasts Hot Charts
  const loadRegionChart = useCallback(async (country: ChartCountry) => {
    if (!window.onkyo) return;
    setLoadingChart(true);
    try {
      const list = await window.onkyo.fetchPodcastChart(country, 50);
      setChartItems(list);
    } catch {
      setChartItems([]);
    } finally {
      setLoadingChart(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'charts' || (tab === 'library' && libraryCategory === 'charts' && !searchQuery.trim())) {
      void loadRegionChart(chartCountry);
    }
  }, [tab, libraryCategory, chartCountry, searchQuery, loadRegionChart]);

  // Language Discovery Tabs (中文 / 英语 / 日语): curated + Apple regional Top 50 + infinite iTunes pages
  const appendUniqueLangItems = useCallback(
    (incoming: PcDiscoveredPodcast[], reset = false) => {
      if (reset) seenLangKeysRef.current = new Set();
      const fresh: PcDiscoveredPodcast[] = [];
      for (const it of incoming) {
        const k1 = (it.feedUrl || it.title).trim().toLowerCase();
        const k2 = it.title.trim().toLowerCase();
        if (seenLangKeysRef.current.has(k1) || seenLangKeysRef.current.has(k2)) continue;
        seenLangKeysRef.current.add(k1);
        seenLangKeysRef.current.add(k2);
        fresh.push(it);
      }
      if (reset) setLangItems(fresh);
      else if (fresh.length > 0) setLangItems((prev) => [...prev, ...fresh]);
    },
    []
  );

  const loadLangInitial = useCallback(
    async (lang: 'zh' | 'en' | 'ja') => {
      const curated: PcDiscoveredPodcast[] = catalog
        .filter((c) => c.language === lang)
        .map((c) => ({
          id: c.id,
          title: c.title,
          author: c.author,
          artworkUrl: c.artworkUrl,
          feedUrl: c.feedUrl,
          language: c.language,
          category: c.category,
          description: c.description,
        }));
      appendUniqueLangItems(curated, true);
      setLangPage(0);
      if (!window.onkyo) return;
      setLoadingLang(true);
      try {
        const page0 = await window.onkyo.fetchPodcastDiscoverPage(lang, 0);
        appendUniqueLangItems(page0, false);
        setLangPage(1);
      } finally {
        setLoadingLang(false);
      }
    },
    [catalog, appendUniqueLangItems]
  );

  const loadLangMore = async (lang: 'zh' | 'en' | 'ja') => {
    if (!window.onkyo || loadingLang) return;
    setLoadingLang(true);
    try {
      const next = await window.onkyo.fetchPodcastDiscoverPage(lang, langPage);
      appendUniqueLangItems(next, false);
      setLangPage((p) => p + 1);
    } finally {
      setLoadingLang(false);
    }
  };

  useEffect(() => {
    if (tab === 'zh' || tab === 'en' || tab === 'ja') {
      void loadLangInitial(tab);
    }
  }, [tab, loadLangInitial]);

  // Open Show Episode Drawer Modal (1:1 Mobile tap-show -> browse latest 15 episodes!)
  const handleOpenShowDrawer = async (item: PcDiscoveredPodcast) => {
    setActiveShow(item);
    setShowEpisodes([]);
    setShowError(null);
    setLoadingShowEpisodes(true);
    try {
      if (!window.onkyo) throw new Error('桌面播客服务未就绪');
      if (item.feedUrl) {
        const res = await window.onkyo.fetchPodcastEpisodes(
          {
            id: item.id,
            title: item.title,
            author: item.author,
            feedUrl: item.feedUrl,
            artworkUrl: item.artworkUrl,
            language: item.language,
            category: item.category,
          },
          false,
          15
        );
        setShowEpisodes(res.episodes);
        if (res.episodes.length === 0) setShowError('该播客暂未解析到可播放单集');
      } else {
        const res = await window.onkyo.resolvePodcastLatest(item);
        setActiveShow((prev) =>
          prev && prev.id === item.id ? { ...prev, feedUrl: res.feedUrl } : prev
        );
        setShowEpisodes(res.episodes);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '加载单集失败';
      setShowError(msg.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, ''));
    } finally {
      setLoadingShowEpisodes(false);
    }
  };

  const handlePlayEpisodeList = (ep: PodcastEpisodeItem, list: PodcastEpisodeItem[]) => {
    const track = episodeToTrack(ep);
    const queue = list.map(episodeToTrack);
    void playTrack(track, queue.length > 0 ? queue : [track]);
  };

  const handleQuickPlayLatest = async (item: PcDiscoveredPodcast) => {
    if (!window.onkyo) return;
    setBusyId(`play_${item.id}`);
    try {
      const res = await window.onkyo.resolvePodcastLatest(item);
      if (res.tracks.length > 0) {
        await playTrack(res.tracks[0], res.tracks);
        showToast(`正在播放《${item.title}》最新一集`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '无法加载该播客单集';
      showToast(msg.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, ''));
    } finally {
      setBusyId(null);
    }
  };

  const handleSubscribe = async (item: PcDiscoveredPodcast) => {
    if (!window.onkyo) return;
    setBusyId(`sub_${item.id}`);
    try {
      const updated = await window.onkyo.subscribeDiscoveredPodcast(item);
      await setPodcastFeeds(updated);
      showToast(`已将「${item.title}」加入「全部 → 我的播客频道」`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '订阅失败';
      showToast(msg.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, ''));
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleCatalogSub = async (preset: PodcastFeedItem) => {
    const existing = podcastFeeds.find((f) => f.feedUrl === preset.feedUrl);
    if (existing) {
      const next = podcastFeeds.filter((f) => f.id !== existing.id);
      await setPodcastFeeds(next);
      if (selectedFeedId === existing.id) setSelectedFeedId(null);
      showToast(`已取消订阅「${preset.title}」`);
    } else {
      await setPodcastFeeds([...podcastFeeds, preset]);
      showToast(`已将「${preset.title}」加入「全部 → 我的播客频道」`);
    }
  };

  const handleMoveFeed = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= podcastFeeds.length) return;
    const copy = [...podcastFeeds];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    await setPodcastFeeds(copy);
  };

  const handleRemoveFeed = async (feed: PodcastFeedItem) => {
    if (!window.confirm(`确定取消订阅播客「${feed.title}」吗？`)) return;
    const next = podcastFeeds.filter((f) => f.id !== feed.id);
    await setPodcastFeeds(next);
    if (selectedFeedId === feed.id) setSelectedFeedId(null);
    showToast(`已取消订阅「${feed.title}」`);
  };

  const handleAddRss = async () => {
    const url = rssInput.trim();
    if (!url || !window.onkyo) return;
    setAddingRss(true);
    try {
      const { feeds, added } = await window.onkyo.addCustomPodcastRss(url);
      await setPodcastFeeds(feeds);
      setRssInput('');
      showToast(`已添加自定义 RSS 播客「${added.title}」`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'RSS 解析失败';
      showToast(msg.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, ''));
    } finally {
      setAddingRss(false);
    }
  };

  const handleGlobalSearch = async () => {
    const q = searchQuery.trim();
    if (!q || !window.onkyo) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    try {
      const res = await window.onkyo.searchPodcasts(q, chartCountry);
      setSearchResults(res);
    } finally {
      setSearching(false);
    }
  };

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((item) => {
      if (libraryCategory !== 'all_curated' && libraryCategory !== 'charts') {
        if (item.libraryGroup !== libraryCategory) return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.author.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q)
      );
    });
  }, [catalog, libraryCategory, searchQuery]);

  const renderRankedList = (items: PcDiscoveredPodcast[]) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {items.map((item, idx) => {
        const already = isSubscribed(item);
        const isPlayBusy = busyId === `play_${item.id}`;
        const isSubBusy = busyId === `sub_${item.id}`;

        return (
          <div
            key={`${item.id}_${idx}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              padding: '11px 14px',
              borderRadius: 'var(--radius-card)',
              border: '1px solid var(--border)',
              background: 'var(--surface)',
            }}
          >
            <div
              style={{
                width: 28,
                textAlign: 'center',
                fontFamily: 'var(--font-mono)',
                fontSize: 16,
                fontWeight: 900,
                color: MEDAL_COLORS[idx] || 'var(--text-muted)',
                flexShrink: 0,
              }}
            >
              {idx + 1}
            </div>

            <div
              onClick={() => void handleOpenShowDrawer(item)}
              style={{
                width: 56,
                height: 56,
                borderRadius: 12,
                overflow: 'hidden',
                background: 'var(--surface-soft)',
                flexShrink: 0,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {item.artworkUrl ? (
                <img
                  src={item.artworkUrl}
                  alt=""
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  loading="lazy"
                />
              ) : (
                <Mic size={22} color="var(--primary)" />
              )}
            </div>

            <div
              style={{ flex: 1, minWidth: 0, cursor: 'pointer' }}
              onClick={() => void handleOpenShowDrawer(item)}
            >
              <div
                style={{
                  fontWeight: 800,
                  fontSize: 14.5,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {item.title}
              </div>
              <div
                style={{
                  fontSize: 12.5,
                  color: 'var(--text-secondary)',
                  marginTop: 3,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {item.author || item.category} · {item.category} · 点击查看全部单集
              </div>
            </div>

            <button
              className="btn-secondary"
              style={{ height: 32, fontSize: 12 }}
              disabled={isPlayBusy}
              onClick={() => void handleQuickPlayLatest(item)}
            >
              {isPlayBusy ? (
                <Loader2 size={13} style={{ animation: 'vinylSpin 0.9s linear infinite' }} />
              ) : (
                <Play size={13} fill="currentColor" />
              )}
              <span>{isPlayBusy ? '解析中...' : '播最新集'}</span>
            </button>

            <button
              className={already ? 'btn-secondary' : 'btn-primary'}
              style={{ height: 32, fontSize: 12 }}
              disabled={isSubBusy || already}
              onClick={() => void handleSubscribe(item)}
            >
              {already ? <Check size={13} /> : <Plus size={13} />}
              <span>{isSubBusy ? '...' : already ? '已订阅' : '订阅'}</span>
            </button>
          </div>
        );
      })}
    </div>
  );

  return (
    <div>
      {/* Header & Top Sub-Tabs (1:1 aligned with Mobile PodcastTabView) */}
      <div className="section-header" style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Radio size={22} color="var(--primary)" />
          <h1 style={{ margin: 0, fontSize: 22, fontFamily: 'var(--font-heading)' }}>
            播客 · 多语种精听与热播榜
          </h1>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {tab === 'all' && (
            <button
              className="btn-secondary"
              style={{ height: 32, fontSize: 12.5 }}
              disabled={loadingEpisodes}
              onClick={() => void loadSubscribedEpisodes(true)}
            >
              <RefreshCw
                size={13}
                style={loadingEpisodes ? { animation: 'vinylSpin 0.9s linear infinite' } : undefined}
              />
              <span>刷新单集</span>
            </button>
          )}
          <button
            className="btn-secondary"
            style={{ height: 32, fontSize: 12.5 }}
            onClick={() => setManageOpen(true)}
          >
            <ArrowUpDown size={13} />
            <span>排序 / 管理 RSS</span>
          </button>
        </div>
      </div>

      <div className="chip-row" style={{ marginBottom: 18 }}>
        {(
          [
            { id: 'all', label: '全部' },
            { id: 'charts', label: '🔥 热播榜' },
            { id: 'zh', label: '中文' },
            { id: 'en', label: '英语' },
            { id: 'ja', label: '日语' },
            { id: 'library', label: '播客库' },
          ] as Array<{ id: PodcastSubTab; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            className={`chip ${tab === item.id ? 'active' : ''}`}
            onClick={() => {
              setTab(item.id);
              if (item.id !== 'library') setSelectedFeedId(null);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: 全部 (My Subscribed Channels in Custom Order + Hot Charts Strip + Ordered Episodes) */}
      {tab === 'all' && (
        <div>
          <div className="section-header">
            <h2 className="section-title" style={{ fontSize: 16 }}>
              我的播客频道（{podcastFeeds.length}）
            </h2>
            <div style={{ display: 'flex', gap: 8 }}>
              {selectedFeedId && (
                <button
                  className="btn-secondary"
                  style={{ height: 28, fontSize: 12 }}
                  onClick={() => setSelectedFeedId(null)}
                >
                  查看全部频道单集
                </button>
              )}
              <button
                className="btn-secondary"
                style={{ height: 28, fontSize: 12 }}
                onClick={() => setManageOpen(true)}
              >
                排序或添加 RSS
              </button>
            </div>
          </div>

          {podcastFeeds.length === 0 ? (
            <div
              style={{
                padding: '32px 20px',
                borderRadius: 'var(--radius-card)',
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                textAlign: 'center',
                marginBottom: 22,
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 14.5 }}>暂无已订阅播客频道</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 6 }}>
                可在 中文 / 英语 / 日语 卡片点「+」，或进入播客库 / 热播榜一键订阅
              </div>
              <button
                className="btn-primary"
                style={{ marginTop: 14 }}
                onClick={() => setTab('library')}
              >
                进入播客库挑选
              </button>
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                gap: 12,
                overflowX: 'auto',
                paddingBottom: 10,
                marginBottom: 22,
              }}
            >
              {podcastFeeds.map((feed) => {
                const selected = selectedFeedId === feed.id;
                return (
                  <div
                    key={feed.id}
                    onClick={() => setSelectedFeedId(selected ? null : feed.id)}
                    style={{
                      width: 124,
                      flexShrink: 0,
                      padding: 9,
                      borderRadius: 'var(--radius-card)',
                      border: selected
                        ? '1.5px solid var(--primary)'
                        : '1px solid var(--border)',
                      background: selected ? 'var(--primary-soft)' : 'var(--surface)',
                      cursor: 'pointer',
                    }}
                  >
                    <div
                      style={{
                        position: 'relative',
                        width: '100%',
                        aspectRatio: '1',
                        borderRadius: 10,
                        overflow: 'hidden',
                        background: 'var(--surface-soft)',
                        marginBottom: 8,
                      }}
                    >
                      {feed.artworkUrl ? (
                        <img
                          src={feed.artworkUrl}
                          alt=""
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          loading="lazy"
                        />
                      ) : (
                        <div
                          style={{
                            width: '100%',
                            height: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Mic size={24} color="var(--primary)" />
                        </div>
                      )}
                      <span
                        style={{
                          position: 'absolute',
                          left: 6,
                          bottom: 6,
                          padding: '1px 6px',
                          borderRadius: 5,
                          background: langBadgeColor(feed.language),
                          color: '#FFFFFF',
                          fontSize: 10,
                          fontWeight: 800,
                        }}
                      >
                        {feed.language.toUpperCase()}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: 12.5,
                        fontWeight: selected ? 800 : 600,
                        color: selected ? 'var(--accent-text)' : 'var(--text-primary)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {feed.title}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Compact Multi-Region Podcast Hot Charts Strip */}
          {quickChartShows.length > 0 && (
            <div style={{ marginBottom: 24 }}>
              <div className="section-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Flame size={17} color="var(--primary)" />
                  <h2 className="section-title" style={{ fontSize: 16 }}>
                    播客热播榜 · 华语 / 英语 / 日语
                  </h2>
                </div>
                <button
                  className="btn-secondary"
                  style={{ height: 28, fontSize: 12 }}
                  onClick={() => setTab('charts')}
                >
                  完整热播榜 ›
                </button>
              </div>

              <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 6 }}>
                {quickChartShows.map((show, idx) => (
                  <div
                    key={`qpod_${show.id}_${idx}`}
                    onClick={() => void handleOpenShowDrawer(show)}
                    style={{
                      width: 244,
                      flexShrink: 0,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: 10,
                      borderRadius: 'var(--radius-btn)',
                      border: '1px solid var(--border)',
                      background: 'var(--surface)',
                      cursor: 'pointer',
                    }}
                  >
                    <img
                      src={show.artworkUrl}
                      alt=""
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 9,
                        objectFit: 'cover',
                        flexShrink: 0,
                      }}
                      loading="lazy"
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 10.5, fontWeight: 800, color: 'var(--accent-text)' }}>
                        {show.regionLabel} TOP {show.rank}
                      </div>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {show.title}
                      </div>
                      <div
                        style={{
                          fontSize: 11.5,
                          color: 'var(--text-secondary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {show.author || show.category}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Ordered Episodes Stream (respects custom channel sort order) */}
          <div className="section-header">
            <h2 className="section-title" style={{ fontSize: 16 }}>
              {selectedFeedId
                ? `「${podcastFeeds.find((f) => f.id === selectedFeedId)?.title || ''}」最新单集`
                : '最新单集（按你的播客顺序）'}
            </h2>
          </div>

          {loadingEpisodes && displayedEpisodes.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>
              正在拉取 BBC / NPR / NHK / 中文播客最新单集...
            </div>
          ) : displayedEpisodes.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
              暂未拉取到单集，可点击右上角「刷新单集」或切换其他播客频道
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {displayedEpisodes.map((ep) => (
                <div
                  key={ep.id}
                  onClick={() => handlePlayEpisodeList(ep, displayedEpisodes)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    padding: '12px 14px',
                    borderRadius: 'var(--radius-card)',
                    border: '1px solid var(--border)',
                    background: 'var(--surface)',
                    cursor: 'pointer',
                  }}
                >
                  <div
                    style={{
                      width: 58,
                      height: 58,
                      borderRadius: 10,
                      overflow: 'hidden',
                      background: 'var(--surface-soft)',
                      flexShrink: 0,
                    }}
                  >
                    {ep.coverUrl ? (
                      <img
                        src={ep.coverUrl}
                        alt=""
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        loading="lazy"
                      />
                    ) : (
                      <div
                        style={{
                          width: '100%',
                          height: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Mic size={22} color="var(--primary)" />
                      </div>
                    )}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 14,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {ep.title}
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--text-secondary)',
                        marginTop: 3,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <span
                        style={{
                          padding: '1px 5px',
                          borderRadius: 4,
                          background: langBadgeColor(ep.language),
                          color: '#FFF',
                          fontSize: 10,
                          fontWeight: 700,
                        }}
                      >
                        {ep.language.toUpperCase()}
                      </span>
                      <span style={{ fontWeight: 600 }}>{ep.feedTitle}</span>
                      {ep.pubDateMs > 0 && <span>· {formatPubDate(ep.pubDateMs)}</span>}
                      {ep.durationMs > 0 && <span>· {formatDurationMs(ep.durationMs)}</span>}
                    </div>
                    {ep.description && (
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--text-muted)',
                          marginTop: 4,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {ep.description}
                      </div>
                    )}
                  </div>

                  <button
                    className="play-main-btn"
                    style={{ width: 38, height: 38, flexShrink: 0 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePlayEpisodeList(ep, displayedEpisodes);
                    }}
                  >
                    <Play size={16} fill="currentColor" style={{ marginLeft: 2 }} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: 热播榜 (Apple 4-Region Top 50) */}
      {tab === 'charts' && (
        <div>
          <div className="chip-row" style={{ marginBottom: 16 }}>
            {(
              [
                { id: 'cn', label: '华语热播榜 (CN)' },
                { id: 'us', label: '美区英语榜 (US)' },
                { id: 'gb', label: '英区英语榜 (UK)' },
                { id: 'jp', label: '日语热播榜 (JP)' },
              ] as Array<{ id: ChartCountry; label: string }>
            ).map((c) => (
              <button
                key={c.id}
                className={`chip ${chartCountry === c.id ? 'active' : ''}`}
                onClick={() => setChartCountry(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>

          {loadingChart ? (
            <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-secondary)' }}>
              正在拉取 Apple 实时播客热播榜...
            </div>
          ) : (
            renderRankedList(chartItems)
          )}
        </div>
      )}

      {/* TABS 3-5: 中文 / 英语 / 日语 (1:1 Mobile PodcastMasonryFeed Card Grid + Infinite Load More) */}
      {(tab === 'zh' || tab === 'en' || tab === 'ja') && (
        <div>
          <div className="track-cards-grid" style={{ marginBottom: 20 }}>
            {langItems.map((item, idx) => {
              const already = isSubscribed(item);
              const isSubBusy = busyId === `sub_${item.id}`;
              return (
                <div
                  key={`${tab}_${item.id}_${idx}`}
                  className="track-card"
                  onClick={() => void handleOpenShowDrawer(item)}
                >
                  <div className="track-card-cover">
                    {item.artworkUrl ? (
                      <img src={item.artworkUrl} alt="" loading="lazy" />
                    ) : (
                      <div
                        style={{
                          width: '100%',
                          height: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Mic size={28} color="var(--primary)" />
                      </div>
                    )}
                    <span
                      style={{
                        position: 'absolute',
                        left: 8,
                        top: 8,
                        padding: '2px 7px',
                        borderRadius: 6,
                        background: langBadgeColor(item.language),
                        color: '#FFF',
                        fontSize: 10.5,
                        fontWeight: 800,
                      }}
                    >
                      {langLabel(item.language)}
                    </span>
                    <button
                      disabled={isSubBusy || already}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleSubscribe(item);
                      }}
                      title={already ? '已订阅' : '加入我的播客频道'}
                      style={{
                        position: 'absolute',
                        right: 8,
                        top: 8,
                        width: 28,
                        height: 28,
                        borderRadius: '50%',
                        border: 'none',
                        background: already ? 'rgba(20,24,34,0.75)' : 'var(--primary-grad)',
                        color: '#FFF',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: already ? 'default' : 'pointer',
                      }}
                    >
                      {already ? <Check size={14} /> : <Plus size={15} />}
                    </button>
                  </div>
                  <div style={{ padding: '10px 12px' }}>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 13.5,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.title}
                    </div>
                    <div
                      style={{
                        fontSize: 11.5,
                        color: 'var(--text-secondary)',
                        marginTop: 3,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.author || item.category}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ textAlign: 'center', paddingBottom: 12 }}>
            <button
              className="btn-secondary"
              disabled={loadingLang}
              onClick={() => void loadLangMore(tab)}
            >
              {loadingLang && (
                <Loader2 size={14} style={{ animation: 'vinylSpin 0.9s linear infinite' }} />
              )}
              <span>{loadingLang ? '正在发现更多播客...' : '发现更多播客节目'}</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 6: 播客库 (1:1 Mobile Library Category Tabs + Local Filter + Global Search) */}
      {tab === 'library' && (
        <div>
          <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
            <div className="search-box" style={{ height: 40 }}>
              <Search size={15} color="var(--text-muted)" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void handleGlobalSearch()}
                placeholder="筛选播客库，或回车搜索全球中/英/日语播客..."
              />
            </div>
            <button
              className="btn-primary"
              style={{ height: 40 }}
              disabled={searching}
              onClick={() => void handleGlobalSearch()}
            >
              {searching ? '搜索中...' : '全球搜索'}
            </button>
          </div>

          <div className="chip-row" style={{ marginBottom: 16 }}>
            {(
              [
                { id: 'all_curated', label: `全部精选 (${catalog.length})` },
                { id: 'zh_tech', label: '中文科技商业' },
                { id: 'zh_ent', label: '中文影视泛娱乐' },
                { id: 'en', label: '英语精选' },
                { id: 'ja', label: '日语精选' },
                { id: 'charts', label: 'Apple 四区榜' },
              ] as Array<{ id: LibraryCategory; label: string }>
            ).map((c) => (
              <button
                key={c.id}
                className={`chip ${libraryCategory === c.id ? 'active' : ''}`}
                onClick={() => {
                  setLibraryCategory(c.id);
                  if (c.id === 'charts') setSearchResults([]);
                }}
              >
                {c.label}
              </button>
            ))}
          </div>

          {searchResults.length > 0 && (
            <div style={{ marginBottom: 24 }}>
              <div className="section-header">
                <h2 className="section-title" style={{ fontSize: 15.5 }}>
                  全球搜索结果（{searchResults.length}）
                </h2>
                <button
                  className="btn-secondary"
                  style={{ height: 28, fontSize: 12 }}
                  onClick={() => setSearchResults([])}
                >
                  清空搜索结果
                </button>
              </div>
              {renderRankedList(searchResults)}
            </div>
          )}

          {libraryCategory === 'charts' ? (
            <div>
              <div className="chip-row" style={{ marginBottom: 14 }}>
                {(
                  [
                    { id: 'cn', label: '中国榜' },
                    { id: 'us', label: '美国榜' },
                    { id: 'gb', label: '英国榜' },
                    { id: 'jp', label: '日本榜' },
                  ] as Array<{ id: ChartCountry; label: string }>
                ).map((c) => (
                  <button
                    key={c.id}
                    className={`chip ${chartCountry === c.id ? 'active' : ''}`}
                    onClick={() => setChartCountry(c.id)}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              {loadingChart ? (
                <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>
                  正在拉取 Apple 实时播客榜单...
                </div>
              ) : (
                renderRankedList(chartItems)
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {filteredCatalog.map((preset) => {
                const already = isSubscribed(preset);
                return (
                  <div
                    key={preset.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 14,
                      padding: '12px 14px',
                      borderRadius: 'var(--radius-card)',
                      border: '1px solid var(--border)',
                      background: 'var(--surface)',
                    }}
                  >
                    <img
                      src={preset.artworkUrl}
                      alt=""
                      onClick={() => void handleOpenShowDrawer(preset)}
                      style={{
                        width: 56,
                        height: 56,
                        borderRadius: 12,
                        objectFit: 'cover',
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                      loading="lazy"
                    />
                    <div
                      style={{ flex: 1, minWidth: 0, cursor: 'pointer' }}
                      onClick={() => void handleOpenShowDrawer(preset)}
                    >
                      <div style={{ fontWeight: 800, fontSize: 14.5 }}>{preset.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                        {preset.author} · {preset.category}
                      </div>
                      {preset.description && (
                        <div
                          style={{
                            fontSize: 12,
                            color: 'var(--text-muted)',
                            marginTop: 3,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {preset.description}
                        </div>
                      )}
                    </div>
                    <button
                      className={already ? 'btn-secondary' : 'btn-primary'}
                      style={{ height: 32, fontSize: 12 }}
                      onClick={() => void handleToggleCatalogSub(preset)}
                    >
                      {already ? '已订阅' : '+ 订阅'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Show Episode Drawer Modal (1:1 Mobile tap-show -> view & play any of latest 15 episodes) */}
      {activeShow && (
        <div className="modal-backdrop" onClick={() => setActiveShow(null)}>
          <div
            className="modal-panel"
            style={{ maxWidth: 720, maxHeight: '86vh', display: 'flex', flexDirection: 'column' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 16 }}>
              <img
                src={activeShow.artworkUrl}
                alt=""
                style={{ width: 76, height: 76, borderRadius: 14, objectFit: 'cover', flexShrink: 0 }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <h3 style={{ margin: 0, fontSize: 18, fontFamily: 'var(--font-heading)' }}>
                  {activeShow.title}
                </h3>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                  {activeShow.author || activeShow.category} · {activeShow.category}
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  <button
                    className={isSubscribed(activeShow) ? 'btn-secondary' : 'btn-primary'}
                    style={{ height: 32, fontSize: 12 }}
                    disabled={isSubscribed(activeShow) || busyId === `sub_${activeShow.id}`}
                    onClick={() => void handleSubscribe(activeShow)}
                  >
                    {isSubscribed(activeShow) ? (
                      <>
                        <Check size={13} />
                        <span>已加入「全部 → 我的播客频道」</span>
                      </>
                    ) : (
                      <>
                        <Plus size={13} />
                        <span>+ 加入「全部 → 我的播客频道」</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
              <button className="icon-btn" onClick={() => setActiveShow(null)}>
                <X size={18} />
              </button>
            </div>

            <div style={{ flex: 1, overflowY: 'auto' }}>
              {loadingShowEpisodes ? (
                <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>
                  <Loader2
                    size={22}
                    style={{ animation: 'vinylSpin 0.9s linear infinite', marginBottom: 8 }}
                  />
                  <div>正在解析节目 RSS 与最新单集列表...</div>
                </div>
              ) : showError ? (
                <div style={{ padding: 36, textAlign: 'center', color: 'var(--danger)' }}>
                  {showError}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {showEpisodes.map((ep) => (
                    <div
                      key={ep.id}
                      onClick={() => handlePlayEpisodeList(ep, showEpisodes)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: '10px 12px',
                        borderRadius: 'var(--radius-btn)',
                        border: '1px solid var(--border)',
                        background: 'var(--surface-soft)',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: 13.5 }}>{ep.title}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 3 }}>
                          {ep.pubDateMs > 0 ? formatPubDate(ep.pubDateMs) : ''}
                          {ep.durationMs > 0 ? ` · ${formatDurationMs(ep.durationMs)}` : ''}
                        </div>
                        {ep.description && (
                          <div
                            style={{
                              fontSize: 11.5,
                              color: 'var(--text-muted)',
                              marginTop: 3,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {ep.description}
                          </div>
                        )}
                      </div>
                      <button
                        className="play-main-btn"
                        style={{ width: 34, height: 34, flexShrink: 0 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePlayEpisodeList(ep, showEpisodes);
                        }}
                      >
                        <Play size={14} fill="currentColor" style={{ marginLeft: 1.5 }} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Custom Order & RSS Manager Modal (1:1 Mobile Manage Modal) */}
      {manageOpen && (
        <div className="modal-backdrop" onClick={() => setManageOpen(false)}>
          <div
            className="modal-panel"
            style={{ maxWidth: 560, maxHeight: '84vh', display: 'flex', flexDirection: 'column' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="section-header" style={{ marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontSize: 17, fontFamily: 'var(--font-heading)' }}>
                自定义播客顺序与 RSS 订阅
              </h3>
              <button className="icon-btn" onClick={() => setManageOpen(false)}>
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              <div className="search-box" style={{ height: 38 }}>
                <Rss size={14} color="var(--primary)" />
                <input
                  value={rssInput}
                  onChange={(e) => setRssInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void handleAddRss()}
                  placeholder="粘贴任意播客 RSS 链接（https://...）"
                />
              </div>
              <button
                className="btn-primary"
                style={{ height: 38 }}
                disabled={addingRss || !rssInput.trim()}
                onClick={() => void handleAddRss()}
              >
                {addingRss ? '解析中...' : '添加 RSS'}
              </button>
            </div>

            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8 }}>
              调整顺序后，「全部 → 最新单集」将按此顺序排列：
            </div>

            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {podcastFeeds.map((feed, idx) => (
                <div
                  key={feed.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-btn)',
                    border: '1px solid var(--border)',
                    background: 'var(--surface-soft)',
                  }}
                >
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, width: 22, color: 'var(--text-muted)' }}>
                    {idx + 1}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 13.5,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {feed.title}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {feed.language.toUpperCase()} · {feed.category}
                    </div>
                  </div>
                  <button
                    className="icon-btn"
                    disabled={idx === 0}
                    onClick={() => void handleMoveFeed(idx, -1)}
                    title="上移"
                  >
                    <ArrowUp size={15} />
                  </button>
                  <button
                    className="icon-btn"
                    disabled={idx === podcastFeeds.length - 1}
                    onClick={() => void handleMoveFeed(idx, 1)}
                    title="下移"
                  >
                    <ArrowDown size={15} />
                  </button>
                  <button
                    className="icon-btn"
                    style={{ color: 'var(--danger)' }}
                    onClick={() => void handleRemoveFeed(feed)}
                    title="取消订阅"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
