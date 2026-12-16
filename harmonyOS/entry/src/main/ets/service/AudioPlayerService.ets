import { media } from '@kit.MediaKit';
import { avSession } from '@kit.AVSessionKit';
import { backgroundTaskManager } from '@kit.BackgroundTasksKit';
import { common, wantAgent } from '@kit.AbilityKit';
import { BusinessError } from '@ohos.base';
import {
  AppSettings,
  LyricLine,
  RepeatMode,
  TrackItem,
} from '../model/Types';
import { fetchTrackLyrics, resolveMscdAudioCandidates } from './MscdService';
import { PluginManager } from './plugins/PluginManager';
import { CacheService } from './CacheService';
import { StorageService } from '../store/StorageService';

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
  // timeUpdate 回调频率高，进度上报节流到约 200ms，避免播放页/歌词/黑胶被高频重建拖卡
  private lastPositionEmitMs: number = 0;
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
  // 本轮候选失败原因统计：区分“明确试听/时长截断”与“网络/解码/链接失效”
  private trialSkippedCount: number = 0;
  private lxFallbackTried: boolean = false;
  private playErrorCount: number = 0;
  private lastPlayError: string = '';
  // 当前曲目是否已收藏：切歌时从存储读取一次，供 AVSession 收藏按钮状态使用，避免高频读盘。
  private currentFavorite: boolean = false;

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

        // 试听/截断兜底：真实时长不足搜索时长 35% 才判定为片段（真试听通常仅占 10%~25%）。
        // 阈值放宽，避免元数据偏差或 prepared 早期时长不准而误杀正常歌曲。
        if (metaDuration > 0 && realDuration > 0 && realDuration < metaDuration * 0.35) {
          this.trialSkippedCount++;
          console.info(`[Audio] trial skipped real=${realDuration} meta=${metaDuration} ratio=${(realDuration / metaDuration).toFixed(2)} idx=${this.candidateIndex}`);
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
      const now = Date.now();
      if (now - this.lastPositionEmitMs >= 200) {
        this.lastPositionEmitMs = now;
        this.emit();
      }
    });

    player.on('error', (err: BusinessError) => {
      this.handleCandidateError(player, err);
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
      // 车机/蓝牙播控：进度拖动、循环模式、收藏、按 assetId 点歌。
      s.on('seek', (time: number) => {
        this.seekToMs(time);
      });
      s.on('setLoopMode', (mode: avSession.LoopMode) => {
        this.applyLoopMode(mode);
      });
      s.on('toggleFavorite', (assetId: string) => {
        void this.toggleFavoriteFromSession(assetId);
      });
      s.on('playFromAssetId', (assetId: number) => {
        void this.playAssetId(String(assetId));
      });
      s.on('playWithAssetId', (assetId: string) => {
        void this.playAssetId(assetId);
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
      // 上一首/下一首 id，供车机播控中心与历史歌单切换。
      if (this.queueIndex > 0 && this.queue[this.queueIndex - 1]) {
        metadata.previousAssetId = this.queue[this.queueIndex - 1].id;
      }
      if (this.queueIndex >= 0 && this.queueIndex < this.queue.length - 1
        && this.queue[this.queueIndex + 1]) {
        metadata.nextAssetId = this.queue[this.queueIndex + 1].id;
      }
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
        loopMode: this.toAvLoopMode(this.repeatMode),
        isFavorite: this.currentFavorite,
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
    // 只有“全部候选都因试听/时长截断被跳过、且没有任何播放错误”时，才判定为真版权试听；
    // 若存在网络/解码/链接失效等错误，应提示音源或网络异常，避免把临时故障误报成无版权。
    const onlyTrial = this.playErrorCount === 0 && this.trialSkippedCount > 0;
    console.info(`[Audio] all candidates exhausted trial=${this.trialSkippedCount} playError=${this.playErrorCount} lastErr=${this.lastPlayError}`);
    this.isPlaying = false;
    this.isLoading = false;
    if (onlyTrial) {
      this.errorText =
        '该歌曲为版权曲目，当前音源仅提供试听片段，已尝试全部可用音源；可在设置中更换音源后端';
    } else {
      this.errorText =
        '音源暂时无法播放（网络异常、播放链接失效或音源接口故障），请稍后重试，或在设置中更换音源后端';
    }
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
    // MSCD 在线候选全部失败（试听截断/链接失效/网络错误）后，懒加载 LX 脚本音源兜底一次。
    if (!this.lxFallbackTried && this.currentTrack && this.lastSettings &&
      this.canUseLxFallback(this.currentTrack)) {
      this.lxFallbackTried = true;
      void this.tryLxFallback(player, token);
      return;
    }
    this.failAllCandidates();
  }

  private canUseLxFallback(track: TrackItem): boolean {
    const pid: string = track.pluginId;
    // 仅对 MSCD/网易来源（或无来源标记）做 LX 兜底；LX 自身与海外源不重复串行。
    return pid === 'builtin_mscd' || pid.length === 0;
  }

  // MSCD 候选耗尽后，按优先级串行尝试启用的 LX/自定义脚本取流。
  private async tryLxFallback(player: media.AVPlayer, token: number): Promise<void> {
    const track = this.currentTrack;
    const settings = this.lastSettings;
    if (!track || !settings) {
      this.failAllCandidates();
      return;
    }
    this.isLoading = true;
    this.errorText = '';
    this.emit();
    try {
      const url: string | null = await PluginManager.getInstance().resolveLxFallback(track, settings);
      if (token !== this.playToken) {
        return;
      }
      if (!url) {
        this.failAllCandidates();
        return;
      }
      await player.reset();
      if (token !== this.playToken) {
        return;
      }
      this.closeActiveFd();
      this.candidates = [{ url, fd: -1, size: 0 }];
      this.candidateIndex = 0;
      this.errorHandledKey = -1;
      this.trialSkippedCount = 0;
      this.playErrorCount = 0;
      await this.loadCandidate(player, token);
    } catch {
      if (token === this.playToken) {
        this.failAllCandidates();
      }
    }
  }

  // 在线候选：直链音源（Jamendo 等）直接使用；需二次解析的源（Internet Archive）走插件管理器；
  // MSCD 走多候选（试听过滤/Metin 302）逻辑。
  private async buildOnlineCandidates(track: TrackItem, settings: AppSettings): Promise<AudioCandidate[]> {
    if (track.audioUrl && /^https?:\/\//i.test(track.audioUrl) && track.pluginId !== 'builtin_mscd') {
      return [{ url: track.audioUrl, fd: -1, size: 0 }];
    }
    if (track.pluginId !== 'builtin_mscd') {
      const resolved = await PluginManager.getInstance().resolvePlayUrl(track, settings);
      if (resolved) {
        return [{ url: resolved, fd: -1, size: 0 }];
      }
      return [];
    }
    const urls = await resolveMscdAudioCandidates(track, settings);
    return urls.map((u: string): AudioCandidate => {
      return { url: u, fd: -1, size: 0 };
    });
  }

  private async fallbackToOnline(player: media.AVPlayer, token: number): Promise<void> {
    const track = this.currentTrack;
    const settings = this.lastSettings;
    if (!track || !settings) {
      this.failAllCandidates();
      return;
    }
    try {
      const online = await this.buildOnlineCandidates(track, settings);
      if (token !== this.playToken) {
        return;
      }
      if (online.length === 0) {
        this.failAllCandidates();
        return;
      }
      await player.reset();
      if (token !== this.playToken) {
        return;
      }
      this.closeActiveFd();
      this.candidates = online;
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

  private handleCandidateError(player: media.AVPlayer, err?: BusinessError): void {
    // stateChange('error') 与 player.on('error') 可能同时触发，按 令牌+候选下标 去重
    const key = this.playToken * 100000 + this.candidateIndex;
    if (this.errorHandledKey === key) {
      return;
    }
    this.errorHandledKey = key;
    this.playErrorCount++;
    const code = err && err.code !== undefined ? err.code : -1;
    const message = err && err.message ? err.message : '';
    this.lastPlayError = `code=${code} ${message}`;
    console.error(`[Audio] candidate error idx=${this.candidateIndex} code=${code} msg=${message}`);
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
    this.currentFavorite = this.computeFavorite(track);
    this.isLoading = true;
    this.positionMs = 0;
    this.durationMs = track.durationMs;
    this.lyrics = [];
    this.errorText = '';
    this.candidates = [];
    this.candidateIndex = 0;
    this.errorHandledKey = -1;
    this.localFallbackPending = false;
    this.trialSkippedCount = 0;
    this.playErrorCount = 0;
    this.lxFallbackTried = false;
    this.lastPlayError = '';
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
        candidates = await this.buildOnlineCandidates(track, settings);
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

  private toAvLoopMode(mode: RepeatMode): avSession.LoopMode {
    if (mode === 'track') {
      return avSession.LoopMode.LOOP_MODE_SINGLE;
    }
    if (mode === 'shuffle') {
      return avSession.LoopMode.LOOP_MODE_SHUFFLE;
    }
    return avSession.LoopMode.LOOP_MODE_LIST;
  }

  private computeFavorite(track: TrackItem): boolean {
    try {
      const favorites = StorageService.getInstance().loadFavorites();
      for (let i = 0; i < favorites.length; i++) {
        if (favorites[i].id === track.id) {
          return true;
        }
      }
    } catch {
      // 存储不可用时按未收藏处理
    }
    return false;
  }

  // 车机/蓝牙切换循环模式：同步内部状态、持久化设置并回传 AVSession。
  private applyLoopMode(mode: avSession.LoopMode): void {
    let next: RepeatMode = 'queue';
    if (mode === avSession.LoopMode.LOOP_MODE_SINGLE) {
      next = 'track';
    } else if (mode === avSession.LoopMode.LOOP_MODE_SHUFFLE) {
      next = 'shuffle';
    }
    this.setRepeatMode(next);
    if (this.lastSettings) {
      this.lastSettings.repeatMode = next;
      try {
        StorageService.getInstance().saveSettings(this.lastSettings);
      } catch {
        // 持久化失败不影响本次播放
      }
    }
    void this.syncAVSessionState(this.isPlaying);
    this.emit();
  }

  // 车机收藏按钮：toggleFavorite 回调只给 assetId，收藏状态由应用维护并通过 isFavorite 回传。
  private async toggleFavoriteFromSession(assetId: string): Promise<void> {
    let target = this.currentTrack;
    if (assetId && target && assetId !== target.id) {
      for (let i = 0; i < this.queue.length; i++) {
        if (this.queue[i].id === assetId) {
          target = this.queue[i];
          break;
        }
      }
    }
    if (!target) {
      return;
    }
    const current: TrackItem = target;
    const favorites = StorageService.getInstance().loadFavorites();
    const exists = favorites.some((f: TrackItem) => f.id === current.id);
    const next = exists
      ? favorites.filter((f: TrackItem) => f.id !== current.id)
      : [current].concat(favorites);
    try {
      StorageService.getInstance().saveFavorites(next);
    } catch {
      // ignore
    }
    this.currentFavorite = !exists;
    await this.syncAVSessionState(this.isPlaying);
    this.emit();
  }

  // 车机点歌（playFromAssetId/playWithAssetId）：在当前队列内定位并播放。
  private async playAssetId(assetId: string): Promise<void> {
    if (!assetId || !this.lastSettings) {
      return;
    }
    for (let i = 0; i < this.queue.length; i++) {
      if (this.queue[i].id === assetId) {
        await this.playTrack(this.queue[i], this.lastSettings, this.queue);
        return;
      }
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
