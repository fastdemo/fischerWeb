import { describe, expect, it } from 'vitest'
import {
  START_FEN,
  applySan,
  applyUci,
  destsFromFen,
  legalMoveUCIs,
  positionKey,
  validateFen,
} from './chess'

describe('chess helpers', () => {
  it('validates the start position', () => {
    expect(validateFen(START_FEN)).toBe(true)
  })

  it('rejects malformed FENs (Stockfish safety gate)', () => {
    expect(validateFen('not a fen')).toBe(false)
    expect(validateFen('8/8/8/8/8/8/8/8 x - - 0 1')).toBe(false) // no kings
  })

  it('normalizes position keys (counters stripped)', () => {
    expect(positionKey(START_FEN)).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -')
    expect(positionKey(START_FEN.replace('0 1', '7 42'))).toBe(positionKey(START_FEN))
  })

  it('applies UCI and SAN moves', () => {
    expect(applyUci(START_FEN, 'e2e4')?.move.san).toBe('e4')
    expect(applyUci(START_FEN, 'e2e5')).toBeNull()
    expect(applySan(START_FEN, 'e4')?.move.san).toBe('e4')
    expect(applySan(START_FEN, 'zzz')).toBeNull()
  })

  it('lists legal moves and dests', () => {
    const ucis = legalMoveUCIs(START_FEN)
    expect(ucis).toContain('e2e4')
    expect(ucis).toHaveLength(20)
    const dests = destsFromFen(START_FEN)
    expect(dests.get('e2')).toEqual(expect.arrayContaining(['e3', 'e4']))
    expect(dests.get('g1')).toEqual(expect.arrayContaining(['f3', 'h3']))
  })
})
