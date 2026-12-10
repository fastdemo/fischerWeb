import { createStore } from 'zustand/vanilla'
import { Chess } from 'chess.js'
import type { Move } from 'chess.js'
import { START_FEN, applyUci, positionKey, turnOf, validateFen } from '../lib/chess'
import type { Dag } from '../lib/dag'
import { engineManager, type SearchResult } from '../lib/engineManager'
import { classifyMove, toWhitePerspective, type MoveClass } from '../lib/classify'
import { pickEngineMove } from '../lib/eloOpener'
import type { OpponentAdapter, OpponentConfig } from './adapter'

export type AppMode = 'study' | 'bot'

export interface PlyRecord {
  fenBefore: string
  fenAfter: string
  move: Move
  uci: string
  by: 'user' | 'opponent'
  classification?: MoveClass
  cpLoss?: number
  /** Engine best move (UCI) for this position, when known. */
  bestUci?: string
  bookMove?: boolean
}

export interface EvalState {
  /** White-perspective centipawns; null until first search completes. */
  whiteCp: number | null
  depth: number
  /** PV UCIs of the best line. */
  pv: string[]
  busy: boolean
  error: string | null
}

export interface GameState {
  mode: AppMode
  /** Full history from the initial position. */
  history: PlyRecord[]
  /** Index into history of the viewed ply (-1 = initial position). */
  viewPly: number
  fen: string
  /** Square pair of the last move at viewPly, for board highlight. */
  lastMove: [string, string] | null
  orientation: 'w' | 'b'
  /** Whether it is currently the user's turn to move at the live end. */
  userToMove: boolean
  /** Opponent is thinking. */
  opponentThinking: boolean
  eval: EvalState
  /** Extra arrows to draw (UCI pairs), e.g. lesson hints / refutations. */
  hintArrows: string[]
  /** Squares to highlight (lesson Learn steps). */
  hintSquares: string[]
  statusLine: string | null
  adapter: OpponentAdapter | null
  opponentConfig: OpponentConfig | null
  /** FEN at the end of the book phase (for "Reset to End of Book"). */
  bookEndFen: string | null
  /** Index of the first Mistake/Blunder in history, if any. */
  firstMistakePly: number | null
}

interface GameActions {
  setMode(mode: AppMode): void
  setAdapter(adapter: OpponentAdapter | null, config?: OpponentConfig): void
  reset(config?: { fen?: string; orientation?: 'w' | 'b'; mode?: AppMode }): void
  /** Play a UCI move for whoever is to move at the live end. Returns true if legal. */
  playUci(uci: string, by: 'user' | 'opponent'): boolean
  /** Human move entry point (from board). Handles classification + opponent reply. */
  playUserUci(uci: string): Promise<boolean>
  goToPly(ply: number): void
  stepForward(): void
  stepBack(): void
  /** Keyboard tree navigation helpers use these. */
  toStart(): void
  toEnd(): void
  /** Re-run evaluation for the current view position (throttled by caller). */
  evaluateCurrent(depth?: number): Promise<void>
  setHintArrows(arrows: string[]): void
  setHintSquares(squares: string[]): void
  setStatusLine(line: string | null): void
  setOrientation(o: 'w' | 'b'): void
  /** Undo the last user+opponent pair (Bot practice). */
  undoLastPair(): void
  /** Undo to the retry point: the first Mistake/Blunder position, before that move. */
  retryFromMistake(): void
  /** Reset to the position where the book phase ended. */
  resetToBookEnd(): void
  loadLine(sans: string[], startFen?: string, eco?: string, name?: string): boolean
}

export type GameStore = GameState & GameActions

const initialEval: EvalState = { whiteCp: null, depth: 0, pv: [], busy: false, error: null }

