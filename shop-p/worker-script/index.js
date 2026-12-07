var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/index.ts
import { DurableObject, WorkerEntrypoint } from "cloudflare:workers";

// src/runtime.ts
import { timingSafeEqual } from "node:crypto";
var PUBLIC_ORIGIN = "https://shop.example.com";
var SINGLETON_NAME = "demo-shop-test-singleton";
var MAX_BODY_BYTES = 64 * 1024;
var DATABASE_HOST = "shop-db.internal";
var encoder = new TextEncoder();
var TOTP_SECRET = /^[A-Z2-7]{32}(?:[A-Z2-7]{8}){0,8}$/;
async function secretEquals(actual, expected) {
  const [left, right] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(actual)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected))
  ]);
  return timingSafeEqual(new Uint8Array(left), new Uint8Array(right));
}
__name(secretEquals, "secretEquals");
function containerEnvironment(env) {
  if (env.CLOUD_DEPLOYMENT_READY !== "true" || env.BOT_ENABLED !== "true" || env.PUBLIC_ORIGIN !== PUBLIC_ORIGIN) return null;
  if (!env.SHOP_DB || typeof env.SHOP_DB.prepare !== "function" || typeof env.SHOP_DB.batch !== "function") return null;
  const secretKeys = ["CORE_DATABASE_TOKEN", "CORE_ADMIN_TOKEN", "CORE_BOT_TOKEN", "ADMIN_PASSWORD", "TELEGRAM_BOT_TOKEN", "TELEGRAM_WEBHOOK_SECRET"];
  if (secretKeys.some((key) => typeof env[key] !== "string" || !env[key] || /[\r\n\u0000]/.test(env[key]))) return null;
  if (encoder.encode(env.ADMIN_PASSWORD).length < 16 || encoder.encode(env.ADMIN_PASSWORD).length > 1024) return null;
  const coreTokens = [env.CORE_ADMIN_TOKEN, env.CORE_BOT_TOKEN, env.CORE_DATABASE_TOKEN, env.CORE_NOTIFY_TOKEN ?? ""];
  if (coreTokens.some((token) => !/^[\x21-\x7e]{32,256}$/.test(token)) || new Set(coreTokens).size !== 4) return null;
  const bot = /^([1-9][0-9]{0,15}):[A-Za-z0-9_-]{20,}$/.exec(env.TELEGRAM_BOT_TOKEN);
  if (!bot || !/^[A-Za-z0-9_-]{32,256}$/.test(env.TELEGRAM_WEBHOOK_SECRET)) return null;
  return {
    STORE_BACKEND: "d1",
    CORE_DATABASE_TOKEN: env.CORE_DATABASE_TOKEN,
    CORE_ADMIN_TOKEN: env.CORE_ADMIN_TOKEN,
    CORE_BOT_TOKEN: env.CORE_BOT_TOKEN,
    CORE_NOTIFY_TOKEN: env.CORE_NOTIFY_TOKEN,
    ADMIN_PASSWORD: env.ADMIN_PASSWORD,
    TELEGRAM_BOT_TOKEN: env.TELEGRAM_BOT_TOKEN,
    TELEGRAM_BOT_ID: bot[1],
    TELEGRAM_WEBHOOK_SECRET: env.TELEGRAM_WEBHOOK_SECRET,
    PUBLIC_ORIGIN,
    BOT_ENABLED: "true",
    CLOUD_DEPLOYMENT_READY: "true",
    BIND_ADDR: "0.0.0.0:8080",
    CORE_BIND: "127.0.0.1:8081",
    CORE_URL: "http://127.0.0.1:8081",
    ...typeof env.ADMIN_TOTP_SECRET === "string" && TOTP_SECRET.test(env.ADMIN_TOTP_SECRET) ? { ADMIN_TOTP_SECRET: env.ADMIN_TOTP_SECRET } : {}
  };
}
__name(containerEnvironment, "containerEnvironment");
function errorResponse(status, code) {
  return Response.json({ error: { code } }, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      ...status === 503 ? { "Retry-After": "30" } : status === 429 ? { "Retry-After": "60" } : {}
    }
  });
}
__name(errorResponse, "errorResponse");

// src/access.ts
var TEAM_DOMAIN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.cloudflareaccess\.com$/;
var AUDIENCE = /^[0-9a-f]{64}$/;
var TOKEN_PART = /^[A-Za-z0-9_-]+$/;
var KEY_TTL_MS = 10 * 60 * 1e3;
var REFRESH_GAP_MS = 30 * 1e3;
var CLOCK_SKEW_SECONDS = 60;
var cache = null;
function accessProtected(path) {
  return path === "/admin" || path.startsWith("/admin/") || path.startsWith("/api/admin/");
}
__name(accessProtected, "accessProtected");
var KeysUnavailable = class extends Error {
  static {
    __name(this, "KeysUnavailable");
  }
};
async function loadKeys(team, fetcher, now) {
  let body;
  try {
    const response2 = await fetcher(`https://${team}/cdn-cgi/access/certs`, { redirect: "manual", signal: AbortSignal.timeout(5e3) });
    const text2 = await response2.text();
    if (!response2.ok || text2.length > 65536) throw new KeysUnavailable();
    body = JSON.parse(text2);
  } catch {
    throw new KeysUnavailable();
  }
  const list = body?.keys;
  if (!Array.isArray(list) || list.length > 16) throw new KeysUnavailable();
  const keys = /* @__PURE__ */ new Map();
  for (const item of list) {
    const jwk = item;
    if (!jwk || typeof jwk.kid !== "string" || jwk.kid.length > 128 || jwk.kty !== "RSA" || typeof jwk.n !== "string" || typeof jwk.e !== "string" || jwk.alg !== void 0 && jwk.alg !== "RS256" || jwk.use !== void 0 && jwk.use !== "sig") continue;
    try {
      keys.set(jwk.kid, await crypto.subtle.importKey(
        "jwk",
        { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["verify"]
      ));
    } catch {
    }
  }
  return { team, fetchedAt: now, keys };
}
__name(loadKeys, "loadKeys");
function decodePart(part) {
  if (!TOKEN_PART.test(part)) throw new Error("malformed");
  return new Uint8Array(Buffer.from(part, "base64url"));
}
__name(decodePart, "decodePart");
function json(part) {
  const value = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(decodePart(part)));
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("malformed");
  return value;
}
__name(json, "json");
async function validToken(token, team, audience, fetcher, nowMs) {
  const parts = token.split(".");
  if (token.length > 8192 || parts.length !== 3) return false;
  let header, claims, signature;
  try {
    header = json(parts[0]);
    claims = json(parts[1]);
    signature = decodePart(parts[2]);
  } catch {
    return false;
  }
  if (header.alg !== "RS256" || typeof header.kid !== "string") return false;
  let keys = cache && cache.team === team && nowMs - cache.fetchedAt < KEY_TTL_MS ? cache : null;
  if (!keys || !keys.keys.has(header.kid) && nowMs - keys.fetchedAt >= REFRESH_GAP_MS) {
    keys = cache = await loadKeys(team, fetcher, nowMs);
  }
  const key = keys.keys.get(header.kid);
  if (!key || !await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, new TextEncoder().encode(`${parts[0]}.${parts[1]}`))) return false;
  const now = Math.floor(nowMs / 1e3);
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  const notAfter = /* @__PURE__ */ __name((value) => value === void 0 || typeof value === "number" && value <= now + CLOCK_SKEW_SECONDS, "notAfter");
  return claims.iss === `https://${team}` && audiences.includes(audience) && typeof claims.exp === "number" && claims.exp > now && notAfter(claims.nbf) && notAfter(claims.iat);
}
__name(validToken, "validToken");
async function accessGate(request2, env, fetcher = fetch, nowMs = Date.now()) {
  if (!accessProtected(new URL(request2.url).pathname) || env.ACCESS_REQUIRED === "false") return null;
  const team = env.ACCESS_TEAM_DOMAIN ?? "";
  const audience = env.ACCESS_AUD ?? "";
  if (env.ACCESS_REQUIRED !== void 0 && env.ACCESS_REQUIRED !== "true") return errorResponse(503, "access_unconfigured");
  if (!TEAM_DOMAIN.test(team) || !AUDIENCE.test(audience)) return errorResponse(503, "access_unconfigured");
  const token = request2.headers.get("cf-access-jwt-assertion");
  if (!token) return errorResponse(403, "access_required");
  try {
    return await validToken(token, team, audience, fetcher, nowMs) ? null : errorResponse(403, "access_required");
  } catch (error) {
    if (!(error instanceof KeysUnavailable)) return errorResponse(403, "access_required");
    console.error(JSON.stringify({ event: "access_keys_unavailable" }));
    return errorResponse(503, "access_unavailable");
  }
}
__name(accessGate, "accessGate");

