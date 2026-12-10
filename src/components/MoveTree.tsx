import { useMemo } from 'react'
import type { PlyRecord } from '../game/controller'
import { CLASS_META } from '../lib/classify'

interface MoveTreeProps {
  history: PlyRecord[]
  viewPly: number
  onSelect(ply: number): void
  onPlayUci?(uci: string): void
}

export default function MoveTree({ history, viewPly, onSelect }: MoveTreeProps) {
  const rows = useMemo(() => {
    const out: { num: number; white?: PlyRecord; black?: PlyRecord; whitePly: number; blackPly: number }[] = []
    history.forEach((rec, i) => {
      if (i % 2 === 0) {
        out.push({ num: i / 2 + 1, white: rec, whitePly: i, blackPly: -1 })
      } else {
        const row = out[out.length - 1]
        if (row) {
          row.black = rec
          row.blackPly = i
        }
      }
    })
    return out
  }, [history])

  if (history.length === 0) {
    return <p className="px-3 py-4 text-sm text-ink-dim">No moves yet. Play a move or load a line.</p>
  }

  const cell = (rec: PlyRecord | undefined, ply: number) => {
    if (!rec) return <span className="flex-1" />
    const active = ply === viewPly
    const meta = rec.classification && (rec.classification === 'Mistake' || rec.classification === 'Blunder') ? CLASS_META[rec.classification] : null
    return (
      <button
        type="button"
        onClick={() => onSelect(ply)}
        className={`flex flex-1 items-center gap-1.5 rounded px-2 py-1 text-left font-mono text-[13px] leading-tight ${
          active ? 'border border-accent bg-accent/15 text-ink' : 'border border-transparent text-ink-dim hover:bg-surface-2 hover:text-ink'
        }`}
      >
        <span className="truncate">{rec.move.san}</span>
        {meta && (
          <span
            className="ml-auto shrink-0 rounded-sm px-1 py-px text-[9px] font-medium uppercase tracking-wide"
            style={{ color: meta.color, background: meta.bg }}
          >
            {meta.label}
          </span>
        )}
      </button>
    )
  }

  return (
    <div className="fischer-scroll max-h-72 overflow-y-auto py-1" role="listbox" aria-label="Move list">
      {rows.map((row) => (
        <div key={row.num} className="flex items-center gap-1 px-2 py-px">
          <span className="w-7 shrink-0 text-right font-mono text-[11px] text-ink-faint">{row.num}.</span>
          {cell(row.white, row.whitePly)}
          {cell(row.black, row.blackPly)}
        </div>
      ))}
    </div>
  )
}
