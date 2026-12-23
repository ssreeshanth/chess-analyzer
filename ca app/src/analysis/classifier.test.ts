import { describe, expect, it } from 'vitest';
import type { EngineLine } from '../types/chess';
import {
  calculateMoveAccuracy,
  calculateRelativeMatchElo,
  classifyMove,
  estimateMatchElo,
  expectedPointsForSide,
  expectedPointsWhite,
  isGenuineSacrifice,
} from './classifier';

function makeLine(
  pvIndex: number,
  bestMoveUci: string,
  scoreCp: number | null,
  mateIn: number | null = null,
  depth = 14,
): EngineLine {
  return { pvIndex, bestMoveUci, scoreCp, mateIn, depth };
}

/**
 * Finds the centipawn value (from White's perspective) whose expected points
 * for White equal the requested win probability (strictly between 0 and 100).
 */
function cpForWhiteWinProb(targetProb: number): number {
  const ratio = (targetProb - 50) / 50;
  const expArg = Math.log((1 - ratio) / (1 + ratio));
  return expArg / -0.00368208;
}

const QUIET_BEFORE = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
const QUIET_AFTER = '4k3/8/8/8/8/4P3/8/4K3 b - - 0 1';
const QUIET_MOVE = 'e2e3';

const ROOK_CHECK_BEFORE = '4k3/8/8/8/8/8/4R3/4K3 w - - 0 1';
const ROOK_CHECK_AFTER = '4k3/8/4R3/8/8/8/8/4K3 b - - 1 1';
const ROOK_CHECK_MOVE = 'e2e6';

const FORCED_BEFORE = 'r5k1/8/8/8/8/8/1r6/K7 w - - 0 1';
const FORCED_AFTER = 'r5k1/8/8/8/8/8/1K6/8 b - - 0 1';
const FORCED_MOVE = 'a1b2';

const SAC_KNIGHT_UNDEFENDED_BEFORE = '4k3/8/7p/8/8/5N2/8/4K3 w - - 0 1';
const SAC_KNIGHT_UNDEFENDED_AFTER = '4k3/8/7p/6N1/8/8/8/4K3 b - - 1 1';
const SAC_KNIGHT_MOVE = 'f3g5';

const SAC_BISHOP_F7_BEFORE = '4k3/5p2/8/8/2B5/8/8/4K3 w - - 0 1';
const SAC_BISHOP_F7_AFTER = '4k3/5B2/8/8/8/8/8/4K3 b - - 0 1';
const SAC_BISHOP_F7_MOVE = 'c4f7';

const SAC_KNIGHT_DEFENDED_BEFORE = '4k3/8/7p/8/5P2/5N2/8/4K3 w - - 0 1';
const SAC_KNIGHT_DEFENDED_AFTER = '4k3/8/7p/6N1/5P2/8/8/4K3 b - - 1 1';

const SAC_ROOK_EXCHANGE_BEFORE = '4k3/8/2p5/3p4/4P3/8/8/3RK3 w - - 0 1';
const SAC_ROOK_EXCHANGE_AFTER = '4k3/8/2p5/3R4/4P3/8/8/4K3 b - - 0 1';
const SAC_ROOK_EXCHANGE_MOVE = 'd1d5';

const EQUAL_TRADE_BEFORE = '4k3/1p6/2n5/1B6/8/8/8/4K3 w - - 0 1';
const EQUAL_TRADE_AFTER = '4k3/1p6/2B5/8/8/8/8/4K3 b - - 0 1';
const EQUAL_TRADE_MOVE = 'b5c6';

const MINOR_DEFENDED_PAWN_CAPTURE_BEFORE = '4k3/8/2p5/3p4/4P3/1B6/8/4K3 w - - 0 1';
const MINOR_DEFENDED_PAWN_CAPTURE_AFTER = '4k3/8/2p5/3B4/4P3/8/8/4K3 b - - 0 1';
const MINOR_DEFENDED_PAWN_CAPTURE_MOVE = 'b3d5';

