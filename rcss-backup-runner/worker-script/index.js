var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// ../../node_modules/@cloudflare/containers/dist/lib/helpers.js
function generateId(length = 9) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let result = "";
  for (let i = 0; i < length; i++) {
    result += alphabet[bytes[i] % alphabet.length];
  }
  return result;
}
__name(generateId, "generateId");
function parseTimeExpression(timeExpression) {
  if (typeof timeExpression === "number") {
    return timeExpression;
  }
  if (typeof timeExpression === "string") {
    const match = timeExpression.match(/^(\d+)([smh])$/);
    if (!match) {
      throw new Error(`invalid time expression ${timeExpression}`);
    }
    const value = parseInt(match[1]);
    const unit = match[2];
    switch (unit) {
      case "s":
        return value;
      case "m":
        return value * 60;
      case "h":
        return value * 60 * 60;
      default:
        throw new Error(`unknown time unit ${unit}`);
    }
  }
  throw new Error(`invalid type for a time expression: ${typeof timeExpression}`);
}
__name(parseTimeExpression, "parseTimeExpression");

// ../../node_modules/@cloudflare/containers/dist/lib/container.js
import { DurableObject, WorkerEntrypoint } from "cloudflare:workers";
var NO_CONTAINER_INSTANCE_ERROR = "there is no container instance that can be provided to this durable object";
var RATE_LIMITED_ERROR = "you are requesting too many containers per second";
var RUNTIME_SIGNALLED_ERROR = "runtime signalled the container to exit:";
var UNEXPECTED_EXIT_ERROR = "container exited with unexpected exit code:";
var NOT_LISTENING_ERROR = "the container is not listening";
var CONTAINER_STATE_KEY = "__CF_CONTAINER_STATE";
var OUTBOUND_CONFIGURATION_KEY = "OUTBOUND_CONFIGURATION";
var MAX_ALARM_RETRIES = 3;
var PING_TIMEOUT_MS = 5e3;
var DEFAULT_SLEEP_AFTER = "10m";
var INSTANCE_POLL_INTERVAL_MS = 300;
var TIMEOUT_TO_GET_CONTAINER_MS = 8e3;
var TIMEOUT_TO_GET_PORTS_MS = 2e4;
var FALLBACK_PORT_TO_CHECK = 33;
var outboundHandlersRegistry = /* @__PURE__ */ new Map();
var defaultOutboundHandlerNameRegistry = /* @__PURE__ */ new Map();
var outboundByHostRegistry = /* @__PURE__ */ new Map();
var signalToNumbers = {
  SIGINT: 2,
  SIGTERM: 15,
  SIGKILL: 9
};
function isErrorOfType(e, matchingString) {
  const errorString = e instanceof Error ? e.message : String(e);
  return errorString.toLowerCase().includes(matchingString);
}
__name(isErrorOfType, "isErrorOfType");
var isNoInstanceError = /* @__PURE__ */ __name((error) => isErrorOfType(error, NO_CONTAINER_INSTANCE_ERROR), "isNoInstanceError");
var isRateLimitedError = /* @__PURE__ */ __name((error) => isErrorOfType(error, RATE_LIMITED_ERROR), "isRateLimitedError");
var isRuntimeSignalledError = /* @__PURE__ */ __name((error) => isErrorOfType(error, RUNTIME_SIGNALLED_ERROR), "isRuntimeSignalledError");
var isNotListeningError = /* @__PURE__ */ __name((error) => isErrorOfType(error, NOT_LISTENING_ERROR), "isNotListeningError");
var isContainerExitNonZeroError = /* @__PURE__ */ __name((error) => isErrorOfType(error, UNEXPECTED_EXIT_ERROR), "isContainerExitNonZeroError");
function getExitCodeFromError(error) {
  if (!(error instanceof Error)) {
    return null;
  }
  if (isRuntimeSignalledError(error)) {
    return +error.message.toLowerCase().slice(error.message.toLowerCase().indexOf(RUNTIME_SIGNALLED_ERROR) + RUNTIME_SIGNALLED_ERROR.length + 1);
  }
  if (isContainerExitNonZeroError(error)) {
    return +error.message.toLowerCase().slice(error.message.toLowerCase().indexOf(UNEXPECTED_EXIT_ERROR) + UNEXPECTED_EXIT_ERROR.length + 1);
  }
  return null;
}
__name(getExitCodeFromError, "getExitCodeFromError");
function addTimeoutSignal(existingSignal, timeoutMs) {
  const controller = new AbortController();
  if (existingSignal?.aborted) {
    controller.abort();
    return controller.signal;
  }
  existingSignal?.addEventListener("abort", () => controller.abort());
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  controller.signal.addEventListener("abort", () => clearTimeout(timeoutId));
  return controller.signal;
}
__name(addTimeoutSignal, "addTimeoutSignal");
function simpleGlobMatch(pattern, value) {
  const parts = pattern.split("*");
  if (parts.length === 1)
    return pattern === value;
  if (!value.startsWith(parts[0]))
    return false;
  if (!value.endsWith(parts[parts.length - 1]))
    return false;
  let pos = parts[0].length;
  for (let i = 1; i < parts.length - 1; i++) {
    const idx = value.indexOf(parts[i], pos);
    if (idx === -1)
      return false;
    pos = idx + parts[i].length;
  }
  return pos <= value.length - parts[parts.length - 1].length;
}
__name(simpleGlobMatch, "simpleGlobMatch");
function matchesHostList(hostname, patterns) {
  return patterns.some((pattern) => simpleGlobMatch(pattern, hostname));
}
__name(matchesHostList, "matchesHostList");
function normalizeHostname(hostname) {
  let end = hostname.length;
  while (end > 0 && hostname[end - 1] === ".") {
    end--;
  }
  return hostname.slice(0, end);
}
__name(normalizeHostname, "normalizeHostname");
var ContainerState = class {
  static {
    __name(this, "ContainerState");
  }
  storage;
  status;
  constructor(storage) {
    this.storage = storage;
  }
  async setRunning() {
    await this.setStatusAndupdate("running");
  }
  async setHealthy() {
    await this.setStatusAndupdate("healthy");
  }
  async setStopping() {
    await this.setStatusAndupdate("stopping");
  }
  async setStopped() {
    await this.setStatusAndupdate("stopped");
  }
  async setStoppedIfUnchanged(previousState) {
    if (this.status !== previousState) {
      return;
    }
    await this.setStopped();
  }
  async setStoppedWithCode(exitCode) {
    this.status = { status: "stopped_with_code", lastChange: Date.now(), exitCode };
    await this.update();
  }
  async getState() {
    if (!this.status) {
      const state = await this.storage.get(CONTAINER_STATE_KEY);
      if (!state) {
        this.status = {
          status: "stopped",
          lastChange: Date.now()
        };
        await this.update();
      } else {
        this.status = state;
      }
    }
    return this.status;
  }
  async setStatusAndupdate(status) {
    this.status = { status, lastChange: Date.now() };
    await this.update();
  }
  async update() {
    if (!this.status)
      throw new Error("status should be init");
    await this.storage.put(CONTAINER_STATE_KEY, this.status);
  }
};
var ContainerProxy = class extends WorkerEntrypoint {
  static {
    __name(this, "ContainerProxy");
  }
  async fetch(request) {
    const url = new URL(request.url);
    const hostname = normalizeHostname(url.hostname);
    const { className, containerId, outboundByHostOverrides, outboundHandlerOverride, enableInternet, allowedHosts, deniedHosts, interceptAll } = this.ctx.props;
    const baseCtx = { containerId, className };
    if (deniedHosts && matchesHostList(hostname, deniedHosts)) {
      return new Response("Origin is disallowed", { status: 520 });
    }
    if (allowedHosts && !matchesHostList(hostname, allowedHosts)) {
      return new Response("Origin is disallowed", { status: 520 });
    }
    const handlers = outboundHandlersRegistry.get(className);
    if (outboundByHostOverrides && handlers) {
      const override = outboundByHostOverrides[hostname] ?? Object.entries(outboundByHostOverrides).find(([pattern]) => pattern !== hostname && simpleGlobMatch(pattern, hostname))?.[1];
      if (override && handlers[override.method]) {
        return handlers[override.method](request, this.env, {
          ...baseCtx,
          params: override.params
        });
      }
    }
    const handlersByHost = outboundByHostRegistry.get(className);
    if (handlersByHost) {
      const handler = handlersByHost[hostname] ?? Object.entries(handlersByHost).find(([pattern]) => pattern !== hostname && simpleGlobMatch(pattern, hostname))?.[1];
      if (handler) {
        return handler(request, this.env, baseCtx);
      }
    }
    if (!interceptAll) {
      if (allowedHosts || enableInternet) {
        return fetch(request);
      }
      return new Response("Origin is disallowed", { status: 520 });
    }
    if (outboundHandlerOverride && handlers?.[outboundHandlerOverride.method]) {
      return handlers[outboundHandlerOverride.method](request, this.env, {
        ...baseCtx,
        params: outboundHandlerOverride.params
      });
    }
    const defaultOutboundHandlerName = defaultOutboundHandlerNameRegistry.get(className);
    if (defaultOutboundHandlerName && handlers?.[defaultOutboundHandlerName]) {
      return handlers[defaultOutboundHandlerName](request, this.env, baseCtx);
    }
    if (allowedHosts) {
      return fetch(request);
    }
    if (enableInternet) {
      return fetch(request);
    }
    return new Response("Origin is disallowed", { status: 520 });
  }
};
var Container = class extends DurableObject {
  static {
    __name(this, "Container");
  }
  static get outboundByHost() {
    return outboundByHostRegistry.get(this.name);
  }
  static set outboundByHost(handlers) {
    outboundByHostRegistry.set(this.name, handlers);
  }
  static get outboundHandlers() {
    return outboundHandlersRegistry.get(this.name);
  }
  static set outboundHandlers(handlers) {
    const existing = outboundHandlersRegistry.get(this.name) ?? {};
    outboundHandlersRegistry.set(this.name, { ...existing, ...handlers });
  }
  static get outbound() {
    const handlerName = defaultOutboundHandlerNameRegistry.get(this.name);
    if (!handlerName)
      return void 0;
    return outboundHandlersRegistry.get(this.name)?.[handlerName];
  }
  static set outbound(handler) {
    const key = "__outbound__";
    const existing = outboundHandlersRegistry.get(this.name) ?? {};
    outboundHandlersRegistry.set(this.name, { ...existing, [key]: handler });
    defaultOutboundHandlerNameRegistry.set(this.name, key);
  }
  static get outboundProxies() {
    return this.outboundHandlers;
  }
  static set outboundProxies(handlers) {
    this.outboundHandlers = handlers;
  }
  static get outboundProxy() {
    return this.outbound;
  }
  static set outboundProxy(handler) {
    this.outbound = handler;
  }
  // =========================
  //     Public Attributes
  // =========================
  // Default port for the container (undefined means no default port)
  defaultPort;
  // Required ports that should be checked for availability during container startup
  // Override this in your subclass to specify ports that must be ready
  requiredPorts;
  // Timeout after which the container will sleep if no activity
  // The signal sent to the container by default is a SIGTERM.
  // The container won't get a SIGKILL if this threshold is triggered.
  sleepAfter = DEFAULT_SLEEP_AFTER;
  // Container configuration properties
  // Set these properties directly in your container instance
  envVars = {};
  entrypoint;
  enableInternet = true;
  labels = {};
  // When true, outbound HTTPS traffic from the container will be intercepted.
  // The container must trust /etc/cloudflare/certs/cloudflare-containers-ca.crt
  interceptHttps = false;
  // Hosts that are allowed to access the internet, even when enableInternet is false.
  // Useful for allowing specific domains on a per-host basis.
  allowedHosts;
  // Hosts that are denied internet access, even when enableInternet is true.
  // Also blocks hosts from being handled by the catch-all outbound handler.
  deniedHosts;
  // pingEndpoint is the host and path value that the class will use to send a request to the container and check if the
  // instance is ready.
  //
  // The user does not have to implement this route by any means,
  // but it's still useful if you want to control the path that
  // the Container class uses to send HTTP requests to.
  pingEndpoint = "ping";
  applyOutboundInterceptionPromise = Promise.resolve();
  usingInterception = false;
  // =========================
  //     PUBLIC INTERFACE
  // =========================
  constructor(ctx, env, options) {
    super(ctx, env);
    if (ctx.container === void 0) {
      throw new Error("Containers have not been enabled for this Durable Object class. Have you correctly setup your Wrangler config? More info: https://developers.cloudflare.com/containers/get-started/#configuration");
    }
    this.state = new ContainerState(this.ctx.storage);
    const persistedOutboundConfiguration = this.restoreOutboundConfiguration();
    this.ctx.blockConcurrencyWhile(async () => {
      await this.scheduleNextAlarm();
      this.renewActivityTimeout();
      const ctor = this.constructor;
      if (persistedOutboundConfiguration !== void 0 || ctor.outboundByHost !== void 0 || ctor.outbound !== void 0 || ctor.outboundHandlers !== void 0 || this.effectiveAllowedHosts !== void 0 || this.effectiveDeniedHosts !== void 0) {
        this.usingInterception = true;
      }
      if (this.container.running) {
        this.applyOutboundInterceptionPromise = this.applyOutboundInterception();
      }
    });
    this.container = ctx.container;
    if (options) {
      if (options.defaultPort !== void 0)
        this.defaultPort = options.defaultPort;
      if (options.sleepAfter !== void 0)
        this.sleepAfter = options.sleepAfter;
      if (options.envVars !== void 0)
        this.envVars = options.envVars;
      if (options.entrypoint !== void 0)
        this.entrypoint = options.entrypoint;
      if (options.enableInternet !== void 0)
        this.enableInternet = options.enableInternet;
    }
    this.sql`
      CREATE TABLE IF NOT EXISTS container_schedules (
        id TEXT PRIMARY KEY NOT NULL DEFAULT (randomblob(9)),
        callback TEXT NOT NULL,
        payload TEXT,
        type TEXT NOT NULL CHECK(type IN ('scheduled', 'delayed')),
        time INTEGER NOT NULL,
        delayInSeconds INTEGER,
        created_at INTEGER DEFAULT (unixepoch())
      )
    `;
    if (this.container.running) {
      this.monitor = this.container.monitor();
      this.setupMonitorCallbacks();
    }
  }
  /**
   * Gets the current state of the container
   * @returns Promise<State>
   */
  async getState() {
    return { ...await this.state.getState() };
  }
  // ====================================
  //     OUTBOUND INTERCEPTION CONFIG
  // ====================================
  /**
   * Set the catch-all outbound handler to a named method from `outboundHandlers`.
   * Overrides the default `outbound` at runtime via ContainerProxy props.
   *
   * @param methodName - Name of a method defined in `static outboundHandlers`
   * @param params - Optional params passed to the handler as `ctx.params`
   * @throws Error if the method name is not found in `outboundHandlers`
   */
  async setOutboundHandler(methodName, ...paramsArg) {
    this.validateOutboundHandlerMethodName(methodName);
    this.outboundHandlerOverride = paramsArg.length === 0 ? { method: methodName } : { method: methodName, params: paramsArg[0] };
    await this.refreshOutboundInterception();
  }
  /**
   * Add or override a hostname-specific outbound handler at runtime,
   * referencing a named method from `outboundHandlers`.
   * Overrides any matching entry in `static outboundByHost` for this hostname.
   *
   * @param hostname - The hostname or ip:port to intercept (e.g. `'google.com'`)
   * @param methodName - Name of a method defined in `static outboundHandlers`
   * @param params - Optional params passed to the handler as `ctx.params`
   * @throws Error if the method name is not found in `outboundHandlers`
   */
  async setOutboundByHost(hostname, methodName, ...paramsArg) {
    this.validateOutboundHandlerMethodName(methodName);
    this.outboundByHostOverrides[hostname] = paramsArg.length === 0 ? { method: methodName } : { method: methodName, params: paramsArg[0] };
    await this.refreshOutboundInterception();
  }
  /**
   * Remove a runtime hostname override added via `setOutboundByHost`.
   * The default handler from `static outboundByHost` (if any) will be used again.
   *
   * @param hostname - The hostname or ip:port to stop overriding
   */
  async removeOutboundByHost(hostname) {
    delete this.outboundByHostOverrides[hostname];
    await this.refreshOutboundInterception();
  }
  /**
   * Replace all runtime hostname overrides at once.
   * Each value may be either a method name or an object with `method` and `params`.
   *
   * @param handlers - Record mapping hostnames to handler configs in `outboundHandlers`
   * @throws Error if any method name is not found in `outboundHandlers`
   */
  async setOutboundByHosts(handlers) {
    for (const handler of Object.values(handlers)) {
      const methodName = typeof handler === "string" ? handler : handler.method;
      this.validateOutboundHandlerMethodName(methodName);
    }
    this.outboundByHostOverrides = Object.fromEntries(Object.entries(handlers).map(([hostname, handler]) => [
      hostname,
      typeof handler === "string" ? { method: handler } : handler
    ]));
    await this.refreshOutboundInterception();
  }
  // ====================================
  //     ALLOWED / DENIED HOSTS CONFIG
  // ====================================
  /**
   * Replace all allowed hosts at runtime.
   * Allowed hosts get internet access even when `enableInternet` is false.
   *
   * @param hosts - Array of hostnames to allow (e.g. `['api.stripe.com', 'example.com']`)
   */
  async setAllowedHosts(hosts) {
    this.allowedHostsOverride = [...hosts];
    this.usingInterception = true;
    await this.refreshOutboundInterception();
  }
  /**
   * Replace all denied hosts at runtime.
   * Denied hosts are blocked unconditionally, even when `enableInternet` is true
   * or a catch-all outbound handler is set.
   *
   * @param hosts - Array of hostnames to deny (e.g. `['evil.com', 'blocked.org']`)
   */
  async setDeniedHosts(hosts) {
    this.deniedHostsOverride = [...hosts];
    this.usingInterception = true;
    await this.refreshOutboundInterception();
  }
  /**
   * Add a single hostname to the allowed hosts list at runtime.
   *
   * @param hostname - The hostname to allow (e.g. `'api.stripe.com'`)
   */
  async allowHost(hostname) {
    const effective = this.effectiveAllowedHosts ?? [];
    if (!effective.includes(hostname)) {
      this.allowedHostsOverride = [...effective, hostname];
    }
    this.usingInterception = true;
    await this.refreshOutboundInterception();
  }
  /**
   * Add a single hostname to the denied hosts list at runtime.
   *
   * @param hostname - The hostname to deny (e.g. `'evil.com'`)
   */
  async denyHost(hostname) {
    const effective = this.effectiveDeniedHosts ?? [];
    if (!effective.includes(hostname)) {
      this.deniedHostsOverride = [...effective, hostname];
    }
    this.usingInterception = true;
    await this.refreshOutboundInterception();
  }
  /**
   * Remove a hostname from the allowed hosts list.
   *
   * @param hostname - The hostname to remove from the allow list
   */
  async removeAllowedHost(hostname) {
    this.allowedHostsOverride = (this.effectiveAllowedHosts ?? []).filter((h) => h !== hostname);
    await this.refreshOutboundInterception();
  }
  /**
   * Remove a hostname from the denied hosts list.
   *
   * @param hostname - The hostname to remove from the deny list
   */
  async removeDeniedHost(hostname) {
    this.deniedHostsOverride = (this.effectiveDeniedHosts ?? []).filter((h) => h !== hostname);
    await this.refreshOutboundInterception();
  }
  // ==========================
  //     CONTAINER STARTING
  // ==========================
  /**
   * Start the container if it's not running and set up monitoring and lifecycle hooks,
   * without waiting for ports to be ready.
   *
   * It will automatically retry if the container fails to start, using the specified waitOptions
   *
   *
   * @example
   * await this.start({
   *   envVars: { DEBUG: 'true', NODE_ENV: 'development' },
   *   entrypoint: ['npm', 'run', 'dev'],
   *   enableInternet: false,
   *   labels: { tenant: 'acme', env: 'prod' },
   * });
   *
   * @param startOptions - Override `envVars`, `entrypoint`, `enableInternet` and `labels` on a per-instance basis
   * @param waitOptions - Optional wait configuration with abort signal for cancellation. Default ~8s timeout.
   * @returns A promise that resolves when the container start command has been issued
   * @throws Error if no container context is available or if all start attempts fail
   */
  async start(startOptions, waitOptions) {
    const portToCheck = waitOptions?.portToCheck ?? this.defaultPort ?? (this.requiredPorts ? this.requiredPorts[0] : FALLBACK_PORT_TO_CHECK);
    const pollInterval = waitOptions?.waitInterval ?? INSTANCE_POLL_INTERVAL_MS;
    await this.startContainerIfNotRunning({
      signal: waitOptions?.signal,
      waitInterval: pollInterval,
      retries: waitOptions?.retries ?? Math.ceil(TIMEOUT_TO_GET_CONTAINER_MS / pollInterval),
      portToCheck
    }, startOptions);
    this.setupMonitorCallbacks();
    await this.ctx.blockConcurrencyWhile(async () => {
      await this.onStart();
    });
  }
  async startAndWaitForPorts(portsOrArgs, cancellationOptions, startOptions) {
    let ports;
    let resolvedCancellationOptions;
    let resolvedStartOptions;
    if (typeof portsOrArgs === "object" && portsOrArgs !== null && !Array.isArray(portsOrArgs)) {
      ports = portsOrArgs.ports;
      resolvedCancellationOptions = portsOrArgs.cancellationOptions;
      resolvedStartOptions = portsOrArgs.startOptions;
    } else {
      ports = portsOrArgs;
      resolvedCancellationOptions = cancellationOptions;
      resolvedStartOptions = startOptions;
    }
    const portsToCheck = await this.getPortsToCheck(ports);
    await this.syncPendingStoppedEvents();
    resolvedCancellationOptions ??= {};
    const containerGetTimeout = resolvedCancellationOptions.instanceGetTimeoutMS ?? TIMEOUT_TO_GET_CONTAINER_MS;
    const pollInterval = resolvedCancellationOptions.waitInterval ?? INSTANCE_POLL_INTERVAL_MS;
    const containerGetRetries = Math.ceil(containerGetTimeout / pollInterval);
    const waitOptions = {
      signal: resolvedCancellationOptions.abort,
      retries: containerGetRetries,
      waitInterval: pollInterval,
      portToCheck: portsToCheck[0]
    };
    const triesUsed = await this.startContainerIfNotRunning(waitOptions, resolvedStartOptions);
    const totalPortReadyTries = Math.ceil((resolvedCancellationOptions.portReadyTimeoutMS ?? TIMEOUT_TO_GET_PORTS_MS) / pollInterval);
    let triesLeft = totalPortReadyTries - triesUsed;
    for (const port of portsToCheck) {
      triesLeft = await this.waitForPort({
        signal: resolvedCancellationOptions.abort,
        waitInterval: pollInterval,
        retries: triesLeft,
        portToCheck: port
      });
    }
    this.setupMonitorCallbacks();
    await this.ctx.blockConcurrencyWhile(async () => {
      await this.state.setHealthy();
      await this.onStart();
    });
  }
  /**
   *
   * Waits for a specified port to be ready
   *
   * Returns the number of tries used to get the port, or throws if it couldn't get the port within the specified retry limits.
   *
   * @param waitOptions -
   * - `portToCheck`: The port number to check
   * - `abort`: Optional AbortSignal to cancel waiting
   * - `retries`: Number of retries before giving up (default: TRIES_TO_GET_PORTS)
   * - `waitInterval`: Interval between retries in milliseconds (default: INSTANCE_POLL_INTERVAL_MS)
   */
  async waitForPort(waitOptions) {
    const port = waitOptions.portToCheck;
    const tcpPort = this.container.getTcpPort(port);
    const abortedSignal = new Promise((res) => {
      waitOptions.signal?.addEventListener("abort", () => {
        res(true);
      });
    });
    const pollInterval = waitOptions.waitInterval ?? INSTANCE_POLL_INTERVAL_MS;
    const tries = waitOptions.retries ?? Math.ceil(TIMEOUT_TO_GET_PORTS_MS / pollInterval);
    for (let i = 0; i < tries; i++) {
      try {
        const combinedSignal = addTimeoutSignal(waitOptions.signal, PING_TIMEOUT_MS);
        await tcpPort.fetch(`http://${this.pingEndpoint}`, { signal: combinedSignal });
        break;
      } catch (e) {
        const errorMessage = e instanceof Error ? e.message : String(e);
        if (!this.container.running) {
          try {
            await this.onError(new Error(`Container crashed while checking for ports, did you start the container and setup the entrypoint correctly?`));
          } catch {
          }
          throw e;
        }
        if (i === tries - 1) {
          try {
            await this.onError(`Failed to verify port ${port} is available after ${(i + 1) * pollInterval}ms, last error: ${errorMessage}`);
          } catch {
          }
          throw e;
        }
        await Promise.any([
          new Promise((resolve) => setTimeout(resolve, pollInterval)),
          abortedSignal
        ]);
        if (waitOptions.signal?.aborted) {
          throw new Error("Container request aborted.", { cause: e });
        }
      }
    }
    return tries;
  }
  // =======================
  //     LIFECYCLE HOOKS
  // =======================
  /**
   * Send a signal to the container.
   * @param signal - The signal to send to the container (default: 15 for SIGTERM)
   */
  async stop(signal = "SIGTERM") {
    if (this.container.running) {
      this.container.signal(typeof signal === "string" ? signalToNumbers[signal] : signal);
    }
    await this.syncPendingStoppedEvents();
  }
  /**
   * Destroys the container with a SIGKILL. Triggers onStop.
   */
  async destroy() {
    await this.container.destroy();
  }
  /**
   * Lifecycle method called when container starts successfully
   * Override this method in subclasses to handle container start events
   */
  onStart() {
  }
  /**
   * Lifecycle method called when container shuts down
   * Override this method in subclasses to handle Container stopped events
   * @param params - Object containing exitCode and reason for the stop
   */
  onStop(params) {
    void params;
  }
  /**
   * Lifecycle method called when the container is running, and the activity timeout
   * expiration (set by `sleepAfter`) has been reached.
   *
   * If you want to shutdown the container, you should call this.stop() here
   *
   * By default, this method calls `this.stop()`
   */
  async onActivityExpired() {
    console.log("Activity expired, signalling container to stop");
    if (!this.container.running) {
      return;
    }
    await this.stop();
  }
  /**
   * Error handler for container errors
   * Override this method in subclasses to handle container errors
   * @param error - The error that occurred
   * @returns Can return any value or throw the error
   */
  onError(error) {
    console.error("Container error:", error);
    throw error;
  }
  /**
   * Renew the container's activity timeout
   *
   * Call this method whenever there is activity on the container
   */
  renewActivityTimeout() {
    const timeoutInMs = parseTimeExpression(this.sleepAfter) * 1e3;
    this.sleepAfterMs = Date.now() + timeoutInMs;
  }
  /**
   * Decrement the inflight request counter.
   * When the counter transitions to 0, renew the activity timeout so the
   * inactivity window starts fresh from the moment the last request completes.
   */
  decrementInflight() {
    this.inflightRequests = Math.max(0, this.inflightRequests - 1);
    if (this.inflightRequests === 0) {
      this.renewActivityTimeout();
    }
  }
  // ==================
  //     SCHEDULING
  // ==================
  /**
   * Schedule a task to be executed in the future.
   *
   * We strongly recommend using this instead of the `alarm` handler.
   *
   * @template T Type of the payload data
   * @param when When to execute the task (Date object or number of seconds delay)
   * @param callback Name of the method to call
   * @param payload Data to pass to the callback
   * @returns Schedule object representing the scheduled task
   */
  async schedule(when, callback, payload) {
    const id = generateId(9);
    if (typeof callback !== "string") {
      throw new Error("Callback must be a string (method name)");
    }
    if (typeof this[callback] !== "function") {
      throw new Error(`this.${callback} is not a function`);
    }
    if (when instanceof Date) {
      const timestamp = Math.floor(when.getTime() / 1e3);
      this.sql`
        INSERT OR REPLACE INTO container_schedules (id, callback, payload, type, time)
        VALUES (${id}, ${callback}, ${JSON.stringify(payload)}, 'scheduled', ${timestamp})
      `;
      await this.scheduleNextAlarm();
      return {
        taskId: id,
        callback,
        payload,
        time: timestamp,
        type: "scheduled"
      };
    }
    if (typeof when === "number") {
      const time = Math.floor(Date.now() / 1e3 + when);
      this.sql`
        INSERT OR REPLACE INTO container_schedules (id, callback, payload, type, delayInSeconds, time)
        VALUES (${id}, ${callback}, ${JSON.stringify(payload)}, 'delayed', ${when}, ${time})
      `;
      await this.scheduleNextAlarm();
      return {
        taskId: id,
        callback,
        payload,
        delayInSeconds: when,
        time,
        type: "delayed"
      };
    }
    throw new Error("Invalid schedule type. 'when' must be a Date or number of seconds");
  }
  // ============
  //     HTTP
  // ============
  /**
   * Send a request to the container (HTTP or WebSocket) using standard fetch API signature
   *
   * This method handles HTTP requests to the container.
   *
   * WebSocket requests done outside the DO won't work until https://github.com/cloudflare/workerd/issues/2319 is addressed.
   * Until then, please use `switchPort` + `fetch()`.
   *
   * Method supports multiple signatures to match standard fetch API:
   * - containerFetch(request: Request, port?: number)
   * - containerFetch(url: string | URL, init?: RequestInit, port?: number)
   *
   * Starts the container if not already running, and waits for the target port to be ready.
   *
   * @returns A Response from the container
   */
  async containerFetch(requestOrUrl, portOrInit, portParam) {
    const { request, port } = this.requestAndPortFromContainerFetchArgs(requestOrUrl, portOrInit, portParam);
    const state = await this.state.getState();
    if (!this.container.running || state.status !== "healthy") {
      try {
        await this.startAndWaitForPorts(port, { abort: request.signal });
      } catch (e) {
        if (isNoInstanceError(e)) {
          return new Response("There is no Container instance available at this time.\nThis is likely because you have reached your max concurrent instance count (set in wrangler config) or are you currently provisioning the Container.\nIf you are deploying your Container for the first time, check your dashboard to see provisioning status, this may take a few minutes.", { status: 503 });
        }
        if (isRateLimitedError(e)) {
          return new Response(e instanceof Error ? e.message : String(e), { status: 429 });
        }
        return new Response(`Failed to start container: ${e instanceof Error ? e.message : String(e)}`, {
          status: 500
        });
      }
    }
    const tcpPort = this.container.getTcpPort(port);
    const containerUrl = request.url.replace("https:", "http:");
    this.inflightRequests++;
    try {
      this.renewActivityTimeout();
      const res = await tcpPort.fetch(containerUrl, request);
      if (res.webSocket !== null) {
        const containerWs = res.webSocket;
        const [client, server] = Object.values(new WebSocketPair());
        let settled = false;
        const settleInflight = /* @__PURE__ */ __name(() => {
          if (!settled) {
            settled = true;
            this.decrementInflight();
          }
        }, "settleInflight");
        containerWs.accept();
        server.accept();
        server.addEventListener("message", async (event) => {
          this.renewActivityTimeout();
          try {
            const data = event.data instanceof Blob ? await event.data.arrayBuffer() : event.data;
            containerWs.send(data);
          } catch {
            server.close(1011, "Failed to forward message to container");
          }
        });
        containerWs.addEventListener("message", async (event) => {
          this.renewActivityTimeout();
          try {
            const data = event.data instanceof Blob ? await event.data.arrayBuffer() : event.data;
            server.send(data);
          } catch {
            containerWs.close(1011, "Failed to forward message to client");
          }
        });
        server.addEventListener("close", (event) => {
          settleInflight();
          const code = event.code === 1005 || event.code === 1006 ? 1e3 : event.code;
          containerWs.close(code, event.reason);
        });
        containerWs.addEventListener("close", (event) => {
          settleInflight();
          const code = event.code === 1005 || event.code === 1006 ? 1e3 : event.code;
          server.close(code, event.reason);
        });
        server.addEventListener("error", () => {
          settleInflight();
          containerWs.close(1011, "Client WebSocket error");
        });
        containerWs.addEventListener("error", () => {
          settleInflight();
          server.close(1011, "Container WebSocket error");
        });
        return new Response(null, { status: res.status, webSocket: client, headers: res.headers });
      }
      if (res.body !== null) {
        const { readable, writable } = new IdentityTransformStream();
        res.body?.pipeTo(writable).finally(() => {
          this.decrementInflight();
        });
        return new Response(readable, res);
      }
      this.decrementInflight();
      return res;
    } catch (e) {
      this.decrementInflight();
      if (!(e instanceof Error)) {
        throw e;
      }
      if (e.message.includes("Network connection lost.")) {
        return new Response("Container suddenly disconnected, try again", { status: 500 });
      }
      console.error(`Error proxying request to container ${this.ctx.id}:`, e);
      return new Response(`Error proxying request to container: ${e instanceof Error ? e.message : String(e)}`, { status: 500 });
    }
  }
  /**
   *
   * Fetch handler on the Container class.
   * By default this forwards all requests to the container by calling `containerFetch`.
   * Use `switchPort` to specify which port on the container to target, or this will use `defaultPort`.
   * @param request The request to handle
   */
  async fetch(request) {
    if (this.defaultPort === void 0 && !request.headers.has("cf-container-target-port")) {
      throw new Error("No port configured for this container. Set the `defaultPort` in your Container subclass, or specify a port with `container.fetch(switchPort(request, port))`.");
    }
    let portValue = this.defaultPort;
    if (request.headers.has("cf-container-target-port")) {
      const portFromHeaders = parseInt(request.headers.get("cf-container-target-port") ?? "");
      if (isNaN(portFromHeaders)) {
        throw new Error("port value from switchPort is not a number");
      } else {
        portValue = portFromHeaders;
      }
    }
    return await this.containerFetch(request, portValue);
  }
  // ===============================
  // ===============================
  //     PRIVATE METHODS & ATTRS
  // ===============================
  // ===============================
  // ==========================
  //     PRIVATE ATTRIBUTES
  // ==========================
  container;
  // onStopCalled will be true when we are in the middle of an onStop call
  onStopCalled = false;
  state;
  monitor;
  // Coalesces concurrent calls to startContainerIfNotRunning so we never
  // call `this.container.start()` twice. Without this guard, two requests
  // racing the readiness path can both pass the `if (this.container.running)`
  // early-return (each yielding the DO input gate at storage awaits) and
  // both reach the synchronous workerd `start()`, causing the second to
  // throw "start() cannot be called on a container that is already running."
  // See https://github.com/cloudflare/containers/issues/173.
  startInFlight;
  monitoredPromise;
  sleepAfterMs = 0;
  inflightRequests = 0;
  // Outbound interception runtime overrides (passed through ContainerProxy props)
  outboundByHostOverrides = {};
  outboundHandlerOverride;
  // Only set when the user calls setAllowedHosts/setDeniedHosts at runtime
  allowedHostsOverride;
  deniedHostsOverride;
  // The runtime does not expose a way to remove outbound interceptions yet, so
  // once we promote an instance to intercept-all we must keep using it.
  hasInterceptAllRegistration = false;
  // ==========================
  //     GENERAL HELPERS
  // ==========================
  /**
   * Validates that a method name exists in the outboundHandlers registry for this class.
   * @throws Error if the method name is not found
   */
  validateOutboundHandlerMethodName(methodName) {
    const handlers = outboundHandlersRegistry.get(this.constructor.name);
    if (!handlers || !(methodName in handlers)) {
      throw new Error(`Outbound handler method '${methodName}' not found in outboundHandlers for ${this.constructor.name}`);
    }
  }
  get effectiveAllowedHosts() {
    return this.allowedHostsOverride ?? this.allowedHosts;
  }
  get effectiveDeniedHosts() {
    return this.deniedHostsOverride ?? this.deniedHosts;
  }
  getOutboundConfiguration() {
    return {
      outboundByHostOverrides: Object.keys(this.outboundByHostOverrides).length > 0 ? this.outboundByHostOverrides : void 0,
      outboundHandlerOverride: this.outboundHandlerOverride,
      allowedHosts: this.effectiveAllowedHosts,
      deniedHosts: this.effectiveDeniedHosts,
      hasInterceptAllRegistration: this.hasInterceptAllRegistration || void 0
    };
  }
  persistOutboundConfiguration(configuration) {
    this.ctx.storage.kv.put(OUTBOUND_CONFIGURATION_KEY, {
      ...configuration,
      allowedHosts: this.allowedHostsOverride,
      deniedHosts: this.deniedHostsOverride
    });
  }
  restoreOutboundConfiguration() {
    const configuration = this.ctx.storage.kv.get(OUTBOUND_CONFIGURATION_KEY);
    if (!configuration) {
      return void 0;
    }
    this.outboundHandlerOverride = void 0;
    if (configuration.outboundHandlerOverride !== void 0) {
      try {
        this.validateOutboundHandlerMethodName(configuration.outboundHandlerOverride.method);
        this.outboundHandlerOverride = configuration.outboundHandlerOverride;
      } catch (error) {
        console.warn("Ignoring invalid persisted outbound handler override:", error);
      }
    }
    this.outboundByHostOverrides = {};
    for (const [hostname, override] of Object.entries(configuration.outboundByHostOverrides ?? {})) {
      try {
        this.validateOutboundHandlerMethodName(override.method);
        this.outboundByHostOverrides[hostname] = override;
      } catch (error) {
        console.warn(`Ignoring invalid persisted outbound override for ${hostname}:`, error);
      }
    }
    this.hasInterceptAllRegistration = configuration.hasInterceptAllRegistration === true;
    if (configuration.allowedHosts) {
      this.allowedHostsOverride = configuration.allowedHosts;
    }
    if (configuration.deniedHosts) {
      this.deniedHostsOverride = configuration.deniedHosts;
    }
    return this.getOutboundConfiguration();
  }
  /**
   * Returns true if a catch-all outbound HTTP interception is needed.
   * This is the case when a static `outbound` handler or a runtime
   * `outboundHandlerOverride` (catch-all) is configured.
   * When false, we only intercept specific hosts to avoid overhead.
   */
  needsCatchAllInterception() {
    const ctor = this.constructor;
    return ctor.outbound !== void 0 || this.outboundHandlerOverride !== void 0;
  }
  hasMutableOutboundConfiguration() {
    return Object.keys(this.outboundByHostOverrides).length > 0 || this.allowedHostsOverride !== void 0 || this.deniedHostsOverride !== void 0;
  }
  shouldInterceptAllOutbound() {
    return this.hasInterceptAllRegistration || this.needsCatchAllInterception() || this.effectiveAllowedHosts !== void 0 || this.effectiveDeniedHosts !== void 0 || this.hasMutableOutboundConfiguration();
  }
  getStaticOutboundByHostKeys() {
    const ctor = this.constructor;
    return ctor.outboundByHost ? Object.keys(ctor.outboundByHost) : [];
  }
  /**
   * Collects all hostnames that need per-host outbound interception.
   * This path is only used for the narrow optimized case where outbound
   * handling is static and host-specific.
   */
  getHostsToIntercept() {
    const hosts = /* @__PURE__ */ new Set();
    const ctor = this.constructor;
    if (ctor.outboundByHost) {
      for (const hostname of Object.keys(ctor.outboundByHost)) {
        hosts.add(hostname);
      }
    }
    for (const hostname of Object.keys(this.outboundByHostOverrides)) {
      hosts.add(hostname);
    }
    return [...hosts];
  }
  async refreshOutboundInterception() {
    if (!this.usingInterception) {
      return;
    }
    this.applyOutboundInterceptionPromise = this.applyOutboundInterception();
    await this.applyOutboundInterceptionPromise;
  }
  /**
   * Applies (or re-applies) outbound HTTP interception with the current
   * default registries + runtime overrides passed through ContainerProxy props.
   *
   * Uses per-host interception only for static host-specific outbound handlers.
   * As soon as the config needs to evaluate all hosts (catch-all outbound,
   * allow/deny lists, or runtime-mutated outbound config), we promote the
   * container to intercept-all and keep it there until the instance restarts.
   *
   * When `interceptHttps` is enabled, also applies HTTPS interception:
   * - Intercept-all mode: `interceptOutboundHttps('*', ...)` for all HTTPS traffic
   * - Per-host mode: `interceptOutboundHttps(host, ...)` for each known host
   */
  async applyOutboundInterception() {
    const ctx = this.ctx;
    if (ctx.exports === void 0) {
      throw new Error("ctx.exports is undefined, please try to update your compatibility date or export ContainerProxy from the containers package in your worker entrypoint");
    }
    if (ctx.exports.ContainerProxy === void 0) {
      throw new Error("ctx.exports.ContainerProxy is undefined, export ContainerProxy from the containers package in your worker entrypoint");
    }
    const interceptAll = this.shouldInterceptAllOutbound();
    if (interceptAll) {
      this.hasInterceptAllRegistration = interceptAll;
    }
    const outboundConfiguration = this.getOutboundConfiguration();
    this.persistOutboundConfiguration(outboundConfiguration);
    const hosts = this.getHostsToIntercept();
    const props = {
      enableInternet: this.enableInternet,
      containerId: this.ctx.id.toString(),
      className: this.constructor.name,
      outboundByHostOverrides: outboundConfiguration.outboundByHostOverrides,
      outboundHandlerOverride: outboundConfiguration.outboundHandlerOverride,
      allowedHosts: outboundConfiguration.allowedHosts,
      deniedHosts: outboundConfiguration.deniedHosts,
      interceptAll
    };
    const fetcher = ctx.exports.ContainerProxy({
      props
    });
    if (interceptAll) {
      for (const host of this.getStaticOutboundByHostKeys()) {
        await this.container.interceptOutboundHttp(host, fetcher);
        if (this.interceptHttps) {
          await this.container.interceptOutboundHttps(host, fetcher);
        }
      }
      if (this.interceptHttps) {
        await this.container.interceptOutboundHttps("*", fetcher);
      }
      await this.container.interceptAllOutboundHttp(fetcher);
    } else {
      for (const host of hosts) {
        await this.container.interceptOutboundHttp(host, fetcher);
        if (this.interceptHttps) {
          await this.container.interceptOutboundHttps(host, fetcher);
        }
      }
    }
  }
  /**
   * Execute SQL queries against the Container's database
   */
  sql(strings, ...values) {
    const query = strings.reduce((acc, str, i) => acc + str + (i < values.length ? "?" : ""), "");
    return [...this.ctx.storage.sql.exec(query, ...values)];
  }
  requestAndPortFromContainerFetchArgs(requestOrUrl, portOrInit, portParam) {
    let request;
    let port;
    if (requestOrUrl instanceof Request) {
      request = requestOrUrl;
      port = typeof portOrInit === "number" ? portOrInit : void 0;
    } else {
      const url = typeof requestOrUrl === "string" ? requestOrUrl : requestOrUrl.toString();
      const init = typeof portOrInit === "number" ? {} : portOrInit || {};
      port = typeof portOrInit === "number" ? portOrInit : typeof portParam === "number" ? portParam : void 0;
      request = new Request(url, init);
    }
    port ??= this.defaultPort;
    if (port === void 0) {
      throw new Error("No port specified for container fetch. Set defaultPort or specify a port parameter.");
    }
    return { request, port };
  }
  /**
   *
   * The method prioritizes port sources in this order:
   * 1. Ports specified directly in the method call
   * 2. `requiredPorts` class property (if set)
   * 3. `defaultPort` (if neither of the above is specified)
   * 4. Falls back to port 33 if none of the above are set
   */
  async getPortsToCheck(overridePorts) {
    if (overridePorts !== void 0) {
      return Array.isArray(overridePorts) ? overridePorts : [overridePorts];
    }
    if (this.requiredPorts && this.requiredPorts.length > 0) {
      return [...this.requiredPorts];
    }
    return [this.defaultPort ?? FALLBACK_PORT_TO_CHECK];
  }
  // ===========================================
  //     CONTAINER INTERACTION & MONITORING
  // ===========================================
  /**
   * Tries to start a container if it's not already running
   * Returns the number of tries used
   */
  async startContainerIfNotRunning(waitOptions, options) {
    if (this.startInFlight) {
      return this.startInFlight;
    }
    if (this.container.running) {
      if (!this.monitor) {
        this.monitor = this.container.monitor();
      }
      return 0;
    }
    const startPromise = this.doStartContainer(waitOptions, options);
    this.startInFlight = startPromise;
    try {
      return await startPromise;
    } finally {
      if (this.startInFlight === startPromise) {
        this.startInFlight = void 0;
      }
    }
  }
  async doStartContainer(waitOptions, options) {
    const abortedSignal = new Promise((res) => {
      waitOptions.signal?.addEventListener("abort", () => {
        res(true);
      });
    });
    const pollInterval = waitOptions.waitInterval ?? INSTANCE_POLL_INTERVAL_MS;
    const totalTries = waitOptions.retries ?? Math.ceil(TIMEOUT_TO_GET_CONTAINER_MS / pollInterval);
    for (let tries = 0; tries < totalTries; tries++) {
      const envVars = options?.envVars ?? this.envVars;
      const entrypoint = options?.entrypoint ?? this.entrypoint;
      const enableInternet = options?.enableInternet ?? this.enableInternet;
      const labels = options?.labels ?? this.labels;
      const startConfig = {
        enableInternet
      };
      if (envVars && Object.keys(envVars).length > 0)
        startConfig.env = envVars;
      if (entrypoint)
        startConfig.entrypoint = entrypoint;
      if (labels && Object.keys(labels).length > 0)
        startConfig.labels = labels;
      this.renewActivityTimeout();
      const handleError = /* @__PURE__ */ __name(async () => {
        const err = await this.monitor?.catch((err2) => err2);
        if (typeof err === "number") {
          const toThrow = new Error(`Container exited before we could determine the container health, exit code: ${err}`);
          await this.state.setStoppedWithCode(err);
          this.monitor = void 0;
          try {
            await this.onError(toThrow);
          } catch {
          }
          throw toThrow;
        } else if (!isNoInstanceError(err)) {
          await this.state.setStopped();
          this.monitor = void 0;
          try {
            await this.onError(err);
          } catch {
          }
          throw err;
        }
      }, "handleError");
      if (tries > 0 && !this.container.running) {
        await handleError();
      }
      await this.scheduleNextAlarm();
      if (!this.container.running) {
        await this.refreshOutboundInterception();
        this.container.start(startConfig);
        this.monitor = this.container.monitor();
        await this.state.setRunning();
      } else {
        await this.scheduleNextAlarm();
      }
      this.renewActivityTimeout();
      const port = this.container.getTcpPort(waitOptions.portToCheck);
      try {
        const combinedSignal = addTimeoutSignal(waitOptions.signal, PING_TIMEOUT_MS);
        await port.fetch("http://containerstarthealthcheck", { signal: combinedSignal });
        return tries;
      } catch (error) {
        if (isNotListeningError(error) && this.container.running) {
          return tries;
        }
        if (!this.container.running && isNotListeningError(error)) {
          await handleError();
        }
        await Promise.any([
          new Promise((res) => setTimeout(res, waitOptions.waitInterval)),
          abortedSignal
        ]);
        if (waitOptions.signal?.aborted) {
          throw new Error("Aborted waiting for container to start as we received a cancellation signal", { cause: error });
        }
        if (totalTries === tries + 1) {
          if (error instanceof Error && error.message.includes("Network connection lost")) {
            this.ctx.abort();
          }
          await handleError();
          await this.state.setStopped();
          this.monitor = void 0;
          throw new Error(NO_CONTAINER_INSTANCE_ERROR, { cause: error });
        }
        continue;
      }
    }
    throw new Error(`Container did not start after ${totalTries * pollInterval}ms`);
  }
  setupMonitorCallbacks() {
    const monitor = this.monitor;
    if (!monitor || this.monitoredPromise === monitor) {
      return;
    }
    this.monitoredPromise = monitor;
    monitor.then(async () => {
      await this.ctx.blockConcurrencyWhile(async () => {
        if (this.monitor === monitor) {
          await this.state.setStoppedWithCode(0);
        }
      });
    }).catch(async (error) => {
      if (this.monitor !== monitor) {
        return;
      }
      if (isNoInstanceError(error)) {
        await this.ctx.blockConcurrencyWhile(async () => {
          if (this.monitor === monitor) {
            await this.state.setStopped();
          }
        });
        return;
      }
      const exitCode = getExitCodeFromError(error);
      if (exitCode !== null) {
        await this.ctx.blockConcurrencyWhile(async () => {
          if (this.monitor === monitor) {
            await this.state.setStoppedWithCode(exitCode);
          }
        });
        return;
      }
      await this.ctx.blockConcurrencyWhile(async () => {
        if (this.monitor === monitor) {
          await this.state.setStopped();
        }
      });
      if (this.monitor !== monitor) {
        return;
      }
      try {
        await this.onError(error);
      } catch {
      }
    }).finally(() => {
      if (this.monitor !== monitor) {
        return;
      }
      this.monitoredPromise = void 0;
      this.monitor = void 0;
      if (this.timeout) {
        if (this.resolve)
          this.resolve();
        clearTimeout(this.timeout);
      }
    });
  }
  deleteSchedules(name) {
    this.sql`DELETE FROM container_schedules WHERE callback = ${name}`;
  }
  // ============================
  //     ALARMS AND SCHEDULES
  // ============================
  /**
   * Method called when an alarm fires
   * Executes any scheduled tasks that are due
   */
  async alarm(alarmProps) {
    if (alarmProps !== void 0 && alarmProps.isRetry && alarmProps.retryCount > MAX_ALARM_RETRIES) {
      const scheduleCount = Number(this.sql`SELECT COUNT(*) as count FROM container_schedules`[0]?.count) || 0;
      const hasScheduledTasks = scheduleCount > 0;
      if (hasScheduledTasks || this.container.running) {
        await this.scheduleNextAlarm();
      }
      return;
    }
    const prevAlarm = Date.now();
    await this.ctx.storage.setAlarm(prevAlarm);
    await this.ctx.storage.sync();
    const result = this.sql`
         SELECT * FROM container_schedules;
       `;
    let minTime = Date.now() + 3 * 60 * 1e3;
    const now = Date.now() / 1e3;
    for (const row of result) {
      if (row.time > now) {
        continue;
      }
      const callback = this[row.callback];
      if (!callback || typeof callback !== "function") {
        console.error(`Callback ${row.callback} not found or is not a function`);
        continue;
      }
      const schedule = this.getSchedule(row.id);
      try {
        const payload = row.payload ? JSON.parse(row.payload) : void 0;
        await callback.call(this, payload, await schedule);
      } catch (e) {
        console.error(`Error executing scheduled callback "${row.callback}":`, e);
      }
      this.sql`DELETE FROM container_schedules WHERE id = ${row.id}`;
    }
    const resultForMinTime = this.sql`
         SELECT * FROM container_schedules;
       `;
    const minTimeFromSchedules = Math.min(...resultForMinTime.map((r) => r.time * 1e3));
    if (!this.container.running) {
      await this.syncPendingStoppedEvents();
      if (resultForMinTime.length == 0) {
        await this.ctx.storage.deleteAlarm();
      } else {
        await this.ctx.storage.setAlarm(minTimeFromSchedules);
      }
      return;
    }
    if (this.isActivityExpired()) {
      await this.onActivityExpired();
      this.renewActivityTimeout();
      return;
    }
    minTime = Math.min(minTimeFromSchedules, minTime, this.sleepAfterMs);
    const timeout = Math.max(0, minTime - Date.now());
    await new Promise((resolve) => {
      this.resolve = resolve;
      if (!this.container.running) {
        resolve();
        return;
      }
      this.timeout = setTimeout(() => {
        resolve();
      }, timeout);
    });
    await this.ctx.storage.setAlarm(Date.now());
  }
  timeout;
  resolve;
  // synchronises container state with the container source of truth to process events
  async syncPendingStoppedEvents() {
    const state = await this.state.getState();
    if (!this.container.running && (state.status === "healthy" || state.status === "running")) {
      await this.callOnStop({ exitCode: 0, reason: "exit" }, state);
      return;
    }
    if (!this.container.running && state.status === "stopped_with_code") {
      await this.callOnStop({ exitCode: state.exitCode ?? 0, reason: "exit" }, state);
      return;
    }
  }
  async callOnStop(onStopParams, stateBeforeOnStop) {
    if (this.onStopCalled) {
      return;
    }
    this.onStopCalled = true;
    const promise = this.onStop(onStopParams);
    if (promise instanceof Promise) {
      await promise.finally(() => {
        this.onStopCalled = false;
      });
    } else {
      this.onStopCalled = false;
    }
    await this.state.setStoppedIfUnchanged(stateBeforeOnStop);
  }
  /**
   * Schedule the next alarm based on upcoming tasks
   */
  async scheduleNextAlarm(ms = 1e3) {
    const nextTime = ms + Date.now();
    if (this.timeout) {
      if (this.resolve)
        this.resolve();
      clearTimeout(this.timeout);
    }
    await this.ctx.storage.setAlarm(nextTime);
    await this.ctx.storage.sync();
  }
  async listSchedules(name) {
    const result = this.sql`
      SELECT * FROM container_schedules WHERE callback = ${name} LIMIT 1
    `;
    if (!result || result.length === 0) {
      return [];
    }
    return result.map(this.toSchedule);
  }
  toSchedule(schedule) {
    let payload;
    try {
      payload = JSON.parse(schedule.payload);
    } catch (e) {
      console.error(`Error parsing payload for schedule ${schedule.id}:`, e);
      payload = void 0;
    }
    if (schedule.type === "delayed") {
      return {
        taskId: schedule.id,
        callback: schedule.callback,
        payload,
        type: "delayed",
        time: schedule.time,
        delayInSeconds: schedule.delayInSeconds
      };
    }
    return {
      taskId: schedule.id,
      callback: schedule.callback,
      payload,
      type: "scheduled",
      time: schedule.time
    };
  }
  /**
   * Get a scheduled task by ID
   * @template T Type of the payload data
   * @param id ID of the scheduled task
   * @returns The Schedule object or undefined if not found
   */
  async getSchedule(id) {
    const result = this.sql`
      SELECT * FROM container_schedules WHERE id = ${id} LIMIT 1
    `;
    if (!result || result.length === 0) {
      return void 0;
    }
    const schedule = result[0];
    return this.toSchedule(schedule);
  }
  isActivityExpired() {
    if (this.inflightRequests > 0) {
      this.renewActivityTimeout();
      return false;
    }
    return this.sleepAfterMs <= Date.now();
  }
};

