import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as gameImport from '../api/gameImport';
import {
  CLASSIFICATION_META,
  CLASSIFICATION_ORDER,
  type EngineLine,
  type GameReviewSummary,
  type MoveClassification,
  type PlyAnalysis,
} from '../types/chess';
import { ImportModal } from './ImportModal';
import { MoveList } from './MoveList';
import { SummaryPanel } from './SummaryPanel';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function createZeroCounts(): Record<MoveClassification, number> {
  const counts = {} as Record<MoveClassification, number>;
  for (const key of CLASSIFICATION_ORDER) {
    counts[key] = 0;
  }
  return counts;
}

function makeEvalLine(overrides: Partial<EngineLine> = {}): EngineLine {
  return {
    pvIndex: 1,
    bestMoveUci: 'e2e4',
    scoreCp: 20,
    mateIn: null,
    depth: 14,
    ...overrides,
  };
}

function makePly(overrides: Partial<PlyAnalysis> = {}): PlyAnalysis {
  return {
    ply: 1,
    moveNumber: 1,
    moveSan: 'e4',
    moveUci: 'e2e4',
    from: 'e2',
    to: 'e4',
    color: 'w',
    fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    evalBefore: [makeEvalLine()],
    evalAfter: [makeEvalLine()],
    winProbBefore: 52,
    winProbAfter: 52,
    whiteWinProbAfter: 52,
    accuracy: 98,
    classification: 'best',
    ...overrides,
  };
}

function makeSummary(overrides: Partial<GameReviewSummary> = {}): GameReviewSummary {
  const whiteCounts = createZeroCounts();
  whiteCounts.brilliant = 1;
  whiteCounts.best = 5;

  const blackCounts = createZeroCounts();
  blackCounts.best = 4;
  blackCounts.blunder = 1;

  return {
    whiteName: 'Paul Morphy',
    blackName: 'Duke Karl',
    whiteElo: '2450',
    blackElo: '1900',
    result: '1-0',
    openingName: 'Philidor Defense',
    whiteAccuracy: 94.6,
    blackAccuracy: 76.2,
    whiteCounts,
    blackCounts,
    plies: [],
    ...overrides,
  };
}