// src/alerts.ts
var BOT_TOKEN = /^[1-9][0-9]{0,15}:[A-Za-z0-9_-]{20,}$/;
var CHAT_ID = /^-?[1-9][0-9]{0,15}$/;
var WEBHOOK_SECRET = /^[A-Za-z0-9_-]{32,256}$/;
var ALERT_WEBHOOK = "/alerts/telegram/webhook";
var LABELS = {
  "payments.paused": "\u5DF2\u5168\u90E8\u505C\u6B62\u6536\u6B3E",
  "payments.resumed": "\u5DF2\u6062\u5FA9\u6536\u6B3E",
  "payment_settings.updated": "\u6536\u6B3E\u8A2D\u5B9A\u5DF2\u8B8A\u66F4",
  "delivery.updated": "\u767C\u8CA8\u5167\u5BB9\u5DF2\u8B8A\u66F4",
  "admin.login": "\u5F8C\u53F0\u767B\u5165\u6210\u529F",
  "admin.login_locked": "\u5F8C\u53F0\u767B\u5165\u932F\u8AA4\u592A\u591A\u6B21\uFF0C\u5DF2\u66AB\u6642\u64CB\u4E0B\u9019\u500B\u4F86\u6E90",
  "admin.reauth_revoked": "\u91CD\u65B0\u9A57\u8B49\u932F\u8AA4\u592A\u591A\u6B21\uFF0C\u5DF2\u4F5C\u5EE2\u8A72\u767B\u5165\u72C0\u614B",
  "payment.manual_review": "\u903E\u6642\u4ED8\u6B3E\uFF0C\u5DF2\u8996\u70BA\u4EA4\u6613\u5931\u6557\uFF1A\u6C92\u6709\u767C\u8CA8\u3002\u5982\u8CB7\u5BB6\u8981\u6C42\u9000\u6B3E\uFF0C\u8ACB\u81EA\u884C\u8655\u7406",
  "payment.mismatch": "\u4ED8\u6B3E\u91D1\u984D\u6216\u67E5\u55AE\u7D50\u679C\u4E0D\u7B26\uFF0C\u6C92\u6709\u5165\u5E33",
  "rmb.pay_url_rejected": "\u4ED8\u6B3E\u5E73\u53F0\u56DE\u50B3\u7684\u4ED8\u6B3E\u9023\u7D50\u4E0D\u5728\u5141\u8A31\u7684\u7DB2\u57DF\uFF0C\u5DF2\u6514\u622A",
  "rmb.account_blocked": "\u4ED8\u6B3E\u5E73\u53F0\u56DE\u5831\u5546\u6236\u5E33\u865F\u88AB\u5C01\u7981",
  "delivery.stalled": "\u767C\u8CA8\u4E00\u76F4\u5931\u6557\uFF0C\u81EA\u52D5\u91CD\u8A66\u5DF2\u505C\u6B62\uFF0C\u8ACB\u5230\u5F8C\u53F0\u91CD\u9001\u6216\u806F\u7D61\u8CB7\u5BB6",
  "stock.low": "\u5EAB\u5B58\u5FEB\u6C92\u4E86",
  "stock.sold_out": "\u5546\u54C1\u8CE3\u5B8C\u4E86",
  "rate.rejected": "\u81EA\u52D5\u532F\u7387\u9019\u6B21\u6C92\u6709\u66F4\u65B0\uFF0C\u7E7C\u7E8C\u4F7F\u7528\u4E0A\u4E00\u6B21\u7684\u532F\u7387",
  "payment.unmatched": "\u6536\u5230\u4E00\u7B46\u5C0D\u4E0D\u4E0A\u4EFB\u4F55\u8A02\u55AE\u7684\u6CF0\u9054\u5E63\uFF08\u53EF\u80FD\u91D1\u984D\u932F\u8AA4\u6216\u91CD\u8907\u4ED8\u6B3E\uFF09\uFF0C\u6C92\u6709\u5165\u5E33",
  "payments.breaker_tripped": "\u6536\u6B3E\u901A\u9053\u5DF2\u81EA\u52D5\u66AB\u505C\uFF1A\u4ED8\u6B3E\u5E73\u53F0\u7684\u56DE\u61C9\u5C0D\u4E0D\u4E0A\u3002\u67E5\u660E\u6C92\u554F\u984C\u5F8C\uFF0C\u5230\u5F8C\u53F0\u300C\u6536\u6B3E\u8A2D\u5B9A\u300D\u6309\u6062\u5FA9",
  "payments.breaker_reset": "\u81EA\u52D5\u66AB\u505C\u7684\u6536\u6B3E\u901A\u9053\u5DF2\u6062\u5FA9",
  "rmb.notice_mismatch": "\u4ED8\u6B3E\u5E73\u53F0\u9001\u4F86\u7C3D\u540D\u6B63\u78BA\u3001\u4F46\u91D1\u984D\u6216\u5546\u6236\u7DE8\u865F\u4E0D\u7B26\u7684\u901A\u77E5\uFF08\u53EF\u80FD\u5BC6\u9470\u5916\u6D29\u6216\u5E73\u53F0\u51FA\u932F\uFF09\uFF0C\u6C92\u6709\u5165\u5E33",
  "rmb.notice_flood": "\u4ED8\u6B3E\u901A\u77E5\u9A57\u8B49\u5931\u6557\u7684\u6B21\u6578\u66B4\u589E\uFF1A\u53EF\u80FD\u6709\u4EBA\u507D\u9020\u901A\u77E5\uFF08\u4E0D\u6703\u5165\u5E33\uFF09\u3002\u5982\u679C\u6709\u8CB7\u5BB6\u8AAA\u4ED8\u4E86\u9322\u6C92\u6536\u5230\u8CA8\uFF0C\u8ACB\u806F\u7D61\u4ED8\u6B3E\u5E73\u53F0\u78BA\u8A8D",
  "service.errors": "\u5546\u5E97\u670D\u52D9\u932F\u8AA4\u66B4\u589E\uFF08\u53EF\u80FD\u7576\u6A5F\u6216\u90E8\u7F72\u8A2D\u5B9A\u7F3A\u6F0F\uFF09\uFF0C\u8CB7\u5BB6\u53EF\u80FD\u7121\u6CD5\u4E0B\u55AE",
  "stock.held": "\u5927\u91CF\u5EAB\u5B58\u88AB\u672A\u4ED8\u6B3E\u8A02\u55AE\u4F54\u4F4F\uFF08\u53EF\u80FD\u6709\u4EBA\u60E1\u610F\u4F54\u5EAB\u5B58\uFF09\uFF1B\u8A02\u55AE\u5230\u671F\u6C92\u4ED8\u6B3E\u6703\u81EA\u52D5\u91CB\u653E",
  "quote.slots_low": "\u6CF0\u9054\u5E63\u5C3E\u6578\u91D1\u984D\u5FEB\u7528\u5B8C\u4E86\uFF0C\u7528\u5B8C\u5F8C\u540C\u50F9\u4F4D\u7684\u65B0\u8A02\u55AE\u7121\u6CD5\u4ED8\u6B3E\uFF1B\u53EF\u5230\u5F8C\u53F0\u628A\u5C3E\u6578\u4F4D\u6578\u8ABF\u9AD8",
  "quote.slots_exhausted": "\u6CF0\u9054\u5E63\u5C3E\u6578\u91D1\u984D\u5DF2\u7528\u5B8C\uFF1A\u540C\u50F9\u4F4D\u7684\u65B0\u8A02\u55AE\u73FE\u5728\u7121\u6CD5\u4ED8\u6B3E\uFF0C\u8ACB\u5230\u5F8C\u53F0\u628A\u5C3E\u6578\u4F4D\u6578\u8ABF\u9AD8",
  "rate.manual_drift": "\u624B\u52D5\u9396\u5B9A\u7684\u6CF0\u9054\u5E63\u532F\u7387\u548C\u5E02\u5834\u532F\u7387\u76F8\u5DEE\u8D85\u904E 5%\uFF0C\u8ACB\u5230\u5F8C\u53F0\u78BA\u8A8D\u662F\u5426\u8981\u66F4\u65B0",
  "alerts.test": "\u6E2C\u8A66\u544A\u8B66\uFF1A\u544A\u8B66\u7BA1\u9053\u6B63\u5E38\uFF0C\u770B\u5230\u9019\u5247\u4EE3\u8868\u51FA\u4E8B\u6642\u6703\u901A\u77E5\u5230\u4F60",
  "bot.webhook_mismatch": "\u5546\u5E97\u6A5F\u5668\u4EBA\u7684\u63A8\u9001\u7DB2\u5740\u88AB\u6539\u6389\u6216\u6C92\u6709\u8A2D\u5B9A\uFF1A\u8CB7\u5BB6\u7684\u8A0A\u606F\u53EF\u80FD\u88AB\u5225\u4EBA\u6536\u8D70\u3002\u8ACB\u7ACB\u523B\u5230 BotFather \u63DB\u65B0\u7684\u6A5F\u5668\u4EBA\u6B0A\u6756\uFF0C\u4E26\u91CD\u65B0\u90E8\u7F72",
  "bot.left_group": "\u6A5F\u5668\u4EBA\u88AB\u52A0\u5165\u7FA4\u7D44\u6216\u983B\u9053\uFF0C\u5DF2\u81EA\u52D5\u9000\u51FA",
  "emergency.admin_locked": "\u5F8C\u53F0\u5DF2\u7DCA\u6025\u9396\u5B9A\uFF1A\u6240\u6709\u4EBA\u5DF2\u88AB\u767B\u51FA\uFF0C\u4E5F\u4E0D\u80FD\u518D\u767B\u5165",
  "emergency.admin_unlocked": "\u5F8C\u53F0\u5DF2\u89E3\u9664\u7DCA\u6025\u9396\u5B9A",
  "emergency.bot_stopped": "\u5546\u5E97\u6A5F\u5668\u4EBA\u5DF2\u7DCA\u6025\u505C\u6B62\uFF1A\u8CB7\u5BB6\u7684\u8A0A\u606F\u4E00\u5F8B\u4E0D\u8655\u7406",
  "emergency.bot_resumed": "\u5546\u5E97\u6A5F\u5668\u4EBA\u5DF2\u6062\u5FA9\u904B\u4F5C",
  "reconcile.daily": "\u6BCF\u65E5\u5C0D\u5E33\u5B8C\u6210",
  "reconcile.incomplete": "\u4ECA\u5929\u7684\u5C0D\u5E33\u6C92\u6709\u505A\u5B8C\uFF0C\u660E\u5929\u6703\u518D\u5C0D\u4E00\u6B21\uFF1B\u5FC5\u8981\u6642\u8ACB\u624B\u52D5\u6838\u5C0D",
  "reconcile.unrecorded": "\u5C0D\u5E33\u767C\u73FE\u6709\u9322\u9032\u4F86\u3001\u7CFB\u7D71\u537B\u6C92\u6709\u8A18\u9304\uFF08\u53EF\u80FD\u4ED8\u932F\u91D1\u984D\u3001\u6C92\u6709\u8A02\u55AE\u5C31\u4ED8\u6B3E\uFF0C\u6216\u6F0F\u8A18\uFF09\u3002\u8ACB\u67E5\u770B\u662F\u5426\u8981\u9000\u6B3E\u6216\u88DC\u767C",
  "reconcile.missing": "\u5C0D\u5E33\u767C\u73FE\u7CFB\u7D71\u8A18\u6210\u5DF2\u6536\u6B3E\uFF0C\u93C8\u4E0A\u6216\u4ED8\u6B3E\u5E73\u53F0\u537B\u67E5\u4E0D\u5230\uFF1A\u53EF\u80FD\u88AB\u9A19\u8D70\u8CA8\u3002\u5DF2\u81EA\u52D5\u66AB\u505C\u9019\u500B\u6536\u6B3E\u901A\u9053\uFF0C\u8ACB\u7ACB\u523B\u67E5\u660E",
  // Information only: shown in the admin audit log, never sent as alerts.
  "payment.confirmed": "\u5DF2\u6536\u6B3E",
  "rate.updated": "\u5E02\u5834\u532F\u7387\u5DF2\u66F4\u65B0",
  "alerts.muted": "\u544A\u8B66\u5DF2\u975C\u97F3"
};
var DETAIL_LABELS = {
  channel: "\u901A\u9053",
  tx: "\u4EA4\u6613\u7DE8\u865F",
  expected: "\u61C9\u4ED8",
  received: "\u5BE6\u6536",
  error: "\u932F\u8AA4",
  attempts: "\u5617\u8A66\u6B21\u6578",
  name: "\u5546\u54C1",
  remaining: "\u5269\u9918",
  ip: "\u4F86\u6E90\u4F4D\u5740",
  rate: "\u532F\u7387",
  confirmations: "\u78BA\u8A8D\u6578",
  suffix_digits: "\u5C3E\u6578\u4F4D\u6578",
  rmb_enabled: "\u4EBA\u6C11\u5E63\u6536\u6B3E",
  trc20_enabled: "\u6CF0\u9054\u5E63\u6536\u6B3E",
  version: "\u7248\u672C",
  kind: "\u985E\u578B",
  total_minor: "\u91D1\u984D\uFF08\u5206\uFF09",
  currency: "\u5E63\u5225",
  reason: "\u539F\u56E0",
  coinbase: "Coinbase \u884C\u60C5",
  ecb: "\u6B50\u6D32\u592E\u884C\u7F8E\u5143\u53C3\u8003\u532F\u7387",
  coingecko: "CoinGecko \u884C\u60C5",
  previous: "\u4E0A\u4E00\u6B21\u532F\u7387",
  market: "\u5E02\u5834\u532F\u7387",
  seconds: "\u975C\u97F3\u79D2\u6578",
  host: "\u76EE\u524D\u6307\u5411",
  entries: "\u7B46\u6578",
  sample: "\u4F8B\u5982",
  usdt_transfers: "\u93C8\u4E0A\u8F49\u5165",
  usdt_receipts: "\u7CFB\u7D71\u6CF0\u9054\u5E63\u6536\u6B3E",
  rmb_checked: "\u4EBA\u6C11\u5E63\u67E5\u6838",
  unrecorded: "\u6C92\u6709\u8A18\u9304",
  missing: "\u67E5\u4E0D\u5230",
  held: "\u88AB\u4F54\u4F4F",
  total: "\u7E3D\u5EAB\u5B58",
  count: "\u6B21\u6578",
  minutes: "\u6642\u9593\u7BC4\u570D\uFF08\u5206\u9418\uFF09",
  amount: "\u91D1\u984D",
  used: "\u5DF2\u4F7F\u7528",
  slots: "\u7E3D\u6578"
};
var REASONS = {
  source_unavailable: "\u884C\u60C5\u4F86\u6E90\u53D6\u4E0D\u5230",
  sources_disagree: "\u5169\u500B\u4F86\u6E90\u5DEE\u592A\u591A",
  moved_too_much: "\u8DDF\u4E0A\u6B21\u6BD4\u8B8A\u52D5\u592A\u5927",
  invalid_rate: "\u532F\u7387\u683C\u5F0F\u4E0D\u6B63\u78BA",
  signed_mismatch: "\u901A\u77E5\u7C3D\u540D\u6B63\u78BA\u4F46\u5167\u5BB9\u4E0D\u7B26",
  query_mismatch: "\u67E5\u55AE\u7D50\u679C\u4E0D\u7B26",
  account_blocked: "\u5546\u6236\u5E33\u865F\u88AB\u5C01\u7981",
  pay_url_rejected: "\u4ED8\u6B3E\u9023\u7D50\u7684\u7DB2\u57DF\u4E0D\u5C0D",
  reconciliation: "\u5C0D\u5E33\u767C\u73FE\u7570\u5E38",
  amount: "\u91D1\u984D\u4E0D\u7B26",
  merchant: "\u5546\u6236\u7DE8\u865F\u4E0D\u7B26",
  chain_unavailable: "\u93C8\u4E0A\u8CC7\u6599\u67E5\u4E0D\u5230",
  platform_unavailable: "\u4ED8\u6B3E\u5E73\u53F0\u67E5\u4E0D\u5230",
  too_many: "\u7B46\u6578\u592A\u591A\uFF0C\u53EA\u5C0D\u4E86\u4E00\u90E8\u5206"
};
var CHANNELS = { trc20: "\u6CF0\u9054\u5E63", rmb: "\u4EBA\u6C11\u5E63" };
var SEVERITY = { warning: "\u6CE8\u610F", critical: "\u7DCA\u6025" };
var MUTABLE = /* @__PURE__ */ new Set([
  "delivery.stalled",
  "stock.low",
  "stock.sold_out",
  "rmb.pay_url_rejected",
  "rate.rejected",
  "rmb.notice_flood",
  "service.errors",
  "stock.held",
  "quote.slots_low"
]);
var MUTE_DURATIONS = { "3600": "1 \u5C0F\u6642", "43200": "12 \u5C0F\u6642", "86400": "1 \u5929" };
function config(env) {
  const token = env.ALERT_BOT_TOKEN ?? "", chat = env.ALERT_CHAT_ID ?? "";
  if (!BOT_TOKEN.test(token) || !CHAT_ID.test(chat)) return null;
  if (token === env.TELEGRAM_BOT_TOKEN) {
    console.error(JSON.stringify({ event: "alert_bot_shares_shop_token" }));
    return null;
  }
  return { token, chat };
}
__name(config, "config");
function describeEvent(event) {
  let detail = "";
  try {
    detail = Object.entries(JSON.parse(event.detail)).map(([key, value]) => `${DETAIL_LABELS[key] ?? key}\uFF1A${key === "channel" ? CHANNELS[String(value)] ?? String(value) : key === "reason" ? REASONS[String(value)] ?? String(value) : key === "kind" ? LABELS[String(value)] ?? String(value) : value === null ? "\u7121" : String(value)}`).join("\uFF0C");
  } catch {
  }
  return { label: LABELS[event.kind] ?? event.kind, detail };
}
__name(describeEvent, "describeEvent");
function alertText(event) {
  const time = new Date(Date.parse(event.created_at) + 8 * 36e5).toISOString().slice(0, 19).replace("T", " ");
  const { label, detail } = describeEvent(event);
  return [
    `\u3010\u8216\u4ED4${SEVERITY[event.severity] ?? "\u901A\u77E5"}\u3011${label}`,
    `\u6642\u9593\uFF1A${time}\uFF08UTC+8\uFF09`,
    ...event.subject ? [`\u7DE8\u865F\uFF1A${event.subject}`] : [],
    ...detail ? [`\u5167\u5BB9\uFF1A${detail}`] : [],
    `\u7D00\u9304 #${event.id}`
  ].join("\n");
}
__name(alertText, "alertText");
function muteButtons(kind) {
  return { inline_keyboard: [Object.entries(MUTE_DURATIONS).map(([seconds, label]) => ({ text: `\u975C\u97F3 ${label}`, callback_data: `mute:${kind}:${seconds}` }))] };
}
__name(muteButtons, "muteButtons");
async function telegram(token, method, body, fetcher) {
  try {
    const response2 = await fetcher(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      redirect: "manual",
      signal: AbortSignal.timeout(8e3),
      body: JSON.stringify(body)
    });
    return response2.ok;
  } catch {
    return false;
  }
}
__name(telegram, "telegram");
async function sendAlerts(db, env, fetcher = fetch, limit = 20) {
  const alert = config(env);
  if (!alert) return 0;
  const events = (await db.prepare(`SELECT e.id,e.created_at,e.kind,e.severity,e.subject,e.detail,
    EXISTS(SELECT 1 FROM alert_mutes m WHERE m.kind=e.kind AND m.until > strftime('%Y-%m-%dT%H:%M:%fZ','now')) AS muted
    FROM audit_events e LEFT JOIN alert_deliveries d ON d.event_id=e.id
    WHERE e.severity IN ('warning','critical') AND d.event_id IS NULL AND e.created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-7 days') ORDER BY e.id LIMIT ?`).bind(limit).all()).results;
  let sent = 0;
  for (const event of events) {
    if (event.muted === 1) {
      await db.prepare("INSERT INTO alert_deliveries(event_id,muted) VALUES(?,1) ON CONFLICT DO NOTHING").bind(event.id).run();
      continue;
    }
    const ok = await telegram(alert.token, "sendMessage", {
      chat_id: alert.chat,
      text: alertText(event),
      disable_web_page_preview: true,
      ...MUTABLE.has(event.kind) ? { reply_markup: muteButtons(event.kind) } : {}
    }, fetcher);
    if (!ok) {
      console.error(JSON.stringify({ event: "alert_send_failed" }));
      break;
    }
    await db.prepare("INSERT INTO alert_deliveries(event_id) VALUES(?) ON CONFLICT DO NOTHING").bind(event.id).run();
    sent++;
  }
  return sent;
}
__name(sendAlerts, "sendAlerts");
async function readUpdate(request2) {
  const length = request2.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > 65536)) return null;
  const text2 = await request2.text();
  if (text2.length > 65536) return null;
  try {
    const value = JSON.parse(text2);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}
__name(readUpdate, "readUpdate");
var HELP = [
  "\u544A\u8B66\u983B\u9053\u6B63\u5E38\u3002\u51FA\u4E8B\u6642\u6703\u5728\u9019\u88E1\u901A\u77E5\u4F60\u3002",
  "",
  "\u7DCA\u6025\u6B62\u8840\uFF08\u53EA\u80FD\u505C\uFF0C\u4E0D\u80FD\u5F9E\u9019\u88E1\u6062\u5FA9\uFF09\uFF1A",
  "/stop_payments \u5168\u90E8\u505C\u6B62\u6536\u6B3E",
  "/stop_bot \u505C\u6B62\u5546\u5E97\u6A5F\u5668\u4EBA",
  "/lock_admin \u9396\u5B9A\u5F8C\u53F0\uFF08\u6240\u6709\u4EBA\u767B\u51FA\u3001\u4E0D\u80FD\u518D\u767B\u5165\uFF09",
  "",
  "/status \u76EE\u524D\u72C0\u614B\u3000/mutes \u975C\u97F3\u4E2D\u7684\u544A\u8B66\u3000/test \u6E2C\u8A66\u544A\u8B66\u983B\u9053"
].join("\n");
var timeUtc8 = /* @__PURE__ */ __name((iso) => new Date(Date.parse(iso) + 8 * 36e5).toISOString().slice(0, 16).replace("T", " "), "timeUtc8");
async function emergencyStatus(db) {
  const [payments, breakers2, emergency] = await db.batch([
    db.prepare("SELECT paused FROM payment_controls WHERE id=1"),
    db.prepare("SELECT channel,tripped_at FROM payment_breakers WHERE tripped_at IS NOT NULL ORDER BY channel"),
    db.prepare("SELECT admin_locked,bot_stopped FROM emergency_controls WHERE id=1")
  ]);
  const paused2 = payments.results[0]?.paused === 1;
  const tripped2 = breakers2.results.map((row) => `${CHANNELS[row.channel] ?? row.channel}\uFF08${timeUtc8(row.tripped_at)} \u8D77\u81EA\u52D5\u66AB\u505C\uFF09`);
  const state = emergency.results[0];
  return [
    `\u6536\u6B3E\uFF1A${paused2 ? "\u5DF2\u5168\u90E8\u505C\u6B62" : tripped2.length ? `\u90E8\u5206\u66AB\u505C\uFF1A${tripped2.join("\u3001")}` : "\u6536\u6B3E\u4E2D"}`,
    `\u5546\u5E97\u6A5F\u5668\u4EBA\uFF1A${state?.bot_stopped === 1 ? "\u5DF2\u505C\u6B62" : "\u904B\u4F5C\u4E2D"}`,
    `\u5F8C\u53F0\uFF1A${state?.admin_locked === 1 ? "\u5DF2\u9396\u5B9A" : "\u6B63\u5E38"}`
  ].join("\n");
}
__name(emergencyStatus, "emergencyStatus");
var STOPS = {
  "/stop_payments": {
    sql: "UPDATE payment_controls SET paused=1,changed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=1 AND paused=0",
    reply: "\u5DF2\u5168\u90E8\u505C\u6B62\u6536\u6B3E\uFF1A\u6A5F\u5668\u4EBA\u4E0D\u518D\u7D66\u4ED8\u6B3E\u8CC7\u6599\uFF1B\u5DF2\u4ED8\u6B3E\u7684\u8A02\u55AE\u7167\u5E38\u6838\u5C0D\u8207\u767C\u8CA8\u3002\n\u6062\u5FA9\uFF1A\u5230\u5F8C\u53F0\u300C\u6536\u6B3E\u8A2D\u5B9A\u300D\u6309\u300C\u6062\u5FA9\u6536\u6B3E\u300D\uFF08\u8981\u9A57\u8B49\u78BC\uFF09\u3002"
  },
  "/stop_bot": {
    sql: "UPDATE emergency_controls SET bot_stopped=1,changed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=1 AND bot_stopped=0",
    reply: "\u5546\u5E97\u6A5F\u5668\u4EBA\u5DF2\u505C\u6B62\uFF1A\u8CB7\u5BB6\u7684\u8A0A\u606F\u4E00\u5F8B\u4E0D\u8655\u7406\u3002\n\u6062\u5FA9\u8981\u7528 Cloudflare \u6307\u4EE4\uFF0C\u898B\u4E8B\u4EF6\u61C9\u8B8A\u624B\u518A\u3002"
  },
  "/lock_admin": {
    sql: "UPDATE emergency_controls SET admin_locked=1,changed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=1 AND admin_locked=0",
    reply: "\u5F8C\u53F0\u5DF2\u9396\u5B9A\uFF1A\u6240\u6709\u4EBA\u5DF2\u88AB\u767B\u51FA\uFF0C\u4E5F\u4E0D\u80FD\u518D\u767B\u5165\u3002\n\u89E3\u9396\u8981\u7528 Cloudflare \u6307\u4EE4\uFF0C\u898B\u4E8B\u4EF6\u61C9\u8B8A\u624B\u518A\u3002"
  }
};
async function alertWebhook(request2, env, fetcher = fetch) {
  const alert = config(env), secret = env.ALERT_WEBHOOK_SECRET ?? "";
  if (new URL(request2.url).origin !== PUBLIC_ORIGIN || !alert || !WEBHOOK_SECRET.test(secret)) return errorResponse(404, "not_found");
  if (request2.method !== "POST") return errorResponse(405, "method_not_allowed");
  if (!await secretEquals(request2.headers.get("x-telegram-bot-api-secret-token") ?? "", secret)) return errorResponse(401, "unauthorized");
  const update = await readUpdate(request2);
  if (!update) return errorResponse(400, "invalid_request");
  const ok = /* @__PURE__ */ __name(() => Response.json({ ok: true }), "ok");
  const query = update.callback_query;
  if (query && typeof query === "object") {
    const from = query.from?.id;
    const chat2 = query.message?.chat?.id;
    if (String(from) !== alert.chat || String(chat2) !== alert.chat || typeof query.id !== "string" || query.id.length > 128) return ok();
    const match = typeof query.data === "string" ? /^mute:([a-z_.]{3,64}):(3600|43200|86400)$/.exec(query.data) : null;
    if (!match || !MUTABLE.has(match[1])) {
      await telegram(alert.token, "answerCallbackQuery", { callback_query_id: query.id, text: "\u9019\u500B\u6309\u9215\u5DF2\u5931\u6548" }, fetcher);
      return ok();
    }
    const [, kind, seconds] = match;
    await env.SHOP_DB.batch([
      env.SHOP_DB.prepare(`INSERT INTO alert_mutes(kind,until) VALUES(?,strftime('%Y-%m-%dT%H:%M:%fZ','now',?))
        ON CONFLICT(kind) DO UPDATE SET until=excluded.until`).bind(kind, `+${seconds} seconds`),
      env.SHOP_DB.prepare("INSERT INTO audit_events(kind,severity,detail) VALUES('alerts.muted','info',?)").bind(JSON.stringify({ kind, seconds: Number(seconds) }))
    ]);
    await telegram(alert.token, "answerCallbackQuery", { callback_query_id: query.id, text: `\u5DF2\u975C\u97F3 ${MUTE_DURATIONS[seconds]}\uFF1A${LABELS[kind] ?? kind}` }, fetcher);
    return ok();
  }
  const message = update.message;
  const chat = message?.chat;
  const sender = message?.from?.id;
  if (!message || String(chat?.id) !== alert.chat || chat?.type !== "private" || String(sender) !== alert.chat || typeof message.text !== "string") return ok();
  const command = message.text.trim().split(/\s+/)[0].replace(/@[A-Za-z0-9_]{5,32}$/, "");
  const stop = Object.hasOwn(STOPS, command) ? STOPS[command] : null;
  if (stop) {
    await env.SHOP_DB.prepare(stop.sql).run();
    await telegram(alert.token, "sendMessage", { chat_id: alert.chat, text: stop.reply + "\n\n" + await emergencyStatus(env.SHOP_DB) }, fetcher);
  } else if (command === "/status") {
    await telegram(alert.token, "sendMessage", { chat_id: alert.chat, text: await emergencyStatus(env.SHOP_DB) }, fetcher);
  } else if (command === "/test") {
    await telegram(alert.token, "sendMessage", { chat_id: alert.chat, text: "\u544A\u8B66\u983B\u9053\u6B63\u5E38\u3002\u51FA\u4E8B\u6642\u6703\u5728\u9019\u88E1\u901A\u77E5\u4F60\u3002" }, fetcher);
  } else if (command === "/start" || command === "/help") {
    await telegram(alert.token, "sendMessage", { chat_id: alert.chat, text: HELP }, fetcher);
  } else if (command === "/mutes") {
    const rows = (await env.SHOP_DB.prepare("SELECT kind,until FROM alert_mutes WHERE until > strftime('%Y-%m-%dT%H:%M:%fZ','now') ORDER BY kind").all()).results;
    const text2 = rows.length ? rows.map((row) => `${LABELS[row.kind] ?? row.kind}\uFF1A\u975C\u97F3\u5230 ${new Date(Date.parse(row.until) + 8 * 36e5).toISOString().slice(0, 16).replace("T", " ")}\uFF08UTC+8\uFF09`).join("\n") : "\u76EE\u524D\u6C92\u6709\u975C\u97F3\u4E2D\u7684\u544A\u8B66\u3002";
    await telegram(alert.token, "sendMessage", { chat_id: alert.chat, text: text2 }, fetcher);
  }
  return ok();
}
__name(alertWebhook, "alertWebhook");

