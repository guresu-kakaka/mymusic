import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { getGlassPalette, isEndfieldTheme, useTheme } from '@/theme/themes';
import { MiniPlayerBar } from './MiniPlayerBar';

export type RootTabKey = 'Home' | 'Mine';

interface PersistentBottomBarProps {
  activeRoute: string;
  onSelectTab: (tab: RootTabKey) => void;
}

/**
 * Clean, zero-animation persistent bottom dock:
 * - Glass mode ON (default): two stacked floating frosted-glass capsules over a soft theme edge fade
 * - Glass mode OFF: flush solid bottom bar matching the original layout
 */
export const PersistentBottomBar: React.FC<PersistentBottomBarProps> = ({
  activeRoute,
  onSelectTab,
}) => {
  const theme = useTheme();
  const endfield = isEndfieldTheme(theme);
  const glassEnabled = useAppStore((s) => s.settings.glassEffectEnabled);
  const glassTransparency = useAppStore(
    (s) => s.settings.glassTransparency ?? 62
  );
  const glass = getGlassPalette(theme, glassTransparency);

  const isMine =
    activeRoute === 'Mine' ||
    activeRoute === 'PlaylistDetail' ||
    activeRoute === 'ImportWizard' ||
    activeRoute === 'Settings';
  const isHome = !isMine;

  const renderTabItems = () => (
    <>
      <Pressable
        style={styles.tabItem}
        onPress={() => onSelectTab('Home')}
        hitSlop={6}
      >
        <Ionicons
          name={isHome ? 'home' : 'home-outline'}
          size={22}
          color={isHome ? theme.dockActive : theme.dockInactive}
        />
        <Text
          style={[
            styles.tabLabel,
            {
              color: isHome ? theme.dockActive : theme.dockInactive,
              fontWeight: isHome ? '800' : '600',
            },
          ]}
        >
          首页
        </Text>
      </Pressable>

      <Pressable
        style={styles.tabItem}
        onPress={() => onSelectTab('Mine')}
        hitSlop={6}
      >
        <Ionicons
          name={isMine ? 'person' : 'person-outline'}
          size={22}
          color={isMine ? theme.dockActive : theme.dockInactive}
        />
        <Text
          style={[
            styles.tabLabel,
            {
              color: isMine ? theme.dockActive : theme.dockInactive,
              fontWeight: isMine ? '800' : '600',
            },
          ]}
        >
          我的
        </Text>
      </Pressable>
    </>
  );

  if (glassEnabled) {
    const dockRadius = endfield ? 6 : 28;
    return (
      <View pointerEvents="box-none" style={styles.floatingRoot}>
        <LinearGradient
          pointerEvents="none"
          colors={glass.bottomFade}
          locations={glass.bottomFadeLocations}
          style={styles.bottomFeather}
        />

        <MiniPlayerBar floatingGlass />

        <View
          style={[
            styles.glassDockCapsule,
            {
              borderRadius: dockRadius,
              borderColor: glass.capsuleBorder,
            },
          ]}
        >
          <BlurView
            intensity={glass.intensity}
            tint={glass.blurTint}
            experimentalBlurMethod="dimezisBlurView"
            style={StyleSheet.absoluteFill}
          />
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: glass.capsuleBg },
            ]}
          />
          <LinearGradient
            pointerEvents="none"
            colors={glass.capsuleSheen}
            style={StyleSheet.absoluteFill}
          />
          <View
            pointerEvents="none"
            style={[
              styles.specularLine,
              { backgroundColor: glass.specularTop },
            ]}
          />
          <View style={styles.glassTabRow}>{renderTabItems()}</View>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.wrapper, { backgroundColor: theme.dockBg }]}>
      <MiniPlayerBar />

      <View
        style={[
          styles.tabBar,
          {
            backgroundColor: theme.dockBg,
            borderTopColor: theme.isDark
              ? 'rgba(255,255,255,0.05)'
              : 'rgba(125, 92, 246, 0.06)',
          },
        ]}
      >
        {renderTabItems()}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
  },
  tabBar: {
    flexDirection: 'row',
    height: 54,
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingBottom: 2,
  },
  floatingRoot: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingBottom: 10,
    gap: 8,
    zIndex: 30,
  },
  bottomFeather: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 158,
  },
  glassDockCapsule: {
    marginHorizontal: 14,
    height: 56,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 6,
  },
  specularLine: {
    position: 'absolute',
    top: 0,
    left: 18,
    right: 18,
    height: StyleSheet.hairlineWidth,
  },
  glassTabRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    height: '100%',
  },
  tabLabel: {
    fontSize: 11,
  },
});
