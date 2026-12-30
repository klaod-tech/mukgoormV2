import { Eye, EyeSlash } from '@phosphor-icons/react'
import { useId, useState, type InputHTMLAttributes } from 'react'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'onChange'> & {
  label: string
  error?: string
  hint?: string
  onValue: (value: string) => void
}

/** 이름표 + 입력칸 + 칸 아래 오류. type이 password면 보기/숨기기 버튼이 붙는다. */
export function Field({ label, error, hint, onValue, type = 'text', ...input }: Props) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  const secret = type === 'password'
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ')
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="field-box">
        <input
          {...input}
          id={id}
          className="input"
          type={secret && visible ? 'text' : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={described || undefined}
          onChange={(event) => onValue(event.target.value)}
        />
        {secret && (
          <button
            type="button"
            className="field-toggle"
            aria-label={`${label} ${visible ? '숨기기' : '보기'}`}
            onClick={() => setVisible((v) => !v)}
          >
            {visible ? <EyeSlash size={20} /> : <Eye size={20} />}
          </button>
        )}
      </div>
      {hint && <p id={`${id}-hint`} className="field-hint">{hint}</p>}
      {error && <p id={`${id}-error`} className="field-error">{error}</p>}
    </div>
  )
}

/** 제출했을 때 잘못된 첫 칸으로 초점을 옮긴다 (오류가 화면에 그려진 다음). */
export function focusFirstError(form: HTMLFormElement) {
  requestAnimationFrame(() => form.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus())
}
