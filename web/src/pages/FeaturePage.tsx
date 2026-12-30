import { Hammer } from '@phosphor-icons/react'
import { useParams } from 'react-router'
import { FEATURES } from '../app/navigation'
import { Card } from '../components/Card'
import { ErrorPage } from '../components/ErrorPage'
import { usePageTitle } from '../lib/usePageTitle'

export function FeaturePage() {
  const { id } = useParams()
  const feature = FEATURES.find((item) => item.id === id)
  return feature ? <FeatureLayout label={feature.label} description={feature.description} /> : <ErrorPage kind="not_found" inline />
}

/** 기능 화면의 기본 배치: 왼쪽 넓은 작업 칸 + 오른쪽 보조 칸 2개. 실제 기능은 이 배치를 본떠 만든다. */
function FeatureLayout({ label, description }: { label: string; description: string }) {
  usePageTitle(label)
  return (
    <>
      <header className="page-head"><h1>{label}</h1><p>{description}</p></header>
      <div className="feature-layout">
        <Card title="주요 내용"><Empty text="기능의 핵심 내용이 들어갈 자리예요." tall /></Card>
        <div className="feature-side">
          <Card title="요약"><Empty text="숫자나 상태를 보여 줄 자리예요." /></Card>
          <Card title="최근 활동"><Empty text="지난 기록을 보여 줄 자리예요." /></Card>
        </div>
      </div>
    </>
  )
}

function Empty({ text, tall = false }: { text: string; tall?: boolean }) {
  return (
    <div className={`empty${tall ? ' is-tall' : ''}`}>
      <Hammer size={tall ? 40 : 26} weight="duotone" aria-hidden="true" />
      <p>{text}</p>
    </div>
  )
}
