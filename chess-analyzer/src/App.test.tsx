import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

const capturedBoardProps: {
  onPieceDrop?: (sourceSquare: string, targetSquare: string) => boolean;
  fen: string;
} = {
  onPieceDrop: undefined,
  fen: '',
};

vi.mock('./components/ChessBoardPanel', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./components/ChessBoardPanel')>();
  return {
    ...actual,
    ChessBoardPanel: (props: import('./components/ChessBoardPanel').ChessBoardPanelProps) => {
      capturedBoardProps.onPieceDrop = props.onPieceDrop;
      capturedBoardProps.fen = props.fen;
      return <actual.ChessBoardPanel {...props} />;
    },
  };
});

import App from './App';

function line(bestMoveUci: string, scoreCp: number | null, mateIn: number | null = null, pvIndex = 1): EngineLine {
  return { pvIndex, bestMoveUci, scoreCp, mateIn, depth: 14 };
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
    fireEvent.click(screen.getByRole('button', { name: /import game/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /pgn/i }), {
      target: {
        value: `[White "Alice"]\n[Black "Bob"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 *`,
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /load pgn/i }));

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
    fireEvent.click(screen.getByRole('button', { name: /e5/i }));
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
    fireEvent.click(screen.getByRole('button', { name: /import game/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /pgn/i }), {
      target: { value: `[White "P1"]\n[Black "P2"]\n[Result "*"]\n\n1. e4 e5 *` },
    });
    fireEvent.click(screen.getByRole('button', { name: /load pgn/i }));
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
    fireEvent.click(screen.getByRole('button', { name: /import game/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /pgn/i }), {
      target: {
        value: `[White "White"]\n[Black "Black"]\n[Result "1-0"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0`,
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /load pgn/i }));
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
    fireEvent.click(screen.getByRole('button', { name: /import game/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /pgn/i }), {
      target: {
        value: `[White "White"]\n[Black "Black"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1`,
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /load pgn/i }));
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
    fireEvent.click(screen.getByRole('button', { name: /import game/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /pgn/i }), {
      target: { value: `[White "W"]\n[Black "B"]\n[Result "*"]\n\n1. e4 e5 *` },
    });
    fireEvent.click(screen.getByRole('button', { name: /load pgn/i }));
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
    fireEvent.click(screen.getByRole('button', { name: /import game/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /pgn/i }), {
      target: {
        value: `[White "Alice"]\n[Black "Bob"]\n[WhiteElo "1850"]\n[BlackElo "1700"]\n[Result "*"]\n\n1. e4 e5 *`,
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /load pgn/i }));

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
      fireEvent.click(screen.getByRole('button', { name: /import game/i }));
      fireEvent.change(screen.getByRole('textbox', { name: /pgn/i }), {
        target: {
          value: `[White "Alice"]\n[Black "Bob"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 *`,
        },
      });
      fireEvent.click(screen.getByRole('button', { name: /load pgn/i }));

      fireEvent.keyDown(window, { key: 'ArrowRight' });
      expect(scrollIntoViewSpy).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: /review game/i }));
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /review game/i })).toBeInTheDocument();
        expect(screen.getByTestId('accuracy-card-white')).toBeInTheDocument();
      });

      // Click White Miss count -> jumps directly to 2. Nf3 (ply 3)
      fireEvent.click(screen.getByRole('button', { name: /jump to white miss/i }));
      expect(screen.getByRole('button', { name: /Nf3/i })).toHaveAttribute('aria-current', 'step');
      expect(screen.getByTestId('move-commentary')).toHaveTextContent('2. Nf3');

      // Click Black Blunder count -> jumps directly to 1...e5 (ply 2)
      fireEvent.click(screen.getByRole('button', { name: /jump to black blunder/i }));
      expect(screen.getByRole('button', { name: /e5/i })).toHaveAttribute('aria-current', 'step');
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
    fireEvent.click(screen.getByRole('button', { name: /import game/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /pgn/i }), {
      target: { value: `[White "Alice"]\n[Black "Bob"]\n[Result "*"]\n\n1. e4 e5 *` },
    });
    fireEvent.click(screen.getByRole('button', { name: /load pgn/i }));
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
});
