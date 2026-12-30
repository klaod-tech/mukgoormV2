//! 장애 알림 시험 (`docs/08_CICD_규칙.md` 7절). **실제로 보내지 않는다** — 메모리로 받아 "보내려 한 내용"만 본다.
//! 환경변수를 읽지 않으므로 개발자 `.env`에 알림을 켜 두어도 시험이 팀 대화방으로 새지 않는다.

mod common;

use std::{
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex,
    },
    time::Duration,
};

use api::{
    alerts::{self, Alerter, Sink},
    app,
    config::Config,
    model_client::ModelClient,
    AppState,
};
use axum::{body::Body, http::Request, middleware, routing::get, Router};
use sqlx::PgPool;
use tower::ServiceExt;
use tower_http::catch_panic::CatchPanicLayer;

type Box_ = Arc<Mutex<Vec<String>>>;

/// 메모리로 받는 알리미 + 손으로 움직이는 시계(초)
fn memory_alerter() -> (Alerter, Box_, Arc<AtomicU64>) {
    let sent: Box_ = Arc::default();
    let secs = Arc::new(AtomicU64::new(1000));
    let s2 = secs.clone();
    let a = Alerter::new(
        Sink::Memory(sent.clone()),
        Duration::from_secs(3600),
        "test-api",
        Arc::new(move || Duration::from_secs(s2.load(Ordering::SeqCst))),
    );
    (a, sent, secs)
}

fn texts(b: &Box_) -> Vec<String> {
    b.lock().unwrap().clone()
}

#[test]
fn off_sends_nothing() {
    let a = Alerter::off();
    assert!(!a.enabled());
    assert!(!a.error("k", "x"));
    assert!(!a.state("server", "up", "🟢", "서버 시작"));
}

#[test]
fn enabled_without_webhook_is_off() {
    let mut c = Config {
        database_url: String::new(),
        model_url: String::new(),
        port: 0,
        cors_origins: vec![],
        service_name: "t".into(),
        alert_enabled: true,
        alert_webhook_url: None,
        alert_min_interval: Duration::from_secs(3600),
        alert_timeout: Duration::from_secs(3),
    };
    assert!(!Alerter::from_config(&c).enabled());
    c.alert_webhook_url = Some("https://discord.example/api/webhooks/test".into());
    c.alert_enabled = false;
    assert!(
        !Alerter::from_config(&c).enabled(),
        "웹후크가 있어도 ALERT_ENABLED가 아니면 꺼짐"
    );
}

#[test]
fn same_error_once_per_interval_with_count() {
    let (a, sent, secs) = memory_alerter();
    for _ in 0..5 {
        alerts::unhandled(&a, "GET", "/x/{id}", "panic");
    }
    assert_eq!(texts(&sent).len(), 1);
    secs.fetch_add(3599, Ordering::SeqCst);
    alerts::unhandled(&a, "GET", "/x/{id}", "panic");
    assert_eq!(texts(&sent).len(), 1);
    secs.fetch_add(2, Ordering::SeqCst);
    alerts::unhandled(&a, "GET", "/x/{id}", "panic");
    let t = texts(&sent);
    assert_eq!(t.len(), 2);
    assert!(t[1].contains("같은 오류 5번 더"), "{}", t[1]);
}

#[test]
fn new_error_kind_is_sent_immediately() {
    let (a, sent, _) = memory_alerter();
    alerts::unhandled(&a, "GET", "/a", "panic");
    alerts::unhandled(&a, "GET", "/a", "DB 오류");
    alerts::unhandled(&a, "POST", "/a", "panic");
    assert_eq!(texts(&sent).len(), 3);
}

#[test]
fn dependency_down_once_then_recovery_once() {
    let (a, sent, _) = memory_alerter();
    alerts::dependency(&a, "DB", true, "GET /health"); // 처음부터 정상: 알림 없음
    for _ in 0..3 {
        alerts::dependency(&a, "DB", false, "GET /health");
    }
    alerts::dependency(&a, "DB", true, "GET /health");
    alerts::dependency(&a, "DB", true, "GET /health");
    let t = texts(&sent);
    assert_eq!(t.len(), 2, "{t:?}");
    assert!(t[0].contains("🔴 DB 연결 끊김") && t[1].contains("🟢 DB 연결 회복"));
    assert!(t[0].starts_with("**test-api**"), "서비스 이름이 맨 앞");
}

#[tokio::test]
async fn start_and_stop_are_sent_once() {
    let (a, sent, _) = memory_alerter();
    alerts::server_started(&a);
    alerts::server_started(&a);
    alerts::server_stopping(&a).await;
    let t = texts(&sent);
    assert_eq!(t.len(), 2);
    assert!(t[0].contains("🟢 서버 시작") && t[1].contains("⚪ 서버 정상 종료"));
}

