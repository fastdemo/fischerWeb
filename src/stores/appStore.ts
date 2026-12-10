import { create } from 'zustand'
import type { AppMode } from '../game/controller'

interface AppUiState {
  mode: AppMode
  settingsOpen: boolean
  paletteOpen: boolean
  setMode(mode: AppMode): void
  setSettingsOpen(v: boolean): void
  setPaletteOpen(v: boolean): void
}

export const useAppStore = create<AppUiState>()((set) => ({
  mode: 'explore',
  settingsOpen: false,
  paletteOpen: false,
  setMode: (mode) => set({ mode }),
  setSettingsOpen: (v) => set({ settingsOpen: v }),
  setPaletteOpen: (v) => set({ paletteOpen: v }),
}))
