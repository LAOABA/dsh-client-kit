# 模块化架构（v2.0.0 已落地）

> 本文档最初是一份基于 v1.0（内部 2.1.3）的调研方案（9 个并行 agent：GitHub 先例、耦合分析、3 套独立设计、评审综合）。
> **v2.0.0 已按此方案完成重构。** 下面 §0–§3 描述现状；§4 起保留原始设计与迁移记录供参考。
> 目标始终是：新功能只新增文件、不改已有代码，资源占用强量化，对外契约完全不变。

---

## 0. 结论速览

**已采用 Design 2：Cordis 原生子插件（Host）+ 薄微内核（Client）**，评审 9/10。

**落地现状（v2.0.0）：**

- host 微内核 `src/host/kernel/{boot,scope,pipeline}.ts`；模块 `bootstrap`/`cookie-guard`/`header-limit`/`status`/`settings`/`hot-reload`/`restart`。
- 客户端微内核 `src/client/kernel/boot.ts`；模块 `status-panel`/`sidebar-entry`。
- `registry.ts` 是唯一的「加功能加一行」数据文件；`index.ts` 是 7 行的组合根。
- 新增模块：`src/host/modules/<id>/index.ts`（客户端同理）导出 `DshClientKitModule`，registry 加一行即可，零改动其它功能。
- 体积门禁：host ≤41,500B raw / ≤14,300B gzip9，client ≤33,500B / ≤9,900B（`npm run size`，CI size job）。
- 测试：54 项，含 `tests/contract/frozen.spec.ts`（冻结对外契约）与 `tests/host/module-isolation.spec.ts`（HMR 不重复、失败隔离、精确卸载）。
- **Phase 6/7 的运行期模块开关（modules-manager / `enabledByDefault` UI）未纳入 2.0.0**：它会引入 `/modules` 路由与会话级启用状态，触碰冻结契约，作为后续独立功能在 2.x 增加；`module.ts` 已预留 `enabledByDefault` 字段。

---

## 0.1 原始评审结论

**采用 Design 2：Cordis 原生子插件（Host）+ 薄微内核（Client）**，评审 9/10。

理由：DSH 宿主本身就是 Cordis，Host 侧功能直接做成 Cordis 子插件即可复用宿主已有的 `inject` 依赖门控、`PENDING/ACTIVE/FAILED` 状态机与 `effect` 逆序释放语义，**自己不必再实现一套 DI/拓扑排序**。客户端 DSH 只提供 `slots/effect/inject`，因此用一个约 150 行的微内核模拟同语义即可。

从另外两套设计中**移植**三点、**否决**两点：

| 移植（Design 1） | 移植（Design 3） | 否决 |
| --- | --- | --- |
| `size-budget.json` + `scripts/size.mjs` 原始/ gzip 双门禁、按模块归因 | manifest 上的 `enabledByDefault:false` + `GET/POST /modules`（**不做分包**） | Design 1 给设置文件加 `version:2`/命名空间 —— 会破坏现有 `toEqual` 测试且无用户收益 |
| `tests/contract/frozen.spec.ts` 冻结契约 | 逐模块 `budget` 声明并入 size 门禁 | Design 3 的客户端动态分包 —— `require.async` 契约在本仓库未验证，且总字节实际变大 |

---

## 1. 当前架构的问题（实测）

- **四个纠缠中心**：`routes.ts`（5 个端点 + 鉴权 215 行）、`host/index.ts`（功能接线）、`client/index.tsx`（全部槽位接线 175 行）、`Panel.tsx`（408 行单体）。
- **炸开半径**：改一次「入口设置」要动 **18 个文件、跨 4 层**；新增任意功能至少要改 `shared/types.ts`、`routes.ts`、`host/index.ts`、`client/index.tsx`、`Panel.tsx`。
- **静态导入导致无法 tree-shake**：Host 的 `index.ts` 静态导入 guard/routes/restart/hmr；Client 的 `index.tsx` 静态导入整个 Panel。
- **全局单例**：`runtime()`（`globalThis[Symbol]`）、`writeHead` 全局补丁、`window.__dshClientKitCleanup__`（只能存在一个，两个实例会互相覆盖）。
- **身份/线协议字面量重复**：`'/dsh-client-kit'`、`'x-dsh-client-kit'` 在 host 与 client 各写一遍；`SELF_ENTRY_ID 'dsh-client-kit'` 与 `name 'client-kit'` 并存。

已确认的**真实缺陷**（本次已修）：`restoreWriteHeadGuard` 在包装被第三方压住时跳过还原、却仍清空状态 —— 导致我们的 wrapper 从此无人可还原。v2.1.3 已修复并加回归测试。

