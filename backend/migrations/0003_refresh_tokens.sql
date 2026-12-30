-- access·refresh 토큰, 한 계정은 한 곳에서만 로그인 (ADR 0007). user_id가 기본 키라 계정마다 한 줄뿐이다.
-- 기존 로그인은 모두 풀린다. previous_hash = 바로 전 refresh 토큰 (훔쳐 쓴 것을 알아채는 용도)
DROP TABLE sessions;
CREATE TABLE sessions (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    access_hash BYTEA NOT NULL UNIQUE,
    access_expires_at TIMESTAMPTZ NOT NULL,
    refresh_hash BYTEA NOT NULL UNIQUE,
    refresh_expires_at TIMESTAMPTZ NOT NULL,
    previous_hash BYTEA UNIQUE,
    rotated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
