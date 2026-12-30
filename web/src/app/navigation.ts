import { CalendarDots, ChatCircleDots, GearSix, SquaresFour, type Icon } from '@phosphor-icons/react'

/**
 * 기능 칸. 새 기능은 여기에 더하고, 만든 화면을 App.tsx의 `/features/<id>` 경로에 잇는다. 잇지 않은 칸은 빈 배치가 나온다.
 * 칸을 늘리거나 줄이면 기능 화면의 카드와 대화창에서 열 수 있는 기능이 함께 바뀐다.
 */
export type Feature = { id: string; label: string; description: string; icon: Icon }
export const FEATURES: Feature[] = [
  { id: 'schedule', label: '일정', description: '달력에서 일정을 보고, 더하고, 고쳐요.', icon: CalendarDots },
  { id: 'feature-2', label: '기능 2', description: '두 번째 기능이 들어갈 자리예요.', icon: SquaresFour },
  { id: 'feature-3', label: '기능 3', description: '세 번째 기능이 들어갈 자리예요.', icon: SquaresFour },
]

export const NAV: { to: string; label: string; icon: Icon }[] = [
  { to: '/', label: '대화', icon: ChatCircleDots },
  { to: '/features', label: '기능', icon: SquaresFour },
  { to: '/settings', label: '설정', icon: GearSix },
]
