import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { gradeFromAttempt, newCard, schedule, type FsrsCard, type Grade } from '../lib/fsrs'

export interface ProgressState {
  /** FSRS cards keyed by position key (lesson recall nodes). */
  cards: Record<string, FsrsCard>
  /** Per-line accuracy: attempts / correct, keyed by line id (eco:name). */
  lineStats: Record<string, { attempts: number; correct: number; lastAt: number }>
  streakDays: Record<string, boolean> // yyyy-mm-dd -> true
  totalReviews: number
  /** Record a lesson recall attempt. */
  recordRecall(key: string, args: { correct: boolean; fastMs?: number }): Grade
  recordLineAttempt(lineKey: string, correct: boolean): void
  ensureCard(key: string): FsrsCard
  markToday(): void
  resetProgress(): void
}

function todayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10)
}

function currentStreak(streakDays: Record<string, boolean>): number {
  let n = 0
  const d = new Date()
  // Count back from today (or yesterday if today not yet marked).
  if (!streakDays[todayKey(d)]) d.setDate(d.getDate() - 1)
  while (streakDays[todayKey(d)]) {
    n++
    d.setDate(d.getDate() - 1)
  }
  return n
}

export const useProgressStore = create<ProgressState>()(
  persist(
    (set, get) => ({
      cards: {},
      lineStats: {},
      streakDays: {},
      totalReviews: 0,
      ensureCard(key) {
        const existing = get().cards[key]
        if (existing) return existing
        const card = newCard()
        set((s) => ({ cards: { ...s.cards, [key]: card } }))
        return card
      },
      recordRecall(key, args) {
        const now = Date.now()
        const card = get().cards[key] ?? newCard(now)
        const grade = gradeFromAttempt(args)
        const next = schedule(card, grade, now)
        set((s) => ({
          cards: { ...s.cards, [key]: next },
          totalReviews: s.totalReviews + 1,
          streakDays: { ...s.streakDays, [todayKey()]: true },
        }))
        return grade
      },
      recordLineAttempt(lineKey, correct) {
        set((s) => {
          const prev = s.lineStats[lineKey] ?? { attempts: 0, correct: 0, lastAt: 0 }
          return {
            lineStats: {
              ...s.lineStats,
              [lineKey]: { attempts: prev.attempts + 1, correct: prev.correct + (correct ? 1 : 0), lastAt: Date.now() },
            },
            streakDays: { ...s.streakDays, [todayKey()]: true },
          }
        })
      },
      markToday() {
        set((s) => ({ streakDays: { ...s.streakDays, [todayKey()]: true } }))
      },
      resetProgress() {
        set({ cards: {}, lineStats: {}, streakDays: {}, totalReviews: 0 })
      },
    }),
    { name: 'fischer-progress' },
  ),
)

export function streakOf(): number {
  return currentStreak(useProgressStore.getState().streakDays)
}
