import { ArrowRight } from '@phosphor-icons/react'
import { Link } from 'react-router'
import { FEATURES } from '../app/navigation'
import { usePageTitle } from '../lib/usePageTitle'

export function FeaturesPage() {
  usePageTitle('기능')
  return (
    <>
      <header className="page-head">
        <h1>기능</h1>
        <p>사용할 기능을 골라 주세요.</p>
      </header>
      <ul className="feature-grid">
        {FEATURES.map(({ id, label, description, icon: Icon }) => (
          <li key={id}>
            <Link to={`/features/${id}`} className="feature-card">
              <span className="feature-icon" aria-hidden="true"><Icon size={26} weight="bold" /></span>
              <strong>{label}</strong>
              <span>{description}</span>
              <ArrowRight className="feature-arrow" size={18} weight="bold" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
