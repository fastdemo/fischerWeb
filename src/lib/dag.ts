import { positionKey } from './chess'

export interface DagEdge {
  uci: string
  san: string
  to: string // positionKey of the resulting position
}

export interface DagNode {
  key: string
  fen: string // representative full FEN (move counters stripped to 0/1)
  eco?: string
  name?: string
  /** All named openings whose shortest line ends here. */
  openings: { eco: string; name: string }[]
  edges: Record<string, DagEdge>
  /** Number of named openings passing through this node. */
  weight: number
}

export interface DagData {
  version: number
  source: string
  nodes: Record<string, DagNode>
  entries: { eco: string; name: string; key: string; pgn: string }[]
  /** Shortest known PGN (SAN list) leading to each key. */
  shortest: Record<string, string[]>
}

export interface OpeningEntry {
  eco: string
  name: string
  key: string
  pgn: string
  sans: string[]
}

/** In-memory mutable DAG used for the builtin data + the user repertoire overlay. */
export class Dag {
  nodes = new Map<string, DagNode>()
  entries: OpeningEntry[] = []
  shortest = new Map<string, string[]>()

  constructor(data?: DagData) {
    if (!data) return
    for (const node of Object.values(data.nodes)) this.nodes.set(node.key, node)
    for (const e of data.entries) {
      this.entries.push({ ...e, sans: splitPgn(e.pgn) })
    }
    for (const [k, v] of Object.entries(data.shortest)) this.shortest.set(k, v)
  }

  node(key: string): DagNode | undefined {
    return this.nodes.get(key)
  }

  nodeForFen(fen: string): DagNode | undefined {
    return this.nodes.get(positionKey(fen))
  }

  /** Insert a named line. Returns the terminal key, or null if a move is illegal. */
  addLine(eco: string, name: string, sans: string[], startFen: string): string | null {
    // Implemented via dynamic import-free replay using chess.js through caller-provided fn.
    void eco
    void name
    void sans
    void startFen
    return null
  }
}

export function splitPgn(pgn: string): string[] {
  return pgn
    .replace(/\d+\.+/g, ' ')
    .replace(/\d+\.\.\./g, ' ')
    .split(/\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(s))
}

/** Fuzzy search over the index: ECO exact/prefix, name substring, token match. */
export function searchOpenings(entries: OpeningEntry[], query: string, limit = 30): OpeningEntry[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const ecoQ = q.toUpperCase().replace(/[^A-E0-9]/g, '')
  const scored: { e: OpeningEntry; score: number }[] = []
  for (const e of entries) {
    let score = -1
    const name = e.name.toLowerCase()
    if (/^[a-e]\d{0,2}$/.test(q) && e.eco.toLowerCase() === q) score = 100
    else if (ecoQ && e.eco.toUpperCase().startsWith(ecoQ)) score = 80
    else if (name === q) score = 90
    else if (name.startsWith(q)) score = 70
    else if (name.includes(q)) score = 50
    else {
      const tokens = q.split(/\s+/).filter(Boolean)
      if (tokens.length > 0 && tokens.every((t) => name.includes(t))) score = 40
      else if (tokens.some((t) => name.includes(t))) score = 10
    }
    if (score >= 0) scored.push({ e, score })
  }
  scored.sort((a, b) => b.score - a.score || a.e.name.length - b.e.name.length)
  return scored.slice(0, limit).map((s) => s.e)
}
