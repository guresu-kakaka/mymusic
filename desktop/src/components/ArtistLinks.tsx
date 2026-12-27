import React from 'react';
import { useDesktopStore } from '../store/useDesktopStore';

interface ArtistLinksProps {
  artist?: string | null;
  style?: React.CSSProperties;
  className?: string;
}

const NON_SEARCHABLE = new Set(['', '—', '-', 'Unknown', 'Unknown Artist', '未知歌手', '本地歌手']);

/**
 * Splits multi-artist strings (e.g. "周杰伦 / 费玉清") into clickable artist links.
 * Clicking any artist immediately closes overlays and searches that artist's catalog.
 */
export const ArtistLinks: React.FC<ArtistLinksProps> = ({ artist, style, className }) => {
  const searchArtist = useDesktopStore((s) => s.searchArtist);
  const raw = String(artist || '').trim();

  if (!raw || NON_SEARCHABLE.has(raw)) {
    return <span style={style} className={className}>{raw || '—'}</span>;
  }

  const parts = raw
    .split(/\s*(?:\/|、|&|,|，)\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    return <span style={style} className={className}>{raw}</span>;
  }

  return (
    <span style={style} className={className}>
      {parts.map((name, idx) => (
        <React.Fragment key={`${name}_${idx}`}>
          {idx > 0 && <span style={{ opacity: 0.6 }}> / </span>}
          <span
            role="button"
            tabIndex={0}
            className="artist-link"
            title={`搜索「${name}」的歌曲`}
            onClick={(e) => {
              e.stopPropagation();
              searchArtist(name);
            }}
            onDoubleClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                searchArtist(name);
              }
            }}
          >
            {name}
          </span>
        </React.Fragment>
      ))}
    </span>
  );
};
