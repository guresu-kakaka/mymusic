import { TrackMeta } from '@/types';
import { PluginManager } from '@/plugins/manager';
import { RawImportTrack } from './urlParser';

export interface TrackMatchOutcome {
  raw: RawImportTrack;
  matchedTrack: TrackMeta | null;
  score: number;
  status: 'matched' | 'unmatched';
}

/**
 * Normalizes track title / artist strings by converting full-width chars,
 * removing noise tags like (Live), (feat. ...), （伴奏）, and collapsing whitespace.
 */
export function normalizeText(input: string): string {
  // Convert full-width ASCII to half-width
  const halfWidth = input.replace(/[\uFF01-\uFF5E]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
  );

  return halfWidth
    .toLowerCase()
    .replace(/\((?:live|feat\.?[^)]*|ft\.?[^)]*|remaster(?:ed)?|official[^)]*|伴奏|纯音乐|翻唱|dj[^)]*)\)/gi, ' ')
    .replace(/\[(?:live|feat\.?[^\]]*|ft\.?[^\]]*|dj[^\]]*|伴奏)\]/gi, ' ')
    .replace(/（(?:live|伴奏|纯音乐|翻唱|现场版?)）/gi, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Computes Dice coefficient similarity over character bigrams (works well for both CJK and Latin).
 */
export function bigramSimilarity(a: string, b: string): number {
  const na = normalizeText(a).replace(/\s+/g, '');
  const nb = normalizeText(b).replace(/\s+/g, '');
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.length === 1 || nb.length === 1) {
    return na.includes(nb) || nb.includes(na) ? 0.7 : 0;
  }

  const bigramsA = new Map<string, number>();
  for (let i = 0; i < na.length - 1; i++) {
    const bg = na.slice(i, i + 2);
    bigramsA.set(bg, (bigramsA.get(bg) ?? 0) + 1);
  }

  let intersection = 0;
  for (let i = 0; i < nb.length - 1; i++) {
    const bg = nb.slice(i, i + 2);
    const count = bigramsA.get(bg) ?? 0;
    if (count > 0) {
      intersection += 1;
      bigramsA.set(bg, count - 1);
    }
  }

  return (2 * intersection) / (na.length - 1 + (nb.length - 1));
}

/**
 * Scores how well a candidate TrackMeta matches a RawImportTrack (0 to 100).
 */
export function scoreTrackCandidate(
  raw: RawImportTrack,
  candidate: TrackMeta
): number {
  const titleSim = bigramSimilarity(raw.title, candidate.title);
  const normRawTitle = normalizeText(raw.title);
  const normCandTitle = normalizeText(candidate.title);

  let titleScore = titleSim * 60;
  if (normRawTitle && normCandTitle && normRawTitle === normCandTitle) {
    titleScore = 60;
  } else if (
    normRawTitle &&
    normCandTitle &&
    (normCandTitle.includes(normRawTitle) || normRawTitle.includes(normCandTitle))
  ) {
    titleScore = Math.max(titleScore, 46);
  }

  let artistScore = 0;
  const rawArtistNorm = normalizeText(raw.artist);
  const candArtistNorm = normalizeText(candidate.artist);
  if (!rawArtistNorm || rawArtistNorm === 'unknown artist') {
    artistScore = 15;
  } else if (
    candArtistNorm.includes(rawArtistNorm) ||
    rawArtistNorm.includes(candArtistNorm)
  ) {
    artistScore = 30;
  } else {
    artistScore = bigramSimilarity(raw.artist, candidate.artist) * 30;
  }

  let durationScore = 5;
  if (raw.durationMs && raw.durationMs > 0 && candidate.durationMs && candidate.durationMs > 0) {
    const diffSec = Math.abs(raw.durationMs - candidate.durationMs) / 1000;
    if (diffSec <= 5) {
      durationScore = 10;
    } else if (diffSec <= 15) {
      durationScore = 4;
    } else {
      durationScore = -10;
    }
  }

  return Math.max(0, Math.min(100, Math.round(titleScore + artistScore + durationScore)));
}

export function selectBestMatch(
  raw: RawImportTrack,
  candidates: TrackMeta[],
  minScoreThreshold = 42
): { track: TrackMeta | null; score: number } {
  let best: TrackMeta | null = null;
  let bestScore = -1;

  for (const cand of candidates) {
    const score = scoreTrackCandidate(raw, cand);
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  if (best && bestScore >= minScoreThreshold) {
    return { track: best, score: bestScore };
  }
  return { track: null, score: Math.max(0, bestScore) };
}

export async function matchPlaylistTracks(
  rawTracks: RawImportTrack[],
  onProgress?: (completed: number, total: number, current: RawImportTrack) => void
): Promise<TrackMatchOutcome[]> {
  const outcomes: TrackMatchOutcome[] = [];

  for (let i = 0; i < rawTracks.length; i++) {
    const raw = rawTracks[i];
    onProgress?.(i, rawTracks.length, raw);

    const query =
      raw.artist && raw.artist !== 'Unknown Artist'
        ? `${raw.title} ${raw.artist}`
        : raw.title;

    try {
      const searchRes = await PluginManager.searchAll(query, { limit: 6 });
      const { track, score } = selectBestMatch(raw, searchRes.items);
      outcomes.push({
        raw,
        matchedTrack: track,
        score,
        status: track ? 'matched' : 'unmatched',
      });
    } catch {
      outcomes.push({
        raw,
        matchedTrack: null,
        score: 0,
        status: 'unmatched',
      });
    }
  }

  onProgress?.(rawTracks.length, rawTracks.length, rawTracks[rawTracks.length - 1]);
  return outcomes;
}
