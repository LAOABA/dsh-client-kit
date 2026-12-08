/**
 * dsh-client-kit v2.0.1
 * DeepSeek Harness 插件：清理旧端口 dsh-auth Cookie、提高请求头上限、热重载与重启，并管理标签页和侧栏入口。
 * @author LAOABA
 * @license MIT
 * @homepage https://github.com/LAOABA/dsh-client-kit
 */

import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { homedir } from "node:os";
import { createHash } from "node:crypto";
import http from "node:http";
import { spawn } from "node:child_process";

// src/shared/identity.ts
/**
* 插件身份与线协议常量的单一来源。
* Host 与客户端都从这里取，避免 `'/dsh-client-kit'`、`'x-dsh-client-kit'` 各写一遍。
*/
/** 包名，也是 cordis 组件 id 与客户端 bundle id。 */
const PACKAGE_NAME = "dsh-client-kit";
/** host 组件名（DSH 内部用短名）。 */
const HOST_NAME = "client-kit";
/** 所有插件路由的前缀。 */
const ROUTE_PREFIX = "/dsh-client-kit";
/** 写操作必须携带的自定义请求头（名称）与期望值。 */
const ACTION_HEADER = "x-dsh-client-kit";

// src/host/paths.ts
/** DSH 数据目录。测试和绿色版可以通过 DSH_HOME 覆盖。 */
function dshHome() {
	return process.env.DSH_HOME || join(homedir(), ".dsh");
}
function logPath() {
	return join(dshHome(), "logs", "client-kit.log");
}
function settingsPath() {
	return join(dshHome(), "client-kit", "settings.json");
}
/** 1.x 版本的包名是 cookie-guard；首次启动时把旧设置迁移过来。 */
function legacySettingsPath() {
	return join(dshHome(), "cookie-guard", "settings.json");
}
function restartDir() {
	return join(dshHome(), "client-kit", "restart");
}

// src/host/log.ts
const MAX_LOG_BYTES = 1048576;
let rotationChecked = false;
/** 日志超过 1 MB 时轮转一次，避免长期运行无限增长。 */
function rotateIfNeeded(file) {
	if (rotationChecked) return;
	rotationChecked = true;
	try {
		if (statSync(file).size < MAX_LOG_BYTES) return;
	} catch {
		return;
	}
	try {
		unlinkSync(`${file}.1`);
	} catch {}
	try {
		renameSync(file, `${file}.1`);
	} catch {}
}
/** 写插件日志。任何失败都静默忽略，绝不影响 Host 启动。 */
function log(message) {
	try {
		const file = logPath();
		mkdirSync(dirname(file), { recursive: true });
		rotateIfNeeded(file);
		appendFileSync(file, `[${(/* @__PURE__ */ new Date()).toISOString()}] ${message}\n`);
	} catch {}
}
/** 把未知异常转成可读的一行，避免日志里出现 `[object Object]`。 */
function errorMessage(error) {
	return error instanceof Error ? error.message : String(error);
}

// src/shared/types.ts
const DEFAULT_SETTINGS = Object.freeze({
	autoClean: true,
	pluginsTab: true,
	sidebarEntry: false
});
const SETTING_KEYS = [
	"autoClean",
	"pluginsTab",
	"sidebarEntry"
];
/**
* 规范化任意来源的设置。
* - 两个入口不能同时关闭，否则用户没有任何可以操作插件的地方；
* - 非布尔值一律回退到默认值，避免坏配置把插件锁死。
*/
function normalizeSettings(raw) {
	const value = raw !== null && typeof raw === "object" ? raw : {};
	let pluginsTab = value.pluginsTab !== false;
	const sidebarEntry = value.sidebarEntry === true;
	if (!pluginsTab && !sidebarEntry) pluginsTab = true;
	return {
		autoClean: value.autoClean !== false,
		pluginsTab,
		sidebarEntry
	};
}

// src/host/runtime.ts
/**
* HMR 会换掉本插件的模块，但 writeHead 包装仍然挂在 http.ServerResponse 上。
* 因此运行状态必须放在 globalThis 上，让新旧模块共用同一份：
* 避免重复包装，也避免旧模块卸载时把新模块的守卫还原掉。
*/
const RUNTIME_KEY = Symbol.for("dsh-client-kit.runtime");
function runtime() {
	const store = globalThis;
	const existing = store[RUNTIME_KEY];
	if (existing !== void 0) {
		existing.settings ??= { ...DEFAULT_SETTINGS };
		if (existing.guard === void 0) existing.guard = null;
		if (existing.server === void 0) existing.server = null;
		if (existing.modules === void 0) existing.modules = /* @__PURE__ */ new Map();
		return existing;
	}
	const created = {
		settings: { ...DEFAULT_SETTINGS },
		guard: null,
		server: null,
		modules: /* @__PURE__ */ new Map()
	};
	store[RUNTIME_KEY] = created;
	return created;
}
const MAX_HEADER_SIZE = 1048576;
/** 供路由读取当前请求头上限。 */
function currentMaxHeaderSize() {
	const server = runtime().server?.server;
	return server !== null && server !== void 0 && typeof server.maxHeaderSize === "number" ? server.maxHeaderSize : null;
}

