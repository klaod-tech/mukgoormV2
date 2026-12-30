//! 로그인의 부품: 비밀번호 해시, 세션 토큰, 로그인한 사용자 확인, 실패 횟수 제한 (ADR 0005).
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

const COOKIE_NAME: &str = "mukgoorm_session";
const SESSION_DAYS: i32 = 30;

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
        let token = session_token(&parts.headers).ok_or(AppError::Unauthorized)?;
        sqlx::query_as::<_, User>(
            "SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id \
             WHERE s.token_hash = $1 AND s.expires_at > now()",
        )
        .bind(token_hash(token))
        .fetch_optional(&state.db)
        .await?
        .ok_or(AppError::Unauthorized)
    }
}

type SetCookie = AppendHeaders<[(axum::http::HeaderName, String); 1]>;

/// 세션을 만들고 쿠키를 돌려준다. DB에는 토큰의 해시만 둔다 (DB가 새도 그 값으로 로그인할 수 없게).
pub async fn start_session(state: &AppState, user_id: i64) -> Result<SetCookie, AppError> {
    let mut bytes = [0u8; 32];
    OsRng.fill_bytes(&mut bytes);
    let token: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    sqlx::query("DELETE FROM sessions WHERE expires_at <= now()")
        .execute(&state.db)
        .await?;
    sqlx::query(
        "INSERT INTO sessions (token_hash, user_id, expires_at) \
         VALUES ($1, $2, now() + make_interval(days => $3))",
    )
    .bind(token_hash(&token))
    .bind(user_id)
    .bind(SESSION_DAYS)
    .execute(&state.db)
    .await?;
    Ok(cookie(&token, i64::from(SESSION_DAYS) * 24 * 3600))
}

pub async fn end_session(state: &AppState, headers: &HeaderMap) -> Result<SetCookie, AppError> {
    if let Some(token) = session_token(headers) {
        sqlx::query("DELETE FROM sessions WHERE token_hash = $1")
            .bind(token_hash(token))
            .execute(&state.db)
            .await?;
    }
    Ok(clear_cookie())
}

pub fn clear_cookie() -> SetCookie {
    cookie("", 0)
}

/// HttpOnly = 화면의 자바스크립트가 못 읽는다. Secure = HTTPS에서만 보낸다 (localhost는 예외).
/// SameSite=Lax = 다른 사이트가 보낸 POST에는 붙지 않는다.
fn cookie(value: &str, max_age: i64) -> SetCookie {
    AppendHeaders([(
        SET_COOKIE,
        format!("{COOKIE_NAME}={value}; Path=/; Max-Age={max_age}; HttpOnly; Secure; SameSite=Lax"),
    )])
}

fn session_token(headers: &HeaderMap) -> Option<&str> {
    headers
        .get_all(COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(';'))
        .filter_map(|pair| pair.trim().split_once('='))
        .find(|(name, value)| *name == COOKIE_NAME && !value.is_empty())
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
