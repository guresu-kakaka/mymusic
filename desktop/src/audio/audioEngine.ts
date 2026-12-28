export interface AudioSpectrumFrame {
  bass: number; // 0..1 smooth low-frequency envelope
  mid: number; // 0..1 smooth mid-frequency envelope
  treble: number; // 0..1 smooth high-frequency envelope
  energy: number; // 0..1 overall smooth musical energy
  swell: number; // 0..1 ultra-smooth macro musical swell (anti-flicker)
  tideWave: number; // 0..1 large-scale surging amplitude for particle wave tide
  beatPulse: number; // 0..1 soft damped musical pulse (no harsh strobe)
  bins: Uint8Array; // 64 smoothed frequency bars
  isLive: boolean;
}

/**
 * Desktop Audio Engine wrapping HTMLAudioElement + Web Audio API AnalyserNode
 * plus an independent procedural rain ambience synthesizer (for Kowloon Rain stage).
 * Uses multi-stage inertia smoothing so visual stages surge organically without harsh flicker.
 */
class DesktopAudioEngine {
  private audio: HTMLAudioElement;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private rawBins = new Uint8Array(128);
  private smoothBins = new Float32Array(64);
  private outBins = new Uint8Array(64);

  private smoothBass = 0;
  private smoothMid = 0;
  private smoothTreble = 0;
  private macroSwell = 0;
  private tideAmplitude = 0;
  private prevBass = 0;
  private beatPulse = 0;
  private phase = 0;

  // Independent procedural rain ambience graph (zero extra bundle size)
  private rainEnabled = false;
  private rainVolume = 0.28;
  private rainMasterGain: GainNode | null = null;
  private rainNoiseSource: AudioBufferSourceNode | null = null;
  private rainDripTimer: ReturnType<typeof setInterval> | null = null;

  onTimeUpdate?: (posMs: number, durMs: number) => void;
  onEnded?: () => void;
  onPlayStateChange?: (playing: boolean) => void;
  onError?: (msg: string) => void;

  constructor() {
    this.audio = new Audio();
    this.audio.crossOrigin = 'anonymous';
    this.audio.preload = 'auto';

    this.audio.addEventListener('timeupdate', () => {
      const pos = Number.isFinite(this.audio.currentTime) ? this.audio.currentTime * 1000 : 0;
      const dur = Number.isFinite(this.audio.duration) ? this.audio.duration * 1000 : 0;
      this.onTimeUpdate?.(pos, dur);
    });
    this.audio.addEventListener('loadedmetadata', () => {
      const dur = Number.isFinite(this.audio.duration) ? this.audio.duration * 1000 : 0;
      this.onTimeUpdate?.(0, dur);
    });
    this.audio.addEventListener('ended', () => {
      this.onEnded?.();
    });
    this.audio.addEventListener('play', () => this.onPlayStateChange?.(true));
    this.audio.addEventListener('pause', () => this.onPlayStateChange?.(false));
    this.audio.addEventListener('error', () => {
      this.onError?.('音频流加载中断，可尝试点击换源或切换下一首');
    });
  }

