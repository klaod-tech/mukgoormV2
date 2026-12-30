import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, expect, test, vi } from 'vitest'
import { App } from './App'
import { dateKey } from './features/schedule/dates'
import { loadSchedules, saveSchedule } from './features/schedule/scheduleStore'

const healthy = () => Response.json({ status: 'ok', db: 'ok', model: 'ok' })
const fail = (status: number, code: string) => Response.json({ error: { code, message: 'x' } }, { status })

/** 계약(contracts/openapi.yaml)대로 답하는 가짜 서버 */
let server: { accounts: { email: string; name: string; password: string }[]; session: string | null; elsewhere: boolean; health: () => Promise<Response> }
beforeEach(() => {
  server = { accounts: [], session: null, elsewhere: false, health: async () => healthy() }
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const body = init.body ? JSON.parse(init.body as string) : {}
    const mine = server.accounts.find((a) => a.email === server.session)
    const reply = ({ email, name }: { email: string; name: string }, status = 200) => Response.json({ email, name }, { status })
    switch (`${init.method} ${url}`) {
      case 'GET /health':
        return server.health()
      case 'POST /api/v1/auth/signup': {
        if (server.accounts.some((a) => a.email === body.email)) return fail(409, 'EMAIL_TAKEN')
        server.accounts.push(body)
        server.session = body.email
        return reply(body, 201)
      }
      case 'POST /api/v1/auth/login': {
        const found = server.accounts.find((a) => a.email === body.email && a.password === body.password)
        if (!found) return fail(401, 'INVALID_CREDENTIALS')
        if (server.elsewhere) {
          server.elsewhere = false
          return fail(409, 'ALREADY_LOGGED_IN')
        }
        server.session = found.email
        return reply(found)
      }
      case 'POST /api/v1/auth/refresh':
        return fail(401, 'UNAUTHORIZED')
      case 'POST /api/v1/auth/logout':
        server.session = null
        return new Response(null, { status: 204 })
    }
    if (url !== '/api/v1/me') throw new Error(`계약에 없는 요청: ${init.method} ${url}`)
    if (!mine) return fail(401, 'UNAUTHORIZED')
    if (init.method === 'PATCH') mine.name = body.name
    if (init.method !== 'DELETE') return reply(mine)
    server.accounts = server.accounts.filter((a) => a !== mine)
    return new Response(null, { status: 204 })
  }))
})

const open = (path = '/') => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
const seed = (signedIn = true) => {
  server.accounts = [{ email: 'a@b.kr', name: '구름', password: 'right-password' }]
  if (signedIn) server.session = 'a@b.kr'
}

test('회원가입하면 홈으로 들어가고, 브라우저에는 계정 정보를 남기지 않는다', async () => {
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
  expect(server.accounts).toEqual([{ email: 'New@Example.com', name: '새구름', password: 'secret-pass-123' }])
  expect(localStorage.length).toBe(0)
  expect(screen.queryByText(/체험용/)).toBeNull()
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
  expect(server.accounts).toEqual([])
})

test('비밀번호가 틀리면 로그인할 수 없다', async () => {
  seed(false)
  const user = userEvent.setup()
  open('/login')
  await user.type(await screen.findByLabelText('이메일'), 'a@b.kr')
  await user.type(screen.getByLabelText('비밀번호'), 'x')
  await user.click(screen.getByRole('button', { name: '로그인' }))
  expect((await screen.findByRole('alert')).textContent).toContain('이메일이나 비밀번호가 맞지 않아요')
})

test('로그인 없이 연 화면은 로그인한 뒤 그 화면으로 돌아간다', async () => {
  seed(false)
  const user = userEvent.setup()
  open('/features/feature-2')
  await user.type(await screen.findByLabelText('이메일'), 'a@b.kr')
  await user.type(screen.getByLabelText('비밀번호'), 'right-password')
  await user.click(screen.getByRole('button', { name: '로그인' }))
  await screen.findByRole('heading', { name: '기능 2' })
})

test('대화로 기능을 찾아 열고, 돌아와도 대화가 남아 있다', async () => {
  seed()
  const user = userEvent.setup()
  open()
  const input = await screen.findByLabelText('메시지')
  await user.type(input, '   {Enter}')
  expect(screen.getByRole('log').textContent).toBe('')
  await user.type(input, '기능2 열어줘{Enter}')
  expect(screen.getByRole('button', { name: '보내기' })).toHaveProperty('disabled', true)
  await user.click(await screen.findByRole('link', { name: '기능 2' }))
  await screen.findByRole('heading', { name: '기능 2' })
  await user.click(screen.getByRole('link', { name: '대화' }))
  expect((await screen.findByRole('log')).textContent).toContain('기능2 열어줘')
  await user.click(screen.getByRole('button', { name: '새 대화' }))
  expect(screen.getByRole('log').textContent).toBe('')
})