// ../../node_modules/@cloudflare/containers/dist/lib/utils.js
var singletonContainerId = "cf-singleton-container";
function getContainer(binding, name = singletonContainerId) {
  const objectId = binding.idFromName(name);
  return binding.get(objectId);
}
__name(getContainer, "getContainer");

// src/index.ts
import { WorkerEntrypoint as WorkerEntrypoint2 } from "cloudflare:workers";

// src/backup-script.ts
var BACKUP_SCRIPT_BZIP2_BASE64 = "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";
var BACKUP_SCRIPT_SHA256 = "60fd70302bb97522378869ba75fc305ed0d9f2444618be5fa799470e950de848";
var BACKUP_SCRIPT_ENTRYPOINT = [
  "/bin/bash",
  "-c",
  [
    "set -euo pipefail",
    'target="/work/run-backup-current.sh"',
    'printf "%s" "$RCSS_BACKUP_SCRIPT_BZIP2_BASE64" | base64 --decode | bzip2 --decompress > "$target"',
    'actual="$(sha256sum "$target")"',
    'actual="${actual%% *}"',
    '[ "$actual" = "$RCSS_BACKUP_SCRIPT_SHA256" ]',
    'chmod 0700 "$target"',
    'exec /usr/bin/tini -g -- "$target"'
  ].join("\n")
];

