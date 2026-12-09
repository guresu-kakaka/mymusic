import { registerRootComponent } from 'expo';
import TrackPlayer from 'react-native-track-player';
import App from './App';
import { PlaybackService } from './src/services/player/playbackService';

TrackPlayer.registerPlaybackService(() => PlaybackService);
registerRootComponent(App);
