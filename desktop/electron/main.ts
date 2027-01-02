import path from 'path';
import fs from 'fs';
import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  shell,
  Tray,
} from 'electron';
import { localStore } from './storage';
import { localAudioProxy } from './audioProxy';
import { scanLocalFolders } from './localScanner';
import {
  applyPcUpdateAndRestart,
  cancelPcUpdateDownload,
  checkForPcUpdate,
  downloadPcUpdateExe,
  getCurrentPcVersion,
} from './appUpdater';
import {
  downloadTrackOffline,
  fetchDiscoveryCategory,
  fetchTrackLyrics,
  importCustomPluginFromUrl,
  importExternalPlaylist,
  prefetchTrackStream,
  prewarmBilibiliAuth,
  resolveTrackStream,
  searchAllSources,
  syncMscdConfig,
  testAudioSources,
} from './musicEngine';
import {
  fetchAllPcMusicHotCharts,
  fetchPcMusicHotChart,
  PcMusicHotChartId,
} from './hotCharts';
import {
  fetchPcApplePodcastChart,
  fetchPcLanguagePodcastDiscoverPage,
  fetchPcPodcastEpisodes,
  lookupPcApplePodcastFeedUrl,
  PC_PODCAST_CATALOG,
  PcDiscoveredPodcast,
  podcastEpisodeToTrackItem,
  searchPcGlobalPodcasts,
} from './podcastEngine';
import {
  AppSettings,
  CustomPluginRecord,
  DesktopLyricPayload,
  PodcastFeedItem,
  TrackItem,
  UserPlaylist,
} from './types';

let mainWindow: BrowserWindow | null = null;
let lyricsWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

const isDev = !app.isPackaged;
const DEV_SERVER_URL = 'http://127.0.0.1:5173';

