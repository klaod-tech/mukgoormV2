import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { authApi, type User } from './authApi'
import { AuthContext, type AuthState } from './authContext'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined)

  useEffect(() => {
    let stopped = false
    authApi
      .current()
      .catch((error: unknown) => {
        console.error('[auth] 로그인 상태 확인 실패', error)
        return null
      })
      .then((found) => {
        if (!stopped) setUser(found)
      })
    return () => {
      stopped = true
    }
  }, [])

  const value = useMemo<AuthState>(() => {
    const keep = (next: User) => {
      setUser(next)
      return next
    }
    return {
      user,
      login: async (email, password) => keep(await authApi.login(email, password)),
      signup: async (input) => keep(await authApi.signup(input)),
      rename: async (name) => keep(await authApi.rename(name)),
      logout: async () => {
        await authApi.logout()
        setUser(null)
      },
      withdraw: async () => {
        await authApi.withdraw()
        setUser(null)
      },
    }
  }, [user])

  return <AuthContext value={value}>{children}</AuthContext>
}
