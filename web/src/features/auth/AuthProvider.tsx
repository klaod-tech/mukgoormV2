import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ApiError } from '../../lib/api'
import { clearSchedules } from '../schedule/scheduleStore'
import { authApi, IS_TRIAL, type User } from './authApi'
import { AuthContext, type AuthState } from './authContext'

/** 다른 곳에서 로그인해 끊겼는지 확인하는 간격 */
const CHECK_MS = 30_000

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [reason, setReason] = useState<AuthState['reason']>(null)

  useEffect(() => {
    let stopped = false
    authApi
      .current()
      .catch((error: unknown) => {
        console.error('[auth] 로그인 상태 확인 실패', error)
        if (!stopped) setReason('unreachable')
        return null
      })
      .then((found) => {
        if (!stopped) setUser(found)
      })
    return () => {
      stopped = true
    }
  }, [])

  // 로그인해 있는 동안 30초마다, 그리고 화면으로 돌아올 때 확인한다. 연결 실패로는 로그아웃시키지 않는다
  const email = user?.email
  useEffect(() => {
    if (!email || IS_TRIAL) return
    let stopped = false
    const check = async () => {
      if (document.hidden) return
      const found = await authApi.current().catch(() => undefined)
      if (stopped || found !== null) return
      setReason('ended')
      setUser(null)
    }
    const timer = setInterval(() => void check(), CHECK_MS)
    const onVisible = () => void check()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [email])

  const value = useMemo<AuthState>(() => {
    const keep = (next: User) => {
      setUser(next)
      setReason(null)
      return next
    }
    // 쓰는 도중에 로그인이 끝났으면(만료, 다른 곳에서 탈퇴) 로그인 화면으로 보낸다
    const signedIn = async <T,>(action: Promise<T>) => {
      try {
        return await action
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          setReason('ended')
          setUser(null)
        }
        throw error
      }
    }
    return {
      user,
      reason,
      login: async (email, password) => keep(await authApi.login(email, password)),
      signup: async (input) => keep(await authApi.signup(input)),
      rename: async (name) => keep(await signedIn(authApi.rename(name))),
      logout: async () => {
        await authApi.logout()
        setReason(null)
        setUser(null)
      },
      withdraw: async () => {
        await signedIn(authApi.withdraw())
        if (user) clearSchedules(user.email)
        setUser(null)
      },
    }
  }, [user, reason])

  return <AuthContext value={value}>{children}</AuthContext>
}
