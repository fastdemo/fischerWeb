import { describe, expect, it } from 'vitest'
import { clampElo, softmaxPick, temperatureForElo, thinkDelayMs } from './eloOpener'
import type { EngineInfo } from '../engine/protocol'

const infos = (scores: number[]): EngineInfo[] =>
  scores.map((cp, i) => ({ depth: 3, multipv: i + 1, scoreCp: cp, pv: [`e2e4`, `d2d4`].slice(0, 1).concat([]) as string[] }))

describe('Elo opener', () => {
  it('clamps and snaps Elo to 50-step grid 100..3000', () => {
    expect(clampElo(0)).toBe(100)
    expect(clampElo(147)).toBe(150)
    expect(clampElo(147)).toBe(150)
    expect(clampElo(9999)).toBe(3000)
    expect(clampElo(1325)).toBe(1350)
  })

  it('temperature decreases with Elo', () => {
    expect(temperatureForElo(100)).toBeGreaterThan(temperatureForElo(800))
    expect(temperatureForElo(800)).toBeGreaterThan(temperatureForElo(1300))
    expect(temperatureForElo(1300)).toBeGreaterThanOrEqual(40)
  })

  it('softmax favors the best line at low temperature, spreads at high', () => {
    const lines: EngineInfo[] = [30, 0, -120, -400, -900].map((cp, i) => ({
      depth: 2,
      multipv: i + 1,
      scoreCp: cp,
      pv: [`move${i}`],
    }))
    // Cold: almost always the top line.
    let topCold = 0
    for (let i = 0; i < 200; i++) if (softmaxPick(lines, 10)?.pv?.[0] === 'move0') topCold++
    expect(topCold).toBeGreaterThan(180)
    // Hot: sometimes picks worse lines.
    let nonTop = 0
    for (let i = 0; i < 200; i++) if (softmaxPick(lines, 500)?.pv?.[0] !== 'move0') nonTop++
    expect(nonTop).toBeGreaterThan(20)
    void infos
  })

  it('think delay is bounded', () => {
    for (let i = 0; i < 50; i++) {
      const d = thinkDelayMs(800, false)
      expect(d).toBeGreaterThanOrEqual(300)
      expect(d).toBeLessThanOrEqual(1200)
    }
  })
})