const SAFE_DEFENDED_BISHOP_BEFORE = '4k3/5p2/8/6N1/2B5/8/8/4K3 w - - 0 1';
const SAFE_DEFENDED_BISHOP_AFTER = '4k3/5B2/8/6N1/8/8/8/4K3 b - - 0 1';

const PAWN_HANG_BEFORE = '4k3/8/7p/8/6P1/8/8/4K3 w - - 0 1';
const PAWN_HANG_AFTER = '4k3/8/7p/6P1/8/8/8/4K3 b - - 0 1';
const PAWN_HANG_MOVE = 'g4g5';

const KING_BEFORE = '4k3/8/8/8/8/8/4K3/8 w - - 0 1';
const KING_AFTER = '4k3/8/8/8/8/4K3/8/8 b - - 1 1';
const KING_MOVE = 'e2e3';

const PROMO_BEFORE = 'k7/4P3/8/8/8/8/8/4K3 w - - 0 1';
const PROMO_AFTER = 'k3Q3/8/8/8/8/8/8/4K3 b - - 0 1';
const PROMO_MOVE = 'e7e8q';

const MATE_BEFORE = '6k1/5ppp/8/8/8/8/4Q3/4R1K1 w - - 0 1';
const MATE_AFTER_CHECKMATE = '4Q1k1/5ppp/8/8/8/8/8/4R1K1 b - - 1 1';
const MATE_MOVE = 'e2e8';

describe('expectedPointsWhite & expectedPointsForSide', () => {
  it('returns 50 for equal position (0 cp)', () => {
    expect(expectedPointsWhite(0, null)).toBe(50);
    expect(expectedPointsWhite(null, null)).toBe(50);
  });

  it('clamps centipawns to [-2000, 2000]', () => {
    expect(expectedPointsWhite(5000, null)).toBe(expectedPointsWhite(2000, null));
    expect(expectedPointsWhite(-5000, null)).toBe(expectedPointsWhite(-2000, null));
    expect(expectedPointsWhite(2000, null)).toBeGreaterThan(99);
    expect(expectedPointsWhite(2000, null)).toBeLessThan(100);
    expect(expectedPointsWhite(-2000, null)).toBeGreaterThan(0);
    expect(expectedPointsWhite(-2000, null)).toBeLessThan(1);
  });

  it('returns 100 for positive mateIn and 0 for negative mateIn', () => {
    expect(expectedPointsWhite(0, 3)).toBe(100);
    expect(expectedPointsWhite(-500, 1)).toBe(100);
    expect(expectedPointsWhite(500, -2)).toBe(0);
    expect(expectedPointsWhite(null, -1)).toBe(0);
  });

  it('flips probability for Black in expectedPointsForSide', () => {
    const line = makeLine(1, 'e2e4', 200, null);
    const white = expectedPointsForSide(line, 'w');
    const black = expectedPointsForSide(line, 'b');
    expect(white).toBeGreaterThan(50);
    expect(white + black).toBeCloseTo(100, 10);
    expect(expectedPointsForSide(undefined, 'w')).toBe(50);
    expect(expectedPointsForSide(undefined, 'b')).toBe(50);
  });
});

describe('calculateMoveAccuracy', () => {
  it('returns 100 when drop is 0 or negative and clamps to [0, 100]', () => {
    expect(calculateMoveAccuracy(0)).toBe(100);
    expect(calculateMoveAccuracy(-5)).toBe(100);
    expect(calculateMoveAccuracy(200)).toBe(0);
  });

  it('decreases smoothly as drop increases', () => {
    const drops = [0, 1, 2, 5, 10, 20, 40, 80];
    const accuracies = drops.map(calculateMoveAccuracy);
    for (let i = 1; i < accuracies.length; i++) {
      expect(accuracies[i]).toBeLessThan(accuracies[i - 1]);
    }
    expect(accuracies[3]).toBeCloseTo(103.1668 * Math.exp(-0.04354 * 5) - 3.1669, 4);
  });
});

