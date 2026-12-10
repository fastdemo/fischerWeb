import { ARROW_COLORS, BOARD_THEMES, PIECE_SETS } from '../lib/boardThemes'
import { useSettingsStore, type AnimationSpeed } from '../stores/settingsStore'

interface SettingsDrawerProps {
  open: boolean
  onClose(): void
  onImportPgn(): void
  onExportPgn(): void
  pgnNotice?: string | null
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line/60 py-3 last:border-0">
      <span className="text-sm text-ink-dim">{label}</span>
      <div className="flex items-center gap-1.5">{children}</div>
    </div>
  )
}

function Toggle({ on, onClick, label }: { on: boolean; onClick(): void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      className={`relative h-5 w-9 shrink-0 rounded-full border transition-colors ${on ? 'border-accent bg-accent' : 'border-line bg-surface-2'}`}
    >
      <span className={`absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full transition-all ${on ? 'left-[18px] bg-accent-ink' : 'left-[3px] bg-ink-dim'}`} />
    </button>
  )
}

function Seg<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange(v: T): void }) {
  return (
    <div className="flex overflow-hidden rounded-md border border-line">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={`px-2.5 py-1 text-xs ${value === o.id ? 'bg-accent font-medium text-accent-ink' : 'bg-surface-1 text-ink-dim hover:text-ink'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export default function SettingsDrawer({ open, onClose, onImportPgn, onExportPgn, pgnNotice }: SettingsDrawerProps) {
  const s = useSettingsStore()
  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-label="Settings">
      <button type="button" aria-label="Close settings" onClick={onClose} className="absolute inset-0 bg-black/50" />
      <div className="fischer-scroll relative h-full w-full max-w-sm overflow-y-auto border-l border-line bg-surface-1 px-5 py-4 shadow-xl">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-base font-semibold">Settings</h2>
          <button type="button" onClick={onClose} className="rounded-md border border-line px-2 py-1 text-xs text-ink-dim hover:text-ink">
            Close
          </button>
        </div>

        <h3 className="mt-4 text-xs font-medium uppercase tracking-wider text-ink-faint">Board</h3>
        <Row label="Theme">
          <div className="flex gap-1.5">
            {BOARD_THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                title={t.label}
                aria-label={`Board theme ${t.label}`}
                onClick={() => s.setBoardTheme(t.id)}
                className={`flex h-7 w-7 overflow-hidden rounded border ${s.boardThemeId === t.id ? 'border-accent' : 'border-line'}`}
              >
                <span className="flex-1" style={{ background: t.light }} />
                <span className="flex-1" style={{ background: t.dark }} />
              </button>
            ))}
          </div>
        </Row>
        <Row label="Pieces">
          <Seg value={s.pieceSet} options={PIECE_SETS.map((p) => ({ id: p.id, label: p.label }))} onChange={(v) => s.setPieceSet(v)} />
        </Row>
        <Row label="Animation">
          <Seg
            value={s.animationSpeed}
            options={[
              { id: 'off' as AnimationSpeed, label: 'Off' },
              { id: 'fast' as AnimationSpeed, label: 'Fast' },
              { id: 'normal' as AnimationSpeed, label: 'Normal' },
              { id: 'slow' as AnimationSpeed, label: 'Slow' },
            ]}
            onChange={(v) => s.setAnimationSpeed(v)}
          />
        </Row>
        <Row label="Coordinates">
          <Toggle on={s.showCoordinates} onClick={() => s.setShowCoordinates(!s.showCoordinates)} label="Coordinates" />
        </Row>
        <Row label="Premoves">
          <Toggle on={s.premovesEnabled} onClick={() => s.setPremovesEnabled(!s.premovesEnabled)} label="Premoves" />
        </Row>
        <Row label="Arrow color">
          <div className="flex gap-1.5">
            {ARROW_COLORS.map((a) => (
              <button
                key={a.id}
                type="button"
                title={a.label}
                aria-label={`Arrow color ${a.label}`}
                onClick={() => s.setArrowColor(a.id)}
                className={`h-6 w-6 rounded-full border ${s.arrowColor === a.id ? 'border-accent' : 'border-line'}`}
                style={{ background: a.value }}
              />
            ))}
          </div>
        </Row>

        <h3 className="mt-5 text-xs font-medium uppercase tracking-wider text-ink-faint">Sound</h3>
        <Row label="Sounds">
          <Toggle on={s.soundEnabled} onClick={() => s.setSoundEnabled(!s.soundEnabled)} label="Sounds" />
        </Row>
        {(
          [
            ['soundMove', 'Move'],
            ['soundCapture', 'Capture'],
            ['soundCheck', 'Check'],
            ['soundCastle', 'Castle'],
            ['soundError', 'Error'],
          ] as const
        ).map(([kind, label]) => (
          <Row key={kind} label={label}>
            <Toggle on={s[kind]} onClick={() => s.toggleSound(kind)} label={label} />
          </Row>
        ))}

        <h3 className="mt-5 text-xs font-medium uppercase tracking-wider text-ink-faint">Games</h3>
        <Row label="PGN">
          <button type="button" onClick={onImportPgn} className="rounded-md border border-line px-2.5 py-1 text-xs text-ink-dim hover:text-ink">
            Import
          </button>
          <button type="button" onClick={onExportPgn} className="rounded-md border border-line px-2.5 py-1 text-xs text-ink-dim hover:text-ink">
            Export
          </button>
        </Row>
        {pgnNotice && <p className="border-b border-line/60 py-2 text-xs text-ink-dim">{pgnNotice}</p>}

        <h3 className="mt-5 text-xs font-medium uppercase tracking-wider text-ink-faint">Analysis</h3>
        <Row label="Eval bar">
          <Toggle on={s.evalBarVisible} onClick={() => s.setEvalBarVisible(!s.evalBarVisible)} label="Eval bar" />
        </Row>

        <p className="mt-6 text-xs leading-relaxed text-ink-faint">
          Fischer is Apache-2.0. Stockfish 19 Lite and Chessground are GPL-3.0 — served as unmodified standalone artifacts; see THIRD_PARTY_NOTICES.md.
        </p>
      </div>
    </div>
  )
}
