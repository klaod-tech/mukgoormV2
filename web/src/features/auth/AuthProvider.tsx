import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ApiError } from '../../lib/api'
import { authApi, type User } from './authApi'
import { AuthContext, type AuthState } from './authContext'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [unreachable, setUnreachable] = useState(false)

  useEffect(() => {
    let stopped = false
    authApi
      .current()
      .catch((error: unknown) => {
        console.error('[auth] 로그인 상태 확인 실패', error)
        if (!stopped) setUnreachable(true)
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
      setUnreachable(false)
      return next
    }
    // 쓰는 도중에 로그인이 끝났으면(만료, 다른 곳에서 탈퇴) 로그인 화면으로 보낸다
    const signedIn = async <T,>(action: Promise<T>) => {
      try {
        return await action
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) setUser(null)
        throw error
      }
    }
    return {
      user,
      unreachable,
      login: async (email, password) => keep(await authApi.login(email, password)),
      signup: async (input) => keep(await authApi.signup(input)),
      rename: async (name) => keep(await signedIn(authApi.rename(name))),
      logout: async () => {
        await authApi.logout()
        setUser(null)
      },
      withdraw: async () => {
        await signedIn(authApi.withdraw())
        setUser(null)
      },
    }
  }, [user, unreachable])

  return <AuthContext value={value}>{children}</AuthContext>
}
