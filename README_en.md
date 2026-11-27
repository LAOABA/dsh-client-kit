# dsh-client-kit

[中文](README.md)

[![CI](https://github.com/LAOABA/dsh-client-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/LAOABA/dsh-client-kit/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**A DeepSeek Harness (DSH) plugin: the client toolkit.**

It fixes the most common long-running DSH startup problem: stale `dsh-auth-*` cookies from previous random local ports pile up until the request header exceeds Node's 16 KB limit, the welcome page returns 431, and the desktop app reports:

> desktop welcome: Web authentication failed

The plugin also adds a status panel, manual cleanup, hot reload, desktop restart, and configurable entry points.

![Client toolkit panel](docs/panel.png)

## Features

| Feature | Description |
| --- | --- |
| Automatic cleanup | When a response mints a new `dsh-auth-*` cookie, cookies from other local ports are expired in the same response. |
| Manual cleanup | Expire stale port cookies from the panel while keeping the current one. |
| Header limit guard | Raises the local HTTP server's `maxHeaderSize` to 1 MB. |
| Status panel | Shows the current authority, cookie counts, header size, header limit, and runtime. |
| Hot reload | Reconciles changed host plugins through HMR when available. |
| Restart | Restarts the desktop client on Windows, macOS, and Linux. |
| Entry settings | Plugin tab, sidebar entry, and the installed-page config card share one setting source. |

Only `dsh-auth-*` cookies are touched. The plugin makes no outbound network requests and has no telemetry. Failures are written to a local log and never block DSH startup.

## Install

### Plugin manager

1. Open **Plugins** → **Installed**.
2. Click **Add plugin** and choose a local directory. If the package has been published to npm, you can also search for `dsh-client-kit`.
3. A local install needs `package.json`, `cordis.patch.yml`, and the built `lib/` directory.

### CLI

```sh
# Desktop
dsh plugin --profile desktop add dsh-client-kit

# Web
dsh plugin --profile web add dsh-client-kit

# Local directory
dsh plugin --profile desktop add "file:/path/to/dsh-client-kit"
```

Confirm that the profile `package.json` lists `"dsh-client-kit"` in both `dependencies` and `dsh.profile.bundles`.

Upgrading from 1.x (`dsh-cookie-guard`): remove the old package, install this one, and the settings file is migrated automatically on first start.

## Usage

| Entry | Default | Description |
| --- | --- | --- |
| Plugin tab | On | Shows **Client Toolkit** next to **Installed** on the plugins page. |
| Sidebar entry | Off | Shows the toolkit below **Plugins** in the sidebar. |
| Installed config page | Always | Open **Installed** → **Client Toolkit** → **Configure**. |

At least one entry point always stays enabled. Settings live in `~/.dsh/client-kit/settings.json`:

```json
{
  "autoClean": true,
  "pluginsTab": true,
  "sidebarEntry": false
}
```

Buttons:

- **Clean stale ports** expires old-port `dsh-auth-*` cookies carried by the current request;
- **Refresh status** re-reads the statistics without reloading the page;
- **Hot reload** swaps changed host plugin code through HMR when available;
- **Restart** quits and relaunches the desktop client. Web deployments hide/disable it and ask you to restart the service manually.

## Platforms

| Environment | Cookie maintenance | Hot reload | Restart |
| --- | --- | --- | --- |
| Windows desktop | Yes | When HMR is available | Yes |
| macOS desktop | Yes | When HMR is available | Yes |
| Linux desktop | Yes | When HMR is available | Yes |
| Web (Node server) | Yes | When HMR is available | No |
| Mobile browser | Yes (after login) | Host dependent | No |

Desktop restart uses a hidden VBScript on Windows, `open -n` on macOS, and `setsid` / `nohup` on Linux. The web build never tries to kill the Node process.

## Security

The plugin routes bypass DSH's application-level auth fence, so the plugin validates requests itself:

- loopback requests (loopback `Host` and TCP peer) are allowed;
- remote web/mobile requests must carry the current authority's `dsh-auth-*` cookie, proving the browser has logged in;
- every mutating route additionally requires the `x-dsh-client-kit: 1` header;
- cross-site requests and mismatched `Origin` headers are rejected.

## Compatibility

- DSH `>= 0.2.0-rc.2`, tested on `0.2.1-rc.5`;
- Node `^22.19.0 || >=24.0.0`;
- the client bundle only requires the React copy injected by DSH.

## Development

```sh
npm install
npm run typecheck
npm run build
npm test
npm run check
npm run release
```

### Layout and build output

The repository lives in `D:\AI\PROJECT\dsh-client-kit`, and every released version is archived to `D:\AI\PROJECT\APP\dsh-client-kit\<version>\`:

```text
D:\AI\PROJECT\
├── dsh-client-kit\                  source repository (linked into the profile)
└── APP\
    └── dsh-client-kit\
        ├── 2.1.2\                   installable package for that version
        │   ├── lib\index.js
        │   ├── lib\client.js
        │   ├── package.json
        │   ├── cordis.patch.yml
        │   ├── release.json         version, commit, build time
        │   └── dsh-client-kit-2.1.2.tgz
        └── ...
```

- `npm run release` runs typecheck, build, and tests, then copies the result into the APP directory;
- each version gets its own folder, so new releases never overwrite old ones;
- the APP root defaults to the `APP` folder next to the repository and can be overridden with `DSH_APP_DIR`;
- the archived folder is a complete installable package:

```sh
dsh plugin --profile desktop add "file:D:\AI\PROJECT\APP\dsh-client-kit\2.1.2"
```

The source is TypeScript, split into `src/host`, `src/client`, and `src/shared`. The build emits `lib/index.js` (host ESM with declarations) and `lib/client.js` (a `window.__ModuleLoader__.load` bundle). Logs are written to `~/.dsh/logs/client-kit.log` and rotate at 1 MB.

## Contributing

Issues and pull requests are welcome. Run `npm run check` before submitting and add tests for behavior changes. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
