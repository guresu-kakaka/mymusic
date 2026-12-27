import React, { useEffect, useState } from 'react';
import { Check, Download, Loader2, RefreshCw, Search, Sparkles, X } from 'lucide-react';
import { useDesktopStore } from '../store/useDesktopStore';
import { THEME_LIST } from '../themes';
import { themeDisplayName } from '../i18n';
import { PlaylistOriginPlatform, TrackItem } from '../types';
import { formatDurationMs } from '../utils/lrcParser';
import { ArtistLinks } from './ArtistLinks';

export const ThemePickerModal: React.FC = () => {
  const open = useDesktopStore((s) => s.themePickerOpen);
  const setOpen = useDesktopStore((s) => s.setThemePickerOpen);
  const settings = useDesktopStore((s) => s.settings);
  const updateSettings = useDesktopStore((s) => s.updateSettings);
  const updateEffects = useDesktopStore((s) => s.updateEffects);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={() => setOpen(false)}>
      <div className="modal-panel" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
        <div className="section-header" style={{ marginBottom: 16 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 18, fontFamily: 'var(--font-heading)' }}>
              切换界面风格与毛玻璃
            </h3>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 3 }}>
              完整继承移动端 6 套主题，实时同步主界面与特效舞台配色
            </div>
          </div>
          <button className="icon-btn" onClick={() => setOpen(false)}>
            <X size={18} />
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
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
                  padding: 14,
                  borderRadius: th.radiusCard ? 14 : 0,
                  border: active ? `2px solid var(--primary)` : '1px solid var(--border)',
                  background: th.surface,
                  color: th.textPrimary,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <div>
                  <div style={{ fontWeight: 800, fontSize: 14 }}>
                    {themeDisplayName(settings.appLanguage, th.id)}
                  </div>
                  <div style={{ display: 'flex', gap: 5, marginTop: 8 }}>
                    {th.previewSwatches.map((sw, i) => (
                      <span
                        key={i}
                        style={{
                          width: 18,
                          height: 18,
                          borderRadius: th.radiusCard ? 6 : 0,
                          background: sw,
                          border: '1px solid rgba(128,128,128,0.35)',
                        }}
                      />
                    ))}
                  </div>
                </div>
                {active && <Check size={18} color={th.primary} />}
              </button>
            );
          })}
        </div>

        <div
          style={{
            marginTop: 18,
            padding: 14,
            borderRadius: 'var(--radius-btn)',
            background: 'var(--surface-soft)',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>开启界面毛玻璃模糊效果</span>
            <input
              type="checkbox"
              checked={settings.glassEffectEnabled}
              onChange={(e) => void updateSettings({ glassEffectEnabled: e.target.checked })}
            />
          </label>

          {settings.glassEffectEnabled && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 12.5 }}>
              <span style={{ color: 'var(--text-secondary)', width: 84 }}>通透度 {settings.glassTransparency}%</span>
              <input
                type="range"
                min={20}
                max={85}
                value={settings.glassTransparency}
                onChange={(e) =>
                  void updateSettings({ glassTransparency: parseInt(e.target.value, 10) })
                }
                style={{ flex: 1, accentColor: 'var(--primary)' }}
              />
            </div>
          )}

          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>主界面轻粒子氛围背景（低功耗）</span>
            <input
              type="checkbox"
              checked={settings.effects.ambientMainParticles}
              onChange={(e) => void updateEffects({ ambientMainParticles: e.target.checked })}
            />
          </label>
        </div>
      </div>
    </div>
  );
};

export const CreatePlaylistModal: React.FC = () => {
  const open = useDesktopStore((s) => s.createPlaylistOpen);
  const setOpen = useDesktopStore((s) => s.setCreatePlaylistOpen);
  const createPlaylist = useDesktopStore((s) => s.createPlaylist);
  const navigate = useDesktopStore((s) => s.navigate);
  const [name, setName] = useState('');

  if (!open) return null;

  const submit = async () => {
    if (!name.trim()) return;
    const pl = await createPlaylist(name.trim());
    setName('');
    setOpen(false);
    navigate({ view: 'playlist', playlistId: pl.id });
  };

  return (
    <div className="modal-backdrop" onClick={() => setOpen(false)}>
      <div className="modal-panel" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
        <div className="section-header" style={{ marginBottom: 14 }}>
          <h3 style={{ margin: 0, fontSize: 17 }}>新建本地歌单</h3>
          <button className="icon-btn" onClick={() => setOpen(false)}>
            <X size={17} />
          </button>
        </div>
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void submit()}
          placeholder="输入歌单名称..."
          style={{
            width: '100%',
            height: 40,
            padding: '0 12px',
            borderRadius: 'var(--radius-btn)',
            border: '1px solid var(--border-strong)',
            background: 'var(--surface)',
            color: 'var(--text-primary)',
            fontSize: 14,
            marginBottom: 16,
          }}
        />
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button className="btn-secondary" onClick={() => setOpen(false)}>
            取消
          </button>
          <button className="btn-primary" onClick={() => void submit()}>
            创建歌单
          </button>
        </div>
      </div>
    </div>
  );
};

