import { FEATURES } from '../../app/navigation'

/** 답변 하나. featureIds가 있으면 답변 아래에 그 기능을 여는 버튼이 나온다 */
export type Reply = { text: string; featureIds: string[] }

const squash = (text: string) => text.replace(/\s/g, '').toLowerCase()

/** 실제 AI를 연결하기 전까지 쓰는 정해진 답변. 연결할 때 이 함수를 API 호출로 바꾼다 */
export async function exampleReply(question: string): Promise<Reply> {
  await new Promise((done) => setTimeout(done, 400))
  const asked = squash(question)
  const named = FEATURES.filter(({ label }) => asked.includes(squash(label)))
  if (named.length > 0) return { text: '찾았어요. 아래 버튼을 누르면 열려요.', featureIds: named.map(({ id }) => id) }
  if (/기능|메뉴/.test(asked)) return { text: '지금 열 수 있는 기능이에요.', featureIds: FEATURES.map(({ id }) => id) }
  return { text: '아직 AI가 연결되지 않아서 이 말에는 답할 수 없어요. 기능 이름을 말하면 그 기능을 열어 드릴게요.', featureIds: [] }
}
