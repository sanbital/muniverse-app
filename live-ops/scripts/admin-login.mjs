// Creates a new, authorized administrator integration session.
// Credentials and MFA codes are read from hidden stdin and never persisted.
import { createInterface } from "node:readline";
import { spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const ADMIN = "https://admin.muniverse.io";
const cookies = new Map();
export async function adminRequest(route, options = {}) {
  const response = await fetch(ADMIN + route, {
    ...options, redirect: "manual",
    headers: { "user-agent": "MuniverseOperationsCollector/1.0",
      origin: ADMIN, referer: ADMIN + "/auth/signin",
      cookie: [...cookies].map(([k, v]) => k + "=" + v).join("; "),
      ...options.headers },
  });
  for (const line of response.headers.getSetCookie()) {
    const pair = line.split(";", 1)[0], i = pair.indexOf("=");
    if (i > 0) cookies.set(pair.slice(0, i), pair.slice(i + 1));
  }
  return response;
}
async function auth(body) {
  const response = await adminRequest("/api/auth/cognito-login", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error("Administrator authentication failed: HTTP " + response.status);
  return data;
}
async function saveSession() {
  const response = await adminRequest("/api/auth/csrf");
  const { csrfToken } = await response.json();
  if (!csrfToken) throw Error("CSRF token unavailable");
  const result = await adminRequest("/api/auth/callback/credentials", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ csrfToken, callbackUrl: ADMIN + "/dashboard", json: "true" }).toString(),
  });
  const callback = await result.json().catch(() => ({}));
  if (!result.ok || String(callback.url).includes("error=")) throw Error("Administrator session callback failed");
  const sessionResponse = await adminRequest("/api/auth/session");
  const session = await sessionResponse.json();
  if (!session.user) throw Error("Administrator session not established");
  const tokenResponse = await adminRequest("/api/auth/backend-token", { method: "POST" });
  const token = await tokenResponse.json();
  if (!tokenResponse.ok || !token.token) throw Error("Administrator API authorization unavailable");
  const state = JSON.stringify({ cookies: [...cookies].map(([name, value]) => ({
    name, value, domain: "admin.muniverse.io", path: "/", secure: true, httpOnly: true, sameSite: "Lax",
  })) });
  const ps = "$plain=[Console]::In.ReadToEnd();Add-Type -AssemblyName System.Security;[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($plain),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))";
  const encrypted = spawnSync("powershell.exe", ["-NoProfile", "-Command", ps],
    { input: state, encoding: "utf8", windowsHide: true, timeout: 15000 });
  if (encrypted.status !== 0 || !encrypted.stdout.trim()) throw Error("Secure session storage failed");
  const directory = path.join(os.homedir(), "AppData", "Local", "Muniverse", "LiveCollector");
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "session.dpapi"), encrypted.stdout.trim());
  console.log(JSON.stringify({ authenticated: true, encryptedSessionSaved: true }));
}

process.stdin.setRawMode?.(true);
console.log("Ready for administrator login JSON on stdin (input is hidden).");
const reader = createInterface({ input: process.stdin, output: process.stdout, terminal: false });
const lines = reader[Symbol.asyncIterator]();
const config = JSON.parse((await lines.next()).value);
let challenge = await auth({ action: "password", email: config.email, password: config.password });
config.password = "";
console.log(JSON.stringify({ step: challenge.step, channel: challenge.channel || null }));
if (challenge.step === "mfa") {
  const code = JSON.parse((await lines.next()).value).code;
  challenge = await auth({ action: "mfa", code });
}
process.stdin.setRawMode?.(false);
reader.close();
if (challenge.step !== "done") throw Error("Unsupported administrator authentication step");
await saveSession();

