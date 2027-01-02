import TrackPlayer, { Event } from 'react-native-track-player';
import { useAppStore } from '@/store/useAppStore';

/**
 * Headless playback service required by react-native-track-player for
 * Android foreground notification controls, automatic next-track switching
 * (sequential / true-random), and background desktop lyrics sync.
 */
export async function PlaybackService(): Promise<void> {
  TrackPlayer.addEventListener(Event.RemotePlay, () => {
    void TrackPlayer.play();
  });

  TrackPlayer.addEventListener(Event.RemotePause, () => {
    void TrackPlayer.pause();
  });

  TrackPlayer.addEventListener(Event.RemoteStop, () => {
    void TrackPlayer.stop();
  });

  TrackPlayer.addEventListener(Event.RemoteNext, () => {
    void useAppStore.getState().playNext(true);
  });

  TrackPlayer.addEventListener(Event.RemotePrevious, () => {
    void useAppStore.getState().playPrevious();
  });

  TrackPlayer.addEventListener(Event.RemoteSeek, (event) => {
    void useAppStore.getState().seekToMs(Math.round(event.position * 1000));
  });

  TrackPlayer.addEventListener(Event.PlaybackQueueEnded, (event) => {
    // Only auto-advance when a real track finished playing
    if (event.position > 0) {
      const state = useAppStore.getState();
      if (state.settings.repeatMode !== 'track' && state.queue.length > 0) {
        void state.playNext(false);
      }
    }
  });

  TrackPlayer.addEventListener(Event.PlaybackProgressUpdated, (event) => {
    const state = useAppStore.getState();
    state.syncPlaybackProgress(
      Math.round(event.position * 1000),
      Math.round(event.duration * 1000),
      true
    );
  });

  TrackPlayer.addEventListener(Event.PlaybackError, (event) => {
    const state = useAppStore.getState();
    void state.handlePlaybackError(event?.message || event?.code || 'playback_error');
  });

  TrackPlayer.addEventListener(Event.RemoteDuck, async (event) => {
    if (event.paused || event.permanent) {
      await TrackPlayer.pause();
    } else {
      await TrackPlayer.play();
    }
  });
}