function getAppIconPath(): string {
  const candidates = [
    path.join(__dirname, '../build/icon.png'),
    path.join(__dirname, '../build/icon.ico'),
    path.join(__dirname, '../dist/app-icon.png'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

function createAppIconImage(): Electron.NativeImage {
  const iconPath = getAppIconPath();
  if (fs.existsSync(iconPath)) {
    const img = nativeImage.createFromPath(iconPath);
    if (!img.isEmpty()) return img;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <rect width="32" height="32" rx="8" fill="#171A20"/>
    <circle cx="16" cy="16" r="11" fill="none" stroke="#BEA26E" stroke-width="2"/>
  </svg>`;
  return nativeImage.createFromDataURL(
    `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
  );
}

function createTrayIcon(): Electron.NativeImage {
  const img = createAppIconImage();
  return img.resize({ width: 32, height: 32 });
}

function sendMediaCommand(cmd: 'toggle' | 'next' | 'prev' | 'toggleLyrics'): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('media:command', cmd);
  }
}

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1020,
    minHeight: 680,
    icon: createAppIconImage(),
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#121418',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('win:maximized', true);
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('win:maximized', false);
  });

  mainWindow.on('close', (e) => {
    const closeToTray = localStore.getState().settings.closeToTray;
    if (!isQuitting && closeToTray) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  if (isDev) {
    void mainWindow.loadURL(DEV_SERVER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

function ensureLyricsWindow(): BrowserWindow {
  if (lyricsWindow && !lyricsWindow.isDestroyed()) {
    return lyricsWindow;
  }

  const display = screen.getPrimaryDisplay();
  const { width: sw, height: sh } = display.workAreaSize;
  const winW = Math.min(780, Math.round(sw * 0.62));
  const winH = 112;

  lyricsWindow = new BrowserWindow({
    width: winW,
    height: winH,
    x: Math.round((sw - winW) / 2),
    y: sh - winH - 36,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: true,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  lyricsWindow.setAlwaysOnTop(true, 'screen-saver');

  if (isDev) {
    void lyricsWindow.loadURL(`${DEV_SERVER_URL}/lyrics.html`);
  } else {
    void lyricsWindow.loadFile(path.join(__dirname, '../dist/lyrics.html'));
  }

  lyricsWindow.on('closed', () => {
    lyricsWindow = null;
  });

  return lyricsWindow;
}

function setDesktopLyricsVisible(visible: boolean): boolean {
  localStore.updateSettings({ desktopLyricsEnabled: visible });
  if (visible) {
    const win = ensureLyricsWindow();
    const locked = localStore.getState().settings.desktopLyricsLocked;
    win.setIgnoreMouseEvents(locked, { forward: true });
    win.showInactive();
    return true;
  }
  if (lyricsWindow && !lyricsWindow.isDestroyed()) {
    lyricsWindow.hide();
  }
  return false;
}

function setDesktopLyricsLock(locked: boolean): boolean {
  localStore.updateSettings({ desktopLyricsLocked: locked });
  if (lyricsWindow && !lyricsWindow.isDestroyed()) {
    lyricsWindow.setIgnoreMouseEvents(locked, { forward: true });
  }
  return locked;
}

function setupTray(): void {
  try {
    tray = new Tray(createTrayIcon());
    tray.setToolTip('音響再生装置 〇一 · PC');
    const menu = Menu.buildFromTemplate([
      {
        label: '显示主界面',
        click: () => {
          mainWindow?.show();
          mainWindow?.focus();
        },
      },
      { type: 'separator' },
      { label: '播放 / 暂停', click: () => sendMediaCommand('toggle') },
      { label: '上一首', click: () => sendMediaCommand('prev') },
      { label: '下一首', click: () => sendMediaCommand('next') },
      {
        label: '显示 / 隐藏桌面歌词',
        click: () => sendMediaCommand('toggleLyrics'),
      },
      { type: 'separator' },
      {
        label: '退出程序',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(menu);
    tray.on('double-click', () => {
      mainWindow?.show();
      mainWindow?.focus();
    });
  } catch (err) {
    console.warn('[Tray] Failed to initialize tray:', err);
  }
}

function setupGlobalShortcuts(): void {
  try {
    globalShortcut.register('MediaPlayPause', () => sendMediaCommand('toggle'));
    globalShortcut.register('MediaNextTrack', () => sendMediaCommand('next'));
    globalShortcut.register('MediaPreviousTrack', () => sendMediaCommand('prev'));
    globalShortcut.register('CommandOrControl+Alt+P', () => sendMediaCommand('toggle'));
    globalShortcut.register('CommandOrControl+Alt+Right', () => sendMediaCommand('next'));
    globalShortcut.register('CommandOrControl+Alt+Left', () => sendMediaCommand('prev'));
    globalShortcut.register('CommandOrControl+Alt+L', () => sendMediaCommand('toggleLyrics'));
  } catch (err) {
    console.warn('[Shortcuts] Register warning:', err);
  }
}

function registerIpcHandlers(): void {
  // Window controls
  ipcMain.handle('win:minimize', () => mainWindow?.minimize());
  ipcMain.handle('win:toggleMaximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });
  ipcMain.handle('win:close', () => {
    const closeToTray = localStore.getState().settings.closeToTray;
    if (closeToTray) {
      mainWindow?.hide();
    } else {
      isQuitting = true;
      app.quit();
    }
  });
  ipcMain.handle('win:isMaximized', () => Boolean(mainWindow?.isMaximized()));

  // Store
  ipcMain.handle('store:getInitial', () => localStore.getState());
  ipcMain.handle('store:updateSettings', (_e, partial: Partial<AppSettings>) =>
    localStore.updateSettings(partial)
  );
  ipcMain.handle('store:savePlaylists', (_e, playlists: UserPlaylist[]) =>
    localStore.setPlaylists(playlists)
  );
  ipcMain.handle('store:saveFavorites', (_e, favorites: TrackItem[]) =>
    localStore.setFavorites(favorites)
  );
  ipcMain.handle('store:pushHistory', (_e, track: TrackItem) =>
    localStore.pushHistory(track)
  );
  ipcMain.handle('store:clearHistory', () => localStore.clearHistory());
  ipcMain.handle('store:pushSearchHistory', (_e, query: string) =>
    localStore.pushSearchHistory(query)
  );
  ipcMain.handle('store:clearSearchHistory', () => localStore.clearSearchHistory());
  ipcMain.handle('store:savePlugins', (_e, plugins: CustomPluginRecord[]) =>
    localStore.setPlugins(plugins)
  );

  // Music Engine
  ipcMain.handle(
    'music:search',
    (_e, args: { query: string; pluginId?: string; limit?: number }) =>
      searchAllSources(args.query, { pluginId: args.pluginId, limit: args.limit })
  );
  ipcMain.handle('music:resolveStream', (_e, track: TrackItem) =>
    resolveTrackStream(track)
  );
  ipcMain.handle('music:prefetchStream', (_e, track: TrackItem) =>
    prefetchTrackStream(track)
  );
  ipcMain.handle('music:fetchLyrics', (_e, track: TrackItem) =>
    fetchTrackLyrics(track)
  );
  ipcMain.handle('music:discovery', (_e, category: string) =>
    fetchDiscoveryCategory(category)
  );
  ipcMain.handle('music:hotCharts', (_e, forceRefresh: boolean) =>
    fetchAllPcMusicHotCharts(forceRefresh, (q) => searchAllSources(q, { limit: 12 }))
  );
  ipcMain.handle(
    'music:hotChart',
    (_e, args: { chartId: PcMusicHotChartId; forceRefresh?: boolean }) =>
      fetchPcMusicHotChart(args.chartId, Boolean(args.forceRefresh), (q) =>
        searchAllSources(q, { limit: 12 })
      )
  );

  // Desktop Podcast Engine
  ipcMain.handle('podcast:catalog', () => PC_PODCAST_CATALOG);
  ipcMain.handle('podcast:saveFeeds', (_e, feeds: PodcastFeedItem[]) =>
    localStore.setPodcastFeeds(feeds)
  );
  ipcMain.handle(
    'podcast:episodes',
    (
      _e,
      args: {
        feed: Partial<PodcastFeedItem> & { feedUrl: string };
        forceRefresh?: boolean;
        maxEpisodes?: number;
      }
    ) => fetchPcPodcastEpisodes(args.feed, Boolean(args.forceRefresh), args.maxEpisodes ?? 15)
  );
  ipcMain.handle(
    'podcast:chart',
    (_e, args: { country: 'cn' | 'us' | 'gb' | 'jp'; limit?: number }) =>
      fetchPcApplePodcastChart(args.country || 'cn', args.limit ?? 50)
  );
  ipcMain.handle(
    'podcast:discoverPage',
    (_e, args: { lang: 'zh' | 'en' | 'ja'; page: number }) =>
      fetchPcLanguagePodcastDiscoverPage(args.lang || 'zh', args.page || 0)
  );
  ipcMain.handle(
    'podcast:search',
    (_e, args: { query: string; country?: 'cn' | 'us' | 'gb' | 'jp' }) =>
      searchPcGlobalPodcasts(args.query, args.country || 'cn', 24)
  );
  ipcMain.handle('podcast:playLatest', async (_e, item: PcDiscoveredPodcast) => {
    let feedUrl = item.feedUrl || '';
    let artwork = item.artworkUrl || '';
    if (!feedUrl && item.appleId) {
      const looked = await lookupPcApplePodcastFeedUrl(item.appleId);
      if (looked?.feedUrl) {
        feedUrl = looked.feedUrl;
        artwork = looked.artworkUrl || artwork;
      }
    }
    if (!feedUrl) {
      throw new Error('该播客未提供公开 RSS 音频地址');
    }
    const { episodes } = await fetchPcPodcastEpisodes(
      {
        id: item.id,
        title: item.title,
        author: item.author,
        feedUrl,
        artworkUrl: artwork,
        language: item.language,
        category: item.category,
      },
      false,
      8
    );
    if (episodes.length === 0) {
      throw new Error('暂未解析到可播放的播客单集');
    }
    return {
      feedUrl,
      episodes,
      tracks: episodes.map(podcastEpisodeToTrackItem),
    };
  });
  ipcMain.handle('podcast:subscribeDiscovered', async (_e, item: PcDiscoveredPodcast) => {
    let feedUrl = item.feedUrl || '';
    let artwork = item.artworkUrl || '';
    if (!feedUrl && item.appleId) {
      const looked = await lookupPcApplePodcastFeedUrl(item.appleId);
      if (looked?.feedUrl) {
        feedUrl = looked.feedUrl;
        artwork = looked.artworkUrl || artwork;
      }
    }
    if (!feedUrl) {
      throw new Error('未能解析该播客的 RSS 订阅地址');
    }
    const current = localStore.getState().podcastFeeds;
    if (current.some((f) => f.feedUrl === feedUrl)) {
      return current;
    }
    const added: PodcastFeedItem = {
      id: item.id || `pod_${Date.now().toString(36)}`,
      title: item.title,
      author: item.author,
      description: item.description,
      feedUrl,
      artworkUrl: artwork,
      language: item.language,
      category: item.category || '播客',
    };
    return localStore.setPodcastFeeds([added, ...current]);
  });
  ipcMain.handle('podcast:addRss', async (_e, rssUrl: string) => {
    const clean = (rssUrl || '').trim();
    if (!/^https?:\/\//i.test(clean)) {
      throw new Error('请输入以 http:// 或 https:// 开头的有效播客 RSS 链接');
    }
    const { feedMeta, episodes } = await fetchPcPodcastEpisodes(
      { feedUrl: clean },
      true,
      5
    );
    if (episodes.length === 0) {
      throw new Error('该 RSS 链接未解析出可播放音频单集，请检查地址');
    }
    const current = localStore.getState().podcastFeeds;
    const existing = current.find((f) => f.feedUrl === clean);
    if (existing) {
      return { feeds: current, added: existing };
    }
    const added: PodcastFeedItem = {
      id: `pod_rss_${Date.now().toString(36)}`,
      title: feedMeta.title || '自定义播客',
      author: feedMeta.author || '',
      description: feedMeta.description,
      feedUrl: clean,
      artworkUrl: feedMeta.artworkUrl || '',
      language: feedMeta.language || 'zh',
      category: 'RSS 订阅',
    };
    const feeds = localStore.setPodcastFeeds([added, ...current]);
    return { feeds, added };
  });
  ipcMain.handle('music:importPlaylist', (_e, input) =>
    importExternalPlaylist(input)
  );
  ipcMain.handle('music:syncMscd', (_e, siteUrl: string) => syncMscdConfig(siteUrl));
  ipcMain.handle('music:testSources', () => testAudioSources());
  ipcMain.handle('music:importPluginUrl', (_e, url: string) =>
    importCustomPluginFromUrl(url)
  );
  ipcMain.handle('music:importPluginFile', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '导入本地 .js 音源插件',
      filters: [{ name: 'JavaScript Plugin', extensions: ['js'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const filePath = res.filePaths[0];
    const code = fs.readFileSync(filePath, 'utf-8');
    const nameMatch = code.match(/@name\s+([^\r\n]+)/i);
    const rec: CustomPluginRecord = {
      id: `ext_${Date.now().toString(36)}`,
      name: nameMatch?.[1]?.trim() || path.basename(filePath, '.js'),
      version: '1.0.0',
      code,
      enabled: true,
      priority: 30,
      isBuiltin: false,
      createdAt: Date.now(),
    };
    return localStore.setPlugins([...localStore.getState().plugins, rec]);
  });

  // Cache & Local Music
  ipcMain.handle('cache:download', async (_e, track: TrackItem) => {
    const saved = await downloadTrackOffline(track);
    return { track: saved, cachedTracks: localStore.getState().cachedTracks };
  });
  ipcMain.handle('cache:remove', (_e, trackId: string) =>
    localStore.removeCachedTrack(trackId)
  );
  ipcMain.handle('cache:clearAll', () => localStore.clearAllCache());

  ipcMain.handle('local:addFolder', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '选择本地音乐文件夹',
      properties: ['openDirectory'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const folder = res.filePaths[0];
    const current = localStore.getState().localFolders;
    const nextFolders = current.includes(folder) ? current : [...current, folder];
    const tracks = scanLocalFolders(nextFolders);
    return localStore.setLocalLibrary(nextFolders, tracks);
  });

  ipcMain.handle('local:removeFolder', (_e, folder: string) => {
    const nextFolders = localStore.getState().localFolders.filter((f) => f !== folder);
    const tracks = scanLocalFolders(nextFolders);
    return localStore.setLocalLibrary(nextFolders, tracks);
  });

  ipcMain.handle('local:rescan', () => {
    const folders = localStore.getState().localFolders;
    const tracks = scanLocalFolders(folders);
    return localStore.setLocalLibrary(folders, tracks);
  });

  ipcMain.handle('shell:reveal', (_e, filePath: string) => {
    if (filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    }
  });
  ipcMain.handle('shell:openExternal', (_e, url: string) => {
    if (url && /^https?:\/\//i.test(url)) {
      return shell.openExternal(url);
    }
  });

  // App Updater (pc-v* channel, 100% in-app)
  ipcMain.handle('updater:version', () => getCurrentPcVersion());
  ipcMain.handle('updater:check', () => checkForPcUpdate());
  ipcMain.handle(
    'updater:download',
    async (_e, args: { downloadUrl: string; latestVersion: string }) =>
      downloadPcUpdateExe(args.downloadUrl, args.latestVersion, (progress) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('updater:progress', progress);
        }
      })
  );
  ipcMain.handle('updater:cancel', () => {
    cancelPcUpdateDownload();
  });
  ipcMain.handle(
    'updater:install',
    async (_e, args: { filePath: string; latestVersion: string }) => {
      await applyPcUpdateAndRestart(args.filePath, args.latestVersion);
    }
  );

  // Desktop Lyrics
  ipcMain.handle('lyrics:toggle', (_e, enabled: boolean) =>
    setDesktopLyricsVisible(enabled)
  );
  ipcMain.handle('lyrics:setLocked', (_e, locked: boolean) =>
    setDesktopLyricsLock(locked)
  );
  ipcMain.on('lyrics:push', (_e, payload: DesktopLyricPayload) => {
    if (lyricsWindow && !lyricsWindow.isDestroyed()) {
      lyricsWindow.webContents.send('lyrics:update', payload);
    }
  });
  ipcMain.on(
    'lyrics:control',
    (_e, cmd: 'toggle' | 'next' | 'prev' | 'close' | 'toggleLock') => {
      if (cmd === 'close') {
        setDesktopLyricsVisible(false);
        sendMediaCommand('toggleLyrics');
      } else if (cmd === 'toggleLock') {
        const cur = localStore.getState().settings.desktopLyricsLocked;
        setDesktopLyricsLock(!cur);
      } else {
        sendMediaCommand(cmd);
      }
    }
  );
}

app.whenReady().then(async () => {
  localStore.load();
  await localAudioProxy.start();
  prewarmBilibiliAuth();
  registerIpcHandlers();
  createMainWindow();
  setupTray();
  setupGlobalShortcuts();

  if (localStore.getState().settings.desktopLyricsEnabled) {
    setDesktopLyricsVisible(true);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    } else {
      mainWindow?.show();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  globalShortcut.unregisterAll();
  localAudioProxy.stop();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
