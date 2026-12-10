import { useMemo, useState } from 'react'
import type { Dag, FamilyChapter, OpeningFamily } from '../lib/dag'
import { searchFamilies } from '../lib/dag'
import type { Move } from 'chess.js'
import { noteForMove } from '../lib/notes'

export interface StudySelection {
  family: OpeningFamily
  chapter: FamilyChapter
  userColor: 'w' | 'b'
}

interface StudyViewProps {
  dag: Dag
  selection: StudySelection | null
  onSelect(sel: StudySelection): void
  onBackToPicker(): void
  /** Current walkthrough position. */
  viewPly: number
  /** Full chapter moves (verbose). */
  chapterMoves: Move[]
  /** Opponent reply move at the current step (when user just moved). */
  onPracticeBot(): void
  testMode: boolean
  onToggleTestMode(v: boolean): void
  hintStep: number
  onHint(): void
  /** Number of FSRS cards due now (subtle badge). */
  reviewDue: number
  onReviewDue(): void
}

export default function StudyView(props: StudyViewProps) {
  const { dag, selection } = props
  const [colorTab, setColorTab] = useState<'w' | 'b'>('w')
  const [query, setQuery] = useState('')

  const pickList = useMemo(() => {
    if (query.trim()) {
      return searchFamilies(dag.families, query, 14).map((r) => r.family)
    }
    return dag.familiesForColor(colorTab)
  }, [dag, colorTab, query])

  const currentMove = props.viewPly >= 0 ? props.chapterMoves[props.viewPly] : undefined
  const hasNextMove = props.viewPly + 1 < props.chapterMoves.length
  const explanation = currentMove
    ? noteForMove(selection?.family.name ?? '', selection?.chapter.eco ?? '', currentMove)
    : null

  if (!selection) {
    return (
      <div className="flex h-full flex-col">
        <div className="border-b border-line px-4 py-3">
          <h2 className="text-base font-semibold">Study</h2>
          <p className="mt-0.5 text-[13px] text-ink-dim">Pick an opening. Learn its lines, then test yourself.</p>
          <div className="mt-3 flex overflow-hidden rounded-md border border-line" role="tablist" aria-label="Play as">
            {(
              [
                ['w', 'Play as White'],
                ['b', 'Play as Black'],
              ] as const
            ).map(([c, label]) => (
              <button
                key={c}
                type="button"
                role="tab"
                aria-selected={colorTab === c}
                onClick={() => setColorTab(c)}
                className={`flex-1 px-3 py-1.5 text-[13px] ${colorTab === c ? 'bg-accent font-medium text-accent-ink' : 'bg-surface-1 text-ink-dim hover:text-ink'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search openings…"
            className="mt-2 w-full rounded-md border border-line bg-surface-0 px-3 py-2 font-mono text-[13px] text-ink outline-none placeholder:text-ink-faint focus:border-accent"
            aria-label="Search openings"
          />
          {props.reviewDue > 0 && (
            <button
              type="button"
              onClick={props.onReviewDue}
              className="mt-2 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] text-ink-dim hover:border-accent hover:text-ink"
            >
              Review Due ({props.reviewDue})
            </button>
          )}
        </div>
        <ul className="fischer-scroll min-h-0 flex-1 overflow-y-auto">
          {pickList.length === 0 && <li className="px-4 py-4 text-[13px] text-ink-dim">No openings match.</li>}
          {pickList.map((f) => (
            <li key={f.name} className="border-b border-line/60">
              <button
                type="button"
                onClick={() => {
                  const ch = f.chapters[0]
                  if (ch) props.onSelect({ family: f, chapter: ch, userColor: colorTab })
                }}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium text-ink">{f.name}</span>
                  <span className="block font-mono text-[11px] text-ink-faint">
                    {f.ecoMin}–{f.ecoMax} · {f.chapters.length} lines
                  </span>
                </span>
                <span className="shrink-0 text-ink-faint">›</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    )
  }

  // --- Inside one opening: chapters + walkthrough ---
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <button type="button" onClick={props.onBackToPicker} className="shrink-0 rounded-md border border-line px-2 py-1 text-xs text-ink-dim hover:text-ink">
            ← Openings
          </button>
          <h2 className="min-w-0 flex-1 truncate text-base font-semibold">{selection.family.name}</h2>
          <span className="shrink-0 rounded bg-accent px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent-ink">
            {selection.chapter.eco}
          </span>
        </div>
        <p className="mt-1 font-mono text-[11px] text-ink-faint">
          Playing as {selection.userColor === 'w' ? 'White' : 'Black'} · {selection.chapter.label} · {selection.chapter.pgn}
        </p>
      </div>

      <div className="border-b border-line px-4 py-2">
        <h3 className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">Chapters</h3>
        <ul className="fischer-scroll mt-1.5 max-h-36 space-y-0.5 overflow-y-auto pr-1">
          {selection.family.chapters.map((c, i) => {
            const active = c.key === selection.chapter.key && c.eco === selection.chapter.eco
            return (
              <li key={`${c.eco}-${c.label}`}>
                <button
                  type="button"
                  onClick={() => props.onSelect({ ...selection, chapter: c })}
                  aria-current={active ? 'true' : undefined}
                  className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left text-[13px] ${active ? 'border border-accent bg-accent/15 text-ink' : 'border border-transparent text-ink-dim hover:bg-surface-2 hover:text-ink'}`}
                >
                  <span className="w-5 shrink-0 font-mono text-[11px] text-ink-faint">{i + 1}.</span>
                  <span className="min-w-0 flex-1 truncate">{c.label}</span>
                  <span className="shrink-0 font-mono text-[11px] text-ink-faint">{c.eco}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>

      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <button
          type="button"
          role="switch"
          aria-checked={props.testMode}
          onClick={() => props.onToggleTestMode(!props.testMode)}
          className="flex items-center gap-2 text-[13px]"
        >
          <span className={`relative h-5 w-9 shrink-0 rounded-full border transition-colors ${props.testMode ? 'border-accent bg-accent' : 'border-line bg-surface-2'}`} aria-hidden>
            <span className={`absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full transition-all ${props.testMode ? 'left-[18px] bg-accent-ink' : 'left-[3px] bg-ink-dim'}`} />
          </span>
          Test Yourself
        </button>
        <button
          type="button"
          onClick={props.onHint}
          disabled={!hasNextMove}
          className="rounded-md border border-line px-2.5 py-1.5 text-[12px] text-ink-dim enabled:hover:border-accent enabled:hover:text-ink disabled:opacity-40"
        >
          Hint{props.hintStep === 1 ? ' · piece' : props.hintStep >= 2 ? ' · move' : ''}
        </button>
        {props.reviewDue > 0 && (
          <span className="ml-auto rounded-full border border-line bg-surface-2 px-2 py-0.5 font-mono text-[11px] text-ink-faint">Review Due ({props.reviewDue})</span>
        )}
      </div>

      <div className="px-4 py-3">
        {explanation ? (
          <div>
            <h4 className="text-sm font-medium">
              {currentMove ? `${Math.floor(props.viewPly / 2) + 1}${currentMove.color === 'w' ? '. ' : '… '}${currentMove.san}` : ''}
            </h4>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-dim">{explanation}</p>
            {props.testMode && (
              <p className="mt-2 rounded-md border border-accent/40 bg-accent/10 px-2.5 py-1.5 text-[12px] text-ink">
                Your move — play it from memory. Use Hint if stuck.
              </p>
            )}
          </div>
        ) : props.chapterMoves[0] ? (
          <div>
            <p className="text-[13px] text-ink-dim">
              First move: <span className="font-mono text-ink">{props.chapterMoves[0].san}</span> — use the arrows below, play it on the board, or tap Hint.
            </p>
          </div>
        ) : (
          <p className="text-[13px] text-ink-dim">Start of the line. Step through with the arrows below the board, or play moves on the board.</p>
        )}
      </div>

      <div className="mt-auto border-t border-line px-4 py-3">
        <button
          type="button"
          onClick={props.onPracticeBot}
          className="w-full rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-accent-ink hover:opacity-90"
        >
          Practice This Opening vs. Bot
        </button>
      </div>
    </div>
  )
}
