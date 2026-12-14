// The build embeds worker/page.html at this placeholder.
const PAGE = "__PAGE_HTML__";
const UPSTREAM = "https://kkaoerbblpuszptiibvo.supabase.co/functions/v1/muniverse-live";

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

