import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '@/theme/themes';
import { MiniPlayerBar } from './MiniPlayerBar';
import { LiquidBottomTabItem, LiquidBottomTabs } from './LiquidBottomTabs';

export type RootTabKey = 'Home' | 'Mine';

const ROOT_TABS: Array<LiquidBottomTabItem<RootTabKey>> = [
  {
    key: 'Home',
    label: '首页',
    eyebrow: 'HOME',
    icon: 'home',
    iconOutline: 'home-outline',
  },
  {
    key: 'Mine',
    label: '我的',
    eyebrow: 'ARCHIVE',
    icon: 'person',
    iconOutline: 'person-outline',
  },
];

interface PersistentBottomBarProps {
  activeRoute: string;
  onSelectTab: (tab: RootTabKey) => void;
}

/**
 * Always-present bottom dock:
 * - Upper layer: persistent AGSL Liquid Glass MiniPlayerBar
 * - Lower layer: Kyant0 `LiquidBottomTabs` draggable Liquid Glass navigation dock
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
  const activeKey: RootTabKey = isMine ? 'Mine' : 'Home';

  return (
    <View
      style={[
        styles.wrapper,
        {
          backgroundColor: theme.bgBase,
        },
      ]}
    >
      <MiniPlayerBar />
      <LiquidBottomTabs<RootTabKey>
        items={ROOT_TABS}
        activeKey={activeKey}
        onSelect={onSelectTab}
        theme={theme}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    paddingBottom: 2,
  },
});
