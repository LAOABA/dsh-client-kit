# dsh-client-kit

[English](README_en.md)

[![CI](https://github.com/LAOABA/dsh-client-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/LAOABA/dsh-client-kit/actions/workflows/ci.yml)
[![GitHub stars](https://img.shields.io/github/stars/LAOABA/dsh-client-kit?style=social)](https://github.com/LAOABA/dsh-client-kit)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**DeepSeek Harness（DSH）插件：客户端工具箱。**

它解决 DSH 长期使用后最容易遇到的启动问题：旧端口 `dsh-auth-*` Cookie 不断累积，最终让请求头超过 Node 默认的 16 KB，欢迎页返回 431，桌面端提示：

> desktop welcome: Web authentication failed

除此之外，它还提供 Cookie 状态面板、手动清理、插件热重载、客户端重启和入口设置，减少改插件或调设置时反复手动重启的成本。

![客户端工具箱面板](docs/panel.png)

## 功能

| 能力 | 说明 |
| --- | --- |
| 自动清理旧 Cookie | 响应写入新的 `dsh-auth-*` Cookie 时，自动让请求里其它端口的同名 Cookie 过期。 |
| 手动清理 | 在面板里一键清理当前请求携带的旧端口 Cookie，保留正在使用的那个。 |
| 请求头上限保护 | 把本机 HTTP 服务的 `maxHeaderSize` 提高到 1 MB，避免已有 Cookie 过多时直接 431。 |
| 状态面板 | 显示当前地址、Cookie 总数、旧端口数量、请求头大小、头上限、运行环境。 |
| 插件热重载 | HMR 可用时热替换已改动的宿主插件代码，再重建界面；会话不中断。 |
| 客户端重启 | 桌面端一键退出并重新启动，让插件代码和设置完全生效。 |
| 入口设置 | 标签页入口、侧栏入口、已安装页配置卡片，三处共用同一份设置。 |

插件只处理 `dsh-auth-*` 这一种 Cookie，不读取、不修改其他站点或账号的 Cookie，也不会上传任何数据。任何异常都只写本地日志，不影响 DSH 启动。

## 安装

### 插件管理器（推荐）

1. 打开侧栏 **插件** → **已安装**；
2. 点击 **添加插件**，选择 **本地目录**；如果插件已经发布到 npm，也可以直接搜索 `dsh-client-kit`；
3. 本地目录需要包含 `package.json`、`cordis.patch.yml` 和构建后的 `lib/`；
4. 安装完成后，在 **已安装** 里打开 **客户端工具箱** 的配置页。

### 使用 DSH CLI

```sh
# 桌面端
dsh plugin --profile desktop add dsh-client-kit

# 网页版
dsh plugin --profile web add dsh-client-kit

# 或从本地目录安装
dsh plugin --profile desktop add "file:/path/to/dsh-client-kit"
```

安装后确认 profile 的 `package.json` 中：

- `dependencies` 包含 `"dsh-client-kit"`；
- `dsh.profile.bundles` 包含 `"dsh-client-kit"`。

### 从 1.x 升级

1.x 版本的包名是 `dsh-cookie-guard`。卸载旧版后按上面的方式安装；首次启动会把 `~/.dsh/cookie-guard/settings.json` 自动迁移到 `~/.dsh/client-kit/settings.json`。

## 使用

面板提供三个入口，可在 **入口设置** 里切换：

| 入口 | 默认 | 说明 |
| --- | --- | --- |
| 插件页标签 | 显示 | 在 **插件** 页 **已安装** 旁显示 **客户端工具箱**。 |
| 侧栏入口 | 不显示 | 在侧栏 **插件** 下方显示入口，点击后作为独立页面打开。 |
| 已安装配置页 | 始终可用 | 在 **已安装** → **客户端工具箱** 的详情里点 **配置**。 |

两个入口至少保留一个；关闭标签页前需要先打开侧栏入口。

设置的保存位置：

```text
# Windows
%USERPROFILE%\.dsh\client-kit\settings.json

# macOS / Linux
~/.dsh/client-kit/settings.json
```

```json
{
  "autoClean": true,
  "pluginsTab": true,
  "sidebarEntry": false
}
```

面板按钮：

- **清理旧端口**：让当前请求携带的旧端口 `dsh-auth-*` 立即过期，保留当前地址对应的 Cookie；
- **刷新状态**：重新读取地址、Cookie 数量、请求头大小等统计，不重载页面；
- **热重载**：通过 HMR 热替换插件代码并重建界面，HMR 不可用时按钮会禁用；
- **重启**：退出并重新启动桌面客户端。网页版不支持自动重启，按钮会禁用并提示手动重启服务。

## 平台支持

插件同时适用于 DSH 桌面端和网页版，面板在手机浏览器里也可正常操作。

| 环境 | Cookie 维护 | 热重载 | 重启 |
| --- | --- | --- | --- |
| Windows 桌面端 | ✅ | HMR 可用时 ✅ | ✅ |
| macOS 桌面端 | ✅ | HMR 可用时 ✅ | ✅ |
| Linux 桌面端 | ✅ | HMR 可用时 ✅ | ✅ |
| 网页版（Node 服务） | ✅ | HMR 可用时 ✅ | ❌ 手动重启 |
| 手机浏览器 | ✅（需已登录） | 视宿主而定 | ❌ |

桌面端重启通过系统 helper 完成：Windows 使用隐藏的 VBScript，macOS 使用 `open -n`，Linux 使用 `setsid` / `nohup`。网页版不会尝试杀掉 Node 进程。

## 接口与安全

插件注册的接口：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/dsh-client-kit/status` | 状态、设置和运行能力 |
| `GET` | `/dsh-client-kit/settings` | 读取设置 |
| `POST` | `/dsh-client-kit/settings` | 保存设置，需要 `x-dsh-client-kit: 1` |
| `POST` | `/dsh-client-kit/clean` | 清理旧 Cookie，需要同上请求头 |
| `POST` | `/dsh-client-kit/reload` | 热重载，需要同上请求头 |
| `POST` | `/dsh-client-kit/restart` | 重启客户端，需要同上请求头 |

这些路由绕过 DSH 的应用级鉴权，因此插件自己校验请求：

- 本机回环请求（`Host` 和 TCP 对端都是回环地址）直接允许；
- 远程网页版 / 手机端必须携带当前 authority 的 `dsh-auth-*` 认证 Cookie，证明浏览器已经登录；
- 所有写操作额外要求自定义请求头；
- 跨站请求（`Sec-Fetch-Site: cross-site`）和 Origin 不匹配的请求一律拒绝。

插件不会访问外部网络，也没有遥测。

## 兼容性

- DSH `>= 0.2.0-rc.2`，并在 `0.2.1-rc.5` 上实测；
- Node `^22.19.0 || >=24.0.0`（DSH 自带运行时即可）；
- 浏览器端只依赖 DSH 注入的 React，不需要额外运行时。

## 开发

```sh
npm install
npm run typecheck   # 类型检查（源码 + 测试）
npm run build       # 构建 lib/index.js 与 lib/client.js
npm test            # Vitest
npm run check       # typecheck + build + test
npm run release     # 上面三步 + 把当前版本归档到 APP 目录
```

### 目录与构建产物

源码仓库位于 `D:\AI\PROJECT\dsh-client-kit`，每个版本构建出的可安装文件归档到 `D:\AI\PROJECT\APP\dsh-client-kit\<版本号>\`：

```text
D:\AI\PROJECT\
├── dsh-client-kit\                  源码仓库（profile 通过 link: 指向这里）
└── APP\
    └── dsh-client-kit\
        ├── 2.1.2\                   该版本的完整可安装包
        │   ├── lib\index.js
        │   ├── lib\client.js
        │   ├── package.json
        │   ├── cordis.patch.yml
        │   ├── release.json         版本、提交、构建时间
        │   └── dsh-client-kit-2.1.2.tgz
        └── ...
```

- `npm run release` 会先跑类型检查、构建和测试，通过后才复制产物；
- 每个版本独立一个文件夹，发布新版本不会覆盖旧版本；
- APP 根目录默认是仓库同级的 `APP`，可用环境变量 `DSH_APP_DIR` 覆盖；
- 归档目录本身就是可安装的包，可以直接安装：

```sh
dsh plugin --profile desktop add "file:D:\AI\PROJECT\APP\dsh-client-kit\2.1.2"
```

项目使用 TypeScript，源码按 Host / Client / Shared 分层：

```text
src/
├── host/           # Host 侧：Cookie 守卫、路由、设置、重启
│   ├── index.ts
│   ├── cookies.ts
│   ├── guard.ts
│   ├── routes.ts
│   ├── settings.ts
│   └── restart.ts
├── client/         # Web 侧：面板、入口、图标
│   ├── index.tsx
│   ├── api.ts
│   └── components/
└── shared/         # Host 与客户端共享的类型和设置规范化
tests/
├── host/           # 路由、Cookie 守卫、迁移、重启脚本
├── client/         # 构建产物冒烟测试
└── shared/         # 设置规范化
```

构建产物：

- `lib/index.js`：Host 入口（ESM，含类型声明）；
- `lib/client.js`：客户端 bundle，以 `window.__ModuleLoader__.load` 包装，React 由 DSH 提供。

`npm run release` 会把同一份构建产物连同 `package.json`、`cordis.patch.yml` 等一起归档到 `D:\AI\PROJECT\APP\dsh-client-kit\<版本号>`。

日志位于 `~/.dsh/logs/client-kit.log`，超过 1 MB 自动轮转一次。

## 卸载

在 **插件** → **已安装** → **客户端工具箱** → **卸载**。设置文件会保留，重新安装后可继续使用。

## 参与贡献

欢迎提交 issue 和 PR。提交前请运行 `npm run check`，并尽量为行为变化补充测试。详见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可证

[MIT](LICENSE)
