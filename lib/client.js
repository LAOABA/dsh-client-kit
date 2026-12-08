/**
 * dsh-client-kit v1.0.1
 * DeepSeek Harness 插件：清理旧端口 dsh-auth Cookie、提高请求头上限、热重载与重启，并管理标签页和侧栏入口。
 * @author LAOABA
 * @license MIT
 * @homepage https://github.com/LAOABA/dsh-client-kit
 */
window.__ModuleLoader__.load({ id: "dsh-client-kit", factory: (require) => {

var module = { exports: {} }; var exports = module.exports;
Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
let react = require("react");
let react_jsx_runtime = require("react/jsx-runtime");

// src/shared/types.ts
const DEFAULT_SETTINGS = Object.freeze({
	autoClean: true,
	pluginsTab: true,
	sidebarEntry: false
});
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

// src/client/api.ts
const BASE = "/dsh-client-kit";
const ACTION_HEADERS = { "x-dsh-client-kit": "1" };
async function request(path, init = {}) {
	const response = await fetch(BASE + path, {
		cache: "no-store",
		credentials: "same-origin",
		...init
	});
	let data = null;
	try {
		data = await response.json();
	} catch {
		data = null;
	}
	const record = data !== null && typeof data === "object" ? data : null;
	if (!response.ok || record === null || record.ok !== true) {
		const message = typeof record?.error === "string" ? record.error : `HTTP ${response.status}`;
		throw new Error(message);
	}
	return data;
}
function messageOf(error) {
	return error instanceof Error ? error.message : String(error);
}
/**
* 设置的单一来源：标签页、侧栏面板、已安装页里的配置都读同一份，
* 任意一处保存后其它地方立即同步。
*/
function createSettingsApi(onChange) {
	let value = normalizeSettings(null);
	const listeners = /* @__PURE__ */ new Set();
	const emit = () => {
		for (const listener of [...listeners]) try {
			listener();
		} catch {}
	};
	const replace = (next) => {
		value = {
			...value,
			...normalizeSettings(next)
		};
		try {
			onChange();
		} catch {}
		emit();
	};
	return {
		get: () => value,
		subscribe(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		async refresh() {
			replace(await request("/settings"));
			return value;
		},
		async save(patch) {
			const data = await request("/settings", {
				method: "POST",
				headers: {
					...ACTION_HEADERS,
					"content-type": "application/json"
				},
				body: JSON.stringify(patch)
			});
			replace(data);
			return value;
		}
	};
}

// src/shared/identity.ts
/**
* 插件身份与线协议常量的单一来源。
* Host 与客户端都从这里取，避免 `'/dsh-client-kit'`、`'x-dsh-client-kit'` 各写一遍。
*/
/** 包名，也是 cordis 组件 id 与客户端 bundle id。 */
const PACKAGE_NAME = "dsh-client-kit";
/** 面板 / 侧栏入口的显示名。 */
const PANEL_LABEL = "客户端工具箱";

// src/client/styles.ts
const COLORS = {
	clean: "#2563eb",
	refresh: "#0f766e",
	hot: "#4f46e5",
	restart: "#dc2626",
	auto: "#16a34a"
};
const CARD_STYLE = {
	display: "grid",
	gap: 16,
	maxWidth: 780,
	padding: "20px 22px",
	border: "1px solid var(--dsh-color-border, rgba(127,127,127,0.28))",
	borderRadius: 12,
	background: "var(--dsh-color-surface, Canvas)",
	color: "var(--dsh-color-text, inherit)"
};
const TITLE_STYLE = {
	margin: 0,
	fontSize: 19,
	fontWeight: 650,
	lineHeight: 1.3
};
const DESC_STYLE = {
	margin: 0,
	fontSize: 13,
	lineHeight: 1.65,
	color: "var(--dsh-color-text-secondary, inherit)",
	opacity: .85
};
const ACTIONS_STYLE = {
	display: "flex",
	flexWrap: "wrap",
	gap: 10,
	alignItems: "center"
};
const GRID_STYLE = {
	display: "grid",
	gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
	gap: "10px 18px",
	margin: 0,
	padding: "14px 16px",
	border: "1px solid var(--dsh-color-border, rgba(127,127,127,0.22))",
	borderRadius: 9,
	background: "var(--dsh-color-surface-hover, rgba(127,127,127,0.06))"
};
const ROW_STYLE = {
	display: "grid",
	gap: 3,
	minWidth: 0
};
const LABEL_STYLE = {
	fontSize: 12,
	opacity: .7
};
const VALUE_STYLE = {
	fontSize: 13,
	fontWeight: 550,
	overflowWrap: "anywhere"
};
const HELP_BOX_STYLE = {
	display: "grid",
	gap: 8,
	margin: 0,
	padding: "12px 14px",
	border: "1px solid var(--dsh-color-border, rgba(127,127,127,0.2))",
	borderRadius: 9,
	background: "var(--dsh-color-surface-hover, rgba(127,127,127,0.045))"
};
const HELP_ROW_STYLE = {
	display: "grid",
	gridTemplateColumns: "10px 92px minmax(0, 1fr)",
	gap: 10,
	alignItems: "start",
	fontSize: 12.5,
	lineHeight: 1.55
};
const NOTICE_STYLE = {
	margin: 0,
	padding: "8px 11px",
	borderRadius: 7,
	fontSize: 13,
	lineHeight: 1.5,
	whiteSpace: "pre-wrap",
	wordBreak: "break-word"
};
const ENTRY_BOX_STYLE = {
	display: "grid",
	gap: 10,
	padding: "12px 14px",
	border: "1px solid var(--dsh-color-border, rgba(127,127,127,0.22))",
	borderRadius: 9
};
const ENTRY_HEADER_STYLE = {
	display: "flex",
	alignItems: "center",
	justifyContent: "space-between",
	gap: 12,
	width: "100%",
	padding: 0,
	border: "none",
	background: "transparent",
	color: "inherit",
	cursor: "pointer",
	textAlign: "left"
};
const ENTRY_ROW_STYLE = {
	display: "flex",
	flexWrap: "wrap",
	gap: "10px 16px",
	alignItems: "center",
	justifyContent: "space-between",
	padding: "10px 12px",
	border: "1px solid var(--dsh-color-border, rgba(127,127,127,0.18))",
	borderRadius: 8,
	background: "var(--dsh-color-surface-hover, rgba(127,127,127,0.045))"
};
const TOUCH_TARGET = {
	minHeight: 40,
	touchAction: "manipulation"
};

// src/client/components/controls.tsx
function StatusRow({ label, value }) {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		style: ROW_STYLE,
		children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
			style: LABEL_STYLE,
			children: label
		}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
			style: VALUE_STYLE,
			children: value
		})]
	});
}
function Switch({ on, label, disabled, onClick }) {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
		type: "button",
		role: "switch",
		"aria-checked": on,
		"aria-label": label,
		disabled,
		onClick,
		style: {
			position: "relative",
			flex: "0 0 auto",
			width: 46,
			height: 28,
			padding: 0,
			border: "none",
			borderRadius: 999,
			background: on ? COLORS.auto : "rgba(127,127,127,0.38)",
			cursor: disabled ? "default" : "pointer",
			opacity: disabled ? .6 : 1,
			transition: "background 0.16s ease",
			touchAction: "manipulation"
		},
		children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { style: {
			position: "absolute",
			top: 4,
			left: on ? 22 : 4,
			width: 20,
			height: 20,
			borderRadius: "50%",
			background: "#fff",
			boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
			transition: "left 0.16s ease"
		} })
	});
}
function Segmented({ label, value, options, disabled, onChange }) {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
		role: "group",
		"aria-label": label,
		style: {
			display: "inline-flex",
			flex: "0 0 auto",
			gap: 2,
			padding: 2,
			border: "1px solid var(--dsh-color-border, rgba(127,127,127,0.28))",
			borderRadius: 8,
			background: "rgba(127,127,127,0.08)"
		},
		children: options.map((option) => {
			const selected = value === option.value;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
				type: "button",
				"aria-pressed": selected,
				disabled,
				onClick: () => {
					if (!selected) onChange(option.value);
				},
				style: {
					minWidth: 52,
					minHeight: 34,
					padding: "4px 10px",
					border: "none",
					borderRadius: 6,
					background: selected ? "var(--dsh-color-surface, Canvas)" : "transparent",
					color: "inherit",
					boxShadow: selected ? "0 1px 2px rgba(0,0,0,0.16)" : "none",
					fontSize: 12.5,
					fontWeight: selected ? 650 : 500,
					cursor: disabled ? "default" : "pointer",
					opacity: disabled ? .55 : selected ? 1 : .72,
					touchAction: "manipulation"
				},
				children: option.label
			}, String(option.value));
		})
	});
}

