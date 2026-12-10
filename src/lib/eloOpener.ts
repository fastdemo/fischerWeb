import type { EngineInfo } from '../engine/protocol'
import { engineManager } from './engineManager'

export const ELO_MIN = 100
export const ELO_MAX = 3000
export const ELO_STEP = 50

export type BookStrictness = 'strict' | 'weighted' | 'deviation'

export type OpponentStyle = 'exact' | 'sidelines'
export const STYLE_LABELS: Record<OpponentStyle, { label: string; hint: string }> = {
  exact: { label: 'Exact Line', hint: 'Bot strictly follows the studied line.' },
  sidelines: { label: 'Common Sidelines', hint: 'Bot plays realistic variations so you learn responses.' },
}
export const STRICTNESS_LABELS: Record<BookStrictness, { label: string; hint: string }> = {
  strict: { label: 'Strict Mainline', hint: 'Bot follows the mainline only; deviates only when you do.' },
  weighted: { label: 'Weighted Sidelines', hint: 'Bot samples sidelines by database weight.' },
  deviation: { label: 'Early Deviation', hint: 'Bot leaves theory after a few moves.' },
}

export function clampElo(elo: number): number {
  const snapped = Math.round(elo / ELO_STEP) * ELO_STEP
  return Math.max(ELO_MIN, Math.min(ELO_MAX, snapped))
}

/**
 * Temperature for softmax sampling over MultiPV lines.
 * Lower Elo -> hotter (more random/blunder-prone).
 */
export function temperatureForElo(elo: number): number {
  // 1300 -> ~55cp, 100 -> ~340cp. Linear in Elo, floored.
  const t = 340 - ((elo - 100) / 1200) * (340 - 55)
  return Math.max(40, Math.min(400, t))
}

export function softmaxPick(infos: EngineInfo[], temperature: number, rand: () => number = Math.random): EngineInfo | null {
  const lines = infos.filter((i) => i.pv && i.pv.length > 0 && i.multipv !== undefined)
  if (lines.length === 0) return null
  const sorted = [...lines].sort((a, b) => (a.multipv ?? 99) - (b.multipv ?? 99))
  const best = sorted[0]
  const bestScore = scoreOf(best)
  const weights = sorted.map((info) => {
    const loss = Math.max(0, bestScore - scoreOf(info))
    return Math.exp(-loss / Math.max(1, temperature))
  })
  const total = weights.reduce((a, b) => a + b, 0)
  let r = rand() * total
  for (let i = 0; i < sorted.length; i++) {
    r -= weights[i]
    if (r <= 0) return sorted[i]
  }
  return sorted[sorted.length - 1]
}

function scoreOf(info: EngineInfo): number {
  if (typeof info.mate === 'number') return info.mate > 0 ? 100_000 : -100_000
  return info.scoreCp ?? 0
}

/** Variable bot think time: quicker for book-ish moves, 300-1200ms otherwise. */
export function thinkDelayMs(elo: number, isBook: boolean): number {
  if (isBook) return 250 + Math.random() * 350
  void elo
  return 300 + Math.random() * 900
}

export interface OpponentPick {
  uci: string
  isBook: boolean
  /** Engine infos behind the pick, when engine-chosen. */
  infos?: EngineInfo[]
}

/**
 * Pick an engine move for the given target Elo.
 * - >=1350: UCI_LimitStrength + UCI_Elo (Stockfish clamps to 2850).
 * - 100-1300: MultiPV 5 at shallow depth + temperature-scaled softmax.
 */
export async function pickEngineMove(fen: string, elo: number): Promise<OpponentPick> {
  const target = clampElo(elo)
  if (target >= 1350) {
    const res = await engineManager.eloMove(fen, target, 12)
    return { uci: res.bestmove, isBook: false, infos: res.infos }
  }
  const depth = target <= 400 ? 1 : target <= 800 ? 2 : 3
  const res = await engineManager.multiPv(fen, depth, 5)
  const pick = softmaxPick(res.infos, temperatureForElo(target))
  const uci = pick?.pv?.[0] ?? res.bestmove
  return { uci, isBook: false, infos: res.infos }
}