// src/host/cookies.ts
const COOKIE_PREFIX = "dsh-auth-";
const MAX_EXPIRY_PER_RESPONSE = 200;
function headerValue(req, name) {
	const value = req.headers[name];
	return Array.isArray(value) ? value[0] : value;
}
/** 当前请求的 authority，例如 `127.0.0.1:4567`。 */
function requestAuthority(req) {
	const host = headerValue(req, "host");
	if (typeof host !== "string" || host.length === 0) return "";
	try {
		return new URL(`http://${host}`).host;
	} catch {
		return host;
	}
}
/** DSH 按 authority 的 SHA-256 命名认证 Cookie。 */
function authCookieName(authority) {
	return COOKIE_PREFIX + createHash("sha256").update(authority).digest("base64url");
}
/** 请求携带的所有 dsh-auth-* Cookie 名（去重、保持出现顺序）。 */
function authCookieNames(req) {
	const raw = headerValue(req, "cookie");
	if (typeof raw !== "string" || raw.length === 0) return [];
	const names = [];
	const seen = /* @__PURE__ */ new Set();
	for (const segment of raw.split(";")) {
		const at = segment.indexOf("=");
		const name = (at === -1 ? segment : segment.slice(0, at)).trim();
		if (!name.startsWith("dsh-auth-") || seen.has(name)) continue;
		seen.add(name);
		names.push(name);
	}
	return names;
}
/** 当前请求的 Cookie 概况，供状态页和手动清理共用。 */
function cookieState(req, maxHeaderSize) {
	const raw = headerValue(req, "cookie");
	const names = authCookieNames(req);
	const authority = requestAuthority(req);
	const current = authority === "" ? "" : authCookieName(authority);
	let stale = 0;
	for (const name of names) if (name !== current) stale += 1;
	return {
		host: authority,
		total: names.length,
		stale,
		currentCookie: current !== "" && names.includes(current),
		headerBytes: typeof raw === "string" ? Buffer.byteLength(raw) : 0,
		maxHeaderSize
	};
}
/** 当前请求里需要删除的旧 Cookie 名（排除本次正在写入的）。 */
function staleCookieNames(req, minted) {
	const raw = headerValue(req, "cookie");
	if (typeof raw !== "string" || !raw.includes("dsh-auth-")) return [];
	const authority = requestAuthority(req);
	if (authority === "") return [];
	const current = authCookieName(authority);
	const names = [];
	const seen = /* @__PURE__ */ new Set();
	for (const segment of raw.split(";")) {
		const at = segment.indexOf("=");
		const name = (at === -1 ? segment : segment.slice(0, at)).trim();
		if (!name.startsWith("dsh-auth-") || name === current || minted.has(name) || seen.has(name)) continue;
		seen.add(name);
		names.push(name);
		if (names.length >= 200) break;
	}
	return names;
}
/** 从 Set-Cookie 头里取出正在写入的 dsh-auth-* 名字。 */
function mintedCookieNames(value) {
	const names = /* @__PURE__ */ new Set();
	for (const item of Array.isArray(value) ? value.flat(Infinity) : [value]) {
		if (item === void 0 || item === null) continue;
		const text = String(item);
		const at = text.indexOf("=");
		if (at <= 0) continue;
		const name = text.slice(0, at).trim();
		if (name.startsWith("dsh-auth-")) names.add(name);
	}
	return names;
}
function expiryCookie(name, secure = false) {
	return `${name}=; Max-Age=0; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;
}
function isLoopbackHostname(hostname) {
	const value = hostname.toLowerCase();
	if (value === "localhost" || value === "[::1]" || value === "::1") return true;
	return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value);
}
/** Windows 上 127.0.0.1 常以 IPv4-mapped IPv6（::ffff:127.0.0.1）出现。 */
function isLoopbackAddress(address) {
	if (typeof address !== "string" || address.length === 0) return false;
	const value = address.toLowerCase();
	if (value === "::1" || value === "0:0:0:0:0:0:0:1") return true;
	return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value.replace(/^::ffff:/, ""));
}
/**
* 插件路由绕过 Host 的应用级鉴权，因此必须自己判断请求是否可信：
*
* - 本机回环（Host 和 TCP 对端都是回环）始终允许；
* - 远程网页版 / 手机端必须携带当前 authority 的 dsh-auth-* 认证 Cookie，
*   证明浏览器已经完成过 DSH 登录；
* - 任何来源都拒绝跨站请求，并且 Origin 必须与 Host 一致。
*/
function isTrustedRequest(req) {
	const host = headerValue(req, "host");
	if (typeof host !== "string" || host.length === 0) return false;
	let url;
	try {
		url = new URL(`http://${host}`);
	} catch {
		return false;
	}
	if (url.username !== "" || url.password !== "") return false;
	if (!(isLoopbackHostname(url.hostname) && isLoopbackAddress(req.socket?.remoteAddress))) {
		if (!authCookieNames(req).includes(authCookieName(url.host))) return false;
	}
	if (headerValue(req, "sec-fetch-site") === "cross-site") return false;
	const origin = headerValue(req, "origin");
	if (typeof origin === "string") {
		if (origin === "null") return false;
		try {
			if (new URL(origin).host !== url.host) return false;
		} catch {
			return false;
		}
	}
	return true;
}

