import { useSyncExternalStore } from 'react'
import { readStored, writeStored } from '../../lib/storage'

export const MODES = [
  { id: 'system', label: '시스템 설정' },
  { id: 'light', label: '라이트' },
  { id: 'dark', label: '다크' },
] as const

/** accent = 버튼·선택 색, brand = 사이드바·로그인 왼쪽 면 */
export const PALETTES = [
  { id: 'green', name: '초록', accent: '#18794e', brand: '#416b56' },
  { id: 'peach', name: '살구', accent: '#c4532a', brand: '#fdcd95' },
  { id: 'blue', name: '오션', accent: '#2864c8', brand: '#254c7f' },
  { id: 'teal', name: '틸', accent: '#087f8c', brand: '#255d63' },
  { id: 'charcoal', name: '차콜', accent: '#525963', brand: '#34383f' },
  { id: 'violet', name: '블러플', accent: '#5865f2', brand: '#232428' },
] as const

export type Appearance = {
  mode: (typeof MODES)[number]['id']
  palette: (typeof PALETTES)[number]['id']
}
export const DEFAULT_APPEARANCE: Appearance = { mode: 'system', palette: 'green' }
const KEY = 'appearance'
const SURFACE = { light: '#ffffff', dark: '#1c242d' }

function isAppearance(value: unknown): value is Appearance {
  const v = value as Partial<Appearance> | null
  return !!v && MODES.some((m) => m.id === v.mode) && PALETTES.some((p) => p.id === v.palette)
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
function luminance(hex: string) {
  const [r = 0, g = 0, b = 0] = rgb(hex).map((n) => {
    const c = n / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return r * 0.2126 + g * 0.7152 + b * 0.0722
}
/** WCAG 명암비. 본문 글자는 4.5 이상이어야 읽기 편하다. */
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
export const foreground = (background: string) =>
  contrast('#ffffff', background) >= contrast('#000000', background) ? '#ffffff' : '#000000'
function mix(a: string, b: string, amount: number) {
  const other = rgb(b)
  return (
    '#' +
    rgb(a)
      .map((n, i) => Math.round(n + ((other[i] ?? 0) - n) * amount).toString(16).padStart(2, '0'))
      .join('')
  )
}
/** 강조색을 배경 위에서 읽힐 때까지 흰색/검은색 쪽으로 조금씩 옮긴다. */
export function readable(accent: string, background: string) {
  const target = foreground(background)
  for (let i = 0; i < 100; i++) {
    const next = mix(accent, target, i / 100)
    if (contrast(next, background) >= 4.5) return next
  }
  return target
}

let current = DEFAULT_APPEARANCE
let systemDark: MediaQueryList | undefined
const listeners = new Set<() => void>()

function apply() {
  const root = document.documentElement
  const tone = current.mode === 'dark' || (current.mode === 'system' && systemDark?.matches) ? 'dark' : 'light'
  const { accent, brand } = PALETTES.find((p) => p.id === current.palette) ?? PALETTES[0]
  const surface = SURFACE[tone]
  root.dataset.theme = tone
  const tokens = {
    '--primary': accent,
    '--on-primary': foreground(accent),
    '--primary-press': mix(accent, '#000000', 0.12),
    '--primary-ink': readable(accent, mix(surface, accent, tone === 'dark' ? 0.18 : 0.09)),
    '--primary-tint': mix(surface, accent, tone === 'dark' ? 0.18 : 0.09),
    '--brand': brand,
    '--on-brand': foreground(brand),
  }
  for (const [name, color] of Object.entries(tokens)) root.style.setProperty(name, color)
}

/** 첫 화면을 그리기 전에 부른다. 저장한 색이 늦게 적용돼 깜박이지 않게. */
export function initAppearance() {
  current = readStored(KEY, DEFAULT_APPEARANCE, isAppearance)
  systemDark = window.matchMedia('(prefers-color-scheme: dark)')
  systemDark.addEventListener('change', apply)
  apply()
}

export function saveAppearance(next: Appearance): boolean {
  current = next
  apply()
  listeners.forEach((listener) => listener())
  return writeStored(KEY, next)
}

export function useAppearance() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
  )
}
