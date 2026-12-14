import { media } from '@kit.MediaKit';
import { avSession } from '@kit.AVSessionKit';
import { backgroundTaskManager } from '@kit.BackgroundTasksKit';
import { common, wantAgent } from '@kit.AbilityKit';
import {
  AppSettings,
  LyricLine,
  RepeatMode,
  TrackItem,
} from '../model/Types';
import { fetchTrackLyrics, resolveMscdAudioUrl } from './MscdService';

export interface PlayerSnapshot {
  currentTrack: TrackItem | null;
  queue: TrackItem[];
  queueIndex: number;
  isPlaying: boolean;
  isLoading: boolean;
  positionMs: number;
  durationMs: number;
  lyrics: LyricLine[];
  errorText: string;
}

export type PlayerListener = (snap: PlayerSnapshot) => void;

export class AudioPlayerService {
  private static instance: AudioPlayerService | null = null;
  private context: common.UIAbilityContext | null = null;
  private avPlayer: media.AVPlayer | null = null;
  private session: avSession.AVSession | null = null;
  private bgRunning: boolean = false;
  private listeners: PlayerListener[] = [];

  private queue: TrackItem[] = [];
  private queueIndex: number = -1;
  private currentTrack: TrackItem | null = null;
  private isPlaying: boolean = false;
  private isLoading: boolean = false;
  private positionMs: number = 0;
  private durationMs: number = 0;
  private lyrics: LyricLine[] = [];
  private errorText: string = '';
  private repeatMode: RepeatMode = 'queue';
  private playbackRate: number = 1.0;

  static getInstance(): AudioPlayerService {
    if (!AudioPlayerService.instance) {
      AudioPlayerService.instance = new AudioPlayerService();
    }
    return AudioPlayerService.instance;
  }

  attachContext(ctx: common.UIAbilityContext): void {
    this.context = ctx;
  }

