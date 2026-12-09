import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { State, usePlaybackState, useProgress } from 'react-native-track-player';
import { useAppStore } from '@/store/useAppStore';
import { AKColors, AKFonts } from '@/theme/tokens';
import { HomeScreen } from '@/screens/HomeScreen';
import { SearchScreen } from '@/screens/SearchScreen';
import { LibraryScreen } from '@/screens/LibraryScreen';
import { SettingsScreen } from '@/screens/SettingsScreen';
import { PlaylistDetailScreen } from '@/screens/PlaylistDetailScreen';
import { ImportWizardScreen } from '@/screens/ImportWizardScreen';
import { MiniPlayerBar } from '@/components/MiniPlayerBar';
import { FullPlayerModal } from '@/components/FullPlayerModal';
import { FloatingMascotDock } from '@/mascot/FloatingMascotDock';
import { DesktopLyricsBridge } from '@/services/player/desktopLyrics';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

const PRTSTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: AKColors.bgDeep,
    card: AKColors.bgPanel,
    text: AKColors.textPrimary,
    border: AKColors.border,
    primary: AKColors.cyan,
  },
};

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

function MainTabs({ onTabChange }: { onTabChange: (name: string) => void }) {
  return (
    <View style={{ flex: 1 }}>
      <Tab.Navigator
        screenListeners={{
          state: (e) => {
            const state = e.data.state;
            const active = state?.routes[state.index]?.name;
            if (active) onTabChange(active);
          },
        }}
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarStyle: {
            backgroundColor: AKColors.bgPanel,
            borderTopColor: AKColors.borderStrong,
            borderTopWidth: 1,
            height: 60,
            paddingBottom: 6,
          },
          tabBarActiveTintColor: AKColors.yellow,
          tabBarInactiveTintColor: AKColors.textMuted,
          tabBarLabelStyle: {
            fontFamily: AKFonts.mono,
            fontSize: 10,
            fontWeight: '700',
          },
          tabBarIcon: ({ color, size }) => {
            const icons: Record<string, keyof typeof Ionicons.glyphMap> = {
              Home: 'radio',
              Search: 'search',
              Library: 'albums',
              Settings: 'options',
            };
            return (
              <Ionicons
                name={icons[route.name] ?? 'musical-notes'}
                size={size - 2}
                color={color}
              />
            );
          },
        })}
      >
        <Tab.Screen name="Home" component={HomeScreen} options={{ title: '首页' }} />
        <Tab.Screen name="Search" component={SearchScreen} options={{ title: '搜索' }} />
        <Tab.Screen name="Library" component={LibraryScreen} options={{ title: '歌单' }} />
        <Tab.Screen name="Settings" component={SettingsScreen} options={{ title: '设置' }} />
      </Tab.Navigator>
      <MiniPlayerBar />
    </View>
  );
}

export default function App() {
  const ready = useAppStore((s) => s.ready);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const settings = useAppStore((s) => s.settings);
  const mascot = useAppStore((s) => s.mascot);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const triggerMascot = useAppStore((s) => s.triggerMascot);

  const [activeTab, setActiveTab] = useState('Home');

  useEffect(() => {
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

  if (!ready) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.splash} edges={['top', 'bottom', 'left', 'right']}>
          <StatusBar style="light" />
          <ActivityIndicator color={AKColors.cyan} size="large" />
          <Text style={styles.splashText}>正在初始化音频终端...</Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
          <StatusBar style="light" />
          <PlaybackProgressBridge />
          <NavigationContainer theme={PRTSTheme}>
            <Stack.Navigator
              screenOptions={{
                headerStyle: { backgroundColor: AKColors.bgPanel },
                headerTintColor: AKColors.textPrimary,
                headerTitleStyle: { fontFamily: AKFonts.mono, fontSize: 14 },
              }}
            >
              <Stack.Screen name="MainTabs" options={{ headerShown: false }}>
                {() => <MainTabs onTabChange={setActiveTab} />}
              </Stack.Screen>
              <Stack.Screen
                name="PlaylistDetail"
                component={PlaylistDetailScreen}
                options={{ title: '歌单详情' }}
              />
              <Stack.Screen
                name="ImportWizard"
                component={ImportWizardScreen}
                options={{ title: '歌单导入' }}
              />
            </Stack.Navigator>
          </NavigationContainer>

          {/* Edge-docked floating mascot on non-Home tabs */}
          <FloatingMascotDock
            visible={settings.mascotVisible && activeTab !== 'Home'}
            sprite={mascot.sprite}
            dialogue={mascot.dialogue}
            dockSide={settings.mascotDockSide}
            onChangeDockSide={(side) => updateSettings({ mascotDockSide: side })}
            onTap={() => triggerMascot('touch_poke')}
          />

          <FullPlayerModal />
        </SafeAreaView>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: AKColors.bgDeep,
  },
  splash: {
    flex: 1,
    backgroundColor: AKColors.bgDeep,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  splashText: {
    fontFamily: AKFonts.mono,
    fontSize: 11,
    color: AKColors.cyanBright,
    letterSpacing: 1.5,
  },
});
