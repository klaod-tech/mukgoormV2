import { Bell, PaintBrush, UserCircle } from '@phosphor-icons/react'
import { useState, type FormEvent } from 'react'
import { NavLink, useParams } from 'react-router'
import { Card } from '../components/Card'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { ErrorPage } from '../components/ErrorPage'
import { Field } from '../components/Field'
import { useNotice } from '../components/noticeContext'
import { Switch } from '../components/Switch'
import { DEFAULT_APPEARANCE, MODES, PALETTES, saveAppearance, useAppearance, type Appearance } from '../features/appearance/theme'
import { useAuth } from '../features/auth/authContext'
import { nameError } from '../features/auth/validation'
import { errorMessage } from '../lib/api'
import { readStored, writeStored } from '../lib/storage'
import { usePageTitle } from '../lib/usePageTitle'

const SECTIONS = [
  { id: 'appearance', label: '화면', icon: PaintBrush, view: AppearanceSection },
  { id: 'alerts', label: '알림', icon: Bell, view: AlertsSection },
  { id: 'account', label: '계정', icon: UserCircle, view: AccountSection },
] as const

const NOT_SAVED = '지금은 적용했지만 이 브라우저에 저장하지 못했어요. 다시 열면 돌아갈 수 있어요.'

export function SettingsPage() {
  const { section } = useParams()
  usePageTitle('설정')
  const current = SECTIONS.find((item) => item.id === section)
  if (!current) return <ErrorPage kind="not_found" inline />
  const View = current.view
  return (
    <>
      <header className="page-head"><h1>설정</h1></header>
      <div className="settings">
        <nav className="settings-nav" aria-label="설정 구역">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <NavLink key={id} to={`/settings/${id}`}><Icon size={20} weight="bold" aria-hidden="true" />{label}</NavLink>
          ))}
        </nav>
        <div className="settings-body"><View /></div>
      </div>
    </>
  )
}

function AppearanceSection() {
  const appearance = useAppearance()
  const notice = useNotice()
  const update = (next: Appearance) => {
    if (!saveAppearance(next)) notice(NOT_SAVED, 'warn')
  }
  return (
    <Card title="화면 꾸미기" note="이 브라우저에만 저장돼요.">
      <fieldset className="choices">
        <legend>색상</legend>
        {PALETTES.map(({ id, name, accent, brand }) => (
          <label key={id} className="palette">
            <input type="radio" name="palette" checked={appearance.palette === id} onChange={() => update({ ...appearance, palette: id })} />
            <span className="palette-art" style={{ background: brand }} aria-hidden="true"><i style={{ background: accent }} /></span>
            {name}
          </label>
        ))}
      </fieldset>
      <fieldset className="choices">
        <legend>화면 모드</legend>
        {MODES.map(({ id, label }) => (
          <label key={id} className="mode">
            <input type="radio" name="mode" checked={appearance.mode === id} onChange={() => update({ ...appearance, mode: id })} />
            {label}
          </label>
        ))}
      </fieldset>
      <button type="button" className="btn" onClick={() => update(DEFAULT_APPEARANCE)}>기본값으로 되돌리기</button>
    </Card>
  )
}

type Alerts = { enabled: boolean; sound: boolean }
const isAlerts = (v: unknown): v is Alerts =>
  typeof (v as Alerts | null)?.enabled === 'boolean' && typeof (v as Alerts).sound === 'boolean'

function AlertsSection() {
  const notice = useNotice()
  const [alerts, setAlerts] = useState(() => readStored('alerts', { enabled: true, sound: true }, isAlerts))
  const update = (patch: Partial<Alerts>) => {
    const next = { ...alerts, ...patch }
    setAlerts(next)
    if (!writeStored('alerts', next)) notice(NOT_SAVED, 'warn')
  }
  return (
    <Card title="알림" note="아직 알림을 보내는 기능이 없어요. 고른 값은 저장해 두고, 기능이 생기면 적용해요.">
      <div className="setting-row"><span>알림 받기</span><Switch label="알림 받기" checked={alerts.enabled} onChange={(enabled) => update({ enabled })} /></div>
      <div className="setting-row"><span>알림 소리</span><Switch label="알림 소리" checked={alerts.sound} onChange={(sound) => update({ sound })} /></div>
    </Card>
  )
}

function AccountSection() {
  const { user, rename, logout, withdraw } = useAuth()
  const notice = useNotice()
  const [name, setName] = useState(user?.name ?? '')
  const [error, setError] = useState('')
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)

  async function run(action: () => Promise<unknown>, done?: string) {
    setBusy(true)
    try {
      await action()
      if (done) notice(done)
    } catch (caught) {
      notice(errorMessage(caught), 'warn')
    } finally {
      setBusy(false)
    }
  }
  function save(event: FormEvent) {
    event.preventDefault()
    const next = nameError(name)
    setError(next)
    if (!next) void run(() => rename(name), '이름을 저장했어요.')
  }

  return (
    <>
      <Card title="프로필">
        <form noValidate className="profile-form" onSubmit={save}>
          <Field label="이메일" name="email" value={user?.email ?? ''} readOnly onValue={() => {}} />
          <Field label="이름" name="name" autoComplete="name" maxLength={30} value={name} error={error} onValue={setName} />
          <button type="submit" className="btn btn-primary" disabled={busy || name.trim() === user?.name}>저장</button>
        </form>
      </Card>
      <Card title="계정 관리">
        <div className="setting-row"><span>이 브라우저에서 로그아웃해요.</span><button type="button" className="btn" disabled={busy} onClick={() => void run(logout)}>로그아웃</button></div>
        <div className="setting-row"><span>계정 정보를 지우고 탈퇴해요.</span><button type="button" className="btn btn-danger" disabled={busy} onClick={() => setAsking(true)}>회원 탈퇴</button></div>
      </Card>
      {asking && (
        <ConfirmDialog
          title="정말 탈퇴할까요?"
          description="계정 정보와 이 브라우저에 저장한 일정이 지워지고, 되돌릴 수 없어요."
          confirmLabel="탈퇴하기"
          busy={busy}
          onCancel={() => setAsking(false)}
          onConfirm={() => void run(withdraw, '탈퇴했어요.').then(() => setAsking(false))}
        />
      )}
    </>
  )
}
