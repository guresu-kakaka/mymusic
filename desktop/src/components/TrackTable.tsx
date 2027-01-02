import React, { useState } from 'react';
import {
  CheckSquare,
  Copy,
  Download,
  Heart,
  MoreHorizontal,
  Music2,
  Play,
  Plus,
  RefreshCw,
  Square,
  Trash2,
} from 'lucide-react';
import { TrackItem } from '../types';
import { useDesktopStore } from '../store/useDesktopStore';
import { formatDurationMs } from '../utils/lrcParser';
import { copyToClipboard } from '../utils/clipboard';
import { tFor } from '../i18n';
import { ArtistLinks } from './ArtistLinks';

export interface TrackTableRowEntry {
  key: string;
  track: TrackItem | null;
  rawTitle: string;
  rawArtist: string;
  rawDurationMs?: number;
  rowId?: string;
  matchStatus?: 'matched' | 'manual' | 'unmatched';
}

interface TrackTableProps {
  rows: TrackTableRowEntry[];
  playlistId?: string;
  isCacheView?: boolean;
  batchMode?: boolean;
  selectedKeys?: Set<string>;
  onToggleSelect?: (key: string) => void;
  onRemoveRow?: (rowId: string, title: string) => void;
  onRemoveCache?: (trackId: string, title: string) => void;
  emptyText?: string;
}

function sourceBadge(pluginId?: string): string {
  if (!pluginId) return '';
  if (pluginId === 'builtin_kuwo_studio') return '原唱';
  if (pluginId === 'builtin_qq_vkeys') return 'QQ';
  if (pluginId === 'builtin_mscd') return 'MSCD';
  if (pluginId === 'builtin_jamendo') return 'CC';
  if (pluginId === 'local_disk') return '本地';
  return 'EXT';
}

