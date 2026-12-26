// The build embeds worker/page.html at this placeholder.
const PAGE = "__PAGE_HTML__";
const UPSTREAM = "https://kkaoerbblpuszptiibvo.supabase.co/functions/v1/muniverse-live";
async function writerAllowed(request, env) {
  const token = request.headers.get("x-muniverse-collector");
  if (!token || !env.MUNIVERSE_COLLECTOR_TOKEN) return false;
  const hash = (value) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  const [sent, expected] = await Promise.all([hash(token), hash(env.MUNIVERSE_COLLECTOR_TOKEN)]);
  const a = new Uint8Array(sent), b = new Uint8Array(expected);
  let different = 0;
  for (let i = 0; i < a.length; i++) different |= a[i] ^ b[i];
  return different === 0;
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/") {
      return new Response(PAGE, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
      });
    }
    // Public viewing never grants write access.
    if (path === "/api/ingest") {
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
      if (!await writerAllowed(request, env)) return new Response("Unauthorized", { status: 401 });
      if (!env.MUNIVERSE_WRITE_TOKEN) return new Response("Writer unavailable", { status: 503 });
      if (!request.headers.get("content-type")?.startsWith("multipart/form-data")) return new Response("Multipart body required", { status: 415 });
      const body = await request.arrayBuffer();
      if (body.byteLength > 1300000) return new Response("Body too large", { status: 413 });
      const written = await fetch(UPSTREAM + "/ingest", {
        method: "POST",
        headers: {
          "x-muniverse-token": env.MUNIVERSE_WRITE_TOKEN,
          "content-type": request.headers.get("content-type"),
        },
        body,
      });
      return new Response(written.body, {
        status: written.status,
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      });
    }
    if (path !== "/api/snapshot" && path !== "/api/image") {
      return new Response("Not found", { status: 404 });
    }
    if (!env.MUNIVERSE_READ_TOKEN) {
      return new Response("Data source unavailable", { status: 503 });
    }
    const response = await fetch(
      UPSTREAM + (path === "/api/image" ? "/image" : "/snapshot"),
      {
        headers: { "x-muniverse-token": env.MUNIVERSE_READ_TOKEN },
        cache: "no-store",
      },
    );
    if (!response.ok) {
      return new Response("Data source unavailable", { status: response.status });
    }
    return new Response(response.body, {
      headers: {
        "content-type":
          path === "/api/image" ? "image/jpeg" : "application/json; charset=utf-8",
        "cache-control": "no-store, max-age=0",
        "x-content-type-options": "nosniff",
      },
    });
  },
};

