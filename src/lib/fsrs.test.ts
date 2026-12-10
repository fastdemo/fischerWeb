import { describe, expect, it } from 'vitest'
import { dueCards, newCard, recallProbability, schedule } from './fsrs'

describe('FSRS-lite', () => {
  it('schedules new cards by grade', () => {
    const now = Date.now()
    const c = newCard(now)
    const again = schedule(c, 1, now)
    const good = schedule(c, 3, now)
    const easy = schedule(c, 4, now)
    expect(again.due).toBeLessThan(good.due)
    expect(good.due).toBeLessThanOrEqual(easy.due)
    expect(again.lapses).toBe(1)
  })

  it('grows stability on repeated good reviews', () => {
    let c = newCard()
    let now = Date.now()
    for (let i = 0; i < 5; i++) {
      c = schedule(c, 3, now)
      now = c.due + 1000
    }
    expect(c.reps).toBe(5)
    expect(c.stability).toBeGreaterThan(1)
  })

  it('recall probability decays over time', () => {
    const now = Date.now()
    const c = schedule(newCard(now), 3, now)
    const early = recallProbability(c, now)
    const late = recallProbability(c, now + 30 * 86_400_000)
    expect(early).toBeCloseTo(1)
    expect(late).toBeLessThan(early)
  })

  it('returns due cards least-recallable first', () => {
    const now = Date.now()
    const fresh = schedule(newCard(now), 3, now) // due in future
    const overdue = { ...schedule(newCard(now - 10 * 86_400_000), 3, now - 10 * 86_400_000), due: now - 1000 }
    const due = dueCards({ a: fresh, b: overdue }, now)
    expect(due.map((d) => d.key)).toEqual(['b'])
  })
})
