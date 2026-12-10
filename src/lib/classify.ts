export type MoveClass = 'Book' | 'Best' | 'Good' | 'Inaccuracy' | 'Mistake' | 'Blunder'

export const CLASS_META: Record<MoveClass, { label: string; color: string; bg: string }> = {
  Book: { label: 'Book', color: '#9aa1ad', bg: 'rgba(154,161,173,0.14)' },
  Best: { label: 'Best', color: '#7fb069', bg: 'rgba(127,176,105,0.16)' },
  Good: { label: 'Good', color: '#6ea8d8', bg: 'rgba(110,168,216,0.14)' },
  Inaccuracy: { label: 'Inaccuracy', color: '#e0b458', bg: 'rgba(224,180,88,0.16)' },
  Mistake: { label: 'Mistake', color: '#e07a5f', bg: 'rgba(224,122,95,0.16)' },
  Blunder: { label: 'Blunder', color: '#e0506b', bg: 'rgba(224,80,107,0.18)' },
}

export interface EvalScore {
  /** Centipawns from White's perspective; mate scores are encoded as ±100000. */
  cp: number
}

/** Convert a side-to-move centipawn score to White perspective. */
export function toWhitePerspective(scoreCpSideToMove: number, turn: 'w' | 'b'): number {
  return turn === 'w' ? scoreCpSideToMove : -scoreCpSideToMove
}

/**
 * Classify a move by centipawn loss.
 * - Book moves are handled by the caller (known repertoire/book continuation).
 * - Mate swings (going from winning to losing a forced mate) force Mistake/Blunder.
 */
export function classifyMove(args: {
  /** Eval (White perspective) of the position before the move. */
  beforeWhiteCp: number
  /** Eval (White perspective) after the move. */
  afterWhiteCp: number
  mover: 'w' | 'b'
  isBook: boolean
}): { klass: MoveClass; cpLoss: number } {
  const { beforeWhiteCp, afterWhiteCp, mover, isBook } = args
  if (isBook) return { klass: 'Book', cpLoss: 0 }

  const holder = mover === 'w' ? beforeWhiteCp : -beforeWhiteCp
  const after = mover === 'w' ? afterWhiteCp : -afterWhiteCp
  const loss = Math.max(0, holder - after)

  const MATE = 90_000
  const wasWinningMate = holder >= MATE
  const nowLosingMate = after <= -MATE
  const wasMate = holder >= MATE
  const nowNotMate = after < MATE
  if (wasWinningMate && nowLosingMate) return { klass: 'Blunder', cpLoss: Math.max(loss, 1000) }
  if (wasWinningMate && nowNotMate) return { klass: 'Mistake', cpLoss: Math.max(loss, 300) }
  void wasMate

  if (loss <= 10) return { klass: 'Best', cpLoss: loss }
  if (loss <= 50) return { klass: 'Good', cpLoss: loss }
  if (loss <= 100) return { klass: 'Inaccuracy', cpLoss: loss }
  if (loss <= 300) return { klass: 'Mistake', cpLoss: loss }
  return { klass: 'Blunder', cpLoss: loss }
}

/** Sigmoid win probability from White-perspective centipawns. */
export function winProbability(whiteCp: number): number {
  return 1 / (1 + Math.exp(-whiteCp / 300))
}

/** Format a White-perspective score as +1.24 / M3 / # etc. */
export function formatEval(whiteCp: number): string {
  const MATE = 90_000
  if (whiteCp >= MATE) {
    const n = Math.max(1, Math.round((100_000 - whiteCp) / 2000) || 1)
    return `M${n}`
  }
  if (whiteCp <= -MATE) {
    const n = Math.max(1, Math.round((100_000 + whiteCp) / 2000) || 1)
    return `-M${n}`
  }
  const pawns = whiteCp / 100
  const sign = pawns > 0 ? '+' : ''
  return `${sign}${pawns.toFixed(2)}`
}