---

## 2. 目标架构

```
dsh-client-kit/
├─ src/
│  ├─ shared/
│  │  ├─ module.ts          # 唯一模块契约（纯类型，0 字节运行时）
│  │  ├─ identity.ts        # PACKAGE_NAME/ROUTE_PREFIX/ACTION_HEADER/COOKIE_PREFIX 单一来源
│  │  ├─ settings-schema.ts # SettingDecl 合成 + coerce + entries 不变量
│  │  └─ types.ts           # 线路响应类型（保持现状）
│  ├─ host/
│  │  ├─ index.ts           # name/inject + apply => bootHost(ctx, HOST_MODULES)（~30 行）
│  │  ├─ registry.ts        # 静态 HostModule[]（唯一「每加功能加一行」的数据文件）
│  │  ├─ kernel/{boot,scope,pipeline,resources,status}.ts
│  │  ├─ core/              # 冻结原语：只搬家不改逻辑
│  │  │  cookies.ts headers.ts http.ts log.ts paths.ts
│  │  │  capabilities.ts hmr.ts restart-build.ts settings-store.ts
│  │  └─ modules/
│  │     cookie-guard/  header-limit/  settings/  status/
│  │     hot-reload/  restart/  entries/  modules-manager/
│  └─ client/
│     ├─ index.tsx          # apply => bootClient(ctx, CLIENT_MODULES)（~30 行）
│     ├─ registry.ts
│     ├─ kernel/{boot,scope,runtime,sections}.ts
│     ├─ core/{api,settings,status-store}.ts
│     ├─ ui/                # 现有 components/ 与 styles.ts 原样迁入
│     └─ modules/{status-panel,sidebar-entry}/index.tsx
├─ tests/contract/frozen.spec.ts
├─ scripts/{size.mjs,size-modules.mjs,release.mjs}
├─ size-budget.json  size-baseline.json
└─ docs/architecture.md
```

**关键点**：`tsdown.config.ts` 仍是**单 host + 单 client 入口，不引入分包**（见 §6 NO-GO）。

---

## 3. 模块契约（唯一接口）

```ts
// src/shared/module.ts —— 纯类型，tsdown 擦除，0 字节运行时
export interface DshClientKitModule {
  readonly id: string            // /^[a-z][a-z0-9-]{1,31}$/
  readonly version: number
  readonly title: string
  readonly side: 'host' | 'client' | 'both'
  readonly resource?: ResourceDecl        // 声明路由/槽位/补丁/listener 数，测试对账用
  readonly enabledByDefault?: boolean     // 缺省 true；新可选模块用 false = 未启用前零注册

  readonly inject?: readonly string[]     // 硬依赖：缺失=PENDING
  readonly optional?: readonly string[]   // 软依赖：缺失降级
  readonly activateOn?: 'webServer' | 'hmr' | 'layout' | 'restart'
  readonly settings?: readonly SettingDecl[]

  readonly routes?: readonly RouteDecl[]  // host
  setup?(scope: ModuleScope): Disposer | void   // 必须同步；返回 Promise = 契约违约 => failed

  readonly slots?: readonly SlotDecl[]    // client
  readonly sections?: readonly SectionDecl[]
}

export interface ModuleScope {
  readonly id: string
  readonly generation: number
  readonly settings: { get<T>(key: string): T; all(): Record<string, boolean>; subscribe(fn: () => void): Disposer }
  service<T>(name: string): T | null
  provide<T>(name: string, value: T): Disposer
  patch(name: 'http.writeHead' | 'server.maxHeaderSize', install: () => Disposer): Disposer
  route(decl: RouteDecl): Disposer
  status(field: string, read: () => unknown): Disposer
  slot(decl: SlotDecl): Disposer
  section(decl: SectionDecl): Disposer
  effect(setup: () => Disposer | void, label?: string): Disposer   // LIFO，幂等
  log(message: string): void
  fail(error: unknown): void
}
```

**契约硬规则**（`tests/host/module-isolation.spec.ts` 机器校验）：

1. `setup` 同步、无 I/O/定时器/窗口监听；所有副作用走 `scope`。
2. 模块只 import `src/shared/*`、自身目录、以及冻结原语 `src/host/core/*` / `src/client/core/*`；**禁止 import 另一模块**。
3. `id` / `route(method+path)` / `slot(name+id|key)` / `setting key` 全局唯一，重复在 boot 前抛错。
4. 所有 disposer 幂等；**模块间按激活逆序、模块内 LIFO** 释放。
5. 模块不得直接改 `http.ServerResponse.prototype.writeHead` / `server.maxHeaderSize`，只经 `scope.patch`。