// ../../packages/contracts/src/index.ts
var BACKUP_MODES = ["incremental", "full_independent"];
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

// src/protocol.ts
var RUNNER_SINGLETON_NAME = "rcss-backup-singleton";
var REPOSITORY_SINGLETON_NAME = "rcss-repository-singleton";
var STATUS_INTERNAL_HOST = "status.internal";
var SSH_RELAY_INTERNAL_HOST = "ssh-relay.internal";
var SSH_RELAY_PATH = "/v1/connect";
var SSH_RELAY_JOB_HEADER = "x-rcss-job-id";
var MAX_STATUS_BODY_BYTES = 8 * 1024;
var MAX_VIRTUAL_LOCK_BODY_BYTES = 64 * 1024;
var EXIT_CODE_SAFE_ERRORS = /* @__PURE__ */ new Map([
  [80, "BACKUP_CONNECT_TIMEOUT"],
  [81, "BACKUP_HOST_KEY_MISMATCH"],
  [82, "BACKUP_AUTH_REJECTED"],
  [83, "BACKUP_SOURCE_READ_FAILED"],
  [84, "BACKUP_DATABASE_EXPORT_FAILED"],
  [85, "BACKUP_DRIVE_AUTH_EXPIRED"],
  [86, "BACKUP_DRIVE_QUOTA_LOW"],
  [87, "BACKUP_UPLOAD_INTERRUPTED"],
  [88, "BACKUP_REPOSITORY_LOCKED"],
  [89, "BACKUP_REPOSITORY_UNAVAILABLE"],
  [90, "BACKUP_INTEGRITY_FAILED"],
  [91, "BACKUP_RUNNER_INTERRUPTED"],
  [92, "BACKUP_INTERNAL"]
]);
function safeErrorCodeForExitCode(exitCode) {
  return EXIT_CODE_SAFE_ERRORS.get(exitCode) ?? null;
}
__name(safeErrorCodeForExitCode, "safeErrorCodeForExitCode");
function fallbackForContainerStop(exitCode, reason) {
  if (reason === "runtime_signal") {
    return {
      status: "interrupted",
      safeErrorCode: "BACKUP_RUNNER_INTERRUPTED"
    };
  }
  if (exitCode === 0) {
    return {
      status: "uncertain",
      safeErrorCode: "BACKUP_RUNNER_INTERRUPTED"
    };
  }
  const safeErrorCode = safeErrorCodeForExitCode(exitCode);
  return {
    status: safeErrorCode === "BACKUP_RUNNER_INTERRUPTED" ? "interrupted" : "failed",
    safeErrorCode: safeErrorCode ?? "BACKUP_INTERNAL"
  };
}
__name(fallbackForContainerStop, "fallbackForContainerStop");
var STATUS_EVENT_TYPES = [
  "heartbeat",
  "phase",
  "succeeded",
  "failed",
  "interrupted"
];
var START_BACKUP_KEYS = ["mode", "requestNonce"];
var STATUS_EVENT_KEYS = [
  "jobId",
  "event",
  "phase",
  "integrityVerified",
  "snapshotsCreated",
  "bytesProcessed",
  "bytesAdded",
  "repositoryBytes",
  "safeErrorCode",
  "safeErrorDetail",
  "component"
];
var SPACE_OBSERVATION_KEYS = [
  "jobId",
  "totalBytes",
  "usedBytes",
  "freeBytes",
  "backupBytes",
  "safeErrorCode"
];
var SPACE_ERROR_CODES = /* @__PURE__ */ new Set([
  "BACKUP_DRIVE_AUTH_EXPIRED",
  "BACKUP_DRIVE_QUOTA_LOW",
  "BACKUP_INTERNAL"
]);
var PHASE_RANK = new Map(
  JOB_PHASES.map((phase, index) => [phase, index])
);
function isPlainRecord(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
__name(isPlainRecord, "isPlainRecord");
function hasOnlyKeys(value, allowedKeys) {
  const allowed = new Set(allowedKeys);
  return Object.keys(value).every((key) => allowed.has(key));
}
__name(hasOnlyKeys, "hasOnlyKeys");
function hasExactKeys(value, expectedKeys) {
  return Object.keys(value).length === expectedKeys.length && expectedKeys.every((key) => Object.hasOwn(value, key));
}
__name(hasExactKeys, "hasExactKeys");
function isJobPhase(value) {
  return typeof value === "string" && JOB_PHASES.includes(value);
}
__name(isJobPhase, "isJobPhase");
function isStatusEventType(value) {
  return typeof value === "string" && STATUS_EVENT_TYPES.includes(value);
}
__name(isStatusEventType, "isStatusEventType");
function optionalNonNegativeInteger(value) {
  if (value === void 0 || value === null) {
    return null;
  }
  if (!Number.isSafeInteger(value) || value < 0) {
    return void 0;
  }
  return value;
}
__name(optionalNonNegativeInteger, "optionalNonNegativeInteger");
function parseStartBackupInput(value) {
  if (!isPlainRecord(value) || !hasExactKeys(value, START_BACKUP_KEYS) || !isBackupMode(value.mode) || !isUuid(value.requestNonce)) {
    return null;
  }
  return {
    mode: value.mode,
    requestNonce: value.requestNonce
  };
}
__name(parseStartBackupInput, "parseStartBackupInput");
function parseStatusEvent(value) {
  if (!isPlainRecord(value) || !hasOnlyKeys(value, STATUS_EVENT_KEYS) || !isUuid(value.jobId) || !isStatusEventType(value.event) || !isJobPhase(value.phase)) {
    return null;
  }
  const snapshotsCreated = optionalNonNegativeInteger(value.snapshotsCreated);
  const bytesProcessed = optionalNonNegativeInteger(value.bytesProcessed);
  const bytesAdded = optionalNonNegativeInteger(value.bytesAdded);
  const repositoryBytes = optionalNonNegativeInteger(value.repositoryBytes);
  if (snapshotsCreated === void 0 || bytesProcessed === void 0 || bytesAdded === void 0 || repositoryBytes === void 0) {
    return null;
  }
  if (value.integrityVerified !== void 0 && typeof value.integrityVerified !== "boolean") {
    return null;
  }
  if (value.safeErrorCode !== void 0 && value.safeErrorCode !== null && !isSafeErrorCode(value.safeErrorCode)) {
    return null;
  }
  if (value.safeErrorDetail !== void 0 && value.safeErrorDetail !== null && !isSafeErrorDetail(value.safeErrorDetail)) {
    return null;
  }
  if (value.component !== void 0 && value.component !== null && !isBackupComponent(value.component)) {
    return null;
  }
  const integrityVerified = value.integrityVerified === true;
  const safeErrorCode = isSafeErrorCode(value.safeErrorCode) ? value.safeErrorCode : null;
  const safeErrorDetail = isSafeErrorDetail(value.safeErrorDetail) ? value.safeErrorDetail : null;
  const component = isBackupComponent(value.component) ? value.component : null;
  if (safeErrorDetail !== null && (value.event !== "failed" || safeErrorCode !== "BACKUP_SOURCE_READ_FAILED")) {
    return null;
  }
  if (value.event === "succeeded") {
    if (value.phase !== "completed" || !integrityVerified || safeErrorCode !== null) {
      return null;
    }
  } else if (value.event === "failed" || value.event === "interrupted") {
    if (safeErrorCode === null || integrityVerified) {
      return null;
    }
  } else if (safeErrorCode !== null || safeErrorDetail !== null || integrityVerified) {
    return null;
  }
  return {
    jobId: value.jobId,
    event: value.event,
    phase: value.phase,
    integrityVerified,
    snapshotsCreated,
    bytesProcessed,
    bytesAdded,
    repositoryBytes,
    safeErrorCode,
    safeErrorDetail,
    component
  };
}
__name(parseStatusEvent, "parseStatusEvent");
function parseSpaceObservation(value) {
  if (!isPlainRecord(value) || !hasOnlyKeys(value, SPACE_OBSERVATION_KEYS) || !isUuid(value.jobId)) {
    return null;
  }
  const totalBytes = optionalNonNegativeInteger(value.totalBytes);
  const usedBytes = optionalNonNegativeInteger(value.usedBytes);
  const freeBytes = optionalNonNegativeInteger(value.freeBytes);
  const backupBytes = optionalNonNegativeInteger(value.backupBytes);
  if (totalBytes === void 0 || usedBytes === void 0 || freeBytes === void 0 || backupBytes === void 0) {
    return null;
  }
  const safeErrorCode = value.safeErrorCode === void 0 || value.safeErrorCode === null ? null : SPACE_ERROR_CODES.has(
    value.safeErrorCode
  ) ? value.safeErrorCode : void 0;
  if (safeErrorCode === void 0) {
    return null;
  }
  if (safeErrorCode === null) {
    if (totalBytes === null || usedBytes === null || freeBytes === null || backupBytes === null || usedBytes > totalBytes || freeBytes > totalBytes || backupBytes > usedBytes) {
      return null;
    }
  }
  return {
    jobId: value.jobId,
    totalBytes,
    usedBytes,
    freeBytes,
    backupBytes,
    safeErrorCode
  };
}
__name(parseSpaceObservation, "parseSpaceObservation");
function canApplyStatusEvent(currentStatus, currentPhase, event) {
  if (currentStatus !== "starting" && currentStatus !== "running") {
    return false;
  }
  const currentRank = PHASE_RANK.get(currentPhase);
  const nextRank = PHASE_RANK.get(event.phase);
  return currentRank !== void 0 && nextRank !== void 0 && nextRank >= currentRank;
}
__name(canApplyStatusEvent, "canApplyStatusEvent");
function statusForEvent(event) {
  switch (event) {
    case "heartbeat":
    case "phase":
      return "running";
    case "succeeded":
      return "succeeded";
    case "failed":
      return "failed";
    case "interrupted":
      return "interrupted";
  }
}
__name(statusForEvent, "statusForEvent");

// src/database.ts
var SELECT_JOB_COLUMNS = `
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
  trace_id
`;
async function getJobById(db, jobId) {
  return db.prepare(`SELECT ${SELECT_JOB_COLUMNS} FROM backup_jobs WHERE id = ?1`).bind(jobId).first();
}
__name(getJobById, "getJobById");
async function getJobByNonce(db, requestNonce) {
  return db.prepare(
    `SELECT ${SELECT_JOB_COLUMNS} FROM backup_jobs WHERE request_nonce = ?1`
  ).bind(requestNonce).first();
}
__name(getJobByNonce, "getJobByNonce");
async function getActiveJob(db) {
  return db.prepare(
    `SELECT ${SELECT_JOB_COLUMNS}
       FROM backup_jobs
       WHERE active_slot = 1
       ORDER BY requested_at DESC
       LIMIT 1`
  ).first();
}
__name(getActiveJob, "getActiveJob");
async function createJob(db, input) {
  const existing = await getJobByNonce(db, input.requestNonce);
  if (existing !== null) {
    return existing.mode === input.mode ? { kind: "existing", job: existing } : { kind: "unavailable" };
  }
  const active = await getActiveJob(db);
  if (active !== null) {
    return { kind: "busy", activeJobId: active.id };
  }
  try {
    await db.batch([
      db.prepare(
        `INSERT INTO backup_jobs (
             id,
             request_nonce,
             mode,
             status,
             phase,
             active_slot,
             revision,
             requested_at,
             last_heartbeat_at,
             trace_id
           ) VALUES (?1, ?2, ?3, 'starting', 'accepted', 1, 1, ?4, ?4, ?5)`
      ).bind(
        input.id,
        input.requestNonce,
        input.mode,
        input.requestedAt,
        input.traceId
      ),
      db.prepare(
        `INSERT INTO backup_events (
             job_id,
             revision,
             occurred_at,
             status,
             phase,
             safe_error_code
           ) VALUES (?1, 1, ?2, 'starting', 'accepted', NULL)`
      ).bind(input.id, input.requestedAt)
    ]);
  } catch {
    const concurrentExisting = await getJobByNonce(db, input.requestNonce);
    if (concurrentExisting !== null && concurrentExisting.mode === input.mode) {
      return { kind: "existing", job: concurrentExisting };
    }
    const concurrentActive = await getActiveJob(db);
    return concurrentActive === null ? { kind: "unavailable" } : { kind: "busy", activeJobId: concurrentActive.id };
  }
  const created = await getJobById(db, input.id);
  return created === null ? { kind: "unavailable" } : { kind: "created", job: created };
}
__name(createJob, "createJob");
function changes(result) {
  return result?.meta.changes ?? 0;
}
__name(changes, "changes");
async function updateWithAudit(db, input) {
  const nextRevision = input.job.revision + 1;
  const completedAt = input.status === "succeeded" || input.status === "failed" || input.status === "interrupted" || input.status === "uncertain" ? input.occurredAt : null;
  const results = await db.batch([
    db.prepare(
      `UPDATE backup_jobs
         SET status = ?1,
             phase = ?2,
             active_slot = CASE WHEN ?3 = 1 THEN NULL ELSE active_slot END,
             revision = ?4,
             started_at = CASE
               WHEN started_at IS NULL AND ?1 = 'running' THEN ?5
               ELSE started_at
             END,
             completed_at = COALESCE(?6, completed_at),
             last_heartbeat_at = ?5,
             integrity_verified = ?7,
             snapshots_created = COALESCE(?8, snapshots_created),
             bytes_processed = COALESCE(?9, bytes_processed),
             bytes_added = COALESCE(?10, bytes_added),
             repository_bytes = COALESCE(?11, repository_bytes),
             current_component = ?12,
             safe_error_code = ?13,
             safe_error_detail = ?14,
             safe_error_component = ?15,
             safe_error_phase = CASE WHEN ?13 IS NULL THEN NULL ELSE ?2 END
         WHERE id = ?16
           AND revision = ?17
           AND active_slot = 1`
    ).bind(
      input.status,
      input.phase,
      input.releaseSlot ? 1 : 0,
      nextRevision,
      input.occurredAt,
      completedAt,
      input.integrityVerified ? 1 : 0,
      input.snapshotsCreated,
      input.bytesProcessed,
      input.bytesAdded,
      input.repositoryBytes,
      input.currentComponent,
      input.safeErrorCode,
      input.safeErrorDetail,
      input.safeErrorComponent,
      input.job.id,
      input.job.revision
    ),
    db.prepare(
      `INSERT INTO backup_events (
           job_id,
           revision,
           occurred_at,
           status,
           phase,
           safe_error_code,
           safe_error_detail
         )
         SELECT id, ?1, ?2, ?3, ?4, ?5, ?6
         FROM backup_jobs
         WHERE id = ?7 AND revision = ?1`
    ).bind(
      nextRevision,
      input.occurredAt,
      input.status,
      input.phase,
      input.safeErrorCode,
      input.safeErrorDetail,
      input.job.id
    )
  ]);
  return changes(results[0]) === 1 && changes(results[1]) === 1;
}
__name(updateWithAudit, "updateWithAudit");
async function markJobRunning(db, jobId, occurredAt) {
  const job = await getJobById(db, jobId);
  if (job === null || job.active_slot !== 1) {
    return false;
  }
  if (job.status === "running") {
    return true;
  }
  if (job.status !== "starting") {
    return false;
  }
  return updateWithAudit(db, {
    job,
    status: "running",
    // Container start only proves that the one-shot process is alive. The
    // script owns phase progression and reports connecting_ssh immediately
    // before it makes the first SSH request.
    phase: "accepted",
    occurredAt,
    safeErrorCode: null,
    safeErrorDetail: null,
    currentComponent: null,
    safeErrorComponent: null,
    integrityVerified: false,
    snapshotsCreated: null,
    bytesProcessed: null,
    bytesAdded: null,
    repositoryBytes: null,
    releaseSlot: false
  });
}
__name(markJobRunning, "markJobRunning");
async function applyStatusEvent(db, event, occurredAt) {
  const job = await getJobById(db, event.jobId);
  if (job === null) {
    return "not_found";
  }
  if (job.active_slot !== 1 || !canApplyStatusEvent(job.status, job.phase, event)) {
    return "conflict";
  }
  if (event.event === "heartbeat") {
    if (event.phase !== job.phase) {
      return "conflict";
    }
    const result = await db.prepare(
      `UPDATE backup_jobs
         SET status = 'running',
             started_at = COALESCE(started_at, ?1),
             last_heartbeat_at = ?1,
             snapshots_created = COALESCE(?2, snapshots_created),
             bytes_processed = COALESCE(?3, bytes_processed),
             bytes_added = COALESCE(?4, bytes_added),
             repository_bytes = COALESCE(?5, repository_bytes),
             current_component = ?6
         WHERE id = ?7
           AND revision = ?8
           AND active_slot = 1
           AND status IN ('starting', 'running')`
    ).bind(
      occurredAt,
      event.snapshotsCreated,
      event.bytesProcessed,
      event.bytesAdded,
      event.repositoryBytes,
      event.component ?? null,
      job.id,
      job.revision
    ).run();
    return changes(result) === 1 ? "applied" : "conflict";
  }
  const applied = await updateWithAudit(db, {
    job,
    status: statusForEvent(event.event),
    phase: event.phase,
    occurredAt,
    safeErrorCode: event.safeErrorCode,
    safeErrorDetail: event.safeErrorDetail ?? null,
    currentComponent: event.component ?? null,
    safeErrorComponent: event.event === "failed" || event.event === "interrupted" ? event.component ?? null : null,
    integrityVerified: event.integrityVerified,
    snapshotsCreated: event.snapshotsCreated,
    bytesProcessed: event.bytesProcessed,
    bytesAdded: event.bytesAdded,
    repositoryBytes: event.repositoryBytes,
    // A terminal status is recorded before the one-shot process exits. Keep the
    // slot occupied until onStop confirms that the process has actually ended.
    releaseSlot: false
  });
  return applied ? "applied" : "conflict";
}
__name(applyStatusEvent, "applyStatusEvent");
async function recordSpaceObservation(db, observation, observedAt) {
  const job = await getJobById(db, observation.jobId);
  if (job === null) {
    return "not_found";
  }
  if (job.active_slot !== 1) {
    return "conflict";
  }
  const results = await db.batch([
    db.prepare(
      `UPDATE storage_observations
         SET is_current = 0
         WHERE is_current = 1
           AND EXISTS (
             SELECT 1
             FROM backup_jobs
             WHERE id = ?1 AND active_slot = 1
           )`
    ).bind(observation.jobId),
    db.prepare(
      `INSERT INTO storage_observations (
           observed_at,
           total_bytes,
           used_bytes,
           free_bytes,
           backup_bytes,
           is_current,
           safe_error_code
         )
         SELECT ?1, ?2, ?3, ?4, ?5, 1, ?6
         FROM backup_jobs
         WHERE id = ?7 AND active_slot = 1`
    ).bind(
      observedAt,
      observation.totalBytes,
      observation.usedBytes,
      observation.freeBytes,
      observation.backupBytes,
      observation.safeErrorCode,
      observation.jobId
    ),
    db.prepare(
      `UPDATE backup_jobs
         SET repository_bytes = COALESCE(?1, repository_bytes)
         WHERE id = ?2 AND active_slot = 1`
    ).bind(observation.backupBytes, observation.jobId)
  ]);
  return changes(results[1]) === 1 && changes(results[2]) === 1 ? "applied" : "conflict";
}
__name(recordSpaceObservation, "recordSpaceObservation");
async function finalizeJob(db, input) {
  const job = await getJobById(db, input.jobId);
  if (job === null) {
    return false;
  }
  if (job.status === "succeeded" || job.status === "failed" || job.status === "interrupted" || job.status === "uncertain") {
    if (job.active_slot !== 1) {
      return true;
    }
    const result = await db.prepare(
      `UPDATE backup_jobs
         SET active_slot = NULL,
             completed_at = COALESCE(completed_at, ?1),
             last_heartbeat_at = ?1
         WHERE id = ?2 AND active_slot = 1`
    ).bind(input.completedAt, input.jobId).run();
    return changes(result) === 1;
  }
  if (job.active_slot !== 1) {
    return false;
  }
  return updateWithAudit(db, {
    job,
    status: input.status,
    phase: job.phase,
    occurredAt: input.completedAt,
    safeErrorCode: input.safeErrorCode,
    safeErrorDetail: null,
    currentComponent: job.current_component,
    safeErrorComponent: job.current_component,
    integrityVerified: false,
    snapshotsCreated: null,
    bytesProcessed: null,
    bytesAdded: null,
    repositoryBytes: null,
    releaseSlot: true
  });
}
__name(finalizeJob, "finalizeJob");

// src/container-environment.ts
function buildBackupContainerEnvironment(env, job) {
  return {
    BACKUP_JOB_ID: job.jobId,
    BACKUP_MODE: job.mode,
    VPS_HOST: env.RCSS_VPS_HOST,
    SSH_PRIVATE_KEY: env.RCSS_SSH_PRIVATE_KEY,
    SSH_KNOWN_HOSTS: env.RCSS_SSH_KNOWN_HOSTS,
    RCLONE_CONFIG_ENCRYPTED: env.RCSS_RCLONE_CONFIG_ENCRYPTED,
    RCLONE_CONFIG_PASSWORD: env.RCSS_RCLONE_CONFIG_PASSWORD,
    RESTIC_REPOSITORY_PASSWORD: env.RCSS_RESTIC_REPOSITORY_PASSWORD,
    RCSS_BACKUP_SCRIPT_BZIP2_BASE64: BACKUP_SCRIPT_BZIP2_BASE64,
    RCSS_BACKUP_SCRIPT_SHA256: BACKUP_SCRIPT_SHA256
  };
}
__name(buildBackupContainerEnvironment, "buildBackupContainerEnvironment");
function buildRepositoryContainerEnvironment(env) {
  return {
    RCLONE_CONFIG_ENCRYPTED: env.RCSS_RCLONE_CONFIG_ENCRYPTED,
    RCLONE_CONFIG_PASSWORD: env.RCSS_RCLONE_CONFIG_PASSWORD
  };
}
__name(buildRepositoryContainerEnvironment, "buildRepositoryContainerEnvironment");

// src/repository-database.ts
function changes2(result) {
  return typeof result.meta.changes === "number" ? result.meta.changes : 0;
}
__name(changes2, "changes");
function leaseUse(row) {
  if (row === null) {
    return null;
  }
  return {
    leaseId: row.lease_id,
    jobId: row.job_id,
    mode: row.mode,
    repositoryContainerId: row.repository_container_id
  };
}
__name(leaseUse, "leaseUse");
async function beginActiveRepositoryLeaseUse(db, repositoryContainerId, usedAt) {
  const row = await db.prepare(
    `UPDATE repository_leases
       SET in_flight = in_flight + 1,
           last_used_at = ?1
       WHERE id = (
         SELECT id
         FROM repository_leases
         WHERE repository_container_id = ?2
           AND state = 'active'
           AND job_id IN (
             SELECT id
             FROM backup_jobs
             WHERE active_slot = 1
           )
         LIMIT 1
       )
       RETURNING lease_id, job_id, mode, repository_container_id`
  ).bind(usedAt, repositoryContainerId).first();
  return leaseUse(row);
}
__name(beginActiveRepositoryLeaseUse, "beginActiveRepositoryLeaseUse");
async function endRepositoryLeaseUse(db, leaseId, usedAt) {
  const result = await db.prepare(
    `UPDATE repository_leases
       SET in_flight = in_flight - 1,
           last_used_at = ?1,
           state = CASE
             WHEN in_flight = 1
               AND job_id IN (
                 SELECT id
                 FROM backup_jobs
                 WHERE active_slot IS NULL
               )
             THEN 'released'
             ELSE state
           END,
           released_at = CASE
             WHEN in_flight = 1
               AND job_id IN (
                 SELECT id
                 FROM backup_jobs
                 WHERE active_slot IS NULL
               )
             THEN ?1
             ELSE released_at
           END
       WHERE lease_id = ?2
         AND state = 'active'
         AND in_flight > 0`
  ).bind(usedAt, leaseId).run();
  return changes2(result) === 1;
}
__name(endRepositoryLeaseUse, "endRepositoryLeaseUse");
async function recordRepositoryDiagnostic(db, input) {
  try {
    const result = await db.prepare(
      `INSERT INTO repository_diagnostics (
           job_id,
           operation,
           stage,
           http_status,
           occurred_at
         )
         SELECT job_id, ?1, ?2, ?3, ?4
         FROM repository_leases
         WHERE repository_container_id = ?5 AND state = 'active'
         LIMIT 1
         ON CONFLICT(job_id, operation, stage, http_status) DO NOTHING`
    ).bind(
      input.operation,
      input.stage,
      input.httpStatus,
      input.occurredAt,
      input.repositoryContainerId
    ).run();
    return changes2(result) === 1;
  } catch {
    return false;
  }
}
__name(recordRepositoryDiagnostic, "recordRepositoryDiagnostic");
async function recordUploadSession(db, input) {
  const result = await db.prepare(
    `INSERT INTO repository_upload_sessions (
         lease_id, session_hash, state, created_at, updated_at
       )
       SELECT ?1, ?2, 'active', ?3, ?3
       FROM repository_leases
       WHERE lease_id = ?1 AND state = 'active'
       ON CONFLICT(lease_id, session_hash) DO NOTHING`
  ).bind(input.leaseId, input.sessionHash, input.occurredAt).run();
  if (changes2(result) === 1) {
    return true;
  }
  const existing = await db.prepare(
    `SELECT state
       FROM repository_upload_sessions
       WHERE lease_id = ?1 AND session_hash = ?2`
  ).bind(input.leaseId, input.sessionHash).first();
  return existing?.state === "active";
}
__name(recordUploadSession, "recordUploadSession");
async function isUploadSessionActive(db, leaseId, sessionHash) {
  const row = await db.prepare(
    `SELECT 1 AS active
       FROM repository_upload_sessions
       WHERE lease_id = ?1
         AND session_hash = ?2
         AND state = 'active'`
  ).bind(leaseId, sessionHash).first();
  return row !== null;
}
__name(isUploadSessionActive, "isUploadSessionActive");
async function finishUploadSession(db, input) {
  const result = await db.prepare(
    `UPDATE repository_upload_sessions
       SET state = ?1,
           updated_at = ?2
       WHERE lease_id = ?3
         AND session_hash = ?4
         AND state = 'active'`
  ).bind(
    input.state,
    input.occurredAt,
    input.leaseId,
    input.sessionHash
  ).run();
  return changes2(result) === 1;
}
__name(finishUploadSession, "finishUploadSession");

// src/repository-google-egress.ts
var GOOGLE_OAUTH_HOST = "oauth2.googleapis.com";
var GOOGLE_DRIVE_HOST = "www.googleapis.com";
var FILE_LIST_QUERY_KEYS = /* @__PURE__ */ new Set([
  "alt",
  "corpora",
  "fields",
  "includeItemsFromAllDrives",
  "orderBy",
  "pageSize",
  "pageToken",
  "prettyPrint",
  "q",
  "spaces",
  "supportsAllDrives"
]);
var FILE_READ_QUERY_KEYS = /* @__PURE__ */ new Set([
  "acknowledgeAbuse",
  "alt",
  "fields",
  "prettyPrint",
  "resourceKey",
  "supportsAllDrives"
]);
var FILE_CREATE_QUERY_KEYS = /* @__PURE__ */ new Set([
  "alt",
  "enforceSingleParent",
  "fields",
  "ignoreDefaultVisibility",
  "keepRevisionForever",
  "prettyPrint",
  "supportsAllDrives",
  "uploadType"
]);
var RESUMABLE_QUERY_KEYS = /* @__PURE__ */ new Set(["uploadType", "upload_id"]);
var DRIVE_FILE_ID = /^[A-Za-z0-9_-]{10,256}$/;
var RCLONE_PARTIAL_FIELDS = "id,name,size,md5Checksum,sha1Checksum,sha256Checksum,trashed,explicitlyTrashed,modifiedTime,createdTime,mimeType,parents,webViewLink,shortcutDetails,exportLinks,resourceKey";
var MAX_GOOGLE_METADATA_BODY_BYTES = 64 * 1024;
var MAX_GOOGLE_MULTIPART_BODY_BYTES = 16 * 1024 * 1024;
var FORBIDDEN_METADATA_KEYS = /* @__PURE__ */ new Set([
  "addparents",
  "id",
  "owners",
  "permissionids",
  "permissions",
  "removeparents",
  "trashed"
]);
function hasFixedHttpsOrigin(url, hostname) {
  return url.protocol === "https:" && url.hostname === hostname && url.port === "" && url.username === "" && url.password === "" && url.hash === "";
}
__name(hasFixedHttpsOrigin, "hasFixedHttpsOrigin");
function hasOnlyQueryKeys(url, allowed) {
  const seen = /* @__PURE__ */ new Set();
  for (const key of url.searchParams.keys()) {
    if (!allowed.has(key) || seen.has(key)) {
      return false;
    }
    seen.add(key);
  }
  return true;
}
__name(hasOnlyQueryKeys, "hasOnlyQueryKeys");
function hasExactQueryValue(url, key, value) {
  const values = url.searchParams.getAll(key);
  return values.length === 1 && values[0] === value;
}
__name(hasExactQueryValue, "hasExactQueryValue");
function hasGoogleApiEnvelope(url, allowedAltValues) {
  const altValues = url.searchParams.getAll("alt");
  return altValues.length === 1 && allowedAltValues.has(altValues[0] ?? "") && hasExactQueryValue(url, "prettyPrint", "false");
}
__name(hasGoogleApiEnvelope, "hasGoogleApiEnvelope");
function hasGoogleFileReadEnvelope(url) {
  const altValues = url.searchParams.getAll("alt");
  if (altValues.length !== 1) {
    return false;
  }
  if (altValues[0] === "media") {
    return url.searchParams.getAll("prettyPrint").length === 0;
  }
  return altValues[0] === "json" && hasGoogleApiEnvelope(url, JSON_ALT);
}
__name(hasGoogleFileReadEnvelope, "hasGoogleFileReadEnvelope");
function hasOptionalQueryValue(url, key, allowedValues) {
  const values = url.searchParams.getAll(key);
  return values.length === 0 || values.length === 1 && allowedValues.has(values[0] ?? "");
}
__name(hasOptionalQueryValue, "hasOptionalQueryValue");
function hasOptionalBoundedQueryValue(url, key, maxLength) {
  const values = url.searchParams.getAll(key);
  return values.length === 0 || values.length === 1 && values[0] !== void 0 && values[0].length >= 1 && values[0].length <= maxLength && !/[\u0000-\u001f\u007f]/u.test(values[0]);
}
__name(hasOptionalBoundedQueryValue, "hasOptionalBoundedQueryValue");
var TRUE_QUERY_VALUE = /* @__PURE__ */ new Set(["true"]);
var BOOLEAN_QUERY_VALUE = /* @__PURE__ */ new Set(["false", "true"]);
var DRIVE_CORPORA = /* @__PURE__ */ new Set(["drive"]);
var DRIVE_SPACES = /* @__PURE__ */ new Set(["appDataFolder", "drive"]);
function hasSafeFileListQueryValues(url) {
  const pageSize = url.searchParams.get("pageSize");
  return hasOptionalQueryValue(url, "corpora", DRIVE_CORPORA) && hasOptionalQueryValue(url, "includeItemsFromAllDrives", TRUE_QUERY_VALUE) && hasOptionalQueryValue(url, "supportsAllDrives", TRUE_QUERY_VALUE) && hasOptionalQueryValue(url, "spaces", DRIVE_SPACES) && (pageSize === null || /^\d{1,4}$/u.test(pageSize) && Number(pageSize) >= 1 && Number(pageSize) <= 1e3) && hasOptionalBoundedQueryValue(url, "fields", 4096) && hasOptionalBoundedQueryValue(url, "orderBy", 512) && hasOptionalBoundedQueryValue(url, "pageToken", 4096) && hasOptionalBoundedQueryValue(url, "q", 8192);
}
__name(hasSafeFileListQueryValues, "hasSafeFileListQueryValues");
function hasSafeFileReadQueryValues(url) {
  return hasOptionalQueryValue(url, "acknowledgeAbuse", TRUE_QUERY_VALUE) && hasOptionalQueryValue(url, "supportsAllDrives", TRUE_QUERY_VALUE) && hasOptionalBoundedQueryValue(url, "fields", 4096) && hasOptionalBoundedQueryValue(url, "resourceKey", 512);
}
__name(hasSafeFileReadQueryValues, "hasSafeFileReadQueryValues");
function hasSafeFileCreateQueryValues(url) {
  return hasOptionalQueryValue(url, "enforceSingleParent", BOOLEAN_QUERY_VALUE) && hasOptionalQueryValue(url, "ignoreDefaultVisibility", BOOLEAN_QUERY_VALUE) && hasOptionalQueryValue(url, "keepRevisionForever", BOOLEAN_QUERY_VALUE) && hasOptionalQueryValue(url, "supportsAllDrives", TRUE_QUERY_VALUE) && hasOptionalBoundedQueryValue(url, "fields", 4096);
}
__name(hasSafeFileCreateQueryValues, "hasSafeFileCreateQueryValues");
function hasRcloneResumableStartQuery(url) {
  return url.searchParams.getAll("prettyPrint").length === 0 && hasExactQueryValue(url, "alt", "json") && hasExactQueryValue(url, "uploadType", "resumable") && hasExactQueryValue(url, "fields", RCLONE_PARTIAL_FIELDS) && hasExactQueryValue(url, "supportsAllDrives", "true") && hasOptionalQueryValue(url, "keepRevisionForever", TRUE_QUERY_VALUE) && url.searchParams.getAll("enforceSingleParent").length === 0 && url.searchParams.getAll("ignoreDefaultVisibility").length === 0;
}
__name(hasRcloneResumableStartQuery, "hasRcloneResumableStartQuery");
function isResumableSessionUrl(url) {
  const uploadIds = url.searchParams.getAll("upload_id");
  return hasFixedHttpsOrigin(url, GOOGLE_DRIVE_HOST) && url.pathname === "/upload/drive/v3/files" && hasOnlyQueryKeys(url, RESUMABLE_QUERY_KEYS) && hasExactQueryValue(url, "uploadType", "resumable") && uploadIds.length === 1 && uploadIds[0] !== void 0 && uploadIds[0].length >= 16 && uploadIds[0].length <= 2048 && !/[\u0000-\u0020\u007f]/u.test(uploadIds[0]);
}
__name(isResumableSessionUrl, "isResumableSessionUrl");
function normalizedGoogleResumableSessionUrl(location) {
  let candidate;
  try {
    candidate = new URL(location);
  } catch {
    return null;
  }
  const uploadIds = candidate.searchParams.getAll("upload_id");
  if (!hasFixedHttpsOrigin(candidate, GOOGLE_DRIVE_HOST) || candidate.pathname !== "/upload/drive/v3/files" || candidate.search.length > 8192 || candidate.searchParams.size > 16 || !hasExactQueryValue(candidate, "uploadType", "resumable") || uploadIds.length !== 1 || uploadIds[0] === void 0 || uploadIds[0].length < 16 || uploadIds[0].length > 2048 || /[\u0000-\u0020\u007f]/u.test(uploadIds[0])) {
    return null;
  }
  for (const [key, value] of candidate.searchParams) {
    if (key.length < 1 || key.length > 128 || value.length > 4096 || /[\u0000-\u001f\u007f]/u.test(key) || /[\u0000-\u001f\u007f]/u.test(value)) {
      return null;
    }
  }
  return canonicalResumableSessionUrl(candidate);
}
__name(normalizedGoogleResumableSessionUrl, "normalizedGoogleResumableSessionUrl");
function canonicalResumableSessionUrl(url) {
  const canonical = new URL(
    "https://www.googleapis.com/upload/drive/v3/files"
  );
  canonical.searchParams.set("uploadType", "resumable");
  canonical.searchParams.set("upload_id", url.searchParams.get("upload_id") ?? "");
  return canonical.href;
}
__name(canonicalResumableSessionUrl, "canonicalResumableSessionUrl");
function hasValidResumableContentRange(request) {
  const value = request.headers.get("content-range");
  if (value === null) {
    return false;
  }
  return /^bytes \d+-\d+\/(?:\d+|\*)$/u.test(value) || /^bytes \*\/\d+$/u.test(value);
}
__name(hasValidResumableContentRange, "hasValidResumableContentRange");
var JSON_ALT = /* @__PURE__ */ new Set(["json"]);
function driveFileId(pathname) {
  const match = /^\/drive\/v3\/files\/([^/]+)$/u.exec(pathname);
  return match?.[1] !== void 0 && (match[1] === "root" || DRIVE_FILE_ID.test(match[1])) ? match[1] : null;
}
__name(driveFileId, "driveFileId");
function hasForbiddenControlHeader(request) {
  return request.headers.has("upgrade") || request.headers.has("x-http-method-override") || request.headers.has("x-method-override");
}
__name(hasForbiddenControlHeader, "hasForbiddenControlHeader");
function classifyGoogleEgressRequest(kind, request) {
  if (hasForbiddenControlHeader(request)) {
    return null;
  }
  const url = new URL(request.url);
  if (kind === "oauth") {
    return hasFixedHttpsOrigin(url, GOOGLE_OAUTH_HOST) && request.method === "POST" && request.body !== null && url.pathname === "/token" && url.search === "" && request.headers.get("content-type")?.toLowerCase().startsWith("application/x-www-form-urlencoded") === true ? "oauth_token" : null;
  }
  if (!hasFixedHttpsOrigin(url, GOOGLE_DRIVE_HOST)) {
    return null;
  }
  if (request.method === "PATCH" || request.method === "DELETE") {
    return null;
  }
  if (request.method === "GET" && url.pathname === "/drive/v3/about") {
    return url.searchParams.size === 3 && hasExactQueryValue(url, "fields", "storageQuota") && hasGoogleApiEnvelope(url, JSON_ALT) ? "drive_read" : null;
  }
  if (request.method === "GET" && url.pathname === "/drive/v3/files") {
    return hasOnlyQueryKeys(url, FILE_LIST_QUERY_KEYS) && hasGoogleApiEnvelope(url, JSON_ALT) && hasSafeFileListQueryValues(url) ? "drive_read" : null;
  }
  const fileId = driveFileId(url.pathname);
  if (request.method === "GET" && fileId === "root") {
    return url.searchParams.size === 4 && hasExactQueryValue(url, "fields", "id") && hasExactQueryValue(url, "supportsAllDrives", "true") && hasGoogleApiEnvelope(url, JSON_ALT) ? "drive_read" : null;
  }
  if (request.method === "GET" && fileId !== null) {
    return hasOnlyQueryKeys(url, FILE_READ_QUERY_KEYS) && hasGoogleFileReadEnvelope(url) && hasSafeFileReadQueryValues(url) ? "drive_read" : null;
  }
  if (request.method === "POST" && url.pathname === "/drive/v3/files") {
    return request.body !== null && hasOnlyQueryKeys(url, FILE_CREATE_QUERY_KEYS) && hasGoogleApiEnvelope(url, JSON_ALT) && hasSafeFileCreateQueryValues(url) ? "drive_create_metadata" : null;
  }
  if (request.method === "POST" && url.pathname === "/upload/drive/v3/files" && request.body !== null && hasOnlyQueryKeys(url, FILE_CREATE_QUERY_KEYS) && hasSafeFileCreateQueryValues(url)) {
    const uploadType = url.searchParams.get("uploadType");
    if (uploadType === "multipart" && hasGoogleApiEnvelope(url, JSON_ALT)) {
      return "drive_create_multipart";
    }
    if (uploadType === "resumable" && hasRcloneResumableStartQuery(url)) {
      return "drive_start_resumable";
    }
    return null;
  }
  if (request.method === "POST" && isResumableSessionUrl(url) && hasValidResumableContentRange(request)) {
    return "drive_resumable_chunk";
  }
  return null;
}
__name(classifyGoogleEgressRequest, "classifyGoogleEgressRequest");
function containsForbiddenMetadataKey(value) {
  if (Array.isArray(value)) {
    return value.some(containsForbiddenMetadataKey);
  }
  if (typeof value !== "object" || value === null) {
    return false;
  }
  return Object.entries(value).some(
    ([key, nested]) => FORBIDDEN_METADATA_KEYS.has(key.toLowerCase()) || containsForbiddenMetadataKey(nested)
  );
}
__name(containsForbiddenMetadataKey, "containsForbiddenMetadataKey");
function hasSafeMetadataObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value) && !containsForbiddenMetadataKey(value);
}
__name(hasSafeMetadataObject, "hasSafeMetadataObject");
function multipartBoundary(contentType) {
  const match = /(?:^|;)\s*boundary=(?:"([!#$%&'*+.^_`|~0-9A-Za-z-]{1,70})"|([!#$%&'*+.^_`|~0-9A-Za-z-]{1,70}))(?:;|$)/iu.exec(
    contentType
  );
  return match?.[1] ?? match?.[2] ?? null;
}
__name(multipartBoundary, "multipartBoundary");
function indexOfBytes(haystack, needle, start, endExclusive) {
  const lastStart = Math.min(
    haystack.byteLength - needle.byteLength,
    endExclusive - needle.byteLength
  );
  for (let offset = start; offset <= lastStart; offset += 1) {
    let matched = true;
    for (let index = 0; index < needle.byteLength; index += 1) {
      if (haystack[offset + index] !== needle[index]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      return offset;
    }
  }
  return -1;
}
__name(indexOfBytes, "indexOfBytes");
function startsWithBytes(value, prefix) {
  if (value.byteLength < prefix.byteLength) {
    return false;
  }
  return prefix.every((byte, index) => value[index] === byte);
}
__name(startsWithBytes, "startsWithBytes");
function inspectMultipartPrefix(bytes, contentType) {
  const boundary = multipartBoundary(contentType);
  if (boundary === null) {
    return { state: "invalid" };
  }
  const encoder = new TextEncoder();
  const prefix = encoder.encode(`--${boundary}\r
`);
  if (bytes.byteLength < prefix.byteLength) {
    return prefix.slice(0, bytes.byteLength).every((byte, index) => bytes[index] === byte) ? { state: "need_more" } : { state: "invalid" };
  }
  if (!startsWithBytes(bytes, prefix)) {
    return { state: "invalid" };
  }
  const headersTerminator = encoder.encode("\r\n\r\n");
  const firstHeadersLimit = prefix.byteLength + 8 * 1024 + headersTerminator.byteLength;
  const headersEnd = indexOfBytes(
    bytes,
    headersTerminator,
    prefix.byteLength,
    firstHeadersLimit
  );
  if (headersEnd < 0) {
    return bytes.byteLength < firstHeadersLimit ? { state: "need_more" } : { state: "invalid" };
  }
  const partHeaders = new TextDecoder("latin1").decode(
    bytes.slice(prefix.byteLength, headersEnd)
  );
  if (!/(?:^|\r\n)content-type:\s*application\/json(?:\s*;\s*charset=utf-8)?(?:\r\n|$)/iu.test(
    partHeaders
  )) {
    return { state: "invalid" };
  }
  const metadataStart = headersEnd + headersTerminator.byteLength;
  const nextPart = encoder.encode(`\r
--${boundary}\r
`);
  const metadataLimit = metadataStart + MAX_GOOGLE_METADATA_BODY_BYTES + nextPart.byteLength;
  const metadataEnd = indexOfBytes(
    bytes,
    nextPart,
    metadataStart,
    metadataLimit
  );
  if (metadataEnd < metadataStart) {
    return bytes.byteLength < metadataLimit ? { state: "need_more" } : { state: "invalid" };
  }
  let metadata;
  try {
    metadata = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(
        bytes.slice(metadataStart, metadataEnd)
      )
    );
  } catch {
    return { state: "invalid" };
  }
  if (!hasSafeMetadataObject(metadata)) {
    return { state: "invalid" };
  }
  const secondHeadersStart = metadataEnd + nextPart.byteLength;
  const secondHeadersLimit = secondHeadersStart + 8 * 1024 + headersTerminator.byteLength;
  const secondHeadersEnd = indexOfBytes(
    bytes,
    headersTerminator,
    secondHeadersStart,
    secondHeadersLimit
  );
  if (secondHeadersEnd < 0) {
    return bytes.byteLength < secondHeadersLimit ? { state: "need_more" } : { state: "invalid" };
  }
  const secondHeaders = new TextDecoder("latin1").decode(
    bytes.slice(secondHeadersStart, secondHeadersEnd)
  );
  if (!/(?:^|\r\n)content-type:\s*application\/octet-stream(?:\r\n|$)/iu.test(
    secondHeaders
  )) {
    return { state: "invalid" };
  }
  return {
    state: "safe",
    payloadStart: secondHeadersEnd + headersTerminator.byteLength,
    boundaryDelimiter: encoder.encode(`\r
--${boundary}`),
    closingBoundary: encoder.encode(`\r
--${boundary}--`)
  };
}
__name(inspectMultipartPrefix, "inspectMultipartPrefix");
async function readBodyWithinLimit(request, limit) {
  const body = request.body;
  if (body === null) {
    return null;
  }
  const reader = body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) {
        break;
      }
      if (result.value.byteLength > limit - total) {
        await reader.cancel().catch(() => void 0);
        return null;
      }
      chunks.push(result.value);
      total += result.value.byteLength;
    }
  } catch {
    return null;
  }
  if (total === 0) {
    return null;
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
__name(readBodyWithinLimit, "readBodyWithinLimit");
function concatBytes(left, right) {
  const combined = new Uint8Array(left.byteLength + right.byteLength);
  combined.set(left, 0);
  combined.set(right, left.byteLength);
  return combined;
}
__name(concatBytes, "concatBytes");
function endsWithBytes(value, suffix) {
  if (value.byteLength < suffix.byteLength) {
    return false;
  }
  const offset = value.byteLength - suffix.byteLength;
  return suffix.every((byte, index) => value[offset + index] === byte);
}
__name(endsWithBytes, "endsWithBytes");
function preparedRequest(request) {
  return {
    request,
    cancel: /* @__PURE__ */ __name(async (reason) => {
      await request.body?.cancel(reason);
    }, "cancel")
  };
}
__name(preparedRequest, "preparedRequest");
async function prepareBufferedMultipartCreateRequest(request, contentType, declaredLength) {
  const bytes = await readBodyWithinLimit(
    request,
    MAX_GOOGLE_MULTIPART_BODY_BYTES
  );
  if (bytes === null || declaredLength !== null && declaredLength !== bytes.byteLength) {
    return null;
  }
  const inspection = inspectMultipartPrefix(bytes, contentType);
  if (inspection.state !== "safe") {
    return null;
  }
  const finalCrlf = new TextEncoder().encode("\r\n");
  const closingBoundaryWithCrlf = concatBytes(
    inspection.closingBoundary,
    finalCrlf
  );
  const closingBoundary = endsWithBytes(bytes, closingBoundaryWithCrlf) ? closingBoundaryWithCrlf : inspection.closingBoundary;
  if (!endsWithBytes(bytes, closingBoundary)) {
    return null;
  }
  const closingStart = bytes.byteLength - closingBoundary.byteLength;
  if (closingStart < inspection.payloadStart) {
    return null;
  }
  const earlierBoundary = indexOfBytes(
    bytes,
    inspection.boundaryDelimiter,
    inspection.payloadStart,
    closingStart + inspection.boundaryDelimiter.byteLength - 1
  );
  if (earlierBoundary >= 0) {
    return null;
  }
  return preparedRequest(requestWithBufferedBody(request, bytes));
}
__name(prepareBufferedMultipartCreateRequest, "prepareBufferedMultipartCreateRequest");
function requestWithBufferedBody(request, body) {
  return new Request(request.url, {
    method: request.method,
    headers: request.headers,
    body: body.buffer
  });
}
__name(requestWithBufferedBody, "requestWithBufferedBody");
async function validatedGoogleRequest(request, operation) {
  if (operation !== "drive_create_metadata" && operation !== "drive_create_multipart" && operation !== "drive_start_resumable") {
    return preparedRequest(request);
  }
  const bodyLimit = operation === "drive_create_multipart" ? MAX_GOOGLE_MULTIPART_BODY_BYTES : MAX_GOOGLE_METADATA_BODY_BYTES;
  const contentLengthHeader = request.headers.get("content-length");
  let declaredLength = null;
  if (contentLengthHeader !== null) {
    declaredLength = Number(contentLengthHeader);
    if (!Number.isSafeInteger(declaredLength) || declaredLength < 1 || declaredLength > bodyLimit) {
      await request.body?.cancel().catch(() => void 0);
      return null;
    }
  }
  const contentType = request.headers.get("content-type") ?? "";
  if (operation === "drive_create_multipart" ? !contentType.toLowerCase().startsWith("multipart/related;") : !contentType.toLowerCase().startsWith("application/json")) {
    await request.body?.cancel().catch(() => void 0);
    return null;
  }
  if (operation === "drive_create_multipart") {
    return prepareBufferedMultipartCreateRequest(
      request,
      contentType,
      declaredLength
    );
  }
  try {
    const bytes = await readBodyWithinLimit(request, bodyLimit);
    if (bytes === null || declaredLength !== null && declaredLength !== bytes.byteLength) {
      return null;
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    return hasSafeMetadataObject(parsed) ? preparedRequest(requestWithBufferedBody(request, bytes)) : null;
  } catch {
    return null;
  }
}
__name(validatedGoogleRequest, "validatedGoogleRequest");
async function sha256Hex(value) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value)
  );
  return Array.from(
    new Uint8Array(digest),
    (byte) => byte.toString(16).padStart(2, "0")
  ).join("");
}
__name(sha256Hex, "sha256Hex");
function fixedResponse(status) {
  return new Response("Egress unavailable", {
    status,
    headers: {
      "cache-control": "no-store",
      "content-type": "text/plain; charset=utf-8"
    }
  });
}
__name(fixedResponse, "fixedResponse");
function isRepositoryContainerSource(env, context) {
  return context.className === "RepositoryContainer" && context.containerId === env.REPOSITORY_CONTAINER.idFromName(REPOSITORY_SINGLETON_NAME).toString();
}
__name(isRepositoryContainerSource, "isRepositoryContainerSource");
function isRepositoryMutation(operation) {
  return operation === "drive_create_metadata" || operation === "drive_create_multipart" || operation === "drive_start_resumable" || operation === "drive_resumable_chunk";
}
__name(isRepositoryMutation, "isRepositoryMutation");
async function responseWithDeferredGoogleLeaseRelease(response, release, recordLifecycle) {
  if (response.body === null) {
    await recordLifecycle("response_completed");
    await release();
    return response;
  }
  const reader = response.body.getReader();
  let releasePromise = null;
  let downstreamCanceled = false;
  const releaseOnce = /* @__PURE__ */ __name(async () => {
    releasePromise ??= release();
    await releasePromise;
  }, "releaseOnce");
  const body = new ReadableStream({
    async pull(controller) {
      let result;
      try {
        result = await reader.read();
      } catch (error) {
        await recordLifecycle("response_body_failed");
        if (!downstreamCanceled) {
          await releaseOnce();
        }
        controller.error(error);
        return;
      }
      if (result.done) {
        await recordLifecycle("response_completed");
        if (!downstreamCanceled) {
          await releaseOnce();
        }
        controller.close();
      } else {
        controller.enqueue(result.value);
      }
    },
    async cancel(reason) {
      downstreamCanceled = true;
      await recordLifecycle("response_canceled");
      await reader.cancel(reason);
      await releaseOnce();
    }
  });
  const headers = new Headers(response.headers);
  headers.delete("content-encoding");
  headers.delete("content-length");
  headers.delete("transfer-encoding");
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}
__name(responseWithDeferredGoogleLeaseRelease, "responseWithDeferredGoogleLeaseRelease");
function googleEgressHandler(kind) {
  return async (request, env, context) => {
    if (!isRepositoryContainerSource(env, context)) {
      return fixedResponse(403);
    }
    const record = /* @__PURE__ */ __name(async (operation2, stage, httpStatus = 0) => {
      await recordRepositoryDiagnostic(env.DB, {
        repositoryContainerId: context.containerId,
        operation: operation2,
        stage,
        httpStatus,
        occurredAt: Date.now()
      }).catch(() => false);
    }, "record");
    const operation = classifyGoogleEgressRequest(kind, request);
    if (operation === null) {
      await record("unclassified", "request_rejected");
      return fixedResponse(403);
    }
    const prepared = await validatedGoogleRequest(request, operation);
    if (prepared === null) {
      await record(operation, "body_rejected");
      return fixedResponse(403);
    }
    const lease = await beginActiveRepositoryLeaseUse(
      env.DB,
      context.containerId,
      Date.now()
    ).catch(() => null);
    if (lease === null) {
      await record(operation, "lease_rejected");
      await prepared.cancel().catch(() => void 0);
      return fixedResponse(403);
    }
    const mutating = isRepositoryMutation(operation);
    let releasePromise = null;
    const release = /* @__PURE__ */ __name(() => {
      releasePromise ??= endRepositoryLeaseUse(
        env.DB,
        lease.leaseId,
        Date.now()
      ).then(() => void 0).catch(() => void 0);
      return releasePromise;
    }, "release");
    let sessionHash = null;
    let fetchStarted = false;
    let upstreamResponse = null;
    try {
      if (operation === "drive_resumable_chunk") {
        sessionHash = await sha256Hex(
          canonicalResumableSessionUrl(new URL(request.url))
        );
        if (!await isUploadSessionActive(env.DB, lease.leaseId, sessionHash)) {
          await record(operation, "session_rejected");
          await prepared.cancel().catch(() => void 0);
          await release();
          return fixedResponse(403);
        }
      }
      await record(operation, "fetch_started");
      fetchStarted = true;
      upstreamResponse = await fetch(prepared.request, { redirect: "manual" });
      await record(operation, "response_received", upstreamResponse.status);
      let outcomeKnown = !mutating;
      if (operation === "drive_create_metadata" || operation === "drive_create_multipart") {
        outcomeKnown = upstreamResponse.ok;
      } else if (operation === "drive_start_resumable" && upstreamResponse.ok) {
        const location = upstreamResponse.headers.get("location");
        if (location === null) {
          throw new Error("missing resumable upload location");
        }
        const normalizedLocation = normalizedGoogleResumableSessionUrl(location);
        if (normalizedLocation === null) {
          throw new Error("invalid resumable upload location");
        }
        const recorded = await recordUploadSession(env.DB, {
          leaseId: lease.leaseId,
          sessionHash: await sha256Hex(normalizedLocation),
          occurredAt: Date.now()
        });
        if (!recorded) {
          throw new Error("resumable upload session was not recorded");
        }
        const normalizedHeaders = new Headers(upstreamResponse.headers);
        normalizedHeaders.set("location", normalizedLocation);
        upstreamResponse = new Response(upstreamResponse.body, {
          status: upstreamResponse.status,
          statusText: upstreamResponse.statusText,
          headers: normalizedHeaders
        });
        outcomeKnown = true;
      } else if (operation === "drive_resumable_chunk" && sessionHash !== null) {
        if (upstreamResponse.ok) {
          outcomeKnown = await finishUploadSession(env.DB, {
            leaseId: lease.leaseId,
            sessionHash,
            state: "completed",
            occurredAt: Date.now()
          });
        } else if (upstreamResponse.status === 404 || upstreamResponse.status === 410) {
          outcomeKnown = await finishUploadSession(env.DB, {
            leaseId: lease.leaseId,
            sessionHash,
            state: "expired",
            occurredAt: Date.now()
          });
        } else if (upstreamResponse.status === 308) {
          outcomeKnown = true;
        }
      }
      if (!outcomeKnown) {
        await record(operation, "outcome_unknown", upstreamResponse.status);
        await upstreamResponse.body?.cancel().catch(() => void 0);
        await release();
        return fixedResponse(502);
      }
      return await responseWithDeferredGoogleLeaseRelease(
        upstreamResponse,
        release,
        (stage) => record(operation, stage, upstreamResponse?.status ?? 0)
      );
    } catch {
      await record(
        operation,
        upstreamResponse === null ? "fetch_failed" : "response_processing_failed",
        upstreamResponse?.status ?? 0
      );
      await prepared.cancel().catch(() => void 0);
      let responseStopped = upstreamResponse?.body === null;
      if (upstreamResponse !== null && upstreamResponse.body !== null) {
        try {
          await upstreamResponse.body.cancel();
          responseStopped = true;
        } catch {
          responseStopped = false;
        }
      }
      if (!fetchStarted || upstreamResponse === null || responseStopped) {
        await release();
      }
      return fixedResponse(502);
    }
  };
}
__name(googleEgressHandler, "googleEgressHandler");
var handleGoogleOAuthEgress = googleEgressHandler("oauth");
var handleGoogleDriveEgress = googleEgressHandler("drive");

