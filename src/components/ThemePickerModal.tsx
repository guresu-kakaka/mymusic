import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import {
  THEME_LIST,
  useTheme,
  getCardShadow,
  isEndfieldTheme,
} from '@/theme/themes';
import { ThemeId } from '@/types';
import { LiquidGlassModalShell } from './LiquidGlassControls';
import { LiquidPressable } from './LiquidButton';
import { EndfieldTriStrip } from './EndfieldPrimitives';

interface ThemePickerModalProps {
  visible: boolean;
  onClose: () => void;
}

export const ThemePickerModal: React.FC<ThemePickerModalProps> = ({
  visible,
  onClose,
}) => {
  const theme = useTheme();
  const endfield = isEndfieldTheme(theme);
  const updateSettings = useAppStore((s) => s.updateSettings);

  const handleSelect = (id: ThemeId) => {
    updateSettings({ themeId: id });
    onClose();
  };

  return (
    <LiquidGlassModalShell
      visible={visible}
      onClose={onClose}
      variant="dialog"
      theme={theme}
      backdropColor="rgba(15, 14, 24, 0.50)"
      contentStyle={[
        styles.sheet,
        {
          backgroundColor: theme.surfaceElevated,
          borderColor: theme.borderStrong,
          borderRadius: endfield ? 12 : theme.radiusCard,
        },
        getCardShadow(theme),
      ]}
    >
      <View style={styles.sheetInner}>
        {endfield ? <EndfieldTriStrip style={{ marginBottom: -6 }} /> : null}
        <View style={styles.header}>
          <View>
            {endfield ? (
              <Text
                style={[
                  styles.eyebrow,
                  { color: theme.textSecondary, fontFamily: theme.fontDisplay },
                ]}
              >
                // THEME PRESETS
              </Text>
            ) : null}
            <Text
              style={[
                styles.title,
                { color: theme.textPrimary, fontFamily: theme.fontHeading },
              ]}
            >
              切换界面风格
            </Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              即时生效，全页面与黑胶唱片同步换肤
            </Text>
          </View>
          <LiquidPressable
            onPress={onClose}
            style={[
              styles.closeBtn,
              {
                backgroundColor: theme.surfaceSoft,
                borderRadius: endfield ? 6 : 16,
              },
            ]}
            hitSlop={8}
          >
            <Ionicons name="close" size={18} color={theme.textSecondary} />
          </LiquidPressable>
        </View>

        <ScrollView
          style={{ maxHeight: 420 }}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
        >
          {THEME_LIST.map((item, idx) => {
            const selected = item.id === theme.id;
            return (
              <LiquidPressable
                key={item.id}
                onPress={() => handleSelect(item.id)}
                intensity={0.65}
                style={[
                  styles.card,
                  {
                    backgroundColor: selected
                      ? endfield
                        ? '#FFFA00'
                        : theme.primarySoft
                      : theme.surfaceSoft,
                    borderColor: selected
                      ? endfield
                        ? '#161616'
                        : theme.primary
                      : theme.border,
                    borderRadius: endfield ? 6 : Math.min(20, theme.radiusCard),
                  },
                ]}
              >
                <View style={styles.swatchRow}>
                  {item.previewSwatches.map((hex, i) => (
                    <View
                      key={i}
                      style={[
                        styles.swatchDot,
                        {
                          backgroundColor: hex,
                          borderColor: 'rgba(128,128,128,0.28)',
                          borderRadius: endfield ? 0 : 11,
                          marginLeft: i === 0 ? 0 : -5,
                        },
                      ]}
                    />
                  ))}
                </View>

                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.cardName,
                      {
                        color:
                          selected && endfield ? '#161616' : theme.textPrimary,
                        fontFamily: item.fontHeading,
                      },
                    ]}
                  >
                    {endfield ? `0${idx + 1} · ${item.name}` : item.name}
                  </Text>
                  <Text
                    style={[
                      styles.cardSub,
                      {
                        color:
                          selected && endfield ? '#161616' : theme.textSecondary,
                      },
                    ]}
                  >
                    {item.subtitle}
                  </Text>
                </View>

                <View
                  style={[
                    styles.checkCircle,
                    {
                      backgroundColor: selected
                        ? endfield
                          ? '#161616'
                          : theme.primary
                        : 'transparent',
                      borderColor: selected
                        ? endfield
                          ? '#161616'
                          : theme.primary
                        : theme.borderStrong,
                      borderRadius: endfield ? 0 : 12,
                    },
                  ]}
                >
                  {selected ? (
                    <Ionicons
                      name="checkmark"
                      size={14}
                      color={endfield ? '#FFFA00' : theme.textOnPrimary}
                    />
                  ) : null}
                </View>
              </LiquidPressable>
            );
          })}
        </ScrollView>
      </View>
    </LiquidGlassModalShell>
  );
};

const styles = StyleSheet.create({
  sheet: {
    width: '100%',
    maxWidth: 400,
    borderWidth: 1,
    overflow: 'hidden',
  },
  sheetInner: {
    padding: 20,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 2,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 3,
  },
  closeBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    gap: 9,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 13,
    borderWidth: 1.25,
    gap: 12,
  },
  swatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  swatchDot: {
    width: 20,
    height: 20,
    borderWidth: 1.2,
  },
  cardName: {
    fontSize: 14.5,
    fontWeight: '800',
  },
  cardSub: {
    fontSize: 11,
    marginTop: 2,
  },
  checkCircle: {
    width: 24,
    height: 24,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
