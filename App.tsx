import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Font from 'expo-font';
import {
  createNavigationContainerRef,
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { State, usePlaybackState, useProgress } from 'react-native-track-player';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/themes';
import { ThemedBackdrop } from '@/theme/ThemedBackdrop';
import { HomeScreen } from '@/screens/HomeScreen';
import { SearchScreen } from '@/screens/SearchScreen';
import { LibraryScreen } from '@/screens/LibraryScreen';
import { SettingsScreen } from '@/screens/SettingsScreen';
import { PlaylistDetailScreen } from '@/screens/PlaylistDetailScreen';
import { ImportWizardScreen } from '@/screens/ImportWizardScreen';
import {
  PersistentBottomBar,
  RootTabKey,
} from '@/components/PersistentBottomBar';
import { FullPlayerModal } from '@/components/FullPlayerModal';
import { PlayerQueueDrawer } from '@/components/PlayerQueueDrawer';
import { ThemePickerModal } from '@/components/ThemePickerModal';
import { AppUpdateModal } from '@/components/AppUpdateModal';
import { IS_TABLET_HD } from '@/config/appVariant';
import { TabletAppShell } from '@/tablet/TabletAppShell';
import { EvaBootSplash } from '@/components/EvaBootSplash';
import { DesktopLyricsBridge } from '@/services/player/desktopLyrics';

const Stack = createNativeStackNavigator();
const navigationRef = createNavigationContainerRef<any>();

function PlaybackProgressBridge() {
  const progress = useProgress(500);
  const playbackState = usePlaybackState();
  const syncPlaybackProgress = useAppStore((s) => s.syncPlaybackProgress);

  useEffect(() => {
    const playing = playbackState.state === State.Playing;
    syncPlaybackProgress(
      Math.round(progress.position * 1000),
      Math.round(progress.duration * 1000),
      playing
    );
  }, [progress.position, progress.duration, playbackState.state, syncPlaybackProgress]);

  return null;
}

export default function App() {
  const theme = useTheme();
  const ready = useAppStore((s) => s.ready);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const queueDrawerVisible = useAppStore((s) => s.queueDrawerVisible);
  const setQueueDrawerVisible = useAppStore((s) => s.setQueueDrawerVisible);
  const themePickerVisible = useAppStore((s) => s.themePickerVisible);
  const setThemePickerVisible = useAppStore((s) => s.setThemePickerVisible);
  const checkForAppUpdateDaily = useAppStore((s) => s.checkForAppUpdateDaily);

  const [activeRoute, setActiveRoute] = useState<string>('Home');
  const [bootSplashVisible, setBootSplashVisible] = useState(true);

  useEffect(() => {
    void Font.loadAsync({
      Saira: require('./assets/fonts/Saira.ttf'),
    }).catch(() => {});
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    const offClose = DesktopLyricsBridge.onClosed(() => {
      updateSettings({ desktopLyricsEnabled: false, desktopLyricsLocked: false });
    });
    const offLock = DesktopLyricsBridge.onLocked(() => {
      updateSettings({ desktopLyricsLocked: true });
    });
    return () => {
      offClose();
      offLock();
    };
  }, [updateSettings]);

  useEffect(() => {
    if (!ready || bootSplashVisible) return;
    void checkForAppUpdateDaily();
  }, [ready, bootSplashVisible, checkForAppUpdateDaily]);

  const navTheme = useMemo(() => {
    const base = theme.isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        background: theme.bgBase,
        card: theme.surface,
        text: theme.textPrimary,
        border: theme.border,
        primary: theme.primary,
      },
    };
  }, [theme]);

  const handleSelectTab = (tab: RootTabKey) => {
    if (!navigationRef.isReady()) return;
    if (activeRoute === tab) return;
    navigationRef.reset({
      index: 0,
      routes: [{ name: tab }],
    });
    setActiveRoute(tab);
  };

  const routeProgress = useSharedValue(1);
  const lastRootTabRef = useRef<RootTabKey | null>(null);

  // A cheap solid veil fades away on root-tab switches: no full-screen
  // transform or alpha on the navigation tree, so it stays on the compositor.
  useEffect(() => {
    const rootTab: RootTabKey | null =
      activeRoute === 'Home' ? 'Home' : activeRoute === 'Mine' ? 'Mine' : null;
    if (!rootTab || lastRootTabRef.current === rootTab) return;
    lastRootTabRef.current = rootTab;
    routeProgress.value = 0;
    routeProgress.value = withTiming(1, {
      duration: 240,
      easing: Easing.out(Easing.quad),
    });
  }, [activeRoute, routeProgress]);

  const veilStyle = useAnimatedStyle(() => ({
    opacity: (1 - routeProgress.value) * 0.94,
  }));

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SafeAreaView
          style={[styles.safe, { backgroundColor: bootSplashVisible ? '#121316' : theme.bgBase }]}
          edges={['top', 'bottom', 'left', 'right']}
        >
          <StatusBar style={bootSplashVisible ? 'light' : theme.statusBarStyle} />

          {ready ? (
            IS_TABLET_HD ? (
              <>
                <PlaybackProgressBridge />
                <TabletAppShell />
              </>
            ) : (
              <>
                <PlaybackProgressBridge />

              <View style={styles.contentArea}>
                <NavigationContainer
                  ref={navigationRef}
                  theme={navTheme}
                  onReady={() => {
                    const name = navigationRef.getCurrentRoute()?.name;
                    if (name) setActiveRoute(name);
                  }}
                  onStateChange={() => {
                    const name = navigationRef.getCurrentRoute()?.name;
                    if (name) setActiveRoute(name);
                  }}
                >
                  <Stack.Navigator
                    initialRouteName="Home"
                    screenOptions={{
                      headerStyle: { backgroundColor: theme.surface },
                      headerTintColor: theme.textPrimary,
                      headerShadowVisible: false,
                      headerTitleStyle: {
                        fontFamily: theme.fontHeading,
                        fontSize: 16,
                        fontWeight: '700',
                      },
                      animation: 'fade',
                    }}
                  >
                    <Stack.Screen
                      name="Home"
                      component={HomeScreen}
                      options={{ headerShown: false }}
                    />
                    <Stack.Screen
                      name="Mine"
                      component={LibraryScreen}
                      options={{ headerShown: false }}
                    />
                    <Stack.Screen
                      name="Search"
                      component={SearchScreen}
                      options={{ headerShown: false }}
                    />
                    <Stack.Screen
                      name="PlaylistDetail"
                      component={PlaylistDetailScreen}
                      options={{ title: '歌单详情' }}
                    />
                    <Stack.Screen
                      name="ImportWizard"
                      component={ImportWizardScreen}
                      options={{ title: '导入歌单' }}
                    />
                    <Stack.Screen
                      name="Settings"
                      component={SettingsScreen}
                      options={{ title: '设置与风格' }}
                    />
                  </Stack.Navigator>
                </NavigationContainer>

                <Animated.View
                  pointerEvents="none"
                  style={[
                    StyleSheet.absoluteFill,
                    { backgroundColor: theme.bgBase },
                    veilStyle,
                  ]}
                />
              </View>

              {/* Always-present bottom dock across all screens */}
              <PersistentBottomBar
                activeRoute={activeRoute}
                onSelectTab={handleSelectTab}
              />

              {/* Fullscreen Vinyl Player Modal */}
              <FullPlayerModal />

              {/* Global Queue Drawer opened from MiniPlayerBar */}
              <Modal
                visible={queueDrawerVisible}
                transparent
                animationType="none"
                onRequestClose={() => setQueueDrawerVisible(false)}
              >
                <PlayerQueueDrawer
                  visible={queueDrawerVisible}
                  onClose={() => setQueueDrawerVisible(false)}
                />
              </Modal>

              {/* Theme Style Switcher Modal */}
              <ThemePickerModal
                visible={themePickerVisible}
                onClose={() => setThemePickerVisible(false)}
              />

              {/* Global In-App Update Modal */}
              <AppUpdateModal />
            </>
            )
          ) : null}

          {/* Single-instance EVA-01 Boot Splash (no flicker across bootstrap ready) */}
          {bootSplashVisible ? (
            <EvaBootSplash
              appReady={ready}
              onFinished={() => setBootSplashVisible(false)}
            />
          ) : null}
        </SafeAreaView>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  contentArea: {
    flex: 1,
  },
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  splashTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginTop: 4,
  },
  splashText: {
    fontSize: 13,
  },
});
