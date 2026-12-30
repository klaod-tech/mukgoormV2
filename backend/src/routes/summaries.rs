//! 예시 기능: 메모를 모델 서비스로 요약한다. Rust API → Python 모델 서비스 호출의 본보기.

use axum::{extract::State, Json};
use serde::{Deserialize, Serialize};

use crate::{
    auth::User,
    error::AppError,
    routes::{notes, Body},
    AppState,
};

/// contracts/model.openapi.yaml의 text maxLength
const MAX_TEXT: usize = 20_000;

#[derive(Deserialize)]
pub struct SummaryCreate {
    pub note_id: i64,
    pub max_sentences: Option<u8>, // 안 보내면 None → 기본 2
}

#[derive(Serialize)]
pub struct Summary {
    pub note_id: i64,
    pub summary: String,
    pub model: String,
}

pub async fn create(
    State(state): State<AppState>,
    _user: User,
    Body(input): Body<SummaryCreate>,
) -> Result<Json<Summary>, AppError> {
    let max = input.max_sentences.unwrap_or(2);
    if !(1..=10).contains(&max) {
        return Err(AppError::Validation(
            "max_sentences는 1~10이어야 합니다".into(),
        ));
    }
    let note = notes::find(&state, input.note_id).await?;
    // 모델이 거절할 글은 부르기 전에 막는다. 안 그러면 입력 문제인데 "모델 장애"로 알림이 간다
    if note.body.trim().is_empty() || note.body.chars().count() > MAX_TEXT {
        return Err(AppError::Validation(
            "요약할 메모의 본문은 1~20000자여야 합니다".into(),
        ));
    }
    let out = state.model.summarize(&note.body, max).await?;
    crate::alerts::dependency(&state.alerts, "model", true, "POST /api/v1/summaries"); // 다시 되면 회복 알림
    Ok(Json(Summary {
        note_id: note.id,
        summary: out.summary,
        model: out.model,
    }))
}
