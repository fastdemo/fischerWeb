import { useMemo, useState } from 'react'
import type { Dag, OpeningEntry } from '../lib/dag'
import { searchOpenings } from '../lib/dag'
import { noteForOpening } from '../lib/notes'
import { useProgressStore } from '../stores/progressStore'
import { dueCards, recallProbability } from '../lib/fsrs'
import type { Move } from 'chess.js'

type LessonPhase = 'learn' | 'practice' | 'done'

interface LessonsViewProps {
  dag: Dag
  onStartLesson(entry: OpeningEntry): void
  lesson: {
    entry: OpeningEntry
    sans: string[]
    moves: Move[]
    stepIndex: number
    phase: LessonPhase
    mistakes: number
    correct: number
  } | null
  onLearnStep(ply: number): void
  onExitLesson(): void
  onUserLessonMove(uci: string): Promise<boolean>
  onGrade(grade: 'again' | 'hard' | 'good' | 'easy'): void
  onLearnNext(): void
  onStartRecall(): void
  userColor: 'w' | 'b'
}

export default function LessonsView(props: LessonsViewProps) {
  const { dag, onStartLesson } = props
  const [query, setQuery] = useState('')
  const cards = useProgressStore((s) => s.cards)
  const lineStats = useProgressStore((s) => s.lineStats)
  const streakDays = useProgressStore((s) => s.streakDays)
  const totalReviews = useProgressStore((s) => s.totalReviews)
  const due = useMemo(() => dueCards(cards), [cards])
  const streak = useMemo(() => {
    let n = 0
    const d = new Date()
    const key = (x: Date) => x.toISOString().slice(0, 10)
    if (!streakDays[key(d)]) d.setDate(d.getDate() - 1)
    while (streakDays[key(d)]) {
      n++
      d.setDate(d.getDate() - 1)
    }
    return n
  }, [streakDays])

  const popular = useMemo(
    () => [
      'B90', 'C65', 'C50', 'E90', 'D35', 'A10', 'B12', 'E60', 'C42', 'D06',
    ].map((eco) => dag.entries.find((e) => e.eco === eco)).filter((x): x is OpeningEntry => !!x),
    [dag.entries],
  )

  const results = useMemo(() => (query.trim() ? searchOpenings(dag.entries, query, 10) : []), [dag.entries, query])

  // --- Lesson runner ---
  const lesson = props.lesson

  if (lesson) {
    const total = lesson.moves.length
    const userMoves = lesson.moves.filter((m) => (props.userColor === 'w' ? m.color === 'w' : m.color === 'b'))
    const learned = Math.min(lesson.stepIndex + 1, total)
    const note = noteForOpening(lesson.entry.eco, lesson.entry.name, lesson.moves[Math.min(lesson.stepIndex, total - 1)])
    return (
      <div className="flex h-full flex-col">
        <div className="border-b border-line px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="rounded bg-accent px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent-ink">{lesson.entry.eco}</span>
            <h3 className="min-w-0 flex-1 truncate text-sm font-medium">{lesson.entry.name}</h3>
            <button type="button" onClick={props.onExitLesson} className="shrink-0 rounded-md border border-line px-2 py-1 text-xs text-ink-dim hover:text-ink">
              Exit
            </button>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full bg-accent transition-all" style={{ width: `${total ? (learned / total) * 100 : 0}%` }} />
          </div>
          <p className="mt-1.5 font-mono text-[11px] text-ink-faint">
            {lesson.phase === 'learn' ? 'Learn' : lesson.phase === 'practice' ? 'Recall — play from memory' : 'Complete'} · move {Math.min(lesson.stepIndex + 1, total)}/{total} · {lesson.correct} correct · {lesson.mistakes} misses
          </p>
        </div>

        <div className="px-4 py-3">
          <h4 className="text-sm font-medium">{note.title}</h4>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-dim">{note.body}</p>
          {lesson.phase === 'learn' && (
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => props.onLearnNext()} className="rounded-md bg-accent px-3 py-1.5 text-[13px] font-semibold text-accent-ink">
                Next move
              </button>
              <button type="button" onClick={() => props.onStartRecall()} className="rounded-md border border-line px-3 py-1.5 text-[13px] text-ink-dim hover:text-ink">
                Start recall
              </button>
            </div>
          )}
          {lesson.phase === 'practice' && (
            <p className="mt-2 rounded-md border border-accent/40 bg-accent/10 px-2.5 py-1.5 text-[12px] text-ink">
              Your move — arrows are hidden. Play the repertoire move.
            </p>
          )}
          {lesson.phase === 'done' && (
            <div className="mt-2 space-y-2">
              <p className="text-[13px] text-ink-dim">
                Line complete: {lesson.correct}/{userMoves.length} user moves recalled cleanly, {lesson.mistakes} misses.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['again', 'Again'],
                    ['hard', 'Hard'],
                    ['good', 'Good'],
                    ['easy', 'Easy'],
                  ] as const
                ).map(([g, label]) => (
                  <button key={g} type="button" onClick={() => props.onGrade(g)} className="rounded-md border border-line bg-surface-2 px-3 py-1.5 text-xs hover:border-accent hover:text-accent">
                    {label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-ink-faint">Grade the recall — Fischer schedules the next review with FSRS.</p>
            </div>
          )}
        </div>

        <div className="fischer-scroll min-h-0 flex-1 overflow-y-auto border-t border-line px-4 py-2">
          <ol className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[12px]">
            {lesson.moves.map((m, i) => {
              const active = i === lesson.stepIndex && lesson.phase !== 'done'
              const done = i < lesson.stepIndex || lesson.phase === 'done'
              return (
                <li key={i} className={active ? 'rounded bg-accent/20 px-1 text-ink' : done ? 'text-ink-dim' : 'text-ink-faint'}>
                  {Math.floor(i / 2) + 1}
                  {i % 2 === 0 ? '.' : '…'} {lesson.phase === 'practice' && m.color === props.userColor && i >= lesson.stepIndex ? '·' : m.san}
                </li>
              )
            })}
          </ol>
        </div>
      </div>
    )
  }

  // --- Dashboard ---
  return (
    <div className="fischer-scroll flex h-full flex-col gap-4 overflow-y-auto px-4 py-3">
      <div>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium">Due for review</h3>
          <span className="font-mono text-[11px] text-ink-faint">
            {due.length} due · {streak}-day streak · {totalReviews} reviews
          </span>
        </div>
        {due.length === 0 ? (
          <p className="mt-1.5 text-[13px] text-ink-dim">Nothing due. Start a lesson below — missed branches resurface here before you forget them.</p>
        ) : (
          <ul className="mt-2 space-y-1">
            {due.slice(0, 6).map(({ key, card }) => {
              const node = dag.nodes.get(key)
              const name = node?.openings[0]?.name ?? node?.name ?? 'Line'
              const eco = node?.openings[0]?.eco ?? node?.eco ?? '—'
              const r = Math.round(recallProbability(card) * 100)
              const entry = dag.entries.find((e) => e.key === key) ?? dag.entries.find((e) => e.eco === eco)
              return (
                <li key={key}>
                  <button
                    type="button"
                    onClick={() => entry && onStartLesson(entry)}
                    className="flex w-full items-center gap-3 rounded-md border border-line bg-surface-1 px-3 py-2 text-left hover:border-accent"
                  >
                    <span className="w-10 shrink-0 rounded bg-surface-2 px-1.5 py-0.5 text-center font-mono text-[11px] text-ink-dim">{eco}</span>
                    <span className="min-w-0 flex-1 truncate text-[13px]">{name}</span>
                    <span className="shrink-0 font-mono text-[11px] text-ink-faint">{r}% recall</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find a lesson by ECO or name…"
          className="w-full rounded-md border border-line bg-surface-0 px-3 py-2 font-mono text-[13px] text-ink outline-none placeholder:text-ink-faint focus:border-accent"
          aria-label="Find a lesson"
        />
        {results.length > 0 && (
          <ul className="mt-2 overflow-hidden rounded-md border border-line">
            {results.map((r) => (
              <li key={`${r.eco}-${r.name}`}>
                <button type="button" onClick={() => onStartLesson(r)} className="flex w-full items-center gap-3 px-3 py-1.5 text-left hover:bg-surface-2">
                  <span className="w-10 shrink-0 rounded bg-surface-2 px-1.5 py-0.5 text-center font-mono text-[11px] text-ink-dim">{r.eco}</span>
                  <span className="truncate text-[13px]">{r.name}</span>
                  <Accuracy lineKey={`${r.eco}:${r.name}`} stats={lineStats} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h3 className="text-sm font-medium">Popular lines</h3>
        <ul className="mt-2 space-y-1">
          {popular.map((e) => (
            <li key={`${e.eco}-${e.name}`}>
              <button type="button" onClick={() => onStartLesson(e)} className="flex w-full items-center gap-3 rounded-md border border-line bg-surface-1 px-3 py-2 text-left hover:border-accent">
                <span className="w-10 shrink-0 rounded bg-surface-2 px-1.5 py-0.5 text-center font-mono text-[11px] text-ink-dim">{e.eco}</span>
                <span className="min-w-0 flex-1 truncate text-[13px]">{e.name}</span>
                <Accuracy lineKey={`${e.eco}:${e.name}`} stats={lineStats} />
              </button>
            </li>
          ))}
        </ul>
      </div>

      <p className="text-[11px] leading-relaxed text-ink-faint">
        Progress is stored locally (localStorage). FSRS schedules reviews per position; misses shorten the interval, clean fast recalls lengthen it.
      </p>
    </div>
  )
}

function Accuracy({ lineKey, stats }: { lineKey: string; stats: Record<string, { attempts: number; correct: number }> }) {
  const s = stats[lineKey]
  if (!s || s.attempts === 0) return null
  const pct = Math.round((s.correct / s.attempts) * 100)
  return <span className="ml-auto shrink-0 font-mono text-[11px] text-ink-faint">{pct}%</span>
}
