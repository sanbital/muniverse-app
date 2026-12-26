import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
if (path.dirname(dist) !== root || path.basename(dist) !== "dist") {
  throw new Error("Unsafe build output path");
}
await rm(dist, { recursive: true, force: true });
await mkdir(path.join(dist, "server"), { recursive: true });
await mkdir(path.join(dist, "public"), { recursive: true });
await mkdir(path.join(dist, ".openai"), { recursive: true });
const source = await readFile(path.join(root, "worker", "index.js"), "utf8");
const page = await readFile(path.join(root, "worker", "page.html"), "utf8");
const marker = '"__PAGE_HTML__"';
if (!source.includes(marker) || source.indexOf(marker) !== source.lastIndexOf(marker)) {
  throw new Error("Expected exactly one page placeholder");
}
await writeFile(
  path.join(dist, "server", "index.js"),
  source.replace(marker, JSON.stringify(page)),
);
await writeFile(
  path.join(dist, "public", "index.html"),
  page.replace('<html lang="ko">', '<html lang="ko" data-api-base="https://kkaoerbblpuszptiibvo.supabase.co/functions/v1/muniverse-live">'),
);
await cp(path.join(root, ".openai", "hosting.json"), path.join(dist, ".openai", "hosting.json"));
console.log("Built " + dist);

