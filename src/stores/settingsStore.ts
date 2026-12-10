import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { setSoundEnabled } from '../lib/sound'
import type { ArrowColorId, PieceSetId } from '../lib/boardThemes'

export type AnimationSpeed = 'off' | 'fast' | 'normal' | 'slow'

export interface SettingsState {
  boardThemeId: string
  pieceSet: PieceSetId
  animationSpeed: AnimationSpeed
  soundEnabled: boolean
  soundMove: boolean
  soundCapture: boolean
  soundCheck: boolean
  soundCastle: boolean
  soundError: boolean
  evalBarVisible: boolean
  arrowColor: ArrowColorId
  showCoordinates: boolean
  premovesEnabled: boolean
  setBoardTheme(id: string): void
  setPieceSet(id: PieceSetId): void
  setAnimationSpeed(v: AnimationSpeed): void
  setSoundEnabled(v: boolean): void
  toggleSound(kind: 'soundMove' | 'soundCapture' | 'soundCheck' | 'soundCastle' | 'soundError'): void
  setEvalBarVisible(v: boolean): void
  setArrowColor(v: ArrowColorId): void
  setShowCoordinates(v: boolean): void
  setPremovesEnabled(v: boolean): void
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      boardThemeId: 'slate',
      pieceSet: 'merida',
      animationSpeed: 'normal',
      soundEnabled: true,
      soundMove: true,
      soundCapture: true,
      soundCheck: true,
      soundCastle: true,
      soundError: true,
      evalBarVisible: false,
      arrowColor: 'accent',
      showCoordinates: true,
      premovesEnabled: true,
      setBoardTheme: (id) => set({ boardThemeId: id }),
      setPieceSet: (id) => set({ pieceSet: id }),
      setAnimationSpeed: (v) => set({ animationSpeed: v }),
      setSoundEnabled: (v) => {
        setSoundEnabled(v)
        set({ soundEnabled: v })
      },
      toggleSound: (kind) => set((s) => ({ [kind]: !s[kind] } as Partial<SettingsState>)),
      setEvalBarVisible: (v) => set({ evalBarVisible: v }),
      setArrowColor: (v) => set({ arrowColor: v }),
      setShowCoordinates: (v) => set({ showCoordinates: v }),
      setPremovesEnabled: (v) => set({ premovesEnabled: v }),
    }),
    {
      name: 'fischer-settings',
      onRehydrateStorage: () => (state) => {
        if (state) setSoundEnabled(state.soundEnabled)
      },
    },
  ),
)

export function animationDuration(speed: AnimationSpeed): number {
  switch (speed) {
    case 'off':
      return 0
    case 'fast':
      return 120
    case 'slow':
      return 450
    default:
      return 250
  }
}
