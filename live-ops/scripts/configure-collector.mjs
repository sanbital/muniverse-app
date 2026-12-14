import { createInterface } from "node:readline";
import { saveProtected } from "./session-store.mjs";
process.stdin.setRawMode?.(true);
console.log("Ready for collector configuration on stdin (input is hidden).");
const reader = createInterface({ input: process.stdin, output: process.stdout, terminal: false });
const config = await new Promise((resolve) => reader.once("line", (line) => resolve(JSON.parse(line))));
process.stdin.setRawMode?.(false);
reader.close();
if (typeof config.writeToken !== "string" || config.writeToken.length < 32) throw Error("Collector write authorization required");
await saveProtected("config", { writeToken: config.writeToken, periodMs: 60000 });
console.log(JSON.stringify({ encryptedConfigurationSaved: true, periodSeconds: 60 }));

