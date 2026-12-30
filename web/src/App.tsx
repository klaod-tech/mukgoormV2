import { Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router'
import { Shell } from './app/Shell'
import { ErrorBoundary } from './components/ErrorBoundary'
import { ErrorPage } from './components/ErrorPage'
import { ERROR_PAGES, type ErrorKind } from './components/errorPages'
import { NoticeProvider } from './components/NoticeProvider'
import { AuthProvider } from './features/auth/AuthProvider'
import { useAuth } from './features/auth/authContext'
import { ChatPage } from './pages/ChatPage'
import { FeaturePage } from './pages/FeaturePage'
import { FeaturesPage } from './pages/FeaturesPage'
import { ForgotPasswordPage } from './pages/ForgotPasswordPage'
import { LoginPage } from './pages/LoginPage'
import { SchedulePage } from './pages/SchedulePage'
import { SettingsPage } from './pages/SettingsPage'
import { SignupPage } from './pages/SignupPage'

export function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <NoticeProvider>
          <Routes>
            <Route element={<GuestOnly />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            </Route>
            <Route element={<MembersOnly />}>
              <Route element={<Shell />}>
                <Route path="/" element={<ChatPage />} />
                <Route path="/features" element={<FeaturesPage />} />
                <Route path="/features/schedule" element={<SchedulePage />} />
                <Route path="/features/:id" element={<FeaturePage />} />
                <Route path="/settings" element={<Navigate to="/settings/appearance" replace />} />
                <Route path="/settings/:section" element={<SettingsPage />} />
              </Route>
            </Route>
            <Route path="/error/:kind" element={<ErrorPreview />} />
            <Route path="*" element={<ErrorPage kind="not_found" />} />
          </Routes>
        </NoticeProvider>
      </AuthProvider>
    </ErrorBoundary>
  )
}

const Loading = () => <p className="loading" role="status">불러오는 중이에요…</p>

/** 화면만 가린다. 실제 권한은 서버가 막아야 한다. */
function MembersOnly() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  if (user === undefined) return <Loading />
  return user ? <Outlet /> : <Navigate to="/login" replace state={{ from: pathname }} />
}

function GuestOnly() {
  const { user } = useAuth()
  const from: unknown = (useLocation().state as { from?: unknown } | null)?.from
  if (user === undefined) return <Loading />
  return user ? <Navigate to={typeof from === 'string' ? from : '/'} replace /> : <Outlet />
}

/** 오류 화면 미리보기: /error/request, /error/server, /error/offline, /error/app */
function ErrorPreview() {
  const { kind = '' } = useParams()
  return <ErrorPage kind={Object.hasOwn(ERROR_PAGES, kind) ? (kind as ErrorKind) : 'not_found'} />
}
