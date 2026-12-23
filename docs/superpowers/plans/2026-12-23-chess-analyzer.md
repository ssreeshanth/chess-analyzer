# Chess.com-Style Game Review & Analyzer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a complete, zero-backend Chess.com-style Game Review & Analyzer web app using React, TypeScript, Vite, Tailwind CSS, `chess.js`, `react-chessboard`, Recharts, and single-threaded Stockfish WASM with White/Black/Both side selection and Practice Mistakes mode.

**Architecture:** A Vite + React + TypeScript SPA inside `chess-analyzer/` runs Stockfish WASM off the main thread in a Web Worker (`MultiPV 2`, single-threaded non-SAB build in `public/stockfish/` with Blob-URL fallback). The analysis pipeline evaluates `N+1` FENs sequentially once per game, normalizes scores to White's perspective, detects ECO openings, classifies all 12 Chess.com move categories using Expected Points math, and drives a dark-themed 3-column UI with interactive board overlays, evaluation graph, move list, summary breakdown, side-to-analyse selector, and Practice Mistakes drills.

**Tech Stack:** React, TypeScript, Vite, Tailwind CSS (`@tailwindcss/vite`), `chess.js`, `react-chessboard`, `recharts`, `lucide-react`, `clsx`, `tailwind-merge`, `stockfish` (single-threaded WASM), `vitest`.

**Spec:** [chess_analyzer_complete_build_spec_for_antigravity.md](../../../chess_analyzer_complete_build_spec_for_antigravity.md) and [2026-12-23-chess-analyzer-design.md](../specs/2026-12-23-chess-analyzer-design.md)

## Global Constraints

- App directory: `d:\chess analyser\chess-analyzer` with exact folder layout (`public/stockfish/`, `src/types/`, `src/engine/`, `src/analysis/`, `src/api/`, `src/components/`, `src/App.tsx`, `src/index.css`).
- Zero-backend: no server APIs; public Chess.com and Lichess endpoints only.
- Single-threaded Stockfish JS/WASM in `public/stockfish/` with Blob-URL fallback; must **not** require `Cross-Origin-Opener-Policy` or `Cross-Origin-Embedder-Policy` headers.
- All 12 `MoveClassification` values (`book`, `forced`, `brilliant`, `great`, `best`, `excellent`, `good`, `tricky`, `inaccuracy`, `mistake`, `miss`, `blunder`) must match exact labels, symbols, hex colors, and descriptions in `CLASSIFICATION_META`.
- Theme colors: `#1f1e1c` canvas, `#262421` panels/cards, `#312e2b` headers/hover.
- No `TODO` placeholders, stub functions, or mock engine data; `npm run build` must succeed with zero TypeScript or bundler errors.

## Review Focus

1. **Black-to-move score sign inversion:** Stockfish reports `score cp` / `score mate` from the side-to-move's perspective; when `turn === 'b'`, `stockfishWorker.ts` must negate both `scoreCp` and `mateIn` so all stored `EngineLine` values are normalized to White's perspective.
2. **PGN comments, headers, and invalid/empty PGN handling:** Chess.com and Lichess PGNs include `{[%clk ...]}` comments and headers; `analyzeGame.ts` must parse valid PGNs cleanly and reject empty or malformed PGNs with a clear error rather than hanging or crashing.
3. **One-way ECO opening book exit:** Once a move leaves `openings.ts` or has `drop > 5`, `inOpeningBook` must stay `false` for all remaining plies even if a later position resembles a book line.
4. **Promotion UCI strings & missing PV2 in classifier:** 5-character promotion UCI strings (e.g., `e7e8q`) and positions with only 1 PV line returned by the engine must be handled cleanly without `NaN` or out-of-bounds errors in `classifier.ts`.
5. **Mid-analysis cancellation and stale run isolation:** Stopping an in-flight analysis via Cancel or starting a new review must terminate/stop the current search cleanly without applying stale ply updates.

---

### Task 1: Project Scaffolding, Stockfish Assets & Shared Types

**Files:**
- Create: `chess-analyzer/package.json`
- Create: `chess-analyzer/vite.config.ts`
- Create: `chess-analyzer/index.html`
- Create: `chess-analyzer/src/index.css`
- Create: `chess-analyzer/public/stockfish/stockfish.js`
- Create: `chess-analyzer/public/stockfish/stockfish.wasm`
- Create: `chess-analyzer/src/types/chess.ts`
- Test: `chess-analyzer/src/types/chess.test.ts`