// src/repository-container.ts
var RepositoryContainer = class extends Container {
  static {
    __name(this, "RepositoryContainer");
  }
  defaultPort = 8080;
  sleepAfter = "1h";
  entrypoint = [
    "/usr/bin/tini",
    "-g",
    "--",
    "/app/run-repository.sh"
  ];
  envVars = buildRepositoryContainerEnvironment(this.env);
  enableInternet = false;
  interceptHttps = true;
  allowedHosts = [GOOGLE_OAUTH_HOST, GOOGLE_DRIVE_HOST];
  pingEndpoint = "/__health";
  onError(_error) {
    throw new Error("REPOSITORY_CONTAINER_ERROR");
  }
};
RepositoryContainer.outboundByHost = {
  [GOOGLE_OAUTH_HOST]: handleGoogleOAuthEgress,
  [GOOGLE_DRIVE_HOST]: handleGoogleDriveEgress
};

// src/restore-container.ts
import bootstrapScript from "./6d569eaf864deb83a1f085e4675a68e3141b1c1b-bootstrap-restore.sh";
import restoreAgentScript from "./685574f32a3e2ae9e69cc85c6d0f54dc1d984e18-restore-agent.sh";

// src/restore-database.ts
async function markRestoreBootstrapStarted(database, jobId, now) {
  const result = await database.prepare(
    `UPDATE restore_jobs
     SET status = 'restoring',
         phase = 'connecting_ssh',
         revision = revision + 1,
         started_at = COALESCE(started_at, ?1),
         last_heartbeat_at = ?1
     WHERE id = ?2
       AND status = 'starting'`
  ).bind(now, jobId).run();
  return result.success;
}
__name(markRestoreBootstrapStarted, "markRestoreBootstrapStarted");
async function markRestoreAgentInstalled(database, jobId, now) {
  const result = await database.prepare(
    `UPDATE restore_jobs
     SET status = 'restoring',
         phase = CASE
           WHEN phase IN ('accepted', 'connecting_ssh', 'installing_agent') THEN 'installing_agent'
           ELSE phase
         END,
         revision = revision + 1,
         last_heartbeat_at = ?1
     WHERE id = ?2
       AND status IN ('starting', 'restoring')`
  ).bind(now, jobId).run();
  return result.success;
}
__name(markRestoreAgentInstalled, "markRestoreAgentInstalled");
async function markRestoreBootstrapFailed(database, input) {
  const result = await database.prepare(
    `UPDATE restore_jobs
     SET status = 'failed',
         phase = ?1,
         revision = revision + 1,
         completed_at = ?2,
         last_heartbeat_at = ?2,
         active_slot = NULL,
         safe_error_code = ?3
     WHERE id = ?4
       AND status IN ('starting', 'restoring')`
  ).bind(input.phase, input.now, input.safeErrorCode, input.jobId).run();
  return result.success;
}
__name(markRestoreBootstrapFailed, "markRestoreBootstrapFailed");

