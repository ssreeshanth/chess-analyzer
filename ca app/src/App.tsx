import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import {
  AlertTriangle,
  Award,
  Check,
  Copy,
  Crown,
  Download,
  Eye,
  LayoutGrid,
  Lightbulb,
  ListOrdered,
  Loader2,
  Play,
  SkipForward,
  Swords,
  Target,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  analyzeGame,
  parsePgnPositions,
  type ParsedMoveFrame,
  type ParsedPgnPositions,
} from './analysis/analyzeGame';
import { expectedPointsForSide, parseNumericElo } from './analysis/classifier';
import { buildAnnotatedPgn } from './analysis/exportPgn';
import { SAMPLE_GAMES } from './api/gameImport';
import { playChessMoveSound, playPracticeSound } from './audio/chessSounds';
import { ChessBoardPanel, type PracticePromptState } from './components/ChessBoardPanel';
import { EvalBar } from './components/EvalBar';
import { KeyMomentsStrip } from './components/KeyMomentsStrip';
import { MoveList } from './components/MoveList';
import { scrollChildIntoContainer } from './components/scrollUtils';
import { SummaryPanel } from './components/SummaryPanel';
import { StockfishWorker } from './engine/stockfishWorker';
import {
  CLASSIFICATION_META,
  getClassificationBadgeTextColor,
  type AnalysisSide,
  type EngineLine,
  type GameReviewSummary,
  type MoveClassification,
} from './types/chess';

const EvalGraph = lazy(() =>
  import('./components/EvalGraph').then((m) => ({ default: m.EvalGraph })),
);
const ImportModal = lazy(() =>
  import('./components/ImportModal').then((m) => ({ default: m.ImportModal })),
);

const DEFAULT_DEPTH = 14;
const DEPTH_OPTIONS = [12, 14, 16, 18] as const;

const SIDE_OPTIONS: { value: AnalysisSide; label: string }[] = [
  { value: 'w', label: 'White' },
  { value: 'b', label: 'Black' },
  { value: 'both', label: 'Both' },
];

const SIDE_LABELS: Record<AnalysisSide, string> = {
  w: 'White',
  b: 'Black',
  both: 'Both',
};

function formatEvalScore(line?: EngineLine): string {
  if (!line) {
    return '—';
  }
  if (line.mateIn !== null) {
    return line.mateIn > 0 ? `+M${line.mateIn}` : `-M${Math.abs(line.mateIn)}`;
  }
  const pawns = (line.scoreCp ?? 0) / 100;
  if (Math.abs(pawns) < 0.05) {
    return '0.0';
  }
  return pawns > 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1);
}

function tryPlayBoardMove(fen: string, sourceSquare: string, targetSquare: string) {
  try {
    const board = new Chess(fen);
    const piece = board.get(sourceSquare as Square);
    const isPromotion =
      piece?.type === 'p' && (targetSquare[1] === '8' || targetSquare[1] === '1');
    const move = board.move({
      from: sourceSquare,
      to: targetSquare,
      promotion: isPromotion ? 'q' : undefined,
    });
    if (!move) {
      return null;
    }
    return { board, move };
  } catch {
    return null;
  }
}

function formatUciToSan(fen: string, uci?: string): string | null {
  if (!uci || uci.length < 4) {
    return null;
  }
  try {
    const board = new Chess(fen);
    const move = board.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4] as 'q' | 'r' | 'b' | 'n' | undefined,
    });
    return move ? move.san : uci;
  } catch {
    return uci;
  }
}

interface PvStep {
  san: string;
  from: string;
  to: string;
  color: 'w' | 'b';
  fen: string;
  moveNumber: number;
  label: string;
}

function formatPvVariation(
  baseFen: string,
  pvMoves: string[],
  maxPlies = 5,
): PvStep[] {
  if (!baseFen || pvMoves.length === 0) {
    return [];
  }
  try {
    const board = new Chess(baseFen);
    const steps: PvStep[] = [];
    for (const uci of pvMoves.slice(0, maxPlies)) {
      if (!uci || uci.length < 4) {
        break;
      }
      const moveNumber = board.moveNumber();
      const move = board.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4] as 'q' | 'r' | 'b' | 'n' | undefined,
      });
      if (!move) {
        break;
      }
      const label =
        move.color === 'w'
          ? `${moveNumber}. ${move.san}`
          : steps.length === 0
            ? `${moveNumber}... ${move.san}`
            : move.san;
      steps.push({
        san: move.san,
        from: move.from,
        to: move.to,
        color: move.color,
        fen: board.fen(),
        moveNumber,
        label,
      });
    }
    return steps;
  } catch {
    return [];
  }
}

function buildThreatFen(fen: string): string | null {
  try {
    const board = new Chess(fen);
    if (board.inCheck()) {
      return null;
    }
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 4) {
      return null;
    }
    parts[1] = parts[1] === 'w' ? 'b' : 'w';
    parts[3] = '-';
    const flippedFen = parts.join(' ');
    new Chess(flippedFen);
    return flippedFen;
  } catch {
    return null;
  }
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

interface PreReviewRow {
  moveNumber: number;
  white?: ParsedMoveFrame;
  black?: ParsedMoveFrame;
}

function groupFramesIntoRows(frames: ParsedMoveFrame[]): PreReviewRow[] {
  const rows: PreReviewRow[] = [];
  for (const frame of frames) {
    if (frame.color === 'w') {
      rows.push({ moveNumber: frame.moveNumber, white: frame });
    } else {
      const last = rows[rows.length - 1];
      if (last && last.moveNumber === frame.moveNumber && !last.black) {
        last.black = frame;
      } else {
        rows.push({ moveNumber: frame.moveNumber, black: frame });
      }
    }
  }
  return rows;
}

