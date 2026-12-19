import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/context.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('context: read reports missing, template prints both templates', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bd-ctx-'));
  let r = run('read', dir);
  assert.equal(r.status, 2);
  assert.match(r.stdout, /PRODUCT\.md · MISSING/);
  assert.match(r.stdout, /DESIGN\.md · MISSING/);
  assert.match(run('template', 'product').stdout, /给谁用/);
  assert.match(run('template', 'design').stdout, /Do/);
  const j = JSON.parse(run('read', dir, '--json').stdout);
  assert.equal(j.files.product.exists, false);
});

test('context: write creates files but never overwrites an existing document without --update', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bd-ctx-'));
  const srcDir = mkdtempSync(join(tmpdir(), 'bd-ctx-src-'));
  const product = join(srcDir, 'product.md');
  writeFileSync(product, '# 产品\n给谁用：运营团队\n');
  let r = run('write', dir, 'product', '--file', product);
  assert.equal(r.status, 0, r.stderr);
  assert.match(readFileSync(join(dir, 'PRODUCT.md'), 'utf8'), /运营团队/);
  const design = join(srcDir, 'design.md');
  writeFileSync(design, '# 设计\n主色：#0b5fff\n');
  r = run('write', dir, 'design', '--file', design);
  assert.equal(r.status, 0, r.stderr);
  r = run('read', dir);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /PRODUCT\.md · found/);

  const changed = join(srcDir, 'changed.md');
  writeFileSync(changed, '# 产品\n给谁用：销售团队\n');
  r = run('write', dir, 'product', '--file', changed);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /不覆盖用户已有文档/);
  assert.match(readFileSync(join(dir, 'PRODUCT.md'), 'utf8'), /运营团队/);

  r = run('write', dir, 'product', '--file', changed, '--update');
  assert.equal(r.status, 0, r.stderr);
  assert.match(readFileSync(join(dir, 'PRODUCT.md'), 'utf8'), /销售团队/);
  assert.ok(existsSync(join(dir, 'PRODUCT.md.bak')));
});
