/** Typed messages between the main thread and the Stockfish worker wrapper. */

export interface EngineInfo {
  depth: number
  multipv?: number
  scoreCp?: number // centipawns from the side-to-move perspective, if not mate
  mate?: number // mate-in-N from side-to-move perspective
  pv?: string[] // principal variation UCIs
  nodes?: number
  nps?: number
}

export interface EngineRequest {
  id: number
  fen: string
  depth: number
  multiPv: number
  elo?: number // UCI_Elo when LimitStrength is on (1350-2850 effective)
  limitStrength?: boolean
}

export type EngineEvent =
  | { type: 'ready'; requestId: number }
  | { type: 'info'; requestId: number; info: EngineInfo }
  | { type: 'bestmove'; requestId: number; bestmove: string; ponder?: string }
  | { type: 'error'; requestId?: number; message: string }
