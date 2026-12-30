import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Field, focusFirstError } from '../../components/Field'
import { Switch } from '../../components/Switch'
import { isDateKey, isTime } from './dates'
import type { Schedule } from './scheduleStore'

type Props = { item: Schedule; isNew: boolean; onSave: (item: Schedule) => void; onDelete: () => void; onCancel: () => void }

/** 일정 추가·수정 창 */
export function ScheduleDialog({ item, isNew, onSave, onDelete, onCancel }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const [title, setTitle] = useState(item.title)
  const [date, setDate] = useState(item.date)
  const [allDay, setAllDay] = useState(item.start === null)
  const [start, setStart] = useState(item.start ?? '09:00')
  const [end, setEnd] = useState(item.end ?? '')
  const [memo, setMemo] = useState(item.memo)
  const [errors, setErrors] = useState<{ title?: string; date?: string; start?: string; end?: string }>({})

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next: typeof errors = {}
    if (!title.trim()) next.title = '제목을 입력해 주세요.'
    if (!isDateKey(date)) next.date = '날짜를 골라 주세요.'
    if (!allDay && !isTime(start)) next.start = '시작 시각을 골라 주세요.'
    if (!allDay && end && end <= start) next.end = '끝나는 시각은 시작보다 늦어야 해요.'
    setErrors(next)
    if (Object.keys(next).length > 0) return focusFirstError(event.currentTarget)
    onSave({ id: item.id, title: title.trim(), date, start: allDay ? null : start, end: allDay || !end ? null : end, memo: memo.trim() })
  }

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby={`${id}-title`}
      onCancel={(event) => { event.preventDefault(); onCancel() }}>
      <h2 id={`${id}-title`}>{isNew ? '일정 추가' : '일정 수정'}</h2>
      <form noValidate className="schedule-form" onSubmit={submit}>
        <Field label="제목" value={title} maxLength={100} autoFocus error={errors.title} onValue={setTitle} />
        <Field label="날짜" type="date" value={date} max="9999-12-31" error={errors.date} onValue={setDate} />
        <div className="setting-row"><span>하루 종일</span><Switch label="하루 종일" checked={allDay} onChange={setAllDay} /></div>
        {!allDay && (
          <div className="schedule-times">
            <Field label="시작" type="time" value={start} error={errors.start} onValue={setStart} />
            <Field label="끝 (선택)" type="time" value={end} error={errors.end} onValue={setEnd} />
          </div>
        )}
        <div className="field">
          <label htmlFor={`${id}-memo`}>메모 (선택)</label>
          <textarea id={`${id}-memo`} className="input schedule-memo" rows={3} maxLength={500} value={memo} onChange={(event) => setMemo(event.target.value)} />
        </div>
        <div className="dialog-actions">
          {!isNew && <button type="button" className="btn btn-danger schedule-delete" onClick={onDelete}>삭제</button>}
          <button type="button" className="btn" onClick={onCancel}>취소</button>
          <button type="submit" className="btn btn-primary">저장</button>
        </div>
      </form>
    </dialog>
  )
}
