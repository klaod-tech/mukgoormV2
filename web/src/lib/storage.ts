const PREFIX = 'mukgoorm.'

/** 이 기기에 저장한 값을 읽는다. 저장소가 막혔거나 값이 깨졌으면 기본값을 쓴다. */
export function readStored<T>(key: string, fallback: T, valid: (value: unknown) => value is T): T {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null')
    return valid(value) ? value : fallback
  } catch (error) {
    console.error(`[storage] ${key} 읽기 실패`, error)
    return fallback
  }
}

/** 저장했으면 true. 시크릿 모드나 용량 초과면 false라서, 부르는 쪽이 사용자에게 알린다. */
export function writeStored(key: string, value: unknown): boolean {
  try {
    if (value === null) localStorage.removeItem(PREFIX + key)
    else localStorage.setItem(PREFIX + key, JSON.stringify(value))
    return true
  } catch (error) {
    console.error(`[storage] ${key} 저장 실패`, error)
    return false
  }
}
