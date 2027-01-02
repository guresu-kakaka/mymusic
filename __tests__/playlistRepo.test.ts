const mockRunAsync = jest.fn();
const mockGetFirstAsync = jest.fn();
const mockGetAllAsync = jest.fn();
const mockExecAsync = jest.fn();

jest.mock('@/db/schema', () => ({
  getDatabase: jest.fn(async () => ({
    execAsync: mockExecAsync,
    runAsync: mockRunAsync,
    getFirstAsync: mockGetFirstAsync,
    getAllAsync: mockGetAllAsync,
  })),
}));

import { PlaylistRepo, TrackRepo } from '@/db/repositories';

describe('PlaylistRepo & TrackRepo ordering', () => {
  beforeEach(() => {
    mockRunAsync.mockReset();
    mockGetFirstAsync.mockReset();
    mockGetAllAsync.mockReset();
    mockExecAsync.mockReset();
  });

  it('deletes the target playlist_tracks row and bumps playlists.updated_at', async () => {
    mockGetFirstAsync.mockResolvedValueOnce({ playlist_id: 'pl_123' });
    mockRunAsync.mockResolvedValue({ changes: 1 });

    await PlaylistRepo.removeItem(42);

    expect(mockGetFirstAsync).toHaveBeenCalledWith(
      'SELECT playlist_id FROM playlist_tracks WHERE id = ?',
      [42]
    );
    expect(mockRunAsync).toHaveBeenNthCalledWith(
      1,
      'DELETE FROM playlist_tracks WHERE id = ?',
      [42]
    );
    expect(mockRunAsync).toHaveBeenNthCalledWith(
      2,
      'UPDATE playlists SET updated_at = ? WHERE id = ?',
      [expect.any(Number), 'pl_123']
    );
  });

  it('handles missing row without updating playlists table', async () => {
    mockGetFirstAsync.mockResolvedValueOnce(null);
    mockRunAsync.mockResolvedValue({ changes: 0 });

    await PlaylistRepo.removeItem(999);

    expect(mockRunAsync).toHaveBeenCalledTimes(1);
    expect(mockRunAsync).toHaveBeenCalledWith(
      'DELETE FROM playlist_tracks WHERE id = ?',
      [999]
    );
  });

  it('prepends newly added track to position 0 by shifting existing playlist rows down', async () => {
    mockRunAsync.mockResolvedValue({ changes: 1 });

    await PlaylistRepo.prependTrackItem({
      playlistId: 'pl_top',
      trackId: 'builtin_qq_vkeys::mid1',
      matchStatus: 'matched',
      rawTitle: '晴天',
      rawArtist: '周杰伦',
      rawDurationMs: 269000,
    });

    expect(mockRunAsync).toHaveBeenNthCalledWith(
      1,
      'UPDATE playlist_tracks SET position = position + 1 WHERE playlist_id = ?',
      ['pl_top']
    );
    expect(mockRunAsync).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('VALUES (?, ?, 0, ?, ?, ?, ?)'),
      ['pl_top', 'builtin_qq_vkeys::mid1', 'matched', '晴天', '周杰伦', 269000]
    );
    expect(mockRunAsync).toHaveBeenNthCalledWith(
      3,
      'UPDATE playlists SET updated_at = ? WHERE id = ?',
      [expect.any(Number), 'pl_top']
    );
  });

  it('bumps created_at when favoriting so old tracks move to the top of favorites', async () => {
    mockRunAsync.mockResolvedValue({ changes: 1 });

    await TrackRepo.toggleFavorite('track_old', true);
    expect(mockRunAsync).toHaveBeenCalledWith(
      'UPDATE tracks SET is_favorite = 1, created_at = ? WHERE id = ?',
      [expect.any(Number), 'track_old']
    );

    mockRunAsync.mockClear();
    await TrackRepo.toggleFavorite('track_old', false);
    expect(mockRunAsync).toHaveBeenCalledWith(
      'UPDATE tracks SET is_favorite = 0 WHERE id = ?',
      ['track_old']
    );
  });
});