### 3.1 新功能如何「零改动接入」

新增一个功能模块 = **只新增目录 + 在 registry 加一行**：

```
src/host/modules/my-feature/index.ts     // export const myFeature: DshClientKitModule = {...}
src/client/modules/my-feature/index.tsx  // 同上，client 那一半
```

- 不编辑 `host/index.ts`（它只调 `bootHost(ctx, HOST_MODULES)`）；
- 不编辑 `routes.ts`（已删除，路由由内核统一包装鉴权）；
- 不编辑 `Panel.tsx`（新面板内容作为 `SectionDecl` 自注册，Panel 只多约 15 行渲染 section 列表）；
- 不编辑 `shared/types.ts`（响应信封随模块走）。

### 3.2 现有 7 项功能的映射

| 模块 | 承担 | 依赖门控 |
| --- | --- | --- |
| `cookie-guard` | writeHead 补丁 + `POST /clean` | 无（always） |
| `header-limit` | `server.maxHeaderSize` | `inject:['webServer']` |
| `settings` | `GET/POST /settings` | 无 |
| `status` | `GET /status` 聚合（含各模块 `status()` 片段） | 无 |
| `hot-reload` | `POST /reload` | `activateOn:'hmr'` |
| `restart` | `POST /restart` | `activateOn:'restart'` |
| `entries` | 3 个设置键 + 「至少保留一个入口」的 `validate` | 无 |
| `modules-manager` | `GET/POST /modules` + 启用状态（新增，**可选**） | 无 |

---

## 4. 资源占用强量化（预算与门禁）

现状（本机实测）：Host 31,045 B raw / 10,512 B gzip9；Client 29,732 B raw / 8,570 B gzip9；0 运行时依赖；源码 2,278 行；测试 40 条。

| 指标 | 现状 | 目标 | 门禁 |
| --- | --- | --- | --- |
| Host raw | 31,045 B | ≤ 37,000 B（+19%） | `scripts/size.mjs` 超 `size-budget.json` 即 exit 1，CI red |
| Host gzip9 | 10.5 KB | ≤ 12,500 B | 同上 |
| Client raw | 29,732 B | ≤ 33,500 B（+13%） | 同上 |
| Client gzip9 | 8.6 KB | ≤ 9,900 B | 同上 |
| host kernel 源码 | 无内核 | ≤ 320 LOC / ≤ 9 KB | `size-modules.mjs` 单独构建 kernel 归因 |
| client kernel 源码 | 无内核 | ≤ 200 LOC / ≤ 5 KB | 同上 |
| 单 host 模块 | guard 76L / restart 177L / settings 49L | ≤ 4 KB raw | 逐模块构建 − `_baseline.ts` 扣共享原语 |
| 单 client 模块 | Panel 408L 单体 | status-panel ≤6KB / sidebar-entry ≤3KB | 同上；Panel 拆 section 在 Phase 6 后可选 |
| 默认激活 host 模块数 | 未分离 | ≤ 8 | `startup.spec.ts` 断言 `runtime().modules.size` |
| 注册路由数 | 5 | 5（+1 `/modules` = 6）且稳定 | `frozen.spec.ts` 断言键集合 |
| apply 暖机耗时 | 未测（估 1–3ms） | warn >25ms，CI 硬限 >100ms | `startup.spec.ts` `performance.now()` |
| host 运行时状态 | ~3KB | < 4KB（结构化字段计数） | `kernel.spec.ts` 字段计数 + 3 次 HMR 增长 <64KB |
| 运行时依赖 / devDeps | 0 / 6 | 0 / ≤6 | `package.json` 断言 |
| src 总 LOC | 2,278 | ≤ 2,700 | `wc` 门禁 |
| 测试数 | 40 | ≥ 55 | `vitest run`；CI check job |

**超预算的预定裁剪顺序**（不默认开 minify）：删 `title` 文案 → 合并 `capabilities` 字符串 → 再评估。

---

## 5. 迁移计划（每步都可安装、测试全绿）

