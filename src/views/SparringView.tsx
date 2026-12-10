import { useMemo, useState } from 'react'
import type { Dag, OpeningEntry } from '../lib/dag'
import { searchOpenings } from '../lib/dag'
import { clampElo, STRICTNESS_LABELS, type BookStrictness } from '../lib/eloOpener'
import { CLASS_META, type MoveClass } from '../lib/classify'
import type { PlyRecord } from '../game/controller'

export interface SparringConfig {
  opening: OpeningEntry | null
  userColor: 'w' | 'b'
  elo: number
  strictness: BookStrictness
}

interface SparringViewProps {
  dag: Dag
  config: SparringConfig
  onConfigChange(cfg: SparringConfig): void
  onStart(): void
  history: PlyRecord[]
  viewPly: number
  firstMistakePly: number | null
  bookEndFen: string | null
  onRetryFromMistake(): void
  onResetToBookEnd(): void
  onNewGame(): void
  statusLine: string | null
  thinking: boolean
}

export default function SparringView(props: SparringViewProps) {
  const { dag, config } = props
  const [query, setQuery] = useState('')
  const [confirmNew, setConfirmNew] = useState(false)
  const results = useMemo(() => (query.trim() ? searchOpenings(dag.entries, query, 8) : []), [dag.entries, query])
  const inGame = props.history.length > 0

  const summary = useMemo(() => {
    const user = props.history.filter((h) => h.by === 'user')
    const counts: Partial<Record<MoveClass, number>> = {}
    let cpTotal = 0
    let cpCount = 0
    for (const h of user) {
      if (h.classification) counts[h.classification] = (counts[h.classification] ?? 0) + 1
      if (h.cpLoss !== undefined && h.classification !== 'Book') {
        cpTotal += h.cpLoss
        cpCount++
      }
    }
    return { counts, avgCpLoss: cpCount ? Math.round(cpTotal / cpCount) : null, userMoves: user.length }
  }, [props.history])

  return (
    <div className="fischer-scroll flex h-full flex-col gap-4 overflow-y-auto px-4 py-3">
      <div>
        <h3 className="text-sm font-medium">Opponent</h3>
        <div className="mt-2 space-y-2.5">
          <label className="block">
            <span className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">Opening</span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={config.opening ? `${config.opening.eco} ${config.opening.name}` : 'Search an opening…'}
              className="mt-1 w-full rounded-md border border-line bg-surface-0 px-3 py-2 font-mono text-[13px] text-ink outline-none placeholder:text-ink-faint focus:border-accent"
              aria-label="Choose opening"
            />
          </label>
          {results.length > 0 && (
            <ul className="overflow-hidden rounded-md border border-line">
              {results.map((r) => (
                <li key={`${r.eco}-${r.name}`}>
                  <button
                    type="button"
                    onClick={() => {
                      props.onConfigChange({ ...config, opening: r })
                      setQuery('')
                    }}
                    className="flex w-full items-center gap-3 px-3 py-1.5 text-left hover:bg-surface-2"
                  >
                    <span className="w-10 shrink-0 rounded bg-surface-2 px-1.5 py-0.5 text-center font-mono text-[11px] text-ink-dim">{r.eco}</span>
                    <span className="truncate text-[13px]">{r.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {config.opening && (
            <p className="flex items-center gap-2 text-[12px] text-ink-dim">
              <span className="rounded bg-accent px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent-ink">{config.opening.eco}</span>
              <span className="truncate">{config.opening.name}</span>
              <button type="button" onClick={() => props.onConfigChange({ ...config, opening: null })} className="ml-auto shrink-0 text-ink-faint hover:text-ink">
                Clear
              </button>
            </p>
          )}

          <div>
            <span className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">Play as</span>
            <div className="mt-1 flex overflow-hidden rounded-md border border-line">
              {(
                [
                  ['w', 'White'],
                  ['b', 'Black'],
                ] as const
              ).map(([c, label]) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => props.onConfigChange({ ...config, userColor: c })}
                  className={`flex-1 px-3 py-1.5 text-[13px] ${config.userColor === c ? 'bg-accent font-medium text-accent-ink' : 'bg-surface-1 text-ink-dim hover:text-ink'}`}
                  aria-pressed={config.userColor === c}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">Bot strength</span>
              <span className="font-mono text-sm text-ink">{config.elo} Elo</span>
            </div>
            <input
              type="range"
              min={100}
              max={3000}
              step={50}
              value={config.elo}
              onChange={(e) => props.onConfigChange({ ...config, elo: clampElo(Number(e.target.value)) })}
              className="mt-1 w-full accent-[#FBACBF]"
              aria-label="Bot Elo"
            />
            <div className="flex justify-between font-mono text-[10px] text-ink-faint">
              <span>100</span>
              <span>1300 · softmax</span>
              <span>1350+ · UCI_Elo</span>
              <span>3000</span>
            </div>
          </div>

          <div>
            <span className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">Book strictness</span>
            <div className="mt-1 space-y-1">
              {(Object.keys(STRICTNESS_LABELS) as BookStrictness[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => props.onConfigChange({ ...config, strictness: k })}
                  aria-pressed={config.strictness === k}
                  className={`w-full rounded-md border px-3 py-1.5 text-left text-[12px] ${config.strictness === k ? 'border-accent bg-accent/10 text-ink' : 'border-line bg-surface-1 text-ink-dim hover:text-ink'}`}
                >
                  <span className="font-medium">{STRICTNESS_LABELS[k].label}</span>
                  <span className="block text-[11px] text-ink-faint">{STRICTNESS_LABELS[k].hint}</span>
                </button>
              ))}
            </div>
          </div>

          {!inGame ? (
            <button type="button" onClick={props.onStart} className="w-full rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-accent-ink hover:opacity-90">
              Start sparring
            </button>
          ) : confirmNew ? (
            <div className="flex gap-2">
              <button type="button" onClick={() => { props.onNewGame(); setConfirmNew(false) }} className="flex-1 rounded-md bg-accent px-3 py-2 text-sm font-semibold text-accent-ink">
                Confirm new game
              </button>
              <button type="button" onClick={() => setConfirmNew(false)} className="flex-1 rounded-md border border-line px-3 py-2 text-sm text-ink-dim hover:text-ink">
                Keep playing
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmNew(true)} className="w-full rounded-md border border-line px-4 py-2 text-sm text-ink-dim hover:border-accent hover:text-ink">
              New game
            </button>
          )}
        </div>
      </div>

      {inGame && (
        <div>
          <h3 className="text-sm font-medium">Session</h3>
          <p className="mt-1 font-mono text-[12px] text-ink-dim">
            {props.thinking ? 'Opponent is thinking…' : props.statusLine ?? `${props.history.length} plies · ${summary.userMoves} by you`}
          </p>
          {summary.avgCpLoss !== null && <p className="mt-0.5 font-mono text-[12px] text-ink-dim">Avg loss {summary.avgCpLoss}cp</p>}
          <div className="mt-2 flex flex-wrap gap-1">
            {(Object.keys(CLASS_META) as MoveClass[]).map((k) => {
              const n = summary.counts[k] ?? 0
              if (!n) return null
              return (
                <span key={k} className="rounded-sm px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide" style={{ color: CLASS_META[k].color, background: CLASS_META[k].bg }}>
                  {k} ×{n}
                </span>
              )
            })}
          </div>
          <div className="mt-3 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={props.onRetryFromMistake}
              disabled={props.firstMistakePly === null}
              className="rounded-md border border-line px-3 py-1.5 text-[13px] text-ink-dim enabled:hover:border-accent enabled:hover:text-ink disabled:opacity-40"
            >
              Retry from mistake{props.firstMistakePly !== null ? ` (ply ${props.firstMistakePly + 1})` : ''}
            </button>
            <button
              type="button"
              onClick={props.onResetToBookEnd}
              disabled={!props.bookEndFen}
              className="rounded-md border border-line px-3 py-1.5 text-[13px] text-ink-dim enabled:hover:border-accent enabled:hover:text-ink disabled:opacity-40"
            >
              Reset to end of book
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
