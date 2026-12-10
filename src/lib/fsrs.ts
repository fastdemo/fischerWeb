/** FSRS-lite scheduler for lesson recall.
 *  Grades: 1=Again, 2=Hard, 3=Good, 4=Easy.
 *  State per card: stability (days), difficulty (1-10), reps, lapses, due (ms epoch).
 */

export type Grade = 1 | 2 | 3 | 4

export interface FsrsCard {
  stability: number // days
  difficulty: number // 1..10
  reps: number
  lapses: number
  due: number // epoch ms
  lastReview?: number
  lastGrade?: Grade
}

const DAY = 86_400_000
const DECAY = -0.5
const FACTOR = 19 / 81

function retrievability(card: FsrsCard, now: number): number {
  if (!card.lastReview) return 1
  const elapsedDays = Math.max(0, (now - card.lastReview) / DAY)
  const s = Math.max(0.1, card.stability)
  return Math.pow(1 + FACTOR * (elapsedDays / s), DECAY)
}

export function newCard(now = Date.now()): FsrsCard {
  return { stability: 0.4, difficulty: 5, reps: 0, lapses: 0, due: now, lastReview: undefined }
}

/** Pure scheduler step. Returns the next card state. */
export function schedule(card: FsrsCard, grade: Grade, now = Date.now()): FsrsCard {
  const r = retrievability(card, now)
  let { stability, difficulty, reps } = card
  let lapses = card.lapses

  // Difficulty update (standard FSRS linear form).
  const deltaD = -0.2 * (grade - 3)
  difficulty = clamp(difficulty + deltaD, 1, 10)

  if (grade === 1) {
    lapses += 1
    stability = Math.max(0.1, stability * 0.25)
  } else if (card.reps === 0) {
    stability = [0, 0.4, 1.2, 2.5, 5][grade] ?? 1
  } else {
    const hardPenalty = grade === 2 ? 0.8 : 1
    const easyBonus = grade === 4 ? 1.3 : 1
    const sInc = Math.exp(0.9) * (11 - difficulty) * Math.pow(stability, -0.3) * (Math.exp(0.7 * (grade - 3)) - 1) * (1 - r)
    stability = Math.max(0.1, stability * Math.max(0.2, hardPenalty * 1) + sInc * easyBonus)
    if (grade >= 3) stability = Math.max(stability, card.stability + 0.2)
  }

  reps += 1
  const intervalDays = Math.max(0.05, stability)
  const due = now + intervalDays * DAY * (grade === 2 ? 0.85 : 1)
  return { stability, difficulty, reps, lapses, due, lastReview: now, lastGrade: grade }
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n))
}

/** 0..1 — probability the user still recalls this card now. */
export function recallProbability(card: FsrsCard, now = Date.now()): number {
  return retrievability(card, now)
}

export function isDue(card: FsrsCard, now = Date.now()): boolean {
  return card.due <= now
}

export function dueCards(cards: Record<string, FsrsCard>, now = Date.now()): { key: string; card: FsrsCard }[] {
  return Object.entries(cards)
    .filter(([, c]) => isDue(c, now))
    .sort((a, b) => recallProbability(a[1], now) - recallProbability(b[1], now) || a[1].due - b[1].due)
    .map(([key, card]) => ({ key, card }))
}

/** Grade a recall attempt from accuracy + response time. */
export function gradeFromAttempt(args: { correct: boolean; fastMs?: number }): Grade {
  if (!args.correct) return 1
  if (args.fastMs !== undefined && args.fastMs < 3000) return 4
  if (args.fastMs !== undefined && args.fastMs > 15_000) return 2
  return 3
}
