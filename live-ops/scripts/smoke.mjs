import worker from "../dist/server/index.js";
import { createInterface } from "node:readline/promises";

const input = createInterface({ input: process.stdin, output: process.stdout });
const token = (await input.question("")).trim();
input.close();
if (!token) throw new Error("Read token required on stdin");

const env = { MUNIVERSE_READ_TOKEN: token };
const base = "https://muniverse-live-ops-20261214.lkr9912.chatgpt.site";
const page = await worker.fetch(new Request(base + "/"), env);
if (page.status !== 200 || !(await page.text()).includes("진행 중 투표")) {
  throw new Error("Page response failed");
}
const response = await worker.fetch(new Request(base + "/api/snapshot"), env);
if (response.status !== 200) throw new Error("Snapshot proxy: " + response.status);
const state = await response.json();
if (!state.hasScreenshot || !Array.isArray(state.votes) || !Array.isArray(state.sales)) {
  throw new Error("Snapshot shape failed");
}
const image = await worker.fetch(new Request(base + "/api/image"), env);
if (image.status !== 200 || image.headers.get("content-type") !== "image/jpeg") {
  throw new Error("Image proxy: " + image.status);
}
const bytes = (await image.arrayBuffer()).byteLength;
if (bytes < 1000) throw new Error("Image too small");
console.log(JSON.stringify({ page: 200, votes: state.votes.length, sales: state.sales.length, imageBytes: bytes }));

