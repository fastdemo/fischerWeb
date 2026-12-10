import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import Board from './components/Board'
import EvalBar from './components/EvalBar'
import MoveTree from './components/MoveTree'
import SettingsDrawer from './components/SettingsDrawer'
import SearchPalette from './components/SearchPalette'
import PromotionPicker from './components/PromotionPicker'
import { lazy, Suspense } from 'react'
import type { SparringConfig } from './views/SparringView'

const ExploreView = lazy(() => import('./views/ExploreView'))
const LessonsView = lazy(() => import('./views/LessonsView'))
const SparringView = lazy(() => import('./views/SparringView'))
import { createGameStore, type AppMode, type PlyRecord } from './game/controller'
import { OpeningBookEngineAdapter } from './game/bookEngineAdapter'
import { getDag, loadDag, dagStats } from './lib/openingsData'
import type { OpeningEntry } from './lib/dag'
import { START_FEN, applyUci, positionKey, replaySan, turnOf } from './lib/chess'
import { engineManager } from './lib/engineManager'
import { classifyMove, toWhitePerspective } from './lib/classify'
import { useSettingsStore } from './stores/settingsStore'
import { useProgressStore } from './stores/progressStore'
import { useAppStore } from './stores/appStore'
import { playSound, soundForMove } from './lib/sound'
import { compileOverlay, downloadText, parsePgnText, toPgn, type RepertoireLine } from './lib/pgn'
import { lessonNotesForLine } from './lib/notes'
import { Chess } from 'chess.js'
import type { Move } from 'chess.js'

type LessonPhase = 'learn' | 'practice' | 'done'

interface LessonState {
  entry: OpeningEntry
  sans: string[]
  moves: Move[]
  stepIndex: number
  phase: LessonPhase
  mistakes: number
  correct: number
  startedAt: number
}

const REPERTOIRE_KEY = 'fischer-repertoire-v1'
const GRADE_MAP = { again: 1, hard: 2, good: 3, easy: 4 } as const

