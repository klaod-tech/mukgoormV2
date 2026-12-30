import { ApiError } from '../../lib/api'
import { readStored, writeStored } from '../../lib/storage'

export type User = { email: string; name: string }

/** 화면은 이 모양만 안다. 백엔드 인증이 생기면 같은 모양의 구현을 만들어 아래 `authApi`만 바꾼다. */
export type AuthApi = {
  current: () => Promise<User | null>
  login: (email: string, password: string) => Promise<User>
  signup: (input: User & { password: string }) => Promise<User>
  rename: (name: string) => Promise<User>
  logout: () => Promise<void>
  withdraw: () => Promise<void>
}

const ACCOUNTS = 'trial.accounts'
const SESSION = 'trial.session'

const isUser = (v: unknown): v is User =>
  typeof (v as User | null)?.email === 'string' && typeof (v as User).name === 'string'
const isUsers = (v: unknown): v is User[] => Array.isArray(v) && v.every(isUser)
const isText = (v: unknown): v is string => typeof v === 'string'

const normalize = (email: string) => email.trim().toLowerCase()
const accounts = () => readStored(ACCOUNTS, [], isUsers)

function save(key: string, value: unknown) {
  if (!writeStored(key, value)) throw new ApiError('이 브라우저에 저장하지 못했어요. 저장 공간과 권한을 확인해 주세요.', null)
}
function signedIn(): User {
  const email = readStored(SESSION, '', isText)
  const user = accounts().find((a) => a.email === email)
  if (!user) throw new ApiError('로그인이 필요해요. 다시 로그인해 주세요.', 401)
  return user
}

/**
 * 체험용: 이메일과 이름만 이 브라우저에 저장한다. 실제 인증이 아니다.
 * 비밀번호는 저장하지도, 맞는지 확인하지도 않는다. 화면에도 그렇게 알린다 (TrialNote).
 */
const trialAuth: AuthApi = {
  async current() {
    const email = readStored(SESSION, '', isText)
    return accounts().find((a) => a.email === email) ?? null
  },
  async login(email) {
    const user = accounts().find((a) => a.email === normalize(email))
    if (!user) throw new ApiError('이 브라우저에 가입한 계정이 없어요. 회원가입을 먼저 해 주세요.', 401)
    save(SESSION, user.email)
    return user
  },
  async signup({ email, name }) {
    const user = { email: normalize(email), name: name.trim() }
    const list = accounts()
    if (list.some((a) => a.email === user.email)) throw new ApiError('이미 가입한 이메일이에요. 로그인해 주세요.', 409)
    save(ACCOUNTS, [...list, user])
    save(SESSION, user.email)
    return user
  },
  async rename(name) {
    const user = { ...signedIn(), name: name.trim() }
    save(ACCOUNTS, accounts().map((a) => (a.email === user.email ? user : a)))
    return user
  },
  async logout() {
    save(SESSION, null)
  },
  async withdraw() {
    const { email } = signedIn()
    save(ACCOUNTS, accounts().filter((a) => a.email !== email))
    save(SESSION, null)
  },
}

export const authApi: AuthApi = trialAuth
