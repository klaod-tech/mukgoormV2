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

test('로그인 실패와 요청 제한은 뜻에 맞는 문장을 준다', async () => {
  const reply = (status: number, code: string, headers = {}) =>
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: { code, message: 'x' } }, { status, headers })))
  const message = () => apiRequest('/x').catch(errorMessage)
  reply(401, 'INVALID_CREDENTIALS')
  expect(await message()).toBe('이메일이나 비밀번호가 맞지 않아요.')
  reply(401, 'UNAUTHORIZED')
  expect(await message()).toContain('로그인이 필요해요')
  reply(429, 'RATE_LIMITED', { 'Retry-After': '42' })
  expect(await message()).toContain('42초 뒤')
})

test('토큰이 끝나면 한 번만 다시 받아 이어서 보낸다', async () => {
  let valid = false
  const calls: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    calls.push(url)
    if (url === '/api/v1/auth/refresh') {
      valid = true
      return new Response(null, { status: 204 })
    }
    return valid ? Response.json({ ok: url }) : Response.json({ error: { code: 'UNAUTHORIZED', message: 'x' } }, { status: 401 })
  }))
  await expect(Promise.all([apiRequest('/a'), apiRequest('/b')])).resolves.toEqual([{ ok: '/a' }, { ok: '/b' }])
  expect(calls.filter((url) => url === '/api/v1/auth/refresh')).toHaveLength(1)
})

test('다시 받지 못하면 401로 끝나고 되풀이하지 않는다', async () => {
  const fetch = vi.fn(async () => Response.json({ error: { code: 'UNAUTHORIZED', message: 'x' } }, { status: 401 }))
  vi.stubGlobal('fetch', fetch)
  await expect(apiRequest('/a')).rejects.toMatchObject({ status: 401 })
  expect(fetch).toHaveBeenCalledTimes(2)
})
