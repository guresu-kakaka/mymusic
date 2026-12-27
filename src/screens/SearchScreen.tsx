import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { TrackMeta } from '@/types';
import { PluginManager } from '@/plugins/manager';
import { useAppStore } from '@/store/useAppStore';
import { formatDurationMs } from '@/theme/tokens';
import { getCardShadow, useTheme } from '@/theme/themes';
import { useI18n } from '@/i18n';
import { ThemedBackdrop } from '@/theme/ThemedBackdrop';
import { TrackActionSheetModal } from '@/components/TrackActionSheetModal';

export const SearchScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const theme = useTheme();
  const { t } = useI18n();
  const cardShadow = getCardShadow(theme);

  const plugins = useAppStore((s) => s.plugins);
  const searchHistory = useAppStore((s) => s.searchHistory);
  const addSearchHistory = useAppStore((s) => s.addSearchHistory);
  const playTrack = useAppStore((s) => s.playTrack);
  const setPlayerModalVisible = useAppStore((s) => s.setPlayerModalVisible);
  const pendingSearchQuery = useAppStore((s) => s.pendingSearchQuery);
  const consumePendingSearchQuery = useAppStore((s) => s.consumePendingSearchQuery);

  const [query, setQuery] = useState('');
  const [selectedPluginId, setSelectedPluginId] = useState<string>('ALL');
  const [loading, setLoading] = useState(false);
  const [stillScanning, setStillScanning] = useState(false);
  const [results, setResults] = useState<TrackMeta[]>([]);
  const [actionTrack, setActionTrack] = useState<TrackMeta | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const searchSeqRef = React.useRef(0);

  const enabledPlugins = plugins.filter((p) => p.record.enabled);

  const runSearch = async (text?: string, pluginOverride?: string) => {
    const q = (text ?? query).trim();
    if (!q) return;

    const seq = ++searchSeqRef.current;
    const targetPlugin = pluginOverride ?? selectedPluginId;
    setLoading(true);
    setStillScanning(true);
    setErrors({});
    addSearchHistory(q);

    try {
      const res = await PluginManager.searchAll(q, {
        pluginId: targetPlugin === 'ALL' ? undefined : targetPlugin,
        limit: 18,
        onProgress: (partial) => {
          if (seq !== searchSeqRef.current) return;
          if (partial.items.length > 0) {
            setResults(partial.items);
            setLoading(false);
          }
          setErrors(partial.errors);
        },
      });
      if (seq !== searchSeqRef.current) return;
      setResults(res.items);
      setErrors(res.errors);
    } finally {
      if (seq === searchSeqRef.current) {
        setLoading(false);
        setStillScanning(false);
      }
    }
  };

  useEffect(() => {
    if (!pendingSearchQuery) return;
    const q = consumePendingSearchQuery();
    if (q) {
      setQuery(q);
      void runSearch(q, 'ALL');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSearchQuery]);

  return (
    <View style={[styles.root, { backgroundColor: theme.bgBase }]}>
      <ThemedBackdrop theme={theme} />

      <View style={styles.container}>
        {/* Top Search Bar with Back Button */}
        <View style={styles.topRow}>
          <Pressable
            onPress={() => navigation.goBack()}
            style={[
              styles.backBtn,
              {
                backgroundColor: theme.surfaceGlass,
                borderColor: theme.border,
              },
            ]}
            hitSlop={8}
          >
            <Ionicons name="chevron-back" size={22} color={theme.textPrimary} />
          </Pressable>

          <View
            style={[
              styles.searchBar,
              {
                backgroundColor: theme.surface,
                borderColor: theme.borderStrong,
              },
              theme.id === 'lavender' ? cardShadow : undefined,
            ]}
          >
            <Ionicons name="search" size={18} color={theme.primary} />
            <TextInput
              style={[styles.input, { color: theme.textPrimary }]}
              value={query}
              onChangeText={setQuery}
              placeholder={t('search.mobilePlaceholder')}
              placeholderTextColor={theme.textMuted}
              returnKeyType="search"
              autoFocus
              onSubmitEditing={() => void runSearch()}
            />
            {query.length > 0 ? (
              <Pressable onPress={() => setQuery('')} hitSlop={6}>
                <Ionicons name="close-circle" size={18} color={theme.textMuted} />
              </Pressable>
            ) : null}
          </View>

          <Pressable
            onPress={() => void runSearch()}
            style={[
              styles.searchSubmitBtn,
              { backgroundColor: theme.primary },
            ]}
          >
            <Text style={[styles.searchSubmitText, { color: theme.textOnPrimary }]}>
              {t('common.search')}
            </Text>
          </Pressable>
        </View>

        {/* Source Filter Tabs (fixed height prevents clipping) */}
        <View style={styles.tabBarWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabRow}
          >
            <Pressable
              onPress={() => {
                setSelectedPluginId('ALL');
                if (query.trim()) void runSearch(query, 'ALL');
              }}
              style={[
                styles.sourceTab,
                {
                  backgroundColor:
                    selectedPluginId === 'ALL' ? theme.primary : theme.surfaceGlass,
                  borderColor:
                    selectedPluginId === 'ALL' ? theme.primary : theme.border,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.sourceTabText,
                  {
                    color:
                      selectedPluginId === 'ALL'
                        ? theme.textOnPrimary
                        : theme.textSecondary,
                  },
                ]}
              >
                {t('search.allSources', { count: enabledPlugins.length })}
              </Text>
            </Pressable>

            {enabledPlugins.map(({ plugin }) => {
              const active = selectedPluginId === plugin.id;
              return (
                <Pressable
                  key={plugin.id}
                  onPress={() => {
                    setSelectedPluginId(plugin.id);
                    if (query.trim()) void runSearch(query, plugin.id);
                  }}
                  style={[
                    styles.sourceTab,
                    {
                      backgroundColor: active ? theme.primary : theme.surfaceGlass,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.sourceTabText,
                      {
                        color: active ? theme.textOnPrimary : theme.textSecondary,
                      },
                    ]}
                  >
                    {plugin.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Search History Chips */}
        {results.length === 0 && !loading && searchHistory.length > 0 ? (
          <View style={styles.historyBlock}>
            <Text style={[styles.historyTitle, { color: theme.textSecondary }]}>
              {t('search.recent')}
            </Text>
            <View style={styles.historyWrap}>
              {searchHistory.map((h) => (
                <Pressable
                  key={h}
                  style={[
                    styles.historyChip,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                    },
                  ]}
                  onPress={() => {
                    setQuery(h);
                    void runSearch(h);
                  }}
                >
                  <Text style={[styles.historyChipText, { color: theme.textPrimary }]}>
                    {h}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {/* Plugin Error Notices */}
        {Object.keys(errors).length > 0 && results.length === 0 ? (
          <View
            style={[
              styles.errorBox,
              {
                backgroundColor: theme.dangerSoft,
                borderColor: theme.danger,
              },
            ]}
          >
            <Text style={[styles.errorText, { color: theme.danger }]}>
              {Object.entries(errors)
                .map(([id, msg]) => `${id.replace('builtin_', '').toUpperCase()}: ${msg}`)
                .join('\n')}
            </Text>
          </View>
        ) : null}

        {stillScanning && results.length > 0 ? (
          <Text style={[styles.scanningHint, { color: theme.textMuted }]}>
            {t('search.scanningMore')}
          </Text>
        ) : null}

        {/* Results */}
        {loading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator color={theme.primary} size="large" />
            <Text style={[styles.loadingText, { color: theme.textSecondary }]}>
              {t('search.loadingSources')}
            </Text>
          </View>
        ) : (
          <FlatList
            data={results}
            keyExtractor={(item, idx) => `${item.pluginId}_${item.id}_${idx}`}
            contentContainerStyle={styles.resultsContent}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              <View style={styles.emptyWrap}>
                <Ionicons name="musical-notes-outline" size={34} color={theme.textMuted} />
                <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
                  {t('search.emptyTitle')}
                </Text>
                <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
                  {t('search.emptySub')}
                </Text>
              </View>
            }
            renderItem={({ item, index }) => (
              <Pressable
                style={({ pressed }) => [
                  styles.resultCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                    borderRadius: Math.min(20, theme.radiusCard),
                    opacity: pressed ? 0.9 : 1,
                  },
                  cardShadow,
                ]}
                onPress={() => {
                  void playTrack(item, results);
                  setPlayerModalVisible(true);
                }}
              >
                <View
                  style={[
                    styles.thumbBox,
                    { backgroundColor: theme.surfaceSoft },
                  ]}
                >
                  {item.coverUrl ? (
                    <Image
                      source={{ uri: item.coverUrl }}
                      style={styles.thumbImg}
                      contentFit="cover"
                      transition={150}
                    />
                  ) : (
                    <Text style={[styles.idxText, { color: theme.textMuted }]}>
                      {String(index + 1).padStart(2, '0')}
                    </Text>
                  )}
                </View>

                <View style={{ flex: 1 }}>
                  <Text
                    style={[styles.trackTitle, { color: theme.textPrimary }]}
                    numberOfLines={1}
                  >
                    {item.title}
                  </Text>
                  <Text
                    style={[styles.trackSub, { color: theme.textSecondary }]}
                    numberOfLines={1}
                  >
                    {item.artist}
                    {item.album ? ` · ${item.album}` : ''}
                  </Text>
                </View>

                <View style={styles.resultRight}>
                  <View
                    style={[
                      styles.sourceTag,
                      { backgroundColor: theme.primarySoft },
                    ]}
                  >
                    <Text style={[styles.sourceTagText, { color: theme.primary }]}>
                      {item.pluginId === 'builtin_mscd'
                        ? 'MSCD'
                        : item.pluginId === 'builtin_qq_vkeys'
                          ? 'QQ'
                          : item.pluginId.startsWith('lx_fish')
                            ? 'Fish'
                            : item.pluginId.startsWith('lx_')
                              ? '洛雪'
                              : item.pluginId.replace('builtin_', '').slice(0, 6)}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.durationText,
                      { color: theme.textMuted, fontFamily: theme.fontMono },
                    ]}
                  >
                    {formatDurationMs(item.durationMs)}
                  </Text>
                </View>

                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    setActionTrack(item);
                  }}
                  hitSlop={8}
                  style={{ paddingLeft: 4, paddingVertical: 6 }}
                >
                  <Ionicons
                    name="ellipsis-vertical"
                    size={18}
                    color={theme.textSecondary}
                  />
                </Pressable>
              </Pressable>
            )}
          />
        )}
      </View>

      <TrackActionSheetModal
        visible={Boolean(actionTrack)}
        track={actionTrack}
        onClose={() => setActionTrack(null)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBar: {
    flex: 1,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  input: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  searchSubmitBtn: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchSubmitText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  tabBarWrap: {
    height: 44,
    marginBottom: 8,
    justifyContent: 'center',
  },
  tabRow: {
    alignItems: 'center',
    gap: 8,
    paddingRight: 8,
  },
  sourceTab: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sourceTabText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  historyBlock: {
    marginTop: 4,
    marginBottom: 12,
  },
  historyTitle: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
  },
  historyWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  historyChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  historyChipText: {
    fontSize: 12.5,
  },
  errorBox: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
  },
  errorText: {
    fontSize: 12,
  },
  scanningHint: {
    fontSize: 11.5,
    marginBottom: 6,
  },
  loadingWrap: {
    paddingVertical: 60,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 13,
  },
  resultsContent: {
    paddingBottom: 24,
    gap: 9,
  },
  emptyWrap: {
    paddingVertical: 64,
    alignItems: 'center',
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  emptySub: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  resultCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderWidth: 1,
    gap: 11,
  },
  thumbBox: {
    width: 46,
    height: 46,
    borderRadius: 12,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  idxText: {
    fontSize: 12,
    fontWeight: '700',
  },
  trackTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  trackSub: {
    fontSize: 12,
    marginTop: 2,
  },
  resultRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  sourceTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  sourceTagText: {
    fontSize: 10,
    fontWeight: '700',
  },
  durationText: {
    fontSize: 10.5,
  },
});
