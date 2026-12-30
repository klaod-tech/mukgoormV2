import { ArrowUp, NotePencil } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useOutletContext } from 'react-router'
import { FEATURES } from '../app/navigation'
import { useAuth } from '../features/auth/authContext'
import type { Chat } from '../features/chat/useChat'
import { usePageTitle } from '../lib/usePageTitle'

const SUGGESTIONS = ['어떤 기능이 있어?', ...FEATURES.slice(0, 2).map(({ label }) => `${label} 열어줘`)]

/** 로그인하면 처음 나오는 화면. 말로 기능을 꺼내거나 메뉴의 '기능'에서 고른다. */
export function ChatPage() {
  const { user } = useAuth()
  const { messages, waiting, send, reset } = useOutletContext<Chat>()
  const [draft, setDraft] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const started = messages.length > 0
  usePageTitle('대화')

  useEffect(() => {
    if (started) end.current?.scrollIntoView({ block: 'end' })
  }, [messages, started])

  function submit(event?: FormEvent) {
    event?.preventDefault()
    const text = draft.trim()
    if (!text || waiting) return
    setDraft('')
    void send(text)
  }

  return (
    <div className="chat">
      {started ? (
        <header className="chat-head">
          <h1>대화</h1>
          <button type="button" className="btn" onClick={() => { reset(); input.current?.focus() }}>
            <NotePencil size={18} weight="bold" aria-hidden="true" />새 대화
          </button>
        </header>
      ) : (
        <div className="chat-start">
          <h1>{user?.name}님, 안녕하세요</h1>
          <p>무엇을 도와드릴까요?</p>
          <div className="chat-suggestions">
            {SUGGESTIONS.map((text) => (
              <button key={text} type="button" className="btn" onClick={() => { void send(text); input.current?.focus() }}>{text}</button>
            ))}
          </div>
        </div>
      )}
      <div className="chat-log" role="log" aria-label="대화 내용">
        {messages.map(({ id, from, text, featureIds }) => (
          <div key={id} className={`bubble is-${from}`}>
            <span className="sr-only">{from === 'me' ? '나' : 'AI'}: </span>
            <p>{text}</p>
            {featureIds.length > 0 && (
              <div className="bubble-features">
                {FEATURES.filter((feature) => featureIds.includes(feature.id)).map(({ id: featureId, label, icon: Icon }) => (
                  <Link key={featureId} to={`/features/${featureId}`} className="btn">
                    <Icon size={18} weight="bold" aria-hidden="true" />{label}
                  </Link>
                ))}
              </div>
            )}
          </div>
        ))}
        {waiting && <p className="chat-waiting">답변을 쓰는 중이에요…</p>}
      </div>
      <form className="composer" onSubmit={submit}>
        <div className="composer-box">
          <textarea ref={input} rows={1} maxLength={2000} value={draft} aria-label="메시지" placeholder="무엇이든 말해 보세요"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              // 한글을 조합하는 중의 Enter는 글자를 확정하는 키라서 보내지 않는다
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
              event.preventDefault()
              submit()
            }} />
          <button type="submit" className="composer-send" aria-label="보내기" disabled={!draft.trim() || waiting}>
            <ArrowUp size={20} weight="bold" />
          </button>
        </div>
        <p className="composer-note">지금은 정해진 예시 답변만 나와요. 실제 AI는 아직 연결되지 않았어요.</p>
      </form>
      <div ref={end} className="chat-end" />
    </div>
  )
}
