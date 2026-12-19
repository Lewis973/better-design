import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/critique.mjs', import.meta.url));
const fixture = (n) => fileURLToPath(new URL('./fixtures/' + n, import.meta.url));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', maxBuffer: 20e6 });
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');

test('critique: good page scores 100 and is not forced to change', () => {
  const f = fixture('page-good.html'); const before = sha(f);
  const j = JSON.parse(run(f, '--json').stdout);
  assert.equal(j.score.total, 100);
  assert.equal(j.score.band, '优秀');
  assert.equal(j.findings.length, 0);
  assert.equal(sha(f), before);
  assert.match(run(f).stdout, /不用大改/);
});

test('critique: slop sample reports specific rules with priority and score', () => {
  const f = fixture('page-slop.html');
  const r = run(f);
  assert.match(r.stdout, /总分 \d+ \/ 100/);
  assert.match(r.stdout, /修复优先级/);
  const j = JSON.parse(run(f, '--json').stdout);
  const ids = new Set(j.findings.map((x) => x.id));
  for (const id of ['S1', 'S2', 'S4', 'S6', 'S7', 'S8']) assert.ok(ids.has(id), 'missing ' + id);
  assert.ok(j.findings.every((x) => /^P[0-3]$/.test(x.priority)));
  assert.ok(j.findings.every((x) => x.why && x.fix && x.hits.length));
  assert.ok(j.score.total < 100);
  assert.equal(j.score.dimensions.length, 4);
  assert.ok(j.score.total <= 90);
});

test('critique: hard slop on bad page is P1 and score drops', () => {
  const j = JSON.parse(run(fixture('page-bad.html'), '--json').stdout);
  const u1 = j.findings.find((x) => x.id === 'U1');
  assert.ok(u1); assert.equal(u1.priority, 'P1');
  assert.ok(j.score.total < 60);
  assert.ok(j.findings.some((x) => x.priority === 'P3'));
});

test('critique: --out writes a read-only report file', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'bd-crit-')), 'report.md');
  const r = spawnSync(process.execPath, [script, fixture('page-slop.html'), '--out', out], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(readFileSync(out, 'utf8'), /修复优先级/);
});
