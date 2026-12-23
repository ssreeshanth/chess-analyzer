import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { OPENING_BOOK, matchOpening } from './openings';

describe('OPENING_BOOK and matchOpening', () => {
  it('matches exact sequence for Ruy Lopez', () => {
    expect(matchOpening(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'])).toEqual({
      isBook: true,
      name: 'Ruy Lopez',
    });
  });

  it('matches deep variations and returns the most specific opening name', () => {
    expect(
      matchOpening(['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6']),
    ).toEqual({
      isBook: true,
      name: 'Sicilian Defense: Najdorf Variation',
    });
  });

  it('matches every intermediate prefix along a canonical opening line', () => {
    const ruyLopezLine = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'];
    for (let i = 1; i <= ruyLopezLine.length; i++) {
      const result = matchOpening(ruyLopezLine.slice(0, i));
      expect(result.isBook).toBe(true);
      expect(result.name).toBeTruthy();
    }
  });

  it('returns { isBook: false } when sequence deviates from book or is empty', () => {
    expect(matchOpening([])).toEqual({ isBook: false });
    expect(matchOpening(['e4', 'e5', 'Qh5'])).toEqual({ isBook: false });
    expect(matchOpening(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'])).toEqual({
      isBook: false,
    });
  });

  it('contains at least 45 entries covering Open, Semi-Open, Closed, Indian, and Flank openings', () => {
    const entries = Object.keys(OPENING_BOOK);
    expect(entries.length).toBeGreaterThanOrEqual(45);
    expect(new Set(Object.values(OPENING_BOOK)).size).toBeGreaterThanOrEqual(45);

    // Open
    expect(matchOpening(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']).isBook).toBe(true);
    expect(matchOpening(['e4', 'e5', 'Nf3', 'Nc6', 'd4']).isBook).toBe(true);
    expect(matchOpening(['e4', 'e5', 'Nf3', 'Nf6']).isBook).toBe(true);
    expect(matchOpening(['e4', 'e5', 'f4']).isBook).toBe(true);
    expect(matchOpening(['e4', 'e5', 'Nc3']).isBook).toBe(true);

    // Semi-Open
    expect(matchOpening(['e4', 'c5']).isBook).toBe(true);
    expect(matchOpening(['e4', 'e6', 'd4', 'd5']).isBook).toBe(true);
    expect(matchOpening(['e4', 'c6', 'd4', 'd5']).isBook).toBe(true);
    expect(matchOpening(['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6']).isBook).toBe(true);
    expect(matchOpening(['e4', 'd5']).isBook).toBe(true);

    // Closed
    expect(matchOpening(['d4', 'd5', 'c4']).isBook).toBe(true);
    expect(matchOpening(['d4', 'd5', 'c4', 'e6']).isBook).toBe(true);
    expect(matchOpening(['d4', 'd5', 'c4', 'dxc4']).isBook).toBe(true);
    expect(matchOpening(['d4', 'd5', 'c4', 'c6']).isBook).toBe(true);
    expect(matchOpening(['d4', 'd5', 'Nf3', 'Nf6', 'Bf4']).isBook).toBe(true);

    // Indian
    expect(matchOpening(['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7']).isBook).toBe(true);
    expect(matchOpening(['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4']).isBook).toBe(true);
    expect(matchOpening(['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5']).isBook).toBe(true);
    expect(matchOpening(['d4', 'Nf6', 'c4', 'e6', 'g3']).isBook).toBe(true);

    // Flank
    expect(matchOpening(['c4']).isBook).toBe(true);
    expect(matchOpening(['Nf3']).isBook).toBe(true);
    expect(matchOpening(['f4']).isBook).toBe(true);
  });

  it('includes all intermediate prefixes and only valid SAN sequences', () => {
    for (const key of Object.keys(OPENING_BOOK)) {
      const moves = key.split(' ');
      const chess = new Chess();
      for (let i = 0; i < moves.length; i++) {
        const prefix = moves.slice(0, i + 1).join(' ');
        expect(OPENING_BOOK[prefix], `Missing intermediate prefix "${prefix}" for "${key}"`).toBeTruthy();
        const moveResult = chess.move(moves[i]);
        expect(moveResult, `Invalid SAN move "${moves[i]}" in "${key}"`).not.toBeNull();
      }
    }
  });

  it('does not resolve Object.prototype keys like constructor or toString', () => {
    expect(matchOpening(['toString'])).toEqual({ isBook: false });
    expect(matchOpening(['constructor'])).toEqual({ isBook: false });
    expect(matchOpening(['__proto__'])).toEqual({ isBook: false });
  });
});
