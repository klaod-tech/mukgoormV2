use api::{alerts, alerts::Alerter, app, config::Config, model_client::ModelClient, AppState};
use sqlx::postgres::PgPoolOptions;

#[tokio::main] // 비동기 main. 자바의 public static void main + 스레드 풀 준비를 한 번에
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .init();

    let config = Config::from_env().unwrap_or_else(|e| panic!("설정 오류: {e}"));
    let db = PgPoolOptions::new()
        .max_connections(10)
        .connect(&config.database_url)
        .await
        .expect("DB 연결 실패");
    // migrations/*.sql을 순서대로 적용 (Flyway와 같은 역할). 파일은 컴파일할 때 바이너리에 들어간다
    sqlx::migrate!("./migrations")
        .run(&db)
        .await
        .expect("마이그레이션 실패");

    let alerter = Alerter::from_config(&config);
    let state = AppState {
        db,
        model: ModelClient::new(&config.model_url),
        alerts: alerter.clone(),
        login_guard: Default::default(),
    };
    let listener = tokio::net::TcpListener::bind(("0.0.0.0", config.port))
        .await
        .expect("포트 열기 실패");
    tracing::info!(port = config.port, model = %config.model_url, "api 시작");
    alerts::server_started(&alerter);
    axum::serve(listener, app(state, &config.cors_origins))
        .with_graceful_shutdown(shutdown_signal()) // Ctrl+C·docker stop이 오면 받던 요청을 마치고 끝낸다
        .await
        .expect("서버 오류");
    alerts::server_stopping(&alerter).await; // 종료 알림은 보낼 때까지 기다린다
}

/// Ctrl+C 또는 SIGTERM(docker stop)을 기다린다
async fn shutdown_signal() {
    let ctrl_c = async { tokio::signal::ctrl_c().await.expect("Ctrl+C 처리기") };
    #[cfg(unix)]
    let term = async {
        tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
            .expect("SIGTERM 처리기")
            .recv()
            .await;
    };
    #[cfg(not(unix))]
    let term = std::future::pending::<()>();
    tokio::select! { _ = ctrl_c => {}, _ = term => {} }
    tracing::info!("종료 신호 받음");
}
