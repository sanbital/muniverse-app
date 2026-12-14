import { loadProtected, saveProtected } from "./session-store.mjs";
const ORIGIN = "https://admin.muniverse.io";
export class AdminAPI {
  constructor(cookies, context = null) {
    this.cookies = new Map(cookies.map((c) => [c.name, c.value]));
    this.token = null;
    this.tokenExpires = 0;
    this.context = context;
  }
  static async open() { return new AdminAPI((await loadProtected("session")).cookies); }
  async bff(route, options = {}) {
    if (this.context) {
      const response = await this.context.request.fetch(ORIGIN + route, {
        method: options.method || "GET", headers: { origin: ORIGIN, referer: ORIGIN + "/dashboard", ...options.headers },
        data: options.body, maxRedirects: 0, timeout: 20000,
      });
      return new Response(await response.body(), { status: response.status(), headers: response.headers() });
    }
    const response = await fetch(ORIGIN + route, {
      ...options, redirect: "manual", signal: AbortSignal.timeout(20000),
      headers: { origin: ORIGIN, referer: ORIGIN + "/dashboard",
        cookie: [...this.cookies].map(([k, v]) => k + "=" + v).join("; "), ...options.headers },
    });
    for (const line of response.headers.getSetCookie()) {
      const pair = line.split(";", 1)[0], i = pair.indexOf("=");
      if (i > 0) this.cookies.set(pair.slice(0, i), pair.slice(i + 1));
    }
    return response;
  }
  async authorization(force = false) {
    if (!force && this.token && Date.now() < this.tokenExpires - 300000) return this.token;
    const response = await this.bff("/api/auth/backend-token", { method: "POST" });
    const data = await response.json();
    if (!response.ok || !data.token) throw Error("Admin API authorization expired");
    this.token = data.token;
    const claims = JSON.parse(Buffer.from(data.token.split(".")[1], "base64url").toString("utf8"));
    this.tokenExpires = claims.exp * 1000;
    return this.token;
  }
  async get(route, options = {}) {
    if (!/^\/(dashboard|votes|products\/goods|products\/videos|goods-orders|video-orders|members)([/?]|$)/.test(route)) throw Error("Unapproved read route");
    if (options.method && options.method !== "GET" && !(options.method === "POST" && route === "/goods-orders/export")) throw Error("Admin mutations are not permitted");
    let response = await fetch(ORIGIN + "/api/v3" + route, {
      ...options, signal: AbortSignal.timeout(25000),
      headers: { authorization: "Bearer " + await this.authorization(), ...options.headers },
    });
    if (response.status === 401) {
      response = await fetch(ORIGIN + "/api/v3" + route, {
        ...options, signal: AbortSignal.timeout(25000),
        headers: { authorization: "Bearer " + await this.authorization(true), ...options.headers },
      });
    }
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      const reason = Array.isArray(detail.message) ? detail.message.join("; ") : detail.message || "";
      throw Error("Admin read " + route.split("?")[0] + ": HTTP " + response.status + " " + String(reason).slice(0, 300));
    }
    return options.binary ? Buffer.from(await response.arrayBuffer()) : response.json();
  }
  async saveCookies() {
    await saveProtected("session", { cookies: [...this.cookies].map(([name, value]) => ({
      name, value, domain: "admin.muniverse.io", path: "/", secure: true, httpOnly: true, sameSite: "Lax",
    })) });
  }
}

