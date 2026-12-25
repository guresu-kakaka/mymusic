import React from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { getCardShadow, isEndfieldTheme, useTheme } from '@/theme/themes';
import { useI18n } from '@/i18n';
import { ThemedBackdrop } from '@/theme/ThemedBackdrop';
import { formatDurationMs } from '@/theme/tokens';
import { TrackMeta } from '@/types';

export interface RecommendCollectionData {
  id: 'daily30' | 'artist_drift' | 'new_releases';
  title: string;
  subtitle: string;
  badge: string;
  coverUrl?: string;
  tracks: TrackMeta[];
}

interface RecommendListModalProps {
  visible: boolean;
  collection: RecommendCollectionData | null;
  loading?: boolean;
  onRefresh?: () => void;
  onClose: () => void;
}

/**
 * Clean list-view screen for curated recommendation collections:
 * Daily 30 / 歌手漫游 / 新歌推荐.
 */
export const RecommendListModal: React.FC<RecommendListModalProps> = ({
  visible,
  collection,
  loading = false,
  onRefresh,
  onClose,
}) => {
  const theme = useTheme();
  const { t } = useI18n();
  const endfield = isEndfieldTheme(theme);
  const cardShadow = getCardShadow(theme);
  const playTrack = useAppStore((s) => s.playTrack);
  const setPlayerModalVisible = useAppStore((s) => s.setPlayerModalVisible);

  if (!visible || !collection) return null;

  const handlePlay = (track: TrackMeta) => {
    void playTrack(track, collection.tracks);
    onClose();
    setPlayerModalVisible(true);
  };

  return (
    <Modal
      visible={visible}
      animationType="none"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView
        style={[styles.root, { backgroundColor: theme.bgBase }]}
        edges={['top', 'bottom', 'left', 'right']}
      >
        <ThemedBackdrop theme={theme} />

        {/* Header */}
        <View style={styles.topBar}>
          <Pressable onPress={onClose} hitSlop={10} style={styles.iconBtn}>
            <Ionicons name="arrow-back" size={22} color={theme.textPrimary} />
          </Pressable>
          <Text
            style={[
              styles.headerTitle,
              { color: theme.textPrimary, fontFamily: theme.fontHeading },
            ]}
            numberOfLines={1}
          >
            {collection.title}
          </Text>
          {onRefresh ? (
            <Pressable onPress={onRefresh} hitSlop={10} style={styles.iconBtn}>
              <Ionicons name="refresh" size={20} color={theme.primary} />
            </Pressable>
          ) : (
            <View style={styles.iconBtn} />
          )}
        </View>

        {loading && collection.tracks.length === 0 ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.primary} />
            <Text style={[styles.loadingText, { color: theme.textSecondary }]}>
              {t('home.curatingTracks')}
            </Text>
          </View>
        ) : (
          <FlatList
            data={collection.tracks}
            keyExtractor={(t, i) => `rec_${collection.id}_${t.pluginId}_${t.id}_${i}`}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            ListHeaderComponent={
              <View
                style={[
                  styles.heroCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                    borderRadius: endfield ? 0 : theme.radiusCard,
                  },
                  cardShadow,
                ]}
              >
                <View style={styles.heroTop}>
                  {collection.coverUrl || collection.tracks[0]?.coverUrl ? (
                    <Image
                      source={{
                        uri: collection.coverUrl || collection.tracks[0]?.coverUrl,
                      }}
                      style={[
                        styles.heroCover,
                        { borderRadius: endfield ? 0 : 14 },
                      ]}
                      contentFit="cover"
                    />
                  ) : (
                    <LinearGradient
                      colors={theme.primaryGradient}
                      style={[
                        styles.heroCover,
                        { borderRadius: endfield ? 0 : 14 },
                      ]}
                    >
                      <Ionicons
                        name="musical-notes"
                        size={28}
                        color={theme.textOnPrimary}
                      />
                    </LinearGradient>
                  )}

                  <View style={{ flex: 1, gap: 4 }}>
                    <View
                      style={[
                        styles.badgePill,
                        { backgroundColor: theme.primarySoft },
                      ]}
                    >
                      <Text style={[styles.badgeText, { color: theme.primary }]}>
                        {collection.badge}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.heroTitle,
                        { color: theme.textPrimary, fontFamily: theme.fontHeading },
                      ]}
                    >
                      {collection.title}
                    </Text>
                    <Text
                      style={[styles.heroSub, { color: theme.textSecondary }]}
                      numberOfLines={2}
                    >
                      {collection.subtitle}
                    </Text>
                  </View>
                </View>

                <Pressable
                  disabled={collection.tracks.length === 0}
                  onPress={() => {
                    if (collection.tracks.length > 0) {
                      handlePlay(collection.tracks[0]);
                    }
                  }}
                  style={{ opacity: collection.tracks.length === 0 ? 0.45 : 1 }}
                >
                  <LinearGradient
                    colors={theme.primaryGradient}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={[
                      styles.playAllBtn,
                      { borderRadius: endfield ? 0 : theme.radiusPill },
                    ]}
                  >
                    <Ionicons name="play" size={16} color={theme.textOnPrimary} />
                    <Text style={[styles.playAllText, { color: theme.textOnPrimary }]}>
                      {t('home.playAllCount', { count: collection.tracks.length })}
                    </Text>
                  </LinearGradient>
                </Pressable>
              </View>
            }
            renderItem={({ item, index }) => (
              <Pressable
                onPress={() => handlePlay(item)}
                style={[
                  styles.row,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                    borderRadius: endfield ? 0 : 16,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.idx,
                    { color: theme.textMuted, fontFamily: theme.fontMono },
                  ]}
                >
                  {String(index + 1).padStart(2, '0')}
                </Text>
                {item.coverUrl ? (
                  <Image
                    source={{ uri: item.coverUrl }}
                    style={[styles.rowCover, { borderRadius: endfield ? 0 : 10 }]}
                    contentFit="cover"
                  />
                ) : (
                  <View
                    style={[
                      styles.rowCover,
                      {
                        backgroundColor: theme.surfaceSoft,
                        borderRadius: endfield ? 0 : 10,
                      },
                    ]}
                  >
                    <Ionicons name="musical-note" size={16} color={theme.primary} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text
                    style={[styles.rowTitle, { color: theme.textPrimary }]}
                    numberOfLines={1}
                  >
                    {item.title}
                  </Text>
                  <Text
                    style={[styles.rowSub, { color: theme.textSecondary }]}
                    numberOfLines={1}
                  >
                    {item.artist}
                    {item.durationMs ? ` · ${formatDurationMs(item.durationMs)}` : ''}
                  </Text>
                </View>
                <Ionicons name="play-circle-outline" size={22} color={theme.primary} />
              </Pressable>
            )}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  iconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 16.5,
    fontWeight: '800',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 13,
  },
  listContent: {
    padding: 16,
    paddingBottom: 32,
    gap: 10,
  },
  heroCard: {
    padding: 16,
    borderWidth: 1,
    gap: 14,
    marginBottom: 4,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  heroCover: {
    width: 78,
    height: 78,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  badgePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  heroSub: {
    fontSize: 12,
    lineHeight: 17,
  },
  playAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
  },
  playAllText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderWidth: 1,
    gap: 10,
  },
  idx: {
    width: 22,
    fontSize: 11.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  rowCover: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  rowSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
});
