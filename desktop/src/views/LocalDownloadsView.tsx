import React, { useState } from 'react';
import { FolderPlus, Play, RefreshCw, Trash2, X } from 'lucide-react';
import { useDesktopStore } from '../store/useDesktopStore';
import { TrackTable } from '../components/TrackTable';
import { formatBytes } from '../utils/lrcParser';

export const LocalDownloadsView: React.FC = () => {
  const cachedTracks = useDesktopStore((s) => s.cachedTracks);
  const localFolders = useDesktopStore((s) => s.localFolders);
  const localTracks = useDesktopStore((s) => s.localTracks);
  const playTrack = useDesktopStore((s) => s.playTrack);
  const addLocalFolder = useDesktopStore((s) => s.addLocalFolder);
  const removeLocalFolder = useDesktopStore((s) => s.removeLocalFolder);
  const rescanLocalFolders = useDesktopStore((s) => s.rescanLocalFolders);
  const removeCachedTrack = useDesktopStore((s) => s.removeCachedTrack);
  const clearAllCache = useDesktopStore((s) => s.clearAllCache);

  const [tab, setTab] = useState<'local' | 'cache'>('local');

  const totalCacheBytes = cachedTracks.reduce((acc, t) => acc + (t.cacheSize || 0), 0);
  const activeList = tab === 'local' ? localTracks : cachedTracks;

  return (
    <div>
      <div className="section-header">
        <div>
          <h2 className="section-title">本地和下载</h2>
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4 }}>
            本地音乐 {localTracks.length} 首（自动识别同名 .lrc 歌词） · 离线缓存 {cachedTracks.length} 首（{formatBytes(totalCacheBytes)}）
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          {activeList.length > 0 && (
            <button className="btn-primary" onClick={() => void playTrack(activeList[0], activeList)}>
              <Play size={14} fill="currentColor" />
              <span>播放全部</span>
            </button>
          )}
          {tab === 'local' ? (
            <>
              <button className="btn-secondary" onClick={() => void addLocalFolder()}>
                <FolderPlus size={15} />
                <span>添加音乐文件夹</span>
              </button>
              {localFolders.length > 0 && (
                <button className="btn-secondary" onClick={() => void rescanLocalFolders()}>
                  <RefreshCw size={14} />
                  <span>重新扫描</span>
                </button>
              )}
            </>
          ) : (
            cachedTracks.length > 0 && (
              <button
                className="btn-danger"
                onClick={() =>
                  window.confirm('确定清空全部离线音频缓存文件吗？') && void clearAllCache()
                }
              >
                <Trash2 size={14} />
                <span>清空缓存</span>
              </button>
            )
          )}
        </div>
      </div>

      <div className="chip-row">
        <button className={`chip ${tab === 'local' ? 'active' : ''}`} onClick={() => setTab('local')}>
          本地音乐文件夹 ({localTracks.length})
        </button>
        <button className={`chip ${tab === 'cache' ? 'active' : ''}`} onClick={() => setTab('cache')}>
          在线离线下载 ({cachedTracks.length})
        </button>
      </div>

      {tab === 'local' && localFolders.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
          {localFolders.map((folder) => (
            <div
              key={folder}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '5px 10px',
                borderRadius: 'var(--radius-pill)',
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                fontSize: 12,
                color: 'var(--text-secondary)',
              }}
            >
              <span>{folder}</span>
              <button
                className="icon-btn"
                style={{ width: 20, height: 20 }}
                onClick={() => void removeLocalFolder(folder)}
                title="移除此目录"
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      <TrackTable
        rows={activeList.map((tr) => ({
          key: tr.id,
          track: tr,
          rawTitle: tr.title,
          rawArtist: tr.artist,
          rawDurationMs: tr.durationMs,
        }))}
        isCacheView={tab === 'cache'}
        onRemoveCache={
          tab === 'cache'
            ? (trackId, title) => {
                if (window.confirm(`确定删除《${title}》的离线缓存吗？`)) {
                  void removeCachedTrack(trackId);
                }
              }
            : undefined
        }
        emptyText={
          tab === 'local'
            ? '点击右上角「添加音乐文件夹」扫描电脑本地 MP3 / FLAC / WAV / M4A 音频'
            : '暂无离线缓存歌曲，在任意曲目点击下载按钮即可缓存到本地'
        }
      />
    </div>
  );
};
