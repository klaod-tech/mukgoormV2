//! 여러 시험이 함께 쓰는 도구.

use sqlx::PgPool;

/// `sign_in`이 만든 세션의 쿠키
pub const COOKIE: &str = "mukgoorm_access=test-token";

/// 가입 API를 거치지 않고 로그인한 상태를 만든다 (비밀번호 계산이 느려서). 로그인 자체는 tests/auth.rs가 본다.
pub async fn sign_in(db: &PgPool) {
    sqlx::query(
        "WITH u AS (INSERT INTO users (email, name, password_hash) \
         VALUES ('test@example.com', '시험', '-') RETURNING id) \
         INSERT INTO sessions (user_id, access_hash, access_expires_at, refresh_hash, refresh_expires_at) \
         SELECT id, sha256('test-token'::bytea), now() + interval '1 hour', \
         sha256('test-refresh'::bytea), now() + interval '1 hour' FROM u",
    )
    .execute(db)
    .await
    .unwrap();
}