export function createGameStore(dag: () => Dag) {
  const store = createStore<GameStore>()((set, get) => ({
    mode: 'study',
    history: [],
    viewPly: -1,
    fen: START_FEN,
    lastMove: null,
    orientation: 'w',
    userToMove: true,
    opponentThinking: false,
    eval: initialEval,
    hintArrows: [],
    hintSquares: [],
    statusLine: null,
    adapter: null,
    opponentConfig: null,
    bookEndFen: null,
    firstMistakePly: null,

    setMode(mode) {
      set({ mode })
    },

    setAdapter(adapter, config) {
      get().adapter?.dispose()
      set({ adapter, opponentConfig: config ?? get().opponentConfig })
      if (adapter && config) adapter.onGameReset(config)
    },

    reset(opts) {
      const fen = opts?.fen ?? START_FEN
      const orientation = opts?.orientation ?? get().orientation
      set({
        history: [],
        viewPly: -1,
        fen,
        lastMove: null,
        userToMove: turnOf(fen) === orientation,
        opponentThinking: false,
        eval: initialEval,
        hintArrows: [],
        hintSquares: [],
        statusLine: null,
        bookEndFen: null,
        firstMistakePly: null,
        mode: opts?.mode ?? get().mode,
        orientation,
      })
      get().adapter?.onGameReset(get().opponentConfig ?? { userColor: orientation, elo: 1500, style: 'exact' })
      void get().evaluateCurrent()
    },

    playUci(uci, by) {
      const s = get()
      const applied = applyUci(s.fen, uci)
      if (!applied) return false
      const record: PlyRecord = {
        fenBefore: s.fen,
        fenAfter: applied.fen,
        move: applied.move,
        uci,
        by,
        bookMove: isBookMove(dag(), s.fen, uci),
      }
      const history = [...s.history, record]
      const isLive = s.viewPly === s.history.length - 1
      set({
        history,
        fen: applied.fen,
        viewPly: isLive ? history.length - 1 : s.viewPly,
        lastMove: [applied.move.from, applied.move.to],
        userToMove: turnOf(applied.fen) === s.orientation,
      })
      return true
    },

    async playUserUci(uci) {
      const s = get()
      if (!s.userToMove || s.opponentThinking) return false
      const chess = new Chess(s.fen)
      let move: Move
      try {
        move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
      } catch {
        return false
      }
      const fenAfter = chess.fen()
      const fenBefore = s.fen
      const book = isBookMove(dag(), fenBefore, uci)
      const record: PlyRecord = {
        fenBefore,
        fenAfter,
        move,
        uci,
        by: 'user',
        bookMove: book,
      }
      // Classify against engine evals (best-effort; Book short-circuits).
      if (!book) {
        try {
          const before = await engineManager.evaluate(fenBefore, 12)
          const afterRes = await engineManager.evaluate(fenAfter, 12)
          if (before.scoreCp !== null && afterRes.scoreCp !== null) {
            const mover = move.color
            const beforeWhite = toWhitePerspective(before.scoreCp, turnOf(fenBefore))
            const afterWhite = toWhitePerspective(afterRes.scoreCp, turnOf(fenAfter))
            const { klass, cpLoss } = classifyMove({ beforeWhiteCp: beforeWhite, afterWhiteCp: afterWhite, mover, isBook: false })
            record.classification = klass
            record.cpLoss = cpLoss
            record.bestUci = before.bestmove
            if ((klass === 'Mistake' || klass === 'Blunder') && get().firstMistakePly === null) {
              set({ firstMistakePly: get().history.length })
            }
          }
        } catch {
          /* classification is best-effort; move still counts */
        }
      } else {
        record.classification = 'Book'
        record.cpLoss = 0
      }

      const history = [...get().history, record]
      set({
        history,
        fen: fenAfter,
        viewPly: history.length - 1,
        lastMove: [move.from, move.to],
        userToMove: false,
      })
      get().adapter?.onUserMove(move, fenAfter)

      const status = new Chess(fenAfter)
      if (status.isGameOver()) {
        set({ statusLine: status.isCheckmate() ? 'Checkmate' : status.isStalemate() ? 'Stalemate' : 'Draw', userToMove: false })
        void get().evaluateCurrent()
        return true
      }

      // Opponent reply.
      const adapter = get().adapter
      if (adapter) {
        set({ opponentThinking: true })
        try {
          const oppUci = await adapter.requestOpponentMove(fenAfter)
          set({ opponentThinking: false })
          if (oppUci) {
            const applied = applyUci(fenAfter, oppUci)
            if (applied) {
              const oppRecord: PlyRecord = {
                fenBefore: fenAfter,
                fenAfter: applied.fen,
                move: applied.move,
                uci: oppUci,
                by: 'opponent',
                bookMove: isBookMove(dag(), fenAfter, oppUci),
              }
              const h2 = [...get().history, oppRecord]
              const bookEnded = !oppRecord.bookMove && get().bookEndFen === null
              set({
                history: h2,
                fen: applied.fen,
                viewPly: h2.length - 1,
                lastMove: [applied.move.from, applied.move.to],
                userToMove: turnOf(applied.fen) === get().orientation,
                bookEndFen: bookEnded ? fenAfter : get().bookEndFen,
              })
              const endChess = new Chess(applied.fen)
              if (endChess.isGameOver()) {
                set({ statusLine: endChess.isCheckmate() ? 'Checkmate' : endChess.isStalemate() ? 'Stalemate' : 'Draw' })
              }
            }
          }
        } catch {
          set({ opponentThinking: false })
        }
      }
      void get().evaluateCurrent()
      return true
    },

    goToPly(ply) {
      const s = get()
      const clamped = Math.max(-1, Math.min(ply, s.history.length - 1))
      const fen = clamped === -1 ? (s.history[0]?.fenBefore ?? s.fen) : s.history[clamped].fenAfter
      const last = clamped === -1 ? null : ([s.history[clamped].move.from, s.history[clamped].move.to] as [string, string])
      set({ viewPly: clamped, fen, lastMove: last })
    },

    stepForward() {
      get().goToPly(get().viewPly + 1)
    },
    stepBack() {
      get().goToPly(get().viewPly - 1)
    },
    toStart() {
      get().goToPly(-1)
    },
    toEnd() {
      get().goToPly(get().history.length - 1)
    },

    async evaluateCurrent(depth = 14) {
      const s = get()
      const fen = s.viewPly === s.history.length - 1 ? s.fen : s.fen
      if (!validateFen(fen)) return
      set({ eval: { ...get().eval, busy: true, error: null } })
      try {
        const res: SearchResult = await engineManager.evaluate(fen, depth)
        if (get().fen !== fen && get().viewPly !== s.viewPly) return
        const whiteCp = res.scoreCp === null ? null : toWhitePerspective(res.scoreCp, turnOf(fen))
        const pv = res.infos.find((i) => i.multipv === 1)?.pv ?? res.infos[res.infos.length - 1]?.pv ?? []
        set({
          eval: {
            whiteCp,
            depth,
            pv,
            busy: false,
            error: null,
          },
        })
      } catch (err) {
        set({
          eval: {
            ...get().eval,
            busy: false,
            error: err instanceof Error ? err.message : 'engine error',
          },
        })
      }
    },

    setHintArrows(arrows) {
      set({ hintArrows: arrows })
    },
    setHintSquares(squares) {
      set({ hintSquares: squares })
    },
    setStatusLine(line) {
      set({ statusLine: line })
    },
    setOrientation(o) {
      set({ orientation: o })
    },

    undoLastPair() {
      const s = get()
      if (s.opponentThinking) return
      const pop = (h: PlyRecord[]) => {
        const r = h.slice()
        // Drop trailing opponent ply, then the user ply before it.
        if (r.length && r[r.length - 1].by === 'opponent') r.pop()
        if (r.length && r[r.length - 1].by === 'user') r.pop()
        return r
      }
      const history = pop(s.history)
      const fen = history.length ? history[history.length - 1].fenAfter : (s.history[0]?.fenBefore ?? START_FEN)
      const mateIdx = history.findIndex((h) => h.classification === 'Mistake' || h.classification === 'Blunder')
      set({
        history,
        fen,
        viewPly: history.length - 1,
        lastMove: history.length ? [history[history.length - 1].move.from, history[history.length - 1].move.to] : null,
        userToMove: turnOf(fen) === s.orientation && !s.opponentThinking,
        firstMistakePly: mateIdx >= 0 ? mateIdx : null,
        hintArrows: [],
        hintSquares: [],
      })
    },

    retryFromMistake() {
      const s = get()
      const ply = s.firstMistakePly
      if (ply === null || ply < 0) return
      const history = s.history.slice(0, ply)
      const fen = history.length === 0 ? (s.history[0]?.fenBefore ?? START_FEN) : history[history.length - 1].fenAfter
      set({
        history,
        fen,
        viewPly: history.length - 1,
        lastMove: history.length ? [history[history.length - 1].move.from, history[history.length - 1].move.to] : null,
        userToMove: turnOf(fen) === s.orientation,
        firstMistakePly: null,
        hintArrows: [],
      })
      void get().evaluateCurrent()
    },

    resetToBookEnd() {
      const s = get()
      const target = s.bookEndFen
      if (!target) return
      const idx = s.history.findIndex((h) => h.fenAfter === target)
      const history = idx >= 0 ? s.history.slice(0, idx + 1) : s.history
      set({
        history,
        fen: target,
        viewPly: history.length - 1,
        userToMove: turnOf(target) === s.orientation,
        firstMistakePly: null,
      })
      void get().evaluateCurrent()
    },

    loadLine(sans, startFen = START_FEN) {
      const chess = new Chess(startFen)
      const records: PlyRecord[] = []
      for (const san of sans) {
        const before = chess.fen()
        let move: Move
        try {
          move = chess.move(san)
        } catch {
          return false
        }
        const uci = `${move.from}${move.to}${move.promotion ?? ''}`
        records.push({
          fenBefore: before,
          fenAfter: chess.fen(),
          move,
          uci,
          by: move.color === get().orientation ? 'user' : 'opponent',
          bookMove: isBookMove(dag(), before, uci),
          classification: isBookMove(dag(), before, uci) ? 'Book' : undefined,
          cpLoss: isBookMove(dag(), before, uci) ? 0 : undefined,
        })
      }
      set({
        history: records,
        fen: chess.fen(),
        viewPly: records.length - 1,
        lastMove: records.length ? [records[records.length - 1].move.from, records[records.length - 1].move.to] : null,
        userToMove: turnOf(chess.fen()) === get().orientation,
        firstMistakePly: null,
      })
      void get().evaluateCurrent()
      return true
    },
  }))
  return store
}

export function isBookMove(dag: Dag | null | undefined, fen: string, uci: string): boolean {
  if (!dag) return false
  try {
    const node = dag.nodeForFen(fen)
    if (!node) return false
    return uci in node.edges
  } catch {
    return false
  }
}

export function keyOf(fen: string): string {
  return positionKey(fen)
}

export { pickEngineMove }
