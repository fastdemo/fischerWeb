import { formatEval, winProbability } from '../lib/classify'

interface EvalBarProps {
  whiteCp: number | null
  orientation: 'w' | 'b'
}

export default function EvalBar({ whiteCp, orientation }: EvalBarProps) {
  const pWhite = whiteCp === null ? 0.5 : winProbability(whiteCp)
  const pctWhiteFromBottom = orientation === 'w' ? pWhite * 100 : (1 - pWhite) * 100
  const label = whiteCp === null ? '…' : formatEval(whiteCp)

  return (
    <div className="flex flex-col items-center gap-1.5" aria-label={`Evaluation ${label}`}>
      <div className="relative h-full min-h-40 w-5 overflow-hidden rounded-sm border border-line bg-surface-2">
        <div
          className="absolute bottom-0 left-0 w-full bg-[#e8e9eb] transition-all duration-500"
          style={{ height: `${pctWhiteFromBottom}%` }}
        />
        <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-line" />
      </div>
      <span className="font-mono text-[11px] leading-none text-ink-dim">{label}</span>
      <span className="font-mono text-[10px] leading-none text-ink-faint">
        {whiteCp === null ? '' : `${(pWhite * 100).toFixed(0)}%`}
      </span>
    </div>
  )
}
