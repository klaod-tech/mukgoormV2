import type { ReactNode } from 'react'
import { BRAND } from '../../brand'
import { BrandMark } from '../../components/BrandMark'
import { usePageTitle } from '../../lib/usePageTitle'
import { IS_TRIAL } from './authApi'
import { useAuth } from './authContext'

const REASONS = {
  unreachable: '서버에 연결하지 못해 로그인 상태를 확인하지 못했어요. 잠시 뒤 새로 고쳐 주세요.',
  ended: '다른 곳에서 로그인했거나 로그인 시간이 지나 로그아웃됐어요.',
}

/** 로그인·회원가입·비밀번호 찾기의 공통 틀: 왼쪽 소개, 오른쪽 입력. */
export function AuthLayout({ title, lead, failure, children }: { title: string; lead: string; failure?: string; children: ReactNode }) {
  usePageTitle(title)
  const { reason } = useAuth()
  return (
    <div className="cover">
      <section className="cover-hero" aria-label={`${BRAND.name} 소개`}>
        <BrandMark />
        <div>
          <p className="cover-headline">{BRAND.headline[0]}<br />{BRAND.headline[1]}</p>
          <p className="cover-lead">{BRAND.lead}</p>
        </div>
        <HeroArt />
      </section>
      <main className="cover-panel">
        <div className="cover-form">
          <h1>{title}</h1>
          <p className="lead">{lead}</p>
          {/* 방금 시도한 결과가 있으면 그 문구만 보인다 */}
          {reason && !failure && <p role="status" className="form-error cover-reason">{REASONS[reason]}</p>}
          {children}
        </div>
      </main>
    </div>
  )
}

/** API 주소가 없는 배포본에서만 보인다. */
export function TrialNote() {
  if (!IS_TRIAL) return null
  return (
    <p className="trial-note">
      <strong>체험용 화면이에요.</strong> 이메일과 이름은 이 브라우저에만 저장하고, 비밀번호는 저장하거나 확인하지 않아요. 평소 쓰는 비밀번호는 넣지 마세요.
    </p>
  )
}

/** 대표 이미지 칸. brand.ts의 heroImage가 null이면 비워 둔다. */
function HeroArt() {
  const image = BRAND.heroImage
  if (!image) return <div className="cover-art" />
  return (
    <picture className="cover-art">
      <source media="(prefers-reduced-motion: reduce)" srcSet={image.still} />
      <img src={image.src} alt="" width={300} height={300} />
    </picture>
  )
}
