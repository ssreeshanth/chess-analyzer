import type { EngineLine } from '../types/chess';
import { buildEvalCacheKey, type EvalCache, sharedEvalCache } from './evalCache';

const LOCAL_STOCKFISH_JS_PATH = '/stockfish/stockfish.js';
const LOCAL_STOCKFISH_WASM_PATH = '/stockfish/stockfish.wasm';
const MULTI_PV = 2;
const MIN_SEARCH_DEPTH = 1;
const MAX_SEARCH_DEPTH = 30;
const MAX_FEN_LENGTH = 128;

function isValidSafeFen(fen: string): boolean {
  const trimmed = fen.trim();
  if (!trimmed || trimmed.length > MAX_FEN_LENGTH) {
    return false;
  }
  // Reject newlines and ASCII control chars so FEN cannot inject UCI commands.
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      return false;
    }
  }
  const fields = trimmed.split(/\s+/);
  if (fields.length < 4 || fields.length > 6) {
    return false;
  }
  return fields[1] === 'w' || fields[1] === 'b';
}

function createAbortError(message = 'Analysis aborted'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

function normalizeScore(value: number, turn: 'w' | 'b'): number {
  const adjusted = turn === 'b' ? -value : value;
  return adjusted === 0 ? 0 : adjusted;
}

/**
 * Parses a single UCI `info` line from Stockfish and normalizes evaluation
 * scores to White's perspective.
 */
export function parseUciInfoLine(line: string, turn: 'w' | 'b'): EngineLine | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('info ')) {
    return null;
  }

  const tokens = trimmed.split(/\s+/);
  let depth: number | null = null;
  let pvIndex = 1;
  let scoreCp: number | null = null;
  let mateIn: number | null = null;
  let bestMoveUci = '';
  let pvMoves: string[] = [];

  for (let i = 1; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === 'depth' && i + 1 < tokens.length) {
      const parsed = Number.parseInt(tokens[++i], 10);
      if (!Number.isNaN(parsed)) {
        depth = parsed;
      }
    } else if (token === 'multipv' && i + 1 < tokens.length) {
      const parsed = Number.parseInt(tokens[++i], 10);
      if (!Number.isNaN(parsed)) {
        pvIndex = parsed;
      }
    } else if (token === 'score' && i + 2 < tokens.length) {
      const kind = tokens[++i];
      const rawValue = Number.parseInt(tokens[++i], 10);
      if (Number.isNaN(rawValue)) {
        return null;
      }
      if (kind === 'cp') {
        scoreCp = normalizeScore(rawValue, turn);
        mateIn = null;
      } else if (kind === 'mate') {
        mateIn = normalizeScore(rawValue, turn);
        scoreCp = null;
      }
    } else if (token === 'pv' && i + 1 < tokens.length) {
      pvMoves = tokens.slice(i + 1).filter((move) => move.length > 0);
      bestMoveUci = pvMoves[0] ?? '';
      break;
    }
  }

  if (
    depth === null ||
    pvIndex < 1 ||
    bestMoveUci.length === 0 ||
    (scoreCp === null && mateIn === null)
  ) {
    return null;
  }

  return {
    pvIndex,
    bestMoveUci,
    pvMoves,
    scoreCp,
    mateIn,
    depth,
  };
}

interface QueuedSearchJob {
  fen: string;
  depth: number;
  resolve: (lines: EngineLine[]) => void;
  reject: (reason: unknown) => void;
}

interface ActiveSearchJob {
  fen: string;
  depth: number;
  turn: 'w' | 'b';
  linesByPv: Map<number, EngineLine>;
  resolve: (lines: EngineLine[]) => void;
  reject: (reason: unknown) => void;
  done: () => void;
}

/**
 * Manages a dedicated Stockfish WASM Web Worker with sequential UCI search
 * queuing, MultiPV 2 evaluation, and clean abort/termination handling.
 */
export class StockfishWorker {
  private readonly workerFactory?: () => Worker;
  private readonly evalCache: EvalCache | null;
  private worker: Worker | null = null;
  private blobUrl: string | null = null;
  private initPromise: Promise<void> | null = null;
  private cancelInit: ((reason: Error) => void) | null = null;
  private terminated = false;
  private stopGeneration = 0;

  private activeJob: ActiveSearchJob | null = null;
  private jobQueue: QueuedSearchJob[] = [];
  private processingQueue = false;

  private stopDrainPromise: Promise<void> | null = null;
  private stopDrainResolve: (() => void) | null = null;

  constructor(workerFactory?: () => Worker, evalCache: EvalCache | null = sharedEvalCache) {
    this.workerFactory = workerFactory;
    this.evalCache = evalCache;
  }