// src/client/components/EntrySettings.tsx
function EntrySettings({ settings, busy, onToggle }) {
	const [open, setOpen] = (0, react.useState)(false);
	const row = (key, title, description) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		style: ENTRY_ROW_STYLE,
		children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
			style: {
				display: "grid",
				gap: 2,
				flex: "1 1 240px",
				minWidth: 0
			},
			children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				style: {
					fontSize: 13,
					fontWeight: 600
				},
				children: title
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				style: {
					...DESC_STYLE,
					fontSize: 12
				},
				children: description
			})]
		}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Segmented, {
			label: title,
			value: settings[key],
			disabled: busy !== null,
			onChange: (next) => onToggle(key, next),
			options: [{
				value: false,
				label: "不显示"
			}, {
				value: true,
				label: "显示"
			}]
		})]
	});
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
		style: ENTRY_BOX_STYLE,
		"aria-label": "入口设置",
		children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
			type: "button",
			onClick: () => setOpen((value) => !value),
			"aria-expanded": open,
			style: ENTRY_HEADER_STYLE,
			children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				style: {
					display: "grid",
					gap: 2,
					minWidth: 0
				},
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					style: {
						fontSize: 13,
						fontWeight: 600
					},
					children: "入口设置"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					style: {
						...DESC_STYLE,
						fontSize: 12
					},
					children: "侧栏入口与标签页入口，点击展开或收起。"
				})]
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				"aria-hidden": "true",
				style: {
					flex: "0 0 auto",
					fontSize: 18,
					lineHeight: 1,
					opacity: .7,
					transform: open ? "rotate(90deg)" : "none",
					transition: "transform 0.16s ease"
				},
				children: "›"
			})]
		}), open ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
			style: {
				display: "grid",
				gap: 10
			},
			children: [
				row("pluginsTab", "标签页入口", "在插件页「已安装」旁显示「客户端工具箱」标签页。"),
				row("sidebarEntry", "侧栏入口", "在侧栏「插件」下方显示客户端工具箱。设置里的入口不变。"),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					style: {
						...DESC_STYLE,
						fontSize: 12,
						margin: 0
					},
					children: "两个入口至少保留一个；关闭标签页前请先打开侧栏入口。"
				})
			]
		}) : null]
	});
}

