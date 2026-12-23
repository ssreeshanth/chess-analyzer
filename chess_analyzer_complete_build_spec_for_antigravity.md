# BUILD SPECIFICATION: Chess.com-Style Game Review & Analyzer

> **Agent Instructions (Read First):**
> You are building a complete, production-ready, zero-backend **Chess.com-style Game Review & Analyzer** web application using **React + TypeScript + Vite + Tailwind CSS + Stockfish WASM**.
> Execute every step below completely. Do not leave `TODO` placeholders, stub functions, or mock data. Ensure `npm run build` succeeds with zero TypeScript or bundler errors.

---

## 1. Tech Stack & Dependencies

Initialize a Vite React + TypeScript project with the following packages:

```bash
npm create vite@latest chess-analyzer -- --template react-ts
cd chess-analyzer
npm install chess.js react-chessboard lucide-react recharts clsx tailwind-merge
npm install -D tailwindcss @tailwindcss/vite
```

### Stockfish WASM Setup (Critical)
To avoid `SharedArrayBuffer` / COOP / COEP header issues on local dev servers and static hosts, use the **single-threaded Stockfish JS/WASM build** from the `stockfish` npm package (or CDN fallback) copied into `public/stockfish/`:
- Place `stockfish.js` and `stockfish.wasm` in `public/stockfish/`.
- If downloading during setup is blocked, also support loading the Stockfish worker cleanly from a Blob URL wrapping the npm/CDN single-threaded script, and show a clear loading/error banner if the worker fails to initialize.
- Do **not** require `Cross-Origin-Opener-Policy` or `Cross-Origin-Embedder-Policy` headers for the app to function.

---

## 2. Project Structure

Create the exact folder structure below:

```text
chess-analyzer/
├── public/
│   └── stockfish/
│       ├── stockfish.js
│       └── stockfish.wasm
├── src/
│   ├── types/
│   │   └── chess.ts                # Shared TypeScript interfaces & badge metadata
│   ├── engine/
│   │   └── stockfishWorker.ts      # UCI Web Worker wrapper (MultiPV 2, promise queue)
│   ├── analysis/
│   │   ├── openings.ts             # Built-in ECO opening book dictionary (Book moves)
│   │   ├── classifier.ts           # All 12 move classifications + Expected Points math
│   │   └── analyzeGame.ts          # Full-game orchestrator (PGN -> FENs -> Evals -> Summary)
│   ├── api/
│   │   └── gameImport.ts           # Chess.com Public API & Lichess API game importers
│   ├── components/
│   │   ├── EvalBar.tsx             # Animated vertical evaluation bar (with mate/cp label)
│   │   ├── ChessBoardPanel.tsx     # react-chessboard + best-move arrow + classification badge overlay
│   │   ├── EvalGraph.tsx           # Recharts area graph showing win probability swings
│   │   ├── MoveList.tsx            # Clickable 2-column move table with colored badges
│   │   ├── SummaryPanel.tsx        # Accuracy % cards & count breakdown for all 12 move types
│   │   └── ImportModal.tsx         # Paste PGN + Chess.com/Lichess username importer
│   ├── App.tsx                     # Main Chess.com-inspired dark layout & keyboard navigation
│   └── index.css                   # Tailwind imports & custom dark scrollbar styles
└── index.html
```

---

## 3. Core Data Models & Badge Metadata (`src/types/chess.ts`)

```ts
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

export interface ClassificationMeta {
  label: string;
  symbol: string;
  color: string;
  bgClass: string;
  description: string;
}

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

export interface EngineLine {
  pvIndex: number;         // 1 = best move, 2 = second best
  bestMoveUci: string;     // e.g. "e2e4"
  scoreCp: number | null;  // Centipawns normalized to White's perspective
  mateIn: number | null;   // Positive = White mates, Negative = Black mates
  depth: number;
}

export interface PlyAnalysis {
  ply: number;             // 1-indexed half-move
  moveNumber: number;      // 1, 1, 2, 2, ...
  moveSan: string;         // e.g. "Nf3"
  moveUci: string;         // e.g. "g1f3"
  from: string;
  to: string;
  color: 'w' | 'b';
  fenBefore: string;
  fenAfter: string;
  evalBefore: EngineLine[];
  evalAfter: EngineLine[];
  winProbBefore: number;   // 0–100 from moving player's perspective
  winProbAfter: number;    // 0–100 from moving player's perspective
  whiteWinProbAfter: number; // 0–100 for evaluation graph
  accuracy: number;        // 0–100 for this single move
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
```

---

## 4. Stockfish Web Worker (`src/engine/stockfishWorker.ts`)

Implement a clean class wrapper around `stockfish.js` running in a Web Worker:
- On `init()`, send:
  - `uci`
  - `setoption name MultiPV value 2`
  - `isready`
- Wait for `readyok`.
- `evaluateFen(fen: string, depth: number): Promise<EngineLine[]>`:
  - Send `ucinewgame` (optional or once per game), `position fen ${fen}`, `go depth ${depth}`.
  - Parse `info` lines containing `multipv`, `depth`, `score cp` or `score mate`, and ` pv <uci>`.
  - **CRITICAL:** Stockfish reports scores from the **side-to-move's perspective**. Multiply both `scoreCp` and `mateIn` by `-1` when `turn === 'b'` so all stored scores are normalized to **White's perspective**.
  - Resolve sorted `EngineLine[]` on `bestmove`.
- `stop()` method to cancel an in-flight analysis.
- `terminate()` method for cleanup.

---

## 5. ECO Opening Book (`src/analysis/openings.ts`)

