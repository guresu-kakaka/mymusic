import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { LocalTrack, Playlist, PlaylistTrackItem } from '@/types';
import { PlaylistRepo } from '@/db/repositories';
import { useAppStore } from '@/store/useAppStore';
import { formatDurationMs } from '@/theme/tokens';
import { getCardShadow, isEndfieldTheme, useTheme } from '@/theme/themes';
import { useI18n } from '@/i18n';
import { TrackActionSheetModal } from '@/components/TrackActionSheetModal';

interface TabletPlaylistsViewProps {
  onOpenImport: () => void;
}

type PlayablePlaylistItem = PlaylistTrackItem & { track: LocalTrack };

const TRACK_ROW_HEIGHT = 48;
const QUEUE_ROW_HEIGHT = 54;

interface PlaylistTrackRowProps {
  item: PlayablePlaylistItem;
  index: number;
  isCurrent: boolean;
  primaryColor: string;
  primarySoft: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  borderColor: string;
  onPlay: (track: LocalTrack) => void;
  onOpenMenu: (item: PlayablePlaylistItem) => void;
  onRemove: (item: PlayablePlaylistItem) => void;
}

const PlaylistTrackRow: React.FC<PlaylistTrackRowProps> = React.memo(
  ({
    item,
    index,
    isCurrent,
    primaryColor,
    primarySoft,
    textPrimary,
    textSecondary,
    textMuted,
    borderColor,
    onPlay,
    onOpenMenu,
    onRemove,
  }) => {
    const track = item.track;
    return (
      <Pressable
        onPress={() => onPlay(track)}
        style={[
          styles.trackRow,
          {
            backgroundColor: isCurrent ? primarySoft : 'transparent',
            borderBottomColor: borderColor,
          },
        ]}
      >
        <Text
          style={[
            styles.rowIdx,
            { color: isCurrent ? primaryColor : textMuted },
          ]}
        >
          {isCurrent ? '▶' : index + 1}
        </Text>
        <View style={{ flex: 1.5 }}>
          <Text
            style={[
              styles.rowTitle,
              { color: isCurrent ? primaryColor : textPrimary },
            ]}
            numberOfLines={1}
          >
            {track.title}
          </Text>
        </View>
        <Text
          style={[styles.rowArtist, { color: textSecondary }]}
          numberOfLines={1}
        >
          {track.artist}
        </Text>
        <Text style={[styles.rowDur, { color: textMuted }]}>
          {track.durationMs > 0 ? formatDurationMs(track.durationMs) : '--:--'}
        </Text>
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            onOpenMenu(item);
          }}
          hitSlop={8}
          style={{ padding: 4 }}
        >
          <Ionicons name="ellipsis-vertical" size={16} color={textSecondary} />
        </Pressable>
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            onRemove(item);
          }}
          hitSlop={8}
          style={{ padding: 4 }}
        >
          <Ionicons name="trash-outline" size={16} color={textMuted} />
        </Pressable>
      </Pressable>
    );
  }
);

interface QueueTrackRowProps {
  track: LocalTrack;
  active: boolean;
  primaryColor: string;
  primarySoft: string;
  surfaceSoft: string;
  textPrimary: string;
  textMuted: string;
  radius: number;
  onPlay: (track: LocalTrack) => void;
}

const QueueTrackRow: React.FC<QueueTrackRowProps> = React.memo(
  ({
    track,
    active,
    primaryColor,
    primarySoft,
    surfaceSoft,
    textPrimary,
    textMuted,
    radius,
    onPlay,
  }) => (
    <View style={styles.queueRowOuter}>
      <Pressable
        onPress={() => onPlay(track)}
        style={[
          styles.queueRow,
          {
            backgroundColor: active ? primarySoft : surfaceSoft,
            borderRadius: radius,
          },
        ]}
      >
        <View style={{ flex: 1 }}>
          <Text
            style={[
              styles.queueTitle,
              { color: active ? primaryColor : textPrimary },
            ]}
            numberOfLines={1}
          >
            {track.title}
          </Text>
          <Text
            style={[styles.queueArtist, { color: textMuted }]}
            numberOfLines={1}
          >
            {track.artist}
          </Text>
        </View>
      </Pressable>
    </View>
  )
);

