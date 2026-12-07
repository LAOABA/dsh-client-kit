# 安全策略

## 报告问题

请不要在公开 issue 里披露安全漏洞。优先使用 GitHub 的私密漏洞报告：

<https://github.com/LAOABA/dsh-client-kit/security/advisories/new>

如果无法使用该入口，请在仓库的 [Issues](https://github.com/LAOABA/dsh-client-kit/issues) 里开一个不含敏感细节的 issue，说明「需要私下沟通安全报告」，维护者会另行提供联系方式。请勿在公开 issue 中泄露漏洞细节。报告时请附上：

- 受影响的版本；
- 复现步骤或最小示例；
- 影响范围（例如能否在未登录的局域网设备上触发写操作）。

## 安全边界

插件的 HTTP 路由绕过 DSH 的应用级鉴权，因此做了额外限制：

- 本机回环请求直接允许；
- 远程请求必须携带当前 authority 的 `dsh-auth-*` Cookie；
- 所有写操作要求 `x-dsh-client-kit: 1` 请求头；
- 拒绝跨站请求和 Origin 不匹配的请求。

插件只读取和过期 `dsh-auth-*` Cookie，不读取其他 Cookie 的值，也不会把数据发送到外部网络。日志只保存在本地 `~/.dsh/logs/client-kit.log`。
