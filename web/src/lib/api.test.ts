import { expect, test, vi } from 'vitest'
import { apiRequest, errorMessage } from './api'

test('계약의 오류 형식에서 code를 읽고, 화면에는 쉬운 문장을 준다', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: { code: 'MODEL_UNAVAILABLE', message: 'x' } }, { status: 503 })))
  const error = await apiRequest('/api/v1/summaries', { method: 'POST', body: { note_id: 1 } }).catch((e: unknown) => e)
  expect(error).toMatchObject({ status: 503, code: 'MODEL_UNAVAILABLE' })
  expect(errorMessage(error)).toBe('지금은 이 기능을 쓸 수 없어요. 잠시 뒤 다시 시도해 주세요.')
})

test('204는 오류가 아니다', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })))
  await expect(apiRequest('/x', { method: 'DELETE' })).resolves.toBeNull()
})
