import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

export const stateDirectory = path.join(os.homedir(), "AppData", "Local", "Muniverse", "LiveCollector");
function crypt(text, decrypt) {
  const operation = decrypt
    ? "[Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($data),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))"
    : "[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($data),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))";
  const script = "$data=[Console]::In.ReadToEnd();Add-Type -AssemblyName System.Security;" + operation;
  const result = spawnSync("powershell.exe", ["-NoProfile", "-Command", script],
    { input: text, encoding: "utf8", windowsHide: true, timeout: 15000 });
  if (result.status !== 0 || !result.stdout.trim()) throw Error("Encrypted collector state unavailable");
  return result.stdout.trim();
}
export async function loadProtected(name) {
  return JSON.parse(crypt(await readFile(path.join(stateDirectory, name + ".dpapi"), "utf8"), true));
}
export async function saveProtected(name, data) {
  await mkdir(stateDirectory, { recursive: true });
  await writeFile(path.join(stateDirectory, name + ".dpapi"), crypt(JSON.stringify(data), false));
}

