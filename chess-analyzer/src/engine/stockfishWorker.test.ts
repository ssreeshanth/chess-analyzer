import { afterEach, describe, expect, it, vi } from 'vitest';
import { EvalCache, sharedEvalCache } from './evalCache';
import { parseUciInfoLine, StockfishWorker } from './stockfishWorker';

interface FakeWorkerController {
  worker: Worker;
  sent: string[];
  terminated: boolean;
  emitMessage: (data: string) => void;
  emitError: (message?: string) => void;
}

function createFakeWorker(): FakeWorkerController {
  const sent: string[] = [];
  let terminated = false;
  let onmessageHandler: ((ev: MessageEvent<string>) => void) | null = null;
  let onerrorHandler: ((ev: Event) => void) | null = null;

  const worker = {
    postMessage(msg: string) {
      sent.push(msg);
    },
    terminate() {
      terminated = true;
    },
    set onmessage(fn: ((ev: MessageEvent<string>) => void) | null) {
      onmessageHandler = fn;
    },
    get onmessage() {
      return onmessageHandler;
    },
    set onerror(fn: ((ev: Event) => void) | null) {
      onerrorHandler = fn;
    },
    get onerror() {
      return onerrorHandler;
    },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  } as unknown as Worker;

  return {
    worker,
    sent,
    get terminated() {
      return terminated;
    },
    emitMessage(data: string) {
      onmessageHandler?.({ data } as MessageEvent<string>);
    },
    emitError(message = 'Worker error') {
      onerrorHandler?.(new ErrorEvent('error', { message }));
    },
  };
}

describe('parseUciInfoLine', () => {
  it('parses a MultiPV cp info line for White without negating score and captures full pvMoves', () => {
    const line =
      'info depth 14 seldepth 20 multipv 1 score cp 42 nodes 123456 nps 500000 time 247 pv e2e4 e7e5 g1f3';
    expect(parseUciInfoLine(line, 'w')).toEqual({
      pvIndex: 1,
      bestMoveUci: 'e2e4',
      pvMoves: ['e2e4', 'e7e5', 'g1f3'],
      scoreCp: 42,
      mateIn: null,
      depth: 14,
    });
  });

  it('negates scoreCp and mateIn when turn is Black (White-perspective normalization)', () => {
    const cpLine =
      'info depth 12 seldepth 18 multipv 2 score cp 135 nodes 50000 pv d7d5 e4d5';
    expect(parseUciInfoLine(cpLine, 'b')).toEqual({
      pvIndex: 2,
      bestMoveUci: 'd7d5',
      pvMoves: ['d7d5', 'e4d5'],
      scoreCp: -135,
      mateIn: null,
      depth: 12,
    });

    const mateLine =
      'info depth 16 seldepth 10 multipv 1 score mate -2 nodes 9000 pv e8d7 d1d7';
    expect(parseUciInfoLine(mateLine, 'b')).toEqual({
      pvIndex: 1,
      bestMoveUci: 'e8d7',
      pvMoves: ['e8d7', 'd1d7'],
      scoreCp: null,
      mateIn: 2,
      depth: 16,
    });

    const blackMatesLine =
      'info depth 16 seldepth 10 multipv 1 score mate 1 nodes 9000 pv d8h4';
    expect(parseUciInfoLine(blackMatesLine, 'b')).toEqual({
      pvIndex: 1,
      bestMoveUci: 'd8h4',
      pvMoves: ['d8h4'],
      scoreCp: null,
      mateIn: -1,
      depth: 16,
    });
  });

  it('avoids -0 when negating a zero score for Black', () => {
    const zeroCp = parseUciInfoLine(
      'info depth 10 multipv 1 score cp 0 pv e7e5',
      'b',
    );
    expect(zeroCp).not.toBeNull();
    expect(Object.is(zeroCp?.scoreCp, 0)).toBe(true);
  });

  it('defaults pvIndex to 1 when multipv is omitted and ignores non-eval lines', () => {
    expect(
      parseUciInfoLine('info depth 8 score cp -15 pv g1f3', 'w'),
    ).toEqual({
      pvIndex: 1,
      bestMoveUci: 'g1f3',
      pvMoves: ['g1f3'],
      scoreCp: -15,
      mateIn: null,
      depth: 8,
    });

    expect(parseUciInfoLine('bestmove e2e4 ponder e7e5', 'w')).toBeNull();
    expect(
      parseUciInfoLine('info depth 14 currmove e2e4 currmovenumber 1', 'w'),
    ).toBeNull();
    expect(parseUciInfoLine('info string NNUE evaluation used', 'w')).toBeNull();
  });
});

