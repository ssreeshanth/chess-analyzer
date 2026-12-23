import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PlyAnalysis } from '../types/chess';

export interface EvalGraphProps {
  plies: PlyAnalysis[];
  currentPlyIndex: number;
  onSelectPly: (plyIndex: number) => void;
}

interface EvalGraphPoint {
  ply: number;
  whiteWinProb: number;
  label: string;
}

/**
 * Interactive evaluation area chart showing White's expected win probability
 * from ply 0 (50%) through the end of the game.
 */
export function EvalGraph({ plies, currentPlyIndex, onSelectPly }: EvalGraphProps) {
  const data: EvalGraphPoint[] = [
    { ply: 0, whiteWinProb: 50, label: 'Start' },
    ...plies.map((p) => ({
      ply: p.ply,
      whiteWinProb: Math.round(p.whiteWinProbAfter * 10) / 10,
      label: `${p.moveNumber}${p.color === 'w' ? '.' : '...'} ${p.moveSan}`,
    })),
  ];

  return (
    <div
      data-testid="eval-graph"
      className="h-28 w-full cursor-pointer overflow-hidden rounded-md border border-[#312e2b] bg-[#1f1e1c] p-1"
    >
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 360, height: 104 }}>
        <AreaChart
          data={data}
          margin={{ top: 4, right: 4, bottom: 4, left: 4 }}
          onClick={(state) => {
            const raw = state?.activeLabel ?? state?.activeTooltipIndex;
            if (raw !== undefined && raw !== null && raw !== '') {
              const index = Number(raw);
              if (!Number.isNaN(index) && index >= 0 && index <= plies.length) {
                onSelectPly(index);
              }
            }
          }}
        >
          <XAxis dataKey="ply" hide />
          <YAxis domain={[0, 100]} hide />
          <Tooltip
            contentStyle={{
              backgroundColor: '#262421',
              borderColor: '#3c3834',
              borderRadius: '6px',
              fontSize: '12px',
              color: '#f0ece6',
            }}
            labelFormatter={(_label, payload) => {
              const point = payload?.[0]?.payload as EvalGraphPoint | undefined;
              return point?.label ?? '';
            }}
            formatter={(value) => [`${Number(value ?? 50).toFixed(1)}%`, 'White Win']}
          />
          <ReferenceLine y={50} stroke="#4b4844" strokeDasharray="3 3" />
          <ReferenceLine x={currentPlyIndex} stroke="#f7c631" strokeWidth={2} />
          <Area
            type="monotone"
            dataKey="whiteWinProb"
            stroke="#f0ece6"
            strokeWidth={1.5}
            fill="#f0ece6"
            fillOpacity={0.85}
            baseValue={0}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