export const TrackTable: React.FC<TrackTableProps> = ({
  rows,
  playlistId,
  isCacheView,
  batchMode = false,
  selectedKeys,
  onToggleSelect,
  onRemoveRow,
  onRemoveCache,
  emptyText = '暂无曲目',
}) => {
  const lang = useDesktopStore((s) => s.settings.appLanguage);
  const currentTrack = useDesktopStore((s) => s.currentTrack);
  const favorites = useDesktopStore((s) => s.favorites);
  const playlists = useDesktopStore((s) => s.playlists);
  const playTrack = useDesktopStore((s) => s.playTrack);
  const toggleFavorite = useDesktopStore((s) => s.toggleFavorite);
  const downloadTrack = useDesktopStore((s) => s.downloadTrack);
  const addTracksToPlaylist = useDesktopStore((s) => s.addTracksToPlaylist);
  const setContextMenu = useDesktopStore((s) => s.setContextMenu);
  const setRematchTarget = useDesktopStore((s) => s.setRematchTarget);
  const resolveAndPlayPlaylistRow = useDesktopStore((s) => s.resolveAndPlayPlaylistRow);
  const showToast = useDesktopStore((s) => s.showToast);

  const handleCopy = async (label: string, text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) showToast(`已复制${label}：${text}`);
  };

  const [quickAddRowKey, setQuickAddRowKey] = useState<string | null>(null);
  const t = (k: Parameters<typeof tFor>[1]) => tFor(lang, k);

  const playableQueue = rows
    .map((r) => r.track)
    .filter((x): x is TrackItem => Boolean(x));

  if (rows.length === 0) {
    return (
      <div
        style={{
          padding: '64px 20px',
          textAlign: 'center',
          color: 'var(--text-muted)',
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-card)',
        }}
      >
        <Music2 size={32} style={{ opacity: 0.4, marginBottom: 10 }} />
        <div style={{ fontSize: 13.5 }}>{emptyText}</div>
      </div>
    );
  }

  return (
    <div className="qq-table" onClick={() => setQuickAddRowKey(null)}>
      <div className="qq-table-head">
        <div style={{ textAlign: 'center' }}>#</div>
        <div>{t('table.title')}</div>
        <div>{t('table.artist')}</div>
        <div>{t('table.album')}</div>
        <div>{t('table.source')}</div>
        <div style={{ textAlign: 'right' }}>{t('table.duration')}</div>
      </div>

      {rows.map((entry, idx) => {
        const track = entry.track;
        const isCurrent = Boolean(track && currentTrack?.id === track.id);
        const isFav = Boolean(track && favorites.some((f) => f.id === track.id));
        const isSelected = Boolean(selectedKeys?.has(entry.key));
        const displayTitle = track?.title ?? entry.rawTitle;
        const displayArtist = track?.artist ?? entry.rawArtist;
        const displayAlbum = track?.album || '—';
        const displayDur = track?.durationMs || entry.rawDurationMs || 0;

        return (
          <div
            key={entry.key}
            className={`qq-table-row ${isCurrent ? 'playing' : ''} ${quickAddRowKey === entry.key ? 'menu-open' : ''}`}
            onClick={() => {
              if (batchMode && onToggleSelect) {
                onToggleSelect(entry.key);
              }
            }}
            onDoubleClick={() => {
              if (batchMode) return;
              if (track) {
                void playTrack(track, playableQueue);
              } else if (playlistId && entry.rowId) {
                void resolveAndPlayPlaylistRow(
                  playlistId,
                  entry.rowId,
                  entry.rawTitle,
                  entry.rawArtist
                );
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              if (!track) return;
              setContextMenu({
                x: Math.min(e.clientX, window.innerWidth - 230),
                y: Math.min(e.clientY, window.innerHeight - 310),
                track,
                playlistId,
                rowId: entry.rowId,
                isCacheView,
              });
            }}
          >
            {/* Col 1: Index or Batch Checkbox */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: 'var(--font-mono)',
                fontSize: 12,
                color: isCurrent ? 'var(--accent-text)' : 'var(--text-muted)',
              }}
            >
              {batchMode ? (
                isSelected ? (
                  <CheckSquare size={16} color="var(--primary)" />
                ) : (
                  <Square size={16} />
                )
              ) : isCurrent ? (
                '▶'
              ) : (
                String(idx + 1).padStart(2, '0')
              )}
            </div>

            {/* Col 2: Cover + Full-Width Title + Badges + Overlay Hover Quick Actions */}
            <div className="qq-title-cell">
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 6,
                  overflow: 'hidden',
                  background: 'var(--surface-soft)',
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {track?.coverUrl ? (
                  <img
                    src={track.coverUrl}
                    alt=""
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    loading="lazy"
                  />
                ) : (
                  <Music2 size={14} style={{ color: 'var(--text-muted)' }} />
                )}
              </div>

              <div
                className="copyable-meta-row"
                style={{ minWidth: 0, flex: 1, display: 'flex', alignItems: 'center', gap: 5 }}
              >
                <span
                  title={displayTitle}
                  style={{
                    fontWeight: isCurrent ? 800 : 600,
                    color: !track
                      ? 'var(--text-muted)'
                      : isCurrent
                        ? 'var(--accent-text)'
                        : 'var(--text-primary)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {displayTitle}
                </span>
                <button
                  className="mini-copy-btn dark-surface"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleCopy('曲名', displayTitle);
                  }}
                  title={t('menu.copyTitle')}
                >
                  <Copy size={11} />
                </button>
                {track?.qualityTag && <span className="quality-badge">{track.qualityTag}</span>}
                {!track && (
                  <span
                    className="quality-badge"
                    style={{
                      color: 'var(--accent-text)',
                      borderColor: 'var(--border-strong)',
                      background: 'var(--primary-soft)',
                    }}
                  >
                    点播自动搜源
                  </span>
                )}
              </div>

              {/* Hover Inline Actions */}
              {!batchMode && (
                <div className="row-hover-actions" onClick={(e) => e.stopPropagation()}>
                  {track ? (
                    <>
                      <button
                        className="icon-btn"
                        style={{ width: 28, height: 28 }}
                        title={t('menu.playNow')}
                        onClick={() => void playTrack(track, playableQueue)}
                      >
                        <Play size={14} fill="currentColor" />
                      </button>
                      <button
                        className="icon-btn"
                        style={{ width: 28, height: 28 }}
                        title={isFav ? t('menu.unfavorite') : t('menu.favorite')}
                        onClick={() => void toggleFavorite(track)}
                      >
                        <Heart
                          size={14}
                          fill={isFav ? 'var(--coral)' : 'none'}
                          color={isFav ? 'var(--coral)' : 'currentColor'}
                        />
                      </button>
                      <div style={{ position: 'relative' }}>
                        <button
                          className="icon-btn"
                          style={{ width: 28, height: 28 }}
                          title={t('menu.addToPlaylist')}
                          onClick={() =>
                            setQuickAddRowKey(quickAddRowKey === entry.key ? null : entry.key)
                          }
                        >
                          <Plus size={14} />
                        </button>
                        {quickAddRowKey === entry.key && (
                          <div
                            className="context-menu"
                            style={{ position: 'absolute', top: 30, right: 0, minWidth: 170 }}
                          >
                            {playlists.length === 0 ? (
                              <div style={{ padding: '6px 10px', fontSize: 12, color: 'var(--text-muted)' }}>
                                暂无自建歌单
                              </div>
                            ) : (
                              playlists.map((pl) => (
                                <button
                                  key={pl.id}
                                  className="context-menu-item"
                                  onClick={() => {
                                    void addTracksToPlaylist(pl.id, [track]);
                                    setQuickAddRowKey(null);
                                  }}
                                >
                                  {pl.name}
                                </button>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                      {!track.localPath && (
                        <button
                          className="icon-btn"
                          style={{ width: 28, height: 28 }}
                          title={t('menu.download')}
                          onClick={() => void downloadTrack(track)}
                        >
                          <Download size={14} />
                        </button>
                      )}
                      {playlistId && entry.rowId && onRemoveRow && (
                        <button
                          className="icon-btn"
                          style={{ width: 28, height: 28, color: 'var(--danger)' }}
                          title={t('menu.removeFromPlaylist')}
                          onClick={() => onRemoveRow(entry.rowId!, displayTitle)}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                      {isCacheView && onRemoveCache && (
                        <button
                          className="icon-btn"
                          style={{ width: 28, height: 28, color: 'var(--danger)' }}
                          title={t('menu.removeCache')}
                          onClick={() => onRemoveCache(track.id, displayTitle)}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                      <button
                        className="icon-btn"
                        style={{ width: 28, height: 28 }}
                        title="更多操作"
                        onClick={(e) => {
                          setContextMenu({
                            x: Math.min(e.clientX, window.innerWidth - 230),
                            y: Math.min(e.clientY, window.innerHeight - 310),
                            track,
                            playlistId,
                            rowId: entry.rowId,
                            isCacheView,
                          });
                        }}
                      >
                        <MoreHorizontal size={14} />
                      </button>
                    </>
                  ) : (
                    <>
                      {playlistId && entry.rowId && (
                        <button
                          className="icon-btn"
                          style={{ width: 28, height: 28 }}
                          title="自动匹配并播放"
                          onClick={() =>
                            void resolveAndPlayPlaylistRow(
                              playlistId,
                              entry.rowId!,
                              entry.rawTitle,
                              entry.rawArtist
                            )
                          }
                        >
                          <Play size={14} fill="currentColor" />
                        </button>
                      )}
                      {playlistId && entry.rowId && (
                        <button
                          className="icon-btn"
                          style={{ width: 28, height: 28 }}
                          title={t('menu.switchSource')}
                          onClick={() =>
                            setRematchTarget({
                              playlistId,
                              rowId: entry.rowId,
                              rawTitle: entry.rawTitle,
                              rawArtist: entry.rawArtist,
                            })
                          }
                        >
                          <RefreshCw size={14} />
                        </button>
                      )}
                      {playlistId && entry.rowId && onRemoveRow && (
                        <button
                          className="icon-btn"
                          style={{ width: 28, height: 28, color: 'var(--danger)' }}
                          title={t('menu.removeFromPlaylist')}
                          onClick={() => onRemoveRow(entry.rowId!, displayTitle)}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Col 3: Artist */}
            <div
              className="copyable-meta-row"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                color: 'var(--text-secondary)',
                fontSize: 13,
                overflow: 'hidden',
                paddingRight: 10,
              }}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <ArtistLinks artist={displayArtist} />
              </span>
              <button
                className="mini-copy-btn dark-surface"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleCopy('歌手名', displayArtist);
                }}
                title={t('menu.copyArtist')}
              >
                <Copy size={10.5} />
              </button>
            </div>

            {/* Col 4: Album */}
            <div
              title={displayAlbum}
              style={{
                color: 'var(--text-muted)',
                fontSize: 12,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                paddingRight: 8,
              }}
            >
              {displayAlbum}
            </div>

            {/* Col 5: Source */}
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
              {track ? sourceBadge(track.pluginId) : '—'}
            </div>

            {/* Col 6: Duration */}
            <div
              style={{
                textAlign: 'right',
                fontFamily: 'var(--font-mono)',
                fontSize: 12,
                color: 'var(--text-muted)',
              }}
            >
              {formatDurationMs(displayDur)}
            </div>
          </div>
        );
      })}
    </div>
  );
};
