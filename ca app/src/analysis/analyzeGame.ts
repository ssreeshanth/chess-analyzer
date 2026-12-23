import { Chess } from 'chess.js';
import {
  CLASSIFICATION_ORDER,
  type EngineLine,
  type GameReviewSummary,
  type MoveClassification,
  type PlyAnalysis,
} from '../types/chess';
import { classifyMove } from './classifier';
import { matchOpening } from './openings';

export interface PgnHeaders {
  White: string;
  Black: string;
  WhiteElo?: string;
  BlackElo?: string;
  Result: string;
  ECO?: string;
  Opening?: string;
  FEN?: string;
}

export interface ParsedMoveFrame {
  ply: number;
  moveNumber: number;
  moveSan: string;
  moveUci: string;
  from: string;
  to: string;
  color: 'w' | 'b';
  fenBefore: string;
  fenAfter: string;
}

export interface ParsedPgnPositions {
  headers: PgnHeaders;
  initialFen: string;
  frames: ParsedMoveFrame[];
}

export interface AnalysisEngine {
  evaluateFen: (fen: string, depth: number) => Promise<EngineLine[]>;
  stop: () => void;
}

export interface AnalyzeGameOptions {
  depth: number;
  onProgress?: (
    done: number,
    total: number,
    summarySoFar?: GameReviewSummary,
  ) => void;
  signal?: AbortSignal;
}

const STANDARD_STARTING_POSITION =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
const MAX_PGN_LENGTH = 250_000;
const MAX_PLIES = 600;

function createAbortError(message = 'Analysis aborted'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

function normalizeOptionalHeader(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed || trimmed === '?') {
    return undefined;
  }
  return trimmed;
}

function createEmptyCounts(): Record<MoveClassification, number> {
  const counts = {} as Record<MoveClassification, number>;
  for (const key of CLASSIFICATION_ORDER) {
    counts[key] = 0;
  }
  return counts;
}

/**
 * Parses a PGN string into normalized headers, starting FEN, and ordered
 * per-ply move frames. Rejects empty, invalid, or zero-move PGNs.
 */
