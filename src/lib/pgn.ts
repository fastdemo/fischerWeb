import { Chess } from 'chess.js'
import { START_FEN, positionKey, replaySan } from './chess'

export interface RepertoireLine {
  id: string
  name: string
  eco: string
  sans: string[]
  pgn: string
  color?: 'w' | 'b'
}

/** Format a SAN list as PGN movetext with a minimal header. */
export function toPgn(sans: string[], opts?: { event?: string; white?: string; black?: string }): string {
  let out = ''
  const e = opts?.event ?? 'Fischer Repertoire'
  out += `[Event "${e}"]\n[Site "?"]\n[Date "????.??.??"]\n[Round "?"]\n`
  out += `[White "${opts?.white ?? 'White'}"]\n[Black "${opts?.black ?? 'Black'}"]\n[Result "*"]\n\n`
  const parts: string[] = []
  sans.forEach((san, i) => {
    if (i % 2 === 0) parts.push(`${Math.floor(i / 2) + 1}. ${san}`)
    else parts.push(san)
  })
  out += parts.join(' ') + ' *\n'
  return out
}

/** Parse a PGN string into SAN lines. Variation-heavy PGNs degrade gracefully:
 *  the mainline is extracted; illegal tokens stop that line's import. */
export function parsePgnText(text: string): { sans: string[]; headers: Record<string, string>; comment?: string } {
  const chess = new Chess()
  const headers: Record<string, string> = {}
  // Headers
  const headerRe = /^\[([A-Za-z0-9_]+)\s+"([^"]*)"\]/gm
  let m: RegExpExecArray | null
  while ((m = headerRe.exec(text)) !== null) {
    headers[m[1]] = m[2]
  }
  try {
    chess.loadPgn(text, { strict: false })
    const sans = chess.history()
    return { sans, headers, comment: chess.getComment() ?? undefined }
  } catch {
    // Fallback: hand-tokenize the movetext.
    const sans = tokenizeMovetext(text)
    return { sans, headers }
  }
}

function tokenizeMovetext(text: string): string[] {
  const noComments = text.replace(/\{[^}]*\}/g, ' ').replace(/\[[^\]]*\]/g, ' ').replace(/;[^\n]*/g, ' ')
  const tokens = noComments.split(/\s+/).filter(Boolean)
  const sans: string[] = []
  for (const tok of tokens) {
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(tok)) continue
    if (/^\d+\.(\.\.)?$/.test(tok)) continue
    if (/^\d+\.\.\./.test(tok)) continue
    const san = tok.replace(/^\d+\.+/, '')
    if (san && !/^(1-0|0-1|\*)$/.test(san)) sans.push(san)
  }
  // Strip parenthesized analyses crudely (keep mainline).
  const out: string[] = []
  let depth = 0
  for (const s of sans) {
    if (s.startsWith('(')) depth++
    if (depth === 0) out.push(s)
    if (s.endsWith(')')) depth = Math.max(0, depth - 1)
  }
  return out
}

/** Compile user PGN/repertoire lines into DAG-overlay edges keyed by positionKey. */
export interface OverlayEdge {
  uci: string
  san: string
  to: string
}

export function compileOverlay(lines: RepertoireLine[]): Map<string, Map<string, OverlayEdge>> {
  const overlay = new Map<string, Map<string, OverlayEdge>>()
  for (const line of lines) {
    const replay = replaySan(START_FEN, line.sans)
    if (!replay) continue
    const chess = new Chess(START_FEN)
    for (let i = 0; i < line.sans.length; i++) {
      const fromKey = positionKey(chess.fen())
      let move
      try {
        move = chess.move(line.sans[i])
      } catch {
        break
      }
      const toKey = positionKey(chess.fen())
      const uci = `${move.from}${move.to}${move.promotion ?? ''}`
      if (!overlay.has(fromKey)) overlay.set(fromKey, new Map())
      overlay.get(fromKey)!.set(uci, { uci, san: move.san, to: toKey })
    }
  }
  return overlay
}

export function downloadText(filename: string, text: string, mime = 'text/plain') {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
