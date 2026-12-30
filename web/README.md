# web — 화면 (React + Vite + TypeScript)

## 실행
```bash
cd web
npm ci
npm run dev      # http://localhost:5173 (API 요청은 localhost:8000으로 넘어간다)
npm run lint && npm test && npm run build   # CI와 같은 검사
```
백엔드가 꺼져 있어도 모든 화면을 볼 수 있다. 왼쪽 아래에 "서버 점검 중"이 표시된다.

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

## 로그인은 아직 체험용이다
이메일과 이름만 브라우저에 저장하고, **비밀번호는 저장하거나 확인하지 않는다.** 백엔드 인증이 생기면 `src/features/auth/authApi.ts`의 `AuthApi` 모양대로 서버 호출을 만들어 `authApi`를 바꾸고, `TrialNote`와 비밀번호 찾기 안내를 정리한다. 인증 API는 `contracts/openapi.yaml`에 먼저 정한다.

## 도메인 연결 (Vercel + Cloudflare)
`posegood.site`의 DNS는 Cloudflare에 있고, **`app`과 `api`는 PoseGood이 쓰고 있으므로 고치지 않는다.** 새 주소 `mukgoorm.posegood.site`를 더한다.

1. Vercel → Add New Project → 이 저장소 선택 → **Root Directory를 `web`으로** 지정 → Deploy
2. Settings → Git → Production Branch 확인 (규칙상 `main`)
3. Settings → Domains → `mukgoorm.posegood.site` 추가 → 화면에 나온 CNAME 값을 복사
4. Cloudflare → `posegood.site` → DNS → 레코드 추가: 종류 `CNAME`, 이름 `mukgoorm`, 대상은 복사한 값, 프록시는 **DNS only(회색 구름)**
5. Vercel에 Valid로 표시되면 접속해서 확인

백엔드를 외부에 열면 Vercel 환경변수 `VITE_API_BASE_URL`에 그 주소를 넣고 다시 배포하고, 백엔드 `CORS_ORIGINS`에 `https://mukgoorm.posegood.site`를 넣는다. 주소가 없는 동안은 서버를 부르지 않고 "서버 연결 전"으로 표시한다.
