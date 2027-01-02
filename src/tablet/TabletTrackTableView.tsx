import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { LocalTrack, TrackMeta } from '@/types';
import { PluginManager } from '@/plugins/manager';
import { useAppStore } from '@/store/useAppStore';
import { formatDurationMs } from '@/theme/tokens';
import { isEndfieldTheme, useTheme } from '@/theme/themes';
import { useI18n } from '@/i18n';
import { TrackActionSheetModal } from '@/components/TrackActionSheetModal';

interface TabletTrackTableViewProps {
  mode: 'search' | 'favorites' | 'cache';
}

const TABLE_ROW_HEIGHT = 60;

interface TableTrackRowProps {
  item: TrackMeta | LocalTrack;
  index: number;
  isCurrent: boolean;
  isFav: boolean;
  primaryColor: string;
  primarySoft: string;
  surfaceSoft: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  borderColor: string;
  coralColor: string;
  onPlay: (item: TrackMeta | LocalTrack) => void;
  onOpenAction: (item: TrackMeta | LocalTrack) => void;
}

const TableTrackRow: React.FC<TableTrackRowProps> = React.memo(
  ({
    item,
    index,
    isCurrent,
    isFav,
    primaryColor,
    primarySoft,
    surfaceSoft,
    textPrimary,
    textSecondary,
    textMuted,
    borderColor,
    coralColor,
    onPlay,
    onOpenAction,
  }) => (
    <Pressable
      onPress={() => onPlay(item)}
      style={[
        styles.row,
        {
          backgroundColor: isCurrent ? primarySoft : 'transparent',
          borderBottomColor: borderColor,
        },
      ]}
    >
      <Text
        style={[
          styles.rowIndex,
          { color: isCurrent ? primaryColor : textMuted },
        ]}
      >
        {isCurrent ? '▶' : String(index + 1)}
      </Text>

      <View style={[styles.rowCover, { backgroundColor: surfaceSoft }]}>
        {item.coverUrl ? (
          <Image
            source={{ uri: item.coverUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            recyclingKey={item.id}
          />
        ) : (
          <Ionicons name="musical-note" size={16} color={primaryColor} />
        )}
      </View>

      <View style={styles.rowTitleCol}>
        <Text
          style={[
            styles.rowTitle,
            { color: isCurrent ? primaryColor : textPrimary },
          ]}
          numberOfLines={1}
        >
          {item.title}
        </Text>
        <View style={[styles.sourceChip, { backgroundColor: surfaceSoft }]}>
          <Text style={{ color: textMuted, fontSize: 10, fontWeight: '700' }}>
            {item.pluginId.replace(/^builtin_/, '').toUpperCase()}
          </Text>
        </View>
      </View>

      <Text style={[styles.rowArtist, { color: textSecondary }]} numberOfLines={1}>
        {item.artist}
      </Text>

      <Text style={[styles.rowDuration, { color: textMuted }]}>
        {(item.durationMs ?? 0) > 0
          ? formatDurationMs(item.durationMs ?? 0)
          : '--:--'}
      </Text>

      <Pressable
        onPress={(e) => {
          e.stopPropagation();
          onOpenAction(item);
        }}
        hitSlop={8}
        style={styles.rowIcon}
      >
        <Ionicons
          name={isFav ? 'heart' : 'heart-outline'}
          size={18}
          color={isFav ? coralColor : textMuted}
        />
      </Pressable>
      <Pressable
        onPress={(e) => {
          e.stopPropagation();
          onOpenAction(item);
        }}
        hitSlop={8}
        style={styles.rowIcon}
      >
        <Ionicons name="ellipsis-vertical" size={17} color={textSecondary} />
      </Pressable>
    </Pressable>
  )
);

export const TabletTrackTableView: React.FC<TabletTrackTableViewProps> = React.memo(({
  mode,
}) => {
  const theme = useTheme();
  const { t } = useI18n();
  const endfield = isEndfieldTheme(theme);

  const favorites = useAppStore((s) => s.favorites);
  const cachedTracks = useAppStore((s) => s.cachedTracks);
  const currentTrackId = useAppStore((s) => s.currentTrack?.id ?? null);
  const playTrack = useAppStore((s) => s.playTrack);
  const searchHistory = useAppStore((s) => s.searchHistory);
  const addSearchHistory = useAppStore((s) => s.addSearchHistory);
  const pendingSearchQuery = useAppStore((s) => s.pendingSearchQuery);
  const consumePendingSearchQuery = useAppStore((s) => s.consumePendingSearchQuery);

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<TrackMeta[]>([]);
  const [searchNote, setSearchNote] = useState<string | null>(null);
  const [actionTrack, setActionTrack] = useState<TrackMeta | LocalTrack | null>(null);

  const favoriteIdSet = useMemo(
    () => new Set(favorites.map((f) => f.id)),
    [favorites]
  );

  const runSearch = async (raw?: string) => {
    const q = (raw ?? query).trim();
    if (!q) return;
    setQuery(q);
    addSearchHistory(q);
    setSearching(true);
    setSearchNote(null);
    try {
      const res = await PluginManager.searchAll(q, { page: 1 });
      setSearchResults(res.items);
      if (res.items.length === 0) {
        setSearchNote(t('search.noMatch'));
      }
    } catch (err) {
      setSearchNote(err instanceof Error ? err.message : t('common.failed'));
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    if (mode !== 'search' || !pendingSearchQuery) return;
    const q = consumePendingSearchQuery();
    if (q) {
      void runSearch(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, pendingSearchQuery]);

  const rows: Array<TrackMeta | LocalTrack> =
    mode === 'search'
      ? searchResults
      : mode === 'favorites'
        ? favorites
        : cachedTracks;

  const title =
    mode === 'search'
      ? t('search.title')
      : mode === 'favorites'
        ? t('lib.myFavorites')
        : t('lib.offlineCache');

  const handlePlayRow = useCallback(
    (item: TrackMeta | LocalTrack) => {
      void playTrack(item, rows.length > 0 ? rows : [item]);
    },
    [playTrack, rows]
  );

  const handleOpenAction = useCallback((item: TrackMeta | LocalTrack) => {
    setActionTrack(item);
  }, []);

  const getItemLayout = useCallback(
    (_data: ArrayLike<TrackMeta | LocalTrack> | null | undefined, index: number) => ({
      length: TABLE_ROW_HEIGHT,
      offset: TABLE_ROW_HEIGHT * index,
      index,
    }),
    []
  );

  const renderRow = useCallback(
    ({ item, index }: { item: TrackMeta | LocalTrack; index: number }) => (
      <TableTrackRow
        item={item}
        index={index}
        isCurrent={currentTrackId === item.id}
        isFav={favoriteIdSet.has(item.id)}
        primaryColor={theme.primary}
        primarySoft={theme.primarySoft}
        surfaceSoft={theme.surfaceSoft}
        textPrimary={theme.textPrimary}
        textSecondary={theme.textSecondary}
        textMuted={theme.textMuted}
        borderColor={theme.border}
        coralColor={theme.coral}
        onPlay={handlePlayRow}
        onOpenAction={handleOpenAction}
      />
    ),
    [
      currentTrackId,
      favoriteIdSet,
      handleOpenAction,
      handlePlayRow,
      theme.border,
      theme.coral,
      theme.primary,
      theme.primarySoft,
      theme.surfaceSoft,
      theme.textMuted,
      theme.textPrimary,
      theme.textSecondary,
    ]
  );

  return (
    <View style={styles.root}>
      {/* Header Bar */}
      <View style={styles.headerRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text
            style={[
              styles.pageTitle,
              { color: theme.textPrimary, fontFamily: theme.fontHeading },
            ]}
          >
            {title}
          </Text>
          {rows.length > 0 ? (
            <Pressable
              onPress={() => handlePlayRow(rows[0])}
              style={[
                styles.playAllBtn,
                {
                  backgroundColor: theme.primary,
                  borderRadius: endfield ? 0 : 999,
                },
              ]}
            >
              <Ionicons name="play" size={14} color={theme.textOnPrimary} />
              <Text
                style={{
                  color: theme.textOnPrimary,
                  fontSize: 12.5,
                  fontWeight: '800',
                }}
              >
                {t('common.playAll')} ({rows.length})
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {mode === 'search' ? (
        <View style={styles.searchSection}>
          <View
            style={[
              styles.searchBar,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                borderRadius: endfield ? 0 : 14,
              },
            ]}
          >
            <Ionicons name="search" size={18} color={theme.primary} />
            <TextInput
              style={[styles.searchInput, { color: theme.textPrimary }]}
              value={query}
              onChangeText={setQuery}
              placeholder={t('search.placeholder')}
              placeholderTextColor={theme.textMuted}
              returnKeyType="search"
              onSubmitEditing={() => void runSearch()}
            />
            {query ? (
              <Pressable onPress={() => setQuery('')} hitSlop={8}>
                <Ionicons name="close-circle" size={18} color={theme.textMuted} />
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => void runSearch()}
              style={[
                styles.searchSubmitBtn,
                {
                  backgroundColor: theme.primary,
                  borderRadius: endfield ? 0 : 10,
                },
              ]}
            >
              <Text
                style={{
                  color: theme.textOnPrimary,
                  fontSize: 13,
                  fontWeight: '800',
                }}
              >
                {t('common.search')}
              </Text>
            </Pressable>
          </View>

          {searchHistory.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
            >
              {searchHistory.slice(0, 10).map((h) => (
                <Pressable
                  key={h}
                  onPress={() => void runSearch(h)}
                  style={[
                    styles.historyChip,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                      borderRadius: endfield ? 0 : 999,
                    },
                  ]}
                >
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                    {h}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
        </View>
      ) : null}

      {/* Virtualized Wide Track Table */}
      <View
        style={[
          styles.tableContainer,
          {
            flex: 1,
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: endfield ? 0 : 18,
          },
        ]}
      >
        {searching ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={theme.primary} />
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              {t('search.scanning')}
            </Text>
          </View>
        ) : rows.length === 0 ? (
          <View style={styles.centerBox}>
            <Ionicons
              name={mode === 'search' ? 'search-outline' : 'musical-notes-outline'}
              size={36}
              color={theme.textMuted}
            />
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              {searchNote ||
                (mode === 'search'
                  ? t('tablet.searchEmptyHint')
                  : mode === 'favorites'
                    ? t('search.emptyFavorites')
                    : t('search.emptyCache'))}
            </Text>
          </View>
        ) : (
          <FlatList
            style={{ flex: 1 }}
            data={rows}
            keyExtractor={(item, idx) => `${item.id}_${idx}`}
            renderItem={renderRow}
            getItemLayout={getItemLayout}
            extraData={`${currentTrackId || ''}_${favoriteIdSet.size}`}
            initialNumToRender={16}
            maxToRenderPerBatch={12}
            windowSize={7}
            updateCellsBatchingPeriod={25}
            removeClippedSubviews
            showsVerticalScrollIndicator
            keyboardShouldPersistTaps="handled"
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
});

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 18,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pageTitle: {
    fontSize: 20,
    fontWeight: '900',
  },
  playAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  searchSection: {
    gap: 8,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    height: 46,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
  },
  searchSubmitBtn: {
    paddingHorizontal: 16,
    paddingVertical: 7,
  },
  historyChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderWidth: 1,
  },
  tableContainer: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    minHeight: 300,
  },
  centerBox: {
    paddingVertical: 72,
    alignItems: 'center',
    gap: 10,
  },
  emptyText: {
    fontSize: 13.5,
  },
  row: {
    height: TABLE_ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
  },
  rowIndex: {
    width: 26,
    textAlign: 'center',
    fontSize: 12.5,
    fontWeight: '700',
  },
  rowCover: {
    width: 40,
    height: 40,
    borderRadius: 8,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitleCol: {
    flex: 1.6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  sourceChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  rowArtist: {
    flex: 1,
    fontSize: 13,
  },
  rowDuration: {
    width: 46,
    textAlign: 'right',
    fontSize: 12,
  },
  rowIcon: {
    width: 30,
    alignItems: 'center',
  },
});
