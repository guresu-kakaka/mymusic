import React, { useRef } from 'react';
import {
  ChevronUp,
  Copy,
  Download,
  Heart,
  ListMusic,
  Loader2,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useDesktopStore } from '../store/useDesktopStore';
import { formatDurationMs } from '../utils/lrcParser';
import { copyToClipboard } from '../utils/clipboard';
import { tFor } from '../i18n';
import { ArtistLinks } from './ArtistLinks';

export const PlayerBar: React.FC = () => {
  const lang = useDesktopStore((s) => s.settings.appLanguage);
  const currentTrack = useDesktopStore((s) => s.currentTrack);
  const isPlaying = useDesktopStore((s) => s.isPlaying);
  const isLoadingTrack = useDesktopStore((s) => s.isLoadingTrack);
  const positionMs = useDesktopStore((s) => s.positionMs);
  const durationMs = useDesktopStore((s) => s.durationMs);
  const volume = useDesktopStore((s) => s.settings.volume);
  const repeatMode = useDesktopStore((s) => s.settings.repeatMode);
  const desktopLyricsEnabled = useDesktopStore((s) => s.settings.desktopLyricsEnabled);
  const favorites = useDesktopStore((s) => s.favorites);
  const queue = useDesktopStore((s) => s.queue);
  const activeQualityTag = useDesktopStore((s) => s.activeQualityTag);
  const queueDrawerOpen = useDesktopStore((s) => s.queueDrawerOpen);

  const togglePlayPause = useDesktopStore((s) => s.togglePlayPause);
  const playNext = useDesktopStore((s) => s.playNext);
  const playPrevious = useDesktopStore((s) => s.playPrevious);
  const seekToMs = useDesktopStore((s) => s.seekToMs);
  const skipBySeconds = useDesktopStore((s) => s.skipBySeconds);
  const podcastRate = useDesktopStore((s) => s.podcastRate);
  const cyclePodcastRate = useDesktopStore((s) => s.cyclePodcastRate);
  const setVolume = useDesktopStore((s) => s.setVolume);
  const toggleMute = useDesktopStore((s) => s.toggleMute);
  const cycleRepeatMode = useDesktopStore((s) => s.cycleRepeatMode);
  const toggleFavorite = useDesktopStore((s) => s.toggleFavorite);
  const downloadTrack = useDesktopStore((s) => s.downloadTrack);
  const toggleDesktopLyrics = useDesktopStore((s) => s.toggleDesktopLyrics);
  const openFullPlayer = useDesktopStore((s) => s.openFullPlayer);
  const setQueueDrawerOpen = useDesktopStore((s) => s.setQueueDrawerOpen);
  const showToast = useDesktopStore((s) => s.showToast);

  const progressBarRef = useRef<HTMLDivElement>(null);
  const t = (k: Parameters<typeof tFor>[1]) => tFor(lang, k);
  const volPct = Math.round(volume * 100);

  const handleCopy = async (label: string, text?: string) => {
    if (!text) return;
    const ok = await copyToClipboard(text);
    if (ok) showToast(`已复制${label}：${text}`);
  };

  const isFav = Boolean(currentTrack && favorites.some((f) => f.id === currentTrack.id));
  const pct = durationMs > 0 ? Math.min(100, Math.max(0, (positionMs / durationMs) * 100)) : 0;

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressBarRef.current || !durationMs) return;
    const rect = progressBarRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekToMs(ratio * durationMs);
  };

  return (
    <footer className="player-bar">
      {/* Slim Top Edge Interactive Progress Strip (QQ Music Signature) */}
      <div
        ref={progressBarRef}
        className="player-progress-strip"
        onClick={handleSeek}
      >
        <div className="player-progress-track">
          <div className="player-progress-fill" style={{ width: `${pct}%` }}>
            <div className="player-progress-thumb" />
          </div>
        </div>
      </div>

      {/* Left: Cover + Track Info + Heart / Download */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
        <button
          className="player-cover-btn"
          onClick={() => openFullPlayer('vinyl')}
          title="展开全屏播放页"
        >
          {currentTrack?.coverUrl ? (
            <img src={currentTrack.coverUrl} alt="" />
          ) : (
            <div
              style={{
                width: '100%',
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--primary)',
              }}
            >
              <Music2 size={20} />
            </div>
          )}
          <div className="player-cover-hover">
            <ChevronUp size={20} />
          </div>
        </button>

        <div style={{ minWidth: 0, maxWidth: 250 }}>
          <div
            className="copyable-meta-row"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 13.5,
              fontWeight: 700,
              color: 'var(--text-primary)',
              cursor: currentTrack ? 'pointer' : 'default',
            }}
            onClick={() => currentTrack && openFullPlayer('vinyl')}
            onContextMenu={(e) => {
              if (!currentTrack) return;
              e.preventDefault();
              void handleCopy('曲名', currentTrack.title);
            }}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {currentTrack ? currentTrack.title : t('player.idleTitle')}
            </span>
            {currentTrack && (
              <button
                className="mini-copy-btn dark-surface"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleCopy('曲名', currentTrack.title);
                }}
                title="复制歌曲名"
              >
                <Copy size={11} />
              </button>
            )}
            {activeQualityTag && currentTrack && (
              <span className="quality-badge">{activeQualityTag}</span>
            )}
          </div>
          <div
            className="copyable-meta-row"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 12,
              color: 'var(--text-secondary)',
              marginTop: 2,
              overflow: 'hidden',
            }}
            onContextMenu={(e) => {
              if (!currentTrack) return;
              e.preventDefault();
              void handleCopy('歌手名', currentTrack.artist);
            }}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {currentTrack ? <ArtistLinks artist={currentTrack.artist} /> : t('player.idleSub')}
            </span>
            {currentTrack && (
              <button
                className="mini-copy-btn dark-surface"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleCopy('歌手名', currentTrack.artist);
                }}
                title="复制歌手名"
              >
                <Copy size={10.5} />
              </button>
            )}
          </div>
        </div>

        {currentTrack && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <button
              className="icon-btn"
              onClick={() => void toggleFavorite(currentTrack)}
              title={isFav ? t('menu.unfavorite') : t('menu.favorite')}
            >
              <Heart
                size={16}
                fill={isFav ? 'var(--coral)' : 'none'}
                color={isFav ? 'var(--coral)' : 'currentColor'}
              />
            </button>
            {!currentTrack.localPath && (
              <button
                className="icon-btn"
                onClick={() => void downloadTrack(currentTrack)}
                title={t('menu.download')}
              >
                <Download size={16} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Center: Mode, Prev, Play/Pause, Next, Volume */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button
          className="icon-btn"
          onClick={() => void cycleRepeatMode()}
          title={
            repeatMode === 'shuffle'
              ? t('player.modeShuffle')
              : repeatMode === 'track'
                ? t('player.modeTrack')
                : t('player.modeQueue')
          }
        >
          {repeatMode === 'shuffle' ? (
            <Shuffle size={16} />
          ) : repeatMode === 'track' ? (
            <Repeat1 size={16} />
          ) : (
            <Repeat size={16} />
          )}
        </button>

        <button className="icon-btn" onClick={() => void playPrevious()} title="上一首">
          <SkipBack size={18} />
        </button>

        <button
          className="play-main-btn"
          onClick={() => void togglePlayPause()}
          title="播放 / 暂停 (Space)"
        >
          {isLoadingTrack ? (
            <Loader2 size={18} style={{ animation: 'vinylSpin 0.9s linear infinite' }} />
          ) : isPlaying ? (
            <Pause size={18} fill="currentColor" />
          ) : (
            <Play size={18} fill="currentColor" style={{ marginLeft: 2 }} />
          )}
        </button>

        <button className="icon-btn" onClick={() => void playNext(true)} title="下一首">
          <SkipForward size={18} />
        </button>

        {Boolean(currentTrack?.extra?.isPodcast) && (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 2 }}>
            <button
              className="chip"
              style={{ padding: '3px 7px', fontSize: 11, fontFamily: 'var(--font-mono)' }}
              onClick={() => skipBySeconds(-15)}
              title="快退 15 秒"
            >
              -15s
            </button>
            <button
              className="chip"
              style={{ padding: '3px 7px', fontSize: 11, fontFamily: 'var(--font-mono)' }}
              onClick={() => skipBySeconds(15)}
              title="快进 15 秒"
            >
              +15s
            </button>
            <button
              className="chip active"
              style={{ padding: '3px 8px', fontSize: 11, fontFamily: 'var(--font-mono)' }}
              onClick={() => cyclePodcastRate()}
              title="切换播客倍速 (0.75x ~ 2.0x)"
            >
              {podcastRate}x
            </button>
          </div>
        )}

        <div
          onWheel={(e) => {
            e.preventDefault();
            setVolume(volume + (e.deltaY < 0 ? 0.04 : -0.04));
          }}
          title="PC 独立软件音量（支持滚轮微调 · Ctrl+↑/↓ · Ctrl+M 静音）"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            marginLeft: 6,
            padding: '3px 9px 3px 5px',
            borderRadius: 999,
            border: '1px solid var(--border)',
            background: 'var(--surface-soft)',
          }}
        >
          <button
            className="icon-btn"
            style={{ width: 26, height: 26 }}
            onClick={() => toggleMute()}
            title="静音 / 恢复音量 (Ctrl+M)"
          >
            {volPct === 0 ? (
              <VolumeX size={15} />
            ) : volPct < 50 ? (
              <Volume1 size={15} />
            ) : (
              <Volume2 size={15} />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => setVolume(parseFloat(e.target.value))}
            style={{ width: 82, accentColor: 'var(--primary)', cursor: 'pointer' }}
          />
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              color: 'var(--text-secondary)',
              width: 32,
              textAlign: 'right',
            }}
          >
            {volPct}%
          </span>
        </div>
      </div>

      {/* Right: Time, Desktop Lyrics, Effects Mode Quick Toggle, Queue Drawer */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 11.5,
            color: 'var(--text-muted)',
            marginRight: 4,
          }}
        >
          {formatDurationMs(positionMs)} / {formatDurationMs(durationMs)}
        </span>

        <button
          className={`icon-btn ${desktopLyricsEnabled ? 'active' : ''}`}
          style={{ width: 32, fontWeight: 800, fontSize: 13 }}
          onClick={() => void toggleDesktopLyrics()}
          title={t('player.desktopLyrics')}
        >
          词
        </button>

        <button
          className="fx-pill-btn"
          style={{ height: 28, padding: '0 10px', fontSize: 11.5 }}
          onClick={() => openFullPlayer('effects')}
          title="切换至 Mineradio WebGL 特效舞台"
        >
          <Sparkles size={13} />
          <span>{t('player.effectsMode')}</span>
        </button>

        <button
          className={`icon-btn ${queueDrawerOpen ? 'active' : ''}`}
          style={{ width: 'auto', padding: '0 9px', gap: 5 }}
          onClick={() => setQueueDrawerOpen(!queueDrawerOpen)}
          title={t('player.queue')}
        >
          <ListMusic size={16} />
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>{queue.length}</span>
        </button>
      </div>
    </footer>
  );
};
