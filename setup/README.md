# setup — 개발 환경 한 번에 준비하기 (Windows)

저장소를 받은 뒤 맨 위 폴더에서 PowerShell로 실행한다.
```powershell
powershell -ExecutionPolicy Bypass -File setup\setup.ps1          # 없는 것만 설치
powershell -ExecutionPolicy Bypass -File setup\setup.ps1 -Check   # 설치하지 않고 확인만
```
설치 중 Windows가 권한을 물으면 허용한다. Docker를 처음 설치했다면 다시 시작한 뒤 Docker Desktop을 한 번 켠다.

## 무엇이 어디에 적혀 있나
| 종류 | 목록 | 설치 |
|---|---|---|
| 프로그램 (Git, Node, Docker, GitHub CLI, Python) | [`programs.txt`](programs.txt) | `setup.ps1` |
| 화면 패키지 (vite, react, vitest, eslint 등) | `web/package.json` (정확한 버전은 `package-lock.json`) | `setup.ps1`이 `npm ci` 실행 |
| 백엔드 패키지 (axum, sqlx 등) | `backend/Cargo.toml` | Docker가 빌드할 때 자동. **Rust를 설치하지 않아도 된다** |
| 모델 패키지 (fastapi 등) | `model/requirements.txt` | Docker가 빌드할 때 자동 |

- 프로그램을 더하려면 `programs.txt`에 한 줄 추가한다.
- 화면 패키지를 더하려면 `web`에서 `npm install <이름>`. 바뀐 `package.json`과 `package-lock.json`을 함께 커밋한다.

## 실행
```powershell
docker compose -f infra/docker-compose.yml up -d --build   # 백엔드 + DB (Docker Desktop을 켠 뒤)
cd web; npm run dev                                        # 화면: http://localhost:5173
docker compose -f infra/docker-compose.yml stop            # 끄기 (데이터는 남는다)
```
