# Fischer

A minimalist, modular React + TypeScript chess opening trainer and bot sparring app:
Chess.com's structured lesson flow at Lichess speed.

- **Explore** — 3,800+ ECO openings in a FEN-keyed DAG (transpositions merge), fuzzy
  search by ECO / name / position, live Lichess Opening Explorer stats with graceful
  fallback to the local book (no token bundled), move tree with keyboard navigation,
  PGN import/export.
- **Lessons & Review** — step-by-step Learn/Recall walkthroughs with FSRS-lite spaced
  repetition persisted locally; a "Due for review" queue surfaces overdue branches.
- **Sparring** — pick an opening, side, and bot Elo (100–3000 in 50 steps). The bot
  plays the book first, then Stockfish 19 Lite takes over (UCI_Elo at 1350+, shallow
  MultiPV softmax below). Every move is classified Book/Best/Good/Inaccuracy/Mistake/
  Blunder with refutation arrows and one-click retry controls.

## Quick start

```sh
npm install          # installs deps + copies the Stockfish artifacts (postinstall)
npm run dev          # http://localhost:5173
npm test             # unit tests
npm run build        # typecheck + production build
```

## Architecture

| Layer | Notes |
| --- | --- |
| `src/lib/` | chess.js wrapper (strict FEN validation), DAG, explorer client, engine manager, Elo opener, classifier, FSRS, notes, sounds |
| `src/game/` | `OpponentAdapter` interface + `OpeningBookEngineAdapter` (book → engine takeover); the Zustand game controller has no React imports, so future adapters (e.g. a LichessPlayAdapter) plug in without touching board logic |
| `src/components/` | Chessground wrapper, eval bar, move tree, settings drawer, search palette |
| `src/views/` | Explore / Lessons / Sparring |
| `scripts/` | `build-dag.mjs` (TSV → DAG), `copy-engine.mjs` (unmodified engine artifacts) |

Engine safety: every FEN is validated through chess.js before `position fen …` reaches
Stockfish 19 (which terminates on malformed FENs); the worker auto-recovers on error.

## Licensing

Fischer's own code is **Apache-2.0**. Stockfish 19 Lite and Chessground are GPL-3.0 and
ship as unmodified standalone artifacts / external libraries — see
`THIRD_PARTY_NOTICES.md`. The opening dataset is CC0 (lichess-org/chess-openings).

## Deploy

```sh
npm run build
npx wrangler deploy   # fischer.fastdemo.workers.dev
```