// src/client/components/Panel.tsx
const LEGEND = [
	{
		key: "clean",
		label: "清理旧端口",
		text: "让当前请求携带的旧端口 dsh-auth-* Cookie 立即过期，保留正在使用的那个；不影响其他 Cookie 和账号。"
	},
	{
		key: "refresh",
		label: "刷新状态",
		text: "只重新读取下面的统计信息（地址、Cookie 数量、请求头大小），不会重载页面，也不会重新加载插件。"
	},
	{
		key: "hot",
		label: "热重载",
		text: "通过 HMR 热替换已改动的宿主插件代码，再重建整个页面；会话和后台任务继续运行。HMR 不可用或替换失败时会说明原因，可改用重启。"
	},
	{
		key: "restart",
		label: "重启",
		text: "退出并重新启动客户端，让插件代码和设置完全生效；进行中的会话可能会中断。Web 版不支持自动重启。"
	}
];
function buttonStyle(key, disabled) {
	return {
		...TOUCH_TARGET,
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		padding: "0 15px",
		border: "1px solid transparent",
		borderRadius: 8,
		background: COLORS[key],
		color: "#fff",
		fontSize: 13,
		fontWeight: 600,
		cursor: disabled ? "default" : "pointer",
		opacity: disabled ? .5 : 1,
		boxShadow: "0 1px 2px rgba(0,0,0,0.12)"
	};
}
function formatBytes(value) {
	if (typeof value !== "number" || !Number.isFinite(value)) return "—";
	if (value < 1024) return `${value} B`;
	if (value < 1048576) return `${(value / 1024).toFixed(1)} KB`;
	return `${(value / 1048576).toFixed(2)} MB`;
}
function PanelView({ api, compact = false, showHeader = true }) {
	const settings = useSettings(api);
	const [state, setState] = (0, react.useState)(null);
	const [busy, setBusy] = (0, react.useState)(null);
	const [notice, setNotice] = (0, react.useState)(null);
	const alive = (0, react.useRef)(true);
	(0, react.useEffect)(() => {
		alive.current = true;
		return () => {
			alive.current = false;
		};
	}, []);
	const load = (0, react.useCallback)(async (announce) => {
		try {
			const data = await request("/status");
			if (!alive.current) return;
			setState(data);
			if (announce) setNotice({
				kind: "ok",
				text: "状态已刷新。"
			});
		} catch (error) {
			if (!alive.current) return;
			setNotice({
				kind: "error",
				text: `读取状态失败：${messageOf(error)}`
			});
		}
	}, []);
	(0, react.useEffect)(() => {
		load(false);
		api.refresh().catch(() => {});
	}, [api, load]);
	const onClean = async () => {
		if (busy !== null) return;
		setBusy("clean");
		setNotice(null);
		try {
			const data = await request("/clean", {
				method: "POST",
				headers: ACTION_HEADERS
			});
			if (!alive.current) return;
			setNotice({
				kind: "ok",
				text: data.cleaned > 0 ? `已清理 ${data.cleaned} 个旧端口 Cookie，当前保留 ${data.remaining} 个。` : "没有需要清理的旧端口 Cookie。"
			});
			await load(false);
		} catch (error) {
			if (!alive.current) return;
			setNotice({
				kind: "error",
				text: `清理失败：${messageOf(error)}`
			});
		} finally {
			if (alive.current) setBusy(null);
		}
	};
	const onRefresh = async () => {
		if (busy !== null) return;
		setBusy("refresh");
		setNotice(null);
		await load(true);
		if (alive.current) setBusy(null);
	};
	const onHotReload = async () => {
		if (busy !== null) return;
		if (!(typeof window.confirm !== "function" ? true : window.confirm("热重载会替换已改动的插件代码并重新加载界面，输入框里未发送的附件草稿可能会丢失。继续吗？"))) return;
		setBusy("hot");
		setNotice({
			kind: "ok",
			text: "正在热替换插件代码…"
		});
		try {
			const data = await request("/reload", {
				method: "POST",
				headers: ACTION_HEADERS
			});
			if (!alive.current) return;
			if (data.pending > 0 || data.restartReason !== null) {
				setBusy(null);
				setNotice({
					kind: "error",
					text: data.restartReason ? `插件已重组，但仍有改动需要重启才能完全生效（${data.restartReason}）。请点击「重启」。` : `插件已重组，仍有 ${data.pending} 个条目等待激活。请点击「重启」，避免界面重新加载失败。`
				});
				return;
			}
			setNotice({
				kind: "ok",
				text: data.warnings > 0 ? `插件已热替换，有 ${data.warnings} 条警告，正在重建界面…` : "插件已热替换，正在重建界面…"
			});
			window.setTimeout(() => window.location.reload(), 1500);
		} catch (error) {
			if (!alive.current) return;
			setBusy(null);
			setNotice({
				kind: "error",
				text: `热重载失败：${messageOf(error)}。可以改用「重启」。`
			});
		}
	};
	const onRestart = async () => {
		if (busy !== null) return;
		if (state?.capabilities.restart !== true) {
			setNotice({
				kind: "error",
				text: "当前环境不支持自动重启，请手动重启客户端或服务。"
			});
			return;
		}
		if (!(typeof window.confirm !== "function" ? true : window.confirm("确定要重启 DeepSeek Harness 吗？正在进行的会话可能会中断。"))) return;
		setBusy("restart");
		setNotice({
			kind: "ok",
			text: "正在重启，请稍候…"
		});
		try {
			await request("/restart", {
				method: "POST",
				headers: ACTION_HEADERS
			});
		} catch (error) {
			if (!alive.current) return;
			setBusy(null);
			setNotice({
				kind: "error",
				text: `重启失败：${messageOf(error)}`
			});
		}
	};
	const saveSetting = async (key, next, messages) => {
		if (busy !== null) return;
		if (key !== "autoClean" && next === false) {
			if (!(key === "pluginsTab" ? settings.sidebarEntry : settings.pluginsTab)) {
				setNotice({
					kind: "error",
					text: "标签页入口和侧栏入口至少保留一个。"
				});
				return;
			}
		}
		setBusy(key);
		setNotice(null);
		try {
			await api.save({ [key]: next });
			if (!alive.current) return;
			setNotice({
				kind: "ok",
				text: next ? messages.on : messages.off
			});
		} catch (error) {
			if (!alive.current) return;
			setNotice({
				kind: "error",
				text: `设置失败：${messageOf(error)}`
			});
		} finally {
			if (alive.current) setBusy(null);
		}
	};
	const onToggleEntry = (key, next) => {
		if (key === "pluginsTab") {
			saveSetting(key, next, {
				on: "已显示标签页入口。",
				off: "已隐藏标签页入口。"
			});
			return;
		}
		if (key === "sidebarEntry") saveSetting(key, next, {
			on: "已显示侧栏入口，可在侧栏「插件」下方打开。",
			off: "已隐藏侧栏入口。"
		});
	};
	const onToggleAutoClean = () => {
		saveSetting("autoClean", !settings.autoClean, {
			on: "已开启启动时自动清理。",
			off: "已关闭启动时自动清理，仍可手动清理。"
		});
	};
	const stale = state?.stale ?? null;
	const hint = stale === null ? null : stale > 0 ? `发现 ${stale} 个旧端口 Cookie，建议清理。` : "当前没有旧端口 Cookie。";
	const hotReloadAvailable = state?.capabilities.hotReload !== false;
	const restartAvailable = state?.capabilities.restart === true;
	const noticeStyle = notice === null ? void 0 : {
		...NOTICE_STYLE,
		color: notice.kind === "error" ? "#b91c1c" : "inherit",
		background: notice.kind === "error" ? "rgba(220, 38, 38, 0.1)" : "rgba(22, 163, 74, 0.1)"
	};
	const cardStyle = compact ? {
		...CARD_STYLE,
		maxWidth: "100%",
		padding: "16px 18px"
	} : CARD_STYLE;
	const environment = state === null ? "—" : `${state.capabilities.desktop ? "桌面客户端" : "Web 服务"} · ${state.capabilities.platform}`;
	const actions = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
		style: ACTIONS_STYLE,
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
				type: "button",
				style: buttonStyle("clean", busy !== null),
				disabled: busy !== null,
				onClick: () => void onClean(),
				children: busy === "clean" ? "正在清理…" : "清理旧端口"
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
				type: "button",
				style: buttonStyle("refresh", busy !== null),
				disabled: busy !== null,
				onClick: () => void onRefresh(),
				children: busy === "refresh" ? "正在刷新…" : "刷新状态"
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
				type: "button",
				style: buttonStyle("hot", busy !== null || !hotReloadAvailable),
				disabled: busy !== null || !hotReloadAvailable,
				onClick: () => void onHotReload(),
				title: hotReloadAvailable ? void 0 : "HMR 不可用，请改用重启",
				children: busy === "hot" ? "正在热重载…" : "热重载"
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
				type: "button",
				style: buttonStyle("restart", busy !== null || !restartAvailable),
				disabled: busy !== null || !restartAvailable,
				onClick: () => void onRestart(),
				title: restartAvailable ? void 0 : "当前环境不支持自动重启，请手动重启客户端或服务",
				children: busy === "restart" ? "正在重启…" : "重启"
			})
		]
	});
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
		style: cardStyle,
		"aria-label": "客户端工具箱",
		children: [
			showHeader ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					display: "grid",
					gap: 7
				},
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
					style: TITLE_STYLE,
					children: "客户端工具箱"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					style: DESC_STYLE,
					children: "DSH 每次以随机本地端口启动都会写入一个新的 dsh-auth Cookie。旧端口 Cookie 长期累积会让请求头超过上限，导致启动时提示 Web authentication failed。"
				})]
			}) : null,
			actions,
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				style: HELP_BOX_STYLE,
				"aria-label": "按钮说明",
				children: LEGEND.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: HELP_ROW_STYLE,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { style: {
							width: 9,
							height: 9,
							marginTop: 5,
							borderRadius: "50%",
							background: COLORS[item.key]
						} }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: { fontWeight: 600 },
							children: item.label
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: { opacity: .82 },
							children: item.text
						})
					]
				}, item.key))
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)(EntrySettings, {
				settings,
				busy,
				onToggle: onToggleEntry
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					display: "flex",
					flexWrap: "wrap",
					gap: "10px 14px",
					alignItems: "flex-start",
					padding: "12px 14px",
					border: "1px solid var(--dsh-color-border, rgba(127,127,127,0.22))",
					borderRadius: 9
				},
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Switch, {
					on: settings.autoClean,
					label: "启动时自动清理",
					disabled: busy !== null,
					onClick: onToggleAutoClean
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: {
						display: "grid",
						gap: 2,
						flex: "1 1 260px",
						minWidth: 0
					},
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						style: {
							fontSize: 13,
							fontWeight: 600
						},
						children: "启动时自动清理旧端口"
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						style: {
							...DESC_STYLE,
							fontSize: 12
						},
						children: "每次启动写入新 Cookie 时，自动让其它端口的 dsh-auth-* 过期。关闭后仍有 1 MB 请求头上限保护，也可以随时手动清理。"
					})]
				})]
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dl", {
				style: GRID_STYLE,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StatusRow, {
						label: "当前地址",
						value: state === null ? "读取中…" : state.host || "—"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StatusRow, {
						label: "当前会话 Cookie",
						value: state === null ? "—" : state.currentCookie ? "有效" : "未找到"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StatusRow, {
						label: "旧端口 Cookie",
						value: state === null ? "—" : `${state.stale} 个`
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StatusRow, {
						label: "dsh-auth Cookie 总数",
						value: state === null ? "—" : `${state.total} 个`
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StatusRow, {
						label: "Cookie 请求头大小",
						value: state === null ? "—" : formatBytes(state.headerBytes)
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StatusRow, {
						label: "HTTP 头上限",
						value: state === null ? "—" : formatBytes(state.maxHeaderSize)
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StatusRow, {
						label: "插件热重载",
						value: state === null ? "—" : state.capabilities.hotReload ? "可用" : "不可用"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StatusRow, {
						label: "运行环境",
						value: environment
					})
				]
			}),
			hint === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				style: {
					...DESC_STYLE,
					margin: 0
				},
				children: hint
			}),
			notice === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				style: noticeStyle,
				role: "status",
				"aria-live": "polite",
				children: notice.text
			})
		]
	});
}
function useSettings(api) {
	const [value, setValue] = (0, react.useState)(api.get);
	(0, react.useEffect)(() => {
		let active = true;
		const update = () => {
			if (active) setValue(api.get());
		};
		update();
		const off = api.subscribe(update);
		return () => {
			active = false;
			off();
		};
	}, [api]);
	return value;
}

