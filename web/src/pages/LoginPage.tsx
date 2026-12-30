import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { focusFirstError, Field } from '../components/Field'
import { AuthLayout, TrialNote } from '../features/auth/AuthLayout'
import { IS_TRIAL } from '../features/auth/authApi'
import { useAuth } from '../features/auth/authContext'
import { DEV_EMAIL } from '../features/auth/trialAuth'
import { emailError } from '../features/auth/validation'
import { ApiError, errorMessage } from '../lib/api'

/**
 * 짧은 아이디 admin을 개발용 계정으로 바꾼다. 로컬 개발(infra/dev-account.sql)과 체험용 배포본에서만 된다.
 * API 주소가 있는 배포본(실제 로그인)에서는 동작하지 않는다.
 */
const accountEmail = (typed: string) => ((import.meta.env.DEV || IS_TRIAL) && typed.trim() === 'admin' ? DEV_EMAIL : typed)

/** 로그인에 성공하면 App의 GuestOnly가 원래 가려던 화면으로 보낸다. */
export function LoginPage() {
  const { login } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState({ email: '', password: '' })
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const account = accountEmail(email)
    const next = { email: emailError(account), password: password ? '' : '비밀번호를 입력해 주세요.' }
    setErrors(next)
    setFailure('')
    if (next.email || next.password) return focusFirstError(event.currentTarget)
    setBusy(true)
    try {
      await login(account, password)
    } catch (error) {
      // "다시 로그인 해주세요"일 때는 비밀번호가 맞은 것이라 남겨 둔다. 버튼만 다시 누르면 된다
      if (!(error instanceof ApiError && error.code === 'ALREADY_LOGGED_IN')) setPassword('')
      setFailure(errorMessage(error))
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="로그인" lead="가입한 이메일과 비밀번호로 로그인해요." failure={failure}>
      <form noValidate onSubmit={(event) => void submit(event)}>
        <Field label="이메일" name="email" type="email" autoComplete="username" maxLength={254} value={email} error={errors.email} onValue={setEmail} />
        <Field label="비밀번호" name="password" type="password" autoComplete="current-password" maxLength={72} value={password} error={errors.password} onValue={setPassword} />
        {failure && <p role="alert" className="form-error">{failure}</p>}
        <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>{busy ? '로그인하는 중…' : '로그인'}</button>
      </form>
      <nav className="cover-links" aria-label="계정 도움말">
        <Link to="/forgot-password">비밀번호 찾기</Link>
        <Link to="/signup">회원가입</Link>
      </nav>
      <TrialNote />
    </AuthLayout>
  )
}