// src/host/http.ts
function sendJson(res, status, body) {
	if (res.headersSent) return;
	res.statusCode = status;
	res.setHeader("content-type", "application/json; charset=utf-8");
	res.setHeader("cache-control", "no-store");
	res.end(JSON.stringify(body));
}
/** 读取 JSON 请求体；只接受很小的设置载荷。 */
function readJsonBody(req, limit = 65536) {
	return new Promise((resolve, reject) => {
		const chunks = [];
		let size = 0;
		let settled = false;
		const fail = (error) => {
			if (settled) return;
			settled = true;
			reject(error);
		};
		req.on("data", (chunk) => {
			if (settled) return;
			size += chunk.length;
			if (size > limit) {
				fail(/* @__PURE__ */ new Error("request body too large"));
				req.destroy();
				return;
			}
			chunks.push(chunk);
		});
		req.on("end", () => {
			if (settled) return;
			settled = true;
			const text = Buffer.concat(chunks).toString("utf8").trim();
			if (text === "") {
				resolve({});
				return;
			}
			try {
				const value = JSON.parse(text);
				resolve(value !== null && typeof value === "object" && !Array.isArray(value) ? value : {});
			} catch {
				reject(/* @__PURE__ */ new Error("invalid JSON body"));
			}
		});
		req.on("error", (error) => fail(error));
		req.on("aborted", () => fail(/* @__PURE__ */ new Error("request aborted")));
	});
}

// src/host/kernel/pipeline.ts
/**
* 内核路由管线：模块只声明相对路径的 RouteDecl，内核负责
* 统一前缀、可信请求校验、action 头校验、方法分发、500 包装与重复检测。
*/
function createRoutePipeline() {
	const seen = /* @__PURE__ */ new Set();
	return { register(webServer, entries) {
		const groups = /* @__PURE__ */ new Map();
		for (const entry of entries) {
			const full = ROUTE_PREFIX + entry.decl.path;
			const key = `${entry.decl.method} ${full}`;
			if (seen.has(key)) throw new Error(`duplicate route ${key}`);
			seen.add(key);
			let group = groups.get(full);
			if (group === void 0) {
				group = /* @__PURE__ */ new Map();
				groups.set(full, group);
			}
			group.set(entry.decl.method, entry);
		}
		const disposers = [];
		for (const [full, methods] of groups) {
			const allow = [...methods.keys()].join(", ");
			const handler = async (req, res) => {
				try {
					const entry = methods.get(req.method ?? "");
					if (entry === void 0) {
						res.setHeader("allow", allow);
						sendJson(res, 405, {
							ok: false,
							error: "method not allowed"
						});
						return;
					}
					if (!authorize(req, res, entry.decl)) return;
					await entry.decl.handler(req, res, entry.scope);
				} catch (error) {
					log(`route ${req.method ?? "?"} ${req.url ?? "?"} failed: ${errorMessage(error)}`);
					sendJson(res, 500, {
						ok: false,
						error: "internal error"
					});
				}
			};
			const dispose = webServer.register({
				kind: "exact",
				path: full,
				handler
			});
			disposers.push(() => {
				for (const method of methods.keys()) seen.delete(`${method} ${full}`);
				if (typeof dispose === "function") dispose();
			});
		}
		return () => {
			for (const dispose of disposers) try {
				dispose();
			} catch {}
		};
	} };
}
function authorize(req, res, decl) {
	if (!isTrustedRequest(req)) {
		sendJson(res, 403, {
			ok: false,
			error: "forbidden"
		});
		return false;
	}
	if (decl.action === true && req.headers["x-dsh-client-kit"] !== "1") {
		sendJson(res, 400, {
			ok: false,
			error: "missing request header"
		});
		return false;
	}
	return true;
}

// src/host/kernel/scope.ts
/** Scope 的 host 实现：所有副作用记入 disposers，dispose 时逆序幂等释放。 */
function createHostScope(o) {
	const list = [];
	const provided = /* @__PURE__ */ new Map();
	const subs = /* @__PURE__ */ new Set();
	let disposed = false;
	let isFailed = false;
	const safe = (d, label) => {
		try {
			d();
		} catch (error) {
			log(`dispose ${label} failed: ${errorMessage(error)}`);
		}
	};
	const push = (label, dispose) => {
		if (disposed) {
			safe(dispose, label);
			return () => {};
		}
		const entry = {
			label,
			dispose
		};
		list.push(entry);
		return () => {
			const i = list.indexOf(entry);
			if (i === -1) return;
			list.splice(i, 1);
			safe(dispose, label);
		};
	};
	const scope = {
		id: o.id,
		generation: o.generation,
		get failed() {
			return isFailed;
		},
		settings: {
			get: (key) => runtime().settings[key],
			all: () => ({ ...runtime().settings }),
			subscribe(listener) {
				subs.add(listener);
				return () => subs.delete(listener);
			}
		},
		service: (name) => provided.has(name) ? provided.get(name) : null,
		provide(name, value) {
			provided.set(name, value);
			return push(`provide:${name}`, () => {
				if (provided.get(name) === value) provided.delete(name);
			});
		},
		patch: (name, install) => push(`patch:${name}`, o.services.patch(name, install)),
		route: (decl) => push(`route:${decl.method} ${decl.path}`, o.services.route(decl, scope)),
		status: (field, read) => push(`status:${field}`, o.services.status(field, read)),
		slot: () => () => {},
		section: () => () => {},
		effect(setup, label) {
			const value = setup();
			return push(label ?? `effect:${o.id}`, typeof value === "function" ? value : () => {});
		},
		log: (message) => log(`[${o.id}] ${message}`),
		fail(error) {
			isFailed = true;
			log(`[${o.id}] failed: ${errorMessage(error)}`);
		},
		dispose() {
			if (disposed) return;
			disposed = true;
			subs.clear();
			for (let i = list.length - 1; i >= 0; i -= 1) safe(list[i].dispose, list[i].label);
			list.length = 0;
			provided.clear();
		}
	};
	return scope;
}