// src/bot-watch.ts
var BOT_TOKEN2 = /^[1-9][0-9]{0,15}:[A-Za-z0-9_-]{20,}$/;
var BOT_WEBHOOK = PUBLIC_ORIGIN + "/telegram/webhook";
var HOURLY_CRON = "17 * * * *";
async function checkBotWebhook(db, env, fetcher = fetch) {
  const token = env.TELEGRAM_BOT_TOKEN ?? "";
  if (env.BOT_ENABLED !== "true" || !BOT_TOKEN2.test(token)) return "skipped";
  let url;
  try {
    const response2 = await fetcher(`https://api.telegram.org/bot${token}/getWebhookInfo`, { redirect: "manual", signal: AbortSignal.timeout(8e3) });
    const text2 = await response2.text();
    const body = response2.ok && text2.length <= 65536 ? JSON.parse(text2) : null;
    if (body?.ok !== true || !body.result || typeof body.result !== "object") return "unavailable";
    url = body.result.url;
  } catch {
    return "unavailable";
  }
  if (url === BOT_WEBHOOK) return "ok";
  let host = "\u672A\u8A2D\u5B9A";
  if (typeof url === "string" && url) {
    try {
      host = new URL(url).host.slice(0, 120) || "\u683C\u5F0F\u4E0D\u6B63\u78BA";
    } catch {
      host = "\u683C\u5F0F\u4E0D\u6B63\u78BA";
    }
  }
  await db.prepare("INSERT INTO audit_events(kind,severity,detail) VALUES('bot.webhook_mismatch','critical',?)").bind(JSON.stringify({ host })).run();
  return "mismatch";
}
__name(checkBotWebhook, "checkBotWebhook");

// src/counters.ts
var COUNTERS = {
  // CNY notices refused before or at the signature check (malformed, unknown
  // order, wrong signature). The platform itself sends none of these.
  "rmb.notice_rejected": { limit: 10, alert: "rmb.notice_flood" },
  // Server errors on the public hop, for example a container that cannot
  // start after a deployment.
  "http.server_error": { limit: 20, alert: "service.errors" }
};
var bucket = /* @__PURE__ */ __name((offset) => `strftime('%Y-%m-%dT%H:','now','${offset}')||printf('%02d',CAST(strftime('%M','now','${offset}') AS INTEGER)/10*10)`, "bucket");
async function countEvent(db, name) {
  const { limit, alert } = COUNTERS[name];
  await db.batch([
    db.prepare(`INSERT INTO event_counters(name,bucket,count) VALUES(?,${bucket("+0 minutes")},1)
      ON CONFLICT(name,bucket) DO UPDATE SET count=min(count+1,1000000000)`).bind(name),
    db.prepare(`INSERT INTO audit_events(kind,severity,detail) SELECT ?,'warning',json_object('count',total,'minutes',60)
      FROM (SELECT sum(count) AS total FROM event_counters WHERE name=? AND bucket>=${bucket("-50 minutes")})
      WHERE total>=? AND NOT EXISTS(SELECT 1 FROM audit_events WHERE kind=? AND created_at>strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour'))`).bind(alert, name, limit, alert)
  ]);
}
__name(countEvent, "countEvent");
function countQuietly(db, name) {
  return countEvent(db, name).catch(() => {
    console.error(JSON.stringify({ event: "counter_failed", counter: name }));
  });
}
__name(countQuietly, "countQuietly");
async function pruneCounters(db) {
  await db.prepare(`DELETE FROM event_counters WHERE bucket<${bucket("-2 days")}`).run();
}
__name(pruneCounters, "pruneCounters");

// src/rmb.ts
import { createHash, createHmac, timingSafeEqual as timingSafeEqual2 } from "node:crypto";

// src/grace.ts
var GRACE_MS = 10 * 6e4;
var GRACE_SQL = "+10 minutes";
var NOTICE_ALLOWANCE_SQL = "+2 minutes";
function inGrace(expiresAt, now = Date.now()) {
  const deadline = Date.parse(expiresAt);
  return now >= deadline && now < deadline + GRACE_MS;
}
__name(inGrace, "inGrace");

// src/rmb.ts
var ORIGIN = "https://shop.example.com";
var KEY = /^[\x21-\x7e]{8,256}$/;
function rmbConfig(env) {
  let url;
  try {
    url = new URL(env.RMB_GATEWAY_URL ?? "");
  } catch {
    return null;
  }
  const host = env.RMB_GATEWAY_HOST, merchant = env.RMB_MERCHANT_ID ?? "", channel = env.RMB_CHANNEL_CODE ?? "", key = env.RMB_MERCHANT_KEY ?? "";
  if (!host || !["http:", "https:"].includes(url.protocol) || url.hostname !== host || url.port || url.username || url.password || url.search || url.hash || url.pathname !== "/" && url.pathname !== "") return null;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(merchant) || !/^\d{1,32}$/.test(channel) || !KEY.test(key)) return null;
  const previous = env.RMB_MERCHANT_KEY_PREVIOUS;
  const payOrigins = [url.origin];
  for (const entry of (env.RMB_PAY_ORIGINS ?? "").split(",").map((v) => v.trim()).filter(Boolean)) {
    try {
      const o = new URL(entry);
      if (["http:", "https:"].includes(o.protocol) && o.origin === entry && !payOrigins.includes(o.origin)) payOrigins.push(o.origin);
    } catch {
    }
  }
  return { gateway: url.origin + "/", host, merchant, channel, keys: previous && KEY.test(previous) && previous !== key ? [key, previous] : [key], payOrigins };
}
__name(rmbConfig, "rmbConfig");
function rmbStatus(env) {
  const c = rmbConfig(env);
  return c ? { configured: true, merchant_hint: "****" + c.merchant.slice(-4), channel: c.channel, gateway_host: c.host } : { configured: false, merchant_hint: "", channel: "", gateway_host: env.RMB_GATEWAY_HOST ?? "" };
}
__name(rmbStatus, "rmbStatus");
var NOTIFY_PATH = "/payments/rmb/notify/";
function notifyToken(key) {
  return createHmac("sha256", key).update("demo-shop/rmb-notify-path/v1").digest("hex").slice(0, 32);
}
__name(notifyToken, "notifyToken");
function notifyTokens(env) {
  return rmbConfig(env)?.keys.map(notifyToken) ?? [];
}
__name(notifyTokens, "notifyTokens");
function notifyAllowedFrom(env, ip) {
  const raw = (env.RMB_NOTIFY_IPS ?? "").trim();
  return !raw || raw.split(",").map((v) => v.trim()).filter((v) => /^[0-9A-Fa-f:.]{2,45}$/.test(v)).includes(ip);
}
__name(notifyAllowedFrom, "notifyAllowedFrom");
function keyFingerprint(key) {
  return "env:" + createHash("sha256").update("demo-shop/rmb-key/v1\0" + key).digest("hex").slice(0, 32);
}
__name(keyFingerprint, "keyFingerprint");
function keyFor(i, env) {
  const c = rmbConfig(env);
  return c?.keys.find((k) => keyFingerprint(k) === i.secret_ciphertext) ?? null;
}
__name(keyFor, "keyFor");
function md5Sign(fields, key, excluded) {
  return createHash("md5").update(Object.keys(fields).filter((k) => fields[k] !== "" && !excluded.includes(k)).sort().map((k) => `${k}=${fields[k]}`).join("&") + "&key=" + key).digest("hex").toUpperCase();
}
__name(md5Sign, "md5Sign");
function signRmb(fields, key) {
  return md5Sign(fields, key, ["sign", "attach", "pay_md5sign"]);
}
__name(signRmb, "signRmb");
function money(minor) {
  return `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, "0")}`;
}
__name(money, "money");
function amountMinor(s) {
  const m = /^(0|[1-9]\d{0,8})(?:\.(\d{1,4}))?$/.exec(s);
  if (!m) return null;
  const f = (m[2] ?? "").padEnd(4, "0");
  return f.slice(2) === "00" ? Number(m[1]) * 100 + Number(f.slice(0, 2)) : null;
}
__name(amountMinor, "amountMinor");
function publicIntent(i, allowed) {
  return { order_id: i.order_id, provider_order_id: i.provider_order_id, amount: money(i.amount_minor), state: i.state, pay_url: i.pay_url ? payURL(i.pay_url, allowed) : "", provider_state: i.provider_state, expires_at: i.expires_at };
}
__name(publicIntent, "publicIntent");
async function request(i, path, fields, env, fetcher) {
  const c = rmbConfig(env), key = keyFor(i, env);
  let host = "";
  try {
    host = new URL(i.gateway).hostname;
  } catch {
  }
  if (!c || !key || host !== c.host) throw new Error("endpoint");
  fields.pay_md5sign = signRmb(fields, key);
  const r = await fetcher(new URL(path, i.gateway), { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields).toString(), redirect: "manual", signal: AbortSignal.timeout(6e3) });
  if (!r.ok || !r.body) throw new Error("upstream");
  const reader = r.body.getReader();
  let bytes = 0;
  const chunks = [];
  try {
    for (; ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 65536) {
        await reader.cancel();
        throw new Error("size");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  const data = JSON.parse(raw);
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("response");
  return { data, raw };
}
__name(request, "request");
async function queryEvidence(i, env, fetcher) {
  const { data, raw } = await request(i, "/Pay_Trade_query.html", queryFields(i), env, fetcher);
  const state = String(data.returncode) === "00" ? data.trade_state === "SUCCESS" ? "SUCCESS" : "PENDING" : "ERROR";
  if (state !== "SUCCESS") return { state, hash: null };
  const fields = {};
  for (const [k, v] of Object.entries(data)) if (v !== null && ["string", "number", "boolean"].includes(typeof v)) fields[k] = String(v);
  const key = keyFor(i, env);
  const signed = fields.sign === void 0 || !!key && /^[A-Fa-f0-9]{32}$/.test(fields.sign) && timingSafeEqual2(Buffer.from(md5Sign(fields, key, ["sign", "attach"])), Buffer.from(fields.sign.toUpperCase()));
  const matches = (fields.amount === void 0 || amountMinor(fields.amount) === i.amount_minor) && (fields.orderid === void 0 || fields.orderid === i.provider_order_id) && (fields.memberid === void 0 || fields.memberid === i.merchant);
  return signed && matches ? { state, hash: createHash("sha256").update(raw).digest("hex") } : { state: "MISMATCH", hash: null };
}
__name(queryEvidence, "queryEvidence");
async function rmbPlatformState(i, env, fetcher = fetch) {
  try {
    return (await queryEvidence(i, env, fetcher)).state;
  } catch {
    return "ERROR";
  }
}
__name(rmbPlatformState, "rmbPlatformState");
async function settle(db, order) {
  await db.prepare(`UPDATE rmb_intents SET state=CASE WHEN EXISTS(SELECT 1 FROM orders WHERE id=order_id AND status='awaiting_payment' AND strftime('%Y-%m-%dT%H:%M:%fZ',expires_at,?)>strftime('%Y-%m-%dT%H:%M:%fZ','now')) THEN 'confirmed' ELSE 'manual_review' END,checked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE order_id=? AND state NOT IN ('confirmed','manual_review') AND notice_hash IS NOT NULL AND query_hash IS NOT NULL`).bind(GRACE_SQL, order).run();
}
__name(settle, "settle");
async function recordQuery(db, i, evidence) {
  await db.prepare("UPDATE rmb_intents SET provider_state=?,query_hash=coalesce(query_hash,?) WHERE order_id=? AND state NOT IN ('confirmed','manual_review')").bind(evidence.state, evidence.hash, i.order_id).run();
  if (evidence.hash) await settle(db, i.order_id);
}
__name(recordQuery, "recordQuery");
function queryFields(i) {
  return { pay_memberid: i.merchant, pay_orderid: i.provider_order_id, pay_applydate: new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 19).replace("T", " ") };
}
__name(queryFields, "queryFields");
function payURL(value, allowed) {
  try {
    if (typeof value !== "string" || value.length > 2048 || /[\r\n]/.test(value)) return "";
    const u = new URL(value);
    if (!["http:", "https:"].includes(u.protocol) || u.username || u.password || !u.hostname || !allowed.includes(u.origin)) return "";
    return u.href;
  } catch {
    return "";
  }
}
__name(payURL, "payURL");
async function rmbPayment(db, op, o, reject4, env, fetcher = fetch) {
  let i = await db.prepare("SELECT * FROM rmb_intents WHERE order_id=?").bind(o.id).first();
  if (op === "payment_quote" && !i) {
    if (o.currency !== "CNY" || o.total_minor <= 0) reject4("payment_currency");
    if (o.status !== "awaiting_payment" || Date.parse(o.expires_at) <= Date.now()) reject4("payment_expired");
    const s = await db.prepare("SELECT data,version FROM payment_settings WHERE id=1").first();
    const d = s ? JSON.parse(s.data) : {};
    const c = rmbConfig(env);
    if (!s || d.rmb_enabled !== true || !c) reject4("payment_unconfigured");
    i = await db.prepare(`INSERT INTO rmb_intents(order_id,provider_order_id,gateway,merchant,channel,secret_ciphertext,amount_minor,expires_at)
   SELECT id,replace(id,'-',''),?,?,?,?,total_minor,expires_at FROM orders WHERE id=? AND status='awaiting_payment' AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND EXISTS(SELECT 1 FROM payment_settings WHERE id=1 AND version=? AND json_extract(data,'$.rmb_enabled')=1) ON CONFLICT DO NOTHING RETURNING *`).bind(c.gateway, c.merchant, c.channel, keyFingerprint(c.keys[0]), o.id, s.version).first();
    if (i) {
      let state2 = "uncertain", url = "", providerState = "";
      try {
        const { data: result } = await request(i, "/Pay_Index.html", { ...queryFields(i), pay_bankcode: i.channel, pay_notifyurl: ORIGIN + NOTIFY_PATH + notifyToken(c.keys[0]), pay_callbackurl: ORIGIN + "/payments/rmb/return", pay_amount: money(i.amount_minor) }, env, fetcher);
        if (String(result.status) === "1" && (url = payURL(result.h5_url, rmbConfig(env)?.payOrigins ?? []))) state2 = "issued";
        else if (String(result.status) !== "1") {
          state2 = "failed";
          if (typeof result.msg === "string" && result.msg.includes("\u5C01\u7981")) providerState = "ACCOUNT_BLOCKED";
        } else providerState = "PAY_URL_REJECTED";
      } catch {
      }
      await db.prepare("UPDATE rmb_intents SET state=?,pay_url=?,provider_state=? WHERE order_id=? AND state='creating'").bind(state2, url, providerState, o.id).run();
    }
    i = await db.prepare("SELECT * FROM rmb_intents WHERE order_id=?").bind(o.id).first();
  }
  if (!i) reject4("payment_unconfigured");
  if (op === "payment_check" && !["confirmed", "manual_review"].includes(i.state)) {
    const gate = await db.prepare("UPDATE rmb_intents SET last_check_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE order_id=? AND (last_check_at IS NULL OR last_check_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now','-15 seconds')) RETURNING order_id").bind(o.id).first();
    if (!gate) reject4("payment_check_rate");
    let evidence;
    try {
      evidence = await queryEvidence(i, env, fetcher);
    } catch {
      reject4("chain_unavailable");
    }
    await recordQuery(db, i, evidence);
  }
  i = await db.prepare("SELECT * FROM rmb_intents WHERE order_id=?").bind(o.id).first();
  const latest = await db.prepare("SELECT status FROM orders WHERE id=?").bind(o.id).first();
  const state = latest?.status ?? o.status;
  if (op === "payment_quote" && !["confirmed", "manual_review"].includes(i.state) && (state !== "awaiting_payment" || Date.parse(i.expires_at) <= Date.now())) reject4(state === "awaiting_payment" && i.state === "issued" && inGrace(i.expires_at) ? "payment_grace" : "payment_expired");
  return { rmb: publicIntent(i, rmbConfig(env)?.payOrigins ?? []), receipt: ["confirmed", "manual_review"].includes(i.state) ? { status: i.state, tx_id: i.provider_order_id } : null, order_status: state };
}
__name(rmbPayment, "rmbPayment");
async function signedNotice(db, raw, reject4, env) {
  const b = raw;
  if (!b || typeof b !== "object" || Object.keys(b).sort().join(",") !== "body,content_type" || typeof b.body !== "string" || Buffer.byteLength(b.body) > 8192 || typeof b.content_type !== "string" || !/^application\/x-www-form-urlencoded(?:;\s*charset=utf-?8)?$/i.test(b.content_type)) reject4();
  if (b.body.split("&").some((v) => !v || !v.includes("=")) || /%(?![a-fA-F0-9]{2})/.test(b.body)) reject4();
  const fields = {};
  let count = 0;
  for (const [k, v] of new URLSearchParams(b.body)) {
    if (++count > 32 || !/^[A-Za-z0-9_]{1,64}$/.test(k) || Object.hasOwn(fields, k) || v.length > 512 || v.includes("\uFFFD") || /[\u0000-\u001f\u007f]/.test(v)) reject4();
    fields[k] = v;
  }
  if (!/^[a-f0-9]{32}$/.test(fields.orderid ?? "") || fields.returncode !== "00" || !/^[A-Fa-f0-9]{32}$/.test(fields.sign ?? "")) reject4("payment_mismatch");
  const i = await db.prepare("SELECT * FROM rmb_intents WHERE provider_order_id=?").bind(fields.orderid).first();
  if (!i) reject4("not_found");
  const key = keyFor(i, env);
  if (!key) reject4("payment_unconfigured");
  const expected = md5Sign(fields, key, ["sign", "attach"]);
  if (!timingSafeEqual2(Buffer.from(expected), Buffer.from(fields.sign.toUpperCase()))) reject4("payment_mismatch");
  return { body: b.body, fields, i };
}
__name(signedNotice, "signedNotice");
async function rmbNotice(db, raw, reject4, env, fetcher = fetch) {
  let notice;
  try {
    notice = await signedNotice(db, raw, reject4, env);
  } catch (error) {
    await countQuietly(db, "rmb.notice_rejected");
    throw error;
  }
  const { body, fields, i } = notice;
  const amountOk = amountMinor(fields.amount ?? "") === i.amount_minor, merchantOk = fields.memberid === void 0 || fields.memberid === i.merchant;
  if (!amountOk || !merchantOk) {
    await db.prepare(`INSERT INTO audit_events(kind,severity,subject,detail) SELECT 'rmb.notice_mismatch','critical',?,? WHERE NOT EXISTS(SELECT 1 FROM audit_events WHERE kind='rmb.notice_mismatch' AND subject=?)`).bind(i.order_id, JSON.stringify({ channel: "rmb", reason: amountOk ? "merchant" : "amount", expected: money(i.amount_minor), received: (fields.amount ?? "").slice(0, 16) }), i.order_id).run();
    reject4("payment_mismatch");
  }
  if (!["confirmed", "manual_review"].includes(i.state)) {
    const hash = createHash("sha256").update(body).digest("hex");
    await db.prepare(`UPDATE rmb_intents SET state='manual_review',notice_hash=coalesce(notice_hash,?),checked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE order_id=? AND state NOT IN ('confirmed','manual_review') AND NOT EXISTS(SELECT 1 FROM orders WHERE id=order_id AND status='awaiting_payment' AND strftime('%Y-%m-%dT%H:%M:%fZ',expires_at,CASE WHEN rmb_intents.notice_hash IS NULL THEN ? ELSE ? END)>strftime('%Y-%m-%dT%H:%M:%fZ','now'))`).bind(hash, i.order_id, NOTICE_ALLOWANCE_SQL, GRACE_SQL).run();
    await db.prepare(`UPDATE rmb_intents SET notice_hash=coalesce(notice_hash,?) WHERE order_id=? AND state NOT IN ('confirmed','manual_review')`).bind(hash, i.order_id).run();
    const current = await db.prepare("SELECT * FROM rmb_intents WHERE order_id=?").bind(i.order_id).first();
    if (!["confirmed", "manual_review"].includes(current.state)) {
      if (current.query_hash) await settle(db, i.order_id);
      else {
        let evidence;
        try {
          evidence = await queryEvidence(current, env, fetcher);
        } catch {
          evidence = { state: "ERROR", hash: null };
        }
        await recordQuery(db, current, evidence);
      }
    }
    const settled = await db.prepare("SELECT state FROM rmb_intents WHERE order_id=?").bind(i.order_id).first();
    if (!settled || !["confirmed", "manual_review"].includes(settled.state)) reject4("payment_pending");
  }
  return { ok: true, order_id: i.order_id };
}
__name(rmbNotice, "rmbNotice");

