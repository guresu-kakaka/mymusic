import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useAppStore } from '@/store/useAppStore';
import { AppTheme, getGlassPalette, isEndfieldTheme, useTheme } from '@/theme/themes';
import { I18nKey, useI18n } from '@/i18n';
import { MiniPlayerBar } from './MiniPlayerBar';

export type RootTabKey = 'Home' | 'Mine';

interface PersistentBottomBarProps {
  activeRoute: string;
  onSelectTab: (tab: RootTabKey) => void;
}

type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

const DOCK_TABS: Array<{
  key: RootTabKey;
  labelKey: I18nKey;
  icon: IoniconName;
  iconActive: IoniconName;
}> = [
  { key: 'Home', labelKey: 'nav.home', icon: 'home-outline', iconActive: 'home' },
  { key: 'Mine', labelKey: 'nav.mine', icon: 'person-outline', iconActive: 'person' },
];

const DOCK_SPRING = { damping: 24, stiffness: 300, mass: 0.6 };

/**
 * Extra transparency applied to the bottom dock on top of the user setting,
 * so the album art behind the glass always stays visible.
 */
const DOCK_TRANSPARENCY_BONUS = 22;

const DockTabItem: React.FC<{
  label: string;
  icon: IoniconName;
  iconActive: IoniconName;
  active: boolean;
  onPress: () => void;
  activeColor: string;
  inactiveColor: string;
}> = ({ label, icon, iconActive, active, onPress, activeColor, inactiveColor }) => {
  const progress = useSharedValue(active ? 1 : 0);

  useEffect(() => {
    progress.value = withSpring(active ? 1 : 0, {
      damping: 20,
      stiffness: 280,
      mass: 0.6,
    });
  }, [active, progress]);

  const iconMotion = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + progress.value * 0.08 }],
  }));
  const onStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const offStyle = useAnimatedStyle(() => ({ opacity: 1 - progress.value }));

  return (
    <Pressable style={styles.tabItem} onPress={onPress} hitSlop={6}>
      <Animated.View style={[styles.tabInner, iconMotion]}>
        <View style={styles.iconStack}>
          <Animated.View style={offStyle}>
            <Ionicons name={icon} size={22} color={inactiveColor} />
          </Animated.View>
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, styles.centerBox, onStyle]}
          >
            <Ionicons name={iconActive} size={22} color={activeColor} />
          </Animated.View>
        </View>

        <View style={styles.labelStack}>
          <Animated.View style={offStyle}>
            <Text style={[styles.tabLabel, { color: inactiveColor, fontWeight: '600' }]}>
              {label}
            </Text>
          </Animated.View>
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, styles.centerBox, onStyle]}
          >
            <Text style={[styles.tabLabel, { color: activeColor, fontWeight: '800' }]}>
              {label}
            </Text>
          </Animated.View>
        </View>
      </Animated.View>
    </Pressable>
  );
};

/**
 * Tab row with a highlight pill that glides between 首页 / 我的.
 */
const DockTabRow: React.FC<{
  activeTab: RootTabKey;
  onSelectTab: (tab: RootTabKey) => void;
  theme: AppTheme;
  radius: number;
  rowHeight: number;
}> = ({ activeTab, onSelectTab, theme, radius, rowHeight }) => {
  const { t } = useI18n();
  const [rowWidth, setRowWidth] = useState(0);
  const activeIndex = activeTab === 'Mine' ? 1 : 0;
  const itemWidth = rowWidth > 0 ? rowWidth / DOCK_TABS.length : 0;
  const pillWidth = Math.max(0, itemWidth - 14);
  const pillHeight = rowHeight - 12;

  const pillShift = useSharedValue(0);
  const pillOpacity = useSharedValue(0);

  useEffect(() => {
    if (itemWidth <= 0) return;
    const target = activeIndex * itemWidth + 7;
    if (pillOpacity.value === 0) {
      pillShift.value = target;
      pillOpacity.value = withTiming(1, { duration: 240 });
    } else {
      pillShift.value = withSpring(target, DOCK_SPRING);
    }
  }, [activeIndex, itemWidth, pillShift, pillOpacity]);

  const pillStyle = useAnimatedStyle(() => ({
    opacity: pillOpacity.value,
    transform: [{ translateX: pillShift.value }],
  }));

  return (
    <View
      style={styles.tabRow}
      onLayout={(e) => setRowWidth(e.nativeEvent.layout.width)}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          styles.dockPill,
          {
            width: pillWidth,
            height: pillHeight,
            borderRadius: radius,
            backgroundColor: theme.primarySoft,
            borderColor: theme.borderStrong,
          },
          pillStyle,
        ]}
      />
      {DOCK_TABS.map((tab) => (
        <DockTabItem
          key={tab.key}
          label={t(tab.labelKey)}
          icon={tab.icon}
          iconActive={tab.iconActive}
          active={activeTab === tab.key}
          onPress={() => onSelectTab(tab.key)}
          activeColor={theme.dockActive}
          inactiveColor={theme.dockInactive}
        />
      ))}
    </View>
  );
};

/**
 * Persistent bottom dock:
 * - Glass mode ON (default): two stacked floating frosted-glass capsules over a soft theme edge fade
 * - Glass mode OFF: flush solid bottom bar matching the original layout
 * Both modes animate the active pill, icon and label on tab changes.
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
  const glass = getGlassPalette(
    theme,
    Math.min(90, glassTransparency + DOCK_TRANSPARENCY_BONUS)
  );

  const isMine =
    activeRoute === 'Mine' ||
    activeRoute === 'PlaylistDetail' ||
    activeRoute === 'ImportWizard' ||
    activeRoute === 'Settings';
  const activeTab: RootTabKey = isMine ? 'Mine' : 'Home';

  const dockRadius = endfield ? 6 : 24;

  if (glassEnabled) {
    return (
      <View pointerEvents="box-none" style={styles.floatingRoot}>
        <LinearGradient
          pointerEvents="none"
          colors={glass.bottomFade}
          locations={glass.bottomFadeLocations}
          style={[styles.bottomFeather, { opacity: 0.34 }]}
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
            style={[StyleSheet.absoluteFill, { opacity: 0.4 }]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.specularLine,
              { backgroundColor: glass.specularTop },
            ]}
          />
          <DockTabRow
            activeTab={activeTab}
            onSelectTab={onSelectTab}
            theme={theme}
            radius={endfield ? 0 : 18}
            rowHeight={56}
          />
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
        <DockTabRow
          activeTab={activeTab}
          onSelectTab={onSelectTab}
          theme={theme}
          radius={endfield ? 0 : 18}
          rowHeight={54}
        />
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
    borderWidth: 0.75,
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
  tabRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
  },
  dockPill: {
    position: 'absolute',
    left: 0,
    top: 6,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
  },
  tabInner: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  iconStack: {
    width: 24,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: {
    fontSize: 11,
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelStack: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});