export function parsePgnPositions(pgn: string): ParsedPgnPositions {
  const trimmed = pgn.trim();
  if (!trimmed) {
    throw new Error('PGN is empty. Please paste a valid PGN.');
  }
  if (trimmed.length > MAX_PGN_LENGTH) {
    throw new Error(`PGN is too large (maximum ${MAX_PGN_LENGTH.toLocaleString()} characters).`);
  }

  const chess = new Chess();
  try {
    chess.loadPgn(trimmed);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid PGN: ${detail}`);
  }

  const history = chess.history({ verbose: true });
  if (history.length === 0) {
    throw new Error('PGN contains no moves to analyze.');
  }
  if (history.length > MAX_PLIES) {
    throw new Error(`PGN exceeds the maximum supported length of ${MAX_PLIES} moves.`);
  }

  const rawHeaders = chess.getHeaders();
  const headers: PgnHeaders = {
    White: rawHeaders.White?.trim() || 'White',
    Black: rawHeaders.Black?.trim() || 'Black',
    WhiteElo: normalizeOptionalHeader(rawHeaders.WhiteElo),
    BlackElo: normalizeOptionalHeader(rawHeaders.BlackElo),
    Result: rawHeaders.Result?.trim() || '*',
    ECO: normalizeOptionalHeader(rawHeaders.ECO),
    Opening: normalizeOptionalHeader(rawHeaders.Opening),
    FEN: normalizeOptionalHeader(rawHeaders.FEN),
  };

  const initialFen = history[0].before;
  const frames: ParsedMoveFrame[] = history.map((move, index) => {
    const fullMoveToken = move.before.split(' ')[5] ?? '';
    const parsedMoveNumber = Number.parseInt(fullMoveToken, 10);
    const moveNumber =
      Number.isFinite(parsedMoveNumber) && parsedMoveNumber > 0
        ? parsedMoveNumber
        : Math.floor(index / 2) + 1;

    return {
      ply: index + 1,
      moveNumber,
      moveSan: move.san,
      moveUci: `${move.from}${move.to}${move.promotion ?? ''}`,
      from: move.from,
      to: move.to,
      color: move.color,
      fenBefore: move.before,
      fenAfter: move.after,
    };
  });

  return { headers, initialFen, frames };
}

async function evaluatePositionWithAbort(
  engine: AnalysisEngine,
  fen: string,
  depth: number,
  signal?: AbortSignal,
): Promise<EngineLine[]> {
  if (signal?.aborted) {
    throw createAbortError();
  }

  const evalPromise = engine.evaluateFen(fen, depth);
  // Prevent unhandled rejection warnings if abort wins the race and stop() rejects evalPromise.
  evalPromise.catch(() => {});

  if (!signal) {
    return evalPromise;
  }

  return new Promise<EngineLine[]>((resolve, reject) => {
    const onAbort = () => {
      engine.stop();
      reject(createAbortError());
    };

    signal.addEventListener('abort', onAbort, { once: true });

    evalPromise.then(
      (lines) => {
        signal.removeEventListener('abort', onAbort);
        if (signal.aborted) {
          reject(createAbortError());
        } else {
          resolve(lines);
        }
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        if (signal.aborted) {
          reject(createAbortError());
        } else {
          reject(err);
        }
      },
    );
  });
}

function buildSummary(
  headers: PgnHeaders,
  openingName: string,
  whiteAccuracySum: number,
  whitePlyCount: number,
  blackAccuracySum: number,
  blackPlyCount: number,
  whiteCounts: Record<MoveClassification, number>,
  blackCounts: Record<MoveClassification, number>,
  plies: PlyAnalysis[],
): GameReviewSummary {
  return {
    whiteName: headers.White,
    blackName: headers.Black,
    whiteElo: headers.WhiteElo,
    blackElo: headers.BlackElo,
    result: headers.Result,
    openingName,
    whiteAccuracy: whitePlyCount > 0 ? whiteAccuracySum / whitePlyCount : 100,
    blackAccuracy: blackPlyCount > 0 ? blackAccuracySum / blackPlyCount : 100,
    whiteCounts: { ...whiteCounts },
    blackCounts: { ...blackCounts },
    plies: [...plies],
  };
}

/**
 * Analyzes an entire PGN game sequentially, evaluating N + 1 unique positions,
 * reusing adjacent evaluations, classifying every move, and supporting clean
 * AbortSignal cancellation.
 */
export async function analyzeGame(
  pgn: string,
  engine: AnalysisEngine,
  options: AnalyzeGameOptions,
): Promise<GameReviewSummary> {
  const { depth, onProgress, signal } = options;

  if (signal?.aborted) {
    throw createAbortError();
  }

  const { headers, initialFen, frames } = parsePgnPositions(pgn);
  const totalPositions = frames.length + 1;

  const whiteCounts = createEmptyCounts();
  const blackCounts = createEmptyCounts();
  const plies: PlyAnalysis[] = [];
  const sanHistory: string[] = [];

  let whiteAccuracySum = 0;
  let whitePlyCount = 0;
  let blackAccuracySum = 0;
  let blackPlyCount = 0;

  const initialPositionKey = initialFen.split(' ').slice(0, 4).join(' ');
  let inOpeningBook = initialPositionKey === STANDARD_STARTING_POSITION;
  let lastOpeningName: string | undefined;
  let opponentJustBlundered = false;

  let evalBefore = await evaluatePositionWithAbort(engine, initialFen, depth, signal);
  onProgress?.(1, totalPositions);

  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    const evalAfter = await evaluatePositionWithAbort(
      engine,
      frame.fenAfter,
      depth,
      signal,
    );

    sanHistory.push(frame.moveSan);
    const bookMatch = inOpeningBook ? matchOpening(sanHistory) : { isBook: false };

    const result = classifyMove({
      fenBefore: frame.fenBefore,
      fenAfter: frame.fenAfter,
      moveUci: frame.moveUci,
      color: frame.color,
      evalBefore,
      evalAfter,
      isInOpeningBook: inOpeningBook && bookMatch.isBook,
      opponentJustBlundered,
    });

    const drop = Math.max(0, result.winProbBefore - result.winProbAfter);
    if (!bookMatch.isBook || drop > 5) {
      inOpeningBook = false;
    }

    let plyOpeningName: string | undefined;
    if (inOpeningBook && bookMatch.name) {
      lastOpeningName = bookMatch.name;
      plyOpeningName = bookMatch.name;
    }

    if (frame.color === 'w') {
      whiteAccuracySum += result.accuracy;
      whitePlyCount++;
      whiteCounts[result.classification]++;
    } else {
      blackAccuracySum += result.accuracy;
      blackPlyCount++;
      blackCounts[result.classification]++;
    }

    plies.push({
      ply: frame.ply,
      moveNumber: frame.moveNumber,
      moveSan: frame.moveSan,
      moveUci: frame.moveUci,
      from: frame.from,
      to: frame.to,
      color: frame.color,
      fenBefore: frame.fenBefore,
      fenAfter: frame.fenAfter,
      evalBefore,
      evalAfter,
      winProbBefore: result.winProbBefore,
      winProbAfter: result.winProbAfter,
      whiteWinProbAfter: result.whiteWinProbAfter,
      accuracy: result.accuracy,
      classification: result.classification,
      openingName: plyOpeningName,
    });

    opponentJustBlundered = result.classification === 'blunder';
    evalBefore = evalAfter;

    const currentOpeningName =
      lastOpeningName ?? headers.Opening ?? 'Custom / Irregular Opening';
    onProgress?.(
      i + 2,
      totalPositions,
      buildSummary(
        headers,
        currentOpeningName,
        whiteAccuracySum,
        whitePlyCount,
        blackAccuracySum,
        blackPlyCount,
        whiteCounts,
        blackCounts,
        plies,
      ),
    );
  }

  return buildSummary(
    headers,
    lastOpeningName ?? headers.Opening ?? 'Custom / Irregular Opening',
    whiteAccuracySum,
    whitePlyCount,
    blackAccuracySum,
    blackPlyCount,
    whiteCounts,
    blackCounts,
    plies,
  );
}
