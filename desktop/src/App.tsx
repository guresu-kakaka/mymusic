import React, { useEffect } from 'react';
import { useDesktopStore } from './store/useDesktopStore';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { PlayerBar } from './components/PlayerBar';
import { QueueDrawer } from './components/QueueDrawer';
import { ContextMenu } from './components/ContextMenu';
import {
  CreatePlaylistModal,
  ImportPlaylistModal,
  RematchModal,
  ThemePickerModal,
  UpdateModal,
} from './components/Modals';
import { FullPlayerOverlay } from './components/FullPlayerOverlay';
import { AmbientParticles } from './components/AmbientParticles';
import { RecommendView } from './views/RecommendView';
import { PodcastView } from './views/PodcastView';
import { DiscoverView } from './views/DiscoverView';
import { ForYouView } from './views/ForYouView';
import { SearchView } from './views/SearchView';
import { PlaylistView } from './views/PlaylistView';
import { LocalDownloadsView } from './views/LocalDownloadsView';
import { SettingsView } from './views/SettingsView';

export const App: React.FC = () => {
  const ready = useDesktopStore((s) => s.ready);
  const bootstrap = useDesktopStore((s) => s.bootstrap);
  const currentRoute = useDesktopStore((s) => s.currentRoute);
  const toastMessage = useDesktopStore((s) => s.toastMessage);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  // Global in-window QQ Music keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      const store = useDesktopStore.getState();

      if (e.key === 'Escape') {
        if (store.contextMenu) store.setContextMenu(null);
        else if (store.fullPlayerVisible) store.closeFullPlayer();
        else if (store.queueDrawerOpen) store.setQueueDrawerOpen(false);
        return;
      }

      if (isTyping) return;

      if (e.code === 'Space') {
        e.preventDefault();
        void store.togglePlayPause();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowRight') {
        e.preventDefault();
        void store.playNext(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowLeft') {
        e.preventDefault();
        void store.playPrevious();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowUp') {
        e.preventDefault();
        const next = Math.min(1, store.settings.volume + 0.05);
        store.setVolume(next);
        store.showToast(`软件音量：${Math.round(next * 100)}%`);
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowDown') {
        e.preventDefault();
        const next = Math.max(0, store.settings.volume - 0.05);
        store.setVolume(next);
        store.showToast(`软件音量：${Math.round(next * 100)}%`);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        store.toggleMute();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        if (store.fullPlayerVisible && store.fullPlayerMode === 'effects') {
          store.setFullPlayerMode('vinyl');
        } else {
          store.openFullPlayer('effects');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const renderWorkspace = () => {
    switch (currentRoute.view) {
      case 'recommend':
        return <RecommendView />;
      case 'podcast':
        return <PodcastView />;
      case 'discover':
        return <DiscoverView initialCategory={currentRoute.category} />;
      case 'foryou':
        return <ForYouView />;
      case 'search':
        return <SearchView initialQuery={currentRoute.query} />;
      case 'favorites':
        return <PlaylistView mode="favorites" />;
      case 'recent':
        return <PlaylistView mode="recent" />;
      case 'playlist':
        return <PlaylistView mode="playlist" playlistId={currentRoute.playlistId} />;
      case 'local':
        return <LocalDownloadsView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <RecommendView />;
    }
  };

  if (!ready) {
    return (
      <div
        style={{
          width: '100vw',
          height: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#121418',
          color: '#BEA26E',
          fontFamily: 'monospace',
          letterSpacing: 2,
        }}
      >
        PRTS AUDIO TERMINAL // INITIALIZING...
      </div>
    );
  }

  return (
    <div className="app-shell">
      <AmbientParticles />
      <Sidebar />

      <div className="main-column">
        <TopBar />
        <main className="workspace-scroll">{renderWorkspace()}</main>
      </div>

      <PlayerBar />
      <QueueDrawer />
      <ContextMenu />

      {/* Modals */}
      <ThemePickerModal />
      <CreatePlaylistModal />
      <ImportPlaylistModal />
      <RematchModal />
      <UpdateModal />

      {/* Fullscreen Vinyl & Mineradio WebGL Effects Stage */}
      <FullPlayerOverlay />

      {toastMessage && <div className="toast-banner">{toastMessage}</div>}
    </div>
  );
};
