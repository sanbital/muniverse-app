# 뮤니버스 독립 수집기

공개 주소: https://sanbital.github.io/muniverse-app/live/

Windows 예약 작업 Muniverse Live Collector가 전용 Playwright 브라우저와 읽기 API로 운영 데이터를 60초마다 수집한다. ChatGPT의 대화 상태·예약 실행·브라우저 창 표시 여부와 무관하게 동작한다. 이 PC가 켜져 있고 사용자 로그온 상태여야 한다.

## 실행

- 프로그램: scripts/independent-collector.mjs
- 예약 작업 설치: scripts/install-collector-task.ps1
- 재시작: Stop-ScheduledTask 후 Start-ScheduledTask -TaskName 'Muniverse Live Collector'
- 실행 상태: 사용자 AppData/Local/Muniverse/LiveCollector/health.json 또는 http://127.0.0.1:4181/health
- 공개 저장 결과: https://kkaoerbblpuszptiibvo.supabase.co/functions/v1/muniverse-live/public-snapshot

예약 작업은 로그온 시 자동 시작하고 비정상 종료 시 1분 후 재시도한다. 창은 숨김 상태로 실행한다. 로컬 4181 포트가 중복 실행을 막는다. 프로그램은 실행 시작 시각을 기준으로 60초 주기를 유지하고 중복 수집이나 지난 실행 재생을 하지 않는다.

## 정상 판정

health.json의 recentSuccesses가 세 번 이상 이어지고 실제 공개 API의 capturedAt·voteCheckedAt·salesCheckedAt이 각각 갱신되어야 한다. 간격은 통신 지연을 감안해 55~65초를 기준으로 확인한다. 설정에 1분으로 적힌 것, 수동 실행 한 번의 성공만으로 정상 판정하지 않는다.

lastSuccessAt과 공개 수집 시각이 120초 이상 지연되면 예약 작업과 lastError를 점검한다. 작업이 꺼져 있을 때만 Start-ScheduledTask로 복구한다. 이미 실행 중인 수집기나 다른 Chrome 프로세스를 종료하지 않는다. 인증 만료는 새 인증 코드로 정상 로그인해야 하며 우회하지 않는다.

## 로그인과 비밀값

scripts/admin-login.mjs는 관리자 아이디·비밀번호를 숨김 표준 입력으로 받아 정상 Cognito 로그인 후 인증 코드를 요구한다. scripts/configure-collector.mjs도 수집 전용 쓰기 인증값을 숨김 표준 입력으로 받는다. 비밀번호·인증 코드는 저장하지 않는다.

이 수집기에서 새로 발급받은 로그인 세션과 수집 인증값은 Windows DPAPI CurrentUser로 암호화해 사용자 AppData/Local/Muniverse/LiveCollector의 session.dpapi와 config.dpapi에 보관한다. 기존 PC Chrome이나 ChatGPT 클라우드 브라우저의 쿠키를 복사하지 않는다. 계정·비밀값·복호화 결과를 소스·명령 인수·로그·시트·공개 JSON에 넣지 않는다.

Playwright 런타임은 scripts/install-collector-runtime.py가 Microsoft의 npm 패키지 playwright-core 1.66.0을 내려받고 SHA-512 무결성을 검증한다. 설치된 Chrome을 별도의 숨김 브라우저로 실행하며 기존 사용자 브라우저 프로필을 사용하지 않는다. 정상 새로고침 클릭으로 로그인 활동 시간을 갱신한다.

## 데이터 검증과 보관

- 현재 투표중 목록 개수, 실제 반환 행 수를 대조한다.
- 투표별 재화 소비 조회의 paidPoint·adPoint·freePoint를 골드·애드·프리루미 사용량으로 기록한다. 투표 설정의 1표당 사용량과 혼동하지 않는다.
- 전체 후보 득표로 총 투표수를 구하고 상위 최대 5명을 정렬한다. 세 루미 사용량의 합계가 총 사용량과 같아야 한다.
- 판매중 상품 목록의 판매개수와 결제완료 굿즈 엑셀 합계·옵션 수량을 대조한다. 국가코드 KR은 국내, 나머지 비어 있지 않은 코드는 해외다.
- 엑셀은 메모리에서 집계하며 원시 고객 행을 디스크에 보관하지 않는다. 이메일·주소·주문번호를 업로드하거나 기록하지 않는다.
- 영상 Rewards 3은 기존 국가 검증값과 판매개수가 같을 때만 국가 집계를 재사용한다. 수량이 바뀌면 국가 확인을 먼저 한다. 기존 영상 2개는 국내/해외가 미확인임을 표시한다.
- 실패한 섹션의 이전 값과 수집 시각은 유지하고 성공한 섹션을 저장한다. 시각만 현재로 바꾸지 않는다.
- 최신 JSON 1행과 JPEG 1개를 덮어쓰고 공개 API에서 다시 읽어 검증한다. 공개 JSON은 집계 필드만 허용하며 쓰기는 전용 인증값이 있어야 한다.

## ChatGPT 예약 작업

이 대화의 기존 1분 예약 작업은 이제 health.json과 공개 API를 읽는 상태 점검만 한다. 데이터를 수집하거나 전용 브라우저를 중복 조작하지 않는다. 정상일 때 알림은 보내지 않고 2분 이상 지연·인증 오류·중복되지 않는 복구 실패만 알린다.

기존 scripts/browser-collector.js와 collector-bridge.mjs는 수동 비상 점검용이다. 독립 수집기가 실행 중일 때 호출하지 않는다. 원본 Google 시트 갱신 작업은 별도로 유지된다.