// src/host/kernel/boot.ts
/** host 内核：按静态注册表激活模块，scope 记录副作用，dispose 逆序释放。 */
function bootHost(o) {
	const state = runtime().modules;
	state.clear();
	const scopes = [];
	const scopeById = /* @__PURE__ */ new Map();
	const routesByModule = /* @__PURE__ */ new Map();
	const active = [];
	const statusMap = /* @__PURE__ */ new Map();
	const pipeline = createRoutePipeline();
	const isEnabled = o.isEnabled ?? (() => true);
	const seen = /* @__PURE__ */ new Set();
	let disposeRoutes = null;
	for (const module of o.modules) {
		const id = module.id;
		if (seen.has(id)) {
			log(`duplicate module id "${id}" rejected`);
			state.set(id, "failed");
			continue;
		}
		seen.add(id);
		if (!isEnabled(module)) {
			state.set(id, "disabled");
			continue;
		}
		const routes = [];
		routesByModule.set(id, routes);
		const scope = createHostScope({
			id,
			generation: 1,
			services: {
				route(decl) {
					routes.push(decl);
					return () => {
						const i = routes.indexOf(decl);
						if (i !== -1) routes.splice(i, 1);
					};
				},
				patch: (_name, install) => install(),
				status(field, read) {
					if (statusMap.has(field)) throw new Error(`duplicate status field ${field}`);
					statusMap.set(field, read);
					return () => statusMap.delete(field);
				}
			}
		});
		scopes.push(scope);
		scopeById.set(id, scope);
		try {
			const result = module.setup?.(scope);
			if (result !== void 0 && typeof result.then === "function") {
				log(`[${id}] setup must be synchronous`);
				scope.fail("async setup");
			}
			if (scope.failed) {
				state.set(id, "failed");
				continue;
			}
			state.set(id, "active");
			active.push(module);
		} catch (error) {
			log(`[${id}] ${errorMessage(error)}`);
			scope.fail(error);
			state.set(id, "failed");
		}
	}
	let done = false;
	return {
		mount(webServer) {
			const entries = [];
			for (const module of active) {
				const scope = scopeById.get(module.id);
				if (module.mount !== void 0) scope.effect(() => module.mount?.(webServer, scope), `mount:${module.id}`);
				for (const decl of [...routesByModule.get(module.id) ?? [], ...module.routes ?? []]) entries.push({
					decl,
					scope
				});
			}
			if (entries.length > 0) disposeRoutes = pipeline.register(webServer, entries);
		},
		dispose() {
			if (done) return;
			done = true;
			if (disposeRoutes !== null) disposeRoutes();
			for (let i = scopes.length - 1; i >= 0; i -= 1) {
				scopes[i].dispose();
				state.set(scopes[i].id, "disposed");
			}
			scopes.length = 0;
			statusMap.clear();
		},
		activeCount() {
			let n = 0;
			for (const value of state.values()) if (value === "active") n += 1;
			return n;
		}
	};
}

// src/host/hmr.ts
const SELF_ENTRY_ID = "dsh-client-kit";
/** HMR 服务由 HMR 插件提供；未启用时返回 null，客户端会退回「重启」。 */
function hmrOf(ctx) {
	try {
		const hmr = typeof ctx.get === "function" ? ctx.get("hmr") : void 0;
		if (hmr === null || typeof hmr !== "object") return null;
		const candidate = hmr;
		if (typeof candidate.reconcileProfile !== "function" || typeof candidate.runExclusive !== "function") return null;
		return candidate;
	} catch {
		return null;
	}
}
/** 当前正在运行的 Loader 条目；排除本插件，因为热重载本来就会替换自己。 */
function activeEntryIds(ctx) {
	try {
		const loader = typeof ctx.get === "function" ? ctx.get("loader") : void 0;
		if (loader === null || typeof loader !== "object") return [];
		if (typeof loader.entries !== "function") return [];
		const ids = [];
		const activeState = 2;
		for (const entry of loader.entries()) {
			if (entry?.fiber?.state !== activeState) continue;
			const id = entry?.options?.id;
			if (typeof id === "string" && id !== "" && id !== SELF_ENTRY_ID) ids.push(id);
		}
		return ids;
	} catch {
		return [];
	}
}
async function hotReload(ctx) {
	const hmr = hmrOf(ctx);
	if (hmr === null) throw new Error("HMR 未启用，无法热替换插件代码，请改用重启");
	const required = activeEntryIds(ctx);
	return {
		required,
		result: await hmr.runExclusive(async () => hmr.reconcileProfile(required)) ?? null
	};
}

// src/host/capabilities.ts
/**
* 判断当前宿主是不是桌面客户端的 Electron 进程。
* Web 版由普通 node 启动，process.execPath 是 node 本身；此时绝不能自动重启，
* 否则会错误地杀掉 Node 服务。
*/
function isDesktopRuntime() {
	if (typeof process.versions.electron === "string" && process.versions.electron !== "") return true;
	if (process.env.ELECTRON_RUN_AS_NODE === "1") return true;
	const name = basename(process.execPath).toLowerCase();
	return name !== "node" && name !== "node.exe";
}
function restartSupport() {
	const desktop = isDesktopRuntime();
	if (!desktop) return {
		supported: false,
		method: "none",
		platform: process.platform,
		desktop
	};
	if (process.platform === "win32") return {
		supported: true,
		method: "vbs",
		platform: process.platform,
		desktop
	};
	if (process.platform === "darwin" || process.platform === "linux") return {
		supported: true,
		method: "posix",
		platform: process.platform,
		desktop
	};
	return {
		supported: false,
		method: "none",
		platform: process.platform,
		desktop
	};
}
function capabilitiesOf(ctx) {
	return {
		hotReload: hmrOf(ctx) !== null,
		restart: restartSupport().supported,
		desktop: isDesktopRuntime(),
		platform: process.platform
	};
}

