import type { PieceSymbol } from 'chess.js';

export interface MaterialSummary {
  whiteCaptured: PieceSymbol[];
  blackCaptured: PieceSymbol[];
  advantage: number;
}

type CountablePiece = Exclude<PieceSymbol, 'k'>;

const PIECE_ORDER: readonly CountablePiece[] = ['q', 'r', 'b', 'n', 'p'];

const STARTING_COUNTS: Record<CountablePiece, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
};

const PIECE_VALUES: Record<CountablePiece, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
};

function createEmptyCounts(): Record<CountablePiece, number> {
  return { q: 0, r: 0, b: 0, n: 0, p: 0 };
}

function isCountablePiece(symbol: string): symbol is CountablePiece {
  return symbol === 'q' || symbol === 'r' || symbol === 'b' || symbol === 'n' || symbol === 'p';
}

function collectCaptured(onBoard: Record<CountablePiece, number>): PieceSymbol[] {
  const captured: PieceSymbol[] = [];
  for (const piece of PIECE_ORDER) {
    const missing = Math.max(0, STARTING_COUNTS[piece] - onBoard[piece]);
    for (let i = 0; i < missing; i++) {
      captured.push(piece);
    }
  }
  return captured;
}

function sumMaterial(onBoard: Record<CountablePiece, number>): number {
  let total = 0;
  for (const piece of PIECE_ORDER) {
    total += onBoard[piece] * PIECE_VALUES[piece];
  }
  return total;
}

/**
 * Computes captured pieces for both sides and the net White material advantage
 * from a FEN string, clamping negative capture counts caused by promotions.
 */
export function getMaterialSummary(fen: string): MaterialSummary {
  const whiteOnBoard = createEmptyCounts();
  const blackOnBoard = createEmptyCounts();

  const placement = fen.trim().split(/\s+/)[0] ?? '';
  for (const ch of placement) {
    const lower = ch.toLowerCase();
    if (!isCountablePiece(lower)) {
      continue;
    }
    if (ch === lower) {
      blackOnBoard[lower] += 1;
    } else {
      whiteOnBoard[lower] += 1;
    }
  }

  return {
    whiteCaptured: collectCaptured(blackOnBoard),
    blackCaptured: collectCaptured(whiteOnBoard),
    advantage: sumMaterial(whiteOnBoard) - sumMaterial(blackOnBoard),
  };
}
