import type { Move } from 'chess.js'

/**
 * Lesson notes: hand-written overrides for the ~20 most common openings,
 * plus structured auto-generated templates for every other line.
 * Kept deliberately terse — no fluff.
 */

export interface LessonNote {
  title: string
  body: string
  /** Key squares to highlight (e.g. ['e4','f7']). */
  squares: string[]
  /** UCI arrows to draw in Learn steps. */
  arrows: string[]
}

const OVERRIDES: Record<string, { title: string; body: string }> = {
  B90: {
    title: 'Sicilian Najdorf',
    body: 'Black gets ...a6 to challenge the Bb5 bishop’s pin on the c6-knight. White’s pawn mass on the queenside is the main asset; Black counters with ...b5 and central breaks ...d5/...e5.',
  },
  B92: {
    title: 'Sicilian Najdorf',
    body: '...a6 drives the bishop back. Watch the b5 pawn break and the dark-square outposts Black builds on c5/e5.',
  },
  B20: {
    title: 'Sicilian Defense',
    body: 'Black creates queenside counterplay with ...c5. White’s typical plan: long castling, pawn storms, and pressure on the c-file.',
  },
  C65: {
    title: 'Ruy Lopez, Berlin Defense',
    body: '...Nf6 offers the Exchange. White keeps the bishop pair and builds e4-e5; Black aims for a solid endgame with ...d6.',
  },
  C70: {
    title: 'Ruy Lopez',
    body: 'Bb5 pressures the c6-knight pinning e5. White builds the center with c3/d4; Black develops ...Nf6/...Be7 and breaks with ...d6.',
  },
  C42: {
    title: 'Petrov’s Defense',
    body: 'Black answers e4 with ...Nf6, counter-attacking e4. White develops naturally; Black seeks symmetry and quick equality.',
  },
  C50: {
    title: 'Italian Game',
    body: 'Bc4 targets f7. White aims for c3/d4 to seize the center; Black plays ...a6/...Ba7 and waits.',
  },
  C55: {
    title: 'Italian Game',
    body: 'Slow development battle. Key ideas: ...c6/...d5 break for Black, d4 pawn push and Bc2 retreat ideas for White.',
  },
  A80: {
    title: 'Dutch Defense',
    body: 'Black fights for e4 with ...f5. White attacks the weakened e5/g5 squares with Nf3/Nc3 and f3 + e4 breaks.',
  },
  A00: {
    title: 'Polish Opening',
    body: 'b4 gains space on the queenside. Black responds with ...c5 or ...e5 to challenge the center.',
  },
  A40: {
    title: 'Queen’s Pawn Game',
    body: 'd4 systems: White claims the center. Black fianchettoes or plays ...d5 to contest central squares.',
  },
  D00: {
    title: "Queen’s Pawn: Chigorin",
    body: 'Black challenges d4 with ...d5 and ...Nc6, trading the d-pawn to activate pieces quickly.',
  },
  D02: {
    title: 'Queen’s Pawn Game',
    body: 'London-style setup: Bf4, e3, c3. White plays for a slow squeeze; Black seeks ...c5 breaks.',
  },
  D06: {
    title: 'Queen’s Gambit Defended',
    body: '...e6 defends d5. White supports d5 with c3/Nf3 or takes and plays e4 for space.',
  },
  D27: {
    title: 'Queen’s Gambit Accepted',
    body: 'Black grabs c4 and develops with ...c6/...a6. White gains a centre lead with e4.',
  },
  D35: {
    title: 'Queen’s Gambit Declined',
    body: '...e6 lines: Black keeps a solid pawn chain. White probes with c4; Black answers with ...dxc4 or ...c6.',
  },
  E00: {
    title: 'Catalan Opening',
    body: 'g3 + Bg2 applies long-diagonal pressure toward c6/qb7. White aims for c4 space; Black seeks ...c5 or ...e5 breaks.',
  },
  E60: {
    title: 'King’s Indian Defense',
    body: 'Black cedes the centre with ...g6/...d6 and strikes with ...e5. White builds with e4/d5; Black attacks the king with ...f5.',
  },
  E90: {
    title: 'King’s Indian Defense',
    body: 'Classical KID: White grabs the centre (e4/d4/c4). Black’s break is ...c5 or ...e5, followed by kingside pawn storms.',
  },
  A10: {
    title: 'English Opening',
    body: 'c4 claims the centre from the flank. White fianchettoes or plays Nc3/d4; Black answers ...e5 or ...c5.',
  },
  A04: {
    title: 'Reti Opening',
    body: 'Nf3 + c4 develops indirectly. White controls e5/d4 from afar and expands with e3/d3/b3.',
  },
  'B12 ': {
    title: 'Caro-Kann Defense',
    body: '...c6 defends d5. Black builds a solid chain and plays ...e6/...c5; White expands with e5 or c4.',
  },
  B12: {
    title: 'Caro-Kann Defense',
    body: '...c6 defends d5. Black builds a solid chain and plays ...e6/...c5; White expands with e5 or c4.',
  },
  B10: {
    title: 'Caro-Kann Defense',
    body: '...c6/...d5 is Black’s rock-solid answer to 1.e4. White ideal: e5 advance or c4 break.',
  },
  B07: {
    title: 'Pirc Defense',
    body: 'Black invites e4/d4 with ...g6/...d6/Bg7. White builds a big centre; Black chips at it with ...c5/...e5.',
  },
  B22: {
    title: 'Sicilian Defense: Alapin',
    body: '2.c3 prepares d4 to build a pawn centre. Black undermines with ...Nf6/...d5.',
  },
}

