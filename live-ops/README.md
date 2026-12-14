# 뮤니버스 실시간 운영 현황

관리자 메인 화면, 진행 중 투표, 판매 중 상품을 한 곳에서 확인하는 웹 페이지입니다. 웹 페이지는 1분마다 최신 스냅샷을 읽습니다. 모바일에서는 판매 상품과 옵션을 카드로 표시하고, 대시보드 캡처 원본을 확대해 볼 수 있습니다. 조회는 공개하며 데이터 변경은 전용 수집 인증값으로 보호합니다.

## 구성

독립 수집기는 Windows 예약 작업에서 전용 Playwright 브라우저와 읽기 API를 60초마다 실행한다.

- GitHub Pages: 로그인 없는 공개 조회 화면 (https://sanbital.github.io/muniverse-app/live/)
- Site Worker: 소유자 전용 화면과 인증된 수집 경로
- Supabase Edge Function: 읽기 및 일회용 토큰을 이용한 업로드
- Supabase PostgreSQL: 최신 JSON 스냅샷 1행
- Supabase Storage: 비공개 `dashboard-latest.jpg` 1개

이전 스냅샷 행과 캡처 파일을 갱신하며 이력 테이블이나 버전 기능은 사용하지 않습니다. 스크린샷에 고객 개인정보가 들어가지 않도록 메인 대시보드만 캡처합니다.

## 수집 데이터

현재 수집 경로와 실행 절차는 COLLECTOR.md를 따른다. 전용 수집기가 어드민의 정상 조회 API와 별도 숨김 브라우저를 사용해 읽고 Supabase의 인증된 쓰기 경로로 직접 업로드한다. ChatGPT 대화·인앱 브라우저·원본 시트 갱신·매 실행의 커넥터 인증에 의존하지 않는다. 각 투표에는 골드루미·애드루미·프리루미 사용량과 합계가 따로 표시된다.

수집기는 현재 PC의 사용자 로그온 상태에서 실행하며 예약 작업이 로그온 시 자동 시작한다. 로그인 세션과 수집 인증값은 Windows DPAPI CurrentUser로 암호화해 소스 밖에 보관한다. 비밀번호·인증 코드는 저장하지 않는다. 고객 원시 행은 메모리에서 집계하고 최신 집계와 캡처 1개만 업로드한다.

공개 화면은 Supabase 함수의 public-snapshot과 public-image를 읽는다. 공개 JSON은 집계 필드만 허용하며 쓰기 경로는 인증이 필요하다. Storage 버킷과 데이터 테이블은 비공개로 유지한다. node scripts/build.mjs가 생성한 dist/public/index.html을 GitHub 저장소 main의 live/index.html로 게시한다.

`snapshot` 필드는 `dashboard`, `votes`, `sales`를 가진 JSON입니다. 투표는 진행 중인 항목별 총 득표, 사용 루미, 상위 5위 후보를 담습니다. 판매는 결제완료 수량을 상품·옵션별 국내/해외로 집계합니다. 수량 검증을 통과한 항목만 올립니다. 주문번호, 이메일, 고객 정보는 올리지 않습니다.

업로드 전에는 `muniverse_live_control`의 단기 토큰을 발급합니다. 업로드 성공 후 토큰을 비웁니다. Site의 `MUNIVERSE_READ_TOKEN`은 비밀 환경 변수로 설정합니다.

## 배포

화면은 worker/page.html에서 수정합니다. 빌드가 이 HTML을 Worker 파일에 포함합니다. 로컬 미리보기 스크립트는 읽기 토큰을 표준 입력으로 받습니다.

`node scripts/build.mjs`로 `dist/server/index.js`를 만들고 Sites 워크플로로 배포합니다. Supabase 함수는 `supabase/functions/muniverse-live/index.ts`를 배포합니다. `READ_HASH`는 Site 비밀 읽기 토큰의 SHA-256 해시입니다.

