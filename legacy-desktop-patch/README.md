# DSH 桌面端补丁 + 启动自愈钩子

DeepSeek Harness 桌面端的两项定制，做成「不随本体升级丢失」的形式。

## 目录

| 文件 | 作用 |
|---|---|
| `patch.mjs` | 补丁器：给 `app.asar` 的 `lib/main.js` 打等长补丁 |
| `start-hook.mjs` | 启动钩子：检测补丁是否存在，缺失则自动重打 |
| `hook-preload.cjs` | 通过 `NODE_OPTIONS=--require` 注入，宿主启动时触发 `start-hook.mjs` |
| `app.asar.orig` | 原始 `app.asar` 备份（用于回滚） |
| `patch.log` / `hook.log` | 操作日志 |

## 补丁内容

注入到 Electron 主进程（`lib/main.js` 末尾），在桌面启动后：

1. **品牌守卫**
   官方鲸鱼 logo 与 `deepseek harness` 字标每 800ms（外加 DOM 变更）被检查一次。
   任何插件把它们 `display:none`、加 `data-dsh-brand-hidden`、插入自定义 logo/文字、
   或把 favicon 改成 data URI，都会被立刻还原。插件改了会被反复改回来。

2. **一键重启**
   监听 `~/.dsh/restart-guard/restart-request.json`。收到请求后调用官方
   `app.relaunch()` 重启整个应用（宿主随之重启，插件改动生效）。

## 为什么不写成普通插件

- 插件运行在浏览器沙箱里，拿不到 `node:fs`，无法修改 `app.asar`。
- 插件与其它插件共享同一渲染进程，DOM 层面无法阻止别人改 logo。
- 宿主进程没有 Electron `app` 对象，`app.quit()` 无效；主进程 `before-quit`
  又会拦截退出，因此「重启」只能由主进程配合。

## 等长补丁原理

`app.asar` 头部记录了每个文件的 offset，文件长度一变后续条目就会错位。
因此补丁必须**字节数完全不变**：

- 注入约 1740 字节的实现；
- 从文件里英文 JSDoc 注释中回收等量字节（把多行注释压成单行，只改注释排版）；
- 补丁后交给 `node --check` 校验，不通过绝不写入。

## 升级自愈

桌面端升级会整体替换 `app.asar`，补丁消失。下次启动时：

```
DSH 宿主进程启动
  → NODE_OPTIONS=--require hook-preload.cjs
  → 识别为 DSH 宿主 → 后台运行 start-hook.mjs
  → status = patchable → 自动重打补丁
```

全程静默，不阻塞启动。失败只写 `hook.log`。

## 常用命令

```bash
P=~/.dsh/desktop-patch/patch.mjs
node $P status     # 查看状态：patched / patchable / unsupported
node $P apply      # 手动打补丁（幂等）
node $P revert     # 从 app.asar.orig 还原
node $P dry-run    # 只构建不写入
```

## 版本适配

`patch.mjs` 的 `ANCHORS` 按版本登记锚点。若升级后 `status` 显示
`unsupported`，说明主进程结构已变，需要按新版本更新锚点（查看
`hook.log` 里的原因）。此时补丁不会写入，应用保持官方原样，不会损坏。

## 彻底卸载

```bash
node ~/.dsh/desktop-patch/patch.mjs revert
# 清除启动钩子（用户环境变量）
[Environment]::SetEnvironmentVariable('NODE_OPTIONS', $null, 'User')
```