export function noteForOpening(eco: string, name: string, lastMove?: Move): LessonNote {
  const override = OVERRIDES[eco?.toUpperCase()] ?? (eco ? OVERRIDES[` ${eco}`] : undefined)
  if (override) {
    return { title: override.title, body: override.body, squares: [], arrows: [] }
  }
  const family = name.split(':')[0]?.trim() || name
  const body = lastMove
    ? `Key move ${lastMove.san}: ${describeMove(lastMove)}. In the ${family} the plan revolves around central control and timely pawn breaks — watch for pins, forks, and development tempos.`
    : `The ${family} setup: control the centre, develop pieces with tempo, and prepare a pawn break before the opponent consolidates.`
  return { title: name, body, squares: [], arrows: [] }
}

function describeMove(m: Move): string {
  if (m.san.includes('O-O-O')) return 'queenside castling — tuck the king away and open the rook files'
  if (m.san.includes('O-O')) return 'kingside castling — king safety first, then central play'
  if (m.isCapture()) return 'a capture that opens lines and races to fix the pawn structure'
  if (m.promotion) return 'a promotion race — the passed pawn decides'
  if (m.piece === 'p') {
    const central = ['d4', 'd5', 'e4', 'e5', 'c4', 'c5', 'f4', 'f5'].includes(m.to)
    return central ? 'a central pawn push contesting the middle of the board' : 'a pawn move improving structure and opening diagonals'
  }
  if (m.piece === 'n') return 'a knight move claiming an outpost and attacking central squares'
  if (m.piece === 'b') return 'a bishop move aiming at long diagonals and weak squares'
  if (m.piece === 'r') return 'a rook move seizing an open file or the seventh rank ideas'
  if (m.piece === 'q') return 'a queen move centralizing pressure and coordinating with the pieces'
  return 'a king move improving safety and centralisation'
}

/** Build structured notes for a full lesson line (Learn step context). */
export function lessonNotesForLine(eco: string, name: string, moves: Move[]): LessonNote[] {
  return moves.map((m, i) => {
    const note = noteForOpening(eco, name, m)
    return {
      ...note,
      title: i === 0 ? note.title : `${name} — move ${Math.floor(i / 2) + 1}`,
      squares: [m.from, m.to],
      arrows: [`${m.from}${m.to}${m.promotion ?? ''}`],
    }
  })
}


/** Plain-English explanation of why a move is played in a study line. */
export function noteForMove(family: string, eco: string, move: Move): string {
  const override = OVERRIDES[eco?.toUpperCase()] ?? (eco ? OVERRIDES[` ${eco}`] : undefined)
  const why = describeMove(move)
  const fam = family || 'this opening'
  if (override && move.piece === 'p') {
    return `${override.body} This move (${move.san}) ${why}.`
  }
  return `In the ${fam}, ${move.san} ${why}. ${threatFor(move)}`
}

function threatFor(m: Move): string {
  if (m.isCapture()) return 'It resolves the tension and improves your piece activity.'
  if (m.san.includes('O-O')) return 'King safety comes first — then central play.'
  if (m.piece === 'p' && ['d4','d5','e4','e5','c4','c5','f4','f5'].includes(m.to)) return 'It contests the centre before the opponent consolidates.'
  if (m.piece === 'n') return 'It attacks central squares with tempo.'
  if (m.piece === 'b') return 'It eyes long diagonals and weak squares.'
  return 'It develops with tempo and keeps options open.'
}
