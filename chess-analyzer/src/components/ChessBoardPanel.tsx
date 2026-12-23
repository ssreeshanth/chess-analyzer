import type { CSSProperties, ReactNode } from 'react';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';
import { Chessboard, type Arrow, type ChessboardOptions } from 'react-chessboard';
import {
  CLASSIFICATION_META,
  getClassificationBadgeTextColor,
  type PlyAnalysis,
} from '../types/chess';

export interface PracticePromptState {
  promptText: string;
  feedback?: {
    type: 'correct' | 'retry' | 'hint';
    message: string;
  } | null;
}

export interface ChessBoardPanelProps {
  fen: string;
  orientation: 'white' | 'black';
  currentPly?: PlyAnalysis | null;
  showBestMoveArrow: boolean;
  showHintArrow?: boolean;
  evalBar?: ReactNode;
  practicePrompt?: PracticePromptState | null;
  onPieceDrop?: (sourceSquare: string, targetSquare: string) => boolean;
  onFlip: () => void;
  onFirst: () => void;
  onPrev: () => void;
  onNext: () => void;
  onLast: () => void;
  canPrev: boolean;
  canNext: boolean;
}

function getSquareBadgeAnchor(
  square: string,
  orientation: 'white' | 'black',
): { left: string; top: string } | null {
  if (!/^[a-h][1-8]$/.test(square)) {
    return null;
  }
  const fileIndex = square.charCodeAt(0) - 97;
  const rankIndex = Number(square[1]) - 1;

  const col = orientation === 'white' ? fileIndex : 7 - fileIndex;
  const row = orientation === 'white' ? 7 - rankIndex : rankIndex;

  return {
    left: `${(col + 1) * 12.5}%`,
    top: `${row * 12.5}%`,
  };
}

const FEEDBACK_STYLES: Record<'correct' | 'retry' | 'hint', string> = {
  correct: 'border-[#96bc4b]/60 bg-[#96bc4b]/15 text-[#b6dc6b]',
  retry: 'border-[#e6912c]/60 bg-[#e6912c]/15 text-[#f6b15c]',
  hint: 'border-[#5c8bb0]/60 bg-[#5c8bb0]/15 text-[#8bb8db]',
};

/**
 * Responsive chessboard panel with move square highlights, best-move arrow,
 * destination-square classification badge, Practice Mistakes banner, and
 * transport controls.
 */
export function ChessBoardPanel({
  fen,
  orientation,
  currentPly,
  showBestMoveArrow,
  showHintArrow = false,
  evalBar,
  practicePrompt,
  onPieceDrop,
  onFlip,
  onFirst,
  onPrev,
  onNext,
  onLast,
  canPrev,
  canNext,
}: ChessBoardPanelProps) {
  const isPracticeActive = Boolean(practicePrompt);
  const bestMoveUci = currentPly?.evalBefore[0]?.bestMoveUci;

  const showArrow = practicePrompt ? Boolean(showHintArrow) : showBestMoveArrow;
  const arrows: Arrow[] =
    showArrow &&
    bestMoveUci &&
    bestMoveUci.length >= 4
      ? [
          {
            startSquare: bestMoveUci.slice(0, 2),
            endSquare: bestMoveUci.slice(2, 4),
            color: 'rgba(150, 188, 75, 0.8)',
          },
        ]
      : [];

  const squareStyles: Record<string, CSSProperties> =
    currentPly && !isPracticeActive
      ? {
          [currentPly.from]: { backgroundColor: 'rgba(247, 198, 49, 0.35)' },
          [currentPly.to]: { backgroundColor: 'rgba(247, 198, 49, 0.35)' },
        }
      : {};

  const badgeMeta =
    currentPly && !isPracticeActive ? CLASSIFICATION_META[currentPly.classification] : null;
  const badgeAnchor =
    currentPly && !isPracticeActive ? getSquareBadgeAnchor(currentPly.to, orientation) : null;

  const boardOptions: ChessboardOptions = {
    position: fen,
    boardOrientation: orientation,
    arrows,
    squareStyles,
    allowDragging: Boolean(onPieceDrop),
    allowDrawingArrows: false,
    darkSquareStyle: { backgroundColor: '#769656' },
    lightSquareStyle: { backgroundColor: '#eeeed2' },
    boardStyle: { borderRadius: '4px', overflow: 'hidden' },
    onPieceDrop: onPieceDrop
      ? ({ sourceSquare, targetSquare }) => {
          if (!targetSquare) {
            return false;
          }
          return onPieceDrop(sourceSquare, targetSquare);
        }
      : undefined,
  };

  return (
    <div className="flex w-full flex-col gap-2">
      {practicePrompt && (
        <div className="rounded-md border border-[#3c3834] bg-[#262421] px-3 py-2 text-sm">
          <div className="font-medium text-[#f0ece6]">{practicePrompt.promptText}</div>
          {practicePrompt.feedback && (
            <div
              className={`mt-1.5 rounded border px-2.5 py-1 text-xs font-medium ${
                FEEDBACK_STYLES[practicePrompt.feedback.type]
              }`}
            >
              {practicePrompt.feedback.message}
            </div>
          )}
        </div>
      )}

      <div className="flex w-full items-stretch gap-2">
        {evalBar ? <div className="flex shrink-0 self-stretch">{evalBar}</div> : null}
        <div
          data-testid="board-square-wrapper"
          className="relative aspect-square min-w-0 flex-1 rounded shadow-lg"
        >
          <Chessboard options={boardOptions} />
          {currentPly && badgeMeta && badgeAnchor && (
            <div
              data-testid="classification-badge"
              title={badgeMeta.label}
              className={`pointer-events-none absolute z-20 flex h-6 w-6 -translate-x-[85%] translate-y-[15%] items-center justify-center rounded-full border-2 border-[#1f1e1c] text-[11px] font-extrabold leading-none shadow-md ${getClassificationBadgeTextColor(currentPly.classification)}`}
              style={{
                left: badgeAnchor.left,
                top: badgeAnchor.top,
                backgroundColor: badgeMeta.color,
              }}
            >
              {badgeMeta.symbol}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-1.5 rounded-md bg-[#262421] p-1.5">
        <div className="flex flex-1 items-center gap-1.5">
          <button
            type="button"
            aria-label="First move"
            title="First move (Home)"
            onClick={onFirst}
            disabled={!canPrev}
            className="flex flex-1 items-center justify-center rounded bg-[#312e2b] py-2 text-[#f0ece6] transition-colors hover:bg-[#3d3935] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronsLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Previous move"
            title="Previous move (Left Arrow)"
            onClick={onPrev}
            disabled={!canPrev}
            className="flex flex-1 items-center justify-center rounded bg-[#312e2b] py-2 text-[#f0ece6] transition-colors hover:bg-[#3d3935] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Next move"
            title="Next move (Right Arrow)"
            onClick={onNext}
            disabled={!canNext}
            className="flex flex-1 items-center justify-center rounded bg-[#312e2b] py-2 text-[#f0ece6] transition-colors hover:bg-[#3d3935] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Last move"
            title="Last move (End)"
            onClick={onLast}
            disabled={!canNext}
            className="flex flex-1 items-center justify-center rounded bg-[#312e2b] py-2 text-[#f0ece6] transition-colors hover:bg-[#3d3935] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronsRight className="h-4 w-4" />
          </button>
        </div>
        <button
          type="button"
          aria-label="Flip board"
          title="Flip board"
          onClick={onFlip}
          className="flex items-center justify-center rounded bg-[#312e2b] px-3 py-2 text-[#f0ece6] transition-colors hover:bg-[#3d3935]"
        >
          <ArrowUpDown className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
