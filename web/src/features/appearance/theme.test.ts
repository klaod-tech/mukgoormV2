import { expect, test } from 'vitest'
import { contrast, foreground, PALETTES, readable } from './theme'

test.each(PALETTES)('$name: 버튼·메뉴·강조 글자가 읽히는 명암비다', ({ accent, brand }) => {
  expect(contrast(foreground(accent), accent)).toBeGreaterThanOrEqual(4.5)
  expect(contrast(foreground(brand), brand)).toBeGreaterThanOrEqual(4.5)
  for (const surface of ['#ffffff', '#1c242d']) expect(contrast(readable(accent, surface), surface)).toBeGreaterThanOrEqual(4.5)
})
