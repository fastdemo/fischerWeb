import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import { lazy, Suspense } from 'react'
import Board from './components/Board'
import EvalBar from './components/EvalBar'
import MoveTree from './components/MoveTree'
import SettingsDrawer from './components/SettingsDrawer'
import SearchPalette from './components/SearchPalette'
import PromotionPicker from './components/PromotionPicker'
import type { StudySelection } from './views/StudyView'
import type { OpponentStyle } from './lib/eloOpener'
import { createGameStore, type AppMode, type PlyRecord } from './game/controller'
import { OpeningBookEngineAdapter } from './game/bookEngineAdapter'
import { getDag, loadDag } from './lib/openingsData'
import type { FamilyChapter } from './lib/dag'
import { START_FEN, applyUci, positionKey, replaySan, turnOf } from './lib/chess'
import { engineManager } from './lib/engineManager'
import { useSettingsStore } from './stores/settingsStore'
import { useProgressStore } from './stores/progressStore'
import { useAppStore } from './stores/appStore'
import { playSound, soundForMove } from './lib/sound'
import { compileOverlay, downloadText, parsePgnText, toPgn, type RepertoireLine } from './lib/pgn'
import { dueCards } from './lib/fsrs'
import { Chess } from 'chess.js'
import type { Move } from 'chess.js'

const StudyView = lazy(() => import('./views/StudyView'))
const BotView = lazy(() => import('./views/BotView'))

const REPERTOIRE_KEY = 'fischer-repertoire-v1'

function loadRepertoire(): RepertoireLine[] {
  try {
    const raw = localStorage.getItem(REPERTOIRE_KEY)
    return raw ? (JSON.parse(raw) as RepertoireLine[]) : []
  } catch {
    return []
  }
}

function uciOf(m: Move): string {
  return `${m.from}${m.to}${m.promotion ?? ''}`
}

