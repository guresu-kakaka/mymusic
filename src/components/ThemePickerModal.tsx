import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { THEME_LIST, useTheme, getCardShadow } from '@/theme/themes';
import { ThemeId } from '@/types';

interface ThemePickerModalProps {
  visible: boolean;
  onClose: () => void;
}

export const ThemePickerModal: React.FC<ThemePickerModalProps> = ({
  visible,
  onClose,
}) => {
  const theme = useTheme();
  const updateSettings = useAppStore((s) => s.updateSettings);

  const handleSelect = (id: ThemeId) => {
    updateSettings({ themeId: id });
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.borderStrong,
              borderRadius: theme.radiusCard,
            },
            getCardShadow(theme),
          ]}
        >
          <View style={styles.header}>
            <View>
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
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.surfaceSoft }]}
              hitSlop={8}
            >
              <Ionicons name="close" size={18} color={theme.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.list}>
            {THEME_LIST.map((item) => {
              const selected = item.id === theme.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => handleSelect(item.id)}
                  style={[
                    styles.card,
                    {
                      backgroundColor: selected ? theme.primarySoft : theme.surfaceSoft,
                      borderColor: selected ? theme.primary : theme.border,
                      borderRadius: Math.min(20, theme.radiusCard),
                    },
                  ]}
                >
                  {/* Color Swatch Preview */}
                  <View style={styles.swatchRow}>
                    {item.previewSwatches.map((hex, i) => (
                      <View
                        key={i}
                        style={[
                          styles.swatchDot,
                          {
                            backgroundColor: hex,
                            borderColor: 'rgba(128,128,128,0.22)',
                            marginLeft: i === 0 ? 0 : -6,
                          },
                        ]}
                      />
                    ))}
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.cardName,
                        { color: theme.textPrimary, fontFamily: item.fontHeading },
                      ]}
                    >
                      {item.name}
                    </Text>
                    <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                      {item.subtitle}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.checkCircle,
                      {
                        backgroundColor: selected ? theme.primary : 'transparent',
                        borderColor: selected ? theme.primary : theme.borderStrong,
                      },
                    ]}
                  >
                    {selected ? (
                      <Ionicons
                        name="checkmark"
                        size={14}
                        color={theme.textOnPrimary}
                      />
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 14, 24, 0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 22,
  },
  sheet: {
    width: '100%',
    maxWidth: 400,
    borderWidth: 1,
    padding: 20,
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 4,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    gap: 10,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderWidth: 1.4,
    gap: 12,
  },
  swatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  swatchDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
  },
  cardName: {
    fontSize: 15,
    fontWeight: '800',
  },
  cardSub: {
    fontSize: 11,
    marginTop: 2,
  },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
