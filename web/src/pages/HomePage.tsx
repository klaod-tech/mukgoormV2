import { ArrowRight } from '@phosphor-icons/react'
import { Link } from 'react-router'
import { FEATURES } from '../app/navigation'
import { useAuth } from '../features/auth/authContext'
import { usePageTitle } from '../lib/usePageTitle'

export function HomePage() {
  const { user } = useAuth()
  usePageTitle('홈')
  return (
    <>
      <header className="page-head">
        <h1>{user?.name}님, 안녕하세요</h1>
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
