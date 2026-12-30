import { useEffect, useState } from 'react'
import { API_CONFIGURED, apiRequest } from '../../lib/api'

export type ServerStatus = 'unset' | 'checking' | 'ok' | 'slow' | 'partial' | 'down'

export const STATUS_LABEL: Record<ServerStatus, string> = {
  unset: '서버 연결 전',
  checking: '서버 확인 중',
  ok: '서버 정상',
  slow: '서버 느림',
  partial: '일부 기능 점검 중',
  down: '서버 점검 중',
}

const SLOW_MS = 1500
const INTERVAL_MS = 60_000

type Health = { status: 'ok' | 'down'; db: 'ok' | 'down'; model: 'ok' | 'down' }

export async function checkServer(): Promise<ServerStatus> {
  const started = performance.now()
  try {
    const health = await apiRequest<Health>('/health', { timeoutMs: 5000 })
    if (health.status !== 'ok') return 'down'
    if (health.model !== 'ok') return 'partial'
    return performance.now() - started > SLOW_MS ? 'slow' : 'ok'
  } catch {
    return 'down'
  }
}

/** 1분마다, 그리고 화면으로 돌아올 때 서버 상태를 본다. 가려진 탭에서는 확인하지 않는다. */
export function useServerStatus(): ServerStatus {
  const [status, setStatus] = useState<ServerStatus>(API_CONFIGURED ? 'checking' : 'unset')
  useEffect(() => {
    if (!API_CONFIGURED) return
    let stopped = false
    const check = async () => {
      if (document.hidden) return
      const next = await checkServer()
      if (!stopped) setStatus(next)
    }
    void check()
    const timer = setInterval(() => void check(), INTERVAL_MS)
    const onVisible = () => void check()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])
  return status
}
