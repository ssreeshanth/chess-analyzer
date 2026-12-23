# Chess Analyzer (`chess-analyzer`)

Client-side Chess.com-style Game Review & Analyzer built with React 19, TypeScript, Vite 8, Tailwind CSS v4, `chess.js`, `react-chessboard`, Recharts, and single-threaded Stockfish 19 WASM.

See the root [README.md](../README.md) for the full feature list, architecture, and security notes.

## Quick Commands

```bash
npm install
npm run dev       # Start dev server at http://localhost:5173
npm test          # Run Vitest suite (14 test files, 139 tests)
npm run build     # Type-check (tsc -b) and build production bundle
npm run lint      # Run oxlint
npm run preview   # Preview production dist/ locally
```

## Key Implementation Details

- **No COOP/COEP Required:** Uses single-threaded `public/stockfish/stockfish.js` + `stockfish.wasm` (with Blob-URL hash fallback) so it runs cleanly on standard static hosts and Vite dev servers.
- **Production Bundle Splitting:** Lazy-loads `ImportModal` and `EvalGraph` via `React.lazy` and splits `react-vendor`, `chess-vendor`, and `recharts-vendor` chunks in [vite.config.ts](./vite.config.ts).
