import { create } from 'zustand'
import { fetchExplorer, type ExplorerResult } from '../lib/explorerApi'

interface ExplorerState {
  /** Last fetched result keyed by position key. */
  byKey: Record<string, ExplorerResult>
  loadingKey: string | null
  request(key: string, fen: string): Promise<ExplorerResult>
}

export const useExplorerStore = create<ExplorerState>()((set, get) => ({
  byKey: {},
  loadingKey: null,
  async request(key, fen) {
    const cached = get().byKey[key]
    if (cached) return cached
    set({ loadingKey: key })
    try {
      const result = await fetchExplorer(fen)
      set((s) => ({ byKey: { ...s.byKey, [key]: result }, loadingKey: null }))
      return result
    } catch {
      const fallback: ExplorerResult = { moves: [], white: 0, draws: 0, black: 0, source: 'local', note: 'Explorer unreachable — showing local book.' }
      set((s) => ({ byKey: { ...s.byKey, [key]: fallback }, loadingKey: null }))
      return fallback
    }
  },
}))
