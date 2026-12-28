import React, { useEffect, useState } from 'react';
import { ChevronRight, Flame, Music2, Play, RefreshCw, X } from 'lucide-react';
import { useDesktopStore } from '../store/useDesktopStore';
import { PcMusicHotChartData, PcMusicHotChartId } from '../types';
import { ArtistLinks } from './ArtistLinks';
import { TrackTable } from './TrackTable';

const MEDAL_COLORS = ['#F6C453', '#CBD5E1', '#E59866'];

export const HotChartsSection: React.FC = () => {
  const playTrack = useDesktopStore((s) => s.playTrack);
  const [charts, setCharts] = useState<PcMusicHotChartData[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [activeChartId, setActiveChartId] = useState<PcMusicHotChartId>('chinese');

  const loadCharts = async (force = false) => {
    if (!window.onkyo?.fetchAllHotCharts) return;
    setLoading(true);
    try {
      const list = await window.onkyo.fetchAllHotCharts(force);
      setCharts(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCharts(false);
  }, []);

  const activeChart =
    charts.find((c) => c.def.id === activeChartId) ?? charts[0] ?? null;

  const openChart = (id: PcMusicHotChartId) => {
    setActiveChartId(id);
    setModalOpen(true);
  };

  return (
    <div style={{ marginBottom: 30 }}>
      <div className="section-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Flame size={19} color="var(--primary)" />
          <h2 className="section-title">实时热播榜</h2>
          <span style={{ fontSize: 12.5, color: 'var(--text-muted)', marginLeft: 4 }}>
            华语 · 飙升 · 英语 · 日语 · 韩语
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className="btn-secondary"
            style={{ height: 32, fontSize: 12.5 }}
            disabled={loading}
            onClick={() => void loadCharts(true)}
          >
            <RefreshCw
              size={13}
              style={loading ? { animation: 'vinylSpin 0.9s linear infinite' } : undefined}
            />
            <span>刷新榜单</span>
          </button>
          <button
            className="btn-secondary"
            style={{ height: 32, fontSize: 12.5 }}
            onClick={() => openChart('chinese')}
          >
            <span>完整 Top 50</span>
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {loading && charts.length === 0 ? (
        <div
          style={{
            padding: '32px 20px',
            borderRadius: 'var(--radius-card)',
            border: '1px solid var(--border)',
            background: 'var(--surface)',
            textAlign: 'center',
            color: 'var(--text-secondary)',
            fontSize: 13,
          }}
        >
          正在拉取华语 / 英语 / 日语 / 韩语实时热播榜...
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(268px, 1fr))',
            gap: 14,
          }}
        >
          {charts.map((chart) => {
            const top3 = chart.tracks.slice(0, 3);
            return (
              <div
                key={chart.def.id}
                style={{
                  borderRadius: 'var(--radius-card)',
                  border: '1px solid var(--border)',
                  background: 'var(--surface)',
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {/* Gradient Banner */}
                <div
                  onClick={() => openChart(chart.def.id)}
                  style={{
                    background: `linear-gradient(135deg, ${chart.def.gradient[0]} 0%, ${chart.def.gradient[1]} 100%)`,
                    padding: '14px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                      <span
                        style={{
                          fontSize: 16,
                          fontWeight: 900,
                          color: '#FFFFFF',
                          fontFamily: 'var(--font-heading)',
                        }}
                      >
                        {chart.def.title}
                      </span>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          padding: '2px 6px',
                          borderRadius: 6,
                          background: `${chart.def.accent}33`,
                          color: chart.def.accent,
                        }}
                      >
                        {chart.def.badge}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.72)', marginTop: 3 }}>
                      {chart.def.subtitle}
                    </div>
                  </div>
                  <button
                    title="播放此榜"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (chart.tracks.length > 0) {
                        void playTrack(chart.tracks[0], chart.tracks);
                      } else {
                        openChart(chart.def.id);
                      }
                    }}
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: '50%',
                      border: 'none',
                      background: chart.def.accent,
                      color: '#11131A',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    <Play size={15} fill="currentColor" style={{ marginLeft: 2 }} />
                  </button>
                </div>

                {/* Top 3 Preview */}
                <div style={{ padding: '6px 10px 8px', flex: 1 }}>
                  {top3.map((tr, idx) => (
                    <div
                      key={`${chart.def.id}_${tr.id}_${idx}`}
                      onClick={() => void playTrack(tr, chart.tracks)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 9,
                        padding: '7px 6px',
                        borderRadius: 9,
                        cursor: 'pointer',
                        transition: 'background 0.12s',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--surface-soft)')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      <span
                        style={{
                          width: 18,
                          textAlign: 'center',
                          fontFamily: 'var(--font-mono)',
                          fontWeight: 900,
                          fontSize: 14,
                          color: MEDAL_COLORS[idx] || 'var(--text-muted)',
                        }}
                      >
                        {idx + 1}
                      </span>
                      <div
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 7,
                          overflow: 'hidden',
                          background: 'var(--surface-soft)',
                          flexShrink: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {tr.coverUrl ? (
                          <img
                            src={tr.coverUrl}
                            alt=""
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            loading="lazy"
                          />
                        ) : (
                          <Music2 size={14} color="var(--text-muted)" />
                        )}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 13,
                            fontWeight: 700,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {tr.title}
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
                          <ArtistLinks artist={tr.artist} />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  onClick={() => openChart(chart.def.id)}
                  style={{
                    border: 'none',
                    borderTop: '1px solid var(--border)',
                    background: 'transparent',
                    color: 'var(--accent-text)',
                    padding: '9px 0',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  查看完整 Top {Math.max(30, chart.tracks.length)} ›
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Full Top 50 Hot Charts Modal */}
      {modalOpen && activeChart && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div
            className="modal-panel"
            style={{ maxWidth: 880, maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="section-header" style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Flame size={20} color="var(--primary)" />
                <h3 style={{ margin: 0, fontSize: 19, fontFamily: 'var(--font-heading)' }}>
                  音乐实时热播榜
                </h3>
              </div>
              <button className="icon-btn" onClick={() => setModalOpen(false)}>
                <X size={18} />
              </button>
            </div>

            {/* 5-Chart Switcher */}
            <div className="chip-row" style={{ marginBottom: 14 }}>
              {charts.map((c) => (
                <button
                  key={c.def.id}
                  className={`chip ${c.def.id === activeChart.def.id ? 'active' : ''}`}
                  onClick={() => setActiveChartId(c.def.id)}
                >
                  {c.def.title}
                </button>
              ))}
            </div>

            {/* Active Chart Banner */}
            <div
              style={{
                background: `linear-gradient(135deg, ${activeChart.def.gradient[0]} 0%, ${activeChart.def.gradient[1]} 100%)`,
                borderRadius: 'var(--radius-btn)',
                padding: '16px 20px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 14,
                flexShrink: 0,
              }}
            >
              <div>
                <div style={{ fontSize: 20, fontWeight: 900, color: '#FFFFFF' }}>
                  {activeChart.def.title}
                </div>
                <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.78)', marginTop: 3 }}>
                  {activeChart.def.subtitle} · 共 {activeChart.tracks.length} 首
                </div>
              </div>
              <button
                className="btn-primary"
                disabled={activeChart.tracks.length === 0}
                onClick={() => {
                  if (activeChart.tracks.length > 0) {
                    void playTrack(activeChart.tracks[0], activeChart.tracks);
                  }
                }}
              >
                <Play size={14} fill="currentColor" />
                <span>播放全部</span>
              </button>
            </div>

            <div style={{ flex: 1, overflowY: 'auto' }}>
              <TrackTable
                rows={activeChart.tracks.map((tr) => ({
                  key: `${activeChart.def.id}_${tr.id}`,
                  track: tr,
                  rawTitle: tr.title,
                  rawArtist: tr.artist,
                  rawDurationMs: tr.durationMs,
                }))}
                emptyText="暂无榜单曲目，请刷新重试"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
