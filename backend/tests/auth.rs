//! 로그인 시험 (ADR 0007). "되는 것"과 "막혀야 하는 것"을 함께 본다.

use api::{alerts::Alerter, app, model_client::ModelClient, AppState};
use axum::{
    body::Body,
    http::{header, Request, Response},
    Router,
};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use sqlx::PgPool;
use tower::ServiceExt;

const PASSWORD: &str = "correct-horse-1";

fn router(db: &PgPool) -> Router {
    let state = AppState {
        db: db.clone(),
        model: ModelClient::new("http://127.0.0.1:1"),
        alerts: Alerter::off(),
        login_guard: Default::default(),
    };
    app(state, &["https://web.example/".to_string()])
}

async fn send(r: &Router, method: &str, uri: &str, cookie: &str, body: Value) -> Response<Body> {
    let req = Request::builder()
        .method(method)
        .uri(uri)
        .header(header::COOKIE, cookie)
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(body.to_string()))
        .unwrap();
    r.clone().oneshot(req).await.unwrap()
}

async fn json_of(res: Response<Body>) -> Value {
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    serde_json::from_slice(&bytes).unwrap()
}

/// 브라우저가 다음 요청에 붙일 쿠키 2개 (`mukgoorm_access=...; mukgoorm_refresh=...`)
fn cookie_of(res: &Response<Body>) -> String {
    let all = res.headers().get_all(header::SET_COOKIE).iter();
    all.map(|v| v.to_str().unwrap().split(';').next().unwrap())
        .collect::<Vec<_>>()
        .join("; ")
}

async fn refresh(r: &Router, cookie: &str) -> Response<Body> {
    send(r, "POST", "/api/v1/auth/refresh", cookie, Value::Null).await
}

async fn signup(r: &Router, email: &str) -> Response<Body> {
    let body = json!({"email": email, "name": "구름", "password": PASSWORD});
    send(r, "POST", "/api/v1/auth/signup", "", body).await
}

async fn login(r: &Router, email: &str, password: &str) -> Response<Body> {
    let body = json!({"email": email, "password": password});
    send(r, "POST", "/api/v1/auth/login", "", body).await
}

async fn me_status(r: &Router, cookie: &str) -> u16 {
    let res = send(r, "GET", "/api/v1/me", cookie, Value::Null).await;
    res.status().as_u16()
}

#[sqlx::test(migrations = "./migrations")]
async fn signup_signs_in_and_stores_only_hashes(db: PgPool) {
    let r = router(&db);
    let res = signup(&r, " New@Example.com ").await;
    assert_eq!(res.status(), 201);
    let set: Vec<_> = res.headers().get_all(header::SET_COOKIE).iter().collect();
    assert_eq!(set.len(), 2);
    for (raw, path) in set.iter().zip(["Path=/;", "Path=/api/v1/auth;"]) {
        for part in ["HttpOnly", "Secure", "SameSite=Lax", path] {
            assert!(raw.to_str().unwrap().contains(part), "{part} 없음");
        }
    }
    let cookie = cookie_of(&res);
    // 응답에는 계약에 적힌 칸만 있다 (id나 해시가 새지 않는다)
    let expected = json!({"email": "new@example.com", "name": "구름"});
    assert_eq!(json_of(res).await, expected);
    let me = send(&r, "GET", "/api/v1/me", &cookie, Value::Null).await;
    assert_eq!(json_of(me).await, expected);

    let (hash,): (String,) = sqlx::query_as("SELECT password_hash FROM users")
        .fetch_one(&db)
        .await
        .unwrap();
    assert!(hash.starts_with("$argon2id$") && !hash.contains(PASSWORD));
    let (access, refresh): (Vec<u8>, Vec<u8>) =
        sqlx::query_as("SELECT access_hash, refresh_hash FROM sessions")
            .fetch_one(&db)
            .await
            .unwrap();
    for stored in [access, refresh] {
        assert_eq!(stored.len(), 32); // SHA-256. 토큰 원문(64글자)이 아니다
    }
}