// src/host/settings.ts
/**
* 旧目录存在而新目录还没有设置时，复制一份规范化后的设置。
* 读取失败、JSON 损坏都只记日志，不阻塞启动。
*/
function migrateLegacySettings() {
	try {
		if (existsSync(settingsPath()) || !existsSync(legacySettingsPath())) return;
		const legacy = JSON.parse(readFileSync(legacySettingsPath(), "utf8"));
		if (saveSettings(normalizeSettings(legacy))) log("settings migrated from cookie-guard");
	} catch (error) {
		log(`settings migration failed: ${errorMessage(error)}`);
	}
}
/** 文件缺失或损坏时按默认值处理。 */
function loadSettings() {
	migrateLegacySettings();
	try {
		return normalizeSettings(JSON.parse(readFileSync(settingsPath(), "utf8")));
	} catch {
		return { ...DEFAULT_SETTINGS };
	}
}
/** 先写同目录临时文件再原子替换，避免进程在写一半时退出留下损坏的 JSON。 */
function saveSettings(settings) {
	const file = settingsPath();
	const temp = `${file}.${process.pid}.tmp`;
	try {
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(temp, `${JSON.stringify(settings, null, 2)}\n`, "utf8");
		renameSync(temp, file);
		return true;
	} catch (error) {
		try {
			unlinkSync(temp);
		} catch {}
		log(`saving settings failed: ${errorMessage(error)}`);
		return false;
	}
}

// src/host/modules/bootstrap/index.ts
/**
* 启动引导：最先激活，把设置载入 runtime()（后续模块与 writeHead 守卫都读它），
* 并打印一行启动摘要。必须排在 registry 最前面。
*/
function bootstrapModule(ctx) {
	return {
		id: "bootstrap",
		version: 1,
		title: PACKAGE_NAME,
		side: "host",
		setup() {
			runtime().settings = loadSettings();
			const settings = runtime().settings;
			log(`automatic cleanup ${settings.autoClean ? "enabled" : "disabled"} (pluginsTab=${settings.pluginsTab} sidebarEntry=${settings.sidebarEntry})${hmrOf(ctx) === null ? " (HMR unavailable)" : ""} (${isDesktopRuntime() ? "desktop" : "web"}, ${process.platform}, restart=${capabilitiesOf(ctx).restart ? "yes" : "no"})`);
		}
	};
}

// src/host/headers.ts
function flatten(value) {
	if (value === void 0 || value === null) return [];
	return Array.isArray(value) ? value.flat(Infinity).map(String) : [String(value)];
}
/** 从 writeHead 的 headers 参数里取出所有 Set-Cookie 值（对象或扁平数组）。 */
function setCookieValues(headers) {
	if (headers === void 0 || headers === null || typeof headers !== "object") return [];
	if (Array.isArray(headers)) {
		const values = [];
		for (let index = 0; index + 1 < headers.length; index += 2) if (String(headers[index]).toLowerCase() === "set-cookie") values.push(...flatten(headers[index + 1]));
		return values;
	}
	const values = [];
	for (const [key, value] of Object.entries(headers)) if (key.toLowerCase() === "set-cookie") values.push(...flatten(value));
	return values;
}
/**
* 保持调用方原来的 headers 形式，把过期 Cookie 追加进去。
*
* writeHead 的 headers 参数可能没有 set-cookie，而响应对象上已经通过
* `res.setHeader('set-cookie', ...)` 设置过认证 Cookie。此时必须把已有的
* set-cookie 一起写回，否则只写过期 Cookie 会把欢迎页 303 的认证 Cookie 弄丢。
*/
function appendSetCookies(headers, values, stored) {
	const incoming = setCookieValues(headers);
	const merged = [...incoming.length > 0 ? incoming : flatten(stored), ...values];
	if (Array.isArray(headers)) {
		const extra = incoming.length > 0 ? values : [...flatten(stored), ...values];
		if (extra.length === 0) return headers;
		return [
			...headers,
			"set-cookie",
			extra
		];
	}
	const result = {};
	if (headers !== null && typeof headers === "object") {
		for (const [key, value] of Object.entries(headers)) if (key.toLowerCase() !== "set-cookie") result[key] = value;
	}
	result["set-cookie"] = merged;
	return result;
}