describe('isGenuineSacrifice', () => {
  it('returns true for an undefended knight sacrifice onto an empty attacked square', () => {
    expect(
      isGenuineSacrifice(
        SAC_KNIGHT_UNDEFENDED_BEFORE,
        SAC_KNIGHT_UNDEFENDED_AFTER,
        SAC_KNIGHT_MOVE,
      ),
    ).toBe(true);
  });

  it('returns true for an undefended bishop sacrifice capturing a pawn (Bxf7+)', () => {
    expect(
      isGenuineSacrifice(SAC_BISHOP_F7_BEFORE, SAC_BISHOP_F7_AFTER, SAC_BISHOP_F7_MOVE),
    ).toBe(true);
  });

  it('returns true when a defended piece still drops >= 2 material points in the exchange', () => {
    expect(
      isGenuineSacrifice(
        SAC_KNIGHT_DEFENDED_BEFORE,
        SAC_KNIGHT_DEFENDED_AFTER,
        SAC_KNIGHT_MOVE,
      ),
    ).toBe(true);
    expect(
      isGenuineSacrifice(
        SAC_ROOK_EXCHANGE_BEFORE,
        SAC_ROOK_EXCHANGE_AFTER,
        SAC_ROOK_EXCHANGE_MOVE,
      ),
    ).toBe(true);
  });

  it('returns false for equal trades, defended captures losing < 2, and uncapturable pieces', () => {
    expect(isGenuineSacrifice(EQUAL_TRADE_BEFORE, EQUAL_TRADE_AFTER, EQUAL_TRADE_MOVE)).toBe(
      false,
    );
    expect(
      isGenuineSacrifice(
        MINOR_DEFENDED_PAWN_CAPTURE_BEFORE,
        MINOR_DEFENDED_PAWN_CAPTURE_AFTER,
        MINOR_DEFENDED_PAWN_CAPTURE_MOVE,
      ),
    ).toBe(false);
    expect(
      isGenuineSacrifice(SAFE_DEFENDED_BISHOP_BEFORE, SAFE_DEFENDED_BISHOP_AFTER, SAC_BISHOP_F7_MOVE),
    ).toBe(false);
  });

  it('returns false for pawn moves, king moves, and promotions', () => {
    expect(isGenuineSacrifice(PAWN_HANG_BEFORE, PAWN_HANG_AFTER, PAWN_HANG_MOVE)).toBe(false);
    expect(isGenuineSacrifice(KING_BEFORE, KING_AFTER, KING_MOVE)).toBe(false);
    expect(isGenuineSacrifice(PROMO_BEFORE, PROMO_AFTER, PROMO_MOVE)).toBe(false);
  });
});