// src/client/modules/status-panel/index.tsx
/**
* 状态面板模块：负责插件页标签（可关闭）与已安装页的「配置」卡片。
* 两处渲染同一个 PanelView，设置由 settings 服务驱动。
*/
function statusPanelModule({ api }) {
	return {
		id: "status-panel",
		slots: [{
			name: "plugins.tab",
			id: PACKAGE_NAME,
			order: 20,
			label: PANEL_LABEL,
			inject: "plugins.tab",
			enabled: (settings) => settings.pluginsTab !== false,
			render: () => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PanelView, { api })
		}, {
			name: "plugins.bundle.config",
			key: PACKAGE_NAME,
			inject: "plugins.bundle.config",
			render: (owner) => owner?.view === "summary" ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PanelView, {
				api,
				showHeader: false
			})
		}]
	};
}

// src/client/components/CookieIcon.tsx
/** 与插件列表图标一致的饼干：缺口表示旧端口 Cookie 已被清掉。 */
function CookieIcon({ size = 16, active = false }) {
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
		width: size,
		height: size,
		viewBox: "0 0 24 24",
		fill: "none",
		"aria-hidden": "true",
		style: {
			display: "block",
			opacity: active ? 1 : .72
		},
		children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
			d: "M15.5 3.7A9 9 0 1 0 20.3 8.5 4.5 4.5 0 0 1 15.5 3.7Z",
			stroke: "currentColor",
			strokeWidth: 1.7,
			strokeLinejoin: "round"
		}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("g", {
			fill: "currentColor",
			children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
					cx: 8.9,
					cy: 9.2,
					r: 1.25
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
					cx: 14,
					cy: 11.8,
					r: 1.25
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
					cx: 9.6,
					cy: 15,
					r: 1.25
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
					cx: 14.3,
					cy: 16.2,
					r: 1.05
				})
			]
		})]
	});
}

