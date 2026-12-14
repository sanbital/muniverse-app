import assert from "node:assert/strict";
import { createInterface } from "node:readline/promises";

process.stdin.setRawMode?.(true);
console.log("Ready for Site credential on stdin (input is hidden).");
const input = createInterface({ input: process.stdin, output: process.stdout, terminal: false });
const config = await new Promise((resolve) => input.once("line", (line) => resolve(JSON.parse(line))));
process.stdin.setRawMode?.(false);
input.close();
const site = "https://muniverse-live-ops-20261214.lkr9912.chatgpt.site";
const headers = {
  "OAI-Sites-Authorization": "Bearer " + config.serviceToken,
  "x-muniverse-collector": config.serviceToken,
};
async function snapshot() {
  const response = await fetch(site + "/api/snapshot", { headers, cache: "no-store" });
  assert.equal(response.status, 200);
  return response.json();
}
async function write(patch) {
  const body = new FormData();
  body.append("patch", JSON.stringify(patch));
  return fetch(site + "/api/ingest", { method: "POST", headers, body });
}
const before = await snapshot();
const noWriter = await fetch(site + "/api/ingest", {
  method: "POST", headers: { "OAI-Sites-Authorization": "Bearer " + config.serviceToken },
});
assert.equal(noWriter.status, 401, "Site access alone must not grant write access");
assert.ok(before.votes.length > 0);
const invalid = structuredClone(before.votes);
invalid[0].gold += 1;
assert.equal((await write({ votes: invalid, voteCheckedAt: before.voteCheckedAt })).status, 400, "Lumi mismatch must be rejected");
const rejected = await snapshot();
assert.deepEqual(rejected.votes, before.votes, "Rejected data must not alter votes");
const accepted = await write({ votes: before.votes, voteCheckedAt: before.voteCheckedAt });
assert.equal(accepted.status, 200);
const after = await snapshot();
assert.equal(Date.parse(after.capturedAt), Date.parse(before.capturedAt), "A data-only upload must not change capture time");
assert.deepEqual(after.sales, before.sales, "A vote upload must preserve sales");
assert.equal(after.salesCheckedAt, before.salesCheckedAt);
assert.equal(after.voteCheckedAt, before.voteCheckedAt, "A verification read must not invent fresh source time");
const denied = await fetch("https://kkaoerbblpuszptiibvo.supabase.co/functions/v1/muniverse-live/snapshot");
assert.equal(denied.status, 401);
console.log(JSON.stringify({ invalidLumiRejected: true, partialSectionsPreserved: true,
  captureTimePreserved: true, anonymousUpstreamDenied: true, siteAccessWithoutWriterDenied: true }));

