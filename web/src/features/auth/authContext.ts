import { createContext, useContext } from 'react'
import type { AuthApi, User } from './authApi'

export type AuthState = Omit<AuthApi, 'current'> & {
  /** 로그인 여부를 아직 확인 중이면 undefined */
  user: User | null | undefined
}
export const AuthContext = createContext<AuthState | null>(null)

export function useAuth() {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('AuthProvider 안에서만 쓸 수 있습니다')
  return auth
}
