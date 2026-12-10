export interface BoardTheme {
  id: string
  label: string
  light: string
  dark: string
  lastMove: string
  highlight: string
  coordLight: string
  coordDark: string
}

export const BOARD_THEMES: BoardTheme[] = [
  {
    id: 'slate',
    label: 'Slate',
    light: '#ececd2',
    dark: '#8ca2ad',
    lastMove: 'rgba(251,172,191,0.34)',
    highlight: 'rgba(251,172,191,0.55)',
    coordLight: 'rgba(70,84,92,0.9)',
    coordDark: 'rgba(236,236,210,0.9)',
  },
  {
    id: 'rose',
    label: 'Rose',
    light: '#f3dbe0',
    dark: '#b08a96',
    lastMove: 'rgba(251,172,191,0.38)',
    highlight: 'rgba(251,172,191,0.6)',
    coordLight: 'rgba(122,84,96,0.9)',
    coordDark: 'rgba(243,219,224,0.92)',
  },
  {
    id: 'olive',
    label: 'Olive',
    light: '#eaecc8',
    dark: '#7d9461',
    lastMove: 'rgba(251,172,191,0.34)',
    highlight: 'rgba(251,172,191,0.55)',
    coordLight: 'rgba(92,108,68,0.9)',
    coordDark: 'rgba(234,236,200,0.92)',
  },
  {
    id: 'midnight',
    label: 'Midnight',
    light: '#c8cfd8',
    dark: '#4a5568',
    lastMove: 'rgba(251,172,191,0.34)',
    highlight: 'rgba(251,172,191,0.58)',
    coordLight: 'rgba(58,68,84,0.9)',
    coordDark: 'rgba(200,207,216,0.92)',
  },
  {
    id: 'walnut',
    label: 'Walnut',
    light: '#f0d9b5',
    dark: '#b58863',
    lastMove: 'rgba(251,172,191,0.34)',
    highlight: 'rgba(251,172,191,0.55)',
    coordLight: 'rgba(150,104,66,0.9)',
    coordDark: 'rgba(240,217,181,0.92)',
  },
]

export const PIECE_SETS = [
  { id: 'merida', label: 'Merida' },
  { id: 'cburnett', label: 'Cburnett' },
] as const

export type PieceSetId = (typeof PIECE_SETS)[number]['id']

export const ARROW_COLORS = [
  { id: 'accent', label: 'Accent', value: '#FBACBF' },
  { id: 'green', label: 'Green', value: '#7fb069' },
  { id: 'blue', label: 'Blue', value: '#6ea8d8' },
  { id: 'amber', label: 'Amber', value: '#e0b458' },
] as const

export type ArrowColorId = (typeof ARROW_COLORS)[number]['id']

export function arrowColorValue(id: ArrowColorId): string {
  return ARROW_COLORS.find((a) => a.id === id)?.value ?? '#FBACBF'
}
