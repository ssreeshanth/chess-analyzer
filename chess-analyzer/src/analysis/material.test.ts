import { describe, expect, it } from 'vitest';
import { getMaterialSummary } from './material';

describe('getMaterialSummary', () => {
  it('returns empty captures and zero advantage for the starting position', () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(getMaterialSummary(startFen)).toEqual({
      whiteCaptured: [],
      blackCaptured: [],
      advantage: 0,
    });
  });

  it('tracks captured pieces sorted by [q, r, b, n, p] and computes positive advantage', () => {
    // Black is missing: queen, 2 knights, 2 pawns (captured by White)
    // White is missing: 1 bishop, 1 pawn (captured by Black)
    // White material: 9 + 10 + 3 + 6 + 7 = 35
    // Black material: 0 + 10 + 6 + 0 + 6 = 22
    // Advantage: 35 - 22 = 13
    const fen = 'r1b1kb1r/pppppp2/8/8/8/8/PPPPPPP1/RNBQK1NR w KQkq - 0 10';
    expect(getMaterialSummary(fen)).toEqual({
      whiteCaptured: ['q', 'n', 'n', 'p', 'p'],
      blackCaptured: ['b', 'p'],
      advantage: 13,
    });
  });

  it('computes negative advantage when Black is ahead in material', () => {
    // White is missing a queen and a rook; Black has full material
    const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NB1KBNR w Kkq - 0 1';
    expect(getMaterialSummary(fen)).toEqual({
      whiteCaptured: [],
      blackCaptured: ['q', 'r'],
      advantage: -14,
    });
  });

  it('handles pawn promotions gracefully without negative capture counts', () => {
    // White promoted a pawn to a second queen (2 white queens, 7 white pawns)
    // Black has all pieces
    // White material: 2*9 + 2*5 + 2*3 + 2*3 + 7*1 = 47
    // Black material: 9 + 10 + 6 + 6 + 8 = 39
    // Advantage: +8
    const twoQueensFen = 'rnbqkbnr/pppppppp/8/7Q/8/8/PPPPPPP1/RNBQKBNR w KQkq - 0 1';
    expect(getMaterialSummary(twoQueensFen)).toEqual({
      whiteCaptured: [],
      blackCaptured: ['p'],
      advantage: 8,
    });
  });

  it('handles multiple promoted pieces of the same type', () => {
    // White has 3 knights, 1 queen, 2 rooks, 2 bishops, 5 pawns (e.g. 1 promoted to N, 2 pawns captured)
    // Black has 1 king only
    const fen = '4k3/8/8/8/8/8/1PPPPPN1/RNBQKBNR w - - 0 40';
    // White: 1q(9) + 2r(10) + 2b(6) + 3n(9) + 5p(5) = 39
    // Black: 0
    expect(getMaterialSummary(fen)).toEqual({
      whiteCaptured: ['q', 'r', 'r', 'b', 'b', 'n', 'n', 'p', 'p', 'p', 'p', 'p', 'p', 'p', 'p'],
      blackCaptured: ['p', 'p', 'p'],
      advantage: 39,
    });
  });

  it('handles king vs king endgame', () => {
    const fen = '8/8/8/4k3/8/8/4K3/8 w - - 0 50';
    expect(getMaterialSummary(fen)).toEqual({
      whiteCaptured: ['q', 'r', 'r', 'b', 'b', 'n', 'n', 'p', 'p', 'p', 'p', 'p', 'p', 'p', 'p'],
      blackCaptured: ['q', 'r', 'r', 'b', 'b', 'n', 'n', 'p', 'p', 'p', 'p', 'p', 'p', 'p', 'p'],
      advantage: 0,
    });
  });
});
