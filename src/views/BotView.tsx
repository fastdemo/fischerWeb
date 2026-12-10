import { clampElo, STYLE_LABELS, type OpponentStyle } from '../lib/eloOpener'
import { CLASS_META } from '../lib/classify'
import type { PlyRecord } from '../game/controller'

export interface BotConfigView {
  openingLabel: string | null
  elo: number
  style: OpponentStyle
}

interface BotViewProps {
  config: BotConfigView
  onEloChange(elo: number): void
  onStyleChange(style: OpponentStyle): void
  onHint(): void
  /** 0 = none, 1 = piece highlighted, 2 = arrow shown. */
  hintStep: number
  onUndo(): void
  canUndo: boolean
  onNewGame(): void
  history: PlyRecord[]
  thinking: boolean
  statusLine: string | null
  /** FEN-derived: user is to move at the live end. */
  userToMove: boolean
}

export default function BotView(props: BotViewProps) {
  const { config } = props
  const lastUserBadges = props.history
    .filter((h) => h.by === 'user' && h.classification && h.classification !== 'Book')
    .slice(-3)

  return (
    <div className="fischer-scroll flex h-full flex-col gap-4 overflow-y-auto px-4 py-3">
      <div>
        <h2 className="text-base font-semibold">Play Bot</h2>
        {config.openingLabel ? (
          <p className="mt-1 truncate text-[13px] text-ink-dim">{config.openingLabel}</p>
        ) : (
          <p className="mt-1 text-[13px] text-ink-dim">Choose an opening in Study, or play from the start position.</p>
        )}
        <p className="mt-1 font-mono text-[11px] text-ink-faint">
          {props.thinking ? 'Bot is thinking…' : props.statusLine ?? (props.history.length ? `${props.history.length} plies` : 'Your move')}
        </p>
        {lastUserBadges.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1" aria-label="Recent move feedback">
            {lastUserBadges.map((h, i) => {
              const meta = h.classification ? CLASS_META[h.classification] : null
              if (!meta) return null
              return (
                <span
                  key={i}
                  className="rounded-sm px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wide"
                  style={{ color: meta.color, background: meta.bg }}
                >
                  {h.move.san} {meta.label}
                </span>
              )
            })}
          </div>
        )}
      </div>

      <div>
        <div className="flex items-baseline justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">Bot rating</span>
          <span className="font-mono text-sm text-ink">{config.elo} Elo</span>
        </div>
        <input
          type="range"
          min={100}
          max={3000}
          step={50}
          value={config.elo}
          onChange={(e) => props.onEloChange(clampElo(Number(e.target.value)))}
          className="mt-1 w-full accent-[#FBACBF]"
          aria-label="Bot rating"
        />
        <div className="flex justify-between font-mono text-[10px] text-ink-faint">
          <span>100</span>
          <span>3000</span>
        </div>
      </div>

      <div>
        <span className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">Opponent style</span>
        <div className="mt-1 flex overflow-hidden rounded-md border border-line" role="radiogroup" aria-label="Opponent style">
          {(Object.keys(STYLE_LABELS) as OpponentStyle[]).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={config.style === k}
              onClick={() => props.onStyleChange(k)}
              className={`flex-1 px-3 py-2 text-left text-[12px] ${config.style === k ? 'bg-accent font-medium text-accent-ink' : 'bg-surface-1 text-ink-dim hover:text-ink'}`}
            >
              <span className="block font-medium">{STYLE_LABELS[k].label}</span>
              <span className={`block text-[11px] ${config.style === k ? 'text-accent-ink/70' : 'text-ink-faint'}`}>{STYLE_LABELS[k].hint}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={props.onHint}
          disabled={!props.userToMove || props.thinking}
          className="flex-1 rounded-md border border-line px-3 py-2 text-[13px] text-ink-dim enabled:hover:border-accent enabled:hover:text-ink disabled:opacity-40"
        >
          Hint{props.hintStep === 1 ? ' · piece' : props.hintStep >= 2 ? ' · move' : ''}
        </button>
        <button
          type="button"
          onClick={props.onUndo}
          disabled={!props.canUndo || props.thinking}
          className="flex-1 rounded-md border border-line px-3 py-2 text-[13px] text-ink-dim enabled:hover:border-accent enabled:hover:text-ink disabled:opacity-40"
        >
          Undo Move
        </button>
      </div>

      <button
        type="button"
        onClick={props.onNewGame}
        className="w-full rounded-md border border-line px-4 py-2 text-[13px] text-ink-dim hover:border-accent hover:text-ink"
      >
        New game
      </button>
    </div>
  )
}
