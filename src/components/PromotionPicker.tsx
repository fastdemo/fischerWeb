interface PromotionPickerProps {
  open: boolean
  onPick(piece: string): void
  onCancel(): void
}

const OPTIONS = [
  { piece: 'q', label: 'Queen', glyph: '♛' },
  { piece: 'n', label: 'Knight', glyph: '♞' },
  { piece: 'r', label: 'Rook', glyph: '♜' },
  { piece: 'b', label: 'Bishop', glyph: '♝' },
]

export default function PromotionPicker({ open, onPick, onCancel }: PromotionPickerProps) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" role="dialog" aria-label="Promote to">
      <button type="button" aria-label="Cancel promotion" onClick={onCancel} className="absolute inset-0 bg-black/50" />
      <div className="relative rounded-xl border border-line bg-surface-1 p-3 shadow-xl">
        <p className="mb-2 text-center text-xs font-medium uppercase tracking-wider text-ink-faint">Promote to</p>
        <div className="flex gap-2">
          {OPTIONS.map((o) => (
            <button
              key={o.piece}
              type="button"
              onClick={() => onPick(o.piece)}
              className="flex h-14 w-14 flex-col items-center justify-center rounded-lg border border-line bg-surface-2 text-2xl text-ink hover:border-accent"
              aria-label={o.label}
            >
              <span aria-hidden>{o.glyph}</span>
              <span className="text-[11px] text-ink-dim">{o.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
