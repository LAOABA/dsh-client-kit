#!/usr/bin/env node
/**
 * hook-preload.cjs —— 通过 NODE_OPTIONS=--require 注入到每个 Node 进程的最前面
 *
 * 目的：在 DSH 宿主进程启动时，确保 app.asar 补丁存在（本体升级后自动重打）。
 *
 * 为什么要这样注入：
 *   · 浏览器里的插件拿不到 node:fs，无法改 app.asar；
 *   · 桌面端传给宿主的 hostEnvironment 来自登录 shell，插件无法往里塞环境变量；
 *   · NODE_OPTIONS 是 Windows 的「用户环境变量」，新进程自动继承，且 Electron
 *     以 Node 模式拉起的宿主进程同样会先执行 --require 的模块。
 *
 * 安全性：
 *   · 只在 Electron/Node 以 DSH 宿主身份启动时工作（校验 argv 指向 DSH 目录）；
 *   · 异步、静默、带冷却；任何异常都不影响宿主启动；
 *   · 版本结构不匹配时只记录日志，绝不修改 app.asar。
 */

'use strict'

function isDshHostProcess() {
  try {
    const argv = process.argv || []
    // 宿主进程：... "app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/index.js" ...
    const entry = argv.find((arg) => typeof arg === 'string' && arg.includes('dsh-desktop-host') && arg.includes('lib'))
    if (entry) return true
    // 桌面主进程本身（Electron）：argv[1] 指向 app.asar
    const joined = argv.join(' ')
    if (/DeepSeek Harness[/\\]resources[/\\]app\.asar/.test(joined)) return true
    return false
  } catch {
    return false
  }
}

function run() {
  if (!isDshHostProcess()) return
  let hook
  try {
    hook = require('node:path').join(require('node:os').homedir(), '.dsh', 'desktop-patch', 'start-hook.mjs')
  } catch {
    return
  }
  const fs = require('node:fs')
  if (!fs.existsSync(hook)) return

  // 用独立子进程运行：ESM 钩子跑在真正的 Node 上下文里，不干扰宿主主流程。
  // process.execPath 是 "DeepSeek Harness.exe"，配合 ELECTRON_RUN_AS_NODE 即等价于 node。
  try {
    const { spawn } = require('node:child_process')
    const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
    // 防止子进程再次触发本预载，造成递归
    if (typeof env.NODE_OPTIONS === 'string') {
      env.NODE_OPTIONS = env.NODE_OPTIONS.split(/\s+/)
        .filter((part) => !/hook-preload\.cjs/.test(part))
        .join(' ')
      if (!env.NODE_OPTIONS.trim()) delete env.NODE_OPTIONS
    }
    const child = spawn(process.execPath, [hook], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env,
    })
    child.unref()
  } catch {
    // 忽略：补丁只是增强，不能影响启动
  }
}

// 延迟到宿主主流程开始后再执行，避免拖慢启动
if (typeof setImmediate === 'function') setImmediate(run)
else setTimeout(run, 0)
