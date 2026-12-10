#!/usr/bin/env node
// Copies UNMODIFIED Stockfish 19 Lite single-threaded artifacts into public/engine/
// and writes THIRD_PARTY_NOTICES.md / STOC[k]FISH_NOTICE.txt. Fischer's own code is
// Apache-2.0; the GPL-3.0 engine ships as a standalone artifact (see notices).
import { copyFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = join(ROOT, 'node_modules/stockfish/bin')
const DST = join(ROOT, 'public/engine')
mkdirSync(DST, { recursive: true })

for (const f of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']) {
  const from = join(SRC, f)
  if (!existsSync(from)) {
    console.warn(`[copy-engine] missing ${from} — run npm install first. Skipping.`)
    continue
  }
  copyFileSync(from, join(DST, f))
  console.log(`[copy-engine] copied ${f} (unmodified) -> public/engine/`)
}

// Upstream GPL text (unmodified copy for the served artifact).
const copying = join(ROOT, 'node_modules/stockfish/Copying.txt')
if (existsSync(copying)) copyFileSync(copying, join(DST, 'STOCKFISH_COPYING.txt'))

writeFileSync(
  join(ROOT, 'THIRD_PARTY_NOTICES.md'),
  `# Third-party notices\n\n` +
  `Fischer's own code is licensed under Apache-2.0 (see \`LICENSE\`).\n\n` +
  `The following GPL-3.0 components are **not** part of Fischer's codebase. They are\n` +
  `distributed as unmodified standalone artifacts / external libraries:\n\n` +
  `## Stockfish 19 Lite (single-threaded WASM)\n\n` +
  `- Package: \`stockfish\` 19.0.1 (devDependency, build-time only)\n` +
  `- Artifacts served unmodified from \`public/engine/stockfish-19-lite-single.{js,wasm}\`\n` +
  `- License: GPL-3.0 (full text: \`public/engine/STOCKFISH_COPYING.txt\`)\n` +
  `- Upstream: https://github.com/nmrugg/stockfish.js\n\n` +
  `## Chessground (@lichess-org/chessground)\n\n` +
  `- Version: 10.5.0 (runtime dependency, consumed as an external library via npm; no Fischer code modifies it)\n` +
  `- License: GPL-3.0-or-later\n` +
  `- Upstream: https://github.com/lichess-org/chessground\n\n` +
  `## Chess piece sets (cburnett, merida)\n\n` +
  `- Vendored unmodified from lichess-org/lila public/piece/{cburnett,merida}/*.svg\n` +
  `- License: GPL-3.0-or-later (lichess.org / Colin M.L. Burnett)\n\n` +
  `## Opening dataset\n\n` +
  `- lichess-org/chess-openings (a.tsv..e.tsv), CC0 public domain. Compiled into src/data/openings.json by scripts/build-dag.mjs.\n\n` +
  `## Other dependencies (permissive)\n\n` +
  `- chess.js (BSD-2-Clause), zustand (MIT), react/react-dom (MIT), @fontsource/* (OFL/MIT).\n`,
)
console.log('[copy-engine] wrote THIRD_PARTY_NOTICES.md')