export const TabletPlaylistsView: React.FC<TabletPlaylistsViewProps> = React.memo(({
  onOpenImport,
}) => {
  const theme = useTheme();
  const { t } = useI18n();
  const cardShadow = getCardShadow(theme);
  const endfield = isEndfieldTheme(theme);

  const playlists = useAppStore((s) => s.playlists);
  const queue = useAppStore((s) => s.queue);
  const currentTrackId = useAppStore((s) => s.currentTrack?.id ?? null);
  const refreshLibrary = useAppStore((s) => s.refreshLibrary);
  const playTrack = useAppStore((s) => s.playTrack);

  const [selectedPlaylist, setSelectedPlaylist] = useState<Playlist | null>(null);
  const [playlistItems, setPlaylistItems] = useState<PlaylistTrackItem[]>([]);
  const [loadingTracks, setLoadingTracks] = useState(false);

  const [createVisible, setCreateVisible] = useState(false);
  const [newName, setNewName] = useState('');
  const [actionItem, setActionItem] = useState<PlayablePlaylistItem | null>(null);

  const playableItems = useMemo(
    () =>
      playlistItems.filter(
        (it): it is PlayablePlaylistItem => Boolean(it.track)
      ),
    [playlistItems]
  );
  const tracks = useMemo(
    () => playableItems.map((it) => it.track),
    [playableItems]
  );

  const loadPlaylistTracks = useCallback(async (pl: Playlist) => {
    setSelectedPlaylist(pl);
    setLoadingTracks(true);
    try {
      const items = await PlaylistRepo.getTracks(pl.id);
      setPlaylistItems(items);
    } finally {
      setLoadingTracks(false);
    }
  }, []);

  useEffect(() => {
    if (selectedPlaylist) {
      const stillExists = playlists.find((p) => p.id === selectedPlaylist.id);
      if (!stillExists) {
        setSelectedPlaylist(null);
        setPlaylistItems([]);
      }
    }
  }, [playlists, selectedPlaylist]);

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name) return;
    await PlaylistRepo.create({ name, originPlatform: 'local' });
    await refreshLibrary();
    setNewName('');
    setCreateVisible(false);
  };

  const handleDeletePlaylist = (pl: Playlist) => {
    Alert.alert(
      t('lib.deletePlaylistTitle'),
      t('lib.deletePlaylistConfirm', { name: pl.name }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            await PlaylistRepo.remove(pl.id);
            await refreshLibrary();
            if (selectedPlaylist?.id === pl.id) {
              setSelectedPlaylist(null);
              setPlaylistItems([]);
            }
          },
        },
      ]
    );
  };

  const removeItemById = useCallback(
    async (itemId: number) => {
      await PlaylistRepo.removeItem(itemId);
      setPlaylistItems((prev) => prev.filter((it) => it.id !== itemId));
      await refreshLibrary();
    },
    [refreshLibrary]
  );

  const confirmRemoveItem = useCallback(
    (item: PlayablePlaylistItem) => {
      Alert.alert(
        t('playlist.removeTrackTitle'),
        t('playlist.removeTrackConfirm', { title: item.track.title }),
        [
          { text: t('common.cancel'), style: 'cancel' },
          {
            text: t('common.delete'),
            style: 'destructive',
            onPress: async () => {
              try {
                await removeItemById(item.id);
              } catch (err) {
                Alert.alert(
                  t('common.failed'),
                  err instanceof Error ? err.message : t('common.failed')
                );
              }
            },
          },
        ]
      );
    },
    [removeItemById, t]
  );

  const handlePlayPlaylistTrack = useCallback(
    (track: LocalTrack) => {
      void playTrack(track, tracks);
    },
    [playTrack, tracks]
  );

  const handlePlayQueueTrack = useCallback(
    (track: LocalTrack) => {
      void playTrack(track, queue);
    },
    [playTrack, queue]
  );

  const handleOpenMenu = useCallback((item: PlayablePlaylistItem) => {
    setActionItem(item);
  }, []);

  const getTrackItemLayout = useCallback(
    (_data: ArrayLike<PlayablePlaylistItem> | null | undefined, index: number) => ({
      length: TRACK_ROW_HEIGHT,
      offset: TRACK_ROW_HEIGHT * index,
      index,
    }),
    []
  );

  const getQueueItemLayout = useCallback(
    (_data: ArrayLike<LocalTrack> | null | undefined, index: number) => ({
      length: QUEUE_ROW_HEIGHT,
      offset: QUEUE_ROW_HEIGHT * index,
      index,
    }),
    []
  );

  const renderPlaylistTrack = useCallback(
    ({ item, index }: { item: PlayablePlaylistItem; index: number }) => (
      <PlaylistTrackRow
        item={item}
        index={index}
        isCurrent={currentTrackId === item.track.id}
        primaryColor={theme.primary}
        primarySoft={theme.primarySoft}
        textPrimary={theme.textPrimary}
        textSecondary={theme.textSecondary}
        textMuted={theme.textMuted}
        borderColor={theme.border}
        onPlay={handlePlayPlaylistTrack}
        onOpenMenu={handleOpenMenu}
        onRemove={confirmRemoveItem}
      />
    ),
    [
      confirmRemoveItem,
      currentTrackId,
      handleOpenMenu,
      handlePlayPlaylistTrack,
      theme.border,
      theme.primary,
      theme.primarySoft,
      theme.textMuted,
      theme.textPrimary,
      theme.textSecondary,
    ]
  );

  const renderQueueTrack = useCallback(
    ({ item }: { item: LocalTrack }) => (
      <QueueTrackRow
        track={item}
        active={currentTrackId === item.id}
        primaryColor={theme.primary}
        primarySoft={theme.primarySoft}
        surfaceSoft={theme.surfaceSoft}
        textPrimary={theme.textPrimary}
        textMuted={theme.textMuted}
        radius={endfield ? 0 : 10}
        onPlay={handlePlayQueueTrack}
      />
    ),
    [
      currentTrackId,
      endfield,
      handlePlayQueueTrack,
      theme.primary,
      theme.primarySoft,
      theme.surfaceSoft,
      theme.textMuted,
      theme.textPrimary,
    ]
  );

  // Mode B: 3-Column Playlist Editor & Queue View (Image 3 inspired)
  if (selectedPlaylist) {
    return (
      <View style={styles.editorRoot}>
        {/* Left Column: My Playlists Switcher */}
        <View
          style={[
            styles.editorLeft,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: endfield ? 0 : 16,
            },
          ]}
        >
          <View style={styles.colHeader}>
            <Pressable
              onPress={() => setSelectedPlaylist(null)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
            >
              <Ionicons name="chevron-back" size={16} color={theme.primary} />
              <Text style={[styles.colTitle, { color: theme.textPrimary }]}>
                {t('lib.myPlaylists')}
              </Text>
            </Pressable>
            <Pressable onPress={() => setCreateVisible(true)} hitSlop={8}>
              <Ionicons name="add" size={20} color={theme.primary} />
            </Pressable>
          </View>
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ gap: 6 }}
            showsVerticalScrollIndicator={false}
          >
            {playlists.map((pl) => {
              const active = pl.id === selectedPlaylist.id;
              return (
                <Pressable
                  key={pl.id}
                  onPress={() => void loadPlaylistTracks(pl)}
                  style={[
                    styles.sidePlRow,
                    {
                      backgroundColor: active ? theme.primarySoft : 'transparent',
                      borderColor: active ? theme.primary : 'transparent',
                      borderRadius: endfield ? 0 : 10,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.sidePlCover,
                      { backgroundColor: theme.surfaceSoft },
                    ]}
                  >
                    {pl.coverUrl ? (
                      <Image
                        source={{ uri: pl.coverUrl }}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                      />
                    ) : (
                      <Ionicons name="musical-notes" size={16} color={theme.primary} />
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.sidePlName,
                        { color: active ? theme.primary : theme.textPrimary },
                      ]}
                      numberOfLines={1}
                    >
                      {pl.name}
                    </Text>
                    <Text style={[styles.sidePlMeta, { color: theme.textMuted }]}>
                      {t('common.songsCount', { count: pl.trackCount ?? 0 })}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Center Column: Active Playlist Track Table */}
        <View
          style={[
            styles.editorCenter,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: endfield ? 0 : 16,
            },
          ]}
        >
          <View style={styles.plBannerRow}>
            <View
              style={[
                styles.plBannerCover,
                { backgroundColor: theme.surfaceSoft },
              ]}
            >
              {selectedPlaylist.coverUrl ? (
                <Image
                  source={{ uri: selectedPlaylist.coverUrl }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                />
              ) : (
                <Ionicons name="disc" size={28} color={theme.primary} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.plBannerTitle,
                  { color: theme.textPrimary, fontFamily: theme.fontHeading },
                ]}
                numberOfLines={1}
              >
                {selectedPlaylist.name}
              </Text>
              <Text style={[styles.plBannerSub, { color: theme.textSecondary }]}>
                {t('lib.clickToPlay', { count: tracks.length })}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                if (tracks.length > 0) void playTrack(tracks[0], tracks);
              }}
              style={[
                styles.actionPill,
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
                  fontSize: 12,
                  fontWeight: '800',
                }}
              >
                {t('common.playAll')}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => handleDeletePlaylist(selectedPlaylist)}
              hitSlop={8}
              style={{ padding: 6 }}
            >
              <Ionicons name="trash-outline" size={18} color={theme.textMuted} />
            </Pressable>
          </View>

          {loadingTracks ? (
            <View style={styles.centerBox}>
              <ActivityIndicator color={theme.primary} />
            </View>
          ) : playableItems.length === 0 ? (
            <View style={styles.centerBox}>
              <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                {t('lib.playlistEmptyTracks')}
              </Text>
            </View>
          ) : (
            <FlatList
              style={{ flex: 1 }}
              data={playableItems}
              keyExtractor={(item) => String(item.id)}
              renderItem={renderPlaylistTrack}
              getItemLayout={getTrackItemLayout}
              extraData={currentTrackId}
              initialNumToRender={18}
              maxToRenderPerBatch={14}
              windowSize={7}
              updateCellsBatchingPeriod={25}
              removeClippedSubviews
              showsVerticalScrollIndicator
              keyboardShouldPersistTaps="handled"
            />
          )}
        </View>

        {/* Right Column: Live Play Queue */}
        <View
          style={[
            styles.editorRight,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: endfield ? 0 : 16,
            },
          ]}
        >
          <View style={styles.colHeader}>
            <Text style={[styles.colTitle, { color: theme.textPrimary }]}>
              {t('tablet.queueTitle')}
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 11.5 }}>
              {t('common.songsCount', { count: queue.length })}
            </Text>
          </View>
          {queue.length === 0 ? (
            <Text
              style={{
                color: theme.textMuted,
                fontSize: 12,
                textAlign: 'center',
                marginTop: 28,
              }}
            >
              {t('tablet.queueEmptyShort')}
            </Text>
          ) : (
            <FlatList
              style={{ flex: 1 }}
              data={queue}
              keyExtractor={(q, i) => `${q.id}_${i}`}
              renderItem={renderQueueTrack}
              getItemLayout={getQueueItemLayout}
              extraData={currentTrackId}
              initialNumToRender={16}
              maxToRenderPerBatch={12}
              windowSize={5}
              updateCellsBatchingPeriod={25}
              removeClippedSubviews
              showsVerticalScrollIndicator={false}
            />
          )}
        </View>

        <TrackActionSheetModal
          visible={Boolean(actionItem)}
          track={actionItem?.track ?? null}
          playlistName={selectedPlaylist.name}
          onRemoveFromPlaylist={
            actionItem ? () => removeItemById(actionItem.id) : undefined
          }
          onClose={() => setActionItem(null)}
        />
      </View>
    );
  }

  // Mode A: Playlist Grid View (Image 2 inspired)
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={styles.gridContent}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.gridHeader}>
        <View>
          <Text
            style={[
              styles.pageTitle,
              { color: theme.textPrimary, fontFamily: theme.fontHeading },
            ]}
          >
            {t('lib.myPlaylists')}
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 12.5, marginTop: 2 }}>
            {t('lib.playlistSubHint', { count: playlists.length })}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable
            onPress={onOpenImport}
            style={[
              styles.actionPill,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                borderWidth: 1,
                borderRadius: endfield ? 0 : 999,
              },
            ]}
          >
            <Ionicons name="cloud-download-outline" size={15} color={theme.primary} />
            <Text style={{ color: theme.textPrimary, fontSize: 12.5, fontWeight: '700' }}>
              {t('lib.importExternal')}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setCreateVisible(true)}
            style={[
              styles.actionPill,
              {
                backgroundColor: theme.primary,
                borderRadius: endfield ? 0 : 999,
              },
            ]}
          >
            <Ionicons name="add" size={16} color={theme.textOnPrimary} />
            <Text
              style={{
                color: theme.textOnPrimary,
                fontSize: 12.5,
                fontWeight: '800',
              }}
            >
              {t('lib.createPlaylist')}
            </Text>
          </Pressable>
        </View>
      </View>

      {playlists.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: endfield ? 0 : 18,
            },
          ]}
        >
          <Ionicons name="albums-outline" size={36} color={theme.primary} />
          <Text style={{ color: theme.textPrimary, fontSize: 15, fontWeight: '700' }}>
            {t('lib.noPlaylists')}
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 12.5 }}>
            {t('lib.noPlaylistsHint')}
          </Text>
        </View>
      ) : (
        <View style={styles.cardsWrap}>
          {playlists.map((pl) => (
            <Pressable
              key={pl.id}
              onPress={() => void loadPlaylistTracks(pl)}
              style={[
                styles.plCard,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                  borderRadius: endfield ? 0 : 16,
                },
                cardShadow,
              ]}
            >
              <View
                style={[
                  styles.plCardCover,
                  { backgroundColor: theme.surfaceSoft },
                ]}
              >
                {pl.coverUrl ? (
                  <Image
                    source={{ uri: pl.coverUrl }}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                  />
                ) : (
                  <Ionicons name="musical-notes" size={32} color={theme.primary} />
                )}
              </View>
              <View style={styles.plCardBody}>
                <Text
                  style={[styles.plCardName, { color: theme.textPrimary }]}
                  numberOfLines={1}
                >
                  {pl.name}
                </Text>
                <Text style={[styles.plCardMeta, { color: theme.textSecondary }]}>
                  {t('common.tracksCount', { count: pl.trackCount ?? 0 })}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      )}

      {/* Create Playlist Modal */}
      <Modal
        visible={createVisible}
        transparent
        animationType="none"
        onRequestClose={() => setCreateVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setCreateVisible(false)}
          />
          <View
            style={[
              styles.modalBox,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.borderStrong,
                borderRadius: endfield ? 0 : 18,
              },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              {t('lib.newLocalPlaylist')}
            </Text>
            <TextInput
              style={[
                styles.modalInput,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
              value={newName}
              onChangeText={setNewName}
              placeholder={t('lib.playlistNamePlaceholder')}
              placeholderTextColor={theme.textMuted}
              autoFocus
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
              <Pressable
                onPress={() => setCreateVisible(false)}
                style={[
                  styles.actionPill,
                  { backgroundColor: theme.surfaceSoft, borderRadius: 999 },
                ]}
              >
                <Text style={{ color: theme.textSecondary, fontWeight: '700' }}>
                  {t('common.cancel')}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => void handleCreate()}
                style={[
                  styles.actionPill,
                  { backgroundColor: theme.primary, borderRadius: 999 },
                ]}
              >
                <Text style={{ color: theme.textOnPrimary, fontWeight: '800' }}>
                  {t('common.create')}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
});

const styles = StyleSheet.create({
  gridContent: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
    gap: 16,
  },
  gridHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pageTitle: {
    fontSize: 20,
    fontWeight: '900',
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  emptyCard: {
    borderWidth: 1,
    padding: 40,
    alignItems: 'center',
    gap: 8,
  },
  cardsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  plCard: {
    width: '23.2%',
    borderWidth: 1,
    overflow: 'hidden',
  },
  plCardCover: {
    width: '100%',
    aspectRatio: 1.05,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plCardBody: {
    padding: 10,
    gap: 2,
  },
  plCardName: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  plCardMeta: {
    fontSize: 11.5,
  },
  editorRoot: {
    flex: 1,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 16,
  },
  editorLeft: {
    width: '22%',
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  editorCenter: {
    flex: 1,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  editorRight: {
    width: '25%',
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  colHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  colTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  sidePlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 7,
    borderWidth: 1,
  },
  sidePlCover: {
    width: 34,
    height: 34,
    borderRadius: 6,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sidePlName: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  sidePlMeta: {
    fontSize: 10.5,
  },
  plBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  plBannerCover: {
    width: 54,
    height: 54,
    borderRadius: 10,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  plBannerTitle: {
    fontSize: 17,
    fontWeight: '900',
  },
  plBannerSub: {
    fontSize: 12,
    marginTop: 2,
  },
  centerBox: {
    paddingVertical: 48,
    alignItems: 'center',
  },
  trackRow: {
    height: TRACK_ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
  },
  rowIdx: {
    width: 28,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '700',
  },
  rowTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  rowArtist: {
    flex: 1,
    fontSize: 12.5,
  },
  rowDur: {
    width: 44,
    textAlign: 'right',
    fontSize: 11.5,
  },
  queueRowOuter: {
    height: QUEUE_ROW_HEIGHT,
    paddingBottom: 6,
  },
  queueRow: {
    flex: 1,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  queueTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  queueArtist: {
    fontSize: 11,
    marginTop: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(10,12,18,0.52)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBox: {
    width: 360,
    borderWidth: 1,
    padding: 20,
    gap: 14,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  modalInput: {
    height: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
  },
});
