var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// ../../packages/contracts/src/index.ts
var BACKUP_MODES = ["incremental", "full_independent"];
var JOB_STATUSES = [
  "queued",
  "starting",
  "running",
  "succeeded",
  "failed",
  "interrupted",
  "uncertain"
];
var JOB_PHASES = [
  "accepted",
  "connecting_ssh",
  "collecting",
  "uploading",
  "verifying",
  "completed"
];
var SAFE_ERROR_CODES = [
  "BACKUP_CONNECT_TIMEOUT",
  "BACKUP_HOST_KEY_MISMATCH",
  "BACKUP_AUTH_REJECTED",
  "BACKUP_SOURCE_READ_FAILED",
  "BACKUP_DATABASE_EXPORT_FAILED",
  "BACKUP_DRIVE_AUTH_EXPIRED",
  "BACKUP_DRIVE_QUOTA_LOW",
  "BACKUP_UPLOAD_INTERRUPTED",
  "BACKUP_REPOSITORY_LOCKED",
  "BACKUP_REPOSITORY_UNAVAILABLE",
  "BACKUP_INTEGRITY_FAILED",
  "BACKUP_RUNNER_INTERRUPTED",
  "BACKUP_INTERNAL"
];
var SAFE_ERROR_DETAILS = [
  "SOURCE_DOCKER_HEALTH_STATE_READ_FAILED"
];
var BACKUP_COMPONENTS = [
  "source_connect",
  "repository_open",
  "pre_health",
  "pre_observation",
  "system_inventory",
  "docker_inventory",
  "journal_tail",
  "databases",
  "docker_volumes",
  "docker_containers",
  "docker_images",
  "root_filesystem",
  "post_state",
  "verification"
];
var BACKUP_COMPONENT_PRESENTATION = {
  source_connect: "\u4F86\u6E90\u9023\u7DDA\u9A57\u8B49",
  repository_open: "\u52A0\u5BC6\u5099\u4EFD\u5EAB\u958B\u555F",
  pre_health: "\u5099\u4EFD\u524D\u670D\u52D9\u72C0\u614B",
  pre_observation: "\u5099\u4EFD\u524D\u4E3B\u6A5F\u89C0\u5BDF\u8CC7\u6599",
  system_inventory: "\u7CFB\u7D71\u6E05\u518A",
  docker_inventory: "Docker \u5BB9\u5668\u74B0\u5883\u6E05\u518A",
  journal_tail: "\u8FD1\u671F\u7CFB\u7D71\u65E5\u8A8C",
  databases: "\u8CC7\u6599\u5EAB\u532F\u51FA",
  docker_volumes: "Docker \u8CC7\u6599\u5377",
  docker_containers: "Docker \u5BB9\u5668\u6A94\u6848\u7CFB\u7D71",
  docker_images: "Docker \u6620\u50CF",
  root_filesystem: "\u6839\u6A94\u6848\u7CFB\u7D71",
  post_state: "\u5099\u4EFD\u5F8C\u670D\u52D9\u72C0\u614B",
  verification: "\u5099\u4EFD\u5B8C\u6574\u6027\u9A57\u8B49"
};
var SAFE_ERROR_DETAIL_PRESENTATION = {
  SOURCE_DOCKER_HEALTH_STATE_READ_FAILED: {
    displayCode: "\u5099-\u8B80-002",
    summary: "\u4F86\u6E90\u4E3B\u6A5F\u7684 Docker \u5BB9\u5668\u72C0\u614B\u6E05\u55AE\u7121\u6CD5\u8B80\u53D6\uFF1B\u7CFB\u7D71\u5DF2\u81EA\u52D5\u91CD\u8A66\u4E09\u6B21\u3002",
    action: "\u4E00\u822C\u670D\u52D9\u72C0\u614B\u5DF2\u6210\u529F\u8B80\u53D6\uFF1B\u8ACB\u6AA2\u67E5\u5099\u4EFD\u5C08\u7528\u5F37\u5236\u547D\u4EE4\u4E2D\u7684\u5BB9\u5668\u72C0\u614B\u8B80\u53D6\u65B9\u5F0F\uFF0C\u518D\u6C7A\u5B9A\u662F\u5426\u6388\u6B0A\u4FEE\u6539\u4F86\u6E90\u4E3B\u6A5F\u3002"
  }
};
var SAFE_ERROR_PRESENTATION = {
  BACKUP_CONNECT_TIMEOUT: {
    displayCode: "\u5099-\u9023-001",
    summary: "\u7121\u6CD5\u5728\u671F\u9650\u5167\u9023\u4E0A\u4F86\u6E90\u4E3B\u6A5F\u3002",
    action: "\u78BA\u8A8D\u4F86\u6E90\u4E3B\u6A5F\u7DB2\u8DEF\u8207\u5099\u4EFD\u767B\u5165\u670D\u52D9\u662F\u5426\u53EF\u7528\uFF0C\u518D\u91CD\u65B0\u57F7\u884C\u3002"
  },
  BACKUP_HOST_KEY_MISMATCH: {
    displayCode: "\u5099-\u9023-002",
    summary: "\u4F86\u6E90\u4E3B\u6A5F\u8EAB\u5206\u6307\u7D0B\u8207\u5DF2\u6838\u51C6\u7D00\u9304\u4E0D\u540C\u3002",
    action: "\u505C\u6B62\u91CD\u8A66\u4E26\u4EBA\u5DE5\u78BA\u8A8D\u4E3B\u6A5F\u662F\u5426\u91CD\u5EFA\u6216\u53EF\u80FD\u906D\u5230\u6514\u622A\u3002"
  },
  BACKUP_AUTH_REJECTED: {
    displayCode: "\u5099-\u8A8D-001",
    summary: "\u5099\u4EFD\u5C08\u7528\u8EAB\u5206\u672A\u7372\u4F86\u6E90\u4E3B\u6A5F\u6388\u6B0A\u3002",
    action: "\u6AA2\u67E5\u5099\u4EFD\u5C08\u7528\u516C\u9470\u8207\u5F37\u5236\u547D\u4EE4\u8A2D\u5B9A\u662F\u5426\u4ECD\u6709\u6548\u3002"
  },
  BACKUP_SOURCE_READ_FAILED: {
    displayCode: "\u5099-\u8B80-001",
    summary: "\u90E8\u5206\u5FC5\u8981\u4F86\u6E90\u8CC7\u6599\u7121\u6CD5\u8B80\u53D6\u3002",
    action: "\u6AA2\u67E5\u932F\u8AA4\u767C\u751F\u968E\u6BB5\u8207\u4F86\u6E90\u8CC7\u6599\u6B0A\u9650\uFF0C\u518D\u6C7A\u5B9A\u662F\u5426\u91CD\u8A66\u3002"
  },
  BACKUP_DATABASE_EXPORT_FAILED: {
    displayCode: "\u5099-\u5EAB-001",
    summary: "\u81F3\u5C11\u4E00\u500B\u8CC7\u6599\u5EAB\u532F\u51FA\u672A\u5B8C\u6210\u3002",
    action: "\u78BA\u8A8D\u8CC7\u6599\u5EAB\u5BB9\u5668\u72C0\u614B\u8207\u5099\u4EFD\u5E33\u6236\u7684\u552F\u8B80\u532F\u51FA\u6B0A\u9650\u3002"
  },
  BACKUP_DRIVE_AUTH_EXPIRED: {
    displayCode: "\u5099-\u96F2-001",
    summary: "Google \u96F2\u7AEF\u786C\u789F\u6388\u6B0A\u5DF2\u5931\u6548\u3002",
    action: "\u91CD\u65B0\u5B8C\u6210 Google \u6388\u6B0A\u5F8C\uFF0C\u518D\u555F\u52D5\u65B0\u7684\u5099\u4EFD\u5DE5\u4F5C\u3002"
  },
  BACKUP_DRIVE_QUOTA_LOW: {
    displayCode: "\u5099-\u96F2-002",
    summary: "Google \u96F2\u7AEF\u786C\u789F\u5269\u9918\u7A7A\u9593\u4E0D\u8DB3\u3002",
    action: "\u589E\u52A0\u53EF\u7528\u7A7A\u9593\u5F8C\u518D\u91CD\u65B0\u57F7\u884C\uFF1B\u7CFB\u7D71\u4E0D\u6703\u81EA\u884C\u522A\u9664\u820A\u5099\u4EFD\u3002"
  },
  BACKUP_UPLOAD_INTERRUPTED: {
    displayCode: "\u5099-\u50B3-001",
    summary: "\u52A0\u5BC6\u4E0A\u50B3\u904E\u7A0B\u610F\u5916\u4E2D\u65B7\u3002",
    action: "\u78BA\u8A8D\u7DB2\u8DEF\u6062\u5FA9\u5F8C\u91CD\u65B0\u57F7\u884C\uFF1B\u672A\u9A57\u8B49\u5B8C\u6210\u7684\u5DE5\u4F5C\u4E0D\u6703\u6A19\u70BA\u6210\u529F\u3002"
  },
  BACKUP_REPOSITORY_LOCKED: {
    displayCode: "\u5099-\u9396-001",
    summary: "\u5099\u4EFD\u5EAB\u76EE\u524D\u6B63\u7531\u53E6\u4E00\u500B\u5DE5\u4F5C\u4F7F\u7528\u3002",
    action: "\u7B49\u5F85\u73FE\u6709\u5DE5\u4F5C\u5B8C\u6210\u4E26\u78BA\u8A8D\u72C0\u614B\u5F8C\u518D\u91CD\u8A66\u3002"
  },
  BACKUP_REPOSITORY_UNAVAILABLE: {
    displayCode: "\u5099-\u5EAB-002",
    summary: "\u7121\u6CD5\u5B89\u5168\u958B\u555F\u6307\u5B9A\u7684\u52A0\u5BC6\u5099\u4EFD\u5EAB\u3002",
    action: "\u78BA\u8A8D\u96F2\u7AEF\u5132\u5B58\u8207\u5099\u4EFD\u5BC6\u78BC\u8A2D\u5B9A\uFF0C\u52FF\u521D\u59CB\u5316\u8986\u84CB\u65E2\u6709\u5099\u4EFD\u5EAB\u3002"
  },
  BACKUP_INTEGRITY_FAILED: {
    displayCode: "\u5099-\u9A57-001",
    summary: "\u5099\u4EFD\u5B8C\u6574\u6027\u9A57\u8B49\u672A\u901A\u904E\u3002",
    action: "\u4FDD\u7559\u6B64\u6B21\u7D00\u9304\uFF0C\u505C\u6B62\u5C07\u5176\u8996\u70BA\u53EF\u9084\u539F\u5099\u4EFD\u4E26\u9032\u884C\u4EBA\u5DE5\u8ABF\u67E5\u3002"
  },
  BACKUP_RUNNER_INTERRUPTED: {
    displayCode: "\u5099-\u6642-001",
    summary: "\u57F7\u884C\u74B0\u5883\u5728\u5DE5\u4F5C\u5B8C\u6210\u524D\u4E2D\u65B7\u3002",
    action: "\u78BA\u8A8D\u6C92\u6709\u4ECD\u5728\u57F7\u884C\u7684\u5DE5\u4F5C\u5F8C\u91CD\u65B0\u555F\u52D5\u5099\u4EFD\u3002"
  },
  BACKUP_INTERNAL: {
    displayCode: "\u5099-\u672A-001",
    summary: "\u767C\u751F\u7121\u6CD5\u5B89\u5168\u5206\u985E\u7684\u5167\u90E8\u932F\u8AA4\u3002",
    action: "\u4F7F\u7528\u8FFD\u8E64\u7DE8\u865F\u67E5\u95B1\u53BB\u8B58\u5225\u5316\u4E8B\u4EF6\uFF0C\u518D\u9032\u884C\u4EBA\u5DE5\u8A3A\u65B7\u3002"
  }
};
function isBackupMode(value) {
  return typeof value === "string" && BACKUP_MODES.includes(value);
}
__name(isBackupMode, "isBackupMode");
function isSafeErrorCode(value) {
  return typeof value === "string" && SAFE_ERROR_CODES.includes(value);
}
__name(isSafeErrorCode, "isSafeErrorCode");
function isSafeErrorDetail(value) {
  return typeof value === "string" && SAFE_ERROR_DETAILS.includes(value);
}
__name(isSafeErrorDetail, "isSafeErrorDetail");
function isBackupComponent(value) {
  return typeof value === "string" && BACKUP_COMPONENTS.includes(value);
}
__name(isBackupComponent, "isBackupComponent");
function isUuid(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
}
__name(isUuid, "isUuid");

// src/security.ts
import { scrypt as nodeScrypt } from "node:crypto";
var EXPECTED_ORIGIN = "https://backuplook.example.com";
var SESSION_COOKIE_NAME = "__Host-backuplook_session";
var SCRYPT_N = 2 ** 15;
var SCRYPT_R = 8;
var SCRYPT_P = 3;
var SCRYPT_MAXMEM = 64 * 1024 * 1024;
var PASSWORD_MIN_CODE_POINTS = 15;
var PASSWORD_MAX_CODE_POINTS = 128;
var PASSWORD_MAX_UTF8_BYTES = 512;
var SESSION_IDLE_MS = 5 * 60 * 1e3;
var SESSION_TOUCH_INTERVAL_MS = 60 * 1e3;
var SESSION_ABSOLUTE_MS = 8 * 60 * 60 * 1e3;
var BOOTSTRAP_SESSION_ABSOLUTE_MS = 10 * 60 * 1e3;
var THROTTLE_WINDOW_MS = 15 * 60 * 1e3;
var ANONYMOUS_CSRF_BUCKET_MS = 5 * 60 * 1e3;
var MAX_BOOTSTRAP_LIFETIME_MS = 24 * 60 * 60 * 1e3;
var COMMON_PASSWORDS = /* @__PURE__ */ new Set([
  "123456789012345",
  "adminadminadmin",
  "password123456",
  "passwordpassword",
  "qwertyuiop12345",
  "backupadminbackupadmin"
]);
var encoder = new TextEncoder();
var decoder = new TextDecoder("utf-8", { fatal: true });
function hasExactKeys(value, expectedKeys) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const actual = Object.keys(value).sort();
  const expected = [...expectedKeys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}
