import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, expect, test, vi } from 'vitest'
import { App } from './App'

const healthy = () => Response.json({ status: 'ok', db: 'ok', model: 'ok' })
beforeEach(() => vi.stubGlobal('fetch', vi.fn(async () => healthy())))

const open = (path = '/') => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
const seed = (signedIn = true) => {
  localStorage.setItem('mukgoorm.trial.accounts', JSON.stringify([{ email: 'a@b.kr', name: '구름' }]))
  if (signedIn) localStorage.setItem('mukgoorm.trial.session', JSON.stringify('a@b.kr'))
}

test('회원가입하면 홈으로 들어가고, 비밀번호는 어디에도 저장하지 않는다', async () => {
  const user = userEvent.setup()
  open('/signup')
  expect(await screen.findByRole('button', { name: '다음' })).toHaveProperty('disabled', true)
  await user.click(screen.getByLabelText('모두 동의해요'))
  await user.click(screen.getByRole('button', { name: '다음' }))
  await user.type(screen.getByLabelText('이메일'), 'New@Example.com')
  await user.type(screen.getByLabelText('이름'), '새구름')
  await user.type(screen.getByLabelText('비밀번호'), 'secret-pass-123')
  await user.type(screen.getByLabelText('비밀번호 확인'), 'secret-pass-123')
  await user.click(screen.getByRole('button', { name: '가입하기' }))
  await screen.findByRole('heading', { name: '새구름님, 안녕하세요' })
  expect(JSON.stringify({ ...localStorage })).toContain('new@example.com')
  expect(JSON.stringify({ ...localStorage })).not.toContain('secret-pass')
})

test('잘못 입력하면 칸 아래에 이유가 나오고 가입되지 않는다', async () => {
  const user = userEvent.setup()
  open('/signup')
  await user.click(await screen.findByLabelText('모두 동의해요'))
  await user.click(screen.getByRole('button', { name: '다음' }))
  await user.type(screen.getByLabelText('이메일'), 'wrong')
  await user.type(screen.getByLabelText('비밀번호'), 'short')
  await user.type(screen.getByLabelText('비밀번호 확인'), 'other')
  await user.click(screen.getByRole('button', { name: '가입하기' }))
  for (const text of ['이메일 주소 형식을 확인해 주세요.', '이름을 입력해 주세요.', '비밀번호는 12자 이상으로 입력해 주세요.', '비밀번호가 서로 달라요.'])
    expect(screen.getByText(text)).toBeTruthy()
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('이메일')))
  expect(localStorage.length).toBe(0)
})

test('가입하지 않은 이메일로는 로그인할 수 없다', async () => {
  const user = userEvent.setup()
  open('/login')
  await user.type(await screen.findByLabelText('이메일'), 'nobody@b.kr')
  await user.type(screen.getByLabelText('비밀번호'), 'x')
  await user.click(screen.getByRole('button', { name: '로그인' }))
  expect((await screen.findByRole('alert')).textContent).toContain('가입한 계정이 없어요')
})

test('로그인 없이 연 화면은 로그인한 뒤 그 화면으로 돌아간다', async () => {
  seed(false)
  const user = userEvent.setup()
  open('/features/feature-2')
  await user.type(await screen.findByLabelText('이메일'), 'A@b.kr')
  await user.type(screen.getByLabelText('비밀번호'), 'x')
  await user.click(screen.getByRole('button', { name: '로그인' }))
  await screen.findByRole('heading', { name: '기능 2' })
})

test('로그아웃하면 로그인 화면으로 간다', async () => {
  seed()
  const user = userEvent.setup()
  open()
  await user.click(await screen.findByRole('button', { name: '로그아웃' }))
  await screen.findByRole('heading', { name: '로그인' })
  expect(localStorage.getItem('mukgoorm.trial.session')).toBeNull()
})

test('이름을 바꾸고, 탈퇴는 확인한 뒤에만 된다', async () => {
  seed()
  const user = userEvent.setup()
  open('/settings/account')
  const name = await screen.findByLabelText('이름')
  await user.clear(name)
  await user.type(name, '먹구름')
  await user.click(screen.getByRole('button', { name: '저장' }))
  await screen.findByText('이름을 저장했어요.')
  await user.click(screen.getByRole('button', { name: '회원 탈퇴' }))
  await user.click(screen.getByRole('button', { name: '취소' }))
  expect(localStorage.getItem('mukgoorm.trial.accounts')).toContain('먹구름')
  await user.click(screen.getByRole('button', { name: '회원 탈퇴' }))
  await user.click(screen.getByRole('button', { name: '탈퇴하기' }))
  await screen.findByRole('heading', { name: '로그인' })
  expect(localStorage.getItem('mukgoorm.trial.accounts')).toBe('[]')
})

test('화면 설정을 고르면 바로 적용하고 저장한다', async () => {
  seed()
  const user = userEvent.setup()
  open('/settings')
  await user.click(await screen.findByLabelText('다크'))
  await user.click(screen.getByLabelText('오션'))
  expect(document.documentElement.dataset.theme).toBe('dark')
  expect(JSON.parse(localStorage.getItem('mukgoorm.appearance')!)).toEqual({ mode: 'dark', palette: 'blue' })
})

test.each([
  ['정상', async () => healthy(), '서버 정상'],
  ['모델만 죽음', async () => Response.json({ status: 'ok', db: 'ok', model: 'down' }), '일부 기능 점검 중'],
  ['DB 죽음', async () => Response.json({ status: 'down', db: 'down', model: 'ok' }, { status: 503 }), '서버 점검 중'],
  ['JSON이 아닌 응답', async () => new Response('<html>'), '서버 점검 중'],
  ['연결 실패', async () => { throw new TypeError('failed') }, '서버 점검 중'],
])('서버 상태 표시: %s', async (_name, reply, label) => {
  seed()
  vi.stubGlobal('fetch', vi.fn(reply))
  open()
  await screen.findByText(label)
  expect(screen.getByRole('heading', { name: '구름님, 안녕하세요' })).toBeTruthy()
})

test('인터넷이 끊기면 안내를 띄우고 화면은 그대로 둔다', async () => {
  seed()
  open()
  await screen.findByRole('heading', { name: '구름님, 안녕하세요' })
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  window.dispatchEvent(new Event('offline'))
  await screen.findByText(/인터넷이 끊겼어요/)
  expect(screen.getByRole('heading', { name: '구름님, 안녕하세요' })).toBeTruthy()
  online.mockRestore()
})

test.each(['/nowhere', '/error/toString', '/features/none', '/settings/none'])('없는 주소 %s', async (path) => {
  seed()
  open(path)
  await screen.findByRole('heading', { name: '페이지를 찾을 수 없어요' })
})

test('저장소 값이 깨져 있어도 로그인 화면이 뜬다', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  localStorage.setItem('mukgoorm.trial.accounts', '{broken')
  localStorage.setItem('mukgoorm.trial.session', '[1]')
  open()
  await screen.findByRole('heading', { name: '로그인' })
})