  init(): Promise<void> {
    if (this.terminated) {
      return Promise.reject(new Error('StockfishWorker has been terminated'));
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = this.createAndInitWorker()
      .then((worker) => {
        if (this.terminated) {
          worker.terminate();
          throw createAbortError();
        }
        this.worker = worker;
      })
      .catch((err) => {
        this.initPromise = null;
        throw err;
      });

    return this.initPromise;
  }

  async evaluateFen(fen: string, depth: number): Promise<EngineLine[]> {
    if (this.terminated) {
      throw new Error('StockfishWorker has been terminated');
    }
    if (!isValidSafeFen(fen)) {
      throw new Error('Invalid FEN input');
    }
    if (!Number.isInteger(depth) || depth < MIN_SEARCH_DEPTH || depth > MAX_SEARCH_DEPTH) {
      throw new Error(
        `Invalid depth: expected integer between ${MIN_SEARCH_DEPTH} and ${MAX_SEARCH_DEPTH}`,
      );
    }

    const sanitizedFen = fen.trim();
    const gen = this.stopGeneration;

    if (this.evalCache) {
      const cacheKey = buildEvalCacheKey(sanitizedFen, depth, MULTI_PV);
      const memCached = this.evalCache.getSync(cacheKey);
      if (memCached) {
        return memCached;
      }
      if (this.evalCache.hasIndexedDb()) {
        const dbCached = await this.evalCache.get(cacheKey);
        if (this.terminated || this.stopGeneration !== gen) {
          throw createAbortError();
        }
        if (dbCached) {
          return dbCached;
        }
      }
    }

    if (!this.initPromise) {
      void this.init().catch(() => {
        // Error is surfaced through the queued job rejection in processQueue.
      });
    }

    return new Promise<EngineLine[]>((resolve, reject) => {
      this.jobQueue.push({ fen: sanitizedFen, depth, resolve, reject });
      void this.processQueue();
    });
  }

  stop(): void {
    this.stopGeneration++;
    const abortErr = createAbortError();

    if (this.activeJob) {
      const job = this.activeJob;
      this.activeJob = null;

      if (!this.stopDrainPromise) {
        this.stopDrainPromise = new Promise<void>((resolve) => {
          this.stopDrainResolve = resolve;
        });
      }

      this.worker?.postMessage('stop');
      job.reject(abortErr);
      job.done();
    }

    while (this.jobQueue.length > 0) {
      const queued = this.jobQueue.shift();
      queued?.reject(abortErr);
    }
  }

  terminate(): void {
    this.terminated = true;
    this.stopGeneration++;
    const abortErr = createAbortError();

    if (this.cancelInit) {
      const cancel = this.cancelInit;
      this.cancelInit = null;
      cancel(abortErr);
    }

    if (this.activeJob) {
      const job = this.activeJob;
      this.activeJob = null;
      job.reject(abortErr);
      job.done();
    }

    while (this.jobQueue.length > 0) {
      const queued = this.jobQueue.shift();
      queued?.reject(abortErr);
    }

    this.resolveStopDrain();

    if (this.worker) {
      this.worker.onmessage = null;
      this.worker.onerror = null;
      this.worker.terminate();
      this.worker = null;
    }

    if (this.blobUrl) {
      URL.revokeObjectURL(this.blobUrl);
      this.blobUrl = null;
    }
  }

  private async createAndInitWorker(): Promise<Worker> {
    if (this.workerFactory) {
      const worker = this.workerFactory();
      await this.handshakeWorker(worker);
      return worker;
    }

    try {
      const directWorker = new Worker(LOCAL_STOCKFISH_JS_PATH);
      await this.handshakeWorker(directWorker);
      return directWorker;
    } catch (directError) {
      if (this.terminated) {
        throw directError;
      }
      const blobWorker = this.createBlobWorker();
      try {
        await this.handshakeWorker(blobWorker);
        return blobWorker;
      } catch (blobError) {
        if (this.blobUrl) {
          URL.revokeObjectURL(this.blobUrl);
          this.blobUrl = null;
        }
        throw blobError;
      }
    }
  }

  private createBlobWorker(): Worker {
    const origin =
      typeof globalThis.location !== 'undefined' &&
      globalThis.location.origin &&
      globalThis.location.origin !== 'null'
        ? globalThis.location.origin
        : '';

    const jsUrl = origin ? `${origin}${LOCAL_STOCKFISH_JS_PATH}` : LOCAL_STOCKFISH_JS_PATH;
    const wasmUrl = origin ? `${origin}${LOCAL_STOCKFISH_WASM_PATH}` : LOCAL_STOCKFISH_WASM_PATH;

    const blob = new Blob([`importScripts(${JSON.stringify(jsUrl)});`], {
      type: 'application/javascript',
    });
    const blobUrl = URL.createObjectURL(blob);
    this.blobUrl = blobUrl;

    // Pass full WASM URL in hash so Stockfish resolves it despite Blob null origin.
    return new Worker(`${blobUrl}#${encodeURIComponent(wasmUrl)}`);
  }

  private handshakeWorker(worker: Worker): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let settled = false;

      const cleanupFailure = () => {
        worker.onmessage = null;
        worker.onerror = null;
        worker.terminate();
      };

      this.cancelInit = (reason: Error) => {
        if (settled) return;
        settled = true;
        cleanupFailure();
        reject(reason);
      };

      worker.onerror = () => {
        if (settled) return;
        settled = true;
        this.cancelInit = null;
        cleanupFailure();
        reject(new Error('Failed to initialize Stockfish worker'));
      };

      worker.onmessage = (event: MessageEvent<unknown>) => {
        if (typeof event.data !== 'string') return;
        const lines = event.data.split(/\r?\n/);
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;

          if (!settled && line === 'readyok') {
            settled = true;
            this.cancelInit = null;
            worker.onerror = () => {
              this.resolveStopDrain();
              if (this.activeJob) {
                const job = this.activeJob;
                this.activeJob = null;
                job.reject(new Error('Stockfish worker encountered a runtime error'));
                job.done();
              }
            };
            resolve();
          } else if (settled) {
            this.handleUciLine(line);
          }
        }
      };

