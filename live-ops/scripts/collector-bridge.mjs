// One-shot receiver for the documented CUA browser collector.
// Reads the owner-private Site service credential from stdin; never persists it.
import { createServer } from "node:http";
import { createInterface } from "node:readline/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { unlink } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

process.stdin.setRawMode?.(true);
process.stdout.write("Ready for collector credential on stdin (input is hidden).\n");
const input = createInterface({ input: process.stdin, output: process.stdout, terminal: false });
const config = await new Promise((resolve, reject) => {
  input.once("line", (line) => { try { resolve(JSON.parse(line)); } catch { reject(Error("Invalid credential input")); } });
  input.once("close", () => reject(Error("Credential input closed")));
});
process.stdin.setRawMode?.(false);
input.close();
const site = "https://muniverse-live-ops-20261214.lkr9912.chatgpt.site";
if (typeof config.serviceToken !== "string" || config.serviceToken.length < 20) throw Error("Site service access required");
const auth = {
  "OAI-Sites-Authorization": "Bearer " + config.serviceToken,
  "x-muniverse-collector": config.serviceToken,
};
const root = fileURLToPath(new URL("..", import.meta.url));
const exec = promisify(execFile);
const downloads = path.join(os.homedir(), "Downloads");
const now = () => new Date().toISOString();
const integer = (n) => Number.isInteger(n) && n >= 0;

async function aggregate(file) {
  const resolved = path.resolve(file);
  if (path.dirname(resolved).toLowerCase() !== downloads.toLowerCase() ||
      !/^굿즈_구매내역_\d{4}-\d{2}-\d{2}( \(\d+\))?\.xlsx$/.test(path.basename(resolved))) {
    throw Error("Expected an admin goods export in Downloads");
  }
  try {
    const { stdout } = await exec("python", [path.join(root, "aggregate_goods.py"), resolved],
      { encoding: "utf8", windowsHide: true, maxBuffer: 1000000 });
    return JSON.parse(stdout).products;
  } finally { await unlink(resolved).catch(() => {}); }
}

async function buildSales(body, previous) {
  const all = await aggregate(body.goodsPath);
  const goods = body.goodsInventory;
  const videos = body.videoInventory;
  if (!Array.isArray(goods) || !goods.length || !Array.isArray(videos) || !videos.length) throw Error("Missing active product inventory");
  const sales = goods.map((product) => {
    const exportName = product.name === "아이돌 펌프왕 키캡 키링(+100 Gold Lumy)" ? "아이돌 펌프왕 키캡 키링 / SET A or B" : product.name;
    const tally = all[exportName];
    if (!integer(product.total) || (tally?.total || 0) !== product.total || tally?.unknown > 0) throw Error("Goods quantity/country mismatch: " + product.name);
    return { name: product.name, type: "굿즈", status: "판매중", domestic: tally?.domestic || 0,
      overseas: tally?.overseas || 0, total: product.total, orders: tally?.orders || 0,
      options: tally?.options || [] };
  });
  for (const product of videos) {
    if (!integer(product.total)) throw Error("Invalid video total");
    const last = previous.sales?.find((s) => s.name === product.name && s.type === "영상");
    if (last && !last.regionPending && last.total === product.total) sales.push(last);
    else if (product.name.includes("Rewards 3")) throw Error("Reward 3 changed: verify member countries before publishing");
    else sales.push({ name: product.name, type: "영상", status: "판매중 · 국가 미확인",
      domestic: null, overseas: null, total: product.total, orders: product.total, regionPending: true, options: [] });
  }
  if (new Set(sales.map((s) => s.name)).size !== sales.length) throw Error("Duplicate product names");
  return sales;
}

const server = createServer(async (req, res) => {
  if (req.method !== "POST" || req.url !== "/upload" || req.headers.origin ||
      !req.headers["content-type"]?.startsWith("application/json")) {
    res.writeHead(404).end();
    return;
  }
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) { size += chunk.length; if (size > 1800000) throw Error("Body too large"); chunks.push(chunk); }
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    const patch = body.patch || {};
    const warnings = [];
    const previousResponse = await fetch(site + "/api/snapshot", { headers: auth });
    if (!previousResponse.ok) throw Error("Site read failed " + previousResponse.status);
    const previous = await previousResponse.json();
    if (body.goodsPath) {
      try {
        patch.sales = await buildSales(body, previous);
        patch.salesCheckedAt = body.salesCheckedAt || now();
        patch.salesSource = "어드민 결제완료 엑셀·판매중 상품";
        patch.saleScope = "판매중 굿즈·영상 " + patch.sales.length + "건" +
          (patch.sales.some((s) => s.regionPending) ? " (일부 영상 국가 확인 중)" : "");
      } catch (error) { warnings.push(error.message); delete patch.sales; delete patch.salesCheckedAt; }
    }
    const form = new FormData();
    if (Object.keys(patch).length) form.append("patch", JSON.stringify(patch));
    if (body.screenshotBase64) {
      const jpeg = Buffer.from(body.screenshotBase64, "base64");
      if (jpeg[0] !== 255 || jpeg[1] !== 216 || jpeg.length < 1000 || jpeg.length > 1048576) throw Error("Invalid screenshot");
      form.append("screenshot", new Blob([jpeg], { type: "image/jpeg" }), "dashboard.jpg");
    }
    const uploaded = await fetch(site + "/api/ingest", { method: "POST", headers: auth, body: form });
    const result = await uploaded.json();
    if (!uploaded.ok || !result.ok) throw Error("Ingest failed " + uploaded.status + ": " + (result.error || ""));
    const checked = await fetch(site + "/api/snapshot", { headers: auth, cache: "no-store" });
    const readback = await checked.json();
    if (patch.voteCheckedAt && readback.voteCheckedAt !== patch.voteCheckedAt) throw Error("Vote readback mismatch");
    if (patch.salesCheckedAt && readback.salesCheckedAt !== patch.salesCheckedAt) throw Error("Sales readback mismatch");
    if (body.screenshotBase64 && Date.parse(readback.capturedAt) !== Date.parse(result.capturedAt)) throw Error("Capture readback mismatch");
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ...result, warnings, votes: readback.votes?.length, sales: readback.sales?.length }));
  } catch (error) {
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: false, error: error.message }));
  } finally { clearTimeout(expiry); server.close(); }
});
const expiry = setTimeout(() => server.close(), 180000);
server.listen(4174, "127.0.0.1", () => console.log("Collector receiver ready at http://127.0.0.1:4174/upload"));

