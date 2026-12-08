安装体验改进版：从 GitHub 源安装无需构建、无需脚本授权。

版本对应：**1.0.1** = 内部 2.1.3（功能一致，仅安装方式与版本号变化）。

## 安装

### GitHub 源（推荐，无弹窗）

```sh
dsh plugin --profile desktop add github:LAOABA/dsh-client-kit#v1.0.1
```

### Release 附件

下载 `dsh-client-kit-1.0.1.tgz` 后：

```sh
dsh plugin --profile desktop add "file:<下载路径>/dsh-client-kit-1.0.1.tgz"
```

## 本次变更

- 构建产物 `lib/` 纳入仓库，插件管理器安装时直接使用，不再触发构建；
- `prepare` 改为 `prepack`：只在打包/发布时构建，安装阶段不运行任何脚本；
- 版本 1.0.0 -> 1.0.1。