import { readStored, writeStored } from '../../lib/storage'
import { isDateKey, isTime } from './dates'

/** 일정 하나. start가 null이면 하루 종일, end는 비워 둘 수 있다. */
export type Schedule = { id: string; title: string; date: string; start: string | null; end: string | null; memo: string }

const isTimeOrNull = (v: unknown) => v === null || (typeof v === 'string' && isTime(v))
function isSchedule(v: unknown): v is Schedule {
  const s = v as Schedule | null
  return typeof s?.id === 'string' && typeof s.title === 'string' && typeof s.memo === 'string' &&
    typeof s.date === 'string' && isDateKey(s.date) && isTimeOrNull(s.start) && isTimeOrNull(s.end)
}
const isSchedules = (v: unknown): v is Schedule[] => Array.isArray(v) && v.every(isSchedule)

const keyOf = (email: string) => `schedule.${email}`

/** 하루 종일이 먼저, 그다음 시작 시각 순서 */
const byTime = (a: Schedule, b: Schedule) =>
  `${a.date} ${a.start ?? ''}`.localeCompare(`${b.date} ${b.start ?? ''}`) || a.title.localeCompare(b.title, 'ko')

/**
 * 일정 API가 생기기 전까지 이 브라우저에 계정별로 저장한다. 서버로 바꿀 때 이 파일만 고친다.
 * 저장·삭제는 매번 다시 읽고 고쳐서, 다른 탭에서 더한 일정을 덮어쓰지 않는다. 실패하면 false.
 */
export const loadSchedules = (email: string) => readStored(keyOf(email), [], isSchedules).sort(byTime)
export const saveSchedule = (email: string, item: Schedule) =>
  writeStored(keyOf(email), [...loadSchedules(email).filter(({ id }) => id !== item.id), item])
export const removeSchedule = (email: string, id: string) =>
  writeStored(keyOf(email), loadSchedules(email).filter((item) => item.id !== id))
export const clearSchedules = (email: string) => writeStored(keyOf(email), null)
