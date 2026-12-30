import { expect, test } from 'vitest'
import { isDateKey, monthDays, shiftMonth } from './dates'
import { loadSchedules, saveSchedule, type Schedule } from './scheduleStore'

const item = (id: string, date: string, start: string | null): Schedule => ({ id, title: id, date, start, end: null, memo: '' })

test('달력은 일요일부터 시작하고 그 달을 모두 담는다', () => {
  const january = monthDays('2027-01-15')
  expect([january[0], january.at(-1), january.length]).toEqual(['2026-12-27', '2027-02-06', 42])
  expect(monthDays('2026-02-10')).toHaveLength(28)
  expect(monthDays('2028-02-01')).toContain('2028-02-29')
})
test('달을 옮기면 해가 바뀌고, 31일에서도 달을 건너뛰지 않는다', () => {
  expect(shiftMonth('2026-12-31', 1)).toBe('2027-01-01')
  expect(shiftMonth('2027-01-31', 1)).toBe('2027-02-01')
  expect(shiftMonth('2027-01-31', -1)).toBe('2026-12-01')
})
test('없는 날짜는 거른다', () => {
  expect(['2027-02-28', '2027-02-30', '', '2027-2-1'].map(isDateKey)).toEqual([true, false, false, false])
})
test('하루 종일을 먼저, 그다음 시각 순서로 읽는다', () => {
  for (const s of [item('c', '2027-01-02', null), item('b', '2027-01-01', '09:00'), item('a', '2027-01-01', null)]) saveSchedule('x', s)
  expect(loadSchedules('x').map(({ id }) => id)).toEqual(['a', 'b', 'c'])
})
test('저장한 값이 깨졌으면 빈 목록으로 연다', () => {
  localStorage.setItem('mukgoorm.schedule.x', '[{"id":1}]')
  expect(loadSchedules('x')).toEqual([])
})
