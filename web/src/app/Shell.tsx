import { SignOut, WifiSlash } from '@phosphor-icons/react'
import { useEffect, useRef } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { BrandMark } from '../components/BrandMark'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { useNotice } from '../components/noticeContext'
import { useAuth } from '../features/auth/authContext'
import { useChat } from '../features/chat/useChat'
import { useOnline } from '../features/connection/useOnline'
import { STATUS_LABEL, useServerStatus } from '../features/connection/useServerStatus'
import { errorMessage } from '../lib/api'
import { NAV } from './navigation'

/** 로그인한 뒤의 공통 틀. 넓은 화면은 왼쪽 메뉴, 좁은 화면은 아래쪽 메뉴. */
export function Shell() {
  const { user, logout } = useAuth()
  const notice = useNotice()
  const online = useOnline()
  const status = useServerStatus()
  const chat = useChat()
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)

  // 화면을 옮기면 맨 위부터 보이고(대화창은 스스로 마지막 말로 간다), 키보드·화면 낭독기도 새 본문에서 시작한다
  const previous = useRef(pathname)
  useEffect(() => {
    if (previous.current === pathname) return
    previous.current = pathname
    if (pathname !== '/') window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [pathname])

  const name = user?.name ?? ''
  return (
    <div className="shell">
      <aside className="sidebar">
        <BrandMark />
        <nav className="nav" aria-label="주요 화면">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} className="nav-item">
              <Icon size={24} weight="bold" aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          {/* 평소에는 비워 두고, 알릴 일이 있을 때만 보여 준다 */}
          {status !== 'ok' && status !== 'checking' && (
            <p className={`server-status is-${status}`}><i aria-hidden="true" />{STATUS_LABEL[status]}</p>
          )}
          <div className="me">
            <NavLink to="/settings/account" className="me-link" aria-label={`${name} 계정 설정`}>
              <span className="avatar" aria-hidden="true">{name.slice(0, 1)}</span>
              <span className="me-name">{name}</span>
            </NavLink>
            <button type="button" className="me-logout" aria-label="로그아웃" title="로그아웃"
              onClick={() => void logout().catch((error: unknown) => notice(errorMessage(error), 'warn'))}>
              <SignOut size={20} weight="bold" />
            </button>
          </div>
        </div>
      </aside>
      <main ref={main} className="main" tabIndex={-1}>
        {!online && (
          <p className="offline-bar" role="status">
            <WifiSlash size={20} weight="bold" aria-hidden="true" />
            인터넷이 끊겼어요. 서버가 필요 없는 기능은 계속 쓸 수 있어요.
          </p>
        )}
        <ErrorBoundary key={pathname} inline><Outlet context={chat} /></ErrorBoundary>
      </main>
    </div>
  )
}
