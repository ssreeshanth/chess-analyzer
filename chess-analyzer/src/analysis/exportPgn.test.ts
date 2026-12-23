import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import type { EngineLine, MoveClassification, PlyAnalysis } from '../types/chess';
import { buildAnnotatedPgn } from './exportPgn';

function makePly(overrides: Partial<PlyAnalysis> & {
  ply: number;
  moveNumber: number;
  moveSan: string;
  color: 'w' | 'b';
  classification: MoveClassification;
  evalAfter: EngineLine[];
}): PlyAnalysis {
  return {
    moveUci: 'e2e4',
    from: 'e2',
    to: 'e4',
    fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    evalBefore: [{ pvIndex: 1, bestMoveUci: 'e2e4', scoreCp: 20, mateIn: null, depth: 12 }],
    winProbBefore: 52,
    winProbAfter: 52,
    whiteWinProbAfter: 52,
    accuracy: 95,
    ...overrides,
  };
}

describe('buildAnnotatedPgn', () => {
  const samplePgn = [
    '[Event "Casual Game"]',
    '[Site "Local"]',
    '[White "Alice"]',
    '[Black "Bob"]',
    '[Result "1-0"]',
    '',
    '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0',
  ].join('\n');

  const samplePlies: PlyAnalysis[] = [
    makePly({
      ply: 1,
      moveNumber: 1,
      moveSan: 'e4',
      color: 'w',
      classification: 'book',
      evalAfter: [{ pvIndex: 1, bestMoveUci: 'e7e5', scoreCp: 25, mateIn: null, depth: 12 }],
    }),
    makePly({
      ply: 2,
      moveNumber: 1,
      moveSan: 'e5',
      color: 'b',
      classification: 'best',
      evalAfter: [{ pvIndex: 1, bestMoveUci: 'd1h5', scoreCp: 142, mateIn: null, depth: 12 }],
    }),
    makePly({
      ply: 3,
      moveNumber: 2,
      moveSan: 'Qh5',
      color: 'w',
      classification: 'tricky',
      evalAfter: [{ pvIndex: 1, bestMoveUci: 'b8c6', scoreCp: -55, mateIn: null, depth: 12 }],
    }),
    makePly({
      ply: 4,
      moveNumber: 2,
      moveSan: 'Nc6',
      color: 'b',
      classification: 'inaccuracy',
      evalAfter: [{ pvIndex: 1, bestMoveUci: 'f1c4', scoreCp: 0, mateIn: null, depth: 12 }],
    }),
    makePly({
      ply: 5,
      moveNumber: 3,
      moveSan: 'Bc4',
      color: 'w',
      classification: 'great',
      evalAfter: [{ pvIndex: 1, bestMoveUci: 'g8f6', scoreCp: 310, mateIn: null, depth: 12 }],
    }),
    makePly({
      ply: 6,
      moveNumber: 3,
      moveSan: 'Nf6',
      color: 'b',
      classification: 'blunder',
      evalAfter: [{ pvIndex: 1, bestMoveUci: 'h5f7', scoreCp: null, mateIn: 1, depth: 12 }],
    }),
    makePly({
      ply: 7,
      moveNumber: 4,
      moveSan: 'Qxf7#',
      color: 'w',
      classification: 'brilliant',
      evalAfter: [{ pvIndex: 1, bestMoveUci: '', scoreCp: null, mateIn: 0, depth: 12 }],
    }),
  ];

  it('includes PGN headers from rawPgn and result', () => {
    const out = buildAnnotatedPgn(samplePgn, samplePlies);
    expect(out).toContain('[Event "Casual Game"]');
    expect(out).toContain('[White "Alice"]');
    expect(out).toContain('[Black "Bob"]');
    expect(out).toContain('[Result "1-0"]');
    expect(out.trim().endsWith('1-0')).toBe(true);
  });

  it('includes NAGs for brilliant ($3), great ($1), tricky ($5), inaccuracy ($6), mistake ($2), blunder ($4)', () => {
    const out = buildAnnotatedPgn(samplePgn, samplePlies);
    expect(out).toContain('e4 {[%eval +0.25]}');
    expect(out).toContain('1... e5 {[%eval +1.42]}');
    expect(out).toContain('2. Qh5 $5 {[%eval -0.55]}');
    expect(out).toContain('2... Nc6 $6 {[%eval +0.00]}');
    expect(out).toContain('3. Bc4 $1 {[%eval +3.10]}');
    expect(out).toContain('3... Nf6 $4 {[%eval #1]}');
    expect(out).toContain('4. Qxf7# $3 {[%eval #0]}');
  });

  it('formats mistake ($2) and negative mate ({[%eval #-2]}) correctly', () => {
    const pgn = '[White "W"]\n[Black "B"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1';
    const plies: PlyAnalysis[] = [
      makePly({
        ply: 1,
        moveNumber: 1,
        moveSan: 'f3',
        color: 'w',
        classification: 'inaccuracy',
        evalAfter: [{ pvIndex: 1, bestMoveUci: 'e7e5', scoreCp: -60, mateIn: null, depth: 10 }],
      }),
      makePly({
        ply: 2,
        moveNumber: 1,
        moveSan: 'e5',
        color: 'b',
        classification: 'best',
        evalAfter: [{ pvIndex: 1, bestMoveUci: 'g2g4', scoreCp: -70, mateIn: null, depth: 10 }],
      }),
      makePly({
        ply: 3,
        moveNumber: 2,
        moveSan: 'g4',
        color: 'w',
        classification: 'mistake',
        evalAfter: [{ pvIndex: 1, bestMoveUci: 'd8h4', scoreCp: null, mateIn: -2, depth: 10 }],
      }),
      makePly({
        ply: 4,
        moveNumber: 2,
        moveSan: 'Qh4#',
        color: 'b',
        classification: 'best',
        evalAfter: [{ pvIndex: 1, bestMoveUci: '', scoreCp: null, mateIn: -1, depth: 10 }],
      }),
    ];

    const out = buildAnnotatedPgn(pgn, plies);
    expect(out).toContain('2. g4 $2 {[%eval #-2]}');
    expect(out).toContain('2... Qh4# {[%eval #-1]}');
  });

  it('produces valid PGN that chess.js can parse back cleanly', () => {
    const out = buildAnnotatedPgn(samplePgn, samplePlies);
    const parsed = new Chess();
    parsed.loadPgn(out);
    expect(parsed.history()).toEqual(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#']);
    expect(parsed.getHeaders().White).toBe('Alice');
    expect(parsed.getHeaders().Black).toBe('Bob');
  });
});
