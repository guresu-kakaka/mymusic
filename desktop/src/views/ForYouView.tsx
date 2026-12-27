import React, { useEffect, useState } from 'react';
import { Heart, Music2, Play, SkipForward, Sparkles } from 'lucide-react';
import { useDesktopStore } from '../store/useDesktopStore';
import { ArtistLinks } from '../components/ArtistLinks';
import { TrackItem } from '../types';

const EMPTY_TRACKS: TrackItem[] = [];

export const ForYouView: React.FC = () => {
  const pool = useDesktopStore((s) => s.discoveryByCategory['recommend']) ?? EMPTY_TRACKS;
  const favorites = useDesktopStore((s) => s.favorites);
  const loadDiscovery = useDesktopStore((s) => s.loadDiscovery);
  const playTrack = useDesktopStore((s) => s.playTrack);
  const toggleFavorite = useDesktopStore((s) => s.toggleFavorite);
  const openFullPlayer = useDesktopStore((s) => s.openFullPlayer);

  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (pool.length === 0) void loadDiscovery('recommend');
  }, [pool.length, loadDiscovery]);

  const item = pool[idx % Math.max(1, pool.length)];
  const isFav = Boolean(item && favorites.some((f) => f.id === item.id));

  const nextCard = () => {
    if (pool.length === 0) return;
    const next = (idx + 1) % pool.length;
    setIdx(next);
    void playTrack(pool[next], pool);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 28 }}>
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--accent-text)', fontWeight: 800, letterSpacing: 1.5 }}>
        FOR YOU · 私人随机漫游
      </div>

      {item ? (
        <div
          style={{
            marginTop: 20,
            width: '100%',
            maxWidth: 680,
            padding: 28,
            borderRadius: 'var(--radius-card)',
            border: '1px solid var(--border-strong)',
            background: 'var(--surface)',
            display: 'flex',
            alignItems: 'center',
            gap: 28,
          }}
        >
          <div
            style={{
              width: 220,
              height: 220,
              borderRadius: 'var(--radius-card)',
              overflow: 'hidden',
              background: 'var(--surface-soft)',
              flexShrink: 0,
              boxShadow: '0 18px 40px rgba(0,0,0,0.22)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {item.coverUrl ? (
              <img src={item.coverUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <Music2 size={54} color="var(--primary)" />
            )}
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 style={{ margin: 0, fontSize: 26, fontFamily: 'var(--font-heading)' }}>{item.title}</h2>
            <div style={{ fontSize: 15, color: 'var(--text-secondary)', marginTop: 8 }}>
              <ArtistLinks artist={item.artist} />
            </div>
            {item.album && (
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 6 }}>专辑：{item.album}</div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 26 }}>
              <button className="btn-primary" onClick={() => void playTrack(item, pool)}>
                <Play size={15} fill="currentColor" />
                <span>立即播放</span>
              </button>
              <button className="btn-secondary" onClick={nextCard}>
                <SkipForward size={15} />
                <span>换下一首</span>
              </button>
              <button className="btn-secondary" onClick={() => void toggleFavorite(item)}>
                <Heart size={15} fill={isFav ? 'var(--coral)' : 'none'} color={isFav ? 'var(--coral)' : 'currentColor'} />
                <span>{isFav ? '已喜欢' : '喜欢'}</span>
              </button>
              <button
                className="btn-secondary"
                onClick={() => {
                  void playTrack(item, pool);
                  openFullPlayer('effects');
                }}
              >
                <Sparkles size={15} />
                <span>特效舞台</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div style={{ marginTop: 40, color: 'var(--text-muted)' }}>正在挑选推荐曲目...</div>
      )}
    </div>
  );
};