#[sqlx::test(migrations = "./migrations")]
async fn same_email_cannot_sign_up_twice(db: PgPool) {
    let r = router(&db);
    // 동시에 보내도 하나만 된다
    let (a, b) = tokio::join!(signup(&r, "a@b.kr"), signup(&r, "A@B.kr"));
    let mut codes = [a.status().as_u16(), b.status().as_u16()];
    codes.sort();
    assert_eq!(codes, [201, 409]);
}

#[sqlx::test(migrations = "./migrations")]
async fn bad_input_uses_common_error_format(db: PgPool) {
    let r = router(&db);
    let ok = json!({"email": "a@b.kr", "name": "구름", "password": PASSWORD});
    for (key, value) in [
        ("email", json!("nope")),
        ("email", json!("a@b")),
        ("email", json!("a\u{0}@b.kr")),
        ("name", json!("  ")),
        ("name", json!("가".repeat(31))),
        ("password", json!("short")),
        ("password", json!("x".repeat(73))),
        ("password", Value::Null),
    ] {
        let mut body = ok.clone();
        body[key] = value;
        let res = send(&r, "POST", "/api/v1/auth/signup", "", body.clone()).await;
        assert_eq!(res.status(), 422, "{body}");
        assert_eq!(json_of(res).await["error"]["code"], "VALIDATION_ERROR");
    }
}

#[sqlx::test(migrations = "./migrations")]
async fn wrong_password_and_unknown_email_look_the_same(db: PgPool) {
    let r = router(&db);
    signup(&r, "a@b.kr").await;
    let wrong = login(&r, "a@b.kr", "wrong-password").await;
    let unknown = login(&r, "nobody@b.kr", PASSWORD).await;
    assert_eq!(
        (wrong.status(), unknown.status()),
        (401.try_into().unwrap(), 401.try_into().unwrap())
    );
    assert!(wrong.headers().get(header::SET_COOKIE).is_none());
    let (wrong, unknown) = (json_of(wrong).await, json_of(unknown).await);
    assert_eq!(wrong, unknown);
    assert_eq!(wrong["error"]["code"], "INVALID_CREDENTIALS");
}

#[sqlx::test(migrations = "./migrations")]
async fn repeated_failures_are_limited_per_email(db: PgPool) {
    let r = router(&db);
    signup(&r, "a@b.kr").await;
    signup(&r, "other@b.kr").await;
    for _ in 0..4 {
        assert_eq!(login(&r, "a@b.kr", "wrong").await.status(), 401);
    }
    // 비밀번호가 맞으면 다시 0부터 센다 (가입하며 로그인돼 있어 409)
    assert_eq!(login(&r, "a@b.kr", PASSWORD).await.status(), 409);
    for _ in 0..5 {
        assert_eq!(login(&r, "a@b.kr", "wrong").await.status(), 401);
    }
    // 맞는 비밀번호여도 잠긴 동안은 막힌다. 대소문자를 바꿔도 같은 계정이다
    let res = login(&r, "A@b.kr", PASSWORD).await;
    assert_eq!(res.status(), 429);
    let left: u64 = res.headers()[header::RETRY_AFTER]
        .to_str()
        .unwrap()
        .parse()
        .unwrap();
    assert!((1..=60).contains(&left));
    assert_eq!(json_of(res).await["error"]["code"], "RATE_LIMITED");
    assert_eq!(login(&r, "other@b.kr", PASSWORD).await.status(), 409); // 다른 계정은 막히지 않는다
}

