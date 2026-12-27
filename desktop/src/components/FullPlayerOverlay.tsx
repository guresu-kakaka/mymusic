import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Disc3,
  Heart,
  ListMusic,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { useDesktopStore } from '../store/useDesktopStore';
import { getTheme } from '../themes';
import { findActiveLyricIndex, formatDurationMs } from '../utils/lrcParser';
import { MineradioStageCanvas } from './MineradioStageCanvas';
import { ArtistLinks } from './ArtistLinks';
import { EffectsQuality, EffectsSceneId, LyricStagePosition } from '../types';
import { tFor } from '../i18n';

export const FullPlayerOverlay: React.FC = () => {
  const visible = useDesktopStore((s) => s.fullPlayerVisible);
  const mode = useDesktopStore((s) => s.fullPlayerMode);
  const closeFullPlayer = useDesktopStore((s) => s.closeFullPlayer);
  const setFullPlayerMode = useDesktopStore((s) => s.setFullPlayerMode);

  const settings = useDesktopStore((s) => s.settings);
  const currentTrack = useDesktopStore((s) => s.currentTrack);
  const queue = useDesktopStore((s) => s.queue);
  const queueIndex = useDesktopStore((s) => s.queueIndex);
  const isPlaying = useDesktopStore((s) => s.isPlaying);
  const positionMs = useDesktopStore((s) => s.positionMs);
  const durationMs = useDesktopStore((s) => s.durationMs);
  const lyrics = useDesktopStore((s) => s.lyrics);
  const favorites = useDesktopStore((s) => s.favorites);
  const coverPalette = useDesktopStore((s) => s.coverPalette);
  const activeQualityTag = useDesktopStore((s) => s.activeQualityTag);
  const activeSourceName = useDesktopStore((s) => s.activeSourceName);

  const playTrack = useDesktopStore((s) => s.playTrack);
  const togglePlayPause = useDesktopStore((s) => s.togglePlayPause);
  const playNext = useDesktopStore((s) => s.playNext);
  const playPrevious = useDesktopStore((s) => s.playPrevious);
  const seekToMs = useDesktopStore((s) => s.seekToMs);
  const cycleRepeatMode = useDesktopStore((s) => s.cycleRepeatMode);
  const toggleFavorite = useDesktopStore((s) => s.toggleFavorite);
  const toggleDesktopLyrics = useDesktopStore((s) => s.toggleDesktopLyrics);
  const updateEffects = useDesktopStore((s) => s.updateEffects);
  const setQueueDrawerOpen = useDesktopStore((s) => s.setQueueDrawerOpen);

  const [fxDrawerOpen, setFxDrawerOpen] = useState(false);
  const [idleHidden, setIdleHidden] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lyricScrollRef = useRef<HTMLDivElement>(null);

  const theme = getTheme(settings.themeId);
  const fx = settings.effects;
  const lang = settings.appLanguage;
  const t = (k: Parameters<typeof tFor>[1]) => tFor(lang, k);

  const activeLyricIdx = useMemo(
    () => findActiveLyricIndex(lyrics, positionMs),
    [lyrics, positionMs]
  );

  // Auto-scroll lyrics in Vinyl Mode
  useEffect(() => {
    if (!visible || mode !== 'vinyl' || activeLyricIdx < 0) return;
    const container = lyricScrollRef.current;
    if (!container) return;
    const child = container.children[activeLyricIdx] as HTMLElement | undefined;
    if (child) {
      child.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIdx, visible, mode]);

  // Auto-hide UI chrome in Effects Mode after 3s idle for pure cinema experience
  useEffect(() => {
    if (!visible || mode !== 'effects') {
      setIdleHidden(false);
      return;
    }
    const wake = () => {
      setIdleHidden(false);
      if (idleTimer.current) clearTimeout(idleTimer.current);
      if (!fxDrawerOpen) {
        idleTimer.current = setTimeout(() => setIdleHidden(true), 3200);
      }
    };
    wake();
    window.addEventListener('mousemove', wake);
    window.addEventListener('keydown', wake);
    return () => {
      window.removeEventListener('mousemove', wake);
      window.removeEventListener('keydown', wake);
      if (idleTimer.current) clearTimeout(idleTimer.current);
    };
  }, [visible, mode, fxDrawerOpen]);

  if (!visible) return null;

  const isFav = Boolean(currentTrack && favorites.some((f) => f.id === currentTrack.id));
  const pct = durationMs > 0 ? Math.min(100, (positionMs / durationMs) * 100) : 0;
  const activePalette: [string, string, string] = fx.colorFromCover
    ? coverPalette
    : theme.effectsPalette;

  const curLine = activeLyricIdx >= 0 ? lyrics[activeLyricIdx]?.text : lyrics[0]?.text;
  const prevLine = activeLyricIdx > 0 ? lyrics[activeLyricIdx - 1]?.text : '';
  const nextLine =
    activeLyricIdx >= 0 && activeLyricIdx + 1 < lyrics.length
      ? lyrics[activeLyricIdx + 1]?.text
      : '';

  const sceneTabs: Array<{ id: EffectsSceneId; label: string }> = [
    { id: 'nebula', label: t('effects.sceneNebula') },
    { id: 'aurora', label: t('effects.sceneAurora') },
    { id: 'shelf', label: t('effects.sceneShelf') },
    { id: 'tactical', label: t('effects.sceneTactical') },
  ];

  const chromeOpacity = mode === 'effects' && idleHidden ? 0 : 1;

  return (
    <div
      className="full-player-overlay"
      style={{
        background: `linear-gradient(155deg, ${theme.playerBgGradient[0]} 0%, ${theme.playerBgGradient[1]} 52%, ${theme.playerBgGradient[2]} 100%)`,
        color: theme.playerTextPrimary,
      }}
    >
      {/* Background Layer: Either Mineradio WebGL Stage OR Blurred Album Cover */}
      {mode === 'effects' ? (
        <MineradioStageCanvas
          effects={fx}
          palette={activePalette}
          queue={queue}
          queueIndex={queueIndex}
          currentTrack={currentTrack}
          onSelectTrack={(tr) => void playTrack(tr, queue)}
        />
      ) : (
        currentTrack?.coverUrl && (
          <div
            style={{
              position: 'absolute',
              inset: -40,
              backgroundImage: `url(${currentTrack.coverUrl})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              filter: 'blur(52px) saturate(1.25)',
              opacity: 0.28,
              zIndex: 0,
              pointerEvents: 'none',
            }}
          />
        )
      )}

      {/* Optional Cinematic Letterbox Bars in Effects Stage */}
      {mode === 'effects' && fx.cinematicBars && (
        <>
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: 54,
              background: '#000',
              zIndex: 4,
              pointerEvents: 'none',
            }}
          />
          <div
            style={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              height: 54,
              background: '#000',
              zIndex: 4,
              pointerEvents: 'none',
            }}
          />
        </>
      )}

      {/* Top Bar: Close + Vinyl/Effects Switcher + Scene Selector */}
      <div
        className="drag-region"
        style={{
          position: 'relative',
          zIndex: 10,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px 26px',
          opacity: chromeOpacity,
          transition: 'opacity 0.35s ease',
        }}
      >
        <button
          className="no-drag"
          onClick={closeFullPlayer}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            height: 36,
            padding: '0 14px',
            borderRadius: 999,
            border: '1px solid rgba(255,255,255,0.18)',
            background: 'rgba(12, 14, 22, 0.45)',
            backdropFilter: 'blur(12px)',
            color: '#FFFFFF',
            cursor: 'pointer',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <ChevronDown size={17} />
          <span>收起播放页</span>
        </button>

        {/* Central Mode Switcher: Standard Vinyl <-> Mineradio Effects Stage */}
        <div
          className="no-drag"
          style={{
            display: 'inline-flex',
            padding: 4,
            borderRadius: 999,
            background: 'rgba(12, 14, 22, 0.56)',
            border: '1px solid rgba(255,255,255,0.16)',
            backdropFilter: 'blur(14px)',
            gap: 4,
          }}
        >
          <button
            onClick={() => setFullPlayerMode('vinyl')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 16px',
              borderRadius: 999,
              border: 'none',
              background: mode === 'vinyl' ? 'var(--primary-grad)' : 'transparent',
              color: mode === 'vinyl' ? 'var(--text-on-primary)' : 'rgba(255,255,255,0.78)',
              fontWeight: 700,
              fontSize: 12.5,
              cursor: 'pointer',
            }}
          >
            <Disc3 size={14} />
            <span>{t('player.vinylMode')}</span>
          </button>

          <button
            onClick={() => setFullPlayerMode('effects')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 16px',
              borderRadius: 999,
              border: 'none',
              background: mode === 'effects' ? 'var(--primary-grad)' : 'transparent',
              color: mode === 'effects' ? 'var(--text-on-primary)' : 'rgba(255,255,255,0.78)',
              fontWeight: 700,
              fontSize: 12.5,
              cursor: 'pointer',
            }}
          >
            <Sparkles size={14} />
            <span>{t('effects.stageTitle')}</span>
          </button>
        </div>

        {/* Right: Scene Settings Trigger (in Effects Mode) */}
        <div className="no-drag" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {mode === 'effects' && (
            <button
              onClick={() => setFxDrawerOpen((v) => !v)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                height: 36,
                padding: '0 14px',
                borderRadius: 999,
                border: '1px solid rgba(255,255,255,0.18)',
                background: fxDrawerOpen ? 'var(--primary-grad)' : 'rgba(12, 14, 22, 0.48)',
                color: fxDrawerOpen ? 'var(--text-on-primary)' : '#FFFFFF',
                backdropFilter: 'blur(12px)',
                cursor: 'pointer',
                fontSize: 12.5,
                fontWeight: 700,
              }}
            >
              <Sliders size={14} />
              <span>舞台参数</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Stage Body */}
      {mode === 'vinyl' ? (
        /* ─── Standard Vinyl + Synced Scrollable Lyrics Mode ─── */
        <div
          style={{
            position: 'relative',
            zIndex: 6,
            flex: 1,
            display: 'grid',
            gridTemplateColumns: '1fr 1.15fr',
            alignItems: 'center',
            gap: 40,
            padding: '0 64px',
            minHeight: 0,
          }}
        >
          {/* Left: Vinyl Disc + Track Meta */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div className={`vinyl-disc ${!isPlaying ? 'paused' : ''}`}>
              <div className="vinyl-cover-center">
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
                      background: 'rgba(255,255,255,0.08)',
                    }}
                  >
                    <Music2 size={56} color="var(--primary)" />
                  </div>
                )}
              </div>
            </div>

            <div style={{ textAlign: 'center', marginTop: 26, maxWidth: 400 }}>
              <div style={{ fontSize: 24, fontWeight: 900, fontFamily: 'var(--font-heading)' }}>
                {currentTrack?.title || '未播放曲目'}
              </div>
              <div style={{ fontSize: 14, opacity: 0.84, marginTop: 6 }}>
                {currentTrack ? <ArtistLinks artist={currentTrack.artist} /> : '—'}
                {currentTrack?.album ? ` · ${currentTrack.album}` : ''}
              </div>
              {activeSourceName && (
                <div style={{ marginTop: 10, display: 'inline-flex', gap: 6 }}>
                  <span className="quality-badge">{activeSourceName}</span>
                  {activeQualityTag && <span className="quality-badge">{activeQualityTag}</span>}
                </div>
              )}
            </div>
          </div>

          {/* Right: Interactive Scrollable LRC Lyrics */}
          <div
            ref={lyricScrollRef}
            style={{
              height: '62vh',
              overflowY: 'auto',
              padding: '28vh 16px',
              maskImage:
                'linear-gradient(to bottom, transparent 0%, black 16%, black 84%, transparent 100%)',
              WebkitMaskImage:
                'linear-gradient(to bottom, transparent 0%, black 16%, black 84%, transparent 100%)',
            }}
          >
            {lyrics.length === 0 ? (
              <div style={{ fontSize: 16, opacity: 0.55, textAlign: 'center' }}>
                {t('player.noLyrics')}
              </div>
            ) : (
              lyrics.map((line, i) => {
                const active = i === activeLyricIdx;
                return (
                  <div
                    key={`${line.timeMs}_${i}`}
                    onClick={() => seekToMs(line.timeMs)}
                    style={{
                      fontSize: active ? 24 : 16,
                      fontWeight: active ? 800 : 500,
                      color: active ? '#FFFFFF' : 'rgba(255,255,255,0.44)',
                      padding: '10px 0',
                      cursor: 'pointer',
                      transition: 'all 0.24s ease',
                      transform: active ? 'scale(1.02)' : 'scale(1)',
                      transformOrigin: 'left center',
                    }}
                  >
                    {line.text}
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        /* ─── Mineradio WebGL Effects Stage Overlay (Immersive Flowing Lyric Stage) ─── */
        <div
          style={{
            position: 'relative',
            zIndex: 6,
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent:
              fx.lyricPosition === 'bottom'
                ? 'flex-end'
                : 'center',
            alignItems:
              fx.lyricPosition === 'left'
                ? 'flex-start'
                : 'center',
            padding:
              fx.lyricPosition === 'bottom'
                ? '0 48px 34px'
                : fx.lyricPosition === 'left'
                  ? '0 72px'
                  : '0 48px',
            pointerEvents: 'none',
          }}
        >
          {/* Floating Lyric Stage */}
          <div
            style={{
              textAlign: fx.lyricPosition === 'left' ? 'left' : 'center',
              maxWidth: 820,
              opacity: fx.lyricOpacity,
              transition: 'all 0.3s ease',
            }}
          >
            {prevLine && (
              <div
                style={{
                  fontSize: Math.round(17 * fx.lyricScale),
                  color: 'rgba(255,255,255,0.42)',
                  marginBottom: 10,
                  textShadow: '0 2px 12px rgba(0,0,0,0.6)',
                }}
              >
                {prevLine}
              </div>
            )}

            <div
              style={{
                fontSize: Math.round(34 * fx.lyricScale),
                fontWeight: 900,
                fontFamily: 'var(--font-heading)',
                color: '#FFFFFF',
                lineHeight: 1.32,
                letterSpacing: '0.5px',
                textShadow: `0 0 28px ${activePalette[0]}99, 0 4px 18px rgba(0,0,0,0.75)`,
              }}
            >
              {curLine || currentTrack?.title || 'Mineradio WebGL 视觉舞台'}
            </div>

            {nextLine ? (
              <div
                style={{
                  fontSize: Math.round(18 * fx.lyricScale),
                  color: 'rgba(255,255,255,0.52)',
                  marginTop: 12,
                  textShadow: '0 2px 12px rgba(0,0,0,0.6)',
                }}
              >
                {nextLine}
              </div>
            ) : (
              currentTrack && (
                <div
                  style={{
                    fontSize: Math.round(15 * fx.lyricScale),
                    color: 'rgba(255,255,255,0.72)',
                    marginTop: 10,
                    pointerEvents: 'auto',
                  }}
                >
                  <ArtistLinks artist={currentTrack.artist} />
                </div>
              )
            )}
          </div>

          {/* Right-side Effects Control Popover */}
          {fxDrawerOpen && (
            <div
              style={{
                position: 'absolute',
                top: 8,
                right: 26,
                width: 310,
                padding: 18,
                borderRadius: 16,
                background: 'rgba(14, 16, 24, 0.84)',
                border: '1px solid rgba(255,255,255,0.16)',
                backdropFilter: 'blur(20px)',
                color: '#FFFFFF',
                pointerEvents: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                fontSize: 12.5,
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 14 }}>特效舞台参数</div>

              <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>{t('effects.cinematicCam')}</span>
                <input
                  type="checkbox"
                  checked={fx.cinematicCamera}
                  onChange={(e) => void updateEffects({ cinematicCamera: e.target.checked })}
                />
              </label>

              <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>{t('effects.cinematicBars')}</span>
                <input
                  type="checkbox"
                  checked={fx.cinematicBars}
                  onChange={(e) => void updateEffects({ cinematicBars: e.target.checked })}
                />
              </label>

              <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>{t('effects.coverColor')}（关闭则跟随主题）</span>
                <input
                  type="checkbox"
                  checked={fx.colorFromCover}
                  onChange={(e) => void updateEffects({ colorFromCover: e.target.checked })}
                />
              </label>

              <div>
                <div style={{ opacity: 0.72, marginBottom: 6 }}>{t('effects.quality')}</div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {(['low', 'medium', 'high'] as EffectsQuality[]).map((q) => (
                    <button
                      key={q}
                      onClick={() => void updateEffects({ quality: q })}
                      style={{
                        flex: 1,
                        padding: '5px 0',
                        borderRadius: 8,
                        border: '1px solid rgba(255,255,255,0.18)',
                        background: fx.quality === q ? 'var(--primary-grad)' : 'rgba(255,255,255,0.06)',
                        color: fx.quality === q ? 'var(--text-on-primary)' : '#FFF',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {q === 'low' ? '低' : q === 'medium' ? '中' : '高'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div style={{ opacity: 0.72, marginBottom: 6 }}>{t('effects.lyricPos')}</div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {(['center', 'bottom', 'left'] as LyricStagePosition[]).map((p) => (
                    <button
                      key={p}
                      onClick={() => void updateEffects({ lyricPosition: p })}
                      style={{
                        flex: 1,
                        padding: '5px 0',
                        borderRadius: 8,
                        border: '1px solid rgba(255,255,255,0.18)',
                        background: fx.lyricPosition === p ? 'var(--primary-grad)' : 'rgba(255,255,255,0.06)',
                        color: fx.lyricPosition === p ? 'var(--text-on-primary)' : '#FFF',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {p === 'center' ? '居中' : p === 'bottom' ? '底部' : '左侧'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', opacity: 0.76 }}>
                  <span>{t('effects.lyricSize')}</span>
                  <span>{Math.round(fx.lyricScale * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.75}
                  max={1.45}
                  step={0.05}
                  value={fx.lyricScale}
                  onChange={(e) => void updateEffects({ lyricScale: parseFloat(e.target.value) })}
                  style={{ width: '100%', accentColor: 'var(--primary)' }}
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', opacity: 0.76 }}>
                  <span>{t('effects.lyricOpacity')}</span>
                  <span>{Math.round(fx.lyricOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={1}
                  step={0.05}
                  value={fx.lyricOpacity}
                  onChange={(e) => void updateEffects({ lyricOpacity: parseFloat(e.target.value) })}
                  style={{ width: '100%', accentColor: 'var(--primary)' }}
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', opacity: 0.76 }}>
                  <span>{t('effects.particleDensity')}</span>
                  <span>{Math.round(fx.particleDensity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={1.5}
                  step={0.1}
                  value={fx.particleDensity}
                  onChange={(e) => void updateEffects({ particleDensity: parseFloat(e.target.value) })}
                  style={{ width: '100%', accentColor: 'var(--primary)' }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom Floating Transport & Scene Switcher Bar */}
      <div
        style={{
          position: 'relative',
          zIndex: 10,
          padding: '12px 34px 22px',
          opacity: chromeOpacity,
          transition: 'opacity 0.35s ease',
        }}
      >
        {mode === 'effects' && currentTrack && (
          <div
            style={{
              textAlign: 'center',
              marginBottom: 10,
              fontSize: 13.5,
              color: 'rgba(255,255,255,0.82)',
            }}
          >
            <span style={{ fontWeight: 700 }}>{currentTrack.title}</span>
            <span style={{ opacity: 0.55 }}> · </span>
            <ArtistLinks artist={currentTrack.artist} />
          </div>
        )}
        {/* Scene Preset Pills in Effects Mode */}
        {mode === 'effects' && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              marginBottom: 14,
            }}
          >
            {sceneTabs.map((sc) => (
              <button
                key={sc.id}
                onClick={() => void updateEffects({ scene: sc.id })}
                style={{
                  padding: '6px 14px',
                  borderRadius: 999,
                  border:
                    fx.scene === sc.id
                      ? '1px solid transparent'
                      : '1px solid rgba(255,255,255,0.2)',
                  background:
                    fx.scene === sc.id ? 'var(--primary-grad)' : 'rgba(12, 14, 22, 0.52)',
                  color: fx.scene === sc.id ? 'var(--text-on-primary)' : '#FFFFFF',
                  backdropFilter: 'blur(12px)',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {sc.label}
              </button>
            ))}
          </div>
        )}

        {/* Seek Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            maxWidth: 780,
            margin: '0 auto 14px',
          }}
        >
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, opacity: 0.72, width: 42 }}>
            {formatDurationMs(positionMs)}
          </span>
          <div
            style={{
              flex: 1,
              height: 6,
              borderRadius: 99,
              background: 'rgba(255,255,255,0.2)',
              cursor: 'pointer',
              overflow: 'hidden',
            }}
            onClick={(e) => {
              if (!durationMs) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const r = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              seekToMs(r * durationMs);
            }}
          >
            <div style={{ width: `${pct}%`, height: '100%', background: 'var(--primary-grad)' }} />
          </div>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, opacity: 0.72, width: 42, textAlign: 'right' }}>
            {formatDurationMs(durationMs)}
          </span>
        </div>

        {/* Transport Buttons */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 18,
          }}
        >
          <button
            className="icon-btn"
            style={{ color: '#FFFFFF' }}
            onClick={() => void cycleRepeatMode()}
          >
            {settings.repeatMode === 'shuffle' ? (
              <Shuffle size={18} />
            ) : settings.repeatMode === 'track' ? (
              <Repeat1 size={18} />
            ) : (
              <Repeat size={18} />
            )}
          </button>

          <button className="icon-btn" style={{ color: '#FFFFFF' }} onClick={() => void playPrevious()}>
            <SkipBack size={22} />
          </button>

          <button
            className="play-main-btn"
            style={{ width: 52, height: 52 }}
            onClick={() => void togglePlayPause()}
          >
            {isPlaying ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" style={{ marginLeft: 3 }} />}
          </button>

          <button className="icon-btn" style={{ color: '#FFFFFF' }} onClick={() => void playNext(true)}>
            <SkipForward size={22} />
          </button>

          {currentTrack && (
            <button
              className="icon-btn"
              style={{ color: '#FFFFFF' }}
              onClick={() => void toggleFavorite(currentTrack)}
            >
              <Heart
                size={19}
                fill={isFav ? 'var(--coral)' : 'none'}
                color={isFav ? 'var(--coral)' : '#FFFFFF'}
              />
            </button>
          )}

          <button
            className="icon-btn"
            style={{ color: settings.desktopLyricsEnabled ? 'var(--primary)' : '#FFFFFF', fontWeight: 800 }}
            onClick={() => void toggleDesktopLyrics()}
            title="桌面悬浮歌词"
          >
            词
          </button>

          <button
            className="icon-btn"
            style={{ color: '#FFFFFF' }}
            onClick={() => {
              closeFullPlayer();
              setQueueDrawerOpen(true);
            }}
            title="播放队列"
          >
            <ListMusic size={19} />
          </button>
        </div>

        {mode === 'effects' && (
          <div style={{ textAlign: 'center', fontSize: 11, opacity: 0.48, marginTop: 8 }}>
            {t('effects.hideUiHint')}
          </div>
        )}
      </div>
    </div>
  );
};
