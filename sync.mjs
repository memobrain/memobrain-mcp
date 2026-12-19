#!/usr/bin/env node
// sync.mjs — 从 desktop-shell/ipc 同步伴侣脚本到本包（发布前必跑；单一来源纪律）
// 双布局兼容：monorepo（projects/mcp-memobrain）与独立仓（github.com/memobrain/memobrain-mcp，
// 与主仓同父目录时走 ../xiaohai-repo/...）；环境变量 MEMOBRAIN_PROXY_SRC 显式覆盖。
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const candidates = [
  new URL('../desktop-shell/ipc/mcp-stdio-proxy.cjs', import.meta.url),
  new URL('../xiaohai-repo/projects/desktop-shell/ipc/mcp-stdio-proxy.cjs', import.meta.url),
];
const envSrc = process.env.MEMOBRAIN_PROXY_SRC;
const SRC = envSrc || candidates.map((u) => u.pathname.replace(/^\/([A-Za-z]:)/, '$1')).find((p) => existsSync(p));
if (!SRC) {
  console.error('proxy source not found — set MEMOBRAIN_PROXY_SRC=<path to desktop-shell/ipc/mcp-stdio-proxy.cjs>');
  process.exit(1);
}
const DST = new URL('./proxy.cjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

copyFileSync(SRC, DST);
// bin 执行需要 shebang（源文件同款，双保险）
let s = readFileSync(DST, 'utf8');
if (!s.startsWith('#!')) {
  writeFileSync(DST, '#!/usr/bin/env node\n' + s, 'utf8');
}
// 版本号随桌面壳 package.json 走
const shellPkg = JSON.parse(readFileSync(new URL('../desktop-shell/package.json', import.meta.url), 'utf8'));
const pkgPath = new URL('./package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
pkg.version = shellPkg.version;
writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
console.log(`synced proxy.cjs + version=${pkg.version}`);