describe('classifyMove (12-way priority order)', () => {
  it('classifies forced move even when drop is huge', () => {
    const result = classifyMove({
      fenBefore: FORCED_BEFORE,
      fenAfter: FORCED_AFTER,
      moveUci: FORCED_MOVE,
      color: 'w',
      evalBefore: [makeLine(1, FORCED_MOVE, 200)],
      evalAfter: [makeLine(1, 'a8a2', -1500)],
      isInOpeningBook: false,
      opponentJustBlundered: false,
    });
    expect(result.classification).toBe('forced');
  });

  it('classifies book when in opening book and drop <= 5, otherwise falls through', () => {
    const book = classifyMove({
      fenBefore: QUIET_BEFORE,
      fenAfter: QUIET_AFTER,
      moveUci: QUIET_MOVE,
      color: 'w',
      evalBefore: [makeLine(1, 'e2e4', cpForWhiteWinProb(52))],
      evalAfter: [makeLine(1, 'e7e5', cpForWhiteWinProb(48))],
      isInOpeningBook: true,
      opponentJustBlundered: false,
    });
    expect(book.classification).toBe('book');

    const leftBook = classifyMove({
      fenBefore: QUIET_BEFORE,
      fenAfter: QUIET_AFTER,
      moveUci: QUIET_MOVE,
      color: 'w',
      evalBefore: [makeLine(1, 'e2e4', cpForWhiteWinProb(55))],
      evalAfter: [makeLine(1, 'e7e5', cpForWhiteWinProb(48))],
      isInOpeningBook: true,
      opponentJustBlundered: false,
    });
    expect(leftBook.classification).toBe('inaccuracy');
  });

  it('classifies brilliant for sound sacrifice with drop <= 2, winBefore < 85, and winAfter >= 45', () => {
    const brilliant = classifyMove({
      fenBefore: SAC_BISHOP_F7_BEFORE,
      fenAfter: SAC_BISHOP_F7_AFTER,
      moveUci: SAC_BISHOP_F7_MOVE,
      color: 'w',
      evalBefore: [
        makeLine(1, SAC_BISHOP_F7_MOVE, cpForWhiteWinProb(60)),
        makeLine(2, 'c4d3', cpForWhiteWinProb(50)),
      ],
      evalAfter: [makeLine(1, 'e8f7', cpForWhiteWinProb(59))],
      isInOpeningBook: false,
      opponentJustBlundered: false,
    });
    expect(brilliant.classification).toBe('brilliant');

    // Already completely winning (winBefore >= 85) -> not brilliant
    const alreadyWinning = classifyMove({
      fenBefore: SAC_BISHOP_F7_BEFORE,
      fenAfter: SAC_BISHOP_F7_AFTER,
      moveUci: SAC_BISHOP_F7_MOVE,
      color: 'w',
      evalBefore: [makeLine(1, SAC_BISHOP_F7_MOVE, cpForWhiteWinProb(90))],
      evalAfter: [makeLine(1, 'e8f7', cpForWhiteWinProb(90))],
      isInOpeningBook: false,
      opponentJustBlundered: false,
    });
    expect(alreadyWinning.classification).toBe('best');

    // Still losing (winAfter < 45) -> not brilliant
    const stillLosing = classifyMove({
      fenBefore: SAC_BISHOP_F7_BEFORE,
      fenAfter: SAC_BISHOP_F7_AFTER,
      moveUci: SAC_BISHOP_F7_MOVE,
      color: 'w',
      evalBefore: [makeLine(1, SAC_BISHOP_F7_MOVE, cpForWhiteWinProb(40))],
      evalAfter: [makeLine(1, 'e8f7', cpForWhiteWinProb(40))],
      isInOpeningBook: false,
      opponentJustBlundered: false,
    });
    expect(stillLosing.classification).toBe('best');
  });

  it('classifies great for only-move gap >= 18 (winAfter >= 40) or after opponent blunder with gap >= 12 (winAfter >= 60)', () => {
    const onlyMoveGreat = classifyMove({
      fenBefore: QUIET_BEFORE,
      fenAfter: QUIET_AFTER,
      moveUci: QUIET_MOVE,
      color: 'w',
      evalBefore: [
        makeLine(1, QUIET_MOVE, cpForWhiteWinProb(55)),
        makeLine(2, 'e2e4', cpForWhiteWinProb(35)),
      ],
      evalAfter: [makeLine(1, 'e7e5', cpForWhiteWinProb(55))],
      isInOpeningBook: false,
      opponentJustBlundered: false,
    });
    expect(onlyMoveGreat.classification).toBe('great');

    const blunderPunishGreat = classifyMove({
      fenBefore: QUIET_BEFORE,
      fenAfter: QUIET_AFTER,
      moveUci: QUIET_MOVE,
      color: 'w',
      evalBefore: [
        makeLine(1, QUIET_MOVE, cpForWhiteWinProb(70)),
        makeLine(2, 'e2e4', cpForWhiteWinProb(56)),
      ],
      evalAfter: [makeLine(1, 'e7e5', cpForWhiteWinProb(70))],
      isInOpeningBook: false,
      opponentJustBlundered: true,
    });
    expect(blunderPunishGreat.classification).toBe('great');
  });

  it('classifies best for engine top move, same/faster forced mate, or drop === 0', () => {
    const topMove = classifyMove({
      fenBefore: QUIET_BEFORE,
      fenAfter: QUIET_AFTER,
      moveUci: QUIET_MOVE,
      color: 'w',
      evalBefore: [
        makeLine(1, QUIET_MOVE, cpForWhiteWinProb(55)),
        makeLine(2, 'e2e4', cpForWhiteWinProb(50)),
      ],
      evalAfter: [makeLine(1, 'e7e5', cpForWhiteWinProb(52))],
      isInOpeningBook: false,
      opponentJustBlundered: false,
    });
    expect(topMove.classification).toBe('best');

    const sameMate = classifyMove({
      fenBefore: QUIET_BEFORE,
      fenAfter: QUIET_AFTER,
      moveUci: QUIET_MOVE,
      color: 'w',
      evalBefore: [makeLine(1, 'e2e4', null, 3)],
      evalAfter: [makeLine(1, 'e7e5', null, 2)],
      isInOpeningBook: false,
      opponentJustBlundered: false,
    });
    expect(sameMate.classification).toBe('best');

    const zeroDrop = classifyMove({
      fenBefore: QUIET_BEFORE,
      fenAfter: QUIET_AFTER,
      moveUci: QUIET_MOVE,
      color: 'w',
      evalBefore: [makeLine(1, 'e2e4', cpForWhiteWinProb(55))],
      evalAfter: [makeLine(1, 'e7e5', cpForWhiteWinProb(58))],
      isInOpeningBook: false,
      opponentJustBlundered: false,
    });
    expect(zeroDrop.classification).toBe('best');
  });

  it('classifies checkmate delivery as best with winProbAfter 100 and no NaN', () => {
    const mate = classifyMove({
      fenBefore: MATE_BEFORE,
      fenAfter: MATE_AFTER_CHECKMATE,
      moveUci: MATE_MOVE,
      color: 'w',
      evalBefore: [makeLine(1, 'e1e8', null, 1)],
      evalAfter: [],
      isInOpeningBook: false,
      opponentJustBlundered: false,
    });
    expect(mate.classification).toBe('best');
    expect(mate.winProbAfter).toBe(100);
    expect(mate.whiteWinProbAfter).toBe(100);
    expect(mate.accuracy).toBe(100);
  });

  it('classifies miss for missed forced mate or missed punishment after opponent blunder', () => {
    const missedMate = classifyMove({
      fenBefore: QUIET_BEFORE,
      fenAfter: QUIET_AFTER,
      moveUci: QUIET_MOVE,
      color: 'w',
      evalBefore: [makeLine(1, 'e2e4', null, 2)],
      evalAfter: [makeLine(1, 'e7e5', 300, null)],
      isInOpeningBook: false,
      opponentJustBlundered: false,
    });
    expect(missedMate.classification).toBe('miss');

    const missedBlunderPunish = classifyMove({
      fenBefore: QUIET_BEFORE,
      fenAfter: QUIET_AFTER,
      moveUci: QUIET_MOVE,
      color: 'w',
      evalBefore: [makeLine(1, 'e2e4', cpForWhiteWinProb(70))],
      evalAfter: [makeLine(1, 'e7e5', cpForWhiteWinProb(58))],
      isInOpeningBook: false,
      opponentJustBlundered: true,
    });
    expect(missedBlunderPunish.classification).toBe('miss');
  });

  it('classifies tricky when 2 < drop <= 10 and move is a sacrifice or gives check', () => {
    const trickyCheck = classifyMove({
      fenBefore: ROOK_CHECK_BEFORE,
      fenAfter: ROOK_CHECK_AFTER,
      moveUci: ROOK_CHECK_MOVE,
      color: 'w',
      evalBefore: [makeLine(1, 'e1d1', cpForWhiteWinProb(60))],
      evalAfter: [makeLine(1, 'e8f8', cpForWhiteWinProb(54))],
      isInOpeningBook: false,
      opponentJustBlundered: false,
    });
    expect(trickyCheck.classification).toBe('tricky');

    const trickySac = classifyMove({
      fenBefore: SAC_KNIGHT_UNDEFENDED_BEFORE,
      fenAfter: SAC_KNIGHT_UNDEFENDED_AFTER,
      moveUci: SAC_KNIGHT_MOVE,
      color: 'w',
      evalBefore: [makeLine(1, 'f3d4', cpForWhiteWinProb(60))],
      evalAfter: [makeLine(1, 'h6g5', cpForWhiteWinProb(55))],
      isInOpeningBook: false,
      opponentJustBlundered: false,
    });
    expect(trickySac.classification).toBe('tricky');
  });

  it('classifies excellent, good, inaccuracy, mistake, and blunder by drop thresholds', () => {
    const cases: Array<[number, number, string]> = [
      [60, 58.5, 'excellent'], // drop 1.5
      [60, 56, 'good'], // drop 4
      [60, 52, 'inaccuracy'], // drop 8
      [60, 45, 'mistake'], // drop 15
      [60, 35, 'blunder'], // drop 25
    ];

    for (const [before, after, expected] of cases) {
      const result = classifyMove({
        fenBefore: QUIET_BEFORE,
        fenAfter: QUIET_AFTER,
        moveUci: QUIET_MOVE,
        color: 'w',
        evalBefore: [makeLine(1, 'e2e4', cpForWhiteWinProb(before))],
        evalAfter: [makeLine(1, 'e7e5', cpForWhiteWinProb(after))],
        isInOpeningBook: false,
        opponentJustBlundered: false,
      });
      expect(result.classification).toBe(expected);
      expect(result.winProbBefore).toBeCloseTo(before, 4);
      expect(result.winProbAfter).toBeCloseTo(after, 4);
      expect(result.whiteWinProbAfter).toBeCloseTo(after, 4);
    }
  });

  it('evaluates Black moves from Black perspective symmetrically', () => {
    const blackBlunder = classifyMove({
      fenBefore: '4k3/4p3/8/8/8/8/8/4K3 b - - 0 1',
      fenAfter: '4k3/8/4p3/8/8/8/8/4K3 w - - 0 2',
      moveUci: 'e7e6',
      color: 'b',
      evalBefore: [makeLine(1, 'e7e5', cpForWhiteWinProb(30))], // Black has 70%
      evalAfter: [makeLine(1, 'e1e2', cpForWhiteWinProb(60))], // Black has 40% (drop 30)
      isInOpeningBook: false,
      opponentJustBlundered: false,
    });
    expect(blackBlunder.classification).toBe('blunder');
    expect(blackBlunder.winProbBefore).toBeCloseTo(70, 4);
    expect(blackBlunder.winProbAfter).toBeCloseTo(40, 4);
    expect(blackBlunder.whiteWinProbAfter).toBeCloseTo(60, 4);
  });

  it('handles promotion UCI e7e8q and missing evalBefore[1] without crashing or NaN', () => {
    const result = classifyMove({
      fenBefore: PROMO_BEFORE,
      fenAfter: PROMO_AFTER,
      moveUci: PROMO_MOVE,
      color: 'w',
      evalBefore: [makeLine(1, PROMO_MOVE, 500)],
      evalAfter: [makeLine(1, 'a8a7', 800)],
      isInOpeningBook: false,
      opponentJustBlundered: false,
    });
    expect(result.classification).toBe('best');
    expect(Number.isNaN(result.winProbBefore)).toBe(false);
    expect(Number.isNaN(result.winProbAfter)).toBe(false);
    expect(Number.isNaN(result.whiteWinProbAfter)).toBe(false);
    expect(Number.isNaN(result.accuracy)).toBe(false);
  });
});

