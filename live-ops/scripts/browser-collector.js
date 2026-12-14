// Run this code only inside mcp__cua_repl.js after selecting the existing IAB.
// Uses documented CUA APIs and visible DOM only. No cookies, tokens, internal
// state, admin APIs, or local browser processes are accessed.
async function collectVotesLive(voteTab) {
  const collected = [];
  const cellValues = (rows) => rows.map((row) => {
    const cells = Array.from(row.querySelectorAll("td")).map((c) => c.textContent.trim());
    return { category: cells[3], title: cells[5], status: cells[9] };
  }).filter((row) => row.status === "투표중");
  for (const [listPath, heading, detailHeading] of [
    ["/votes/list", "아티스트 투표 목록", "아티스트 투표 상세정보"],
    ["/votes/non-artist/list", "비아티스트 투표 목록", "비아티스트 투표 상세정보"],
  ]) {
    await voteTab.goto("https://admin.muniverse.io" + listPath);
    await voteTab.playwright.getByRole("heading", { name: heading, exact: true }).waitFor({ state: "visible" });
    await voteTab.playwright.getByRole("button", { name: /^투표중 \d+건$/ }).waitFor({ state: "visible" });
    await voteTab.getAXState({ emit: false });
    const expected = Number((await voteTab.playwright.getByRole("button", { name: /^투표중 \d+건$/ }).innerText()).match(/\d+/)[0]);
    await voteTab.playwright.getByRole("button", { name: /^투표중 \d+건$/ }).click();
    await voteTab.playwright.getByRole("cell", { name: "투표 종료", exact: true }).first().waitFor({ state: "hidden" });
    await voteTab.getAXState({ emit: false });
    if (expected > 10) {
      await voteTab.playwright.getByRole("combobox").last().click();
      await voteTab.getAXState({ emit: false });
      await voteTab.playwright.getByRole("option", { name: "100/쪽", exact: true }).click();
      await voteTab.getAXState({ emit: false });
    }
    let items = await voteTab.playwright.locator("tbody tr").evaluateAll(cellValues);
    if (items.length !== expected) {
      await voteTab.getAXState({ emit: false, disableDiffing: true });
      items = await voteTab.playwright.locator("tbody tr").evaluateAll(cellValues);
    }
    if (items.length !== expected || expected > 100) throw Error("Active vote inventory mismatch");
    for (const item of items) {
      const row = voteTab.playwright.getByRole("row").filter({
        has: voteTab.playwright.getByRole("cell", { name: item.title, exact: true }),
      });
      await row.getByRole("button", { name: "내역보기", exact: true }).click();
      await voteTab.getAXState({ emit: false });
      const dialog = await voteTab.playwright.getByRole("dialog", { name: "투표 재화 소비 내역" }).innerText();
      for (const [field, label] of [["gold", "골드루미"], ["ad", "애드루미"], ["free", "프리루미"]]) {
        const match = dialog.match(new RegExp(label + "\\s*([\\d,]+)"));
        if (!match) throw Error("Missing Lumi usage");
        item[field] = Number(match[1].replaceAll(",", ""));
      }
      await voteTab.playwright.getByRole("button", { name: "닫기", exact: true }).click();
      await voteTab.getAXState({ emit: false });
      await row.dblclick();
      await voteTab.playwright.getByRole("heading", { name: detailHeading, exact: true }).waitFor({ state: "visible" });
      await voteTab.playwright.locator("main ul li").first().waitFor({ state: "visible" });
      await voteTab.getAXState({ emit: false });
      const candidates = await voteTab.playwright.locator("main ul li").evaluateAll((els) => els.map((el) => {
        const lines = Array.from(el.querySelectorAll("p")).map((p) => p.textContent.trim());
        const match = lines.find((s) => s.includes("투표수 "))?.match(/투표수\s*([\d,]+)/);
        return { name: [lines[0], lines[1]].filter(Boolean).join(" "), votes: match ? Number(match[1].replaceAll(",", "")) : null };
      }));
      if (!candidates.length || candidates.some((c) => !c.name || !Number.isInteger(c.votes))) throw Error("Invalid candidates");
      collected.push({
        title: item.title, category: item.category, gold: item.gold, ad: item.ad, free: item.free,
        lumiUsed: item.gold + item.ad + item.free,
        totalVotes: candidates.reduce((n, c) => n + c.votes, 0),
        candidates: candidates.sort((a, b) => b.votes - a.votes).slice(0, 5),
      });
      await voteTab.back();
      await voteTab.playwright.getByRole("button", { name: "내역보기", exact: true }).first().waitFor({ state: "visible" });
      await voteTab.getAXState({ emit: false });
    }
  }
  if (!collected.length || new Set(collected.map((v) => v.title)).size !== collected.length) throw Error("Vote inventory is empty or duplicated");
  return { votes: collected.sort((a, b) => b.totalVotes - a.totalVotes),
    voteCheckedAt: new Date().toISOString(), voteSource: "어드민 진행 투표·재화소비·후보별 실시간 득표" };
}