// src/tron.ts
import { createHash as createHash2 } from "node:crypto";
var USDT_CONTRACT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
var alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
var TRANSFER = "ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
function tronHex(address) {
  if (typeof address !== "string" || !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) return null;
  let n = 0n;
  for (const c of address) n = n * 58n + BigInt(alphabet.indexOf(c));
  const b = Buffer.from(n.toString(16).padStart(50, "0"), "hex");
  if (b.length !== 25 || b[0] !== 65) return null;
  const checksum = createHash2("sha256").update(createHash2("sha256").update(b.subarray(0, 21)).digest()).digest();
  return checksum.subarray(0, 4).equals(b.subarray(21)) ? b.subarray(1, 21).toString("hex") : null;
}
__name(tronHex, "tronHex");
function rateUnits(rate) {
  if (typeof rate !== "string" || !/^(0|[1-9]\d{0,5})(\.\d{1,6})?$/.test(rate)) return null;
  const [whole, fraction = ""] = rate.split(".");
  const units = BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, "0"));
  return units >= 10000n ? units : null;
}
__name(rateUnits, "rateUnits");
function trc20Address(env) {
  return tronHex(env.TRC20_ADDRESS) ? env.TRC20_ADDRESS : null;
}
__name(trc20Address, "trc20Address");
function trc20Status(env) {
  const address = trc20Address(env);
  return { configured: address !== null, address: address ?? "" };
}
__name(trc20Status, "trc20Status");
function ready(data, address, rate) {
  return !!tronHex(address) && !!rateUnits(rate) && data.trc20_contract === USDT_CONTRACT && data.trc20_token_symbol === "USDT" && data.trc20_decimals === 6 && Number.isInteger(data.trc20_suffix_digits) && Number(data.trc20_suffix_digits) >= 3 && Number(data.trc20_suffix_digits) <= 6 && Number.isInteger(data.trc20_confirmations) && Number(data.trc20_confirmations) >= 1 && Number(data.trc20_confirmations) <= 1e4;
}
__name(ready, "ready");
function amountPlan(totalMinor, rate, digits) {
  const units = rateUnits(rate);
  if (!units || !Number.isSafeInteger(totalMinor) || totalMinor <= 0 || !Number.isInteger(digits) || digits < 3 || digits > 6) throw new Error("invalid_payment_settings");
  const step = 10n ** BigInt(6 - digits), denominator = units * step;
  const base = (BigInt(totalMinor) * 10000000000n + denominator - 1n) / denominator * step;
  if (base + 10000n > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("payment_amount_limit");
  return { base: Number(base), step: Number(step), slots: Number(10000n / step) };
}
__name(amountPlan, "amountPlan");
function decimalAmount(micros, digits) {
  const n = BigInt(micros);
  return `${n / 1000000n}.${(n % 1000000n).toString().padStart(6, "0").slice(0, digits)}`;
}
__name(decimalAmount, "decimalAmount");
function object(raw) {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}
__name(object, "object");
async function rpc(path, body, fetcher) {
  const response2 = await fetcher("https://api.trongrid.io/" + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), redirect: "manual", signal: AbortSignal.timeout(6e3) });
  if (!response2.ok || !response2.body) throw new Error("chain_unavailable");
  const reader = response2.body.getReader(), chunks = [];
  let size = 0;
  try {
    for (; ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 2 * 1024 * 1024) {
        await reader.cancel();
        throw new Error("chain_unavailable");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.length;
  }
  const result = object(JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes)));
  if (result.Error || result.error) throw new Error("chain_unavailable");
  return result;
}
__name(rpc, "rpc");
async function verifyTransaction(quote, txID, reject4, fetcher = fetch, onWrongAmount) {
  let info, transaction, head;
  try {
    [info, transaction, head] = await Promise.all([
      rpc("walletsolidity/gettransactioninfobyid", { value: txID }, fetcher),
      rpc("walletsolidity/gettransactionbyid", { value: txID }, fetcher),
      rpc("wallet/getnowblock", {}, fetcher)
    ]);
  } catch {
    reject4("chain_unavailable");
  }
  if (!info.id || !transaction.txID) reject4("payment_pending");
  if (info.id !== txID || transaction.txID !== txID || object(info.receipt).result !== "SUCCESS" || !Array.isArray(transaction.ret) || transaction.ret.length !== 1 || object(transaction.ret[0]).contractRet !== "SUCCESS") reject4("payment_failed");
  const height = object(object(head.block_header).raw_data).number, block = info.blockNumber, timestamp = info.blockTimeStamp;
  if (!Number.isSafeInteger(height) || !Number.isSafeInteger(block) || !Number.isSafeInteger(timestamp) || Number(block) < 0 || Number(timestamp) <= 0 || Number(timestamp) > Date.now() + 6e4 || Number(height) < Number(block)) reject4("chain_unavailable");
  const confirmations = Number(height) - Number(block) + 1;
  if (confirmations < quote.confirmations) reject4("payment_pending");
  if (Number(timestamp) < Date.parse(quote.created_at)) reject4("payment_before_quote");
  const address = tronHex(quote.address), contract = tronHex(quote.contract);
  if (!address || !contract) reject4("invalid_payment_settings");
  if (!Array.isArray(info.log) || info.log.length > 1024) reject4("payment_mismatch");
  const matches = info.log.map((raw, index) => ({ log: object(raw), index })).filter(({ log }) => typeof log.address === "string" && log.address.toLowerCase() === contract && Array.isArray(log.topics) && log.topics.length === 3 && log.topics[0] === TRANSFER && typeof log.topics[1] === "string" && /^0{24}[0-9a-f]{40}$/.test(log.topics[1]) && log.topics[2] === "0".repeat(24) + address && typeof log.data === "string" && /^[0-9a-fA-F]{64}$/.test(log.data) && BigInt("0x" + log.data) === BigInt(quote.amount_micros));
  if (matches.length !== 1) {
    const toUs = info.log.map(object).filter((log) => typeof log.address === "string" && log.address.toLowerCase() === contract && Array.isArray(log.topics) && log.topics.length === 3 && log.topics[0] === TRANSFER && log.topics[2] === "0".repeat(24) + address && typeof log.data === "string" && /^[0-9a-fA-F]{64}$/.test(log.data)).map((log) => BigInt("0x" + log.data));
    if (matches.length === 0 && toUs.length > 0 && onWrongAmount) await onWrongAmount(toUs);
    reject4("payment_mismatch");
  }
  return { tx_id: txID, block: Number(block), timestamp: Number(timestamp), log_index: matches[0].index, confirmations, evidence_hash: createHash2("sha256").update(JSON.stringify({ info, transaction, head })).digest("hex") };
}
__name(verifyTransaction, "verifyTransaction");

// src/reconcile.ts
var DAILY_CRON = "41 1 * * *";
var WINDOW_MS = 26 * 36e5;
var SETTLE_MS = 10 * 6e4;
var PAGE = 200;
var MAX_PAGES = 10;
var MAX_RECHECKS = 50;
var MAX_RMB = 200;
var RMB_PARALLEL = 5;
var reject = /* @__PURE__ */ __name((code = "invalid_request") => {
  throw new Error(code);
}, "reject");
async function chainTransfers(address, start, end, fetcher) {
  const transfers = /* @__PURE__ */ new Map();
  let fingerprint = "";
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = `https://api.trongrid.io/v1/accounts/${address}/transactions/trc20?only_to=true&only_confirmed=true&limit=${PAGE}&contract_address=${USDT_CONTRACT}&min_timestamp=${start}&max_timestamp=${end}` + (fingerprint ? `&fingerprint=${encodeURIComponent(fingerprint)}` : "");
    let body;
    try {
      const response2 = await fetcher(url, { redirect: "manual", signal: AbortSignal.timeout(8e3), headers: { accept: "application/json" } });
      const text2 = await response2.text();
      body = response2.ok && text2.length <= 2e6 ? JSON.parse(text2) : null;
    } catch {
      return "unavailable";
    }
    if (!body || !Array.isArray(body.data)) return "unavailable";
    for (const raw of body.data.slice(0, PAGE)) {
      const tx = typeof raw?.transaction_id === "string" ? raw.transaction_id.toLowerCase() : "";
      if (!/^[0-9a-f]{64}$/.test(tx) || raw.type !== "Transfer" || raw.to !== address || raw.token_info?.address !== USDT_CONTRACT || typeof raw.value !== "string" || !/^[1-9][0-9]{0,30}$/.test(raw.value)) continue;
      transfers.set(tx, (transfers.get(tx) ?? 0n) + BigInt(raw.value));
    }
    const next = body.meta?.fingerprint;
    if (body.data.length < PAGE || typeof next !== "string" || !next) return transfers;
    if (next.length > 512) return "unavailable";
    fingerprint = next;
  }
  return "too_many";
}
__name(chainTransfers, "chainTransfers");
async function reconcileUsdt(db, address, start, end, fetcher, out) {
  const chain = await chainTransfers(address, start, end, fetcher);
  if (typeof chain === "string") {
    out.incomplete.push(chain === "too_many" ? "too_many" : "chain_unavailable");
    return;
  }
  const receipts = (await db.prepare(`SELECT r.tx_id,r.status,q.* FROM payment_receipts r JOIN payment_quotes q ON q.order_id=r.order_id
    WHERE q.address=? AND r.block_timestamp BETWEEN ? AND ?`).bind(address, start, end).all()).results;
  out.usdt_transfers = chain.size;
  out.usdt_receipts = receipts.length;
  const recorded = new Set(receipts.map((r) => r.tx_id));
  const unrecorded = [...chain].filter(([tx]) => !recorded.has(tx));
  if (unrecorded.length) {
    out.unrecorded.push({
      channel: "trc20",
      entries: unrecorded.length,
      amount: decimalAmount(unrecorded.reduce((sum, [, value]) => sum + value, 0n).toString(), 6),
      sample: unrecorded.slice(0, 3).map(([tx]) => tx)
    });
  }
  const doubtful = receipts.filter((r) => r.status === "confirmed" && chain.get(r.tx_id) !== BigInt(r.amount_micros));
  const missing = [];
  for (const receipt2 of doubtful.slice(0, MAX_RECHECKS)) {
    try {
      await verifyTransaction(receipt2, receipt2.tx_id, reject, fetcher);
    } catch (error) {
      if (error.message === "chain_unavailable") out.incomplete.push("chain_unavailable");
      else missing.push(receipt2.tx_id);
    }
  }
  if (doubtful.length > MAX_RECHECKS) out.incomplete.push("too_many");
  if (missing.length) out.missing.push({ channel: "trc20", entries: missing.length, sample: missing.slice(0, 3) });
}
__name(reconcileUsdt, "reconcileUsdt");
async function reconcileRmb(db, env, start, end, fetcher, out) {
  const intents = (await db.prepare(`SELECT * FROM rmb_intents WHERE state IN ('issued','uncertain','confirmed') AND created_at BETWEEN ? AND ?
    ORDER BY created_at LIMIT ?`).bind(new Date(start).toISOString(), new Date(end).toISOString(), MAX_RMB + 1).all()).results;
  if (intents.length > MAX_RMB) out.incomplete.push("too_many");
  const checked = intents.slice(0, MAX_RMB);
  const states = [];
  for (let i = 0; i < checked.length; i += RMB_PARALLEL) {
    states.push(...await Promise.all(checked.slice(i, i + RMB_PARALLEL).map((intent) => rmbPlatformState(intent, env, fetcher))));
  }
  out.rmb_checked = checked.length;
  const unrecorded = [], missing = [];
  checked.forEach((intent, index) => {
    const state = states[index];
    if (state === "ERROR") out.incomplete.push("platform_unavailable");
    else if (intent.state === "confirmed" && state !== "SUCCESS") missing.push(intent.order_id);
    else if (intent.state !== "confirmed" && state === "SUCCESS") unrecorded.push(intent.order_id);
  });
  if (unrecorded.length) out.unrecorded.push({ channel: "rmb", entries: unrecorded.length, sample: unrecorded.slice(0, 3) });
  if (missing.length) out.missing.push({ channel: "rmb", entries: missing.length, sample: missing.slice(0, 3) });
}
__name(reconcileRmb, "reconcileRmb");
async function reconcile(db, env, fetcher = fetch, nowMs = Date.now()) {
  const end = nowMs - SETTLE_MS, start = end - WINDOW_MS;
  const out = { usdt_transfers: 0, usdt_receipts: 0, rmb_checked: 0, unrecorded: [], missing: [], incomplete: [] };
  const address = trc20Address(env);
  if (address) await reconcileUsdt(db, address, start, end, fetcher, out);
  if (rmbConfig(env)) await reconcileRmb(db, env, start, end, fetcher, out);
  out.incomplete = [...new Set(out.incomplete)];
  const statements = [
    db.prepare("INSERT INTO audit_events(kind,severity,detail) VALUES('reconcile.daily','info',?)").bind(JSON.stringify({
      usdt_transfers: out.usdt_transfers,
      usdt_receipts: out.usdt_receipts,
      rmb_checked: out.rmb_checked,
      unrecorded: out.unrecorded.reduce((n, f) => n + f.entries, 0),
      missing: out.missing.reduce((n, f) => n + f.entries, 0)
    })),
    ...out.incomplete.map((reason) => db.prepare("INSERT INTO audit_events(kind,severity,detail) VALUES('reconcile.incomplete','warning',?)").bind(JSON.stringify({ reason }))),
    ...out.unrecorded.map((f) => db.prepare("INSERT INTO audit_events(kind,severity,detail) VALUES('reconcile.unrecorded','warning',?)").bind(JSON.stringify({ channel: f.channel, entries: f.entries, ...f.amount ? { amount: f.amount } : {}, sample: f.sample.join(" ") }))),
    // A payment the chain or the platform does not back stops that channel at once.
    ...out.missing.flatMap((f) => [
      db.prepare("INSERT INTO audit_events(kind,severity,detail) VALUES('reconcile.missing','critical',?)").bind(JSON.stringify({ channel: f.channel, entries: f.entries, sample: f.sample.join(" ") })),
      db.prepare("UPDATE payment_breakers SET tripped_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),reason='reconciliation' WHERE channel=? AND tripped_at IS NULL").bind(f.channel)
    ])
  ];
  await db.batch(statements);
  return out;
}
__name(reconcile, "reconcile");

