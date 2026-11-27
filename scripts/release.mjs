#!/usr/bin/env node
/**
 * 把当前版本构建出的可安装文件归档到 APP 目录。
 *
 * 默认目标：<仓库同级>/APP/<包名>/<版本>/
 * 可用环境变量 DSH_APP_DIR 覆盖 APP 根目录。
 *
 * 每个版本一个文件夹，内容是完整的可安装包（package.json、cordis.patch.yml、
 * lib/ 等），可以直接被 `dsh plugin add file:...` 安装；同时生成一份 .tgz。
 */
import { execSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

const appRoot = resolve(process.env.DSH_APP_DIR ?? join(root, '..', 'APP'))
const target = join(appRoot, pkg.name, pkg.version)

// 只允许清理 APP 目录内部的路径，避免配置错误时误删其它目录。
const rel = relative(appRoot, target)
if (rel === '' || rel.startsWith('..') || rel.includes(`..${sep}`)) {
  console.error(`目标目录不在 APP 根目录内：${target}`)
  process.exit(1)
}

for (const file of ['lib/index.js', 'lib/client.js']) {
  if (!existsSync(join(root, file))) {
    console.error(`缺少构建产物 ${file}，请先运行 npm run build`)
    process.exit(1)
  }
}

// 与 package.json 的 files 白名单保持一致，保证产物目录本身可安装。
const entries = [
  'package.json',
  'cordis.patch.yml',
  'icon.svg',
  'locale',
  'lib',
  'README.md',
  'README_en.md',
  'CHANGELOG.md',
  'LICENSE',
]

rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })
for (const entry of entries) {
  const source = join(root, entry)
  if (!existsSync(source)) continue
  cpSync(source, join(target, entry), { recursive: true })
}

function git(...args) {
  try {
    return execSync(`git ${args.join(' ')}`, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return ''
  }
}

const manifest = {
  name: pkg.name,
  version: pkg.version,
  builtAt: new Date().toISOString(),
  commit: git('rev-parse', '--short=12', 'HEAD'),
  branch: git('branch', '--show-current'),
  dirty: git('status', '--porcelain') !== '',
}
writeFileSync(join(target, 'release.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

let archive = ''
try {
  const output = execSync(`npm pack --ignore-scripts --pack-destination "${target}"`, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  archive = output.trim().split(/\r?\n/).filter(Boolean).pop() ?? ''
} catch (error) {
  console.warn(`打包 .tgz 失败（目录产物不受影响）：${error instanceof Error ? error.message : String(error)}`)
}

console.log(`\n发布完成：${target}`)
console.log(`  版本：${pkg.version}`)
console.log(`  提交：${manifest.commit || '未知'}${manifest.dirty ? '（工作区有未提交改动）' : ''}`)
if (archive !== '') console.log(`  压缩包：${archive}`)
console.log('\n安装该版本：')
console.log(`  dsh plugin --profile desktop add "file:${target}"`)