Create a built-in dictionary of the 40–60 most common chess openings keyed by their normalized move sequence prefix (e.g., `"e4 e5 Nf3 Nc6 Bb5"` → `"Ruy Lopez"`).
Export:
- `matchOpening(sanMoves: string[]): { isBook: boolean; name?: string }`
- In `analyzeGame.ts`, track `inOpeningBook = true`. As soon as a move leaves the opening book (or drops > 5% win probability), set `inOpeningBook = false` for the rest of the game so Book moves never re-trigger in the middlegame.

---

## 6. Complete Move Classifier (`src/analysis/classifier.ts`)

Implement **all 12 Chess.com classifications**:
1. **Expected Points Formula:**
   $$P(\text{white}) = 50 + 50 \cdot \left(\frac{2}{1 + e^{-0.00368208 \cdot cp}} - 1\right)$$
   - Clamp `cp` to `[-2000, 2000]`.
   - If `mateIn !== null`, return `mateIn > 0 ? 100 : 0`.
2. **Single-Move Accuracy Formula:**
   $$\text{Accuracy} = \text{clamp}\left(103.1668 \cdot e^{-0.04354 \cdot \Delta P} - 3.1669,\ 0,\ 100\right)$$
3. **Genuine Piece Sacrifice Detector (`isGenuineSacrifice`):**
   - Uses `chess.js` on `fenBefore` and `fenAfter`.
   - Ignores pawn and king moves.
   - Checks if the opponent can legally capture the moved piece on its destination square.
   - Returns `true` if the piece is undefended and worth more than what it captured, OR if the player drops ≥ 2 material points in the immediate exchange.
4. **Priority Order for Classification:**
   1. `forced` — `boardBefore.moves().length === 1`
   2. `book` — `isInOpeningBook && drop <= 5`
   3. `brilliant` — `isSacrifice && drop <= 2 && winBefore < 85 && winAfter >= 45`
   4. `great` — `isBest && ((onlyMoveGap >= 18 && winAfter >= 40) || (opponentJustBlundered && onlyMoveGap >= 12 && winAfter >= 60))`
   5. `best` — `isEngineTop || sameMateDistance || drop === 0`
   6. `miss` — missed a forced mate OR `opponentJustBlundered && drop >= 10 && winBefore >= 65`
   7. `tricky` — `drop > 2 && drop <= 10 && (isSacrifice || boardAfter.inCheck())`
   8. `excellent` — `drop <= 2`
   9. `good` — `drop <= 5`
   10. `inaccuracy` — `drop <= 10`
   11. `mistake` — `drop <= 20`
   12. `blunder` — `drop > 20`

---

## 7. Game Import API (`src/api/gameImport.ts`)

Support two zero-auth public APIs:
1. **Chess.com Public API:**
   - Fetch `https://api.chess.com/pub/player/${username}/games/archives`
   - Fetch the latest monthly archive URL
   - Return the last 20 games (white, black, result, time control, PGN, date).
2. **Lichess Public API:**
   - Fetch `https://lichess.org/api/games/user/${username}?max=20&pgnInJson=true&opening=true` with `Accept: application/x-ndjson`
   - Parse NDJSON lines into the same normalized game list format.
3. **Sample Games:** Include 2 built-in famous sample PGNs (e.g., Opera Game by Paul Morphy, Immortal Game) so the user can test the analyzer with 1 click immediately.

---

## 8. UI/UX Design (Chess.com Dark Theme)

Match Chess.com's clean dark aesthetic:
- **Background:** `#1f1e1c` (app canvas), `#262421` (panels/cards), `#312e2b` (headers/hover).
- **Layout:** Responsive 3-column desktop layout:
  - **Left:** Vertical `EvalBar` + `ChessBoardPanel` (with Flip Board, Prev/Next/First/Last controls, and keyboard arrow key navigation `ArrowLeft` / `ArrowRight` / `Home` / `End`).
  - **Right Panel:** Tabbed or stacked:
    1. `SummaryPanel`: White vs. Black Accuracy % cards, opening name, and the full 12-row move classification breakdown table (only showing counts > 0 or toggleable "Show all 12").
    2. `EvalGraph`: Recharts `<AreaChart>` from move 0 to end. Clicking any point on the graph jumps the board to that move.
    3. `MoveList`: Compact 2-column table with colored pill badges on each move. Active move is highlighted and auto-scrolled into view.
- **Board Overlays:**
  - Show a **green semi-transparent arrow** for the engine's best move (`evalBefore[0].bestMoveUci`) when reviewing a move.
  - Render a **circular classification badge** (with the symbol and exact hex color from `CLASSIFICATION_META`) anchored to the top-right corner of the destination square (`to`).
  - Highlight the `from` and `to` squares of the current move.
- **Progress Bar:** During background Stockfish analysis, show a live progress bar (`Analyzing move X of Y...`) with a **Depth selector** (`Depth 12 / 14 / 16 / 18`) and a Cancel button.
- **Retry Mistakes Mode:** Add a toggle button "Practice Mistakes" that hides the move and asks the user to drag the better move on the board for any `mistake`, `miss`, or `blunder`.

---

## 9. Verification Checklist

Before finishing, verify all of the following:
1. `npm run build` completes with zero TypeScript errors.
2. App loads immediately with a sample game pre-loaded and a clear **"Review Game"** button.
3. Clicking **Review Game** runs Stockfish WASM off the main thread without freezing the UI, updates the progress bar, and populates Accuracy %, Eval Graph, Move List badges, and Board badges.
4. All 12 move classifications (`book`, `forced`, `brilliant`, `great`, `best`, `excellent`, `good`, `tricky`, `inaccuracy`, `mistake`, `miss`, `blunder`) are wired to the classifier, summary table, move list, and board badge overlay.
5. Arrow keys (`←`, `→`, `Home`, `End`) step smoothly through moves and update the Eval Bar, Eval Graph marker, and Best Move arrow in sync.