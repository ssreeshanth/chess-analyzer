import { describe, expect, it } from 'vitest';
import {
  CLASSIFICATION_META,
  CLASSIFICATION_ORDER,
  type EngineLine,
  type MoveClassification,
} from './chess';

describe('CLASSIFICATION_META', () => {
  it('defines all 12 classifications with exact spec symbols and colors', () => {
    const expected: Record<MoveClassification, { symbol: string; color: string }> = {
      brilliant: { symbol: '!!', color: '#1baca6' },
      great: { symbol: '!', color: '#5c8bb0' },
      best: { symbol: '★', color: '#96bc4b' },
      excellent: { symbol: '👍', color: '#96bc4b' },
      good: { symbol: '✓', color: '#95af8a' },
      book: { symbol: '📖', color: '#a88865' },
      forced: { symbol: '□', color: '#96bc4b' },
      tricky: { symbol: '!?', color: '#a855f7' },
      inaccuracy: { symbol: '?!', color: '#f7c631' },
      mistake: { symbol: '?', color: '#e6912c' },
      miss: { symbol: '✗', color: '#ff7769' },
      blunder: { symbol: '??', color: '#ca3431' },
    };
    expect(Object.keys(CLASSIFICATION_META)).toHaveLength(12);
    expect(CLASSIFICATION_ORDER).toHaveLength(12);
    expect(new Set(CLASSIFICATION_ORDER).size).toBe(12);
    for (const [key, val] of Object.entries(expected)) {
      const meta = CLASSIFICATION_META[key as MoveClassification];
      expect(meta.symbol).toBe(val.symbol);
      expect(meta.color).toBe(val.color);
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.description.length).toBeGreaterThan(0);
      expect(CLASSIFICATION_ORDER).toContain(key);
    }
  });

  it('supports optional pvMoves on EngineLine', () => {
    const line: EngineLine = {
      pvIndex: 1,
      bestMoveUci: 'e2e4',
      pvMoves: ['e2e4', 'e7e5', 'g1f3'],
      scoreCp: 32,
      mateIn: null,
      depth: 16,
    };
    expect(line.pvMoves).toEqual(['e2e4', 'e7e5', 'g1f3']);
  });
});
