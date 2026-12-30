//! API 시험. `#[sqlx::test]`가 시험마다 **새 빈 DB**를 만들고 migrations를 적용한 뒤 끝나면 지운다.
//! 실행: DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres cargo test
//! 모델 서비스는 가짜 서버를 띄워 대신한다 (Python 없이 돈다).

mod common;

use api::{app, model_client::ModelClient, AppState};
use axum::{body::Body, http::Request, routing::get, routing::post, Json, Router};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use sqlx::PgPool;
use tower::ServiceExt; // .oneshot(): 라우터에 요청 하나를 바로 넣어 보는 함수 (MockMvc와 비슷)

/// 가짜 모델 서버를 임의 포트에 띄우고 주소를 돌려준다
async fn fake_model() -> String {
    let router = Router::new()
        .route("/health", get(|| async { "ok" }))
        .route(
            "/v1/summarize",
            post(|Json(v): Json<Value>| async move {
                let n = v["max_sentences"].as_u64().unwrap();
                Json(json!({ "summary": format!("요약({n})"), "model": "fake-model" }))
            }),
        );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
    format!("http://{addr}")
}

fn state(db: PgPool, model_url: &str) -> AppState {
    AppState {
        db,
        model: ModelClient::new(model_url),
        alerts: api::alerts::Alerter::off(),
        login_guard: Default::default(),
    }
}

async fn call(router: Router, method: &str, uri: &str, body: Option<Value>) -> (u16, Value) {
    let mut req = Request::builder()
        .method(method)
        .uri(uri)
        .header("cookie", common::COOKIE);
    let body = match body {
        Some(v) => {
            req = req.header("content-type", "application/json");
            Body::from(v.to_string())
        }
        None => Body::empty(),
    };
    let res = router.oneshot(req.body(body).unwrap()).await.unwrap();
    let status = res.status().as_u16();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    (
        status,
        serde_json::from_slice(&bytes).unwrap_or(Value::Null),
    )
}

#[sqlx::test(migrations = "./migrations")]
async fn health_reports_db_and_model(db: PgPool) {
    let model = fake_model().await;
    let (s, v) = call(app(state(db.clone(), &model), &[]), "GET", "/health", None).await;
    assert_eq!(
        (s, v["db"].as_str(), v["model"].as_str()),
        (200, Some("ok"), Some("ok"))
    );

    // 모델이 죽어도 API는 200, model만 down
    let (s, v) = call(
        app(state(db, "http://127.0.0.1:1"), &[]),
        "GET",
        "/health",
        None,
    )
    .await;
    assert_eq!((s, v["model"].as_str()), (200, Some("down")));
}

#[sqlx::test(migrations = "./migrations")]
async fn notes_create_list_get(db: PgPool) {
    common::sign_in(&db).await;
    let r = app(state(db, "http://127.0.0.1:1"), &[]);
    let (s, created) = call(
        r.clone(),
        "POST",
        "/api/v1/notes",
        Some(json!({"title": " 첫 메모 ", "body": "본문"})),
    )
    .await;
    assert_eq!(s, 201);
    assert_eq!(created["title"], "첫 메모"); // 앞뒤 공백 제거

    let (s, list) = call(r.clone(), "GET", "/api/v1/notes", None).await;
    assert_eq!((s, list.as_array().unwrap().len()), (200, 1));

    let id = created["id"].as_i64().unwrap();
    let (s, one) = call(r.clone(), "GET", &format!("/api/v1/notes/{id}"), None).await;
    assert_eq!((s, one["body"].as_str()), (200, Some("본문")));

    let (s, err) = call(r, "GET", "/api/v1/notes/999999", None).await;
    assert_eq!((s, err["error"]["code"].as_str()), (404, Some("NOT_FOUND")));
}

#[sqlx::test(migrations = "./migrations")]
async fn note_title_is_validated(db: PgPool) {
    common::sign_in(&db).await;
    let r = app(state(db, "http://127.0.0.1:1"), &[]);
    let (s, err) = call(
        r,
        "POST",
        "/api/v1/notes",
        Some(json!({"title": "   ", "body": "x"})),
    )
    .await;
    assert_eq!(
        (s, err["error"]["code"].as_str()),
        (422, Some("VALIDATION_ERROR"))
    );
}

