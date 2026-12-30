# web — 화면 (React + Vite + TypeScript)

## 실행
```bash
cd web
npm ci
npm run dev      # http://localhost:5173 (API 요청은 localhost:8000으로 넘어간다)
npm run lint && npm test && npm run build   # CI와 같은 검사
```
백엔드가 꺼져 있으면 로그인 전 화면까지만 볼 수 있다 (아래 "로그인").

## 화면
| 주소 | 화면 |
|---|---|
| `/login`, `/signup`, `/forgot-password` | 로그인, 회원가입(약관 → 계정 정보), 비밀번호 찾기(준비 중 안내) |
| `/` | 대화창 (로그인 뒤 첫 화면). 지금은 예시 답변만 나온다 |
| `/features` | 기능 카드 |
| `/features/schedule` | 일정: 달력, 추가·수정·삭제. **지금은 이 브라우저에만 저장**한다 (`src/features/schedule/scheduleStore.ts`) |
| `/features/feature-2`, `3` | 기능 칸 (빈 배치) |
| `/settings/appearance`, `alerts`, `account` | 환경설정: 색상·화면 모드, 알림, 계정 |
| `/error/request`, `server`, `offline`, `app` | 오류 화면 미리보기 |

## 자주 고칠 곳
| 바꿀 것 | 파일 |
|---|---|
| 앱 이름, 소개 문구 | `src/brand.ts` (+ `index.html`의 title) |
| 로그인 화면 대표 이미지 | `public/images/`에 파일을 넣고 `src/brand.ts`의 `heroImage` (지금은 `null`이라 빈칸. 사용이 허락된 그림만) |
| 기능 칸 이름·개수·아이콘 | `src/app/navigation.ts` (기능 화면과 대화창에 함께 반영) |
| 대화창의 예시 답변 | `src/features/chat/exampleReply.ts` (실제 AI를 연결할 때 API 호출로 바꿀 곳) |
| 색 | `src/styles/tokens.css`, `src/features/appearance/theme.ts` |
| 오류 문장 | `src/lib/api.ts`(요청 실패), `src/components/errorPages.ts`(오류 화면) |

## 로그인
| 상황 | 동작 |
|---|---|
| 로컬 개발, `VITE_API_BASE_URL`이 있는 배포본 | 실제 로그인. 서버가 준 HttpOnly 쿠키(access 15분, refresh 14일)로 유지하고, 한 계정은 한 곳에서만 쓴다 (ADR 0007) |
| `VITE_API_BASE_URL`이 없는 배포본 | **체험용.** 이메일과 이름만 브라우저에 저장하고 비밀번호는 확인하지 않는다. 화면에도 안내가 나온다 |

- 로컬에서 로그인하려면 백엔드가 켜져 있어야 한다: 저장소 맨 위에서 `docker compose -f infra/docker-compose.yml up -d --build`
- 개발용 계정: `infra/dev-account.sql`을 로컬 DB에 한 번 넣으면(파일 안의 명령) `npm run dev` 화면에서 `admin` / `1234`로 로그인된다. 배포한 서버에는 넣지 않는다. 체험용 배포본에서도 `admin`으로 들어갈 수 있고, API 주소를 넣으면(실제 로그인) 자동으로 막힌다.
- 비밀번호 찾기는 아직 없다 (메일 발송 수단을 정한 뒤).

## 도메인 연결 (Vercel + Cloudflare)
`posegood.site`의 DNS는 Cloudflare에 있다. `app`과 `api`는 PoseGood의 이름이므로 고치지 않고, 새 이름만 더한다.

### 1. 화면: `mukgoorm.posegood.site`
1. Vercel → Add New Project → 이 저장소 → **Root Directory를 `web`으로** → 환경변수는 비워 두고 Deploy. Production Branch는 **`develop`** (`develop`에 병합하면 바로 실제 사이트에 반영된다)
2. Settings → Domains → `mukgoorm.posegood.site` 추가 → 화면에 나온 CNAME 값을 복사
3. Cloudflare → DNS → 추가: 종류 `CNAME`, 이름 `mukgoorm`, 대상은 복사한 값, 프록시는 **DNS only(회색 구름)**
4. Vercel에 Valid로 표시되면 접속해서 확인

### 2. 봇 막기
| 대상 | 방법 |
|---|---|
| 화면 (Vercel) | Vercel → Firewall → **Bot Protection**. 무료 요금제에서도 된다. 먼저 Log로 켜서 확인하고 Challenge로 바꾼다 |
| API (백엔드 서버) | **Cloudflare Tunnel**로 연다. 모든 요청이 Cloudflare를 거치므로 Cloudflare의 WAF와 요청 제한을 쓸 수 있다 |
| 회원가입·로그인 | Cloudflare **Turnstile**(무료). 백엔드의 확인 코드가 필요하고 **아직 만들지 않았다** |

화면 앞에 Cloudflare 프록시(주황 구름)를 두는 것은 [Vercel이 권장하지 않는다](https://vercel.com/docs/security/reverse-proxy). 방문자 주소가 가려지고 Vercel의 Bot Protection이 동작하지 않는다. 그래도 켜야 한다면:
- 인증서가 나온 뒤(Valid)에 켠다. SSL/TLS는 **Full (strict)**. Flexible이면 주소가 끝없이 되돌아가 열리지 않는다.
- SSL/TLS 설정은 도메인 전체에 걸리므로 PoseGood에 영향이 없는지 먼저 본다.
- 캐시를 끄고, `/.well-known/acme-challenge/*`와 `/.well-known/vercel/*`은 막거나 돌려보내지 않는다.

Cloudflare **Bot Fight Mode**는 켜지 않는다. 도메인 단위로 켜지고 [WAF 규칙으로 예외를 둘 수 없어](https://developers.cloudflare.com/bots/get-started/bot-fight-mode/) API 요청과 `uptime.yml` 감시까지 막을 수 있다.

### 3. 백엔드를 열 때
| 어디에 | 이름 | 값 |
|---|---|---|
| Cloudflare Tunnel | `mukgoorm-api.posegood.site` | `http://localhost:8000` |
| 서버 `infra/.env` | `CORS_ORIGINS` | `https://mukgoorm.posegood.site` |
| 서버 `infra/.env` | `POSTGRES_PASSWORD` | 새로 만든 긴 값. **DB를 처음 켜기 전에** 정한다 |
| Vercel 환경변수 (Production만) | `VITE_API_BASE_URL` | `https://mukgoorm-api.posegood.site`. 넣은 뒤 다시 배포해야 적용된다 |
| GitHub (`docs/08_CICD_규칙.md` 7절) | `UPTIME_URL`, `UPTIME_ENABLED` | API 주소, `true` |

- API 주소는 **`posegood.site` 아래**여야 한다. 다른 도메인이면 브라우저가 로그인 쿠키를 보내지 않는다. 그래서 Vercel 미리보기(`*.vercel.app`)는 주소를 비워 두고 체험용 로그인으로 쓴다.
- 메모·요약 예제 API는 로그인한 사람만 쓸 수 있지만, 메모는 로그인한 사람끼리 서로 보인다 (ADR 0006). 주제가 정해지면 지운다.
- `infra/dev-account.sql`은 서버에서 실행하지 않는다.