// src/restore-protocol.ts
var RESTORE_SINGLETON_NAME = "rcss-restore-bootstrap-singleton";
var RESTORE_AGENT_VERSION = "20260826-v1";
function isPlainRecord2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
__name(isPlainRecord2, "isPlainRecord");
function hasExactKeys2(value, keys) {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}
__name(hasExactKeys2, "hasExactKeys");
function isRepositoryRunId(value) {
  return typeof value === "string" && /^[A-Za-z0-9._-]{1,128}$/u.test(value);
}
__name(isRepositoryRunId, "isRepositoryRunId");
function parseStartRestoreInput(value) {
  if (!isPlainRecord2(value) || !hasExactKeys2(value, [
    "jobId",
    "repositoryRunId",
    "targetHost",
    "targetPort",
    "targetUsername",
    "targetPassword",
    "callbackToken"
  ]) || !isUuid(value.jobId) || !isRepositoryRunId(value.repositoryRunId) || typeof value.targetHost !== "string" || !/^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/u.test(value.targetHost) || !Number.isSafeInteger(value.targetPort) || value.targetPort < 1 || value.targetPort > 65535 || typeof value.targetUsername !== "string" || !/^[a-z_][a-z0-9_-]{0,31}$/u.test(value.targetUsername) || typeof value.targetPassword !== "string" || value.targetPassword.length < 1 || new TextEncoder().encode(value.targetPassword).byteLength > 512 || value.targetPassword.includes("\0") || /[\r\n]/u.test(value.targetPassword) || typeof value.callbackToken !== "string" || !/^[A-Za-z0-9_-]{43}$/u.test(value.callbackToken)) {
    return null;
  }
  return {
    jobId: value.jobId,
    repositoryRunId: value.repositoryRunId,
    targetHost: value.targetHost,
    targetPort: value.targetPort,
    targetUsername: value.targetUsername,
    targetPassword: value.targetPassword,
    callbackToken: value.callbackToken
  };
}
__name(parseStartRestoreInput, "parseStartRestoreInput");
function restoreErrorForBootstrapExit(exitCode) {
  if (exitCode === 80) return "RESTORE_CONNECT_TIMEOUT";
  if (exitCode === 82) return "RESTORE_AUTH_REJECTED";
  if (exitCode === 83) return "RESTORE_SUDO_REQUIRED";
  if (exitCode === 84) return "RESTORE_TARGET_NOT_CLEAN";
  if (exitCode === 85) return "RESTORE_AGENT_INSTALL_FAILED";
  return "RESTORE_INTERNAL";
}
__name(restoreErrorForBootstrapExit, "restoreErrorForBootstrapExit");

