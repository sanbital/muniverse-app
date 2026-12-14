// Independent 60-second collector. No ChatGPT turn or browser session is needed.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { AdminAPI } from "./admin-api.mjs";
import { loadProtected, saveProtected, stateDirectory } from "./session-store.mjs";

const ORIGIN = "https://admin.muniverse.io";
const UPSTREAM = "https://kkaoerbblpuszptiibvo.supabase.co/functions/v1/muniverse-live";
const root = fileURLToPath(new URL("..", import.meta.url));
const config = await loadProtected("config");
const periodMs = 60000;
const stateFile = path.join(stateDirectory, "health.json");
const health = { pid: process.pid, startedAt: new Date().toISOString(), periodSeconds: 60,
  successfulRuns: 0, failedRuns: 0, recentSuccesses: [], lastError: null, nextRunAt: null };
async function saveHealth() { await writeFile(stateFile, JSON.stringify(health)); }
const singleton = createServer(async (req, res) => {
  if (req.url === "/shutdown" && req.method === "POST" && !req.headers.origin &&
      req.headers["x-local-control"] === config.writeToken) {
    res.writeHead(200).end("Stopping");
    await browser?.close().catch(() => {});
    process.exit(0);
  }
  if (req.url !== "/health" || req.method !== "GET" || req.headers.origin) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(health));
});
await new Promise((resolve, reject) => {
  singleton.once("error", reject);
  singleton.listen(4181, "127.0.0.1", resolve);
}).catch((error) => {
  if (error.code === "EADDRINUSE") { console.log("Collector already running"); process.exit(0); }
  throw error;
});
const { chromium } = await import(pathToFileURL(path.join(stateDirectory,
  "runtime", "playwright-core-1.66.0", "package", "index.mjs")));
