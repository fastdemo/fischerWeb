import { beforeAll, describe, expect, it } from 'vitest'
import { loadDag } from './openingsData'
import { searchFamilies, sideForEco } from './dag'

describe('opening families', () => {
  let dag: Awaited<ReturnType<typeof loadDag>>
  beforeAll(async () => {
    dag = await loadDag()
  })

  it('groups thousands of entries into ~150 families', () => {
    expect(dag.families.length).toBeGreaterThan(100)
    expect(dag.families.length).toBeLessThan(300)
  })

  it('Sicilian is one Black family with many chapters', () => {
    const f = dag.familyByName('Sicilian Defense')
    expect(f).toBeDefined()
    expect(f!.side).toBe('b')
    expect(f!.chapters.length).toBeGreaterThan(5)
    expect(f!.chapters.some((c) => c.label.includes('Najdorf'))).toBe(true)
  })

  it('side heuristic assigns known families', () => {
    expect(sideForEco('B90', 'Sicilian Defense: Najdorf Variation')).toBe('b')
    expect(sideForEco('A10', 'English Opening')).toBe('w')
    expect(sideForEco('C65', 'Ruy Lopez: Berlin Defense')).toBe('both')
  })

  it('search finds families by ECO and name', () => {
    const byEco = searchFamilies(dag.families, 'B90')
    expect(byEco.some((r) => r.family.name === 'Sicilian Defense')).toBe(true)
    const byName = searchFamilies(dag.families, 'Caro-Kann')
    expect(byName[0]?.family.name).toBe('Caro-Kann Defense')
  })

  it('every chapter line replays legally within its family', async () => {
    const { Chess } = await import('chess.js')
    let bad = 0
    for (const fam of dag.families) {
      for (const ch of fam.chapters) {
        const c = new Chess()
        try {
          for (const san of ch.sans) c.move(san)
        } catch {
          bad++
        }
      }
    }
    expect(bad).toBe(0)
  })
})