// src/restore-container.ts
var ACTIVE_RESTORE_KEY = "active-restore-job";
var RestoreBootstrapContainer = class extends Container {
  static {
    __name(this, "RestoreBootstrapContainer");
  }
  sleepAfter = "10m";
  enableInternet = true;
  async launch(input) {
    const activeJobId = await this.ctx.storage.get(ACTIVE_RESTORE_KEY);
    const state = await this.getState();
    if (activeJobId !== void 0 && activeJobId !== input.jobId && (state.status === "running" || state.status === "healthy")) {
      throw new Error("RESTORE_RUNNER_BUSY");
    }
    await this.ctx.storage.put(ACTIVE_RESTORE_KEY, input.jobId);
    await this.start({
      entrypoint: [
        "/bin/bash",
        "-c",
        [
          "set -euo pipefail",
          'target="/work/bootstrap-restore-current.sh"',
          'printf "%s" "$RCSS_BOOTSTRAP_SCRIPT" > "$target"',
          'chmod 0700 "$target"',
          'exec /usr/bin/tini -g -- "$target"'
        ].join("\n")
      ],
      enableInternet: true,
      envVars: {
        RESTORE_JOB_ID: input.jobId,
        REPOSITORY_RUN_ID: input.repositoryRunId,
        TARGET_HOST: input.targetHost,
        TARGET_PORT: String(input.targetPort),
        TARGET_USERNAME: input.targetUsername,
        TARGET_PASSWORD: input.targetPassword,
        RESTORE_CALLBACK_URL: "https://backuplook.example.com/api/restores/status",
        RESTORE_CALLBACK_TOKEN: input.callbackToken,
        RCLONE_CONFIG_ENCRYPTED: this.env.RCSS_RCLONE_CONFIG_ENCRYPTED,
        RCLONE_CONFIG_PASSWORD: this.env.RCSS_RCLONE_CONFIG_PASSWORD,
        RESTIC_REPOSITORY_PASSWORD: this.env.RCSS_RESTIC_REPOSITORY_PASSWORD,
        RCSS_BOOTSTRAP_SCRIPT: bootstrapScript,
        RCSS_RESTORE_AGENT_SCRIPT: restoreAgentScript
      },
      labels: {
        workload: "rcss-restore-bootstrap",
        job_id: input.jobId,
        agent_version: RESTORE_AGENT_VERSION
      }
    });
  }
  async onStart() {
    const jobId = await this.ctx.storage.get(ACTIVE_RESTORE_KEY);
    if (jobId === void 0) {
      throw new Error("RESTORE_STATE_MISSING");
    }
    await markRestoreBootstrapStarted(this.env.DB, jobId, Date.now());
  }
  async onStop({ exitCode }) {
    const jobId = await this.ctx.storage.get(ACTIVE_RESTORE_KEY);
    if (jobId === void 0) {
      return;
    }
    if (exitCode === 0) {
      await markRestoreAgentInstalled(this.env.DB, jobId, Date.now());
    } else {
      await markRestoreBootstrapFailed(this.env.DB, {
        jobId,
        phase: exitCode === 80 ? "connecting_ssh" : "installing_agent",
        safeErrorCode: restoreErrorForBootstrapExit(exitCode),
        now: Date.now()
      });
    }
    await this.ctx.storage.delete(ACTIVE_RESTORE_KEY);
  }
  async onError(_error) {
    const jobId = await this.ctx.storage.get(ACTIVE_RESTORE_KEY);
    if (jobId !== void 0) {
      await markRestoreBootstrapFailed(this.env.DB, {
        jobId,
        phase: "installing_agent",
        safeErrorCode: "RESTORE_INTERNAL",
        now: Date.now()
      }).catch(() => false);
      await this.ctx.storage.delete(ACTIVE_RESTORE_KEY);
    }
    throw new Error("RESTORE_CONTAINER_ERROR");
  }
};

