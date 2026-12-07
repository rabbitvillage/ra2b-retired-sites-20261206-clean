# Retired sites archive (2026-12-06)

A read-only archive of small Cloudflare Workers / Pages sites that were retired on 2026-12-06. It keeps the static front-ends (wget mirrors) and, where a Worker had code, the deployed Worker bundle. Nothing here is meant to be deployed as-is; it is kept for reference.

This public copy has been sanitized: no secrets, no database/KV data, no account metadata. Domains were replaced with `*.example.com`, Cloudflare resource IDs with `YOUR_XXX_HERE`, and host names with generic placeholders.

## Contents

| Folder | What it was |
| --- | --- |
| `artex/` | Static React SPA landing page ("smart inspection & observability platform"). |
| `backuplook/` | Backup panel: login-protected UI + Worker (scrypt passwords, HMAC sessions, CSRF, D1) that shows VPS backup status and triggers restores through `rcss-backup-runner`. |
| `earthstrategy/` | "Earth relay clock": 3D globe visualising a dry-run (simulated, no real orders) daily-temperature market relay; Worker accepts snapshots into KV. |
| `hiddify/` | Traditional-Chinese install guide for the Hiddify proxy client (screenshots removed). |
| `kanban/` | 5-minute Trello kanban tutorial for a small team. |
| `pmlook/` | Research page reviewing which Polymarket non-weather market categories suit an LLM agent (read-only analysis, no trading). |
| `possibility/` | Planning document for an online-clinic platform architecture. |
| `shune/` | Fictional lore page ("Sühne legion") with illustrations. |
| `shop-p/` | Demo multi-language shop: admin UI + Worker (D1, Durable Object container, Telegram bot, RMB gateway / TRC20 payments). |
| `rcss-backup-runner/` | Worker + container scripts that back up a VPS with restic/rclone and restore it over SSH. |

Each site folder contains `site/` (static mirror), optionally `worker-script/` (deployed bundle), and `worker-settings.json` (Worker settings with binding names; IDs replaced by placeholders).

## Environment variables

The Workers read configuration from Cloudflare bindings, not from files. See [`.env.example`](.env.example) for every binding name grouped by Worker. Key ones:

| Worker | Secrets / vars | Other bindings |
| --- | --- | --- |
| backuplook | `SESSION_HMAC_KEY_V1`, `CSRF_HMAC_KEY_V1`, `RATE_HMAC_KEY_V1`, `PASSWORD_PEPPER_V2`, `BOOTSTRAP_RECORD_V2`, `VPS_STATUS_TOKEN` | D1 `DB`, ratelimit, service `RUNNER` |
| rcss-backup-runner | `RCSS_VPS_HOST`, `RCSS_SSH_PRIVATE_KEY`, `RCSS_SSH_KNOWN_HOSTS`, `RCSS_RCLONE_CONFIG_*`, `RCSS_RESTIC_REPOSITORY_PASSWORD` | D1 `DB`, containers |
| earthstrategy | `DRYRUN_INGEST_KEY` | KV `EARTH_DRYRUN` |
| shop-p | admin / bot / payment secrets (see `.env.example`) | D1 `SHOP_DB`, Durable Object, ratelimit |

## Viewing

The static sites can be opened from any static file server, e.g.:

```bash
npx serve kanban/site
```

Pages that depend on their Worker API (backuplook, shop-p admin, earthstrategy live data) will only show their static shell.

## License

MIT — see [LICENSE](LICENSE). Third-party libraries bundled inside the Worker scripts and site assets (React, viem, @noble/curves, @cloudflare/containers, Inter / JetBrains Mono fonts, etc.) keep their own licenses.

---

## 繁體中文說明

這是 2026-12-06 從 Cloudflare 下線的一批小網站封存：保留靜態前端（wget 鏡像）以及有程式的 Worker 打包檔，只供參考，不是拿來直接部署的。

公開版已去敏感化：不含任何秘密值、資料庫或 KV 資料、帳號中繼資料；網域改成 `*.example.com`，Cloudflare 資源 ID 改成 `YOUR_XXX_HERE`，主機名稱改成通用佔位字。原本私人的文件副本（企劃書）、Cloudflare API 匯出的中繼資料、原始抓取檔、source map 與第三方軟體截圖已移除。

各 Worker 需要的秘密與綁定名稱列在 `.env.example`（只有名稱，沒有值）。
