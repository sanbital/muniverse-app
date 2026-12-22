// 기존 화면에서 새 메뉴로 돌아가는 링크만 추가합니다
const nav = document.createElement('nav')
nav.className = 'pm-next'
nav.setAttribute('aria-label', '새 메뉴')
nav.innerHTML = '<a href="./#/daily">일별 업무</a><a href="./#/weekly">주간 업무</a><a href="./#/live">실시간 검수</a>'
document.body.prepend(nav)
