import { useRef, useState } from 'react'
import { exampleReply } from './exampleReply'

export type Message = { id: number; from: 'me' | 'ai'; text: string; featureIds: string[] }
export type Chat = ReturnType<typeof useChat>

/** 대화 내용. Shell에 두어서 다른 화면에 다녀와도 남고, 로그아웃하거나 새로고침하면 사라진다. */
export function useChat() {
  const [messages, setMessages] = useState<Message[]>([])
  const [waiting, setWaiting] = useState(false)
  const nextId = useRef(0)
  const talk = useRef(0) // 새 대화를 시작하면 바뀐다. 앞 대화의 늦은 답변을 버리는 데 쓴다

  const add = (message: Omit<Message, 'id'>) => {
    const id = nextId.current++
    setMessages((list) => [...list, { ...message, id }])
  }

  return {
    messages,
    waiting,
    async send(text: string) {
      const current = talk.current
      add({ from: 'me', text, featureIds: [] })
      setWaiting(true)
      const reply = await exampleReply(text)
      if (current !== talk.current) return
      add({ from: 'ai', ...reply })
      setWaiting(false)
    },
    reset() {
      talk.current++
      setMessages([])
      setWaiting(false)
    },
  }
}
