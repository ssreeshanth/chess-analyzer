export type MoveClassification =
  | 'book'
  | 'forced'
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'tricky'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export type AnalysisSide = 'w' | 'b' | 'both';

export interface ClassificationMeta {
  label: string;
  symbol: string;
  color: string;
  bgClass: string;
  description: string;
}

export const CLASSIFICATION_ORDER: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'forced',
  'tricky',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

export const CLASSIFICATION_META: Record<MoveClassification, ClassificationMeta> = {
  brilliant: {
    label: 'Brilliant',
    symbol: '!!',
    color: '#1baca6',
    bgClass: 'bg-[#1baca6]',
    description: 'A great piece sacrifice that keeps you in a sound position.',
  },
  great: {
    label: 'Great',
    symbol: '!',
    color: '#5c8bb0',
    bgClass: 'bg-[#5c8bb0]',
    description: 'The only good move or a critical turning point.',
  },
  best: {
    label: 'Best',
    symbol: '★',
    color: '#96bc4b',
    bgClass: 'bg-[#96bc4b]',
    description: 'The engine’s top choice in this position.',
  },
  excellent: {
    label: 'Excellent',
    symbol: '👍',
    color: '#96bc4b',
    bgClass: 'bg-[#96bc4b]',
    description: 'Almost as good as the best move.',
  },
  good: {
    label: 'Good',
    symbol: '✓',
    color: '#95af8a',
    bgClass: 'bg-[#95af8a]',
    description: 'A solid move, though a slightly better option existed.',
  },
  book: {
    label: 'Book',
    symbol: '📖',
    color: '#a88865',
    bgClass: 'bg-[#a88865]',
    description: 'An established opening theory move.',
  },
  forced: {
    label: 'Forced',
    symbol: '□',
    color: '#96bc4b',
    bgClass: 'bg-[#7fa650]',
    description: 'The only legal move in this position.',
  },
  tricky: {
    label: 'Tricky',
    symbol: '!?',
    color: '#a855f7',
    bgClass: 'bg-[#a855f7]',
    description: 'Creates a sharp tactical complication or threat.',
  },
  inaccuracy: {
    label: 'Inaccuracy',
    symbol: '?!',
    color: '#f7c631',
    bgClass: 'bg-[#f7c631]',
    description: 'A minor slip that weakens your position.',
  },
  mistake: {
    label: 'Mistake',
    symbol: '?',
    color: '#e6912c',
    bgClass: 'bg-[#e6912c]',
    description: 'A clear error that drops noticeable advantage.',
  },
  miss: {
    label: 'Miss',
    symbol: '✗',
    color: '#ff7769',
    bgClass: 'bg-[#ff7769]',
    description: 'Missed a winning tactic, forced mate, or opponent blunder.',
  },
  blunder: {
    label: 'Blunder',
    symbol: '??',
    color: '#ca3431',
    bgClass: 'bg-[#ca3431]',
    description: 'A severe error that heavily swings the evaluation.',
  },
};

/**
 * Returns the foreground text color class for a classification badge/pill so
 * light backgrounds (such as `inaccuracy` `#f7c631`) maintain accessible contrast.
 */
export function getClassificationBadgeTextColor(
  classification: MoveClassification,
): string {
  return classification === 'inaccuracy' ? 'text-[#1f1e1c]' : 'text-white';
}

export interface EngineLine {
  pvIndex: number; // 1 = best move, 2 = second best
  bestMoveUci: string; // e.g. "e2e4"
  pvMoves?: string[]; // Full principal variation UCI move sequence
  scoreCp: number | null; // Centipawns normalized to White's perspective
  mateIn: number | null; // Positive = White mates, Negative = Black mates
  depth: number;
}

export interface PlyAnalysis {
  ply: number; // 1-indexed half-move
  moveNumber: number; // 1, 1, 2, 2, ...
  moveSan: string; // e.g. "Nf3"
  moveUci: string; // e.g. "g1f3"
  from: string;
  to: string;
  color: 'w' | 'b';
  fenBefore: string;
  fenAfter: string;
  evalBefore: EngineLine[];
  evalAfter: EngineLine[];
  winProbBefore: number; // 0–100 from moving player's perspective
  winProbAfter: number; // 0–100 from moving player's perspective
  whiteWinProbAfter: number; // 0–100 for evaluation graph
  accuracy: number; // 0–100 for this single move
  classification: MoveClassification;
  openingName?: string;
}

export interface GameReviewSummary {
  whiteName: string;
  blackName: string;
  whiteElo?: string;
  blackElo?: string;
  result: string;
  openingName: string;
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteCounts: Record<MoveClassification, number>;
  blackCounts: Record<MoveClassification, number>;
  plies: PlyAnalysis[];
}
