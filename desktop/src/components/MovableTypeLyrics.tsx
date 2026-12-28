import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LyricStagePosition } from '../types';
import { ArtistLinks } from './ArtistLinks';

interface MovableTypeLyricsProps {
  lineKey: string;
  currentText: string;
  prevText: string;
  nextText: string;
  fallbackArtist?: string;
  position: LyricStagePosition;
  scale: number;
  opacity: number;
  accentColor: string;
  secondaryColor: string;
}

interface GlyphBlock {
  text: string;
  isSpace: boolean;
  delayMs: number;
  offsetY: number;
  tiltDeg: number;
  scaleVar: number;
  enterY: number;
  enterRot: number;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRandom(seed: number): () => number {
  let s = seed || 123456789;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Splits a lyric line into movable-type blocks:
 * - CJK / Kana / Hangul / punctuation -> individual sculptural letterpress tiles
 * - Latin words / numbers -> grouped as whole words so English lyrics stay crisp & readable
 */
function tokenizeMovableBlocks(text: string): string[] {
  const tokens: string[] = [];
  const regex = /([A-Za-z0-9'’-]+|\s+|.)/gu;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    tokens.push(match[0]);
  }
  return tokens;
}

function buildMovableGlyphs(text: string, lineKey: string): GlyphBlock[] {
  const tokens = tokenizeMovableBlocks(text);
  const rand = seededRandom(hashSeed(`${lineKey}|${text}`));
  const visibleCount = Math.max(1, tokens.filter((t) => t.trim().length > 0).length);
  // Keep total entrance sweep between ~380ms and ~720ms regardless of line length
  const baseStep = Math.min(44, Math.max(18, 520 / visibleCount));

  let visIdx = 0;
  return tokens.map((tok) => {
    const isSpace = /^\s+$/.test(tok);
    if (isSpace) {
      return {
        text: tok,
        isSpace: true,
        delayMs: 0,
        offsetY: 0,
        tiltDeg: 0,
        scaleVar: 1,
        enterY: 0,
        enterRot: 0,
      };
    }

    const r1 = rand();
    const r2 = rand();
    const r3 = rand();
    const r4 = rand();

    // Organic movable-type stagger: wave progression + subtle scattered hand-set jitter
    const jitter = (r1 - 0.35) * 115;
    const delayMs = Math.max(0, Math.round(visIdx * baseStep + jitter));

    // Gentle staggered baseline (参差错落) & micro letterpress tilt (±2.4°)
    const wave = Math.sin(visIdx * 1.15 + r2 * 2.2) * 3.8;
    const offsetY = Number((wave + (r2 - 0.5) * 5.2).toFixed(1));
    const tiltDeg = Number(((r3 - 0.5) * 4.8).toFixed(2));
    const scaleVar = Number((0.95 + r4 * 0.13).toFixed(3));
    const enterY = Math.round(16 + r1 * 18);
    const enterRot = Number((tiltDeg + (r2 - 0.5) * 9.5).toFixed(2));

    visIdx += 1;
    return {
      text: tok,
      isSpace: false,
      delayMs,
      offsetY,
      tiltDeg,
      scaleVar,
      enterY,
      enterRot,
    };
  });
}

/**
 * Letterpress / Movable-Type Lyric Stage (活字印刷参差浮现):
 * - Incoming current line stamps in glyph-by-glyph with organic staggered timing, subtle
 *   vertical baseline offsets, ±2.5° lead-type tilt, and ink-mist de-blurring.
 * - Outgoing line dissolves upward smoothly into ink mist instead of snapping away.
 * - Previous & upcoming lines float atmospherically above and below.
 */
export const MovableTypeLyrics: React.FC<MovableTypeLyricsProps> = ({
  lineKey,
  currentText,
  prevText,
  nextText,
  fallbackArtist,
  position,
  scale,
  opacity,
  accentColor,
  secondaryColor,
}) => {
  const [exiting, setExiting] = useState<{ key: string; text: string } | null>(null);
  const prevRenderedRef = useRef<{ key: string; text: string }>({
    key: lineKey,
    text: currentText,
  });

  useEffect(() => {
    const prev = prevRenderedRef.current;
    if (prev.key !== lineKey && prev.text && prev.text !== currentText) {
      setExiting({ key: `${prev.key}_exit_${Date.now()}`, text: prev.text });
      const timer = setTimeout(() => {
        setExiting((cur) => (cur?.text === prev.text ? null : cur));
      }, 680);
      prevRenderedRef.current = { key: lineKey, text: currentText };
      return () => clearTimeout(timer);
    }
    prevRenderedRef.current = { key: lineKey, text: currentText };
  }, [lineKey, currentText]);

  const glyphs = useMemo(
    () => buildMovableGlyphs(currentText, lineKey),
    [currentText, lineKey]
  );

  const align = position === 'left' ? 'left' : 'center';
  const justify = position === 'left' ? 'flex-start' : 'center';

  return (
    <div
      className="movable-lyrics-stage"
      style={{
        textAlign: align,
        maxWidth: 880,
        opacity,
        position: 'relative',
      }}
    >
      {/* Dimmed Atmospheric Previous Line */}
      <div
        key={`prev_${prevText}`}
        className="movable-prev-line"
        style={{
          fontSize: Math.round(17 * scale),
          minHeight: Math.round(24 * scale),
          marginBottom: 14,
          textAlign: align,
        }}
      >
        {prevText || '\u00A0'}
      </div>

      {/* Active Movable-Type Line Container (with floating exiting ink ghost) */}
      <div
        style={{
          position: 'relative',
          minHeight: Math.round(52 * scale),
          display: 'flex',
          alignItems: 'center',
          justifyContent: justify,
        }}
      >
        {/* Outgoing Line: Smooth Upward Ink-Mist Dissolve */}
        {exiting && (
          <div
            key={exiting.key}
            className="movable-line-exit"
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: justify,
              flexWrap: 'wrap',
              fontSize: Math.round(35 * scale),
              fontWeight: 900,
              fontFamily: 'var(--font-heading)',
              lineHeight: 1.42,
              pointerEvents: 'none',
            }}
          >
            {exiting.text}
          </div>
        )}

        {/* Current Line: Staggered Lead-Type Stamp Emergence */}
        <div
          key={lineKey}
          className="movable-line-current"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'baseline',
            justifyContent: justify,
            fontSize: Math.round(36 * scale),
            fontWeight: 900,
            fontFamily: 'var(--font-heading)',
            lineHeight: 1.44,
            letterSpacing: '0.04em',
            color: '#FFFFFF',
            textShadow: `0 0 24px ${accentColor}88, 0 0 46px ${secondaryColor}44, 0 5px 20px rgba(0,0,0,0.82)`,
          }}
        >
          {glyphs.map((g, idx) =>
            g.isSpace ? (
              <span key={idx} style={{ width: '0.32em', display: 'inline-block' }}>
                {'\u00A0'}
              </span>
            ) : (
              <span
                key={`${lineKey}_${idx}`}
                className="movable-glyph"
                style={
                  {
                    '--delay': `${g.delayMs}ms`,
                    '--ty': `${g.offsetY}px`,
                    '--rot': `${g.tiltDeg}deg`,
                    '--sc': g.scaleVar,
                    '--enter-y': `${g.enterY}px`,
                    '--enter-rot': `${g.enterRot}deg`,
                  } as React.CSSProperties
                }
              >
                {g.text}
              </span>
            )
          )}
        </div>
      </div>

      {/* Upcoming Next Line (Soft Anticipation Float) */}
      {nextText ? (
        <div
          key={`next_${nextText}`}
          className="movable-next-line"
          style={{
            fontSize: Math.round(18 * scale),
            marginTop: 16,
            textAlign: align,
          }}
        >
          {nextText}
        </div>
      ) : (
        fallbackArtist && (
          <div
            style={{
              fontSize: Math.round(15 * scale),
              color: 'rgba(255,255,255,0.74)',
              marginTop: 14,
              pointerEvents: 'auto',
            }}
          >
            <ArtistLinks artist={fallbackArtist} />
          </div>
        )
      )}
    </div>
  );
};
