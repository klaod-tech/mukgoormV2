/** 백엔드 호출은 모두 여기를 거친다. 오류 형식은 contracts/openapi.yaml의 Error와 같다. */
const BASE: string = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

/** 배포본에 API 주소가 없으면 서버를 부르지 않는다 (개발 중에는 vite가 localhost:8000으로 넘긴다). */
export const API_CONFIGURED = import.meta.env.DEV || BASE !== ''

export class ApiError extends Error {
  constructor(
    message: string,
    /** 응답을 못 받았으면 null */
    readonly status: number | null,
    readonly code: string | null = null,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

const STATUS_MESSAGES: Record<number, string> = {
  401: '로그인이 필요해요. 다시 로그인해 주세요.',
  403: '이 작업을 할 권한이 없어요.',
  404: '찾는 내용이 없어요.',
  409: '다른 곳에서 먼저 바뀌었어요. 새로 고친 뒤 다시 해 주세요.',
  422: '입력한 내용을 확인해 주세요.',
  429: '요청이 너무 잦아요. 잠시 뒤 다시 해 주세요.',
  503: '지금은 이 기능을 쓸 수 없어요. 잠시 뒤 다시 시도해 주세요.',
}

/** 같은 상태라도 뜻이 다른 오류. contracts/openapi.yaml의 Error.code */
const CODE_MESSAGES: Record<string, string | undefined> = {
  INVALID_CREDENTIALS: '이메일이나 비밀번호가 맞지 않아요.',
  ALREADY_LOGGED_IN: '이미 로그인된 아이디입니다. 다시 로그인 해주세요',
  EMAIL_TAKEN: '이미 가입한 이메일이에요. 로그인해 주세요.',
}

function messageFor(status: number, code: string | null, retryAfter: string | null) {
  const known = code ? CODE_MESSAGES[code] : undefined
  if (known) return known
  if (status === 429 && retryAfter && /^\d+$/.test(retryAfter)) return `시도가 너무 잦아요. ${retryAfter}초 뒤에 다시 해 주세요.`
  return (
    STATUS_MESSAGES[status] ??
    (status >= 500 ? '서버에 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.' : '요청을 처리하지 못했어요.')
  )
}

/** 어떤 오류든 화면에 그대로 보여 줄 수 있는 문장으로 바꾼다. */
export function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : '요청을 완료하지 못했어요. 다시 시도해 주세요.'
}

type Options = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; timeoutMs?: number }

const REFRESH = '/api/v1/auth/refresh'
let refreshing: Promise<void> | null = null

/** 토큰을 다시 받는다. 여러 요청이 함께 만료돼도 한 번만, 다른 탭과도 겹치지 않게 차례로 한다. */
function refresh() {
  const run = () => send<void>(REFRESH, { method: 'POST' })
  refreshing ??= (navigator.locks ? navigator.locks.request('mukgoorm.refresh', run) : run()).finally(() => {
    refreshing = null
  })
  return refreshing
}

/** access 토큰이 끝났으면(UNAUTHORIZED) 다시 받아 한 번만 더 보낸다. 그래도 401이면 로그인이 끝난 것이다. */
export async function apiRequest<T>(path: string, options?: Options): Promise<T> {
  try {
    return await send<T>(path, options)
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== 'UNAUTHORIZED') throw error
    await refresh()
    return send<T>(path, options)
  }
}

async function send<T>(path: string, { method = 'GET', body, timeoutMs = 10_000 }: Options = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(BASE + path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
      credentials: 'include', // 로그인 쿠키를 함께 보낸다 (API 주소가 화면과 다를 때도)
    })
  } catch {
    throw new ApiError(
      navigator.onLine ? '서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.' : '인터넷 연결을 확인해 주세요.',
      null,
    )
  }
  // 본문이 없거나(204) JSON이 아닌 응답(중간 서버의 오류 HTML 등)은 null로 본다
  const data: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const raw = (data as { error?: { code?: unknown } } | null)?.error?.code
    const code = typeof raw === 'string' ? raw : null
    throw new ApiError(messageFor(response.status, code, response.headers.get('Retry-After')), response.status, code)
  }
  if (data === null && response.status !== 204) throw new ApiError('서버 응답을 읽지 못했어요.', response.status)
  return data as T
}