**Interfaces:**
- Produces: `MoveClassification`, `ClassificationMeta`, `CLASSIFICATION_META`, `EngineLine`, `PlyAnalysis`, `GameReviewSummary`, `AnalysisSide` (`'w' | 'b' | 'both'`).

- [ ] **Step 1: Initialize git repo and scaffold Vite React-TS project with dependencies**

Run inside `d:\chess analyser`:
```powershell
git init
npm create vite@latest chess-analyzer -- --template react-ts
cd chess-analyzer
npm install chess.js react-chessboard lucide-react recharts clsx tailwind-merge stockfish
npm install -D tailwindcss @tailwindcss/vite vitest @testing-library/react @testing-library/jest-dom jsdom
```
Inspect `node_modules/stockfish/src/` (or `bin/` / `dist/`) to locate the single-threaded JS and WASM build (non-SharedArrayBuffer, e.g. `stockfish-*-single.js` and corresponding `.wasm`), and copy them to `chess-analyzer/public/stockfish/stockfish.js` and `chess-analyzer/public/stockfish/stockfish.wasm`. Update `package.json` scripts to add `"test": "vitest run"` and `"test:watch": "vitest"`, and configure `@tailwindcss/vite` + `vitest` (`environment: 'jsdom'`) in `vite.config.ts`.

- [ ] **Step 2: Write the failing test for `src/types/chess.ts`**

Create `chess-analyzer/src/types/chess.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { CLASSIFICATION_META, type MoveClassification } from './chess';

describe('CLASSIFICATION_META', () => {
  it('defines all 12 classifications with exact spec symbols and colors', () => {
    const expected: Record<MoveClassification, { symbol: string; color: string }> = {
      brilliant: { symbol: '!!', color: '#1baca6' },
      great: { symbol: '!', color: '#5c8bb0' },
      best: { symbol: '★', color: '#96bc4b' },
      excellent: { symbol: '👍', color: '#96bc4b' },
      good: { symbol: '✓', color: '#95af8a' },
      book: { symbol: '📖', color: '#a88865' },
      forced: { symbol: '□', color: '#96bc4b' },
      tricky: { symbol: '!?', color: '#a855f7' },
      inaccuracy: { symbol: '?!', color: '#f7c631' },
      mistake: { symbol: '?', color: '#e6912c' },
      miss: { symbol: '✗', color: '#ff7769' },
      blunder: { symbol: '??', color: '#ca3431' },
    };
    expect(Object.keys(CLASSIFICATION_META)).toHaveLength(12);
    for (const [key, val] of Object.entries(expected)) {
      const meta = CLASSIFICATION_META[key as MoveClassification];
      expect(meta.symbol).toBe(val.symbol);
      expect(meta.color).toBe(val.color);
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.description.length).toBeGreaterThan(0);
    }
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd chess-analyzer; npx vitest run src/types/chess.test.ts`
Expected: FAIL (cannot find module `./chess`).

- [ ] **Step 4: Implement `src/types/chess.ts` and configure `src/index.css` & `index.html`**

Create `chess-analyzer/src/types/chess.ts` with all interfaces from Section 3 of the spec (`MoveClassification`, `ClassificationMeta`, `CLASSIFICATION_META`, `EngineLine`, `PlyAnalysis`, `GameReviewSummary`) plus `export type AnalysisSide = 'w' | 'b' | 'both';` and `export const CLASSIFICATION_ORDER: MoveClassification[]`. Set up Tailwind `@import "tailwindcss";` and Chess.com dark theme scrollbars (`#1f1e1c`, `#262421`, `#312e2b`) in `src/index.css`, and page title `"Chess Analyzer — Game Review"` in `index.html`.

- [ ] **Step 5: Run test to verify it passes and commit**

Run: `cd chess-analyzer; npx vitest run src/types/chess.test.ts`
Expected: PASS (1 test passed).
Commit: `git add -A; git commit -m "chore: scaffold chess-analyzer app, stockfish assets, and core types"`

---

### Task 2: Stockfish Web Worker & UCI Parser (`src/engine/stockfishWorker.ts`)

**Files:**
- Create: `chess-analyzer/src/engine/stockfishWorker.ts`
- Test: `chess-analyzer/src/engine/stockfishWorker.test.ts`

