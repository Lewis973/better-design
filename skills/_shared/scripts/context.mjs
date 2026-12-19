#!/usr/bin/env node
// better-design · 产品/设计上下文文件（PRODUCT.md / DESIGN.md）
// 用法：
//   node context.mjs read <projectDir> [--json]
//   node context.mjs template <product|design>
//   node context.mjs write <projectDir> <product|design> --file <md> [--update]
//
// read：报告两份文件是否存在并打印内容（缺的给出下一步）；exit 0 = 都有，2 = 有缺。
// write：默认拒绝覆盖已存在的文档；只有显式 --update 才更新（先备份 .bak）。
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const TEMPLATES = join(HERE, '..', 'references', 'templates');
const NAMES = { product: 'PRODUCT.md', design: 'DESIGN.md' };

const argv = process.argv.slice(2);
const cmd = argv[0];
const rest = [];
let fileOpt = '';
let update = false;
let json = false;
for (let i = 1; i < argv.length; i++) {
  if (argv[i] === '--file') fileOpt = argv[++i];
  else if (argv[i] === '--update') update = true;
  else if (argv[i] === '--json') json = true;
  else rest.push(argv[i]);
}

function fail(msg, code = 1) { console.error('context: ' + msg); process.exit(code); }

if (cmd === 'template') {
  const which = rest[0];
  const tpl = which === 'product' ? 'PRODUCT.template.md' : which === 'design' ? 'DESIGN.template.md' : null;
  if (!tpl) fail('template 需要 product 或 design');
  console.log(readFileSync(join(TEMPLATES, tpl), 'utf8'));
} else if (cmd === 'read') {
  const dir = resolve(rest[0] || '.');
  const out = { dir, files: {} };
  for (const key of ['product', 'design']) {
    const p = join(dir, NAMES[key]);
    if (existsSync(p)) out.files[key] = { exists: true, path: p, text: readFileSync(p, 'utf8') };
    else out.files[key] = { exists: false, path: p, text: null };
  }
  if (json) {
    console.log(JSON.stringify(out, null, 2));
  } else {
    for (const key of ['product', 'design']) {
      const f = out.files[key];
      if (f.exists) {
        console.log('## ' + NAMES[key] + ' · found · ' + f.path);
        console.log(f.text.trim());
        console.log('');
      } else {
        console.log('## ' + NAMES[key] + ' · MISSING · ' + f.path);
      }
    }
    if (!out.files.product.exists || !out.files.design.exists) {
      console.log('缺的上下文文件：先按 references/delivery-gates.md §0 只问必要的（最多 3 个问题），再用 context.mjs write 写回；不要覆盖已有文档。');
    }
  }
  process.exitCode = out.files.product.exists && out.files.design.exists ? 0 : 2;
} else if (cmd === 'write') {
  const dir = resolve(rest[0] || '.');
  const which = rest[1];
  if (!NAMES[which]) fail('write 需要 product 或 design');
  if (!fileOpt) fail('write 需要 --file <md>');
  const src = resolve(fileOpt);
  if (!existsSync(src)) fail('找不到输入文件: ' + src);
  mkdirSync(dir, { recursive: true });
  const target = join(dir, NAMES[which]);
  if (existsSync(target)) {
    if (!update) fail('已存在 ' + target + '：不覆盖用户已有文档。要更新请显式加 --update（会先备份 .bak）');
    copyFileSync(target, target + '.bak');
  }
  writeFileSync(target, readFileSync(src));
  console.log('已写入 ' + target + (update ? '（旧文件备份为 .bak）' : ''));
} else {
  fail('用法：context.mjs read <projectDir> | template <product|design> | write <projectDir> <product|design> --file <md> [--update]');
}
