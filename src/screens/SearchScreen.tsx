import React, { useState } from 'react';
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
import { Ionicons } from '@expo/vector-icons';
import { TrackMeta } from '@/types';
import { PluginManager } from '@/plugins/manager';
import { useAppStore } from '@/store/useAppStore';
import { AKColors, AKFonts, AKSpacing, formatDurationMs } from '@/theme/tokens';
import {
  GridBackdrop,
  SectionHeader,
  TacticalBadge,
  TacticalButton,
} from '@/theme/ArknightsComponents';

export const SearchScreen: React.FC = () => {
  const plugins = useAppStore((s) => s.plugins);
  const searchHistory = useAppStore((s) => s.searchHistory);
  const addSearchHistory = useAppStore((s) => s.addSearchHistory);
  const playTrack = useAppStore((s) => s.playTrack);
  const triggerMascot = useAppStore((s) => s.triggerMascot);

  const [query, setQuery] = useState('');
  const [selectedPluginId, setSelectedPluginId] = useState<string>('ALL');
  const [loading, setLoading] = useState(false);
  const [stillScanning, setStillScanning] = useState(false);
  const [results, setResults] = useState<TrackMeta[]>([]);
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
    triggerMascot('search_start', `PRTS // 正在检索关键词「${q}」...`);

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
      triggerMascot(
        res.items.length > 0 ? 'search_done' : 'source_error',
        res.items.length > 0
          ? `PRTS // 检索完成，捕获 ${res.items.length} 条可用音轨。`
          : 'PRTS // 未命中匹配结果，可尝试更换关键词或检查音源网络。'
      );
    } catch {
      if (seq !== searchSeqRef.current) return;
      triggerMascot('network_timeout');
    } finally {
      if (seq === searchSeqRef.current) {
        setLoading(false);
        setStillScanning(false);
      }
    }
  };

  return (
    <View style={styles.root}>
      <GridBackdrop />
      <View style={styles.container}>
        <SectionHeader code="多源检索" title="音乐搜索" />

        {/* Sharp Industrial Search Input */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color={AKColors.cyan} />
          <TextInput
            style={styles.input}
            value={query}
            onChangeText={setQuery}
            placeholder="输入歌名、歌手或风格关键词..."
            placeholderTextColor={AKColors.textMuted}
            returnKeyType="search"
            onSubmitEditing={() => void runSearch()}
          />
          {query.length > 0 ? (
            <Pressable onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={18} color={AKColors.textMuted} />
            </Pressable>
          ) : null}
          <TacticalButton label="检索" onPress={() => void runSearch()} />
        </View>

        {/* Source Filter Tabs (fixed-height wrapper prevents Android flex clipping) */}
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
                selectedPluginId === 'ALL' && styles.sourceTabActive,
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.sourceTabText,
                  selectedPluginId === 'ALL' && styles.sourceTabTextActive,
                ]}
              >
                全部音源 ({enabledPlugins.length})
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
                  style={[styles.sourceTab, active && styles.sourceTabActive]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.sourceTabText,
                      active && styles.sourceTabTextActive,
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
            <Text style={styles.historyTitle}>最近搜索</Text>
            <View style={styles.historyWrap}>
              {searchHistory.map((h) => (
                <Pressable
                  key={h}
                  style={styles.historyChip}
                  onPress={() => {
                    setQuery(h);
                    void runSearch(h);
                  }}
                >
                  <Text style={styles.historyChipText}>{h}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {/* Plugin Error Notices */}
        {Object.keys(errors).length > 0 && results.length === 0 ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>
              {Object.entries(errors)
                .map(([id, msg]) => `${id.replace('builtin_', '').toUpperCase()}: ${msg}`)
                .join('\n')}
            </Text>
          </View>
        ) : null}

        {stillScanning && results.length > 0 ? (
          <Text style={styles.scanningHint}>正在补充检索其他音源...</Text>
        ) : null}

        {/* Results */}
        {loading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator color={AKColors.cyan} size="large" />
            <Text style={styles.loadingText}>正在检索可用音源...</Text>
          </View>
        ) : (
          <FlatList
            data={results}
            keyExtractor={(item, idx) => `${item.pluginId}_${item.id}_${idx}`}
            contentContainerStyle={{ paddingBottom: 110 }}
            ListEmptyComponent={
              <View style={styles.emptyWrap}>
                <Text style={styles.emptyCode}>等待输入搜索关键词</Text>
                <Text style={styles.emptySub}>
                  已内置 Fish、HelloWorld 与 MSCD 音源，可在「设置」调整优先级或导入更多自定义音源。
                </Text>
              </View>
            }
            renderItem={({ item, index }) => (
              <Pressable
                style={styles.trackRow}
                onPress={() => void playTrack(item, results)}
              >
                <Text style={styles.indexText}>
                  {String(index + 1).padStart(2, '0')}
                </Text>
                <View style={styles.trackInfo}>
                  <Text style={styles.trackTitle} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={styles.trackArtist} numberOfLines={1}>
                    {item.artist}
                    {item.album ? ` · ${item.album}` : ''}
                  </Text>
                </View>
                <View style={styles.trackRight}>
                  <TacticalBadge
                    label={
                      item.pluginId === 'builtin_mscd'
                        ? 'MSCD'
                        : item.pluginId.startsWith('lx_fish')
                          ? 'FISH'
                          : item.pluginId.startsWith('lx_')
                            ? '洛雪源'
                            : item.pluginId.replace('builtin_', '').slice(0, 6)
                    }
                    tone="cyan"
                  />
                  {item.durationMs ? (
                    <Text style={styles.durationText}>
                      {formatDurationMs(item.durationMs)}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            )}
          />
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: AKColors.bgDeep,
  },
  container: {
    flex: 1,
    padding: AKSpacing.lg,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: AKColors.bgPanel,
    borderWidth: 1,
    borderColor: AKColors.borderStrong,
    paddingLeft: 10,
    gap: 8,
  },
  input: {
    flex: 1,
    color: AKColors.textPrimary,
    fontSize: 14,
    paddingVertical: 10,
  },
  tabBarWrap: {
    height: 40,
    flexShrink: 0,
    marginTop: 10,
    marginBottom: 8,
    justifyContent: 'center',
  },
  tabRow: {
    gap: 8,
    alignItems: 'center',
    paddingRight: 12,
  },
  sourceTab: {
    height: 34,
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: AKColors.bgPanel,
    borderWidth: 1,
    borderColor: AKColors.border,
  },
  sourceTabActive: {
    backgroundColor: AKColors.cyanDim,
    borderColor: AKColors.cyan,
  },
  sourceTabText: {
    fontSize: 12,
    lineHeight: 16,
    includeFontPadding: false,
    color: AKColors.textSecondary,
    fontWeight: '700',
  },
  sourceTabTextActive: {
    color: AKColors.cyanBright,
  },
  historyBlock: {
    marginTop: 10,
    marginBottom: 14,
  },
  historyTitle: {
    fontFamily: AKFonts.mono,
    fontSize: 10,
    color: AKColors.textMuted,
    marginBottom: 8,
  },
  historyWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  historyChip: {
    backgroundColor: AKColors.bgSurface,
    borderWidth: 1,
    borderColor: AKColors.border,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  historyChipText: {
    color: AKColors.textSecondary,
    fontSize: 12,
  },
  errorBox: {
    backgroundColor: AKColors.dangerDim,
    borderWidth: 1,
    borderColor: AKColors.danger,
    padding: 8,
    marginBottom: 8,
  },
  errorText: {
    color: AKColors.danger,
    fontSize: 11,
    fontFamily: AKFonts.mono,
  },
  scanningHint: {
    fontFamily: AKFonts.mono,
    fontSize: 10,
    color: AKColors.cyan,
    marginBottom: 6,
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    fontFamily: AKFonts.mono,
    fontSize: 11,
    color: AKColors.cyan,
  },
  emptyWrap: {
    paddingTop: 48,
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  emptyCode: {
    fontFamily: AKFonts.mono,
    fontSize: 13,
    color: AKColors.textSecondary,
    letterSpacing: 1.5,
  },
  emptySub: {
    color: AKColors.textMuted,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 10,
    lineHeight: 19,
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: AKColors.bgPanel,
    borderWidth: 1,
    borderColor: AKColors.border,
    padding: 11,
    marginBottom: 8,
    gap: 10,
  },
  indexText: {
    fontFamily: AKFonts.mono,
    fontSize: 12,
    color: AKColors.textMuted,
    width: 22,
  },
  trackInfo: {
    flex: 1,
  },
  trackTitle: {
    color: AKColors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  trackArtist: {
    color: AKColors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  trackRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  durationText: {
    fontFamily: AKFonts.mono,
    fontSize: 10,
    color: AKColors.textMuted,
  },
});
