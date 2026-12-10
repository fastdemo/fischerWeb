import { useEffect, useRef } from 'react'
import { Chessground } from '@lichess-org/chessground'
import type { Api } from '@lichess-org/chessground/api.js'
import type { Config } from '@lichess-org/chessground/config.js'
import type { DrawBrushes, DrawShape } from '@lichess-org/chessground/draw.js'
import { BOARD_THEMES, arrowColorValue } from '../lib/boardThemes'
import { Chess, destsFromFen, isPromotionMove, turnOf } from '../lib/chess'
import { useSettingsStore, animationDuration } from '../stores/settingsStore'
import { playSound, soundForMove } from '../lib/sound'

export interface PromotionChoice {
  role: 'queen' | 'rook' | 'bishop' | 'knight'
  label: string
}

interface BoardProps {
  fen: string
  orientation: 'w' | 'b'
  interactive: boolean
  lastMove: [string, string] | null
  hintArrows?: string[]
  hintSquares?: string[]
  arrows?: string[]
  onMove(uci: string): void | Promise<boolean | void>
  onPromotionRequest(info: { from: string; to: string }): Promise<string | null>
}

const PROMOTION_ROLES: PromotionChoice[] = [
  { role: 'queen', label: 'Q' },
  { role: 'knight', label: 'N' },
  { role: 'rook', label: 'R' },
  { role: 'bishop', label: 'B' },
]

function brushesFor(color: string): DrawBrushes {
  return {
    green: { key: 'green', color: '#7fb069', opacity: 0.85, lineWidth: 10 },
    red: { key: 'red', color: '#e0506b', opacity: 0.85, lineWidth: 10 },
    blue: { key: 'blue', color: '#6ea8d8', opacity: 0.85, lineWidth: 10 },
    yellow: { key: 'yellow', color: '#e0b458', opacity: 0.85, lineWidth: 10 },
    fischer: { key: 'fischer', color, opacity: 0.9, lineWidth: 10 },
  }
}

function toShapes(ucis: string[]): DrawShape[] {
  return ucis.map((uci) => ({
    orig: uci.slice(0, 2) as DrawShape['orig'],
    dest: uci.slice(2, 4) as DrawShape['dest'],
    brush: 'fischer',
    modifiers: { lineWidth: 9 },
  }))
}

