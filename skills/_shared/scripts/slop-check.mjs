#!/usr/bin/env node
// better-design · slop-check：快速确定性 slop 检查（自动检查 hook 的手动入口）
// 用法：node slop-check.mjs <file.html> [--json] [--quiet]
// 退出码：0 = 干净，2 = 有发现，1 = 用法/读取错误（同 impeccable detect 的约定）。
import { readFileSync, existsSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { scanHtml } from './slop-rules.mjs';

const argv = process.argv.slice(2);
let json = false, quiet = false, fileArg = '';
for (const a of argv) {
  if (a === '--json') json = true;
  else if (a === '--quiet') quiet = true;
  else if (!a.startsWith('--')) fileArg = a;
}
if (!fileArg) { console.error('用法：node slop-check.mjs <file.html> [--json] [--quiet]'); process.exit(1); }
const abs = resolve(fileArg);
if (!existsSync(abs)) { console.error('找不到文件: ' + abs); process.exit(1); }
const html = readFileSync(abs, 'utf8');
const findings = scanHtml(html, basename(abs));

if (json) {
  console.log(JSON.stringify({ file: abs, findings }, null, 2));
} else if (findings.length) {
  console.log('slop-check: ' + basename(abs) + ' — ' + findings.length + ' 类问题');
  for (const f of findings) console.log('- ' + (f.severity === 'hard' ? 'P1' : 'P2') + ' [' + f.id + '] ' + f.title + ' @ ' + f.hits[0].file + ':' + f.hits[0].line + ' — ' + f.fix);
} else if (!quiet) {
  console.log('slop-check: ' + basename(abs) + ' — 干净');
}
process.exitCode = findings.length ? 2 : 0;
