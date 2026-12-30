//! 로그인의 부품: 비밀번호 해시, access·refresh 토큰, 로그인한 사용자 확인, 실패 횟수 제한 (ADR 0007).
//! 경로(회원가입, 로그인 등)는 `routes/auth.rs`에 있다.

use argon2::{
    password_hash::{
        rand_core::{OsRng, RngCore},
        PasswordHash, PasswordHasher, PasswordVerifier, SaltString,
    },
    Argon2,
};
use axum::{
    extract::FromRequestParts,
    http::{
        header::{COOKIE, SET_COOKIE},
        request::Parts,
        HeaderMap,
    },
    response::AppendHeaders,
};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tokio::sync::Semaphore;

use crate::{error::AppError, AppState};

const ACCESS: &str = "mukgoorm_access";
const REFRESH: &str = "mukgoorm_refresh";
const ACCESS_SECS: i32 = 15 * 60;
const REFRESH_SECS: i32 = 14 * 24 * 3600;
/// 방금 바뀐 refresh 토큰을 이 시간 안에는 한 번 더 받아 준다 (응답이 오다가 끊긴 경우).
const REUSE_GRACE_SECS: i32 = 30;

/// 로그인한 사용자. 핸들러 인자에 `user: User`라고 적으면 로그인이 필요한 경로가 된다.
/// 자바로 치면 `@AuthenticationPrincipal`. 세션이 없거나 끝났으면 핸들러에 들어가기 전에 401.
#[derive(Serialize, sqlx::FromRow)]
pub struct User {
    #[serde(skip)] // 안에서만 쓰는 번호라 응답에 싣지 않는다
    pub id: i64,
    pub email: String,
    pub name: String,
}

impl FromRequestParts<AppState> for User {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, AppError> {
        let token = read_cookie(&parts.headers, ACCESS).ok_or(AppError::Unauthorized)?;
        sqlx::query_as::<_, User>(
            "SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id \
             WHERE s.access_hash = $1 AND s.access_expires_at > now()",
        )
        .bind(token_hash(token))
        .fetch_optional(&state.db)
        .await?
        .ok_or(AppError::Unauthorized)
    }
}

type SetCookies = AppendHeaders<[(axum::http::HeaderName, String); 2]>;

/// access = 요청마다 보내는 짧은 토큰, refresh = access를 다시 발급받는 긴 토큰.
/// DB에는 둘 다 해시만 둔다 (DB가 새도 그 값으로 로그인할 수 없게).
struct Tokens {
    access: String,
    refresh: String,
}

impl Tokens {
    fn new() -> Self {
        let random = || {
            let mut bytes = [0u8; 32];
            OsRng.fill_bytes(&mut bytes);
            bytes.iter().map(|b| format!("{b:02x}")).collect()
        };
        Self {
            access: random(),
            refresh: random(),
        }
    }

    fn cookies(&self) -> SetCookies {
        AppendHeaders([
            cookie(ACCESS, &self.access, "/", ACCESS_SECS),
            cookie(REFRESH, &self.refresh, REFRESH_PATH, REFRESH_SECS),
        ])
    }
}

/// 로그인시킨다. 이미 로그인된 계정이면 기존 로그인을 끊고 `AlreadyLoggedIn` (이번에는 들어가지 못한다).
/// 비밀번호를 확인한 **뒤에만** 부른다. 안 그러면 아이디만 아는 사람이 남을 로그아웃시킬 수 있다.
pub async fn start_session(state: &AppState, user_id: i64) -> Result<SetCookies, AppError> {
    let mut tx = state.db.begin().await?; // 아래 두 문장은 함께 성공하거나 함께 취소된다
    let removed: Vec<(bool,)> = sqlx::query_as(
        "DELETE FROM sessions WHERE user_id = $1 RETURNING refresh_expires_at > now()",
    )
    .bind(user_id)
    .fetch_all(&mut *tx)
    .await?;
    if removed.iter().any(|(active,)| *active) {
        tx.commit().await?;
        return Err(AppError::AlreadyLoggedIn);
    }
    let tokens = Tokens::new();
    // 두 곳에서 정확히 동시에 로그인하면 기본 키(user_id) 때문에 한쪽만 들어간다
    let inserted = sqlx::query(
        "INSERT INTO sessions (user_id, access_hash, access_expires_at, refresh_hash, refresh_expires_at) \
         VALUES ($1, $2, now() + make_interval(secs => $3), $4, now() + make_interval(secs => $5)) \
         ON CONFLICT (user_id) DO NOTHING",
    )
    .bind(user_id)
    .bind(token_hash(&tokens.access))
    .bind(f64::from(ACCESS_SECS))
    .bind(token_hash(&tokens.refresh))
    .bind(f64::from(REFRESH_SECS))
    .execute(&mut *tx)
    .await?
    .rows_affected();
    tx.commit().await?;
    if inserted == 0 {
        return Err(AppError::AlreadyLoggedIn);
    }
    Ok(tokens.cookies())
}

