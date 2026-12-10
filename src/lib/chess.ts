import { Chess } from 'chess.js'
import type { Move, Square } from 'chess.js'

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

export type Color = 'w' | 'b'

/** Normalize a FEN to the DAG key: board + turn + castling + en-passant. */
export function positionKey(fen: string): string {
  const parts = fen.trim().split(/\s+/)
  const board = parts[0] ?? ''
  const turn = parts[1] ?? 'w'
  const castling = parts[2] ?? '-'
  const ep = parts[3] ?? '-'
  return `${board} ${turn} ${castling} ${ep}`
}

/** Strictly validate a FEN through chess.js. Stockfish 19 terminates on malformed FENs, so nothing reaches the engine unvalidated. */
export function validateFen(fen: string): boolean {
  try {
    new Chess(fen)
    return true
  } catch {
    return false
  }
}

export function parseFen(fen: string): Chess {
  return new Chess(fen)
}

export function turnOf(fen: string): Color {
  const parts = fen.trim().split(/\s+/)
  return (parts[1] === 'b' ? 'b' : 'w') as Color
}

export function legalMoves(fen: string): Move[] {
  return new Chess(fen).moves({ verbose: true })
}

export function legalMoveUCIs(fen: string): string[] {
  return legalMoves(fen).map((m) => moveToUci(m))
}

type UciMove = { from: string; to: string; promotion?: string }

export function moveToUci(m: UciMove): string {
  return `${m.from}${m.to}${m.promotion ?? ''}`
}

export function parseUci(uci: string): UciMove {
  const from = uci.slice(0, 2)
  const to = uci.slice(2, 4)
  const promotion = uci.length > 4 ? uci.slice(4, 5) : undefined
  return promotion ? { from, to, promotion } : { from, to }
}

/** Apply a UCI move to a FEN. Returns the resulting FEN + verbose move, or null if illegal. */
export function applyUci(fen: string, uci: string): { fen: string; move: Move } | null {
  const chess = new Chess(fen)
  try {
    const cmd = parseUci(uci)
    const move = chess.move(cmd)
    return { fen: chess.fen(), move }
  } catch {
    return null
  }
}

/** Apply a SAN move. Returns resulting FEN + verbose move, or null if illegal. */
export function applySan(fen: string, san: string): { fen: string; move: Move } | null {
  const chess = new Chess(fen)
  try {
    const move = chess.move(san)
    return { fen: chess.fen(), move }
  } catch {
    return null
  }
}

/** Chessground dests map for the side to move in `fen`. */
export function destsFromFen(fen: string): Map<string, string[]> {
  const chess = new Chess(fen)
  const map = new Map<string, string[]>()
  for (const m of chess.moves({ verbose: true })) {
    const list = map.get(m.from)
    if (list) {
      if (!list.includes(m.to)) list.push(m.to)
    } else {
      map.set(m.from, [m.to])
    }
  }
  return map
}

/** Replay a SAN sequence from a start FEN. Returns per-step FENs, or null on first illegal move. */
export function replaySan(
  startFen: string,
  sans: string[],
): { fens: string[]; moves: Move[] } | null {
  const chess = new Chess(startFen)
  const fens: string[] = [chess.fen()]
  const moves: Move[] = []
  for (const san of sans) {
    try {
      moves.push(chess.move(san))
    } catch {
      return null
    }
    fens.push(chess.fen())
  }
  return { fens, moves }
}

export function isPromotionMove(fen: string, from: string, to: string): boolean {
  const chess = new Chess(fen)
  const piece = chess.get(from as Square)
  if (!piece || piece.type !== 'p') return false
  const rank = to[1]
  return piece.color === 'w' ? rank === '8' : rank === '1'
}

export function gameStatus(fen: string): {
  check: boolean
  checkmate: boolean
  stalemate: boolean
  draw: boolean
  over: boolean
} {
  const chess = new Chess(fen)
  return {
    check: chess.inCheck(),
    checkmate: chess.isCheckmate(),
    stalemate: chess.isStalemate(),
    draw: chess.isDraw(),
    over: chess.isGameOver(),
  }
}

export { Chess }
export type { Move, Square }