let browser, context, page, api;
const now = () => new Date().toISOString();
const integer = (n) => Number.isInteger(n) && n >= 0;
async function connectBrowser() {
  if (browser?.isConnected()) return;
  browser = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    headless: true, args: ["--disable-background-timer-throttling", "--disable-renderer-backgrounding"] });
  context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addCookies((await loadProtected("session")).cookies);
  page = await context.newPage();
  api = new AdminAPI([], context);
}
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) { const i = index++; out[i] = await fn(items[i], i); }
  }));
  return out;
}
async function votes() {
  const list = await api.get("/votes?status=VOTING&pageSize=1000");
  if (!Array.isArray(list.votes) || list.votes.length !== list.total ||
      list.votes.length !== list.statusCounts.voting) throw Error("Active vote inventory mismatch");
  const result = await mapLimit(list.votes, 4, async (v) => {
    const [detail, usage] = await Promise.all([
      api.get("/votes/" + v.voteCode), api.get("/votes/" + v.voteCode + "/consumption"),
    ]);
    const candidates = detail.vote_candidate_t.map((c) => ({
      name: [c.display_name || c.artist_t?.name || c.contents_t?.name,
        c.display_name_en || c.artist_t?.name_en || c.contents_t?.name_en].filter(Boolean).join(" "),
      votes: Number(c.vote_count),
    }));
    const gold = Number(usage.paidPoint), ad = Number(usage.adPoint), free = Number(usage.freePoint);
    if (![gold, ad, free].every(integer) || !candidates.length ||
        candidates.some((c) => !c.name || !integer(c.votes))) throw Error("Invalid vote source data");
    return { title: v.voteName, category: v.categoryName || detail.voteCategory?.nameKo || v.eventName,
      gold, ad, free, lumiUsed: gold + ad + free,
      totalVotes: candidates.reduce((sum, c) => sum + c.votes, 0),
      candidates: candidates.sort((a, b) => b.votes - a.votes).slice(0, 5) };
  });
  return { votes: result.sort((a, b) => b.totalVotes - a.totalVotes),
    voteCheckedAt: now(), voteSource: "어드민 실시간 조회" };
}
async function aggregateGoods(bytes) {
  return new Promise((resolve, reject) => {
    const child = spawn("python", [path.join(root, "aggregate_goods.py"), "-"],
      { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    let output = "", size = 0;
    child.stdout.on("data", (chunk) => { size += chunk.length; if (size > 1000000) child.kill(); else output += chunk; });
    child.stderr.resume();
    child.once("error", reject);
    child.once("close", (code) => {
      if (code !== 0) return reject(Error("Goods aggregate validation failed"));
      try { resolve(JSON.parse(output).products); } catch { reject(Error("Invalid aggregate result")); }
    });
    child.stdin.end(bytes);
  });
}
async function sales() {
  const [goods, video, exported, existingResponse] = await Promise.all([
    api.get("/products/goods?status=ON_SALE&limit=100"),
    api.get("/products/videos?status=ON_SALE&limit=100"),
    api.get("/goods-orders/export", { method: "POST", binary: true,
      headers: { "content-type": "application/json" }, body: JSON.stringify({ status: "PAID" }) }),
    fetch(UPSTREAM + "/public-snapshot", { cache: "no-store", signal: AbortSignal.timeout(20000) }),
  ]);
  if (goods.items.length !== goods.total || video.items.length !== video.total) throw Error("Active product inventory mismatch");
  const aggregate = await aggregateGoods(exported);
  const previous = await existingResponse.json();
  const rows = goods.items.map((g) => {
    const name = g.name === "아이돌 펌프왕 키캡 키링(+100 Gold Lumy)" ? "아이돌 펌프왕 키캡 키링 / SET A or B" : g.name;
    const a = aggregate[name];
    if (!integer(g.salesCount) || (a?.total || 0) !== g.salesCount || a?.unknown > 0) throw Error("Goods totals or country mismatch");
    return { name: g.name, type: "굿즈", status: "판매중", domestic: a?.domestic || 0,
      overseas: a?.overseas || 0, total: g.salesCount, orders: a?.orders || 0, options: a?.options || [] };
  });
  for (const v of video.items) {
    const old = previous.sales?.find((s) => s.name === v.name && s.type === "영상");
    if (!integer(v.salesCount)) throw Error("Invalid video quantity");
    if (old && !old.regionPending && old.total === v.salesCount) rows.push(old);
    else if (v.name.includes("Rewards 3")) throw Error("Reward 3 country reconciliation required");
    else rows.push({ name: v.name, type: "영상", status: "판매중 · 국가 미확인", domestic: null,
      overseas: null, total: v.salesCount, orders: v.salesCount, regionPending: true, options: [] });
  }
  return { sales: rows, salesCheckedAt: now(), salesSource: "어드민 결제완료·판매중 상품",
    saleScope: "판매중 굿즈·영상 " + rows.length + "건" +
      (rows.some((s) => s.regionPending) ? " (일부 영상 국가 확인 중)" : "") };
}
async function cycle() {
  await connectBrowser();
  if (page.url() === "about:blank") await page.goto(ORIGIN + "/dashboard", { waitUntil: "networkidle", timeout: 30000 });
  else await page.reload({ waitUntil: "networkidle", timeout: 30000 });
  await page.getByRole("button", { name: "Logout", exact: true }).waitFor({ timeout: 10000 });
  await page.getByRole("button", { name: "새로고침", exact: true }).click();
  await page.waitForLoadState("networkidle", { timeout: 20000 });
  const results = await Promise.allSettled([votes(), sales(),
    api.get("/dashboard/realtime"), api.get("/dashboard/engagement")]);
  const patch = {}, errors = [];
  for (let i = 0; i < 2; i++) {
    if (results[i].status === "fulfilled") Object.assign(patch, results[i].value);
    else errors.push(i === 0 ? "Vote collection failed" : "Sales reconciliation failed");
  }
  if (results[2].status === "fulfilled" && results[3].status === "fulfilled") {
    const rt = results[2].value, en = results[3].value;
    patch.dashboard = { users30m: rt.realtime.activeUsers30m, dau: en.dau,
      revenueToday: rt.business.gmvAmountToday, activeVotes: rt.business.activeVotes };
    patch.dashboardCheckedAt = now();
  } else errors.push("Dashboard metrics failed");
  const jpeg = await page.screenshot({ fullPage: true, type: "jpeg", quality: 75 });
  const form = new FormData();
  form.append("patch", JSON.stringify(patch));
  form.append("screenshot", new Blob([jpeg], { type: "image/jpeg" }), "dashboard.jpg");
  const response = await fetch(UPSTREAM + "/ingest", { method: "POST",
    headers: { "x-muniverse-token": config.writeToken }, body: form, signal: AbortSignal.timeout(20000) });
  const result = await response.json();
  if (!response.ok || !result.ok) throw Error("Snapshot upload failed: " + response.status);
  const check = await fetch(UPSTREAM + "/public-snapshot", { cache: "no-store", signal: AbortSignal.timeout(20000) });
  const readback = await check.json();
  if (Date.parse(readback.capturedAt) !== Date.parse(result.capturedAt) ||
      patch.voteCheckedAt && readback.voteCheckedAt !== patch.voteCheckedAt ||
      patch.salesCheckedAt && readback.salesCheckedAt !== patch.salesCheckedAt) throw Error("Public readback mismatch");
  await saveProtected("session", { cookies: await context.cookies(ORIGIN) });
  const session = await (await api.bff("/api/auth/session")).json();
  health.sessionLastActivityAt = Number.isFinite(session.lastActivity) ? new Date(session.lastActivity).toISOString() : null;
  health.sessionExpiresAt = session.expires || null;
  if (errors.length) throw Error(errors.join("; "));
  return { capturedAt: readback.capturedAt, voteCheckedAt: readback.voteCheckedAt,
    salesCheckedAt: readback.salesCheckedAt, votes: readback.votes.length, sales: readback.sales.length };
}
process.on("SIGTERM", async () => { await browser?.close().catch(() => {}); process.exit(0); });
let planned = Date.now();
while (true) {
  health.lastAttemptAt = now();
  const start = Date.now();
  try {
    const result = await cycle();
    health.successfulRuns++;
    health.lastSuccessAt = now();
    health.lastSourceTimes = result;
    health.lastError = null;
    health.recentSuccesses = [...health.recentSuccesses.slice(-4), result.capturedAt];
    console.log(JSON.stringify({ ok: true, ...result, seconds: Math.round((Date.now() - start) / 100) / 10 }));
  } catch (error) {
    health.failedRuns++;
    health.lastError = String(error.message || error).replace(/[a-f0-9-]{36}/g, "[id]").slice(0, 200);
    console.log(JSON.stringify({ ok: false, at: now(), error: health.lastError }));
    if (!browser?.isConnected()) browser = null;
  }
  health.lastDurationMs = Date.now() - start;
  planned += periodMs;
  if (planned < Date.now()) planned = Date.now() + periodMs;
  health.nextRunAt = new Date(planned).toISOString();
  await saveHealth();
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, planned - Date.now())));
}