test('답변을 기다리다 새 대화를 시작하면 늦은 답변은 버린다', async () => {
  seed()
  const user = userEvent.setup()
  open()
  await user.click(await screen.findByRole('button', { name: '어떤 기능이 있어?' }))
  await user.click(screen.getByRole('button', { name: '새 대화' }))
  await new Promise((done) => setTimeout(done, 600))
  expect(screen.getByRole('log').textContent).toBe('')
})

test('한글을 조합하는 중의 Enter와 Shift+Enter로는 보내지 않는다', async () => {
  seed()
  const user = userEvent.setup()
  open()
  const input = await screen.findByLabelText('메시지')
  await user.type(input, '안녕')
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
  await user.type(input, '{Shift>}{Enter}{/Shift}')
  expect(screen.getByRole('log').textContent).toBe('')
  expect(input).toHaveProperty('value', '안녕\n')
})

test('일정을 더하고, 고치고, 지운다', async () => {
  seed()
  const user = userEvent.setup()
  open('/features/schedule')
  await user.click(await screen.findByRole('button', { name: '일정 추가' }))
  await user.click(screen.getByRole('button', { name: '저장' }))
  expect(screen.getByText('제목을 입력해 주세요.')).toBeTruthy()
  await user.type(screen.getByLabelText('제목'), '팀 회의')
  fireEvent.change(screen.getByLabelText('시작'), { target: { value: '15:00' } })
  fireEvent.change(screen.getByLabelText('끝 (선택)'), { target: { value: '14:00' } })
  await user.click(screen.getByRole('button', { name: '저장' }))
  expect(screen.getByText('끝나는 시각은 시작보다 늦어야 해요.')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('끝 (선택)'), { target: { value: '16:00' } })
  await user.click(screen.getByRole('button', { name: '저장' }))
  expect(screen.getByRole('button', { name: /일정 1개/ })).toBeTruthy()

  await user.click(screen.getByRole('button', { name: /15:00 ~ 16:00 ?팀 회의/ }))
  await user.click(screen.getByRole('switch', { name: '하루 종일' }))
  await user.click(screen.getByRole('button', { name: '저장' }))
  await user.click(screen.getByRole('button', { name: /하루 종일 ?팀 회의/ }))
  await user.click(screen.getByRole('button', { name: '삭제' }))
  await user.click(screen.getByRole('button', { name: '지우기' }))
  expect(screen.getByText('이날은 일정이 없어요.')).toBeTruthy()
})

test('일정은 계정마다 따로 보이고, 탈퇴하면 지워진다', async () => {
  seed()
  const mine = { id: '1', title: '내 약속', date: dateKey(new Date()), start: null, end: null, memo: '' }
  saveSchedule('a@b.kr', mine)
  saveSchedule('other@b.kr', { ...mine, title: '남의 약속' })
  const user = userEvent.setup()
  open('/features/schedule')
  await screen.findByRole('button', { name: /하루 종일 ?내 약속/ })
  expect(screen.queryByText('남의 약속')).toBeNull()
  await user.click(screen.getByRole('link', { name: '구름 계정 설정' }))
  await user.click(await screen.findByRole('button', { name: '회원 탈퇴' }))
  await user.click(screen.getByRole('button', { name: '탈퇴하기' }))
  await screen.findByRole('heading', { name: '로그인' })
  expect(loadSchedules('a@b.kr')).toEqual([])
  expect(loadSchedules('other@b.kr')).toHaveLength(1)
})

test('메뉴의 기능 화면에서도 기능을 연다', async () => {
  seed()
  const user = userEvent.setup()
  open()
  await user.click(await screen.findByRole('link', { name: '기능' }))
  await user.click(await screen.findByRole('link', { name: /기능 3/ }))
  await screen.findByRole('heading', { name: '기능 3' })
})