// src/client/modules/sidebar-entry/index.tsx
/**
* 侧栏入口模块：侧栏行（饼干图标）+ 对应的紧凑面板。
* 设置关闭时先让宿主关闭当前面板，再注销行与面板，避免残留空面板。
*/
function sidebarEntryModule({ api, getLayout }) {
	const close = () => {
		try {
			if ((getLayout()?.panelInfo?.getSnapshot?.() ?? null)?.activePanelId === "dsh-client-kit") getLayout()?.selectPanel?.(null);
		} catch {}
	};
	return {
		id: "sidebar-entry",
		slots: [{
			name: "main",
			key: PACKAGE_NAME,
			label: PANEL_LABEL,
			inject: "sidebar.panellist",
			enabled: (settings) => settings.sidebarEntry === true,
			render: () => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				style: { padding: "4px 2px 24px" },
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PanelView, {
					api,
					compact: true
				})
			})
		}, {
			name: "sidebar.panellist",
			id: PACKAGE_NAME,
			order: 5,
			label: PANEL_LABEL,
			inject: "sidebar.panellist",
			enabled: (settings) => settings.sidebarEntry === true,
			onDisable: close,
			render: (owner) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CookieIcon, {
				size: typeof owner?.size === "number" ? owner.size : 16,
				active: owner?.active === true
			})
		}]
	};
}

