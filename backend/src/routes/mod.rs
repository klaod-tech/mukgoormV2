pub mod auth;
pub mod health;
pub mod notes;
pub mod summaries;

use crate::error::AppError;

/// `axum::Json`과 같지만, 형식이 틀렸을 때도 공통 오류 형식(422)으로 답한다. 요청 본문은 이것으로 받는다.
#[derive(axum::extract::FromRequest)]
#[from_request(via(axum::Json), rejection(AppError))]
pub struct Body<T>(pub T);
