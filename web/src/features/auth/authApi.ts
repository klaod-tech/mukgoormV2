import { API_CONFIGURED, ApiError, apiRequest } from '../../lib/api'
import { trialAuth } from './trialAuth'

export type User = { email: string; name: string }

/** 화면은 이 모양만 안다. */
export type AuthApi = {
  current: () => Promise<User | null>
  login: (email: string, password: string) => Promise<User>
  signup: (input: User & { password: string }) => Promise<User>
  rename: (name: string) => Promise<User>
  logout: () => Promise<void>
  withdraw: () => Promise<void>
}

/** 실제 인증 (ADR 0007). 로그인 상태는 서버가 준 HttpOnly 쿠키에 있어 여기서는 보관할 것이 없다. */
const serverAuth: AuthApi = {
  async current() {
    try {
      return await apiRequest<User>('/api/v1/me')
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null
      throw error
    }
  },
  login: (email, password) => apiRequest('/api/v1/auth/login', { method: 'POST', body: { email, password } }),
  signup: ({ email, name, password }) => apiRequest('/api/v1/auth/signup', { method: 'POST', body: { email, name, password } }),
  rename: (name) => apiRequest('/api/v1/me', { method: 'PATCH', body: { name } }),
  logout: () => apiRequest('/api/v1/auth/logout', { method: 'POST' }),
  withdraw: () => apiRequest('/api/v1/me', { method: 'DELETE' }),
}

/** API 주소가 없는 배포본은 체험용으로 동작하고, 화면에도 그렇게 알린다 (TrialNote). */
export const IS_TRIAL = !API_CONFIGURED
export const authApi: AuthApi = IS_TRIAL ? trialAuth : serverAuth