test('이미 로그인된 아이디면 안내하고, 다시 누르면 들어간다', async () => {
  seed(false)
  server.elsewhere = true
  const user = userEvent.setup()
  open('/login')
  await user.type(await screen.findByLabelText('이메일'), 'a@b.kr')
  await user.type(screen.getByLabelText('비밀번호'), 'right-password')
  await user.click(screen.getByRole('button', { name: '로그인' }))
  expect((await screen.findByRole('alert')).textContent).toBe('이미 로그인된 아이디입니다. 다시 로그인 해주세요')
  await user.click(screen.getByRole('button', { name: '로그인' }))
  await screen.findByRole('heading', { name: '구름님, 안녕하세요' })
})

test('다른 곳에서 로그인하면 이쪽은 로그아웃되고 이유를 알린다', async () => {
  seed()
  const listen = vi.spyOn(document, 'addEventListener')
  open()
  await screen.findByRole('heading', { name: '구름님, 안녕하세요' })
  // 화면이 뜬 직후에는 아직 신호를 듣지 않을 수 있다. 듣기 시작한 뒤에 보낸다
  await waitFor(() => expect(listen).toHaveBeenCalledWith('visibilitychange', expect.any(Function)))
  listen.mockRestore()
  server.session = null
  document.dispatchEvent(new Event('visibilitychange'))
  await screen.findByRole('heading', { name: '로그인' })
  expect(screen.getByText(/다른 곳에서 로그인했거나/)).toBeTruthy()
  // 다시 로그인하다 실패하면 그 이유만 보인다
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('이메일'), 'a@b.kr')
  await user.type(screen.getByLabelText('비밀번호'), 'wrong')
  await user.click(screen.getByRole('button', { name: '로그인' }))
  await screen.findByRole('alert')
  expect(screen.queryByText(/다른 곳에서 로그인했거나/)).toBeNull()
})

test('로컬 개발에서는 admin으로 개발용 계정에 로그인한다', async () => {
  server.accounts = [{ email: 'admin@dev.local', name: '개발자', password: '1234' }]
  const user = userEvent.setup()
  open('/login')
  await user.type(await screen.findByLabelText('이메일'), 'admin')
  await user.type(screen.getByLabelText('비밀번호'), '1234')
  await user.click(screen.getByRole('button', { name: '로그인' }))
  await screen.findByRole('heading', { name: '개발자님, 안녕하세요' })
})

test('로그아웃하면 로그인 화면으로 간다', async () => {
  seed()
  const user = userEvent.setup()
  open()
  await user.click(await screen.findByRole('button', { name: '로그아웃' }))
  await screen.findByRole('heading', { name: '로그인' })
  expect(server.session).toBeNull()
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
  expect(server.accounts[0]?.name).toBe('먹구름')
  await user.click(screen.getByRole('button', { name: '회원 탈퇴' }))
  await user.click(screen.getByRole('button', { name: '탈퇴하기' }))
  await screen.findByRole('heading', { name: '로그인' })
  expect(server.accounts).toEqual([])
})

test('쓰는 도중에 로그인이 끝나면 로그인 화면으로 보낸다', async () => {
  seed()
  const user = userEvent.setup()
  open('/settings/account')
  await user.type(await screen.findByLabelText('이름'), '2')
  server.session = null
  await user.click(screen.getByRole('button', { name: '저장' }))
  await screen.findByRole('heading', { name: '로그인' })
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
  ['모델만 죽음', async () => Response.json({ status: 'ok', db: 'ok', model: 'down' }), '일부 기능 점검 중'],
  ['DB 죽음', async () => Response.json({ status: 'down', db: 'down', model: 'ok' }, { status: 503 }), '서버 점검 중'],
  ['JSON이 아닌 응답', async () => new Response('<html>'), '서버 점검 중'],
  ['연결 실패', async () => { throw new TypeError('failed') }, '서버 점검 중'],
])('서버 상태 표시: %s', async (_name, reply, label) => {
  seed()
  server.health = reply
  open()
  await screen.findByText(label)
  expect(screen.getByRole('heading', { name: '구름님, 안녕하세요' })).toBeTruthy()
})

test('서버가 정상이면 상태 문구를 띄우지 않는다', async () => {
  seed()
  server.health = vi.fn(async () => healthy())
  open()
  await screen.findByRole('heading', { name: '구름님, 안녕하세요' })
  await waitFor(() => expect(server.health).toHaveBeenCalled())
  await new Promise((done) => setTimeout(done, 50))
  expect(screen.queryByText(/^서버 /)).toBeNull()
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

test('서버에 연결하지 못해도 로그인 화면이 뜬다', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('failed') }))
  open()
  await screen.findByRole('heading', { name: '로그인' })
  expect(screen.getByText(/서버에 연결하지 못해 로그인 상태를/)).toBeTruthy()
})
