import React, { useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  FileCode,
  RefreshCw,
  Trash2,
  Wifi,
} from 'lucide-react';
import { useDesktopStore } from '../store/useDesktopStore';
import { THEME_LIST } from '../themes';
import { themeDisplayName } from '../i18n';
import { AppLanguage, EffectsQuality, MscdBitrate } from '../types';

export const SettingsView: React.FC = () => {
  const settings = useDesktopStore((s) => s.settings);
  const plugins = useDesktopStore((s) => s.plugins);
  const updateSettings = useDesktopStore((s) => s.updateSettings);
  const updateEffects = useDesktopStore((s) => s.updateEffects);
  const toggleDesktopLyrics = useDesktopStore((s) => s.toggleDesktopLyrics);
  const toggleDesktopLyricsLock = useDesktopStore((s) => s.toggleDesktopLyricsLock);
  const setPlugins = useDesktopStore((s) => s.setPlugins);
  const showToast = useDesktopStore((s) => s.showToast);
  const appVersion = useDesktopStore((s) => s.appVersion);
  const checkingUpdate = useDesktopStore((s) => s.checkingUpdate);
  const availableUpdate = useDesktopStore((s) => s.availableUpdate);
  const checkForUpdate = useDesktopStore((s) => s.checkForUpdate);
  const setUpdateModalOpen = useDesktopStore((s) => s.setUpdateModalOpen);

  const [siteUrl, setSiteUrl] = useState(settings.mscdSiteUrl);
  const [metingUrl, setMetingUrl] = useState(settings.mscdMetingBaseUrl);
  const [neteaseUrl, setNeteaseUrl] = useState(settings.mscdNeteaseBaseUrl);
  const [pluginUrl, setPluginUrl] = useState('');
  const [busy, setBusy] = useState(false);

  const cardStyle: React.CSSProperties = {
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-card)',
    padding: 20,
    marginBottom: 18,
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    height: 36,
    padding: '0 12px',
    borderRadius: 'var(--radius-btn)',
    border: '1px solid var(--border)',
    background: 'var(--surface-soft)',
    color: 'var(--text-primary)',
    fontSize: 13,
  };

  const handleSyncMscd = async () => {
    if (!window.onkyo) return;
    setBusy(true);
    try {
      const res = await window.onkyo.syncMscdConfig(siteUrl);
      setMetingUrl(res.metingBase);
      setNeteaseUrl(res.neteaseBase);
      showToast('已同步 MSCD 站点最新接口配置');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '同步失败');
    } finally {
      setBusy(false);
    }
  };

  const handleTestSources = async () => {
    if (!window.onkyo) return;
    setBusy(true);
    try {
      const res = await window.onkyo.testSources();
      showToast(res.detail);
    } finally {
      setBusy(false);
    }
  };

  const handleImportPluginUrl = async () => {
    if (!pluginUrl.trim() || !window.onkyo) return;
    setBusy(true);
    try {
      const next = await window.onkyo.importPluginUrl(pluginUrl.trim());
      await setPlugins(next);
      setPluginUrl('');
      showToast('成功导入外部音源插件');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导入失败');
    } finally {
      setBusy(false);
    }
  };

  const handleImportPluginFile = async () => {
    if (!window.onkyo) return;
    const next = await window.onkyo.importPluginFile();
    if (next) {
      await setPlugins(next);
      showToast('已导入本地 .js 音源插件');
    }
  };

  return (
    <div style={{ maxWidth: 880 }}>
      <h2 className="section-title" style={{ marginBottom: 18 }}>
        设置与风格
      </h2>

      {/* 1. Themes & Language */}
      <div style={cardStyle}>
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 12 }}>界面主题与语言</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 16 }}>
          {THEME_LIST.map((th) => {
            const active = settings.themeId === th.id;
            return (
              <button
                key={th.id}
                onClick={() => void updateSettings({ themeId: th.id })}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 12px',
                  borderRadius: th.radiusCard ? 12 : 0,
                  border: active ? '2px solid var(--primary)' : '1px solid var(--border)',
                  background: th.surface,
                  color: th.textPrimary,
                  cursor: 'pointer',
                }}
              >
                <span style={{ fontWeight: 700, fontSize: 13 }}>
                  {themeDisplayName(settings.appLanguage, th.id)}
                </span>
                {active && <Check size={15} color={th.primary} />}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 600 }}>显示语言：</span>
          {(['zh', 'ja', 'en'] as AppLanguage[]).map((code) => (
            <button
              key={code}
              className={`chip ${settings.appLanguage === code ? 'active' : ''}`}
              onClick={() => void updateSettings({ appLanguage: code })}
            >
              {code === 'zh' ? '简体中文' : code === 'ja' ? '日本語' : 'English'}
            </button>
          ))}
        </div>
      </div>

      {/* 2. Desktop Behavior & Lyrics & Effects */}
      <div style={cardStyle}>
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 14 }}>桌面交互、悬浮歌词与特效偏好</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13.5 }}>
          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>关闭主窗口时最小化到系统托盘（类似 QQ 音乐）</span>
            <input
              type="checkbox"
              checked={settings.closeToTray}
              onChange={(e) => void updateSettings({ closeToTray: e.target.checked })}
            />
          </label>
          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>显示独立透明悬浮桌面歌词窗口（Ctrl+Alt+L）</span>
            <input
              type="checkbox"
              checked={settings.desktopLyricsEnabled}
              onChange={() => void toggleDesktopLyrics()}
            />
          </label>
          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>锁定桌面歌词（鼠标穿透，不影响下方窗口点击）</span>
            <input
              type="checkbox"
              checked={settings.desktopLyricsLocked}
              onChange={() => void toggleDesktopLyricsLock()}
            />
          </label>
          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>主界面轻粒子氛围背景</span>
            <input
              type="checkbox"
              checked={settings.effects.ambientMainParticles}
              onChange={(e) => void updateEffects({ ambientMainParticles: e.target.checked })}
            />
          </label>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4 }}>
            <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>Mineradio 特效画质档位：</span>
            {(['low', 'medium', 'high'] as EffectsQuality[]).map((q) => (
              <button
                key={q}
                className={`chip ${settings.effects.quality === q ? 'active' : ''}`}
                onClick={() => void updateEffects({ quality: q })}
              >
                {q === 'low' ? '低（省电）' : q === 'medium' ? '中（均衡）' : '高（极致）'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 3. Audio Quality & MSCD Endpoints */}
      <div style={cardStyle}>
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 14 }}>音源音质与 MSCD 接口配置</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
          <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>首选音质：</span>
          {([128, 192, 320, 2000] as MscdBitrate[]).map((br) => (
            <button
              key={br}
              className={`chip ${settings.mscdQuality === br ? 'active' : ''}`}
              onClick={() => void updateSettings({ mscdQuality: br })}
            >
              {br >= 2000 ? '无损 FLAC' : `${br}k`}
            </button>
          ))}
        </div>

        <div style={{ display: 'grid', gap: 10 }}>
          <div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 4 }}>MSCD 站点地址</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input style={inputStyle} value={siteUrl} onChange={(e) => setSiteUrl(e.target.value)} />
              <button className="btn-secondary" disabled={busy} onClick={() => void handleSyncMscd()}>
                <RefreshCw size={14} />
                <span>同步</span>
              </button>
            </div>
          </div>

          <div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 4 }}>Meting 接口</div>
            <input style={inputStyle} value={metingUrl} onChange={(e) => setMetingUrl(e.target.value)} />
          </div>

          <div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 4 }}>Netease API 搜索接口</div>
            <input style={inputStyle} value={neteaseUrl} onChange={(e) => setNeteaseUrl(e.target.value)} />
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <button
              className="btn-primary"
              onClick={() => {
                void updateSettings({
                  mscdSiteUrl: siteUrl,
                  mscdMetingBaseUrl: metingUrl,
                  mscdNeteaseBaseUrl: neteaseUrl,
                });
                showToast('音源配置已保存');
              }}
            >
              保存音源设置
            </button>
            <button className="btn-secondary" disabled={busy} onClick={() => void handleTestSources()}>
              <Wifi size={14} />
              <span>测试音源连通性</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4. Plugins Manager */}
      <div style={cardStyle}>
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 12 }}>音源插件管理（启停与自定义导入）</div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          <input
            style={inputStyle}
            value={pluginUrl}
            onChange={(e) => setPluginUrl(e.target.value)}
            placeholder="粘贴 .js 音源插件 URL..."
          />
          <button className="btn-primary" disabled={busy} onClick={() => void handleImportPluginUrl()}>
            <Download size={14} />
            <span>URL 导入</span>
          </button>
          <button className="btn-secondary" onClick={() => void handleImportPluginFile()}>
            <FileCode size={14} />
            <span>本地 .js</span>
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {plugins.map((p) => (
            <div
              key={p.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 14px',
                borderRadius: 'var(--radius-btn)',
                border: '1px solid var(--border)',
                background: 'var(--surface-soft)',
              }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: 13.5 }}>{p.name}</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  v{p.version} · 优先级 {p.priority} · {p.isBuiltin ? '内置' : '扩展'}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <input
                  type="checkbox"
                  checked={p.enabled}
                  onChange={(e) => {
                    const next = plugins.map((item) =>
                      item.id === p.id ? { ...item, enabled: e.target.checked } : item
                    );
                    void setPlugins(next);
                  }}
                />
                {!p.isBuiltin && (
                  <button
                    className="icon-btn"
                    style={{ color: 'var(--danger)' }}
                    onClick={() => void setPlugins(plugins.filter((x) => x.id !== p.id))}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 5. App Version & PC In-App Updater */}
      <div style={cardStyle}>
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 12 }}>应用版本与在线更新</div>
        <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 12 }}>
          当前版本：<strong style={{ color: 'var(--text-primary)' }}>v{appVersion} (PC)</strong> · 更新通道：
          <code style={{ fontFamily: 'var(--font-mono)' }}>pc-v*</code>（GitHub: guresu-kakaka/mymusic）
        </div>
        <label
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 13.5,
            marginBottom: 14,
          }}
        >
          <span>启动 PC 端时自动检查新版本</span>
          <input
            type="checkbox"
            checked={settings.autoCheckUpdate}
            onChange={(e) => void updateSettings({ autoCheckUpdate: e.target.checked })}
          />
        </label>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            className="btn-primary"
            disabled={checkingUpdate}
            onClick={() => void checkForUpdate(true)}
          >
            <RefreshCw
              size={14}
              style={checkingUpdate ? { animation: 'vinylSpin 0.9s linear infinite' } : undefined}
            />
            <span>{checkingUpdate ? '正在检查更新...' : '检查 PC 新版本'}</span>
          </button>

          {availableUpdate?.hasUpdate && (
            <button className="btn-secondary" onClick={() => setUpdateModalOpen(true)}>
              <Download size={14} />
              <span>查看新版本 v{availableUpdate.latestVersion}</span>
            </button>
          )}

          <button
            className="btn-secondary"
            onClick={() =>
              void window.onkyo?.openExternalUrl(
                'https://github.com/guresu-kakaka/mymusic/releases'
              )
            }
          >
            <ExternalLink size={14} />
            <span>打开 GitHub 下载页</span>
          </button>
        </div>
      </div>
    </div>
  );
};
