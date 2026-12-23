import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { CLASSIFICATION_ORDER, type EngineLine, type GameReviewSummary } from '../types/chess';
import { analyzeGame, parsePgnPositions } from './analyzeGame';

function makeLine(
  pvIndex: number,
  bestMoveUci: string,
  scoreCp: number | null,
  mateIn: number | null = null,
  depth = 14,
): EngineLine {
  return { pvIndex, bestMoveUci, scoreCp, mateIn, depth };
}

function cpForWhiteWinProb(targetProb: number): number {
  const ratio = (targetProb - 50) / 50;
  const expArg = Math.log((1 - ratio) / (1 + ratio));
  return expArg / -0.00368208;
}

const CHESS_COM_PGN = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.04.10"]
[White "KasparovFan"]
[Black "TalFan"]
[Result "1-0"]
[ECO "C65"]
[Opening "Ruy Lopez: Berlin Defense"]
[WhiteElo "1750"]
[BlackElo "1725"]
[TimeControl "600"]

1. e4 {[%clk 0:09:59.9]} 1... e5 {[%clk 0:09:58.2]} 2. Nf3 $1 {[%clk 0:09:55.1]} (2. d4 exd4 3. Qxd4) 2... Nc6 {[%clk 0:09:53.0]} 3. Bb5 {[%clk 0:09:50.4]} 3... Nf6 {[%clk 0:09:48.7]} 1-0`;

describe('parsePgnPositions', () => {
  it('parses Chess.com/Lichess PGN with headers, clock comments, NAGs, and variations into N move frames', () => {
    const parsed = parsePgnPositions(CHESS_COM_PGN);

    expect(parsed.headers).toMatchObject({
      White: 'KasparovFan',
      Black: 'TalFan',
      WhiteElo: '1750',
      BlackElo: '1725',
      Result: '1-0',
      ECO: 'C65',
      Opening: 'Ruy Lopez: Berlin Defense',
    });

    expect(parsed.initialFen).toBe(new Chess().fen());
    expect(parsed.frames).toHaveLength(6);

    expect(parsed.frames[0]).toEqual({
      ply: 1,
      moveNumber: 1,
      moveSan: 'e4',
      moveUci: 'e2e4',
      from: 'e2',
      to: 'e4',
      color: 'w',
      fenBefore: new Chess().fen(),
      fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    });

    expect(parsed.frames[5]).toMatchObject({
      ply: 6,
      moveNumber: 3,
      moveSan: 'Nf6',
      moveUci: 'g8f6',
      from: 'g8',
      to: 'f6',
      color: 'b',
    });
  });

  it('supports custom FEN headers and pawn promotions in moveUci', () => {
    const customFen = 'k7/4P3/8/8/8/8/8/4K3 w - - 0 40';
    const pgn = `[FEN "${customFen}"]\n[SetUp "1"]\n\n40. e8=Q+ 1-0`;

    const parsed = parsePgnPositions(pgn);
    expect(parsed.initialFen).toBe(customFen);
    expect(parsed.frames).toHaveLength(1);
    expect(parsed.frames[0]).toMatchObject({
      ply: 1,
      moveNumber: 40,
      moveSan: 'e8=Q+',
      moveUci: 'e7e8q',
      from: 'e7',
      to: 'e8',
      color: 'w',
      fenBefore: customFen,
    });
  });

  it('throws an explicit Error on empty, whitespace, invalid, or zero-move PGNs', () => {
    expect(() => parsePgnPositions('')).toThrow(/empty/i);
    expect(() => parsePgnPositions('   \n\t  ')).toThrow(/empty/i);
    expect(() => parsePgnPositions('1. e4 e5 2. InvalidMove99')).toThrow(/invalid pgn/i);
    expect(() => parsePgnPositions('[Event "Empty"]\n[Result "*"]\n\n*')).toThrow(/no moves/i);
  });
});

describe('analyzeGame', () => {
  it('evaluates N + 1 unique FENs sequentially and reuses evalAfter[i] as evalBefore[i + 1]', async () => {
    const pgn = '1. e4 e5 2. Nf3 Nc6';
    const parsed = parsePgnPositions(pgn);
    const expectedFens = [parsed.initialFen, ...parsed.frames.map((f) => f.fenAfter)];

    const evalMap = new Map<string, EngineLine[]>([
      [expectedFens[0], [makeLine(1, 'e2e4', 20)]],
      [expectedFens[1], [makeLine(1, 'e7e5', 25)]],
      [expectedFens[2], [makeLine(1, 'g1f3', 30)]],
      [expectedFens[3], [makeLine(1, 'b8c6', 35)]],
      [expectedFens[4], [makeLine(1, 'f1b5', 40)]],
    ]);

    const evaluatedFens: string[] = [];
    const engine = {
      evaluateFen: vi.fn(async (fen: string) => {
        evaluatedFens.push(fen);
        return evalMap.get(fen) ?? [makeLine(1, 'a1a2', 0)];
      }),
      stop: vi.fn(),
    };

    const progressUpdates: Array<{ done: number; total: number; pliesCount: number }> = [];
    const summary = await analyzeGame(pgn, engine, {
      depth: 14,
      onProgress: (done, total, summarySoFar?: GameReviewSummary) => {
        progressUpdates.push({
          done,
          total,
          pliesCount: summarySoFar?.plies.length ?? 0,
        });
      },
    });

    expect(engine.evaluateFen).toHaveBeenCalledTimes(5);
    expect(evaluatedFens).toEqual(expectedFens);
    expect(summary.plies).toHaveLength(4);

    expect(summary.plies[0].evalBefore).toEqual(evalMap.get(expectedFens[0]));
    expect(summary.plies[0].evalAfter).toEqual(evalMap.get(expectedFens[1]));
    expect(summary.plies[1].evalBefore).toBe(summary.plies[0].evalAfter);
    expect(summary.plies[2].evalBefore).toBe(summary.plies[1].evalAfter);
    expect(summary.plies[3].evalBefore).toBe(summary.plies[2].evalAfter);

    expect(progressUpdates).toEqual([
      { done: 1, total: 5, pliesCount: 0 },
      { done: 2, total: 5, pliesCount: 1 },
      { done: 3, total: 5, pliesCount: 2 },
      { done: 4, total: 5, pliesCount: 3 },
      { done: 5, total: 5, pliesCount: 4 },
    ]);
  });

  it('latches inOpeningBook to false permanently once a move leaves book or has drop > 5', async () => {
    // All 4 moves are in OPENING_BOOK ('e4 e5 Nf3 Nc6'), but ply 2 has drop > 5.
    // Once ply 2 drops > 5, ply 3 & 4 must NOT be classified as 'book' even though they are in OPENING_BOOK.
    const pgn = '1. e4 e5 2. Nf3 Nc6';
    const parsed = parsePgnPositions(pgn);
    const fens = [parsed.initialFen, ...parsed.frames.map((f) => f.fenAfter)];

    const evalMap = new Map<string, EngineLine[]>([
      [fens[0], [makeLine(1, 'e2e4', cpForWhiteWinProb(50))]],
      [fens[1], [makeLine(1, 'c7c5', cpForWhiteWinProb(50))]], // ply 1 (e4): drop 0 -> book; best for Black is c7c5
      [fens[2], [makeLine(1, 'g1f3', cpForWhiteWinProb(58))]], // ply 2 (e5): Black 50 -> 42 (drop 8 > 5) -> inaccuracy & exits book!
      [fens[3], [makeLine(1, 'b8c6', cpForWhiteWinProb(58))]], // ply 3 (Nf3): drop 0, top move -> best (NOT book)
      [fens[4], [makeLine(1, 'f1b5', cpForWhiteWinProb(58))]], // ply 4 (Nc6): drop 0, top move -> best (NOT book)
    ]);

    const engine = {
      evaluateFen: vi.fn(async (fen: string) => evalMap.get(fen) ?? []),
      stop: vi.fn(),
    };

    const summary = await analyzeGame(pgn, engine, { depth: 12 });

    expect(summary.plies.map((p) => p.classification)).toEqual([
      'book',
      'inaccuracy',
      'best',
      'best',
    ]);
    expect(summary.plies[0].openingName).toBe("King's Pawn Opening");
    expect(summary.plies[1].openingName).toBeUndefined();
    expect(summary.openingName).toBe("King's Pawn Opening");
  });

  it('does not classify opening-like SAN moves as book when starting from a custom [FEN] position', async () => {
    const customFen = 'r1bqkbnr/pppp1ppp/2n5/4p3/8/5N2/PPPPPPPP/RNBQKB1R w KQkq - 2 3';
    const pgn = `[FEN "${customFen}"]\n[SetUp "1"]\n\n3. e4 *`;
    const parsed = parsePgnPositions(pgn);
    const fens = [parsed.initialFen, ...parsed.frames.map((f) => f.fenAfter)];

    const evalMap = new Map<string, EngineLine[]>([
      [fens[0], [makeLine(1, 'e2e4', 20)]],
      [fens[1], [makeLine(1, 'f8c5', 20)]],
    ]);

    const engine = {
      evaluateFen: vi.fn(async (fen: string) => evalMap.get(fen) ?? []),
      stop: vi.fn(),
    };

    const summary = await analyzeGame(pgn, engine, { depth: 12 });

    expect(summary.plies).toHaveLength(1);
    expect(summary.plies[0].classification).toBe('best');
    expect(summary.plies[0].classification).not.toBe('book');
    expect(summary.plies[0].openingName).toBeUndefined();
    expect(summary.openingName).toBe('Custom / Irregular Opening');
  });

  it('computes accuracies, 12-category counts, openingName fallbacks, and opponentJustBlundered', async () => {
    // 1. e4 (book: White 50 -> 50)
    // 1... a5 (blunder: Black 50 -> 20, drop 30; White now has 80)
    // 2. d4 (miss: White starts at winProbBefore=80 >= 65 after Black blunder, drops 15 to 65 -> miss!)
    // 2... d5 (best: Black plays top move)
    const pgn = `[White "Alice"]
