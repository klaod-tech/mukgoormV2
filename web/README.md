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
| `/` | 홈: 기능 카드 |
| `/features/feature-1` ~ `3` | 기능 칸 (빈 배치) |
| `/settings/appearance`, `alerts`, `account` | 환경설정: 색상·화면 모드, 알림, 계정 |
| `/error/request`, `server`, `offline`, `app` | 오류 화면 미리보기 |

## 자주 고칠 곳
| 바꿀 것 | 파일 |
|---|---|
| 앱 이름, 소개 문구 | `src/brand.ts` (+ `index.html`의 title) |
| 로그인 화면 대표 이미지 | `public/images/`에 파일을 넣고 `src/brand.ts`의 `heroImage` (지금은 `null`이라 빈칸. 사용이 허락된 그림만) |
| 기능 칸 이름·개수·아이콘 | `src/app/navigation.ts` (메뉴와 홈 카드가 함께 바뀜) |
| 색 | `src/styles/tokens.css`, `src/features/appearance/theme.ts` |
| 오류 문장 | `src/lib/api.ts`(요청 실패), `src/components/errorPages.ts`(오류 화면) |

## 로그인
| 상황 | 동작 |
|---|---|
| 로컬 개발, `VITE_API_BASE_URL`이 있는 배포본 | 실제 로그인. 서버가 준 HttpOnly 쿠키로 유지한다 (ADR 0005) |
| `VITE_API_BASE_URL`이 없는 배포본 | **체험용.** 이메일과 이름만 브라우저에 저장하고 비밀번호는 확인하지 않는다. 화면에도 안내가 나온다 |

- 로컬에서 로그인하려면 백엔드가 켜져 있어야 한다: 저장소 맨 위에서 `docker compose -f infra/docker-compose.yml up -d --build`
- 개발용 계정: `infra/dev-account.sql`을 로컬 DB에 한 번 넣으면(파일 안의 명령) `npm run dev` 화면에서 `admin` / `1234`로 로그인된다. 배포한 서버에는 넣지 않는다.
- 비밀번호 찾기는 아직 없다 (메일 발송 수단을 정한 뒤).

## 도메인 연결 (Vercel + Cloudflare)
`posegood.site`의 DNS는 Cloudflare에 있고, **`app`과 `api`는 PoseGood이 쓰고 있으므로 고치지 않는다.** 새 주소 `mukgoorm.posegood.site`를 더한다.

1. Vercel → Add New Project → 이 저장소 선택 → **Root Directory를 `web`으로** 지정 → Deploy
2. Settings → Git → Production Branch 확인 (규칙상 `main`)
3. Settings → Domains → `mukgoorm.posegood.site` 추가 → 화면에 나온 CNAME 값을 복사
4. Cloudflare → `posegood.site` → DNS → 레코드 추가: 종류 `CNAME`, 이름 `mukgoorm`, 대상은 복사한 값, 프록시는 **DNS only(회색 구름)**
5. Vercel에 Valid로 표시되면 접속해서 확인

백엔드 주소도 **`posegood.site` 아래**(예: `mukgoorm-api.posegood.site`)여야 한다. 다른 도메인이면 브라우저가 로그인 쿠키를 보내지 않는다. 같은 이유로 Vercel 미리보기 주소(`*.vercel.app`)에서는 실제 로그인이 되지 않는다.

백엔드를 외부에 열면 Vercel 환경변수 `VITE_API_BASE_URL`에 그 주소를 넣고 다시 배포하고, 백엔드 `CORS_ORIGINS`에 `https://mukgoorm.posegood.site`를 넣는다. 주소가 없는 동안은 서버를 부르지 않고 "서버 연결 전"으로 표시한다.
