import { buildLocalTasteProfile } from '@/services/recommendation/tasteProfiler';

describe('Local taste profiler', () => {
  it('ranks artists with favorites > completed plays > playlists > skipped', () => {
    const profile = buildLocalTasteProfile({
      favorites: [{ title: 'Song A', artist: 'Favorite Artist' }],
      playlistEntries: [
        { playlistName: 'Night Chill', title: 'Song B', artist: 'Playlist Artist' },
        { playlistName: 'Night Chill', title: 'Song C', artist: 'Skipped Artist' },
      ],
      history: [
        { title: 'Song D', artist: 'Completed Artist', completed: true, skipped: false },
        { title: 'Song C', artist: 'Skipped Artist', completed: false, skipped: true },
        { title: 'Song C', artist: 'Skipped Artist', completed: false, skipped: true },
      ],
    });

    const names = profile.topArtists.map((a) => a.artist);
    expect(names[0]).toBe('Favorite Artist');
    expect(names[1]).toBe('Completed Artist');
    expect(names[2]).toBe('Playlist Artist');
    expect(names).not.toContain('Skipped Artist');
    expect(profile.knownTrackKeys.size).toBe(4);
  });
});
