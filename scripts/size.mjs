#!/usr/bin/env node
/**
 * 检查构建产物的体积是否在预算内。
 *
 * 读取 size-budget.json 中每个产物的 raw 与 gzip9 上限，与 lib/ 下的实际文件比较，
 * 任意一项超限即 exit 1，供 CI 作为门禁使用。无第三方依赖，只用 node:zlib。
 *
 * 用法：
 *   node scripts/size.mjs            # 超限时 exit 1
 *   node scripts/size.mjs --json     # 输出 JSON（供其它脚本消费）
 */
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const root = new URL('..', import.meta.url)
const budget = JSON.parse(readFileSync(new URL('size-budget.json', root), 'utf8')).budgets

const asJson = process.argv.includes('--json')
const rows = []
let failed = false

for (const [name, spec] of Object.entries(budget)) {
  let bytes
  try {
    bytes = readFileSync(new URL(spec.path, root))
  } catch {
    rows.push({ name, path: spec.path, error: 'missing artifact (run build first)' })
    failed = true
    continue
  }
  const raw = bytes.length
  const gzip9 = gzipSync(bytes, { level: 9 }).length
  const rawOk = raw <= spec.raw
  const gzipOk = gzip9 <= spec.gzip9
  if (!rawOk || !gzipOk) failed = true
  rows.push({
    name,
    path: spec.path,
    raw,
    rawCap: spec.raw,
    gzip9,
    gzip9Cap: spec.gzip9,
    rawPct: ((raw / spec.raw) * 100).toFixed(1),
    gzipPct: ((gzip9 / spec.gzip9) * 100).toFixed(1),
    ok: rawOk && gzipOk,
  })
}

if (asJson) {
  process.stdout.write(`${JSON.stringify({ ok: !failed, rows }, null, 2)}\n`)
} else {
  for (const row of rows) {
    if (row.error !== undefined) {
      console.error(`✗ ${row.name}: ${row.error}`)
      continue
    }
    const mark = row.ok ? '✓' : '✗'
    console.log(
      `${mark} ${row.name.padEnd(7)} raw ${String(row.raw).padStart(6)}/${String(row.rawCap).padStart(6)} (${row.rawPct}%)` +
        `  gzip9 ${String(row.gzip9).padStart(6)}/${String(row.gzip9Cap).padStart(6)} (${row.gzipPct}%)`,
    )
  }
  console.log(failed ? '\n体积预算超限' : '\n体积预算通过')
}

process.exit(failed ? 1 : 0)
