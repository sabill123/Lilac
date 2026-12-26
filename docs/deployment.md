# 운영 배포

| 구성 | 위치 | 비고 |
|---|---|---|
| 프론트 | Vercel `lilac` (https://lilac-wheat.vercel.app) | GitHub `main` 푸시 시 자동 배포. `vercel.json`이 `/api/*`를 백엔드로 프록시 |
| 백엔드 | Render `lilac-api` (https://lilac-api-401k.onrender.com, 싱가포르, Free) | 상시 Node 서버: API, SSE, 수집기 |
| 사용자 데이터 | Neon Postgres `lilac` (싱가포르, Free 0.5GB) | `backend/lib/persist.mjs`가 `lilac_files` 테이블에 동기화 |
| 깨우기 | GitHub Actions `keepalive` | 10분마다 `/api/health` |
| 백엔드 배포 | GitHub Actions `deploy-backend` | `backend/**`·`db/**` 변경이 main에 오면 Render 배포 훅 호출(저장소 비밀값 `RENDER_DEPLOY_HOOK`) |

## 백엔드 환경변수 (Render)

- `NODE_ENV=production`, `NODE_VERSION=22`
- `LILAC_TRUST_PROXY=2` — Vercel → Render 두 홉 뒤의 실제 방문자 IP로 요청 제한
- `LILAC_ALLOWED_ORIGINS=https://lilac-wheat.vercel.app` — 도메인을 추가하면 여기에도 추가
- `LILAC_ADMIN_TOKEN` — 관리 API(`/api/admin/*`, `/api/live/admin/*`) 헤더 `X-Lilac-Admin-Token`
- `DATABASE_URL` — Neon 연결 문자열(pooler)

## 무료 플랜의 제약과 대응

- **디스크가 재시작·재배포마다 비워진다.** 공개 데이터(카탈로그·차트)는 저장소 `db/`, 실시간 캐시는 `backend/seed/live-cache`에서 시작하고 수집기가 갱신한다. 회원·세션·커뮤니티·좋아요는 Postgres에 10초 주기와 종료 신호 때 저장되고 부팅 때 복원된다. 크래시 때는 마지막 10초가 유실될 수 있다.
- **15분 동안 요청이 없으면 잠든다.** keepalive가 깨워 두지만 GitHub Actions 스케줄은 지연될 수 있어 드물게 첫 요청이 50초 이상 걸릴 수 있다.
- **CPU 0.1.** 수집 주기가 길어지고, 검색 색인 재생성(kuromoji)이 느리다.
- Vercel Hobby는 비상업 용도 조건이다. 유료화·결제를 붙이기 전에 Pro로 옮긴다.

## 아직 운영 전 해야 할 것

- 실제 결제·환불, 이메일 인증, 비밀번호 재설정은 구현되지 않았다(결제 API는 503으로 막혀 있음).
- 커스텀 도메인, 모니터링 알림, Postgres 백업 복구 연습, 이미지·음원 권리 검토.

## 보안 설정 (2026-11-14)

- **요청 제한(백엔드 메모리 안, 단일 인스턴스 기준)**: 로그인 10/분·IP, 가입 시도 20/분·IP와 만든 계정 5/시간·IP·전체 100/시간, 문의 3/10분·IP, AI 20/분·IP와 사용자당 10/일. 전체 API 120/분·IP(이미지 프록시 600/분), 외부 사이트를 부르는 경로 30/분·IP + 동시 6개(대기 24개·8초, 넘치면 503). SSE 연결 전체 300·IP당 3. IPv6는 /64 단위로 센다. 값은 `LILAC_API_RATE_PER_MIN`, `LILAC_OUTBOUND_RATE_PER_MIN`, `LILAC_OUTBOUND_CONCURRENCY`, `LILAC_LOGIN_GLOBAL_FAILS`, `LILAC_SIGNUP_GLOBAL_PER_HOUR`로 조정한다.
- **로그인 대입 방어**: IP+이메일 10분 8회, 이메일 하나에 IP와 무관하게 1시간 20회, 전체 10분 300회 실패면 잠시 모든 로그인을 막는다. 없는 계정도 가짜 해시를 검증해 응답 시간이 같다.
- **세션**: 파일·Postgres에는 토큰의 SHA-256만 저장한다(`sha256:` 접두어). 예전 원문 키는 부팅 때와 첫 사용 때 옮겨 사용자가 로그아웃되지 않는다. 계정당 최근 10개 로그인만 유지한다.
- **본문 크기**: 기본 64kb, 플레이리스트 256kb, 갤러리 글쓰기 8mb(로그인 토큰을 먼저 확인한 뒤에만 읽음). 압축 본문(gzip)은 415로 거절한다.
- **응답 헤더(API)**: `X-Frame-Options: DENY`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, HSTS 1년, nosniff. `/api/health`는 메모리 사용량을 더 이상 내보내지 않는다. 서버 타임아웃: 헤더 15초, 요청 수신 30초(SSE 응답은 영향 없음).
- **원본 잠금(`LILAC_EDGE_SECRET`, 선택)**: Render 주소가 공개돼 있어 직접 호출하면 `X-Forwarded-For`를 위조해 IP 제한을 우회할 수 있다. 이 값을 설정하면 `x-lilac-edge` 헤더가 같은 요청만 받는다(`/api/health` 제외). Vercel의 단순 rewrite는 요청 헤더를 붙일 수 없으므로, 먼저 Vercel Edge Middleware(또는 함수 프록시)에서 같은 값을 붙이도록 배포한 **다음에** Render에 설정해야 한다. 순서를 거꾸로 하면 모든 API가 403이 된다. 설정 전에는 운영에서 경고를 한 번 남긴다.
- **신뢰 프록시 홉 수**: `LILAC_TRUST_PROXY=2`가 실제 경로(Vercel → Render)와 맞는지 배포 후 확인한다. 틀리면 모든 사용자가 같은 IP로 세어져 IP 제한이 서로를 막는다.
- **메모리**: Render 시작 명령은 `node --max-old-space-size=384`로 힙을 묶어 512MB 컨테이너 한도 전에 GC가 돈다.

## 몰리는 요청 대비 (2026-12-22)

무료 구성(Vercel Hobby · Render Free 512MB/CPU 0.1 · Neon Free)은 정액 0원이라 방문이 늘어도 요금이 붙지 않는다. 대신 한도를 넘으면 느려지거나 멈춘다. 그래서 원본 서버에 닿는 요청을 줄이는 쪽으로 막는다(`backend/lib/guard.mjs`, 검사 `tests/verify-traffic-guard.mjs`).

- **공개 조회는 CDN이 대신 답한다.** 누가 불러도 같은 조회(`/api/live/home|artists|concerts|tickets|festivals|fanclubs|fanclub-list|artist|news|goods…`, `/api/community/galleries`, `/api/db/*`, 차트)에만 `Cache-Control: public, max-age=15, s-maxage=60~300` 과 `CDN-Cache-Control` 을 붙인다. 오류와 `{ error }` 응답, 글 목록·글 보기·계정·번역 도우미는 `no-store` 그대로다. 배포 뒤 `x-vercel-cache: HIT` 로 실제 적중을 확인한다. 로그인한 요청(Authorization 헤더)은 CDN이 저장하지 않고 원본으로 온다.
- **사진이 든 큰 본문(8MB)은 512MB 인스턴스에서 한 번에 하나만 읽는다**(더 큰 인스턴스는 2개, `LILAC_UPLOAD_CONCURRENCY`). 넘치면 503 + `Retry-After: 5`.
- **메모리 압박 시 무거운 요청만 잠시 거절한다.** RSS가 컨테이너 한도의 94%(512MB → 481MB, `LILAC_MEMORY_SHED_MB`로 변경)를 넘으면 글 올리기·글쓰기 도우미·검색·외부 조회에 503 + `Retry-After: 20`, 그 97%(467MB) 아래로 내려오면 풀린다. 글 읽기·목록·로그인·홈은 계속 답한다. 운영 인스턴스는 부팅 직후 색인 구축 때 434MB까지 쓰는 것을 확인했다(2026-12-22). 처음 기준 430MB는 평소 사용량보다 낮아 풀리지 않았으므로 고쳤다.
- **메모리 기록**: 무료 플랜은 메모리 그래프가 없어 10분마다 `[lilac] 메모리 …MB` 한 줄을 로그에 남긴다.
- **상태 확인**: `GET /api/admin/load`(헤더 `X-Lilac-Admin-Token`)가 메모리·최고 사용량·거절 건수·동시 업로드를 돌려준다. `/api/health` 에는 싣지 않는다.
- **글쓰기 도우미(AI)**: `LILAC_AI_URL`·`LILAC_AI_KEY`·`LILAC_AI_MODEL` 이 모두 있을 때만 모델을 부른다(HTTPS, OpenAI 호환). 없으면 글의 틀만 만든다. 회원 20회/일·전체 400회/일(`LILAC_AI_DAILY_PER_USER`, `LILAC_AI_DAILY_TOTAL`)로 묶여 있어 하루 비용의 상한이 정해진다.
- 로컬 시험(동시 40, 공개 조회 1,200건 + 7MB 업로드 동시 6건): 조회 전부 200, 업로드는 2건만 받고 나머지 거절, 최고 RSS 312MB. 운영 인스턴스(CPU 0.1)의 처리량을 보증하는 수치는 아니다.
- **방문 집계**(`backend/lib/metrics.mjs`): 화면이 바뀔 때 `POST /api/hit` 으로 화면 이름과 처음 들어온 사이트의 도메인·`utm_source` 만 보낸다. 쿠키와 외부 분석 도구는 쓰지 않고, 방문자는 (IP+브라우저+날짜+서버 비밀값) 해시로 그날만 구분한다(IP 원문 미저장, 검색 로봇 제외). `GET /api/stats` 는 날짜별 페이지뷰·방문자·가입·글 수 합계만 공개하고, 화면별·유입별 수는 `GET /api/admin/metrics`(관리 토큰)에 있다. 1분마다 `metrics.json` 으로 저장되어 Postgres에 동기화된다.

## 저절로 도는 홍보 통로 (2026-12-26)

- **일정 페이지·RSS·캘린더**(`frontend/schedule-pages.mjs`, Vercel 함수 `api/schedule.mjs`): `/schedule/{ko,ja}/{concerts,tickets}/`, `/schedule/{ko,ja}/rss.xml`, `/schedule/{ko,ja}/tickets.ics`, `/sitemap-live.xml`. 백엔드의 공개 조회를 30분 캐시로 옮긴다. 백엔드가 답하지 않으면 빈 페이지를 저장하지 않고 503을 준다.
- **가이드 정적 페이지**(`frontend/guide-pages.mjs`): `/how-to/{ko,ja}/{japan-tickets,korea-tickets,fanclub,faq}/`. 화면과 같은 자료(`guide-data.ts`, `faq-data.ts`)로 빌드 때 만든다.
- **검색 엔진 알림**(`scripts/indexnow.mjs`, GitHub Actions `indexnow`): 매일 06:20 KST에 최근 3일 안에 바뀐 주소를 IndexNow로 보낸다. 받았다는 뜻이지 색인 보장은 아니다. 구글은 IndexNow를 쓰지 않으므로 Search Console 사이트맵으로 받는다(`frontend/public/googlee6423c1c48526c22.html`은 소유 확인 파일이라 지우지 않는다).
- **새 댓글 알림**(`backend/lib/push.mjs`): 회원이 켠 경우에만 보낸다. 열쇠는 첫 사용 때 만들어 저장소 `social/push-key`에 두므로 환경변수가 필요 없다. 이 값을 지우면 모든 구독이 끊긴다. 허용한 알림 서버 주소로만 보내고 댓글 본문은 싣지 않는다.
- **효과 확인**: 공개 `/api/stats`의 `source`(검색·직접·그 밖)와 `campaign`(링크에 붙인 `utm_source`)만 합계로 보인다. 사이트별 수는 관리자용이다.
