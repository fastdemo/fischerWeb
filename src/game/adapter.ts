import type { Move } from 'chess.js'

/**
 * Plugin seam for opponents. The board/game controller depends only on this
 * interface, so a future LichessPlayAdapter (OAuth + NDJSON streaming via the
 * Lichess Board API) plugs in without touching board logic.
 */
export interface OpponentAdapter {
  /** Called after the user plays a move. `fen` is the position after the move. */
  onUserMove(move: Move, fen: string): void
  /** Ask the opponent for its move in the given position (opponent to move). */
  requestOpponentMove(fen: string): Promise<string | null>
  /** Reset internal state (e.g. book pointers) for a new game. */
  onGameReset(config: OpponentConfig): void
  dispose(): void
}

export interface OpponentConfig {
  /** Which side the human plays. */
  userColor: 'w' | 'b'
  /** Target bot Elo 100..3000 (50 steps). */
  elo: number
  /** Opponent style: exact studied line vs realistic sidelines. */
  style: 'exact' | 'sidelines'
  /** Exact chapter line (required for 'exact'). */
  lineSans?: string[]
  /** Shortest line key for 'exact' matching. */
  lineKey?: string
  /** Opening to stay in, by ECO/name lookup (optional). */
  openingEco?: string
  openingName?: string
}