export default function Board({ fen, orientation, interactive, lastMove, hintArrows = [], hintSquares = [], arrows = [], onMove, onPromotionRequest }: BoardProps) {
  const elRef = useRef<HTMLDivElement>(null)
  const apiRef = useRef<Api | null>(null)
  const chessRef = useRef({ fen, orientation, interactive, lastMove })
  chessRef.current = { fen, orientation, interactive, lastMove }

  const themeId = useSettingsStore((s) => s.boardThemeId)
  const pieceSet = useSettingsStore((s) => s.pieceSet)
  const animSpeed = useSettingsStore((s) => s.animationSpeed)
  const arrowColor = useSettingsStore((s) => s.arrowColor)
  const showCoords = useSettingsStore((s) => s.showCoordinates)
  const premoves = useSettingsStore((s) => s.premovesEnabled)

  const theme = BOARD_THEMES.find((t) => t.id === themeId) ?? BOARD_THEMES[0]
  const arrowHex = arrowColorValue(arrowColor)

  const afterRef = useRef<(orig: string, dest: string) => Promise<void>>(async () => {})
  afterRef.current = async (orig: string, dest: string) => {
    const fromFen = chessRef.current.fen
    if (isPromotionMove(fromFen, orig, dest)) {
      const choice = await onPromotionRequest({ from: orig, to: dest })
      if (!choice) {
        apiRef.current?.set({ fen: fromFen } as Config)
        playSound('illegal')
        return
      }
      const ok = await onMove(`${orig}${dest}${choice}`)
      if (ok === false) {
        apiRef.current?.set({ fen: fromFen } as Config)
        playSound('illegal')
      }
      return
    }
    const ok = await onMove(`${orig}${dest}`)
    if (ok === false) {
      apiRef.current?.set({ fen: fromFen } as Config)
      playSound('illegal')
    }
  }
  const initialAfter = (orig: string, dest: string) => void afterRef.current(orig, dest)

  // Create once.
  useEffect(() => {
    if (!elRef.current || apiRef.current) return
    const el = elRef.current
    const api = Chessground(el, buildConfig(chessRef.current, initialAfter, premoves, arrowHex))
    apiRef.current = api
    return () => {
      api.destroy()
      apiRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Premoves toggle.
  useEffect(() => {
    apiRef.current?.set({ premovable: { enabled: premoves, showDests: true, castle: true } } as Config)
  }, [premoves])

  // Sync position / orientation / movable dests.
  useEffect(() => {
    const api = apiRef.current
    if (!api) return
    const checked = (() => {
      try {
        return new Chess(fen).inCheck()
      } catch {
        return false
      }
    })()
    api.set({
      fen,
      orientation: orientation === 'w' ? 'white' : 'black',
      turnColor: turnOf(fen) === 'w' ? 'white' : 'black',
      check: checked ? (turnOf(fen) === 'w' ? 'white' : 'black') : false,
      lastMove: lastMove ? ([lastMove[0], lastMove[1]] as unknown as Config['lastMove']) : undefined,
      animation: { enabled: animSpeed !== 'off', duration: animationDuration(animSpeed) },
      movable: {
        free: false,
        color: interactive ? (turnOf(fen) === 'w' ? 'white' : 'black') : undefined,
        dests: interactive ? (destsFromFen(fen) as unknown as Config['movable']) : new Map(),
        events: { after: (orig: string, dest: string) => void afterRef.current(orig, dest) },
      },
    } as Config)
  }, [fen, orientation, interactive, lastMove, animSpeed])

  // Arrows, square highlights, brush color.
  useEffect(() => {
    const api = apiRef.current
    if (!api) return
    const all = [...hintArrows, ...arrows]
    api.setAutoShapes(all.length ? toShapes(all) : [])
    const custom = new Map<string, string>()
    for (const sq of hintSquares) custom.set(sq, 'fischer-hint')
    api.set({
      highlight: { lastMove: true, check: true, custom: custom.size ? (custom as unknown as never) : new Map() },
      drawable: { brushes: brushesFor(arrowHex) },
    } as Config)
  }, [hintArrows, arrows, hintSquares, arrowHex])

  return (
    <div
      className={`pieces-${pieceSet} relative h-full w-full`}
      style={
        {
          '--cg-board-light': theme.light,
          '--cg-board-dark': theme.dark,
          '--cg-last-move': theme.lastMove,
          '--cg-highlight': theme.highlight,
        } as React.CSSProperties
      }
    >
      <style>{`
        .cg-wrap square.fischer-hint { background-color: rgba(251,172,191,0.45) !important; }
        .cg-wrap coords.ranks coord, .cg-wrap coords.files coord { font-family: "JetBrains Mono", ui-monospace, monospace; font-size: 11px; font-weight: 500; }
        .orientation-white .ranks :nth-child(odd), .orientation-white .files :nth-child(even),
        .orientation-black .ranks :nth-child(even), .orientation-black .files :nth-child(odd) { color: ${theme.coordLight}; }
        .orientation-white .ranks :nth-child(even), .orientation-white .files :nth-child(odd),
        .orientation-black .ranks :nth-child(odd), .orientation-black .files :nth-child(even) { color: ${theme.coordDark}; }
        cg-board square.move-dest { background: radial-gradient(rgba(20,85,30,0.5) 22%, #208530 0, rgba(0,0,0,0.3) 0, rgba(0,0,0,0) 0); }
        cg-board square.premove-dest { background: radial-gradient(rgba(20,30,85,0.5) 22%, #203085 0, rgba(0,0,0,0.3) 0, rgba(0,0,0,0) 0); }
      `}</style>
      <div ref={elRef} className="cg-wrap manipulable h-full w-full" style={{ touchAction: 'none' }} />
      {!showCoords && <style>{`.cg-wrap coords { display: none !important; }`}</style>}
    </div>
  )
}

function buildConfig(
  cur: { fen: string; orientation: 'w' | 'b'; interactive: boolean; lastMove: [string, string] | null },
  after: (orig: string, dest: string) => void | Promise<void>,
  premoves: boolean,
  arrowHex: string,
): Config {
  let check: Config['check'] = false
  try {
    if (new Chess(cur.fen).inCheck()) check = turnOf(cur.fen) === 'w' ? 'white' : 'black'
  } catch {
    check = false
  }
  return {
    fen: cur.fen,
    orientation: cur.orientation === 'w' ? 'white' : 'black',
    turnColor: turnOf(cur.fen) === 'w' ? 'white' : 'black',
    check,
    lastMove: cur.lastMove ? ([cur.lastMove[0], cur.lastMove[1]] as unknown as Config['lastMove']) : undefined,
    coordinates: true,
    animation: { enabled: true, duration: 250 },
    highlight: { lastMove: true, check: true, custom: new Map() },
    movable: {
      free: false,
      color: cur.interactive ? (turnOf(cur.fen) === 'w' ? 'white' : 'black') : undefined,
      dests: cur.interactive ? (destsFromFen(cur.fen) as unknown as never) : new Map(),
      showDests: true,
      rookCastle: true,
      events: { after: (o: string, d: string) => void after(o, d) },
    },
    premovable: { enabled: premoves, showDests: true, castle: true },
    draggable: { enabled: true, distance: 3, autoDistance: true, showGhost: true },
    drawable: {
      enabled: true,
      visible: true,
      defaultSnapToValidMove: true,
      eraseOnMovablePieceClick: true,
      brushes: brushesFor(arrowHex),
    },
  } as Config
}

export { PROMOTION_ROLES, soundForMove }
