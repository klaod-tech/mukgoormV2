export const ERROR_PAGES = {
  request: { title: '요청을 처리하지 못했어요', description: '화면을 새로 고친 뒤 다시 해 주세요.', action: '새로 고침' },
  server: { title: '잠시 서버에 문제가 생겼어요', description: '사용자 잘못이 아니에요. 잠시 뒤 다시 시도해 주세요.', action: '다시 시도' },
  offline: { title: '인터넷 연결을 확인해 주세요', description: '연결한 뒤 다시 시도해 주세요.', action: '다시 시도' },
  app: { title: '화면을 불러오지 못했어요', description: '새로 고치면 대부분 해결돼요.', action: '새로 고침' },
  not_found: { title: '페이지를 찾을 수 없어요', description: '주소를 확인하거나 홈으로 돌아가 주세요.', action: null },
} as const
export type ErrorKind = keyof typeof ERROR_PAGES