// src/host/guard.ts
const MAX_LOGGED_NAMES = 3;
/**
* 给所有响应的 writeHead 加一层包装：
* 只有在响应正在写入新的 dsh-auth-* Cookie 时，才把请求里携带的其它
* dsh-auth-* Cookie 追加上过期 Set-Cookie。
*
* 这样无需访问 Electron 的 Cookie 存储，也能让网络栈真正删除旧 Cookie。
*/
function installWriteHeadGuard(owner) {
	const state = runtime();
	if (state.guard !== null) {
		state.guard.owner = owner;
		return () => restoreWriteHeadGuard(owner);
	}
	const original = http.ServerResponse.prototype.writeHead;
	const wrapper = function clientKitWriteHead(...args) {
		const statusCode = args[0];
		const statusMessage = args[1];
		const message = typeof statusMessage === "string" ? statusMessage : void 0;
		let incoming = message === void 0 ? statusMessage : args[2];
		try {
			const secure = Boolean((this.req?.socket)?.encrypted);
			const stored = this.getHeader("set-cookie");
			const storedValues = stored === void 0 ? [] : Array.isArray(stored) ? stored.flat(Infinity).map(String) : [String(stored)];
			const minted = mintedCookieNames([...setCookieValues(incoming), ...storedValues]);
			if (minted.size > 0 && runtime().settings.autoClean) {
				const stale = staleCookieNames(this.req, minted);
				if (stale.length > 0) {
					incoming = appendSetCookies(incoming, stale.map((name) => expiryCookie(name, secure)), stored);
					const shown = stale.slice(0, MAX_LOGGED_NAMES).join(", ");
					log(`expiring ${stale.length} stale cookie(s) on ${String(this.req?.headers.host)}: ${shown}${stale.length > MAX_LOGGED_NAMES ? " ..." : ""}`);
				}
			}
		} catch (error) {
			log(`writeHead guard failed: ${errorMessage(error)}`);
		}
		const call = original;
		return message === void 0 ? call.call(this, statusCode, incoming) : call.call(this, statusCode, message, incoming);
	};
	http.ServerResponse.prototype.writeHead = wrapper;
	state.guard = {
		original,
		wrapper,
		owner
	};
	return () => restoreWriteHeadGuard(owner);
}
/** 只有当前模块仍是守卫主人时才还原；HMR 后由新模块继续持有。 */
function restoreWriteHeadGuard(owner) {
	const state = runtime();
	if (state.guard === null || state.guard.owner !== owner) return;
	if (http.ServerResponse.prototype.writeHead === state.guard.wrapper) {
		http.ServerResponse.prototype.writeHead = state.guard.original;
		state.guard = null;
		return;
	}
	log("writeHead guard is shadowed by another wrapper; restore deferred");
}

// src/host/modules/cookie-guard/index.ts
/** 把过期 Cookie 追加进 Set-Cookie，保留已有的值。 */
function appendExpiryCookies(req, res, names) {
	if (names.length === 0) return;
	const secure = Boolean(req.socket?.encrypted);
	const values = names.map((name) => expiryCookie(name, secure));
	const previous = res.getHeader("set-cookie");
	const existing = previous === void 0 ? [] : Array.isArray(previous) ? previous.map(String) : [String(previous)];
	res.setHeader("set-cookie", [...existing, ...values]);
}
async function handleClean(req, res) {
	const names = authCookieNames(req);
	const authority = cookieState(req, null).host;
	const current = authority === "" ? "" : authCookieName(authority);
	const stale = names.filter((name) => name !== current).slice(0, 200);
	appendExpiryCookies(req, res, stale);
	log(`manual cleanup expired ${stale.length} stale cookie(s) on ${authority}`);
	sendJson(res, 200, {
		ok: true,
		cleaned: stale.length,
		remaining: Math.max(0, names.length - stale.length),
		host: authority
	});
}
/**
* Cookie 模块：writeHead 守卫（自动清理旧端口 Cookie）+ POST /clean（手动清理）。
* 守卫用 scope 作为 owner，随模块卸载自动还原，HMR 由 guard 内部 owner+代次机制处理。
*/
function cookieGuardModule() {
	return {
		id: "cookie-guard",
		resource: {
			routes: 1,
			patches: 1
		},
		setup(scope) {
			scope.effect(() => installWriteHeadGuard(scope), "writeHead guard");
		},
		routes: [{
			path: "/clean",
			method: "POST",
			action: true,
			handler: (req, res) => handleClean(req, res)
		}]
	};
}

// src/host/modules/header-limit/index.ts
/**
* 请求头上限模块：把 webServer.server.maxHeaderSize 提到 1 MB，
* 卸载时按 owner + 原值还原；owner 记在 runtime().server 上供 HMR 接管。
*/
function headerLimitModule() {
	return {
		id: "header-limit",
		resource: { patches: 1 },
		mount(webServer, scope) {
			const server = webServer?.server;
			if (server === void 0 || server === null) {
				log("webServer.server is not available; header limit not raised");
				return () => {};
			}
			try {
				const owner = scope;
				const previous = typeof server.maxHeaderSize === "number" ? server.maxHeaderSize : void 0;
				server.maxHeaderSize = MAX_HEADER_SIZE;
				runtime().server = {
					server,
					previous,
					owner
				};
				log(`maxHeaderSize ${String(previous)} -> ${String(server.maxHeaderSize)}`);
				return () => {
					const state = runtime();
					const current = state.server;
					if (current === null || current.owner !== owner) return;
					if (current.server.maxHeaderSize === 1048576) current.server.maxHeaderSize = current.previous;
					state.server = null;
				};
			} catch (error) {
				log(`raising header limit failed: ${errorMessage(error)}`);
				return () => {};
			}
		}
	};
}

// src/host/modules/status/index.ts
function statusOf(ctx, req) {
	return {
		ok: true,
		...cookieState(req, currentMaxHeaderSize()),
		...runtime().settings,
		capabilities: capabilitiesOf(ctx)
	};
}
/** 状态模块：GET /status，汇总 Cookie 概况、设置与运行能力。 */
function statusModule(ctx) {
	return {
		id: "status",
		resource: { routes: 1 },
		routes: [{
			path: "/status",
			method: "GET",
			handler: (req, res) => sendJson(res, 200, statusOf(ctx, req))
		}]
	};
}