#[sqlx::test(migrations = "./migrations")]
async fn second_login_ends_the_first_then_enters_on_retry(db: PgPool) {
    let r = router(&db);
    let first = cookie_of(&signup(&r, "a@b.kr").await);
    let other = cookie_of(&signup(&r, "other@b.kr").await);

    // 비밀번호가 틀리면 기존 사람은 그대로다
    assert_eq!(login(&r, "a@b.kr", "wrong").await.status(), 401);
    assert_eq!(me_status(&r, &first).await, 200);

    let tried = login(&r, "a@b.kr", PASSWORD).await;
    assert_eq!(tried.status(), 409);
    assert!(tried.headers().get(header::SET_COOKIE).is_none()); // 아직 못 들어간다
    let error = json_of(tried).await;
    assert_eq!(error["error"]["code"], "ALREADY_LOGGED_IN");
    assert_eq!(
        error["error"]["message"],
        "이미 로그인된 아이디입니다. 다시 로그인 해주세요"
    );
    // 기존 사람은 바로 끊기고, 다시 발급받을 수도 없다
    assert_eq!(me_status(&r, &first).await, 401);
    assert_eq!(refresh(&r, &first).await.status(), 401);

    let entered = login(&r, "a@b.kr", PASSWORD).await;
    assert_eq!(entered.status(), 200);
    assert_eq!(me_status(&r, &cookie_of(&entered)).await, 200);
    assert_eq!(me_status(&r, &other).await, 200); // 다른 계정은 영향 없음
}

#[sqlx::test(migrations = "./migrations")]
async fn simultaneous_logins_leave_one_session(db: PgPool) {
    let r = router(&db);
    let cookie = cookie_of(&signup(&r, "a@b.kr").await);
    send(&r, "POST", "/api/v1/auth/logout", &cookie, Value::Null).await;
    let (a, b) = tokio::join!(login(&r, "a@b.kr", PASSWORD), login(&r, "a@b.kr", PASSWORD));
    let mut codes = [a.status().as_u16(), b.status().as_u16()];
    codes.sort();
    assert_eq!(codes, [200, 409]);
}

#[sqlx::test(migrations = "./migrations")]
async fn refresh_replaces_expired_access_token(db: PgPool) {
    let r = router(&db);
    let old = cookie_of(&signup(&r, "a@b.kr").await);
    sqlx::query("UPDATE sessions SET access_expires_at = now()")
        .execute(&db)
        .await
        .unwrap();
    assert_eq!(me_status(&r, &old).await, 401);
    let res = refresh(&r, &old).await;
    assert_eq!(res.status(), 204);
    let new = cookie_of(&res);
    assert_ne!(new, old);
    assert_eq!(me_status(&r, &new).await, 200);

    sqlx::query("UPDATE sessions SET refresh_expires_at = now()")
        .execute(&db)
        .await
        .unwrap();
    assert_eq!(refresh(&r, &new).await.status(), 401);
    // refresh까지 끝난 계정은 "이미 로그인됨"이 아니다
    assert_eq!(login(&r, "a@b.kr", PASSWORD).await.status(), 200);
}

#[sqlx::test(migrations = "./migrations")]
async fn reused_refresh_token_ends_the_session(db: PgPool) {
    let r = router(&db);
    let first = cookie_of(&signup(&r, "a@b.kr").await);
    let second = cookie_of(&refresh(&r, &first).await);
    // 방금 바뀐 토큰은 봐준다 (응답을 못 받고 다시 보낸 경우)
    let res = refresh(&r, &first).await;
    assert_eq!(res.status(), 204);
    let third = cookie_of(&res);
    assert_eq!(refresh(&r, &second).await.status(), 401);
    assert_eq!(me_status(&r, &third).await, 200);

    sqlx::query("UPDATE sessions SET rotated_at = now() - interval '1 minute'")
        .execute(&db)
        .await
        .unwrap();
    assert_eq!(refresh(&r, &first).await.status(), 401);
    assert_eq!(me_status(&r, &third).await, 401); // 훔친 것으로 보고 모두 끊는다
    for bad in ["", "mukgoorm_refresh=forged"] {
        assert_eq!(refresh(&r, bad).await.status(), 401);
    }
}