async function collectSalesLive(productTab, purchaseTab) {
  const inventory = {};
  for (const [type, title, nameColumn, totalColumn, stateColumn] of [
    ["goods", "굿즈 상품 목록", 3, 14, 12],
    ["videos", "영상 상품 목록", 4, 12, 10],
  ]) {
    await productTab.goto("https://admin.muniverse.io/products/" + type);
    await productTab.playwright.getByRole("heading", { name: title, exact: true }).waitFor({ state: "visible" });
    await productTab.playwright.getByRole("button", { name: /^판매중 \d+건$/ }).waitFor({ state: "visible" });
    await productTab.getAXState({ emit: false });
    const expected = Number((await productTab.playwright.getByRole("button", { name: /^판매중 \d+건$/ }).innerText()).match(/\d+/)[0]);
    await productTab.playwright.getByRole("button", { name: /^판매중 \d+건$/ }).click();
    await productTab.playwright.getByRole("cell", { name: "판매종료", exact: true }).first().waitFor({ state: "hidden" });
    await productTab.getAXState({ emit: false });
    const rows = await productTab.playwright.locator("tbody tr").evaluateAll((rows) =>
      rows.map((row) => Array.from(row.querySelectorAll("td")).map((c) => c.textContent.trim())));
    inventory[type] = rows.filter((c) => c[stateColumn] === "판매중").map((c) => ({
      name: c[nameColumn], total: Number(c[totalColumn]?.replaceAll(",", "")),
    }));
    if (inventory[type].length !== expected) throw Error("Active product inventory mismatch");
  }
  await purchaseTab.reload();
  await purchaseTab.playwright.getByRole("button", { name: /^결제완료 [1-9][\d,]*건$/ }).waitFor({ state: "visible" });
  await purchaseTab.playwright.getByRole("button", { name: /^결제완료 [\d,]+건$/ }).click();
  await purchaseTab.getAXState({ emit: false });
  const download = purchaseTab.playwright.waitForEvent("download");
  await purchaseTab.playwright.getByRole("button", { name: "엑셀 다운로드", exact: true }).click();
  const goodsPath = await (await download).path();
  if (!goodsPath) throw Error("Goods export failed");
  return { goodsPath, goodsInventory: inventory.goods, videoInventory: inventory.videos,
    salesCheckedAt: new Date().toISOString() };
}

async function captureDashboardLive(dashboardTab) {
  await dashboardTab.playwright.getByRole("button", { name: "새로고침", exact: true }).click();
  await dashboardTab.getAXState({ emit: false });
  const snapshot = await dashboardTab.playwright.domSnapshot();
  if (!snapshot.includes('button "Logout"')) throw Error("Admin login required");
  const read = (regex) => { const m = snapshot.match(regex); if (!m) throw Error("Dashboard field missing"); return Number(m[1].replaceAll(",", "")); };
  const dashboard = {
    users30m: read(/paragraph: 지난 30분\s*\n\s*- paragraph: ([\d,]+)/),
    dau: read(/generic: 어제 \(DAU\)[^\n]*\n\s*- generic: ([\d,]+)/),
    revenueToday: read(/text: 결제액\s*\n\s*- generic: 오늘\s*\n\s*- paragraph: ([\d,]+)원/),
    activeVotes: read(/진행 중 투표 ([\d,]+)건/),
  };
  return { dashboard, dashboardCheckedAt: new Date().toISOString(),
    screenshotBase64: Buffer.from(await dashboardTab.screenshot({ fullPage: true })).toString("base64") };
}

async function runLiveCollector(dashboardTab, voteTab, productTab, purchaseTab) {
  const started = Date.now();
  const errors = [];
  let votePatch = {}, sales = {};
  try { votePatch = await collectVotesLive(voteTab); } catch (e) { errors.push("votes: " + e.message); }
  try { sales = await collectSalesLive(productTab, purchaseTab); } catch (e) { errors.push("sales: " + e.message); }
  const capture = await captureDashboardLive(dashboardTab);
  const { screenshotBase64, ...dashboardPatch } = capture;
  const response = await fetch("http://127.0.0.1:4174/upload", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ patch: { ...votePatch, ...dashboardPatch }, screenshotBase64, ...sales }),
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw Error("Collector upload: " + (result.error || response.status));
  for (const tab of [dashboardTab, voteTab, productTab, purchaseTab]) await tab.markHandoff();
  return { ...result, errors, elapsedSeconds: Math.round((Date.now() - started) / 100) / 10 };
}