function loadRepertoire(): RepertoireLine[] {
  try {
    const raw = localStorage.getItem(REPERTOIRE_KEY)
    return raw ? (JSON.parse(raw) as RepertoireLine[]) : []
  } catch {
    return []
  }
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

  const { history, viewPly, fen, lastMove, orientation, userToMove, opponentThinking, eval: evalState, hintArrows, hintSquares, statusLine, firstMistakePly, bookEndFen } =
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
      firstMistakePly: s.firstMistakePly,
      bookEndFen: s.bookEndFen,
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

  const [sparring, setSparring] = useState<SparringConfig>({ opening: null, userColor: 'w', elo: 1500, strictness: 'strict' })
  const [lesson, setLesson] = useState<LessonState | null>(null)
  const [promo, setPromo] = useState<{ from: string; to: string; resolve: (v: string | null) => void } | null>(null)
  const [repertoire, setRepertoire] = useState<RepertoireLine[]>(() => loadRepertoire())
  const [pgnNotice, setPgnNotice] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const evalTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lessonStartedRef = useRef<number>(Date.now())

  const stats = dagState ? dagStats() : { nodes: 0, openings: 0 }

  // Persist user repertoire.
  useEffect(() => {
    try {
      localStorage.setItem(REPERTOIRE_KEY, JSON.stringify(repertoire))
    } catch {
      /* storage unavailable */
    }
  }, [repertoire])
  const overlay = useMemo(() => compileOverlay(repertoire), [repertoire])

  // Adapter wiring (single OpeningBookEngineAdapter instance; replugged on config change).
  const adapterRef = useRef<OpeningBookEngineAdapter | null>(null)
  useEffect(() => {
    if (!dag) return
    if (!adapterRef.current) adapterRef.current = new OpeningBookEngineAdapter(() => dag, () => overlay)
    const adapter = adapterRef.current
    store.setState({ adapter })
    adapter.onGameReset({
      userColor: sparring.userColor,
      elo: sparring.elo,
      strictness: sparring.strictness,
      openingEco: sparring.opening?.eco,
      openingName: sparring.opening?.name,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dag, overlay, sparring.userColor, sparring.elo, sparring.strictness, sparring.opening?.eco, sparring.opening?.name])

  // Initial position + engine warm-up.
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

  // Live eval (debounced) whenever the viewed position changes.
  useEffect(() => {
    if (evalTimer.current) clearTimeout(evalTimer.current)
    evalTimer.current = setTimeout(() => {
      void store.getState().evaluateCurrent(12)
    }, 180)
    return () => {
      if (evalTimer.current) clearTimeout(evalTimer.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, viewPly])

  // Track last record for sound decisions (refs avoid stale closures).
  const lastHistoryRef = useRef<PlyRecord[]>(history)
  lastHistoryRef.current = history

  const playMoveSound = (move: Move) => {
    if (!soundPrefs.enabled) return
    const kind = soundForMove({ captured: !!move.captured, castle: (move.isKingsideCastle() || move.isQueensideCastle()), check: false })
    if (kind === 'move' && !soundPrefs.move) return
    if (kind === 'capture' && !soundPrefs.capture) return
    if (kind === 'castle' && !soundPrefs.castle) return
    playSound(kind)
  }

  const handleBoardMove = async (uci: string): Promise<boolean> => {
    const s = store.getState()
    if (mode === 'lessons' && lesson) return handleLessonMove(uci)
    if (mode === 'explore') {
      const applied = applyUci(s.fen, uci)
      if (!applied) return false
      // Truncate forward history when playing from a past ply.
      const base = s.viewPly === s.history.length - 1 ? s.history : s.history.slice(0, s.viewPly + 1)
      const rec: PlyRecord = {
        fenBefore: s.fen,
        fenAfter: applied.fen,
        move: applied.move,
        uci,
        by: applied.move.color === s.orientation ? 'user' : 'opponent',
      }
      store.setState({
        history: [...base, rec],
        fen: applied.fen,
        viewPly: base.length,
        lastMove: [applied.move.from, applied.move.to],
        userToMove: true,
      })
      playMoveSound(applied.move)
      s.setHintArrows([])
      return true
    }
    // Sparring: user move + opponent reply via controller.
    const before = s.fen
    const ok = await s.playUserUci(uci)
    if (ok) {
      const applied = applyUci(before, uci)
      if (applied) playMoveSound(applied.move)
      void classifyAfterMove(before, uci)
    }
    return ok
  }

  const classifyAfterMove = async (fenBefore: string, uci: string) => {
    // The controller already classified non-book moves. Here we only surface
    // the refutation arrow for Mistake/Blunder and record progress for sparring.
    const s = store.getState()
    const rec = [...s.history].reverse().find((h) => h.uci === uci && h.by === 'user')
    if (!rec || !rec.classification) return
    if ((rec.classification === 'Mistake' || rec.classification === 'Blunder') && rec.bestUci) {
      s.setHintArrows([rec.bestUci])
    } else {
      s.setHintArrows([])
    }
    if (rec.classification && rec.classification !== 'Book') {
      useProgressStore.getState().recordLineAttempt(`spar:${positionKey(fenBefore)}`, rec.classification === 'Best' || rec.classification === 'Good')
    }
    void fenBefore
  }

  // ----- Lessons -----
  const startLesson = (entry: OpeningEntry) => {
    const replay = replaySan(START_FEN, entry.sans)
    if (!replay) return
    setLesson({
      entry,
      sans: entry.sans,
      moves: replay.moves,
      stepIndex: 0,
      phase: 'learn',
      mistakes: 0,
      correct: 0,
      startedAt: Date.now(),
    })
    lessonStartedRef.current = Date.now()
    setModeUi('lessons')
    // Position the board at the lesson start.
    store.getState().reset({ orientation: 'w' })
    showLearnStep(0, entry, replay.moves)
  }

  const showLearnStep = (index: number, entry = lesson?.entry, moves = lesson?.moves) => {
    if (!entry || !moves) return
    const sans = moves.slice(0, index + 1).map((m) => m.san)
    const replay = replaySan(START_FEN, sans)
    if (!replay) return
    const chess = new Chess(START_FEN)
    for (const san of sans) chess.move(san)
    const notes = lessonNotesForLine(entry.eco, entry.name, moves)
    const note = notes[Math.min(index, notes.length - 1)]
    store.setState({
      history: replay.moves.map((m, i) => ({
        fenBefore: replay.fens[i],
        fenAfter: replay.fens[i + 1],
        move: m,
        uci: `${m.from}${m.to}${m.promotion ?? ''}`,
        by: 'opponent' as const,
      })),
      fen: chess.fen(),
      viewPly: index,
      lastMove: [moves[index].from, moves[index].to],
      userToMove: false,
    })
    store.getState().setHintArrows(note?.arrows ?? [])
    store.getState().setHintSquares(note?.squares ?? [])
  }

  const handleLearnNext = () => {
    if (!lesson || lesson.phase !== 'learn') return
    const next = lesson.stepIndex + 1
    if (next >= lesson.moves.length) {
      startRecall()
      return
    }
    setLesson({ ...lesson, stepIndex: next })
    showLearnStep(next, lesson.entry, lesson.moves)
  }

  const startRecall = () => {
    if (!lesson) return
    setLesson({ ...lesson, phase: 'practice', stepIndex: 0, mistakes: 0, correct: 0, startedAt: Date.now() })
    lessonStartedRef.current = Date.now()
    store.getState().reset({ orientation: 'w' })
    store.getState().setHintArrows([])
    store.getState().setHintSquares([])
  }

  const handleLessonMove = async (uci: string): Promise<boolean> => {
    if (!lesson || lesson.phase !== 'practice') return false
    const expected = lesson.moves[lesson.stepIndex]
    if (!expected) return false
    const expectedUci = `${expected.from}${expected.to}${expected.promotion ?? ''}`
    const s = store.getState()

    if (uci !== expectedUci) {
      setLesson({ ...lesson, mistakes: lesson.mistakes + 1 })
      playSound('illegal')
      // Show the correct move briefly, then keep the user there to retry.
      s.setHintArrows([expectedUci])
      setTimeout(() => store.getState().setHintArrows([]), 900)
      return false
    }

    const applied = applyUci(s.fen, uci)
    if (!applied) return false
    const rec: PlyRecord = {
      fenBefore: s.fen,
      fenAfter: applied.fen,
      move: applied.move,
      uci,
      by: 'user',
      classification: 'Book',
      cpLoss: 0,
    }
    const nextStep = lesson.stepIndex + 1
    const done = nextStep >= lesson.moves.length
    const nextLesson: LessonState = {
      ...lesson,
      stepIndex: nextStep,
      correct: lesson.correct + 1,
      phase: done ? 'done' : 'practice',
    }
    setLesson(nextLesson)
    store.setState({
      history: [...s.history, rec],
      fen: applied.fen,
      viewPly: s.history.length,
      lastMove: [applied.move.from, applied.move.to],
    })
    playMoveSound(applied.move)

    // Auto-play the opponent's book reply before the next user move.
    if (!done) {
      const reply = lesson.moves[nextStep] // opponent move in the line
      const replyUci = `${reply.from}${reply.to}${reply.promotion ?? ''}`
      const rep = applyUci(applied.fen, replyUci)
      if (rep) {
        const h = store.getState().history
        store.setState({
          history: [...h, { fenBefore: applied.fen, fenAfter: rep.fen, move: rep.move, uci: replyUci, by: 'opponent' }],
          fen: rep.fen,
          viewPly: h.length,
          lastMove: [rep.move.from, rep.move.to],
        })
        setLesson({ ...nextLesson, stepIndex: nextStep + 1 })
        playMoveSound(rep.move)
      }
    }
    return true
  }

  const gradeLesson = (grade: 'again' | 'hard' | 'good' | 'easy') => {
    if (!lesson) return
    const key = positionKey(store.getState().fen)
    const g = GRADE_MAP[grade]
    // Record via FSRS keyed at the terminal position of the line.
    const terminalKey = lesson.entry.key
    void g
    useProgressStore.getState().ensureCard(terminalKey)
    useProgressStore.getState().recordRecall(terminalKey, {
      correct: grade !== 'again',
      fastMs: grade === 'easy' ? 2000 : grade === 'hard' ? 20_000 : undefined,
    })
    useProgressStore.getState().recordLineAttempt(`${lesson.entry.eco}:${lesson.entry.name}`, grade !== 'again')
    void key
    setLesson(null)
    store.getState().reset({ orientation: 'w' })
  }

  // ----- Sparring -----
  const startSparring = () => {
    const cfg: OpeningEntry | undefined = sparring.opening ?? undefined
    store.getState().setMode('sparring')
    store.getState().reset({ orientation: sparring.userColor })
    adapterRef.current?.onGameReset({
      userColor: sparring.userColor,
      elo: sparring.elo,
      strictness: sparring.strictness,
      openingEco: cfg?.eco,
      openingName: cfg?.name,
    })
    if (cfg) {
      const ok = store.getState().loadLine(cfg.sans)
      if (ok) {
        // If user is Black, the opening line sets the trap; user plays from the end.
        store.setState({ orientation: sparring.userColor, userToMove: turnOf(store.getState().fen) === sparring.userColor })
      }
    }
    setModeUi('sparring')
    playSound('select')
    void fastMsUnused
  }

  // ----- Mode switching -----
  const switchMode = (m: AppMode) => {
    setModeUi(m)
    store.getState().setMode(m)
    if (m === 'explore') {
      setLesson(null)
      store.getState().reset({ orientation: store.getState().orientation })
    }
    if (m === 'lessons') {
      store.getState().reset({ orientation: 'w' })
    }
    if (m === 'sparring') {
      setLesson(null)
    }
  }

  // ----- PGN -----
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
    setPgnNotice(`Imported “${line.name}” (${parsed.sans.length} plies) into your repertoire.`)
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

  const requestPromotion = (info: { from: string; to: string }): Promise<string | null> =>
    new Promise((resolve) => {
      void info
      setPromo({ from: info.from, to: info.to, resolve })
    })

  // ----- Derived board props -----
  const interactive =
    mode === 'sparring'
      ? userToMove && !opponentThinking && viewPly === history.length - 1
      : mode === 'lessons'
        ? lesson?.phase === 'practice'
        : true

  const squaresHint = mode === 'lessons' && lesson?.phase === 'learn' ? hintSquares : []
  const arrowsHint = mode === 'lessons' && lesson?.phase === 'learn' ? hintArrows : mode === 'sparring' ? hintArrows : []

  const refutationArrows = useMemo(() => {
    if (mode !== 'sparring') return [] as string[]
    const rec = history[viewPly]
    if (!rec || rec.by !== 'user' || !rec.classification) return []
    if (rec.classification === 'Mistake' || rec.classification === 'Blunder') {
      const best = rec.bestUci
      return best ? [best] : []
    }
    return []
  }, [mode, history, viewPly])

  const currentOpening = dag?.nodeForFen(fen)?.openings[0]

  return (
    <div className="flex min-h-screen flex-col bg-surface-0 text-ink">
      <header className="flex items-center gap-3 border-b border-line bg-surface-1 px-4 py-2">
        <span className="text-[15px] font-semibold tracking-tight">Fischer</span>
        <span className="hidden font-mono text-[11px] text-ink-faint sm:inline">
          {stats.openings.toLocaleString()} openings · Stockfish 19 Lite
        </span>
        <nav className="ml-auto flex items-center gap-1" aria-label="Primary">
          {(
            [
              ['explore', 'Explore'],
              ['lessons', 'Lessons & Review'],
              ['sparring', 'Sparring'],
            ] as [AppMode, string][]
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              onClick={() => switchMode(m)}
              aria-current={mode === m ? 'page' : undefined}
              className={`rounded-md px-2.5 py-1.5 text-[13px] ${mode === m ? 'border border-accent bg-accent/15 font-medium text-ink' : 'border border-transparent text-ink-dim hover:text-ink'}`}
            >
              {label}
            </button>
          ))}
          <button type="button" onClick={() => setPaletteOpen(true)} className="ml-1 rounded-md border border-line px-2.5 py-1.5 font-mono text-[12px] text-ink-dim hover:text-ink">
            ⌘K
          </button>
          <button type="button" onClick={() => setSettingsOpen(true)} className="rounded-md border border-line px-2.5 py-1.5 text-[13px] text-ink-dim hover:text-ink" aria-label="Open settings">
            Settings
          </button>
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-4 p-4 lg:flex-row">
        <section className="flex flex-col items-start gap-3 lg:sticky lg:top-4 lg:self-start" aria-label="Board">
          <div className="flex items-stretch gap-2">
            {evalVisible && (
              <div className="flex items-stretch">
                <EvalBar whiteCp={evalState.whiteCp} orientation={orientation} />
              </div>
            )}
            <div className="aspect-square w-[min(92vw,560px)] max-w-[560px] overflow-hidden rounded-lg border border-line bg-surface-1">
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

          <div className="flex w-[min(92vw,560px)] max-w-[560px] flex-wrap items-center gap-1.5">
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
              <span className="max-w-56 truncate text-[12px] text-ink-dim">{currentOpening?.name ?? (history.length ? '' : 'Starting position')}</span>
            </span>
          </div>

          <div className="flex w-[min(92vw,560px)] max-w-[560px] flex-wrap items-center gap-2 text-[12px]">
            <span className="font-mono text-[11px] text-ink-faint">
              {history.length ? `${viewPly + 1}/${history.length} · ` : ''}
              {evalState.busy ? 'thinking…' : evalState.whiteCp !== null ? `eval depth ${evalState.depth}` : evalState.error ? 'engine unavailable' : 'eval —'}
              {opponentThinking ? ' · opponent thinking' : ''}
              {statusLine ? ` · ${statusLine}` : ''}
            </span>
            <span className="ml-auto flex gap-1.5">
              <button type="button" onClick={() => fileRef.current?.click()} className="rounded-md border border-line px-2 py-1 text-ink-dim hover:text-ink">
                Import PGN
              </button>
              <button type="button" onClick={exportPgn} className="rounded-md border border-line px-2 py-1 text-ink-dim hover:text-ink">
                Export PGN
              </button>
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
            </span>
          </div>
          {pgnNotice && <p className="w-[min(92vw,560px)] max-w-[560px] text-[12px] text-ink-dim">{pgnNotice}</p>}

          <div className="w-[min(92vw,560px)] max-w-[560px] rounded-lg border border-line bg-surface-1">
            <MoveTree
              history={history}
              viewPly={viewPly}
              onSelect={(ply) => store.getState().goToPly(ply)}
              onPlayUci={(uci) => void handleBoardMove(uci)}
            />
          </div>
        </section>

        <section className="min-w-0 flex-1 rounded-lg border border-line bg-surface-1" aria-label={`${mode} panel`}>
          <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
            <h2 className="text-sm font-medium">
              {mode === 'explore' ? 'Explore' : mode === 'lessons' ? 'Lessons & Review' : 'Sparring'}
            </h2>
            <span className="ml-auto truncate font-mono text-[11px] text-ink-faint">
              {mode === 'explore' && currentOpening ? `${currentOpening.eco} · ${currentOpening.name}` : ''}
              {mode === 'sparring' && sparring.opening ? `${sparring.opening.eco} · ${sparring.opening.name}` : ''}
            </span>
          </div>
          <div className="h-[calc(100vh-240px)] min-h-[420px]">
            <Suspense fallback={<p className="px-4 py-6 text-sm text-ink-dim">Loading view…</p>}>
            {mode === 'explore' && (dag ? (
              <ExploreView
                dag={dag}
                fen={fen}
                viewPly={viewPly}
                historySans={history.map((h) => h.move.san)}
                onLoadLine={(sans, eco, name) => {
                  const ok = store.getState().loadLine(sans)
                  if (ok) setPgnNotice(eco && name ? `${eco} ${name} loaded.` : null)
                }}
                onPlayUci={(uci) => void handleBoardMove(uci)}
                onExportCurrent={exportPgn}
              />
            ) : (
              <p className="px-4 py-6 text-sm text-ink-dim">Loading opening book…</p>
            ))}
            {mode === 'lessons' && (dag ? (
              <LessonsView
                dag={dag}
                onStartLesson={startLesson}
                lesson={
                  lesson
                    ? { entry: lesson.entry, sans: lesson.sans, moves: lesson.moves, stepIndex: lesson.stepIndex, phase: lesson.phase, mistakes: lesson.mistakes, correct: lesson.correct }
                    : null
                }
                onLearnStep={(ply) => showLearnStep(ply)}
                onExitLesson={() => {
                  setLesson(null)
                  store.getState().reset({ orientation: 'w' })
                }}
                onUserLessonMove={handleLessonMove}
                onGrade={gradeLesson}
                onLearnNext={handleLearnNext}
                onStartRecall={startRecall}
                userColor="w"
              />
            ) : (
              <p className="px-4 py-6 text-sm text-ink-dim">Loading opening book…</p>
            ))}
            {mode === 'sparring' && (dag ? (
              <SparringView
                dag={dag}
                config={sparring}
                onConfigChange={setSparring}
                onStart={startSparring}
                history={history}
                viewPly={viewPly}
                firstMistakePly={firstMistakePly}
                bookEndFen={bookEndFen}
                onRetryFromMistake={() => store.getState().retryFromMistake()}
                onResetToBookEnd={() => store.getState().resetToBookEnd()}
                onNewGame={() => {
                  store.getState().reset({ orientation: sparring.userColor })
                  adapterRef.current?.onGameReset({
                    userColor: sparring.userColor,
                    elo: sparring.elo,
                    strictness: sparring.strictness,
                    openingEco: sparring.opening?.eco,
                    openingName: sparring.opening?.name,
                  })
                }}
                statusLine={statusLine}
                thinking={opponentThinking}
              />
            ) : (
              <p className="px-4 py-6 text-sm text-ink-dim">Loading opening book…</p>
            ))}
            </Suspense>
          </div>
        </section>
      </main>

      <SettingsDrawer open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <SearchPalette
        open={paletteOpen}
        entries={dag?.entries ?? []}
        onClose={() => setPaletteOpen(false)}
        onPick={(entry) => {
          if (mode === 'lessons') startLesson(entry)
          else {
            store.getState().loadLine(entry.sans)
            setModeUi(mode)
          }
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

const fastMsUnused = 0
export { classifyMove, toWhitePerspective, START_FEN }
