import { validateFen } from './chess'
import type { EngineEvent, EngineInfo, EngineRequest } from '../engine/protocol'

const ENGINE_PATH = '/engine/stockfish-19-lite-single.js'
const READY_TIMEOUT_MS = 20_000
const SEARCH_TIMEOUT_MS = 30_000

interface PendingEntry {
  req: EngineRequest
  resolve: (r: SearchResult) => void
  reject: (e: Error) => void
}

export interface SearchResult {
  requestId: number
  bestmove: string
  ponder?: string
  infos: EngineInfo[]
  /** Best line (first PV) scores, side-to-move perspective of the searched position. */
  scoreCp: number | null
  mate: number | null
}

function covertScoreToCp(info: EngineInfo): number | null {
  if (typeof info.mate === 'number') return info.mate > 0 ? 100_000 : -100_000
  return typeof info.scoreCp === 'number' ? info.scoreCp : null
}

/**
 * Typed UCI queue over the Stockfish 19 Lite single-threaded worker.
 *
 * Safety: every FEN is validated through chess.js before `position fen ...`
 * is sent (Stockfish 19 terminates on malformed FENs). On error/timeout the
 * worker is terminated and respawned, and the queue is replayed.
 */
export class EngineManager {
  private worker: Worker | null = null
  private readyPromise: Promise<void> | null = null
  private readyResolve: (() => void) | null = null
  private name: string | null = null
  private queue: PendingEntry[] = []
  private pending: PendingEntry | null = null
  private infos: EngineInfo[] = []
  private searchTimer: ReturnType<typeof setTimeout> | null = null
  private nextId = 1
  private generation = 0
  private status: 'idle' | 'starting' | 'ready' | 'searching' | 'error' = 'idle'
  private listeners = new Set<(e: EngineEvent) => void>()

