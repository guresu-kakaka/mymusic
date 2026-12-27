import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { Lock, Pause, Play, SkipBack, SkipForward, Unlock, X } from 'lucide-react';
import { DesktopLyricPayload } from './types';

const DesktopLyricsApp: React.FC = () => {
  const [payload, setPayload] = useState<DesktopLyricPayload>({
    currentLine: '音響再生装置 〇一 · 桌面歌词已就绪',
    nextLine: '拖动空白处可移动位置 · 悬停可切歌或锁定穿透',
    trackTitle: '',
    trackArtist: '',
    isPlaying: false,
    accentColor: '#9F7BFF',
    locked: false,
  });
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    if (!window.onkyo) return;
    return window.onkyo.onDesktopLyricUpdate((next) => setPayload(next));
  }, []);

  const btnStyle: React.CSSProperties = {
    width: 24,
    height: 24,
    borderRadius: 999,
    border: 'none',
    background: 'rgba(255,255,255,0.12)',
    color: '#FFFFFF',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
  };

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        width: '100vw',
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '6px 18px',
        borderRadius: 14,
        background: hovered && !payload.locked ? 'rgba(14, 16, 24, 0.56)' : 'transparent',
        border: hovered && !payload.locked ? '1px solid rgba(255,255,255,0.16)' : '1px solid transparent',
        transition: 'background 0.2s ease, border-color 0.2s ease',
        fontFamily: '"Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
        userSelect: 'none',
        // @ts-expect-error Electron drag region
        WebkitAppRegion: payload.locked ? 'no-drag' : 'drag',
      }}
    >
      {/* Mini Hover Controls */}
      {hovered && !payload.locked && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 4,
            // @ts-expect-error Electron no-drag
            WebkitAppRegion: 'no-drag',
          }}
        >
          <button style={btnStyle} onClick={() => window.onkyo?.sendLyricsControl('prev')} title="上一首">
            <SkipBack size={12} />
          </button>
          <button style={btnStyle} onClick={() => window.onkyo?.sendLyricsControl('toggle')} title="播放/暂停">
            {payload.isPlaying ? <Pause size={12} /> : <Play size={12} />}
          </button>
          <button style={btnStyle} onClick={() => window.onkyo?.sendLyricsControl('next')} title="下一首">
            <SkipForward size={12} />
          </button>
          <button
            style={btnStyle}
            onClick={() => window.onkyo?.sendLyricsControl('toggleLock')}
            title="锁定鼠标穿透（可在主界面设置解锁）"
          >
            {payload.locked ? <Lock size={12} /> : <Unlock size={12} />}
          </button>
          <button style={btnStyle} onClick={() => window.onkyo?.sendLyricsControl('close')} title="隐藏桌面歌词">
            <X size={12} />
          </button>
        </div>
      )}

      {/* Primary Active Lyric Line */}
      <div
        style={{
          fontSize: 25,
          fontWeight: 900,
          color: '#FFFFFF',
          textAlign: 'center',
          lineHeight: 1.25,
          letterSpacing: '0.4px',
          textShadow: `0 0 18px ${payload.accentColor}, 0 2px 6px rgba(0,0,0,0.92), 0 0 2px #000`,
          maxWidth: '100%',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {payload.currentLine}
      </div>

      {/* Next Line */}
      {payload.nextLine && (
        <div
          style={{
            fontSize: 13.5,
            fontWeight: 600,
            color: 'rgba(255, 255, 255, 0.78)',
            marginTop: 3,
            textShadow: '0 1px 5px rgba(0,0,0,0.95)',
            maxWidth: '100%',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {payload.nextLine}
        </div>
      )}
    </div>
  );
};

ReactDOM.createRoot(document.getElementById('lyrics-root')!).render(
  <React.StrictMode>
    <DesktopLyricsApp />
  </React.StrictMode>
);
