import React, { useEffect, useRef } from 'react';
import { useDesktopStore } from '../store/useDesktopStore';
import { getTheme } from '../themes';

/**
 * Optional ultra-lightweight ambient floating particle canvas behind the main window
 * (toggled in Settings or Theme Picker; pauses automatically when Fullscreen Stage is open).
 */
export const AmbientParticles: React.FC = () => {
  const enabled = useDesktopStore((s) => s.settings.effects.ambientMainParticles);
  const fullPlayerVisible = useDesktopStore((s) => s.fullPlayerVisible);
  const themeId = useDesktopStore((s) => s.settings.themeId);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!enabled || fullPlayerVisible) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const theme = getTheme(themeId);
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const dots = Array.from({ length: 42 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: 1.2 + Math.random() * 2.4,
      vx: (Math.random() - 0.5) * 0.35,
      vy: -0.15 - Math.random() * 0.35,
      alpha: 0.16 + Math.random() * 0.34,
    }));

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = theme.primary;
      for (const d of dots) {
        d.x += d.vx;
        d.y += d.vy;
        if (d.y < -8) {
          d.y = canvas.height + 8;
          d.x = Math.random() * canvas.width;
        }
        if (d.x < -8) d.x = canvas.width + 8;
        if (d.x > canvas.width + 8) d.x = -8;
        ctx.globalAlpha = d.alpha;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [enabled, fullPlayerVisible, themeId]);

  if (!enabled || fullPlayerVisible) return null;

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'fixed',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 1,
      }}
    />
  );
};
