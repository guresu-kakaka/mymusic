import React, { useEffect } from 'react';
import { Disc3, Music2, Play, RefreshCw, Sparkles } from 'lucide-react';
import { useDesktopStore } from '../store/useDesktopStore';
import { TrackTable } from '../components/TrackTable';
import { ArtistLinks } from '../components/ArtistLinks';
import { HotChartsSection } from '../components/HotChartsSection';
import { TrackItem } from '../types';

const EMPTY_TRACKS: TrackItem[] = [];

export const RecommendView: React.FC = () => {
  const tracks = useDesktopStore((s) => s.discoveryByCategory['recommend']) ?? EMPTY_TRACKS;
  const loading = useDesktopStore((s) => s.loadingDiscovery);
  const loadDiscovery = useDesktopStore((s) => s.loadDiscovery);
  const playTrack = useDesktopStore((s) => s.playTrack);
  const navigate = useDesktopStore((s) => s.navigate);
  const openFullPlayer = useDesktopStore((s) => s.openFullPlayer);

  useEffect(() => {
    void loadDiscovery('recommend');
  }, [loadDiscovery]);

  return (
    <div>
      {/* Hero Banner Trio (QQ Music + Original App Discovery) */}
      <div className="hero-cards-grid">
        <div
          className="hero-card"
          style={{
            background: 'var(--primary-grad)',
            color: 'var(--text-on-primary)',
            borderColor: 'transparent',
          }}
          onClick={() => {
            if (tracks.length > 0) void playTrack(tracks[0], tracks);
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, fontWeight: 800, opacity: 0.86 }}>
              DAILY 30 · 每日精选
            </span>
            <Play size={18} fill="currentColor" />
          </div>
          <div>
            <div style={{ fontSize: 22, fontWeight: 900, fontFamily: 'var(--font-heading)' }}>
              今日推荐 30 首
            </div>
            <div style={{ fontSize: 12.5, opacity: 0.85, marginTop: 4 }}>
              多源高音质聚合 · 点击立即播放
            </div>
          </div>
        </div>

        <div
          className="hero-card"
          onClick={() => navigate({ view: 'foryou' })}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, fontWeight: 800, color: 'var(--accent-text)' }}>
              FOR YOU · 随心漫游
            </span>
            <Disc3 size={18} color="var(--accent-text)" />
          </div>
          <div>
            <div style={{ fontSize: 20, fontWeight: 900, fontFamily: 'var(--font-heading)' }}>
              私人漫游电台
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4 }}>
              根据你的收藏与热门曲库持续发现好歌
            </div>
          </div>
        </div>

        <div
          className="hero-card"
          style={{
            background: 'linear-gradient(135deg, rgba(16,18,28,0.92), rgba(45,28,74,0.88))',
            color: '#FFFFFF',
          }}
          onClick={() => {
            if (tracks.length > 0 && !useDesktopStore.getState().currentTrack) {
              void playTrack(tracks[0], tracks);
            }
            openFullPlayer('effects');
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, fontWeight: 800, color: '#D4BC8B' }}>
              MINERADIO · WEBGL STAGE
            </span>
            <Sparkles size={18} color="#D4BC8B" />
          </div>
          <div>
            <div style={{ fontSize: 20, fontWeight: 900, fontFamily: 'var(--font-heading)' }}>
              沉浸特效舞台
            </div>
            <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.74)', marginTop: 4 }}>
              粒子星云 · 流体极光 · 3D 歌单架 · 电影运镜
            </div>
          </div>
        </div>
      </div>

      {/* Real-Time Hot Music Charts (华语 / 飙升 / 英语 / 日语 / 韩语) */}
      <HotChartsSection />

      {/* Visual Album Cards Shelf */}
      <div className="section-header">
        <h2 className="section-title">热门精选卡片</h2>
        <button
          className="btn-secondary"
          style={{ height: 32, fontSize: 12.5 }}
          disabled={loading}
          onClick={() => void loadDiscovery('recommend', true)}
        >
          <RefreshCw size={13} style={loading ? { animation: 'vinylSpin 0.9s linear infinite' } : undefined} />
          <span>换一批</span>
        </button>
      </div>

      <div className="track-cards-grid" style={{ marginBottom: 28 }}>
        {tracks.slice(0, 10).map((track) => (
          <div
            key={track.id}
            className="track-card"
            onClick={() => void playTrack(track, tracks)}
          >
            <div className="track-card-cover">
              {track.coverUrl ? (
                <img src={track.coverUrl} alt="" loading="lazy" />
              ) : (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--text-muted)',
                  }}
                >
                  <Music2 size={28} />
                </div>
              )}
              <div className="track-card-play">
                <Play size={16} fill="currentColor" style={{ marginLeft: 2 }} />
              </div>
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
                {track.title}
              </div>
              <div
                style={{
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                  marginTop: 3,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                <ArtistLinks artist={track.artist} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Full QQ Table List */}
      <div className="section-header">
        <h2 className="section-title">为你推荐列表</h2>
        {tracks.length > 0 && (
          <button
            className="btn-primary"
            style={{ height: 32, fontSize: 12.5 }}
            onClick={() => void playTrack(tracks[0], tracks)}
          >
            <Play size={13} fill="currentColor" />
            <span>播放全部 ({tracks.length})</span>
          </button>
        )}
      </div>

      <TrackTable
        rows={tracks.map((tr) => ({
          key: tr.id,
          track: tr,
          rawTitle: tr.title,
          rawArtist: tr.artist,
          rawDurationMs: tr.durationMs,
        }))}
        emptyText={loading ? '正在从多源曲库加载精选音乐...' : '暂未拉取到推荐曲目，点击右上角「换一批」重试'}
      />
    </div>
  );
};
