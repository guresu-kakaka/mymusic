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

import { PlaylistRepo } from '@/db/repositories';

describe('PlaylistRepo.removeItem', () => {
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
});
