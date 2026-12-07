(() => {
  "use strict";

  const API = Object.freeze({
    session: "/api/session",
    login: "/api/login",
    changePassword: "/api/password/change",
    logout: "/api/logout",
    dashboard: "/api/dashboard",
    backups: "/api/backups",
    restores: "/api/restores",
  });

  const BACKUP_MODES = new Set(["incremental", "full_independent"]);
  const FULL_INDEPENDENT_CONFIRMATION = "完整獨立備份";
  const RESTORE_CONFIRMATION = "開始自動還原";
  const HISTORY_STATUSES = new Set([
    "queued",
    "starting",
    "running",
    "succeeded",
    "failed",
    "interrupted",
    "uncertain",
  ]);
  const JOB_PHASE_VALUES = new Set([
    "accepted",
    "connecting_ssh",
    "collecting",
    "uploading",
    "verifying",
    "completed",
  ]);
  const ACTIVE_STATUSES = new Set([
    "queued",
    "connecting",
    "collecting",
    "uploading",
    "verifying",
    "running",
    "unknown",
  ]);

  const STATUS_META = Object.freeze({
    queued: { label: "排隊中", className: "status-pill--active" },
    connecting: { label: "正在連線", className: "status-pill--active" },
    collecting: { label: "正在收集", className: "status-pill--active" },
    uploading: { label: "正在上傳", className: "status-pill--active" },
    verifying: { label: "正在驗證", className: "status-pill--active" },
    running: { label: "執行中", className: "status-pill--active" },
    succeeded: { label: "成功", className: "status-pill--success" },
    failed: { label: "失敗", className: "status-pill--failed" },
    unknown: { label: "狀態待確認", className: "status-pill--unknown" },
  });

  const MODE_META = Object.freeze({
    incremental: { label: "增量備份", symbol: "↻" },
    full_independent: { label: "完整獨立備份", symbol: "◇" },
    unknown: { label: "備份工作", symbol: "•" },
  });

  const PHASES = Object.freeze([
    { key: "accepted", label: "已受理" },
    { key: "connected", label: "建立連線" },
    { key: "collected", label: "收集資料" },
    { key: "uploaded", label: "加密上傳" },
    { key: "verified", label: "完整性驗證" },
  ]);

  const ERROR_CATALOG = Object.freeze({
    connection_timeout: {
      code: "備-連-001",
      summary: "無法在期限內連上來源主機。",
      guidance: "請確認來源主機網路與備份登入服務是否可用，再重新執行。",
    },
    host_key_mismatch: {
      code: "備-連-002",
      summary: "來源主機身分指紋與已核准紀錄不同。",
      guidance: "請停止重試並人工確認主機是否重建或可能遭到攔截。",
    },
    authentication_denied: {
      code: "備-認-001",
      summary: "備份專用身分未獲來源主機授權。",
      guidance: "請檢查備份專用公鑰與強制命令設定是否仍有效。",
    },
    source_read_failed: {
      code: "備-讀-001",
      summary: "部分必要來源資料無法讀取。",
      guidance: "請檢查錯誤發生階段與來源資料權限，再決定是否重試。",
    },
    database_export_failed: {
      code: "備-庫-001",
      summary: "至少一個資料庫匯出未完成。",
      guidance: "請確認資料庫容器狀態與備份帳戶的唯讀匯出權限。",
    },
    drive_auth_failed: {
      code: "備-雲-001",
      summary: "Google 雲端硬碟授權已失效。",
      guidance: "請重新完成 Google 授權後，再啟動新的備份工作。",
    },
    drive_quota_exceeded: {
      code: "備-雲-002",
      summary: "Google 雲端硬碟剩餘空間不足。",
      guidance: "請增加可用空間後再重新執行；系統不會自行刪除舊備份。",
    },
    upload_interrupted: {
      code: "備-傳-001",
      summary: "加密上傳過程意外中斷。",
      guidance: "請確認網路恢復後重新執行；未驗證完成的工作不會標為成功。",
    },
    repository_busy: {
      code: "備-鎖-001",
      summary: "備份庫目前正由另一個工作使用。",
      guidance: "請等待現有工作完成並確認狀態後再重試。",
    },
    repository_unavailable: {
      code: "備-庫-002",
      summary: "無法安全開啟指定的加密備份庫。",
      guidance: "請確認雲端儲存與備份密碼設定，勿初始化覆蓋既有備份庫。",
    },
    integrity_failed: {
      code: "備-驗-001",
      summary: "備份完整性驗證未通過。",
      guidance: "請保留此次紀錄，停止將其視為可還原備份並進行人工調查。",
    },
    execution_timeout: {
      code: "備-時-001",
      summary: "執行環境在工作完成前中斷。",
      guidance: "請確認沒有仍在執行的工作後，再重新啟動備份。",
    },
    unknown: {
      code: "備-未-001",
      summary: "發生無法安全分類的內部錯誤。",
      guidance: "請使用追蹤編號查閱去識別化事件，不要公開秘密或原始日誌。",
    },
  });

  const ERROR_ALIASES = Object.freeze({
    "備-連-001": "connection_timeout",
    BACKUP_CONNECT_TIMEOUT: "connection_timeout",
    "BAK-CONN-001": "connection_timeout",
    SSH_CONNECT_TIMEOUT: "connection_timeout",
    CONNECTION_TIMEOUT: "connection_timeout",
    "備-連-002": "host_key_mismatch",
    BACKUP_HOST_KEY_MISMATCH: "host_key_mismatch",
    "備-認-001": "authentication_denied",
    BACKUP_AUTH_REJECTED: "authentication_denied",
    "BAK-AUTH-001": "authentication_denied",
    AUTHENTICATION_DENIED: "authentication_denied",
    "備-讀-001": "source_read_failed",
    BACKUP_SOURCE_READ_FAILED: "source_read_failed",
    "BAK-SOURCE-READ-001": "source_read_failed",
    SOURCE_READ_FAILED: "source_read_failed",
    "備-庫-001": "database_export_failed",
    BACKUP_DATABASE_EXPORT_FAILED: "database_export_failed",
    "BAK-DB-001": "database_export_failed",
    DATABASE_EXPORT_FAILED: "database_export_failed",
    "備-雲-001": "drive_auth_failed",
    BACKUP_DRIVE_AUTH_EXPIRED: "drive_auth_failed",
    "BAK-DRIVE-AUTH-001": "drive_auth_failed",
    DRIVE_AUTH_FAILED: "drive_auth_failed",
    "備-雲-002": "drive_quota_exceeded",
    BACKUP_DRIVE_QUOTA_LOW: "drive_quota_exceeded",
    "BAK-DRIVE-QUOTA-001": "drive_quota_exceeded",
    DRIVE_QUOTA_EXCEEDED: "drive_quota_exceeded",
    "備-傳-001": "upload_interrupted",
    BACKUP_UPLOAD_INTERRUPTED: "upload_interrupted",
    "BAK-UPLOAD-001": "upload_interrupted",
    UPLOAD_INTERRUPTED: "upload_interrupted",
    "備-鎖-001": "repository_busy",
    BACKUP_REPOSITORY_LOCKED: "repository_busy",
    "BAK-REPO-BUSY-001": "repository_busy",
    REPOSITORY_BUSY: "repository_busy",
    "備-庫-002": "repository_unavailable",
    BACKUP_REPOSITORY_UNAVAILABLE: "repository_unavailable",
    "備-驗-001": "integrity_failed",
    BACKUP_INTEGRITY_FAILED: "integrity_failed",
    "BAK-VERIFY-001": "integrity_failed",
    INTEGRITY_FAILED: "integrity_failed",
    "備-時-001": "execution_timeout",
    BACKUP_RUNNER_INTERRUPTED: "execution_timeout",
    "BAK-TIMEOUT-001": "execution_timeout",
    EXECUTION_TIMEOUT: "execution_timeout",
    BACKUP_INTERNAL: "unknown",
  });

  const DATE_FORMATTER = new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  const RELATIVE_FORMATTER = new Intl.RelativeTimeFormat("zh-TW", { numeric: "auto" });

  class ApiError extends Error {
    constructor(status, code) {
      super("API request failed");
      this.name = "ApiError";
      this.status = status;
      this.code = code;
    }
  }

  const state = {
    csrfToken: "",
    authenticated: false,
    requiresPasswordChange: false,
    username: "admin",
    currentPage: "overview",
    currentJob: null,
    dashboard: null,
    dashboardFresh: false,
    historyJobs: [],
    historyCursor: "",
    historyLoading: false,
    pendingBackupMode: "",
    latestRestore: null,
    pollingTimer: 0,
    lastRefreshAt: null,
  };

  const dom = {};

  document.addEventListener("DOMContentLoaded", initialize);

  async function initialize() {
    cacheDom();
    bindEvents();
    setApplicationBusy(true);

    try {
      const session = await apiRequest(API.session, { allowUnauthorized: true });
      requireSessionPayload(session);
      applySession(session);

      if (!state.authenticated) {
        showAuthView();
      } else if (state.requiresPasswordChange) {
        showPasswordChangeView();
      } else {
        await enterPanel();
      }
    } catch (_error) {
      showAuthView("目前無法確認登入狀態，請稍後再試。");
    } finally {
      setApplicationBusy(false);
    }
  }

  function cacheDom() {
    const ids = [
      "app",
      "boot-view",
      "auth-view",
      "password-change-view",
      "panel-view",
      "login-form",
      "login-username",
      "login-password",
      "login-error",
      "login-submit",
      "first-password-form",
      "first-new-password",
      "first-confirm-password",
      "first-password-error",
      "first-password-submit",
      "first-password-logout",
      "sidebar-username",
      "sidebar-user-initial",
      "sidebar-logout",
      "mobile-header-status",
      "main-content",
      "overview-page",
      "history-page",
      "account-page",
      "welcome-name",
      "overview-subtitle",
      "desktop-sync-status",
      "last-refresh-time",
      "attention-banner",
      "attention-title",
      "attention-message",
      "attention-detail",
      "current-status-badge",
      "current-status-title",
      "current-status-meta",
      "last-success-value",
      "last-success-meta",
      "last-failure-value",
      "last-failure-meta",
      "free-space-value",
      "free-space-meta",
      "actions-lock-label",
      "incremental-backup-button",
      "full-backup-button",
      "backup-action-note",
      "restore-action-status",
      "storage-freshness",
      "storage-ring",
      "storage-percent",
      "storage-total",
      "storage-used",
      "storage-backup",
      "storage-observed-at",
      "recent-jobs",
      "history-filters",
      "history-status-filter",
      "history-mode-filter",
      "history-list",
      "history-count",
      "history-load-more",
      "account-username",
      "regular-password-form",
      "regular-current-password",
      "regular-new-password",
      "regular-confirm-password",
      "regular-password-error",
      "regular-password-success",
      "regular-password-submit",
      "account-logout",
      "backup-dialog",
      "backup-confirm-form",
      "backup-dialog-icon",
      "backup-dialog-eyebrow",
      "backup-dialog-title",
      "backup-dialog-description",
      "backup-dialog-facts",
      "full-confirm-field",
      "full-confirm-input",
      "backup-dialog-error",
      "backup-dialog-back",
      "backup-dialog-submit",
      "detail-dialog",
      "restore-dialog",
      "restore-form",
      "restore-target-host",
      "restore-target-port",
      "restore-target-username",
      "restore-target-password",
      "restore-confirmation",
      "restore-dialog-error",
      "restore-dialog-back",
      "restore-dialog-submit",
      "detail-eyebrow",
      "detail-title",
      "detail-close",
      "detail-status",
      "detail-mode",
      "detail-started",
      "detail-duration",
      "detail-timeline",
      "detail-error-section",
      "detail-error-code",
      "detail-error-time",
      "detail-error-summary",
      "detail-error-guidance",
      "detail-trace-id",
      "toast-region",
    ];

    for (const id of ids) {
      dom[toCamelCase(id)] = document.getElementById(id);
    }
  }

  function bindEvents() {
    dom.loginForm.addEventListener("submit", handleLogin);
    dom.firstPasswordForm.addEventListener("submit", handleFirstPasswordChange);
    dom.firstPasswordLogout.addEventListener("click", handleLogout);
    dom.sidebarLogout.addEventListener("click", handleLogout);
    dom.accountLogout.addEventListener("click", handleLogout);
    dom.regularPasswordForm.addEventListener("submit", handleRegularPasswordChange);

    document.querySelectorAll("[data-route]").forEach((button) => {
      button.addEventListener("click", () => showPanelPage(button.dataset.route));
    });

    dom.incrementalBackupButton.addEventListener("click", () => openBackupDialog("incremental"));
    dom.fullBackupButton.addEventListener("click", openRestoreDialog);
    dom.fullConfirmInput.addEventListener("input", updateBackupConfirmationState);
    dom.backupDialogBack.addEventListener("click", closeBackupDialog);
    dom.backupConfirmForm.addEventListener("submit", handleBackupSubmission);
    dom.restoreForm.addEventListener("submit", handleRestoreSubmission);
    dom.restoreDialogBack.addEventListener("click", closeRestoreDialog);
    dom.restoreConfirmation.addEventListener("input", updateRestoreConfirmationState);
    dom.backupDialog.addEventListener("close", resetBackupDialog);

    dom.attentionDetail.addEventListener("click", () => {
      const jobId = dom.attentionDetail.dataset.jobId;
      if (isSafeIdentifier(jobId)) {
        openJobDetail(jobId);
      }
    });

    dom.recentJobs.addEventListener("click", handleDetailButtonClick);
    dom.historyList.addEventListener("click", handleDetailButtonClick);
    dom.detailClose.addEventListener("click", () => dom.detailDialog.close());

    dom.historyFilters.addEventListener("submit", (event) => {
      event.preventDefault();
      loadHistory({ append: false });
    });
    dom.historyLoadMore.addEventListener("click", () => loadHistory({ append: true }));

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && state.authenticated && !state.requiresPasswordChange) {
        loadDashboard({ quiet: true });
      }
    });
  }

  async function apiRequest(path, options = {}) {
    const method = options.method || "GET";
    const url = new URL(path, window.location.origin);

    if (url.origin !== window.location.origin) {
      throw new ApiError(0, "cross_origin_blocked");
    }

    const headers = new Headers({ Accept: "application/json" });
    if (options.body !== undefined) {
      headers.set("Content-Type", "application/json");
    }
    if (method !== "GET" && method !== "HEAD" && state.csrfToken) {
      headers.set("X-CSRF-Token", state.csrfToken);
    }
    if (options.headers) {
      for (const [name, value] of Object.entries(options.headers)) {
        headers.set(name, value);
      }
    }

    const response = await fetch(`${url.pathname}${url.search}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "same-origin",
    });

    const responseToken = response.headers.get("X-CSRF-Token");
    if (responseToken) {
      state.csrfToken = responseToken;
    }

    const payload = await readJsonResponse(response);
    applyCsrfToken(payload);

    if (response.status === 401 && options.allowUnauthorized) {
      return payload && typeof payload === "object"
        ? { ...payload, authenticated: false }
        : { authenticated: false };
    }

    if (!response.ok) {
      const code = safeProtocolCode(payload && payload.code);

      if (response.status === 401 && !options.allowUnauthorized) {
        window.queueMicrotask(() => showAuthView("登入已失效，請重新登入。"));
      } else if (
        response.status === 403 &&
        (code === "AUTH_PASSWORD_CHANGE_REQUIRED" || code === "password_change_required")
      ) {
        window.queueMicrotask(showPasswordChangeView);
      }

      throw new ApiError(response.status, code);
    }

    if (!isPlainApiObject(payload)) {
      throw new ApiError(502, "RESPONSE_INVALID");
    }
    return payload;
  }

  async function readJsonResponse(response) {
    const contentType = response.headers.get("Content-Type") || "";
    if (!contentType.toLowerCase().includes("application/json")) {
      return null;
    }
    try {
      return await response.json();
    } catch (_error) {
      return null;
    }
  }

  function isPlainApiObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function hasValidCsrfToken(payload) {
    return (
      typeof payload.csrfToken === "string" &&
      payload.csrfToken.length > 0 &&
      payload.csrfToken.length <= 512
    );
  }

  function requireSessionPayload(payload, expectedAuthenticated, expectedPasswordChange) {
    if (
      !isPlainApiObject(payload) ||
      typeof payload.authenticated !== "boolean" ||
      typeof payload.requiresPasswordChange !== "boolean" ||
      !hasValidCsrfToken(payload) ||
      (expectedAuthenticated !== undefined &&
        payload.authenticated !== expectedAuthenticated) ||
      (expectedPasswordChange !== undefined &&
        payload.requiresPasswordChange !== expectedPasswordChange)
    ) {
      throw new ApiError(502, "RESPONSE_INVALID");
    }
    return payload;
  }

  function isNullableNonnegativeSafeInteger(value) {
    return value === null || (Number.isSafeInteger(value) && value >= 0);
  }

  function isSafePublicError(value, allowPhase) {
    if (value === null) {
      return true;
    }
    return (
      isPlainApiObject(value) &&
      typeof value.code === "string" &&
      value.code.length > 0 &&
      value.code.length <= 64 &&
      (!allowPhase || value.phase === null || JOB_PHASE_VALUES.has(value.phase)) &&
      typeof value.displayCode === "string" &&
      value.displayCode.length > 0 &&
      value.displayCode.length <= 64 &&
      typeof value.summary === "string" &&
      value.summary.length > 0 &&
      value.summary.length <= 1_000 &&
      typeof value.action === "string" &&
      value.action.length > 0 &&
      value.action.length <= 1_000
    );
  }

  function requireJobPayload(raw, expectations = {}) {
    if (
      !isPlainApiObject(raw) ||
      !isSafeIdentifier(raw.id) ||
      !BACKUP_MODES.has(raw.mode) ||
      !HISTORY_STATUSES.has(raw.status) ||
      !JOB_PHASE_VALUES.has(raw.phase) ||
      !Number.isSafeInteger(raw.requestedAt) ||
      raw.requestedAt < 0 ||
      !isNullableNonnegativeSafeInteger(raw.startedAt) ||
      !isNullableNonnegativeSafeInteger(raw.completedAt) ||
      !isNullableNonnegativeSafeInteger(raw.lastHeartbeatAt) ||
      typeof raw.integrityVerified !== "boolean" ||
      !Number.isSafeInteger(raw.snapshotsCreated) ||
      raw.snapshotsCreated < 0 ||
      !isNullableNonnegativeSafeInteger(raw.bytesProcessed) ||
      !isNullableNonnegativeSafeInteger(raw.bytesAdded) ||
      !isNullableNonnegativeSafeInteger(raw.repositoryBytes) ||
      !isSafePublicError(raw.error, true) ||
      (raw.traceId !== null && !isSafeIdentifier(raw.traceId)) ||
      (expectations.id !== undefined && raw.id !== expectations.id) ||
      (expectations.mode !== undefined && raw.mode !== expectations.mode)
    ) {
      throw new ApiError(502, "RESPONSE_INVALID");
    }
    return normalizeJob(raw);
  }

  function requireStoragePayload(raw) {
    if (raw === null) {
      return;
    }
    if (
      !isPlainApiObject(raw) ||
      !Number.isSafeInteger(raw.observedAt) ||
      raw.observedAt < 0 ||
      !isNullableNonnegativeSafeInteger(raw.totalBytes) ||
      !isNullableNonnegativeSafeInteger(raw.usedBytes) ||
      !isNullableNonnegativeSafeInteger(raw.freeBytes) ||
      !isNullableNonnegativeSafeInteger(raw.backupBytes) ||
      !isSafePublicError(raw.error, false)
    ) {
      throw new ApiError(502, "RESPONSE_INVALID");
    }
  }

  function requireRestorePayload(raw) {
    if (raw === null) {
      return;
    }
    if (
      !isPlainApiObject(raw) ||
      !isSafeIdentifier(raw.id) ||
      !["starting", "restoring", "succeeded", "partial", "failed"].includes(raw.status) ||
      ![
        "accepted",
        "connecting_ssh",
        "installing_agent",
        "repository",
        "system_settings",
        "docker",
        "services",
        "completed",
      ].includes(raw.phase) ||
      typeof raw.target !== "string" ||
      raw.target.length < 3 ||
      raw.target.length > 260 ||
      typeof raw.username !== "string" ||
      !/^[a-z_][a-z0-9_-]{0,31}$/.test(raw.username) ||
      !Number.isSafeInteger(raw.requestedAt) ||
      raw.requestedAt < 0 ||
      !isNullableNonnegativeSafeInteger(raw.startedAt) ||
      !isNullableNonnegativeSafeInteger(raw.completedAt) ||
      !isNullableNonnegativeSafeInteger(raw.lastHeartbeatAt) ||
      !Number.isSafeInteger(raw.servicesRestored) ||
      raw.servicesRestored < 0 ||
      !Number.isSafeInteger(raw.servicesFailed) ||
      raw.servicesFailed < 0 ||
      !Number.isSafeInteger(raw.settingsSkipped) ||
      raw.settingsSkipped < 0 ||
      (raw.safeErrorCode !== null &&
        (typeof raw.safeErrorCode !== "string" || raw.safeErrorCode.length > 64)) ||
      typeof raw.agentVersion !== "string" ||
      raw.agentVersion.length < 1 ||
      raw.agentVersion.length > 64
    ) {
      throw new ApiError(502, "RESPONSE_INVALID");
    }
  }

  function requireDashboardPayload(payload) {
    if (
      !isPlainApiObject(payload) ||
      !Array.isArray(payload.recentJobs) ||
      !isPlainApiObject(payload.runner) ||
      !["ready", "busy", "degraded", "unknown"].includes(payload.runner.status) ||
      !Number.isSafeInteger(payload.runner.checkedAt) ||
      payload.runner.checkedAt < 0 ||
      (payload.runner.activeJobId !== null &&
        !isSafeIdentifier(payload.runner.activeJobId)) ||
      !Number.isSafeInteger(payload.observedAt) ||
      payload.observedAt < 0
    ) {
      throw new ApiError(502, "RESPONSE_INVALID");
    }
    for (const key of ["currentJob", "lastSuccess", "lastFailure"]) {
      if (payload[key] !== null) {
        requireJobPayload(payload[key]);
      }
    }
    payload.recentJobs.forEach((job) => requireJobPayload(job));
    requireStoragePayload(payload.storage);
    requireRestorePayload(payload.latestRestore);
    return payload;
  }

  function applyCsrfToken(payload) {
    if (!payload || typeof payload !== "object") {
      return;
    }
    const token = payload.csrfToken || (payload.session && payload.session.csrfToken);
    if (typeof token === "string" && token.length > 0 && token.length <= 512) {
      state.csrfToken = token;
    }
  }

  function applySession(payload) {
    state.authenticated = payload.authenticated === true;
    state.requiresPasswordChange = payload.requiresPasswordChange === true;
    state.username = safeAccountName(payload.username || "admin");
    applyCsrfToken(payload);
  }

  async function handleLogin(event) {
    event.preventDefault();
    hideMessage(dom.loginError);

    const username = dom.loginUsername.value.trim();
    const password = dom.loginPassword.value;
    if (!username || !password) {
      showMessage(dom.loginError, "請輸入帳號與密碼。");
      return;
    }

    setButtonLoading(dom.loginSubmit, true);
    try {
      const payload = await apiRequest(API.login, {
        method: "POST",
        body: { username, password },
      });
      requireSessionPayload(payload, true);
      dom.loginPassword.value = "";
      applySession(payload);

      if (state.requiresPasswordChange) {
        showPasswordChangeView();
      } else {
        await enterPanel();
      }
    } catch (error) {
      dom.loginPassword.value = "";
      if (error instanceof ApiError && error.status === 429) {
        showMessage(dom.loginError, "登入嘗試過於頻繁，請稍後再試。");
      } else if (error instanceof ApiError && error.status === 401) {
        showMessage(dom.loginError, "帳號或密碼不正確，請再試一次。");
      } else {
        showMessage(dom.loginError, "目前無法完成登入，請稍後再試。");
      }
      dom.loginPassword.focus();
    } finally {
      setButtonLoading(dom.loginSubmit, false);
    }
  }

  async function handleFirstPasswordChange(event) {
    event.preventDefault();
    hideMessage(dom.firstPasswordError);

    const newPassword = dom.firstNewPassword.value;
    const confirmation = dom.firstConfirmPassword.value;
    const validation = validateNewPassword(newPassword, confirmation);
    if (validation) {
      showMessage(dom.firstPasswordError, validation);
      return;
    }

    setButtonLoading(dom.firstPasswordSubmit, true);
    try {
      const payload = await apiRequest(API.changePassword, {
        method: "POST",
        body: { newPassword },
      });
      if (payload.changed !== true) {
        throw new ApiError(502, "RESPONSE_INVALID");
      }
      requireSessionPayload(payload, true, false);
      clearPasswordInputs();
      applySession(payload);
      await enterPanel();
      showToast("密碼已更新，新的安全工作階段已建立。", "success");
    } catch (error) {
      showMessage(dom.firstPasswordError, passwordChangeErrorMessage(error));
    } finally {
      setButtonLoading(dom.firstPasswordSubmit, false);
    }
  }

  async function handleRegularPasswordChange(event) {
    event.preventDefault();
    hideMessage(dom.regularPasswordError);
    hideMessage(dom.regularPasswordSuccess);

    const currentPassword = dom.regularCurrentPassword.value;
    const newPassword = dom.regularNewPassword.value;
    const confirmation = dom.regularConfirmPassword.value;
    if (!currentPassword) {
      showMessage(dom.regularPasswordError, "請輸入目前密碼。");
      return;
    }

    const validation = validateNewPassword(newPassword, confirmation);
    if (validation) {
      showMessage(dom.regularPasswordError, validation);
      return;
    }

    if (currentPassword === newPassword) {
      showMessage(dom.regularPasswordError, "新密碼不能與目前密碼相同。");
      return;
    }

    setButtonLoading(dom.regularPasswordSubmit, true);
    try {
      const payload = await apiRequest(API.changePassword, {
        method: "POST",
        body: { currentPassword, newPassword },
      });
      if (payload.changed !== true) {
        throw new ApiError(502, "RESPONSE_INVALID");
      }
      requireSessionPayload(payload, true, false);
      clearPasswordInputs();
      applySession(payload);
      showMessage(dom.regularPasswordSuccess, "密碼已安全更新。所有舊工作階段已失效。" );
    } catch (error) {
      showMessage(dom.regularPasswordError, passwordChangeErrorMessage(error));
    } finally {
      setButtonLoading(dom.regularPasswordSubmit, false);
    }
  }

  function validateNewPassword(password, confirmation) {
    const normalizedPassword = typeof password === "string" ? password.normalize("NFC") : "";
    const normalizedConfirmation =
      typeof confirmation === "string" ? confirmation.normalize("NFC") : "";
    const codePointLength = Array.from(normalizedPassword).length;
    if (!normalizedPassword || codePointLength < 15) {
      return "新密碼至少需要 15 個字元。";
    }
    if (codePointLength > 128 || new TextEncoder().encode(normalizedPassword).byteLength > 512) {
      return "新密碼長度超過允許範圍。";
    }
    if (normalizedPassword !== normalizedConfirmation) {
      return "兩次輸入的新密碼不一致。";
    }
    return "";
  }

  function passwordChangeErrorMessage(error) {
    if (error instanceof ApiError && error.status === 400) {
      return "新密碼不符合安全要求，請改用更長且未曾使用的密碼。";
    }
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      return "目前密碼不正確，或工作階段已失效。";
    }
    if (error instanceof ApiError && error.status === 429) {
      return "嘗試次數過多，請稍後再試。";
    }
    return "目前無法更新密碼，請稍後再試。";
  }

  async function handleLogout() {
    try {
      const payload = await apiRequest(API.logout, { method: "POST", body: {} });
      requireSessionPayload(payload, false, false);
      clearSessionState();
      applyCsrfToken(payload);
      showAuthView();
    } catch (_error) {
      showToast("目前無法確認登出結果，請稍後再試。", "error");
    }
  }

  function clearSessionState() {
    state.csrfToken = "";
    state.authenticated = false;
    state.requiresPasswordChange = false;
    state.currentJob = null;
    state.dashboard = null;
    state.dashboardFresh = false;
    state.historyJobs = [];
    state.historyCursor = "";
    stopPolling();
    clearPasswordInputs();
  }

  async function enterPanel() {
    state.authenticated = true;
    state.requiresPasswordChange = false;
    updateAccountLabels();
    setVisibleView("panel");
    showPanelPage("overview");
    startPolling();
    await loadDashboard();
  }

  function showAuthView(message = "") {
    stopPolling();
    state.authenticated = false;
    state.requiresPasswordChange = false;
    clearPasswordInputs();
    setVisibleView("auth");
    if (message) {
      showMessage(dom.loginError, message);
    } else {
      hideMessage(dom.loginError);
    }
    window.setTimeout(() => dom.loginUsername.focus(), 0);
  }

  function showPasswordChangeView() {
    stopPolling();
    state.authenticated = true;
    state.requiresPasswordChange = true;
    clearPasswordInputs();
    setVisibleView("password");
    hideMessage(dom.firstPasswordError);
    window.setTimeout(() => dom.firstNewPassword.focus(), 0);
  }

  function setVisibleView(view) {
    dom.bootView.hidden = view !== "boot";
    dom.authView.hidden = view !== "auth";
    dom.passwordChangeView.hidden = view !== "password";
    dom.panelView.hidden = view !== "panel";
  }

  function showPanelPage(route) {
    if (!new Set(["overview", "history", "account"]).has(route)) {
      return;
    }
    state.currentPage = route;
    dom.overviewPage.hidden = route !== "overview";
    dom.historyPage.hidden = route !== "history";
    dom.accountPage.hidden = route !== "account";

    document.querySelectorAll("[data-route]").forEach((button) => {
      const isActive = button.dataset.route === route;
      button.classList.toggle("is-active", isActive);
      if (isActive) {
        button.setAttribute("aria-current", "page");
      } else {
        button.removeAttribute("aria-current");
      }
    });

    if (route === "history" && state.historyJobs.length === 0) {
      loadHistory({ append: false });
    }
    window.scrollTo({ top: 0, behavior: "auto" });
    dom.mainContent.focus({ preventScroll: true });
  }

  async function loadDashboard(options = {}) {
    if (!state.authenticated || state.requiresPasswordChange) {
      return;
    }
    if (!options.quiet) {
      setSyncState("loading", "資料同步中", "正在取得最新狀態");
    }

    try {
      const payload = requireDashboardPayload(await apiRequest(API.dashboard));
      const dashboard = normalizeDashboard(payload);
      state.dashboard = dashboard;
      state.currentJob = dashboard.currentJob;
      state.dashboardFresh = true;
      state.lastRefreshAt = new Date();
      renderDashboard(dashboard);
      setSyncState("current", "資料已更新", `更新於 ${formatTimeOnly(state.lastRefreshAt)}`);
    } catch (_error) {
      state.dashboardFresh = false;
      updateBackupActionAvailability();
      setSyncState("stale", "資料暫時無法更新", "顯示最後一次成功取得的資訊");
      if (!options.quiet) {
        showToast("目前無法取得最新備份狀態。", "error");
      }
    }
  }

  function normalizeDashboard(payload) {
    const recentJobs = payload.recentJobs.slice(0, 20).map(normalizeJob);
    const currentJob = payload.currentJob === null
      ? null
      : normalizeJob(payload.currentJob);
    const lastSuccess = payload.lastSuccess === null
      ? null
      : normalizeJob(payload.lastSuccess);
    const lastFailure = payload.lastFailure === null
      ? null
      : normalizeJob(payload.lastFailure);

    return {
      currentJob,
      lastSuccess,
      lastFailure,
      recentJobs: recentJobs.slice(0, 5),
      storage: normalizeStorage(payload.storage || {}),
      latestRestore: payload.latestRestore === null ? null : normalizeRestore(payload.latestRestore),
      runner: normalizeRunner(payload.runner),
      observedAt: safeDateValue(payload.observedAt),
    };
  }

  function normalizeRestore(raw) {
    return {
      id: safeJobIdentifier(raw.id),
      status: raw.status,
      phase: raw.phase,
      target: raw.target,
      username: raw.username,
      requestedAt: safeDateValue(raw.requestedAt),
      startedAt: safeDateValue(raw.startedAt),
      completedAt: safeDateValue(raw.completedAt),
      servicesRestored: raw.servicesRestored,
      servicesFailed: raw.servicesFailed,
      settingsSkipped: raw.settingsSkipped,
      safeErrorCode: raw.safeErrorCode,
      agentVersion: raw.agentVersion,
    };
  }

  function normalizeJob(rawValue) {
    const raw = rawValue && typeof rawValue === "object" ? rawValue : {};
    const mode = BACKUP_MODES.has(raw.mode) ? raw.mode : "unknown";
    const status = normalizeStatus(raw.status || raw.result);
    const phase = normalizePhase(raw.phase, status);
    const requestedAt = safeDateValue(raw.requestedAt ?? raw.createdAt);
    const startedAt =
      safeDateValue(raw.startedAt ?? raw.startTime) || requestedAt;
    const completedAt = safeDateValue(raw.completedAt ?? raw.finishedAt ?? raw.endTime);
    let durationSeconds = finiteNumber(raw.durationSeconds);
    if (durationSeconds === null && startedAt && completedAt) {
      durationSeconds = Math.max(0, (new Date(completedAt).getTime() - new Date(startedAt).getTime()) / 1000);
    }

    const error = normalizeSafeError(raw.error || raw.sanitizedError, status);
    if (error) {
      if (!error.occurredAt) {
        error.occurredAt = completedAt || safeDateValue(raw.lastHeartbeatAt) || startedAt;
      }
      if (!error.traceId) {
        error.traceId = safeTraceIdentifier(raw.traceId);
      }
    }

    return {
      id: safeJobIdentifier(raw.id || raw.jobId),
      mode,
      status,
      phase,
      startedAt,
      completedAt,
      durationSeconds,
      bytesAdded: firstFiniteNumber(raw.bytesAdded, raw.addedBytes, raw.bytesTransferred),
      bytesScanned: firstFiniteNumber(raw.bytesScanned, raw.scannedBytes, raw.bytesProcessed),
      integrityStatus: normalizeIntegrity(
        raw.integrityVerified === true
          ? "passed"
          : raw.integrityVerified === false
            ? "unknown"
            : raw.integrityStatus || raw.integrity,
      ),
      error,
    };
  }

  function normalizeStorage(rawValue) {
    const raw = rawValue && typeof rawValue === "object" ? rawValue : {};
    const totalBytes = firstFiniteNumber(raw.totalBytes, raw.total);
    const usedBytes = firstFiniteNumber(raw.usedBytes, raw.used);
    let freeBytes = firstFiniteNumber(raw.freeBytes, raw.availableBytes, raw.free);
    if (freeBytes === null && totalBytes !== null && usedBytes !== null) {
      freeBytes = Math.max(0, totalBytes - usedBytes);
    }

    return {
      available:
        raw.available !== false &&
        totalBytes !== null &&
        totalBytes > 0 &&
        usedBytes !== null &&
        usedBytes >= 0 &&
        usedBytes <= totalBytes &&
        freeBytes !== null &&
        freeBytes >= 0 &&
        freeBytes <= totalBytes,
      totalBytes,
      usedBytes,
      freeBytes,
      backupBytes: firstFiniteNumber(raw.backupBytes, raw.repositoryBytes, raw.backupSizeBytes),
      observedAt: safeDateValue(raw.observedAt || raw.updatedAt),
      error: normalizeSafeError(raw.error, raw.error ? "failed" : "succeeded"),
    };
  }

  function normalizeRunner(rawValue) {
    const raw = rawValue && typeof rawValue === "object" ? rawValue : {};
    const checkedAt = safeDateValue(raw.checkedAt);
    const status =
      ["ready", "busy", "degraded", "unknown"].includes(raw.status) &&
      checkedAt &&
      !isStale(checkedAt, 60 * 1000)
        ? raw.status
        : "unknown";
    return {
      status,
      checkedAt,
    };
  }

  function normalizeSafeError(rawValue, status) {
    if (!rawValue && status !== "failed") {
      return null;
    }
    const raw = rawValue && typeof rawValue === "object" ? rawValue : {};
    const originalCode = safeProtocolCode(raw.code || raw.category || raw.kind);
    const catalogKey = ERROR_ALIASES[originalCode] || normalizeErrorKey(originalCode);
    const catalog = ERROR_CATALOG[catalogKey] || ERROR_CATALOG.unknown;
    const hasServerPresentation =
      typeof raw.displayCode === "string" &&
      raw.displayCode.length > 0 &&
      raw.displayCode.length <= 64 &&
      typeof raw.summary === "string" &&
      raw.summary.length > 0 &&
      raw.summary.length <= 1_000 &&
      typeof raw.action === "string" &&
      raw.action.length > 0 &&
      raw.action.length <= 1_000;

    return {
      code: hasServerPresentation ? raw.displayCode : catalog.code,
      summary: hasServerPresentation ? raw.summary : catalog.summary,
      guidance: hasServerPresentation ? raw.action : catalog.guidance,
      occurredAt: safeDateValue(raw.occurredAt || raw.time),
      traceId: safeTraceIdentifier(raw.traceId || raw.correlationId),
    };
  }

  function normalizeErrorKey(value) {
    const normalized = String(value || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
    return Object.prototype.hasOwnProperty.call(ERROR_CATALOG, normalized) ? normalized : "unknown";
  }

  function normalizeStatus(value) {
    const normalized = String(value || "").trim().toLowerCase();
    const aliases = {
      pending: "queued",
      accepted: "queued",
      queued: "queued",
      starting: "connecting",
      connecting: "connecting",
      connected: "collecting",
      collecting: "collecting",
      running: "running",
      uploading: "uploading",
      uploaded: "verifying",
      verifying: "verifying",
      verified: "succeeded",
      success: "succeeded",
      succeeded: "succeeded",
      completed: "succeeded",
      failure: "failed",
      failed: "failed",
      interrupted: "failed",
      error: "failed",
      uncertain: "unknown",
      stale: "unknown",
      unknown: "unknown",
    };
    return aliases[normalized] || "unknown";
  }

  function normalizePhase(value, status) {
    const normalized = String(value || "").trim().toLowerCase();
    const aliases = {
      queued: "accepted",
      accepted: "accepted",
      connecting: "accepted",
      connecting_ssh: "connected",
      connected: "connected",
      collecting: "collected",
      collected: "collected",
      uploading: "uploaded",
      uploaded: "uploaded",
      verifying: "verified",
      verified: "verified",
      completed: "verified",
    };
    if (aliases[normalized]) {
      return aliases[normalized];
    }
    if (status === "succeeded") {
      return "verified";
    }
    if (status === "queued") {
      return "accepted";
    }
    return "accepted";
  }

  function normalizeIntegrity(value) {
    const normalized = String(value || "").trim().toLowerCase();
    if (["passed", "verified", "success", "ok"].includes(normalized)) {
      return "passed";
    }
    if (["failed", "error"].includes(normalized)) {
      return "failed";
    }
    return "unknown";
  }

  function renderDashboard(dashboard) {
    state.latestRestore = dashboard.latestRestore;
    renderCurrentJob(dashboard.currentJob, dashboard.runner);
    renderLastResult(dashboard.lastSuccess, "success");
    renderLastResult(dashboard.lastFailure, "failure");
    renderStorage(dashboard.storage);
    renderRecentJobs(dashboard.recentJobs);
    renderAttention(dashboard.lastFailure, dashboard.lastSuccess, dashboard.currentJob, dashboard.runner);
    updateBackupActionAvailability();

    if (dashboard.currentJob) {
      dom.overviewSubtitle.textContent = "VPS 正在直接備份至 Google Drive，頁面會自動更新。";
    } else if (dashboard.runner.status !== "ready") {
      dom.overviewSubtitle.textContent = "目前尚未取得 VPS 的最新狀態。";
    } else {
      dom.overviewSubtitle.textContent = "目前沒有執行中的工作；下一次由 VPS 排程自動啟動。";
    }
  }

  function renderCurrentJob(job, runner) {
    if (!job) {
      if (!runner || runner.status !== "ready") {
        setStatusPill(dom.currentStatusBadge, "unknown");
        dom.currentStatusTitle.textContent = "執行環境狀態待確認";
        dom.currentStatusMeta.textContent = "網頁不會介入 VPS 備份工作";
        return;
      }
      setStatusPill(dom.currentStatusBadge, "succeeded", "待命");
      dom.currentStatusTitle.textContent = "沒有執行中的工作";
      dom.currentStatusMeta.textContent = "等待 VPS 每日排程";
      return;
    }
    const statusMeta = STATUS_META[job.status] || STATUS_META.unknown;
    setStatusPill(dom.currentStatusBadge, job.status);
    dom.currentStatusTitle.textContent = statusMeta.label;
    dom.currentStatusMeta.textContent = `${modeLabel(job.mode)} · ${formatRelativeTime(job.startedAt)}`;
  }

  function renderLastResult(job, kind) {
    const valueElement = kind === "success" ? dom.lastSuccessValue : dom.lastFailureValue;
    const metaElement = kind === "success" ? dom.lastSuccessMeta : dom.lastFailureMeta;
    if (!job) {
      valueElement.textContent = kind === "success" ? "尚無成功紀錄" : "沒有失敗紀錄";
      metaElement.textContent = "尚無資料";
      return;
    }
    valueElement.textContent = formatRelativeTime(job.completedAt || job.startedAt);
    metaElement.textContent = `${modeLabel(job.mode)} · ${formatDateTime(job.completedAt || job.startedAt)}`;
  }

  function renderStorage(storage) {
    const isAvailable = storage && storage.available;
    if (!isAvailable) {
      const safeError = storage && storage.error;
      dom.storageRing.style.setProperty("--storage-percent", "0%");
      dom.storageRing.setAttribute("aria-label", "目前無法取得儲存空間使用比例");
      dom.storagePercent.textContent = "—";
      dom.storageTotal.textContent = "無法取得";
      dom.storageUsed.textContent = "無法取得";
      dom.storageBackup.textContent = "無法取得";
      dom.storageObservedAt.textContent = safeError
        ? `${safeError.code} · ${safeError.summary}`
        : "目前無法取得容量資訊；舊資料不會被當成零。";
      dom.storageFreshness.textContent = "無法取得";
      dom.storageFreshness.className = "freshness-label is-error";
      dom.freeSpaceValue.textContent = "無法取得";
      dom.freeSpaceMeta.textContent = safeError ? safeError.code : "等待雲端硬碟回應";
      return;
    }

    const total = storage.totalBytes;
    const used = storage.usedBytes;
    const free = storage.freeBytes;
    const percent = total > 0 ? Math.min(100, Math.max(0, (used / total) * 100)) : 0;
    const stale = isStale(storage.observedAt, 26 * 60 * 60 * 1000);

    dom.storageRing.style.setProperty("--storage-percent", `${percent.toFixed(1)}%`);
    dom.storageRing.setAttribute("aria-label", `儲存空間已使用 ${Math.round(percent)}%`);
    dom.storagePercent.textContent = `${Math.round(percent)}%`;
    dom.storageTotal.textContent = formatBytes(total);
    dom.storageUsed.textContent = formatBytes(used);
    dom.storageBackup.textContent = storage.backupBytes === null
      ? "未掃描"
      : formatBytes(storage.backupBytes);
    dom.storageObservedAt.textContent = storage.error
      ? `${storage.error.code} · ${storage.error.summary}`
      : storage.observedAt
        ? `${stale ? "非即時資料，" : ""}更新於 ${formatDateTime(storage.observedAt)}`
        : "容量提供端未附更新時間";
    dom.storageFreshness.textContent = storage.error
      ? "容量狀態待確認"
      : stale
        ? "非即時資料"
        : "資料已更新";
    dom.storageFreshness.className = storage.error
      ? "freshness-label is-error"
      : stale
        ? "freshness-label is-stale"
        : "freshness-label is-current";
    dom.freeSpaceValue.textContent = formatBytes(free);
    dom.freeSpaceMeta.textContent = `總容量 ${formatBytes(total)}`;
  }

  function renderRecentJobs(jobs) {
    clearChildren(dom.recentJobs);
    if (!jobs.length) {
      dom.recentJobs.append(createEmptyState("尚無備份紀錄", "完成第一筆備份後會顯示在這裡。", true));
      return;
    }
    for (const job of jobs) {
      dom.recentJobs.append(createRecentJobRow(job));
    }
  }

  function createRecentJobRow(job) {
    const row = createElement("article", "job-item");
    const modeCell = createElement("div", "job-item__mode");
    const symbol = createElement("span", "job-item__symbol", modeSymbol(job.mode));
    symbol.setAttribute("aria-hidden", "true");
    const modeCopy = createElement("div");
    modeCopy.append(createElement("strong", "", modeLabel(job.mode)));
    modeCopy.append(createElement("span", "", displayJobIdentifier(job.id)));
    modeCell.append(symbol, modeCopy);

    const status = createElement("span", "status-pill");
    setStatusPill(status, job.status);
    const time = createElement("span", "job-item__time", formatDateTime(job.startedAt));
    const duration = createElement("span", "job-item__duration", formatDuration(job.durationSeconds));
    const bytes = createElement("span", "job-item__bytes", formatBytes(job.bytesAdded));
    const detail = createDetailButton(job.id);
    row.append(modeCell, status, time, duration, bytes, detail);
    return row;
  }

  function renderAttention(lastFailure, lastSuccess, currentJob, runner) {
    dom.attentionBanner.hidden = true;
    dom.attentionDetail.dataset.jobId = "";

    if (currentJob && currentJob.status === "unknown") {
      dom.attentionTitle.textContent = "執行狀態仍待確認";
      dom.attentionMessage.textContent = "為避免重疊工作，新的備份暫時無法啟動。";
      dom.attentionDetail.hidden = !isSafeIdentifier(currentJob.id);
      dom.attentionDetail.dataset.jobId = currentJob.id;
      dom.attentionBanner.hidden = false;
      return;
    }

    if (!runner || runner.status !== "ready") {
      dom.attentionTitle.textContent =
        runner && runner.status === "busy" ? "執行環境目前忙碌" : "執行環境狀態待確認";
      dom.attentionMessage.textContent = "為避免重疊或不明工作，新的備份暫時無法啟動。";
      dom.attentionDetail.hidden = true;
      dom.attentionBanner.hidden = false;
      return;
    }

    if (!lastFailure) {
      return;
    }
    const failureTime = dateMilliseconds(lastFailure.completedAt || lastFailure.startedAt);
    const successTime = lastSuccess ? dateMilliseconds(lastSuccess.completedAt || lastSuccess.startedAt) : 0;
    if (failureTime <= successTime) {
      return;
    }
    const safeError = lastFailure.error || normalizeSafeError(null, "failed");
    dom.attentionTitle.textContent = "最近一筆備份未完成";
    dom.attentionMessage.textContent = `${safeError.code} · ${safeError.summary}`;
    dom.attentionDetail.hidden = !isSafeIdentifier(lastFailure.id);
    dom.attentionDetail.dataset.jobId = lastFailure.id;
    dom.attentionBanner.hidden = false;
  }

  function updateBackupActionAvailability() {
    dom.incrementalBackupButton.disabled = true;
    const restoreActive =
      state.latestRestore &&
      ["starting", "restoring"].includes(state.latestRestore.status);
    dom.fullBackupButton.disabled = !state.dashboardFresh || restoreActive;
    dom.actionsLockLabel.textContent = restoreActive ? "還原進行中" : "還原入口已就緒";
    dom.backupActionNote.textContent = state.currentJob
      ? "備份由 VPS 執行中；還原入口會保持獨立，不會停止或介入來源服務。"
      : "備份由 VPS 每日排程啟動；本頁只會在你明確送出目標資料後啟動還原。";
    renderRestoreStatus(state.latestRestore);
  }

  function renderRestoreStatus(job) {
    if (!job) {
      dom.restoreActionStatus.textContent = "尚未執行還原工作；目前第一版尚未經乾淨主機驗收。";
      return;
    }
    const statusLabels = {
      starting: "正在建立安全引導",
      restoring: "目標主機正在還原",
      succeeded: "還原工作已完成",
      partial: "服務已盡量還原，部分項目已略過",
      failed: "還原工作未完成",
    };
    const phaseLabels = {
      accepted: "已受理",
      connecting_ssh: "連接目標主機",
      installing_agent: "安裝還原 Agent",
      repository: "開啟加密備份庫",
      system_settings: "套用系統設定",
      docker: "還原容器資料",
      services: "啟動服務",
      completed: "完成",
    };
    const counts = `服務成功 ${job.servicesRestored}、失敗 ${job.servicesFailed}、設定略過 ${job.settingsSkipped}`;
    dom.restoreActionStatus.textContent = `${statusLabels[job.status]} · ${phaseLabels[job.phase]} · ${job.target} · ${counts}`;
  }

  function setSyncState(kind, title, subtitle) {
    dom.desktopSyncStatus.className = `sync-status${kind === "current" ? " is-current" : kind === "stale" ? " is-stale" : ""}`;
    const desktopTitle = dom.desktopSyncStatus.querySelector("strong");
    if (desktopTitle) {
      desktopTitle.textContent = title;
    }
    dom.lastRefreshTime.textContent = subtitle;

    dom.mobileHeaderStatus.className = `connection-badge${kind === "current" ? " is-current" : kind === "stale" ? " is-stale" : ""}`;
    const mobileTitle = dom.mobileHeaderStatus.querySelector("strong");
    if (mobileTitle) {
      mobileTitle.textContent = title;
    }
  }

  async function loadHistory({ append }) {
    if (state.historyLoading) {
      return;
    }
    state.historyLoading = true;
    dom.historyLoadMore.disabled = true;
    if (!append) {
      clearChildren(dom.historyList);
      dom.historyList.append(createEmptyState("正在載入紀錄", "請稍候片刻。"));
    }

    const query = new URLSearchParams();
    query.set("limit", "20");
    if (append && state.historyCursor) {
      query.set("cursor", state.historyCursor);
    }
    if (dom.historyStatusFilter.value && HISTORY_STATUSES.has(dom.historyStatusFilter.value)) {
      query.set("status", dom.historyStatusFilter.value);
    }
    if (dom.historyModeFilter.value && BACKUP_MODES.has(dom.historyModeFilter.value)) {
      query.set("mode", dom.historyModeFilter.value);
    }

    try {
      const payload = await apiRequest(`${API.backups}?${query.toString()}`);
      if (
        !Array.isArray(payload.items) ||
        (payload.nextCursor !== null && !safeCursor(payload.nextCursor))
      ) {
        throw new ApiError(502, "RESPONSE_INVALID");
      }
      const jobs = payload.items.map((job) => requireJobPayload(job));
      state.historyJobs = append ? deduplicateJobs([...state.historyJobs, ...jobs]) : jobs;
      state.historyCursor = payload.nextCursor === null ? "" : payload.nextCursor;
      renderHistory();
    } catch (_error) {
      if (!append) {
        clearChildren(dom.historyList);
        dom.historyList.append(createEmptyState("目前無法取得紀錄", "請稍後重新整理再試。"));
      }
      showToast("備份紀錄暫時無法載入。", "error");
    } finally {
      state.historyLoading = false;
      dom.historyLoadMore.disabled = false;
    }
  }

  function renderHistory() {
    clearChildren(dom.historyList);
    if (!state.historyJobs.length) {
      dom.historyList.append(createEmptyState("沒有符合條件的紀錄", "請調整篩選條件後再試。"));
      dom.historyCount.textContent = "0 筆紀錄";
      dom.historyLoadMore.hidden = true;
      return;
    }

    for (const job of state.historyJobs) {
      dom.historyList.append(createHistoryRow(job));
    }
    dom.historyCount.textContent = `目前顯示 ${state.historyJobs.length} 筆紀錄`;
    dom.historyLoadMore.hidden = !state.historyCursor;
  }

  function createHistoryRow(job) {
    const row = createElement("div", "history-row");
    row.setAttribute("role", "row");

    const mode = createElement("div", "history-row__mode");
    mode.setAttribute("role", "cell");
    mode.append(createElement("strong", "", modeLabel(job.mode)));
    mode.append(createElement("span", "", displayJobIdentifier(job.id)));

    const status = createElement("span", "status-pill");
    status.setAttribute("role", "cell");
    setStatusPill(status, job.status);

    const started = createElement("span", "", formatDateTime(job.startedAt));
    started.setAttribute("role", "cell");
    const duration = createElement("span", "", formatDuration(job.durationSeconds));
    duration.setAttribute("role", "cell");
    const bytes = createElement("span", "", formatBytes(job.bytesAdded));
    bytes.setAttribute("role", "cell");
    const detail = createDetailButton(job.id);
    detail.setAttribute("role", "cell");

    row.append(mode, status, started, duration, bytes, detail);
    return row;
  }

  function createDetailButton(jobId) {
    const button = createElement("button", "detail-button", "›");
    button.type = "button";
    button.setAttribute("aria-label", "查看詳細資料");
    if (isSafeIdentifier(jobId)) {
      button.dataset.jobId = jobId;
    } else {
      button.disabled = true;
    }
    return button;
  }

  function handleDetailButtonClick(event) {
    const button = event.target.closest("[data-job-id]");
    if (!button) {
      return;
    }
    const jobId = button.dataset.jobId;
    if (isSafeIdentifier(jobId)) {
      openJobDetail(jobId);
    }
  }

  async function openJobDetail(jobId) {
    if (!isSafeIdentifier(jobId)) {
      return;
    }
    let job = findKnownJob(jobId);
    try {
      const payload = await apiRequest(`${API.backups}/${encodeURIComponent(jobId)}`);
      job = requireJobPayload(payload.job, { id: jobId });
    } catch (_error) {
      if (!job) {
        showToast("目前無法取得這筆工作的詳細資料。", "error");
        return;
      }
      showToast("目前顯示最後一次取得的安全摘要。", "error");
    }
    renderJobDetail(job);
    dom.detailDialog.showModal();
  }

  function renderJobDetail(job) {
    dom.detailEyebrow.textContent = displayJobIdentifier(job.id);
    dom.detailTitle.textContent = modeLabel(job.mode);
    dom.detailStatus.textContent = statusLabel(job.status);
    dom.detailMode.textContent = modeLabel(job.mode);
    dom.detailStarted.textContent = formatDateTime(job.startedAt);
    dom.detailDuration.textContent = formatDuration(job.durationSeconds);
    renderTimeline(job);
    renderSafeError(job.error || (job.status === "failed" ? normalizeSafeError(null, "failed") : null));
  }

  function renderTimeline(job) {
    clearChildren(dom.detailTimeline);
    const currentIndex = Math.max(0, PHASES.findIndex((phase) => phase.key === job.phase));
    for (let index = 0; index < PHASES.length; index += 1) {
      const phase = PHASES[index];
      const item = createElement("li", "", phase.label);
      if (job.status === "succeeded" || index < currentIndex) {
        item.classList.add("is-complete");
      } else if (index === currentIndex && job.status === "failed") {
        item.classList.add("is-failed");
      } else if (index === currentIndex && ACTIVE_STATUSES.has(job.status)) {
        item.classList.add("is-current");
      }
      dom.detailTimeline.append(item);
    }
  }

  function renderSafeError(error) {
    if (!error) {
      dom.detailErrorSection.hidden = true;
      return;
    }
    dom.detailErrorCode.textContent = error.code;
    dom.detailErrorTime.textContent = error.occurredAt ? formatDateTime(error.occurredAt) : "時間未提供";
    dom.detailErrorSummary.textContent = error.summary;
    dom.detailErrorGuidance.textContent = error.guidance;
    dom.detailTraceId.textContent = error.traceId || "未提供";
    dom.detailErrorSection.hidden = false;
  }

  function openBackupDialog(mode) {
    if (!BACKUP_MODES.has(mode)) {
      return;
    }
    if (!state.dashboardFresh || !state.dashboard || state.dashboard.runner.status !== "ready") {
      showToast("目前無法確認執行環境已安全就緒。", "error");
      return;
    }
    if (state.currentJob && ACTIVE_STATUSES.has(state.currentJob.status)) {
      showToast("目前已有備份工作進行中。", "error");
      return;
    }

    state.pendingBackupMode = mode;
    const isFull = mode === "full_independent";
    dom.backupDialogIcon.textContent = isFull ? "◇" : "↻";
    dom.backupDialogIcon.className = isFull ? "dialog__icon is-full" : "dialog__icon";
    dom.backupDialogEyebrow.textContent = isFull ? "高容量工作" : "一般備份工作";
    dom.backupDialogTitle.textContent = isFull ? "建立完整獨立備份？" : "啟動增量備份？";
    dom.backupDialogDescription.textContent = isFull
      ? "這會建立全新、獨立且不依賴既有版本的加密備份庫。"
      : "這會沿用既有加密備份庫，只新增與上次相比有變化的資料。";

    const facts = isFull
      ? ["需要較多執行時間與雲端空間", "完成後仍需通過完整性驗證", "工作啟動後無法取消或停止"]
      : ["只傳送新增或變更的內容", "完成後仍需通過完整性驗證", "工作啟動後無法取消或停止"];
    clearChildren(dom.backupDialogFacts);
    for (const fact of facts) {
      dom.backupDialogFacts.append(createElement("p", "dialog-fact", fact));
    }

    dom.fullConfirmField.hidden = !isFull;
    dom.fullConfirmInput.value = "";
    hideMessage(dom.backupDialogError);
    updateBackupConfirmationState();
    dom.backupDialog.showModal();
    window.setTimeout(() => dom.backupDialogBack.focus(), 0);
  }

  function openRestoreDialog() {
    if (dom.fullBackupButton.disabled) {
      return;
    }
    dom.restoreTargetHost.value = "";
    dom.restoreTargetPort.value = "22";
    dom.restoreTargetUsername.value = "root";
    dom.restoreTargetPassword.value = "";
    dom.restoreConfirmation.value = "";
    hideMessage(dom.restoreDialogError);
    updateRestoreConfirmationState();
    dom.restoreDialog.showModal();
    window.setTimeout(() => dom.restoreTargetHost.focus(), 0);
  }

  function closeRestoreDialog() {
    if (dom.restoreDialogSubmit.classList.contains("is-loading")) {
      return;
    }
    dom.restoreTargetPassword.value = "";
    dom.restoreConfirmation.value = "";
    dom.restoreDialog.close();
  }

  function updateRestoreConfirmationState() {
    dom.restoreDialogSubmit.disabled =
      dom.restoreConfirmation.value !== RESTORE_CONFIRMATION;
  }

  async function handleRestoreSubmission(event) {
    event.preventDefault();
    hideMessage(dom.restoreDialogError);
    const targetHost = dom.restoreTargetHost.value.trim();
    const targetPort = Number(dom.restoreTargetPort.value);
    const targetUsername = dom.restoreTargetUsername.value.trim();
    const targetPassword = dom.restoreTargetPassword.value;
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/.test(targetHost)) {
      showMessage(dom.restoreDialogError, "請輸入有效的主機名稱或 IPv4 位置。");
      return;
    }
    if (!Number.isSafeInteger(targetPort) || targetPort < 1 || targetPort > 65535) {
      showMessage(dom.restoreDialogError, "請輸入 1 到 65535 之間的連接埠。");
      return;
    }
    if (!/^[a-z_][a-z0-9_-]{0,31}$/.test(targetUsername)) {
      showMessage(dom.restoreDialogError, "請輸入有效的 Ubuntu 帳號名稱。");
      return;
    }
    if (!targetPassword || /[\r\n]/.test(targetPassword) || new TextEncoder().encode(targetPassword).byteLength > 512) {
      showMessage(dom.restoreDialogError, "請輸入有效的 SSH 密碼。");
      return;
    }
    if (dom.restoreConfirmation.value !== RESTORE_CONFIRMATION) {
      showMessage(dom.restoreDialogError, "請完整輸入指定文字後再確認。");
      return;
    }
    if (typeof window.crypto.randomUUID !== "function") {
      showMessage(dom.restoreDialogError, "此瀏覽器無法建立安全工作識別碼，請更新後重試。");
      return;
    }

    setButtonLoading(dom.restoreDialogSubmit, true);
    dom.restoreDialogBack.disabled = true;
    dom.restoreTargetHost.disabled = true;
    dom.restoreTargetPort.disabled = true;
    dom.restoreTargetUsername.disabled = true;
    dom.restoreTargetPassword.disabled = true;
    dom.restoreConfirmation.disabled = true;
    try {
      const payload = await apiRequest(API.restores, {
        method: "POST",
        headers: { "Idempotency-Key": window.crypto.randomUUID() },
        body: {
          targetHost,
          targetPort,
          targetUsername,
          targetPassword,
          confirmation: dom.restoreConfirmation.value,
        },
      });
      if (!isPlainApiObject(payload) || payload.accepted !== true) {
        throw new ApiError(502, "RESPONSE_INVALID");
      }
      requireRestorePayload(payload.job);
      state.latestRestore = normalizeRestore(payload.job);
      dom.restoreTargetPassword.value = "";
      dom.restoreConfirmation.value = "";
      dom.restoreDialog.close();
      showToast("還原 Agent 已開始安裝；頁面會自動更新目標主機進度。", "success");
      await loadDashboard({ quiet: true });
    } catch (error) {
      const message =
        error instanceof ApiError && error.status === 409
          ? "已有還原工作，或目前沒有可用的成功備份批次。"
          : error instanceof ApiError && error.status === 401
            ? "工作階段已失效，請重新登入。"
            : "無法啟動還原。請確認目標資料後重試。";
      showMessage(dom.restoreDialogError, message);
    } finally {
      dom.restoreTargetPassword.value = "";
      setButtonLoading(dom.restoreDialogSubmit, false);
      dom.restoreDialogBack.disabled = false;
      dom.restoreTargetHost.disabled = false;
      dom.restoreTargetPort.disabled = false;
      dom.restoreTargetUsername.disabled = false;
      dom.restoreTargetPassword.disabled = false;
      dom.restoreConfirmation.disabled = false;
      updateRestoreConfirmationState();
    }
  }

  function updateBackupConfirmationState() {
    const isFull = state.pendingBackupMode === "full_independent";
    dom.backupDialogSubmit.disabled =
      isFull && dom.fullConfirmInput.value !== FULL_INDEPENDENT_CONFIRMATION;
  }

  async function handleBackupSubmission(event) {
    event.preventDefault();
    const mode = state.pendingBackupMode;
    if (!BACKUP_MODES.has(mode)) {
      showMessage(dom.backupDialogError, "備份類型無效，請返回後重試。" );
      return;
    }
    if (
      mode === "full_independent" &&
      dom.fullConfirmInput.value !== FULL_INDEPENDENT_CONFIRMATION
    ) {
      showMessage(dom.backupDialogError, "請完整輸入指定文字後再確認。" );
      return;
    }
    if (typeof window.crypto.randomUUID !== "function") {
      showMessage(dom.backupDialogError, "此瀏覽器無法建立安全工作識別碼，請更新瀏覽器後再試。" );
      return;
    }

    const idempotencyKey = window.crypto.randomUUID();
    const requestBody =
      mode === "full_independent"
        ? { mode, confirmation: dom.fullConfirmInput.value }
        : { mode };
    setButtonLoading(dom.backupDialogSubmit, true);
    dom.backupDialogBack.disabled = true;
    dom.fullConfirmInput.disabled = true;
    try {
      const payload = await apiRequest(API.backups, {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: requestBody,
      });
      if (
        (payload.accepted !== true && payload.accepted !== false) ||
        !isPlainApiObject(payload.job)
      ) {
        throw new ApiError(502, "RESPONSE_INVALID");
      }
      const createdJob = requireJobPayload(payload.job, { mode });
      if (
        !createdJob.id ||
        createdJob.mode !== mode ||
        createdJob.status === "unknown"
      ) {
        throw new ApiError(502, "RESPONSE_INVALID");
      }
      state.currentJob = createdJob;
      closeBackupDialog();
      showToast(
        payload.accepted
          ? `${modeLabel(mode)}已受理，頁面會自動更新進度。`
          : `${modeLabel(mode)}已在工作清單中，沒有重複建立。`,
        "success",
      );
      await loadDashboard({ quiet: true });
    } catch (error) {
      showMessage(dom.backupDialogError, backupSubmissionErrorMessage(error));
    } finally {
      setButtonLoading(dom.backupDialogSubmit, false);
      dom.backupDialogBack.disabled = false;
      dom.fullConfirmInput.disabled = false;
      updateBackupConfirmationState();
    }
  }

  function backupSubmissionErrorMessage(error) {
    if (error instanceof ApiError && error.status === 409) {
      return "已有備份工作進行中，系統沒有建立重複工作。";
    }
    if (error instanceof ApiError && error.status === 429) {
      return "操作過於頻繁，請稍後再試。";
    }
    if (error instanceof ApiError && error.status === 400) {
      return "備份要求未通過安全檢查，請返回後重新選擇。";
    }
    if (error instanceof ApiError && error.status === 503) {
      return "執行環境目前無法安全回應，請返回總覽等待狀態更新。";
    }
    return "目前無法確認是否已受理。請返回總覽更新狀態，不要重複快速點擊。";
  }

  function closeBackupDialog() {
    if (dom.backupDialog.open) {
      dom.backupDialog.close();
    }
  }

  function resetBackupDialog() {
    state.pendingBackupMode = "";
    dom.fullConfirmInput.value = "";
    dom.fullConfirmInput.disabled = false;
    dom.backupDialogBack.disabled = false;
    hideMessage(dom.backupDialogError);
    setButtonLoading(dom.backupDialogSubmit, false);
  }

  function updateAccountLabels() {
    const username = safeAccountName(state.username);
    const initial = username.slice(0, 1).toUpperCase() || "管";
    dom.sidebarUsername.textContent = username;
    dom.sidebarUserInitial.textContent = initial;
    dom.welcomeName.textContent = username;
    dom.accountUsername.textContent = username;
    const avatar = dom.accountPage.querySelector(".account-avatar");
    if (avatar) {
      avatar.textContent = initial;
    }
  }

  function startPolling() {
    stopPolling();
    state.pollingTimer = window.setInterval(() => {
      if (document.visibilityState === "visible" && state.authenticated && !state.requiresPasswordChange) {
        loadDashboard({ quiet: true });
      }
    }, 20_000);
  }

  function stopPolling() {
    if (state.pollingTimer) {
      window.clearInterval(state.pollingTimer);
      state.pollingTimer = 0;
    }
  }

  function setApplicationBusy(isBusy) {
    dom.app.setAttribute("aria-busy", isBusy ? "true" : "false");
  }

  function setButtonLoading(button, isLoading) {
    button.classList.toggle("is-loading", isLoading);
    button.disabled = isLoading;
    button.setAttribute("aria-busy", isLoading ? "true" : "false");
  }

  function setStatusPill(element, status, overrideLabel = "") {
    const meta = STATUS_META[status] || STATUS_META.unknown;
    element.className = `status-pill ${meta.className}`;
    element.textContent = overrideLabel || meta.label;
  }

  function showMessage(element, message) {
    element.textContent = message;
    element.hidden = false;
  }

  function hideMessage(element) {
    element.textContent = "";
    element.hidden = true;
  }

  function clearPasswordInputs() {
    [
      dom.loginPassword,
      dom.firstNewPassword,
      dom.firstConfirmPassword,
      dom.regularCurrentPassword,
      dom.regularNewPassword,
      dom.regularConfirmPassword,
    ].forEach((input) => {
      if (input) {
        input.value = "";
      }
    });
  }

  function showToast(message, kind) {
    const toast = createElement("div", `toast${kind === "error" ? " is-error" : ""}`);
    toast.setAttribute("role", kind === "error" ? "alert" : "status");
    const icon = createElement("span", "toast__icon", kind === "error" ? "!" : "✓");
    icon.setAttribute("aria-hidden", "true");
    toast.append(icon, createElement("p", "", message));
    dom.toastRegion.append(toast);

    window.setTimeout(() => {
      toast.dataset.state = "leaving";
      window.setTimeout(() => toast.remove(), 210);
    }, 4_000);
  }

  function createElement(tagName, className = "", text = "") {
    const element = document.createElement(tagName);
    if (className) {
      element.className = className;
    }
    if (text !== "") {
      element.textContent = text;
    }
    return element;
  }

  function createEmptyState(title, description, compact = false) {
    const container = createElement("div", `empty-state${compact ? " empty-state--compact" : ""}`);
    container.append(createElement("strong", "", title));
    container.append(createElement("p", "", description));
    return container;
  }

  function clearChildren(element) {
    while (element.firstChild) {
      element.removeChild(element.firstChild);
    }
  }

  function firstArray(...values) {
    return values.find((value) => Array.isArray(value)) || [];
  }

  function finiteNumber(value) {
    const number = typeof value === "number" ? value : Number(value);
    return Number.isFinite(number) && number >= 0 ? number : null;
  }

  function firstFiniteNumber(...values) {
    for (const value of values) {
      const number = finiteNumber(value);
      if (number !== null) {
        return number;
      }
    }
    return null;
  }

  function safeDateValue(value) {
    if (typeof value !== "string" && typeof value !== "number" && !(value instanceof Date)) {
      return null;
    }
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toISOString() : null;
  }

  function dateMilliseconds(value) {
    if (!value) {
      return 0;
    }
    const timestamp = new Date(value).getTime();
    return Number.isFinite(timestamp) ? timestamp : 0;
  }

  function formatDateTime(value) {
    const timestamp = dateMilliseconds(value);
    return timestamp ? `${DATE_FORMATTER.format(new Date(timestamp))}（台北）` : "—";
  }

  function formatTimeOnly(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) {
      return "—";
    }
    return new Intl.DateTimeFormat("zh-TW", {
      timeZone: "Asia/Taipei",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(date);
  }

  function formatRelativeTime(value) {
    const timestamp = dateMilliseconds(value);
    if (!timestamp) {
      return "尚無資料";
    }
    const differenceSeconds = Math.round((timestamp - Date.now()) / 1000);
    const absolute = Math.abs(differenceSeconds);
    if (absolute < 60) {
      return RELATIVE_FORMATTER.format(differenceSeconds, "second");
    }
    if (absolute < 3_600) {
      return RELATIVE_FORMATTER.format(Math.round(differenceSeconds / 60), "minute");
    }
    if (absolute < 86_400) {
      return RELATIVE_FORMATTER.format(Math.round(differenceSeconds / 3_600), "hour");
    }
    return RELATIVE_FORMATTER.format(Math.round(differenceSeconds / 86_400), "day");
  }

  function formatDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) {
      return "—";
    }
    const rounded = Math.round(seconds);
    if (rounded < 60) {
      return `${rounded} 秒`;
    }
    const minutes = Math.floor(rounded / 60);
    const remainingSeconds = rounded % 60;
    if (minutes < 60) {
      return remainingSeconds ? `${minutes} 分 ${remainingSeconds} 秒` : `${minutes} 分`;
    }
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    return remainingMinutes ? `${hours} 小時 ${remainingMinutes} 分` : `${hours} 小時`;
  }

  function formatBytes(value) {
    if (!Number.isFinite(value) || value < 0) {
      return "—";
    }
    const units = ["B", "KB", "MB", "GB", "TB"];
    let amount = value;
    let unitIndex = 0;
    while (amount >= 1024 && unitIndex < units.length - 1) {
      amount /= 1024;
      unitIndex += 1;
    }
    const digits = amount >= 100 || unitIndex === 0 ? 0 : amount >= 10 ? 1 : 2;
    return `${amount.toFixed(digits)} ${units[unitIndex]}`;
  }

  function isStale(value, thresholdMilliseconds) {
    const timestamp = dateMilliseconds(value);
    return !timestamp || Date.now() - timestamp > thresholdMilliseconds;
  }

  function modeLabel(mode) {
    return (MODE_META[mode] || MODE_META.unknown).label;
  }

  function modeSymbol(mode) {
    return (MODE_META[mode] || MODE_META.unknown).symbol;
  }

  function statusLabel(status) {
    return (STATUS_META[status] || STATUS_META.unknown).label;
  }

  function findCurrentJob(jobs) {
    return jobs.find((job) => ACTIVE_STATUSES.has(job.status)) || null;
  }

  function findKnownJob(jobId) {
    if (state.currentJob && state.currentJob.id === jobId) {
      return state.currentJob;
    }
    const dashboardJobs = state.dashboard ? state.dashboard.recentJobs : [];
    return [...state.historyJobs, ...dashboardJobs].find((job) => job.id === jobId) || null;
  }

  function deduplicateJobs(jobs) {
    const seen = new Set();
    return jobs.filter((job) => {
      if (!job.id || seen.has(job.id)) {
        return false;
      }
      seen.add(job.id);
      return true;
    });
  }

  function safeJobIdentifier(value) {
    return isSafeIdentifier(value) ? String(value) : "";
  }

  function isSafeIdentifier(value) {
    return (
      typeof value === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    );
  }

  function displayJobIdentifier(value) {
    if (!isSafeIdentifier(value)) {
      return "工作編號未提供";
    }
    const shortened = value.length > 12 ? value.slice(0, 12) : value;
    return `工作 ${shortened}`;
  }

  function safeTraceIdentifier(value) {
    if (!isSafeIdentifier(value)) {
      return "";
    }
    return String(value).slice(0, 48);
  }

  function safeCursor(value) {
    return typeof value === "string" && /^[A-Za-z0-9_.~-]{1,256}$/.test(value) ? value : "";
  }

  function safeProtocolCode(value) {
    if (typeof value !== "string") {
      return "";
    }
    const trimmed = value.trim();
    return /^[A-Za-z0-9_\-\u4e00-\u9fff]{1,64}$/.test(trimmed) ? trimmed : "";
  }

  function safeAccountName(value) {
    if (typeof value !== "string") {
      return "管理者";
    }
    const trimmed = value.trim();
    return /^[A-Za-z0-9_.-]{1,64}$/.test(trimmed) ? trimmed : "管理者";
  }

  function toCamelCase(value) {
    return value.replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
  }
})();
