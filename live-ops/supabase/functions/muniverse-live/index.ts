const BASE = Deno.env.get("SUPABASE_URL");
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const READ_HASH = "263368e8b9fb9eb26a2335704f2b7b50b31da62ddbae09196b3c1e1542ebfd26";
const WRITE_HASH = "085bdb91b8b7729661c7501763dede1562a13d694738ca382dea43e885815a2a";
const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const PUBLIC_HEADERS = { ...JSON_HEADERS, "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS", "x-content-type-options": "nosniff" };
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
const dbHeaders = () => ({ apikey: KEY, authorization: "Bearer " + KEY, "content-type": "application/json" });
const digest = async (value) => {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, "0")).join("");
};
const single = async (table, select) => {
  const res = await fetch(BASE + "/rest/v1/" + table + "?id=eq.1&select=" + select, {
    headers: dbHeaders(), cache: "no-store",
  });
  if (!res.ok) throw Error(table + " read " + res.status);
  return (await res.json())[0];
};
const validInt = (value) => Number.isInteger(value) && value >= 0;
const sourceTime = (value) => {
  if (typeof value !== "string") return NaN;
  return Date.parse(/^\d{4}-\d\d-\d\d \d\d:\d\d/.test(value) ? value.replace(" ", "T") + "+09:00" : value);
};
const validSales = (items) => Array.isArray(items) && items.every((item) => {
  if (typeof item.name !== "string" || !item.name.trim()) return false;
  if (!validInt(item.total)) return false;
  if (item.regionPending === true) {
    if (item.domestic !== null || item.overseas !== null) return false;
    if (!Array.isArray(item.options) || item.options.length) return false;
  } else if (![item.domestic, item.overseas].every(validInt) || item.domestic + item.overseas !== item.total) return false;
  if (item.orders !== undefined && item.orders !== null && !validInt(item.orders)) return false;
  return Array.isArray(item.options) && item.options.every((option) =>
    typeof option.name === "string" && option.name.trim() &&
    [option.domestic, option.overseas, option.total].every(validInt) &&
    option.domestic + option.overseas === option.total
  ) && (!item.options.length || item.options.reduce((n, x) => n + x.total, 0) === item.total);
});
const validVotes = (items) => Array.isArray(items) && items.every((item) =>
  typeof item.title === "string" && item.title.trim() &&
  (item.totalVotes === null || validInt(item.totalVotes)) &&
  [item.gold, item.ad, item.free, item.lumiUsed].every(validInt) &&
  item.gold + item.ad + item.free === item.lumiUsed &&
  Array.isArray(item.candidates) && item.candidates.length <= 5 &&
  item.candidates.every((candidate, index) =>
    typeof candidate.name === "string" && candidate.name.trim() &&
    validInt(candidate.votes) && (index === 0 || item.candidates[index - 1].votes >= candidate.votes)
  )
);
Deno.serve(async (request) => {
  try {
    if (!BASE || !KEY) return reply({ error: "server configuration" }, 503);
    const path = new URL(request.url).pathname.split("/").pop();
    const token = request.headers.get("x-muniverse-token") || "";
    if (path === "public-snapshot" || path === "public-image") {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: PUBLIC_HEADERS });
      if (request.method !== "GET") return reply({ error: "method not allowed" }, 405);
      if (path === "public-snapshot") {
        const row = await single("muniverse_live_snapshot", "captured_at,payload,has_screenshot,updated_at");
        const data = row?.payload || {};
        // Publish aggregate operational fields only. Never serialize arbitrary payload keys.
        const dashboard = data.dashboard || {};
        const pick = (value, fields) => Object.fromEntries(fields.map((key) => [key, value[key]]));
        const result = {
          dashboard: pick(dashboard, ["users30m", "dau", "revenueToday", "activeVotes"]),
          votes: (data.votes || []).map((v) => ({
            ...pick(v, ["title", "category", "gold", "ad", "free", "lumiUsed", "totalVotes"]),
            candidates: (v.candidates || []).map((c) => pick(c, ["name", "votes"])),
          })),
          sales: (data.sales || []).map((s) => ({
            ...pick(s, ["name", "type", "status", "domestic", "overseas", "total", "orders", "regionPending"]),
            options: (s.options || []).map((o) => pick(o, ["name", "domestic", "overseas", "total"])),
          })),
          voteCheckedAt: data.voteCheckedAt, salesCheckedAt: data.salesCheckedAt,
          saleScope: data.saleScope, capturedAt: row?.captured_at || null,
          updatedAt: row?.updated_at || null, hasScreenshot: Boolean(row?.has_screenshot),
        };
        return new Response(JSON.stringify(result), { headers: PUBLIC_HEADERS });
      }
      const res = await fetch(BASE + "/storage/v1/object/authenticated/muniverse-live/dashboard-latest.jpg", {
        headers: { apikey: KEY, authorization: "Bearer " + KEY }, cache: "no-store",
      });
      if (!res.ok) return new Response(JSON.stringify({ error: "image unavailable" }), { status: res.status, headers: PUBLIC_HEADERS });
      return new Response(res.body, { headers: { ...PUBLIC_HEADERS, "content-type": "image/jpeg" } });
    }
    if (request.method === "GET" && (path === "snapshot" || path === "image")) {
      if (!token || await digest(token) !== READ_HASH) return reply({ error: "unauthorized" }, 401);
      if (path === "snapshot") {
        const row = await single("muniverse_live_snapshot", "captured_at,payload,has_screenshot,updated_at");
        return reply({ ...(row?.payload || {}), capturedAt: row?.captured_at || null, updatedAt: row?.updated_at || null, hasScreenshot: Boolean(row?.has_screenshot) });
      }
      const res = await fetch(BASE + "/storage/v1/object/authenticated/muniverse-live/dashboard-latest.jpg", {
        headers: { apikey: KEY, authorization: "Bearer " + KEY }, cache: "no-store",
      });
      if (!res.ok) return reply({ error: "image unavailable" }, res.status);
      return new Response(res.body, { headers: { "content-type": "image/jpeg", "cache-control": "no-store" } });
    }
    if (request.method !== "POST" || path !== "ingest") return reply({ error: "not found" }, 404);
    const serviceWriter = Boolean(token) && await digest(token) === WRITE_HASH;
    if (!serviceWriter) {
      const control = await single("muniverse_live_control", "upload_token,upload_expires_at");
      if (!token || !control?.upload_token || token !== control.upload_token || Date.parse(control.upload_expires_at) < Date.now()) {
        return reply({ error: "unauthorized" }, 401);
      }
    }
    const form = await request.formData();
    const patch = form.get("patch");
    const raw = patch ?? form.get("snapshot");
    const image = form.get("screenshot");
    if (raw !== null && (typeof raw !== "string" || raw.length > 200000)) return reply({ error: "invalid snapshot" }, 400);
    const previous = await single("muniverse_live_snapshot", "payload,captured_at,has_screenshot");
    let data = previous?.payload || {};
    if (raw !== null) {
      const incoming = JSON.parse(raw);
      const keys = ["dashboard", "votes", "sales", "voteCheckedAt", "salesCheckedAt", "dashboardCheckedAt", "voteSource", "salesSource", "saleScope"];
      if (!incoming || typeof incoming !== "object" || Array.isArray(incoming) || Object.keys(incoming).some((key) => !keys.includes(key))) return reply({ error: "invalid fields" }, 400);
      data = { ...data, ...incoming };
      for (const [section, timeKey] of [["votes", "voteCheckedAt"], ["sales", "salesCheckedAt"], ["dashboard", "dashboardCheckedAt"]]) {
        if (section in incoming) {
          if (!Number.isFinite(sourceTime(incoming[timeKey]))) return reply({ error: "missing source time" }, 400);
          if (sourceTime(incoming[timeKey]) < sourceTime(previous?.payload?.[timeKey] || "1970-01-01")) return reply({ error: "stale section" }, 409);
        }
      }
    }
    if (!data || !validVotes(data.votes) || !validSales(data.sales) || !data.dashboard || typeof data.dashboard !== "object") {
      return reply({ error: "invalid data" }, 400);
    }
    if (image && (!(image instanceof File) || image.type !== "image/jpeg" || image.size < 1000 || image.size > 1048576)) {
      return reply({ error: "invalid image" }, 400);
    }
    const updatedAt = new Date().toISOString();
    const capturedAt = image ? updatedAt : previous?.captured_at;
    if (image) {
      const uploaded = await fetch(BASE + "/storage/v1/object/muniverse-live/dashboard-latest.jpg", {
        method: "POST",
        headers: { apikey: KEY, authorization: "Bearer " + KEY, "content-type": "image/jpeg", "x-upsert": "true", "cache-control": "no-store" },
        body: image,
      });
      if (!uploaded.ok) return reply({ error: "image upload " + uploaded.status }, 502);
    }
    const updated = await fetch(BASE + "/rest/v1/muniverse_live_snapshot?id=eq.1", {
      method: "PATCH",
      headers: { ...dbHeaders(), prefer: "return=representation" },
      body: JSON.stringify({ captured_at: capturedAt, payload: data, has_screenshot: Boolean(image) || Boolean(previous?.has_screenshot), updated_at: updatedAt }),
    });
    if (!updated.ok) return reply({ error: "snapshot update " + updated.status }, 502);
    if (!serviceWriter) {
      const cleared = await fetch(BASE + "/rest/v1/muniverse_live_control?id=eq.1", {
        method: "PATCH", headers: dbHeaders(),
        body: JSON.stringify({ upload_token: null, upload_expires_at: null }),
      });
      if (!cleared.ok) return reply({ error: "token cleanup " + cleared.status }, 502);
    }
    return reply({ ok: true, capturedAt, updatedAt, voteCheckedAt: data.voteCheckedAt, salesCheckedAt: data.salesCheckedAt, imageBytes: image?.size || 0 });
  } catch (error) {
    return reply({ error: String(error?.message || error) }, 500);
  }
});