__name(hasExactKeys, "hasExactKeys");
function normalizePassword(value) {
  return value.normalize("NFC");
}
__name(normalizePassword, "normalizePassword");
function validateNewPassword(value) {
  if (typeof value !== "string") {
    return { ok: false };
  }
  const normalized = normalizePassword(value);
  const characters = Array.from(normalized);
  const codePoints = characters.length;
  const byteLength = encoder.encode(normalized).byteLength;
  const canonical = normalized.toLowerCase();
  if (codePoints < PASSWORD_MIN_CODE_POINTS || codePoints > PASSWORD_MAX_CODE_POINTS || byteLength > PASSWORD_MAX_UTF8_BYTES || normalized.trim().length === 0 || new Set(characters).size === 1 || COMMON_PASSWORDS.has(canonical)) {
    return { ok: false };
  }
  return { ok: true, normalized };
}
__name(validateNewPassword, "validateNewPassword");
function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}
__name(bytesToBase64Url, "bytesToBase64Url");
function base64UrlToBytes(value, expectedLength) {
  if (typeof value !== "string" || value.length === 0 || !/^[A-Za-z0-9_-]+$/u.test(value) || value.length % 4 === 1) {
    return null;
  }
  try {
    const standard = value.replaceAll("-", "+").replaceAll("_", "/");
    const padded = standard.padEnd(Math.ceil(standard.length / 4) * 4, "=");
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    if (bytesToBase64Url(bytes) !== value) {
      return null;
    }
    if (expectedLength !== void 0 && bytes.byteLength !== expectedLength) {
      return null;
    }
    return bytes;
  } catch {
    return null;
  }
}
__name(base64UrlToBytes, "base64UrlToBytes");
function utf8(value) {
  return encoder.encode(value);
}
__name(utf8, "utf8");
function decodeUtf8(bytes) {
  try {
    return decoder.decode(bytes);
  } catch {
    return null;
  }
}
__name(decodeUtf8, "decodeUtf8");
function cloneArrayBuffer(bytes) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}
__name(cloneArrayBuffer, "cloneArrayBuffer");
function bytesFromUnknown(value, expectedLength) {
  if (Array.isArray(value)) {
    if (value.length !== expectedLength) {
      return null;
    }
    const bytes = new Uint8Array(expectedLength);
    for (let index = 0; index < expectedLength; index += 1) {
      if (!Object.hasOwn(value, index)) {
        return null;
      }
      const byte = value[index];
      if (typeof byte !== "number" || !Number.isSafeInteger(byte) || byte < 0 || byte > 255) {
        return null;
      }
      bytes[index] = byte;
    }
    return bytes;
  }
  if (value instanceof ArrayBuffer) {
    const bytes = new Uint8Array(value);
    return bytes.byteLength === expectedLength ? new Uint8Array(bytes) : null;
  }
  if (ArrayBuffer.isView(value)) {
    const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    return bytes.byteLength === expectedLength ? new Uint8Array(bytes) : null;
  }
  return null;
}
__name(bytesFromUnknown, "bytesFromUnknown");
function concatBytes(parts) {
  const length = parts.reduce((total, part) => total + part.byteLength, 0);
  const combined = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    combined.set(part, offset);
    offset += part.byteLength;
  }
  return combined;
}
__name(concatBytes, "concatBytes");
function constantTimeEqual(left, right) {
  if (left.byteLength !== right.byteLength) {
    return false;
  }
  let difference = 0;
  for (let index = 0; index < left.byteLength; index += 1) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return difference === 0;
}
__name(constantTimeEqual, "constantTimeEqual");
function timingSafeEqual(left, right) {
  if (left.byteLength !== right.byteLength) {
    return false;
  }
  const cloudflareSubtle = crypto.subtle;
  if (typeof cloudflareSubtle.timingSafeEqual === "function") {
    return cloudflareSubtle.timingSafeEqual(
      cloneArrayBuffer(left),
      cloneArrayBuffer(right)
    );
  }
  return constantTimeEqual(left, right);
}
__name(timingSafeEqual, "timingSafeEqual");
async function importHmacSecret(secret) {
  const bytes = base64UrlToBytes(secret, 32);
  if (bytes === null) {
    throw new Error("invalid secret binding");
  }
  return crypto.subtle.importKey(
    "raw",
    cloneArrayBuffer(bytes),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
}
__name(importHmacSecret, "importHmacSecret");
async function hmacSha256(key, ...parts) {
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    cloneArrayBuffer(concatBytes(parts))
  );
  return new Uint8Array(signature);
}
__name(hmacSha256, "hmacSha256");
async function derivePasswordVerifier(password, pepperKey, salt, n = SCRYPT_N, r = SCRYPT_R, p = SCRYPT_P, maxmem = SCRYPT_MAXMEM) {
  if (salt.byteLength !== 16 || n !== SCRYPT_N || r !== SCRYPT_R || p !== SCRYPT_P || maxmem !== SCRYPT_MAXMEM) {
    throw new Error("invalid password derivation parameters");
  }
  const normalized = normalizePassword(password);
  const prehash = await hmacSha256(
    pepperKey,
    utf8("backuplook-password-scrypt-v1\0"),
    salt,
    utf8(normalized)
  );
  return new Promise((resolve, reject) => {
    nodeScrypt(
      prehash,
      salt,
      32,
      { N: n, r, p, maxmem },
      (error, derivedKey) => {
        if (error !== null) {
          reject(error);
          return;
        }
        resolve(new Uint8Array(derivedKey));
      }
    );
  });
}
__name(derivePasswordVerifier, "derivePasswordVerifier");
async function verifyPassword(password, pepperKey, salt, expectedVerifier, n = SCRYPT_N, r = SCRYPT_R, p = SCRYPT_P, maxmem = SCRYPT_MAXMEM) {
  const actual = await derivePasswordVerifier(
    password,
    pepperKey,
    salt,
    n,
    r,
    p,
    maxmem
  );
  return timingSafeEqual(actual, expectedVerifier);
}
__name(verifyPassword, "verifyPassword");
function parseBootstrapRecord(value) {
  let parsed;
  try {
    parsed = JSON.parse(value);
  } catch {
    return null;
  }
  if (!hasExactKeys(parsed, [
    "version",
    "scheme",
    "n",
    "r",
    "p",
    "maxmem",
    "salt",
    "verifier",
    "pepperVersion",
    "issuedAt",
    "notAfter"
  ]) || parsed.version !== 2 || parsed.scheme !== "scrypt-hmac-sha256-v1" || parsed.pepperVersion !== 2 || parsed.n !== SCRYPT_N || parsed.r !== SCRYPT_R || parsed.p !== SCRYPT_P || parsed.maxmem !== SCRYPT_MAXMEM || !isSafeInteger(parsed.issuedAt, 0) || !isSafeInteger(parsed.notAfter, 1) || parsed.notAfter <= parsed.issuedAt || parsed.notAfter - parsed.issuedAt > MAX_BOOTSTRAP_LIFETIME_MS) {
    return null;
  }
  const salt = base64UrlToBytes(parsed.salt, 16);
  const verifier = base64UrlToBytes(parsed.verifier, 32);
  if (salt === null || verifier === null) {
    return null;
  }
  return {
    version: 2,
    scheme: "scrypt-hmac-sha256-v1",
    n: parsed.n,
    r: parsed.r,
    p: parsed.p,
    maxmem: parsed.maxmem,
    salt,
    verifier,
    pepperVersion: 2,
    issuedAt: parsed.issuedAt,
    notAfter: parsed.notAfter
  };
}
__name(parseBootstrapRecord, "parseBootstrapRecord");
function isBootstrapUsable(record, now) {
  const clockSkewAllowanceMs = 5 * 60 * 1e3;
  return now >= record.issuedAt - clockSkewAllowanceMs && now < record.notAfter;
}
__name(isBootstrapUsable, "isBootstrapUsable");
function randomBytes(length) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}
__name(randomBytes, "randomBytes");
async function sessionLookup(sessionKey, rawToken) {
  return hmacSha256(sessionKey, utf8("backuplook-session-v1\0"), rawToken);
}
__name(sessionLookup, "sessionLookup");
async function sessionCsrfToken(csrfKey, tokenLookup, credentialVersion) {
  const token = await hmacSha256(
    csrfKey,
    utf8("backuplook-session-csrf-v1\0"),
    tokenLookup,
    utf8(`\0${credentialVersion}`)
  );
  return bytesToBase64Url(token);
}
__name(sessionCsrfToken, "sessionCsrfToken");
async function anonymousCsrfForBucket(csrfKey, bucket) {
  return hmacSha256(
    csrfKey,
    utf8("backuplook-anonymous-csrf-v1\0"),
    utf8(String(bucket))
  );
}
__name(anonymousCsrfForBucket, "anonymousCsrfForBucket");
async function anonymousCsrfToken(csrfKey, now) {
  const bucket = Math.floor(now / ANONYMOUS_CSRF_BUCKET_MS);
  return bytesToBase64Url(await anonymousCsrfForBucket(csrfKey, bucket));
}
__name(anonymousCsrfToken, "anonymousCsrfToken");
async function verifyAnonymousCsrfToken(supplied, csrfKey, now) {
  const suppliedBytes = base64UrlToBytes(supplied, 32);
  if (suppliedBytes === null) {
    return false;
  }
  const currentBucket = Math.floor(now / ANONYMOUS_CSRF_BUCKET_MS);
  const current = await anonymousCsrfForBucket(csrfKey, currentBucket);
  if (timingSafeEqual(suppliedBytes, current)) {
    return true;
  }
  const previous = await anonymousCsrfForBucket(csrfKey, currentBucket - 1);
  return timingSafeEqual(suppliedBytes, previous);
}
__name(verifyAnonymousCsrfToken, "verifyAnonymousCsrfToken");
async function verifySessionCsrfToken(supplied, csrfKey, tokenLookup, credentialVersion) {
  const suppliedBytes = base64UrlToBytes(supplied, 32);
  if (suppliedBytes === null) {
    return false;
  }
  const expected = base64UrlToBytes(
    await sessionCsrfToken(csrfKey, tokenLookup, credentialVersion),
    32
  );
  return expected !== null && timingSafeEqual(suppliedBytes, expected);
}
__name(verifySessionCsrfToken, "verifySessionCsrfToken");
function validateMutationMetadata(headers, expectedOrigin = EXPECTED_ORIGIN) {
  if (headers.get("Origin") !== expectedOrigin) {
    return { ok: false, reason: "origin" };
  }
  if (headers.get("Sec-Fetch-Site")?.toLowerCase() === "cross-site") {
    return { ok: false, reason: "fetch_site" };
  }
  const contentType = headers.get("Content-Type");
  const mediaType = contentType?.split(";", 1)[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    return { ok: false, reason: "content_type" };
  }
  return { ok: true };
}
__name(validateMutationMetadata, "validateMutationMetadata");
function parseSessionCookie(cookieHeader) {
  if (cookieHeader === null) {
    return null;
  }
  const matches = cookieHeader.split(";").map((part) => part.trim()).filter((part) => part.startsWith(`${SESSION_COOKIE_NAME}=`));
  if (matches.length !== 1) {
    return null;
  }
  const value = matches[0]?.slice(SESSION_COOKIE_NAME.length + 1);
  return base64UrlToBytes(value, 32);
}
__name(parseSessionCookie, "parseSessionCookie");
function serializeSessionCookie(rawToken, maxAgeSeconds = Math.floor(SESSION_ABSOLUTE_MS / 1e3)) {
  if (rawToken.byteLength !== 32) {
    throw new Error("invalid session token length");
  }
  if (!Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds < 1) {
    throw new Error("invalid session cookie lifetime");
  }
  return `${SESSION_COOKIE_NAME}=${bytesToBase64Url(rawToken)}; Path=/; Max-Age=${maxAgeSeconds}; Secure; HttpOnly; SameSite=Strict`;
}
__name(serializeSessionCookie, "serializeSessionCookie");
function clearSessionCookie() {
  return `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict`;
}
__name(clearSessionCookie, "clearSessionCookie");
function securityHeaders() {
  return {
    "Cache-Control": "no-store, private",
    "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Referrer-Policy": "no-referrer",
    "Strict-Transport-Security": "max-age=31536000",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY"
  };
}
__name(securityHeaders, "securityHeaders");
function isSafeInteger(value, minimum = 0) {
  return Number.isSafeInteger(value) && value >= minimum;
}
__name(isSafeInteger, "isSafeInteger");