describe('StockfishWorker', () => {
  afterEach(async () => {
    await sharedEvalCache.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('initializes with UCI MultiPV 2 handshake and resolves sorted EngineLine[] on bestmove', async () => {
    const fake = createFakeWorker();
    const sf = new StockfishWorker(() => fake.worker);

    const initPromise = sf.init();
    expect(fake.sent).toEqual([
      'uci',
      'setoption name MultiPV value 2',
      'isready',
    ]);

    fake.emitMessage('uciok');
    fake.emitMessage('readyok');
    await initPromise;

    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const evalPromise = sf.evaluateFen(fen, 14);

    // Wait a microtask for queued job to post commands
    await Promise.resolve();
    expect(fake.sent.slice(3)).toEqual([
      `position fen ${fen}`,
      'go depth 14',
    ]);

    // Lower depth first, then PV2 before PV1 at depth 14, then a stale lower depth
    fake.emitMessage(
      'info depth 10 seldepth 14 multipv 1 score cp -10 pv e7e5',
    );
    fake.emitMessage(
      'info depth 14 seldepth 20 multipv 2 score cp -45 pv c7c5',
    );
    fake.emitMessage(
      'info depth 14 seldepth 20 multipv 1 score cp -25 pv e7e5',
    );
    fake.emitMessage(
      'info depth 12 seldepth 18 multipv 1 score cp -99 pv g8f6',
    );
    fake.emitMessage('bestmove e7e5');

    const lines = await evalPromise;
    expect(lines).toEqual([
      {
        pvIndex: 1,
        bestMoveUci: 'e7e5',
        pvMoves: ['e7e5'],
        scoreCp: 25,
        mateIn: null,
        depth: 14,
      },
      {
        pvIndex: 2,
        bestMoveUci: 'c7c5',
        pvMoves: ['c7c5'],
        scoreCp: 45,
        mateIn: null,
        depth: 14,
      },
    ]);
  });

  it('queues concurrent evaluateFen calls sequentially', async () => {
    const fake = createFakeWorker();
    const sf = new StockfishWorker(() => fake.worker);
    const initPromise = sf.init();
    fake.emitMessage('readyok');
    await initPromise;

    const fen1 = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const fen2 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

    const p1 = sf.evaluateFen(fen1, 10);
    const p2 = sf.evaluateFen(fen2, 10);

    await Promise.resolve();
    expect(fake.sent).toEqual([
      'uci',
      'setoption name MultiPV value 2',
      'isready',
      `position fen ${fen1}`,
      'go depth 10',
    ]);

    fake.emitMessage('info depth 10 multipv 1 score cp 30 pv e2e4');
    fake.emitMessage('bestmove e2e4');

    const r1 = await p1;
    expect(r1[0]?.bestMoveUci).toBe('e2e4');

    await Promise.resolve();
    expect(fake.sent.slice(5)).toEqual([
      `position fen ${fen2}`,
      'go depth 10',
    ]);

    fake.emitMessage('info depth 10 multipv 1 score cp -20 pv c7c5');
    fake.emitMessage('bestmove c7c5');

    const r2 = await p2;
    expect(r2[0]).toEqual({
      pvIndex: 1,
      bestMoveUci: 'c7c5',
      pvMoves: ['c7c5'],
      scoreCp: 20,
      mateIn: null,
      depth: 10,
    });
  });

  it('rejects in-flight search with AbortError on stop() and prevents stale lines from resolving the next job', async () => {
    const fake = createFakeWorker();
    const sf = new StockfishWorker(() => fake.worker);
    const initPromise = sf.init();
    fake.emitMessage('readyok');
    await initPromise;

    const fen1 = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const fen2 = 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1';

    const p1 = sf.evaluateFen(fen1, 14);
    await Promise.resolve();

    fake.emitMessage('info depth 8 multipv 1 score cp 12 pv e2e4');
    sf.stop();

    await expect(p1).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(fake.sent).toContain('stop');

    const p2 = sf.evaluateFen(fen2, 14);
    await Promise.resolve();

    // Next job must NOT start until stale search finishes with bestmove
    expect(fake.sent.filter((cmd) => cmd.startsWith('position fen'))).toHaveLength(1);

    // Stale info and bestmove from aborted search arrive
    fake.emitMessage('info depth 9 multipv 1 score cp 99 pv a2a4');
    fake.emitMessage('bestmove a2a4');

    await Promise.resolve();
    await Promise.resolve();

    // Now job 2 dispatches cleanly
    expect(fake.sent.filter((cmd) => cmd.startsWith('position fen'))).toEqual([
      `position fen ${fen1}`,
      `position fen ${fen2}`,
    ]);

    fake.emitMessage('info depth 14 multipv 1 score cp -15 pv d7d5');
    fake.emitMessage('bestmove d7d5');

    const r2 = await p2;
    expect(r2).toEqual([
      {
        pvIndex: 1,
        bestMoveUci: 'd7d5',
        pvMoves: ['d7d5'],
        scoreCp: 15,
        mateIn: null,
        depth: 14,
      },
    ]);
  });

  it('rejects in-flight and queued searches with AbortError on terminate() and terminates worker', async () => {
    const fake = createFakeWorker();
    const sf = new StockfishWorker(() => fake.worker);
    const initPromise = sf.init();
    fake.emitMessage('readyok');
    await initPromise;

    const fen1 = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const fen2 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

    const p1 = sf.evaluateFen(fen1, 12);
    const p2 = sf.evaluateFen(fen2, 12);
    await Promise.resolve();

    sf.terminate();

    await expect(p1).rejects.toMatchObject({ name: 'AbortError' });
    await expect(p2).rejects.toMatchObject({ name: 'AbortError' });
    expect(fake.terminated).toBe(true);
    await expect(sf.evaluateFen(fen1, 10)).rejects.toThrow();
  });

  it('activates Blob URL fallback when direct /stockfish/stockfish.js construction throws', async () => {
    const fallbackWorker = createFakeWorker();
    const constructedUrls: string[] = [];

    const WorkerMock = vi.fn(function (this: unknown, url: string | URL) {
      const urlStr = String(url);
      constructedUrls.push(urlStr);
      if (urlStr === '/stockfish/stockfish.js') {
        throw new Error('Failed to construct Worker');
      }
      return fallbackWorker.worker;
    });

    vi.stubGlobal('Worker', WorkerMock);
    const createObjectURLSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:http://localhost/mock-sf-blob');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const sf = new StockfishWorker();
    const initPromise = sf.init();

    expect(constructedUrls[0]).toBe('/stockfish/stockfish.js');
    expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
    expect(constructedUrls[1]).toMatch(/^blob:http:\/\/localhost\/mock-sf-blob#.+stockfish\.wasm/);

    fallbackWorker.emitMessage('readyok');
    await initPromise;
  });

  it('activates Blob URL fallback when direct /stockfish/stockfish.js errors before readyok', async () => {
    const directWorker = createFakeWorker();
    const fallbackWorker = createFakeWorker();
    const constructedUrls: string[] = [];

    const WorkerMock = vi.fn(function (this: unknown, url: string | URL) {
      const urlStr = String(url);
      constructedUrls.push(urlStr);
      if (urlStr === '/stockfish/stockfish.js') {
        return directWorker.worker;
      }
      return fallbackWorker.worker;
    });

    vi.stubGlobal('Worker', WorkerMock);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:http://localhost/fallback-blob');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const sf = new StockfishWorker();
    const initPromise = sf.init();

    expect(constructedUrls).toEqual(['/stockfish/stockfish.js']);
    directWorker.emitError('Script load error');

    await Promise.resolve();

    expect(directWorker.terminated).toBe(true);
    expect(constructedUrls).toHaveLength(2);
    expect(constructedUrls[1]).toMatch(/^blob:http:\/\/localhost\/fallback-blob#.+stockfish\.wasm/);

    fallbackWorker.emitMessage('readyok');
    await initPromise;
  });

  it('rejects malformed FENs with control/newline characters (UCI injection) and invalid depth values', async () => {
    const fake = createFakeWorker();
    const sf = new StockfishWorker(() => fake.worker);
    const initPromise = sf.init();
    fake.emitMessage('readyok');
    await initPromise;

    await expect(
      sf.evaluateFen('8/8/8/8/8/8/8/4K2k w - - 0 1\nsetoption name Threads value 8', 12),
    ).rejects.toThrow(/invalid fen/i);

    await expect(
      sf.evaluateFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', Number.NaN),
    ).rejects.toThrow(/invalid depth/i);

    await expect(
      sf.evaluateFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 99),
    ).rejects.toThrow(/invalid depth/i);
  });

  it('returns cached evaluation immediately without hitting the worker on repeat FEN + depth', async () => {
    const fake = createFakeWorker();
    const cache = new EvalCache({ maxEntries: 50, enableIndexedDb: false });
    const sf = new StockfishWorker(() => fake.worker, cache);
    const initPromise = sf.init();
    fake.emitMessage('readyok');
    await initPromise;

    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const p1 = sf.evaluateFen(fen, 14);
    await Promise.resolve();

    expect(fake.sent.filter((c) => c.startsWith('go depth'))).toHaveLength(1);
    fake.emitMessage('info depth 14 multipv 1 score cp -20 pv e7e5 g1f3');
    fake.emitMessage('info depth 14 multipv 2 score cp -35 pv c7c5 g1f3');
    fake.emitMessage('bestmove e7e5');

    const first = await p1;
    expect(first).toHaveLength(2);

    // Second call with same FEN and depth must hit cache and not send commands to worker
    const second = await sf.evaluateFen(fen, 14);
    expect(second).toEqual(first);
    expect(fake.sent.filter((c) => c.startsWith('go depth'))).toHaveLength(1);
  });
});