| Phase | 目标 | 关键文件 | 新增测试 | 回滚安全 |
| --- | --- | --- | --- | --- |
| **0 基线与门禁** | 不动 src，先锁行为与资源 | `scripts/size.mjs`、`size-budget.json`、`tests/contract/frozen.spec.ts`、`ci.yml` | 冻结 5 路由 / 4 槽位 / `GET /settings` 形状 / 设置文件恰 3 键 | 纯新增文件，回滚=删除 |
| **1 契约+内核骨架** | 引入 `ModuleScope/boot`，把原 `apply` 整个包进临时 `legacy` 模块，行为零变化 | `shared/module.ts`、`host/kernel/*`、`modules/legacy` | kernel 计数归零、apply 两次不翻倍、setup 抛错→FAILED、重复 id 拒绝 | 删 kernel、还原 index.ts |
| **2 抽 core + cookie-guard/header-limit** | 纯函数迁 `core/`；guard 改用 `claim/release`（已修缺陷） | `host/core/*`、`modules/{cookie-guard,header-limit}` | claim gen2 赢、gen1 release no-op、第三方 wrapper 只 tombstone | 删模块、legacy 改回 import |
| **3 settings/entries/status/clean** | 设置迁模块（**保留未知键、不加 version**），删 `routes.ts` | `modules/{settings,entries,status,clean}`、`core/settings-store.ts` | 查询串兼容、no known setting、缺 action header | 逐子项迁、逐项绿；`routes.spec:97`/`migration.spec:51` 逐字节绿 |
| **4 hot-reload/restart；删 legacy** | 两者成模块；`host/index.ts` 收敛到 ~30 行 | `modules/{hot-reload,restart}`、删 `legacy` | 沿用 restart.spec（非桌面仍 501） | 两者绿后才删 legacy |
| **5 client 内核 + 拆模块** | `bootClient` 用 **window 级 v2 运行时**、保留 `__dshClientKitCleanup__` 兼容 | `client/kernel/*`、`modules/{status-panel,sidebar-entry}`、`ui/*` | 同 id 取代、version 变化取代、移除即注销、apply 两次不重复 | 先 legacy-client 包住旧主体，bundle.spec 一字不改必须绿 |
| **6 modules-manager + enabledByDefault** | 可选模块未启用前零注册；`GET/POST /modules`；`/status` 增 `modules[]`（加法） | `modules/modules-manager`、`kernel/boot.ts`、`shared/module.ts` | 启用→路由 +1、禁用→回基线、失败模块只 FAILED | 纯加法，默认 enabled:true |
| **7 收口预算/文档/发布 2.2.0** | 实测替换暂定 caps，CI 加 size job，写改造前后对照 | `size-*.json`、README、CHANGELOG、`docs/architecture.md` | `startup/hmr/module-isolation` 定稿 | 仅发布配置，无运行时改动 |

---

## 6. 风险与 GO/NO-GO

| 风险 | GO 条件 | 验证 |
| --- | --- | --- |
| 设置文件被误加 `version`/命名空间 → 破坏 `toEqual(3 键)` | 设置文件保持**恰 3 平铺键**，未知键读-改-写保留，不加 version | `routes.spec:97`、`migration.spec:51` 零改动全绿 + 未知键往返测试 |
| `GET /settings` 多返回字段破坏 `toEqual` | 响应体恰 `{ok,autoClean,pluginsTab,sidebarEntry}`；诊断只进 `/status`（用 `toMatchObject`） | 两个分组分别绿 |
| writeHead 双重包装 / stale-release | `claim/release` 带 generation，仅顶层可还原，其它 tombstone | `cookie-guard.spec` 模拟第三方 wrapper |
| Cordis `ctx.plugin` 签名随 DSH 版本漂移 | 只用最保守 `plugin({name,inject:string[],apply})` + 自管 scope 栈 + 无 plugin 回退；两路径共用同一 `run()` | `kernel.spec` 两条路径都过 |
| 客户端运行时存 `globalThis` 会污染 bundle.spec | 存 `window[Symbol.for('dsh-client-kit.client')]` | `bundle.spec` 5 条顺序全绿 |
| 同步激活契约被破坏 | 内核不延迟注册路由；guard 在 apply 内、webServer inject 之前同步安装 | `routes.spec`/`writehead.spec` 零改动全绿 |
| **客户端 `require.async` / host 动态 import 分包** | **NO-GO**：本仓库完全未验证（bundle 用 `__ModuleLoader__.load({factory})` 无 require.async） | 将来若做，先做 Phase-0 spike 证明 require.async + HMR chunk 失效重建 |

---

## 7. 与 v2.1.3 的对外契约（必须冻结）

- 5 条路由路径与 `/dsh-client-kit` 前缀；
- `dsh-auth-*` Cookie 前缀；
- 4 个 slot 名/ id/ order（`plugins.tab`=20、`sidebar.panellist`=5、`main`、`plugins.bundle.config`）；
- `GET /settings` 响应体与设置文件形状；
- `~/.dsh/client-kit/settings.json` 路径。

改造后的 2.2.0 与 2.1.3 在这些面上**逐字节一致**，仅内部结构变化。