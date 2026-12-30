import { CaretLeft, CaretRight, Plus } from '@phosphor-icons/react'
import { useState } from 'react'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { useNotice } from '../components/noticeContext'
import { useAuth } from '../features/auth/authContext'
import { dateKey, dayLabel, monthDays, monthLabel, shiftMonth, WEEKDAYS } from '../features/schedule/dates'
import { ScheduleDialog } from '../features/schedule/ScheduleDialog'
import { loadSchedules, removeSchedule, saveSchedule, type Schedule } from '../features/schedule/scheduleStore'
import { usePageTitle } from '../lib/usePageTitle'

const NOT_SAVED = '이 브라우저에 저장하지 못했어요. 저장 공간과 권한을 확인해 주세요.'
const timeText = ({ start, end }: Schedule) => (start === null ? '하루 종일' : end ? `${start} ~ ${end}` : start)

/** 일정: 왼쪽 달력에서 날짜를 고르면 오른쪽에 그날 일정이 나온다. */
export function SchedulePage() {
  usePageTitle('일정')
  const email = useAuth().user?.email ?? ''
  const notice = useNotice()
  const today = dateKey(new Date())
  const [items, setItems] = useState(() => loadSchedules(email))
  const [selected, setSelected] = useState(today)
  const [month, setMonth] = useState(today)
  const [editing, setEditing] = useState<{ item: Schedule; isNew: boolean } | null>(null)
  const [deleting, setDeleting] = useState<Schedule | null>(null)

  const onDay = (date: string) => items.filter((item) => item.date === date)
  const select = (date: string) => {
    setSelected(date)
    setMonth(date)
  }
  const move = (by: number) => {
    const first = shiftMonth(month, by)
    select(first.slice(0, 7) === today.slice(0, 7) ? today : first)
  }
  const add = () => setEditing({ isNew: true, item: { id: crypto.randomUUID(), title: '', date: selected, start: '09:00', end: null, memo: '' } })

  function save(item: Schedule) {
    if (!saveSchedule(email, item)) return notice(NOT_SAVED, 'warn')
    setItems(loadSchedules(email))
    select(item.date)
    setEditing(null)
    notice('일정을 저장했어요.')
  }
  function remove(item: Schedule) {
    if (!removeSchedule(email, item.id)) return notice(NOT_SAVED, 'warn')
    setItems(loadSchedules(email))
    setDeleting(null)
    setEditing(null)
    notice('일정을 지웠어요.')
  }

  const list = onDay(selected)
  return (
    <>
      <header className="page-head"><h1>일정</h1><p>지금은 이 브라우저에만 저장돼요.</p></header>
      <div className="schedule">
        <section className="card" aria-label="달력">
          <div className="calendar-head">
            <h2 aria-live="polite">{monthLabel(month)}</h2>
            <button type="button" className="btn" onClick={() => select(today)}>오늘</button>
            <button type="button" className="btn btn-icon" aria-label="이전 달" onClick={() => move(-1)}><CaretLeft size={18} weight="bold" /></button>
            <button type="button" className="btn btn-icon" aria-label="다음 달" onClick={() => move(1)}><CaretRight size={18} weight="bold" /></button>
          </div>
          <div className="calendar-week" aria-hidden="true">{WEEKDAYS.map((day) => <span key={day}>{day}</span>)}</div>
          <div className="calendar-days">
            {monthDays(month).map((date) => {
              const day = onDay(date)
              const outside = date.slice(0, 7) !== month.slice(0, 7)
              return (
                <button key={date} type="button" className={`calendar-day${outside ? ' is-outside' : ''}`}
                  aria-label={`${dayLabel(date)}${day.length ? `, 일정 ${day.length}개` : ''}`}
                  aria-pressed={date === selected} aria-current={date === today ? 'date' : undefined} onClick={() => select(date)}>
                  <span className="calendar-number">{Number(date.slice(8))}</span>
                  {day.slice(0, 2).map(({ id, title }) => <span key={id} className="calendar-item">{title}</span>)}
                  {day.length > 2 && <span className="calendar-more">+{day.length - 2}</span>}
                </button>
              )
            })}
          </div>
        </section>
        <section className="card" aria-label="고른 날의 일정">
          <div className="day-head">
            <h2>{dayLabel(selected)}</h2>
            <button type="button" className="btn btn-primary" onClick={add}><Plus size={18} weight="bold" aria-hidden="true" />일정 추가</button>
          </div>
          {list.length === 0 ? <p className="day-empty">이날은 일정이 없어요.</p> : (
            <ul className="day-list">
              {list.map((item) => (
                <li key={item.id}>
                  <button type="button" className="day-item" onClick={() => setEditing({ item, isNew: false })}>
                    <span className="day-time">{timeText(item)}</span>
                    <strong>{item.title}</strong>
                    {item.memo && <span className="day-memo">{item.memo}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {editing && (
        <ScheduleDialog item={editing.item} isNew={editing.isNew} onSave={save}
          onCancel={() => setEditing(null)} onDelete={() => setDeleting(editing.item)} />
      )}
      {deleting && (
        <ConfirmDialog title="이 일정을 지울까요?" description={`'${deleting.title}' 일정은 지우면 되돌릴 수 없어요.`} confirmLabel="지우기"
          onCancel={() => setDeleting(null)} onConfirm={() => remove(deleting)} />
      )}
    </>
  )
}
