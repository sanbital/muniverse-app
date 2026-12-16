'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const api = require('../live/streaming-diffusion.js');
const post = (id, more = {}) => ({ id, eventYear: 2026, verification: 'original', scope: 'streaming', kind: 'fan_post', region: 'jp', url: 'https://x.com/fan/status/' + id, metrics: { views: null }, ...more });
const regions = [
  { id: 'jp', counted: true, basis: 'language', domestic: false },
  { id: 'kr', counted: true, basis: 'community', domestic: true },
  { id: 'unknown', counted: false, basis: 'unknown' },
  { id: 'localized', counted: false, basis: 'localized_guide' },
  { id: 'cn', counted: true, basis: 'public_location' }
];
test('deduplicates X aliases, tracking parameters and a reply in the same conversation', () => {
  const data = { regions, posts: [post('123'), post('other', { url: 'https://twitter.com/other/status/123?s=20' }), post('124', { conversationKey: 'x:123' })] };
  assert.equal(api.derive(data).streamingCount, 1);
});
test('DC pagination and Reddit comment permalinks do not inflate post counts', () => {
  assert.equal(api.canonicalKey('https://gall.dcinside.com/mgallery/board/view/?id=fromis&no=42&page=1'), api.canonicalKey('https://gall.dcinside.com/mgallery/board/view/?no=42&id=fromis&page=3'));
  assert.equal(api.canonicalKey('https://www.reddit.com/r/kpophelp/comments/abcde/title/comment123/'), api.canonicalKey('https://reddit.com/r/kpophelp/comments/abcde/title/'));
});
test('only Muniverse streaming mentions count; event-only posts are excluded', () => {
  const stats = api.derive({ regions, posts: [post('1', { metrics: { views: 100 } }), post('2', { region: 'unknown', metrics: { views: 10 } }), post('3', { region: 'localized' }), post('4', { region: 'cn', scope: 'lineup', metrics: { views: 999 } })] });
  assert.equal(stats.regionCount, 1);
  assert.equal(stats.totalPosts, 3);
  assert.equal(stats.streamingCount, 3);
  assert.equal(stats.knownViews, 110);
});
test('missing metrics stay unknown; numeric zero is a confirmed view count', () => {
  const stats = api.derive({ regions, posts: [post('1'), post('2', { metrics: { views: 0 } }), post('3', { metrics: { views: '1000' } }), post('4', { metrics: { views: -2 } })] });
  assert.equal(stats.knownViews, 0);
  assert.equal(stats.viewCoverage, 1);
});
test('old events, official posts, unverified snippets, unsafe links and duplicate translations are excluded', () => {
  const posts = [post('1', { eventYear: 2025 }), post('2', { official: true }), post('3', { verification: 'indexed' }), post('4', { url: 'javascript:alert(1)' }), post('5', { duplicateOf: 'original' }), post('6', { kind: 'translation' })];
  assert.equal(api.derive({ regions, posts }).totalPosts, 0);
  assert.equal(api.safeUrl('http://example.com'), '');
  assert.equal(api.safeUrl('https://example.com/article'), 'https://example.com/article');
});
test('region aliases share one counting key and unsafe unknown bases cannot be promoted by a flag', () => {
  const aliases = [{ id: 'a', countKey: 'jp', counted: true, basis: 'language' }, { id: 'b', countKey: 'jp', counted: true, basis: 'fanbase' }, { id: 'c', counted: true, basis: 'unknown' }, { id: 'd', counted: true, basis: 'monitoring_target' }];
  assert.equal(api.derive({ regions: aliases, posts: [post('1', { region: 'a' }), post('2', { region: 'b' }), post('3', { region: 'c' }), post('4', { region: 'd' })] }).regionCount, 1);
});
test('source groups preserve every original URL once', () => {
  const posts = [post('1'), post('2', { region: 'kr' }), post('3', { region: 'missing' })];
  const grouped = api.groupPosts({ regions }, posts);
  assert.deepEqual(grouped.flatMap(g => g.posts.map(p => p.url)).sort(), posts.map(p => p.url).sort());
});
test('published data meets the public-data contract and history matches derived counts', () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../live/streaming-diffusion.json'), 'utf8'));
  assert.ok(api.validData(data));
  assert.equal(data.collection.intervalMinutes, 5);
  assert.equal(new Set(data.regions.map(r => r.id)).size, data.regions.length);
  assert.equal(new Set(data.posts.map(p => p.id)).size, data.posts.length);
  const registry = new Set(data.regions.map(r => r.id));
  const thaiReply = data.posts.find(p => p.id === 'E07');
  assert.ok(thaiReply);
  assert.match(thaiReply.url, /2132327081396826623/);
  assert.equal(thaiReply.metrics.views, null);
  assert.ok(!data.posts.some(p => p.id === 'E05'));
  const chinesePost = data.posts.find(p => p.id === 'sina:5371239818068417');
  assert.equal(chinesePost.region, 'kr');
  assert.equal(chinesePost.language, '중국어 간체');
  for (const id of ['cn', 'tw', 'hk', 'mo']) {
    const region = data.regions.find(r => r.id === id);
    assert.equal(region.monitored, true);
    assert.equal(region.counted, false);
    assert.ok(!data.posts.some(p => p.region === id));
  }
  for (const p of data.posts) {
    assert.equal(p.scope, 'streaming', p.id + ' is outside the Muniverse streaming scope');
    assert.ok(registry.has(p.region), p.id + ' region missing');
    assert.ok(api.safeUrl(p.url), p.id + ' unsafe URL');
    for (const key of ['views', 'reposts', 'likes']) assert.ok(p.metrics[key] === null || (typeof p.metrics[key] === 'number' && p.metrics[key] >= 0 && Number.isFinite(p.metrics[key])), p.id + ' invalid ' + key);
  }
  const stats = api.derive(data), latest = data.history.at(-1);
  for (const [key, value] of Object.entries({ totalPosts: stats.totalPosts, streamingPosts: stats.streamingCount, regionCount: stats.regionCount, knownViews: stats.knownViews, viewCoverage: stats.viewCoverage })) assert.equal(latest[key], value, key);
});
test('all original dashboard tabs and source controls remain and the streaming assets load after base styles', () => {
  const html = fs.readFileSync(path.join(__dirname, '../live/index.html'), 'utf8');
  for (const id of ['dashboard', 'votes', 'sales', 'streaming', 'refresh', 'source-times', 'vote-search', 'sale-search']) assert.match(html, new RegExp('id="' + id + '"'));
  assert.ok(html.indexOf('streaming-diffusion.css') > html.indexOf('</style>'));
  assert.match(html, /'dashboard', 'votes', 'sales', 'streaming'/);
  assert.match(html, /5분 간격 조사/);
  assert.match(html, /src="\.\/streaming-diffusion\.js\?v=/);
});
test('the view renders country groups, filters posts, keeps links and preserves the last data on refresh failure', async () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../live/streaming-diffusion.json'), 'utf8'));
  data.collection = { status: 'seeded', lastSuccessAt: null };
  data.history = [{ kind: 'initial' }];
  const stats = api.derive(data), elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, { value: '', innerHTML: '', textContent: '', className: '', listeners: {}, addEventListener(type, callback) { this.listeners[type] = callback; } });
    return elements.get(id);
  }
  const doc = { baseURI: 'https://example.com/live/', getElementById: element, addEventListener() {}, hidden: false };
  let requests = 0, fail = false;
  const win = { location: { hash: '#streaming' }, addEventListener() {}, fetch: async () => { requests++; if (fail) throw Error('offline'); return { ok: true, json: async () => data }; } };
  const view = api.mount(doc, win);
  await view.refresh(true);
  assert.equal((element('diffusion-country-list').innerHTML.match(/class="diffusion-post"/g) || []).length, stats.totalPosts);
  const pending = data.regions.filter(r => r.monitored && !stats.posts.some(p => p.region === r.id));
  assert.equal(element('diffusion-monitoring').hidden, pending.length === 0);
  for (const region of pending) {
    assert.ok(element('diffusion-monitoring-regions').innerHTML.includes(region.label));
    assert.ok(element('diffusion-region-filter').innerHTML.includes(region.label + ' (0 · 수집 중)'));
  }
  assert.equal((element('diffusion-country-list').innerHTML.match(/<details class="diffusion-post-details">/g) || []).length, stats.totalPosts);
  assert.match(element('diffusion-country-list').innerHTML, /<summary class="diffusion-post-summary"><span class="diffusion-post-title">[^<]+<\/span><\/summary><div class="diffusion-post-content">/);
  assert.ok(element('diffusion-country-list').innerHTML.includes('rel="noopener noreferrer"'));
  assert.ok(element('diffusion-metrics').innerHTML.includes('첫 집계'));
  data.collection = { intervalMinutes: 5, status: 'partial', lastSuccessAt: new Date(Date.now() - 3600000).toISOString(), cadenceStartedAt: new Date().toISOString() };
  await view.refresh(true);
  assert.match(element('status').textContent, /5분 간격 조사 시작 · 기존 자료 표시/);
  element('diffusion-region-filter').value = 'jp';
  element('diffusion-region-filter').listeners.change();
  assert.equal((element('diffusion-country-list').innerHTML.match(/class="diffusion-post"/g) || []).length, stats.posts.filter(p => p.region === 'jp').length);
  element('diffusion-region-filter').value = 'cn';
  element('diffusion-region-filter').listeners.change();
  assert.match(element('diffusion-country-list').innerHTML, /중국 본토의 Muniverse 스트리밍 공개 원문을 아직 확보하지 못했습니다/);
  element('diffusion-region-filter').value = '';
  element('diffusion-search').value = 'KiiiKiii 포토카드 구매 글';
  element('diffusion-search').listeners.input();
  assert.equal((element('diffusion-country-list').innerHTML.match(/class="diffusion-post"/g) || []).length, 1);
  const before = requests;
  await view.refresh(false);
  assert.equal(requests, before);
  const retained = element('diffusion-country-list').innerHTML;
  fail = true;
  await view.refresh(true);
  assert.equal(element('diffusion-country-list').innerHTML, retained);
  assert.match(element('status').textContent, /마지막으로 확인한 자료/);
});
