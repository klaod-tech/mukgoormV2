import { createContext, useContext } from 'react'
import type { AuthApi, User } from './authApi'

export type AuthState = Omit<AuthApi, 'current'> & {
  /** 로그인 여부를 아직 확인 중이면 undefined */
  user: User | null | undefined
  /** 로그인 화면이 뜬 까닭. unreachable = 서버에 연결 못 함, ended = 다른 곳에서 로그인했거나 만료됨 */
  reason: 'unreachable' | 'ended' | null
}
export const AuthContext = createContext<AuthState | null>(null)

export function useAuth() {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('AuthProvider 안에서만 쓸 수 있습니다')
  return auth
}