function App() {
  const initialSample = SAMPLE_GAMES[0];
  const [rawPgn, setRawPgn] = useState<string>(initialSample.pgn);
  const [parsedGame, setParsedGame] = useState<ParsedPgnPositions>(() =>
    parsePgnPositions(initialSample.pgn),
  );
  const [gameTitle, setGameTitle] = useState<string>('Opera Game');
  const [currentPlyIndex, setCurrentPlyIndex] = useState<number>(0);
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [analysisSide, setAnalysisSide] = useState<AnalysisSide>('both');
  const [depth, setDepth] = useState<number>(DEFAULT_DEPTH);
  const [showBestMoveArrow, setShowBestMoveArrow] = useState<boolean>(true);
  const [showThreat, setShowThreat] = useState<boolean>(false);
  const [threatResult, setThreatResult] = useState<{ fen: string; moveUci: string } | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [fenCopied, setFenCopied] = useState<boolean>(false);
  const [mobileTab, setMobileTab] = useState<'board' | 'moves' | 'summary'>('board');

  const [summary, setSummary] = useState<GameReviewSummary | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const [engineStatus, setEngineStatus] = useState<'initializing' | 'ready' | 'error'>(
    'initializing',
  );
  const [engineError, setEngineError] = useState<string | null>(null);
  const [gameError, setGameError] = useState<string | null>(null);
  const [isImportOpen, setIsImportOpen] = useState<boolean>(false);

  const [isPracticeMode, setIsPracticeMode] = useState<boolean>(false);
  const [practiceIndex, setPracticeIndex] = useState<number>(0);
  const [practiceFeedback, setPracticeFeedback] = useState<PracticePromptState['feedback']>(null);
  const [practiceSolved, setPracticeSolved] = useState<boolean>(false);
  const [practiceSolvedFen, setPracticeSolvedFen] = useState<string | null>(null);
  const [practiceRevealed, setPracticeRevealed] = useState<boolean>(false);

  const [exploreMoves, setExploreMoves] = useState<
    Array<{ san: string; from: string; to: string; color: 'w' | 'b'; fen: string }>
  >([]);
  const [exploreEvalLines, setExploreEvalLines] = useState<EngineLine[]>([]);

  const workerRef = useRef<StockfishWorker | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const exploreReqIdRef = useRef<number>(0);
  const threatReqIdRef = useRef<number>(0);
  const copyTimeoutRef = useRef<number | null>(null);
  const preReviewContainerRef = useRef<HTMLDivElement | null>(null);
  const preReviewActiveRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const worker = new StockfishWorker();
    workerRef.current = worker;

    worker
      .init()
      .then(() => {
        if (cancelled) return;
        setEngineStatus('ready');
        setEngineError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : 'Failed to initialize Stockfish engine.';
        setEngineStatus('error');
        setEngineError(message);
      });

    return () => {
      cancelled = true;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      worker.terminate();
      if (workerRef.current === worker) {
        workerRef.current = null;
      }
    };
  }, []);

  const totalPlies = parsedGame.frames.length;

  const practiceMistakes = useMemo(() => {
    if (!summary) {
      return [];
    }
    return summary.plies.filter(
      (ply) =>
        (ply.classification === 'mistake' ||
          ply.classification === 'miss' ||
          ply.classification === 'blunder') &&
        (analysisSide === 'both' || ply.color === analysisSide),
    );
  }, [summary, analysisSide]);

  const effectivePracticeIndex =
    practiceMistakes.length > 0 ? Math.min(practiceIndex, practiceMistakes.length - 1) : 0;
  const activeMistake =
    isPracticeMode && practiceMistakes.length > 0
      ? practiceMistakes[effectivePracticeIndex]
      : null;

  const isExploring = !activeMistake && exploreMoves.length > 0;
  const activeExploreMove = isExploring ? exploreMoves[exploreMoves.length - 1] : null;

  const displayedPlyIndex = activeMistake ? activeMistake.ply : currentPlyIndex;
  const currentFrame =
    displayedPlyIndex > 0 ? parsedGame.frames[displayedPlyIndex - 1] ?? null : null;
  const currentPly =
    displayedPlyIndex > 0 && !isExploring
      ? (summary?.plies.find((p) => p.ply === displayedPlyIndex) ?? null)
      : null;

  const displayFen = activeMistake
    ? practiceSolved && practiceSolvedFen
      ? practiceSolvedFen
      : activeMistake.fenBefore
    : activeExploreMove
      ? activeExploreMove.fen
      : currentFrame
        ? currentFrame.fenAfter
        : parsedGame.initialFen;

  const currentPlyEvalLine: EngineLine | undefined = useMemo(() => {
    if (!currentPly) {
      return undefined;
    }
    if (currentPly.evalAfter[0]) {
      return currentPly.evalAfter[0];
    }
    try {
      const boardAfter = new Chess(currentPly.fenAfter);
      if (boardAfter.isCheckmate()) {
        return {
          pvIndex: 1,
          bestMoveUci: '',
          scoreCp: null,
          mateIn: currentPly.color === 'w' ? 1 : -1,
          depth: 0,
        };
      }
      if (boardAfter.isDraw()) {
        return {
          pvIndex: 1,
          bestMoveUci: '',
          scoreCp: 0,
          mateIn: null,
          depth: 0,
        };
      }
    } catch {
      // Ignore invalid FEN and fall back to undefined.
    }
    return undefined;
  }, [currentPly]);

  const engineLinesToShow: EngineLine[] = activeExploreMove
    ? exploreEvalLines
    : currentPly
      ? currentPly.evalBefore
      : displayedPlyIndex === 0
        ? (summary?.plies[0]?.evalBefore ?? [])
        : [];
  const pvBaseFen = currentPly ? currentPly.fenBefore : displayFen;

  const currentEvalLine: EngineLine | undefined = activeMistake
    ? activeMistake.evalBefore[0]
    : isExploring
      ? exploreEvalLines[0]
      : currentPly
        ? currentPlyEvalLine
        : displayedPlyIndex === 0
          ? summary?.plies[0]?.evalBefore[0]
          : undefined;

  const threatMoveUci =
    showThreat &&
    !isAnalyzing &&
    !activeMistake &&
    engineStatus === 'ready' &&
    threatResult?.fen === displayFen
      ? threatResult.moveUci
      : null;

  useEffect(() => {
    if (!showThreat || isAnalyzing || activeMistake || engineStatus !== 'ready') {
      threatReqIdRef.current += 1;
      return;
    }
    const worker = workerRef.current;
    if (!worker) {
      return;
    }
    const threatFen = buildThreatFen(displayFen);
    if (!threatFen) {
      threatReqIdRef.current += 1;
      return;
    }

    let cancelled = false;
    const reqId = ++threatReqIdRef.current;
    worker
      .evaluateFen(threatFen, Math.min(depth, 12))
      .then((lines) => {
        if (!cancelled && threatReqIdRef.current === reqId) {
          const bestUci = lines[0]?.bestMoveUci;
          setThreatResult(bestUci ? { fen: displayFen, moveUci: bestUci } : null);
        }
      })
      .catch(() => {
        // Ignore aborted or failed threat evaluations cleanly.
      });

    return () => {
      cancelled = true;
      threatReqIdRef.current += 1;
    };
  }, [showThreat, isAnalyzing, activeMistake, engineStatus, displayFen, depth]);

  const resetExplore = useCallback(() => {
    exploreReqIdRef.current += 1;
    setExploreMoves([]);
    setExploreEvalLines([]);
  }, []);

  const evaluateExploreFen = useCallback(
    (fen: string) => {
      const reqId = ++exploreReqIdRef.current;
      setExploreEvalLines([]);
      const worker = workerRef.current;
      if (!worker || engineStatus !== 'ready' || isAnalyzing) {
        return;
      }
      worker
        .evaluateFen(fen, Math.min(depth, 14))
        .then((lines) => {
          if (exploreReqIdRef.current === reqId) {
            setExploreEvalLines(lines);
          }
        })
        .catch(() => {
          // Ignore aborted or failed explore evaluations cleanly.
        });
    },
    [engineStatus, isAnalyzing, depth],
  );

  const resetPracticeAttempt = useCallback(() => {
    setPracticeFeedback(null);
    setPracticeSolved(false);
    setPracticeSolvedFen(null);
    setPracticeRevealed(false);
  }, []);

  const exitPractice = useCallback(() => {
    setIsPracticeMode(false);
    resetPracticeAttempt();
  }, [resetPracticeAttempt]);

  const goToPly = useCallback(
    (plyIndex: number) => {
      const clamped = Math.max(0, Math.min(totalPlies, plyIndex));
      if (clamped > 0 && clamped !== currentPlyIndex) {
        const targetPly = summary?.plies.find((p) => p.ply === clamped);
        const targetFrame = parsedGame.frames[clamped - 1];
        const san = targetPly?.moveSan ?? targetFrame?.moveSan;
        if (san) {
          playChessMoveSound({
            san,
            classification: targetPly?.classification,
            muted: isMuted,
          });
        }
      }
      resetExplore();
      if (isPracticeMode) {
        exitPractice();
      }
      setCurrentPlyIndex(clamped);
      setMobileTab('board');
    },
    [totalPlies, currentPlyIndex, summary, parsedGame.frames, isMuted, isPracticeMode, exitPractice, resetExplore],
  );

  const handleUndoExplore = useCallback(() => {
    if (exploreMoves.length === 0) {
      return;
    }
    const nextMoves = exploreMoves.slice(0, -1);
    setExploreMoves(nextMoves);
    if (nextMoves.length === 0) {
      exploreReqIdRef.current += 1;
      setExploreEvalLines([]);
    } else {
      evaluateExploreFen(nextMoves[nextMoves.length - 1].fen);
    }
  }, [exploreMoves, evaluateExploreFen]);

  const handleExploreDrop = useCallback(
    (sourceSquare: string, targetSquare: string): boolean => {
      if (isAnalyzing || activeMistake) {
        return false;
      }
      const played = tryPlayBoardMove(displayFen, sourceSquare, targetSquare);
      if (!played) {
        return false;
      }
      const { board, move } = played;
      const nextFen = board.fen();
      setExploreMoves((prev) => [
        ...prev,
        { san: move.san, from: move.from, to: move.to, color: move.color, fen: nextFen },
      ]);
      playChessMoveSound({ san: move.san, muted: isMuted });
      evaluateExploreFen(nextFen);
      return true;
    },
    [isAnalyzing, activeMistake, displayFen, isMuted, evaluateExploreFen],
  );

  const handleSelectPvMove = useCallback(
    (steps: PvStep[], moveIdx: number) => {
      if (isAnalyzing || activeMistake || moveIdx < 0 || moveIdx >= steps.length) {
        return;
      }
      const slice = steps.slice(0, moveIdx + 1);
      const lastStep = slice[slice.length - 1];
      setExploreMoves(
        slice.map(({ san, from, to, color, fen }) => ({
          san,
          from,
          to,
          color,
          fen,
        })),
      );
      playChessMoveSound({ san: lastStep.san, muted: isMuted });
      evaluateExploreFen(lastStep.fen);
    },
    [isAnalyzing, activeMistake, isMuted, evaluateExploreFen],
  );

  const handleCopyFen = useCallback(() => {
    if (!navigator.clipboard?.writeText) {
      return;
    }
    try {
      const result = navigator.clipboard.writeText(displayFen);
      Promise.resolve(result).catch(() => {});
      setFenCopied(true);
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
      copyTimeoutRef.current = window.setTimeout(() => {
        setFenCopied(false);
        copyTimeoutRef.current = null;
      }, 1800);
    } catch {
      // Ignore clipboard failures cleanly.
    }
  }, [displayFen]);

  const handleExportPgn = useCallback(() => {
    const pgnContent = buildAnnotatedPgn(rawPgn, summary?.plies ?? []);
    const blob = new Blob([pgnContent], { type: 'application/x-chess-pgn;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeTitle = (gameTitle || 'chess-game')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    link.href = url;
    link.download = `${safeTitle || 'chess-game'}.pgn`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }, [rawPgn, summary, gameTitle]);

  const handleSelectClassification = useCallback(
    (classification: MoveClassification, side?: 'w' | 'b') => {
      if (!summary || summary.plies.length === 0) {
        return;
      }
      let matches = summary.plies.filter(
        (ply) =>
          ply.classification === classification && (side === undefined || ply.color === side),
      );
      if (side === undefined && analysisSide !== 'both') {
        const sideMatches = matches.filter((ply) => ply.color === analysisSide);
        if (sideMatches.length > 0) {
          matches = sideMatches;
        }
      }
      if (matches.length === 0) {
        return;
      }
      const nextAfterCurrent = matches.find((ply) => ply.ply > currentPlyIndex);
      const target = nextAfterCurrent ?? matches[0];
      goToPly(target.ply);
    },
    [summary, analysisSide, currentPlyIndex, goToPly],
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isImportOpen || event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        if (isExploring) {
          handleUndoExplore();
        } else {
          goToPly(displayedPlyIndex - 1);
        }
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        goToPly(displayedPlyIndex + 1);
      } else if (event.key === 'Home') {
        event.preventDefault();
        goToPly(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        goToPly(totalPlies);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isImportOpen, displayedPlyIndex, totalPlies, goToPly, isExploring, handleUndoExplore]);

  useEffect(() => {
    if (!summary || summary.plies.length === 0) {
      scrollChildIntoContainer(preReviewContainerRef.current, preReviewActiveRef.current);
    }
  }, [currentPlyIndex, summary]);

  const handleLoadPgn = useCallback(
    (pgn: string, title?: string) => {
      try {
        const nextParsed = parsePgnPositions(pgn);
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;

        setRawPgn(pgn);
        setParsedGame(nextParsed);
        setGameTitle(title?.trim() || `${nextParsed.headers.White} vs ${nextParsed.headers.Black}`);
        setCurrentPlyIndex(0);
        setSummary(null);
        setIsAnalyzing(false);
        setProgress(null);
        setGameError(null);
        resetExplore();
        exitPractice();
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to parse PGN.';
        setGameError(message);
      }
    },
    [exitPractice, resetExplore],
  );

  const handleReviewGame = useCallback(async () => {
    const worker = workerRef.current;
    if (!worker) {
      setEngineStatus('error');
      setEngineError('Stockfish engine worker is unavailable.');
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    resetExplore();
    exitPractice();
    setGameError(null);
    setSummary(null);
    setIsAnalyzing(true);
    setProgress({ done: 0, total: totalPlies + 1 });

    try {
      try {
        await worker.init();
      } catch (initErr) {
        if (isAbortError(initErr) || controller.signal.aborted) {
          return;
        }
        const message =
          initErr instanceof Error
            ? initErr.message
            : 'Failed to initialize Stockfish engine.';
        setEngineStatus('error');
        setEngineError(message);
        return;
      }

      if (controller.signal.aborted || abortControllerRef.current !== controller) {
        return;
      }
      setEngineStatus('ready');
      setEngineError(null);

      const finalSummary = await analyzeGame(rawPgn, worker, {
        depth,
        signal: controller.signal,
        onProgress: (done, total, summarySoFar) => {
          if (controller.signal.aborted || abortControllerRef.current !== controller) {
            return;
          }
          setProgress({ done, total });
          if (summarySoFar) {
            setSummary(summarySoFar);
          }
        },
      });

      if (controller.signal.aborted || abortControllerRef.current !== controller) {
        return;
      }
      setSummary(finalSummary);
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted) {
        return;
      }
      const message = err instanceof Error ? err.message : 'Game analysis failed.';
      setGameError(message);
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setIsAnalyzing(false);
        setProgress(null);
      }
    }
  }, [rawPgn, depth, totalPlies, exitPractice, resetExplore]);

  const handleCancelAnalysis = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const handleSideChange = useCallback(
    (side: AnalysisSide) => {
      setAnalysisSide(side);
      if (side === 'w') {
        setOrientation('white');
      } else if (side === 'b') {
        setOrientation('black');
      }

      if (isPracticeMode && summary) {
        setPracticeIndex(0);
        resetPracticeAttempt();
        const filtered = summary.plies.filter(
          (ply) =>
            (ply.classification === 'mistake' ||
              ply.classification === 'miss' ||
              ply.classification === 'blunder') &&
            (side === 'both' || ply.color === side),
        );
        if (filtered.length > 0) {
          setCurrentPlyIndex(filtered[0].ply);
        }
      }
    },
    [isPracticeMode, summary, resetPracticeAttempt],
  );

  const handleTogglePractice = useCallback(() => {
    if (isPracticeMode) {
      exitPractice();
      return;
    }
    if (!summary || summary.plies.length === 0) {
      return;
    }
    setIsPracticeMode(true);
    setPracticeIndex(0);
    resetExplore();
    resetPracticeAttempt();
    if (practiceMistakes.length > 0) {
      setCurrentPlyIndex(practiceMistakes[0].ply);
    }
  }, [isPracticeMode, summary, practiceMistakes, exitPractice, resetPracticeAttempt, resetExplore]);

  const handlePracticeDrop = useCallback(
    (sourceSquare: string, targetSquare: string): boolean => {
      if (!activeMistake || practiceSolved) {
        return false;
      }
      const played = tryPlayBoardMove(activeMistake.fenBefore, sourceSquare, targetSquare);
      if (!played) {
        return false;
      }
      const { board, move } = played;
      const userUci = `${move.from}${move.to}${move.promotion ?? ''}`;
      const topLine = activeMistake.evalBefore[0];
      const secondLine = activeMistake.evalBefore[1];

      const matchesTop = Boolean(topLine && userUci === topLine.bestMoveUci);
      const matchesCloseSecond = Boolean(
        topLine &&
          secondLine &&
          userUci === secondLine.bestMoveUci &&
          expectedPointsForSide(topLine, activeMistake.color) -
            expectedPointsForSide(secondLine, activeMistake.color) <=
            2,
      );

      if (userUci !== activeMistake.moveUci && (matchesTop || matchesCloseSecond)) {
        const bestSan =
          formatUciToSan(activeMistake.fenBefore, topLine?.bestMoveUci) ?? move.san;
        playChessMoveSound({ san: move.san, muted: isMuted });
        playPracticeSound('correct', isMuted);
        setPracticeSolved(true);
        setPracticeSolvedFen(board.fen());
        setPracticeRevealed(true);
        setPracticeFeedback({
          type: 'correct',
          message: matchesTop
            ? `Great! You found the best move (${bestSan}).`
            : `Great! ${move.san} is a top move (engine #1: ${bestSan}).`,
        });
        return true;
      }

      playPracticeSound('retry', isMuted);
      setPracticeFeedback({
        type: 'retry',
        message: 'Not the best move — try again or click Show Best.',
      });
      return false;
    },
    [activeMistake, practiceSolved, isMuted],
  );

  const handleShowBest = useCallback(() => {
    if (!activeMistake) {
      return;
    }
    const bestMoveUci = activeMistake.evalBefore[0]?.bestMoveUci;
    const bestSan = formatUciToSan(activeMistake.fenBefore, bestMoveUci) ?? bestMoveUci;
    setPracticeRevealed(true);
    setPracticeFeedback({
      type: 'hint',
      message: bestMoveUci
        ? `Best move: ${bestSan} (${bestMoveUci}).`
        : 'No engine recommendation available.',
    });
  }, [activeMistake]);

  const handleNextMistake = useCallback(() => {
    if (practiceMistakes.length <= 1) {
      return;
    }
    const nextIdx = (effectivePracticeIndex + 1) % practiceMistakes.length;
    setPracticeIndex(nextIdx);
    resetPracticeAttempt();
    setCurrentPlyIndex(practiceMistakes[nextIdx].ply);
  }, [practiceMistakes, effectivePracticeIndex, resetPracticeAttempt]);

  const practicePrompt: PracticePromptState | null = activeMistake
    ? {
        promptText: `Mistake ${effectivePracticeIndex + 1} of ${practiceMistakes.length} — ${
          activeMistake.color === 'w' ? 'White' : 'Black'
        } to move (Move ${activeMistake.moveNumber}${
          activeMistake.color === 'w' ? '.' : '...'
        }). Find the best move!`,
        feedback: practiceFeedback,
      }
    : null;

  const hasAnalyzedPlies = Boolean(summary && summary.plies.length > 0);
  const preReviewRows = useMemo(
    () => groupFramesIntoRows(parsedGame.frames),
    [parsedGame.frames],
  );

  const bestMoveUciForCommentary = currentPly?.evalBefore[0]?.bestMoveUci;
  const bestMoveSanForCommentary =
    currentPly && bestMoveUciForCommentary && bestMoveUciForCommentary !== currentPly.moveUci
      ? formatUciToSan(currentPly.fenBefore, bestMoveUciForCommentary)
      : null;

  const progressPercent = progress
    ? Math.min(100, Math.round((progress.done / Math.max(1, progress.total)) * 100))
    : 0;

  return (
    <div className="min-h-screen bg-[#1f1e1c] text-[#f0ece6]">
      {/* Header Bar */}
      <header className="safe-top sticky top-0 z-30 border-b border-[#312e2b] bg-[#262421]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-3 py-2 sm:gap-3 sm:px-4 sm:py-2.5">
          {/* Branding + Game Title */}
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#81b64c] text-[#1f1e1c] shadow">
                <Crown className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="leading-tight">
                <h1 className="text-sm font-bold tracking-tight text-[#f0ece6]">
                  Chess Analyzer
                </h1>
                <p
                  className="max-w-[200px] truncate text-[11px] text-[#bab5ad]"
                  title={gameTitle}
                >
                  {gameTitle}
                </p>
              </div>
            </div>
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsImportOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#3c3834] bg-[#312e2b] px-3 py-1.5 text-xs font-semibold text-[#f0ece6] transition-colors hover:bg-[#3d3935]"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Import Game
            </button>

            {/* Analyze Side Segmented Selector */}
            <div
              role="group"
              aria-label="Analyze Side"
              className="inline-flex overflow-hidden rounded-md border border-[#3c3834] bg-[#1f1e1c] p-0.5"
            >
              {SIDE_OPTIONS.map((option) => {
                const active = analysisSide === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSideChange(option.value)}
                    className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[#81b64c] text-[#1f1e1c]'
                        : 'text-[#bab5ad] hover:bg-[#312e2b] hover:text-[#f0ece6]'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            {/* Depth Selector */}
            <label className="inline-flex items-center gap-1.5 rounded-md border border-[#3c3834] bg-[#1f1e1c] px-2.5 py-1 text-xs text-[#bab5ad]">
              <span className="font-medium">Depth</span>
              <select
                aria-label="Depth"
                value={depth}
                onChange={(e) => setDepth(Number(e.target.value))}
                disabled={isAnalyzing}
                className="bg-transparent font-semibold text-[#f0ece6] focus:outline-none disabled:opacity-50"
              >
                {DEPTH_OPTIONS.map((d) => (
                  <option key={d} value={d} className="bg-[#262421] text-[#f0ece6]">
                    {d}
                  </option>
                ))}
              </select>
            </label>

            {/* Review Game / Cancel */}
            {isAnalyzing ? (
              <button
                type="button"
                onClick={handleCancelAnalysis}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#ca3431] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#de3e3b]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Cancel
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  void handleReviewGame();
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#81b64c] px-3.5 py-1.5 text-xs font-bold text-[#1f1e1c] shadow transition-colors hover:bg-[#95c95f]"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                Review Game
              </button>
            )}

            {/* Practice Mistakes Toggle */}
            <button
              type="button"
              aria-pressed={isPracticeMode}
              disabled={!hasAnalyzedPlies || isAnalyzing}
              title={
                hasAnalyzedPlies
                  ? 'Drill your mistakes, misses, and blunders'
                  : 'Review the game first to practice mistakes'
              }
              onClick={handleTogglePractice}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                isPracticeMode
                  ? 'border-[#e6912c] bg-[#e6912c]/20 text-[#f6b15c]'
                  : 'border-[#3c3834] bg-[#312e2b] text-[#f0ece6] hover:bg-[#3d3935]'
              }`}
            >
              <Target className="h-3.5 w-3.5" aria-hidden="true" />
              Practice Mistakes
            </button>

            {/* Mute / Unmute Toggle */}
            <button
              type="button"
              aria-label={isMuted ? 'Unmute sounds' : 'Mute sounds'}
              aria-pressed={isMuted}
              title={isMuted ? 'Unmute sounds' : 'Mute sounds'}
              onClick={() => setIsMuted((prev) => !prev)}
              className="inline-flex items-center justify-center rounded-md border border-[#3c3834] bg-[#312e2b] p-1.5 text-[#f0ece6] transition-colors hover:bg-[#3d3935]"
            >
              {isMuted ? (
                <VolumeX className="h-4 w-4 text-[#bab5ad]" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4 text-[#81b64c]" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex max-w-[1440px] flex-col gap-3 p-3 pb-24 sm:p-4 lg:pb-4">
        {/* Engine Status Banner */}
        {engineStatus === 'error' && engineError ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-lg border border-[#ca3431]/60 bg-[#ca3431]/15 px-3.5 py-2 text-xs text-[#ffb0a8]"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#ff7769]" aria-hidden="true" />
              <span>Engine unavailable: {engineError}</span>
            </div>
          </div>
        ) : null}

        {/* Game / Analysis Error Banner */}
        {gameError ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-lg border border-[#e6912c]/60 bg-[#e6912c]/15 px-3.5 py-2 text-xs text-[#f6b15c]"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{gameError}</span>
            </div>
            <button
              type="button"
              onClick={() => setGameError(null)}
              aria-label="Dismiss error"
              className="rounded p-0.5 hover:bg-[#e6912c]/20"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        {/* Live Progress Bar */}
        {isAnalyzing && progress ? (
          <div className="rounded-lg border border-[#312e2b] bg-[#262421] px-3.5 py-2.5">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 font-medium text-[#f0ece6]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#81b64c]" aria-hidden="true" />
                Analyzing position {progress.done} of {progress.total}...
              </span>
              <span className="font-mono text-[#bab5ad]">{progressPercent}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#1f1e1c]">
              <div
                className="h-full rounded-full bg-[#81b64c] transition-all duration-200 ease-out"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        ) : null}

        {/* Practice Mode Empty State */}
        {isPracticeMode && practiceMistakes.length === 0 ? (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-[#81b64c]/50 bg-[#2b3025] px-4 py-2.5 text-xs text-[#d7ebb8]">
            <span>
              No mistakes, misses, or blunders found for {SIDE_LABELS[analysisSide]}.
            </span>
            <button
              type="button"
              onClick={exitPractice}
              className="rounded bg-[#312e2b] px-2.5 py-1 font-semibold text-[#f0ece6] hover:bg-[#3d3935]"
            >
              Exit Practice
            </button>
          </div>
        ) : null}

        {/* 3-Column Chess.com-style Workspace */}
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[272px_minmax(0,1fr)_380px]">
          {/* Left Column: Game Info + SummaryPanel */}
          <aside
            className={`order-2 flex-col gap-3 lg:col-span-2 lg:flex xl:order-1 xl:col-span-1 ${
              mobileTab === 'summary' ? 'flex' : 'hidden'
            }`}
          >
            <div className="rounded-lg border border-[#312e2b] bg-[#262421] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[#9b958d]">
                  Loaded Game
                </span>
                <span className="rounded bg-[#312e2b] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#f0ece6]">
                  {parsedGame.headers.Result}
                </span>
              </div>
              <div className="mt-2 flex flex-col gap-1">
                <div
                  data-testid="loaded-player-white"
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-xs border border-[#56524c] bg-[#f0ece6]"
                      aria-hidden="true"
                    />
                    <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-[#bab5ad]">
                      White
                    </span>
                    <span className="truncate font-semibold text-[#f0ece6]">
                      {parsedGame.headers.White}
                    </span>
                  </div>
                  {parsedGame.headers.WhiteElo ? (
                    <span className="shrink-0 font-mono text-[11px] text-[#bab5ad]">
                      {parsedGame.headers.WhiteElo}
                    </span>
                  ) : null}
                </div>
                <div
                  data-testid="loaded-player-black"
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-xs border border-[#56524c] bg-[#1f1e1c]"
                      aria-hidden="true"
                    />
                    <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-[#bab5ad]">
                      Black
                    </span>
                    <span className="truncate font-semibold text-[#f0ece6]">
                      {parsedGame.headers.Black}
                    </span>
                  </div>
                  {parsedGame.headers.BlackElo ? (
                    <span className="shrink-0 font-mono text-[11px] text-[#bab5ad]">
                      {parsedGame.headers.BlackElo}
                    </span>
                  ) : null}
                </div>
              </div>
              {(() => {
                const wElo = parseNumericElo(parsedGame.headers.WhiteElo);
                const bElo = parseNumericElo(parsedGame.headers.BlackElo);
                if (wElo === null || bElo === null) {
                  return null;
                }
                const diff = wElo - bElo;
                const diffLabel =
                  diff === 0 ? 'Even (0)' : diff > 0 ? `White +${diff}` : `Black +${Math.abs(diff)}`;
                return (
                  <div
                    data-testid="loaded-relative-elo"
                    className="mt-1.5 flex items-center justify-between rounded bg-[#1f1e1c] px-2 py-1 text-[11px] text-[#bab5ad]"
                  >
                    <span>Rating Gap</span>
                    <span className="font-semibold tabular-nums text-[#f0ece6]">{diffLabel}</span>
                  </div>
                );
              })()}
              {parsedGame.headers.Opening ? (
                <div className="mt-1.5 truncate text-[11px] text-[#a88865]">
                  {parsedGame.headers.Opening}
                </div>
              ) : null}
              <div className="mt-2.5 flex items-center gap-1.5 border-t border-[#312e2b] pt-2">
                <button
                  type="button"
                  data-testid="copy-fen-btn"
                  onClick={handleCopyFen}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-[#312e2b] px-2 py-1 text-[11px] font-semibold text-[#e2ded7] transition-colors hover:bg-[#3d3935]"
                >
                  {fenCopied ? (
                    <>
                      <Check className="h-3 w-3 text-[#81b64c]" aria-hidden="true" />
                      Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" aria-hidden="true" />
                      Copy FEN
                    </>
                  )}
                </button>
                <button
                  type="button"
                  data-testid="export-pgn-btn"
                  onClick={handleExportPgn}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-[#312e2b] px-2 py-1 text-[11px] font-semibold text-[#e2ded7] transition-colors hover:bg-[#3d3935]"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  Export PGN
                </button>
              </div>
            </div>

            <SummaryPanel
              summary={summary}
              analysisSide={analysisSide}
              onSelectClassification={handleSelectClassification}
            />
          </aside>

          {/* Center Column: EvalBar + ChessBoardPanel + Practice Controls */}
          <section
            className={`order-1 flex-col items-center gap-3 lg:flex xl:order-2 ${
              mobileTab === 'board' ? 'flex' : 'hidden'
            }`}
          >
            <div className="w-full max-w-[600px]">
              <ChessBoardPanel
                evalBar={<EvalBar evalLine={currentEvalLine} orientation={orientation} />}
                fen={displayFen}
                orientation={orientation}
                players={{
                  whiteName: parsedGame.headers.White,
                  blackName: parsedGame.headers.Black,
                  whiteElo: parsedGame.headers.WhiteElo,
                  blackElo: parsedGame.headers.BlackElo,
                }}
                currentPly={currentPly}
                highlightMove={
                  activeExploreMove
                    ? { from: activeExploreMove.from, to: activeExploreMove.to }
                    : undefined
                }
                bestMoveUciOverride={
                  isExploring ? (exploreEvalLines[0]?.bestMoveUci ?? null) : undefined
                }
                threatMoveUci={threatMoveUci}
                showBestMoveArrow={showBestMoveArrow}
                showHintArrow={practiceRevealed && !practiceSolved}
                practicePrompt={practicePrompt}
                onPieceDrop={
                  activeMistake
                    ? !practiceSolved
                      ? handlePracticeDrop
                      : undefined
                    : !isAnalyzing
                      ? handleExploreDrop
                      : undefined
                }
                onFlip={() =>
                  setOrientation((prev) => (prev === 'white' ? 'black' : 'white'))
                }
                onFirst={() => goToPly(0)}
                onPrev={() => (isExploring ? handleUndoExplore() : goToPly(displayedPlyIndex - 1))}
                onNext={() => goToPly(displayedPlyIndex + 1)}
                onLast={() => goToPly(totalPlies)}
                canPrev={isExploring || displayedPlyIndex > 0}
                canNext={displayedPlyIndex < totalPlies}
              />
            </div>

            {isExploring ? (
              <div
                data-testid="explore-banner"
                className="flex w-full max-w-[600px] flex-wrap items-center justify-between gap-2 rounded-lg border border-[#5c8bb0]/50 bg-[#262421] px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1 truncate text-[#d6d2cb]">
                  <span className="mr-1.5 font-semibold text-[#8bb8db]">Exploring line:</span>
                  <span className="font-mono">{exploreMoves.map((m) => m.san).join(' ')}</span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleUndoExplore}
                    className="rounded bg-[#312e2b] px-2.5 py-1 font-semibold text-[#f0ece6] transition-colors hover:bg-[#3d3935]"
                  >
                    Undo Move
                  </button>
                  <button
                    type="button"
                    onClick={resetExplore}
                    className="rounded bg-[#5c8bb0]/20 px-2.5 py-1 font-semibold text-[#8bb8db] transition-colors hover:bg-[#5c8bb0]/30"
                  >
                    Back to Game
                  </button>
                </div>
              </div>
            ) : null}

            {activeMistake ? (
              <div className="flex w-full max-w-[600px] flex-wrap items-center justify-between gap-2 rounded-lg border border-[#3c3834] bg-[#262421] px-3 py-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleShowBest}
                    className="inline-flex items-center gap-1.5 rounded bg-[#5c8bb0]/20 px-3 py-1.5 text-xs font-semibold text-[#8bb8db] transition-colors hover:bg-[#5c8bb0]/30"
                  >
                    <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                    Show Best
                  </button>
                  <button
                    type="button"
                    onClick={handleNextMistake}
                    disabled={practiceMistakes.length <= 1}
                    className="inline-flex items-center gap-1.5 rounded bg-[#312e2b] px-3 py-1.5 text-xs font-semibold text-[#f0ece6] transition-colors hover:bg-[#3d3935] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                    Next Mistake
                  </button>
                </div>
                <button
                  type="button"
                  onClick={exitPractice}
                  className="rounded bg-[#312e2b] px-3 py-1.5 text-xs font-semibold text-[#bab5ad] transition-colors hover:bg-[#3d3935] hover:text-[#f0ece6]"
                >
                  Exit Practice
                </button>
              </div>
            ) : null}
          </section>

          {/* Right Column: Commentary Card + EvalGraph + MoveList */}
          <aside
            className={`order-3 flex-col gap-3 lg:flex ${
              mobileTab === 'moves' ? 'flex' : 'hidden'
            }`}
          >
            {/* Selected Move Commentary Card */}
            <div
              data-testid="move-commentary"
              className="rounded-lg border border-[#312e2b] bg-[#262421] p-3"
            >
              {activeMistake && !practiceSolved && !practiceRevealed ? (
                <div className="flex flex-col gap-1">
                  <div className="text-xs font-semibold text-[#f6b15c]">
                    Practice Mistakes Active
                  </div>
                  <p className="text-xs text-[#bab5ad]">
                    Solve or click Show Best to reveal the engine commentary for this move.
                  </p>
                </div>
              ) : isExploring && activeExploreMove ? (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#8bb8db]">
                      Custom Variation ({activeExploreMove.color === 'w' ? 'White' : 'Black'}:{' '}
                      <span className="font-mono text-[#f0ece6]">{activeExploreMove.san}</span>)
                    </span>
                    {exploreEvalLines[0] ? (
                      <span className="shrink-0 rounded bg-[#1f1e1c] px-2 py-0.5 font-mono text-xs font-bold text-[#f0ece6]">
                        {formatEvalScore(exploreEvalLines[0])}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-[#bab5ad]">
                    Move any legal White or Black piece to test variations, or click Back to Game.
                  </p>
                </div>
              ) : currentPly ? (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1.5 text-xs font-extrabold ${getClassificationBadgeTextColor(currentPly.classification)}`}
                        style={{
                          backgroundColor: CLASSIFICATION_META[currentPly.classification].color,
                        }}
                      >
                        {CLASSIFICATION_META[currentPly.classification].symbol}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-[#f0ece6]">
                          {currentPly.moveNumber}
                          {currentPly.color === 'w' ? '.' : '...'} {currentPly.moveSan}{' '}
                          <span
                            className="font-semibold"
                            style={{
                              color: CLASSIFICATION_META[currentPly.classification].color,
                            }}
                          >
                            {CLASSIFICATION_META[currentPly.classification].label}
                          </span>
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 rounded bg-[#1f1e1c] px-2 py-0.5 font-mono text-xs font-bold text-[#f0ece6]">
                      {formatEvalScore(currentPlyEvalLine)}
                    </span>
                  </div>

                  <p className="text-xs text-[#d6d2cb]">
                    {CLASSIFICATION_META[currentPly.classification].description}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#312e2b] pt-2 text-[11px] text-[#bab5ad]">
                    <span>
                      Accuracy:{' '}
                      <strong className="text-[#f0ece6]">
                        {currentPly.accuracy.toFixed(1)}%
                      </strong>
                    </span>
                    {bestMoveSanForCommentary ? (
                      <span>
                        Best move:{' '}
                        <strong className="font-mono text-[#96bc4b]">
                          {bestMoveSanForCommentary}
                        </strong>
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : currentFrame ? (
                <div className="flex flex-col gap-1">
                  <div className="text-sm font-semibold text-[#f0ece6]">
                    {currentFrame.moveNumber}
                    {currentFrame.color === 'w' ? '.' : '...'} {currentFrame.moveSan}
                  </div>
                  <p className="text-xs text-[#bab5ad]">
                    Click Review Game to classify this move and see engine evaluation.
                  </p>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs text-[#bab5ad]">
                    Starting position — click Review Game to analyze all {totalPlies} moves.
                  </div>
                  {currentEvalLine ? (
                    <span className="shrink-0 rounded bg-[#1f1e1c] px-2 py-0.5 font-mono text-xs font-bold text-[#f0ece6]">
                      {formatEvalScore(currentEvalLine)}
                    </span>
                  ) : null}
                </div>
              )}

              {!activeMistake && engineLinesToShow.length > 0 ? (
                <div
                  data-testid="engine-lines"
                  className="mt-2.5 flex flex-col gap-1.5 border-t border-[#312e2b] pt-2"
                >
                  {engineLinesToShow.slice(0, 2).map((engineLine, lineIdx) => {
                    const rawMoves =
                      engineLine.pvMoves && engineLine.pvMoves.length > 0
                        ? engineLine.pvMoves
                        : engineLine.bestMoveUci
                          ? [engineLine.bestMoveUci]
                          : [];
                    const steps = formatPvVariation(pvBaseFen, rawMoves);
                    if (steps.length === 0) {
                      return null;
                    }
                    return (
                      <div
                        key={`${engineLine.pvIndex}-${lineIdx}`}
                        className="flex flex-wrap items-center gap-1 text-[11px]"
                      >
                        <span className="shrink-0 rounded bg-[#1f1e1c] px-1.5 py-0.5 font-mono font-bold text-[#f0ece6]">
                          {formatEvalScore(engineLine)}
                        </span>
                        {steps.map((step, stepIdx) => (
                          <button
                            key={`${step.from}${step.to}-${stepIdx}`}
                            type="button"
                            onClick={() => handleSelectPvMove(steps, stepIdx)}
                            className="rounded px-1 py-0.5 font-mono text-[#d6d2cb] transition-colors hover:bg-[#3c3834] hover:text-[#f0ece6]"
                          >
                            {step.label}
                          </button>
                        ))}
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>

            {hasAnalyzedPlies && summary ? (
              <KeyMomentsStrip
                plies={summary.plies}
                currentPlyIndex={displayedPlyIndex}
                analysisSide={analysisSide}
                onSelectPly={goToPly}
              />
            ) : null}

            {/* Evaluation Graph */}
            <Suspense
              fallback={
                <div
                  aria-label="Loading evaluation graph"
                  className="h-28 w-full rounded-md border border-[#312e2b] bg-[#1f1e1c]"
                />
              }
            >
              <EvalGraph
                plies={summary?.plies ?? []}
                currentPlyIndex={displayedPlyIndex}
                onSelectPly={goToPly}
              />
            </Suspense>

            {/* Move List Header + Best-Move & Threat Arrow Toggles */}
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#bab5ad]">
                Moves ({totalPlies})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={showThreat}
                  onClick={() => setShowThreat((prev) => !prev)}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                    showThreat
                      ? 'bg-[#3c2322] text-[#ffb0a8]'
                      : 'bg-[#262421] text-[#9b958d] hover:text-[#f0ece6]'
                  }`}
                >
                  <Swords className="h-3 w-3" aria-hidden="true" />
                  Show Threat
                </button>
                <button
                  type="button"
                  aria-pressed={showBestMoveArrow}
                  onClick={() => setShowBestMoveArrow((prev) => !prev)}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                    showBestMoveArrow
                      ? 'bg-[#2b3025] text-[#b6dc6b]'
                      : 'bg-[#262421] text-[#9b958d] hover:text-[#f0ece6]'
                  }`}
                >
                  <Eye className="h-3 w-3" aria-hidden="true" />
                  Best Arrow
                </button>
              </div>
            </div>

            {/* Move List (classified once review starts/finishes, interactive raw list pre-review) */}
            {hasAnalyzedPlies && summary ? (
              <MoveList
                plies={summary.plies}
                currentPlyIndex={displayedPlyIndex}
                onSelectPly={goToPly}
                maskedPlyIndex={
                  activeMistake && !practiceSolved && !practiceRevealed
                    ? activeMistake.ply
                    : null
                }
              />
            ) : (
              <div
                ref={preReviewContainerRef}
                data-testid="pre-review-move-list"
                className="max-h-80 overflow-y-auto rounded-lg border border-[#312e2b] bg-[#262421] p-1.5"
              >
                <table className="w-full border-collapse">
                  <tbody>
                    {preReviewRows.map((row) => {
                      const renderFrame = (frame?: ParsedMoveFrame) => {
                        if (!frame) {
                          return <span className="text-[#6d6861]">…</span>;
                        }
                        const isActive = displayedPlyIndex === frame.ply;
                        return (
                          <button
                            ref={isActive ? preReviewActiveRef : undefined}
                            type="button"
                            onClick={() => goToPly(frame.ply)}
                            aria-current={isActive ? 'step' : undefined}
                            className={`flex w-full items-center rounded px-2 py-1 text-left font-mono text-xs font-medium transition-colors ${
                              isActive
                                ? 'bg-[#3c3834] text-[#f0ece6] ring-1 ring-[#81b64c]'
                                : 'text-[#e2ded7] hover:bg-[#312e2b]'
                            }`}
                          >
                            {frame.moveSan}
                          </button>
                        );
                      };

                      return (
                        <tr
                          key={`${row.moveNumber}-${row.white?.ply ?? 'none'}-${row.black?.ply ?? 'none'}`}
                        >
                          <td className="w-9 select-none px-1.5 py-0.5 text-right font-mono text-[11px] text-[#9b958d]">
                            {row.moveNumber}.
                          </td>
                          <td className="w-[45%] px-0.5 py-0.5">{renderFrame(row.white)}</td>
                          <td className="w-[45%] px-0.5 py-0.5">{renderFrame(row.black)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </aside>
        </div>
      </main>

      {isImportOpen ? (
        <Suspense fallback={null}>
          <ImportModal
            isOpen={isImportOpen}
            onClose={() => setIsImportOpen(false)}
            onLoadPgn={handleLoadPgn}
          />
        </Suspense>
      ) : null}

      {/* Mobile Bottom Navigation */}
      <nav
        data-testid="mobile-bottom-nav"
        aria-label="Mobile sections"
        className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-[#312e2b] bg-[#262421]/95 backdrop-blur lg:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-3 gap-1 px-2 py-1.5">
          <button
            type="button"
            aria-pressed={mobileTab === 'board'}
            onClick={() => setMobileTab('board')}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-md text-xs font-semibold transition-colors ${
              mobileTab === 'board'
                ? 'bg-[#81b64c] text-[#1f1e1c]'
                : 'text-[#bab5ad] hover:bg-[#312e2b] hover:text-[#f0ece6]'
            }`}
          >
            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            Board
          </button>
          <button
            type="button"
            aria-pressed={mobileTab === 'moves'}
            onClick={() => setMobileTab('moves')}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-md text-xs font-semibold transition-colors ${
              mobileTab === 'moves'
                ? 'bg-[#81b64c] text-[#1f1e1c]'
                : 'text-[#bab5ad] hover:bg-[#312e2b] hover:text-[#f0ece6]'
            }`}
          >
            <ListOrdered className="h-4 w-4" aria-hidden="true" />
            Moves
          </button>
          <button
            type="button"
            aria-pressed={mobileTab === 'summary'}
            onClick={() => setMobileTab('summary')}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-md text-xs font-semibold transition-colors ${
              mobileTab === 'summary'
                ? 'bg-[#81b64c] text-[#1f1e1c]'
                : 'text-[#bab5ad] hover:bg-[#312e2b] hover:text-[#f0ece6]'
            }`}
          >
            <Award className="h-4 w-4" aria-hidden="true" />
            Summary
          </button>
        </div>
      </nav>
    </div>
  );
}

export default App;