      worker.postMessage('uci');
      worker.postMessage(`setoption name MultiPV value ${MULTI_PV}`);
      worker.postMessage('isready');
    });
  }

  private async processQueue(): Promise<void> {
    if (this.processingQueue) {
      return;
    }
    this.processingQueue = true;

    try {
      while (this.jobQueue.length > 0 && !this.terminated) {
        if (this.initPromise) {
          try {
            await this.initPromise;
          } catch (err) {
            while (this.jobQueue.length > 0) {
              this.jobQueue.shift()?.reject(err);
            }
            return;
          }
        }

        if (this.terminated) {
          return;
        }

        if (this.stopDrainPromise) {
          await this.stopDrainPromise;
        }

        if (this.terminated) {
          return;
        }

        const nextJob = this.jobQueue.shift();
        if (!nextJob) {
          continue;
        }

        await this.runSingleJob(nextJob);
      }
    } finally {
      this.processingQueue = false;
      if (this.jobQueue.length > 0 && !this.terminated) {
        void this.processQueue();
      }
    }
  }

  private runSingleJob(job: QueuedSearchJob): Promise<void> {
    const worker = this.worker;
    if (!worker || this.terminated) {
      job.reject(createAbortError());
      return Promise.resolve();
    }

    const fenParts = job.fen.trim().split(/\s+/);
    const turn: 'w' | 'b' = fenParts[1] === 'b' ? 'b' : 'w';

    return new Promise<void>((done) => {
      this.activeJob = {
        fen: job.fen,
        depth: job.depth,
        turn,
        linesByPv: new Map<number, EngineLine>(),
        resolve: job.resolve,
        reject: job.reject,
        done,
      };

      worker.postMessage(`position fen ${job.fen}`);
      worker.postMessage(`go depth ${job.depth}`);
    });
  }

  private handleUciLine(line: string): void {
    if (line.startsWith('bestmove')) {
      if (this.activeJob) {
        const job = this.activeJob;
        this.activeJob = null;
        const sortedLines = Array.from(job.linesByPv.values()).sort(
          (a, b) => a.pvIndex - b.pvIndex,
        );
        if (sortedLines.length > 0 && this.evalCache) {
          const cacheKey = buildEvalCacheKey(job.fen, job.depth, MULTI_PV);
          void this.evalCache.set(cacheKey, sortedLines);
        }
        job.resolve(sortedLines);
        job.done();
      } else {
        this.resolveStopDrain();
      }
      return;
    }

    if (!this.activeJob || !line.startsWith('info ')) {
      return;
    }

    const parsed = parseUciInfoLine(line, this.activeJob.turn);
    if (!parsed || (parsed.pvIndex !== 1 && parsed.pvIndex !== 2)) {
      return;
    }

    const existing = this.activeJob.linesByPv.get(parsed.pvIndex);
    if (!existing || parsed.depth >= existing.depth) {
      this.activeJob.linesByPv.set(parsed.pvIndex, parsed);
    }
  }

  private resolveStopDrain(): void {
    if (this.stopDrainResolve) {
      const resolve = this.stopDrainResolve;
      this.stopDrainResolve = null;
      this.stopDrainPromise = null;
      resolve();
    }
  }
}
