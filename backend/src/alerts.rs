//! 개발팀용 장애 알림 (`docs/08_CICD_규칙.md` 7절 "서버가 직접 보내는 알림").
//!
//! 서버가 **살아 있는데 고장난 것**을 디스코드 팀 대화방의 장애 알림 봇(웹후크)으로 바로 알린다.
//! 서버가 통째로 죽은 것은 여기서 보낼 수 없으므로 `.github/workflows/uptime.yml`이 바깥에서 잡는다.
//!
//! 규칙
//! - 꺼져 있으면(`ALERT_ENABLED` 거짓 또는 웹후크 없음) 아무것도 하지 않는다. 로컬 개발·시험 기본값.
//! - 요청을 막지 않는다. 전송은 백그라운드 작업(tokio::spawn)으로, 실패는 로그만 남긴다.
//! - 내용은 종류·시각·경로 틀(`/api/v1/notes/{id}`)·오류 종류만. 요청 본문, 쿼리, 토큰, 실제 id는 싣지 않는다.
//! - 오류(`error`)는 처음 보는 종류만 바로 보내고, 같은 종류 반복은 간격 안에 다시 보내지 않는다.
//!   다음 알림에 "그동안 N번 더"를 붙인다.
//! - 상태(`state`: 서버 시작·종료, DB·모델 끊김·회복)는 값이 바뀔 때만 보낸다.
//!
//! 자바로 치면: 스프링 빈 하나(`@Component AlertService`)에 동기화된 Map 두 개를 들고 있는 것.

use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

/// 디스코드 메시지 한도(2000자)보다 조금 작게 자른다
pub const DISCORD_LIMIT: usize = 1900;

/// 알림을 어디로 보내나. 시험에서는 `Memory`로 바꿔 끼워 "보내려 한 내용"만 본다 (실제로 보내지 않는다).
#[derive(Clone)]
pub enum Sink {
    Off,
    Discord { url: String, http: reqwest::Client },
    Memory(Arc<Mutex<Vec<String>>>),
}

/// 시계. 시험에서 시간을 손으로 움직이려고 바꿔 끼울 수 있게 한다.
pub type Clock = Arc<dyn Fn() -> Duration + Send + Sync>;

#[derive(Default)]
struct Inner {
    last_sent: HashMap<String, Duration>,
    suppressed: HashMap<String, u32>,
    states: HashMap<String, String>,
}

/// `Clone`해도 같은 상태를 공유한다 (Arc = 여러 곳에서 함께 쓰는 공유 포인터)
#[derive(Clone)]
pub struct Alerter {
    sink: Sink,
    min_interval: Duration,
    service: String,
    clock: Clock,
    inner: Arc<Mutex<Inner>>,
}

impl Alerter {
    pub fn new(
        sink: Sink,
        min_interval: Duration,
        service: impl Into<String>,
        clock: Clock,
    ) -> Self {
        Self {
            sink,
            min_interval,
            service: service.into(),
            clock,
            inner: Arc::default(),
        }
    }

    /// 아무것도 보내지 않는 알리미 (시험 기본값)
    pub fn off() -> Self {
        Self::new(Sink::Off, Duration::from_secs(3600), "app", real_clock())
    }

    /// 환경변수에서 만든다. 웹후크가 없거나 켜지 않았으면 `off()`와 같다.
    pub fn from_config(c: &crate::config::Config) -> Self {
        let sink = match (&c.alert_webhook_url, c.alert_enabled) {
            (Some(url), true) => Sink::Discord {
                url: url.clone(),
                http: reqwest::Client::builder()
                    .timeout(c.alert_timeout)
                    .user_agent("TeamProjectBase-alert/1.0") // 기본 이름은 디스코드 앞단에서 막힐 수 있다
                    .build()
                    .expect("HTTP 클라이언트 생성"),
            },
            _ => Sink::Off,
        };
        Self::new(
            sink,
            c.alert_min_interval,
            c.service_name.clone(),
            real_clock(),
        )
    }

    pub fn enabled(&self) -> bool {
        !matches!(self.sink, Sink::Off)
    }

    /// 오류 알림. 같은 key는 간격 안에 한 번만. 보냈으면 true.
    pub fn error(&self, key: &str, text: &str) -> bool {
        if !self.enabled() {
            return false;
        }
        let now = (self.clock)();
        let extra = {
            let mut g = self.inner.lock().unwrap();
            if let Some(last) = g.last_sent.get(key) {
                if now.saturating_sub(*last) < self.min_interval {
                    *g.suppressed.entry(key.to_string()).or_insert(0) += 1;
                    return false;
                }
            }
            g.last_sent.insert(key.to_string(), now);
            g.suppressed.remove(key).unwrap_or(0)
        }; // ← 여기서 잠금이 풀린다 (보내는 동안 잠금을 쥐고 있지 않기 위해)
        let mut msg = format!("🔴 {text}");
        if extra > 0 {
            msg.push_str(&format!("\n(이전 알림 뒤 같은 오류 {extra}번 더)"));
        }
        self.send(msg);
        true
    }

