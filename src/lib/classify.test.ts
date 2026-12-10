import { describe, expect, it } from 'vitest'
import { classifyMove, formatEval, winProbability } from './classify'

const MATE = 100_000

describe('move classification', () => {
  it('marks book moves', () => {
    expect(classifyMove({ beforeWhiteCp: 20, afterWhiteCp: 18, mover: 'w', isBook: true }).klass).toBe('Book')
  })

  it('thresholds cp loss for white', () => {
    const c = (loss: number) => classifyMove({ beforeWhiteCp: 100, afterWhiteCp: 100 - loss, mover: 'w', isBook: false }).klass
    expect(c(0)).toBe('Best')
    expect(c(10)).toBe('Best')
    expect(c(11)).toBe('Good')
    expect(c(50)).toBe('Good')
    expect(c(51)).toBe('Inaccuracy')
    expect(c(100)).toBe('Inaccuracy')
    expect(c(101)).toBe('Mistake')
    expect(c(300)).toBe('Mistake')
    expect(c(301)).toBe('Blunder')
  })

  it('mirrors thresholds for black', () => {
    // Black to move: eval (white perspective) -150 -> -60 means black's eval improved
    // from +150 to +60 for black... loss = 150 - 60 = 90 -> Inaccuracy.
    // A lossless black move keeps the white-perspective eval unchanged (moving within the same band).
    expect(classifyMove({ beforeWhiteCp: -150, afterWhiteCp: -140, mover: 'b', isBook: false }).klass).toBe('Best')
    expect(classifyMove({ beforeWhiteCp: -150, afterWhiteCp: -60, mover: 'b', isBook: false }).klass).toBe('Inaccuracy')
    // Black blunders: white eval jumps from -150 to +200 (black loss 350).
    expect(classifyMove({ beforeWhiteCp: -150, afterWhiteCp: 200, mover: 'b', isBook: false }).klass).toBe('Blunder')
  })

  it('forces Mistake/Blunder on mate swings', () => {
    expect(classifyMove({ beforeWhiteCp: MATE, afterWhiteCp: 300, mover: 'w', isBook: false }).klass).toBe('Mistake')
    expect(classifyMove({ beforeWhiteCp: MATE, afterWhiteCp: -MATE, mover: 'w', isBook: false }).klass).toBe('Blunder')
  })

  it('formats evals', () => {
    expect(formatEval(0)).toBe('0.00')
    expect(formatEval(124)).toBe('+1.24')
    expect(formatEval(-50)).toBe('-0.50')
    expect(winProbability(0)).toBeCloseTo(0.5)
    expect(winProbability(300)).toBeGreaterThan(0.7)
  })
})