**Interfaces:**
- Consumes: `EngineLine` from `../types/chess`.
- Produces: `parseUciInfoLine(line: string, turn: 'w' | 'b'): EngineLine | null`, `StockfishWorker` class with `init(): Promise<void>`, `evaluateFen(fen: string, depth: number): Promise<EngineLine[]>`, `stop(): void`, `terminate(): void`.

- [ ] **Step 1: Write failing tests for UCI parsing, White-perspective normalization, and Worker queue**

Create `chess-analyzer/src/engine/stockfishWorker.test.ts` testing:
1. `parseUciInfoLine` parses `info depth 14 seldepth 20 multipv 1 score cp 42 ... pv e2e4 e7e5` with `turn === 'w'` -> `{ pvIndex: 1, bestMoveUci: 'e2e4', scoreCp: 42, mateIn: null, depth: 14 }`.
2. **Review Focus #1:** `parseUciInfoLine` with `turn === 'b'` and `score cp 135` negates `scoreCp` to `-135`; with `turn === 'b'` and `score mate -2` negates `mateIn` to `2` (White mates in 2).
3. `StockfishWorker` using a fake `Worker` factory: sends `uci`, `setoption name MultiPV value 2`, `isready`, resolves `init()` on `readyok`, resolves sorted `EngineLine[]` (PV1, PV2 at highest depth) on `bestmove`, and rejects cleanly on `stop()` / `terminate()`.
4. Blob URL fallback activates if `/stockfish/stockfish.js` fails to construct or initialize.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd chess-analyzer; npx vitest run src/engine/stockfishWorker.test.ts`
Expected: FAIL (`stockfishWorker.ts` does not exist).

- [ ] **Step 3: Implement `src/engine/stockfishWorker.ts`**

Export `parseUciInfoLine(line: string, turn: 'w' | 'b'): EngineLine | null` and `class StockfishWorker`:
- Constructor accepts optional `workerFactory?: () => Worker` for testability; default tries `new Worker('/stockfish/stockfish.js')` (classic worker so `importScripts` / relative `stockfish.wasm` works) with Blob-URL wrapper fallback importing `${origin}/stockfish/stockfish.js` or CDN fallback if local script load errors.
- Promise queue ensures sequential `evaluateFen(fen, depth)` execution; extracts `turn` from `fen.split(' ')[1] as 'w' | 'b'`.
- Tracks the latest `EngineLine` per `pvIndex` (`1` and `2`), prefers the highest depth reported, and resolves `[pv1, pv2]` sorted by `pvIndex` when `bestmove` arrives.
- `stop()` sends `stop` and rejects/resolves aborted search cleanly with an `AbortError` (`name === 'AbortError'`).

- [ ] **Step 4: Run test to verify it passes and commit**

Run: `cd chess-analyzer; npx vitest run src/engine/stockfishWorker.test.ts`
Expected: PASS.
Commit: `git add chess-analyzer/src/engine; git commit -m "feat: add Stockfish WASM worker and UCI parser"`

---

### Task 3: ECO Opening Book (`src/analysis/openings.ts`)

**Files:**
- Create: `chess-analyzer/src/analysis/openings.ts`
- Test: `chess-analyzer/src/analysis/openings.test.ts`

**Interfaces:**
- Produces: `OPENING_BOOK: Record<string, string>` (45–60 common openings), `matchOpening(sanMoves: string[]): { isBook: boolean; name?: string }`.

- [ ] **Step 1: Write failing tests for `matchOpening`**

Create `chess-analyzer/src/analysis/openings.test.ts` testing:
1. Matches exact sequence `['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']` -> `{ isBook: true, name: 'Ruy Lopez' }`.
2. Matches deep variations and returns the most specific opening name (`['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6']` -> `'Sicilian Defense: Najdorf Variation'`).
3. Returns `{ isBook: false }` when the sequence deviates from book (`['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#']` -> `isBook: false` at `Qh5` or non-book ply).
4. Book contains at least 45 entries covering Open, Semi-Open, Closed, Indian, and Flank openings.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd chess-analyzer; npx vitest run src/analysis/openings.test.ts`
Expected: FAIL (`openings.ts` not found).

- [ ] **Step 3: Implement `src/analysis/openings.ts`**

