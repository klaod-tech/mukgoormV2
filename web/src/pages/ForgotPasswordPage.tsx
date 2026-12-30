import { Link } from 'react-router'
import { AuthLayout } from '../features/auth/AuthLayout'

export function ForgotPasswordPage() {
  return (
    <AuthLayout title="비밀번호 찾기" lead="메일로 받은 코드로 본인을 확인하는 기능을 준비하고 있어요.">
      <p>지금은 체험용이라 비밀번호를 확인하지 않아요. 가입한 이메일만 맞으면 로그인할 수 있어요.</p>
      <nav className="cover-links"><Link to="/login">로그인으로 돌아가기</Link></nav>
    </AuthLayout>
  )
}
