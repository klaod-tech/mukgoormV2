//! 공통 오류 형식. 모든 오류는 `{"error": {"code": "...", "message": "..."}}`로 나간다 (contracts/openapi.yaml `Error`).
//! 자바로 치면 `@ControllerAdvice` + 예외 클래스들을 enum 하나로 모은 것.

use axum::{
    extract::rejection::JsonRejection,
    http::{header::RETRY_AFTER, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde_json::json;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("{0}")]
    Validation(String),
    #[error("로그인이 필요합니다")]
    Unauthorized,
    /// 이메일이 없는 것과 비밀번호가 틀린 것을 구분해 주지 않는다 (가입 여부가 드러나지 않게)
    #[error("이메일이나 비밀번호가 맞지 않습니다")]
    InvalidCredentials,
    #[error("이미 가입한 이메일입니다")]
    EmailTaken,
    /// 한 계정은 한 곳에서만. 기존 로그인을 끊었고, 한 번 더 로그인하면 들어간다 (ADR 0007)
    #[error("이미 로그인된 아이디입니다. 다시 로그인 해주세요")]
    AlreadyLoggedIn,
    /// 남은 초. 응답의 Retry-After 헤더로도 나간다
    #[error("요청이 너무 잦습니다. {0}초 뒤에 다시 시도하세요")]
    RateLimited(u64),
    /// 일어나면 안 되는 서버 안쪽 오류. 설명은 로그에만 남긴다
    #[error("서버 내부 오류")]
    Internal(&'static str),
    #[error("{0}을(를) 찾을 수 없습니다")]
    NotFound(&'static str),
    /// 모델 서비스가 죽었거나 응답이 늦다. API는 살아 있고 이 기능만 503 (운영 원칙: 서버 없이 되는 기능은 계속)
    #[error("모델 서비스를 쓸 수 없습니다")]
    ModelUnavailable,
    #[error("DB 오류")]
    Db(#[from] sqlx::Error), // #[from] = sqlx 오류를 `?`로 던지면 자동으로 이 칸으로 바뀜
}

/// 응답에 몰래 붙여 두는 "무슨 종류의 오류였나" 표시. 장애 알림 미들웨어(`alerts_middleware`)가 읽는다.
/// 응답 본문에는 나가지 않는다.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum ErrorKind {
    /// DB에 닿지 못함 (연결·시간 초과) → "DB 연결 끊김" 상태 알림
    DbDown,
    /// 그 밖의 DB 오류 (쿼리 잘못 등) → 500 오류 알림
    DbError,
    /// 모델 서비스를 부르지 못함 → "model 연결 끊김" 상태 알림
    ModelDown,
    /// 그 밖의 서버 내부 오류 → 500 오류 알림
    Internal,
}

impl AppError {
    pub fn kind(&self) -> Option<ErrorKind> {
        match self {
            AppError::Db(
                sqlx::Error::PoolTimedOut
                | sqlx::Error::PoolClosed
                | sqlx::Error::Io(_)
                | sqlx::Error::Tls(_),
            ) => Some(ErrorKind::DbDown),
            AppError::Db(_) => Some(ErrorKind::DbError),
            AppError::ModelUnavailable => Some(ErrorKind::ModelDown),
            AppError::Internal(_) => Some(ErrorKind::Internal),
            _ => None,
        }
    }
}

/// 요청 본문이 JSON이 아니거나 칸이 빠졌을 때도 같은 오류 형식으로 답한다
impl From<JsonRejection> for AppError {
    fn from(_: JsonRejection) -> Self {
        AppError::Validation("요청 본문의 형식이 맞지 않습니다".into())
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let kind = self.kind();
        let (status, code) = match &self {
            AppError::Validation(_) => (StatusCode::UNPROCESSABLE_ENTITY, "VALIDATION_ERROR"),
            AppError::Unauthorized => (StatusCode::UNAUTHORIZED, "UNAUTHORIZED"),
            AppError::InvalidCredentials => (StatusCode::UNAUTHORIZED, "INVALID_CREDENTIALS"),
            AppError::EmailTaken => (StatusCode::CONFLICT, "EMAIL_TAKEN"),
            AppError::AlreadyLoggedIn => (StatusCode::CONFLICT, "ALREADY_LOGGED_IN"),
            AppError::RateLimited(_) => (StatusCode::TOO_MANY_REQUESTS, "RATE_LIMITED"),
            AppError::Internal(what) => {
                tracing::error!(what, "서버 내부 오류");
                (StatusCode::INTERNAL_SERVER_ERROR, "INTERNAL_ERROR")
            }
            AppError::NotFound(_) => (StatusCode::NOT_FOUND, "NOT_FOUND"),
            AppError::ModelUnavailable => (StatusCode::SERVICE_UNAVAILABLE, "MODEL_UNAVAILABLE"),
            AppError::Db(e) => {
                tracing::error!(error = %e, "DB 오류"); // 자세한 내용은 로그에만. 응답에는 싣지 않는다
                (StatusCode::INTERNAL_SERVER_ERROR, "INTERNAL_ERROR")
            }
        };
        let message = match &self {
            AppError::Db(_) | AppError::Internal(_) => "서버 오류".to_string(),
            other => other.to_string(),
        };
        let mut res = (
            status,
            Json(json!({ "error": { "code": code, "message": message } })),
        )
            .into_response();
        if let AppError::RateLimited(secs) = &self {
            res.headers_mut().insert(RETRY_AFTER, (*secs).into());
        }
        if let Some(k) = kind {
            res.extensions_mut().insert(k);
        }
        res
    }
}
