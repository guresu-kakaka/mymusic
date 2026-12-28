import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { audioEngine } from '../audio/audioEngine';
import { stagePointer } from '../utils/stagePhysics';
import { EffectsSettings, TrackItem } from '../types';

interface MineradioStageCanvasProps {
  effects: EffectsSettings;
  palette: [string, string, string];
  queue: TrackItem[];
  queueIndex: number;
  currentTrack: TrackItem | null;
  onSelectTrack: (track: TrackItem) => void;
}

function createGlowSpriteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.24, 'rgba(255,255,255,0.82)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.22)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createRingRippleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  const grad = ctx.createRadialGradient(64, 64, 34, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.12)');
  grad.addColorStop(0.82, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.94, 'rgba(255,255,255,0.25)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createMistTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(210,235,255,0.42)');
  grad.addColorStop(0.5, 'rgba(130,180,255,0.16)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createFallbackCoverTexture(title: string, artist: string, colorHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, colorHex);
  grad.addColorStop(1, '#12131a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, 232, 232);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = 'bold 22px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title.slice(0, 12), 128, 122);
  ctx.fillStyle = 'rgba(255,255,255,0.68)';
  ctx.font = '15px "Segoe UI", sans-serif';
  ctx.fillText(artist.slice(0, 16), 128, 154);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ─── 1. Silky Anti-Flicker Aurora & Night Cosmos Shader ─────────────────── */
const AURORA_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const AURORA_FRAGMENT = `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uSwell;
  uniform float uMid;
  uniform float uTreble;
  uniform vec2 uRes;
  uniform vec2 uMouse;
  uniform vec3 uColor1;
  uniform vec3 uColor2;
  uniform vec3 uColor3;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.52;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.02;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y);
    float t = uTime * 0.14;

    // Gentle photonic cursor gravity bend in aurora curtains
    vec2 mUv = uMouse * vec2(uRes.x / min(uRes.x, uRes.y), uRes.y / min(uRes.x, uRes.y)) * 0.5;
    vec2 toMouse = uv - mUv;
    float mDist = length(toMouse);
    vec2 warp = toMouse * exp(-mDist * 2.4) * 0.16;

    // Deep cosmic indigo sky gradient
    vec3 skyTop = vec3(0.015, 0.02, 0.055);
    vec3 skyMid = vec3(0.03, 0.045, 0.105);
    vec3 skyHorizon = vec3(0.045, 0.07, 0.13);
    vec3 col = mix(skyHorizon, skyTop, smoothstep(-0.55, 0.62, uv.y));
    col = mix(col, skyMid, exp(-abs(uv.y) * 2.4) * 0.5);

    // Sweeping vertical silk aurora curtains (luminous cosmic emerald/cyan/violet blended with theme)
    vec2 aUv = uv - warp;
    vec3 aurCol1 = mix(vec3(0.18, 0.92, 0.78), uColor1, 0.48);
    vec3 aurCol2 = mix(vec3(0.42, 0.56, 1.0), uColor2, 0.48);
    vec3 aurCol3 = mix(vec3(0.86, 0.42, 0.98), uColor3, 0.52);

    float wave1 = sin(aUv.x * 2.1 + t * 1.25 + fbm(vec2(aUv.x * 1.35 + t * 0.45, t * 0.3)) * 2.8);
    float curtain1 = exp(-abs(aUv.y - wave1 * 0.24 - 0.16) * (3.2 - uSwell * 0.7));
    float ray1 = smoothstep(0.22, 0.78, fbm(vec2(aUv.x * 5.6 + t * 0.55, aUv.y * 0.95 - t * 0.4)));

    float wave2 = cos(aUv.x * 1.8 - t * 1.05 + fbm(vec2(aUv.x * 1.65 - t * 0.35, 2.5 + t * 0.28)) * 2.5);
    float curtain2 = exp(-abs(aUv.y - wave2 * 0.28 + 0.02) * (2.8 - uMid * 0.55));
    float ray2 = smoothstep(0.26, 0.82, fbm(vec2(aUv.x * 4.8 - t * 0.48, aUv.y * 1.15 + t * 0.32)));

    // Blend luminous aurora bands smoothly (zero harsh strobe)
    col += aurCol1 * curtain1 * ray1 * (0.72 + uSwell * 0.48);
    col += aurCol2 * curtain2 * ray2 * (0.64 + uMid * 0.42);
    col += aurCol3 * curtain1 * curtain2 * (0.42 + uTreble * 0.32);

    // Subtle galactic nebula haze band across upper cosmos
    float milky = fbm(vec2(uv.x * 2.4 + uv.y * 1.2 + 1.4, uv.y * 2.2 - uv.x * 0.9));
    float band = exp(-abs(uv.y - uv.x * 0.32 - 0.18) * 3.4);
    col += mix(aurCol2, vec3(0.65, 0.82, 1.0), 0.55) * band * milky * 0.26;

    // Soft cursor photonic luminance bloom
    float mGlow = exp(-mDist * 2.8) * (0.2 + uSwell * 0.1);
    col += mix(aurCol1, vec3(0.85, 0.95, 1.0), 0.45) * mGlow;

    // Cinematic edge vignette
    float vig = 1.0 - smoothstep(0.55, 1.48, length(uv));
    col *= (0.55 + 0.45 * vig);
    gl_FragColor = vec4(col, 1.0);
  }
`;

/* ─── 2. Twinkling Starfield Shader (Aurora Cosmos) ──────────────────────── */
const STAR_VERTEX = `
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform vec2 uMouse;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 p = position;
    // Gentle photonic cursor drift for foreground stars
    float depthFactor = clamp((p.z + 18.0) / 22.0, 0.0, 1.0);
    p.x += uMouse.x * depthFactor * 0.55;
    p.y += uMouse.y * depthFactor * 0.38;

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    // Silky slow organic starlight twinkle (no harsh flashing)
    float twinkle = 0.62 + 0.38 * sin(uTime * aSpeed + aPhase);
    vAlpha = twinkle * (0.45 + 0.55 * depthFactor);
    vColor = aColor;
    gl_PointSize = aSize * uPixelRatio * (22.0 / max(2.0, -mvPos.z));
    gl_Position = projectionMatrix * mvPos;
  }
`;

const STAR_FRAGMENT = `
  precision highp float;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float core = exp(-d * 10.5);
    float halo = exp(-d * 4.2) * 0.55;
    // Subtle 4-point star diffraction spike for bright stars
    float spike = (exp(-abs(c.x) * 26.0) * exp(-abs(c.y) * 5.0) +
                   exp(-abs(c.y) * 26.0) * exp(-abs(c.x) * 5.0)) * 0.25;
    float a = clamp(core + halo + spike, 0.0, 1.0) * vAlpha;
    gl_FragColor = vec4(mix(vColor, vec3(1.0), core * 0.75), a);
  }
`;

/* ─── 3. Hong Kong Kowloon Rainy Rooftop Atmospheric Shader ──────────────── */
const KOWLOON_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const KOWLOON_FRAGMENT = `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uSwell;
  uniform float uMid;
  uniform vec2 uMouse;
  uniform vec3 uAccent;

  void main() {
    vec2 uv = vUv;

    // Subtle rain-puddle shimmer ripple along lower terrace floor (bottom 26%)
    float floorMask = 1.0 - smoothstep(0.02, 0.26, uv.y);
    float rippleX = sin(uv.y * 95.0 - uTime * 3.8 + uv.x * 16.0) * 0.0014 * floorMask;
    float rippleY = cos(uv.x * 64.0 + uTime * 2.9) * 0.0009 * floorMask;
    vec3 texCol = texture2D(uMap, uv + vec2(rippleX, rippleY)).rgb;

    // Detect luminous neon signs & glowing windows (high chroma / luminance) for smooth music breathing
    float maxC = max(texCol.r, max(texCol.g, texCol.b));
    float minC = min(texCol.r, min(texCol.g, texCol.b));
    float sat = (maxC - minC) / max(0.001, maxC);
    float neonMask = smoothstep(0.32, 0.78, sat) * smoothstep(0.35, 0.85, maxC);

    // Gentle, velvety neon breathing (completely non-flickering)
    float breath = 1.0 + uSwell * 0.28 + sin(uTime * 1.45 + uv.x * 3.0) * 0.04;
    vec3 col = texCol * (0.9 + uSwell * 0.08);
    col += texCol * neonMask * (breath - 0.88) * 0.42;

    // Subtle wet specular reflection sweep following mouse photonic cursor
    vec2 mouseUv = uMouse * 0.5 + 0.5;
    float mDist = distance(uv, mouseUv);
    float wetLight = exp(-mDist * 3.4) * (0.14 + floorMask * 0.16 + uMid * 0.06);
    col += mix(vec3(0.45, 0.82, 1.0), uAccent, 0.45) * wetLight;

    // Rainy night blue atmospheric depth tint on right skyline + gentle vignette for lyrics clarity
    float rightSky = smoothstep(0.42, 0.95, uv.x) * smoothstep(0.25, 0.92, uv.y);
    col += vec3(0.02, 0.06, 0.14) * rightSky * (0.35 + uSwell * 0.25);

    // Subtle center-upper darkening so white movable-type lyrics always pop crisply
    float vig = 1.0 - smoothstep(0.48, 1.08, length((uv - 0.5) * vec2(1.15, 1.25)));
    col *= (0.64 + 0.36 * vig);

    gl_FragColor = vec4(col, 1.0);
  }
`;

/* ─── 4. Tactical Arena Central Massive Particle Wave Tide Shader ────────── */
const TIDE_VERTEX = `
  attribute vec2 aGridUv;
  attribute float aRand;
  uniform float uTime;
  uniform float uTide;
  uniform float uBass;
  uniform float uMid;
  uniform float uTreble;
  uniform float uBeat;
  uniform float uPixelRatio;
  uniform vec2 uMouse;
  uniform float uClickBurst;
  uniform vec2 uClickPos;
  uniform sampler2D uSpectrumTex;
  varying float vElevation;
  varying float vCrest;
  varying float vEdgeFade;
  varying float vSpec;

  void main() {
    vec3 p = position;
    // Normalized arena coordinates (-1..1)
    vec2 g = aGridUv * 2.0 - 1.0;
    float distCenter = length(g);

    // Sample live smoothed FFT spectrum along radial & horizontal wave bands
    float specU = clamp(abs(g.x) * 0.75 + (1.0 - aGridUv.y) * 0.25, 0.01, 0.99);
    float specVal = texture2D(uSpectrumTex, vec2(specU, 0.5)).r;
    float specLow = texture2D(uSpectrumTex, vec2(0.08 + distCenter * 0.18, 0.5)).r;

    // Massive multi-harmonic ocean tide surges driven smoothly by music
    float surgeGain = 1.18 + uTide * 3.45 + uBass * 1.75;

    float w1 = sin(p.x * 0.38 - uTime * 1.55 + p.z * 0.24) * 1.05;
    float w2 = cos(p.z * 0.44 - uTime * 1.95 - p.x * 0.2) * 0.88;
    float w3 = sin((p.x - p.z) * 0.62 + uTime * 2.35) * 0.52 * (0.6 + uMid);

    // Expanding concentric musical tide shockwave from arena center
    float radialWave = sin(distCenter * 11.0 - uTime * 3.6) * exp(-distCenter * 0.95) * (0.78 + uTide * 2.65 + uBeat * 1.45);

    // Real-time spectrum standing ridges surging upward
    float specCrest = (specVal * 2.35 + specLow * 1.75) * (0.55 + uTide * 1.25);

    // Mouse magnetic tide disturbance + click tsunami ripple
    vec2 mWorld = vec2(uMouse.x * 7.8, -uMouse.y * 6.5);
    float mDist = length(p.xz - mWorld);
    float mouseWave = sin(mDist * 2.3 - uTime * 5.2) * exp(-mDist * 0.28) * 1.35;

    vec2 cWorld = vec2(uClickPos.x * 7.8, -uClickPos.y * 6.5);
    float cDist = length(p.xz - cWorld);
    float clickWave = sin(cDist * 2.8 - (1.0 - uClickBurst) * 14.0) * exp(-cDist * 0.22) * uClickBurst * 3.2;

    // Taper smoothly toward outer arena edges so the central ocean frames cleanly inside the twin pillars
    float edgeMask = 1.0 - smoothstep(0.68, 1.12, max(abs(g.x), abs(g.y)));
    float totalY = (w1 + w2 + w3) * surgeGain * 0.54 + radialWave + specCrest + mouseWave + clickWave;
    p.y += totalY * edgeMask;

    // Slight horizontal Gerstner drift for genuine liquid tide momentum
    p.x += cos(p.z * 0.38 - uTime * 1.6) * 0.34 * (0.45 + uTide) * edgeMask;
    p.z += sin(p.x * 0.38 - uTime * 1.5) * 0.28 * (0.45 + uTide) * edgeMask;

    vElevation = totalY * edgeMask;
    vCrest = smoothstep(-0.15, 2.35, vElevation);
    vEdgeFade = edgeMask;
    vSpec = specVal;

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    float basePt = (4.2 + aRand * 3.2 + vCrest * 4.8 + uTreble * 1.4) * uPixelRatio;
    gl_PointSize = clamp(basePt * (14.5 / max(2.2, -mvPos.z)), 2.8, 24.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const TIDE_FRAGMENT = `
  precision highp float;
  uniform vec3 uColor1;
  uniform vec3 uColor2;
  uniform vec3 uColor3;
  varying float vElevation;
  varying float vCrest;
  varying float vEdgeFade;
  varying float vSpec;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;

    float core = exp(-d * 7.4);
    float halo = exp(-d * 3.1) * 0.52;
    float alpha = clamp(core + halo, 0.0, 1.0) * vEdgeFade * (0.42 + vCrest * 0.34 + vSpec * 0.16);

    // High-contrast luminous ocean tide palette with crisp contour readability behind white lyrics
    vec3 troughCol = mix(vec3(0.10, 0.24, 0.58), uColor1 * 0.9, 0.45);
    vec3 midWaveCol = mix(vec3(0.22, 0.72, 0.96), uColor2 * 1.05, 0.52);
    vec3 peakCol = mix(uColor3 * 1.1, vec3(0.92, 0.96, 1.0), 0.48);
    vec3 finalCol = mix(troughCol, midWaveCol, smoothstep(-1.1, 0.95, vElevation));
    finalCol = mix(finalCol, peakCol, vCrest);
    finalCol = mix(finalCol, vec3(0.98, 0.99, 1.0), core * vCrest * 0.38);

    gl_FragColor = vec4(finalCol, alpha);
  }