// src/client/registry.ts
/**
* client 模块的静态注册表——唯一「加一个 UI 功能就加一行」的数据文件。
*/
function clientModules(services) {
	return [statusPanelModule(services), sidebarEntryModule(services)];
}

// src/client/kernel/boot.ts
const CLEANUP_KEY = "__dshClientKitCleanup__";
function asDisposer(value) {
	return typeof value === "function" ? value : () => {};
}
function registerSlot(ctx, options, decl) {
	try {
		return asDisposer(ctx.slots.register(options, (owner) => decl.render(owner)));
	} catch (error) {
		console.warn("[dsh-client-kit] slot registration failed:", options.name, error);
		return () => {};
	}
}
function optionsOf(decl) {
	return {
		name: decl.name,
		id: decl.id,
		key: decl.key,
		order: decl.order,
		label: decl.label
	};
}
/**
* 客户端内核：接管 window 上的旧清理钩子、创建共享设置源、按模块声明的 slot 注册并随设置联动。
* 模块不直接碰 ctx.slots——只声明 slot；内核负责 inject 门控与启停同步。
*/
function bootClient(ctx) {
	const holder = window;
	const previous = holder[CLEANUP_KEY];
	if (typeof previous === "function") try {
		previous();
	} catch {}
	const pendings = [];
	let layout = null;
	let disposed = false;
	const api = createSettingsApi(() => syncAll());
	const services = {
		api,
		getLayout: () => layout
	};
	function apply(pending) {
		const enabled = pending.decl.enabled ? pending.decl.enabled(api.get()) : true;
		if (enabled && pending.dispose === null) pending.dispose = registerSlot(ctx, optionsOf(pending.decl), pending.decl);
		else if (!enabled && pending.dispose !== null) {
			const stop = pending.dispose;
			pending.dispose = null;
			pending.decl.onDisable?.();
			stop();
		}
	}
	function syncAll() {
		if (disposed) return;
		for (const pending of pendings) if (pending.ready) apply(pending);
	}
	for (const module of clientModules(services)) for (const decl of module.slots ?? []) {
		const pending = {
			decl,
			ready: decl.inject === void 0,
			dispose: null
		};
		pendings.push(pending);
		if (decl.inject !== void 0) ctx.slots.inject(decl.inject, () => {
			pending.ready = true;
			apply(pending);
		});
		else apply(pending);
	}
	function cleanup() {
		if (disposed) return;
		disposed = true;
		for (let index = pendings.length - 1; index >= 0; index -= 1) {
			const pending = pendings[index];
			if (pending.dispose !== null) {
				const stop = pending.dispose;
				pending.dispose = null;
				stop();
			}
		}
		const win = window;
		if (win[CLEANUP_KEY] === cleanup) delete win[CLEANUP_KEY];
	}
	holder[CLEANUP_KEY] = cleanup;
	ctx.inject(["layout"], (scoped) => {
		layout = scoped.layout ?? null;
	});
	ctx.effect(() => () => cleanup(), "dsh-client-kit: entries");
	api.refresh().catch(() => {});
}

// src/client/index.tsx
const name = PACKAGE_NAME;
const inject = ["slots"];
/** 客户端组合根：交给内核启动；UI 功能在 registry.ts 增删。 */
function apply(ctx) {
	bootClient(ctx);
}

exports.apply = apply;
exports.inject = inject;
exports.name = name;
return module.exports; } });