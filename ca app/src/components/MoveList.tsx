import { useEffect, useMemo, useRef } from 'react';
import {
  CLASSIFICATION_META,
  getClassificationBadgeTextColor,
  type PlyAnalysis,
} from '../types/chess';
import { scrollChildIntoContainer } from './scrollUtils';

export interface MoveListProps {
  plies: PlyAnalysis[];
  currentPlyIndex: number;
  onSelectPly: (plyIndex: number) => void;
  maskedPlyIndex?: number | null;
}

interface MoveRow {
  moveNumber: number;
  white?: PlyAnalysis;
  black?: PlyAnalysis;
}

function groupPliesIntoRows(plies: PlyAnalysis[]): MoveRow[] {
  const rows: MoveRow[] = [];
  for (const ply of plies) {
    if (ply.color === 'w') {
      rows.push({ moveNumber: ply.moveNumber, white: ply });
    } else {
      const last = rows[rows.length - 1];
      if (last && last.moveNumber === ply.moveNumber && !last.black) {
        last.black = ply;
      } else {
        rows.push({ moveNumber: ply.moveNumber, black: ply });
      }
    }
  }
  return rows;
}

/**
 * Compact 2-column White/Black move table with colored classification pills,
 * active move highlighting, optional masking for Practice Mistakes, and internal-only auto-scroll.
 */
export function MoveList({
  plies,
  currentPlyIndex,
  onSelectPly,
  maskedPlyIndex = null,
}: MoveListProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef<HTMLButtonElement | null>(null);

  const rows = useMemo(() => groupPliesIntoRows(plies), [plies]);

  useEffect(() => {
    scrollChildIntoContainer(containerRef.current, activeRef.current);
  }, [currentPlyIndex]);

  if (plies.length === 0) {
    return (
      <div className="rounded-lg border border-[#312e2b] bg-[#262421] p-4 text-center text-xs text-[#bab5ad]">
        No moves loaded.
      </div>
    );
  }

  const renderMoveCell = (ply: PlyAnalysis | undefined) => {
    if (!ply) {
      return <span className="text-[#6d6861]">…</span>;
    }

    const isActive = currentPlyIndex === ply.ply;
    const isMasked = maskedPlyIndex === ply.ply;
    const meta = CLASSIFICATION_META[ply.classification];

    return (
      <button
        ref={isActive ? activeRef : undefined}
        type="button"
        onClick={() => onSelectPly(ply.ply)}
        aria-current={isActive ? 'step' : undefined}
        className={`flex w-full items-center justify-between gap-1.5 rounded px-2 py-1 text-left text-xs font-medium transition-colors ${
          isActive
            ? 'bg-[#3c3834] text-[#f0ece6] ring-1 ring-[#81b64c]'
            : 'text-[#e2ded7] hover:bg-[#312e2b]'
        }`}
      >
        <span className="truncate font-mono">{isMasked ? '?' : ply.moveSan}</span>
        {isMasked ? (
          <span
            className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-[#45413d] px-1 text-[10px] font-bold text-[#f0ece6]"
            aria-label="Hidden move classification"
          >
            ?
          </span>
        ) : (
          <span
            className={`inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-bold ${getClassificationBadgeTextColor(ply.classification)}`}
            style={{ backgroundColor: meta.color }}
            title={meta.label}
          >
            {meta.symbol}
          </span>
        )}
      </button>
    );
  };

  return (
    <div
      ref={containerRef}
      className="max-h-80 overflow-y-auto rounded-lg border border-[#312e2b] bg-[#262421] p-1.5"
      data-testid="move-list"
    >
      <table className="w-full border-collapse">
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.moveNumber}-${row.white?.ply ?? 'none'}-${row.black?.ply ?? 'none'}`}>
              <td className="w-9 select-none px-1.5 py-0.5 text-right font-mono text-[11px] text-[#9b958d]">
                {row.moveNumber}.
              </td>
              <td className="w-[45%] px-0.5 py-0.5">{renderMoveCell(row.white)}</td>
              <td className="w-[45%] px-0.5 py-0.5">{renderMoveCell(row.black)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
