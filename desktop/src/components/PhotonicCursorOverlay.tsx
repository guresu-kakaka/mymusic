import React, { useEffect, useRef } from 'react';
import { audioEngine } from '../audio/audioEngine';
import { stagePointer } from '../utils/stagePhysics';

interface PhotonicCursorOverlayProps {
  palette: [string, string, string];
  active: boolean;
  /** Slightly softer in Vinyl Mode so album art & scrollable lyrics stay ultra clear */
  subtle?: boolean;
}

interface TrailPoint {
  x: number;
  y: number;
  age: number;
  maxAge: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  age: number;
  maxAge: number;
  colorIdx: number;
}

interface Ripple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [160, 140, 255];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/**
 * Silky, anti-flicker photonic cursor aura, iridescent light-silk ribbon trail,
 * micro-spark particles, and click shockwave rings layered over the Fullscreen Player.
 */
export const PhotonicCursorOverlay: React.FC<PhotonicCursorOverlayProps> = ({
  palette,
  active,
  subtle = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paletteRef = useRef(palette);
  const subtleRef = useRef(subtle);
  paletteRef.current = palette;
  subtleRef.current = subtle;

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();
    window.addEventListener('resize', resize);

    const trail: TrailPoint[] = [];
    const sparks: Spark[] = [];
    const ripples: Ripple[] = [];

    let smoothX = width * 0.5;
    let smoothY = height * 0.5;
    let lastTrailX = smoothX;
    let lastTrailY = smoothY;
    let lastClickSeq = stagePointer.clickSeq;
    let haloOpacity = 0;
    let lastFrame = performance.now();
    let rafId = 0;

    const render = (now: number) => {
      rafId = requestAnimationFrame(render);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
      lastFrame = now;

      const spec = audioEngine.getSpectrumFrame();
      const [r1, g1, b1] = hexToRgb(paletteRef.current[0]);
      const [r2, g2, b2] = hexToRgb(paletteRef.current[1]);
      const [r3, g3, b3] = hexToRgb(paletteRef.current[2]);
      const colors: Array<[number, number, number]> = [
        [r1, g1, b1],
        [r2, g2, b2],
        [r3, g3, b3],
      ];
      const intensity = subtleRef.current ? 0.65 : 1.0;

      // Smoothly track cursor with slight photonic lag
      if (stagePointer.inside) {
        smoothX += (stagePointer.clientX - smoothX) * Math.min(1, dt * 22);
        smoothY += (stagePointer.clientY - smoothY) * Math.min(1, dt * 22);
        haloOpacity += (1 - haloOpacity) * Math.min(1, dt * 6);
      } else {
        haloOpacity += (0 - haloOpacity) * Math.min(1, dt * 4);
      }

      // Add trail points & micro-sparks when cursor moves
      const moveDist = Math.hypot(smoothX - lastTrailX, smoothY - lastTrailY);
      if (stagePointer.inside && moveDist > 2.2) {
        const vx = (smoothX - lastTrailX) / Math.max(dt, 0.008);
        const vy = (smoothY - lastTrailY) / Math.max(dt, 0.008);
        trail.push({ x: smoothX, y: smoothY, age: 0, maxAge: 0.42 });
        if (trail.length > 34) trail.shift();

        const sparkCount = Math.min(4, Math.floor(moveDist / 10) + 1);
        for (let i = 0; i < sparkCount; i++) {
          if (sparks.length >= 90) break;
          const ang = Math.random() * Math.PI * 2;
          const spd = 18 + Math.random() * 58;
          sparks.push({
            x: smoothX + (Math.random() - 0.5) * 14,
            y: smoothY + (Math.random() - 0.5) * 14,
            vx: Math.cos(ang) * spd + vx * 0.07,
            vy: Math.sin(ang) * spd + vy * 0.07 - 16,
            size: 1.4 + Math.random() * 2.6,
            age: 0,
            maxAge: 0.45 + Math.random() * 0.5,
            colorIdx: Math.floor(Math.random() * 3),
          });
        }
        lastTrailX = smoothX;
        lastTrailY = smoothY;
      }

      // Click photonic ripple + burst sparks
      if (stagePointer.clickSeq !== lastClickSeq) {
        lastClickSeq = stagePointer.clickSeq;
        ripples.push({
          x: stagePointer.clientX,
          y: stagePointer.clientY,
          radius: 10,
          maxRadius: subtleRef.current ? 150 : 230,
          alpha: 0.72 * intensity,
        });
        for (let i = 0; i < 16; i++) {
          const ang = (i / 16) * Math.PI * 2 + Math.random() * 0.25;
          const spd = 60 + Math.random() * 140;
          sparks.push({
            x: stagePointer.clientX,
            y: stagePointer.clientY,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            size: 2.0 + Math.random() * 2.8,
            age: 0,
            maxAge: 0.55 + Math.random() * 0.35,
            colorIdx: i % 3,
          });
        }
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'lighter';

      // 1. Volumetric ambient photonic spotlight following cursor (gentle smooth breathing)
      if (haloOpacity > 0.01) {
        const swellRadius = (155 + spec.swell * 55 + stagePointer.pointerSpeed * 38) * (subtleRef.current ? 0.85 : 1);
        const outerGrad = ctx.createRadialGradient(smoothX, smoothY, 0, smoothX, smoothY, swellRadius);
        outerGrad.addColorStop(0, `rgba(${r1},${g1},${b1},${(0.24 * haloOpacity * intensity).toFixed(3)})`);
        outerGrad.addColorStop(0.35, `rgba(${r2},${g2},${b2},${(0.11 * haloOpacity * intensity).toFixed(3)})`);
        outerGrad.addColorStop(0.72, `rgba(${r3},${g3},${b3},${(0.035 * haloOpacity * intensity).toFixed(3)})`);
        outerGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = outerGrad;
        ctx.beginPath();
        ctx.arc(smoothX, smoothY, swellRadius, 0, Math.PI * 2);
        ctx.fill();

        // Crisp luminous inner photonic core
        const coreR = 24 + spec.swell * 8;
        const coreGrad = ctx.createRadialGradient(smoothX, smoothY, 0, smoothX, smoothY, coreR);
        coreGrad.addColorStop(0, `rgba(255,255,255,${(0.38 * haloOpacity * intensity).toFixed(3)})`);
        coreGrad.addColorStop(0.42, `rgba(${r1},${g1},${b1},${(0.22 * haloOpacity * intensity).toFixed(3)})`);
        coreGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.arc(smoothX, smoothY, coreR, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Iridescent silk-ribbon trail
      for (let i = trail.length - 1; i >= 0; i--) {
        trail[i].age += dt;
        if (trail[i].age >= trail[i].maxAge) {
          trail.splice(i, 1);
        }
      }
      if (trail.length >= 2) {
        for (let i = 1; i < trail.length; i++) {
          const p0 = trail[i - 1];
          const p1 = trail[i];
          const life = 1 - p1.age / p1.maxAge;
          const ratio = i / trail.length;
          const alpha = life * ratio * 0.55 * intensity;
          if (alpha <= 0.005) continue;

          // Outer chromatic glow ribbon
          ctx.strokeStyle = `rgba(${Math.round(r1 + (r2 - r1) * ratio)},${Math.round(
            g1 + (g2 - g1) * ratio
          )},${Math.round(b1 + (b2 - b1) * ratio)},${alpha.toFixed(3)})`;
          ctx.lineWidth = (2.5 + ratio * 9.5) * life;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();

          // White photonic core filament
          ctx.strokeStyle = `rgba(255,255,255,${(alpha * 0.72).toFixed(3)})`;
          ctx.lineWidth = Math.max(0.8, (1 + ratio * 2.6) * life);
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
      }

      // 3. Drifting photonic sparks
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.age += dt;
        if (s.age >= s.maxAge) {
          sparks.splice(i, 1);
          continue;
        }
        s.vx *= Math.pow(0.22, dt);
        s.vy *= Math.pow(0.22, dt);
        s.x += s.vx * dt;
        s.y += s.vy * dt;

        const life = 1 - s.age / s.maxAge;
        const [sr, sg, sb] = colors[s.colorIdx];
        const rad = s.size * (0.45 + 0.55 * life);
        const sgGrad = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, rad * 2.4);
        sgGrad.addColorStop(0, `rgba(255,255,255,${(0.85 * life * intensity).toFixed(3)})`);
        sgGrad.addColorStop(0.45, `rgba(${sr},${sg},${sb},${(0.55 * life * intensity).toFixed(3)})`);
        sgGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = sgGrad;
        ctx.beginPath();
        ctx.arc(s.x, s.y, rad * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Click photonic shockwave rings (soft volumetric feathered halo, no harsh 1px vector line)
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.radius += (rp.maxRadius - rp.radius) * Math.min(1, dt * 6.0) + 42 * dt;
        rp.alpha *= Math.pow(0.055, dt);
        if (rp.alpha < 0.015 || rp.radius >= rp.maxRadius) {
          ripples.splice(i, 1);
          continue;
        }
        const innerR = Math.max(0, rp.radius - 18);
        const outerR = rp.radius + 14;
        const rGrad = ctx.createRadialGradient(rp.x, rp.y, innerR, rp.x, rp.y, outerR);
        rGrad.addColorStop(0, 'rgba(0,0,0,0)');
        rGrad.addColorStop(0.55, `rgba(${r2},${g2},${b2},${(rp.alpha * 0.42).toFixed(3)})`);
        rGrad.addColorStop(0.75, `rgba(255,255,255,${(rp.alpha * 0.34).toFixed(3)})`);
        rGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rGrad;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, outerR, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [active]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 18,
        pointerEvents: 'none',
      }}
    />
  );
};
