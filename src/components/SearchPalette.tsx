import { useEffect, useMemo, useRef, useState } from 'react'
import { searchOpenings, type OpeningEntry } from '../lib/dag'

interface SearchPaletteProps {
  open: boolean
  entries: OpeningEntry[]
  onClose(): void
  onPick(entry: OpeningEntry): void
}

export default function SearchPalette({ open, entries, onClose, onPick }: SearchPaletteProps) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const results = useMemo(() => (query.trim() ? searchOpenings(entries, query, 12) : entries.slice(0, 12)), [entries, query])

  useEffect(() => {
    if (open) {
      setQuery('')
      setActive(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  useEffect(() => setActive(0), [query])

  if (!open) return null

  const pick = (e: OpeningEntry) => {
    onPick(e)
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]" role="dialog" aria-label="Search openings">
      <button type="button" aria-label="Close search" onClick={onClose} className="absolute inset-0 bg-black/60" />
      <div className="relative w-full max-w-xl overflow-hidden rounded-xl border border-line bg-surface-1 shadow-xl">
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActive((a) => Math.min(a + 1, results.length - 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((a) => Math.max(a - 1, 0))
            } else if (e.key === 'Enter') {
              const r = results[active]
              if (r) pick(r)
            } else if (e.key === 'Escape') {
              onClose()
            }
          }}
          placeholder="Search by ECO (B90), name (Najdorf…), or paste a FEN"
          className="w-full border-b border-line bg-surface-0 px-4 py-3 font-mono text-sm text-ink outline-none placeholder:text-ink-faint"
          aria-label="Search openings"
        />
        <ul className="fischer-scroll max-h-80 overflow-y-auto py-1" role="listbox">
          {results.length === 0 && <li className="px-4 py-3 text-sm text-ink-dim">No openings match “{query}”.</li>}
          {results.map((r, i) => (
            <li key={`${r.eco}-${r.name}`}>
              <button
                type="button"
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(r)}
                className={`flex w-full items-center gap-3 px-4 py-2 text-left ${i === active ? 'bg-accent/15' : ''}`}
              >
                <span className="w-10 shrink-0 rounded bg-surface-2 px-1.5 py-0.5 text-center font-mono text-[11px] text-ink-dim">{r.eco}</span>
                <span className="truncate text-sm text-ink">{r.name}</span>
                <span className="ml-auto shrink-0 truncate font-mono text-[11px] text-ink-faint">{r.pgn}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="border-t border-line px-4 py-2 text-[11px] text-ink-faint">↑↓ navigate · Enter open · Esc close</p>
      </div>
    </div>
  )
}
