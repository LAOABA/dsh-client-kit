import { readFileSync } from 'node:fs'
import { defineConfig } from 'tsdown'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  name: string
  version: string
  description: string
  author?: string
  license?: string
  homepage?: string
}

const banner = [
  '/**',
  ` * ${pkg.name} v${pkg.version}`,
  ` * ${pkg.description}`,
  ...(pkg.author === undefined ? [] : [` * @author ${pkg.author}`]),
  ...(pkg.license === undefined ? [] : [` * @license ${pkg.license}`]),
  ...(pkg.homepage === undefined ? [] : [` * @homepage ${pkg.homepage}`]),
  ' */',
  '',
].join('\n')

export default defineConfig([
  {
    name: pkg.name,
    entry: { index: 'src/host/index.ts' },
    outDir: 'lib',
    format: ['esm'],
    platform: 'node',
    target: 'es2022',
    fixedExtension: false,
    minify: false,
    sourcemap: false,
    dts: true,
    clean: true,
    banner: { js: banner },
  },
  {
    name: `${pkg.name}/client`,
    entry: { client: 'src/client/index.tsx' },
    outDir: 'lib',
    format: ['cjs'],
    platform: 'browser',
    target: 'es2022',
    dts: false,
    minify: false,
    sourcemap: false,
    clean: false,
    // CJS 会被 tsdown 当成 Node 目标；这里显式按浏览器构建，
    // 避免注入 Node 专用的判断。模块表本身由 DSH 提供。
    inputOptions: { platform: 'browser' },
    // DSH 的模块表提供 React；其余依赖全部内联，保证客户端只有一个文件。
    deps: {
      neverBundle: ['react', 'react/jsx-runtime'],
    },
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
    },
    outputOptions: {
      entryFileNames: 'client.js',
      banner: `${banner}window.__ModuleLoader__.load({ id: ${JSON.stringify(pkg.name)}, factory: (require) => {`,
      intro: 'var module = { exports: {} }; var exports = module.exports;',
      footer: 'return module.exports; } });',
    },
  },
])