// src/rates.ts
var HOUR_MS = 36e5;
var STALE_HOURS = 24;
var RATE_MIN = 5;
var RATE_MAX = 10;
var MANUAL_TOLERANCE = 0.05;
var DRIFT_ALERT_HOURS = 6;
var RATE_SOURCES = {
  coinbase: "https://api.coinbase.com/v2/prices/USDT-CNY/spot",
  ecb: "https://api.frankfurter.dev/v1/latest?base=USD&symbols=CNY"
};
async function read(url, pick, fetcher) {
  try {
    const response2 = await fetcher(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(8e3),
      headers: { accept: "application/json", "user-agent": "demo-shop/1.0 (+https://shop.example.com)" }
    });
    const text2 = await response2.text();
    if (!response2.ok || text2.length > 2e5) return null;
    const value = Number(pick(JSON.parse(text2)));
    return Number.isFinite(value) && value >= RATE_MIN && value <= RATE_MAX ? value : null;
  } catch {
    return null;
  }
}
__name(read, "read");
function fixed4(value) {
  return (Math.floor(value * 1e4) / 1e4).toFixed(4);
}
__name(fixed4, "fixed4");
async function refreshRate(db, fetcher = fetch, nowMs = Date.now()) {
  const row = await db.prepare("SELECT rate,fetched_at,attempted_at FROM exchange_rates WHERE id=1").first();
  if (row && nowMs - Date.parse(row.attempted_at) < 55 * 6e4) return "skipped";
  const now = new Date(nowMs).toISOString();
  const [coinbase, ecb] = await Promise.all([
    read(RATE_SOURCES.coinbase, (body) => body?.data?.base === "USDT" && body?.data?.currency === "CNY" ? body.data.amount : null, fetcher),
    read(RATE_SOURCES.ecb, (body) => body?.base === "USD" ? body?.rates?.CNY : null, fetcher)
  ]);
  const previous = row?.rate ?? null;
  let reason = "";
  let candidate = "";
  if (coinbase === null || ecb === null) reason = "source_unavailable";
  else if (Math.abs(coinbase - ecb) / Math.min(coinbase, ecb) > 0.01) reason = "sources_disagree";
  else {
    candidate = fixed4(Math.min(coinbase, ecb));
    if (previous && Math.abs(Number(candidate) - Number(previous)) / Number(previous) > 0.03) reason = "moved_too_much";
  }
  const sources = JSON.stringify({ coinbase, ecb });
  if (reason || !rateUnits(candidate)) {
    await db.batch([
      db.prepare(`INSERT INTO exchange_rates(id,rate,sources,fetched_at,attempted_at) VALUES(1,NULL,'{}',NULL,?)
        ON CONFLICT(id) DO UPDATE SET attempted_at=excluded.attempted_at`).bind(now),
      db.prepare("INSERT INTO audit_events(kind,severity,detail) VALUES('rate.rejected','warning',?)").bind(JSON.stringify({ reason: reason || "invalid_rate", coinbase, ecb, previous }))
    ]);
    return "rejected";
  }
  await db.batch([
    db.prepare(`INSERT INTO exchange_rates(id,rate,sources,fetched_at,attempted_at) VALUES(1,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET rate=excluded.rate,sources=excluded.sources,fetched_at=excluded.fetched_at,attempted_at=excluded.attempted_at`).bind(candidate, sources, now, now),
    ...candidate !== previous ? [db.prepare("INSERT INTO audit_events(kind,severity,detail) VALUES('rate.updated','info',?)").bind(JSON.stringify({ rate: candidate, previous, coinbase, ecb }))] : []
  ]);
  await driftAlert(db, candidate);
  return candidate !== previous ? "updated" : "unchanged";
}
__name(refreshRate, "refreshRate");
async function driftAlert(db, market) {
  const row = await db.prepare("SELECT json_extract(data,'$.trc20_rate_mode') AS mode,json_extract(data,'$.trc20_enabled') AS enabled,json_extract(data,'$.trc20_cny_per_usdt') AS rate FROM payment_settings WHERE id=1").first();
  if (row?.mode !== "manual" || row.enabled !== 1 || !rateUnits(row.rate) || Math.abs(Number(row.rate) / Number(market) - 1) <= MANUAL_TOLERANCE) return;
  await db.prepare(`INSERT INTO audit_events(kind,severity,detail) SELECT 'rate.manual_drift','warning',?
    WHERE NOT EXISTS(SELECT 1 FROM audit_events WHERE kind='rate.manual_drift' AND created_at>strftime('%Y-%m-%dT%H:%M:%fZ','now',?))`).bind(JSON.stringify({ rate: row.rate, market }), `-${DRIFT_ALERT_HOURS} hours`).run();
}
__name(driftAlert, "driftAlert");
async function autoRate(db, nowMs = Date.now()) {
  const row = await db.prepare("SELECT rate,fetched_at FROM exchange_rates WHERE id=1").first();
  const fresh = !!row?.rate && !!row.fetched_at && nowMs - Date.parse(row.fetched_at) < STALE_HOURS * HOUR_MS;
  return { auto_rate: row?.rate ?? null, fetched_at: row?.fetched_at ?? null, fresh };
}
__name(autoRate, "autoRate");
function manualRateAllowed(value, market) {
  if (!rateUnits(value)) return false;
  const rate = Number(value);
  if (rate < RATE_MIN || rate > RATE_MAX) return false;
  return !market.fresh || !market.auto_rate || Math.abs(rate / Number(market.auto_rate) - 1) <= MANUAL_TOLERANCE + 1e-9;
}
__name(manualRateAllowed, "manualRateAllowed");
async function effectiveRate(db, data, nowMs = Date.now()) {
  if (data.trc20_rate_mode === "manual") return rateUnits(data.trc20_cny_per_usdt) && Number(data.trc20_cny_per_usdt) >= RATE_MIN && Number(data.trc20_cny_per_usdt) <= RATE_MAX ? data.trc20_cny_per_usdt : null;
  const status = await autoRate(db, nowMs);
  return status.fresh ? status.auto_rate : null;
}
__name(effectiveRate, "effectiveRate");

// src/payment-settings.ts
var defaults = {
  rmb_enabled: false,
  // "auto" follows the market (cloudflare/src/rates.ts); "manual" locks
  // trc20_cny_per_usdt (user decision 2026-10-15).
  trc20_enabled: false,
  trc20_rate_mode: "auto",
  trc20_cny_per_usdt: "",
  rmb_provider: "alipay",
  alipay_account: "",
  alipay_payee: "",
  alipay_qr_url: "",
  trc20_suffix_digits: 4,
  rmb_gateway_url: "",
  rmb_merchant_id: "",
  rmb_channel_code: "",
  trc20_token_symbol: "USDT",
  trc20_contract: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",
  trc20_decimals: 6,
  trc20_confirmations: null,
  notes: ""
};
function known(stored) {
  return Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, Object.hasOwn(stored, key) ? stored[key] : value]));
}
__name(known, "known");
function unpack(row) {
  return row ? { ...row, data: known(JSON.parse(row.data)) } : { data: defaults, secret_ciphertext: "", version: 0, updated_at: null };
}
__name(unpack, "unpack");
async function paymentSettings(db, operation2, raw, reject4, env = {}) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) reject4();
  const body = raw;
  if (operation2 === "payment_settings_get") {
    if (Object.keys(body).length) reject4();
    return { ...unpack(await db.prepare("SELECT data,secret_ciphertext,version,updated_at FROM payment_settings WHERE id=1").first()), rmb_env: rmbStatus(env), trc20_env: trc20Status(env), trc20_rate: await autoRate(db) };
  }
  if (Object.keys(body).sort().join(",") !== "data,secret_ciphertext,version") reject4();
  if (!Number.isSafeInteger(body.version) || Number(body.version) < 0 || Number(body.version) >= Number.MAX_SAFE_INTEGER) reject4();
  const data = body.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) reject4();
  const fields = data;
  if (typeof fields.rmb_enabled !== "boolean") reject4("invalid_payment_settings");
  if (fields.rmb_enabled && !rmbConfig(env)) reject4("invalid_payment_settings");
  if (fields.trc20_rate_mode === "manual" && typeof fields.trc20_cny_per_usdt === "string" && fields.trc20_cny_per_usdt !== "" && !manualRateAllowed(fields.trc20_cny_per_usdt, await autoRate(db))) reject4("rate_out_of_range");
  if (typeof fields.trc20_enabled !== "boolean" || typeof fields.trc20_cny_per_usdt !== "string" || fields.trc20_cny_per_usdt !== "" && !rateUnits(fields.trc20_cny_per_usdt) || fields.trc20_rate_mode !== "auto" && fields.trc20_rate_mode !== "manual" || fields.trc20_enabled && !ready(fields, trc20Address(env), await effectiveRate(db, fields))) reject4("invalid_payment_settings");
  if (Object.keys(fields).sort().join(",") !== Object.keys(defaults).sort().join(",")) reject4();
  for (const [key, limit] of Object.entries({ alipay_account: 120, alipay_payee: 120, alipay_qr_url: 1e3, rmb_provider: 120, rmb_gateway_url: 500, rmb_merchant_id: 120, rmb_channel_code: 64, trc20_token_symbol: 16, trc20_contract: 34, notes: 2e3 })) {
    const value = fields[key];
    if (typeof value !== "string" || [...value].length > limit || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\p{Cs}]/u.test(value)) reject4();
  }
  for (const [key, min, max] of [["trc20_decimals", 0, 18], ["trc20_confirmations", 1, 1e4]]) {
    const value = fields[key];
    if (value !== null && (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max)) reject4();
  }
  if (fields.rmb_provider !== "alipay" || fields.trc20_token_symbol !== "USDT" || fields.trc20_contract !== defaults.trc20_contract || fields.trc20_decimals !== 6 || !Number.isInteger(fields.trc20_suffix_digits) || Number(fields.trc20_suffix_digits) < 3 || Number(fields.trc20_suffix_digits) > 6) reject4();
  const secret = body.secret_ciphertext;
  if (secret !== null && (typeof secret !== "string" || secret !== "" && !/^v1:[A-Za-z0-9_-]{38,1500}$/.test(secret))) reject4();
  const stored = await db.prepare("INSERT INTO payment_settings(id,data,secret_ciphertext,version) SELECT 1,?,COALESCE(?,''),1 WHERE ?=0 OR EXISTS(SELECT 1 FROM payment_settings WHERE id=1) ON CONFLICT(id) DO UPDATE SET data=excluded.data,secret_ciphertext=COALESCE(?,payment_settings.secret_ciphertext),version=payment_settings.version+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE payment_settings.version=? RETURNING data,secret_ciphertext,version,updated_at").bind(JSON.stringify(data), secret, body.version, secret, body.version).first();
  if (!stored) reject4("version_conflict");
  return { ...unpack(stored), rmb_env: rmbStatus(env), trc20_env: trc20Status(env), trc20_rate: await autoRate(db) };
}
__name(paymentSettings, "paymentSettings");

// src/payment-engine.ts
var receiptColumns = "tx_id,order_id,status,block_number,block_timestamp,log_index,confirmations,checked_at";
var UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
var AMOUNT_HOLD_AFTER_EXPIRY = "-72 hours";
function input(raw, keys, reject4) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) reject4();
  const b = raw;
  if (Object.keys(b).sort().join(",") !== keys.sort().join(",")) reject4();
  return b;
}
__name(input, "input");
async function orderFor(db, b, reject4) {
  if (typeof b.id !== "string" || !UUID.test(b.id) || b.buyer !== null && (typeof b.buyer !== "string" || !/^\d{1,19}$/.test(b.buyer))) reject4();
  const order = await db.prepare("SELECT id,buyer_id,payment_channel,currency,total_minor,status,expires_at FROM orders WHERE id=?").bind(b.id).first();
  if (!order || b.buyer !== null && b.buyer !== order.buyer_id) reject4("not_found");
  return order;
}
__name(orderFor, "orderFor");
async function receipt(db, id) {
  return db.prepare(`SELECT ${receiptColumns} FROM payment_receipts WHERE order_id=?`).bind(id).first();
}
__name(receipt, "receipt");
async function paused(db) {
  return (await db.prepare("SELECT paused FROM payment_controls WHERE id=1").first())?.paused !== 0;
}
__name(paused, "paused");
async function breakers(db) {
  return (await db.prepare("SELECT channel,tripped_at,reason FROM payment_breakers ORDER BY channel").all()).results;
}
__name(breakers, "breakers");
var tripped = /* @__PURE__ */ __name((rows, channel) => rows.some((row) => row.channel === channel && row.tripped_at !== null), "tripped");
async function controls(db, reject4) {
  const row = await db.prepare("SELECT paused,changed_at FROM payment_controls WHERE id=1").first();
  if (!row) reject4("database_unavailable");
  return { paused: row.paused === 1, changed_at: row.changed_at, breakers: await breakers(db) };
}
__name(controls, "controls");
async function slotAlert(db, address, plan, digits, failed) {
  const used = (await db.prepare("SELECT count(*) AS n FROM payment_quotes WHERE address=? AND released_at IS NULL AND CAST(amount_micros AS INTEGER) BETWEEN ? AND ? AND (CAST(amount_micros AS INTEGER)-?)%?=0").bind(address, plan.base, plan.base + (plan.slots - 1) * plan.step, plan.base, plan.step).first())?.n ?? 0;
  const kind = failed && used >= plan.slots ? "quote.slots_exhausted" : used * 5 >= plan.slots * 4 ? "quote.slots_low" : null;
  if (!kind) return;
  const amount = decimalAmount(String(plan.base), digits);
  await db.prepare("INSERT INTO audit_events(kind,severity,detail) SELECT ?,'warning',? WHERE NOT EXISTS(SELECT 1 FROM audit_events WHERE kind=? AND json_extract(detail,'$.amount')=? AND created_at>strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour'))").bind(kind, JSON.stringify({ channel: "trc20", amount, used, slots: plan.slots }), kind, amount).run();
}
__name(slotAlert, "slotAlert");
async function paymentOperation(db, op, raw, reject4, fetcher = fetch, env = {}) {
  if (op === "payment_controls_get" || op === "payment_controls_set" || op === "payment_breaker_reset") {
    if (op === "payment_controls_get") input(raw, [], reject4);
    else if (op === "payment_controls_set") {
      const b2 = input(raw, ["paused"], reject4);
      if (typeof b2.paused !== "boolean") reject4();
      await db.prepare("UPDATE payment_controls SET paused=?,changed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=1").bind(b2.paused ? 1 : 0).run();
    } else {
      const b2 = input(raw, ["channel"], reject4);
      if (b2.channel !== "rmb" && b2.channel !== "trc20") reject4();
      await db.prepare("UPDATE payment_breakers SET tripped_at=NULL,reason=NULL,reset_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE channel=? AND tripped_at IS NOT NULL").bind(b2.channel).run();
    }
    return controls(db, reject4);
  }
  if (op === "payment_readiness") {
    input(raw, [], reject4);
    const row = await db.prepare("SELECT data FROM payment_settings WHERE id=1").first();
    const data = { ...defaults, ...row ? JSON.parse(row.data) : {} };
    const stopped = await paused(db), rows = await breakers(db), address = trc20Address(env), rate = await effectiveRate(db, data);
    const rmbEnabled = !stopped && !tripped(rows, "rmb") && data.rmb_enabled === true && rmbConfig(env) !== null, trcEnabled = !stopped && !tripped(rows, "trc20") && data.trc20_enabled === true && ready(data, address, rate);
    const halted = stopped || !rmbEnabled && !trcEnabled && (tripped(rows, "rmb") && data.rmb_enabled === true || tripped(rows, "trc20") && data.trc20_enabled === true);
    return { rmb_enabled: rmbEnabled, ready: ready(data, address, rate), enabled: trcEnabled, paused: stopped, payment_mode: halted ? "paused" : rmbEnabled || trcEnabled ? "enabled" : "unconfigured" };
  }
  if (op === "rmb_pending") {
    input(raw, [], reject4);
    const rows = await db.prepare("SELECT order_id FROM rmb_intents WHERE notice_hash IS NOT NULL AND query_hash IS NULL AND state NOT IN ('confirmed','manual_review') AND (last_check_at IS NULL OR last_check_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now','-60 seconds')) ORDER BY created_at LIMIT 5").all();
    return { orders: rows.results.map((row) => row.order_id) };
  }
  if (op === "payment_list") {
    input(raw, [], reject4);
    return { rmb_payments: (await db.prepare("SELECT i.order_id,i.provider_order_id,i.amount_minor,i.state,i.provider_state,i.expires_at,i.checked_at,o.product_name,o.status AS order_status FROM rmb_intents i JOIN orders o ON o.id=i.order_id ORDER BY i.created_at DESC LIMIT 100").all()).results, payments: (await db.prepare(`SELECT q.*,o.status AS order_status,o.product_name,o.total_minor,o.currency,r.tx_id,r.status AS receipt_status,r.checked_at,r.confirmations AS observed_confirmations FROM payment_quotes q JOIN orders o ON o.id=q.order_id LEFT JOIN payment_receipts r ON r.order_id=q.order_id ORDER BY q.created_at DESC,q.order_id DESC LIMIT 100`).all()).results };
  }
  const b = input(raw, op === "payment_check" ? ["id", "buyer", "tx_id"] : ["id", "buyer"], reject4), order = await orderFor(db, b, reject4);
  if (op === "payment_quote" && (await paused(db) || tripped(await breakers(db), order.payment_channel))) reject4("payments_paused");
  if (order.payment_channel === "rmb") {
    if (op === "payment_quote" && b.buyer === null) reject4();
    return rmbPayment(db, op, order, reject4, env, fetcher);
  }
  let quote = await db.prepare("SELECT * FROM payment_quotes WHERE order_id=?").bind(order.id).first();
  if (op === "payment_quote") {
    if (b.buyer === null) reject4();
    if (quote) {
      const paid = await receipt(db, order.id);
      if (!paid && (order.status !== "awaiting_payment" || Date.parse(quote.expires_at) <= Date.now())) reject4(order.status === "awaiting_payment" && inGrace(order.expires_at) ? "payment_grace" : "payment_expired");
      return { quote, receipt: paid, order_status: order.status };
    }
    if (order.payment_channel !== "trc20" || order.currency !== "CNY") reject4("payment_currency");
    if (order.status !== "awaiting_payment" || Date.parse(order.expires_at) <= Date.now()) reject4("payment_expired");
    const row = await db.prepare("SELECT data,version FROM payment_settings WHERE id=1").first();
    const data = { ...defaults, ...row ? JSON.parse(row.data) : {} };
    const address = trc20Address(env);
    const rate = await effectiveRate(db, data);
    if (!row || data.trc20_enabled !== true || !address || !rate || !ready(data, address, rate)) reject4("payment_unconfigured");
    let plan;
    try {
      plan = amountPlan(order.total_minor, rate, data.trc20_suffix_digits);
    } catch {
      reject4("payment_amount_limit");
    }
    const sql = `WITH RECURSIVE slots(n) AS (SELECT 0 UNION ALL SELECT n+1 FROM slots WHERE n+1<CAST(? AS INTEGER)), candidate AS (SELECT CAST(? AS INTEGER)+n*CAST(? AS INTEGER) AS amount FROM slots WHERE NOT EXISTS(SELECT 1 FROM payment_quotes WHERE address=? AND amount_micros=CAST(CAST(? AS INTEGER)+n*CAST(? AS INTEGER) AS TEXT) AND released_at IS NULL) LIMIT 1)
   INSERT INTO payment_quotes(order_id,address,contract,amount_micros,amount,rate,digits,confirmations,settings_version,expires_at)
   SELECT ?,?,?,CAST(amount AS TEXT),'',?,?,?,?,? FROM candidate
   WHERE EXISTS(SELECT 1 FROM payment_settings WHERE id=1 AND version=? AND json_extract(data,'$.trc20_enabled')=1)
   AND EXISTS(SELECT 1 FROM orders WHERE id=? AND status='awaiting_payment' AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
   ON CONFLICT DO NOTHING RETURNING *`;
    const formatted = sql.replace("CAST(amount AS TEXT),'',", `CAST(amount AS TEXT),CAST(amount/1000000 AS TEXT)||'.'||substr(printf('%06d',amount%1000000),1,${Number(data.trc20_suffix_digits)}),`);
    await db.batch([
      db.prepare(`UPDATE payment_quotes SET released_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE order_id IN (SELECT order_id FROM payment_quotes WHERE address=? AND released_at IS NULL AND expires_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now',?) LIMIT 500)`).bind(address, AMOUNT_HOLD_AFTER_EXPIRY),
      db.prepare(formatted).bind(plan.slots, plan.base, plan.step, address, plan.base, plan.step, order.id, address, data.trc20_contract, rate, data.trc20_suffix_digits, data.trc20_confirmations, row.version, order.expires_at, row.version, order.id)
    ]);
    quote = await db.prepare("SELECT * FROM payment_quotes WHERE order_id=?").bind(order.id).first();
    await slotAlert(db, address, plan, data.trc20_suffix_digits, !quote);
    if (!quote) reject4("payment_allocation_conflict");
    if (quote.amount !== decimalAmount(quote.amount_micros, quote.digits)) reject4("database_unavailable");
    return { quote, receipt: null, order_status: order.status };
  }
  if (op !== "payment_check") reject4("not_found");
  if (!quote) reject4("payment_unconfigured");
  if (typeof b.tx_id !== "string" || !/^[0-9a-fA-F]{64}$/.test(b.tx_id)) reject4("invalid_transaction");
  const txID = b.tx_id.toLowerCase();
  const prior = await receipt(db, order.id);
  if (prior) {
    if (prior.tx_id !== txID) reject4("payment_already_recorded");
    return { quote, receipt: prior, order_status: order.status };
  }
  if (quote.released_at) reject4("payment_expired");
  const gate = await db.prepare("UPDATE payment_quotes SET last_check_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE order_id=? AND (last_check_at IS NULL OR last_check_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now','-15 seconds')) RETURNING order_id").bind(order.id).first();
  if (!gate) reject4("payment_check_rate");
  const evidence = await verifyTransaction(quote, txID, reject4, fetcher, (received) => db.prepare(`INSERT INTO audit_events(kind,severity,subject,detail)
  SELECT 'payment.mismatch','warning',?,? WHERE NOT EXISTS(SELECT 1 FROM audit_events WHERE kind='payment.mismatch' AND subject=? AND json_extract(detail,'$.tx')=?)`).bind(order.id, JSON.stringify({ channel: "trc20", tx: txID, expected: quote.amount, received: received.slice(0, 5).map((micros) => decimalAmount(micros.toString(), 6)).join("+") }), order.id, txID).run());
  await db.prepare(`INSERT INTO payment_receipts(tx_id,order_id,status,block_number,block_timestamp,log_index,confirmations,evidence_hash)
 SELECT ?,q.order_id,CASE WHEN o.status='awaiting_payment' AND strftime('%Y-%m-%dT%H:%M:%fZ',o.expires_at,?)>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND ?<CAST(unixepoch(q.expires_at,'subsec')*1000 AS INTEGER) THEN 'confirmed' ELSE 'manual_review' END,?,?,?,?,?
 FROM payment_quotes q JOIN orders o ON o.id=q.order_id WHERE q.order_id=? ON CONFLICT DO NOTHING`).bind(txID, GRACE_SQL, evidence.timestamp, evidence.block, evidence.timestamp, evidence.log_index, evidence.confirmations, evidence.evidence_hash, order.id).run();
  const saved = await receipt(db, order.id);
  if (!saved || saved.tx_id !== txID) reject4("payment_transaction_used");
  const latest = await db.prepare("SELECT status FROM orders WHERE id=?").bind(order.id).first();
  return { quote, receipt: saved, order_status: latest?.status };
}
__name(paymentOperation, "paymentOperation");

