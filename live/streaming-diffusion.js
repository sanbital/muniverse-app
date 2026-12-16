(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MuniverseDiffusion = api;
  if (root.document && root.document.getElementById('streaming')) {
    root.streamingDiffusionView = api.mount(root.document, root);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var YEAR = 2026;
  var COUNTABLE_BASES = ['community', 'language', 'fanbase', 'public_location', 'self_reported'];
  function safeUrl(value) {
    try { var u = new URL(value); return u.protocol === 'https:' ? u.href : ''; }
    catch (_) { return ''; }
  }
  function canonicalKey(value) {
    var safe = safeUrl(value);
    if (!safe) return '';
    var u = new URL(safe), host = u.hostname.toLowerCase(), match;
    if (/(^|\.)(x\.com|twitter\.com)$/.test(host)) {
      match = u.pathname.match(/\/status\/(\d+)/);
      if (match) return 'x:' + match[1];
    }
    if (/(^|\.)reddit\.com$/.test(host)) {
      match = u.pathname.match(/\/comments\/([a-z0-9]+)/i);
      if (match) return 'reddit:' + match[1].toLowerCase();
    }
    if (/(^|\.)dcinside\.com$/.test(host) && u.searchParams.get('id') && u.searchParams.get('no')) {
      return 'dc:' + u.searchParams.get('id') + ':' + u.searchParams.get('no');
    }
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'ref', 'page', 'category'].forEach(function (key) { u.searchParams.delete(key); });
    u.hash = '';
    u.hostname = host.replace(/^www\./, '');
    u.searchParams.sort();
    return u.href.replace(/\/$/, '');
  }
  function metric(post, key) {
    var value = post.metrics && post.metrics[key];
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
  }
  function eligible(post) {
    return post && post.eventYear === YEAR && post.verification === 'original' && !post.official &&
      !post.duplicateOf && post.kind !== 'translation' && post.scope === 'streaming' && !!safeUrl(post.url);
  }
  function uniquePosts(data) {
    var found = new Map();
    (Array.isArray(data.posts) ? data.posts : []).filter(eligible).forEach(function (post) {
      var key = post.conversationKey || canonicalKey(post.url);
      if (!found.has(key)) found.set(key, post);
    });
    return Array.from(found.values());
  }
  function derive(data) {
    var posts = uniquePosts(data);
    var regions = new Map((data.regions || []).map(function (r) { return [r.id, r]; }));
    var counted = new Map(), covered = 0, knownViews = 0, reposts = 0;
    posts.forEach(function (p) {
      var region = regions.get(p.region);
      if (region && region.counted === true && COUNTABLE_BASES.includes(region.basis)) counted.set(region.countKey || region.id, region);
      var views = metric(p, 'views');
      if (views !== null) { covered++; knownViews += views; }
      var rt = metric(p, 'reposts'); if (rt !== null) reposts += rt;
    });
    var domestic = Array.from(counted.values()).filter(function (r) { return r.domestic; }).length;
    return { posts: posts, streamingPosts: posts, totalPosts: posts.length, streamingCount: posts.length,
      regionCount: counted.size, domesticRegions: domestic,
      foreignRegions: counted.size - domestic, knownViews: knownViews, viewCoverage: covered, reposts: reposts };
  }
  function publishedOrder(post) {
    var value = post && post.publishedAt;
    if (!value) return -Infinity;
    var stamp = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(value) ? value + 'T00:00:00+09:00' : value);
    return Number.isFinite(stamp) ? stamp : -Infinity;
  }
  function newestFirst(a, b) {
    var aTime = publishedOrder(a), bTime = publishedOrder(b);
    return aTime === bTime ? 0 : bTime > aTime ? 1 : -1;
  }
  function groupPosts(data, posts) {
    var ordered = posts.slice().sort(newestFirst);
    var groups = (data.regions || []).map(function (region) { return { region: region, posts: ordered.filter(function (p) { return p.region === region.id; }) }; });
    var known = new Set((data.regions || []).map(function (r) { return r.id; }));
    var extra = ordered.filter(function (p) { return !known.has(p.region); });
    if (extra.length) groups.push({ region: { id: 'unassigned', label: '국가·지역 미상', note: '국가를 확인할 근거가 부족한 글입니다.' }, posts: extra });
    return groups.filter(function (g) { return g.posts.length; }).sort(function (a, b) { return newestFirst(a.posts[0], b.posts[0]); });
  }
  function displayPostTime(value) {
    if (!value) return '게시일시 미확인';
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.replaceAll('-', '.') + ' · 시간 미확인';
    var stamp = Date.parse(value);
    if (!Number.isFinite(stamp)) return '게시일시 미확인';
    var parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(stamp);
    var values = {};
    parts.forEach(function (part) { values[part.type] = part.value; });
    return values.year + '.' + values.month + '.' + values.day + ' ' + values.hour + ':' + values.minute + ' KST';
  }
  function displayTime(value) {
    if (!value) return '미확인';
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.replaceAll('-', '.');
    var stamp = Date.parse(value);
    if (!Number.isFinite(stamp)) return '미확인';
    return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(stamp);
  }
  function validData(data) {
    return data && data.schemaVersion === 1 && data.eventYear === YEAR && Array.isArray(data.posts) && Array.isArray(data.regions);
  }
  function esc(value) { return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function number(value) { return Number.isFinite(value) ? value.toLocaleString('ko-KR') : '—'; }
  function slug(value) { return String(value).replace(/[^a-z0-9_-]/gi, '') || 'unknown'; }
  function mount(doc, win) {
    var dataset = null, loading = null, lastFetchAt = 0, networkError = false;
    var $ = function (id) { return doc.getElementById(id); };
    var active = function () { return win.location.hash.slice(1) === 'streaming'; };
    var url = new URL('./streaming-diffusion.json', doc.baseURI);
    var labels = { fan_post: '팬 게시글', community_post: '커뮤니티', question: '시청 문의', guide: '시청 가이드', media_article: '매체 기사' };
    var opinions = { criticism: '구성 비판', purchase: '구매 자가 보고', question: '질문', anticipation: '무대 기대' };
    function updateStatus() {
      if (!active()) return;
      var text, mode = 'ok';
      var interval = Number(dataset && dataset.collection && dataset.collection.intervalMinutes) || 5;
      var cadence = interval + '분 간격 조사';
      if (!dataset) { text = networkError ? '확산 자료 조회 실패 · 다시 새로고침해 주세요' : '스트리밍권 확산 자료를 불러오는 중'; mode = networkError ? 'bad' : ''; }
      else if (networkError) { text = '새 자료 조회 실패 · 마지막으로 확인한 자료 표시 중'; mode = 'bad'; }
      else if (dataset.collection && dataset.collection.status === 'failed') { text = '이번 확산 조사 실패 · 마지막 확인 자료 표시 중'; mode = 'bad'; }
      else if (!dataset.collection || !dataset.collection.lastSuccessAt) { text = '기존 조사 자료 반영 · ' + cadence + ' 대기'; }
      else {
        var stamp = Date.parse(dataset.collection.lastSuccessAt), started = Date.parse(dataset.collection.cadenceStartedAt);
        var awaitingFirstRun = Number.isFinite(started) && started > stamp;
        var freshnessBase = awaitingFirstRun ? started : stamp;
        var stale = !Number.isFinite(freshnessBase) || Date.now() - freshnessBase > Math.max(interval * 2 + 5, 15) * 60000;
        text = '확산 조사 ' + displayTime(dataset.collection.lastSuccessAt) + ' KST · ' + (stale ? '정기 조사 지연' : awaitingFirstRun ? cadence + ' 시작 · 기존 자료 표시' : dataset.collection.status === 'partial' ? '일부 확인 제한 · ' + cadence : cadence);
        mode = stale ? 'bad' : 'ok';
      }
      $('status').textContent = text;
      $('dot').className = 'dot ' + mode;
    }
    function renderMetrics() {
      var stats = derive(dataset), history = dataset.history || [];
      var latestResearch = history.slice().reverse().find(function (entry) { return entry.kind === 'research'; });
      var delta = latestResearch && Number.isFinite(latestResearch.newStreamingPosts) ? latestResearch.newStreamingPosts : latestResearch && Number.isFinite(latestResearch.newPosts) ? latestResearch.newPosts : null;
      var metrics = [
        ['확산 확인 지역·언어권', number(stats.regionCount) + '개', '국내 ' + stats.domesticRegions + ' · 해외·외국어권 ' + stats.foreignRegions],
        ['스트리밍 언급 글', number(stats.streamingCount) + '건', 'Muniverse 중계·상품 언급 원문만 집계'],
        ['확인 조회수 합계', number(stats.knownViews) + '회', '조회수 확인 ' + stats.viewCoverage + '/' + stats.streamingCount + '건 · 중복 이용자 포함'],
        ['직전 조사 대비 신규', delta === null ? '첫 집계' : '+' + number(delta) + '건', delta === null ? '다음 조사부터 증감 표시' : '스트리밍 언급 신규 게시글·기사']
      ];
      $('diffusion-metrics').innerHTML = metrics.map(function (m) { return '<div class="metric"><span>' + esc(m[0]) + '</span><strong>' + esc(m[1]) + '</strong><small>' + esc(m[2]) + '</small></div>'; }).join('');
      var last = dataset.collection && dataset.collection.lastSuccessAt;
      $('diffusion-updated').textContent = last ? '최근 조사 ' + displayTime(last) + ' KST · 자료 반영 ' + displayTime(dataset.updatedAt) + ' KST' : '기존 조사 ' + esc(dataset.researchDate || '') + ' 기준 · 정기 조사 대기';
      $('diffusion-health').textContent = dataset.collection && dataset.collection.note || '';
      var current = $('diffusion-region-filter').value;
      var activeRegions = new Set(stats.posts.map(function (p) { return p.region; }));
      var pendingRegions = (dataset.regions || []).filter(function (r) { return r.monitored === true && !activeRegions.has(r.id); });
      $('diffusion-region-filter').innerHTML = '<option value="">모든 국가·지역</option>' + groupPosts(dataset, stats.posts).map(function (g) { return '<option value="' + esc(g.region.id) + '">' + esc(g.region.label) + ' (' + g.posts.length + ')</option>'; }).join('') + pendingRegions.map(function (r) { return '<option value="' + esc(r.id) + '">' + esc(r.label) + ' (0 · 수집 중)</option>'; }).join('');
      $('diffusion-region-filter').value = current;
      $('diffusion-region-jumps').innerHTML = groupPosts(dataset, stats.posts).map(function (g) { return '<button type="button" data-diffusion-jump="' + esc(g.region.id) + '">' + esc(g.region.label) + ' <b>' + g.posts.length + '</b></button>'; }).join('');
      $('diffusion-monitoring').hidden = pendingRegions.length === 0;
      $('diffusion-monitoring-regions').innerHTML = pendingRegions.map(function (r) { return '<span class="diffusion-monitoring-region">' + esc(r.label) + ' <b>0건</b></span>'; }).join('');
      renderPosts();
      updateStatus();
    }
    function postHtml(p) {
      var href = safeUrl(p.url), views = metric(p, 'views'), repost = metric(p, 'reposts');
      var kindLabel = labels[p.kind] || '게시글';
      var badge = '<span class="diffusion-badge">' + esc(kindLabel) + '</span>';
      if (opinions[p.sentiment]) badge += '<span class="diffusion-badge opinion">' + esc(opinions[p.sentiment]) + '</span>';
      var sources = (p.supportingUrls || []).filter(function (s) { return !!safeUrl(s.url); }).map(function (s) { return '<a href="' + esc(safeUrl(s.url)) + '" target="_blank" rel="noopener noreferrer">' + esc(s.label) + ' ↗</a>'; }).join('');
      var counts = views === null ? '조회수 미확인' : '조회 ' + number(views) + '회';
      if (repost !== null) counts += ' · 재게시 ' + number(repost) + '회';
      var published = p.publishedAt ? '<time class="diffusion-post-time" datetime="' + esc(p.publishedAt) + '">' + esc(displayPostTime(p.publishedAt)) + '</time>' : '<span class="diffusion-post-time">게시일시 미확인</span>';
      return '<li class="diffusion-post"><details class="diffusion-post-details"><summary class="diffusion-post-summary"><span class="diffusion-post-summary-main"><span class="diffusion-post-title">' + esc(p.title) + '</span>' + published + '</span></summary><div class="diffusion-post-content"><div class="diffusion-post-badges">' + badge + '</div>' +
        '<div class="diffusion-post-meta">' + esc(p.platform) + ' · ' + esc(p.language || '언어 미확인') + ' · ' + esc(p.author) + ' · ' + esc(p.publishedAt ? displayTime(p.publishedAt) : '게시일 미확인') + '</div>' +
        '<p>' + esc(p.summary) + '</p><div class="diffusion-post-bottom"><span>' + esc(counts) + (views !== null ? ' <small>(지표 ' + esc(displayTime(p.metricsCheckedAt)) + ' 기준)</small>' : '') + '</span><div><a class="diffusion-open" href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">원문 보기 ↗</a><button type="button" class="diffusion-copy" data-copy-url="' + esc(href) + '">링크 복사</button></div></div>' +
        (sources ? '<div class="diffusion-evidence">' + sources + '</div>' : '') + '</div></details></li>';
    }
    function renderPosts() {
      if (!dataset) return;
      var stats = derive(dataset), region = $('diffusion-region-filter').value, query = $('diffusion-search').value.trim().toLowerCase();
      var list = stats.posts.filter(function (p) {
        return (!region || p.region === region) && (!query || [p.title, p.summary, p.author, p.platform, p.language].join(' ').toLowerCase().includes(query));
      });
      var groups = groupPosts(dataset, list);
      $('diffusion-list-summary').textContent = '표시 ' + list.length + '건 · 최신순 · ' + groups.length + '개 국가·지역 묶음 / 전체 스트리밍 자료 ' + stats.totalPosts + '건';
      var selected = (dataset.regions || []).find(function (r) { return r.id === region; });
      var emptyMessage = selected && selected.monitored ? selected.label + '의 Muniverse 스트리밍 공개 원문을 아직 확보하지 못했습니다.' : '조건에 맞는 게시글이 없습니다.';
      $('diffusion-country-list').innerHTML = groups.length ? groups.map(function (g) {
        return '<article class="card diffusion-country" id="diffusion-region-' + slug(g.region.id) + '"><div class="diffusion-country-head"><h2>' + esc(g.region.label) + '</h2><b>' + g.posts.length + '건</b></div><p class="muted">' + esc(g.region.note || '') + '</p><ol class="diffusion-posts">' + g.posts.map(postHtml).join('') + '</ol></article>';
      }).join('') : '<div class="empty">' + esc(emptyMessage) + '</div>';
    }
    async function refresh(force) {
      if (loading) return loading;
      if (!force && dataset && Date.now() - lastFetchAt < 55000) { updateStatus(); return; }
      loading = (async function () {
        var controller = new AbortController(), timer = setTimeout(function () { controller.abort(); }, 15000);
        try {
          var requestUrl = new URL(url); requestUrl.searchParams.set('t', String(Date.now()));
          var response = await win.fetch(requestUrl.href, { cache: 'no-store', signal: controller.signal });
          if (!response.ok) throw Error('HTTP ' + response.status);
          var next = await response.json();
          if (!validData(next)) throw Error('잘못된 확산 자료 형식');
          dataset = next; networkError = false; lastFetchAt = Date.now(); renderMetrics();
        } catch (_) {
          networkError = true;
          if (!dataset) { $('diffusion-country-list').innerHTML = '<div class="empty">확산 자료를 불러오지 못했습니다. 잠시 후 다시 새로고침해 주세요.</div>'; }
          updateStatus();
        } finally { clearTimeout(timer); loading = null; }
      }());
      return loading;
    }
    ['diffusion-region-filter', 'diffusion-search'].forEach(function (id) { $(id).addEventListener(id === 'diffusion-search' ? 'input' : 'change', renderPosts); });
    $('diffusion-region-jumps').addEventListener('click', function (event) {
      var button = event.target.closest('[data-diffusion-jump]');
      if (!button) return;
      $('diffusion-region-filter').value = ''; $('diffusion-search').value = ''; renderPosts();
      var target = $('diffusion-region-' + slug(button.dataset.diffusionJump));
      if (target) target.scrollIntoView({ behavior: win.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    });
    $('diffusion-country-list').addEventListener('click', async function (event) {
      var button = event.target.closest('[data-copy-url]'); if (!button) return;
      try { await win.navigator.clipboard.writeText(button.dataset.copyUrl); button.textContent = '복사 완료'; }
      catch (_) { button.textContent = '원문 링크를 길게 눌러 복사'; }
      setTimeout(function () { if (button.isConnected) button.textContent = '링크 복사'; }, 2200);
    });
    win.addEventListener('hashchange', function () { if (active()) { refresh(true); updateStatus(); } });
    doc.addEventListener('visibilitychange', function () { if (!doc.hidden && active()) refresh(); });
    refresh(true);
    return { refresh: refresh, activate: function () { refresh(); updateStatus(); } };
  }
  return { safeUrl: safeUrl, canonicalKey: canonicalKey, metric: metric, eligible: eligible, uniquePosts: uniquePosts, derive: derive, groupPosts: groupPosts, displayTime: displayTime, displayPostTime: displayPostTime, validData: validData, mount: mount };
}));