#[sqlx::test(migrations = "./migrations")]
async fn logout_ends_the_session(db: PgPool) {
    let r = router(&db);
    let cookie = cookie_of(&signup(&r, "a@b.kr").await);
    // access 토큰 없이 refresh 토큰만 남았어도 끊긴다
    let only_refresh = cookie.split("; ").nth(1).unwrap();
    let res = send(&r, "POST", "/api/v1/auth/logout", only_refresh, Value::Null).await;
    assert_eq!(res.status(), 204);
    assert_eq!(cookie_of(&res), "mukgoorm_access=; mukgoorm_refresh=");
    // 쿠키를 복사해 두었어도 로그아웃한 뒤에는 쓸 수 없다
    assert_eq!(me_status(&r, &cookie).await, 401);
    assert_eq!(login(&r, "a@b.kr", PASSWORD).await.status(), 200);
    let again = send(&r, "POST", "/api/v1/auth/logout", "", Value::Null).await;
    assert_eq!(again.status(), 204);
}

#[sqlx::test(migrations = "./migrations")]
async fn account_needs_a_live_session(db: PgPool) {
    let r = router(&db);
    let cookie = cookie_of(&signup(&r, "a@b.kr").await);
    for method in ["GET", "PATCH", "DELETE"] {
        for bad in ["", "mukgoorm_access=", "mukgoorm_access=forged", "other=1"] {
            let res = send(&r, method, "/api/v1/me", bad, json!({"name": "남"})).await;
            assert_eq!(res.status(), 401, "{method} {bad}");
        }
    }
    assert_eq!(me_status(&r, &format!("x=1; {cookie}")).await, 200);
    sqlx::query("UPDATE sessions SET access_expires_at = now() - interval '1 second'")
        .execute(&db)
        .await
        .unwrap();
    assert_eq!(me_status(&r, &cookie).await, 401);
}

#[sqlx::test(migrations = "./migrations")]
async fn rename_and_withdraw_touch_only_my_account(db: PgPool) {
    let r = router(&db);
    let mine = cookie_of(&signup(&r, "me@b.kr").await);
    let other = cookie_of(&signup(&r, "other@b.kr").await);
    let res = send(
        &r,
        "PATCH",
        "/api/v1/me",
        &mine,
        json!({"name": " 먹구름 "}),
    )
    .await;
    assert_eq!(json_of(res).await["name"], "먹구름");
    let me = send(&r, "GET", "/api/v1/me", &mine, Value::Null).await;
    assert_eq!(json_of(me).await["name"], "먹구름");

    let res = send(&r, "DELETE", "/api/v1/me", &mine, Value::Null).await;
    assert_eq!(res.status(), 204);
    assert_eq!(me_status(&r, &mine).await, 401);
    assert_eq!(login(&r, "me@b.kr", PASSWORD).await.status(), 401);
    let left = send(&r, "GET", "/api/v1/me", &other, Value::Null).await;
    assert_eq!(json_of(left).await["name"], "구름");
}

#[sqlx::test(migrations = "./migrations")]
async fn cookies_are_allowed_only_for_our_web_origin(db: PgPool) {
    let r = router(&db);
    for (origin, allowed) in [
        ("https://web.example", true),
        ("https://evil.example", false),
    ] {
        let req = Request::builder()
            .method("OPTIONS")
            .uri("/api/v1/me")
            .header(header::ORIGIN, origin)
            .header(header::ACCESS_CONTROL_REQUEST_METHOD, "PATCH")
            .header(header::ACCESS_CONTROL_REQUEST_HEADERS, "content-type")
            .body(Body::empty())
            .unwrap();
        let res = r.clone().oneshot(req).await.unwrap();
        let got = res.headers().get(header::ACCESS_CONTROL_ALLOW_ORIGIN);
        assert_eq!(got.is_some_and(|v| v == origin), allowed, "{origin}");
        if allowed {
            assert_eq!(
                res.headers()[header::ACCESS_CONTROL_ALLOW_CREDENTIALS],
                "true"
            );
        }
    }
}