#[sqlx::test(migrations = "./migrations")]
async fn summary_calls_model_service(db: PgPool) {
    common::sign_in(&db).await;
    let model = fake_model().await;
    let r = app(state(db, &model), &[]);
    let (_, note) = call(
        r.clone(),
        "POST",
        "/api/v1/notes",
        Some(json!({"title": "t", "body": "가. 나. 다."})),
    )
    .await;
    let (s, v) = call(
        r,
        "POST",
        "/api/v1/summaries",
        Some(json!({"note_id": note["id"], "max_sentences": 1})),
    )
    .await;
    assert_eq!(s, 200);
    assert_eq!(
        (v["summary"].as_str(), v["model"].as_str()),
        (Some("요약(1)"), Some("fake-model"))
    );
}

#[sqlx::test(migrations = "./migrations")]
async fn summary_returns_503_when_model_is_down(db: PgPool) {
    common::sign_in(&db).await;
    let r = app(state(db, "http://127.0.0.1:1"), &[]);
    let (_, note) = call(
        r.clone(),
        "POST",
        "/api/v1/notes",
        Some(json!({"title": "t", "body": "b"})),
    )
    .await;
    let (s, v) = call(
        r,
        "POST",
        "/api/v1/summaries",
        Some(json!({"note_id": note["id"]})),
    )
    .await;
    assert_eq!(
        (s, v["error"]["code"].as_str()),
        (503, Some("MODEL_UNAVAILABLE"))
    );
}

/// 입력 문제는 422로 답한다. 503이면 "모델 장애" 알림이 잘못 나간다.
#[sqlx::test(migrations = "./migrations")]
async fn unusable_text_is_input_error_not_model_failure(db: PgPool) {
    common::sign_in(&db).await;
    let r = app(state(db, "http://127.0.0.1:1"), &[]); // 모델을 부르면 503이 된다
    for (text, expected) in [
        (String::new(), 422),
        (" \n ".into(), 422),
        ("가".repeat(20_001), 422),
        ("가".repeat(20_000), 503),
    ] {
        let body = json!({"title": "t", "body": text});
        let (_, note) = call(r.clone(), "POST", "/api/v1/notes", Some(body)).await;
        let body = json!({"note_id": note["id"]});
        let (s, _) = call(r.clone(), "POST", "/api/v1/summaries", Some(body)).await;
        assert_eq!(s, expected);
    }
}

#[sqlx::test(migrations = "./migrations")]
async fn malformed_note_uses_common_error_format(db: PgPool) {
    common::sign_in(&db).await;
    let r = app(state(db, "http://127.0.0.1:1"), &[]);
    for body in [
        json!({"title": "a\u{0}b", "body": "x"}),
        json!({"title": "a", "body": "x\u{0}"}),
        json!({"title": "a"}),
    ] {
        let (s, v) = call(r.clone(), "POST", "/api/v1/notes", Some(body)).await;
        assert_eq!(
            (s, v["error"]["code"].as_str()),
            (422, Some("VALIDATION_ERROR"))
        );
    }
}

/// 로그인 없이 되는 것은 상태 확인과 가입·로그인·로그아웃뿐이다 (ADR 0006).
/// 경로를 새로 만들고 로그인을 빠뜨리면 여기서 걸린다.
#[sqlx::test(migrations = "./migrations")]
async fn every_other_route_needs_login(db: PgPool) {
    let open = [
        "/health",
        "/api/v1/auth/signup",
        "/api/v1/auth/login",
        "/api/v1/auth/logout",
    ];
    let r = app(state(db.clone(), "http://127.0.0.1:1"), &[]); // sign_in을 부르지 않아 쿠키가 가짜다
    for route in api::ROUTES.iter().filter(|p| !open.contains(p)) {
        let uri = route.replace("{id}", "1");
        for method in ["GET", "POST", "PUT", "PATCH", "DELETE"] {
            let body = json!({"title": "t", "body": "b", "note_id": 1, "name": "n"});
            let (s, _) = call(r.clone(), method, &uri, Some(body)).await;
            assert!(s == 401 || s == 405, "{method} {route} → {s}"); // 405 = 없는 메서드
        }
    }
    let (notes,): (i64,) = sqlx::query_as("SELECT count(*) FROM notes")
        .fetch_one(&db)
        .await
        .unwrap();
    assert_eq!(notes, 0);
}
