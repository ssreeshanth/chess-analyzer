# Chess.com-Style Game Review & Analyzer — Design Specification

**Date:** 2026-12-23  
**Source Spec:** [chess_analyzer_complete_build_spec_for_antigravity.md](../../chess_analyzer_complete_build_spec_for_antigravity.md)

## Intent & Why
Build a complete, zero-backend Chess.com-style Game Review & Analyzer web application that runs Stockfish WASM directly in the browser via a Web Worker, imports games from PGN, Chess.com, or Lichess, classifies every move across all 12 Chess.com categories, visualizes evaluation swings and accuracy, and lets the player choose White or Black (or both) to focus analysis and Practice Mistakes drills.

## Goals, Non-Goals & Anti-Goals
- **Goals:**
  - Zero-backend browser app using React + TypeScript + Vite + Tailwind CSS (`@tailwindcss/vite`).
  - Non-blocking single-threaded Stockfish WASM Web Worker (`MultiPV 2`) with no COOP/COEP header requirements and a Blob-URL fallback.
  - Sequential position evaluation (`N+1` positions for an `N`-ply game, reusing `evalAfter[i] === evalBefore[i+1]`).
  - Full implementation of all 12 move classifications (`book`, `forced`, `brilliant`, `great`, `best`, `excellent`, `good`, `tricky`, `inaccuracy`, `mistake`, `miss`, `blunder`), ECO opening book (~50 openings with one-way book exit), Expected Points win probability, and single-move/game accuracy.
  - Side selector (`White` / `Black` / `Both`) so the user can pick which color they want to focus on for review and **Practice Mistakes** drills (board orientation defaults to the chosen side when White or Black is picked).
  - Pre-loaded famous sample games (Paul Morphy's Opera Game & Anderssen's Immortal Game) ready on first load, plus Chess.com & Lichess public API importers and raw PGN paste.
- **Non-Goals:**
  - Backend servers, user accounts, database persistence, or multi-threaded SharedArrayBuffer engines requiring custom server headers.
- **Anti-Goals:**
  - Placeholder/mock engine evaluations, `TODO` stubs, UI thread freezes during analysis, or COOP/COEP-gated engine builds.

## Constraints
- App directory: `chess-analyzer/` inside `d:\chess analyser\`.
- Required dependencies: `chess.js`, `react-chessboard`, `lucide-react`, `recharts`, `clsx`, `tailwind-merge`, `tailwindcss`, `@tailwindcss/vite`, plus `stockfish` (single-threaded JS/WASM assets in `public/stockfish/`) and `vitest` for TDD.
- `npm run build` must succeed with zero TypeScript or bundler errors.
- No COOP/COEP headers required.

## Approaches Considered
1. **Single-Threaded Stockfish WASM Worker + Vite Client App (Chosen):**
   - Copies single-threaded `stockfish.js` and `stockfish.wasm` into `public/stockfish/` (with Blob-URL wrapper fallback) and evaluates `N+1` game positions sequentially with `MultiPV 2`.
   - *Tradeoffs:* Slightly slower than multi-threaded NNUE WASM, but works universally on any local Vite dev server or static host without COOP/COEP headers and keeps the UI completely responsive.
2. **Multi-Threaded Stockfish WASM (`SharedArrayBuffer`):**
   - *Why rejected:* Violates the spec constraint prohibiting COOP/COEP header requirements and breaks on standard static hosting.
3. **Remote/Backend Engine API:**
   - *Why rejected:* Violates the zero-backend requirement.

## Key Decisions (Confirmed)
- **Side Selection to Analyse:** User can pick **White**, **Black**, or **Both** (defaulting cleanly and letting the user switch anytime). Picking White or Black orients the board to that player and filters **Practice Mistakes** (`mistake`, `miss`, `blunder`) to that player's moves (or tests both sides if `Both` is selected).
- **Classifier Gap Definitions:**
  - `onlyMoveGap`: `winProb(PV1) - winProb(PV2)` from `evalBefore` (from the moving player's perspective; if only 1 legal move exists, `forced` takes priority; if engine only reports 1 PV, treat `onlyMoveGap` as `0` unless `forced`).
  - `opponentJustBlundered`: `true` when the immediately preceding ply (`ply - 1`) was classified as `blunder` (or had `drop > 20`).
- **Engine Evaluation Reuse:** Evaluate the starting FEN and each `fenAfter` once sequentially at the chosen depth (`12 / 14 / 16 / 18`), reusing `evalAfter[i]` as `evalBefore[i+1]` to halve Stockfish compute time while guaranteeing consistent evaluations across consecutive plies.
- **Testing & Verification:** Add `vitest` and write failing unit tests before implementing each module (classifier, openings, stockfish UCI parser, game analyzer orchestrator, Chess.com/Lichess importers), then verify `npm run build` and interactive browser rendering.

## Left to the Builder / Implementation Plan
- Exact ECO opening list (~50 canonical lines) in `src/analysis/openings.ts`.
- Exact `react-chessboard` v5 props mapping for square highlights, best-move arrow, and destination-square badge overlay positioning.
- Exact UI polish (progress bar, depth selector, Practice Mistakes hint/retry flow, keyboard shortcuts, and responsive layout).
