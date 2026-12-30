import { createContext, useContext } from 'react'
import type { AuthApi, User } from './authApi'

export type AuthState = Omit<AuthApi, 'current'> & {
  /** 로그인 여부를 아직 확인 중이면 undefined */
  user: User | null | undefined
  /** 서버에 연결하지 못해 로그인 상태를 확인하지 못했다 */
  unreachable: boolean
}
export const AuthContext = createContext<AuthState | null>(null)

export function useAuth() {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('AuthProvider 안에서만 쓸 수 있습니다')
  return auth
}
