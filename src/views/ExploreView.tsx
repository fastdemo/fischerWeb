import { useEffect, useMemo, useState } from 'react'
import type { Dag, OpeningEntry } from '../lib/dag'
import { positionKey, turnOf } from '../lib/chess'
import { searchOpenings } from '../lib/dag'
import { fetchExplorer, winBarPercents, type ExplorerResult } from '../lib/explorerApi'
import { toPgn, downloadText } from '../lib/pgn'
import { noteForOpening } from '../lib/notes'

interface ExploreViewProps {
  dag: Dag
  fen: string
  viewPly: number
  historySans: string[]
  onLoadLine(sans: string[], eco?: string, name?: string): void
  onPlayUci(uci: string): void
  onExportCurrent(): void
}

export default function ExploreView({ dag, fen, viewPly, historySans, onLoadLine, onPlayUci, onExportCurrent }: ExploreViewProps) {
  const [query, setQuery] = useState('')
  const [live, setLive] = useState<ExplorerResult | null>(null)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})

  const key = positionKey(fen)
  const node = dag.nodeForFen(fen)
  const present = useMemo(() => {
    // Longest named opening whose shortest line reaches the current key.
    const here = dag.nodes.get(key)
    return here?.openings ?? []
  }, [dag, key])

  const suggestions = useMemo(() => (query.trim() ? searchOpenings(dag.entries, query, 8) : []), [dag.entries, query])

  useEffect(() => {
    let alive = true
    setLive(null)
    void fetchExplorer(fen).then((r) => {
      if (alive) setLive(r)
    })
    return () => {
      alive = false
    }
  }, [fen])

  const outgoing = useMemo(() => {
    if (!node) return []
    const edges = Object.values(node.edges)
    const liveMap = new Map((live?.moves ?? []).map((m) => [m.uci, m]))
    return edges
      .map((e) => ({ ...e, live: liveMap.get(e.uci), next: dag.nodes.get(e.to) }))
      .sort((a, b) => (b.live?.games ?? 0) - (a.live?.games ?? 0) || (b.next?.weight ?? 0) - (a.next?.weight ?? 0))
  }, [node, live, dag])

  const totalGames = live ? live.white + live.draws + live.black : 0
  const bar = live ? winBarPercents(live.white, live.draws, live.black) : { w: 33, d: 0, b: 67 }
  const bestGuess = present[0]

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search ECO, opening name, or FEN…"
            className="min-w-0 flex-1 rounded-md border border-line bg-surface-0 px-3 py-2 font-mono text-[13px] text-ink outline-none placeholder:text-ink-faint focus:border-accent"
            aria-label="Search openings"
          />
          <button type="button" onClick={onExportCurrent} className="shrink-0 rounded-md border border-line px-2.5 py-2 text-xs text-ink-dim hover:text-ink">
            Export PGN
          </button>
        </div>
        {suggestions.length > 0 && (
          <ul className="mt-2 overflow-hidden rounded-md border border-line">
            {suggestions.map((s: OpeningEntry) => (
              <li key={`${s.eco}-${s.name}`}>
                <button
                  type="button"
                  onClick={() => onLoadLine(s.sans, s.eco, s.name)}
                  className="flex w-full items-center gap-3 px-3 py-1.5 text-left hover:bg-surface-2"
                >
                  <span className="w-10 shrink-0 rounded bg-surface-2 px-1.5 py-0.5 text-center font-mono text-[11px] text-ink-dim">{s.eco}</span>
                  <span className="truncate text-[13px]">{s.name}</span>
                  <span className="ml-auto shrink-0 truncate font-mono text-[11px] text-ink-faint">{s.pgn}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="px-4 pt-3">
        {bestGuess ? (
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded bg-accent px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent-ink">{bestGuess.eco}</span>
              <h3 className="truncate text-sm font-medium">{bestGuess.name}</h3>
            </div>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-dim">{noteForOpening(bestGuess.eco, bestGuess.name).body}</p>
          </div>
        ) : (
          <p className="text-[13px] text-ink-dim">
            {turnOf(fen) === 'w' ? 'White' : 'Black'} to move — {node ? `${Object.keys(node.edges).length} book continuations` : 'outside the local book'}. Try a search above.
          </p>
        )}
        {present.length > 1 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {present.slice(1, 6).map((o) => (
              <span key={`${o.eco}-${o.name}`} className="rounded border border-line px-1.5 py-0.5 font-mono text-[10px] text-ink-faint">
                {o.eco} {o.name}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="mt-3 border-t border-line px-4 py-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-medium uppercase tracking-wider text-ink-faint">Position results</h4>
          <span className="font-mono text-[11px] text-ink-faint">
            {live?.source === 'lichess' ? `${totalGames.toLocaleString()} games` : live?.source === 'cache' ? 'cached' : 'local book'}
          </span>
        </div>
        {live && (
          <div className="mt-2">
            <div className="flex h-2.5 overflow-hidden rounded-full border border-line" role="img" aria-label={`White ${bar.w.toFixed(0)} percent, draws ${bar.d.toFixed(0)} percent, black ${bar.b.toFixed(0)} percent`}>
              <div style={{ width: `${bar.w}%` }} className="bg-[#d9d9d9]" />
              <div style={{ width: `${bar.d}%` }} className="bg-[#8b939e]" />
              <div style={{ width: `${bar.b}%` }} className="bg-[#2a2d33]" />
            </div>
            <div className="mt-1 flex justify-between font-mono text-[11px] text-ink-dim">
              <span>W {(bar.w).toFixed(0)}%</span>
              <span>D {(bar.d).toFixed(0)}%</span>
              <span>B {(bar.b).toFixed(0)}%</span>
            </div>
            {live.note && <p className="mt-1 text-[11px] text-ink-faint">{live.note}</p>}
          </div>
        )}
      </div>

      <div className="fischer-scroll min-h-0 flex-1 overflow-y-auto border-t border-line">
        {outgoing.length === 0 ? (
          <p className="px-4 py-4 text-[13px] text-ink-dim">No book moves from here. Play any legal move — master-game stats will still load when available.</p>
        ) : (
          <ul>
            {outgoing.map((e) => {
              const nextOpenings = e.next?.openings ?? []
              const isOpen = !!expanded[e.uci]
              return (
                <li key={e.uci} className="border-b border-line/50">
                  <div className="flex items-center gap-2 px-4 py-1.5">
                    <button type="button" onClick={() => onPlayUci(e.uci)} className="rounded px-1.5 py-0.5 font-mono text-[13px] text-accent hover:bg-accent/10" title={`Play ${e.san}`}>
                      {e.san}
                    </button>
                    <span className="truncate font-mono text-[11px] text-ink-faint">{e.uci}</span>
                    {e.live && (
                      <span className="ml-auto shrink-0 font-mono text-[11px] text-ink-dim">
                        {e.live.games.toLocaleString()} · W {((e.live.white / Math.max(1, e.live.games)) * 100).toFixed(0)}%
                      </span>
                    )}
                    {!e.live && e.next && <span className="ml-auto shrink-0 font-mono text-[11px] text-ink-faint">book ×{e.next.weight}</span>}
                    {nextOpenings.length > 0 && (
                      <button type="button" onClick={() => setExpanded((x) => ({ ...x, [e.uci]: !x[e.uci] }))} className="shrink-0 text-[11px] text-ink-faint hover:text-ink" aria-expanded={isOpen}>
                        {isOpen ? '▾' : '▸'} {nextOpenings[0].eco}
                      </button>
                    )}
                  </div>
                  {isOpen && nextOpenings.length > 0 && (
                    <ul className="px-4 pb-2 pl-10">
                      {nextOpenings.slice(0, 5).map((o) => (
                        <li key={`${o.eco}-${o.name}`} className="py-0.5 text-[12px] text-ink-dim">
                          <span className="font-mono text-[11px] text-ink-faint">{o.eco}</span> {o.name}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className="border-t border-line px-4 py-2">
        <p className="truncate font-mono text-[11px] text-ink-faint" title={fen}>
          Ply {viewPly + 1} · {fen}
        </p>
        <button
          type="button"
          onClick={() => downloadText('fischer-line.pgn', toPgn(historySans), 'application/x-chess-pgn')}
          className="mt-1 text-[11px] text-ink-dim underline-offset-2 hover:text-accent hover:underline"
        >
          Download current line as PGN
        </button>
      </div>
    </div>
  )
}