// src/presentation.ts
var JOB_SELECT = `
  id,
  mode,
  status,
  phase,
  revision,
  requested_at,
  started_at,
  completed_at,
  last_heartbeat_at,
  integrity_verified,
  snapshots_created,
  bytes_processed,
  bytes_added,
  repository_bytes,
  safe_error_code,
  safe_error_detail,
  current_component,
  safe_error_component,
  safe_error_phase,
  trace_id
`;
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
__name(isRecord, "isRecord");
function isJobStatus(value) {
  return typeof value === "string" && JOB_STATUSES.includes(value);
}
__name(isJobStatus, "isJobStatus");
function isJobPhase(value) {
  return typeof value === "string" && JOB_PHASES.includes(value);
}
__name(isJobPhase, "isJobPhase");
function nullableNonnegativeInteger(value) {
  if (value === null) {
    return null;
  }
  return isSafeInteger(value, 0) ? value : void 0;
}
__name(nullableNonnegativeInteger, "nullableNonnegativeInteger");
function sanitizeJobRow(row) {
  if (!isRecord(row)) {
    return null;
  }
  const startedAt = nullableNonnegativeInteger(row.started_at);
  const completedAt = nullableNonnegativeInteger(row.completed_at);
  const lastHeartbeatAt = nullableNonnegativeInteger(row.last_heartbeat_at);
  const bytesProcessed = nullableNonnegativeInteger(row.bytes_processed);
  const bytesAdded = nullableNonnegativeInteger(row.bytes_added);
  const repositoryBytes = nullableNonnegativeInteger(row.repository_bytes);
  if (!isUuid(row.id) || !isBackupMode(row.mode) || !isJobStatus(row.status) || !isJobPhase(row.phase) || !isSafeInteger(row.revision, 0) || !isSafeInteger(row.requested_at, 0) || startedAt === void 0 || completedAt === void 0 || lastHeartbeatAt === void 0 || row.integrity_verified !== 0 && row.integrity_verified !== 1 || !isSafeInteger(row.snapshots_created, 0) || bytesProcessed === void 0 || bytesAdded === void 0 || repositoryBytes === void 0) {
    return null;
  }
  let error = null;
  if (row.safe_error_code !== null) {
    const safeErrorComponent = row.safe_error_component === null ? null : isBackupComponent(row.safe_error_component) ? row.safe_error_component : void 0;
    if (!isSafeErrorCode(row.safe_error_code) || row.safe_error_phase !== null && !isJobPhase(row.safe_error_phase) || safeErrorComponent === void 0) {
      return null;
    }
    if (row.safe_error_detail !== null && (!isSafeErrorDetail(row.safe_error_detail) || row.safe_error_code !== "BACKUP_SOURCE_READ_FAILED")) {
      return null;
    }
    const basePresentation = row.safe_error_detail !== null ? SAFE_ERROR_DETAIL_PRESENTATION[row.safe_error_detail] : SAFE_ERROR_PRESENTATION[row.safe_error_code];
    const componentLabel = safeErrorComponent === null ? null : BACKUP_COMPONENT_PRESENTATION[safeErrorComponent];
    const presentation = componentLabel !== null && (row.safe_error_code === "BACKUP_SOURCE_READ_FAILED" || row.safe_error_code === "BACKUP_DATABASE_EXPORT_FAILED") ? {
      displayCode: basePresentation.displayCode,
      summary: `${componentLabel}\u672A\u80FD\u5B8C\u6574\u8B80\u53D6\u3002`,
      action: `\u5931\u6557\u5DF2\u5B9A\u4F4D\u5728\u300C${componentLabel}\u300D\uFF1B\u8ACB\u4F9D\u6B64\u5143\u4EF6\u6AA2\u67E5\u4F86\u6E90\u547D\u4EE4\u6216\u9023\u7DDA\uFF0C\u4E0D\u8981\u91CD\u8A66\u5176\u4ED6\u7121\u95DC\u5340\u6BB5\u3002`
    } : basePresentation;
    error = {
      code: row.safe_error_code,
      phase: row.safe_error_phase,
      displayCode: presentation.displayCode,
      summary: presentation.summary,
      action: presentation.action,
      component: safeErrorComponent === null ? null : {
        code: safeErrorComponent,
        label: BACKUP_COMPONENT_PRESENTATION[safeErrorComponent]
      }
    };
  } else if (row.safe_error_detail !== null || row.safe_error_component !== null || row.safe_error_phase !== null) {
    return null;
  }
  const integrityVerified = row.integrity_verified === 1;
  if (row.current_component !== null && !isBackupComponent(row.current_component)) {
    return null;
  }
  const effectiveStatus = row.status === "succeeded" && !integrityVerified ? "uncertain" : row.status;
  return {
    id: row.id,
    mode: row.mode,
    status: effectiveStatus,
    phase: row.phase,
    requestedAt: row.requested_at,
    startedAt,
    completedAt,
    lastHeartbeatAt,
    integrityVerified,
    snapshotsCreated: row.snapshots_created,
    bytesProcessed,
    bytesAdded,
    repositoryBytes,
    currentComponent: row.current_component === null ? null : {
      code: row.current_component,
      label: BACKUP_COMPONENT_PRESENTATION[row.current_component]
    },
    error,
    traceId: isUuid(row.trace_id) ? row.trace_id : null
  };
}
__name(sanitizeJobRow, "sanitizeJobRow");
function sanitizeStorageRow(row) {
  if (!isRecord(row)) {
    return null;
  }
  const totalBytes = nullableNonnegativeInteger(row.total_bytes);
  const usedBytes = nullableNonnegativeInteger(row.used_bytes);
  const freeBytes = nullableNonnegativeInteger(row.free_bytes);
  const backupBytes = nullableNonnegativeInteger(row.backup_bytes);
  if (!isSafeInteger(row.observed_at, 0) || totalBytes === void 0 || usedBytes === void 0 || freeBytes === void 0 || backupBytes === void 0) {
    return null;
  }
  let error = null;
  if (row.safe_error_code !== null) {
    if (!isSafeErrorCode(row.safe_error_code)) {
      return null;
    }
    const presentation = SAFE_ERROR_PRESENTATION[row.safe_error_code];
    error = {
      code: row.safe_error_code,
      displayCode: presentation.displayCode,
      summary: presentation.summary,
      action: presentation.action
    };
  }
  return {
    observedAt: row.observed_at,
    totalBytes,
    usedBytes,
    freeBytes,
    backupBytes,
    error
  };
}
__name(sanitizeStorageRow, "sanitizeStorageRow");
function encodeBackupCursor(cursor) {
  if (!isSafeInteger(cursor.requestedAt, 0) || !isUuid(cursor.id)) {
    throw new Error("invalid backup cursor");
  }
  return bytesToBase64Url(
    utf8(JSON.stringify({ t: cursor.requestedAt, id: cursor.id }))
  );
}
__name(encodeBackupCursor, "encodeBackupCursor");
function decodeBackupCursor(value) {
  if (value.length > 256) {
    return null;
  }
  const bytes = base64UrlToBytes(value);
  if (bytes === null) {
    return null;
  }
  const text = decodeUtf8(bytes);
  if (text === null) {
    return null;
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!hasExactKeys(parsed, ["t", "id"]) || !isSafeInteger(parsed.t, 0) || !isUuid(parsed.id)) {
    return null;
  }
  return { requestedAt: parsed.t, id: parsed.id };
}
__name(decodeBackupCursor, "decodeBackupCursor");
function parseBackupListFilters(searchParams) {
  const allowed = /* @__PURE__ */ new Set(["limit", "cursor", "status", "mode"]);
  for (const [key] of searchParams) {
    if (!allowed.has(key) || searchParams.getAll(key).length !== 1) {
      return null;
    }
  }
  const rawLimit = searchParams.get("limit");
  const limit = rawLimit === null ? 20 : Number(rawLimit);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || rawLimit !== null && !/^[1-9][0-9]{0,2}$/u.test(rawLimit)) {
    return null;
  }
  const rawCursor = searchParams.get("cursor");
  const cursor = rawCursor === null ? null : decodeBackupCursor(rawCursor);
  if (rawCursor !== null && cursor === null) {
    return null;
  }
  const rawStatus = searchParams.get("status");
  if (rawStatus !== null && !isJobStatus(rawStatus)) {
    return null;
  }
  const rawMode = searchParams.get("mode");
  if (rawMode !== null && !isBackupMode(rawMode)) {
    return null;
  }
  return {
    limit,
    cursor,
    status: rawStatus,
    mode: rawMode
  };
}
__name(parseBackupListFilters, "parseBackupListFilters");

// src/index.ts
var SafeInternalFailure = class extends Error {
  static {
    __name(this, "SafeInternalFailure");
  }
  safeCode;
  constructor(safeCode) {
    super("safe internal failure");
    this.name = "SafeInternalFailure";
    this.safeCode = safeCode;
  }
};
function safeInternalFailureCode(error) {
  return error instanceof SafeInternalFailure ? error.safeCode : "PANEL_INTERNAL_UNCLASSIFIED";
}
__name(safeInternalFailureCode, "safeInternalFailureCode");
var PUBLIC_ERROR_MESSAGES = {
  REQUEST_INVALID: "\u8ACB\u6C42\u683C\u5F0F\u7121\u6548\u3002",
  REQUEST_CONTENT_TYPE: "\u6B64\u7AEF\u9EDE\u53EA\u63A5\u53D7 JSON \u683C\u5F0F\u3002",
  AUTH_INVALID: "\u767B\u5165\u5931\u6557\u3002\u8ACB\u6AA2\u67E5\u8F38\u5165\u5F8C\u91CD\u8A66\u3002",
  AUTH_RATE_LIMITED: "\u767B\u5165\u5617\u8A66\u904E\u65BC\u983B\u7E41\uFF0C\u8ACB\u7A0D\u5F8C\u518D\u8A66\u3002",
  AUTH_SESSION_REQUIRED: "\u5DE5\u4F5C\u968E\u6BB5\u5DF2\u5931\u6548\uFF0C\u8ACB\u91CD\u65B0\u767B\u5165\u3002",
  AUTH_FORBIDDEN: "\u76EE\u524D\u7684\u5DE5\u4F5C\u968E\u6BB5\u7121\u6CD5\u57F7\u884C\u6B64\u64CD\u4F5C\u3002",
  AUTH_PASSWORD_CHANGE_REQUIRED: "\u5FC5\u9808\u5148\u5B8C\u6210\u5BC6\u78BC\u8B8A\u66F4\u3002",
  AUTH_PASSWORD_POLICY: "\u65B0\u5BC6\u78BC\u4E0D\u7B26\u5408\u5B89\u5168\u898F\u5247\u6216\u8207\u521D\u59CB\u5BC6\u78BC\u76F8\u540C\u3002",
  AUTH_CSRF_REJECTED: "\u8ACB\u6C42\u4F86\u6E90\u9A57\u8B49\u5931\u6557\uFF0C\u8ACB\u91CD\u65B0\u6574\u7406\u5F8C\u518D\u8A66\u3002",
  BACKUP_BUSY: "\u5DF2\u6709\u5099\u4EFD\u5DE5\u4F5C\u6B63\u5728\u57F7\u884C\u3002",
  BACKUP_INVALID: "\u5099\u4EFD\u8ACB\u6C42\u7121\u6548\u3002",
  RUNNER_UNAVAILABLE: "\u5099\u4EFD\u57F7\u884C\u74B0\u5883\u76EE\u524D\u7121\u6CD5\u5B89\u5168\u56DE\u61C9\u3002",
  RESTORE_BUSY: "\u5DF2\u6709\u9084\u539F\u5DE5\u4F5C\u6B63\u5728\u57F7\u884C\u3002",
  RESTORE_INVALID: "\u9084\u539F\u76EE\u6A19\u8CC7\u6599\u683C\u5F0F\u7121\u6548\u3002",
  RESTORE_BACKUP_UNAVAILABLE: "\u76EE\u524D\u6C92\u6709\u53EF\u4F9B\u81EA\u52D5\u9084\u539F\u7684\u6210\u529F\u5099\u4EFD\u6279\u6B21\u3002",
  NOT_FOUND: "\u627E\u4E0D\u5230\u6307\u5B9A\u8CC7\u6599\u3002",
  METHOD_NOT_ALLOWED: "\u6B64\u7AEF\u9EDE\u4E0D\u63A5\u53D7\u8A72\u8ACB\u6C42\u65B9\u6CD5\u3002",
  INTERNAL_ERROR: "\u7CFB\u7D71\u66AB\u6642\u7121\u6CD5\u5B89\u5168\u5B8C\u6210\u8ACB\u6C42\u3002"
};
var MAX_JSON_BODY_BYTES = 8 * 1024;
var FIXED_USERNAME = "admin";
var DUMMY_PASSWORD = "invalid-password-placeholder";
var RESTORE_CONFIRMATION = "\u958B\u59CB\u81EA\u52D5\u9084\u539F";
var RESTORE_AGENT_VERSION = "20260826-v1";
function jsonResponse(body, status = 200, additionalHeaders) {
  const headers = new Headers(additionalHeaders);
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(body), { status, headers });
}
__name(jsonResponse, "jsonResponse");
function errorResponse(code, status, requestId2, additionalHeaders) {
  return jsonResponse(
    {
      code,
      message: PUBLIC_ERROR_MESSAGES[code],
      requestId: requestId2
    },
    status,
    additionalHeaders
  );
}
__name(errorResponse, "errorResponse");
function withSecurityHeaders(response) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(securityHeaders())) {
    headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}
