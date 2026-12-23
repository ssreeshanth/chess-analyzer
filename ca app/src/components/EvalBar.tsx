import { expectedPointsWhite } from '../analysis/classifier';
import type { EngineLine } from '../types/chess';

export interface EvalBarProps {
  evalLine?: EngineLine;
  orientation: 'white' | 'black';
}

/**
 * Formats a White-normalized engine evaluation into a concise bar label
 * (`+1.5`, `-2.4`, `0.0`, or `M3`).
 */
function formatEvalLabel(evalLine?: EngineLine): string {
  if (!evalLine) {
    return '0.0';
  }
  if (evalLine.mateIn !== null) {
    return `M${Math.abs(evalLine.mateIn)}`;
  }
  const pawns = (evalLine.scoreCp ?? 0) / 100;
  if (Math.abs(pawns) < 0.05) {
    return '0.0';
  }
  return pawns > 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1);
}

function isWhiteWinning(evalLine?: EngineLine): boolean {
  if (!evalLine) {
    return true;
  }
  if (evalLine.mateIn !== null) {
    return evalLine.mateIn > 0;
  }
  return (evalLine.scoreCp ?? 0) >= 0;
}

/**
 * Vertical Chess.com-style evaluation bar displaying White vs Black advantage
 * from the selected board orientation.
 */
export function EvalBar({ evalLine, orientation }: EvalBarProps) {
  const whiteWinProb = evalLine
    ? expectedPointsWhite(evalLine.scoreCp, evalLine.mateIn)
    : 50;
  const label = formatEvalLabel(evalLine);
  const whiteAhead = isWhiteWinning(evalLine);

  const labelAtTop =
    (orientation === 'white' && !whiteAhead) ||
    (orientation === 'black' && whiteAhead);

  return (
    <div
      data-testid="eval-bar"
      aria-label={`Evaluation: ${label}`}
      className="relative h-full w-7 shrink-0 overflow-hidden rounded border border-[#312e2b] bg-[#403d39] select-none"
    >
      <div
        data-testid="eval-bar-white"
        className={`absolute inset-x-0 bg-[#f0ece6] transition-all duration-300 ease-out ${
          orientation === 'white' ? 'bottom-0' : 'top-0'
        }`}
        style={{ height: `${whiteWinProb}%` }}
      />
      <span
        className={`pointer-events-none absolute inset-x-0 z-10 text-center text-[10px] font-bold leading-none tracking-tight ${
          labelAtTop ? 'top-1.5' : 'bottom-1.5'
        } ${whiteAhead ? 'text-[#1f1e1c]' : 'text-[#f0ece6]'}`}
      >
        {label}
      </span>
    </div>
  );
}
