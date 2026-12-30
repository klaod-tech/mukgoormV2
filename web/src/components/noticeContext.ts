import { createContext, useContext } from 'react'

export type Tone = 'ok' | 'warn'
export const NoticeContext = createContext<(text: string, tone?: Tone) => void>(() => {})
/** 화면 위쪽에 짧은 안내 한 줄을 띄운다. 입력 오류는 안내 대신 입력칸 아래에 둔다. */
export const useNotice = () => useContext(NoticeContext)
