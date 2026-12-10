import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/theme/themes';
import { MiniPlayerBar } from './MiniPlayerBar';

export type RootTabKey = 'Home' | 'Mine';

interface PersistentBottomBarProps {
  activeRoute: string;
  onSelectTab: (tab: RootTabKey) => void;
}

/**
 * Always-present bottom dock matching Image 5's red box:
 * - Upper layer: persistent MiniPlayerBar (cover, title, heart, play/pause, queue drawer)
 * - Lower layer: clean 2-tab navigation bar (首页 / 我的)
 */
export const PersistentBottomBar: React.FC<PersistentBottomBarProps> = ({
  activeRoute,
  onSelectTab,
}) => {
  const theme = useTheme();
  const isMine =
    activeRoute === 'Mine' ||
    activeRoute === 'PlaylistDetail' ||
    activeRoute === 'ImportWizard' ||
    activeRoute === 'Settings';
  const isHome = !isMine;

  return (
    <View
      style={[
        styles.wrapper,
        {
          backgroundColor: theme.dockBg,
        },
      ]}
    >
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
