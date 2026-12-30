//! 회원가입, 로그인, 로그아웃, 내 계정. 계약: contracts/openapi.yaml

use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    Json,
};
use serde::Deserialize;

use crate::{
    auth::{clear_cookies, end_session, refresh_session, start_session, User},
    error::AppError,
    routes::Body,
    AppState,
};

// 비밀번호가 로그에 찍히지 않도록 아래 구조체에는 Debug를 붙이지 않는다
#[derive(Deserialize)]
pub struct Signup {
    email: String,
    name: String,
    password: String,
}

#[derive(Deserialize)]
pub struct Login {
    email: String,
    password: String,
}

#[derive(Deserialize)]
pub struct UserUpdate {
    name: String,
}

fn invalid<T>(message: &str) -> Result<T, AppError> {
    Err(AppError::Validation(message.into()))
}

/// 앞뒤 공백을 떼고 소문자로 맞춘다 (`A@b.kr`과 `a@b.kr`은 같은 계정)
fn normalize(email: &str) -> String {
    email.trim().to_lowercase()
}

fn valid_email(raw: &str) -> Result<String, AppError> {
    let email = normalize(raw);
    let shape = email.split_once('@').is_some_and(|(local, domain)| {
        !local.is_empty()
            && !domain.contains('@')
            && domain
                .split_once('.')
                .is_some_and(|(a, b)| !a.is_empty() && !b.is_empty())
    });
    if !shape
        || email.chars().count() > 254
        || email.chars().any(|c| c.is_whitespace() || c.is_control())
    {
        return invalid("이메일 형식이 맞지 않습니다");
    }
    Ok(email)
}

fn valid_name(raw: &str) -> Result<String, AppError> {
    let name = raw.trim();
    if name.is_empty() || name.chars().count() > 30 || name.chars().any(char::is_control) {
        return invalid("이름은 1~30자여야 합니다");
    }
    Ok(name.to_string())
}

pub async fn signup(
    State(state): State<AppState>,
    Body(input): Body<Signup>,
) -> Result<impl IntoResponse, AppError> {
    let email = valid_email(&input.email)?;
    let name = valid_name(&input.name)?;
    if !(12..=72).contains(&input.password.chars().count()) {
        return invalid("비밀번호는 12~72자여야 합니다");
    }
    let hash = state.login_guard.hash_password(input.password).await?;
    // 먼저 조회하지 않고 바로 넣는다. 동시에 같은 이메일로 가입해도 UNIQUE가 하나만 통과시킨다
    let user = sqlx::query_as::<_, User>(
        "INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) RETURNING id, email, name",
    )
    .bind(&email)
    .bind(&name)
    .bind(&hash)
    .fetch_one(&state.db)
    .await
    .map_err(|e| match &e {
        sqlx::Error::Database(d) if d.is_unique_violation() => AppError::EmailTaken,
        _ => AppError::Db(e),
    })?;
    let cookie = start_session(&state, user.id).await?;
    Ok((StatusCode::CREATED, cookie, Json(user)))
}

pub async fn login(
    State(state): State<AppState>,
    Body(input): Body<Login>,
) -> Result<impl IntoResponse, AppError> {
    // 형식이 틀린 이메일은 가입돼 있을 수 없다. DB와 실패 기록까지 보내지 않는다
    let email = valid_email(&input.email).map_err(|_| AppError::InvalidCredentials)?;
    state.login_guard.attempt(&email)?;
    let found: Option<(i64, String, String)> =
        sqlx::query_as("SELECT id, name, password_hash FROM users WHERE email = $1")
            .bind(&email)
            .fetch_optional(&state.db)
            .await?;
    let stored = found.as_ref().map(|(_, _, hash)| hash.clone());
    let ok = state
        .login_guard
        .verify_password(input.password, stored)
        .await?;
    let Some((id, name, _)) = found.filter(|_| ok) else {
        return Err(AppError::InvalidCredentials);
    };
    state.login_guard.succeeded(&email);
    let cookie = start_session(&state, id).await?;
    Ok((cookie, Json(User { id, email, name })))
}

pub async fn refresh(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, AppError> {
    Ok((
        StatusCode::NO_CONTENT,
        refresh_session(&state, &headers).await?,
    ))
}

pub async fn logout(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, AppError> {
    Ok((StatusCode::NO_CONTENT, end_session(&state, &headers).await?))
}

pub async fn me(user: User) -> Json<User> {
    Json(user)
}

pub async fn update(
    State(state): State<AppState>,
    user: User,
    Body(input): Body<UserUpdate>,
) -> Result<Json<User>, AppError> {
    let name = valid_name(&input.name)?;
    sqlx::query("UPDATE users SET name = $1 WHERE id = $2")
        .bind(&name)
        .bind(user.id)
        .execute(&state.db)
        .await?;
    Ok(Json(User { name, ..user })) // ..user = 나머지 칸은 user에서 그대로 옮긴다
}

/// 세션은 `ON DELETE CASCADE`로 함께 지워진다
pub async fn withdraw(
    State(state): State<AppState>,
    user: User,
) -> Result<impl IntoResponse, AppError> {
    sqlx::query("DELETE FROM users WHERE id = $1")
        .bind(user.id)
        .execute(&state.db)
        .await?;
    Ok((StatusCode::NO_CONTENT, clear_cookies()))
}