  subscribe(listener: PlayerListener): () => void {
    this.listeners.push(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  getSnapshot(): PlayerSnapshot {
    return {
      currentTrack: this.currentTrack,
      queue: this.queue,
      queueIndex: this.queueIndex,
      isPlaying: this.isPlaying,
      isLoading: this.isLoading,
      positionMs: this.positionMs,
      durationMs: this.durationMs,
      lyrics: this.lyrics,
      errorText: this.errorText,
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (let i = 0; i < this.listeners.length; i++) {
      this.listeners[i](snap);
    }
  }

  setRepeatMode(mode: RepeatMode): void {
    this.repeatMode = mode;
  }

  setPlaybackRate(rate: number): void {
    this.playbackRate = rate;
    if (!this.avPlayer) {
      return;
    }
    let speed = media.PlaybackSpeed.SPEED_FORWARD_1_00_X;
    if (rate <= 0.8) {
      speed = media.PlaybackSpeed.SPEED_FORWARD_0_75_X;
    } else if (rate >= 1.9) {
      speed = media.PlaybackSpeed.SPEED_FORWARD_2_00_X;
    } else if (rate >= 1.45) {
      speed = media.PlaybackSpeed.SPEED_FORWARD_1_50_X;
    } else if (rate >= 1.2) {
      speed = media.PlaybackSpeed.SPEED_FORWARD_1_25_X;
    }
    try {
      this.avPlayer.setSpeed(speed);
    } catch {
      // Ignore speed change error in non-playing state
    }
  }

  private async ensurePlayer(): Promise<media.AVPlayer> {
    if (this.avPlayer) {
      return this.avPlayer;
    }
    const player = await media.createAVPlayer();
    player.on('stateChange', (state: string) => {
      if (state === 'initialized') {
        void player.prepare();
      } else if (state === 'prepared') {
        this.durationMs = player.duration > 0 ? player.duration : (this.currentTrack?.durationMs ?? 0);
        this.isLoading = false;
        void player.play();
        if (this.currentTrack?.pluginId === 'builtin_podcast' && this.playbackRate !== 1.0) {
          this.setPlaybackRate(this.playbackRate);
        }
        this.emit();
      } else if (state === 'playing') {
        this.isPlaying = true;
        this.isLoading = false;
        void this.startContinuousAudioTask();
        void this.syncAVSessionState(true);
        this.emit();
      } else if (state === 'paused') {
        this.isPlaying = false;
        void this.syncAVSessionState(false);
        this.emit();
      } else if (state === 'completed') {
        this.isPlaying = false;
        this.emit();
        void this.handleTrackCompleted();
      } else if (state === 'error') {
        this.isPlaying = false;
        this.isLoading = false;
        this.errorText = '音频流播放失败，请尝试切换音源';
        this.emit();
      }
    });

    player.on('timeUpdate', (time: number) => {
      this.positionMs = time;
      this.emit();
    });

    player.on('error', () => {
      this.isPlaying = false;
      this.isLoading = false;
      this.errorText = '音频流加载异常';
      this.emit();
    });

    this.avPlayer = player;
    await this.ensureAVSession();
    return player;
  }

  private async ensureAVSession(): Promise<void> {
    if (this.session || !this.context) {
      return;
    }
    try {
      const s = await avSession.createAVSession(this.context, 'OnkyoUnit01Audio', 'audio');
      s.on('play', () => {
        void this.togglePlayPause(true);
      });
      s.on('pause', () => {
        void this.togglePlayPause(false);
      });
      s.on('playNext', () => {
        void this.playNext();
      });
      s.on('playPrevious', () => {
        void this.playPrevious();
      });
      await s.activate();
      this.session = s;
    } catch {
      // Continue without AVSession on emulator
    }
  }

  private async syncAVSessionMetadata(track: TrackItem): Promise<void> {
    if (!this.session) {
      return;
    }
    try {
      const metadata: avSession.AVMetadata = {
        assetId: track.id,
        title: track.title,
        artist: track.artist,
        mediaImage: track.coverUrl || undefined,
        duration: track.durationMs > 0 ? track.durationMs : undefined,
      };
      await this.session.setAVMetadata(metadata);
    } catch {
      // Ignore metadata error
    }
  }

  private async syncAVSessionState(playing: boolean): Promise<void> {
    if (!this.session) {
      return;
    }
    try {
      const state: avSession.AVPlaybackState = {
        state: playing
          ? avSession.PlaybackState.PLAYBACK_STATE_PLAY
          : avSession.PlaybackState.PLAYBACK_STATE_PAUSE,
        position: {
          elapsedTime: this.positionMs,
          updateTime: Date.now(),
        },
      };
      await this.session.setAVPlaybackState(state);
    } catch {
      // Ignore
    }
  }

  private async startContinuousAudioTask(): Promise<void> {
    if (this.bgRunning || !this.context) {
      return;
    }
    try {
      const wantAgentInfo: wantAgent.WantAgentInfo = {
        wants: [
          {
            bundleName: this.context.abilityInfo.bundleName,
            abilityName: this.context.abilityInfo.name,
          },
        ],
        actionType: wantAgent.OperationType.START_ABILITY,
        requestCode: 0,
        wantAgentFlags: [wantAgent.WantAgentFlags.UPDATE_PRESENT_FLAG],
      };
      const agent = await wantAgent.getWantAgent(wantAgentInfo);
      await backgroundTaskManager.startBackgroundRunning(
        this.context,
        backgroundTaskManager.BackgroundMode.AUDIO_PLAYBACK,
        agent
      );
      this.bgRunning = true;
    } catch {
      // Ignore if background mode unavailable
    }
  }

  private lastSettings: AppSettings | null = null;

  async playTrack(
    track: TrackItem,
    settings: AppSettings,
    queueList?: TrackItem[]
  ): Promise<void> {
    this.lastSettings = settings;
    this.repeatMode = settings.repeatMode;
    this.playbackRate = settings.playbackRate;

    if (queueList && queueList.length > 0) {
      this.queue = queueList.slice();
      this.queueIndex = this.queue.findIndex((t) => t.id === track.id);
      if (this.queueIndex < 0) {
        this.queue.unshift(track);
        this.queueIndex = 0;
      }
    } else if (this.queue.length === 0) {
      this.queue = [track];
      this.queueIndex = 0;
    }

    this.currentTrack = track;
    this.isLoading = true;
    this.positionMs = 0;
    this.durationMs = track.durationMs;
    this.lyrics = [];
    this.errorText = '';
    this.emit();

    try {
      const player = await this.ensurePlayer();
      const audioUrl = await resolveMscdAudioUrl(track, settings);
      await player.reset();
      player.url = audioUrl;
      void this.syncAVSessionMetadata(track);

      if (track.pluginId !== 'builtin_podcast') {
        void fetchTrackLyrics(track, settings).then((lrc) => {
          if (this.currentTrack?.id === track.id) {
            this.lyrics = lrc;
            this.emit();
          }
        });
      }
    } catch {
      this.isLoading = false;
      this.errorText = `无法解析《${track.title}》的音频流`;
      this.emit();
    }
  }

  async togglePlayPause(forcePlay?: boolean): Promise<void> {
    if (!this.avPlayer) {
      return;
    }
    const targetPlay = forcePlay !== undefined ? forcePlay : !this.isPlaying;
    try {
      if (targetPlay) {
        await this.avPlayer.play();
      } else {
        await this.avPlayer.pause();
      }
    } catch {
      // Ignore state race
    }
  }

  seekToMs(ms: number): void {
    if (!this.avPlayer) {
      return;
    }
    const clamped = Math.max(0, Math.min(ms, this.durationMs || ms));
    try {
      this.avPlayer.seek(clamped);
      this.positionMs = clamped;
      this.emit();
    } catch {
      // Ignore
    }
  }

  private async handleTrackCompleted(): Promise<void> {
    if (!this.lastSettings || !this.currentTrack) {
      return;
    }
    if (this.repeatMode === 'track') {
      await this.playTrack(this.currentTrack, this.lastSettings);
      return;
    }
    await this.playNext();
  }

  async playNext(): Promise<void> {
    if (this.queue.length === 0 || !this.lastSettings) {
      return;
    }
    let nextIdx = (this.queueIndex + 1) % this.queue.length;
    if (this.repeatMode === 'shuffle' && this.queue.length > 1) {
      let candidate = Math.floor(Math.random() * this.queue.length);
      if (candidate === this.queueIndex) {
        candidate = (candidate + 1) % this.queue.length;
      }
      nextIdx = candidate;
    }
    this.queueIndex = nextIdx;
    await this.playTrack(this.queue[nextIdx], this.lastSettings);
  }

  async playPrevious(): Promise<void> {
    if (this.queue.length === 0 || !this.lastSettings) {
      return;
    }
    const prevIdx = (this.queueIndex - 1 + this.queue.length) % this.queue.length;
    this.queueIndex = prevIdx;
    await this.playTrack(this.queue[prevIdx], this.lastSettings);
  }

  async release(): Promise<void> {
    try {
      if (this.bgRunning && this.context) {
        await backgroundTaskManager.stopBackgroundRunning(this.context);
        this.bgRunning = false;
      }
      if (this.session) {
        await this.session.destroy();
        this.session = null;
      }
      if (this.avPlayer) {
        await this.avPlayer.release();
        this.avPlayer = null;
      }
    } catch {
      // Ignore cleanup errors
    }
  }
}