__name(withSecurityHeaders, "withSecurityHeaders");
function requestId() {
  return crypto.randomUUID();
}
__name(requestId, "requestId");
function safeRouteLabel(pathname) {
  if (pathname === "/api/session") return "api_session";
  if (pathname === "/api/login") return "api_login";
  if (pathname === "/api/password/change") return "api_password_change";
  if (pathname === "/api/logout") return "api_logout";
  if (pathname === "/api/dashboard") return "api_dashboard";
  if (pathname === "/api/vps/status") return "api_vps_status";
  if (pathname === "/api/restores/status") return "api_restore_status";
  if (pathname === "/api/restores") return "api_restores";
  if (pathname === "/api/backups") return "api_backups";
  if (/^\/api\/backups\/[^/]+$/u.test(pathname)) return "api_backup_detail";
  if (pathname.startsWith("/api/")) return "api_unknown";
  return "asset";
}
__name(safeRouteLabel, "safeRouteLabel");
var VPS_STATUS_COMPONENTS = /* @__PURE__ */ new Set([
  "repository_open",
  "pre_health",
  "pre_observation",
  "system_inventory",
  "docker_inventory",
  "journal_tail",
  "databases",
  "docker_volumes",
  "docker_containers",
  "docker_images",
  "root_filesystem",
  "post_state",
  "verification"
]);
var RESTORE_PHASES = [
  "accepted",
  "connecting_ssh",
  "installing_agent",
  "repository",
  "system_settings",
  "docker",
  "services",
  "completed"
];
var RESTORE_ERROR_CODES = [
  "RESTORE_CONNECT_TIMEOUT",
  "RESTORE_AUTH_REJECTED",
  "RESTORE_SUDO_REQUIRED",
  "RESTORE_TARGET_NOT_CLEAN",
  "RESTORE_AGENT_INSTALL_FAILED",
  "RESTORE_REPOSITORY_UNAVAILABLE",
  "RESTORE_SNAPSHOT_MISSING",
  "RESTORE_DOCKER_FAILED",
  "RESTORE_SERVICE_FAILED",
  "RESTORE_INTERNAL"
];
function isRestorePhase(value) {
  return typeof value === "string" && RESTORE_PHASES.includes(value);
}
__name(isRestorePhase, "isRestorePhase");
function isRestoreErrorCode(value) {
  return typeof value === "string" && RESTORE_ERROR_CODES.includes(value);
}
__name(isRestoreErrorCode, "isRestoreErrorCode");
function sanitizeRestoreRow(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const row = value;
  const startedAt = row.started_at === null ? null : row.started_at;
  const completedAt = row.completed_at === null ? null : row.completed_at;
  const lastHeartbeatAt = row.last_heartbeat_at === null ? null : row.last_heartbeat_at;
  if (!isUuid(row.id) || row.status !== "starting" && row.status !== "restoring" && row.status !== "succeeded" && row.status !== "partial" && row.status !== "failed" || !isRestorePhase(row.phase) || typeof row.target_host !== "string" || !/^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/u.test(row.target_host) || !isSafeInteger(row.target_port, 1) || row.target_port > 65535 || typeof row.target_username !== "string" || !/^[a-z_][a-z0-9_-]{0,31}$/u.test(row.target_username) || !isSafeInteger(row.requested_at, 0) || startedAt !== null && !isSafeInteger(startedAt, 0) || completedAt !== null && !isSafeInteger(completedAt, 0) || lastHeartbeatAt !== null && !isSafeInteger(lastHeartbeatAt, 0) || !isSafeInteger(row.services_restored, 0) || !isSafeInteger(row.services_failed, 0) || !isSafeInteger(row.settings_skipped, 0) || row.safe_error_code !== null && !isRestoreErrorCode(row.safe_error_code) || typeof row.agent_version !== "string" || row.agent_version.length < 1 || row.agent_version.length > 64) {
    return null;
  }
  return {
    id: row.id,
    status: row.status,
    phase: row.phase,
    target: `${row.target_host}:${row.target_port}`,
    username: row.target_username,
    requestedAt: row.requested_at,
    startedAt,
    completedAt,
    lastHeartbeatAt,
    servicesRestored: row.services_restored,
    servicesFailed: row.services_failed,
    settingsSkipped: row.settings_skipped,
    safeErrorCode: row.safe_error_code,
    agentVersion: row.agent_version
  };
}
__name(sanitizeRestoreRow, "sanitizeRestoreRow");
var RESTORE_SELECT = `
  id,
  status,
  phase,
  target_host,
  target_port,
  target_username,
  requested_at,
  started_at,
  completed_at,
  last_heartbeat_at,
  services_restored,
  services_failed,
  settings_skipped,
  safe_error_code,
  agent_version
`;
async function sha256(value) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", cloneArrayBuffer(utf8(value))));
}
__name(sha256, "sha256");
function authorizeVpsStatus(request, env) {
  const authorization = request.headers.get("Authorization");
  const prefix = "Bearer ";
  if (authorization === null || !authorization.startsWith(prefix) || env.VPS_STATUS_TOKEN.length !== 64) {
    return false;
  }
  const token = authorization.slice(prefix.length);
  return token.length === 64 && timingSafeEqual(utf8(token), utf8(env.VPS_STATUS_TOKEN));
}
__name(authorizeVpsStatus, "authorizeVpsStatus");
async function handleVpsStatus(request, env, now, id) {
  if (!authorizeVpsStatus(request, env)) {
    return errorResponse("NOT_FOUND", 404, id);
  }
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) {
    return errorResponse("REQUEST_CONTENT_TYPE", 415, id);
  }
  const body = await readJsonBody(request);
  const vpsStatusKeys = [
    "runId",
    "status",
    "phase",
    "startedAt",
    "completedAt",
    "snapshotsCreated",
    "currentComponent",
    "storageTotalBytes",
    "storageUsedBytes",
    "storageFreeBytes"
  ];
  const hasRepositoryRunId = hasExactKeys(body, [...vpsStatusKeys, "repositoryRunId"]);
  if (!hasRepositoryRunId && !hasExactKeys(body, vpsStatusKeys)) {
    return errorResponse("REQUEST_INVALID", 400, id);
  }
  const allStorageNull = body.storageTotalBytes === null && body.storageUsedBytes === null && body.storageFreeBytes === null;
  if (!isUuid(body.runId) || hasRepositoryRunId && (typeof body.repositoryRunId !== "string" || !/^[A-Za-z0-9._-]{1,128}$/u.test(body.repositoryRunId)) || body.status !== "running" && body.status !== "succeeded" && body.status !== "failed" || body.phase !== "collecting" && body.phase !== "uploading" && body.phase !== "verifying" && body.phase !== "completed" || !isSafeInteger(body.startedAt, 0) || body.completedAt !== null && !isSafeInteger(body.completedAt, body.startedAt) || !isSafeInteger(body.snapshotsCreated, 0) || typeof body.currentComponent !== "string" || !VPS_STATUS_COMPONENTS.has(body.currentComponent) || body.status === "running" && body.completedAt !== null || body.status !== "running" && body.completedAt === null || body.status === "succeeded" && body.phase !== "completed" || now + 5 * 60 * 1e3 < body.startedAt || body.completedAt !== null && now + 5 * 60 * 1e3 < body.completedAt) {
    return errorResponse("REQUEST_INVALID", 400, id);
  }
  let storageTotalBytes = null;
  let storageUsedBytes = null;
  let storageFreeBytes = null;
  if (!allStorageNull) {
    if (!isSafeInteger(body.storageTotalBytes, 1) || !isSafeInteger(body.storageUsedBytes, 0) || !isSafeInteger(body.storageFreeBytes, 0) || body.storageUsedBytes > body.storageTotalBytes || body.storageFreeBytes > body.storageTotalBytes || body.storageUsedBytes !== body.storageTotalBytes - body.storageFreeBytes || body.status !== "succeeded") {
      return errorResponse("REQUEST_INVALID", 400, id);
    }
    storageTotalBytes = body.storageTotalBytes;
    storageUsedBytes = body.storageUsedBytes;
    storageFreeBytes = body.storageFreeBytes;
  }
  const isRunning = body.status === "running";
  const isSucceeded = body.status === "succeeded";
  const repositoryRunId = hasRepositoryRunId ? body.repositoryRunId : new Date(body.startedAt).toISOString().replace(/[-:]/gu, "").replace(/\.\d{3}Z$/u, "Z");
  const safeErrorCode = body.status === "failed" ? "BACKUP_INTERNAL" : null;
  const safeErrorPhase = body.status === "failed" ? body.phase : null;
  const safeErrorComponent = body.status === "failed" ? body.currentComponent : null;
  const results = await env.DB.batch([
    env.DB.prepare(
      `UPDATE backup_jobs
       SET status = 'interrupted',
           phase = 'completed',
           revision = revision + 1,
           completed_at = ?1,
           last_heartbeat_at = ?1,
           active_slot = NULL,
           safe_error_code = 'BACKUP_RUNNER_INTERRUPTED',
           safe_error_detail = NULL,
           safe_error_phase = phase,
           safe_error_component = current_component
       WHERE id <> ?2
         AND status IN ('queued', 'starting', 'running', 'uncertain')
         AND requested_at < ?3`
    ).bind(now, body.runId, body.startedAt),
    env.DB.prepare(
      `INSERT INTO backup_jobs (
         id,
         request_nonce,
         mode,
         status,
         phase,
         active_slot,
         revision,
         requested_at,
         started_at,
         completed_at,
         last_heartbeat_at,
         integrity_verified,
         snapshots_created,
         bytes_processed,
         bytes_added,
         repository_bytes,
         safe_error_code,
         safe_error_detail,
         current_component,
         safe_error_component,
         safe_error_phase,
         trace_id,
         repository_run_id
       ) VALUES (
         ?1, ?2, 'incremental', ?3, ?4, NULL, 1, ?5, ?5, ?6, ?7,
         ?8, ?9, NULL, NULL, NULL, ?10, NULL, ?11, ?12, ?13, ?1, ?14
       )
       ON CONFLICT(id) DO UPDATE SET
         status = excluded.status,
         phase = excluded.phase,
         revision = backup_jobs.revision + 1,
         completed_at = excluded.completed_at,
         last_heartbeat_at = excluded.last_heartbeat_at,
         integrity_verified = excluded.integrity_verified,
         snapshots_created = excluded.snapshots_created,
         safe_error_code = excluded.safe_error_code,
         safe_error_detail = NULL,
         current_component = excluded.current_component,
         safe_error_component = excluded.safe_error_component,
         safe_error_phase = excluded.safe_error_phase,
         repository_run_id = excluded.repository_run_id
       WHERE backup_jobs.status IN ('queued', 'starting', 'running', 'uncertain')
          OR backup_jobs.status = excluded.status`
    ).bind(
      body.runId,
      `vps-direct:${body.runId}`,
      body.status,
      body.phase,
      body.startedAt,
      body.completedAt,
      isRunning ? now : body.completedAt,
      isSucceeded ? 1 : 0,
      body.snapshotsCreated,
      safeErrorCode,
      body.currentComponent,
      safeErrorComponent,
      safeErrorPhase,
      repositoryRunId
    ),
    env.DB.prepare(
      `INSERT INTO storage_observations (
         observed_at,
         total_bytes,
         used_bytes,
         free_bytes,
         backup_bytes,
         is_current,
         safe_error_code
       )
       SELECT ?1, ?2, ?3, ?4, NULL, 0, NULL
       WHERE ?2 IS NOT NULL
         AND NOT EXISTS (
           SELECT 1
           FROM storage_observations
           WHERE observed_at = ?1
             AND total_bytes = ?2
             AND used_bytes = ?3
             AND free_bytes = ?4
             AND safe_error_code IS NULL
         )`
    ).bind(
      body.completedAt ?? now,
      storageTotalBytes,
      storageUsedBytes,
      storageFreeBytes
    ),
    env.DB.prepare(
      `UPDATE storage_observations
       SET is_current = CASE
         WHEN observed_at = ?1
          AND total_bytes = ?2
          AND used_bytes = ?3
          AND free_bytes = ?4
          AND safe_error_code IS NULL
         THEN 1
         ELSE 0
       END
       WHERE ?2 IS NOT NULL`
    ).bind(
      body.completedAt ?? now,
      storageTotalBytes,
      storageUsedBytes,
      storageFreeBytes
    )
  ]);
  if (results.some((result) => !result.success)) {
    throw new Error("VPS status update failed");
  }
  return jsonResponse({ ok: true });
}
__name(handleVpsStatus, "handleVpsStatus");
async function handleRestoreStatus(request, env, now, id) {
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) {
    return errorResponse("REQUEST_CONTENT_TYPE", 415, id);
  }
  const authorization = request.headers.get("Authorization");
  if (authorization === null || !authorization.startsWith("Bearer ")) {
    return errorResponse("NOT_FOUND", 404, id);
  }
  const callbackToken = authorization.slice("Bearer ".length);
  if (!/^[A-Za-z0-9_-]{43}$/u.test(callbackToken)) {
    return errorResponse("NOT_FOUND", 404, id);
  }
  const body = await readJsonBody(request);
  if (!hasExactKeys(body, [
    "jobId",
    "event",
    "phase",
    "agentVersion",
    "servicesRestored",
    "servicesFailed",
    "settingsSkipped",
    "safeErrorCode"
  ]) || !isUuid(body.jobId) || body.event !== "started" && body.event !== "phase" && body.event !== "setting_skipped" && body.event !== "service_failed" && body.event !== "partial" && body.event !== "succeeded" && body.event !== "failed" || !isRestorePhase(body.phase) || body.agentVersion !== RESTORE_AGENT_VERSION || !isSafeInteger(body.servicesRestored, 0) || !isSafeInteger(body.servicesFailed, 0) || !isSafeInteger(body.settingsSkipped, 0) || body.safeErrorCode !== null && !isRestoreErrorCode(body.safeErrorCode) || body.event === "failed" && body.safeErrorCode === null || body.event === "succeeded" && body.servicesFailed !== 0 || (body.event === "partial" || body.event === "succeeded") && body.phase !== "completed") {
    return errorResponse("REQUEST_INVALID", 400, id);
  }
  const tokenHash = await sha256(callbackToken);
  const row = await env.DB.prepare(
    `SELECT ${RESTORE_SELECT}, callback_token_hash
     FROM restore_jobs
     WHERE id = ?1
       AND callback_token_hash = ?2
     LIMIT 1`
  ).bind(body.jobId, cloneArrayBuffer(tokenHash)).first();
  if (row === null) {
    return errorResponse("NOT_FOUND", 404, id);
  }
  const current = sanitizeRestoreRow(row);
  if (current === null) {
    throw new Error("invalid restore state");
  }
  if (current.status === "succeeded" || current.status === "partial" || current.status === "failed") {
    return jsonResponse({ ok: true });
  }
  if (body.servicesRestored < current.servicesRestored || body.servicesFailed < current.servicesFailed || body.settingsSkipped < current.settingsSkipped) {
    return errorResponse("REQUEST_INVALID", 400, id);
  }
  const currentRank = RESTORE_PHASES.indexOf(current.phase);
  const proposedRank = RESTORE_PHASES.indexOf(body.phase);
  const nextPhase = proposedRank >= currentRank ? body.phase : current.phase;
  const nextStatus = body.event === "succeeded" ? "succeeded" : body.event === "partial" ? "partial" : body.event === "failed" ? "failed" : "restoring";
  const terminal = nextStatus === "succeeded" || nextStatus === "partial" || nextStatus === "failed";
  const safeErrorCode = body.event === "failed" ? body.safeErrorCode : null;
  const result = await env.DB.prepare(
    `UPDATE restore_jobs
     SET status = ?1,
         phase = ?2,
         revision = revision + 1,
         started_at = COALESCE(started_at, ?3),
         completed_at = CASE WHEN ?4 = 1 THEN ?3 ELSE NULL END,
         last_heartbeat_at = ?3,
         active_slot = CASE WHEN ?4 = 1 THEN NULL ELSE active_slot END,
         services_restored = ?5,
         services_failed = ?6,
         settings_skipped = ?7,
         safe_error_code = ?8,
         agent_version = ?9
     WHERE id = ?10
       AND callback_token_hash = ?11
       AND status IN ('starting', 'restoring')`
  ).bind(
    nextStatus,
    nextPhase,
    now,
    terminal ? 1 : 0,
    body.servicesRestored,
    body.servicesFailed,
    body.settingsSkipped,
    safeErrorCode,
    body.agentVersion,
    body.jobId,
    cloneArrayBuffer(tokenHash)
  ).run();
  if (!result.success) {
    throw new Error("restore status update failed");
  }
  return jsonResponse({ ok: true });
}
__name(handleRestoreStatus, "handleRestoreStatus");
function validRestoreTargetBody(body) {
  return hasExactKeys(body, [
    "targetHost",
    "targetPort",
    "targetUsername",
    "targetPassword",
    "confirmation"
  ]) && typeof body.targetHost === "string" && /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/u.test(body.targetHost) && isSafeInteger(body.targetPort, 1) && body.targetPort <= 65535 && typeof body.targetUsername === "string" && /^[a-z_][a-z0-9_-]{0,31}$/u.test(body.targetUsername) && typeof body.targetPassword === "string" && body.targetPassword.length > 0 && utf8(body.targetPassword).byteLength <= 512 && !body.targetPassword.includes("\0") && !/[\r\n]/u.test(body.targetPassword) && body.confirmation === RESTORE_CONFIRMATION;
}
__name(validRestoreTargetBody, "validRestoreTargetBody");
async function handleRestoreStart(request, env, now, id) {
  const authorization = await requireMutationSession(request, env, now, id);
  if ("response" in authorization) {
    return authorization.response;
  }
  if (authorization.session.scope !== "admin") {
    return errorResponse("AUTH_PASSWORD_CHANGE_REQUIRED", 403, id);
  }
  const requestNonce = request.headers.get("Idempotency-Key");
  if (!isUuid(requestNonce)) {
    return errorResponse("RESTORE_INVALID", 400, id);
  }
  const body = await readJsonBody(request);
  if (!validRestoreTargetBody(body)) {
    return errorResponse("RESTORE_INVALID", 400, id);
  }
  if (!await refreshMutationSession(env, authorization.session, now)) {
    return errorResponse("AUTH_SESSION_REQUIRED", 401, id);
  }
  const existingRow = await env.DB.prepare(
    `SELECT ${RESTORE_SELECT}
     FROM restore_jobs
     WHERE request_nonce = ?1
     LIMIT 1`
  ).bind(requestNonce).first();
  if (existingRow !== null) {
    const existing = sanitizeRestoreRow(existingRow);
    if (existing === null) {
      throw new Error("invalid existing restore job");
    }
    return jsonResponse({ accepted: false, job: existing });
  }
  const [activeResult, backupResult] = await Promise.all([
    env.DB.prepare(
      `SELECT id FROM restore_jobs
       WHERE status IN ('starting', 'restoring')
       LIMIT 1`
    ).first(),
    env.DB.prepare(
      `SELECT id, repository_run_id
       FROM backup_jobs
       WHERE status = 'succeeded'
         AND integrity_verified = 1
         AND repository_run_id IS NOT NULL
       ORDER BY completed_at DESC, requested_at DESC
       LIMIT 1`
    ).first()
  ]);
  if (activeResult !== null) {
    return errorResponse("RESTORE_BUSY", 409, id);
  }
  if (backupResult === null || !isUuid(backupResult.id) || typeof backupResult.repository_run_id !== "string" || !/^[A-Za-z0-9._-]{1,128}$/u.test(backupResult.repository_run_id)) {
    return errorResponse("RESTORE_BACKUP_UNAVAILABLE", 409, id);
  }
  const jobId = crypto.randomUUID();
  const callbackToken = bytesToBase64Url(randomBytes(32));
  const callbackTokenHash = await sha256(callbackToken);
  const inserted = await env.DB.prepare(
    `INSERT INTO restore_jobs (
       id,
       request_nonce,
       backup_job_id,
       repository_run_id,
       target_host,
       target_port,
       target_username,
       status,
       phase,
       active_slot,
       revision,
       requested_at,
       callback_token_hash,
       agent_version,
       trace_id
     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'starting', 'accepted', 1, 1, ?8, ?9, ?10, ?11)`
  ).bind(
    jobId,
    requestNonce,
    backupResult.id,
    backupResult.repository_run_id,
    body.targetHost,
    body.targetPort,
    body.targetUsername,
    now,
    cloneArrayBuffer(callbackTokenHash),
    RESTORE_AGENT_VERSION,
    crypto.randomUUID()
  ).run();
  if (!inserted.success) {
    throw new Error("restore job insert failed");
  }
  let runnerResult;
  try {
    runnerResult = await env.RUNNER.startRestore({
      jobId,
      repositoryRunId: backupResult.repository_run_id,
      targetHost: body.targetHost,
      targetPort: body.targetPort,
      targetUsername: body.targetUsername,
      targetPassword: body.targetPassword,
      callbackToken
    });
  } catch {
    runnerResult = null;
  }
  const accepted = typeof runnerResult === "object" && runnerResult !== null && runnerResult.ok === true && runnerResult.accepted === true && runnerResult.jobId === jobId;
  if (!accepted) {
    await env.DB.prepare(
      `UPDATE restore_jobs
       SET status = 'failed',
           phase = 'accepted',
           active_slot = NULL,
           revision = revision + 1,
           completed_at = ?1,
           last_heartbeat_at = ?1,
           safe_error_code = 'RESTORE_INTERNAL'
       WHERE id = ?2
         AND status = 'starting'`
    ).bind(now, jobId).run();
    const code = typeof runnerResult === "object" && runnerResult !== null && runnerResult.code === "RUNNER_BUSY" ? "RESTORE_BUSY" : "RUNNER_UNAVAILABLE";
    return errorResponse(code, code === "RESTORE_BUSY" ? 409 : 503, id);
  }
  const createdRow = await env.DB.prepare(
    `SELECT ${RESTORE_SELECT}
     FROM restore_jobs
     WHERE id = ?1
     LIMIT 1`
  ).bind(jobId).first();
  const created = sanitizeRestoreRow(createdRow);
  if (created === null) {
    throw new Error("invalid created restore job");
  }
  return jsonResponse({ accepted: true, job: created }, 202);
}
__name(handleRestoreStart, "handleRestoreStart");
async function handleRestoreList(request, env, now, id) {
  const session = await loadSession(request, env, now);
  const denied = requireAdminSession(session, id);
  if (denied !== null) {
    return denied;
  }
  await refreshReadSessionIfDue(env, session, now);
  const result = await env.DB.prepare(
    `SELECT ${RESTORE_SELECT}
     FROM restore_jobs
     ORDER BY requested_at DESC, id DESC
     LIMIT 20`
  ).all();
  if (!result.success) {
    throw new Error("restore list query failed");
  }
  const items = result.results.map((row) => sanitizeRestoreRow(row));
  if (items.some((item) => item === null)) {
    throw new Error("invalid restore list state");
  }
  return jsonResponse({ items });
}
__name(handleRestoreList, "handleRestoreList");
function changes(result) {
  const value = result?.meta?.changes;
  return isSafeInteger(value, 0) ? value : 0;
}
__name(changes, "changes");
async function readJsonBody(request) {
  const contentLength = request.headers.get("Content-Length");
  if (contentLength !== null && (!/^[0-9]+$/u.test(contentLength) || Number(contentLength) > MAX_JSON_BODY_BYTES)) {
    return null;
  }
  if (request.body === null) {
    return null;
  }
  const reader = request.body.getReader();
  const chunks = [];
  let length = 0;
  while (true) {
    const next = await reader.read();
    if (next.done) {
      break;
    }
    length += next.value.byteLength;
    if (length > MAX_JSON_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(next.value);
  }
  const combined = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const text = decodeUtf8(combined);
  if (text === null) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
__name(readJsonBody, "readJsonBody");
function mutationMetadataError(request, id) {
  const result = validateMutationMetadata(request.headers);
  if (result.ok) {
    return null;
  }
  if (result.reason === "content_type") {
    return errorResponse("REQUEST_CONTENT_TYPE", 415, id);
  }
  return errorResponse("AUTH_CSRF_REJECTED", 403, id);
}
__name(mutationMetadataError, "mutationMetadataError");
async function anonymousSessionPayload(env, now) {
  const csrfKey = await importHmacSecret(env.CSRF_HMAC_KEY_V1);
  return {
    authenticated: false,
    requiresPasswordChange: false,
    csrfToken: await anonymousCsrfToken(csrfKey, now)
  };
}
__name(anonymousSessionPayload, "anonymousSessionPayload");
async function authenticatedSessionPayload(env, session) {
  const csrfKey = await importHmacSecret(env.CSRF_HMAC_KEY_V1);
  return {
    authenticated: true,
    requiresPasswordChange: session.scope === "password_change_only",
    csrfToken: await sessionCsrfToken(
      csrfKey,
      session.tokenLookup,
      session.credentialVersion
    )
  };
}
__name(authenticatedSessionPayload, "authenticatedSessionPayload");
async function loadSession(request, env, now) {
  const rawToken = parseSessionCookie(request.headers.get("Cookie"));
  if (rawToken === null) {
    return null;
  }
  const sessionKey = await importHmacSecret(env.SESSION_HMAC_KEY_V1);
  const tokenLookup = await sessionLookup(sessionKey, rawToken);
  const row = await env.DB.prepare(
    `SELECT
       s.user_id,
       s.credential_version,
       s.scope,
       s.last_seen_at,
       s.idle_expires_at,
       s.absolute_expires_at,
       u.credential_version AS current_credential_version,
       u.must_change_password
     FROM auth_sessions AS s
     JOIN auth_users AS u ON u.id = s.user_id
     WHERE s.token_lookup = ?1
       AND s.revoked_at IS NULL
     LIMIT 1`
  ).bind(cloneArrayBuffer(tokenLookup)).first();
  if (row === null || row.user_id !== 1 || !isSafeInteger(row.credential_version, 1) || !isSafeInteger(row.current_credential_version, 1) || row.credential_version !== row.current_credential_version || row.scope !== "password_change_only" && row.scope !== "admin" || !isSafeInteger(row.last_seen_at, 0) || !isSafeInteger(row.idle_expires_at, 0) || !isSafeInteger(row.absolute_expires_at, 0) || now >= row.idle_expires_at || now >= row.absolute_expires_at || row.scope === "password_change_only" && row.must_change_password !== 1 || row.scope === "admin" && row.must_change_password !== 0) {
    return null;
  }
  return {
    tokenLookup,
    credentialVersion: row.credential_version,
    scope: row.scope,
    lastSeenAt: row.last_seen_at,
    absoluteExpiresAt: row.absolute_expires_at
  };
}
__name(loadSession, "loadSession");
async function verifySessionCsrf(request, env, session) {
  const csrfKey = await importHmacSecret(env.CSRF_HMAC_KEY_V1);
  return verifySessionCsrfToken(
    request.headers.get("X-CSRF-Token"),
    csrfKey,
    session.tokenLookup,
    session.credentialVersion
  );
}
__name(verifySessionCsrf, "verifySessionCsrf");
function parseAuthUser(row) {
  if (row === null || row.id !== 1 || row.username !== FIXED_USERNAME || !isSafeInteger(row.credential_version, 1)) {
    return null;
  }
  const bootstrapState = row.password_scheme === null && row.password_kdf_scheme === null && row.password_salt === null && row.password_verifier === null && row.password_iterations === null && row.password_kdf_n === null && row.password_kdf_r === null && row.password_kdf_p === null && row.password_kdf_maxmem === null && row.pepper_version === null && row.must_change_password === 1 && row.bootstrap_consumed_at === null;
  if (bootstrapState) {
    return {
      state: "bootstrap",
      credentialVersion: row.credential_version
    };
  }
  const salt = bytesFromUnknown(row.password_salt, 16);
  const verifier = bytesFromUnknown(row.password_verifier, 32);
  if (row.password_scheme !== null || row.password_kdf_scheme !== "scrypt-hmac-sha256-v1" || salt === null || verifier === null || row.password_iterations !== null || row.password_kdf_n !== SCRYPT_N || row.password_kdf_r !== SCRYPT_R || row.password_kdf_p !== SCRYPT_P || row.password_kdf_maxmem !== SCRYPT_MAXMEM || row.pepper_version !== 2 || row.must_change_password !== 0 || !isSafeInteger(row.bootstrap_consumed_at, 0)) {
    return null;
  }
  return {
    state: "active",
    credentialVersion: row.credential_version,
    salt,
    verifier,
    n: row.password_kdf_n,
    r: row.password_kdf_r,
    p: row.password_kdf_p,
    maxmem: row.password_kdf_maxmem
  };
}
__name(parseAuthUser, "parseAuthUser");
async function loadAuthUser(env) {
  const row = await env.DB.prepare(
    `SELECT
       id,
       username,
       password_scheme,
       password_kdf_scheme,
       password_salt,
       password_verifier,
       password_iterations,
       password_kdf_n,
       password_kdf_r,
       password_kdf_p,
       password_kdf_maxmem,
       pepper_version,
       must_change_password,
       credential_version,
       bootstrap_consumed_at
     FROM auth_users
     WHERE id = 1
     LIMIT 1`
  ).first();
  const user = parseAuthUser(row);
  if (user === null) {
    throw new Error("invalid authentication state");
  }
  return user;
}
__name(loadAuthUser, "loadAuthUser");
async function requestIdentifiers(request, env) {
  const rateKey = await importHmacSecret(env.RATE_HMAC_KEY_V1);
  const clientAddress = request.headers.get("CF-Connecting-IP") ?? "unavailable";
  const userAgent = request.headers.get("User-Agent") ?? "unavailable";
  const [accountHash, networkHash, userAgentHash] = await Promise.all([
    hmacSha256(rateKey, utf8(`account-v1\0${FIXED_USERNAME}`)),
    hmacSha256(rateKey, utf8(`network-v1\0${clientAddress}`)),
    hmacSha256(rateKey, utf8(`user-agent-v1\0${userAgent}`))
  ]);
  return {
    accountHash,
    networkHash,
    userAgentHash,
    edgeKey: bytesToBase64Url(networkHash)
  };
}
__name(requestIdentifiers, "requestIdentifiers");
function auditStatement(env, options) {
  return env.DB.prepare(
    `INSERT INTO auth_audit_events (
       event_id,
       occurred_at,
       event_type,
       outcome,
       user_id,
       session_ref,
       network_ref,
       request_id,
       detail_code
     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`
  ).bind(
    crypto.randomUUID(),
    options.now,
    options.eventType,
    options.outcome,
    options.userId,
    options.sessionRef === null ? null : cloneArrayBuffer(options.sessionRef),
    options.networkRef === null ? null : cloneArrayBuffer(options.networkRef),
    options.requestId,
    options.detailCode
  );
}
__name(auditStatement, "auditStatement");
var AUTH_THROTTLE_ATTEMPT_SQL = `INSERT INTO auth_throttles (
   subject_type,
   subject_hash,
   window_started_at,
   failure_count,
   blocked_until,
   updated_at
 ) VALUES (?1, ?2, ?3, 1, 0, ?3)
 ON CONFLICT(subject_type, subject_hash) DO UPDATE SET
   window_started_at = CASE
     WHEN excluded.updated_at - auth_throttles.window_started_at >= ?4
       THEN excluded.updated_at
     ELSE auth_throttles.window_started_at
   END,
   failure_count = CASE
     WHEN excluded.updated_at - auth_throttles.window_started_at >= ?4
       THEN 1
     ELSE auth_throttles.failure_count + 1
   END,
   blocked_until = CASE
     WHEN excluded.updated_at - auth_throttles.window_started_at >= ?4
       THEN 0
     WHEN auth_throttles.failure_count + 1 < 5
       THEN 0
     ELSE excluded.updated_at + MIN(
       900000,
       1000 * (1 << MIN(10, auth_throttles.failure_count + 1 - 5))
     )
   END,
   updated_at = excluded.updated_at
 WHERE auth_throttles.blocked_until <= excluded.updated_at
    OR excluded.updated_at - auth_throttles.window_started_at >= ?4
 RETURNING failure_count, blocked_until`;
function throttleFailureStatement(env, subjectType, subjectHash, now) {
  return env.DB.prepare(
    `INSERT INTO auth_throttles (
       subject_type,
       subject_hash,
       window_started_at,
       failure_count,
       blocked_until,
       updated_at
     ) VALUES (?1, ?2, ?3, 1, 0, ?3)
     ON CONFLICT(subject_type, subject_hash) DO UPDATE SET
       window_started_at = CASE
         WHEN excluded.updated_at - auth_throttles.window_started_at >= ?4
           THEN excluded.updated_at
         ELSE auth_throttles.window_started_at
       END,
       failure_count = CASE
         WHEN excluded.updated_at - auth_throttles.window_started_at >= ?4
           THEN 1
         ELSE auth_throttles.failure_count + 1
       END,
       blocked_until = CASE
         WHEN excluded.updated_at - auth_throttles.window_started_at >= ?4
           THEN 0
         WHEN auth_throttles.failure_count + 1 < 5
           THEN 0
         ELSE excluded.updated_at + MIN(
           900000,
           1000 * (1 << MIN(10, auth_throttles.failure_count + 1 - 5))
         )
       END,
       updated_at = excluded.updated_at
     RETURNING failure_count, blocked_until`
  ).bind(
    subjectType,
    cloneArrayBuffer(subjectHash),
    now,
    THROTTLE_WINDOW_MS
  );
}
__name(throttleFailureStatement, "throttleFailureStatement");
async function reserveAccountAttempt(env, accountHash, now) {
  const result = await env.DB.prepare(AUTH_THROTTLE_ATTEMPT_SQL).bind(
    "account",
    cloneArrayBuffer(accountHash),
    now,
    THROTTLE_WINDOW_MS
  ).run();
  if (!result.success) {
    throw new Error("account throttle reservation failed");
  }
  const row = result.results[0];
  if (row === void 0) {
    return { allowed: false, blockedUntil: 0 };
  }
  if (!isSafeInteger(row.failure_count, 1) || !isSafeInteger(row.blocked_until, 0)) {
    throw new Error("invalid account throttle reservation");
  }
  return { allowed: true, blockedUntil: row.blocked_until };
}
__name(reserveAccountAttempt, "reserveAccountAttempt");
function resetThrottleStatement(env, subjectType, subjectHash, now) {
  return env.DB.prepare(
    `INSERT INTO auth_throttles (
       subject_type,
       subject_hash,
       window_started_at,
       failure_count,
       blocked_until,
       updated_at
     ) VALUES (?1, ?2, ?3, 0, 0, ?3)
     ON CONFLICT(subject_type, subject_hash) DO UPDATE SET
       window_started_at = excluded.window_started_at,
       failure_count = 0,
       blocked_until = 0,
       updated_at = excluded.updated_at`
  ).bind(subjectType, cloneArrayBuffer(subjectHash), now);
}
__name(resetThrottleStatement, "resetThrottleStatement");
async function networkThrottledUntil(env, networkHash) {
  const result = await env.DB.prepare(
    `SELECT blocked_until
     FROM auth_throttles
     WHERE subject_type = 'network'
       AND subject_hash = ?1
     LIMIT 1`
  ).bind(cloneArrayBuffer(networkHash)).all();
  if (!result.success) {
    throw new Error("throttle read failed");
  }
  let blockedUntil = 0;
  for (const row of result.results) {
    if (!isSafeInteger(row.blocked_until, 0)) {
      throw new Error("invalid throttle state");
    }
    blockedUntil = Math.max(blockedUntil, row.blocked_until);
  }
  return blockedUntil;
}
__name(networkThrottledUntil, "networkThrottledUntil");
async function recordLoginFailure(env, identifiers, now, id) {
  const results = await env.DB.batch([
    throttleFailureStatement(env, "network", identifiers.networkHash, now),
    auditStatement(env, {
      eventType: "login",
      outcome: "failure",
      now,
      userId: 1,
      sessionRef: null,
      networkRef: identifiers.networkHash,
      requestId: id,
      detailCode: "AUTH_INVALID"
    })
  ]);
  if (results.some((result) => !result.success)) {
    throw new Error("throttle write failed");
  }
  let blockedUntil = 0;
  for (const result of results.slice(0, 1)) {
    const row = result.results[0];
    if (row !== void 0 && isSafeInteger(row.blocked_until, 0)) {
      blockedUntil = Math.max(blockedUntil, row.blocked_until);
    }
  }
  return blockedUntil;
}
__name(recordLoginFailure, "recordLoginFailure");
async function recordPasswordFailure(env, identifiers, session, now, id) {
  const results = await env.DB.batch([
    throttleFailureStatement(env, "network", identifiers.networkHash, now),
    auditStatement(env, {
      eventType: "password_change",
      outcome: "failure",
      now,
      userId: 1,
      sessionRef: session.tokenLookup,
      networkRef: identifiers.networkHash,
      requestId: id,
      detailCode: "AUTH_INVALID"
    })
  ]);
  if (results.some((result) => !result.success)) {
    throw new Error("password throttle write failed");
  }
  let blockedUntil = 0;
  for (const result of results.slice(0, 1)) {
    const row = result.results[0];
    if (row !== void 0 && isSafeInteger(row.blocked_until, 0)) {
      blockedUntil = Math.max(blockedUntil, row.blocked_until);
    }
  }
  return blockedUntil;
}
__name(recordPasswordFailure, "recordPasswordFailure");
function passwordInputWithinBounds(password) {
  const normalized = normalizePassword(password);
  return Array.from(normalized).length <= PASSWORD_MAX_CODE_POINTS && utf8(normalized).byteLength <= PASSWORD_MAX_UTF8_BYTES;
}
__name(passwordInputWithinBounds, "passwordInputWithinBounds");
async function verifyLoginCredentials(env, user, username, password, now) {
  let pepperKey;
  try {
    pepperKey = await importHmacSecret(env.PASSWORD_PEPPER_V2);
  } catch {
    throw new SafeInternalFailure("AUTH_PEPPER_IMPORT_FAILED");
  }
  const bounded = passwordInputWithinBounds(password);
  const passwordForWork = bounded ? password : DUMMY_PASSWORD;
  const verifyLoginPassword = /* @__PURE__ */ __name(async (salt, expectedVerifier, n, r, p, maxmem) => {
    let actual;
    try {
      actual = await derivePasswordVerifier(
        passwordForWork,
        pepperKey,
        salt,
        n,
        r,
        p,
        maxmem
      );
    } catch {
      throw new SafeInternalFailure("AUTH_PASSWORD_DERIVE_FAILED");
    }
    try {
      return timingSafeEqual(actual, expectedVerifier);
    } catch {
      throw new SafeInternalFailure("AUTH_PASSWORD_COMPARE_FAILED");
    }
  }, "verifyLoginPassword");
  let matches = false;
  let usable = true;
  let scope;
  if (user.state === "bootstrap") {
    const bootstrap = parseBootstrapRecord(env.BOOTSTRAP_RECORD_V2);
    if (bootstrap === null) {
      throw new SafeInternalFailure("AUTH_BOOTSTRAP_RECORD_INVALID");
    }
    matches = await verifyLoginPassword(
      bootstrap.salt,
      bootstrap.verifier,
      bootstrap.n,
      bootstrap.r,
      bootstrap.p,
      bootstrap.maxmem
    );
    usable = isBootstrapUsable(bootstrap, now);
    scope = "password_change_only";
  } else {
    matches = await verifyLoginPassword(
      user.salt,
      user.verifier,
      user.n,
      user.r,
      user.p,
      user.maxmem
    );
    scope = "admin";
  }
  return {
    valid: bounded && username === FIXED_USERNAME && matches && usable,
    scope
  };
}
__name(verifyLoginCredentials, "verifyLoginCredentials");
async function insertLoginSession(request, env, user, scope, identifiers, now, id) {
  const rawToken = randomBytes(32);
  const sessionKey = await importHmacSecret(env.SESSION_HMAC_KEY_V1);
  const tokenLookup = await sessionLookup(sessionKey, rawToken);
  const absoluteExpiresAt = now + (scope === "password_change_only" ? BOOTSTRAP_SESSION_ABSOLUTE_MS : SESSION_ABSOLUTE_MS);
  const idleExpiresAt = Math.min(now + SESSION_IDLE_MS, absoluteExpiresAt);
  const statements = [
    resetThrottleStatement(env, "account", identifiers.accountHash, now),
    resetThrottleStatement(env, "network", identifiers.networkHash, now),
    env.DB.prepare(
      `INSERT INTO auth_sessions (
         token_lookup,
         user_id,
         credential_version,
         scope,
         created_at,
         last_seen_at,
         idle_expires_at,
         absolute_expires_at,
         user_agent_hash,
         network_hash
       ) VALUES (?1, 1, ?2, ?3, ?4, ?4, ?5, ?6, ?7, ?8)`
    ).bind(
      cloneArrayBuffer(tokenLookup),
      user.credentialVersion,
      scope,
      now,
      idleExpiresAt,
      absoluteExpiresAt,
      cloneArrayBuffer(identifiers.userAgentHash),
      cloneArrayBuffer(identifiers.networkHash)
    ),
    auditStatement(env, {
      eventType: "login",
      outcome: "success",
      now,
      userId: 1,
      sessionRef: tokenLookup,
      networkRef: identifiers.networkHash,
      requestId: id,
      detailCode: "AUTH_OK"
    })
  ];
  const results = await env.DB.batch(statements);
  if (results.some((result) => !result.success)) {
    throw new Error("session creation failed");
  }
  const session = {
    tokenLookup,
    credentialVersion: user.credentialVersion,
    scope,
    lastSeenAt: now,
    absoluteExpiresAt
  };
  const payload = await authenticatedSessionPayload(env, session);
  return {
    response: jsonResponse(payload, 200, {
      "Set-Cookie": serializeSessionCookie(
        rawToken,
        Math.floor((absoluteExpiresAt - now) / 1e3)
      )
    }),
    session
  };
}
__name(insertLoginSession, "insertLoginSession");
async function handleSession(request, env, now) {
  const session = await loadSession(request, env, now);
  await refreshReadSessionIfDue(env, session, now);
  return jsonResponse(
    session === null ? await anonymousSessionPayload(env, now) : await authenticatedSessionPayload(env, session)
  );
}
__name(handleSession, "handleSession");
async function handleLogin(request, env, now, id) {
  const metadataError = mutationMetadataError(request, id);
  if (metadataError !== null) {
    return metadataError;
  }
  const csrfKey = await importHmacSecret(env.CSRF_HMAC_KEY_V1);
  if (!await verifyAnonymousCsrfToken(
    request.headers.get("X-CSRF-Token"),
    csrfKey,
    now
  )) {
    return errorResponse("AUTH_CSRF_REJECTED", 403, id);
  }
  const identifiers = await requestIdentifiers(request, env);
  const edge = await env.LOGIN_RATE_LIMITER.limit({ key: identifiers.edgeKey });
  if (!edge.success) {
    return errorResponse("AUTH_RATE_LIMITED", 429, id);
  }
  const body = await readJsonBody(request);
  if (!hasExactKeys(body, ["username", "password"]) || typeof body.username !== "string" || typeof body.password !== "string") {
    return errorResponse("REQUEST_INVALID", 400, id);
  }
  if (await networkThrottledUntil(env, identifiers.networkHash) > now) {
    return errorResponse("AUTH_RATE_LIMITED", 429, id);
  }
  const reservation = await reserveAccountAttempt(
    env,
    identifiers.accountHash,
    now
  );
  if (!reservation.allowed) {
    return errorResponse("AUTH_RATE_LIMITED", 429, id);
  }
  let user;
  try {
    user = await loadAuthUser(env);
  } catch {
    throw new SafeInternalFailure("AUTH_USER_STATE_INVALID");
  }
  const verification = await verifyLoginCredentials(
    env,
    user,
    body.username,
    body.password,
    now
  );
  if (!verification.valid) {
    const networkBlockedUntil = await recordLoginFailure(
      env,
      identifiers,
      now,
      id
    );
    const blockedUntil = Math.max(
      reservation.blockedUntil,
      networkBlockedUntil
    );
    return blockedUntil > now ? errorResponse("AUTH_RATE_LIMITED", 429, id) : errorResponse("AUTH_INVALID", 401, id);
  }
  const created = await insertLoginSession(
    request,
    env,
    user,
    verification.scope,
    identifiers,
    now,
    id
  );
  return created.response;
}
__name(handleLogin, "handleLogin");
async function requireMutationSession(request, env, now, id) {
  const metadataError = mutationMetadataError(request, id);
  if (metadataError !== null) {
    return { response: metadataError };
  }
  const session = await loadSession(request, env, now);
  if (session === null) {
    return { response: errorResponse("AUTH_SESSION_REQUIRED", 401, id) };
  }
  if (!await verifySessionCsrf(request, env, session)) {
    return { response: errorResponse("AUTH_CSRF_REJECTED", 403, id) };
  }
  return { session };
}
__name(requireMutationSession, "requireMutationSession");
async function handlePasswordChange(request, env, now, id) {
  const authorization = await requireMutationSession(request, env, now, id);
  if ("response" in authorization) {
    return authorization.response;
  }
  const { session } = authorization;
  const body = await readJsonBody(request);
  const identifiers = await requestIdentifiers(request, env);
  const pepperKey = await importHmacSecret(env.PASSWORD_PEPPER_V2);
  let normalizedNewPassword;
  let expectedState;
  if (session.scope === "password_change_only") {
    if (!hasExactKeys(body, ["newPassword"])) {
      return errorResponse("REQUEST_INVALID", 400, id);
    }
    const policy = validateNewPassword(body.newPassword);
    if (!policy.ok) {
      return errorResponse("AUTH_PASSWORD_POLICY", 400, id);
    }
    const bootstrap = parseBootstrapRecord(env.BOOTSTRAP_RECORD_V2);
    if (bootstrap === null) {
      throw new Error("invalid bootstrap binding");
    }
    if (await verifyPassword(
      policy.normalized,
      pepperKey,
      bootstrap.salt,
      bootstrap.verifier,
      bootstrap.n,
      bootstrap.r,
      bootstrap.p,
      bootstrap.maxmem
    )) {
      return errorResponse("AUTH_PASSWORD_POLICY", 400, id);
    }
    normalizedNewPassword = policy.normalized;
    expectedState = "bootstrap";
  } else {
    if (!hasExactKeys(body, ["currentPassword", "newPassword"]) || typeof body.currentPassword !== "string") {
      return errorResponse("REQUEST_INVALID", 400, id);
    }
    const policy = validateNewPassword(body.newPassword);
    if (!policy.ok) {
      return errorResponse("AUTH_PASSWORD_POLICY", 400, id);
    }
    if (normalizePassword(body.currentPassword) === policy.normalized) {
      return errorResponse("AUTH_PASSWORD_POLICY", 400, id);
    }
    const edge = await env.LOGIN_RATE_LIMITER.limit({ key: identifiers.edgeKey });
    if (!edge.success || await networkThrottledUntil(env, identifiers.networkHash) > now) {
      return errorResponse("AUTH_RATE_LIMITED", 429, id);
    }
    const user = await loadAuthUser(env);
    if (user.state !== "active" || user.credentialVersion !== session.credentialVersion) {
      return errorResponse("AUTH_SESSION_REQUIRED", 401, id, {
        "Set-Cookie": clearSessionCookie()
      });
    }
    const reservation = await reserveAccountAttempt(
      env,
      identifiers.accountHash,
      now
    );
    if (!reservation.allowed) {
      return errorResponse("AUTH_RATE_LIMITED", 429, id);
    }
    const bounded = passwordInputWithinBounds(body.currentPassword);
    const currentMatches = await verifyPassword(
      bounded ? body.currentPassword : DUMMY_PASSWORD,
      pepperKey,
      user.salt,
      user.verifier,
      user.n,
      user.r,
      user.p,
      user.maxmem
    );
    if (!bounded || !currentMatches) {
      const networkBlockedUntil = await recordPasswordFailure(
        env,
        identifiers,
        session,
        now,
        id
      );
      const blockedUntil = Math.max(
        reservation.blockedUntil,
        networkBlockedUntil
      );
      return blockedUntil > now ? errorResponse("AUTH_RATE_LIMITED", 429, id) : errorResponse("AUTH_INVALID", 403, id);
    }
    normalizedNewPassword = policy.normalized;
    expectedState = "active";
  }
  return rotatePasswordAndSession(
    env,
    session,
    identifiers,
    pepperKey,
    normalizedNewPassword,
    expectedState,
    now,
    id
  );
}
__name(handlePasswordChange, "handlePasswordChange");
async function rotatePasswordAndSession(env, session, identifiers, pepperKey, normalizedNewPassword, expectedState, now, id) {
  const newSalt = randomBytes(16);
  const newVerifier = await derivePasswordVerifier(
    normalizedNewPassword,
    pepperKey,
    newSalt
  );
  const nextCredentialVersion = session.credentialVersion + 1;
  const rawToken = randomBytes(32);
  const sessionKey = await importHmacSecret(env.SESSION_HMAC_KEY_V1);
  const tokenLookup = await sessionLookup(sessionKey, rawToken);
  const absoluteExpiresAt = now + SESSION_ABSOLUTE_MS;
  const idleExpiresAt = now + SESSION_IDLE_MS;
  const stateGuard = expectedState === "bootstrap" ? `bootstrap_consumed_at IS NULL
         AND password_verifier IS NULL
         AND password_kdf_scheme IS NULL
         AND must_change_password = 1` : `bootstrap_consumed_at IS NOT NULL
         AND password_verifier IS NOT NULL
         AND password_kdf_scheme = 'scrypt-hmac-sha256-v1'
         AND must_change_password = 0`;
  const bootstrapAssignment = expectedState === "bootstrap" ? "bootstrap_consumed_at = ?7," : "";
  const update = env.DB.prepare(
    `UPDATE auth_users
     SET password_scheme = NULL,
         password_kdf_scheme = 'scrypt-hmac-sha256-v1',
         password_salt = ?1,
         password_verifier = ?2,
         password_iterations = NULL,
         password_kdf_n = ?3,
         password_kdf_r = ?4,
         password_kdf_p = ?5,
         password_kdf_maxmem = ?6,
         pepper_version = 2,
         must_change_password = 0,
         credential_version = credential_version + 1,
         ${bootstrapAssignment}
         password_changed_at = ?7,
         failed_attempts = 0,
         locked_until = 0,
         updated_at = ?7
     WHERE id = 1
       AND credential_version = ?8
       AND ${stateGuard}`
  ).bind(
    cloneArrayBuffer(newSalt),
    cloneArrayBuffer(newVerifier),
    SCRYPT_N,
    SCRYPT_R,
    SCRYPT_P,
    SCRYPT_MAXMEM,
    now,
    session.credentialVersion
  );
  const revoke = env.DB.prepare(
    `UPDATE auth_sessions
     SET revoked_at = ?1,
         revoke_reason = 'password_changed'
     WHERE user_id = 1
       AND credential_version = ?2
       AND revoked_at IS NULL`
  ).bind(now, session.credentialVersion);
  const insertRotatedSession = env.DB.prepare(
    `INSERT INTO auth_sessions (
       token_lookup,
       user_id,
       credential_version,
       scope,
       created_at,
       last_seen_at,
       idle_expires_at,
       absolute_expires_at,
       user_agent_hash,
       network_hash
     )
     SELECT ?1, 1, ?2, 'admin', ?3, ?3, ?4, ?5, ?6, ?7
     WHERE EXISTS (
       SELECT 1
       FROM auth_users
       WHERE id = 1
         AND credential_version = ?2
         AND password_changed_at = ?3
         AND password_kdf_scheme = 'scrypt-hmac-sha256-v1'
         AND password_kdf_n = ${SCRYPT_N}
         AND password_kdf_r = ${SCRYPT_R}
         AND password_kdf_p = ${SCRYPT_P}
         AND password_kdf_maxmem = ${SCRYPT_MAXMEM}
         AND password_salt = ?8
         AND password_verifier = ?9
     )`
  ).bind(
    cloneArrayBuffer(tokenLookup),
    nextCredentialVersion,
    now,
    idleExpiresAt,
    absoluteExpiresAt,
    cloneArrayBuffer(identifiers.userAgentHash),
    cloneArrayBuffer(identifiers.networkHash),
    cloneArrayBuffer(newSalt),
    cloneArrayBuffer(newVerifier)
  );
  const conditionalAudit = env.DB.prepare(
    `INSERT INTO auth_audit_events (
       event_id,
       occurred_at,
       event_type,
       outcome,
       user_id,
       session_ref,
       network_ref,
       request_id,
       detail_code
     )
     SELECT ?1, ?2, 'password_change', 'success', 1, ?3, ?4, ?5, 'AUTH_OK'
     WHERE EXISTS (
       SELECT 1
       FROM auth_users
       WHERE id = 1
         AND credential_version = ?6
         AND password_changed_at = ?2
         AND password_kdf_scheme = 'scrypt-hmac-sha256-v1'
         AND password_kdf_n = ${SCRYPT_N}
         AND password_kdf_r = ${SCRYPT_R}
         AND password_kdf_p = ${SCRYPT_P}
         AND password_kdf_maxmem = ${SCRYPT_MAXMEM}
         AND password_salt = ?7
         AND password_verifier = ?8
     )`
  ).bind(
    crypto.randomUUID(),
    now,
    cloneArrayBuffer(tokenLookup),
    cloneArrayBuffer(identifiers.networkHash),
    id,
    nextCredentialVersion,
    cloneArrayBuffer(newSalt),
    cloneArrayBuffer(newVerifier)
  );
  const results = await env.DB.batch([
    update,
    resetThrottleStatement(env, "account", identifiers.accountHash, now),
    resetThrottleStatement(env, "network", identifiers.networkHash, now),
    revoke,
    insertRotatedSession,
    conditionalAudit
  ]);
  if (results.some((result) => !result.success)) {
    throw new Error("password rotation failed");
  }
  if (changes(results[0]) !== 1 || changes(results[4]) !== 1) {
    return errorResponse("AUTH_SESSION_REQUIRED", 401, id, {
      "Set-Cookie": clearSessionCookie()
    });
  }
  const rotatedSession = {
    tokenLookup,
    credentialVersion: nextCredentialVersion,
    scope: "admin",
    lastSeenAt: now,
    absoluteExpiresAt
  };
  return jsonResponse(
    {
      changed: true,
      ...await authenticatedSessionPayload(env, rotatedSession)
    },
    200,
    { "Set-Cookie": serializeSessionCookie(rawToken) }
  );
}
__name(rotatePasswordAndSession, "rotatePasswordAndSession");
async function handleLogout(request, env, now, id) {
  const authorization = await requireMutationSession(request, env, now, id);
  if ("response" in authorization) {
    return authorization.response;
  }
  const body = await readJsonBody(request);
  if (!hasExactKeys(body, [])) {
    return errorResponse("REQUEST_INVALID", 400, id);
  }
  const identifiers = await requestIdentifiers(request, env);
  const revoke = env.DB.prepare(
    `UPDATE auth_sessions
     SET revoked_at = ?1,
         revoke_reason = 'logout'
     WHERE token_lookup = ?2
       AND revoked_at IS NULL`
  ).bind(
    now,
    cloneArrayBuffer(authorization.session.tokenLookup)
  );
  const conditionalAudit = env.DB.prepare(
    `INSERT INTO auth_audit_events (
       event_id,
       occurred_at,
       event_type,
       outcome,
       user_id,
       session_ref,
       network_ref,
       request_id,
       detail_code
     )
     SELECT ?1, ?2, 'logout', 'success', 1, ?3, ?4, ?5, 'AUTH_OK'
     WHERE EXISTS (
       SELECT 1
       FROM auth_sessions
       WHERE token_lookup = ?3
         AND revoked_at = ?2
         AND revoke_reason = 'logout'
     )`
  ).bind(
    crypto.randomUUID(),
    now,
    cloneArrayBuffer(authorization.session.tokenLookup),
    cloneArrayBuffer(identifiers.networkHash),
    id
  );
  const results = await env.DB.batch([revoke, conditionalAudit]);
  if (results.some((result) => !result.success)) {
    throw new Error("logout failed");
  }
  if (changes(results[0]) !== 1) {
    return errorResponse("AUTH_SESSION_REQUIRED", 401, id, {
      "Set-Cookie": clearSessionCookie()
    });
  }
  return jsonResponse(await anonymousSessionPayload(env, now), 200, {
    "Set-Cookie": clearSessionCookie()
  });
}
__name(handleLogout, "handleLogout");
function requireAdminSession(session, id) {
  if (session === null) {
    return errorResponse("AUTH_SESSION_REQUIRED", 401, id);
  }
  if (session.scope !== "admin") {
    return errorResponse("AUTH_PASSWORD_CHANGE_REQUIRED", 403, id);
  }
  return null;
}
__name(requireAdminSession, "requireAdminSession");
async function refreshReadSessionIfDue(env, session, now) {
  if (session === null || now - session.lastSeenAt < SESSION_TOUCH_INTERVAL_MS) {
    return;
  }
  const idleExpiresAt = Math.min(
    now + SESSION_IDLE_MS,
    session.absoluteExpiresAt
  );
  const result = await env.DB.prepare(
    `UPDATE auth_sessions
     SET last_seen_at = ?1,
         idle_expires_at = ?2
     WHERE token_lookup = ?3
       AND credential_version = ?4
       AND revoked_at IS NULL
       AND idle_expires_at > ?1
       AND absolute_expires_at > ?1
       AND last_seen_at <= ?5`
  ).bind(
    now,
    idleExpiresAt,
    cloneArrayBuffer(session.tokenLookup),
    session.credentialVersion,
    now - SESSION_TOUCH_INTERVAL_MS
  ).run();
  if (!result.success) {
    throw new Error("session refresh failed");
  }
}
__name(refreshReadSessionIfDue, "refreshReadSessionIfDue");
function sanitizedJobOrThrow(value) {
  if (value === void 0 || value === null) {
    return null;
  }
  const job = sanitizeJobRow(value);
  if (job === null) {
    throw new Error("invalid backup presentation state");
  }
  return job;
}
__name(sanitizedJobOrThrow, "sanitizedJobOrThrow");
async function handleDashboard(request, env, now, id) {
  const session = await loadSession(request, env, now);
  const denied = requireAdminSession(session, id);
  if (denied !== null) {
    return denied;
  }
  await refreshReadSessionIfDue(env, session, now);
  const databaseResults = await env.DB.batch([
    env.DB.prepare(
      `SELECT ${JOB_SELECT}
         FROM backup_jobs
         WHERE status IN ('queued', 'starting', 'running', 'uncertain')
           AND COALESCE(last_heartbeat_at, requested_at) >= ?1
         ORDER BY requested_at DESC, id DESC
         LIMIT 1`
    ).bind(now - 6 * 60 * 60 * 1e3),
    env.DB.prepare(
      `SELECT ${JOB_SELECT}
         FROM backup_jobs
         WHERE status = 'succeeded'
           AND integrity_verified = 1
         ORDER BY completed_at DESC, requested_at DESC, id DESC
         LIMIT 1`
    ),
    env.DB.prepare(
      `SELECT ${JOB_SELECT}
         FROM backup_jobs
         WHERE status IN ('failed', 'interrupted', 'uncertain')
         ORDER BY completed_at DESC, requested_at DESC, id DESC
         LIMIT 1`
    ),
    env.DB.prepare(
      `SELECT
           observed_at,
           total_bytes,
           used_bytes,
           free_bytes,
           backup_bytes,
           safe_error_code
         FROM storage_observations
         WHERE is_current = 1
         ORDER BY observed_at DESC
         LIMIT 1`
    ),
    env.DB.prepare(
      `SELECT ${JOB_SELECT}
         FROM backup_jobs
         ORDER BY requested_at DESC, id DESC
         LIMIT 5`
    ),
    env.DB.prepare(
      `SELECT ${RESTORE_SELECT}
         FROM restore_jobs
         ORDER BY requested_at DESC, id DESC
         LIMIT 1`
    )
  ]);
  if (databaseResults.some((result) => !result.success)) {
    throw new Error("dashboard query failed");
  }
  const storageRow = databaseResults[3]?.results[0];
  const storage = storageRow === void 0 ? null : sanitizeStorageRow(storageRow);
  if (storageRow !== void 0 && storage === null) {
    throw new Error("invalid storage presentation state");
  }
  const recentJobs = (databaseResults[4]?.results ?? []).map(
    (row) => sanitizedJobOrThrow(row)
  );
  if (recentJobs.some((job) => job === null)) {
    throw new Error("invalid recent backup row");
  }
  const currentJob = sanitizedJobOrThrow(databaseResults[0]?.results[0]);
  const runner = {
    status: currentJob === null ? "ready" : "busy",
    checkedAt: now,
    activeJobId: currentJob?.id ?? null
  };
  const restoreRow = databaseResults[5]?.results[0];
  const latestRestore = restoreRow === void 0 ? null : sanitizeRestoreRow(restoreRow);
  if (restoreRow !== void 0 && latestRestore === null) {
    throw new Error("invalid restore presentation state");
  }
  return jsonResponse({
    runner,
    currentJob,
    lastSuccess: sanitizedJobOrThrow(databaseResults[1]?.results[0]),
    lastFailure: sanitizedJobOrThrow(databaseResults[2]?.results[0]),
    recentJobs,
    storage,
    latestRestore,
    observedAt: now
  });
}
__name(handleDashboard, "handleDashboard");
async function handleBackupList(request, env, now, id) {
  const session = await loadSession(request, env, now);
  const denied = requireAdminSession(session, id);
  if (denied !== null) {
    return denied;
  }
  await refreshReadSessionIfDue(env, session, now);
  const url = new URL(request.url);
  const filters = parseBackupListFilters(url.searchParams);
  if (filters === null) {
    return errorResponse("REQUEST_INVALID", 400, id);
  }
  const conditions = [];
  const values = [];
  if (filters.status !== null) {
    conditions.push("status = ?");
    values.push(filters.status);
  }
  if (filters.mode !== null) {
    conditions.push("mode = ?");
    values.push(filters.mode);
  }
  if (filters.cursor !== null) {
    conditions.push("(requested_at < ? OR (requested_at = ? AND id < ?))");
    values.push(
      filters.cursor.requestedAt,
      filters.cursor.requestedAt,
      filters.cursor.id
    );
  }
  const where = conditions.length === 0 ? "" : `WHERE ${conditions.join(" AND ")}`;
  values.push(filters.limit + 1);
  const result = await env.DB.prepare(
    `SELECT ${JOB_SELECT}
     FROM backup_jobs
     ${where}
     ORDER BY requested_at DESC, id DESC
     LIMIT ?`
  ).bind(...values).all();
  if (!result.success) {
    throw new Error("backup list query failed");
  }
  const hasMore = result.results.length > filters.limit;
  const visibleRows = hasMore ? result.results.slice(0, filters.limit) : result.results;
  const items = visibleRows.map((row) => sanitizedJobOrThrow(row));
  if (items.some((item) => item === null)) {
    throw new Error("invalid backup list row");
  }
  const lastItem = items.at(-1);
  const nextCursor = hasMore && lastItem !== void 0 && lastItem !== null ? encodeBackupCursor({
    requestedAt: lastItem.requestedAt,
    id: lastItem.id
  }) : null;
  return jsonResponse({ items, nextCursor });
}
__name(handleBackupList, "handleBackupList");
async function handleBackupDetail(request, env, now, id, jobId) {
  const session = await loadSession(request, env, now);
  const denied = requireAdminSession(session, id);
  if (denied !== null) {
    return denied;
  }
  await refreshReadSessionIfDue(env, session, now);
  if (!isUuid(jobId)) {
    return errorResponse("NOT_FOUND", 404, id);
  }
  const row = await env.DB.prepare(
    `SELECT ${JOB_SELECT}
     FROM backup_jobs
     WHERE id = ?1
     LIMIT 1`
  ).bind(jobId).first();
  if (row === null) {
    return errorResponse("NOT_FOUND", 404, id);
  }
  return jsonResponse({ job: sanitizedJobOrThrow(row) });
}
__name(handleBackupDetail, "handleBackupDetail");
async function refreshMutationSession(env, session, now) {
  const idleExpiresAt = Math.min(now + SESSION_IDLE_MS, session.absoluteExpiresAt);
  const result = await env.DB.prepare(
    `UPDATE auth_sessions
     SET last_seen_at = ?1,
         idle_expires_at = ?2
     WHERE token_lookup = ?3
       AND credential_version = ?4
       AND revoked_at IS NULL
       AND idle_expires_at > ?1
       AND absolute_expires_at > ?1`
  ).bind(
    now,
    idleExpiresAt,
    cloneArrayBuffer(session.tokenLookup),
    session.credentialVersion
  ).run();
  return result.success && changes(result) === 1;
}
__name(refreshMutationSession, "refreshMutationSession");
async function routeRequest(request, env, now, id) {
  const url = new URL(request.url);
  if (url.origin !== EXPECTED_ORIGIN) {
    return errorResponse("NOT_FOUND", 404, id);
  }
  if (url.pathname === "/api/vps/status") {
    return request.method === "POST" ? handleVpsStatus(request, env, now, id) : errorResponse("METHOD_NOT_ALLOWED", 405, id, { Allow: "POST" });
  }
  if (url.pathname === "/api/restores/status") {
    return request.method === "POST" ? handleRestoreStatus(request, env, now, id) : errorResponse("METHOD_NOT_ALLOWED", 405, id, { Allow: "POST" });
  }
  if (url.pathname === "/api/session") {
    return request.method === "GET" ? handleSession(request, env, now) : errorResponse("METHOD_NOT_ALLOWED", 405, id, { Allow: "GET" });
  }
  if (url.pathname === "/api/login") {
    return request.method === "POST" ? handleLogin(request, env, now, id) : errorResponse("METHOD_NOT_ALLOWED", 405, id, { Allow: "POST" });
  }
  if (url.pathname === "/api/password/change") {
    return request.method === "POST" ? handlePasswordChange(request, env, now, id) : errorResponse("METHOD_NOT_ALLOWED", 405, id, { Allow: "POST" });
  }
  if (url.pathname === "/api/logout") {
    return request.method === "POST" ? handleLogout(request, env, now, id) : errorResponse("METHOD_NOT_ALLOWED", 405, id, { Allow: "POST" });
  }
  if (url.pathname === "/api/dashboard") {
    return request.method === "GET" ? handleDashboard(request, env, now, id) : errorResponse("METHOD_NOT_ALLOWED", 405, id, { Allow: "GET" });
  }
  if (url.pathname === "/api/restores") {
    if (request.method === "GET") {
      return handleRestoreList(request, env, now, id);
    }
    if (request.method === "POST") {
      return handleRestoreStart(request, env, now, id);
    }
    return errorResponse("METHOD_NOT_ALLOWED", 405, id, { Allow: "GET, POST" });
  }
  if (url.pathname === "/api/backups") {
    if (request.method === "GET") {
      return handleBackupList(request, env, now, id);
    }
    return errorResponse("METHOD_NOT_ALLOWED", 405, id, {
      Allow: "GET"
    });
  }
  const detailMatch = /^\/api\/backups\/([^/]+)$/u.exec(url.pathname);
  if (detailMatch !== null) {
    if (request.method !== "GET") {
      return errorResponse("METHOD_NOT_ALLOWED", 405, id, { Allow: "GET" });
    }
    return handleBackupDetail(
      request,
      env,
      now,
      id,
      detailMatch[1] ?? ""
    );
  }
  if (url.pathname.startsWith("/api/")) {
    return errorResponse("NOT_FOUND", 404, id);
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return errorResponse("METHOD_NOT_ALLOWED", 405, id, { Allow: "GET, HEAD" });
  }
  return env.ASSETS.fetch(request);
}
__name(routeRequest, "routeRequest");
async function handleRequest(request, env) {
  const id = requestId();
  const pathname = new URL(request.url).pathname;
  try {
    return withSecurityHeaders(
      await routeRequest(request, env, Date.now(), id)
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "panel_request_failed",
        requestId: id,
        route: safeRouteLabel(pathname),
        failureCode: safeInternalFailureCode(error)
      })
    );
    return withSecurityHeaders(errorResponse("INTERNAL_ERROR", 500, id));
  }
}
__name(handleRequest, "handleRequest");
var index_default = {
  fetch: handleRequest
};
export {
  AUTH_THROTTLE_ATTEMPT_SQL,
  index_default as default,
  handleRequest,
  parseAuthUser,
  safeInternalFailureCode,
  safeRouteLabel
};
//# sourceMappingURL=index.js.map
