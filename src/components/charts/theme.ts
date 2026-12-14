/** Shared look of the lightweight-charts instances: the terminal's phosphor palette on the page background. */
export const CHART = {
  bg: 'transparent',
  text: '#78a889',
  grid: '#0d1b11',
  border: '#1c3a26',
  ph: '#39ff78',
  ph2: '#16c95a',
  amber: '#f5b942',
  red: '#ff5555',
  ink: '#d4ebdd',
  mute: '#78a889',
} as const

/** The monospace family next/font registered, read from the CSS variable; canvas text cannot resolve var(). */
export function monoFamily(): string {
  if (typeof document === 'undefined') return 'monospace'
  const v = getComputedStyle(document.documentElement).getPropertyValue('--font-plex').trim()
  return v ? `${v}, monospace` : 'monospace'
}

/** Series colours for overlays, in order. */
export const SERIES_COLORS = ['#39ff78', '#f5b942', '#d4ebdd', '#16c95a', '#ff5555', '#78a889', '#9ef0b8', '#c9a34a'] as const
