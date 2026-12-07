var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker.mjs
var allowedPhases = /* @__PURE__ */ new Set(["preflight", "running", "settlement_only", "completed", "ended_unresolved"]);
var STALE_MS = 3e5;
var json = /* @__PURE__ */ __name((value, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } }), "json");
function validateSnapshot(input) {
  if (typeof input !== "object" || input === null) return false;
  const s = (
    /** @type {Record<string,unknown>} */
    input
  );
  const focus = typeof s.focus === "object" && s.focus !== null ? (
    /** @type {Record<string,unknown>} */
    s.focus
  ) : {};
  if (!s || s.schema !== 1 || s.mode !== "dry_run" || s.actual_orders !== 0 || s.initial_capital !== "5000" || s.wallet_redemption_verified !== false) return false;
  if (typeof s.phase !== "string" || !allowedPhases.has(s.phase) || typeof s.run_id !== "string" || !/^[0-9]{8}T[0-9]{6}Z$/.test(s.run_id)) return false;
  if (typeof s.start_ms !== "number" || typeof s.end_ms !== "number" || typeof s.updated_at_ms !== "number" || !Number.isSafeInteger(s.start_ms) || !Number.isSafeInteger(s.end_ms) || s.end_ms - s.start_ms !== 72 * 36e5 || !Number.isSafeInteger(s.updated_at_ms)) return false;
  if (!Array.isArray(focus.city_ids) || focus.city_ids.length > 60 || !focus.city_ids.every((x) => typeof x === "string" && /^[a-z0-9-]{1,40}$/.test(x)) || !Number.isSafeInteger(focus.basis_ms)) return false;
  for (const field of ["cash", "spent", "fees", "realized_net", "proceeds"]) if (typeof s[field] !== "string" || !/^[-]?[0-9]+(?:\.[0-9]{1,8})?$/.test(String(s[field]))) return false;
  if (s.recent !== void 0 && (!Array.isArray(s.recent) || s.recent.length > 60 || !s.recent.every((x) => typeof x === "object" && x !== null))) return false;
  if (s.sources !== void 0) {
    const failing = typeof s.sources === "object" && s.sources !== null ? (
      /** @type {Record<string,unknown>} */
      s.sources.failing
    ) : null;
    if (failing !== void 0 && (!Array.isArray(failing) || failing.length > 60)) return false;
  }
  return Array.isArray(s.open_positions) && s.open_positions.length <= 1500;
}
__name(validateSnapshot, "validateSnapshot");
async function readLimited(request) {
  if (Number(request.headers.get("content-length")) > 131072) throw new Error("too large");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("missing body");
  let size = 0;
  const chunks = [];
  for (; ; ) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 131072) {
      await reader.cancel();
      throw new Error("too large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
}
__name(readLimited, "readLimited");
async function authorized(request, secret) {
  if (!secret) return false;
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "") || "";
  const enc = new TextEncoder();
  const a = await crypto.subtle.digest("SHA-256", enc.encode(token)), b = await crypto.subtle.digest("SHA-256", enc.encode(secret));
  return crypto.subtle.timingSafeEqual(a, b);
}
__name(authorized, "authorized");
var worker_default = {
  /** @param {Request} request @param {Env} env @returns {Promise<Response>} */
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path !== "/api/dry-run") return env.ASSETS.fetch(request);
    if (request.method === "GET") {
      const snapshot2 = (
        /** @type {unknown} */
        await env.EARTH_DRYRUN.get("latest", "json")
      );
      if (!validateSnapshot(snapshot2)) return json({ schema: 1, phase: "not_started", mode: "dry_run", message: "\u4E7E\u8DD1\u5C1A\u672A\u555F\u52D5" });
      return json({ ...snapshot2, received_at_ms: Date.now(), stale: !["completed", "ended_unresolved"].includes(snapshot2.phase) && Date.now() - snapshot2.updated_at_ms > STALE_MS });
    }
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
    if (!await authorized(request, env.DRYRUN_INGEST_KEY)) return json({ error: "unauthorized" }, 401);
    let body;
    let snapshot;
    try {
      body = await readLimited(request);
      snapshot = JSON.parse(body);
    } catch {
      return json({ error: "invalid request" }, 400);
    }
    if (!validateSnapshot(snapshot) || Math.abs(Date.now() - snapshot.updated_at_ms) > 12e4) return json({ error: "invalid snapshot" }, 400);
    try {
      await env.EARTH_DRYRUN.put("latest", body);
    } catch {
      return json({ error: "storage unavailable" }, 503);
    }
    return json({ ok: true, updated_at_ms: snapshot.updated_at_ms });
  }
};
export {
  STALE_MS,
  worker_default as default,
  validateSnapshot
};
//# sourceMappingURL=worker.js.map
