import { TrackMeta } from '@/types';
import { PluginManager } from '@/plugins/manager';
import { RawImportTrack } from './urlParser';

export interface TrackMatchOutcome {
  raw: RawImportTrack;
  matchedTrack: TrackMeta | null;
  score: number;
  status: 'matched' | 'unmatched';
}

const NOISE_BRACKET_RE =
  /[\(\[（【][^)\]）】]*(?:live|feat\.?|ft\.?|remaster(?:ed)?|official|version|ver\.?|deluxe|radio edit|explicit|acoustic|from\s|ost|伴奏|纯音乐|翻唱|现场|完整版|无损|高音质|dj|remix|电影|电视|插曲|主题曲|片尾曲|片头曲)[^)\]）】]*[\)\]）】]/gi;

const VERSION_PENALTY_RE =
  /(?:伴奏|纯音乐|instrumental|karaoke|翻唱|cover|dj版|dj\s|remix|加速版|降调版|电音版|铃声|片段)/i;

/**
 * Normalizes track title / artist strings by converting full-width chars,
 * removing noise tags like (Live), (feat. ...), （伴奏）, and collapsing whitespace.
 */
export function normalizeText(input: string): string {
  const halfWidth = input.replace(/[\uFF01-\uFF5E]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
  );

  return halfWidth
    .toLowerCase()
    .replace(NOISE_BRACKET_RE, ' ')
    .replace(/\b(?:feat\.?|ft\.?)\s+[^-–—/|]+/gi, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts a clean core title by stripping parenthetical subtitles and trailing " - subtitle".
 */
export function extractCoreTitle(title: string): string {
  const stripped = title
    .replace(/[\(\[（【][^)\]）】]*[\)\]）】]/g, ' ')
    .replace(/\s+[-–—]\s+(?:live|from\s.*|remaster.*|single.*|radio.*|.*版|.*主题曲|.*插曲).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped || title.trim();
}

/**
 * Splits multi-artist strings ("周杰伦 / 梁心颐", "A & B", "A、B") into normalized tokens.
 */
export function splitArtists(artist: string): string[] {
  if (!artist || /^unknown artist$/i.test(artist.trim())) return [];
  return artist
    .split(/\s*(?:\/|、|&|,|，|;|；|\+|×|\sfeat\.?\s|\sft\.?\s|\swith\s)\s*/i)
    .map((part) => normalizeText(part))
    .filter((part) => part.length > 0 && part !== 'unknown artist');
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
    return na.includes(nb) || nb.includes(na) ? 0.78 : 0;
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

function charOverlapRatio(a: string, b: string): number {
  const na = normalizeText(a).replace(/\s+/g, '');
  const nb = normalizeText(b).replace(/\s+/g, '');
  if (!na || !nb) return 0;
  const setA = new Set(na.split(''));
  const setB = new Set(nb.split(''));
  let hit = 0;
  for (const ch of setA) {
    if (setB.has(ch)) hit += 1;
  }
  const union = setA.size + setB.size - hit;
  return union > 0 ? hit / union : 0;
}

/**
 * Scores how well a candidate TrackMeta matches a RawImportTrack (0 to 100).
 * Uses core-title matching, multi-artist token overlap, duration tolerance,
 * and soft penalties for unintended covers/instrumentals.
 */
export function scoreTrackCandidate(
  raw: RawImportTrack,
  candidate: TrackMeta
): number {
  const rawCore = extractCoreTitle(raw.title);
  const candCore = extractCoreTitle(candidate.title);

  const normRawTitle = normalizeText(raw.title);
  const normCandTitle = normalizeText(candidate.title);
  const normRawCore = normalizeText(rawCore);
  const normCandCore = normalizeText(candCore);

  const titleSim = Math.max(
    bigramSimilarity(raw.title, candidate.title),
    bigramSimilarity(rawCore, candCore)
  );
  const charOverlap = charOverlapRatio(rawCore, candCore);

  let titleScore =
    Math.max(titleSim, charOverlap >= 0.55 ? charOverlap * 0.78 : 0) * 62;
  if (
    (normRawTitle && normCandTitle && normRawTitle === normCandTitle) ||
    (normRawCore && normCandCore && normRawCore === normCandCore)
  ) {
    titleScore = 62;
  } else if (
    normRawCore &&
    normCandCore &&
    (normCandCore.includes(normRawCore) || normRawCore.includes(normCandCore))
  ) {
    titleScore = Math.max(titleScore, 50);
  } else if (
    normRawTitle &&
    normCandTitle &&
    (normCandTitle.includes(normRawTitle) || normRawTitle.includes(normCandTitle))
  ) {
    titleScore = Math.max(titleScore, 48);
  }

  // Multi-artist token matching
  let artistScore = 0;
  const rawArtists = splitArtists(raw.artist);
  const candArtists = splitArtists(candidate.artist);
  const rawArtistNorm = normalizeText(raw.artist);
  const candArtistNorm = normalizeText(candidate.artist);

  if (rawArtists.length === 0) {
    artistScore = 16;
  } else if (
    candArtistNorm &&
    (candArtistNorm.includes(rawArtistNorm) ||
      rawArtistNorm.includes(candArtistNorm))
  ) {
    artistScore = 30;
  } else if (candArtists.length > 0) {
    let bestArtistSim = 0;
    for (const ra of rawArtists) {
      for (const ca of candArtists) {
        if (ra === ca || ca.includes(ra) || ra.includes(ca)) {
          bestArtistSim = 1;
          break;
        }
        bestArtistSim = Math.max(bestArtistSim, bigramSimilarity(ra, ca));
      }
      if (bestArtistSim === 1) break;
    }
    artistScore = bestArtistSim * 30;
  }

  // Duration tolerance (softened so slight live/remaster diffs still match)
  let durationScore = 6;
  if (
    raw.durationMs &&
    raw.durationMs > 0 &&
    candidate.durationMs &&
    candidate.durationMs > 0
  ) {
    const diffSec = Math.abs(raw.durationMs - candidate.durationMs) / 1000;
    if (diffSec <= 6) {
      durationScore = 10;
    } else if (diffSec <= 20) {
      durationScore = 5;
    } else if (diffSec <= 45) {
      durationScore = 0;
    } else {
      durationScore = -6;
    }
  }

  // Soft penalty for DJ/Cover/Instrumental unless requested in raw title
  let penalty = 0;
  if (
    !VERSION_PENALTY_RE.test(raw.title) &&
    VERSION_PENALTY_RE.test(candidate.title)
  ) {
    penalty = 12;
  }

  return Math.max(
    0,
    Math.min(100, Math.round(titleScore + artistScore + durationScore - penalty))
  );
}

export const PREFERRED_PLAYLIST_PLUGIN_ID = 'builtin_mscd';

export function isExcludedPlaylistPlugin(pluginId: string): boolean {
  return pluginId.startsWith('lx_fish');
}

export function selectBestMatch(
  raw: RawImportTrack,
  candidates: TrackMeta[],
  minScoreThreshold = 34
): { track: TrackMeta | null; score: number } {
  let best: TrackMeta | null = null;
  let bestScore = -1;
  let bestRankScore = -1;

  for (const cand of candidates) {
    if (isExcludedPlaylistPlugin(cand.pluginId)) continue;
    const score = scoreTrackCandidate(raw, cand);
    // Strongly prefer MSCD over other sources when both are valid matches
    const sourceBonus =
      score >= minScoreThreshold && cand.pluginId === PREFERRED_PLAYLIST_PLUGIN_ID
        ? 12
        : 0;
    const rankScore = score + sourceBonus;
    if (
      rankScore > bestRankScore ||
      (rankScore === bestRankScore && score > bestScore)
    ) {
      bestRankScore = rankScore;
      bestScore = score;
      best = cand;
    }
  }

  if (best && bestScore >= minScoreThreshold) {
    return { track: best, score: bestScore };
  }
  return { track: null, score: Math.max(0, bestScore) };
}

function buildSearchQueries(raw: RawImportTrack): string[] {
  const queries: string[] = [];
  const pushUnique = (q: string) => {
    const cleaned = q.replace(/\s+/g, ' ').trim();
    if (cleaned && !queries.includes(cleaned)) {
      queries.push(cleaned);
    }
  };

  const hasArtist = Boolean(
    raw.artist && !/^unknown artist$/i.test(raw.artist.trim())
  );
  const firstArtist = raw.artist
    ? raw.artist.split(/\s*(?:\/|、|&|,|，|;|；)\s*/)[0]?.trim() || ''
    : '';
  const coreTitle = extractCoreTitle(raw.title);

  // Round 1: exact title + primary artist (highest precision)
  if (hasArtist && firstArtist) {
    pushUnique(`${raw.title} ${firstArtist}`);
  } else {
    pushUnique(raw.title);
  }

  // Round 2: stripped core title + primary artist (handles "(Live)" / "feat." / subtitles)
  if (hasArtist && firstArtist && coreTitle !== raw.title) {
    pushUnique(`${coreTitle} ${firstArtist}`);
  }

  // Round 3: pure core title only (handles translated/English vs Chinese artist names)
  pushUnique(coreTitle);

  return queries;
}

/**
 * Multi-round progressive search matcher:
 * 1) Always prioritizes MSCD (`builtin_mscd`) first
 * 2) Never matches `lx_fish*` sources
 * 3) Falls back to other enabled non-fish sources only when MSCD has no strong match
 */
export async function matchSingleTrack(
  raw: RawImportTrack
): Promise<TrackMatchOutcome> {
  const queries = buildSearchQueries(raw);
  const seenKeys = new Set<string>();
  const allCandidates: TrackMeta[] = [];
  let bestSoFar: { track: TrackMeta | null; score: number } = {
    track: null,
    score: 0,
  };

  const addCandidates = (items: TrackMeta[]) => {
    for (const item of items) {
      if (isExcludedPlaylistPlugin(item.pluginId)) continue;
      const key = `${item.pluginId}:${item.id}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        allCandidates.push(item);
      }
    }
  };

  // Phase 1: Prioritize MSCD source first
  for (let i = 0; i < queries.length; i++) {
    const q = queries[i];
    try {
      const mscdRes = await PluginManager.searchAll(q, {
        pluginId: PREFERRED_PLAYLIST_PLUGIN_ID,
        limit: 10,
      });
      addCandidates(mscdRes.items);
      const picked = selectBestMatch(raw, allCandidates, 34);
      if (picked.track) {
        bestSoFar = picked;
      }
      if (bestSoFar.track && bestSoFar.score >= 48) {
        return {
          raw,
          matchedTrack: bestSoFar.track,
          score: bestSoFar.score,
          status: 'matched',
        };
      }
    } catch {
      // Continue to next query or multi-source fallback
    }
  }

  // Phase 2: Fallback to all other enabled non-fish sources
  for (let i = 0; i < queries.length; i++) {
    const q = queries[i];
    try {
      const searchRes = await PluginManager.searchAll(q, { limit: 10 });
      addCandidates(searchRes.items);
      const picked = selectBestMatch(raw, allCandidates, 34);
      if (
        picked.track &&
        (!bestSoFar.track ||
          picked.track.pluginId === PREFERRED_PLAYLIST_PLUGIN_ID ||
          picked.score > bestSoFar.score + 12)
      ) {
        bestSoFar = picked;
      }
      if (bestSoFar.track && bestSoFar.score >= 56) {
        break;
      }
    } catch {
      // Continue to next fallback query
    }
  }

  return {
    raw,
    matchedTrack: bestSoFar.track,
    score: bestSoFar.score,
    status: bestSoFar.track ? 'matched' : 'unmatched',
  };
}

export async function matchPlaylistTracks(
  rawTracks: RawImportTrack[],
  onProgress?: (completed: number, total: number, current: RawImportTrack) => void
): Promise<TrackMatchOutcome[]> {
  const outcomes: TrackMatchOutcome[] = [];

  for (let i = 0; i < rawTracks.length; i++) {
    const raw = rawTracks[i];
    onProgress?.(i, rawTracks.length, raw);
    const outcome = await matchSingleTrack(raw);
    outcomes.push(outcome);
  }

  onProgress?.(rawTracks.length, rawTracks.length, rawTracks[rawTracks.length - 1]);
  return outcomes;
}
