import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CLASSIFICATION_META,
  type EngineLine,
  type MoveClassification,
  type PlyAnalysis,
} from '../types/chess';
import { KeyMomentsStrip } from './KeyMomentsStrip';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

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

describe('KeyMomentsStrip', () => {
  it('renders null when plies is empty', () => {
    const { container } = render(
      <KeyMomentsStrip
        plies={[]}
        currentPlyIndex={0}
        analysisSide="both"
        onSelectPly={vi.fn()}
      />,
    );

    expect(container.firstChild).toBeNull();
    expect(screen.queryByTestId('key-moments-strip')).not.toBeInTheDocument();
  });

  it('extracts brilliant, great, miss, and blunder plies and excludes mistake when >= 3 primary moments exist', () => {
    const plies: PlyAnalysis[] = [
      makePly({ ply: 1, moveNumber: 1, moveSan: 'e4', color: 'w', classification: 'book' }),
      makePly({ ply: 2, moveNumber: 1, moveSan: 'e5', color: 'b', classification: 'mistake' }),
      makePly({ ply: 27, moveNumber: 14, moveSan: 'Bxf7+', color: 'w', classification: 'brilliant' }),
      makePly({ ply: 28, moveNumber: 14, moveSan: 'Kxf7', color: 'b', classification: 'great' }),
      makePly({ ply: 35, moveNumber: 18, moveSan: 'Qh5', color: 'w', classification: 'miss' }),
      makePly({ ply: 40, moveNumber: 20, moveSan: 'Re8', color: 'b', classification: 'blunder' }),
    ];

    render(
      <KeyMomentsStrip
        plies={plies}
        currentPlyIndex={27}
        analysisSide="both"
        onSelectPly={vi.fn()}
      />,
    );

    const strip = screen.getByTestId('key-moments-strip');
    expect(strip).toBeInTheDocument();

    expect(screen.getByRole('button', { name: /14\. Bxf7\+/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /14\.\.\. Kxf7/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /18\. Qh5/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /20\.\.\. Re8/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /1\.\.\. e5/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /1\. e4/ })).not.toBeInTheDocument();
  });

  it('includes mistake plies when fewer than 3 primary key moments exist', () => {
    const plies: PlyAnalysis[] = [
      makePly({ ply: 1, moveNumber: 1, moveSan: 'e4', color: 'w', classification: 'best' }),
      makePly({ ply: 5, moveNumber: 3, moveSan: 'Bc4', color: 'w', classification: 'mistake' }),
      makePly({ ply: 10, moveNumber: 5, moveSan: 'Nc6', color: 'b', classification: 'blunder' }),
      makePly({ ply: 12, moveNumber: 6, moveSan: 'd6', color: 'b', classification: 'inaccuracy' }),
    ];

    render(
      <KeyMomentsStrip
        plies={plies}
        currentPlyIndex={0}
        analysisSide="both"
        onSelectPly={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /3\. Bc4/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /5\.\.\. Nc6/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /6\.\.\. d6/ })).not.toBeInTheDocument();
  });

  it('filters key moments by analysisSide and shows a clean note when none exist for that side', () => {
    const plies: PlyAnalysis[] = [
      makePly({ ply: 1, moveNumber: 1, moveSan: 'e4', color: 'w', classification: 'best' }),
      makePly({ ply: 2, moveNumber: 1, moveSan: 'e5', color: 'b', classification: 'blunder' }),
      makePly({ ply: 4, moveNumber: 2, moveSan: 'Qh4', color: 'b', classification: 'mistake' }),
    ];

    const { rerender } = render(
      <KeyMomentsStrip
        plies={plies}
        currentPlyIndex={0}
        analysisSide="b"
        onSelectPly={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /1\.\.\. e5/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /2\.\.\. Qh4/ })).toBeInTheDocument();

    rerender(
      <KeyMomentsStrip
        plies={plies}
        currentPlyIndex={0}
        analysisSide="w"
        onSelectPly={vi.fn()}
      />,
    );

    expect(screen.getByTestId('key-moments-strip')).toBeInTheDocument();
    expect(screen.getByText('No key moments for White.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('highlights the active ply, renders classification badge metadata, and calls onSelectPly when clicked', () => {
    const onSelectPly = vi.fn();
    const classifications: MoveClassification[] = ['brilliant', 'blunder'];
    const plies: PlyAnalysis[] = [
      makePly({
        ply: 27,
        moveNumber: 14,
        moveSan: 'Bxf7+',
        color: 'w',
        classification: classifications[0],
      }),
      makePly({
        ply: 32,
        moveNumber: 16,
        moveSan: 'Kg8',
        color: 'b',
        classification: classifications[1],
      }),
    ];

    render(
      <KeyMomentsStrip
        plies={plies}
        currentPlyIndex={27}
        analysisSide="both"
        onSelectPly={onSelectPly}
      />,
    );

    const activeBtn = screen.getByRole('button', { name: /14\. Bxf7\+/ });
    const inactiveBtn = screen.getByRole('button', { name: /16\.\.\. Kg8/ });

    expect(activeBtn).toHaveAttribute('aria-current', 'step');
    expect(inactiveBtn).not.toHaveAttribute('aria-current');

    const brilliantBadge = screen.getByText(CLASSIFICATION_META.brilliant.symbol);
    expect(brilliantBadge).toHaveStyle({ backgroundColor: CLASSIFICATION_META.brilliant.color });

    const blunderBadge = screen.getByText(CLASSIFICATION_META.blunder.symbol);
    expect(blunderBadge).toHaveStyle({ backgroundColor: CLASSIFICATION_META.blunder.color });

    fireEvent.click(inactiveBtn);
    expect(onSelectPly).toHaveBeenCalledTimes(1);
    expect(onSelectPly).toHaveBeenCalledWith(32);
  });
});
