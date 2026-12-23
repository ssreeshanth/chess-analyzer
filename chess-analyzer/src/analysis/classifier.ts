import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { EngineLine, MoveClassification } from '../types/chess';

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export interface ClassifyMoveParams {
  fenBefore: string;
  fenAfter: string;
  moveUci: string;
  color: 'w' | 'b';
  evalBefore: EngineLine[];
  evalAfter: EngineLine[];
  isInOpeningBook: boolean;
  opponentJustBlundered: boolean;
}

export interface ClassifyMoveResult {
  classification: MoveClassification;
  winProbBefore: number;
  winProbAfter: number;
  whiteWinProbAfter: number;
  accuracy: number;
}

/**
 * Converts a White-normalized engine evaluation into expected points (0–100)
 * from White's perspective.
 */
export function expectedPointsWhite(
  scoreCp: number | null,
  mateIn: number | null,
): number {
  if (mateIn !== null) {
    return mateIn > 0 ? 100 : 0;
  }
  const clamped = Math.max(-2000, Math.min(2000, scoreCp ?? 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/**
 * Converts an engine evaluation line into expected points (0–100) from the
 * perspective of the given side.
 */
export function expectedPointsForSide(
  line: EngineLine | undefined,
  color: 'w' | 'b',
): number {
  const whitePoints = expectedPointsWhite(line?.scoreCp ?? null, line?.mateIn ?? null);
  return color === 'w' ? whitePoints : 100 - whitePoints;
}

/**
 * Converts an expected-points drop (in percentage points) into a single-move
 * accuracy score clamped to [0, 100].
 */
export function calculateMoveAccuracy(drop: number): number {
  if (drop <= 0) {
    return 100;
  }
  const raw = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

export interface RelativeMatchElo {
  whiteMatchElo: number;
  blackMatchElo: number;
  relativeDiff: number;
  preGameDiff: number | null;
}

export function parseNumericElo(rawElo?: string): number | null {
  if (!rawElo) {
    return null;
  }
  const parsed = Number(rawElo.trim());
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  return Math.round(parsed);
}

export interface MatchEloContext {
  ownElo?: number;
  opponentElo?: number;
  outcome?: 'win' | 'loss' | 'draw';
}

const ACC_ELO_BENCHMARKS: ReadonlyArray<readonly [number, number]> = [
  [0, 100],
  [40, 250],
  [53, 400],
  [64, 800],
  [74, 1200],
  [81.5, 1600],
  [87, 2000],
  [91.5, 2400],
  [95.5, 2800],
  [98.5, 3000],
  [100, 3200],
];

function interpolatePiecewise(
  x: number,
  points: ReadonlyArray<readonly [number, number]>,
  reverse = false,
): number {
  const getX = (pt: readonly [number, number]) => (reverse ? pt[1] : pt[0]);
  const getY = (pt: readonly [number, number]) => (reverse ? pt[0] : pt[1]);

  if (x <= getX(points[0])) {
    return getY(points[0]);
  }
  const last = points[points.length - 1];
  if (x >= getX(last)) {
    return getY(last);
  }
  for (let i = 1; i < points.length; i++) {
    const x0 = getX(points[i - 1]);
    const x1 = getX(points[i]);
    if (x <= x1) {
      const t = x1 === x0 ? 0 : (x - x0) / (x1 - x0);
      return getY(points[i - 1]) + t * (getY(points[i]) - getY(points[i - 1]));
    }
  }
  return getY(last);
}

function roundToNearest50(elo: number): number {
  return Math.max(100, Math.min(3200, Math.round(elo / 50) * 50));
}

/**
 * Estimates a Chess.com-style single-game rating from accuracy (0-100),
 * anchored to the player/opponent pre-game Elo and game outcome and rounded to 50.
 */
export function estimateMatchElo(
  accuracy: number,
  context?: number | MatchEloContext,
): number {
  const clampedAcc = Math.max(0, Math.min(100, accuracy));
  const ctx: MatchEloContext =
    typeof context === 'number' ? { opponentElo: context } : (context ?? {});

  const curveElo = interpolatePiecewise(clampedAcc, ACC_ELO_BENCHMARKS, false);
  const hasRatedAnchor =
    (ctx.ownElo !== undefined && Number.isFinite(ctx.ownElo) && ctx.ownElo > 0) ||
    (ctx.opponentElo !== undefined && Number.isFinite(ctx.opponentElo) && ctx.opponentElo > 0);

  const outcomeBonus =
    ctx.outcome === 'win'
      ? hasRatedAnchor
        ? 100
        : 50
      : ctx.outcome === 'loss'
        ? hasRatedAnchor
          ? -100
          : -50
        : 0;

  if (hasRatedAnchor) {
    const validOwn = ctx.ownElo && ctx.ownElo > 0 ? ctx.ownElo : null;
    const validOpp = ctx.opponentElo && ctx.opponentElo > 0 ? ctx.opponentElo : null;
    const anchorElo =
      validOwn !== null && validOpp !== null
        ? (validOwn + validOpp) / 2
        : (validOpp ?? validOwn ?? 1500);
    const expectedAcc = interpolatePiecewise(anchorElo, ACC_ELO_BENCHMARKS, true);
    const perfFromAnchor = anchorElo + (clampedAcc - expectedAcc) * 20 + outcomeBonus;
    const blended = 0.88 * perfFromAnchor + 0.12 * (curveElo + outcomeBonus);
    return roundToNearest50(blended);
  }

  return roundToNearest50(curveElo + outcomeBonus);
}

/**
 * Computes estimated Match Elo for both sides, their relative Match Elo delta
 * (whiteMatchElo - blackMatchElo), and pre-game PGN rating delta when available.
 */
export function calculateRelativeMatchElo(params: {
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteElo?: string;
  blackElo?: string;
  result?: string;
}): RelativeMatchElo {
  const parsedWhite = parseNumericElo(params.whiteElo);
  const parsedBlack = parseNumericElo(params.blackElo);

  const whiteOutcome: MatchEloContext['outcome'] =
    params.result === '1-0'
      ? 'win'
      : params.result === '0-1'
        ? 'loss'
        : params.result === '1/2-1/2'
          ? 'draw'
          : undefined;
  const blackOutcome: MatchEloContext['outcome'] =
    params.result === '0-1'
      ? 'win'
      : params.result === '1-0'
        ? 'loss'
        : params.result === '1/2-1/2'
          ? 'draw'
          : undefined;

  const whiteMatchElo = estimateMatchElo(params.whiteAccuracy, {
    ownElo: parsedWhite ?? undefined,
    opponentElo: parsedBlack ?? undefined,
    outcome: whiteOutcome,
  });
  const blackMatchElo = estimateMatchElo(params.blackAccuracy, {
    ownElo: parsedBlack ?? undefined,
    opponentElo: parsedWhite ?? undefined,
    outcome: blackOutcome,
  });

  return {
    whiteMatchElo,
    blackMatchElo,
    relativeDiff: whiteMatchElo - blackMatchElo,
    preGameDiff: parsedWhite !== null && parsedBlack !== null ? parsedWhite - parsedBlack : null,
  };
}

function getCaptureOrder(move: { piece: PieceSymbol }): number {
  return move.piece === 'k' ? 100 : PIECE_VALUES[move.piece];
}

function seeGain(board: Chess, square: Square): number {
  const captures = board.moves({ verbose: true }).filter((m) => m.to === square);
  if (captures.length === 0) {
    return 0;
  }

  const victim = board.get(square);
  if (!victim) {
    return 0;
  }

  let bestCapture = captures[0];
  for (let i = 1; i < captures.length; i++) {
    const candidate = captures[i];
    const bestOrder = getCaptureOrder(bestCapture);
    const candidateOrder = getCaptureOrder(candidate);
    if (candidateOrder < bestOrder) {
      bestCapture = candidate;
    } else if (candidateOrder === bestOrder) {
      const bestPromo = bestCapture.promotion ? PIECE_VALUES[bestCapture.promotion] : 0;
      const candidatePromo = candidate.promotion ? PIECE_VALUES[candidate.promotion] : 0;
      if (candidatePromo > bestPromo) {
        bestCapture = candidate;
      }
    }
  }

  const promoGain = bestCapture.promotion
    ? PIECE_VALUES[bestCapture.promotion] - PIECE_VALUES.p
    : 0;
  const gain = PIECE_VALUES[victim.type] + promoGain;

  board.move({
    from: bestCapture.from,
    to: bestCapture.to,
    promotion: bestCapture.promotion,
  });
  const replyGain = seeGain(board, square);
  board.undo();

  return Math.max(0, gain - replyGain);
}

/**
 * Detects whether a non-pawn, non-king move genuinely sacrifices material by
 * leaving the moved piece legally capturable while either undefended (and worth
 * more than what it captured) or losing at least 2 material points in the
 * immediate capture sequence.
 */
export function isGenuineSacrifice(
  fenBefore: string,
  fenAfter: string,
  moveUci: string,
): boolean {
  if (moveUci.length < 4) {
    return false;
  }

  const from = moveUci.slice(0, 2) as Square;
  const to = moveUci.slice(2, 4) as Square;

  const boardBefore = new Chess(fenBefore);
  const movedPiece = boardBefore.get(from);
  if (!movedPiece || movedPiece.type === 'p' || movedPiece.type === 'k') {
    return false;
  }

  const boardAfter = new Chess(fenAfter);
  const opponentCanCapture = boardAfter
    .moves({ verbose: true })
    .some((m) => m.to === to);
  if (!opponentCanCapture) {
    return false;
  }

  const movedValue = PIECE_VALUES[movedPiece.type];
  const capturedPiece = boardBefore.get(to);
  const capturedValue = capturedPiece ? PIECE_VALUES[capturedPiece.type] : 0;

  const defenders = boardAfter.attackers(to, movedPiece.color);
  if (defenders.length === 0 && movedValue > capturedValue) {
    return true;
  }

  const opponentGain = seeGain(boardAfter, to);
  const netMaterialDelta = capturedValue - opponentGain;
  return netMaterialDelta <= -2;
}

/**
 * Classifies a played move into one of the 12 Chess.com-style categories using
 * the spec's priority order, expected points, and sacrifice detection.
 */
export function classifyMove(params: ClassifyMoveParams): ClassifyMoveResult {
  const {
    fenBefore,
    fenAfter,
    moveUci,
    color,
    evalBefore,
    evalAfter,
    isInOpeningBook,
    opponentJustBlundered,
  } = params;

  const boardBefore = new Chess(fenBefore);
  const boardAfter = new Chess(fenAfter);

  const topBefore = evalBefore[0];
  const topAfter = evalAfter[0];

  const isCheckmateDelivered = boardAfter.isCheckmate();
  const winProbBefore = expectedPointsForSide(topBefore, color);
  const whiteWinProbAfter = isCheckmateDelivered
    ? color === 'w'
      ? 100
      : 0
    : expectedPointsWhite(topAfter?.scoreCp ?? 0, topAfter?.mateIn ?? null);
  const winProbAfter = color === 'w' ? whiteWinProbAfter : 100 - whiteWinProbAfter;

  const drop = Math.max(0, winProbBefore - winProbAfter);
  const accuracy = calculateMoveAccuracy(drop);

  const baseResult = {
    winProbBefore,
    winProbAfter,
    whiteWinProbAfter,
    accuracy,
  };

  // 1. Forced
  if (boardBefore.moves().length === 1) {
    return { ...baseResult, classification: 'forced' };
  }

  // 2. Book
  if (isInOpeningBook && drop <= 5) {
    return { ...baseResult, classification: 'book' };
  }

  const onlyMoveGap =
    evalBefore.length >= 2
      ? Math.max(
          0,
          expectedPointsForSide(evalBefore[0], color) -
            expectedPointsForSide(evalBefore[1], color),
        )
      : 0;

  const isEngineTop = topBefore?.bestMoveUci === moveUci;

  const mateBefore = topBefore?.mateIn ?? null;
  const mateAfter = topAfter?.mateIn ?? null;
  const hadWinningMate =
    mateBefore !== null && (color === 'w' ? mateBefore > 0 : mateBefore < 0);
  const hasWinningMateAfter =
    mateAfter !== null && (color === 'w' ? mateAfter > 0 : mateAfter < 0);
  const sameMateDistance =
    isCheckmateDelivered ||
    (hadWinningMate &&
      hasWinningMateAfter &&
      Math.abs(mateAfter) <= Math.abs(mateBefore));
  const missedForcedMate =
    hadWinningMate && !isCheckmateDelivered && !hasWinningMateAfter;

  const isBest = isEngineTop || sameMateDistance || drop === 0;
  const isSacrifice =
    drop <= 10 ? isGenuineSacrifice(fenBefore, fenAfter, moveUci) : false;

  // 3. Brilliant
  if (isSacrifice && drop <= 2 && winProbBefore < 85 && winProbAfter >= 45) {
    return { ...baseResult, classification: 'brilliant' };
  }

  // 4. Great
  if (
    isBest &&
    ((onlyMoveGap >= 18 && winProbAfter >= 40) ||
      (opponentJustBlundered && onlyMoveGap >= 12 && winProbAfter >= 60))
  ) {
    return { ...baseResult, classification: 'great' };
  }

  // 5. Best
  if (isBest) {
    return { ...baseResult, classification: 'best' };
  }

  // 6. Miss
  if (
    missedForcedMate ||
    (opponentJustBlundered && drop >= 10 && winProbBefore >= 65)
  ) {
    return { ...baseResult, classification: 'miss' };
  }

  // 7. Tricky
  if (drop > 2 && drop <= 10 && (isSacrifice || boardAfter.inCheck())) {
    return { ...baseResult, classification: 'tricky' };
  }

  // 8–12. Threshold bands
  if (drop <= 2) {
    return { ...baseResult, classification: 'excellent' };
  }
  if (drop <= 5) {
    return { ...baseResult, classification: 'good' };
  }
  if (drop <= 10) {
    return { ...baseResult, classification: 'inaccuracy' };
  }
  if (drop <= 20) {
    return { ...baseResult, classification: 'mistake' };
  }
  return { ...baseResult, classification: 'blunder' };
}