  private ensureWebAudio(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.86;
      const src = ctx.createMediaElementSource(this.audio);
      src.connect(analyser);
      analyser.connect(ctx.destination);
      this.ctx = ctx;
      this.analyser = analyser;
      this.sourceNode = src;
      this.rawBins = new Uint8Array(analyser.frequencyBinCount);
      return ctx;
    } catch {
      return null;
    }
  }

  private startRainGraph(): void {
    const ctx = this.ensureWebAudio();
    if (!ctx) return;

    if (this.rainMasterGain) {
      const now = ctx.currentTime;
      this.rainMasterGain.gain.cancelScheduledValues(now);
      this.rainMasterGain.gain.setTargetAtTime(Math.max(0.0001, this.rainVolume * 0.45), now, 0.25);
      return;
    }

    try {
      // 4-second seamless stereo pink-ish rain bed buffer
      const length = ctx.sampleRate * 4;
      const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = buffer.getChannelData(ch);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
          b6 = white * 0.115926;
          // Gentle fade-seam at loop boundary
          const seam =
            i < 1024 ? i / 1024 : i > length - 1024 ? (length - i) / 1024 : 1;
          data[i] = pink * (0.85 + 0.15 * seam);
        }
      }

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      // Warm distant city rain bed (low-passed) + crisp awning rain patter (band-passed)
      const warmFilter = ctx.createBiquadFilter();
      warmFilter.type = 'lowpass';
      warmFilter.frequency.value = 1150;
      warmFilter.Q.value = 0.5;

      const patterFilter = ctx.createBiquadFilter();
      patterFilter.type = 'bandpass';
      patterFilter.frequency.value = 3400;
      patterFilter.Q.value = 0.7;

      const warmGain = ctx.createGain();
      warmGain.gain.value = 0.78;
      const patterGain = ctx.createGain();
      patterGain.gain.value = 0.36;

      const master = ctx.createGain();
      master.gain.value = 0.0001;
      master.gain.setTargetAtTime(Math.max(0.0001, this.rainVolume * 0.45), ctx.currentTime, 0.35);

      src.connect(warmFilter).connect(warmGain).connect(master);
      src.connect(patterFilter).connect(patterGain).connect(master);
      master.connect(ctx.destination);
      src.start();

      this.rainNoiseSource = src;
      this.rainMasterGain = master;

      // Subtle random awning droplet plinks
      if (this.rainDripTimer) clearInterval(this.rainDripTimer);
      this.rainDripTimer = setInterval(() => {
        if (!this.rainEnabled || !this.ctx || !this.rainMasterGain) return;
        if (Math.random() > 0.42) return;
        try {
          const osc = this.ctx.createOscillator();
          const env = this.ctx.createGain();
          const bp = this.ctx.createBiquadFilter();
          const now = this.ctx.currentTime;
          osc.type = 'sine';
          const freq = 950 + Math.random() * 1400;
          osc.frequency.setValueAtTime(freq, now);
          osc.frequency.exponentialRampToValueAtTime(freq * 1.45, now + 0.045);
          bp.type = 'bandpass';
          bp.frequency.value = freq;
          env.gain.setValueAtTime(0.0001, now);
          env.gain.exponentialRampToValueAtTime(0.032, now + 0.008);
          env.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
          osc.connect(bp).connect(env).connect(this.rainMasterGain);
          osc.start(now);
          osc.stop(now + 0.075);
        } catch {
          // ignore droplet error
        }
      }, 280);
    } catch {
      // Graceful fallback
    }
  }

  private stopRainGraph(): void {
    if (this.rainDripTimer) {
      clearInterval(this.rainDripTimer);
      this.rainDripTimer = null;
    }
    const master = this.rainMasterGain;
    const src = this.rainNoiseSource;
    this.rainMasterGain = null;
    this.rainNoiseSource = null;
    if (master && this.ctx) {
      try {
        const now = this.ctx.currentTime;
        master.gain.cancelScheduledValues(now);
        master.gain.setTargetAtTime(0.0001, now, 0.12);
        setTimeout(() => {
          try {
            src?.stop();
            src?.disconnect();
            master.disconnect();
          } catch {
            // ignore
          }
        }, 420);
      } catch {
        // ignore
      }
    }
  }

  setRainAmbience(enabled: boolean, volume?: number): void {
    this.rainEnabled = enabled;
    if (typeof volume === 'number') {
      this.rainVolume = Math.max(0, Math.min(1, volume));
    }
    if (this.rainEnabled && this.rainVolume > 0.005) {
      this.startRainGraph();
    } else {
      this.stopRainGraph();
    }
  }

  async playUrl(url: string, volume?: number): Promise<void> {
    this.ensureWebAudio();
    if (typeof volume === 'number') {
      this.audio.volume = Math.max(0, Math.min(1, volume));
    }
    this.audio.src = url;
    this.audio.currentTime = 0;
    await this.audio.play();
  }

  async play(): Promise<void> {
    this.ensureWebAudio();
    if (this.audio.src) {
      await this.audio.play();
    }
  }

  pause(): void {
    this.audio.pause();
  }

  seekToMs(ms: number): void {
    if (!Number.isFinite(ms)) return;
    this.audio.currentTime = Math.max(0, ms / 1000);
  }

  setVolume(vol: number): void {
    this.audio.volume = Math.max(0, Math.min(1, vol));
  }

  getVolume(): number {
    return this.audio.volume;
  }

  setPlaybackRate(rate: number): void {
    const clamped = Math.max(0.5, Math.min(2.5, rate));
    this.audio.playbackRate = clamped;
  }

  getPlaybackRate(): number {
    return this.audio.playbackRate || 1;
  }

  isPaused(): boolean {
    return this.audio.paused;
  }

  getSpectrumFrame(): AudioSpectrumFrame {
    const playing = !this.audio.paused && !this.audio.ended && Boolean(this.audio.src);
    let liveSignal = false;

    if (this.analyser && playing) {
      this.analyser.getByteFrequencyData(this.rawBins);
      let sumCheck = 0;
      for (let i = 0; i < 48; i++) sumCheck += this.rawBins[i];
      liveSignal = sumCheck > 20;
    }

    let bass = 0;
    let mid = 0;
    let treble = 0;

    if (liveSignal) {
      for (let i = 0; i < 64; i++) {
        const raw = this.rawBins[i] ?? 0;
        // Smooth asymmetric attack/release per-bin to prevent harsh jitter/strobing
        const rate = raw > this.smoothBins[i] ? 0.24 : 0.12;
        this.smoothBins[i] += (raw - this.smoothBins[i]) * rate;
        this.outBins[i] = Math.round(this.smoothBins[i]);
      }
      for (let i = 0; i < 8; i++) bass += this.smoothBins[i];
      for (let i = 8; i < 28; i++) mid += this.smoothBins[i];
      for (let i = 28; i < 60; i++) treble += this.smoothBins[i];
      bass = bass / (8 * 255);
      mid = mid / (20 * 255);
      treble = treble / (32 * 255);
    } else if (playing) {
      // Smooth organic fallback wave if audio stream is temporarily silent or untappable
      this.phase += 0.032;
      bass = 0.28 + 0.16 * Math.sin(this.phase * 1.15) + 0.08 * Math.sin(this.phase * 2.4);
      mid = 0.24 + 0.13 * Math.cos(this.phase * 0.95);
      treble = 0.18 + 0.1 * Math.sin(this.phase * 1.85);
      for (let i = 0; i < 64; i++) {
        const target =
          Math.max(0, Math.sin(this.phase * 1.3 + i * 0.22) * 0.45 + 0.45) *
          (1 - i / 86) *
          165;
        this.smoothBins[i] += (target - this.smoothBins[i]) * 0.16;
        this.outBins[i] = Math.round(this.smoothBins[i]);
      }
    } else {
      for (let i = 0; i < 64; i++) {
        this.smoothBins[i] *= 0.9;
        this.outBins[i] = Math.round(this.smoothBins[i]);
      }
    }

    // Dual-rate inertia-damped envelopes: responsive rise, velvety decay (no harsh flicker)
    this.smoothBass += (bass - this.smoothBass) * (bass > this.smoothBass ? 0.18 : 0.09);
    this.smoothMid += (mid - this.smoothMid) * (mid > this.smoothMid ? 0.16 : 0.08);
    this.smoothTreble += (treble - this.smoothTreble) * (treble > this.smoothTreble ? 0.16 : 0.08);

    const energy = this.smoothBass * 0.52 + this.smoothMid * 0.33 + this.smoothTreble * 0.15;
    // Ultra-smooth macro swell for lighting, aurora glow & Kowloon neon breathing
    this.macroSwell += (energy - this.macroSwell) * 0.055;
    // Sweeping tide wave envelope for massive central particle ocean surges
    const tideTarget = Math.min(1, this.smoothBass * 0.72 + this.smoothMid * 0.38);
    this.tideAmplitude +=
      (tideTarget - this.tideAmplitude) * (tideTarget > this.tideAmplitude ? 0.15 : 0.065);

    const delta = this.smoothBass - this.prevBass;
    this.prevBass = this.smoothBass;
    if (delta > 0.032 && this.smoothBass > 0.25) {
      this.beatPulse = Math.min(1, this.beatPulse + delta * 2.8);
    }
    this.beatPulse *= 0.935;

    return {
      bass: this.smoothBass,
      mid: this.smoothMid,
      treble: this.smoothTreble,
      energy,
      swell: this.macroSwell,
      tideWave: this.tideAmplitude,
      beatPulse: this.beatPulse,
      bins: this.outBins,
      isLive: liveSignal,
    };
  }
}

export const audioEngine = new DesktopAudioEngine();
