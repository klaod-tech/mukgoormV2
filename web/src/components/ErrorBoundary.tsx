import { Component, type ReactNode } from 'react'
import { ErrorPage } from './ErrorPage'

/** 화면을 그리다 난 오류를 잡아 흰 화면 대신 복구 안내를 보인다. */
export class ErrorBoundary extends Component<{ children: ReactNode; inline?: boolean }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch(error: Error) {
    console.error('[ErrorBoundary] 화면을 그리지 못함', error)
  }
  override render() {
    return this.state.failed ? <ErrorPage kind="app" inline={this.props.inline} /> : this.props.children
  }
}
