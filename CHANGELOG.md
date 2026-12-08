# 更新日志

## 2.0.1

修复从 1.x 热更新/升级到 2.0 后所有按钮 405 的问题。

- 根因：`globalThis` 上的 `runtime()` 运行时对象是 1.x 的旧形状（缺少 `modules` 字段）；
  2.0 复用该对象时 `modules.clear()` 抛错，导致插件初始化失败、一条路由都没注册，
  所有请求落到前端 SPA 兜底 resource 返回 405。
- 修复：`runtime()` 复用已存在对象时补齐 `settings/guard/server/modules` 缺失字段。
- 新增 `tests/host/kernel.spec.ts` 回归用例（模拟 1.x 遗留 runtime 对象）。
- 版本 2.0.0 -> 2.0.1。

## 2.0.0

模块化重构。功能与对外契约（5 条路由、设置文件形状、slot 名/顺序、Cookie 前缀）完全不变，仅内部架构重写。

### 架构

- 引入唯一模块契约 `src/shared/module.ts`（`DshClientKitModule` + `ModuleScope`，纯类型 0 运行时）；
- host 微内核（`src/host/kernel/{boot,scope,pipeline}.ts`）：激活/状态机/逆序释放、统一路由前缀+鉴权+405/500、重复 id/路由拒绝、失败隔离；
- 现有功能拆为独立模块：`bootstrap`/`cookie-guard`/`header-limit`/`status`/`settings`/`hot-reload`/`restart`；
- 客户端微内核 + `status-panel`/`sidebar-entry` 两个 UI 模块；
- `registry.ts` 成为唯一「加功能加一行」的数据文件；`index.ts` 收敛为组合根；删除 `routes.ts`；
- 身份/线协议常量集中在 `src/shared/identity.ts`。

### 新增功能接入方式

新功能 = 在 `src/host/modules/<id>/`（或 `client/modules/<id>/`）新建目录导出 `DshClientKitModule`，然后在 `registry.ts` 加一行。无需改动其它功能的代码，也不需要改 `index.ts`、`shared/types.ts`。

### 质量

- 体积预算门禁（`scripts/size.mjs` + `size-budget.json`，CI 独立 job）；
- 冻结契约测试 `tests/contract/frozen.spec.ts` + 模块隔离测试 `tests/host/module-isolation.spec.ts`；
- 54 项测试全绿；模块化内核开销使 host 体积 31.1KB→39.7KB（gzip9 10.7→13.6KB）。

## 1.0.1

安装体验改进：从 GitHub 源安装不再需要构建，也不再弹出脚本授权。

- 构建产物 `lib/` 纳入仓库，插件管理器直接使用，无需在安装时构建；
- `prepare` 改为 `prepack`：只在 `npm pack` / 发布时构建，安装阶段不触发任何脚本；
- 版本 1.0.0 -> 1.0.1。

## 1.0.0

公开版本号：旧版（内部 2.1.3，当前架构终版）作为 **1.0** 发布，用于线上安装与测试。

- 功能与 2.1.3 完全一致，仅调整对外版本号；
- 统一以 `v1.0.0` 标签与 Release 提供可安装包；后续模块化重构将以 2.x 发布。

## 2.1.3

当前架构的收尾版本，集中修复审计发现的问题：

- 修复数组形式的 `writeHead` 头里已有 `set-cookie` 时，过期 Cookie 会被重复下发的问题；补充对应回归测试；
- 请求缺少 `Host` 头时不再尝试清理 Cookie，避免把所有 `dsh-auth-*` 误判为旧 Cookie（`src/host/cookies.ts`），并新增 `tests/host/cookies.spec.ts`；
- CI 增加 Node 22 / 24 双版本矩阵，与 `engines` 声明保持一致；
- `SECURITY.md` 补充无法使用私密漏洞报告时的联系渠道；
- `guard.ts`：writeHead 守卫被第三方包装压住时不再清空状态，保留以便事后还原（原实现会丢失还原能力）；新增回归测试；
- 新增 `docs/architecture.md`：模块化改造方案（Cordis 原生子插件 + 薄客户端微内核，含资源预算与迁移计划）。

## 2.1.2

- 源码仓库迁移到 `D:\AI\PROJECT\dsh-client-kit`；
- 新增 `npm run release`：通过检查后把当前版本归档到 `D:\AI\PROJECT\APP\dsh-client-kit\<版本号>`，包含完整可安装文件和 `.tgz`；
- 开发文档补充目录结构、产物归档位置和按版本安装的方式。

## 2.1.1

- 修复偶发热重载后客户端启动失败（`web boot: 1 entry did not activate`）：
  - 客户端模块被 HMR 替换时先清理上一份入口注册，避免重复注册导致激活失败；
  - 页面重新加载前等待宿主模块映射稳定，并在仍有 pending 条目或需要重启时改用「重启」，不再强行重载。

## 2.1.0

### 结构

- 源码迁移到 TypeScript，按 `host` / `client` / `shared` 分层；
- 使用 tsdown 构建 `lib/index.js` 与 `lib/client.js`；
- Host 与客户端共享设置类型和规范化逻辑，去掉重复实现；
- 测试迁移到仓库内的 Vitest，并增加重启脚本、信任规则和客户端 bundle 覆盖；
- 增加 CI（Windows / macOS / Linux）和公开项目文档。

### 修复与改进

- 修复 Windows 重启脚本未给 exe 路径加引号导致的 `0x80070002`；
- macOS / Linux 增加对应的重启 helper，网页版明确禁用重启；
- 远程网页版 / 手机端在携带当前 authority 认证 Cookie 时可以使用插件接口；
- 卸载插件时还原 `maxHeaderSize` 原值；
- 设置、请求体、日志和重启 helper 的清理更稳健，日志超过 1 MB 自动轮转。

## 2.0.0

- 包名从 `dsh-cookie-guard` 改为 `dsh-client-kit`，显示名改为「客户端工具箱」；
- 设置迁移到 `~/.dsh/client-kit/settings.json`；
- 路由仅允许本机回环访问；
- 修复欢迎页 303 认证 Cookie 丢失；
- 统一插件卡片与侧栏的饼干图标。

## 1.x

- 初始版本：自动清理旧端口 Cookie、提高请求头上限。