  onEvent(fn: (e: EngineEvent) => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  private emit(e: EngineEvent) {
    for (const fn of this.listeners) {
      try {
        fn(e)
      } catch {
        /* listener errors must not kill the engine loop */
      }
    }
  }

  getStatus(): EngineManager['status'] {
    return this.status
  }

  getName(): string | null {
    return this.name
  }

  private spawn() {
    this.worker?.terminate()
    this.worker = new Worker(ENGINE_PATH)
    this.worker.onmessage = (ev: MessageEvent<string>) => this.onMessage(String(ev.data ?? ''))
    this.worker.onerror = () => this.recover('worker error')
    this.status = 'starting'
    this.post('uci')
  }

  async ensureReady(): Promise<void> {
    if (this.status === 'ready' || this.status === 'searching') return
    if (!this.worker) this.spawn()
    if (!this.readyPromise) {
      this.readyPromise = new Promise<void>((resolve, reject) => {
        this.readyResolve = resolve
        const gen = this.generation
        setTimeout(() => {
          if (gen === this.generation && this.status === 'starting') {
            this.readyPromise = null
            reject(new Error('engine start timeout'))
          }
        }, READY_TIMEOUT_MS)
      }).catch((err) => {
        this.readyPromise = null
        throw err
      })
    }
    await this.readyPromise
  }

  private post(line: string) {
    this.worker?.postMessage(line)
  }

  private onMessage(line: string) {
    const trimmed = line.trim()
    if (trimmed.startsWith('id name')) {
      this.name = trimmed.slice('id name'.length).trim()
      this.post('isready')
      return
    }
    if (trimmed.startsWith('id author')) return
    if (trimmed === 'readyok') {
      this.status = 'ready'
      this.readyResolve?.()
      this.readyResolve = null
      this.pump()
      return
    }
    if (trimmed.startsWith('info') && this.pending) {
      const info = parseInfo(trimmed)
      if (info) {
        this.infos.push(info)
        this.emit({ type: 'info', requestId: this.pending.req.id, info })
      }
      return
    }
    if (trimmed.startsWith('bestmove') && this.pending) {
      const parts = trimmed.split(/\s+/)
      const bestmove = parts[1] ?? ''
      const ponderIdx = parts.indexOf('ponder')
      const ponder = ponderIdx >= 0 ? parts[ponderIdx + 1] : undefined
      const p = this.pending
      if (this.searchTimer) clearTimeout(this.searchTimer)
      this.searchTimer = null
      this.pending = null
      this.status = 'ready'
      const first = this.infos.find((i) => i.multipv === 1) ?? this.infos[this.infos.length - 1]
      const result: SearchResult = {
        requestId: p.req.id,
        bestmove,
        ponder,
        infos: this.infos,
        scoreCp: first ? covertScoreToCp(first) : null,
        mate: first && typeof first.mate === 'number' ? first.mate : null,
      }
      this.infos = []
      p.resolve(result)
      this.emit({ type: 'bestmove', requestId: p.req.id, bestmove, ponder })
      this.pump()
    }
    if (trimmed.startsWith('ERROR') || trimmed.startsWith('error')) {
      this.recover(trimmed)
    }
  }

  private pump() {
    if (!this.worker || this.pending || this.status !== 'ready') return
    const entry = this.queue.shift()
    if (!entry) return
    const req = entry.req
    this.pending = entry
    this.infos = []
    if (this.searchTimer) clearTimeout(this.searchTimer)
    this.searchTimer = setTimeout(() => this.recover('search timeout'), SEARCH_TIMEOUT_MS)
    this.status = 'searching'
    this.post('setoption name MultiPV value ' + req.multiPv)
    if (req.limitStrength && typeof req.elo === 'number') {
      this.post('setoption name UCI_LimitStrength value true')
      this.post(`setoption name UCI_Elo value ${Math.max(1350, Math.min(2850, req.elo))}`)
    } else {
      this.post('setoption name UCI_LimitStrength value false')
    }
    this.post(`position fen ${req.fen}`)
    this.post(`go depth ${req.depth}`)
  }

  search(reqOpts: Omit<EngineRequest, 'id'> & { id?: number }): Promise<SearchResult> {
    const req: EngineRequest = { ...reqOpts, id: reqOpts.id ?? this.nextId++ }
    if (!validateFen(req.fen)) {
      return Promise.reject(new Error(`invalid FEN refused by engine guard: ${req.fen}`))
    }
    return new Promise<SearchResult>((resolve, reject) => {
      const entry: PendingEntry = { req, resolve, reject }
      this.queue.push(entry)
      void this.ensureReady()
        .then(() => this.pump())
        .catch((err) => {
          this.dequeue(entry)
          reject(err instanceof Error ? err : new Error('engine failed to start'))
        })
    })
  }

  private dequeue(entry: PendingEntry) {
    const i = this.queue.indexOf(entry)
    if (i >= 0) this.queue.splice(i, 1)
  }

  /** Convenience: single search at fixed depth, MultiPV 1. */
  async evaluate(fen: string, depth = 14): Promise<SearchResult> {
    return this.search({ fen, depth, multiPv: 1 })
  }

  /** MultiPV search used for sub-1300 Elo move sampling. */
  async multiPv(fen: string, depth: number, multiPv: number): Promise<SearchResult> {
    return this.search({ fen, depth, multiPv })
  }

  /** Elo-limited UCI search (1350+). */
  async eloMove(fen: string, elo: number, depth = 12): Promise<SearchResult> {
    const clamped = Math.max(1350, Math.min(2850, Math.round(elo)))
    return this.search({ fen, depth, multiPv: 1, elo: clamped, limitStrength: true })
  }

  stop() {
    if (this.worker) this.post('stop')
    const p = this.pending
    if (p) {
      if (this.searchTimer) clearTimeout(this.searchTimer)
      this.searchTimer = null
      const err = new Error('engine search stopped')
      p.reject(err)
      this.pending = null
      this.status = 'ready'
      this.pump()
    }
  }

  private recover(reason: string) {
    const gen = ++this.generation
    this.emit({ type: 'error', message: `engine recovery: ${reason}` })
    if (this.pending) {
      if (this.searchTimer) clearTimeout(this.searchTimer)
      this.searchTimer = null
      this.pending.reject(new Error(reason))
      this.pending = null
    }
    this.infos = []
    this.status = 'idle'
    this.readyPromise = null
    this.readyResolve = null
    // Respawn and replay the queue.
    this.spawn()
    void gen
    void this.ensureReady().catch(() => {
      /* next search will surface the failure */
    })
  }

  dispose() {
    this.worker?.terminate()
    this.worker = null
    this.status = 'idle'
    this.readyPromise = null
    this.queue = []
    if (this.searchTimer) clearTimeout(this.searchTimer)
    this.searchTimer = null
    this.pending = null
  }
}

function parseInfo(line: string): EngineInfo | null {
  const tokens = line.split(/\s+/)
  const get = (key: string) => {
    const i = tokens.indexOf(key)
    return i >= 0 ? tokens[i + 1] : undefined
  }
  const depthStr = get('depth')
  if (!depthStr) return null
  const pvIdx = tokens.indexOf('pv')
  const pv = pvIdx >= 0 ? tokens.slice(pvIdx + 1) : undefined
  const scoreIdx = tokens.indexOf('score')
  let scoreCp: number | undefined
  let mate: number | undefined
  if (scoreIdx >= 0) {
    const kind = tokens[scoreIdx + 1]
    const val = Number(tokens[scoreIdx + 2])
    if (kind === 'cp' && Number.isFinite(val)) scoreCp = val
    if (kind === 'mate' && Number.isFinite(val)) mate = val
  }
  const multipvStr = get('multipv')
  const nodesStr = get('nodes')
  const npsStr = get('nps')
  return {
    depth: Number(depthStr),
    multipv: multipvStr ? Number(multipvStr) : undefined,
    scoreCp,
    mate,
    pv,
    nodes: nodesStr ? Number(nodesStr) : undefined,
    nps: npsStr ? Number(npsStr) : undefined,
  }
}


/** Singleton used by the app. Lazily created; safe to import anywhere. */
export const engineManager = new EngineManager()