    /// 상태 알림. key의 값이 바뀔 때만 보낸다. 보냈으면 true.
    pub fn state(&self, key: &str, value: &str, icon: &str, text: &str) -> bool {
        if !self.enabled() || !self.set_state(key, value).changed {
            return false;
        }
        self.send(format!("{icon} {text}"));
        true
    }

    /// 앞서 다른 상태였을 때만 회복을 알린다 (처음부터 정상이면 조용히 기록만).
    pub fn recover(&self, key: &str, value: &str, text: &str) -> bool {
        if !self.enabled() {
            return false;
        }
        let r = self.set_state(key, value);
        if r.previous.is_none() || !r.changed {
            return false;
        }
        self.send(format!("🟢 {text}"));
        true
    }

    /// 종료 알림처럼 프로세스가 끝나기 전에 꼭 보내야 하는 것. 전송이 끝날 때까지 기다린다.
    pub async fn state_and_wait(&self, key: &str, value: &str, icon: &str, text: &str) {
        if self.enabled() && self.set_state(key, value).changed {
            deliver(self.sink.clone(), self.format(&format!("{icon} {text}"))).await;
        }
    }

    fn set_state(&self, key: &str, value: &str) -> StateChange {
        let mut g = self.inner.lock().unwrap();
        let previous = g.states.insert(key.to_string(), value.to_string());
        StateChange {
            changed: previous.as_deref() != Some(value),
            previous,
        }
    }

    fn format(&self, text: &str) -> String {
        let kst =
            chrono::Utc::now().with_timezone(&chrono::FixedOffset::east_opt(9 * 3600).unwrap());
        format!(
            "**{}** {}\n{text}",
            self.service,
            kst.format("%m/%d %H:%M:%S")
        )
    }

    fn send(&self, text: String) {
        let sink = self.sink.clone();
        let msg = self.format(&text);
        match sink {
            // 시험: 바로 기록 (순서가 섞이지 않게)
            Sink::Memory(_) => push_memory(&sink, msg),
            Sink::Off => {}
            // 운영: 요청을 막지 않게 백그라운드로
            Sink::Discord { .. } => {
                tokio::spawn(deliver(sink, msg));
            }
        }
    }
}

struct StateChange {
    changed: bool,
    previous: Option<String>,
}

fn push_memory(sink: &Sink, msg: String) {
    if let Sink::Memory(v) = sink {
        v.lock().unwrap().push(msg);
    }
}

async fn deliver(sink: Sink, msg: String) {
    match sink {
        Sink::Off => {}
        Sink::Memory(_) => push_memory(&sink, msg),
        Sink::Discord { url, http } => {
            let content: String = msg.chars().take(DISCORD_LIMIT).collect();
            let res = http
                .post(&url)
                .json(&serde_json::json!({ "content": content }))
                .send()
                .await;
            match res {
                Ok(r) if r.status().is_success() => {}
                Ok(r) => tracing::warn!(status = %r.status(), "장애 알림 전송 실패"),
                // 오류 내용에는 웹후크 주소가 들어 있을 수 있어 종류만 남긴다
                Err(e) => tracing::warn!(
                    timeout = e.is_timeout(),
                    connect = e.is_connect(),
                    "장애 알림 전송 실패"
                ),
            }
        }
    }
}

pub fn real_clock() -> Clock {
    let start = Instant::now();
    Arc::new(move || start.elapsed())
}

// ── 부르는 쪽에서 쓰는 이름들 ─────────────────────────────

pub fn server_started(a: &Alerter) {
    a.state("server", "up", "🟢", "서버 시작");
}

pub async fn server_stopping(a: &Alerter) {
    a.state_and_wait("server", "down", "⚪", "서버 정상 종료")
        .await;
}

/// 의존 서비스(DB, model) 상태를 알린다. /health와 오류 처리에서 부른다.
pub fn dependency(a: &Alerter, name: &str, ok: bool, where_: &str) {
    let key = format!("dependency:{name}");
    if ok {
        a.recover(&key, "up", &format!("{name} 연결 회복"));
    } else {
        a.state(
            &key,
            "down",
            "🔴",
            &format!("{name} 연결 끊김 ({where_}에서 감지)"),
        );
    }
}

/// 처리하지 못한 오류(500). 경로 틀과 오류 종류만 싣는다.
pub fn unhandled(a: &Alerter, method: &str, route: &str, kind: &str) {
    a.error(
        &format!("http:{method} {route}:{kind}"),
        &format!("처리하지 못한 오류 (500)\n`{method} {route}` — {kind}"),
    );
}
