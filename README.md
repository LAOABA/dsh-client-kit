# dsh-client-kit

DeepSeek Harness（DSH）桌面端插件：**客户端工具箱**。

它面向桌面端的日常使用体验，当前提供 Cookie 维护、插件热重载、客户端重启和入口设置；后续会继续补充桌面端缺失的基础功能。

## 解决的问题

DSH 每次以随机本地端口启动都会写入一个新的 `dsh-auth-*` Cookie。旧端口的 Cookie 不会被自动删除，累积到一定数量后，请求头会超过 Node 默认的 16 KB，Host 返回 431，桌面端提示：

> desktop welcome: Web authentication failed

这个插件当前做了三件事：

1. 把本机 HTTP 服务的 `maxHeaderSize` 提高到 1 MB，保证即使 Cookie 已经很多，欢迎页请求也能被正常处理；
2. 在响应正在写入新的 `dsh-auth-*` Cookie 时，为请求携带的其它 `dsh-auth-*` Cookie 追加过期 `Set-Cookie`，让浏览器真正删除旧端口的 Cookie，避免继续累积；
3. 提供热重载、重启和入口开关，减少改插件或调设置时反复手动重启的成本。

它只处理 `dsh-auth-*` 这一种 Cookie，不触碰其他站点或账号的 Cookie；任何异常都只写日志，不影响启动。

## 安装

### 通过插件管理器（推荐）

1. 打开侧栏 **插件** → **已安装**；
2. 点击 **添加插件**，选择 **本地目录**；
3. 填写本目录（包含 `package.json` 和 `cordis.patch.yml` 的目录），确认安装；
4. 安装完成后，**已安装** 列表会出现 **客户端工具箱**（包名 `dsh-client-kit`），可以在详情页里配置，也可以直接卸载。

也可以使用 DSH 自带的 CLI：

```powershell
dsh plugin --profile desktop add "file:D:\path\to\dsh-client-kit"
```

然后确认 profile 的 `package.json` 里：

- `dependencies` 有 `"dsh-client-kit"`；
- `dsh.profile.bundles` 有 `"dsh-client-kit"`。

### 从旧版升级

1.x 版本的包名是 `dsh-cookie-guard`。升级步骤：

1. 在插件管理器里卸载旧版，或从 profile 的依赖和 `dsh.profile.bundles` 中移除旧包名；
2. 按上面的方式安装本目录；
3. 首次启动时会自动把 `%USERPROFILE%\.dsh\cookie-guard\settings.json` 迁移到 `%USERPROFILE%\.dsh\client-kit\settings.json`。

旧的手动安装方式（把 `plugin/` 复制到 `plugins/` 并在 `cordis.patch.yml` 手工插入）已不再推荐，相关文件仅作为归档保留在 `installer/` 和 `legacy-desktop-patch/`。

## 使用

插件提供三个入口，可在插件面板的 **入口设置** 里随时展开、收起和切换：

| 入口 | 默认 | 说明 |
| --- | --- | --- |
| 插件页标签 | 显示 | 在 **插件** 页 **已安装** 标签旁显示 **客户端工具箱** 标签页。 |
| 侧栏入口 | 不显示 | 在侧栏 **插件** 下方显示 **客户端工具箱**，点击后作为独立页面打开。 |
| 已安装配置页 | 始终可用 | 在 **已安装** → **客户端工具箱** 的详情里点 **配置**。 |

两个入口至少保留一个；关闭标签页前需要先打开侧栏入口。设置保存在：

```
%USERPROFILE%\.dsh\client-kit\settings.json
```

示例：

```json
{
  "autoClean": true,
  "pluginsTab": true,
  "sidebarEntry": false
}
```

面板里的按钮：

- **清理旧端口**：让当前请求携带的旧端口 `dsh-auth-*` 立即过期，保留正在使用的那个；
- **刷新状态**：只重新读取地址、Cookie 数量、请求头大小等统计信息；
- **热重载**：通过 HMR 热替换已改动的插件代码，再重建页面；
- **重启**：退出并重新启动客户端，让插件代码和设置完全生效。

## 安全边界

插件注册的 HTTP 路由绕过应用级鉴权，因此只接受本机回环访问：`Host` 和 TCP 对端都必须是 `127.0.0.1` / `::1` / `localhost`。写操作还要求自定义请求头，并校验 `Origin` 与 `Sec-Fetch-Site`。

## 卸载

在 **插件** → **已安装** → **客户端工具箱** → **卸载**。卸载会从 profile 的依赖和 `dsh.profile.bundles` 中移除本插件；`%USERPROFILE%\.dsh\client-kit\settings.json` 会保留，重新安装后可以继续使用。

## 目录

```
.
├── index.js          # Host 侧：请求头上限、Cookie 清理、HTTP 路由、设置持久化
├── client.js         # Web 侧：客户端工具箱面板、标签页、侧栏入口、入口设置
├── cordis.patch.yml  # bundle 插入层
├── icon.svg          # 插件列表图标（饼干）
├── locale/           # 插件列表里的中文名称与描述
├── installer/        # 旧版手动安装脚本（归档）
├── legacy-desktop-patch/  # 更早的桌面补丁备份（归档）
└── package.json
```

## 许可

MIT
