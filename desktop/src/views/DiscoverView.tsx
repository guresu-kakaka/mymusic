import React, { useEffect, useState } from 'react';
import { Play, RefreshCw } from 'lucide-react';
import { useDesktopStore } from '../store/useDesktopStore';
import { TrackTable } from '../components/TrackTable';
import { TrackItem } from '../types';

const EMPTY_TRACKS: TrackItem[] = [];

const CATEGORIES = [
  { id: 'chinese', label: '华语流行' },
  { id: 'japanese', label: '日语 J-Pop' },
  { id: 'anime', label: '动漫 / 游戏原声' },
  { id: 'western', label: '欧美热单' },
  { id: 'electronic', label: '电子电音' },
  { id: 'chill', label: '轻音乐 / 器乐' },
];

export const DiscoverView: React.FC<{ initialCategory?: string }> = ({ initialCategory }) => {
  const [cat, setCat] = useState(initialCategory || 'chinese');
  const tracks = useDesktopStore((s) => s.discoveryByCategory[cat]) ?? EMPTY_TRACKS;
  const loading = useDesktopStore((s) => s.loadingDiscovery);
  const loadDiscovery = useDesktopStore((s) => s.loadDiscovery);
  const playTrack = useDesktopStore((s) => s.playTrack);

  useEffect(() => {
    void loadDiscovery(cat);
  }, [cat, loadDiscovery]);

  return (
    <div>
      <div className="section-header">
        <h2 className="section-title">音乐馆 · 分类发现</h2>
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            className="btn-secondary"
            disabled={loading}
            onClick={() => void loadDiscovery(cat, true)}
          >
            <RefreshCw size={14} style={loading ? { animation: 'vinylSpin 0.9s linear infinite' } : undefined} />
            <span>换一批</span>
          </button>
          {tracks.length > 0 && (
            <button className="btn-primary" onClick={() => void playTrack(tracks[0], tracks)}>
              <Play size={14} fill="currentColor" />
              <span>播放全部</span>
            </button>
          )}
        </div>
      </div>

      <div className="chip-row">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            className={`chip ${cat === c.id ? 'active' : ''}`}
            onClick={() => setCat(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>

      <TrackTable
        rows={tracks.map((tr) => ({
          key: tr.id,
          track: tr,
          rawTitle: tr.title,
          rawArtist: tr.artist,
          rawDurationMs: tr.durationMs,
        }))}
        emptyText={loading ? '正在检索该分类的精选歌曲...' : '暂无数据，请点击换一批重试'}
      />
    </div>
  );
};