Add 50+ canonical ECO opening prefixes (Ruy Lopez, Italian Game, Sicilian + Najdorf/Dragon/Classical, French, Caro-Kann, Pirc, Scandinavian, Queen's Gambit + Declined/Accepted/Slav, King's Indian, Nimzo-Indian, Grunfeld, London System, English, Reti, Bird, Catalan, Scotch, Petrov, King's Gambit, Vienna, etc.) and implement `matchOpening(sanMoves: string[]): { isBook: boolean; name?: string }` matching exact sequence key `sanMoves.join(' ')` for `isBook` and also exposing longest-prefix `name` lookup if helpful, or returning `{ isBook: true, name }` when `sanMoves.join(' ')` is in `OPENING_BOOK` (and `{ isBook: false }` otherwise). Wait: verify whether partial prefixes like `['e4']` and `['e4', 'e5']` are also in `OPENING_BOOK` so every move along a book line stays `book` until deviation! Yes — include the 1-ply, 2-ply, 3-ply prefixes (e.g., `"e4": "King's Pawn Opening"`, `"e4 e5": "Open Game"`, etc.) so moves 1..K along book lines classify as `book`.

- [ ] **Step 4: Run test to verify it passes and commit**

Run: `cd chess-analyzer; npx vitest run src/analysis/openings.test.ts`
Expected: PASS.
Commit: `git add chess-analyzer/src/analysis/openings.*; git commit -m "feat: add 50+ entry ECO opening book"`

---

### Task 4: Expected Points Math, Sacrifice Detector & 12-Way Classifier (`src/analysis/classifier.ts`)

**Files:**
- Create: `chess-analyzer/src/analysis/classifier.ts`
- Test: `chess-analyzer/src/analysis/classifier.test.ts`

**Interfaces:**
- Consumes: `EngineLine`, `MoveClassification` from `../types/chess`.
- Produces:
  - `expectedPointsWhite(scoreCp: number | null, mateIn: number | null): number` (0–100)
  - `expectedPointsForSide(line: EngineLine | undefined, color: 'w' | 'b'): number` (0–100)
  - `calculateMoveAccuracy(drop: number): number` (0–100)
  - `isGenuineSacrifice(fenBefore: string, fenAfter: string, moveUci: string): boolean`
  - `classifyMove(params: ClassifyMoveParams): { classification: MoveClassification; winProbBefore: number; winProbAfter: number; whiteWinProbAfter: number; accuracy: number }`

- [ ] **Step 1: Write failing tests covering math, sacrifice detection, all 12 classifications, and Review Focus #4**

Create `chess-analyzer/src/analysis/classifier.test.ts` testing:
1. `expectedPointsWhite(0, null)` is `50`, clamps `cp` to `[-2000, 2000]`, returns `100` for `mateIn > 0` and `0` for `mateIn < 0`.
2. `calculateMoveAccuracy(0)` is `100` (clamped `[0, 100]`), and drops smoothly as `drop` increases.
3. `isGenuineSacrifice` returns `true` for a sound knight/bishop sacrifice onto a defended square or hanging capture (`Ng5` / `Bxf7+` where piece can be captured and loses >=2 material or is undefended and worth more than captured piece), and `false` for pawn/king moves or equal trades.
4. Priority classification tests covering all 12 outcomes:
   - `forced` when only 1 legal move exists (even if drop is large)
   - `book` when `isInOpeningBook && drop <= 5`
   - `brilliant` when `isSacrifice && drop <= 2 && winBefore < 85 && winAfter >= 45`
   - `great` when `isBest && ((onlyMoveGap >= 18 && winAfter >= 40) || (opponentJustBlundered && onlyMoveGap >= 12 && winAfter >= 60))`
   - `best` when `isEngineTop || sameMateDistance || drop === 0`
   - `miss` when missed forced mate OR `opponentJustBlundered && drop >= 10 && winBefore >= 65`
   - `tricky` when `drop > 2 && drop <= 10 && (isSacrifice || inCheck)`
   - `excellent` (`drop <= 2`), `good` (`drop <= 5`), `inaccuracy` (`drop <= 10`), `mistake` (`drop <= 20`), `blunder` (`drop > 20`)
5. **Review Focus #4:** Promotion UCI move `e7e8q` and missing `evalBefore[1]` (single PV line) do not crash or produce `NaN`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd chess-analyzer; npx vitest run src/analysis/classifier.test.ts`
Expected: FAIL (`classifier.ts` not found).

- [ ] **Step 3: Implement `src/analysis/classifier.ts`**

Implement `expectedPointsWhite`, `expectedPointsForSide`, `calculateMoveAccuracy`, `isGenuineSacrifice` (using `Chess` from `chess.js` and piece values `{ p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }`), and `classifyMove` following the exact formula and priority order from Section 6 of the spec.

- [ ] **Step 4: Run test to verify it passes and commit**

Run: `cd chess-analyzer; npx vitest run src/analysis/classifier.test.ts`
Expected: PASS.
Commit: `git add chess-analyzer/src/analysis/classifier.*; git commit -m "feat: implement expected points math and 12-way move classifier"`

---

### Task 5: Full-Game Analysis Orchestrator (`src/analysis/analyzeGame.ts`)

**Files:**
- Create: `chess-analyzer/src/analysis/analyzeGame.ts`
- Test: `chess-analyzer/src/analysis/analyzeGame.test.ts`

**Interfaces:**
- Consumes: `EngineLine`, `GameReviewSummary`, `PlyAnalysis`, `MoveClassification` from `../types/chess`; `matchOpening` from `./openings`; `classifyMove` from `./classifier`.
- Produces: `parsePgnPositions(pgn: string)` and `analyzeGame(pgn: string, engine: { evaluateFen: (fen: string, depth: number) => Promise<EngineLine[]>; stop: () => void }, options: { depth: number; onProgress?: (done: number, total: number, summarySoFar?: GameReviewSummary) => void; signal?: AbortSignal }): Promise<GameReviewSummary>`.

- [ ] **Step 1: Write failing tests for PGN parsing, sequential evaluation reuse, one-way book exit, and cancellation**

Create `chess-analyzer/src/analysis/analyzeGame.test.ts` testing:
1. **Review Focus #2:** `parsePgnPositions` parses a Chess.com/Lichess PGN containing headers and `{[%clk 0:09:58]}` comments into headers + `N` move frames, and throws an explicit Error on empty/invalid PGN.
2. `analyzeGame` evaluates `N + 1` unique FENs (not `2N`) using a fake engine, reusing `evalAfter[i]` as `evalBefore[i+1]`.
3. **Review Focus #3:** Once a move leaves opening book or has `drop > 5`, `inOpeningBook` stays `false` for all later moves.
4. Computes `whiteAccuracy`, `blackAccuracy`, `whiteCounts`, `blackCounts`, `openingName`, and sets `opponentJustBlundered` on `ply + 1` when `ply` was classified as `blunder`.
5. **Review Focus #5:** Aborting `AbortSignal` mid-analysis calls `engine.stop()` and rejects cleanly with `AbortError`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd chess-analyzer; npx vitest run src/analysis/analyzeGame.test.ts`
Expected: FAIL (`analyzeGame.ts` not found).

- [ ] **Step 3: Implement `src/analysis/analyzeGame.ts`**

Implement `parsePgnPositions` and `analyzeGame`:
- Parse PGN via `new Chess().loadPgn(pgn)`, extract headers (`White`, `Black`, `WhiteElo`, `BlackElo`, `Result`, `ECO`, `Opening`), and replay moves from initial position to build `fenBefore`, `fenAfter`, `moveSan`, `moveUci` (`from + to + (promotion ?? '')`), `from`, `to`, `color`, `ply`, `moveNumber`.
- Evaluate initial FEN + each `fenAfter` sequentially, calling `onProgress(i, total)` after each FEN.
- Maintain `inOpeningBook = true` (one-way switch to `false` when `!bookMatch.isBook || drop > 5`), track `lastOpeningName` (fallback to PGN `Opening` header or `"Custom / Irregular Opening"`), compute arithmetic mean of per-move accuracies per side, and populate `whiteCounts` and `blackCounts` initialized to `0` for all 12 `MoveClassification` keys.

- [ ] **Step 4: Run test to verify it passes and commit**

Run: `cd chess-analyzer; npx vitest run src/analysis/analyzeGame.test.ts`
Expected: PASS.
Commit: `git add chess-analyzer/src/analysis/analyzeGame.*; git commit -m "feat: implement full-game analysis orchestrator"`

---

### Task 6: Chess.com, Lichess & Built-In Sample Game Importers (`src/api/gameImport.ts`)

**Files:**
- Create: `chess-analyzer/src/api/gameImport.ts`
- Test: `chess-analyzer/src/api/gameImport.test.ts`

**Interfaces:**
- Produces: `ImportedGame` interface (`id`, `source`, `white`, `black`, `whiteElo?`, `blackElo?`, `result`, `timeControl`, `date`, `opening?`, `pgn`), `SAMPLE_GAMES: ImportedGame[]` (Opera Game & Immortal Game), `fetchChessComGames(username: string, fetchImpl?: typeof fetch): Promise<ImportedGame[]>`, `fetchLichessGames(username: string, fetchImpl?: typeof fetch): Promise<ImportedGame[]>`.

- [ ] **Step 1: Write failing tests for Chess.com, Lichess NDJSON parsing, and built-in sample PGNs**

Create `chess-analyzer/src/api/gameImport.test.ts` testing:
1. Both `SAMPLE_GAMES` (Paul Morphy's Opera Game & Anderssen's Immortal Game) load cleanly in `chess.js` `loadPgn()`.
2. `fetchChessComGames('hikaru', mockFetch)` fetches `/archives`, reads the latest archive URL, filters games with PGN, and returns up to 20 normalized `ImportedGame` objects newest-first; throws clear error on 404/no archives.
3. `fetchLichessGames('DrNykterstein', mockFetch)` sends `Accept: application/x-ndjson`, parses multi-line NDJSON (ignoring blank lines), and returns normalized `ImportedGame` objects.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd chess-analyzer; npx vitest run src/api/gameImport.test.ts`
Expected: FAIL (`gameImport.ts` not found).

- [ ] **Step 3: Implement `src/api/gameImport.ts`**

Implement `SAMPLE_GAMES` (2 valid full PGNs), `fetchChessComGames`, and `fetchLichessGames` with URL encoding (`encodeURIComponent(username.trim())`) and clean HTTP error messages.

- [ ] **Step 4: Run test to verify it passes and commit**

Run: `cd chess-analyzer; npx vitest run src/api/gameImport.test.ts`
Expected: PASS.
Commit: `git add chess-analyzer/src/api/gameImport.*; git commit -m "feat: add Chess.com, Lichess, and sample game importers"`

---

### Task 7: Core Board & Evaluation Visualizations (`EvalBar.tsx`, `ChessBoardPanel.tsx`, `EvalGraph.tsx`)

**Files:**
- Create: `chess-analyzer/src/components/EvalBar.tsx`
- Create: `chess-analyzer/src/components/ChessBoardPanel.tsx`
- Create: `chess-analyzer/src/components/EvalGraph.tsx`
- Test: `chess-analyzer/src/components/BoardAndEval.test.tsx`

**Interfaces:**
- Consumes: `CLASSIFICATION_META`, `EngineLine`, `PlyAnalysis` from `../types/chess`; `expectedPointsWhite` from `../analysis/classifier`.
- Produces:
  - `EvalBar({ evalLine, orientation }: { evalLine?: EngineLine; orientation: 'white' | 'black' })`
  - `ChessBoardPanel({ fen, orientation, currentPly, showBestMoveArrow, practicePrompt, onPieceDrop, onFlip, onFirst, onPrev, onNext, onLast, canPrev, canNext }: ChessBoardPanelProps)`
  - `EvalGraph({ plies, currentPlyIndex, onSelectPly }: { plies: PlyAnalysis[]; currentPlyIndex: number; onSelectPly: (plyIndex: number) => void })`

- [ ] **Step 1: Write failing component tests for `EvalBar` and `ChessBoardPanel` badge/label rendering**

Create `chess-analyzer/src/components/BoardAndEval.test.tsx` testing:
1. `EvalBar` displays `+1.5` for `scoreCp: 150`, `M3` for `mateIn: 3`, and `0.0` for `scoreCp: 0`.
2. `ChessBoardPanel` renders the classification badge symbol & color from `CLASSIFICATION_META` anchored on the destination square (`to`) when `currentPly` is provided (and hides it during an active Practice Mistakes prompt), plus Flip / First / Prev / Next / Last navigation buttons wired to callbacks.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd chess-analyzer; npx vitest run src/components/BoardAndEval.test.tsx`
Expected: FAIL (components do not exist).

- [ ] **Step 3: Implement `EvalBar.tsx`, `ChessBoardPanel.tsx`, and `EvalGraph.tsx`**

Check `node_modules/react-chessboard` TypeScript declarations first so exact v5 `Chessboard` `options` props (`position`, `boardOrientation`, `arrows`, `squareStyles`, `onPieceDrop`, `allowDragging`) are used accurately:
- `EvalBar.tsx`: Animated vertical bar (`transition-all duration-300`), maps White win probability `[0..100]` (inverted visually when `orientation === 'black'`), shows formatted `+X.X` or `M#` text on the winning side.
- `ChessBoardPanel.tsx`: Renders `Chessboard` inside a responsive `aspect-square` container with `from`/`to` yellow/amber square highlights, green semi-transparent best-move arrow (`rgba(150, 188, 75, 0.8)`), circular classification badge overlay anchored to the top-right corner of the `to` square (computing row/col % from `to` and `orientation`), and transport controls (`|<`, `<`, `>`, `>|`, Flip Board).
- `EvalGraph.tsx`: Recharts `<ResponsiveContainer>` + `<AreaChart>` plotting `ply` (`0` = `50%`, `1..N` = `whiteWinProbAfter`) with a vertical reference line at `currentPlyIndex` and click handler jumping to the clicked ply.

- [ ] **Step 4: Run test to verify it passes and commit**

Run: `cd chess-analyzer; npx vitest run src/components/BoardAndEval.test.tsx`
Expected: PASS.
Commit: `git add chess-analyzer/src/components/EvalBar.tsx chess-analyzer/src/components/ChessBoardPanel.tsx chess-analyzer/src/components/EvalGraph.tsx chess-analyzer/src/components/BoardAndEval.test.tsx; git commit -m "feat: add EvalBar, ChessBoardPanel with overlays, and EvalGraph"`

---

### Task 8: Move List, Summary Panel & Import Modal (`MoveList.tsx`, `SummaryPanel.tsx`, `ImportModal.tsx`)

**Files:**
- Create: `chess-analyzer/src/components/MoveList.tsx`
- Create: `chess-analyzer/src/components/SummaryPanel.tsx`
- Create: `chess-analyzer/src/components/ImportModal.tsx`
- Test: `chess-analyzer/src/components/Panels.test.tsx`

**Interfaces:**
- Consumes: `CLASSIFICATION_META`, `CLASSIFICATION_ORDER`, `GameReviewSummary`, `PlyAnalysis`, `AnalysisSide` from `../types/chess`; `ImportedGame`, `SAMPLE_GAMES`, `fetchChessComGames`, `fetchLichessGames` from `../api/gameImport`.
- Produces: `MoveList`, `SummaryPanel`, `ImportModal`.

- [ ] **Step 1: Write failing component tests for `SummaryPanel`, `MoveList`, and `ImportModal`**

Create `chess-analyzer/src/components/Panels.test.tsx` testing:
1. `SummaryPanel` renders White and Black accuracy percentages, opening name, and toggles between showing non-zero classifications vs. all 12 classifications (`Show all 12`).
2. `MoveList` renders a 2-column move table with move numbers, SAN moves, colored classification pills, and invokes `onSelectPly` when a move is clicked.
3. `ImportModal` lets the user paste a PGN and submit via `onLoadPgn`, or select one of the built-in sample games.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd chess-analyzer; npx vitest run src/components/Panels.test.tsx`
Expected: FAIL (components do not exist).

- [ ] **Step 3: Implement `MoveList.tsx`, `SummaryPanel.tsx`, and `ImportModal.tsx`**

- `SummaryPanel.tsx`: Displays White & Black Accuracy % cards (highlighting the user's selected `analysisSide` when `'w'` or `'b'`), opening name, and the 12-row breakdown table with a `"Show all 12"` toggle.
- `MoveList.tsx`: Compact 2-column White/Black move table with colored classification symbol pills, active move highlight, and `scrollIntoView({ block: 'nearest' })` on the active row.
- `ImportModal.tsx`: Modal with tabs for **Paste PGN**, **Chess.com**, **Lichess**, and **Sample Games** (`SAMPLE_GAMES`), username search input, loading/error states, and clickable game list.

- [ ] **Step 4: Run test to verify it passes and commit**

Run: `cd chess-analyzer; npx vitest run src/components/Panels.test.tsx`
Expected: PASS.
Commit: `git add chess-analyzer/src/components/MoveList.tsx chess-analyzer/src/components/SummaryPanel.tsx chess-analyzer/src/components/ImportModal.tsx chess-analyzer/src/components/Panels.test.tsx; git commit -m "feat: add SummaryPanel, MoveList, and ImportModal"`

---

### Task 9: Main App, Side Selector, Practice Mistakes Mode & Full Verification (`src/App.tsx`)

**Files:**
- Create: `chess-analyzer/src/App.tsx` (replacing Vite template)
- Test: `chess-analyzer/src/App.test.tsx`

**Interfaces:**
- Consumes: `StockfishWorker`, `analyzeGame`, `parsePgnPositions`, `SAMPLE_GAMES`, `EvalBar`, `ChessBoardPanel`, `EvalGraph`, `MoveList`, `SummaryPanel`, `ImportModal`.

- [ ] **Step 1: Write failing integration tests for `App.tsx`**

Create `chess-analyzer/src/App.test.tsx` testing:
1. Pre-loads the first sample game (`Opera Game`) on initial mount with a visible **"Review Game"** button and Depth selector (`12 / 14 / 16 / 18`).
2. Side selector (`White` / `Black` / `Both`) updates board orientation (`White` -> `'white'`, `Black` -> `'black'`) and controls which side's moves are drilled in **Practice Mistakes**.
3. Keyboard navigation (`ArrowRight`, `ArrowLeft`, `Home`, `End`) steps through moves cleanly and updates active move state.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd chess-analyzer; npx vitest run src/App.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `src/App.tsx`**

Wire everything cleanly in Chess.com's dark 3-column layout:
- Header bar: App branding, **Import Game** button, **Analyze Side** segmented selector (`White` / `Black` / `Both` — auto-orients board when picking White or Black), **Depth** selector (`12 / 14 / 16 / 18`), **Review Game** / **Cancel** button, and **Practice Mistakes** toggle button.
- Live engine status banner if Stockfish worker fails to initialize, and live progress bar (`Analyzing move X of Y...`) during review.
- Left/center column: `EvalBar` + `ChessBoardPanel` (interactive drag-and-drop enabled during Practice Mistakes mode; validates user's move against `evalBefore[0].bestMoveUci` or top-tier move, displays instant Try Again / Great! feedback + "Show Best Move" + "Next Mistake" controls).
- Right column: Tabbed or stacked `SummaryPanel`, `EvalGraph`, and `MoveList`, plus selected move commentary card showing exact `CLASSIFICATION_META` description, centipawn/mate eval, and engine's best move when different.
- Global `keydown` listener for `ArrowLeft`, `ArrowRight`, `Home`, `End` (ignoring inputs/textareas).

- [ ] **Step 4: Run full test suite, TypeScript check, production build, and live browser verification**

Run:
```powershell
cd chess-analyzer
npx vitest run
npx tsc --noEmit
npm run build
```
Expected: All unit/component tests pass with 0 failures, `tsc --noEmit` exits 0, `npm run build` exits 0.
Then start `npm run dev` as a background daemon and verify the live app in the browser (sample game pre-loaded, clicking **Review Game** runs Stockfish WASM cleanly without errors, board badges/graph/accuracy populate, arrow keys step through moves, side selector flips/filters, Practice Mistakes activates cleanly).

- [ ] **Step 5: Commit verified build**

Commit: `git add -A; git commit -m "feat: integrate full Chess.com-style Game Review & Analyzer app"`

---

## Self-Review Check
- **Spec coverage:** Every section (Tech stack & single-threaded Stockfish WASM + Blob fallback, exact folder structure, all 12 `CLASSIFICATION_META` & interfaces, `MultiPV 2` White-normalized worker, 45–60 ECO book + one-way exit, Expected Points + accuracy + sacrifice + 12-way classifier, Chess.com + Lichess + 2 sample games, dark theme 3-column UI, best-move arrow + destination badge + square highlight, progress bar + depth 12/14/16/18 + cancel, Practice Mistakes with White/Black/Both side selector, keyboard navigation) is covered by Tasks 1–9.
- **Type consistency:** `AnalysisSide`, `EngineLine`, `PlyAnalysis`, `GameReviewSummary`, `MoveClassification`, `ImportedGame` signatures match across producer/consumer `Interfaces` blocks.
- **Review Focus:** All 5 failure modes are explicitly listed and pinned to unit tests in Tasks 2, 4, and 5.
