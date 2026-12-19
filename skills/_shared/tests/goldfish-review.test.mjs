import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/goldfish-review.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('goldfish review: packet -> review -> recheck -> report', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bd-goldfish-'));
  const page = join(dir, 'page.html');
  writeFileSync(page, '<!doctype html><html lang="zh-CN"><body><h1>测试页</h1></body></html>');
  const spec = join(dir, 'spec.md');
  writeFileSync(spec, '# 规格\n访客来预约演示。主按钮：预约演示。');
  const material = join(dir, 'notes.md');
  writeFileSync(material, '引用材料：价格来自 2026 报价单。');
  const shot = join(dir, 'shot.png');
  writeFileSync(shot, 'fake-png');
  const out = join(dir, 'review');

  let r = run('prepare', page, '--spec', spec, '--shot', shot, '--material', material, '--out', out, '--no-capture');
  assert.equal(r.status, 0, r.stderr);
  const packet = readFileSync(join(out, 'packet', 'PACKET.md'), 'utf8');
  assert.match(packet, /规格/);
  assert.match(packet, /访客来预约演示/);
  assert.match(packet, /shots\/shot\.png/);
  assert.match(packet, /materials\/notes\.md/);
  assert.match(packet, /不知道作者和用户的聊天记录/);
  assert.ok(existsSync(join(out, 'packet', 'manifest.json')));

  const r1 = join(dir, 'reviewer1.json');
  writeFileSync(r1, JSON.stringify({ verdict: 'fail', findings: [
    { id: 'F1', type: 'assumption', text: '没写清访客是谁', evidence: '规格第 1 行' },
    { id: 'F2', type: 'omission', text: '没有说明价格', evidence: '规格' },
  ] }));
  r = run('record', out, '--file', r1);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(readFileSync(join(out, 'report.md'), 'utf8'), /第 1 轮评审意见/);

  // round 2 packet must carry the previous findings
  r = run('prepare', page, '--spec', spec, '--shot', shot, '--material', material, '--out', out, '--no-capture');
  assert.equal(r.status, 0, r.stderr);
  assert.match(readFileSync(join(out, 'packet', 'PACKET.md'), 'utf8'), /上一轮评审意见/);
  assert.match(readFileSync(join(out, 'packet', 'PACKET.md'), 'utf8'), /F1/);

  // missing recheck for F2 must be rejected
  const r2bad = join(dir, 'reviewer2-bad.json');
  writeFileSync(r2bad, JSON.stringify({ verdict: 'fail', rechecks: [{ id: 'F1', status: 'fixed', note: '已改' }] }));
  r = run('record', out, '--file', r2bad);
  assert.equal(r.status, 1, 'missing recheck should fail: ' + r.stderr);

  const r2 = join(dir, 'reviewer2.json');
  writeFileSync(r2, JSON.stringify({ verdict: 'fail', rechecks: [
    { id: 'F1', status: 'fixed', note: '补了受众' },
    { id: 'F2', status: 'open', note: '价格还没补' },
  ] }));
  r = run('record', out, '--file', r2);
  assert.equal(r.status, 2);
  assert.match(readFileSync(join(out, 'report.md'), 'utf8'), /第 2 轮复检结果/);
  assert.match(readFileSync(join(out, 'report.md'), 'utf8'), /未通过/);

  const r3 = join(dir, 'reviewer3.json');
  writeFileSync(r3, JSON.stringify({ verdict: 'pass', rechecks: [{ id: 'F2', status: 'fixed', note: '补了价格' }], findings: [] }));
  r = run('record', out, '--file', r3);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const report = readFileSync(join(out, 'report.md'), 'utf8');
  assert.match(report, /通过（共 3 轮）/);
  assert.match(report, /F2 fixed/);
});
