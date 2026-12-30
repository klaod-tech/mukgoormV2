use axum::{extract::State, http::StatusCode, Json};
use serde_json::{json, Value};

use crate::AppState;

/// GET /health — DB가 안 되면 503. 모델 서비스가 죽어도 API는 200을 주고 `model: "down"`으로 알린다.
pub async fn health(State(state): State<AppState>) -> (StatusCode, Json<Value>) {
    let db_ok = sqlx::query("SELECT 1").execute(&state.db).await.is_ok();
    let model_ok = state.model.is_up().await;
    // Docker HEALTHCHECK가 10초마다 부르므로, 끊김·회복을 여기서 알아챈다
    crate::alerts::dependency(&state.alerts, "DB", db_ok, "GET /health");
    crate::alerts::dependency(&state.alerts, "model", model_ok, "GET /health");
    let status = if db_ok {
        StatusCode::OK
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    };
    let word = |ok: bool| if ok { "ok" } else { "down" };
    (
        status,
        Json(json!({ "status": word(db_ok), "db": word(db_ok), "model": word(model_ok) })),
    )
}
