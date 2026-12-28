import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Compass,
  Disc3,
  Download,
  Heart,
  ListMusic,
  Plus,
  Radio,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useDesktopStore } from '../store/useDesktopStore';
import { tFor } from '../i18n';

export const Sidebar: React.FC = () => {
  const lang = useDesktopStore((s) => s.settings.appLanguage);
  const currentRoute = useDesktopStore((s) => s.currentRoute);
  const navigate = useDesktopStore((s) => s.navigate);
  const playlists = useDesktopStore((s) => s.playlists);
  const favorites = useDesktopStore((s) => s.favorites);
  const cachedTracks = useDesktopStore((s) => s.cachedTracks);
  const localTracks = useDesktopStore((s) => s.localTracks);
  const recentHistory = useDesktopStore((s) => s.recentHistory);
  const setCreatePlaylistOpen = useDesktopStore((s) => s.setCreatePlaylistOpen);
  const setImportModalOpen = useDesktopStore((s) => s.setImportModalOpen);
  const deletePlaylist = useDesktopStore((s) => s.deletePlaylist);

  const [playlistsExpanded, setPlaylistsExpanded] = useState(true);
  const t = (k: Parameters<typeof tFor>[1], p?: Record<string, string | number>) => tFor(lang, k, p);

  const isRoute = (view: string, playlistId?: string) => {
    if (currentRoute.view !== view) return false;
    if (view === 'playlist' && playlistId) {
      return (currentRoute as { view: 'playlist'; playlistId: string }).playlistId === playlistId;
    }
    return true;
  };

  return (
    <aside className="sidebar">
      <div className="brand-bar drag-region">
        <img
          src="./app-icon.png"
          alt="Onkyo Unit 01"
          className="brand-emblem"
          style={{ objectFit: 'cover', padding: 0 }}
        />
        <div style={{ minWidth: 0 }}>
          <div className="brand-title">{t('app.title')}</div>
          <div className="brand-sub">ONKYO · DESKTOP</div>
        </div>
      </div>

      <div className="sidebar-scroll">
        {/* Online Music Section (QQ Music style) */}
        <div className="nav-section-label">{t('nav.onlineMusic')}</div>

        <button
          className={`nav-item ${isRoute('recommend') ? 'active' : ''}`}
          onClick={() => navigate({ view: 'recommend' })}
        >
          <Sparkles size={16} />
          <span>{t('nav.recommend')}</span>
        </button>

        <button
          className={`nav-item ${isRoute('podcast') ? 'active' : ''}`}
          onClick={() => navigate({ view: 'podcast' })}
        >
          <Radio size={16} />
          <span>播客</span>
        </button>

        <button
          className={`nav-item ${isRoute('discover') ? 'active' : ''}`}
          onClick={() => navigate({ view: 'discover', category: 'chinese' })}
        >
          <Compass size={16} />
          <span>{t('nav.discover')}</span>
        </button>

        <button
          className={`nav-item ${isRoute('foryou') ? 'active' : ''}`}
          onClick={() => navigate({ view: 'foryou' })}
        >
          <Disc3 size={16} />
          <span>{t('nav.foryou')}</span>
        </button>

        <button
          className={`nav-item ${isRoute('search') ? 'active' : ''}`}
          onClick={() => navigate({ view: 'search' })}
        >
          <Search size={16} />
          <span>{t('nav.search')}</span>
        </button>

        {/* My Music Section */}
        <div className="nav-section-label" style={{ marginTop: 8 }}>
          {t('nav.myMusic')}
        </div>

        <button
          className={`nav-item ${isRoute('favorites') ? 'active' : ''}`}
          onClick={() => navigate({ view: 'favorites' })}
        >
          <Heart size={16} />
          <span>{t('nav.favorites')}</span>
          <span className="nav-count">{favorites.length}</span>
        </button>

        <button
          className={`nav-item ${isRoute('local') ? 'active' : ''}`}
          onClick={() => navigate({ view: 'local' })}
        >
          <Download size={16} />
          <span>{t('nav.local')}</span>
          <span className="nav-count">{cachedTracks.length + localTracks.length}</span>
        </button>

        <button
          className={`nav-item ${isRoute('recent') ? 'active' : ''}`}
          onClick={() => navigate({ view: 'recent' })}
        >
          <Clock size={16} />
          <span>{t('nav.recent')}</span>
          <span className="nav-count">{recentHistory.length}</span>
        </button>

        {/* Created / Imported Playlists Section */}
        <div className="nav-section-label" style={{ marginTop: 10 }}>
          <span
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}
            onClick={() => setPlaylistsExpanded((v) => !v)}
          >
            {playlistsExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            {t('nav.createdPlaylists')} ({playlists.length})
          </span>
          <span style={{ display: 'inline-flex', gap: 2 }}>
            <button
              className="icon-btn"
              style={{ width: 24, height: 24 }}
              title={t('nav.newPlaylist')}
              onClick={() => setCreatePlaylistOpen(true)}
            >
              <Plus size={14} />
            </button>
            <button
              className="icon-btn"
              style={{ width: 24, height: 24 }}
              title={t('nav.importPlaylist')}
              onClick={() => setImportModalOpen(true)}
            >
              <Upload size={13} />
            </button>
          </span>
        </div>

        {playlistsExpanded && (
          <div>
            {playlists.length === 0 ? (
              <div
                style={{
                  fontSize: 12,
                  color: 'var(--text-muted)',
                  padding: '8px 10px',
                  lineHeight: 1.5,
                }}
              >
                点击上方 + 新建或导入外部歌单
              </div>
            ) : (
              playlists.map((pl) => (
                <div className="playlist-nav-row" key={pl.id}>
                  <button
                    className={`nav-item ${isRoute('playlist', pl.id) ? 'active' : ''}`}
                    style={{ paddingRight: 34 }}
                    onClick={() => navigate({ view: 'playlist', playlistId: pl.id })}
                  >
                    <ListMusic size={15} style={{ flexShrink: 0 }} />
                    <span
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {pl.name}
                    </span>
                  </button>
                  <button
                    className="pl-del-btn"
                    title="删除歌单"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (window.confirm(`确定删除歌单「${pl.name}」吗？`)) {
                        void deletePlaylist(pl.id);
                      }
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
