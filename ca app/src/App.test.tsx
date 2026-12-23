import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Chess } from 'chess.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLASSIFICATION_META, type EngineLine } from './types/chess';

const mockInit = vi.fn<() => Promise<void>>();
const mockEvaluateFen = vi.fn<(fen: string, depth: number) => Promise<EngineLine[]>>();
const mockStop = vi.fn<() => void>();
const mockTerminate = vi.fn<() => void>();

vi.mock('./engine/stockfishWorker', () => ({
  StockfishWorker: class MockStockfishWorker {
    init() {
      return mockInit();
    }
    evaluateFen(fen: string, depth: number) {
      return mockEvaluateFen(fen, depth);
    }
    stop() {
      mockStop();
    }
    terminate() {
      mockTerminate();
    }
  },
}));

const mockPlayChessMoveSound = vi.fn();
const mockPlayPracticeSound = vi.fn();

vi.mock('./audio/chessSounds', () => ({
  playChessMoveSound: (...args: unknown[]) => mockPlayChessMoveSound(...args),
  playPracticeSound: (...args: unknown[]) => mockPlayPracticeSound(...args),
}));

const capturedBoardProps: {
  onPieceDrop?: (sourceSquare: string, targetSquare: string) => boolean;
  fen: string;
  threatMoveUci?: string | null;
} = {
  onPieceDrop: undefined,
  fen: '',
  threatMoveUci: null,
};

vi.mock('./components/ChessBoardPanel', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./components/ChessBoardPanel')>();
  return {
    ...actual,
    ChessBoardPanel: (props: import('./components/ChessBoardPanel').ChessBoardPanelProps) => {
      capturedBoardProps.onPieceDrop = props.onPieceDrop;
      capturedBoardProps.fen = props.fen;
      capturedBoardProps.threatMoveUci = props.threatMoveUci;
      return <actual.ChessBoardPanel {...props} />;
    },
  };
});

import App from './App';

function line(
  bestMoveUci: string,
  scoreCp: number | null,
  mateIn: number | null = null,
  pvIndex = 1,
  pvMoves?: string[],
): EngineLine {
  return { pvIndex, bestMoveUci, pvMoves, scoreCp, mateIn, depth: 14 };
}

async function openImportAndLoadPgn(pgn: string) {
  fireEvent.click(screen.getByRole('button', { name: /import game/i }));
  await screen.findByRole('dialog');
  fireEvent.change(screen.getByRole('textbox', { name: /pgn/i }), {
    target: { value: pgn },
  });
  fireEvent.click(screen.getByRole('button', { name: /load pgn/i }));
}

beforeEach(() => {
  vi.clearAllMocks();
  mockInit.mockResolvedValue(undefined);
  mockEvaluateFen.mockResolvedValue([line('e2e4', 30)]);
});

afterEach(() => {
  cleanup();
});

