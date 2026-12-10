import { Dag, type DagData, type OpeningEntry } from './dag'

let cached: Dag | null = null
let pending: Promise<Dag> | null = null

/** Lazily loads the compiled DAG (kept out of the initial bundle). */
export async function loadDag(): Promise<Dag> {
  if (cached) return cached
  if (!pending) {
    pending = import('../data/openings.json').then((m) => {
      cached = new Dag(m.default as unknown as DagData)
      return cached
    })
  }
  return pending
}

export function getDag(): Dag | null {
  return cached
}

export function dagReady(): boolean {
  return cached !== null
}

export function dagStats(): { nodes: number; openings: number } {
  return cached ? { nodes: cached.nodes.size, openings: cached.entries.length } : { nodes: 0, openings: 0 }
}

export type { OpeningEntry }
