-- 개발용 계정: 로컬 화면(npm run dev)에서 아이디 admin, 비밀번호 1234로 로그인한다.
-- 로컬 DB에만 넣는다. 비밀번호가 공개돼 있으므로 배포한 서버의 DB에는 절대 실행하지 않는다.
-- 실행: docker compose -f infra/docker-compose.yml exec -T postgres psql -U postgres -d app < infra/dev-account.sql
INSERT INTO users (email, name, password_hash)
VALUES ('admin@dev.local', '개발자', '$argon2id$v=19$m=19456,t=2,p=1$oiMhPkI1HUskfL37bXZAXw$nqzdfJUpgsDQLwee7/fXx2EV2vLiFeSZEiN2ARVaBzs')
ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash;