// src/watch.ts
var LIST_LIMIT = 200;
var reject2 = /* @__PURE__ */ __name((code = "invalid_request") => {
  throw new Error(code);
}, "reject");
async function watchTransfers(db, env, fetcher = fetch) {
  const address = trc20Address(env);
  if (!address) return [];
  const waiting = (await db.prepare(`SELECT q.order_id,q.amount_micros,q.created_at FROM payment_quotes q
    LEFT JOIN payment_receipts r ON r.order_id=q.order_id
    WHERE q.address=? AND q.released_at IS NULL AND r.order_id IS NULL AND q.created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-72 hours')
    ORDER BY q.created_at LIMIT 500`).bind(address).all()).results;
  if (!waiting.length) return [];
  const url = `https://api.trongrid.io/v1/accounts/${address}/transactions/trc20?only_to=true&only_confirmed=true&limit=${LIST_LIMIT}&contract_address=${USDT_CONTRACT}&min_timestamp=${Date.parse(waiting[0].created_at)}`;
  let transfers;
  try {
    const response2 = await fetcher(url, { redirect: "manual", signal: AbortSignal.timeout(8e3), headers: { accept: "application/json" } });
    const text2 = await response2.text();
    const body = response2.ok && text2.length <= 2e6 ? JSON.parse(text2) : null;
    if (!Array.isArray(body?.data)) return [];
    transfers = body.data.slice(0, LIST_LIMIT);
  } catch {
    return [];
  }
  const byAmount = new Map(waiting.map((quote) => [quote.amount_micros, quote.order_id]));
  const confirmed = [];
  for (const transfer of transfers) {
    const tx = typeof transfer?.transaction_id === "string" ? transfer.transaction_id.toLowerCase() : "";
    if (!/^[0-9a-f]{64}$/.test(tx) || transfer.type !== "Transfer" || transfer.to !== address || transfer.token_info?.address !== USDT_CONTRACT || typeof transfer.value !== "string" || !/^[1-9][0-9]{0,30}$/.test(transfer.value)) continue;
    if (await db.prepare("SELECT 1 FROM payment_receipts WHERE tx_id=?").bind(tx).first()) continue;
    const order = byAmount.get(transfer.value);
    if (!order) {
      await db.prepare(`INSERT INTO audit_events(kind,severity,detail) SELECT 'payment.unmatched','warning',?
        WHERE NOT EXISTS(SELECT 1 FROM audit_events WHERE kind='payment.unmatched' AND json_extract(detail,'$.tx')=?)`).bind(JSON.stringify({ channel: "trc20", tx, received: decimalAmount(transfer.value, 6) }), tx).run();
      continue;
    }
    try {
      const result = await paymentOperation(db, "payment_check", { id: order, buyer: null, tx_id: tx }, reject2, fetcher, env);
      if (result.receipt?.status === "confirmed") confirmed.push(order);
    } catch {
    }
  }
  return confirmed;
}
__name(watchTransfers, "watchTransfers");

// src/edge.ts
var ADMIN_PATHS = /* @__PURE__ */ new Set([
  "/api/admin/login",
  "/api/admin/session",
  "/api/admin/logout",
  "/api/admin/reauth",
  "/api/admin/products",
  "/api/admin/orders",
  "/api/admin/fulfillment-kinds",
  "/api/admin/payment-channels",
  "/api/admin/payment-settings",
  "/api/admin/payment-controls",
  "/api/admin/payment-breakers",
  "/api/admin/payments",
  "/api/admin/delivery-assets",
  "/api/admin/deliveries",
  "/api/admin/audit/test"
]);
var ASSET_UPLOAD = "/api/admin/delivery-assets";
var ASSET_UPLOAD_BYTES = 1024 * 1024;
var ID = "[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}";
var ADMIN_PATTERNS = [
  new RegExp(`^/api/admin/payments/${ID}/(?:check|rmb-check)$`),
  new RegExp(`^/api/admin/products/${ID}(?:/delivery)?$`),
  new RegExp(`^/api/admin/deliveries/${ID}/resend$`),
  /^\/api\/admin\/audit\/(?:all|warning)\/(?:latest|[1-9][0-9]{0,15})$/
];
var STATIC_PATHS = /* @__PURE__ */ new Set(["/", "/admin", "/admin/", "/admin/app.js", "/admin/i18n.js", "/admin/style.css", "/healthz", "/payments/rmb/return"]);
var WEBHOOK = "/telegram/webhook";
var RETURN_PAGE = "/payments/rmb/return";
var NOTIFY = /^\/payments\/rmb\/notify\/([0-9a-f]{32})$/;
var FORWARDED_HEADERS = ["accept", "content-type", "cookie", "origin", "x-csrf-token", "x-telegram-bot-api-secret-token"];
async function boundedBody(request2, limit) {
  const length = request2.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit)) throw new RangeError("body_limit");
  if (!request2.body) return null;
  const reader = request2.body.getReader();
  const bytes = new Uint8Array(limit);
  let used = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return bytes.slice(0, used).buffer;
      if (used + value.byteLength > limit) {
        await reader.cancel();
        throw new RangeError("body_limit");
      }
      bytes.set(value, used);
      used += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
}
__name(boundedBody, "boundedBody");
var CLIENT_IP_HEADER = "x-shop-client-ip";
function clientAddress(value) {
  return value !== null && value.length <= 45 && /^[0-9A-Fa-f:.]+$/.test(value) && /[0-9]/.test(value) ? value : "unknown";
}
__name(clientAddress, "clientAddress");
async function handleRequest(request2, env, forward, clientIp = null) {
  const url = new URL(request2.url);
  const suppliedHost = request2.headers.get("host");
  if (url.origin !== PUBLIC_ORIGIN || suppliedHost !== null && suppliedHost !== url.host) return errorResponse(421, "invalid_origin");
  const path = url.pathname;
  const isReturn = path === RETURN_PAGE;
  if (url.search && !isReturn || url.hash || request2.headers.has("upgrade")) return errorResponse(400, "invalid_request");
  const isWebhook = path === WEBHOOK;
  const notify = NOTIFY.exec(path);
  const isRmbNotify = notify !== null;
  const isStatic = STATIC_PATHS.has(path);
  const isAdmin = ADMIN_PATHS.has(path) || ADMIN_PATTERNS.some((pattern) => pattern.test(path));
  if (!isWebhook && !isRmbNotify && !isStatic && !isAdmin) return errorResponse(404, "not_found");
  if ((isWebhook || isRmbNotify) && request2.method !== "POST" || isStatic && !isReturn && !["GET", "HEAD"].includes(request2.method) || isReturn && !["GET", "HEAD", "POST"].includes(request2.method) || isAdmin && !["GET", "POST", "PUT"].includes(request2.method)) return errorResponse(405, "method_not_allowed");
  if (!containerEnvironment(env)) return errorResponse(503, "deployment_not_ready");
  if (isReturn) {
    const headers2 = new Headers({ host: url.host, [CLIENT_IP_HEADER]: clientAddress(clientIp) });
    try {
      return await forward(new Request(PUBLIC_ORIGIN + RETURN_PAGE, { method: request2.method === "HEAD" ? "HEAD" : "GET", headers: headers2, redirect: "manual" }));
    } catch {
      console.error(JSON.stringify({ event: "container_unavailable" }));
      return errorResponse(503, "container_unavailable");
    }
  }
  if (isWebhook && !await secretEquals(request2.headers.get("x-telegram-bot-api-secret-token") ?? "", env.TELEGRAM_WEBHOOK_SECRET)) return errorResponse(401, "unauthorized");
  if (isRmbNotify) {
    const known2 = await Promise.all(notifyTokens(env).map((token) => secretEquals(notify[1], token)));
    if (!known2.includes(true) || !notifyAllowedFrom(env, clientAddress(clientIp))) return errorResponse(404, "not_found");
  }
  if (request2.headers.has("content-encoding") && request2.headers.get("content-encoding") !== "identity") return errorResponse(415, "unsupported_encoding");
  let body;
  try {
    body = await boundedBody(request2, path === ASSET_UPLOAD && request2.method === "POST" ? ASSET_UPLOAD_BYTES : MAX_BODY_BYTES);
  } catch (error) {
    return errorResponse(error instanceof RangeError ? 413 : 400, error instanceof RangeError ? "body_limit" : "invalid_request");
  }
  const headers = new Headers();
  for (const name of FORWARDED_HEADERS) {
    const value = request2.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  headers.set("host", url.host);
  headers.set(CLIENT_IP_HEADER, clientAddress(clientIp));
  try {
    return await forward(new Request(url, { method: request2.method, headers, body, redirect: "manual" }));
  } catch {
    console.error(JSON.stringify({ event: "container_unavailable" }));
    return errorResponse(503, "container_unavailable");
  }
}
__name(handleRequest, "handleRequest");

// src/limits.ts
var SIGN_IN = /* @__PURE__ */ new Set(["/api/admin/login", "/api/admin/reauth"]);
var PUBLIC = /* @__PURE__ */ new Set(["/", "/healthz", "/payments/rmb/return"]);
var NOTIFY_PREFIX = "/payments/rmb/notify/";
async function rateLimit(request2, env) {
  const path = new URL(request2.url).pathname;
  const client = request2.headers.get("cf-connecting-ip") ?? "unknown";
  const [limiter, key] = SIGN_IN.has(path) ? [env.LOGIN_LIMITER, `sign-in:${client}`] : PUBLIC.has(path) ? [env.PUBLIC_LIMITER, `${path}:${client}`] : path.startsWith(NOTIFY_PREFIX) ? [env.PUBLIC_LIMITER, `${NOTIFY_PREFIX}:${client}`] : [void 0, ""];
  if (!limiter) return null;
  try {
    if ((await limiter.limit({ key })).success) return null;
  } catch {
    return null;
  }
  return errorResponse(429, "rate_limited");
}
__name(rateLimit, "rateLimit");

// src/emergency.ts
var BOT_WEBHOOK_PATH = "/telegram/webhook";
async function botStopped(db) {
  try {
    return (await db.prepare("SELECT bot_stopped FROM emergency_controls WHERE id=1").first())?.bot_stopped === 1;
  } catch {
    return false;
  }
}
__name(botStopped, "botStopped");

// src/container-runtime.ts
var INACTIVITY_TIMEOUT_MS = 60 * 1e3;
async function ensureContainerReady(container, runtime, wait = () => scheduler.wait(250), prepareDatabase = async () => {
}) {
  await prepareDatabase();
  if (!container.running) container.start({ enableInternet: true, env: runtime });
  await container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response2 = await container.getTcpPort(8080).fetch("http://container/healthz", {
        signal: AbortSignal.timeout(1e3),
        redirect: "manual"
      });
      await response2.body?.cancel();
      if (response2.status === 200) return;
    } catch {
    }
    if (attempt < 39) await wait();
  }
  throw new Error("container_start_failed");
}
__name(ensureContainerReady, "ensureContainerReady");

// src/database.ts
import { createHash as createHash4, timingSafeEqual as timingSafeEqual3 } from "node:crypto";