// src/host/modules/settings/index.ts
function settingsBody() {
	const { autoClean, pluginsTab, sidebarEntry } = runtime().settings;
	return {
		ok: true,
		autoClean,
		pluginsTab,
		sidebarEntry
	};
}
async function handleSettings(req, res) {
	if (req.method === "GET") {
		sendJson(res, 200, settingsBody());
		return;
	}
	let payload = {};
	try {
		if (String(req.headers["content-type"] ?? "").includes("application/json")) payload = await readJsonBody(req);
	} catch (error) {
		sendJson(res, 400, {
			ok: false,
			error: errorMessage(error)
		});
		return;
	}
	try {
		const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "127.0.0.1"}`);
		for (const key of SETTING_KEYS) {
			const value = url.searchParams.get(key);
			if (value === "0" || value === "1") payload[key] = value === "1";
		}
	} catch {}
	const next = { ...runtime().settings };
	let changed = false;
	for (const key of SETTING_KEYS) {
		const value = payload[key];
		if (typeof value !== "boolean") continue;
		if (next[key] !== value) changed = true;
		next[key] = value;
	}
	if (!changed) {
		sendJson(res, 400, {
			ok: false,
			error: "no known setting provided"
		});
		return;
	}
	if (!next.pluginsTab && !next.sidebarEntry) {
		sendJson(res, 400, {
			ok: false,
			error: "标签页入口和侧栏入口至少保留一个"
		});
		return;
	}
	if (!saveSettings(next)) {
		sendJson(res, 500, {
			ok: false,
			error: "saving settings failed"
		});
		return;
	}
	runtime().settings = next;
	log(`settings saved: autoClean=${next.autoClean} pluginsTab=${next.pluginsTab} sidebarEntry=${next.sidebarEntry}`);
	sendJson(res, 200, settingsBody());
}
/** 设置模块：GET/POST /settings，含旧版查询串兼容与「至少保留一个入口」约束。 */
function settingsModule() {
	return {
		id: "settings",
		resource: { routes: 1 },
		routes: [{
			path: "/settings",
			method: "GET",
			handler: (req, res) => handleSettings(req, res)
		}, {
			path: "/settings",
			method: "POST",
			action: true,
			handler: (req, res) => handleSettings(req, res)
		}]
	};
}

// src/host/modules/hot-reload/index.ts
async function handleReload(ctx, req, res) {
	try {
		const { required, result } = await hotReload(ctx);
		const warnings = Array.isArray(result?.warnings) ? result.warnings.length : 0;
		const pending = Array.isArray(result?.pending) ? result.pending.length : 0;
		const reason = typeof result?.restartReason === "string" ? result.restartReason : null;
		log(`hot reload completed: entries=${required.length} warnings=${warnings} pending=${pending}${reason === null ? "" : ` restart=${reason}`}`);
		const body = {
			ok: true,
			entries: required.length,
			warnings,
			pending,
			restartReason: reason
		};
		sendJson(res, 200, body);
	} catch (error) {
		const message = errorMessage(error);
		log(`hot reload failed: ${message}`);
		sendJson(res, 500, {
			ok: false,
			error: message
		});
	}
}
/** 热重载模块：POST /reload。仅在 HMR 可用时激活。 */
function hotReloadModule(ctx) {
	return {
		id: "hot-reload",
		resource: { routes: 1 },
		routes: [{
			path: "/reload",
			method: "POST",
			action: true,
			handler: (req, res) => handleReload(ctx, req, res)
		}]
	};
}

// src/host/restart.ts
function vbsString(value) {
	return `"${value.replace(/"/g, "\"\"")}"`;
}
/** 生成 Windows 重启 helper（VBScript，启动时不闪黑框）。 */
function buildWindowsRestartScript({ helperLog, exe, image }) {
	return [
		"Option Explicit",
		"Dim sh, fso, logPath, exePath, imageName",
		"Set sh = CreateObject(\"WScript.Shell\")",
		"Set fso = CreateObject(\"Scripting.FileSystemObject\")",
		`logPath = ${vbsString(helperLog)}`,
		`exePath = ${vbsString(exe)}`,
		`imageName = ${vbsString(image)}`,
		"Sub Log(message)",
		"  On Error Resume Next",
		"  Dim file",
		"  Set file = fso.OpenTextFile(logPath, 8, True)",
		"  file.WriteLine Now & \" \" & message",
		"  file.Close",
		"End Sub",
		"Log \"helper start\"",
		"sh.Run \"taskkill /IM \"\"\" & imageName & \"\"\" /F\", 0, True",
		"Log \"taskkill returned\"",
		"WScript.Sleep 1200",
		"sh.Run \"\"\"\" & exePath & \"\"\"\", 1, False",
		"Log \"start issued\"",
		""
	];
}
function shellQuote(value) {
	return `'${value.replace(/'/g, `'\\''`)}'`;
}
/** macOS 的 exe 在 Foo.app/Contents/MacOS/Foo，重启时应打开整个 .app。 */
function macAppBundle(exe) {
	const at = exe.lastIndexOf(".app/Contents/MacOS/");
	return at === -1 ? null : exe.slice(0, at + 4);
}
/** 生成 macOS / Linux 重启 helper（POSIX sh）。 */
function buildPosixRestartScript({ helperLog, exe, pid, platform }) {
	const launch = platform === "darwin" ? `open -n ${shellQuote(macAppBundle(exe) ?? exe)} >/dev/null 2>&1 || true` : [
		"if command -v setsid >/dev/null 2>&1; then",
		`  setsid ${shellQuote(exe)} >/dev/null 2>&1 &`,
		"else",
		`  nohup ${shellQuote(exe)} >/dev/null 2>&1 &`,
		"fi"
	].join("\n");
	return [
		"#!/bin/sh",
		`LOG=${shellQuote(helperLog)}`,
		`log() { printf '%s %s\\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$1" >> "$LOG"; }`,
		`log 'helper start (pid ${pid})'`,
		"sleep 1.2",
		`kill -TERM ${pid} 2>/dev/null || true`,
		"log \"terminate sent\"",
		"sleep 1.5",
		launch,
		"log \"start issued\"",
		""
	];
}
/** 每次重启都会生成新脚本，顺手清掉旧的，避免长期累积。 */
function pruneHelpers(dir) {
	try {
		for (const entry of readdirSync(dir)) {
			if (!/^restart-.*\.(vbs|sh)$/i.test(entry)) continue;
			try {
				unlinkSync(join(dir, entry));
			} catch {}
		}
	} catch {}
}
function helperEnvironment() {
	const env = { ...process.env };
	delete env.ELECTRON_RUN_AS_NODE;
	delete env.ELECTRON_NO_ATTACH_CONSOLE;
	return env;
}
/**
* 退出并重新启动客户端。
*
* - Windows：写 UTF-16LE + BOM 的 VBScript，由 wscript 隐藏执行；
* - macOS / Linux：写 POSIX sh 脚本，先结束父进程（桌面主进程），再重新拉起应用；
* - Web 版（普通 Node 进程）：不支持自动重启，由调用方引导用户手动重启。
*/
function restartApp() {
	const support = restartSupport();
	if (!support.supported) throw new Error("当前环境不支持自动重启，请手动重启客户端或服务");
	const exe = process.execPath;
	const image = basename(exe);
	const dir = restartDir();
	mkdirSync(dir, { recursive: true });
	const helperLog = join(dir, "restart-events.log");
	pruneHelpers(dir);
	if (support.method === "vbs") {
		const script = join(dir, `restart-${process.pid}.vbs`);
		const lines = buildWindowsRestartScript({
			helperLog,
			exe,
			image
		});
		writeFileSync(script, `\uFEFF${lines.join("\r\n")}`, "utf16le");
		const child = spawn("wscript.exe", [script], {
			detached: true,
			stdio: "ignore",
			windowsHide: true,
			env: helperEnvironment()
		});
		child.on("error", (error) => log(`restart helper failed: ${errorMessage(error)}`));
		child.unref();
		log(`restart helper scheduled: ${script} (exe ${exe})`);
		return {
			method: "vbs",
			script
		};
	}
	const platform = process.platform === "darwin" ? "darwin" : "linux";
	const script = join(dir, `restart-${process.pid}.sh`);
	const lines = buildPosixRestartScript({
		helperLog,
		exe,
		image,
		pid: process.ppid,
		platform
	});
	writeFileSync(script, `${lines.join("\n")}\n`, "utf8");
	chmodSync(script, 448);
	const child = spawn("/bin/sh", [script], {
		detached: true,
		stdio: "ignore",
		env: helperEnvironment()
	});
	child.on("error", (error) => log(`restart helper failed: ${errorMessage(error)}`));
	child.unref();
	log(`restart helper scheduled: ${script} (exe ${exe}, platform ${platform})`);
	return {
		method: "posix",
		script
	};
}

