import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLASSIFICATION_META, type EngineLine, type PlyAnalysis } from '../types/chess';
import { ChessBoardPanel } from './ChessBoardPanel';
import { EvalBar } from './EvalBar';
import { EvalGraph } from './EvalGraph';

afterEach(() => {
  cleanup();
});

function makeEvalLine(overrides: Partial<EngineLine> = {}): EngineLine {
  return {
    pvIndex: 1,
    bestMoveUci: 'e2e4',
    scoreCp: 0,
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
    evalBefore: [makeEvalLine({ bestMoveUci: 'e2e4', scoreCp: 30 })],
    evalAfter: [makeEvalLine({ bestMoveUci: 'e7e5', scoreCp: 25 })],
    winProbBefore: 52,
    winProbAfter: 52,
    whiteWinProbAfter: 52,
    accuracy: 100,
    classification: 'best',
    ...overrides,
  };
}

describe('EvalBar', () => {
  it('displays +1.5 for scoreCp 150, M3 for mateIn 3, and 0.0 for scoreCp 0', () => {
    const { rerender } = render(
      <EvalBar evalLine={makeEvalLine({ scoreCp: 150 })} orientation="white" />,
    );
    expect(screen.getByText('+1.5')).toBeInTheDocument();

    rerender(
      <EvalBar evalLine={makeEvalLine({ scoreCp: null, mateIn: 3 })} orientation="white" />,
    );
    expect(screen.getByText('M3')).toBeInTheDocument();

    rerender(<EvalBar evalLine={makeEvalLine({ scoreCp: 0 })} orientation="white" />);
    expect(screen.getByText('0.0')).toBeInTheDocument();
  });

  it('displays negative centipawns and negative mate evaluations cleanly', () => {
    const { rerender } = render(
      <EvalBar evalLine={makeEvalLine({ scoreCp: -240 })} orientation="black" />,
    );
    expect(screen.getByText('-2.4')).toBeInTheDocument();

    rerender(
      <EvalBar evalLine={makeEvalLine({ scoreCp: null, mateIn: -2 })} orientation="black" />,
    );
    expect(screen.getByText('M2')).toBeInTheDocument();
  });

  it('inverts the white evaluation fill anchor when board orientation flips', () => {
    const { rerender } = render(
      <EvalBar evalLine={makeEvalLine({ scoreCp: 150 })} orientation="white" />,
    );
    expect(screen.getByTestId('eval-bar-white')).toHaveClass('bottom-0');

    rerender(<EvalBar evalLine={makeEvalLine({ scoreCp: 150 })} orientation="black" />);
    expect(screen.getByTestId('eval-bar-white')).toHaveClass('top-0');
  });
});

