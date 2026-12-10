import type { Dag } from '../lib/dag'
import { applyUci, positionKey } from '../lib/chess'
import { pickEngineMove, thinkDelayMs, type BookStrictness } from '../lib/eloOpener'
import type { OpponentAdapter, OpponentConfig } from './adapter'

export interface BookPickResult {
  uci: string
  isBook: boolean
}

/**
 * Default opponent: opening-book phase along the selected DAG line,
 * then a seamless Stockfish 19 Lite takeover.
 *
 * Book behaviour by strictness:
 * - strict: follow the mainline edge only.
 * - weighted: sample among DAG edges by weight (database-frequency proxy).
 * - deviation: follow the book for at most `deviateAfterPly` plies, then hand over to the engine.
 */
export class OpeningBookEngineAdapter implements OpponentAdapter {
  private config: OpponentConfig | null = null
  private bookPly = 0
  private deviateAfterPly: number | null = null

  private dagFn: () => Dag
  private overlayFn?: () => Map<string, Map<string, { uci: string; san: string; to: string }>>

  constructor(dagFn: () => Dag, overlayFn?: () => Map<string, Map<string, { uci: string; san: string; to: string }>>) {
    this.dagFn = dagFn
    this.overlayFn = overlayFn
  }

  onGameReset(config: OpponentConfig): void {
    this.config = config
    this.bookPly = 0
    this.deviateAfterPly = config.strictness === 'deviation' ? 6 + Math.floor(Math.random() * 5) : null
  }

  onUserMove(): void {
    this.bookPly += 1
  }

  dispose(): void {
    this.config = null
  }

  private bookMove(fen: string, strictness: BookStrictness): string | null {
    const cfg = this.config
    if (!cfg) return null
    const key = positionKey(fen)

    // User repertoire overlay takes precedence.
    const ov = this.overlayFn?.().get(key)
    if (ov && ov.size > 0) {
      const edges = [...ov.values()]
      if (strictness === 'strict') return edges[0].uci
      return edges[Math.floor(Math.random() * edges.length)].uci
    }

    const node = this.dagFn().nodeForFen(fen)
    if (!node || Object.keys(node.edges).length === 0) return null
    const edges = Object.values(node.edges)
    // Prefer edges belonging to the selected opening when one is set.
    let pool = edges
    if (cfg.openingEco) {
      const filtered = edges.filter((e) => {
        const next = this.dagFn().nodes.get(e.to)
        return next?.openings.some((o) => o.eco === cfg.openingEco)
      })
      if (filtered.length > 0) pool = filtered
    }
    if (strictness === 'strict') {
      pool.sort(() => Math.random() - 0.5)
      return pool[0].uci
    }
    // Weighted: prefer high-weight next nodes.
    const weights = pool.map((e) => {
      const next = this.dagFn().nodes.get(e.to)
      return Math.max(1, next?.weight ?? 1)
    })
    const total = weights.reduce((a, b) => a + b, 0)
    let r = Math.random() * total
    for (let i = 0; i < pool.length; i++) {
      r -= weights[i]
      if (r <= 0) return pool[i].uci
    }
    return pool[0].uci
  }

  async requestOpponentMove(fen: string): Promise<string | null> {
    const cfg = this.config ?? { userColor: 'w', elo: 1500, strictness: 'strict' as BookStrictness }
    const beyondDeviation = this.deviateAfterPly !== null && this.bookPly >= this.deviateAfterPly
    const bookUci = beyondDeviation ? null : this.bookMove(fen, cfg.strictness)

    const delay = thinkDelayMs(cfg.elo, bookUci !== null)
    if (delay > 0) await new Promise((r) => setTimeout(r, delay))

    if (bookUci) {
      const applied = applyUci(fen, bookUci)
      if (applied) {
        this.bookPly += 1
        return bookUci
      }
    }
    const pick = await pickEngineMove(fen, cfg.elo)
    return pick.uci
  }
}
