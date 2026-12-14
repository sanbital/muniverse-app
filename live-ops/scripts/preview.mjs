import { createServer } from "node:http";
import { createInterface } from "node:readline/promises";
import worker from "../dist/server/index.js";

const input = createInterface({ input: process.stdin, output: process.stdout });
const token = (await input.question("")).trim();
input.close();
if (!token) throw new Error("Read token required on stdin");

const origin = "http://127.0.0.1:4173";
createServer(async (req, res) => {
  try {
    const response = await worker.fetch(
      new Request(origin + req.url),
      { MUNIVERSE_READ_TOKEN: token },
    );
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    res.writeHead(500);
    res.end("Preview failed");
  }
}).listen(4173, "127.0.0.1", () => console.log(origin));