// src/ssh-relay.ts
import { connect } from "cloudflare:sockets";

// src/status-handler.ts
function jsonResponse(status, body) {
  return Response.json(body, {
    status,
    headers: {
      "cache-control": "no-store"
    }
  });
}
__name(jsonResponse, "jsonResponse");
function responseForApplyResult(result) {
  switch (result) {
    case "applied":
      return jsonResponse(200, { ok: true });
    case "not_found":
      return jsonResponse(404, { ok: false, code: "JOB_NOT_FOUND" });
    case "conflict":
      return jsonResponse(409, { ok: false, code: "STATE_CONFLICT" });
  }
}
__name(responseForApplyResult, "responseForApplyResult");
async function readLimitedJson(request) {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null && Number.parseInt(declaredLength, 10) > MAX_STATUS_BODY_BYTES) {
    return null;
  }
  if (request.body === null) {
    return null;
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let text = "";
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) {
      break;
    }
    totalBytes += chunk.value.byteLength;
    if (totalBytes > MAX_STATUS_BODY_BYTES) {
      await reader.cancel().catch(() => void 0);
      return null;
    }
    text += decoder.decode(chunk.value, { stream: true });
  }
  text += decoder.decode();
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
__name(readLimitedJson, "readLimitedJson");
function authenticatedContainerStub(env, containerId) {
  const expectedId = env.BACKUP_CONTAINER.idFromName(
    RUNNER_SINGLETON_NAME
  ).toString();
  if (containerId !== expectedId) {
    return null;
  }
  try {
    return env.BACKUP_CONTAINER.get(
      env.BACKUP_CONTAINER.idFromString(containerId)
    );
  } catch {
    return null;
  }
}
__name(authenticatedContainerStub, "authenticatedContainerStub");
async function authenticateActiveContainer(env, containerId, jobId) {
  const stub = authenticatedContainerStub(env, containerId);
  if (stub === null) {
    return false;
  }
  try {
    return await stub.recordActivity(jobId);
  } catch {
    return false;
  }
}
__name(authenticateActiveContainer, "authenticateActiveContainer");
var handleStatusInternal = /* @__PURE__ */ __name(async (request, env, context) => {
  if (request.method !== "POST") {
    return jsonResponse(405, { ok: false, code: "METHOD_NOT_ALLOWED" });
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return jsonResponse(415, { ok: false, code: "CONTENT_TYPE_REQUIRED" });
  }
  const body = await readLimitedJson(request);
  if (body === null) {
    return jsonResponse(400, { ok: false, code: "INVALID_BODY" });
  }
  const pathname = new URL(request.url).pathname;
  if (pathname === "/v1/events") {
    const event = parseStatusEvent(body);
    if (event === null) {
      return jsonResponse(400, { ok: false, code: "INVALID_EVENT" });
    }
    if (!await authenticateActiveContainer(
      env,
      context.containerId,
      event.jobId
    )) {
      return jsonResponse(403, { ok: false, code: "CONTAINER_REJECTED" });
    }
    try {
      return responseForApplyResult(
        await applyStatusEvent(env.DB, event, Date.now())
      );
    } catch {
      return jsonResponse(503, { ok: false, code: "STATUS_UNAVAILABLE" });
    }
  }
  if (pathname === "/v1/space") {
    const observation = parseSpaceObservation(body);
    if (observation === null) {
      return jsonResponse(400, { ok: false, code: "INVALID_SPACE" });
    }
    if (!await authenticateActiveContainer(
      env,
      context.containerId,
      observation.jobId
    )) {
      return jsonResponse(403, { ok: false, code: "CONTAINER_REJECTED" });
    }
    try {
      return responseForApplyResult(
        await recordSpaceObservation(env.DB, observation, Date.now())
      );
    } catch {
      return jsonResponse(503, { ok: false, code: "STATUS_UNAVAILABLE" });
    }
  }
  return jsonResponse(404, { ok: false, code: "NOT_FOUND" });
}, "handleStatusInternal");

