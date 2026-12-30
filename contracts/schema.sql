-- DB 계약. backend/migrations/*.sql을 이어 붙인 것과 같아야 한다 (backend/tests/contract.rs).
-- 예시 표. 실제 프로젝트 표로 바꿀 때는 ADR을 쓰고 이 파일부터 고친다.
CREATE TABLE notes (
    id BIGSERIAL PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    body TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 사용자와 로그인 세션 (ADR 0005). 이메일은 소문자로 저장한다. 비밀번호와 세션 토큰은 해시만 저장한다.
CREATE TABLE users (
    id BIGSERIAL PRIMARY KEY,
    email VARCHAR(254) NOT NULL UNIQUE,
    name VARCHAR(30) NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE sessions (
    token_hash BYTEA PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX sessions_user_id_idx ON sessions (user_id);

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
