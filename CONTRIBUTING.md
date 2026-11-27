# 贡献指南

感谢你愿意改进 `dsh-client-kit`。

## 开发环境

- Node.js `^22.19.0` 或 `>=24.0.0`
- npm

```sh
npm install
npm run check
```

`npm run check` 会依次执行类型检查、构建和测试。提交 PR 前请确保它通过。

## 目录结构

```text
src/host/     Host 侧：Cookie 守卫、HTTP 路由、设置持久化、重启 helper
src/client/   客户端：面板、入口、图标、设置订阅
src/shared/   Host 与客户端共享的类型和设置规范化
tests/        Vitest 测试
scripts/      发布脚本（把构建产物归档到 APP 目录）
```

客户端代码最终会被打包成 `lib/client.js`，并通过 DSH 的 `window.__ModuleLoader__` 加载。Host 侧构建为 ESM 的 `lib/index.js`。

## 构建产物归档

每个版本构建出的可安装文件统一归档到 `D:\AI\PROJECT\APP\dsh-client-kit\<版本号>\`，源码仓库位于 `D:\AI\PROJECT\dsh-client-kit`。

```sh
npm run release
```

该命令先执行类型检查、构建和测试，通过后把 `package.json`、`cordis.patch.yml`、`lib/` 等复制到 APP 目录，并生成 `release.json` 和 `.tgz`。每个版本一个文件夹，互不覆盖。APP 根目录默认是仓库同级的 `APP`，可用 `DSH_APP_DIR` 覆盖。

发布新版本前记得先在 `package.json` 里提升版本号，并在 `CHANGELOG.md` 里补充说明。

## 代码约定

- 使用 TypeScript，保持 `strict`；
- 只在确有需要时导入 Node 内置模块，客户端代码不得依赖 Node API；
- Host 侧的异常必须被捕获并写入日志，不能影响 DSH 启动；
- 新增 HTTP 路由时，必须经过 `isTrustedRequest` 和写操作请求头校验；
- UI 文案保持中文，面向用户的错误信息要说明下一步怎么做；
- 修改行为时补充对应测试，优先覆盖边界情况。

## 提交 PR

1. Fork 仓库并从 `main` 创建分支；
2. 保持提交信息清晰，推荐 `fix: ...` / `feat: ...` / `docs: ...`；
3. 运行 `npm run check`；
4. 在 PR 描述里说明动机、行为和验证方式。

如果改动涉及安全边界（路由信任、Cookie 处理、重启命令），请在描述里单独说明。
