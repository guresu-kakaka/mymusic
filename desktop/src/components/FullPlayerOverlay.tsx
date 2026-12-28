import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  CloudRain,
  Copy,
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
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useDesktopStore } from '../store/useDesktopStore';
import { getTheme } from '../themes';
import { findActiveLyricIndex, formatDurationMs } from '../utils/lrcParser';
import { MineradioStageCanvas } from './MineradioStageCanvas';
import { PhotonicCursorOverlay } from './PhotonicCursorOverlay';
import { MovableTypeLyrics } from './MovableTypeLyrics';
import { ArtistLinks } from './ArtistLinks';
import { audioEngine } from '../audio/audioEngine';
import {
  clearStagePointerInside,
  stagePointer,
  stepStagePhysics,
  triggerStagePointerClick,
  updateStagePointerRaw,
} from '../utils/stagePhysics';
import { copyToClipboard } from '../utils/clipboard';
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
  const skipBySeconds = useDesktopStore((s) => s.skipBySeconds);
  const podcastRate = useDesktopStore((s) => s.podcastRate);
  const cyclePodcastRate = useDesktopStore((s) => s.cyclePodcastRate);
  const setVolume = useDesktopStore((s) => s.setVolume);
  const toggleMute = useDesktopStore((s) => s.toggleMute);
  const cycleRepeatMode = useDesktopStore((s) => s.cycleRepeatMode);
  const toggleFavorite = useDesktopStore((s) => s.toggleFavorite);
  const toggleDesktopLyrics = useDesktopStore((s) => s.toggleDesktopLyrics);
  const updateEffects = useDesktopStore((s) => s.updateEffects);
  const setQueueDrawerOpen = useDesktopStore((s) => s.setQueueDrawerOpen);
  const showToast = useDesktopStore((s) => s.showToast);

  const [fxDrawerOpen, setFxDrawerOpen] = useState(false);
  const [idleHidden, setIdleHidden] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lyricScrollRef = useRef<HTMLDivElement>(null);

  // Heavy-mass 3D spring tilt + layered parallax refs (updated via rAF, 0 React re-renders)
  const overlayRootRef = useRef<HTMLDivElement>(null);
  const tiltWorldRef = useRef<HTMLDivElement>(null);
  const midParallaxRef = useRef<HTMLDivElement>(null);
  const topChromeRef = useRef<HTMLDivElement>(null);
  const bottomChromeRef = useRef<HTMLDivElement>(null);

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

  // Sync Kowloon Ambient Rain synthesized soundscape (independent of music track volume)
  useEffect(() => {
    const shouldPlayRain =
      visible &&
      mode === 'effects' &&
      fx.scene === 'kowloon' &&
      Boolean(fx.rainAmbienceEnabled);
    audioEngine.setRainAmbience(shouldPlayRain, fx.rainAmbienceVolume ?? 0.28);
    return () => {
      if (!visible) {
        audioEngine.setRainAmbience(false);
      }
    };
  }, [visible, mode, fx.scene, fx.rainAmbienceEnabled, fx.rainAmbienceVolume]);

  // Heavy-mass spring 3D page tilt + pointer physics loop (STRICTLY Effects Stage only; Vinyl mode unaffected)
  useEffect(() => {
    const resetTransforms = () => {
      if (tiltWorldRef.current) tiltWorldRef.current.style.transform = '';
      if (midParallaxRef.current) midParallaxRef.current.style.transform = '';
      if (topChromeRef.current) topChromeRef.current.style.transform = '';
      if (bottomChromeRef.current) bottomChromeRef.current.style.transform = '';
    };

    if (!visible || mode !== 'effects') {
      clearStagePointerInside();
      resetTransforms();
      return;
    }

    const onPointerMove = (e: PointerEvent) => {
      updateStagePointerRaw(e.clientX, e.clientY, window.innerWidth, window.innerHeight);
    };
    const onPointerLeave = () => {
      clearStagePointerInside();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      triggerStagePointerClick(e.clientX, e.clientY, window.innerWidth, window.innerHeight);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave);
    window.addEventListener('pointerdown', onPointerDown, { passive: true });

    let rafId = 0;
    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      stepStagePhysics(now);

      const mx = stagePointer.massX; // -1 left .. +1 right
      const my = stagePointer.massY; // -1 top  .. +1 bottom

      // Heavy-mass depression: corner under cursor sinks smoothly into the screen
      const rotY = mx * 7.6;
      const rotX = -my * 6.4;
      const shiftX = -mx * 14;
      const shiftY = -my * 10;

      if (tiltWorldRef.current) {
        tiltWorldRef.current.style.transform = `perspective(1450px) rotateX(${rotX.toFixed(
          3
        )}deg) rotateY(${rotY.toFixed(3)}deg) translate3d(${shiftX.toFixed(
          2
        )}px, ${shiftY.toFixed(2)}px, 0px) scale(1.045)`;
      }
      if (midParallaxRef.current) {
        midParallaxRef.current.style.transform = `translate3d(${(mx * 16).toFixed(2)}px, ${(
          my * 12
        ).toFixed(2)}px, 0px)`;
      }
      if (topChromeRef.current) {
        topChromeRef.current.style.transform = `translate3d(${(mx * 6).toFixed(2)}px, ${(
          my * 4
        ).toFixed(2)}px, 0px)`;
      }
      if (bottomChromeRef.current) {
        bottomChromeRef.current.style.transform = `translate3d(${(mx * 7).toFixed(2)}px, ${(
          my * 5
        ).toFixed(2)}px, 0px)`;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', onPointerLeave);
      window.removeEventListener('pointerdown', onPointerDown);
      clearStagePointerInside();
      resetTransforms();
    };
  }, [visible, mode]);

  // Auto-hide UI chrome in Effects Mode after 3.4s idle for pure cinema experience
  useEffect(() => {
    if (!visible || mode !== 'effects') {
      setIdleHidden(false);
      return;
    }
    const wake = () => {
      setIdleHidden(false);
      if (idleTimer.current) clearTimeout(idleTimer.current);
      if (!fxDrawerOpen) {
        idleTimer.current = setTimeout(() => setIdleHidden(true), 3400);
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
  const volPct = Math.round(settings.volume * 100);
  const activePalette: [string, string, string] = fx.colorFromCover
    ? coverPalette
    : theme.effectsPalette;

  const curLine = activeLyricIdx >= 0 ? lyrics[activeLyricIdx]?.text : lyrics[0]?.text;
  const prevLine = activeLyricIdx > 0 ? lyrics[activeLyricIdx - 1]?.text : '';
  const nextLine =
    activeLyricIdx >= 0 && activeLyricIdx + 1 < lyrics.length
      ? lyrics[activeLyricIdx + 1]?.text
      : '';
  const activeLineKey = `${currentTrack?.id || 'idle'}_${activeLyricIdx}_${curLine || ''}`;

  const sceneTabs: Array<{ id: EffectsSceneId; label: string }> = [
    { id: 'nebula', label: t('effects.sceneNebula') },
    { id: 'aurora', label: t('effects.sceneAurora') },
    { id: 'kowloon', label: t('effects.sceneKowloon') },
    { id: 'shelf', label: t('effects.sceneShelf') },
    { id: 'tactical', label: t('effects.sceneTactical') },
  ];

  const chromeOpacity = mode === 'effects' && idleHidden ? 0 : 1;

  const handleCopy = async (label: string, text?: string) => {
    if (!text) return;
    const ok = await copyToClipboard(text);
    if (ok) showToast(`已复制${label}：${text}`);
  };

  const handleVolumeWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.04 : -0.04;
    setVolume(settings.volume + delta);
  };

  return (
    <div
      ref={overlayRootRef}
      className="full-player-overlay"
      style={{
        background: '#05070e',
        color: theme.playerTextPrimary,
      }}
    >
      {/* Heavy-Mass 3D Tilted Full-Page World Container */}
      <div
        ref={tiltWorldRef}
        className="heavy-tilt-world"
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          background: `linear-gradient(155deg, ${theme.playerBgGradient[0]} 0%, ${theme.playerBgGradient[1]} 52%, ${theme.playerBgGradient[2]} 100%)`,
          transformOrigin: 'center center',
          willChange: 'transform',
        }}
      >
        {/* Background Layer: Either 5-Scene WebGL Stage OR Blurred Album Cover */}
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
                inset: -48,
                backgroundImage: `url(${currentTrack.coverUrl})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                filter: 'blur(52px) saturate(1.25)',
                opacity: 0.3,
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

        {/* Top Bar: Close + Vinyl/Effects Switcher + Scene Settings */}
        <div
          ref={topChromeRef}
          className="drag-region"
          style={{
            position: 'relative',
            zIndex: 10,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '18px 28px',
            opacity: chromeOpacity,
            transition: 'opacity 0.35s ease',
            willChange: 'transform',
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
              background: 'rgba(12, 14, 22, 0.48)',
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

          {/* Central Mode Switcher */}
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

          {/* Right: Quick Rain Toggle (Kowloon) + Stage Parameters Trigger */}
          <div className="no-drag" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {mode === 'effects' && fx.scene === 'kowloon' && (
              <button
                onClick={() =>
                  void updateEffects({ rainAmbienceEnabled: !fx.rainAmbienceEnabled })
                }
                title={t('effects.rainAmbience')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  height: 36,
                  padding: '0 13px',
                  borderRadius: 999,
                  border: '1px solid rgba(255,255,255,0.18)',
                  background: fx.rainAmbienceEnabled
                    ? 'var(--primary-grad)'
                    : 'rgba(12, 14, 22, 0.48)',
                  color: fx.rainAmbienceEnabled ? 'var(--text-on-primary)' : '#FFFFFF',
                  backdropFilter: 'blur(12px)',
                  cursor: 'pointer',
                  fontSize: 12.5,
                  fontWeight: 700,
                }}
              >
                <CloudRain size={14} />
                <span>{fx.rainAmbienceEnabled ? '雨声开' : '雨声关'}</span>
              </button>
            )}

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

        {/* Main Stage Body (Mid-Front Parallax Layer) */}
        <div
          ref={midParallaxRef}
          style={{
            position: 'relative',
            zIndex: 6,
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            minHeight: 0,
            willChange: 'transform',
            pointerEvents: mode === 'effects' ? 'none' : 'auto',
          }}
        >
          {mode === 'vinyl' ? (
            /* ─── Standard Vinyl + Synced Scrollable Lyrics Mode ─── */
            <div
              style={{
                flex: 1,
                display: 'grid',
                gridTemplateColumns: '1fr 1.15fr',
                alignItems: 'center',
                gap: 40,
                padding: '0 64px',
                minHeight: 0,
              }}
            >
              {/* Left: Vinyl Disc + Copyable Track Meta */}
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

                <div style={{ textAlign: 'center', marginTop: 26, maxWidth: 440 }}>
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                    }}
                  >
                    <span
                      className="selectable-text"
                      style={{
                        fontSize: 24,
                        fontWeight: 900,
                        fontFamily: 'var(--font-heading)',
                      }}
                      onContextMenu={(e) => {
                        if (!currentTrack) return;
                        e.preventDefault();
                        void handleCopy('曲名', currentTrack.title);
                      }}
                      title="右键或点击右侧图标复制曲名"
                    >
                      {currentTrack?.title || '未播放曲目'}
                    </span>
                    {currentTrack && (
                      <button
                        className="mini-copy-btn"
                        onClick={() => void handleCopy('曲名', currentTrack.title)}
                        title="复制曲名"
                      >
                        <Copy size={13} />
                      </button>
                    )}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      fontSize: 14,
                      opacity: 0.86,
                      marginTop: 6,
                    }}
                  >
                    <span
                      onContextMenu={(e) => {
                        if (!currentTrack) return;
                        e.preventDefault();
                        void handleCopy('歌手名', currentTrack.artist);
                      }}
                    >
                      {currentTrack ? <ArtistLinks artist={currentTrack.artist} /> : '—'}
                    </span>
                    {currentTrack && (
                      <button
                        className="mini-copy-btn"
                        onClick={() => void handleCopy('歌手名', currentTrack.artist)}
                        title="复制歌手名"
                      >
                        <Copy size={12} />
                      </button>
                    )}
                    {currentTrack?.album ? (
                      <span style={{ opacity: 0.7 }}> · {currentTrack.album}</span>
                    ) : null}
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
                          transition: 'all 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
                          transform: active ? 'scale(1.03)' : 'scale(1)',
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
            /* ─── Effects Stage: Sculpted Movable-Type Lyrics Overlay ─── */
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: fx.lyricPosition === 'bottom' ? 'flex-end' : 'center',
                alignItems: fx.lyricPosition === 'left' ? 'flex-start' : 'center',
                padding:
                  fx.lyricPosition === 'bottom'
                    ? '0 48px 34px'
                    : fx.lyricPosition === 'left'
                      ? '0 72px'
                      : '0 48px',
                pointerEvents: 'none',
              }}
            >
              <MovableTypeLyrics
                lineKey={activeLineKey}
                currentText={curLine || currentTrack?.title || '音響再生装置 〇一 · 视觉舞台'}
                prevText={prevLine}
                nextText={nextLine}
                fallbackArtist={currentTrack?.artist}
                position={fx.lyricPosition}
                scale={fx.lyricScale}
                opacity={fx.lyricOpacity}
                accentColor={activePalette[0]}
                secondaryColor={activePalette[1]}
              />

              {/* Right-side Effects Control Popover */}
              {fxDrawerOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: 8,
                    right: 28,
                    width: 318,
                    padding: 18,
                    borderRadius: 16,
                    background: 'rgba(12, 14, 22, 0.86)',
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

                  {fx.scene === 'kowloon' && (
                    <div
                      style={{
                        padding: '10px 12px',
                        borderRadius: 10,
                        background: 'rgba(255,255,255,0.06)',
                        border: '1px solid rgba(255,255,255,0.12)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>{t('effects.rainAmbience')}</span>
                        <input
                          type="checkbox"
                          checked={Boolean(fx.rainAmbienceEnabled)}
                          onChange={(e) =>
                            void updateEffects({ rainAmbienceEnabled: e.target.checked })
                          }
                        />
                      </label>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', opacity: 0.78 }}>
                          <span>{t('effects.rainVolume')}</span>
                          <span>{Math.round((fx.rainAmbienceVolume ?? 0.28) * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={fx.rainAmbienceVolume ?? 0.28}
                          onChange={(e) =>
                            void updateEffects({ rainAmbienceVolume: parseFloat(e.target.value) })
                          }
                          style={{ width: '100%', accentColor: 'var(--primary)' }}
                        />
                      </div>
                    </div>
                  )}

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
                            background:
                              fx.quality === q ? 'var(--primary-grad)' : 'rgba(255,255,255,0.06)',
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
                            background:
                              fx.lyricPosition === p
                                ? 'var(--primary-grad)'
                                : 'rgba(255,255,255,0.06)',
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
                      onChange={(e) =>
                        void updateEffects({ lyricScale: parseFloat(e.target.value) })
                      }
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
                      onChange={(e) =>
                        void updateEffects({ lyricOpacity: parseFloat(e.target.value) })
                      }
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
                      onChange={(e) =>
                        void updateEffects({ particleDensity: parseFloat(e.target.value) })
                      }
                      style={{ width: '100%', accentColor: 'var(--primary)' }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom Floating Transport, Copyable Track Info, Independent Volume & Scene Switcher */}
        <div
          ref={bottomChromeRef}
          style={{
            position: 'relative',
            zIndex: 10,
            padding: '12px 34px 24px',
            opacity: chromeOpacity,
            transition: 'opacity 0.35s ease',
            willChange: 'transform',
          }}
        >
          {mode === 'effects' && currentTrack && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                marginBottom: 10,
                fontSize: 13.5,
                color: 'rgba(255,255,255,0.88)',
                textShadow: '0 2px 10px rgba(0,0,0,0.75)',
              }}
            >
              <span
                className="selectable-text"
                style={{ fontWeight: 700 }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  void handleCopy('曲名', currentTrack.title);
                }}
              >
                {currentTrack.title}
              </span>
              <button
                className="mini-copy-btn"
                onClick={() => void handleCopy('曲名', currentTrack.title)}
                title="复制曲名"
              >
                <Copy size={11.5} />
              </button>
              <span style={{ opacity: 0.5 }}> · </span>
              <span
                onContextMenu={(e) => {
                  e.preventDefault();
                  void handleCopy('歌手名', currentTrack.artist);
                }}
              >
                <ArtistLinks artist={currentTrack.artist} />
              </span>
              <button
                className="mini-copy-btn"
                onClick={() => void handleCopy('歌手名', currentTrack.artist)}
                title="复制歌手名"
              >
                <Copy size={11.5} />
              </button>
            </div>
          )}

          {/* 5 Scene Preset Pills in Effects Mode */}
          {mode === 'effects' && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                marginBottom: 14,
                flexWrap: 'wrap',
              }}
            >
              {sceneTabs.map((sc) => (
                <button
                  key={sc.id}
                  onClick={() => void updateEffects({ scene: sc.id })}
                  style={{
                    padding: '6px 15px',
                    borderRadius: 999,
                    border:
                      fx.scene === sc.id
                        ? '1px solid transparent'
                        : '1px solid rgba(255,255,255,0.2)',
                    background:
                      fx.scene === sc.id ? 'var(--primary-grad)' : 'rgba(12, 14, 22, 0.56)',
                    color: fx.scene === sc.id ? 'var(--text-on-primary)' : '#FFFFFF',
                    backdropFilter: 'blur(12px)',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    transition: 'transform 0.14s ease',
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
              maxWidth: 800,
              margin: '0 auto 14px',
            }}
          >
            <span
              style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, opacity: 0.78, width: 42 }}
            >
              {formatDurationMs(positionMs)}
            </span>
            <div
              style={{
                flex: 1,
                height: 6,
                borderRadius: 99,
                background: 'rgba(255,255,255,0.22)',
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
              <div
                style={{ width: `${pct}%`, height: '100%', background: 'var(--primary-grad)' }}
              />
            </div>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 11.5,
                opacity: 0.78,
                width: 42,
                textAlign: 'right',
              }}
            >
              {formatDurationMs(durationMs)}
            </span>
          </div>

          {/* Transport Buttons + Independent Volume Slider */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 16,
              flexWrap: 'wrap',
            }}
          >
            <button
              className="icon-btn"
              style={{ color: '#FFFFFF' }}
              onClick={() => void cycleRepeatMode()}
              title="切换循环模式"
            >
              {settings.repeatMode === 'shuffle' ? (
                <Shuffle size={18} />
              ) : settings.repeatMode === 'track' ? (
                <Repeat1 size={18} />
              ) : (
                <Repeat size={18} />
              )}
            </button>

            <button
              className="icon-btn"
              style={{ color: '#FFFFFF' }}
              onClick={() => void playPrevious()}
              title="上一首"
            >
              <SkipBack size={22} />
            </button>

            <button
              className="play-main-btn"
              style={{ width: 52, height: 52 }}
              onClick={() => void togglePlayPause()}
              title="播放 / 暂停"
            >
              {isPlaying ? (
                <Pause size={22} fill="currentColor" />
              ) : (
                <Play size={22} fill="currentColor" style={{ marginLeft: 3 }} />
              )}
            </button>

            <button
              className="icon-btn"
              style={{ color: '#FFFFFF' }}
              onClick={() => void playNext(true)}
              title="下一首"
            >
              <SkipForward size={22} />
            </button>

            {Boolean(currentTrack?.extra?.isPodcast) && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <button
                  onClick={() => skipBySeconds(-15)}
                  title="快退 15 秒"
                  style={{
                    height: 30,
                    padding: '0 9px',
                    borderRadius: 999,
                    border: '1px solid rgba(255,255,255,0.2)',
                    background: 'rgba(12,14,22,0.52)',
                    color: '#FFFFFF',
                    fontFamily: 'var(--font-mono)',
                    fontSize: 11.5,
                    cursor: 'pointer',
                  }}
                >
                  -15s
                </button>
                <button
                  onClick={() => skipBySeconds(15)}
                  title="快进 15 秒"
                  style={{
                    height: 30,
                    padding: '0 9px',
                    borderRadius: 999,
                    border: '1px solid rgba(255,255,255,0.2)',
                    background: 'rgba(12,14,22,0.52)',
                    color: '#FFFFFF',
                    fontFamily: 'var(--font-mono)',
                    fontSize: 11.5,
                    cursor: 'pointer',
                  }}
                >
                  +15s
                </button>
                <button
                  onClick={() => cyclePodcastRate()}
                  title="切换播客播放倍速"
                  style={{
                    height: 30,
                    padding: '0 10px',
                    borderRadius: 999,
                    border: 'none',
                    background: 'var(--primary-grad)',
                    color: 'var(--text-on-primary)',
                    fontFamily: 'var(--font-mono)',
                    fontWeight: 800,
                    fontSize: 11.5,
                    cursor: 'pointer',
                  }}
                >
                  {podcastRate}x
                </button>
              </div>
            )}

            {currentTrack && (
              <button
                className="icon-btn"
                style={{ color: '#FFFFFF' }}
                onClick={() => void toggleFavorite(currentTrack)}
                title={isFav ? '取消喜欢' : '加入我喜欢'}
              >
                <Heart
                  size={19}
                  fill={isFav ? 'var(--coral)' : 'none'}
                  color={isFav ? 'var(--coral)' : '#FFFFFF'}
                />
              </button>
            )}

            {/* Independent PC Volume Control (Mute Memory + Slider + % + Mouse Wheel) */}
            <div
              onWheel={handleVolumeWheel}
              title="独立软件音量（支持滚轮微调 · Ctrl+↑/↓ · Ctrl+M 静音）"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 10px',
                borderRadius: 999,
                background: 'rgba(12, 14, 22, 0.48)',
                border: '1px solid rgba(255,255,255,0.16)',
                backdropFilter: 'blur(10px)',
              }}
            >
              <button
                className="icon-btn"
                style={{ width: 26, height: 26, color: '#FFFFFF' }}
                onClick={() => toggleMute()}
                title="静音 / 恢复音量 (Ctrl+M)"
              >
                {volPct === 0 ? (
                  <VolumeX size={16} />
                ) : volPct < 50 ? (
                  <Volume1 size={16} />
                ) : (
                  <Volume2 size={16} />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={settings.volume}
                onChange={(e) => setVolume(parseFloat(e.target.value))}
                style={{ width: 84, accentColor: 'var(--primary)', cursor: 'pointer' }}
              />
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  width: 34,
                  textAlign: 'right',
                  color: 'rgba(255,255,255,0.84)',
                }}
              >
                {volPct}%
              </span>
            </div>

            <button
              className="icon-btn"
              style={{
                color: settings.desktopLyricsEnabled ? 'var(--primary)' : '#FFFFFF',
                fontWeight: 800,
              }}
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
            <div style={{ textAlign: 'center', fontSize: 11, opacity: 0.52, marginTop: 8 }}>
              {t('effects.hideUiHint')} · 点击画面可激发光电涟漪 / 极光彗星
            </div>
          )}
        </div>
      </div>

      {/* Interactive Photonic Cursor Glow, Silk Trail & Click Ripple Layer (Effects Stage ONLY) */}
      <PhotonicCursorOverlay
        palette={activePalette}
        active={visible && mode === 'effects'}
        subtle={false}
      />
    </div>
  );
};
