import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Play, Search, Trash2 } from 'lucide-react';
import { useDesktopStore } from '../store/useDesktopStore';
import { TrackItem } from '../types';
import { TrackTable } from '../components/TrackTable';

export const SearchView: React.FC<{ initialQuery?: string }> = ({ initialQuery }) => {
  const allPlugins = useDesktopStore((s) => s.plugins);
  const plugins = useMemo(() => allPlugins.filter((p) => p.enabled), [allPlugins]);
  const searchHistory = useDesktopStore((s) => s.searchHistory);
  const addSearchHistory = useDesktopStore((s) => s.addSearchHistory);
  const clearSearchHistory = useDesktopStore((s) => s.clearSearchHistory);
  const playTrack = useDesktopStore((s) => s.playTrack);

  const [query, setQuery] = useState(initialQuery || '');
  const [selectedSource, setSelectedSource] = useState<string>('all');
  const [results, setResults] = useState<TrackItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  const executeSearch = async (raw?: string, srcOverride?: string) => {
    const q = (raw ?? query).trim();
    if (!q || !window.onkyo) return;
    setQuery(q);
    void addSearchHistory(q);
    setLoading(true);
    setSearched(true);
    try {
      const src = srcOverride ?? selectedSource;
      const items = await window.onkyo.searchTracks(q, src === 'all' ? undefined : src, 24);
      setResults(items);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery && initialQuery.trim()) {
      setQuery(initialQuery);
      setSelectedSource('all');
      void executeSearch(initialQuery, 'all');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  return (
    <div>
      <div className="section-header">
        <h2 className="section-title">多源音乐检索</h2>
        {results.length > 0 && (
          <button className="btn-primary" onClick={() => void playTrack(results[0], results)}>
            <Play size={14} fill="currentColor" />
            <span>播放全部 ({results.length})</span>
          </button>
        )}
      </div>

      {/* Search Bar */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
        <div className="search-box" style={{ height: 42 }}>
          <Search size={16} color="var(--primary)" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void executeSearch()}
            placeholder="输入歌名、歌手、专辑名，按回车并发检索全网音源..."
            style={{ fontSize: 14 }}
          />
        </div>
        <button className="btn-primary" style={{ height: 42, padding: '0 22px' }} onClick={() => void executeSearch()}>
          {loading ? <Loader2 size={15} style={{ animation: 'vinylSpin 0.9s linear infinite' }} /> : <Search size={15} />}
          <span>搜索</span>
        </button>
      </div>

      {/* Source Filter Chips */}
      <div className="chip-row">
        <button
          className={`chip ${selectedSource === 'all' ? 'active' : ''}`}
          onClick={() => {
            setSelectedSource('all');
            if (query.trim()) void executeSearch(query, 'all');
          }}
        >
          全部音源 ({plugins.length})
        </button>
        {plugins.map((p) => (
          <button
            key={p.id}
            className={`chip ${selectedSource === p.id ? 'active' : ''}`}
            onClick={() => {
              setSelectedSource(p.id);
              if (query.trim()) void executeSearch(query, p.id);
            }}
          >
            {p.name}
          </button>
        ))}
      </div>

      {/* Search History */}
      {!searched && searchHistory.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 12.5, color: 'var(--text-secondary)', fontWeight: 700 }}>最近搜索</span>
            <button className="icon-btn" style={{ width: 26, height: 26 }} onClick={() => void clearSearchHistory()}>
              <Trash2 size={13} />
            </button>
          </div>
          <div className="chip-row">
            {searchHistory.map((h) => (
              <button key={h} className="chip" onClick={() => void executeSearch(h)}>
                {h}
              </button>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div style={{ padding: 64, textAlign: 'center', color: 'var(--text-secondary)' }}>
          <Loader2 size={28} style={{ animation: 'vinylSpin 0.9s linear infinite', marginBottom: 10 }} />
          <div>正在并发检索已启用音源...</div>
        </div>
      ) : (
        <TrackTable
          rows={results.map((tr) => ({
            key: tr.id,
            track: tr,
            rawTitle: tr.title,
            rawArtist: tr.artist,
            rawDurationMs: tr.durationMs,
          }))}
          emptyText={searched ? '未检索到匹配歌曲，请尝试换个关键词或切换音源' : '输入关键词开始搜索多源音乐（QQ VKeys HQ/FLAC + MSCD + Jamendo）'}
        />
      )}
    </div>
  );
};
