#!/usr/bin/env node
// Compiles lichess-org/chess-openings TSVs (a.tsv..e.tsv) into a FEN-keyed DAG.
// Source data: CC0 public domain. Pinned commit for reproducibility.
import { Chess } from 'chess.js'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE_COMMIT = '48a8c0e733facfdc9a3723fe882e51ec28014074'
const RAW = `https://raw.githubusercontent.com/lichess-org/chess-openings/${SOURCE_COMMIT}`

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

function positionKey(fen) {
  const [board, turn = 'w', castling = '-', ep = '-'] = fen.trim().split(/\s+/)
  return `${board} ${turn} ${castling} ${ep}`
}

function splitPgn(pgn) {
  return pgn
    .replace(/\d+\.+/g, ' ')
    .replace(/\d+\.\.\./g, ' ')
    .split(/\s+/)
    .filter((s) => s && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(s))
}

async function fetchText(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`fetch ${url} -> ${res.status}`)
  return res.text()
}

async function main() {
  const files = ['a.tsv', 'b.tsv', 'c.tsv', 'd.tsv', 'e.tsv']
  const rows = []
  for (const f of files) {
    const text = await fetchText(`${RAW}/${f}`)
    const lines = text.trim().split('\n')
    const header = lines[0].split('\t')
    const ecoIdx = header.indexOf('eco')
    const nameIdx = header.indexOf('name')
    const pgnIdx = header.indexOf('pgn')
    for (const line of lines.slice(1)) {
      if (!line.trim()) continue
      const cols = line.split('\t')
      rows.push({ eco: cols[ecoIdx]?.trim(), name: cols[nameIdx]?.trim(), pgn: cols[pgnIdx]?.trim() })
    }
  }

  const nodes = new Map()
  const entries = []
  const shortest = new Map()

  const ensureNode = (key, fen) => {
    if (!nodes.has(key)) {
      nodes.set(key, { key, fen, eco: undefined, name: undefined, openings: [], edges: {}, weight: 0 })
    }
    return nodes.get(key)
  }
  ensureNode(positionKey(START), START)

  let skipped = 0
  for (const row of rows) {
    if (!row.eco || !row.name || !row.pgn) { skipped++; continue }
    const sans = splitPgn(row.pgn)
    const chess = new Chess(START)
    let ok = true
    let curKey = positionKey(chess.fen())
    for (const san of sans) {
      const fromFen = chess.fen()
      let move
      try { move = chess.move(san) } catch { ok = false; break }
      const uci = `${move.from}${move.to}${move.promotion ?? ''}`
      const toKey = positionKey(chess.fen())
      const fromNode = ensureNode(curKey, fromFen)
      ensureNode(toKey, chess.fen())
      if (!fromNode.edges[uci]) fromNode.edges[uci] = { uci, san: move.san, to: toKey }
      curKey = toKey
    }
    if (!ok) { skipped++; continue }
    const termKey = curKey
    const term = ensureNode(termKey, chess.fen())
    term.openings.push({ eco: row.eco, name: row.name })
    if (!term.eco) { term.eco = row.eco; term.name = row.name }
    entries.push({ eco: row.eco, name: row.name, key: termKey, pgn: row.pgn, sans })
    const prev = shortest.get(termKey)
    if (!prev || sans.length < prev.length) shortest.set(termKey, sans)
    // weight: every node on the line gets +1 (opening passes through)
    const c2 = new Chess(START)
    let k = positionKey(c2.fen())
    nodes.get(k).weight += 1
    for (const san of sans) {
      c2.move(san)
      k = positionKey(c2.fen())
      nodes.get(k).weight += 1
    }
  }

  // Strip move counters from representative FENs for stability.
  for (const node of nodes.values()) {
    const parts = node.fen.trim().split(/\s+/)
    node.fen = `${parts[0]} ${parts[1] ?? 'w'} ${parts[2] ?? '-'} ${parts[3] ?? '-'} 0 1`
  }

  // ---- Family grouping (root name before ':'), color heuristic ----
  const OVERRIDES = {
    'Amar Opening': 'w', 'Anderssen Opening': 'w', 'Polish Opening': 'w',
    'Grob Opening': 'w', 'Barnes Opening': 'w', 'Van Geet Opening': 'w',
    'English Opening': 'w', 'Reti Opening': 'w', 'Bird Opening': 'w',
    'Larsen Opening': 'w', 'King\'s Pawn Game': 'w', 'Queen\'s Pawn Game': 'w',
    'Hungarian Opening': 'w', 'Zukertort Opening': 'w', 'Dunst Opening': 'w',
    'Mieses Opening': 'w', 'Trompowsky Attack': 'w', 'London System': 'w',
    'Colle System': 'w', 'Stonewall Attack': 'w', 'Barry Attack': 'w',
    'Blackmar-Diemer Gambit': 'w',
    'Sicilian Defense': 'b', 'Caro-Kann Defense': 'b', 'French Defense': 'b',
    'Scandinavian Defense': 'b', 'Pirc Defense': 'b', 'Modern Defense': 'b',
    'Alekhine Defense': 'b', 'Petrov\'s Defense': 'b', 'Philidor Defense': 'b',
    'Dutch Defense': 'b', 'Benoni Defense': 'b', 'Budapest Gambit': 'b',
    'King\'s Indian Defense': 'b', 'Grünfeld Defense': 'b', 'Nimzo-Indian Defense': 'b',
    'Queen\'s Indian Defense': 'b', 'Bogo-Indian Defense': 'b', 'Catalan Opening': 'w',
    'Queen\'s Gambit Declined': 'both', 'Queen\'s Gambit Accepted': 'both',
    'Semi-Slav Defense': 'both', 'Slav Defense': 'both', 'Tarrasch Defense': 'both',
    'Albin Countergambit': 'both', 'Chigorin Defense': 'both',
    'Ruy Lopez': 'both', 'Italian Game': 'both', 'Spanish Game': 'both',
    'Vienna Game': 'both', 'Scotch Game': 'both', 'Four Knights Game': 'both',
    'King\'s Gambit': 'both', 'King\'s Gambit Accepted': 'both',
    'Evans Gambit': 'both', 'Two Knights Defense': 'both',
    'Sicilian Defense: Alapin': 'b',
  }
  const defaultSide = (eco, name) => {
    if (OVERRIDES[name] || OVERRIDES[name.split(':')[0].trim()]) return OVERRIDES[name] || OVERRIDES[name.split(':')[0].trim()]
    const vol = eco[0]
    if (vol === 'A') return eco >= 'A40' ? 'both' : 'w'
    if (vol === 'B') return 'b'
    if (vol === 'C') return eco >= 'C40' ? 'both' : 'b'
    if (vol === 'D') return 'both'
    if (vol === 'E') return eco <= 'E59' ? 'both' : 'b'
    return 'both'
  }
  const famMap = new Map()
  for (const e of entries) {
    const fam = e.name.split(':')[0].trim()
    if (!famMap.has(fam)) famMap.set(fam, { name: fam, side: 'w', ecos: new Set(), variations: [] })
    const f = famMap.get(fam)
    f.ecos.add(e.eco)
    const side = defaultSide(e.eco, e.name)
    // Strong signals (w/b) win; 'both' only when a strong signal exists on each side
    // or no strong signal exists at all.
    f.strong = f.strong || new Set()
    if (side === 'w') f.strong.add('w')
    if (side === 'b') f.strong.add('b')
    f.side = f.strong.size === 1 ? [...f.strong][0] : 'both'
    f.variations.push(e)
  }
  const families = [...famMap.values()].map((f) => {
    const vars = f.variations
    // Shortest lines first, but always include the canonical main lines:
    // keep the first chapter of each ECO volume (B20/B22/.../B90) so famous
    // variations (Najdorf B90, Dragon B70) are never crowded out by 2-move stubs.
    vars.sort((a, b) => a.sans?.length - b.sans?.length || a.eco.localeCompare(b.eco))
    // Pick by ECO bucket so each distinct ECO keeps its shortest line first,
    // then fill remaining by overall frequency proxy (shortest lines).
    const buckets = new Map()
    for (const v of vars) {
      if (!buckets.has(v.eco)) buckets.set(v.eco, [])
      buckets.get(v.eco).push(v)
    }
    const picked = [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, arr]) => arr[0])
    const rest = vars.filter((v) => !picked.includes(v))
    const ordered = [...picked, ...rest]
    const seen = new Set()
    const chapters = []
    for (const v of ordered) {
      const label = v.name.includes(':') ? v.name.split(':').slice(1).join(':').trim() : v.name
      const key = label.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      chapters.push({ eco: v.eco, name: v.name, label, key: v.key, pgn: v.pgn, sans: v.sans })
      if (chapters.length >= 96) break
    }
    const ecos = [...f.ecos].sort()
    return { name: f.name, side: f.side, ecoMin: ecos[0], ecoMax: ecos[ecos.length-1], chapters }
  }).sort((a, b) => a.name.localeCompare(b.name))

  const data = {
    version: 2,
    source: `lichess-org/chess-openings@${SOURCE_COMMIT.slice(0, 12)} (CC0)`,
    nodes: Object.fromEntries(nodes),
    entries,
    families,
    shortest: Object.fromEntries(shortest),
  }
  mkdirSync(join(ROOT, 'src/data'), { recursive: true })
  writeFileSync(join(ROOT, 'src/data/openings.json'), JSON.stringify(data))
  console.log(`DAG: ${nodes.size} nodes, ${entries.length} openings, ${families.length} families, ${skipped} skipped`)
}

main().catch((e) => { console.error(e); process.exit(1) })
