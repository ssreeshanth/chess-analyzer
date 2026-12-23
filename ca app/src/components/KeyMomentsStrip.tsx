import { useMemo } from 'react';
import {
  CLASSIFICATION_META,
  getClassificationBadgeTextColor,
  type AnalysisSide,
  type MoveClassification,
  type PlyAnalysis,
} from '../types/chess';

export interface KeyMomentsStripProps {
  plies: PlyAnalysis[];
  currentPlyIndex: number;
  analysisSide: AnalysisSide;
  onSelectPly: (plyIndex: number) => void;
}

const PRIMARY_KEY_CLASSIFICATIONS = new Set<MoveClassification>([
  'brilliant',
  'great',
  'miss',
  'blunder',
]);

function extractKeyMoments(
  plies: PlyAnalysis[],
  analysisSide: AnalysisSide,
): PlyAnalysis[] {
  const sidePlies =
    analysisSide === 'both'
      ? plies
      : plies.filter((ply) => ply.color === analysisSide);

  const primary = sidePlies.filter((ply) =>
    PRIMARY_KEY_CLASSIFICATIONS.has(ply.classification),
  );

  if (primary.length >= 3) {
    return primary;
  }

  return sidePlies.filter(
    (ply) =>
      PRIMARY_KEY_CLASSIFICATIONS.has(ply.classification) ||
      ply.classification === 'mistake',
  );
}

function formatMoveLabel(ply: PlyAnalysis): string {
  return ply.color === 'w'
    ? `${ply.moveNumber}. ${ply.moveSan}`
    : `${ply.moveNumber}... ${ply.moveSan}`;
}

function getEmptySideNote(analysisSide: AnalysisSide): string {
  if (analysisSide === 'w') {
    return 'No key moments for White.';
  }
  if (analysisSide === 'b') {
    return 'No key moments for Black.';
  }
  return 'No key moments in this game.';
}

/**
 * Compact scrollable horizontal strip of turning-point moves (brilliant, great,
 * miss, blunder, plus mistake fallback when fewer than 3 primary moments exist).
 */
export function KeyMomentsStrip({
  plies,
  currentPlyIndex,
  analysisSide,
  onSelectPly,
}: KeyMomentsStripProps) {
  const keyMoments = useMemo(
    () => extractKeyMoments(plies, analysisSide),
    [plies, analysisSide],
  );

  if (plies.length === 0) {
    return null;
  }

  return (
    <div
      data-testid="key-moments-strip"
      className="flex items-center gap-1.5 overflow-x-auto rounded-lg border border-[#312e2b] bg-[#262421] px-2.5 py-1.5"
    >
      <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-[#9b958d]">
        Key Moments
      </span>
      {keyMoments.length === 0 ? (
        <span className="text-xs text-[#9b958d]">
          {getEmptySideNote(analysisSide)}
        </span>
      ) : (
        keyMoments.map((ply) => {
          const isActive = currentPlyIndex === ply.ply;
          const meta = CLASSIFICATION_META[ply.classification];

          return (
            <button
              key={ply.ply}
              type="button"
              onClick={() => onSelectPly(ply.ply)}
              aria-current={isActive ? 'step' : undefined}
              title={`${formatMoveLabel(ply)} — ${meta.label}`}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                isActive
                  ? 'bg-[#3c3834] text-[#f0ece6] ring-1 ring-[#81b64c]'
                  : 'bg-[#312e2b] text-[#e2ded7] hover:bg-[#3c3834]'
              }`}
            >
              <span className="font-mono">{formatMoveLabel(ply)}</span>
              <span
                className={`inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-bold ${getClassificationBadgeTextColor(ply.classification)}`}
                style={{ backgroundColor: meta.color }}
              >
                {meta.symbol}
              </span>
            </button>
          );
        })
      )}
    </div>
  );
}