describe('App', () => {
  it('pre-loads the Opera Game on mount with Review Game button, Depth selector (12/14/16/18), and graceful engine error banner', async () => {
    mockInit.mockRejectedValueOnce(new Error('WASM engine failed to initialize'));

    render(<App />);

    expect(screen.getByText(/Opera Game/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Paul Morphy/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /review game/i })).toBeInTheDocument();

    const depthSelect = screen.getByRole('combobox', { name: /depth/i });
    expect(depthSelect).toBeInTheDocument();
    expect(depthSelect).toHaveValue('14');

    const optionValues = Array.from(depthSelect.querySelectorAll('option')).map((o) => o.getAttribute('value'));
    expect(optionValues).toEqual(['12', '14', '16', '18']);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/WASM engine failed to initialize/i);
    });
  });

  it('updates board orientation when Analyze Side changes to White or Black and supports independent flip', async () => {
    render(<App />);

    const whiteBtn = screen.getByRole('button', { name: /^white$/i });
    const blackBtn = screen.getByRole('button', { name: /^black$/i });
    const bothBtn = screen.getByRole('button', { name: /^both$/i });

    expect(bothBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('eval-bar-white')).toHaveClass('bottom-0');

    fireEvent.click(blackBtn);
    expect(blackBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('eval-bar-white')).toHaveClass('top-0');

    fireEvent.click(bothBtn);
    expect(bothBtn).toHaveAttribute('aria-pressed', 'true');
    // Selecting Both keeps current board orientation.
    expect(screen.getByTestId('eval-bar-white')).toHaveClass('top-0');

    fireEvent.click(whiteBtn);
    expect(whiteBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('eval-bar-white')).toHaveClass('bottom-0');

    fireEvent.click(screen.getByRole('button', { name: /flip board/i }));
    expect(screen.getByTestId('eval-bar-white')).toHaveClass('top-0');
    expect(whiteBtn).toHaveAttribute('aria-pressed', 'true');
  });

  it('navigates moves via ArrowRight, ArrowLeft, Home, and End and ignores inputs/selects', async () => {
    render(<App />);

    // Initially at ply 0 (start position).
    expect(screen.getByRole('button', { name: /previous move/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /next move/i })).not.toBeDisabled();

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^e4$/i })).toHaveAttribute('aria-current', 'step');
    });

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByRole('button', { name: /^e5$/i })).toHaveAttribute('aria-current', 'step');

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByRole('button', { name: /^e4$/i })).toHaveAttribute('aria-current', 'step');

    fireEvent.keyDown(window, { key: 'End' });
    expect(screen.getByRole('button', { name: /Rd8#/i })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('button', { name: /next move/i })).toBeDisabled();

    fireEvent.keyDown(window, { key: 'Home' });
    expect(screen.getByRole('button', { name: /previous move/i })).toBeDisabled();

    // Ignore keydown originating from the Depth select.
    const depthSelect = screen.getByRole('combobox', { name: /depth/i });
    fireEvent.keyDown(depthSelect, { key: 'ArrowRight' });
    expect(screen.getByRole('button', { name: /previous move/i })).toBeDisabled();
  });

  it('runs a full review, shows commentary with CLASSIFICATION_META description, and drills side-filtered Practice Mistakes', async () => {
    // Load a short 4-ply PGN via ImportModal so the test executes quickly and deterministically.
    // 1. e4 e5 2. Nf3 Nc6
    // Eval sequence (5 positions):
    // pos 0 (start): best e2e4 (+20)
    // pos 1 (after 1. e4): best e7e5 (+20) -> 1. e4 is Best
    // pos 2 (after 1. e4 e5): best g1f3 (+220) -> Black's 1...e5 drops from -20 to -220 (Mistake/Blunder!)
    // pos 3 (after 2. Nf3): best b8c6 (+20) -> White's 2. Nf3 drops from +220 to +20 (Blunder!)
    // pos 4 (after 2. Nf3 Nc6): best d2d4 (+20) -> Black's 2...Nc6 is Best
    const evals = [
      [line('e2e4', 20)],
      [line('c7c5', 20)],
      [line('d2d4', 220)],
      [line('b8c6', 20)],
      [line('d2d4', 20)],
    ];
    let evalCall = 0;
    mockEvaluateFen.mockImplementation(async () => {
      const idx = Math.min(evalCall, evals.length - 1);
      evalCall += 1;
      return evals[idx];
    });

    render(<App />);

    // Import short PGN via ImportModal
    await openImportAndLoadPgn(`[White "Alice"]\n[Black "Bob"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 *`);

    expect(screen.getByText('Alice vs Bob')).toBeInTheDocument();
    expect(screen.getByTestId('loaded-player-white')).toHaveTextContent(/Alice/);
    expect(screen.getByTestId('loaded-player-black')).toHaveTextContent(/Bob/);

    // Run Review Game
    fireEvent.click(screen.getByRole('button', { name: /review game/i }));

    await waitFor(() => {
      expect(screen.getByTestId('accuracy-card-white')).toBeInTheDocument();
      expect(screen.getByTestId('accuracy-card-black')).toBeInTheDocument();
    });

    // Step to ply 2 (Black's 1...e5 mistake) and verify commentary card.
    fireEvent.click(within(screen.getByTestId('move-list')).getByRole('button', { name: /e5/i }));
    const commentary = screen.getByTestId('move-commentary');
    expect(commentary).toHaveTextContent(CLASSIFICATION_META.mistake.description);
    expect(commentary).toHaveTextContent('+2.2');
    expect(commentary).toHaveTextContent(/Best move:\s*c5/i);

    // Practice Mistakes filtered to White -> should drill White's 2. Nf3 mistake (move 2), not Black's 1...e5.
    fireEvent.click(screen.getByRole('button', { name: /^white$/i }));
    fireEvent.click(screen.getByRole('button', { name: /practice mistakes/i }));

    expect(screen.getByText(/Mistake 1 of 1/i)).toBeInTheDocument();
    expect(screen.getByText(/White to move/i)).toBeInTheDocument();
    expect(screen.queryByTestId('classification-badge')).not.toBeInTheDocument();
    // Show Best reveals hint message with SAN, UCI, and best-move arrow.
    fireEvent.click(screen.getByRole('button', { name: /show best/i }));
    expect(screen.getByText(/Best move:\s*d4\s*\(d2d4\)/i)).toBeInTheDocument();
    expect(
      document.querySelector('[fill="rgba(150, 188, 75, 0.8)"], [stroke="rgba(150, 188, 75, 0.8)"]'),
    ).not.toBeNull();

    // Switch side to Black while in Practice Mistakes -> drills Black's 1...e5 blunder.
    fireEvent.click(screen.getByRole('button', { name: /^black$/i }));
    expect(screen.getByText(/Mistake 1 of 1/i)).toBeInTheDocument();
    expect(screen.getByText(/Black to move/i)).toBeInTheDocument();

    // Exit Practice restores board classification badge.
    fireEvent.click(screen.getByRole('button', { name: /exit practice/i }));
    expect(screen.queryByText(/Mistake 1 of 1/i)).not.toBeInTheDocument();
    expect(screen.getByTestId('classification-badge')).toBeInTheDocument();
  });

  it('shows a live progress bar during analysis and cancels cleanly on Cancel click', async () => {
    let resolveSecond!: (lines: EngineLine[]) => void;
    let call = 0;
    mockEvaluateFen.mockImplementation(() => {
      call += 1;
      if (call === 1) {
        return Promise.resolve([line('e2e4', 20)]);
      }
      return new Promise<EngineLine[]>((resolve) => {
        resolveSecond = resolve;
      });
    });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /review game/i }));

    await waitFor(() => {
      expect(screen.getByText(/Analyzing position 1 of/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));

    await waitFor(() => {
      expect(mockStop).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', { name: /review game/i })).toBeInTheDocument();
    });

    // No error alert shown for user cancellation.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    // Cleanly settle deferred promise.
    await act(async () => {
      resolveSecond([line('e7e5', 20)]);
    });
  });

  it('shows a clean empty-state notice when Practice Mistakes has no errors for the selected side', async () => {
    const cleanEvals = [
      [line('e2e4', 20)],
      [line('e7e5', 20)],
      [line('g1f3', 20)],
    ];
    let idx = 0;
    mockEvaluateFen.mockImplementation(async () => cleanEvals[Math.min(idx++, cleanEvals.length - 1)]);

    render(<App />);
    await openImportAndLoadPgn(`[White "P1"]\n[Black "P2"]\n[Result "*"]\n\n1. e4 e5 *`);
    fireEvent.click(screen.getByRole('button', { name: /review game/i }));

    await waitFor(() => {
      expect(screen.getByTestId('accuracy-card-white')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^white$/i }));
    fireEvent.click(screen.getByRole('button', { name: /practice mistakes/i }));
    expect(
      screen.getByText(/No mistakes, misses, or blunders found for White\./i),
    ).toBeInTheDocument();
  });

  it('pins EvalBar and commentary to decisive mate values on checkmate final plies when evalAfter is empty', async () => {
    mockEvaluateFen.mockImplementation(async (fen) => {
      if (new Chess(fen).isCheckmate()) {
        return [];
      }
      return [line('e2e4', 20)];
    });

    render(<App />);

    // 1. White delivers checkmate (Scholar's Mate: 4. Qxf7#)
    await openImportAndLoadPgn(
      `[White "White"]\n[Black "Black"]\n[Result "1-0"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0`,
    );
    fireEvent.click(screen.getByRole('button', { name: /review game/i }));

    await waitFor(() => {
      expect(screen.getByTestId('accuracy-card-white')).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: 'End' });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Qxf7#/i })).toHaveAttribute('aria-current', 'step');
    });

    expect(screen.getByTestId('eval-bar-white')).toHaveStyle({ height: '100%' });
    expect(screen.getByTestId('eval-bar')).toHaveTextContent('M1');
    const whiteMateCommentary = screen.getByTestId('move-commentary');
    expect(whiteMateCommentary).not.toHaveTextContent('—');
    expect(whiteMateCommentary).toHaveTextContent('+M1');

    // 2. Black delivers checkmate (Fool's Mate: 2...Qh4#)
    await openImportAndLoadPgn(
      `[White "White"]\n[Black "Black"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1`,
    );
    fireEvent.click(screen.getByRole('button', { name: /review game/i }));

    await waitFor(() => {
      expect(screen.getByTestId('accuracy-card-white')).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: 'End' });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Qh4#/i })).toHaveAttribute('aria-current', 'step');
    });

    expect(screen.getByTestId('eval-bar-white')).toHaveStyle({ height: '0%' });
    expect(screen.getByTestId('eval-bar')).toHaveTextContent('M1');
    const blackMateCommentary = screen.getByTestId('move-commentary');
    expect(blackMateCommentary).not.toHaveTextContent('—');
    expect(blackMateCommentary).toHaveTextContent('-M1');
  });

  it('does not duplicate engine init errors into gameError and clears engineError on successful retry', async () => {
    mockInit.mockRejectedValueOnce(new Error('Init failed once'));
    mockInit.mockRejectedValueOnce(new Error('Init failed twice'));
    mockInit.mockResolvedValueOnce(undefined);

    render(<App />);

    await waitFor(() => {
      expect(screen.getAllByRole('alert')).toHaveLength(1);
      expect(screen.getByRole('alert')).toHaveTextContent(/Engine unavailable: Init failed once/i);
    });

    // Retry via Review Game when init still fails -> updates engine banner only (no duplicate gameError)
    fireEvent.click(screen.getByRole('button', { name: /review game/i }));
    await waitFor(() => {
      const alerts = screen.getAllByRole('alert');
      expect(alerts).toHaveLength(1);
      expect(alerts[0]).toHaveTextContent(/Engine unavailable: Init failed twice/i);
    });

    // Retry via Review Game when init succeeds -> clears engine error banner cleanly
    fireEvent.click(screen.getByRole('button', { name: /review game/i }));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByTestId('accuracy-card-white')).toBeInTheDocument();
    });
  });

  it('uses dark text on inaccuracy badges in commentary and aligns EvalBar inside ChessBoardPanel', async () => {
    const evals = [
      [line('e2e4', 20)],
      [line('c7c5', 20)],
      [line('g1f3', 100)], // 1...e5 drops ~7.3 win prob points (> 5, < 10) -> inaccuracy
    ];
    let idx = 0;
    mockEvaluateFen.mockImplementation(async () => evals[Math.min(idx++, evals.length - 1)]);

    render(<App />);
    await openImportAndLoadPgn(`[White "W"]\n[Black "B"]\n[Result "*"]\n\n1. e4 e5 *`);
    fireEvent.click(screen.getByRole('button', { name: /review game/i }));

    await waitFor(() => {
      expect(screen.getByTestId('accuracy-card-white')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /e5/i }));
    const commentary = screen.getByTestId('move-commentary');
    expect(commentary).toHaveTextContent('Inaccuracy');
    const symbolBadge = commentary.querySelector('span[style]');
    expect(symbolBadge).toHaveClass('text-[#1f1e1c]');

    // EvalBar sits inside the same flex row as board-square-wrapper
    const boardWrapper = screen.getByTestId('board-square-wrapper');
    expect(boardWrapper.parentElement).toContainElement(screen.getByTestId('eval-bar'));
  });

  it('shows White/Black labels on Loaded Game & board player bars and displays relative match Elo after review', async () => {
    const evals = [
      [line('e2e4', 20)],
      [line('e7e5', 20)],
      [line('g1f3', 150)],
    ];
    let idx = 0;
    mockEvaluateFen.mockImplementation(async () => evals[Math.min(idx++, evals.length - 1)]);

    render(<App />);
    await openImportAndLoadPgn(
      `[White "Alice"]\n[Black "Bob"]\n[WhiteElo "1850"]\n[BlackElo "1700"]\n[Result "*"]\n\n1. e4 e5 *`,
    );

    expect(screen.getByTestId('loaded-player-white')).toHaveTextContent(/White/i);
    expect(screen.getByTestId('loaded-player-white')).toHaveTextContent(/Alice/);
    expect(screen.getByTestId('loaded-player-black')).toHaveTextContent(/Black/i);
    expect(screen.getByTestId('loaded-player-black')).toHaveTextContent(/Bob/);
    expect(screen.getByTestId('loaded-relative-elo')).toHaveTextContent(/White \+150/i);

    expect(screen.getByTestId('player-bar-top')).toHaveTextContent(/Black/i);
    expect(screen.getByTestId('player-bar-top')).toHaveTextContent(/Bob/);
    expect(screen.getByTestId('player-bar-bottom')).toHaveTextContent(/White/i);
    expect(screen.getByTestId('player-bar-bottom')).toHaveTextContent(/Alice/);

    fireEvent.click(screen.getByRole('button', { name: /review game/i }));
    await waitFor(() => {
      expect(screen.getByTestId('relative-match-elo')).toBeInTheDocument();
    });
    expect(screen.getByTestId('match-elo-white')).toHaveTextContent(/\d{3,4}/);
    expect(screen.getByTestId('match-elo-black')).toHaveTextContent(/\d{3,4}/);
  });

  it('jumps to matching blunder/mistake/move when clicking classification counts in SummaryPanel and never calls scrollIntoView', async () => {
    const scrollIntoViewSpy = vi.fn();
    const origScrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoViewSpy;

    try {
      const evals = [
        [line('e2e4', 20)],
        [line('c7c5', 20)],
        [line('d2d4', 400)], // 1...e5 drops ~29.5 -> blunder (and sets opponentJustBlundered)
        [line('b8c6', 20)],  // 2. Nf3 drops ~29.5 -> blunder
        [line('d2d4', 20)],  // 2...Nc6 -> best
      ];
      let idx = 0;
      mockEvaluateFen.mockImplementation(async () => evals[Math.min(idx++, evals.length - 1)]);

      render(<App />);
      await openImportAndLoadPgn(
        `[White "Alice"]\n[Black "Bob"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 *`,
      );

      fireEvent.keyDown(window, { key: 'ArrowRight' });
      expect(scrollIntoViewSpy).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: /review game/i }));
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /review game/i })).toBeInTheDocument();
        expect(screen.getByTestId('accuracy-card-white')).toBeInTheDocument();
      });

      // Click White Miss count -> jumps directly to 2. Nf3 (ply 3)
      fireEvent.click(screen.getByRole('button', { name: /jump to white miss/i }));
      expect(within(screen.getByTestId('move-list')).getByRole('button', { name: /Nf3/i })).toHaveAttribute('aria-current', 'step');
      expect(screen.getByTestId('move-commentary')).toHaveTextContent('2. Nf3');

      // Click Black Blunder count -> jumps directly to 1...e5 (ply 2)
      fireEvent.click(screen.getByRole('button', { name: /jump to black blunder/i }));
      expect(within(screen.getByTestId('move-list')).getByRole('button', { name: /e5/i })).toHaveAttribute('aria-current', 'step');
      expect(screen.getByTestId('move-commentary')).toHaveTextContent('1... e5');

      expect(scrollIntoViewSpy).not.toHaveBeenCalled();
    } finally {
      Element.prototype.scrollIntoView = origScrollIntoView;
    }
  });

  it('allows moving both White and Black pieces freely while reviewing and supports Undo / Back to Game', async () => {
    mockEvaluateFen.mockResolvedValue([line('g8f6', 35)]);

    render(<App />);
    await waitFor(() => {
      expect(mockInit).toHaveBeenCalledTimes(1);
    });

    // Load short game 1. e4 e5 and review
    await openImportAndLoadPgn(`[White "Alice"]\n[Black "Bob"]\n[Result "*"]\n\n1. e4 e5 *`);
    fireEvent.click(screen.getByRole('button', { name: /review game/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /review game/i })).toBeInTheDocument();
      expect(screen.getByTestId('accuracy-card-white')).toBeInTheDocument();
    });

    // Step to ply 1 (after 1. e4, Black to move) and drag Black's piece: 1...c5
    fireEvent.click(screen.getByRole('button', { name: /^e4/i }));
    expect(capturedBoardProps.onPieceDrop).toBeDefined();

    let blackAccepted = false;
    await act(async () => {
      blackAccepted = capturedBoardProps.onPieceDrop?.('c7', 'c5') ?? false;
    });
    expect(blackAccepted).toBe(true);
    expect(screen.getByTestId('explore-banner')).toHaveTextContent('c5');

    // Now White to move in exploration: drag White's piece 2. Nf3
    let whiteAccepted = false;
    await act(async () => {
      whiteAccepted = capturedBoardProps.onPieceDrop?.('g1', 'f3') ?? false;
    });
    expect(whiteAccepted).toBe(true);
    expect(screen.getByTestId('explore-banner')).toHaveTextContent('Nf3');

    // Illegal move returns false
    let illegalAccepted = true;
    await act(async () => {
      illegalAccepted = capturedBoardProps.onPieceDrop?.('a1', 'h8') ?? true;
    });
    expect(illegalAccepted).toBe(false);

    // Undo steps back one explored move (back to 1...c5), Back to Game returns to 1. e4
    fireEvent.click(screen.getByRole('button', { name: /undo move/i }));
    expect(screen.getByTestId('explore-banner')).toHaveTextContent('c5');
    expect(screen.getByTestId('explore-banner')).not.toHaveTextContent('Nf3');

    fireEvent.click(screen.getByRole('button', { name: /back to game/i }));
    expect(screen.queryByTestId('explore-banner')).not.toBeInTheDocument();
  });

  it('displays top 2 engine PV lines and replays clicked PV moves into exploration mode', async () => {
    const startLines = [
      line('e2e4', 40, null, 1, ['e2e4', 'e7e5', 'g1f3']),
      line('d2d4', 15, null, 2, ['d2d4', 'd7d5']),
    ];
    const ply1Lines = [
      line('c7c5', 20, null, 1, ['c7c5', 'g1f3']),
      line('e7e5', null, 2, 2), // no pvMoves -> fallback to bestMoveUci
    ];
    const ply2Lines = [line('g1f3', 20, null, 1, ['g1f3'])];
    const exploreFollowUpLines = [
      line('b8c6', 30, null, 1, ['b8c6', 'f1b5']),
      line('g8f6', 10, null, 2, ['g8f6']),
    ];

    let call = 0;
    mockEvaluateFen.mockImplementation(async () => {
      call += 1;
      if (call === 1) return startLines;
      if (call === 2) return ply1Lines;
      if (call === 3) return ply2Lines;
      return exploreFollowUpLines;
    });

    render(<App />);
    await waitFor(() => expect(mockInit).toHaveBeenCalledTimes(1));

    await openImportAndLoadPgn(`[White "W"]\n[Black "B"]\n[Result "*"]\n\n1. e4 e5 *`);
    fireEvent.click(screen.getByRole('button', { name: /review game/i }));
    await waitFor(() => {
      expect(screen.getByTestId('accuracy-card-white')).toBeInTheDocument();
    });

    // At start (ply 0): shows top 2 lines for starting position
    const engineLinesStart = screen.getByTestId('engine-lines');
    expect(engineLinesStart).toHaveTextContent('+0.4');
    expect(engineLinesStart).toHaveTextContent('+0.1');
    expect(engineLinesStart).toHaveTextContent('1. e4');
    expect(engineLinesStart).toHaveTextContent('Nf3');
    expect(engineLinesStart).toHaveTextContent('1. d4');

    // Navigate to ply 2 (1... e5): shows ply 2 evalBefore (ply1Lines with +M2 fallback on line 2)
    fireEvent.click(within(screen.getByTestId('move-list')).getByRole('button', { name: /e5/i }));
    const engineLinesPly2 = screen.getByTestId('engine-lines');
    expect(engineLinesPly2).toHaveTextContent('+M2');
    expect(engineLinesPly2).toHaveTextContent('1... c5');
    expect(engineLinesPly2).toHaveTextContent('Nf3');

    // Click move index 1 ("Nf3") in line 1 -> plays 1...c5 2. Nf3 from currentPly.fenBefore
    const callsBeforeClick = mockEvaluateFen.mock.calls.length;
    fireEvent.click(within(engineLinesPly2).getByRole('button', { name: /Nf3/i }));

    expect(screen.getByTestId('explore-banner')).toHaveTextContent('c5 Nf3');
    const expectedBoard = new Chess();
    expectedBoard.move('e4');
    expectedBoard.move('c5');
    expectedBoard.move('Nf3');
    expect(capturedBoardProps.fen).toBe(expectedBoard.fen());

    await waitFor(() => {
      expect(mockEvaluateFen.mock.calls.length).toBeGreaterThan(callsBeforeClick);
    });
    expect(mockEvaluateFen.mock.calls.at(-1)?.[0]).toBe(expectedBoard.fen());

    // Now exploring -> engine-lines updates to exploreEvalLines (with Nc6 / Nf6)
    await waitFor(() => {
      expect(screen.getByTestId('engine-lines')).toHaveTextContent('2... Nc6');
    });

    // Click move index 1 ("Bb5") on exploreEvalLines -> plays 2...Nc6 3. Bb5 from displayFen
    fireEvent.click(within(screen.getByTestId('engine-lines')).getByRole('button', { name: /Bb5/i }));
    expectedBoard.move('Nc6');
    expectedBoard.move('Bb5');
    expect(capturedBoardProps.fen).toBe(expectedBoard.fen());
    expect(screen.getByTestId('explore-banner')).toHaveTextContent('Nc6 Bb5');
  });

  it('supports Mute/Unmute sound toggle and triggers move and practice sounds', async () => {
    const evals = [
      [line('e2e4', 20)],
      [line('c7c5', 20)],
      [line('d2d4', 220)], // 1...e5 -> mistake
      [line('b8c6', 20)],
      [line('d2d4', 20)],
    ];
    let idx = 0;
    mockEvaluateFen.mockImplementation(async () => evals[Math.min(idx++, evals.length - 1)]);

    render(<App />);
    await openImportAndLoadPgn(`[White "Alice"]\n[Black "Bob"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 *`);
    fireEvent.click(screen.getByRole('button', { name: /review game/i }));
    await waitFor(() => {
      expect(screen.getByTestId('accuracy-card-white')).toBeInTheDocument();
    });

    const muteBtn = screen.getByRole('button', { name: /mute sounds/i });
    expect(muteBtn).toBeInTheDocument();

    // Navigating via goToPly triggers playChessMoveSound when ply > 0 and changed
    mockPlayChessMoveSound.mockClear();
    fireEvent.click(within(screen.getByTestId('move-list')).getByRole('button', { name: /e4/i }));
    expect(mockPlayChessMoveSound).toHaveBeenCalledWith(
      expect.objectContaining({ san: 'e4', muted: false }),
    );

    // Clicking same ply again does not re-trigger
    mockPlayChessMoveSound.mockClear();
    fireEvent.click(within(screen.getByTestId('move-list')).getByRole('button', { name: /e4/i }));
    expect(mockPlayChessMoveSound).not.toHaveBeenCalled();

    // Explore drop triggers playChessMoveSound
    await act(async () => {
      capturedBoardProps.onPieceDrop?.('c7', 'c5');
    });
    expect(mockPlayChessMoveSound).toHaveBeenCalledWith(
      expect.objectContaining({ san: 'c5', muted: false }),
    );

    // Practice drop triggers retry sound on wrong move and correct sound on best move
    fireEvent.click(screen.getByRole('button', { name: /^white$/i }));
    fireEvent.click(screen.getByRole('button', { name: /practice mistakes/i }));
    mockPlayChessMoveSound.mockClear();
    mockPlayPracticeSound.mockClear();

    await act(async () => {
      capturedBoardProps.onPieceDrop?.('a2', 'a3');
    });
    expect(mockPlayPracticeSound).toHaveBeenCalledWith('retry', false);

    await act(async () => {
      capturedBoardProps.onPieceDrop?.('d2', 'd4');
    });
    expect(mockPlayChessMoveSound).toHaveBeenCalledWith(
      expect.objectContaining({ san: 'd4', muted: false }),
    );
    expect(mockPlayPracticeSound).toHaveBeenCalledWith('correct', false);

    // Toggle Mute -> passes muted: true
    fireEvent.click(muteBtn);
    expect(screen.getByRole('button', { name: /unmute sounds/i })).toBeInTheDocument();
    mockPlayChessMoveSound.mockClear();
    fireEvent.click(within(screen.getByTestId('move-list')).getByRole('button', { name: /e5/i }));
    expect(mockPlayChessMoveSound).toHaveBeenCalledWith(
      expect.objectContaining({ san: 'e5', muted: true }),
    );
  });

  it('copies current FEN and exports annotated PGN cleanly', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const createObjectURLSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:mock-pgn-url');
    const revokeObjectURLSpy = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => {});
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    try {
      const evals = [[line('e2e4', 20)], [line('e7e5', 25)], [line('g1f3', 20)]];
      let idx = 0;
      mockEvaluateFen.mockImplementation(async () => evals[Math.min(idx++, evals.length - 1)]);

      render(<App />);
      await openImportAndLoadPgn(`[White "Alice"]\n[Black "Bob"]\n[Result "*"]\n\n1. e4 e5 *`);

      // Navigate to ply 1 and copy FEN
      fireEvent.click(screen.getByRole('button', { name: /^e4$/i }));
      const copyBtn = screen.getByTestId('copy-fen-btn');
      fireEvent.click(copyBtn);

      const boardAfterE4 = new Chess();
      boardAfterE4.move('e4');
      expect(writeText).toHaveBeenCalledWith(boardAfterE4.fen());
      expect(copyBtn).toHaveTextContent(/Copied!/i);

      // Review and export annotated PGN
      fireEvent.click(screen.getByRole('button', { name: /review game/i }));
      await waitFor(() => {
        expect(screen.getByTestId('accuracy-card-white')).toBeInTheDocument();
      });

      const exportBtn = screen.getByTestId('export-pgn-btn');
      fireEvent.click(exportBtn);

      expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
      const blobArg = createObjectURLSpy.mock.calls[0][0] as Blob;
      expect(blobArg).toBeInstanceOf(Blob);
      const exportedText = await blobArg.text();
      expect(exportedText).toContain('[White "Alice"]');
      expect(exportedText).toContain('1. e4');
      expect(exportedText).toContain('{[%eval +0.25]}');
      expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    } finally {
      createObjectURLSpy.mockRestore();
      revokeObjectURLSpy.mockRestore();
      anchorClickSpy.mockRestore();
    }
  });

  it('toggles Show Threat to evaluate null-move FEN (skipping when in check) and renders KeyMomentsStrip above EvalGraph', async () => {
    const evals = [
      [line('e2e4', 20)],
      [line('c7c5', 20)],
      [line('d2d4', 400)], // 1...e5 -> blunder
    ];
    let idx = 0;
    mockEvaluateFen.mockImplementation(async () => evals[Math.min(idx++, evals.length - 1)]);

    render(<App />);
    await waitFor(() => expect(mockInit).toHaveBeenCalledTimes(1));

    await openImportAndLoadPgn(`[White "Alice"]\n[Black "Bob"]\n[Result "*"]\n\n1. e4 e5 *`);
    fireEvent.click(screen.getByRole('button', { name: /review game/i }));
    await waitFor(() => {
      expect(screen.getByTestId('accuracy-card-white')).toBeInTheDocument();
    });

    // KeyMomentsStrip is rendered right above EvalGraph
    const strip = screen.getByTestId('key-moments-strip');
    const evalGraph = await screen.findByTestId('eval-graph');
    expect(strip.compareDocumentPosition(evalGraph) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Clicking key moment jumps to ply 2 (1... e5)
    fireEvent.click(strip.querySelector('button')!);
    expect(within(screen.getByTestId('move-list')).getByRole('button', { name: /e5/i })).toHaveAttribute(
      'aria-current',
      'step',
    );

    // Toggle Show Threat on -> calls evaluateFen with flipped turn & cleared ep
    mockEvaluateFen.mockResolvedValueOnce([line('d7d5', -50)]);
    const threatBtn = screen.getByRole('button', { name: /show threat/i });
    expect(threatBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(threatBtn);
    expect(threatBtn).toHaveAttribute('aria-pressed', 'true');

    await waitFor(() => {
      expect(capturedBoardProps.threatMoveUci).toBe('d7d5');
    });
    const lastThreatFen = mockEvaluateFen.mock.calls.at(-1)?.[0] ?? '';
    expect(lastThreatFen.split(' ')[1]).toBe('b');
    expect(lastThreatFen.split(' ')[3]).toBe('-');

    // When position is in check, Show Threat does NOT evaluate null-move FEN
    fireEvent.click(threatBtn); // turn off while loading check game
    await openImportAndLoadPgn(`[White "W"]\n[Black "B"]\n[Result "*"]\n\n1. e4 e5 2. Qh5 Nc6 3. Qxf7+ *`);
    fireEvent.keyDown(window, { key: 'End' });
    mockEvaluateFen.mockClear();
    fireEvent.click(threatBtn); // turn back on while in check
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockEvaluateFen).not.toHaveBeenCalled();
    expect(capturedBoardProps.threatMoveUci).toBeNull();
  });

  it('lazy-loads EvalGraph and ImportModal via React.lazy and Suspense', async () => {
    render(<App />);
    // ImportModal is not rendered until Import Game is clicked
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // EvalGraph mounts asynchronously inside Suspense
    expect(await screen.findByTestId('eval-graph')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /import game/i }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('renders mobile bottom navigation with 44px touch targets and switches active mobile tab', async () => {
    render(<App />);

    const nav = screen.getByTestId('mobile-bottom-nav');
    expect(nav).toBeInTheDocument();

    const boardTab = within(nav).getByRole('button', { name: /board/i });
    const movesTab = within(nav).getByRole('button', { name: /moves/i });
    const summaryTab = within(nav).getByRole('button', { name: /summary/i });

    expect(boardTab).toHaveAttribute('aria-pressed', 'true');
    expect(boardTab).toHaveClass('min-h-[44px]');
    expect(movesTab).toHaveClass('min-h-[44px]');
    expect(summaryTab).toHaveClass('min-h-[44px]');

    fireEvent.click(movesTab);
    expect(movesTab).toHaveAttribute('aria-pressed', 'true');
    expect(boardTab).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(summaryTab);
    expect(summaryTab).toHaveAttribute('aria-pressed', 'true');

    // Selecting a move switches back to the Board tab cleanly
    fireEvent.click(within(screen.getByTestId('pre-review-move-list')).getByRole('button', { name: /^e4$/i }));
    expect(boardTab).toHaveAttribute('aria-pressed', 'true');
  });
});
