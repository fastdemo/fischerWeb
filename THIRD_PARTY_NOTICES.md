# Third-party notices

Fischer's own code is licensed under Apache-2.0 (see `LICENSE`).

The following GPL-3.0 components are **not** part of Fischer's codebase. They are
distributed as unmodified standalone artifacts / external libraries:

## Stockfish 19 Lite (single-threaded WASM)

- Package: `stockfish` 19.0.1 (devDependency, build-time only)
- Artifacts served unmodified from `public/engine/stockfish-19-lite-single.{js,wasm}`
- License: GPL-3.0 (full text: `public/engine/STOCKFISH_COPYING.txt`)
- Upstream: <https://github.com/nmrugg/stockfish.js>

## Chessground (@lichess-org/chessground)

- Version: 10.5.0 (runtime dependency, consumed as an external library via npm; no Fischer code modifies it)
- License: GPL-3.0-or-later
- Upstream: <https://github.com/lichess-org/chessground>

## Chess piece sets (cburnett, merida)

- Vendored unmodified from lichess-org/lila `public/piece/{cburnett,merida}/*.svg`
- License: GPL-3.0-or-later (lichess.org / Colin M.L. Burnett)

## Opening dataset

- lichess-org/chess-openings (`a.tsv`..`e.tsv`), CC0 public domain. Compiled into
  `src/data/openings.json` by `scripts/build-dag.mjs`.

## Other dependencies (permissive)

- chess.js (BSD-2-Clause), zustand (MIT), react/react-dom (MIT), @fontsource/\* (OFL/MIT).
