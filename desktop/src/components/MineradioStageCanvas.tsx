import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { audioEngine } from '../audio/audioEngine';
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
  grad.addColorStop(0.28, 'rgba(255,255,255,0.75)');
  grad.addColorStop(0.65, 'rgba(255,255,255,0.18)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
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
  uniform float uBass;
  uniform float uMid;
  uniform float uTreble;
  uniform float uBeat;
  uniform vec2 uRes;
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
      p = rot * p * 2.05;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y);
    float t = uTime * 0.24;
    vec2 q = vec2(fbm(uv * 1.6 + vec2(t, t * 0.6)), fbm(uv * 1.9 - vec2(t * 0.5, t)));
    float f = fbm(uv * 2.1 + q * (1.8 + uBass * 1.4) + vec2(0.0, t * 0.35));

    float ribbon = smoothstep(0.28, 0.82, f);
    float ribbon2 = smoothstep(0.45, 0.92, fbm(uv * 2.8 - q * 1.5 + t * 0.4));

    vec3 bg = vec3(0.035, 0.04, 0.075);
    vec3 col = mix(bg, uColor1 * 0.85, ribbon * (0.65 + uBass * 0.5));
    col = mix(col, uColor2 * 1.05, ribbon2 * (0.55 + uMid * 0.5));
    float ring = exp(-abs(length(uv) - (0.38 + uBass * 0.16)) * 9.0);
    col += uColor3 * ring * (0.28 + uBeat * 0.65 + uTreble * 0.3);

    // Soft vignette
    float vig = 1.0 - smoothstep(0.45, 1.35, length(uv));
    col *= (0.45 + 0.65 * vig);
    gl_FragColor = vec4(col, 1.0);
  }