describe('estimateMatchElo & calculateRelativeMatchElo', () => {
  it('estimates higher match Elo for higher accuracy and clamps to [100, 3200]', () => {
    const low = estimateMatchElo(53);
    const mid = estimateMatchElo(80);
    const high = estimateMatchElo(94);

    expect(low).toBeGreaterThanOrEqual(350);
    expect(low).toBeLessThanOrEqual(500);
    expect(mid).toBeGreaterThan(1400);
    expect(mid).toBeLessThan(1650);
    expect(high).toBeGreaterThanOrEqual(2500);
    expect(high).toBeLessThanOrEqual(2750);
    expect(estimateMatchElo(0)).toBe(100);
    expect(estimateMatchElo(120)).toBeLessThanOrEqual(3200);
  });

  it('anchors rated games around player/opponent ratings like Chess.com Game Rating', () => {
    // 500 vs 500: 88% win should land ~1150-1450 (not 1800+)
    const u500Clean = estimateMatchElo(88, { ownElo: 500, opponentElo: 500, outcome: 'win' });
    expect(u500Clean).toBeGreaterThanOrEqual(1150);
    expect(u500Clean).toBeLessThanOrEqual(1450);

    // 1000 vs 1000: 83% win should land ~1350-1650 (not 2000+)
    const u1000Win = estimateMatchElo(83, { ownElo: 1000, opponentElo: 1000, outcome: 'win' });
    expect(u1000Win).toBeGreaterThanOrEqual(1350);
    expect(u1000Win).toBeLessThanOrEqual(1650);

    // 1500 vs 1500: 78% draw should land near ~1350-1550
    const u1500Draw = estimateMatchElo(78, { ownElo: 1500, opponentElo: 1500, outcome: 'draw' });
    expect(u1500Draw).toBeGreaterThanOrEqual(1350);
    expect(u1500Draw).toBeLessThanOrEqual(1550);

    // 1200 vs 1200: 92% win should land ~1750-2000 (anchored, not 2600)
    const u1200Great = estimateMatchElo(92, { ownElo: 1200, opponentElo: 1200, outcome: 'win' });
    expect(u1200Great).toBeGreaterThanOrEqual(1750);
    expect(u1200Great).toBeLessThanOrEqual(2000);

    // 2400 vs 2400: 84% win should remain GM-level (~2200-2450), not collapse below 2200
    const gmWin = estimateMatchElo(84, { ownElo: 2400, opponentElo: 2400, outcome: 'win' });
    expect(gmWin).toBeGreaterThanOrEqual(2200);
    expect(gmWin).toBeLessThanOrEqual(2450);

    // Chess.com Game Rating rounds to multiples of 50
    expect(u500Clean % 50).toBe(0);
    expect(u1000Win % 50).toBe(0);
    expect(gmWin % 50).toBe(0);
  });

  it('computes whiteMatchElo, blackMatchElo, relativeDiff, and optional preGameDiff', () => {
    const rated = calculateRelativeMatchElo({
      whiteAccuracy: 94.6,
      blackAccuracy: 76.2,
      whiteElo: '2450',
      blackElo: '1900',
      result: '1-0',
    });

    expect(rated.whiteMatchElo).toBeGreaterThan(rated.blackMatchElo);
    expect(rated.relativeDiff).toBe(rated.whiteMatchElo - rated.blackMatchElo);
    expect(rated.preGameDiff).toBe(550);

    const unrated = calculateRelativeMatchElo({
      whiteAccuracy: 80,
      blackAccuracy: 92,
      result: '0-1',
    });
    expect(unrated.relativeDiff).toBe(unrated.whiteMatchElo - unrated.blackMatchElo);
    expect(unrated.relativeDiff).toBeLessThan(0);
    expect(unrated.preGameDiff).toBeNull();
  });
});
