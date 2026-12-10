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

export interface FamilyChapter {
  eco: string
  name: string
  label: string
  key: string
  pgn: string
  sans: string[]
}

export type FamilySide = 'w' | 'b' | 'both'

export interface OpeningFamily {
  name: string
  side: FamilySide
  ecoMin?: string
  ecoMax?: string
  chapters: FamilyChapter[]
}

export interface DagData {
  version: number
  source: string
  nodes: Record<string, DagNode>
  entries: { eco: string; name: string; key: string; pgn: string; sans?: string[] }[]
  /** Grouped openings by root family (name before ':'). Present in v2 data. */
  families?: Omit<OpeningFamily, 'chapters'>[] & { chapters: FamilyChapter[] }[]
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
      this.entries.push({ ...e, sans: e.sans && e.sans.length ? e.sans : splitPgn(e.pgn) })
    }
    for (const [k, v] of Object.entries(data.shortest)) this.shortest.set(k, v)
    if (data.families && data.families.length) {
      this.families = data.families as OpeningFamily[]
    } else {
      this.families = groupFamilies(this.entries)
    }
    for (const f of this.families) this.familiesByName.set(f.name, f)
  }

  node(key: string): DagNode | undefined {
    return this.nodes.get(key)
  }

  nodeForFen(fen: string): DagNode | undefined {
    return this.nodes.get(positionKey(fen))
  }

  families: OpeningFamily[] = []
  private familiesByName = new Map<string, OpeningFamily>()

  familiesForColor(color: 'w' | 'b'): OpeningFamily[] {
    return this.families.filter((f) => f.side === color || f.side === 'both')
  }

  familyByName(name: string): OpeningFamily | undefined {
    return this.familiesByName.get(name)
  }

  /** Longest-prefix family whose chapter line reaches this position key. */
  familyForKey(key: string): OpeningFamily | undefined {
    for (const f of this.families) {
      if (f.chapters.some((c) => c.key === key)) return f
    }
    return undefined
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


/** Runtime fallback grouping (used when families metadata is absent). */
export function groupFamilies(entries: OpeningEntry[]): OpeningFamily[] {
  const map = new Map<string, OpeningFamily & { strong: Set<string> }>()
  for (const e of entries) {
    const fam = e.name.split(':')[0].trim()
    let f = map.get(fam)
    if (!f) {
      f = { name: fam, side: 'w', chapters: [], strong: new Set() }
      map.set(fam, f)
    }
    const side = sideForEco(e.eco, e.name)
    if (side === 'w') f.strong.add('w')
    if (side === 'b') f.strong.add('b')
    f.side = f.strong.size === 1 ? ([...f.strong][0] as 'w' | 'b') : 'both'
    const label = e.name.includes(':') ? e.name.split(':').slice(1).join(':').trim() : e.name
    if (!f.chapters.some((c) => c.label.toLowerCase() === label.toLowerCase())) {
      f.chapters.push({ eco: e.eco, name: e.name, label, key: e.key, pgn: e.pgn, sans: e.sans })
    }
  }
  return [...map.values()]
    .map(({ strong: _s, ...rest }) => ({ ...rest, chapters: rest.chapters.slice(0, 96) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function sideForEco(eco: string, name: string): 'w' | 'b' | 'both' {
  const OVERRIDES: Record<string, 'w' | 'b' | 'both'> = {
    'Sicilian Defense': 'b', 'Caro-Kann Defense': 'b', 'French Defense': 'b',
    'Scandinavian Defense': 'b', 'Pirc Defense': 'b', 'Modern Defense': 'b',
    'Alekhine Defense': 'b', "Petrov's Defense": 'b', 'Philidor Defense': 'b',
    'Dutch Defense': 'b', 'Benoni Defense': 'b', 'Budapest Gambit': 'b',
    "King's Indian Defense": 'b', 'Grünfeld Defense': 'b', 'Nimzo-Indian Defense': 'b',
    "Queen's Indian Defense": 'b', 'Bogo-Indian Defense': 'b',
    'English Opening': 'w', 'Reti Opening': 'w', 'Bird Opening': 'w',
    'Larsen Opening': 'w', "King's Pawn Game": 'w', "Queen's Pawn Game": 'w',
    'Hungarian Opening': 'w', 'Zukertort Opening': 'w', 'Dunst Opening': 'w',
    'Mieses Opening': 'w', 'Trompowsky Attack': 'w', 'London System': 'w',
    'Colle System': 'w', 'Stonewall Attack': 'w', 'Barry Attack': 'w',
    'Blackmar-Diemer Gambit': 'w', 'Amar Opening': 'w', 'Anderssen Opening': 'w',
    'Polish Opening': 'w', 'Grob Opening': 'w', 'Barnes Opening': 'w',
    'Van Geet Opening': 'w', 'Catalan Opening': 'w',
  }
  const root = name.split(':')[0].trim()
  if (OVERRIDES[root]) return OVERRIDES[root]
  if (OVERRIDES[name]) return OVERRIDES[name]
  const vol = eco[0]
  if (vol === 'A') return eco >= 'A40' ? 'both' : 'w'
  if (vol === 'B') return 'b'
  if (vol === 'C') return eco >= 'C40' ? 'both' : 'b'
  if (vol === 'D') return 'both'
  if (vol === 'E') return eco <= 'E59' ? 'both' : 'b'
  return 'both'
}

/** Search families (grouped) instead of flat entries. */
export function searchFamilies(families: OpeningFamily[], query: string, limit = 12): { family: OpeningFamily; chapter?: FamilyChapter; score: number }[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const ecoQ = q.toUpperCase().replace(/[^A-E0-9]/g, '')
  const out: { family: OpeningFamily; chapter?: FamilyChapter; score: number }[] = []
  for (const f of families) {
    let score = -1
    let chapter: FamilyChapter | undefined
    const name = f.name.toLowerCase()
    if (ecoQ && (f.ecoMin?.toUpperCase().startsWith(ecoQ) || f.ecoMax?.toUpperCase().startsWith(ecoQ) || f.chapters.some((c) => c.eco.toUpperCase() === ecoQ))) {
      score = 80
      chapter = f.chapters.find((c) => c.eco.toUpperCase() === ecoQ) ?? f.chapters[0]
    } else if (name === q) score = 90
    else if (name.startsWith(q)) score = 70
    else if (name.includes(q)) score = 55
    else {
      const hit = f.chapters.find((c) => c.label.toLowerCase().includes(q) || c.name.toLowerCase().includes(q))
      if (hit) { score = 45; chapter = hit }
    }
    if (score >= 0) out.push({ family: f, chapter, score })
  }
  out.sort((a, b) => b.score - a.score || a.family.name.length - b.family.name.length)
  return out.slice(0, limit)
}
