# Chess Analyzer — Chess.com-Style Game Review & Engine Analyzer

A zero-backend, browser-native **Chess.com-style Game Review & Analyzer** built with **React, TypeScript, Vite, Tailwind CSS, `chess.js`, `react-chessboard`, Recharts, and single-threaded Stockfish 19 WASM**.

All engine analysis, opening detection, move classification, rating estimates, and variation exploration run entirely client-side inside your browser—with **no backend server** and **no COOP/COEP header requirements**.

---

## Features

- **Off-Thread Stockfish 19 WASM (`MultiPV 2`):**
  - Runs single-threaded non-SAB `stockfish.js` / `stockfish.wasm` inside a Web Worker (`public/stockfish/`) with an automatic Blob-URL fallback and abort/drain queue isolation.
  - Configurable search **Depth** (`12 / 14 / 16 / 18`) with live progress tracking and **Cancel** support.
  - **FEN + Depth Evaluation Cache:** LRU in-memory + IndexedDB cache (`evalCache.ts`) for instant re-reviews, exploration, and `Undo Move`.
- **All 12 Move Classifications & Accuracy Math:**
  - Expected Points win-probability conversion and per-move / per-side accuracy.
  - Legal-move Static Exchange Evaluation (SEE) sacrifice detector (`isGenuineSacrifice`) and priority classifier for `Brilliant (!!)`, `Great (!)`, `Best (★)`, `Excellent (👍)`, `Good (✓)`, `Book (📖)`, `Forced (□)`, `Tricky (!?)`, `Inaccuracy (?!)`, `Mistake (?)`, `Miss (✗)`, and `Blunder (??)`.
  - Built-in **113-entry prefix-closed ECO Opening Book** with one-way book exit tracking.
- **Chess.com-Style Match Rating & Summary:**
  - Explicit **White / Black** player bars above and below the board (with color swatches, ratings, captured pieces, and `+N` material balance) that swap automatically with board orientation.
  - **Estimated Match Elo** (50-point increments anchored to match rating pool & outcome) and **Relative Match Elo** delta.
  - Click any non-zero count or classification row in the Summary table to jump directly to matching moves/blunders.
- **Interactive Review & Exploration:**
  - **Analyze Side Selector (`White` / `Black` / `Both`):** Auto-orients the board and scopes **Practice Mistakes** drills.
  - **Free Piece Exploration:** Drag both White and Black pieces freely during review to test variations with live Top-2 PV engine lines, clickable PV continuations, **Undo Move**, and **Back to Game**.
  - **Board & Graph Overlays:** Animated evaluation bar, destination-square classification badge, green best-move arrow, **Show Threat** red arrow toggle, clickable **Key Moments** strip, and interactive Recharts win-probability **Eval Graph**.
  - **Practice Mistakes Mode:** Hides mistakes/misses/blunders and lets you find the best move directly on the board with instant feedback, **Show Best**, and **Next Mistake**.
  - **Keyboard Navigation:** `ArrowLeft`, `ArrowRight`, `Home`, and `End` step smoothly without scrolling the outer page.
- **Game Import, Export & Audio:**
  - Pre-loaded **Opera Game** (Paul Morphy) and **Immortal Game** (Adolf Anderssen), raw **PGN paste**, and zero-auth **Chess.com** & **Lichess** public API importers.
  - **Copy FEN** and **Export Annotated PGN** (with `[%eval ...]` comments and NAG symbols `$1`–`$6`).
  - Synthesized **Chess.com-style Web Audio** wooden board acoustics with a header **Mute / Unmute** toggle.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react`
- **Chess & Engine:** `chess.js` v1.4, `react-chessboard` v5.12, `stockfish` v19.0.2 (single-threaded Lite WASM)
- **Charts & Testing:** `recharts` v3.11, `vitest` v5.1, `@testing-library/react`, `jsdom`, `oxlint`

---

## Project Structure

```text
chess-analyser/
├── chess-analyzer/
│   ├── public/stockfish/
│   │   ├── stockfish.js          # Single-threaded Stockfish 19 Lite JS loader
│   │   └── stockfish.wasm        # Stockfish 19 Lite WASM binary
│   ├── src/
│   │   ├── types/chess.ts        # Shared types, badge metadata & contrast helpers
│   │   ├── engine/
│   │   │   ├── evalCache.ts      # LRU + IndexedDB (fen, depth, multiPv) cache
│   │   │   └── stockfishWorker.ts# UCI Web Worker wrapper (MultiPV 2, UCI validation)
│   │   ├── analysis/
│   │   │   ├── openings.ts       # 113-entry ECO opening book dictionary
│   │   │   ├── classifier.ts     # Expected Points, accuracy, SEE & 12-way classifier + Elo
│   │   │   ├── analyzeGame.ts    # PGN parser & sequential N+1 game analyzer
│   │   │   ├── material.ts       # Captured pieces & net material balance
│   │   │   └── exportPgn.ts      # Annotated PGN exporter ([%eval] + NAGs)
│   │   ├── api/gameImport.ts     # Chess.com, Lichess & classic sample game importers
│   │   ├── audio/chessSounds.ts  # Web Audio wooden board & feedback synthesizer
│   │   ├── components/           # EvalBar, ChessBoardPanel, EvalGraph, MoveList,
│   │   │                         # SummaryPanel, KeyMomentsStrip, ImportModal
│   │   ├── App.tsx               # Main 3-column layout, exploration & Practice Mistakes
│   │   └── index.css             # Tailwind CSS & dark theme styling
│   ├── index.html
│   └── vite.config.ts            # Code-splitting chunks & security headers
└── docs/                         # Build specification, design doc & implementation plan
```

---

## Getting Started

```bash
cd chess-analyzer
npm install
npm run dev
```

Open `http://localhost:5173/` in your browser.

### Available Scripts (`chess-analyzer/`)

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the Vite development server with HMR |
| `npm test` | Run the full Vitest unit & integration test suite |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run build` | Type-check (`tsc -b`) and build the production bundle (`dist/`) |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Lint source files with `oxlint` |

---

## Security & Privacy Notes

- **Zero Backend:** Your PGNs and engine evaluations never leave your browser; external requests are made only to public `api.chess.com` and `lichess.org` endpoints when fetching a username's games.
- **Hardened Inputs & Headers:** Validates FEN inputs before sending UCI commands, enforces `https://api.chess.com/pub/player/` origin/path verification on Chess.com archive URLs, caps PGN/payload sizes, and sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `Permissions-Policy` headers in Vite.
