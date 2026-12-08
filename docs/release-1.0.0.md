旧版（当前架构终版）的公开安装基线。

版本对应关系：公开版本 **1.0.0** = 内部 **2.1.3**（功能完全一致，仅调整对外版本号）。

## 安装

### GitHub 源（需 npm 执行 prepare 构建，Node 22+）

```sh
dsh plugin --profile desktop add github:LAOABA/dsh-client-kit#v1.0.0
```

### 下载本页附件安装

下载 `dsh-client-kit-1.0.0.tgz` 后：

```sh
dsh plugin --profile desktop add "file:<下载路径>/dsh-client-kit-1.0.0.tgz"
```

### 本地目录

```sh
dsh plugin --profile desktop add "file:<仓库路径>"
```

## 包含内容

- `lib/index.js`（Host，ESM）、`lib/client.js`（客户端）、`lib/index.d.ts`
- `cordis.patch.yml`、`locale/{zh,en}.json`、`icon.svg`、文档

## 说明

- 仅处理插件自身的认证 Cookie，不读取其他 Cookie；无外发网络请求、无遥测。
- `lib/` 不入库，GitHub 源安装依赖 `prepare` 自动构建；若你的安装器不执行 `prepare`，请用本页 `.tgz`。