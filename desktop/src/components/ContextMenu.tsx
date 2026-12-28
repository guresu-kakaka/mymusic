import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  Copy,
  Download,
  FolderOpen,
  Heart,
  ListPlus,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useDesktopStore } from '../store/useDesktopStore';
import { copyToClipboard } from '../utils/clipboard';
import { tFor } from '../i18n';

export const ContextMenu: React.FC = () => {
  const menu = useDesktopStore((s) => s.contextMenu);
  const setContextMenu = useDesktopStore((s) => s.setContextMenu);
  const lang = useDesktopStore((s) => s.settings.appLanguage);
  const favorites = useDesktopStore((s) => s.favorites);
  const playlists = useDesktopStore((s) => s.playlists);

  const playTrack = useDesktopStore((s) => s.playTrack);
  const insertNextInQueue = useDesktopStore((s) => s.insertNextInQueue);
  const toggleFavorite = useDesktopStore((s) => s.toggleFavorite);
  const addTracksToPlaylist = useDesktopStore((s) => s.addTracksToPlaylist);
  const downloadTrack = useDesktopStore((s) => s.downloadTrack);
  const removePlaylistRows = useDesktopStore((s) => s.removePlaylistRows);
  const removeCachedTrack = useDesktopStore((s) => s.removeCachedTrack);
  const setRematchTarget = useDesktopStore((s) => s.setRematchTarget);
  const showToast = useDesktopStore((s) => s.showToast);

  const [subPlaylistOpen, setSubPlaylistOpen] = useState(false);

  useEffect(() => {
    setSubPlaylistOpen(false);
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [menu, setContextMenu]);

  if (!menu) return null;
  const t = (k: Parameters<typeof tFor>[1]) => tFor(lang, k);
  const { track, playlistId, rowId, isCacheView } = menu;
  const isFav = favorites.some((f) => f.id === track.id);
  const filePath = track.localPath || track.cachedPath;

  return (
    <div
      className="context-menu"
      style={{ left: menu.x, top: menu.y }}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        className="context-menu-item"
        onClick={() => {
          void playTrack(track);
          setContextMenu(null);
        }}
      >
        <Play size={14} />
        <span>{t('menu.playNow')}</span>
      </button>

      <button
        className="context-menu-item"
        onClick={() => {
          insertNextInQueue(track);
          setContextMenu(null);
        }}
      >
        <ListPlus size={14} />
        <span>{t('menu.playNext')}</span>
      </button>

      <div className="context-divider" />

      <button
        className="context-menu-item"
        onClick={() => {
          void copyToClipboard(track.title).then((ok) => {
            if (ok) showToast(`已复制曲名：${track.title}`);
          });
          setContextMenu(null);
        }}
      >
        <Copy size={14} />
        <span>{t('menu.copyTitle')}</span>
      </button>

      <button
        className="context-menu-item"
        onClick={() => {
          void copyToClipboard(track.artist).then((ok) => {
            if (ok) showToast(`已复制作者：${track.artist}`);
          });
          setContextMenu(null);
        }}
      >
        <Copy size={14} />
        <span>{t('menu.copyArtist')}</span>
      </button>

      <button
        className="context-menu-item"
        onClick={() => {
          const combined = `${track.title} - ${track.artist}`;
          void copyToClipboard(combined).then((ok) => {
            if (ok) showToast(`已复制：${combined}`);
          });
          setContextMenu(null);
        }}
      >
        <Copy size={14} />
        <span>{t('menu.copyBoth')}</span>
      </button>

      <div className="context-divider" />

      <button
        className="context-menu-item"
        onClick={() => {
          void toggleFavorite(track);
          setContextMenu(null);
        }}
      >
        <Heart size={14} fill={isFav ? 'var(--coral)' : 'none'} color={isFav ? 'var(--coral)' : 'currentColor'} />
        <span>{isFav ? t('menu.unfavorite') : t('menu.favorite')}</span>
      </button>

      <div
        style={{ position: 'relative' }}
        onMouseEnter={() => setSubPlaylistOpen(true)}
        onMouseLeave={() => setSubPlaylistOpen(false)}
      >
        <button className="context-menu-item" style={{ justifyContent: 'space-between' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
            <Plus size={14} />
            <span>{t('menu.addToPlaylist')}</span>
          </span>
          <ChevronRight size={14} />
        </button>

        {subPlaylistOpen && (
          <div
            className="context-menu"
            style={{
              position: 'absolute',
              top: 0,
              left: menu.x > window.innerWidth - 420 ? -192 : '100%',
              minWidth: 186,
            }}
          >
            {playlists.length === 0 ? (
              <div style={{ padding: '6px 10px', fontSize: 12, color: 'var(--text-muted)' }}>
                请先新建歌单
              </div>
            ) : (
              playlists.map((pl) => (
                <button
                  key={pl.id}
                  className="context-menu-item"
                  onClick={() => {
                    void addTracksToPlaylist(pl.id, [track]);
                    setContextMenu(null);
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {pl.name}
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {!track.localPath && (
        <button
          className="context-menu-item"
          onClick={() => {
            void downloadTrack(track);
            setContextMenu(null);
          }}
        >
          <Download size={14} />
          <span>{t('menu.download')}</span>
        </button>
      )}

      {playlistId && rowId && (
        <button
          className="context-menu-item"
          onClick={() => {
            setRematchTarget({
              playlistId,
              rowId,
              track,
              rawTitle: track.title,
              rawArtist: track.artist,
            });
            setContextMenu(null);
          }}
        >
          <RefreshCw size={14} />
          <span>{t('menu.switchSource')}</span>
        </button>
      )}

      {filePath && (
        <button
          className="context-menu-item"
          onClick={() => {
            void window.onkyo?.openPathInExplorer(filePath);
            setContextMenu(null);
          }}
        >
          <FolderOpen size={14} />
          <span>{t('menu.revealFile')}</span>
        </button>
      )}

      {(playlistId && rowId) || isCacheView ? <div className="context-divider" /> : null}

      {playlistId && rowId && (
        <button
          className="context-menu-item danger"
          onClick={() => {
            setContextMenu(null);
            if (window.confirm(`确定将「${track.title}」从当前歌单中删除吗？`)) {
              void removePlaylistRows(playlistId, [rowId]);
            }
          }}
        >
          <Trash2 size={14} />
          <span>{t('menu.removeFromPlaylist')}</span>
        </button>
      )}

      {isCacheView && (
        <button
          className="context-menu-item danger"
          onClick={() => {
            setContextMenu(null);
            if (window.confirm(`确定删除《${track.title}》的本地缓存文件吗？`)) {
              void removeCachedTrack(track.id);
            }
          }}
        >
          <Trash2 size={14} />
          <span>{t('menu.removeCache')}</span>
        </button>
      )}
    </div>
  );
};
