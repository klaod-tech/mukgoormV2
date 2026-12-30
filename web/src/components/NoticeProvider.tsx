import { CheckCircle, WarningCircle, X } from '@phosphor-icons/react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { NoticeContext, type Tone } from './noticeContext'

const NOTICE_MS = 6000

export function NoticeProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<{ text: string; tone: Tone } | null>(null)
  const show = useCallback((text: string, tone: Tone = 'ok') => setNotice({ text, tone }), [])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice])
  const Mark = notice?.tone === 'warn' ? WarningCircle : CheckCircle
  return (
    <NoticeContext value={show}>
      {children}
      <div className="notice-slot" role="status">
        {notice && (
          <div className={`notice is-${notice.tone}`}>
            <Mark size={20} weight="fill" aria-hidden="true" />
            <span>{notice.text}</span>
            <button type="button" aria-label="안내 닫기" onClick={() => setNotice(null)}>
              <X size={16} weight="bold" />
            </button>
          </div>
        )}
      </div>
    </NoticeContext>
  )
}
