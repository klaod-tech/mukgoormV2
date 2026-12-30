import { CloudSlash, MagnifyingGlass, WifiSlash, Wrench } from '@phosphor-icons/react'
import { usePageTitle } from '../lib/usePageTitle'
import { ERROR_PAGES, type ErrorKind } from './errorPages'

const ICONS = { request: MagnifyingGlass, not_found: MagnifyingGlass, server: CloudSlash, offline: WifiSlash, app: Wrench }

/** HTTP 코드마다 나누지 않고 상황별로 묶는다. inline이면 메뉴를 남기고 본문 자리에만 보인다. */
export function ErrorPage({ kind, inline = false, onRetry }: { kind: ErrorKind; inline?: boolean; onRetry?: () => void }) {
  const { title, description, action } = ERROR_PAGES[kind]
  const Art = ICONS[kind]
  usePageTitle(title)
  const Root = inline ? 'div' : 'main'
  return (
    <Root className={`error-page${inline ? ' is-inline' : ''}`}>
      <span className="error-art" aria-hidden="true"><Art size={72} weight="duotone" /></span>
      <h1>{title}</h1>
      <p>{description}</p>
      {action ? (
        <button type="button" className="btn btn-primary" onClick={onRetry ?? (() => window.location.reload())}>{action}</button>
      ) : (
        <a className="btn btn-primary" href="/">홈으로 돌아가기</a>
      )}
    </Root>
  )
}
