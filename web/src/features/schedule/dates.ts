/** 날짜는 'YYYY-MM-DD', 시각은 'HH:MM' 글자로 다룬다. 모두 이 기기의 현지 시각이고, 글자 순서가 곧 시간 순서다. */
const two = (n: number) => String(n).padStart(2, '0')

export const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']
export const dateKey = (date: Date) => `${String(date.getFullYear()).padStart(4, '0')}-${two(date.getMonth() + 1)}-${two(date.getDate())}`

export function parseDate(key: string): Date {
  const [year = 0, month = 1, day = 1] = key.split('-').map(Number)
  return new Date(year, month - 1, day)
}
/** 실제로 있는 날짜인지 (2월 30일, 빈칸은 아니다) */
export const isDateKey = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && dateKey(parseDate(value)) === value
export const isTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value)

/** 그 날짜가 있는 달을 일요일부터 시작하는 주 단위로 채운다. 앞뒤 달의 날짜도 들어간다. */
export function monthDays(key: string): string[] {
  const first = parseDate(key)
  const year = first.getFullYear()
  const month = first.getMonth()
  const before = new Date(year, month, 1).getDay()
  const count = Math.ceil((before + new Date(year, month + 1, 0).getDate()) / 7) * 7
  return Array.from({ length: count }, (_, i) => dateKey(new Date(year, month, 1 - before + i)))
}
/** 달을 옮긴 뒤의 1일 */
export function shiftMonth(key: string, by: number) {
  const date = parseDate(key)
  return dateKey(new Date(date.getFullYear(), date.getMonth() + by, 1))
}
export function dayLabel(key: string) {
  const date = parseDate(key)
  return `${date.getMonth() + 1}월 ${date.getDate()}일 ${WEEKDAYS[date.getDay()]}요일`
}
export function monthLabel(key: string) {
  const date = parseDate(key)
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월`
}
