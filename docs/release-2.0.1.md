模块化重构版。功能与对外契约（5 条路由、设置文件形状、slot 名/顺序、Cookie 前缀）与 1.x 完全一致，内部架构重写为可插拔模块。

## 安装

### npm

```sh
dsh plugin --profile desktop add dsh-client-kit
```

> 刚发布的新版本可能受 pnpm `minimumReleaseAge`（默认 6 小时）限制；如需立即安装，用下方 `.tgz` 或对该包加 `minimumReleaseAgeExclude`。

### Release 附件

下载 `dsh-client-kit-2.0.1.tgz` 后：

```sh
dsh plugin --profile desktop add "file:<下载路径>/dsh-client-kit-2.0.1.tgz"
```

### GitHub 源

```sh
dsh plugin --profile desktop add github:LAOABA/dsh-client-kit#v2.0.1
```

## 本次变更

- host 拆为 bootstrap / cookie-guard / header-limit / status / settings / hot-reload / restart 模块 + 微内核；
- client 拆为 status-panel / sidebar-entry 模块 + 微内核；
- `registry.ts` 成为唯一「加功能加一行」处，`index.ts` 为薄组合根；
- 修复从 1.x 升级后 `runtime()` 旧对象缺字段导致所有按钮 405；
- 新增体积预算门禁、冻结契约测试、模块隔离测试；55 项测试全绿。

## 从 1.x 升级

直接覆盖安装即可。若升级后按钮报 405，重启客户端一次（让 globalThis 运行时对象重建）——2.0.1 已自愈该场景。