describe('ChessBoardPanel', () => {
  const defaultProps = {
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    orientation: 'white' as const,
    currentPly: makePly({ to: 'e4', classification: 'brilliant' }),
    showBestMoveArrow: true,
    onFlip: vi.fn(),
    onFirst: vi.fn(),
    onPrev: vi.fn(),
    onNext: vi.fn(),
    onLast: vi.fn(),
    canPrev: true,
    canNext: true,
  };

  it('renders the classification badge symbol and color anchored on the destination square', () => {
    const { rerender } = render(<ChessBoardPanel {...defaultProps} />);

    const badge = screen.getByTestId('classification-badge');
    const meta = CLASSIFICATION_META.brilliant;
    expect(badge).toHaveTextContent(meta.symbol);
    expect(badge).toHaveStyle({ backgroundColor: meta.color });
    // e4 in white orientation: file e (col 4 -> right edge 62.5%), rank 4 (row 4 -> top 50%)
    expect(badge).toHaveStyle({ left: '62.5%', top: '50%' });

    rerender(<ChessBoardPanel {...defaultProps} orientation="black" />);
    const flippedBadge = screen.getByTestId('classification-badge');
    // e4 in black orientation: col = 7 - 4 = 3 (right edge 50%), row = 3 (top 37.5%)
    expect(flippedBadge).toHaveStyle({ left: '50%', top: '37.5%' });
  });

  it('highlights from/to squares and renders best-move arrow unless hidden or in practice mode', () => {
    const { container, rerender } = render(<ChessBoardPanel {...defaultProps} />);

    const e2Highlight = container.querySelector('[data-square="e2"] > div');
    const e4Highlight = container.querySelector('[data-square="e4"] > div');
    expect(e2Highlight).toHaveStyle({ backgroundColor: 'rgba(247, 198, 49, 0.35)' });
    expect(e4Highlight).toHaveStyle({ backgroundColor: 'rgba(247, 198, 49, 0.35)' });
    expect(
      container.querySelector('[fill="rgba(150, 188, 75, 0.8)"], [stroke="rgba(150, 188, 75, 0.8)"]'),
    ).not.toBeNull();

    rerender(<ChessBoardPanel {...defaultProps} showBestMoveArrow={false} />);
    expect(
      container.querySelector('[fill="rgba(150, 188, 75, 0.8)"], [stroke="rgba(150, 188, 75, 0.8)"]'),
    ).toBeNull();

    rerender(
      <ChessBoardPanel
        {...defaultProps}
        showBestMoveArrow={true}
        practicePrompt={{ promptText: 'Find the best move!' }}
      />,
    );
    expect(
      container.querySelector('[fill="rgba(150, 188, 75, 0.8)"], [stroke="rgba(150, 188, 75, 0.8)"]'),
    ).toBeNull();
    expect(container.querySelector('[data-square="e2"] > div')).not.toHaveStyle({
      backgroundColor: 'rgba(247, 198, 49, 0.35)',
    });
  });

  it('hides the classification badge during an active Practice Mistakes prompt', () => {
    render(
      <ChessBoardPanel
        {...defaultProps}
        practicePrompt={{
          promptText: 'Find a better move for White!',
          feedback: { type: 'retry', message: 'Not quite, try again.' },
        }}
      />,
    );

    expect(screen.queryByTestId('classification-badge')).not.toBeInTheDocument();
    expect(screen.getByText('Find a better move for White!')).toBeInTheDocument();
    expect(screen.getByText('Not quite, try again.')).toBeInTheDocument();
  });

  it('keeps the hint arrow visible when showHintArrow is true even after retry feedback, and hides it when false', () => {
    const { container, rerender } = render(
      <ChessBoardPanel
        {...defaultProps}
        showBestMoveArrow={false}
        showHintArrow={true}
        practicePrompt={{
          promptText: 'Find the best move!',
          feedback: { type: 'retry', message: 'Not the best move — try again or click Show Best.' },
        }}
      />,
    );

    expect(
      container.querySelector('[fill="rgba(150, 188, 75, 0.8)"], [stroke="rgba(150, 188, 75, 0.8)"]'),
    ).not.toBeNull();

    rerender(
      <ChessBoardPanel
        {...defaultProps}
        showBestMoveArrow={true}
        showHintArrow={false}
        practicePrompt={{
          promptText: 'Find the best move!',
          feedback: { type: 'correct', message: 'Great!' },
        }}
      />,
    );

    expect(
      container.querySelector('[fill="rgba(150, 188, 75, 0.8)"], [stroke="rgba(150, 188, 75, 0.8)"]'),
    ).toBeNull();
  });

  it('renders evalBar only alongside the square board wrapper, avoids clipping outer-file badges, and uses dark text on inaccuracy badges', () => {
    render(
      <ChessBoardPanel
        {...defaultProps}
        evalBar={<EvalBar evalLine={makeEvalLine({ scoreCp: 120 })} orientation="white" />}
        currentPly={makePly({ to: 'h4', classification: 'inaccuracy' })}
      />,
    );

    const wrapper = screen.getByTestId('board-square-wrapper');
    expect(wrapper).not.toHaveClass('overflow-hidden');
    expect(wrapper.parentElement).toContainElement(screen.getByTestId('eval-bar'));
    expect(wrapper.parentElement).not.toContainElement(
      screen.getByRole('button', { name: /flip/i }),
    );

    const badge = screen.getByTestId('classification-badge');
    expect(badge).toHaveStyle({ left: '100%' });
    expect(badge).toHaveClass('text-[#1f1e1c]');
  });

  it('wires Flip, First, Prev, Next, and Last buttons to callbacks and respects disabled states', () => {
    const onFlip = vi.fn();
    const onFirst = vi.fn();
    const onPrev = vi.fn();
    const onNext = vi.fn();
    const onLast = vi.fn();

    const { rerender } = render(
      <ChessBoardPanel
        {...defaultProps}
        onFlip={onFlip}
        onFirst={onFirst}
        onPrev={onPrev}
        onNext={onNext}
        onLast={onLast}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /first/i }));
    fireEvent.click(screen.getByRole('button', { name: /previous/i }));
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    fireEvent.click(screen.getByRole('button', { name: /last/i }));
    fireEvent.click(screen.getByRole('button', { name: /flip/i }));

    expect(onFirst).toHaveBeenCalledTimes(1);
    expect(onPrev).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(onLast).toHaveBeenCalledTimes(1);
    expect(onFlip).toHaveBeenCalledTimes(1);

    rerender(
      <ChessBoardPanel
        {...defaultProps}
        canPrev={false}
        canNext={false}
      />,
    );

    expect(screen.getByRole('button', { name: /first/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /previous/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /next/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /last/i })).toBeDisabled();
  });

  it('renders top and bottom player bars identifying White and Black for the current orientation', () => {
    const players = {
      whiteName: 'Paul Morphy',
      blackName: 'Duke Karl',
      whiteElo: '2450',
      blackElo: '1900',
    };

    const { rerender } = render(
      <ChessBoardPanel {...defaultProps} orientation="white" players={players} />,
    );

    expect(screen.getByTestId('player-bar-top')).toHaveTextContent(/Black/i);
    expect(screen.getByTestId('player-bar-top')).toHaveTextContent(/Duke Karl/);
    expect(screen.getByTestId('player-bar-top')).toHaveTextContent(/1900/);
    expect(screen.getByTestId('player-bar-bottom')).toHaveTextContent(/White/i);
    expect(screen.getByTestId('player-bar-bottom')).toHaveTextContent(/Paul Morphy/);
    expect(screen.getByTestId('player-bar-bottom')).toHaveTextContent(/2450/);

    rerender(<ChessBoardPanel {...defaultProps} orientation="black" players={players} />);

    expect(screen.getByTestId('player-bar-top')).toHaveTextContent(/White/i);
    expect(screen.getByTestId('player-bar-top')).toHaveTextContent(/Paul Morphy/);
    expect(screen.getByTestId('player-bar-bottom')).toHaveTextContent(/Black/i);
    expect(screen.getByTestId('player-bar-bottom')).toHaveTextContent(/Duke Karl/);
  });

  it('supports highlightMove and bestMoveUciOverride when exploring off-book moves without currentPly', () => {
    const { container } = render(
      <ChessBoardPanel
        {...defaultProps}
        currentPly={null}
        highlightMove={{ from: 'g1', to: 'f3' }}
        bestMoveUciOverride="b8c6"
        showBestMoveArrow={true}
      />,
    );

    expect(screen.queryByTestId('classification-badge')).not.toBeInTheDocument();
    expect(container.querySelector('[data-square="g1"] > div')).toHaveStyle({
      backgroundColor: 'rgba(247, 198, 49, 0.35)',
    });
    expect(container.querySelector('[data-square="f3"] > div')).toHaveStyle({
      backgroundColor: 'rgba(247, 198, 49, 0.35)',
    });
    expect(
      container.querySelector('[fill="rgba(150, 188, 75, 0.8)"], [stroke="rgba(150, 188, 75, 0.8)"]'),
    ).not.toBeNull();
  });

  it('displays captured pieces and material advantage on the correct player bars for both orientations', () => {
    const players = {
      whiteName: 'White Player',
      blackName: 'Black Player',
      whiteElo: '2000',
      blackElo: '1950',
    };
    // White is missing a knight (3); Black is missing a queen (9) and a pawn (1).
    // White captured: q, p -> advantage = +7 (9 + 1 - 3).
    // Black captured: n.
    const fenWhiteAhead = 'rnb1kbnr/pppp1ppp/8/8/8/8/PPPPPPPP/RNBQKB1R w KQkq - 0 1';

    const { rerender } = render(
      <ChessBoardPanel
        {...defaultProps}
        fen={fenWhiteAhead}
        orientation="white"
        players={players}
      />,
    );

    const topBarWhite = screen.getByTestId('player-bar-top');
    const bottomBarWhite = screen.getByTestId('player-bar-bottom');

    const blackCaptured = screen.getByTestId('captured-pieces-black');
    const whiteCaptured = screen.getByTestId('captured-pieces-white');
    const whiteAdvantage = screen.getByTestId('material-advantage-white');

    expect(topBarWhite).toContainElement(blackCaptured);
    expect(blackCaptured).toHaveTextContent('♞');
    expect(screen.queryByTestId('material-advantage-black')).not.toBeInTheDocument();

    expect(bottomBarWhite).toContainElement(whiteCaptured);
    expect(bottomBarWhite).toContainElement(whiteAdvantage);
    expect(whiteCaptured).toHaveTextContent('♛♟');
    expect(whiteAdvantage).toHaveTextContent('+7');

    // Flip orientation -> White bar moves to top, Black bar moves to bottom
    rerender(
      <ChessBoardPanel
        {...defaultProps}
        fen={fenWhiteAhead}
        orientation="black"
        players={players}
      />,
    );

    expect(screen.getByTestId('player-bar-top')).toContainElement(
      screen.getByTestId('captured-pieces-white'),
    );
    expect(screen.getByTestId('player-bar-top')).toContainElement(
      screen.getByTestId('material-advantage-white'),
    );
    expect(screen.getByTestId('player-bar-bottom')).toContainElement(
      screen.getByTestId('captured-pieces-black'),
    );

    // Black ahead: White is missing a rook (5), Black has all pieces -> advantage = -5
    const fenBlackAhead = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1';
    rerender(
      <ChessBoardPanel
        {...defaultProps}
        fen={fenBlackAhead}
        orientation="white"
        players={players}
      />,
    );

    expect(screen.getByTestId('player-bar-top')).toContainElement(
      screen.getByTestId('material-advantage-black'),
    );
    expect(screen.getByTestId('material-advantage-black')).toHaveTextContent('+5');
    expect(screen.queryByTestId('material-advantage-white')).not.toBeInTheDocument();
  });

  it('renders a crimson threat arrow alongside the best-move arrow and hides it in practice mode', () => {
    const { container, rerender } = render(
      <ChessBoardPanel
        {...defaultProps}
        showBestMoveArrow={true}
        threatMoveUci="d8h4"
      />,
    );

    expect(
      container.querySelector('[fill="rgba(150, 188, 75, 0.8)"], [stroke="rgba(150, 188, 75, 0.8)"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[fill="rgba(202, 52, 49, 0.78)"], [stroke="rgba(202, 52, 49, 0.78)"]'),
    ).not.toBeNull();

    // Threat arrow remains visible even when showBestMoveArrow is false
    rerender(
      <ChessBoardPanel
        {...defaultProps}
        showBestMoveArrow={false}
        threatMoveUci="d8h4"
      />,
    );
    expect(
      container.querySelector('[fill="rgba(150, 188, 75, 0.8)"], [stroke="rgba(150, 188, 75, 0.8)"]'),
    ).toBeNull();
    expect(
      container.querySelector('[fill="rgba(202, 52, 49, 0.78)"], [stroke="rgba(202, 52, 49, 0.78)"]'),
    ).not.toBeNull();

    // Practice mode hides the threat arrow
    rerender(
      <ChessBoardPanel
        {...defaultProps}
        showBestMoveArrow={true}
        threatMoveUci="d8h4"
        practicePrompt={{ promptText: 'Find the best move!' }}
      />,
    );
    expect(
      container.querySelector('[fill="rgba(202, 52, 49, 0.78)"], [stroke="rgba(202, 52, 49, 0.78)"]'),
    ).toBeNull();
  });

  it('applies touch-none on board-square-wrapper and 44px minimum touch targets on transport buttons', () => {
    render(<ChessBoardPanel {...defaultProps} />);

    expect(screen.getByTestId('board-square-wrapper')).toHaveClass('touch-none');
    expect(screen.getByRole('button', { name: /first/i })).toHaveClass('min-h-[44px]');
    expect(screen.getByRole('button', { name: /previous/i })).toHaveClass('min-h-[44px]');
    expect(screen.getByRole('button', { name: /next/i })).toHaveClass('min-h-[44px]');
    expect(screen.getByRole('button', { name: /last/i })).toHaveClass('min-h-[44px]');
    expect(screen.getByRole('button', { name: /flip/i })).toHaveClass('min-h-[44px]');
  });
});

describe('EvalGraph', () => {
  it('renders the evaluation graph container for analyzed plies and ignores empty clicks', () => {
    const plies = [
      makePly({ ply: 1, whiteWinProbAfter: 54 }),
      makePly({ ply: 2, moveSan: 'e5', color: 'b', whiteWinProbAfter: 50 }),
      makePly({ ply: 3, moveNumber: 2, moveSan: 'Qh5', whiteWinProbAfter: 41 }),
    ];
    const onSelectPly = vi.fn();

    render(<EvalGraph plies={plies} currentPlyIndex={2} onSelectPly={onSelectPly} />);

    const graph = screen.getByTestId('eval-graph');
    expect(graph).toBeInTheDocument();
    fireEvent.click(graph);
    expect(onSelectPly).not.toHaveBeenCalled();
  });
});
