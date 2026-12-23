import { useState } from 'react';
import { Award, BookOpen } from 'lucide-react';
import {
  CLASSIFICATION_META,
  CLASSIFICATION_ORDER,
  getClassificationBadgeTextColor,
  type AnalysisSide,
  type GameReviewSummary,
} from '../types/chess';

export interface SummaryPanelProps {
  summary: GameReviewSummary | null;
  analysisSide: AnalysisSide;
}

/**
 * Displays post-review accuracy cards, player metadata, opening name,
 * and the 12-classification move breakdown table.
 */
export function SummaryPanel({ summary, analysisSide }: SummaryPanelProps) {
  const [showAll, setShowAll] = useState(false);

  if (!summary) {
    return (
      <div
        className="rounded-lg border border-[#312e2b] bg-[#262421] p-4 text-center text-sm text-[#bab5ad]"
        data-testid="summary-empty"
      >
        Click Review Game to compute accuracy and move breakdown.
      </div>
    );
  }

  const highlightWhite = analysisSide === 'w' || analysisSide === 'both';
  const highlightBlack = analysisSide === 'b' || analysisSide === 'both';

  const visibleClassifications = CLASSIFICATION_ORDER.filter(
    (cls) => showAll || summary.whiteCounts[cls] + summary.blackCounts[cls] > 0,
  );

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-[#312e2b] bg-[#262421] p-3 text-[#f0ece6]">
      {/* Players & Result */}
      <div className="flex items-center justify-between gap-2 border-b border-[#312e2b] pb-2 text-xs">
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold text-[#f0ece6]">
            {summary.whiteName}
            {summary.whiteElo ? (
              <span className="ml-1 font-normal text-[#bab5ad]">({summary.whiteElo})</span>
            ) : null}
          </div>
          <div className="truncate text-[#bab5ad]">
            vs {summary.blackName}
            {summary.blackElo ? <span className="ml-1">({summary.blackElo})</span> : null}
          </div>
        </div>
        <span className="shrink-0 rounded bg-[#312e2b] px-2 py-0.5 font-mono text-xs font-semibold text-[#f0ece6]">
          {summary.result}
        </span>
      </div>

      {/* Accuracy Cards */}
      <div className="grid grid-cols-2 gap-2">
        <div
          data-testid="accuracy-card-white"
          data-highlighted={String(highlightWhite)}
          className={`flex flex-col items-center rounded-md border px-3 py-2 transition-colors ${
            highlightWhite
              ? 'border-[#81b64c] bg-[#2b3025]'
              : 'border-[#312e2b] bg-[#1f1e1c]/70 opacity-75'
          }`}
        >
          <span className="text-[11px] font-medium uppercase tracking-wide text-[#bab5ad]">
            White
          </span>
          <span className="mt-0.5 text-xl font-bold tabular-nums text-[#f0ece6]">
            {summary.whiteAccuracy.toFixed(1)}%
          </span>
        </div>

        <div
          data-testid="accuracy-card-black"
          data-highlighted={String(highlightBlack)}
          className={`flex flex-col items-center rounded-md border px-3 py-2 transition-colors ${
            highlightBlack
              ? 'border-[#81b64c] bg-[#2b3025]'
              : 'border-[#312e2b] bg-[#1f1e1c]/70 opacity-75'
          }`}
        >
          <span className="text-[11px] font-medium uppercase tracking-wide text-[#bab5ad]">
            Black
          </span>
          <span className="mt-0.5 text-xl font-bold tabular-nums text-[#f0ece6]">
            {summary.blackAccuracy.toFixed(1)}%
          </span>
        </div>
      </div>

      {/* Opening */}
      <div className="flex items-center gap-2 rounded-md bg-[#1f1e1c] px-2.5 py-1.5 text-xs text-[#d6d2cb]">
        <BookOpen className="h-3.5 w-3.5 shrink-0 text-[#a88865]" aria-hidden="true" />
        <span className="truncate" title={summary.openingName}>
          {summary.openingName}
        </span>
      </div>

      {/* Classification Breakdown */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#bab5ad]">
            <Award className="h-3.5 w-3.5 text-[#96bc4b]" aria-hidden="true" />
            Moves
          </span>
          <button
            type="button"
            aria-pressed={showAll}
            onClick={() => setShowAll((prev) => !prev)}
            className="rounded px-2 py-0.5 text-xs font-medium text-[#bab5ad] transition-colors hover:bg-[#312e2b] hover:text-[#f0ece6]"
          >
            {showAll ? 'Hide empty' : 'Show all 12'}
          </button>
        </div>

        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#312e2b] text-[11px] text-[#9b958d]">
              <th className="py-1 text-left font-medium">White</th>
              <th className="py-1 text-center font-medium">Classification</th>
              <th className="py-1 text-right font-medium">Black</th>
            </tr>
          </thead>
          <tbody>
            {visibleClassifications.map((cls) => {
              const meta = CLASSIFICATION_META[cls];
              return (
                <tr
                  key={cls}
                  className="border-b border-[#312e2b]/60 last:border-b-0 hover:bg-[#312e2b]/40"
                >
                  <td className="py-1.5 pl-1 text-left font-semibold tabular-nums text-[#f0ece6]">
                    {summary.whiteCounts[cls]}
                  </td>
                  <td className="py-1.5">
                    <div className="flex items-center justify-center gap-1.5">
                      <span
                        className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold ${getClassificationBadgeTextColor(cls)}`}
                        style={{ backgroundColor: meta.color }}
                        aria-hidden="true"
                      >
                        {meta.symbol}
                      </span>
                      <span className="font-medium" style={{ color: meta.color }}>
                        {meta.label}
                      </span>
                    </div>
                  </td>
                  <td className="py-1.5 pr-1 text-right font-semibold tabular-nums text-[#f0ece6]">
                    {summary.blackCounts[cls]}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