// src/delivery.ts
import { createHash as createHash3 } from "node:crypto";
var ASSET_MAX_BYTES = 700 * 1024;
var ASSET_REQUEST_LIMIT = 1024 * 1024;
var MAX_AUTO_ATTEMPTS = 10;
var LEASE = "+120 seconds";
var NOW = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
var UUID2 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
var KINDS = ["text", "link", "image", "file"];
var FAILURES = ["telegram_blocked", "telegram_rate_limited", "telegram_rejected", "telegram_unavailable", "asset_unavailable"];
var ASSET_COLUMNS = "id,kind,filename,mime,size,sha256,telegram_file_id,created_at";
function input2(raw, keys, reject4) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) reject4();
  const body = raw;
  if (Object.keys(body).sort().join(",") !== [...keys].sort().join(",")) reject4();
  return body;
}
__name(input2, "input");
function uuid(value, reject4) {
  if (typeof value !== "string" || !UUID2.test(value)) reject4();
  return value;
}
__name(uuid, "uuid");
function buyer(value, reject4) {
  if (typeof value !== "string" || !/^[1-9][0-9]{0,18}$/.test(value) || BigInt(value) > 9223372036854775807n) reject4("invalid_buyer");
  return value;
}
__name(buyer, "buyer");
function text(value, reject4) {
  if (typeof value !== "string" || new TextEncoder().encode(value).length > 4e3 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\p{Cs}]/u.test(value)) reject4("invalid_delivery");
  return value;
}
__name(text, "text");
function filename(value, reject4) {
  if (typeof value !== "string" || [...value].length < 1 || [...value].length > 100 || value.startsWith(".") || /[\\/\u0000-\u001f\u007f\p{Cs}]/u.test(value)) reject4("invalid_delivery");
  return value;
}
__name(filename, "filename");
function startsWith(bytes, signature) {
  return signature.every((byte, index) => bytes[index] === byte);
}
__name(startsWith, "startsWith");
function sniff(kind, bytes, name) {
  if (startsWith(bytes, [137, 80, 78, 71, 13, 10, 26, 10])) return "image/png";
  if (startsWith(bytes, [255, 216, 255])) return "image/jpeg";
  if (kind === "image") return null;
  if (startsWith(bytes, [37, 80, 68, 70, 45])) return "application/pdf";
  if (startsWith(bytes, [80, 75, 3, 4])) return "application/zip";
  if (/\.txt$/i.test(name)) {
    try {
      new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
      return bytes.includes(0) ? null : "text/plain";
    } catch {
      return null;
    }
  }
  return "application/octet-stream";
}
__name(sniff, "sniff");
async function asset(db, id) {
  if (id === null || id === void 0) return null;
  return db.prepare("SELECT id,kind,filename,mime,size,telegram_file_id FROM delivery_assets WHERE id=?").bind(id).first();
}
__name(asset, "asset");
async function definition(db, product) {
  const row = await db.prepare("SELECT product_id,kind,text,asset_id,version,updated_at FROM product_deliveries WHERE product_id=?").bind(product).first();
  if (!row) return { delivery: null };
  return { delivery: { ...row, asset: await asset(db, row.asset_id) } };
}
__name(definition, "definition");
async function claimed(db, row) {
  if (!row) return { delivery: null };
  return { delivery: { ...row, asset: await asset(db, row.asset_id) } };
}
__name(claimed, "claimed");
function claimSql(condition) {
  return `UPDATE order_deliveries SET lease_until=strftime('%Y-%m-%dT%H:%M:%fZ','now','${LEASE}'),
    attempts=attempts+CASE WHEN status='pending' THEN 1 ELSE 0 END
    WHERE order_id=(SELECT order_id FROM order_deliveries WHERE (lease_until IS NULL OR lease_until<=${NOW}) AND ${condition} ORDER BY created_at,order_id LIMIT 1)
    RETURNING order_id,buyer_id,kind,text,asset_id,status,attempts`;
}
__name(claimSql, "claimSql");
async function deliveryOperation(db, op, raw, reject4) {
  switch (op) {
    case "delivery_get": {
      const b = input2(raw, ["product_id"], reject4);
      const product = uuid(b.product_id, reject4);
      if (!await db.prepare("SELECT 1 FROM products WHERE id=?").bind(product).first()) reject4("not_found");
      return definition(db, product);
    }
    case "delivery_set": {
      const b = input2(raw, ["product_id", "kind", "text", "asset_id"], reject4);
      const product = uuid(b.product_id, reject4);
      if (!await db.prepare("SELECT 1 FROM products WHERE id=?").bind(product).first()) reject4("not_found");
      if (b.kind === "none") {
        if (b.text !== "" || b.asset_id !== null) reject4("invalid_delivery");
        await db.prepare("DELETE FROM product_deliveries WHERE product_id=?").bind(product).run();
        return { delivery: null };
      }
      if (typeof b.kind !== "string" || !KINDS.includes(b.kind)) reject4("invalid_delivery");
      let content = text(b.text, reject4);
      let assetId = null;
      if (b.kind === "image" || b.kind === "file") {
        if (b.asset_id === null) reject4("invalid_delivery");
        assetId = uuid(b.asset_id, reject4);
        if ([...content].length > 1024) reject4("invalid_delivery");
      } else if (b.asset_id !== null) reject4("invalid_delivery");
      if (b.kind === "text" && !content.trim()) reject4("invalid_delivery");
      if (b.kind === "link") {
        let url;
        try {
          url = new URL(content.trim());
        } catch {
          reject4("invalid_delivery");
        }
        if (url.protocol !== "https:" || !url.hostname || url.username || url.password || url.href.length > 2e3) reject4("invalid_delivery");
        content = url.href;
      }
      await db.prepare(`INSERT INTO product_deliveries(product_id,kind,text,asset_id) VALUES(?,?,?,?)
        ON CONFLICT(product_id) DO UPDATE SET kind=excluded.kind,text=excluded.text,asset_id=excluded.asset_id,version=version+1,updated_at=${NOW}`).bind(product, b.kind, content, assetId).run();
      return definition(db, product);
    }
    case "delivery_asset_create": {
      const b = input2(raw, ["id", "kind", "filename", "data"], reject4);
      const id = uuid(b.id, reject4);
      if (b.kind !== "image" && b.kind !== "file") reject4("invalid_delivery");
      const name = filename(b.filename, reject4);
      if (typeof b.data !== "string" || b.data.length === 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b.data) || b.data.length % 4 !== 0) reject4("invalid_delivery");
      const bytes = new Uint8Array(Buffer.from(b.data, "base64"));
      if (bytes.length > ASSET_MAX_BYTES) reject4("asset_too_large");
      const mime = sniff(b.kind, bytes, name);
      if (!mime) reject4("unsupported_file");
      const sha256 = createHash3("sha256").update(bytes).digest("hex");
      const blob = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const row = await db.prepare(`INSERT INTO delivery_assets(id,kind,filename,mime,size,sha256,data) VALUES(?,?,?,?,?,?,?) RETURNING ${ASSET_COLUMNS}`).bind(id, b.kind, name, mime, bytes.length, sha256, blob).first();
      return { asset: row };
    }
    case "delivery_asset_data": {
      const b = input2(raw, ["id"], reject4);
      const row = await db.prepare("SELECT data FROM delivery_assets WHERE id=?").bind(uuid(b.id, reject4)).first();
      if (!row) reject4("not_found");
      return { data: Buffer.from(row.data instanceof ArrayBuffer ? new Uint8Array(row.data) : Uint8Array.from(row.data)).toString("base64") };
    }
    case "delivery_list": {
      input2(raw, [], reject4);
      const rows = await db.prepare(`SELECT order_id,kind,status,attempts,last_error,delivered_at,created_at,
        CASE WHEN status='pending' AND attempts>=${MAX_AUTO_ATTEMPTS} THEN 1 ELSE 0 END AS stalled
        FROM order_deliveries ORDER BY created_at DESC,order_id DESC LIMIT 100`).all();
      return { deliveries: rows.results };
    }
    case "delivery_claim": {
      const b = input2(raw, ["order_id", "force"], reject4);
      if (typeof b.force !== "boolean" || b.force && b.order_id === null) reject4();
      if (b.order_id === null) {
        return claimed(db, await db.prepare(claimSql(`status='pending' AND attempts<${MAX_AUTO_ATTEMPTS}`)).first());
      }
      const order = uuid(b.order_id, reject4);
      const condition = b.force ? "order_id=?" : `order_id=? AND status='pending' AND attempts<${MAX_AUTO_ATTEMPTS}`;
      return claimed(db, await db.prepare(claimSql(condition)).bind(order).first());
    }
    case "delivery_claim_buyer": {
      const b = input2(raw, ["buyer", "id"], reject4);
      const identity = buyer(b.buyer, reject4), order = uuid(b.id, reject4);
      if (!await db.prepare("SELECT 1 FROM order_deliveries WHERE order_id=? AND buyer_id=?").bind(order, identity).first()) reject4("not_found");
      return claimed(db, await db.prepare(claimSql("order_id=? AND buyer_id=?")).bind(order, identity).first());
    }
    case "delivery_complete": {
      const b = input2(raw, ["order_id", "telegram_message_id", "telegram_file_id"], reject4);
      const order = uuid(b.order_id, reject4);
      if (typeof b.telegram_message_id !== "number" || !Number.isSafeInteger(b.telegram_message_id) || b.telegram_message_id <= 0) reject4();
      if (b.telegram_file_id !== null && (typeof b.telegram_file_id !== "string" || !/^[A-Za-z0-9_-]{1,300}$/.test(b.telegram_file_id))) reject4();
      const done = await db.prepare(`UPDATE order_deliveries SET status='delivered',delivered_at=coalesce(delivered_at,${NOW}),telegram_message_id=?,lease_until=NULL,last_error=NULL
        WHERE order_id=? RETURNING asset_id`).bind(b.telegram_message_id, order).first();
      if (!done) reject4("not_found");
      if (b.telegram_file_id !== null && done.asset_id) {
        await db.prepare("UPDATE delivery_assets SET telegram_file_id=? WHERE id=? AND telegram_file_id IS NULL").bind(b.telegram_file_id, done.asset_id).run();
      }
      return { ok: true };
    }
    case "delivery_failed": {
      const b = input2(raw, ["order_id", "error"], reject4);
      const order = uuid(b.order_id, reject4);
      if (typeof b.error !== "string" || !FAILURES.includes(b.error)) reject4();
      await db.prepare(`UPDATE order_deliveries SET last_error=?,
        lease_until=strftime('%Y-%m-%dT%H:%M:%fZ','now','+'||min(max(attempts,1)*120,3600)||' seconds') WHERE order_id=?`).bind(b.error, order).run();
      return { ok: true };
    }
    default:
      reject4("not_found");
  }
}
__name(deliveryOperation, "deliveryOperation");

