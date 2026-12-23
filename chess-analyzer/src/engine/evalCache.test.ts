import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EngineLine } from '../types/chess';
import { buildEvalCacheKey, EvalCache, sharedEvalCache } from './evalCache';

function makeLines(bestMove = 'e2e4', cp = 35, depth = 14): EngineLine[] {
  return [
    {
      pvIndex: 1,
      bestMoveUci: bestMove,
      pvMoves: [bestMove, 'e7e5', 'g1f3'],
      scoreCp: cp,
      mateIn: null,
      depth,
    },
  ];
}

describe('buildEvalCacheKey', () => {
  it('builds key from trimmed fen, depth, and multiPv', () => {
    const fen = '  rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1  ';
    expect(buildEvalCacheKey(fen, 16, 2)).toBe(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1|16|2',
    );
    expect(buildEvalCacheKey(fen, 16)).toBe(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1|16|2',
    );
  });
});

describe('EvalCache', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('stores and retrieves cloned EngineLine[] entries in memory', async () => {
    const cache = new EvalCache({ maxEntries: 10, enableIndexedDb: false });
    const key = buildEvalCacheKey('fen-1', 14, 2);
    const lines = makeLines('e2e4', 40, 14);

    await cache.set(key, lines);
    // Mutating original input should not affect cached value
    lines[0].scoreCp = 999;
    lines[0].pvMoves?.push('b8c6');

    const hit = await cache.get(key);
    expect(hit).toEqual([
      {
        pvIndex: 1,
        bestMoveUci: 'e2e4',
        pvMoves: ['e2e4', 'e7e5', 'g1f3'],
        scoreCp: 40,
        mateIn: null,
        depth: 14,
      },
    ]);

    // Mutating returned value should not affect subsequent reads
    if (hit?.[0]) {
      hit[0].scoreCp = -500;
      hit[0].pvMoves?.push('f1c4');
    }

    const hit2 = await cache.get(key);
    expect(hit2?.[0]?.scoreCp).toBe(40);
    expect(hit2?.[0]?.pvMoves).toEqual(['e2e4', 'e7e5', 'g1f3']);
  });

  it('evicts the least-recently-used entry when exceeding maxEntries', async () => {
    const cache = new EvalCache({ maxEntries: 2, enableIndexedDb: false });
    const k1 = buildEvalCacheKey('fen-1', 12, 2);
    const k2 = buildEvalCacheKey('fen-2', 12, 2);
    const k3 = buildEvalCacheKey('fen-3', 12, 2);

    await cache.set(k1, makeLines('e2e4', 10, 12));
    await cache.set(k2, makeLines('d2d4', 20, 12));

    // Access k1 so k2 becomes least-recently-used
    expect(await cache.get(k1)).toBeDefined();

    await cache.set(k3, makeLines('c2c4', 30, 12));

    expect(cache.size).toBe(2);
    expect(await cache.get(k1)).toBeDefined();
    expect(await cache.get(k2)).toBeUndefined();
    expect(await cache.get(k3)).toBeDefined();
  });

  it('falls back gracefully when indexedDB is unavailable or throws', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const cacheNoIdb = new EvalCache({ maxEntries: 5 });
    const key = buildEvalCacheKey('fen-no-idb', 10, 2);
    await cacheNoIdb.set(key, makeLines('g1f3', 15, 10));
    expect(await cacheNoIdb.get(key)).toHaveLength(1);
    await cacheNoIdb.clear();
    expect(await cacheNoIdb.get(key)).toBeUndefined();

    // Simulate private mode / SecurityError on indexedDB.open
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new DOMException('SecurityError', 'SecurityError');
      },
    });
    const cacheThrowingIdb = new EvalCache({ maxEntries: 5 });
    await cacheThrowingIdb.set(key, makeLines('g1f3', 15, 10));
    expect(await cacheThrowingIdb.get(key)).toHaveLength(1);
  });

  it('exports a sharedEvalCache singleton with default capacity <= 500+', () => {
    expect(sharedEvalCache).toBeInstanceOf(EvalCache);
    expect(sharedEvalCache.maxEntries).toBe(500);
  });
});
