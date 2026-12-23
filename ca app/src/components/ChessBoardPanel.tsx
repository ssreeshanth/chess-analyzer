import { useMemo, type CSSProperties, type ReactNode } from 'react';
import type { PieceSymbol } from 'chess.js';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';
import { Chessboard, type Arrow, type ChessboardOptions } from 'react-chessboard';
import { getMaterialSummary, type MaterialSummary } from '../analysis/material';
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

export interface BoardPlayersInfo {
  whiteName: string;
  blackName: string;
  whiteElo?: string;
  blackElo?: string;
}

export interface ChessBoardPanelProps {
  fen: string;
  orientation: 'white' | 'black';
  players?: BoardPlayersInfo;
  currentPly?: PlyAnalysis | null;
  highlightMove?: { from: string; to: string } | null;
  bestMoveUciOverride?: string | null;
  threatMoveUci?: string | null;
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

const CAPTURED_PIECE_GLYPHS: Partial<Record<PieceSymbol, string>> = {
  q: '♛',
  r: '♜',
  b: '♝',
  n: '♞',
  p: '♟',
};

const EMPTY_MATERIAL_SUMMARY: MaterialSummary = {
  whiteCaptured: [],
  blackCaptured: [],
  advantage: 0,
};

interface PlayerBarProps {
  testId: 'player-bar-top' | 'player-bar-bottom';
  side: 'White' | 'Black';
  name: string;
  elo?: string;
  isWhite: boolean;
  material: MaterialSummary;
}

function PlayerBar({ testId, side, name, elo, isWhite, material }: PlayerBarProps) {
  const captured = isWhite ? material.whiteCaptured : material.blackCaptured;
  const capturedGlyphs = captured.map((piece) => CAPTURED_PIECE_GLYPHS[piece] ?? '').join('');
  const advantageValue = isWhite
    ? material.advantage > 0
      ? material.advantage
      : null
    : material.advantage < 0
      ? Math.abs(material.advantage)
      : null;

  return (
    <div
      data-testid={testId}
      className="flex items-center justify-between gap-2 rounded-md border border-[#312e2b] bg-[#262421] px-2.5 py-1.5 text-xs"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={`inline-block h-3 w-3 shrink-0 rounded-xs border border-[#56524c] ${
            isWhite ? 'bg-[#f0ece6]' : 'bg-[#1f1e1c]'
          }`}
          aria-hidden="true"
        />
        <span className="shrink-0 rounded bg-[#312e2b] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#bab5ad]">
          {side}
        </span>
        <span className="truncate font-semibold text-[#f0ece6]">{name}</span>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {capturedGlyphs ? (
          <span
            data-testid={isWhite ? 'captured-pieces-white' : 'captured-pieces-black'}
            className="text-xs leading-none tracking-tight text-[#bab5ad]"
          >
            {capturedGlyphs}
          </span>
        ) : null}
        {advantageValue !== null ? (
          <span
            data-testid={isWhite ? 'material-advantage-white' : 'material-advantage-black'}
            className="rounded bg-[#312e2b] px-1 py-0.5 font-mono text-[10px] font-semibold text-[#f0ece6]"
          >
            +{advantageValue}
          </span>
        ) : null}
        {elo ? (
          <span className="shrink-0 font-mono text-[11px] text-[#bab5ad]">
            {elo}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Responsive chessboard panel with move square highlights, best-move arrow,
 * destination-square classification badge, Practice Mistakes banner, and
 * transport controls.
 */
export function ChessBoardPanel({
  fen,
  orientation,
  players,
  currentPly,
  highlightMove,
  bestMoveUciOverride,
  threatMoveUci,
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
  const topPlayer = players
    ? orientation === 'white'
      ? { side: 'Black' as const, name: players.blackName, elo: players.blackElo, isWhite: false }
      : { side: 'White' as const, name: players.whiteName, elo: players.whiteElo, isWhite: true }
    : null;
  const bottomPlayer = players
    ? orientation === 'white'
      ? { side: 'White' as const, name: players.whiteName, elo: players.whiteElo, isWhite: true }
      : { side: 'Black' as const, name: players.blackName, elo: players.blackElo, isWhite: false }
    : null;
  const isPracticeActive = Boolean(practicePrompt);
  const bestMoveUci =
    bestMoveUciOverride !== undefined
      ? bestMoveUciOverride
      : currentPly?.evalBefore[0]?.bestMoveUci;

  const material = useMemo(() => {
    try {
      return getMaterialSummary(fen);
    } catch {
      return EMPTY_MATERIAL_SUMMARY;
    }
  }, [fen]);

  const showArrow = practicePrompt ? Boolean(showHintArrow) : showBestMoveArrow;
  const arrows: Arrow[] = [];
  if (showArrow && bestMoveUci && bestMoveUci.length >= 4) {
    arrows.push({
      startSquare: bestMoveUci.slice(0, 2),
      endSquare: bestMoveUci.slice(2, 4),
      color: 'rgba(150, 188, 75, 0.8)',
    });
  }
  if (!isPracticeActive && threatMoveUci && threatMoveUci.length >= 4) {
    arrows.push({
      startSquare: threatMoveUci.slice(0, 2),
      endSquare: threatMoveUci.slice(2, 4),
      color: 'rgba(202, 52, 49, 0.78)',
    });
  }

  const activeHighlight = !isPracticeActive
    ? (highlightMove ?? (currentPly ? { from: currentPly.from, to: currentPly.to } : null))
    : null;

  const squareStyles: Record<string, CSSProperties> = activeHighlight
    ? {
        [activeHighlight.from]: { backgroundColor: 'rgba(247, 198, 49, 0.35)' },
        [activeHighlight.to]: { backgroundColor: 'rgba(247, 198, 49, 0.35)' },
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

      {topPlayer && (
        <PlayerBar
          testId="player-bar-top"
          side={topPlayer.side}
          name={topPlayer.name}
          elo={topPlayer.elo}
          isWhite={topPlayer.isWhite}
          material={material}
        />
      )}

      <div className="flex w-full items-stretch gap-2">
        {evalBar ? <div className="flex shrink-0 self-stretch">{evalBar}</div> : null}
        <div
          data-testid="board-square-wrapper"
          className="relative aspect-square min-w-0 flex-1 touch-none rounded shadow-lg"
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

      {bottomPlayer && (
        <PlayerBar
          testId="player-bar-bottom"
          side={bottomPlayer.side}
          name={bottomPlayer.name}
          elo={bottomPlayer.elo}
          isWhite={bottomPlayer.isWhite}
          material={material}
        />
      )}

      <div className="flex items-center justify-between gap-1.5 rounded-md bg-[#262421] p-1.5">
        <div className="flex flex-1 items-center gap-1.5">
          <button
            type="button"
            aria-label="First move"
            title="First move (Home)"
            onClick={onFirst}
            disabled={!canPrev}
            className="flex min-h-[44px] flex-1 items-center justify-center rounded bg-[#312e2b] py-2 text-[#f0ece6] transition-colors hover:bg-[#3d3935] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronsLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Previous move"
            title="Previous move (Left Arrow)"
            onClick={onPrev}
            disabled={!canPrev}
            className="flex min-h-[44px] flex-1 items-center justify-center rounded bg-[#312e2b] py-2 text-[#f0ece6] transition-colors hover:bg-[#3d3935] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Next move"
            title="Next move (Right Arrow)"
            onClick={onNext}
            disabled={!canNext}
            className="flex min-h-[44px] flex-1 items-center justify-center rounded bg-[#312e2b] py-2 text-[#f0ece6] transition-colors hover:bg-[#3d3935] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Last move"
            title="Last move (End)"
            onClick={onLast}
            disabled={!canNext}
            className="flex min-h-[44px] flex-1 items-center justify-center rounded bg-[#312e2b] py-2 text-[#f0ece6] transition-colors hover:bg-[#3d3935] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronsRight className="h-4 w-4" />
          </button>
        </div>
        <button
          type="button"
          aria-label="Flip board"
          title="Flip board"
          onClick={onFlip}
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded bg-[#312e2b] px-3 py-2 text-[#f0ece6] transition-colors hover:bg-[#3d3935]"
        >
          <ArrowUpDown className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
