import { positionKey } from './chess'

export interface ExplorerMove {
  uci: string
  san: string
  white: number
  draws: number
  black: number
  games: number
}

/** Graceful-degradation client for the public Lichess Opening Explorer.
 *  No token is bundled. On 401/timeout/offline the caller falls back to the
 *  local DAG. Results are cached in-memory and in sessionStorage.
 */
export interface ExplorerResult {
  moves: ExplorerMove[]
  white: number
  draws: number
  black: number
  source: 'lichess' | 'local' | 'cache'
  note?: string
}

const BASE = 'https://explorer.lichess.ovh'
const TIMEOUT_MS = 6000
const CACHE_KEY = 'fischer:explorer:v1'

interface CacheEntry {
  result: ExplorerResult
  at: number
}

const memory = new Map<string, CacheEntry>()

function readDisk(): Record<string, CacheEntry> {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY)
    return raw ? (JSON.parse(raw) as Record<string, CacheEntry>) : {}
  } catch {
    return {}
  }
}

function writeDisk(cache: Record<string, CacheEntry>) {
  try {
    // Keep the cache small.
    const keys = Object.keys(cache)
    if (keys.length > 200) {
      const sorted = keys.sort((a, b) => cache[b].at - cache[a].at).slice(0, 200)
      const trimmed: Record<string, CacheEntry> = {}
      for (const k of sorted) trimmed[k] = cache[k]
      sessionStorage.setItem(CACHE_KEY, JSON.stringify(trimmed))
      return
    }
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  } catch {
    /* storage full / unavailable — memory cache still works */
  }
}

export async function fetchExplorer(fen: string): Promise<ExplorerResult> {
  const key = positionKey(fen)
  const mem = memory.get(key)
  if (mem && Date.now() - mem.at < 10 * 60_000) return { ...mem.result, source: 'cache' }
  const disk = readDisk()[key]
  if (disk && Date.now() - disk.at < 10 * 60_000) {
    memory.set(key, disk)
    return { ...disk.result, source: 'cache' }
  }

  const url = `${BASE}/lichess?fen=${encodeURIComponent(fen)}&topGames=0&recentGames=0&history=false`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } })
    clearTimeout(timer)
    if (!res.ok) {
      // 401 (unauthenticated) and any other failure degrade to the local DAG.
      return {
        moves: [],
        white: 0,
        draws: 0,
        black: 0,
        source: 'local',
        note: res.status === 401 ? 'Lichess explorer unavailable without sign-in — showing local book.' : `Explorer returned ${res.status} — showing local book.`,
      }
    }
    const data = (await res.json()) as {
      moves?: { uci: string; san: string; white: number; draws: number; black: number; game?: { id: string } }[]
      white?: number
      draws?: number
      black?: number
    }
    const moves: ExplorerMove[] = (data.moves ?? []).map((m) => ({
      uci: m.uci,
      san: m.san,
      white: m.white,
      draws: m.draws,
      black: m.black,
      games: m.white + m.draws + m.black,
    }))
    const result: ExplorerResult = {
      moves,
      white: data.white ?? 0,
      draws: data.draws ?? 0,
      black: data.black ?? 0,
      source: 'lichess',
    }
    const entry: CacheEntry = { result, at: Date.now() }
    memory.set(key, entry)
    const all = readDisk()
    all[key] = entry
    writeDisk(all)
    return result
  } catch {
    clearTimeout(timer)
    return {
      moves: [],
      white: 0,
      draws: 0,
      black: 0,
      source: 'local',
      note: 'Explorer unreachable — showing local book.',
    }
  }
}

export function winBarPercents(white: number, draws: number, black: number): { w: number; d: number; b: number } {
  const total = white + draws + black
  if (total <= 0) return { w: 33.3, d: 33.4, b: 33.3 }
  return {
    w: (white / total) * 100,
    d: (draws / total) * 100,
    b: (black / total) * 100,
  }
}