// src/ssh-relay-request.ts
function parseSshRelayRequest(request) {
  if (request.method !== "GET" || request.body !== null || request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return null;
  }
  const url = new URL(request.url);
  if (url.protocol !== "http:" || url.hostname !== SSH_RELAY_INTERNAL_HOST || url.port !== "" || url.username !== "" || url.password !== "" || url.pathname !== SSH_RELAY_PATH || url.search !== "" || url.hash !== "") {
    return null;
  }
  const jobId = request.headers.get(SSH_RELAY_JOB_HEADER);
  return jobId !== null && isUuid(jobId) ? { jobId } : null;
}
__name(parseSshRelayRequest, "parseSshRelayRequest");

// src/ssh-relay.ts
var FIXED_SSH_PORT = 22888;
var MAX_RELAY_FRAME_BYTES = 64 * 1024;
var MAX_PENDING_TCP_WRITE_BYTES = 1024 * 1024;
var MAX_PENDING_TCP_WRITE_FRAMES = 64;
var TCP_OPEN_TIMEOUT_MS = 2e4;
var TCP_CLOSE_DRAIN_TIMEOUT_MS = 5e3;
function fixedResponse2(status) {
  return new Response("Relay unavailable", {
    status,
    headers: {
      "cache-control": "no-store",
      "content-type": "text/plain; charset=utf-8"
    }
  });
}
__name(fixedResponse2, "fixedResponse");
function messageBytes(value) {
  if (value instanceof ArrayBuffer) {
    return new Uint8Array(value);
  }
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  return null;
}
__name(messageBytes, "messageBytes");
function closeWebSocket(socket, code) {
  if (socket.readyState !== WebSocket.CLOSED) {
    try {
      socket.close(code, "relay-closed");
    } catch {
    }
  }
}
__name(closeWebSocket, "closeWebSocket");
function reciprocalCloseCode(code) {
  return code === 1e3 || code >= 3e3 && code <= 4999 ? code : 1e3;
}
__name(reciprocalCloseCode, "reciprocalCloseCode");
async function settlesSuccessfullyWithin(promise, timeoutMs) {
  let timeoutId;
  const timeout = new Promise((resolve) => {
    timeoutId = setTimeout(() => resolve(false), timeoutMs);
  });
  const settled = promise.then(
    () => true,
    () => false
  );
  const succeeded = await Promise.race([settled, timeout]);
  if (timeoutId !== void 0) {
    clearTimeout(timeoutId);
  }
  return succeeded;
}
__name(settlesSuccessfullyWithin, "settlesSuccessfullyWithin");
async function handleSshRelay(runtime, request, env, context) {
  const parsed = parseSshRelayRequest(request);
  if (parsed === null) {
    return fixedResponse2(400);
  }
  const containerStub = runtime.authenticateContainer(
    env,
    context.containerId
  );
  if (containerStub === null) {
    return fixedResponse2(403);
  }
  const relayLeaseId = runtime.randomUuid();
  if (!await containerStub.claimRelay(parsed.jobId, relayLeaseId).catch(() => false)) {
    return fixedResponse2(409);
  }
  let relayLeaseReleased = false;
  const releaseRelayLease = /* @__PURE__ */ __name(async () => {
    if (relayLeaseReleased) {
      return;
    }
    relayLeaseReleased = await containerStub.releaseRelay(parsed.jobId, relayLeaseId).catch(() => false);
  }, "releaseRelayLease");
  let tcpSocket;
  try {
    const candidate = runtime.connectTcp(env);
    if (!await settlesSuccessfullyWithin(
      candidate.opened,
      runtime.tcpOpenTimeoutMs
    )) {
      await candidate.close().catch(() => void 0);
      await releaseRelayLease();
      return fixedResponse2(502);
    }
    tcpSocket = candidate;
  } catch {
    await releaseRelayLease();
    return fixedResponse2(502);
  }
  let client;
  let server;
  let tcpWriter;
  let upgradeResponse;
  try {
    ({ 0: client, 1: server } = runtime.createWebSocketPair());
    server.binaryType = "arraybuffer";
    server.accept({ allowHalfOpen: true });
    tcpWriter = tcpSocket.writable.getWriter();
    upgradeResponse = new Response(null, {
      status: 101,
      webSocket: client,
      headers: {
        "cache-control": "no-store"
      }
    });
  } catch {
    await tcpSocket.close().catch(() => void 0);
    await releaseRelayLease();
    return fixedResponse2(502);
  }
  let websocketClosed = false;
  let pendingTcpWriteBytes = 0;
  let pendingTcpWriteFrames = 0;
  let writeChain = Promise.resolve();
  let tcpClosePromise = null;
  const closeTcpAndRelease = /* @__PURE__ */ __name(() => {
    tcpClosePromise ??= (async () => {
      await settlesSuccessfullyWithin(
        Promise.resolve().then(() => tcpSocket.close()),
        runtime.tcpCloseDrainTimeoutMs
      );
      await releaseRelayLease();
    })();
    return tcpClosePromise;
  }, "closeTcpAndRelease");
  const closeRelay = /* @__PURE__ */ __name((code) => {
    if (websocketClosed) {
      return;
    }
    websocketClosed = true;
    closeWebSocket(server, code);
    void tcpWriter.abort().catch(() => void 0);
    void closeTcpAndRelease();
  }, "closeRelay");
  server.addEventListener("message", (event) => {
    if (websocketClosed) {
      return;
    }
    const bytes = messageBytes(event.data);
    if (bytes === null || bytes.byteLength > MAX_RELAY_FRAME_BYTES) {
      closeRelay(bytes === null ? 1003 : 1009);
      return;
    }
    if (bytes.byteLength === 0) {
      return;
    }
    const copy = bytes.slice();
    const exceedsPendingByteLimit = pendingTcpWriteBytes + copy.byteLength > MAX_PENDING_TCP_WRITE_BYTES;
    if (exceedsPendingByteLimit || pendingTcpWriteFrames >= MAX_PENDING_TCP_WRITE_FRAMES) {
      closeRelay(1009);
      return;
    }
    pendingTcpWriteBytes += copy.byteLength;
    pendingTcpWriteFrames += 1;
    writeChain = writeChain.then(() => tcpWriter.write(copy)).catch(() => {
      closeRelay(1011);
    }).finally(() => {
      pendingTcpWriteBytes -= copy.byteLength;
      pendingTcpWriteFrames -= 1;
    });
  });
  server.addEventListener("close", (event) => {
    if (websocketClosed) {
      return;
    }
    websocketClosed = true;
    const closeCode = reciprocalCloseCode(event.code);
    void (async () => {
      const drained = await settlesSuccessfullyWithin(
        writeChain.then(() => tcpWriter.close()),
        runtime.tcpCloseDrainTimeoutMs
      );
      if (!drained) {
        await tcpWriter.abort().catch(() => void 0);
      }
      await closeTcpAndRelease();
      closeWebSocket(server, closeCode);
    })();
  });
  server.addEventListener("error", () => {
    closeRelay(1011);
  });
  void (async () => {
    const reader = tcpSocket.readable.getReader();
    try {
      while (!websocketClosed) {
        const chunk = await reader.read();
        if (chunk.done) {
          break;
        }
        const bytes = messageBytes(chunk.value);
        if (bytes === null) {
          throw new Error("INVALID_TCP_CHUNK");
        }
        for (let offset = 0; offset < bytes.byteLength; offset += MAX_RELAY_FRAME_BYTES) {
          if (websocketClosed) {
            break;
          }
          server.send(bytes.subarray(offset, offset + MAX_RELAY_FRAME_BYTES));
        }
      }
      if (!websocketClosed) {
        websocketClosed = true;
        closeWebSocket(server, 1e3);
      }
    } catch {
      closeRelay(1011);
    } finally {
      reader.releaseLock();
      void closeTcpAndRelease();
    }
  })();
  return upgradeResponse;
}
__name(handleSshRelay, "handleSshRelay");
function createSshRelayHandler(runtime) {
  return (request, env, context) => handleSshRelay(runtime, request, env, context);
}
__name(createSshRelayHandler, "createSshRelayHandler");
var PRODUCTION_RELAY_RUNTIME = {
  authenticateContainer: authenticatedContainerStub,
  connectTcp(env) {
    return connect(
      { hostname: env.RCSS_VPS_HOST, port: FIXED_SSH_PORT },
      { secureTransport: "off", allowHalfOpen: true, highWaterMark: 65536 }
    );
  },
  createWebSocketPair: /* @__PURE__ */ __name(() => new WebSocketPair(), "createWebSocketPair"),
  randomUuid: /* @__PURE__ */ __name(() => crypto.randomUUID(), "randomUuid"),
  tcpOpenTimeoutMs: TCP_OPEN_TIMEOUT_MS,
  tcpCloseDrainTimeoutMs: TCP_CLOSE_DRAIN_TIMEOUT_MS
};
var handleSshRelayInternal = createSshRelayHandler(
  PRODUCTION_RELAY_RUNTIME
);

// src/index.ts
var ACTIVE_JOB_STORAGE_KEY = "active-job";
function isSafeHostValue(value) {
  return value.length > 0 && value.length <= 253 && !value.includes("/") && !value.includes("@") && !value.includes("*") && !/\s|[\u0000-\u001f\u007f]/u.test(value);
}
__name(isSafeHostValue, "isSafeHostValue");
function buildAllowedHosts(env) {
  if (!isSafeHostValue(env.RCSS_VPS_HOST)) {
    throw new Error("INVALID_RUNNER_CONFIGURATION");
  }
  return [
    STATUS_INTERNAL_HOST,
    SSH_RELAY_INTERNAL_HOST,
    GOOGLE_OAUTH_HOST,
    GOOGLE_DRIVE_HOST
  ];
}
__name(buildAllowedHosts, "buildAllowedHosts");
var BackupContainer = class extends Container {
  static {
    __name(this, "BackupContainer");
  }
  sleepAfter = "1h";
  enableInternet = false;
  interceptHttps = true;
  allowedHosts = buildAllowedHosts(this.env);
  async #readActiveState() {
    const stored = await this.ctx.storage.get(
      ACTIVE_JOB_STORAGE_KEY
    );
    return {
      jobId: stored?.jobId ?? null,
      mode: stored?.mode ?? null,
      relayLeaseId: stored?.relayLeaseId ?? null
    };
  }
  async #reconcileReleasedState(active, nextJobId) {
    if (active.jobId === null || active.jobId === nextJobId) {
      return active;
    }
    const [priorJob, containerState] = await Promise.all([
      getJobById(this.env.DB, active.jobId),
      this.getState()
    ]);
    if (priorJob?.active_slot !== null || containerState.status !== "stopped" && containerState.status !== "stopped_with_code") {
      return active;
    }
    const cleared = {
      jobId: null,
      mode: null,
      relayLeaseId: null
    };
    await this.ctx.storage.put(ACTIVE_JOB_STORAGE_KEY, cleared);
    return cleared;
  }
  async launch(jobId, mode) {
    const current = await this.#reconcileReleasedState(
      await this.#readActiveState(),
      jobId
    );
    if (current.jobId !== null && current.jobId !== jobId) {
      throw new Error("RUNNER_BUSY");
    }
    try {
      await this.ctx.storage.put(ACTIVE_JOB_STORAGE_KEY, {
        jobId,
        mode,
        relayLeaseId: current.relayLeaseId
      });
      await this.start({
        entrypoint: BACKUP_SCRIPT_ENTRYPOINT,
        envVars: buildBackupContainerEnvironment(this.env, {
          jobId,
          mode
        }),
        enableInternet: false,
        labels: {
          workload: "rcss-vps-backup",
          mode,
          job_id: jobId
        }
      });
    } catch {
      await finalizeJob(this.env.DB, {
        jobId,
        status: "failed",
        safeErrorCode: "BACKUP_INTERNAL",
        completedAt: Date.now()
      }).catch(() => false);
      throw new Error("RUNNER_START_FAILED");
    }
  }
  async recordActivity(jobId) {
    const active = await this.#readActiveState();
    if (active.jobId !== jobId) {
      return false;
    }
    this.renewActivityTimeout();
    return true;
  }
  async claimRelay(jobId, relayLeaseId) {
    const active = await this.#readActiveState();
    if (active.jobId !== jobId || active.relayLeaseId !== null || relayLeaseId.length !== 36) {
      return false;
    }
    await this.ctx.storage.put(ACTIVE_JOB_STORAGE_KEY, {
      ...active,
      relayLeaseId
    });
    this.renewActivityTimeout();
    return true;
  }
  async releaseRelay(jobId, relayLeaseId) {
    const active = await this.#readActiveState();
    if (active.jobId !== jobId || active.relayLeaseId !== relayLeaseId) {
      return false;
    }
    await this.ctx.storage.put(ACTIVE_JOB_STORAGE_KEY, {
      ...active,
      relayLeaseId: null
    });
    this.renewActivityTimeout();
    return true;
  }
  async onStart() {
    const active = await this.#readActiveState();
    if (active.jobId === null) {
      throw new Error("RUNNER_STATE_MISSING");
    }
    if (!await markJobRunning(this.env.DB, active.jobId, Date.now())) {
      throw new Error("RUNNER_STATE_CONFLICT");
    }
  }
  async onStop({ exitCode, reason }) {
    const active = await this.#readActiveState();
    if (active.jobId === null) {
      return;
    }
    const fallback = fallbackForContainerStop(exitCode, reason);
    const finalized = await finalizeJob(this.env.DB, {
      jobId: active.jobId,
      status: fallback.status,
      safeErrorCode: fallback.safeErrorCode,
      completedAt: Date.now()
    }).catch(() => false);
    if (finalized) {
      await this.ctx.storage.put(ACTIVE_JOB_STORAGE_KEY, {
        jobId: null,
        mode: null,
        relayLeaseId: null
      });
    }
  }
  async onError(_error) {
    const active = await this.#readActiveState();
    if (active.jobId !== null) {
      await finalizeJob(this.env.DB, {
        jobId: active.jobId,
        status: "failed",
        safeErrorCode: "BACKUP_INTERNAL",
        completedAt: Date.now()
      }).catch(() => false);
    }
    throw new Error("RUNNER_CONTAINER_ERROR");
  }
};
var OUTBOUND_BY_HOST = {
  [STATUS_INTERNAL_HOST]: handleStatusInternal,
  [SSH_RELAY_INTERNAL_HOST]: handleSshRelayInternal
};
BackupContainer.outboundByHost = OUTBOUND_BY_HOST;
var RunnerEntrypoint = class extends WorkerEntrypoint2 {
  static {
    __name(this, "RunnerEntrypoint");
  }
  async startRestore(input) {
    const parsed = parseStartRestoreInput(input);
    if (parsed === null) {
      return { ok: false, code: "INVALID_REQUEST" };
    }
    try {
      await getContainer(
        this.env.RESTORE_BOOTSTRAP_CONTAINER,
        RESTORE_SINGLETON_NAME
      ).launch(parsed);
      return { ok: true, accepted: true, jobId: parsed.jobId };
    } catch (error) {
      return {
        ok: false,
        code: error instanceof Error && error.message === "RESTORE_RUNNER_BUSY" ? "RUNNER_BUSY" : "RUNNER_UNAVAILABLE"
      };
    }
  }
  async startBackup(input) {
    const parsed = parseStartBackupInput(input);
    if (parsed === null) {
      return { ok: false, code: "INVALID_REQUEST" };
    }
    try {
      const requestedAt = Date.now();
      const created = await createJob(this.env.DB, {
        id: crypto.randomUUID(),
        requestNonce: parsed.requestNonce,
        mode: parsed.mode,
        requestedAt,
        traceId: crypto.randomUUID()
      });
      if (created.kind === "busy") {
        return {
          ok: false,
          code: "RUNNER_BUSY",
          activeJobId: created.activeJobId
        };
      }
      if (created.kind === "unavailable") {
        return { ok: false, code: "RUNNER_UNAVAILABLE" };
      }
      if (created.kind === "existing") {
        return {
          ok: true,
          accepted: false,
          jobId: created.job.id,
          status: created.job.status,
          requestedAt: created.job.requested_at
        };
      }
      try {
        await getContainer(
          this.env.BACKUP_CONTAINER,
          RUNNER_SINGLETON_NAME
        ).launch(created.job.id, created.job.mode);
      } catch {
        await finalizeJob(this.env.DB, {
          jobId: created.job.id,
          status: "failed",
          safeErrorCode: "BACKUP_INTERNAL",
          completedAt: Date.now()
        }).catch(() => false);
        return { ok: false, code: "RUNNER_UNAVAILABLE" };
      }
      return {
        ok: true,
        accepted: true,
        jobId: created.job.id,
        status: "starting",
        requestedAt: created.job.requested_at
      };
    } catch {
      return { ok: false, code: "RUNNER_UNAVAILABLE" };
    }
  }
  async getRunnerHealth() {
    const checkedAt = Date.now();
    try {
      const active = await getActiveJob(this.env.DB);
      const state = await getContainer(
        this.env.BACKUP_CONTAINER,
        RUNNER_SINGLETON_NAME
      ).getState();
      if (active === null) {
        return {
          ok: true,
          status: state.status === "running" || state.status === "healthy" ? "degraded" : "ready",
          checkedAt,
          activeJobId: null
        };
      }
      return {
        ok: true,
        status: state.status === "running" || state.status === "healthy" ? "busy" : "degraded",
        checkedAt,
        activeJobId: active.id
      };
    } catch {
      return {
        ok: true,
        status: "degraded",
        checkedAt,
        activeJobId: null
      };
    }
  }
};
export {
  BackupContainer,
  ContainerProxy,
  RepositoryContainer,
  RestoreBootstrapContainer,
  RunnerEntrypoint as default
};
//# sourceMappingURL=index.js.map

