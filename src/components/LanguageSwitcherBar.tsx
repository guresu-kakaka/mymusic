import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SUPPORTED_LANGUAGES, useI18n } from '@/i18n';
import { AppTheme, isEndfieldTheme } from '@/theme/themes';

interface LanguageSwitcherBarProps {
  theme: AppTheme;
  compact?: boolean;
}

/**
 * One-click trilingual (中文 / 日本語 / EN) pill bar.
 * Updates AppSettings.appLanguage immediately with zero restart required.
 */
export const LanguageSwitcherBar: React.FC<LanguageSwitcherBarProps> = ({
  theme,
  compact = false,
}) => {
  const { lang, setLanguage, t } = useI18n();
  const endfield = isEndfieldTheme(theme);

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.surfaceSoft,
          borderColor: theme.border,
          borderRadius: endfield ? 0 : 14,
          paddingVertical: compact ? 8 : 10,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <View style={styles.labelRow}>
          <Ionicons name="globe-outline" size={16} color={theme.primary} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              {t('lang.title')}
            </Text>
            {!compact ? (
              <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                {t('lang.subtitle')}
              </Text>
            ) : null}
          </View>
        </View>
      </View>

      <View style={styles.pillRow}>
        {SUPPORTED_LANGUAGES.map((item) => {
          const active = lang === item.code;
          return (
            <Pressable
              key={item.code}
              onPress={() => setLanguage(item.code)}
              style={[
                styles.pill,
                {
                  backgroundColor: active
                    ? endfield
                      ? '#FFFA00'
                      : theme.primary
                    : theme.surface,
                  borderColor: active
                    ? endfield
                      ? '#161616'
                      : theme.primary
                    : theme.border,
                  borderRadius: endfield ? 0 : 999,
                },
              ]}
            >
              <Text
                style={[
                  styles.pillText,
                  {
                    color: active
                      ? endfield
                        ? '#161616'
                        : theme.textOnPrimary
                      : theme.textPrimary,
                    fontWeight: active ? '800' : '600',
                  },
                ]}
              >
                {item.shortLabel}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    paddingHorizontal: 12,
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  title: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 11,
    marginTop: 1,
  },
  pillRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pill: {
    flex: 1,
    height: 34,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    fontSize: 12.5,
  },
});