async fn status(router: Router, method: &str, uri: &str, body: Option<&str>) -> u16 {
    let mut req = Request::builder()
        .method(method)
        .uri(uri)
        .header("cookie", common::COOKIE);
    if body.is_some() {
        req = req.header("content-type", "application/json");
    }
    let body = body
        .map(|b| Body::from(b.to_string()))
        .unwrap_or_else(Body::empty);
    router
        .oneshot(req.body(body).unwrap())
        .await
        .unwrap()
        .status()
        .as_u16()
}

#[sqlx::test(migrations = "./migrations")]
async fn model_down_alert_once_then_recovery_via_health(db: PgPool) {
    common::sign_in(&db).await;
    let (a, sent, _) = memory_alerter();
    let down = app(
        AppState {
            db: db.clone(),
            model: ModelClient::new("http://127.0.0.1:1"),
            alerts: a.clone(),
            login_guard: Default::default(),
        },
        &[],
    );
    let note = r#"{"title":"t","body":"가. 나."}"#;
    assert_eq!(
        status(down.clone(), "POST", "/api/v1/notes", Some(note)).await,
        201
    );
    for _ in 0..3 {
        let code = status(
            down.clone(),
            "POST",
            "/api/v1/summaries",
            Some(r#"{"note_id":1}"#),
        )
        .await;
        assert_eq!(code, 503);
    }
    // 모델이 다시 살아남 → /health가 회복을 알린다
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move {
        axum::serve(
            listener,
            Router::new().route("/health", get(|| async { "ok" })),
        )
        .await
        .unwrap()
    });
    let up = app(
        AppState {
            db,
            model: ModelClient::new(&url),
            alerts: a,
            login_guard: Default::default(),
        },
        &[],
    );
    assert_eq!(status(up, "GET", "/health", None).await, 200);

    let t = texts(&sent);
    assert_eq!(t.len(), 2, "{t:?}");
    assert!(
        t[0].contains("model 연결 끊김 (POST /api/v1/summaries에서 감지)"),
        "{}",
        t[0]
    );
    assert!(t[1].contains("model 연결 회복"), "{}", t[1]);
}

#[sqlx::test(migrations = "./migrations")]
async fn db_down_is_reported_as_dependency(db: PgPool) {
    let (a, sent, _) = memory_alerter();
    let r = app(
        AppState {
            db: db.clone(),
            model: ModelClient::new("http://127.0.0.1:1"),
            alerts: a,
            login_guard: Default::default(),
        },
        &[],
    );
    db.close().await; // DB 연결을 끊은 것과 같은 상황
    assert_eq!(status(r, "GET", "/api/v1/notes", None).await, 500);
    let t = texts(&sent);
    assert_eq!(t.len(), 1, "{t:?}");
    assert!(
        t[0].contains("DB 연결 끊김 (GET /api/v1/notes에서 감지)"),
        "{}",
        t[0]
    );
}

#[sqlx::test(migrations = "./migrations")]
async fn panic_sends_route_template_without_values(db: PgPool) {
    let (a, sent, _) = memory_alerter();
    let state = AppState {
        db,
        model: ModelClient::new("http://127.0.0.1:1"),
        alerts: a,
        login_guard: Default::default(),
    };
    let r = Router::new()
        .route(
            "/boom/{id}",
            get(|| async {
                panic!("secret-value");
                #[allow(unreachable_code)]
                ""
            }),
        )
        .route_layer(CatchPanicLayer::new())
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            api::alerts_middleware,
        ))
        .with_state(state);
    assert_eq!(
        status(r, "GET", "/boom/T-123?token=abc&student=kim", None).await,
        500
    );
    let t = texts(&sent);
    assert_eq!(t.len(), 1, "{t:?}");
    assert!(t[0].contains("`GET /boom/{id}` — panic"), "{}", t[0]);
    for leaked in ["T-123", "token", "abc", "kim", "secret-value"] {
        assert!(!t[0].contains(leaked), "알림에 {leaked}가 들어감: {}", t[0]);
    }
}

#[sqlx::test(migrations = "./migrations")]
async fn client_errors_are_not_alerted(db: PgPool) {
    common::sign_in(&db).await;
    let (a, sent, _) = memory_alerter();
    let r = app(
        AppState {
            db,
            model: ModelClient::new("http://127.0.0.1:1"),
            alerts: a,
            login_guard: Default::default(),
        },
        &[],
    );
    assert_eq!(
        status(r.clone(), "GET", "/api/v1/notes/999", None).await,
        404
    );
    assert_eq!(
        status(
            r,
            "POST",
            "/api/v1/notes",
            Some(r#"{"title":"","body":"x"}"#)
        )
        .await,
        422
    );
    assert!(texts(&sent).is_empty());
}
