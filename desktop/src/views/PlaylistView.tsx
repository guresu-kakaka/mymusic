import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  Edit3,
  Heart,
  ListMusic,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { useDesktopStore } from '../store/useDesktopStore';
import { TrackTable, TrackTableRowEntry } from '../components/TrackTable';
import { TrackItem } from '../types';

interface PlaylistViewProps {
  mode: 'playlist' | 'favorites' | 'recent';
  playlistId?: string;
}

export const PlaylistView: React.FC<PlaylistViewProps> = ({ mode, playlistId }) => {
  const playlists = useDesktopStore((s) => s.playlists);
  const favorites = useDesktopStore((s) => s.favorites);
  const recentHistory = useDesktopStore((s) => s.recentHistory);
  const playTrack = useDesktopStore((s) => s.playTrack);
  const addFavoritesBatch = useDesktopStore((s) => s.addFavoritesBatch);
  const addTracksToPlaylist = useDesktopStore((s) => s.addTracksToPlaylist);
  const removePlaylistRows = useDesktopStore((s) => s.removePlaylistRows);
  const renamePlaylist = useDesktopStore((s) => s.renamePlaylist);
  const deletePlaylist = useDesktopStore((s) => s.deletePlaylist);
  const clearHistory = useDesktopStore((s) => s.clearHistory);

  const [batchMode, setBatchMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [batchTargetPl, setBatchTargetPl] = useState(false);

  const playlist = mode === 'playlist' ? playlists.find((p) => p.id === playlistId) : undefined;

  const rows: TrackTableRowEntry[] = useMemo(() => {
    if (mode === 'favorites') {
      return favorites.map((t) => ({
        key: t.id,
        track: t,
        rawTitle: t.title,
        rawArtist: t.artist,
        rawDurationMs: t.durationMs,
      }));
    }
    if (mode === 'recent') {
      return recentHistory.map((t, i) => ({
        key: `${t.id}_${i}`,
        track: t,
        rawTitle: t.title,
        rawArtist: t.artist,
        rawDurationMs: t.durationMs,
      }));
    }
    if (playlist) {
      return playlist.items.map((r) => ({
        key: r.rowId,
        rowId: r.rowId,
        track: r.track,
        rawTitle: r.rawTitle,
        rawArtist: r.rawArtist,
        rawDurationMs: r.rawDurationMs,
        matchStatus: r.matchStatus,
      }));
    }
    return [];
  }, [mode, favorites, recentHistory, playlist]);

  const playableTracks: TrackItem[] = rows
    .map((r) => r.track)
    .filter((x): x is TrackItem => Boolean(x));

  const title =
    mode === 'favorites'
      ? '我喜欢的音乐'
      : mode === 'recent'
        ? '最近播放'
        : playlist?.name || '歌单';

  const coverUrl =
    mode === 'playlist'
      ? playlist?.coverUrl || playableTracks[0]?.coverUrl
      : playableTracks[0]?.coverUrl;

  const toggleSelect = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedKeys.size >= rows.length) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(rows.map((r) => r.key)));
    }
  };

  const selectedEntries = rows.filter((r) => selectedKeys.has(r.key));
  const selectedTracks = selectedEntries
    .map((r) => r.track)
    .filter((x): x is TrackItem => Boolean(x));

  const exitBatch = () => {
    setBatchMode(false);
    setSelectedKeys(new Set());
    setBatchTargetPl(false);
  };

  return (
    <div>
      {/* QQ Music Style Playlist Header Banner */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 22,
          padding: 22,
          borderRadius: 'var(--radius-card)',
          border: '1px solid var(--border)',
          background: 'var(--surface)',
          marginBottom: 20,
        }}
      >
        <div
          style={{
            width: 128,
            height: 128,
            borderRadius: 'var(--radius-card)',
            overflow: 'hidden',
            background: 'var(--primary-soft)',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 10px 28px rgba(0,0,0,0.16)',
          }}
        >
          {coverUrl ? (
            <img src={coverUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : mode === 'favorites' ? (
            <Heart size={42} color="var(--coral)" fill="var(--coral)" />
          ) : (
            <ListMusic size={42} color="var(--primary)" />
          )}
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h1 style={{ margin: 0, fontSize: 24, fontFamily: 'var(--font-heading)' }}>{title}</h1>
            {mode === 'playlist' && playlist && (
              <button
                className="icon-btn"
                title="重命名歌单"
                onClick={() => {
                  const next = window.prompt('重命名歌单', playlist.name);
                  if (next && next.trim()) void renamePlaylist(playlist.id, next.trim());
                }}
              >
                <Edit3 size={15} />
              </button>
            )}
          </div>

          <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 6 }}>
            共 {rows.length} 首曲目
            {mode === 'playlist' && ` · 可播放 ${playableTracks.length} 首`}
            {mode === 'playlist' && playlist?.originPlatform !== 'local' && ` · 来源：${playlist?.originPlatform.toUpperCase()}`}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
            <button
              className="btn-primary"
              disabled={playableTracks.length === 0}
              onClick={() => playableTracks[0] && void playTrack(playableTracks[0], playableTracks)}
            >
              <Play size={15} fill="currentColor" />
              <span>播放全部</span>
            </button>

            <button
              className="btn-secondary"
              onClick={() => (batchMode ? exitBatch() : setBatchMode(true))}
            >
              <CheckSquare size={15} />
              <span>{batchMode ? '退出批量操作' : '批量操作'}</span>
            </button>

            {mode === 'recent' && rows.length > 0 && (
              <button
                className="btn-secondary"
                onClick={() => window.confirm('确定清空最近播放记录吗？') && void clearHistory()}
              >
                <Trash2 size={15} />
                <span>清空历史</span>
              </button>
            )}

            {mode === 'playlist' && playlist && (
              <button
                className="btn-danger"
                onClick={() =>
                  window.confirm(`确定删除歌单「${playlist.name}」吗？`) && void deletePlaylist(playlist.id)
                }
              >
                <Trash2 size={15} />
                <span>删除歌单</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Batch Multi-Select Toolbar (QQ Music Signature) */}
      {batchMode && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '10px 16px',
            marginBottom: 14,
            borderRadius: 'var(--radius-btn)',
            background: 'var(--primary-soft)',
            border: '1px solid var(--border-strong)',
          }}
        >
          <button className="btn-secondary" style={{ height: 30, fontSize: 12 }} onClick={toggleAll}>
            {selectedKeys.size >= rows.length ? '取消全选' : '全选'} ({selectedKeys.size}/{rows.length})
          </button>

          <button
            className="btn-secondary"
            style={{ height: 30, fontSize: 12 }}
            disabled={selectedTracks.length === 0}
            onClick={() => {
              void addFavoritesBatch(selectedTracks);
              exitBatch();
            }}
          >
            <Heart size={13} />
            <span>加入我喜欢</span>
          </button>

          <div style={{ position: 'relative' }}>
            <button
              className="btn-secondary"
              style={{ height: 30, fontSize: 12 }}
              disabled={selectedTracks.length === 0}
              onClick={() => setBatchTargetPl((v) => !v)}
            >
              <Plus size={13} />
              <span>添加到歌单</span>
            </button>
            {batchTargetPl && (
              <div className="context-menu" style={{ position: 'absolute', top: 36, left: 0 }}>
                {playlists.map((pl) => (
                  <button
                    key={pl.id}
                    className="context-menu-item"
                    onClick={() => {
                      void addTracksToPlaylist(pl.id, selectedTracks);
                      exitBatch();
                    }}
                  >
                    {pl.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {mode === 'playlist' && playlist && (
            <button
              className="btn-danger"
              style={{ height: 30, fontSize: 12 }}
              disabled={selectedEntries.length === 0}
              onClick={() => {
                const rowIds = selectedEntries
                  .map((e) => e.rowId)
                  .filter((id): id is string => Boolean(id));
                if (rowIds.length > 0 && window.confirm(`确定从歌单删除选中的 ${rowIds.length} 首歌曲吗？`)) {
                  void removePlaylistRows(playlist.id, rowIds);
                  exitBatch();
                }
              }}
            >
              <Trash2 size={13} />
              <span>从歌单移除 ({selectedEntries.length})</span>
            </button>
          )}
        </div>
      )}

      <TrackTable
        rows={rows}
        playlistId={mode === 'playlist' ? playlist?.id : undefined}
        batchMode={batchMode}
        selectedKeys={selectedKeys}
        onToggleSelect={toggleSelect}
        onRemoveRow={
          mode === 'playlist' && playlist
            ? (rowId, trackTitle) => {
                if (window.confirm(`确定将「${trackTitle}」从歌单「${playlist.name}」中删除吗？`)) {
                  void removePlaylistRows(playlist.id, [rowId]);
                }
              }
            : undefined
        }
        emptyText={
          mode === 'favorites'
            ? '还没有收藏的歌曲，点击任意歌曲旁的红心即可加入'
            : mode === 'recent'
              ? '还没有播放记录，去首页或搜索页播放一首歌吧'
              : '该歌单还没有歌曲，可在搜索页或推荐页右键添加到此歌单'
        }
      />
    </div>
  );
};
