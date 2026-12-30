/** 입력칸 검사. 문제가 없으면 빈 문자열, 있으면 칸 아래에 보여 줄 문장. */
export const PASSWORD_MIN = 12

export function emailError(value: string) {
  if (!value.trim()) return '이메일을 입력해 주세요.'
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) ? '' : '이메일 주소 형식을 확인해 주세요.'
}
export function nameError(value: string) {
  if (!value.trim()) return '이름을 입력해 주세요.'
  return value.trim().length > 30 ? '이름은 30자 이하로 입력해 주세요.' : ''
}
export function newPasswordError(value: string) {
  if (!value) return '비밀번호를 입력해 주세요.'
  if ([...value].length < PASSWORD_MIN) return `비밀번호는 ${PASSWORD_MIN}자 이상으로 입력해 주세요.`
  return value.length > 72 ? '비밀번호가 너무 길어요. 조금 줄여 주세요.' : ''
}
export function repeatError(value: string, password: string) {
  if (!value) return '비밀번호를 한 번 더 입력해 주세요.'
  return value === password ? '' : '비밀번호가 서로 달라요.'
}