/// refresh 토큰을 새 토큰 한 쌍으로 바꾼다. 한 번 쓴 refresh 토큰이 나중에 다시 오면
/// 누가 훔쳐 쓴 것으로 보고 로그인을 끊는다.
pub async fn refresh_session(
    state: &AppState,
    headers: &HeaderMap,
) -> Result<SetCookies, AppError> {
    let presented = token_hash(read_cookie(headers, REFRESH).ok_or(AppError::Unauthorized)?);
    let mut tx = state.db.begin().await?;
    let found: Option<(i64, bool, bool)> = sqlx::query_as(
        "SELECT user_id, refresh_hash = $1, rotated_at > now() - make_interval(secs => $2) \
         FROM sessions WHERE (refresh_hash = $1 OR previous_hash = $1) AND refresh_expires_at > now() \
         FOR UPDATE", // 같은 토큰으로 동시에 오면 차례로 처리한다
    )
    .bind(&presented)
    .bind(f64::from(REUSE_GRACE_SECS))
    .fetch_optional(&mut *tx)
    .await?;
    let (user_id, current, just_rotated) = found.ok_or(AppError::Unauthorized)?;
    if !current && !just_rotated {
        sqlx::query("DELETE FROM sessions WHERE user_id = $1")
            .bind(user_id)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        tracing::warn!(user_id, "이미 쓴 refresh 토큰이 다시 와서 로그인을 끊음");
        return Err(AppError::Unauthorized);
    }
    let tokens = Tokens::new();
    sqlx::query(
        "UPDATE sessions SET access_hash = $2, access_expires_at = now() + make_interval(secs => $3), \
         refresh_hash = $4, refresh_expires_at = now() + make_interval(secs => $5), previous_hash = $6, \
         rotated_at = CASE WHEN $7 THEN now() ELSE rotated_at END WHERE user_id = $1",
    )
    .bind(user_id)
    .bind(token_hash(&tokens.access))
    .bind(f64::from(ACCESS_SECS))
    .bind(token_hash(&tokens.refresh))
    .bind(f64::from(REFRESH_SECS))
    .bind(&presented)
    .bind(current) // 봐주는 시간이 계속 늘어나지 않게, 제대로 바꾼 때만 시각을 새로 적는다
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(tokens.cookies())
}

/// access 토큰이 끝난 뒤에 로그아웃해도 끊기도록 둘 중 하나만 맞아도 지운다
pub async fn end_session(state: &AppState, headers: &HeaderMap) -> Result<SetCookies, AppError> {
    let hash = |name| read_cookie(headers, name).map(token_hash);
    sqlx::query("DELETE FROM sessions WHERE access_hash = $1 OR refresh_hash = $2")
        .bind(hash(ACCESS)) // None은 NULL이 되어 아무것과도 같지 않다
        .bind(hash(REFRESH))
        .execute(&state.db)
        .await?;
    Ok(clear_cookies())
}

pub fn clear_cookies() -> SetCookies {
    AppendHeaders([
        cookie(ACCESS, "", "/", 0),
        cookie(REFRESH, "", REFRESH_PATH, 0),
    ])
}

/// refresh 토큰은 인증 경로로만 보낸다 (다른 요청에 실려 다니지 않게)
const REFRESH_PATH: &str = "/api/v1/auth";

