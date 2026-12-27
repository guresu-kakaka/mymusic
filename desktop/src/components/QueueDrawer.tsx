import React from 'react';
import { Trash2, X } from 'lucide-react';
import { useDesktopStore } from '../store/useDesktopStore';
import { formatDurationMs } from '../utils/lrcParser';
import { tFor } from '../i18n';
import { ArtistLinks } from './ArtistLinks';

export const QueueDrawer: React.FC = () => {
  const open = useDesktopStore((s) => s.queueDrawerOpen);
  const setOpen = useDesktopStore((s) => s.setQueueDrawerOpen);
  const queue = useDesktopStore((s) => s.queue);
  const currentTrack = useDesktopStore((s) => s.currentTrack);
  const playTrack = useDesktopStore((s) => s.playTrack);
  const removeFromQueue = useDesktopStore((s) => s.removeFromQueue);
  const clearQueue = useDesktopStore((s) => s.clearQueue);
  const lang = useDesktopStore((s) => s.settings.appLanguage);

  if (!open) return null;
  const t = (k: Parameters<typeof tFor>[1]) => tFor(lang, k);

  return (
    <div
      style={{
        position: 'fixed',
        top: 58,
        right: 0,
        bottom: 76,
        width: 340,
        zIndex: 45,
        background: 'var(--surface-elevated)',
        borderLeft: '1px solid var(--border-strong)',
        boxShadow: '-12px 0 36px rgba(0, 0, 0, 0.24)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '14px 16px',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div>
          <div style={{ fontWeight: 800, fontSize: 15 }}>{t('player.queue')}</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
            共 {queue.length} 首曲目
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {queue.length > 0 && (
            <button
              className="btn-secondary"
              style={{ height: 28, padding: '0 10px', fontSize: 12 }}
              onClick={clearQueue}
            >
              <Trash2 size={13} />
              <span>{t('player.clearQueue')}</span>
            </button>
          )}
          <button className="icon-btn" onClick={() => setOpen(false)}>
            <X size={16} />
          </button>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: 8 }}>
        {queue.length === 0 ? (
          <div style={{ textAlign: 'center', color: 'var(--text-muted)', paddingTop: 64, fontSize: 13 }}>
            播放队列为空
          </div>
        ) : (
          queue.map((track, idx) => {
            const active = currentTrack?.id === track.id;
            return (
              <div
                key={`${track.id}_${idx}`}
                onDoubleClick={() => void playTrack(track, queue)}
                onClick={() => void playTrack(track, queue)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-btn)',
                  background: active ? 'var(--primary-soft)' : 'transparent',
                  cursor: 'pointer',
                  marginBottom: 2,
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: active ? 800 : 600,
                      color: active ? 'var(--accent-text)' : 'var(--text-primary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {track.title}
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
                    <ArtistLinks artist={track.artist} />
                  </div>
                </div>
                <span style={{ fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                  {formatDurationMs(track.durationMs)}
                </span>
                <button
                  className="icon-btn"
                  style={{ width: 24, height: 24 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    removeFromQueue(idx);
                  }}
                >
                  <X size={13} />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