`;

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

  // Build shelf track window (up to 11 tracks centered on active index)
  const shelfTracksKey = `${queueIndex}_${queue.slice(Math.max(0, queueIndex - 5), queueIndex + 6).map((t) => t.id).join(',')}`;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const quality = effects.quality;
    const dprCap = quality === 'low' ? 1 : quality === 'medium' ? 1.5 : 2;
    const renderer = new THREE.WebGLRenderer({
      antialias: quality !== 'low',
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#06070d');
    scene.fog = new THREE.FogExp2('#06070d', 0.022);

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

    // ─── Scene Builders ───────────────────────────────────────────────────
    let nebulaPoints: THREE.Points | null = null;
    let nebulaRingBars: THREE.Mesh[] = [];
    let nebulaHalo: THREE.Mesh | null = null;

    let auroraMat: THREE.ShaderMaterial | null = null;
    let auroraDust: THREE.Points | null = null;

    const shelfCards: Array<{ mesh: THREE.Mesh; track: TrackItem; slot: number; glow: THREE.Mesh }> = [];
    let shelfScrollOffset = 0;
    let shelfTargetOffset = 0;
    const raycaster = new THREE.Raycaster();
    const mouseNdc = new THREE.Vector2(-99, -99);
    let hoveredCard: THREE.Mesh | null = null;

    let tacticalGridGeo: THREE.PlaneGeometry | null = null;
    let tacticalBaseZ: Float32Array | null = null;
    let tacticalBarsLeft: THREE.Mesh[] = [];
    let tacticalBarsRight: THREE.Mesh[] = [];
    let tacticalRing: THREE.Mesh | null = null;

    const particleMult =
      (quality === 'low' ? 0.45 : quality === 'medium' ? 0.75 : 1.0) *
      Math.max(0.4, Math.min(1.5, effects.particleDensity));

    if (effects.scene === 'nebula') {
      const count = Math.round(3200 * particleMult);
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(count * 3);
      const cols = new Float32Array(count * 3);
      const tempCol = new THREE.Color();
      for (let i = 0; i < count; i++) {
        const arm = i % 3;
        const r = 1.6 + Math.pow(Math.random(), 0.7) * 16;
        const angle = r * 0.42 + (arm * Math.PI * 2) / 3 + (Math.random() - 0.5) * 0.9;
        const y = (Math.random() - 0.5) * (2.6 + r * 0.25);
        pos[i * 3] = Math.cos(angle) * r;
        pos[i * 3 + 1] = y;
        pos[i * 3 + 2] = Math.sin(angle) * r;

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
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      nebulaPoints = new THREE.Points(geo, mat);
      scene.add(nebulaPoints);
      disposables.push(geo, mat);

      // Central Energy Halo + 48 radial FFT bars
      const haloGeo = new THREE.TorusGeometry(2.35, 0.045, 16, 96);
      const haloMat = new THREE.MeshBasicMaterial({
        color: c1,
        transparent: true,
        opacity: 0.85,
      });
      nebulaHalo = new THREE.Mesh(haloGeo, haloMat);
      scene.add(nebulaHalo);
      disposables.push(haloGeo, haloMat);

      const barGeo = new THREE.BoxGeometry(0.08, 1, 0.08);
      const barMat = new THREE.MeshBasicMaterial({
        color: c2,
        transparent: true,
        opacity: 0.86,
      });
      disposables.push(barGeo, barMat);
      const barsCount = 48;
      for (let i = 0; i < barsCount; i++) {
        const mesh = new THREE.Mesh(barGeo, barMat);
        const theta = (i / barsCount) * Math.PI * 2;
        mesh.position.set(Math.cos(theta) * 2.75, Math.sin(theta) * 2.75, 0);
        mesh.rotation.z = theta - Math.PI / 2;
        scene.add(mesh);
        nebulaRingBars.push(mesh);
      }
      camera.position.set(0, 1.4, 11.5);
    } else if (effects.scene === 'aurora') {
      const planeGeo = new THREE.PlaneGeometry(2, 2);
      auroraMat = new THREE.ShaderMaterial({
        vertexShader: AURORA_VERTEX,
        fragmentShader: AURORA_FRAGMENT,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uBass: { value: 0 },
          uMid: { value: 0 },
          uTreble: { value: 0 },
          uBeat: { value: 0 },
          uRes: { value: new THREE.Vector2(container.clientWidth, container.clientHeight) },
          uColor1: { value: c1.clone() },
          uColor2: { value: c2.clone() },
          uColor3: { value: c3.clone() },
        },
      });
      const quad = new THREE.Mesh(planeGeo, auroraMat);
      quad.frustumCulled = false;
      scene.add(quad);
      disposables.push(planeGeo, auroraMat);

      // Floating bokeh dust
      const dustCount = Math.round(520 * particleMult);
      const dGeo = new THREE.BufferGeometry();
      const dPos = new Float32Array(dustCount * 3);
      for (let i = 0; i < dustCount; i++) {
        dPos[i * 3] = (Math.random() - 0.5) * 18;
        dPos[i * 3 + 1] = (Math.random() - 0.5) * 10;
        dPos[i * 3 + 2] = (Math.random() - 0.5) * 8;
      }
      dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
      const dMat = new THREE.PointsMaterial({
        size: 0.25,
        map: glowTex,
        color: '#ffffff',
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      auroraDust = new THREE.Points(dGeo, dMat);
      scene.add(auroraDust);
      disposables.push(dGeo, dMat);
      camera.position.set(0, 0, 9);
    } else if (effects.scene === 'shelf') {
      // 3D Cover Shelf (Mineradio signature interactive 3D album stage)
      scene.fog = new THREE.FogExp2('#070811', 0.04);
      const amb = new THREE.AmbientLight('#ffffff', 0.9);
      const keyLight = new THREE.PointLight(c1, 28, 30);
      keyLight.position.set(0, 4, 8);
      const rimLight = new THREE.PointLight(c2, 20, 30);
      rimLight.position.set(-6, 2, 4);
      scene.add(amb, keyLight, rimLight);

      // Subtle glossy stage floor grid
      const floor = new THREE.GridHelper(40, 40, c1, '#1c2033');
      floor.position.y = -2.35;
      scene.add(floor);
      disposables.push(floor.geometry, floor.material as THREE.Material);

      // Ambient starfield behind shelf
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
        queue.length > 0
          ? queue
          : currentTrack
            ? [currentTrack]
            : [];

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
          opacity: slot === 0 ? 0.55 : 0.15,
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
    } else if (effects.scene === 'tactical') {
      // Tactical Spectrum Grid (Endfield / EVA-01 Industrial Visual)
      scene.fog = new THREE.FogExp2('#07090d', 0.036);
      tacticalGridGeo = new THREE.PlaneGeometry(36, 36, 44, 44);
      tacticalGridGeo.rotateX(-Math.PI / 2);
      const posAttr = tacticalGridGeo.attributes.position as THREE.BufferAttribute;
      tacticalBaseZ = new Float32Array(posAttr.count);
      for (let i = 0; i < posAttr.count; i++) {
        tacticalBaseZ[i] = posAttr.getY(i);
      }
      const gridMat = new THREE.MeshBasicMaterial({
        color: c1,
        wireframe: true,
        transparent: true,
        opacity: 0.34,
      });
      const gridMesh = new THREE.Mesh(tacticalGridGeo, gridMat);
      gridMesh.position.y = -2.4;
      scene.add(gridMesh);
      disposables.push(tacticalGridGeo, gridMat);

      // Twin symmetrical 32-bar 3D frequency pillars
      const pGeo = new THREE.BoxGeometry(0.18, 1, 0.18);
      const pMatL = new THREE.MeshBasicMaterial({ color: c1, transparent: true, opacity: 0.9 });
      const pMatR = new THREE.MeshBasicMaterial({ color: c2, transparent: true, opacity: 0.9 });
      disposables.push(pGeo, pMatL, pMatR);
      for (let i = 0; i < 28; i++) {
        const z = -10 + i * 0.65;
        const barL = new THREE.Mesh(pGeo, pMatL);
        barL.position.set(-5.6, -1.8, z);
        scene.add(barL);
        tacticalBarsLeft.push(barL);

        const barR = new THREE.Mesh(pGeo, pMatR);
        barR.position.set(5.6, -1.8, z);
        scene.add(barR);
        tacticalBarsRight.push(barR);
      }

      // Floating holographic target ring
      const rGeo = new THREE.RingGeometry(2.1, 2.24, 64);
      const rMat = new THREE.MeshBasicMaterial({
        color: c1,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      });
      tacticalRing = new THREE.Mesh(rGeo, rMat);
      tacticalRing.position.set(0, 0.6, -3.5);
      scene.add(tacticalRing);
      disposables.push(rGeo, rMat);

      camera.position.set(0, 1.8, 9.6);
    }

    // ─── Interaction Events (Resize, Mouse, Shelf Click & Wheel) ──────────
    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (auroraMat) auroraMat.uniforms.uRes.value.set(w, h);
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

    // ─── Animation Loop ───────────────────────────────────────────────────
    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();
      const fx = effectsRef.current;
      const spec = audioEngine.getSpectrumFrame();
      const targetC1 = new THREE.Color(paletteRef.current[0]);
      const targetC2 = new THREE.Color(paletteRef.current[1]);
      const targetC3 = new THREE.Color(paletteRef.current[2]);

      // Cinematic Camera Motion
      if (fx.cinematicCamera) {
        const orbitSpeed = 0.22;
        const baseZ = fx.scene === 'shelf' ? 7.8 : fx.scene === 'tactical' ? 9.6 : 11.2;
        const driftX = Math.sin(elapsed * orbitSpeed) * (fx.scene === 'shelf' ? 1.15 : 2.1);
        const driftY = Math.cos(elapsed * orbitSpeed * 0.72) * 0.65 + (fx.scene === 'tactical' ? 1.7 : 0.8);
        const zoomZ = baseZ - spec.beatPulse * 0.65 + Math.sin(elapsed * 0.31) * 0.8;
        camera.position.x += (driftX - camera.position.x) * 0.04;
        camera.position.y += (driftY - camera.position.y) * 0.04;
        camera.position.z += (zoomZ - camera.position.z) * 0.08;
        camera.lookAt(0, fx.scene === 'shelf' ? 0.15 : 0, 0);
      } else {
        const baseZ = fx.scene === 'shelf' ? 7.8 : fx.scene === 'tactical' ? 9.6 : 11.2;
        camera.position.lerp(new THREE.Vector3(0, fx.scene === 'tactical' ? 1.8 : 0.7, baseZ), 0.06);
        camera.lookAt(0, 0, 0);
      }

      if (fx.scene === 'nebula' && nebulaPoints && nebulaHalo) {
        nebulaPoints.rotation.y = elapsed * 0.085 + spec.energy * 0.22;
        nebulaPoints.rotation.x = Math.sin(elapsed * 0.15) * 0.16;
        const pScale = 1 + spec.bass * 0.14 + spec.beatPulse * 0.08;
        nebulaPoints.scale.setScalar(pScale);

        nebulaHalo.rotation.z = elapsed * 0.28;
        nebulaHalo.scale.setScalar(1 + spec.bass * 0.22 + spec.beatPulse * 0.18);
        (nebulaHalo.material as THREE.MeshBasicMaterial).color.lerp(targetC1, 0.06);

        for (let i = 0; i < nebulaRingBars.length; i++) {
          const bar = nebulaRingBars[i];
          const val = (spec.bins[i % 48] || 0) / 255;
          const h = 0.22 + val * 2.1 + spec.beatPulse * 0.35;
          bar.scale.y += (h - bar.scale.y) * 0.32;
          const theta = (i / nebulaRingBars.length) * Math.PI * 2 + elapsed * 0.12;
          const r = 2.65 + bar.scale.y * 0.48;
          bar.position.set(Math.cos(theta) * r, Math.sin(theta) * r, 0);
          bar.rotation.z = theta - Math.PI / 2;
        }
      } else if (fx.scene === 'aurora' && auroraMat) {
        auroraMat.uniforms.uTime.value = elapsed;
        auroraMat.uniforms.uBass.value = spec.bass;
        auroraMat.uniforms.uMid.value = spec.mid;
        auroraMat.uniforms.uTreble.value = spec.treble;
        auroraMat.uniforms.uBeat.value = spec.beatPulse;
        auroraMat.uniforms.uColor1.value.lerp(targetC1, 0.05);
        auroraMat.uniforms.uColor2.value.lerp(targetC2, 0.05);
        auroraMat.uniforms.uColor3.value.lerp(targetC3, 0.05);
        if (auroraDust) {
          auroraDust.rotation.y = elapsed * 0.04;
          auroraDust.position.y = Math.sin(elapsed * 0.3) * 0.35;
        }
      } else if (fx.scene === 'shelf' && shelfCards.length > 0) {
        shelfScrollOffset += (shelfTargetOffset - shelfScrollOffset) * 0.1;
        raycaster.setFromCamera(mouseNdc, camera);
        const hits = raycaster.intersectObjects(shelfCards.map((c) => c.mesh), false);
        hoveredCard = hits.length > 0 ? (hits[0].object as THREE.Mesh) : null;
        renderer.domElement.style.cursor = hoveredCard ? 'pointer' : 'default';

        for (const card of shelfCards) {
          const offset = card.slot - shelfScrollOffset;
          const absOff = Math.abs(offset);
          const x = offset * 2.75;
          const z = -absOff * absOff * 0.55 + (card.slot === 0 ? 0.9 + spec.beatPulse * 0.32 : 0);
          const rotY = -offset * 0.24;
          const hoverBoost = hoveredCard === card.mesh ? 0.28 : 0;
          const y =
            Math.sin(elapsed * 1.4 + card.slot) * 0.08 +
            (card.slot === 0 ? 0.22 + spec.bass * 0.22 : -0.15) +
            hoverBoost;

          card.mesh.position.x += (x - card.mesh.position.x) * 0.14;
          card.mesh.position.y += (y - card.mesh.position.y) * 0.14;
          card.mesh.position.z += (z - card.mesh.position.z) * 0.14;
          card.mesh.rotation.y += (rotY - card.mesh.rotation.y) * 0.14;

          const s = card.slot === 0 ? 1.14 + spec.beatPulse * 0.06 : Math.max(0.76, 1 - absOff * 0.06);
          card.mesh.scale.setScalar(s + (hoveredCard === card.mesh ? 0.06 : 0));

          const gMat = card.glow.material as THREE.MeshBasicMaterial;
          gMat.opacity = card.slot === 0 ? 0.42 + spec.bass * 0.45 : hoveredCard === card.mesh ? 0.38 : 0.12;
        }
      } else if (fx.scene === 'tactical' && tacticalGridGeo && tacticalBaseZ) {
        const posAttr = tacticalGridGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < posAttr.count; i++) {
          const x = posAttr.getX(i);
          const z = posAttr.getZ(i);
          const wave =
            Math.sin(x * 0.45 + elapsed * 1.8) * Math.cos(z * 0.45 + elapsed * 2.2) * (0.35 + spec.bass * 1.25);
          posAttr.setY(i, tacticalBaseZ[i] + wave);
        }
        posAttr.needsUpdate = true;

        for (let i = 0; i < tacticalBarsLeft.length; i++) {
          const val = (spec.bins[i * 2] || 0) / 255;
          const h = 0.25 + val * 4.4 + spec.beatPulse * 0.45;
          tacticalBarsLeft[i].scale.y += (h - tacticalBarsLeft[i].scale.y) * 0.3;
          tacticalBarsLeft[i].position.y = -2.2 + tacticalBarsLeft[i].scale.y * 0.5;
          tacticalBarsRight[i].scale.y += (h - tacticalBarsRight[i].scale.y) * 0.3;
          tacticalBarsRight[i].position.y = -2.2 + tacticalBarsRight[i].scale.y * 0.5;
        }

        if (tacticalRing) {
          tacticalRing.rotation.z = elapsed * 0.5;
          tacticalRing.scale.setScalar(1 + spec.bass * 0.35 + spec.beatPulse * 0.25);
          (tacticalRing.material as THREE.MeshBasicMaterial).color.lerp(targetC1, 0.08);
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
