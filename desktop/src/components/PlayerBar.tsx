import React, { useRef } from 'react';
import {
  ChevronUp,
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
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useDesktopStore } from '../store/useDesktopStore';
import { formatDurationMs } from '../utils/lrcParser';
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
  const setVolume = useDesktopStore((s) => s.setVolume);
  const cycleRepeatMode = useDesktopStore((s) => s.cycleRepeatMode);
  const toggleFavorite = useDesktopStore((s) => s.toggleFavorite);
  const downloadTrack = useDesktopStore((s) => s.downloadTrack);
  const toggleDesktopLyrics = useDesktopStore((s) => s.toggleDesktopLyrics);
  const openFullPlayer = useDesktopStore((s) => s.openFullPlayer);
  const setQueueDrawerOpen = useDesktopStore((s) => s.setQueueDrawerOpen);

  const progressBarRef = useRef<HTMLDivElement>(null);
  const t = (k: Parameters<typeof tFor>[1]) => tFor(lang, k);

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

        <div style={{ minWidth: 0, maxWidth: 230 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 13.5,
              fontWeight: 700,
              color: 'var(--text-primary)',
              cursor: currentTrack ? 'pointer' : 'default',
            }}
            onClick={() => currentTrack && openFullPlayer('vinyl')}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {currentTrack ? currentTrack.title : t('player.idleTitle')}
            </span>
            {activeQualityTag && currentTrack && (
              <span className="quality-badge">{activeQualityTag}</span>
            )}
          </div>
          <div
            style={{
              fontSize: 12,
              color: 'var(--text-secondary)',
              marginTop: 2,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {currentTrack ? <ArtistLinks artist={currentTrack.artist} /> : t('player.idleSub')}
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

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 4 }}>
          <button
            className="icon-btn"
            style={{ width: 28, height: 28 }}
            onClick={() => setVolume(volume > 0 ? 0 : 0.8)}
            title="静音/恢复"
          >
            {volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={volume}
            onChange={(e) => setVolume(parseFloat(e.target.value))}
            style={{ width: 76, accentColor: 'var(--primary)', cursor: 'pointer' }}
          />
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
