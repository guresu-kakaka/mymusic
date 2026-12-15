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
import { fetchTrackLyrics, resolveMscdAudioCandidates } from './MscdService';
import { CacheService } from './CacheService';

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

// 单个播放候选：在线音源用 url；本地缓存用 fd（AVPlayer 不接受 file://）。
interface AudioCandidate {
  url: string;
  fd: number;
  size: number;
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
  // 随机播放的上一首回退栈（对齐安卓 shuffleHistory）
  private shuffleHistory: number[] = [];

  // 多音源候选与切歌令牌：试听/失败时自动切换，过期异步回调不影响新曲目
  private candidates: AudioCandidate[] = [];
  private candidateIndex: number = 0;
  private playToken: number = 0;
  private errorHandledKey: number = -1;
  // 当前 AVPlayer 占用的本地缓存 fd，切歌/释放时关闭，避免句柄泄漏
  private activeFd: number = -1;
  // 本地缓存候选失败后，是否允许回退到在线音源重试一次
  private localFallbackPending: boolean = false;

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
        const realDuration = player.duration > 0 ? player.duration : 0;
        const metaDuration = this.currentTrack?.durationMs ?? 0;
        this.durationMs = realDuration > 0 ? realDuration : metaDuration;

        // 试听/截断兜底：真实时长不足搜索时长 60%，判定为版权片段，切换下一候选
        if (metaDuration > 0 && realDuration > 0 && realDuration < metaDuration * 0.6) {
          console.info(`[Audio] trial skipped real=${realDuration} meta=${metaDuration} idx=${this.candidateIndex}`);
          this.isLoading = true;
          this.emit();
          this.advanceCandidate(player);
          return;
        }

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
        this.handleCandidateError(player);
      }
    });

    player.on('timeUpdate', (time: number) => {
      this.positionMs = time;
      this.emit();
    });

    player.on('error', () => {
      this.handleCandidateError(player);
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

  private closeActiveFd(): void {
    if (this.activeFd >= 0) {
      CacheService.getInstance().closeCachedFd(this.activeFd);
      this.activeFd = -1;
    }
  }

  private failAllCandidates(): void {
    console.info('[Audio] all candidates exhausted (copyright trial)');
    this.isPlaying = false;
    this.isLoading = false;
    this.errorText =
      '该歌曲为版权曲目，当前音源仅提供试听片段，已尝试全部可用音源；可在设置中更换音源后端';
    this.emit();
  }

  private advanceCandidate(player: media.AVPlayer): void {
    this.candidateIndex += 1;
    const token = this.playToken;
    if (this.candidateIndex < this.candidates.length) {
      void this.loadCandidate(player, token);
      return;
    }
    // 本地缓存候选播放失败（文件损坏/解码失败）时，回退在线音源解析一次。
    if (this.localFallbackPending && this.currentTrack && this.lastSettings) {
      this.localFallbackPending = false;
      void this.fallbackToOnline(player, token);
      return;
    }
    this.failAllCandidates();
  }

  private async fallbackToOnline(player: media.AVPlayer, token: number): Promise<void> {
    const track = this.currentTrack;
    const settings = this.lastSettings;
    if (!track || !settings) {
      this.failAllCandidates();
      return;
    }
    try {
      const urls = await resolveMscdAudioCandidates(track, settings);
      if (token !== this.playToken) {
        return;
      }
      if (urls.length === 0) {
        this.failAllCandidates();
        return;
      }
      await player.reset();
      if (token !== this.playToken) {
        return;
      }
      this.closeActiveFd();
      this.candidates = urls.map((u: string): AudioCandidate => {
        return { url: u, fd: -1, size: 0 };
      });
      this.candidateIndex = 0;
      // 重置错误去重键，否则在线候选的首个错误会被当作重复事件忽略。
      this.errorHandledKey = -1;
      await this.loadCandidate(player, token);
    } catch {
      if (token === this.playToken) {
        this.failAllCandidates();
      }
    }
  }

  private handleCandidateError(player: media.AVPlayer): void {
    // stateChange('error') 与 player.on('error') 可能同时触发，按 令牌+候选下标 去重
    const key = this.playToken * 100000 + this.candidateIndex;
    if (this.errorHandledKey === key) {
      return;
    }
    this.errorHandledKey = key;
    this.isPlaying = false;
    this.advanceCandidate(player);
  }

  private async loadCandidate(player: media.AVPlayer, token: number): Promise<void> {
    if (token !== this.playToken || this.candidateIndex >= this.candidates.length) {
      return;
    }
    const cand = this.candidates[this.candidateIndex];
    try {
      await player.reset();
      if (token !== this.playToken) {
        return;
      }
      // reset 后旧 fd 已不再被播放器使用，可安全关闭。
      this.closeActiveFd();
      if (cand.fd >= 0) {
        player.fdSrc = { fd: cand.fd, offset: 0, length: cand.size };
        this.activeFd = cand.fd;
        console.info(`[Audio] candidate ${this.candidateIndex + 1}/${this.candidates.length} -> fd://${cand.fd} size=${cand.size}`);
      } else {
        console.info(`[Audio] candidate ${this.candidateIndex + 1}/${this.candidates.length} -> ${cand.url.substring(0, 90)}`);
        player.url = cand.url;
      }
    } catch {
      if (token === this.playToken) {
        this.advanceCandidate(player);
      }
    }
  }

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
      // 用户主动选择新队列时清空随机回退栈；自动切歌不传 queueList，保留历史。
      this.shuffleHistory = [];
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
    this.candidates = [];
    this.candidateIndex = 0;
    this.errorHandledKey = -1;
    this.localFallbackPending = false;
    const token = ++this.playToken;
    this.emit();

    try {
      const player = await this.ensurePlayer();
      if (token !== this.playToken) {
        return;
      }
      // 已离线缓存则用 fdSrc 直接播放本地文件，跳过在线解析；否则解析候选音源。
      const localFd = CacheService.getInstance().openCachedFd(track.id);
      let candidates: AudioCandidate[] = [];
      if (localFd) {
        candidates = [{ url: '', fd: localFd.fd, size: localFd.size }];
        this.localFallbackPending = true;
      } else {
        const urls = await resolveMscdAudioCandidates(track, settings);
        candidates = urls.map((u: string): AudioCandidate => {
          return { url: u, fd: -1, size: 0 };
        });
      }
      if (token !== this.playToken) {
        return;
      }
      this.candidates = candidates;
      if (candidates.length === 0) {
        this.closeActiveFd();
        this.isLoading = false;
        this.errorText = `无法解析《${track.title}》的音频流`;
        this.emit();
        return;
      }

      void this.syncAVSessionMetadata(track);
      await this.loadCandidate(player, token);

      if (track.pluginId !== 'builtin_podcast') {
        void fetchTrackLyrics(track, settings).then((lrc) => {
          if (this.currentTrack?.id === track.id && token === this.playToken) {
            this.lyrics = lrc;
            this.emit();
          }
        });
      }
    } catch {
      if (token !== this.playToken) {
        return;
      }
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
      this.shuffleHistory.push(this.queueIndex);
      if (this.shuffleHistory.length > 30) {
        this.shuffleHistory.shift();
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
    if (this.repeatMode === 'shuffle' && this.shuffleHistory.length > 0) {
      const popped = this.shuffleHistory.pop();
      if (popped !== undefined && popped >= 0 && popped < this.queue.length) {
        this.queueIndex = popped;
        await this.playTrack(this.queue[popped], this.lastSettings);
        return;
      }
    }
    const prevIdx = (this.queueIndex - 1 + this.queue.length) % this.queue.length;
    this.queueIndex = prevIdx;
    await this.playTrack(this.queue[prevIdx], this.lastSettings);
  }

  // 从队列移除指定位置；不打断当前播放，仅修正索引（对齐安卓 removeFromQueue）。
  removeFromQueue(index: number): void {
    if (index < 0 || index >= this.queue.length) {
      return;
    }
    this.queue.splice(index, 1);
    if (this.queue.length === 0) {
      this.queueIndex = -1;
    } else if (index < this.queueIndex) {
      this.queueIndex -= 1;
    } else if (index === this.queueIndex && this.queueIndex >= this.queue.length) {
      this.queueIndex = this.queue.length - 1;
    }
    this.emit();
  }

  // 排序：移动后按当前曲目 id 重新定位索引（对齐安卓 moveQueueItem）。
  moveQueueItem(from: number, to: number): void {
    if (from < 0 || to < 0 || from >= this.queue.length || to >= this.queue.length || from === to) {
      return;
    }
    const moved = this.queue[from];
    this.queue.splice(from, 1);
    this.queue.splice(to, 0, moved);
    const currentId = this.currentTrack?.id;
    const idx = this.queue.findIndex((t) => t.id === currentId);
    if (idx >= 0) {
      this.queueIndex = idx;
    }
    this.emit();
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
      this.closeActiveFd();
    } catch {
      // Ignore cleanup errors
    }
  }
}