describe('SummaryPanel', () => {
  it('shows the pre-review prompt when summary is null', () => {
    render(<SummaryPanel summary={null} analysisSide="both" />);
    expect(
      screen.getByText('Click Review Game to compute accuracy and move breakdown.'),
    ).toBeInTheDocument();
  });

  it('renders player names, Elos, accuracy percentages, opening name, and highlights analysisSide', () => {
    const summary = makeSummary();
    const { rerender } = render(<SummaryPanel summary={summary} analysisSide="w" />);

    expect(screen.getByText(/Paul Morphy/)).toBeInTheDocument();
    expect(screen.getByTestId('summary-player-white')).toHaveTextContent(/2450/);
    expect(screen.getByText(/Duke Karl/)).toBeInTheDocument();
    expect(screen.getByTestId('summary-player-black')).toHaveTextContent(/1900/);
    expect(screen.getByText('94.6%')).toBeInTheDocument();
    expect(screen.getByText('76.2%')).toBeInTheDocument();
    expect(screen.getByText('Philidor Defense')).toBeInTheDocument();

    expect(screen.getByTestId('accuracy-card-white')).toHaveAttribute('data-highlighted', 'true');
    expect(screen.getByTestId('accuracy-card-black')).toHaveAttribute('data-highlighted', 'false');

    rerender(<SummaryPanel summary={summary} analysisSide="b" />);
    expect(screen.getByTestId('accuracy-card-white')).toHaveAttribute('data-highlighted', 'false');
    expect(screen.getByTestId('accuracy-card-black')).toHaveAttribute('data-highlighted', 'true');

    rerender(<SummaryPanel summary={summary} analysisSide="both" />);
    expect(screen.getByTestId('accuracy-card-white')).toHaveAttribute('data-highlighted', 'true');
    expect(screen.getByTestId('accuracy-card-black')).toHaveAttribute('data-highlighted', 'true');
  });

  it('explicitly labels White vs Black players and displays relative match Elo', () => {
    const summary = makeSummary({
      whiteName: 'Paul Morphy',
      blackName: 'Duke Karl',
      whiteElo: '2450',
      blackElo: '1900',
      whiteAccuracy: 94.6,
      blackAccuracy: 76.2,
    });

    const { rerender } = render(<SummaryPanel summary={summary} analysisSide="both" />);

    expect(screen.getByTestId('summary-player-white')).toHaveTextContent(/White/i);
    expect(screen.getByTestId('summary-player-white')).toHaveTextContent(/Paul Morphy/);
    expect(screen.getByTestId('summary-player-black')).toHaveTextContent(/Black/i);
    expect(screen.getByTestId('summary-player-black')).toHaveTextContent(/Duke Karl/);

    const whiteMatchElo = screen.getByTestId('match-elo-white');
    const blackMatchElo = screen.getByTestId('match-elo-black');
    const relativeMatchElo = screen.getByTestId('relative-match-elo');
    expect(whiteMatchElo).toHaveTextContent(/\d{3,4}/);
    expect(blackMatchElo).toHaveTextContent(/\d{3,4}/);
    expect(relativeMatchElo).toHaveTextContent(/Relative Match Elo/i);
    expect(relativeMatchElo).toHaveTextContent(/White \+\d+/i);
    expect(relativeMatchElo).toHaveTextContent(/Pre-game:\s*White \+550/i);

    rerender(
      <SummaryPanel
        summary={makeSummary({
          whiteElo: undefined,
          blackElo: undefined,
          whiteAccuracy: 80,
          blackAccuracy: 92,
        })}
        analysisSide="both"
      />,
    );
    expect(screen.getByTestId('relative-match-elo')).toHaveTextContent(/Black \+\d+/i);
  });

  it('shows only non-zero classification rows by default and toggles all 12 rows with Show all 12', () => {
    const summary = makeSummary();
    render(<SummaryPanel summary={summary} analysisSide="both" />);

    expect(screen.getByText('Brilliant')).toBeInTheDocument();
    expect(screen.getByText('Best')).toBeInTheDocument();
    expect(screen.getByText('Blunder')).toBeInTheDocument();
    expect(screen.queryByText('Inaccuracy')).not.toBeInTheDocument();
    expect(screen.queryByText('Tricky')).not.toBeInTheDocument();

    const toggleButton = screen.getByRole('button', { name: /show all 12/i });
    expect(toggleButton).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(toggleButton);

    for (const cls of CLASSIFICATION_ORDER) {
      expect(screen.getByText(CLASSIFICATION_META[cls].label)).toBeInTheDocument();
    }
    const inaccuracySymbol = screen.getByText(CLASSIFICATION_META.inaccuracy.symbol);
    expect(inaccuracySymbol).toHaveClass('text-[#1f1e1c]');
    expect(screen.getByRole('button', { name: /hide empty/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('invokes onSelectClassification when clicking a classification count or row', () => {
    const summary = makeSummary();
    const onSelectClassification = vi.fn();
    render(
      <SummaryPanel
        summary={summary}
        analysisSide="both"
        onSelectClassification={onSelectClassification}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /jump to white brilliant/i }));
    expect(onSelectClassification).toHaveBeenCalledWith('brilliant', 'w');

    fireEvent.click(screen.getByRole('button', { name: /jump to black blunder/i }));
    expect(onSelectClassification).toHaveBeenCalledWith('blunder', 'b');

    fireEvent.click(screen.getByRole('button', { name: /jump to any best/i }));
    expect(onSelectClassification).toHaveBeenCalledWith('best');
  });
});

describe('MoveList', () => {
  it('renders a 2-column move table with move numbers, SAN moves, colored classification pills, and invokes onSelectPly', () => {
    const plies: PlyAnalysis[] = [
      makePly({ ply: 1, moveNumber: 1, moveSan: 'e4', color: 'w', classification: 'book' }),
      makePly({ ply: 2, moveNumber: 1, moveSan: 'e5', color: 'b', classification: 'inaccuracy' }),
      makePly({ ply: 3, moveNumber: 2, moveSan: 'Qh5', color: 'w', classification: 'blunder' }),
    ];

    const onSelectPly = vi.fn();
    render(
      <MoveList
        plies={plies}
        currentPlyIndex={2}
        onSelectPly={onSelectPly}
      />,
    );

    expect(screen.getByText('1.')).toBeInTheDocument();
    expect(screen.getByText('2.')).toBeInTheDocument();
    expect(screen.getByText('e4')).toBeInTheDocument();
    expect(screen.getByText('e5')).toBeInTheDocument();
    expect(screen.getByText('Qh5')).toBeInTheDocument();

    const qh5Button = screen.getByRole('button', { name: /Qh5/i });
    const pill = screen.getByText(CLASSIFICATION_META.blunder.symbol);
    expect(pill).toHaveStyle({ backgroundColor: CLASSIFICATION_META.blunder.color });
    expect(pill).toHaveClass('text-white');

    const inaccuracyPill = screen.getByText(CLASSIFICATION_META.inaccuracy.symbol);
    expect(inaccuracyPill).toHaveStyle({ backgroundColor: CLASSIFICATION_META.inaccuracy.color });
    expect(inaccuracyPill).toHaveClass('text-[#1f1e1c]');

    const e5Button = screen.getByRole('button', { name: /e5/i });
    expect(e5Button).toHaveAttribute('aria-current', 'step');
    expect(qh5Button).not.toHaveAttribute('aria-current', 'step');

    fireEvent.click(qh5Button);
    expect(onSelectPly).toHaveBeenCalledWith(3);
  });

  it('does not call window-scrolling scrollIntoView when currentPlyIndex changes', () => {
    const scrollIntoViewSpy = vi.fn();
    const orig = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoViewSpy;

    try {
      const plies: PlyAnalysis[] = [
        makePly({ ply: 1, moveNumber: 1, moveSan: 'e4', color: 'w', classification: 'book' }),
        makePly({ ply: 2, moveNumber: 1, moveSan: 'e5', color: 'b', classification: 'best' }),
      ];

      const { rerender } = render(
        <MoveList plies={plies} currentPlyIndex={1} onSelectPly={vi.fn()} />,
      );
      rerender(<MoveList plies={plies} currentPlyIndex={2} onSelectPly={vi.fn()} />);

      expect(scrollIntoViewSpy).not.toHaveBeenCalled();
    } finally {
      Element.prototype.scrollIntoView = orig;
    }
  });

  it('masks the move text and badge as ? when maskedPlyIndex matches ply', () => {
    const plies: PlyAnalysis[] = [
      makePly({ ply: 1, moveNumber: 1, moveSan: 'e4', color: 'w', classification: 'best' }),
      makePly({ ply: 2, moveNumber: 1, moveSan: 'Qh4', color: 'b', classification: 'blunder' }),
    ];

    render(
      <MoveList
        plies={plies}
        currentPlyIndex={1}
        onSelectPly={vi.fn()}
        maskedPlyIndex={2}
      />,
    );

    expect(screen.queryByText('Qh4')).not.toBeInTheDocument();
    expect(screen.queryByText(CLASSIFICATION_META.blunder.symbol)).not.toBeInTheDocument();
    expect(screen.getAllByText('?').length).toBeGreaterThanOrEqual(1);
  });
});

describe('ImportModal', () => {
  it('returns null when closed', () => {
    const { container } = render(
      <ImportModal isOpen={false} onClose={vi.fn()} onLoadPgn={vi.fn()} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('validates and loads pasted PGN via onLoadPgn and closes modal', () => {
    const onLoadPgn = vi.fn();
    const onClose = vi.fn();
    render(<ImportModal isOpen={true} onClose={onClose} onLoadPgn={onLoadPgn} />);

    fireEvent.click(screen.getByRole('button', { name: /load pgn/i }));
    expect(onLoadPgn).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeInTheDocument();

    const textarea = screen.getByRole('textbox', { name: /pgn/i });
    fireEvent.change(textarea, { target: { value: '  1. e4 e5 2. Nf3 Nc6  ' } });
    fireEvent.click(screen.getByRole('button', { name: /load pgn/i }));

    expect(onLoadPgn).toHaveBeenCalledWith('1. e4 e5 2. Nf3 Nc6');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('switches to Sample Games and loads a built-in sample game on click', () => {
    const onLoadPgn = vi.fn();
    const onClose = vi.fn();
    render(<ImportModal isOpen={true} onClose={onClose} onLoadPgn={onLoadPgn} />);

    fireEvent.click(screen.getByRole('tab', { name: /sample games/i }));

    expect(screen.getByText(/Paul Morphy/i)).toBeInTheDocument();
    expect(screen.getByText(/Adolf Anderssen/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Paul Morphy/i }));
    expect(onLoadPgn).toHaveBeenCalledWith(
      gameImport.SAMPLE_GAMES[0].pgn,
      expect.stringContaining('Paul Morphy'),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('fetches Chess.com and Lichess games, shows errors, and loads a clicked game', async () => {
    const mockChessComGame: gameImport.ImportedGame = {
      id: 'cc-1',
      source: 'chesscom',
      white: 'hikaru',
      black: 'magnus',
      whiteElo: 3200,
      blackElo: 3210,
      result: '1-0',
      timeControl: 'blitz (180)',
      date: '2026-01-01',
      opening: 'Sicilian Defense',
      pgn: '1. e4 c5 1-0',
    };

    const fetchChessComSpy = vi
      .spyOn(gameImport, 'fetchChessComGames')
      .mockResolvedValueOnce([mockChessComGame]);
    const fetchLichessSpy = vi
      .spyOn(gameImport, 'fetchLichessGames')
      .mockRejectedValueOnce(new Error('Lichess user "nobody" was not found (HTTP 404).'));

    const onLoadPgn = vi.fn();
    const onClose = vi.fn();
    render(<ImportModal isOpen={true} onClose={onClose} onLoadPgn={onLoadPgn} />);

    // Chess.com tab
    fireEvent.click(screen.getByRole('tab', { name: /chess\.com/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /username/i }), {
      target: { value: 'hikaru' },
    });
    fireEvent.click(screen.getByRole('button', { name: /fetch games/i }));

    await waitFor(() => {
      expect(fetchChessComSpy).toHaveBeenCalledWith('hikaru');
      expect(screen.getByText(/Sicilian Defense/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /hikaru/i }));
    expect(onLoadPgn).toHaveBeenCalledWith('1. e4 c5 1-0', expect.stringContaining('hikaru'));
    expect(onClose).toHaveBeenCalledTimes(1);

    // Lichess tab error state
    fireEvent.click(screen.getByRole('tab', { name: /lichess/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /username/i }), {
      target: { value: 'nobody' },
    });
    fireEvent.click(screen.getByRole('button', { name: /fetch games/i }));

    await waitFor(() => {
      expect(fetchLichessSpy).toHaveBeenCalledWith('nobody');
      expect(
        screen.getByText('Lichess user "nobody" was not found (HTTP 404).'),
      ).toBeInTheDocument();
    });
  });

  it('ignores stale in-flight fetch results and resets loading when switching tabs or closing', async () => {
    let resolveChessCom!: (games: gameImport.ImportedGame[]) => void;
    const deferredChessCom = new Promise<gameImport.ImportedGame[]>((resolve) => {
      resolveChessCom = resolve;
    });
    vi.spyOn(gameImport, 'fetchChessComGames').mockReturnValueOnce(deferredChessCom);

    let rejectLichess!: (err: Error) => void;
    const deferredLichess = new Promise<gameImport.ImportedGame[]>((_, reject) => {
      rejectLichess = reject;
    });
    vi.spyOn(gameImport, 'fetchLichessGames').mockReturnValueOnce(deferredLichess);

    const onClose = vi.fn();
    const { rerender } = render(
      <ImportModal isOpen={true} onClose={onClose} onLoadPgn={vi.fn()} />,
    );

    // Start Chess.com fetch
    fireEvent.click(screen.getByRole('tab', { name: /chess\.com/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /username/i }), {
      target: { value: 'hikaru' },
    });
    fireEvent.click(screen.getByRole('button', { name: /fetch games/i }));
    expect(screen.getByRole('button', { name: /fetch games/i })).toBeDisabled();

    // Switch to Lichess mid-request
    fireEvent.click(screen.getByRole('tab', { name: /lichess/i }));
    expect(screen.getByRole('button', { name: /fetch games/i })).not.toBeDisabled();

    // Resolve stale Chess.com request
    resolveChessCom([
      {
        id: 'stale-cc-1',
        source: 'chesscom',
        white: 'hikaru',
        black: 'magnus',
        result: '1-0',
        timeControl: 'blitz',
        date: '2026-01-01',
        opening: 'Sicilian Defense',
        pgn: '1. e4 c5 1-0',
      },
    ]);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /fetch games/i })).not.toBeDisabled();
    });
    expect(screen.queryByText(/Sicilian Defense/)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    // Start Lichess fetch, then close and reopen modal mid-request
    fireEvent.change(screen.getByRole('textbox', { name: /username/i }), {
      target: { value: 'drnykterstein' },
    });
    fireEvent.click(screen.getByRole('button', { name: /fetch games/i }));
    expect(screen.getByRole('button', { name: /fetch games/i })).toBeDisabled();

    rerender(<ImportModal isOpen={false} onClose={onClose} onLoadPgn={vi.fn()} />);
    rerender(<ImportModal isOpen={true} onClose={onClose} onLoadPgn={vi.fn()} />);
    expect(screen.getByRole('button', { name: /fetch games/i })).not.toBeDisabled();

    rejectLichess(new Error('Stale Lichess error'));
    await waitFor(() => {
      expect(screen.queryByText('Stale Lichess error')).not.toBeInTheDocument();
    });
  });

  it('clears transient pgnError and fetchError when closing and reopening the modal', async () => {
    vi.spyOn(gameImport, 'fetchChessComGames').mockRejectedValueOnce(
      new Error('Temporary Chess.com error'),
    );

    const onClose = vi.fn();
    const { rerender } = render(
      <ImportModal isOpen={true} onClose={onClose} onLoadPgn={vi.fn()} />,
    );

    // Trigger pgnError on Paste PGN tab
    fireEvent.click(screen.getByRole('button', { name: /load pgn/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Please paste a valid PGN/i);

    // Close via button and reopen via prop
    fireEvent.click(screen.getByRole('button', { name: /close/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(<ImportModal isOpen={false} onClose={onClose} onLoadPgn={vi.fn()} />);
    rerender(<ImportModal isOpen={true} onClose={onClose} onLoadPgn={vi.fn()} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    // Trigger fetchError on Chess.com tab
    fireEvent.click(screen.getByRole('tab', { name: /chess\.com/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /username/i }), {
      target: { value: 'hikaru' },
    });
    fireEvent.click(screen.getByRole('button', { name: /fetch games/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Temporary Chess.com error');
    });

    // Close via isOpen transition to false, then reopen
    rerender(<ImportModal isOpen={false} onClose={onClose} onLoadPgn={vi.fn()} />);
    rerender(<ImportModal isOpen={true} onClose={onClose} onLoadPgn={vi.fn()} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