[Black "Bob"]
[WhiteElo "1400"]
[BlackElo "1450"]
[Result "*"]

1. e4 a5 2. d4 d5 *`;
    const parsed = parsePgnPositions(pgn);
    const fens = [parsed.initialFen, ...parsed.frames.map((f) => f.fenAfter)];

    const evalMap = new Map<string, EngineLine[]>([
      [fens[0], [makeLine(1, 'e2e4', cpForWhiteWinProb(50))]],
      [fens[1], [makeLine(1, 'e7e5', cpForWhiteWinProb(50))]], // 1. e4 -> book (100)
      [fens[2], [makeLine(1, 'g1f3', cpForWhiteWinProb(80))]], // 1... a5 -> Black drops 30 -> blunder; White has 80, top move g1f3
      [fens[3], [makeLine(1, 'd7d5', cpForWhiteWinProb(65))]], // 2. d4 -> White drops 80 -> 65 (drop 15 >= 10, before >= 65, opponentJustBlundered) -> miss!
      [fens[4], [makeLine(1, 'e4d5', cpForWhiteWinProb(65))]], // 2... d5 -> Black plays top move d7d5 -> best (100)
    ]);

    const engine = {
      evaluateFen: vi.fn(async (fen: string) => evalMap.get(fen) ?? []),
      stop: vi.fn(),
    };

    const summary = await analyzeGame(pgn, engine, { depth: 12 });

    expect(summary.whiteName).toBe('Alice');
    expect(summary.blackName).toBe('Bob');
    expect(summary.whiteElo).toBe('1400');
    expect(summary.blackElo).toBe('1450');
    expect(summary.result).toBe('*');
    expect(summary.openingName).toBe("King's Pawn Opening");

    expect(summary.plies.map((p) => p.classification)).toEqual([
      'book',
      'blunder',
      'miss',
      'best',
    ]);

    // All 12 keys present and initialized
    expect(Object.keys(summary.whiteCounts).sort()).toEqual([...CLASSIFICATION_ORDER].sort());
    expect(Object.keys(summary.blackCounts).sort()).toEqual([...CLASSIFICATION_ORDER].sort());
    expect(summary.whiteCounts.book).toBe(1);
    expect(summary.whiteCounts.miss).toBe(1);
    expect(summary.blackCounts.blunder).toBe(1);
    expect(summary.blackCounts.best).toBe(1);
    expect(summary.blackCounts.book).toBe(0);

    const expectedWhiteAcc = (summary.plies[0].accuracy + summary.plies[2].accuracy) / 2;
    const expectedBlackAcc = (summary.plies[1].accuracy + summary.plies[3].accuracy) / 2;
    expect(summary.whiteAccuracy).toBeCloseTo(expectedWhiteAcc, 6);
    expect(summary.blackAccuracy).toBeCloseTo(expectedBlackAcc, 6);
  });

  it('falls back to PGN Opening header or Custom / Irregular Opening when no moves match OPENING_BOOK', async () => {
    const engine = {
      evaluateFen: vi.fn(async () => [makeLine(1, 'a2a3', 0)]),
      stop: vi.fn(),
    };

    const withHeader = await analyzeGame('[Opening "Anderssen Opening"]\n\n1. a3 *', engine, {
      depth: 10,
    });
    expect(withHeader.openingName).toBe('Anderssen Opening');
    expect(withHeader.blackAccuracy).toBe(100);

    const withoutHeader = await analyzeGame('1. a3 *', engine, { depth: 10 });
    expect(withoutHeader.openingName).toBe('Custom / Irregular Opening');
  });

  it('calls engine.stop() and rejects with AbortError when AbortSignal aborts mid-analysis', async () => {
    const pgn = '1. e4 e5 2. Nf3 Nc6';
    const controller = new AbortController();
    let callCount = 0;

    const engine = {
      evaluateFen: vi.fn(
        () =>
          new Promise<EngineLine[]>((resolve) => {
            callCount++;
            if (callCount === 1) {
              resolve([makeLine(1, 'e2e4', 20)]);
            } else {
              // Simulate an in-flight search that does not resolve on its own.
              queueMicrotask(() => controller.abort());
            }
          }),
      ),
      stop: vi.fn(),
    };

    await expect(
      analyzeGame(pgn, engine, { depth: 14, signal: controller.signal }),
    ).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(engine.stop).toHaveBeenCalledTimes(1);
  });

  it('rejects immediately with AbortError if AbortSignal is already aborted before start', async () => {
    const controller = new AbortController();
    controller.abort();

    const engine = {
      evaluateFen: vi.fn(),
      stop: vi.fn(),
    };

    await expect(
      analyzeGame('1. e4 e5', engine, { depth: 14, signal: controller.signal }),
    ).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(engine.evaluateFen).not.toHaveBeenCalled();
  });

  it('rejects oversized PGN inputs cleanly to prevent main-thread DoS', () => {
    const hugePgn = '1. e4 e5 '.repeat(30_000);
    expect(() => parsePgnPositions(hugePgn)).toThrow(/too large|maximum/i);
  });
});
