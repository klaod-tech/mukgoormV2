//! API 서버의 본체. `main.rs`는 실행만 하고, 라우터는 여기서 만든다 (시험에서 그대로 부르기 위해).

pub mod alerts;
pub mod auth;
pub mod config;
pub mod error;
pub mod model_client;
pub mod routes;

use axum::{
    extract::{MatchedPath, Request, State},
    http::{
        header::{CONTENT_TYPE, RETRY_AFTER},
        Method,
    },
    middleware::{self, Next},
    response::Response,
    routing::get,
    routing::post,
    Router,
};
use sqlx::PgPool;
use tower_http::{catch_panic::CatchPanicLayer, cors::CorsLayer, trace::TraceLayer};

use crate::error::ErrorKind;

/// 요청마다 함께 넘어가는 공용 객체. 자바로 치면 스프링 빈(DataSource, RestClient)을 모아 둔 것.
/// `Clone`이지만 안쪽은 공유 포인터라 복사 비용이 거의 없다.
#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub model: model_client::ModelClient,
    /// 장애 알림. 시험에서는 `Alerter::off()`나 메모리로 받는 알리미를 넣는다
    pub alerts: alerts::Alerter,
    /// 로그인 실패 횟수와 비밀번호 계산 동시 실행 제한
    pub login_guard: auth::LoginGuard,
}

/// 이 서버가 여는 경로. contracts/openapi.yaml의 paths와 같아야 한다 (tests/contract.rs가 검사).
pub const ROUTES: &[&str] = &[
    "/health",
    "/api/v1/notes",
    "/api/v1/notes/{id}",
    "/api/v1/summaries",
    "/api/v1/auth/signup",
    "/api/v1/auth/login",
    "/api/v1/auth/refresh",
    "/api/v1/auth/logout",
    "/api/v1/me",
];

pub fn app(state: AppState, cors_origins: &[String]) -> Router {
    let mut router = Router::new()
        .route("/health", get(routes::health::health))
        .route(
            "/api/v1/notes",
            get(routes::notes::list).post(routes::notes::create),
        )
        .route("/api/v1/notes/{id}", get(routes::notes::get))
        .route("/api/v1/summaries", post(routes::summaries::create))
        .route("/api/v1/auth/signup", post(routes::auth::signup))
        .route("/api/v1/auth/login", post(routes::auth::login))
        .route("/api/v1/auth/refresh", post(routes::auth::refresh))
        .route("/api/v1/auth/logout", post(routes::auth::logout))
        .route(
            "/api/v1/me",
            get(routes::auth::me)
                .patch(routes::auth::update)
                .delete(routes::auth::withdraw),
        )
        // route_layer: 경로가 정해진 뒤에 도는 층. 그래서 경로 틀(MatchedPath)을 알 수 있다.
        // 안쪽(CatchPanic)이 먼저 패닉을 500으로 바꾸고, 바깥(알림)이 그 500을 본다.
        .route_layer(CatchPanicLayer::new())
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            alerts_middleware,
        ))
        .with_state(state)
        .layer(TraceLayer::new_for_http());
    if !cors_origins.is_empty() {
        let origins = cors_origins
            .iter()
            // 브라우저가 보내는 출처에는 끝 슬래시가 없다. 주소창에서 복사한 `https://.../`도 받아 준다
            .filter_map(|o| o.trim_end_matches('/').parse().ok())
            .collect::<Vec<_>>();
        router = router.layer(
            CorsLayer::new()
                .allow_origin(origins)
                // 쿠키를 받으려면 "전부 허용(Any)"을 쓸 수 없고 하나씩 적어야 한다
                .allow_credentials(true)
                .allow_methods([Method::GET, Method::POST, Method::PATCH, Method::DELETE])
                .allow_headers([CONTENT_TYPE])
                .expose_headers([RETRY_AFTER]),
        );
    }
    router
}

/// 응답이 5xx면 장애 알림으로 넘긴다. 자바로 치면 서블릿 필터.
/// 실제 경로(`/api/v1/notes/42`)가 아니라 **경로 틀**(`/api/v1/notes/{id}`)만 보낸다 — id·쿼리·본문을 싣지 않기 위해.
pub async fn alerts_middleware(
    State(state): State<AppState>,
    req: Request,
    next: Next,
) -> Response {
    let method = req.method().to_string();
    let route = req
        .extensions()
        .get::<MatchedPath>()
        .map(|p| p.as_str().to_string())
        .unwrap_or_else(|| "(경로 없음)".into());
    let res = next.run(req).await;
    if res.status().is_server_error() {
        let a = &state.alerts;
        let where_ = format!("{method} {route}");
        match res.extensions().get::<ErrorKind>() {
            Some(ErrorKind::DbDown) => alerts::dependency(a, "DB", false, &where_),
            Some(ErrorKind::ModelDown) => alerts::dependency(a, "model", false, &where_),
            Some(ErrorKind::DbError) => alerts::unhandled(a, &method, &route, "DB 오류"),
            Some(ErrorKind::Internal) => alerts::unhandled(a, &method, &route, "내부 오류"),
            // AppError가 아닌 5xx = 코드가 패닉했다 (CatchPanicLayer가 500으로 바꾼 것)
            None => alerts::unhandled(a, &method, &route, "panic"),
        }
    }
    res
}
