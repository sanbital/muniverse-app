import { loadProtected, stateDirectory } from "./session-store.mjs";
import { pathToFileURL } from "node:url";
import path from "node:path";
const { chromium } = await import(pathToFileURL(path.join(stateDirectory, "runtime", "playwright-core-1.66.0", "package", "index.mjs")));
const { cookies } = await loadProtected("session");
const browser = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addCookies(cookies);
  const page = await context.newPage();
  await page.goto("https://admin.muniverse.io/dashboard", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Logout", exact: true }).waitFor();
  const screenshot = await page.screenshot({ fullPage: true, type: "jpeg", quality: 75 });
  console.log(JSON.stringify({ authenticated: true, title: await page.title(), jpegBytes: screenshot.length }));
} finally { await browser.close(); }