export const ImportPlaylistModal: React.FC = () => {
  const open = useDesktopStore((s) => s.importModalOpen);
  const setOpen = useDesktopStore((s) => s.setImportModalOpen);
  const registerImportedPlaylist = useDesktopStore((s) => s.registerImportedPlaylist);
  const showToast = useDesktopStore((s) => s.showToast);

  const [mode, setMode] = useState<'url' | 'text'>('url');
  const [platformHint, setPlatformHint] = useState<Exclude<PlaylistOriginPlatform, 'local'>>('netease');
  const [urlOrId, setUrlOrId] = useState('');
  const [textContent, setTextContent] = useState('');
  const [textFormat, setTextFormat] = useState<'title-artist' | 'artist-title'>('title-artist');
  const [playlistName, setPlaylistName] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleImport = async () => {
    if (!window.onkyo || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const pl = await window.onkyo.importPlaylist({
        mode,
        urlOrId,
        textContent,
        textFormat,
        playlistName,
        platformHint,
      });
      registerImportedPlaylist(pl);
      setUrlOrId('');
      setTextContent('');
      setPlaylistName('');
      setErrorMsg(null);
      setOpen(false);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '导入失败';
      // Electron IPC wraps thrown errors as "Error invoking remote method '...': Error: <msg>"
      const cleanMsg = rawMsg.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, '');
      setErrorMsg(cleanMsg);
      showToast(cleanMsg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => !busy && setOpen(false)}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="section-header" style={{ marginBottom: 14 }}>
          <h3 style={{ margin: 0, fontSize: 17 }}>导入外部歌单</h3>
          <button className="icon-btn" onClick={() => !busy && setOpen(false)}>
            <X size={17} />
          </button>
        </div>

        <div className="chip-row" style={{ marginBottom: 14 }}>
          <button
            className={`chip ${mode === 'url' ? 'active' : ''}`}
            onClick={() => {
              setMode('url');
              setErrorMsg(null);
            }}
          >
            链接 / ID 导入（网易云 / QQ / Apple / 酷狗）
          </button>
          <button
            className={`chip ${mode === 'text' ? 'active' : ''}`}
            onClick={() => {
              setMode('text');
              setErrorMsg(null);
            }}
          >
            文本批量导入
          </button>
        </div>

        <input
          value={playlistName}
          onChange={(e) => setPlaylistName(e.target.value)}
          placeholder="自定义歌单名（选填，留空自动获取原歌单名）"
          style={{
            width: '100%',
            height: 38,
            padding: '0 12px',
            borderRadius: 'var(--radius-btn)',
            border: '1px solid var(--border)',
            background: 'var(--surface)',
            color: 'var(--text-primary)',
            marginBottom: 12,
          }}
        />

        {mode === 'url' ? (
          <>
            <div className="chip-row" style={{ marginBottom: 10 }}>
              {(
                [
                  ['netease', '网易云音乐'],
                  ['qq', 'QQ 音乐'],
                  ['apple', 'Apple Music'],
                  ['kugou', '酷狗'],
                ] as Array<[Exclude<PlaylistOriginPlatform, 'local'>, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  className={`chip ${platformHint === id ? 'active' : ''}`}
                  onClick={() => setPlatformHint(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={urlOrId}
              onChange={(e) => {
                setUrlOrId(e.target.value);
                setErrorMsg(null);
              }}
              placeholder="粘贴网易云 / QQ 音乐 / Apple Music / 酷狗歌单链接、短链、分享文案或纯数字 ID..."
              style={{
                width: '100%',
                padding: 12,
                borderRadius: 'var(--radius-btn)',
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                color: 'var(--text-primary)',
                fontSize: 13,
                resize: 'vertical',
              }}
            />
          </>
        ) : (
          <>
            <div className="chip-row" style={{ marginBottom: 10 }}>
              <button
                className={`chip ${textFormat === 'title-artist' ? 'active' : ''}`}
                onClick={() => setTextFormat('title-artist')}
              >
                歌名 - 歌手
              </button>
              <button
                className={`chip ${textFormat === 'artist-title' ? 'active' : ''}`}
                onClick={() => setTextFormat('artist-title')}
              >
                歌手 - 歌名
              </button>
            </div>
            <textarea
              rows={6}
              value={textContent}
              onChange={(e) => {
                setTextContent(e.target.value);
                setErrorMsg(null);
              }}
              placeholder={'每行一首，例如：\n晴天 - 周杰伦\n夜に駆ける - YOASOBI'}
              style={{
                width: '100%',
                padding: 12,
                borderRadius: 'var(--radius-btn)',
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                color: 'var(--text-primary)',
                fontSize: 13,
                resize: 'vertical',
              }}
            />
          </>
        )}

        {errorMsg && (
          <div
            style={{
              marginTop: 12,
              padding: '10px 12px',
              borderRadius: 'var(--radius-btn)',
              background: 'var(--danger-soft)',
              border: '1px solid var(--danger)',
              color: 'var(--danger)',
              fontSize: 12.5,
              lineHeight: 1.5,
            }}
          >
            {errorMsg}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
          <button className="btn-secondary" disabled={busy} onClick={() => setOpen(false)}>
            取消
          </button>
          <button className="btn-primary" disabled={busy} onClick={() => void handleImport()}>
            {busy && <Loader2 size={15} style={{ animation: 'vinylSpin 0.9s linear infinite' }} />}
            <span>{busy ? '正在解析并匹配音源...' : '开始导入'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const RematchModal: React.FC = () => {
  const target = useDesktopStore((s) => s.rematchTarget);
  const setTarget = useDesktopStore((s) => s.setRematchTarget);
  const replacePlaylistRowTrack = useDesktopStore((s) => s.replacePlaylistRowTrack);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<TrackItem[]>([]);
  const [loading, setLoading] = useState(false);

  const runSearch = async (q: string) => {
    if (!q.trim() || !window.onkyo) return;
    setLoading(true);
    try {
      const items = await window.onkyo.searchTracks(q.trim(), undefined, 14);
      setResults(items);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (target) {
      const initQ = `${target.rawTitle} ${target.rawArtist}`.trim();
      setQuery(initQ);
      void runSearch(initQ);
    } else {
      setResults([]);
    }
  }, [target]);

  if (!target) return null;

  return (
    <div className="modal-backdrop" onClick={() => setTarget(null)}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="section-header" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 17 }}>手动搜索换源</h3>
          <button className="icon-btn" onClick={() => setTarget(null)}>
            <X size={17} />
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void runSearch(query)}
            style={{
              flex: 1,
              height: 38,
              padding: '0 12px',
              borderRadius: 'var(--radius-btn)',
              border: '1px solid var(--border)',
              background: 'var(--surface)',
              color: 'var(--text-primary)',
            }}
          />
          <button className="btn-primary" onClick={() => void runSearch(query)}>
            <Search size={14} />
            <span>搜索</span>
          </button>
        </div>

        {loading ? (
          <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)' }}>
            正在检索多源曲库...
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 340, overflowY: 'auto' }}>
            {results.map((cand) => (
              <div
                key={cand.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '9px 12px',
                  borderRadius: 'var(--radius-btn)',
                  border: '1px solid var(--border)',
                  background: 'var(--surface)',
                }}
              >
                <div style={{ minWidth: 0, flex: 1, paddingRight: 10 }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>{cand.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                    [{cand.pluginId === 'builtin_qq_vkeys' ? 'QQ' : cand.pluginId === 'builtin_mscd' ? 'MSCD' : cand.pluginId === 'builtin_kuwo_studio' ? '酷我原唱' : cand.pluginId}]{' '}
                    <ArtistLinks artist={cand.artist} /> · {formatDurationMs(cand.durationMs)}
                  </div>
                </div>
                <button
                  className="btn-primary"
                  style={{ height: 30, padding: '0 12px', fontSize: 12 }}
                  onClick={() => {
                    if (target.playlistId && target.rowId) {
                      void replacePlaylistRowTrack(target.playlistId, target.rowId, cand);
                    }
                    setTarget(null);
                  }}
                >
                  绑定此源
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const UpdateModal: React.FC = () => {
  const open = useDesktopStore((s) => s.updateModalOpen);
  const setOpen = useDesktopStore((s) => s.setUpdateModalOpen);
  const upd = useDesktopStore((s) => s.availableUpdate);
  const downloading = useDesktopStore((s) => s.downloadingUpdate);
  const installing = useDesktopStore((s) => s.installingUpdate);
  const progress = useDesktopStore((s) => s.downloadProgress);
  const downloadedPath = useDesktopStore((s) => s.downloadedInstallerPath);
  const error = useDesktopStore((s) => s.updateError);
  const startDownload = useDesktopStore((s) => s.startUpdateDownload);
  const cancelDownload = useDesktopStore((s) => s.cancelUpdateDownload);
  const installUpdate = useDesktopStore((s) => s.installDownloadedUpdate);
  const ignoreUpdate = useDesktopStore((s) => s.ignoreAvailableUpdate);

  if (!open || !upd) return null;

  const modeLabel = upd.runtimeMode === 'portable' ? '绿色便携版' : '标准安装版';

  return (
    <div className="modal-backdrop" onClick={() => !installing && setOpen(false)}>
      <div className="modal-panel" style={{ maxWidth: 510 }} onClick={(e) => e.stopPropagation()}>
        <div className="section-header" style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Sparkles size={19} color="var(--primary)" />
            <div>
              <h3 style={{ margin: 0, fontSize: 18, fontFamily: 'var(--font-heading)' }}>
                发现 PC 新版本 v{upd.latestVersion}
              </h3>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                当前 v{upd.currentVersion} → 最新 v{upd.latestVersion}（{modeLabel} · 软件内直更）
              </div>
            </div>
          </div>
          <button className="icon-btn" disabled={installing} onClick={() => setOpen(false)}>
            <X size={17} />
          </button>
        </div>

        <div
          style={{
            padding: 14,
            borderRadius: 'var(--radius-btn)',
            background: 'var(--surface-soft)',
            border: '1px solid var(--border)',
            maxHeight: 220,
            overflowY: 'auto',
            fontSize: 13,
            lineHeight: 1.65,
            whiteSpace: 'pre-wrap',
            color: 'var(--text-primary)',
          }}
        >
          {upd.releaseNotes}
        </div>

        {downloading && progress && (
          <div style={{ marginTop: 14 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: 12,
                marginBottom: 6,
                gap: 8,
              }}
            >
              <span style={{ color: 'var(--text-secondary)' }}>
                {progress.mirrorLabel || (progress.usingMirror ? '高速镜像线路' : '官方直连线路')}
                {progress.totalBytes > 0
                  ? ` · ${formatMb(progress.bytesWritten)} / ${formatMb(progress.totalBytes)}`
                  : progress.bytesWritten > 0
                    ? ` · 已下载 ${formatMb(progress.bytesWritten)}`
                    : ''}
                {progress.speedBytesPerSec > 0
                  ? ` · ${(progress.speedBytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`
                  : ''}
              </span>
              <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                {progress.percent}%
              </span>
            </div>
            <div
              style={{
                width: '100%',
                height: 7,
                borderRadius: 99,
                background: 'var(--surface-soft)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${progress.percent}%`,
                  height: '100%',
                  background: 'var(--primary-grad)',
                  transition: 'width 0.15s ease',
                }}
              />
            </div>
          </div>
        )}

        {downloadedPath && !downloading && (
          <div
            style={{
              marginTop: 12,
              padding: '9px 12px',
              borderRadius: 'var(--radius-btn)',
              background: 'var(--surface-soft)',
              border: '1px solid var(--primary)',
              color: 'var(--text-primary)',
              fontSize: 12.5,
              lineHeight: 1.5,
            }}
          >
            更新包已在软件内下载完成。点击下方按钮将
            {upd.runtimeMode === 'portable'
              ? '自动替换当前便携版并重启到新版本'
              : '在后台静默覆盖更新并自动重启'}
            ，无需打开浏览器。
          </div>
        )}

        {error && (
          <div
            style={{
              marginTop: 12,
              padding: '9px 12px',
              borderRadius: 'var(--radius-btn)',
              background: 'var(--danger-soft)',
              border: '1px solid var(--danger)',
              color: 'var(--danger)',
              fontSize: 12.5,
            }}
          >
            {error}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: 18,
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', gap: 8 }}>
            {downloading ? (
              <button
                className="btn-secondary"
                onClick={() => void cancelDownload()}
                style={{ height: 34, fontSize: 12.5 }}
              >
                取消下载
              </button>
            ) : (
              <button
                className="btn-secondary"
                disabled={installing}
                onClick={ignoreUpdate}
                style={{ height: 34, fontSize: 12.5 }}
              >
                忽略此版本
              </button>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            {downloadedPath ? (
              <button
                className="btn-primary"
                disabled={installing}
                onClick={() => void installUpdate()}
              >
                {installing ? (
                  <Loader2 size={14} style={{ animation: 'vinylSpin 0.9s linear infinite' }} />
                ) : (
                  <RefreshCw size={14} />
                )}
                <span>
                  {installing ? '正在应用更新并重启...' : `立即更新并重启 v${upd.latestVersion}`}
                </span>
              </button>
            ) : (
              <button
                className="btn-primary"
                disabled={downloading}
                onClick={() => void startDownload()}
              >
                {downloading ? (
                  <Loader2 size={14} style={{ animation: 'vinylSpin 0.9s linear infinite' }} />
                ) : (
                  <Download size={14} />
                )}
                <span>
                  {downloading
                    ? '软件内下载中...'
                    : error
                      ? '软件内重试下载'
                      : '立即软件内下载更新'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
