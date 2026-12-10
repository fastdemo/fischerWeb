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
    entries.push({ eco: row.eco, name: row.name, key: termKey, pgn: row.pgn })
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

  const data = {
    version: 1,
    source: `lichess-org/chess-openings@${SOURCE_COMMIT.slice(0, 12)} (CC0)`,
    nodes: Object.fromEntries(nodes),
    entries,
    shortest: Object.fromEntries(shortest),
  }
  mkdirSync(join(ROOT, 'src/data'), { recursive: true })
  writeFileSync(join(ROOT, 'src/data/openings.json'), JSON.stringify(data))
  console.log(`DAG: ${nodes.size} nodes, ${entries.length} openings, ${skipped} skipped`)
}

main().catch((e) => { console.error(e); process.exit(1) })
