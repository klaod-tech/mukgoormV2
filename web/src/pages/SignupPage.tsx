import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { focusFirstError, Field } from '../components/Field'
import { AuthLayout, TrialNote } from '../features/auth/AuthLayout'
import { useAuth } from '../features/auth/authContext'
import { emailError, nameError, newPasswordError, PASSWORD_MIN, repeatError } from '../features/auth/validation'
import { errorMessage } from '../lib/api'

/** 문구는 초안이다. 실제로 가입을 받기 전에 약관과 개인정보 안내 전문을 준비한다. */
const CONSENTS = [
  { id: 'age', title: '만 14세 이상이에요', detail: '' },
  { id: 'terms', title: '서비스 이용약관에 동의해요', detail: '약관 전문은 준비 중이에요.' },
  { id: 'privacy', title: '회원가입 정보 수집·이용에 동의해요', detail: '이메일과 이름을 로그인과 계정 관리에 써요. 전문은 준비 중이에요.' },
] as const

export function SignupPage() {
  const { signup } = useAuth()
  const [step, setStep] = useState<1 | 2>(1)
  const [agreed, setAgreed] = useState<string[]>([])
  const [form, setForm] = useState({ email: '', name: '', password: '', repeat: '' })
  const [errors, setErrors] = useState({ email: '', name: '', password: '', repeat: '' })
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const all = agreed.length === CONSENTS.length
  const set = (key: keyof typeof form) => (value: string) => setForm((old) => ({ ...old, [key]: value }))

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = {
      email: emailError(form.email),
      name: nameError(form.name),
      password: newPasswordError(form.password),
      repeat: repeatError(form.repeat, form.password),
    }
    setErrors(next)
    setFailure('')
    if (Object.values(next).some(Boolean)) return focusFirstError(event.currentTarget)
    setBusy(true)
    try {
      await signup(form)
    } catch (error) {
      setFailure(errorMessage(error))
      setBusy(false)
    }
  }

  if (step === 1) {
    return (
      <AuthLayout title="회원가입 · 1/2 약관 동의" lead="아래 필수 항목에 모두 동의해 주세요.">
        <form onSubmit={(event) => { event.preventDefault(); if (all) setStep(2) }}>
          <label className="consent consent-all">
            <input type="checkbox" checked={all} onChange={() => setAgreed(all ? [] : CONSENTS.map((c) => c.id))} />
            <span>모두 동의해요</span>
          </label>
          {CONSENTS.map(({ id, title, detail }) => (
            <label className="consent" key={id}>
              <input
                type="checkbox"
                checked={agreed.includes(id)}
                onChange={() => setAgreed((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id]))}
              />
              <span>{title} <em>필수</em>{detail && <small>{detail}</small>}</span>
            </label>
          ))}
          <button type="submit" className="btn btn-primary btn-lg" disabled={!all}>다음</button>
        </form>
        <nav className="cover-links"><Link to="/login">로그인으로 돌아가기</Link></nav>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="회원가입 · 2/2 계정 정보" lead="로그인에 쓸 정보를 입력해 주세요.">
      <form noValidate onSubmit={(event) => void submit(event)}>
        <Field label="이메일" name="email" type="email" autoComplete="username" maxLength={254} value={form.email} error={errors.email} onValue={set('email')} />
        <Field label="이름" name="name" autoComplete="name" maxLength={30} value={form.name} error={errors.name} onValue={set('name')} />
        <Field label="비밀번호" name="password" type="password" autoComplete="new-password" maxLength={72} hint={`${PASSWORD_MIN}자 이상`} value={form.password} error={errors.password} onValue={set('password')} />
        <Field label="비밀번호 확인" name="repeat" type="password" autoComplete="new-password" maxLength={72} value={form.repeat} error={errors.repeat} onValue={set('repeat')} />
        {failure && <p role="alert" className="form-error">{failure}</p>}
        <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>{busy ? '가입하는 중…' : '가입하기'}</button>
      </form>
      <div className="cover-links"><button type="button" onClick={() => setStep(1)}>이전</button></div>
      <TrialNote />
    </AuthLayout>
  )
}
