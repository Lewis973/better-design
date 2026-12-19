import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/slop-check.mjs', import.meta.url));
const fixture = (n) => fileURLToPath(new URL('./fixtures/' + n, import.meta.url));
const hookMod = await import('../../../lib/slop-hook.js');

test('slop-check: template-flavoured sample reports specific rules and exit 2', () => {
  const r = spawnSync(process.execPath, [script, fixture('page-slop.html')], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  for (const id of ['S1', 'S2', 'S4', 'S6', 'S7', 'S8']) assert.match(r.stdout, new RegExp('\\[' + id + '\\]'));
  const g = spawnSync(process.execPath, [script, fixture('page-good.html')], { encoding: 'utf8' });
  assert.equal(g.status, 0);
  assert.match(g.stdout, /干净/);
});

test('slop hook: write of a UI file gets findings back as additionalContexts', async () => {
  const handlers = [];
  hookMod.registerSlopHook({ on: (name, fn) => handlers.push({ name, fn }) });
  assert.equal(handlers.length, 1);
  assert.equal(handlers[0].name, 'tools/post-execute');
  const result = { kind: 'accept', content: [] };
  const exec = { name: 'write', arguments: { file_path: fixture('page-slop.html') }, callId: 'test-1' };
  const out = await handlers[0].fn(exec, result, async () => result);
  assert.equal(out.kind, 'accept');
  assert.ok(Array.isArray(out.additionalContexts) && out.additionalContexts.length === 1);
  const msg = out.additionalContexts[0];
  assert.equal(msg.role, 'user');
  assert.equal(msg.source.form, 'notice');
  assert.match(msg.content[0].text, /自动 slop 检查/);
  assert.match(msg.content[0].text, /S1/);

  const clean = await handlers[0].fn({ name: 'write', arguments: { file_path: fixture('page-good.html') }, callId: 'test-2' }, result, async () => result);
  assert.equal(clean.additionalContexts, undefined);

  const other = await handlers[0].fn({ name: 'write', arguments: { file_path: fixture('page-slop.html') + '.md' }, callId: 'test-3' }, result, async () => result);
  assert.equal(other.additionalContexts, undefined);
});

test('slop hook: apply_patch parses updated UI files; blocked results are left alone', async () => {
  const p = fixture('page-slop.html');
  const files = hookMod.uiFilePathsFromCall('apply_patch', { input: '*** Begin Patch\n*** Update File: ' + p + '\n@@\n-<h1>标题</h1>\n+<h1>标题</h1>\n*** End Patch' });
  assert.deepEqual(files, [p]);
  const handlers = [];
  hookMod.registerSlopHook({ on: (name, fn) => handlers.push(fn) });
  const blocked = { kind: 'block', feedback: [] };
  const out = await handlers[0]({ name: 'write', arguments: { file_path: p } }, {}, async () => blocked);
  assert.equal(out, blocked);
});