// src/host/modules/restart/index.ts
async function handleRestart(req, res) {
	try {
		restartApp();
	} catch (error) {
		const message = errorMessage(error);
		log(`restart scheduling failed: ${message}`);
		sendJson(res, 501, {
			ok: false,
			error: message
		});
		return;
	}
	sendJson(res, 200, { ok: true });
}
/** 重启模块：POST /restart。仅在桌面运行时（支持自动重启）时才有意义。 */
function restartModule() {
	return {
		id: "restart",
		resource: { routes: 1 },
		routes: [{
			path: "/restart",
			method: "POST",
			action: true,
			handler: (req, res) => handleRestart(req, res)
		}]
	};
}

// src/host/registry.ts
/**
* host 模块的静态注册表——**唯一「每加一个功能就加一行」的数据文件**。
*
* 顺序即激活顺序：bootstrap 必须最先（加载设置）。
* 新增功能：在 modules/ 下新建目录并导出 DshClientKitModule，然后在这里加一行。
*/
function hostModules(ctx) {
	return [
		bootstrapModule(ctx),
		cookieGuardModule(),
		headerLimitModule(),
		statusModule(ctx),
		settingsModule(),
		hotReloadModule(ctx),
		restartModule()
	];
}

// src/host/index.ts
const name = HOST_NAME;
const inject = ["webServer"];
/** host 组合根：创建内核、注册模块、等 webServer 就绪后挂载；模块增删改 registry.ts。 */
function apply(ctx) {
	try {
		const boot = bootHost({ modules: hostModules(ctx) });
		ctx.inject?.(["webServer"], (webCtx) => {
			const webServer = webCtx.webServer;
			try {
				if (webServer !== void 0 && typeof webServer.register === "function") boot.mount(webServer);
				else log("webServer.register is not available; action routes not registered");
			} catch (error) {
				log(`mounting modules failed: ${errorMessage(error)}`);
			}
		});
		ctx.effect?.(() => () => boot.dispose(), "client-kit: modules");
	} catch (error) {
		log(`plugin init failed: ${errorMessage(error)}`);
	}
}

export { apply, inject, name };