// src/database.ts
var REQUEST_LIMIT = 64 * 1024;
var RESPONSE_LIMIT = 1024 * 1024;
var PRODUCT_LIMIT = 1e3;
var PRODUCT_COLUMNS = "id,name,price_minor,currency,stock_total,stock_reserved,status,fulfillment_kind,version,created_at,updated_at";
var INPUT_FIELDS = ["name", "description", "price_minor", "currency", "stock_total", "status", "fulfillment_kind"];
var UUID3 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
var SESSION_MIN_SECONDS = 60;
var SESSION_MAX_SECONDS = 12 * 3600;
var SESSION_IDLE_SECONDS = 30 * 60;
var ELEVATION_SECONDS = 60 * 60;
var TOTP_STEP_MAX = 2 ** 40;
var NOW2 = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
var GATEWAY_AUDIT = { "admin.login": "warning", "admin.login_locked": "critical", "admin.reauth_revoked": "critical", "alerts.test": "warning", "bot.left_group": "info" };
var AUDIT_PAGE = 50;
var ERRORS = {
  invalid_payment_settings: [400, "\u6536\u6B3E\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8ACB\u67E5\u770B\u72C0\u614B"],
  payment_grace: [409, "\u4ED8\u6B3E\u671F\u9650\u5DF2\u5230\uFF0C\u671F\u9650\u5167\u7684\u4ED8\u6B3E\u4ECD\u5728\u6838\u5C0D\u4E2D"],
  admin_locked: [403, "\u5F8C\u53F0\u5DF2\u88AB\u7DCA\u6025\u9396\u5B9A"],
  rate_out_of_range: [400, "\u532F\u7387\u9808\u5728 5\uFF5E10 \u4E4B\u9593\uFF0C\u4E14\u548C\u76EE\u524D\u5E02\u5834\u532F\u7387\u76F8\u5DEE\u4E0D\u8D85\u904E 5%"],
  invalid_transaction: [400, "\u6536\u6B3E\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8ACB\u67E5\u770B\u72C0\u614B"],
  payment_unconfigured: [409, "\u6536\u6B3E\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8ACB\u67E5\u770B\u72C0\u614B"],
  payment_currency: [409, "\u6536\u6B3E\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8ACB\u67E5\u770B\u72C0\u614B"],
  payment_expired: [409, "\u6536\u6B3E\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8ACB\u67E5\u770B\u72C0\u614B"],
  payment_amount_limit: [409, "\u6536\u6B3E\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8ACB\u67E5\u770B\u72C0\u614B"],
  payment_allocation_conflict: [409, "\u6536\u6B3E\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8ACB\u67E5\u770B\u72C0\u614B"],
  payment_pending: [409, "\u6536\u6B3E\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8ACB\u67E5\u770B\u72C0\u614B"],
  payment_failed: [409, "\u6536\u6B3E\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8ACB\u67E5\u770B\u72C0\u614B"],
  payment_before_quote: [409, "\u6536\u6B3E\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8ACB\u67E5\u770B\u72C0\u614B"],
  payment_mismatch: [409, "\u6536\u6B3E\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8ACB\u67E5\u770B\u72C0\u614B"],
  payment_already_recorded: [409, "\u6536\u6B3E\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8ACB\u67E5\u770B\u72C0\u614B"],
  payment_transaction_used: [409, "\u6536\u6B3E\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8ACB\u67E5\u770B\u72C0\u614B"],
  payment_check_rate: [429, "\u6536\u6B3E\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8ACB\u67E5\u770B\u72C0\u614B"],
  chain_unavailable: [503, "\u6536\u6B3E\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8ACB\u67E5\u770B\u72C0\u614B"],
  invalid_delivery: [400, "\u767C\u8CA8\u5167\u5BB9\u683C\u5F0F\u4E0D\u6B63\u78BA"],
  unsupported_file: [400, "\u4E0D\u652F\u63F4\u7684\u6A94\u6848\u985E\u578B"],
  asset_too_large: [400, "\u6A94\u6848\u8D85\u904E 700 KB \u4E0A\u9650"],
  totp_replayed: [409, "\u9019\u7D44\u9A57\u8B49\u78BC\u5DF2\u7D93\u7528\u904E"],
  payments_paused: [409, "\u6536\u6B3E\u5DF2\u5168\u90E8\u66AB\u505C"],
  invalid_request: [400, "\u8ACB\u6C42\u683C\u5F0F\u4E0D\u6B63\u78BA"],
  invalid_buyer: [400, "\u8CB7\u5BB6\u8B58\u5225\u78BC\u5FC5\u9808\u70BA\u6709\u6548\u6B63\u6574\u6578"],
  invalid_name: [400, "\u5546\u54C1\u540D\u7A31\u9808\u70BA\u4E00\u81F3\u4E00\u767E\u4E8C\u5341\u5B57\uFF0C\u4E0D\u5F97\u5305\u542B\u63A7\u5236\u5B57\u5143"],
  invalid_description: [400, "\u5546\u54C1\u8AAA\u660E\u904E\u9577\u6216\u542B\u7121\u6548\u5B57\u5143"],
  invalid_price: [400, "\u552E\u50F9\u8D85\u51FA\u7BC4\u570D"],
  invalid_currency: [400, "\u4E0D\u652F\u63F4\u7684\u8CA8\u5E63"],
  invalid_stock: [400, "\u5EAB\u5B58\u8D85\u51FA\u7BC4\u570D"],
  invalid_status: [400, "\u4E0D\u652F\u63F4\u7684\u5546\u54C1\u72C0\u614B"],
  unsupported_fulfillment: [400, "\u4E0D\u652F\u63F4\u7684\u4EA4\u4ED8\u6A21\u7D44"],
  invalid_version: [400, "\u8CC7\u6599\u7248\u672C\u5FC5\u9808\u70BA\u6709\u6548\u6B63\u6574\u6578"],
  invalid_quantity: [400, "\u6BCF\u7B46\u8CFC\u8CB7\u6578\u91CF\u9808\u70BA\u4E00\u81F3\u4E00\u767E\u4EF6"],
  invalid_idempotency_key: [400, "\u9632\u91CD\u8B58\u5225\u78BC\u683C\u5F0F\u4E0D\u6B63\u78BA"],
  unsupported_payment_channel: [400, "\u4E0D\u652F\u63F4\u7684\u4ED8\u6B3E\u7BA1\u9053"],
  not_found: [404, "\u627E\u4E0D\u5230\u8CC7\u6599\u6216\u6C92\u6709\u5B58\u53D6\u6B0A\u9650"],
  version_conflict: [409, "\u5546\u54C1\u5DF2\u88AB\u66F4\u65B0\uFF0C\u8ACB\u91CD\u65B0\u8F09\u5165\u5F8C\u518D\u5132\u5B58"],
  stock_below_reserved: [409, "\u7E3D\u5EAB\u5B58\u4E0D\u53EF\u4F4E\u65BC\u76EE\u524D\u8A02\u55AE\u5DF2\u4FDD\u7559\u7684\u6578\u91CF"],
  idempotency_conflict: [409, "\u540C\u4E00\u9632\u91CD\u8B58\u5225\u78BC\u4E0D\u53EF\u4F7F\u7528\u4E0D\u540C\u5546\u54C1\u3001\u6578\u91CF\u6216\u4ED8\u6B3E\u7BA1\u9053"],
  pending_order_limit: [409, "\u672A\u5B8C\u6210\u8A02\u55AE\u5DF2\u9054\u4E0A\u9650\uFF0C\u8ACB\u5148\u53D6\u6D88\u6216\u7B49\u5F85\u5230\u671F"],
  reservation_limit: [409, "\u672A\u4ED8\u6B3E\u9810\u7D04\u7684\u4EF6\u6578\u5DF2\u9054\u4E0A\u9650"],
  order_rate_limit: [429, "24 \u5C0F\u6642\u5167\u5EFA\u7ACB\u7684\u8A02\u55AE\u5DF2\u9054\u4E0A\u9650"],
  product_unavailable: [409, "\u5546\u54C1\u5C1A\u672A\u4E0A\u67B6\u6216\u5DF2\u4E0B\u67B6"],
  insufficient_stock: [409, "\u53EF\u8CFC\u8CB7\u5EAB\u5B58\u4E0D\u8DB3"],
  database_unavailable: [503, "\u7CFB\u7D71\u66AB\u6642\u7121\u6CD5\u8655\u7406\uFF0C\u8ACB\u7A0D\u5F8C\u518D\u8A66"]
};
var DatabaseError = class extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
  code;
  static {
    __name(this, "DatabaseError");
  }
};
function reject3(code = "invalid_request") {
  throw new DatabaseError(code);
}
__name(reject3, "reject");
function object2(value, keys) {
  if (!value || typeof value !== "object" || Array.isArray(value)) reject3();
  const result = value;
  if (Object.keys(result).length !== keys.length || keys.some((key) => !Object.hasOwn(result, key)) || Object.keys(result).some((key) => !keys.includes(key))) reject3();
  return result;
}
__name(object2, "object");
function uuid2(value) {
  if (typeof value !== "string" || !UUID3.test(value)) reject3();
  return value;
}
__name(uuid2, "uuid");
function buyer2(value) {
  if (typeof value !== "string" || !/^[1-9][0-9]{0,18}$/.test(value) || BigInt(value) > 9223372036854775807n) reject3("invalid_buyer");
  return value;
}
__name(buyer2, "buyer");
function integer(value, min, max, code) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) reject3(code);
  return value;
}
__name(integer, "integer");
function choice(value, choices, code) {
  if (typeof value !== "string" || !choices.includes(value)) reject3(code);
  return value;
}
__name(choice, "choice");
function productInput(value, update = false) {
  const input3 = object2(value, update ? [...INPUT_FIELDS, "version"] : INPUT_FIELDS);
  if (typeof input3.name !== "string" || input3.name.trim().length === 0 || [...input3.name].length > 120 || /[\p{Cc}\p{Cs}]/u.test(input3.name)) reject3("invalid_name");
  if (typeof input3.description !== "string" || new TextEncoder().encode(input3.description).length > 8e3 || /[\u0000\p{Cs}]/u.test(input3.description)) reject3("invalid_description");
  integer(input3.price_minor, 0, 1e8, "invalid_price");
  choice(input3.currency, ["CNY", "TWD", "MYR"], "invalid_currency");
  integer(input3.stock_total, 0, 1e6, "invalid_stock");
  choice(input3.status, ["draft", "active", "archived"], "invalid_status");
  choice(input3.fulfillment_kind, ["manual_shipment", "manual_service"], "unsupported_fulfillment");
  if (update) integer(input3.version, 1, Number.MAX_SAFE_INTEGER, "invalid_version");
  return input3;
}
__name(productInput, "productInput");
function orderInput(value) {
  const input3 = object2(value, ["product_id", "quantity", "idempotency_key", "payment_channel"]);
  uuid2(input3.product_id);
  integer(input3.quantity, 1, 100, "invalid_quantity");
  if (typeof input3.idempotency_key !== "string" || !/^[A-Za-z0-9_.:-]{1,128}$/.test(input3.idempotency_key)) reject3("invalid_idempotency_key");
  choice(input3.payment_channel, ["rmb", "trc20"], "unsupported_payment_channel");
  return input3;
}
__name(orderInput, "orderInput");
function tokenHash(value) {
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/.test(value)) reject3();
  return value;
}
__name(tokenHash, "tokenHash");
function one(rows) {
  if (!rows.length) reject3("not_found");
  return rows[0];
}
__name(one, "one");
function response(value, status = 200) {
  const body = JSON.stringify(value);
  if (new TextEncoder().encode(body).length > RESPONSE_LIMIT) reject3("database_unavailable");
  return new Response(body, { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}
__name(response, "response");
function fixedError(code) {
  const safeCode = Object.hasOwn(ERRORS, code) ? code : "database_unavailable";
  const [status, message] = ERRORS[safeCode];
  return response({ error: { code: safeCode, message } }, status);
}
__name(fixedError, "fixedError");
function authenticated(request2, secret) {
  if (typeof secret !== "string" || !/^[\x21-\x7e]{32,256}$/.test(secret)) return false;
  const actual = request2.headers.get("authorization") ?? "";
  if (actual.length > 4096) return false;
  const hash = /* @__PURE__ */ __name((value) => createHash4("sha256").update(value).digest(), "hash");
  return timingSafeEqual3(hash(actual), hash(`Bearer ${secret}`));
}
__name(authenticated, "authenticated");
async function readBody(request2, limit = REQUEST_LIMIT) {
  if (request2.headers.has("content-encoding") || !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request2.headers.get("content-type") ?? "")) reject3();
  const length = request2.headers.get("content-length");
  if (length !== null && (!/^(0|[1-9][0-9]*)$/.test(length) || Number(length) > limit)) reject3();
  if (!request2.body) reject3();
  const reader = request2.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (; ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        reject3();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes));
  } catch {
    reject3();
  }
}
__name(readBody, "readBody");
async function operation(name, body, db, env) {
  switch (name) {
    case "rmb_notify":
      return rmbNotice(db, body, reject3, env);
    case "delivery_get":
    case "delivery_set":
    case "delivery_asset_create":
    case "delivery_asset_data":
    case "delivery_list":
    case "delivery_claim":
    case "delivery_claim_buyer":
    case "delivery_complete":
    case "delivery_failed":
      return deliveryOperation(db, name, body, reject3);
    case "payment_quote":
    case "payment_check":
    case "payment_list":
    case "payment_readiness":
    case "payment_controls_get":
    case "payment_controls_set":
    case "payment_breaker_reset":
    case "rmb_pending":
      return paymentOperation(db, name, body, reject3, fetch, env);
    case "audit_append": {
      const b = object2(body, ["kind", "detail"]);
      const severity = typeof b.kind === "string" && Object.hasOwn(GATEWAY_AUDIT, b.kind) ? GATEWAY_AUDIT[b.kind] : reject3();
      const detail = b.detail;
      if (!detail || typeof detail !== "object" || Array.isArray(detail) || Object.keys(detail).some((key) => key !== "ip") || detail.ip !== void 0 && (typeof detail.ip !== "string" || !/^[0-9A-Fa-f:.]{2,45}$/.test(detail.ip) && detail.ip !== "edge-unknown")) reject3();
      const result = await db.prepare(`INSERT INTO audit_events(kind,severity,detail) SELECT ?,?,?
        WHERE ?!='alerts.test' OR NOT EXISTS(SELECT 1 FROM audit_events WHERE kind='alerts.test' AND created_at>strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 minute'))`).bind(b.kind, severity, JSON.stringify(detail), b.kind).run();
      return { ok: true, recorded: result.meta.changes === 1 };
    }
    case "audit_list": {
      const b = object2(body, ["before", "min_severity"]);
      const before = b.before === null ? null : integer(b.before, 1, Number.MAX_SAFE_INTEGER, "invalid_request");
      if (b.min_severity !== "info" && b.min_severity !== "warning") reject3();
      const rows = (await db.prepare(`SELECT e.id,e.created_at,e.kind,e.severity,e.subject,e.detail,d.event_id IS NOT NULL AS handled,coalesce(d.muted,0) AS muted
        FROM audit_events e LEFT JOIN alert_deliveries d ON d.event_id=e.id
        WHERE (?1 IS NULL OR e.id<?1) AND (?2='info' OR e.severity IN ('warning','critical')) ORDER BY e.id DESC LIMIT ?3`).bind(before, b.min_severity, AUDIT_PAGE + 1).all()).results;
      return {
        events: rows.slice(0, AUDIT_PAGE).map((row) => ({
          id: row.id,
          created_at: row.created_at,
          kind: row.kind,
          severity: row.severity,
          subject: row.subject,
          ...describeEvent(row),
          alert: row.severity === "info" ? "none" : row.muted === 1 ? "muted" : row.handled === 1 ? "sent" : "pending"
        })),
        has_more: rows.length > AUDIT_PAGE
      };
    }
    case "health": {
      object2(body, []);
      const schema = await db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE (type = 'table' AND name IN ('products','orders','order_requests')) OR (type = 'trigger' AND name IN ('products_update_guard','order_requests_conflict','order_requests_create','orders_insert_guard','orders_reserve','orders_update_guard','orders_release','orders_no_delete','order_requests_no_update','order_requests_no_delete'))").first();
      if (schema?.n !== 13) reject3("database_unavailable");
      return { ok: true };
    }
    case "products": {
      const b = object2(body, ["active_only"]);
      if (typeof b.active_only !== "boolean") reject3();
      const sql = b.active_only ? `SELECT ${PRODUCT_COLUMNS} FROM products WHERE status = 'active' ORDER BY created_at DESC,id DESC LIMIT 1001` : `SELECT ${PRODUCT_COLUMNS} FROM products ORDER BY created_at DESC,id DESC LIMIT 1001`;
      const result = await db.prepare(sql).all();
      return { products: result.results.slice(0, PRODUCT_LIMIT), limit: PRODUCT_LIMIT, has_more: result.results.length > PRODUCT_LIMIT };
    }
    case "payment_settings_get":
    case "payment_settings_update":
      return paymentSettings(db, name, body, reject3, env);
    case "product_detail": {
      const b = object2(body, ["id"]);
      return one((await db.prepare("SELECT * FROM products WHERE id = ?").bind(uuid2(b.id)).all()).results);
    }
    case "create_product": {
      const b = object2(body, ["id", "input"]);
      const id = uuid2(b.id);
      const p = productInput(b.input);
      const result = await db.prepare("INSERT INTO products(id,name,description,price_minor,currency,stock_total,status,fulfillment_kind) VALUES(?,?,?,?,?,?,?,?) RETURNING *").bind(id, ...INPUT_FIELDS.map((field) => p[field])).all();
      return one(result.results);
    }
    case "update_product": {
      const b = object2(body, ["id", "input"]);
      const id = uuid2(b.id);
      const p = productInput(b.input, true);
      const results = await db.batch([
        db.prepare("SELECT version FROM products WHERE id = ?").bind(id),
        db.prepare("UPDATE products SET name=?,description=?,price_minor=?,currency=?,stock_total=?,status=?,fulfillment_kind=?,version=version+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND version=? RETURNING *").bind(...INPUT_FIELDS.map((field) => p[field]), id, p.version)
      ]);
      one(results[0].results);
      if (!results[1].results.length) reject3("version_conflict");
      return results[1].results[0];
    }
    case "create_order": {
      const b = object2(body, ["id", "buyer", "input"]);
      const id = uuid2(b.id);
      const identity = buyer2(b.buyer);
      const p = orderInput(b.input);
      const results = await db.batch([
        db.prepare("INSERT INTO order_requests(buyer_id,idempotency_key,product_id,quantity,order_id,payment_channel) VALUES(?,?,?,?,?,?) ON CONFLICT(buyer_id,idempotency_key) DO NOTHING RETURNING order_id").bind(identity, p.idempotency_key, p.product_id, p.quantity, id, p.payment_channel),
        db.prepare("SELECT o.* FROM orders o JOIN order_requests r ON o.id=r.order_id WHERE r.buyer_id=? AND r.idempotency_key=?").bind(identity, p.idempotency_key)
      ]);
      return { order: one(results[1].results), replayed: results[0].results.length === 0 };
    }
    case "buyer_orders": {
      const b = object2(body, ["buyer"]);
      return (await db.prepare("SELECT * FROM orders WHERE buyer_id=? ORDER BY created_at DESC,id DESC LIMIT 100").bind(buyer2(b.buyer)).all()).results;
    }
    case "admin_orders": {
      object2(body, []);
      return (await db.prepare("SELECT * FROM orders ORDER BY created_at DESC,id DESC LIMIT 100").all()).results;
    }
    case "buyer_order": {
      const b = object2(body, ["buyer", "id"]);
      return one((await db.prepare("SELECT * FROM orders WHERE buyer_id=? AND id=?").bind(buyer2(b.buyer), uuid2(b.id)).all()).results);
    }
    case "cancel_order": {
      const b = object2(body, ["buyer", "id"]);
      const identity = buyer2(b.buyer);
      const id = uuid2(b.id);
      const results = await db.batch([
        db.prepare("UPDATE orders SET status=CASE WHEN expires_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now') THEN 'expired' ELSE 'cancelled' END WHERE buyer_id=? AND id=? AND status='awaiting_payment'").bind(identity, id),
        db.prepare("SELECT * FROM orders WHERE buyer_id=? AND id=?").bind(identity, id)
      ]);
      return one(results[1].results);
    }
    case "expire_orders": {
      object2(body, []);
      const result = await db.prepare("UPDATE orders SET status='expired' WHERE id IN (SELECT id FROM orders WHERE status='awaiting_payment' AND strftime('%Y-%m-%dT%H:%M:%fZ',expires_at,?)<=strftime('%Y-%m-%dT%H:%M:%fZ','now') ORDER BY expires_at,id LIMIT 100) AND status='awaiting_payment' RETURNING id").bind(GRACE_SQL).all();
      return { count: result.results.length };
    }
    case "admin_session_create": {
      const b = object2(body, ["token_hash", "ttl_seconds", "totp_step"]);
      const hash = tokenHash(b.token_hash);
      const ttl = integer(b.ttl_seconds, SESSION_MIN_SECONDS, SESSION_MAX_SECONDS, "invalid_request");
      const step = integer(b.totp_step, 1, TOTP_STEP_MAX, "invalid_request");
      const results = await db.batch([
        db.prepare(`DELETE FROM admin_sessions WHERE expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day') OR revoked_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day')`),
        db.prepare("UPDATE admin_totp_state SET last_step=? WHERE id=1").bind(step),
        db.prepare(`INSERT INTO admin_sessions(token_hash,expires_at,elevated_until) SELECT ?,strftime('%Y-%m-%dT%H:%M:%fZ','now',?),strftime('%Y-%m-%dT%H:%M:%fZ','now',?)
          WHERE EXISTS(SELECT 1 FROM admin_totp_state WHERE id=1 AND last_step=?)`).bind(hash, `+${ttl} seconds`, `+${ELEVATION_SECONDS} seconds`, step)
      ]);
      if (results[2].meta.changes !== 1) reject3("totp_replayed");
      return { ok: true };
    }
    case "admin_session_touch": {
      const b = object2(body, ["token_hash"]);
      const row = await db.prepare(`UPDATE admin_sessions SET last_seen_at=${NOW2} WHERE token_hash=? AND revoked_at IS NULL AND expires_at>${NOW2}
        AND last_seen_at>strftime('%Y-%m-%dT%H:%M:%fZ','now',?) RETURNING expires_at,coalesce(elevated_until>${NOW2},0) AS elevated`).bind(tokenHash(b.token_hash), `-${SESSION_IDLE_SECONDS} seconds`).first();
      if (!row) reject3("not_found");
      return { expires_at: row.expires_at, elevated: row.elevated === 1 };
    }
    case "admin_session_elevate": {
      const b = object2(body, ["token_hash", "totp_step"]);
      const hash = tokenHash(b.token_hash);
      const step = integer(b.totp_step, 1, TOTP_STEP_MAX, "invalid_request");
      const results = await db.batch([
        db.prepare("UPDATE admin_totp_state SET last_step=? WHERE id=1").bind(step),
        db.prepare(`UPDATE admin_sessions SET elevated_until=strftime('%Y-%m-%dT%H:%M:%fZ','now',?) WHERE token_hash=? AND revoked_at IS NULL AND expires_at>${NOW2}
          AND last_seen_at>strftime('%Y-%m-%dT%H:%M:%fZ','now',?) AND EXISTS(SELECT 1 FROM admin_totp_state WHERE id=1 AND last_step=?) RETURNING token_hash`).bind(`+${ELEVATION_SECONDS} seconds`, hash, `-${SESSION_IDLE_SECONDS} seconds`, step)
      ]);
      if (!results[1].results.length) reject3("not_found");
      return { ok: true };
    }
    case "admin_session_revoke": {
      const b = object2(body, ["token_hash"]);
      await db.prepare(`UPDATE admin_sessions SET revoked_at=coalesce(revoked_at,${NOW2}) WHERE token_hash=?`).bind(tokenHash(b.token_hash)).run();
      return { ok: true };
    }
    default:
      reject3("not_found");
  }
}
__name(operation, "operation");
async function handleDatabaseRequest(request2, env) {
  try {
    const url = new URL(request2.url);
    const host = request2.headers.get("host");
    if (url.origin !== "http://shop-db.internal" || url.username || url.password || url.search || url.hash || host !== null && host !== "shop-db.internal" || request2.method !== "POST" || request2.headers.has("upgrade")) reject3("not_found");
    if (!authenticated(request2, env.CORE_DATABASE_TOKEN)) reject3("not_found");
    if (!env.SHOP_DB) reject3("database_unavailable");
    const match = /^\/v1\/store\/([a-z_]+)$/.exec(url.pathname);
    if (!match) reject3("not_found");
    const limit = match[1] === "delivery_asset_create" ? ASSET_REQUEST_LIMIT : REQUEST_LIMIT;
    return response(await operation(match[1], await readBody(request2, limit), env.SHOP_DB, env));
  } catch (error) {
    if (error instanceof DatabaseError) return fixedError(error.code);
    const message = error instanceof Error ? error.message : "";
    const marker = /\bshop:(not_found|stock_below_reserved|idempotency_conflict|pending_order_limit|reservation_limit|order_rate_limit|product_unavailable|insufficient_stock|invalid_delivery|totp_replayed|payments_paused|admin_locked)\b/.exec(message);
    return fixedError(marker?.[1] ?? "database_unavailable");
  }
}
__name(handleDatabaseRequest, "handleDatabaseRequest");

// src/index.ts
var ShopDatabase = class extends WorkerEntrypoint {
  static {
    __name(this, "ShopDatabase");
  }
  fetch(request2) {
    return handleDatabaseRequest(request2, this.env);
  }
};
var ShopContainer = class extends DurableObject {
  static {
    __name(this, "ShopContainer");
  }
  #starting;
  constructor(ctx, env) {
    super(ctx, env);
    const container = ctx.container;
    if (container?.running) {
      void ctx.blockConcurrencyWhile(async () => {
        try {
          await container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);
        } catch {
          throw new Error("container_unavailable");
        }
      });
    }
  }
  async fetch(request2) {
    const runtime = containerEnvironment(this.env);
    if (!runtime) return errorResponse(503, "deployment_not_ready");
    return handleRequest(request2, this.env, async (validated) => {
      const container = this.ctx.container;
      if (!container) return errorResponse(503, "container_unavailable");
      if (!this.#starting) {
        this.#starting = ensureContainerReady(
          container,
          runtime,
          void 0,
          () => container.interceptOutboundHttp(DATABASE_HOST, this.ctx.exports.ShopDatabase({ props: {} }))
        ).finally(() => {
          this.#starting = void 0;
        });
      }
      await this.#starting;
      const upstreamUrl = new URL(validated.url);
      upstreamUrl.protocol = "http:";
      return container.getTcpPort(8080).fetch(new Request(upstreamUrl, validated));
    }, request2.headers.get(CLIENT_IP_HEADER));
  }
};
var index_default = {
  async fetch(request2, env, ctx) {
    if (new URL(request2.url).pathname === ALERT_WEBHOOK) return alertWebhook(request2, env);
    const limited = await rateLimit(request2, env);
    if (limited) return limited;
    const refused = await accessGate(request2, env);
    if (refused) return refused;
    if (new URL(request2.url).pathname === BOT_WEBHOOK_PATH && request2.method === "POST" && await botStopped(env.SHOP_DB)) {
      return await secretEquals(request2.headers.get("x-telegram-bot-api-secret-token") ?? "", env.TELEGRAM_WEBHOOK_SECRET) ? Response.json({ ok: true }) : errorResponse(401, "unauthorized");
    }
    const response2 = await handleRequest(
      request2,
      env,
      (validated) => env.SHOP_CONTAINER.getByName(SINGLETON_NAME).fetch(validated),
      request2.headers.get("cf-connecting-ip")
    );
    if (response2.status >= 500) ctx.waitUntil(countQuietly(env.SHOP_DB, "http.server_error"));
    return response2;
  },
  // Every minute: send new warnings to the separate alert bot (LOG-01; does
  // nothing until its secrets are set) and, at most once an hour, refresh
  // the market exchange rate. Runs in the Worker and never wakes the container.
  async scheduled(controller, env, ctx) {
    if (controller.cron === DAILY_CRON) {
      ctx.waitUntil(reconcile(env.SHOP_DB, env).then(() => void 0, () => {
        console.error(JSON.stringify({ event: "reconciliation_failed" }));
      }));
      return;
    }
    if (controller.cron === HOURLY_CRON) {
      ctx.waitUntil(checkBotWebhook(env.SHOP_DB, env).then(() => void 0, () => {
        console.error(JSON.stringify({ event: "bot_webhook_check_failed" }));
      }));
      return;
    }
    ctx.waitUntil(sendAlerts(env.SHOP_DB, env).then(() => void 0, () => {
      console.error(JSON.stringify({ event: "alert_run_failed" }));
    }));
    ctx.waitUntil(refreshRate(env.SHOP_DB).then(() => void 0, () => {
      console.error(JSON.stringify({ event: "rate_run_failed" }));
    }));
    ctx.waitUntil(pruneCounters(env.SHOP_DB).catch(() => {
      console.error(JSON.stringify({ event: "counter_prune_failed" }));
    }));
    ctx.waitUntil(watchTransfers(env.SHOP_DB, env).then(async (confirmed) => {
      if (confirmed.length && containerEnvironment(env)) await env.SHOP_CONTAINER.getByName(SINGLETON_NAME).fetch(new Request(PUBLIC_ORIGIN + "/healthz"));
    }, () => {
      console.error(JSON.stringify({ event: "transfer_watch_failed" }));
    }));
  }
};
export {
  ShopContainer,
  ShopDatabase,
  index_default as default
};
//# sourceMappingURL=index.js.map