`;

interface CometInstance {
  active: boolean;
  age: number;
  maxAge: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  curveAcc: THREE.Vector3;
  history: THREE.Vector3[];
  head: THREE.Sprite;
  tailPoints: THREE.Points;
  tailPosAttr: THREE.BufferAttribute;
  tailColAttr: THREE.BufferAttribute;
  tailSizeAttr: THREE.BufferAttribute;
  color: THREE.Color;
}

interface RainLayer {
  lines: THREE.LineSegments;
  posAttr: THREE.BufferAttribute;
  count: number;
  speeds: Float32Array;
  lengths: Float32Array;
  windX: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  zMin: number;
  zMax: number;
}

interface PuddleRipple {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  maxScale: number;
}

export const MineradioStageCanvas: React.FC<MineradioStageCanvasProps> = ({
  effects,
  palette,
  queue,
  queueIndex,
  currentTrack,
  onSelectTrack,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const effectsRef = useRef(effects);
  const paletteRef = useRef(palette);
  const onSelectRef = useRef(onSelectTrack);

  effectsRef.current = effects;
  paletteRef.current = palette;
  onSelectRef.current = onSelectTrack;

  const shelfTracksKey = `${queueIndex}_${queue
    .slice(Math.max(0, queueIndex - 5), queueIndex + 6)
    .map((t) => t.id)
    .join(',')}`;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const quality = effects.quality;
    const dprCap = quality === 'low' ? 1 : quality === 'medium' ? 1.5 : 2;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, dprCap);
    const renderer = new THREE.WebGLRenderer({
      antialias: quality !== 'low',
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#05070e');
    scene.fog = new THREE.FogExp2('#05070e', 0.02);

    const camera = new THREE.PerspectiveCamera(
      52,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      200
    );
    camera.position.set(0, 0.8, 12);

    const disposables: Array<{ dispose: () => void }> = [];
    const glowTex = createGlowSpriteTexture();
    disposables.push(glowTex);

    const c1 = new THREE.Color(paletteRef.current[0]);
    const c2 = new THREE.Color(paletteRef.current[1]);
    const c3 = new THREE.Color(paletteRef.current[2]);

    const particleMult =
      (quality === 'low' ? 0.5 : quality === 'medium' ? 0.78 : 1.0) *
      Math.max(0.4, Math.min(1.5, effects.particleDensity));

    // ─── Scene Handles ────────────────────────────────────────────────────
    let nebulaPoints: THREE.Points | null = null;
    let nebulaBasePos: Float32Array | null = null;
    let nebulaRingBars: THREE.Mesh[] = [];
    let nebulaHalo: THREE.Mesh | null = null;
    let nebulaHaloOuter: THREE.Mesh | null = null;

    let auroraMat: THREE.ShaderMaterial | null = null;
    let auroraStarMat: THREE.ShaderMaterial | null = null;
    let auroraStars: THREE.Points | null = null;
    const comets: CometInstance[] = [];
    let nextCometAt = 1.4;

    let kowloonBgMat: THREE.ShaderMaterial | null = null;
    let kowloonBgMesh: THREE.Mesh | null = null;
    const rainLayers: RainLayer[] = [];
    const puddleRipples: PuddleRipple[] = [];
    const kowloonMistSprites: Array<{ sprite: THREE.Sprite; baseX: number; speed: number; phase: number }> = [];

    const shelfCards: Array<{ mesh: THREE.Mesh; track: TrackItem; slot: number; glow: THREE.Mesh }> = [];
    let shelfScrollOffset = 0;
    let shelfTargetOffset = 0;
    const raycaster = new THREE.Raycaster();
    const mouseNdc = new THREE.Vector2(-99, -99);
    let hoveredCard: THREE.Mesh | null = null;

    let tideMat: THREE.ShaderMaterial | null = null;
    let spectrumData: Uint8Array<ArrayBuffer> | null = null;
    let spectrumTex: THREE.DataTexture | null = null;
    let tacticalBarsLeft: THREE.Mesh[] = [];
    let tacticalBarsRight: THREE.Mesh[] = [];
    let tacticalRing: THREE.Mesh | null = null;
    let tacticalOuterRing: THREE.Mesh | null = null;

    // Helper: spawn a comet in Aurora Cosmos
    const COMET_SEGMENTS = 38;
    const spawnComet = (comet: CometInstance, fromCursor = false) => {
      comet.active = true;
      comet.age = 0;
      comet.maxAge = 2.6 + Math.random() * 1.9;
      const dir = Math.random() > 0.35 ? 1 : -1;
      if (fromCursor) {
        comet.pos.set(
          stagePointer.ndcX * 7.5 - dir * 2.5,
          stagePointer.ndcY * 4.5 + 1.8,
          -3.5 - Math.random() * 4.5
        );
      } else {
        comet.pos.set(
          -dir * (9.5 + Math.random() * 5.5),
          2.2 + Math.random() * 5.2,
          -5.0 - Math.random() * 7.5
        );
      }
      comet.vel.set(
        dir * (6.8 + Math.random() * 4.8),
        -(1.8 + Math.random() * 2.4),
        (Math.random() - 0.5) * 1.4
      );
      comet.curveAcc.set(0, -(0.35 + Math.random() * 0.45), 0);
      const palChoice = [c1, c2, c3, new THREE.Color('#D8F0FF'), new THREE.Color('#FFE8B6')];
      comet.color.copy(palChoice[Math.floor(Math.random() * palChoice.length)]);
      (comet.head.material as THREE.SpriteMaterial).color.copy(comet.color);
      for (let i = 0; i < COMET_SEGMENTS; i++) {
        comet.history[i].copy(comet.pos);
      }
      comet.head.visible = true;
      comet.tailPoints.visible = true;
    };

    // ─── SCENE 1: NEBULA (Anti-Flicker + Photonic Gravity Swirl) ──────────
    if (effects.scene === 'nebula') {
      const count = Math.round(3400 * particleMult);
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(count * 3);
      nebulaBasePos = new Float32Array(count * 3);
      const cols = new Float32Array(count * 3);
      const tempCol = new THREE.Color();
      for (let i = 0; i < count; i++) {
        const arm = i % 3;
        const r = 1.8 + Math.pow(Math.random(), 0.72) * 15.5;
        const angle = r * 0.4 + (arm * Math.PI * 2) / 3 + (Math.random() - 0.5) * 0.95;
        const y = (Math.random() - 0.5) * (2.6 + r * 0.24);
        const x = Math.cos(angle) * r;
        const z = Math.sin(angle) * r;
        pos[i * 3] = x;
        pos[i * 3 + 1] = y;
        pos[i * 3 + 2] = z;
        nebulaBasePos[i * 3] = x;
        nebulaBasePos[i * 3 + 1] = y;
        nebulaBasePos[i * 3 + 2] = z;

        const mixT = Math.min(1, r / 17);
        tempCol.copy(c1).lerp(c2, mixT).lerp(c3, Math.random() * 0.35);
        cols[i * 3] = tempCol.r;
        cols[i * 3 + 1] = tempCol.g;
        cols[i * 3 + 2] = tempCol.b;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      const mat = new THREE.PointsMaterial({
        size: 0.22,
        map: glowTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      nebulaPoints = new THREE.Points(geo, mat);
      scene.add(nebulaPoints);
      disposables.push(geo, mat);

      const haloGeo = new THREE.TorusGeometry(2.45, 0.036, 16, 112);
      const haloMat = new THREE.MeshBasicMaterial({
        color: c1,
        transparent: true,
        opacity: 0.72,
      });
      nebulaHalo = new THREE.Mesh(haloGeo, haloMat);
      scene.add(nebulaHalo);

      const outerHaloGeo = new THREE.TorusGeometry(3.25, 0.018, 12, 112);
      const outerHaloMat = new THREE.MeshBasicMaterial({
        color: c2,
        transparent: true,
        opacity: 0.42,
      });
      nebulaHaloOuter = new THREE.Mesh(outerHaloGeo, outerHaloMat);
      scene.add(nebulaHaloOuter);
      disposables.push(haloGeo, haloMat, outerHaloGeo, outerHaloMat);

      const barGeo = new THREE.BoxGeometry(0.065, 1, 0.065);
      const barMat = new THREE.MeshBasicMaterial({
        color: c2,
        transparent: true,
        opacity: 0.76,
      });
      disposables.push(barGeo, barMat);
      const barsCount = 56;
      for (let i = 0; i < barsCount; i++) {
        const mesh = new THREE.Mesh(barGeo, barMat);
        const theta = (i / barsCount) * Math.PI * 2;
        mesh.position.set(Math.cos(theta) * 2.8, Math.sin(theta) * 2.8, 0);
        mesh.rotation.z = theta - Math.PI / 2;
        scene.add(mesh);
        nebulaRingBars.push(mesh);
      }
      camera.position.set(0, 1.3, 11.5);
    }

    // ─── SCENE 2: FLUID AURORA + DEEP STARFIELD + FLOWING COMETS ──────────
    else if (effects.scene === 'aurora') {
      scene.fog = null;

      // Fullscreen silky aurora curtain shader quad (rendered behind stars/comets)
      const planeGeo = new THREE.PlaneGeometry(2, 2);
      auroraMat = new THREE.ShaderMaterial({
        vertexShader: AURORA_VERTEX,
        fragmentShader: AURORA_FRAGMENT,
        depthWrite: false,
        depthTest: false,
        uniforms: {
          uTime: { value: 0 },
          uSwell: { value: 0 },
          uMid: { value: 0 },
          uTreble: { value: 0 },
          uRes: { value: new THREE.Vector2(container.clientWidth, container.clientHeight) },
          uMouse: { value: new THREE.Vector2(0, 0) },
          uColor1: { value: c1.clone() },
          uColor2: { value: c2.clone() },
          uColor3: { value: c3.clone() },
        },
      });
      const quad = new THREE.Mesh(planeGeo, auroraMat);
      quad.frustumCulled = false;
      quad.renderOrder = -10;
      scene.add(quad);
      disposables.push(planeGeo, auroraMat);

      // Multi-layer 3D twinkling starfield (星空)
      const starCount = Math.round(3200 * particleMult);
      const sGeo = new THREE.BufferGeometry();
      const sPos = new Float32Array(starCount * 3);
      const sSizes = new Float32Array(starCount);
      const sPhases = new Float32Array(starCount);
      const sSpeeds = new Float32Array(starCount);
      const sCols = new Float32Array(starCount * 3);
      const starPalette = [
        new THREE.Color('#FFFFFF'),
        new THREE.Color('#CFE7FF'),
        new THREE.Color('#FFE9BD'),
        new THREE.Color('#DFCCFF'),
        new THREE.Color('#B5F5EC'),
      ];
      for (let i = 0; i < starCount; i++) {
        const z = -18 + Math.random() * 21;
        const spread = 16 + Math.abs(z) * 1.15;
        sPos[i * 3] = (Math.random() - 0.5) * spread * 2.1;
        sPos[i * 3 + 1] = (Math.random() - 0.46) * spread * 1.3;
        sPos[i * 3 + 2] = z;

        const isHeroStar = Math.random() < 0.08;
        sSizes[i] = isHeroStar ? 4.2 + Math.random() * 4.5 : 1.1 + Math.random() * 2.4;
        sPhases[i] = Math.random() * Math.PI * 2;
        sSpeeds[i] = 0.65 + Math.random() * 1.45;
        const sc = starPalette[Math.floor(Math.random() * starPalette.length)];
        sCols[i * 3] = sc.r;
        sCols[i * 3 + 1] = sc.g;
        sCols[i * 3 + 2] = sc.b;
      }
      sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
      sGeo.setAttribute('aSize', new THREE.BufferAttribute(sSizes, 1));
      sGeo.setAttribute('aPhase', new THREE.BufferAttribute(sPhases, 1));
      sGeo.setAttribute('aSpeed', new THREE.BufferAttribute(sSpeeds, 1));
      sGeo.setAttribute('aColor', new THREE.BufferAttribute(sCols, 3));

      auroraStarMat = new THREE.ShaderMaterial({
        vertexShader: STAR_VERTEX,
        fragmentShader: STAR_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: pixelRatio },
          uMouse: { value: new THREE.Vector2(0, 0) },
        },
      });
      auroraStars = new THREE.Points(sGeo, auroraStarMat);
      scene.add(auroraStars);
      disposables.push(sGeo, auroraStarMat);

      // Pool of 6 Luminous Glowing-Tail Comets (彗星 — glowing particle dust tails, visible on all GPUs)
      const cometPoolSize = quality === 'low' ? 4 : 6;
      const cometTailShaderMat = new THREE.ShaderMaterial({
        vertexShader: `
          attribute float aSize;
          attribute vec3 aCol;
          uniform float uPixelRatio;
          varying vec3 vCol;
          void main() {
            vCol = aCol;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = aSize * uPixelRatio * (18.0 / max(2.0, -mv.z));
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          precision highp float;
          varying vec3 vCol;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5) discard;
            float g = exp(-d * 5.2);
            gl_FragColor = vec4(vCol, g);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uPixelRatio: { value: pixelRatio } },
      });
      disposables.push(cometTailShaderMat);

      for (let i = 0; i < cometPoolSize; i++) {
        const headMat = new THREE.SpriteMaterial({
          map: glowTex,
          color: '#ffffff',
          transparent: true,
          opacity: 0.98,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const head = new THREE.Sprite(headMat);
        head.scale.set(1.25, 1.25, 1);
        head.visible = false;
        scene.add(head);

        const tailGeo = new THREE.BufferGeometry();
        const tailPos = new Float32Array(COMET_SEGMENTS * 3);
        const tailCol = new Float32Array(COMET_SEGMENTS * 3);
        const tailSize = new Float32Array(COMET_SEGMENTS);
        const tailPosAttr = new THREE.BufferAttribute(tailPos, 3);
        const tailColAttr = new THREE.BufferAttribute(tailCol, 3);
        const tailSizeAttr = new THREE.BufferAttribute(tailSize, 1);
        tailGeo.setAttribute('position', tailPosAttr);
        tailGeo.setAttribute('aCol', tailColAttr);
        tailGeo.setAttribute('aSize', tailSizeAttr);

        const tailPoints = new THREE.Points(tailGeo, cometTailShaderMat);
        tailPoints.frustumCulled = false;
        tailPoints.visible = false;
        scene.add(tailPoints);

        disposables.push(headMat, tailGeo);
        comets.push({
          active: false,
          age: 0,
          maxAge: 3,
          pos: new THREE.Vector3(),
          vel: new THREE.Vector3(),
          curveAcc: new THREE.Vector3(),
          history: Array.from({ length: COMET_SEGMENTS }, () => new THREE.Vector3()),
          head,
          tailPoints,
          tailPosAttr,
          tailColAttr,
          tailSizeAttr,
          color: c2.clone(),
        });
      }

      // Launch 2 opening comets across different arcs so the starry cosmos feels alive immediately
      if (comets[0]) spawnComet(comets[0], false);
      if (comets[1]) {
        spawnComet(comets[1], false);
        comets[1].age = 0.7;
      }
      camera.position.set(0, 0, 10);
    }

    // ─── SCENE 3: HONG KONG KOWLOON RAINY NIGHT STAGE (九龙雨夜) ──────────
    else if (effects.scene === 'kowloon') {
      scene.background = new THREE.Color('#060a14');
      scene.fog = new THREE.FogExp2('#070d1b', 0.016);
      camera.position.set(0, 0, 10);

      // Load high-res Hong Kong Kowloon rooftop lounge artwork
      const texLoader = new THREE.TextureLoader();
      const kowloonTex = texLoader.load('./stages/kowloon-rain-bg.jpg', (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
      });
      disposables.push(kowloonTex);

      const bgGeo = new THREE.PlaneGeometry(1, 1);
      kowloonBgMat = new THREE.ShaderMaterial({
        vertexShader: KOWLOON_VERTEX,
        fragmentShader: KOWLOON_FRAGMENT,
        depthWrite: false,
        uniforms: {
          uMap: { value: kowloonTex },
          uTime: { value: 0 },
          uSwell: { value: 0 },
          uMid: { value: 0 },
          uMouse: { value: new THREE.Vector2(0, 0) },
          uAccent: { value: c1.clone() },
        },
      });
      kowloonBgMesh = new THREE.Mesh(bgGeo, kowloonBgMat);
      kowloonBgMesh.position.set(0, 0, -4.5);
      scene.add(kowloonBgMesh);
      disposables.push(bgGeo, kowloonBgMat);

      // Keep backdrop plane perfectly covering viewport (with 14% overscan for heavy-mass tilt parallax)
      const updateKowloonBgScale = () => {
        if (!kowloonBgMesh) return;
        const dist = camera.position.z - kowloonBgMesh.position.z;
        const vFov = (camera.fov * Math.PI) / 180;
        const viewH = 2 * Math.tan(vFov / 2) * dist;
        const viewW = viewH * camera.aspect;
        const imgAspect = 16 / 9;
        let w = viewW * 1.15;
        let h = w / imgAspect;
        if (h < viewH * 1.15) {
          h = viewH * 1.15;
          w = h * imgAspect;
        }
        kowloonBgMesh.scale.set(w, h, 1);
      };
      updateKowloonBgScale();

      // 3 Depth Layers of Endless Falling Slanting Rain (雨不断的下 — concentrated over Kowloon skyline & eaves)
      const layerSpecs = [
        // Distant misty skyline downpour (over the right Hong Kong cityscape)
        {
          count: Math.round(1050 * particleMult),
          color: '#88c5ff',
          opacity: 0.28,
          speedBase: 12,
          lenBase: 0.48,
          windX: -1.5,
          minX: -1.5,
          maxX: 16,
          minY: -8,
          maxY: 9,
          zMin: -3.2,
          zMax: -1.8,
        },
        // Mid-ground neon-lit Kowloon rain curtain (skyline + terrace railing edge)
        {
          count: Math.round(920 * particleMult),
          color: '#c4e4ff',
          opacity: 0.44,
          speedBase: 17,
          lenBase: 0.78,
          windX: -2.3,
          minX: -4.5,
          maxX: 15,
          minY: -8,
          maxY: 9,
          zMin: -1.2,
          zMax: 1.4,
        },
        // Crisp foreground rain streaks sweeping past the rooftop awning edge
        {
          count: Math.round(320 * particleMult),
          color: '#f7ecff',
          opacity: 0.5,
          speedBase: 22,
          lenBase: 0.96,
          windX: -3.0,
          minX: -11,
          maxX: 13,
          minY: -7,
          maxY: 8,
          zMin: 2.2,
          zMax: 4.8,
        },
      ];

      for (const spec of layerSpecs) {
        const geo = new THREE.BufferGeometry();
        const positions = new Float32Array(spec.count * 2 * 3);
        const speeds = new Float32Array(spec.count);
        const lengths = new Float32Array(spec.count);

        for (let i = 0; i < spec.count; i++) {
          const x = spec.minX + Math.random() * (spec.maxX - spec.minX);
          const y = spec.minY + Math.random() * (spec.maxY - spec.minY);
          const z = spec.zMin + Math.random() * (spec.zMax - spec.zMin);
          const spd = spec.speedBase * (0.78 + Math.random() * 0.48);
          const len = spec.lenBase * (0.7 + Math.random() * 0.65);
          speeds[i] = spd;
          lengths[i] = len;

          const base = i * 6;
          positions[base] = x;
          positions[base + 1] = y;
          positions[base + 2] = z;
          positions[base + 3] = x + spec.windX * 0.055 * len;
          positions[base + 4] = y - len;
          positions[base + 5] = z;
        }

        const posAttr = new THREE.BufferAttribute(positions, 3);
        geo.setAttribute('position', posAttr);
        const mat = new THREE.LineBasicMaterial({
          color: spec.color,
          transparent: true,
          opacity: spec.opacity,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const lines = new THREE.LineSegments(geo, mat);
        lines.frustumCulled = false;
        scene.add(lines);
        disposables.push(geo, mat);

        rainLayers.push({
          lines,
          posAttr,
          count: spec.count,
          speeds,
          lengths,
          windX: spec.windX,
          minX: spec.minX,
          maxX: spec.maxX,
          minY: spec.minY,
          maxY: spec.maxY,
          zMin: spec.zMin,
          zMax: spec.zMax,
        });
      }

      // Live Puddle Splash Ripples along the wet rooftop floor
      const rippleTex = createRingRippleTexture();
      const rippleGeo = new THREE.PlaneGeometry(1, 0.34);
      disposables.push(rippleTex, rippleGeo);
      const rippleColors = ['#ff85c8', '#78ecff', '#ffd08a', '#ffffff'];
      const rippleCount = quality === 'low' ? 10 : 20;
      for (let i = 0; i < rippleCount; i++) {
        const rMat = new THREE.MeshBasicMaterial({
          map: rippleTex,
          color: rippleColors[i % rippleColors.length],
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(rippleGeo, rMat);
        mesh.position.set(-4.5 + Math.random() * 10.5, -4.4 + Math.random() * 1.45, 0.4 + Math.random() * 1.4);
        scene.add(mesh);
        disposables.push(rMat);
        puddleRipples.push({
          mesh,
          age: Math.random() * 1.4,
          maxAge: 0.75 + Math.random() * 0.7,
          maxScale: 0.55 + Math.random() * 0.8,
        });
      }

      // Drifting Neon City Rain Mist across right skyline
      const mistTex = createMistTexture();
      disposables.push(mistTex);
      const mistColors = ['#58a6ff', '#e066c4', '#6ee7ff'];
      for (let i = 0; i < 10; i++) {
        const mMat = new THREE.SpriteMaterial({
          map: mistTex,
          color: mistColors[i % mistColors.length],
          transparent: true,
          opacity: 0.14,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const sprite = new THREE.Sprite(mMat);
        const bx = 1.2 + Math.random() * 9.5;
        sprite.position.set(bx, -1.2 + Math.random() * 5.2, -2.6 + Math.random() * 1.5);
        const s = 4.2 + Math.random() * 4.8;
        sprite.scale.set(s * 1.5, s, 1);
        scene.add(sprite);
        disposables.push(mMat);
        kowloonMistSprites.push({
          sprite,
          baseX: bx,
          speed: 0.14 + Math.random() * 0.16,
          phase: Math.random() * Math.PI * 2,
        });
      }
    }

    // ─── SCENE 4: 3D COVER SHELF (Smooth Mineradio Shelf) ─────────────────
    else if (effects.scene === 'shelf') {
      scene.fog = new THREE.FogExp2('#070811', 0.036);
      const amb = new THREE.AmbientLight('#ffffff', 0.92);
      const keyLight = new THREE.PointLight(c1, 26, 30);
      keyLight.position.set(0, 4, 8);
      const rimLight = new THREE.PointLight(c2, 18, 30);
      rimLight.position.set(-6, 2, 4);
      scene.add(amb, keyLight, rimLight);

      const floor = new THREE.GridHelper(40, 40, c1, '#1c2033');
      floor.position.y = -2.35;
      scene.add(floor);
      disposables.push(floor.geometry, floor.material as THREE.Material);

      const starGeo = new THREE.BufferGeometry();
      const sCount = Math.round(900 * particleMult);
      const sPos = new Float32Array(sCount * 3);
      for (let i = 0; i < sCount; i++) {
        sPos[i * 3] = (Math.random() - 0.5) * 32;
        sPos[i * 3 + 1] = Math.random() * 14 - 2;
        sPos[i * 3 + 2] = -4 - Math.random() * 18;
      }
      starGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
      const starMat = new THREE.PointsMaterial({
        size: 0.14,
        map: glowTex,
        color: c1,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const stars = new THREE.Points(starGeo, starMat);
      scene.add(stars);
      disposables.push(starGeo, starMat);

      const list: TrackItem[] =
        queue.length > 0 ? queue : currentTrack ? [currentTrack] : [];
      const centerIdx = Math.max(0, queueIndex);
      const start = Math.max(0, centerIdx - 5);
      const end = Math.min(list.length, start + 11);
      const windowTracks = list.slice(start, end);
      const activeLocalIdx = Math.max(0, centerIdx - start);

      const loader = new THREE.TextureLoader();
      loader.setCrossOrigin('anonymous');
      const cardGeo = new THREE.BoxGeometry(2.4, 2.4, 0.12);
      const glowGeo = new THREE.PlaneGeometry(2.85, 2.85);
      disposables.push(cardGeo, glowGeo);

      windowTracks.forEach((tr, i) => {
        const slot = i - activeLocalIdx;
        const fallbackTex = createFallbackCoverTexture(tr.title, tr.artist, paletteRef.current[i % 3]);
        disposables.push(fallbackTex);

        const faceMat = new THREE.MeshStandardMaterial({
          map: fallbackTex,
          roughness: 0.35,
          metalness: 0.12,
        });
        const sideMat = new THREE.MeshStandardMaterial({
          color: '#181a24',
          roughness: 0.6,
        });
        disposables.push(faceMat, sideMat);

        if (tr.coverUrl) {
          loader.load(
            tr.coverUrl,
            (tex) => {
              tex.colorSpace = THREE.SRGBColorSpace;
              faceMat.map = tex;
              faceMat.needsUpdate = true;
              disposables.push(tex);
            },
            undefined,
            () => {}
          );
        }

        const mesh = new THREE.Mesh(cardGeo, [
          sideMat,
          sideMat,
          sideMat,
          sideMat,
          faceMat,
          sideMat,
        ]);
        mesh.userData = { track: tr };

        const glowMat = new THREE.MeshBasicMaterial({
          map: glowTex,
          color: slot === 0 ? c1 : c2,
          transparent: true,
          opacity: slot === 0 ? 0.5 : 0.14,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const glow = new THREE.Mesh(glowGeo, glowMat);
        glow.position.z = -0.12;
        mesh.add(glow);
        disposables.push(glowMat);

        scene.add(mesh);
        shelfCards.push({ mesh, track: tr, slot, glow });
      });

      camera.position.set(0, 0.7, 7.8);
    }

    // ─── SCENE 5: TACTICAL SPECTRUM + CENTRAL PARTICLE WAVE TIDE ──────────
    else if (effects.scene === 'tactical') {
      scene.background = new THREE.Color('#05070d');
      scene.fog = new THREE.FogExp2('#05070d', 0.028);

      // Subtle tactical floor telemetry horizon grid
      const baseGrid = new THREE.GridHelper(38, 38, c1, '#121826');
      baseGrid.position.y = -3.35;
      (baseGrid.material as THREE.Material).transparent = true;
      (baseGrid.material as THREE.Material).opacity = 0.22;
      scene.add(baseGrid);
      disposables.push(baseGrid.geometry, baseGrid.material as THREE.Material);

      // Live 64x1 FFT DataTexture fed directly into the GPU particle tide shader
      spectrumData = new Uint8Array(new ArrayBuffer(64 * 4));
      spectrumTex = new THREE.DataTexture(spectrumData, 64, 1, THREE.RGBAFormat);
      spectrumTex.magFilter = THREE.LinearFilter;
      spectrumTex.minFilter = THREE.LinearFilter;
      spectrumTex.needsUpdate = true;
      disposables.push(spectrumTex);

      // Massive Central 3D Particle Wave Tide (粒子波动潮水: 5,000 - 11,000+ GPU particles)
      const colsX = Math.round((quality === 'low' ? 72 : quality === 'medium' ? 96 : 114) * Math.sqrt(effects.particleDensity));
      const rowsZ = Math.round((quality === 'low' ? 54 : quality === 'medium' ? 72 : 86) * Math.sqrt(effects.particleDensity));
      const tideCount = colsX * rowsZ;

      const tGeo = new THREE.BufferGeometry();
      const tPos = new Float32Array(tideCount * 3);
      const tGridUv = new Float32Array(tideCount * 2);
      const tRand = new Float32Array(tideCount);

      const widthX = 16.5;
      const depthZ = 17.5;
      let ptr = 0;
      for (let iz = 0; iz < rowsZ; iz++) {
        const v = iz / Math.max(1, rowsZ - 1);
        const z = (v - 0.5) * depthZ - 1.2;
        for (let ix = 0; ix < colsX; ix++) {
          const u = ix / Math.max(1, colsX - 1);
          const x = (u - 0.5) * widthX;
          tPos[ptr * 3] = x + (Math.random() - 0.5) * 0.08;
          tPos[ptr * 3 + 1] = -1.75;
          tPos[ptr * 3 + 2] = z + (Math.random() - 0.5) * 0.08;
          tGridUv[ptr * 2] = u;
          tGridUv[ptr * 2 + 1] = v;
          tRand[ptr] = Math.random();
          ptr++;
        }
      }

      tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
      tGeo.setAttribute('aGridUv', new THREE.BufferAttribute(tGridUv, 2));
      tGeo.setAttribute('aRand', new THREE.BufferAttribute(tRand, 1));

      tideMat = new THREE.ShaderMaterial({
        vertexShader: TIDE_VERTEX,
        fragmentShader: TIDE_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uTide: { value: 0 },
          uBass: { value: 0 },
          uMid: { value: 0 },
          uTreble: { value: 0 },
          uBeat: { value: 0 },
          uPixelRatio: { value: pixelRatio },
          uMouse: { value: new THREE.Vector2(0, 0) },
          uClickBurst: { value: 0 },
          uClickPos: { value: new THREE.Vector2(0, 0) },
          uSpectrumTex: { value: spectrumTex },
          uColor1: { value: c1.clone() },
          uColor2: { value: c2.clone() },
          uColor3: { value: c3.clone() },
        },
      });
      const tidePoints = new THREE.Points(tGeo, tideMat);
      tidePoints.frustumCulled = false;
      scene.add(tidePoints);
      disposables.push(tGeo, tideMat);

      // Symmetrical flanking 3D tactical frequency pillars (frame the central ocean)
      const pGeo = new THREE.BoxGeometry(0.18, 1, 0.18);
      const pMatL = new THREE.MeshBasicMaterial({ color: c1, transparent: true, opacity: 0.85 });
      const pMatR = new THREE.MeshBasicMaterial({ color: c2, transparent: true, opacity: 0.85 });
      disposables.push(pGeo, pMatL, pMatR);
      for (let i = 0; i < 26; i++) {
        const z = -9.6 + i * 0.72;
        const barL = new THREE.Mesh(pGeo, pMatL);
        barL.position.set(-7.6, -2.5, z);
        scene.add(barL);
        tacticalBarsLeft.push(barL);

        const barR = new THREE.Mesh(pGeo, pMatR);
        barR.position.set(7.6, -2.5, z);
        scene.add(barR);
        tacticalBarsRight.push(barR);
      }

      // Floating holographic target rings over the tidal horizon
      const rGeo = new THREE.RingGeometry(2.35, 2.46, 72);
      const rMat = new THREE.MeshBasicMaterial({
        color: c1,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.52,
      });
      tacticalRing = new THREE.Mesh(rGeo, rMat);
      tacticalRing.position.set(0, 1.35, -6.5);
      scene.add(tacticalRing);

      const rOutGeo = new THREE.RingGeometry(3.15, 3.21, 72);
      const rOutMat = new THREE.MeshBasicMaterial({
        color: c2,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.3,
      });
      tacticalOuterRing = new THREE.Mesh(rOutGeo, rOutMat);
      tacticalOuterRing.position.set(0, 1.35, -6.7);
      scene.add(tacticalOuterRing);
      disposables.push(rGeo, rMat, rOutGeo, rOutMat);

      camera.position.set(0, 2.75, 10.6);
    }

    // ─── Interaction Events ───────────────────────────────────────────────
    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (auroraMat) auroraMat.uniforms.uRes.value.set(w, h);
      if (kowloonBgMesh) {
        const dist = camera.position.z - kowloonBgMesh.position.z;
        const vFov = (camera.fov * Math.PI) / 180;
        const viewH = 2 * Math.tan(vFov / 2) * dist;
        const viewW = viewH * camera.aspect;
        const imgAspect = 16 / 9;
        let pw = viewW * 1.15;
        let ph = pw / imgAspect;
        if (ph < viewH * 1.15) {
          ph = viewH * 1.15;
          pw = ph * imgAspect;
        }
        kowloonBgMesh.scale.set(pw, ph, 1);
      }
    };
    window.addEventListener('resize', onResize);

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      mouseNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouseNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onClick = () => {
      if (effectsRef.current.scene !== 'shelf' || shelfCards.length === 0) return;
      raycaster.setFromCamera(mouseNdc, camera);
      const hits = raycaster.intersectObjects(shelfCards.map((c) => c.mesh), false);
      if (hits.length > 0) {
        const tr = hits[0].object.userData?.track as TrackItem | undefined;
        if (tr) onSelectRef.current(tr);
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (effectsRef.current.scene !== 'shelf') return;
      shelfTargetOffset = Math.max(-4, Math.min(4, shelfTargetOffset + e.deltaY * 0.0025));
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('click', onClick);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: true });

    // ─── Animation Loop (Silky 60fps, Zero Strobe) ────────────────────────
    let rafId = 0;
    const clock = new THREE.Clock();
    let lastClickSeq = stagePointer.clickSeq;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.getElapsedTime();
      const fx = effectsRef.current;
      const spec = audioEngine.getSpectrumFrame();
      const targetC1 = new THREE.Color(paletteRef.current[0]);
      const targetC2 = new THREE.Color(paletteRef.current[1]);
      const targetC3 = new THREE.Color(paletteRef.current[2]);

      const clickedNow = stagePointer.clickSeq !== lastClickSeq;
      if (clickedNow) lastClickSeq = stagePointer.clickSeq;

      // Smooth heavy-mass cursor parallax + gentle cinematic orbit (NO strobe zoom kicks)
      const mx = stagePointer.massX;
      const my = -stagePointer.massY; // +1 top for Three.js Y

      if (fx.scene === 'kowloon') {
        const driftX = fx.cinematicCamera ? Math.sin(elapsed * 0.16) * 0.24 : 0;
        const driftY = fx.cinematicCamera ? Math.cos(elapsed * 0.13) * 0.14 : 0;
        const targetCamX = driftX + mx * 0.55;
        const targetCamY = driftY + my * 0.34;
        camera.position.x += (targetCamX - camera.position.x) * 0.06;
        camera.position.y += (targetCamY - camera.position.y) * 0.06;
        camera.position.z += (10 - camera.position.z) * 0.06;
        camera.lookAt(mx * 0.18, my * 0.1, -4.5);
      } else if (fx.cinematicCamera) {
        const orbitSpeed = 0.17;
        const baseZ = fx.scene === 'shelf' ? 7.8 : fx.scene === 'tactical' ? 10.6 : fx.scene === 'aurora' ? 10 : 11.4;
        const baseY = fx.scene === 'tactical' ? 2.7 : fx.scene === 'aurora' ? 0 : 0.75;
        const ampX = fx.scene === 'shelf' ? 0.9 : fx.scene === 'aurora' ? 0.7 : 1.75;
        const driftX = Math.sin(elapsed * orbitSpeed) * ampX + mx * 1.15;
        const driftY = Math.cos(elapsed * orbitSpeed * 0.74) * 0.48 + baseY + my * 0.72;
        const smoothZoom = baseZ - spec.swell * 0.45 + Math.sin(elapsed * 0.24) * 0.5;
        camera.position.x += (driftX - camera.position.x) * 0.04;
        camera.position.y += (driftY - camera.position.y) * 0.04;
        camera.position.z += (smoothZoom - camera.position.z) * 0.05;
        camera.lookAt(0, fx.scene === 'tactical' ? -0.45 : fx.scene === 'shelf' ? 0.12 : 0, 0);
      } else {
        const baseZ = fx.scene === 'shelf' ? 7.8 : fx.scene === 'tactical' ? 10.6 : fx.scene === 'aurora' ? 10 : 11.4;
        const baseY = fx.scene === 'tactical' ? 2.7 : fx.scene === 'aurora' ? 0 : 0.7;
        camera.position.x += (mx * 1.05 - camera.position.x) * 0.06;
        camera.position.y += (baseY + my * 0.65 - camera.position.y) * 0.06;
        camera.position.z += (baseZ - camera.position.z) * 0.06;
        camera.lookAt(0, fx.scene === 'tactical' ? -0.45 : 0, 0);
      }

      // ─── Update Scene 1: Nebula ─────────────────────────────────────────
      if (fx.scene === 'nebula' && nebulaPoints && nebulaHalo && nebulaBasePos) {
        nebulaPoints.rotation.y = elapsed * 0.07 + spec.swell * 0.18 + mx * 0.24;
        nebulaPoints.rotation.x = Math.sin(elapsed * 0.14) * 0.12 - my * 0.16;
        const smoothScale = 1 + spec.swell * 0.11;
        nebulaPoints.scale.setScalar(smoothScale);

        nebulaHalo.rotation.z = elapsed * 0.22;
        nebulaHalo.rotation.x = my * 0.25;
        nebulaHalo.rotation.y = mx * 0.25;
        nebulaHalo.scale.setScalar(1 + spec.swell * 0.15);
        (nebulaHalo.material as THREE.MeshBasicMaterial).color.lerp(targetC1, 0.05);

        if (nebulaHaloOuter) {
          nebulaHaloOuter.rotation.z = -elapsed * 0.15;
          nebulaHaloOuter.rotation.x = -my * 0.18;
          nebulaHaloOuter.scale.setScalar(1 + spec.mid * 0.12);
          (nebulaHaloOuter.material as THREE.MeshBasicMaterial).color.lerp(targetC2, 0.05);
        }

        for (let i = 0; i < nebulaRingBars.length; i++) {
          const bar = nebulaRingBars[i];
          const val = (spec.bins[i % 56] || 0) / 255;
          const h = 0.18 + val * 1.85 + spec.swell * 0.25;
          bar.scale.y += (h - bar.scale.y) * 0.18;
          const theta = (i / nebulaRingBars.length) * Math.PI * 2 + elapsed * 0.09;
          const r = 2.68 + bar.scale.y * 0.46;
          bar.position.set(Math.cos(theta) * r, Math.sin(theta) * r, 0);
          bar.rotation.z = theta - Math.PI / 2;
        }
      }

      // ─── Update Scene 2: Aurora + Starfield + Comets ────────────────────
      else if (fx.scene === 'aurora' && auroraMat) {
        auroraMat.uniforms.uTime.value = elapsed;
        auroraMat.uniforms.uSwell.value = spec.swell;
        auroraMat.uniforms.uMid.value = spec.mid;
        auroraMat.uniforms.uTreble.value = spec.treble;
        auroraMat.uniforms.uMouse.value.set(mx, my);
        auroraMat.uniforms.uColor1.value.lerp(targetC1, 0.04);
        auroraMat.uniforms.uColor2.value.lerp(targetC2, 0.04);
        auroraMat.uniforms.uColor3.value.lerp(targetC3, 0.04);

        if (auroraStarMat && auroraStars) {
          auroraStarMat.uniforms.uTime.value = elapsed;
          auroraStarMat.uniforms.uMouse.value.set(mx, my);
          auroraStars.rotation.z = elapsed * 0.012;
          auroraStars.rotation.y = mx * 0.08;
        }

        // Trigger comets organically on timer, musical swell, or mouse click
        const wantClickComet = clickedNow;
        const wantAutoComet = elapsed >= nextCometAt || (spec.swell > 0.62 && Math.random() < 0.012);
        if (wantClickComet || wantAutoComet) {
          const free = comets.find((cm) => !cm.active);
          if (free) {
            spawnComet(free, wantClickComet);
            if (!wantClickComet) {
              nextCometAt = elapsed + 2.8 + Math.random() * 3.8;
            }
          }
        }

        // Advance active comets & update luminous tapered stardust tails
        for (const cm of comets) {
          if (!cm.active) continue;
          cm.age += dt;
          if (cm.age >= cm.maxAge) {
            cm.active = false;
            cm.head.visible = false;
            cm.tailPoints.visible = false;
            continue;
          }

          cm.vel.addScaledVector(cm.curveAcc, dt);
          cm.vel.x += mx * 0.45 * dt;
          cm.pos.addScaledVector(cm.vel, dt);

          for (let i = COMET_SEGMENTS - 1; i > 0; i--) {
            cm.history[i].copy(cm.history[i - 1]);
          }
          cm.history[0].copy(cm.pos);

          const lifeRatio = cm.age / cm.maxAge;
          const fade = Math.sin(Math.min(1, lifeRatio) * Math.PI);
          cm.head.position.copy(cm.pos);
          const headScale = (0.85 + fade * 0.85) * (1 + spec.swell * 0.25);
          cm.head.scale.set(headScale, headScale, 1);
          (cm.head.material as THREE.SpriteMaterial).opacity = fade;

          const pArr = cm.tailPosAttr.array as Float32Array;
          const cArr = cm.tailColAttr.array as Float32Array;
          const sArr = cm.tailSizeAttr.array as Float32Array;
          for (let i = 0; i < COMET_SEGMENTS; i++) {
            const pt = cm.history[i];
            const ratio = i / (COMET_SEGMENTS - 1);
            // Slight stardust dispersion along tail
            const scatter = ratio * 0.14;
            pArr[i * 3] = pt.x + Math.sin(elapsed * 9 + i * 1.7) * scatter;
            pArr[i * 3 + 1] = pt.y + Math.cos(elapsed * 8 + i * 2.1) * scatter;
            pArr[i * 3 + 2] = pt.z;

            const tFade = Math.pow(1 - ratio, 1.45) * fade;
            const headMix = i < 5 ? 1 - i * 0.18 : 0;
            cArr[i * 3] = (cm.color.r * (1 - headMix) + headMix) * tFade * 1.35;
            cArr[i * 3 + 1] = (cm.color.g * (1 - headMix) + headMix) * tFade * 1.35;
            cArr[i * 3 + 2] = (cm.color.b * (1 - headMix) + headMix) * tFade * 1.35;
            sArr[i] = (1.5 + (1 - ratio) * 11.5) * fade;
          }
          cm.tailPosAttr.needsUpdate = true;
          cm.tailColAttr.needsUpdate = true;
          cm.tailSizeAttr.needsUpdate = true;
        }
      }

      // ─── Update Scene 3: Hong Kong Kowloon Rain Stage ───────────────────
      else if (fx.scene === 'kowloon' && kowloonBgMat) {
        kowloonBgMat.uniforms.uTime.value = elapsed;
        kowloonBgMat.uniforms.uSwell.value = spec.swell;
        kowloonBgMat.uniforms.uMid.value = spec.mid;
        kowloonBgMat.uniforms.uMouse.value.set(mx, my);
        kowloonBgMat.uniforms.uAccent.value.lerp(targetC1, 0.04);

        // Endless slanting multi-layer rain (雨不断的下)
        const windGust = Math.sin(elapsed * 0.45) * 0.45 + mx * 1.15;
        const rainEnergyBoost = 1 + spec.swell * 0.26;
        for (const layer of rainLayers) {
          const arr = layer.posAttr.array as Float32Array;
          const wX = layer.windX + windGust * 0.6;
          for (let i = 0; i < layer.count; i++) {
            const base = i * 6;
            const spd = layer.speeds[i] * rainEnergyBoost;
            const len = layer.lengths[i];
            let x = arr[base] + wX * dt;
            let y = arr[base + 1] - spd * dt;
            const z = arr[base + 2];

            // Seamless endless wrap-around
            if (y < layer.minY) {
              y = layer.maxY + Math.random() * 1.5;
              x = layer.minX + Math.random() * (layer.maxX - layer.minX);
            }
            if (x < layer.minX - 2) x = layer.maxX;
            if (x > layer.maxX + 2) x = layer.minX;

            arr[base] = x;
            arr[base + 1] = y;
            arr[base + 2] = z;
            arr[base + 3] = x + wX * 0.052 * len;
            arr[base + 4] = y - len;
            arr[base + 5] = z;
          }
          layer.posAttr.needsUpdate = true;
        }

        // Update wet terrace puddle splash ripples
        for (const rp of puddleRipples) {
          rp.age += dt;
          if (rp.age >= rp.maxAge) {
            rp.age = 0;
            rp.maxAge = 0.65 + Math.random() * 0.75;
            rp.maxScale = 0.5 + Math.random() * 0.85;
            rp.mesh.position.set(
              -5.2 + Math.random() * 11.4,
              -4.45 + Math.random() * 1.55,
              0.4 + Math.random() * 1.4
            );
          }
          const t = rp.age / rp.maxAge;
          const sc = 0.14 + t * rp.maxScale;
          rp.mesh.scale.set(sc, sc, 1);
          (rp.mesh.material as THREE.MeshBasicMaterial).opacity = Math.sin(t * Math.PI) * 0.45;
        }

        // Drift humid neon city mist
        for (const m of kowloonMistSprites) {
          m.sprite.position.x = m.baseX + Math.sin(elapsed * m.speed + m.phase) * 1.6;
          (m.sprite.material as THREE.SpriteMaterial).opacity = 0.11 + spec.swell * 0.07;
        }
      }

      // ─── Update Scene 4: 3D Cover Shelf ─────────────────────────────────
      else if (fx.scene === 'shelf' && shelfCards.length > 0) {
        shelfScrollOffset += (shelfTargetOffset - shelfScrollOffset) * 0.1;
        raycaster.setFromCamera(mouseNdc, camera);
        const hits = raycaster.intersectObjects(shelfCards.map((c) => c.mesh), false);
        hoveredCard = hits.length > 0 ? (hits[0].object as THREE.Mesh) : null;
        renderer.domElement.style.cursor = hoveredCard ? 'pointer' : 'default';

        for (const card of shelfCards) {
          const offset = card.slot - shelfScrollOffset;
          const absOff = Math.abs(offset);
          const x = offset * 2.75;
          const z = -absOff * absOff * 0.55 + (card.slot === 0 ? 0.9 + spec.swell * 0.24 : 0);
          const rotY = -offset * 0.24 + mx * 0.12;
          const hoverBoost = hoveredCard === card.mesh ? 0.28 : 0;
          const y =
            Math.sin(elapsed * 1.2 + card.slot) * 0.07 +
            (card.slot === 0 ? 0.2 + spec.swell * 0.18 : -0.15) +
            hoverBoost;

          card.mesh.position.x += (x - card.mesh.position.x) * 0.12;
          card.mesh.position.y += (y - card.mesh.position.y) * 0.12;
          card.mesh.position.z += (z - card.mesh.position.z) * 0.12;
          card.mesh.rotation.y += (rotY - card.mesh.rotation.y) * 0.12;

          const s = card.slot === 0 ? 1.14 + spec.swell * 0.05 : Math.max(0.76, 1 - absOff * 0.06);
          card.mesh.scale.setScalar(s + (hoveredCard === card.mesh ? 0.06 : 0));

          const gMat = card.glow.material as THREE.MeshBasicMaterial;
          gMat.opacity =
            card.slot === 0 ? 0.36 + spec.swell * 0.35 : hoveredCard === card.mesh ? 0.36 : 0.12;
        }
      }

      // ─── Update Scene 5: Tactical Spectrum + Central Particle Wave Tide ─
      else if (fx.scene === 'tactical' && tideMat && spectrumData && spectrumTex) {
        // Upload live smoothed FFT spectrum into GPU texture
        for (let i = 0; i < 64; i++) {
          const v = spec.bins[i] ?? 0;
          spectrumData[i * 4] = v;
          spectrumData[i * 4 + 1] = v;
          spectrumData[i * 4 + 2] = v;
          spectrumData[i * 4 + 3] = 255;
        }
        spectrumTex.needsUpdate = true;

        tideMat.uniforms.uTime.value = elapsed;
        tideMat.uniforms.uTide.value = spec.tideWave;
        tideMat.uniforms.uBass.value = spec.bass;
        tideMat.uniforms.uMid.value = spec.mid;
        tideMat.uniforms.uTreble.value = spec.treble;
        tideMat.uniforms.uBeat.value = spec.beatPulse;
        tideMat.uniforms.uMouse.value.set(mx, my);
        tideMat.uniforms.uClickBurst.value = stagePointer.clickBurst;
        tideMat.uniforms.uClickPos.value.set(stagePointer.clickNdcX, stagePointer.clickNdcY);
        tideMat.uniforms.uColor1.value.lerp(targetC1, 0.05);
        tideMat.uniforms.uColor2.value.lerp(targetC2, 0.05);
        tideMat.uniforms.uColor3.value.lerp(targetC3, 0.05);

        // Smooth twin flanking tactical frequency pillars
        for (let i = 0; i < tacticalBarsLeft.length; i++) {
          const val = (spec.bins[Math.min(63, i * 2)] || 0) / 255;
          const h = 0.25 + val * 4.5 + spec.tideWave * 0.55;
          tacticalBarsLeft[i].scale.y += (h - tacticalBarsLeft[i].scale.y) * 0.22;
          tacticalBarsLeft[i].position.y = -2.85 + tacticalBarsLeft[i].scale.y * 0.5;
          tacticalBarsRight[i].scale.y += (h - tacticalBarsRight[i].scale.y) * 0.22;
          tacticalBarsRight[i].position.y = -2.85 + tacticalBarsRight[i].scale.y * 0.5;
        }

        if (tacticalRing) {
          tacticalRing.rotation.z = elapsed * 0.35;
          tacticalRing.scale.setScalar(1 + spec.tideWave * 0.26);
          (tacticalRing.material as THREE.MeshBasicMaterial).color.lerp(targetC1, 0.06);
        }
        if (tacticalOuterRing) {
          tacticalOuterRing.rotation.z = -elapsed * 0.22;
          tacticalOuterRing.scale.setScalar(1 + spec.swell * 0.18);
          (tacticalOuterRing.material as THREE.MeshBasicMaterial).color.lerp(targetC2, 0.06);
        }
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('click', onClick);
      renderer.domElement.removeEventListener('wheel', onWheel);
      for (const d of disposables) {
        try {
          d.dispose();
        } catch {
          // ignore
        }
      }
      renderer.dispose();
    };
  }, [effects.scene, effects.quality, effects.particleDensity, shelfTracksKey]);

  return (
    <div
      ref={containerRef}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 0,
        overflow: 'hidden',
      }}
    />
  );
};
