import React, { useEffect, useState } from 'react';
import {
  ArrowUpCircle,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Minus,
  Palette,
  Search,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import { useDesktopStore } from '../store/useDesktopStore';
import { tFor } from '../i18n';

export const TopBar: React.FC = () => {
  const lang = useDesktopStore((s) => s.settings.appLanguage);
  const navIndex = useDesktopStore((s) => s.navIndex);
  const navHistory = useDesktopStore((s) => s.navHistory);
  const currentRoute = useDesktopStore((s) => s.currentRoute);
  const goBack = useDesktopStore((s) => s.goBack);
  const goForward = useDesktopStore((s) => s.goForward);
  const navigate = useDesktopStore((s) => s.navigate);
  const searchHistory = useDesktopStore((s) => s.searchHistory);
  const addSearchHistory = useDesktopStore((s) => s.addSearchHistory);
  const setThemePickerOpen = useDesktopStore((s) => s.setThemePickerOpen);
  const openFullPlayer = useDesktopStore((s) => s.openFullPlayer);
  const availableUpdate = useDesktopStore((s) => s.availableUpdate);
  const setUpdateModalOpen = useDesktopStore((s) => s.setUpdateModalOpen);

  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [maximized, setMaximized] = useState(false);

  const t = (k: Parameters<typeof tFor>[1]) => tFor(lang, k);

  useEffect(() => {
    if (currentRoute.view === 'search' && currentRoute.query) {
      setQuery(currentRoute.query);
    }
  }, [currentRoute]);

  useEffect(() => {
    if (!window.onkyo) return;
    void window.onkyo.windowIsMaximized().then(setMaximized);
    return window.onkyo.onWindowMaximizedChange(setMaximized);
  }, []);

  const submitSearch = (raw?: string) => {
    const q = (raw ?? query).trim();
    if (!q) return;
    setQuery(q);
    setFocused(false);
    void addSearchHistory(q);
    navigate({ view: 'search', query: q });
  };

  return (
    <header className="topbar drag-region">
      <div className="topbar-left no-drag">
        <button
          className="icon-btn"
          disabled={navIndex <= 0}
          onClick={goBack}
          title={t('top.back')}
        >
          <ChevronLeft size={18} />
        </button>
        <button
          className="icon-btn"
          disabled={navIndex >= navHistory.length - 1}
          onClick={goForward}
          title={t('top.forward')}
        >
          <ChevronRight size={18} />
        </button>

        <div className="search-box">
          <Search size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 160)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitSearch();
            }}
            placeholder={t('top.searchPlaceholder')}
          />
          {query && (
            <button
              className="icon-btn"
              style={{ width: 22, height: 22 }}
              onClick={() => setQuery('')}
            >
              <X size={13} />
            </button>
          )}

          {focused && searchHistory.length > 0 && (
            <div
              style={{
                position: 'absolute',
                top: 42,
                left: 0,
                right: 0,
                zIndex: 60,
                background: 'var(--surface-elevated)',
                border: '1px solid var(--border-strong)',
                borderRadius: 12,
                padding: 10,
                boxShadow: '0 12px 32px rgba(0,0,0,0.28)',
              }}
            >
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8, fontWeight: 700 }}>
                最近搜索
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {searchHistory.slice(0, 10).map((item) => (
                  <button
                    key={item}
                    className="chip"
                    style={{ padding: '4px 10px', fontSize: 12 }}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      submitSearch(item);
                    }}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="topbar-right no-drag">
        {availableUpdate?.hasUpdate && (
          <button
            className="fx-pill-btn"
            style={{ background: 'var(--success-soft)', color: 'var(--success)', borderColor: 'var(--success)' }}
            onClick={() => setUpdateModalOpen(true)}
            title={`发现新版 v${availableUpdate.latestVersion}`}
          >
            <ArrowUpCircle size={14} />
            <span>v{availableUpdate.latestVersion}</span>
          </button>
        )}

        <button
          className="fx-pill-btn"
          onClick={() => openFullPlayer('effects')}
          title="进入 Mineradio WebGL 特效舞台"
        >
          <Sparkles size={14} />
          <span>{t('top.effectsStage')}</span>
        </button>

        <button
          className="icon-btn"
          onClick={() => setThemePickerOpen(true)}
          title={t('top.theme')}
        >
          <Palette size={17} />
        </button>

        <button
          className="icon-btn"
          onClick={() => navigate({ view: 'settings' })}
          title={t('nav.settings')}
        >
          <Settings size={17} />
        </button>

        <div className="win-controls">
          <button
            className="win-btn"
            onClick={() => void window.onkyo?.windowMinimize()}
            title="最小化"
          >
            <Minus size={15} />
          </button>
          <button
            className="win-btn"
            onClick={() => void window.onkyo?.windowToggleMaximize()}
            title={maximized ? '还原' : '最大化'}
          >
            {maximized ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
          <button
            className="win-btn close"
            onClick={() => void window.onkyo?.windowClose()}
            title="关闭"
          >
            <X size={15} />
          </button>
        </div>
      </div>
    </header>
  );
};