/// HttpOnly = 화면의 자바스크립트가 못 읽는다. Secure = HTTPS에서만 보낸다 (localhost는 예외).
/// SameSite=Lax = 다른 사이트가 보낸 POST에는 붙지 않는다.
fn cookie(name: &str, value: &str, path: &str, max_age: i32) -> (axum::http::HeaderName, String) {
    (
        SET_COOKIE,
        format!("{name}={value}; Path={path}; Max-Age={max_age}; HttpOnly; Secure; SameSite=Lax"),
    )
}

fn read_cookie<'a>(headers: &'a HeaderMap, wanted: &str) -> Option<&'a str> {
    headers
        .get_all(COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(';'))
        .filter_map(|pair| pair.trim().split_once('='))
        .find(|(name, value)| *name == wanted && !value.is_empty())
        .map(|(_, value)| value)
}

fn token_hash(token: &str) -> Vec<u8> {
    Sha256::digest(token.as_bytes()).to_vec()
}

const MAX_FAILURES: u32 = 5;
const WINDOW: Duration = Duration::from_secs(60);
/// 비밀번호 계산은 일부러 느리고 메모리를 쓴다(한 번에 약 19MB). 동시에 이만큼만 한다.
const MAX_HASHING: usize = 4;

/// 비밀번호 대입 공격 막기. 서버 메모리에만 두므로 재시작하면 초기화되고, 서버가 여러 대면 따로 센다.
#[derive(Clone)]
pub struct LoginGuard {
    attempts: Arc<Mutex<HashMap<String, (u32, Instant)>>>,
    hashing: Arc<Semaphore>,
}

impl Default for LoginGuard {
    fn default() -> Self {
        Self {
            attempts: Arc::default(),
            hashing: Arc::new(Semaphore::new(MAX_HASHING)),
        }
    }
}

impl LoginGuard {
    /// 시도 한 번을 센다. 비밀번호를 확인하기 **전에** 불러야 동시에 여러 번 보내도 새지 않는다.
    pub fn attempt(&self, email: &str) -> Result<(), AppError> {
        let now = Instant::now();
        let mut map = self
            .attempts
            .lock()
            .map_err(|_| AppError::Internal("로그인 제한 잠금"))?;
        map.retain(|_, (_, since)| now.duration_since(*since) < WINDOW); // 지난 기록은 버린다
        let (count, since) = map.entry(email.to_string()).or_insert((0, now));
        if *count >= MAX_FAILURES {
            let left = WINDOW.saturating_sub(now.duration_since(*since));
            return Err(AppError::RateLimited(left.as_secs() + 1));
        }
        *count += 1;
        Ok(())
    }

    /// 로그인에 성공하면 그 이메일의 실패 기록을 지운다
    pub fn succeeded(&self, email: &str) {
        if let Ok(mut map) = self.attempts.lock() {
            map.remove(email);
        }
    }

    pub async fn hash_password(&self, password: String) -> Result<String, AppError> {
        self.compute(move || {
            Argon2::default()
                .hash_password(password.as_bytes(), &SaltString::generate(&mut OsRng))
                .map(|h| h.to_string())
                .map_err(|_| AppError::Internal("비밀번호 해시"))
        })
        .await?
    }

    /// `stored`가 None(없는 이메일)이어도 같은 계산을 한다. 응답 시간으로 가입 여부를 알아내지 못하게.
    pub async fn verify_password(
        &self,
        password: String,
        stored: Option<String>,
    ) -> Result<bool, AppError> {
        let Some(stored) = stored else {
            self.hash_password(password).await?;
            return Ok(false);
        };
        self.compute(move || {
            let hash =
                PasswordHash::new(&stored).map_err(|_| AppError::Internal("저장된 해시 형식"))?;
            Ok(Argon2::default()
                .verify_password(password.as_bytes(), &hash)
                .is_ok())
        })
        .await?
    }

    /// 오래 걸리는 계산을 따로 둔 스레드에서 돌린다 (다른 요청이 멈추지 않게)
    async fn compute<T: Send + 'static>(
        &self,
        work: impl FnOnce() -> T + Send + 'static,
    ) -> Result<T, AppError> {
        let _permit = self
            .hashing
            .acquire()
            .await
            .map_err(|_| AppError::Internal("계산 대기열"))?;
        tokio::task::spawn_blocking(work)
            .await
            .map_err(|_| AppError::Internal("비밀번호 계산"))
    }
}