export default function App() {
  const [dagState, setDagState] = useState<ReturnType<typeof getDag>>(null)
  const dag = dagState
  useEffect(() => {
    let alive = true
    void loadDag().then((d) => {
      if (alive) setDagState(d)
    })
    return () => {
      alive = false
    }
  }, [])
  const gameStoreRef = useRef<ReturnType<typeof createGameStore> | null>(null)
  if (!gameStoreRef.current) gameStoreRef.current = createGameStore(() => getDag() ?? ({} as never))
  const store = gameStoreRef.current

  const mode = useAppStore((s) => s.mode)
  const setModeUi = useAppStore((s) => s.setMode)
  const settingsOpen = useAppStore((s) => s.settingsOpen)
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen)
  const paletteOpen = useAppStore((s) => s.paletteOpen)
  const setPaletteOpen = useAppStore((s) => s.setPaletteOpen)

  const { history, viewPly, fen, lastMove, orientation, userToMove, opponentThinking, eval: evalState, hintArrows, hintSquares, statusLine } =
    useStore(store, useShallow((s) => ({
      history: s.history,
      viewPly: s.viewPly,
      fen: s.fen,
      lastMove: s.lastMove,
      orientation: s.orientation,
      userToMove: s.userToMove,
      opponentThinking: s.opponentThinking,
      eval: s.eval,
      hintArrows: s.hintArrows,
      hintSquares: s.hintSquares,
      statusLine: s.statusLine,
    })))

  const evalVisible = useSettingsStore((s) => s.evalBarVisible)
  const soundPrefs = useSettingsStore(useShallow((s) => ({
    enabled: s.soundEnabled,
    move: s.soundMove,
    capture: s.soundCapture,
    check: s.soundCheck,
    castle: s.soundCastle,
    error: s.soundError,
  })))

  const cards = useProgressStore((s) => s.cards)
  const reviewDueCount = useMemo(() => dueCards(cards).length, [cards])

  const [selection, setSelection] = useState<StudySelection | null>(null)
  const [testMode, setTestMode] = useState(false)
  const [hintStep, setHintStep] = useState(0)
  const [botElo, setBotElo] = useState(1500)
  const [botStyle, setBotStyle] = useState<OpponentStyle>('exact')
  const [promo, setPromo] = useState<{ from: string; to: string; resolve: (v: string | null) => void } | null>(null)
  const [repertoire, setRepertoire] = useState<RepertoireLine[]>(() => loadRepertoire())
  const [pgnNotice, setPgnNotice] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const evalTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const studyStartedRef = useRef<number>(Date.now())
  const studyMistakesRef = useRef(0)

  useEffect(() => {
    try {
      localStorage.setItem(REPERTOIRE_KEY, JSON.stringify(repertoire))
    } catch {
      /* storage unavailable */
    }
  }, [repertoire])
  const overlay = useMemo(() => compileOverlay(repertoire), [repertoire])

  const adapterRef = useRef<OpeningBookEngineAdapter | null>(null)
  useEffect(() => {
    if (!dag) return
    if (!adapterRef.current) adapterRef.current = new OpeningBookEngineAdapter(() => dag, () => overlay)
    const adapter = adapterRef.current
    store.setState({ adapter })
    adapter.onGameReset({
      userColor: selection?.userColor ?? 'w',
      elo: botElo,
      style: botStyle,
      openingEco: selection?.chapter.eco,
      openingName: selection?.chapter.name,
      lineSans: selection?.chapter.sans,
      lineKey: selection?.chapter.key,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dag, overlay, botElo, botStyle, selection?.userColor, selection?.chapter.eco, selection?.chapter.key])

  useEffect(() => {
    store.getState().reset({ orientation: 'w' })
    void engineManager.ensureReady().catch(() => {
      /* engine status surfaces in the eval area */
    })
    return () => {
      engineManager.dispose()
      adapterRef.current?.dispose()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Live eval (debounced) only when the eval bar is enabled — hidden board stays quiet.
  useEffect(() => {
    if (!evalVisible) return
    if (evalTimer.current) clearTimeout(evalTimer.current)
    evalTimer.current = setTimeout(() => {
      void store.getState().evaluateCurrent(12)
    }, 180)
    return () => {
      if (evalTimer.current) clearTimeout(evalTimer.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, viewPly, evalVisible])

  const playMoveSound = (move: Move) => {
    if (!soundPrefs.enabled) return
    const kind = soundForMove({ captured: !!move.captured, castle: move.isKingsideCastle() || move.isQueensideCastle(), check: false })
    if (kind === 'move' && !soundPrefs.move) return
    if (kind === 'capture' && !soundPrefs.capture) return
    if (kind === 'castle' && !soundPrefs.castle) return
    playSound(kind)
  }

  // ----- Study line (chapter) state -----
  const chapterMoves = useMemo<Move[]>(() => {
    if (!selection) return []
    const replay = replaySan(START_FEN, selection.chapter.sans)
    return replay ? replay.moves : []
  }, [selection])

  const expectedUciAtPly = (ply: number): string | null => {
    const m = chapterMoves[ply]
    return m ? uciOf(m) : null
  }

  const loadChapterAt = (sel: StudySelection, ply: number) => {
    const replay = replaySan(START_FEN, sel.chapter.sans)
    if (!replay) return
    const clamped = Math.max(-1, Math.min(ply, replay.moves.length - 1))
    const chess = new Chess(START_FEN)
    for (let i = 0; i <= clamped; i++) chess.move(sel.chapter.sans[i])
    store.setState({
      history: replay.moves.map((m, i) => ({
        fenBefore: replay.fens[i],
        fenAfter: replay.fens[i + 1],
        move: m,
        uci: uciOf(m),
        by: 'opponent' as const,
      })),
      fen: chess.fen(),
      viewPly: clamped,
      lastMove: clamped >= 0 ? [replay.moves[clamped].from, replay.moves[clamped].to] : null,
      userToMove: false,
      orientation: sel.userColor,
    })
    setHintStep(0)
    applyWalkthroughHint(sel, clamped)
  }

  const applyWalkthroughHint = (sel: StudySelection, ply: number) => {
    if (testMode) {
      store.getState().setHintArrows([])
      store.getState().setHintSquares([])
      return
    }
    const replay = replaySan(START_FEN, sel.chapter.sans)
    if (!replay) return
    const m = replay.moves[ply]
    if (!m) {
      store.getState().setHintArrows([])
      store.getState().setHintSquares([sel.chapter.sans[0] ? '' : ''].filter(Boolean))
      return
    }
    store.getState().setHintArrows([uciOf(m)])
    store.getState().setHintSquares([m.from, m.to])
  }

  const selectStudy = (sel: StudySelection) => {
    setSelection(sel)
    setTestMode(false)
    setHintStep(0)
    studyStartedRef.current = Date.now()
    studyMistakesRef.current = 0
    loadChapterAt(sel, -1)
  }

  const advanceHint = () => {
    if (!selection) return
    // Current step's move is chapterMoves[viewPly]; hint targets the NEXT user move.
    // In walkthrough, the highlighted move is the one just played; hint reveals the next recommended move.
    const nextPly = viewPly + 1
    if (nextPly >= chapterMoves.length) return
    const m = chapterMoves[nextPly]
    if (hintStep === 0) {
      setHintStep(1)
      store.getState().setHintSquares([m.from])
      store.getState().setHintArrows([])
    } else if (hintStep === 1) {
      setHintStep(2)
      store.getState().setHintSquares([m.from, m.to])
      store.getState().setHintArrows([uciOf(m)])
    } else {
      setHintStep(0)
      applyWalkthroughHint(selection, viewPly)
    }
  }

  const advanceHintBot = () => {
    if (!selection) return
    // Bot hint: engine best move for the current position (fast depth).
    void (async () => {
      try {
        const res = await engineManager.evaluate(fen, 10)
        const best = res.bestmove
        if (!best) return
        if (hintStep === 0) {
          setHintStep(1)
          store.getState().setHintSquares([best.slice(0, 2)])
          store.getState().setHintArrows([])
        } else if (hintStep === 1) {
          setHintStep(2)
          store.getState().setHintArrows([best])
        } else {
          setHintStep(0)
          store.getState().setHintArrows([])
          store.getState().setHintSquares([])
        }
      } catch {
        /* engine unavailable — hint stays silent */
      }
    })()
  }

  const handleBoardMove = async (uci: string): Promise<boolean> => {
    const s = store.getState()
    if (mode === 'study') {
      if (testMode && s.viewPly === s.history.length - 1) {
        // Validate against the next expected user move.
        const expectedPly = s.history.length // next chapter ply to play
        const expected = expectedUciAtPly(expectedPly)
        if (!expected) return false
        if (uci !== expected) {
          studyMistakesRef.current += 1
          playSound('illegal')
          // Flash the correct arrow briefly (spec: hints hidden; this keeps motion honest).
          s.setHintArrows([expected])
          setTimeout(() => store.getState().setHintArrows([]), 900)
          return false
        }
        const applied = applyUci(s.fen, uci)
        if (!applied) return false
        const rec: PlyRecord = { fenBefore: s.fen, fenAfter: applied.fen, move: applied.move, uci, by: 'user' }
        const h = [...s.history, rec]
        store.setState({ history: h, fen: applied.fen, viewPly: h.length - 1, lastMove: [applied.move.from, applied.move.to] })
        playMoveSound(applied.move)
        // Auto-play the opponent's chapter reply.
        const replyPly = h.length
        const replyUci = expectedUciAtPly(replyPly)
        if (replyUci) {
          const rep = applyUci(applied.fen, replyUci)
          if (rep) {
            const h2 = [...h, { fenBefore: applied.fen, fenAfter: rep.fen, move: rep.move, uci: replyUci, by: 'opponent' as const }]
            store.setState({ history: h2, fen: rep.fen, viewPly: h2.length - 1, lastMove: [rep.move.from, rep.move.to] })
            playMoveSound(rep.move)
          }
        }
        setHintStep(0)
        maybeFinishTestMode()
        return true
      }
      // Walkthrough (non-test): free navigation; playing a move appends/truncates like before.
      const applied = applyUci(s.fen, uci)
      if (!applied) return false
      const base = s.viewPly === s.history.length - 1 ? s.history : s.history.slice(0, s.viewPly + 1)
      const rec: PlyRecord = {
        fenBefore: s.fen,
        fenAfter: applied.fen,
        move: applied.move,
        uci,
        by: 'user',
      }
      store.setState({
        history: [...base, rec],
        fen: applied.fen,
        viewPly: base.length,
        lastMove: [applied.move.from, applied.move.to],
        userToMove: true,
      })
      playMoveSound(applied.move)
      setHintStep(0)
      return true
    }
    // Bot practice.
    const before = s.fen
    const ok = await s.playUserUci(uci)
    if (ok) {
      const applied = applyUci(before, uci)
      if (applied) playMoveSound(applied.move)
      void surfaceRefutation(before, uci)
      setHintStep(0)
    }
    return ok
  }

  const maybeFinishTestMode = () => {
    if (!selection) return
    const s = store.getState()
    // Chapter complete when history covers all plies.
    if (s.history.length >= chapterMoves.length) {
      const correct = studyMistakesRef.current === 0
      const fastMs = Date.now() - studyStartedRef.current
      useProgressStore.getState().ensureCard(selection.chapter.key)
      useProgressStore.getState().recordRecall(selection.chapter.key, { correct, fastMs })
      useProgressStore.getState().recordLineAttempt(`${selection.chapter.eco}:${selection.chapter.name}`, correct)
    }
  }

  const surfaceRefutation = async (fenBefore: string, uci: string) => {
    const s = store.getState()
    const rec = [...s.history].reverse().find((h) => h.uci === uci && h.by === 'user')
    if (!rec || !rec.classification) return
    if ((rec.classification === 'Mistake' || rec.classification === 'Blunder') && rec.bestUci) {
      s.setHintArrows([rec.bestUci])
    } else if (rec.classification !== 'Book') {
      s.setHintArrows([])
    }
    if (rec.classification && rec.classification !== 'Book') {
      useProgressStore.getState().recordLineAttempt(`bot:${positionKey(fenBefore)}`, rec.classification === 'Best' || rec.classification === 'Good')
    }
  }

  // ----- Study <-> Bot handoff -----
  const startBotFromStudy = () => {
    if (!selection) return
    setModeUi('bot')
    store.getState().setMode('bot')
    setHintStep(0)
    store.getState().reset({ orientation: selection.userColor })
    adapterRef.current?.onGameReset({
      userColor: selection.userColor,
      elo: botElo,
      style: botStyle,
      openingEco: selection.chapter.eco,
      openingName: selection.chapter.name,
      lineSans: selection.chapter.sans,
      lineKey: selection.chapter.key,
    })
    const ok = store.getState().loadLine(selection.chapter.sans)
    if (ok) {
      store.setState({ orientation: selection.userColor, userToMove: turnOf(store.getState().fen) === selection.userColor })
      // If the bot (opponent) is to move first, kick it off.
      if (turnOf(store.getState().fen) !== selection.userColor) {
        void kickBotMove()
      }
    }
    playSound('select')
  }

  const kickBotMove = async () => {
    const s = store.getState()
    const adapter = s.adapter
    if (!adapter || s.opponentThinking) return
    store.setState({ opponentThinking: true })
    try {
      const oppUci = await adapter.requestOpponentMove(s.fen)
      store.setState({ opponentThinking: false })
      if (oppUci) {
        const applied = applyUci(s.fen, oppUci)
        if (applied) {
          const h = [...store.getState().history, { fenBefore: s.fen, fenAfter: applied.fen, move: applied.move, uci: oppUci, by: 'opponent' as const }]
          store.setState({
            history: h,
            fen: applied.fen,
            viewPly: h.length - 1,
            lastMove: [applied.move.from, applied.move.to],
            userToMove: turnOf(applied.fen) === store.getState().orientation,
          })
        }
      }
    } catch {
      store.setState({ opponentThinking: false })
    }
  }

  const newBotGame = () => {
    setHintStep(0)
    store.getState().setHintArrows([])
    store.getState().setHintSquares([])
    if (selection) {
      startBotFromStudy()
    } else {
      store.getState().reset({ orientation: store.getState().orientation })
    }
  }

  // ----- Mode switching -----
  const switchMode = (m: AppMode) => {
    setModeUi(m)
    store.getState().setMode(m)
    setHintStep(0)
  }

  // ----- PGN (settings drawer) -----
  const importPgnFile = async (file: File) => {
    const text = await file.text()
    const parsed = parsePgnText(text)
    if (parsed.sans.length === 0) {
      setPgnNotice('No moves found in that PGN.')
      return
    }
    const name = parsed.headers['White'] && parsed.headers['Black'] ? `${parsed.headers['White']} vs ${parsed.headers['Black']}` : file.name.replace(/\.pgn$/i, '')
    const replay = replaySan(START_FEN, parsed.sans)
    if (!replay) {
      setPgnNotice('That PGN has an illegal move — nothing imported.')
      return
    }
    const line: RepertoireLine = {
      id: `${Date.now()}`,
      name: name || 'Imported line',
      eco: parsed.headers['ECO'] ?? '—',
      sans: parsed.sans,
      pgn: text,
    }
    setRepertoire((r) => [...r, line])
    store.getState().loadLine(parsed.sans)
    setPgnNotice(`Imported "${line.name}" (${parsed.sans.length} plies) into your repertoire.`)
  }

  const exportPgn = () => {
    const sans = history.map((h) => h.move.san)
    downloadText('fischer.pgn', toPgn(sans), 'application/x-chess-pgn')
  }

  // ----- Keyboard / promotion -----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        store.getState().stepBack()
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        store.getState().stepForward()
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        store.getState().toStart()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        store.getState().toEnd()
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen(!paletteOpen)
      } else if (e.key === 'Escape') {
        setPaletteOpen(false)
        setSettingsOpen(false)
        setPromo((p) => {
          p?.resolve(null)
          return null
        })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paletteOpen])

  // Keep walkthrough hints in sync when stepping in Study (non-test).
  // IMPORTANT: stepForward/stepBack only move viewPly — the underlying history
  // must already contain the full chapter for navigation to reach later plies.
  useEffect(() => {
    if (mode !== 'study' || !selection || testMode) return
    if (hintStep > 0) return
    applyWalkthroughHint(selection, viewPly)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, selection, viewPly, testMode, chapterMoves.length])

  const requestPromotion = (info: { from: string; to: string }): Promise<string | null> =>
    new Promise((resolve) => {
      void info
      setPromo({ from: info.from, to: info.to, resolve })
    })

  // ----- Derived -----
  const interactive =
    mode === 'bot'
      ? userToMove && !opponentThinking && viewPly === history.length - 1
      : true

  const squaresHint = mode === 'study' ? hintSquares : []
  const arrowsHint = mode === 'study' ? (testMode && hintStep === 0 ? [] : hintArrows) : hintArrows

  const refutationArrows = useMemo(() => {
    if (mode !== 'bot') return [] as string[]
    const rec = history[viewPly]
    if (!rec || rec.by !== 'user' || !rec.classification) return []
    if (rec.classification === 'Mistake' || rec.classification === 'Blunder') {
      return rec.bestUci ? [rec.bestUci] : []
    }
    return []
  }, [mode, history, viewPly])

  const currentOpening = dag?.nodeForFen(fen)?.openings[0]
  const botOpeningLabel = selection
    ? `${selection.chapter.eco} ${selection.family.name}${selection.chapter.label !== selection.family.name ? ` — ${selection.chapter.label}` : ''} · as ${selection.userColor === 'w' ? 'White' : 'Black'}`
    : currentOpening
      ? `${currentOpening.eco} ${currentOpening.name}`
      : null

  return (
    <div className="flex min-h-screen flex-col bg-surface-0 text-ink">
      <header className="flex items-center gap-3 border-b border-line bg-surface-1 px-4 py-2">
        <span className="text-[15px] font-semibold tracking-tight">Fischer</span>
        <nav className="ml-auto flex items-center gap-1" aria-label="Primary">
          {(
            [
              ['study', 'Study'],
              ['bot', 'Play Bot'],
            ] as [AppMode, string][]
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              onClick={() => switchMode(m)}
              aria-current={mode === m ? 'page' : undefined}
              className={`rounded-md px-3 py-1.5 text-[13px] ${mode === m ? 'border border-accent bg-accent/15 font-medium text-ink' : 'border border-transparent text-ink-dim hover:text-ink'}`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="ml-1 rounded-md border border-line px-2.5 py-1.5 font-mono text-[12px] text-ink-dim hover:text-ink"
            aria-label="Search openings (Command K)"
          >
            ⌘K
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="rounded-md border border-line p-1.5 text-ink-dim hover:text-ink"
            aria-label="Open settings"
            title="Settings"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-[1500px] flex-1 flex-col gap-4 p-4 lg:flex-row">
        <section className="flex flex-col items-start gap-3 lg:w-[65%] lg:shrink-0" aria-label="Board">
          <div className="flex items-stretch gap-2 self-stretch">
            {evalVisible && (
              <div className="flex items-stretch">
                <EvalBar whiteCp={evalState.whiteCp} orientation={orientation} />
              </div>
            )}
            <div className="aspect-square w-full overflow-hidden rounded-lg border border-line bg-surface-1">
              <Board
                fen={fen}
                orientation={orientation}
                interactive={interactive}
                lastMove={lastMove}
                hintArrows={arrowsHint}
                hintSquares={squaresHint}
                arrows={refutationArrows}
                onMove={handleBoardMove}
                onPromotionRequest={requestPromotion}
              />
            </div>
          </div>

          <div className="flex w-full flex-wrap items-center gap-1.5">
            <NavBtn label="⏮" title="Start (↑)" onClick={() => store.getState().toStart()} />
            <NavBtn label="◀" title="Back (←)" onClick={() => store.getState().stepBack()} />
            <NavBtn label="▶" title="Forward (→)" onClick={() => store.getState().stepForward()} />
            <NavBtn label="⏭" title="End (↓)" onClick={() => store.getState().toEnd()} />
            <button
              type="button"
              onClick={() => store.getState().setOrientation(orientation === 'w' ? 'b' : 'w')}
              className="rounded-md border border-line px-2.5 py-1.5 text-[12px] text-ink-dim hover:text-ink"
            >
              Flip
            </button>
            <span className="ml-auto flex items-center gap-2">
              {currentOpening && (
                <span className="rounded bg-accent px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent-ink">{currentOpening.eco}</span>
              )}
              <span className="max-w-64 truncate text-[12px] text-ink-dim">
                {selection ? `${selection.family.name} — ${selection.chapter.label}` : currentOpening?.name ?? (history.length ? '' : 'Starting position')}
              </span>
            </span>
          </div>

        </section>

        <section className="min-w-0 flex-1 rounded-lg border border-line bg-surface-1" aria-label={`${mode} panel`}>
          <div className="flex h-[calc(100vh-140px)] min-h-[480px] flex-col">
            <Suspense fallback={<p className="px-4 py-6 text-sm text-ink-dim">Loading…</p>}>
              {mode === 'study' &&
                (dag ? (
                  <StudyView
                    dag={dag}
                    selection={selection}
                    onSelect={selectStudy}
                    onBackToPicker={() => {
                      setSelection(null)
                      store.getState().reset({ orientation: 'w' })
                    }}
                    viewPly={viewPly}
                    chapterMoves={chapterMoves}
                    onPracticeBot={startBotFromStudy}
                    testMode={testMode}
                    onToggleTestMode={(v) => {
                      setTestMode(v)
                      setHintStep(0)
                      if (v && selection) {
                        studyStartedRef.current = Date.now()
                        studyMistakesRef.current = 0
                        loadChapterAt(selection, -1)
                        store.getState().setHintArrows([])
                        store.getState().setHintSquares([])
                      } else if (selection) {
                        loadChapterAt(selection, viewPly)
                      }
                    }}
                    hintStep={hintStep}
                    onHint={advanceHint}
                    reviewDue={reviewDueCount}
                    onReviewDue={() => {
                      const due = dueCards(cards)
                      const first = due[0]
                      if (!first || !dag) return
                      const fam = dag.familyForKey(first.key)
                      const ch = fam?.chapters.find((c) => c.key === first.key) ?? fam?.chapters[0]
                      if (fam && ch) selectStudy({ family: fam, chapter: ch, userColor: 'w' })
                    }}
                  />
                ) : (
                  <p className="px-4 py-6 text-sm text-ink-dim">Loading opening book…</p>
                ))}
              {mode === 'bot' &&
                (dag ? (
                  <>
                    <BotView
                      config={{ openingLabel: botOpeningLabel, elo: botElo, style: botStyle }}
                      onEloChange={setBotElo}
                      onStyleChange={setBotStyle}
                      onHint={advanceHintBot}
                      hintStep={hintStep}
                      onUndo={() => store.getState().undoLastPair()}
                      canUndo={history.length > 0}
                      onNewGame={newBotGame}
                      history={history}
                      thinking={opponentThinking}
                      statusLine={statusLine}
                      userToMove={userToMove}
                    />
                    <div className="border-t border-line">
                      <MoveTree history={history} viewPly={viewPly} onSelect={(ply) => store.getState().goToPly(ply)} onPlayUci={(uci) => void handleBoardMove(uci)} />
                    </div>
                  </>
                ) : (
                  <p className="px-4 py-6 text-sm text-ink-dim">Loading opening book…</p>
                ))}
            </Suspense>

            {mode === 'study' && (
              <div className="hidden border-t border-line lg:block">
                <MoveTree history={history} viewPly={viewPly} onSelect={(ply) => store.getState().goToPly(ply)} onPlayUci={(uci) => void handleBoardMove(uci)} />
                {pgnNotice && <p className="border-t border-line px-3 py-1.5 text-[11px] text-ink-dim">{pgnNotice}</p>}
              </div>
            )}
          </div>
        </section>
      </main>

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onImportPgn={() => fileRef.current?.click()}
        onExportPgn={exportPgn}
        pgnNotice={pgnNotice}
      />
      <input
        ref={fileRef}
        type="file"
        accept=".pgn,text/plain"
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void importPgnFile(f)
          e.target.value = ''
        }}
      />
      <SearchPalette
        open={paletteOpen}
        families={dag?.families ?? []}
        entries={dag?.entries ?? []}
        onClose={() => setPaletteOpen(false)}
        onPick={(family, chapter) => {
          selectStudy({ family, chapter, userColor: 'w' })
          setModeUi('study')
          store.getState().setMode('study')
        }}
      />
      <PromotionPicker
        open={promo !== null}
        onPick={(piece) => {
          promo?.resolve(piece)
          setPromo(null)
        }}
        onCancel={() => {
          promo?.resolve(null)
          setPromo(null)
        }}
      />
    </div>
  )
}

function NavBtn({ label, title, onClick }: { label: string; title: string; onClick(): void }) {
  return (
    <button type="button" title={title} aria-label={title} onClick={onClick} className="rounded-md border border-line px-2.5 py-1.5 text-[12px] text-ink-dim hover:text-ink">
      {label}
    </button>
  )
}

export type { FamilyChapter }
